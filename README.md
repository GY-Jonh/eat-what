# 今天吃什么

一个纯前端的「转盘选餐」小工具：配好自己爱吃的东西，点一下转盘，箭头指到哪就吃哪。

- 分组管理：早餐 / 午餐 / 晚餐 / 夜宵，也可以自己新建分组（最多 20 个）
- 分组切换：≤4 组时直接平铺 chips（换行、不横滑）；>4 组时收成一行「当前分组 + 下拉浮层」
- 配置区内置分组切换：抽屉/页内配置区顶部列出全部分组，不用关配置就能换组去改
- 批量录入：输入框里直接写「肠粉，鸡蛋，牛奶」（中英文逗号、顿号、分号都行），一次生成多个选项
- 手机端配置收在右侧抽屉，桌面端仍为页内配置区
- 配置持久化：分组、每组的食物、当前分组、音效开关都存在浏览器 localStorage
- 数据迁移：配置面板底部「复制本机数据」把整份配置复制成一段迁移码（`EATWHAT1:` 前缀 + JSON），
  另一台设备粘贴后「导入并覆盖」即可带走全部分组；导入前会报出两边的分组/食物数量让你确认
- 转盘：SVG 扇区 + rAF 驱动的合成层旋转，先抽索引再反算角度，结果与指针永远一致
- 反馈：Web Audio 合成 tick 音（无音频文件）+ `navigator.vibrate`（不支持的平台静默降级）
- 零后端、零运行时依赖（除 React），产物可直接丢任意静态托管

## 本地运行

```bash
npm install
npm run dev          # http://localhost:5173
```

> 构建产物**不能**直接双击 `dist/index.html` 打开：Vite 生成的是 `<script type="module">`，
> `file://` 下会被 CORS 拦截导致白屏。本地请用 `npm run dev`，验证产物用 `npm run build && npm run preview`。

如果你的电脑和手机在同一局域网，`npm run dev` 已经把服务开在 `Network` 地址上，
用手机浏览器可以访问（但微信内置浏览器打不开局域网 http 地址，见下文）。

## 检查与构建

```bash
npm run typecheck    # tsc --noEmit
npm run test         # vitest：轮盘几何 / 状态机 / 脏数据兜底
npm run build        # 产物在 dist/，资源使用相对路径（base: './'）
npm run preview      # 本地预览构建产物
```

轮盘结果正确性由 `src/domain/wheel.test.ts` 保证：对 2~30 个扇区、每个索引、多个起始角，
断言「抽中的索引 = 转完后指针压着的扇区」；同时断言标签字号在 2~30 项间都不超出扇区宽度。

批量录入的切分与去重策略由 `src/domain/parse.test.ts` 与 `src/domain/batch.test.ts` 覆盖。

## 部署

`dist/` 是纯静态文件，`base: './'` 保证它放在任意路径下都能跑：

- GitHub Pages：把 `dist/` 推到 `gh-pages` 分支即可，不需要 404 回退（单页无路由）
- Vercel / Netlify：Framework 选 Vite，Build 命令 `npm run build`，输出目录 `dist`
- 自有服务器 / nginx：把 `dist/` 内容放到任意目录

### PocketBay 一键发布

```bash
npm run deploy                  # 构建 dist 并上传
npm run deploy -- --skip-build  # 跳过构建，直接发布现有 dist
npm run deploy -- --name eat-what --no-open   # 指定项目名 / 配对时只打链接
npm run deploy -- --pair        # 强制走浏览器配对（忽略 API token）
```

脚本 [scripts/deploy.mjs](scripts/deploy.mjs) 只用 Node 标准库（Node ≥20），支持两条通道：

- **API token 直传（免浏览器）**：读 `~/.pocketbay/credentials.json` 里的 `_api_token`（或用环境变量
  `POCKETBAY_API_TOKEN`），直接调 `POST /api/projects/{id}/deploy` 上传 zip，再轮询 `/deploy/status` 直到 `running`
- **回退配对**：读不到 token 时创建配对会话，打印链接等你确认后上传（与旧流程一致）

首次配置只需一次（在 PocketBay 控制台头像菜单 → API tokens 生成 token，只显示一次）：

```bash
mkdir -p ~/.pocketbay && chmod 700 ~/.pocketbay
cat > ~/.pocketbay/credentials.json <<'JSON'
{
  "https://pocketbay.com": {
    "_api_token": { "token": "pb_你的token", "label": "eat-what deploy" }
  }
}
JSON
chmod 600 ~/.pocketbay/credentials.json
```

之后 `npm run deploy` 全程无需打开浏览器。凭证文件与官方 CLI/MCP 共用同一个路径，
`_device`（配对凭证）与同级缓存键都会保留，脚本只读不写。

- 上传的是 `dist/` 产物本身（相对路径就是站点根路径），不含源码、`node_modules`、`.DS_Store`
- 配对通道下小包直接完整上传；包体较大且改动较少时自动改走文件级增量，并把删掉的文件一并以 `deleted_paths` 上报
- 失败时脚本会打印失败阶段、`error_category`、`repair_hint` 和日志尾部；单个压缩包超过 64 MB 会直接报错（脚本未实现分片上传）

**微信里打开必须是有 HTTPS 的公网地址**：微信不能打开 `file://`，也访问不了局域网 IP。
同一个域名下 localStorage 才会复用，所以部署地址尽量固定。

## 数据说明（重要）

配置只保存在当前浏览器的 localStorage，不会上传、不会自动同步。换设备请用配置面板底部的「数据迁移」：
复制本机数据 → 在另一端粘贴 → 导入并覆盖（确认框会报出两边规模）。

- 微信/浏览器「清理缓存」、卸载重装、iOS Safari 连续 7 天未访问该站点（ITP）都会导致配置丢失
- 隐私模式下写入会失败，页面会提示「当前浏览器无法保存」，本次会话仍可正常使用
- 读到损坏的数据会回落默认配置，并把原始串留在 `eat-what:state:v1.corrupt` 里便于排查

## 目录结构

```bash
src/
  domain/      types/defaults/state（状态机）/wheel（几何与随机）/spin（动画引擎）
               parse（分隔符切分）/batch（批量新增规划）
  storage/     localStorage 读写、脏数据规范化（sanitize）、迁移码序列化/解析（transfer）
  hooks/       useAppState（状态+落盘）/ useWheelSpin（动画调度）/ useIsMobile（断点）
  fx/          Web Audio 音效与震动
  components/  Wheel / GroupTabs / GroupSwitcher / ConfigPanel / ConfigDrawer / InlineEdit
  App.tsx      装配与交互时序
scripts/
  deploy.mjs   PocketBay 一键发布（打包 dist + 配对 + 上传 + 轮询状态）
```

## 已知边界

- 每个分组最多 30 项（再多扇区文字就读不清了），最多 20 个分组；批量粘贴超出上限的部分会被丢弃并提示
- 单个食物名最长 20 字；批量录入时超长的会跳过（不自动截断）而不是加进去
- 转盘上只显示 5～6 个字（十几项时字号会自动缩小），全名在结果区和配置列表里
- iOS（含微信 iOS）不支持 `navigator.vibrate`，只有音效和结果动画
- 空分组时按钮禁用；只有 1 项时转盘是整圆，结果必然是它
