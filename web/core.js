/* Public-record search adapters. This module has no network or storage permissions
   of its own. The caller supplies the transport for each explicitly selected source. */
(function () {
  "use strict";
  const sources = {
    wikidata: {label: "Wikidata", host: "www.wikidata.org", kinds: ["name"]},
    wikidata_contacts: {label: "Wikidata organization contacts", host: "www.wikidata.org", kinds: ["name"]},
    wikidata_phone: {label: "Wikidata phone statements", host: "www.wikidata.org", kinds: ["phone"]},
    crossref: {label: "Crossref", host: "api.crossref.org", kinds: ["name"]},
    europepmc: {label: "Europe PMC", host: "www.ebi.ac.uk", kinds: ["email"]},
    openpgp: {label: "OpenPGP key directory", host: "keys.openpgp.org", kinds: ["email"]},
    stl_parcel: {label: "St. Louis County parcel records", host: "services2.arcgis.com", kinds: ["name", "address"], state: "MO", county: "29189"},
    census: {label: "U.S. Census Geocoder", host: "geocoding.geo.census.gov", kinds: ["address"]}
  };
  const kinds = ["name", "email", "phone", "address", "plate"];
  const limits = {name: 300, email: 254, phone: 64, address: 500, plate: 24, jurisdiction: 100, title: 512, url: 2048};
  const unsafe = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/u;
  const fold = value => value.normalize("NFC").trim().replace(/\s+/gu, " ").toLowerCase();
  const words = value => (fold(value).match(/[\p{L}\p{M}\p{N}]+/gu) || []).join(" ");
  const display = val => typeof val === "string" ?
    val.replace(new RegExp(unsafe.source, "gu"), " ").replace(/\s+/gu, " ").trim().slice(0, 512) : "";
  const check = (ok, msg) => { if (!ok) throw new Error(msg); };

  function checkedText(value, field) {
    check(typeof value === "string" && !unsafe.test(value) && value.length <= limits[field],
      "Enter a valid " + field + " without control characters.");
    return value.normalize("NFC").trim();
  }

  function citation(value) {
    const text = checkedText(value, "url");
    check(/^https:\/\//i.test(text) && !/[\s\\]/u.test(text) && !/%(?:0[0-9a-f]|1[0-9a-f]|7f|5c)/i.test(text),
      "Citations must be HTTPS URLs without whitespace or credentials.");
    let url;
    try { url = new URL(text); } catch { throw new Error("Invalid citation URL."); }
    check(!url.username && !url.password && !text.slice(8).split(/[/?#]/)[0].includes("@"),
      "Credentials in citation URLs are unsupported.");
    return url.href;
  }

  function normalized(kind, raw) {
    if (kind === "package") return globalThis.PackageIdentifiers.normalize(raw);
    if (["doi","archive_id"].includes(kind)) return globalThis.CatalogItemIdentifiers.normalize(kind,raw);
    if (kind === "iban") return globalThis.ReferenceIdentifiers.normalizeIban(raw);
    if (["ip","asn","lei"].includes(kind)) return globalThis.RegistryIdentifiers.normalize(kind, raw);
    if (kind === "sha256") {
      check(typeof raw === "string" && /^[a-f0-9]{64}$/i.test(raw.trim()), "Enter a 64-character SHA-256 digest.");
      return raw.trim().toLowerCase();
    }
    if (kind === "username") {
      check(typeof raw === "string" && /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(raw.trim()), "Enter a public username without a URL.");
      return raw.trim();
    }
    if (kind === "domain") {
      const hostname = typeof raw === "string" ? raw.trim().toLowerCase() : "";
      const labels = hostname.split(".");
      const dnsLabel = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
      check(typeof raw === "string" && /^[\x20-\x7e]+$/.test(raw) && hostname.length <= 253 &&
        labels.length >= 2 && labels.every(label => dnsLabel.test(label)) &&
        /^[a-z]/.test(labels[labels.length - 1]), "Enter a dotted ASCII hostname such as example.org, without a URL, port or IP address.");
      return hostname;
    }
    const value = checkedText(raw, kind);
    check(value, "Enter a " + kind + " to search.");
    if (kind === "phone") {
      check(/^\+?[0-9() .-]+$/.test(value), "Use digits with an optional leading + and country code.");
      const digits = value.replace(/\D/g, "");
      check(digits.length >= 5 && digits.length <= 15 && !(value[0] === "+" && digits[0] === "0"),
        "Enter a number with 5 to 15 digits. International numbers start with + and a country code.");
      return (value[0] === "+" ? "+" : "") + digits;
    }
    if (kind === "email") {
      const match = /^([a-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64})@((?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)$/i.exec(value);
      check(match && !match[1].startsWith(".") && !match[1].endsWith(".") && !match[1].includes(".."),
        "Enter an email address with an ASCII domain.");
      return match[1] + "@" + match[2].toLowerCase();
    }
    if (kind === "plate") {
      const plate = value.toUpperCase().replace(/[ -]/g, "");
      check(/^[\p{L}\p{N}]{1,16}$/u.test(plate), "Enter the registration characters without decorative symbols.");
      return plate;
    }
    return value.replace(/\s+/gu, " ");
  }

  // State-machine reader handles doubled quotes, CRLF and quoted commas.
  // Unsupported line breaks inside data fields are rejected by field validation.
  function parseCSV(text) {
    check(typeof text === "string" && text.length <= 4 * 1024 * 1024 &&
      new TextEncoder().encode(text).length <= 4 * 1024 * 1024, "CSV exceeds 4 MiB.");
    text = text.replace(/^\uFEFF/, "");
    let field = "", fields = [], quoted = false, closed = false, header;
    const rows = [];
    function finishField() {
      fields.push(field);
      check(fields.length <= Object.keys(limits).length, "Too many CSV columns.");
      field = ""; closed = false;
    }
    function finishRow() {
      finishField();
      if (!header) {
        header = fields.map(key => key.trim().toLowerCase());
        check(header.includes("url") && header.includes("title") && kinds.some(k => header.includes(k)) &&
          header.every(k => Object.prototype.hasOwnProperty.call(limits, k)) && new Set(header).size === header.length,
          "Use title, url and at least one search field. Column names must be unique.");
      } else {
        const number = rows.length + 2;
        check(fields.length === header.length, "Incorrect number of fields in CSV row " + number + ".");
        check(rows.length < 10000, "CSV exceeds 10,000 rows.");
        const row = Object.fromEntries(header.map((key, i) => [key, checkedText(fields[i], key)]));
        check(row.title && kinds.some(k => row[k]), "CSV row " + number + " needs a title and searchable value.");
        try {
          row.url = citation(row.url);
          for (const k of kinds) if (row[k]) row[k] = normalized(k, row[k]);
        } catch (e) { throw new Error("CSV row " + number + ": " + e.message); }
        rows.push(row);
      }
      fields = [];
    }
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (quoted) {
        if (c === '"') {
          if (text[i + 1] === '"') { field += '"'; i++; }
          else { quoted = false; closed = true; }
        } else field += c;
      } else if (c === ",") finishField();
      else if (c === "\r" || c === "\n") {
        if (c === "\r" && text[i + 1] === "\n") i++;
        finishRow();
      } else {
        check(!closed, "Unexpected text after quoted CSV field.");
        if (c === '"') {
          check(!field, "Unexpected quote inside CSV field."); quoted = true;
        } else field += c;
      }
      check(field.length <= 2048, "CSV field exceeds the supported length.");
    }
    check(!quoted, "Unclosed quoted CSV field.");
    if (field || fields.length || closed) finishRow();
    check(header, "CSV is empty.");
    return rows;
  }

  let indexedStates;
  const issuerAliases = new Map();
  function issuerKey(jurisdiction) {
    // The bundled directory loads after this module. Keep its labels as entered in
    // the evidence while using a single key for state names, postal and ISO codes.
    const states = globalThis.TaxDirectory?.states;
    if (states !== indexedStates) {
      issuerAliases.clear();
      for (const state of states || []) {
        const code = fold(state.code), key = "us-" + code;
        issuerAliases.set(fold(state.name), key);
        issuerAliases.set(code, key);
        issuerAliases.set(key, key);
      }
      indexedStates = states;
    }
    const label = fold(jurisdiction || "");
    return issuerAliases.get(label) || label;
  }

  function citationKey(url, kind, jurisdiction) {
    return kind === "plate" ? JSON.stringify([url, issuerKey(jurisdiction)]) : url;
  }

  const localKey = (kind, value) => kind === "name" || kind === "address" ? fold(value) : value;
  function createRowIndex(rows) {
    const columns = new Map();
    return {rows, matches(kind, wanted) {
      if (!columns.has(kind)) {
        const values = new Map();
        for (const entry of rows.entries()) {
          const value = entry[1][kind];
          if (!value) continue;
          const key = localKey(kind, value);
          if (!values.has(key)) values.set(key, []);
          values.get(key).push(entry);
        }
        columns.set(kind, values);
      }
      return columns.get(kind).get(wanted) || [];
    }};
  }
  function localHits(rows, kind, query, jurisdiction, index) {
    const hits = [], seen = new Set();
    const wanted = localKey(kind,query), wantedIssuer = kind === "plate" ? issuerKey(jurisdiction) : "";
    const entries = index?.rows === rows ? index.matches(kind,wanted) : rows.entries();
    for (const [i, row] of entries) {
      if (!row[kind] || localKey(kind,row[kind]) !== wanted) continue;
      const issuer = row.jurisdiction || "";
      if (wantedIssuer && wantedIssuer !== issuerKey(issuer)) continue;
      const record = citationKey(row.url, kind, issuer);
      if (!seen.has(record) && seen.size >= 25) continue;
      seen.add(record);
      const hit = {title: row.title, url: row.url, evidence: "Imported CSV row " + (i + 2) + " matches the " + kind + "."};
      if (kind === "plate") {
        hit.jurisdiction = issuer;
        hit.evidence += issuer ? " Issuing jurisdiction: " + issuer + "." : " Issuing jurisdiction unrecorded.";
      }
      hit.facts = ["phone", "email", "address"].filter(k => row[k])
        .map(k => ({kind:k, value:row[k], field:"CSV row " + (i + 2) + " · " + k}));
      hits.push(hit);
    }
    return hits;
  }

  function phoneContext(query) {
    if (!query.startsWith("+")) return "National-format number. Matching uses the digits as entered, without assuming a country.";
    const codes = {"1": "North American Numbering Plan", "7": "Russia and Kazakhstan",
      "33": "France", "34": "Spain", "39": "Italy and Vatican City", "44": "United Kingdom numbering plan",
      "49": "Germany", "52": "Mexico", "55": "Brazil", "61": "Australian numbering plan",
      "81": "Japan", "82": "South Korea", "86": "China", "91": "India"};
    const code = Object.keys(codes).find(c => query.startsWith("+" + c));
    return code ? "Calling code +" + code + " · " + codes[code] +
      ". A calling code alone cannot identify the subscriber or their location."
      : "International-format number. Matching preserves the full country code and subscriber digits.";
  }

  function urlFor(base, params) { return base + "?" + new URLSearchParams(params); }
  function array(value, msg) { check(Array.isArray(value), msg); return value; }
  const schemaError = "The provider returned an unexpected response.";
  async function request(fetch, url, accept = "application/json", allowMissing = false) {
    check(typeof fetch === "function", "Online transport is unavailable.");
    let response;
    try { response = await fetch(url, accept); } catch { throw new Error("Could not reach the provider."); }
    if (response?.status === 404 && (accept === "application/pgp-keys" || allowMissing)) return null;
    if (response?.status === 429) throw new Error("Provider rate limit reached. Try again later.");
    check(response?.status === 200, response?.status > 0 ? "Provider returned HTTP " + Number(response.status) + "." :
      "Could not reach the provider.");
    check(typeof response.text === "string" && response.text.length <= 1048576, schemaError);
    if (accept !== "application/json" && accept !== "application/rdap+json") return response.text;
    try { return JSON.parse(response.text); } catch { throw new Error(schemaError); }
  }
  function placeLabel(properties) {
    const place = properties || {};
    const street = display(place.street);
    const line = street ? [display(place.housenumber), street].filter(Boolean).join(" ") : display(place.name);
    if (!line) return "";
    const city = display(place.city || place.town || place.village || place.locality);
    const region = [display(place.state), display(place.postcode)].filter(Boolean).join(" ");
    // US addresses go straight into the Census single-line address field.
    const country = place.countrycode === "US" ? "" : display(place.country);
    return [...new Set([line, city, region, country].filter(Boolean))].join(", ");
  }

  async function suggestAddress(query, rows, fetch, online = false) {
    const suggestions = [], seen = new Set();
    function add(label, source) {
      if (!label || label.length > limits.address || suggestions.length >= 5 || seen.has(fold(label))) return;
      seen.add(fold(label));
      suggestions.push({label, source});
    }
    try {
      const entered = checkedText(query, "address");
      const wanted = fold(entered);
      if (wanted.length >= 2 && Array.isArray(rows)) {
        for (const row of rows) {
          if (row.address && fold(row.address).includes(wanted)) add(row.address, "local");
          if (suggestions.length === 5) break;
        }
      }
      if (online === true && entered.length >= 4 && suggestions.length < 5) {
        const url = urlFor("https://photon.komoot.io/api/", {q: entered, limit: 5});
        const data = await request(fetch, url);
        check(data?.type === "FeatureCollection", schemaError);
        for (const feature of array(data.features, schemaError).slice(0, 5)) {
          if (feature?.type === "Feature") add(placeLabel(feature.properties), "photon");
        }
      }
      return {suggestions, error: ""};
    } catch (err) {
      return {suggestions, error: display(err.message) || "Address suggestions are unavailable."};
    }
  }

  async function wikidata(q, fetch) {
    const data = await request(fetch, urlFor("https://www.wikidata.org/w/api.php", {
      action: "wbsearchentities", format: "json", type: "item", language: "en", uselang: "en", limit: "8", search: q}));
    check(!data?.error, schemaError);
    return array(data?.search, schemaError).slice(0, 8)
      .filter(r => r && /^Q[1-9][0-9]{0,19}$/.test(r.id) && display(r.label))
      .map(r => ({title: display(r.label), url: "https://www.wikidata.org/wiki/" + r.id,
        evidence: ["Wikidata label or alias search", display(r.match?.text), display(r.description)].filter(Boolean).join(" · ")}));
  }
  // Only explicitly classified institutions enter the public contact directory.
  const institutionTypes = new Set(["Q166118", "Q43229", "Q783794", "Q4830453", "Q3918", "Q7075",
    "Q33506", "Q16917", "Q327333", "Q2659904"]);
  function institutionFacts(claims) {
    if (!Array.isArray(claims?.P31)) return [];
    const types = claims.P31.filter(c => c?.rank !== "deprecated").map(c => c?.mainsnak?.datavalue?.value?.id);
    if (types.includes("Q5") || !types.some(t => institutionTypes.has(t))) return [];
    const facts = [];
    for (const [prop, kind, field] of [["P1329","phone","Published telephone (P1329)"],
           ["P968","email","Published email (P968)"], ["P6375","address","Published street address (P6375)"]]) {
      if (!Array.isArray(claims[prop])) continue;
      for (const entry of claims[prop]) {
        const snak = entry?.mainsnak;
        if (entry?.rank === "deprecated" || snak?.property !== prop || snak.snaktype !== "value") continue;
        const literal = snak.datavalue?.value;
        let value = literal;
        if (kind === "email") {
          if (typeof literal !== "string" || !/^mailto:[^?#]+$/i.test(literal)) continue;
          value = literal.slice(7);
        } else if (kind === "address") value = literal?.text;
        if (typeof value === "string") facts.push({kind,value,field});
      }
    }
    return facts;
  }
  async function wikidataContacts(q, fetch) {
    const api = "https://www.wikidata.org/w/api.php";
    const listings = await request(fetch, urlFor(api, {action:"wbsearchentities",search:q,type:"item",
      format:"json",language:"en",uselang:"en",limit:4}));
    const ids = array(listings?.search, schemaError).filter(row => row && /^Q[1-9]\d{0,19}$/.test(row.id) &&
      [display(row.label), display(row.match?.text)].some(s => fold(s) === fold(q))).slice(0,4).map(row => row.id);
    if (!ids.length) return [];
    const data = await request(fetch, urlFor(api, {action:"wbgetentities",ids:ids.join("|"),props:"labels|claims",languages:"en",format:"json"}));
    check(data?.success === 1 && data.entities && typeof data.entities === "object", schemaError);
    const hits = [];
    for (const id of ids) {
      const entity = data.entities[id], facts = institutionFacts(entity?.claims);
      if (facts.length) hits.push({title:display(entity?.labels?.en?.value) || id,
        url:"https://www.wikidata.org/wiki/" + id, facts,
        evidence:"A matching Wikidata institution entry publishes these contact statements. Check the source for currency."});
    }
    return hits;
  }
  async function wikidataPhone(q, fetch, input) {
    // CirrusSearch matches literal statement values. Try bounded formatting variants
    // instead of a broad text search; verify the actual P1329 value on each candidate.
    const variants = new Set([q, input.trim()]);
    const grouped = input.trim().replace(/[(). -]+/g, " ").trim();
    variants.add(grouped);
    variants.add(grouped.replace(/ /g, "-"));
    if (/^\+1\d{10}$/.test(q)) {
      const groups = [q.slice(0, 2), q.slice(2, 5), q.slice(5, 8), q.slice(8)];
      variants.add(groups.join("-")); variants.add(groups.join(" "));
      variants.add(groups[0] + " (" + groups[1] + ") " + groups[2] + "-" + groups[3]);
    }
    const endpoint = "https://www.wikidata.org/w/api.php";
    const statements = [...variants].map(v => "P1329=" + v).join("|");
    const candidates = await request(fetch, urlFor(endpoint, {
      action: "query", list: "search", srsearch: 'haswbstatement:"' + statements + '"',
      srnamespace: 0, srprop: "", srlimit: 5, format: "json"
    }));
    const ids = array(candidates?.query?.search, schemaError).map(r => r?.title)
      .filter(id => typeof id === "string" && /^Q[1-9][0-9]{0,19}$/.test(id)).slice(0, 5);
    if (!ids.length) return [];
    const data = await request(fetch, urlFor(endpoint, {
      action: "wbgetentities", ids: ids.join("|"), props: "labels|claims",
      languages: "en", format: "json"
    }));
    check(data?.success === 1 && data.entities && typeof data.entities === "object", schemaError);
    const hits = [];
    for (const id of ids) {
      const entity = data.entities[id], claims = entity?.claims;
      if (!claims || !Array.isArray(claims.P1329) ||
          claims.P31?.some(c => c?.mainsnak?.datavalue?.value?.id === "Q5")) continue;
      const verified = claims.P1329.some(c => {
        const s = c?.mainsnak, v = s?.datavalue?.value;
        return c.rank !== "deprecated" && s.property === "P1329" && s.snaktype === "value" &&
          typeof v === "string" && /^\+[0-9(). -]+$/.test(v) && "+" + v.replace(/\D/g, "") === q;
      });
      if (verified) hits.push({title: display(entity.labels?.en?.value) || "Wikidata item " + id,
        url: "https://www.wikidata.org/wiki/" + id + "#P1329",
        facts: institutionFacts(claims), evidence: "The published telephone statement (P1329) matches the full number. The listing may be out of date."});
    }
    return hits;
  }
  async function crossref(q, fetch) {
    const data = await request(fetch, urlFor("https://api.crossref.org/works", {
      "query.author": q, rows: 20, select: "DOI,title,author"}));
    check(data?.status === "ok", schemaError);
    const hits = [], seen = new Set(), wanted = words(q);
    for (const work of array(data?.message?.items, schemaError).slice(0, 20)) {
      const doi = work?.DOI, title = Array.isArray(work?.title) && display(work.title[0]);
      if (!wanted || !title || typeof doi !== "string" || !/^10\.\d{4,9}\/\S{1,350}$/.test(doi) ||
          unsafe.test(doi) || seen.has(doi.toLowerCase()) || !Array.isArray(work.author)) continue;
      for (const author of work.author) {
        const given = display(author?.given), family = display(author?.family), name = display(author?.name);
        const variants = [given + " " + family, family + " " + given, given.split(" ")[0] + " " + family, family];
        const matched = variants.some(v => words(v) === wanted) ? (given + " " + family).trim() : words(name) === wanted ? name : "";
        if (matched) {
          seen.add(doi.toLowerCase());
          hits.push({title, url: "https://api.crossref.org/works/" + encodeURIComponent(doi),
            evidence: "Crossref lists “" + matched + "” as an author."});
          break;
        }
      }
      if (hits.length >= 8) break;
    }
    return hits;
  }
  async function europepmc(q, fetch) {
    const data = await request(fetch, urlFor("https://www.ebi.ac.uk/europepmc/webservices/rest/search", {
      query: 'AFF:"' + q + '"', format: "json", resultType: "core", pageSize: 5}));
    const hits = [];
    for (const work of array(data?.resultList?.result, schemaError).slice(0, 5)) {
      const title = display(work?.title);
      if (!title || !/^[A-Z]{2,10}$/.test(work.source) || !/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(work.id) ||
        typeof work.id !== "string" || !Array.isArray(work.authorList?.author)) continue;
      for (const author of work.authorList.author) {
        const affs = author?.authorAffiliationDetailsList?.authorAffiliation;
        const matched = Array.isArray(affs) && affs.some(aff => {
          if (typeof aff?.affiliation !== "string") return false;
          const emails = aff.affiliation.match(/[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9.-]+/g) || [];
          return emails.some(email => {
            const [local, domain] = email.split("@");
            return local + "@" + domain.replace(/\.+$/, "").toLowerCase() === q;
          });
        });
        if (matched) {
          const fullName = display(author.fullName);
          const who = fullName && /^[\p{L}\p{M} .’'-]+$/u.test(fullName) ? " for “" + fullName + "”" : "";
          hits.push({title, url: "https://europepmc.org/article/" + work.source + "/" + work.id,
            facts:[{kind:"email",value:q,field:"Matched author affiliation"}], evidence: "Exact email in the published author affiliation" + who + "."});
          break;
        }
      }
    }
    return hits;
  }
  async function openpgp(q, fetch) {
    check(!q.includes("/"), "The directory cannot query an address containing a slash.");
    const url = "https://keys.openpgp.org/vks/v1/by-email/" + encodeURIComponent(q);
    const data = await request(fetch, url, "application/pgp-keys");
    if (data === null) return [];
    const lines = data.trim().split(/\r?\n/);
    const start = lines.indexOf("");
    check(lines[0] === "-----BEGIN PGP PUBLIC KEY BLOCK-----" && start > 0 &&
      lines.pop() === "-----END PGP PUBLIC KEY BLOCK-----", schemaError);
    if (lines[lines.length - 1]?.startsWith("=")) lines.pop();
    let packet = "";
    try { packet = atob(lines.slice(start + 1).join("")); } catch { throw new Error(schemaError); }
    const tag = packet.charCodeAt(0);
    check(packet.length >= 3 && (tag & 128) && ((tag & 64) ? tag & 63 : (tag >> 2) & 15) === 6, schemaError);
    return [{title: "Public key directory listing", url, facts:[{kind:"email",value:q,field:"Directory email lookup"}],
      evidence: "The directory returned a public key for this exact email address. Identity and ownership require separate verification."}];
  }
  async function census(q, fetch) {
    const base = "https://geocoding.geo.census.gov/geocoder/locations/onelineaddress";
    const endpoint = address => urlFor(base, {address, benchmark: "Public_AR_Current", format: "json"});
    const data = await request(fetch, endpoint(q));
    return array(data?.result?.addressMatches, schemaError).slice(0, 8)
      .filter(item => display(item?.matchedAddress))
      .map(item => ({title: display(item.matchedAddress), url: endpoint(display(item.matchedAddress)),
        facts:[{kind:"address",value:display(item.matchedAddress),field:"Census matched address"}],
        evidence: "U.S. Census Geocoder returned this candidate from its current address-range benchmark. " +
          "A geocoder match does not establish occupancy or mail delivery."}));
  }
  function countyParcels(query, fetch, entered, kind) {
    const lookup = kind === "name" ? globalThis.CountySearch?.searchOwner : globalThis.CountySearch?.searchParcel;
    check(typeof lookup === "function", "County parcel search is unavailable.");
    return lookup(query, fetch);
  }
  const adapters = {wikidata, wikidata_contacts: wikidataContacts, wikidata_phone: wikidataPhone, crossref, europepmc, openpgp, census, stl_parcel: countyParcels};

  const publicSources = {...globalThis.UsernameRecords, ...globalThis.PackageRecords, ...globalThis.CatalogItemRecords, ...globalThis.PublicRecords, ...globalThis.RegistryRecords, ...globalThis.CommunityRecords,
    ...globalThis.ReferenceRecords, ...globalThis.FeedRecords, ...globalThis.BreachRecords, ...globalThis.StateNotices, ...globalThis.LocalNoticeRecords, ...globalThis.ArchiveRecords, ...globalThis.VerifiedImportRecords};
  for (const [id, {lookup, ...descriptor}] of Object.entries(publicSources)) {
    sources[id] = descriptor;
    adapters[id] = descriptor.localOnly ? (query, fetch, entered, kind, session) => lookup(query, {display,kind,session}) :
      (query, fetch) => lookup(query, {
        json: (url, allowMissing = false, accept = "application/json") => request(fetch, url, accept, allowMissing),
        display, placeLabel, fetch
      });
  }

  if (globalThis.PublisherRecords) {
    sources.stack_names = {label: "Stack Overflow display names", host: "api.stackexchange.com", kinds: ["name"]};
    sources.apple_publishers = {label: "Apple App Store publishers", host: "itunes.apple.com", kinds: ["name"]};
    adapters.stack_names = globalThis.PublisherRecords.stack_names;
    adapters.apple_publishers = globalThis.PublisherRecords.apple_publishers;
  }

  function assertActive(signal) {
    if (signal?.aborted) {
      const error = new Error("Search cancelled.");
      error.name = "AbortError";
      throw error;
    }
  }
  function contactFacts(facts) {
    if (!Array.isArray(facts)) return [];
    const out = [];
    for (const f of facts) {
      if (!["phone","email","address"].includes(f?.kind) || !display(f.field)) continue;
      try {
        out.push({kind:f.kind,value:normalized(f.kind, f.value),field:display(f.field)});
      } catch { /* Skip malformed published values; the underlying citation remains useful. */ }
    }
    return out;
  }
  async function search({kind, query, jurisdiction = "", state = "", county = "", sources: selected = [], rows, rowIndex, fetch, signal, verifiedDomainImport}) {
    assertActive(signal);
    const registryMode = ["ip","asn","lei"].includes(kind) && globalThis.RegistryIdentifiers;
    const ibanMode = kind === "iban" && globalThis.ReferenceIdentifiers;
    const catalogMode = ["doi","archive_id"].includes(kind) && globalThis.CatalogItemIdentifiers;
    const packageMode = kind === "package" && globalThis.PackageIdentifiers;
    check(kind === "domain" || kinds.includes(kind) || registryMode || ibanMode || catalogMode || packageMode ||
      ["username","sha256"].includes(kind), "Unknown search type.");
    const entered = query;
    query = normalized(kind, query);
    jurisdiction = kind === "plate" ? checkedText(jurisdiction, "jurisdiction") : "";
    check(typeof state === "string" && (state === "" || /^[A-Za-z]{2}$/.test(state)), "Select a two-letter state code.");
    state = state.toUpperCase();
    check(typeof county === "string" && (county === "" || (state && /^\d{5}$/.test(county))),
      "Choose a state and a five-digit county code.");
    check(Array.isArray(selected) && selected.every(id => Object.prototype.hasOwnProperty.call(sources, id) && sources[id].kinds.includes(kind)),
      "Select sources that support this search type.");
    check(kind !== "username" || new Set(selected).size <= 1, "Choose one service for this username lookup.");
    check(selected.every(id => !sources[id].county || (sources[id].county === county && sources[id].state === state)),
      "Choose the matching state and county for the regional source.");
    if (registryMode) {
      const authority = globalThis.RegistryIdentifiers.authority(kind, query);
      check(selected.every(id => !Object.prototype.hasOwnProperty.call(globalThis.RegistryRecords || {}, id) || id === authority),
        "Select the public registry responsible for this identifier.");
    }
    check(!selected.includes("wikidata_phone") || query.startsWith("+"),
      "Include + and the country code for an online phone search.");
    check(rows == null || Array.isArray(rows), "Import a CSV collection first.");
    check(kind !== "domain" || selected.length, "Choose a public domain-record source.");
    const useLocal = rows != null && kinds.includes(kind);
    check(selected.length || useLocal || kind === "phone" || ibanMode, "Choose a public source or import a CSV collection.");
    const report = {version: 1, kind, query: ibanMode ? query.slice(0,2) + " ••••" : query, jurisdiction, state, county, observed_at: new Date().toISOString(), sources: {}, results: [],
      context: kind === "phone" ? phoneContext(query) : ibanMode ? globalThis.ReferenceIdentifiers.ibanContext(query) : ""};
    if (selected.includes("verified_domain_import")) report.private = true;
    const ids = [...new Set(selected)];
    if (useLocal) ids.push("local");
    const transport = signal && fetch ? async (...args) => {
      assertActive(signal);
      const response = await fetch(...args);
      assertActive(signal);
      return response;
    } : fetch;
    const groups = new Map();
    for (const id of ids) {
      try {
        assertActive(signal);
        const imported = id === "verified_domain_import";
        const output = id === "local" ? localHits(rows, kind, query, jurisdiction, rowIndex) :
          await adapters[id](query, transport, entered, kind, imported ? verifiedDomainImport : undefined);
        const hits = imported ? output.hits : output;
        assertActive(signal);
        // Validate a whole source before merging its observations into the report.
        const unique = new Map();
        for (const hit of hits) {
          const url = citation(hit.url);
          const key = citationKey(url, kind, hit.jurisdiction);
          if (!unique.has(key)) {
            const record = {title:hit.title, url, observations:[]};
            if (kind === "plate") record.jurisdiction = hit.jurisdiction || "";
            unique.set(key, record);
          }
          const observation = {source:id, evidence:hit.evidence, title:hit.title};
          // Contact values must come from adapters with verified typed fields.
          if (["local","wikidata_contacts","wikidata_phone","gleif","stl_parcel","europepmc","openpgp","census","photon_address"].includes(id)) {
            const facts = contactFacts(hit.facts);
            if (facts.length) observation.facts = facts;
          }
          unique.get(key).observations.push(observation);
        }
        for (const [key, record] of unique) {
          if (!groups.has(key)) groups.set(key, record);
          else groups.get(key).observations.push(...record.observations);
        }
        report.sources[id] = {status: "ok", matches: unique.size};
        if (imported) report.sources[id].message = output.message;
      } catch (err) {
        assertActive(signal);
        report.sources[id] = {status: "error", message: display(err.message) || "Source failed."};
      }
    }
    report.results = [...groups.values()];
    return report;
  }

  function compare(before, after) {
    if (before?.private || after?.private) throw new Error("Private import reports cannot be compared as snapshots.");
    if (before?.kind === "iban" || after?.kind === "iban") throw new Error("Offline IBAN validations cannot be compared.");
    const ids = r => Object.keys(r.sources).sort();
    const same = before && after && before.version === 1 && after.version === 1 &&
      before.kind === after.kind && before.query === after.query &&
      (before.state || "") === (after.state || "") && (before.county || "") === (after.county || "") &&
      issuerKey(before.jurisdiction) === issuerKey(after.jurisdiction) &&
      JSON.stringify(ids(before)) === JSON.stringify(ids(after));
    check(same, "Choose two snapshots of the same query, location context, jurisdiction and sources.");
    const sections = [];
    for (const id of ids(before)) {
      const label = sources[id]?.label || "Local collection";
      if (before.sources[id].status !== "ok" || after.sources[id].status !== "ok") {
        sections.push(label + " · skipped because the source failed in at least one search."); continue;
      }
      const records = r => new Map(r.results.filter(item => item.observations.some(o => o.source === id))
        .map(item => {
          // Earlier saved plate reports always used a scoped jurisdiction.
          const issuer = item.jurisdiction ?? r.jurisdiction;
          const title = r.kind === "plate" ? item.title + " · " + (issuer || "Jurisdiction unrecorded") : item.title;
          return [citationKey(item.url, r.kind, issuer), title + "\n" + item.url];
        }));
      const old = records(before), current = records(after);
      const lines = [label];
      for (const [key, text] of current) if (!old.has(key)) lines.push("Newly returned · " + text);
      for (const [key, text] of old) if (!current.has(key)) lines.push("No longer returned · " + text);
      if (lines.length === 1) lines.push("Same citations in both searches.");
      sections.push(lines.join("\n"));
    }
    return sections.join("\n\n") || "These snapshots contain numbering context only.";
  }
  const api = {sources, parseCSV, search, compare, suggestAddress, assertActive, createRowIndex, normalizeQuery:normalized};
  globalThis.SourceTrace = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
