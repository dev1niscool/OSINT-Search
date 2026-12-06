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

    private Sources() {}
}
