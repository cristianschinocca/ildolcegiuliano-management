#!/usr/bin/env python3
"""Envía el último backup local a una carpeta privada y verifica su contenido."""
import hashlib
import http.client
import json
import re
from pathlib import Path
from urllib.parse import quote

config = json.loads(Path('/etc/ildolcegiuliano-backup/bunny.json').read_text())
zone, password = config['zone'], config['password']
if not re.fullmatch(r'[a-z0-9-]{4,128}', zone) or not password or '\n' in password or '\r' in password:
    raise ValueError('Configuración de Bunny inválida')

directory = Path('/var/backups/ildolcegiuliano/postgres')
pattern = re.compile(r'^postgres-\d{8}T\d{6}Z\.dump\.age$')
files = sorted(p for p in directory.iterdir() if p.is_file() and pattern.fullmatch(p.name))
if not files:
    raise RuntimeError('No hay una copia cifrada local para subir')
backup = files[-1]
prefix = f'/{quote(zone)}/postgres/systemd/'
path = prefix + quote(backup.name)

def digest(stream):
    result = hashlib.sha256()
    for chunk in iter(lambda: stream.read(1024 * 1024), b''):
        result.update(chunk)
    return result.hexdigest().upper()

with backup.open('rb') as file:
    checksum = digest(file)

def request(method, target, body=None, extra_headers=None):
    conn = http.client.HTTPSConnection('storage.bunnycdn.com', timeout=60)
    headers = {'AccessKey': password, **(extra_headers or {})}
    conn.request(method, target, body=body, headers=headers)
    response = conn.getresponse()
    if response.status not in (200, 201, 204):
        response.read()
        conn.close()
        raise RuntimeError(f'Bunny rechazó {method}: HTTP {response.status}')
    return conn, response

with backup.open('rb') as file:
    conn, response = request('PUT', path, file, {'Content-Length': str(backup.stat().st_size), 'Content-Type': 'application/octet-stream', 'Checksum': checksum})
    response.read()
    conn.close()

conn, response = request('GET', path)
remote_checksum = digest(response)
conn.close()
if checksum != remote_checksum:
    raise RuntimeError('La copia remota no coincide con la copia local')

conn, response = request('GET', prefix)
entries = json.load(response)
conn.close()
if not isinstance(entries, list):
    raise RuntimeError('Listado de backups remoto inválido')
names = sorted(entry['ObjectName'] for entry in entries if not entry.get('IsDirectory') and isinstance(entry.get('ObjectName'), str) and pattern.fullmatch(entry['ObjectName']))
for name in names[:-2]:
    conn, response = request('DELETE', prefix + quote(name))
    response.read()
    conn.close()
print(f'Backup remoto verificado: {backup.name}; copias retenidas: {min(len(names), 2)}')
