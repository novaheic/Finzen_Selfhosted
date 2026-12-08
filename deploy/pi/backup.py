#!/usr/bin/env python3
"""Save and test encrypted Finzen Pi database backups."""

import argparse
from contextlib import contextmanager
from datetime import datetime, timezone
import fcntl
import json
import os
from pathlib import Path
import re
import shutil
import stat
import subprocess
import tempfile
from uuid import uuid4

HERE = Path(__file__).resolve().parent
CONFIG = Path('/etc/finzen-backup.json')
MOUNT = Path('/mnt/finzen-backup')
LOCK = Path('/run/lock/finzen-backup.lock')
SNAPSHOT = re.compile(r'finzen-\d{8}T\d{12}Z-[0-9a-f]{8}')
FILES = {'postgres.dump.age', 'settings.env.age', 'metadata.json', 'SHA256SUMS'}
KEEP = 7
DB = ('exec', '-T', 'db')
DB_ROLE = 'supabase_admin'


def run(*args, **kwargs):
    return subprocess.run(args, check=True, **kwargs)


def output(*args, cwd=None):
    return run(*args, cwd=cwd, stdout=subprocess.PIPE, text=True).stdout.strip()


def configure(uuid, identity):
    if not re.fullmatch(r'[0-9A-Fa-f-]{4,36}', uuid):
        raise ValueError('Enter the filesystem UUID shown by lsblk -f.')
    device = Path('/dev/disk/by-uuid') / uuid
    if not stat.S_ISBLK(device.stat().st_mode):
        raise ValueError('The selected UUID must refer to a block device.')
    if output('lsblk', '-ndo', 'TYPE,FSTYPE', device).split() != ['part', 'vfat']:
        raise ValueError('Select the existing FAT USB partition shown by lsblk -f.')
    parent = output('lsblk', '-ndo', 'PKNAME', device)
    if output('lsblk', '-ndo', 'TRAN', f'/dev/{parent}') != 'usb':
        raise ValueError('The selected partition is not on a USB drive.')
    recipient = output('age-keygen', '-y', identity)
    if not re.fullmatch(r'age1[a-z0-9]+', recipient):
        raise ValueError('Expected an age recovery key.')
    settings = {'usb_uuid': uuid, 'recipient': recipient}
    if CONFIG.exists():
        if json.loads(CONFIG.read_text()) != settings:
            raise ValueError(f'{CONFIG} already points to another USB or recovery key.')
        return
    with CONFIG.open('x') as configuration:
        json.dump(settings, configuration)


@contextmanager
def usb(uuid):
    with LOCK.open('a') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        device = (Path('/dev/disk/by-uuid') / uuid).resolve(strict=True)
        MOUNT.mkdir(mode=0o700, exist_ok=True)
        if MOUNT.is_symlink() or subprocess.run(
            ['mountpoint', '-q', MOUNT], check=False
        ).returncode == 0:
            raise ValueError(f'{MOUNT} is already in use. Unmount it before running a backup.')
        run('mount', '-t', 'vfat', '-o', 'nosuid,nodev,noexec,uid=0,gid=0,umask=077', device, MOUNT)
        try:
            actual = output('findmnt', '-n', '-o', 'SOURCE', '--mountpoint', MOUNT)
            if Path(actual).resolve(strict=True) != device:
                raise ValueError('The expected USB partition is not mounted.')
            yield MOUNT / 'finzen-backups'
        finally:
            run('umount', MOUNT)


def save(destination, recipient, env=None, compose=None):
    if env is None:
        env = HERE / '.env'
    if compose is None:
        compose = ['docker', 'compose', '--project-directory', str(HERE)]
    image = json.loads(output(*compose, 'config', '--format', 'json'))['services']['db']['image']
    revision = output('git', '-c', f'safe.directory={HERE.parent.parent}', '-C', HERE, 'rev-parse', 'HEAD')
    now = datetime.now(timezone.utc)
    name = f"finzen-{now:%Y%m%dT%H%M%S%fZ}-{uuid4().hex[:8]}"
    destination.mkdir(exist_ok=True)
    for unfinished in destination.glob('.finzen-incomplete-????????'):
        if unfinished.is_dir() and {file.name for file in unfinished.iterdir()} <= FILES:
            shutil.rmtree(unfinished)
    with tempfile.TemporaryDirectory(prefix='.finzen-incomplete-', dir=destination) as folder:
        pending = Path(folder)
        run('age', '-r', recipient, '-o', pending / 'settings.env.age', env)
        dump_command = [*compose, *DB, 'pg_dump', '-U', DB_ROLE, '-w', '-Fc',
                        '--lock-wait-timeout=30s', '-d', 'postgres']
        with subprocess.Popen(dump_command, stdout=subprocess.PIPE) as dump:
            try:
                run('age', '-r', recipient, '-o', pending / 'postgres.dump.age', stdin=dump.stdout)
            finally:
                dump.stdout.close()
            if dump.wait():
                raise RuntimeError('pg_dump failed. The new snapshot was discarded.')
        (pending / 'metadata.json').write_text(json.dumps({
            'created_at_utc': now.isoformat(), 'db_image': image, 'git_commit': revision,
        }) + '\n')
        with (pending / 'SHA256SUMS').open('w') as checksums:
            run('sha256sum', *sorted(FILES - {'SHA256SUMS'}), cwd=pending, stdout=checksums)
        for file in pending.iterdir():
            with file.open('rb') as saved:
                os.fsync(saved.fileno())
        pending.rename(destination / name)
        run('sync', '-f', destination)
    print(f'Saved {destination / name} ({(destination / name / "postgres.dump.age").stat().st_size:,} database bytes).', flush=True)
    for older in snapshots(destination)[:-KEEP]:
        shutil.rmtree(older)


def snapshots(destination):
    return sorted(path for path in destination.iterdir()
                  if SNAPSHOT.fullmatch(path.name) and path.is_dir()
                  and {file.name for file in path.iterdir()} == FILES)


def verify(snapshot, identity, compose_file=None):
    if compose_file is None:
        compose_file = HERE / 'compose.yaml'
    for file in FILES:
        if not (snapshot / file).is_file():
            raise ValueError(f'Incomplete backup: {file} missing.')
    expected = (snapshot / 'SHA256SUMS').read_text()
    actual = output('sha256sum', *sorted(FILES - {'SHA256SUMS'}), cwd=snapshot)
    if expected.strip() != actual:
        raise ValueError('Backup checksum mismatch.')
    metadata = json.loads((snapshot / 'metadata.json').read_text())
    with tempfile.TemporaryDirectory(prefix='finzen-restore-') as workspace:
        env = Path(workspace) / 'backup.env'
        run('age', '-d', '-i', identity, '-o', env, snapshot / 'settings.env.age')
        project = f'finzen-restore-{uuid4().hex[:12]}'
        compose = ['docker', 'compose', '-p', project, '--env-file', env, '-f', compose_file]
        services = json.loads(output(*compose, 'config', '--format', 'json'))['services']
        if services['db']['image'] != metadata['db_image']:
            raise ValueError('Use the backup Git revision and database image listed in metadata.json.')
        override = Path(workspace) / 'isolate.json'
        command = services['db'].get('command') or ['postgres']
        override.write_text(json.dumps({'services': {'db': {
            'network_mode': 'none', 'command': [*command, '-c', 'cron.launch_active_jobs=off'],
        }}}))
        compose.extend(['-f', override])
        db = [*compose, *DB]
        try:
            run(*compose, 'up', '-d', '--wait', '--wait-timeout', '180', 'db')
            # Supabase's pg_net event trigger creates this cluster role on first use.
            # During pg_restore the trigger is installed after the extension and its grants.
            run(*db, 'psql', '-X', '-U', DB_ROLE, '-w', '-d', 'template1', '-v', 'ON_ERROR_STOP=1',
                '-c', '''DO $$
                BEGIN
                    IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'supabase_functions_admin') THEN
                        CREATE ROLE supabase_functions_admin NOINHERIT CREATEROLE LOGIN NOREPLICATION;
                    END IF;
                END
                $$;''')
            # Some Supabase extensions, including pg_cron, require the original database name.
            run(*db, 'dropdb', '-U', DB_ROLE, '-w', '--maintenance-db=template1', '--force', 'postgres')
            with subprocess.Popen(['age', '-d', '-i', identity, snapshot / 'postgres.dump.age'],
                                  stdout=subprocess.PIPE) as decrypt:
                try:
                    run(*db, 'pg_restore', '-U', DB_ROLE, '-w', '--exit-on-error', '--create',
                        '-d', 'template1', stdin=decrypt.stdout)
                finally:
                    decrypt.stdout.close()
                if decrypt.wait():
                    raise RuntimeError('Decryption of the database backup failed.')
            run(*db, 'psql', '-X', '-U', DB_ROLE, '-w', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1',
                '-c', '''SELECT (SELECT count(*) FROM auth.users) AS auth_users,
                                (SELECT count(*) FROM public.accounts) AS accounts,
                                (SELECT count(*) FROM public.transactions) AS transactions,
                                (SELECT count(*) FROM public.price_history_10min) AS price_buckets;''')
        finally:
            run(*compose, 'down', '--volumes')
    print(f'Restored {snapshot.name} in a disposable database and checked its tables.', flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest='command', required=True)
    setup = commands.add_parser('configure')
    setup.add_argument('usb_uuid')
    setup.add_argument('identity', type=Path)
    commands.add_parser('save')
    check = commands.add_parser('verify')
    check.add_argument('identity', type=Path)
    check.add_argument('--snapshot', type=Path, help='verify a copied snapshot folder instead of the newest USB backup')
    args = parser.parse_args()
    os.umask(0o077)
    try:
        if args.command == 'configure':
            configure(args.usb_uuid, args.identity)
            return
        if args.command == 'verify' and args.snapshot:
            verify(args.snapshot, args.identity)
            return
        settings = json.loads(CONFIG.read_text())
        with usb(settings['usb_uuid']) as directory:
            if args.command == 'save':
                save(directory, settings['recipient'])
            else:
                available = snapshots(directory)
                if not available:
                    raise ValueError('No complete USB snapshots found.')
                verify(available[-1], args.identity)
    except (OSError, ValueError, RuntimeError, subprocess.CalledProcessError) as error:
        parser.exit(1, f'Finzen backup: {error}\n')


if __name__ == '__main__':
    main()
