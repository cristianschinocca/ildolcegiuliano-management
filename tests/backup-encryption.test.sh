#!/bin/sh
set -eu
umask 077
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT HUP INT TERM
mkdir -p "$work/bin" "$work/backups"
age-keygen -o "$work/key.txt" 2>/dev/null
age-keygen -y "$work/key.txt" > "$work/recipients.txt"
sed -e "s|/var/backups/ildolcegiuliano/postgres|$work/backups|" -e "s|/etc/ildolcegiuliano-backup/recipients.txt|$work/recipients.txt|" ops/backup/backup-postgres.sh > "$work/backup.sh"
cat > "$work/bin/docker" <<'MOCK'
#!/bin/sh
case "$*" in
  'ps '*) printf 'fixture-container\n' ;;
  *'pg_dump'*) printf 'contenido-de-prueba\n' ;;
  *'pg_restore'*) grep -qx 'contenido-de-prueba' ;;
  *) exit 1 ;;
esac
MOCK
chmod +x "$work/bin/docker"
PATH="$work/bin:$PATH" sh "$work/backup.sh"
backup=$(find "$work/backups" -name '*.dump.age')
test -n "$backup"
age -d -i "$work/key.txt" "$backup" | grep -qx 'contenido-de-prueba'
test "$(find "$work/backups" -type f | wc -l)" -eq 1
: > "$work/recipients.txt"
if PATH="$work/bin:$PATH" sh "$work/backup.sh" >/dev/null 2>&1; then
  echo 'El backup no debe continuar sin clave pública.' >&2
  exit 1
fi
test "$(find "$work/backups" -type f | wc -l)" -eq 1
echo 'Prueba de backup cifrado y recuperación correcta.'
