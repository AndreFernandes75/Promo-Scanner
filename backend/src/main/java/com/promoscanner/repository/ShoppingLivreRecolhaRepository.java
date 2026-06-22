package com.promoscanner.repository;

import com.promoscanner.model.ShoppingLivreRecolha;
import com.promoscanner.model.User;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
public interface ShoppingLivreRecolhaRepository extends JpaRepository<ShoppingLivreRecolha, Long> {
    List<ShoppingLivreRecolha> findByUserAndFinalizadoFalse(User user);
    List<ShoppingLivreRecolha> findByUserAndFinalizadoFalseOrderByDataRecolhaDesc(User user);
    long countByUserAndFinalizadoFalse(User user);
}
