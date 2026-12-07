package com.promoscanner.controller;

import com.promoscanner.dto.DriveEntryDTO;
import com.promoscanner.dto.DriveListResponseDTO;
import com.promoscanner.service.MinioStorageService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.util.List;

import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@ExtendWith(MockitoExtension.class)
class DriveControllerTest {

    @Mock
    private MinioStorageService storageService;

    private MockMvc mockMvc;

    @BeforeEach
    void setUp() {
        mockMvc = MockMvcBuilders.standaloneSetup(new DriveController(storageService)).build();
    }

    @Test
    void healthReturnsUpWhenMinioIsReachable() throws Exception {
        when(storageService.getEndpoint()).thenReturn("http://localhost:9000");
        when(storageService.getBucket()).thenReturn("promoscanner-drive");

        mockMvc.perform(get("/api/drive/health"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("UP"))
                .andExpect(jsonPath("$.bucket").value("promoscanner-drive"));
    }

    @Test
    void listReturnsFoldersAndFiles() throws Exception {
        DriveListResponseDTO dto = new DriveListResponseDTO(
                "promoscanner-drive",
                "",
                List.of(new DriveEntryDTO("Cabazes", "Cabazes/", "folder", 0L, null)),
                List.of(new DriveEntryDTO("W48.xlsx", "W48.xlsx", "file", 1024L, "2026-12-07T17:00:00Z")));
        when(storageService.listObjects("")).thenReturn(dto);

        mockMvc.perform(get("/api/drive/list"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.bucket").value("promoscanner-drive"))
                .andExpect(jsonPath("$.folders[0].name").value("Cabazes"))
                .andExpect(jsonPath("$.files[0].name").value("W48.xlsx"));
    }

    @Test
    void createFolderReturns201() throws Exception {
        when(storageService.createFolder(eq("Cabazes/"), eq("W49"), anyString()))
                .thenReturn(new DriveEntryDTO("W49", "Cabazes/W49/", "folder", 0L, null));

        mockMvc.perform(post("/api/drive/folder")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"prefix\":\"Cabazes/\",\"name\":\"W49\"}"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.key").value("Cabazes/W49/"));
    }

    @Test
    void uploadFilesReturns201WithMetadata() throws Exception {
        when(storageService.getBucket()).thenReturn("promoscanner-drive");
        when(storageService.sanitizePrefix("Cabazes/")).thenReturn("Cabazes/");
        when(storageService.uploadFile(eq("Cabazes/"), any(), anyString()))
                .thenReturn(new DriveEntryDTO("teste.xlsx", "Cabazes/teste.xlsx", "file", 5L, "2026-12-07T17:00:00Z"));

        MockMultipartFile file = new MockMultipartFile(
                "files", "teste.xlsx", "application/octet-stream", "hello".getBytes(StandardCharsets.UTF_8));

        mockMvc.perform(multipart("/api/drive/upload").file(file).param("prefix", "Cabazes/"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.uploaded[0].key").value("Cabazes/teste.xlsx"));
    }

    @Test
    void downloadStreamsFileContent() throws Exception {
        byte[] content = "excel-data".getBytes(StandardCharsets.UTF_8);
        when(storageService.downloadObject("Cabazes/teste.xlsx"))
                .thenReturn(new MinioStorageService.DownloadedObject(
                        new ByteArrayInputStream(content), "teste.xlsx", "application/octet-stream", content.length));

        mockMvc.perform(get("/api/drive/download").param("key", "Cabazes/teste.xlsx"))
                .andExpect(status().isOk())
                .andExpect(header().string("Content-Disposition", org.hamcrest.Matchers.containsString("teste.xlsx")))
                .andExpect(content().bytes(content));
    }

    @Test
    void deleteReturnsDeletedCount() throws Exception {
        when(storageService.deleteObjectOrFolder("Cabazes/teste.xlsx")).thenReturn(1);

        mockMvc.perform(delete("/api/drive/object").param("key", "Cabazes/teste.xlsx"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.count").value(1));
    }
}
