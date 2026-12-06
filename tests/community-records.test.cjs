"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const records = require("../web/community-records.js");
const display = value => typeof value === "string" ? value.trim() : "";
const deps = result => ({display, json: async () => result});

test("Keybase limits each lookup to the exact handle and displays only the current fingerprint", async () => {
  let request;
  const fp = "a".repeat(40);
  const profile = {status:{code:0}, them:{basics:{username:"example",status:0},
    public_keys:{primary:{status:0,key_fingerprint:fp,bundle:"do not display"}},
    proofs_summary:{all:["unrelated account"]}}};
  const rows = await records.keybase_profile.lookup("Example", {json: async url => (request = url, profile)});
  assert.equal(request, "https://keybase.io/_/api/1.0/user/lookup.json?username=example&fields=basics%2Cpublic_keys");
  assert.equal(rows[0].url, "https://keybase.io/example");
  assert.ok(rows[0].evidence.includes(fp.toUpperCase()));
  assert.doesNotMatch(JSON.stringify(rows), /do not display|unrelated account/);
  profile.them.public_keys.primary.status = 1;
  assert.doesNotMatch((await records.keybase_profile.lookup("example", deps(profile)))[0].evidence, /fingerprint/);
  profile.them.basics.username = "different";
  assert.deepEqual(await records.keybase_profile.lookup("example", deps(profile)), []);
  assert.deepEqual(await records.keybase_profile.lookup("example", deps({status:{code:205,name:"NOT_FOUND"}})), []);
  await assert.rejects(records.keybase_profile.lookup("example", deps({status:{code:500}})));
  await assert.rejects(records.keybase_profile.lookup("user,another", {json: assert.fail}), /username/);
});

test("GitLab returns only directly owned public projects whose namespace and URL agree", async () => {
  const good = {visibility:"public",namespace:{kind:"group",full_path:"gitlab-org"},path:"runner",
    name:"GitLab Runner",path_with_namespace:"gitlab-org/runner",web_url:"https://gitlab.com/gitlab-org/runner"};
  const items = [good,{...good,visibility:"private"}, {...good,namespace:{kind:"user",full_path:"gitlab-org"}},
    {...good,path_with_namespace:"gitlab-org/child/runner"}, {...good,web_url:"https://example.com/redir"}];
  const rows = await records.gitlab_group.lookup("GitLab-org", {display, json:async (url,allowMissing) => {
    assert.equal(url, "https://gitlab.com/api/v4/groups/gitlab-org/projects?visibility=public&with_shared=false&include_subgroups=false&simple=true&per_page=5&page=1");
    assert.equal(allowMissing, true);
    return items;
  }});
  assert.deepEqual(rows.map(row => row.url),[good.web_url]);
  assert.deepEqual(await records.gitlab_group.lookup("unknown", deps(null)), []);
  await assert.rejects(records.gitlab_group.lookup("a/b", {json:assert.fail}), /group handle/);
  await assert.rejects(records.gitlab_group.lookup("test", deps({message:"Forbidden"})), /unexpected/);
});

test("Wikipedia links a single exact mainspace title or its documented redirect", async () => {
  const wiki = records.wikipedia_title.lookup;
  const page = {pageid:974,ns:0,title:"Ada Lovelace"};
  const q = {pages:[page]};
  const rows = await wiki("Ada Lovelace", {json:async url => {
    assert.equal(url, "https://en.wikipedia.org/w/api.php?action=query&format=json&formatversion=2&prop=pageprops&ppprop=disambiguation&redirects=1&titles=Ada+Lovelace");
    return {query:q};
  }});
  assert.equal(rows[0].url,"https://en.wikipedia.org/?curid=974");
  assert.deepEqual(await wiki("Unrelated title",deps({query:q})),[]);
  const r = {pages:[page],redirects:[{from:"Ada Byron",to:page.title}]};
  assert.match((await wiki("Ada Byron",deps({query:r})))[0].evidence,/redirect/);
  for (const invalid of [{...page,pageprops:{disambiguation:""}},{...page,ns:2},{missing:true,ns:0}]) {
    assert.deepEqual(await wiki(page.title,deps({query:{pages:[invalid]}})),[]);
  }
  await assert.rejects(wiki("First|Second",{json:assert.fail}), /single/);
  await assert.rejects(wiki("Ada",deps({error:{code:"busy"}})), /unexpected/);
});

test("Open Library cites exact author records; it respects rate and cache limits", async t => {
  let now = 1500, calls = 0;
  t.mock.method(Date,"now",() => now);
  const authors = records.openlibrary_authors.lookup;
  const io = {display, json:async url => {
    calls++;
    assert.equal(url, "https://openlibrary.org/search/authors.json?q=Jane+Austen&limit=5");
    return {docs:[{key:"OL21594A",name:"Jane Austen"},{key:"OL1A",name:"Jane Austen Smith"},
      {key:"../../elsewhere",name:"Jane Austen"}]};
  }};
  const rows = await authors("Jane Austen", io);
  assert.deepEqual(rows.map(row => row.url), ["https://openlibrary.org/authors/OL21594A"]);
  rows[0].title="changed in caller";
  assert.equal((await authors("JANE AUSTEN", io))[0].title,"Jane Austen");
  assert.equal(calls,1);
  await assert.rejects(authors("Other Author",io),/one request per second/);
  now+=1001;
  await assert.rejects(authors("Other Author",deps({})),/unexpected/);
  await assert.rejects(authors("name:*",{json:assert.fail}),/name/);
});
