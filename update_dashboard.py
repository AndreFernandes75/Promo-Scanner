import subprocess

cmd = [
    "ssh",
    "-o", "StrictHostKeyChecking=no",
    "root@165.227.173.57",
    "cat /home/app/backend/src/main/java/com/promoscanner/controller/CabazSemanalController.java"
]
res = subprocess.run(cmd, capture_output=True, text=True)
content = res.stdout

new_endpoint = """
    @GetMapping(value = "/gps-dashboard", produces = "text/html")
    public String getGpsDashboard() {
        String sql = "SELECT * FROM shoppers_gps_logs ORDER BY recorded_at DESC LIMIT 500";
        List<Map<String, Object>> logs = jdbcTemplate.queryForList(sql);
        
        StringBuilder html = new StringBuilder();
        html.append("<html><head><title>GPS Dashboard</title>");
        html.append("<style>body{font-family: Arial, sans-serif; margin:20px;} table{border-collapse: collapse; width: 100%;} th, td{border: 1px solid #ddd; padding: 8px;} th{background-color: #f2f2f2;} tr:nth-child(even){background-color: #f9f9f9;} a{color: #2196F3; text-decoration: none;} a:hover{text-decoration: underline;}</style>");
        html.append("</head><body>");
        html.append("<h2>Dashboard de Localizações (GPS)</h2>");
        html.append("<table><tr><th>ID</th><th>Shopper</th><th>Ação</th><th>Data/Hora (App)</th><th>Latitude</th><th>Longitude</th><th>Mapa</th></tr>");
        
        for (Map<String, Object> log : logs) {
            String lat = String.valueOf(log.get("latitude"));
            String lng = String.valueOf(log.get("longitude"));
            String mapLink = "https://www.google.com/maps/search/?api=1&query=" + lat + "," + lng;
            
            html.append("<tr>")
                .append("<td>").append(log.get("id")).append("</td>")
                .append("<td>").append(log.get("username")).append("</td>")
                .append("<td>").append(log.get("action_type")).append("</td>")
                .append("<td>").append(log.get("recorded_at")).append("</td>")
                .append("<td>").append(lat).append("</td>")
                .append("<td>").append(lng).append("</td>")
                .append("<td><a href='").append(mapLink).append("' target='_blank'>Ver no Mapa</a></td>")
                .append("</tr>");
        }
        
        html.append("</table></body></html>");
        return html.toString();
    }
"""

if '@GetMapping(value = "/gps-dashboard"' not in content:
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
