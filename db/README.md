# MongoDB setup

This folder contains the MongoDB image for production, local development, and CI.

`make dev` in the repository root already starts this database together with the app, and needs no Bun on the host.
The commands below are for running only the database, with the app started separately through Bun.

[Repository overview](../README.md#architecture) · [Stored data and application connection](../src/lib/db/README.md) · [Deployment runbook](../docs/deployment.md)

## Initialization and persistence

```mermaid
flowchart TD
    Image["db/Dockerfile: MongoDB with<br/>init.js"] -->|"start container"| Volume{"Existing database files?"}
    Volume -->|"fresh volume"| Init["Mongo entrypoint runs initialization scripts"]
    Init -->|"bar and map-geocode indexes"| DB[("enstorstark database")]
    Init -->|"development image only"| Demo["seed-dev-users.js"]
    Demo -->|"demo application accounts"| DB
    Volume -->|"existing volume"| DB
    Dev["make dev / standalone db<br/>Makefile"] -->|"development Mongo volume"| DB
    Prod["Production Compose"] -->|"authenticated Mongo;<br/>production volume"| DB
    App["Application startup:<br/>start_mongo"] -->|"connect and ensure runtime<br/>indexes"| DB
    DB -->|"data files survive container<br/>replacement"| Files["Named Docker volume"]
```

`init.js` runs only on a fresh database directory.
Application startup separately ensures runtime indexes, including audit and quota TTL indexes; it does not recreate demo accounts on each request.
The [development Compose stack](../docker-compose.dev.yml), [standalone Makefile](Makefile), and [production Compose stack](../docker-compose.yml) use their own volume definitions.
Starting one does not copy data from another.
CI uses disposable storage.

Review images are stored separately from MongoDB, so recovery needs both database and image backups.

## Run from repo root

The easiest way is to run the Bun scripts from the repository root:

```bash
bun run db:all
```

Available commands:

- `bun run db:build` - build MongoDB image
- `bun run db:run` - run container with persistent volume
- `bun run db:prepare` - ensure the local `admin` account exists with `administrator-dev` as its initial demo password
- `bun run db:all` - run + prepare
- `bun run db:clean` - stop container and remove image
- `bun run db:reset` - clean + delete persistent volume

The underlying Makefile still exists in this folder and can also be called directly.

## Production compose auth

The root `docker-compose.yml` is configured for authenticated MongoDB in deployment scenarios.

Required variables are documented in `.env.example`:

- `MONGO_ROOT_USERNAME`
- `MONGO_ROOT_PASSWORD`
- `APP_MONGO_URI`
- `REVIEW_REQUEST_DISCORD_WEBHOOK_URL` (production delivery, kept out of committed files)

Example flow from repo root:

```bash
cp .env.example .env
# edit .env with strong secrets
docker compose up -d --build
docker compose exec app bun scripts/create-user.js <username>
```

Production initializes the database indexes without creating any application users.
Create accounts explicitly with the command above, which uses the app container's configured MongoDB connection.
Enter the password at the hidden prompt.
MongoDB's root account is separate from application login and is still created by the official entrypoint using the configured credentials.

Note: with authentication enabled, any script/tool connecting to MongoDB must use a URI with credentials and `authSource=admin`.

Production container logs rotate automatically, retaining approximately 100 MB per service before compression.
Mongo keeps normal diagnostics and checks health every 60 seconds, every second while starting.
Existing Mongo containers need a separate maintenance recreation to apply these settings; follow [container logging and Mongo maintenance](../docs/deployment.md#container-logging-and-mongo-maintenance) to preserve the database volume and verify backups before replacement.

## Persistence behavior

The native development commands store data in the `enstorstark-mongodb-data` Docker volume.
The Compose stacks use their own database volumes.

- Use `db:clean` if you want to keep database data.
- Use `db:reset` if you want a full wipe and fresh initialization.

Initialization scripts run only for a fresh data directory.
Rebuilding or restarting keeps existing users, including any demo users seeded by an older production image.

### Retiring legacy demo accounts

Check existing production volumes for legacy demo users before exposure and after restoring an older backup (`v5.0.0-6.3.2`).
The application has no account-disable flag.
Changing the password alone leaves existing sessions active.

1. Confirm a provisioned reviewer can sign in and verify the backup before maintenance.
   Pause application traffic and let in-flight requests finish.
2. In the `enstorstark` database, inspect only `_id` and `username` in `users` for the [development demo users](#development-demo-users).
   Check provisioning records to distinguish legacy seeds from real reviewers with the same names.
   Leave uncertain matches untouched until their ownership is confirmed.
3. For each confirmed demo account, remove the single `users` document matching both its original `_id` and username.
   Remove all `sessions` documents whose `user_id` equals that same ID, preserving its BSON type.
   Leave reviews and their attribution intact.
4. Verify zero matching account and session records before resuming traffic.
   [Session validation](../src/lib/server/auth.ts) requires a matching user on every request.
   Record counts only and keep password hashes and session IDs out of the maintenance record.

## Development demo users

`init.js` creates the bar and map-geocode indexes in every environment.
The development image also includes `seed-dev-users.js` in `/docker-entrypoint-initdb.d/`, so MongoDB's entrypoint creates these application accounts on first initialization:

Seeded demo users:

- `dj` / `dj-demo-password`
- `test` / `test-dev-password`

These are public demo passwords, stored as Argon2 hashes in the database.
Development Compose, CI Compose, and the native database Makefile explicitly build the `development` target.
The native `db:all` command runs `db:prepare` to create the local `admin` account with the demo password `administrator-dev` if the account is missing.
This command connects directly to `127.0.0.1:27017/enstorstark` regardless of the app’s `MONGO_URI` or Bun’s automatically loaded `.env`.
Existing local volumes keep their stored credentials.
If an older demo password falls below the login minimum, provision a new local editor to keep the volume and its reviews.

## Dockerfile

The Dockerfile uses the official `mongo:7` image.
The shared `base` stage contains only `init.js`.
The `development` target adds the demo-user script.
The final `production` target inherits only from `base`, so an ordinary build without `--target` also contains no demo-user script.
Production Compose selects `production` explicitly.
