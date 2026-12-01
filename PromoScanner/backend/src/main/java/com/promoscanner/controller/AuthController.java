package com.promoscanner.controller;

import com.promoscanner.dto.AuthRequest;
import com.promoscanner.dto.UserInfo;
import com.promoscanner.dto.AuthResponse;
import com.promoscanner.dto.RegisterRequest;
import com.promoscanner.model.User;
import com.promoscanner.repository.UserRepository;
import com.promoscanner.security.JwtService;
import com.promoscanner.service.EmailService;

import java.security.Principal;
import java.time.LocalDateTime;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/auth")
public class AuthController {

    @Autowired
    private EmailService emailService;

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final AuthenticationManager authenticationManager;
    private final JwtService jwtService;

    public AuthController(UserRepository userRepository,
            PasswordEncoder passwordEncoder,
            AuthenticationManager authenticationManager, JwtService jwtService) {
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
        this.authenticationManager = authenticationManager;
        this.jwtService = jwtService;
    }

    @PostMapping("/register")
    public ResponseEntity<String> register(@RequestBody RegisterRequest request) {
        String username = request.getUsername() != null ? request.getUsername().trim() : "";
        String email = request.getEmail() != null ? request.getEmail().trim().toLowerCase() : "";

        if (username.isEmpty()) {
            return ResponseEntity.badRequest().body("Username cannot be empty");
        }
        if (email.isEmpty()) {
            return ResponseEntity.badRequest().body("Email cannot be empty");
        }

        if (userRepository.findByUsername(username).isPresent()) {
            return ResponseEntity.badRequest().body("Username already exists");
        }

        if (userRepository.findByEmail(email).isPresent()) {
            return ResponseEntity.badRequest().body("Email already exists");
        }

        User user = new User();
        user.setUsername(username);
        user.setEmail(email);
        user.setPassword(passwordEncoder.encode(request.getPassword()));
        user.setRole("Shopper");

        userRepository.save(user);

        return ResponseEntity.ok("User registered successfully");
    }

    @PostMapping("/login")
    public AuthResponse login(@RequestBody AuthRequest request) {

        User user = userRepository
                .findByUsernameOrEmail(request.getLogin(), request.getLogin())
                .orElseThrow(() -> new RuntimeException("User not found"));

        authenticationManager.authenticate(
                new UsernamePasswordAuthenticationToken(
                        user.getUsername(),
                        request.getPassword()));

        String token = jwtService.generateToken(user.getUsername());

        return new AuthResponse(token);
    }

    @GetMapping("/user-info")
    public ResponseEntity<UserInfo> getUserInfo(Principal principal) {
       
        String username = principal.getName();
        User user = userRepository.findByUsername(username)
                .orElseThrow(() -> new RuntimeException("User not found"));

        UserInfo response = new UserInfo(user.getUsername(), user.getEmail(), user.getRole());
        return ResponseEntity.ok(response);
    }

    @PostMapping("/forgot-password")
    public ResponseEntity<?> forgotPassword(@RequestBody Map<String, String> body) {

        String email = body.get("email");

        Optional<User> userOpt = userRepository.findByEmail(email);

        if (userOpt.isEmpty()) {
            return ResponseEntity
                    .status(HttpStatus.NOT_FOUND)
                    .body("Email not found");
        }

        if (userOpt.isPresent()) {
            User user = userOpt.get();

            String code = String.valueOf((int) (Math.random() * 900000) + 100000);

            user.setResetToken(code);
            user.setResetCodeExpiry(LocalDateTime.now().plusMinutes(10));

            userRepository.save(user);

            emailService.sendEmail(
                    user.getEmail(),
                    "Your reset code",
                    "Your password reset code is: " + code);
        }

        return ResponseEntity.ok("If the email exists, a code was sent.");
    }

    @PostMapping("/reset-password")
    public ResponseEntity<?> resetPassword(@RequestBody Map<String, String> body) {

        String email = body.get("email");
        String code = body.get("code");
        String newPassword = body.get("newPassword");

        Optional<User> userOpt = userRepository.findByEmail(email);

        if (userOpt.isEmpty()) {
            return ResponseEntity.badRequest().body("Invalid request");
        }

        User user = userOpt.get();

        if (user.getResetToken() == null ||
                !user.getResetToken().equals(code)) {
            return ResponseEntity.badRequest().body("Invalid code");
        }

        if (user.getResetCodeExpiry().isBefore(LocalDateTime.now())) {
            return ResponseEntity.badRequest().body("Code expired");
        }

        user.setPassword(passwordEncoder.encode(newPassword));

        user.setResetToken(null);
        user.setResetCodeExpiry(null);

        userRepository.save(user);

        return ResponseEntity.ok("Password reset successful");
    }

    @Autowired
    private org.springframework.jdbc.core.JdbcTemplate jdbcTemplate;

    @GetMapping(value = "/gps-logs-json", produces = "application/json")
    public ResponseEntity<java.util.List<Map<String, Object>>> getGpsLogsJson(
            @RequestHeader(value = "Authorization", required = false) String authHeader) {
        // Localizações das shoppers: apenas para administradores (o JwtFilter ignora /auth/**, por isso valida-se aqui).
        if (!isAdminToken(authHeader)) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        }
        String sql = "SELECT id, username, action_type, latitude, longitude, accuracy, " +
                     "to_char(COALESCE(recorded_at, created_at), 'DD/MM/YYYY HH24:MI:SS') as data_hora, " +
                     "to_char(COALESCE(recorded_at, created_at), 'YYYY-MM-DD') as dia_iso " +
                     "FROM shoppers_gps_logs ORDER BY COALESCE(recorded_at, created_at) DESC, id DESC LIMIT 1000";
        java.util.List<Map<String, Object>> logs = jdbcTemplate.queryForList(sql);
        return ResponseEntity.ok(logs);
    }

    private boolean isAdminToken(String authHeader) {
        if (authHeader == null || !authHeader.startsWith("Bearer ")) return false;
        try {
            String token = authHeader.substring(7);
            String username = jwtService.extractUsername(token);
            if (username == null || !jwtService.isTokenValid(token, username)) return false;
            return userRepository.findByUsername(username)
                    .map(u -> GeoportalController.isAdminRole(u.getRole()))
                    .orElse(false);
        } catch (Exception e) {
            return false;
        }
    }

    @PostMapping(value = "/gps-logs", produces = "application/json")
    public ResponseEntity<Map<String, Object>> receiveGpsLogs(@RequestBody java.util.List<Map<String, Object>> logs, Principal principal) {
        String authUsername = (principal != null && principal.getName() != null) ? principal.getName() : null;
        int count = 0;
        if (logs != null) {
            for (Map<String, Object> log : logs) {
                try {
                    String username = authUsername;
                    if (username == null || username.trim().isEmpty() || "desconhecido".equalsIgnoreCase(username)) {
                        username = (String) log.get("username");
                    }
                    if (username == null || username.trim().isEmpty()) {
                        username = "desconhecido";
                    }
                    String actionType = (String) log.get("action_type");
                    Double lat = ((Number) log.get("latitude")).doubleValue();
                    Double lng = ((Number) log.get("longitude")).doubleValue();
                    Double acc = log.get("accuracy") != null ? ((Number) log.get("accuracy")).doubleValue() : null;
                    String recordedAtStr = (String) log.get("recorded_at");
                    
                    String sql = "INSERT INTO shoppers_gps_logs (username, action_type, latitude, longitude, accuracy, recorded_at) VALUES (?, ?, ?, ?, ?, ?::timestamp)";
                    jdbcTemplate.update(sql, username, actionType, lat, lng, acc, recordedAtStr);
                    count++;
                } catch (Exception e) {
                    System.err.println("Error inserting GPS log in AuthController: " + e.getMessage());
                }
            }
        }
        Map<String, Object> response = new java.util.HashMap<>();
        response.put("success", true);
        response.put("count", count);
        return ResponseEntity.ok(response);
    }

    @GetMapping(value = {"/geoportal", "/gps-dashboard"}, produces = "text/html;charset=UTF-8")
    public ResponseEntity<String> getGeoportal() {
        try {
            org.springframework.core.io.ClassPathResource resource = new org.springframework.core.io.ClassPathResource("static/geoportal.html");
            String html = new String(resource.getInputStream().readAllBytes(), java.nio.charset.StandardCharsets.UTF_8);
            return ResponseEntity.ok(html);
        } catch (Exception e) {
            return ResponseEntity.status(500).body("<h1>Erro ao carregar Geoportal: " + e.getMessage() + "</h1>");
        }
    }
}