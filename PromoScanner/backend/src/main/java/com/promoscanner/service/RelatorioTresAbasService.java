package com.promoscanner.service;

import com.promoscanner.controller.RelatorioPowerBiController;
import com.promoscanner.dto.DriveEntryDTO;
import org.springframework.stereotype.Service;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.concurrent.TimeUnit;

/**
 * Gera automaticamente o ficheiro consolidado de 3 abas
 * (LISTA DETALHADA LEVANTAMENTOS, LISTA HISTORICO, PVP POR ARTIGO PROMO="_")
 * a partir de um relatório semanal normal (2 abas) + o relatório publicado anterior,
 * delegando a escrita OOXML para Python openpyxl (/app/build_3abas.py) para garantir
 * 100% de compatibilidade com o Power BI Desktop (Excel.Workbook).
 */
@Service
public class RelatorioTresAbasService {

    public static final String SHEET_LISTA = "LISTA DETALHADA LEVANTAMENTOS";
    public static final String SHEET_HIST = "LISTA HISTORICO";
    public static final String SHEET_PVP = "PVP POR ARTIGO PROMO=\"_\"";

    private static final String SCRIPT_PATH = "/app/build_3abas.py";

    private final MinioStorageService storageService;

    public RelatorioTresAbasService(MinioStorageService storageService) {
        this.storageService = storageService;
    }

    /**
     * Se o ficheiro de origem já tiver LISTA HISTORICO, devolve null (usa-se diretamente).
     * Caso contrário, gera automaticamente o ficheiro de 3 abas, grava-o em
     * Relatorios-Oficiais/RELATORIO_<semana>_3abas.xlsx e devolve a respetiva chave MinIO.
     */
    public String buildIfNeeded(String sourceKey, String semana, Set<String> existingSheets) throws Exception {
        if (existingSheets.contains(SHEET_HIST)) {
            return null;
        }

        byte[] sourceBytes = storageService.readObjectBytes(sourceKey);
        DriveEntryDTO prevStat = storageService.statObjectOrNull(RelatorioPowerBiController.PUBLISHED_KEY);
        byte[] prevBytes = prevStat != null
                ? storageService.readObjectBytes(RelatorioPowerBiController.PUBLISHED_KEY)
                : null;

        byte[] outBytes = buildThreeSheetsBytes(sourceBytes, prevBytes);
        String generatedKey = "Relatorios-Oficiais/RELATORIO_" + semana + "_3abas.xlsx";
        storageService.uploadBytes(
                generatedKey,
                outBytes,
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        );
        return generatedKey;
    }

    byte[] buildThreeSheetsBytes(byte[] sourceBytes, byte[] prevBytes) throws Exception {
        Path srcTmp = Files.createTempFile("rel_src_", ".xlsx");
        Path outTmp = Files.createTempFile("rel_out_", ".xlsx");
        Path prevTmp = prevBytes != null ? Files.createTempFile("rel_prev_", ".xlsx") : null;
        try {
            Files.write(srcTmp, sourceBytes);
            if (prevTmp != null) {
                Files.write(prevTmp, prevBytes);
            }

            List<String> cmd = new ArrayList<>();
            cmd.add("python3");
            cmd.add(SCRIPT_PATH);
            cmd.add(srcTmp.toAbsolutePath().toString());
            cmd.add(outTmp.toAbsolutePath().toString());
            if (prevTmp != null) {
                cmd.add(prevTmp.toAbsolutePath().toString());
            }

            ProcessBuilder pb = new ProcessBuilder(cmd);
            pb.redirectErrorStream(true);
            Process proc = pb.start();
            String output = new String(proc.getInputStream().readAllBytes(), StandardCharsets.UTF_8);
            boolean finished = proc.waitFor(10, TimeUnit.MINUTES);
            if (!finished) {
                proc.destroyForcibly();
                throw new IllegalStateException("Timeout ao gerar ficheiro de 3 abas (openpyxl).");
            }
            if (proc.exitValue() != 0) {
                throw new IllegalStateException(
                        "Erro ao gerar ficheiro de 3 abas (exit " + proc.exitValue() + "): " + output.trim()
                );
            }

            return Files.readAllBytes(outTmp);
        } finally {
            Files.deleteIfExists(srcTmp);
            Files.deleteIfExists(outTmp);
            if (prevTmp != null) {
                Files.deleteIfExists(prevTmp);
            }
        }
    }
}
