#!/usr/bin/env python3
"""Notifica un fallo del backup mediante Resend, sin incluir secretos ni registros."""
import json
import sys
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

CONFIG = Path('/etc/ildolcegiuliano-backup/alert.json')


def notify(config_path=CONFIG, *, test=False):
    config = json.loads(config_path.read_text())
    key, sender, recipient = (config[name] for name in ('api_key', 'from', 'to'))
    if any(not isinstance(value, str) or not value or '\n' in value or '\r' in value for value in (key, sender, recipient)):
        raise ValueError('Configuración de alerta inválida')
    payload = json.dumps({
        'from': sender,
        'to': [recipient],
        'subject': 'Prueba de alerta de backup' if test else 'Falló el backup de Il Dolce Giuliano',
        'text': 'Esta es una prueba de la alerta de backups. No se ha simulado ningún fallo.' if test else 'Falló la copia automática de PostgreSQL. Revisá el VPS y el servicio ildolce-postgres-backup antes de la próxima copia programada.',
    }).encode()
    request = Request('https://api.resend.com/emails', data=payload, method='POST', headers={
        'Authorization': f'Bearer {key}', 'Content-Type': 'application/json', 'User-Agent': 'ildolcegiuliano/1.0',
    })
    with urlopen(request, timeout=15) as response:
        if response.status not in (200, 201, 202):
            raise RuntimeError(f'Resend rechazó la alerta: HTTP {response.status}')
    print('Alerta de backup aceptada por Resend.')


if __name__ == '__main__':
    try:
        if len(sys.argv) > 2 or (len(sys.argv) == 2 and sys.argv[1] != '--test'):
            raise ValueError('Argumento inválido')
        notify(test=len(sys.argv) == 2)
    except (OSError, ValueError, KeyError, HTTPError, URLError, RuntimeError):
        print('No se pudo enviar la alerta de backup; revisar configuración y conectividad.', file=sys.stderr)
        sys.exit(1)
