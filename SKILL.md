---
name: bank-wealth-xray
description: Penetrate and diagnose China bank wealth management products (银行理财穿透体检) from a Z-prefixed registration code, chinawealth.com.cn disclosure URL, or periodic report PDFs. Use when the user asks to analyze, penetrate, check underlying assets, screen non-standard debt (非标), estimate LGFV/chengtou bond (城投债) exposure, evaluate nesting/leverage, or review net-value drawdowns of a bank wealth management product.
---

# Bank Wealth X-Ray (银行理财穿透体检)

Run a standardized 5-step penetration check on any China bank wealth management product (银行理财) and produce a concise, evidence-grounded **one-page diagnostic card** (一页纸理财体检卡).

## Step 1: Collect Official Data

1. **If given a `Z`-prefixed registration code or a `chinawealth.com.cn` URL**:
   Run the bundled fetcher script (relative to this skill directory):
   ```bash
   node scripts/fetch_wealth_data.mjs "<Z-code-or-URL>"
   ```
   This script automatically captures the official `getProductDetail` payload, computes daily net-value drawdowns and recent period returns, downloads the **latest quarterly report** and **latest semi-annual/annual report** PDFs, and converts them to `.txt` via `pdftotext -layout`.

2. **If the user only gives a product name (no Z-code)**:
   Ask the user for the `Z`-prefixed registration code from the product manual in their banking app (or the `xinxipilu.chinawealth.com.cn` URL).

3. **If the user provides local PDF report(s) directly**:
   Convert them with `pdftotext -layout <file.pdf> <file.txt>` and inspect them with the `read` tool.

## Step 2: Inspect Hard Indicators

Read `summary.json` and the opening sections (product basics / performance) of both the latest quarterly report and the previous semi-annual/annual report:
- **AUM & redemption trend**: Compare latest net asset value (资产净值) vs. the previous period. Flag a single-quarter AUM drop > 20–30% as notable redemption pressure.
- **Post-penetration leverage & duration**: Check `穿透后杠杆率` (regulatory cap for open-end public wealth products is 140%; conservative R2 products typically sit at 100–120%) and stated duration (`久期`) in the manager's strategy commentary.
- **Yield vs. risk**: Record YTD return / annualized yield, 3-month return, and YTD max drawdown (`netValueStats.ytdMaxDrawdown`). Compare against money market funds / CDs.

## Step 3: Screen Non-Standard Debt (非标排雷)

Do **not** rely on fixed chapter numbers (different wealth management subsidiaries and report versions use different numbering). Search the extracted `.txt` reports by keyword:
- Search **`非标准化债权`** (the mandatory non-standard debt disclosure table).
  - If `"无"` → **Zero non-standard debt (0%)**. Clarify clearly that any trust plans (`信托计划`) shown in pre-penetration top holdings are **channel trusts investing in standardized bonds**, not non-standard trust loans.
  - If items exist → List the **borrowers (融资人), remaining maturity, structure, and risk status**, flagging distressed property developers or weak-region LGFVs (尾部城投).

## Step 4: Three-Table Cross-Check (资产持仓与关联交易)

Locate these three mandatory tables by semantic heading / keywords across **both the latest quarterly report AND the latest semi-annual/annual report**:

1. **Asset allocation table (`穿透前` vs. `穿透后`)**:
   - **Nesting / layering ratio (`套娃率`)**: Sum pre-penetration `资产管理产品` / `委托投资` + `公募基金`.
   - **Safety cushion (`高流动性安全垫`)**: Sum post-penetration `现金及银行存款` + `同业存单` + `拆放同业及债券买入返售`.
   - Record post-penetration `债券`, `公募基金`, `境外资产`, `权益/转债`, and `衍生品` proportions.
2. **Top-10 holdings (`前十项资产`, prefer `穿透后`)**:
   - Identify direct bonds (treasuries/policy bank bonds vs. corporate/LGFV bonds).
   - Identify public bond funds (`公募基金`) by style (e.g., short-term bond, high-grade corporate bond ETF, credit bond) and note whether secondary penetration is warranted if large.
3. **Related-party holdings & underwriting tables (search `关联方`, `承销`, `资产管理产品`)**:
   - **Critical**: Semi-annual / annual reports often disclose **period-end holdings** of securities underwritten by parent-bank/broker affiliates (whereas quarterly reports may only list newly purchased securities during the quarter). Always check **both**.
   - Count and categorize visible **LGFV/chengtou bonds (城投债)**, **PPN** (private placement notes — lower secondary liquidity), **bank tier-2 / perpetual bonds (二永债)**, and **regional quality** (strong provinces like Jiangsu/Zhejiang/Shanghai/Guangdong/Fujian vs. weak/high-risk provinces).
   - Note heavy reliance on same-group affiliate channels (parent bank's trust/futures/asset-management arms → multi-layer fee drag).

## Step 5: Verify with Recent Daily Net Values

Quarterly reports lag by 1–3 months. Cross-check `netValueStats.recent30Days` and `changes`:
- Classify recent behavior during bond-market stress/divergence:
  - **明显反弹型** (clear rebound): likely heavy in rate bonds / thick cash cushion.
  - **微涨慢修型** (slight rise / sluggish recovery): cash & treasuries cushion downside, while credit bonds / tier-2 & perp bonds / leverage drag recovery.
  - **持续阴跌型** (persistent decline): heavy credit/LGFV exposure, longer duration, or ongoing redemption pressure.

## Standard Output Format (一页纸理财体检卡)

Keep the report concise, direct, and scannable in Chinese (unless the user writes in English):

1. **一句话总评**：Risk verdict + cost-effectiveness + practical stance (explicitly note it is not investment advice).
2. **核心排雷体检表（6 项指标）**：
   - 规模与赎回变动
   - 穿透后杠杆率与久期
   - 非标排查结果
   - 套娃/嵌套率与关联通道
   - 穿透后底层结构
   - 信用与城投画像（实锤样本 + 区域成色 + 是否有 PPN/二永债）
3. **净值压力测试验真**：今年以来 & 近 3 月收益、年内最大回撤（起止日期与幅度）、近 1 月走势归类。
4. **2～3 条核心避坑 / 槽点提示**。

## Strict Analytical Guardrails

- **Never fabricate an exact total LGFV (城投债) percentage**: Official bank wealth reports do not disclose full bond-by-bond holdings. Always distinguish **confirmed lower bound** (from top-10 + related-party underwriting tables) vs. **unobservable portion** (other underwriters + bonds inside public funds), and state regional quality instead of inventing a precise total.
- **Distinguish channel trusts from non-standard trusts**: Only call something a non-standard risk when corroborated by the `非标准化债权` disclosure table.
- **Never hardcode report section numbers** as universal across issuers.
- **Always add a brief disclaimer** that the analysis is based solely on public disclosures and does not constitute investment advice.
