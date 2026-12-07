package com.promoscanner.dto;

import java.util.List;

public class DriveListResponseDTO {

    private String bucket;
    private String prefix;
    private List<DriveEntryDTO> folders;
    private List<DriveEntryDTO> files;

    public DriveListResponseDTO() {}

    public DriveListResponseDTO(String bucket, String prefix, List<DriveEntryDTO> folders, List<DriveEntryDTO> files) {
        this.bucket = bucket;
        this.prefix = prefix;
        this.folders = folders;
        this.files = files;
    }

    public String getBucket() { return bucket; }
    public void setBucket(String bucket) { this.bucket = bucket; }

    public String getPrefix() { return prefix; }
    public void setPrefix(String prefix) { this.prefix = prefix; }

    public List<DriveEntryDTO> getFolders() { return folders; }
    public void setFolders(List<DriveEntryDTO> folders) { this.folders = folders; }

    public List<DriveEntryDTO> getFiles() { return files; }
    public void setFiles(List<DriveEntryDTO> files) { this.files = files; }
}
