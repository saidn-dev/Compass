package io.github.saidndev.compass;

import java.net.URI;

/** The address of your own Compass, as typed. */
final class Address {
    private Address() {}

    /** "compass.example.com/x" as "https://compass.example.com", or null when it can't be used. */
    static String clean(String typed) {
        String text = typed == null ? "" : typed.trim();
        if (text.isEmpty() || text.contains(" ")) return null;
        if (!text.contains("://")) {
            URI bare = parse("https://" + text);
            text = (bare != null && atHome(bare.getHost()) ? "http://" : "https://") + text;
        }
        URI uri = parse(text);
        if (uri == null || uri.getUserInfo() != null) return null;
        String scheme = uri.getScheme().toLowerCase(java.util.Locale.ROOT);
        String host = uri.getHost().toLowerCase(java.util.Locale.ROOT);
        // Without https, anyone on the way could read the password, so only the home network may do it.
        if (!scheme.equals("https") && !(scheme.equals("http") && atHome(host))) return null;
        if (!host.contains(".") && !host.equals("localhost")) return null;
        boolean usual = uri.getPort() == -1 || uri.getPort() == (scheme.equals("https") ? 443 : 80);
        return scheme + "://" + host + (usual ? "" : ":" + uri.getPort());
    }

    /** Whether a link stays inside this Compass. */
    static boolean same(String address, String link) {
        return address != null && link != null && address.equals(clean(link));
    }

    private static URI parse(String text) {
        try {
            URI uri = new URI(text);
            return uri.getHost() == null || uri.getScheme() == null ? null : uri;
        } catch (java.net.URISyntaxException e) {
            return null;
        }
    }

    private static boolean atHome(String host) {
        if (host == null) return false;
        String part = "(25[0-5]|2[0-4]\\d|1?\\d?\\d)";
        return host.equals("localhost")
            || host.matches("(127|10)(\\." + part + "){3}")
            || host.matches("192\\.168(\\." + part + "){2}")
            || host.matches("172\\.(1[6-9]|2\\d|3[01])(\\." + part + "){2}");
    }
}
