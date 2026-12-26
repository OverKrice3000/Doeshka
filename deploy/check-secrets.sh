#!/usr/bin/env bash
# Checks the secrets before a deploy. Names the invalid ones but never prints values.
set -euo pipefail

failed=0

check() {
  local name=$1 pattern=$2 hint=$3
  local value=${!name:-}
  if [[ -z $value ]]; then
    echo "::error::Secret $name is not set"
    failed=1
  elif [[ ! $value =~ $pattern ]]; then
    echo "::error::Secret $name has an invalid format: $hint"
    failed=1
  fi
}

check SSH_HOST '^[A-Za-z0-9.:-]+$' 'expected a host name or an IP address'
check SSH_PORT '^[0-9]+$' 'expected a number'
check SSH_USER '^[a-z_][a-z0-9_-]*$' 'expected a user name'
check SSH_PRIVATE_KEY 'PRIVATE KEY' 'expected the whole private key'
check SSH_KNOWN_HOSTS '(ssh-|ecdsa-)' 'expected ssh-keyscan output'
check BOT_TOKEN '^[0-9]+:[A-Za-z0-9_-]+$' 'expected a token from BotFather'
check ALLOWED_USER_IDS '^[0-9]+(,[0-9]+)*$' 'expected numbers separated by commas, without spaces'
check APP_URL '^https://[A-Za-z0-9.-]+(/[A-Za-z0-9._-]+)*/$' 'expected an https://… URL with a trailing slash'
check APP_PORT '^[0-9]+$' 'expected a number'
check DEPLOY_PATH '^(/[A-Za-z0-9_-][A-Za-z0-9._-]*)+$' 'expected an absolute path without spaces or a trailing slash'

exit "$failed"
