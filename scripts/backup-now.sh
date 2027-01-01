#!/bin/zsh
# Backs up a database and proves the file restores. It asks for the secrets and saves neither.
#   zsh scripts/backup-now.sh
# For the live site use the public address: Railway, Postgres service, Variables, DATABASE_PUBLIC_URL.
cd "${0:A:h}/.." || exit 1
command -v node >/dev/null || export PATH="$HOME/.local/node/bin:$PATH"
command -v node >/dev/null || { echo "Node.js was not found. Nothing was done."; exit 1; }

read -rs "DATABASE_URL?Database public URL (stays hidden), then Enter: "; echo
[[ "$DATABASE_URL" == postgres* ]] || { echo "That is not a database address (it starts with postgresql://). Nothing was done."; exit 1; }
[[ "$DATABASE_URL" != *'${{'* && "$DATABASE_URL" != *'@:'* ]] || { echo "That address is not filled in. In Railway, the Postgres service needs public networking switched on. Nothing was done."; exit 1; }
[[ "$DATABASE_URL" != *.railway.internal* ]] || { echo "That is Railway's private address. Copy DATABASE_PUBLIC_URL instead. Nothing was done."; exit 1; }
read -rs "BACKUP_PASSPHRASE?Backup passphrase, 12 characters or more (stays hidden), then Enter: "; echo
read -rs "again?The same passphrase again, then Enter: "; echo
[[ "$BACKUP_PASSPHRASE" == "$again" ]] || { echo "The two passphrases differ. Nothing was done."; exit 1; }
(( ${#BACKUP_PASSPHRASE} >= 12 )) || { echo "The passphrase needs 12 characters or more. Nothing was done."; exit 1; }
export DATABASE_URL BACKUP_PASSPHRASE

node scripts/backup.mjs create || exit 1
newest=(backups/*.backup(om[1]))
node scripts/backup.mjs verify "$newest" || { echo "DO NOT rely on this file: it did not restore cleanly."; exit 1; }
echo "Done. Your backup is $PWD/$newest"
