/* Equity Research Desk: PowerPoint deck (PptxGenJS 3.12). Needs engine.js and exports.js.
 * buildPptx(result, {PptxGenJS, JSZip, company, files, valuation, outputType}) -> ArrayBuffer (or Buffer in Node)
 * 16:9, fourteen slides, native charts and tables so everything stays editable.
 */
(function (root) {
  "use strict";
  const ER = root.ER || (typeof require !== "undefined" ? require("./engine.js") : null);
  const ERX = root.ERX || (typeof require !== "undefined" ? require("./exports.js") : null);
  const isNum = ER.isNum, { C, F } = ERX;
  const { pc, rs, xx, signPct, cap1, nIN0, today } = F;

  const THEME = { name: "Equity Research Desk", font: "Arial",
    colors: { dk1: "111111", lt1: "FFFFFF", dk2: "1C1C1C", lt2: "F5F5F3", accent1: "E4002B", accent2: "2563EB", accent3: "00A383", accent4: "6B6B6B", accent5: "8A5D00", accent6: "B42318", hlink: "2563EB", folHlink: "6B6B6B" } };
  const X0 = 0.6, WIDE = 12.133, TOP = 1.95, BOTTOM = 6.85;
  const mixHex = (hex, t) => rgbHex([0, 2, 4].map((i) => Math.round(255 - (255 - parseInt(hex.slice(i, i + 2), 16)) * t)));
  const rgbHex = (a) => a.map((v) => v.toString(16).padStart(2, "0")).join("").toUpperCase();
  const safe = (s) => String(s).replace(/&/g, "and").replace(/[<>]/g, "");

  async function buildPptx(result, { PptxGenJS, JSZip, company, files = [], valuation, outputType = "arraybuffer" }) {
    const pres = new PptxGenJS();
    pres.layout = "LAYOUT_WIDE";
    pres.author = "Equity Research Desk";
    pres.company = "Equity Research Desk";
    pres.title = `${safe(company)}: equity research summary`;
    pres.theme = { headFontFace: "Arial", bodyFontFace: "Arial" };
    const c = ERX.context(result), q = ERX.quality(result), obs = ERX.observations(c), vp = ERX.valuationPack(result, valuation);
    const Y = c.years, y1 = c.y1, cats = Y.map((y) => y.replace("FY20", "FY"));
    const gv = (k, y) => ERX.gv(c, k, y), rv = (k, y) => ERX.rv(c, k, y);
    const z0 = (v) => (isNum(v) ? v : 0);
    const cashMargin = (y) => (z0(gv("d_ebitda", y)) + z0(gv("lease_principal_paid", y)) + z0(gv("lease_interest_paid", y))) / gv("revenue_from_operations", y);
    const r = vp ? vp.res : null;

    // ---------------- layouts
    pres.defineSlideMaster({
      title: "ERD_DARK", background: { color: "111111" },
      objects: [{ placeholder: { options: { name: "title", type: "title", x: X0, y: 2.2, w: 7.7, h: 1.7, fontSize: 44, bold: true, color: "FFFFFF", valign: "top", align: "left", margin: 0 }, text: "" } }],
    });
    pres.defineSlideMaster({
      title: "ERD_CONTENT", background: { color: "FFFFFF" },
      objects: [
        { text: { text: `${safe(company)} · ₹ crore unless stated · model output, not investment advice`, options: { x: X0, y: 7.02, w: 9, h: 0.3, fontSize: 9, color: "9A9A9A", margin: 0 } } },
        { placeholder: { options: { name: "kicker", type: "body", x: X0, y: 0.42, w: WIDE, h: 0.32, fontSize: 11, bold: true, color: "E4002B", charSpacing: 1.5, margin: 0, valign: "top", align: "left" }, text: "" } },
        { placeholder: { options: { name: "title", type: "title", x: X0, y: 0.78, w: WIDE, h: 1.0, fontSize: 28, bold: true, color: "111111", valign: "top", align: "left", margin: 0 }, text: "" } },
      ],
      slideNumber: { x: 12.33, y: 7.02, w: 0.4, h: 0.3, fontSize: 9, color: "9A9A9A", align: "right" },
    });
    let sectionNow = "";
    const slide = (sectionTitle, kicker, title, notes) => {
      if (sectionTitle !== sectionNow) { pres.addSection({ title: sectionTitle }); sectionNow = sectionTitle; }
      const s = pres.addSlide({ masterName: "ERD_CONTENT", sectionTitle });
      s.addText(kicker.toUpperCase(), { placeholder: "kicker" });
      s.addText(title, { placeholder: "title" });
      if (notes) s.addNotes(notes);
      return s;
    };
    const tx = (s, text, o) => s.addText(text, { margin: 0, isTextBox: true, color: "111111", fontSize: 14, valign: "top", ...o });
    const card = (s, x, y, w, h, color = "F5F5F3", name) => s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x, y, w, h, rectRadius: 0.1, fill: { color }, line: { color, width: 0 }, objectName: name });
    const stat = (s, x, y, w, value, label, note, tone, size = 34) => {
      tx(s, value, { x, y, w, h: size / 60, fontSize: size, bold: true });
      tx(s, label, { x, y: y + size / 60 + 0.05, w, h: 0.32, fontSize: 12, color: "6B6B6B" });
      if (note) tx(s, note, { x, y: y + size / 60 + 0.36, w, h: 0.3, fontSize: 11, bold: !!tone, color: tone === "good" ? C.OK : tone === "bad" ? C.BAD : "6B6B6B" });
    };
    const AX = { catAxisLabelColor: "6B6B6B", valAxisLabelColor: "6B6B6B", catAxisLabelFontSize: 11, valAxisLabelFontSize: 10, catAxisLabelFontFace: "Arial", valAxisLabelFontFace: "Arial",
      valGridLine: { color: "E3E3E0", size: 0.75 }, catGridLine: { style: "none" }, catAxisLineShow: false, valAxisLineShow: false, legendFontFace: "Arial", legendFontSize: 11, legendColor: "6B6B6B",
      dataLabelFontFace: "Arial", dataLabelFontSize: 10, dataLabelColor: "111111", plotArea: { fill: { color: "FFFFFF" } } };
    const bar = (s, series, o) => s.addChart(pres.charts.BAR, series, { barDir: "col", ...AX, showLegend: series.length > 1, legendPos: "b", barGapWidthPct: 55,
      showValue: series.length === 1, dataLabelPosition: "outEnd", dataLabelFormatCode: "#,##0", valAxisLabelFormatCode: "#,##0", chartColors: ERX.SERIES.slice(0, series.length), ...o });
    const line = (s, series, o) => s.addChart(pres.charts.LINE, series, { ...AX, showLegend: series.length > 1, legendPos: "b", lineSize: 2.5, lineDataSymbol: "circle", lineDataSymbolSize: 7,
      valAxisLabelFormatCode: "0%", chartColors: ERX.SERIES.slice(0, series.length), ...o });
    const ser = (name, f) => ({ name, labels: cats, values: Y.map((y) => { const v = f(y); return isNum(v) ? v : null; }) });

    // ================================================================ 1. title
    pres.addSection({ title: "Summary" }); sectionNow = "Summary";
    const s1 = pres.addSlide({ masterName: "ERD_DARK", sectionTitle: "Summary" });
    tx(s1, "EQUITY RESEARCH SUMMARY", { x: X0, y: 0.62, w: 7.7, h: 0.4, fontSize: 14, bold: true, color: "FF3B55", charSpacing: 2 });
    s1.addText(company, { placeholder: "title" });
    tx(s1, `${cap1(c.basis)} statements · ${c.y0}–${y1} · ₹ crore`, { x: X0, y: 4.05, w: 7.7, h: 0.45, fontSize: 18, color: "C8C8C8" });
    tx(s1, `Prepared ${today()}${files.length ? ` · from ${files.join(", ")}` : ""}`, { x: X0, y: 6.55, w: 7.7, h: 0.35, fontSize: 12, color: "9A9A9A" });
    if (r && isNum(r.weighted)) {
      card(s1, 8.75, 1.25, 3.98, 5.0, "1E1E1E", "Valuation panel");
      tx(s1, "Probability-weighted value", { x: 9.05, y: 1.55, w: 3.4, h: 0.35, fontSize: 13, color: "AAAAAA" });
      tx(s1, rs(r.weighted), { x: 9.05, y: 1.95, w: 3.5, h: 0.95, fontSize: 52, bold: true, color: "FFFFFF" });
      tx(s1, "per share · DCF, three cases", { x: 9.05, y: 2.95, w: 3.4, h: 0.3, fontSize: 12, color: "AAAAAA" });
      vp.keys.forEach((k, i) => {
        const yy = 3.55 + i * 0.55, d = r.scen[k];
        tx(s1, `${vp.s.scen[k].label} (${pc(vp.s.scen[k].prob, 0)})`, { x: 9.05, y: yy, w: 2.0, h: 0.4, fontSize: 14, color: k === "base" ? "FFFFFF" : "AAAAAA", bold: k === "base" });
        tx(s1, d.ok ? rs(d.perShare) : "–", { x: 10.85, y: yy - 0.03, w: 1.6, h: 0.42, fontSize: 18, bold: true, color: "FFFFFF", align: "right" });
      });
      tx(s1, r.price ? `${signPct(r.weightedUpside, 0)} vs ${rs(r.price)} share price` : "Share price not entered", { x: 9.05, y: 5.45, w: 3.5, h: 0.4, fontSize: 13, bold: !!r.price,
        color: r.price ? (r.weightedUpside >= 0 ? "3CCF91" : "FF7A7A") : "AAAAAA" });
    }
    s1.addNotes(`Summary of ${company} from its published statements. Valuation is a range of three DCF cases with stated assumptions, not a recommendation.`);

    // ================================================================ 2. the short version
    const tk = ERX.takeaways(result, c, vp);
    const s2 = slide("Summary", "Summary", "The short version", "The main findings on one page. Detail follows.");
    const mh = vp ? vp.f.marginHist.filter(([, m]) => isNum(m)) : [];
    const mpk = mh.length ? mh.reduce((a, b) => (b[1] > a[1] ? b : a)) : null;
    stat(s2, X0, TOP, 3.6, pc(obs.cagr), `Revenue growth a year, ${c.y0.replace("FY20", "FY")}–${y1.replace("FY20", "FY")}`, `${signPct(rv("Revenue growth", y1))} in ${y1}`, undefined);
    if (vp) stat(s2, X0, TOP + 1.6, 3.6, pc(vp.f.m0), `Cash EBITDA margin, ${y1}`, mpk && mpk[0] !== y1 ? `Peak ${pc(mpk[1])} in ${mpk[0]}` : "", undefined);
    if (r && isNum(r.weighted)) stat(s2, X0, TOP + 3.2, 3.6, rs(r.weighted), "Weighted value per share", r.price ? `${signPct(r.weightedUpside, 0)} vs ${rs(r.price)} price` : "No share price entered",
      r.price ? (r.weightedUpside >= 0 ? "good" : "bad") : undefined);
    s2.addText(tk.slice(0, 6).map((t, i, a) => ({ text: t, options: { bullet: { indent: 18 }, breakLine: i < a.length - 1, paraSpaceAfter: 10 } })),
      { x: 4.75, y: TOP, w: 7.98, h: 4.9, fontSize: 15, color: "111111", valign: "top", margin: 0, isTextBox: true });

    // ================================================================ 3. growth
    const gNow = rv("Revenue growth", y1);
    const s3 = slide("Financials", "Growth", `Revenue up ${pc(obs.cagr)} a year since ${c.y0}`, obs.growth.join(" "));
    bar(s3, [ser("Revenue, ₹ crore", (y) => gv("revenue_from_operations", y))], { x: X0, y: TOP, w: 8.4, h: 4.9 });
    stat(s3, 9.5, TOP + 0.1, 3.2, signPct(gNow), `Growth in ${y1}`, "", undefined);
    if (obs.gmax) stat(s3, 9.5, TOP + 1.7, 3.2, pc(obs.gmax[1]), `Fastest year (${obs.gmax[0]})`, "", undefined);
    if (obs.gmin) stat(s3, 9.5, TOP + 3.3, 3.2, pc(obs.gmin[1]), `Slowest year (${obs.gmin[0]})`, "", undefined);

    // ================================================================ 4. profitability
    const pk = mpk;
    const s4 = slide("Financials", "Profitability", vp && pk && pk[0] !== y1 ? `Cash EBITDA margin ${pc(vp.f.m0)} in ${y1}, from ${pc(pk[1])} in ${pk[0]}` : `EBITDA margin ${pc(rv("EBITDA margin", y1))} in ${y1}`,
      obs.margins.join(" "));
    line(s4, [ser("EBITDA (Ind AS 116)", (y) => rv("EBITDA margin", y)), ser("Cash EBITDA after lease payments", cashMargin), ser("Profit", (y) => rv("PAT margin", y))], { x: X0, y: TOP, w: 8.6, h: 4.9 });
    card(s4, 9.55, TOP, 3.18, 4.9, "F5F5F3", "Note card");
    tx(s4, "Two EBITDA views", { x: 9.8, y: TOP + 0.25, w: 2.7, h: 0.4, fontSize: 15, bold: true });
    tx(s4, "Ind AS 116 EBITDA leaves out rent on leased hubs, offices and aircraft. Cash EBITDA subtracts those lease payments: it is the margin the business keeps after paying for them, and it is the margin the valuation uses.",
      { x: 9.8, y: TOP + 0.75, w: 2.7, h: 3.9, fontSize: 13, color: "444444" });

    // ================================================================ 5. returns and cash
    const pb = (result.quality || []).find((x) => x.id === "profit_backed");
    const s5 = slide("Financials", "Returns and cash", `ROE ${pc(rv("ROE", y1))} in ${y1}${pb && pb.value !== "–" ? `; cash after leases ${pb.value} profit` : ""}`, [...obs.returns, ...obs.cash].join(" "));
    line(s5, [ser("ROE", (y) => rv("ROE", y)), ser("ROCE (pre-tax)", (y) => rv("ROCE (pre-tax)", y))], { x: X0, y: TOP, w: 5.9, h: 4.9, showTitle: true, title: "Returns", titleFontSize: 13, titleColor: "111111", titleFontFace: "Arial" });
    bar(s5, [ser("Operating cash flow", (y) => gv("cash_from_operations", y)), ser("Free cash flow after leases", (y) => rv("FCF after leases", y))],
      { x: 6.83, y: TOP, w: 5.9, h: 4.9, showTitle: true, title: "Cash generation, ₹ crore", titleFontSize: 13, titleColor: "111111", titleFontFace: "Arial" });

    // ================================================================ 6. balance sheet
    const nd = rv("Net debt excl. leases", y1), leases = gv("d_lease_liabilities", y1);
    const s6 = slide("Financials", "Balance sheet", isNum(nd) && nd < 0 ? `Net cash ₹${nIN0.format(-nd)} cr, beside ₹${nIN0.format(leases)} cr of lease liabilities` : `Net debt ₹${nIN0.format(nd)} cr plus ₹${nIN0.format(leases)} cr of leases`,
      obs.balance.join(" "));
    bar(s6, [ser("Cash and liquid investments", (y) => gv("d_cash_and_liquid_investments", y)), ser("Borrowings", (y) => gv("d_borrowings", y)), ser("Lease liabilities", (y) => gv("d_lease_liabilities", y))],
      { x: X0, y: TOP, w: 8.4, h: 4.9 });
    const rd1 = rv("Receivable days", y1), rd0 = rv("Receivable days", c.y0);
    stat(s6, 9.5, TOP + 0.1, 3.2, isNum(rd1) ? `${rd1.toFixed(0)} days` : "–", `Receivable days, ${y1}`, isNum(rd0) ? `${rd0.toFixed(0)} in ${c.y0}` : "", isNum(rd1) && isNum(rd0) ? (rd1 <= rd0 ? "good" : "bad") : undefined, 30);
    stat(s6, 9.5, TOP + 1.7, 3.2, xx(rv("Interest cover", y1)), `Interest cover, ${y1}`, "EBIT / finance costs", undefined, 30);
    stat(s6, 9.5, TOP + 3.3, 3.2, xx(rv("Net debt incl. leases / EBITDA", y1), 2), "Net debt incl. leases / EBITDA", "", undefined, 30);

    // ================================================================ 7. quality
    const s7 = slide("Financials", "Earnings quality", `${q.pass} of ${q.total} checks pass${q.flag ? `, ${q.flag} flagged` : ""}${q.watch ? `, ${q.watch} to watch` : ""}`,
      "Each check compares the reported numbers with a threshold from the decision rules. Watch and flag are prompts to read the notes, not verdicts.");
    const QS = result.quality || [], cols = 4, gap = 0.15, tw = (WIDE - gap * (cols - 1)) / cols, th = 1.08;
    const PILL = { pass: ["PASS", C.OK], watch: ["WATCH", C.WARN], flag: ["FLAG", C.BAD], na: ["N/A", "6B6B6B"] };
    QS.slice(0, 16).forEach((x, i) => {
      const cx = X0 + (i % cols) * (tw + gap), cy = TOP - 0.05 + Math.floor(i / cols) * (th + gap);
      card(s7, cx, cy, tw, th, x.status === "flag" ? "FBE9EC" : "F5F5F3", `Check ${x.title}`);
      const [lab, col] = PILL[x.status];
      s7.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: cx + 0.15, y: cy + 0.15, w: 0.72, h: 0.26, rectRadius: 0.13, fill: { color: col }, line: { color: col, width: 0 } });
      tx(s7, lab, { x: cx + 0.15, y: cy + 0.15, w: 0.72, h: 0.26, fontSize: 9, bold: true, color: "FFFFFF", align: "center", valign: "middle" });
      tx(s7, x.title, { x: cx + 0.15, y: cy + 0.5, w: tw - 0.3, h: 0.28, fontSize: 12.5, bold: true });
      tx(s7, x.value, { x: cx + 0.15, y: cy + 0.77, w: tw - 0.3, h: 0.26, fontSize: 11, color: "6B6B6B" });
    });

    if (vp) {
      const sc = vp.s.scen, keys = vp.keys, base = r.scen.base, mk = vp.mk, cc = r.cc, M0 = ER.RULES.MARKET;
      // ============================================================ 8. market
      const m = r.market;
      const s8 = slide("Valuation", "Market", r.price && m ? `At ${rs(r.price)}: ${xx(m.pe)} ${vp.f.year} earnings, ${xx(m.evEbitdaPost)} EBITDA` : "Cost of capital; share price not entered",
        `Market inputs are reference values as of ${M0.as_of}; the share price is entered by the user. ${M0.why}`);
      if (r.price && m) {
        const T6 = [["Market cap", `₹${nIN0.format(m.mcap)} cr`, ""], [`P/E, ${vp.f.year}`, xx(m.pe), `annual EPS ₹${vp.f.eps.toFixed(1)}`], ["EV / EBITDA", xx(m.evEbitdaPost), "Ind AS 116, EV incl. leases"],
          ["EV / cash EBITDA", xx(m.evEbitdaPre), "after lease payments"], ["Price / book", xx(m.pb), ""], ["FCF yield", pc(m.fcfYield), `dividend yield ${pc(m.divYield)}`]];
        const w3 = (6.9 - 0.3) / 2, h3 = 1.5;
        T6.forEach(([l, v, n], i) => {
          const cx = X0 + (i % 2) * (w3 + 0.3), cy = TOP + Math.floor(i / 2) * (h3 + 0.2);
          card(s8, cx, cy, w3, h3, "F5F5F3", l);
          tx(s8, l, { x: cx + 0.25, y: cy + 0.2, w: w3 - 0.5, h: 0.3, fontSize: 12, color: "6B6B6B", bold: true });
          tx(s8, v, { x: cx + 0.25, y: cy + 0.52, w: w3 - 0.5, h: 0.55, fontSize: 28, bold: true });
          if (n) tx(s8, n, { x: cx + 0.25, y: cy + 1.1, w: w3 - 0.5, h: 0.28, fontSize: 11, color: "6B6B6B" });
        });
      } else {
        card(s8, X0, TOP, 6.9, 4.9, "F5F5F3", "Price missing");
        tx(s8, "Enter today's share price", { x: X0 + 0.35, y: TOP + 0.4, w: 6.2, h: 0.5, fontSize: 22, bold: true });
        tx(s8, "On the Market screen, type the latest closing price. The deck then shows market value, multiples, upside against each case and the growth the price implies.",
          { x: X0 + 0.35, y: TOP + 1.1, w: 6.2, h: 1.6, fontSize: 15, color: "444444" });
      }
      const ex = 7.85, ew = 4.88;
      card(s8, ex, TOP, ew, 4.9, "111111", "Cost of capital");
      tx(s8, "Cost of capital", { x: ex + 0.3, y: TOP + 0.25, w: ew - 0.6, h: 0.4, fontSize: 15, bold: true, color: "FFFFFF" });
      const rowsCC = [["Risk-free rate (G-sec)", pc(mk.rf, 2)], [`+ Beta ${mk.beta.toFixed(2)} × equity premium ${pc(mk.erp, 1)}`, pc(mk.beta * mk.erp, 2)], ["= Cost of equity", pc(cc.ke, 2)],
        ["Cost of debt after tax", pc(cc.kdAT, 2)], [`Debt weight (${cc.weights === "market" ? "market value" : "default"})`, pc(cc.wD, 1)]];
      rowsCC.forEach(([l, v], i) => {
        const yy = TOP + 0.85 + i * 0.52;
        tx(s8, l, { x: ex + 0.3, y: yy, w: ew - 1.7, h: 0.4, fontSize: 13, color: i === 2 ? "FFFFFF" : "BBBBBB", bold: i === 2 });
        tx(s8, v, { x: ex + ew - 1.4, y: yy, w: 1.1, h: 0.4, fontSize: 14, bold: true, color: "FFFFFF", align: "right" });
      });
      tx(s8, "WACC", { x: ex + 0.3, y: TOP + 3.6, w: 2, h: 0.5, fontSize: 18, bold: true, color: "FFFFFF" });
      tx(s8, pc(cc.wacc, 2), { x: ex + ew - 2.3, y: TOP + 3.48, w: 2.0, h: 0.65, fontSize: 30, bold: true, color: "FF3B55", align: "right" });
      tx(s8, `Reference inputs (${M0.as_of}): RBI/FBIL, Damodaran, CRISIL/ICRA. Beta is a neutral 1.00 unless changed.`, { x: ex + 0.3, y: TOP + 4.25, w: ew - 0.6, h: 0.5, fontSize: 10, color: "9A9A9A" });

      // ============================================================ 9. scenarios
      const s9 = slide("Valuation", "Valuation", isNum(r.weighted) ? `DCF value ${rs(r.low)}–${rs(r.high)} a share; weighted ${rs(r.weighted)}` : "DCF valuation",
        "Ten-year free cash flow after lease payments. Each case sets its own growth, margin, reinvestment and discount rate; the weighted value uses the probabilities shown.");
      const cw = (WIDE - 0.4) / 3;
      keys.forEach((k, i) => {
        const cx = X0 + i * (cw + 0.2), dark = k === "base", d = r.scen[k], s = sc[k], fg = dark ? "FFFFFF" : "111111", mute = dark ? "BBBBBB" : "6B6B6B";
        card(s9, cx, TOP, cw, 4.9, dark ? "111111" : "F5F5F3", `${s.label} case`);
        tx(s9, `${s.label} case`, { x: cx + 0.3, y: TOP + 0.25, w: cw - 1.6, h: 0.4, fontSize: 17, bold: true, color: dark ? "FF3B55" : "111111" });
        tx(s9, `${pc(s.prob, 0)} weight`, { x: cx + cw - 1.6, y: TOP + 0.28, w: 1.3, h: 0.35, fontSize: 12, color: mute, align: "right" });
        tx(s9, d.ok ? rs(d.perShare) : "–", { x: cx + 0.3, y: TOP + 0.75, w: cw - 0.6, h: 0.8, fontSize: 40, bold: true, color: fg });
        tx(s9, r.price && d.ok ? `${signPct(d.upside, 0)} vs share price` : "per share", { x: cx + 0.3, y: TOP + 1.6, w: cw - 0.6, h: 0.32, fontSize: 12, bold: !!r.price,
          color: r.price && d.ok ? (d.upside >= 0 ? (dark ? "3CCF91" : C.OK) : (dark ? "FF7A7A" : C.BAD)) : mute });
        const lines = [["Growth, years 1–5", pc(s.g1)], ["Margin by year 5", pc(s.mT)], ["Terminal growth", pc(s.gT)], ["WACC", d.ok ? pc(d.inputs.wacc) : "–"],
          ["Return on new capital", d.ok ? pc(d.inputs.ronic) : "–"], ["From terminal value", d.ok ? pc(d.tvShare, 0) : "–"]];
        lines.forEach(([l, v], j) => {
          const yy = TOP + 2.2 + j * 0.42;
          tx(s9, l, { x: cx + 0.3, y: yy, w: cw - 1.6, h: 0.34, fontSize: 13, color: mute });
          tx(s9, v, { x: cx + cw - 1.4, y: yy, w: 1.1, h: 0.34, fontSize: 13, bold: true, color: fg, align: "right" });
        });
      });

      // ============================================================ 10. football field
      const ff = r.football || [];
      const where = r.price && isNum(r.low) ? (r.price > r.high ? `The ${rs(r.price)} price sits above even the best case` : r.price < r.low ? `The ${rs(r.price)} price sits below the worst case` : `The ${rs(r.price)} price sits inside the DCF range`) : "How the valuation methods compare";
      const s10 = slide("Valuation", "Valuation range", where, "Bars show the range each method gives, in rupees per share. The dashed line is the share price when one is entered.");
      const vals = ff.flatMap((x) => [x.lo, x.hi, ...(x.marks || []).map((mm) => mm[1])]).concat(r.price ? [r.price] : []).filter(isNum);
      if (vals.length) {
        const lo0 = Math.max(0, Math.min(...vals) * 0.9), hi0 = Math.max(...vals) * 1.06;
        const step = [500, 1000, 2000, 2500, 5000, 10000, 20000].find((st) => (hi0 - lo0) / st <= 7) || 50000;
        const lo = Math.floor(lo0 / step) * step, hi = Math.ceil(hi0 / step) * step;
        const px0 = 4.1, pw = 8.3, sx = (v) => px0 + ((v - lo) / (hi - lo)) * pw;
        const rowH = Math.min(0.85, 3.6 / Math.max(1, ff.length)), y0 = TOP + 0.55;
        for (let v = lo; v <= hi + 1e-9; v += step) {
          s10.addShape(pres.shapes.LINE, { x: sx(v), y: y0 - 0.15, w: 0, h: ff.length * rowH + 0.15, line: { color: "E3E3E0", width: 0.75 } });
          tx(s10, rs(v), { x: sx(v) - 0.6, y: y0 + ff.length * rowH + 0.08, w: 1.2, h: 0.3, fontSize: 10, color: "6B6B6B", align: "center" });
        }
        const COL = { dcf: "E4002B", sens: mixHex("E4002B", 0.45), pe: "2563EB", ev: mixHex("2563EB", 0.55), "52w": "9A9A9A" };
        ff.forEach((x, i) => {
          const cy = y0 + i * rowH + rowH / 2;
          tx(s10, x.label, { x: X0, y: cy - 0.17, w: 3.4, h: 0.34, fontSize: 13, color: "111111", valign: "middle" });
          s10.addShape(pres.shapes.RECTANGLE, { x: sx(x.lo), y: cy - 0.17, w: Math.max(0.03, sx(x.hi) - sx(x.lo)), h: 0.34, fill: { color: COL[x.key] || "9A9A9A" }, line: { color: COL[x.key] || "9A9A9A", width: 0 }, objectName: x.label });
          tx(s10, rs(x.lo), { x: sx(x.lo) - 1.05, y: cy - 0.15, w: 1.0, h: 0.3, fontSize: 11, color: "6B6B6B", align: "right", valign: "middle" });
          tx(s10, rs(x.hi), { x: sx(x.hi) + 0.05, y: cy - 0.15, w: 1.0, h: 0.3, fontSize: 11, color: "6B6B6B", valign: "middle" });
          (x.marks || []).forEach(([nm, v]) => {
            if (!isNum(v)) return;
            if (nm === "Weighted") s10.addShape(pres.shapes.DIAMOND, { x: sx(v) - 0.11, y: cy - 0.11, w: 0.22, h: 0.22, fill: { color: "111111" }, line: { color: "FFFFFF", width: 1 } });
            else s10.addShape(pres.shapes.LINE, { x: sx(v), y: cy - 0.17, w: 0, h: 0.34, line: { color: "FFFFFF", width: 2.5 } });
          });
        });
        if (r.price) {
          s10.addShape(pres.shapes.LINE, { x: sx(r.price), y: y0 - 0.35, w: 0, h: ff.length * rowH + 0.35, line: { color: "111111", width: 1.75, dashType: "dash" } });
          tx(s10, `Share price ${rs(r.price)}`, { x: sx(r.price) - 1.2, y: y0 - 0.68, w: 2.4, h: 0.3, fontSize: 12, bold: true, align: "center" });
        }
        const ly = Math.min(6.45, y0 + ff.length * rowH + 0.55);
        let lx = X0;
        const legend = (kind, color, label, w) => {
          if (kind === "diamond") s10.addShape(pres.shapes.DIAMOND, { x: lx, y: ly + 0.05, w: 0.2, h: 0.2, fill: { color }, line: { color, width: 0 } });
          else if (kind === "tick") { s10.addShape(pres.shapes.RECTANGLE, { x: lx, y: ly + 0.04, w: 0.3, h: 0.22, fill: { color: "E4002B" }, line: { color: "E4002B", width: 0 } }); s10.addShape(pres.shapes.LINE, { x: lx + 0.15, y: ly + 0.04, w: 0, h: 0.22, line: { color: "FFFFFF", width: 2 } }); }
          else s10.addShape(pres.shapes.RECTANGLE, { x: lx, y: ly + 0.04, w: 0.3, h: 0.22, fill: { color }, line: { color, width: 0 } });
          tx(s10, label, { x: lx + 0.4, y: ly, w: w - 0.45, h: 0.3, fontSize: 11, color: "6B6B6B", valign: "middle" });
          lx += w;
        };
        legend("rect", "E4002B", "DCF, worst to best", 2.35);
        legend("rect", COL.sens, "Base DCF, WACC ±1 pp, growth ±0.5 pp", 3.75);
        if (ff.some((x) => x.key === "pe" || x.key === "ev")) legend("rect", "2563EB", "Peer multiples, quartiles", 2.75);
        legend("tick", "", "Base case", 1.45);
        legend("diamond", "111111", "Probability-weighted", 2.3);
      }

      // ============================================================ 11. base case
      if (base && base.ok) {
        const s11 = slide("Valuation", "Base case", `Base case ${rs(base.perShare)} a share; ${pc(base.tvShare, 0)} from beyond year 10`,
          "Free cash flow to the firm after lease payments, discounted at the base WACC. The bridge shows how enterprise value becomes value per share.");
        s11.addChart(pres.charts.BAR, [{ name: "Free cash flow, ₹ crore", labels: base.rows.map((x) => x.year.replace("FY20", "FY")), values: base.rows.map((x) => x.fcff) }],
          { x: X0, y: TOP, w: 7.4, h: 4.9, barDir: "col", ...AX, showLegend: false, showValue: true, dataLabelPosition: "outEnd", dataLabelFormatCode: "#,##0", valAxisLabelFormatCode: "#,##0",
            chartColors: ["E4002B"], barGapWidthPct: 45, showTitle: true, title: "Free cash flow to the firm, ₹ crore", titleFontSize: 13, titleColor: "111111", titleFontFace: "Arial" });
        const f = vp.f, cell = (t, o = {}) => ({ text: t, options: { fontSize: 13, color: "111111", ...o } });
        const rowsT = [
          [cell("Present value, years 1–10"), cell(`₹${nIN0.format(base.sumPV)} cr`, { align: "right" })],
          [cell("Present value, terminal value"), cell(`₹${nIN0.format(base.pvTV)} cr`, { align: "right" })],
          [cell("Mid-year timing"), cell(`× ${base.adj.toFixed(3)}`, { align: "right" })],
          [cell("Enterprise value", { bold: true }), cell(`₹${nIN0.format(base.ev)} cr`, { align: "right", bold: true })],
          [cell(f.netCash >= 0 ? "Add net cash" : "Less net debt"), cell(`₹${nIN0.format(Math.abs(f.netCash))} cr`, { align: "right" })],
          ...(f.nci ? [[cell("Less minority interest"), cell(`₹${nIN0.format(f.nci)} cr`, { align: "right" })]] : []),
          [cell("Equity value", { bold: true }), cell(`₹${nIN0.format(base.equity)} cr`, { align: "right", bold: true })],
          [cell("Shares"), cell(`${f.shares.toFixed(2)} crore`, { align: "right" })],
          [cell("Value per share", { bold: true, color: "FFFFFF", fill: { color: "E4002B" } }), cell(rs(base.perShare), { align: "right", bold: true, color: "FFFFFF", fill: { color: "E4002B" } })],
        ];
        s11.addTable(rowsT, { x: 8.3, y: TOP + 0.1, w: 4.43, colW: [2.73, 1.7], rowH: 0.46, border: { type: "solid", pt: 0.75, color: "E3E3E0" }, valign: "middle", margin: [0, 0.1, 0, 0.1] });
        tx(s11, `Exit multiple implied: ${xx(base.exitMultiple)} year-10 cash EBITDA. WACC ${pc(base.inputs.wacc)}; terminal growth ${pc(base.inputs.gT)}.`, { x: 8.3, y: 6.2, w: 4.43, h: 0.55, fontSize: 11, color: "6B6B6B" });
      }

      // ============================================================ 12. sensitivity
      if (r.sensWG && r.sensGM && base && base.ok) {
        const all = r.sensWG.grid.flat().filter(isNum);
        const s12 = slide("Valuation", "Sensitivity", `Base value ${rs(Math.min(...all))}–${rs(Math.max(...all))} as WACC and growth move`,
          "Left: discount rate and terminal growth. Right: near-term growth and the margin reached by year 5. Blue cells are above the base case, red below.");
        const mid = base.perShare;
        const heat = (x, titleT, rowHead, colHead, sp) => {
          tx(s12, titleT, { x, y: TOP - 0.05, w: 5.9, h: 0.35, fontSize: 14, bold: true });
          const spread = Math.max(...sp.grid.flat().filter(isNum).map((v) => Math.abs(v - mid)), 1);
          const head = [{ text: `${rowHead} ↓  ${colHead} →`, options: { fontSize: 10, color: "6B6B6B", align: "left" } }, ...sp.cols.map((v) => ({ text: pc(v), options: { bold: true, fontSize: 12 } }))];
          const body = sp.rows.map((rv0, i) => [{ text: pc(rv0), options: { bold: true, fontSize: 12, align: "left" } }, ...sp.grid[i].map((v, j) => {
            const t = isNum(v) ? Math.min(1, Math.abs(v - mid) / spread) * 0.6 : 0;
            const fillC = isNum(v) ? mixHex(v < mid ? "E4002B" : "2563EB", 0.06 + t) : "F5F5F3";
            const isBase = i === 2 && j === 2;
            return { text: isNum(v) ? rs(v) : "–", options: { fill: { color: isBase ? "111111" : fillC }, color: isBase ? "FFFFFF" : "111111", bold: isBase, fontSize: 12 } };
          })]);
          s12.addTable([head, ...body], { x, y: TOP + 0.4, w: 5.9, colW: [1.4, 0.9, 0.9, 0.9, 0.9, 0.9], rowH: 0.62, border: { type: "solid", pt: 1.5, color: "FFFFFF" }, align: "center", valign: "middle", margin: 0 });
        };
        heat(X0, "Discount rate and terminal growth", "WACC", "growth", r.sensWG);
        heat(6.83, "Growth and margin", "Growth 1–5", "margin", r.sensGM);
        tx(s12, `Base case in black: ${rs(mid)}. Explicit cash flows stay fixed on the left; only the discount rate and terminal value move.`, { x: X0, y: 6.4, w: WIDE, h: 0.35, fontSize: 11, color: "6B6B6B" });
      }

      // ============================================================ 13. what the price implies / what to watch
      const watch = [...q.flagged, ...q.watched].slice(0, 5);
      const s13 = slide("Valuation", r.price ? "What the price implies" : "What to watch",
        r.price && isNum(r.impliedGrowth) ? `${rs(r.price)} needs ${pc(r.impliedGrowth)} revenue growth a year for five years` : r.price ? `${rs(r.price)} is beyond reach on growth alone` : "Points to check before relying on the numbers",
        "Reverse DCF: every base-case input is held except the one solved for. Watch items come from the quality checks.");
      const lx = X0, lw = 5.6;
      if (r.price) {
        card(s13, lx, TOP, lw, 2.3, "F5F5F3", "Implied growth");
        tx(s13, "Revenue growth needed, years 1–5", { x: lx + 0.3, y: TOP + 0.25, w: lw - 0.6, h: 0.35, fontSize: 13, color: "6B6B6B", bold: true });
        tx(s13, isNum(r.impliedGrowth) ? pc(r.impliedGrowth) : "> 60%", { x: lx + 0.3, y: TOP + 0.65, w: lw - 0.6, h: 0.85, fontSize: 44, bold: true, color: "E4002B" });
        tx(s13, `Base case assumes ${pc(sc.base.g1)}; best case ${sc.best ? pc(sc.best.g1) : "–"}.`, { x: lx + 0.3, y: TOP + 1.65, w: lw - 0.6, h: 0.4, fontSize: 13, color: "444444" });
        card(s13, lx, TOP + 2.6, lw, 2.3, "F5F5F3", "Implied margin");
        tx(s13, "Or: cash EBITDA margin needed by year 5", { x: lx + 0.3, y: TOP + 2.85, w: lw - 0.6, h: 0.35, fontSize: 13, color: "6B6B6B", bold: true });
        tx(s13, isNum(r.impliedMargin) ? pc(r.impliedMargin) : "–", { x: lx + 0.3, y: TOP + 3.25, w: lw - 0.6, h: 0.85, fontSize: 44, bold: true, color: "2563EB" });
        tx(s13, `Base case assumes ${pc(sc.base.mT)}; the five-year high was ${pc(vp.f.mHigh)}.`, { x: lx + 0.3, y: TOP + 4.25, w: lw - 0.6, h: 0.4, fontSize: 13, color: "444444" });
      } else {
        card(s13, lx, TOP, lw, 4.9, "F5F5F3", "Price missing");
        tx(s13, "Add a share price to see what it implies", { x: lx + 0.3, y: TOP + 0.35, w: lw - 0.6, h: 0.9, fontSize: 20, bold: true });
        tx(s13, "The reverse DCF solves for the growth, or the margin, that today's price needs, holding every other base-case input.", { x: lx + 0.3, y: TOP + 1.4, w: lw - 0.6, h: 1.4, fontSize: 14, color: "444444" });
      }
      const wx = 6.6, ww = WIDE - (wx - X0);
      tx(s13, "What to watch", { x: wx, y: TOP, w: ww, h: 0.4, fontSize: 16, bold: true });
      const items = watch.length ? watch.map((x) => [x.title, `${x.value}. ${x.why}`, x.status]) : [["No quality flags", "Every check passed its threshold.", "pass"]];
      items.forEach(([t, d, st], i) => {
        const yy = TOP + 0.55 + i * 0.86;
        s13.addShape(pres.shapes.OVAL, { x: wx, y: yy + 0.07, w: 0.2, h: 0.2, fill: { color: st === "flag" ? C.BAD : st === "watch" ? C.WARN : C.OK }, line: { color: "FFFFFF", width: 0 } });
        tx(s13, t, { x: wx + 0.35, y: yy, w: ww - 0.35, h: 0.32, fontSize: 14, bold: true });
        tx(s13, d.length > 120 ? d.slice(0, 117) + "…" : d, { x: wx + 0.35, y: yy + 0.32, w: ww - 0.35, h: 0.5, fontSize: 11, color: "6B6B6B" });
      });

      // ============================================================ 14. method and sources
      const s14 = slide("Appendix", "Appendix", "Method and sources", "How the numbers were produced and where each input came from.");
      s14.addText([
        `Figures read from ${files.length ? files.join(", ") : "the uploaded reports"}: ${nIN0.format(q.values)} values, each linked to its page.`,
        `${q.checks} tie-out checks (balance sheet, cash flow, profit); ${q.errors} failed. Decisions made by rules ${result.policy.version}.`,
        "DCF: ten years of free cash flow after lease payments; years 6–10 fade to terminal growth; terminal value = NOPAT × (1 − g / return on new capital) / (WACC − g).",
        "Three cases with probabilities; sensitivity on WACC, growth and margin; reverse DCF at the share price.",
        "Not suited to banks, insurers or holding companies without changing method.",
      ].map((t, i, a) => ({ text: t, options: { bullet: { indent: 16 }, breakLine: i < a.length - 1, paraSpaceAfter: 8 } })), { x: X0, y: TOP, w: 5.6, h: 4.4, fontSize: 13, color: "111111", valign: "top", margin: 0, isTextBox: true });
      const st = (k) => (mk[k] === M0[k].value ? M0[k].status : "Your input");
      const hdr = (t) => ({ text: t, options: { bold: true, color: "FFFFFF", fill: { color: "111111" }, fontSize: 11 } });
      const cl = (t, o = {}) => ({ text: t, options: { fontSize: 11, color: "111111", ...o } });
      const tbl = [[hdr("Input"), hdr("Value"), hdr("Status"), hdr("Source")],
        [cl("Share price"), cl(r.price ? rs(r.price) : "–"), cl(r.price ? "Your input" : "Missing"), cl(r.price ? (mk.price_date || "Entered by user") : "Not entered", { color: "6B6B6B" })],
        ...["rf", "erp", "beta", "credit_spread", "tax", "nominal_gdp"].map((k) => [cl(M0[k].label.replace(" (ceiling for terminal growth)", "")), cl(k === "beta" ? mk.beta.toFixed(2) : pc(mk[k], 2)), cl(st(k)), cl(M0[k].source, { color: "6B6B6B" })])];
      s14.addTable(tbl, { x: 6.5, y: TOP, w: 6.23, colW: [1.95, 0.8, 1.05, 2.43], border: { type: "solid", pt: 0.75, color: "E3E3E0" }, valign: "middle", margin: [0.03, 0.06, 0.03, 0.06], rowH: 0.42 });
      tx(s14, "Produced automatically from published statements and the assumptions shown. A model, not investment advice or a recommendation to buy or sell.", { x: X0, y: 6.3, w: WIDE, h: 0.45, fontSize: 11, color: "6B6B6B" });
    }

    const raw = await pres.write({ outputType: outputType === "nodebuffer" ? "nodebuffer" : "arraybuffer" });
    const Z = JSZip || root.JSZip;
    return Z ? ERX.repackZip(raw, Z, undefined, THEME) : raw;
  }

  ERX.buildPptx = buildPptx;
  if (typeof module !== "undefined" && module.exports) module.exports = { buildPptx };
})(typeof window !== "undefined" ? window : globalThis);
