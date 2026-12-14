# Migrate from Supabase

One-time script that copies production data out of Supabase (Postgres, Supabase Auth, Supabase Storage) into the new Postgres database (Drizzle schema plus Better Auth tables) and the R2 bucket.

It reads the Supabase database inside a single read-only transaction, so it sees one consistent snapshot and Postgres rejects any write on that connection. That connection is closed as soon as the read is done, before anything is written or copied. It writes the destination database inside one transaction: either every table lands or none does. Files are copied after the database part commits.

## What gets migrated

| Supabase | New database |
| --- | --- |
| `auth.users` | `user` (same ids) |
| `auth.identities` plus `auth.users.encrypted_password` | `account` |
| `organizations` | `organization` |
| `user_organizations` plus `organizations.owner_id` | `member` |
| `songs` | `songs` |
| `songs.files` and `songs.keyed_files` JSON | `song_files`, one row per stored object |
| `setlists`, `setlist_songs` | `setlists`, `setlist_songs` |
| `user_settings` | `user_settings`, one row per user |
| `join_codes` | `join_codes` |
| Storage bucket `song-files` | R2 bucket, same object paths |

Password hashes are copied unchanged. `src/server/auth.ts` verifies bcrypt hashes, so people keep their passwords.

## What is deliberately not migrated

Sessions are not migrated, so everyone signs in again after cutover. `song_keys` is derived data and is left behind. The `used_by_name` and `used_by_email` columns of `join_codes` are dropped because the new table links to the user instead. Deleted users (`deleted_at` set) and users with no email are skipped, along with their memberships, settings and identities. Identities from providers other than email, Google and GitHub are skipped and counted.

## Prerequisites

The destination database must already have the schema: run `npm run db:migrate` against it first. It should be empty. Rows that are already there under the same primary key are left as they are, never updated.

Put the variables in a file that git ignores, for example `.env.migration.local` (`*.local` is in `.gitignore`):

```
SUPABASE_DB_URL=postgresql://postgres.<ref>:<password>@<host>:5432/postgres
DATABASE_URL=postgresql://<user>:<password>@<new-host>/<database>
SUPABASE_URL=https://<ref>.supabase.co
SUPABASE_SERVICE_ROLE_KEY=<service role key>
R2_BUCKET=<bucket>
R2_ACCESS_KEY_ID=<key id>
R2_SECRET_ACCESS_KEY=<secret>
R2_ACCOUNT_ID=<account id>
```

`S3_ENDPOINT` can stand in for `R2_ACCOUNT_ID`. A dry run and `--skip-files` need only the two database URLs. `--only-files` needs everything except `DATABASE_URL`. The script stops before connecting and names every variable that is missing.

`SUPABASE_DB_URL` needs a role that can read the `auth` schema, which the `postgres` role can. Use the direct connection or the session pooler.

The script refuses to run when both URLs name the same host, port and database, and it refuses any destination that has an `auth.users` table.

## Commands

Dry run. Does the full database part, verifies it, rolls it back, copies no files:

```
npx tsx --env-file=.env.migration.local scripts/migrate-from-supabase/main.ts --dry-run
```

Real run, database then files:

```
npx tsx --env-file=.env.migration.local scripts/migrate-from-supabase/main.ts
```

Files only, to retry objects that failed. It does not touch the destination database:

```
npx tsx --env-file=.env.migration.local scripts/migrate-from-supabase/main.ts --only-files
```

Other flags: `--skip-files` migrates the database only, and `--concurrency N` sets how many files are copied at once (default 4, at most 32).

Running it a second time is safe. Inserts use `ON CONFLICT DO NOTHING` on the primary key and every generated id is derived from source data, so a rerun inserts only what is missing. A rerun does not pick up edits made in Supabase to rows that were already copied. For that, start again from an empty destination.

## Reading the report

The report prints at the end of every run, including a dry run. The exit code is 0 when the last line says `Result: OK` and 1 otherwise.

The Database table has one line per destination table. `source` is the number of rows read from Supabase (for `song_files`, the number of JSON entries found). `derived` counts rows the script adds that have no source row: owner memberships and credential accounts for users who have a password but no `email` identity. `mapped` is what the script wants in the destination, `inserted` is what this run wrote, `present` is what was already there, and `skipped` is what was left out. `source + derived` always equals `mapped + skipped`.

"Skipped rows" gives the reason for each skip. "Notes" counts rows that were changed on the way in, such as a role that was not owner, admin or member and became member. "Details" lists ids to look at by hand: users banned in Supabase (they are migrated and can sign in, because the new app has no ban), organizations whose owner was skipped and so have no owner, and each file path that appeared more than once.

"Files" gives totals, then the path of every object that was missing in Supabase Storage and every object that failed after three tries. A missing object is not an error: the `song_files` row exists and the app will show a chart it cannot open. Failed objects make the run fail; rerun with `--only-files`.

"Verification" compares the destination with the plan, inside the same transaction, before commit. It lists expected rows that are absent, tables holding a different number of rows than the migration produced, organizations without an owner row for their owner, and password accounts that ended up without a hash. A table with more rows than expected means the destination was not empty, which is also what you see if you rerun the full migration after people have started using the new app. A discrepancy does not undo a real run: the data is committed, files are copied, and the exit code is 1.

"Failures" lists anything that stopped a part of the run. If the database part fails, the transaction is rolled back, nothing is written, and files are not copied. The usual cause is a destination row that already uses an email, slug, file path or join code under a different id; the message gives the source ids.

The script prints counts, ids and storage paths. It never prints passwords, hashes, keys or connection strings.

## Things the mapping decides for you

A path listed in both `files` and `keyed_files` becomes one `song_files` row, because `song_files.path` is unique. The entry under a real key wins, so the chart keeps its key. The 2025-06 keyed-files migration copied every legacy file under a `"default"` key; those entries are stored with no musical key, the same as legacy `files`.

Keyed uploads were saved without an `id` or timestamps. Their row id is derived from the path and their timestamps come from the song.

Emails are lowercased. If two users then share an email, the earlier one is kept and the other is skipped as "duplicate email".

## Cutover checklist

1. Create the new database and run `npm run db:migrate` against it. Create the R2 bucket.
2. Run the dry run against production. Read every skip and every line under Details, and fix anything you did not expect in Supabase.
3. Stop writes to the old app (take it offline or put up a maintenance page). Anything written to Supabase after the script starts is not migrated.
4. Run the real migration. Wait for `Result: OK`.
5. If files failed, run `--only-files` until none fail.
6. In the new app, sign in with a password account and with a Google or GitHub account, open a song chart, and open a setlist.
7. Point production at the new database and bucket and deploy.
8. Tell users they need to sign in again.
9. Keep the Supabase project for a few weeks before deleting it, in case something has to be checked against the old data.

## If the connection fails

`self-signed certificate in certificate chain` on `SUPABASE_DB_URL` means `pg` is verifying Supabase's own CA. Either download the CA certificate from the Supabase dashboard and set `NODE_EXTRA_CA_CERTS=<file>`, or add `?sslmode=no-verify` to the URL for this one run.

A `column ... does not exist` or `relation ... does not exist` error while reading means the real schema differs from what `source.ts` selects. Nothing has been written at that point. Fix the query in `source.ts` and run again.
