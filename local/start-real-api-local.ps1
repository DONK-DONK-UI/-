﻿$ErrorActionPreference = 'Stop'

# 加载本地真实 API Key（位于仓库外，绝不提交到 git）
$secretFile = $env:SUNSHINE_LOCAL_CONFIG
if ($secretFile -and (Test-Path -LiteralPath $secretFile)) {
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
$env:SUNSHINE_DB_FILE = "$PSScriptRoot/data/sunshine.sqlite"
$env:SUNSHINE_DEAI_LOG_FILE = "$PSScriptRoot/data/deai-trace.jsonl"
$env:CPA_MAX_TOKENS = '6000'
$env:SUNSHINE_ENABLE_PIPELINE = 'true'
$env:SUNSHINE_MODULES = "$PSScriptRoot/../src/_modules_src"
$env:SUNSHINE_PYTHON = 'python'
$env:SUNSHINE_TIMEOUT_MS = '90000'
$env:ADMIN_PASSWORD = 'local-admin'
$env:ADMIN_SESSION_SECRET = 'local-admin-secret-7f3a9c1e5b8d2046'
$env:USER_SESSION_SECRET = 'local-user-secret-2b6e4d8a0c1f3579'
$env:ORDER_LOOKUP_SECRET = 'local-lookup-secret-9d1f3a5c7e204b68'

if (Get-NetTCPConnection -LocalPort 3399 -State Listen -ErrorAction SilentlyContinue) {
  throw 'Port 3399 is in use. Stop the previous local instance first.'
}
New-Item -ItemType Directory -Force -Path "$PSScriptRoot/data" | Out-Null
Set-Location "$PSScriptRoot/../src"
$worker = Start-Process -FilePath 'node' -ArgumentList 'server/creation/worker.js' -WindowStyle Hidden -PassThru
try { node server/index.js } finally { if (!$worker.HasExited) { $worker.Kill() } }
