import os

log_path = r"C:\Users\gonca\.gemini\antigravity\brain\1502b5eb-4fa2-4048-87d3-98eb1fcaa045\.system_generated\tasks\task-4925.log"
if os.path.exists(log_path):
    with open(log_path, 'r', encoding='utf-8', errors='ignore') as f:
        print(f.read().encode('ascii', errors='ignore').decode('ascii'))
else:
    print(f"Log file {log_path} does not exist.")
