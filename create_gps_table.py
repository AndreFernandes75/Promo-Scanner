import subprocess

sql = """
CREATE TABLE IF NOT EXISTS shoppers_gps_logs (
    id SERIAL PRIMARY KEY,
    username VARCHAR(255) NOT NULL,
    action_type VARCHAR(255) NOT NULL,
    latitude DOUBLE PRECISION NOT NULL,
    longitude DOUBLE PRECISION NOT NULL,
    accuracy DOUBLE PRECISION,
    recorded_at TIMESTAMP NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
"""

cmd = [
    "ssh",
    "-o", "StrictHostKeyChecking=no",
    "root@165.227.173.57",
    f"docker exec -i postgres_pingodoce psql -U postgres -d pingodoce -c \"{sql}\""
]

res = subprocess.run(cmd, capture_output=True, text=True)
print("DB Creation Output:", res.stdout, res.stderr)
