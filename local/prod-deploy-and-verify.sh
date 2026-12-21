set -e

echo "=== 1. Extract incremental bundle (never touching data/, .env, node_modules/, payment.env) ==="
rm -rf /opt/sunshine-perfumer-agent/dist
tar -xzf /tmp/deploy-v11-real-materials.tar.gz -C /opt/sunshine-perfumer-agent
rm -f /tmp/deploy-v11-real-materials.tar.gz

echo "=== 2. Verify knowledge files & untouched configs ==="
ls -la /opt/sunshine-perfumer-agent/.env /etc/sunshine-perfumer/payment.env
ls -la /opt/sunshine-perfumer-agent/pipeline/knowledge/REAL_PURCHASED_MATERIALS.json /opt/sunshine-perfumer-agent/pipeline/knowledge/PRESET_SCENTS_LIBRARY.json

echo "=== 3. Restart services ==="
systemctl restart sunshine-perfumer-agent sunshine-perfumer-worker
sleep 3
echo "AGENT_STATUS=$(systemctl is-active sunshine-perfumer-agent)"
echo "WORKER_STATUS=$(systemctl is-active sunshine-perfumer-worker)"

echo "=== 4. Online Acceptance Checks ==="
HOME_CODE=$(curl -s -o /dev/null -w "%{http_code}" https://sunshine-perfumer.com/)
echo "HOME_HTTP=$HOME_CODE"

CAPTCHA_CODE=$(curl -s -o /dev/null -w "%{http_code}" https://sunshine-perfumer.com/api/auth/captcha)
echo "CAPTCHA_HTTP=$CAPTCHA_CODE"

ADMIN_UNAUTH_CODE=$(curl -s -o /dev/null -w "%{http_code}" https://sunshine-perfumer.com/api/admin/preset-library)
echo "ADMIN_PRESET_LIB_UNAUTH_HTTP=$ADMIN_UNAUTH_CODE"

MARKET_CODE=$(curl -s -o /dev/null -w "%{http_code}" https://sunshine-perfumer.com/app/market)
echo "MARKET_HTTP=$MARKET_CODE"

echo "=== 5. Verify 18 presets in live frontend bundle & zero secret leakage ==="
BUNDLE=$(ls /opt/sunshine-perfumer-agent/dist/assets/index-*.js | head -n 1)
echo "LIVE_BUNDLE=$BUNDLE"
node - "$BUNDLE" <<'EOF'
const fs = require('fs');
const js = fs.readFileSync(process.argv[2], 'utf8');
const presets = ['PRESET-01','PRESET-12','PRESET-13','PRESET-14','PRESET-15','PRESET-16','PRESET-17','PRESET-18','空山禅茶','云端酒店大堂','轻甜小苍兰邂逅'];
const missing = presets.filter((k) => !js.includes(k));
const leaked = /(MAT-DY-|MAT-NVT-|MAT-WY-|unit_price_cny)/.test(js);
console.log('FRONTEND_MISSING_PRESETS=' + JSON.stringify(missing));
console.log('FRONTEND_SECRET_LEAKED=' + leaked);
EOF

echo "=== 6. Post-Deploy DB Counts (Zero Data Loss Check) ==="
node - <<'EOF'
const { DatabaseSync } = require('node:sqlite');
const db = new DatabaseSync('/opt/sunshine-perfumer-agent/data/sunshine.sqlite', { readOnly: true });
const total = db.prepare('SELECT COUNT(*) AS c FROM records').get().c;
const users = db.prepare("SELECT COUNT(*) AS c FROM records WHERE namespace='users'").get().c;
console.log(`POST_RECORDS=${total}`);
console.log(`POST_USERS=${users}`);
db.close();
EOF
