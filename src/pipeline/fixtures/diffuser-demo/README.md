# 无火香薰引擎离线演示

从仓库根目录运行 `python -B -m unittest discover -s src/pipeline/tests -v`。测试使用标准库，并为启动的子进程设置 `SUNSHINE_LIBRARY_MODE=demo`。演示使用 12 条虚拟画像和测试比例上下限，覆盖匹配、选料和求解。画像词典的含义和输入见同目录的 JSON。

手动检查完整响应（PowerShell）

```powershell
$env:SUNSHINE_LIBRARY_MODE = 'demo'
'{"op":"pipeline","feeling":{"coolness":"HIGH","woodiness":"HIGH","sweetness":"LOW","dryness":"HIGH"},"disclosure":"full"}' | python -B src/pipeline/run.py
```

演示使用显式 `feeling`，`sweetness: LOW` 或明确写「不要甜」时排除高甜样本。只输入「清冷」不会触发排除。`avoid_tags` 可附带需要排除的标签。分开调用 `architect` 和 `formulate` 时，通过两次请求传递相同的忌口与文本条件。`demo_pct_bounds` 只用于测试数值约束，生产所需的原料限量必须来自对应商品和成品用途的资料。

## 管理员页面联调样例

第一条由演示引擎在 `disclosure=full` 时返回，并由 Node 后端存入封存记录。其他两条用于管理端页面预览，后续由正式原料与制作流程提供。旧记录可以缺少 `diffuser_readiness`，此时后台可显示「没有制作资料」。管理员接口需要显式读取封存记录上的该字段。

```json
[
  {"diffuser_readiness": {"status": "demo_only", "batch_guides": []}},
  {"diffuser_readiness": {"status": "pending_material_data", "batch_guides": []}},
  {"diffuser_readiness": {"status": "ready_for_batch_guide", "batch_guides": []}}
]
```

最后一条示例表示资料已齐备，可以请求生成制作单。正式接口应返回结构化制作单，并只接受可追溯且已审核的原料和基液参数。
