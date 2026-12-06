const test = require("node:test");
const assert = require("node:assert/strict");
require("../web/registries.js");

const {normalize, authority} = globalThis.RegistryIdentifiers;
const sources = globalThis.RegistryRecords;
const display = value => typeof value === "string" ? value : "";

test("offline authority selection covers five registries and compressed IPv6", () => {
  const cases = [
    ["ip", "196.216.2.1", "rdap_afrinic"], ["asn", "AS4608", "rdap_apnic"],
    ["asn", "23", "rdap_arin"], ["asn", "as3333", "rdap_ripe"],
    ["asn", "AS28000", "rdap_lacnic"], ["ip", "2001:067C:02E8:0:0:0:0:1", "rdap_ripe"]
  ];
  for (const [kind, raw, id] of cases) assert.equal(authority(kind, raw), id);
  assert.equal(normalize("ip", cases[5][1]), "2001:67c:2e8::1");
  assert.equal(normalize("asn", " as3333 "), "AS3333");
  assert.equal(authority("asn", "4199999999"), null);
});

test("invalid, ambiguous and nonpublic inputs cannot reach a registry", async () => {
  const ips = ["", "example.org", "10.0.0.1", "127.0.0.1", "224.0.0.1", "169.254.169.254",
    "100.100.1.2", "192.168.9.12", "192.0.2.10", "198.19.9.9", "203.0.113.0", "255.255.255.255",
    "8.8.8.8/32", "8.8.8.8:999", "8.8.008.8", "0x08080808", "1234", "::1", "::ffff:8.8.8.8",
    "2001:db8::1", "3fff::1", "64:ff9b::1", "ff01::1", "fe80::1%eth0", "2002::1", "fd00::1",
    "2001::::1", "2001:abcd::1/64", "[2606:4700::1]", "193.0.0.0\n", "11.12.13.14?x=2"];
  for (const ip of ips) assert.throws(() => normalize("ip", ip), Error, ip);
  for (const asn of ["AS0", "AS23456", "AS64500", "AS65000", "AS65535", "AS65551", "AS04260",
    "4200000001", "4294967295", "AS1:0", "AS-1", "AS123.42", "321/24", {toString: () => "AS3333"}]) {
    assert.throws(() => normalize("asn", asn));
  }
  let count = 0;
  await assert.rejects(sources.rdap_arin.lookup("AS3333", {json: () => count++}), /different registry/);
  await assert.rejects(sources.rdap_apnic.lookup("192.168.0.1", {json: () => count++}), /public/);
  assert.equal(count, 0);
});

test("RDAP lookup requests exactly one fixed public endpoint and suppresses extraneous fields", async () => {
  const calls = [];
  const fake = {
    objectClassName: "ip network", startAddress: "193.0.0.0", endAddress: "193.0.7.255", name: "RIPE-NCC",
    handle: "report unwanted network ranges", links: [{href: "https://other.invalid/"}],
    entities: [{vcardArray: ["vcard", [["email", {}, "text", "hide@example.invalid"]]]}]
  };
  const results = await sources.rdap_ripe.lookup("193.0.0.1", {display, json: (...args) => {calls.push(args); return fake;}});
  assert.deepEqual(calls, [["https://rdap.db.ripe.net/ip/193.0.0.1", true, "application/rdap+json"]]);
  assert.equal(results.length, 1);
  assert.equal(results[0].url, calls[0][0]);
  assert.match(results[0].evidence, /RIPE-NCC/);
  assert.doesNotMatch(JSON.stringify(results), /other\.invalid|unwanted|193\.0\.7\.255|hide@example/);
});

test("allocation checks handle both address families, ASN ranges, missing records and wrong object classes", async () => {
  const response = data => ({display, json: async () => data});
  const ipv6 = {objectClassName: "ip network", startAddress: "2001:67c::", endAddress: "2001:67c:ffff::"};
  const q = "2001:67c:2e8::";
  assert.equal((await sources.rdap_ripe.lookup(q, response(ipv6)))[0].url, "https://rdap.db.ripe.net/ip/" + q);
  await assert.rejects(sources.rdap_ripe.lookup(q, response({...ipv6, startAddress: "2001:67d::"})));
  await assert.rejects(sources.rdap_ripe.lookup(q, response({...ipv6, endAddress: "8.8.8.8"})));
  await assert.rejects(sources.rdap_ripe.lookup(q, response({links: [{href: "https://other.invalid/referral"}]})));
  const record = {objectClassName: "autnum", startAutnum: 3333, endAutnum: 3333};
  assert.equal((await sources.rdap_ripe.lookup("AS3333", response(record)))[0].url, "https://rdap.db.ripe.net/autnum/3333");
  await assert.rejects(sources.rdap_ripe.lookup("AS3333", response({...record, startAutnum: 3334})));
  await assert.rejects(sources.rdap_ripe.lookup("AS3333", response({...record, startAutnum: "3333"})));
  assert.deepEqual(await sources.rdap_ripe.lookup("AS3333", response(null)), []);
});

test("LEI normalizes case and validates checksum and the returned exact identifier", async () => {
  const lei = "529900T8BM49AURSDO55";
  assert.equal(normalize("lei", lei.toLowerCase()), lei);
  for (const bad of [lei.slice(0, -1) + "0", lei.slice(1), lei + "/"]) assert.throws(() => normalize("lei", bad));
  const data = {id: lei, type: "lei-records", attributes: {entity: {legalName: {name: "Ubisecure Oy"}},
    registration: {status: "ISSUED"}}, links: {self: "https://other.invalid"}};
  let calls = 0;
  const results = await sources.gleif_lei.lookup(lei, {display, json: async (url, allowMissing) => {
    calls++;
    assert.equal(url, "https://api.gleif.org/api/v1/lei-records/" + lei);
    assert.equal(allowMissing, true);
    return {data};
  }});
  assert.equal(calls, 1);
  assert.deepEqual(results.map(r => r.url), ["https://search.gleif.org/#/record/" + lei]);
  assert.match(results[0].evidence, /ISSUED/);
  await assert.rejects(sources.gleif_lei.lookup(lei, {display, json: async () => ({data: {...data, id: "wrong"}})}));
});
