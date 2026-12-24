package com.promoscanner.controller;

import com.promoscanner.dto.DriveEntryDTO;
import com.promoscanner.dto.DriveListResponseDTO;
import com.promoscanner.service.MinioStorageService;
import org.springframework.core.io.InputStreamResource;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/drive")
public class DriveController {

    private final MinioStorageService storageService;

    public DriveController(MinioStorageService storageService) {
        this.storageService = storageService;
    }

    @GetMapping("/health")
    public ResponseEntity<Map<String, Object>> health() {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("minioEndpoint", storageService.getEndpoint());
        body.put("bucket", storageService.getBucket());
        try {
            storageService.ensureBucketAndDefaultFolders();
            body.put("status", "UP");
            return ResponseEntity.ok(body);
        } catch (Exception e) {
            body.put("status", "DOWN");
            body.put("error", e.getMessage());
            return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).body(body);
        }
    }

    @GetMapping("/list")
    public ResponseEntity<?> list(@RequestParam(name = "prefix", defaultValue = "") String prefix) {
        try {
            DriveListResponseDTO result = storageService.listObjects(prefix);
            return ResponseEntity.ok(result);
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                    .body(Map.of("error", "Erro ao listar MinIO: " + e.getMessage()));
        }
    }

    @PostMapping("/folder")
    public ResponseEntity<?> createFolder(
            @RequestBody Map<String, String> payload,
            Authentication authentication) {
        try {
            String prefix = payload != null ? payload.getOrDefault("prefix", "") : "";
            String name = payload != null ? payload.getOrDefault("name", "") : "";
            String user = authentication != null ? authentication.getName() : "backoffice";
            DriveEntryDTO created = storageService.createFolder(prefix, name, user);
            return ResponseEntity.status(HttpStatus.CREATED).body(created);
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                    .body(Map.of("error", "Erro ao criar pasta: " + e.getMessage()));
        }
    }

    @PostMapping(value = "/upload", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<?> uploadFiles(
            @RequestParam(name = "prefix", defaultValue = "") String prefix,
            @RequestParam(name = "files") List<MultipartFile> files,
            Authentication authentication) {
        if (files == null || files.isEmpty()) {
            return ResponseEntity.badRequest().body(Map.of("error", "Nenhum ficheiro recebido."));
        }
        try {
            String user = authentication != null ? authentication.getName() : "backoffice";
            List<DriveEntryDTO> uploaded = new ArrayList<>();
            for (MultipartFile file : files) {
                if (file != null && !file.isEmpty()) {
                    uploaded.add(storageService.uploadFile(prefix, file, user));
                }
            }
            Map<String, Object> body = new LinkedHashMap<>();
            body.put("bucket", storageService.getBucket());
            body.put("prefix", storageService.sanitizePrefix(prefix));
            body.put("uploaded", uploaded);
            return ResponseEntity.status(HttpStatus.CREATED).body(body);
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                    .body(Map.of("error", "Erro ao enviar ficheiro para o MinIO: " + e.getMessage()));
        }
    }

    @GetMapping("/download")
    public ResponseEntity<?> download(@RequestParam(name = "key") String key) {
        try {
            MinioStorageService.DownloadedObject downloaded = storageService.downloadObject(key);
            String encodedFileName = URLEncoder.encode(downloaded.fileName(), StandardCharsets.UTF_8)
                    .replace("+", "%20");
            return ResponseEntity.ok()
                    .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename*=UTF-8''" + encodedFileName)
                    .contentType(MediaType.parseMediaType(downloaded.contentType()))
                    .contentLength(downloaded.size())
                    .body(new InputStreamResource(downloaded.stream()));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND)
                    .body(Map.of("error", "Ficheiro não encontrado no MinIO: " + e.getMessage()));
        }
    }

    @DeleteMapping("/object")
    public ResponseEntity<?> delete(@RequestParam(name = "key") String key) {
        try {
            int deletedCount = storageService.deleteObjectOrFolder(key);
            return ResponseEntity.ok(Map.of("deletedKey", key, "count", deletedCount));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                    .body(Map.of("error", "Erro ao eliminar no MinIO: " + e.getMessage()));
        }
    }

    @PostMapping("/rename")
    public ResponseEntity<?> rename(@RequestBody Map<String, String> body) {
        try {
            String key = body.get("key");
            String newName = body.get("newName");
            storageService.renameEntry(key, newName);
            return ResponseEntity.ok(Map.of("status", "ok"));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        } catch (Exception e) {
            return ResponseEntity.status(500).body(Map.of("error", e.getMessage() != null ? e.getMessage() : "Erro ao renomear"));
        }
    }
}
