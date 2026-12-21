set -e
echo "AGENT=$(systemctl is-active sunshine-perfumer-agent)"
echo "WORKER=$(systemctl is-active sunshine-perfumer-worker)"
echo "HOME_HTTP=$(curl -s -o /dev/null -w '%{http_code}' https://sunshine-perfumer.com/)"
echo "CAPTCHA_HTTP=$(curl -s -o /dev/null -w '%{http_code}' https://sunshine-perfumer.com/api/auth/captcha)"
echo "ADMIN_UNAUTH_HTTP=$(curl -s -o /dev/null -w '%{http_code}' https://sunshine-perfumer.com/api/admin/preset-library)"
echo "MARKET_HTTP=$(curl -s -o /dev/null -w '%{http_code}' https://sunshine-perfumer.com/app/market)"

node - <<'EOF'
const fs = require('fs');
const dir = '/opt/sunshine-perfumer-agent/dist/assets';
const b = fs.readdirSync(dir).find((f) => /^index-.*\.js$/.test(f));
const js = fs.readFileSync(dir + '/' + b, 'utf8');
const ids = Array.from({ length: 18 }, (_, i) => 'PRESET-' + String(i + 1).padStart(2, '0'));
const miss = ids.filter((id) => !js.includes(id));
const leak = /(MAT-DY-|MAT-NVT-|MAT-WY-|unit_price_cny)/.test(js);
console.log('LIVE_BUNDLE=' + b);
console.log('PRESETS_18_MISSING=' + JSON.stringify(miss));
console.log('SECRET_LEAKED=' + leak);

const pLib = JSON.parse(fs.readFileSync('/opt/sunshine-perfumer-agent/pipeline/knowledge/PRESET_SCENTS_LIBRARY.json', 'utf8'));
const mLib = JSON.parse(fs.readFileSync('/opt/sunshine-perfumer-agent/pipeline/knowledge/REAL_PURCHASED_MATERIALS.json', 'utf8'));
console.log('SERVER_PRESET_COUNT=' + (pLib.presets ? pLib.presets.length : 0));
console.log('SERVER_MATERIAL_BOTTLES=' + (mLib.materials ? mLib.materials.length : 0));

const { DatabaseSync } = require('node:sqlite');
const db = new DatabaseSync('/opt/sunshine-perfumer-agent/data/sunshine.sqlite', { readOnly: true });
console.log('POST_RECORDS=' + db.prepare('SELECT COUNT(*) AS c FROM records').get().c);
console.log('POST_USERS=' + db.prepare("SELECT COUNT(*) AS c FROM records WHERE namespace='users'").get().c);
db.close();
EOF
