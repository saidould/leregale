#!/usr/bin/env bash
# Installe (ou met à jour) le site LE REGALE sur un VPS Ubuntu 24.04+ ou Debian 12+.
#   sudo bash installe-leregale.sh                  installe ou met à jour leregale.fr
#   sudo bash installe-leregale.sh autre-domaine.fr installe avec un autre domaine
#   sudo bash installe-leregale.sh --cles           ajoute les clés Stripe et Google (saisie masquée)
#   sudo bash installe-leregale.sh --ouvrir         retire « Site en test » (ouverture aux clients)
# Relancer le script ne touche ni aux commandes, ni aux mots de passe.
set -euo pipefail
umask 022

DEPOT=https://github.com/saidould/leregale.git
APP=/opt/leregale
DONNEES=/var/lib/leregale
REGLAGES=/etc/leregale.env
NODE_LIGNE=latest-v24.x

dire() { printf '\n==> %s\n' "$*"; }
arret() { printf '\nERREUR : %s\n' "$*" >&2; exit 1; }
trap 'echo "ERREUR : arrêt à la ligne $LINENO. Copiez les dernières lignes affichées pour obtenir une aide." >&2' ERR

[ "$(id -u)" = 0 ] || arret "lancez : sudo bash $0"

if [ "${1:-}" = --ouvrir ]; then
  [ -f "$REGLAGES" ] || arret "installez d’abord le site."
  sed -i 's/^MODE_TEST=.*/MODE_TEST=/' "$REGLAGES"
  systemctl restart leregale
  echo "Le site est ouvert aux clients : la mention « Site en test » est retirée."
  if grep -qE '^STRIPE_SECRET_KEY=(sk|rk)_test_' "$REGLAGES"; then
    echo "Votre clé Stripe est une clé de test : le paiement en ligne est caché, les clients paient au comptoir."
    echo "Pour l'activer, relancez avec --cles et collez la clé réelle (sk_live_...) et son webhook."
  fi
  exit 0
fi

if [ "${1:-}" = --cles ]; then
  [ -f "$REGLAGES" ] || arret "installez d'abord le site."
  echo "Collez chaque clé puis Entrée. Rien ne s'affiche, c'est normal. Entrée seule = ne rien changer."
  cle() { # nom, question, format attendu
    local v
    read -rsp "$2 : " v; echo
    v=$(printf %s "$v" | tr -d '[:space:]')
    [ -n "$v" ] || { echo "  inchangée"; return 0; }
    [[ "$v" =~ $3 ]] || arret "cette clé n'a pas le bon format. Rien n'a été changé pour $1."
    grep -q "^$1=" "$REGLAGES" || echo "$1=" >> "$REGLAGES"
    sed -i "s#^$1=.*#$1=$v#" "$REGLAGES"; echo "  enregistrée"
  }
  cle STRIPE_SECRET_KEY "Clé secrète Stripe (sk_...)" '^(sk|rk)_(test|live)_[A-Za-z0-9]+$'
  cle STRIPE_WEBHOOK_SECRET "Secret du webhook Stripe (whsec_...)" '^whsec_[A-Za-z0-9+/=]+$'
  cle GOOGLE_CLIENT_ID "ID client Google (...apps.googleusercontent.com)" '^[A-Za-z0-9.-]+\.apps\.googleusercontent\.com$'
  cle GOOGLE_CLIENT_SECRET "Code secret Google" '^[A-Za-z0-9_-]{10,}$'
  systemctl restart leregale
  echo "Terminé : le site a redémarré avec ces réglages."
  exit 0
fi

. /etc/os-release
case "${ID:-}" in ubuntu|debian) ;; *) arret "il faut un serveur Ubuntu ou Debian." ;; esac
case "$(uname -m)" in x86_64) ARCH=x64 ;; aarch64) ARCH=arm64 ;; *) arret "processeur non pris en charge." ;; esac

DOMAINE=${1:-}
[ -n "$DOMAINE" ] || DOMAINE=$(sed -n 's#^SITE_URL=https://##p' "$REGLAGES" 2>/dev/null || true)
DOMAINE=${DOMAINE:-leregale.fr}
[[ "$DOMAINE" =~ ^[a-z0-9]([a-z0-9.-]*[a-z0-9])?\.[a-z]{2,}$ ]] || arret "nom de domaine incorrect : $DOMAINE"

# Un autre serveur web (Plesk, Apache, nginx) empêcherait le site de s'afficher : on ne le supprime pas sans accord.
AUTRE=$(ss -Hltnp '( sport = :80 or sport = :443 )' 2>/dev/null | grep -oE '"[^"]+"' | tr -d '"' | grep -vx caddy | sort -u | head -3 | xargs || true)
[ -z "$AUTRE" ] || arret "un autre serveur web utilise déjà ce VPS : $AUTRE. Réinstallez le VPS avec Ubuntu 24.04 seul (sans Plesk), puis relancez."

dire "1/6 Programmes nécessaires"
export DEBIAN_FRONTEND=noninteractive
apt-get -o DPkg::Lock::Timeout=300 update -q
apt-get -o DPkg::Lock::Timeout=300 install -y -q ca-certificates curl git xz-utils openssl ufw cron caddy

dire "2/6 Node.js"
TMP=$(mktemp -d); trap 'rm -rf "$TMP"' EXIT
curl -fsSL --retry 3 "https://nodejs.org/dist/$NODE_LIGNE/SHASUMS256.txt" -o "$TMP/SHASUMS256.txt"
ARCHIVE=$(grep -oE "node-v[0-9.]+-linux-$ARCH\.tar\.xz" "$TMP/SHASUMS256.txt" | head -1)
[ -n "$ARCHIVE" ] || arret "Node.js introuvable."
NODE=/opt/${ARCHIVE%.tar.xz}
if [ ! -x "$NODE/bin/node" ]; then
  curl -fsSL --retry 3 "https://nodejs.org/dist/$NODE_LIGNE/$ARCHIVE" -o "$TMP/$ARCHIVE"
  (cd "$TMP" && grep " $ARCHIVE\$" SHASUMS256.txt | sha256sum -c -)
  tar -xJf "$TMP/$ARCHIVE" -C "$TMP" --no-same-owner
  mv "$TMP/${ARCHIVE%.tar.xz}" "$NODE"
fi
ln -sfn "$NODE" /opt/leregale-node

dire "3/6 Code du site"
if [ -d "$APP/.git" ]; then git -C "$APP" pull -q --ff-only; else git clone -q --depth 1 "$DEPOT" "$APP"; fi
id leregale >/dev/null 2>&1 || useradd --system --home-dir "$DONNEES" --shell /usr/sbin/nologin leregale

dire "4/6 Réglages"
NOUVEAU=
if [ ! -f "$REGLAGES" ]; then
  NOUVEAU=1
  (umask 077; cat > "$REGLAGES" <<FIN
PORT=3000
SITE_URL=https://$DOMAINE
DATA_DIR=$DONNEES
TRUST_PROXY=1
MODE_TEST=1
ADMIN_PASSWORD=$(openssl rand -hex 8)
GESTION_PASSWORD=$(openssl rand -hex 8)
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
STRIPE_SECRET_KEY=
STRIPE_WEBHOOK_SECRET=
FIN
  )
else
  sed -i "s#^SITE_URL=.*#SITE_URL=https://$DOMAINE#" "$REGLAGES"
fi

cat > /etc/systemd/system/leregale.service <<FIN
[Unit]
Description=Site LE REGALE
After=network-online.target
Wants=network-online.target

[Service]
User=leregale
WorkingDirectory=$APP
EnvironmentFile=$REGLAGES
ExecStart=/opt/leregale-node/bin/node server.js
Restart=always
RestartSec=3
StateDirectory=leregale
StateDirectoryMode=0700
NoNewPrivileges=yes
ProtectSystem=strict
ProtectHome=yes
PrivateTmp=yes

[Install]
WantedBy=multi-user.target
FIN

# Copie des données chaque nuit, 14 jours gardés (sur ce même serveur).
cat > /etc/cron.daily/leregale <<'FIN'
#!/bin/sh
umask 077
mkdir -p /var/backups/leregale
[ -f /var/lib/leregale/commandes.json ] || exit 0
gzip -c /var/lib/leregale/commandes.json > "/var/backups/leregale/commandes-$(date +%F).json.gz"
find /var/backups/leregale -name 'commandes-*.json.gz' -mtime +14 -delete
FIN
chmod 755 /etc/cron.daily/leregale

dire "5/6 Adresse et cadenas HTTPS"
MARQUE='# Fichier créé par installe-leregale.sh'
if [ -f /etc/caddy/Caddyfile ] && ! grep -qF "$MARQUE" /etc/caddy/Caddyfile; then cp /etc/caddy/Caddyfile "/etc/caddy/Caddyfile.avant-leregale"; fi
cat > /etc/caddy/Caddyfile <<FIN
$MARQUE
$DOMAINE {
	encode gzip
	reverse_proxy 127.0.0.1:3000
}
www.$DOMAINE {
	redir https://$DOMAINE{uri} permanent
}
FIN

# Pare-feu : le port SSH réellement utilisé reste ouvert.
mkdir -p /run/sshd
PORTS_SSH=$(sshd -T 2>/dev/null | awk '$1=="port"{print $2}' || true)
for p in ${PORTS_SSH:-22} ${SSH_CONNECTION:+${SSH_CONNECTION##* }}; do ufw allow "$p/tcp" >/dev/null; done
ufw allow 80/tcp >/dev/null; ufw allow 443/tcp >/dev/null
ufw --force enable >/dev/null

dire "6/6 Démarrage"
systemctl daemon-reload
systemctl enable -q leregale caddy
systemctl restart leregale caddy
OK=
for _ in $(seq 20); do if curl -fsS -o /dev/null http://127.0.0.1:3000/ 2>/dev/null; then OK=1; break; fi; sleep 1; done
[ -n "$OK" ] || { journalctl -u leregale -n 20 --no-pager; arret "le site ne démarre pas."; }

IP=$(ip -4 route get 1.1.1.1 2>/dev/null | sed -n 's/.* src \([0-9.]*\).*/\1/p' || true)
DNS=$(getent ahostsv4 "$DOMAINE" | awk 'NR==1{print $1}' || true)
echo; echo "Le site tourne sur ce serveur."
echo "  Site    : https://$DOMAINE"
echo "  Cuisine : https://$DOMAINE/cuisine"
echo "  Gestion : https://$DOMAINE/gestion"
if [ -n "$NOUVEAU" ]; then
  echo; echo "MOTS DE PASSE, à noter maintenant et à ne partager qu’avec l’équipe :"
  sed -n 's/^ADMIN_PASSWORD=/  Cuisine et comptoir : /p; s/^GESTION_PASSWORD=/  Gestion (patron)    : /p' "$REGLAGES"
fi
if [ "$DNS" != "$IP" ]; then
  echo; echo "RESTE À FAIRE là où le domaine est acheté, dans la zone DNS de $DOMAINE :"
  echo "  une ligne A pour $DOMAINE vers $IP"
  echo "  une ligne A pour www.$DOMAINE vers $IP"
  echo "  et supprimer les anciennes lignes A et AAAA de ces deux noms."
  echo "Le cadenas HTTPS s’active tout seul ensuite."
fi
