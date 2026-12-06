package io.github.dev1niscool.sourcetrace;

public final class SourcesTest {
    private static void expect(boolean allowed, String url) {
        if (Sources.accepts(url, url.startsWith("https://keys.openpgp.org/") ? "application/pgp-keys" : "application/json") != allowed) throw new AssertionError(url);
    }

    public static void main(String[] args) throws Exception {
        for (String line : java.nio.file.Files.readAllLines(java.nio.file.Paths.get(args[0]))) {
            String[] test = line.split("\t");
            boolean allowed = Sources.accepts(test[1], test.length == 3 ? test[2] : "application/json");
            if (allowed != "allow".equals(test[0])) throw new AssertionError(test[1]);
        }
        java.io.ByteArrayOutputStream compressed = new java.io.ByteArrayOutputStream();
        try (java.util.zip.GZIPOutputStream gzip = new java.util.zip.GZIPOutputStream(compressed)) {
            gzip.write(new byte[1025]);
        }
        byte[] data = compressed.toByteArray();
        String decoded = ResponseBody.read(new java.io.ByteArrayInputStream(data), "gzip", 1025, Long.MAX_VALUE);
        if (decoded.length() != 1025) throw new AssertionError("gzip response was not decoded");
        try {
            ResponseBody.read(new java.io.ByteArrayInputStream(data), "gzip", 1024, Long.MAX_VALUE);
            throw new AssertionError("Allowed an oversized decompressed response");
        } catch (java.io.IOException expected) { /* size limit was enforced */ }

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
