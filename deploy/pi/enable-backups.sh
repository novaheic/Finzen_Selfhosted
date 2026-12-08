#!/bin/sh
set -eu
cd "$(dirname "$0")"
[ "$(id -u)" -eq 0 ] || { echo 'Run with sudo.' >&2; exit 1; }
[ "$#" -eq 2 ] || { echo 'Usage: sudo sh enable-backups.sh USB_UUID /path/to/recovery-key.txt' >&2; exit 1; }
[ -f .env ] || { echo 'Set up the local Finzen app first.' >&2; exit 1; }
python3 backup.py configure "$1" "$2"
install -m 0644 finzen-backup@.service finzen-backup@.timer /etc/systemd/system/
systemctl daemon-reload
timer=$(systemd-escape --path --template=finzen-backup@.timer "$PWD")
systemctl enable --now "$timer"
if ! systemctl start "${timer%.timer}.service"; then
    journalctl -u "${timer%.timer}.service" -n 25 --no-pager
    exit 1
fi
journalctl -u "${timer%.timer}.service" -n 10 --no-pager
systemctl list-timers "$timer" --no-pager
