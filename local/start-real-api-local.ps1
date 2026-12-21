$ErrorActionPreference = 'Stop'

# 加载本地真实 API Key（位于仓库外，绝不提交到 git）
$secretFile = 'D:\sunshine-perfumer\secrets\real-api.env'
if (Test-Path $secretFile) {
  Get-Content $secretFile | ForEach-Object {
    $line = $_.Trim()
    if ($line -and -not $line.StartsWith('#') -and $line.Contains('=')) {
      $idx = $line.IndexOf('=')
      $k = $line.Substring(0, $idx).Trim()
      $v = $line.Substring($idx + 1).Trim().Trim('"').Trim("'")
      [Environment]::SetEnvironmentVariable($k, $v, 'Process')
    }
  }
}

$env:PORT = '3399'
$env:NODE_ENV = 'development'
$env:PAYMENT_ENABLED = 'false'
$env:SUNSHINE_LOCAL_AUTO_FULFIL = 'true'
$env:SUNSHINE_ENGINE_MODE = 'preset_match'
$env:SUNSHINE_DB_FILE = 'D:\sunshine-perfumer\app\local\data\sunshine.sqlite'
$env:SUNSHINE_DEAI_LOG_FILE = 'D:\sunshine-perfumer\app\local\data\deai-trace.jsonl'
$env:CPA_MAX_TOKENS = '6000'
$env:SUNSHINE_ENABLE_PIPELINE = 'true'
$env:SUNSHINE_MODULES = 'D:\sunshine-perfumer\app\src\_modules_src'
$env:SUNSHINE_PYTHON = 'python'
$env:SUNSHINE_TIMEOUT_MS = '90000'
$env:ADMIN_PASSWORD = 'local-admin'
$env:ADMIN_SESSION_SECRET = 'local-admin-secret-7f3a9c1e5b8d2046'
$env:USER_SESSION_SECRET = 'local-user-secret-2b6e4d8a0c1f3579'
$env:ORDER_LOOKUP_SECRET = 'local-lookup-secret-9d1f3a5c7e204b68'

# 清空本次测试前的 deai trace 文件
if (Test-Path $env:SUNSHINE_DEAI_LOG_FILE) { Remove-Item $env:SUNSHINE_DEAI_LOG_FILE -Force }

# 清理占用 3399 的旧进程与旧 worker
$pids = Get-NetTCPConnection -LocalPort 3399 -State Listen -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess -Unique
foreach ($p in $pids) {
  Stop-Process -Id $p -Force -ErrorAction SilentlyContinue
}
Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -like '*worker.js*' } | ForEach-Object {
  Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue
}

$workerOut = 'D:\sunshine-perfumer\app\local\data\worker.log'
$workerErr = 'D:\sunshine-perfumer\app\local\data\worker.err.log'
Start-Process -FilePath 'node' -ArgumentList 'D:\sunshine-perfumer\app\src\server\creation\worker.js' -WorkingDirectory 'D:\sunshine-perfumer\app\src' -RedirectStandardOutput $workerOut -RedirectStandardError $workerErr -NoNewWindow

Set-Location 'D:\sunshine-perfumer\app\src'
node server/index.js
