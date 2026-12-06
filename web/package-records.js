/* Read only registry metadata. Citations are constructed from the requested
   identifiers. Download links and contact fields supplied by packages are unused. */
(() => {
  "use strict";
  const plainName = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
  const scopedName = /^@[a-z0-9][a-z0-9._-]*\/[a-z0-9][a-z0-9._-]*$/;
  const pypiName = name => name.toLowerCase().replace(/[-_.]+/g,"-");

  function normalize(value) {
    if (typeof value === "string" && !/[\p{Cc}\p{Cf}]/u.test(value)) {
      const name = value.trim();
      if (name.length <= 214 && (plainName.test(name) || scopedName.test(name))) return name;
    }
    throw new Error("Enter one package name, such as requests or @babel/core, without a version or URL.");
  }

  function version(value) {
    if (typeof value !== "string" || !/^[A-Za-z0-9][A-Za-z0-9._!+-]{0,99}$/.test(value))
      throw new Error("The registry returned an unexpected version.");
    return value;
  }

  async function npmPackage(value, {json}) {
    const name = normalize(value);
    if (name !== name.toLowerCase()) throw new Error("Enter a lowercase npm package name.");
    const data = await json("https://registry.npmjs.org/" + name.replace("/","%2F") + "/latest", true);
    if (data === null) return [];
    if (typeof data?.name !== "string") throw new Error("npm returned an unexpected record.");
    if (data.name !== name) return [];
    return [{title: name + " · npm", url: "https://www.npmjs.com/package/" + name,
      evidence: "The npm registry’s latest tag points to version " + version(data.version) + " of " + name + "."}];
  }

  async function pypiPackage(value, {json}) {
    const name = pypiName(normalize(value));
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name)) throw new Error("Enter an unscoped PyPI distribution name.");
    const data = await json("https://pypi.org/pypi/" + name + "/json", true);
    if (data === null) return [];
    if (typeof data?.info?.name !== "string") throw new Error("PyPI returned an unexpected record.");
    if (!plainName.test(data.info.name) || pypiName(data.info.name) !== name) return [];
    return [{title: name + " · PyPI", url: "https://pypi.org/project/" + name + "/",
      evidence: "PyPI reports version " + version(data.info.version) + " for the distribution " + name + "."}];
  }

  async function rubyPackage(value, {json}) {
    const name = normalize(value);
    if (!plainName.test(name) || name.length > 100) throw new Error("Enter an unscoped RubyGems package name of up to 100 characters.");
    const data = await json("https://rubygems.org/api/v1/gems/" + name + ".json", true);
    if (data === null) return [];
    if (typeof data?.name !== "string") throw new Error("RubyGems returned an unexpected record.");
    if (data.name !== name || data.yanked === true) return [];
    return [{title: name + " · RubyGems", url: "https://rubygems.org/gems/" + name,
      evidence: "RubyGems lists version " + version(data.version) + " for the gem " + name + "."}];
  }

  async function rubyProfile(handle, {json}) {
    if (typeof handle !== "string" || !/^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$/.test(handle) || /^\d+$/.test(handle))
      throw new Error("Enter a RubyGems handle with a letter, using letters, digits, underscores or hyphens.");
    const data = await json("https://rubygems.org/api/v1/profiles/" + handle + ".json", true);
    if (data === null) return [];
    if (typeof data?.handle !== "string" || !Number.isSafeInteger(data.id) || data.id < 1)
      throw new Error("RubyGems returned an unexpected public profile.");
    if (data.handle !== handle) return [];
    return [{title: "@" + handle + " · RubyGems", url: "https://rubygems.org/profiles/" + handle,
      evidence: "RubyGems publishes a profile for the exact handle @" + handle + " with registry account ID " + data.id + "."}];
  }

  const records = {
    npm_package:{label:"npm package registry",host:"registry.npmjs.org",kinds:["package"],lookup:npmPackage},
    pypi_package:{label:"Python Package Index",host:"pypi.org",kinds:["package"],lookup:pypiPackage},
    rubygems_package:{label:"RubyGems packages",host:"rubygems.org",kinds:["package"],lookup:rubyPackage},
    rubygems_profile:{label:"RubyGems public profile",host:"rubygems.org",kinds:["username"],lookup:rubyProfile}
  };
  globalThis.PackageRecords = records;
  globalThis.PackageIdentifiers = {normalize};
  if (typeof module !== "undefined" && module.exports) module.exports = {records,normalize};
})();
