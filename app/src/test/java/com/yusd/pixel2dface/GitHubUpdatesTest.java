package com.yusd.pixel2dface;

import static org.junit.Assert.*;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = 35)
public final class GitHubUpdatesTest {
    private static final String TAG = "v0.13.34";
    private static final String APK = "Pixel2DFaceUnlock-universal-0.13.34.apk";
    private static final String URL = GitHubUpdates.RELEASES_URL + "/download/" + TAG + "/" + APK;

    @Test public void fallbackComparesOfficialStableTags() throws Exception {
        String page = GitHubUpdates.RELEASES_URL + "/tag/" + TAG;
        assertTrue(GitHubUpdates.fromRedirect(page, "0.13.9-motion").newer);
        assertFalse(GitHubUpdates.fromRedirect(page, "0.13.34").newer);
        assertThrows(JSONException.class, () -> GitHubUpdates.fromRedirect(page + "-rc1", "0.13.33"));
        assertThrows(JSONException.class, () -> GitHubUpdates.fromRedirect("https://example.org/tag/" + TAG, "0.13.33"));
    }

    @Test public void recognizesReleaseNumbersAndPreviouslyInstalledMotionSuffix() throws Exception {
        for (String current : new String[]{"0.13.9", "0.13.33-motion", "0.13.23-validation"})
            assertTrue(GitHubUpdates.parse(release(), current).newer);
        for (String current : new String[]{"0.13.34", "0.13.34-validation", "0.13.35", "0.14.0"})
            assertFalse(GitHubUpdates.parse(release(), current).newer);
    }

    @Test public void choosesTheOfficialUniversalApkAndShowsReleaseNotes() throws Exception {
        JSONArray assets = new JSONArray()
                .put(asset(APK, "https://example.org/" + APK))
                .put(asset("app-ci.apk", GitHubUpdates.RELEASES_URL + "/download/" + TAG + "/app-ci.apk"))
                .put(asset(APK, URL));
        GitHubUpdates.Release result = GitHubUpdates.parse(release().put("assets", assets), "0.13.33-motion");
        assertEquals("0.13.34", result.version);
        assertEquals(URL, result.downloadUrl);
        assertEquals(77900000L, result.bytes);
        assertEquals("锁屏动画更新", result.notes);
    }

    @Test public void incompleteAndUnexpectedAssetsFallBackToTheOfficialReleasePage() throws Exception {
        JSONArray assets = new JSONArray()
                .put(asset(APK, URL + "?redirect=1"))
                .put(asset(APK, URL).put("state", "new"))
                .put(asset(APK, URL).put("size", 0));
        GitHubUpdates.Release result = GitHubUpdates.parse(release().put("assets", assets), "0.13.33");
        assertTrue(result.newer);
        assertNull(result.downloadUrl);
        assertEquals(GitHubUpdates.RELEASES_URL + "/tag/" + TAG, result.pageUrl);
    }

    @Test public void acceptsTheMotionNamingUsedByEarlierPublicReleases() throws Exception {
        String apk = "Pixel2DFaceUnlock-universal-0.13.23-motion.apk";
        String url = GitHubUpdates.RELEASES_URL + "/download/v0.13.23/" + apk;
        JSONObject response = release().put("tag_name", "v0.13.23")
                .put("assets", new JSONArray().put(asset(apk, url)));
        assertEquals(url, GitHubUpdates.parse(response, "0.13.14-motion").downloadUrl);
    }

    @Test public void rejectsIncompleteReleaseMetadataInsteadOfReportingUpToDate() throws Exception {
        assertThrows(JSONException.class, () -> GitHubUpdates.parse(new JSONObject(), "0.13.33"));
        assertThrows(JSONException.class, () -> GitHubUpdates.parse(release().put("draft", true), "0.13.33"));
        assertThrows(JSONException.class, () -> GitHubUpdates.parse(release().put("prerelease", true), "0.13.33"));
        assertThrows(JSONException.class, () -> GitHubUpdates.parse(release().put("tag_name", "v0.13.34-rc1"), "0.13.33"));
    }

    @Test public void checkParsesHttpOkAndMapsRateLimitAndHttpStatuses() throws Exception {
        String body = release().put("assets", new JSONArray().put(asset(APK, URL))).toString();
        try (TestServer server = new TestServer("HTTP/1.1 200 OK", "", body)) {
            GitHubUpdates.Release parsed = GitHubUpdates.check(server.url(), "0.13.33", null);
            assertEquals("0.13.34", parsed.version);
            assertTrue(parsed.newer);
            assertEquals(URL, parsed.downloadUrl);
        }

        for (String[] failure : new String[][]{
                {"HTTP/1.1 429 Too Many Requests", ""},
                {"HTTP/1.1 403 Forbidden", "X-RateLimit-Remaining: 0\r\n"},
                {"HTTP/1.1 403 Forbidden", "Retry-After: 60\r\n"}
        }) {
            try (TestServer server = new TestServer(failure[0], failure[1], "{}")) {
                assertThrows(GitHubUpdates.RateLimitedException.class,
                        () -> GitHubUpdates.check(server.url(), "0.13.34", null));
            }
        }

        for (int status : new int[]{301, 404, 502}) {
            String header = status == 301 ? "Location: https://example.org/\r\n" : "";
            try (TestServer server = new TestServer("HTTP/1.1 " + status + " Error", header, "{}")) {
                GitHubUpdates.HttpStatusException error = assertThrows(
                        GitHubUpdates.HttpStatusException.class,
                        () -> GitHubUpdates.check(server.url(), "0.13.34", null));
                assertEquals(status, error.status);
            }
        }
    }

    @Test public void cancelledBetweenApiAndFallbackNeverReconnects() throws Exception {
        GitHubUpdates.RequestHandle handle = new GitHubUpdates.RequestHandle();
        handle.markCancelled();
        handle.disconnect();
        java.net.HttpURLConnection connection =
                (java.net.HttpURLConnection) new java.net.URL("http://127.0.0.1/").openConnection();
        try {
            assertThrows(java.io.InterruptedIOException.class, () -> handle.attach(connection));
        } finally {
            handle.detach(connection);
            connection.disconnect();
        }
    }

    @Test public void checkAbortsPromptlyWhenRequestHandleIsDisconnected() throws Exception {
        CountDownLatch accepted = new CountDownLatch(1);
        CountDownLatch releaseServer = new CountDownLatch(1);
        ExecutorService executor = Executors.newSingleThreadExecutor();
        try (ServerSocket socket = new ServerSocket(0, 1, InetAddress.getByName("127.0.0.1"))) {
            Thread server = new Thread(() -> {
                try (Socket client = socket.accept();
                     BufferedReader in = new BufferedReader(
                             new InputStreamReader(client.getInputStream(), StandardCharsets.US_ASCII))) {
                    for (String line; (line = in.readLine()) != null && !line.isEmpty(); ) {
                        // Wait until the client is blocked reading the response headers.
                    }
                    accepted.countDown();
                    releaseServer.await(5, TimeUnit.SECONDS);
                } catch (Exception ignored) {
                }
            });
            server.start();
            GitHubUpdates.RequestHandle handle = new GitHubUpdates.RequestHandle();
            String url = "http://127.0.0.1:" + socket.getLocalPort() + "/latest";
            Future<?> check = executor.submit(() -> {
                assertThrows(IOException.class, () -> GitHubUpdates.check(url, "0.13.34", handle));
                return null;
            });
            assertTrue(accepted.await(2, TimeUnit.SECONDS));
            handle.markCancelled();
            handle.disconnect();
            check.get(2, TimeUnit.SECONDS);
            releaseServer.countDown();
            server.join(2000);
        } finally {
            releaseServer.countDown();
            executor.shutdownNow();
        }
    }

    private static final class TestServer implements AutoCloseable {
        private final ServerSocket socket;
        private final Thread thread;

        TestServer(String statusLine, String extraHeaders, String body) throws IOException {
            this.socket = new ServerSocket(0, 1, InetAddress.getByName("127.0.0.1"));
            this.thread = new Thread(() -> {
                try (Socket client = socket.accept();
                     BufferedReader in = new BufferedReader(
                             new InputStreamReader(client.getInputStream(), StandardCharsets.US_ASCII));
                     OutputStream out = client.getOutputStream()) {
                    for (String line; (line = in.readLine()) != null && !line.isEmpty(); ) {
                        // Drain the HTTP request headers before responding to avoid TCP RST on close.
                    }
                    byte[] payload = body.getBytes(StandardCharsets.UTF_8);
                    String response = statusLine + "\r\n"
                            + "Content-Type: application/json\r\n"
                            + "Content-Length: " + payload.length + "\r\n"
                            + "Connection: close\r\n"
                            + extraHeaders + "\r\n";
                    out.write(response.getBytes(StandardCharsets.US_ASCII));
                    out.write(payload);
                    out.flush();
                } catch (IOException ignored) {
                }
            });
            this.thread.start();
        }

        String url() {
            return "http://127.0.0.1:" + socket.getLocalPort() + "/latest";
        }

        @Override public void close() throws Exception {
            socket.close();
            thread.join(2000);
        }
    }

    private static JSONObject release() throws JSONException {
        return new JSONObject().put("tag_name", TAG).put("draft", false)
                .put("prerelease", false).put("body", "锁屏动画更新");
    }

    private static JSONObject asset(String name, String url) throws JSONException {
        return new JSONObject().put("name", name).put("browser_download_url", url)
                .put("state", "uploaded").put("size", 77900000L);
    }
}
