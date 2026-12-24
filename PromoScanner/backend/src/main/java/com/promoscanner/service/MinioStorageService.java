package com.promoscanner.service;

import com.promoscanner.dto.DriveEntryDTO;
import com.promoscanner.dto.DriveListResponseDTO;
import io.minio.BucketExistsArgs;
import io.minio.CopyObjectArgs;
import io.minio.CopySource;
import io.minio.GetObjectArgs;
import io.minio.ListObjectsArgs;
import io.minio.MakeBucketArgs;
import io.minio.MinioClient;
import io.minio.PutObjectArgs;
import io.minio.RemoveObjectArgs;
import io.minio.RemoveObjectsArgs;
import io.minio.Result;
import io.minio.StatObjectArgs;
import io.minio.StatObjectResponse;
import io.minio.messages.DeleteError;
import io.minio.messages.DeleteObject;
import io.minio.messages.Item;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

import java.io.ByteArrayInputStream;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

@Service
public class MinioStorageService {

    public record DownloadedObject(InputStream stream, String fileName, String contentType, long size) {}

    private final String endpoint;
    private final String accessKey;
    private final String secretKey;
    private final String bucket;
    private final List<String> defaultFolders;

    private volatile MinioClient minioClient;
    private volatile boolean bucketInitialized = false;

    @Autowired
    public MinioStorageService(
            @Value("${app.minio.endpoint:http://localhost:9000}") String endpoint,
            @Value("${app.minio.access-key:minioadmin}") String accessKey,
            @Value("${app.minio.secret-key:minioadmin123}") String secretKey,
            @Value("${app.minio.bucket:promoscanner-drive}") String bucket,
            @Value("${app.minio.default-folders:Cabazes,Relatorios-Oficiais,Relacoes-Insignias,Uploads-Cliente}") String defaultFoldersCsv) {
        this.endpoint = endpoint;
        this.accessKey = accessKey;
        this.secretKey = secretKey;
        this.bucket = bucket;
        this.defaultFolders = Arrays.stream(defaultFoldersCsv.split(","))
                .map(String::trim)
                .filter(s -> !s.isEmpty())
                .toList();
    }

    // Package-private constructor for unit tests with a mocked MinioClient
    MinioStorageService(MinioClient minioClient, String endpoint, String bucket, List<String> defaultFolders) {
        this.minioClient = minioClient;
        this.endpoint = endpoint;
        this.accessKey = "";
        this.secretKey = "";
        this.bucket = bucket;
        this.defaultFolders = defaultFolders != null ? defaultFolders : List.of();
    }

    private MinioClient getClient() {
        if (minioClient == null) {
            synchronized (this) {
                if (minioClient == null) {
                    minioClient = MinioClient.builder()
                            .endpoint(endpoint)
                            .credentials(accessKey, secretKey)
                            .build();
                }
            }
        }
        return minioClient;
    }

    public String getBucket() {
        return bucket;
    }

    public String getEndpoint() {
        return endpoint;
    }

    public String sanitizePrefix(String rawPrefix) {
        if (rawPrefix == null || rawPrefix.isBlank()) {
            return "";
        }
        String clean = rawPrefix.replace("\\", "/")
                .replace("..", "");
        while (clean.contains("//")) {
            clean = clean.replace("//", "/");
        }
        clean = clean.replaceAll("^/+", "");
        if (!clean.isEmpty() && !clean.endsWith("/")) {
            clean = clean + "/";
        }
        return clean;
    }

    public String sanitizeSegment(String rawName) {
        if (rawName == null) {
            return "";
        }
        return rawName.trim()
                .replace("..", "")
                .replaceAll("[\\\\/:*?\"<>|]+", "-");
    }

    public String sanitizeKey(String rawKey) {
        if (rawKey == null || rawKey.isBlank()) {
            return "";
        }
        String clean = rawKey.replace("\\", "/")
                .replace("..", "");
        while (clean.contains("//")) {
            clean = clean.replace("//", "/");
        }
        return clean.replaceAll("^/+", "");
    }

    public synchronized void ensureBucketAndDefaultFolders() throws Exception {
        if (bucketInitialized) {
            return;
        }
        MinioClient client = getClient();
        boolean exists = client.bucketExists(BucketExistsArgs.builder().bucket(bucket).build());
        boolean created = false;
        if (!exists) {
            client.makeBucket(MakeBucketArgs.builder().bucket(bucket).build());
            created = true;
        }

        boolean isEmpty = true;
        Iterable<Result<Item>> probe = client.listObjects(
                ListObjectsArgs.builder().bucket(bucket).maxKeys(1).build());
        if (probe.iterator().hasNext()) {
            isEmpty = false;
        }

        if (created || isEmpty) {
            for (String folder : defaultFolders) {
                String cleanFolder = sanitizeSegment(folder);
                if (!cleanFolder.isEmpty()) {
                    client.putObject(PutObjectArgs.builder()
                            .bucket(bucket)
                            .object(cleanFolder + "/.keep")
                            .stream(new ByteArrayInputStream(new byte[0]), 0, -1)
                            .contentType("application/octet-stream")
                            .build());
                }
            }
        }
        bucketInitialized = true;
    }

    public DriveListResponseDTO listObjects(String rawPrefix) throws Exception {
        ensureBucketAndDefaultFolders();
        String prefix = sanitizePrefix(rawPrefix);
        MinioClient client = getClient();

        Iterable<Result<Item>> results = client.listObjects(
                ListObjectsArgs.builder()
                        .bucket(bucket)
                        .prefix(prefix)
                        .delimiter("/")
                        .recursive(false)
                        .build());

        List<DriveEntryDTO> folders = new ArrayList<>();
        List<DriveEntryDTO> files = new ArrayList<>();

        for (Result<Item> result : results) {
            Item item = result.get();
            String objectName = item.objectName();
            if (objectName == null || objectName.equals(prefix)) {
                continue;
            }
            if (item.isDir()) {
                String name = objectName.substring(prefix.length()).replaceAll("/$", "");
                if (!name.isEmpty()) {
                    folders.add(new DriveEntryDTO(name, objectName, "folder", 0L, null));
                }
            } else {
                if (objectName.endsWith("/.keep") || objectName.equals(".keep")) {
                    continue;
                }
                String name = objectName.substring(prefix.length());
                String lastMod = item.lastModified() != null ? item.lastModified().toInstant().toString() : null;
                files.add(new DriveEntryDTO(name, objectName, "file", item.size(), lastMod));
            }
        }

        folders.sort(Comparator.comparing(DriveEntryDTO::getName, String.CASE_INSENSITIVE_ORDER));
        files.sort(Comparator.comparing(
                (DriveEntryDTO f) -> f.getLastModified() != null ? f.getLastModified() : "",
                Comparator.reverseOrder()));

        return new DriveListResponseDTO(bucket, prefix, folders, files);
    }

    public DriveEntryDTO createFolder(String rawPrefix, String rawName, String createdBy) throws Exception {
        ensureBucketAndDefaultFolders();
        String prefix = sanitizePrefix(rawPrefix);
        String folderName = sanitizeSegment(rawName);
        if (folderName.isEmpty()) {
            throw new IllegalArgumentException("Nome de pasta inválido.");
        }

        String folderKey = prefix + folderName + "/";
        Map<String, String> metadata = new HashMap<>();
        metadata.put("created-by", cleanAsciiHeader(createdBy));

        getClient().putObject(PutObjectArgs.builder()
                .bucket(bucket)
                .object(folderKey + ".keep")
                .stream(new ByteArrayInputStream(new byte[0]), 0, -1)
                .contentType("application/octet-stream")
                .userMetadata(metadata)
                .build());

        return new DriveEntryDTO(folderName, folderKey, "folder", 0L, null);
    }

    public DriveEntryDTO uploadFile(String rawPrefix, MultipartFile file, String uploadedBy) throws Exception {
        ensureBucketAndDefaultFolders();
        String prefix = sanitizePrefix(rawPrefix);
        String originalName = file.getOriginalFilename();
        String safeName = sanitizeSegment(originalName);
        if (safeName.isEmpty()) {
            safeName = "ficheiro-" + System.currentTimeMillis();
        }
        String key = prefix + safeName;
        String contentType = file.getContentType() != null ? file.getContentType() : "application/octet-stream";

        Map<String, String> metadata = new HashMap<>();
        metadata.put("uploaded-by", cleanAsciiHeader(uploadedBy));

        try (InputStream in = file.getInputStream()) {
            getClient().putObject(PutObjectArgs.builder()
                    .bucket(bucket)
                    .object(key)
                    .stream(in, file.getSize(), -1)
                    .contentType(contentType)
                    .userMetadata(metadata)
                    .build());
        }

        return new DriveEntryDTO(safeName, key, "file", file.getSize(), java.time.Instant.now().toString());
    }

    public DownloadedObject downloadObject(String rawKey) throws Exception {
        ensureBucketAndDefaultFolders();
        String key = sanitizeKey(rawKey);
        if (key.isEmpty() || key.endsWith("/")) {
            throw new IllegalArgumentException("Chave de ficheiro inválida.");
        }

        MinioClient client = getClient();
        StatObjectResponse stat = client.statObject(
                StatObjectArgs.builder().bucket(bucket).object(key).build());
        InputStream stream = client.getObject(
                GetObjectArgs.builder().bucket(bucket).object(key).build());

        int slashIdx = key.lastIndexOf('/');
        String fileName = slashIdx >= 0 ? key.substring(slashIdx + 1) : key;
        String contentType = stat.contentType() != null ? stat.contentType() : "application/octet-stream";

        return new DownloadedObject(stream, fileName, contentType, stat.size());
    }

    /**
     * Helper para outros serviços Spring Boot (ex.: importação de cabazes Excel)
     * lerem diretamente os bytes de qualquer ficheiro submetido no MinIO.
     */
    public byte[] readObjectBytes(String rawKey) throws Exception {
        DownloadedObject downloaded = downloadObject(rawKey);
        try (InputStream in = downloaded.stream()) {
            return in.readAllBytes();
        }
    }

    /**
     * Grava bytes diretamente numa chave do bucket (ex.: ficheiros .xlsx versionados).
     */
    public void uploadBytes(String rawKey, byte[] data, String contentType) throws Exception {
        ensureBucketAndDefaultFolders();
        String key = sanitizeKey(rawKey);
        if (key.isEmpty() || key.endsWith("/")) {
            throw new IllegalArgumentException("Chave de destino inválida.");
        }
        try (InputStream in = new ByteArrayInputStream(data)) {
            getClient().putObject(PutObjectArgs.builder()
                    .bucket(bucket)
                    .object(key)
                    .stream(in, data.length, -1)
                    .contentType(contentType != null ? contentType : "application/octet-stream")
                    .build());
        }
    }

    /**
     * Copia um objeto dentro do mesmo bucket (ex.: staging -> publicado / historico).
     */
    public void copyObject(String rawSourceKey, String rawTargetKey) throws Exception {
        ensureBucketAndDefaultFolders();
        String sourceKey = sanitizeKey(rawSourceKey);
        String targetKey = sanitizeKey(rawTargetKey);
        if (sourceKey.isEmpty() || sourceKey.endsWith("/") || targetKey.isEmpty() || targetKey.endsWith("/")) {
            throw new IllegalArgumentException("Chave de origem ou destino inválida.");
        }
        getClient().copyObject(CopyObjectArgs.builder()
                .bucket(bucket)
                .object(targetKey)
                .source(CopySource.builder().bucket(bucket).object(sourceKey).build())
                .build());
    }

    /**
     * Devolve metadados de um objeto (ou null se não existir).
     */
    public DriveEntryDTO statObjectOrNull(String rawKey) throws Exception {
        ensureBucketAndDefaultFolders();
        String key = sanitizeKey(rawKey);
        if (key.isEmpty() || key.endsWith("/")) {
            return null;
        }
        try {
            StatObjectResponse stat = getClient().statObject(
                    StatObjectArgs.builder().bucket(bucket).object(key).build());
            int slashIdx = key.lastIndexOf('/');
            String fileName = slashIdx >= 0 ? key.substring(slashIdx + 1) : key;
            String lastMod = stat.lastModified() != null ? stat.lastModified().toInstant().toString() : null;
            return new DriveEntryDTO(fileName, key, "file", stat.size(), lastMod);
        } catch (Exception e) {
            return null;
        }
    }

    public int deleteObjectOrFolder(String rawKey) throws Exception {
        ensureBucketAndDefaultFolders();
        String key = sanitizeKey(rawKey);
        if (key.isEmpty()) {
            throw new IllegalArgumentException("Chave inválida.");
        }

        MinioClient client = getClient();
        if (key.endsWith("/")) {
            List<DeleteObject> toDelete = new ArrayList<>();
            Iterable<Result<Item>> items = client.listObjects(
                    ListObjectsArgs.builder().bucket(bucket).prefix(key).recursive(true).build());
            for (Result<Item> r : items) {
                toDelete.add(new DeleteObject(r.get().objectName()));
            }
            if (!toDelete.isEmpty()) {
                Iterable<Result<DeleteError>> errors = client.removeObjects(
                        RemoveObjectsArgs.builder().bucket(bucket).objects(toDelete).build());
                for (Result<DeleteError> err : errors) {
                    DeleteError de = err.get();
                    throw new IllegalStateException("Erro ao remover objeto " + de.objectName() + ": " + de.message());
                }
            }
            return toDelete.size();
        }

        client.removeObject(RemoveObjectArgs.builder().bucket(bucket).object(key).build());
        return 1;
    }

    private String cleanAsciiHeader(String input) {
        if (input == null || input.isBlank()) {
            return "backoffice";
        }
        return input.replaceAll("[^\\x20-\\x7E]", "");
    }

    public void renameEntry(String oldKey, String newName) throws Exception {
        if (oldKey == null || oldKey.isBlank()) {
            throw new IllegalArgumentException("Key de origem inválida.");
        }
        String cleanName = newName == null ? "" : newName.trim().replace("/", "").replace("\\", "");
        if (cleanName.isEmpty() || cleanName.equals(".") || cleanName.equals("..")) {
            throw new IllegalArgumentException("Novo nome inválido.");
        }
        MinioClient client = getClient();
        boolean isFolder = oldKey.endsWith("/");
        if (isFolder) {
            String trimmed = oldKey.substring(0, oldKey.length() - 1);
            int lastSlash = trimmed.lastIndexOf('/');
            String parent = lastSlash >= 0 ? trimmed.substring(0, lastSlash + 1) : "";
            String newPrefix = parent + cleanName + "/";
            if (newPrefix.equals(oldKey)) {
                return;
            }
            List<String> keysToMove = new ArrayList<>();
            Iterable<Result<Item>> results = client.listObjects(
                    ListObjectsArgs.builder().bucket(bucket).prefix(oldKey).recursive(true).build());
            for (Result<Item> r : results) {
                keysToMove.add(r.get().objectName());
            }
            if (keysToMove.isEmpty()) {
                // Pasta vazia sem marcador explícito: cria novo marcador
                client.putObject(PutObjectArgs.builder()
                        .bucket(bucket)
                        .object(newPrefix + ".keep")
                        .stream(new ByteArrayInputStream(new byte[0]), 0, -1)
                        .build());
                return;
            }
            for (String srcKey : keysToMove) {
                String dstKey = newPrefix + srcKey.substring(oldKey.length());
                client.copyObject(CopyObjectArgs.builder()
                        .bucket(bucket)
                        .object(dstKey)
                        .source(CopySource.builder().bucket(bucket).object(srcKey).build())
                        .build());
            }
            for (String srcKey : keysToMove) {
                client.removeObject(RemoveObjectArgs.builder().bucket(bucket).object(srcKey).build());
            }
        } else {
            int lastSlash = oldKey.lastIndexOf('/');
            String parent = lastSlash >= 0 ? oldKey.substring(0, lastSlash + 1) : "";
            String newKey = parent + cleanName;
            if (newKey.equals(oldKey)) {
                return;
            }
            client.copyObject(CopyObjectArgs.builder()
                    .bucket(bucket)
                    .object(newKey)
                    .source(CopySource.builder().bucket(bucket).object(oldKey).build())
                    .build());
            client.removeObject(RemoveObjectArgs.builder().bucket(bucket).object(oldKey).build());
        }
    }
}
