"use strict";
(() => {
  if (!Element.prototype.replaceChildren) {
    Object.defineProperty(Element.prototype, "replaceChildren", {
      configurable: true, writable: true,
      value(...nodes) {this.textContent = ""; this.append(...nodes);}
    });
  }
  const $ = (id) => document.getElementById(id);
  const engine = window.SourceTrace;
  const drawings = {
    search: '<circle cx="10.5" cy="10.5" r="6.7"/><path d="m16 16 5 5"/>',
    bank: '<path d="m3 8 9-5 9 5Zm0 12h18M5 18V9m5 9V9m4 9V9m5 9V9"/>',
    layers: '<path d="m12 3 9 5-9 5-9-5Zm-9 9 9 5 9-5M3 16l9 5 9-5"/>',
    folder: '<path d="M3 7V5a1 1 0 0 1 1-1h5l2 3h9a1 1 0 0 1 1 1v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/>',
    lock: '<rect x="5" y="10" width="14" height="11" rx="3"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 4v3"/>',
    sidebar: '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M9 4v16"/>',
    import: '<path d="M12 3v12m-4-4 4 4 4-4M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4"/>',
    arrow: '<path d="M4 12h15m-6-6 6 6-6 6"/>',
    name: '<circle cx="12" cy="8" r="3.5"/><path d="M5 20v-1a7 7 0 0 1 14 0v1"/>',
    email: '<rect x="2.5" y="5" width="19" height="14" rx="3"/><path d="m4 7 8 6 8-6"/>',
    phone: '<rect x="6" y="2" width="12" height="20" rx="3"/><path d="M10 5h4m-3 14h2"/>',
    address: '<path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0Z"/><circle cx="12" cy="10" r="2.3"/>',
    plate: '<rect x="2" y="6" width="20" height="12" rx="3"/><path d="M6 10h2m3 0h2m3 0h2M6 14h7"/>',
    globe: '<circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18"/>',
    file: '<path d="M6 3h8l4 4v14H6Zm8 0v5h4M9 12h6m-6 4h6"/>',
    bookmark: '<path d="M6 4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v17l-6-4-6 4Z"/>',
    link: '<path d="M14 3h7v7m0-7L10 14m0-9H6a3 3 0 0 0-3 3v10a3 3 0 0 0 3 3h10a3 3 0 0 0 3-3v-4"/>',
    list: '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M7 9h2m3 0h5m-10 5h2m3 0h5"/>',
    trash: '<path d="M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7"/>',
    ip: '<rect x="3" y="4" width="18" height="7" rx="2"/><rect x="3" y="14" width="18" height="6" rx="2"/><path d="M7 7.5h.1M7 17h.1"/>',
    asn: '<rect x="9" y="2" width="6" height="5" rx="1"/><path d="M12 7v5M5 16v-4h14v4"/><rect x="2" y="16" width="6" height="5" rx="1"/><rect x="16" y="16" width="6" height="5" rx="1"/>',
    lei: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M6 9h12M6 13h2m2 0h2m2 0h2M6 16h7"/>',
    username: '<circle cx="12" cy="11" r="3.5"/><path d="M15.5 7v6a2.5 2.5 0 0 0 5 0V11a8.5 8.5 0 1 0-3 6.5"/>',
    sha256: '<path d="m9 3-3 18m12-18-3 18M3 9h18M2 15h18"/>',
    iban: '<rect x="2" y="5" width="20" height="14" rx="3"/><path d="M2 10h20m-16 5h4"/>',
    package: '<path d="M3 7l9-5 9 5v10l-9 5-9-5zm0 0 9 5 9-5M12 12v10M7 5l9 5"/>',
    doi: '<path d="M4 4h12a3 3 0 0 1 3 3v14H6a2 2 0 0 1-2-2Zm0 13h15M8 8h7m-7 4h5"/>',
    archive_id: '<rect x="3" y="4" width="18" height="5" rx="1"/><path d="M5 9v11h14V9m-10 4h6"/>',
    compare: '<path d="M4 7h15l-4-4m5 14H5l4 4"/>'
  };
  function icon(name) {
    const node = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    node.setAttribute("viewBox", "0 0 24 24");
    node.setAttribute("class", "ico");
    node.setAttribute("aria-hidden", "true");
    node.setAttribute("focusable", "false");
    node.innerHTML = drawings[name] || drawings.file;
    return node;
  }
  document.querySelectorAll("[data-icon]").forEach(el => el.replaceWith(icon(el.dataset.icon)));
  function element(tag, className, text) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text !== undefined) el.textContent = text;
    return el;
  }
  const kinds = {
    name: ["Name", "Enter a full name", "text"],
    email: ["Email", "Enter an email address", "email"],
    phone: ["Phone", "Enter a phone number", "tel"],
    address: ["Address", "Enter a street address", "text"],
    plate: ["Plate", "Enter a license plate", "text"],
    domain: ["Domain", "Enter a domain, e.g. example.org", "url"],
    ip: ["IP address", "Enter a public IPv4 or IPv6 address", "text"],
    asn: ["ASN", "Enter an autonomous-system number, e.g. AS3333", "text"],
    lei: ["LEI", "Enter a 20-character legal entity identifier", "text"],
    username: ["Username", "Enter a public account handle without @", "text"],
    sha256: ["File hash", "Enter a 64-character SHA-256 digest", "text"],
    iban: ["IBAN", "Enter an IBAN to validate on this device", "text"],
    package: ["Package", "Enter a package name, e.g. requests or @babel/core", "text"],
    doi: ["DOI", "Enter a DOI, e.g. 10.5281/zenodo.14364", "text"],
    archive_id: ["Archive item", "Enter an Internet Archive identifier, e.g. prelinger", "text"]
  };
  const csvKinds = new Set(["name","email","phone","address","plate"]);
  const availableKinds = new Set([...csvKinds, ...Object.values(engine?.sources || {}).flatMap(source => source.kinds)]);
  if (window.ReferenceIdentifiers) availableKinds.add("iban");
  const registryKind = () => ["ip","asn","lei"].includes(kind);
  const contactKinds = ["email","phone","address"];
  let followLocal = true, currentSearch = null, graphView = null, submittedReport = null;
  let viewingSavedQuery = false;
  let profileChoice = "";
  let verifiedSession = null, exportVersion = 0;
  const privateSource = "verified_domain_import";
  const followSources = new Set();
  const pages = {search: "Search", property: "Property & tax", snapshots: "Snapshots", library: "Source library"};
  const storageKey = "sourceTrace.snapshots.v1";
  let kind = "name", page = "search", rows = null, fileName = "", report = null, currentId = null;
  let serial = 0, importSerial = 0, pending = false, confirmDelete = null;
  let snapshots = [], selectedSnapshots = new Set(), selectedSources = new Set(), useFile = false;
  const addressCache = new Map(), addressCalls = [];
  let hintVersion = 0, hintTimer = null, activeHint = -1, hints = [], onlineInFlight = null;
  const sourceLabel = id => engine?.sources[id]?.label || (id === "local" ? "Local CSV" : id);
  function notice(text) {
    $("notice").textContent = text;
    $("notice").hidden = !text;
  }
  function fieldError(text) {
    $("search-error").hidden = !text;
    $("search-error").textContent = text;
  }
  function empty(title, message, glyph = "list") {
    const box = element("div", "empty"), symbol = element("span", "tile-icon"), desc = element("div");
    symbol.append(icon(glyph)); desc.append(element("h3", "", title), element("p", "", message));
    box.append(symbol, desc);
    return box;
  }
  function loadSnapshots() {
    try {
      const raw = localStorage.getItem(storageKey);
      if (!raw) return;
      const saved = JSON.parse(raw);
      if (!Array.isArray(saved) || !saved.every(s => s && typeof s.id === "string" &&
          Object.prototype.hasOwnProperty.call(kinds, s.report?.kind) && typeof s.report.query === "string" &&
          s.report.sources && Array.isArray(s.report.results))) throw new Error();
      snapshots = saved;
    } catch {
      notice("Saved snapshots could not be loaded from this device.");
    }
  }
  function store(next) {
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
      snapshots = next;
      return true;
    } catch {
      notice("This device could not store the change. Check available storage and app permissions.");
      return false;
    }
  }
  function refreshCount() {
    $("nav-count").textContent = String(snapshots.length);
    $("nav-count").hidden = !snapshots.length;
  }
  function go(next) {
    if (pending && page !== next) resetResults();
    stopSuggestions();
    page = next;
    for (const [id, label] of Object.entries(pages)) {
      $("view-" + id).hidden = id !== page;
      const btn = document.querySelector('[data-page="' + id + '"]');
      btn.classList.toggle("current", id === page);
      if (id === page) {
        btn.setAttribute("aria-current", "page");
        $("page-name").textContent = label;
        document.title = label + " · Source Trace";
      } else btn.removeAttribute("aria-current");
    }
    confirmDelete = null;
    if (page === "snapshots") renderSnapshots();
    if (page === "library") renderLibrary();
    notice("");
    window.scrollTo(0, 0);
    $("main").focus({preventScroll:true});
  }
  document.querySelectorAll("[data-page]").forEach(btn => btn.addEventListener("click", () => go(btn.dataset.page)));
  function busy(value) {
    pending = value;
    $("cancel-search").hidden = !value;
    $("search-button").disabled = value;
    $("search-button").replaceChildren(document.createTextNode(value ? "Searching…" : "Search"), icon("arrow"));
    $("results").setAttribute("aria-busy", String(value));
    $("search-form").setAttribute("aria-busy", String(value));
  }
  function resetResults() {
    serial++;
    currentSearch?.abort(); currentSearch = null;
    graphView?.dispose(); graphView = null;
    busy(false);
    report = null; submittedReport = null;
    currentId = null;
    $("save-report").hidden = true;
    $("result-count").hidden = true;
    fieldError("");
    $("results").replaceChildren(empty("Ready to search", "Results will appear here with their evidence and source links."));
  }
  function renderKinds() {
    const group = $("kinds");
    group.replaceChildren();
    for (const [id, [label]] of Object.entries(kinds)) {
      if (!availableKinds.has(id)) continue;
      const wrapper = element("label", "kind");
      const radio = element("input");
      radio.type = "radio"; radio.name = "kind"; radio.value = id;
      radio.checked = id === kind;
      wrapper.classList.toggle("selected", radio.checked);
      wrapper.append(radio, icon(id === "domain" ? "globe" : id), element("span", "", label));
      radio.addEventListener("change", () => setKind(id));
      group.append(wrapper);
    }
  }
  function setKind(id) {
    clearProfileDirectory();
    clearExport();
    viewingSavedQuery = false; $("public-web").open = false;
    kind = id; selectedSources.clear(); followSources.clear();
    stopSuggestions();
    $("online-suggestions").checked = false;
    $("query").value = "";
    $("jurisdiction").value = "";
    updateInput();
    renderSources();
    resetResults();
  }
  function updateInput() {
    const [label, placeholder, mode] = kinds[kind];
    document.querySelectorAll("#kinds input").forEach(radio => {
      radio.checked = radio.value === kind;
      radio.parentElement.classList.toggle("selected", radio.checked);
    });
    $("query-label").textContent = label;
    $("query").placeholder = placeholder;
    $("query").inputMode = mode;
    $("query").maxLength = {name: 300, email: 254, phone: 64, address: 500, plate: 24, domain: 253, ip: 45, asn: 16, lei: 20, username: 64, sha256: 64, iban: 48, package:214, doi:255, archive_id:100}[kind];
    $("query").setAttribute("autocapitalize", kind === "name" || kind === "address" ? "words" : "none");
    $("jurisdiction-wrap").hidden = kind !== "plate";
    $("autocomplete-wrap").hidden = kind !== "address";
    renderPublicWeb();
    const q = $("query");
    if (kind === "address") {
      q.setAttribute("role", "combobox"); q.setAttribute("aria-autocomplete", "list");
      q.setAttribute("aria-controls", "address-suggestions"); q.setAttribute("aria-expanded", "false");
    } else {
      for (const attr of ["role", "aria-autocomplete", "aria-controls", "aria-expanded", "aria-activedescendant"]) q.removeAttribute(attr);
    }
  }
  function sourceOption(id, title, description, active, glyph, change) {
    const label = element("label", "source-opt"), checkbox = element("input"), desc = element("span");
    checkbox.type = "checkbox"; checkbox.checked = active; checkbox.value = id;
    checkbox.addEventListener("change", () => {change(checkbox.checked); resetResults();});
    desc.append(element("strong", "", title), element("small", "", description));
    label.append(icon(glyph), desc, checkbox);
    return label;
  }
  function context(title, description, action) {
    const box = element("div", "context-note"), desc = element("span");
    desc.append(element("strong", "", title), element("small", "", description));
    if (action) {
      const btn = element("button", "", "Import CSV");
      btn.type = "button"; btn.addEventListener("click", selectFile); desc.append(btn);
    }
    box.append(icon(action ? "folder" : "phone"), desc);
    return box;
  }
  function hideHints() {
    hints = []; activeHint = -1;
    const q = $("query");
    if (kind === "address") q.setAttribute("aria-expanded", "false");
    q.removeAttribute("aria-activedescendant");
    $("address-suggestions").hidden = true;
    $("address-suggestions").replaceChildren();
  }
  function stopSuggestions() {
    hintVersion++; clearTimeout(hintTimer); hideHints();
    $("suggest-status").hidden = true;
  }
  function suggestionStatus(text) {
    $("suggest-status").textContent = text;
    $("suggest-status").hidden = !text;
  }
  function chooseHint(i) {
    const suggestion = hints[i];
    if (!suggestion) return;
    $("query").value = suggestion.label;
    viewingSavedQuery = false; renderPublicWeb(); stopSuggestions(); resetResults(); $("query").focus();
  }
  function showHints(items) {
    hideHints();
    hints = items.slice(0, 5);
    if (!hints.length) return;
    const list = $("address-suggestions");
    list.hidden = false; $("query").setAttribute("aria-expanded", "true");
    hints.forEach(({label, source}, i) => {
      const option = element("li");
      option.id = "hint-" + i; option.setAttribute("role", "option"); option.setAttribute("aria-selected", "false");
      option.append(element("span", "", label), element("small", "", source === "local" ? "Local CSV" : "Photon"));
      option.addEventListener("pointerdown", e => e.preventDefault());
      option.addEventListener("click", () => chooseHint(i));
      list.append(option);
    });
  }
  function setActiveHint(i) {
    activeHint = i;
    [...$("address-suggestions").children].forEach((el, index) => {
      el.setAttribute("aria-selected", String(index === i));
      if (index === i) {
        $("query").setAttribute("aria-activedescendant", el.id);
        el.scrollIntoView({block:"nearest"});
      }
    });
  }
  async function scheduleSuggestions() {
    stopSuggestions();
    const term = $("query").value.trim(), version = hintVersion, local = useFile ? rows : null;
    if (page !== "search" || kind !== "address" || term.length < 2) return;
    const current = () => version === hintVersion && kind === "address" && page === "search";
    try {
      const result = await engine.suggestAddress(term, local, window.sourceTraceFetch, false);
      if (!current()) return;
      showHints(result.suggestions);
    } catch { if (current()) suggestionStatus("Local suggestions could not be loaded."); }
    if (!current() || !$("online-suggestions").checked || term.length < 4) return;
    const key = term.toLowerCase();
    if (addressCache.has(key)) {showHints(addressCache.get(key)); return;}
    hintTimer = setTimeout(async () => {
      if (onlineInFlight) await onlineInFlight;
      if (!current()) return;
      const now = Date.now();
      while (addressCalls.length && now - addressCalls[0] >= 60_000) addressCalls.shift();
      if (addressCalls.length >= 15) {
        suggestionStatus("Online suggestions are paused briefly. You can still enter an address or use a local suggestion.");
        return;
      }
      addressCalls.push(now);
      const request = (async () => {
        try {
          const result = await engine.suggestAddress(term, local, window.sourceTraceFetch, true);
          if (!current()) return;
          showHints(result.suggestions);
          if (result.error) suggestionStatus("Online suggestions are unavailable. You can enter the address yourself.");
          else {
            addressCache.set(key, result.suggestions);
            if (addressCache.size > 40) addressCache.delete(addressCache.keys().next().value);
          }
        } catch {
          if (current()) suggestionStatus("Online suggestions are unavailable. You can enter the address yourself.");
        }
      })();
      onlineInFlight = request;
      await request;
      if (onlineInFlight === request) onlineInFlight = null;
    }, 650);
  }
  $("online-suggestions").setAttribute("aria-describedby", "suggest-disclosure");
  $("online-suggestions").addEventListener("change", () => {
    $("query").focus();
    scheduleSuggestions();
  });
  $("query").addEventListener("keydown", e => {
    if (kind !== "address" || e.isComposing) return;
    if (e.key === "Escape") {e.preventDefault(); stopSuggestions(); return;}
    if (!hints.length) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const next = e.key === "ArrowDown" ? (activeHint + 1) % hints.length :
        (activeHint <= 0 ? hints.length - 1 : activeHint - 1);
      setActiveHint(next);
    } else if (e.key === "Enter" && activeHint >= 0) {
      e.preventDefault(); chooseHint(activeHint);
    } else if (e.key === "Tab") stopSuggestions();
  });
  $("query").addEventListener("blur", stopSuggestions);
  function inScope(src) {
    return (!src.state || src.state === $("record-state").value) &&
      (!src.county || src.county === $("record-county").value);
  }
  function eligibleSeedSources() {
    let authority = null;
    if (registryKind() && window.RegistryIdentifiers) {
      try {authority = window.RegistryIdentifiers.authority(kind, $("query").value);} catch {}
    }
    return Object.entries(engine?.sources || {}).filter(([id, src]) =>
      src.kinds.includes(kind) && inScope(src) && (!id.startsWith("rdap_") || id === authority) &&
      (id !== privateSource || (verifiedSession && verifiedSession.email === accountEmail())));
  }
  function eligibleFollowSources() {
    return Object.entries(engine?.sources || {}).filter(([id,src]) => id !== privateSource && inScope(src) && src.kinds.some(k=>contactKinds.includes(k)));
  }
  function renderFollow() {
    const enabled = $("follow-enabled").checked, opts = eligibleFollowSources();
    $("follow-panel").hidden = !window.SourceConnections || !canFollow();
    for (const id of followSources) if (!opts.some(([key])=>id===key)) followSources.delete(id);
    $("follow-settings").hidden = !enabled;
    const count = followSources.size;
    $("follow-summary").textContent = "· " + (!enabled ? "Off" : count ? count + " online selected" :
      (rows !== null && followLocal ? "Local only" : "No source selected"));
    const box = $("follow-options"); box.replaceChildren();
    if (rows !== null) box.append(sourceOption("local","Local collection",fileName,followLocal,"file",on=>{followLocal=on;renderFollow();}));
    for (const [id,src] of opts) {
      const types = src.kinds.filter(k=>contactKinds.includes(k)).join(", ");
      const host = src.host + " · " + types + (id==="gravatar" ? " hash" : "");
      box.append(sourceOption(id,src.label,host,followSources.has(id),"globe",on=>{
        if(on)followSources.add(id);else followSources.delete(id);
        renderFollow();
      }));
    }
    $("follow-select-all").textContent = opts.length && opts.every(([id])=>followSources.has(id)) ?
      "Clear online providers" : "Select all listed providers";
    $("follow-select-all").hidden = !opts.length;
  }
  function canFollow() {return !["iban","username","package","doi","archive_id"].includes(kind);}
  $("follow-enabled").addEventListener("change",()=>{renderFollow();resetResults();});
  $("follow-budget").addEventListener("change",resetResults);
  $("follow-select-all").addEventListener("click",()=>{
    const opts=eligibleFollowSources(), remove=opts.every(([id])=>followSources.has(id));
    followSources.clear(); if(!remove)for(const [id] of opts)followSources.add(id);
    renderFollow();resetResults();
  });
  $("select-sources").addEventListener("click",()=>{
    if (kind === "username") return;
    const opts=eligibleSeedSources(), remove=opts.every(([id])=>selectedSources.has(id));
    selectedSources.clear(); if(!remove)for(const [id] of opts)selectedSources.add(id);
    renderSources();resetResults();
  });
  $("cancel-search").addEventListener("click",()=>{resetResults();notice("Search cancelled. Remaining lookups were stopped.");});
  function renderSources() {
    const box = $("source-options");
    box.replaceChildren();
    const services = eligibleSeedSources();
    for(const id of selectedSources)if(!services.some(([key])=>key===id))selectedSources.delete(id);
    const selectAll=$("select-sources");
    function updateSelectAll(){selectAll.textContent=services.every(([id])=>selectedSources.has(id)) ? "Clear listed sources" : "Select all listed sources";}
    selectAll.hidden=services.length<2 || kind === "username";updateSelectAll();
    $("source-help").textContent = kind === "username" ? "Choose one record source. Search sends the handle to that provider." :
      services.some(([,src])=>!src.localOnly) ? "Each source shows where your query goes. Choose the sources to include." : "These searches run on this device.";
    for (const [id, src] of services) {
      const location = id === privateSource ? "On device · this email only" : src.localOnly ? "On device · offline index" : src.host;
      const opt = sourceOption(id, src.label, location, selectedSources.has(id), src.localOnly ? "file" : "globe", on => {
        if (on && kind === "username") selectedSources.clear();
        if (on) selectedSources.add(id); else selectedSources.delete(id); updateSelectAll();
      });
      if (kind === "username") {
        const radio = opt.querySelector("input"); radio.type = "radio"; radio.name = "username-provider";
      }
      if (id === "gravatar") opt.querySelector("span").append(element("small", "", "Sends a stable SHA-256 hash derived from the email address."));
      if (id === "certspotter") opt.querySelector("span").append(element("small", "", "Free for personal or evaluation use. Looks up this exact domain."));
      if (src.fixedPublication) opt.querySelector("span").append(element("small", "", "Downloads a fixed public list. Your IP query stays on this device."));
      if (id === "openlibrary_authors") opt.querySelector("span").append(element("small", "", "Public author discovery for occasional, low-volume searches."));
      if (id === "stl_parcel") {
        const tip = kind === "name" ? "Use the exact assessor-listed owner or organization name." :
          "Use a street line, e.g. 41 S Central Ave. Add city and state after a comma.";
        opt.querySelector("span").append(element("small", "", tip));
      }
      box.append(opt);
      if (id === "official_notice_index") {
        const credits = element("p", "notice-attribution");
        const provider = element("a", "", "Have I Been Pwned");
        provider.href = "https://haveibeenpwned.com/";
        const license = element("a", "", "CC BY 4.0");
        license.href = "https://creativecommons.org/licenses/by/4.0/";
        for (const link of [provider, license]) {
          link.target = "_blank"; link.rel = "noopener noreferrer"; link.referrerPolicy = "no-referrer";
        }
        credits.append("Includes notices from the Washington Attorney General and a filtered catalog from ", provider, " (", license, ").");
        box.append(credits);
      }
    }
    if (rows !== null && csvKinds.has(kind)) {
      box.append(sourceOption("local", "Local collection", fileName, useFile, "file", on => {useFile = on; addressCache.clear(); stopSuggestions();}));
    }
    if (kind === "iban") box.append(context("IBAN format and checksum", "Validated locally. Account ownership and balance are outside this check.", false));
    if (registryKind() && kind !== "lei" && !services.some(([id])=>id.startsWith("rdap_"))) {
      const p = element("p","status-copy","Enter a public identifier to see its assigned regional registry."); box.append(p);
    }
    renderFollow();
    if (kind === "phone") box.append(context("Number format", "Offline calling-code context", false));
    if (kind === "plate" && rows === null) box.append(context("Local plate records", "Import a CSV for record matches, or choose Search the public web above.", true));
  }
  function selectFile() {
    $("csv-input").value = "";
    $("csv-input").click();
  }
  document.querySelectorAll("[data-import]").forEach(btn => btn.addEventListener("click", selectFile));
  $("csv-input").addEventListener("change", async event => {
    const file = event.target.files[0];
    if (!file) return;
    const token = ++importSerial;
    try {
      if (file.size > 4 * 1024 * 1024) throw new Error("The CSV exceeds 4 MiB.");
      const parsed = engine.parseCSV(await file.text());
      if (token !== importSerial) return;
      stopSuggestions(); addressCache.clear();
      rows = parsed; fileName = file.name; useFile = true; followLocal = true;
      renderLibrary(); renderSources(); resetResults();
      notice("Imported " + fileName + " · " + parsed.length + (parsed.length === 1 ? " record" : " records") + " available for this session.");
    } catch (e) {if (token === importSerial) notice(e.message || "The file could not be imported.");}
  });
  function renderLibrary() {
    $("file-name").textContent = rows === null ? "Local CSV collection" : fileName;
    $("file-info").textContent = rows === null ? "Import a UTF-8 CSV to search the records it contains. The file is available for this session only." :
      rows.length + " records loaded for this session. Closing or reloading the app clears the collection.";
    $("forget-file").hidden = rows === null;
    $("library-import").replaceChildren(icon("import"), document.createTextNode(rows === null ? "Import CSV" : "Replace CSV"));
    $("csv-info").textContent = "Include title and url plus at least one lookup column: name, email, phone, address, or plate. Add jurisdiction to identify the plate issuer when known. Use HTTPS citation URLs. The limit is 4 MiB and 10,000 rows.";
  }
  $("forget-file").addEventListener("click", () => {
    stopSuggestions(); addressCache.clear();
    importSerial++; rows = null; useFile = false; fileName = "";
    renderLibrary(); renderSources(); resetResults(); notice("The collection was removed from this session.");
  });
  $("query").addEventListener("input", () => {
    profileChoice = "";
    const hadExport = Boolean(verifiedSession);
    clearExport(); viewingSavedQuery = false; renderPublicWeb(); resetResults();
    if(registryKind() || hadExport)renderSources(); scheduleSuggestions();
  });
  $("jurisdiction").addEventListener("input", () => {renderPublicWeb(); resetResults();});
  $("public-web").addEventListener("toggle", renderPublicWeb);
  $("search-form").addEventListener("submit", async event => {
    event.preventDefault();
    stopSuggestions();
    if (pending) return;
    notice(""); fieldError("");
    const query = $("query").value.trim(), jurisdiction = $("jurisdiction").value.trim();
    if (!query) {
      fieldError("Enter a search term.");
      return;
    }
    if (kind !== "phone" && kind !== "iban" && !selectedSources.size && !(csvKinds.has(kind) && useFile && rows !== null)) {
      if (kind === "username" && !viewingSavedQuery && window.ProfileDirectory) {
        try {engine.normalizeQuery(kind,query);} catch (error) {fieldError(error.message); return;}
        $("profile-directory").open = true; renderProfileDirectory(); $("profile-filter").focus();
        $("live").textContent = "Choose a directory to open, or select a source to retrieve a cited record.";
        return;
      }
      if (!viewingSavedQuery && window.BrowserSources?.supports(kind)) {
        $("public-web").open = true; renderPublicWeb();
        const target = $("public-web-options").querySelector("a") || (kind === "plate" && !jurisdiction ? $("jurisdiction") : $("query"));
        target.focus();
        $("live").textContent = "Choose a web search engine, or select a source for record matches.";
        return;
      }
      fieldError(kind === "domain" ? "Select a domain record source." : kind === "plate" ? "Import a CSV containing plates and jurisdictions to run this search." :
        "Select a search source or import a local collection.");
      return;
    }
    const token = ++serial;
    currentSearch?.abort(); currentSearch = new AbortController();
    submittedReport = null; $("web-handoffs")?.remove();
    busy(true);
    $("live").textContent = "Searching selected sources.";
    try {
      const result = await window.SourceConnections.search({kind, query, jurisdiction: kind === "plate" ? jurisdiction : "",
        state: $("record-state").value, county: $("record-county").value,
        sources: [...selectedSources], rows: useFile && csvKinds.has(kind) ? rows : undefined,
        verifiedDomainImport: selectedSources.has(privateSource) ? verifiedSession : undefined,
        follow: canFollow() && $("follow-enabled").checked, followAll: $("follow-budget").value === "all",
        followSources: [...followSources],
        followRows: followLocal ? rows : null, signal:currentSearch.signal, fetch:window.sourceTraceFetch});
      if (serial !== token) return;
      report = result; submittedReport = result; currentId = null; viewingSavedQuery = false; renderPublicWeb();
      renderReport();
      $("live").textContent = "Search finished. " + result.results.length + " matching records.";
    } catch(e) {
      if (serial === token) {
        resetResults();
        fieldError(e.message || "The search could not be completed.");
      }
    } finally { if (serial === token) {currentSearch=null;busy(false);} }
  });
  function safeLink(url) {
    try {
      const value = new URL(url);
      if (value.protocol === "https:" && !value.username && !value.password) return value;
    } catch {}
    return null;
  }
  function webDestinations(kind, query, jurisdiction) {
    const options = window.BrowserSources?.forQuery(kind, query, jurisdiction) || [];
    if (!options.length) return null;
    const fragment = document.createDocumentFragment(), links = element("nav");
    links.setAttribute("aria-label", "Web search destinations");
    const term = kind === "plate" ? query + " " + jurisdiction : query;
    fragment.append(element("p", "", "Choose a search engine to send “" + term + "” to its website in your browser."));
    for (const option of options) {
      const url = safeLink(option.url);
      if (!url || url.hostname !== option.host) continue;
      const link = element("a", "citation", option.label + " · " + option.host);
      link.href = url.href; link.target = "_blank"; link.rel = "noopener noreferrer"; link.referrerPolicy = "no-referrer";
      link.append(icon("link")); links.append(link);
    }
    fragment.append(links);
    return fragment;
  }
  function renderPublicWeb() {
    renderProfileDirectory();
    renderAccountActions();
    const panel = $("public-web"), content = $("public-web-options");
    panel.hidden = !window.BrowserSources?.supports(kind) || viewingSavedQuery;
    content.replaceChildren();
    if ($("web-handoffs")) $("web-handoffs").hidden = panel.open && !panel.hidden;
    if (panel.hidden || !panel.open) return;
    let message = "Enter a " + kinds[kind][0].toLowerCase() + " in the search field.";
    const raw = $("query").value, issuer = $("jurisdiction").value.trim();
    if (raw.trim()) {
      try {
        const query = engine.normalizeQuery(kind, raw);
        const links = webDestinations(kind, query, issuer);
        if (links) {content.append(links); return;}
        message = kind === "plate" ? "Enter the issuing state or jurisdiction to search for this plate on the web." : "Enter a valid query.";
      } catch (error) {message = error.message;}
    }
    content.append(element("p", "", message));
  }

  function clearProfileDirectory() {
    profileChoice = ""; $("profile-directory").open = false;
    $("profile-filter").value = ""; $("profile-category").value = "";
  }
  function renderProfileDirectory() {
    const catalog = window.ProfileDirectory, panel = $("profile-directory"), box = $("profile-sites"), preview = $("profile-preview");
    panel.hidden = kind !== "username" || viewingSavedQuery || !catalog;
    box.replaceChildren(); preview.replaceChildren(); $("profile-count").textContent = "";
    if (panel.hidden || !panel.open) return;
    const matches = catalog.filter($("profile-filter").value, $("profile-category").value);
    if (!matches.some(site => site.id === profileChoice)) profileChoice = "";
    $("profile-count").textContent = matches.length ? matches.length + (matches.length === 1 ? " directory" : " directories") : "No matching directories.";
    for (const group of catalog.groups) {
      const sites = matches.filter(site => site.group === group);
      if (!sites.length) continue;
      const section = element("section", "profile-group"), buttons = element("div", "profile-sites");
      section.append(element("h4", "", group), buttons);
      for (const site of sites) {
        const pick = element("button", "", site.name); pick.type = "button";
        pick.setAttribute("aria-pressed", String(site.id === profileChoice));
        pick.addEventListener("click", () => {
          profileChoice = site.id;
          box.querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed",String(b === pick)));
          renderProfilePreview(site);
          if (preview.querySelector("a")) preview.querySelector("a").focus();
          else if (!$("query").value.trim()) $("query").focus();
        });
        buttons.append(pick);
      }
      box.append(section);
    }
    if (profileChoice) renderProfilePreview(matches.find(site => site.id === profileChoice));
    function renderProfilePreview(site) {
      const handle = $("query").value, target = catalog.destination(site.id,handle);
      preview.replaceChildren();
      if (!target) {
        preview.append(element("p", "", handle.trim() ? "This handle is outside the supported format for " + site.name + "." :
          "Enter a handle in the search field to open " + site.name + "."));
        return;
      }
      const open = element("a", "citation", "Open on " + target.name);
      open.href = target.url; open.target = "_blank"; open.rel = "noopener noreferrer"; open.referrerPolicy = "no-referrer";
      open.append(icon("link")); preview.append(element("p", "", target.url), open);
    }
  }
  for (const group of window.ProfileDirectory?.groups || []) {
    const item = element("option","",group); item.value = group; $("profile-category").append(item);
  }
  $("profile-directory").addEventListener("toggle", renderProfileDirectory);
  $("profile-filter").addEventListener("input", renderProfileDirectory);
  $("profile-category").addEventListener("change", renderProfileDirectory);

  function accountEmail() {
    if (kind !== "email" || viewingSavedQuery) return "";
    try {return engine.normalizeQuery("email", $("query").value);} catch {return "";}
  }
  function renderAccountActions() {
    const email = accountEmail(), link = $("account-provider");
    $("account-privacy").hidden = !email;
    $("account-email").textContent = email;
    $("copy-account").hidden = !email || typeof navigator.clipboard?.writeText !== "function";
    if (email) link.href = "https://haveibeenpwned.com/";
    else link.removeAttribute("href");
    $("verified-import").hidden = !window.VerifiedDomainImport;
    if (!email) $("verified-import").open = false;
  }
  $("copy-account").addEventListener("click", async () => {
    const email = accountEmail();
    if (!email) return;
    try {
      await navigator.clipboard.writeText(email);
      if (email === accountEmail()) $("copy-account-status").textContent = "Email copied.";
    } catch {
      if (email === accountEmail()) $("copy-account-status").textContent = "Select the email above to copy it on this device.";
    }
  });
  function clearExport(keepDomain = false) {
    exportVersion++;
    if (verifiedSession) window.VerifiedDomainImport.release(verifiedSession);
    verifiedSession = null; selectedSources.delete(privateSource);
    $("export-json").value = ""; $("remove-export").hidden = true;
    $("export-status").textContent = ""; $("copy-account-status").textContent = "";
    if (!keepDomain) $("export-domain").value = "";
  }
  function exportScope() {
    const email = accountEmail(), domain = engine.normalizeQuery("domain", $("export-domain").value);
    if (!email || email.slice(email.lastIndexOf("@")+1) !== domain) throw new Error("Enter the verified domain for the email above.");
    return {domain,email};
  }
  $("export-domain").addEventListener("input", () => {
    const hadExport = Boolean(verifiedSession);
    clearExport(true);
    if (hadExport) {renderSources(); resetResults();}
  });
  $("choose-export").addEventListener("click", () => {
    try {
      exportScope(); $("export-status").textContent = ""; $("export-json").value = ""; $("export-json").click();
    } catch { $("export-status").textContent = "Enter the email’s verified domain before choosing its export."; }
  });
  $("export-json").addEventListener("change", async event => {
    const file = event.target.files[0];
    if (!file) return;
    clearExport(true); const token = exportVersion;
    renderSources(); resetResults();
    try {
      const scope = exportScope();
      if (file.size > 4 * 1024 * 1024) throw new Error("Choose an export up to 4 MiB.");
      const raw = await file.text();
      if (token !== exportVersion) return;
      verifiedSession = window.VerifiedDomainImport.parse(raw, scope);
      selectedSources.add(privateSource); $("remove-export").hidden = false;
      $("export-status").textContent = "Ready. Search to check this email in the imported export.";
      renderSources();
    } catch (error) {
      if (token === exportVersion) $("export-status").textContent = error.message || "The export could not be read.";
    }
  });
  $("remove-export").addEventListener("click", () => {
    clearExport(); renderSources(); resetResults(); $("export-status").textContent = "The import was cleared.";
  });
  function portalCard(portal) {
    const card = element("article", "portal"), url = safeLink(portal.url);
    card.append(element("h3", "", portal.label || portal.name));
    if (portal.note) card.append(element("p", "portal-note", portal.note));
    if (url) {
      const link = element("a", "citation", url.hostname);
      link.href = url.href; link.target = "_blank"; link.rel = "noopener noreferrer"; link.referrerPolicy = "no-referrer";
      link.setAttribute("aria-label", "Open " + (portal.label || portal.name) + " at " + url.hostname);
      link.append(icon("link")); card.append(link);
    }
    return card;
  }
  function compactPortals(portals) {
    const links = element("div", "region-list");
    for (const portal of portals) {
      const url = safeLink(portal.url);
      if (!url) continue;
      const link = element("a", "citation", portal.label || portal.name);
      link.href = url.href; link.target = "_blank"; link.rel = "noopener noreferrer"; link.referrerPolicy = "no-referrer";
      link.append(icon("link")); links.append(link);
    }
    return links;
  }
  const counties = () => window.TaxDirectory?.countiesMO || [];
  const findCounty = code => counties().find(c => String(c.code) === code);
  function regionLabel(state, county) {
    const match = findCounty(county);
    return match && state === "MO" ? match.name + ", " + state : state;
  }
  function regionPortals(state, county) {
    if (state === "MO" && county === "29189") return window.TaxDirectory?.featured || [];
    const match = state === "MO" && findCounty(county);
    if (match) return [{label: match.name + " public offices", url: match.url, note: match.note}];
    const region = window.TaxDirectory?.states.find(s => s.code === state);
    return region ? [region] : [];
  }
  function updateRegion() {
    const state = $("record-state").value, county = $("record-county");
    $("record-county-wrap").hidden = state !== "MO";
    if (state !== "MO") county.value = "";
    for (const id of selectedSources) {
      const src = engine.sources[id];
      if ((src.state && src.state !== state) || (src.county && src.county !== county.value)) selectedSources.delete(id);
    }
    const box = $("regional-links"); box.replaceChildren();
    if (state) {
      const links = regionPortals(state, county.value);
      if (links.length) {
        box.append(element("h3", "", "Official portals · " + regionLabel(state, county.value)), compactPortals(links));
      }
    }
  }
  function renderTaxRegion() {
    const state = $("tax-state").value, county = $("tax-county");
    $("tax-county-wrap").hidden = state !== "MO";
    if (state !== "MO") county.value = "";
    const where = $("tax-state-result"); where.replaceChildren();
    const region = window.TaxDirectory?.states.find(s => s.code === state);
    if (region) where.append(portalCard(region));
    if (state === "MO" && county.value) {
      for (const item of regionPortals(state, county.value)) where.append(portalCard(item));
    }
    $("use-tax-region").hidden = !state;
  }
  function initializeDirectory() {
    const data = window.TaxDirectory;
    const states = data?.states || [], list = $("jurisdictions"), select = $("tax-state");
    function option(label, value) {
      const opt = element("option", "", label); opt.value = value; return opt;
    }
    select.append(option("Choose a state or district", ""));
    $("record-state").append(option("Any state", ""));
    for (const state of states) {
      select.append(option(state.name, state.code));
      $("record-state").append(option(state.name, state.code));
      const suggestion = element("option"); suggestion.value = state.name; suggestion.label = state.code;
      list.append(suggestion);
    }
    for (const id of ["tax-county", "record-county"]) {
      $(id).append(option("Any Missouri county", ""));
      for (const county of counties()) $(id).append(option(county.name, String(county.code)));
    }
    for (const id of ["record-state", "record-county"]) {
      $(id).addEventListener("change", () => {updateRegion(); renderSources(); resetResults();});
    }
    select.addEventListener("change", renderTaxRegion);
    $("tax-county").addEventListener("change", renderTaxRegion);
    $("use-tax-region").addEventListener("click", () => {
      $("record-state").value = select.value;
      $("record-county").value = $("tax-county").value;
      updateRegion(); renderSources(); resetResults(); go("search"); $("query").focus();
    });
    for (const service of data?.featured || []) $("county-portals").append(portalCard(service));
  }
  function renderReport() {
    const box = $("results");
    graphView?.dispose(); graphView=window.SourceGraphView.create(report,sourceLabel);
    box.replaceChildren(graphView.element);
    $("result-count").hidden = false;
    $("result-count").textContent = String(report.results.length);
    $("save-report").hidden = report.kind === "iban" || report.private === true || Boolean(report.sources[privateSource]); $("save-report").disabled = !!currentId;
    $("save-report").replaceChildren(icon("bookmark"), document.createTextNode(currentId ? "Snapshot saved" : "Save snapshot"));
    const statuses = element("ul", "source-status-list");
    let errors = 0;
    for (const [id, state] of Object.entries(report.sources)) {
      const failed = state.status === "error";
      if (failed) errors++;
      statuses.append(element("li", failed ? "failed" : "", sourceLabel(id) + " · " +
        (failed ? state.message || "Source unavailable" : state.matches + (state.matches === 1 ? " match" : " matches") +
          (state.message ? " · " + state.message : ""))));
    }
    if (statuses.childElementCount) box.append(statuses);
    if (report.context) box.append(element("p", "status-box", report.context));
    const completed = Object.values(report.sources).some(source => source.status === "ok") || Boolean(report.context);
    if (completed && report === submittedReport && !currentId) {
      const links = webDestinations(report.kind, report.query, report.jurisdiction);
      if (links) {
        const panel = element("section", "web-handoffs");
        panel.id = "web-handoffs"; panel.hidden = $("public-web").open;
        panel.append(element("h3", "", "Search the web"), links); box.append(panel);
      }
    }
    if (!report.results.length) {
      if (errors && errors === Object.keys(report.sources).length) {
        box.append(empty("Sources unavailable", "The selected sources could not complete this lookup."));
      } else if (!report.context || Object.keys(report.sources).length) {
        box.append(empty("No matching records", "The completed sources returned no citations for this query."));
      }
    }
    for (const item of report.results) {
      const card = element("article", "record"), evidence = element("ul");
      card.append(element("h3", "", item.title));
      for (const obs of item.observations) {
        const row = element("li"); row.append(element("b", "", sourceLabel(obs.source) + " · "), document.createTextNode(obs.evidence));
        evidence.append(row);
      }
      card.append(evidence);
      const url = safeLink(item.url);
      if (url) {
        const anchor = element("a", "citation", url.hostname);
        anchor.href = url.href; anchor.target = "_blank"; anchor.rel = "noopener noreferrer";
        anchor.setAttribute("aria-label", "Open citation for " + item.title + " at " + url.hostname);
        anchor.append(icon("link")); card.append(anchor);
      }
      box.append(card);
    }
    if (report.state) {
      const links = regionPortals(report.state, report.county);
      const region = element("aside", "result-region");
      region.append(element("h3", "", "Location context · " + regionLabel(report.state, report.county)));
      if (links.length) region.append(compactPortals(links));
      box.append(region);
    }
    if (report.kind === "name" || report.kind === "address") {
      const related = element("button", "soft-button", "Find official property & tax portals");
      related.type = "button"; related.id = "tax-context"; related.prepend(icon("bank"));
      related.addEventListener("click", () => {
        $("tax-state").value = report.state || "";
        $("tax-county").value = report.county || "";
        renderTaxRegion(); go("property");
      });
      box.append(related);
    }
  }
  $("save-report").addEventListener("click", () => {
    if (!report || report.kind === "iban" || report.private === true || report.sources[privateSource] || currentId) return;
    const id = Date.now().toString(36) + "-" + Math.random().toString(36).slice(2);
    if (!store([{id, report}, ...snapshots])) return;
    currentId = id; viewingSavedQuery = true; $("public-web").open = false; renderPublicWeb(); refreshCount(); renderReport();
    $("live").textContent = "Snapshot saved on this device.";
  });
  function openSnapshot(snapshot) {
    clearProfileDirectory();
    clearExport();
    viewingSavedQuery = true; $("public-web").open = false;
    currentSearch?.abort(); currentSearch=null; serial++; busy(false); go("search"); fieldError("");
    kind = snapshot.report.kind;
    selectedSources = new Set(); followSources.clear(); useFile = false;
    $("record-state").value = snapshot.report.state || "";
    $("record-county").value = snapshot.report.county || "";
    updateRegion(); updateInput(); renderSources();
    $("query").value = snapshot.report.query;
    if (registryKind()) renderSources();
    $("jurisdiction").value = snapshot.report.jurisdiction || "";
    $("online-suggestions").checked = false;
    report = snapshot.report; submittedReport = null; currentId = snapshot.id;
    renderReport();
    $("results-title").setAttribute("tabindex", "-1");
    $("results-title").focus();
    notice("Viewing saved results from " + stamp(report.observed_at) + ".");
  }
  function stamp(value) {
    const date = new Date(value);
    return Number.isNaN(date.valueOf()) ? "unknown time" : date.toLocaleString(undefined, {dateStyle:"medium",timeStyle:"short"});
  }
  function removeSnapshot(id) {
    if (!store(snapshots.filter(entry => entry.id !== id))) return;
    selectedSnapshots.delete(id); confirmDelete = null;
    if (currentId === id) {currentId = null; if (report) renderReport();}
    refreshCount(); renderSnapshots();
    $("live").textContent = "Snapshot deleted.";
  }
  function renderSnapshots() {
    const box = $("snapshot-list");
    box.replaceChildren();
    $("comparison").hidden = true;
    if (!snapshots.length) {
      box.append(empty("No saved snapshots", "Run a search and choose Save snapshot to keep a copy on this device.", "layers"));
      return;
    }
    const controls = [];
    for (const item of snapshots) {
      const row = element("article", "snapshot-row"), selection = element("input"), meta = element("div", "snapshot-meta");
      selection.type = "checkbox"; selection.checked = selectedSnapshots.has(item.id);
      selection.setAttribute("aria-label", "Select snapshot for " + item.report.query + " from " + stamp(item.report.observed_at));
      const title = element("button", "inline-btn", item.report.query);
      title.addEventListener("click", () => openSnapshot(item));
      meta.append(title, element("p", "", kinds[item.report.kind][0] + (item.report.state ? " · " + regionLabel(item.report.state, item.report.county) : "") + " · " + stamp(item.report.observed_at) + " · " + item.report.results.length + " results"));
      row.append(selection, meta);
      if (confirmDelete === item.id) {
        const cancel = element("button", "soft-button", "Cancel"), confirm = element("button", "soft-button danger", "Delete");
        cancel.addEventListener("click", () => {confirmDelete = null; renderSnapshots();});
        confirm.addEventListener("click", () => removeSnapshot(item.id)); row.append(cancel, confirm);
      } else {
        const rm = element("button", "icon-btn"); rm.append(icon("trash")); rm.setAttribute("aria-label", "Delete snapshot for " + item.report.query);
        rm.addEventListener("click", () => {confirmDelete = item.id; renderSnapshots();}); row.append(rm);
      }
      controls.push(selection);
      selection.addEventListener("change", () => {
        if (selection.checked) selectedSnapshots.add(item.id); else selectedSnapshots.delete(item.id);
        syncChoices();
        $("comparison").hidden = true;
      });
      box.append(row);
    }
    const action = element("button", "primary"), actions = element("div", "snapshot-actions");
    action.append(icon("compare"), document.createTextNode("Compare selected"));
    function syncChoices() {
      action.disabled = selectedSnapshots.size !== 2;
      controls.forEach(input => {input.disabled = !input.checked && selectedSnapshots.size >= 2;});
    }
    syncChoices();
    action.addEventListener("click", () => {
      const pair = snapshots.filter(item => selectedSnapshots.has(item.id))
        .sort((a,b) => new Date(a.report.observed_at) - new Date(b.report.observed_at));
      if (pair.length !== 2) return;
      const area = $("comparison");
      area.hidden = false; area.className = "comparison"; area.replaceChildren(element("h2", "", "Comparison"));
      try {area.append(element("pre", "", engine.compare(pair[0].report, pair[1].report)));}
      catch(e) {area.append(element("p", "error", e.message || "These snapshots cannot be compared."));}
      area.setAttribute("tabindex", "-1"); area.focus();
    });
    actions.append(action); box.append(actions);
  }
  initializeDirectory(); loadSnapshots(); refreshCount(); renderLibrary(); renderKinds(); updateInput(); renderSources(); resetResults();
  if (!engine) notice("The search engine could not be loaded. Reopen the application.");
})();
