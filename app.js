/* Equity Research Desk: interface. Needs rules.js, engine.js and exports.js loaded first. */
{
  "use strict";
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const isNum = ER.isNum;
  const CDN = window.ERD_CDN || "https://cdn.jsdelivr.net/npm/";
  const LIBS = {
    pdf: "pdfjs-dist@3.11.174/build/pdf.min.js", worker: "pdfjs-dist@3.11.174/build/pdf.worker.min.js",
    excel: "exceljs@4.4.0/dist/exceljs.min.js", jspdf: "jspdf@2.5.2/dist/jspdf.umd.min.js",
    autotable: "jspdf-autotable@3.8.4/dist/jspdf.plugin.autotable.min.js", pptx: "pptxgenjs@3.12.0/dist/pptxgen.bundle.js",
  };
  const nIN0 = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });
  const nIN2 = new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const cr = (v) => (isNum(v) ? (v < 0 ? "−" + nIN0.format(-v) : nIN0.format(v)) : "–");
  const cr2 = (v) => (isNum(v) ? (v < 0 ? "(" + nIN2.format(-v) + ")" : nIN2.format(v)) : "–");
  const pc = (v, d = 1) => (isNum(v) ? `${v < 0 ? "−" : ""}${Math.abs(v * 100).toFixed(d)}%` : "–");
  const xx = (v) => (isNum(v) ? `${v.toFixed(2)}x` : "–");
  const cap1 = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const titleCase = (s) => s.toLowerCase().replace(/\b([a-z])/g, (m) => m.toUpperCase()).replace(/\b(And|Of|The)\b/g, (m) => m.toLowerCase());
  const reduced = () => window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;

  // ------------------------------------------------------------ icons
  const P = {
    overview: "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z", statements: "M3 5h18v14H3zM3 10h18M9 10v9",
    quality: "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6zM9 12l2 2 4-4", valuation: "M3 17l6-6 4 4 8-8M14 7h7v7",
    decisions: "M10 6h11M10 12h11M10 18h11M3 6l1.5 1.5L7 5M3 12l1.5 1.5L7 11M3 18l1.5 1.5L7 17", export: "M12 3v12M7 10l5 5 5-5M4 21h16",
    check: "M5 12l4 4 10-10", alert: "M12 7v6M12 17v.5", x: "M6 6l12 12M18 6L6 18", up: "M12 19V5M6 11l6-6 6 6", down: "M12 5v14M6 13l6 6 6-6",
    info: "M12 11v6M12 7v.5", chev: "M6 9l6 6 6-6", pen: "M4 20h4L19 9l-4-4L4 16zM13 7l4 4", minus: "M5 12h14", doc: "M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9zM14 3v6h6",
  };
  const ic = (k, cls = "i") => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true"><path d="${P[k]}"/></svg>`;
  const VIEWS = [["overview", "Overview"], ["statements", "Statements"], ["quality", "Quality"], ["valuation", "Valuation"], ["decisions", "Decisions"], ["export", "Download"]];
  const VIEW_IDS = VIEWS.map(([v]) => v);

  // ------------------------------------------------------------ state
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const defaultRules = () => clone({ policy: ER.RULES.POLICY, quality: ER.RULES.QUALITY });
  const state = { result: null, company: "", files: [], pages: 0, demo: false, docs: [], view: "overview", basis: null, scen: "base",
    val: null, valBase: null, valEdited: false, rules: loadRules(), abort: null, screen: "landing", zoom: 1.5 };

  function mergeKnown(base, src) {
    if (!src || typeof src !== "object") return base;
    for (const k of Object.keys(base)) {
      if (!(k in src) || k === "__proto__" || k === "constructor") continue;
      const b = base[k], s = src[k];
      if (b && typeof b === "object" && !Array.isArray(b)) mergeKnown(b, s);
      else if (typeof s === typeof b) base[k] = s;
    }
    return base;
  }
  function loadRules() {
    const d = defaultRules();
    try { const s = JSON.parse(localStorage.getItem("erd.rules.v1") || "null"); if (s) mergeKnown(d, s); } catch (e) { /* storage unavailable */ }
    return d;
  }
  function saveRules() { try { localStorage.setItem("erd.rules.v1", JSON.stringify(state.rules)); } catch (e) { /* ignore */ } }

  // ------------------------------------------------------------ utilities
  const loaded = {};
  function loadScript(path) {
    if (!loaded[path]) loaded[path] = new Promise((res, rej) => {
      const s = document.createElement("script");
      s.src = CDN + path;
      s.onload = res;
      s.onerror = () => { delete loaded[path]; rej(new Error(`Could not load ${path}`)); };
      document.head.appendChild(s);
    });
    return loaded[path];
  }
  let toastT;
  function toast(msg, ms = 4000) { const t = $("toast"); t.textContent = msg; t.style.display = "block"; clearTimeout(toastT); toastT = setTimeout(() => (t.style.display = "none"), ms); }

  function countUp(el, target, fmt) {
    if (!isNum(target) || reduced()) { el.textContent = fmt(target); return; }
    const t0 = performance.now(), dur = 700;
    const step = (t) => { const k = Math.min(1, (t - t0) / dur), e = 1 - (1 - k) ** 3; el.textContent = fmt(target * e); if (k < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  }

  // ------------------------------------------------------------ screens
  function setScreen(s) {
    state.screen = s;
    $("landing").hidden = s !== "landing";
    $("busy").hidden = s !== "busy";
    $("app").hidden = s !== "app";
    $("tabs").hidden = s !== "app";
    document.querySelector(".top").classList.toggle("app", s === "app");
    $("newBtn").hidden = s !== "app";
    $("backBtn").hidden = !(s === "landing" && state.result);
    if (s === "app") renderView();
  }

  // ------------------------------------------------------------ analysis
  function analyse(obs, issues) { return ER.analyse(obs, issues, { policy: state.rules.policy, quality: state.rules.quality }); }

  function adopt(result, meta) {
    state.result = result;
    Object.assign(state, meta);
    state.basis = result.basis;
    state.valBase = result.valuation ? { ...result.valuation } : null;
    state.val = result.valuation ? { ...result.valuation } : null;
    state.scen = "base";
    state.valEdited = false;
    rendered.clear();
    if (!VIEW_IDS.includes(location.hash.slice(1))) history.replaceState(null, "", "#overview");
    state.view = VIEW_IDS.includes(location.hash.slice(1)) ? location.hash.slice(1) : "overview";
    setScreen("app");
    window.scrollTo(0, 0);
  }

  async function loadSample() {
    const btn = $("sample");
    btn.disabled = true;
    try {
      const res = await fetch("demo-bluedart.json");
      const d = await res.json();
      const obs = d.rows.map((r) => Object.fromEntries(d.cols.map((c, i) => [c, r[i]])));
      adopt(analyse(obs, d.issues), { company: d.company, files: d.files, pages: d.pages, demo: true, docs: [] });
    } catch (e) { toast("The sample could not be loaded here."); }
    finally { btn.disabled = false; }
  }

  let pdfjsReady = null;
  async function pdfjs() {
    if (!pdfjsReady) pdfjsReady = (async () => {
      await loadScript(LIBS.pdf);
      const lib = window.pdfjsLib;
      const blob = new Blob([`importScripts(${JSON.stringify(CDN + LIBS.worker)});`], { type: "application/javascript" });
      lib.GlobalWorkerOptions.workerPort = new Worker(URL.createObjectURL(blob));
      return lib;
    })();
    try { return await pdfjsReady; } catch (e) { pdfjsReady = null; throw e; }
  }

  const STMT = { income_statement: "Profit & loss", balance_sheet: "Balance sheet", cash_flow: "Cash flow" };
  async function runFiles(list) {
    const files = [...list].filter((f) => /\.pdf$/i.test(f.name) || f.type === "application/pdf");
    if (!files.length) { toast("Please choose PDF files."); return; }
    const back = state.screen;
    setScreen("busy");
    $("found").innerHTML = "";
    $("busyTitle").textContent = files.length > 1 ? `Reading ${files.length} reports` : "Reading the report";
    setProgress(0, "Loading the PDF reader…");
    const ctrl = new AbortController();
    state.abort = ctrl;
    try {
      const lib = await pdfjs();
      const obsAll = [], issuesAll = [], docs = [];
      let totalPages = 0, entity = null;
      for (const [idx, f] of files.entries()) {
        const buf = new Uint8Array(await f.arrayBuffer());
        const r = await ER.readPdf(lib, buf, {
          signal: ctrl.signal,
          onProgress: (p) => {
            setProgress((idx + p.done / p.total) / files.length, `Page ${nIN0.format(p.done)} of ${nIN0.format(p.total)}${files.length > 1 ? ` · ${f.name}` : ""}`);
            if (p.last) addFound(p.last);
          },
        });
        totalPages += r.numPages;
        docs.push({ name: f.name, idx, pdf: r.doc, numPages: r.numPages });
        if (r.scanned) issuesAll.push({ level: "warn", text: `${f.name}: no selectable text (scanned?)` });
        entity = entity || ER.detectPrimaryEntity(r.pages);
        const { obs, issues } = ER.extractPages(r.pages, { name: f.name, idx }, {});
        obsAll.push(...obs);
        issuesAll.push(...issues.map((i) => ({ ...i, text: `${f.name}: ${i.text}` })));
      }
      if (!obsAll.some((o) => o.metric)) {
        setScreen(back === "app" ? "app" : "landing");
        toast("No financial statements found. Are these text-based annual reports?", 7000);
        return;
      }
      setProgress(1, "Checking the accounts…");
      await new Promise((r) => setTimeout(r, 30));
      const result = analyse(obsAll, issuesAll);
      const company = entity ? titleCase(entity) : files[0].name.replace(/\.pdf$/i, "");
      for (const d of state.docs) { try { d.pdf.destroy(); } catch (e) { /* ignore */ } }
      history.replaceState(null, "", "#overview");
      adopt(result, { company, files: files.map((f) => f.name), pages: totalPages, demo: false, docs });
      const pend = result.items.filter((i) => i.status === "Pending").length;
      toast(pend ? `${pend} item(s) need your review` : `${nIN0.format(result.obs.length)} figures from ${nIN0.format(totalPages)} pages`);
    } catch (e) {
      setScreen(back === "app" ? "app" : "landing");
      toast(e && e.message === "cancelled" ? "Cancelled" : `Could not read the PDFs: ${(e && e.message) || e}`, 7000);
    } finally { state.abort = null; }
  }
  function setProgress(f, text) {
    const p = Math.round(f * 100);
    $("pct").textContent = `${p}%`;
    $("barFill").style.width = `${p}%`;
    $("progText").textContent = text;
  }
  function addFound(last) {
    const t = (last.title || "").toLowerCase();
    const basis = t.includes("consolidated") ? "Consolidated " : t.includes("standalone") ? "Standalone " : "";
    const el = document.createElement("span");
    el.className = "chip";
    el.innerHTML = `${ic("check")}${esc(basis + (STMT[last.stmt] || last.stmt).toLowerCase().replace(/^./, (c) => (basis ? c : c.toUpperCase())))} · p.${esc(last.page)}`;
    const box = $("found");
    box.prepend(el);
    while (box.children.length > 12) box.lastChild.remove();
  }

  // ------------------------------------------------------------ charts (SVG at container width)
  const SER = ["var(--s1)", "var(--s2)", "var(--s3)"];
  function niceTicks(lo, hi, n = 4) {
    if (lo === hi) hi = lo + 1;
    const step0 = (hi - lo) / n, mag = 10 ** Math.floor(Math.log10(step0));
    const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= step0) || mag * 10;
    const out = [];
    for (let v = Math.floor(lo / step) * step; v <= Math.ceil(hi / step) * step + step / 2; v += step) out.push(+(Math.round(v / step) * step).toPrecision(12));
    return out;
  }
  function chart(host, spec) {
    const legend = spec.series.length > 1 ? `<div class="legend">${spec.series.map((s, i) => `<span><i style="background:${SER[i]}"></i>${esc(s.name)}</span>`).join("")}</div>` : "";
    host.innerHTML = `<h3>${esc(spec.title)}</h3>${legend}<div class="plot"></div><div class="tip"></div>`;
    const plot = host.querySelector(".plot"), tip = host.querySelector(".tip");
    const cats = spec.cats, n = cats.length;
    let geo = null;
    const draw = () => {
      const W = Math.max(240, plot.clientWidth || 600), H = Math.round(Math.min(spec.height || 220, Math.max(180, W * 0.6)));
      const padL = 46, padR = spec.type === "line" ? 58 : 6, padT = 8, padB = 24;
      const vals = spec.series.flatMap((s) => s.values).filter(isNum);
      if (!vals.length) { plot.innerHTML = '<p class="muted small">Not enough data.</p>'; return; }
      const ticks = niceTicks(Math.min(0, ...vals), Math.max(0, ...vals));
      const lo = ticks[0], hi = ticks[ticks.length - 1];
      const y = (v) => padT + (1 - (v - lo) / (hi - lo)) * (H - padT - padB);
      const band = (W - padL - padR) / n;
      let s = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(spec.title)}">`;
      for (const t of ticks) s += `<line x1="${padL}" x2="${W - padR}" y1="${y(t)}" y2="${y(t)}" style="stroke:var(--line)"/><text x="${padL - 8}" y="${y(t) + 4}" text-anchor="end" font-size="12" style="fill:var(--mute)">${esc(spec.fmt(t, true))}</text>`;
      if (lo < 0) s += `<line x1="${padL}" x2="${W - padR}" y1="${y(0)}" y2="${y(0)}" style="stroke:var(--mute)"/>`;
      cats.forEach((c, i) => { s += `<text x="${padL + band * (i + 0.5)}" y="${H - 5}" text-anchor="middle" font-size="12" style="fill:var(--mute)">${esc(c.replace("FY20", "FY"))}</text>`; });
      if (spec.type === "bar") {
        const k = spec.series.length, inner = band * 0.72, bw = inner / k;
        spec.series.forEach((ser, j) => ser.values.forEach((v, i) => {
          if (!isNum(v)) return;
          const x = padL + band * i + (band - inner) / 2 + j * bw + 1, w = bw - 2, y0 = y(0), y1 = y(v), r = Math.min(5, w / 2, Math.abs(y1 - y0));
          const d = v >= 0 ? `M${x},${y0}V${y1 + r}Q${x},${y1} ${x + r},${y1}H${x + w - r}Q${x + w},${y1} ${x + w},${y1 + r}V${y0}Z`
            : `M${x},${y0}V${y1 - r}Q${x},${y1} ${x + r},${y1}H${x + w - r}Q${x + w},${y1} ${x + w},${y1 - r}V${y0}Z`;
          s += `<path d="${d}" style="fill:${SER[j]}"/>`;
        }));
      } else {
        const ends = [];
        spec.series.forEach((ser, j) => {
          let d = "";
          ser.values.forEach((v, i) => { if (isNum(v)) d += `${d ? "L" : "M"}${padL + band * (i + 0.5)},${y(v)}`; });
          s += `<path d="${d}" fill="none" style="stroke:${SER[j]}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>`;
          ser.values.forEach((v, i) => { if (isNum(v)) s += `<circle cx="${padL + band * (i + 0.5)}" cy="${y(v)}" r="4.5" style="fill:${SER[j]};stroke:var(--card)" stroke-width="2"/>`; });
          const li = ser.values.map(isNum).lastIndexOf(true);
          if (li >= 0) ends.push({ y: y(ser.values[li]), x: padL + band * (li + 0.5), t: spec.fmt(ser.values[li]), j });
        });
        ends.sort((a, b) => a.y - b.y);
        for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 15) ends[i].y = ends[i - 1].y + 15;
        for (const e of ends) s += `<text x="${e.x + 10}" y="${e.y + 4}" font-size="12" font-weight="800" style="fill:var(--ink)">${esc(e.t)}</text>`;
        s += `<line class="xh" x1="0" x2="0" y1="${padT}" y2="${H - padB}" style="stroke:var(--mute);display:none" stroke-dasharray="3 3"/>`;
      }
      plot.innerHTML = s + "</svg>";
      geo = { padL, band, W };
    };
    plot.onpointermove = (e) => {
      if (!geo) return;
      const r = plot.getBoundingClientRect(), i = Math.floor((e.clientX - r.left - geo.padL) / geo.band), xh = plot.querySelector(".xh");
      if (i < 0 || i >= n) { tip.style.display = "none"; if (xh) xh.style.display = "none"; return; }
      tip.innerHTML = `<b>${esc(cats[i])}</b>` + spec.series.map((sr, j) => `<br><span style="color:${SER[j]}">■</span> ${esc(sr.name)}: ${esc(spec.fmt(sr.values[i]))}`).join("");
      tip.style.display = "block";
      tip.style.left = `${Math.min(Math.max(0, geo.padL + geo.band * (i + 0.5) - tip.offsetWidth / 2 + plot.offsetLeft), plot.offsetLeft + geo.W - tip.offsetWidth)}px`;
      tip.style.top = `${plot.offsetTop - tip.offsetHeight + 4}px`;
      if (xh) { const cx = geo.padL + geo.band * (i + 0.5); xh.setAttribute("x1", cx); xh.setAttribute("x2", cx); xh.style.display = ""; }
    };
    plot.onpointerleave = () => { tip.style.display = "none"; const xh = plot.querySelector(".xh"); if (xh) xh.style.display = "none"; };
    draw();
    if (host._ro) host._ro.disconnect();
    host._ro = new ResizeObserver(() => draw());
    host._ro.observe(plot);
  }
  const fmtCr = (v, ax) => (ax ? cr(v) : isNum(v) ? `₹${cr(v)} cr` : "–");
  const fmtPct = (v, ax) => (isNum(v) ? `${(v * 100).toFixed(ax ? 0 : 1)}%` : "–");

  function spark(values, color) {
    const v = values.filter(isNum);
    if (v.length < 2) return "";
    const lo = Math.min(...v), hi = Math.max(...v), w = 96, h = 36;
    const pts = values.map((x, i) => (isNum(x) ? [(i / (values.length - 1)) * w, h - ((x - lo) / (hi - lo || 1)) * h] : null)).filter(Boolean);
    const last = pts[pts.length - 1];
    return `<svg class="spark" viewBox="0 0 ${w} ${h}" aria-hidden="true"><path d="${pts.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join("")}" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" opacity=".8"/><circle cx="${last[0]}" cy="${last[1]}" r="3.5" fill="var(--red)"/></svg>`;
  }

  // ------------------------------------------------------------ result helpers
  function ctx(basis) {
    const r = state.result, Pn = r.panels[basis], R = r.ratios[basis], Y = Pn.years;
    return { basis, P: Pn, R, years: Y, y0: Y[0], y1: Y[Y.length - 1], yp: Y[Y.length - 2] };
  }
  const gv = (c, k, y) => (c.P.rows[k] && isNum(c.P.rows[k][y]) ? c.P.rows[k][y] : NaN);
  const rv = (c, k, y) => (c.R[k] && isNum(c.R[k][y]) ? c.R[k][y] : NaN);
  const series = (c, f) => c.years.map(f);

  function renderHead() {
    const c = ctx(state.basis), r = state.result;
    const em = c.years.map((y) => [y, rv(c, "EBITDA margin", y)]).filter(([, v]) => isNum(v));
    const pk = em.reduce((a, b) => (b[1] > a[1] ? b : a), em[0]);
    const obs = ERX.observations(c);
    if (document.activeElement !== $("coName")) $("coName").textContent = state.company;
    $("finding").textContent = `Revenue up ${pc(obs.cagr)} a year since ${c.y0}. EBITDA margin ${pc(rv(c, "EBITDA margin", c.y1))}${pk && pk[0] !== c.y1 ? ` vs a ${pc(pk[1])} peak` : ""}.`;
    $("meta").innerHTML = (state.demo ? `<span class="tag red">Sample</span>` : "")
      + `<span class="tag">${esc(c.y0)}–${esc(c.y1)}</span><span class="tag">₹ crore</span>`
      + `<span class="tag">${esc(state.files.length)} file${state.files.length > 1 ? "s" : ""} · ${esc(nIN0.format(state.pages))} pages</span>`;
    $("basisSeg").innerHTML = r.bases.map((b) => `<button type="button" aria-pressed="${b === state.basis}" data-b="${esc(b)}">${esc(cap1(b))}</button>`).join("");
  }

  // ------------------------------------------------------------ views
  const rendered = new Set();
  function renderView() {
    if (!state.result) return;
    const v = state.view;
    for (const id of VIEW_IDS) $(`v-${id}`).classList.toggle("on", id === v);
    $("finding").hidden = v !== "overview";
    document.querySelectorAll("#tabs a").forEach((a) => a.setAttribute("aria-current", a.dataset.v === v ? "page" : "false"));
    if (!rendered.has("head")) { renderHead(); rendered.add("head"); }
    if (rendered.has(v)) return;
    rendered.add(v);
    ({ overview: renderOverview, statements: renderStatements, quality: renderQuality, valuation: renderValuation, decisions: renderDecisions, export: renderExport })[v]();
  }
  const rerender = (v) => { rendered.delete(v); if (state.view === v) renderView(); };

  function renderOverview() {
    const r = state.result, c = ctx(state.basis), Y = c.years, y1 = c.y1, yp = c.yp;
    const delta = (d, goodIfUp, text, eps = 0.0005) => {
      if (!isNum(d)) return "";
      if (Math.abs(d) < eps) return `<span class="delta flat">${ic("minus")}No change</span>`;
      const good = goodIfUp ? d >= 0 : d <= 0;
      return `<span class="delta ${good ? "good" : "bad"}">${ic(d >= 0 ? "up" : "down")}${esc(text)}</span>`;
    };
    const K = [
      { l: `Revenue ${y1}`, v: gv(c, "revenue_from_operations", y1), f: (x) => `₹${cr(x)} cr`, d: delta(rv(c, "Revenue growth", y1), true, `${pc(Math.abs(rv(c, "Revenue growth", y1)))} YoY`), s: series(c, (y) => gv(c, "revenue_from_operations", y)) },
      { l: "EBITDA margin", v: rv(c, "EBITDA margin", y1), f: (x) => pc(x), d: delta(rv(c, "EBITDA margin", y1) - rv(c, "EBITDA margin", yp), true, `${(Math.abs(rv(c, "EBITDA margin", y1) - rv(c, "EBITDA margin", yp)) * 100).toFixed(1)} pp`), s: series(c, (y) => rv(c, "EBITDA margin", y)) },
      { l: "Return on equity", v: rv(c, "ROE", y1), f: (x) => pc(x), d: delta(rv(c, "ROE", y1) - rv(c, "ROE", yp), true, `${(Math.abs(rv(c, "ROE", y1) - rv(c, "ROE", yp)) * 100).toFixed(1)} pp`), s: series(c, (y) => rv(c, "ROE", y)) },
      { l: "Net debt / EBITDA", v: rv(c, "Net debt incl. leases / EBITDA", y1), f: (x) => xx(x), d: delta(rv(c, "Net debt incl. leases / EBITDA", y1) - rv(c, "Net debt incl. leases / EBITDA", yp), false, `${Math.abs(rv(c, "Net debt incl. leases / EBITDA", y1) - rv(c, "Net debt incl. leases / EBITDA", yp)).toFixed(2)}x`, 0.005), s: series(c, (y) => rv(c, "Net debt incl. leases / EBITDA", y)) },
    ];
    $("kpis").innerHTML = K.map((k, i) => `<div class="card kpi"><div class="l">${esc(k.l)}</div><div class="v" id="kv${i}"></div>${k.d}${spark(k.s, i === 0 ? "var(--bg)" : "var(--ink)")}</div>`).join("");
    K.forEach((k, i) => countUp($(`kv${i}`), k.v, k.f));

    chart($("chMain"), { title: "Revenue and EBITDA, ₹ crore", type: "bar", cats: Y, height: 300, fmt: fmtCr,
      series: [{ name: "Revenue", values: Y.map((y) => gv(c, "revenue_from_operations", y)) }, { name: "EBITDA", values: Y.map((y) => gv(c, "d_ebitda", y)) }] });
    chart($("chMargins"), { title: "Margins", type: "line", cats: Y, fmt: fmtPct, series: ["EBITDA margin", "EBIT margin", "PAT margin"].map((nm) => ({ name: nm, values: Y.map((y) => rv(c, nm, y)) })) });
    chart($("chReturns"), { title: "Returns", type: "line", cats: Y, fmt: fmtPct, series: [["ROE", "ROE"], ["ROCE (pre-tax)", "ROCE"]].map(([k, nm]) => ({ name: nm, values: Y.map((y) => rv(c, k, y)) })) });
    chart($("chCash"), { title: "Cash flow, ₹ crore", type: "bar", cats: Y, fmt: fmtCr,
      series: [{ name: "From operations", values: Y.map((y) => gv(c, "cash_from_operations", y)) }, { name: "Free, after leases", values: Y.map((y) => gv(c, "d_fcf_post_lease", y)) }] });

    const obs = ERX.observations(c);
    const em = Y.map((y) => [y, rv(c, "EBITDA margin", y)]).filter(([, v]) => isNum(v));
    const pk = em.reduce((a, b) => (b[1] > a[1] ? b : a), em[0]);
    const nd = rv(c, "Net debt excl. leases", y1);
    $("insights").innerHTML = [
      [pc(obs.cagr), `Revenue growth a year, ${c.y0.replace("FY20", "FY")}–${y1.replace("FY20", "FY")}`],
      [pk && pk[0] !== y1 ? `${pc(pk[1])} → ${pc(rv(c, "EBITDA margin", y1))}` : pc(rv(c, "EBITDA margin", y1)), pk && pk[0] !== y1 ? `EBITDA margin, ${pk[0].replace("FY20", "FY")} peak to now` : "EBITDA margin, a record"],
      [`₹${cr(Math.abs(nd))} cr`, isNum(nd) && nd < 0 ? "Net cash, before leases" : "Net debt, before leases"],
      [xx(rv(c, "CFO / EBITDA", y1)), "Cash conversion (CFO / EBITDA)"],
    ].map(([b, t]) => `<div class="it"><b>${esc(b)}</b><span>${esc(t)}</span></div>`).join("");

    const q = ERX.quality(r), qs = count(r.quality), auto = r.items.filter((i) => i.status === "Auto-approved").length;
    $("trust").innerHTML = [
      [`${nIN0.format(r.obs.length)} figures sourced`, "statements"], [`${q.passed}/${q.checks} checks passed`, "statements"],
      [`${auto}/${r.items.length} decided by rules`, "decisions"], [`${qs.pass || 0} pass · ${qs.watch || 0} watch · ${qs.flag || 0} flag`, "quality"],
    ].map(([t, h]) => `<a href="#${h}">${ic("check")}${esc(t)}</a>`).join("");
  }
  const count = (q) => q.reduce((a, x) => ((a[x.status] = (a[x.status] || 0) + 1), a), {});

  function renderStatements() {
    const r = state.result, c = ctx(state.basis), Y = c.years;
    const restated = new Set(r.findings.filter((f) => f.rule === "restatement" && f.basis === state.basis).map((f) => `${f.detail.metric}|${f.fy}`));
    let h = `<thead><tr><th>₹ crore</th>${Y.map((y) => `<th>${esc(y)}</th>`).join("")}</tr></thead><tbody>`;
    const short = { "Cash flow (outflows negative, as printed)": "Cash flow" };
    for (const [sec, list] of Object.entries(ERX.STATEMENT_ROWS)) {
      h += `<tr class="sec"><td colspan="${Y.length + 1}">${esc(short[sec] || sec)}</td></tr>`;
      for (const [label, key] of list) {
        if (!c.P.rows[key]) continue;
        h += `<tr><td>${esc(label.replace(" (₹, not scaled)", " (₹)"))}</td>${Y.map((y) => {
          const v = c.P.rows[key][y];
          if (!isNum(v)) return "<td>–</td>";
          const re = restated.has(`${key}|${y}`);
          return `<td><button class="cell${re ? " restated" : ""}" type="button" data-m="${esc(key)}" data-y="${esc(y)}">${esc(key === "eps_basic_diluted" ? v.toFixed(2) : cr2(v))}</button></td>`;
        }).join("")}</tr>`;
      }
    }
    const der = [["Exceptional items treated as recurring", "d_exceptional_in_ebitda"], ["EBITDA", "d_ebitda"], ["EBIT", "d_ebit"], ["Total equity", "d_total_equity"],
      ["Borrowings", "d_borrowings"], ["Lease liabilities", "d_lease_liabilities"], ["Cash + liquid investments", "d_cash_and_liquid_investments"], ["FCF after leases", "d_fcf_post_lease"]];
    h += `<tr class="sec"><td colspan="${Y.length + 1}">Calculated</td></tr>`;
    for (const [label, key] of der) if (c.P.rows[key] && Object.keys(c.P.rows[key]).length) h += `<tr class="der"><td>${esc(label)}</td>${Y.map((y) => `<td>${esc(cr2(c.P.rows[key][y]))}</td>`).join("")}</tr>`;
    h += `<tr class="sec"><td colspan="${Y.length + 1}">Ratios</td></tr>`;
    for (const [name, kind] of ER.RATIO_DEFS) h += `<tr class="der"><td>${esc(name)}</td>${Y.map((y) => {
      const v = rv(c, name, y);
      return `<td>${esc(kind === "pct" ? pc(v) : kind === "x" ? xx(v) : kind === "days" ? (isNum(v) ? v.toFixed(0) : "–") : cr(v))}</td>`;
    }).join("")}</tr>`;
    $("stTable").innerHTML = h + "</tbody>";
  }

  function renderQuality() {
    const r = state.result, qs = count(r.quality), total = r.quality.length;
    const segs = [["pass", "var(--ok)"], ["watch", "var(--warn)"], ["flag", "var(--bad)"], ["na", "var(--line)"]];
    let a0 = 0, ring = `<circle cx="60" cy="60" r="50" fill="none" stroke="var(--soft)" stroke-width="14"/>`;
    const C = 2 * Math.PI * 50;
    for (const [k, col] of segs) {
      const n = qs[k] || 0;
      if (!n) continue;
      const len = (n / total) * C;
      ring += `<circle cx="60" cy="60" r="50" fill="none" stroke="${col}" stroke-width="14" stroke-dasharray="${Math.max(0, len - 3)} ${C}" stroke-dashoffset="${-a0}" transform="rotate(-90 60 60)"/>`;
      a0 += len;
    }
    ring += `<text x="60" y="62" text-anchor="middle" font-size="30" font-weight="800" style="fill:var(--ink);font-stretch:112%">${qs.pass || 0}/${total}</text><text x="60" y="82" text-anchor="middle" font-size="12" font-weight="700" style="fill:var(--mute)">pass</text>`;
    $("ring").innerHTML = ring;
    $("ring").setAttribute("aria-label", `${qs.pass || 0} of ${total} checks pass`);
    $("qcounts").innerHTML = `<span class="tag" style="color:var(--ok)">${ic("check")}${qs.pass || 0} pass</span><span class="tag" style="color:var(--warn)">${ic("alert")}${qs.watch || 0} watch</span><span class="tag" style="color:var(--bad)">${ic("x")}${qs.flag || 0} flag</span>`;
    const icon = { pass: "check", watch: "alert", flag: "x", na: "minus" }, word = { pass: "Pass", watch: "Watch", flag: "Flag", na: "No data" };
    const split = (v) => { const m = /^(.*?)\s(\(.+\)|since .+)$/.exec(v); return m ? [m[1], m[2].replace(/^\(|\)$/g, "")] : [v, ""]; };
    $("qgrid").innerHTML = r.quality.map((q) => {
      const [big, small] = split(String(q.value).replace(/^-/, "−"));
      return `<div class="card q ${q.status}"><span class="s">${ic(icon[q.status])}${word[q.status]}</span><h3>${esc(q.title)}</h3><div class="v${big.length > 9 ? " long" : ""}">${esc(big)}</div>${small ? `<div class="vs">${esc(small)}</div>` : ""}
        <details><summary aria-label="What this checks">${ic("info")}</summary><p style="margin:6px 0 0">${esc(q.detail)}</p><p style="margin:6px 0 0">${esc(q.why)}</p></details></div>`;
    }).join("");
  }

  // ---------------- valuation
  const VAL_FIELDS = [
    ["growth", "Revenue growth", "%", "Default: revenue growth over the last three years"], ["opMargin", "Cash margin after leases", "%", "EBITDA minus lease payments, % of revenue"],
    ["depPct", "Depreciation (owned)", "%", "D&A minus lease principal, % of revenue"], ["capexPct", "Capex", "%", "% of revenue"],
    ["nwcPct", "Working capital", "%", "Receivables + inventory − payables, % of revenue"], ["taxRate", "Tax rate", "%", "Effective rate, 3-year average"],
    ["wacc", "Discount rate", "%", "Placeholder: set your own"], ["terminalGrowth", "Terminal growth", "%", "Must be below the discount rate"],
    ["netCash", "Net cash", "₹ cr", "Cash + liquid investments − borrowings"], ["shares", "Shares", "cr", "Profit ÷ EPS"], ["price", "Share price", "₹", "Optional: compare with today's price"],
  ];
  function renderValuation() {
    const a = state.val;
    if (!a) { $("valTop").innerHTML = '<p class="muted">Not enough data for a valuation.</p>'; return; }
    $("scenSeg").innerHTML = ["bear", "base", "bull"].map((s) => `<button type="button" data-s="${s}" aria-pressed="${s === state.scen}">${cap1(s)}</button>`).join("");
    $("valForm").innerHTML = VAL_FIELDS.map(([k, label, unit, help]) => {
      const v = a[k], pct = unit === "%";
      const shown = pct ? (isNum(v) ? +(v * 100).toFixed(2) : "") : isNum(v) ? +(+v).toFixed(unit === "cr" ? 4 : 2) : "";
      return `<div class="fld" title="${esc(help)}"><label for="val-${k}">${esc(label)}</label><div class="in"><input id="val-${k}" data-k="${k}" data-pct="${pct}" type="number" inputmode="decimal" step="${pct ? "0.1" : "any"}" value="${esc(shown)}" placeholder="${k === "price" ? "optional" : ""}"><span class="u">${esc(unit)}</span></div></div>`;
    }).join("");
    renderValRes();
  }
  function renderValRes() {
    const base = state.val, a = ER.scenario(base, state.scen, ER.RULES.VALUATION), d = ER.dcf(a);
    if (!d.ok) { $("valTop").innerHTML = `<p class="err">${esc(d.errors.join(" "))}</p>`; return; }
    const imp = isNum(base.price) ? ER.impliedGrowth(base, base.price) : NaN;
    const sc = ["bear", "base", "bull"].map((s) => [s, ER.dcf(ER.scenario(base, s, ER.RULES.VALUATION)).perShare]);
    $("valTop").innerHTML = `<div class="vhead"><div><div class="muted" style="font-weight:700">${esc(cap1(state.scen))} case · per share</div><div class="vbig">${isNum(d.perShare) ? "₹" + esc(cr(d.perShare)) : "–"}</div>
      ${isNum(base.price) && isNum(d.upside) ? `<div class="vcmp"><span class="delta ${d.upside >= 0 ? "good" : "bad"}">${ic(d.upside >= 0 ? "up" : "down")}${esc(pc(Math.abs(d.upside)))} vs ₹${esc(cr(base.price))}</span></div>` : ""}</div></div>
      <div class="kv"><div><b>₹${esc(cr(d.ev))} cr</b>Enterprise value</div><div><b>₹${esc(cr(d.equity))} cr</b>Equity value</div><div><b>${esc(pc(d.tvShare))}</b>From terminal value</div>
      ${sc.map(([s, v]) => `<div><b>₹${esc(cr(v))}</b>${esc(cap1(s))}</div>`).join("")}</div>
      ${isNum(base.price) ? `<div class="imp">At ₹${esc(cr(base.price))}, the market implies <b>${isNum(imp) ? esc(pc(imp)) : "more than 60%"}</b> revenue growth a year (you assume ${esc(pc(base.growth))}).</div>` : ""}`;
    chart($("chFcf"), { title: "Free cash flow, ₹ crore", type: "bar", cats: d.rows.map((r) => r.year), height: 220, fmt: fmtCr,
      series: [{ name: "Cash flow", values: d.rows.map((r) => r.fcff) }, { name: "Present value", values: d.rows.map((r) => r.pv) }] });
    const sens = ER.sensitivity(a);
    $("sens").innerHTML = `<thead><tr><th>Rate ↓ growth →</th>${sens.gs.map((g) => `<th>${esc(pc(g))}</th>`).join("")}</tr></thead><tbody>${sens.grid.map((row, i) => `<tr><td>${esc(pc(sens.waccs[i]))}</td>${row.map((v, j) => `<td class="${i === 2 && j === 2 ? "base" : ""}">${isNum(v) ? esc(cr(v)) : "–"}</td>`).join("")}</tr>`).join("")}</tbody>`;
  }

  // ---------------- decisions and rules
  const RULE_FIELDS = [
    ["Automation", "policy", [["auto_mode", "Decide automatically", "bool"]]],
    ["Primary basis", "policy.primary_basis", [["prefer", "Prefer", "basis"]]],
    ["EBITDA definition", "policy.ebitda_definition", [["accept_default", "Accept standard", "bool"]]],
    ["Exceptional items", "policy.exceptional_items", [["recurring_if_years_in_window", "Recurring if in (years)", "int"], ["window_years", "…of last (years)", "int"], ["immaterial_pct_of_revenue", "Immaterial below (%)", "num"]]],
    ["Comparative-only years", "policy.comparative_only_year", [["accept", "Accept", "bool"]]],
    ["Restatements", "policy.restatement", [["tolerance_pct", "Accept below (%)", "num"]]],
    ["Failed tie-outs", "policy.validation_failure", [["materiality_pct", "Accept below (%)", "num"]]],
    ["Cash conversion", "quality.cash_conversion", [["pass", "Pass from (x)", "num"], ["flag", "Flag below (x)", "num"]]],
    ["Profit backed by cash", "quality.profit_backed", [["pass", "Pass from (x)", "num"], ["flag", "Flag below (x)", "num"]]],
    ["Accruals", "quality.accruals", [["pass", "Pass up to", "num"], ["flag", "Flag above", "num"]]],
    ["Receivable days", "quality.receivable_days", [["pass", "Pass if rise ≤ (days)", "num"], ["flag", "Flag if rise > (days)", "num"]]],
    ["Receivables vs sales", "quality.receivables_vs_sales", [["pass", "Pass up to (pp)", "num"], ["flag", "Flag above (pp)", "num"]]],
    ["Leverage", "quality.leverage", [["pass", "Pass up to (x)", "num"], ["flag", "Flag above (x)", "num"]]],
    ["Interest cover", "quality.interest_cover", [["pass", "Pass from (x)", "num"], ["flag", "Flag below (x)", "num"]]],
    ["Other income", "quality.other_income", [["pass", "Pass up to", "num"], ["flag", "Flag above", "num"]]],
    ["Tax rate", "quality.tax_rate", [["low", "Normal from", "num"], ["high", "Normal to", "num"], ["flag_low", "Flag below", "num"], ["flag_high", "Flag above", "num"]]],
    ["Margin trend", "quality.margin_trend", [["pass", "Pass if fall ≤ (pp)", "num"], ["flag", "Flag if fall > (pp)", "num"]]],
    ["Dividend payout", "quality.dividend_payout", [["flag", "Flag above", "num"]]],
  ];
  const getPath = (o, p) => p.split(".").reduce((a, k) => (a ? a[k] : undefined), o);

  function renderDecisions() {
    const items = state.result.items;
    const a = items.filter((i) => i.status === "Auto-approved").length, p = items.filter((i) => i.status === "Pending").length, m = items.filter((i) => i.manual).length;
    $("dsum").innerHTML = `<span class="tag" style="color:var(--ok)">${ic("check")}${a} by rules</span><span class="tag" style="color:var(--bad)">${ic("alert")}${p} need you</span><span class="tag" style="color:var(--s2)">${ic("pen")}${m} by you</span>`;
    $("items").innerHTML = items.map((it, i) => {
      const k = it.manual ? ["man", "pen"] : it.status === "Pending" ? ["pend", "alert"] : ["auto", "check"];
      return `<details class="it2"${it.status === "Pending" ? " open" : ""}><summary><span class="ic ${k[0]}">${ic(k[1])}</span><span class="nm">${esc(it.item)}</span><span class="dc">${esc(it.decision || "Needs you")}</span>${ic("chev", "i chev")}</summary>
        <div class="body"><div>${esc(it.detail)}</div><div>${esc(it.note)}</div>
        <div class="over"><select id="ov-${i}" aria-label="Your decision">${it.options.split(" / ").map((o) => `<option${o === it.decision ? " selected" : ""}>${esc(o)}</option>`).join("")}</select>
        <button class="btn" type="button" data-act="approve" data-i="${i}">Approve</button><button class="btn" type="button" data-act="reject" data-i="${i}">Reject</button>${it.manual ? `<button class="btn ghost" type="button" data-act="undo" data-i="${i}">Back to rule</button>` : ""}</div></div></details>`;
    }).join("") || '<p class="muted">Nothing to review.</p>';
    const R = state.rules;
    $("rulesNote").textContent = `Policy ${R.policy.version} · saved in this browser`;
    $("rules").innerHTML = RULE_FIELDS.map(([title, path, fields]) => {
      const obj = getPath(R, path);
      return `<div class="card rbox"><h3 title="${esc(obj && obj.why ? obj.why : "")}">${esc(title)}</h3>${fields.map(([k, label, kind]) => {
        const id = `r-${path}-${k}`.replace(/\./g, "_"), v = obj[k];
        const ctl = kind === "bool" ? `<select id="${id}" data-p="${path}" data-k="${k}" data-t="bool"><option value="true"${v ? " selected" : ""}>Yes</option><option value="false"${!v ? " selected" : ""}>No</option></select>`
          : kind === "basis" ? `<select id="${id}" data-p="${path}" data-k="${k}" data-t="str">${["consolidated", "standalone"].map((b) => `<option${b === v ? " selected" : ""}>${b}</option>`).join("")}</select>`
            : `<input id="${id}" type="number" step="${kind === "int" ? 1 : "any"}" data-p="${path}" data-k="${k}" data-t="num" value="${esc(v)}">`;
        return `<div class="f"><label for="${id}">${esc(label)}</label>${ctl}</div>`;
      }).join("")}</div>`;
    }).join("");
    $("rulesJson").value = JSON.stringify(state.rules, null, 2);
  }
  function readRulesForm() {
    document.querySelectorAll("#rules [data-p]").forEach((el) => {
      const obj = getPath(state.rules, el.dataset.p), k = el.dataset.k;
      if (el.dataset.t === "bool") obj[k] = el.value === "true";
      else if (el.dataset.t === "str") obj[k] = el.value;
      else { const v = parseFloat(el.value); if (isFinite(v)) obj[k] = v; }
    });
  }
  function refreshDecisions(keepOpen) {
    const r = state.result, open = keepOpen ? $("rulesPanel").open : false;
    const res = ER.redecide(r, state.rules.policy, { quality: state.rules.quality });
    if (res.basis !== r.basis) state.basis = res.basis;
    state.result = res;
    state.valBase = res.valuation ? { ...res.valuation } : null;
    if (!state.valEdited && state.valBase) state.val = { ...state.valBase, price: state.val ? state.val.price : null };
    rendered.clear();
    renderView();
    if (open) $("rulesPanel").open = true;
  }

  // ---------------- download
  let dlPromise = null;
  const inClaude = () => !!(window.claude && typeof window.claude.use === "function");
  function downloadsNS() {
    if (!inClaude()) return Promise.resolve(null);
    if (!dlPromise) dlPromise = Promise.race([Promise.resolve(window.claude.use("downloads")).catch(() => null), new Promise((r) => setTimeout(() => r(null), 20000))]);
    return dlPromise;
  }
  const NO_DL = "Downloads aren't available in this view. Open the public site, or ask the owner for the files.";
  async function saveFile(name, data) {
    if (inClaude()) {
      const dl = await downloadsNS();
      if (!dl) return { ok: false, msg: NO_DL };
      try { await dl.save({ filename: name, data: new Blob([data]) }); return { ok: true }; }
      catch (e) {
        const code = e && e.code;
        const msg = { declined: "Download cancelled.", rate_limited: "Another download prompt is open; try again.", host_unavailable: "This app can't save files. Open the page in a browser.", too_large: "The file is too large here." }[code];
        return { ok: false, msg: msg || `Download not available here (${code || "error"}).` };
      }
    }
    const url = URL.createObjectURL(new Blob([data]));
    const a = document.createElement("a");
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 8000);
    return { ok: true };
  }
  const stem = () => state.company.replace(/[^A-Za-z0-9 ._-]/g, "").trim().replace(/\s+/g, "_") || "Company";
  async function build(kind) {
    const r = state.result, o = { company: state.company, files: state.files, valuation: state.val };
    if (kind === "xlsx") {
      await loadScript(LIBS.excel); await loadScript(LIBS.pptx);
      return [`${stem()}_research_workbook.xlsx`, await ERX.buildExcel(r, { ...o, ExcelJS: window.ExcelJS, JSZip: window.JSZip })];
    }
    if (kind === "pdf") {
      await loadScript(LIBS.jspdf); await loadScript(LIBS.autotable);
      return [`${stem()}_research_report.pdf`, ERX.buildPdf(r, { ...o, jsPDF: window.jspdf.jsPDF })];
    }
    await loadScript(LIBS.pptx);
    return [`${stem()}_summary_deck.pptx`, await ERX.buildPptx(r, { ...o, PptxGenJS: window.PptxGenJS, JSZip: window.JSZip })];
  }
  const FILE_ART = (label, color) => `<svg class="fi" viewBox="0 0 64 76" aria-hidden="true"><path d="M8 2h34l20 20v48a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4V6a4 4 0 0 1 4-4z" fill="var(--soft)" stroke="var(--ink)" stroke-width="2.5"/><path d="M42 2v20h20" fill="none" stroke="var(--ink)" stroke-width="2.5"/><rect x="0" y="38" width="50" height="24" rx="6" fill="${color}"/><text x="25" y="55" text-anchor="middle" font-size="14" font-weight="900" fill="#fff" font-family="Archivo,Arial">${label}</text></svg>`;
  function renderExport() {
    const pend = state.result.items.filter((i) => i.status === "Pending").length;
    $("gate").innerHTML = pend ? `<span class="tag" style="color:var(--bad);font-size:15px;padding:7px 14px">${ic("alert")}${pend} item(s) still need review</span>`
      : `<span class="tag" style="color:var(--ok);font-size:15px;padding:7px 14px">${ic("check")}Everything decided</span>`;
    $("xgrid").innerHTML = [["xlsx", "XLS", "var(--s3)", "Excel workbook", "Statements, ratios, DCF and sources"],
      ["pdf", "PDF", "var(--s1)", "Research report", "Charts, scorecard and valuation"],
      ["pptx", "PPT", "var(--s2)", "Presentation", "Ten slides, editable charts"]]
      .map(([k, lab, col, t, d]) => `<div class="card x">${FILE_ART(lab, col)}<h3>${esc(t)}</h3><p>${esc(d)}</p><button class="btn primary" type="button" data-x="${k}">${ic("export")}Download</button></div>`).join("");
    if (inClaude()) downloadsNS().then((dl) => { if (!dl) { $("xmsg").textContent = NO_DL; document.querySelectorAll("[data-x]").forEach((b) => (b.disabled = true)); } });
  }
  async function onExport(kind, btn) {
    const msg = $("xmsg");
    btn.disabled = true;
    const label = btn.innerHTML;
    btn.textContent = "Building…";
    try {
      let name, data;
      if (kind === "zip") {
        const parts = [];
        for (const k of ["xlsx", "pdf", "pptx"]) { msg.textContent = `Building ${k.toUpperCase()}…`; parts.push(await build(k)); }
        const z = new window.JSZip();
        for (const [n, d] of parts) z.file(n, d, { createFolders: false });
        data = await z.generateAsync({ type: "arraybuffer", compression: "DEFLATE" });
        name = `${stem()}_research_pack.zip`;
      } else { msg.textContent = `Building ${kind.toUpperCase()}…`; [name, data] = await build(kind); }
      const res = await saveFile(name, data);
      msg.textContent = res.ok ? `${name} is ready.` : res.msg;
    } catch (e) { msg.textContent = `Could not build the file: ${(e && e.message) || e}`; }
    finally { btn.disabled = false; btn.innerHTML = label; }
  }

  // ------------------------------------------------------------ source drawer
  async function openSource(metric, fy) {
    const r = state.result;
    const s = r.sources.find((x) => x.basis === state.basis && x.metric === metric && x.fy === fy);
    if (!s) return;
    const label = (Object.values(ERX.STATEMENT_ROWS).flat().find(([, k]) => k === metric) || [metric])[0];
    $("dwKicker").textContent = `${cap1(s.basis)} · ${STMT[s.stmt] || s.stmt} · ${fy}`;
    $("dwTitle").textContent = label.replace(" (₹, not scaled)", "");
    const doc = state.docs.find((d) => d.idx === s.docIdx);
    const restated = r.findings.find((f) => f.rule === "restatement" && f.basis === s.basis && f.fy === fy && f.detail.metric === metric);
    $("dwBody").innerHTML = `<div class="facts"><div><b>${esc(metric === "eps_basic_diluted" ? "₹" + s.v.toFixed(2) : "₹" + cr2(s.v) + " cr")}</b>Value</div>
      <div><b>${esc(nIN2.format(s.value))}</b>Printed (${esc(s.unit)})</div><div><b>p.${esc(s.page)}</b>${esc(s.kind === "own report" ? `${fy} report` : "Next year's report")}</div></div>
      ${restated ? `<div class="imp">${esc(restated.message)}</div>` : ""}
      <div class="excerpt">${esc(s.excerpt)}</div>
      <div id="dwPage">${doc ? '<p class="muted small">Drawing the page…</p>' : `<p class="muted small">Analyse the PDF itself to see the page here.</p>`}</div>`;
    $("drawer").hidden = false;
    $("dwClose").focus();
    if (doc && isNum(s.y)) drawPage(s, doc, state.zoom);
  }
  let drawSeq = 0;
  async function drawPage(s, doc, zoom) {
    const seq = ++drawSeq, host = $("dwPage");
    try {
      const page = await doc.pdf.getPage(s.page);
      if (seq !== drawSeq) return;
      host.innerHTML = `<div class="row" style="margin-bottom:8px;justify-content:space-between"><span class="muted small">${esc(s.doc)} · page ${esc(s.page)} of ${esc(doc.numPages)}</span>
        <div class="seg" role="group" aria-label="Zoom"><button type="button" data-z="1" aria-pressed="${zoom === 1}">Fit</button><button type="button" data-z="1.5" aria-pressed="${zoom === 1.5}">Zoom</button></div></div><div class="page"><div class="pin"></div></div>`;
      host.querySelector(".seg").onclick = (e) => { const b = e.target.closest("button"); if (!b) return; state.zoom = +b.dataset.z; drawPage(s, doc, state.zoom); };
      const box = host.querySelector(".page"), pin = host.querySelector(".pin");
      const w = (box.clientWidth || 500) * zoom, dpr = window.devicePixelRatio || 1;
      const vp1 = page.getViewport({ scale: 1 }), vp = page.getViewport({ scale: Math.min(4, (w * dpr) / vp1.width) });
      const canvas = document.createElement("canvas");
      canvas.width = Math.floor(vp.width); canvas.height = Math.floor(vp.height);
      canvas.style.width = `${w}px`; pin.style.width = `${w}px`;
      pin.appendChild(canvas);
      await page.render({ canvasContext: canvas.getContext("2d"), viewport: vp }).promise;
      if (seq !== drawSeq) return;
      const [ax, ay, bx, by] = vp.convertToViewportRectangle([s.x0 - 4, s.y - s.h * 0.4, s.x1 + 4, s.y + s.h * 1.1]);
      const k = w / vp.width, left = Math.min(ax, bx) * k, top = Math.min(ay, by) * k;
      const mk = document.createElement("div");
      mk.className = "mark";
      Object.assign(mk.style, { left: `${left}px`, top: `${top}px`, width: `${Math.abs(bx - ax) * k}px`, height: `${Math.abs(by - ay) * k}px` });
      pin.appendChild(mk);
      box.scrollTop = Math.max(0, top - box.clientHeight / 2);
      box.scrollLeft = Math.max(0, Math.max(ax, bx) * k - box.clientWidth + 24);
    } catch (e) { host.innerHTML = `<p class="muted small">The page could not be drawn (${esc((e && e.message) || e)}).</p>`; }
  }
  const closeDrawer = () => { $("drawer").hidden = true; };

  // ------------------------------------------------------------ events and boot
  function route() {
    const h = location.hash.slice(1);
    if (!VIEW_IDS.includes(h)) return;
    state.view = h;
    if (state.screen === "app") renderView();
  }
  function bind() {
    $("tabs").innerHTML = VIEWS.map(([v, l]) => `<a href="#${v}" data-v="${v}">${ic(v)}${esc(l)}</a>`).join("");
    addEventListener("hashchange", () => { route(); if (window.scrollY > 300) window.scrollTo(0, 0); });
    $("home").onclick = (e) => { e.preventDefault(); if (state.result && state.screen === "landing") setScreen("app"); else if (state.result) { location.hash = "overview"; } };
    $("pick").onclick = () => $("files").click();
    $("sample").onclick = loadSample;
    $("files").onchange = (e) => { if (e.target.files.length) runFiles(e.target.files); e.target.value = ""; };
    $("drop").onsubmit = (e) => e.preventDefault();
    $("cancel").onclick = () => state.abort && state.abort.abort();
    $("newBtn").onclick = () => { setScreen("landing"); window.scrollTo(0, 0); $("pick").focus(); };
    $("backBtn").onclick = () => setScreen("app");
    const dz = $("drop");
    addEventListener("dragover", (e) => { e.preventDefault(); if (state.screen === "landing") dz.classList.add("over"); });
    addEventListener("dragleave", (e) => { if (!e.relatedTarget) dz.classList.remove("over"); });
    addEventListener("drop", (e) => { e.preventDefault(); dz.classList.remove("over"); if (state.screen !== "busy" && e.dataTransfer && e.dataTransfer.files.length) runFiles(e.dataTransfer.files); });
    $("basisSeg").onclick = (e) => { const b = e.target.closest("button"); if (!b) return; state.basis = b.dataset.b; rendered.clear(); renderView(); };
    $("coName").onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); e.target.blur(); } };
    $("coName").onblur = (e) => { const t = e.target.textContent.trim(); if (t) state.company = t.slice(0, 80); e.target.textContent = state.company; };
    $("stTable").onclick = (e) => { const b = e.target.closest("button.cell"); if (b) openSource(b.dataset.m, b.dataset.y); };
    $("dwClose").onclick = closeDrawer;
    addEventListener("keydown", (e) => { if (e.key === "Escape" && !$("drawer").hidden) closeDrawer(); });
    $("scenSeg").onclick = (e) => { const b = e.target.closest("button"); if (!b) return; state.scen = b.dataset.s; $("scenSeg").querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", x === b)); renderValRes(); };
    $("valForm").oninput = (e) => {
      const el = e.target, k = el.dataset.k;
      if (!k) return;
      const raw = el.value === "" ? null : parseFloat(el.value);
      state.val[k] = raw === null || !isFinite(raw) ? (k === "price" ? null : state.val[k]) : el.dataset.pct === "true" ? raw / 100 : raw;
      if (k !== "price") state.valEdited = true;
      renderValRes();
    };
    $("valReset").onclick = () => { state.val = { ...state.valBase, price: state.val.price }; state.valEdited = false; rerender("valuation"); };
    $("items").onclick = (e) => {
      const b = e.target.closest("button[data-act]");
      if (!b) return;
      const i = +b.dataset.i, it = state.result.items[i];
      if (b.dataset.act === "undo") it.manual = false;
      else { it.manual = true; it.status = b.dataset.act === "approve" ? "Approved" : "Rejected"; it.decision = $(`ov-${i}`).value; it.note = "Decided by you."; }
      refreshDecisions(false);
    };
    $("rulesApply").onclick = () => {
      readRulesForm(); saveRules(); refreshDecisions(true);
      const r = state.result;
      toast(`${r.items.filter((i) => i.status === "Auto-approved").length} of ${r.items.length} decided by the rules`);
    };
    $("rulesReset").onclick = () => { state.rules = defaultRules(); saveRules(); for (const it of state.result.items) it.manual = false; refreshDecisions(true); toast("Rules reset"); };
    $("rulesCopy").onclick = async () => { try { await navigator.clipboard.writeText($("rulesJson").value); $("rulesMsg").textContent = "Copied"; } catch (e) { $("rulesJson").select(); $("rulesMsg").textContent = "Select and copy the text"; } };
    $("rulesLoad").onclick = () => {
      try { const d = defaultRules(); mergeKnown(d, JSON.parse($("rulesJson").value)); state.rules = d; saveRules(); refreshDecisions(true); toast("Rules loaded"); }
      catch (e) { $("rulesMsg").textContent = "That isn't valid JSON"; }
    };
    document.addEventListener("click", (e) => { const b = e.target.closest("[data-x]"); if (b && !b.disabled) onExport(b.dataset.x, b); });
  }

  function start(saved) {
    bind();
    if (saved && saved.rules) state.rules = mergeKnown(defaultRules(), saved.rules);
    setScreen("landing");
    setTimeout(() => { if (inClaude()) downloadsNS(); }, 0);
  }
  const hot = window.claude && window.claude.hot;
  if (hot && hot.snapshot) hot.snapshot(() => ({ rules: state.rules }));
  if (hot && hot.ready) hot.ready(start); else start((hot && hot.data) || {});
}
