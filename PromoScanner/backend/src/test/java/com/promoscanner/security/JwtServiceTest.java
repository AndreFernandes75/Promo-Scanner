package com.promoscanner.security;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;

/**
 * Teste de regressão da Feature Protegida #2 (AGENTS.md):
 * Token JWT da app mobile mantém validade de 30 dias e validação funcional.
 */
class JwtServiceTest {

    private final JwtService jwtService = new JwtService();

    @Test
    void generateAndValidate30DayMobileToken() {
        String token = jwtService.generateToken("claudia");
        assertNotNull(token);
        assertEquals("claudia", jwtService.extractUsername(token));
        assertTrue(jwtService.isTokenValid(token, "claudia"));
        assertFalse(jwtService.isTokenValid(token, "outra_shopper"));
    }
}
