# Development Guide

## Prerequisites

- [Rust](https://rustup.rs) 1.80+
- [Docker](https://docs.docker.com/get-docker/) & Docker Compose
- [sqlx-cli](https://github.com/launchbadge/sqlx/tree/main/sqlx-cli): `cargo install sqlx-cli --no-default-features --features postgres`
- [cargo-tarpaulin](https://github.com/xd009642/tarpaulin) (for coverage): `cargo install cargo-tarpaulin`

---

## Setup

```bash
# 1. Start Postgres
docker compose up -d db

# 2. Configure environment
cp .env.example .env  # defaults work out of the box

# 3. Run migrations
sqlx migrate run

# 4. Seed Plaid Sandbox dummy data for testers (optional)
cargo run --bin seed-sandbox

# 5. Start the server (debug mode — Swagger UI available at /swagger)
cargo run
```

---

## Connecting to live PSQL Database
```bash
psql "postgres://postgres:postgres@localhost:5432/smart_finance"
```

---

## Seeding Plaid Sandbox Data

To populate PostgreSQL with pre-configured tester accounts, linked institutions, financial accounts, and live Plaid Sandbox transactions:

```bash
# 1. Ensure .env has valid PLAID_CLIENT_ID and PLAID_SECRET credentials
# 2. Run the seeder
cargo run --bin seed-sandbox

# To reset tester accounts and re-sync fresh sandbox data:
cargo run --bin seed-sandbox -- --reset
```

The seeder creates 4 tester accounts configured in [`fixtures/sandbox-users.json`](../fixtures/sandbox-users.json) with default password `Password123`:
- `jeremy@test.com` (`custom_jfrank` / `pass_good`)
- `libby@test.com` (`custom_lfoley` / `pass_good`)
- `mitchell@test.com` (`custom_mlevy` / `pass_good`)
- `christian@test.com` (`custom_cfarrell` / `pass_good`)

---

## Running Tests

```bash
cargo test
```

Integration tests require Postgres to be running (`docker compose up -d db`).

---

## Local CI Pipeline

`cicd.sh` mirrors `.github/workflows/ci.yml` exactly. It auto-installs `sqlx-cli` and `cargo-tarpaulin` if they are missing.

```bash
./cicd.sh              # full pipeline (migrate, fmt, clippy, build, coverage, openapi)
./cicd.sh --reset      # resets the database and then runs the full pipeline
./cicd.sh fmt          # formatting check only
./cicd.sh clippy       # clippy only
./cicd.sh test         # tests + coverage only
./cicd.sh openapi      # regenerate docs/openapi.json
```

Coverage reports are written to `docs/coverage/` (gitignored).

---

## Coverage Configuration

Coverage thresholds and file exclusions live in the tarpaulin config files — edit these to adjust:

| File | Profile | Threshold |
|---|---|---|
| [`tarpaulin.toml`](../tarpaulin.toml) | Unit tests (`--run-types Tests`) | ≥ 85% |
| [`tarpaulin-integration.toml`](../tarpaulin-integration.toml) | Integration tests (`--run-types Bins`) | ≥ 75% |

---

## Environment Variables

Copy `.env.example` to `.env`. The defaults match the Docker Compose Postgres service.

| Variable | Description |
|---|---|
| `DATABASE_URL` | Postgres connection string |
| `FRONTEND_URL` | Allowed CORS origin |
| `BIND_ADDRESS` | Server bind address (e.g. `127.0.0.1:3001`) |
| `RUST_LOG` | Log level (e.g. `debug`, `info`) |

## Deploying with Docker

### Deploy

```bash
bash deploy/deploy.sh # branch optional, ex. bash deploy/deploy.sh containerize
```

The script runs these steps, and the order matters:

1. `git switch <branch>` and `git pull --ff-only origin <branch>`.
2. Start the database and wait until it is healthy (`up -d --wait db`).
3. Run migrations (`sqlx migrate run`).
4. Run seeder (no reset).
5. Build the backend image.
6. Build the other images and start everything.

### Automatic updates (auto-pull)

On the lab VM, cron runs [`deploy/auto-pull.sh`](../deploy/auto-pull.sh) every 30 minutes. It checks GitHub, and if `main` has new commits it fast-forwards the checkout and runs `deploy/deploy.sh main` (the steps above). If nothing changed it exits after one log line.

> **`main` is deployed automatically.** Merge only pull requests whose CI passes. A broken `main` reaches the VM within 30 minutes.

The script only fast-forwards. It stops with an error in the log, and deploys nothing, if the VM checkout is not on `main`, has uncommitted edits, or has local commits. Don't edit files on the VM: make the change in a PR. If that happens, fix the checkout by hand (for example `git status`, then `git stash` or `git checkout -- <file>`). The next run picks up from there.

**Install** (once, as the VM user that owns the checkout):

1. Clone the repo to `~/smart-finance` and create `.env` there.
2. Make sure that user can run Docker without `sudo` (`sudo usermod -aG docker $USER`, then log in again). `cargo` and `sqlx` must be in `~/.cargo/bin`.
3. Create the log file:

   ```bash
   sudo touch /var/log/auto-pull.log && sudo chown "$USER" /var/log/auto-pull.log
   ```

4. Run `crontab -e` and add:

   ```
   */30 * * * * flock -n /tmp/auto-pull.lock $HOME/smart-finance/deploy/auto-pull.sh >> /var/log/auto-pull.log 2>&1
   ```

   `flock -n` skips a run while a slow build from the previous run is still going. If the checkout is somewhere else, change the path and put `REPO_DIR=/path/to/checkout` before the script.

**Check the log:**

```bash
tail -f /var/log/auto-pull.log
```

Each run prints timestamped lines: `checking origin/main`, then `no changes`, or `pulled <old> -> <new>`, `rebuilding`, `rebuild finished`, or an `error: ...` line. The services' own logs survive rebuilds in `logs/backend/` and `logs/ai-service/` in the checkout.

**Run it now by hand** (same lock, so it can't overlap with cron):

```bash
flock -n /tmp/auto-pull.lock ~/smart-finance/deploy/auto-pull.sh
```

**Turn it off:** run `crontab -e` and put `#` in front of the line, or delete it. Running containers keep running.
