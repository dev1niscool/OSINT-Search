const test = require("node:test");
const assert = require("node:assert/strict");
require("../web/notice-data.js");
require("../web/local-notices.js");
require("../web/breach-notices.js");
const engine = require("../web/core.js");
const conn = require("../web/connections.js");
const source = "official_notice_index";

test("local service notices match exact name or domain with separate incident and publication dates", async () => {
  for (const [kind,query] of [["name"," DROPBOX  "],["domain","DROPBOX.COM"]]) {
    const r=await engine.search({kind,query,sources:[source]});
    const entry=r.results.find(v=>v.url==="https://haveibeenpwned.com/Breach/Dropbox");
    assert.ok(entry); assert.equal(r.sources[source].status,"ok");
    const evidence=entry.observations[0].evidence;
    assert.match(evidence,/Have I Been Pwned.*Incident date 2012-07-01.*Added to HIBP 2016-08-31/);
    assert.match(evidence,/Published data categories:.*Email addresses/);
    assert.match(evidence,/CC BY 4.0/);
  }
  for (const [kind,query] of [["name","Drop"],["domain","docs.dropbox.com"],["domain","unlisted.example"]]) {
    const r=await engine.search({kind,query,sources:[source],fetch:()=>assert.fail("local catalog sent a request")});
    assert.deepEqual(r.sources[source],{status:"ok",matches:0});
  }
});

test("agency notices preserve each filing, separate start and filing dates, and produce no contact pivots",async () => {
  const r=await conn.search({kind:"name",query:"Washington State Department of Licensing",sources:[source],follow:true});
  const entry=r.results.find(x=>x.url==="https://data.wa.gov/resource/sb4j-ca4h.json?id=16269");
  assert.ok(entry);
  assert.match(entry.observations[0].evidence,/Washington State Attorney General.*Filed 2024-01-30.*Reported start 2023-10-25/);
  assert.ok(r.results.some(x=>x.url.endsWith("id=13147")));
  assert.equal(r.connections.facts.length,0);
  assert.equal(r.connections.children.length,0);
});

test("live and local operator evidence uses the same published citation",async () => {
  const row={Name:"Dropbox",Title:"Dropbox",Domain:"dropbox.com",BreachDate:"2012-07-01",PwnCount:68648009,
    Attribution:null,IsVerified:true,IsRetired:false,IsSpamList:false,IsFabricated:false,IsMalware:false,IsStealerLog:false,DataClasses:["Email addresses"]};
  let calls=0;
  const r=await engine.search({kind:"domain",query:"dropbox.com",sources:[source,"hibp_notices"],fetch:async()=>{
    calls++;return {status:200,text:JSON.stringify([row])};
  }});
  assert.equal(calls,1);
  assert.ok(r.results.some(v=>v.observations.map(o=>o.source).join(",")===[source,"hibp_notices"].join(",")));
});

test("offline snapshot holds only the documented metadata fields, and missing catalogs report a source failure",async () => {
  const snapshot=globalThis.NoticeSnapshot;
  const waKeys=new Set(["id","organization","filed","started","cause","affected"]);
  const hibpKeys=new Set(["id","title","domain","incident","indexed","accounts","classes"]);
  assert.match(snapshot.asOf,/^\d{4}-\d{2}-\d{2}$/);
  assert.ok(snapshot.washington.length>1000 && snapshot.washington.every(row=>Object.keys(row).every(k=>waKeys.has(k))));
  assert.ok(snapshot.hibp.length>500 && snapshot.hibp.every(row=>Object.keys(row).every(k=>hibpKeys.has(k))));
  try {
    delete globalThis.NoticeSnapshot;
    const r=await engine.search({kind:"name",query:"Dropbox",sources:[source]});
    assert.equal(r.sources[source].status,"error");
  } finally {globalThis.NoticeSnapshot=snapshot;}
});
