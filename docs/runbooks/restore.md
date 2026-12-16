# Runbook: restore the database from a backup

Dumps are made daily by [`infra/backup/pg-backup.sh`](../../infra/backup/pg-backup.sh) (setup:
[backup.md](backup.md)). They are custom-format (`pg_dump -Fc`) files named
`arpeglow-<db>-<UTC timestamp>.dump`, kept 7 days in the backup bucket.

Design §11 requires **one restore drill before launch**. Record it in the [drill log](#drill-log).

> The VM's backup service account can only create objects. It cannot read them. **Downloading a
> dump always uses the owner's own account**, from the owner's machine.

Variables used below:

```bash
PROJECT=dogwood-dryad-198618
ZONE=us-west1-b
BUCKET=gs://arpeglow-backups-<suffix>
```

## 1. Get a dump

On the owner's machine:

```bash
gcloud storage ls -l $BUCKET                 # newest last; pick one
gcloud storage cp $BUCKET/arpeglow-yt2midi-<stamp>.dump .
```

To restore on the VM, copy it there (the VM is IPv6-only, so go through IAP):

```bash
gcloud compute scp --zone=$ZONE --project=$PROJECT --tunnel-through-iap \
  arpeglow-yt2midi-<stamp>.dump free-vm:~/
```

Every command below reads the dump from standard input, so it does not need to be inside the
container. `DB=yt2-midi-db-1` is the production container name (Compose project `yt2-midi`, service
`db`). Check it with `sudo docker ps`.

## 2a. Disaster recovery: restore into a fresh database

Use this when the data volume is lost or broken: a new VM, or a recreated `yt2-midi_pgdata` volume.

1. Stop the app so nothing writes while you restore:

   ```bash
   cd ~/yt2-midi/infra          # wherever docker-compose.vm.yml and .env live on the VM
   sudo docker compose -f docker-compose.vm.yml --env-file .env stop app
   ```

2. Start only the database. With an empty volume, the image creates an empty `POSTGRES_DB` owned by
   `POSTGRES_USER` from `.env`:

   ```bash
   sudo docker compose -f docker-compose.vm.yml --env-file .env up -d --wait db
   ```

   If the volume still holds a broken database you want to replace, first keep a copy of it
   (`sudo docker run --rm -v yt2-midi_pgdata:/v -v ~/:/out alpine tar czf /out/pgdata-broken.tgz -C /v .`),
   then `sudo docker compose … down`, `sudo docker volume rm yt2-midi_pgdata`, and start `db` again.

3. Make sure the database is empty:

   ```bash
   sudo docker exec yt2-midi-db-1 sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "\dt"'
   ```

   Expect `Did not find any relations.`

4. Restore in one transaction, stopping on the first error:

   ```bash
   sudo docker exec -i yt2-midi-db-1 sh -c \
     'exec pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --no-owner --exit-on-error --single-transaction' \
     < ~/arpeglow-yt2midi-<stamp>.dump
   ```

   A non-zero exit means nothing was restored. Fix the cause, recreate the empty database and retry.

5. Run the [verification queries](#3-verify) with `TARGET` empty (it then checks `$POSTGRES_DB`).

6. Start the app. `schema_migrations` came back with the dump, so the app applies only migrations
   newer than the dump:

   ```bash
   sudo docker compose -f docker-compose.vm.yml --env-file .env up -d app
   sudo docker compose -f docker-compose.vm.yml --env-file .env logs --tail 50 app
   ```

7. Anything written after the dump's timestamp is lost: up to a day. Sessions in the dump still
   work. Devices that synced after the dump have cursors ahead of the server; see
   [Limitations](#limitations).

## 2b. Drill: restore into a scratch database

The drill restores next to the live database and never touches it. It works the same on the VM
(`yt2-midi-db-1`) and on a local dev database (`yt2-midi-dev-db-1`; drop `sudo` there, WSL docker, see the
[Development](../../README.md#development) section).

```bash
DB=yt2-midi-db-1            # or yt2-midi-dev-db-1 for a local drill
DUMP=~/arpeglow-yt2midi-<stamp>.dump

sudo docker exec "$DB" sh -c 'dropdb -U "$POSTGRES_USER" --if-exists restore_drill && createdb -U "$POSTGRES_USER" restore_drill'
sudo docker exec -i "$DB" sh -c \
  'exec pg_restore -U "$POSTGRES_USER" -d restore_drill --no-owner --exit-on-error --single-transaction' \
  < "$DUMP"
echo "restore exit: $?"     # must be 0
```

Run the [verification queries](#3-verify) with `TARGET=restore_drill`, run them again with
`TARGET=` to compare with the live database, then clean up:

```bash
sudo docker exec "$DB" sh -c 'dropdb -U "$POSTGRES_USER" restore_drill'
rm -f "$DUMP"
```

**Never restore over the live database (`yt2midi`) for a drill.** On the shared local dev database
this also applies: other work uses it.

The dump holds every user's synced data. Delete local copies when you are done.

## 3. Verify

`DB` is the container. `TARGET` is the database to check: `restore_drill` for a drill, empty for
the database named by the container's `POSTGRES_DB`.

```bash
TARGET=restore_drill
sudo docker exec -i -e TARGET="$TARGET" "$DB" sh -c 'psql -U "$POSTGRES_USER" -d "${TARGET:-$POSTGRES_DB}" -v ON_ERROR_STOP=1' <<'SQL'
-- Migrations: the highest version must match the app version the dump came from
SELECT max(version) AS migration, count(*) AS migrations FROM schema_migrations;

-- Accounts (migration 006)
SELECT (SELECT count(*) FROM accounts)                         AS accounts,
       (SELECT count(*) FROM account_identities)               AS identities,
       (SELECT count(*) FROM account_sessions)                 AS sessions,
       (SELECT count(*) FROM practice_players)                 AS practice_players,
       (SELECT count(*) FROM practice_players WHERE account_id IS NOT NULL) AS claimed_players;

-- Synced data (migration 007; NULL means the table does not exist yet in this dump)
SELECT to_regclass('sync_items') AS sync_items_table;
SQL

# Only when sync_items exists (after migration 007 is deployed):
sudo docker exec -i -e TARGET="$TARGET" "$DB" sh -c 'psql -U "$POSTGRES_USER" -d "${TARGET:-$POSTGRES_DB}" -v ON_ERROR_STOP=1' <<'SQL'
SELECT collection, count(*) FILTER (WHERE NOT deleted) AS live, count(*) FILTER (WHERE deleted) AS tombstones,
       pg_size_pretty(sum(size)) AS bytes
FROM sync_items GROUP BY collection ORDER BY collection;
-- The per-account counter must match the bytes stored
SELECT count(*) AS accounts_with_wrong_sync_bytes
FROM accounts a
WHERE a.sync_bytes <> COALESCE((SELECT sum(size) FROM sync_items s WHERE s.account_id = a.id), 0);
SQL
```

The counts should equal the live database's counts at the time of the dump, give or take writes
since then. `accounts_with_wrong_sync_bytes` should be `0` if `sync_bytes` counts exactly the sum of
`size` as the design says (§4.2, §7.2). This query follows the design, not tested code: check it
against G2's implementation before treating a non-zero result as a bad restore.

A quick functional check after a real restore (2a): open the site, sign in, and confirm that synced
chord sheets and songs appear.

## Limitations

- **Restore point is up to a day old.** A device that synced after the dump has a cursor (version)
  higher than the restored `accounts.sync_seq`. Until the server's counter passes it again, pull
  sees nothing new for that device. If this happens after a real restore, raise every counter above
  any version a device could have seen:
  `UPDATE accounts SET sync_seq = sync_seq + 1000000, sync_purged_seq = sync_seq + 1000000;`
  This makes devices with old cursors do a full resync (§7.3 `resync`), which compares against local
  data instead of applying deletes. Do it before starting the app, and check it against G2's sync
  implementation first: this note follows the design, not tested code.
- The dump does not include `infra/.env` (secrets) or the Tailscale state. Keep those elsewhere.
- Restoring needs PostgreSQL 17 tools; use the same `postgres:17-alpine` image as production.

## Drill log

Record every drill (local or production). The launch checklist needs at least one **production**
drill.

| Date (UTC) | Where (prod VM / local dev) | Dump used | Restore result | Counts match | Done by | Notes |
|---|---|---|---|---|---|---|
| 2026-12-16 | local dev (`yt2-midi-dev-db-1`) | dump made by `pg-backup.sh --local-dir`, 147 KB, 114 entries | ok, exit 0 | yes (6 migrations; accounts, identities, practice players) | G5 agent | Script dry run only; not the launch drill. `sync_items` not present yet (migration 007 not merged) |
| | prod VM | | | | owner | **Launch drill: still to do** |
