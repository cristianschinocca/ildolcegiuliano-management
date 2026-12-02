#!/bin/sh
set -eu
umask 077

backup_dir=/var/backups/ildolcegiuliano/postgres
service=ildolcegiuliano-management_postgres
install -d -m 700 "$backup_dir"
containers=$(docker ps -q --filter "label=com.docker.swarm.service.name=$service")
if [ "$(printf '%s\n' "$containers" | sed '/^$/d' | wc -l)" -ne 1 ]; then
  echo 'Se esperaba un único contenedor de PostgreSQL activo.' >&2
  exit 1
fi
tmp=$(mktemp "$backup_dir/.postgres-XXXXXXXX.tmp")
trap 'rm -f "$tmp"' EXIT HUP INT TERM
docker exec "$containers" pg_dump -U postgres -Fc -d ildolce > "$tmp"
docker exec -i "$containers" pg_restore --list < "$tmp" > /dev/null
backup="$backup_dir/postgres-$(date -u +%Y%m%dT%H%M%SZ).dump"
mv "$tmp" "$backup"
find "$backup_dir" -maxdepth 1 -type f -name 'postgres-????????T??????Z.dump' -mtime +14 -delete
echo "Backup creado y estructura verificada: $backup"
