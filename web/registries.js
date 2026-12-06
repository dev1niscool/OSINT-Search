// Single-record registry lookups. Resolve the first registry locally using IANA's
// bootstrap tables. A transfer or stale allocation may require a referral;
// never follow it or send the same identifier to another authority automatically.
(() => {
  "use strict";

  const registries = {
    afrinic: ["AFRINIC", "https://rdap.afrinic.net/rdap/"],
    apnic: ["APNIC", "https://rdap.apnic.net/"],
    arin: ["ARIN", "https://rdap.arin.net/registry/"],
    lacnic: ["LACNIC", "https://rdap.lacnic.net/rdap/"],
    ripe: ["RIPE NCC", "https://rdap.db.ripe.net/"]
  };

  // Derived from https://data.iana.org/rdap/{ipv4,ipv6,asn}.json.
  // These tables contain registry delegations, not a list of hosts or routes.
  // Adjacent IPv4 first-octet intervals and ASN intervals have been merged.
  // IANA ipv4 publication: 2019-06-07T19:00:02Z
  const ipv4Table = {
    afrinic: "41 102 105 154 196-197",
    apnic: "1 14 27 36 39 42-43 49 58-61 101 103 106 110-126 133 150 153 163 171 175 180 182-183 202-203 210-211 218-223",
    arin: "3-4 6-9 11-13 15-24 26 28-30 32-35 38 40 44-45 47-48 50 52 54-56 63-76 96-100 104 107-108 128-132 134-140 142-144 146-149 152 155-162 164-170 172-174 184 192 198-199 204-209 214-216",
    ripe: "2 5 25 31 37 46 51 53 57 62 77-95 109 141 145 151 176 178 185 188 193-195 212-213 217",
    lacnic: "177 179 181 186-187 189-191 200-201",
  };

  // IANA asn publication: 2026-06-01T20:00:01Z
  const asnTable = {
    afrinic: "36864-37887 327680-330751",
    apnic: "4608-4865 7467-7722 9216-10239 17408-18431 23552-24575 37888-38911 45056-46079 55296-56319 58368-59391 63488-64098 64297-64395 131072-155961",
    arin: "1-1876 1902-2042 2044-2046 2048-2106 2137-2584 2615-2772 2823-2829 2880-3153 3354-4607 4866-5376 5632-6655 6912-7466 7723-8191 10240-12287 13312-15359 16384-17407 18432-20479 21504-23455 23457-23551 25600-27647 29696-30719 31744-33791 35840-36863 39936-40959 46080-47103 53248-55295 62464-63487 64198-64296 393216-404380",
    ripe: "1877-1901 2043 2047 2107-2136 2585-2614 2773-2822 2830-2879 3154-3353 5377-5631 6656-6911 8192-9215 12288-13311 15360-16383 20480-21503 24576-25599 28672-29695 30720-31743 33792-35839 38912-39935 40960-45055 47104-52223 56320-58367 59392-61439 61952-62463 64396-64495 196608-219547",
    lacnic: "27648-28671 52224-53247 61440-61951 64099-64197 262144-275868",
  };

  // IANA ipv6 publication: 2024-11-01T22:00:01Z
  const ipv6Table = {
    afrinic: "2001:4200::/23 2c00::/12",
    apnic: "2001:200::/23 2001:4400::/23 2001:8000::/19 2001:a000::/20 2001:b000::/20 2001:c00::/23 2001:e00::/23 2400::/12 2410::/12",
    arin: "2001:1800::/23 2001:400::/23 2001:4800::/23 2600::/12 2610::/23 2620::/23 2630::/12",
    ripe: "2001:1400::/22 2001:1a00::/23 2001:1c00::/22 2001:2000::/19 2001:4000::/23 2001:4600::/23 2001:4a00::/23 2001:4c00::/23 2001:5000::/20 2001:600::/23 2001:800::/22 2003::/18 2a00::/12 2a10::/12",
    lacnic: "2001:1200::/23 2800::/12",
  };

  function ranges(table) {
    return Object.entries(table).flatMap(([region, text]) => text.split(" ").map(interval => {
      const [start, end = start] = interval.split("-").map(Number);
      return {region, start, end};
    }));
  }
  const ipv4Ranges = ranges(ipv4Table);
  const asnRanges = ranges(asnTable);
  const ipv6Ranges = Object.entries(ipv6Table).flatMap(([region, text]) =>
    text.split(" ").map(prefix => {
      const [ip, length] = prefix.split("/");
      const shift = BigInt(128 - Number(length));
      return {region, shift, prefix: ipv6Number(ip) >> shift};
    })
  ).sort((a, b) => Number(a.shift - b.shift));

  function ipv6Number(ip) {
    const [left, right] = ip.split("::");
    const start = left ? left.split(":") : [];
    const end = right ? right.split(":") : [];
    const groups = right === undefined ? start : [
      ...start, ...Array(8 - start.length - end.length).fill("0"), ...end
    ];
    return BigInt("0x" + groups.map(part => part.padStart(4, "0")).join(""));
  }

  function address(value) {
    if (typeof value !== "string") return null;
    if (/^(?:0|[1-9]\d{0,2})(?:\.(?:0|[1-9]\d{0,2})){3}$/.test(value)) {
      const parts = value.split(".").map(Number);
      if (parts.some(n => n > 255)) return null;
      return {family: 4, text: value, number: parts.reduce((n, part) => n * 256 + part, 0)};
    }
    if (!/^[0-9a-f:]{2,39}$/i.test(value) || !value.includes(":")) return null;
    try {
      // URL performs IPv6 syntax validation and canonical zero compression, locally.
      const text = new URL("https://[" + value + "]/").hostname.slice(1, -1);
      return {family: 6, text, number: ipv6Number(text)};
    } catch { return null; }
  }

  function isPublic(ip) {
    if (ip.family === 6) {
      // Global unicast only. Exclude protocol assignments, documentation and 6to4.
      const first = Number(ip.number >> 96n);
      return (first >>> 29) === 1 && (first >>> 9) !== (0x20010000 >>> 9) &&
        first !== 0x20010db8 && (first >>> 16) !== 0x2002 &&
        (first >>> 12) !== (0x3fff0000 >>> 12);
    }
    const [a, b, c] = ip.text.split(".").map(Number);
    return a > 0 && a < 224 && a !== 10 && a !== 127 &&
      !(a === 100 && b >= 64 && b <= 127) && !(a === 169 && b === 254) &&
      !(a === 172 && b >= 16 && b <= 31) && !(a === 192 && (b === 168 ||
        (b === 0 && (c === 0 || c === 2)) || (b === 88 && c === 99))) &&
      !(a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) &&
      !(a === 203 && b === 0 && c === 113);
  }

  function normalize(kind, raw) {
    if (typeof raw !== "string" || raw.length > 64 || !/^[\x20-\x7e]+$/.test(raw)) {
      throw new Error("Enter one public registry identifier.");
    }
    const input = raw.trim();
    if (kind === "ip") {
      const ip = address(input);
      if (!ip || !isPublic(ip)) throw new Error("Enter one public IPv4 or IPv6 address without a port, prefix or zone.");
      return ip.text;
    }
    if (kind === "asn") {
      const match = /^(?:AS)?([1-9]\d{0,9})$/i.exec(input);
      const n = match ? Number(match[1]) : 0;
      if (!n || n === 23456 || (n >= 64496 && n <= 65551) || n >= 4200000000) {
        throw new Error("Enter a public autonomous-system number such as AS3333.");
      }
      return "AS" + n;
    }
    if (kind === "lei") {
      const lei = input.toUpperCase();
      if (/^[A-Z\d]{18}\d{2}$/.test(lei)) {
        const digits = lei.replace(/[A-Z]/g, letter => String(letter.charCodeAt(0) - 55));
        if (BigInt(digits) % 97n === 1n) return lei;
      }
      throw new Error("Enter the 20-character LEI with its two valid check digits.");
    }
    throw new Error("Unknown registry identifier type.");
  }

  function authority(kind, raw) {
    const q = normalize(kind, raw);
    if (kind === "lei") return "gleif_lei";
    let range;
    if (kind === "asn") {
      const n = Number(q.slice(2));
      range = asnRanges.find(r => n >= r.start && n <= r.end);
    } else {
      const ip = address(q);
      if (ip.family === 6) range = ipv6Ranges.find(r => (ip.number >> r.shift) === r.prefix);
      else {
        const octet = Math.floor(ip.number / 16777216);
        range = ipv4Ranges.find(r => octet >= r.start && octet <= r.end);
      }
    }
    return range ? "rdap_" + range.region : null;
  }

  async function lookupRdap(region, raw, {json, display}) {
    const kind = /^(AS)?\d+$/i.test(String(raw).trim()) ? "asn" : "ip";
    const q = normalize(kind, raw);
    if (authority(kind, q) !== "rdap_" + region) {
      throw new Error("This identifier belongs to a different registry or has no bundled delegation.");
    }
    const [label, base] = registries[region];
    const url = base + (kind === "ip" ? "ip/" + q : "autnum/" + q.slice(2));
    const record = await json(url, true, "application/rdap+json");
    if (record === null) return [];
    let inRange = false;
    if (kind === "ip" && record?.objectClassName === "ip network") {
      const input = address(q), first = address(record.startAddress), last = address(record.endAddress);
      inRange = first?.family === input.family && last?.family === input.family &&
        input.number >= first.number && input.number <= last.number;
    } else if (kind === "asn" && record?.objectClassName === "autnum") {
      const n = Number(q.slice(2));
      inRange = Number.isSafeInteger(record.startAutnum) && Number.isSafeInteger(record.endAutnum) &&
        record.startAutnum > 0 && record.endAutnum <= 4294967295 &&
        n >= record.startAutnum && n <= record.endAutnum;
    }
    if (!inRange) throw new Error("The registration record did not cover this identifier.");
    const name = display(record.name);
    // Expose only the registration label. Entity contact lists, remarks, linked
    // resources, referrals and the surrounding allocation range are unnecessary.
    return [{title: label + " registration · " + q, url,
      evidence: "The " + label + " registration record covers " + q + (name ? ". Registry name: " + name : ".")}];
  }

  async function lookupLei(raw, {json, display}) {
    const lei = normalize("lei", raw);
    const data = await json("https://api.gleif.org/api/v1/lei-records/" + lei, true);
    if (data === null) return [];
    const item = data?.data;
    if (item?.type !== "lei-records" || item.id !== lei) throw new Error("The LEI record did not match this identifier.");
    const entity = item.attributes?.entity;
    if (entity?.category === "SOLE_PROPRIETOR") return [];
    const name = display(entity?.legalName?.name);
    if (!name) throw new Error("The LEI record omitted the legal name.");
    const status = display(item.attributes.registration?.status);
    return [{title: name, url: "https://search.gleif.org/#/record/" + lei,
      evidence: "GLEIF lists this legal name for LEI " + lei + (status ? ". Registration status: " + status : ".")}];
  }

  const sources = {gleif_lei: {label: "GLEIF exact LEI", host: "api.gleif.org", kinds: ["lei"], lookup: lookupLei}};
  for (const [region, [label, base]] of Object.entries(registries)) {
    sources["rdap_" + region] = {label: label + " registration", host: new URL(base).hostname, kinds: ["ip", "asn"],
      lookup: (query, deps) => lookupRdap(region, query, deps)};
  }
  globalThis.RegistryIdentifiers = {normalize, authority, address};
  globalThis.RegistryRecords = sources;
})();
