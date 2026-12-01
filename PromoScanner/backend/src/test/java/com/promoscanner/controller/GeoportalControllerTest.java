package com.promoscanner.controller;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import org.junit.jupiter.api.Test;

class GeoportalControllerTest {

    @Test
    void adminRoleIsCaseInsensitiveAndTrimmed() {
        assertTrue(GeoportalController.isAdminRole("Admin"));
        assertTrue(GeoportalController.isAdminRole("ADMIN"));
        assertTrue(GeoportalController.isAdminRole(" admin "));
    }

    @Test
    void shopperAndNullRolesAreRejected() {
        assertFalse(GeoportalController.isAdminRole("Shopper"));
        assertFalse(GeoportalController.isAdminRole("SHOPPER"));
        assertFalse(GeoportalController.isAdminRole(""));
        assertFalse(GeoportalController.isAdminRole(null));
        assertFalse(GeoportalController.isAdminRole("administrator"));
    }

    @Test
    void daysAreClamped() {
        assertEquals(GeoportalController.DEFAULT_DAYS, GeoportalController.clampDays(null));
        assertEquals(GeoportalController.DEFAULT_DAYS, GeoportalController.clampDays(0));
        assertEquals(GeoportalController.DEFAULT_DAYS, GeoportalController.clampDays(-5));
        assertEquals(7, GeoportalController.clampDays(7));
        assertEquals(GeoportalController.MAX_DAYS, GeoportalController.clampDays(10_000));
    }

    @Test
    void semanaMustBeSixDigits() {
        assertTrue(GeoportalController.isValidSemana("202649"));
        assertFalse(GeoportalController.isValidSemana("2026-49"));
        assertFalse(GeoportalController.isValidSemana("20264"));
        assertFalse(GeoportalController.isValidSemana("202649; DROP TABLE users"));
        assertFalse(GeoportalController.isValidSemana(null));
    }
}
