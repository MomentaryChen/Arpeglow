# Runbook: daily database backups to Cloud Storage

This sets up the daily `pg_dump` that [account-sync-design.md §11](../account-sync-design.md#11-backups)
requires **before** `PUBLIC_ORIGIN` is set in production. Restoring is in [restore.md](restore.md).

Everything here is done by the owner, by hand. Nothing in the repository runs these commands.

| Piece | File |
|---|---|
| Backup script | [`infra/backup/pg-backup.sh`](../../infra/backup/pg-backup.sh) |
| systemd service | [`infra/backup/arpeglow-backup.service`](../../infra/backup/arpeglow-backup.service) |
| systemd timer (daily, `Persistent=true`, up to 30 min random delay) | [`infra/backup/arpeglow-backup.timer`](../../infra/backup/arpeglow-backup.timer) |

## How it works

1. The timer starts the service once a day at about 03:30 UTC.
2. The script finds the database container by its Compose labels (project `yt2-midi`, service
   `db`; override with `COMPOSE_PROJECT`, `DB_SERVICE` or `PG_CONTAINER`).
3. It runs `pg_dump -Fc` **inside** the container, as the container's own `POSTGRES_USER` and
   `POSTGRES_DB`. The password never leaves the container, and no secret is stored on disk for the
   backup.
4. It checks the dump with `pg_restore --list`.
5. It uploads `arpeglow-<db>-<UTC timestamp>.dump` to the bucket root with
   `gcloud storage cp`. Credentials come from the VM's service account through the metadata
   server.
6. Any failed step logs `pg-backup: FAILED: …` and exits non-zero, so the unit shows as failed.
   The temp directory is always removed.

The bucket deletes each dump 7 days after it was written. The VM can only **create** objects. It
cannot read, overwrite or delete them, so a compromised VM cannot destroy the backups.

## Free-tier sizing (checked 2026-12-16)

Cloud Storage Always Free, from the
[free-tier page](https://docs.cloud.google.com/free/docs/free-cloud-features) and the
[pricing page](https://cloud.google.com/storage/pricing):

| Resource | Free per month | Our use |
|---|---|---|
| Standard storage | **5 GB-months**, only in `us-west1`, `us-central1`, `us-east1`, **summed across those regions** | ≤ 4.2 GB-months (below) |
| Class A operations | 5,000 | about 30 uploads, a few operations each |
| Class B operations | 50,000 | almost none (the VM never reads) |
| Data transfer out | 100 GB from North America (China and Australia excluded) | only when the owner downloads a dump to restore |

Standard storage has no minimum storage duration (same pricing page), so a dump deleted after
7 days is billed for 7 days only.

Upload traffic is about 30 × 0.6 GB = 18 GB a month from the VM to the bucket. It does **not** use
the e2-micro's 1 GB internet egress allowance: the
[network pricing page](https://cloud.google.com/vpc/network-pricing) lists "Data transfer to a
different Google Cloud service within the same region using an external IP address or an internal
IP address" as **no charge**. The VM and the bucket are both in `us-west1`, so keep it that way.

### Storage arithmetic (design §11 with real numbers)

- The dump is about the synced bytes (MIDI and TAB files barely compress) plus the rest of the
  database. With `SYNC_TOTAL_QUOTA_MB = 500`, one dump is at most about **0.6 GB**. Today it is far
  smaller: the dev database dumps to about 150 KB.
- With one dump a day, each kept 7 days, there are 7 dumps at any time:
  **7 × 0.6 GB = 4.2 GB-months**, under the 5 GB-months free tier with 0.8 GB to spare.
- **Two settings are needed to keep this true:**
  - **Soft delete off.** New buckets get a default 7-day soft delete, and
    ["soft-deleted objects continue to accrue storage charges until their retention period
    expires"](https://docs.cloud.google.com/storage/docs/soft-delete). Objects removed by lifecycle
    rules are soft-deleted too. With it on, each dump is billed for 14 days: 14 × 0.6 = 8.4 GB-months,
    3.4 GB over the free tier.
  - **Lifecycle rule with only an `age` condition.** Lifecycle deletes are asynchronous and can lag a
    day or more. Per the [lifecycle page](https://docs.cloud.google.com/storage/docs/lifecycle), you
    are not charged after the expiration time even if deletion is late, but only when soft delete is
    disabled, the `Delete` rule has only an `age` condition, and the object has no holds. The
    commands below meet all three.
- The 5 GB is shared with every other bucket in the three free regions. Check what is already there
  (step 0). If the dumps grow toward the cap, lower `SYNC_TOTAL_QUOTA_MB`, keep fewer days, or
  accept a few cents a month.

## IPv6-only VM and `storage.googleapis.com`

`free-vm` has an external IPv6 address and no external IPv4. Google's page
[Access APIs from VMs with external IP addresses](https://docs.cloud.google.com/vpc/docs/access-apis-external-ip)
says a VM can reach Google APIs over IPv6 when:

- it has an external `/96` IPv6 range, and its traffic uses those addresses as source;
- the VPC has an IPv6 default route (`::/0`) to the default internet gateway. That route is added
  automatically when external IPv6 is enabled on the subnet;
- egress firewall rules allow it (the default allow-egress rule does);
- for default domains such as `storage.googleapis.com`, "no special DNS configuration is required".

`free-vm` meets these on paper (its subnet is dual-stack with external IPv6 since 2026-10-16), and
the [Private Google Access configuration page](https://docs.cloud.google.com/vpc/docs/configure-private-google-access)
says "A VM with an external IPv4 or IPv6 address assigned to its network interface doesn't need
Private Google Access". **This has not been tested on the VM.** Step 4 below checks it.

If the check fails: enable Private Google Access on the subnet. It is a subnet setting, and the
network pricing page lists traffic from internal addresses to Google services as no charge, but it
is **untested** for this VM. Do not add an external IPv4 or Cloud NAT: both are billed.

```bash
gcloud compute networks subnets update default --region=us-west1 --enable-private-ip-google-access
```

## Who may write: least privilege

Choice: **a dedicated service account with `roles/storage.objectCreator` on this bucket only.**

- The VM's default Compute Engine service account usually holds the project-wide **Editor** role.
  Giving the VM a storage read-write scope with that account would let anything on the VM write,
  read and delete every bucket in the project, including these backups.
- `roles/storage.objectCreator` grants `storage.objects.create` only. The script is written so that
  this is enough
  ([IAM permissions for gcloud storage](https://docs.cloud.google.com/storage/docs/access-control/iam-gcloud)):
  - it uploads to the **bucket root** (`gs://bucket/`), because a destination with an object path
    also needs `storage.objects.list`;
  - every object name is unique (UTC timestamp), so nothing is overwritten (that would need
    `storage.objects.delete`);
  - **parallel composite uploads are off**
    (`CLOUDSDK_STORAGE_PARALLEL_COMPOSITE_UPLOAD_ENABLED=False`), because they need
    `storage.objects.delete` and `storage.buckets.get`.
- The access scope must still allow writing to Cloud Storage. Scopes cap what the service account
  can do, so `storage-rw` (`devstorage.read_write`) plus bucket-level IAM means "create objects in
  this bucket, nothing else".
- **Changing a VM's service account or scopes requires stopping the VM**
  ([docs](https://docs.cloud.google.com/compute/docs/instances/change-service-account)). The site is
  down for a minute or two. The ephemeral external IPv6 address may change, which does not affect
  Tailscale Funnel.

If the first upload fails with a permission error naming `storage.objects.list` or
`storage.buckets.get`, grant only that one permission through a custom role on the bucket. Do not
grant `roles/storage.objectViewer`: it would let the VM read every dump.

## Setup (owner, once)

Run these from the owner's machine with an account that is Owner on the project. Variables:

```bash
PROJECT=dogwood-dryad-198618
ZONE=us-west1-b
BUCKET=gs://arpeglow-backups-<random-suffix>   # bucket names are global; pick a unique one
SA=arpeglow-backup@${PROJECT}.iam.gserviceaccount.com
```

### 0. Look at what exists

```bash
# Current service account and scopes of the VM: keep a copy of this output
gcloud compute instances describe free-vm --zone=$ZONE --project=$PROJECT --format="yaml(serviceAccounts)"

# Other buckets in the three free regions share the 5 GB free tier (check other projects on the
# same billing account too)
gcloud storage buckets list --project=$PROJECT --format="table(name,location,default_storage_class)"
gcloud storage du --summarize --readable-sizes gs://<each-bucket-in-a-free-region>
```

### 1. Bucket

```bash
gcloud storage buckets create $BUCKET --project=$PROJECT \
  --location=us-west1 --default-storage-class=STANDARD \
  --uniform-bucket-level-access --public-access-prevention \
  --soft-delete-duration=0

cat > lifecycle.json <<'EOF'
{ "rule": [ { "action": { "type": "Delete" }, "condition": { "age": 7 } } ] }
EOF
gcloud storage buckets update $BUCKET --lifecycle-file=lifecycle.json

# Check: location US-WEST1, STANDARD, uniform access, soft delete 0, lifecycle rule present
gcloud storage buckets describe $BUCKET \
  --format="yaml(location,default_storage_class,uniform_bucket_level_access,soft_delete_policy,lifecycle_config)"
```

Do not turn on object versioning or retention policies: both keep deleted dumps around and bill
them.

### 2. Service account

```bash
gcloud iam service-accounts create arpeglow-backup --project=$PROJECT \
  --display-name="Arpeglow DB backup (create objects in the backup bucket only)"

# No project-level roles. Bucket-level create only:
gcloud storage buckets add-iam-policy-binding $BUCKET \
  --member="serviceAccount:$SA" --role=roles/storage.objectCreator
```

If step 0 showed that the VM's current account is used for anything else (for example the Ops
Agent writing logs or metrics), also grant the new account `roles/logging.logWriter` and
`roles/monitoring.metricWriter` at project level, and keep the `logging-write` and
`monitoring-write` scopes below. Otherwise leave them out.

### 3. Attach it to the VM (downtime: a minute or two)

```bash
gcloud compute instances stop free-vm --zone=$ZONE --project=$PROJECT
gcloud compute instances set-service-account free-vm --zone=$ZONE --project=$PROJECT \
  --service-account=$SA --scopes=storage-rw,logging-write,monitoring-write
gcloud compute instances start free-vm --zone=$ZONE --project=$PROJECT
```

Then check the site and the Tailscale Funnel are back up.

### 4. On the VM: check reachability and the account

```bash
gcloud compute ssh free-vm --zone=$ZONE --project=$PROJECT --tunnel-through-iap
```

```bash
getent ahostsv6 storage.googleapis.com | head -3      # expect AAAA addresses
curl -6 -sS -o /dev/null -w '%{http_code}\n' https://storage.googleapis.com/   # any HTTP code (e.g. 400) = reachable
curl -sS -H 'Metadata-Flavor: Google' \
  http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/email   # expect arpeglow-backup@…
command -v gcloud docker                              # both must exist (gcloud ships with GCE Debian images)
```

If `curl -6` times out, see [IPv6-only VM](#ipv6-only-vm-and-storagegoogleapiscom) above.

### 5. Install the script and units

Copy the three files from `infra/backup/` to the VM (for example with
`gcloud compute scp --tunnel-through-iap`), then on the VM:

```bash
sudo install -m 0755 pg-backup.sh /usr/local/sbin/arpeglow-pg-backup
sudo install -m 0644 arpeglow-backup.service arpeglow-backup.timer /etc/systemd/system/
sudo install -d -m 0755 /etc/arpeglow
echo 'BACKUP_BUCKET=gs://arpeglow-backups-<random-suffix>' | sudo tee /etc/arpeglow/backup.env
sudo systemctl daemon-reload

# First run by hand and read the log
sudo systemctl start arpeglow-backup.service
sudo journalctl -u arpeglow-backup.service -n 20 --no-pager   # expect "pg-backup: uploaded to …" and "done"

sudo systemctl enable --now arpeglow-backup.timer
systemctl list-timers arpeglow-backup.timer
```

From the owner's machine, the dump should be listed:

```bash
gcloud storage ls -l $BUCKET
```

Then do the [restore drill](restore.md) once and record it there.

## Checking on it

- `systemctl list-timers arpeglow-backup.timer`: last and next run.
- `systemctl status arpeglow-backup.service` / `journalctl -u arpeglow-backup.service`: a failed run
  shows `pg-backup: FAILED: …`.
- `gcloud storage ls -l $BUCKET` (owner): about 7 dumps, the newest less than a day old.
- There is no alerting. Check after deploys and now and then.

## Limitations

- There is no failure alert beyond the systemd journal.
- One region, one bucket, same project as the VM. A deleted project loses both.
- Dumps are not encrypted beyond Google's default encryption at rest. Only the owner's account can
  read them.
- Up to a day of data can be lost (one dump a day).
