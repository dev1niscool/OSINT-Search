/* Public catalog records. Neither adapter opens item content or publisher URLs. */
(() => {
  "use strict";

  function normalize(kind, raw) {
    if (typeof raw !== "string" || raw.length > 160 || /[\u0000-\u001f\u007f]/.test(raw))
      throw new Error("Enter a single catalog identifier.");
    const text = raw.trim();
    if (kind === "archive_id") {
      if (!/^[A-Za-z0-9][A-Za-z0-9_.-]{0,99}$/.test(text) || text.includes(".."))
        throw new Error("Enter an Internet Archive item ID of up to 100 letters, numbers, periods, hyphens or underscores.");
      return text;
    }
    if (kind !== "doi") throw new Error("Unknown catalog identifier.");
    const doi = text.toLowerCase();
    if (!/^10\.\d{4,9}\/[a-z0-9][a-z0-9_.-]{0,120}$/.test(doi) || doi.includes(".."))
      throw new Error("Enter a DOI such as 10.14454/3w3z-sa82. This lookup accepts a single suffix made of letters, digits, hyphens, underscores or periods.");
    return doi;
  }

  async function dataCite(raw, {json, display}) {
    const id = normalize("doi", raw);
    const url = "https://api.datacite.org/dois/" + id;
    const result = await json(url, true);
    if (result === null) return [];
    const record = result?.data, attr = record?.attributes;
    if (record?.type !== "dois" || typeof record.id !== "string" || record.id.toLowerCase() !== id ||
        typeof attr?.doi !== "string" || attr.doi.toLowerCase() !== id || attr.state !== "findable")
      throw new Error("DataCite returned an unexpected DOI record.");
    const titles = Array.isArray(attr.titles) ? attr.titles : [];
    const title = display(titles.find(t => !t?.titleType && typeof t?.title === "string")?.title);
    if (!title) throw new Error("The DataCite record is missing its title.");
    const details = ["DataCite lists DOI " + id + "."];
    const publisher = display(attr.publisher), type = display(attr.types?.resourceTypeGeneral);
    if (publisher) details.push("Publisher: " + publisher + ".");
    if (Number.isInteger(attr.publicationYear) && attr.publicationYear >= 1000 && attr.publicationYear <= 9999)
      details.push("Publication year: " + attr.publicationYear + ".");
    if (type) details.push("Resource type: " + type + ".");
    return [{title, url, evidence: details.join(" ")}];
  }

  async function archive(raw, {json, display}) {
    const id = normalize("archive_id", raw);
    const result = await json("https://archive.org/metadata/" + id + "/metadata", true);
    if (result === null || result?.error === "Couldn't locate item '" + id + "'") return [];
    const record = result?.result;
    if (record?.identifier !== id || !display(record.title))
      throw new Error("Internet Archive returned an unexpected item record.");
    const media = display(record.mediatype);
    return [{title: display(record.title), url: "https://archive.org/details/" + id,
      evidence: "Internet Archive lists this exact item identifier, " + id + "." + (media ? " Media type: " + media + "." : "")}];
  }

  globalThis.CatalogItemIdentifiers = {normalize};
  globalThis.CatalogItemRecords = {
    datacite_doi: {label:"DataCite DOI metadata", host:"api.datacite.org", kinds:["doi"], lookup:dataCite},
    archive_item: {label:"Internet Archive item metadata", host:"archive.org", kinds:["archive_id"], lookup:archive}
  };
})();
