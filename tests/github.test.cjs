const test = require("node:test");
const assert = require("node:assert/strict");
const { installedRepositories, collect } = require("../dist/desktop/github.js");

test("no installations leaves the picker empty", async () => {
  const api = { json: async path => {
    assert.equal(path, "/user/installations?per_page=100&page=1");
    return { total_count: 0, installations: [] };
  }};
  assert.deepEqual(await installedRepositories(api), []);
});

test("walks both page lists, skips suspended installations and removes duplicates", async () => {
  const replies = new Map([
    ["/user/installations?per_page=100&page=1", { total_count: 3, installations: [{id: 5}, {id: 8, suspended_at: "2026-01-01"}] }],
    ["/user/installations?per_page=100&page=2", { total_count: 3, installations: [{id: 9}] }],
    ["/user/installations/5/repositories?per_page=100&page=1", { total_count: 2, repositories: [{ full_name: "user/two" }] }],
    ["/user/installations/5/repositories?per_page=100&page=2", { total_count: 2, repositories: [{ full_name: "user/one" }] }],
    ["/user/installations/9/repositories?per_page=100&page=1", { total_count: 1, repositories: [{ full_name: "user/one" }] }]
  ]);
  const api = { json: async path => {
    const result = replies.get(path);
    assert.ok(replies.delete(path), path);
    return result;
  }};
  assert.deepEqual(await installedRepositories(api), ["user/one", "user/two"]);
  assert.equal(replies.size, 0);
});

test("repository discovery propagates a revoked grant", async () => {
  await assert.rejects(installedRepositories({ json: async () => { throw Error("revoked"); } }), /revoked/);
});

test("both queues are scoped to the selected repository and ignore unrelated results", async () => {
  const searches = [];
  const api = { repo: "user/selected", graph: async (_, { q }) => {
    searches.push(q);
    return { search: { nodes: [{ baseRepository: { nameWithOwner: "user/other" } }], pageInfo: { hasNextPage: false } } };
  }};
  assert.deepEqual(await collect(api, "reviewer"), []);
  assert.deepEqual(searches, ["repo:user/selected is:open is:pr assignee:reviewer", "repo:user/selected is:open is:pr author:reviewer"]);
});
