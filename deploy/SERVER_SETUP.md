# Разовая подготовка сервера

Команды выполняет владелец. Деплой потом запускается кнопкой в GitHub и ничего из описанного здесь не меняет.

Исходные условия: Ubuntu на x86_64, Docker с Compose v2, nginx на хосте, сайт `https://personal-blog.ru` с сертификатом certbot. Новая DNS-запись и новый сертификат не нужны.

В командах ниже `3010` — пример порта. Выберите свободный и подставьте его везде.

## 1. Порт и программы

Проверьте, что порт свободен: команда не должна ничего вывести.

```bash
sudo ss -ltnH 'sport = :3010'
```

Ещё нужен `curl` (`curl --version`), им `deploy.sh` проверяет приложение.

Плагин Compose v2 должен быть доступен пользователю `deploy`. Команда должна вывести версию:

```bash
sudo -u deploy -H docker compose version
```

Если вместо версии ошибка, плагина нет или он установлен только для другого пользователя. Старая программа `docker-compose` через дефис не подходит. Узнайте, откуда установлен Docker:

```bash
dpkg -l | grep -E 'docker-ce |docker.io '
```

Если `docker-ce`:

```bash
sudo apt-get update && sudo apt-get install docker-compose-plugin
```

Если `docker.io`:

```bash
sudo apt-get update && sudo apt-get install docker-compose-v2
```

## 2. Каталог и ключ

Используется существующий пользователь `deploy`, общий для всех проектов. В группу `docker` его добавлять **не нужно**: она фактически даёт права root. Вместо этого Доешка работает в rootless Docker, см. шаг 3.

Создайте каталог приложения:

```bash
sudo install -d -m 700 -o deploy -g "$(id -gn deploy)" /opt/doeshka
```

Для Доешки нужен отдельный ключ: его можно отозвать, не задев другие проекты.

**На своём компьютере** создайте ключ без пароля. `doeshka-deploy` в конце — просто подпись, чтобы узнать ключ в списке:

```bash
ssh-keygen -t ed25519 -N "" -C doeshka-deploy -f ~/.ssh/doeshka_deploy
```

**На сервере** добавьте открытую часть (содержимое `~/.ssh/doeshka_deploy.pub`), подставив её вместо `ssh-ed25519 AAAA…`. Флаг `-a` обязателен: без него сотрутся ключи других проектов.

```bash
printf '\n%s\n' 'restrict ssh-ed25519 AAAA… doeshka-deploy' | sudo tee -a ~deploy/.ssh/authorized_keys
```

Проверьте вход **со своего компьютера**, должно вывестись `deploy`:

```bash
ssh -i ~/.ssh/doeshka_deploy -o IdentitiesOnly=yes deploy@АДРЕС_СЕРВЕРА whoami
```

`restrict` запрещает этому ключу проброс портов и терминал, для деплоя они не нужны. На другие ключи это не влияет.

Если файрвол пускает по SSH только с определённых адресов, GitHub Actions не подключится: адреса его серверов меняются.

## 3. Rootless Docker

Это второй Docker, который целиком работает от пользователя `deploy`, без прав root. Основной Docker и его контейнеры он не трогает.

Если `deploy` уже добавлен в группу `docker` только ради Доешки, уберите его оттуда:

```bash
sudo gpasswd -d deploy docker
```

Узнайте, откуда установлен Docker:

```bash
dpkg -l | grep -E 'docker-ce |docker.io '
```

### Если `docker.io` (пакет Ubuntu)

Проверено на Ubuntu 22.04, 24.04 и 26.04 с Docker 29.1.3.

```bash
sudo apt-get update && sudo apt-get install -y uidmap dbus-user-session systemd-container rootlesskit slirp4netns
```

Установщику нужна папка, где рядом лежат он сам, `dockerd-rootless.sh` и `docker`:

```bash
sudo mkdir -p /usr/local/lib/docker-rootless && sudo ln -sfn /usr/bin/docker /usr/local/lib/docker-rootless/docker
```

В Ubuntu 26.04 скрипты уже есть в пакете:

```bash
sudo ln -sfn /usr/share/docker.io/contrib/dockerd-rootless.sh /usr/local/lib/docker-rootless/ && sudo ln -sfn /usr/share/docker.io/contrib/dockerd-rootless-setuptool.sh /usr/local/lib/docker-rootless/
```

В Ubuntu 22.04 и 24.04 их в пакете нет. Скачайте те же файлы из официального репозитория Docker:

```bash
cd /usr/local/lib/docker-rootless && sudo curl -fsSL --remote-name-all https://raw.githubusercontent.com/moby/moby/docker-v29.1.3/contrib/dockerd-rootless.sh https://raw.githubusercontent.com/moby/moby/docker-v29.1.3/contrib/dockerd-rootless-setuptool.sh
```

Сверьте контрольные суммы, они совпадают с файлами из пакета Ubuntu 26.04. Обе строки должны закончиться на `OK`, иначе файлы не запускайте:

```bash
printf '%s\n' 'e68ef6550fea1b5c01b5cc7a400a6b44ee28159d7714758c3845759e03e079dc  dockerd-rootless-setuptool.sh' '8eb00d61b5e78ffc0dcd628f056389b5859cc61d6fe3ce17b4a3a4b08143c8a5  dockerd-rootless.sh' | sha256sum -c
```

```bash
sudo chmod 755 dockerd-rootless.sh dockerd-rootless-setuptool.sh
```

### Если `docker-ce` (репозиторий Docker)

```bash
sudo apt-get update && sudo apt-get install -y uidmap dbus-user-session systemd-container docker-ce-rootless-extras
```

### Дальше одинаково

Проверьте, что пользователю выделены дополнительные UID. Должны вывестись две строки `deploy:…:65536`:

```bash
grep ^deploy: /etc/subuid /etc/subgid
```

Разрешите службам `deploy` работать без входа в систему, иначе после перезагрузки сервера бот не запустится:

```bash
sudo loginctl enable-linger deploy
```

Откройте сеанс пользователя `deploy`. `sudo -u` или `su` здесь не подойдут, установщик не увидит systemd:

```bash
sudo machinectl shell deploy@
```

В этом сеансе выполните установку. `--force` нужен только потому, что основной Docker продолжает работать:

```bash
export PATH=/usr/local/lib/docker-rootless:$PATH
```

```bash
dockerd-rootless-setuptool.sh install --force
```

В конце должно быть `Current context is now "rootless"`.

```bash
systemctl --user enable --now docker
```

Проверьте результат. В выводе должно быть `name=rootless`:

```bash
docker info --format '{{json .SecurityOptions}}'
```

Выйдите из сеанса командой `exit`.

Контейнер Доешки виден только в этом Docker. В `sudo docker ps` его не будет, это нормально.

## 4. nginx

Найдите файл с блоком `server` для `personal-blog.ru` и порта 443:

```bash
sudo grep -rln 'personal-blog.ru' /etc/nginx/
```

Сделайте копию файла **вне** `/etc/nginx/sites-enabled`, иначе nginx прочитает и её. Внутрь блока `server` с `listen 443` добавьте:

```nginx
location = /doeshka {
    return 301 /doeshka/;
}

location ^~ /doeshka/ {
    proxy_pass http://127.0.0.1:3010/;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
}
```

- Слэш в конце `proxy_pass` обязателен: он убирает `/doeshka/` из адреса.
- `^~` нужен, чтобы общие правила сайта вида `location ~* \.(js|css)$` не перехватили файлы приложения.

**Проверьте заголовок `X-Frame-Options`.** Веб-версия Telegram открывает Mini App во фрейме, и `DENY` или `SAMEORIGIN` её сломают. Если он задан в `server` или `http`, `/doeshka/` его унаследует:

```bash
sudo nginx -T 2>/dev/null | grep -iE 'x-frame-options|frame-ancestors'
```

Если что-то нашлось, добавьте в `location ^~ /doeshka/` любой свой `add_header`: тогда заголовки сверху не наследуются. Например:

```nginx
    add_header X-Content-Type-Options nosniff always;
```

Так пропадут **все** унаследованные заголовки. Нужные, например `Strict-Transport-Security`, повторите рядом.

Проверьте конфигурацию и только при успехе перезагрузите nginx:

```bash
sudo nginx -t && sudo systemctl reload nginx
```

До первого деплоя `https://personal-blog.ru/doeshka/` отвечает `502`, это нормально. Остальные страницы сайта должны работать как раньше.

## 5. Бот

В [@BotFather](https://t.me/BotFather) отправьте `/newbot`, задайте имя и сохраните токен. Он понадобится только в секретах GitHub.

Больше в BotFather ничего настраивать не нужно: кнопку меню «Доешка» бот ставит сам при запуске, адрес берёт из `APP_URL`.

Для разработки создайте второго бота: с одним токеном может работать только один экземпляр.

## 6. Секреты в GitHub

Репозиторий → **Settings** → **Secrets and variables** → **Actions** → **New repository secret**.

| Секрет | Значение |
|---|---|
| `SSH_HOST` | Адрес сервера |
| `SSH_PORT` | Порт SSH, обычно `22` |
| `SSH_USER` | `deploy` |
| `SSH_PRIVATE_KEY` | Содержимое `~/.ssh/doeshka_deploy` целиком, вместе со строками `BEGIN` и `END` |
| `SSH_KNOWN_HOSTS` | Отпечаток сервера, см. ниже |
| `BOT_TOKEN` | Токен из BotFather |
| `ALLOWED_USER_IDS` | Telegram ID через запятую, без пробелов |
| `APP_URL` | `https://personal-blog.ru/doeshka/`, со слэшем в конце |
| `APP_PORT` | Порт из шага 1 |
| `DEPLOY_PATH` | `/opt/doeshka` |

**`SSH_KNOWN_HOSTS`.** Адрес и порт должны быть теми же, что в `SSH_HOST` и `SSH_PORT`:

```bash
ssh-keyscan -t ed25519 -p 22 АДРЕС_СЕРВЕРА
```

`ssh-keyscan` верит любому ответу, поэтому сверьте ключ с тем, что выводит сам сервер:

```bash
cat /etc/ssh/ssh_host_ed25519_key.pub
```

**`ALLOWED_USER_IDS`.** Если не знаете свой ID, укажите `1` и выполните деплой. В ответ на `/start` бот откажет и покажет ваш ID. Впишите его в секрет и запустите деплой ещё раз.

## 7. Первый деплой

**Actions** → **Деплой** → **Run workflow**. Затем проверьте:

1. Workflow завершился успешно.
2. `/start` в боте присылает кнопку, слева от поля ввода есть кнопка меню «Доешка», Mini App открывается и показывает «Запасов пока нет».
3. С другого аккаунта Telegram бот отвечает отказом.
4. Сайт и остальные приложения на нём работают.
