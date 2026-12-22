const test = require("node:test");
const assert = require("node:assert/strict");
const { authorize, collect, publish, GitHub } = require("../dist/desktop/github.js");
const { actionKey, pullId } = require("../dist/contracts.js");

function pull(repo, login = "other") {
  return {
    number: 7, headRefOid: "a".repeat(40), baseRepository: { nameWithOwner: repo },
    author: { login }, updatedAt: "2026-01-01", mergeable: "MERGEABLE",
    commits: { nodes: [] }, latestOpinionatedReviews: { nodes: [], pageInfo: {} },
    files: { nodes: [{ path: "tests/example.js", additions: 4, deletions: 2 }], pageInfo: {} }
  };
}

test("OAuth requests private PR access using a device code and no client secret", async t => {
  t.mock.method(global, "fetch", async (url, { body }) => {
    assert.equal(url, "https://github.com/login/device/code");
    assert.deepEqual(Object.fromEntries(body), { client_id: "desktop", scope: "repo" });
    return Response.json({ device_code: "device", user_code: "test", verification_uri: "https://github.com/login/device" });
  });
  const flow = await authorize("desktop", new AbortController().signal);
  assert.equal(flow.code, "test");
});

test("account search paginates, merges overlaps and preserves matching numbers and SHAs across repos", async () => {
  const pages = [
    ["assignee", null, [pull("demo/one"), null], "next"],
    ["assignee", "next", [pull("demo/mine", "Me")]],
    ["review-requested", null, [pull("Demo/One"), pull("demo/two"), pull(null)]],
    ["author", null, [pull("demo/mine", "Me")]]
  ];
  const rows = await collect({ graph: async (_, { q, after }) => {
    const [qualifier, cursor, nodes, endCursor] = pages.shift();
    assert.equal(q, "is:open is:pr " + qualifier + ":me sort:updated-desc");
    assert.equal(after, cursor);
    return { search: { nodes, pageInfo: { hasNextPage: !!endCursor, endCursor } } };
  } }, "me");
  assert.equal(pages.length, 0);
  assert.deepEqual(rows.map(p => [pullId(p), p.assigned, p.requested, p.list]), [
    ["demo/one#7", true, true, "assigned"], ["demo/mine#7", true, false, "mine"],
    ["demo/two#7", false, true, "assigned"]
  ]);
  assert.equal(rows[0].testAdditions, 4);
  assert.notEqual(actionKey(rows[0].repo, "a-7"), actionKey(rows[2].repo, "a-7"));
});

test("posting targets the base repository of the selected PR", async t => {
  const paths = [];
  t.mock.method(global, "fetch", async (url, options) => {
    assert.equal(options.method, "POST");
    paths.push(url);
    return Response.json({});
  });
  await publish(new GitHub("test", "demo/two"), 7, "sha");
  await publish(new GitHub("test", "demo/one"), 7, "sha", { body: "Why?", path: "x", line: 1 });
  assert.deepEqual(paths, ["https://api.github.com/repos/demo/two/pulls/7/reviews",
    "https://api.github.com/repos/demo/one/pulls/7/comments"]);
});

test("failed search does not masquerade as an empty inbox", async () => {
  await assert.rejects(collect({ graph: async () => { throw Error("revoked"); } }, "me"), /revoked/);
});

test("a restricted result warns without hiding readable PRs", async t => {
  const pr = { ...pull("demo/visible"), files: null, latestOpinionatedReviews: null, commits: null };
  t.mock.method(global, "fetch", async () => Response.json({
    data: { search: { nodes: [null, pr], pageInfo: { hasNextPage: false } } },
    errors: [{ message: "Restricted" }]
  }));
  let warned = false;
  const rows = await collect(new GitHub("test", ""), "me", () => { warned = true; });
  assert.ok(warned);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].repo, "demo/visible");
  assert.equal(rows[0].testAdditions, null);
  assert.equal(rows[0].state, "skipped");
});
