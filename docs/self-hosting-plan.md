# Finzen self-hosting plan

## Goal and scope

Run Finzen on a Raspberry Pi 4 with 4 GB of RAM. Use a 32 GB microSD card for the OS, application, and database during the initial trial, a separate 16 GB USB stick for nightly encrypted backups, and optional encrypted copies to Google Drive. Start on the home network. Add private remote browser access at `home.finzen.org` after the local installation and restore work.

Keep the current feeds for stocks, ETFs, crypto, and commodities, along with currency conversion used by the app. Track gaps and recover the data the providers can supply. Keep the existing hosted price retention policy once its scheduled jobs and settings have been verified with read-only access. Use public symbols and dummy accounts for development. The hosted instance stays online while development and recovery tests run. The owner's data export, user ID, and encryption secret stay private.

## Status on 2026-12-08

| Area | Verified on the Pi | Still to verify |
| --- | --- | --- |
| Local app | Pinned Docker services, schema, Auth and REST checks, and browser access over an SSH tunnel. The Pi 4 runs from a 32 GB microSD card. | Planned reboot and sustained resource use with the browser stack and scheduled jobs running. |
| Prices | Minutely collection finished successfully several times in succession. Historical crypto and FX recovery restored the missing values in the 24-hour chart. All three price timers were installed. | An unattended overnight run, a successful scheduled daily backfill, and a controlled disconnect and recovery. |
| Backups | The 16 GB FAT USB stick received its first encrypted snapshot. The restore check on the Pi read one Auth user, three accounts, three transactions, and 1,026 price records in an isolated database, then removed the test project. The timer is enabled for 03:15 local time with seven completed snapshots retained. | Confirm the first unattended backup and that the recovery key is stored off the Pi. Measure size again with real history before settling on long-term retention. |
| Hosted import and remote access | The Pi trial uses local data and an SSH tunnel. | Private import rehearsal, cutover, optional encrypted Google Drive copy, and optional access-controlled `finzen.org` subdomain. |

### Next actions

1. Leave the Pi running for 3–7 days through an overnight stretch and a regular stock-market session. Check an unattended USB backup, daily price recovery, and chart freshness. Check free disk space and host memory during normal use and backups.
2. Do one planned reboot during the trial and confirm the app and timers recover. Do one controlled network interruption and check that the hourly backfill repairs the gaps for assets with available provider history. Missing or partial chart intervals still need a clear freshness or coverage indicator before the dashboard can be relied on during an outage.
3. Keep the two open pull requests in order. Land the price recovery changes in PR #7 first, then target PR #8 at `main` and review its backup-only diff before merging. The Pi is already testing both sets of changes. [Price recovery PR](https://github.com/novaheic/Finzen_Selfhosted/pull/7) · [USB backup PR](https://github.com/novaheic/Finzen_Selfhosted/pull/8)
4. Rehearse a private hosted export and isolated import. Verify record counts, dates, balances, charts, and decryption of older records. Plan the fresh final export and rollback before switching daily use to the Pi. Test an off-site encrypted copy as part of migration preparation if enabled.
5. Add private remote access if needed. Keep using the SSH tunnel during the trial. A hosted price hub is deferred while provider recovery covers the outages observed so far.

## Development baseline

The public repository starts from the reviewed snapshot at `6a1a2bdf40674b3662fdc542af63607be709e897`. The frontend builds. The baseline test suite has 138 passing tests, 118 failing tests, and 42 reported errors. The same totals were previously reproduced on the original `master`. Pricing test mocks are among the existing failures. Changes to the collector should add focused tests and check for regressions against this baseline.

Reproduced on 2026-12-07 using Node 24.22.3 and npm 11.19.1 in an isolated checkout with no hosted Supabase configuration.

```sh
npm ci
npm run build
npm test -- --run
```

The [schema snapshot](../supabase/migrations/20250117000000_complete_schema.sql) includes roughly 62 minutes of minute data, three days of 10-minute summaries, and 100 days of hourly summaries. The Pi collector uses these retention windows. The hosted schedule still needs read-only verification.

## Milestones

| Order | Work | Verification |
| --- | --- | --- |
| 1 | Record the plan and run initial provider and ARM64 probes | Baseline commands and probe results are recorded below. On-device and hosted configuration checks have explicit follow-up steps. |
| 2 | Package a fresh install with version-pinned Docker Compose | A clean deployment with dummy data boots on the 4 GB Pi, survives a reboot, and supports sign-in and transaction entry. Measure memory, swap, disk use, and restart or out-of-memory events during normal use and backups. |
| 3 | Make price collection recoverable | With the browser closed, simulate a gap longer than 62 minutes, a provider failure, and a failed database write. Confirm collection restarts, writes are checked, recovered intervals update the correct summaries, retries are safe to repeat, and unresolved gaps stay visible. |
| 4 | Automate and verify backups | Restore from the USB backup in an isolated instance. Verify an unattended run, detect an unplugged USB, and test a separate encrypted copy if configured. |
| 5 | Rehearse the owner's import privately | Read out an export and the relevant hosted job settings. Restore into an isolated instance with scheduled jobs disabled. Verify that history decrypts and compare dates, counts, balances, charts, and retained price data. Confirm all jobs point at local services before enabling them. Run a fresh export at the eventual cutover and keep hosted Supabase available for rollback. |
| 6 | Add optional remote access | Test the access-controlled tunnel from a phone on cellular. Keep the database and admin dashboard private. |

### Pi setup and acceptance

Use Raspberry Pi OS Lite 64-bit and Ethernet. The Pi boots from an ext4 root partition on the microSD card. The separate USB stick uses a FAT filesystem. The backup job mounts it by filesystem UUID for each run and unmounts it afterward. Supabase lists a 40 GB SSD minimum for the full stack, so treat this smaller microSD configuration as a constrained trial with dummy data. Measure the actual image, database, log, and temporary backup footprint. Set log rotation and monitor free space. A low-space result or unreliable storage is a reason to revisit the drive before the private import. [Supabase requirements](https://supabase.com/docs/guides/self-hosting/docker) Leave optional Supabase services out only after verifying their dependencies against Finzen's use of Auth, PostgreSQL, PostgREST, Realtime, and Edge Functions. Use an isolated test instance for all initial setup and make sure its environment variables point to that instance.

Before deploying, run these read-only commands on the Pi to confirm the hardware and storage layout. Raspberry Pi OS may reserve some RAM, so `free -h` can report less than 4 GB of usable memory. `aarch64` is the Linux name for ARM64.

```sh
uname -m
free -h
lsblk -o NAME,SIZE,TRAN,FSTYPE,MOUNTPOINTS
findmnt -no SOURCE /
df -h /
```

The Pi preflight confirmed ARM64 on Debian 13, 3.5 GiB available memory at idle, and 24 GiB free on the root filesystem before Docker installation. Docker Engine 29.10.1 and Compose v5.8.1 installed successfully. The ARM64 `hello-world` container ran on the Pi. Supabase Postgres `17.6.1.136` pulled and started on the Pi in an isolated container. `pg_isready` reported that it was accepting connections. After the database image pull and startup, the microSD root filesystem had 22 GiB available. Docker reported `0B / 0B` for container memory, so use host-level available RAM and swap measurements as well as container metrics where supported. Full-stack resource measurements are still pending.

After the stack runs, repeat the checks during collection and backup, sample container memory with `docker stats --no-stream`, and check for out-of-memory events, container restarts, and sustained swap use. Complete an intentional reboot and a week of dummy-data use before the private import. If the full candidate stack is too heavy, reduce unused services with measured changes before considering another host.

### Price recovery acceptance

Use representative public instruments first. Verify calendar-aware stock and ETF collection during the exchange session. For crypto and commodities, check provider hours, timestamp semantics, update frequency, and available history. Track expected intervals, fetched observations, and confirmed database writes. Treat a repeated stale timestamp as stale. Use provider observation times for recovery and distinguish historical bar values from live quote averages where the definitions differ. Reconcile recovered data before purging minute rows, and surface any window the provider cannot reconstruct. A successful scheduled HTTP response by itself is insufficient evidence of a complete run.

### Backfill implementation

The [Pi backfill trial](../deploy/pi/README.md#test-price-backfill-on-the-pi) has a preview and an explicit apply command. The Pi collects live quotes once a minute, checks the past 72 hours for missing intraday data every hour, and checks the past 90 completed days for missing daily data every day. Manual daily recovery supports up to 366 days per run, subject to provider coverage. The backfill fills completely missing buckets and keeps existing rows. Provider and resolution labels stay with recovered rows. Yahoo supplies stock, ETF, FX, and metals futures history. DefiLlama supplies crypto history at the resolutions it offers.

### What a price gap affects

| Situation | What can be recovered | What to treat as uncertain |
| --- | --- | --- |
| The desktop, browser, or SSH tunnel is closed | The Pi continues collecting while it has power and internet. | A disconnected browser says nothing about whether the Pi missed quotes. |
| The Pi is offline for a few minutes or hours | The next hourly run requests missing recent observations. The 24-hour chart uses 10-minute history. | A held price may make the chart look flat. A missing asset price or FX rate can temporarily understate historical net worth. An already stored partial bucket stays as it is. |
| The Pi is offline for several days or longer | The daily job can fill available daily observations within its 90-day window. Older periods can be requested manually. | Daily recovery cannot reconstruct intraday highs, lows, or the exact chart path. A market holiday or closed session has no new stock close. Crypto or FX can still have provider gaps. |
| A provider has no historical quote | Existing stored observations remain available, including in verified backups. | Missing observations stay missing. Yahoo metals futures history is a proxy for spot metals. Recovered bars can differ from live averages. |
| The microSD card fails | Restore the database and settings from the last successful USB backup using the separately stored key. Market feeds can refill some quote gaps after that snapshot. | Transactions and account edits made after the last good backup can be lost. Price providers cannot restore them. A backup captures the data available when it runs, including any gaps present at that time. |

Ordinary quote gaps affect valuation, allocation, and performance charts. The outage alone does not erase transactions, quantities, or account records already stored. Treat flat or stale values as estimates during a known gap. A hosted price hub could capture quotes during a home outage, but it would still depend on provider coverage. Revisit it only if the trial shows repeated unrecoverable gaps at a resolution that matters.

### Backup and migration acceptance

Use a database-consistent nightly backup with rotation. Check the USB mount before publishing a backup to it, and track the age of the last successful copy per destination. Test the compressed backup size and fit retention to available USB space while keeping the last verified backup. Verify the USB filesystem can hold each backup file. If it is FAT32, any individual file must be smaller than 4 GiB. Encrypt off-site copies locally before uploading. Keep the private recovery key off the Pi and the USB stick. The encrypted backup includes the configuration and secrets needed for a restore. Test recovery using the USB copy and, if enabled, the Drive copy. A disk failure can still cost changes made after the last good nightly backup. Provider history can recover some price data. It cannot recover transactions.

To restore the owner's existing encrypted records, preserve the original Supabase user ID and `ENCRYPTION_MASTER_SECRET` securely. Verify the hosted retention and cron settings using read-only access before adapting local schedules. Keep hosted jobs and local test jobs isolated.

## Current implementation

The [Pi backend trial](../deploy/pi/README.md) provides the pinned Postgres, Auth, and REST containers with local credentials and no published ports. The three services started on the 4 GB ARM64 Pi. The schema bootstrap, test write and rollback, Auth and REST readiness, and row isolation checks passed on the Pi. The host reported 3.3 GiB available memory, no swap in use, and 21 GiB free on the microSD root filesystem at that stage. The browser trial runs the Finzen frontend and an allowlist of functions over an SSH tunnel. The backup verification checked restored database tables. Opening the restored app and verifying decrypted records and balances are part of the private migration rehearsal.

## Evidence from initial probes

### Provider replay probe, 2026-12-07

The probe queried the existing providers with public symbols. Results cover individual sample windows and may vary by symbol, venue, or date. No connector or credentials from the hosted instance were used.

| Asset | Live quote | Replay evidence |
| --- | --- | --- |
| Apple (`AAPL`) and SPDR S&P 500 ETF (`SPY`), Yahoo Finance | Both returned a quote through the existing spark endpoint. | The chart endpoint returned a close in all 90 minute buckets for both instruments from 15:00 through 16:29 UTC on 2026-12-04, during the regular US trading session. |
| Bitcoin (`BTC`), DefiLlama | Returned a current quote. | The chart endpoint returned 90 entries for a requested 90-minute window beginning at 13:49 UTC on 2026-12-07. The returned timestamps occupied 73 distinct minute buckets inside that window. Recovery needs to count source timestamps and report missing buckets. |
| Gold (`XAU`), Gold API | Returned a timestamped live quote. | The provider requires a key for its history endpoint. Minute-level recovery is still unverified. |

Reproduce the probes with [Yahoo Finance chart requests](https://query1.finance.yahoo.com/v8/finance/chart/AAPL?range=5d&interval=1m&includePrePost=false) for `AAPL` and `SPY`, choosing a recent 90-minute window inside a completed regular session. Check the `timestamp` and `close` arrays. For [DefiLlama](https://defillama.com/docs/api), request `/chart/coingecko:bitcoin` with a recent minute-aligned `start` Unix timestamp, `span=90`, `period=1m`, and `searchWidth=1m`. Count distinct observation minutes inside the requested window. For [Gold API](https://gold-api.com/docs), compare `/price/XAU` with the documented `/history` and `/ohlc/{symbol}` requirements before choosing a historical source or a coarser recovery target.

### ARM64 image probe, 2026-12-07

All 11 image tags in the [checked upstream Compose revision](https://github.com/supabase/supabase/blob/e53f8ae71cf9a2b9080aa8db3832fb9f7dd5b8b6/docker/docker-compose.yml) advertised `linux/arm64` in their registry manifests. This includes the candidate gateway, Postgres, Auth, REST, Realtime, and Edge Runtime images. The probe ran on an x86-64 development machine. Boot behavior, memory headroom, and recovery remain Pi acceptance checks.

To repeat the image check, use the pinned Compose file and `docker buildx imagetools inspect IMAGE:TAG` for each `image:` entry. Look for an executable `linux/arm64` manifest. The registry check needs Buildx and internet access, and does not require the Pi.
