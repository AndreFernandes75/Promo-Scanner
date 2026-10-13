#!/bin/bash
mkdir -p /root/backups
echo '0 */6 * * * root docker exec postgres_pingodoce pg_dump -U postgres pingodoce | gzip > /root/backups/pingodoce_\$(date +\%Y\%m\%d_\%H\%M).sql.gz' > /etc/cron.d/postgres_backup
chmod 0644 /etc/cron.d/postgres_backup
service cron reload
