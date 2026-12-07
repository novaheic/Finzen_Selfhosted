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

Try creating an on-budget account and adding a dummy transaction. Reload the page and check that both records are readable. The trial uses password sign-in, the core REST routes, and the encryption and live-price functions. Realtime, scheduled collection, account-management actions, backups, and access through `home.finzen.org` are still separate milestones.

If the page or a service fails, check logs on the Pi. Keep `.env`, passwords, and access tokens out of anything you share.

```sh
sudo docker compose --profile browser ps
sudo docker compose --profile browser logs --tail 35 web functions
```
