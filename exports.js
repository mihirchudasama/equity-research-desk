/* Equity Research Desk: exports (Excel, PDF, PowerPoint) built in the browser.
 *
 * buildExcel(result, {ExcelJS, ...})  -> ArrayBuffer   (ExcelJS 4.4)
 * buildPdf(result, {jsPDF, ...})      -> ArrayBuffer   (jsPDF 2.5 + autotable 3.8)
 * buildPptx(result, {PptxGenJS, ...}) -> ArrayBuffer   (PptxGenJS 3.12)
 *
 * Content is facts from the analysis. Valuation is illustrative and uses the viewer's
 * assumptions. Nothing here makes a buy or sell recommendation.
 */
(function (root) {
  "use strict";
  const ER = root.ER || (typeof require !== "undefined" ? require("./engine.js") : null);
  const isNum = ER.isNum;

  // ---------------------------------------------------------------- shared content
  const INK = "111111", RED = "E4002B", GREY = "6B6B6B", RULE = "DDDDDD", TINT = "F3F3F1";
  const SERIES = ["E4002B", "2563EB", "00A383"];
  const nIN0 = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });
  const nIN2 = new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const cr = (v) => (isNum(v) ? (v < 0 ? `(${nIN0.format(-v)})` : nIN0.format(v)) : "–");
  const pc = (v, d = 1) => (isNum(v) ? `${(v * 100).toFixed(d)}%` : "–");
  const xx = (v) => (isNum(v) ? `${v.toFixed(2)}x` : "–");
  const cap1 = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const fmtRatio = (name, v, kind) => kind === "pct" ? pc(v) : kind === "x" ? xx(v) : kind === "days" ? (isNum(v) ? v.toFixed(0) : "–") : cr(v);

  const STATEMENT_ROWS = {
    "Income statement": [
      ["Revenue from operations", "revenue_from_operations"], ["Other income", "other_income"], ["Total income", "total_income"],
      ["Freight, handling & servicing", "freight_handling_servicing"], ["Employee benefits", "employee_benefits_expense"],
      ["Finance costs", "finance_costs"], ["Depreciation & amortisation", "depreciation_amortisation"], ["Other expenses", "other_expenses"],
      ["Total expenses", "total_expenses"], ["Profit before exceptional items & tax", "profit_before_exceptional_and_tax"],
      ["Exceptional items (as printed)", "exceptional_items"], ["Profit before tax", "profit_before_tax"], ["Current tax", "current_tax"],
      ["Total tax expense", "tax_expense"], ["Profit for the year", "profit_after_tax"], ["Total comprehensive income", "total_comprehensive_income"],
      ["EPS basic & diluted (₹, not scaled)", "eps_basic_diluted"],
    ],
    "Balance sheet": [
      ["Property, plant & equipment", "ppe"], ["Capital work-in-progress", "cwip"], ["Right-of-use assets", "right_of_use_assets"],
      ["Other intangible assets", "other_intangible_assets"], ["Deferred tax assets", "deferred_tax_assets"], ["Inventories", "inventories"],
      ["Current investments", "current_investments"], ["Trade receivables", "trade_receivables"], ["Cash & cash equivalents", "cash_and_equivalents"],
      ["Other bank balances", "other_bank_balances"], ["Total assets", "total_assets"], ["Equity share capital", "equity_share_capital"],
      ["Other equity", "other_equity"], ["Non-controlling interest", "non_controlling_interest"], ["Borrowings, non-current", "borrowings_non_current"],
      ["Lease liabilities, non-current", "lease_liabilities_non_current"], ["Borrowings, current", "borrowings_current"],
      ["Lease liabilities, current", "lease_liabilities_current"], ["Trade payables, MSME", "trade_payables_msme"],
      ["Trade payables, others", "trade_payables_others"], ["Total equity & liabilities", "total_equity_and_liabilities"],
    ],
    "Cash flow (outflows negative, as printed)": [
      ["Profit before tax (cash flow)", "cf_profit_before_tax"], ["Cash generated from operations", "cash_generated_from_operations"],
      ["Taxes paid", "taxes_paid"], ["Net cash from operating activities", "cash_from_operations"], ["Capex (PP&E and intangibles)", "capex"],
      ["Proceeds from sale of PP&E", "proceeds_from_ppe_sale"], ["Net cash from investing activities", "cash_from_investing"],
      ["Lease principal paid", "lease_principal_paid"], ["Lease interest paid", "lease_interest_paid"], ["Interest paid", "interest_paid"],
      ["Dividends paid", "dividends_paid"], ["Net cash from financing activities", "cash_from_financing"], ["Net change in cash", "cash_net_change"],
      ["Opening cash", "cash_opening"], ["Closing cash", "cash_closing"],
    ],
  };

  function context(result) {
    const basis = result.basis, P = result.panels[basis], R = result.ratios[basis], Y = P.years;
    return { basis, P, R, years: Y, y0: Y[0], y1: Y[Y.length - 1], yp: Y[Y.length - 2] };
  }
  const gv = (c, k, y) => (c.P.rows[k] && isNum(c.P.rows[k][y]) ? c.P.rows[k][y] : NaN);
  const rv = (c, k, y) => (c.R[k] && isNum(c.R[k][y]) ? c.R[k][y] : NaN);

  function kpis(c) {
    const { y1, yp } = c;
    return [
      [`Revenue ${y1}`, `₹${cr(gv(c, "revenue_from_operations", y1))} cr`, `${signPct(rv(c, "Revenue growth", y1))} vs ${yp}`],
      ["EBITDA margin", pc(rv(c, "EBITDA margin", y1)), `${signPp(rv(c, "EBITDA margin", y1) - rv(c, "EBITDA margin", yp))} vs ${yp}`],
      ["Return on equity", pc(rv(c, "ROE", y1)), `${signPp(rv(c, "ROE", y1) - rv(c, "ROE", yp))} vs ${yp}`],
      ["Net debt / EBITDA", xx(rv(c, "Net debt incl. leases / EBITDA", y1)), `incl. leases; ${xx(rv(c, "Net debt incl. leases / EBITDA", yp))} in ${yp}`],
    ];
  }
  const signPct = (v) => (isNum(v) ? `${v >= 0 ? "+" : "−"}${Math.abs(v * 100).toFixed(1)}%` : "–");
  const signPp = (v) => (isNum(v) ? `${v >= 0 ? "+" : "−"}${Math.abs(v * 100).toFixed(1)} pp` : "–");

  function observations(c) {
    const { y0, y1, years } = c;
    const n = +y1.slice(2) - +y0.slice(2);
    const r0 = gv(c, "revenue_from_operations", y0), r1 = gv(c, "revenue_from_operations", y1);
    const cagr = r0 > 0 && n ? (r1 / r0) ** (1 / n) - 1 : NaN;
    const g = years.map((y) => [y, rv(c, "Revenue growth", y)]).filter(([, v]) => isNum(v));
    const gmin = g.reduce((a, b) => (b[1] < a[1] ? b : a), g[0]), gmax = g.reduce((a, b) => (b[1] > a[1] ? b : a), g[0]);
    const em = years.map((y) => [y, rv(c, "EBITDA margin", y)]).filter(([, v]) => isNum(v));
    const peak = em.reduce((a, b) => (b[1] > a[1] ? b : a), em[0]);
    const roe = years.map((y) => [y, rv(c, "ROE", y)]).filter(([, v]) => isNum(v));
    const roce = years.map((y) => [y, rv(c, "ROCE (pre-tax)", y)]).filter(([, v]) => isNum(v));
    const cc = years.map((y) => rv(c, "CFO / EBITDA", y)).filter(isNum);
    const nd = rv(c, "Net debt excl. leases", y1);
    return {
      cagr,
      growth: [
        `Revenue rose from ₹${cr(r0)} cr in ${y0} to ₹${cr(r1)} cr in ${y1}, a ${pc(cagr)} compound annual rate.`,
        g.length ? `Annual growth ranged from ${pc(gmin[1])} (${gmin[0]}) to ${pc(gmax[1])} (${gmax[0]}).` : "",
      ].filter(Boolean),
      margins: [
        em.length ? `EBITDA margin peaked at ${pc(peak[1])} in ${peak[0]} and was ${pc(rv(c, "EBITDA margin", y1))} in ${y1}.` : "",
        `PAT margin moved from ${pc(rv(c, "PAT margin", y0))} in ${y0} to ${pc(rv(c, "PAT margin", y1))} in ${y1}.`,
      ].filter(Boolean),
      returns: roe.length && roce.length ? [`ROE moved from ${pc(roe[0][1])} in ${roe[0][0]} to ${pc(roe[roe.length - 1][1])} in ${y1}; pre-tax ROCE from ${pc(roce[0][1])} to ${pc(roce[roce.length - 1][1])}.`] : [],
      cash: [
        cc.length ? `Operating cash flow was ${xx(rv(c, "CFO / EBITDA", y1))} EBITDA in ${y1} (range ${xx(Math.min(...cc))}–${xx(Math.max(...cc))}).` : "",
        `Free cash flow after lease payments was ₹${cr(rv(c, "FCF after leases", y1))} cr in ${y1}; capex was ${pc(rv(c, "Capex / revenue", y1))} of revenue.`,
      ].filter(Boolean),
      balance: [
        (isNum(nd) && nd < 0 ? `Excluding leases the company had net cash of ₹${cr(-nd)} cr in ${y1}` : `Net debt excluding leases was ₹${cr(nd)} cr in ${y1}`) +
          `; including lease liabilities, net debt was ₹${cr(rv(c, "Net debt incl. leases", y1))} cr.`,
        `Receivable days were ${rv(c, "Receivable days", y1).toFixed(0)} in ${y1} versus ${rv(c, "Receivable days", y0).toFixed(0)} in ${y0}.`,
      ],
    };
  }

  function quality(result) {
    const f = result.findings, pending = result.items.filter((i) => i.status === "Pending");
    return {
      checks: f.length, passed: f.filter((x) => x.severity === "info").length, errors: f.filter((x) => x.severity === "error").length,
      values: result.obs.length, pages: new Set(result.sources.map((s) => `${s.docIdx}:${s.page}`)).size, pending,
      status: pending.length ? `PAUSED: ${pending.length} review item(s) pending` : "APPROVED",
    };
  }

  function valuationSummary(result, inputs) {
    const a = inputs || result.valuation;
    if (!a) return null;
    const base = ER.dcf(a);
    const sc = ["bear", "base", "bull"].map((s) => [s, ER.dcf(ER.scenario(a, s, ER.RULES.VALUATION)).perShare]);
    return { a, base, sc, sens: ER.sensitivity(a), implied: isNum(a.price) ? ER.impliedGrowth(a, a.price) : NaN };
  }

  // ---------------------------------------------------------------- Excel
  const XL = {
    font: (o = {}) => ({ name: "Arial", size: 10, color: { argb: "FF" + (o.color || "000000") }, bold: !!o.bold, italic: !!o.italic }),
    fill: (hex) => ({ type: "pattern", pattern: "solid", fgColor: { argb: "FF" + hex } }),
    NUM: '#,##0.00;(#,##0.00);"-"', PCT: '0.0%;(0.0%);"-"', DAYS: '0.0;(0.0);"-"', MULT: '0.00"x";(0.00"x");"-"',
  };
  const colL = (n) => { let s = ""; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };

  function header(ws, row, values, widths) {
    values.forEach((v, i) => {
      const c = ws.getCell(row, i + 1);
      c.value = v;
      c.font = XL.font({ bold: true, color: "FFFFFF" });
      c.fill = XL.fill(INK);
      c.alignment = { horizontal: i ? "center" : "left", vertical: "middle", wrapText: true };
    });
    if (widths) widths.forEach((w, i) => (ws.getColumn(i + 1).width = w));
  }

  function table(ws, rows, cols, widths, start = 1) {
    header(ws, start, cols.map((c) => c[0]), widths);
    rows.forEach((r, i) => cols.forEach(([, get, fmt], j) => {
      const c = ws.getCell(start + 1 + i, j + 1);
      let v = get(r);
      if (typeof v === "number" && !isFinite(v)) v = null;
      c.value = v === undefined ? null : v;
      c.font = XL.font();
      if (fmt) c.numFmt = fmt;
    }));
    ws.views = [{ state: "frozen", ySplit: start }];
    ws.autoFilter = { from: { row: start, column: 1 }, to: { row: start + rows.length, column: cols.length } };
  }

  const DERIVED = [
    ["Total equity", "d_total_equity", "{equity_share_capital}+{other_equity}+{non_controlling_interest}", XL.NUM],
    ["Borrowings (total)", "d_borrowings", "{borrowings_current}+{borrowings_non_current}", XL.NUM],
    ["Lease liabilities (total)", "d_lease_liabilities", "{lease_liabilities_current}+{lease_liabilities_non_current}", XL.NUM],
    ["Cash + liquid investments", "d_cash_liquid", "{cash_and_equivalents}+{current_investments}+{other_bank_balances}", XL.NUM],
    ["Trade payables (total)", "d_trade_payables", "{trade_payables_msme}+{trade_payables_others}", XL.NUM],
    ["EBITDA (post-Ind AS 116; recurring exceptional items included)", "d_ebitda", "{total_income}-{total_expenses}+{finance_costs}+{depreciation_amortisation}-{other_income}+{d_exc_rec}", XL.NUM],
    ["EBIT", "d_ebit", "{d_ebitda}-{depreciation_amortisation}", XL.NUM],
    ["Effective tax rate", "d_etr", 'IFERROR({tax_expense}/{profit_before_tax},"")', XL.PCT],
    ["FCF before leases (CFO + capex)", "d_fcf_pre", "{cash_from_operations}+{capex}", XL.NUM],
    ["FCF after leases", "d_fcf_post", "{d_fcf_pre}+{lease_principal_paid}+{lease_interest_paid}", XL.NUM],
  ];
  const RATIOS_XL = [
    ["Revenue growth", "{revenue_from_operations}/{revenue_from_operations@p}-1", XL.PCT],
    ["EBITDA margin", "{d_ebitda}/{revenue_from_operations}", XL.PCT],
    ["EBIT margin", "{d_ebit}/{revenue_from_operations}", XL.PCT],
    ["PAT margin", "{profit_after_tax}/{revenue_from_operations}", XL.PCT],
    ["Effective tax rate", "{tax_expense}/{profit_before_tax}", XL.PCT],
    ["ROE", "{profit_after_tax}/AVERAGE({d_total_equity},{d_total_equity@p})", XL.PCT],
    ["ROCE (pre-tax)", "{d_ebit}/AVERAGE({d_total_equity}+{d_borrowings}+{d_lease_liabilities},{d_total_equity@p}+{d_borrowings@p}+{d_lease_liabilities@p})", XL.PCT],
    ["Receivable days", "{trade_receivables}/{revenue_from_operations}*365", XL.DAYS],
    ["Capex / revenue", "-{capex}/{revenue_from_operations}", XL.PCT],
    ["CFO / EBITDA", "{cash_from_operations}/{d_ebitda}", XL.MULT],
    ["FCF after leases", "{d_fcf_post}", XL.NUM],
    ["Net debt excl. leases", "{d_borrowings}-{d_cash_liquid}", XL.NUM],
    ["Net debt incl. leases", "{d_borrowings}-{d_cash_liquid}+{d_lease_liabilities}", XL.NUM],
    ["Net debt incl. leases / EBITDA", "({d_borrowings}-{d_cash_liquid}+{d_lease_liabilities})/{d_ebitda}", XL.MULT],
    ["Interest cover", "{d_ebit}/{finance_costs}", XL.MULT],
    ["Dividend payout", "-{dividends_paid}/{profit_after_tax}", XL.PCT],
  ];

  function fillTemplate(tpl, rows, col, firstCol, sheet = "") {
    let out = tpl;
    const re = /\{([a-z_0-9]+)(@p)?\}/g;
    let m, missingPrev = false;
    const reps = [];
    while ((m = re.exec(tpl))) {
      const c = m[2] ? col - 1 : col;
      if (c < firstCol) { missingPrev = true; break; }
      reps.push([m[0], m[1] in rows ? `${sheet}${colL(c)}${rows[m[1]]}` : "0"]);
    }
    if (missingPrev) return null;
    for (const [a, b] of reps) out = out.split(a).join(b);
    return out;
  }

  function statementSheet(wb, result, basis) {
    const P = result.panels[basis];
    const name = cap1(basis);
    const ws = wb.addWorksheet(name);
    const Y = P.years, first = 3;
    ws.getCell("A1").value = `${name} financial statements (₹ crore, as reported unless marked derived)`;
    ws.getCell("A1").font = XL.font({ bold: true });
    ws.getCell("A1").font = { ...XL.font({ bold: true }), size: 12 };
    ws.getCell("A2").value = "Blue = extracted from the PDF (the cell note gives the page and the printed line). Black = formula. Blank = not reported / nil.";
    ws.getCell("A2").font = { ...XL.font({ color: GREY }), size: 9 };
    header(ws, 4, ["Line item", "Metric key", ...Y], [44, 30, ...Y.map(() => 13)]);
    const src = new Map(result.sources.filter((s) => s.basis === basis).map((s) => [`${s.metric}|${s.fy}`, s]));
    const rows = {};
    let r = 5;
    const section = (title) => {
      ws.getCell(r, 1).value = title;
      ws.getCell(r, 1).font = XL.font({ bold: true });
      for (let c = 1; c < first + Y.length; c++) ws.getCell(r, c).fill = XL.fill("EDEDEA");
      r++;
    };
    for (const [sec, list] of Object.entries(STATEMENT_ROWS)) {
      section(sec);
      for (const [label, key] of list) {
        if (!P.rows[key]) continue;
        ws.getCell(r, 1).value = label;
        ws.getCell(r, 1).font = XL.font();
        ws.getCell(r, 2).value = key;
        ws.getCell(r, 2).font = { ...XL.font({ color: "808080" }), size: 8 };
        Y.forEach((fy, j) => {
          const v = P.rows[key][fy];
          if (!isNum(v)) return;
          const c = ws.getCell(r, first + j);
          c.value = v;
          c.font = XL.font({ color: "0000FF" });
          c.numFmt = key === "eps_basic_diluted" ? "0.00" : XL.NUM;
          const s = src.get(`${key}|${fy}`);
          if (s) c.note = `${s.doc} p.${s.page} (${s.kind}); as printed: ${nIN2.format(s.value)} ${s.unit}\n${s.excerpt.slice(0, 150)}`;
        });
        rows[key] = r++;
      }
      r++;
    }
    section("Derived (calculated)");
    // Decision input: exceptional items the review decided are recurring (added to operating costs).
    rows.d_exc_rec = r;
    ws.getCell(r, 1).value = "Exceptional items treated as recurring (from decisions)";
    ws.getCell(r, 1).font = XL.font();
    ws.getCell(r, 2).value = "d_exc_rec";
    ws.getCell(r, 2).font = { ...XL.font({ color: "808080" }), size: 8 };
    Y.forEach((fy, j) => {
      const v = (P.rows.d_exceptional_in_ebitda || {})[fy];
      const c = ws.getCell(r, first + j);
      c.value = isNum(v) ? v : 0;
      c.font = XL.font({ color: "0000FF" });
      c.numFmt = XL.NUM;
      if (isNum(v)) c.note = "Exceptional item decided 'Recurring' in the Review sheet; counted as an operating cost in EBITDA.";
    });
    r++;
    for (const [label, key, tpl, fmt] of DERIVED) {
      rows[key] = r;
      ws.getCell(r, 1).value = label;
      ws.getCell(r, 1).font = XL.font();
      ws.getCell(r, 2).value = key;
      ws.getCell(r, 2).font = { ...XL.font({ color: "808080" }), size: 8 };
      Y.forEach((_, j) => {
        const c = ws.getCell(r, first + j);
        c.value = { formula: fillTemplate(tpl, rows, first + j, first) };
        c.font = XL.font();
        c.numFmt = fmt;
      });
      r++;
    }
    ws.views = [{ state: "frozen", xSplit: 2, ySplit: 4 }];
    return { name, rows, years: Y };
  }

  function ratioSheet(wb, basis, st) {
    const ws = wb.addWorksheet(`${cap1(basis)}_Ratios`);
    const src = `'${st.name}'!`, Y = st.years;
    ws.getCell("A1").value = `${cap1(basis)} ratios (live formulas linked to the ${basis} statements sheet)`;
    ws.getCell("A1").font = { ...XL.font({ bold: true }), size: 12 };
    const defs = Object.fromEntries(ER.RATIO_DEFS.map(([n, , d]) => [n, d]));
    header(ws, 3, ["Ratio", ...Y, "Definition"], [34, ...Y.map(() => 12), 90]);
    RATIOS_XL.forEach(([name, tpl, fmt], i) => {
      const r = 4 + i;
      ws.getCell(r, 1).value = name;
      ws.getCell(r, 1).font = XL.font();
      Y.forEach((_, j) => {
        const f = fillTemplate(tpl, st.rows, 3 + j, 3, src);
        if (f === null) return;
        const c = ws.getCell(r, 2 + j);
        c.value = { formula: `IFERROR(${f},"")` };
        c.font = XL.font({ color: "008000" });
        c.numFmt = fmt;
      });
      const d = ws.getCell(r, 2 + Y.length);
      d.value = defs[name] || "";
      d.font = { ...XL.font(), size: 9 };
      d.alignment = { wrapText: true };
    });
    ws.views = [{ state: "frozen", xSplit: 1, ySplit: 3 }];
  }

  function valuationSheet(wb, result, st, a) {
    const ws = wb.addWorksheet("Valuation");
    const Y = st.years, revRef = `'${st.name}'!${colL(3 + Y.length - 1)}${st.rows.revenue_from_operations}`;
    ws.getColumn(1).width = 44; ws.getColumn(2).width = 16;
    for (let c = 3; c <= 8; c++) ws.getColumn(c).width = 14;
    ws.getColumn(9).width = 60;
    const put = (addr, v, o = {}) => {
      const c = ws.getCell(addr);
      c.value = v;
      c.font = XL.font(o);
      if (o.fmt) c.numFmt = o.fmt;
      if (o.fill) c.fill = XL.fill(o.fill);
      return c;
    };
    put("A1", "Illustrative DCF valuation (₹ crore unless stated)", { bold: true });
    ws.getCell("A1").font = { ...XL.font({ bold: true }), size: 12 };
    put("A2", "Blue cells on yellow are assumptions: change them and the whole sheet recalculates. This is a calculator, not a recommendation.", { color: GREY });
    put("A4", "Assumption", { bold: true }); put("B4", "Value", { bold: true }); put("I4", "Where it comes from", { bold: true });
    const inputs = [
      ["Base year revenue", { formula: revRef }, XL.NUM, `Revenue from operations, ${a.baseYear} (linked to the ${st.name} sheet)`, "008000"],
      ["Revenue growth per year", a.growth, XL.PCT, "Default: revenue CAGR over the last three years"],
      ["Operating cash margin after leases", a.opMargin, XL.PCT, "EBITDA minus lease principal and interest paid, / revenue; 3-year average"],
      ["Depreciation of owned assets (% revenue)", a.depPct, XL.PCT, "D&A minus lease principal repaid (proxy for right-of-use depreciation); 3-year average"],
      ["Capex (% revenue)", a.capexPct, XL.PCT, "Payments for PP&E and intangibles; 3-year average"],
      ["Net working capital (% revenue)", a.nwcPct, XL.PCT, "Receivables + inventories - trade payables, latest year"],
      ["Tax rate", a.taxRate, XL.PCT, "Effective tax rate, 3-year average (bounded 15–35%)"],
      ["Discount rate (WACC)", a.wacc, XL.PCT, "Placeholder: set your own"],
      ["Terminal growth", a.terminalGrowth, XL.PCT, "Placeholder: must be below the discount rate"],
      ["Net cash excl. leases", a.netCash, XL.NUM, `Cash + liquid investments - borrowings, ${a.baseYear}. Leases are already in the cash flows`],
      ["Shares outstanding (crore)", a.shares, "0.0000", "Profit for the year / EPS"],
      ["Current share price (₹)", isNum(a.price) ? a.price : null, XL.NUM, "Optional: enter today's price"],
    ];
    inputs.forEach(([label, v, fmt, note, color], i) => {
      const r = 5 + i;
      put(`A${r}`, label);
      const c = put(`B${r}`, v, { color: color || "0000FF", fmt, fill: color ? null : "FFFF00" });
      if (!color) c.note = note;
      put(`I${r}`, note, { color: GREY });
    });
    // rows: B5 rev, B6 g, B7 margin, B8 dep, B9 capex, B10 nwc, B11 tax, B12 wacc, B13 tg, B14 netcash, B15 shares, B16 price
    const yrs = Array.from({ length: a.years }, (_, i) => `FY${+String(a.baseYear).slice(2) + i + 1}`);
    const cols = yrs.map((_, i) => colL(3 + i)), last = cols[cols.length - 1];
    put("A18", "Forecast", { bold: true }); put("B18", a.baseYear, { bold: true });
    yrs.forEach((y, i) => put(`${cols[i]}18`, y, { bold: true }));
    put("A19", "Year number", { color: GREY });
    cols.forEach((c, i) => put(`${c}19`, i + 1, { color: GREY }));
    const lines = [
      [20, "Revenue", (c, p) => `${p}20*(1+$B$6)`],
      [21, "Operating cash profit after leases", (c) => `${c}20*$B$7`],
      [22, "Depreciation of owned assets", (c) => `${c}20*$B$8`],
      [23, "EBIT", (c) => `${c}21-${c}22`],
      [24, "Tax", (c) => `MAX(0,${c}23)*$B$11`],
      [25, "Capex", (c) => `${c}20*$B$9`],
      [26, "Increase in working capital", (c, p) => `(${c}20-${p}20)*$B$10`],
      [27, "Free cash flow to firm", (c) => `${c}23-${c}24+${c}22-${c}25-${c}26`],
      [28, "Discount factor", (c) => `1/(1+$B$12)^${c}19`],
      [29, "Present value", (c) => `${c}27*${c}28`],
    ];
    put("B20", { formula: "$B$5" }, { fmt: XL.NUM });
    for (const [r, label, f] of lines) {
      put(`A${r}`, label, { bold: r === 27 });
      cols.forEach((c, i) => put(`${c}${r}`, { formula: f(c, i ? cols[i - 1] : "B") }, { fmt: r === 28 ? "0.0000" : XL.NUM, bold: r === 27 }));
    }
    const out = [
      [31, "Sum of present values", `SUM(C29:${last}29)`, XL.NUM],
      [32, "Terminal value", `${last}27*(1+$B$13)/($B$12-$B$13)`, XL.NUM],
      [33, "Present value of terminal value", `B32*${last}28`, XL.NUM],
      [34, "Enterprise value", "B31+B33", XL.NUM],
      [35, "Equity value", "B34+$B$14", XL.NUM],
      [36, "Value per share (₹)", 'IFERROR(B35/$B$15,"")', XL.NUM],
      [37, "Difference vs current price", 'IF($B$16="","",B36/$B$16-1)', XL.PCT],
      [38, "Terminal value share of enterprise value", "B33/B34", XL.PCT],
    ];
    for (const [r, label, f, fmt] of out) { put(`A${r}`, label, { bold: r === 36 }); put(`B${r}`, { formula: f }, { fmt, bold: r === 36 }); }
    put("A40", "Value per share (₹): discount rate down, terminal growth across", { bold: true });
    const dg = [-0.02, -0.01, 0, 0.01, 0.02], dw = [-0.02, -0.01, 0, 0.01, 0.02];
    dg.forEach((d, j) => put(`${colL(3 + j)}41`, { formula: `$B$13${d < 0 ? "-" : "+"}${Math.abs(d)}` }, { fmt: XL.PCT, bold: true }));
    dw.forEach((d, i) => {
      const r = 42 + i;
      put(`B${r}`, { formula: `$B$12${d < 0 ? "-" : "+"}${Math.abs(d)}` }, { fmt: XL.PCT, bold: true });
      dg.forEach((_, j) => {
        const c = colL(3 + j);
        put(`${c}${r}`, { formula: `IFERROR((SUMPRODUCT($C$27:$${last}$27,1/(1+$B${r})^$C$19:$${last}$19)+$${last}$27*(1+${c}$41)/($B${r}-${c}$41)/(1+$B${r})^$${last}$19+$B$14)/$B$15,"")` },
          { fmt: XL.NUM, fill: i === 2 && j === 2 ? "EDEDEA" : null });
      });
    });
    const vs = valuationSummary(result, a);
    put("A48", "Scenarios (value per share, ₹)", { bold: true });
    const S = ER.RULES.VALUATION.scenarios;
    vs.sc.forEach(([s, v], i) => {
      put(`A${49 + i}`, `${cap1(s)}: growth ${signPp(S[s].growth)}, margin ${signPp(S[s].margin)}, WACC ${signPp(S[s].wacc)}`);
      const c = put(`B${49 + i}`, isNum(v) ? v : null, { fmt: XL.NUM });
      c.note = "Computed in the app at export time from the assumptions above plus the scenario changes.";
    });
    put("A53", "Lease treatment: cash flows are after lease payments, so lease liabilities are not deducted again.", { color: GREY });
    ws.views = [{ state: "frozen", ySplit: 4 }];
  }

  async function buildExcel(result, { ExcelJS, JSZip, company, files = [], valuation, version = "v2" }) {
    const wb = new ExcelJS.Workbook();
    wb.creator = "Equity Research Desk";
    wb.calcProperties.fullCalcOnLoad = true;
    const cover = wb.addWorksheet("Cover");
    const review = wb.addWorksheet("Review");
    const order = [result.basis, ...result.bases.filter((b) => b !== result.basis)];
    let primary = null;
    for (const b of order) {
      const st = statementSheet(wb, result, b);
      ratioSheet(wb, b, st);
      if (b === result.basis) primary = st;
    }

    const qs = wb.addWorksheet("Quality");
    qs.getCell("A1").value = "Earnings quality and red flags (thresholds from the decision rules)";
    qs.getCell("A1").font = { ...XL.font({ bold: true }), size: 12 };
    table(qs, result.quality, [["Check", (q) => q.title], ["Status", (q) => q.status.toUpperCase()], ["Value", (q) => q.value],
      ["What it measures", (q) => q.detail], ["Why it matters", (q) => q.why]], [30, 10, 26, 60, 80], 3);
    result.quality.forEach((q, i) => {
      const c = qs.getCell(4 + i, 2);
      c.fill = XL.fill({ pass: "D9F2E6", watch: "FFF1C2", flag: "FBD5DA", na: "EEEEEE" }[q.status]);
      c.font = XL.font({ bold: true });
    });

    const a = valuation || result.valuation;
    if (a && primary) valuationSheet(wb, result, primary, a);

    const vs = wb.addWorksheet("Validation");
    table(vs, result.findings, [["Fiscal year", (f) => f.fy], ["Basis", (f) => f.basis], ["Rule", (f) => f.rule], ["Severity", (f) => f.severity],
      ["Message", (f) => f.message], ["Needs review", (f) => (f.needsReview ? "yes" : "")]], [11, 14, 16, 10, 100, 12]);

    const gs = wb.addWorksheet("Gold_Check");
    const gold = goldSample(result.sources);
    gs.getCell("A1").value = "Check each value against the PDF page shown. Type the figure as printed in column G (yellow); column H compares.";
    gs.getCell("A1").font = { ...XL.font({ color: GREY }), size: 9 };
    table(gs, gold, [["Fiscal year", (s) => s.fy], ["Basis", (s) => s.basis], ["Metric", (s) => s.metric], ["Document", (s) => s.doc],
      ["PDF page", (s) => s.page], ["Line as extracted", (s) => s.excerpt], ["Extracted (as printed)", (s) => s.value, "#,##0.00"],
      ["Your value from PDF", () => null], ["Match", () => null]], [12, 13, 28, 22, 9, 70, 16, 16, 12], 3);
    gold.forEach((_, i) => {
      const r = 4 + i;
      gs.getCell(r, 8).fill = XL.fill("FFFF00");
      gs.getCell(r, 8).numFmt = "#,##0.00";
      gs.getCell(r, 9).value = { formula: `IF(H${r}="","",IF(ABS(H${r}-G${r})<0.5,"OK","MISMATCH"))` };
    });

    const srcs = [...result.sources].sort((x, y) => (x.basis + x.stmt + x.metric + x.fy).localeCompare(y.basis + y.stmt + y.metric + y.fy));
    table(wb.addWorksheet("Source_Log"), srcs, [["Basis", (s) => s.basis], ["Fiscal year", (s) => s.fy], ["Statement", (s) => s.stmt],
      ["Metric", (s) => s.metric], ["Printed label", (s) => s.label], ["Value as printed", (s) => s.value, "#,##0.00"], ["Unit", (s) => s.unit],
      ["Document", (s) => s.doc], ["PDF page", (s) => s.page], ["Source", (s) => s.kind], ["Confidence", (s) => s.conf], ["Printed line", (s) => s.excerpt]],
    [13, 10, 15, 28, 40, 14, 8, 22, 8, 15, 10, 80]);
    table(wb.addWorksheet("Raw_Extraction"), result.obs, [["Document", (o) => o.doc], ["PDF page", (o) => o.page], ["Statement", (o) => o.stmt],
      ["Basis", (o) => o.basis], ["Fiscal year", (o) => o.fy], ["Printed label", (o) => o.label], ["Metric", (o) => o.metric || ""],
      ["Value as printed", (o) => o.value, "#,##0.00"], ["Unit", (o) => o.unit], ["Section", (o) => o.section], ["Confidence", (o) => o.conf]],
    [22, 8, 15, 13, 10, 50, 28, 14, 8, 22, 10]);

    // Review sheet
    review.getCell("A1").value = `Review items. 'Auto-approved' = settled by decision policy ${result.policy.version} (rule in the note). 'Pending' needs a person: choose Approved or Rejected.`;
    review.getCell("A1").font = XL.font({ bold: true });
    header(review, 3, ["#", "Item", "Detail", "Options", "Status", "Decision", "Reasoning / reviewer note"], [5, 36, 70, 28, 15, 18, 80]);
    result.items.forEach((it, i) => {
      const r = 4 + i;
      [i + 1, it.item, it.detail, it.options, it.status, it.decision, it.note].forEach((v, j) => {
        const c = review.getCell(r, j + 1);
        c.value = v;
        c.font = XL.font();
        c.alignment = { wrapText: true, vertical: "top" };
      });
      review.getCell(r, 5).dataValidation = { type: "list", allowBlank: false, formulae: ['"Pending,Auto-approved,Approved,Rejected"'] };
      if (it.status === "Pending") for (const j of [5, 6, 7]) review.getCell(r, j).fill = XL.fill("FFFF00");
    });
    review.views = [{ state: "frozen", ySplit: 3 }];
    const last = Math.max(4, 3 + result.items.length);

    const q = quality(result);
    const info = [
      ["Company", company], ["Source files", files.join(", ")], ["Prepared", new Date().toLocaleString("en-IN")], ["Model", `Equity Research Desk ${version}`],
      ["Units", "₹ crore (converted from the unit printed in each report; EPS in ₹)"], ["Primary basis", cap1(result.basis)],
      ["Fiscal years", result.panels[result.basis].years.join(", ")],
      ["Validation checks", `${q.checks} run; ${q.passed} passed; ${q.errors} failed`],
      ["Decision policy", `${result.policy.version}: ${result.policy.source}`],
      ["Review items pending", { formula: `COUNTIF(Review!E4:E${last},"Pending")` }],
      ["Review gate", { formula: `IF(COUNTIF(Review!E4:E${last},"Pending")=0,"APPROVED for analysis","PAUSED - review pending")` }],
      ["Scope", "Historical analysis with an illustrative valuation calculator. No buy or sell recommendation."],
      ["Sheets", "Review · statements and ratios per basis · Quality · Valuation · Validation · Gold_Check · Source_Log · Raw_Extraction"],
    ];
    cover.getCell("A1").value = `${company}: historical analysis pack`;
    cover.getCell("A1").font = { ...XL.font({ bold: true }), size: 16 };
    info.forEach(([k, v], i) => {
      cover.getCell(3 + i, 1).value = k;
      cover.getCell(3 + i, 1).font = XL.font({ bold: true });
      const c = cover.getCell(3 + i, 2);
      c.value = v;
      c.font = XL.font();
      c.alignment = { wrapText: true, vertical: "top" };
    });
    cover.getColumn(1).width = 24;
    cover.getColumn(2).width = 110;
    const raw = await wb.xlsx.writeBuffer();
    const Z = JSZip || root.JSZip;
    return Z ? repackZip(raw, Z, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet") : raw;
  }

  const GOLD = ["revenue_from_operations", "total_expenses", "profit_before_tax", "profit_after_tax", "total_assets", "other_equity",
    "trade_receivables", "cash_and_equivalents", "cash_from_operations", "capex"];
  function goldSample(sources) {
    const out = [];
    GOLD.forEach((metric, i) => {
      const g = sources.filter((s) => s.metric === metric).sort((a, b) => (a.fy + a.basis).localeCompare(b.fy + b.basis));
      if (!g.length) return;
      const idx = [...new Set([0, 1, 2].map((j) => (i + 3 * j) % g.length))].sort((a, b) => a - b);
      idx.forEach((k) => out.push(g[k]));
    });
    return out;
  }

  // ---------------------------------------------------------------- PDF (A4, vector charts)
  const rgb = (hex) => [parseInt(hex.slice(0, 2), 16), parseInt(hex.slice(2, 4), 16), parseInt(hex.slice(4, 6), 16)];
  const pdfTxt = (s) => String(s).replace(/₹/g, "Rs ").replace(/−/g, "-").replace(/[“”]/g, '"').replace(/[‘’]/g, "'");

  function niceTicks(lo, hi, n = 4) {
    if (lo === hi) { hi = lo + 1; }
    const span = hi - lo, step0 = span / n, mag = 10 ** Math.floor(Math.log10(step0));
    const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= step0) || mag * 10;
    const a = Math.floor(lo / step) * step, b = Math.ceil(hi / step) * step;
    const t = [];
    for (let v = a; v <= b + step / 2; v += step) t.push(Math.round(v / step) * step);
    return t;
  }

  function pdfChart(doc, { x, y, w, h, title, cats, series, kind, fmt }) {
    doc.setFont("helvetica", "bold"); doc.setFontSize(10); doc.setTextColor(...rgb(INK));
    doc.text(pdfTxt(title), x, y);
    const legendY = y + 5;
    let lx = x;
    doc.setFont("helvetica", "normal"); doc.setFontSize(8);
    if (series.length > 1) series.forEach((s, i) => {
      doc.setFillColor(...rgb(SERIES[i])); doc.rect(lx, legendY - 2.4, 3, 3, "F");
      doc.setTextColor(...rgb(GREY)); doc.text(pdfTxt(s.name), lx + 4.5, legendY);
      lx += 8 + doc.getTextWidth(pdfTxt(s.name));
    });
    const top = y + 9, bottom = y + h - 6, left = x + 14, right = x + w;
    const vals = series.flatMap((s) => s.values).filter(isNum);
    const ticks = niceTicks(Math.min(0, ...vals), Math.max(0, ...vals));
    const lo = ticks[0], hi = ticks[ticks.length - 1];
    const yy = (v) => bottom - ((v - lo) / (hi - lo)) * (bottom - top);
    doc.setDrawColor(...rgb("E6E6E6")); doc.setLineWidth(0.2);
    ticks.forEach((t) => {
      doc.line(left, yy(t), right, yy(t));
      doc.setTextColor(...rgb(GREY)); doc.setFontSize(7);
      doc.text(fmt(t), left - 2, yy(t) + 1, { align: "right" });
    });
    if (lo < 0) { doc.setDrawColor(...rgb("9A9A9A")); doc.line(left, yy(0), right, yy(0)); }
    const band = (right - left) / cats.length;
    cats.forEach((c, i) => { doc.setTextColor(...rgb(GREY)); doc.setFontSize(7); doc.text(c, left + band * (i + 0.5), bottom + 4, { align: "center" }); });
    if (kind === "bar") {
      const bw = (band * 0.62) / series.length;
      series.forEach((s, k) => s.values.forEach((v, i) => {
        if (!isNum(v)) return;
        const bx = left + band * i + band * 0.19 + k * bw, y0 = yy(0), y1 = yy(v);
        doc.setFillColor(...rgb(SERIES[k]));
        doc.rect(bx, Math.min(y0, y1), bw * 0.9, Math.abs(y1 - y0), "F");
      }));
    } else {
      series.forEach((s, k) => {
        doc.setDrawColor(...rgb(SERIES[k])); doc.setLineWidth(0.6);
        let prev = null;
        s.values.forEach((v, i) => {
          if (!isNum(v)) { prev = null; return; }
          const px = left + band * (i + 0.5), py = yy(v);
          if (prev) doc.line(prev[0], prev[1], px, py);
          prev = [px, py];
        });
        s.values.forEach((v, i) => { if (isNum(v)) { doc.setFillColor(...rgb(SERIES[k])); doc.circle(left + band * (i + 0.5), yy(v), 0.9, "F"); } });
        const li = s.values.map(isNum).lastIndexOf(true);
        if (li >= 0) { doc.setTextColor(...rgb(SERIES[k])); doc.setFontSize(7); doc.setFont("helvetica", "bold");
          doc.text(fmt(s.values[li], true), left + band * (li + 0.5) + 2, yy(s.values[li]) - 1.5 + k * 3.2); doc.setFont("helvetica", "normal"); }
      });
    }
  }

  function buildPdf(result, { jsPDF, company, files = [], valuation }) {
    const doc = new jsPDF({ unit: "mm", format: "a4" });
    const c = context(result), obs = observations(c), q = quality(result), Y = c.years;
    const W = 210, M = 16;
    let pageNo = 1;
    const footer = () => {
      doc.setFont("helvetica", "normal"); doc.setFontSize(7.5); doc.setTextColor(...rgb(GREY));
      doc.text(pdfTxt(`${company} · ${Y[0]}–${c.y1} · ${cap1(c.basis)} · Rs crore · Review: ${q.pending.length ? "paused" : "approved"}`), M, 289);
      doc.text(`${pageNo}`, W - M, 289, { align: "right" });
    };
    const newPage = () => { footer(); doc.addPage(); pageNo++; doc.setDrawColor(...rgb(INK)); doc.setLineWidth(1.2); doc.line(M, 12, W - M, 12); };
    const h2 = (t, y) => { doc.setFont("helvetica", "bold"); doc.setFontSize(13); doc.setTextColor(...rgb(INK)); doc.text(pdfTxt(t), M, y); };
    const para = (t, y, size = 9.5, color = INK, width = W - 2 * M) => {
      doc.setFont("helvetica", "normal"); doc.setFontSize(size); doc.setTextColor(...rgb(color));
      const lines = doc.splitTextToSize(pdfTxt(t), width);
      doc.text(lines, M, y);
      return y + lines.length * size * 0.42;
    };
    const bullets = (items, y) => { for (const t of items) { doc.setFillColor(...rgb(RED)); doc.rect(M, y - 2.2, 1.6, 1.6, "F");
      doc.setFont("helvetica", "normal"); doc.setFontSize(9.5); doc.setTextColor(...rgb(INK));
      const l = doc.splitTextToSize(pdfTxt(t), W - 2 * M - 5); doc.text(l, M + 5, y); y += l.length * 4.1 + 1.6; } return y; };
    const auto = (opts) => doc.autoTable({ theme: "plain", margin: { left: M, right: M }, styles: { font: "helvetica", fontSize: 7.8, cellPadding: 1.2, textColor: rgb(INK) },
      headStyles: { fontStyle: "bold", textColor: rgb(GREY), lineWidth: { bottom: 0.3 }, lineColor: rgb(INK) },
      bodyStyles: { lineWidth: { bottom: 0.1 }, lineColor: rgb(RULE) }, ...opts });

    // page 1: summary
    doc.setDrawColor(...rgb(INK)); doc.setLineWidth(1.6); doc.line(M, 12, W - M, 12);
    doc.setFont("helvetica", "bold"); doc.setFontSize(24); doc.setTextColor(...rgb(INK)); doc.text(pdfTxt(company), M, 26);
    doc.setFont("helvetica", "normal"); doc.setFontSize(9.5); doc.setTextColor(...rgb(GREY));
    doc.text(pdfTxt(`Historical financial analysis, ${Y[0]}–${c.y1} · ${cap1(c.basis)} statements · prepared ${new Date().toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}`), M, 32);
    const K = kpis(c), kw = (W - 2 * M) / 4;
    K.forEach(([l, v, d], i) => {
      const x = M + i * kw;
      doc.setFont("helvetica", "bold"); doc.setFontSize(19); doc.setTextColor(...rgb(i === 0 ? RED : INK)); doc.text(pdfTxt(v), x, 46);
      doc.setFont("helvetica", "normal"); doc.setFontSize(8.5); doc.setTextColor(...rgb(INK)); doc.text(pdfTxt(l), x, 52);
      doc.setFontSize(7.5); doc.setTextColor(...rgb(GREY)); doc.text(pdfTxt(d), x, 56.5);
    });
    doc.setDrawColor(...rgb(RULE)); doc.setLineWidth(0.3); doc.line(M, 62, W - M, 62);
    h2("Key observations", 71);
    let y = bullets([...obs.growth, ...obs.margins, ...obs.returns, ...obs.cash, ...obs.balance], 79);
    y = para(`Data quality: ${q.values.toLocaleString("en-IN")} values extracted from ${q.pages} statement pages; ${q.passed} of ${q.checks} accounting checks passed, ${q.errors} failed. Review status: ${q.status}.`, y + 2, 8, GREY);
    pdfChart(doc, { x: M, y: y + 8, w: W - 2 * M, h: 70, title: "Revenue and EBITDA (Rs crore)", cats: Y, kind: "bar",
      series: [{ name: "Revenue", values: Y.map((yy) => gv(c, "revenue_from_operations", yy)) }, { name: "EBITDA", values: Y.map((yy) => gv(c, "d_ebitda", yy)) }],
      fmt: (v) => nIN0.format(v) });

    // page 2: charts
    newPage();
    h2("Performance", 22);
    const pctF = (v, end) => `${(v * 100).toFixed(end ? 1 : 0)}%`;
    pdfChart(doc, { x: M, y: 32, w: W - 2 * M, h: 76, title: "Margins", cats: Y, kind: "line", fmt: pctF,
      series: ["EBITDA margin", "EBIT margin", "PAT margin"].map((n) => ({ name: n, values: Y.map((yy) => rv(c, n, yy)) })) });
    pdfChart(doc, { x: M, y: 118, w: W - 2 * M, h: 76, title: "Returns on capital", cats: Y, kind: "line", fmt: pctF,
      series: ["ROE", "ROCE (pre-tax)"].map((n) => ({ name: n, values: Y.map((yy) => rv(c, n, yy)) })) });
    pdfChart(doc, { x: M, y: 204, w: W - 2 * M, h: 76, title: "Cash generation (Rs crore)", cats: Y, kind: "bar", fmt: (v) => nIN0.format(v),
      series: [{ name: "Operating cash flow", values: Y.map((yy) => gv(c, "cash_from_operations", yy)) }, { name: "FCF after leases", values: Y.map((yy) => gv(c, "d_fcf_post_lease", yy)) }] });

    // page 3: quality scorecard
    newPage();
    h2("Earnings quality and red flags", 22);
    const qc = result.quality.reduce((a, x) => ((a[x.status] = (a[x.status] || 0) + 1), a), {});
    para(`${qc.pass || 0} pass · ${qc.watch || 0} watch · ${qc.flag || 0} flag. Thresholds come from the decision rules and can be changed in the app.`, 29, 9, GREY);
    auto({ startY: 34, head: [["Check", "Status", "Value", "What it measures"]],
      body: result.quality.map((x) => [x.title, x.status.toUpperCase(), pdfTxt(x.value), pdfTxt(x.detail)]),
      columnStyles: { 0: { cellWidth: 42, fontStyle: "bold" }, 1: { cellWidth: 18 }, 2: { cellWidth: 38 } },
      didParseCell: (d) => { if (d.section === "body" && d.column.index === 1) { const s = d.cell.raw; d.cell.styles.textColor = rgb(s === "FLAG" ? RED : s === "WATCH" ? "9A6700" : s === "PASS" ? "0B7A50" : GREY); d.cell.styles.fontStyle = "bold"; } } });

    // valuation
    const vsum = valuationSummary(result, valuation);
    if (vsum && vsum.base.ok) {
      let vy = doc.lastAutoTable.finalY + 12;
      if (vy > 200) { newPage(); vy = 22; }
      h2("Illustrative valuation", vy);
      para("A discounted cash flow calculator using the assumptions below. It is not a recommendation; change the assumptions in the app or the Excel workbook.", vy + 6, 8.5, GREY);
      const a = vsum.a;
      auto({ startY: vy + 11, tableWidth: 84, head: [["Assumption", "Value"]], body: [
        ["Revenue growth (per year)", pc(a.growth)], ["Operating cash margin after leases", pc(a.opMargin)], ["Capex (% revenue)", pc(a.capexPct)],
        ["Tax rate", pc(a.taxRate)], ["Discount rate", pc(a.wacc)], ["Terminal growth", pc(a.terminalGrowth)],
        ["Net cash excl. leases (Rs cr)", cr(a.netCash)], ["Shares (crore)", isNum(a.shares) ? a.shares.toFixed(3) : "–"]], columnStyles: { 1: { halign: "right" } } });
      const left = doc.lastAutoTable.finalY;
      auto({ startY: vy + 11, margin: { left: M + 92, right: M }, head: [["Result", "Rs"]], body: [
        ["Enterprise value (cr)", cr(vsum.base.ev)], ["Equity value (cr)", cr(vsum.base.equity)], ["Value per share", cr(vsum.base.perShare)],
        ...vsum.sc.map(([s, v]) => [`${cap1(s)} case per share`, cr(v)]),
        ["Terminal value share of EV", pc(vsum.base.tvShare)],
        ...(isNum(a.price) ? [["Current price", cr(a.price)], ["Implied growth at that price", pc(vsum.implied)]] : [])],
      columnStyles: { 1: { halign: "right" } } });
      vy = Math.max(left, doc.lastAutoTable.finalY) + 8;
      if (vy > 230) { newPage(); vy = 22; }
      doc.setFont("helvetica", "bold"); doc.setFontSize(9); doc.setTextColor(...rgb(INK));
      doc.text("Value per share: discount rate (rows) by terminal growth (columns)", M, vy);
      auto({ startY: vy + 3, head: [["", ...vsum.sens.gs.map((g) => pc(g))]],
        body: vsum.sens.grid.map((row, i) => [pc(vsum.sens.waccs[i]), ...row.map((v) => cr(v))]),
        columnStyles: { 0: { fontStyle: "bold" } },
        didParseCell: (d) => { if (d.section === "body" && d.row.index === 2 && d.column.index === 3) { d.cell.styles.fillColor = rgb("F3F3F1"); d.cell.styles.fontStyle = "bold"; } if (d.column.index > 0) d.cell.styles.halign = "right"; } });
    }

    // statements
    newPage();
    h2("Financial statements (Rs crore)", 22);
    let sy = 28;
    for (const [sec, list] of Object.entries(STATEMENT_ROWS)) {
      const body = list.filter(([, k]) => c.P.rows[k] && k !== "eps_basic_diluted").map(([l, k]) => [pdfTxt(l), ...Y.map((yy) => cr(c.P.rows[k][yy]))]);
      if (sy > 230) { newPage(); sy = 22; }
      doc.setFont("helvetica", "bold"); doc.setFontSize(8.5); doc.setTextColor(...rgb(GREY)); doc.text(pdfTxt(sec), M, sy);
      auto({ startY: sy + 2, head: [["", ...Y]], body, columnStyles: { 0: { cellWidth: 62 } },
        didParseCell: (d) => { if (d.column.index > 0) d.cell.styles.halign = "right"; } });
      sy = doc.lastAutoTable.finalY + 8;
    }
    newPage();
    h2("Ratios", 22);
    auto({ startY: 26, head: [["", ...Y]], body: ER.RATIO_DEFS.map(([n, kind]) => [n, ...Y.map((yy) => fmtRatio(n, rv(c, n, yy), kind))]),
      columnStyles: { 0: { cellWidth: 62 } }, didParseCell: (d) => { if (d.column.index > 0) d.cell.styles.halign = "right"; } });

    // data quality and method
    let dy = doc.lastAutoTable.finalY + 12;
    if (dy > 200) { newPage(); dy = 22; }
    h2("Data quality and review", dy);
    dy = para(`Sources: ${files.join(", ")}. Every figure is traceable to its PDF page in the Excel workbook (Source_Log sheet and cell notes).`, dy + 7, 9);
    auto({ startY: dy + 2, head: [["Review item", "Decision", "Status", "Reasoning"]],
      body: result.items.map((i) => [pdfTxt(i.item), pdfTxt(i.decision || "–"), i.status, pdfTxt(i.note)]),
      columnStyles: { 0: { cellWidth: 40 }, 1: { cellWidth: 22 }, 2: { cellWidth: 22 } } });
    dy = doc.lastAutoTable.finalY + 10;
    if (dy > 240) { newPage(); dy = 22; }
    h2("Method and limitations", dy);
    bullets([
      "Figures are extracted automatically from the annual report PDFs and converted from the printed unit to Rs crore. Each year uses its own annual report; restated comparatives are flagged, not substituted.",
      "Checks: balance sheet totals, cash reconciliation, cash flow subtotals, PBT and PAT build-up and cross-statement ties.",
      "EBITDA is before exceptional items and after Ind AS 116 (lease costs in depreciation and finance costs).",
      "The valuation is an illustrative calculator driven by the reader's assumptions. This pack contains no buy or sell recommendation.",
    ], dy + 8);
    footer();
    return doc.output("arraybuffer");
  }

  // ---------------------------------------------------------------- PowerPoint (16:9, native charts)
  async function buildPptx(result, { PptxGenJS, JSZip, company, files = [], valuation, outputType = "arraybuffer" }) {
    const pres = new PptxGenJS();
    pres.layout = "LAYOUT_WIDE"; // 13.33 x 7.5 in
    pres.author = "Equity Research Desk";
    pres.title = `${company} historical analysis`;
    const c = context(result), obs = observations(c), q = quality(result), Y = c.years;
    const FONT = "Arial", M = 0.6, W = 13.333;
    const foot = `${company} · Historical analysis ${c.y0}–${c.y1} · ${cap1(c.basis)} · ₹ crore`;
    let n = 0;
    const T = (s, text, o) => s.addText(text, { fontFace: FONT, color: INK, margin: 0, isTextBox: true, valign: "top", ...o });
    const slide = (dark) => {
      n++;
      const s = pres.addSlide();
      s.background = { color: dark ? INK : "FFFFFF" };
      if (!dark) {
        s.addShape(pres.shapes.LINE, { x: M, y: 0.42, w: W - 2 * M, h: 0, line: { color: INK, width: 3 } });
        T(s, foot, { x: M, y: 7.0, w: 10, h: 0.3, fontSize: 10, color: GREY });
        T(s, String(n), { x: W - M - 1, y: 7.0, w: 1, h: 0.3, fontSize: 10, color: GREY, align: "right" });
      }
      return s;
    };
    const title = (s, text) => T(s, text, { x: M, y: 0.58, w: W - 2 * M, h: 1.1, fontSize: 28, bold: true });
    const bullets = (s, items, o) => s.addText(items.map((t, i) => ({ text: t, options: { bullet: true, breakLine: i < items.length - 1, paraSpaceAfter: 10 } })),
      { fontFace: FONT, fontSize: 15, color: INK, valign: "top", margin: 0, isTextBox: true, ...o });
    const chartOpts = (o) => ({
      fontFace: FONT, catAxisLabelColor: GREY, valAxisLabelColor: GREY, catAxisLabelFontSize: 11, valAxisLabelFontSize: 11,
      valGridLine: { color: "E6E6E6", size: 0.5 }, catGridLine: { style: "none" }, catAxisLineShow: true, valAxisLineShow: false,
      showLegend: true, legendPos: "t", legendFontSize: 11, legendColor: INK, showTitle: false, ...o,
    });

    // 1 title
    let s = slide(true);
    T(s, company, { x: M, y: 2.0, w: 12, h: 1.3, fontSize: 48, bold: true, color: "FFFFFF" });
    T(s, `Historical financial analysis, ${c.y0}–${c.y1}`, { x: M, y: 3.35, w: 12, h: 0.6, fontSize: 22, color: "FFFFFF" });
    T(s, `${cap1(c.basis)} statements · ₹ crore · prepared ${new Date().toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" })}`,
      { x: M, y: 4.05, w: 12, h: 0.5, fontSize: 14, color: "BBBBBB" });
    T(s, `Review: ${q.status}`, { x: M, y: 5.4, w: 8, h: 0.5, fontSize: 14, bold: true, color: q.pending.length ? "FF6B7F" : "7FE0B8" });
    s.addNotes("Generated automatically from the annual report PDFs. Historical analysis with an illustrative valuation; no buy or sell recommendation.");

    // 2 at a glance
    s = slide();
    title(s, `${company} at a glance, ${c.y1}`);
    const K = kpis(c), kw = (W - 2 * M) / 4;
    K.forEach(([l, v, d], i) => {
      const x = M + i * kw;
      T(s, v, { x, y: 1.9, w: kw - 0.2, h: 0.9, fontSize: 36, bold: true, color: i === 0 ? RED : INK });
      T(s, l, { x, y: 2.85, w: kw - 0.2, h: 0.4, fontSize: 14 });
      T(s, d, { x, y: 3.25, w: kw - 0.2, h: 0.4, fontSize: 12, color: GREY });
    });
    bullets(s, [obs.growth[0], obs.margins[0], obs.balance[0]], { x: M, y: 4.3, w: W - 2 * M, h: 2.3 });

    // 3 growth
    s = slide();
    title(s, `Revenue compounded at ${pc(obs.cagr)} a year from ${c.y0} to ${c.y1}`);
    s.addChart(pres.charts.BAR, [
      { name: "Revenue (₹ cr)", labels: Y, values: Y.map((y) => +gv(c, "revenue_from_operations", y).toFixed(1)) },
      { name: "EBITDA (₹ cr)", labels: Y, values: Y.map((y) => +gv(c, "d_ebitda", y).toFixed(1)) },
    ], chartOpts({ x: M, y: 1.8, w: 8.3, h: 4.95, barDir: "col", barGapWidthPct: 60, chartColors: [SERIES[0], SERIES[1]],
      showValue: true, dataLabelPosition: "outEnd", dataLabelFormatCode: "#,##0", dataLabelFontSize: 10, dataLabelColor: GREY, valAxisLabelFormatCode: "#,##0" }));
    s.addShape(pres.shapes.RECTANGLE, { x: 9.3, y: 1.9, w: 3.43, h: 3.4, fill: { color: TINT }, line: { color: TINT } });
    bullets(s, obs.growth, { x: 9.55, y: 2.15, w: 2.95, h: 3.0, fontSize: 15 });

    // 4 margins
    s = slide();
    const em = Y.map((y) => rv(c, "EBITDA margin", y));
    const pk = em.reduce((a, v, i) => (isNum(v) && (a < 0 || v > em[a]) ? i : a), -1);
    title(s, `EBITDA margin was ${pc(em[em.length - 1])} in ${c.y1}, against a peak of ${pc(em[pk])} in ${Y[pk]}`);
    s.addChart(pres.charts.LINE, ["EBITDA margin", "EBIT margin", "PAT margin"].map((nm) => ({ name: nm, labels: Y, values: Y.map((y) => +(rv(c, nm, y) || 0).toFixed(4)) })),
      chartOpts({ x: M, y: 1.8, w: 8.3, h: 4.95, chartColors: SERIES, lineSize: 2, lineDataSymbol: "circle", lineDataSymbolSize: 7, valAxisLabelFormatCode: "0%" }));
    s.addShape(pres.shapes.RECTANGLE, { x: 9.3, y: 1.9, w: 3.43, h: 3.4, fill: { color: TINT }, line: { color: TINT } });
    bullets(s, [...obs.margins, `Effective tax rate ${pc(rv(c, "Effective tax rate", c.y1))} in ${c.y1}.`], { x: 9.55, y: 2.15, w: 2.95, h: 3.0, fontSize: 15 });

    // 5 returns and cash
    s = slide();
    title(s, `Returns on capital and cash generation, ${c.y0}–${c.y1}`);
    const half = (W - 2 * M - 0.4) / 2;
    const rY = Y.filter((y) => isNum(rv(c, "ROE", y)));
    s.addChart(pres.charts.LINE, ["ROE", "ROCE (pre-tax)"].map((nm) => ({ name: nm, labels: rY, values: rY.map((y) => +(rv(c, nm, y) || 0).toFixed(4)) })),
      chartOpts({ x: M, y: 1.75, w: half, h: 4.0, chartColors: SERIES, lineSize: 2, lineDataSymbol: "circle", lineDataSymbolSize: 7, valAxisLabelFormatCode: "0%" }));
    s.addChart(pres.charts.BAR, [
      { name: "Operating cash flow", labels: Y, values: Y.map((y) => +gv(c, "cash_from_operations", y).toFixed(1)) },
      { name: "FCF after leases", labels: Y, values: Y.map((y) => +gv(c, "d_fcf_post_lease", y).toFixed(1)) },
    ], chartOpts({ x: M + half + 0.4, y: 1.75, w: half, h: 4.0, barDir: "col", barGapWidthPct: 60, chartColors: [SERIES[0], SERIES[1]],
      valAxisLabelFormatCode: "#,##0", catAxisLabelPos: "low" }));
    T(s, obs.returns.join(" "), { x: M, y: 5.95, w: half, h: 0.9, fontSize: 13 });
    T(s, obs.cash[0] || "", { x: M + half + 0.4, y: 5.95, w: half, h: 0.9, fontSize: 13 });

    // 6 quality
    s = slide();
    const qc = result.quality.reduce((a, x) => ((a[x.status] = (a[x.status] || 0) + 1), a), {});
    title(s, `Quality scorecard: ${qc.pass || 0} pass, ${qc.watch || 0} watch, ${qc.flag || 0} flag`);
    const sc = { pass: "0B7A50", watch: "9A6700", flag: RED, na: GREY };
    const qrows = [[{ text: "Check", options: { bold: true, color: "FFFFFF", fill: { color: INK } } }, { text: "Status", options: { bold: true, color: "FFFFFF", fill: { color: INK } } },
      { text: "Value", options: { bold: true, color: "FFFFFF", fill: { color: INK } } }, { text: "What it measures", options: { bold: true, color: "FFFFFF", fill: { color: INK } } }],
    ...result.quality.map((x) => [x.title, { text: x.status.toUpperCase(), options: { bold: true, color: sc[x.status] } }, x.value, x.detail])];
    s.addTable(qrows, { x: M, y: 1.75, w: W - 2 * M, colW: [2.6, 1.1, 2.6, 5.83], fontFace: FONT, fontSize: 11, color: INK,
      border: { type: "solid", color: RULE, pt: 0.5 }, rowH: 0.36, margin: 0.05 });

    // 7 valuation
    const vsum = valuationSummary(result, valuation);
    if (vsum && vsum.base.ok && isNum(vsum.base.perShare)) {
      s = slide();
      title(s, `Illustrative value of ₹${cr(vsum.base.perShare)} per share on the base assumptions`);
      s.addChart(pres.charts.BAR, [{ name: "Value per share (₹)", labels: vsum.sc.map(([k]) => cap1(k)), values: vsum.sc.map(([, v]) => +(v || 0).toFixed(0)) }],
        chartOpts({ x: M, y: 1.85, w: 6.2, h: 4.3, barDir: "col", barGapWidthPct: 80, chartColors: [SERIES[1]], showLegend: false,
          showValue: true, dataLabelPosition: "outEnd", dataLabelFormatCode: "#,##0", dataLabelFontSize: 12, dataLabelColor: INK, valAxisLabelFormatCode: "#,##0" }));
      const a = vsum.a;
      const vr = [["Revenue growth", pc(a.growth)], ["Cash margin after leases", pc(a.opMargin)], ["Capex / revenue", pc(a.capexPct)],
        ["Tax rate", pc(a.taxRate)], ["Discount rate", pc(a.wacc)], ["Terminal growth", pc(a.terminalGrowth)],
        ["Enterprise value", `₹${cr(vsum.base.ev)} cr`], ["Terminal value share", pc(vsum.base.tvShare)]];
      if (isNum(a.price)) vr.push(["Price used", `₹${cr(a.price)}`], ["Growth implied by price", pc(vsum.implied)]);
      s.addTable(vr.map(([k, v]) => [k, { text: v, options: { align: "right", bold: true } }]), { x: 7.3, y: 1.9, w: 5.43, colW: [3.3, 2.13],
        fontFace: FONT, fontSize: 13, color: INK, border: { type: "solid", color: RULE, pt: 0.5 }, rowH: 0.4 });
      T(s, "Bear, base and bull change growth, margin and discount rate together. A calculator driven by your assumptions, not a recommendation.",
        { x: M, y: 6.25, w: W - 2 * M, h: 0.5, fontSize: 12, color: GREY });
    }

    // 8 balance sheet
    s = slide();
    const nd = rv(c, "Net debt excl. leases", c.y1);
    title(s, isNum(nd) && nd < 0 ? `Net cash of ₹${cr(-nd)} cr before leases in ${c.y1}` : `Net debt of ₹${cr(nd)} cr before leases in ${c.y1}`);
    const bt = [["Total equity", "d_total_equity"], ["Borrowings", "d_borrowings"], ["Lease liabilities", "d_lease_liabilities"], ["Cash + liquid investments", "d_cash_and_liquid_investments"]];
    const hdr = (t, al) => ({ text: t, options: { bold: true, color: "FFFFFF", fill: { color: INK }, align: al || "right" } });
    const brows = [[hdr("", "left"), ...Y.map((y) => hdr(y))],
      ...bt.map(([l, k]) => [l, ...Y.map((y) => ({ text: cr(gv(c, k, y)), options: { align: "right" } }))]),
      ["Net debt incl. leases", ...Y.map((y) => ({ text: cr(rv(c, "Net debt incl. leases", y)), options: { align: "right", bold: true } }))],
      ["Net debt incl. leases / EBITDA", ...Y.map((y) => ({ text: xx(rv(c, "Net debt incl. leases / EBITDA", y)), options: { align: "right" } }))]];
    s.addTable(brows, { x: M, y: 1.85, w: 8.4, colW: [2.7, ...Y.map(() => 5.7 / Y.length)], fontFace: FONT, fontSize: 13, color: INK,
      border: { type: "solid", color: RULE, pt: 0.5 }, rowH: 0.42 });
    s.addShape(pres.shapes.RECTANGLE, { x: 9.3, y: 1.85, w: 3.43, h: 3.4, fill: { color: TINT }, line: { color: TINT } });
    bullets(s, obs.balance, { x: 9.55, y: 2.1, w: 2.95, h: 3.0, fontSize: 15 });

    // 9 data quality
    s = slide();
    title(s, `${q.passed} of ${q.checks} accounting checks passed; every figure is traceable to its page`);
    const stats = [[q.values.toLocaleString("en-IN"), "values extracted"], [String(q.pages), "statement pages read"], [`${q.passed}/${q.checks}`, "checks passed"],
      [String(q.pending.length), "review items pending"]];
    stats.forEach(([v, l], i) => {
      const x = M + i * kw;
      T(s, v, { x, y: 1.95, w: kw - 0.2, h: 0.9, fontSize: 36, bold: true, color: i === 3 && q.pending.length ? RED : INK });
      T(s, l, { x, y: 2.85, w: kw - 0.2, h: 0.4, fontSize: 14 });
    });
    T(s, "Decisions", { x: M, y: 3.6, w: 6, h: 0.4, fontSize: 16, bold: true });
    const it = result.items.slice(0, 7).map((i) => `${i.item}: ${i.decision || i.status}`);
    if (result.items.length > 7) it.push(`and ${result.items.length - 7} more in the Excel Review sheet`);
    bullets(s, it, { x: M, y: 4.05, w: W - 2 * M, h: 2.75, fontSize: 13 });

    // 10 method
    s = slide(true);
    T(s, "Method and limitations", { x: M, y: 0.6, w: W - 2 * M, h: 0.9, fontSize: 32, bold: true, color: "FFFFFF" });
    bullets(s, [
      `Source: ${files.join(", ")}. Statements located and extracted automatically, with page references.`,
      "Each year uses its own annual report; restated comparatives are flagged for review, not substituted.",
      "Checks: balance sheet totals, cash reconciliation, cash flow subtotals, PBT and PAT build-up, cross-statement ties.",
      "EBITDA is before exceptional items and after Ind AS 116 (lease costs in depreciation and finance costs).",
      "Valuation is an illustrative calculator driven by the user's assumptions. No buy or sell recommendation.",
    ], { x: M, y: 1.8, w: 11.5, h: 4.8, fontSize: 17, color: "FFFFFF" });

    const raw = await pres.write({ outputType: "arraybuffer" });
    const Z = JSZip || root.JSZip;
    const buf = Z ? await repackZip(raw, Z) : raw; // drop folder entries some cloud services reject
    return outputType === "nodebuffer" && typeof Buffer !== "undefined" ? Buffer.from(buf) : buf;
  }

  /** Re-zip without directory entries (PptxGenJS writes them; some cloud viewers refuse such files). */
  async function repackZip(buf, Z, mimeType = "application/vnd.openxmlformats-officedocument.presentationml.presentation") {
    const src = await Z.loadAsync(buf), out = new Z();
    const names = Object.keys(src.files).filter((n) => !src.files[n].dir);
    for (const n of names) out.file(n, await src.files[n].async("uint8array"), { createFolders: false });
    return out.generateAsync({ type: "arraybuffer", compression: "DEFLATE", mimeType });
  }

  const ERX = { buildExcel, buildPdf, buildPptx, repackZip, context, kpis, observations, quality, valuationSummary, STATEMENT_ROWS, goldSample, SERIES };
  root.ERX = ERX;
  if (typeof module !== "undefined" && module.exports) module.exports = ERX;
})(typeof window !== "undefined" ? window : globalThis);
