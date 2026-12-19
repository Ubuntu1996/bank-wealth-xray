# bank-wealth-xray（银行理财穿透体检 Skill）

一个遵循 [Agent Skills 规范](https://agentskills.io/specification)（兼容 [Pi](https://github.com/badlogic/pi-mono) 等编码代理）的技能包，用于对**中国银行理财产品**执行标准化 **5 步穿透体检**。

## 核心功能

只需提供银行理财的 **`Z` 开头登记编码**（在银行 App 产品说明书中查看）、**中国理财网信息披露平台链接**（`xinxipilu.chinawealth.com.cn`），或本地定期报告 PDF，本技能即可自动完成：

1. **官方数据一键抓取**：通过内置 `scripts/fetch_wealth_data.mjs` 拉取中国理财网官方详情、完整日度净值曲线，自动下载并转换**最新季报 + 最近半年报/年报 PDF** 为纯文本。
2. **硬指标体检**：核查规模单季/半年赎回缩水幅度、穿透后杠杆率、组合久期、区间收益与年内最大回撤。
3. **非标专项排雷**：检索法定《非标准化债权类资产情况》表，精准区分“通道型标债信托”与“真实非标信用风险”。
4. **三表联查拆底牌**：对照穿透前后资产配置（计算**套娃率**与**高流动性安全垫**）、穿透后前十大持仓，以及**半年报/季报关联方承销证券明细**，识别城投债、PPN、银行二永债及区域成色。
5. **日度净值验真**：结合近 1 个月债市走势，输出精炼的**一页纸理财体检卡**。

## 运行环境要求

- **Node.js 22+**（仅使用内置 `fetch` 和 `WebSocket`，零 npm 依赖）
- **Chrome / Chromium**（支持通过 `CHROME_BIN` 环境变量指定，或自动探测 `~/.agent-browser/browsers/` 及系统默认安装路径）
- **`pdftotext`**（`poppler-utils`），用于将官方 PDF 报告转为纯文本

## 使用方法

### 1. 作为 Pi / Agent Skill 使用

将本仓库放到 `~/.pi/agent/skills/bank-wealth-xray`（或 `~/.agents/skills/bank-wealth-xray`），在会话中执行 `/reload` 后即可调用：

```text
/skill:bank-wealth-xray Z7002024002770
```

或直接发送 Z 编码 / 中国理财网详情页链接并要求穿透分析。

### 2. 单独运行数据抓取脚本

```bash
node scripts/fetch_wealth_data.mjs Z7002024002770 ./out
```

会在输出目录生成 `detail.json`、`summary.json`，以及自动下载转换好的 `latest_quarterly.{pdf,txt}` 和 `latest_semi_or_annual.{pdf,txt}`。

## 免责声明

本工具仅基于公开披露信息进行数据解析与结构梳理，用于学习研究与风险排查参考，不构成任何投资建议。
