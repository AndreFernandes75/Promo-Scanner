import os

log_path = r"C:\Users\gonca\.gemini\antigravity\brain\1502b5eb-4fa2-4048-87d3-98eb1fcaa045\.system_generated\tasks\task-4582.log"
if os.path.exists(log_path):
    with open(log_path, 'r', encoding='utf-8', errors='ignore') as f:
        lines = f.readlines()
        
    print(f"Total lines in log: {len(lines)}")
    
    # Print the last 100 lines to find the immediate cause
    print("\n--- LAST 100 LINES ---")
    for line in lines[-100:]:
        print(line.strip().encode('ascii', errors='ignore').decode('ascii'))
        
    # Search for lines containing "FAILED" or "error" or "Exception"
    print("\n--- ERROR SECTIONS ---")
    for idx, line in enumerate(lines):
        if any(w in line for w in ["FAILED", "error:", "Exception", "failed", "Error"]):
            # Print a window of lines around the match
            start = max(0, idx - 3)
            end = min(len(lines), idx + 8)
            print(f"\n--- Line {idx} ---")
            for i in range(start, end):
                print(f"{i}: {lines[i].strip().encode('ascii', errors='ignore').decode('ascii')}")
else:
    print(f"Log file {log_path} does not exist.")
