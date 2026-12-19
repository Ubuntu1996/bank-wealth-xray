# bank-wealth-xray

An Agent Skill (compatible with [Pi](https://github.com/badlogic/pi-mono) and the [Agent Skills specification](https://agentskills.io/specification)) for penetrating and diagnosing China bank wealth management products (银行理财穿透体检).

## What It Does

Given a `Z`-prefixed registration code (from a banking app's product manual), a `xinxipilu.chinawealth.com.cn` disclosure URL, or periodic report PDFs, the skill:

1. Fetches official disclosure data, full daily net-value history, and the latest **quarterly** + **semi-annual/annual** reports (PDF + extracted text) via `scripts/fetch_wealth_data.mjs`.
2. Checks hard risk indicators (AUM redemption drop, post-penetration leverage, duration, YTD yield & max drawdown).
3. Screens the mandatory non-standard debt (`非标准化债权`) table to separate channel trusts from true non-standard credit risk.
4. Cross-checks pre/post-penetration asset allocation, top-10 holdings, and **related-party underwriting holdings** (especially semi-annual/annual period-end tables) to evaluate nesting (`套娃率`), LGFV/chengtou (`城投债`) and PPN exposure, and regional quality.
5. Verifies holdings against recent daily net-value behavior during bond-market divergence and outputs a concise **one-page diagnostic card** (一页纸理财体检卡).

## Requirements

- Node.js 22+ (uses built-in `fetch` and `WebSocket`, zero npm dependencies)
- Chrome / Chromium binary (`CHROME_BIN`, `~/.agent-browser/browsers/chrome-*/chrome`, or system Chrome/Chromium)
- `pdftotext` (`poppler-utils`) for PDF text extraction

## Usage

### As a Pi / Agent Skill

Place this repository under `~/.pi/agent/skills/bank-wealth-xray` (or `~/.agents/skills/bank-wealth-xray`), then invoke:

```text
/skill:bank-wealth-xray Z7002024002770
```

Or simply paste a `Z`-code / `xinxipilu.chinawealth.com.cn` link and ask to analyze or penetrate the product.

### Standalone Data Fetcher

```bash
node scripts/fetch_wealth_data.mjs Z7002024002770 ./out
```

Outputs `detail.json`, `summary.json`, and downloaded `latest_quarterly.{pdf,txt}` + `latest_semi_or_annual.{pdf,txt}`.

## Disclaimer

This tool parses publicly disclosed information for research and educational purposes only and does not constitute investment advice.
