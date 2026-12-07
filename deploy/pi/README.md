# Pi backend trial

This trial runs the database, sign-in service, and REST API as separate Docker containers. The services can reach each other on a private Docker network. No ports are published on the Pi. The Finzen website, Realtime, and Edge Functions come in the next development steps. This setup handles test data only.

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
sudo docker compose stop
```

This keeps the generated credentials, cached images, and test volumes for the next run. See the [self-hosting plan](../../docs/self-hosting-plan.md) for what follows this check.
