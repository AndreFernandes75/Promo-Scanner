package com.promoscanner.security;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.Base64;
import java.util.List;

/**
 * Valida tokens JWT HS256 emitidos pelo portal cPanel (SSO) exclusivamente
 * para leitura nos endpoints do Relatório Web:
 *   - GET /api/backoffice/relatorio-web/semanas
 *   - GET /api/backoffice/relatorio-web/dados
 *
 * Fail-closed: se REPORT_SSO_SECRET não estiver configurado, rejeita sempre.
 * Nunca concede acesso a escrita, Drive, Recolhas ou outros endpoints.
 */
@Component
public class ReportSsoJwtFilter extends OncePerRequestFilter {

    private final String ssoSecret;
    private final ObjectMapper objectMapper = new ObjectMapper();

    public ReportSsoJwtFilter(@Value("${app.report-sso.secret:${REPORT_SSO_SECRET:}}") String ssoSecret) {
        this.ssoSecret = ssoSecret == null ? "" : ssoSecret.trim();
    }

    @Override
    protected boolean shouldNotFilter(HttpServletRequest request) {
        if (!"GET".equalsIgnoreCase(request.getMethod())) {
            return true;
        }
        String path = request.getServletPath();
        return !("/api/backoffice/relatorio-web/semanas".equals(path)
                || "/api/backoffice/relatorio-web/dados".equals(path));
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request,
                                    HttpServletResponse response,
                                    FilterChain filterChain) throws ServletException, IOException {
        if (SecurityContextHolder.getContext().getAuthentication() != null || ssoSecret.isEmpty()) {
            filterChain.doFilter(request, response);
            return;
        }

        String header = request.getHeader("Authorization");
        if (header == null || !header.startsWith("Bearer ")) {
            filterChain.doFilter(request, response);
            return;
        }

        String token = header.substring(7).trim();
        try {
            String subject = validateSsoToken(token);
            if (subject != null) {
                var auth = new UsernamePasswordAuthenticationToken(
                        subject,
                        null,
                        List.of(new SimpleGrantedAuthority("ROLE_REPORT_VIEWER"))
                );
                SecurityContextHolder.getContext().setAuthentication(auth);
            }
        } catch (Exception ignored) {
            // Token inválido ou expirado: mantém contexto não autenticado
        }

        filterChain.doFilter(request, response);
    }

    String validateSsoToken(String token) throws Exception {
        String[] parts = token.split("\\.");
        if (parts.length != 3) {
            return null;
        }

        String headerJson = new String(Base64.getUrlDecoder().decode(parts[0]), StandardCharsets.UTF_8);
        JsonNode headerNode = objectMapper.readTree(headerJson);
        if (!"HS256".equals(headerNode.path("alg").asText())) {
            return null;
        }

        byte[] expectedSig = hmacSha256((parts[0] + "." + parts[1]).getBytes(StandardCharsets.UTF_8),
                ssoSecret.getBytes(StandardCharsets.UTF_8));
        byte[] actualSig = Base64.getUrlDecoder().decode(parts[2]);
        if (!MessageDigest.isEqual(expectedSig, actualSig)) {
            return null;
        }

        String payloadJson = new String(Base64.getUrlDecoder().decode(parts[1]), StandardCharsets.UTF_8);
        JsonNode payload = objectMapper.readTree(payloadJson);

        long exp = payload.path("exp").asLong(0L);
        if (exp <= Instant.now().getEpochSecond()) {
            return null;
        }

        String sub = payload.path("sub").asText("").trim();
        return sub.isEmpty() ? null : sub;
    }

    private static byte[] hmacSha256(byte[] data, byte[] key) throws Exception {
        Mac mac = Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec(key, "HmacSHA256"));
        return mac.doFinal(data);
    }
}
