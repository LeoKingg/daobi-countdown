# 抖音小站创作与发布手册摘要

> 来源：飞书文档《【抖音小站】创作手册》（2026 年 12 月版）

## 关键入口
- **抖音小站门户（PC）**：https://creator.douyin.com/doubridge
- **SDK / CLI / Skill 文档**：https://creator.douyin.com/doubridge/sdk?tab=cli
- **CLI 安装引导**：https://creator.douyin.com/doubridge/interact_bridge_cli/install.md
- **创作者中心 · 内容管理**：https://creator.douyin.com/creator-micro/content/manage
- **体验资格申请问卷**：https://wj.toutiao.com/q/v2/7714997696545046591/tq44Q4V1/414b/#/
- **首期扶持申报问卷**：https://wj.toutiao.com/q/v2/7718242494895423514/E4D2M689/1d90/#/

## 首期百万流量扶持（2026-12-15 ~ 12-30）
- 参与要求：通过抖音小站发布互动作品，并带话题 **`#抖音小站`**。
- **首次投稿扶持**：必得 ¥100 ~ ¥5,000 DOU+（按粉丝数或历史体验人数评定）。
- **优质作品追加扶持（可多作品叠加）**：
  - 点赞 `30` → DOU+ `100`
  - 点赞 `200` → DOU+ `500`
  - 点赞 `1,000` → DOU+ `2,000`
  - 点赞 `5,000` → DOU+ `5,000`

## 发布形态与引擎支持
- 已开放：竖屏（12.15）、横屏（12.21）、PC 端投稿（12.23）。
- 推荐技术栈：**DOM/H5、Canvas、Three.js**（Godot / Cocos / Laya 适配开发中）。

## 内容过审与爆款四维标准
1. **话题度和传播性**：结合热点热梗做轻量化二创。
2. **故事性**：有明确设定和反转，让玩家想再开一局。
3. **画风鲜明**：风格统一，不要默认后台表单脸。
4. **视觉清晰**：主体与背景层次分明，移动端关键按钮易点不遮挡。

## 本仓库标准发版流程
1. 运行 `npm run check`（类型检查 + TDD 单测 + 脱敏扫描 + 平衡评测 + 构建）。
2. 浏览器 `390×844` 竖屏实机验收，确认 0 Console 报错。
3. 对外审核链接：推送 `apps/<作品>/dist` 到 `gh-pages`（保持 `daobi-countdown` 主链接不断链）。
4. 账号授权完成后：使用 `douyin-interact-bridge-cli` 按官方 Skill 校验、打包并带 `#抖音小站` 投稿。
