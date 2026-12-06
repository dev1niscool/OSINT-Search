"use strict";
(() => {
  const $ = (id) => document.getElementById(id);
  const engine = window.SourceTrace;
  const drawings = {
    search: '<circle cx="10.5" cy="10.5" r="6.7"/><path d="m16 16 5 5"/>',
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
    plate: ["Plate", "Enter a license plate", "text"]
  };
  const pages = {search: "Search", snapshots: "Snapshots", library: "Source library"};
  const storageKey = "sourceTrace.snapshots.v1";
  let kind = "name", page = "search", rows = null, fileName = "", report = null, currentId = null;
  let serial = 0, importSerial = 0, pending = false, confirmDelete = null;
  let snapshots = [], selectedSnapshots = new Set(), selectedSources = new Set(), useFile = false;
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
    $("search-button").disabled = value;
    $("search-button").replaceChildren(document.createTextNode(value ? "Searching…" : "Search"), icon("arrow"));
    $("results").setAttribute("aria-busy", String(value));
    $("search-form").setAttribute("aria-busy", String(value));
  }
  function resetResults() {
    serial++;
    busy(false);
    report = null;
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
      const wrapper = element("label", "kind");
      const radio = element("input");
      radio.type = "radio"; radio.name = "kind"; radio.value = id;
      radio.checked = id === kind;
      wrapper.classList.toggle("selected", radio.checked);
      wrapper.append(radio, icon(id), element("span", "", label));
      radio.addEventListener("change", () => setKind(id));
      group.append(wrapper);
    }
  }
  function setKind(id) {
    kind = id; selectedSources.clear();
    $("query").value = "";
    $("jurisdiction").value = "";
    updateInput();
    renderSources();
    resetResults();
    $("query").focus();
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
    $("query").maxLength = {name: 300, email: 254, phone: 64, address: 500, plate: 24}[kind];
    $("query").setAttribute("autocapitalize", kind === "name" || kind === "address" ? "words" : "none");
    $("jurisdiction-wrap").hidden = kind !== "plate";
    $("jurisdiction").required = kind === "plate";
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
  function renderSources() {
    const box = $("source-options");
    box.replaceChildren();
    const services = Object.entries(engine?.sources || {}).filter(([, src]) => src.kinds.includes(kind));
    $("source-help").textContent = services.length ? "Selected services receive your query when you search." : "These searches run on this device.";
    for (const [id, src] of services) {
      box.append(sourceOption(id, src.label, src.host, selectedSources.has(id), "globe", on => {
        if (on) selectedSources.add(id); else selectedSources.delete(id);
      }));
    }
    if (rows !== null) {
      box.append(sourceOption("local", "Local collection", fileName, useFile, "file", on => {useFile = on;}));
    }
    if (kind === "phone") box.append(context("Number format", "Offline calling-code context", false));
    if (kind === "plate" && rows === null) box.append(context("Local collection required", "Search plate records by issuing jurisdiction.", true));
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
      rows = parsed; fileName = file.name; useFile = true;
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
    $("csv-info").textContent = "Include title and url plus at least one lookup column: name, email, phone, address, or plate. Include jurisdiction for plate records. Use HTTPS citation URLs. The limit is 4 MiB and 10,000 rows.";
  }
  $("forget-file").addEventListener("click", () => {
    importSerial++; rows = null; useFile = false; fileName = "";
    renderLibrary(); renderSources(); resetResults(); notice("The collection was removed from this session.");
  });
  $("query").addEventListener("input", resetResults);
  $("jurisdiction").addEventListener("input", resetResults);
  $("search-form").addEventListener("submit", async event => {
    event.preventDefault();
    if (pending) return;
    notice(""); fieldError("");
    const query = $("query").value.trim(), jurisdiction = $("jurisdiction").value.trim();
    if (!query || (kind === "plate" && !jurisdiction)) {
      fieldError(kind === "plate" ? "Enter a plate and its issuing jurisdiction." : "Enter a search term.");
      return;
    }
    if (kind !== "phone" && !selectedSources.size && !(useFile && rows !== null)) {
      fieldError(kind === "plate" ? "Import a CSV containing plates and jurisdictions to run this search." :
        "Select a search source or import a local collection.");
      return;
    }
    const token = ++serial;
    busy(true);
    $("live").textContent = "Searching selected sources.";
    try {
      const result = await engine.search({kind, query, jurisdiction: kind === "plate" ? jurisdiction : "",
        sources: [...selectedSources], rows: useFile ? rows : undefined, fetch: window.sourceTraceFetch});
      if (serial !== token) return;
      report = result; currentId = null;
      renderReport();
      $("live").textContent = "Search finished. " + result.results.length + " matching records.";
    } catch(e) {
      if (serial === token) {
        resetResults();
        fieldError(e.message || "The search could not be completed.");
      }
    } finally { if (serial === token) busy(false); }
  });
  function safeLink(url) {
    try {
      const value = new URL(url);
      if (value.protocol === "https:" && !value.username && !value.password) return value;
    } catch {}
    return null;
  }
  function renderReport() {
    const box = $("results");
    box.replaceChildren();
    $("result-count").hidden = false;
    $("result-count").textContent = String(report.results.length);
    $("save-report").hidden = false; $("save-report").disabled = !!currentId;
    $("save-report").replaceChildren(icon("bookmark"), document.createTextNode(currentId ? "Snapshot saved" : "Save snapshot"));
    const statuses = element("ul", "source-status-list");
    let errors = 0;
    for (const [id, state] of Object.entries(report.sources)) {
      const failed = state.status === "error";
      if (failed) errors++;
      statuses.append(element("li", failed ? "failed" : "", sourceLabel(id) + " · " +
        (failed ? state.message || "Source unavailable" : state.matches + (state.matches === 1 ? " match" : " matches"))));
    }
    if (statuses.childElementCount) box.append(statuses);
    if (report.context) box.append(element("p", "status-box", report.context));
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
  }
  $("save-report").addEventListener("click", () => {
    if (!report || currentId) return;
    const id = Date.now().toString(36) + "-" + Math.random().toString(36).slice(2);
    if (!store([{id, report}, ...snapshots])) return;
    currentId = id; refreshCount(); renderReport();
    $("live").textContent = "Snapshot saved on this device.";
  });
  function openSnapshot(snapshot) {
    serial++; busy(false); go("search"); fieldError("");
    kind = snapshot.report.kind;
    selectedSources = new Set(); useFile = false;
    updateInput(); renderSources();
    $("query").value = snapshot.report.query;
    $("jurisdiction").value = snapshot.report.jurisdiction || "";
    report = snapshot.report; currentId = snapshot.id;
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
      meta.append(title, element("p", "", kinds[item.report.kind][0] + " · " + stamp(item.report.observed_at) + " · " + item.report.results.length + " results"));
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
  loadSnapshots(); refreshCount(); renderLibrary(); renderKinds(); updateInput(); renderSources(); resetResults();
  if (!engine) notice("The search engine could not be loaded. Reopen the application.");
})();
