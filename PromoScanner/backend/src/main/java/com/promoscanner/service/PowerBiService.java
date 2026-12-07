package com.promoscanner.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Duration;
import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;

/**
 * Integração com a Power BI REST API (Service Principal / Client Credentials)
 * para disparar e consultar refreshes do dataset após publicação de um novo relatório.
 */
@Service
public class PowerBiService {

    private static final String POWERBI_API_BASE = "https://api.powerbi.com/v1.0/myorg";
    private static final String POWERBI_SCOPE = "https://analysis.windows.net/powerbi/api/.default";

    private final boolean enabled;
    private final String tenantId;
    private final String clientId;
    private final String clientSecret;
    private final String workspaceId;
    private final String datasetId;
    private final int maxRefreshesPerDay;
    private final HttpClient httpClient;
    private final Clock clock;
    private final ObjectMapper objectMapper = new ObjectMapper();

    private final AtomicReference<LocalDate> counterDate = new AtomicReference<>();
    private final AtomicInteger dailyRefreshCount = new AtomicInteger(0);

    @Autowired
    public PowerBiService(
            @Value("${app.powerbi.enabled:false}") boolean enabled,
            @Value("${app.powerbi.tenant-id:}") String tenantId,
            @Value("${app.powerbi.client-id:}") String clientId,
            @Value("${app.powerbi.client-secret:}") String clientSecret,
            @Value("${app.powerbi.workspace-id:}") String workspaceId,
            @Value("${app.powerbi.dataset-id:}") String datasetId,
            @Value("${app.powerbi.max-refreshes-per-day:8}") int maxRefreshesPerDay) {
        this(enabled, tenantId, clientId, clientSecret, workspaceId, datasetId, maxRefreshesPerDay,
                HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build(),
                Clock.systemUTC());
    }

    PowerBiService(
            boolean enabled,
            String tenantId,
            String clientId,
            String clientSecret,
            String workspaceId,
            String datasetId,
            int maxRefreshesPerDay,
            HttpClient httpClient,
            Clock clock) {
        this.enabled = enabled;
        this.tenantId = tenantId == null ? "" : tenantId.trim();
        this.clientId = clientId == null ? "" : clientId.trim();
        this.clientSecret = clientSecret == null ? "" : clientSecret.trim();
        this.workspaceId = workspaceId == null ? "" : workspaceId.trim();
        this.datasetId = datasetId == null ? "" : datasetId.trim();
        this.maxRefreshesPerDay = Math.max(1, maxRefreshesPerDay);
        this.httpClient = httpClient;
        this.clock = clock;
    }

    public boolean isConfigured() {
        return enabled
                && !tenantId.isBlank()
                && !clientId.isBlank()
                && !clientSecret.isBlank()
                && !workspaceId.isBlank()
                && !datasetId.isBlank();
    }

    public Map<String, Object> triggerRefresh() {
        Map<String, Object> result = new LinkedHashMap<>();
        if (!isConfigured()) {
            result.put("status", "SKIPPED_NOT_CONFIGURED");
            result.put("message", "Power BI refresh desativado ou credenciais por configurar");
            return result;
        }

        int currentCount = incrementAndCheckDailyLimit();
        if (currentCount > maxRefreshesPerDay) {
            result.put("status", "DAILY_LIMIT_REACHED");
            result.put("message", "Limite diário de refreshes Power BI atingido (" + maxRefreshesPerDay + "/dia)");
            result.put("refreshesToday", maxRefreshesPerDay);
            return result;
        }

        try {
            String token = acquireAccessToken();
            String url = String.format("%s/groups/%s/datasets/%s/refreshes", POWERBI_API_BASE, workspaceId, datasetId);
            HttpRequest request = HttpRequest.newBuilder()
                    .uri(URI.create(url))
                    .timeout(Duration.ofSeconds(15))
                    .header("Authorization", "Bearer " + token)
                    .header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString("{\"notifyOption\":\"NoNotification\"}"))
                    .build();

            HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());
            if (response.statusCode() == 202 || response.statusCode() == 200) {
                result.put("status", "TRIGGERED");
                result.put("httpStatus", response.statusCode());
                result.put("refreshesToday", currentCount);
                return result;
            }

            result.put("status", "ERROR");
            result.put("httpStatus", response.statusCode());
            result.put("message", "Falha ao disparar refresh Power BI");
            return result;
        } catch (Exception e) {
            result.put("status", "ERROR");
            result.put("message", e.getMessage());
            return result;
        }
    }

    public Map<String, Object> getLatestRefreshStatus() {
        Map<String, Object> result = new LinkedHashMap<>();
        if (!isConfigured()) {
            result.put("status", "NOT_CONFIGURED");
            result.put("enabled", enabled);
            return result;
        }

        try {
            String token = acquireAccessToken();
            String url = String.format("%s/groups/%s/datasets/%s/refreshes?$top=1",
                    POWERBI_API_BASE, workspaceId, datasetId);
            HttpRequest request = HttpRequest.newBuilder()
                    .uri(URI.create(url))
                    .timeout(Duration.ofSeconds(10))
                    .header("Authorization", "Bearer " + token)
                    .GET()
                    .build();

            HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());
            if (response.statusCode() != 200) {
                result.put("status", "ERROR");
                result.put("httpStatus", response.statusCode());
                return result;
            }

            JsonNode root = objectMapper.readTree(response.body());
            JsonNode values = root.get("value");
            if (values != null && values.isArray() && !values.isEmpty()) {
                JsonNode latest = values.get(0);
                result.put("status", latest.path("status").asText("Unknown"));
                result.put("refreshType", latest.path("refreshType").asText(""));
                result.put("startTime", latest.path("startTime").asText(""));
                result.put("endTime", latest.path("endTime").asText(""));
                if (latest.has("serviceExceptionJson") && !latest.get("serviceExceptionJson").isNull()) {
                    result.put("error", latest.get("serviceExceptionJson").asText());
                }
            } else {
                result.put("status", "NO_HISTORY");
            }
            return result;
        } catch (Exception e) {
            result.put("status", "ERROR");
            result.put("message", e.getMessage());
            return result;
        }
    }

    private synchronized int incrementAndCheckDailyLimit() {
        LocalDate today = LocalDate.now(clock);
        if (!today.equals(counterDate.get())) {
            counterDate.set(today);
            dailyRefreshCount.set(0);
        }
        int next = dailyRefreshCount.get() + 1;
        if (next <= maxRefreshesPerDay) {
            dailyRefreshCount.set(next);
        }
        return next;
    }

    private String acquireAccessToken() throws Exception {
        String tokenUrl = String.format("https://login.microsoftonline.com/%s/oauth2/v2.0/token", tenantId);
        String body = "grant_type=client_credentials"
                + "&client_id=" + URLEncoder.encode(clientId, StandardCharsets.UTF_8)
                + "&client_secret=" + URLEncoder.encode(clientSecret, StandardCharsets.UTF_8)
                + "&scope=" + URLEncoder.encode(POWERBI_SCOPE, StandardCharsets.UTF_8);

        HttpRequest request = HttpRequest.newBuilder()
                .uri(URI.create(tokenUrl))
                .timeout(Duration.ofSeconds(10))
                .header("Content-Type", "application/x-www-form-urlencoded")
                .POST(HttpRequest.BodyPublishers.ofString(body))
                .build();

        HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());
        if (response.statusCode() != 200) {
            throw new IllegalStateException("Entra ID token request failed with HTTP " + response.statusCode());
        }
        JsonNode root = objectMapper.readTree(response.body());
        String accessToken = root.path("access_token").asText("");
        if (accessToken.isBlank()) {
            throw new IllegalStateException("Entra ID response missing access_token");
        }
        return accessToken;
    }
}
