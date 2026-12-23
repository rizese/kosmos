const test = require("node:test");
const assert = require("node:assert/strict");
const { mkdtempSync, writeFileSync, rmSync } = require("node:fs");
const { join } = require("node:path");
const { tmpdir } = require("node:os");
const { checkProvider, checkReviewers, classify, isProvider } = require("../dist/desktop/providers");
const { validateReview, withReviewer } = require("../dist/desktop/reviewer");

function fixture(t, script) {
  const dir = mkdtempSync(join(tmpdir(), "kosmos-agent-"));
  const binary = join(dir, "test reviewer");
  writeFileSync(binary, "#!/usr/bin/env node\n" + script, { mode: 0o700 });
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return { dir, binary };
}

function override(t, name, value) {
  const original = process.env[name];
  process.env[name] = value;
  t.after(() => {
    if (original === undefined) delete process.env[name];
    else process.env[name] = original;
  });
}

test("preflight checks each binary independently without sending prompts", async t => {
  const { dir, binary } = fixture(t, `
    const args = process.argv.slice(2).join(" ");
    if (args === "login status") console.error("Logged in using ChatGPT");
    else if (args === "app-server --help") console.log("--listen");
    else if (args === "auth status --json") {
      console.log(JSON.stringify({loggedIn:false})); process.exitCode = 1;
    } else process.exitCode = 2;
  `);
  override(t, "KOSMOS_CODEX_PATH", binary);
  override(t, "KOSMOS_CLAUDE_PATH", binary);
  assert.deepEqual(await checkReviewers(dir), { codex: "ready", claude: "signedOut" });
  assert.equal(await checkProvider("codex", dir, join(dir, "missing")), "missing");
  const blocked = join(dir, "no-execute");
  writeFileSync(blocked,"", {mode:0o600});
  assert.equal(await checkProvider("claude", dir, blocked), "permission");
  await assert.rejects(withReviewer("claude", dir, () => assert.fail("should not send data")), {issue:"signedOut"});
});

test("incompatible tools and malformed login responses are not ready", async t => {
  const {dir, binary} = fixture(t, 'console.log("old tool")');
  assert.equal(await checkProvider("codex", dir, binary), "outdated");
  assert.equal(await checkProvider("claude", dir, binary), "invalid");
  for (const value of ["__proto__", "claude --help", null, {}, 5]) assert.equal(isProvider(value), false);
});

test("failures show recovery guidance without leaking raw output", async t => {
  for (const [message, issue] of [
    ["keychain permission denied","credentials"], ["401 token expired", "signedOut"], ["Not logged in", "signedOut"], ["403 forbidden","access"],
    ["429 limit", "limit"], ["connection refused", "offline"], ["turn timed out","timeout"],
    ["unknown option","outdated"], ["empty answer","invalid"], ["process crashed","failed"]
  ]) assert.equal(classify(message), issue);
  const {dir,binary} = fixture(t, 'console.error("401 fake-sensitive-data");process.exitCode=1');
  override(t, "KOSMOS_CODEX_PATH", binary);
  await assert.rejects(withReviewer("codex",dir,()=>assert.fail()), e =>
    e.issue === "signedOut" && e.message.includes("codex login") && !e.message.includes("fake-sensitive-data"));
});

const review = {summary:{ what:"Change", how:"Patch", wrong:"None", concepts:[] },findings:[],comments:[]};

test("Claude uses stdin with no GitHub token, tools or session and handles follow-ups", async t => {
  const {dir,binary} = fixture(t, `
    const args = process.argv.slice(2);
    if (args[0] === "auth") console.log('{"loggedIn":true}');
    else if (args.includes("--help")) console.log("--restricted --tools --strict-mcp-config --no-session-persistence --json-schema");
    else {
      const input = require("fs").readFileSync(0,"utf8");
      if (args.some(a=>a.includes("private-diff")) || !input.includes("private-diff") || process.env.GITHUB_TOKEN ||
        !args.includes("--strict-mcp-config") || !args.includes("--no-session-persistence") ||
        !args.includes("--restricted") || args[args.indexOf("--tools")+1] !== "") process.exit(2);
      console.log(JSON.stringify(args.includes("--json-schema") ? { structured_output: ${JSON.stringify(review)} } : {result:"Hello"}));
    }
  `);
  override(t,"KOSMOS_CLAUDE_PATH",binary);
  override(t,"GITHUB_TOKEN","sentinel");
  assert.deepEqual(await withReviewer("claude",dir,agent=>agent.review("private-diff")),review);
  assert.equal(await withReviewer("claude",dir,agent=>agent.ask("private-diff", review, [], "question")), "Hello");
});

test("Codex disconnect during a turn is recoverable and never routes to Claude", async t => {
  const {dir,binary} = fixture(t, `
    if(process.argv.includes("--help")) console.log("--listen");
    else if (process.argv.includes("app-server")) {
      require("readline").createInterface({input:process.stdin}).on("line", line=>{
        const {method,id} = JSON.parse(line);
        if (method === "turn/start") process.exit(3);
        if (id) console.log(JSON.stringify({id,result:{thread:{id:"test"},data:[]}}));
      });
    }
  `);
  override(t,"KOSMOS_CODEX_PATH",binary);
  override(t,"KOSMOS_CLAUDE_PATH",join(dir,"missing"));
  await assert.rejects(withReviewer("codex",dir,agent=>agent.review("test")), {provider:"codex",issue:"failed"});
});

test("invalid drafts, findings and summaries cannot be saved as a review", () => {
  assert.equal(validateReview(review),review);
  for(const value of [undefined,{}, {...review,comments:[null]}, {...review,findings:[{}]}, {...review,summary:{}}])
    assert.throws(()=>validateReview(value), /Invalid review/);
});

test("Codex login may expire after detection and recover on the next attempt", async t => {
  const {dir,binary} = fixture(t, `
    if (process.argv.includes("--help")) console.log("--listen");
    else if (process.argv.includes("app-server")) {
      require("readline").createInterface({input:process.stdin}).on("line", line=>{
        const {method,id,params} = JSON.parse(line);
        if (!id) return;
        console.log(JSON.stringify({id,result:{thread:{id:"test"},data:[]}}));
        if (method === "turn/start") {
          const expired = params.input[0].text.includes("expired-session");
          const turn = expired ? {status:"failed",error:{message:"401 token expired"}} :
            {status:"completed",items:[{type:"agentMessage",text:"Recovered"}]};
          console.log(JSON.stringify({method:"turn/completed",params:{threadId:"test",turn}}));
        }
      });
    }
  `);
  override(t,"KOSMOS_CODEX_PATH",binary);
  const ask = question => withReviewer("codex",dir,agent=>agent.ask("test",review,[],question,()=>{}));
  await assert.rejects(ask("expired-session"), {provider:"codex",issue:"signedOut"});
  assert.equal(await ask("retry"),"Recovered");
});

test("macOS reviewer processes cannot read personal folders", { skip: process.platform !== "darwin" }, t => {
  const { execFileSync } = require("node:child_process");
  const { mkdirSync, realpathSync } = require("node:fs");
  const { reviewerCommand } = require("../dist/desktop/providers");
  const home = realpathSync(mkdtempSync(join(tmpdir(), "kosmos-sandbox-")));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const paths = ["Documents", "Desktop", "Downloads"].map(folder => {
    mkdirSync(join(home, folder));
    const file = join(home, folder, "synthetic");
    writeFileSync(file, "sample");
    return file;
  });
  const [cmd, args] = reviewerCommand(process.execPath, ["-e", `
    const fs = require("node:fs");
    for (const path of process.argv.slice(1)) {
      try { fs.readFileSync(path); process.exit(1); }
      catch (e) { if (e.code !== "EPERM" && e.code !== "EACCES") throw e; }
    }
  `, ...paths], home);
  execFileSync(cmd, args);
});
