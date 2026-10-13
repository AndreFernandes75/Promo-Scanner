#!/bin/bash
mkdir -p /root/backups
cat << 'EOF' > /root/backup_script.sh
#!/bin/bash
docker exec postgres_pingodoce pg_dump -U postgres pingodoce | gzip > "/root/backups/pingodoce_$(date +%Y%m%d_%H%M).sql.gz"
# Keep only last 28 backups (7 days)
find /root/backups -type f -name "*.sql.gz" -mtime +7 -delete
EOF
chmod +x /root/backup_script.sh

cat << 'EOF' > /etc/cron.d/postgres_backup
0 */6 * * * root /root/backup_script.sh
EOF
chmod 0644 /etc/cron.d/postgres_backup
systemctl restart cron || service cron restart
