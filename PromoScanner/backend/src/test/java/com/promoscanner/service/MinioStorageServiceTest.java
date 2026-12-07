package com.promoscanner.service;

import com.promoscanner.dto.DriveEntryDTO;
import com.promoscanner.dto.DriveListResponseDTO;
import io.minio.BucketExistsArgs;
import io.minio.ListObjectsArgs;
import io.minio.MakeBucketArgs;
import io.minio.MinioClient;
import io.minio.PutObjectArgs;
import io.minio.RemoveObjectArgs;
import io.minio.Result;
import io.minio.messages.Item;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.mock.web.MockMultipartFile;

import java.nio.charset.StandardCharsets;
import java.time.ZonedDateTime;
import java.util.Collections;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class MinioStorageServiceTest {

    @Mock
    private MinioClient minioClient;

    private MinioStorageService service;

    @BeforeEach
    void setUp() {
        service = new MinioStorageService(
                minioClient,
                "http://localhost:9000",
                "promoscanner-drive",
                List.of("Cabazes", "Relatorios-Oficiais"));
    }

    @Test
    void sanitizePrefixRemovesTraversalAndNormalizesSlashes() {
        assertEquals("", service.sanitizePrefix(null));
        assertEquals("", service.sanitizePrefix("   "));
        assertEquals("Cabazes/W48/", service.sanitizePrefix("/Cabazes\\W48"));
        assertEquals("Cabazes/W48/", service.sanitizePrefix("../Cabazes//../W48/"));
    }

    @Test
    void sanitizeSegmentReplacesInvalidFileNameCharacters() {
        assertEquals("W48-Dados-Shopping.xlsx", service.sanitizeSegment("W48/Dados:Shopping.xlsx"));
        assertEquals("Pasta-Teste", service.sanitizeSegment("  ..Pasta*Teste  "));
    }

    @Test
    void ensureBucketCreatesBucketAndDefaultFoldersWhenMissing() throws Exception {
        when(minioClient.bucketExists(any(BucketExistsArgs.class))).thenReturn(false);
        when(minioClient.listObjects(any(ListObjectsArgs.class))).thenReturn(Collections.emptyList());

        service.ensureBucketAndDefaultFolders();

        verify(minioClient).makeBucket(any(MakeBucketArgs.class));
        verify(minioClient, times(2)).putObject(any(PutObjectArgs.class));
    }

    @Test
    @SuppressWarnings("unchecked")
    void listObjectsSeparatesFoldersAndFilesAndHidesKeepPlaceholders() throws Exception {
        when(minioClient.bucketExists(any(BucketExistsArgs.class))).thenReturn(true);

        Item folderItem = mock(Item.class);
        when(folderItem.objectName()).thenReturn("Cabazes/");
        when(folderItem.isDir()).thenReturn(true);

        Item keepItem = mock(Item.class);
        when(keepItem.objectName()).thenReturn(".keep");
        when(keepItem.isDir()).thenReturn(false);

        Item fileItem = mock(Item.class);
        when(fileItem.objectName()).thenReturn("W48.xlsx");
        when(fileItem.isDir()).thenReturn(false);
        when(fileItem.size()).thenReturn(2048L);
        when(fileItem.lastModified()).thenReturn(ZonedDateTime.parse("2026-12-07T17:00:00Z"));

        Result<Item> rFolder = mock(Result.class);
        when(rFolder.get()).thenReturn(folderItem);
        Result<Item> rKeep = mock(Result.class);
        when(rKeep.get()).thenReturn(keepItem);
        Result<Item> rFile = mock(Result.class);
        when(rFile.get()).thenReturn(fileItem);

        when(minioClient.listObjects(any(ListObjectsArgs.class)))
                .thenReturn(List.of(rFile))
                .thenReturn(List.of(rFolder, rKeep, rFile));

        DriveListResponseDTO response = service.listObjects("");

        assertEquals("promoscanner-drive", response.getBucket());
        assertEquals(1, response.getFolders().size());
        assertEquals("Cabazes", response.getFolders().get(0).getName());
        assertEquals(1, response.getFiles().size());
        assertEquals("W48.xlsx", response.getFiles().get(0).getName());
        assertEquals(2048L, response.getFiles().get(0).getSize());
    }

    @Test
    void uploadFileStoresObjectUnderSanitizedPrefix() throws Exception {
        when(minioClient.bucketExists(any(BucketExistsArgs.class))).thenReturn(true);
        Item existing = mock(Item.class);
        @SuppressWarnings("unchecked")
        Result<Item> existingRes = mock(Result.class);
        when(minioClient.listObjects(any(ListObjectsArgs.class))).thenReturn(List.of(existingRes));

        MockMultipartFile file = new MockMultipartFile(
                "files",
                "W48 2026 Dados Shopping.xlsx",
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                "conteudo-teste".getBytes(StandardCharsets.UTF_8));

        DriveEntryDTO entry = service.uploadFile("Relatorios-Oficiais", file, "admin");

        assertEquals("W48 2026 Dados Shopping.xlsx", entry.getName());
        assertEquals("Relatorios-Oficiais/W48 2026 Dados Shopping.xlsx", entry.getKey());
        assertEquals("file", entry.getType());
        verify(minioClient).putObject(any(PutObjectArgs.class));
    }

    @Test
    void deleteSingleFileCallsRemoveObject() throws Exception {
        when(minioClient.bucketExists(any(BucketExistsArgs.class))).thenReturn(true);
        @SuppressWarnings("unchecked")
        Result<Item> existingRes = mock(Result.class);
        when(minioClient.listObjects(any(ListObjectsArgs.class))).thenReturn(List.of(existingRes));

        int count = service.deleteObjectOrFolder("Cabazes/W48.xlsx");

        assertEquals(1, count);
        verify(minioClient).removeObject(any(RemoveObjectArgs.class));
    }
}
