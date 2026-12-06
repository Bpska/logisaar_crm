# Backup & restore runbook

Two things need backing up: the Postgres database and the file storage (uploaded
files — brand assets, attachments, invoices PDFs if cached, onboarding uploads).

## 1. Postgres (`pg_dump`)

Daily logical dump, compressed, kept for 30 days:

```bash
#!/usr/bin/env bash
# backup-db.sh
set -euo pipefail
STAMP=$(date +%Y%m%d-%H%M%S)
OUT_DIR=/var/backups/logisaar-crm/db
mkdir -p "$OUT_DIR"
pg_dump "$DATABASE_URL" --format=custom --file="$OUT_DIR/logisaar_crm-$STAMP.dump"
find "$OUT_DIR" -name '*.dump' -mtime +30 -delete
```

`DATABASE_URL` is the same connection string the API uses
(`postgresql://postgres:bps@localhost:5432/logisaar_crm?schema=public` locally; use the
production URL and a read replica / low-traffic window in production). `--format=custom`
gives a compressed, restorable-with-`pg_restore` dump — do not use plain SQL dumps for
anything beyond ad-hoc inspection.

Cron (2:15 AM daily, off-peak for an Indian-hours business):

```cron
15 2 * * * DATABASE_URL="postgresql://postgres:bps@localhost:5432/logisaar_crm" /opt/logisaar-crm/backup-db.sh >> /var/log/logisaar-backup.log 2>&1
```

Ship `$OUT_DIR` off the host nightly (S3/MinIO `aws s3 sync`, or `rclone sync`) so a dump
survives the host being lost, not just disk failure.

### Restore

```bash
# Into a NEW empty database (never restore over a live one in place):
createdb logisaar_crm_restore
pg_restore --dbname=logisaar_crm_restore --clean --if-exists --no-owner logisaar_crm-20261106-021500.dump

# Verify row counts / spot-check, then promote: stop the API, rename databases,
# update DATABASE_URL (or swap the restored DB's name to logisaar_crm), restart the API.
```

For point-in-time recovery beyond the last nightly dump, enable WAL archiving
(`archive_mode = on`, `archive_command` shipping WAL segments to the same bucket) — not
required for the current scale, but the dump schedule above only gives daily granularity.

## 2. File storage

- **Local disk driver** (`STORAGE_DRIVER=local`, default): files live under `apps/api/uploads`.
  Sync that directory the same way as the DB dumps:

  ```bash
  rsync -a --delete /opt/logisaar-crm/apps/api/uploads/ /var/backups/logisaar-crm/uploads/
  # or, to object storage:
  aws s3 sync /opt/logisaar-crm/apps/api/uploads s3://logisaar-crm-backups/uploads --delete
  ```

  Run this right after the DB dump in the same cron job so the two stay consistent
  (a `files` row and its bytes should age together).

- **S3-compatible driver** (`STORAGE_DRIVER=s3`, `S3_ENDPOINT` set — e.g. MinIO or AWS S3
  itself): the bucket (`S3_BUCKET`, default `logisaar-crm`) is already durable storage.
  Still take a periodic bucket-to-bucket sync for the "someone deleted the bucket" case:

  ```cron
  30 2 * * * aws s3 sync s3://logisaar-crm s3://logisaar-crm-backups --source-region ap-south-1
  ```

  If using real AWS S3, turn on versioning and a lifecycle policy instead of a manual sync.

### Restore

Local: `rsync` (or `aws s3 sync`) the backup back into `UPLOAD_DIR` before starting the API.
S3: sync the backup bucket back into the live bucket, or just repoint `S3_BUCKET` at the
backup bucket temporarily. Either way, `files.bucket` / `files.storage_key` in the restored
database dump must match the storage location you restore into.

## Combined restore order

1. Restore the database dump first (`pg_restore`, see above).
2. Restore file storage to match that dump's timestamp as closely as possible.
3. Start the API against the restored database and verify `/health`, then spot-check a
   few client files download correctly before pointing traffic at it.

## What is intentionally NOT covered here

Redis (BullMQ queues) is not backed up — it only holds in-flight/transient job state, not
source-of-truth data; losing it loses queued jobs (emails/WhatsApp mid-send, scheduled
reminders), not records. Re-run any affected sends manually after a Redis loss.
