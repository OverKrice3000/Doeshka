# Server operations

Commands for a running Doeshka. The initial setup is described in [SERVER_SETUP.md](SERVER_SETUP.md).

Doeshka runs in a separate rootless Docker of the `deploy` user, so `sudo docker ps` does not show it. For all commands on this page, open that user's shell and select this Docker:

```bash
sudo -u deploy -H bash
```

```bash
export DOCKER_HOST=unix:///run/user/$(id -u)/docker.sock && cd /opt/doeshka
```

## Status and logs

```bash
docker compose ps
```

```bash
docker compose logs --tail 50
```

## Roll back manually

Use this if a version passed the check but does not work correctly. The server keeps the last two images:

```bash
docker image ls "$(sed -n 's/^IMAGE_REPO=//p' .env)"
```

Set `IMAGE_TAG` in `.env` to the tag you need and apply it:

```bash
docker compose up -d
```

## Restore the database from a backup

A rollback does not restore the database: migrations only add columns and tables, so the previous version works with the new database too. Restore it only if the data is damaged. Everything entered after the backup will be lost.

```bash
ls -l data/backups
```

```bash
docker compose stop
```

Move the current database away together with its `-wal` and `-shm` files. If they stay next to the restored database, they may corrupt it.

```bash
mkdir data/before-restore && mv data/doeshka.db* data/before-restore/
```

Insert the name of the backup you need:

```bash
cp data/backups/doeshka-DATE.db data/doeshka.db
```

```bash
docker compose up -d
```

Once you are sure that everything is in place, you can delete `data/before-restore`.
