import subprocess

cmd_auth = [
    "ssh",
    "-o", "StrictHostKeyChecking=no",
    "root@165.227.173.57",
    "cat /home/app/backend/src/main/java/com/promoscanner/controller/AuthController.java"
]
res_auth = subprocess.run(cmd_auth, capture_output=True, text=True)
auth_content = res_auth.stdout

new_endpoint = """
    @GetMapping(value = "/gps-logs-json", produces = "application/json")
    public ResponseEntity<java.util.List<Map<String, Object>>> getGpsLogsJson() {
        String sql = "SELECT id, username, action_type, latitude, longitude, to_char(recorded_at, 'DD/MM/YYYY HH24:MI:SS') as data_hora FROM shoppers_gps_logs ORDER BY recorded_at DESC LIMIT 500";
        java.util.List<Map<String, Object>> logs = jdbcTemplate.queryForList(sql);
        return ResponseEntity.ok(logs);
    }
"""

if '@GetMapping(value = "/gps-logs-json"' not in auth_content:
    last_brace_idx = auth_content.rfind('}')
    if last_brace_idx != -1:
        auth_content = auth_content[:last_brace_idx] + new_endpoint + "\n}\n"

with open('AuthController.java', 'w', encoding='utf-8') as f:
    f.write(auth_content)
subprocess.run(["scp", "-o", "StrictHostKeyChecking=no", "AuthController.java", "root@165.227.173.57:/home/app/backend/src/main/java/com/promoscanner/controller/AuthController.java"])

cmd_restart = [
    "ssh",
    "-o", "StrictHostKeyChecking=no",
    "root@165.227.173.57",
    "cd /home/app/backend && mvn clean package -DskipTests && docker cp target/demo-0.0.1-SNAPSHOT.jar spring_pingodoce:/app.jar && docker restart spring_pingodoce"
]
subprocess.run(cmd_restart)
print("Added JSON endpoint")
