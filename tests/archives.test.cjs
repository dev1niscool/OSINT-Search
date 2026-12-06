const test = require("node:test");
const assert = require("node:assert/strict");
require("../web/archives.js");
const {commoncrawl_homepage: cc, crtsh_certificate: crt} = globalThis.ArchiveRecords;

test("Common Crawl requests one exact homepage index entry and cites the metadata", async () => {
  const url = "https://index.commoncrawl.org/CC-MAIN-2026-47-index?url=example.org%2F&matchType=exact&output=json&fl=url%2Ctimestamp%2Cstatus&limit=1";
  const hits = await cc.lookup("example.org", {json: async (request, allowMissing) => {
    assert.equal(request, url);
    assert.equal(allowMissing, true);
    return {url: "https://example.org/", timestamp: "20261106231853", status: "200", filename: "discard"};
  }});
  assert.deepEqual(hits.map(hit => hit.url), [url]);
  assert.match(hits[0].evidence, /2026-11-06T23:18:53Z.*200/);
  assert.doesNotMatch(JSON.stringify(hits), /discard/);
});

test("Common Crawl requires exact returned homepage identity and a valid timestamp and status", async () => {
  assert.deepEqual(await cc.lookup("example.org", {json: async () => null}), []);
  for (const url of ["https://www.example.org/", "https://example.org/home", "https://user@example.org/",
    "https://example.org/?q=redirect", "file://example.org/"]) {
    assert.deepEqual(await cc.lookup("example.org", {json: async () => ({url})}), []);
  }
  for (const [timestamp, status] of [["20261131010101","200"], ["20261106231853","ok"]]) {
    await assert.rejects(cc.lookup("example.org", {json: async () => ({url:"https://example.org",timestamp,status})}));
  }
});

test("crt.sh requests strict equality and suppresses SANs, duplicate ids and wildcard-only records", async () => {
  const hits = await crt.lookup("example.org", {json: async u => {
    assert.equal(u, "https://crt.sh/?q=example.org&match=%3D&output=json&exclude=expired");
    return [{name_value:"example.ORG\nnot-requested.example.org", id:222}, {name_value:"example.org",id:222},
      {name_value:"*.example.org",id:333}, {name_value:"example.org",id:111, url:"https://other.invalid"}];
  }});
  assert.deepEqual(hits.map(h=>h.url), ["https://crt.sh/?id=222"]);
  assert.match(hits[0].evidence, /2 distinct/);
  assert.doesNotMatch(JSON.stringify(hits), /not-requested|other\.invalid/);
  assert.deepEqual(await crt.lookup("example.org", {json: async () => []}), []);
  await assert.rejects(crt.lookup("example.org", {json: async () => [{id:"bad",name_value:"example.org"}]}));
});

test("neither archive adapter accepts a wildcard, an account, URLs or hostname-search parameters", async () => {
  for (const source of [cc, crt]) for (const raw of ["www.example.org/path", "%.example.org","example.org?filter=*",
    "*.example.org","person@example.org","example.org:80","https://example.org/","127.0.0.1"]) {
    await assert.rejects(source.lookup(raw, {json: () => assert.fail("outbound request")}), /hostname/);
  }
});
