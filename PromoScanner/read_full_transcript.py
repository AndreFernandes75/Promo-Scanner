import os
import json

transcript_path = r"C:\Users\gonca\.gemini\antigravity\brain\1502b5eb-4fa2-4048-87d3-98eb1fcaa045\.system_generated\logs\transcript_full.jsonl"
if os.path.exists(transcript_path):
    with open(transcript_path, 'r', encoding='utf-8') as f:
        lines = f.readlines()
        
    found_idx = -1
    for idx in range(len(lines)-1, -1, -1):
        if "assembleRelease" in lines[idx]:
            found_idx = idx
            break
            
    if found_idx != -1:
        print(f"Found match at line {found_idx}")
        try:
            data = json.loads(lines[found_idx])
            content = data.get("content", "")
            # Or check tool output/messages
            if not content and "tool_calls" in data:
                content = str(data["tool_calls"])
            
            # Print the tail of content
            pos = content.find("assembleRelease")
            sub_content = content[pos:]
            print("\n--- GRADLE LOG END ---")
            print(sub_content[-4000:])
        except Exception as e:
            print(f"Error parsing match: {e}")
            # print raw line tail
            print(lines[found_idx][-2000:])
    else:
        print("assembleRelease not found in any line of transcript.")
else:
    print("Transcript file does not exist.")
