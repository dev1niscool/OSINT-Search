package io.github.dev1niscool.sourcetrace;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.zip.GZIPInputStream;

final class ResponseBody {
    static String read(InputStream source, String encoding, int limit, long deadline) throws IOException {
        InputStream decoded = source;
        if (encoding != null && !encoding.equalsIgnoreCase("identity")) {
            if (!encoding.equalsIgnoreCase("gzip")) throw new IOException("Unsupported content encoding");
            decoded = new GZIPInputStream(source);
        }
        try (InputStream in = decoded) {
            ByteArrayOutputStream buffer = new ByteArrayOutputStream();
            byte[] block = new byte[16384];
            int n;
            while ((n = in.read(block)) != -1) {
                if (n > limit - buffer.size() || System.nanoTime() > deadline) throw new IOException("Response limit");
                buffer.write(block, 0, n);
            }
            return buffer.toString("UTF-8");
        }
    }

    private ResponseBody() {}
}
