const test = require("node:test");
const assert = require("node:assert/strict");
require("../web/catalog-items.js");
const {normalize} = globalThis.CatalogItemIdentifiers;
const {datacite_doi, archive_item} = globalThis.CatalogItemRecords;
const display = value => typeof value === "string" ? value : "";

test("a DOI returns the exact publisher catalog entry without following its external URL", async () => {
  const calls = [];
  const id = "10.14454/3w3z-sa82";
  const record = {data:{id,type:"dois",attributes:{doi:id,state:"findable",titles:[{title:"Metadata Schema"}],publicationYear:2024,
    publisher:"DataCite",types:{resourceTypeGeneral:"Text"},url:"https://untrusted.invalid/document"}}};
  const hit = await datacite_doi.lookup(id.toUpperCase(), {display,json:async (url,missing)=>{calls.push([url,missing]);return record;}});
  assert.deepEqual(calls,[["https://api.datacite.org/dois/"+id,true]]);
  assert.equal(hit[0].url,calls[0][0]);
  assert.equal(hit[0].title,"Metadata Schema");
  record.data.id = "10.1000/other";
  await assert.rejects(datacite_doi.lookup(id,{display,json:async()=>record}),/unexpected DOI/);
  assert.deepEqual(await datacite_doi.lookup(id,{display,json:async()=>null}),[]);
});
test("the archive adapter requests metadata only and distinguishes absence from failure", async () => {
  const lookup = (data,id="prelinger") => archive_item.lookup(id,{display,json:async(url,missing)=>{
    assert.equal(url,"https://archive.org/metadata/"+id+"/metadata");assert.equal(missing,true);return data;}});
  const [record] = await lookup({result:{title:"Prelinger Archives",mediatype:"collection",identifier:"prelinger",external_identifier:"OTHER"}});
  assert.equal(record.url,"https://archive.org/details/prelinger");assert.match(record.evidence,/collection/);
  assert.deepEqual(await lookup({error:"Couldn't locate item 'prelinger'"}),[]);
  await assert.rejects(lookup({error:"Please retry later"}));
  await assert.rejects(lookup({result:{identifier:"elsewhere",title:"Wrong"}}));
});
test("catalog identifiers cannot contain alternate paths, URL parameters or control characters", () => {
  for(const s of ["10.1234/a/b","10.1234/..","10.1234/a%2Fb","10.1234/a?x","https://doi.org/10.1234/a","10.1234/a\n"])
    assert.throws(()=>normalize("doi",s));
  for(const s of ["X/Y",".","..","a..b","a%2Fb","@user","https://archive.org","id#section","a".repeat(101)])
    assert.throws(()=>normalize("archive_id",s));
  assert.equal(normalize("archive_id","NASA_1990-A"),"NASA_1990-A");
});
