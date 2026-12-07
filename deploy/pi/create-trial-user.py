#!/usr/bin/env python3
"""Create a confirmed dummy login using the internal Auth service."""

from getpass import getpass
import json
from pathlib import Path
import subprocess

from setup import ENV_FILE, read_settings

TRIAL_EMAIL = 'trial@example.com'


def main():
    settings = read_settings(ENV_FILE.read_text(encoding='utf-8')) if ENV_FILE.exists() else {}
    key = settings.get('SERVICE_ROLE_KEY')
    if not key:
        raise SystemExit('Run python3 setup.py and start the Compose stack first.')

    password = getpass(f'Choose a new test-only password for {TRIAL_EMAIL}: ')
    if len(password) < 8:
        raise SystemExit('Use at least eight characters.')
    if password != getpass('Repeat the test password: '):
        raise SystemExit('The passwords did not match.')

    payload = json.dumps({'email': TRIAL_EMAIL, 'password': password, 'email_confirm': True})
    result = subprocess.run(
        ['docker', 'compose', 'exec', '-T', 'auth', 'sh', '-ec', '''
IFS= read -r token
IFS= read -r payload
exec wget -Y off -q -O - \
    --header "Authorization: Bearer $token" \
    --header 'Content-Type: application/json' --post-data "$payload" \
    http://127.0.0.1:9999/admin/users
'''], input=f'{key}\n{payload}\n', text=True, capture_output=True,
        cwd=Path(__file__).resolve().parent,
    )
    if result.returncode:
        raise SystemExit('Auth could not create the trial login. Check that Auth is healthy and the trial account does not already exist.')
    user = json.loads(result.stdout)
    if user.get('email') != TRIAL_EMAIL or not user.get('id'):
        raise SystemExit('Auth returned an unexpected response while creating the trial login.')
    print(f'Trial login created. Sign in as {TRIAL_EMAIL}.')


if __name__ == '__main__':
    main()
