/* Equity Research Desk: analysis engine (no DOM).
 *
 * Pipeline: PDF text -> statement pages -> line items with page sources -> standard metrics
 * -> multi-year panel (own report first, restatements flagged) -> validation -> decisions
 * (rules.js POLICY) -> derived figures, ratios, quality scorecard, valuation.
 *
 * Browser: window.ER (needs rules.js loaded first). Node: require("./engine.js").
 */
(function (root) {
  "use strict";
  const RULES = root.ER_RULES || (typeof require !== "undefined" ? require("./rules.js") : null);

  // ------------------------------------------------------------------ numbers and units
  const SCALE = { unit: 1, thousand: 1e3, lakh: 1e5, million: 1e6, crore: 1e7, billion: 1e9 };
  const UNIT_PATTERNS = [
    [/\bin\s+crores?\b|\b(?:rs\.?|₹|inr)\s*(?:in\s+)?crores?\b|\bcr\b\.?/, "crore"],
    [/\bin\s+lakhs?\b|\blakhs?\b|\blacs?\b/, "lakh"],
    [/\bin\s+millions?\b|\b(?:rs\.?|₹|inr)\s*mn\b|\bmillions?\b/, "million"],
    [/\bin\s+billions?\b|\bbillions?\b/, "billion"],
    [/\bin\s+thousands?\b|\b'000\b|\b000s\b/, "thousand"],
  ];
  const UNSCALED = new Set(["eps_basic_diluted"]);

  function detectUnit(text) {
    const t = text.toLowerCase();
    const found = new Set();
    for (const [re, u] of UNIT_PATTERNS) if (re.test(t)) found.add(u);
    return found.size === 1 ? [...found][0] : null; // none or conflicting -> review, never a guess
  }

  function convert(v, from, to) {
    if (!(from in SCALE) || !(to in SCALE)) throw new Error(`Unknown unit ${from} -> ${to}`);
    return (v * SCALE[from]) / SCALE[to];
  }

  function parseNumber(raw) {
    let s = String(raw).trim().replace(/,/g, "").replace("₹", "").replace(/ /g, "");
    if (["", "-", "—", "–", "nil", "Nil", "NIL"].includes(s)) return null;
    const neg = s.startsWith("(") && s.endsWith(")");
    s = s.replace(/^[()]+|[()]+$/g, "");
    if (!/^[-+]?(\d+\.?\d*|\.\d+)$/.test(s)) return null;
    const v = parseFloat(s);
    return neg ? -v : v;
  }

  // ------------------------------------------------------------------ dates and periods
  const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august",
    "september", "october", "november", "december"];
  const MON = "(" + MONTHS.join("|") + ")";
  const DATE_RES = [
    () => new RegExp(`(\\d{1,2})(?:st|nd|rd|th)?\\s+${MON},?\\s+(\\d{4})`, "gi"), // 31 March 2024
    () => new RegExp(`${MON}\\s+(\\d{1,2}),?\\s+(\\d{4})`, "gi"), // March 31, 2024
  ];

  function iso(y, m, d) {
    return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  }

  function validDate(y, m, d) {
    const dt = new Date(Date.UTC(y, m - 1, d));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
  }

  function detectPeriods(text) {
    const found = [];
    for (const make of DATE_RES) {
      const re = make();
      let m;
      while ((m = re.exec(text))) {
        let d, mo, y;
        if (/^\d/.test(m[1])) { d = +m[1]; mo = MONTHS.indexOf(m[2].toLowerCase()) + 1; y = +m[3]; }
        else { mo = MONTHS.indexOf(m[1].toLowerCase()) + 1; d = +m[2]; y = +m[3]; }
        if (validDate(y, mo, d)) found.push([m.index, iso(y, mo, d)]);
      }
    }
    found.sort((a, b) => a[0] - b[0] || (a[1] < b[1] ? -1 : 1));
    const out = [];
    for (const [, d] of found) if (!out.includes(d)) out.push(d);
    return out;
  }

  function fiscalYear(isoDate) {
    const y = +isoDate.slice(0, 4), m = +isoDate.slice(5, 7);
    return `FY${m <= 3 ? y : y + 1}`; // Indian FY: year ending 31 Mar 2024 -> FY2024
  }

  // ------------------------------------------------------------------ PDF text -> lines
  /** pdf.js text items -> visual lines, top to bottom, with position (PDF units). */
  function itemsToLines(items) {
    const pts = [];
    for (const it of items) {
      const s = it.str;
      if (!s || !s.trim()) continue;
      const t = it.transform;
      if (Math.abs(t[1]) > 0.01 || Math.abs(t[2]) > 0.01) continue; // rotated text
      const fs = Math.abs(t[3]) || Math.abs(t[0]) || it.height || 10;
      pts.push({ s, x: t[4], y: t[5], w: it.width || 0, fs });
    }
    pts.sort((a, b) => b.y - a.y || a.x - b.x);
    const lines = [];
    for (const p of pts) {
      const L = lines[lines.length - 1];
      if (L && Math.abs(L.y - p.y) <= Math.max(1.5, 0.35 * Math.min(L.fs, p.fs))) L.items.push(p);
      else lines.push({ y: p.y, fs: p.fs, items: [p] });
    }
    const out = [];
    for (const L of lines) {
      L.items.sort((a, b) => a.x - b.x);
      let text = "", end = null;
      for (const p of L.items) {
        if (end !== null && p.x - end > 0.12 * p.fs) text += " ";
        text += p.s;
        end = p.x + p.w;
      }
      text = text.replace(/\s+/g, " ").trim();
      if (text) out.push({ text, y: L.y, x0: L.items[0].x, x1: end, h: L.fs });
    }
    return out;
  }

  /**
   * Read a PDF with pdf.js and keep only primary-statement pages (with line positions).
   * onProgress({done, total, found, last}) is called as pages are read.
   */
  async function readPdf(pdfjsLib, data, opts = {}) {
    const { onProgress, signal, docOptions = {} } = opts;
    const doc = await pdfjsLib.getDocument({ data, isEvalSupported: false, ...docOptions }).promise;
    const pages = [];
    let chars = 0;
    const total = doc.numPages;
    for (let i = 1; i <= total; i++) {
      if (signal && signal.aborted) throw new Error("cancelled");
      const page = await doc.getPage(i);
      const tc = await page.getTextContent();
      const lines = itemsToLines(tc.items);
      const texts = lines.map((l) => l.text);
      for (const t of texts) chars += t.length;
      const stmt = classifyPage(texts);
      let found = null;
      if (stmt) {
        const vp = page.getViewport({ scale: 1 });
        pages.push({ n: i, lines, texts, stmt, w: vp.width, h: vp.height, vx: vp.viewBox[0], vy: vp.viewBox[1] });
        found = { page: i, stmt, title: texts.slice(0, 2).join(" · ") };
      }
      if (page.cleanup) page.cleanup();
      if (onProgress && (i % 4 === 0 || i === total || found)) onProgress({ done: i, total, found: pages.length, last: found });
    }
    return { doc, numPages: total, pages, scanned: chars === 0 };
  }

  // ------------------------------------------------------------------ page understanding
  const TITLES = [
    [/statement of profit (?:and|&) loss/i, "income_statement"],
    [/balance sheet as at/i, "balance_sheet"],
    [/statement of cash flows?|cash flow statement/i, "cash_flow"],
  ];
  const NOT_STATEMENT = /notes? (?:forming part|to the)|auditor|report on the audit|annexure/i;
  const ENTITY = /\b([A-Z][A-Z&.\- ]{2,}?\s+(?:PRIVATE\s+)?LIMITED)\b/;
  const SECTION = /^(equity and liabilities|non-current assets|current assets|equity|non-current liabilities|current liabilities|assets)$/i;
  const VAL = "\\(?-?\\d{1,3}(?:,\\d{2,3})*(?:\\.\\d+)?\\)?|\\(?-?\\d+(?:\\.\\d+)?\\)?|-|—|–";
  const NOTE_TAIL = /(?:\s+(?:\d{1,2}[A-Z]?(?:\s*\([a-z]+\))?|[ivx]+)(?:\s*(?:and|&|,)\s*\d{1,2}[A-Z]?(?:\s*\([a-z]+\))?)*)\s*$/;
  const splitRes = {};

  const headerLines = (texts, n) => texts.filter((t) => t && t.trim()).slice(0, n).map((t) => t.trim());

  function classifyPage(texts) {
    const head = headerLines(texts, 4).join(" ");
    if (NOT_STATEMENT.test(head)) return null;
    for (const [re, kind] of TITLES) if (re.test(head)) return kind;
    return null;
  }

  function pageEntity(texts) {
    for (const line of headerLines(texts, 3)) {
      const m = ENTITY.exec(line);
      if (m) return m[1].trim();
    }
    return null;
  }

  function detectBasis(text) {
    const t = text.toLowerCase();
    const c = t.includes("consolidated"), s = t.includes("standalone");
    if (c && !s) return "consolidated";
    if (s && !c) return "standalone";
    return "unknown";
  }

  function pageContext(texts, statement) {
    const head = headerLines(texts, 8).join("\n");
    let periods = detectPeriods(head);
    if (periods.length > 2) periods = periods.slice(-2); // title date + two column dates
    return { statement, basis: detectBasis(headerLines(texts, 3).join(" ")), unit: detectUnit(head), periods };
  }

  /** (label, values) if the line ends in exactly n value tokens after a text label. */
  function splitLine(line, n) {
    const s = line.replace(/\s+$/, "");
    const re = splitRes[n] || (splitRes[n] = new RegExp(`((?:\\s+(?:${VAL})){${n}})\\s*$`));
    const m = re.exec(" " + s);
    if (!m) return null;
    let head = (" " + s).slice(0, m.index).trim();
    head = head.replace(NOTE_TAIL, "").replace(/^[ .:*]+|[ .:*]+$/g, "");
    if (!/[A-Za-z]{3,}/.test(head)) return null;
    const vals = m[1].trim().split(/\s+/).map(parseNumber);
    return [head, vals];
  }

  function parseLines(lines, nPeriods) {
    const rows = [];
    let section = "";
    for (const L of lines) {
      const line = L.text.trim();
      if (!line) continue;
      if (SECTION.test(line)) { section = line.toLowerCase().replace(/-/g, "_").replace(/ /g, "_"); continue; }
      if (detectPeriods(line).length) continue; // header / date rows
      const parsed = splitLine(line, nPeriods);
      if (parsed) rows.push({ section, label: parsed[0], vals: parsed[1], raw: line, y: L.y, x0: L.x0, x1: L.x1, h: L.h });
    }
    return rows;
  }

  function detectPrimaryEntity(pages) {
    const counts = new Map();
    for (const p of pages) {
      if (!(p.stmt || classifyPage(p.texts))) continue;
      const ent = pageEntity(p.texts);
      if (ent && detectBasis(headerLines(p.texts, 3).join(" ")) !== "unknown") {
        const k = ent.toUpperCase().replace(/\s+(?:PRIVATE\s+)?LIMITED$/, "").trim();
        counts.set(k, (counts.get(k) || 0) + 1);
      }
    }
    let best = null, bestN = 0;
    for (const [k, n] of counts) if (n > bestN) { best = k; bestN = n; }
    return best;
  }

  // ------------------------------------------------------------------ metric mapping
  function norm(label) {
    let s = label.toLowerCase().replace(/&/g, "and");
    s = s.replace(/\([^)]*\)/g, " ").replace(/[^a-z0-9 ]/g, " ");
    return s.replace(/\s+/g, " ").trim();
  }

  class Mapper {
    constructor(metrics) {
      this.exact = new Map();
      this.regex = [];
      this.statementOf = {};
      for (const [metric, spec] of Object.entries(metrics)) {
        const st = spec.statement || "";
        this.statementOf[metric] = st;
        for (const sec of spec.sections || [""]) {
          for (const syn of spec.synonyms || []) this.exact.set(`${st}|${sec}|${norm(syn)}`, metric);
          for (const pat of spec.patterns || []) this.regex.push([st, sec, new RegExp(pat), metric]);
        }
      }
    }
    map(label, section = "", statement = "") {
      const n = norm(label);
      for (const st of [statement, ""]) {
        for (const k of [`${st}|${section}|${n}`, `${st}||${n}`]) if (this.exact.has(k)) return this.exact.get(k);
      }
      for (const st of [statement, ""]) for (const ws of [section, ""]) {
        for (const [s, sec, re, metric] of this.regex) if (s === st && sec === ws && re.test(n)) return metric;
      }
      return null;
    }
  }

  // ------------------------------------------------------------------ extraction
  function confidence(ctx, mapped) {
    let c = 1;
    if (ctx.basis === "unknown") c -= 0.3;
    if (!ctx.unit) c -= 0.3;
    if (ctx.periods.length !== 2) c -= 0.3;
    if (!mapped) c -= 0.1;
    return Math.round(Math.max(c, 0) * 100) / 100;
  }

  /** pages (statement pages from readPdf) -> {obs, issues} */
  function extractPages(pages, doc, opts = {}) {
    const mapper = opts.mapper || new Mapper(RULES.METRICS);
    const obs = [], issues = [];
    let want = opts.entityName ? opts.entityName.toUpperCase().trim() : null;
    if (!want) {
      want = detectPrimaryEntity(pages);
      if (want) issues.push({ level: "info", text: `Main reporting entity detected as ${want}` });
    }
    const skipped = new Map();
    for (const p of pages) {
      const stmt = p.stmt || classifyPage(p.texts);
      if (!stmt) continue;
      const ent = pageEntity(p.texts);
      if (want && ent && !ent.toUpperCase().includes(want)) { skipped.set(ent, (skipped.get(ent) || 0) + 1); continue; }
      const ctx = pageContext(p.texts, stmt);
      if (ctx.basis === "unknown") issues.push({ level: "warn", text: `p.${p.n}: consolidated or standalone not stated in the header` });
      if (!ctx.unit) issues.push({ level: "warn", text: `p.${p.n}: unit not detected unambiguously` });
      if (!ctx.periods.length) { issues.push({ level: "warn", text: `p.${p.n}: no period dates found; page skipped` }); continue; }
      parseLines(p.lines, ctx.periods.length).forEach((r, ri) => {
        const metric = mapper.map(r.label, r.section, stmt);
        const conf = confidence(ctx, !!metric);
        ctx.periods.forEach((period, col) => {
          const v = r.vals[col];
          if (v === null || v === undefined) return;
          obs.push({
            doc: doc.name, docIdx: doc.idx, page: p.n, stmt, basis: ctx.basis, end: period, fy: fiscalYear(period),
            label: r.label, metric, value: v, unit: ctx.unit || "unknown", section: r.section, row: ri, col,
            excerpt: r.raw.slice(0, 200), conf, y: r.y, x0: r.x0, x1: r.x1, h: r.h, pw: p.w, ph: p.h,
          });
        });
      });
    }
    for (const [ent, n] of skipped) issues.push({ level: "info", text: `Skipped ${n} statement pages of ${ent} (a different entity)` });
    return { obs, issues };
  }

  // ------------------------------------------------------------------ findings and panel
  const F = (rule, severity, message, fy = "", basis = "", needsReview = false, detail = {}) =>
    ({ rule, severity, message, fy, basis, needsReview, detail });
  const fmt0 = (v) => Number(v).toLocaleString("en-US", { maximumFractionDigits: 0 });
  const fmt2 = (v) => Number(v).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const isNum = (v) => typeof v === "number" && isFinite(v);

  /** Multi-year panel per basis: {basis: {years, rows: {metric: {FY: value}}}} in the target unit. */
  function buildPanel(obs, target = "crore", tol = 1.0) {
    const findings = [];
    const m = obs.filter((o) => o.metric);
    m.sort((a, b) => (a.docIdx - b.docIdx) || (a.page - b.page) || (a.row - b.row) || (a.col - b.col));
    const seen = new Set(), ded = [];
    for (const o of m) {
      const k = `${o.docIdx}|${o.page}|${o.basis}|${o.metric}|${o.fy}`;
      if (seen.has(k)) continue;
      seen.add(k);
      ded.push(o);
    }
    const groups = new Map();
    for (const o of ded) {
      const k = `${o.basis}|${o.metric}|${o.fy}`;
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(o);
    }
    const sources = [], rowsByBasis = {};
    for (const g of groups.values()) {
      const own = g.filter((o) => o.col === 0), comp = g.filter((o) => o.col > 0);
      let row, kind;
      if (own.length) {
        row = own[0];
        kind = "own report";
        if (comp.length && Math.abs(comp[0].value - row.value) > tol) {
          findings.push(F("restatement", "warning",
            `${row.metric}: ${fmt0(row.value)} in own report (p.${row.page}) vs ${fmt0(comp[0].value)} in next year's comparative (p.${comp[0].page})`,
            row.fy, row.basis, true, { metric: row.metric, own: row.value, restated: comp[0].value }));
        }
      } else { row = comp[0]; kind = "comparative only"; }
      const v = UNSCALED.has(row.metric) ? row.value : (row.unit === "unknown" ? NaN : convert(row.value, row.unit, target));
      sources.push({ ...row, kind, v });
      const rows = (rowsByBasis[row.basis] = rowsByBasis[row.basis] || {});
      (rows[row.metric] = rows[row.metric] || {})[row.fy] = v;
    }
    const panels = {};
    for (const [b, rows] of Object.entries(rowsByBasis)) {
      const years = [...new Set(Object.values(rows).flatMap((r) => Object.keys(r)))].sort();
      panels[b] = { years, rows };
    }
    return { panels, sources, findings };
  }

  // ------------------------------------------------------------------ validation rules
  const TOL = 0.005, FLOOR = 0.05;
  const close = (a, b, tol = TOL, floor = FLOOR) => Math.abs(a - b) <= Math.max(floor, tol * Math.max(Math.abs(a), Math.abs(b)));
  const has = (m, ...ks) => ks.every((k) => isNum(m[k]));

  function tie(rule, label, calc, reported, fy, basis, sev = "error") {
    const ok = close(calc, reported);
    return F(rule, ok ? "info" : sev, `${label}: computed ${fmt2(calc)} vs reported ${fmt2(reported)}`, fy, basis, !ok,
      { computed: calc, reported });
  }

  function checkYear(m, fy, basis, required) {
    const out = [];
    if (has(m, "total_assets", "total_equity_and_liabilities"))
      out.push(tie("balance_sheet", "Total assets = Total equity & liabilities", m.total_equity_and_liabilities, m.total_assets, fy, basis));
    else if (has(m, "total_assets", "total_equity", "total_liabilities"))
      out.push(tie("balance_sheet", "Assets = Liabilities + Equity", m.total_equity + m.total_liabilities, m.total_assets, fy, basis));
    else out.push(F("balance_sheet", "warning", "Cannot test A = L + E (totals missing)", fy, basis, true));

    if (has(m, "cash_opening", "cash_net_change", "cash_closing"))
      out.push(tie("cash_flow", "Opening + net change (+FX) = closing cash", m.cash_opening + m.cash_net_change + (m.cash_fx_and_other || 0), m.cash_closing, fy, basis));
    else out.push(F("cash_flow", "warning", "Cannot reconcile cash (opening/closing/change missing)", fy, basis, true));
    if (has(m, "cash_from_operations", "cash_from_investing", "cash_from_financing", "cash_net_change"))
      out.push(tie("cash_flow", "CFO + CFI + CFF = net change", m.cash_from_operations + m.cash_from_investing + m.cash_from_financing, m.cash_net_change, fy, basis));
    if (has(m, "cash_closing", "cash_and_equivalents")) {
      const f = tie("cross_statement", "Cash flow closing cash = balance sheet cash", m.cash_closing, m.cash_and_equivalents, fy, basis, "warning");
      if (f.severity !== "info") f.message += " (often overdrafts netted in cash flow; confirm)";
      out.push(f);
    }

    if (has(m, "total_income", "total_expenses", "profit_before_tax")) {
      const pbeit = m.total_income - m.total_expenses;
      if (has(m, "profit_before_exceptional_and_tax"))
        out.push(tie("income_statement", "Total income - total expenses = profit before exceptional items", pbeit, m.profit_before_exceptional_and_tax, fy, basis));
      const exc = has(m, "exceptional_items") ? m.exceptional_items : 0;
      if (close(pbeit - exc, m.profit_before_tax)) out.push(F("income_statement", "info", "PBT ties" + (exc ? " (exceptional item read as a charge)" : ""), fy, basis));
      else if (exc && close(pbeit + exc, m.profit_before_tax)) out.push(F("income_statement", "info", "PBT ties (exceptional item read as a gain)", fy, basis));
      else out.push(tie("income_statement", "PBT build-up", pbeit - exc, m.profit_before_tax, fy, basis));
    } else out.push(F("income_statement", "warning", "Cannot test PBT build-up (components missing)", fy, basis, true));
    if (has(m, "profit_before_tax", "tax_expense", "profit_after_tax"))
      out.push(tie("income_statement", "PBT - tax = PAT", m.profit_before_tax - m.tax_expense, m.profit_after_tax, fy, basis));
    if (has(m, "profit_before_tax", "cf_profit_before_tax"))
      out.push(tie("cross_statement", "Cash flow PBT = P&L PBT", m.cf_profit_before_tax, m.profit_before_tax, fy, basis));

    if (required) {
      const missing = Object.values(required).flat().filter((k) => !isNum(m[k]));
      out.push(missing.length
        ? F("completeness", "error", `Required metrics missing: ${missing.join(", ")}`, fy, basis, true, { missing })
        : F("completeness", "info", "All required metrics present", fy, basis));
    }
    return out;
  }

  function validate(panels, required = RULES.REQUIRED) {
    const out = [];
    for (const [basis, P] of Object.entries(panels)) {
      for (const fy of P.years) {
        const m = {};
        for (const [k, row] of Object.entries(P.rows)) if (isNum(row[fy])) m[k] = row[fy];
        out.push(...checkYear(m, fy, basis, required));
      }
    }
    return out;
  }

  // ------------------------------------------------------------------ derived figures
  /** Adds d_* rows (derived, never mistaken for reported facts). Missing inputs give NaN. */
  function addDerived(P) {
    const R = P.rows, Y = P.years;
    const g = (k, y) => (R[k] && isNum(R[k][y]) ? R[k][y] : NaN);
    const z = (k, y) => (R[k] && isNum(R[k][y]) ? R[k][y] : 0); // optional component: absent = nil
    const has = (k) => !!R[k];
    const set = (k, f) => { R[k] = {}; for (const y of Y) { const v = f(y); if (isNum(v)) R[k][y] = v; } };
    if (has("equity_share_capital") && has("other_equity"))
      set("d_total_equity", (y) => g("equity_share_capital", y) + g("other_equity", y) + z("non_controlling_interest", y));
    set("d_borrowings", (y) => z("borrowings_current", y) + z("borrowings_non_current", y));
    set("d_lease_liabilities", (y) => z("lease_liabilities_current", y) + z("lease_liabilities_non_current", y));
    if (has("cash_and_equivalents"))
      set("d_cash_and_liquid_investments", (y) => g("cash_and_equivalents", y) + z("current_investments", y) + z("other_bank_balances", y));
    if (["total_income", "total_expenses", "finance_costs", "depreciation_amortisation", "other_income"].every(has)) {
      set("d_ebitda", (y) => g("total_income", y) - g("total_expenses", y) + g("finance_costs", y) + g("depreciation_amortisation", y) - g("other_income", y)
        + z("d_exceptional_in_ebitda", y)); // exceptional items decided "Recurring" count as operating costs
      set("d_ebit", (y) => g("d_ebitda", y) - g("depreciation_amortisation", y));
    }
    if (has("tax_expense") && has("profit_before_tax")) set("d_effective_tax_rate", (y) => g("tax_expense", y) / g("profit_before_tax", y));
    if (has("cash_from_operations") && has("capex")) {
      set("d_fcf_pre_lease", (y) => g("cash_from_operations", y) + g("capex", y)); // capex printed negative
      set("d_fcf_post_lease", (y) => g("d_fcf_pre_lease", y) + z("lease_principal_paid", y) + z("lease_interest_paid", y));
    }
    if (has("trade_receivables")) set("d_trade_payables", (y) => z("trade_payables_msme", y) + z("trade_payables_others", y));
    return P;
  }

  // ------------------------------------------------------------------ ratios
  const RATIO_DEFS = [
    ["Revenue growth", "pct", "Revenue from operations / prior year - 1"],
    ["EBITDA margin", "pct", "EBITDA / revenue. EBITDA = total income - total expenses + finance costs + D&A - other income (before exceptional items, after Ind AS 116)"],
    ["EBIT margin", "pct", "(EBITDA - D&A) / revenue"],
    ["PAT margin", "pct", "Profit for the year / revenue"],
    ["Effective tax rate", "pct", "Total tax expense / profit before tax"],
    ["ROE", "pct", "PAT / average total equity (opening and closing)"],
    ["ROCE (pre-tax)", "pct", "EBIT / average (equity + borrowings + lease liabilities)"],
    ["Receivable days", "days", "Trade receivables / revenue x 365 (closing balance)"],
    ["Capex / revenue", "pct", "Payments for PP&E and intangibles / revenue"],
    ["CFO / EBITDA", "x", "Net cash from operating activities / EBITDA"],
    ["FCF after leases", "cr", "CFO - capex - lease principal - lease interest"],
    ["Net debt excl. leases", "cr", "Borrowings - cash - current investments - other bank balances"],
    ["Net debt incl. leases", "cr", "Net debt excl. leases + lease liabilities"],
    ["Net debt incl. leases / EBITDA", "x", "Net debt including lease liabilities / EBITDA"],
    ["Interest cover", "x", "EBIT / finance costs"],
    ["Dividend payout", "pct", "Dividends paid / PAT"],
  ];

  function ratios(P) {
    const Y = P.years, R = P.rows;
    const g = (k, y) => (R[k] && isNum(R[k][y]) ? R[k][y] : NaN);
    const prev = (y) => Y[Y.indexOf(y) - 1];
    const avg = (k, y, f) => { const p = prev(y); return p ? (f(y) + f(p)) / 2 : NaN; };
    const eq = (y) => g("d_total_equity", y);
    const cap = (y) => g("d_total_equity", y) + g("d_borrowings", y) + g("d_lease_liabilities", y);
    const nd = (y) => g("d_borrowings", y) - g("d_cash_and_liquid_investments", y);
    const f = {
      "Revenue growth": (y) => (prev(y) ? g("revenue_from_operations", y) / g("revenue_from_operations", prev(y)) - 1 : NaN),
      "EBITDA margin": (y) => g("d_ebitda", y) / g("revenue_from_operations", y),
      "EBIT margin": (y) => g("d_ebit", y) / g("revenue_from_operations", y),
      "PAT margin": (y) => g("profit_after_tax", y) / g("revenue_from_operations", y),
      "Effective tax rate": (y) => g("d_effective_tax_rate", y),
      "ROE": (y) => g("profit_after_tax", y) / avg("eq", y, eq),
      "ROCE (pre-tax)": (y) => g("d_ebit", y) / avg("cap", y, cap),
      "Receivable days": (y) => (g("trade_receivables", y) / g("revenue_from_operations", y)) * 365,
      "Capex / revenue": (y) => -g("capex", y) / g("revenue_from_operations", y),
      "CFO / EBITDA": (y) => g("cash_from_operations", y) / g("d_ebitda", y),
      "FCF after leases": (y) => g("d_fcf_post_lease", y),
      "Net debt excl. leases": (y) => nd(y),
      "Net debt incl. leases": (y) => nd(y) + g("d_lease_liabilities", y),
      "Net debt incl. leases / EBITDA": (y) => (nd(y) + g("d_lease_liabilities", y)) / g("d_ebitda", y),
      "Interest cover": (y) => g("d_ebit", y) / g("finance_costs", y),
      "Dividend payout": (y) => -g("dividends_paid", y) / g("profit_after_tax", y),
    };
    const out = {};
    for (const [name] of RATIO_DEFS) {
      out[name] = {};
      for (const y of Y) { const v = f[name](y); if (isNum(v)) out[name][y] = v; }
    }
    return out;
  }

  // ------------------------------------------------------------------ review items and decisions
  function buildReviewItems(panels, sources, findings) {
    const items = [];
    const add = (item, detail, options, kind, meta = {}) =>
      items.push({ id: `${kind}:${items.length}`, item, detail, options, kind, meta, status: "Pending", decision: "", note: "" });
    add("Primary reporting basis", "Which statements drive the analysis, charts, report and deck.", "Consolidated / Standalone",
      "primary_basis", { bases: Object.keys(panels).sort() });
    add("EBITDA definition", "Before exceptional items, after Ind AS 116 (lease costs in D&A and finance costs).", "Accept / Change", "ebitda_definition");

    const exc = {}, rev = {};
    const allYears = [...new Set(Object.values(panels).flatMap((P) => P.years))].sort();
    for (const [basis, P] of Object.entries(panels)) {
      for (const [fy, v] of Object.entries((P.rows.exceptional_items) || {})) if (isNum(v) && v) (exc[fy] = exc[fy] || {})[basis] = v;
      rev[basis] = P.rows.revenue_from_operations || {};
    }
    const yearsWith = Object.keys(exc).sort();
    for (const fy of yearsWith) {
      const amounts = Object.entries(exc[fy]).sort().map(([b, v]) => `${b} ₹${fmt2(v)} cr`).join(", ");
      add(`Exceptional item ${fy}`, `${amounts}; reduces PBT. Excluded from EBITDA unless treated as recurring.`, "One-off / Recurring",
        "exceptional", { fy, amounts: exc[fy], yearsWith, allYears, revenue: Object.fromEntries(Object.keys(exc[fy]).map((b) => [b, rev[b][fy]])) });
    }
    const ownYears = new Set(sources.filter((s) => s.kind === "own report").map((s) => s.fy));
    for (const fy of [...new Set(sources.map((s) => s.fy))].filter((fy) => !ownYears.has(fy)).sort())
      add(`${fy} from comparative column only`, `No ${fy} annual report supplied; figures come from the next year's comparative column.`,
        "Accept / Supply the report", "comparative_only", { fy });
    for (const f of findings) {
      if (!f.needsReview) continue;
      const d = f.detail || {};
      if (f.rule === "restatement")
        add(`Restatement ${d.metric} ${f.fy} (${f.basis})`, f.message, "Keep original / Use restated", "restatement", { own: d.own, restated: d.restated });
      else if (f.rule === "completeness")
        add(`Missing figures ${f.fy} (${f.basis})`, f.message, "Locate / Accept gap", "missing", { missing: d.missing || [] });
      else add(`${f.rule.replace(/_/g, " ")} ${f.fy} (${f.basis})`, f.message, "Accept with note / Correct / Exclude", "validation",
        { computed: d.computed, reported: d.reported });
    }
    return items;
  }

  function decide(it, pol) {
    const k = it.kind, m = it.meta;
    if (k === "primary_basis") {
      const r = pol.primary_basis;
      const pick = m.bases.includes(r.prefer) ? r.prefer : m.bases[0];
      return [cap1(pick), `Rule primary_basis: prefer ${r.prefer}. ${r.why}`];
    }
    if (k === "ebitda_definition") return pol.ebitda_definition.accept_default ? ["Accept", `Rule ebitda_definition. ${pol.ebitda_definition.why}`] : null;
    if (k === "exceptional") {
      const r = pol.exceptional_items;
      const win = m.allYears.slice(-r.window_years);
      const n = win.filter((y) => m.yearsWith.includes(y)).length;
      const sizes = Object.entries(m.amounts).filter(([b]) => m.revenue[b]).map(([b, v]) => (Math.abs(v) / m.revenue[b]) * 100);
      const mx = sizes.length ? Math.max(...sizes) : null;
      const sizeTxt = mx === null ? "" : ` Size ${mx.toFixed(2)}% of revenue${mx < r.immaterial_pct_of_revenue ? " (immaterial)" : ""}.`;
      if (n >= r.recurring_if_years_in_window)
        return ["Recurring", `Rule exceptional_items: present in ${n} of the last ${win.length} years (threshold ${r.recurring_if_years_in_window}), so treated as recurring.${sizeTxt}`];
      return ["One-off", `Rule exceptional_items: present in ${n} of the last ${win.length} years (below ${r.recurring_if_years_in_window}), so treated as one-off.${sizeTxt} ${r.why}`];
    }
    if (k === "comparative_only") return pol.comparative_only_year.accept ? ["Accept", `Rule comparative_only_year. ${pol.comparative_only_year.why}`] : null;
    if (k === "restatement") {
      const r = pol.restatement;
      if (m.own && isNum(m.restated)) {
        const d = (Math.abs(m.restated - m.own) / Math.abs(m.own)) * 100;
        if (d <= r.tolerance_pct) return ["Keep original", `Rule restatement: difference ${d.toFixed(2)}% is within ${r.tolerance_pct}%. ${r.why}`];
      }
      return null;
    }
    if (k === "validation") {
      const r = pol.validation_failure;
      if (isNum(m.computed) && isNum(m.reported) && Math.max(Math.abs(m.computed), Math.abs(m.reported)) > 0) {
        const gap = (Math.abs(m.computed - m.reported) / Math.max(Math.abs(m.computed), Math.abs(m.reported))) * 100;
        if (gap <= r.materiality_pct) return ["Accept with note", `Rule validation_failure: gap ${gap.toFixed(2)}% within ${r.materiality_pct}%. ${r.why}`];
      }
      return null;
    }
    return null; // missing figures and anything unknown: a person decides
  }

  const cap1 = (s) => s.charAt(0).toUpperCase() + s.slice(1);

  /** Settle items with the policy. Items a person already decided ("manual") are left alone. */
  function applyPolicy(items, pol = RULES.POLICY) {
    return items.map((it) => {
      if (it.manual) return it;
      const x = { ...it, status: "Pending", decision: "", note: "" };
      if (pol.auto_mode) {
        const d = decide(x, pol);
        if (d) { x.status = "Auto-approved"; x.decision = d[0]; x.note = `${d[1]} [policy ${pol.version}]`; }
        else x.note = "No rule can settle this safely; please check the PDF page.";
      }
      return x;
    });
  }

  function primaryBasis(items, available) {
    const it = items.find((i) => i.kind === "primary_basis" && i.decision);
    const b = it ? String(it.decision).toLowerCase() : null;
    if (b && available.includes(b)) return b;
    return available.includes("consolidated") ? "consolidated" : available[0];
  }

  // ------------------------------------------------------------------ quality scorecard
  function qualityChecks(P, R, items, findings, Q = RULES.QUALITY) {
    const Y = P.years, y1 = Y[Y.length - 1];
    const g = (k, y) => (P.rows[k] && isNum(P.rows[k][y]) ? P.rows[k][y] : NaN);
    const r = (name, y) => (R[name] && isNum(R[name][y]) ? R[name][y] : NaN);
    const last3 = Y.slice(-3);
    const out = [];
    const pct = (v) => `${(v * 100).toFixed(1)}%`;
    const add = (id, title, status, value, detail) => out.push({ id, title, status, value, detail, why: (Q[id] || {}).why || "" });
    const grade = (v, pass, flag, higherIsBetter) => !isNum(v) ? "na"
      : higherIsBetter ? (v >= pass ? "pass" : v >= flag ? "watch" : "flag")
        : (v <= pass ? "pass" : v <= flag ? "watch" : "flag");

    const cc = last3.map((y) => r("CFO / EBITDA", y)).filter(isNum);
    const ccAvg = cc.length ? cc.reduce((a, b) => a + b, 0) / cc.length : NaN;
    add("cash_conversion", "Cash conversion", grade(ccAvg, Q.cash_conversion.pass, Q.cash_conversion.flag, true),
      isNum(ccAvg) ? `${ccAvg.toFixed(2)}x` : "–", `Operating cash flow / EBITDA, average of ${last3[0]}–${y1}.`);

    const zz = (k, y) => (P.rows[k] && isNum(P.rows[k][y]) ? P.rows[k][y] : 0);
    const cfo = Y.map((y) => g("cash_from_operations", y) + zz("lease_principal_paid", y) + zz("lease_interest_paid", y)).filter(isNum).reduce((a, b) => a + b, 0);
    const pat = Y.map((y) => g("profit_after_tax", y)).filter(isNum).reduce((a, b) => a + b, 0);
    const pb = pat > 0 ? cfo / pat : NaN;
    add("profit_backed", "Profit backed by cash", grade(pb, Q.profit_backed.pass, Q.profit_backed.flag, true),
      isNum(pb) ? `${pb.toFixed(2)}x` : "–", `Cumulative operating cash flow after lease payments / cumulative profit, ${Y[0]}–${y1}.`);

    const yp = Y[Y.length - 2];
    const avgTA = yp ? (g("total_assets", y1) + g("total_assets", yp)) / 2 : NaN;
    const accr = (g("profit_after_tax", y1) - g("cash_from_operations", y1)) / avgTA;
    add("accruals", "Accruals", grade(accr, Q.accruals.pass, Q.accruals.flag, false), isNum(accr) ? pct(accr) : "–",
      `(Profit - operating cash flow) / average total assets, ${y1}. Negative means cash exceeded profit.`);

    const base = Y[Math.max(0, Y.length - 4)];
    const rdDelta = r("Receivable days", y1) - r("Receivable days", base);
    add("receivable_days", "Receivable days", grade(rdDelta, Q.receivable_days.pass, Q.receivable_days.flag, false),
      isNum(rdDelta) ? `${r("Receivable days", y1).toFixed(0)} days (${rdDelta >= 0 ? "+" : ""}${rdDelta.toFixed(0)} vs ${base})` : "–",
      `Change in receivable days from ${base} to ${y1}.`);

    const trg = yp ? g("trade_receivables", y1) / g("trade_receivables", yp) - 1 : NaN;
    const gap = (trg - r("Revenue growth", y1)) * 100;
    add("receivables_vs_sales", "Receivables vs sales growth", grade(gap, Q.receivables_vs_sales.pass, Q.receivables_vs_sales.flag, false),
      isNum(gap) ? `${gap >= 0 ? "+" : ""}${gap.toFixed(1)} pp` : "–", `Receivables growth minus revenue growth, ${y1}.`);

    const lev = r("Net debt incl. leases / EBITDA", y1);
    add("leverage", "Leverage", grade(lev, Q.leverage.pass, Q.leverage.flag, false), isNum(lev) ? `${lev.toFixed(2)}x` : "–",
      `Net debt including lease liabilities / EBITDA, ${y1}.`);

    const ic = r("Interest cover", y1);
    add("interest_cover", "Interest cover", grade(ic, Q.interest_cover.pass, Q.interest_cover.flag, true), isNum(ic) ? `${ic.toFixed(1)}x` : "–",
      `EBIT / finance costs, ${y1}.`);

    const oi = g("other_income", y1) / g("profit_before_tax", y1);
    add("other_income", "Reliance on other income", grade(oi, Q.other_income.pass, Q.other_income.flag, false), isNum(oi) ? pct(oi) : "–",
      `Other income / profit before tax, ${y1}.`);

    const etr = r("Effective tax rate", y1), T = Q.tax_rate;
    const etrS = !isNum(etr) || g("profit_before_tax", y1) <= 0 ? "na"
      : etr >= T.low && etr <= T.high ? "pass" : etr >= T.flag_low && etr <= T.flag_high ? "watch" : "flag";
    add("tax_rate", "Effective tax rate", etrS, isNum(etr) ? pct(etr) : "–", `Total tax / profit before tax, ${y1}.`);

    const mt = (r("EBITDA margin", base) - r("EBITDA margin", y1)) * 100;
    add("margin_trend", "EBITDA margin trend", grade(mt, Q.margin_trend.pass, Q.margin_trend.flag, false),
      isNum(mt) ? `${mt > 0 ? "−" : "+"}${Math.abs(mt).toFixed(1)} pp since ${base}` : "–", `Change in EBITDA margin from ${base} to ${y1}.`);

    const dp = r("Dividend payout", y1);
    add("dividend_payout", "Dividend payout", !isNum(dp) ? "na" : dp > Q.dividend_payout.flag ? "flag" : "pass", isNum(dp) ? pct(dp) : "–",
      `Dividends paid / profit, ${y1}.`);

    const exc = items.filter((i) => i.kind === "exceptional");
    const rec = exc.some((i) => i.decision === "Recurring");
    add("exceptional_frequency", "Exceptional items", rec ? "flag" : exc.length >= Q.exceptional_frequency.watch ? "watch" : "pass",
      `${exc.length} of ${Y.length} years`, rec ? "Treated as recurring by the decision rules." : "Years with separately disclosed exceptional items.");

    const errs = findings.filter((f) => f.severity === "error").length;
    out.push({ id: "data_integrity", title: "Accounts tie out", status: errs ? "flag" : "pass", value: errs ? `${errs} failed` : "All checks pass",
      detail: "Balance sheet, cash reconciliation and profit build-up checks across all years.", why: "Figures that don't tie out may be misread; fix before relying on the analysis." });
    return out;
  }

  // ------------------------------------------------------------------ valuation
  /*
   * Framework (Koller/McKinsey value drivers, CFA FCFF, Damodaran inputs):
   *  - Leases: cash flows are AFTER lease payments (a pre-Ind AS 116 view), so lease liabilities
   *    are not deducted again in the equity bridge and are not in WACC debt.
   *  - Years 1-5 grow at the near-term rate, years 6-10 fade linearly to terminal growth.
   *  - Cash EBITDA margin (after lease payments) moves from today's level to a target by year 5.
   *  - Terminal value = NOPAT(n+1) x (1 - g / RONIC) / (WACC - g): growth must be paid for.
   *  - Mid-year convention: value x (1 + WACC)^0.5.
   */
  const VCFG = () => RULES.VALUATION;
  const mean = (a) => { const b = a.filter(isNum); return b.length ? b.reduce((x, y) => x + y, 0) / b.length : NaN; };
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const r4 = (v) => (isNum(v) ? Math.round(v * 10000) / 10000 : v);

  /** Facts the valuation needs, from the primary-basis statements (latest year). */
  function companyFacts(P) {
    const Y = P.years, y1 = Y[Y.length - 1];
    const g = (k, y = y1) => (P.rows[k] && isNum(P.rows[k][y]) ? P.rows[k][y] : NaN);
    const z = (k, y = y1) => (P.rows[k] && isNum(P.rows[k][y]) ? P.rows[k][y] : 0);
    const cashEbitda = (y) => g("d_ebitda", y) + z("lease_principal_paid", y) + z("lease_interest_paid", y);
    const rev = g("revenue_from_operations"), eps = g("eps_basic_diluted"), pat = g("profit_after_tax");
    const shares = isNum(eps) && eps > 0 ? pat / eps : NaN; // crore shares
    const f = {
      year: y1, rev, ebitda: g("d_ebitda"), cashEbitda: cashEbitda(y1), pat, eps, shares,
      equity: g("d_total_equity"), borrowings: z("d_borrowings"), leases: z("d_lease_liabilities"),
      cashLiquid: z("d_cash_and_liquid_investments"), nci: z("non_controlling_interest"),
      dividends: -z("dividends_paid"), fcfAfterLeases: g("d_fcf_post_lease"),
    };
    f.netCash = f.cashLiquid - f.borrowings;
    f.m0 = f.cashEbitda / rev;
    const hist = Y.map((y) => ({ y, rev: g("revenue_from_operations", y), m: cashEbitda(y) / g("revenue_from_operations", y),
      dep: (g("depreciation_amortisation", y) + z("lease_principal_paid", y)) / g("revenue_from_operations", y),
      capex: -g("capex", y) / g("revenue_from_operations", y) }));
    const cagr = (n) => { const i = Y.length - 1 - n; return i >= 0 && hist[i].rev > 0 ? (rev / hist[i].rev) ** (1 / n) - 1 : NaN; };
    f.cagrAll = cagr(Y.length - 1);
    f.cagr3 = cagr(Math.min(3, Y.length - 1));
    const last5 = hist.slice(-5), last3 = hist.slice(-3);
    f.marginHist = hist.map((h) => [h.y, h.m]);
    f.mMid = mean(last5.map((h) => h.m)); f.mLow = Math.min(...last5.map((h) => h.m).filter(isNum)); f.mHigh = Math.max(...last5.map((h) => h.m).filter(isNum));
    f.dep = mean(last3.map((h) => h.dep)); f.capex = mean(last3.map((h) => h.capex));
    f.nwc = (z("trade_receivables") + z("inventories") - z("trade_payables_msme") - z("trade_payables_others")) / rev;
    return f;
  }

  /** CAPM cost of equity and WACC. Market-value debt weight once a share price is known. */
  function costOfCapital(mk, f) {
    const ke = mk.rf + mk.beta * mk.erp, kd = mk.rf + mk.credit_spread, kdAT = kd * (1 - mk.tax);
    let wD = mk.debt_weight, weights = "target";
    if (isNum(mk.price) && mk.price > 0 && isNum(f.shares)) {
      const E = mk.price * f.shares, D = Math.max(0, f.borrowings);
      wD = D / (D + E); weights = "market";
    }
    return { ke, kd, kdAT, wD, wE: 1 - wD, wacc: (1 - wD) * ke + wD * kdAT, weights };
  }

  /** Default inputs: market references from rules.js, scenarios from the company's own history. */
  function valuationSetup(P, R, opts = {}) {
    const f = companyFacts(P), M = opts.market || RULES.MARKET, V = opts.valuation || VCFG();
    const market = { price: null, price_date: "", low52: null, high52: null, entity: "corporate" };
    for (const k of ["rf", "erp", "beta", "credit_spread", "tax", "debt_weight", "nominal_gdp"]) market[k] = M[k].value;
    const cc = costOfCapital(market, f);
    const gMid = mean([f.cagr3, f.cagrAll]);
    const scen = {};
    for (const [k, d] of Object.entries(V.scenarios)) {
      const mT = d.margin === "low" ? f.mLow + d.margin_shift : d.margin === "high" ? f.mHigh + d.margin_shift : f.mMid + d.margin_shift;
      const wacc = cc.wacc + d.wacc_shift;
      const gT = Math.min(d.terminal_growth, market.nominal_gdp, wacc - 0.02);
      scen[k] = {
        label: d.label, prob: d.prob, g1: r4(clamp(gMid + d.growth_shift, 0, 0.25)), gT: r4(gT), mT: r4(mT),
        dep: r4(f.dep), capex: r4(f.capex + d.capex_shift), nwc: r4(f.nwc + d.nwc_shift),
        ronicSpread: d.ronic_spread, waccShift: d.wacc_shift,
      };
    }
    return { facts: f, market, scen, peers: [], midYear: V.mid_year };
  }

  /** One scenario's 10-year DCF. s: {g1,gT,mT,dep,capex,nwc,ronic,wacc}; f: facts. */
  function dcfRun(s, f, tax, midYear = true) {
    const V = VCFG(), N = V.horizon_years, F = V.fade_from_year, Mn = V.margin_years;
    const out = { ok: true, errors: [], warnings: [], rows: [] };
    if (!(s.wacc > s.gT)) out.errors.push("Discount rate must be above terminal growth.");
    if (!(s.ronic > s.gT)) out.errors.push("Return on new capital must be above terminal growth.");
    if (!isNum(f.shares) || f.shares <= 0) out.errors.push("Share count unavailable (needs EPS).");
    if (out.errors.length) { out.ok = false; return out; }
    let prev = f.rev, sumPV = 0, last = null;
    const fy0 = +String(f.year).slice(2);
    for (let t = 1; t <= N; t++) {
      const g = t <= F ? s.g1 : s.g1 + ((s.gT - s.g1) * (t - F)) / (N - F);
      const rev = prev * (1 + g), m = f.m0 + ((s.mT - f.m0) * Math.min(t, Mn)) / Mn;
      const ebitda = rev * m, dep = rev * s.dep, ebit = ebitda - dep, tx = Math.max(0, ebit) * tax, nopat = ebit - tx;
      const capex = rev * s.capex, dnwc = (rev - prev) * s.nwc, fcff = nopat + dep - capex - dnwc;
      const df = 1 / (1 + s.wacc) ** t, pv = fcff * df;
      sumPV += pv;
      last = { t, year: `FY${fy0 + t}`, g, rev, m, ebitda, dep, ebit, tax: tx, nopat, capex, dnwc, fcff, df, pv };
      out.rows.push(last);
      prev = rev;
    }
    const tv = (last.nopat * (1 + s.gT) * (1 - s.gT / s.ronic)) / (s.wacc - s.gT), pvTV = tv * last.df;
    const adj = midYear ? (1 + s.wacc) ** 0.5 : 1;
    const ev = (sumPV + pvTV) * adj, equity = ev + f.netCash - f.nci;
    Object.assign(out, { sumPV, tv, pvTV, ev, equity, perShare: equity / f.shares, tvShare: pvTV / (sumPV + pvTV),
      exitMultiple: tv / last.ebitda, adj });
    if (out.tvShare > 0.85) out.warnings.push("Terminal value is over 85% of value.");
    return out;
  }

  const qtile = (arr, q) => { // Excel QUARTILE / PERCENTILE.INC (linear interpolation)
    const a = arr.filter(isNum).sort((x, y) => x - y);
    if (!a.length) return NaN;
    const h = (a.length - 1) * q, lo = Math.floor(h);
    return a[lo] + (h - lo) * ((a[lo + 1] ?? a[lo]) - a[lo]);
  };

  /** Everything the Market and Valuation views, and the exports, show. */
  function runValuation(setup) {
    const f = setup.facts, mk = setup.market, cc = costOfCapital(mk, f), price = isNum(mk.price) && mk.price > 0 ? mk.price : null;
    const res = { cc, scen: {}, warnings: [], price };
    const resolve = (k) => { const s = setup.scen[k], wacc = cc.wacc + s.waccShift; return { ...s, wacc, ronic: Math.max(wacc + s.ronicSpread, s.gT + 0.01) }; };
    for (const k of Object.keys(setup.scen)) {
      const s = resolve(k), r = dcfRun(s, f, mk.tax, setup.midYear);
      r.inputs = s;
      if (price && r.ok) r.upside = r.perShare / price - 1;
      if (s.gT > mk.nominal_gdp) r.warnings.push("Terminal growth is above long-run nominal GDP.");
      if (s.gT >= mk.rf) r.warnings.push("Terminal growth is at or above the risk-free rate.");
      res.scen[k] = r;
    }
    const ok = Object.values(res.scen).every((r) => r.ok);
    const probs = Object.values(setup.scen).reduce((a, s) => a + s.prob, 0);
    if (ok) {
      res.weighted = Object.entries(res.scen).reduce((a, [k, r]) => a + r.perShare * setup.scen[k].prob, 0) / (probs || 1);
      const vals = Object.values(res.scen).map((r) => r.perShare);
      res.low = Math.min(...vals); res.high = Math.max(...vals);
      if (price) res.weightedUpside = res.weighted / price - 1;
    }
    if (Math.abs(probs - 1) > 0.001) res.warnings.push(`Probabilities add up to ${(probs * 100).toFixed(0)}%, not 100%.`);
    const base = res.scen.base;
    if (base && base.ok) {
      const b = base.inputs, Nrows = base.rows, N = Nrows.length;
      const val = (w, g) => {
        let pv = 0;
        for (const r of Nrows) pv += r.fcff / (1 + w) ** r.t;
        const tv = (Nrows[N - 1].nopat * (1 + g) * (1 - g / b.ronic)) / (w - g);
        return ((pv + tv / (1 + w) ** N) * (setup.midYear ? (1 + w) ** 0.5 : 1) + f.netCash - f.nci) / f.shares;
      };
      const dW = [-0.02, -0.01, 0, 0.01, 0.02], dG = [-0.01, -0.005, 0, 0.005, 0.01];
      res.sensWG = { rows: dW.map((d) => b.wacc + d), cols: dG.map((d) => b.gT + d), grid: dW.map((dw) => dG.map((dg) => (b.wacc + dw > b.gT + dg ? val(b.wacc + dw, b.gT + dg) : NaN))) };
      const gs = [-0.04, -0.02, 0, 0.02, 0.04].map((d) => b.g1 + d), ms = [-0.02, -0.01, 0, 0.01, 0.02].map((d) => b.mT + d);
      res.sensGM = { rows: gs, cols: ms, grid: gs.map((g1) => ms.map((mT) => { const r = dcfRun({ ...b, g1, mT }, f, mk.tax, setup.midYear); return r.ok ? r.perShare : NaN; })) };
      if (price) {
        const solve = (fn, lo, hi) => {
          let flo = fn(lo), fhi = fn(hi);
          if (!isNum(flo) || !isNum(fhi) || flo * fhi > 0) return NaN;
          for (let i = 0; i < 80; i++) { const mid = (lo + hi) / 2, fm = fn(mid); if (fm * flo <= 0) { hi = mid; fhi = fm; } else { lo = mid; flo = fm; } }
          return (lo + hi) / 2;
        };
        const at = (patch) => { const r = dcfRun({ ...b, ...patch }, f, mk.tax, setup.midYear); return r.ok ? r.perShare - price : NaN; };
        res.impliedGrowth = solve((g1) => at({ g1 }), -0.1, 0.6);
        res.impliedMargin = solve((mT) => at({ mT }), -0.2, 0.8);
      }
    }
    // market multiples at today's price
    if (price) {
      const mcap = price * f.shares, evEx = mcap - f.cashLiquid + f.borrowings + f.nci, evInc = evEx + f.leases;
      res.market = { mcap, evEx, evInc, pe: price / f.eps, evEbitdaPost: evInc / f.ebitda, evEbitdaPre: evEx / f.cashEbitda,
        pb: mcap / f.equity, fcfYield: f.fcfAfterLeases / mcap, divYield: f.dividends / mcap };
    }
    // peers
    const pr = (setup.peers || []).filter((p) => p && (isNum(p.ev_ebitda) || isNum(p.pe)));
    const stat = (k) => { const v = pr.map((p) => p[k]).filter(isNum); return { n: v.length, q1: qtile(v, 0.25), med: qtile(v, 0.5), q3: qtile(v, 0.75) }; };
    const peE = stat("pe"), evE = stat("ev_ebitda");
    const fromPE = (m) => m * f.eps, fromEV = (m) => (m * f.ebitda - f.leases - f.borrowings + f.cashLiquid - f.nci) / f.shares;
    res.peers = { pe: { ...peE, lo: fromPE(peE.q1), mid: fromPE(peE.med), hi: fromPE(peE.q3) }, ev: { ...evE, lo: fromEV(evE.q1), mid: fromEV(evE.med), hi: fromEV(evE.q3) } };
    // football field
    const ff = [];
    if (ok) ff.push({ key: "dcf", label: "DCF: worst to best", lo: res.low, hi: res.high, marks: [["Base", base.perShare], ["Weighted", res.weighted]] });
    if (res.sensWG) { const inner = res.sensWG.grid.slice(1, 4).flatMap((r) => r.slice(1, 4)).filter(isNum); ff.push({ key: "sens", label: "Base DCF: WACC ±1pp, g ±0.5pp", lo: Math.min(...inner), hi: Math.max(...inner), marks: [] }); }
    if (peE.n >= 3) ff.push({ key: "pe", label: `Peer P/E (Q1–Q3, n=${peE.n})`, lo: res.peers.pe.lo, hi: res.peers.pe.hi, marks: [["Median", res.peers.pe.mid]] });
    if (evE.n >= 3) ff.push({ key: "ev", label: `Peer EV/EBITDA (Q1–Q3, n=${evE.n})`, lo: res.peers.ev.lo, hi: res.peers.ev.hi, marks: [["Median", res.peers.ev.mid]] });
    if (isNum(mk.low52) && isNum(mk.high52) && mk.high52 > 0) ff.push({ key: "52w", label: "52-week trading range", lo: Math.min(mk.low52, mk.high52), hi: Math.max(mk.low52, mk.high52), marks: [] });
    res.football = ff;
    res.entityWarning = mk.entity && mk.entity !== "corporate"
      ? { bank: "Banks and lenders: FCFF DCF is not appropriate. Use residual income or P/B against sustainable ROE.", insurer: "Insurers: use embedded value or distributable earnings, not FCFF DCF.", holding: "Holding companies: use sum-of-the-parts; a single blended DCF can mislead." }[mk.entity] : null;
    return res;
  }

  // ------------------------------------------------------------------ whole analysis
  /**
   * Feed decisions back into the numbers: exceptional items decided "Recurring" (and not rejected)
   * are added to operating costs in EBITDA. The sign is the one the PBT tie-out proved
   * (a charge if PBT = PBEIT - item, a gain if PBT = PBEIT + item).
   */
  function exceptionalAdjust(P, items) {
    const rec = new Set(items.filter((i) => i.kind === "exceptional" && i.decision === "Recurring" && i.status !== "Rejected").map((i) => i.meta.fy));
    const R = P.rows, out = {};
    for (const fy of P.years) {
      const exc = R.exceptional_items && R.exceptional_items[fy];
      if (!rec.has(fy) || !isNum(exc) || !exc) continue;
      const ti = R.total_income && R.total_income[fy], te = R.total_expenses && R.total_expenses[fy], pbt = R.profit_before_tax && R.profit_before_tax[fy];
      const gain = isNum(ti) && isNum(te) && isNum(pbt) && !close(ti - te - exc, pbt) && close(ti - te + exc, pbt);
      out[fy] = gain ? exc : -exc;
    }
    R.d_exceptional_in_ebitda = out;
  }

  function finalize(panels, items) {
    for (const P of Object.values(panels)) { exceptionalAdjust(P, items); addDerived(P); }
    return Object.fromEntries(Object.entries(panels).map(([b, P]) => [b, ratios(P)]));
  }

  /** From observations to everything the app and exports show. */
  function analyse(obs, issues = [], opts = {}) {
    const policy = opts.policy || RULES.POLICY;
    const { panels, sources, findings: rf } = buildPanel(obs, "crore");
    const findings = [...rf, ...validate(panels)];
    const baseItems = opts.items ? opts.items : buildReviewItems(panels, sources, findings);
    const items = applyPolicy(baseItems, policy);
    const ratiosBy = finalize(panels, items);
    const bases = Object.keys(panels).sort();
    const basis = bases.length ? primaryBasis(items, bases) : null;
    const quality = basis ? qualityChecks(panels[basis], ratiosBy[basis], items, findings, opts.quality || RULES.QUALITY) : [];
    const valuation = basis ? valuationSetup(panels[basis], ratiosBy[basis]) : null;
    return { obs, issues, panels, sources, findings, items, basis, bases, ratios: ratiosBy, quality, valuation, policy };
  }

  /** Re-decide after the policy or a manual decision changes; manual decisions are kept. */
  function redecide(result, policy, opts = {}) {
    const items = applyPolicy(result.items, policy);
    const ratiosBy = finalize(result.panels, items);
    const basis = primaryBasis(items, result.bases);
    const quality = qualityChecks(result.panels[basis], ratiosBy[basis], items, result.findings, opts.quality || RULES.QUALITY);
    const valuation = valuationSetup(result.panels[basis], ratiosBy[basis]);
    return { ...result, items, basis, policy, quality, valuation, ratios: ratiosBy };
  }

  const ER = {
    RULES, SCALE, UNSCALED, RATIO_DEFS, detectUnit, convert, parseNumber, detectPeriods, fiscalYear, itemsToLines, readPdf,
    classifyPage, pageEntity, detectBasis, pageContext, splitLine, parseLines, detectPrimaryEntity, Mapper, norm, extractPages,
    buildPanel, validate, addDerived, ratios, buildReviewItems, applyPolicy, primaryBasis, qualityChecks,
    companyFacts, costOfCapital, valuationSetup, dcfRun, runValuation, qtile, analyse, redecide, isNum,
  };
  root.ER = ER;
  if (typeof module !== "undefined" && module.exports) module.exports = ER;
})(typeof window !== "undefined" ? window : globalThis);
