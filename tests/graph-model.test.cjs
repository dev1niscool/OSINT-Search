const test = require("node:test");
const assert = require("node:assert/strict");
const {build} = require("../web/graph-model.js");

const source = {status:"ok", matches:1};
const fixture = () => ({
  observed_at:"2026-01-15", kind:"name", query:"Example Foundation",
  sources:{catalog:source, unavailable:{status:"error",message:"Rate limited."}},
  results:[{title:"Published contact",url:"https://example.org/staff",observations:[
    {source:"catalog",evidence:"The catalog lists this organization."}]}]
});
function countByType(model,type) {return model.nodes.filter(n=>n.type===type).length;}

test("legacy snapshots describe only the reported lookups and evidence",()=>{
  const m=build(fixture(),id=>id.toUpperCase());
  assert.deepEqual(m.nodes.map(n=>n.type),["query","source","source","record"]);
  assert.equal(m.edges.length,3);
  assert.equal(m.nodes[2].detail,"Rate limited.");
  assert.equal(m.edges[2].evidence,"The catalog lists this organization.");
  assert.equal(m.edges[2].url,"https://example.org/staff");
});

test("structured facts keep source evidence and child results remain leaves",()=>{
  const root=fixture();
  const origin={title:root.results[0].title,url:root.results[0].url,source:"catalog",field:"Public email",evidence:"Directory contact line"};
  const fact={kind:"email",value:"info@example.org",origins:[origin,origin]};
  const child={kind:fact.kind,value:fact.value,status:"ok",report:fixture()};
  child.report.connections={facts:[{kind:"phone",value:"123456",origins:[origin]}],children:[]};
  root.connections={facts:[fact],children:[child]};
  const m=build(root);
  assert.equal(countByType(m,"email"),1);assert.equal(countByType(m,"phone"),0);
  assert.equal(countByType(m,"record"),2);
  assert.deepEqual(m.edges.filter(e=>e.label==="Public email").map(e=>[e.evidence,e.url]),[[origin.evidence,origin.url]]);
  assert.equal(m.edges.filter(e=>e.label==="Follow-up search").length,2);
});

test("facts require a traceable source record and skipped lookups add no source",()=>{
  const root=fixture();
  root.connections={facts:[
    {kind:"email",value:"x@example.org",origins:[{source:"other",title:"Published contact",url:"https://example.org/staff"}]},
    {kind:"address",value:"Example Street",origins:[{source:"catalog",title:"Published contact",url:"https://example.org/staff"}]}],
    children:[{kind:"address",value:"Example Street",status:"skipped",message:"No source selected."}]};
  const m=build(root);
  assert.equal(countByType(m,"email"),0);
  assert.match(m.nodes.find(n=>n.type==="address").detail,/Skipped/);
  assert.equal(m.edges.filter(e=>e.label==="Follow-up search").length,0);
});

test("a citation with distinct observed titles retains every verified field connection",()=>{
  const root=fixture(), record=root.results[0], other="Second entry at the same URL";
  record.observations.push({source:"catalog",title:other,evidence:"Second entry email field"});
  root.connections={facts:[{kind:"email",value:"two@example.org",origins:[
    {source:"catalog",title:other,url:record.url,field:"CSV row 3 · email",evidence:"Second entry email field"}
  ]}]};
  const m=build(root);
  assert.equal(countByType(m,"email"),1);
  assert.ok(m.edges.some(edge=>edge.label==="CSV row 3 · email"));
});

test("all exported links are safe HTTPS citations and IBAN is masked",()=>{
  const root=fixture();root.results[0].url="javascript:alert(1)";
  assert.ok(build(root).nodes.every(n=>!n.url));
  assert.ok(build(root).edges.every(e=>!e.url));
  const m=build({...root,kind:"iban",query:"GB82WEST12345698765432",sources:{},results:[]});
  assert.equal(m.nodes.length,1);assert.doesNotMatch(JSON.stringify(m),/GB82/);
});

test("username source edges require a published record citation",()=>{
  const report={...fixture(),kind:"username",query:"publicsample"};
  assert.equal(build(report).edges.length,2);
  report.results[0].url="javascript:alert(1)";
  assert.equal(build(report).edges.length,0);
  report.results=[];
  assert.equal(build(report).nodes.length,1);
});
