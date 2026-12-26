# One-time server setup

The owner runs these commands. After that, deploys start with a button in GitHub and do not change anything described here.

Starting point: Ubuntu on x86_64, Docker with Compose v2, nginx on the host, the site `https://example.com` with a certbot certificate. No new DNS record or certificate is needed.

`3010` in the commands below is an example port. Choose a free one and use it everywhere.

## 1. Port and programs

Check that the port is free: the command should print nothing.

```bash
sudo ss -ltnH 'sport = :3010'
```

You also need `curl` (`curl --version`): `deploy.sh` uses it to check the app.

The Compose v2 plugin must be available to the `deploy` user. This command should print a version:

```bash
sudo -u deploy -H docker compose version
```

If you get an error instead, the plugin is missing or installed only for another user. The old `docker-compose` program with a hyphen will not work. Find out how Docker was installed:

```bash
dpkg -l | grep -E 'docker-ce |docker.io '
```

For `docker-ce`:

```bash
sudo apt-get update && sudo apt-get install docker-compose-plugin
```

For `docker.io`:

```bash
sudo apt-get update && sudo apt-get install docker-compose-v2
```

## 2. Directory and key

The setup uses the existing `deploy` user, shared by all projects. **Do not** add it to the `docker` group: that effectively gives root access. Instead, Doeshka runs in rootless Docker, see step 3.

Create the app directory:

```bash
sudo install -d -m 700 -o deploy -g "$(id -gn deploy)" /opt/doeshka
```

Doeshka needs its own key, which can be revoked without affecting other projects.

**On your computer**, create a key without a passphrase. `doeshka-deploy` at the end is just a label that helps to recognize the key in a list:

```bash
ssh-keygen -t ed25519 -N "" -C doeshka-deploy -f ~/.ssh/doeshka_deploy
```

**On the server**, add the public part (the contents of `~/.ssh/doeshka_deploy.pub`) in place of `ssh-ed25519 AAAA…`. The `-a` flag is required: without it, the keys of other projects would be erased.

```bash
printf '\n%s\n' 'restrict ssh-ed25519 AAAA… doeshka-deploy' | sudo tee -a ~deploy/.ssh/authorized_keys
```

Check the login **from your computer**, it should print `deploy`:

```bash
ssh -i ~/.ssh/doeshka_deploy -o IdentitiesOnly=yes deploy@SERVER_ADDRESS whoami
```

`restrict` disables port forwarding and terminal access for this key; a deploy does not need them. Other keys are not affected.

If the firewall allows SSH only from certain addresses, GitHub Actions will not be able to connect: the addresses of its servers change.

## 3. Rootless Docker

This is a second Docker that runs entirely as the `deploy` user, without root privileges. It does not touch the main Docker and its containers.

If `deploy` was added to the `docker` group only for Doeshka, remove it:

```bash
sudo gpasswd -d deploy docker
```

Find out how Docker was installed:

```bash
dpkg -l | grep -E 'docker-ce |docker.io '
```

### For `docker.io` (Ubuntu package)

Tested on Ubuntu 22.04, 24.04 and 26.04 with Docker 29.1.3.

```bash
sudo apt-get update && sudo apt-get install -y uidmap dbus-user-session systemd-container rootlesskit slirp4netns
```

The installer needs a directory that contains the installer itself, `dockerd-rootless.sh` and `docker`:

```bash
sudo mkdir -p /usr/local/lib/docker-rootless && sudo ln -sfn /usr/bin/docker /usr/local/lib/docker-rootless/docker
```

In Ubuntu 26.04 the package already includes the scripts:

```bash
sudo ln -sfn /usr/share/docker.io/contrib/dockerd-rootless.sh /usr/local/lib/docker-rootless/ && sudo ln -sfn /usr/share/docker.io/contrib/dockerd-rootless-setuptool.sh /usr/local/lib/docker-rootless/
```

In Ubuntu 22.04 and 24.04 the package does not include them. Download the same files from the official Docker repository:

```bash
cd /usr/local/lib/docker-rootless && sudo curl -fsSL --remote-name-all https://raw.githubusercontent.com/moby/moby/docker-v29.1.3/contrib/dockerd-rootless.sh https://raw.githubusercontent.com/moby/moby/docker-v29.1.3/contrib/dockerd-rootless-setuptool.sh
```

Verify the checksums, which match the files in the Ubuntu 26.04 package. Both lines must end with `OK`, otherwise do not run the files:

```bash
printf '%s\n' 'e68ef6550fea1b5c01b5cc7a400a6b44ee28159d7714758c3845759e03e079dc  dockerd-rootless-setuptool.sh' '8eb00d61b5e78ffc0dcd628f056389b5859cc61d6fe3ce17b4a3a4b08143c8a5  dockerd-rootless.sh' | sha256sum -c
```

```bash
sudo chmod 755 dockerd-rootless.sh dockerd-rootless-setuptool.sh
```

### For `docker-ce` (Docker repository)

```bash
sudo apt-get update && sudo apt-get install -y uidmap dbus-user-session systemd-container docker-ce-rootless-extras
```

### The rest is the same for both

Check that the user has additional UIDs. The command should print two lines like `deploy:…:65536`:

```bash
grep ^deploy: /etc/subuid /etc/subgid
```

Allow the services of `deploy` to run without a login, otherwise the bot will not start after a server reboot:

```bash
sudo loginctl enable-linger deploy
```

Open a session for the `deploy` user. `sudo -u` and `su` will not work here, because the installer would not see systemd:

```bash
sudo machinectl shell deploy@
```

Run the installation in this session. `--force` is needed only because the main Docker keeps running:

```bash
export PATH=/usr/local/lib/docker-rootless:$PATH
```

```bash
dockerd-rootless-setuptool.sh install --force
```

The output should end with `Current context is now "rootless"`.

```bash
systemctl --user enable --now docker
```

Check the result. The output should contain `name=rootless`:

```bash
docker info --format '{{json .SecurityOptions}}'
```

Leave the session with `exit`.

The Doeshka container is visible only in this Docker. It is normal that `sudo docker ps` does not show it.

## 4. nginx

Find the file with the `server` block for `example.com` and port 443:

```bash
sudo grep -rln 'example.com' /etc/nginx/
```

Make a copy of the file **outside** `/etc/nginx/sites-enabled`, otherwise nginx will read the copy too. Add this inside the `server` block with `listen 443`:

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

- The slash at the end of `proxy_pass` is required: it removes `/doeshka/` from the path.
- `^~` keeps general site rules such as `location ~* \.(js|css)$` from catching the app's files.

**Check the `X-Frame-Options` header.** Telegram Web opens the Mini App in a frame, and `DENY` or `SAMEORIGIN` would break it. If the header is set in `server` or `http`, `/doeshka/` inherits it:

```bash
sudo nginx -T 2>/dev/null | grep -iE 'x-frame-options|frame-ancestors'
```

If the command finds something, add any `add_header` of your own to `location ^~ /doeshka/`: then headers from the outer levels are not inherited. For example:

```nginx
    add_header X-Content-Type-Options nosniff always;
```

This drops **all** inherited headers. Repeat the ones you need next to it, such as `Strict-Transport-Security`.

Check the configuration and reload nginx only if the check passes:

```bash
sudo nginx -t && sudo systemctl reload nginx
```

Until the first deploy `https://example.com/doeshka/` responds with `502`, which is normal. The other pages of the site should work as before.

## 5. Bot

Send `/newbot` to [@BotFather](https://t.me/BotFather), choose a name and save the token. You will need it only for the GitHub secrets.

Nothing else has to be configured in BotFather: the bot sets the «Доешка» menu button itself on startup and takes the URL from `APP_URL`.

Create a second bot for development: only one instance can run with the same token.

## 6. GitHub secrets

Repository → **Settings** → **Secrets and variables** → **Actions** → **New repository secret**.

| Secret | Value |
|---|---|
| `SSH_HOST` | Server address |
| `SSH_PORT` | SSH port, usually `22` |
| `SSH_USER` | `deploy` |
| `SSH_PRIVATE_KEY` | The whole contents of `~/.ssh/doeshka_deploy`, including the `BEGIN` and `END` lines |
| `SSH_KNOWN_HOSTS` | Server fingerprint, see below |
| `BOT_TOKEN` | Token from BotFather |
| `ALLOWED_USER_IDS` | Telegram IDs separated by commas, without spaces |
| `APP_URL` | `https://example.com/doeshka/`, with a trailing slash |
| `APP_PORT` | The port from step 1 |
| `DEPLOY_PATH` | `/opt/doeshka` |

**`SSH_KNOWN_HOSTS`.** The address and port must be the same as in `SSH_HOST` and `SSH_PORT`:

```bash
ssh-keyscan -t ed25519 -p 22 SERVER_ADDRESS
```

`ssh-keyscan` trusts any answer, so compare the key with the one printed by the server itself:

```bash
cat /etc/ssh/ssh_host_ed25519_key.pub
```

**`ALLOWED_USER_IDS`.** If you do not know your ID, set `1` and run a deploy. In reply to `/start` the bot will refuse access and show your ID. Put it into the secret and run the deploy again.

## 7. First deploy

**Actions** → **Deploy** → **Run workflow**. Then check that:

1. The workflow succeeded.
2. `/start` in the bot sends a button, the «Доешка» menu button appears next to the input field, and the Mini App opens and shows «Запасов пока нет» (no stock yet).
3. The bot refuses access to another Telegram account.
4. The site and the other apps on it work.
