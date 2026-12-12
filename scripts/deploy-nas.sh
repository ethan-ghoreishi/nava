#!/usr/bin/env bash
# Puts Nava's receiver on the NAS: one PHP file into web/nava/, copied over the
# mounted `web` share (no SSH). The app itself is on GitHub Pages, so nothing else
# goes to the NAS. Only ever touches web/nava/ — never another app's files.
set -euo pipefail
cd "$(dirname "$0")/.."

DEST=/Volumes/web/nava
SHARE="$(dirname "$DEST")"

if [ -n "${NAVA_DEPLOY_DIR:-}" ] || [ "$(basename "$DEST")" != "nava" ] || [ -L "$DEST" ] || [ -L "$SHARE" ]; then
  echo "Refusing: the destination must be a folder named 'nava' (got $DEST)."
  exit 1
fi
if ! mount | grep -Eq '^//([^ ]+@)?192\.168\.0\.20/web on /Volumes/web \(smbfs,'; then
  echo "The NAS web share is not mounted at $SHARE."
  echo "Finder -> Go -> Connect to Server -> smb://192.168.0.20 -> mount 'web', then retry."
  exit 1
fi

php -l nas/nava.php >/dev/null
mkdir -p "$DEST"
# Copy then rename, so the web server never runs a half-copied file.
for target in "$DEST/nava.php" "$DEST/nava-config.php"; do
  if [ -L "$target" ] || { [ -e "$target" ] && [ ! -f "$target" ]; }; then
    echo "Refusing unexpected receiver or config path."
    exit 1
  fi
done
tmp="$(mktemp "$DEST/.nava.php.XXXXXXXX")"
cat nas/nava.php > "$tmp"
cmp nas/nava.php "$tmp"
mv -f "$tmp" "$DEST/nava.php"
cmp nas/nava.php "$DEST/nava.php"

CONFIG="$DEST/nava-config.php"
if [ ! -f "$CONFIG" ]; then
  # 24 characters with no look-alikes. A fixed read first: under pipefail, tr cut off by head would abort.
  RAW="$(head -c 2048 /dev/urandom | LC_ALL=C tr -dc 'abcdefghjkmnpqrstuvwxyz23456789')"
  [ "${#RAW}" -ge 24 ] || { echo "Could not make a token; run the deploy again."; exit 1; }
  set -C
  printf "<?php\n// Nava receiver settings. The token is entered once in Nava (Settings) on each device. Never commit.\n// Data lives outside the web root, in the 'nava-data' shared folder.\nreturn ['token' => '%s', 'base' => '/volume1/nava-data'];\n" "${RAW:0:24}" > "$CONFIG"
  echo "Created $CONFIG with a new token (open it to copy the token into Nava's Settings)."
fi

echo "Receiver deployed to $DEST/nava.php"
