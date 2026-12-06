const test=require("node:test");
const assert=require("node:assert/strict");
require("../web/notice-data.js");
require("../web/verified-domain-import.js");
const engine=require("../web/core.js");
const graph=require("../web/connections.js");
const imports=globalThis.VerifiedDomainImport;
const source="verified_domain_import";
const email="Fixture+test@example.org";
const scope={email,domain:"EXAMPLE.ORG"};
const synthetic=JSON.stringify({"unrelated":["Adobe"],"Fixture+test":["Dropbox","NotInTheBundledCatalog","Dropbox"]});
const never=()=>assert.fail("private account lookup sent a request");

test("documented domain export exposes just one exact alias and locally cited catalog matches",async()=>{
  const session=imports.parse(synthetic,scope);
  assert.deepEqual(Object.keys(session),["email"]);
  const r=await graph.search({kind:"email",query:email,verifiedDomainImport:session,sources:[source],follow:true,fetch:never});
  assert.equal(r.private,true);assert.equal(r.sources[source].matches,1);
  assert.equal(r.results[0].url,"https://haveibeenpwned.com/Breach/Dropbox");
  assert.match(r.results[0].observations[0].evidence,/supplied export/);
  assert.match(r.sources[source].message,/1 additional reference.*cannot authenticate/);
  assert.deepEqual(r.connections.facts,[]);assert.deepEqual(r.connections.children,[]);
  assert.doesNotMatch(JSON.stringify([r,session]),/unrelated|Adobe|NotInTheBundledCatalog/);
  assert.throws(()=>engine.compare(r,r),/private/i);
});

test("domain checks, revocation and forged sessions block reuse for another account",async()=>{
  assert.throws(()=>imports.parse(synthetic,{email,domain:"different.example.org"}),/exact domain/);
  const session=imports.parse(synthetic,scope);
  for (const [query,token] of [["another@example.org",session],[email,{email}]]) {
    const r=await engine.search({kind:"email",query,sources:[source],verifiedDomainImport:token,fetch:never});
    assert.equal(r.private,true);assert.equal(r.sources[source].status,"error");
  }
  imports.release(session);
  const revoked=await engine.search({kind:"email",query:email,sources:[source],verifiedDomainImport:session,fetch:never});
  assert.equal(revoked.sources[source].status,"error");
  await assert.rejects(graph.search({kind:"name",query:"Test",rows:[],follow:true,followSources:[source],fetch:never}),/follow-up/);
});

test("unknown references and absent or differently cased aliases cannot become positive public matches",async()=>{
  for(const [text,pattern] of [['{"Fixture+test":["UnknownServiceID"]}',/1 additional reference/],['{"fixture+test":["Dropbox"]}',/no entry/],["{}",/no entry/]]){
    const r=await engine.search({kind:"email",query:email,sources:[source],verifiedDomainImport:imports.parse(text,scope),fetch:never});
    assert.equal(r.results.length,0);assert.match(r.sources[source].message,pattern);
    assert.doesNotMatch(JSON.stringify(r),/UnknownServiceID|fixture\+test@/);
  }
});

test("malformed, oversized, credential, metadata and full-mailbox formats are rejected without echoing input",()=>{
  const bad=['a@example.org:sample-password','[{"email":"a@example.org","password":"sample-password"}]',
    '{"a@example.org":["Dropbox"]}','{"user":{"password":"sample-password"}}','{"domain":"example.org"}',
    '{"user":["unrelated@example.org"]}','{"user":["https://example.net/credential"]}','{"user":[]}',
    '{"user":["Dropbox"],"Fixture+test":["Dropbox"],"Fixture+test":["Another"]}','{"user":["Dropbox"],}',
    '{"user":["Dropbox"]} trailing','{"good":["Dropbox"],"bad":null}','x'.repeat(4*1024*1024+1)];
  for(const text of bad) assert.throws(()=>imports.parse(text,scope),e=>!/sample-password|credential|unrelated@example/.test(e.message));
});
