import subprocess

# Read controller
cmd = [
    "ssh",
    "-o", "StrictHostKeyChecking=no",
    "root@165.227.173.57",
    "cat /home/app/backend/src/main/java/com/promoscanner/controller/CabazSemanalController.java"
]
res = subprocess.run(cmd, capture_output=True, text=True)
content = res.stdout

new_endpoint = """
    @PostMapping("/gps-logs")
    public ResponseEntity<Map<String, Object>> syncGpsLogs(@RequestBody List<Map<String, Object>> logs, Principal principal) {
        String username = principal != null ? principal.getName() : "desconhecido";
        int count = 0;
        for (Map<String, Object> log : logs) {
            try {
                String actionType = (String) log.get("action_type");
                Double lat = ((Number) log.get("latitude")).doubleValue();
                Double lng = ((Number) log.get("longitude")).doubleValue();
                Double acc = log.get("accuracy") != null ? ((Number) log.get("accuracy")).doubleValue() : null;
                String recordedAtStr = (String) log.get("recorded_at");
                
                String sql = "INSERT INTO shoppers_gps_logs (username, action_type, latitude, longitude, accuracy, recorded_at) VALUES (?, ?, ?, ?, ?, ?::timestamp)";
                jdbcTemplate.update(sql, username, actionType, lat, lng, acc, recordedAtStr);
                count++;
            } catch (Exception e) {
                e.printStackTrace();
            }
        }
        Map<String, Object> response = new HashMap<>();
        response.put("success", true);
        response.put("count", count);
        return ResponseEntity.ok(response);
    }
"""

if '@PostMapping("/gps-logs")' not in content:
    # Insert before the last brace
    last_brace_idx = content.rfind('}')
    if last_brace_idx != -1:
        content = content[:last_brace_idx] + new_endpoint + "\n}\n"

with open('CabazSemanalController.java', 'w', encoding='utf-8') as f:
    f.write(content)

# Scp back
cmd_scp = [
    "scp",
    "-o", "StrictHostKeyChecking=no",
    "CabazSemanalController.java",
    "root@165.227.173.57:/home/app/backend/src/main/java/com/promoscanner/controller/CabazSemanalController.java"
]
subprocess.run(cmd_scp)

# Restart container
cmd_restart = [
    "ssh",
    "-o", "StrictHostKeyChecking=no",
    "root@165.227.173.57",
    "cd /home/app/backend && mvn clean package -DskipTests && docker cp target/demo-0.0.1-SNAPSHOT.jar spring_pingodoce:/app.jar && docker restart spring_pingodoce"
]
res_restart = subprocess.run(cmd_restart, capture_output=True, text=True)
print("Restart Output:", res_restart.stdout)
