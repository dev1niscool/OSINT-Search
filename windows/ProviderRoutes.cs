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

    private static bool ValidRegistryRecord(string record)
    {
        if (Regex.IsMatch(record, @"\Aautnum/[1-9][0-9]{0,9}\z"))
            return uint.TryParse(record[7..], out uint asn) && asn != 23456 &&
                (asn < 64496 || asn > 65551) && asn < 4200000000;
        if (!record.StartsWith("ip/", StringComparison.Ordinal)) return false;
        var value = record[3..];
        if (!Regex.IsMatch(value, @"\A[a-f0-9.:]{3,39}\z") ||
            !System.Net.IPAddress.TryParse(value, out var address) || address.ToString() != value) return false;
        if (value.Contains(':'))
            return (value.StartsWith('2') || value.StartsWith('3')) && !value.StartsWith("2001:db8:") &&
                !value.StartsWith("3fff:") && !value.StartsWith("2002:");
        var bytes = address.GetAddressBytes();
        int a = bytes[0], b = bytes[1], c = bytes[2];
        return a > 0 && a < 224 && a != 10 && a != 127 &&
            !(a == 100 && b >= 64 && b <= 127) && !(a == 169 && b == 254) &&
            !(a == 172 && b >= 16 && b <= 31) && !(a == 192 && b == 168) &&
            !(a == 192 && b == 0 && (c == 0 || c == 2)) &&
            !(a == 198 && (b == 18 || b == 19 || b == 51 && c == 100)) &&
            !(a == 203 && b == 0 && c == 113);
    }

    private static bool ValidTitle(string query, string prefix, string suffix, string kind)
    {
        if (query.Length <= prefix.Length + suffix.Length || !query.StartsWith(prefix, StringComparison.Ordinal) ||
            !query.EndsWith(suffix, StringComparison.Ordinal)) return false;
        string encoded = query.Substring(prefix.Length, query.Length - prefix.Length - suffix.Length);
        if (encoded.Contains('&')) return false;
        string text = Uri.UnescapeDataString(encoded.Replace('+', ' '));
        if (string.IsNullOrWhiteSpace(text) || text.Length > (kind == "notice" ? 200 : kind == "title" ? 180 : 160)) return false;
        if (kind == "notice")
            return text == text.ToUpperInvariant() && Regex.IsMatch(text, @"\A(?:''|[\p{L}\p{N}\p{M} .,’&()/#“”!\x22+-])+\z");
        if (kind == "company") return !Regex.IsMatch(text, @"[\p{Cc}\p{Cf}]");
        return kind == "author" ? Regex.IsMatch(text, @"\A[\p{L}\p{M}\p{N} .,'’&()-]+\z") : !Regex.IsMatch(text, @"[\p{Cc}\p{Cf}|#<>\[\]{}]");
    }

    private static bool MatchesIdentifier(Uri uri, string pattern) =>
        uri.OriginalString == "https://" + uri.IdnHost + uri.PathAndQuery && Regex.IsMatch(uri.PathAndQuery, pattern);

    internal static bool Allowed(Uri uri, string accept)
    {
        if (uri.Scheme != "https" || !uri.IsDefaultPort || uri.UserInfo.Length != 0 || uri.Fragment.Length != 0)
            return false;
        if (accept == "text/plain")
            return uri.OriginalString is
                "https://cinsscore.com/list/ci-badguys.txt" or
                "https://www.spamhaus.org/drop/drop_v4.json" or
                "https://www.spamhaus.org/drop/drop_v6.json" or
                "https://lists.blocklist.de/lists/all.txt" or
                "https://blocklist.greensnow.co/greensnow.txt" or
                "https://rules.emergingthreats.net/blockrules/compromised-ips.txt" or
                "https://check.torproject.org/torbulkexitlist";
        string prefix = uri.IdnHost switch {
            "rdap.arin.net" => "/registry/",
            "rdap.db.ripe.net" => "/",
            "rdap.apnic.net" => "/",
            "rdap.lacnic.net" => "/rdap/",
            "rdap.afrinic.net" => "/rdap/",
            _ => ""
        };
        if (prefix.Length > 0)
            return accept == "application/rdap+json" && uri.Query.Length == 0 &&
                uri.AbsolutePath.StartsWith(prefix, StringComparison.Ordinal) && ValidRegistryRecord(uri.AbsolutePath[prefix.Length..]);
        if (accept != (uri.IdnHost == "keys.openpgp.org" ? "application/pgp-keys" : "application/json"))
            return false;
        return uri.IdnHost switch {
            "codeberg.org" => MatchesIdentifier(uri, @"\A/api/v1/users/(?![sS][eE][aA][rR][cC][hH]$)(?![A-Za-z0-9_.-]*\.\.)[A-Za-z0-9](?:[A-Za-z0-9_.-]{0,37}[A-Za-z0-9_])?\z"),
            "mastodon.social" => MatchesIdentifier(uri, @"\A/api/v1/accounts/lookup\?acct=[A-Za-z0-9][A-Za-z0-9_]{0,29}\z"),
            "hacker-news.firebaseio.com" => MatchesIdentifier(uri, @"\A/v0/user/[A-Za-z0-9][A-Za-z0-9_-]{0,14}\.json\z"),
            "dev.to" => MatchesIdentifier(uri, @"\A/api/users/by_username\?url=[A-Za-z0-9][A-Za-z0-9_]{0,29}\z"),
            "api.datacite.org" => MatchesIdentifier(uri, @"\A/dois/10\.[0-9]{4,9}/(?![a-z0-9._-]*\.\.)[a-z0-9][a-z0-9._-]{0,120}\z"),
            "registry.npmjs.org" => MatchesIdentifier(uri, @"\A/(?:[a-z0-9][a-z0-9._-]{0,213}|(?=.{1,216}/latest$)@[a-z0-9][a-z0-9._-]*%2F[a-z0-9][a-z0-9._-]*)/latest\z"),
            "pypi.org" => MatchesIdentifier(uri, @"\A/pypi/(?=[a-z0-9-]{1,214}/json$)[a-z0-9]+(?:-[a-z0-9]+)*/json\z"),
            "rubygems.org" => MatchesIdentifier(uri, @"\A/api/v1/(?:gems/[A-Za-z0-9][A-Za-z0-9._-]{0,99}|profiles/(?![0-9]{1,40}[.])[A-Za-z0-9][A-Za-z0-9_-]{0,39})\.json\z"),
            "keybase.io" => Regex.IsMatch(uri.PathAndQuery, @"\A/_/api/1\.0/user/lookup\.json\?username=(?![a-z0-9_]*__)[a-z0-9][a-z0-9_]{0,14}[a-z0-9]&fields=basics%2Cpublic_keys\z"),
            "gitlab.com" => Regex.IsMatch(uri.PathAndQuery, @"\A/api/v4/groups/[a-z0-9](?:[a-z0-9_-]{0,61}[a-z0-9])?/projects\?visibility=public&with_shared=false&include_subgroups=false&simple=true&per_page=5&page=1\z"),
            "hashlookup.circl.lu" => Regex.IsMatch(uri.PathAndQuery, @"\A/lookup/sha256/[a-f0-9]{64}\z"),
            "openlibrary.org" => uri.AbsolutePath == "/search/authors.json" && ValidTitle(uri.Query, "?q=", "&limit=5", "author"),
            "en.wikipedia.org" => uri.AbsolutePath == "/w/api.php" && ValidTitle(uri.Query, "?action=query&format=json&formatversion=2&prop=pageprops&ppprop=disambiguation&redirects=1&titles=", "", "title"),
            "data.delaware.gov" => uri.AbsolutePath == "/resource/dir6-wx8v.json" &&
                ValidTitle(uri.Query, "?company_name=", "&%24select=company_name%2Cdate_of_notice%2Cdate_of_breach%2Csample_of_notice&%24order=date_of_notice+DESC&%24limit=10", "company"),
            "data.wa.gov" => uri.AbsolutePath == "/resource/sb4j-ca4h.json" &&
                ValidTitle(uri.Query, "?%24select=id%2Cname%2Cdatesubmitted%2Cwashingtoniansaffected&%24where=upper%28trim%28name%29%29+%3D+%27", "%27&%24order=datesubmitted+DESC&%24limit=8", "notice"),
            "haveibeenpwned.com" => uri.AbsolutePath == "/api/v3/breaches" &&
                ExactDomainQuery(uri.Query, "?domain=", ""),
            "crt.sh" => uri.AbsolutePath == "/" &&
                ExactDomainQuery(uri.Query, "?q=", "&match=%3D&output=json&exclude=expired"),
            "index.commoncrawl.org" => uri.AbsolutePath == "/CC-MAIN-2026-47-index" &&
                ExactDomainQuery(uri.Query, "?url=", "%2F&matchType=exact&output=json&fl=url%2Ctimestamp%2Cstatus&limit=1"),
            "archive.org" => MatchesIdentifier(uri, @"\A/metadata/(?![A-Za-z0-9_.-]*\.\.)[A-Za-z0-9][A-Za-z0-9_.-]{0,99}/metadata\z") ||
                uri.AbsolutePath == "/wayback/available" &&
                ExactDomainQuery(uri.Query, "?url=https%3A%2F%2F", "%2F"),
            "api.certspotter.com" => uri.AbsolutePath == "/v1/issuances" &&
                ExactDomainQuery(uri.Query, "?domain=", "&expand=dns_names"),
            "api.stackexchange.com" => uri.AbsolutePath == "/2.3/users",
            "itunes.apple.com" => uri.AbsolutePath == "/search",
            "api.gleif.org" => uri.AbsolutePath == "/api/v1/lei-records" || Regex.IsMatch(uri.PathAndQuery, @"\A/api/v1/lei-records/[A-Z0-9]{18}[0-9]{2}\z"),
            "api.github.com" => uri.AbsolutePath == "/search/users" ||
                MatchesIdentifier(uri, @"\A/users/(?![A-Za-z0-9-]*--)[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?\z"),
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
