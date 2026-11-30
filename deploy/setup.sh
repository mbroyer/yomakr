#!/usr/bin/env bash
# Richtet einen frischen Ubuntu-24.04-Server (z. B. Hetzner Cloud) für Yomakr ein.
# Aufruf als root im geklonten Repo:  bash /opt/yomakr/deploy/setup.sh
# Das Skript kann gefahrlos mehrmals laufen.
set -euo pipefail

APP_DIR="$(cd "$(dirname "$0")/.." && pwd)"
cd "$APP_DIR"

say() { printf '\n\033[1m==> %s\033[0m\n' "$1"; }

if [ "$(id -u)" -ne 0 ]; then
  echo "Bitte als root ausführen." >&2
  exit 1
fi

say "Pakete aktualisieren und Docker installieren"
export DEBIAN_FRONTEND=noninteractive
apt-get update -q
apt-get upgrade -yq
apt-get install -yq docker.io docker-compose-v2 ufw unattended-upgrades openssl curl
systemctl enable --now docker
# Sicherheitsupdates laufen automatisch jede Nacht.
dpkg-reconfigure -f noninteractive unattended-upgrades

say "Variante wählen"
echo "  1) Privat mit Tailscale (empfohlen): nur freigegebene Geräte, keine offene Webseite, keine Domain nötig"
echo "  2) Öffentlich mit eigener Domain und HTTPS über Caddy"
if [ -f .env ] && grep -q '^COMPOSE_PROFILES=oeffentlich' .env; then
  variante=2
elif [ -f .env ]; then
  variante=1
else
  read -rp "Variante [1/2, Standard 1]: " variante
  [ "$variante" = "2" ] || variante=1
fi

say "Firewall einschalten"
ufw default deny incoming
ufw default allow outgoing
ufw allow OpenSSH
if [ "$variante" = "2" ]; then
  ufw allow 80/tcp
  ufw allow 443/tcp
  ufw allow 443/udp
fi
ufw --force enable

if [ -s /root/.ssh/authorized_keys ]; then
  say "SSH: Anmeldung nur noch per Schlüssel"
  printf 'PasswordAuthentication no\nKbdInteractiveAuthentication no\n' > /etc/ssh/sshd_config.d/50-yomakr.conf
  systemctl reload ssh
fi

if [ ! -f .env ]; then
  say "Zugangsdaten festlegen (werden nur in $APP_DIR/.env gespeichert)"
  domain=""
  if [ "$variante" = "2" ]; then
    read -rp "Domain, z. B. yomakr.example.de: " domain
  fi
  read -rsp "Anthropic-API-Key (sk-ant-…, wird nicht angezeigt): " api_key; echo
  while true; do
    read -rp "PIN für das Kind (4 Ziffern): " pin
    [[ "$pin" =~ ^[0-9]{4}$ ]] && break
    echo "Bitte genau 4 Ziffern."
  done
  while true; do
    read -rsp "Passwort für den Eltern-Bereich (mind. 10 Zeichen): " pw; echo
    read -rsp "Passwort wiederholen: " pw2; echo
    [ "$pw" = "$pw2" ] && [ "${#pw}" -ge 10 ] && break
    echo "Passwörter stimmen nicht überein oder sind zu kurz."
  done
  read -rp "Vorname des Kindes (optional): " kid_name

  umask 077
  profile=""
  [ "$variante" = "2" ] && profile="oeffentlich"
  cat > .env <<ENV
COMPOSE_PROFILES=$profile
YOMAKR_DOMAIN=$domain
ANTHROPIC_API_KEY=$api_key
KID_PIN=$pin
PARENT_PASSWORD=$pw
SESSION_SECRET=$(openssl rand -hex 32)
KID_NAME=$kid_name
CHAT_MODEL=claude-sonnet-5-5
CHECK_MODEL=claude-haiku-5-5
ENV
  echo ".env angelegt."
else
  echo ".env existiert schon, wird nicht verändert."
fi
chmod 600 .env

if [ "$variante" = "2" ]; then
  domain="$(grep '^YOMAKR_DOMAIN=' .env | cut -d= -f2)"
  server_ip="$(curl -4fsS https://ifconfig.me || true)"
  dns_ip="$(getent ahostsv4 "$domain" | awk 'NR==1 {print $1}' || true)"
  if [ -n "$server_ip" ] && [ "$dns_ip" != "$server_ip" ]; then
    echo
    echo "Achtung: $domain zeigt auf '${dns_ip:-nichts}', dieser Server hat $server_ip."
    echo "Ohne passenden DNS-Eintrag (A-Record) kann Caddy kein HTTPS-Zertifikat holen."
    read -rp "Trotzdem weitermachen? [j/N] " ok
    [ "$ok" = "j" ] || exit 1
  fi
fi

say "App bauen und starten (dauert beim ersten Mal ein paar Minuten)"
docker compose up -d --build

say "Tägliches Backup der Datenbank einrichten"
cat > /etc/cron.daily/yomakr-backup <<CRON
#!/bin/sh
exec "$APP_DIR/deploy/backup.sh" >> /var/log/yomakr-backup.log 2>&1
CRON
chmod 755 /etc/cron.daily/yomakr-backup

if [ "$variante" = "1" ]; then
  say "Tailscale einrichten (privates Netz)"
  if ! command -v tailscale >/dev/null; then
    curl -fsSL https://tailscale.com/install.sh | sh
  fi
  if ! tailscale status >/dev/null 2>&1; then
    echo "Gleich erscheint ein Link. Öffne ihn und melde dich bei Tailscale an (mit demselben Konto wie auf den iPads)."
    tailscale up
  fi
  echo "Falls gleich ein Link zum Einschalten von HTTPS-Zertifikaten erscheint: öffnen, bestätigen, dann läuft das Skript weiter."
  tailscale serve --bg 3000
  adresse="$(tailscale status --json | python3 -c 'import json,sys; print(json.load(sys.stdin)["Self"]["DNSName"].rstrip("."))')"

  read -rp "SSH nur noch über Tailscale erlauben (sicherer; Notzugang bleibt die Hetzner-Konsole)? [j/N] " ssh_privat
  if [ "$ssh_privat" = "j" ]; then
    ufw allow in on tailscale0 to any port 22 proto tcp
    ufw delete allow OpenSSH
  fi
else
  adresse="$(grep '^YOMAKR_DOMAIN=' .env | cut -d= -f2)"
fi

say "Fertig"
echo "Yomakr läuft gleich unter https://$adresse"
if [ "$variante" = "1" ]; then
  echo "Auf jedem iPad die Tailscale-App installieren und mit deinem Konto anmelden, dann die Adresse in Safari öffnen."
fi
echo "Updates einspielen: bash $APP_DIR/deploy/update.sh"
