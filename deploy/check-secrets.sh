#!/usr/bin/env bash
# Проверяет секреты до деплоя. Называет проблемные, но не выводит значения.
set -euo pipefail

failed=0

check() {
  local name=$1 pattern=$2 hint=$3
  local value=${!name:-}
  if [[ -z $value ]]; then
    echo "::error::Секрет $name не задан"
    failed=1
  elif [[ ! $value =~ $pattern ]]; then
    echo "::error::Секрет $name имеет неверный формат: $hint"
    failed=1
  fi
}

check SSH_HOST '^[A-Za-z0-9.:-]+$' 'ожидается имя хоста или IP'
check SSH_PORT '^[0-9]+$' 'ожидается число'
check SSH_USER '^[a-z_][a-z0-9_-]*$' 'ожидается имя пользователя'
check SSH_PRIVATE_KEY 'PRIVATE KEY' 'ожидается закрытый ключ целиком'
check SSH_KNOWN_HOSTS '(ssh-|ecdsa-)' 'ожидается вывод ssh-keyscan'
check BOT_TOKEN '^[0-9]+:[A-Za-z0-9_-]+$' 'ожидается токен из BotFather'
check ALLOWED_USER_IDS '^[0-9]+(,[0-9]+)*$' 'ожидаются числа через запятую, без пробелов'
check APP_URL '^https://[A-Za-z0-9.-]+(/[A-Za-z0-9._-]+)*/$' 'ожидается адрес https://… со слэшем в конце'
check APP_PORT '^[0-9]+$' 'ожидается число'
check DEPLOY_PATH '^(/[A-Za-z0-9_-][A-Za-z0-9._-]*)+$' 'ожидается абсолютный путь без пробелов и слэша в конце'

exit "$failed"
