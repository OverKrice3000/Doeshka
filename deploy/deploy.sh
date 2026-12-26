#!/usr/bin/env bash
# Updates the app on the server. Run by the deploy workflow:
#   bash "$DEPLOY_PATH/incoming/deploy.sh" --login <registry> <user>   (token on stdin)
#   bash "$DEPLOY_PATH/incoming/deploy.sh" <image tag>
# The new compose.yml and .env must be next to it.
# Touches only the doeshka project and images from IMAGE_REPO.
set -euo pipefail

INCOMING=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)

# A separate Docker config directory: other projects' logins in ~/.docker stay unchanged.
if [[ ${1:-} == --login ]]; then
  umask 077
  mkdir -p "$INCOMING/.docker"
  # Compose may be installed in the home directory; without a link Docker would not find it.
  if [[ -d $HOME/.docker/cli-plugins ]]; then ln -sfn "$HOME/.docker/cli-plugins" "$INCOMING/.docker/cli-plugins"; fi
  # A non-empty auths disables the lookup of a system credential store: the login stays only in this file.
  printf '{"auths":{"%s":{}}}\n' "${2:?}" >"$INCOMING/.docker/config.json"
  DOCKER_CONFIG="$INCOMING/.docker" docker login "${2:?}" --username "${3:?}" --password-stdin
  exit
fi
if [[ -d $INCOMING/.docker ]]; then export DOCKER_CONFIG="$INCOMING/.docker"; fi

# This user's rootless Docker, if there is one. Set explicitly: a separate DOCKER_CONFIG does not know the rootless context.
rootless_socket=/run/user/$(id -u)/docker.sock
if [[ -S $rootless_socket ]]; then export DOCKER_HOST="unix://$rootless_socket"; fi

NEW_TAG=${1:?Image tag is required}
HEALTH_TIMEOUT=${HEALTH_TIMEOUT:-60}

cd "$INCOMING/.."

log() { echo "==> $*"; }
fail() { echo "ERROR: $*" >&2; exit 1; }

# read_env <file> <name>
read_env() { sed -n "s/^$2=//p" "$1" | tail -n 1; }

compose() { docker compose --project-directory . "$@"; }

wait_healthy() {
  local port deadline
  port=$(read_env .env APP_PORT)
  deadline=$((SECONDS + HEALTH_TIMEOUT))
  while ((SECONDS < deadline)); do
    if curl -fsS --max-time 3 "http://127.0.0.1:$port/health" >/dev/null 2>&1; then return 0; fi
    sleep 2
  done
  return 1
}

switched=0
finished=0

on_exit() {
  local code=$?
  trap - EXIT
  set +e
  if ((switched && !finished)); then
    ((code)) || code=1
    rollback
  fi
  # incoming contains .env with the token.
  rm -rf "$INCOMING" .env.next
  exit "$code"
}

rollback() {
  log "The new version did not start, last log lines:"
  compose logs --no-color --tail 50 app
  if [[ ! -f .env.prev ]]; then
    log "There is no previous version, stopping the app"
    compose down
    rm -f .env compose.yml
    return
  fi
  log "Restoring version $(read_env .env.prev IMAGE_TAG)"
  mv -f .env.prev .env
  mv -f compose.yml.prev compose.yml
  if compose up -d --remove-orphans && wait_healthy; then
    log "The previous version is running. The database was not restored, backups are in data/backups"
  else
    log "THE PREVIOUS VERSION DOES NOT RESPOND EITHER, check it manually"
  fi
}

trap on_exit EXIT
trap 'exit 130' INT TERM HUP

(($(id -u) != 0)) || fail "run as a dedicated user, not as root"
[[ $NEW_TAG =~ ^[A-Za-z0-9_][A-Za-z0-9_.-]*$ ]] || fail "invalid image tag"
[[ -f $INCOMING/compose.yml && -f $INCOMING/.env ]] || fail "compose.yml or .env is missing in incoming"
command -v curl >/dev/null || fail "curl is not installed"
docker compose version >/dev/null 2>&1 ||
  fail "the Docker Compose v2 plugin is not available to user $(id -un), see step 1 in deploy/SERVER_SETUP.md"
security=$(docker info --format '{{json .SecurityOptions}}' 2>/dev/null) && [[ $security == \[* ]] ||
  fail "Docker is not available to user $(id -un): rootless Docker is not running, see step 3 in deploy/SERVER_SETUP.md"

# In rootless Docker UID 0 inside the container is the current user outside, without root privileges.
# With any other UID the container could not write to ./data.
if [[ $security == *name=rootless* ]]; then
  app_uid=0 app_gid=0
else
  app_uid=$(id -u) app_gid=$(id -g)
fi

umask 077
# .prev files remain if the last run was interrupted during the update: they hold the working version.
if [[ -f .env.prev && -f compose.yml.prev ]]; then
  log "The last deploy was interrupted, using the version from .env.prev as the previous one"
  mv -f .env.prev .env
  mv -f compose.yml.prev compose.yml
fi
old_tag=
if [[ -f .env && -f compose.yml ]]; then old_tag=$(read_env .env IMAGE_TAG); fi
log "Current version: ${old_tag:-not installed}, new version: $NEW_TAG"

{
  cat "$INCOMING/.env"
  echo "IMAGE_TAG=$NEW_TAG"
  echo "APP_UID=$app_uid"
  echo "APP_GID=$app_gid"
} >.env.next
repo=$(read_env .env.next IMAGE_REPO)
[[ -n $repo ]] || fail "IMAGE_REPO is missing in .env"
next() { compose --env-file .env.next -f "$INCOMING/compose.yml" "$@"; }

log "Pulling the image"
next pull --quiet app

log "Backing up the database"
mkdir -p data
next run --rm --no-deps -T app node dist/backup.js </dev/null

log "Starting the new version"
if [[ -n $old_tag ]]; then
  cp -p .env .env.prev
  cp -p compose.yml compose.yml.prev
fi
switched=1
mv -f .env.next .env
cp "$INCOMING/compose.yml" compose.yml
compose up -d --remove-orphans
wait_healthy || fail "/health did not respond within $HEALTH_TIMEOUT s"
finished=1
rm -f .env.prev compose.yml.prev
log "Version $NEW_TAG is running"

# Keeps the current image and the previous one; if the tag did not change, the newest of the others.
kept=0
while read -r tag; do
  [[ -n $tag && $tag != "<none>" ]] || continue
  ((++kept > 2)) || continue
  docker image rm "$repo:$tag" >/dev/null || log "Could not remove the old image $tag"
done < <({ echo "$NEW_TAG"; echo "$old_tag"; docker image ls "$repo" --format '{{.Tag}}'; } | awk 'NF && !seen[$0]++')
