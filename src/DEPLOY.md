# 部署步骤（增量升级）

服务器上有正在运行的服务与订单数据，因此采用**合并式升级**：
只新增与覆盖代码，不删除任何现有文件，订单数据另行处理。

## 1. 备份
   cd /opt
   ts=$(date +%Y%m%d-%H%M%S)
   cp -a sunshine-perfumer-agent sunshine-perfumer-agent.bak-$ts
   echo "备份完成: /opt/sunshine-perfumer-agent.bak-$ts"

## 2. 解压合并（不删任何现有文件）
   tar -xzf sunshine-perfumer-deploy-*.tar.gz -C /opt/sunshine-perfumer-agent

## 3. Python 依赖（只有一个非标准库）
   pip3 install Pillow

## 4. 配置 .env（只追加，不覆盖已有键）
   cd /opt/sunshine-perfumer-agent
   [ -f .env ] || cp .env.example .env
   chmod 600 .env
   # 必须确认这几项：
   #   SUNSHINE_MODULES=/opt/sunshine-perfumer-agent/_modules_src
   #   SUNSHINE_PYTHON=python3
   #   CPA_API_KEY=<密钥>
   #   ADMIN_PASSWORD=<至少32位>
   #   ADMIN_SESSION_SECRET=<至少32位>

## 5. 更新 systemd（服务名与端口不变）
   cp sunshine-perfumer-agent.service /etc/systemd/system/
   systemctl daemon-reload
   systemctl restart sunshine-perfumer-agent

## 6. 验证
   curl -s http://127.0.0.1:4175/api/health          # 旧接口，应 ok
   curl -s http://127.0.0.1:4175/api/engine/health   # 新链路

   /api/engine/health 期望：
     lin_yuan.catalog = 473
     formula_generator.loaded = true
     architecture_layer.loaded = true

## 7. 回滚（若出问题）
   systemctl stop sunshine-perfumer-agent
   rm -rf /opt/sunshine-perfumer-agent
   mv /opt/sunshine-perfumer-agent.bak-<时间戳> /opt/sunshine-perfumer-agent
   systemctl start sunshine-perfumer-agent

## 注意
- 不碰 nginx 配置，现有域名与证书继续用
- data/ 下若存在旧的 presale-orders.json，按约定可删除（其中含旧格式配方快照）
- data/scent-certificates.json 含完整配方，权限必须 600
