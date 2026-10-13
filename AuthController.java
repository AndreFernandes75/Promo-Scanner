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

    @GetMapping(value = "/gps-dashboard", produces = "text/html")
    public String getGpsDashboard() {
        String sql = "SELECT * FROM shoppers_gps_logs ORDER BY recorded_at DESC LIMIT 500";
        java.util.List<Map<String, Object>> logs = jdbcTemplate.queryForList(sql);
        
        StringBuilder html = new StringBuilder();
        html.append("<html><head><meta charset='UTF-8'><title>GPS Dashboard</title>");
        html.append("<style>body{font-family: Arial, sans-serif; margin:20px;} table{border-collapse: collapse; width: 100%;} th, td{border: 1px solid #ddd; padding: 8px;} th{background-color: #f2f2f2;} tr:nth-child(even){background-color: #f9f9f9;} a{color: #2196F3; text-decoration: none;} a:hover{text-decoration: underline;}</style>");
        html.append("</head><body>");
        html.append("<h2>Dashboard de LocalizaÃ§Ãµes (GPS)</h2>");
        html.append("<table><tr><th>ID</th><th>Shopper</th><th>AÃ§Ã£o</th><th>Data/Hora (App)</th><th>Latitude</th><th>Longitude</th><th>Mapa</th></tr>");
        
        for (Map<String, Object> log : logs) {
            String lat = String.valueOf(log.get("latitude"));
            String lng = String.valueOf(log.get("longitude"));
            String mapLink = "https://www.google.com/maps/search/?api=1&query=" + lat + "," + lng;
            
            html.append("<tr>")
                .append("<td>").append(log.get("id")).append("</td>")
                .append("<td>").append(log.get("username")).append("</td>")
                .append("<td>").append(log.get("action_type")).append("</td>")
                .append("<td>").append(log.get("recorded_at")).append("</td>")
                .append("<td>").append(lat).append("</td>")
                .append("<td>").append(lng).append("</td>")
                .append("<td><a href='").append(mapLink).append("' target='_blank'>Ver no Mapa</a></td>")
                .append("</tr>");
        }
        
        html.append("</table></body></html>");
        return html.toString();
    }


    @GetMapping(value = "/gps-logs-json", produces = "application/json")
    public ResponseEntity<java.util.List<Map<String, Object>>> getGpsLogsJson() {
        String sql = "SELECT id, username, action_type, latitude, longitude, to_char(recorded_at, 'DD/MM/YYYY HH24:MI:SS') as data_hora FROM shoppers_gps_logs ORDER BY recorded_at DESC LIMIT 500";
        java.util.List<Map<String, Object>> logs = jdbcTemplate.queryForList(sql);
        return ResponseEntity.ok(logs);
    }

}
