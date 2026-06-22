package com.promoscanner.controller;

import java.security.Principal;

import org.springframework.http.ResponseEntity;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.promoscanner.dto.UserInfo;
import com.promoscanner.model.User;
import com.promoscanner.repository.UserRepository;
import com.promoscanner.security.JwtService;


@RestController
@RequestMapping("/user")
@CrossOrigin(origins = "*")
public class UserInfoController {

    private final UserRepository userRepository;

    public UserInfoController(UserRepository userRepository,
            PasswordEncoder passwordEncoder,
            AuthenticationManager authenticationManager, JwtService jwtService) {
        this.userRepository = userRepository;
    }

    @GetMapping("/info")
    public ResponseEntity<UserInfo> getUserInfo(Principal principal) {

        String username = principal.getName();
        User user = userRepository.findByUsername(username)
                .orElseThrow(() -> new RuntimeException("User not found"));

        UserInfo response = new UserInfo(user.getUsername(), user.getEmail(), user.getRole());
        return ResponseEntity.ok(response);
    }
}
