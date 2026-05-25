package com.promoscanner.repository;

import com.promoscanner.model.Insignia;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface InsigniaRepository extends JpaRepository<Insignia, Long> {

    List<Insignia> findAllBy();

    List<Insignia> findByNome(String nome);

}
