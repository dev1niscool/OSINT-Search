/* Read only HIBP's documented alias -> incident ID array format. A selected
   domain and single account are necessary because this JSON omits the domain.
   Source Trace cannot authenticate a user-supplied export. */
(() => {
  "use strict";
  const limit = 4 * 1024 * 1024;
  const sessions = new WeakMap();
  const invalid = () => { throw new Error("Use a verified-domain HIBP JSON export with email aliases mapped to arrays of incident IDs."); };
  const validAlias = s => s.length > 0 && s.length <= 64 && /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+$/.test(s) &&
    !s.startsWith(".") && !s.endsWith(".") && !s.includes("..");
  const incidentId = /^[a-z0-9][a-z0-9_-]{0,99}$/i;

  function parse(text, {domain, email}) {
    const core = globalThis.SourceTrace;
    const approvedDomain = core.normalizeQuery("domain",domain);
    const account = core.normalizeQuery("email",email);
    const at = account.lastIndexOf("@"), wanted = account.slice(0,at);
    if (account.slice(at + 1) !== approvedDomain) throw new Error("The searched email must belong to the exact domain you selected for this export.");
    if (typeof text !== "string" || text.length > limit || new TextEncoder().encode(text).length > limit) {
      throw new Error("Verified-domain JSON exports must be at most 4 MiB.");
    }
    if (!Array.isArray(globalThis.NoticeSnapshot?.hibp)) throw new Error("The public incident index is unavailable.");
    const known = new Set(globalThis.NoticeSnapshot.hibp.map(r => r.id));
    const matched = new Set();
    let pos = text.startsWith("\uFEFF") ? 1 : 0, accounts = 0, unknown = 0, present = false;
    function skip() { while (pos < text.length && /[ \n\r\t]/.test(text[pos])) pos++; }
    function take(ch) {
      skip();
      if (text[pos] !== ch) return false;
      pos++; return true;
    }
    function need(ch) { if (!take(ch)) invalid(); }
    // Read one JSON scalar at a time; unrelated account aliases never enter a lookup table.
    function string(max) {
      skip();
      const start = pos;
      if (text[pos++] !== '"') invalid();
      while (pos < text.length && pos - start <= max * 6 + 2) {
        const c = text[pos++];
        if (c === "\\") pos++;
        if (c === '"') {
          let value;
          try { value = JSON.parse(text.slice(start,pos)); } catch { invalid(); }
          if (value.length > max) invalid();
          return value;
        }
      }
      invalid();
    }
    need("{");
    if (!take("}")) {
      do {
        if (++accounts > 50000) throw new Error("The export exceeds 50,000 aliases.");
        const alias = string(64);
        if (!validAlias(alias)) invalid();
        const selected = alias === wanted;
        if (selected && present) throw new Error("The export contains a duplicate entry for the selected address.");
        if (selected) present = true;
        need(":"); need("[");
        let items = 0;
        do {
          if (++items > 1024) throw new Error("An alias exceeds 1,024 incident references.");
          const id = string(100);
          if (!incidentId.test(id)) invalid();
          if (selected) {
            if (known.has(id)) matched.add(id);
            else unknown++;
          }
        } while (take(","));
        need("]");
      } while (take(","));
      need("}");
    }
    skip();
    if (pos !== text.length) invalid();
    const session = Object.freeze({email:account});
    sessions.set(session, {present, matched, unknown});
    return session;
  }

  function lookup(query, {session}) {
    const data = sessions.get(session);
    if (!data || session.email !== query) throw new Error("Import an authorized domain export for this exact email.");
    const records = globalThis.NoticeSnapshot.hibp.filter(r => data.matched.has(r.id));
    const hits = records.map(r => ({
      title:r.title + " · public breach listing",
      url:"https://haveibeenpwned.com/Breach/" + r.id,
      evidence:"The supplied export associates the exact alias with this incident. Have I Been Pwned lists " +
        r.title + " for " + r.domain + " with incident date " + r.incident + ". The public citation describes the service-level incident."
    }));
    let message = data.present ? hits.length + " recognized incident reference(s) for the exact alias." :
      "This file contains no entry for the exact alias. Its scope, age and subscription coverage can limit results.";
    if (data.unknown) message += " " + data.unknown + " additional reference(s) could not be verified against the bundled public catalog.";
    message += " Source Trace cannot authenticate the origin, domain, or completeness of an imported file.";
    return {hits, message};
  }

  globalThis.VerifiedDomainImport = Object.freeze({parse, release:session => sessions.delete(session)});
  globalThis.VerifiedImportRecords = {
    verified_domain_import: {label:"Imported HIBP verified-domain export",host:"On device",kinds:["email"],localOnly:true,privateImport:true,lookup}
  };
})();
