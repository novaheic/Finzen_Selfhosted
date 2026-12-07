# Pi backend trial

This trial runs the database, sign-in service, and REST API as separate Docker containers. The services can reach each other on a private Docker network. No ports are published on the Pi. The Finzen website, application database schema, Realtime, and Edge Functions come in the next development steps. This setup handles test data only.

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

## Pause the trial

```sh
sudo docker compose stop
```

This keeps the generated credentials, cached images, and test volumes for the next run. See the [self-hosting plan](../../docs/self-hosting-plan.md) for what follows this check.
