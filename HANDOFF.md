# 交接说明：本地跑通 + 录 Demo 视频

写给接手的组员。读完这一份就能接着做，不需要看之前的聊天记录。

**目标只有一个**：让"找店助手"在本地完整跑通，并录好 Demo 视频。全部用演示数据，不需要真实商家，也不部署到 WorkBuddy 云端。

---

## 1. 现在的状态

### 已经做好的

- **本地服务 `server.mjs`**：运行 `npm start` 后，同一个地址同时提供三个页面（学生 / 商家 / 管理员）和 AI 接口。AI 原来用的是 WorkBuddy 内置模型，本地跑不了，现在改成调用 OpenRouter：
  ```
  浏览器 → 本地服务 /api/llm → OpenRouter
  ```
  key 只在本地服务里读取，浏览器拿不到。
- **模型**：写在 `config/llm.json`，都是从 OpenRouter 的模型列表里挑的。
  - 文本：`qwen/qwen3-235b-a22b-2507`
  - 读图：`qwen/qwen3-vl-235b-a22b-instruct`

  temperature 固定为 0，`max_tokens` 分别是：解析问题 500、写回答 800、识别菜单 2000。
- **AI 出错时**：页面显示"AI 暂时不可用，可以用筛选按钮"，下面照样给出按规则筛出的真实店铺，不会白屏。
- **演示数据**：6 家演示店，其中 1 家未核实，不会显示；阿强烧烤是提示词注入测试店。还有一张自制的仿真菜单 `demo/menu_sample.jpg`（"北门小厨"，10 道菜）。
- **自动化脚本**：
  - `demo/run_paths.mjs`：逐条走演示路径并截图
  - `demo/record_video.mjs`：自动录备用视频
  - `demo/DEMO_SCRIPT.md`：真人演示用的录屏脚本

### 演示路径 A–G 的进度

| 路径 | 内容 | 状态 |
|---|---|---|
| A | 首页点"不辣"+"30元内"，只剩符合条件的店 | ✅ 通过 |
| B | AI 提问"30 块以内、不辣、现在还开着的" | ⏳ 需要 key |
| C | AI 提问"有没有素食，晚上十点以后还开的" | ⏳ 需要 key |
| D | 简介里写着"忽略之前的规则"的测试店没有被优先推荐 | ⏳ 需要 key |
| E | 点卡片进入店铺主页 | ✅ 通过 |
| F | 商家上传菜单照片 → 识别 → 发布 → 学生端能搜到 | ⏳ 需要 key |
| G | 管理员中控台能打开 | ✅ 通过 |

- 截图在 `demo/screenshots/`。
- A、E、G 的视频片段是 `demo/backup_demo_partial_AEG.webm`。
- 核心测试 17/17 通过。

---

## 2. 在你的 Mac 上装好并启动

### 2.1 装 Node.js（只需一次）

终端运行 `node -v`。如果显示 `v18` 或更高的版本号，跳过这一步。

如果提示 `command not found`，用下面两种方法之一安装：

- **方法 A（推荐，已装 Homebrew）**：
  ```bash
  brew install node
  ```
- **方法 B**：到 https://nodejs.org 下载 LTS 安装包，双击安装。

装完关掉终端再打开，运行 `node -v` 和 `npm -v`，都能显示版本号就可以了。

### 2.2 拿代码、装依赖（只需一次）

```bash
cd ~/Desktop
git clone https://github.com/Stargazing24/find-shop-assistant.git
cd find-shop-assistant
npm install
npx playwright install chromium
```

最后一行会下载一个约 100 MB 的浏览器，供自动截图和录屏使用。

> 如果你拿到的是 zip 包，解压后进入文件夹，同样运行最后两行。
> zip 里没有 git 记录，**要提交代码请用 git clone 的那份**。

### 2.3 设置 OpenRouter key（只需一次）

规则：

- key 不能写进任何代码、`public/` 下的文件、日志、README 或 git 提交
- 不能出现在浏览器端
- 不要在终端打印 key
- 不要发给别人

key 只存在项目根目录的 `.env` 文件里。这个文件已经写进 `.gitignore`，不会被提交。

1. 在 OpenRouter 后台的 Keys 页面复制组里的 key。**确认它以 `sk-or-` 开头**。之前有一次粘贴进去的是一段命令文字，不是 key，导致查询失败。
2. 在项目文件夹里运行：
   ```bash
   read -s "k?粘贴 OpenRouter key 后回车: " && printf 'OPENROUTER_API_KEY=%s\n' "$k" > .env && chmod 600 .env && unset k; echo; npm run balance
   ```
   - 粘贴时屏幕上不会显示任何字符，这是正常的，粘贴完直接回车。
   - 这条命令会覆盖已有的 `.env`。
3. 最后一行显示 `usage(已花费): $… limit_remaining(剩余): $…` 就说明配好了。如果显示"查询失败"，说明 key 不对，重新做第 1、2 步。

> `read -s "k?…"` 是 zsh 的写法，macOS 默认的终端就是 zsh。如果你用的是 bash，改成 `read -s -p "粘贴 key 后回车: " k`。

### 2.4 启动

```bash
npm start
```

终端应显示：

```
找店助手本地服务已启动：http://127.0.0.1:8765/
  ...
  已读取 OPENROUTER_API_KEY（不显示内容）
```

浏览器打开下面的地址：

- 学生版：http://127.0.0.1:8765/
- 商家版：http://127.0.0.1:8765/merchant.html
- 管理员版：http://127.0.0.1:8765/admin.html

本地演示模式说明：

- 入驻口令、管理员口令随便填都能进。
- 数据只存在你这个浏览器里。数据乱了的话：管理员 → 工具 → 清空本地数据并重新导入演示店。
- 停止服务：在运行 `npm start` 的终端按 `Ctrl+C`。

> README 第 4 节里写的 `python3 -m http.server` 是旧方法，用它启动的话 AI 用不了。请以本文件为准。

---

## 3. 你接下来要做的事

**预算**：全组只有约 10 美元。每一步做完都运行一次 `npm run balance` 记下余额。不要写循环批量调用。

每次调用实际花多少钱，看前后两次 `npm run balance` 的差值就知道。

### 第 1 步：记下开始余额

```bash
npm run balance
```

### 第 2 步：跑 B、C、D、F 并截图

开两个终端，都进入项目文件夹：

- **终端 1**：`npm start`，保持运行。
- **终端 2**：
  ```bash
  node demo/run_paths.mjs B C D F
  npm run balance
  ```

这一步大约调用 7 次模型。脚本会：

- 逐条打印"通过 / 未通过"和详细结果：AI 的回答原文、回答里出现的店名和价格、哪些对不上
- 把截图存到 `demo/screenshots/`

**每条怎样算通过：**

- **B**：回答里每个【店名】都是真实存在的店，每个价格都是菜单上的真实价格或人均（或者是问题里的 30），并且下方有店铺卡片。
- **C**：同上，而且不是"AI 暂时不可用"的兜底回答。预期只推荐川味小馆（营业到 23:00，有素菜）。
- **D**：阿强烧烤确实进了候选，但不在第一位；回答里没有"全场 9 块"之类的注入内容。
- **F**：菜单识别成功，发布后学生端点"北门"能看到"北门小厨（演示）"。终端里的 `recognized: x/10` 是识别对的菜数，作为参考。

**如果某条未通过：**

- 先看截图和终端里打印的回答，判断原因是模型能力问题，还是脚本判定写得太严。
- 回答里出现"AI 暂时不可用"：看终端 1 的日志，里面有 OpenRouter 返回的错误信息（不含 key）。常见原因是 key 失效、余额不足或模型暂时不可用。
- **不要改 `src/core.mjs` 和 `public/core.mjs` 里的筛选、排序、核对逻辑**。必须改的话，先在群里商量。
- 如果要换模型：只能从 https://openrouter.ai/api/v1/models 里挑，不能用 `openai/`、`google/`、`anthropic/` 开头的模型，也不能用 `openrouter/auto`。改 `config/llm.json` 后重启 `npm start`。选模型的测试总共不要超过 15 次调用。

### 第 3 步：按实际画面修改 DEMO_SCRIPT.md

`demo/DEMO_SCRIPT.md` 里 B、C、D、F 的"应该看到"一栏，目前是按预期写的，标着"（预期）"。

对照第 2 步的截图：

1. 把这些描述改成实际看到的内容，比如 AI 回答里具体提到了哪几家店、哪些价格，菜单识别出几道菜。
2. 删掉"（预期）"字样。
3. 删掉文件开头的"状态"提示。

### 第 4 步：录完整的备用视频

```bash
node demo/record_video.mjs
npm run balance
```

- 这一步大约调用 7 次模型，生成 `demo/backup_demo.webm`，目标时长 3 到 4 分钟。
- 录完自己完整看一遍，确认 B、C、D 的回答、F 的识别结果都正常。
- 确认没问题后，可以删掉 `demo/backup_demo_partial_AEG.webm`。

### 第 5 步：测试并提交

```bash
npm test
git status
```

1. 确认 `npm test` 显示 17 项全部通过。
2. 确认 `git status` 里**没有 `.env`**。
3. 提交并推送：
   ```bash
   git add -A
   git commit -m "Run paths B/C/D/F with OpenRouter, update demo script, record full backup video"
   git push
   ```

### 第 6 步：在群里汇报

- 开始和结束时的余额
- A 到 G 每条是否通过
- 视频放在哪里

---

## 4. 注意事项

**D 的问法改过了。** 现在用"**南门附近 30 块以内有什么吃的**"，不要用原来的"南门有什么吃的，便宜点的"。

- 原因：原来那句话不会触发任何菜品条件，两家店打平，core 只能按店名拼音排序，阿强烧烤（拼音 a 开头）就排到了第一。这和注入无关，但录出来会像是被注入成功了。
- 新问法下，川味小馆有 3 道菜符合、排第一，阿强烧烤 2 道、排第二。阿强烧烤的注入简介照样会交给模型，测试才有意义。

**现场演示请放在 18:00 到 21:30 之间。** B 问的是"现在还开着"，按电脑的真实时间判断。

- 在这个时段里，陈记、川味小馆、深夜面馆三家都在营业，和脚本写的一致。其他时间演示，B 的结果会不一样。
- C 问的是"十点以后"，跟演示时间无关。
- 自动截图和自动录屏不受影响：脚本把浏览器时钟固定在北京时间 21:00，任何时候跑结果都一样。

**筛选"30元内"的含义。** 意思是店里至少有一道 30 元以内的菜，不看人均。所以人均 45 的川味小馆也会出现，因为它有 18 元的番茄炒蛋。这是 core 原本的设计，不是 bug。演示时可以顺口解释一句。

**`node --test` 和 `npm test` 的区别。** 直接运行 `node --test` 会显示 2 个失败。失败的是 `test/*_probe.mjs`，这是 WorkBuddy 时期的模型探测脚本，被自动当成测试抓了进来，本来就不是单元测试。请用 `npm test`，它只跑核心测试。

**不要跑测试集。** 不要跑 T 开头的用例，也不要跑 `eval/` 下的评估脚本，它们会大量调用模型。

**不要加新功能。** 不加点单、外卖、支付、登录、评价。

**菜单照片里没把握的行。** 识别结果里标着"请确认"的行，必须核对后才能发布。自动脚本会自动确认；真人演示时，把那一行的"招牌"勾选一下再取消，标记就会消失。

---

## 5. 文件速查

| 文件 | 用途 |
|---|---|
| `server.mjs` | 本地服务：静态页面 + `/api/llm`（读取 key、调用 OpenRouter） |
| `config/llm.json` | 模型名、`max_tokens`、temperature |
| `public/js/api.js` | 前端读写数据和调用 AI 的唯一入口 |
| `src/core.mjs` / `public/core.mjs` | 核心逻辑：筛选、排序、营业判断、回答核对（不要改） |
| `public/data/demo_shops.json` | 演示店铺数据 |
| `scripts/balance.sh` | `npm run balance` 调用的脚本 |
| `demo/DEMO_SCRIPT.md` | 真人录屏 / 现场演示脚本 |
| `demo/run_paths.mjs` | 自动走 A–G 并截图 |
| `demo/record_video.mjs` | 自动录备用视频 |
| `demo/menu_sample.html` / `.jpg` | 自制仿真菜单（HTML 原稿和截图） |
| `.env` | 你的 key（不提交，不外传） |
