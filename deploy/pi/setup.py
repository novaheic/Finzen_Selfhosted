#!/usr/bin/env python3
"""Create the trial's Compose settings without replacing existing secrets."""

import argparse
import base64
import hashlib
import hmac
import json
from pathlib import Path
import re
from secrets import token_hex
import tempfile
import time
from urllib.parse import urlsplit

ENV_FILE = Path(__file__).with_name('.env')


def read_settings(contents):
    return dict(line.split('=', 1) for line in contents.splitlines()
                if line.strip() and not line.lstrip().startswith('#') and '=' in line)


def sign_api_key(secret, role):
    def segment(data):
        return base64.urlsafe_b64encode(data).rstrip(b'=')

    now = int(time.time())
    message = b'.'.join((
        segment(b'{"alg":"HS256","typ":"JWT"}'),
        segment(json.dumps({'iss': 'supabase', 'role': role, 'iat': now,
                            'exp': now + 10 * 365 * 86400}).encode()),
    ))
    signature = hmac.new(secret.encode(), message, hashlib.sha256).digest()
    return b'.'.join((message, segment(signature))).decode()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--url', default='http://localhost:3000', help="Finzen's browser address")
    args = parser.parse_args()

    url = args.url.rstrip('/')
    parsed = urlsplit(url)
    origin = re.fullmatch(r'https?://[A-Za-z0-9.-]+(:[0-9]+)?', url)
    try:
        valid_port = parsed.port is None or parsed.port > 0
    except ValueError:
        valid_port = False
    if not origin or not parsed.hostname or not valid_port:
        parser.error('--url must be an HTTP(S) origin, such as http://localhost:3000')

    previous = ENV_FILE.read_text(encoding='utf-8') if ENV_FILE.exists() else ''
    settings = read_settings(previous)
    additions = {}
    for key, default in (
        ('PUBLIC_URL', url),
        ('POSTGRES_PASSWORD', token_hex(24)),
        ('JWT_SECRET', token_hex(32)),
        ('ENCRYPTION_MASTER_SECRET', token_hex(32)),
        ('PRICE_HUB_CRON_SECRET', token_hex(32)),
    ):
        if key not in settings:
            additions[key] = default
    jwt_secret = settings.get('JWT_SECRET', additions.get('JWT_SECRET'))
    if not jwt_secret or len(jwt_secret) < 32:
        parser.error('Existing JWT_SECRET must be at least 32 characters')
    for key, role in (('ANON_KEY', 'anon'), ('SERVICE_ROLE_KEY', 'service_role')):
        if key not in settings:
            additions[key] = sign_api_key(jwt_secret, role)

    if not additions:
        ENV_FILE.chmod(0o600)
        print('Using the existing deploy/pi/.env settings.')
        return

    with tempfile.NamedTemporaryFile(mode='w', encoding='utf-8', dir=ENV_FILE.parent,
                                     prefix='.env.', delete=False) as env:
        temp_path = Path(env.name)
        env.write(previous)
        if previous and not previous.endswith('\n'):
            env.write('\n')
        env.writelines(f'{name}={value}\n' for name, value in additions.items())
    try:
        temp_path.replace(ENV_FILE)
    finally:
        temp_path.unlink(missing_ok=True)
    print('Prepared deploy/pi/.env and preserved any existing credentials.')


if __name__ == '__main__':
    main()
