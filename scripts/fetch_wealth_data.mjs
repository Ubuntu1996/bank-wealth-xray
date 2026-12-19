#!/usr/bin/env node
/**
 * Fetch official disclosure data, daily net value stats, and latest quarterly + semi-annual/annual
 * reports (PDF + extracted text) for a China bank wealth management product from
 * https://xinxipilu.chinawealth.com.cn/
 *
 * Usage:
 *   node fetch_wealth_data.mjs <Z-code-or-URL> [output-dir]
 */

import { spawn, execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";

function extractRegCode(input) {
  if (!input) return null;
  const m = input.trim().match(/Z[A-Za-z0-9]{10,20}/i);
  return m ? m[0].toUpperCase() : null;
}

function findChrome() {
  if (process.env.CHROME_BIN && fs.existsSync(process.env.CHROME_BIN)) {
    return process.env.CHROME_BIN;
  }
  const home = os.homedir();
  const agentBrowserDir = path.join(home, ".agent-browser", "browsers");
  if (fs.existsSync(agentBrowserDir)) {
    for (const entry of fs.readdirSync(agentBrowserDir).sort().reverse()) {
      const candidate = path.join(agentBrowserDir, entry, "chrome");
      if (fs.existsSync(candidate)) return candidate;
    }
  }
  for (const candidate of [
    "/usr/bin/google-chrome",
    "/usr/bin/google-chrome-stable",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
  ]) {
    if (fs.existsSync(candidate)) return candidate;
  }
  throw new Error(
    "No Chrome/Chromium binary found. Set CHROME_BIN env var to your browser path."
  );
}

async function fetchDetailViaChrome(regCode) {
  const chromeBin = findChrome();
  const port = 19200 + Math.floor(Math.random() * 500);
  const url = `https://xinxipilu.chinawealth.com.cn/queryMenu/prodType/prodTypeDetail?prodRegCode=${regCode}`;

  const chrome = spawn(
    chromeBin,
    [
      "--headless=new",
      "--no-sandbox",
      "--disable-gpu",
      `--remote-debugging-port=${port}`,
      "--window-size=1440,1200",
      "about:blank",
    ],
    { stdio: "ignore" }
  );

  try {
    let wsUrl;
    for (let i = 0; i < 40; i++) {
      await new Promise((r) => setTimeout(r, 250));
      try {
        const res = await fetch(`http://127.0.0.1:${port}/json`);
        const tabs = await res.json();
        const pageTab = tabs.find((t) => t.type === "page" && t.webSocketDebuggerUrl);
        if (pageTab) {
          wsUrl = pageTab.webSocketDebuggerUrl;
          break;
        }
      } catch {
        // retry until DevTools endpoint is up
      }
    }
    if (!wsUrl) throw new Error("Failed to connect to headless Chrome DevTools.");

    const ws = new WebSocket(wsUrl);
    await new Promise((resolve, reject) => {
      ws.addEventListener("open", resolve);
      ws.addEventListener("error", reject);
    });

    let msgId = 1;
    const pending = new Map();
    let detailRequestId = null;
    let detailFinished = false;

    ws.addEventListener("message", (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && pending.has(msg.id)) {
        pending.get(msg.id)(msg);
        pending.delete(msg.id);
      }
      if (msg.method === "Network.responseReceived") {
        const u = msg.params.response.url || "";
        if (u.includes("/product/getProductDetail")) {
          detailRequestId = msg.params.requestId;
        }
      }
      if (msg.method === "Network.loadingFinished" && msg.params.requestId === detailRequestId) {
        detailFinished = true;
      }
    });

    const send = (method, params = {}) =>
      new Promise((resolve) => {
        const id = msgId++;
        pending.set(id, resolve);
        ws.send(JSON.stringify({ id, method, params }));
      });

    await send("Network.enable");
    await send("Page.enable");
    await send("Page.navigate", { url });

    for (let i = 0; i < 60; i++) {
      if (detailFinished) break;
      await new Promise((r) => setTimeout(r, 250));
    }

    if (!detailRequestId) {
      throw new Error(`Did not capture getProductDetail response for ${regCode}. Check if Z-code is valid.`);
    }

    const bodyRes = await send("Network.getResponseBody", { requestId: detailRequestId });
    ws.close();
    const raw = bodyRes.result?.body;
    if (!raw) throw new Error("Empty getProductDetail response body.");
    return JSON.parse(raw);
  } finally {
    chrome.kill();
  }
}

function computeNetValueStats(netValueLine = []) {
  const rows = netValueLine
    .filter((x) => x.netValueDate && x.shareNetVal && !Number.isNaN(Number(x.shareNetVal)))
    .map((x) => ({
      date: x.netValueDate,
      val: Number(x.shareNetVal),
      cumVal: Number(x.acumltNetVal || x.shareNetVal),
    }))
    .sort((a, b) => a.date.localeCompare(b.date));

  if (!rows.length) return { count: 0 };

  const latest = rows[rows.length - 1];
  const latestYear = latest.date.slice(0, 4);
  const yearStart = `${latestYear}-01-01`;

  let allPeak = rows[0];
  for (const r of rows) {
    if (r.val > allPeak.val) allPeak = r;
  }

  let peak = -Infinity;
  let peakDate = "";
  let maxDD = 0;
  let maxDDInfo = null;
  for (const r of rows) {
    if (r.date < yearStart) continue;
    if (r.val > peak) {
      peak = r.val;
      peakDate = r.date;
    }
    const dd = (r.val - peak) / peak;
    if (dd < maxDD) {
      maxDD = dd;
      maxDDInfo = {
        fromDate: peakDate,
        fromVal: peak,
        toDate: r.date,
        toVal: r.val,
        drawdownPct: Number((dd * 100).toFixed(3)),
      };
    }
  }

  const nearestOnOrBefore = (targetDate) => {
    let found = null;
    for (const r of rows) {
      if (r.date <= targetDate) found = r;
      else break;
    }
    return found;
  };

  const shiftDays = (dateStr, days) => {
    const d = new Date(`${dateStr}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + days);
    return d.toISOString().slice(0, 10);
  };

  const pctChange = (a, b) =>
    a && b ? Number((((b.val - a.val) / a.val) * 100).toFixed(3)) : null;

  const ytdBase = nearestOnOrBefore(`${Number(latestYear) - 1}-12-31`) || rows[0];
  const m1Base = nearestOnOrBefore(shiftDays(latest.date, -30));
  const m3Base = nearestOnOrBefore(shiftDays(latest.date, -90));
  const d14Base = nearestOnOrBefore(shiftDays(latest.date, -14));

  return {
    count: rows.length,
    firstDate: rows[0].date,
    latestDate: latest.date,
    latestNetVal: latest.val,
    allTimePeak: { date: allPeak.date, val: allPeak.val },
    ytdMaxDrawdown: maxDDInfo,
    changes: {
      ytd: { from: ytdBase?.date, to: latest.date, pct: pctChange(ytdBase, latest) },
      last3m: { from: m3Base?.date, to: latest.date, pct: pctChange(m3Base, latest) },
      last1m: { from: m1Base?.date, to: latest.date, pct: pctChange(m1Base, latest) },
      last14d: { from: d14Base?.date, to: latest.date, pct: pctChange(d14Base, latest) },
    },
    recent30Days: rows.slice(-25),
  };
}

async function downloadReport(announcement, label, outDir) {
  if (!announcement?.detailUrl) return null;
  const metaRes = await fetch(announcement.detailUrl);
  if (!metaRes.ok) return { label, title: announcement.tittle, error: `HTTP ${metaRes.status}` };
  const meta = await metaRes.json();
  const pdfItem = (meta.fileList || []).find((f) =>
    (f.fileUrl || "").toLowerCase().endsWith(".pdf")
  ) || (meta.fileList || [])[0];
  if (!pdfItem?.fileUrl) {
    return { label, title: announcement.tittle, metaSaved: true, error: "No PDF fileUrl in report JSON" };
  }

  const pdfPath = path.join(outDir, `${label}.pdf`);
  const txtPath = path.join(outDir, `${label}.txt`);
  const pdfRes = await fetch(pdfItem.fileUrl);
  if (!pdfRes.ok) return { label, title: announcement.tittle, error: `PDF HTTP ${pdfRes.status}` };
  const buf = Buffer.from(await pdfRes.arrayBuffer());
  fs.writeFileSync(pdfPath, buf);

  let textExtracted = false;
  try {
    execFileSync("pdftotext", ["-layout", pdfPath, txtPath], { stdio: "ignore" });
    textExtracted = fs.existsSync(txtPath);
  } catch {
    textExtracted = false;
  }

  return {
    label,
    title: announcement.tittle,
    publishDate: announcement.publishDate,
    pdfUrl: pdfItem.fileUrl,
    pdfPath,
    txtPath: textExtracted ? txtPath : null,
  };
}

function selectTargetReports(announcements = []) {
  const periodic = announcements.filter(
    (a) => a.reportName === "定期报告" || /报告/.test(a.tittle || "")
  );
  const latestQuarterly = periodic.find((a) => /第[一二三四]季度报告|季报/.test(a.tittle || ""));
  const latestSemiOrAnnual = periodic.find((a) => /半年度报告|年度报告/.test(a.tittle || ""));
  const selected = [];
  if (latestQuarterly) selected.push({ label: "latest_quarterly", item: latestQuarterly });
  if (latestSemiOrAnnual && latestSemiOrAnnual.docId !== latestQuarterly?.docId) {
    selected.push({ label: "latest_semi_or_annual", item: latestSemiOrAnnual });
  }
  if (!selected.length && periodic.length) {
    selected.push({ label: "latest_report", item: periodic[0] });
  }
  return selected;
}

async function main() {
  const input = process.argv[2];
  const regCode = extractRegCode(input);
  if (!regCode) {
    console.error("Usage: node fetch_wealth_data.mjs <Z-code-or-URL> [output-dir]");
    process.exit(1);
  }

  const outDir = process.argv[3] || path.join(os.tmpdir(), `wealth_xray_${regCode}`);
  fs.mkdirSync(outDir, { recursive: true });

  const detail = await fetchDetailViaChrome(regCode);
  fs.writeFileSync(path.join(outDir, "detail.json"), JSON.stringify(detail, null, 2));

  const data = detail.data || {};
  const basic = data.prodBasicInfoVo || {};
  const perfList = data.prodTypeHistoryPerfVo?.historyPerformanceList || [];
  const announcements = data.productAnnouncementVos?.list || [];
  const nvStats = computeNetValueStats(data.productTypeNetValueVo?.netValueLine || []);

  const targets = selectTargetReports(announcements);
  const downloaded = [];
  for (const t of targets) {
    downloaded.push(await downloadReport(t.item, t.label, outDir));
  }

  const summary = {
    regCode,
    outDir,
    basic: {
      prodName: basic.prodName,
      prodCode: basic.prodCode,
      subShareCodes: basic.subShareCodeStr,
      orgName: basic.orgName || announcements[0]?.orgName,
      riskLevel: basic.prodRiskLevelName || basic.prodRiskLevel,
      investNature: basic.prodInvestNatureName || basic.prodInvestNature,
      operationMode: basic.prodOperateModeName || basic.prodOperateMode,
      collectMethod: basic.prodCollectMethName || basic.prodCollectMeth,
      currency: basic.collCcyName || basic.collCcy,
      startDate: basic.prodSdate,
      endDate: basic.prodEdate,
      benchmarks: (basic.prodPerfCmprBaseList || []).map((b) => ({
        subShareCode: b.subShareCode,
        baseIndex: b.baseIndex || b.perfCmprBaseFloor || b.perfCmprBaseCap,
      })),
    },
    historyPerformance: perfList.map((p) => ({
      subShareCode: p.subShareCode,
      period: p.year ? `${p.sectionType}(${p.year})` : p.sectionType,
      startDate: p.startDate,
      endDate: p.endDate,
      annualizedYieldPct: p.yieldYear,
      intervalReturnPct: p.rangeSection,
      confirmDate: p.confirmDate,
    })),
    netValueStats: nvStats,
    periodicReportsList: announcements
      .filter((a) => a.reportName === "定期报告")
      .slice(0, 8)
      .map((a) => ({
        title: a.tittle,
        publishDate: a.publishDate,
        detailUrl: a.detailUrl,
      })),
    downloadedReports: downloaded,
  };

  const summaryPath = path.join(outDir, "summary.json");
  fs.writeFileSync(summaryPath, JSON.stringify(summary, null, 2));
  console.log(JSON.stringify(summary, null, 2));
}

main().catch((err) => {
  console.error("ERROR:", err.message || err);
  process.exit(1);
});
