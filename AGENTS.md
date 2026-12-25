# AGENTS.md — 抖音小站多作品 AI 工场宪章

本仓库是面向 **抖音小站**（及多端 H5：B站 Toy / 小红书小工具 / GitHub Pages）的 **AI 工程化互动作品矩阵**。所有 AI Agent（Antigravity / Claude Code / Codex / TRAE / 豆包等）在创建或修改作品前必须遵守以下铁律：

## 1. 工程与成本铁律
- **零运行时 API 成本**：核心玩法必须 100% 前端确定性/本地运行，禁止强依赖外部付费 LLM API。
- **零外部字体/CDN 依赖**：使用系统级中文字体栈（防中文方框 `□□□`），所有构建产物必须支持相对路径 `base: './'` 离线/ZIP 打包。
- **优先复用共享内核**：新作品应直接从 `packages/shared-*` 引入随机数、音频/BGM、二维码/海报、变现适配和平台壳能力，严禁重复造轮子。
- **善用优秀开源项目，拒绝重复造轮子**：凡是能在成熟、优秀的开源项目里直接复用或借鉴（引擎、物理/动画、剧情脚本、音效合成、UI/交互范式等），优先借鉴或引入，绝不从零自己硬造轮子。

## 2. 过审与 C 端纯净铁律
- **严禁向普通玩家露出内部/开发/招商词**：`npm run lint:copy` 会自动拦截 `0 API`、`B端`、`换皮演示`、`激励点位`、`演示免广告`、`测试版` 等词。
- 品牌定制/赞助能力必须通过 `packages/shared-monetization` 封装，默认关闭，仅通过隐藏手势或 `?brand=1` 打开。
- **高点赞率与晒图钩子必备**：每个作品必须包含明确的前 3 秒钩子、爽感反馈（音效 + BGM + 震动/飘字），以及适合抖音评论区截图的战报海报与挑战口令。

## 3. 数值与开发纪律
- 新功能与漏洞修复优先采用 **TDD 垂直切片**（先确认公开 Seam，Red → Green）。
- 核心数值机制必须通过 **1,000 局蒙特卡洛机器人评测**（`npm run eval:balance`），确保不存在“无脑选钱秒通关”等明显平衡漏洞。
- 多端适配：至少同时验证 **390×844 手机竖屏**（避让安全区）与桌面端；触屏端自动隐藏 `A/D/空格` 等键盘提示。

## 4. 常用门禁命令（Push main 时由 GitHub Actions 强制执行）
```bash
npm run typecheck        # 全工作区 TypeScript 严格类型检查
npm test                 # Seam TDD + 内容防幻觉校验 + 1,000 局蒙特卡洛平衡评测
npm run lint:copy        # C 端违禁/开发词自动扫描
npm run validate:content # AI 内容字数/立绘白名单/数值边界校验
npm run eval:balance     # 1,000 局蒙特卡洛数值平衡评测
npm run build:pages      # 构建全量作品并汇总至 pages-dist/
npm run check            # 一键跑完上述全部发版前门禁
```

## 5. 目录导航
- `docs/DOUYIN_PLAYBOOK.md`：抖音小站官方手册要点、扶持政策与投稿流程
- `docs/GLOSSARY.md`：领域词汇表
- `apps/<作品>/DESIGN.md`：视觉契约（修改 UI 前必读，防止退化成默认后台风）
- `.github/workflows/ci-deploy.yml`：Push 到 `main` 自动跑全量门禁并部署 GitHub Pages
- `packages/`：跨作品共享内核（`shared-rng`、`shared-audio`、`shared-poster`、`shared-monetization`、`shared-platform`）
- `apps/daobi-countdown/`：作品 01《倒闭倒计时》（v3.0 极简爆梗 + 同色海克斯 + 动态 BGM）
- `apps/_template-h5/`：新作品 10 秒开坑模板（自带 `DESIGN.md`）
- `scripts/`：脱敏词扫描、多作品打包脚本
