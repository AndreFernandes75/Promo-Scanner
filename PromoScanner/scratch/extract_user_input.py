import json
import os

transcript_path = r"C:\Users\gonca\.gemini\antigravity\brain\33c05d4d-14e5-4e27-ba73-c932dd3bfa94\.system_generated\logs\transcript_full.jsonl"
if not os.path.exists(transcript_path):
    transcript_path = r"C:\Users\gonca\.gemini\antigravity\brain\33c05d4d-14e5-4e27-ba73-c932dd3bfa94\.system_generated\logs\transcript.jsonl"

user_inputs = []
with open(transcript_path, "r", encoding="utf-8") as f:
    for line in f:
        line = line.strip()
        if not line:
            continue
        try:
            step = json.loads(line)
            if step.get("type") == "USER_INPUT":
                content = step.get("content", "")
                if "Aqui tens uma lisya de marca shopping" in content:
                    user_inputs.append(content)
        except Exception as e:
            continue

print(f"Found {len(user_inputs)} matching user inputs.")
if user_inputs:
    content = user_inputs[-1]
    with open(r"C:\Users\gonca\Desktop\site\Promo-Scanner\PromoScanner\scratch\full_user_input.txt", "w", encoding="utf-8") as out:
        out.write(content)
    print("Saved full user input to full_user_input.txt. Total length:", len(content))
