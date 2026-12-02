#!/usr/bin/env bash
# auto-pull.sh: redeploy the lab VM whenever `main` on GitHub has new commits.
#
# Each run fetches origin/main. If it matches HEAD the script exits quietly.
# Otherwise it fast-forwards the checkout and runs deploy/deploy.sh main
# (database, migrations, image builds, containers).
#
# It only ever fast-forwards. If someone edited or committed files directly on
# the VM, the pull stops with an error in the log instead of merging or
# discarding their work. Fix the checkout by hand, and the next run picks up.
#
# Install on the VM (as the user that owns the checkout and is in the docker
# group). Run `crontab -e` and add this line:
#
#   */30 * * * * flock -n /tmp/auto-pull.lock $HOME/smart-finance/deploy/auto-pull.sh >> /var/log/auto-pull.log 2>&1
#
# flock -n skips a run while the previous one (a slow build) still holds the
# lock. Create the log file once first:
#   sudo touch /var/log/auto-pull.log && sudo chown "$USER" /var/log/auto-pull.log
#
# Run by hand (same lock, so it can't overlap with cron):
#   flock -n /tmp/auto-pull.lock ~/smart-finance/deploy/auto-pull.sh
#
# The checkout lives at $HOME/smart-finance. Set REPO_DIR to override.
# See docs/DEVELOPMENT.md, "Automatic updates (auto-pull)".

set -euo pipefail

# cron starts with a minimal PATH. deploy.sh also needs cargo and sqlx.
export PATH="/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin:${HOME}/.cargo/bin"

REPO_DIR="${REPO_DIR:-${HOME}/Dropbox/School/Capping/smart-finance}"
BRANCH="auto-container-update"

log() {
    echo "[$(date '+%Y-%m-%d %H:%M:%S')] auto-pull: $*"
}

die() {
    log "error: $*"
    exit 1
}

# Any unexpected failure still leaves a readable line in the log.
trap 'log "error: \"${BASH_COMMAND}\" failed (line ${LINENO})"' ERR

cd "$REPO_DIR" 2>/dev/null || die "repo not found at ${REPO_DIR}"

log "checking origin/${BRANCH}"
git fetch --quiet origin "$BRANCH"

current_branch="$(git rev-parse --abbrev-ref HEAD)"
if [ "$current_branch" != "$BRANCH" ]; then
    die "checkout is on '${current_branch}', not '${BRANCH}'; not deploying"
fi

old_sha="$(git rev-parse HEAD)"
new_sha="$(git rev-parse "origin/${BRANCH}")"

if [ "$old_sha" = "$new_sha" ]; then
    log "no changes"
    exit 0
fi

# --ff-only alone only notices edits to files the new commits touch. Refuse
# any uncommitted change to tracked files so manual edits are never buried.
if [ -n "$(git status --porcelain --untracked-files=no)" ]; then
    die "uncommitted changes on the VM; commit or discard them by hand, then rerun"
fi

if ! git merge --quiet --ff-only "origin/${BRANCH}"; then
    die "cannot fast-forward ${old_sha:0:7} -> ${new_sha:0:7}; local commits on the VM? fix by hand"
fi
log "pulled ${old_sha:0:7} -> ${new_sha:0:7}"

log "rebuilding"
"${REPO_DIR}/deploy/deploy.sh" "$BRANCH"
log "rebuild finished"
