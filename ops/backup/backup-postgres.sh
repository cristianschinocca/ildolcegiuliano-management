#!/bin/sh
set -eu
umask 077

backup_dir=/var/backups/ildolcegiuliano/postgres
service=ildolcegiuliano-management_postgres
recipients=/etc/ildolcegiuliano-backup/recipients.txt
install -d -m 700 "$backup_dir"
containers=$(docker ps -q --filter "label=com.docker.swarm.service.name=$service")
if [ "$(printf '%s\n' "$containers" | sed '/^$/d' | wc -l)" -ne 1 ]; then
  echo 'Se esperaba un único contenedor de PostgreSQL activo.' >&2
  exit 1
fi
tmp=$(mktemp "$backup_dir/.postgres-XXXXXXXX.tmp")
encrypted_tmp=$(mktemp "$backup_dir/.postgres-encrypted-XXXXXXXX.tmp")
trap 'rm -f "$tmp" "$encrypted_tmp"' EXIT HUP INT TERM
docker exec "$containers" pg_dump -U postgres -Fc -d ildolce > "$tmp"
docker exec -i "$containers" pg_restore --list < "$tmp" > /dev/null
test -s "$recipients"
age -R "$recipients" -o "$encrypted_tmp" "$tmp"
backup="$backup_dir/postgres-$(date -u +%Y%m%dT%H%M%SZ).dump.age"
mv "$encrypted_tmp" "$backup"
find "$backup_dir" -maxdepth 1 -type f -name 'postgres-????????T??????Z.dump.age' -mtime +14 -delete
echo "Backup cifrado creado; estructura verificada: $backup"
