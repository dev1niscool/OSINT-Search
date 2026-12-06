const {test} = require("node:test");
const assert = require("node:assert/strict");
require("../web/public-records.js");
require("../web/county.js");
require("../web/reference-records.js");
require("../web/registries.js");
const core = require("../web/core.js");
const connections = require("../web/connections.js");

const csv = core.parseCSV("name,phone,email,address,title,url\n" +
  "Avery Example,+1-202-555-0142,one@example.org,,Meeting minutes,https://example.org/records\n" +
  "Avery Example,+12025550142,two@example.org,,Conference program,https://example.org/records\n" +
  "Different Name,+12025550142,leaf@example.org,1 Public Plaza,Separate citation,https://example.org/other\n" +
  "Avery Example,,one@example.org,,Newsletter,https://example.org/third\n");

test("matched rows keep separate citations, row/field association and titles; one hop only", async () => {
  const r = await connections.search({kind:"name",query:"Avery Example",rows:csv,follow:true});
  assert.equal(r.sources.local.matches,2);
  assert.equal(r.results.find(x=>x.url.endsWith("records")).observations.length,2);
  const phone=r.connections.facts.find(f=>f.kind==="phone");
  assert.equal(phone.value,"+12025550142");
  assert.deepEqual(phone.origins.map(o=>o.title),["Meeting minutes","Conference program"]);
  assert.match(phone.origins[1].field,/CSV row 3/);
  assert.equal(r.connections.facts.find(f=>f.value==="one@example.org").origins.length,2);
  assert.deepEqual(r.connections.children.map(c=>c.value).sort(),["+12025550142","one@example.org","two@example.org"].sort());
  const child = r.connections.children.find(c=>c.kind==="phone");
  assert.equal(child.status,"ok");
  assert.equal(child.report.results.find(x=>x.title==="Separate citation").observations[0].facts.find(f=>f.kind==="address").value,"1 Public Plaza");
  assert.ok(!child.report.connections);
});

test("words in titles and evidence are never turned into new contacts; follow false is offline",async () => {
  const rows=core.parseCSV("name,title,url\nTest,Please email unlinked@example.org at 123 Street,https://example.org/test");
  const silent=()=>assert.fail("unexpected network");
  const e=await connections.search({kind:"name",query:"Test",rows,follow:true,followSources:["gravatar"],fetch:silent});
  assert.equal(e.connections.facts.length,0); assert.equal(e.connections.children.length,0);
  const none=await connections.search({kind:"name",query:"Avery Example",rows:csv,follow:false,followSources:["gravatar"],fetch:silent});
  assert.ok(none.connections.facts.length); assert.deepEqual(none.connections.children,[]);
  const self=await connections.search({kind:"email",query:"one@example.org",rows:csv,follow:true});
  assert.ok(!self.connections.children.some(c=>c.value==="one@example.org"));
});

test("child provider selection, original co-occurrence and provider error survive partial results", async () => {
  const requests=[];
  const r=await connections.search({kind:"name",query:"Avery Example",rows:csv,follow:true,followSources:["openpgp","openpgp"],
    fetch:async(url)=>{requests.push(new URL(url));return {status:429,text:""};}});
  assert.equal(requests.length,2);
  assert.ok(requests.every(u=>u.hostname==="keys.openpgp.org"));
  assert.equal(r.connections.children.find(c=>c.kind==="email").status,"partial");
  assert.equal(r.connections.children.find(c=>c.kind==="phone").status,"ok");
  const skipped=await connections.search({kind:"name",query:"Avery Example",rows:csv,followRows:null,follow:true});
  assert.ok(skipped.connections.children.every(c=>c.status==="skipped"));
});

test("eight unique eligible children limit follow-up processing while retaining all direct facts", async () => {
  const rows=core.parseCSV("name,email,title,url\n" + Array.from({length:12},(_,i)=>
    "Example,person" + i + "@example.org,Listing,https://example.org/record").join("\n"));
  const r=await connections.search({kind:"name",query:"Example",rows,follow:true});
  assert.equal(r.connections.facts.length,12);
  assert.equal(r.connections.children.length,r.connections.limit);
  assert.equal(r.connections.truncated,4);
});

test("all-direct option checks every eligible seed value and contacts from children remain leaves", async () => {
  const mailboxes = Array.from({length:13}, (_,i) => "desk" + i + "@example.org");
  const rows=core.parseCSV("name,email,address,title,url\n" + mailboxes.map(email =>
    "Example," + email + ",,Directory,https://example.org/directory").join("\n") +
    "\nSeparate,desk12@example.org,1 Fictional Road,Leaf,https://example.org/leaf");
  const requests=[];
  const r=await connections.search({kind:"name",query:"Example",rows,follow:true,followAll:true,
    followSources:["openpgp"],fetch:async url => {requests.push(url); return {status:404,text:""};}});
  assert.deepEqual(r.connections.children.map(c => c.value), mailboxes);
  assert.equal(requests.length, mailboxes.length);
  assert.equal(r.connections.truncated,0);
  assert.ok(r.connections.children.every(c => !c.report.connections));
  assert.ok(r.connections.children.at(-1).report.results.some(item => item.title === "Leaf"));
  assert.ok(!r.connections.facts.some(f => f.value === "1 Fictional Road"));
});

test("on-device all-direct work lets a pending cancel interrupt a long series of local lookups", async () => {
  const rows=core.parseCSV("name,email,title,url\n" + Array.from({length:30},(_,i) =>
    "Example,desk" + i + "@example.org,Directory,https://example.org/directory").join("\n"));
  const controller=new AbortController();
  const pending=connections.search({kind:"name",query:"Example",rows,follow:true,followAll:true,signal:controller.signal});
  setTimeout(() => controller.abort(), 0);
  await assert.rejects(pending, e => e.name === "AbortError");
});

test("cancellation blocks the next adapter request and child scheduling",async () => {
  let count=0;
  const c=new AbortController();
  await assert.rejects(connections.search({kind:"name",query:"Test Institute",sources:["wikidata_contacts"],follow:true,signal:c.signal,
    fetch:async()=>{count++;c.abort();return {status:200,text:JSON.stringify({search:[{id:"Q123",label:"Test Institute"}]})};}}),
    e=>e.name==="AbortError");
  assert.equal(count,1);
  const childCancel=new AbortController();
  await assert.rejects(connections.search({kind:"name",query:"Avery Example",rows:csv,follow:true,followSources:["gravatar","openpgp"],signal:childCancel.signal,
    fetch:async()=>{count++;childCancel.abort();return {status:404,text:""};}}),e=>e.name==="AbortError");
  assert.equal(count,2);
});

test("organization source extracts only validated contact properties of eligible, nonhuman entities",async()=>{
  function claim(prop,value,rank="normal"){return {rank,mainsnak:{property:prop,snaktype:"value",datavalue:{value}}};}
  const claims={P31:[claim("P31",{id:"Q166118"})],P1329:[claim("P1329","+1-202-555-0142"),claim("P1329","+1-555-999-0000","deprecated")],
    P968:[claim("P968","mailto:archive@example.org"),claim("P968","https://other.test"),claim("P968","mailto:a@example.org?subject=x")],
    P6375:[claim("P6375",{text:"1 Archive Street"})]};
  const r=await connections.search({kind:"name",query:"Test Archive",sources:["wikidata_contacts"],follow:false,fetch:async(url)=>{
    const p=new URL(url).searchParams;
    if (p.get("action")==="wbsearchentities") return {status:200,text:JSON.stringify({search:[
      {id:"Q1",label:"Test Archive"},{id:"Q2",label:"Test Archive"},{id:"Q3",label:"Different record"}]})};
    assert.equal(p.get("ids"),"Q1|Q2");
    return {status:200,text:JSON.stringify({success:1,entities:{
      Q1:{claims,labels:{en:{value:"Test Archive"}}},Q2:{claims:{...claims,P31:[...claims.P31,claim("P31",{id:"Q5"})]}}}})};
  }});
  assert.equal(r.results.length,1);
  assert.deepEqual(r.connections.facts.map(f=>f.value),["+12025550142","archive@example.org","1 Archive Street"]);
  assert.ok(r.connections.facts.every(f=>f.origins[0].url==="https://www.wikidata.org/wiki/Q1"));
});

test("offline IBAN validation retains no bank account identifier in the report",async()=>{
  const ref="GB82 WEST 1234 5698 7654 32";
  const report=await connections.search({kind:"iban",query:ref,follow:true,fetch:()=>assert.fail()});
  assert.equal(report.query,"GB ••••");
  assert.doesNotMatch(JSON.stringify(report), /WEST|765432/);
  assert.throws(()=>core.compare(report,report),/cannot be compared/);
});

test("registry mode uses the selected authority and decodes RDAP JSON via the native transport",async()=>{
  const authority=global.RegistryIdentifiers.authority("ip","8.8.8.8");
  await assert.rejects(core.search({kind:"ip",query:"8.8.8.8",sources:["rdap_lacnic"],fetch:()=>assert.fail()}),/registry responsible/);
  let called=0;
  const r=await core.search({kind:"ip",query:"8.8.8.8",sources:[authority],fetch:async(url,accept)=>{
    called++; assert.equal(accept,"application/rdap+json"); return {status:404,text:""};}});
  assert.equal(called,1); assert.equal(r.sources[authority].status,"ok");
});
