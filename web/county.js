/* Public, county-published parcel assessments. Restrict matches to a street
   address in the user's selected county. Never infer a taxpayer's residence. */
(() => {
  "use strict";
  const endpoint = "https://services2.arcgis.com/w657bnjzrjguNyOy/arcgis/rest/services/Pardata_Juris/FeatureServer/1/query";
  const fields = "LOCATOR,PROP_ADD,PROP_ZIP,TAXYR,OWNER_NAME,TOTASSMT";
  const abbreviations = {
    NORTH:"N", SOUTH:"S", WEST:"W", EAST:"E", STREET:"ST", AVENUE:"AVE", DRIVE:"DR",
    ROAD:"RD", LANE:"LN", BOULEVARD:"BLVD", HIGHWAY:"HWY", COURT:"CT", PLACE:"PL",
    CIRCLE:"CIR", TERRACE:"TER", PARKWAY:"PKWY",
  };
  function streetKey(line) {
    return line.toUpperCase().replace(/\./g, "").trim().split(/\s+/)
      .map(w => abbreviations[w] || w).join(" ");
  }
  function queryURL(where) {
    const params = new URLSearchParams({
      where, outFields:fields, returnGeometry:"false", resultRecordCount:"8", f:"json",
    });
    return endpoint + "?" + params;
  }
  const literal = text => "'" + text.replace(/'/g, "''") + "'";
  const clean = value => typeof value === "string" ? value.replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, " ").trim().slice(0,160) : "";

  async function searchParcel(address, fetch) {
    const line = streetKey(address.split(",")[0]);
    if (!/^\d+[\p{L}\p{N} '\-/]{2,95}$/u.test(line)) {
      throw new Error("Use a street number and street name, such as 41 S Central Ave. Separate any city with a comma.");
    }
    const zip = address.match(/,.*\b(\d{5})(?:-\d{4})?\s*$/)?.[1];
    const filter = "PROP_ADD = " + literal(line) + (zip ? " AND PROP_ZIP = " + literal(zip) : "");
    return searchRecords(filter, fetch, a => streetKey(clean(a.PROP_ADD)) === line &&
      (!zip || String(a.PROP_ZIP).trim() === zip));
  }

  async function searchOwner(name, fetch) {
    const owner = clean(name).toUpperCase().replace(/\s+/g, " ").trim();
    if (owner.length < 2 || owner.length > 100 || !/^[\p{L}\p{M}\p{N} .'&,/-]+$/u.test(owner)) {
      throw new Error("Enter a full name or organization as it appears on the assessment.");
    }
    const words = owner.split(" ");
    const forms = new Set([owner]);
    if (words.length >= 2 && words.length <= 5 && !owner.includes(",")) {
      const last = words[words.length - 1], given = words.slice(0, -1).join(" ");
      forms.add(last + " " + given);
      forms.add(last + ", " + given);
    }
    const filter = "OWNER_NAME IN (" + [...forms].map(literal).join(",") + ")";
    return searchRecords(filter, fetch, a => forms.has(clean(a.OWNER_NAME).toUpperCase()));
  }

  async function searchRecords(filter, fetch, matches) {
    const response = await fetch(queryURL(filter), "application/json");
    if (response.status !== 200) throw new Error("St. Louis County parcel service unavailable.");
    let data;
    try { data = JSON.parse(response.text); } catch { throw new Error("Invalid county parcel response."); }
    if (data?.error || !Array.isArray(data?.features)) throw new Error("The county parcel service could not complete this search.");
    const results = [];
    for (const feature of data.features.slice(0, 8)) {
      const a = feature?.attributes;
      if (!a || !clean(a.PROP_ADD) || !matches(a)) continue;
      const locator = clean(a.LOCATOR);
      if (!/^[A-Z0-9-]{2,20}$/i.test(locator)) continue;
      const evidence = ["St. Louis County assessor parcel " + locator];
      if (Number.isInteger(a.TAXYR)) evidence.push("tax year " + a.TAXYR);
      const owner = clean(a.OWNER_NAME);
      if (owner) evidence.push("owner listed on this assessment: " + owner);
      if (typeof a.TOTASSMT === "number" && Number.isFinite(a.TOTASSMT) && a.TOTASSMT >= 0) {
        evidence.push("total assessed value " + a.TOTASSMT.toLocaleString("en-US", {style:"currency",currency:"USD",maximumFractionDigits:0}));
      }
      const zip = String(a.PROP_ZIP || "").trim();
      const address = clean(a.PROP_ADD) + (/^\d{5}(?:-\d{4})?$/.test(zip) ? ", MO " + zip : "");
      results.push({title:clean(a.PROP_ADD), facts:[{kind:"address",value:address,field:"Assessed parcel street address"}], url:queryURL("LOCATOR = " + literal(locator)), evidence:evidence.join(" · ")});
    }
    return results;
  }
  globalThis.CountySearch = {searchParcel, searchOwner};
  if (typeof module !== "undefined" && module.exports) module.exports = globalThis.CountySearch;
})();
