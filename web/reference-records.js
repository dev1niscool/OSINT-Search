/* Single-record utilities. The IBAN check has no I/O. */
(() => {
  "use strict";

  // National BBAN structures, SWIFT IBAN Registry release 103 (September 2026).
  // n = decimal digit, a = letter, c = alphanumeric; adjacent fields of the same
  // class are combined. These facts describe format, not account existence.
  // https://www.swift.com/swift-resource/9606/download
  const structures = new Map();
  const alphabet = {n: "[0-9]", a: "[A-Z]", c: "[A-Z0-9]"};
  const formats = [
    ["AD", "8n12c"],
    ["AE IL SO TL", "19n"],
    ["AL CY", "8n16c"],
    ["AT BA EE LT MN XK", "16n"],
    ["AZ", "4a20c"],
    ["BE", "12n"],
    ["BG", "4a6n8c"],
    ["BH", "4a14c"],
    ["BI DJ MR", "23n"],
    ["BR", "8c15n2c"],
    ["BY", "4c4n16c"],
    ["CH LI", "5n12c"],
    ["CR DE ME RS VA", "18n"],
    ["CZ ES SE SK TN", "20n"],
    ["DK FI FO GL SD", "14n"],
    ["DO", "4c20n"],
    ["EG", "25n"],
    ["FK", "2a12n"],
    ["FR MC", "10n11c2n"],
    ["GB IE", "4a14n"],
    ["GE", "2a16n"],
    ["GI", "4a15c"],
    ["GR", "7n16c"],
    ["GT", "24c"],
    ["HN NI SV", "4a20n"],
    ["HR", "17n"],
    ["HU PL", "24n"],
    ["IQ", "4a15n"],
    ["IS", "22n"],
    ["IT SM", "1a10n12c"],
    ["JO YE", "4a4n18c"],
    ["KW", "4a22c"],
    ["KZ LU", "3n13c"],
    ["LB", "4n20c"],
    ["LC", "4a24c"],
    ["LV", "4a13c"],
    ["LY PT ST", "21n"],
    ["MD", "20c"],
    ["MK", "3n10c2n"],
    ["MT", "4a5n18c"],
    ["MU", "4a19n3a"],
    ["NL", "4a10n"],
    ["NO", "11n"],
    ["OM", "3n16c"],
    ["PK RO", "4a16c"],
    ["PS QA", "4a21c"],
    ["RU", "14n15c"],
    ["SA", "2n18c"],
    ["SC", "4a20n3a"],
    ["SI", "15n"],
    ["TR", "6n16c"],
    ["UA", "6n19c"],
    ["VG", "4a16n"],
  ];
  for (const [countries, format] of formats) {
    const nationalPattern = format.replace(/(\d+)([anc])/g, (_, count, group) => alphabet[group] + "{" + count + "}");
    const matcher = new RegExp("^(?:" + nationalPattern + ")$");
    for (const country of countries.split(" ")) structures.set(country, matcher);
  }

  function normalizeIban(raw) {
    if (typeof raw !== "string" || raw.length > 80 || !/^[A-Za-z0-9 ]+$/.test(raw))
      throw new Error("Enter one IBAN using letters and digits, with optional spaces.");
    const iban = raw.replace(/ /g, "").toUpperCase();
    const country = iban.slice(0, 2);
    if (!structures.has(country)) throw new Error("This country code is outside the supported IBAN registry.");
    const check = iban.slice(2, 4);
    if (!/^[0-9]{2}$/.test(check) || Number(check) < 2 || Number(check) > 98 ||
        !structures.get(country).test(iban.slice(4)))
      throw new Error("The IBAN does not match the registered country format.");
    let remainder = 0;
    for (const c of iban.slice(4) + iban.slice(0, 4)) {
      const n = c.charCodeAt(0);
      remainder = n >= 65 ? (remainder * 100 + n - 55) % 97 : (remainder * 10 + n - 48) % 97;
    }
    if (remainder !== 1) throw new Error("The IBAN checksum does not match.");
    return iban;
  }

  function ibanContext(raw) {
    const country = normalizeIban(raw).slice(0, 2);
    return "Country code " + country + ". The national format and MOD 97 checksum match. " +
      "Account existence and ownership require separate verification.";
  }

  async function knownFile(query, {json, display}) {
    if (typeof query !== "string" || !/^[0-9a-fA-F]{64}$/.test(query))
      throw new Error("Enter one SHA-256 digest as 64 hexadecimal characters.");
    const digest = query.toLowerCase();
    const url = "https://hashlookup.circl.lu/lookup/sha256/" + digest;
    const record = await json(url, true);
    if (record === null) return [];
    if (typeof record?.["SHA-256"] !== "string" || record["SHA-256"].toLowerCase() !== digest)
      throw new Error("CIRCL returned an unexpected digest.");
    const name = display(record.FileName);
    const size = String(record.FileSize ?? "");
    const sizeText = /^(?:0|[1-9][0-9]{0,18})$/.test(size) ? " Recorded size: " + size + " bytes." : "";
    return [{title: name || "Known-file reference", url,
      evidence: "CIRCL hashlookup lists this exact SHA-256 digest." + sizeText +
        " A catalog match does not assess file safety. Data from CIRCL hashlookup (www.circl.lu/services/hashlookup/)."}];
  }

  const records = {circl_hash: {label: "CIRCL known-file hashes", host: "hashlookup.circl.lu", kinds: ["sha256"], lookup: knownFile}};
  const identifiers = {normalizeIban, ibanContext};
  globalThis.ReferenceRecords = records;
  globalThis.ReferenceIdentifiers = identifiers;
  if (typeof module !== "undefined" && module.exports) module.exports = {records, identifiers};
})();
