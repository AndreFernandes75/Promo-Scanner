package com.promoscanner.controller;

import static org.junit.jupiter.api.Assertions.assertEquals;

import java.net.URI;

import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;

class AuthControllerGeoportalRedirectTest {

    @Test
    void legacyGeoportalRedirectsToIsolatedHttpsPortal() {
        AuthController controller = new AuthController(null, null, null, null);
        ResponseEntity<Void> resp = controller.getGeoportal();
        assertEquals(HttpStatus.FOUND, resp.getStatusCode());
        assertEquals(URI.create("https://geoportal.levelsourcelda.com"), resp.getHeaders().getLocation());
    }
}
