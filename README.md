# SUNSHINE PERFUMER（阳光调香师）

将用户上传的照片、文字与生活线索转化为 24 维感觉画像与专属数字气味档案的 Web 应用。

## 目录结构
- `web/`：前端工程（Vite + React + TypeScript + Tailwind CSS）
- `src/`：后端工程（Node.js + Express + SQLite + Python 调香链路）
- `local/`：本地隔离启动脚本与本地测试账号种子脚本（不连线上库、不发邮件、不扣费）

## 本地隔离环境快速启动（Windows PowerShell）

### 1. 安装依赖（首次运行）
`powershell
cd src
npm install --omit=dev
cd ..\web
npm install
`

### 2. 启动本地隔离后端（端口 3399）
`powershell
cd ..
powershell -NoProfile -ExecutionPolicy Bypass -File .\local\run-local.ps1
`

### 3. 写入本地测试账号（首次运行，绕过邮件验证码）
`powershell
node local\seed-user.mjs --email localdemo@qq.com --password Demo123456 --username localdemo
`

### 4. 新开一个终端启动前端开发服务器（端口 5173）
`powershell
cd web
npm run dev
`

启动后在浏览器访问：
- 调香主页：http://127.0.0.1:5173/app/make
- 气味市集：http://127.0.0.1:5173/app/market
- 个人主页：http://127.0.0.1:5173/app/me （测试账号：`localdemo@qq.com` / `Demo123456`）

## 协作安全规范
- 严禁提交 `.env`、真实密钥、数据库文件或任何线上服务器信息。
