package com.promoscanner.dto;

public class DriveEntryDTO {

    private String name;
    private String key;
    private String type; // "folder" or "file"
    private long size;
    private String lastModified;

    public DriveEntryDTO() {}

    public DriveEntryDTO(String name, String key, String type, long size, String lastModified) {
        this.name = name;
        this.key = key;
        this.type = type;
        this.size = size;
        this.lastModified = lastModified;
    }

    public String getName() { return name; }
    public void setName(String name) { this.name = name; }

    public String getKey() { return key; }
    public void setKey(String key) { this.key = key; }

    public String getType() { return type; }
    public void setType(String type) { this.type = type; }

    public long getSize() { return size; }
    public void setSize(long size) { this.size = size; }

    public String getLastModified() { return lastModified; }
    public void setLastModified(String lastModified) { this.lastModified = lastModified; }
}
