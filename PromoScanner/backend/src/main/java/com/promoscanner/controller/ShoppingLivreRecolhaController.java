package com.promoscanner.controller;

import com.promoscanner.model.ShoppingLivreRecolha;
import com.promoscanner.model.User;
import com.promoscanner.repository.ShoppingLivreRecolhaRepository;
import com.promoscanner.repository.UserRepository;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.web.bind.annotation.*;

import java.security.Principal;
import java.time.LocalDateTime;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/shopping-livre")
@CrossOrigin(origins = "*")
public class ShoppingLivreRecolhaController {

    @Autowired
    private ShoppingLivreRecolhaRepository repository;

    @Autowired
    private UserRepository userRepository;

    private User getAuthenticatedUser(Principal principal) {
        String username = principal.getName();
        User user = userRepository.findByUsername(username)
                .orElseThrow(() -> new RuntimeException("User not found"));
        
        // Only Admin and ShopperLivre roles have access to Shopping Livre
        String role = user.getRole();
        if (!"Admin".equalsIgnoreCase(role) && !"ShopperLivre".equalsIgnoreCase(role)) {
            throw new AccessDeniedException("User does not have access to Shopping Livre");
        }
        return user;
    }

    // GET all active collections for the current user session (non-finalized)
    @GetMapping
    public ResponseEntity<List<ShoppingLivreRecolha>> getActiveCollections(Principal principal) {
        User user = getAuthenticatedUser(principal);
        List<ShoppingLivreRecolha> list = repository.findByUserAndFinalizadoFalseOrderByDataRecolhaDesc(user);
        return ResponseEntity.ok(list);
    }

    // GET count of active collections in current session
    @GetMapping("/stats")
    public ResponseEntity<Map<String, Object>> getStats(Principal principal) {
        User user = getAuthenticatedUser(principal);
        long count = repository.countByUserAndFinalizadoFalse(user);
        Map<String, Object> stats = new HashMap<>();
        stats.put("count", count);
        return ResponseEntity.ok(stats);
    }

    // POST save a new collection (Shopping Livre)
    @PostMapping
    public ResponseEntity<ShoppingLivreRecolha> saveCollection(@RequestBody ShoppingLivreRecolha recolha, Principal principal) {
        User user = getAuthenticatedUser(principal);
        recolha.setUser(user);
        recolha.setFinalizado(false);
        if (recolha.getId() != null && recolha.getId() < 0) {
            recolha.setId(null);
        }
        if (recolha.getDataRecolha() == null) {
            recolha.setDataRecolha(LocalDateTime.now());
        }
        if (recolha.getPack() == null || recolha.getPack().trim().isEmpty()) {
            recolha.setPack("UN");
        }
        ShoppingLivreRecolha saved = repository.save(recolha);
        return ResponseEntity.ok(saved);
    }

    // POST bulk sync of offline Shopping Livre collections
    @PostMapping("/bulk")
    public ResponseEntity<List<ShoppingLivreRecolha>> bulkSync(@RequestBody List<ShoppingLivreRecolha> list, Principal principal) {
        User user = getAuthenticatedUser(principal);
        for (ShoppingLivreRecolha item : list) {
            item.setId(null); // Force insert
            item.setUser(user);
            item.setFinalizado(false);
            if (item.getDataRecolha() == null) {
                item.setDataRecolha(LocalDateTime.now());
            }
            if (item.getPack() == null || item.getPack().trim().isEmpty()) {
                item.setPack("UN");
            }
        }
        List<ShoppingLivreRecolha> saved = repository.saveAll(list);
        return ResponseEntity.ok(saved);
    }

    // POST complete/finalize the active collection session
    @PostMapping("/completar")
    public ResponseEntity<Map<String, Object>> completeSession(Principal principal) {
        User user = getAuthenticatedUser(principal);
        List<ShoppingLivreRecolha> activeList = repository.findByUserAndFinalizadoFalse(user);
        
        for (ShoppingLivreRecolha recolha : activeList) {
            recolha.setFinalizado(true);
        }
        repository.saveAll(activeList);
        
        Map<String, Object> response = new HashMap<>();
        response.put("success", true);
        response.put("count", activeList.size());
        return ResponseEntity.ok(response);
    }
}
