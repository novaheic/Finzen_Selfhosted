#!/bin/sh
set -eu
cd "$(dirname "$0")"
[ "$(id -u)" -eq 0 ] || { echo 'Run with sudo.' >&2; exit 1; }
install -m 0644 finzen-price-collect@.service finzen-price-collect@.timer \
    finzen-price-backfill@.service finzen-price-backfill@.timer \
    finzen-price-daily@.service finzen-price-daily@.timer /etc/systemd/system/
systemctl daemon-reload
collect=$(systemd-escape --path --template=finzen-price-collect@.timer "$PWD")
backfill=$(systemd-escape --path --template=finzen-price-backfill@.timer "$PWD")
daily=$(systemd-escape --path --template=finzen-price-daily@.timer "$PWD")
systemctl enable --now "$collect" "$backfill" "$daily"
systemctl start --no-block "${backfill%.timer}.service"
systemctl list-timers "$collect" "$backfill" "$daily"
