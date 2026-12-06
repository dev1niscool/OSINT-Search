package io.github.dev1niscool.sourcetrace;

public final class SourcesTest {
    private static void expect(boolean allowed, String url) {
        if (Sources.accepts(url) != allowed) throw new AssertionError(url);
    }

    public static void main(String[] args) {
        String parcelPath = "/w657bnjzrjguNyOy/arcgis/rest/services/Pardata_Juris/FeatureServer/1/query";
        expect(true, "https://services2.arcgis.com" + parcelPath + "?f=json");
        expect(true, "https://photon.komoot.io/api/?q=24+Main+Street");
        expect(true, "https://keys.openpgp.org/vks/v1/by-email/a%2Bb%40example.org");
        expect(false, "https://services2.arcgis.com" + parcelPath + "/other");
        expect(false, "https://services2.arcgis.com" + parcelPath.replace("/1/", "/2/"));
        expect(false, "https://photon.komoot.io/reverse/?lat=1");
        expect(false, "https://photon.komoot.io:444/api/?q=test");
        expect(false, "https://user@photon.komoot.io/api/");
        expect(false, "http://photon.komoot.io/api/");
        expect(false, "https://photon.komoot.io.example.org/api/");
        expect(false, "https://keys.openpgp.org/vks/v1/by-email/a%2Fb%40example.org");
    }
}
