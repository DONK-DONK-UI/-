set -e

echo "=== 1. Extract incremental bundle (never touching data/, .env, node_modules/, payment.env) ==="
rm -rf /opt/sunshine-perfumer-agent/dist
tar -xzf /tmp/deploy-v11-final.tar.gz -C /opt/sunshine-perfumer-agent
rm -f /tmp/deploy-v11-final.tar.gz

echo "=== 2. Verify untouched configs & updated knowledge files ==="
ls -la /opt/sunshine-perfumer-agent/.env /etc/sunshine-perfumer/payment.env
ls -la /opt/sunshine-perfumer-agent/pipeline/knowledge/REAL_PURCHASED_MATERIALS.json /opt/sunshine-perfumer-agent/pipeline/knowledge/PRESET_SCENTS_LIBRARY.json

echo "=== 3. Restart services ==="
systemctl restart sunshine-perfumer-agent sunshine-perfumer-worker
sleep 3
echo "AGENT_STATUS=$(systemctl is-active sunshine-perfumer-agent)"
echo "WORKER_STATUS=$(systemctl is-active sunshine-perfumer-worker)"

echo "=== 4. Online HTTPS Acceptance Checks ==="
echo "HOME_HTTP=$(curl -s -o /dev/null -w '%{http_code}' https://sunshine-perfumer.com/)"
echo "MARKET_HTTP=$(curl -s -o /dev/null -w '%{http_code}' https://sunshine-perfumer.com/app/market)"
echo "LOGIN_HTTP=$(curl -s -o /dev/null -w '%{http_code}' https://sunshine-perfumer.com/app/login)"
echo "CAPTCHA_HTTP=$(curl -s -o /dev/null -w '%{http_code}' https://sunshine-perfumer.com/api/auth/captcha)"
echo "ADMIN_PRESET_LIB_UNAUTH_HTTP=$(curl -s -o /dev/null -w '%{http_code}' https://sunshine-perfumer.com/api/admin/preset-library)"

echo "=== 5. Verify 18 presets & zero raw material leakage in live frontend bundle ==="
node - <<'EOF'
const fs = require('fs');
const dir = '/opt/sunshine-perfumer-agent/dist/assets';
const b = fs.readdirSync(dir).find((f) => /^index-.*\.js$/.test(f));
const js = fs.readFileSync(dir + '/' + b, 'utf8');
const ids = Array.from({ length: 18 }, (_, i) => 'PRESET-' + String(i + 1).padStart(2, '0'));
const miss = ids.filter((id) => !js.includes(id));
const leak = /(MAT-(?:DY|NVT|WY)-\d+|CARRIER-MMB|unit_price_cny)/.test(js);
console.log('LIVE_BUNDLE=' + b);
console.log('PRESETS_18_MISSING=' + JSON.stringify(miss));
console.log('FRONTEND_SECRET_LEAKED=' + leak);

const { DatabaseSync } = require('node:sqlite');
const db = new DatabaseSync('/opt/sunshine-perfumer-agent/data/sunshine.sqlite', { readOnly: true });
console.log('POST_RECORDS=' + db.prepare('SELECT COUNT(*) AS c FROM records').get().c);
console.log('POST_USERS=' + db.prepare("SELECT COUNT(*) AS c FROM records WHERE namespace='users'").get().c);
db.close();
EOF
