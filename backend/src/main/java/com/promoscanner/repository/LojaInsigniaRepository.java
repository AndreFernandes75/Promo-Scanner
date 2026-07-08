package com.promoscanner.repository;

import com.promoscanner.model.LojaInsignia;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;
import java.util.List;

@Repository
public interface LojaInsigniaRepository extends JpaRepository<LojaInsignia, Long> {
    List<LojaInsignia> findBySemana(String semana);
    java.util.Optional<LojaInsignia> findBySemanaAndInsigniaAndLoja(String semana, String insignia, String loja);

    @org.springframework.data.jpa.repository.Query("SELECT DISTINCT l.insignia FROM LojaInsignia l ORDER BY l.insignia ASC")
    List<String> findDistinctInsignias();
}
