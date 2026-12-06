package io.github.dev1niscool.sourcetrace;

import java.net.URI;

final class Sources {
    static boolean accepts(String value) {
        if (value == null || value.length() > 8192 || value.indexOf('\\') >= 0) return false;
        try {
            URI url = new URI(value);
            if (!"https".equals(url.getScheme()) || url.getRawUserInfo() != null ||
                    url.getPort() != -1 || url.getRawFragment() != null) return false;
            String path = url.getRawPath();
            switch (url.getRawAuthority()) {
                case "services2.arcgis.com":
                    return "/w657bnjzrjguNyOy/arcgis/rest/services/Pardata_Juris/FeatureServer/1/query".equals(path);
                case "archive.org":
                    return "/wayback/available".equals(path) && exactDomainQuery(url.getRawQuery(), "url=https%3A%2F%2F", "%2F");
                case "api.certspotter.com":
                    return "/v1/issuances".equals(path) && exactDomainQuery(url.getRawQuery(), "domain=", "&expand=dns_names");
                case "api.stackexchange.com":
                    return "/2.3/users".equals(path);
                case "itunes.apple.com":
                    return "/search".equals(path);
                case "api.gleif.org":
                    return "/api/v1/lei-records".equals(path);
                case "api.github.com":
                    return "/search/users".equals(path);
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

    private static boolean exactDomainQuery(String query, String prefix, String suffix) {
        if (query == null || query.length() <= prefix.length() + suffix.length() ||
                !query.startsWith(prefix) || !query.endsWith(suffix)) return false;
        String host = query.substring(prefix.length(), query.length() - suffix.length());
        return host.length() <= 253 && host.matches("(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?");
    }

    private Sources() {}
}
