# ============================================================================
# 本地开发启动器（不碰线上数据、不发真邮件、不花模型钱）
#
# 用法（在原生 PowerShell 里）：
#   cd E:\AI调香
#   powershell -NoProfile -ExecutionPolicy Bypass -File .\local\run-local.ps1              # 只起 API（development）
#   powershell -NoProfile -ExecutionPolicy Bypass -File .\local\run-local.ps1 -Mode full    # 连前端页面一起看
#
# 两种模式的区别：
#   api  —— NODE_ENV=development，只提供 /api（前端请用 web\ 里的 vite dev，5173 端口，代理到 3399）
#   full —— NODE_ENV=production，后端顺便把 src\dist 里的前端产物发出来，
#           直接开 http://127.0.0.1:3399 就能看到完整站点（数据仍然是本地库）
#
# 它做的事：
#   · 端口 3399（不和线上 4175 冲突）
#   · 数据库指到 E:\AI调香\local\data\sunshine.sqlite（独立的空库，随便造数据）
#   · 关掉支付、实体交付、气味 Agent
#   · 清空 SMTP 与模型端点 —— 本地不会发邮件、不会调用 DeepSeek
#   · 用本地专用会话密钥，和生产的密钥无关
# ============================================================================

param(
  [ValidateSet('api', 'full')]
  [string]$Mode = 'api'
)

$ErrorActionPreference = 'Stop'

$Root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$App  = Join-Path $Root 'src'
$Data = Join-Path $Root 'local\data'
$Port = 3399

if (-not (Test-Path (Join-Path $App 'server\index.js'))) {
  Write-Host "找不到 src\server\index.js，先确认工作区在 $Root" -ForegroundColor Red
  exit 1
}
if (-not (Test-Path (Join-Path $App 'node_modules'))) {
  Write-Host "还没装依赖：先在 src 目录跑 npm install --omit=dev" -ForegroundColor Yellow
  exit 1
}
if ($Mode -eq 'full' -and -not (Test-Path (Join-Path $App 'dist\index.html'))) {
  Write-Host "src\dist 里没有前端产物，full 模式起不来；改用 -Mode api，或用 web\ 的 vite dev" -ForegroundColor Yellow
  exit 1
}

New-Item -ItemType Directory -Force -Path $Data | Out-Null

# ── 运行环境：api=development / full=production（后者顺带发 dist）──
$env:NODE_ENV = if ($Mode -eq 'full') { 'production' } else { 'development' }
$env:PORT     = "$Port"
$env:SUNSHINE_DB_FILE = Join-Path $Data 'sunshine.sqlite'

# ── 关闭一切会动钱/动外部服务的开关 ──
$env:PAYMENT_ENABLED                  = 'false'
$env:SCENT_AGENT_ENABLED              = 'false'
$env:SUNSHINE_ENABLE_PHYSICAL_DELIVERY = 'false'

# ── 邮件与模型：清空（值为空 = 已定义，dotenv 不会再用 .env 里的值覆盖）──
foreach ($k in @('SMTP_HOST','SMTP_PORT','SMTP_USER','SMTP_PASSWORD','SMTP_FROM_NAME',
                 'CPA_BASE_URL','CPA_API_KEY','CPA_MODEL','CPA_MAX_TOKENS',
                 'ALIPAY_APP_ID','ALIPAY_PRIVATE_KEY_FILE','ALIPAY_PRIVATE_KEY',
                 'ALIPAY_PUBLIC_KEY','ALIPAY_GATEWAY','ALIPAY_SELLER_ID')) {
  Set-Item -Path "Env:$k" -Value ''
}

# ── 本地专用凭据（与生产完全无关）──
$env:ADMIN_PASSWORD        = 'local-admin'
$env:ADMIN_SESSION_SECRET  = 'local-admin-secret-7f3a9c1e5b8d2046'
$env:USER_SESSION_SECRET   = 'local-user-secret-2b6e4d8a0c1f3579'
$env:ORDER_LOOKUP_SECRET   = 'local-lookup-secret-9d1f3a5c7e204b68'
$env:FORMULA_PRICE_CENTS   = '100'   # 本地显示 ¥1

# ── 调香引擎（Python）──
$env:SUNSHINE_MODULES    = Join-Path $App '_modules_src'
$env:SUNSHINE_PYTHON     = 'python'
$env:SUNSHINE_TIMEOUT_MS = '60000'

Write-Host ''
Write-Host '================================================================'
Write-Host "  模式    : $Mode  (NODE_ENV=$env:NODE_ENV)"
if ($Mode -eq 'full') {
  Write-Host "  站点    : http://127.0.0.1:$Port/        ← 直接打开"
} else {
  Write-Host "  接口    : http://127.0.0.1:$Port/api/health"
  Write-Host "  前端    : 到 web\ 目录跑 npm run dev（5173，代理到 $Port）"
}
Write-Host "  数据库  : $env:SUNSHINE_DB_FILE"
Write-Host "  后台    : http://127.0.0.1:$Port/admin   密码 local-admin"
Write-Host '  停止: 按 Ctrl+C'
Write-Host '================================================================'
Write-Host ''

Set-Location $App
node server/index.js
