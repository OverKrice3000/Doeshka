# Разовая подготовка сервера

Команды выполняет владелец. Деплой потом запускается кнопкой в GitHub и ничего из описанного здесь не меняет.

Исходные условия: Ubuntu на x86_64, Docker с Compose v2, nginx на хосте, сайт `https://personal-blog.ru` с сертификатом certbot. Новая DNS-запись и новый сертификат не нужны.

В командах ниже `3010` — пример порта. Выберите свободный и подставьте его везде.

## 1. Порт

Проверьте, что порт свободен: команда не должна ничего вывести.

```bash
sudo ss -ltnH 'sport = :3010'
```

Ещё нужен `curl` (`curl --version`), им `deploy.sh` проверяет приложение.

## 2. Пользователь, каталог и ключ

```bash
sudo adduser --disabled-password --gecos "" doeshka-deploy
```

```bash
sudo usermod -aG docker doeshka-deploy
```

```bash
sudo install -d -m 700 -o doeshka-deploy -g doeshka-deploy /opt/doeshka
```

Группа `docker` фактически даёт права root. Поэтому ключ для этого пользователя должен быть отдельным и храниться только в секретах GitHub.

**На своём компьютере** создайте ключ без пароля:

```bash
ssh-keygen -t ed25519 -N "" -C doeshka-deploy -f ~/.ssh/doeshka_deploy
```

**На сервере** добавьте открытую часть (содержимое `~/.ssh/doeshka_deploy.pub`), подставив её вместо `ssh-ed25519 AAAA…`:

```bash
sudo install -d -m 700 -o doeshka-deploy -g doeshka-deploy /home/doeshka-deploy/.ssh
```

```bash
echo 'restrict ssh-ed25519 AAAA… doeshka-deploy' | sudo tee /home/doeshka-deploy/.ssh/authorized_keys
```

```bash
sudo chown doeshka-deploy:doeshka-deploy /home/doeshka-deploy/.ssh/authorized_keys && sudo chmod 600 /home/doeshka-deploy/.ssh/authorized_keys
```

`restrict` запрещает проброс портов и терминал, для деплоя они не нужны.

Если в `/etc/ssh/sshd_config` есть `AllowUsers` или `AllowGroups`, добавьте туда `doeshka-deploy`. Если файрвол пускает по SSH только с определённых адресов, GitHub Actions не подключится: адреса его серверов меняются.

## 3. nginx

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

## 4. Бот

В [@BotFather](https://t.me/BotFather):

1. `/newbot` — создайте бота и сохраните токен. Он понадобится только в секретах GitHub.
2. `/mybots` → бот → **Bot Settings** → **Menu Button** → **Configure menu button**: адрес `https://personal-blog.ru/doeshka/`, название, например, «Доешка».

Для разработки создайте второго бота: с одним токеном может работать только один экземпляр.

## 5. Секреты в GitHub

Репозиторий → **Settings** → **Secrets and variables** → **Actions** → **New repository secret**.

| Секрет | Значение |
|---|---|
| `SSH_HOST` | Адрес сервера |
| `SSH_PORT` | Порт SSH, обычно `22` |
| `SSH_USER` | `doeshka-deploy` |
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

## 6. Первый деплой

**Actions** → **Деплой** → **Run workflow**. Затем проверьте:

1. Workflow завершился успешно.
2. `/start` в боте присылает кнопку, Mini App открывается и показывает «Запасов пока нет».
3. С другого аккаунта Telegram бот отвечает отказом.
4. Сайт и остальные приложения на нём работают.
