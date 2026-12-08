package com.promoscanner.security;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.jsonwebtoken.Claims;
import io.jsonwebtoken.Jwts;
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

import java.io.IOException;
import java.math.BigInteger;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.security.KeyFactory;
import java.security.PublicKey;
import java.security.spec.RSAPublicKeySpec;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Base64;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Valida tokens JWT RS256 emitidos pelo Keycloak (via JWKS) exclusivamente
 * nos endpoints do Backoffice (/api/drive/**), mantendo o JwtFilter da app
 * mobile (JWT 30 dias) 100% intacto.
 */
@Component
public class KeycloakJwtFilter extends OncePerRequestFilter {

    private static final long JWKS_TTL_MS = 10 * 60 * 1000L;

    private final String issuerUri;
    private final String jwksUri;
    private final ObjectMapper objectMapper = new ObjectMapper();
    private final HttpClient httpClient = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(3))
            .build();

    private final Map<String, PublicKey> keyCache = new ConcurrentHashMap<>();
    private volatile long lastJwksFetchMs = 0L;

    public KeycloakJwtFilter(
            @Value("${app.keycloak.issuer-uri:http://localhost:8085/realms/promoscanner}") String issuerUri,
            @Value("${app.keycloak.jwks-uri:http://localhost:8085/realms/promoscanner/protocol/openid-connect/certs}") String jwksUri) {
        this.issuerUri = issuerUri;
        this.jwksUri = jwksUri;
    }

    @Override
    protected boolean shouldNotFilter(HttpServletRequest request) {
        String path = request.getServletPath();
        return !(path.startsWith("/api/drive")
                || path.startsWith("/api/relatorio")
                || path.startsWith("/api/backoffice"));
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request,
            HttpServletResponse response,
            FilterChain filterChain) throws ServletException, IOException {

        if (SecurityContextHolder.getContext().getAuthentication() != null) {
            filterChain.doFilter(request, response);
            return;
        }

        String header = request.getHeader("Authorization");
        if (header == null || !header.startsWith("Bearer ")) {
            filterChain.doFilter(request, response);
            return;
        }

        String token = header.substring(7);
        try {
            Claims claims = validateKeycloakToken(token);
            if (claims != null) {
                String username = claims.get("preferred_username", String.class);
                if (username == null || username.isBlank()) {
                    username = claims.getSubject();
                }

                List<SimpleGrantedAuthority> authorities = extractRoles(claims);
                var auth = new UsernamePasswordAuthenticationToken(username, null, authorities);
                SecurityContextHolder.getContext().setAuthentication(auth);
            }
        } catch (Exception ignored) {
            // Token inválido ou Keycloak offline: mantém contexto não autenticado
        }

        filterChain.doFilter(request, response);
    }

    Claims validateKeycloakToken(String token) throws Exception {
        String[] parts = token.split("\\.");
        if (parts.length != 3) {
            return null;
        }
        String headerJson = new String(Base64.getUrlDecoder().decode(parts[0]));
        JsonNode headerNode = objectMapper.readTree(headerJson);
        String kid = headerNode.has("kid") ? headerNode.get("kid").asText() : null;
        if (kid == null || kid.isBlank()) {
            return null;
        }

        PublicKey key = resolvePublicKey(kid);
        if (key == null) {
            return null;
        }

        Claims claims = Jwts.parserBuilder()
                .setSigningKey(key)
                .build()
                .parseClaimsJws(token)
                .getBody();

        if (issuerUri != null && !issuerUri.isBlank()) {
            String tokenIssuer = claims.getIssuer();
            if (tokenIssuer == null || !tokenIssuer.equals(issuerUri)) {
                return null;
            }
        }
        return claims;
    }

    private PublicKey resolvePublicKey(String kid) throws Exception {
        long now = System.currentTimeMillis();
        if (keyCache.isEmpty() || (now - lastJwksFetchMs) > JWKS_TTL_MS || !keyCache.containsKey(kid)) {
            refreshJwks();
        }
        return keyCache.get(kid);
    }

    private synchronized void refreshJwks() throws Exception {
        HttpRequest req = HttpRequest.newBuilder()
                .uri(URI.create(jwksUri))
                .timeout(Duration.ofSeconds(3))
                .GET()
                .build();
        HttpResponse<String> resp = httpClient.send(req, HttpResponse.BodyHandlers.ofString());
        if (resp.statusCode() != 200) {
            return;
        }
        JsonNode root = objectMapper.readTree(resp.body());
        JsonNode keys = root.get("keys");
        if (keys != null && keys.isArray()) {
            Map<String, PublicKey> fresh = new ConcurrentHashMap<>();
            KeyFactory kf = KeyFactory.getInstance("RSA");
            for (JsonNode k : keys) {
                if ("RSA".equals(k.path("kty").asText()) && k.has("kid") && k.has("n") && k.has("e")) {
                    BigInteger n = new BigInteger(1, Base64.getUrlDecoder().decode(k.get("n").asText()));
                    BigInteger e = new BigInteger(1, Base64.getUrlDecoder().decode(k.get("e").asText()));
                    PublicKey pub = kf.generatePublic(new RSAPublicKeySpec(n, e));
                    fresh.put(k.get("kid").asText(), pub);
                }
            }
            if (!fresh.isEmpty()) {
                keyCache.clear();
                keyCache.putAll(fresh);
                lastJwksFetchMs = System.currentTimeMillis();
            }
        }
    }

    @SuppressWarnings("unchecked")
    private List<SimpleGrantedAuthority> extractRoles(Claims claims) {
        List<SimpleGrantedAuthority> authorities = new ArrayList<>();
        Object realmAccess = claims.get("realm_access");
        if (realmAccess instanceof Map<?, ?> map) {
            Object rolesObj = map.get("roles");
            if (rolesObj instanceof List<?> roles) {
                for (Object r : roles) {
                    if (r != null) {
                        authorities.add(new SimpleGrantedAuthority("ROLE_" + r.toString().toUpperCase()));
                    }
                }
            }
        }
        return authorities;
    }
}
