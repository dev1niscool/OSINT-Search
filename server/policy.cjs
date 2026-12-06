"use strict";
require("../web/registries.js");
const {checkRequest} = require("../web/bridge.js");

const cleanText = (value, max) => typeof value === "string" && !!value.trim() &&
  value.length <= max && !/[\p{Cc}\p{Cf}]/u.test(value);
const name = q => cleanText(q, 300);
const address = q => cleanText(q, 500);
const email = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9-]{1,63}$/i;
function params(u, rules) {
  const p = u.searchParams;
  return Array.from(p.keys()).length === Object.keys(rules).length &&
    Object.entries(rules).every(([k, check]) => p.getAll(k).length === 1 &&
      (typeof check === "string" ? p.get(k) === check : check(p.get(k))));
}
function wikidata(u) {
  switch (u.searchParams.get("action")) {
    case "wbsearchentities":
      return params(u, {action:"wbsearchentities", format:"json", type:"item", language:"en", uselang:"en",
        limit:n => n === "4" || n === "8", search:name});
    case "wbgetentities":
      return params(u, {action:"wbgetentities", format:"json", languages:"en", props:"labels|claims",
        ids:q => /^Q[1-9]\d{0,19}(?:\|Q[1-9]\d{0,19}){0,4}$/.test(q)});
    case "query":
      return params(u, {action:"query", list:"search", srnamespace:"0", srprop:"", srlimit:"5", format:"json",
        srsearch:q => q.length <= 550 && /^haswbstatement:"P1329=\+[0-9(). -]{5,63}(?:\|P1329=\+[0-9(). -]{5,63}){0,6}"$/.test(q)});
    default: return false;
  }
}
const ownerLiteral = "'(?:''|[\\p{L}\\p{M}\\p{N} .&,/-]){1,110}'";
const owners = new RegExp("^OWNER_NAME IN \\(" + ownerLiteral + "(?:," + ownerLiteral + "){0,2}\\)$", "u");
const parcelAddress = /^PROP_ADD = '\d+(?:''|[\p{L}\p{N} /-]){2,100}'(?: AND PROP_ZIP = '\d{5}')?$/u;
function county(u) {
  return params(u, {where:q => q.length <= 380 && (owners.test(q) || parcelAddress.test(q)),
    outFields:"LOCATOR,PROP_ADD,PROP_ZIP,TAXYR,OWNER_NAME,TOTASSMT", returnGeometry:"false", resultRecordCount:"8", f:"json"});
}
const legacy = {
  "www.wikidata.org": wikidata,
  "services2.arcgis.com": county,
  "api.stackexchange.com": u => params(u, {site:"stackoverflow", inname:name, pagesize:"20",
    sort:"reputation", order:"desc", filter:"!.2mo6jzyQs7wxcUY3L"}),
  "itunes.apple.com": u => params(u, {country:"us", media:"software", entity:"software", limit:"12", term:name}),
  "api.github.com": u => u.pathname.startsWith("/users/") ? !u.search : params(u, {q:q => /^"[\p{L}\p{M}\p{N} .'’&,()-]{2,100}" in:fullname type:org$/u.test(q), per_page:"5"}),
  "api.gleif.org": u => !u.search ?
    /^\/api\/v1\/lei-records\/[A-Z0-9]{18}\d{2}$/.test(u.pathname) &&
      globalThis.RegistryIdentifiers.normalize("lei",u.pathname.split("/").pop()) === u.pathname.split("/").pop() :
    u.pathname === "/api/v1/lei-records" && params(u, {"filter[entity.legalName]":name,"page[size]":"8"}),
  "photon.komoot.io": u => params(u, {q:q => address(q) && q.length >= 4, limit:"5"}),
  "api.crossref.org": u => params(u, {"query.author":name, rows:"20", select:"DOI,title,author"}),
  "www.ebi.ac.uk": u => params(u, {query:q => q.startsWith('AFF:"') && q.endsWith('"') &&
    email.test(q.slice(5,-1)) && !/["\\*?]/.test(q.slice(5,-1)),
    format:"json", resultType:"core", pageSize:"5"}),
  "geocoding.geo.census.gov": u => params(u, {address, benchmark:"Public_AR_Current", format:"json"}),
  "keys.openpgp.org": u => email.test(decodeURIComponent(u.pathname.slice("/vks/v1/by-email/".length)))
};
// All other approved families already have complete URL grammars in the shared
// bridge policy. New native-only hosts do not automatically become public routes.
const fixedFamilies = new Set([
  "rdap.arin.net","rdap.db.ripe.net","rdap.apnic.net","rdap.afrinic.net","rdap.lacnic.net",
  "keybase.io","gitlab.com","hashlookup.circl.lu","en.wikipedia.org",
  "data.delaware.gov","data.wa.gov","haveibeenpwned.com","crt.sh","index.commoncrawl.org",
  "archive.org","api.gravatar.com","api.datacite.org",
  "registry.npmjs.org","pypi.org","rubygems.org","codeberg.org","mastodon.social",
  "hacker-news.firebaseio.com","dev.to"
]);
function approved(raw, accept) {
  if (typeof raw !== "string" || raw.length > 8192 || !/^https:\/\//.test(raw) || !cleanText(raw,8192) ||
      typeof accept !== "string" || accept === "text/plain") throw new Error("Unapproved lookup.");
  const canonical = checkRequest(raw, accept);
  if (canonical !== raw) throw new Error("Noncanonical lookup.");
  const u = new URL(canonical);
  const valid = Object.hasOwn(legacy,u.hostname) ? legacy[u.hostname](u) : fixedFamilies.has(u.hostname);
  if (!valid) throw new Error("Invalid lookup parameters.");
  return u;
}
module.exports = {approved};
