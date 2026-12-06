using System.Text.RegularExpressions;

namespace SourceTrace;

internal static class ProviderRoutes
{
    private static bool ExactDomainQuery(string query, string prefix, string suffix)
    {
        if (query.Length <= prefix.Length + suffix.Length || !query.StartsWith(prefix, StringComparison.Ordinal) ||
            !query.EndsWith(suffix, StringComparison.Ordinal))
            return false;
        string host = query[prefix.Length..^suffix.Length];
        return host.Length <= 253 && Regex.IsMatch(host, @"\A(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?\z");
    }

    internal static bool Allowed(Uri uri)
    {
        if (uri.Scheme != "https" || !uri.IsDefaultPort || uri.UserInfo.Length != 0 || uri.Fragment.Length != 0)
            return false;
        return uri.IdnHost switch {
            "archive.org" => uri.AbsolutePath == "/wayback/available" &&
                ExactDomainQuery(uri.Query, "?url=https%3A%2F%2F", "%2F"),
            "api.certspotter.com" => uri.AbsolutePath == "/v1/issuances" &&
                ExactDomainQuery(uri.Query, "?domain=", "&expand=dns_names"),
            "api.stackexchange.com" => uri.AbsolutePath == "/2.3/users",
            "itunes.apple.com" => uri.AbsolutePath == "/search",
            "api.gleif.org" => uri.AbsolutePath == "/api/v1/lei-records",
            "api.github.com" => uri.AbsolutePath == "/search/users",
            "api.gravatar.com" => uri.Query.Length == 0 && Regex.IsMatch(uri.AbsolutePath, @"\A/v3/profiles/[0-9a-f]{64}\z"),
            "www.wikidata.org" => uri.AbsolutePath == "/w/api.php",
            "api.crossref.org" => uri.AbsolutePath == "/works",
            "www.ebi.ac.uk" => uri.AbsolutePath == "/europepmc/webservices/rest/search",
            "geocoding.geo.census.gov" => uri.AbsolutePath == "/geocoder/locations/onelineaddress",
            "photon.komoot.io" => uri.AbsolutePath == "/api/",
            "services2.arcgis.com" => uri.AbsolutePath == "/w657bnjzrjguNyOy/arcgis/rest/services/Pardata_Juris/FeatureServer/1/query",
            "keys.openpgp.org" => uri.Query.Length == 0 &&
                Regex.IsMatch(Uri.UnescapeDataString(uri.AbsolutePath),
                    @"\A/vks/v1/by-email/[^/@\\\s\p{C}]+@[^/@\\\s\p{C}]+\z"),
            _ => false
        };
    }
}
