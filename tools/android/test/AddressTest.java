package io.github.saidndev.compass;

public final class AddressTest {
    private static void same(String typed, String wanted) {
        String got = Address.clean(typed);
        if (!java.util.Objects.equals(got, wanted)) throw new AssertionError(typed + " gave " + got + ", not " + wanted);
    }

    public static void main(String[] args) {
        same(" Compass.Example.com/x?y#z ", "https://compass.example.com");
        same("https://compass.example.com:443", "https://compass.example.com");
        same("https://compass.example.com:8443/", "https://compass.example.com:8443");
        same("192.168.1.20:8765", "http://192.168.1.20:8765");
        same("http://10.0.0.5:8765", "http://10.0.0.5:8765");
        same("172.32.0.1", "https://172.32.0.1");
        for (String bad : new String[] { "", null, "compass", "two words", "http://compass.example.com", "http://172.32.0.1",
            "http://192.168.1.20.example.com", "https://me:pass@example.com", "ftp://example.com", "javascript:alert(1)",
            "http://10.evil.com" }) same(bad, null);
        String home = "https://compass.example.com";
        if (!Address.same(home, home + "/#/sleep") || Address.same(home, "https://compass.example.com.evil.com/")
            || Address.same(home, "http://compass.example.com/") || Address.same(home, "intent://x"))
            throw new AssertionError("links");
        System.out.println("Address: all right");
    }
}
