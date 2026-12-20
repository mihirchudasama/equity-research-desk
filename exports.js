/* Equity Research Desk: shared report content and the Excel workbook (built in the browser).
 *
 * buildExcel(result, {ExcelJS, JSZip, company, files, valuation}) -> ArrayBuffer   (ExcelJS 4.4)
 * report.js adds buildPdf; deck.js adds buildPptx.
 *
 * Every formula is written with the value the app computed as its cached result, so viewers that
 * do not recalculate (previews, Protected View) still show the right numbers.
 * Valuation is a model on stated assumptions. Nothing here is a buy or sell recommendation.
 */
(function (root) {
  "use strict";
  const ER = root.ER || (typeof require !== "undefined" ? require("./engine.js") : null);
  const isNum = ER.isNum;

  // ---------------------------------------------------------------- palette and formats
  const C = { INK: "111111", RED: "E4002B", BLUE: "2563EB", GREEN: "00A383", GREY: "6B6B6B", LIGHT: "9A9A9A", RULE: "E3E3E0", TINT: "F5F5F3",
    OK: "0B7A50", WARN: "8A5D00", BAD: "B42318", DARK: "1C1C1C" };
  const SERIES = [C.RED, C.BLUE, C.GREEN];
  const nIN0 = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });
  const nIN1 = new Intl.NumberFormat("en-IN", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const nIN2 = new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const fin = (v) => isNum(v);
  const cr = (v) => (fin(v) ? (v < 0 ? `(${nIN0.format(-v)})` : nIN0.format(v)) : "–");
  const num = (v) => (fin(v) ? (v < 0 ? `−${nIN0.format(-v)}` : nIN0.format(v)) : "–");
  const rs = (v) => (fin(v) ? `${v < 0 ? "−" : ""}₹${nIN0.format(Math.abs(v))}` : "–");
  const pc = (v, d = 1) => (fin(v) ? `${v < 0 ? "−" : ""}${Math.abs(v * 100).toFixed(d)}%` : "–");
  const xx = (v, d = 1) => (fin(v) ? `${v.toFixed(d)}x` : "–");
  const signPct = (v, d = 1) => (fin(v) ? `${v >= 0 ? "+" : "−"}${Math.abs(v * 100).toFixed(d)}%` : "–");
  const signPp = (v, d = 1) => (fin(v) ? `${v >= 0 ? "+" : "−"}${Math.abs(v * 100).toFixed(d)} pp` : "–");
  const cap1 = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const today = () => new Date().toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
  const F = { cr, num, rs, pc, xx, signPct, signPp, cap1, nIN0, nIN1, nIN2, today };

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

  // ---------------------------------------------------------------- shared content
  function context(result) {
    const basis = result.basis, P = result.panels[basis], R = result.ratios[basis], Y = P.years;
    return { basis, P, R, years: Y, y0: Y[0], y1: Y[Y.length - 1], yp: Y[Y.length - 2] };
  }
  const gv = (c, k, y) => (c.P.rows[k] && isNum(c.P.rows[k][y]) ? c.P.rows[k][y] : NaN);
  const rv = (c, k, y) => (c.R[k] && isNum(c.R[k][y]) ? c.R[k][y] : NaN);

  function kpis(c) {
    const { y1, yp } = c;
    return [
      [`Revenue ${y1}`, `₹${nIN0.format(gv(c, "revenue_from_operations", y1))} cr`, `${signPct(rv(c, "Revenue growth", y1))} vs ${yp}`],
      ["EBITDA margin", pc(rv(c, "EBITDA margin", y1)), `${signPp(rv(c, "EBITDA margin", y1) - rv(c, "EBITDA margin", yp))} vs ${yp}`],
      ["Return on equity", pc(rv(c, "ROE", y1)), `${signPp(rv(c, "ROE", y1) - rv(c, "ROE", yp))} vs ${yp}`],
      ["Net debt / EBITDA", xx(rv(c, "Net debt incl. leases / EBITDA", y1), 2), `incl. leases; ${xx(rv(c, "Net debt incl. leases / EBITDA", yp), 2)} in ${yp}`],
    ];
  }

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
      cagr, gmin, gmax, peak,
      growth: [
        `Revenue rose from ₹${nIN0.format(r0)} cr in ${y0} to ₹${nIN0.format(r1)} cr in ${y1}, a ${pc(cagr)} compound annual rate.`,
        g.length ? `Annual growth ranged from ${pc(gmin[1])} (${gmin[0]}) to ${pc(gmax[1])} (${gmax[0]}).` : "",
      ].filter(Boolean),
      margins: [
        em.length ? `EBITDA margin peaked at ${pc(peak[1])} in ${peak[0]} and was ${pc(rv(c, "EBITDA margin", y1))} in ${y1}.` : "",
        `PAT margin moved from ${pc(rv(c, "PAT margin", y0))} in ${y0} to ${pc(rv(c, "PAT margin", y1))} in ${y1}.`,
      ].filter(Boolean),
      returns: roe.length && roce.length ? [`ROE moved from ${pc(roe[0][1])} in ${roe[0][0]} to ${pc(roe[roe.length - 1][1])} in ${y1}; pre-tax ROCE from ${pc(roce[0][1])} to ${pc(roce[roce.length - 1][1])}.`] : [],
      cash: [
        cc.length ? `Operating cash flow was ${xx(rv(c, "CFO / EBITDA", y1), 2)} EBITDA in ${y1} (range ${xx(Math.min(...cc), 2)}–${xx(Math.max(...cc), 2)}).` : "",
        `Free cash flow after lease payments was ₹${nIN0.format(rv(c, "FCF after leases", y1))} cr in ${y1}; capex was ${pc(rv(c, "Capex / revenue", y1))} of revenue.`,
      ].filter(Boolean),
      balance: [
        (isNum(nd) && nd < 0 ? `Excluding leases the company had net cash of ₹${nIN0.format(-nd)} cr in ${y1}` : `Net debt excluding leases was ₹${nIN0.format(nd)} cr in ${y1}`) +
          `; lease liabilities were ₹${nIN0.format(gv(c, "d_lease_liabilities", y1))} cr.`,
        `Receivable days were ${rv(c, "Receivable days", y1).toFixed(0)} in ${y1} versus ${rv(c, "Receivable days", y0).toFixed(0)} in ${y0}.`,
      ],
    };
  }

  function quality(result) {
    const f = result.findings, pending = result.items.filter((i) => i.status === "Pending");
    const qs = result.quality || [];
    const count = (s) => qs.filter((q) => q.status === s).length;
    return {
      checks: f.length, passed: f.filter((x) => x.severity === "info").length, errors: f.filter((x) => x.severity === "error").length,
      values: result.obs.length, pages: new Set(result.sources.map((s) => `${s.docIdx}:${s.page}`)).size, pending,
      status: pending.length ? `PAUSED: ${pending.length} review item(s) pending` : "APPROVED",
      pass: count("pass"), watch: count("watch"), flag: count("flag"), na: count("na"), total: qs.length,
      flagged: qs.filter((q) => q.status === "flag"), watched: qs.filter((q) => q.status === "watch"),
    };
  }

  /** The valuation the exports show: setup (inputs) plus the engine's results. */
  function valuationPack(result, setup) {
    const s = setup || result.valuation;
    if (!s || !s.facts) return null;
    return { s, f: s.facts, mk: s.market, res: ER.runValuation(s), keys: Object.keys(s.scen) };
  }

  const ppTxt = (v) => `${v >= 0 ? "+" : "−"}${Math.abs(v * 100).toFixed(1)} pp`;
  /** How each default assumption was set (for notes in the workbook, report and deck). */
  function howSet(vp) {
    const f = vp.f, V = ER.RULES.VALUATION.scenarios, mk = vp.mk;
    return {
      prob: "Scenario weights; they should add up to 100%.",
      g1: `Base: average of ${pc(f.cagr3)} (3-year) and ${pc(f.cagrAll)} (full-period) revenue CAGR. Worst ${ppTxt(V.worst.growth_shift)}, best ${ppTxt(V.best.growth_shift)}.`,
      gT: `Kept below long-run nominal GDP (${pc(mk.nominal_gdp)}) and at least 2 pp below WACC. Years 6–10 fade to it.`,
      mT: `Today ${pc(f.m0)}. Worst: 5-year low less 1 pp. Base: 5-year average (${pc(f.mMid)}). Best: 5-year high (${pc(f.mHigh)}).`,
      dep: "3-year average of (depreciation − lease principal repaid) / revenue: depreciation on owned assets.",
      capex: `3-year average of capex / revenue. Worst ${ppTxt(V.worst.capex_shift)}.`,
      nwc: `(Receivables + inventory − payables) / revenue, latest year. Worst ${ppTxt(V.worst.nwc_shift)}.`,
      waccShift: "Added to the WACC worked out from the market inputs.",
      ronicSpread: "Return on new investment above WACC after year 10. 0 means growth adds no value.",
    };
  }

  /** Four to six plain sentences: the summary the report and deck open with. */
  function takeaways(result, c, vp) {
    const obs = observations(c), q = quality(result), out = [];
    out.push(`Revenue grew ${pc(obs.cagr)} a year from ${c.y0} to ${c.y1}${isNum(rv(c, "Revenue growth", c.y1)) ? `; ${signPct(rv(c, "Revenue growth", c.y1))} in ${c.y1}` : ""}.`);
    if (vp) {
      const mh = vp.f.marginHist.filter(([, m]) => isNum(m)), pk = mh.reduce((a, b) => (b[1] > a[1] ? b : a), mh[0]);
      out.push(pk && pk[0] !== c.y1 ? `Cash EBITDA margin after lease payments was ${pc(vp.f.m0)} in ${c.y1}, down from a ${pc(pk[1])} peak in ${pk[0]}.`
        : `Cash EBITDA margin after lease payments was ${pc(vp.f.m0)} in ${c.y1}, the highest in the period.`);
    }
    const pb = (result.quality || []).find((x) => x.id === "profit_backed");
    if (pb && pb.value !== "–") out.push(`Operating cash flow after lease payments was ${pb.value} reported profit over ${c.years.length} years.`);
    out.push(obs.balance[0]);
    if (vp && isNum(vp.res.weighted)) {
      const r = vp.res;
      out.push(`DCF value is ${rs(r.low)}–${rs(r.high)} a share across the three cases; probability-weighted ${rs(r.weighted)}.`);
      if (r.price) out.push(isNum(r.impliedGrowth)
        ? `At ${rs(r.price)} the price needs about ${pc(r.impliedGrowth)} revenue growth a year for five years; the base case assumes ${pc(vp.s.scen.base.g1)}.`
        : `At ${rs(r.price)} the price is outside what the base case can reach by changing growth alone.`);
    }
    if (q.flag) out.push(`${q.flag} quality flag${q.flag > 1 ? "s" : ""}: ${q.flagged.map((x) => x.title.toLowerCase()).join(", ")}.`);
    return out;
  }

  // ---------------------------------------------------------------- Excel helpers
  const XL = {
    font: (o = {}) => ({ name: "Arial", size: o.size || 10, color: { argb: "FF" + (o.color || "000000") }, bold: !!o.bold, italic: !!o.italic }),
    fill: (hex) => ({ type: "pattern", pattern: "solid", fgColor: { argb: "FF" + hex } }),
    NUM: '#,##0;(#,##0);"-"', NUM2: '#,##0.00;(#,##0.00);"-"', PCT: '0.0%;(0.0%);"-"', PCT2: '0.00%;(0.00%);"-"', PCT0: '0%;(0%);"-"',
    DAYS: '0;(0);"-"', MULT: '0.0"x";(0.0"x");"-"', MULT2: '0.00"x";(0.00"x");"-"', RS: '"₹"#,##0;("₹"#,##0);"-"', RS2: '"₹"#,##0.00;("₹"#,##0.00);"-"', SH: "#,##0.0000",
    BLUE: "0000FF", GREENLINK: "008000", YELLOW: "FFFF00", HEAD: "111111", BAND: "EDEDEA",
  };
  const colL = (n) => { let s = ""; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };
  const okRes = (v) => (typeof v === "number" ? isFinite(v) : typeof v === "string" && v !== "");

  /** Write a value or formula ({f, r}) with a style. */
  function put(ws, r, c, v, o = {}) {
    const cell = ws.getCell(r, c);
    if (v && typeof v === "object" && "f" in v) cell.value = okRes(v.r) ? { formula: v.f, result: v.r } : { formula: v.f };
    else cell.value = v === undefined || (typeof v === "number" && !isFinite(v)) ? null : v;
    cell.font = XL.font(o);
    if (o.fmt) cell.numFmt = o.fmt;
    if (o.fill) cell.fill = XL.fill(o.fill);
    if (o.wrap || o.align) cell.alignment = { wrapText: !!o.wrap, vertical: "top", horizontal: o.align || undefined };
    if (o.note) cell.note = o.note;
    return cell;
  }
  function header(ws, row, values, o = {}) {
    values.forEach((v, i) => {
      const c = ws.getCell(row, i + 1);
      c.value = v;
      c.font = XL.font({ bold: true, color: "FFFFFF" });
      c.fill = XL.fill(o.fill || XL.HEAD);
      c.alignment = { horizontal: i ? "center" : "left", vertical: "middle", wrapText: true };
    });
  }
  function title(ws, text, sub) {
    put(ws, 1, 1, text, { bold: true, size: 14 });
    if (sub) put(ws, 2, 1, sub, { color: C.GREY, size: 9 });
  }
  function widths(ws, list) { list.forEach((w, i) => (ws.getColumn(i + 1).width = w)); }
  function printSetup(ws, landscape = true) { ws.pageSetup = { orientation: landscape ? "landscape" : "portrait", fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 }; }

  // Derived rows: Excel template + the same arithmetic in JS (blank cells count as 0, as in Excel).
  const DERIVED = [
    ["Total equity", "d_total_equity", "{equity_share_capital}+{other_equity}+{non_controlling_interest}", XL.NUM2, (z, y) => z("equity_share_capital", y) + z("other_equity", y) + z("non_controlling_interest", y)],
    ["Borrowings (total)", "d_borrowings", "{borrowings_current}+{borrowings_non_current}", XL.NUM2, (z, y) => z("borrowings_current", y) + z("borrowings_non_current", y)],
    ["Lease liabilities (total)", "d_lease_liabilities", "{lease_liabilities_current}+{lease_liabilities_non_current}", XL.NUM2, (z, y) => z("lease_liabilities_current", y) + z("lease_liabilities_non_current", y)],
    ["Cash + liquid investments", "d_cash_liquid", "{cash_and_equivalents}+{current_investments}+{other_bank_balances}", XL.NUM2, (z, y) => z("cash_and_equivalents", y) + z("current_investments", y) + z("other_bank_balances", y)],
    ["Trade payables (total)", "d_trade_payables", "{trade_payables_msme}+{trade_payables_others}", XL.NUM2, (z, y) => z("trade_payables_msme", y) + z("trade_payables_others", y)],
    ["EBITDA (Ind AS 116; recurring exceptional items included)", "d_ebitda", "{total_income}-{total_expenses}+{finance_costs}+{depreciation_amortisation}-{other_income}+{d_exc_rec}", XL.NUM2,
      (z, y) => z("total_income", y) - z("total_expenses", y) + z("finance_costs", y) + z("depreciation_amortisation", y) - z("other_income", y) + z("d_exc_rec", y)],
    ["Cash EBITDA after lease payments", "d_cash_ebitda", "{d_ebitda}+{lease_principal_paid}+{lease_interest_paid}", XL.NUM2, (z, y) => z("d_ebitda", y) + z("lease_principal_paid", y) + z("lease_interest_paid", y)],
    ["EBIT", "d_ebit", "{d_ebitda}-{depreciation_amortisation}", XL.NUM2, (z, y) => z("d_ebitda", y) - z("depreciation_amortisation", y)],
    ["Effective tax rate", "d_etr", 'IFERROR({tax_expense}/{profit_before_tax},"")', XL.PCT, (z, y) => z("tax_expense", y) / z("profit_before_tax", y)],
    ["FCF before leases (CFO + capex)", "d_fcf_pre", "{cash_from_operations}+{capex}", XL.NUM2, (z, y) => z("cash_from_operations", y) + z("capex", y)],
    ["FCF after lease payments", "d_fcf_post", "{d_fcf_pre}+{lease_principal_paid}+{lease_interest_paid}", XL.NUM2, (z, y) => z("d_fcf_pre", y) + z("lease_principal_paid", y) + z("lease_interest_paid", y)],
    ["Shares outstanding (crore) = profit / EPS", "d_shares", 'IFERROR({profit_after_tax}/{eps_basic_diluted},"")', XL.SH, (z, y) => z("profit_after_tax", y) / z("eps_basic_diluted", y)],
  ];
  const RATIOS_XL = [
    ["Revenue growth", "{revenue_from_operations}/{revenue_from_operations@p}-1", XL.PCT, (z, y, p) => z("revenue_from_operations", y) / z("revenue_from_operations", p) - 1],
    ["EBITDA margin (Ind AS 116)", "{d_ebitda}/{revenue_from_operations}", XL.PCT, (z, y) => z("d_ebitda", y) / z("revenue_from_operations", y)],
    ["Cash EBITDA margin (after lease payments)", "{d_cash_ebitda}/{revenue_from_operations}", XL.PCT, (z, y) => z("d_cash_ebitda", y) / z("revenue_from_operations", y)],
    ["EBIT margin", "{d_ebit}/{revenue_from_operations}", XL.PCT, (z, y) => z("d_ebit", y) / z("revenue_from_operations", y)],
    ["PAT margin", "{profit_after_tax}/{revenue_from_operations}", XL.PCT, (z, y) => z("profit_after_tax", y) / z("revenue_from_operations", y)],
    ["Effective tax rate", "{tax_expense}/{profit_before_tax}", XL.PCT, (z, y) => z("tax_expense", y) / z("profit_before_tax", y)],
    ["ROE", "{profit_after_tax}/AVERAGE({d_total_equity},{d_total_equity@p})", XL.PCT, (z, y, p) => z("profit_after_tax", y) / ((z("d_total_equity", y) + z("d_total_equity", p)) / 2)],
    ["ROCE (pre-tax)", "{d_ebit}/AVERAGE({d_total_equity}+{d_borrowings}+{d_lease_liabilities},{d_total_equity@p}+{d_borrowings@p}+{d_lease_liabilities@p})", XL.PCT,
      (z, y, p) => z("d_ebit", y) / ((z("d_total_equity", y) + z("d_borrowings", y) + z("d_lease_liabilities", y) + z("d_total_equity", p) + z("d_borrowings", p) + z("d_lease_liabilities", p)) / 2)],
    ["Receivable days", "{trade_receivables}/{revenue_from_operations}*365", XL.DAYS, (z, y) => (z("trade_receivables", y) / z("revenue_from_operations", y)) * 365],
    ["Capex / revenue", "-{capex}/{revenue_from_operations}", XL.PCT, (z, y) => -z("capex", y) / z("revenue_from_operations", y)],
    ["CFO / EBITDA", "{cash_from_operations}/{d_ebitda}", XL.MULT2, (z, y) => z("cash_from_operations", y) / z("d_ebitda", y)],
    ["FCF after leases", "{d_fcf_post}", XL.NUM, (z, y) => z("d_fcf_post", y)],
    ["Net debt excl. leases", "{d_borrowings}-{d_cash_liquid}", XL.NUM, (z, y) => z("d_borrowings", y) - z("d_cash_liquid", y)],
    ["Net debt incl. leases", "{d_borrowings}-{d_cash_liquid}+{d_lease_liabilities}", XL.NUM, (z, y) => z("d_borrowings", y) - z("d_cash_liquid", y) + z("d_lease_liabilities", y)],
    ["Net debt incl. leases / EBITDA", "({d_borrowings}-{d_cash_liquid}+{d_lease_liabilities})/{d_ebitda}", XL.MULT2, (z, y) => (z("d_borrowings", y) - z("d_cash_liquid", y) + z("d_lease_liabilities", y)) / z("d_ebitda", y)],
    ["Interest cover", "{d_ebit}/{finance_costs}", XL.MULT, (z, y) => z("d_ebit", y) / z("finance_costs", y)],
    ["Dividend payout", "-{dividends_paid}/{profit_after_tax}", XL.PCT, (z, y) => -z("dividends_paid", y) / z("profit_after_tax", y)],
  ];

  function fillTemplate(tpl, rows, col, firstCol, sheet = "") {
    const re = /\{([a-z_0-9]+)(@p)?\}/g;
    let m, out = tpl;
    const reps = [];
    while ((m = re.exec(tpl))) {
      const c = m[2] ? col - 1 : col;
      if (c < firstCol) return null;
      reps.push([m[0], m[1] in rows ? `${sheet}${colL(c)}${rows[m[1]]}` : "0"]);
    }
    for (const [a, b] of reps) out = out.split(a).join(b);
    return out;
  }

  // ---------------------------------------------------------------- sheet: Financials
  function financialsSheet(wb, result) {
    const basis = result.basis, P = result.panels[basis], Y = P.years, first = 2;
    const ws = wb.addWorksheet("Financials");
    title(ws, `Financial statements, ${basis} (₹ crore)`, "Blue = read from the annual reports (hover a cell for the page and printed line). Black = formula. Blank = not reported or nil.");
    widths(ws, [52, ...Y.map(() => 13)]);
    header(ws, 4, ["Line item", ...Y]);
    const src = new Map(result.sources.filter((s) => s.basis === basis).map((s) => [`${s.metric}|${s.fy}`, s]));
    const rows = {}, D = {};
    const z = (k, y) => (k.startsWith("d_") ? (D[k] && isNum(D[k][y]) ? D[k][y] : 0) : P.rows[k] && isNum(P.rows[k][y]) ? P.rows[k][y] : 0);
    let r = 5;
    const band = (t) => { for (let c = 1; c <= Y.length + 1; c++) ws.getCell(r, c).fill = XL.fill(XL.BAND); put(ws, r, 1, t, { bold: true, fill: XL.BAND }); r++; };
    for (const [sec, list] of Object.entries(STATEMENT_ROWS)) {
      band(sec);
      for (const [label, key] of list) {
        if (!P.rows[key]) continue;
        put(ws, r, 1, label);
        Y.forEach((fy, j) => {
          const v = P.rows[key][fy];
          if (!isNum(v)) return;
          const s = src.get(`${key}|${fy}`);
          put(ws, r, first + j, v, { color: XL.BLUE, fmt: key === "eps_basic_diluted" ? "0.00" : XL.NUM2,
            note: s ? `${s.doc}, page ${s.page} (${s.kind === "own report" ? `${fy} report` : "comparative in next year's report"}). As printed: ${nIN2.format(s.value)} ${s.unit}\n${String(s.excerpt).slice(0, 150)}` : undefined });
        });
        rows[key] = r++;
      }
      r++;
    }
    band("Derived (formulas)");
    rows.d_exc_rec = r;
    D.d_exc_rec = {};
    put(ws, r, 1, "Exceptional items treated as recurring (from decisions)");
    Y.forEach((fy, j) => {
      const v = (P.rows.d_exceptional_in_ebitda || {})[fy];
      D.d_exc_rec[fy] = isNum(v) ? v : 0;
      put(ws, r, first + j, isNum(v) ? v : 0, { color: XL.BLUE, fmt: XL.NUM2, note: isNum(v) ? "Exceptional item the decisions treated as recurring; counted as an operating cost in EBITDA." : undefined });
    });
    r++;
    for (const [label, key, tpl, fmt, fn] of DERIVED) {
      rows[key] = r;
      D[key] = {};
      put(ws, r, 1, label);
      Y.forEach((fy, j) => {
        const v = fn(z, fy);
        if (isFinite(v)) D[key][fy] = v;
        put(ws, r, first + j, { f: fillTemplate(tpl, rows, first + j, first), r: isFinite(v) ? v : undefined }, { fmt });
      });
      r++;
    }
    ws.views = [{ state: "frozen", xSplit: 1, ySplit: 4 }];
    printSetup(ws);
    const last = colL(first + Y.length - 1);
    return { name: "Financials", rows, years: Y, first, last, z, ref: (k) => (k in rows ? `Financials!$${last}$${rows[k]}` : "0"), val: (k) => z(k, Y[Y.length - 1]) };
  }

  // ---------------------------------------------------------------- sheet: Ratios
  function ratiosSheet(wb, st) {
    const ws = wb.addWorksheet("Ratios"), Y = st.years, first = 2;
    title(ws, "Ratios (live formulas linked to the Financials sheet)", "Green = calculated from the Financials sheet. Definitions in the last column.");
    widths(ws, [40, ...Y.map(() => 12), 80]);
    header(ws, 4, ["Ratio", ...Y, "Definition"]);
    const defs = Object.fromEntries(ER.RATIO_DEFS.map(([n, , d]) => [n, d]));
    defs["EBITDA margin (Ind AS 116)"] = defs["EBITDA margin"];
    defs["Cash EBITDA margin (after lease payments)"] = "(EBITDA − lease principal − lease interest paid) / revenue: the margin after paying for leased premises and aircraft.";
    const rows = {};
    RATIOS_XL.forEach(([name, tpl, fmt, fn], i) => {
      const r = 5 + i;
      rows[name] = r;
      put(ws, r, 1, name);
      Y.forEach((fy, j) => {
        const f = fillTemplate(tpl, st.rows, first + j, st.first, "Financials!");
        if (f === null) return;
        const v = fn(st.z, fy, Y[j - 1]);
        put(ws, r, first + j, { f: `IFERROR(${f},"")`, r: isFinite(v) ? v : undefined }, { color: XL.GREENLINK, fmt });
      });
      put(ws, r, first + Y.length, defs[name] || "", { size: 9, wrap: true });
    });
    ws.views = [{ state: "frozen", xSplit: 1, ySplit: 4 }];
    printSetup(ws);
    return { rows, first };
  }

  // ---------------------------------------------------------------- sheet: Market
  function marketSheet(wb, st, vp) {
    const ws = wb.addWorksheet("Market");
    const { s, f, mk, res } = vp, M = ER.RULES.MARKET, price = res.price;
    title(ws, "Market inputs, cost of capital and multiples", `Yellow = yours to fill (today's share price, peers). Blue = reference input (${M.as_of}): check it against today's figures. Black = formula.`);
    widths(ws, [52, 16, 16, 16, 60]);
    const R = {};
    let r = 4;
    header(ws, r++, ["Input", "Value", "Status", "", "Source"]);
    const inp = (key, label, value, fmt, status, source, o = {}) => {
      R[key] = r;
      put(ws, r, 1, label);
      put(ws, r, 2, value, { color: XL.BLUE, fmt, fill: o.yellow ? XL.YELLOW : undefined });
      put(ws, r, 3, status, { color: C.GREY, size: 9 });
      put(ws, r, 5, source, { color: C.GREY, size: 9 });
      r++;
    };
    inp("price", "Share price (₹)", price, XL.RS2, "Your input", "Type today's closing price (NSE or BSE). Everything below updates.", { yellow: true });
    inp("date", "Price date", mk.price_date || null, undefined, "Your input", "", { yellow: true });
    ws.getCell(R.date, 2).alignment = { horizontal: "right" };
    const w52 = isNum(mk.low52) && isNum(mk.high52) ? [Math.min(mk.low52, mk.high52), Math.max(mk.low52, mk.high52)] : [mk.low52, mk.high52];
    inp("low", "52-week low (₹)", isNum(w52[0]) ? w52[0] : null, XL.RS2, "Your input", "Optional: shown on the valuation range.", { yellow: true });
    inp("high", "52-week high (₹)", isNum(w52[1]) ? w52[1] : null, XL.RS2, "Your input", "", { yellow: true });
    R.shares = r;
    put(ws, r, 1, `Shares outstanding (crore), ${st.years[st.years.length - 1]}`);
    put(ws, r, 2, { f: `Financials!$${st.last}$${st.rows.d_shares}`, r: f.shares }, { color: XL.GREENLINK, fmt: XL.SH });
    put(ws, r, 3, "Reported", { color: C.GREY, size: 9 });
    put(ws, r, 5, "Profit for the year / EPS (Financials sheet).", { color: C.GREY, size: 9 });
    r++;
    for (const k of ["rf", "erp", "beta", "credit_spread", "tax", "debt_weight", "nominal_gdp"]) {
      inp(k, M[k].label, mk[k], k === "beta" ? "0.00" : XL.PCT2, mk[k] === M[k].value ? M[k].status : "Your input", `${M[k].source}${M[k].url ? ` · ${M[k].url}` : ""}`);
    }
    r++;
    header(ws, r++, ["Cost of capital", "Value", "", "", "How"]);
    const B = (k) => `$B$${R[k]}`;
    const calc = (key, label, f, v, fmt, how) => { R[key] = r; put(ws, r, 1, label); put(ws, r, 2, { f, r: v }, { fmt }); put(ws, r, 5, how, { color: C.GREY, size: 9 }); r++; };
    const P = `N(${B("price")})>0`;
    calc("ke", "Cost of equity", `${B("rf")}+${B("beta")}*${B("erp")}`, res.cc.ke, XL.PCT2, "Risk-free rate + beta × equity risk premium (CAPM).");
    calc("kd", "Cost of debt, before tax", `${B("rf")}+${B("credit_spread")}`, res.cc.kd, XL.PCT2, "Risk-free rate + credit spread.");
    calc("kdat", "Cost of debt, after tax", `B${r - 1}*(1-${B("tax")})`, res.cc.kdAT, XL.PCT2, "Interest is tax-deductible.");
    calc("debt", "Borrowings (₹ cr, excluding leases)", st.ref("d_borrowings"), f.borrowings, XL.NUM, "Leases are paid inside the cash flows, so they are not in WACC debt.");
    calc("mve", "Market value of equity (₹ cr)", `IF(${P},${B("price")}*${B("shares")},"")`, price ? price * f.shares : undefined, XL.NUM, "Share price × shares.");
    calc("wd", "Debt weight", `IF(${P},B${R.debt}/(B${R.debt}+B${R.mve}),${B("debt_weight")})`, res.cc.wD, XL.PCT2, "Market weights once a price is entered; otherwise the default above.");
    calc("wacc", "WACC", `(1-B${R.wd})*B${R.ke}+B${R.wd}*B${R.kdat}`, res.cc.wacc, XL.PCT2, "Feeds the DCF sheet.");
    ws.getCell(R.wacc, 1).font = XL.font({ bold: true });
    ws.getCell(R.wacc, 2).font = XL.font({ bold: true });
    r++;
    header(ws, r++, ["Market multiples at the share price", "Value", "", "", "How"]);
    const m = res.market || {};
    calc("mcap", "Market capitalisation (₹ cr)", `IF(${P},${B("price")}*${B("shares")},"")`, m.mcap, XL.NUM, "");
    calc("evx", "Enterprise value excl. leases (₹ cr)", `IF(${P},B${R.mcap}-${st.ref("d_cash_liquid")}+${st.ref("d_borrowings")}+${st.ref("non_controlling_interest")},"")`, m.evEx, XL.NUM, "Market cap − cash and liquid investments + borrowings + minority interest.");
    calc("evi", "Enterprise value incl. leases (₹ cr)", `IF(${P},B${R.evx}+${st.ref("d_lease_liabilities")},"")`, m.evInc, XL.NUM, "Adds lease liabilities: pairs with EBITDA after Ind AS 116.");
    calc("pe", `Price / earnings (${f.year} EPS)`, `IF(${P},${B("price")}/${st.ref("eps_basic_diluted")},"")`, m.pe, XL.MULT, "Annual EPS from the latest report. Market sites such as Google use the last four quarters.");
    calc("eve", "EV / EBITDA (Ind AS 116)", `IF(${P},B${R.evi}/${st.ref("d_ebitda")},"")`, m.evEbitdaPost, XL.MULT, "EV incl. leases / EBITDA before lease payments.");
    calc("evc", "EV / cash EBITDA (after lease payments)", `IF(${P},B${R.evx}/${st.ref("d_cash_ebitda")},"")`, m.evEbitdaPre, XL.MULT, "EV excl. leases / EBITDA after lease payments.");
    calc("pb", "Price / book", `IF(${P},B${R.mcap}/${st.ref("d_total_equity")},"")`, m.pb, XL.MULT2, "");
    calc("fcfy", "Free cash flow yield (after leases)", `IF(${P},${st.ref("d_fcf_post")}/B${R.mcap},"")`, m.fcfYield, XL.PCT, "");
    calc("dy", "Dividend yield", `IF(${P},-${st.ref("dividends_paid")}/B${R.mcap},"")`, m.divYield, XL.PCT, "Dividends paid in the latest year / market cap.");
    r++;
    header(ws, r++, ["Peers (type names and multiples)", "P/E", "EV/EBITDA", "", "Note"]);
    const peers = (s.peers || []).slice(0, 8);
    R.peer0 = r;
    for (let i = 0; i < 8; i++) {
      const p = peers[i] || {};
      put(ws, r, 1, p.name || null, { fill: XL.YELLOW, color: XL.BLUE });
      put(ws, r, 2, isNum(p.pe) ? p.pe : null, { fill: XL.YELLOW, color: XL.BLUE, fmt: XL.MULT });
      put(ws, r, 3, isNum(p.ev_ebitda) ? p.ev_ebitda : null, { fill: XL.YELLOW, color: XL.BLUE, fmt: XL.MULT });
      if (i === 0) put(ws, r, 5, "EV/EBITDA as reported after Ind AS 116 (EV including leases). Use the same year for every peer.", { color: C.GREY, size: 9 });
      r++;
    }
    const endP = R.peer0 + 7;
    const st2 = (key, label, fn, vPE, vEV, fmt) => {
      R[key] = r; put(ws, r, 1, label);
      put(ws, r, 2, { f: `IFERROR(${fn("B")},"")`, r: vPE }, { fmt });
      put(ws, r, 3, { f: `IFERROR(${fn("C")},"")`, r: vEV }, { fmt });
      r++;
    };
    const pe = res.peers.pe, ev = res.peers.ev;
    st2("med", "Median", (c) => `MEDIAN(${c}${R.peer0}:${c}${endP})`, pe.n ? pe.med : undefined, ev.n ? ev.med : undefined, XL.MULT);
    st2("q1", "Lower quartile", (c) => `QUARTILE(${c}${R.peer0}:${c}${endP},1)`, pe.n ? pe.q1 : undefined, ev.n ? ev.q1 : undefined, XL.MULT);
    st2("q3", "Upper quartile", (c) => `QUARTILE(${c}${R.peer0}:${c}${endP},3)`, pe.n ? pe.q3 : undefined, ev.n ? ev.q3 : undefined, XL.MULT);
    R.impl = r;
    put(ws, r, 1, "Value per share at the median multiple (₹)");
    put(ws, r, 2, { f: `IFERROR(B${R.med}*${st.ref("eps_basic_diluted")},"")`, r: pe.n ? pe.mid : undefined }, { fmt: XL.RS });
    put(ws, r, 3, { f: `IFERROR((C${R.med}*${st.ref("d_ebitda")}-${st.ref("d_lease_liabilities")}-${st.ref("d_borrowings")}+${st.ref("d_cash_liquid")}-${st.ref("non_controlling_interest")})/${B("shares")},"")`, r: ev.n ? ev.mid : undefined }, { fmt: XL.RS });
    put(ws, r, 5, "P/E × EPS; EV/EBITDA × EBITDA less leases and debt, plus cash, per share.", { color: C.GREY, size: 9 });
    r += 2;
    header(ws, r++, ["What today's price implies (reverse DCF, base case)", "Value", "", "", "How"]);
    R.ig = r;
    put(ws, r, 1, "Revenue growth needed in years 1–5");
    put(ws, r, 2, price && isNum(res.impliedGrowth) ? res.impliedGrowth : null, { fmt: XL.PCT });
    put(ws, r, 5, price ? "Worked out by the app at the price above. To redo here: Data > What-If Analysis > Goal Seek, set DCF base value per share to the price by changing DCF C6." : "Enter a price in the app to work this out.", { color: C.GREY, size: 9 });
    r++;
    R.im = r;
    put(ws, r, 1, "Or: cash EBITDA margin needed by year 5");
    put(ws, r, 2, price && isNum(res.impliedMargin) ? res.impliedMargin : null, { fmt: XL.PCT });
    put(ws, r, 5, "Holding base-case growth; Goal Seek on DCF C8 instead.", { color: C.GREY, size: 9 });
    printSetup(ws);
    return { R, B: (k) => `Market!$B$${R[k]}` };
  }

  // ---------------------------------------------------------------- sheet: DCF
  function dcfSheet(wb, st, ms, vp) {
    const ws = wb.addWorksheet("DCF");
    const { s, f, res } = vp, V = ER.RULES.VALUATION, N = V.horizon_years, FD = V.fade_from_year, MN = V.margin_years;
    const keys = ["worst", "base", "best"].filter((k) => s.scen[k]), how = howSet(vp);
    const SC = Object.fromEntries(keys.map((k, i) => [k, colL(2 + i)]));
    title(ws, "Discounted cash flow: worst, base and best cases (₹ crore)",
      "Cash flows are after lease payments (the pre-Ind AS 116 view), so lease liabilities are not deducted again. Blue = assumption you can change. Black = formula.");
    widths(ws, [50]);
    for (let c = 2; c <= N + 1; c++) ws.getColumn(c).width = 12;
    const A = { prob: 5, g1: 6, gT: 7, mT: 8, dep: 9, capex: 10, nwc: 11, wshift: 12, wacc: 13, spread: 14, ronic: 15, tax: 16 };
    header(ws, 4, ["Assumptions", ...keys.map((k) => s.scen[k].label), "How the default was set", ...Array(N - keys.length - 1).fill("")]);
    ws.getCell(4, 2 + keys.length).alignment = { horizontal: "left" };
    const rowIn = (key, label, prop, fmt, note) => {
      put(ws, A[key], 1, label);
      keys.forEach((k) => put(ws, A[key], colN(k), s.scen[k][prop], { color: XL.BLUE, fmt }));
      put(ws, A[key], 2 + keys.length, note, { color: C.GREY, size: 9 });
    };
    const colN = (k) => 2 + keys.indexOf(k);
    rowIn("prob", "Probability", "prob", XL.PCT0, how.prob);
    rowIn("g1", `Revenue growth, years 1–${FD}`, "g1", XL.PCT, how.g1);
    rowIn("gT", `Terminal growth (after year ${N})`, "gT", XL.PCT, how.gT);
    rowIn("mT", `Cash EBITDA margin reached by year ${MN}`, "mT", XL.PCT, how.mT);
    rowIn("dep", "Depreciation on owned assets, % of revenue", "dep", XL.PCT2, how.dep);
    rowIn("capex", "Capex, % of revenue", "capex", XL.PCT2, how.capex);
    rowIn("nwc", "Working capital, % of the change in revenue", "nwc", XL.PCT2, how.nwc);
    rowIn("wshift", "WACC adjustment", "waccShift", XL.PCT2, how.waccShift);
    put(ws, A.wacc, 1, "WACC", { bold: true });
    keys.forEach((k) => put(ws, A.wacc, colN(k), { f: `${ms.B("wacc")}+${SC[k]}${A.wshift}`, r: res.scen[k].inputs.wacc }, { fmt: XL.PCT2, bold: true }));
    put(ws, A.wacc, 2 + keys.length, "From the Market sheet, plus the adjustment.", { color: C.GREY, size: 9 });
    rowIn("spread", "Return on new capital above WACC", "ronicSpread", XL.PCT2, how.ronicSpread);
    put(ws, A.ronic, 1, "Return on new capital (terminal period)");
    keys.forEach((k) => put(ws, A.ronic, colN(k), { f: `MAX(${SC[k]}${A.wacc}+${SC[k]}${A.spread},${SC[k]}${A.gT}+0.01)`, r: res.scen[k].inputs.ronic }, { fmt: XL.PCT2 }));
    put(ws, A.ronic, 2 + keys.length, "At least terminal growth + 1 pp.", { color: C.GREY, size: 9 });
    put(ws, A.tax, 1, "Tax rate");
    keys.forEach((k) => put(ws, A.tax, colN(k), { f: ms.B("tax"), r: vp.mk.tax }, { fmt: XL.PCT2, color: XL.GREENLINK }));
    // starting point
    const S = { rev: 19, m0: 20, nc: 21, nci: 22, sh: 23, mid: 24, price: 25 };
    header(ws, 18, ["Starting point", "Value", "", "", "Source", ...Array(N - 5).fill("")]);
    ws.getCell(18, 5).alignment = { horizontal: "left" };
    const sp = (key, label, v, fmt, note, o = {}) => { put(ws, S[key], 1, label); put(ws, S[key], 2, v, { fmt, ...o }); put(ws, S[key], 5, note, { color: C.GREY, size: 9 }); };
    const y1 = st.years[st.years.length - 1];
    sp("rev", `Revenue, ${y1}`, { f: st.ref("revenue_from_operations"), r: f.rev }, XL.NUM, "Financials sheet.", { color: XL.GREENLINK });
    sp("m0", `Cash EBITDA margin, ${y1}`, { f: `${st.ref("d_cash_ebitda")}/${st.ref("revenue_from_operations")}`, r: f.m0 }, XL.PCT, "EBITDA less lease principal and interest paid, over revenue.", { color: XL.GREENLINK });
    sp("nc", "Net cash excluding leases", { f: `${st.ref("d_cash_liquid")}-${st.ref("d_borrowings")}`, r: f.netCash }, XL.NUM, "Cash and liquid investments − borrowings.", { color: XL.GREENLINK });
    sp("nci", "Non-controlling interest", { f: st.ref("non_controlling_interest"), r: f.nci }, XL.NUM, "Deducted from equity value.", { color: XL.GREENLINK });
    sp("sh", "Shares outstanding (crore)", { f: ms.B("shares"), r: f.shares }, XL.SH, "Market sheet.", { color: XL.GREENLINK });
    sp("mid", "Mid-year discounting (1 = on, 0 = off)", s.midYear ? 1 : 0, "0", "Cash arrives through the year, not on its last day.", { color: XL.BLUE });
    sp("price", "Share price (₹)", { f: `IF(N(${ms.B("price")})>0,${ms.B("price")},"")`, r: res.price || undefined }, XL.RS2, "Market sheet.", { color: XL.GREENLINK });

    const blocks = {};
    keys.forEach((k, bi) => {
      const R0 = 28 + bi * 27, sc = s.scen[k], d = res.scen[k], X = (a) => `$${SC[k]}$${A[a]}`;
      const L = { hdr: R0, yr: R0 + 1, g: R0 + 2, rev: R0 + 3, m: R0 + 4, e: R0 + 5, d: R0 + 6, ebit: R0 + 7, tax: R0 + 8, nopat: R0 + 9, cap: R0 + 10,
        nwc: R0 + 11, fcff: R0 + 12, df: R0 + 13, pv: R0 + 14, sum: R0 + 16, tv: R0 + 17, pvtv: R0 + 18, ev: R0 + 19, nc: R0 + 20, eq: R0 + 21,
        ps: R0 + 22, tvs: R0 + 23, exit: R0 + 24, up: R0 + 25 };
      blocks[k] = L;
      const rows = d.rows || [];
      header(ws, L.hdr, [`${sc.label} case (${pc(sc.prob, 0)} weight)`, ...rows.map((x) => x.year)], { fill: k === "base" ? C.RED : XL.HEAD });
      const label = (key, t, o) => put(ws, L[key], 1, t, o);
      label("yr", "Year"); label("g", "Revenue growth"); label("rev", "Revenue"); label("m", "Cash EBITDA margin"); label("e", "Cash EBITDA (after lease payments)");
      label("d", "Depreciation, owned assets"); label("ebit", "EBIT (after lease costs)"); label("tax", "Tax on EBIT"); label("nopat", "NOPAT");
      label("cap", "Capex"); label("nwc", "Increase in working capital"); label("fcff", "Free cash flow to the firm", { bold: true });
      label("df", "Discount factor"); label("pv", "Present value");
      for (let t = 1; t <= N; t++) {
        const c = 1 + t, Lc = colL(c), Pc = colL(c - 1), row = rows[t - 1] || {};
        put(ws, L.yr, c, t, { fmt: "0" });
        put(ws, L.g, c, { f: `IF(${Lc}${L.yr}<=${FD},${X("g1")},${X("g1")}+(${X("gT")}-${X("g1")})*(${Lc}${L.yr}-${FD})/${N - FD})`, r: row.g }, { fmt: XL.PCT });
        put(ws, L.rev, c, { f: t === 1 ? `$B$${S.rev}*(1+${Lc}${L.g})` : `${Pc}${L.rev}*(1+${Lc}${L.g})`, r: row.rev }, { fmt: XL.NUM });
        put(ws, L.m, c, { f: `$B$${S.m0}+(${X("mT")}-$B$${S.m0})*MIN(${Lc}${L.yr},${MN})/${MN}`, r: row.m }, { fmt: XL.PCT });
        put(ws, L.e, c, { f: `${Lc}${L.rev}*${Lc}${L.m}`, r: row.ebitda }, { fmt: XL.NUM });
        put(ws, L.d, c, { f: `${Lc}${L.rev}*${X("dep")}`, r: row.dep }, { fmt: XL.NUM });
        put(ws, L.ebit, c, { f: `${Lc}${L.e}-${Lc}${L.d}`, r: row.ebit }, { fmt: XL.NUM });
        put(ws, L.tax, c, { f: `MAX(0,${Lc}${L.ebit})*${X("tax")}`, r: row.tax }, { fmt: XL.NUM });
        put(ws, L.nopat, c, { f: `${Lc}${L.ebit}-${Lc}${L.tax}`, r: row.nopat }, { fmt: XL.NUM });
        put(ws, L.cap, c, { f: `${Lc}${L.rev}*${X("capex")}`, r: row.capex }, { fmt: XL.NUM });
        put(ws, L.nwc, c, { f: t === 1 ? `(${Lc}${L.rev}-$B$${S.rev})*${X("nwc")}` : `(${Lc}${L.rev}-${Pc}${L.rev})*${X("nwc")}`, r: row.dnwc }, { fmt: XL.NUM });
        put(ws, L.fcff, c, { f: `${Lc}${L.nopat}+${Lc}${L.d}-${Lc}${L.cap}-${Lc}${L.nwc}`, r: row.fcff }, { fmt: XL.NUM, bold: true });
        put(ws, L.df, c, { f: `1/(1+${X("wacc")})^${Lc}${L.yr}`, r: row.df }, { fmt: "0.0000" });
        put(ws, L.pv, c, { f: `${Lc}${L.fcff}*${Lc}${L.df}`, r: row.pv }, { fmt: XL.NUM });
      }
      const LN = colL(1 + N);
      const out = (key, t, f, v, fmt, o = {}) => { put(ws, L[key], 1, t, o); put(ws, L[key], 2, { f, r: v }, { fmt, ...o }); };
      out("sum", "Sum of present values, years 1–" + N, `SUM(B${L.pv}:${LN}${L.pv})`, d.sumPV, XL.NUM);
      out("tv", `Terminal value at year ${N}: NOPAT × (1 + g) × (1 − g / return on new capital) / (WACC − g)`, `${LN}${L.nopat}*(1+${X("gT")})*(1-${X("gT")}/${X("ronic")})/(${X("wacc")}-${X("gT")})`, d.tv, XL.NUM);
      out("pvtv", "Present value of terminal value", `B${L.tv}*${LN}${L.df}`, d.pvTV, XL.NUM);
      out("ev", "Enterprise value (with mid-year adjustment)", `(B${L.sum}+B${L.pvtv})*IF($B$${S.mid}=1,(1+${X("wacc")})^0.5,1)`, d.ev, XL.NUM);
      out("nc", "Add net cash, less non-controlling interest", `$B$${S.nc}-$B$${S.nci}`, f.netCash - f.nci, XL.NUM);
      out("eq", "Equity value", `B${L.ev}+B${L.nc}`, d.equity, XL.NUM);
      out("ps", "Value per share (₹)", `B${L.eq}/$B$${S.sh}`, d.perShare, XL.RS, { bold: true });
      out("tvs", "Share of value from the terminal value", `B${L.pvtv}/(B${L.sum}+B${L.pvtv})`, d.tvShare, XL.PCT);
      out("exit", "Implied exit multiple: terminal value / year-10 cash EBITDA", `B${L.tv}/${LN}${L.e}`, d.exitMultiple, XL.MULT);
      out("up", "Upside / (downside) vs share price", `IF(N($B$${S.price})>0,B${L.ps}/$B$${S.price}-1,"")`, d.upside, XL.PCT);
    });
    // summary and sensitivity
    const SR = 28 + keys.length * 27;
    header(ws, SR, ["Value per share (₹)", ...keys.map((k) => s.scen[k].label), "Weighted"]);
    const wcol = colL(2 + keys.length), kc = keys.map((k) => SC[k]);
    put(ws, SR + 1, 1, "Value per share", { bold: true });
    keys.forEach((k) => put(ws, SR + 1, colN(k), { f: `B${blocks[k].ps}`, r: res.scen[k].perShare }, { fmt: XL.RS, bold: true }));
    put(ws, SR + 1, 2 + keys.length, { f: `SUMPRODUCT(${kc[0]}${A.prob}:${kc[kc.length - 1]}${A.prob},${kc[0]}${SR + 1}:${kc[kc.length - 1]}${SR + 1})/SUM(${kc[0]}${A.prob}:${kc[kc.length - 1]}${A.prob})`, r: res.weighted }, { fmt: XL.RS, bold: true });
    put(ws, SR + 2, 1, "Upside / (downside) vs share price");
    [...keys.map((k) => [colN(k), res.scen[k].upside]), [2 + keys.length, res.weightedUpside]].forEach(([c, v]) =>
      put(ws, SR + 2, c, { f: `IF(N($B$${S.price})>0,${colL(c)}${SR + 1}/$B$${S.price}-1,"")`, r: v }, { fmt: XL.PCT }));
    const sens = res.sensWG, B = blocks.base;
    let sensRow = null;
    if (sens && B) {
      const T = SR + 4;
      sensRow = T;
      put(ws, T, 1, "Base case value per share (₹): WACC down the side, terminal growth across the top", { bold: true });
      put(ws, T + 1, 1, "WACC \\ terminal growth", { bold: true, color: C.GREY });
      const dG = [-0.01, -0.005, 0, 0.005, 0.01], dW = [-0.02, -0.01, 0, 0.01, 0.02];
      const BC = SC.base;
      dG.forEach((dg, j) => put(ws, T + 1, 2 + j, { f: `$${BC}$${A.gT}${dg ? (dg > 0 ? "+" : "-") + Math.abs(dg) : ""}`, r: sens.cols[j] }, { fmt: XL.PCT, bold: true, fill: XL.BAND }));
      dW.forEach((dw, i) => {
        const r = T + 2 + i;
        put(ws, r, 1, { f: `$${BC}$${A.wacc}${dw ? (dw > 0 ? "+" : "-") + Math.abs(dw) : ""}`, r: sens.rows[i] }, { fmt: XL.PCT2, bold: true, fill: XL.BAND });
        dG.forEach((_, j) => {
          const g = `${colL(2 + j)}$${T + 1}`, w = `$A${r}`, LN = colL(1 + N);
          const f = `IF(${w}>${g},((SUMPRODUCT($B$${B.fcff}:$${LN}$${B.fcff},1/(1+${w})^$B$${B.yr}:$${LN}$${B.yr})+$${LN}$${B.nopat}*(1+${g})*(1-${g}/$${BC}$${A.ronic})/(${w}-${g})/(1+${w})^${N})*IF($B$${S.mid}=1,(1+${w})^0.5,1)+$B$${S.nc}-$B$${S.nci})/$B$${S.sh},"")`;
          put(ws, r, 2 + j, { f, r: sens.grid[i][j] }, { fmt: XL.RS, fill: i === 2 && j === 2 ? "FBD5DA" : undefined, bold: i === 2 && j === 2 });
        });
      });
      put(ws, T + 8, 1, "The explicit 10-year cash flows stay as in the base case; only the discount rate and the terminal value change.", { color: C.GREY, size: 9 });
    }
    ws.views = [{ state: "frozen", xSplit: 1, ySplit: 0 }];
    printSetup(ws);
    return { A, S, SC, blocks, SR, wcol, sensRow };
  }

  // ---------------------------------------------------------------- sheet: Sources and checks
  function sourcesSheet(wb, result, vp) {
    const ws = wb.addWorksheet("Sources and checks");
    title(ws, "Sources and checks", "Decisions the rules made, checks that did not pass, where market inputs came from, and the page behind every figure.");
    widths(ws, [10, 34, 60, 22, 16, 14, 9, 14, 70]);
    let r = 4;
    put(ws, r++, 1, "Decisions", { bold: true, size: 12 });
    header(ws, r++, ["#", "Item", "Detail", "Decision", "Status", "Why"]);
    const d0 = r;
    result.items.forEach((it, i) => {
      put(ws, r, 1, i + 1);
      put(ws, r, 2, it.item, { wrap: true });
      put(ws, r, 3, it.detail, { wrap: true, size: 9 });
      put(ws, r, 4, it.decision || "", { wrap: true });
      const c = put(ws, r, 5, it.status, { fill: it.status === "Pending" ? XL.YELLOW : undefined, bold: it.status === "Pending" });
      c.dataValidation = { type: "list", allowBlank: false, formulae: ['"Pending,Auto-approved,Approved,Rejected"'] };
      put(ws, r, 6, it.note || "", { wrap: true, size: 9 });
      ws.mergeCells(r, 6, r, 9);
      r++;
    });
    if (!result.items.length) put(ws, r++, 2, "Nothing needed a decision.", { color: C.GREY });
    const d1 = Math.max(d0, r - 1);
    r++;
    const fails = result.findings.filter((x) => x.severity !== "info");
    put(ws, r++, 1, `Checks: ${result.findings.length} run, ${result.findings.length - fails.length} passed`, { bold: true, size: 12 });
    if (fails.length) {
      header(ws, r++, ["Year", "Basis", "Check", "Result", "Message"]);
      for (const x of fails) {
        put(ws, r, 1, x.fy); put(ws, r, 2, x.basis); put(ws, r, 3, x.rule); put(ws, r, 4, x.severity === "error" ? "Failed" : "Note", { color: x.severity === "error" ? C.BAD : C.WARN, bold: true });
        put(ws, r, 5, x.message, { wrap: true, size: 9 }); ws.mergeCells(r, 5, r, 9); r++;
      }
    } else put(ws, r++, 2, "Every balance-sheet, cash-flow and profit tie-out passed.", { color: C.OK });
    r++;
    if (vp) {
      const M = ER.RULES.MARKET;
      put(ws, r++, 1, `Market inputs (reference date: ${M.as_of})`, { bold: true, size: 12 });
      header(ws, r++, ["", "Input", "Source", "Value", "Status"]);
      for (const k of ["rf", "erp", "beta", "credit_spread", "tax", "debt_weight", "nominal_gdp"]) {
        put(ws, r, 2, M[k].label, { wrap: true });
        put(ws, r, 3, `${M[k].source}${M[k].url ? `\n${M[k].url}` : ""}`, { wrap: true, size: 9 });
        put(ws, r, 4, vp.mk[k], { fmt: k === "beta" ? "0.00" : XL.PCT2 });
        put(ws, r, 5, vp.mk[k] === M[k].value ? M[k].status : "Your input");
        r++;
      }
      put(ws, r, 2, "Share price");
      put(ws, r, 3, vp.res.price ? `Entered by you${vp.mk.price_date ? ` (${vp.mk.price_date})` : ""}` : "Not entered", { size: 9 });
      put(ws, r, 4, vp.res.price || null, { fmt: XL.RS2 });
      put(ws, r, 5, vp.res.price ? "Your input" : "Missing");
      r += 2;
    }
    const basis = result.basis;
    const srcs = result.sources.filter((s) => s.basis === basis).sort((a, b) => (a.stmt + a.metric + a.fy).localeCompare(b.stmt + b.metric + b.fy));
    put(ws, r++, 1, `Where each figure came from (${basis})`, { bold: true, size: 12 });
    header(ws, r++, ["Year", "Line item", "Printed label", "File", "Page", "As printed", "Unit", "Report", "Printed line"]);
    const label = Object.fromEntries(Object.values(STATEMENT_ROWS).flat().map(([l, k]) => [k, l]));
    for (const s of srcs) {
      put(ws, r, 1, s.fy); put(ws, r, 2, label[s.metric] || s.metric); put(ws, r, 3, s.label, { size: 9 }); put(ws, r, 4, s.doc, { size: 9 });
      put(ws, r, 5, s.page); put(ws, r, 6, s.value, { fmt: "#,##0.00" }); put(ws, r, 7, s.unit, { size: 9 });
      put(ws, r, 8, s.kind === "own report" ? "Own year" : "Comparative", { size: 9 }); put(ws, r, 9, String(s.excerpt).slice(0, 160), { size: 9 });
      r++;
    }
    printSetup(ws);
    return { pendingRange: `'Sources and checks'!$E$${d0}:$E$${d1}` };
  }

  // ---------------------------------------------------------------- sheet: Summary
  function summarySheet(ws, result, st, rt, ms, dc, src, vp, company, files = []) {
    const c = context(result), q = quality(result), Y = st.years, first = st.first;
    widths(ws, [44, ...Y.map(() => 13), 4]);
    put(ws, 1, 1, company, { bold: true, size: 18 });
    put(ws, 2, 1, `Equity research summary · ${cap1(result.basis)} statements · ₹ crore · Prepared ${today()}${files.length ? ` · From ${files.join(", ")}` : ""}`, { color: C.GREY, size: 9 });
    let r = 4;
    if (vp && dc) {
      const keys = Object.keys(dc.blocks), res = vp.res;
      header(ws, r++, ["Valuation, ₹ per share", ...keys.map((k) => vp.s.scen[k].label), "Weighted"]);
      put(ws, r, 1, "Value per share", { bold: true });
      keys.forEach((k, i) => put(ws, r, 2 + i, { f: `DCF!${dc.SC[k]}${dc.SR + 1}`, r: res.scen[k].perShare }, { fmt: XL.RS, bold: true, color: XL.GREENLINK }));
      put(ws, r, 2 + keys.length, { f: `DCF!${dc.wcol}${dc.SR + 1}`, r: res.weighted }, { fmt: XL.RS, bold: true, color: XL.GREENLINK });
      const vr = r++;
      put(ws, r, 1, "Probability");
      keys.forEach((k, i) => put(ws, r, 2 + i, { f: `DCF!${dc.SC[k]}${dc.A.prob}`, r: vp.s.scen[k].prob }, { fmt: XL.PCT0, color: XL.GREENLINK }));
      put(ws, r, 2 + keys.length, { f: `SUM(B${r}:${colL(1 + keys.length)}${r})`, r: keys.reduce((a, k) => a + vp.s.scen[k].prob, 0) }, { fmt: XL.PCT0 });
      r++;
      put(ws, r, 1, "Upside / (downside) vs share price");
      [...keys.map((k) => res.scen[k].upside), res.weightedUpside].forEach((v, i) =>
        put(ws, r, 2 + i, { f: `IF(N(${ms.B("price")})>0,${colL(2 + i)}${vr}/${ms.B("price")}-1,"")`, r: v }, { fmt: XL.PCT }));
      r++;
      put(ws, r, 1, "Share price (₹)");
      put(ws, r, 2, { f: `IF(N(${ms.B("price")})>0,${ms.B("price")},"Enter it on the Market sheet")`, r: res.price || "Enter it on the Market sheet" }, { fmt: XL.RS2, color: XL.GREENLINK });
      r++;
      put(ws, r, 1, "WACC (base case)");
      put(ws, r, 2, { f: `DCF!$${dc.SC.base || "C"}$${dc.A.wacc}`, r: res.scen.base ? res.scen.base.inputs.wacc : undefined }, { fmt: XL.PCT2, color: XL.GREENLINK });
      r++;
      if (dc.blocks.base) {
        put(ws, r, 1, "Share of base value from terminal value");
        put(ws, r, 2, { f: `DCF!$B$${dc.blocks.base.tvs}`, r: res.scen.base.tvShare }, { fmt: XL.PCT, color: XL.GREENLINK });
        r++;
      }
      r++;
    }
    header(ws, r++, ["Key figures (₹ crore)", ...Y]);
    const lines = [
      ["Revenue", (j) => ({ f: `Financials!${colL(first + j)}${st.rows.revenue_from_operations}`, r: st.z("revenue_from_operations", Y[j]) }), XL.NUM],
      ["Revenue growth", "Revenue growth", XL.PCT], ["EBITDA margin (Ind AS 116)", "EBITDA margin (Ind AS 116)", XL.PCT],
      ["Cash EBITDA margin (after lease payments)", "Cash EBITDA margin (after lease payments)", XL.PCT],
      ["Profit for the year", (j) => ({ f: `Financials!${colL(first + j)}${st.rows.profit_after_tax}`, r: st.z("profit_after_tax", Y[j]) }), XL.NUM],
      ["ROE", "ROE", XL.PCT], ["ROCE (pre-tax)", "ROCE (pre-tax)", XL.PCT], ["FCF after leases", "FCF after leases", XL.NUM],
      ["Net debt incl. leases (negative = net cash)", "Net debt incl. leases", XL.NUM],
    ];
    const ratioFn = Object.fromEntries(RATIOS_XL.map(([n, tpl, , fn]) => [n, [tpl, fn]]));
    for (const [label, how, fmt] of lines) {
      put(ws, r, 1, label);
      Y.forEach((fy, j) => {
        if (typeof how === "function") { put(ws, r, 2 + j, how(j), { fmt, color: XL.GREENLINK }); return; }
        const [tpl, fn] = ratioFn[how];
        if (tpl.includes("@p") && j === 0) return;
        const v = fn(st.z, fy, Y[j - 1]);
        put(ws, r, 2 + j, { f: `Ratios!${colL(rt.first + j)}${rt.rows[how]}`, r: isFinite(v) ? v : undefined }, { fmt, color: XL.GREENLINK });
      });
      r++;
    }
    r++;
    header(ws, r, ["Quality checks", "Result", "Value", "", "What it measures", ...Array(Math.max(0, Y.length - 4)).fill("")]);
    ws.mergeCells(r, 3, r, 4);
    ws.getCell(r, 5).alignment = { horizontal: "left" };
    r++;
    const tint = { pass: "D9F2E6", watch: "FFF1C2", flag: "FBD5DA", na: "EEEEEE" };
    for (const x of result.quality || []) {
      put(ws, r, 1, x.title);
      put(ws, r, 2, { pass: "Pass", watch: "Watch", flag: "Flag", na: "n/a" }[x.status], { bold: true, fill: tint[x.status], align: "center" });
      put(ws, r, 3, x.value, { align: "left" });
      ws.mergeCells(r, 3, r, 4);
      put(ws, r, 5, x.detail, { size: 9, color: C.GREY });
      r++;
    }
    r++;
    put(ws, r, 1, "Review items pending");
    put(ws, r, 2, { f: `COUNTIF(${src.pendingRange},"Pending")`, r: q.pending.length }, { fmt: "0" });
    r++;
    put(ws, r, 1, "Validation checks");
    put(ws, r, 2, `${q.checks} run; ${q.passed} passed; ${q.errors} failed`);
    r += 2;
    put(ws, r++, 1, "Notes", { bold: true });
    for (const t of [
      `Figures are read from ${result.obs.length.toLocaleString("en-IN")} printed values; every one links to its page on the Sources and checks sheet.`,
      `Market inputs are reference values (${ER.RULES.MARKET.as_of}) plus the share price you enter. Check them before relying on the valuation.`,
      "The DCF is a model on stated assumptions, shown as a range of cases. It is not a recommendation to buy or sell.",
    ]) put(ws, r++, 1, t, { color: C.GREY, size: 9 });
    ws.views = [{ state: "frozen", xSplit: 0, ySplit: 3 }];
    printSetup(ws, false);
  }

  async function buildExcel(result, { ExcelJS, JSZip, company, files = [], valuation }) {
    const wb = new ExcelJS.Workbook();
    wb.creator = "Equity Research Desk";
    wb.calcProperties.fullCalcOnLoad = true;
    const summary = wb.addWorksheet("Summary", { properties: { tabColor: { argb: "FFE4002B" } } });
    const st = financialsSheet(wb, result);
    const rt = ratiosSheet(wb, st);
    const vp = valuationPack(result, valuation);
    let dc = null, ms = null;
    if (vp) {
      ms = marketSheet(wb, st, vp); // the DCF links to the market sheet, so it is built first, then the tabs are reordered
      dc = dcfSheet(wb, st, ms, vp);
    }
    const src = sourcesSheet(wb, result, vp);
    summarySheet(summary, result, st, rt, ms, dc, src, vp, company, files);
    const order = ["Summary", "Financials", "Ratios", "DCF", "Market", "Sources and checks"];
    wb.worksheets.forEach((w) => { const i = order.indexOf(w.name); w.orderNo = i >= 0 ? i : 99; });
    const raw = await wb.xlsx.writeBuffer();
    const Z = JSZip || root.JSZip;
    return Z ? repackZip(raw, Z, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet") : raw;
  }

  /** Re-zip without directory entries (some viewers refuse such files); for decks also write the theme. */
  async function repackZip(buf, Z, mimeType = "application/vnd.openxmlformats-officedocument.presentationml.presentation", theme = null) {
    const src = await Z.loadAsync(buf), out = new Z();
    const names = Object.keys(src.files).filter((n) => !src.files[n].dir);
    for (const n of names) {
      if (theme && n.endsWith(".xml") && (n === "ppt/theme/theme1.xml" || n.startsWith("ppt/charts/"))) {
        let xml = await src.files[n].async("string");
        if (n === "ppt/theme/theme1.xml") xml = themeXml(xml, theme);
        xml = xml.split('<c:crossesAt val="autoZero"/>').join('<c:crosses val="autoZero"/>');
        out.file(n, xml, { createFolders: false });
      } else out.file(n, await src.files[n].async("uint8array"), { createFolders: false });
    }
    return out.generateAsync({ type: "arraybuffer", compression: "DEFLATE", mimeType });
  }
  const SLOTS = ["dk1", "lt1", "dk2", "lt2", "accent1", "accent2", "accent3", "accent4", "accent5", "accent6", "hlink", "folHlink"];
  function themeXml(xml, theme) {
    const name = String(theme.name).replace(/[&<>"]/g, "");
    const scheme = `<a:clrScheme name="${name}">` + SLOTS.map((k) => `<a:${k}><a:srgbClr val="${theme.colors[k]}"/></a:${k}>`).join("") + "</a:clrScheme>";
    let out = xml.replace(/<a:clrScheme\b[\s\S]*?<\/a:clrScheme>/, () => scheme);
    if (theme.font) out = out.replace(/(<a:(?:majorFont|minorFont)>\s*<a:latin typeface=")[^"]*"/g, (_, h) => `${h}${theme.font}"`);
    return out;
  }

  const ERX = { buildExcel, repackZip, context, kpis, observations, quality, valuationPack, howSet, takeaways, STATEMENT_ROWS, SERIES, C, F, gv, rv };
  root.ERX = ERX;
  if (typeof module !== "undefined" && module.exports) module.exports = ERX;
})(typeof window !== "undefined" ? window : globalThis);
