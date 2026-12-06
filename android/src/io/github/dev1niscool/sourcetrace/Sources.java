package io.github.dev1niscool.sourcetrace;

import java.net.URI;

final class Sources {
    static boolean accepts(String value, String accept) {
        if (value == null || value.length() > 8192 || value.indexOf('\\') >= 0) return false;
        try {
            URI url = new URI(value);
            if (!"https".equals(url.getScheme()) || url.getRawUserInfo() != null ||
                    url.getPort() != -1 || url.getRawFragment() != null) return false;
            String path = url.getRawPath();
            if ("text/plain".equals(accept)) {
                switch (value) {
                    case "https://cinsscore.com/list/ci-badguys.txt":
                    case "https://www.spamhaus.org/drop/drop_v4.json":
                    case "https://www.spamhaus.org/drop/drop_v6.json":
                    case "https://lists.blocklist.de/lists/all.txt":
                    case "https://blocklist.greensnow.co/greensnow.txt":
                    case "https://rules.emergingthreats.net/blockrules/compromised-ips.txt":
                    case "https://check.torproject.org/torbulkexitlist":
                        return true;
                    default: return false;
                }
            }
            String host = url.getRawAuthority();
            String rdap = rdapPrefix(host);
            if (rdap != null) {
                return "application/rdap+json".equals(accept) && url.getRawQuery() == null &&
                        path.startsWith(rdap) && validRegistryRecord(path.substring(rdap.length()));
            }
            if (!("keys.openpgp.org".equals(host) ? "application/pgp-keys" : "application/json").equals(accept)) return false;
            String target = path + (url.getRawQuery() == null ? "" : "?" + url.getRawQuery());
            switch (host) {
                case "codeberg.org":
                    return target.matches("/api/v1/users/(?![sS][eE][aA][rR][cC][hH]$)(?![A-Za-z0-9_.-]*\\.\\.)[A-Za-z0-9](?:[A-Za-z0-9_.-]{0,37}[A-Za-z0-9_])?");
                case "mastodon.social":
                    return target.matches("/api/v1/accounts/lookup\\?acct=[A-Za-z0-9][A-Za-z0-9_]{0,29}");
                case "hacker-news.firebaseio.com":
                    return target.matches("/v0/user/[A-Za-z0-9][A-Za-z0-9_-]{0,14}\\.json");
                case "dev.to":
                    return target.matches("/api/users/by_username\\?url=[A-Za-z0-9][A-Za-z0-9_]{0,29}");
                case "api.datacite.org":
                    return target.matches("/dois/10\\.[0-9]{4,9}/(?![a-z0-9._-]*\\.\\.)[a-z0-9][a-z0-9._-]{0,120}");
                case "registry.npmjs.org":
                    return target.matches("/(?:[a-z0-9][a-z0-9._-]{0,213}|(?=.{1,216}/latest$)@[a-z0-9][a-z0-9._-]*%2F[a-z0-9][a-z0-9._-]*)/latest");
                case "pypi.org":
                    return target.matches("/pypi/(?=[a-z0-9-]{1,214}/json$)[a-z0-9]+(?:-[a-z0-9]+)*/json");
                case "rubygems.org":
                    return target.matches("/api/v1/(?:gems/[A-Za-z0-9][A-Za-z0-9._-]{0,99}|profiles/(?![0-9]{1,40}[.])[A-Za-z0-9][A-Za-z0-9_-]{0,39})\\.json");
                case "keybase.io":
                    return target.matches("/_/api/1\\.0/user/lookup\\.json\\?username=(?![a-z0-9_]*__)[a-z0-9][a-z0-9_]{0,14}[a-z0-9]&fields=basics%2Cpublic_keys");
                case "gitlab.com":
                    return target.matches("/api/v4/groups/[a-z0-9](?:[a-z0-9_-]{0,61}[a-z0-9])?/projects\\?visibility=public&with_shared=false&include_subgroups=false&simple=true&per_page=5&page=1");
                case "hashlookup.circl.lu":
                    return target.matches("/lookup/sha256/[a-f0-9]{64}");
                case "data.delaware.gov":
                    return "/resource/dir6-wx8v.json".equals(path) &&
                            validTitle(url.getRawQuery(), "company_name=", "&%24select=company_name%2Cdate_of_notice%2Cdate_of_breach%2Csample_of_notice&%24order=date_of_notice+DESC&%24limit=10", "company");
                case "data.wa.gov":
                    return "/resource/sb4j-ca4h.json".equals(path) &&
                            validTitle(url.getRawQuery(), "%24select=id%2Cname%2Cdatesubmitted%2Cwashingtoniansaffected&%24where=upper%28trim%28name%29%29+%3D+%27", "%27&%24order=datesubmitted+DESC&%24limit=8", "notice");
                case "haveibeenpwned.com":
                    return "/api/v3/breaches".equals(path) && exactDomainQuery(url.getRawQuery(), "domain=", "");
                case "openlibrary.org":
                    return "/search/authors.json".equals(path) && validTitle(url.getRawQuery(), "q=", "&limit=5", "author");
                case "en.wikipedia.org":
                    return "/w/api.php".equals(path) && validTitle(url.getRawQuery(), "action=query&format=json&formatversion=2&prop=pageprops&ppprop=disambiguation&redirects=1&titles=", "", "title");
                case "services2.arcgis.com":
                    return "/w657bnjzrjguNyOy/arcgis/rest/services/Pardata_Juris/FeatureServer/1/query".equals(path);
                case "crt.sh":
                    return "/".equals(path) && exactDomainQuery(url.getRawQuery(), "q=", "&match=%3D&output=json&exclude=expired");
                case "index.commoncrawl.org":
                    return "/CC-MAIN-2026-47-index".equals(path) && exactDomainQuery(url.getRawQuery(), "url=", "%2F&matchType=exact&output=json&fl=url%2Ctimestamp%2Cstatus&limit=1");
                case "archive.org":
                    return target.matches("/metadata/(?![A-Za-z0-9_.-]*\\.\\.)[A-Za-z0-9][A-Za-z0-9_.-]{0,99}/metadata") ||
                            "/wayback/available".equals(path) && exactDomainQuery(url.getRawQuery(), "url=https%3A%2F%2F", "%2F");
                case "api.certspotter.com":
                    return "/v1/issuances".equals(path) && exactDomainQuery(url.getRawQuery(), "domain=", "&expand=dns_names");
                case "api.stackexchange.com":
                    return "/2.3/users".equals(path);
                case "itunes.apple.com":
                    return "/search".equals(path);
                case "api.gleif.org":
                    return "/api/v1/lei-records".equals(path) || target.matches("/api/v1/lei-records/[A-Z0-9]{18}[0-9]{2}");
                case "api.github.com":
                    return "/search/users".equals(path) ||
                            target.matches("/users/(?![A-Za-z0-9-]*--)[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?");
                case "api.gravatar.com":
                    return url.getRawQuery() == null && path.matches("/v3/profiles/[0-9a-f]{64}");
                case "photon.komoot.io":
                    return "/api/".equals(path);
                case "www.wikidata.org":
                    return "/w/api.php".equals(path);
                case "api.crossref.org":
                    return "/works".equals(path);
                case "www.ebi.ac.uk":
                    return "/europepmc/webservices/rest/search".equals(path);
                case "geocoding.geo.census.gov":
                    return "/geocoder/locations/onelineaddress".equals(path);
                case "keys.openpgp.org":
                    String prefix = "/vks/v1/by-email/";
                    if (!path.startsWith(prefix) || url.getRawQuery() != null) return false;
                    String email = url.getPath().substring(prefix.length());
                    return email.length() <= 254 && email.matches("[^@/\\\\\\s\\p{Cntrl}]+@[^@/\\\\\\s\\p{Cntrl}]+");
                default:
                    return false;
            }
        } catch (Exception malformed) {
            return false;
        }
    }

    private static String rdapPrefix(String host) {
        switch (host) {
            case "rdap.arin.net": return "/registry/";
            case "rdap.db.ripe.net": return "/";
            case "rdap.apnic.net": return "/";
            case "rdap.lacnic.net": return "/rdap/";
            case "rdap.afrinic.net": return "/rdap/";
            default: return null;
        }
    }

    private static boolean validRegistryRecord(String record) {
        if (record.matches("autnum/[1-9][0-9]{0,9}")) {
            long asn = Long.parseLong(record.substring(7));
            return asn != 23456 && (asn < 64496 || asn > 65551) && asn < 4200000000L;
        }
        if (!record.startsWith("ip/")) return false;
        String address = record.substring(3);
        if (address.indexOf(':') >= 0) {
            if (!address.matches("[23][a-f0-9]{3}[a-f0-9:]{2,35}") ||
                    address.startsWith("2001:db8:") || address.startsWith("3fff:") ||
                    address.startsWith("2002:")) return false;
            String[] halves = address.split("::", -1);
            if (halves.length > 2) return false;
            int count = 0;
            for (String half : halves) {
                if (half.isEmpty()) continue;
                for (String group : half.split(":", -1)) {
                    if (!group.matches("[a-f0-9]{1,4}")) return false;
                    count++;
                }
            }
            return halves.length == 2 ? count < 8 : count == 8;
        }
        String[] parts = address.split("\\.", -1);
        if (parts.length != 4) return false;
        int[] octets = new int[4];
        for (int i = 0; i < 4; i++) {
            if (!parts[i].matches("0|[1-9][0-9]{0,2}")) return false;
            octets[i] = Integer.parseInt(parts[i]);
            if (octets[i] > 255) return false;
        }
        int a = octets[0], b = octets[1], c = octets[2];
        return a > 0 && a < 224 && a != 10 && a != 127 &&
                !(a == 100 && b >= 64 && b <= 127) && !(a == 169 && b == 254) &&
                !(a == 172 && b >= 16 && b <= 31) && !(a == 192 && b == 168) &&
                !(a == 192 && b == 0 && (c == 0 || c == 2)) &&
                !(a == 198 && (b == 18 || b == 19 || b == 51 && c == 100)) &&
                !(a == 203 && b == 0 && c == 113);
    }

    private static boolean validTitle(String query, String prefix, String suffix, String kind)
            throws java.io.UnsupportedEncodingException {
        if (query == null || !query.startsWith(prefix) || !query.endsWith(suffix) ||
                query.length() <= prefix.length() + suffix.length()) return false;
        String encoded = query.substring(prefix.length(), query.length() - suffix.length());
        if (encoded.contains("&")) return false;
        String value = java.net.URLDecoder.decode(encoded, "UTF-8");
        if (value.trim().isEmpty() || value.length() > ("notice".equals(kind) ? 200 : "title".equals(kind) ? 180 : 160)) return false;
        if ("notice".equals(kind)) {
            return value.equals(value.toUpperCase(java.util.Locale.ROOT)) && value.matches("(?:''|[\\p{L}\\p{N}\\p{M} .,’&()/#“”!\\x22+-])+");
        }
        if ("company".equals(kind)) return !java.util.regex.Pattern.compile("[\\p{Cc}\\p{Cf}]").matcher(value).find();
        return "author".equals(kind) ? value.matches("[\\p{L}\\p{M}\\p{N} .,'\u2019&()-]+") : !java.util.regex.Pattern.compile("[\\p{Cc}\\p{Cf}|#<>\\[\\]{}]").matcher(value).find();
    }

    private static boolean exactDomainQuery(String query, String prefix, String suffix) {
        if (query == null || query.length() <= prefix.length() + suffix.length() ||
                !query.startsWith(prefix) || !query.endsWith(suffix)) return false;
        String host = query.substring(prefix.length(), query.length() - suffix.length());
        return host.length() <= 253 && host.matches("(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?");
    }

    private Sources() {}
}
