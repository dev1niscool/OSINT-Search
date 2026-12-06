const test = require("node:test");
const assert = require("node:assert/strict");
const {records, identifiers} = require("../web/reference-records.js");
const emptyHash = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";
const display = value => typeof value === "string" ? value : "";

test("IBAN country format, spaces, checksum and ownership boundary", () => {
  const {normalizeIban, ibanContext} = identifiers;
  assert.equal(normalizeIban("gb82 WEST 1234 5698 7654 32"), "GB82WEST12345698765432");
  assert.match(ibanContext("DE89370400440532013000"), /Country code DE/);
  assert.doesNotMatch(ibanContext("DE89370400440532013000"), /3704/);
  assert.throws(() => normalizeIban("GB82WEST12345698765433"), /checksum/);
  assert.throws(() => normalizeIban("US82WEST12345698765432"), /country code/);
  assert.throws(() => normalizeIban("GB82999912345698765432"), /country format/);
  assert.throws(() => normalizeIban("GB82WEST12345698765432\n"), /one IBAN|country format/);
  assert.throws(() => normalizeIban("GB８２WEST12345698765432"), /one IBAN/);
});

test("CIRCL sends one digest and returns only cited known-file metadata", async () => {
  const hits = await records.circl_hash.lookup(emptyHash.toUpperCase(), {display,
    json: async (url, allowMissing) => {
      assert.equal(url, "https://hashlookup.circl.lu/lookup/sha256/" + emptyHash);
      assert.equal(allowMissing, true);
      return {"SHA-256": emptyHash.toUpperCase(), FileSize: "0", FileName:"empty.txt",
        "hashlookup:trust": "666", parents:["hidden.invalid"]};
    }});
  assert.equal(hits[0].title, "empty.txt");
  assert.match(hits[0].evidence, /0 bytes/);
  assert.doesNotMatch(JSON.stringify(hits), /666|hidden.invalid/);
});

test("Known-file lookup rejects changed digests and malformed input, and accepts a missing record", async () => {
  const {lookup} = records.circl_hash;
  assert.deepEqual(await lookup(emptyHash, {json: async () => null, display}), []);
  await assert.rejects(lookup(emptyHash, {json: async () => ({"SHA-256":"b".repeat(64)}), display}), /unexpected digest/);
  await assert.rejects(lookup("a".repeat(63), {json: () => assert.fail("unexpected network")}), /64 hexadecimal/);
});
