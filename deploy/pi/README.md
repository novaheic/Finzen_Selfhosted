# Pi backend trial

This trial runs the database, sign-in service, and REST API as separate Docker containers. The services can reach each other on a private Docker network. The backend services publish no host ports. The optional browser trial below adds the Finzen website and selected Edge Functions through a local SSH tunnel. This setup handles test data only.

## Start the trial

Run these commands from this directory on the Pi after installing Docker with the Compose plugin and Python 3.

```sh
python3 setup.py
sudo docker compose up -d --wait --wait-timeout 180
sudo sh smoke.sh
```

The first command creates database and JWT credentials in a private `.env` file. Keep that file with the trial's volumes between runs. The first start downloads the remaining images and initializes the test database. The smoke check writes and reads a temporary row, rolls back the transaction, checks Auth and REST readiness, and prints host memory and free disk space. Open sign-ups are disabled on this internal trial.

If startup fails, check service status and the latest logs. Review any output before sharing it.

```sh
sudo docker compose ps --all
sudo docker compose logs --tail 30 db auth rest
```

## Initialize the trial database

After the services pass the smoke check, run this from the same directory.

```sh
sudo sh migrate.sh
sudo sh smoke.sh --schema
```

This applies the Finzen application schema in one transaction. It starts with the repository's base schema, then applies the required changes in dependency order. It seeds public account and currency types and registers the profile trigger for new users. Historical backfills, hosted-only jobs, and admin reports outside this trial are omitted. A successful rerun reports that the schema is already initialized. The schema smoke check creates two temporary users, tests account and transaction writes, checks that the second user cannot read them, and rolls everything back. If the command fails, keep the volumes and share the first error so we can diagnose it.

## Pause the trial

```sh
sudo docker compose --profile browser stop
```

This keeps the generated credentials, cached images, and test volumes for the next run. See the [self-hosting plan](../../docs/self-hosting-plan.md) for what follows this check.

## Open the browser trial

Initialize and verify the trial database as described above. Then, on the Pi, run the commands below. Running `setup.py` again adds the browser trial keys while preserving the database password and JWT secret already in `.env`.

```sh
python3 setup.py
sudo docker compose --profile browser up -d --build --wait --wait-timeout 180
sudo python3 create-trial-user.py
```

The first build downloads images and installs the frontend dependencies. The last command asks for a password for `trial@example.com` without echoing it. Use a disposable password and dummy financial data.

From the computer where you want to open Finzen, start an SSH tunnel to the Pi. Keep that terminal open.

```sh
ssh -N -L 3000:127.0.0.1:3000 your-user@finzen-pi.local
```

Replace `your-user` and, if necessary, the hostname. Open [http://localhost:3000](http://localhost:3000) in that computer's browser and sign in with `trial@example.com`. Localhost lets the browser use the Web Crypto API that Finzen needs to encrypt account and transaction fields. The Pi binds the browser port to its loopback interface, so you won't find the website by opening the Pi's LAN IP directly.

Try creating an on-budget account and adding a dummy transaction. Reload the page and check that both records are readable. The trial uses password sign-in, the core REST routes, and the encryption and live-price functions. Realtime, account-management actions, backups, and access through `home.finzen.org` are still separate milestones. Enable Pi price automation below to collect and repair history even when the browser is closed.

If the page or a service fails, check logs on the Pi. Keep `.env`, passwords, and access tokens out of anything you share.

```sh
sudo docker compose --profile browser ps
sudo docker compose --profile browser logs --tail 35 web functions
```

## Test price backfill on the Pi

The backfill runs on the Pi and queries historical quotes directly. The default preview reads the local database and reports new rows. `--apply` fills missing rows. It preserves any price bucket already in the database, including summaries that contain only part of an outage window. It does not write transactions, account balances, or the live price cache.

From `deploy/pi` with the trial database running, start with public symbols. Use a recent regular trading session if you want to exercise stock and ETF history in the short test.

```sh
sudo python3 price-backfill.py --hours 2 \
  --asset stock:AAPL --asset stock:SPY --asset crypto:bitcoin --asset commodity:XAU
sudo python3 price-backfill.py --hours 48 \
  --asset stock:AAPL --asset stock:SPY --asset crypto:bitcoin --asset commodity:XAU
```

Both commands print the exact UTC window. To test repeatability, use the same timestamps in three commands. Replace the example timestamps with a recent window from your preview. The end is exclusive and must be at least five minutes ago.

```sh
sudo python3 price-backfill.py --start 2026-12-07T14:30:00Z --end 2026-12-07T16:30:00Z --asset stock:AAPL
sudo python3 price-backfill.py --start 2026-12-07T14:30:00Z --end 2026-12-07T16:30:00Z --asset stock:AAPL --apply
sudo python3 price-backfill.py --start 2026-12-07T14:30:00Z --end 2026-12-07T16:30:00Z --asset stock:AAPL --apply
```

The first apply should insert recoverable rows in an empty test database. Repeating it should report zero new rows for the same provider observations. With `--asset` omitted the script discovers active stock, ETF, crypto, and commodity accounts in your local database. Use public symbols when sharing test logs.

Yahoo supplies stock and ETF bars and the same metals futures symbols as the live fallback. Rows recovered from metals futures carry a `yahoo-futures-backfill` source label. Yahoo daily closes fill missing daily buckets when minute data did not yield a daily summary. DefiLlama supplies recent crypto minutes and 10-minute observations for the longer window. The report shows observed counts. Closed markets and sparse provider history may leave empty buckets. Earlier minute rows are deliberately left out once they pass the 62-minute retention window, while recoverable 10-minute, hourly, or daily summaries can still be filled. The default run also discovers currencies used by active stock and forex accounts and by user display settings, then recovers Yahoo FX history to and from USD. Existing partial summaries remain intact.

### Recover daily prices for a longer gap

Use `--daily-only --days 90` to preview the last 90 completed UTC days. This mode supports up to 366 days per run. It records Yahoo daily closes for stocks, ETFs, and metals futures, and an observed daily price from DefiLlama for crypto. It preserves any existing daily bucket. Exchange closures and absent provider observations remain gaps.

```sh
sudo python3 price-backfill.py --daily-only --days 90 \
  --asset stock:AAPL --asset stock:SPY --asset crypto:bitcoin --asset commodity:XAU
```

Add `--apply` on the dummy-data trial when the preview looks right. The dashboard's 24H net-worth chart uses 10-minute history. Use the intraday replay above to fill an overnight gap for the assets actually held in the local accounts. Daily-only recovery is for longer chart ranges and creates no intraday rows.

If the browser cannot reach Finzen after an overnight pause, run these from `deploy/pi` on the Pi before restarting services. A working `healthz` response confirms that the local web container is reachable. If that works and the browser on your computer still cannot connect, reopen the SSH tunnel.

```sh
curl -fsS --max-time 5 http://127.0.0.1:3000/healthz
sudo docker compose --profile browser ps -a
uptime -s
```

### Enable automatic prices on the Pi

From `deploy/pi`, update the local credentials, rebuild the browser services, and enable the timers once. The existing credentials, users, and database volumes are preserved.

```sh
python3 setup.py &&
sudo docker compose --profile browser up -d --build --wait --wait-timeout 180 &&
sudo sh enable-price-jobs.sh
```

The first timer fetches live prices once a minute, rolls up completed buckets, then prunes old minute, 10-minute, and hourly rows using Finzen's retention windows. The second runs a 72-hour backfill on setup, after boot, and hourly. The third checks the past 90 completed days for missing daily prices, about 15 minutes after the timers start and every day at 05:30 UTC. The daily timer also catches up after a missed scheduled run. The manual daily-only command supports up to 366 days. Scheduled collection uses a local secret sent as an HTTP header. The Pi records provider observation timestamps and skips copies of an existing quote for the same minute. Historical stock, crypto, metals, and FX gaps are refilled as providers allow. The browser and its SSH tunnel can stay closed while these jobs run.

To check the jobs after a minute or two, run from the same directory:

```sh
collect=$(systemd-escape --path --template=finzen-price-collect@.service "$PWD")
backfill=$(systemd-escape --path --template=finzen-price-backfill@.service "$PWD")
daily=$(systemd-escape --path --template=finzen-price-daily@.service "$PWD")
sudo journalctl -u "$collect" -u "$backfill" -u "$daily" -n 40 --no-pager
systemctl list-timers 'finzen-price-*'
```

Disable the timers with `sudo systemctl disable --now "${collect%.service}.timer" "${backfill%.service}.timer" "${daily%.service}.timer"`. They otherwise come back automatically when the Pi reboots.
