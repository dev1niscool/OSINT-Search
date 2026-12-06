const test = require("node:test");
const assert = require("node:assert/strict");
require("../web/username-records.js");
const core = require("../web/core.js");
const graph = require("../web/connections.js");

const cases = [
  ["github_profile","ExampleOrg","https://api.github.com/users/ExampleOrg",
    {login:"ExampleOrg",id:1,type:"Organization"}, "https://github.com/ExampleOrg","login"],
  ["codeberg_profile","ExampleOrg","https://codeberg.org/api/v1/users/ExampleOrg",
    {login:"ExampleOrg",id:2,visibility:"public"}, "https://codeberg.org/ExampleOrg","login"],
  ["mastodon_social","ExampleOrg","https://mastodon.social/api/v1/accounts/lookup?acct=ExampleOrg",
    {acct:"ExampleOrg",username:"ExampleOrg",id:"3"}, "https://mastodon.social/@ExampleOrg","acct"],
  ["hackernews_profile","ExampleOrg","https://hacker-news.firebaseio.com/v0/user/ExampleOrg.json",
    {id:"ExampleOrg",created:1504767600}, "https://news.ycombinator.com/user?id=ExampleOrg","id"],
  ["dev_profile","ExampleOrg","https://dev.to/api/users/by_username?url=ExampleOrg",
    {username:"ExampleOrg",id:5,type_of:"user"}, "https://dev.to/ExampleOrg","username"]
];
const sent = (status, value) => async () => ({status, text:JSON.stringify(value)});
const lookup = (id, query, fetch) => core.search({kind:"username",query,sources:[id],fetch});

test("each user-selected provider makes one exact first-party request and cites only that profile",async () => {
  for (const [id, q, expected, row, citation] of cases) {
    let calls = 0;
    const extra = {html_url:"https://untrusted.invalid/",url:"https://untrusted.invalid/",email:"private@example.invalid",about:"ignored html",name:"Untrusted Alias",submitted:[9999]};
    const result = await graph.search({kind:"username",query:q,sources:[id],follow:true,followSources:["openpgp"],
      fetch:async (url,accept) => {
        calls++; assert.equal(url,expected);assert.equal(accept,"application/json");
        return {status:200,text:JSON.stringify({...row,...extra})};
      }});
    assert.equal(calls,1); assert.equal(result.sources[id].matches,1);
    assert.equal(result.results[0].url,citation);
    assert.equal(result.connections.enabled,false);
    assert.deepEqual(result.connections.facts,[]);
    assert.doesNotMatch(JSON.stringify(result.results),/untrusted|private@example|ignored html|9999/i);
  }
});

test("a missing or differing exact handle stays distinct from a transport error or malformed data",async () => {
  for (const [id,q,,row,,key] of cases) {
    const absent=await lookup(id,q,sent(404,null)); assert.deepEqual(absent.sources[id],{status:"ok",matches:0});
    const wrong=await lookup(id,q,sent(200,{...row,[key]:"OtherOrg"})); assert.equal(wrong.sources[id].matches,0);
    const malformed=await lookup(id,q,sent(200,{})); assert.equal(malformed.sources[id].status,"error");
    const limited=await lookup(id,q,sent(429,{})); assert.equal(limited.sources[id].status,"error");
  }
  const nullUser=await lookup("hackernews_profile","ExampleOrg",sent(200,null)); assert.equal(nullUser.sources.hackernews_profile.matches,0);
  const cased=await lookup("hackernews_profile","exampleorg",sent(200,{id:"ExampleOrg",created:1})); assert.equal(cased.sources.hackernews_profile.matches,0);
});

test("single-provider policy rejects sweeps and provider handle policies prevent a request",async () => {
  const values=[["github_profile","test--handle"],["codeberg_profile","a..b"],["codeberg_profile","SeArCh"],["dev_profile","a-b"],
    ["hackernews_profile","a.b"],["mastodon_social","user-name"]];
  let calls=0;
  const never=async()=>{calls++;throw new Error("unexpected dispatch")};
  for (const [id,q] of values) {
    const r=await lookup(id,q,never);assert.equal(r.sources[id].status,"error");
  }
  await assert.rejects(core.search({kind:"username",query:"sample",sources:["dev_profile","github_profile"],fetch:never}), /one service/);
  await assert.rejects(lookup("mastodon_social","alice@other.invalid",never));
  await assert.rejects(lookup("github_profile","a/b",never));
  assert.equal(calls,0);
});

test("remote, inaccessible or restricted profiles cannot be reported as local public account matches",async () => {
  const q="ExampleOrg";
  const c=await lookup("codeberg_profile",q,sent(200,{login:q,id:2,visibility:"limited"}));assert.equal(c.results.length,0);
  for(const other of [{acct:q+"@elsewhere.invalid",username:q,id:"3"}, {acct:q,username:q,id:"3",suspended:true}]){
    const r=await lookup("mastodon_social",q,sent(200,other));assert.equal(r.results.length,0);
  }
  const s=await lookup("dev_profile",q,sent(200,{username:q,type_of:"organization",id:1}));assert.equal(s.results.length,0);
});
