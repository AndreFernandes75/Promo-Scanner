package com.promoscanner.service;

import org.junit.jupiter.api.Test;

import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

class PowerBiServiceTest {

    @Test
    void skipsWhenDisabledOrUnconfigured() {
        PowerBiService svc = new PowerBiService(false, "", "", "", "", "", 8, mock(HttpClient.class), Clock.systemUTC());
        assertFalse(svc.isConfigured());

        Map<String, Object> trigger = svc.triggerRefresh();
        assertEquals("SKIPPED_NOT_CONFIGURED", trigger.get("status"));

        Map<String, Object> status = svc.getLatestRefreshStatus();
        assertEquals("NOT_CONFIGURED", status.get("status"));
    }

    @Test
    @SuppressWarnings("unchecked")
    void enforcesDailyRefreshLimit() throws Exception {
        HttpClient http = mock(HttpClient.class);
        HttpResponse<String> tokenResp = mock(HttpResponse.class);
        when(tokenResp.statusCode()).thenReturn(200);
        when(tokenResp.body()).thenReturn("{\"access_token\":\"fake-token\"}");

        HttpResponse<String> refreshResp = mock(HttpResponse.class);
        when(refreshResp.statusCode()).thenReturn(202);
        when(refreshResp.body()).thenReturn("");

        when(http.send(any(HttpRequest.class), any(HttpResponse.BodyHandler.class)))
                .thenReturn(tokenResp, refreshResp, tokenResp, refreshResp);

        Clock fixed = Clock.fixed(Instant.parse("2026-12-07T10:00:00Z"), ZoneOffset.UTC);
        PowerBiService svc = new PowerBiService(true, "t", "c", "s", "w", "d", 2, http, fixed);

        assertEquals("TRIGGERED", svc.triggerRefresh().get("status"));
        assertEquals("TRIGGERED", svc.triggerRefresh().get("status"));
        assertEquals("DAILY_LIMIT_REACHED", svc.triggerRefresh().get("status"));
    }
}
