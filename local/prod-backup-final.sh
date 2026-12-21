set -e
mkdir -p /var/backups/sunshine/db

echo "=== Pre-Deploy DB Counts ==="
node - <<'EOF'
const { DatabaseSync } = require('node:sqlite');
const db = new DatabaseSync('/opt/sunshine-perfumer-agent/data/sunshine.sqlite', { readOnly: true });
const total = db.prepare('SELECT COUNT(*) AS c FROM records').get().c;
const users = db.prepare("SELECT COUNT(*) AS c FROM records WHERE namespace='users'").get().c;
console.log(`PRE_RECORDS=${total}`);
console.log(`PRE_USERS=${users}`);
db.close();
EOF

DB_BK="/var/backups/sunshine/db/sunshine-pre-v11-deploy.sqlite"
if [ -f "$DB_BK" ]; then
  DB_BK="/var/backups/sunshine/db/sunshine-pre-v11-deploy-$(date +%Y%m%d-%H%M%S).sqlite"
fi
node - "$DB_BK" <<'EOF'
const { DatabaseSync } = require('node:sqlite');
const target = process.argv[2];
const db = new DatabaseSync('/opt/sunshine-perfumer-agent/data/sunshine.sqlite');
db.exec(`VACUUM INTO '${target.replace(/'/g, "''")}'`);
db.close();
console.log('VACUUM_INTO_OK=' + target);
EOF
ls -lh "$DB_BK"

CODE_BK="/var/backups/sunshine/code-pre-v11-deploy.tar.gz"
if [ -f "$CODE_BK" ]; then
  CODE_BK="/var/backups/sunshine/code-pre-v11-deploy-$(date +%Y%m%d-%H%M%S).tar.gz"
fi
tar --exclude='data' --exclude='node_modules' --exclude='.env' -czf "$CODE_BK" -C /opt/sunshine-perfumer-agent .
ls -lh "$CODE_BK"
