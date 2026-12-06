const {test} = require("node:test");
const assert = require("node:assert/strict");

function providers() {
  delete require.cache[require.resolve("../web/publishers.js")];
  return require("../web/publishers.js");
}
const response = (body, status = 200) => ({status, text: JSON.stringify(body)});

test("Stack Overflow exact names preserve duplicate-name profiles and cite Stack Exchange", async () => {
  const {stack_names} = providers();
  let calls = 0;
  const fetch = async (url, accept) => {
    calls++;
    const req = new URL(url);
    assert.equal(req.origin + req.pathname, "https://api.stackexchange.com/2.3/users");
    assert.equal(req.searchParams.get("site"), "stackoverflow");
    assert.equal(req.searchParams.get("inname"), "A & B");
    assert.equal(accept, "application/json");
    return response({items: [
      {user_id: 11, display_name: "A &amp; B", link: "https://untrusted.invalid"},
      {user_id: 12, display_name: "A &#38; B"}, {user_id: 12, display_name: "A & B"},
      {user_id: 13, display_name: "A & B & C"}, {user_id: -1, display_name: "A & B"}
    ]});
  };
  const hits = await stack_names("A & B", fetch);
  assert.deepEqual(hits.map(h => h.url), ["https://stackoverflow.com/users/11", "https://stackoverflow.com/users/12"]);
  assert.match(hits[0].evidence, /Stack Exchange Network/);
  hits[0].title = "mutated";
  assert.equal((await stack_names("a   & b", fetch))[0].title, "A & B");
  assert.equal(calls, 1);
});

test("Stack backoff applies to other names, including on error wrappers; quota exhaustion keeps valid results", async () => {
  for (const [status, body] of [[200, {items: [], backoff: 100}], [400, {error_id: 400, backoff: 80}], [200, {items: [], quota_remaining: 0}]]) {
    const {stack_names} = providers();
    const request = stack_names("Example One", async () => response(body, status));
    if (status === 200) assert.deepEqual(await request, []);
    else await assert.rejects(request);
    await assert.rejects(stack_names("Example Two", () => assert.fail("backoff bypass")), /limiting requests/);
  }
});

test("App Store lookup matches exact seller or developer metadata and excludes media", async () => {
  const {apple_publishers} = providers();
  const app = {wrapperType:"software", trackId:1, trackName:"Sample", sellerName:"Example",
    artworkUrl100:"https://private.invalid", trackViewUrl:"https://evil.invalid", artistName:"Other"};
  const hits = await apple_publishers("Example", async (url, accept) => {
    const req = new URL(url);
    assert.equal(req.origin + req.pathname, "https://itunes.apple.com/search");
    assert.equal(req.searchParams.get("entity"), "software");
    assert.equal(accept, "application/json");
    return response({results:[app, {...app,trackId:2,sellerName:"Other",artistName:"example"},
      {...app,trackId:3,sellerName:"Example Inc"}, {...app,wrapperType:"audiobook"}, {...app,trackId:"3"}]});
  });
  assert.deepEqual(hits.map(h => h.url), ["https://apps.apple.com/us/app/id1", "https://apps.apple.com/us/app/id2"]);
  assert.match(hits[0].evidence, /seller/); assert.match(hits[1].evidence,/developer/);
  assert.ok(!JSON.stringify(hits).includes(".invalid"));
});

test("Malformed provider responses, invalid terms and rate limits are distinct from no results", async () => {
  const {apple_publishers,stack_names} = providers();
  await assert.rejects(stack_names("Example", async () => ({status:200,text:"{}"})), /usable/);
  await assert.rejects(apple_publishers("\u0000Example", () => assert.fail("network")), /valid name/);
  await assert.rejects(apple_publishers("Example", async () => response({},429)), /limiting/);
  await assert.rejects(apple_publishers("Another", () => assert.fail("rate-limit bypass")), /limiting/);
});
