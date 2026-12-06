/* Served to the browser by the standalone web service. */
(() => {
  "use strict";
  // This script loads after core.js and before app.js builds either provider picker.
  delete window.SourceTrace.sources.certspotter;
  delete window.SourceTrace.sources.openlibrary_authors;
  window.sourceTraceWebFetch = async function (url, accept) {
    // The regular bridge validates these fixed publication URLs before calling.
    // Keep the entered IP in the browser and leave publication delivery to its owner.
    const publication = accept === "text/plain";
    const controller = new AbortController();
    const expiry = setTimeout(() => controller.abort(), 18000);
    try {
      const options = {credentials:"omit", redirect:"error", referrerPolicy:"no-referrer",
        cache:"no-store", signal:controller.signal};
      if (!publication) Object.assign(options, {method:"POST", mode:"same-origin",
        headers:{"Content-Type":"application/json", "X-Source-Trace":"lookup"},
        body:JSON.stringify({url, accept})});
      const response = await fetch(publication ? url : "/api/lookup", options);
      if (!response.ok) return {status:response.status, text:""};
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let bytes = 0, text = "";
      for (;;) {
        const part = await reader.read();
        if (part.done) break;
        bytes += part.value.byteLength;
        if (bytes > 1048576) {await reader.cancel(); throw new Error("Provider response exceeds 1 MiB.");}
        text += decoder.decode(part.value, {stream:true});
      }
      return {status:response.status, text:text + decoder.decode()};
    } finally {clearTimeout(expiry);}
  };
  const notice = document.getElementById("hosted-disclosure");
  if (notice) {
    notice.textContent = "For online searches, this web service receives the lookup and sends it to the selected provider. Published IP lists are requested directly from their publishers and checked in your browser.";
    const authors = document.createElement("a");
    authors.href = "https://openlibrary.org/search/authors";
    authors.textContent = "Search authors on Open Library";
    authors.target = "_blank";
    authors.rel = "noopener noreferrer";
    notice.append(" ", authors);
    notice.hidden = false;
  }
})();
