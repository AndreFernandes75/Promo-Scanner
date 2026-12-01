package com.promoscanner.controller;

import com.promoscanner.model.User;
import com.promoscanner.repository.UserRepository;

import java.security.Principal;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * Endpoints de leitura do Geoportal GPS.
 *
 * Vivem em /api/geoportal (fora de /auth), por isso passam pelo JwtFilter e exigem
 * um token válido. Adicionalmente, só utilizadores com role "Admin" têm acesso.
 * Nenhum destes endpoints escreve na base de dados.
 */
@RestController
@RequestMapping("/api/geoportal")
public class GeoportalController {

    static final int DEFAULT_DAYS = 14;
    static final int MAX_DAYS = 120;
    static final int MAX_LOGS = 5000;

    private final JdbcTemplate jdbcTemplate;
    private final UserRepository userRepository;

    public GeoportalController(JdbcTemplate jdbcTemplate, UserRepository userRepository) {
        this.jdbcTemplate = jdbcTemplate;
        this.userRepository = userRepository;
    }

    /** Role com acesso ao Geoportal (case-insensitive, ignora espaços). */
    static boolean isAdminRole(String role) {
        return role != null && role.trim().equalsIgnoreCase("admin");
    }

    /** Limita a janela temporal pedida a [1, MAX_DAYS]; valores inválidos usam o default. */
    static int clampDays(Integer days) {
        if (days == null || days < 1) return DEFAULT_DAYS;
        return Math.min(days, MAX_DAYS);
    }

    /** Aceita apenas semanas no formato AAAASS (ex.: 202649). */
    static boolean isValidSemana(String semana) {
        return semana != null && semana.matches("\\d{6}");
    }

    private Optional<User> currentAdmin(Principal principal) {
        if (principal == null || principal.getName() == null) return Optional.empty();
        return userRepository.findByUsername(principal.getName())
                .filter(u -> isAdminRole(u.getRole()));
    }

    private static <T> ResponseEntity<T> forbidden() {
        return ResponseEntity.status(HttpStatus.FORBIDDEN).build();
    }

    @GetMapping(value = "/me", produces = "application/json")
    public ResponseEntity<Map<String, Object>> me(Principal principal) {
        Optional<User> admin = currentAdmin(principal);
        if (admin.isEmpty()) return forbidden();
        Map<String, Object> body = new HashMap<>();
        body.put("username", admin.get().getUsername());
        body.put("role", admin.get().getRole());
        return ResponseEntity.ok(body);
    }

    @GetMapping(value = "/logs", produces = "application/json")
    public ResponseEntity<List<Map<String, Object>>> logs(
            @RequestParam(value = "days", required = false) Integer days,
            Principal principal) {
        if (currentAdmin(principal).isEmpty()) return forbidden();
        int d = clampDays(days);
        String sql = "SELECT id, username, action_type, latitude, longitude, accuracy, " +
                "to_char(COALESCE(recorded_at, created_at), 'DD/MM/YYYY HH24:MI:SS') as data_hora, " +
                "to_char(COALESCE(recorded_at, created_at), 'YYYY-MM-DD') as dia_iso, " +
                "to_char(COALESCE(recorded_at, created_at), 'YYYY-MM-DD\"T\"HH24:MI:SS') as ts " +
                "FROM shoppers_gps_logs " +
                "WHERE COALESCE(recorded_at, created_at) >= now() - (? * interval '1 day') " +
                "ORDER BY COALESCE(recorded_at, created_at) DESC, id DESC LIMIT " + MAX_LOGS;
        return ResponseEntity.ok(jdbcTemplate.queryForList(sql, d));
    }

    /**
     * Resumo de recolhas submetidas por shopper / loja / dia para uma semana.
     * Sem parâmetro, usa a semana mais recente de cabaz_semanal.
     */
    @GetMapping(value = "/summary", produces = "application/json")
    public ResponseEntity<Map<String, Object>> summary(
            @RequestParam(value = "semana", required = false) String semana,
            Principal principal) {
        if (currentAdmin(principal).isEmpty()) return forbidden();
        String sem = semana;
        if (!isValidSemana(sem)) {
            sem = jdbcTemplate.queryForObject("SELECT MAX(semana) FROM cabaz_semanal", String.class);
        }
        String sql = "SELECT u.username, li.insignia, li.loja, " +
                "to_char(r.data_recolha, 'YYYY-MM-DD') as dia, " +
                "COUNT(*) as artigos, " +
                "SUM(CASE WHEN r.tem_promocao THEN 1 ELSE 0 END) as promocoes, " +
                "to_char(MIN(r.data_recolha), 'HH24:MI') as primeira, " +
                "to_char(MAX(r.data_recolha), 'HH24:MI') as ultima " +
                "FROM cabaz_recolha r " +
                "JOIN users u ON u.id = r.user_id " +
                "LEFT JOIN lojas_insignias li ON li.id = r.loja_insignia_id " +
                "WHERE r.semana = ? " +
                "GROUP BY u.username, li.insignia, li.loja, to_char(r.data_recolha, 'YYYY-MM-DD') " +
                "ORDER BY dia DESC, u.username";
        Map<String, Object> body = new HashMap<>();
        body.put("semana", sem);
        body.put("recolhas", sem == null ? List.of() : jdbcTemplate.queryForList(sql, sem));
        return ResponseEntity.ok(body);
    }
}
