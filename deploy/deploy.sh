#!/usr/bin/env bash
# Обновляет приложение на сервере. Запускается workflow деплоя:
#   bash "$DEPLOY_PATH/incoming/deploy.sh" --login <registry> <пользователь>   (токен в stdin)
#   bash "$DEPLOY_PATH/incoming/deploy.sh" <тег образа>
# Рядом должны лежать новые compose.yml и .env.
# Трогает только проект doeshka и образы из IMAGE_REPO.
set -euo pipefail

INCOMING=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)

# Свой каталог настроек Docker: вход других проектов в ~/.docker не меняется.
if [[ ${1:-} == --login ]]; then
  umask 077
  mkdir -p "$INCOMING/.docker"
  # Compose бывает установлен в домашний каталог, без ссылки Docker его не найдёт.
  if [[ -d $HOME/.docker/cli-plugins ]]; then ln -sfn "$HOME/.docker/cli-plugins" "$INCOMING/.docker/cli-plugins"; fi
  # Непустой auths отключает поиск системного хранилища паролей: вход остаётся только в этом файле.
  printf '{"auths":{"%s":{}}}\n' "${2:?}" >"$INCOMING/.docker/config.json"
  DOCKER_CONFIG="$INCOMING/.docker" docker login "${2:?}" --username "${3:?}" --password-stdin
  exit
fi
if [[ -d $INCOMING/.docker ]]; then export DOCKER_CONFIG="$INCOMING/.docker"; fi

# Rootless Docker этого пользователя, если он есть. Задан явно: свой DOCKER_CONFIG не знает о контексте rootless.
rootless_socket=/run/user/$(id -u)/docker.sock
if [[ -S $rootless_socket ]]; then export DOCKER_HOST="unix://$rootless_socket"; fi

NEW_TAG=${1:?Укажите тег образа}
HEALTH_TIMEOUT=${HEALTH_TIMEOUT:-60}

cd "$INCOMING/.."

log() { echo "==> $*"; }
fail() { echo "ОШИБКА: $*" >&2; exit 1; }

# read_env <файл> <имя>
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
  # В incoming лежит .env с токеном.
  rm -rf "$INCOMING" .env.next
  exit "$code"
}

rollback() {
  log "Новая версия не заработала, последние строки лога:"
  compose logs --no-color --tail 50 app
  if [[ ! -f .env.prev ]]; then
    log "Прежней версии нет, останавливаю приложение"
    compose down
    rm -f .env compose.yml
    return
  fi
  log "Возвращаю версию $(read_env .env.prev IMAGE_TAG)"
  mv -f .env.prev .env
  mv -f compose.yml.prev compose.yml
  if compose up -d --remove-orphans && wait_healthy; then
    log "Прежняя версия работает. База из бэкапа не восстанавливалась, копии — в data/backups"
  else
    log "ПРЕЖНЯЯ ВЕРСИЯ ТОЖЕ НЕ ОТВЕЧАЕТ, нужна проверка вручную"
  fi
}

trap on_exit EXIT
trap 'exit 130' INT TERM HUP

(($(id -u) != 0)) || fail "запускайте от отдельного пользователя, а не от root"
[[ $NEW_TAG =~ ^[A-Za-z0-9_][A-Za-z0-9_.-]*$ ]] || fail "неверный тег образа"
[[ -f $INCOMING/compose.yml && -f $INCOMING/.env ]] || fail "в incoming нет compose.yml или .env"
command -v curl >/dev/null || fail "не установлен curl"
docker compose version >/dev/null 2>&1 ||
  fail "пользователю $(id -un) недоступен плагин Docker Compose v2, см. шаг 1 в deploy/SERVER_SETUP.md"
security=$(docker info --format '{{json .SecurityOptions}}' 2>/dev/null) && [[ $security == \[* ]] ||
  fail "пользователю $(id -un) недоступен Docker: rootless Docker не запущен, см. шаг 3 в deploy/SERVER_SETUP.md"

# В rootless Docker UID 0 внутри контейнера — это текущий пользователь снаружи, прав root у него нет.
# С любым другим UID контейнер не смог бы писать в ./data.
if [[ $security == *name=rootless* ]]; then
  app_uid=0 app_gid=0
else
  app_uid=$(id -u) app_gid=$(id -g)
fi

umask 077
# Файлы .prev остаются, если прошлый запуск оборвался посреди обновления: рабочая версия в них.
if [[ -f .env.prev && -f compose.yml.prev ]]; then
  log "Прошлый деплой был прерван, прежней считается версия из .env.prev"
  mv -f .env.prev .env
  mv -f compose.yml.prev compose.yml
fi
old_tag=
if [[ -f .env && -f compose.yml ]]; then old_tag=$(read_env .env IMAGE_TAG); fi
log "Сейчас: ${old_tag:-не установлено}, новая версия: $NEW_TAG"

{
  cat "$INCOMING/.env"
  echo "IMAGE_TAG=$NEW_TAG"
  echo "APP_UID=$app_uid"
  echo "APP_GID=$app_gid"
} >.env.next
repo=$(read_env .env.next IMAGE_REPO)
[[ -n $repo ]] || fail "в .env нет IMAGE_REPO"
next() { compose --env-file .env.next -f "$INCOMING/compose.yml" "$@"; }

log "Скачиваю образ"
next pull --quiet app

log "Делаю бэкап базы"
mkdir -p data
next run --rm --no-deps -T app node dist/backup.js </dev/null

log "Запускаю новую версию"
if [[ -n $old_tag ]]; then
  cp -p .env .env.prev
  cp -p compose.yml compose.yml.prev
fi
switched=1
mv -f .env.next .env
cp "$INCOMING/compose.yml" compose.yml
compose up -d --remove-orphans
wait_healthy || fail "/health не ответил за $HEALTH_TIMEOUT с"
finished=1
rm -f .env.prev compose.yml.prev
log "Версия $NEW_TAG работает"

# Остаются текущий образ и прежний; если тег не изменился — самый новый из остальных.
kept=0
while read -r tag; do
  [[ -n $tag && $tag != "<none>" ]] || continue
  ((++kept > 2)) || continue
  docker image rm "$repo:$tag" >/dev/null || log "Не удалось удалить старый образ $tag"
done < <({ echo "$NEW_TAG"; echo "$old_tag"; docker image ls "$repo" --format '{{.Tag}}'; } | awk 'NF && !seen[$0]++')
