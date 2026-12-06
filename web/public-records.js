/* Independently implemented adapters for documented public-record APIs. The
   caller supplies a bounded JSON transport, display sanitizer and address formatter. */
(() => {
  "use strict";

  function endpoint(base, params) { return base + "?" + new URLSearchParams(params); }
  function validResponse(condition) {
    if (!condition) throw new Error("The provider returned an unexpected response.");
  }
  const nameKey = name => name.normalize("NFKC").trim().replace(/\s+/gu, " ").toLowerCase();

  async function gleif(query, {json, display}) {
    const data = await json(endpoint("https://api.gleif.org/api/v1/lei-records", {
      "filter[entity.legalName]": query, "page[size]": 8
    }));
    validResponse(Array.isArray(data?.data));
    const wanted = nameKey(query), hits = [];
    for (const item of data.data.slice(0, 8)) {
      const entity = item?.attributes?.entity, name = display(entity?.legalName?.name), lei = item?.id;
      if (item?.type !== "lei-records" || typeof lei !== "string" || !/^[A-Z0-9]{18}\d{2}$/.test(lei) ||
          !name || nameKey(name) !== wanted || entity.category === "SOLE_PROPRIETOR") continue;
      const address = entity.legalAddress || {};
      const addressLines = Array.isArray(address.addressLines) ? address.addressLines.slice(0, 3) : [];
      const legalAddress = [...addressLines, address.city, address.region, address.postalCode, address.country]
        .map(display).filter(Boolean).join(", ");
      const registration = display(item.attributes.registration?.status);
      const evidence = ["Exact legal name in the Global LEI Index", "LEI " + lei];
      if (registration) evidence.push("Registration " + registration);
      if (legalAddress) evidence.push("Registered address: " + legalAddress);
      hits.push({title: name, url: "https://search.gleif.org/#/record/" + lei,
        facts: addressLines.some(line => display(line)) ? [{kind:"address",value:legalAddress,field:"LEI registered address"}] : [], evidence: evidence.join(" · ")});
    }
    return hits;
  }

  async function github(query, {json}) {
    // Only a quoted organization display-name phrase reaches the search grammar.
    if (!/^[\p{L}\p{M}\p{N} .'’&,()-]{2,100}$/u.test(query) || !/[\p{L}\p{N}]/u.test(query)) {
      throw new Error("Enter the organization's public name, without search operators.");
    }
    const data = await json(endpoint("https://api.github.com/search/users", {
      q: '"' + query + '" in:fullname type:org', per_page: 5
    }));
    validResponse(Array.isArray(data?.items));
    return data.items.slice(0, 5).filter(item => item?.type === "Organization" &&
      typeof item.login === "string" && /^[a-z\d](?:[a-z\d-]{0,37}[a-z\d])?$/i.test(item.login))
      .map(item => ({title: "@" + item.login, url: "https://github.com/" + item.login,
        evidence: "GitHub returned this organization profile for its public name search. Check the profile to confirm the match."}));
  }

  async function gravatar(query, {json, display}) {
    if (!globalThis.crypto?.subtle) throw new Error("Secure email hashing is unavailable on this device.");
    const bytes = new TextEncoder().encode(query.trim().toLowerCase());
    const digest = await globalThis.crypto.subtle.digest("SHA-256", bytes);
    const hash = Array.from(new Uint8Array(digest), n => n.toString(16).padStart(2, "0")).join("");
    const data = await json("https://api.gravatar.com/v3/profiles/" + hash, true);
    if (data === null) return [];
    const profile = data?.profile_url;
    validResponse(typeof profile === "string" && /^https:\/\/gravatar\.com\/[a-z\d][a-z\d._-]{0,159}$/i.test(profile));
    return [{title: display(data.display_name) || "Public Gravatar profile", url: profile,
      evidence: "Gravatar returned this public profile for the identifying SHA-256 hash of the normalized email address."}];
  }

  async function photon(query, {json, placeLabel}) {
    if (query.length < 4) throw new Error("Enter at least four address characters.");
    const data = await json(endpoint("https://photon.komoot.io/api/", {q: query, limit: 5}));
    validResponse(data?.type === "FeatureCollection" && Array.isArray(data.features));
    const paths = new Map([["N", "node"], ["W", "way"], ["R", "relation"]]);
    const hits = [];
    for (const feature of data.features.slice(0, 5)) {
      const props = feature?.properties, path = paths.get(props?.osm_type);
      if (feature?.type !== "Feature" || !path || !Number.isSafeInteger(props.osm_id) || props.osm_id <= 0) continue;
      const title = placeLabel(props);
      if (title) hits.push({title, url: "https://www.openstreetmap.org/" + path + "/" + props.osm_id,
        facts: (typeof props.street === "string" && props.street.trim()) ? [{kind:"address",value:title,field:"Mapped street address"}] : [],
        evidence: "Photon returned this mapped place as an address candidate. Map data © OpenStreetMap contributors (ODbL)."});
    }
    return hits;
  }

  async function wayback(host, {json}) {
    const data = await json(endpoint("https://archive.org/wayback/available", {url: "https://" + host + "/"}));
    const snapshots = data?.archived_snapshots;
    validResponse(snapshots && typeof snapshots === "object" && !Array.isArray(snapshots));
    const capture = snapshots.closest;
    if (!capture || capture.available === false) return [];
    validResponse(capture.available === true && typeof capture.url === "string" && typeof capture.timestamp === "string");
    if (String(capture.status) !== "200") return [];
    // Archive.org can point to a nearby capture for another hostname or path.
    // Keep only a timestamped archive URL for the exact homepage, and rebuild the citation.
    const parsed = /^https?:\/\/web\.archive\.org\/web\/(\d{14})\/(https?):\/\/([a-z0-9.-]+)\/?$/i.exec(capture.url);
    if (!parsed || parsed[3].toLowerCase() !== host || parsed[1] !== capture.timestamp) return [];
    const t = parsed[1], stamp = t.slice(0,4) + "-" + t.slice(4,6) + "-" + t.slice(6,8) +
      "T" + t.slice(8,10) + ":" + t.slice(10,12) + ":" + t.slice(12,14) + "Z";
    const parsedTime = new Date(stamp);
    validResponse(Number.isFinite(parsedTime.valueOf()) && parsedTime.toISOString().replace(".000Z", "Z") === stamp);
    return [{title: "Archived homepage · " + host, url: "https://web.archive.org/web/" + t + "/" + parsed[2].toLowerCase() + "://" + host + "/",
      evidence: "The Wayback Machine reports an HTTP 200 homepage capture at " + stamp + "."}];
  }

  async function certspotter(host, {json}) {
    const base = "https://api.certspotter.com/v1/issuances";
    const entries = await json(endpoint(base, {domain: host, expand: "dns_names"}));
    validResponse(Array.isArray(entries));
    const fingerprints = new Set();
    for (const issuance of entries) {
      if (!Array.isArray(issuance?.dns_names) ||
          !issuance.dns_names.some(n => typeof n === "string" && n.toLowerCase() === host)) continue;
      if (typeof issuance.cert_sha256 === "string" && /^[0-9a-f]{64}$/i.test(issuance.cert_sha256)) {
        fingerprints.add(issuance.cert_sha256.toLowerCase());
      }
    }
    if (!fingerprints.size) return [];
    // Cite the provider's default view, which shows the issuance fingerprints
    // without listing other DNS names on those certificates. Never paginate.
    return [{title: "Certificate Transparency records · " + host, url: endpoint(base, {domain: host}),
      evidence: "The returned page includes " + fingerprints.size + " distinct certificate or precertificate fingerprint(s) " +
        "with an exact name entry for " + host + ". Example SHA-256: " + fingerprints.values().next().value +
        ". An issuance record does not establish that a certificate is deployed."}];
  }

  globalThis.PublicRecords = {
    wayback: {label: "Wayback Machine homepage", host: "archive.org", kinds: ["domain"], lookup: wayback},
    certspotter: {label: "Cert Spotter · personal or evaluation use", host: "api.certspotter.com", kinds: ["domain"], lookup: certspotter},
    gleif: {label: "GLEIF legal entities", host: "api.gleif.org", kinds: ["name"], lookup: gleif},
    github_names: {label: "GitHub organizations", host: "api.github.com", kinds: ["name"], lookup: github},
    gravatar: {label: "Gravatar · identifying email hash", host: "api.gravatar.com", kinds: ["email"], lookup: gravatar},
    photon_address: {label: "OpenStreetMap addresses · Photon", host: "photon.komoot.io", kinds: ["address"], lookup: photon}
  };
})();
