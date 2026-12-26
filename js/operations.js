"use strict";
/* Pécule — Page d'un compte, filtres, saisie complète, échéances, création de compte, relevé, import et export.
   Scripts classiques chargés dans l'ordre (defer) : ils partagent leurs déclarations. Voir index.html. */
/* ============ Tableau de bord d'un compte ============ */
function dailySeries(ids, from, to) {
  const st0 = addDays(S().start || from, -1); if (from < st0) from = st0;
  if (daysBetween(from, to) < 6) from = addDays(to, -6);
  const ev = {};
  for (const id of ids) for (const [t, v] of idx()[id] || []) if (t.st !== "annulee" && t.date > from && t.date <= to) ev[t.date] = (ev[t.date] || 0) + v;
  const tday = today();
  let adj = 0;
  if (to > tday) for (const o of occurrences(to)) for (const [a, v] of sides(o)) if (ids.includes(a)) { const d = o.date < tday ? tday : o.date; if (d > from) ev[d] = (ev[d] || 0) + v; else if (d === from) adj += v; }
  let b = ids.reduce((s, id) => s + balance(id, {upTo: from}), 0) + adj;
  const pts = []; const n = daysBetween(from, to);
  for (let i = 0; i <= n; i++) { const d = addDays(from, i); if (i) b += ev[d] || 0; pts.push([d, r2(b)]); }
  return pts;
}
function accPeriod(a, d) {
  d = d || today();
  const r = Math.min(31, Math.max(1, Number(a?.resetDay) || 1)), k = ym(d);
  const dOf = kk => { const [y, m] = kk.split("-").map(Number); return Math.min(r, dim(y, m)); }, mk = kk => `${kk}-${pad(dOf(kk))}`;
  const start = Number(d.slice(8)) >= dOf(k) ? mk(k) : mk(ymAdd(k, -1));
  let end = addDays(mk(ymAdd(ym(start), 1)), -1);
  if (a?.restEnd && a.restEnd >= d && a.restEnd > start) end = a.restEnd;
  return [start, end];
}
/* Fin du restant : fin de la période du compte, une date précise ce mois-ci,
   ou « le mois suivant » (ex. le 24 du mois prochain : utile avec une carte à débit différé) */
function restEndOf(a, d) {
  d = d || today();
  if (a?.restNext && !(a.restEnd && a.restEnd >= d)) return accPeriod({...a, restEnd: null}, ymAdd(ym(d), 1) + "-01")[1];
  return accPeriod(a, d)[1];
}
const isCalPeriod = a => (Number(a?.resetDay) || 1) === 1 && !(a?.restEnd && a.restEnd >= today());
const endLabel = a => "au " + dayShort(restEndOf(a));
const perName = a => isCalPeriod(a) ? MOIS[Number(today().slice(5, 7)) - 1] : "depuis le " + dayShort(accPeriod(a)[0]);
function flows(id, from, to) {
  let inc = 0, exp = 0; const cats = {};
  for (const [t] of idx()[id] || []) {
    if (t.st === "annulee" || t.date < from || t.date > to) continue;
    if (t.account === id) for (const s of t.splits || []) { if (noStat(s) || s.noRep) continue; if (s.amount > 0 && !s.refund) inc += s.amount; else { exp -= s.amount; const c = catTop(s.cat) || "none"; cats[c] = (cats[c] || 0) - s.amount; } }
  }
  return {inc: r2(inc), exp: r2(exp), cats: Object.entries(cats).map(([c, v]) => ({c: c === "none" ? null : c, v: r2(v)})).filter(x => x.v > 0.004).sort((a, b) => b.v - a.v)};
}
function monthFlows(id, k) {
  let inc = 0, exp = 0; const cats = {};
  for (const [t, v] of idx()[id] || []) {
    if (t.st === "annulee" || !t.date.startsWith(k)) continue;
    if (t.account === id) for (const s of t.splits || []) { if (noStat(s) || s.noRep) continue; if (s.amount > 0 && !s.refund) inc += s.amount; else { exp -= s.amount; const c = catTop(s.cat) || "none"; cats[c] = (cats[c] || 0) - s.amount; } }
  }
  return {inc: r2(inc), exp: r2(exp), cats: Object.entries(cats).map(([c, v]) => ({c: c === "none" ? null : c, v: r2(v)})).filter(x => x.v > 0.004).sort((a, b) => b.v - a.v)};
}
function loanPlan(l) {
  return memo("lp" + l.id, () => {
    const L = l.loan; if (!L) return null;
    let cap = -balance(l.id), d = L.first; const anchor = Number(L.first.slice(8)); let n = 0, intr = 0, g = 0;
    for (const [t] of idx()[l.id] || []) if (t.account !== l.id) {} // no-op
    while (d < today() && g++ < 600) d = addMonths(d, 1, anchor);
    while (cap > 0.004 && g++ < 900) { const rate = rateAt(L.rates, d, L.rate), pay = rateAt(L.pays, d, L.payment); const i = cap * rate / 1200; const c = Math.min(cap, pay - i - (L.ins || 0)); if (c <= 0) return {n: Infinity}; intr += i; cap -= c; n++; if (cap > 0.004) d = addMonths(d, 1, anchor); }
    const paidInt = Object.values(A().tx).filter(t => t.loanId === l.id && t.st !== "annulee").reduce((s, t) => s + (t.splits || []).filter(x => x.memo === "intérêts").reduce((a, x) => a - x.amount, 0), 0);
    return {n, end: d, futureInt: r2(intr), paidInt: r2(paidInt)};
  });
}
function smoothPath(pts) {
  if (pts.length < 2) return "";
  let p = `M${pts[0][0].toFixed(1)},${pts[0][1].toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2;
    const c1x = p1[0] + (p2[0] - p0[0]) / 6, c1y = p1[1] + (p2[1] - p0[1]) / 6, c2x = p2[0] - (p3[0] - p1[0]) / 6, c2y = p2[1] - (p3[1] - p1[1]) / 6;
    p += `C${c1x.toFixed(1)},${c1y.toFixed(1)} ${c2x.toFixed(1)},${c2y.toFixed(1)} ${p2[0].toFixed(1)},${p2[1].toFixed(1)}`;
  }
  return p;
}
function AreaChart({series, split, warn, mark, light: _l, col: col0, h: h0}) {
  const light = false;
  if (!series || series.length < 2) return null;
  const W = typeof innerWidth === "number" && innerWidth >= 1000 ? 700 : 340, H = h0 || 130, top = 10, bot = 22;
  const step = Math.max(1, Math.floor(series.length / 60));
  const s = series.filter((_, i) => i % step === 0 || i === series.length - 1 || series[i][0] === split || (mark && series[i][0] === mark[0]));
  const vals = s.map(p => p[1]); let mn = Math.min(...vals), mx = Math.max(...vals); if (mx - mn < 1) { mx += 50; mn -= 50; } const pad0 = (mx - mn) * .12; mn -= pad0; mx += pad0;
  const x = i => 6 + i * (W - 12) / (s.length - 1), y = v => top + (H - top - bot) * (1 - (v - mn) / (mx - mn));
  const si = Math.max(0, s.findIndex(p => p[0] >= split));
  const P = s.map((p, i) => [x(i), y(p[1])]);
  const past = P.slice(0, si + 1), fut = P.slice(si);
  const col = col0 || (light ? "#fff" : "var(--accent)");
  const lo = vals.indexOf(Math.min(...vals));
  return html`<svg class="chart" viewBox=${`0 0 ${W} ${H}`} role="img" aria-label="Évolution du solde, réel puis prévu">
    <defs><linearGradient id=${"g" + (light ? "l" : "d")} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color=${col} stop-opacity=${light ? .35 : .22} /><stop offset="1" stop-color=${col} stop-opacity="0" /></linearGradient></defs>
    ${mn < 0 && mx > 0 && html`<line x1="0" x2=${W} y1=${y(0)} y2=${y(0)} stroke=${light ? "rgba(255,255,255,.45)" : "var(--neg)"} stroke-dasharray="3 4" />`}
    ${past.length > 1 && html`<path d=${smoothPath(past) + `L${past[past.length - 1][0]},${H - bot}L0,${H - bot}Z`} fill=${`url(#g${light ? "l" : "d"})`} />`}
    ${past.length > 1 && html`<path d=${smoothPath(past)} fill="none" stroke=${col} stroke-width="2.6" stroke-linecap="round" />`}
    ${fut.length > 1 && html`<path d=${smoothPath(fut)} fill="none" stroke=${col} stroke-width="2.4" stroke-dasharray="5 5" opacity=".85" />`}
    <circle cx=${P[si][0]} cy=${P[si][1]} r="4.5" fill=${light ? "var(--hero)" : "var(--surface)"} stroke=${col} stroke-width="2.5" />
    <circle cx=${P[P.length - 1][0]} cy=${P[P.length - 1][1]} r="3.5" fill=${col} />
    ${(() => { if (!mark) return null; const mi = s.findIndex(p => p[0] >= mark[0]); if (mi < 0) return null; const mx2 = P[mi][0];
      return html`<line x1=${mx2} x2=${mx2} y1=${top} y2=${H - bot} stroke="var(--accent)" stroke-width="1.5" stroke-dasharray="2 3" opacity=".7" /><circle cx=${mx2} cy=${P[mi][1]} r="4" fill="var(--accent)" /><text x=${Math.min(mx2 + 6, W - 80)} y=${Math.min(P[mi][1] + 18, H - bot - 4)} style="font-weight:700;fill:var(--accent);paint-order:stroke;stroke:var(--surface);stroke-width:4px;stroke-linejoin:round">${mark[1]}</text>`; })()}
    ${series.length > 200 ? (() => { const mk = []; for (let i = 0; i < s.length; i++) if (i > 0 && s[i][0].slice(0, 7) !== s[i - 1][0].slice(0, 7)) mk.push(i); return mk.map((i, j) => html`<line x1=${P[i][0]} x2=${P[i][0]} y1=${H - bot} y2=${H - bot + 3} stroke="var(--line)" />${j % 2 === 1 && html`<text x=${P[i][0]} y=${H - 5} text-anchor="middle">${monthShort(s[i][0])}</text>`}`); })()
      : html`<text x="2" y=${H - 5} style=${light ? "fill:rgba(255,255,255,.75)" : ""}>${dayShort(s[0][0])}</text>
    <text x=${Math.min(Math.max(P[si][0], 30), W - 60)} y=${H - 5} text-anchor="middle" style=${"font-weight:700;" + (light ? "fill:#fff" : "fill:var(--ink)")}>aujourd'hui</text>
    <text x=${W - 2} y=${H - 5} text-anchor="end" style=${light ? "fill:rgba(255,255,255,.75)" : ""}>${dayShort(s[s.length - 1][0])}</text>`}
    ${lo > si && html`<text x=${Math.min(Math.max(P[lo][0], 40), W - 40)} y=${Math.max(P[lo][1] - 8, 10)} text-anchor="middle" style=${"font-weight:700;" + (light ? "fill:#fff" : "fill:var(--ink);paint-order:stroke;stroke:var(--surface);stroke-width:4px;stroke-linejoin:round")}>mini ${fmt0(vals[lo])}</text>`}
  </svg>`;
}
function HBars({rows, total}) {
  return html`<div style="display:flex;flex-direction:column;gap:10px">${rows.map(r => html`<button class="hbar" onClick=${r.onClick}>
    <span style="display:flex;align-items:center;gap:10px"><${CatIcon} id=${r.c} sm /><span class="grow t1" style="font-size:14.5px">${r.c ? catName(r.c) : "sans catégorie"}</span><span class="amt" style="font-size:14.5px">${fmt(r.v)}</span></span>
    <span class="progress" style="margin:6px 0 0 40px;height:6px"><i style=${`width:${Math.max(3, r.v / rows[0].v * 100)}%;background:${r.c ? catColor(r.c) : "#9AA1B5"}`}></i></span>
  </button>`)}</div>`;
}
const ACC_FLT = {};
/* v143 : courbe des 30 prochains jours sur la page d'un compte (canevas « Pécule — aperçu des prévisions sur la page d'un compte ») : solde de chaque jour,
   à partir d'aujourd'hui, avec les mêmes opérations que Prévisions. Angles arrondis (v145) d'un jour au suivant seulement : entre deux jours, la courbe ne
   dépasse jamais leurs deux soldes, donc pas de faux passage sous zéro. Ligne du zéro toujours visible, passages sous zéro en rouge, point plein à la date choisie dans Prévisions. */
const AHEAD = 30;
const aheadSer = a => { const t = today(), to = addDays(t, AHEAD); return dailySeries([a.id], t, to).filter(p => p[0] >= t); };
const aheadNeg = ser => { const out = []; let c = null; ser.forEach(([d, v], i) => { if (v < -.004) { if (c) { c.to = d; c.j = i; } else out.push(c = {from: d, to: d, i, j: i}); } else c = null; }); return out; };
const duAu = (x, y) => x === y ? "le " + dayShort(x) : "du " + (x.slice(0, 7) === y.slice(0, 7) ? (Number(x.slice(8)) === 1 ? "1er" : Number(x.slice(8))) : dayShort(x)) + " au " + dayShort(y);
function aheadTxt(ser) {
  const t = ser[0][0], end = ser[ser.length - 1][0], neg = aheadNeg(ser), vals = ser.map(p => p[1]), mn = Math.min(...vals);
  if (neg.length) { const n = neg[0], days = neg.reduce((s, x) => s + x.j - x.i + 1, 0);
    if (neg.length > 1) return "Sous zéro " + days + " jours, d'abord " + duAu(n.from, n.to);
    return "Sous zéro " + (n.from === t && n.to === end ? "pendant ces 30 jours" : n.to === end ? "à partir du " + dayShort(n.from) : n.from === t ? (n.to === t ? "aujourd'hui" : "jusqu'au " + dayShort(n.to)) : duAu(n.from, n.to)); }
  if (Math.max(...vals) - mn < .005) return "Aucun mouvement prévu d'ici là";
  const d = ser[vals.indexOf(mn)][0]; return "Au plus bas : " + fmt0(mn) + (d === t ? " aujourd'hui" : " le " + dayShort(d));
}
function AheadChart({ser, mark}) {
  /* largeur du dessin = largeur affichée : les textes gardent leur taille, aussi quand la fenêtre du Mac change */
  const wOf = () => innerWidth >= 1000 ? 756 : Math.max(280, Math.min(488, innerWidth - 72)), [W, setW] = useState(wOf);
  useEffect(() => { const f = () => setW(wOf()); addEventListener("resize", f); return () => removeEventListener("resize", f); }, []);
  if (ser.length < 2) return null;
  const H = 150, T = 14, B = 26, n = ser.length - 1, vals = ser.map(p => p[1]), neg = aheadNeg(ser);
  let mn = Math.min(0, ...vals), mx = Math.max(0, ...vals); if (mx - mn < 1) mx = mn + 1; if (mn < 0) mn -= (mx - mn) * .2;
  const X = i => 6 + i * (W - 12) / n, Y = v => T + (H - T - B) * (1 - (v - mn) / (mx - mn)), y0 = Y(0), f = v => v.toFixed(1);
  const line = vals.reduce((d, v, i) => { if (!i) return "M" + f(X(0)) + " " + f(Y(v)); const m = f((X(i - 1) + X(i)) / 2); return d + "C" + m + " " + f(Y(vals[i - 1])) + " " + m + " " + f(Y(v)) + " " + f(X(i)) + " " + f(Y(v)); }, ""), area = line + `L${f(X(n))} ${f(y0)}L${f(X(0))} ${f(y0)}Z`;
  const lo = vals.indexOf(Math.min(...vals)), seg = neg.find(x => lo >= x.i && lo <= x.j), mi = ser.findIndex(p => p[0] === mark);
  const lx = seg ? (X(lo) + X(seg.j)) / 2 : X(lo), lab = seg ? fmt0(vals[lo]) : "", half = lab.length * 4 + 2, showD = lx > 100 && lx < W - 72;
  return html`<svg class="chart ahead" viewBox=${`0 0 ${W} ${H}`} role="img" aria-label=${"Solde jour après jour, d'aujourd'hui au " + dayShort(ser[n][0]) + ". " + aheadTxt(ser)}>
    <defs><clipPath id="ah-up"><rect x="0" y="0" width=${W} height=${f(y0)} /></clipPath><clipPath id="ah-dn"><rect x="0" y=${f(y0)} width=${W} height=${H} /></clipPath></defs>
    <path class="ah-f" d=${area} clip-path="url(#ah-up)" />${neg.length > 0 && html`<path class="ah-nf" d=${area} clip-path="url(#ah-dn)" />`}
    <line class="ah-0" x1="0" x2=${W} y1=${f(y0)} y2=${f(y0)} /><path class="ah-l" d=${line} clip-path=${neg.length ? "url(#ah-up)" : null} />
    ${neg.length > 0 && html`<path class="ah-nl" d=${line} clip-path="url(#ah-dn)" />`}
    ${lab && html`<text class="ah-nt" x=${f(Math.min(W - half, Math.max(half, lx)))} y=${f(Y(vals[lo]) + 17)} text-anchor="middle">${lab}</text>`}
    <circle class="ah-t" cx=${f(X(0))} cy=${f(Y(vals[0]))} r="5" />${mi >= 0 && html`<circle class="ah-m" cx=${f(X(mi))} cy=${f(Y(vals[mi]))} r="5" />`}
    <text class="ah-d on" x="0" y=${H - 5}>aujourd'hui</text>${showD && html`<text class="ah-d" x=${f(lx)} y=${H - 5} text-anchor="middle">${dayShort(ser[lo][0])}</text>`}<text class="ah-d" x=${W} y=${H - 5} text-anchor="end">${dayShort(ser[n][0])}</text>
  </svg>`;
}
/* v81 : page d'un compte, maquette A « tout sur une page » (canevas « Pécule — page d'un compte ») : en-tête à la couleur du compte,
   puis « À valider », « À venir » jusqu'à la fin de la période (ou au débit d'une carte), « Validées » ; la loupe ouvre la liste complète (recherche, filtres, sélection) */
function AccHero({a, nPend}) {
  const t = today(), b = shownBal(a), card = a.type === "carte", pret = a.type === "pret";
  const [E, eomBal] = card || pret ? [null, null] : accEnd(a);
  const low = a.warn != null && a.warn !== "" && b < Number(a.warn);
  let hint = "", box = null;
  if (card) {
    const enc = balance(a.id), nx = occurrences(addDays(t, 45)).find(o => o.card === a.id), [cs, ce] = cardCycle(a, t);
    const total = daysBetween(cs, ce) + 1, done = Math.min(total, Math.max(0, daysBetween(cs, t) + 1)), left = Math.max(0, total - done);
    const prevDebit = occurrences(t).find(o => o.card === a.id && o.date <= t);
    hint = [Math.abs(enc - b) > .004 ? "Encours " + fmt(enc) : "", nPend ? nPend + " à valider" : ""].filter(Boolean).join(" · ");
    box = html`<div class="acyc">
      <div class="acyc-r"><span>${nx ? "Débit le " + dayShort(nx.date) + (a.linked && A().acc[a.linked] ? " sur " + accName(a.linked) : "") : "Rien à débiter"}</span>${nx && html`<b>${fmt(-nx.amount)}</b>`}</div>
      <div class="acyc-bar" aria-hidden="true"><i style=${"width:" + Math.round(done / total * 100) + "%"}></i></div>
      <span class="acyc-s">Cycle du ${dayShort1(cs)} au ${dayShort(ce)} · ${left ? "se termine dans " + left + (left > 1 ? " jours" : " jour") : "se termine aujourd'hui"}</span>
      ${prevDebit && html`<span class="acyc-s" style="color:var(--warn)">Le débit du ${dayShort(prevDebit.date)} (${fmt(-prevDebit.amount)}, cycle précédent) attend ta validation.</span>`}</div>`;
  } else if (pret) { const lp = loanPlan(a); if (lp && isFinite(lp.n)) hint = `${lp.n} échéances · fin ${monthShort(ym(lp.end))} ${lp.end.slice(0, 4)}`; }
  const ser = card || pret ? null : aheadSer(a), sz = ser && aheadNeg(ser).length > 0, inR = !!ser && E <= ser[ser.length - 1][0];
  return html`<section class=${"hero acc-hero ahero p-" + accFam(a)}>
    <div class="cap">${pret ? "Capital restant dû" : "Solde validé"}</div>
    <div class="big">${fmt(pret ? -b : b)}</div>
    ${!card && !pret ? html`<button type="button" class="ah-b" aria-label=${"Ouvrir les prévisions de " + a.name} onClick=${() => NAV.push({v: "prev", id: a.id})}>
      <span class=${"ah-h" + (eomBal < 0 ? " bad" : "")}>${inR && html`<i aria-hidden="true"></i>`}<span class="grow">Il te restera <b>${fmt(eomBal)}</b> <span style="white-space:nowrap">le ${dayShort(E)}</span>${low ? " · sous l'alerte" : ""}</span><span aria-hidden="true" style="font-size:20px;line-height:1">›</span></span>
      <span class="ah-c">Les 30 prochains jours</span>
      <${AheadChart} ser=${ser} mark=${E} />
      <span class=${"ah-s" + (sz ? " bad" : "")}>${aheadTxt(ser)}</span></button>` : hint && html`<div class="hint">${hint}</div>`}
    ${box}
  </section>`;
}
/* Ce que montre la page : à valider (avant aujourd'hui), à venir (jusqu'à la fin de la période, ou jusqu'au débit pour une carte), validées de la période */
function accBuckets(a) {
  const id = a.id, t = today(), card = a.type === "carte";
  const nx = card ? occurrences(addDays(t, 45)).find(o => o.card === id) : null;
  const end = card ? (nx ? nx.date : cardCycle(a, t)[1]) : a.type === "pret" ? addDays(t, 40) : restEndOf(a);
  const isVal = x => ["pointee", "verrouillee"].includes(sideSt(x, id));
  const all = (idx()[id] || []).map(([x]) => x).filter(x => sideSt(x, id) !== "annulee");
  const planned = S().hidePlanned ? [] : occurrences(end).filter(o => o.date <= end && sides(o).some(([x]) => x === id));
  const asc = l => sortTx(l, "dd", id).reverse();
  const eD = x => grpD(x, id);
  const pend = asc([...planned.filter(o => eD(o) < t), ...all.filter(x => eD(x) < t && !isVal(x))]);
  const up = asc([...planned.filter(o => eD(o) >= t), ...all.filter(x => eD(x) >= t && x.date <= end && !isVal(x))]);
  const from = accPeriod(a)[0], val = sortTx(all.filter(x => isVal(x) && x.date <= t), "dd", id);
  let done = val.filter(x => x.date >= from); if (done.length < 3) done = val.slice(0, 5);
  /* v93 : listes affichées, avec les regroupements faits à la main ; une part validée reste avec celles qui attendent */
  const pull = grpPull([...pend, ...up], all, id, isVal), pS = new Set(pull.map(x => x.id));
  const dpend = pull.length ? asc([...pend, ...pull.filter(x => eD(x) < t)]) : pend, dup = pull.length ? asc([...up, ...pull.filter(x => eD(x) >= t)]) : up;
  const run = (S().runMode || "all") !== "none" ? runBal(id, end) : null, runV = {};
  if (run) { let r = balance(id, {cleared: true}); for (const x of dpend) { if (!isVal(x)) r += amtFor(x, id); runV[x.id] = r2(r); } }
  return {pend, up, done, end, from, run, runV, show: {pend: grpFold(dpend, id, false), up: grpFold(dup, id, false), done: grpFold(done.filter(x => !pS.has(x.id)), id, true)}};
}
function JointCard() {
  const pm = prOn() ? prMonth(ym(today())) : null, nm = (PR()?.name || "").trim() || "l'autre personne";
  return html`<button class="card pad" style="border:0;text-align:left;width:100%;display:flex;gap:12px;align-items:center" onClick=${() => NAV.push({v: "joint"})}><span class="ic" style="background:var(--surface2);color:var(--accent)"><${Ic} n="users" s=${20} /></span><span class="grow"><div class="t1">Partage au prorata</div><div class="t2" style="white-space:normal">${pm ? `Ce mois-ci : toi ${fmt(pm.mine)} · ${nm} ${fmt(pm.hers)} (${Math.round(pm.r * 100)} / ${100 - Math.round(pm.r * 100)})` : "Partager les charges cochées au prorata de vos salaires"}</div></span><span class="muted">›</span></button>`;
}
/* v135 (maquette B « mois par mois ») : la suite des listes s'ouvre sur place, dans le même ordre que le début (avant : une autre page, dans l'ordre inverse).
   Prévu du compte à partir d'aujourd'hui, jusqu'à une date, la plus proche d'abord ; mêmes règles que « À venir » de accBuckets */
function accAhead(a, until) {
  const id = a.id, t = today(), isVal = x => ["pointee", "verrouillee"].includes(sideSt(x, id)), eD = x => grpD(x, id);
  const all = (idx()[id] || []).map(([x]) => x).filter(x => sideSt(x, id) !== "annulee");
  const pl = S().hidePlanned ? [] : occurrences(until).filter(o => o.date <= until && sides(o).some(([x]) => x === id));
  const l = [...pl, ...all.filter(x => x.date <= until && !isVal(x))].filter(x => eD(x) >= t);
  return grpFold(sortTx([...l, ...grpPull(l, all, id, isVal)], "dd", id).reverse(), id, false);
}
const ACC_N = 8, dayOf = (x, id) => x.grp ? x.date : grpD(x, id);
const moisNom = k => { const [y, m] = k.split("-").map(Number), [ty, tm] = today().split("-").map(Number); return MOIS[m - 1] + (Math.abs((y - ty) * 12 + m - tm) > 11 ? " " + y : ""); };
/* ce qui est montré d'une liste (le début, puis les mois ouverts) et le mois suivant à ouvrir ; dir 1 : vers l'avenir, -1 : vers le passé */
function monthCut(l, n0, to, dir, id) {
  const k = x => ym(dayOf(x, id)), n = to ? Math.max(n0, l.filter(x => dir > 0 ? k(x) <= to : k(x) >= to).length) : n0;
  const groups = []; l.slice(0, n).forEach(x => { const g = groups[groups.length - 1]; g && g.k === k(x) ? g.l.push(x) : groups.push({k: k(x), l: [x]}); });
  const nk = l[n] ? k(l[n]) : null, last = groups[groups.length - 1];
  groups.forEach(g => { g.full = g.k !== nk; });
  const nom = nk && moisNom(nk);
  return {groups, next: nk && {k: nk, n: l.filter(x => k(x) === nk).length - (last && last.k === nk ? last.l.length : 0),
    txt: last && last.k === nk ? "Voir la suite " + (/^[ao]/.test(nom) ? "d'" : "de ") + nom : "Voir " + nom}};
}
function AccSections({a, B}) {
  const id = a.id, {end, from, run, runV} = B, {pend} = B.show;
  const [allP, setAllP] = useState(false), [upTo, setUpTo] = useState(null), [back, setBack] = useState(null);
  const rows = (l, rv) => l.map(x => html`<${ListLine} key=${x.id} t=${x} a=${id} dateCol="m" run=${rv ? rv[(x.last || x).id] ?? null : null} />`);
  const btns = (txt, n, go, fold) => (txt || fold) && html`<div class="amo">${txt && html`<button type="button" class="amo-n" onClick=${go}><span>${txt}${n ? " · " + n : ""}</span><span class="amo-v" aria-hidden="true"></span></button>`}
    ${fold && html`<button type="button" class="amo-r" onClick=${e => { const s = e.currentTarget.closest("section"); fold(); setTimeout(() => s.scrollIntoView({block: "start"}), 30); }}>Réduire<span class="amo-v up" aria-hidden="true"></span></button>`}</div>`;
  /* À venir : on regarde au moins 3 mois plus loin que ce qui est ouvert (puis 12, puis 36) pour trouver le mois suivant qui a du prévu */
  let up = null, hz = end; const base = upTo && eom(upTo) > end ? upTo : ym(end);
  for (const m of [3, 12, 36]) { hz = eom(ymAdd(base, m)); const l = accAhead(a, hz);
    up = monthCut(l, Math.min(ACC_N, l.filter(x => dayOf(x, id) <= end).length), upTo, 1, id); if (up.next) break; }
  const runU = run ? runBal(id, hz) : null, upEnd = upTo && eom(upTo) > end ? eom(upTo) : end;
  /* Validées : le début comme avant (la période, ou les 5 dernières), puis les mois d'avant */
  const isVal = x => ["pointee", "verrouillee"].includes(sideSt(x, id)), wait = new Set(pend.concat(...up.groups.map(g => g.l)).flatMap(x => x.grp ? x.items.map(y => y.id) : [x.id]));
  const val = grpFold(sortTx((idx()[id] || []).map(([x]) => x).filter(x => isVal(x) && x.date <= today() && !wait.has(x.id)), "dd", id), id, true);
  const nP = val.filter(x => dayOf(x, id) >= from).length, dn = monthCut(val, nP < 3 ? Math.min(5, val.length) : Math.min(ACC_N, nP), back, -1, id);
  const lastD = dn.groups.length ? dn.groups[dn.groups.length - 1].l.slice(-1)[0].date : null;
  const mh = (k, b) => html`<div class="amh"><b>${moisNom(k)}</b>${b != null && html`<span>fin du mois : ${fmt(b)}</span>`}</div>`;
  return html`
    <section><div class="sec-h"><h2>À valider</h2>${B.pend.length > 0 && html`<span class="muted">${B.pend.length} ${B.pend.length > 1 ? "opérations" : "opération"}</span>`}</div>
      <div class="card">${pend.length ? rows(allP ? pend : pend.slice(0, ACC_N), runV) : html`<div class="aok"><${Ic} n="check" s=${20} w=${2.6} />Tout est validé jusqu'à aujourd'hui.</div>`}</div>
      ${pend.length > ACC_N && btns(allP ? "" : "Voir la suite", pend.length - ACC_N, () => setAllP(true), allP && (() => setAllP(false)))}</section>
    <section class="a-up"><div class="sec-h"><h2>À venir</h2><span class="muted">jusqu'au ${dayShort(upEnd)}</span></div>
      ${up.groups.length ? up.groups.map(g => html`<div key=${g.k}>${mh(g.k, runU && g.full ? runU[(g.l[g.l.length - 1].last || g.l[g.l.length - 1]).id] ?? null : null)}<div class="card">${rows(g.l, runU)}</div></div>`)
        : html`<div class="card"><div class="empty" style="padding:16px">Rien de prévu d'ici le ${dayShort(upEnd)}.</div></div>`}
      ${btns(up.next && up.next.txt, up.next && up.next.n, () => setUpTo(up.next.k), upTo && (() => setUpTo(null)))}</section>
    <section class="a-val"><div class="sec-h"><h2>Validées</h2><span class="muted">${back ? "depuis " + moisNom(back) : lastD && lastD >= from ? "depuis le " + dayShort1(from) : "les dernières"}</span></div>
      ${dn.groups.length ? dn.groups.map(g => html`<div key=${g.k}>${(back || dn.groups.length > 1) && mh(g.k, null)}<div class="card">${rows(g.l, run)}</div></div>`)
        : html`<div class="card"><div class="empty" style="padding:16px">Aucune opération validée pour l'instant.</div></div>`}
      ${btns(dn.next && dn.next.txt, dn.next && dn.next.n, () => setBack(dn.next.k), back && (() => setBack(null)))}</section>`;
}
function cardCycle(a, d) {
  const close = a.closeDay ? Number(a.closeDay) : 0, k = ym(d);
  const at = kk => { const [y, m] = kk.split("-").map(Number); return close ? `${kk}-${pad(Math.min(close, dim(y, m)))}` : eom(kk); };
  let end = at(k); if (end < d) end = at(ymAdd(k, 1));
  const start = addDays(at(ymAdd(ym(end), -1)), 1);
  return [start, end];
}
function SavingsDash({a}) {
  const t = today(), y = t.slice(0, 4);
  const est = occurrences(y + "-12-31").filter(o => o.kind === "int" && o.accId === a.id).reduce((s, o) => s + o.amount, 0);
  const rate = rateAt(a.rates?.length ? a.rates : [{from: "1900-01-01", rate: a.rate || 0}], t);
  return html`<section class="tiles"><div class="tile"><div class="k">Taux actuel</div><div class="v">${String(rate).replace(".", ",")} %</div></div><div class="tile"><div class="k">Intérêts estimés ${y}</div><div class="v pos">${fmt(est)}</div></div></section>`;
}
function LoanDash({a}) {
  const L = a.loan || {}, lp = loanPlan(a), cap = -balance(a.id), bor = L.borrowed || 0;
  const pct = bor ? Math.max(0, Math.min(100, (1 - cap / bor) * 100)) : null;
  const nx = occurrences(addDays(today(), 40)).find(o => o.loanId === a.id);
  return html`<section class="card pad">
      <div class="sec-h" style="margin:0 0 6px"><h2>Remboursement</h2>${pct != null && html`<span class="pill ok">${Math.round(pct)} % remboursé</span>`}</div>
      ${pct != null && html`<div class="progress" style="height:10px"><i style=${`width:${pct}%;background:var(--pos)`}></i></div>`}
      <div class="kv" style="margin-top:10px"><span>Mensualité</span><span>${fmt(rateAt(L.pays, today(), L.payment))}</span></div>
      <div class="kv"><span>Taux</span><span>${String(rateAt(L.rates, today(), L.rate)).replace(".", ",")} %</span></div>
      ${lp && isFinite(lp.n) && html`<div class="kv"><span>Échéances restantes</span><span>${lp.n}</span></div><div class="kv"><span>Dernière échéance</span><span>${monthLabel(ym(lp.end))}</span></div><div class="kv"><span>Intérêts restant à payer</span><span>${fmt(lp.futureInt)}</span></div>`}
      ${lp && lp.paidInt > 0 && html`<div class="kv"><span>Intérêts déjà payés</span><span>${fmt(lp.paidInt)}</span></div>`}
      ${!bor && html`<div class="help" style="margin-top:6px">Renseigne le montant emprunté dans la fiche du compte pour voir la progression.</div>`}
    </section>
    ${nx && html`<section class="card pad"><div class="sec-h" style="margin:0 0 6px"><h2>Prochaine échéance</h2><span class="muted" style="font-size:13px">${dayLabel(nx.date)}</span></div>
      ${(nx.splits || []).map(s => html`<div class="kv"><span>${s.to ? "Capital" : s.memo === "intérêts" ? "Intérêts" : "Assurance"}</span><span>${fmt(Math.abs(s.amount))}</span></div>`)}
      <div class="kv" style="border-top:1px solid var(--line);margin-top:6px;padding-top:8px"><span><b>Total sur ${accName(L.from)}</b></span><span>${fmt(-nx.amount)}</span></div></section>`}`;
}

/* v98 : page d'une carte à débit immédiat : le total du mois, le plafond sur 30 jours, la liste de ses achats (enregistrés sur le compte débité) */
function ImmCardView({a}) {
  const [n, setN] = useState(3);
  const t = today(), k = ym(t), L = A().acc[a.linked], all = immOps(a.id);
  const month = all.filter(x => x.date.startsWith(k)), tot = r2(-month.reduce((s, x) => s + (x.amount || 0), 0)), s30 = a.limit > 0 ? cardSpent30(a) : 0;
  const ks = [...new Set(all.map(x => ym(x.date)))].sort().reverse(), shown = ks.slice(0, n);
  return html`<${Top} title=${a.name} back right=${html`<button class="ibtn" aria-label="Modifier la carte" onClick=${() => SHEET.open({type: "acc", id: a.id})}><${Ic} n="edit" /></button>`} />
    <main class="scr accp">
      <section class=${"hero acc-hero ahero p-" + accFam(a)}>
        <div class="cap">Achats de ${MOIS_L[Number(k.slice(5, 7)) - 1]}</div>
        <div class="big">${fmt(tot)}</div>
        <div class="hint">Débit immédiat sur ${L ? L.name : "un compte supprimé"} · ${nWord(month.length, "achat")}</div>
        ${a.limit > 0 && html`<div class="acyc"><div class="acyc-r"><span>Plafond sur 30 jours</span><b>${fmt0(s30)} sur ${fmt0(a.limit)}</b></div>
          <div class="acyc-bar" aria-hidden="true"><i style=${"width:" + Math.min(100, Math.round(s30 / a.limit * 100)) + "%" + (s30 >= a.limit * 0.8 ? ";background:var(--neg)" : "")}></i></div></div>`}
      </section>
      ${shown.length ? shown.map(m => html`<section><div class="sec-h"><h2>${capF(monthLabel(m))}</h2><span class="muted">${fmt(r2(-all.filter(x => x.date.startsWith(m)).reduce((s, x) => s + (x.amount || 0), 0)))}</span></div>
        <div class="card">${all.filter(x => x.date.startsWith(m)).map(x => html`<${ListLine} key=${x.id} t=${x} a=${x.account} dateCol="m" />`)}</div></section>`)
        : html`<div class="card"><div class="empty"><b>Aucun achat pour l'instant</b>Dans le +, écris par exemple « ${a.name} 12 boulangerie » : l'achat va sur ${L ? L.name : "son compte"}.</div></div>`}
      ${ks.length > n && html`<button class="link amore" onClick=${() => setN(n + 6)}>Mois précédents <span aria-hidden="true">›</span></button>`}
    </main>`;
}
function AccountView({id}) {
  const a = A().acc[id];
  const [q, setQ] = useState(""), [flt, setFlt] = useState(() => { const v = ACC_FLT[id] || "tout"; delete ACC_FLT[id]; return v; }), [selMode, setSelMode] = useState(false), [sel, setSel] = useState(new Set());
  /* tri et filtres retenus : le tri pour tous les comptes, les filtres compte par compte */
  const [af, setAf] = useState(() => (S().accFlt || {})[id] || {}), [sort, setSort] = useState(() => S().accSort || "dd");
  /* la page s'ouvre toujours sur la vue d'ensemble, sauf si on arrive avec un filtre */
  const [search, setSearch0] = useState(() => flt !== "tout"); const setSearch = v => { setSearch0(v); if (!v) { setSelMode(false); setSel(new Set()); } };
  if (!a) return html`<${Top} title="Compte" back /><main class="scr"><div class="empty">Ce compte n'existe plus.</div></main>`;
  if (isImm(a)) return html`<${ImmCardView} a=${a} />`;
  const t = today(), hz = planHorizon(), B = accBuckets(a);
  const real = (idx()[id] || []).map(([x]) => x);
  const planned = S().hidePlanned ? [] : occurrences(hz).filter(o => sides(o).some(([x]) => x === id));
  const b = balance(id), cl = balance(id, {cleared: true});
  const eomBal = r2(balance(id, {upTo: eom(ym(t))}) + occurrences(eom(ym(t))).reduce((s, o) => s + amtFor(o, id), 0));
  // soldes courants
  const runMap = {...runBal(id)};
  const qq = norm(q);
  let list = [...planned, ...real].filter(x => passFilter(x, af, id)).filter(x => {
    if (flt === "nonpointe" && (x.virtual || !["saisie", "importee"].includes(sideSt(x, id)))) return false;
    if (flt === "prevu" && !x.virtual && sideSt(x, id) !== "prevue") return false;
    if (!qq) return true;
    return norm(x.name).includes(qq) || norm(x.comment).includes(qq) || norm(x.payee).includes(qq) || norm(x.project).includes(qq) || norm(txDesc(x, id)).includes(qq) || amtStr(amtFor(x, id)).includes(q.replace(".", ","));
  });
  list = sortTx(list, sort, id);
  const byDate = sort === "dd" || sort === "da";
  VISIBLE[id] = list.filter(x => !x.virtual).map(x => x.id);
  const groups = []; if (byDate) { for (const x of list) { const k = ym(grpD(x, id)); if (!groups.length || groups[groups.length - 1][0] !== k) groups.push([k, []]); groups[groups.length - 1][1].push(x); } } else if (list.length) groups.push(["", list]);
  const runMode = S().runMode || "all";
  if (runMode === "shown") { let r = 0; for (const x of sortTx(list.filter(x => !x.virtual && x.st !== "annulee"), "dd", id).reverse()) { r += amtFor(x, id); runMap[x.id] = r2(r); } }
  const runShow = runMode !== "none" && (runMode === "all" || byDate);
  const list0 = list; if (byDate) { list = grpFold(list, id, sort === "dd"); groups.forEach(gr => { gr[1] = grpFold(gr[1], id, sort === "dd"); }); }
  /* v93 : les échéances prévues se sélectionnent aussi (pour « Valider » et « Fusionner ») ; « Modifier » et « Plus… » ne touchent que les opérations saisies */
  const toggleSel = x => { if (x.virtual && x.kind === "bud") return; const n = new Set(sel); n.has(x.id) ? n.delete(x.id) : n.add(x.id); setSel(n); };
  const toggleMany = l => { const n = new Set(sel), all = l.every(x => n.has(x.id)); for (const x of l) all ? n.delete(x.id) : n.add(x.id); setSel(n); };
  const selected = () => [...sel].map(i => A().tx[i]).filter(Boolean);
  const selItems = () => list0.filter(x => sel.has(x.id));
  const selReal = () => [...sel].filter(i => A().tx[i]);
  const endSel = () => { setSel(new Set()); setSelMode(false); };
  const batch = async (fn, msg) => { const l = selected().filter(x => sideSt(x, id) !== "verrouillee"); await Store.bulk(l.map(x => fn(x)).filter(Boolean)); setSel(new Set()); setSelMode(false); toast(msg.replace("#", l.length)); };
  /* v102 : des opérations de jours différents se fusionnent aussi ; la feuille permet d'en cocher d'autres et de choisir le jour de la ligne */
  const fuse = () => { const l = selItems(); if (!l.length) return; endSel(); SHEET.open({type: "fuse", acc: id, date: l.map(x => x.date).sort().pop(), ids0: l.map(x => x.id)}); };
  return html`
    <${Top} title=${a.name} back right=${html`<span style="display:flex;gap:6px"><button class="ibtn" aria-pressed=${search} aria-label="Rechercher dans les opérations" style=${search ? "background:var(--accent);color:var(--onacc)" : ""} onClick=${() => { setSearch(!search); appTop(); }}><${Ic} n="search" /></button><button class="ibtn" aria-label="Actions du compte" onClick=${() => SHEET.open({type:"accActions", id})}><${Ic} n="more" /></button></span>`} />
    <main class="scr accp">
      <${AccHero} a=${a} nPend=${B.pend.length} />
      ${!search && isJoint(id) && html`<${JointCard} />`}
      ${!search && a.type === "pret" && html`<${LoanDash} a=${a} />`}
      ${!search && a.type === "epargne" && html`<${SavingsDash} a=${a} />`}
      ${!search ? html`<${AccSections} key=${id} a=${a} B=${B} />` : html`
      <div style="display:flex;flex-direction:column;gap:10px">
        <div style="display:flex;gap:6px;align-items:center"><div class="searchbox grow" style="min-height:40px"><${Ic} n="search" s=${17} /><input type="search" style="min-height:38px;font-size:15px" placeholder="Libellé, montant…" value=${q} onInput=${e => setQ(e.target.value)} aria-label="Rechercher" /></div><${PlanSpan} /></div>
        <div style="display:flex;gap:6px;align-items:center"><div class="grow" style="display:flex;gap:4px;min-width:0">${[["tout","Toutes"],["nonpointe","À valider"],["prevu","Prévues"]].map(([k, l]) => html`<button class=${"chip" + (flt === k ? " on" : "")} style="min-height:30px;padding:3px 10px;font-size:12.5px;white-space:nowrap" onClick=${() => setFlt(k)}>${l}</button>`)}</div>
          <button class="ibtn" style="width:34px;height:34px;position:relative" aria-label="Filtres et tri" onClick=${() => SHEET.open({type: "filter", f0: af, sort0: sort, onApply: (x, s2) => { setAf(x); setSort(s2); Store.put({...S(), k: "set", id: "set_main", accSort: s2, accFlt: {...(S().accFlt || {}), [id]: x}}); }})}><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 5h18l-7 8v6l-4 2v-8z"/></svg>${(fltCount(af) || sort !== "dd") && html`<i style="position:absolute;top:5px;right:5px;width:7px;height:7px;border-radius:50%;background:var(--accent)"></i>`}</button>
          <button class=${"ibtn" + (selMode ? " on" : "")} style=${"width:34px;height:34px;" + (selMode ? "background:var(--accent);color:var(--onacc)" : "")} aria-label=${selMode ? "Terminer la sélection" : "Sélectionner"} onClick=${() => { setSelMode(!selMode); setSel(new Set()); }}><${Ic} n="check" s=${17} /></button></div>
      </div>
      <div class="card">${groups.length ? groups.map(([k, l]) => html`<div>${k && html`<div class="mhead">${monthLabel(k)}</div>`}${l.map(x => html`<${ListLine} key=${x.id} t=${x} a=${id} run=${runShow ? runMap[(x.last || x).id] ?? null : null} sel=${sel.has(x.id)} onSel=${selMode ? toggleSel : null} selSet=${sel} onSelG=${selMode ? toggleMany : null} />`)}</div>`)
        : html`<div class="empty"><b>Aucune opération</b>${q ? "Rien ne correspond à ta recherche." : "Touche + pour saisir la première."}</div>`}</div>`}
    </main>
    ${selMode && sel.size > 0 && html`<div class="selbar"><div>
      <span style="font-weight:700;padding:0 6px">${sel.size}</span>
      <button class="btn" onClick=${() => { const vv = selItems().filter(x => x.virtual); if (vv.length) { endSel(); grpValidate([...vv, ...selected()], id); return; } const nv = selected().filter(x => !isValSt(sideSt(x, id))).map(x => x.id); batch(x => ["put", setBoth(x, "pointee")], "# opérations validées").then(() => askToday(nv)); }}>Valider</button>
      <button class="btn" onClick=${fuse}>Fusionner</button>
      <button class="btn" disabled=${!selReal().length} onClick=${() => SHEET.open({type:"bulk", ids:selReal(), acc:id, done: endSel})}>Modifier</button>
      <button class="btn" disabled=${!selReal().length} onClick=${() => SHEET.open({type:"batchMore", ids:selReal(), acc:id, done: endSel})}>Plus…</button>
    </div></div>`}`;
}
/* ============ Filtres, tris et actions groupées ============ */
const SORTS = {dd: "Date, récentes d'abord", da: "Date, anciennes d'abord", ad: "Montant, plus grosses dépenses", aa: "Montant, plus grosses rentrées", n: "Libellé A → Z"};
const fltCount = f => ["from", "to", "min", "max", "payee", "project", "hl"].filter(k => f[k]).length + (f.cats?.length ? 1 : 0) + (f.st?.length ? 1 : 0);
function passFilter(t, f, acc) {
  if (!f) return true;
  if (f.from && t.date < f.from) return false;
  if (f.to && t.date > f.to) return false;
  const v = acc ? amtFor(t, acc) : t.amount;
  if (f.min !== "" && f.min != null && !isNaN(calc(f.min)) && Math.abs(v) < calc(f.min)) return false;
  if (f.max !== "" && f.max != null && !isNaN(calc(f.max)) && Math.abs(v) > calc(f.max)) return false;
  if (f.st?.length && !f.st.includes(sideSt(t, acc || t.account))) return false;
  if (f.cats?.length && !(t.splits || []).some(s => s.cat && (f.cats.includes(s.cat) || f.cats.includes(catTop(s.cat))) || (f.cats.includes("none") && !s.cat && !s.to))) return false;
  if (f.payee && !norm(t.payee).includes(norm(f.payee))) return false;
  if (f.project && !norm(t.project).includes(norm(f.project))) return false;
  if (f.hl && t.hl !== f.hl) return false;
  return true;
}
/* Solde du compte après chaque opération (réelles + prévues), dans l'ordre d'affichage */
function runBal(id, until) {
  const hz = until && until > planHorizon() ? until : planHorizon();
  return memo("run" + id + "|" + hz + (S().hidePlanned ? "h" : ""), () => {
    const real = (idx()[id] || []).map(([x]) => x);
    const planned = S().hidePlanned ? [] : occurrences(hz).filter(o => sides(o).some(([x]) => x === id));
    const m = {}; let r = A().acc[id]?.initial || 0;
    for (const x of sortTx([...real, ...planned], "dd", id).reverse()) { if (x.st !== "annulee") r += amtFor(x, id); m[x.id] = r2(r); }
    return m;
  });
}
/* « Date, anciennes d'abord » = exactement l'ordre inverse de « récentes d'abord », y compris entre opérations du même jour :
   c'est l'ordre dans lequel le solde « puis … » est cumulé (runBal), sinon les sous-totaux d'un même jour paraissent faux (v63) */
/* v93 : dans un même jour, les parts d'une fusion se suivent (prévues non fusionnées, puis fusions, puis saisies non fusionnées, des plus récentes aux plus anciennes) :
   le solde « puis » de la ligne fusionnée et des lignes autour se suivent juste */
const sortTx = (list, k, acc) => { if (k === "da") return sortTx(list, "dd", acc).reverse();
  const gm = acc && k === "dd" ? grpOf(acc) : null, rk = (x, g) => g ? 1 : x.virtual ? 0 : 2;
  /* v102 : les parts d'une fusion sont rangées au jour choisi pour la fusion */
  const ed = x => { const g = gm && gm.get(x.id); return g ? g.date : x.date; };
  return list.slice().sort((p, q) => {
  const vp = acc ? amtFor(p, acc) : p.amount, vq = acc ? amtFor(q, acc) : q.amount;
  switch (k) { case "da": return p.date.localeCompare(q.date); case "ad": return vp - vq; case "aa": return vq - vp; case "n": return p.name.localeCompare(q.name, "fr"); default: {
    const c = ed(q).localeCompare(ed(p)); if (c) return c;
    if (gm && gm.size) { const gp = gm.get(p.id), gq = gm.get(q.id); if (gp !== gq) return rk(p, gp) - rk(q, gq) || (gp.id < gq.id ? -1 : 1); }
    return (q.virtual ? 1 : 0) - (p.virtual ? 1 : 0); } }
}); };
function FilterSheet({f0, sort0, onApply, close}) {
  const [f, setF] = useState(() => ({from: "", to: "", min: "", max: "", payee: "", project: "", hl: "", cats: [], st: [], ...(f0 || {})}));
  const [sort, setSort] = useState(sort0 || "dd");
  const set = (k, v) => setF(o => ({...o, [k]: v}));
  const tog = (k, v) => set(k, f[k].includes(v) ? f[k].filter(x => x !== v) : [...f[k], v]);
  return html`<${Sheet} title="Trier et filtrer" close=${close} right=${html`<button class="link" onClick=${() => { onApply(f, sort); close(); }}>Appliquer</button>`}>
    <${Field} label="Trier par" id="fl-s"><select id="fl-s" value=${sort} onChange=${e => setSort(e.target.value)}>${Object.entries(SORTS).map(([k, l]) => html`<option value=${k}>${l}</option>`)}</select></${Field}>
    <div class="grid2"><${Field} label="Du" id="fl-f"><input id="fl-f" type="date" value=${f.from} onInput=${e => set("from", e.target.value)} /></${Field}><${Field} label="Au" id="fl-t"><input id="fl-t" type="date" value=${f.to} onInput=${e => set("to", e.target.value)} /></${Field}>
      <${Field} label="Montant mini" id="fl-mi"><input id="fl-mi" inputmode="decimal" value=${f.min} onInput=${e => set("min", e.target.value)} /></${Field}><${Field} label="Montant maxi" id="fl-ma"><input id="fl-ma" inputmode="decimal" value=${f.max} onInput=${e => set("max", e.target.value)} /></${Field}></div>
    <div class="field"><span class="lb">Statut</span><div class="chips">${["saisie", "importee", "pointee", "verrouillee", "annulee", "prevue"].map(k => html`<button type="button" class=${"chip" + (f.st.includes(k) ? " on" : "")} onClick=${() => tog("st", k)}>${STATUS[k]}</button>`)}</div></div>
    <div class="field"><span class="lb">Catégories</span><div class="chips"><button type="button" class=${"chip" + (f.cats.includes("none") ? " on" : "")} onClick=${() => tog("cats", "none")}>❔ sans catégorie</button>${topCats().map(c => html`<button type="button" class=${"chip" + (f.cats.includes(c.id) ? " on" : "")} onClick=${() => tog("cats", c.id)}><${CatGlyph} id=${c.id} box=${20} s=${13} /> ${c.name}</button>`)}</div></div>
    <div class="grid2"><${Field} label="Tiers contient" id="fl-p"><input id="fl-p" value=${f.payee} onInput=${e => set("payee", e.target.value)} /></${Field}><${Field} label="Projet contient" id="fl-j"><input id="fl-j" value=${f.project} onInput=${e => set("project", e.target.value)} /></${Field}></div>
    <div class="field"><span class="lb">Surlignage</span><div class="chips">${HL.map(c => html`<button type="button" aria-label=${c ? "Couleur " + c : "Toutes"} onClick=${() => set("hl", c)} style=${`width:32px;height:32px;border-radius:10px;border:3px solid ${f.hl === c ? "var(--ink)" : "var(--line)"};background:${c || "var(--surface)"}`}></button>`)}</div></div>
    <div class="btns"><button class="btn" onClick=${() => { onApply({}, "dd"); close(); }}>Tout effacer</button><button class="btn pri" onClick=${() => { onApply(f, sort); close(); }}>Appliquer</button></div>
  </${Sheet}>`;
}
const lastCatByName = () => memo("lcbn", () => { const byName = {}; for (const t of Object.values(A().tx).sort((a, b) => a.date.localeCompare(b.date))) { const sp = t.splits || []; if (sp.length === 1 && sp[0].cat && !sp[0].to) byName[norm(t.name)] = sp[0].cat; } return byName; });
function categorizeLikePrevious(txs) {
  const byName = lastCatByName();
  return txs.filter(t => (t.splits || []).length === 1 && !t.splits[0].cat && !t.splits[0].to && byName[norm(t.name)]).map(t => ["put", {...t, splits: [{...t.splits[0], cat: byName[norm(t.name)]}]}]);
}
function convertToTransfer(a, b) {
  if (!a || !b || a.account === b.account || isTransfer(a) || isTransfer(b) || Math.abs(a.amount + b.amount) > 0.004) return null;
  const out = a.amount < 0 ? a : b, inn = out === a ? b : a;
  return [["put", {...out, splits: [{to: inn.account, amount: out.amount}], st2: inn.st || "saisie", comment: out.comment || inn.comment || null}], ["del", inn]];
}
function BatchMore({ids, acc, done, close}) {
  const txs = ids.map(i => A().tx[i]).filter(Boolean);
  const run = async (ops, msg) => { close(); done && done(); if (!ops || !ops.length) { toast("Rien à modifier"); return; } await Store.bulk(ops); toast(msg.replace("#", ops.length)); };
  const conv = txs.length === 2 ? convertToTransfer(txs[0], txs[1]) : null;
  const It = ({ic, l, sub, f, dis}) => html`<button class="row" disabled=${dis} style=${dis ? "opacity:.45" : ""} onClick=${f}><span class="ic sm" style="background:var(--surface2)">${ic}</span><span class="grow"><div class="t1">${l}</div>${sub && html`<div class="t2" style="white-space:normal">${sub}</div>`}</span></button>`;
  return html`<${Sheet} title=${txs.length + " opérations"} close=${close} left=${html`<button class="link" onClick=${close}>Fermer</button>`}>
    <div class="card">
      <${It} ic="✏️" l="Modifier les champs communs" f=${() => { close(); setTimeout(() => SHEET.open({type: "bulk", ids, acc, done}), 30); }} />
      <${It} ic="🏷️" l="Catégoriser d'après les opérations précédentes" sub="Reprend la catégorie de la dernière opération de même libellé." f=${() => run(categorizeLikePrevious(txs), "# opérations catégorisées")} />
      ${!STANDALONE && html`<${It} ic="✨" l="Ranger avec Claude" sub="Propose une catégorie pour celles qui n'en ont pas, et des règles." f=${() => { close(); done && done(); setTimeout(() => SHEET.open({type: "claudeCat", ids}), 30); }} />`}
      <${It} ic="🪄" l="Appliquer les règles" f=${() => run(txs.filter(t => t.st !== "verrouillee").map(t => [t, applyRules(t)]).filter(([x, y]) => x !== y).map(([, y]) => ["put", y]), "# opérations modifiées")} />
      <${It} ic="⇄" l="Convertir en virement" sub=${txs.length !== 2 ? "Sélectionne exactement 2 opérations de même montant, une sortie et une entrée, sur deux comptes." : conv ? "Fusionne la sortie et l'entrée en un seul virement." : "Ces deux opérations ne se correspondent pas (montants opposés, comptes différents)."} dis=${!conv} f=${() => run(conv, "Virement créé")} />
      <${It} ic="🎯" l="Créer un budget depuis ces opérations" f=${() => { close(); done && done(); setTimeout(() => SHEET.open({type: "bdgFromTx", ids}), 30); }} />
      <${It} ic="🗑️" l="Supprimer" f=${() => { close(); confirmIt("Supprimer " + txs.length + " opérations ?", STANDALONE ? "Elles seront supprimées de Pécule." : "Elles disparaîtront de tous tes appareils.", "Supprimer", () => run(txs.map(t => ["del", t]), "# opérations supprimées")); }} />
    </div></${Sheet}>`;
}
/* Choix de la période des opérations prévues : 3, 6, 9 ou 12 mois */
function PlanSpan() {
  const v = S().planUntil || "m3", known = ["m1", "m3", "m6", "m9", "m12"].includes(v);
  return html`<select aria-label="Période des opérations prévues" value=${v} onChange=${e => Store.put({...S(), k: "set", id: "set_main", planUntil: e.target.value})} style="width:auto;flex:none;min-height:40px;height:40px;padding:0 26px 0 10px;font-size:14px;font-weight:700;border-radius:12px">
    ${!known && html`<option value=${v}>Période</option>`}<option value="m1">1 mois</option><option value="m3">3 mois</option><option value="m6">6 mois</option><option value="m9">9 mois</option><option value="m12">12 mois</option></select>`;
}
function AllTx({f0, q0}) {
  const [accs, setAccs] = useState([]), [q, setQ] = useState(q0 || ""), [f, setF] = useState(f0 || {}), [sort, setSort] = useState(() => S().txSort || "dd"), [selMode, setSelMode] = useState(false), [sel, setSel] = useState(new Set());
  const ids = accs.length ? accs : accList().map(a => a.id);
  const qq = norm(q);
  const seen = new Set();
  let list = [];
  for (const id of ids) for (const [t] of idx()[id] || []) if (!seen.has(t.id)) { seen.add(t.id); list.push(t); }
  if (!S().hidePlanned && (!f.st?.length || f.st.includes("prevue"))) for (const o of occurrences(planHorizon())) if (sides(o).some(([x]) => ids.includes(x))) list.push(o);
  list = sortTx(list.filter(t => passFilter(t, f) && (!qq || norm(t.name).includes(qq) || norm(t.payee).includes(qq) || norm(t.comment).includes(qq) || amtStr(t.amount).includes(q.replace(".", ",")))), sort);
  const total = r2(list.filter(t => !t.virtual && t.st !== "annulee").reduce((s, t) => s + (accs.length ? accs.reduce((a, id) => a + amtFor(t, id), 0) : t.amount), 0));
  const tog = t => { if (t.virtual) return; const n = new Set(sel); n.has(t.id) ? n.delete(t.id) : n.add(t.id); setSel(n); };
  const nf = fltCount(f);
  return html`<${Top} title=${html`<label style="position:relative;display:inline-flex;align-items:center;gap:8px;max-width:100%"><span style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${accs.length === 1 ? accName(accs[0]) : "Opérations"}</span><span class="muted" style="font-size:15px">▼</span><select aria-label="Compte affiché" value=${accs.length === 1 ? accs[0] : ""} onChange=${e => setAccs(e.target.value ? [e.target.value] : [])} style="position:absolute;inset:0;opacity:0;min-height:0;font-size:16px"><option value="">Tous les comptes</option>${accList().map(a => html`<option value=${a.id}>${a.emoji} ${a.name}</option>`)}</select></label>`} sub=${list.length + " opérations · total " + fmt(total, true)} back />
    <main class="scr">
      <${QuickEntry} acc=${accs.length === 1 ? accs[0] : mainAcc()} />
      <div style="display:flex;gap:6px;align-items:center"><div class="searchbox grow" style="min-height:40px"><${Ic} n="search" s=${17} /><input type="search" style="min-height:38px;font-size:15px" placeholder="Libellé, montant…" value=${q} onInput=${e => setQ(e.target.value)} aria-label="Rechercher" /></div>
        <${PlanSpan} />
        <button class="ibtn" style="width:40px;height:40px;position:relative;flex:none" aria-label="Filtres et tri" onClick=${() => SHEET.open({type: "filter", f0: f, sort0: sort, onApply: (x, s2) => { setF(x); setSort(s2); Store.put({...S(), k: "set", id: "set_main", txSort: s2}); }})}><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 5h18l-7 8v6l-4 2v-8z"/></svg>${(nf || sort !== "dd") && html`<i style="position:absolute;top:6px;right:6px;width:7px;height:7px;border-radius:50%;background:var(--accent)"></i>`}</button>
        <button class="ibtn" style=${"width:40px;height:40px;flex:none;" + (selMode ? "background:var(--accent);color:var(--onacc)" : "")} aria-label=${selMode ? "Terminer la sélection" : "Sélectionner"} onClick=${() => { setSelMode(!selMode); setSel(new Set()); }}><${Ic} n="check" s=${17} /></button></div>
      ${list.length ? (() => {
        const order = accList(true).map(x => x.id), G = [];
        for (const t of list.slice(0, 400)) { const k = ym(t.date); let g = G.find(x => x.k === k); if (!g) G.push(g = {k, accs: []}); const aid = accs.length === 1 ? accs[0] : t.account; let h = g.accs.find(x => x.id === aid); if (!h) g.accs.push(h = {id: aid, list: []}); h.list.push(t); }
        const sumOf = h => r2(h.list.filter(t => t.st !== "annulee").reduce((s2, t) => s2 + amtFor(t, h.id), 0));
        return G.map(g => { g.accs.sort((x, y) => order.indexOf(x.id) - order.indexOf(y.id)); const tot = r2(g.accs.reduce((s2, h) => s2 + sumOf(h), 0));
          return html`<section><div class="sec-h"><h2>${monthLabel(g.k)} <span style="font-weight:600;letter-spacing:0;text-transform:none">· ${(n => n + (n > 1 ? " opérations" : " opération"))(g.accs.reduce((s2, h) => s2 + h.list.length, 0))}</span></h2><span class=${"amt" + (tot > 0 ? " pos" : "")} style="font-size:14px">${fmt(tot, true)}</span></div>
            <div style="display:flex;flex-direction:column;gap:10px">${g.accs.map(h => { const sm = sumOf(h); return html`<div class="card">
              ${accs.length !== 1 && html`<div class="mhead" style="display:flex;align-items:center;gap:8px;text-transform:none;letter-spacing:0;font-size:13.5px;color:var(--ink)"><${AccIcon} a=${A().acc[h.id] || {}} sm /><span class="grow">${accName(h.id)}</span><span class=${"amt" + (sm > 0 ? " pos" : "")} style="font-size:13.5px">${fmt(sm, true)}</span></div>`}
              ${(rm => h.list.map(t => html`<${TxRow} t=${t} a=${h.id} run=${rm ? rm[t.id] ?? null : null} sel=${sel.has(t.id)} onSel=${selMode ? tog : null} />`))((S().runMode || "all") !== "none" ? runBal(h.id) : null)}</div>`; })}</div></section>`; });
      })() : html`<div class="card"><div class="empty">Aucune opération ne correspond.</div></div>`}
      ${list.length > 400 && html`<p class="help">Les 400 premières sont affichées : affine la recherche ou les filtres.</p>`}
    </main>
    ${selMode && sel.size > 0 && html`<div class="selbar"><div><span style="font-weight:700;padding:0 6px">${sel.size}</span>
      <button class="btn" onClick=${() => { const l = [...sel].map(i => A().tx[i]).filter(t => t && sideSt(t, t.account) !== "verrouillee"), nv = l.filter(t => !isValSt(sideSt(t, t.account))).map(t => t.id); Store.bulk(l.map(t => ["put", setBoth(t, "pointee")])).then(() => { setSel(new Set()); toast("Opérations pointées"); askToday(nv); }); }}>Pointer</button>
      <button class="btn" onClick=${() => SHEET.open({type: "bulk", ids: [...sel], acc: null, done: () => { setSel(new Set()); setSelMode(false); }})}>Modifier</button>
      <button class="btn" onClick=${() => SHEET.open({type: "batchMore", ids: [...sel], acc: null, done: () => { setSel(new Set()); setSelMode(false); }})}>Plus…</button>
    </div></div>`}`;
}

function AccActions({id, close}) {
  const a = A().acc[id];
  const go = f => { close(); setTimeout(f, 30); };
  return html`<${Sheet} title=${a.name} close=${close} left=${html`<button class="link" onClick=${close}>Fermer</button>`}>
    <div class="card">
      <button class="row" onClick=${() => go(() => SHEET.open({type:"acc", id}))}><span class="ic sm" style="background:var(--surface2)"><${Ic} n="edit" s=${16} /></span><span class="grow t1">Modifier le compte</span></button>
      ${a.type !== "pret" && html`<button class="row" onClick=${() => go(() => SHEET.open({type:"reconcile", id}))}><span class="ic sm" style="background:var(--surface2)"><${Ic} n="check" s=${16} /></span><span class="grow t1">Pointer un relevé</span></button>`}
      <button class="row" onClick=${() => go(() => SHEET.open({type:"import", acc:id}))}><span class="ic sm" style="background:var(--surface2)">⤓</span><span class="grow t1">Importer des opérations (CSV, OFX, QIF)</span></button>
      <button class="row" onClick=${() => go(() => SHEET.open({type: "export", ids: [id], only: VISIBLE[id]}))}><span class="ic sm" style="background:var(--surface2)">⤒</span><span class="grow"><div class="t1">Exporter les opérations affichées</div><div class="t2">${(VISIBLE[id] || []).length} opérations, selon la recherche et le filtre en cours</div></span></button>
      ${a.type !== "pret" && html`<button class="row" onClick=${() => go(() => NAV.push({v:"stmts", id}))}><span class="ic sm" style="background:var(--surface2)">🧾</span><span class="grow"><div class="t1">Relevés pointés</div><div class="t2">${(a.statements || []).length} relevés</div></span></button>`}
      <button class="row" onClick=${() => go(() => SHEET.open({type:"archive", id}))}><span class="ic sm" style="background:var(--surface2)">🗜️</span><span class="grow"><div class="t1">Regrouper les anciennes opérations</div><div class="t2">Une opération de synthèse par catégorie</div></span></button>
      ${a.website && html`<a class="row" href=${a.website} target="_blank" rel="noopener" style="text-decoration:none"><span class="ic sm" style="background:var(--surface2)">🌐</span><span class="grow"><div class="t1">Site de la banque</div><div class="t2">${a.website}</div></span></a>`}
    </div></${Sheet}>`;
}

function BulkSheet({ids, acc, done, close}) {
  const txs = ids.map(i => A().tx[i]).filter(t => t && sideSt(t, acc || t.account) !== "verrouillee");
  const [f, setF] = useState({st: "", cat: undefined, payee: "", pay: "", project: "", hl: undefined, date: ""});
  const set = (k, v) => setF(o => ({...o, [k]: v}));
  const apply = async () => {
    const ops = txs.map(t => { let x = clone(t);
      if (f.st) x = setSide(x, acc || x.account, f.st);
      if (f.cat !== undefined && x.splits?.length === 1 && !x.splits[0].to) x.splits[0].cat = f.cat;
      if (f.payee) x.payee = f.payee; if (f.pay) x.pay = f.pay; if (f.project) x.project = f.project; if (f.hl !== undefined) x.hl = f.hl || null; if (f.date) x.date = f.date;
      return ["put", x]; });
    const nv = f.st === "pointee" ? txs.filter(t => !isValSt(sideSt(t, acc || t.account))).map(t => t.id) : [];
    close(); done && done(); await Store.bulk(ops); toast(ops.length + " opérations modifiées"); askToday(nv);
  };
  return html`<${Sheet} title=${"Modifier " + txs.length + " opérations"} close=${close} right=${html`<button class="link" onClick=${apply}>Appliquer</button>`}>
    <div class="help">Seuls les champs remplis sont changés. Les opérations verrouillées ne sont pas modifiées.</div>
    <${Field} label="Statut"><${Seg} v=${f.st} set=${v => set("st", v)} opts=${[["", "Inchangé"], ["prevue", "Prévue"], ["saisie", "Créée"], ["pointee", "Validée"], ["annulee", "Annulée"]]} /></${Field}>
    <${Field} label="Catégorie" help="Pour les opérations non ventilées."><${CatField} v=${f.cat} set=${v => set("cat", v)} />${f.cat !== undefined && html`<button class="link" style="align-self:flex-start" onClick=${() => set("cat", undefined)}>Ne pas changer la catégorie</button>`}</${Field}>
    <${Field} label="Tiers" id="bk-p"><input id="bk-p" list="dl-payee2" value=${f.payee} onInput=${e => set("payee", e.target.value)} placeholder="Inchangé" /><datalist id="dl-payee2">${suggest("payee").map(x => html`<option value=${x} />`)}</datalist></${Field}>
    <div class="grid2"><${Field} label="Moyen de paiement" id="bk-m"><select id="bk-m" value=${f.pay} onChange=${e => set("pay", e.target.value)}><option value="">Inchangé</option>${Object.entries(PAY).map(([k, l]) => html`<option value=${k}>${l}</option>`)}</select></${Field}>
      <${Field} label="Date" id="bk-d"><input id="bk-d" type="date" value=${f.date} onInput=${e => set("date", e.target.value)} /></${Field}></div>
    <${Field} label="Projet" id="bk-j"><input id="bk-j" value=${f.project} onInput=${e => set("project", e.target.value)} placeholder="Inchangé" /></${Field}>
    <div class="field"><span class="lb">Surlignage</span><div class="chips">${HL.map(c => html`<button type="button" aria-label=${c ? "Couleur " + c : "Aucune couleur"} onClick=${() => set("hl", c)} style=${`width:32px;height:32px;border-radius:10px;border:3px solid ${f.hl === c ? "var(--ink)" : "var(--line)"};background:${c || "var(--surface)"}`}></button>`)}</div></div>
    <button class="btn pri" onClick=${apply}>Appliquer</button>
  </${Sheet}>`;
}
function ArchiveSheet({id, close}) {
  const [d, setD] = useState(ym(addMonths(today(), -12)) + "-01");
  const old = (idx()[id] || []).map(([t]) => t).filter(t => t.account === id && t.date < d && !isTransfer(t));
  const sums = {}; for (const t of old) if (t.st !== "annulee") for (const sp of t.splits || []) sums[sp.cat || "none"] = r2((sums[sp.cat || "none"] || 0) + sp.amount);
  const go = async () => {
    const day = addDays(d, -1);
    const ops = Object.entries(sums).filter(([, v]) => Math.abs(v) > 0.004).map(([c, v]) => ["put", {k: "tx", id: uid("tx"), account: id, date: day, name: "Regroupement avant le " + dayShort(d) + " " + d.slice(0, 4), amount: v, splits: [{cat: c === "none" ? null : c, amount: v, nobud: true}], st: "verrouillee", pay: "autre", comment: old.length + " opérations regroupées"}]);
    close(); await Store.bulk([...ops, ...old.map(t => ["del", t])]); toast(old.length + " opérations regroupées en " + ops.length);
  };
  return html`<${Sheet} title="Regrouper les anciennes" close=${close}>
    <div class="help">Les opérations de ${accName(id)} datées d'avant cette date sont remplacées par une opération par catégorie, avec le même total. Les virements restent tels quels. Fais une sauvegarde avant : on ne peut pas revenir en arrière.</div>
    <${Field} label="Avant le" id="ar-d"><input id="ar-d" type="date" value=${d} onInput=${e => setD(e.target.value)} /></${Field}>
    <div class="card" style="padding:12px 16px"><div class="kv"><span>Opérations concernées</span><span>${old.length}</span></div><div class="kv"><span>Opérations de synthèse</span><span>${Object.values(sums).filter(v => Math.abs(v) > 0.004).length}</span></div></div>
    <button class="btn danger" disabled=${!old.length} onClick=${() => confirmIt("Regrouper " + old.length + " opérations ?", "C'est définitif.", "Regrouper", go)}>Regrouper</button>
  </${Sheet}>`;
}
function StatementsView({id}) {
  const a = A().acc[id]; const st = (a?.statements || []).slice().reverse();
  return html`<${Top} title="Relevés" sub=${a?.name} back /><main class="scr">
    <div class="card">${st.length ? st.map(x => html`<button class="row" onClick=${() => NAV.push({v: "stmt", id, sid: x.id})}><span class="ic sm" style="background:var(--surface2)">🧾</span><span class="grow"><div class="t1">Relevé du ${dayLabel(x.date)}</div><div class="t2">${x.count} opérations · départ ${fmt(x.start)}</div></span><span class="amt">${fmt(x.end)}</span></button>`) : html`<div class="empty"><b>Aucun relevé</b>Pointe un relevé et verrouille-le : il apparaîtra ici.</div>`}</div></main>`;
}
function StatementView({id, sid}) {
  const a = A().acc[id], x = (a?.statements || []).find(s => s.id === sid);
  const list = (idx()[id] || []).map(([t]) => t).filter(t => (t.account === id ? t.stmt : t.stmt2) === sid).sort((p, q) => p.date.localeCompare(q.date));
  return html`<${Top} title=${x ? "Relevé du " + dayShort(x.date) : "Relevé"} sub=${x ? fmt(x.start) + " → " + fmt(x.end) : ""} back /><main class="scr"><div class="card">${list.map(t => html`<${TxRow} t=${t} a=${id} />`)}</div></main>`;
}

/* ============ Coller un texte de la banque ============ */
const MOIS_RE = {janv: 1, jan: 1, fevr: 2, fev: 2, mars: 3, mar: 3, avr: 4, mai: 5, juin: 6, juil: 7, aout: 8, sept: 9, sep: 9, oct: 10, nov: 11, dec: 12};
/* Lecture d'un texte collé ou écrit (« Monoprix 23,40 € hier », notification de banque…).
   Montant : 23,40 / 12,5 / 60.25 / 1 234,5 / 25 € ; sans virgule ni €, le dernier nombre (« Ciné 12 »).
   Libellé : tout le texte autour du montant (« Pain au chocolat »), sans la date ni les formules de la banque. */
const AMT_STRICT = /([+\-−]?\s?(?:\d{1,3}(?:[  .]\d{3})+|\d+)[,.]\d{1,2}(?!\d))\s?(€|eur\b)?|([+\-−]?\s?(?:\d{1,3}(?:[  ]\d{3})+|\d+))\s?(€|eur\b)/gi;
function bankBlank(b) {
  /* dates et numéros de carte remplacés par des espaces (même longueur : les positions restent justes) */
  const sp = m => " ".repeat(m.length);
  return b.replace(/\b\d{1,2}[\/.-]\d{1,2}[\/.-]\d{2,4}\b/g, sp).replace(/\b\d{1,2}\/\d{1,2}\b/g, sp)
    .replace(/(?:carte|cb)\s*(?:n°|no)?\s*[x*.…]*\s*\d{4}\b/gi, sp).replace(/(?:\*{2,}|x{2,}|…|\.{3})\s?\d{4}\b/gi, sp)
    .replace(/\b\d{1,2}h\d{0,2}\b/gi, sp);
}
function parseBankText(text) {
  const raw = String(text || "").replace(/ | /g, " ").trim();
  if (!raw) return [];
  const lines = raw.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const hasAmt = l => { AMT_STRICT.lastIndex = 0; return AMT_STRICT.test(bankBlank(l)); };
  const withAmt = lines.filter(hasAmt);
  const blocks = withAmt.length > 1 && withAmt.length === lines.length ? lines : [lines.join(" ")];
  const t = today();
  return blocks.map(b => {
    const nb = norm(b), bb = bankBlank(b);
    AMT_STRICT.lastIndex = 0; let m, best = null;
    while ((m = AMT_STRICT.exec(bb))) { const str = m[1] || m[3]; const v = parseNum(str); if (isNaN(v)) continue; const score = (m[2] || m[4] ? 2 : 0) + (/[,.]\d{1,2}$/.test(str.trim()) ? 1 : 0); if (!best || score > best.score) best = {v, score, str, idx: m.index, len: m[0].length}; }
    if (!best) { const re = /[+\-−]?\d+/g; let x; while ((x = re.exec(bb))) best = {v: parseNum(x[0]), score: 0, str: x[0], idx: x.index, len: x[0].length}; }
    if (!best || isNaN(best.v) || !best.v) return null;
    let amount = Math.abs(best.v);
    const explicitPlus = /^\s*\+/.test(best.str), explicitMinus = /^\s*[-−]/.test(best.str);
    const credit = explicitPlus || (!explicitMinus && /(credit|recu|virement (de|recu)|versement|remboursement|salaire|avoir|depot)/.test(nb) && !/(debit|paiement|achat|prelev|retrait)/.test(nb));
    if (!credit) amount = -amount;
    let date = null, dm = /(\d{1,2})[\/.-](\d{1,2})(?:[\/.-](\d{2,4}))?/.exec(b.slice(0, best.idx) + " ".repeat(best.len) + b.slice(best.idx + best.len));
    if (dm && Number(dm[2]) <= 12 && Number(dm[1]) <= 31) { let y = dm[3] ? Number(dm[3]) : Number(t.slice(0, 4)); if (y < 100) y += 2000; date = `${y}-${pad(Number(dm[2]))}-${pad(Number(dm[1]))}`; if (!dm[3] && date > addDays(t, 2)) date = `${y - 1}${date.slice(4)}`; }
    if (!date) { const mm = /(\d{1,2})(?:er)?\s+(janv|jan|fevr|fev|mars|mar|avr|mai|juin|juil|aout|sept|sep|oct|nov|dec)[a-z]*\.?(?:\s+(\d{4}))?/.exec(nb); if (mm) { const y = mm[3] ? Number(mm[3]) : Number(t.slice(0, 4)); date = `${y}-${pad(MOIS_RE[mm[2]])}-${pad(Number(mm[1]))}`; if (!mm[3] && date > addDays(t, 2)) date = `${y - 1}${date.slice(4)}`; } }
    if (!date) date = /avant-hier/.test(nb) ? addDays(t, -2) : /hier/.test(nb) ? addDays(t, -1) : t;
    let account = null; const cm = /(?:carte|cb)[^0-9\n]{0,15}?(\d{4})\b/i.exec(b) || /(?:\*{2,}|x{2,}|…|\.{3})\s?(\d{4})\b/i.exec(b);
    if (cm) account = accList().find(a => a.name.includes(cm[1]) || String(a.number || "").endsWith(cm[1]))?.id || null;
    /* Libellé : le commerçant d'une notification (« chez MONOPRIX »), sinon tout le texte autour du montant */
    let name = "";
    const nm = /\b(?:chez|aupres de|auprès de|a destination de|à destination de|beneficiaire|bénéficiaire|de la part de|de|à)\s+([A-Z0-9][A-Z0-9 &'.\-*]{2,40})(?![a-zà-ÿ])/.exec(b);
    if (nm) name = nm[1];
    if (!name) {
      let boiler = false; const bo = x => { boiler = true; return " "; };
      let rest = bankBlank(b.slice(0, best.idx) + " " + b.slice(best.idx + best.len))
        .replace(/\b(\d{1,2})(?:er)?\s+(janv|janvier|jan|févr|fevr|février|fevrier|fév|fev|mars|avr|avril|mai|juin|juil|juillet|août|aout|sept|septembre|oct|octobre|nov|novembre|déc|dec|décembre|decembre)\.?(?:\s+\d{4})?/gi, " ")
        .replace(/\b(avant-hier|hier|aujourd'hui|aujourd’hui)\b/gi, " ")
        .replace(/\b(paiement|achat|retrait)\s+(?:par\s+)?(?:carte|cb)\b/gi, bo)
        .replace(/\b(votre|ton)\s+(compte|carte)\s+(a été|est)\s+(débité|debite|débitée|debitee|crédité|credite)e?\b/gi, bo)
        .replace(/(?:\b(?:par|en)\s+)?\b(?:cb|carte bancaire)\b/gi, " ")
        .replace(/\b(montant|euros?|eur)\b|€|[*:•|]/gi, " ");
      rest = rest.replace(/\s+/g, " ").trim();
      /* petits mots laissés seuls à la fin (« le » d'une date, « de »…) ; au début seulement après une formule de banque
         (« Paiement CB de … ») : « Le Poinçonneur » ou « Chez Paul » restent entiers */
      const PUNCT = /^[\s,;:&+\-–—\/.]+|[\s,;:&+\-–—\/]+$/g;
      const HEAD = /^(?:(?:de|du|des|d'|à|a|au|aux|pour|par|chez|sur|en)\s+)+/i, TAIL = /(?:\s+(?:de|du|des|le|la|les|à|a|au|aux|pour|par|chez|sur|en|ce))+$/i;
      for (let i = 0; i < 3; i++) { rest = rest.replace(PUNCT, "").replace(TAIL, "").replace(/\s+[+\-−]?\d[\d ,.]*$/, "").trim(); if (boiler) rest = rest.replace(HEAD, "").trim(); }
      name = rest.slice(0, 60).trim();
    }
    name = name.replace(/\s+/g, " ").trim().replace(/\s+[+\-−]?\d[\d ,.]*(€|eur)?$/i, "").replace(/^[\s,;:&+\-–—\/.]+|[\s,;:&+\-–—\/]+$/g, "").trim();
    if (name === name.toUpperCase() && /[A-Z]/.test(name) && name.length > 3) name = name.charAt(0) + name.slice(1).toLowerCase();
    if (name) name = name.charAt(0).toUpperCase() + name.slice(1);
    return {date, amount: r2(amount), name: name || "Opération", account, src: b};
  }).filter(Boolean);
}
function PasteSheet({acc, text, close}) {
  const [txt, setTxt] = useState(text || ""), [rows, setRows] = useState(null);
  const def = acc || accList().find(inCash)?.id;
  const analyse = () => { const r = parseBankText(txt).map(x => { let t = {k: "tx", id: uid("tx"), account: x.account || def, date: x.date, name: x.name, amount: x.amount, splits: [{cat: null, amount: x.amount}], st: "saisie", pay: guessPay(x.src) === "autre" ? "cb" : guessPay(x.src)}; t = applyRules(t, {isNew: true}); if (!t.splits[0].cat) { const c = lastCatByName()[norm(t.name)]; if (c) t.splits[0].cat = c; } if (!t.splits[0].cat) { try { const g = parseOne(t.name + " " + Math.abs(t.amount), t.account); if (g.cat) t.splits[0].cat = g.cat; } catch {} } return {t, on: true}; }); setRows(r); };
  const upd = (i, k, v) => setRows(rows.map((r, j) => { if (j !== i) return r; const t = {...r.t}; if (k === "amount") { t.amount = v; t.splits = [{...t.splits[0], amount: v}]; } else if (k === "cat") t.splits = [{...t.splits[0], cat: v}]; else t[k] = v; return {...r, t}; }));
  const save = async () => { const ops = rows.filter(r => r.on).map(r => ["put", r.t]); close(); await Store.bulk(ops); toast(ops.length + (ops.length > 1 ? " opérations ajoutées" : " opération ajoutée")); };
  useEffect(() => { if (text) analyse(); }, []);
  return html`<${Sheet} title="Opérations de ta banque" close=${close} right=${rows && html`<button class="link" onClick=${save}>Ajouter</button>`}>
    ${!rows ? html`
      <div class="help">Copie une notification, un SMS ou des lignes de l'app de ta banque, puis colle-les ici. Une ligne par opération si tu en colles plusieurs.</div>
      <textarea style="min-height:150px" value=${txt} onInput=${e => setTxt(e.target.value)} placeholder="Ex. Paiement CB de 42,10 € chez MONOPRIX le 03/11"></textarea>
      <button class="btn pri" disabled=${!txt.trim()} onClick=${analyse}>Analyser</button>`
    : html`
      ${!rows.length && html`<div class="banner">Je n'ai pas trouvé de montant. Vérifie le texte, il faut au moins un montant comme 42,10 €.</div>`}
      ${rows.map((r, i) => html`<div class="card pad" style=${"display:flex;flex-direction:column;gap:10px" + (r.on ? "" : ";opacity:.5")}>
        <div style="display:flex;gap:8px;align-items:center"><button type="button" class=${"check" + (r.on ? " on" : "")} aria-label="Garder cette opération" onClick=${() => setRows(rows.map((x, j) => j === i ? {...x, on: !x.on} : x))}>${r.on && html`<${Ic} n="check" s=${14} w=${3} />`}</button>
          <input aria-label="Libellé" value=${r.t.name} onInput=${e => upd(i, "name", e.target.value)} style="font-weight:700" />
          <input aria-label="Montant" inputmode="decimal" value=${String(r.t.amount).replace(".", ",")} onChange=${e => { const v = calc(e.target.value); if (!isNaN(v)) upd(i, "amount", v); }} style=${"width:110px;text-align:right;font-weight:700;color:" + (r.t.amount > 0 ? "var(--pos)" : "var(--ink)")} /></div>
        <div class="grid2"><input type="date" aria-label="Date" value=${r.t.date} onInput=${e => upd(i, "date", e.target.value)} /><${AccSelect} v=${r.t.account} set=${v => upd(i, "account", v)} /></div>
        <${CatField} v=${r.t.splits[0].cat} set=${v => upd(i, "cat", v)} income=${r.t.amount > 0} />
      </div>`)}
      <div class="btns"><button class="btn" onClick=${() => setRows(null)}>Modifier le texte</button><button class="btn pri" disabled=${!rows.some(r => r.on)} onClick=${save}>Ajouter ${rows.filter(r => r.on).length}</button></div>`}
  </${Sheet}>`;
}

/* ============ Catégorisation par Claude ============ */
let SAMPLE = null;
const getSample = async () => { if (SAMPLE !== null) return SAMPLE; try { SAMPLE = window.claude?.use ? await window.claude.use("sample") : null; } catch { SAMPLE = null; } return SAMPLE; };
function ClaudeCatSheet({ids, close}) {
  const txs = (ids ? ids.map(i => A().tx[i]) : Object.values(A().tx)).filter(t => t && t.st !== "annulee" && (t.splits || []).length === 1 && !t.splits[0].cat && !t.splits[0].to).slice(0, 80);
  const [st, setSt] = useState("idle"), [props, setProps] = useState([]), [rules, setRules] = useState([]), [msg, setMsg] = useState("");
  const run = async () => {
    setSt("load");
    const sample = await getSample();
    if (!sample) { setSt("err"); setMsg("Claude n'est pas disponible dans cette vue. Ouvre Pécule depuis l'app Claude, connecté à ton compte."); return; }
    const catList = cats().map(c => `${c.id} = ${c.parent ? catName(c.parent) + " > " : ""}${c.name}${(c.type || cat(c.parent)?.type) === "rev" ? " (revenu)" : ""}`).join("\n");
    const txList = txs.map(t => `${t.id} | ${t.name}${t.payee ? " | tiers " + t.payee : ""} | ${t.amount} € | ${accName(t.account)}${t.comment ? " | " + t.comment : ""}`).join("\n");
    const prompt = `Tu ranges des opérations bancaires françaises dans des catégories. Catégories disponibles (identifiant = nom) :\n${catList}\n\nOpérations à ranger (identifiant | libellé | montant | compte) :\n${txList}\n\nRéponds uniquement en JSON : {"items":[{"id":"<id opération>","cat":"<id catégorie ou null si vraiment impossible>","why":"<5 mots max>"}],"rules":[{"contains":"<mot du libellé, en minuscules, assez distinctif>","cat":"<id catégorie>"}]}. Une dépense (montant négatif) va dans une catégorie de dépense, un montant positif plutôt dans une catégorie de revenu. Propose une règle seulement pour un libellé qui reviendra sûrement (enseigne, abonnement, employeur).`;
    try {
      const r = await sample.json(prompt, {modelTier: "quick"});
      const valid = new Set(cats().map(c => c.id));
      const items = (r?.items || []).filter(x => A().tx[x.id] && (x.cat === null || valid.has(x.cat))).map(x => ({...x, on: !!x.cat}));
      const rl = (r?.rules || []).filter(x => x.contains && valid.has(x.cat) && !rulesList().some(y => (y.conds || []).some(c => norm(c.v) === norm(x.contains)))).map(x => ({...x, on: true}));
      setProps(items); setRules(rl); setSt("done");
    } catch (e) { setSt("err"); setMsg(e?.code === "rate_limited" ? "Trop de demandes d'un coup. Réessaie dans une minute." : e?.code === "not_granted" ? "Tu n'as pas autorisé Pécule à faire appel à Claude." : "Claude n'a pas pu répondre. Réessaie."); }
  };
  const apply = async () => {
    const ops = props.filter(p => p.on && p.cat).map(p => { const t = A().tx[p.id]; return ["put", {...t, splits: [{...t.splits[0], cat: p.cat}]}]; });
    let n = rulesList().length;
    for (const r of rules.filter(r => r.on)) ops.push(["put", {k: "rule", id: uid("rule"), name: "« " + r.contains + " » → " + catName(r.cat), match: "all", conds: [{f: "name", op: "contains", v: r.contains}], set: {cat: r.cat}, order: n++}]);
    close(); await Store.bulk(ops); toast(props.filter(p => p.on && p.cat).length + " opérations rangées" + (rules.some(r => r.on) ? ", " + rules.filter(r => r.on).length + " règles créées" : ""));
  };
  return html`<${Sheet} title="Ranger avec Claude" close=${close} right=${st === "done" && html`<button class="link" onClick=${apply}>Appliquer</button>`}>
    ${st === "idle" && html`<div class="help">${txs.length} opération${txs.length > 1 ? "s" : ""} sans catégorie. Claude propose une catégorie pour chacune, d'après le libellé et le montant, et suggère des règles pour la suite. Tu valides avant que rien ne change.</div>
      <div class="help">Seuls les libellés, montants et noms de comptes sont envoyés, avec la liste de tes catégories.</div>
      <button class="btn pri" disabled=${!txs.length} onClick=${run}>✨ Proposer les catégories</button>`}
    ${st === "load" && html`<div class="empty"><b>Claude réfléchit…</b>${txs.length} opérations à ranger.</div>`}
    ${st === "err" && html`<div class="banner">${msg}</div><button class="btn" onClick=${run}>Réessayer</button>`}
    ${st === "done" && html`
      <div class="card">${props.map((p, i) => { const t = A().tx[p.id]; return html`<div class="row" style="flex-direction:column;align-items:stretch;gap:8px">
        <span style="display:flex;align-items:center;gap:10px"><button type="button" class=${"check" + (p.on ? " on" : "")} aria-label="Garder" onClick=${() => setProps(props.map((x, j) => j === i ? {...x, on: !x.on} : x))}>${p.on && html`<${Ic} n="check" s=${14} w=${3} />`}</button>
          <span class="grow"><div class="t1">${t.name}</div><div class="t2">${fmt(t.amount, true)} · ${p.why || ""}</div></span></span>
        <${CatField} v=${p.cat} set=${v => setProps(props.map((x, j) => j === i ? {...x, cat: v, on: !!v} : x))} income=${t.amount > 0} /></div>`; })}</div>
      ${rules.length > 0 && html`<div class="field"><span class="lb">Règles proposées</span><div class="card">${rules.map((r, i) => html`<button class="row" onClick=${() => setRules(rules.map((x, j) => j === i ? {...x, on: !x.on} : x))}><span class=${"check" + (r.on ? " on" : "")}>${r.on && html`<${Ic} n="check" s=${14} w=${3} />`}</span><span class="grow"><div class="t1">Libellé contient « ${r.contains} »</div><div class="t2">→ ${catName(r.cat)}</div></span></button>`)}</div></div>`}
      <button class="btn pri" onClick=${apply}>Appliquer</button>`}
  </${Sheet}>`;
}

/* ============ Import d'un échéancier (CSV iCompta ou autre) ============ */
function parseFreq(s, unit) {
  const n0 = norm(s) + " " + norm(unit || ""), num = Number((/(\d+)/.exec(n0) || [])[1]) || 1;
  if (/trimest/.test(n0)) return {n: 3, u: "m"};
  if (/semest/.test(n0)) return {n: 6, u: "m"};
  if (/bimest/.test(n0)) return {n: 2, u: "m"};
  if (/(jour|day|\bj\b|\bd\b|quotid)/.test(n0)) return {n: num, u: "d"};
  if (/(semaine|week|hebdo|\bw\b|\bs\b)/.test(n0)) return {n: num, u: "w"};
  if (/(an\b|ans\b|annee|annuel|year|\by\b)/.test(n0)) return {n: num, u: "y"};
  if (/(mois|month|mensuel|\bm\b)/.test(n0)) return {n: num, u: "m"};
  return null;
}
function SchedImport({close}) {
  const [csv, setCsv] = useState(null), [map, setMap] = useState({}), [rows, setRows] = useState(null), [defAcc, setDefAcc] = useState(accList().find(inCash)?.id), [mkCats, setMkCats] = useState(true), [err, setErr] = useState("");
  const onFile = async e => { const file = e.target.files[0]; if (!file) return; const buf = await file.arrayBuffer(); let txt = new TextDecoder("utf-8").decode(buf); if (txt.includes(String.fromCharCode(0xFFFD))) txt = new TextDecoder("windows-1252").decode(buf);
    const r = parseCSV(txt); if (r.length < 2) return setErr("Fichier vide ou illisible."); const h = r[0].map(norm); const fi = re => h.findIndex(x => re.test(x));
    setMap({date: fi(/prochaine|date/), name: fi(/libell|nom|descri|intitul|name/), amount: fi(/montant|amount|somme/), debit: fi(/debit/), credit: fi(/credit/), account: fi(/compte|account/), cat: fi(/categ/), freq: fi(/frequen|periodi|repet|recurr/), unit: fi(/unite|unit/), end: fi(/fin|end/), left: fi(/occurr|restant|nombre/), payee: fi(/tiers|payee|benef/), memo: fi(/comment|memo|note/)}); setCsv(r); };
  const build = () => {
    const out = [];
    for (const r of csv.slice(1)) {
      const g = k => map[k] >= 0 ? (r[map[k]] || "").trim() : "";
      const date = parseDateAny(g("date")); let amount = parseNum(g("amount"));
      if (isNaN(amount)) { const d = parseNum(g("debit")), c = parseNum(g("credit")); amount = r2((isNaN(c) ? 0 : Math.abs(c)) - (isNaN(d) ? 0 : Math.abs(d))); }
      if (!g("name") && !amount) continue;
      const an = norm(g("account")); const acc = an ? (accList(true).find(a => norm(a.name) === an) || accList(true).find(a => an.includes(norm(a.name)) || norm(a.name).includes(an)))?.id : null;
      const cpath = g("cat"); const leaf = cpath.split(/[:>\/]| - /).map(x => x.trim()).filter(Boolean); const cname = leaf[leaf.length - 1] || "";
      const catId = cname ? findCat(cname) : null;
      const freq = parseFreq(g("freq"), g("unit"));
      let next = date || today(); if (freq) { let gg = 0; while (next < today() && gg++ < 400) next = step(next, freq, Number(next.slice(8))); }
      out.push({on: !isNaN(amount) && !!amount, name: g("name") || "Échéance", amount: isNaN(amount) ? 0 : amount, account: acc, accRaw: g("account"), cat: catId, catRaw: cname, catParent: leaf.length > 1 ? leaf[0] : "", freq: freq || {n: 1, u: "m"}, freqOk: !!freq, freqRaw: (g("freq") + " " + g("unit")).trim(), next, end: parseDateAny(g("end")) || null, left: Number(g("left")) || null, payee: g("payee") || null, comment: g("memo") || null});
    }
    if (!out.length) return setErr("Aucune ligne reconnue. Vérifie les colonnes."); setRows(out); setCsv(null);
  };
  const go = async () => {
    const ops = [], made = {};
    for (const r of rows.filter(r => r.on)) {
      let c = r.cat;
      if (!c && r.catRaw && mkCats) { const key = norm(r.catRaw); if (!made[key]) { const par = r.catParent ? findCat(r.catParent) : null; const id = "cat_" + slug(r.catRaw) + "_" + Math.random().toString(36).slice(2, 5); made[key] = id; ops.push(["put", {k: "cat", id, name: r.catRaw.toLowerCase(), parent: par, type: r.amount > 0 ? "rev" : "dep", emoji: par ? undefined : "🏷️", color: par ? undefined : COLORS[Object.keys(made).length % COLORS.length], order: 50}]); } c = made[key]; }
      ops.push(["put", {k: "sch", id: uid("sch"), account: r.account || defAcc, name: r.name, amount: r.amount, splits: [{cat: c || null, amount: r.amount}], pay: guessPay(r.name) === "autre" ? "prelevement" : guessPay(r.name), payee: r.payee, comment: r.comment, freq: r.freq, next: r.next, anchor: Number(r.next.slice(8)), end: r.end, left: r.left, auto: false}]);
    }
    close(); await Store.bulk(ops); toast(rows.filter(r => r.on).length + " échéances importées");
  };
  const cols = csv ? csv[0] : [];
  const ColSel = ({k, label}) => html`<${Field} label=${label} id=${"si-" + k}><select id=${"si-" + k} value=${map[k] ?? -1} onChange=${e => setMap({...map, [k]: Number(e.target.value)})}><option value="-1">Aucune</option>${cols.map((c, i) => html`<option value=${i}>${c || "Colonne " + (i + 1)}</option>`)}</select></${Field}>`;
  const upd = (i, o) => setRows(rows.map((r, j) => j === i ? {...r, ...o} : r));
  return html`<${Sheet} title="Importer un échéancier" close=${close} right=${rows && html`<button class="link" onClick=${go}>Importer</button>`}>
    ${!csv && !rows && html`<div class="help">Dans iCompta, exporte l'échéancier en CSV (une ligne par opération récurrente), puis choisis le fichier ici. Les colonnes sont reconnues automatiquement ; tu pourras les corriger.</div>
      <${Field} label="Fichier CSV" id="si-f"><input id="si-f" type="file" accept=".csv,.txt,text/csv" onChange=${onFile} /></${Field}>`}
    ${csv && html`<div class="grid2"><${ColSel} k="name" label="Libellé" /><${ColSel} k="amount" label="Montant" /><${ColSel} k="debit" label="Débit" /><${ColSel} k="credit" label="Crédit" /><${ColSel} k="date" label="Prochaine date" /><${ColSel} k="account" label="Compte" /><${ColSel} k="cat" label="Catégorie" /><${ColSel} k="freq" label="Fréquence" /><${ColSel} k="unit" label="Unité de fréquence" /><${ColSel} k="end" label="Date de fin" /><${ColSel} k="left" label="Occurrences restantes" /><${ColSel} k="payee" label="Tiers" /></div>
      <div class="help">Exemple : ${csv[1]?.join(" · ")}</div>
      <${Field} label="Compte par défaut (si non reconnu)" id="si-da"><${AccSelect} id="si-da" v=${defAcc} set=${setDefAcc} /></${Field}>
      <button class="btn pri" onClick=${build}>Continuer</button>`}
    ${rows && html`
      <${Toggle} on=${mkCats} set=${setMkCats} label="Créer les catégories qui n'existent pas" />
      <div class="help">Vérifie chaque ligne. Les dates passées ont été avancées à la prochaine occurrence. ${rows.some(r => !r.freqOk) ? "⚠️ Certaines fréquences n'ont pas été comprises : mensuel par défaut, à vérifier." : ""}</div>
      ${rows.map((r, i) => html`<div class="card pad" style=${"display:flex;flex-direction:column;gap:8px" + (r.on ? "" : ";opacity:.5")}>
        <div style="display:flex;gap:8px;align-items:center"><button type="button" class=${"check" + (r.on ? " on" : "")} aria-label="Importer cette ligne" onClick=${() => upd(i, {on: !r.on})}>${r.on && html`<${Ic} n="check" s=${14} w=${3} />`}</button><span class="grow t1">${r.name}</span><span class=${"amt " + (r.amount > 0 ? "pos" : "")}>${fmt(r.amount, true)}</span></div>
        <div class="t2" style="white-space:normal">${freqLabel(r.freq)}${!r.freqOk ? " (« " + (r.freqRaw || "vide") + " » non compris)" : ""} · prochaine le ${dayShort(r.next)}${r.end ? " · jusqu'au " + dayShort(r.end) : ""} · ${r.cat ? catName(r.cat) : r.catRaw ? "« " + r.catRaw + " » " + (mkCats ? "(sera créée)" : "(sans catégorie)") : "sans catégorie"}</div>
        <div class="grid2"><${AccSelect} v=${r.account || defAcc} set=${v => upd(i, {account: v})} /><select aria-label="Fréquence" value=${r.freq.n + r.freq.u} onChange=${e => { const v = e.target.value; upd(i, {freq: {n: Number(v.slice(0, -1)), u: v.slice(-1)}, freqOk: true}); }}>${[["1w", "chaque semaine"], ["2w", "toutes les 2 semaines"], ["1m", "chaque mois"], ["2m", "tous les 2 mois"], ["3m", "chaque trimestre"], ["6m", "chaque semestre"], ["1y", "chaque année"]].map(([v, l]) => html`<option value=${v}>${l}</option>`)}${!["1w", "2w", "1m", "2m", "3m", "6m", "1y"].includes(r.freq.n + r.freq.u) && html`<option value=${r.freq.n + r.freq.u}>${freqLabel(r.freq)}</option>`}</select></div>
      </div>`)}
      <button class="btn pri" onClick=${go}>Importer ${rows.filter(r => r.on).length} échéances</button>`}
    ${err && html`<div class="banner" role="alert">${err}</div>`}
  </${Sheet}>`;
}

/* ============ Feuille opération / échéance ============ */
const FIELDS = {payee: "Tiers", pay: "Moyen de paiement", shares: "Dépense partagée", comment: "Commentaire"};
const showF = k => (S().fields || {})[k] !== false;
const withOpt = (o, x) => { if (x?.bm) o.bm = Number(x.bm); if (x?.nobud) o.nobud = true; if (x?.refund) o.refund = true; else if (x?.feed) o.feed = true; if (x?.noRep) o.noRep = true; if (x?.noAvg) o.noAvg = true; if (x?.owner) o.owner = x.owner;
  if (x?.bdg && Object.values(A().bud).some(l => l.budget === x.bdg && lineMatcher(l)(o.cat || null))) o.bdg = x.bdg; return o; };
/* Libellés déjà connus (opérations + échéancier), proposés dès la 1re lettre : les plus fréquents d'abord */
function nameSuggest(v, max = 5) {
  const n = norm(v || "").trim(); if (!n) return [];
  const all = memo("nmsg", () => { const m = {};
    for (const t of [...Object.values(A().tx), ...Object.values(A().sch)]) { const k = norm(t.name || "").trim(); if (!k || t.kind) continue;
      const e = m[k] || (m[k] = {k, name: t.name, n: 0, date: "", t});
      e.n++; const d = t.date || t.next || ""; if (d >= e.date) { e.date = d; e.t = t; e.name = t.name; } }
    return Object.values(m).sort((a, b) => b.n - a.n || b.date.localeCompare(a.date)); });
  return all.filter(e => e.k.startsWith(n) || e.k.split(/[\s\-']+/).some(w => w.startsWith(n))).filter(e => e.k !== n).slice(0, max).map(e => e.t);
}
/* Libellés les plus fréquents, proposés avant de taper (nouvelle opération) */
const topNames = (max = 6) => memo("topn", () => { const m = {};
  for (const t of Object.values(A().tx)) { const k = norm(t.name || "").trim(); if (!k || t.kind || t.date < addDays(today(), -120)) continue; const e = m[k] || (m[k] = {n: 0, t}); e.n++; if (t.date >= e.t.date) e.t = t; }
  return Object.values(m).filter(e => e.n >= 2).sort((a, b) => b.n - a.n).map(e => e.t); }).slice(0, max);
const suggest = field => memo("sg" + field, () => { const c = {}; for (const t of Object.values(A().tx)) if (t[field]) c[t[field]] = (c[t[field]] || 0) + 1; return Object.entries(c).sort((a, b) => b[1] - a[1]).map(x => x[0]).slice(0, 60); });
const HL = ["", "#F2643D", "#F0A52E", "#3BA55C", "#2F6FED", "#7B61FF"];
function SplitOpts({o, set, income}) {
  return html`<div class="field" style="gap:8px">
    <${Field} label="Budget" id=${"bm" + Math.random().toString(36).slice(2, 6)}><select aria-label="Rattachement au budget" value=${o.nobud ? "x" : String(o.bm || 0)} onChange=${e => { const v = e.target.value; set(v === "x" ? {...o, nobud: true, bm: 0} : {...o, nobud: false, bm: Number(v)}); }}>
      <option value="0">Période de l'opération</option><option value="-1">Mois précédent</option><option value="1">Mois suivant</option><option value="x">Exclure des budgets</option></select></${Field}>
    ${people().length > 0 && html`<${Field} label="Qui a dépensé" id=${"ow" + Math.random().toString(36).slice(2, 6)}><select aria-label="Qui a dépensé" value=${o.owner || ""} onChange=${e => set({...o, owner: e.target.value || null})}><option value="">Titulaire du compte</option><option value="me">Moi</option>${people().map(p => html`<option value=${p.id}>${p.name}</option>`)}</select></${Field}>`}
    ${!income && html`<${Toggle} on=${!!o.refund} set=${v => set({...o, refund: v, feed: false})} label="Remboursement" sub="Vient en déduction de la dépense de la catégorie, au lieu de compter comme un revenu." />`}
    <${Toggle} on=${!!o.noRep} set=${v => set({...o, noRep: v})} label="Exclure des rapports" />
    <${Toggle} on=${!!o.noAvg} set=${v => set({...o, noAvg: v})} label="Exclure de la moyenne du solde" sub="Pour une dépense exceptionnelle qui fausserait la prévision par la moyenne." />
  </div>`;
}
/* v72 : moitiés 50/50 d'une ventilation. Montants calculés par Pécule (non modifiables ici).
   v74 : la catégorie de chaque moitié est choisie par l'utilisateur (pastille, vide d'office ; « Comme la dépense » en raccourci) ;
   la ligne du dessous ouvre la dépense d'origine par-dessus. */
function HalfBlock({parts, date, onCat}) {
  const D = A(), mine = parts.some(p => p.to), j = halfJoint(), mm = Number((date || today()).slice(5, 7)) - 1, [open, setOpen] = useState(null);
  /* v136 : une moitié de rentrée (ou un report) vient en moins : montants signés vus comme « à virer » */
  const due = p => mine ? -(p.amount || 0) : (p.amount || 0), tot = r2(parts.reduce((a, p) => a + due(p), 0));
  return html`<div class="fhalf" role="group" aria-label="50/50 calculé par Pécule">
    <div class="fhalf-h"><${Ic} n="lock" s=${16} /><span class="grow">50/50 · calculé par Pécule</span><b class="amt">${tot < 0 ? "−" : ""}${fmt(Math.abs(tot))}</b></div>
    <span class="fhalf-s">${mine ? "Ta moitié" : "La moitié de " + halfName()} ${parts.some(p => due(p) < 0) ? "des dépenses et rentrées partagées" : "des dépenses partagées"} du ${accName(j)} en ${MOIS_L[mm] || ""}, une part par opération. Elles suivent les dépenses tant que l'opération n'est pas validée.</span>
    ${parts.map((p, n) => { const t = p.hf && p.hf !== "adj" ? D.tx[p.hf] : null, key = p.hf + ":" + p.hi + ":" + n, op = open === key, can = !!t && p.hi !== undefined;
      const src = t ? (t.splits || [])[p.hi] : null, ecat = src && src.cat ? src.cat : null;
      const paid = src ? r2(Math.abs(src.amount || 0)) : 0, inc = !!src && (src.amount || 0) > 0, pick = c => { setOpen(null); onCat && onCat(p, c); };
      const chip = can ? html`<button type="button" class=${"fpchip" + (p.cat ? "" : " none") + (op ? " on" : "")} aria-expanded=${op ? "true" : "false"} aria-label=${p.cat ? "Catégorie de la moitié : " + catName(p.cat) : "Choisir la catégorie de cette moitié"} onClick=${() => setOpen(op ? null : key)}>${p.cat ? html`<${CatGlyph} id=${p.cat} box=${26} s=${14} /><span class="fpchip-t">${catName(p.cat)}</span>` : html`<${Ic} n="plus" s=${14} /><span class="fpchip-t">Catégorie</span>`}<span class="fpchip-c" aria-hidden="true">›</span></button>`
        : html`<span class="fhalf-n"><b>${p.cat ? catName(p.cat) : "Sans catégorie"}</b></span>`;
      return html`<div class="fhalf-r">
        <div class="fhalf-l">${chip}<b class="amt">${due(p) < 0 ? "−" : ""}${fmt(Math.abs(p.amount || 0))}</b></div>
        ${t ? html`<button type="button" class="fhalf-o" aria-label=${(inc ? "Ouvrir la rentrée " : "Ouvrir la dépense ") + t.name} onClick=${() => SHEET.open({type: "op", kind: "tx", src: t})}><span class="grow">${p.memo || t.name}${paid > 0 ? (inc ? " · reçu " : " · payé ") + h50Eur(paid) : ""}</span><span aria-hidden="true">›</span></button>` : html`<span class="fhalf-o">${p.memo || ""}</span>`}
        ${op && html`<div class="fpgrid">${ecat && ecat !== p.cat && html`<button type="button" class="link" style="align-self:flex-start;font-size:14px" onClick=${() => pick(ecat)}>Comme la dépense : ${catName(ecat)}</button>`}<${CatGrid} v=${p.cat} income=${inc ? mine : !mine} onPick=${pick} /></div>`}
      </div>`; })}
    <span class="fhalf-s">Pécule calcule les montants ; la catégorie de chaque moitié, c'est toi qui la choisis. Touche une dépense pour l'ouvrir.</span>
  </div>`;
}
/* v74 : dans la dépense cochée 50/50, la catégorie de chaque moitié (ta moitié, celle de la partenaire), vide d'office ; même choix que les pastilles des lignes 50/50 */
function HalfCatPick({parts, hc, set, inc}) {
  const [open, setOpen] = useState(null);
  const pick = (side, i, c) => { const n = JSON.parse(JSON.stringify(hc || {})); (n[side] ||= {})[i] = c || null; set(n); setOpen(null); };
  return html`<div class="fhcat">${parts.map(p => html`<div class="fhcat-p">
    ${parts.length > 1 && html`<span class="fhcat-l">${p.label}</span>`}
    ${[["me", "Ta moitié"], ["her", "Moitié de " + halfName()]].map(([side, lbl]) => { const key = side + ":" + p.i, c = hc?.[side]?.[p.i] || null, op = open === key;
      return html`<div class="fhcat-r"><span class="fhcat-k">${lbl}</span><button type="button" class=${"fpchip" + (c ? "" : " none") + (op ? " on" : "")} aria-expanded=${op ? "true" : "false"} aria-label=${lbl + " : " + (c ? catName(c) : "choisir une catégorie")} onClick=${() => setOpen(op ? null : key)}>${c ? html`<${CatGlyph} id=${c} box=${26} s=${14} /><span class="fpchip-t">${catName(c)}</span>` : html`<${Ic} n="plus" s=${14} /><span class="fpchip-t">Catégorie</span>`}<span class="fpchip-c" aria-hidden="true">›</span></button></div>
      ${op && html`<div class="fpgrid">${p.cat && p.cat !== c && html`<button type="button" class="link" style="align-self:flex-start;font-size:14px" onClick=${() => pick(side, p.i, p.cat)}>${inc ? "Comme la rentrée" : "Comme la dépense"} : ${catName(p.cat)}</button>`}<${CatGrid} v=${c} income=${inc ? side === "me" : side === "her"} onPick=${x => pick(side, p.i, x)} /></div>`}`; })}
  </div>`)}<span class="help" style="margin:0">Pécule calcule les montants ; la catégorie de chaque moitié, c'est toi qui la choisis.</span></div>`;
}
/* ============ v99 : nouvelle échéance pas à pas (maquette A) ============
   1 le genre, 2 quoi et combien (un virement : depuis / vers), 3 quand (payé avec, revient, quel jour, à partir de), 4 jusqu'à quand, sauf en, aperçu.
   Depuis le + (« chaque mois »), elle s'ouvre déjà remplie à l'étape 4 ; « Déjà compris » ramène à l'étape à changer.
   Ventiler, passer automatiquement, suspendre, note, prorata : dans la fiche de l'échéance, après la création. */
const SW_FREQ = [["m1", "Chaque mois", {n: 1, u: "m"}], ["m2", "Tous les 2 mois", {n: 2, u: "m"}], ["m3", "Tous les 3 mois", {n: 3, u: "m"}], ["y1", "Chaque année", {n: 1, u: "y"}], ["o", "Autre…", null]];
const SW_DAYS = [1, 5, 10, 15, 20, 25];
/* les prochaines dates d'une échéance (mêmes règles que sa fiche : mois sautés, fin, nombre de fois) */
function schDates(o, n = 3) { const out = []; let d = o.next, left = o.left != null ? o.left : null, g = 0;
  while (out.length < n && d && g++ < 400) { if (o.end && d > o.end) break; if (left != null && left <= 0) break; if (!isOff(o, d)) { out.push(d); if (left != null) left--; } d = step(d, o.freq, o.anchor); }
  return out; }
const schPerY = (fr, offM) => { const n = Number(fr.n) || 1; return fr.u === "m" ? 12 / n - (n === 1 && offM?.length ? offM.length : 0) : fr.u === "y" ? 1 / n : fr.u === "w" ? 52 / n : 365 / n; };
const dayW = d => P(d).toLocaleDateString("fr-FR", {weekday: "short"}) + " " + dayShort(d) + (d.slice(0, 4) !== today().slice(0, 4) ? " " + d.slice(0, 4) : "");
/* les catégories des échéances existantes (dépenses ou revenus), puis les plus utilisées */
const schCats = inc => memo("schc" + (inc ? 1 : 0), () => { const n = {};
  for (const s of Object.values(A().sch)) { if (inc ? s.amount <= 0 : s.amount >= 0) continue; for (const p of s.splits || []) if (!p.to && p.cat && cat(p.cat)) n[p.cat] = (n[p.cat] || 0) + 1; }
  const l = Object.keys(n).sort((a, b) => n[b] - n[a]); return [...l, ...qkCats(inc).filter(c => !l.includes(c))].slice(0, 6); });

function SchWizard({acc, preset, quick, close}) {
  const t = today(), k0 = ym(t), k1 = ymAdd(k0, 1), accs = accList().filter(a => a.type !== "pret");
  const P0 = preset?.tx || {}, sp = (P0.splits || [])[0] || {}, fq0 = P0.freq || null, nx0 = preset?.next || null, md0 = preset?.mode || null;
  const fk0 = fq0 ? SW_FREQ.find(x => x[2] && x[2].n === (fq0.n || 1) && x[2].u === fq0.u)?.[0] || "o" : "m1";
  const day0 = nx0 && (fq0?.u || "m") === "m" ? Number(nx0.slice(8)) : null;
  const from0 = [P0.account, acc].find(id => id && A().acc[id] && A().acc[id].type !== "pret") || accs[0]?.id || "";
  const filled = !!(md0 && Math.abs(P0.amount || 0) > 0 && (P0.name || "").trim() && (md0 !== "transfer" || sp.to));
  const [f, setF] = useState(() => ({mode: md0, name: P0.name || "", amt: P0.amount ? amtStr(Math.abs(P0.amount)) : "", cat: sp.cat || null, cat2: sp.cat2 || null, pr: !!P0.prorata, from: from0, to: sp.to || "", allC: false,
    fk: fk0, on: fq0 && fk0 === "o" ? String(fq0.n || 1) : "2", ou: fq0 && fk0 === "o" ? fq0.u : "w",
    day: day0 ? (SW_DAYS.includes(day0) ? day0 : "o") : null, dayT: day0 ? String(day0) : "", start: day0 ? nx0.slice(0, 7) : null, sOth: !!day0 && ![k0, k1].includes(nx0.slice(0, 7)), date: nx0 && !day0 ? nx0 : t,
    endK: preset?.once ? "count" : "none", end: "", left: preset?.once ? "1" : "", offM: []}));
  const set = o => setF(x => ({...x, ...o}));
  const [st, setSt] = useState(filled ? 3 : md0 ? 1 : 0), [err, setErr] = useState("");
  const M = f.mode || "expense", fam = M === "income" ? "mint" : M === "transfer" ? "sky" : "peach";
  const fr = f.fk === "o" ? {n: Math.max(1, Number(f.on) || 1), u: f.ou} : SW_FREQ.find(x => x[0] === f.fk)[2], isM = fr.u === "m";
  const dayN = f.day === "o" ? Math.min(31, Math.max(0, Number(f.dayT) || 0)) : Number(f.day) || 0;
  const dIn = k => `${k}-${pad(Math.min(dayN, Number(eom(k).slice(8))))}`;
  const sm = f.start || (dayN && dIn(k0) >= t ? k0 : k1);
  const next = isM ? (dayN ? dIn(sm) : null) : f.date || null;
  const v = calc(f.amt || "0"), vv = isNaN(v) ? 0 : Math.abs(v), amount = r2((M === "income" ? 1 : -1) * vv);
  const nm = f.name.trim() || (M === "transfer" ? (f.to ? "Virement vers " + accName(f.to) : "Virement") : f.cat ? capF(catName(f.cat)) : "Échéance");
  const offM = isM && f.offM.length ? [...f.offM].sort((a, b) => a - b) : null;
  const sch = next ? {next, freq: fr, anchor: Number(next.slice(8)), offM, end: f.endK === "date" && f.end ? f.end : null, left: f.endK === "count" && Number(f.left) > 0 ? Number(f.left) : null} : null;
  const A0 = A().acc[f.from], pay = M !== "expense" ? "virement" : A0?.type === "carte" ? "cb" : "prelevement";
  const dayL = d => d === 1 ? "1er" : String(d);
  const whenL = !next ? "" : isM ? (fr.n === 1 ? "Le " + dayL(dayN) + " du mois" : freqLabel(fr) + ", le " + dayL(dayN)) + (offM ? ", sauf en " + monthsList(offM) : "") : fr.u === "y" && fr.n === 1 ? "Chaque année, le " + dayShort(next) : freqLabel(fr);
  const go = st0 => { setErr(""); setSt(st0); wzTop(); };
  const back = () => { setErr(""); if (st) go(st - 1); else { close(); if (quick) SHEET.open({type: "quick", ...(acc ? {acc} : {})}); } };
  const check = s => {
    if (s >= 1 && !f.mode) return "Choisis le genre d'échéance.";
    if (s >= 2) { if (isNaN(v) || !(vv > 0)) return "Indique le montant."; if (M === "transfer" && (!A().acc[f.to] || f.to === f.from)) return "Choisis le compte qui reçoit le virement."; if (!A().acc[f.from]) return "Choisis le compte."; }
    if (s >= 3) { if (!next) return isM ? "Choisis le jour du mois." : "Indique la prochaine fois."; }
    if (s >= 4) { if (f.endK === "date" && (!f.end || f.end < next)) return "La date de fin est avant la première fois."; if (f.endK === "count" && !(Number(f.left) > 0)) return "Indique combien de fois."; }
    return ""; };
  /* dates choisies dans le sélecteur de l'iPhone : relues avant de continuer (iOS ne prévient pas toujours du changement) */
  const actRef = useRef({});
  const synced = name => { const o = {}, d = document.getElementById("sw-date"), m = document.getElementById("sw-month"), e = document.getElementById("sw-end");
    if (d && d.value && d.value !== f.date) o.date = d.value; if (m && m.value && m.value !== sm) o.start = m.value; if (e && e.value !== f.end) o.end = e.value;
    if (!Object.keys(o).length) return true; set(o); setTimeout(() => actRef.current[name](), 40); return false; };
  const next1 = () => { if (!synced("next1")) return; const e = check(st + 1); if (e) return setErr(e); go(st + 1); };
  const create = () => { if (!synced("create")) return; const e = check(4); if (e) return setErr(e);
    const s = {k: "sch", id: uid("sch"), account: f.from, name: nm, amount, splits: [M === "transfer" ? {to: f.to, amount, ...(f.cat ? {cat: f.cat} : {}), ...(f.cat2 ? {cat2: f.cat2} : {})} : {cat: f.cat || null, amount}], pay, payee: null, project: null, comment: null, shares: null,
      ...(f.pr && prSchOk(f.from, M === "transfer" ? f.to : null) ? {prorata: true} : {}), freq: fr, next, anchor: Number(next.slice(8)), offM, start: next, end: sch.end, left: sch.left, auto: false, paused: false};
    Store.put(s); close(); toast(next < t ? "Échéance ajoutée, la 1re est à valider" : "Échéance ajoutée, 1re le " + dayShort(next)); };
  actRef.current = {next1, create};
  const errB = err && html`<div class="banner" role="alert" style="background:color-mix(in srgb,var(--neg) 14%,var(--surface))">${err}</div>`;
  const btn = (t1, f1) => html`<button type="button" class="wgo" onClick=${f1}>${t1}</button>`;
  const accChips = (label, v0, setV, ex) => html`<${WzChips} fam="sky" label=${label} v=${v0} set=${setV} opts=${accs.filter(a => a.id !== ex && (M !== "transfer" || a.type !== "carte")).map(a => [a.id, a.name, a.type === "carte" ? "card" : accGlyph(a)])} />`;
  const cats = schCats(M === "income");
  const cIc = c => c ? html`<${CatGlyph} id=${c} box=${22} s=${13} />` : "";
  /* v137 : « Au prorata » dès la création, seulement pour le compte joint et ses cartes ; jamais coché d'avance */
  const prShare = prSchOk(f.from, M === "transfer" ? f.to : null) && html`<${WzSec} t="Partage"><${WzChips} fam="rose" label="Partage" v=${f.pr ? "pr" : "no"} set=${x => set({pr: x === "pr"})} opts=${[["no", "Aucun"], ["pr", "Au prorata"]]} />${f.pr && html`<p class="wz-help">Compté à chaque fois dans le partage selon vos salaires.</p>`}</${WzSec}>`;
  let body;
  if (st === 0) body = html`<${WzQ} k="Étape 1" q="Quel genre d'échéance ?" />
    ${[["expense", "Dépense", "Un prélèvement, un abonnement, une facture qui revient.", "up", "peach"], ["income", "Revenu", "Un salaire, une pension, la CAF…", "down", "mint"], ["transfer", "Virement", "Entre tes comptes, par exemple vers ton livret.", "swap", "sky"]].map(([k, l, s, ic, fm]) => html`<button type="button" class=${"wz-wide p-" + fm + (f.mode === k ? " on" : "")} aria-pressed=${f.mode === k ? "true" : "false"} onClick=${() => { set({mode: k, ...(k !== f.mode ? {cat: null, cat2: null} : {})}); go(1); }}><span class="qk-hi"><${Ic} n=${ic} s=${22} /></span><span><b>${l}</b><span class="s">${s}</span></span></button>`)}
    <p class="wz-help">4 étapes : le genre, quoi et combien, quand, jusqu'à quand. Tu pourras tout changer ensuite dans sa fiche.</p>`;
  else if (st === 1) body = html`<${WzQ} k="Étape 2" q="C'est quoi ?" />
    <div class="wz-sec"><label class="qk-h" for="sw-name"><span>Son nom</span></label><input id="sw-name" class="qk-in" value=${f.name} placeholder=${M === "transfer" ? "Virement vers…" : M === "income" ? "Salaire" : "Abonnement"} onInput=${e => set({name: e.target.value})} autocomplete="off" /></div>
    <${WzAmt} id="sw-amt" fam=${fam} label="Montant" sub="à chaque fois" v=${f.amt} set=${x => set({amt: x})} />
    ${M === "transfer" ? html`<${WzSec} t="Depuis">${accChips("Depuis", f.from, x => set({from: x, ...(x === f.to ? {to: ""} : {})}))}<${QkCat} id="sw-cat" label="Catégorie au départ" v=${f.cat} set=${x => set({cat: x})} /></${WzSec}>
        <${WzSec} t="Vers">${accChips("Vers", f.to, x => set({to: x}), f.from)}<${QkCat} id="sw-cat2" label="Catégorie à l'arrivée" v=${f.cat2} set=${x => set({cat2: x})} /></${WzSec}>${prShare}`
      : html`<${WzSec} t=${M === "income" ? "D'où vient cet argent ?" : "Pour quoi ?"} r="tes catégories d'échéances"><div class="qk-row wz-o p-mint" role="group" aria-label="Catégorie">${[...cats, ...(f.cat && !cats.includes(f.cat) ? [f.cat] : [])].map(c => html`<button type="button" class=${"chip" + (f.cat === c ? " on" : "")} aria-pressed=${f.cat === c ? "true" : "false"} onClick=${() => set({cat: f.cat === c ? null : c})}>${cIc(c)}${catName(c)}</button>`)}<button type="button" class=${"chip" + (f.allC ? " on" : "")} aria-expanded=${f.allC ? "true" : "false"} onClick=${() => set({allC: !f.allC})}>Toutes ›</button></div>
        ${f.allC && html`<div class="fpgrid"><${CatGrid} v=${f.cat} income=${M === "income"} onPick=${c => set({cat: c || null, allC: false})} /></div>`}</${WzSec}>`}
    ${errB}${btn("Continuer", next1)}`;
  else if (st === 2) body = html`<${WzQ} k="Étape 3" q="Quand ?" />
    ${M !== "transfer" && html`<${WzSec} t=${M === "income" ? "Reçu sur" : "Payé avec"}>${accChips(M === "income" ? "Reçu sur" : "Payé avec", f.from, x => set({from: x}))}</${WzSec}>${prShare}`}
    <${WzSec} t="Revient"><${WzChips} fam="lilac" label="Revient" v=${f.fk} set=${x => set({fk: x})} opts=${SW_FREQ.map(([k, l]) => [k, l, k === "m1" ? "repeat" : null])} />
      ${f.fk === "o" && html`<div class="wz-unit"><span>Tous les</span><input id="sw-n" class="qk-in" type="number" min="1" aria-label="Tous les combien" value=${f.on} onInput=${e => set({on: e.target.value})} style="max-width:90px" /><select class="qk-in" aria-label="Unité" value=${f.ou} onChange=${e => set({ou: e.target.value})}><option value="d">jours</option><option value="w">semaines</option><option value="m">mois</option><option value="y">ans</option></select></div>`}</${WzSec}>
    ${isM ? html`<${WzSec} t="Quel jour ?"><${WzPick} id="sw-day" fam="lilac" label="Quel jour" v=${f.day} set=${x => set({day: x})} txt=${f.dayT} setTxt=${x => set({dayT: x})} unit="du mois" ph="Jour" opts=${[...SW_DAYS.map(d => [d, "le " + dayL(d)]), ["o", "Autre…"]]} /></${WzSec}>
      <${WzSec} t="À partir de" r=${next ? "1re fois le " + dayShort(next) : ""}><div class="qk-row wz-o p-lilac" role="group" aria-label="À partir de">${[[k0, capF(MOIS_L[Number(k0.slice(5)) - 1])], [k1, capF(MOIS_L[Number(k1.slice(5)) - 1])]].map(([k, l]) => html`<button type="button" class=${"chip" + (!f.sOth && sm === k ? " on" : "")} aria-pressed=${!f.sOth && sm === k ? "true" : "false"} onClick=${() => set({start: k, sOth: false})}><${Ic} n="cal" s=${16} />${l}</button>`)}<button type="button" class=${"chip" + (f.sOth ? " on" : "")} aria-pressed=${f.sOth ? "true" : "false"} onClick=${() => set({sOth: true, start: f.start || sm})}><${Ic} n="cal" s=${16} />${f.sOth && ![k0, k1].includes(sm) ? capF(MOIS_L[Number(sm.slice(5)) - 1]) + " " + sm.slice(0, 4) : "Autre…"}</button></div>
        ${f.sOth && html`<input type="month" id="sw-month" class="qk-in" aria-label="À partir de quel mois" value=${sm} onInput=${e => e.target.value && set({start: e.target.value})} onChange=${e => e.target.value && set({start: e.target.value})} />`}
        ${next && next < t && html`<p class="wz-help">Le ${dayShort(next)} est déjà passé : cette première fois sera à valider.</p>`}</${WzSec}>`
      : html`<div class="wz-sec"><label class="qk-h" for="sw-date"><span>${fr.u === "y" ? "Quelle date ?" : "La prochaine fois"}</span></label><input id="sw-date" type="date" class="qk-in" value=${f.date} onInput=${e => e.target.value && set({date: e.target.value})} onChange=${e => e.target.value && set({date: e.target.value})} /></div>`}
    ${errB}${btn("Continuer", next1)}`;
  else { const ds = sch ? schDates(sch) : [], perY = schPerY(fr, offM), word = pay === "prelevement" ? "prélèvement" : pay === "virement" ? "virement" : "fois";
    const tk = (k, fm, label, icon, s0) => html`<button type="button" class=${"qk-tok p-" + fm} data-k=${k} onClick=${() => go(s0)}>${icon}<span>${label}</span></button>`;
    body = html`<${WzQ} k="Étape 4" q="Jusqu'à quand ?" sub=${filled ? "Le reste est déjà rempli d'après ton texte." : null} />
    ${filled && html`<div class="wz-rc"><div class="qk-h"><span>Déjà compris</span><span>touche pour revenir à l'étape</span></div>
      <div class="qk-toks sm">${tk("name", "butter", nm, html`<${Ic} n="tag" s=${14} />`, 1)}${tk("amt", "peach", fmt(amount), "", 1)}${M === "transfer" ? tk("to", "sky", accName(f.from) + " → " + accName(f.to), html`<${Ic} n="swap" s=${14} />`, 1) : html`${tk("cat", "mint", f.cat ? catName(f.cat) : "sans catégorie", cIc(f.cat), 1)}${tk("acc", "sky", accName(f.from), html`<${Ic} n=${A0?.type === "carte" ? "card" : "wallet"} s=${14} />`, 2)}`}${tk("date", "lilac", whenL + (isM && next ? ", dès " + MOIS_C[Number(next.slice(5, 7)) - 1].replace(".", "") : ""), html`<${Ic} n="repeat" s=${14} />`, 2)}</div></div>`}
    <${WzChips} fam="rose" label="Jusqu'à quand" v=${f.endK} set=${x => set({endK: x})} opts=${[["none", "Sans fin"], ["date", "Jusqu'au…", "cal"], ["count", "Un nombre de fois"]]} />
    ${f.endK === "date" && html`<input type="date" id="sw-end" class="qk-in" aria-label="Dernière fois le" value=${f.end} onInput=${e => set({end: e.target.value})} onChange=${e => set({end: e.target.value})} />`}
    ${f.endK === "count" && html`<div class="wz-unit"><input id="sw-left" class="qk-in" type="number" min="1" aria-label="Combien de fois" placeholder="ex. 10" value=${f.left} onInput=${e => set({left: e.target.value})} /><span>fois</span></div>`}
    ${isM && html`<${WzSec} t="Sauf en" r="facultatif, chaque année"><div class="wz-months p-rose" role="group" aria-label="Mois sans prélèvement">${MOIS_C.map((m, i) => { const on = f.offM.includes(i + 1); return html`<button type="button" class=${on ? "on" : ""} aria-pressed=${on ? "true" : "false"} onClick=${() => set({offM: on ? f.offM.filter(x => x !== i + 1) : [...f.offM, i + 1]})}>${m}</button>`; })}</div></${WzSec}>`}
    <${WzAp} ecran="Échéancier"><div class="apoche p-lilac wz-sch"><span class="wz-schd">${whenL}</span><div class="arow"><span class="aic">${M === "transfer" ? html`<${Ic} n="swap" s=${18} />` : f.cat ? html`<${CatGlyph} id=${f.cat} box=${30} s=${16} />` : html`<${Ic} n="repeat" s=${18} />`}</span><span class="grow"><span class="t1">${nm}</span><span class="t2">${M === "transfer" ? accName(f.from) + " → " + accName(f.to) + (f.cat || f.cat2 ? " · " + [f.cat, f.cat2].map(c => c ? catName(c) : "sans catégorie").join(" → ") : "") : (f.cat ? catName(f.cat) : "sans catégorie") + " · " + accName(f.from)}</span></span><span class="amt">${fmt(amount)}</span></div></div></${WzAp}>
    <div class="wz-kv">${ds.length > 0 && html`<div><span>${ds.length > 1 ? "Les " + ds.length + " prochaines" : "La prochaine"}</span><b>${ds.map(dayW).join(" · ")}</b></div>`}
      ${perY > 0 && html`<div><span>Par an</span><b>${fmt(r2(vv * perY))}${Number.isInteger(perY) ? " · " + perY + " " + (word === "fois" || perY === 1 ? word : word + "s") : ""}</b></div>`}</div>
    ${errB}${btn("Créer l'échéance", create)}`; }
  return html`<div class="wiz" role="dialog" aria-modal="true" aria-label="Nouvelle échéance"><div class="wiz-in qk wz">
    <div class="qk-top"><button type="button" class="link" onClick=${back}>${st ? "Retour" : quick ? "‹ Type" : "Annuler"}</button><h2 class="qk-t">Nouvelle échéance</h2><span class="qk-sp"></span></div>
    <${WzDots} i=${st} n=${4} />
    ${body}
  </div></div>`;
}
function OpSheet({kind, src, occ, acc, preset, close}) {
  const isSch = kind === "sch";
  const base = src || occ || null;
  const accs = accList();
  const defAcc = acc || (accs.find(inCash) || accs[0])?.id;
  const init = base ? clone(base) : {account: defAcc, date: today(), next: today(), name: "", amount: 0, splits: [{cat: null, amount: 0}], st: "saisie", pay: "cb", ...(preset?.tx || {})};
  const spAll = init.splits || [], hf0 = spAll.filter(s => s.hf), sp0 = spAll.filter(s => !s.hf);
  /* v72 : les moitiés 50/50 (hf) sont calculées par Pécule : affichées à part, jamais modifiées ni perdues par la fiche */
  const tr0 = !hf0.length && sp0.length === 1 && !!sp0[0].to;
  const [mode, setMode] = useState(preset?.mode || (tr0 ? "transfer" : init.amount > 0 ? "income" : "expense"));
  const [f, setF] = useState(() => ({
    name: init.name || "", date: isSch ? (preset?.next || init.next || today()) : init.date, account: (init.viaCard && isImm(A().acc[init.viaCard]) ? init.viaCard : init.account) || defAcc,
    to: tr0 ? sp0[0].to : "", amt: amtStr(init.amount), cat: sp0.length === 1 ? sp0[0].cat || null : null, cat2: tr0 ? sp0[0].cat2 || (sp0[0].arr?.[0]?.cat || null) : null, c2t: false, arrOn: !!(tr0 && sp0[0].arr?.length > 1), arr: tr0 && sp0[0].arr?.length > 1 ? sp0[0].arr.map(x => ({cat: x.cat || null, amt: amtStr(x.amount)})) : [], mt: !!base,
    split: sp0.length > 1 || hf0.length > 0, splits: sp0.map(s => ({cat: s.cat || null, to: s.to || "", tr: !!s.to, amt: partStr(s.amount * (init.amount > 0 ? 1 : -1)), memo: s.memo || "", bm: s.bm || 0, nobud: !!s.nobud, refund: !!s.refund, feed: !!s.feed, noRep: !!s.noRep, noAvg: !!s.noAvg, owner: s.owner || null, bdg: s.bdg || null})),
    opt: (s => ({bm: s.bm || 0, nobud: !!s.nobud, refund: !!s.refund, feed: !!s.feed, noRep: !!s.noRep, noAvg: !!s.noAvg, owner: s.owner || null, bdg: s.bdg || null}))(sp0[0] || {}), vdate: init.vdate || "", payee: init.payee || "", project: init.project || "", hl: init.hl || "", more: !isSch && !!(init.vdate || init.project || init.hl || init.payee || init.comment || init.shares?.length || init.repay || init.num || (init.st && init.st !== "saisie" && !(base && base.virtual)) || (sp0[0] && (sp0[0].bm || sp0[0].nobud || sp0[0].refund || sp0[0].noRep))),
    pay: init.pay || "cb", num: init.num || "", comment: init.comment || "", st: init.st || "saisie", st2: init.st2 || "saisie",
    shares: init.shares || [], repay: init.repay || "", half: !!init.half, hc: JSON.parse(JSON.stringify(init.halfCat || {})), prorata: !!init.prorata, rep: false, freq: init.freq || {n: 1, u: "m"}, offM: init.offM || [], end: init.end || "", left: init.left ?? "",
    auto: !!init.auto, paused: !!init.paused,
  }));
  const [err, setErr] = useState("");
  const [sugg, setSugg] = useState([]);
  const set = (k, v) => setF(x => ({...x, [k]: v}));
  const total = calc(f.amt);
  /* Virement (v70) : la catégorie d'arrivée reprend celle du départ tant qu'on ne l'a pas changée (nouveau virement seulement) */
  const setCat = v => setF(x => ({...x, cat: v, ...(!base && !x.c2t ? {cat2: v} : {})}));
  /* Ce que le virement change dans le budget de chaque côté (nouveau virement : « il reste A → B ») */
  /* Le budget de dépense d'une catégorie sur un compte, et son reste à la date (v70, v71) */
  const fxOf = (acc, c) => { if (!acc || !c) return null; const b = budgetsFor(acc, c)[0], l = b && linesOf(b.id).find(x => !x.income && lineMatcher(x)(c)), x = l && lineAt(l, f.date || today()); return x ? {b, l, x, nm: "Budget " + (linesOf(b.id).length > 1 ? b.name + " · " + capF(lineName(l)) : b.name)} : null; };
  const fresh = !(base && !base.virtual);
  const trFx = (acc, c, v) => { if (!(total > 0) || !fresh) return null; const o = fxOf(acc, c); if (!o) return null;
    return html`<div class="ffx"><span class="grow" style="min-width:0"><span class="ffx-k">${o.nm} · il reste</span><b class="amt">${fmt0(o.x.rest)} → ${fmt0(r2(o.x.rest + v))}</b></span><span class=${"ffx-p p-" + (v < 0 ? "rose" : "mint")}>${v < 0 ? "−" : "+"}${fmt0(Math.abs(v))}</span></div>`; };
  /* Arrivée répartie (v71) : la dernière part vide prend ce qui reste */
  const arrParts = () => { const ps = f.arr.map(x => ({cat: x.cat || null, amount: r2(calc(x.amt) || 0), blank: !String(x.amt || "").trim()}));
    const last = ps[ps.length - 1]; if (last && last.blank && total > 0) last.amount = r2(total - ps.slice(0, -1).reduce((a, x) => a + x.amount, 0)); return ps; };
  const setArr = (i, o) => setF(x => ({...x, arr: x.arr.map((p, j) => j === i ? {...p, ...o} : p)}));
  const arrOn = () => setF(x => ({...x, arrOn: true, arr: [{cat: x.cat2 || null, amt: ""}, {cat: null, amt: ""}].map((p, i) => i === 0 && total > 0 ? {...p, amt: ""} : p)}));
  const arrOff = () => setF(x => ({...x, arrOn: false, cat2: x.arr.find(p => p.cat)?.cat || x.cat2, c2t: true}));
  /* Revenu (v71) : reste un revenu, rembourse une dépense ou alimente le budget ; par défaut comme la dernière fois pour ce libellé */
  const incMode = o => o?.feed ? "feed" : o?.refund ? "refund" : "inc";
  const modeOpt = m => ({refund: m === "refund", feed: m === "feed"});
  const setIncCat = v => setF(x => { const m = !x.mt && v ? lastMode(x.name, v) : null; return {...x, cat: v, ...(m ? {opt: {...x.opt, ...modeOpt(m)}} : {})}; });
  const sg = mode === "income" ? 1 : -1;
  /* Moitiés 50/50 à jour (la dépense d'origine peut changer pendant que la fiche est ouverte) */
  const hfNow = () => { if (!hf0.length) return []; if (base && !base.virtual) return (A().tx[base.id]?.splits || spAll).filter(s => s.hf);
    return hf0; };
  const [hfOv, setHfOv] = useState({});
  const hfLive = hfNow(), hfSum = r2(hfLive.reduce((a, x) => a + sg * (x.amount || 0), 0)), hfRef = useRef(null);
  const hfP = hfLive.map(p => { const key = p.hf + ":" + p.hi; if (p.hi === undefined || !(key in hfOv)) return p; const c = hfOv[key] || null, q = {...p, cat: c};
    if (!p.to) { delete q.refund; if (halfRefund(c)) q.refund = true; } return q; });
  const hfCatSave = () => { const side = hfLive.some(p => p.to) ? "me" : "her", by = {};
    for (const [key, c] of Object.entries(hfOv)) { const [id, hi] = key.split(":"), e = A().tx[id]; if (!e) continue;
      const hc = by[id] ||= JSON.parse(JSON.stringify(e.halfCat || {})); (hc[side] ||= {})[hi] = c || null; }
    for (const [id, hc] of Object.entries(by)) Store.put({...A().tx[id], halfCat: hc}); };
  useEffect(() => { const was = hfRef.current; hfRef.current = hfSum; if (was !== null && Math.abs(was - hfSum) > .004) setF(x => ({...x, amt: amtStr(r2((calc(x.amt) || 0) + hfSum - was))})); }, [hfSum]);
  const splitSum = r2(f.splits.reduce((s, x) => s + (calc(x.amt) || 0), 0) + hfSum);
  const locked = !isSch && base && !base.virtual && (base.st === "verrouillee");
  const per = people();

  const onName = v => {
    set("name", v);
    if (isSch || base || !v.trim()) { setSugg([]); return; }
    setSugg(nameSuggest(v, 5));
  };
  const pickSugg = t => {
    const sp = t.splits || [];
    setMode(sp.length === 1 && sp[0].to ? "transfer" : t.amount > 0 ? "income" : "expense");
    setF(x => ({...x, name: t.name, amt: x.amt || amtStr(t.amount), cat: sp.length === 1 && !sp[0].to ? sp[0].cat : sp.length === 1 && sp[0].to && sp[0].cat ? sp[0].cat : x.cat, ...(sp.length === 1 && sp[0].to && sp[0].cat2 ? {cat2: sp[0].cat2, c2t: true} : {}), ...(sp.length === 1 && !sp[0].to && t.amount > 0 && (sp[0].feed || sp[0].refund) ? {opt: {...x.opt, refund: !!sp[0].refund, feed: !!sp[0].feed}} : {}), to: sp.length === 1 && sp[0].to ? sp[0].to : x.to, pay: t.pay || x.pay, payee: x.payee || t.payee || "", project: x.project || t.project || "", account: x.account}));
    setSugg([]);
  };
  const startSplit = () => {
    const first = {cat: f.cat, to: "", amt: f.amt, memo: "", ...f.opt};
    setF(x => ({...x, split: true, splits: [first, {cat: null, to: "", amt: "", memo: "", bm: 0}]}));
  };

  /* Dates choisies dans le sélecteur de l'iPhone : iOS ne prévient pas toujours du changement (autre mois notamment) ;
     on relit donc les champs avant d'enregistrer (v88 : l'échéance du + passe par cette fiche) */
  const dRef = useRef(null), eRef = useRef(null), saveRef = useRef(null);
  const [cgSel, setCgSel] = useState(null), cg = cardGapInfo(occ, total), cgIds = cg ? (cgSel ?? cg.exact ?? []).filter(id => cg.list.some(t => t.id === id)) : [];
  const cgSum = cg ? r2(cg.list.filter(t => cgIds.includes(t.id)).reduce((x, t) => x - t.amount, 0)) : 0;
  const save = asOv => { const dv = dRef.current?.value, ev = eRef.current?.value, p = {};
    if (dv && dv !== f.date) p.date = dv; if (eRef.current && ev !== (f.end || "")) p.end = ev;
    if (Object.keys(p).length) { setF(x => ({...x, ...p})); setTimeout(() => saveRef.current(asOv), 40); return; }
    saveNow(asOv); };
  const saveNow = asOv => {
    setErr("");
    if (!(total > 0)) return setErr("Indique un montant.");
    if (!f.account) return setErr("Choisis un compte.");
    let splits, amount;
    if (mode === "transfer") {
      if (!f.to || f.to === f.account) return setErr("Choisis le compte qui reçoit le virement.");
      amount = -total; const noArr = A().acc[f.to]?.type === "pret";
      let arr = null;
      if (f.arrOn && !noArr) { const ps = arrParts(); if (ps.some(x => x.amount && !x.cat)) return setErr("Choisis le budget de chaque part à l'arrivée.");
        const sum = r2(ps.reduce((a, x) => a + x.amount, 0)); if (ps.some(x => x.amount < 0)) return setErr("Une part à l'arrivée ne peut pas être négative.");
        if (Math.abs(sum - total) > 0.004) return setErr(`La répartition fait ${fmt(sum)} pour un virement de ${fmt(total)}. Écart : ${fmt(total - sum)}.`);
        arr = ps.filter(x => x.amount && x.cat).map(x => ({cat: x.cat, amount: x.amount})); }
      const one = arr && arr.length === 1 ? arr[0].cat : null;
      splits = [{to: f.to, amount: -total, ...(f.cat ? {cat: f.cat} : {}), ...(arr && arr.length > 1 ? {arr} : one ? {cat2: one} : f.cat2 && !noArr && !f.arrOn ? {cat2: f.cat2} : {}), ...(f.cat && f.opt?.bdg ? {bdg: f.opt.bdg} : {})}];
    } else if (f.split) {
      if (f.splits.some(s => s.tr && (calc(s.amt) || 0) && (!s.to || s.to === f.account))) return setErr("Choisis le compte de chaque virement de la ventilation.");
      splits = [...f.splits.map(s => { const v = calc(s.amt) || 0; const o = s.tr && s.to ? {to: s.to, amount: r2(sg * v), ...(s.cat ? {cat: s.cat} : {}), ...(s.bdg ? {bdg: s.bdg} : {})} : withOpt({cat: s.cat || null, amount: r2(sg * v)}, s); if (s.memo) o.memo = s.memo; return o; }).filter(s => s.amount), ...hfP];
      const sum = r2(splits.reduce((a, s) => a + sg * s.amount, 0));
      if (Math.abs(sum - total) > 0.004) return setErr(`La ventilation fait ${fmt(sum)} pour un montant de ${fmt(total)}. Écart : ${fmt(total - sum)}.`);
      amount = r2(splits.reduce((a, s) => a + s.amount, 0));
    } else { amount = sg * total; splits = [withOpt({cat: f.cat || null, amount}, f.opt)]; }
    if (!f.split && splits.length === 1 && f.splits?.length === 1 && f.splits[0].memo && !splits[0].memo) splits[0].memo = f.splits[0].memo;
    const common = {account: f.account, name: f.name.trim() || (mode === "transfer" ? "Virement" : "Opération"), amount: r2(amount), splits, pay: base && !base.virtual ? f.pay : (mode !== "expense" ? "virement" : f.pay), payee: f.payee.trim() || null, project: f.project.trim() || null}; /* moyen de paiement déduit (v62 : plus de champ) */
    if (f.comment) common.comment = f.comment; else common.comment = null;
    if (f.shares.length && mode === "expense") common.shares = f.shares.filter(s => s.per && s.pct > 0); else common.shares = null;
    if (asOv === true && occ?.kind === "sch") {
      const sc = A().sch[occ.sch]; const d0 = occ.odate || occ.date;
      Store.put({...sc, ov: {...(sc.ov || {}), [d0]: {date: f.date, amount: common.amount, name: common.name, account: common.account, splits: common.splits}}});
      close(); toast("Occurrence modifiée, toujours prévue"); return;
    }
    if (isSch) {
      if (!f.date) return setErr("Indique la prochaine échéance.");
      if (f.end && f.end < f.date) return setErr("La date de fin est avant la prochaine échéance.");
      const s = {...(base || {}), k: "sch", id: base?.id || uid("sch"), ...common, freq: {n: Math.max(1, Number(f.freq.n) || 1), u: f.freq.u}, next: f.date, anchor: Number(f.date.slice(8)), offM: f.freq.u === "m" && f.offM.length ? f.offM : null, start: base ? (base.start ? (f.date < base.start ? f.date : base.start) : null) : f.date, end: f.end || null, left: f.left === "" || f.left == null ? null : Number(f.left), auto: f.auto, paused: f.paused};
      if (base && base.next !== f.date) s.skips = [];
      if (!isImm(A().acc[f.account])) delete s.viaCard;
      if (prSchOk(f.account, mode === "transfer" ? f.to : null) && f.prorata) s.prorata = true; else delete s.prorata;
      Store.put(s); close(); toast(base ? "Échéance modifiée" : "Échéance ajoutée"); return;
    }
    if (f.rep && !base && !occ) {
      if (mode !== "transfer" && !f.split && !f.cat) { const r = applyRules({k: "tx", ...common, date: f.date}, {isNew: true}); common.splits = r.splits || common.splits; }
      Store.put({k: "sch", id: uid("sch"), ...common, freq: {n: Math.max(1, Number(f.freq.n) || 1), u: f.freq.u}, next: f.date, anchor: Number(f.date.slice(8)), start: f.date, end: f.end || null, left: null, auto: false, ...(f.prorata && prSchOk(f.account, mode === "transfer" ? f.to : null) ? {prorata: true} : {})});
      close(); toast(f.date > today() ? "Prévue à l'échéancier, 1re le " + dayShort(f.date) : "Prévue à l'échéancier, à valider dès aujourd'hui"); return;
    }
    if (f.vdate && f.vdate !== f.date) common.vdate = f.vdate; else common.vdate = null;
    common.hl = f.hl || null;
    let t = {...(base && !base.virtual ? base : {}), k: "tx", id: base?.id || uid("tx"), ...common, date: f.date, st: f.st, num: f.pay === "cheque" ? f.num || null : null, repay: f.repay || null};
    if (!isImm(A().acc[f.account])) delete t.viaCard; /* v98 : plus « sur la carte » si tu choisis un autre compte */
    if (mode === "transfer") t.st2 = f.st2; else delete t.st2;
    if (!isSch && mode !== "transfer" && isJointAcc(f.account) && f.half) { t.half = true;
      /* v74 : choix des catégories des moitiés, rattachés aux parts enregistrées (index de t.splits) */
      const idx = []; if (f.split) { let n = 0; for (const x of f.splits) { idx.push(calc(x.amt) ? n : null); if (calc(x.amt)) n++; } } else idx.push(0);
      const hc = {}; for (const side of ["me", "her"]) for (const [i, c] of Object.entries(f.hc?.[side] || {})) { const k = idx[Number(i)]; if (c && k != null) (hc[side] ||= {})[k] = c; }
      if (Object.keys(hc).length) t.halfCat = hc; else delete t.halfCat; } else delete t.half;
    /* v136 : prorata sur une opération ponctuelle (pas une occurrence d'échéance ni une ligne calculée par Pécule) */
    if (!occ && !t.kind && !t.sch && !t.h50k) { if (f.prorata && prSchOk(f.account, mode === "transfer" ? f.to : null) && !f.rep) t.prorata = true; else delete t.prorata; }
    if (occ) { t.kind = occ.kind; if (occ.sch) t.sch = occ.sch; if (occ.card) t.card = occ.card; if (occ.loanId) t.loanId = occ.loanId; }
    delete t.virtual; delete t.odate; delete t.edited;
    if (!base && mode !== "transfer" && !f.split && !f.cat) t = applyRules(t, {isNew: true});
    if (Object.keys(hfOv).length) hfCatSave();
    if (occ && cgIds.length) { validateOcc(occ, t); Store.bulk(cgIds.map(id => ["put", {...A().tx[id], vdate: cg.moveTo}]));
      toast("Débit validé · " + cgIds.length + (cgIds.length > 1 ? " achats passent" : " achat passe") + " sur le débit du " + dayShort(cg.next)); }
    else if (occ) { validateOcc(occ, t); toast(occ.kind === "card" ? "Débit validé" : "Échéance validée"); }
    else Store.put(t);
    if (newlyVal(base && !base.virtual ? base : null, t)) askToday([t.id]);
    if (f.rep && !base) {
      const sid = uid("sch");
      Store.put({k: "sch", id: sid, ...common, freq: {n: Math.max(1, Number(f.freq.n) || 1), u: f.freq.u}, next: step(f.date, f.freq, Number(f.date.slice(8))), anchor: Number(f.date.slice(8)), start: f.date, end: f.end || null, left: null, auto: false});
      toast("Opération enregistrée et ajoutée à l'échéancier");
    } else if (!occ) toast(base ? "Opération modifiée" : "Opération enregistrée");
    close();
  };
  saveRef.current = saveNow;
  const remove = () => confirmIt(isSch ? "Supprimer cette échéance ?" : "Supprimer cette opération ?", isSch ? "Les opérations déjà passées restent dans tes comptes." : (STANDALONE ? "Elle sera supprimée de Pécule." : "Elle disparaîtra de tous tes appareils."), "Supprimer", () => { Store.del(base); close(); toast("Supprimée"); });

  const fut = !!occ && occ.kind === "sch" && (occ.odate || occ.date) > today();
  /* v93 : fusion à la main, seulement si tu la demandes (au moins une autre opération ce jour-là sur ce compte) */
  const fz = !isSch && base && base.st !== "annulee" && !(base.virtual && base.kind === "bud") ? (fa => { const g = grpOf(fa).get(base.id); return g || fuseCands(fa, addDays(base.date, -7), addDays(base.date, 7)).length >= 2 ? {a: fa, g} : null; })(acc && sides(base).some(([x]) => x === acc) ? acc : base.account) : null;
  const title = isSch ? (base ? "Échéance" : "Nouvelle échéance") : fut ? "Échéance prévue" : occ ? (occ.kind === "card" ? "Valider le débit" : "Valider l'échéance") : base ? "Opération" : "Nouvelle opération";
  const editAll = () => { const sc = A().sch[occ.sch], d0 = occ.odate || occ.date; close(); setTimeout(() => SHEET.open({type:"op", kind:"sch", src: sc, preset: f.date !== d0 && d0 === sc.next ? {next: f.date} : null}), 30); };
  return html`<${Sheet} title=${title} close=${close} right=${!locked && html`<button class="link" onClick=${() => save(fut || undefined)}>${fut ? "Enregistrer" : occ ? "Valider" : "Enregistrer"}</button>`}>
    ${fut && html`<div class="help" style="text-align:center;margin-top:-4px">Prévue le ${dayShort(occ.odate || occ.date)} · rien n'est débité tant que tu ne la valides pas.</div>`}
    ${locked && html`<div class="banner"><${Ic} n="lock" s=${18} /><span class="grow">Verrouillée par un relevé. <button class="link" onClick=${() => { Store.put({...base, st: "pointee"}); close(); toast("Déverrouillée"); }}>Déverrouiller</button></span></div>`}
    <fieldset disabled=${locked} style="border:0;padding:0;margin:0;display:flex;flex-direction:column;gap:16px;min-width:0">
    <div class=${"famt p-" + (mode === "income" ? "mint" : mode === "transfer" ? "sky" : "peach")}>
      ${!(occ && occ.kind !== "sch") && !hfP.length && html`<div class="famt-seg"><${Seg} cls=${mode === "expense" ? "exp" : mode === "income" ? "inc" : ""} v=${mode} set=${m => { setMode(m); if (m === "transfer") set("split", false); }} opts=${[["expense","Dépense"],["income","Revenu"],["transfer","Virement"]]} /></div>`}
      <label class="famt-l" for="op-amt">Montant</label>
      <div class="famt-v"><span class="famt-box"><span class="famt-sz" aria-hidden="true">${f.amt || "0,00"}</span><input id="op-amt" class="amount-in" inputmode="decimal" placeholder="0,00" value=${f.amt} onInput=${e => set("amt", e.target.value)} onBlur=${() => { const v = calc(f.amt); if (!isNaN(v)) set("amt", amtStr(v)); }} aria-label="Montant en euros"  /></span><span class="famt-eur" aria-hidden="true">€</span></div>
      ${/[+*/]|.-/.test(f.amt) && !isNaN(total) && html`<div class="famt-h">= ${fmt(total)}</div>`}
      ${!/[+*/]|.-/.test(f.amt) && html`<div class="famt-h">Tu peux taper un calcul : 40 + 2,10</div>`}
    </div>
    ${cg && html`<div class="cgap p-peach" role="group" aria-label="Écart avec le débit prévu">
      <b class="cgap-t">La banque a pris ${fmt(cg.gap)} de moins que prévu</b>
      <span class="cgap-s">${!cg.list.length ? "Aucun achat des derniers jours n'explique cet écart. Il reste dû par la carte et passera sur le débit du " + dayShort(cg.next).replace(/\.$/, "") + "."
        : cg.exact ? "Ces achats des derniers jours font exactement cette somme : ils sont sans doute sur le débit du " + dayShort(cg.next).replace(/\.$/, "") + "."
        : "Des achats des derniers jours sont sans doute sur le débit du " + dayShort(cg.next) + ". Coche ceux que la banque n'a pas pris."}</span>
      ${cg.list.length > 0 && html`<div class="cgap-l">${cg.list.map(x => { const on = cgIds.includes(x.id); return html`<button type="button" class=${"cgap-r" + (on ? " on" : "")} aria-pressed=${on ? "true" : "false"} onClick=${() => setCgSel(on ? cgIds.filter(i => i !== x.id) : [...cgIds, x.id])}>
        <span class="cgap-c" aria-hidden="true">${on ? html`<${Ic} n="check" s=${14} />` : ""}</span><span class="cgap-n"><b>${x.name}</b><span>${dayShort(x.date)}</span></span><span class="cgap-a">${fmt(-x.amount)}</span></button>`; })}</div>
      <span class="cgap-f">${Math.abs(cgSum - cg.gap) < 0.005 ? "✓ " : ""}Coché : ${fmt(cgSum)} sur ${fmt(cg.gap)}${cgSum > cg.gap + 0.004 ? " : c'est plus que l'écart, vérifie." : cgSum < cg.gap - 0.004 ? (cgSum > 0 ? ". " : " · ") + "Ce qui n'est pas coché passera aussi sur le débit du " + dayShort(cg.next) + ", sans être rattaché à un achat." : ""}</span>`}
    </div>`}
    ${(sugg.length > 0 || (!base && !isSch && !f.name.trim() && topNames(6).length > 0)) && html`<div class="fsugg" aria-label="Libellés habituels">${(sugg.length ? sugg : topNames(6)).map(t => html`<button type="button" class="chip" onClick=${() => pickSugg(t)}><${CatGlyph} id=${t.splits?.[0]?.cat} box=${24} s=${14} /> ${t.name}</button>`)}</div>`}
    ${mode !== "transfer" && html`<div class="fcard">
      <div class="frow"><span class="fic p-butter"><${Ic} n="tag" s=${18} /></span><label class="fl" for="op-name">Libellé</label><input id="op-name" class="fin" value=${f.name} onInput=${e => onName(e.target.value)} placeholder=${mode === "transfer" ? "Virement" : "Monoprix, loyer…"} autocomplete="off" /></div>
      ${!f.split && html`<${CatRow} v=${f.cat} set=${v => mode === "income" ? setIncCat(v) : set("cat", v)} income=${mode === "income"} />`}
      ${!f.split && mode === "income" && f.cat && cat(f.cat)?.type !== "rev" && (o => { const m = incMode(f.opt), nm = o ? o.l && budgetOf(o.l) ? budgetOf(o.l).name : catName(f.cat) : null, pick = v => setF(x => ({...x, mt: true, opt: {...x.opt, ...modeOpt(v)}}));
        const opt = (v, t, sub, dis) => html`<button type="button" class=${"fmode-o" + (m === v ? " on" : "")} aria-pressed=${m === v ? "true" : "false"} disabled=${dis} onClick=${() => pick(v)}><span class="fmode-r" aria-hidden="true"></span><span class="fmode-t"><b>${t}</b><span>${sub}</span></span></button>`;
        return html`<div class="fmode" role="group" aria-label="Ce que ce revenu fait au budget"><span class="fmode-q">${nm ? "Pour le budget " + nm + ", ce revenu…" : "Ce revenu…"}</span>
          ${opt("inc", "Reste un revenu", "Le budget ne bouge pas.")}
          ${opt("refund", "Rembourse une dépense", "Déduit de ce qui a été dépensé en " + catName(f.cat) + ".")}
          ${opt("feed", "Alimente le budget", o ? "Ajouté au budget " + nm + ", comme un virement reçu." : "Aucun budget pour cette catégorie sur ce compte.", !o && m !== "feed")}</div>
          ${m !== "inc" && o && total > 0 && fresh && html`<div class="ffx"><span class="grow" style="min-width:0"><span class="ffx-k">${o.nm} · il reste</span><b class="amt">${fmt0(o.x.rest)} → ${fmt0(r2(o.x.rest + total))}</b></span><span class="ffx-p p-mint">+${fmt0(total)}</span></div>`}`; })(fxOf(f.account, f.cat))}
      ${!f.split && mode !== "transfer" && (bs => bs.length > 1 && html`<select aria-label="Budget concerné" value=${f.opt?.bdg || ""} onChange=${e => set("opt", {...f.opt, bdg: e.target.value || null})} class="fsel"><option value="">Budget : tous ceux de cette catégorie</option>${bs.map(b => html`<option value=${b.id}>Budget : ${b.name}</option>`)}</select>`)(budgetsFor(f.account, f.cat))}
      ${!f.split && mode !== "transfer" && f.cat && (par => { const ks = budKids(par); return ks.length > 0 && html`<div class="fkids pc p-sky" role="group" aria-label=${kidQ(par)}><span class="fkq">${kidQ(par)}</span>
        <span class="fkch">${ks.map(k => html`<button type="button" class=${"chip-k" + (f.cat === k.id ? " on" : "")} aria-pressed=${f.cat === k.id ? "true" : "false"} onClick=${() => set("cat", k.id)}><${CatGlyph} id=${k.id} box=${28} s=${15} />${k.name}</button>`)}</span>
        <span class="fkh">${f.cat === par ? "Sans choix, elle ne compte dans aucune de ces enveloppes." : "Elle ne comptera que dans " + catName(par) + " › " + catName(f.cat) + "."}</span></div>`; })(cat(f.cat)?.parent || f.cat)}
      <div class="frow"><span class="fic p-sky"><${Ic} n="wallet" s=${18} /></span><label class="fl" for="op-acc">Compte</label><${AccSelect} id="op-acc" v=${f.account} set=${v => set("account", v)} /></div>
      ${!isSch && html`<div class="frow"><span class="fic p-lilac"><${Ic} n="cal" s=${18} /></span><label class="fl" for="op-date">Date</label><input id="op-date" ref=${dRef} class="fin" type="date" value=${f.date} onInput=${e => set("date", e.target.value)} onChange=${e => e.target.value && set("date", e.target.value)} /></div>`}
    </div>`}
    ${mode === "transfer" && html`<div class="fcard">
      <div class="frow"><span class="fic p-butter"><${Ic} n="tag" s=${18} /></span><label class="fl" for="op-name">Libellé</label><input id="op-name" class="fin" value=${f.name} onInput=${e => onName(e.target.value)} placeholder=${mode === "transfer" ? "Virement" : "Monoprix, loyer…"} autocomplete="off" /></div>
      ${!isSch && html`<div class="frow"><span class="fic p-lilac"><${Ic} n="cal" s=${18} /></span><label class="fl" for="op-date">Date</label><input id="op-date" ref=${dRef} class="fin" type="date" value=${f.date} onInput=${e => set("date", e.target.value)} onChange=${e => e.target.value && set("date", e.target.value)} /></div>`}
    </div>
    <span class="fside">Au départ</span>
    <div class="fcard">
      <div class="frow"><span class="fic p-sky"><${Ic} n="wallet" s=${18} /></span><label class="fl" for="op-acc">Compte</label><${AccSelect} id="op-acc" v=${f.account} set=${v => set("account", v)} /></div>
      <${CatRow} v=${f.cat} set=${setCat} income=${false} label="Catégorie" clear />
      ${trFx(f.account, f.cat, -total)}
    </div>
    <span class="farr" aria-hidden="true"><${Ic} n="down" s=${18} w=${2.2} /></span>
    <span class="fside">À l'arrivée</span>
    <div class="fcard">
      <div class="frow"><span class="fic p-sky"><${Ic} n="swap" s=${18} /></span><label class="fl" for="op-to">Compte</label><${AccSelect} id="op-to" v=${f.to} set=${v => set("to", v)} none="Choisir…" exclude=${f.account} /></div>
      ${A().acc[f.to]?.type !== "pret" && !f.arrOn && html`<${CatRow} id="op-cat2" v=${f.cat2} set=${v => setF(x => ({...x, cat2: v, c2t: true}))} income=${false} label="Catégorie" clear />`}
      ${A().acc[f.to]?.type !== "pret" && !f.arrOn && trFx(f.to, f.cat2, total)}
      ${A().acc[f.to]?.type !== "pret" && f.arrOn && (ps => { const sum = r2(ps.reduce((a, x) => a + x.amount, 0)), left = r2((total || 0) - sum), ok = Math.abs(left) < 0.005 && total > 0;
        return html`<div class="fpart-h"><span>Réparti entre ${f.arr.length} budgets</span><span class=${"fpill " + (ok ? "ok" : "bad")}>${ok ? "Tout est réparti" : left > 0 ? "Reste " + fmt(left) : fmt(-left) + " de trop"}</span></div>
        ${f.arr.map((p, i) => html`<div class="fpart">
          <${CatRow} id=${"op-arr" + i} v=${p.cat} set=${v => setArr(i, {cat: v})} income=${false} label=${"Budget " + (i + 1)} />
          <div class="fpart-a"><span class="grow fpart-fx">${(o => o && ps[i].amount > 0 && fresh ? "il reste " + fmt0(o.x.rest) + " → " + fmt0(r2(o.x.rest + ps[i].amount)) : p.cat ? "" : "Choisis un budget")(fxOf(f.to, p.cat))}</span>
            <input class="fpart-in" inputmode="decimal" aria-label=${"Montant pour " + (p.cat ? catName(p.cat) : "le budget " + (i + 1))} value=${p.amt} placeholder=${i === f.arr.length - 1 && total > 0 ? amtStr(Math.max(0, ps[i].amount)) : "0"} onInput=${e => setArr(i, {amt: e.target.value})} />
            ${f.arr.length > 2 && html`<button type="button" class="ibtn plain" aria-label=${"Retirer le budget " + (i + 1)} onClick=${() => setF(x => ({...x, arr: x.arr.filter((_, j) => j !== i)}))}><${Ic} n="x" s=${16} /></button>`}</div></div>`)}
        <button type="button" class="frow frow-btn fpart-add" onClick=${() => setF(x => ({...x, arr: [...x.arr.map((p, j) => j === x.arr.length - 1 && !String(p.amt || "").trim() && total > 0 ? {...p, amt: amtStr(Math.max(0, r2(total - x.arr.slice(0, -1).reduce((a, q) => a + (calc(q.amt) || 0), 0))))} : p), {cat: null, amt: ""}]}))}><span class="fic fpart-plus"><${Ic} n="plus" s=${16} /></span><span class="fl" style="color:var(--ink);font-weight:600">Ajouter un budget</span></button>`; })(arrParts())}
    </div>
    ${A().acc[f.to]?.type !== "pret" && f.to && html`<button type="button" class="link flink" onClick=${() => f.arrOn ? arrOff() : arrOn()}><${Ic} n="split" s=${16} />${f.arrOn ? "Une seule catégorie à l'arrivée" : "Répartir entre plusieurs budgets"}</button>`}
    <p class="help fside-h">${base && !base.virtual ? "Une catégorie de chaque côté : l'argent passe d'un budget à l'autre, sans compter comme une dépense." : f.arrOn ? "Chaque budget reçoit sa part. La dernière part vide prend ce qui reste." : "La catégorie d'arrivée reprend celle du départ. Change-la pour faire passer l'argent d'un budget à l'autre."}</p>`}
    ${mode !== "transfer" && !f.split && html`<button type="button" class="link flink" onClick=${startSplit}><${Ic} n="split" s=${16} />Répartir sur plusieurs catégories</button>`}
    ${mode !== "transfer" && f.split && html`<div class="field"><span class="lb fvent-h">Ventilation<span class=${"pill " + (Math.abs(splitSum - (total || 0)) < 0.005 ? "ok" : "bad")}>${Math.abs(splitSum - (total || 0)) < 0.005 ? "Équilibrée" : "Reste " + fmt((total || 0) - splitSum)}</span></span>
          ${f.splits.map((s, i) => html`<div class="split">
            ${s.tr ? html`<div style="display:flex;flex-direction:column;gap:2px;min-width:0"><select aria-label="Virement vers" value=${s.to} onChange=${e => { const n = [...f.splits]; n[i] = {...s, to: e.target.value}; set("splits", n); }}><option value="">Virement vers…</option>${accList().filter(a => a.id !== f.account).map(a => html`<option value=${a.id}>${a.name}</option>`)}</select>
              <span class="fpc-row"><button type="button" class=${"fpchip" + (s.cat ? "" : " none") + (s.co ? " on" : "")} aria-expanded=${s.co ? "true" : "false"} aria-label=${s.cat ? "Catégorie de la part : " + catName(s.cat) : "Choisir une catégorie pour cette part"} onClick=${() => { const n = [...f.splits]; n[i] = {...s, co: !s.co}; set("splits", n); }}>${s.cat ? html`<${CatGlyph} id=${s.cat} box=${26} s=${14} /><span class="fpchip-t">${catName(s.cat)}</span>` : html`<${Ic} n="plus" s=${14} /><span class="fpchip-t">Catégorie</span>`}<span class="fpchip-c" aria-hidden="true">›</span></button>${s.memo && html`<span class="t2 fpc-memo">${s.memo}</span>`}</span></div>` : html`<div style="display:flex;flex-direction:column;gap:2px;min-width:0"><${CatField} v=${s.cat} set=${v => { const n = [...f.splits]; n[i] = {...s, cat: v}; set("splits", n); }} income=${mode === "income"} />${s.memo && html`<span class="t2" style="font-size:12px;padding-left:6px">${s.memo}</span>`}
              ${mode === "income" && s.cat && cat(s.cat)?.type !== "rev" && !String(s.amt || "").trim().startsWith("-") && html`<select class=${"fmode-s m-" + incMode(s)} aria-label=${"Ce que la part " + catName(s.cat) + " fait au budget"} value=${incMode(s)} onChange=${e => { const n = [...f.splits]; n[i] = {...s, ...modeOpt(e.target.value)}; set("splits", n); }}><option value="inc">Reste un revenu</option><option value="refund">Rembourse une dépense</option><option value="feed">Alimente le budget</option></select>`}</div>`}
            ${html`<button type="button" class="ibtn plain" aria-label="Inverser le signe de la part" title="Part en négatif" style=${"font-weight:700;font-size:17px" + (String(s.amt).trim().startsWith("-") ? ";color:var(--neg)" : "")} onClick=${() => { const n = [...f.splits], v = String(s.amt || "").trim(); n[i] = {...s, amt: v.startsWith("-") ? v.slice(1) : "-" + v}; set("splits", n); }}>±</button>`}
            <input inputmode="decimal" value=${s.amt} placeholder="0,00" aria-label="Montant de la part" onInput=${e => { const n = [...f.splits]; n[i] = {...s, amt: e.target.value}; set("splits", n); }} style="text-align:right" />
            <button type="button" class="ibtn plain" aria-label="Retirer la part" onClick=${() => { const n = f.splits.filter((_, j) => j !== i); if (n.length <= 1 && !hfP.length) setF(x => ({...x, split: false, cat: n[0]?.cat || x.cat, opt: n[0] ? {bm: n[0].bm || 0, nobud: !!n[0].nobud, refund: !!n[0].refund, feed: !!n[0].feed, noRep: !!n[0].noRep} : x.opt, splits: n})); else set("splits", n); }}><${Ic} n="x" s=${16} /></button>
          </div>
          ${s.tr && s.co && html`<div class="fpgrid"><${CatGrid} v=${s.cat} income=${mode === "income"} onPick=${x => { const n = [...f.splits]; n[i] = {...s, cat: x, co: false, bdg: null}; set("splits", n); }} /><p class="help" style="margin:0">Avec une catégorie, la part compte dans cette catégorie sur le compte ${accName(f.account)}, comme dans iCompta. Sans catégorie, c'est un simple virement.</p></div>`}
          ${!s.tr && (f.more || s.so) && html`<button type="button" class="link" style="align-self:flex-start;font-size:13px;margin-top:-6px" onClick=${() => { const n = [...f.splits]; n[i] = {...s, so: !s.so}; set("splits", n); }}>${s.so ? "Masquer les options" : "Options de la part" + (s.bm || s.nobud || s.refund || s.noRep ? " (modifiées)" : "")}</button>`}
          ${s.so && html`<div style="padding:10px;border-radius:14px;background:var(--surface2)"><${Field} label="Note" id=${"sm" + i}><input id=${"sm" + i} value=${s.memo} onInput=${e => { const n = [...f.splits]; n[i] = {...s, memo: e.target.value}; set("splits", n); }} /></${Field}><${SplitOpts} o=${s} set=${o => { const n = [...f.splits]; n[i] = {...s, ...o}; set("splits", n); }} income=${mode === "income"} /></div>`}`)}
          ${!base?.h50 && html`<div style="display:flex;justify-content:space-between;align-items:center">
            <span style="display:flex;gap:14px;flex-wrap:wrap"><button type="button" class="link" onClick=${() => set("splits", [...f.splits, {cat: null, to: "", amt: total > 0 ? amtStr(Math.max(0, total - splitSum)) : "", memo: ""}])}>+ Ajouter une part</button>
            <button type="button" class="link" onClick=${() => set("splits", [...f.splits, {cat: null, to: "", tr: true, amt: total > 0 ? amtStr(Math.max(0, total - splitSum)) : "", memo: ""}])}>+ Ajouter un virement</button></span>
          </div>`}
          ${hfP.length > 0 && html`<${HalfBlock} parts=${hfP} date=${base?.h50k ? base.h50k + "-01" : f.date} onCat=${(p, c) => setHfOv(o => ({...o, [p.hf + ":" + p.hi]: c}))} />`}</div>`}
    <div class="fhead">${isSch ? "Quand" : "Options"}</div>
    <div class="fcard fopts">
    ${isSch ? html`
      <div class="frow" style="padding:0"><span class="fic p-lilac"><${Ic} n="cal" s=${18} /></span><label class="fl" for="op-date">Prochaine fois</label><input id="op-date" ref=${dRef} class="fin" type="date" value=${f.date} onInput=${e => set("date", e.target.value)} onChange=${e => e.target.value && set("date", e.target.value)} /></div>
      ${(fk => html`<div class="fchips" role="group" aria-label="Rythme">${SCH_FREQS.map(([k, l, fr]) => html`<button type="button" class=${"chip-s" + (fk === k ? " on" : "")} aria-pressed=${fk === k} onClick=${() => k === "o" ? set("fother", true) : setF(y => ({...y, freq: fr, fother: false}))}>${l}</button>`)}</div>
      ${fk === "o" && html`<div class="grid2">
        <${Field} label="Tous les" id="op-fn"><input id="op-fn" type="number" min="1" inputmode="numeric" value=${f.freq.n} onInput=${e => set("freq", {...f.freq, n: e.target.value})} /></${Field}>
        <${Field} label="Unité" id="op-fu"><select id="op-fu" value=${f.freq.u} onChange=${e => set("freq", {...f.freq, u: e.target.value})}><option value="d">jours</option><option value="w">semaines</option><option value="m">mois</option><option value="y">ans</option></select></${Field}>
      </div>`}`)(f.fother ? "o" : (SCH_FREQS.find(([k, l, fr]) => fr && Number(f.freq.n) === fr.n && f.freq.u === fr.u) || ["o"])[0])}
      ${f.freq.u === "m" && html`<div class="offm p-mint">
        <div style="display:flex;justify-content:space-between;align-items:baseline"><span class="t1">Sauf en</span>${f.offM.length > 0 && Number(f.freq.n) === 1 && html`<span class="offm-n">${12 - f.offM.length} mois sur 12</span>`}</div>
        <div class="offm-g" role="group" aria-label="Mois sans prélèvement">${MOIS_C.map((m, i) => { const on = f.offM.includes(i + 1); return html`<button type="button" class=${on ? "on" : ""} aria-pressed=${on} aria-label=${(on ? "Ne plus sauter " : "Sauter ") + MOIS_L[i]} onClick=${() => on ? set("offM", f.offM.filter(x => x !== i + 1)) : f.offM.length < 11 && set("offM", [...f.offM, i + 1].sort((a, b) => a - b))}>${m}</button>`; })}</div>
        <div class="offm-h">${f.offM.length ? "Pas de prélèvement en " + monthsList(f.offM) + ", chaque année." : "Touche un mois pour le sauter, chaque année."}</div>
      </div>`}`
    : html`
      ${!occ && html`<${Toggle} on=${f.st === "pointee" || f.st === "verrouillee"} set=${v => set("st", v ? "pointee" : "saisie")} label="Déjà passée à la banque" sub=${f.st === "pointee" || f.st === "verrouillee" ? "Comptée dans le solde validé" : f.st === "prevue" ? "Prévue : rien n'est encore débité" : "Comptée dans le solde validé une fois cochée"} />`}
      ${!isSch && !occ && mode !== "transfer" && isJointAcc(f.account) && html`<${Toggle} on=${!!f.half} set=${v => set("half", v)} label=${mode === "income" ? "Partage 50/50" : "Remboursement 50/50"} sub=${f.half ? (mode === "income" ? `Chaque moitié vient en moins : dans « Virement au ${accName(halfJoint())} (50/50) » depuis ton ${accName(halfFrom())} et dans « ${halfLine()} », le ${dayShort1(halfDate(ym(f.date))).replace(/\.$/, "")}. Si c'est plus que les dépenses du mois, le reste est reporté sur le mois suivant.` : `Sa part s'ajoute à « Virement au ${accName(halfJoint())} (50/50) » depuis ton ${accName(halfFrom())} et à « ${halfLine()} », le ${dayShort1(halfDate(ym(f.date))).replace(/\.$/, "")}.`) : null} />
        ${f.half && html`<${HalfCatPick} inc=${mode === "income"} hc=${f.hc} set=${v => set("hc", v)} parts=${f.split ? f.splits.map((x, i) => ({i, cat: x.cat || null, tr: x.tr, v: calc(x.amt) || 0, label: (x.cat ? catName(x.cat) : "Part " + (i + 1)) + " · " + fmt(calc(x.amt) || 0)})).filter(x => !x.tr && x.v > 0) : [{i: 0, cat: f.cat || null}]} />`}`}
      ${!occ && !(base && (base.kind || base.sch || base.h50k)) && prSchOk(f.account, mode === "transfer" ? f.to : null) && html`<${Toggle} on=${!!f.prorata} set=${v => set("prorata", v)} label="Au prorata des salaires" sub=${f.prorata && f.rep ? "Comptée chaque mois, comme une échéance au prorata." : f.prorata ? `Une fois, dans ton virement au ${accName(halfJoint())} et la ligne ${(PR().name || "").trim() || "de l'autre personne"} ${(k => "de " + MOIS[Number(k.slice(5)) - 1])(prTxMonth(f.date || today()))}${mode === "income" || (mode === "transfer" && prAccs().has(f.to)) ? " : elle réduit le total, ce qui dépasse est reporté sur le mois suivant" : ""}.` : "Partager cette opération au prorata de vos salaires"} />`}
      ${!base && !occ && html`<${Toggle} on=${f.rep} set=${v => set("rep", v)} label="Répéter" sub=${f.rep ? "Devient une échéance prévue, 1re le " + dayShort(f.date) + "." : null} />
        ${f.rep && html`<div class="grid3">
          <${Field} label="Tous les" id="op-rn"><input id="op-rn" type="number" min="1" value=${f.freq.n} onInput=${e => set("freq", {...f.freq, n: e.target.value})} /></${Field}>
          <${Field} label="Unité" id="op-ru"><select id="op-ru" value=${f.freq.u} onChange=${e => set("freq", {...f.freq, u: e.target.value})}><option value="d">jours</option><option value="w">semaines</option><option value="m">mois</option><option value="y">ans</option></select></${Field}>
          <${Field} label="Jusqu'au" id="op-re"><input id="op-re" type="date" value=${f.end} onInput=${e => set("end", e.target.value)} /></${Field}>
        </div>`}`}`}
    </div>
    ${isSch && html`<div class="fhead">Jusqu'à quand</div>
    <div class="fcard fopts">
      ${(uk => html`<div class="fchips" role="group" aria-label="Jusqu'à quand">${[["none", "Sans fin"], ["date", "Jusqu'au…"], ["n", "Un nombre de fois"]].map(([k, l]) => html`<button type="button" class=${"chip-s" + (uk === k ? " on" : "")} aria-pressed=${uk === k} onClick=${() => setF(y => ({...y, until: k, ...(k === "none" ? {end: "", left: ""} : k === "date" ? {left: ""} : {end: ""})}))}>${l}</button>`)}</div>
      ${uk === "date" && html`<${Field} label="Dernière fois le" id="op-end"><input id="op-end" ref=${eRef} type="date" value=${f.end || ""} onInput=${e => set("end", e.target.value)} /></${Field}>`}
      ${uk === "n" && html`<${Field} label="Encore combien de fois ?" id="op-left"><input id="op-left" type="number" min="0" inputmode="numeric" placeholder="par exemple 6" value=${f.left} onInput=${e => set("left", e.target.value)} /></${Field}>`}`)(f.until || (f.end ? "date" : String(f.left ?? "").trim() !== "" ? "n" : "none"))}
      ${prSchOk(f.account, mode === "transfer" ? f.to : null) && html`<${Toggle} on=${!!f.prorata} set=${v => set("prorata", v)} label="Au prorata des salaires" sub=${f.prorata ? `Comptée chaque mois dans ton virement au ${accName(halfJoint())} et la ligne ${(PR().name || "").trim() || "de l'autre personne"} (${Math.round(prRatio(ym(today())) * 100)} / ${100 - Math.round(prRatio(ym(today())) * 100)})` : "Partager cette échéance au prorata de vos salaires"} />`}
    </div>`}
    <button type="button" class="link flink" onClick=${() => set("more", !f.more)}>${isSch ? (f.more ? "Moins de réglages" : html`<span style="display:flex;flex-direction:column;align-items:flex-start;text-align:left">Plus de réglages<span class="flink-s">passer automatiquement, suspendre, budget, note…</span></span>`) : f.more ? "Moins d'options" : "Plus d'options"}</button>
    ${f.more && html`<div class="fcard fmore">
      ${isSch && html`<${Toggle} on=${f.auto} set=${v => set("auto", v)} label="Passer automatiquement" sub="L'opération est créée le jour de l'échéance, sans attendre ta validation." />
      ${base && html`<${Toggle} on=${f.paused} set=${v => set("paused", v)} label="Suspendre" sub="Plus d'occurrences prévues tant que c'est activé." />`}`}
      ${!isSch && html`      ${html`<${Field} label=${mode === "transfer" ? "Statut côté " + accName(f.account) : "Statut"}><${Seg} v=${f.st === "verrouillee" ? "pointee" : f.st} set=${v => set("st", v)} opts=${[["prevue","Prévue"], ["saisie","Créée"], ...(f.st === "importee" ? [["importee","Importée"]] : []), ["pointee","Validée"],["annulee","Annulée"]]} /></${Field}>`}
      ${mode === "transfer" && f.to && html`<${Field} label=${"Statut côté " + accName(f.to)}><${Seg} v=${f.st2 === "verrouillee" ? "pointee" : f.st2} set=${v => set("st2", v)} opts=${[["prevue","Prévue"],["saisie","Créée"],["pointee","Validée"]]} /></${Field}>`}`}
      <${Field} label="Note" id="op-com"><textarea id="op-com" value=${f.comment} onInput=${e => set("comment", e.target.value)} placeholder="Facultatif"></textarea></${Field}>
      ${!isSch && (A().acc[f.account]?.type === "carte" || f.vdate) && html`<${Field} label="Date de débit (carte)" id="op-vd" help="Elle décide sur quel débit de la carte l'achat tombe."><input id="op-vd" type="date" value=${f.vdate || f.date} onInput=${e => set("vdate", e.target.value)} /></${Field}>`}
      ${mode !== "transfer" && !f.split && html`<${SplitOpts} o=${f.opt} set=${o => set("opt", o)} income=${mode === "income"} />`}
    </div>`}
    </fieldset>
    ${err && html`<div class="banner" role="alert" style="background:color-mix(in srgb,var(--neg) 14%,var(--surface))">${err}</div>`}
    ${!locked && (fut ? html`<button class="btn pri" onClick=${() => save(true)}>Enregistrer pour cette fois</button>
      <button class="btn" onClick=${editAll}>Modifier toute l'échéance</button>
      <button class="btn" onClick=${() => save()}>Déjà payée : valider maintenant</button>` : html`<button class="btn pri" onClick=${() => save()}>${occ && cgIds.length ? "Valider et passer " + cgIds.length + (cgIds.length > 1 ? " achats" : " achat") + " au " + dayShort(cg.next) : occ ? (occ.kind === "card" ? "Valider le débit" : "Valider l'échéance") : "Enregistrer"}</button>`)}
    ${occ && html`<button class="btn" onClick=${() => { skipOcc(occ); close(); toast("Échéance ignorée"); }}>Ignorer cette fois</button>`}
    ${occ && occ.kind === "sch" && !fut && html`<button class="btn" onClick=${() => save(true)}>Modifier cette fois, sans valider</button>`}
    ${occ && occ.kind === "sch" && !fut && html`<button class="btn" onClick=${editAll}>Modifier toute l'échéance</button>`}
    ${fz && html`<button class="btn" onClick=${() => { close(); setTimeout(() => SHEET.open(fz.g ? {type: "fuse", gid: fz.g.id, acc: fz.a, date: base.date} : {type: "fuse", acc: fz.a, date: base.date, ids0: [base.id]}), 30); }}><${Ic} n="layers" s=${18} />${fz.g ? "Fusionnée dans « " + grpName(fz.g, fz.a) + " »" : "Fusionner avec d'autres opérations"}</button>`}
    ${base && !base.virtual && !locked && html`<button class="btn danger" onClick=${remove}><${Ic} n="trash" s=${18} />Supprimer</button>`}
  </${Sheet}>`;
}

function CatPick({v, income, onPick, close}) {
  return html`<${Sheet} title="Catégorie" close=${close}>
    <${CatGrid} v=${v} income=${income} onPick=${id => { onPick(id); close(); }} />
    <button class="link" onClick=${() => { close(); setTimeout(() => NAV.push({v:"cats"}), 30); }}>Gérer les catégories</button>
  </${Sheet}>`;
}

/* ============ Compte : édition ============ */
function debitDates(day, n = 3) { const t = today(), d0 = Number(day) || 4, out = []; let k = ym(t); for (let g = 0; out.length < n && g < 24; g++, k = ymAdd(k, 1)) { const [y, m] = k.split("-").map(Number); const d = `${k}-${pad(Math.min(d0, dim(y, m)))}`; if (d >= t) out.push(d); } return out; }
/* ============ v98 : création pas à pas (maquette C) ============
   Un compte : 1 le type, 2 le nom et la couleur, puis une ou deux étapes selon le type.
   Le solde est celui de la date que tu choisis (Aujourd'hui, fin du mois dernier ou une autre date) : Pécule garde cette date (a.balDate)
   et part de ce montant à cette date. Rien n'est réglé à ta place : chaque option se choisit d'un toucher. */
const ACC_KINDS = [
  {k: "courant", t: "Compte courant", s: "le quotidien", ic: "bank", fam: "sky", col: "#2F6FED", tt: "Nouveau compte", ph: "Compte courant"},
  {k: "carte", t: "Carte", s: "différé ou immédiat", ic: "card", fam: "peach", col: "#F2643D", tt: "Nouvelle carte", ph: "Carte perso"},
  {k: "epargne", t: "Épargne", s: "livret, PEL…", ic: "leaf", fam: "lilac", col: "#7B61FF", tt: "Nouveau livret", ph: "Livret A"},
  {k: "especes", t: "Espèces", s: "porte-monnaie", ic: "cash", fam: "mint", col: "#13A38A", tt: "Nouveau porte-monnaie", ph: "Espèces"},
  {k: "pret", t: "Prêt", s: "immobilier, auto", ic: "home", fam: "rose", col: "#E3579A", tt: "Nouveau prêt", ph: "Prêt immobilier"},
  {k: "joint", t: "Compte joint", s: "à deux", ic: "people", fam: "butter", col: "#C9A227", tt: "Nouveau compte joint", ph: "Compte joint"}];
const WZ_COLS = ["#2F6FED", "#13A38A", "#E3579A", "#C9A227", "#3BA55C", "#7B61FF", "#F2643D", "#0EA5C6"];
const ACC_EMO = {courant: "🏦", carte: "💳", epargne: "🌱", especes: "💶", pret: "🏠", joint: "👥"};
const WIc = ({k, s = 18}) => I[k] ? html`<${Ic} n=${k} s=${s} />` : html`<${IcSvg} k=${k} s=${s} />`;
const WzDots = ({i, n}) => html`<div class="wz-dots" role="img" aria-label=${"Étape " + (i + 1) + " sur " + n}>${Array.from({length: n}, (_, k) => html`<i class=${(k <= i ? "on" : "") + (k === i ? " cur" : "")}></i>`)}</div>`;
const WzQ = ({k, q, sub}) => html`<div><div class="wiz-k">${k}</div><h2 class="wiz-q">${q}</h2>${sub && html`<p class="wz-sub">${sub}</p>`}</div>`;
const WzSec = ({t, r, children}) => html`<div class="wz-sec"><div class="qk-h"><span>${t}</span>${r && html`<span>${r}</span>`}</div>${children}</div>`;
const WzChips = ({fam, opts, v, set, label}) => html`<div class=${"qk-row wz-o p-" + fam} role="group" aria-label=${label}>${opts.map(([k, l, ic]) => html`<button type="button" class=${"chip" + (v === k ? " on" : "")} aria-pressed=${v === k ? "true" : "false"} onClick=${() => set(k)}>${ic ? html`<${WIc} k=${ic} s=${16} />` : ""}${l}</button>`)}</div>`;
const WzAmt = ({id, fam, label, sub, v, set, ph = "0,00"}) => html`<div class=${"qk-amt p-" + fam}><span class="qk-al"><label for=${id}>${label}</label><span>${sub}</span></span><input id=${id} inputmode="decimal" placeholder=${ph} value=${v} onInput=${e => set(e.target.value)} autocomplete="off" /><span class="qk-eur" aria-hidden="true">€</span></div>`;
/* pastilles « Aucun / montants / Autre… » : la valeur est un nombre, 0 (aucun) ou "o" (montant libre, écrit dans le champ qui s'ouvre) */
const WzPick = ({fam, label, opts, v, set, txt, setTxt, unit = "€", ph = "Montant", id}) => html`<${WzChips} fam=${fam} label=${label} v=${v} set=${set} opts=${opts} />
  ${v === "o" && html`<div class="wz-unit"><input id=${id} class="qk-in" inputmode="decimal" aria-label=${label} placeholder=${ph} value=${txt} onInput=${e => setTxt(e.target.value)} autocomplete="off" /><span>${unit}</span></div>`}`;
const pickV = (v, t) => { if (v === "o") { const x = calc(t || ""); return isNaN(x) || !x ? null : r2(Math.abs(x)); } return v ? Number(v) : null; };
const prevEom = () => eom(ymAdd(ym(today()), -1));
/* La date du solde : Aujourd'hui, fin du mois dernier ou une autre date */
function WzDate({v, set, fam, label = "À quelle date ?"}) {
  const t = today(), pe = prevEom(), [oth, setOth] = useState(() => !!v && v !== t && v !== pe);
  const pick = d => { setOth(false); set(d); };
  const on = d => !oth && v === d;
  return html`<${WzSec} t=${label} r="celle que tu choisis">
    <div class=${"qk-row wz-o p-" + fam} role="group" aria-label="Date du solde">
      ${[[t, "Aujourd'hui"], [pe, "Fin " + MOIS_L[Number(pe.slice(5, 7)) - 1]]].map(([d, l]) => html`<button type="button" class=${"chip" + (on(d) ? " on" : "")} aria-pressed=${on(d) ? "true" : "false"} onClick=${() => pick(d)}><${Ic} n="cal" s=${16} />${l}</button>`)}
      <button type="button" class=${"chip" + (oth ? " on" : "")} aria-pressed=${oth ? "true" : "false"} onClick=${() => setOth(true)}><${Ic} n="cal" s=${16} />${oth && v ? "Le " + dayShort1(v) + (v.slice(0, 4) !== t.slice(0, 4) ? " " + v.slice(0, 4) : "") : "Autre date…"}</button></div>
    ${oth && html`<input type="date" class="qk-in" aria-label="Date du solde" value=${v || ""} onInput=${e => e.target.value && set(e.target.value)} onChange=${e => e.target.value && set(e.target.value)} />`}</${WzSec}>`;
}
const WzPoche = ({fam, ic, name, sub, amt}) => html`<div class=${"apoche p-" + fam}><div class="arow"><span class="aic"><${WIc} k=${ic} s=${18} /></span><span class="grow"><span class="t1">${name}</span><span class="t2">${sub}</span></span><span class="amt">${amt}</span></div></div>`;
const WzCardIn = ({acc, name, sub, amt}) => acc ? html`<div class=${"apoche p-" + accFam(acc)}><div class="arow"><span class="aic"><${WIc} k=${accGlyph(acc)} s=${18} /></span><span class="grow"><span class="t1">${acc.name}</span></span></div>
  <div class="akids"><div class="arow"><${Ic} n="card" s=${18} /><span class="grow"><span class="t1">${name}</span><span class="t2">${sub}</span></span><span class="amt">${amt}</span></div></div></div>` : null;
const WzAp = ({ecran = "Comptes", children}) => html`<div class="wz-ap"><span>Aperçu : comme sur l'écran ${ecran}</span>${children}</div>`;
const wzTop = () => setTimeout(() => document.querySelector(".wz")?.scrollTo(0, 0), 0);
const nextDay5 = () => { const t = today(); let d = ym(t) + "-05"; if (d < t) d = ymAdd(ym(t), 1) + "-05"; return d; };

function AccWizard({pre, close}) {
  const t = today(), accs = accList();
  const payers = accs.filter(a => !["carte", "pret"].includes(a.type));
  const deb0 = payers.find(a => a.type === "courant" && inCash(a)) || payers[0];
  const kind0 = pre?.type && ACC_KINDS.some(x => x.k === pre.type) ? pre.type : null;
  const dd0 = Number(pre?.debitDay) || 4;
  const [f, setF] = useState(() => ({kind: kind0, name: pre?.name || "", color: null, amt: pre?.initial ? amtStr(Math.abs(pre.initial)) : "", neg: (pre?.initial || 0) < 0 && !["carte", "pret"].includes(pre?.type), date: t,
    od: 0, odT: "", deb: "diff", linked: pre?.linked || deb0?.id || "", dd: [1, 4, 5, 8, 10].includes(dd0) ? dd0 : "o", ddT: String(dd0), cd: 0, cdT: "", lim: 0, limT: "",
    rate: "", intFreq: "y", cap: 0, capT: "", goal: 0, goalT: "", cashSug: true, partner: "", share: "prorata",
    pay: "", from: deb0?.id || "", first: nextDay5(), lrate: "", ins: "", n: "", calcOn: false}));
  const set = o => setF(x => ({...x, ...o}));
  const [st, setSt] = useState(kind0 ? 1 : 0), [err, setErr] = useState("");
  const K = f.kind, KD = ACC_KINDS.find(x => x.k === K), fam = KD?.fam || "sky";
  const steps = !K ? ["type", "name", "x"] : K === "carte" ? ["type", "name", "deb", f.deb === "imm" ? "imm" : "diff"] : K === "joint" ? ["type", "name", "who", "bal"] : K === "pret" ? ["type", "name", "loan1", "loan2"] : K === "epargne" ? ["type", "name", "sav"] : K === "especes" ? ["type", "name", "cash"] : ["type", "name", "bal"];
  const S0 = steps[st], last = st === steps.length - 1;
  const col = f.color || KD?.col || COLORS[1], cfam = accFam({color: col}), nm = f.name.trim() || KD?.ph || "";
  const v = calc(f.amt || "0"), vv = isNaN(v) ? 0 : Math.abs(v);
  const L = A().acc[f.linked];
  const ddN = f.dd === "o" ? Math.min(31, Math.max(1, Number(f.ddT) || 4)) : Number(f.dd);
  const cdN = f.cd === "o" ? Math.min(31, Math.max(0, Number(f.cdT) || 0)) : Number(f.cd) || 0;
  const back = () => { setErr(""); if (st) { setSt(st - 1); wzTop(); } else close(); };
  const next = () => {
    setErr("");
    if (S0 === "name" && !f.name.trim()) return setErr("Donne-lui un nom.");
    if (S0 === "deb" && !L) return setErr("Choisis le compte sur lequel la carte est débitée.");
    if (S0 === "loan1") { if (isNaN(v) || !(vv > 0)) return setErr("Indique le capital restant dû."); if (!(calc(f.pay || "0") > 0)) return setErr("Indique la mensualité du prêt, ou calcule-la."); if (!A().acc[f.from]) return setErr("Choisis le compte qui paie le prêt."); }
    setSt(st + 1); wzTop();
  };
  const create = () => {
    setErr("");
    if (isNaN(v)) return setErr("Le montant n'est pas un nombre.");
    const type = K === "joint" ? "courant" : K;
    const a = {k: "acc", id: uid("acc"), name: f.name.trim(), type, emoji: ACC_EMO[K], color: col, initial: r2(vv), balDate: f.date || t, warn: null, inTotal: true, inCash: null, hidden: false, order: Object.keys(A().acc).length, number: null, joint: false, group: null, owner: null, resetDay: 1, website: null, comment: null};
    if (K === "courant" || K === "joint") { a.initial = r2(f.neg ? -vv : vv); a.overdraft = pickV(f.od, f.odT); }
    if (K === "joint") Object.assign(a, {duo: true, partner: f.partner.trim() || null, share: f.share, joint: f.share !== "none"});
    if (K === "carte") { if (!L) return setErr("Choisis le compte sur lequel la carte est débitée.");
      a.linked = L.id; a.balDate = t;
      if (f.deb === "imm") Object.assign(a, {imm: true, initial: 0, debitDay: null, closeDay: 0, initDebit: null, limit: pickV(f.lim, f.limT)});
      else Object.assign(a, {initial: r2(-vv), debitDay: ddN, closeDay: cdN, initDebit: vv > 0.004 ? debitDates(ddN)[0] : null}); }
    if (K === "epargne") { const r = calc(f.rate || ""); a.rates = !isNaN(r) && f.rate.trim() ? [{from: a.balDate, rate: r}] : []; a.rate = a.rates.length ? a.rates[0].rate : null; a.intFreq = f.intFreq; a.intCat = null; a.cap = pickV(f.cap, f.capT); a.goal = pickV(f.goal, f.goalT); }
    if (K === "especes") a.cashSug = !!f.cashSug;
    if (K === "pret") { const pay = calc(f.pay || "0"); if (!(pay > 0)) return setErr("Indique la mensualité du prêt.");
      a.initial = r2(-vv); a.loan = {payment: r2(pay), rate: calc(f.lrate || "0") || 0, ins: calc(f.ins || "0") || 0, from: f.from, first: f.first || nextDay5(), n: Number(f.n) > 0 ? Number(f.n) : null, borrowed: null, catInt: findCat("intérêts d'emprunt"), catIns: findCat("assurance emprunt"), rates: [], pays: [], prorata: false}; }
    Store.put(a); close(); toast(K === "carte" ? "Carte créée" : K === "epargne" ? "Livret créé" : K === "pret" ? "Prêt créé" : "Compte créé");
    if (K === "joint" && f.share === "prorata" && !prOn() && halfJoint() === a.id) setTimeout(() => SHEET.open({type: "jointSetup"}), 80);
  };
  const go = (t1, f1) => html`<button type="button" class="wgo" onClick=${f1}>${t1}</button>`;
  const errB = err && html`<div class="banner" role="alert" style="background:color-mix(in srgb,var(--neg) 14%,var(--surface))">${err}</div>`;
  const solde = (label, sub, ph) => html`<${WzAmt} id="wz-amt" fam=${fam} label=${label} sub=${sub} v=${f.amt} set=${x => set({amt: x})} ph=${ph} />`;
  const date = html`<${WzDate} v=${f.date} set=${d => set({date: d})} fam=${fam} />`;
  let body;
  if (S0 === "type") body = html`<${WzQ} k="Étape 1" q="Quel type de compte ?" />
    <div class="wz-tiles">${ACC_KINDS.map(x => html`<button type="button" class=${"wz-tile p-" + x.fam + (K === x.k ? " on" : "")} aria-pressed=${K === x.k ? "true" : "false"} onClick=${() => { set({kind: x.k, name: !f.name.trim() || ACC_KINDS.some(y => y.ph === f.name) ? x.ph : f.name}); setErr(""); setSt(1); wzTop(); }}><span class="qk-hi"><${WIc} k=${x.ic} s=${20} /></span><span><b>${x.t}</b><br /><span class="s">${x.s}</span></span></button>`)}</div>
    <p class="wz-help">Le nombre d'étapes dépend du type : 3 pour un compte courant, de l'épargne ou des espèces ; 4 pour une carte, un compte joint ou un prêt.</p>`;
  else if (S0 === "name") body = html`<${WzQ} k="Étape 2" q=${K === "carte" ? "Comment s'appelle-t-elle ?" : "Comment s'appelle-t-il ?"} />
    <div class="wz-sec"><label class="qk-h" for="wz-name"><span>Son nom</span></label><input id="wz-name" class="qk-in" value=${f.name} placeholder=${KD.ph} onInput=${e => set({name: e.target.value})} autocomplete="off" /></div>
    <${WzSec} t=${K === "carte" ? "Sa couleur" : "Sa couleur"}><div class="wz-cols" role="group" aria-label="Couleur">${WZ_COLS.map(c => html`<button type="button" class=${col === c ? "on" : ""} aria-label=${"Couleur " + c} aria-pressed=${col === c ? "true" : "false"} style=${"background:" + c} onClick=${() => set({color: c})}></button>`)}</div></${WzSec}>
    <${WzAp}>${K === "carte" ? html`<${WzPoche} fam=${cfam} ic="card" name=${nm} sub="Carte" amt="" />` : html`<${WzPoche} fam=${cfam} ic=${accGlyph({type: K === "joint" ? "courant" : K, joint: K === "joint"})} name=${nm} sub=${KD.t} amt="" />`}</${WzAp}>
    ${errB}${go("Continuer", next)}`;
  else if (S0 === "bal") body = html`<${WzQ} k=${"Étape " + (st + 1)} q="Combien dessus ?" sub="Le solde de ton compte, à la date que tu choisis." />
    ${solde("Solde", "touche − s'il est à découvert", "0,00")}
    <${WzChips} fam=${fam} label="Signe du solde" v=${f.neg ? "-" : "+"} set=${x => set({neg: x === "-"})} opts=${[["+", "+ positif"], ["-", "− à découvert"]]} />
    ${date}
    <${WzSec} t="Découvert autorisé" r="facultatif"><${WzPick} id="wz-od" fam=${fam} label="Découvert autorisé" v=${f.od} set=${x => set({od: x})} txt=${f.odT} setTxt=${x => set({odT: x})} opts=${[[0, "Aucun"], [200, "200 €"], [500, "500 €"], ["o", "Autre…"]]} /></${WzSec}>
    <p class="wz-help">Pécule te prévient quand le solde prévu passe sous cette limite.</p>
    ${errB}${go("Créer le compte", create)}`;
  else if (S0 === "who") body = html`<${WzQ} k="Étape 3" q="Avec qui le partages-tu ?" />
    <div class="wz-sec"><label class="qk-h" for="wz-who"><span>Son prénom</span></label><input id="wz-who" class="qk-in" value=${f.partner} placeholder="Prénom" onInput=${e => set({partner: e.target.value})} autocomplete="off" /></div>
    <${WzSec} t="Comment partagez-vous ?"><div style="display:flex;flex-direction:column;gap:8px" role="group" aria-label="Comment partagez-vous ?">${[["prorata", "Au prorata des salaires", "Chacun verse selon ce qu'il gagne.", "heart"], ["half", "Moitié-moitié", "Chaque dépense cochée 50/50 se rembourse à moitié.", "split"], ["none", "Pas de partage", "Juste un compte à deux.", "bank"]].map(([k, l, s, ic]) => html`<button type="button" class=${"wz-wide p-" + fam + (f.share === k ? " on" : "")} aria-pressed=${f.share === k ? "true" : "false"} onClick=${() => set({share: k})}><span class="qk-hi"><${WIc} k=${ic} s=${22} /></span><span><b>${l}</b><span class="s">${s}</span></span></button>`)}</div></${WzSec}>
    <p class="wz-help">Puis étape 4 : le solde à la date que tu choisis, comme un compte courant.${f.share === "prorata" && !prOn() ? " Pour le prorata, Pécule te demandera ensuite vos salaires." : ""}</p>
    ${errB}${go("Continuer", next)}`;
  else if (S0 === "deb") body = html`<${WzQ} k="Étape 3" q="Quel débit ?" />
    ${[["diff", "Débit différé", "Tes achats du mois passent en une fois, à une date fixe le mois suivant.", "cal", "peach"], ["imm", "Débit immédiat", "Chaque achat passe tout de suite sur le compte, comme une dépense du compte.", "card", "sky"]].map(([k, l, s, ic, fm]) => html`<button type="button" class=${"wz-wide p-" + fm + (f.deb === k ? " on" : "")} aria-pressed=${f.deb === k ? "true" : "false"} onClick=${() => set({deb: k})}><span class="qk-hi"><${WIc} k=${ic} s=${22} /></span><span><b>${l}</b><span class="s">${s}</span></span></button>`)}
    <${WzSec} t="Débitée sur">${payers.length ? html`<${WzChips} fam="sky" label="Débitée sur" v=${f.linked} set=${x => set({linked: x})} opts=${payers.map(a => [a.id, a.name, accGlyph(a)])} />` : html`<p class="wz-help">Crée d'abord le compte sur lequel la carte est débitée.</p>`}</${WzSec}>
    ${errB}${go("Continuer", next)}`;
  else if (S0 === "diff") body = html`<${WzQ} k="Étape 4" q="Quand passe le débit ?" />
    <${WzSec} t="Le débit passe le"><${WzPick} id="wz-dd" fam="lilac" label="Jour du débit" v=${f.dd} set=${x => set({dd: x})} txt=${f.ddT} setTxt=${x => set({ddT: x})} unit="du mois" ph="Jour" opts=${[[1, "1er"], [4, "4"], [5, "5"], [8, "8"], [10, "10"], ["o", "Autre…"]]} /></${WzSec}>
    <${WzSec} t="Achats comptés jusqu'au"><${WzPick} id="wz-cd" fam="lilac" label="Jour d'arrêté" v=${f.cd} set=${x => set({cd: x})} txt=${f.cdT} setTxt=${x => set({cdT: x})} unit="du mois" ph="Jour" opts=${[[0, "fin du mois"], [25, "le 25"], ["o", "Autre jour…"]]} /></${WzSec}>
    ${solde("Déjà payé, pas encore débité", "0 si rien, à ce jour", "0,00")}
    <${WzAp}><${WzCardIn} acc=${L} name=${nm} sub=${"débit différé · le " + dayShort(debitDates(ddN)[0])} amt=${fmt(-vv)} /></${WzAp}>
    ${errB}${go("Créer la carte", create)}`;
  else if (S0 === "imm") body = html`<${WzQ} k="Étape 4" q="C'est presque fini" sub=${"Tes achats avec cette carte vont directement sur " + (L ? "le " + L.name : "son compte") + ". La carte garde la liste de ses achats et le total du mois, sans solde à part."} />
    <${WzSec} t="Plafond de paiement" r="facultatif"><${WzPick} id="wz-lim" fam="peach" label="Plafond de paiement" v=${f.lim} set=${x => set({lim: x})} txt=${f.limT} setTxt=${x => set({limT: x})} opts=${[[0, "Aucun"], [1500, "1 500 €"], [3000, "3 000 €"], ["o", "Autre…"]]} /></${WzSec}>
    <p class="wz-help">Avec un plafond, Pécule te prévient à 80 % sur 30 jours.</p>
    <${WzAp}><${WzCardIn} acc=${L} name=${nm} sub="débit immédiat · ce mois-ci" amt=${fmt(0)} /></${WzAp}>
    ${errB}${go("Créer la carte", create)}`;
  else if (S0 === "sav") body = html`<${WzQ} k="Étape 3" q="Combien dessus ?" />
    ${solde("Solde", "le montant de ton relevé", "0,00")}${date}
    <${WzSec} t="Son taux" r="pour estimer les intérêts"><div class="wz-unit"><input id="wz-rate" class="qk-in" inputmode="decimal" aria-label="Taux" placeholder="ex. 2,4" value=${f.rate} onInput=${e => set({rate: e.target.value})} autocomplete="off" /><span>%</span></div></${WzSec}>
    <${WzSec} t="Intérêts versés"><${WzChips} fam=${fam} label="Intérêts versés" v=${f.intFreq} set=${x => set({intFreq: x})} opts=${[["y", "chaque année"], ["q", "chaque trimestre"], ["m", "chaque mois"]]} /></${WzSec}>
    <${WzSec} t="Plafond" r="facultatif"><${WzPick} id="wz-cap" fam=${fam} label="Plafond" v=${f.cap} set=${x => set({cap: x})} txt=${f.capT} setTxt=${x => set({capT: x})} opts=${[[0, "Aucun"], [22950, "Livret A · 22 950 €"], [12000, "LDDS · 12 000 €"], ["o", "Autre…"]]} /></${WzSec}>
    <${WzSec} t="Objectif" r="facultatif"><${WzPick} id="wz-goal" fam=${fam} label="Objectif" v=${f.goal} set=${x => set({goal: x})} txt=${f.goalT} setTxt=${x => set({goalT: x})} opts=${[[0, "Aucun"], ["o", "Montant…"]]} /></${WzSec}>
    <p class="wz-help">Plafond : Pécule te prévient si le solde prévu le dépasse. Objectif : une barre de progression sur sa vignette.</p>
    ${errB}${go("Créer le livret", create)}`;
  else if (S0 === "cash") body = html`<${WzQ} k="Étape 3" q="Combien dans ton porte-monnaie ?" />
    ${solde("Montant", "compte les billets et les pièces", "0,00")}${date}
    <${WzSec} t="Tes retraits"><${WzChips} fam=${fam} label="Tes retraits" v=${f.cashSug ? "y" : "n"} set=${x => set({cashSug: x === "y"})} opts=${[["y", "Me proposer « vers " + nm + " »"], ["n", "Non"]]} /></${WzSec}>
    <p class="wz-help">Quand tu écris « retrait 50 » dans le +, la barre te propose aussi « vers ${nm} ». Rien ne se fait sans ton toucher.</p>
    ${errB}${go("Créer le compte", create)}`;
  else if (S0 === "loan1") { const cap = vv, r = (calc(f.lrate || "0") || 0) / 1200, n = Number(f.n) || 0, ins = calc(f.ins || "0") || 0, pay = cap && n ? (r ? cap * r / (1 - Math.pow(1 + r, -n)) : cap / n) : 0;
    body = html`<${WzQ} k="Étape 3" q="Combien reste-t-il à rembourser ?" />
    ${solde("Capital restant dû", "à la date choisie", "0,00")}${date}
    <${WzSec} t="Mensualité" r="avec ou sans assurance"><div class="wz-unit"><input id="wz-pay" class="qk-in" inputmode="decimal" aria-label="Mensualité" placeholder="0,00" value=${f.pay} onInput=${e => set({pay: e.target.value})} autocomplete="off" /><span>€</span>
      <span class=${"qk-row wz-o p-" + fam} style="flex:none"><button type="button" class=${"chip" + (f.calcOn ? " on" : "")} aria-expanded=${f.calcOn ? "true" : "false"} onClick=${() => set({calcOn: !f.calcOn})}>Calculer…</button></span></div>
      ${f.calcOn && html`<div class="wz-calc"><div class="grid2"><${Field} label="Taux (%)" id="wz-lr"><input id="wz-lr" inputmode="decimal" value=${f.lrate} onInput=${e => set({lrate: e.target.value})} placeholder="ex. 3,2" /></${Field}><${Field} label="Échéances restantes" id="wz-ln"><input id="wz-ln" type="number" min="1" value=${f.n} onInput=${e => set({n: e.target.value})} placeholder="ex. 180" /></${Field}></div>
        <${Field} label="Assurance / mois" id="wz-li"><input id="wz-li" inputmode="decimal" value=${f.ins} onInput=${e => set({ins: e.target.value})} placeholder="0,00" /></${Field}>
        ${pay > 0 ? html`<button type="button" class="btn sm" onClick=${() => set({pay: amtStr(r2(pay + ins)), calcOn: false})}>Mettre ${fmt(pay + ins)} (${fmt(pay)} + ${fmt(ins)} d'assurance)</button>` : html`<p class="wz-help">Indique le capital, le taux et le nombre d'échéances restantes.</p>`}</div>`}</${WzSec}>
    <${WzSec} t="Payé depuis"><${WzChips} fam=${fam} label="Payé depuis" v=${f.from} set=${x => set({from: x})} opts=${payers.map(a => [a.id, a.name, accGlyph(a)])} /></${WzSec}>
    <p class="wz-help">Étape 4 : la prochaine échéance, le taux et l'assurance. Pécule calcule chaque mois la part d'intérêts.</p>
    ${errB}${go("Continuer", next)}`; }
  else if (S0 === "loan2") body = html`<${WzQ} k="Étape 4" q="Les derniers détails" sub="Seule la date est nécessaire ; le taux et l'assurance servent à séparer intérêts et capital." />
    <div class="wz-sec"><label class="qk-h" for="wz-lf"><span>Prochaine échéance</span></label><input id="wz-lf" type="date" class="qk-in" value=${f.first} onInput=${e => e.target.value && set({first: e.target.value})} onChange=${e => e.target.value && set({first: e.target.value})} /></div>
    <div class="grid2"><${Field} label="Taux (%)" id="wz-lr2"><input id="wz-lr2" class="qk-in" inputmode="decimal" value=${f.lrate} onInput=${e => set({lrate: e.target.value})} placeholder="facultatif" /></${Field}><${Field} label="Assurance / mois" id="wz-li2"><input id="wz-li2" class="qk-in" inputmode="decimal" value=${f.ins} onInput=${e => set({ins: e.target.value})} placeholder="facultatif" /></${Field}></div>
    <${Field} label="Échéances restantes" id="wz-ln2" help="Facultatif : pour voir la date de fin du prêt."><input id="wz-ln2" class="qk-in" type="number" min="1" value=${f.n} onInput=${e => set({n: e.target.value})} placeholder="facultatif" /></${Field}>
    <${WzAp}><${WzPoche} fam=${cfam} ic="home" name=${nm} sub=${"restant dû · " + fmt(calc(f.pay || "0") || 0) + " par mois"} amt=${fmt(vv)} /></${WzAp}>
    ${errB}${go("Créer le prêt", create)}`;
  const title = KD ? KD.tt : "Nouveau compte";
  return html`<div class="wiz" role="dialog" aria-modal="true" aria-label=${title}><div class="wiz-in qk wz">
    <div class="qk-top"><button type="button" class="link" onClick=${back}>${st ? "Retour" : "Annuler"}</button><h2 class="qk-t">${title}</h2><span class="qk-sp"></span></div>
    <${WzDots} i=${st} n=${steps.length} />
    ${body}
  </div></div>`;
}
function AccSheet({id, pre, close}) {
  const a0 = id ? A().acc[id] : null;
  const start = S().start || today(), refDate = dayShort(addDays(start, -1));
  /* v98 : la date du solde est celle que tu choisis (a.balDate) ; la fiche montre le solde à cette date */
  const bal0 = a0 && a0.balDate && a0.type !== "carte" ? balance(a0.id, {upTo: a0.balDate}) : null;
  const [f, setF] = useState(() => { const x = a0 ? {...clone(a0), initialStr: amtStr(bal0 != null ? bal0 : a0.initial), neg: (bal0 != null ? bal0 : a0.initial || 0) < 0, bd: a0.balDate || null, amtEd: false, odS: a0.overdraft ? amtStr(a0.overdraft) : "", limS: a0.limit ? amtStr(a0.limit) : "", capS: a0.cap ? amtStr(a0.cap) : "", goalS: a0.goal ? amtStr(a0.goal) : "", loan: a0.loan || {}} : {name: pre?.name || "", type: pre?.type || "courant", emoji: pre?.emoji || "💳", color: COLORS[1], initialStr: pre?.initial ? amtStr(Math.abs(pre.initial)) : "", neg: (pre?.initial || 0) < 0 && pre?.type !== "carte", inTotal: true, loan: {}, debitDay: pre?.debitDay || 4, linked: pre?.linked || ""};
    x.rates = (x.rates && x.rates.length ? x.rates : (x.rate ? [{from: S().start || today(), rate: x.rate}] : [])).map(r => ({...r, rs: amtStr(r.rate)}));
    x.loan = {...x.loan, rates: (x.loan.rates || []).map(r => ({...r, rs: amtStr(r.rate)})), pays: (x.loan.pays || []).map(r => ({...r, rs: amtStr(r.rate)}))};
    return x; });
  const set = (k, v) => setF(x => ({...x, [k]: v}));
  const setL = (k, v) => setF(x => ({...x, loan: {...x.loan, [k]: v}}));
  const [err, setErr] = useState("");
  const isCard = f.type === "carte", isLoan = f.type === "pret", imm = isCard && !!f.imm;
  /* solde de départ : avec une date choisie, le montant tapé est le solde à cette date (ce qui est déjà avant compte) */
  const newInit = () => { const v = calc(f.initialStr || "0"); if (isNaN(v)) return NaN; const sv = isCard || isLoan ? -Math.abs(v) : (f.neg ? -Math.abs(v) : v);
    return r2(f.bd && a0 && !isCard ? sv - (balance(a0.id, {upTo: f.bd}) - (a0.initial || 0)) : sv); };
  const setBd = d => setF(x => { if (!a0 || x.amtEd) return {...x, bd: d}; const b = balance(a0.id, {upTo: d}); return {...x, bd: d, initialStr: amtStr(b), neg: b < 0}; });
  const canImm = !a0 || (!(idx()[a0.id] || []).some(([x]) => x.account === a0.id && x.st !== "annulee") && !(Math.abs(a0.initial || 0) > 0.004)) || !!a0.imm;
  const save = () => {
    if (!f.name.trim()) return setErr("Donne un nom au compte.");
    const initial = newInit(); if (isNaN(initial)) return setErr("Le solde de départ n'est pas un nombre.");
    const a = {...(a0 || {}), k: "acc", id: a0?.id || uid("acc"), name: f.name.trim(), type: f.type, emoji: f.emoji || "💳", color: f.color, initial: r2(initial), warn: f.warn === "" || f.warn == null ? null : calc(f.warn), inTotal: f.inTotal !== false, inCash: f.inCash ?? null, hidden: !!f.hidden, order: f.order ?? Object.keys(A().acc).length, number: f.number || null, joint: f.type === "courant" && !!f.joint};
    if (imm) { a.imm = true; a.initial = 0; a.debitDay = null; a.closeDay = 0; a.initDebit = null; a.linked = f.linked || null; if (!a.linked) return setErr("Choisis le compte sur lequel la carte est débitée."); }
    else if (isCard) { delete a.imm; const legacy = a0 && !a0.initDebit; a.initDebit = Math.abs(v) > 0.004 ? (f.initDebit || (legacy ? null : debitDates(f.debitDay)[0])) : null; a.debitDay = Number(f.debitDay) || 4; a.closeDay = Number(f.closeDay) || 0; a.linked = f.linked || null; if (!a.linked) return setErr("Choisis le compte sur lequel la carte est débitée."); } else { delete a.debitDay; delete a.linked; delete a.closeDay; delete a.imm; }
    /* v98 : options choisies à la création, modifiables ici */
    const optN = x => { const n = calc(x || ""); return isNaN(n) || !n ? null : r2(Math.abs(n)); };
    if (isCard) a.limit = optN(f.limS); else delete a.limit;
    if (f.type === "courant") a.overdraft = optN(f.odS); else delete a.overdraft;
    if (f.type === "epargne") { a.cap = optN(f.capS); a.goal = optN(f.goalS); } else { delete a.cap; delete a.goal; }
    if (f.type === "especes") a.cashSug = !!f.cashSug; else delete a.cashSug;
    if (f.type === "courant" && (f.joint || f.duo)) a.partner = (f.partner || "").trim() || null; else delete a.partner;
    if (!isCard && f.bd) a.balDate = f.bd;
    if (f.type === "epargne") { a.rates = f.rates.filter(r => r.from && !isNaN(calc(r.rs))).map(r => ({from: r.from, rate: calc(r.rs)})).sort((x, y) => x.from.localeCompare(y.from)); a.rate = a.rates.length ? a.rates[a.rates.length - 1].rate : null; a.intFreq = f.intFreq || "y"; a.intCat = f.intCat || null; } else { delete a.rates; delete a.intFreq; }
    if (isLoan) { const L = f.loan; const pay = calc(L.payment); if (!(pay > 0)) return setErr("Indique la mensualité du prêt, ou calcule-la."); if (!L.from) return setErr("Choisis le compte qui paie le prêt.");
      a.loan = {payment: pay, rate: calc(L.rate || "0") || 0, ins: calc(L.ins || "0") || 0, from: L.from, first: L.first || `${ym(start)}-05`, n: L.n ? Number(L.n) : null, borrowed: L.borrowed ? calc(L.borrowed) : null, catInt: L.catInt || null, catIns: L.catIns || null,
        rates: (L.rates || []).filter(r => r.from && !isNaN(calc(r.rs))).map(r => ({from: r.from, rate: calc(r.rs)})),
        pays: (L.pays || []).filter(r => r.from && calc(r.rs) > 0).map(r => ({from: r.from, rate: calc(r.rs)}))}; ; a.loan.prorata = prSchOk(L.from) && !!L.prorata; } else delete a.loan;
    a.group = (f.group || "").trim() || null; a.owner = f.owner || null; a.resetDay = Number(f.resetDay) || 1;
    a.website = f.website ? (/^https?:\/\//.test(f.website) ? f.website : "https://" + f.website) : null; a.comment = f.comment || null;
    delete a.initialStr; delete a.neg; delete a.bd; delete a.amtEd; delete a.odS; delete a.limS; delete a.capS; delete a.goalS;
    Store.put(a); close(); toast(a0 ? "Compte modifié" : "Compte créé");
  };
  const del = () => {
    const n = (idx()[a0.id] || []).length;
    if (!n) { confirmIt("Supprimer ce compte ?", "Il n'a aucune opération.", "Supprimer", () => { Store.del(a0); close(); NAV.pop(); }); return; }
    SHEET.open({type: "choice", title: "Supprimer « " + a0.name + " » ?", text: `Il contient ${n} opérations. Masquer le garde dans l'historique. Supprimer efface ses opérations ; les virements avec d'autres comptes y restent comme opérations simples.`, options: [
      ["Masquer le compte", () => { Store.put({...a0, hidden: true}); close(); NAV.pop(); }],
      ["Supprimer avec ses opérations", async () => { close(); NAV.pop(); const ops = [];
        for (const [t] of idx()[a0.id] || []) { if (t.account === a0.id) { const tr = (t.splits || []).filter(s => s.to && s.to !== a0.id); if (tr.length) { for (const s of tr) ops.push(["put", {k: "tx", id: uid("tx"), account: s.to, date: t.date, name: t.name, amount: r2(-s.amount), splits: [{cat: null, amount: r2(-s.amount)}], st: t.st2 || "saisie", pay: "virement", comment: "Ancien virement avec " + a0.name}]); } ops.push(["del", t]); }
          else ops.push(["put", {...t, splits: t.splits.map(s => s.to === a0.id ? {cat: null, amount: s.amount, memo: "ancien virement vers " + a0.name} : s)}]); }
        ops.push(["del", a0]); await Store.bulk(ops); toast("Compte supprimé"); }],
    ]});
  };
  return html`<${Sheet} title=${a0 ? "Modifier le compte" : "Nouveau compte"} close=${close} right=${html`<button class="link" onClick=${save}>Enregistrer</button>`}>
    <div class="grid2" style="grid-template-columns:72px 1fr">
      <${Field} label="Icône" id="ac-e"><input id="ac-e" value=${f.emoji} onInput=${e => set("emoji", e.target.value)} style="text-align:center;font-size:22px" maxlength="4" /></${Field}>
      <${Field} label="Nom" id="ac-n"><input id="ac-n" value=${f.name} onInput=${e => set("name", e.target.value)} placeholder="Ex. Compte courant" /></${Field}>
    </div>
    <div class="chips" aria-label="Couleur">${COLORS.map(c => html`<button type="button" aria-label=${"Couleur " + c} onClick=${() => set("color", c)} style=${`width:30px;height:30px;border-radius:10px;border:3px solid ${f.color === c ? "var(--ink)" : "transparent"};background:${c}`}></button>`)}</div>
    <${Field} label="Type" id="ac-t"><select id="ac-t" value=${f.type} onChange=${e => set("type", e.target.value)}>${Object.entries(TYPES).map(([k, l]) => html`<option value=${k}>${l}</option>`)}</select></${Field}>
    ${f.type === "courant" && html`<${Toggle} on=${!!f.joint} set=${v => set("joint", v)} label="Compte joint" sub="Partagé avec une autre personne : Pécule propose alors le remboursement 50/50 sur ce compte et ses cartes" />`}
    ${f.type === "courant" && (f.joint || f.duo) && html`<${Field} label="Avec qui" id="ac-who"><input id="ac-who" value=${f.partner || ""} onInput=${e => set("partner", e.target.value)} placeholder="Prénom" /></${Field}>`}
    ${isCard && html`<${Field} label="Débit"><${Seg} v=${imm ? "imm" : "diff"} set=${v => canImm && set("imm", v === "imm")} opts=${[["diff", "Différé"], ["imm", "Immédiat"]]} /></${Field}>
      ${!canImm && html`<div class="help">Cette carte a déjà ses propres achats : elle reste à débit différé.</div>`}
      ${imm && html`<div class="help">Chaque achat passe tout de suite sur ${f.linked ? accName(f.linked) : "le compte choisi"}. La carte garde la liste de ses achats et le total du mois, sans solde à part.</div>`}`}
    ${imm ? null : isCard ? html`<${Field} label="Montant à débiter" id="ac-i" help=${"Tout ce que tu as déjà payé avec cette carte et qui n'est pas encore passé sur " + (f.linked ? accName(f.linked) : "ton compte") + ". N'importe quel montant, 0 si rien."}>
      <input id="ac-i" inputmode="decimal" value=${f.initialStr} onInput=${e => set("initialStr", e.target.value)} placeholder="0,00" /></${Field}>
      ${calc(f.initialStr || "0") > 0 && html`<${Field} label="Sera débité le" id="ac-id"><select id="ac-id" value=${f.initDebit || (a0 && !a0.initDebit ? "" : debitDates(f.debitDay)[0])} onChange=${e => set("initDebit", e.target.value)}>${a0 && !a0.initDebit ? html`<option value="">au premier débit après le ${refDate}</option>` : ""}${[...new Set([...(f.initDebit ? [f.initDebit] : []), ...debitDates(f.debitDay)])].sort().map(d => html`<option value=${d}>${dayLabel(d)} ${d.slice(0, 4)}</option>`)}</select></${Field}>`}`
    : html`<${Field} label=${(isLoan ? "Capital restant dû au " : "Solde au ") + (f.bd ? dayShort1(f.bd) + (f.bd.slice(0, 4) !== today().slice(0, 4) ? " " + f.bd.slice(0, 4) : "") : refDate)} id="ac-i" help=${isLoan ? "Ce que tu dois encore à la banque à cette date." : "Le solde de ton relevé à cette date."}>
      <div style="display:flex;gap:8px">${!isCard && !isLoan && html`<button type="button" class="btn sm" style="min-width:56px" onClick=${() => set("neg", !f.neg)} aria-label="Changer le signe">${f.neg ? "−" : "+"}</button>`}<input id="ac-i" inputmode="decimal" value=${f.initialStr} onInput=${e => setF(x => ({...x, initialStr: e.target.value, amtEd: true}))} placeholder="0,00" /></div></${Field}>
      ${a0 && html`<${WzDate} v=${f.bd} set=${setBd} fam=${accFam({color: f.color})} />`}
      ${a0 && !isLoan && (() => { const ni = newInit(), oi = r2(a0.initial || 0); if (isNaN(ni) || Math.abs(ni - oi) < 0.005) return null;
        const cur = shownBal(a0); return html`<div class="banner" role="status" style="padding:10px 14px;font-size:14px">Attention : le solde de ce compte passera de <b>${fmt(cur)}</b> à <b>${fmt(r2(cur - oi + ni))}</b>.${Math.abs(ni + oi) < 0.005 ? " Seul le signe change : vérifie le bouton − / +." : ""}</div>`; })()}`}
    ${imm && html`<${Field} label="Débitée sur" id="ac-l"><${AccSelect} id="ac-l" v=${f.linked} set=${v => set("linked", v)} none="Choisir…" exclude=${f.id} /></${Field}>`}
    ${isCard && !imm && html`<div class="grid2">
      <${Field} label="Débitée sur" id="ac-l"><${AccSelect} id="ac-l" v=${f.linked} set=${v => set("linked", v)} none="Choisir…" exclude=${f.id} /></${Field}>
      <${Field} label="Jour du débit" id="ac-d"><input id="ac-d" type="number" min="1" max="31" value=${f.debitDay} onInput=${e => set("debitDay", e.target.value)} /></${Field}>
      <${Field} label="Jour d'arrêté" id="ac-cl"><input id="ac-cl" type="number" min="0" max="31" placeholder="fin de mois" value=${f.closeDay || ""} onInput=${e => set("closeDay", e.target.value)} /></${Field}>
    </div><div class="help">${f.closeDay ? `Les achats dont la date de valeur va jusqu'au ${f.closeDay} sont débités le ${f.debitDay || 4}${Number(f.closeDay) < Number(f.debitDay || 4) ? " du même mois" : " du mois suivant"}.` : "Les achats d'un mois (selon leur date de valeur) sont débités en une fois le jour du débit, le mois suivant."} Pécule prépare le débit dans l'échéancier.</div>`}
    ${f.type === "epargne" && html`<div class="field"><span class="lb">Taux (%) et date d'effet</span>
      ${f.rates.map((r, i) => html`<div class="split" style="grid-template-columns:1fr 100px 36px"><input type="date" aria-label="Date d'effet" value=${r.from} onInput=${e => { const n = [...f.rates]; n[i] = {...r, from: e.target.value}; set("rates", n); }} /><input inputmode="decimal" aria-label="Taux" value=${r.rs} onInput=${e => { const n = [...f.rates]; n[i] = {...r, rs: e.target.value}; set("rates", n); }} style="text-align:right" /><button type="button" class="ibtn plain" aria-label="Retirer ce taux" onClick=${() => set("rates", f.rates.filter((_, j) => j !== i))}><${Ic} n="x" s=${16} /></button></div>`)}
      <button type="button" class="link" style="align-self:flex-start" onClick=${() => set("rates", [...f.rates, {from: today(), rs: ""}])}>+ Nouveau taux</button></div>
      <div class="grid2"><${Field} label="Intérêts versés" id="ac-if"><select id="ac-if" value=${f.intFreq || "y"} onChange=${e => set("intFreq", e.target.value)}><option value="y">chaque année</option><option value="q">chaque trimestre</option><option value="m">chaque mois</option></select></${Field}>
        <${Field} label="Catégorie" id="ac-ic"><${CatField} id="ac-ic" v=${f.intCat} set=${v => set("intCat", v)} income /></${Field}></div>
      <div class="help">Pécule estime les intérêts sur le solde moyen et prépare une opération prévue en fin de période. Quand la banque les verse, valide-la en corrigeant le montant.</div>`}
    ${isLoan && html`<div class="grid2">
      <${Field} label="Mensualité" id="ac-lp"><input id="ac-lp" inputmode="decimal" value=${typeof f.loan.payment === "number" ? amtStr(f.loan.payment) : f.loan.payment || ""} onInput=${e => setL("payment", e.target.value)} /></${Field}>
      <${Field} label="Taux (%)" id="ac-lr"><input id="ac-lr" inputmode="decimal" value=${typeof f.loan.rate === "number" ? amtStr(f.loan.rate) : f.loan.rate || ""} onInput=${e => setL("rate", e.target.value)} /></${Field}>
      <${Field} label="Assurance / mois" id="ac-li"><input id="ac-li" inputmode="decimal" value=${typeof f.loan.ins === "number" ? amtStr(f.loan.ins) : f.loan.ins || ""} onInput=${e => setL("ins", e.target.value)} placeholder="0,00" /></${Field}>
      <${Field} label="Prochaine échéance" id="ac-lf"><input id="ac-lf" type="date" value=${f.loan.first || `${ym(start)}-05`} onInput=${e => setL("first", e.target.value)} /></${Field}>
    </div>
    <div class="grid2">
      <${Field} label="Échéances restantes" id="ac-ln"><input id="ac-ln" type="number" min="1" value=${f.loan.n || ""} onInput=${e => setL("n", e.target.value)} placeholder="Ex. 180" /></${Field}>
      <${Field} label="Montant emprunté" id="ac-lb"><input id="ac-lb" inputmode="decimal" value=${typeof f.loan.borrowed === "number" ? amtStr(f.loan.borrowed) : f.loan.borrowed || ""} onInput=${e => setL("borrowed", e.target.value)} placeholder="Pour mémoire" /></${Field}>
    </div>
    ${(() => { const cap = Math.abs(calc(f.initialStr || "0")) || 0, r = (calc(f.loan.rate || "0") || 0) / 1200, n = Number(f.loan.n) || 0; if (!cap || !n) return null; const pay = r ? cap * r / (1 - Math.pow(1 + r, -n)) : cap / n; const ins = calc(f.loan.ins || "0") || 0;
      return html`<button type="button" class="btn sm" onClick=${() => setL("payment", amtStr(r2(pay + ins)))}>Calculer : ${fmt(pay)} + ${fmt(ins)} d'assurance = ${fmt(pay + ins)}</button>`; })()}
    <${Field} label="Payé depuis" id="ac-lfrom"><${AccSelect} id="ac-lfrom" v=${f.loan.from} set=${v => setL("from", v)} none="Choisir…" exclude=${f.id} /></${Field}>
    ${prSchOk(f.loan.from) && html`<${Toggle} on=${!!f.loan.prorata} set=${v => setL("prorata", v)} label="Au prorata des salaires" sub=${f.loan.prorata ? `La mensualité est comptée chaque mois dans ton virement au ${accName(halfJoint())} et la ligne ${(PR().name || "").trim()}` : "Partager cette mensualité au prorata de vos salaires"} />`}
    <div class="grid2"><${Field} label="Catégorie des intérêts" id="ac-lci"><${CatField} id="ac-lci" v=${f.loan.catInt || findCat("intérêts d'emprunt")} set=${v => setL("catInt", v)} /></${Field}>
      <${Field} label="Catégorie de l'assurance" id="ac-lca"><${CatField} id="ac-lca" v=${f.loan.catIns || findCat("assurance emprunt")} set=${v => setL("catIns", v)} /></${Field}></div>
    <div class="field"><span class="lb">Changements de taux</span>
      ${(f.loan.rates || []).map((r, i) => html`<div class="split" style="grid-template-columns:1fr 100px 36px"><input type="date" aria-label="À partir du" value=${r.from} onInput=${e => { const n = [...f.loan.rates]; n[i] = {...r, from: e.target.value}; setL("rates", n); }} /><input inputmode="decimal" aria-label="Nouveau taux" value=${r.rs} onInput=${e => { const n = [...f.loan.rates]; n[i] = {...r, rs: e.target.value}; setL("rates", n); }} style="text-align:right" /><button type="button" class="ibtn plain" aria-label="Retirer" onClick=${() => setL("rates", f.loan.rates.filter((_, j) => j !== i))}><${Ic} n="x" s=${16} /></button></div>`)}
      <button type="button" class="link" style="align-self:flex-start" onClick=${() => setL("rates", [...(f.loan.rates || []), {from: today(), rs: ""}])}>+ Renégociation : nouveau taux à partir d'une date</button></div>
    <div class="field"><span class="lb">Changements de mensualité</span>
      ${(f.loan.pays || []).map((r, i) => html`<div class="split" style="grid-template-columns:1fr 110px 36px"><input type="date" aria-label="À partir du" value=${r.from} onInput=${e => { const n = [...f.loan.pays]; n[i] = {...r, from: e.target.value}; setL("pays", n); }} /><input inputmode="decimal" aria-label="Nouvelle mensualité" value=${r.rs} onInput=${e => { const n = [...f.loan.pays]; n[i] = {...r, rs: e.target.value}; setL("pays", n); }} style="text-align:right" /><button type="button" class="ibtn plain" aria-label="Retirer" onClick=${() => setL("pays", f.loan.pays.filter((_, j) => j !== i))}><${Ic} n="x" s=${16} /></button></div>`)}
      <button type="button" class="link" style="align-self:flex-start" onClick=${() => setL("pays", [...(f.loan.pays || []), {from: today(), rs: ""}])}>+ Nouvelle mensualité à partir d'une date</button>
      <div class="help">Le nombre d'échéances s'ajuste tout seul : le prêt s'arrête quand le capital est remboursé.</div></div>
    <div class="help">Chaque mois, Pécule calcule la part d'intérêts et la part de capital. Les échéances déjà validées ne bougent pas. N'ajoute pas cette mensualité en plus dans l'échéancier.</div>`}
    ${isCard && html`<${Field} label="Plafond de paiement" id="ac-lim" help="Facultatif : Pécule te prévient à 80 % sur 30 jours."><input id="ac-lim" inputmode="decimal" value=${f.limS} onInput=${e => set("limS", e.target.value)} placeholder="Aucun" /></${Field}>`}
    ${f.type === "courant" && html`<${Field} label="Découvert autorisé" id="ac-od" help="Facultatif : Pécule te prévient quand le solde prévu passe sous cette limite."><input id="ac-od" inputmode="decimal" value=${f.odS} onInput=${e => set("odS", e.target.value)} placeholder="Aucun" /></${Field}>`}
    ${f.type === "epargne" && html`<div class="grid2"><${Field} label="Plafond" id="ac-cap"><input id="ac-cap" inputmode="decimal" value=${f.capS} onInput=${e => set("capS", e.target.value)} placeholder="Aucun" /></${Field}>
      <${Field} label="Objectif" id="ac-goal"><input id="ac-goal" inputmode="decimal" value=${f.goalS} onInput=${e => set("goalS", e.target.value)} placeholder="Aucun" /></${Field}></div>
      <div class="help">Plafond : Pécule te prévient si le solde prévu le dépasse (Livret A 22 950 €, LDDS 12 000 €). Objectif : une barre de progression sur sa vignette.</div>`}
    ${f.type === "especes" && html`<${Toggle} on=${!!f.cashSug} set=${v => set("cashSug", v)} label=${"Me proposer « vers " + (f.name.trim() || "Espèces") + " » pour un retrait"} sub="Quand tu écris « retrait 50 » dans le +. Rien ne se fait sans ton toucher." />`}
    ${!isCard && !isLoan && html`<${Field} label="Alerte sous ce solde" id="ac-w"><input id="ac-w" inputmode="decimal" value=${f.warn ?? ""} onInput=${e => set("warn", e.target.value)} placeholder="Ex. 200" /></${Field}>`}
    <div class="grid2"><${Field} label="Groupe" id="ac-grp" help="Facultatif : regroupe des comptes sous un même titre."><input id="ac-grp" list="dl-grp" value=${f.group || ""} onInput=${e => set("group", e.target.value)} placeholder=${(GROUPS.find(g => g[2].includes(f.type)) || GROUPS[0])[1]} /><datalist id="dl-grp">${[...new Set(accList(true).map(a => a.group).filter(Boolean))].map(g => html`<option value=${g} />`)}</datalist></${Field}>
      <${Field} label="Titulaire" id="ac-own" help="Personne à qui sont attribuées par défaut les opérations, pour les rapports."><select id="ac-own" value=${f.owner || ""} onChange=${e => set("owner", e.target.value)}><option value="">Moi</option>${people().map(p => html`<option value=${p.id}>${p.name}</option>`)}</select></${Field}></div>
    <div class="grid2"><${Field} label="N° de compte" id="ac-num"><input id="ac-num" value=${f.number || ""} onInput=${e => set("number", e.target.value)} placeholder="Facultatif" /></${Field}>
      <${Field} label="Site de la banque" id="ac-web"><input id="ac-web" inputmode="url" value=${f.website || ""} onInput=${e => set("website", e.target.value)} placeholder="Facultatif" /></${Field}></div>
    <${Field} label="Commentaire" id="ac-com"><textarea id="ac-com" value=${f.comment || ""} onInput=${e => set("comment", e.target.value)}></textarea></${Field}>
    ${!isLoan && html`<${Field} label="Le mois de ce compte commence le" id="ac-rd" help="Le restant et le rythme se calculent jusqu'à la veille de ce jour."><select id="ac-rd" value=${f.resetDay || 1} onChange=${e => set("resetDay", Number(e.target.value))}>${Array.from({length: 31}, (_, i) => i + 1).map(n => html`<option value=${n}>${n === 1 ? "1er (mois civil)" : n === 31 ? "le dernier jour" : "le " + n + (n >= 29 ? " (ou fin février)" : "")}</option>`)}</select></${Field}>`}
    <${Toggle} on=${f.inTotal !== false} set=${v => set("inTotal", v)} label="Compter dans le patrimoine" />
    ${!isLoan && html`<${Toggle} on=${f.inCash ?? (f.type === "courant" || f.type === "especes")} set=${v => set("inCash", v)} label="Compter dans le Cash du mois" sub="Les comptes du quotidien qui servent à payer." />`}
    ${a0 && html`<${Toggle} on=${!!f.hidden} set=${v => set("hidden", v)} label="Masquer le compte" />`}
    ${err && html`<div class="banner" role="alert" style="background:color-mix(in srgb,var(--neg) 14%,var(--surface))">${err}</div>`}
    <button class="btn pri" onClick=${save}>Enregistrer</button>
    ${a0 && html`<button class="btn danger" onClick=${del}>Supprimer ou masquer le compte</button>`}
  </${Sheet}>`;
}

/* ============ Pointage d'un relevé ============ */
function Reconcile({id, close}) {
  const a = A().acc[id];
  const [d, setD] = useState(a.lastStatement?.next || today());
  const [bal, setBal] = useState("");
  const [neg, setNeg] = useState(a.type === "carte" || balance(id) < 0);
  const list = (idx()[id] || []).map(([x]) => x).filter(x => x.st !== "annulee" && sideSt(x, id) !== "verrouillee" && x.date <= d).sort((p, q) => p.date.localeCompare(q.date));
  const [sel, setSel] = useState(() => new Set(list.filter(x => sideSt(x, id) === "pointee").map(x => x.id)));
  const base = balance(id, {locked: true});
  const pointed = r2(base + list.filter(x => sel.has(x.id)).reduce((s, x) => s + amtFor(x, id), 0));
  const target = calc(bal), tgt = isNaN(target) ? null : (neg ? -Math.abs(target) : target);
  const diff = tgt == null ? null : r2(tgt - pointed);
  /* v93 : une fusion se coche d'un coup, comme la ligne unique du relevé */
  const togAll = l => { const n = new Set(sel), all = l.every(x => n.has(x.id)); for (const x of l) all ? n.delete(x.id) : n.add(x.id); setSel(n); };
  const write = async lock => {
    const ops = [];
    const sid = uid("stm"); let count = 0;
    for (const x of list) { const cur = sideSt(x, id); const want = sel.has(x.id) ? (lock ? "verrouillee" : "pointee") : (cur === "importee" ? "importee" : "saisie");
      if (cur !== want || (lock && sel.has(x.id))) { let y = setSide(x, id, want); if (lock && sel.has(x.id)) { y = x.account === id ? {...y, stmt: sid} : {...y, stmt2: sid}; count++; } ops.push(["put", y]); } }
    if (lock) { const acc = A().acc[id]; ops.push(["put", {...acc, lastStatement: {date: d, bal: tgt, next: addDays(d, 30)}, statements: [...(acc.statements || []), {id: sid, date: d, start: base, end: tgt, count}]}]); }
    close(); await Store.bulk(ops); toast(lock ? "Relevé verrouillé" : "Pointage enregistré");
  };
  return html`<${Sheet} title="Pointer un relevé" close=${close}>
    <div class="grid2">
      <${Field} label="Date du relevé" id="rc-d"><input id="rc-d" type="date" value=${d} onInput=${e => setD(e.target.value)} /></${Field}>
      <${Field} label="Solde du relevé" id="rc-b"><div style="display:flex;gap:6px"><button type="button" class="btn sm" onClick=${() => setNeg(!neg)} aria-label="Changer le signe">${neg ? "−" : "+"}</button><input id="rc-b" inputmode="decimal" value=${bal} onInput=${e => setBal(e.target.value)} placeholder="0,00" /></div></${Field}>
    </div>
    <div class="card" style="padding:12px 14px">
      <div class="kv"><span>Solde de départ${a.statements?.length ? " (relevé du " + dayShort(a.statements[a.statements.length - 1].date) + ")" : ""}</span><span>${fmt(base)}</span></div>
      ${a.statements?.length > 0 && Math.abs((a.statements[a.statements.length - 1].end ?? base) - base) > 0.004 && html`<div class="help" style="color:var(--warn)">Le relevé précédent finissait à ${fmt(a.statements[a.statements.length - 1].end)} : une opération verrouillée a peut-être été modifiée.</div>`}
      <div class="kv"><span>Solde pointé</span><span>${fmt(pointed)}</span></div>
      <div class="kv"><span>Écart avec le relevé</span><span class=${diff == null ? "muted" : Math.abs(diff) < 0.005 ? "pos" : "bad"}>${diff == null ? "—" : Math.abs(diff) < 0.005 ? "0,00 € ✓" : fmt(diff, true)}</span></div>
    </div>
    <div class="help">Coche chaque opération présente sur le relevé. Quand l'écart tombe à zéro, tu peux verrouiller.</div>
    <div class="card">${list.length ? grpFold(list, id, false).map(x => { const its = x.grp ? x.items : [x], on = its.every(y => sel.has(y.id)), v = r2(its.reduce((s2, y) => s2 + amtFor(y, id), 0));
      return html`<button class="row" key=${x.id} onClick=${() => togAll(its)}>
      <span class=${"check" + (on ? " on" : "")}>${on && html`<${Ic} n="check" s=${14} w=${3} />`}</span>
      <span class="grow"><div class="t1">${x.grp ? html`${grpName(x.grp, id)}<span class="grp-n">${its.length}</span>` : x.name}</div><div class="t2">${dayLabel(x.date)}${x.grp ? " · " + nWord(its.length, "part") : ""}</div></span>
      <span class="amt ${v > 0 ? "pos" : ""}">${fmt(v, true)}</span></button>`; }) : html`<div class="empty">Aucune opération à pointer jusqu'à cette date.</div>`}</div>
    <div class="btns"><button class="btn" onClick=${() => write(false)}>Enregistrer</button><button class="btn pri" disabled=${diff == null || Math.abs(diff) >= 0.005} onClick=${() => write(true)}><${Ic} n="lock" s=${17} />Verrouiller</button></div>
  </${Sheet}>`;
}

/* ============ Import ============ */
function ImportSheet({acc, close}) {
  const [accId, setAcc] = useState(acc || accList()[0]?.id);
  const [rows, setRows] = useState(null);
  const [csv, setCsv] = useState(null);
  const [map, setMap] = useState({});
  const [opts, setOpts] = useState({rules: true, point: true, byName: true});
  const [over, setOver] = useState({});
  const [busy, setBusy] = useState(null);
  const [err, setErr] = useState("");
  const [raw, setRaw] = useState(null);
  const saved = A().acc[accId]?.imp || {};
  const [cfg, setCfg] = useState({enc: saved.enc || "auto", df: saved.df || "auto", skip: saved.skip || 0, header: saved.header !== false});
  const decode = (buf, enc) => { if (enc === "auto") { const t = new TextDecoder("utf-8").decode(buf); return t.includes(String.fromCharCode(0xFFFD)) ? new TextDecoder("windows-1252").decode(buf) : t; } return new TextDecoder(enc).decode(buf); };
  const load = (file, c) => {
    const txt = decode(file.buf, c.enc), n = file.name.toLowerCase();
    if (n.endsWith(".ofx") || n.endsWith(".qfx") || /<OFX>/i.test(txt)) { setRows(parseOFX(txt)); setCsv(null); }
    else if (n.endsWith(".qif") || /^!Type/m.test(txt)) { setRows(parseQIF(txt).map(r => ({...r, date: c.df === "auto" ? r.date : r.date}))); setCsv(null); }
    else { let r = parseCSV(txt).slice(Number(c.skip) || 0); if (r.length < 1) return setErr("Fichier vide ou illisible.");
      if (!c.header) r = [r[0].map((_, i) => "Colonne " + (i + 1)), ...r];
      const h = r[0].map(norm); const fi = re => h.findIndex(x => re.test(x));
      const keep = saved.map && saved.cols === r[0].length ? saved.map : null;
      setMap(keep || {date: Math.max(0, fi(/date/)), name: Math.max(0, fi(/libell|descri|intitul|nom|label/)), amount: fi(/montant|amount|somme/), debit: fi(/debit/), credit: fi(/credit/), memo: fi(/comment|memo|detail/), payee: fi(/tiers|beneficiaire|payee/)}); setCsv(r); setRows(null); }
  };
  const onFile = async e => { setErr(""); const file = e.target.files[0]; if (!file) return; const f2 = {name: file.name, buf: await file.arrayBuffer()}; setRaw(f2); load(f2, cfg); };
  const setC = (k, v) => { const c = {...cfg, [k]: v}; setCfg(c); if (raw) load(raw, c); };
  const fromCsv = () => {
    const out = [];
    for (const r of csv.slice(1)) {
      const date = parseDateFmt(r[map.date], cfg.df); if (!date) continue;
      let amount = map.amount >= 0 ? parseNum(r[map.amount]) : NaN;
      if (isNaN(amount)) { const d = map.debit >= 0 ? parseNum(r[map.debit]) : NaN, c = map.credit >= 0 ? parseNum(r[map.credit]) : NaN; amount = r2((isNaN(c) ? 0 : Math.abs(c)) - (isNaN(d) ? 0 : Math.abs(d))); }
      if (isNaN(amount) || !amount) continue;
      out.push({date, amount, name: r[map.name] || "", memo: map.memo >= 0 ? r[map.memo] || "" : "", payee: map.payee >= 0 ? r[map.payee] || "" : ""});
    }
    if (!out.length) return setErr("Aucune ligne reconnue. Vérifie les colonnes et le format de date.");
    Store.put({...A().acc[accId], imp: {...cfg, map, cols: csv[0].length}});
    setRows(out); setCsv(null);
  };
  const analysed = useMemo(() => {
    if (!rows) return null;
    const ex = (idx()[accId] || []).map(([x]) => x); const used = new Set();
    return rows.map(r => {
      const dup = ex.find(x => (r.fitid && x.fitid === r.fitid) || (x.date === r.date && Math.abs(amtFor(x, accId) - r.amount) < 0.005 && norm(x.name) === norm(r.name)));
      if (dup) return {...r, act: "dup"};
      const m = ex.find(x => !used.has(x.id) && ["saisie", "importee"].includes(sideSt(x, accId)) && Math.abs(amtFor(x, accId) - r.amount) < 0.005 && Math.abs(daysBetween(x.date, r.date)) <= 4);
      if (m) { used.add(m.id); return {...r, act: "match", m}; }
      /* v93 : une ligne de la banque qui fait le total d'une fusion faite à la main */
      const gf = grpFold(ex.filter(x => !used.has(x.id) && ["saisie", "importee"].includes(sideSt(x, accId)) && Math.abs(daysBetween(x.date, r.date)) <= 4), accId, false)
        .find(x => x.grp && Math.abs(x.items.reduce((s2, y) => s2 + amtFor(y, accId), 0) - r.amount) < 0.005);
      if (gf) { gf.items.forEach(y => used.add(y.id)); return {...r, act: "match", m: {name: grpName(gf.grp, accId)}, ms: gf.items}; }
      return {...r, act: "new"};
    });
  }, [rows, accId, Store.v]);
  const actOf = (r, i) => over[i] || r.act;
  const cycle = (r, i) => { const opts2 = r.m ? ["match", "new", "ign"] : ["new", "ign"]; const cur = actOf(r, i) === "dup" ? "ign" : actOf(r, i); setOver({...over, [i]: opts2[(opts2.indexOf(cur) + 1) % opts2.length]}); };
  const go = async () => {
    const ops = [];
    for (const [i, r0] of analysed.entries()) { const r = {...r0, act: actOf(r0, i)};
      if (r.act === "new") { let t = {k: "tx", id: uid("tx"), account: accId, date: r.date, name: r.name || "Opération", amount: r.amount, splits: [{cat: null, amount: r.amount}], st: opts.point ? "pointee" : "importee", pay: guessPay(r.name)}; if (r.memo) t.comment = r.memo; if (r.payee) t.payee = r.payee; if (r.fitid) t.fitid = r.fitid; if (opts.rules) t = applyRules(t, {isNew: true}); if (opts.byName && !t.splits[0].cat) { const c = lastCatByName()[norm(t.name)]; if (c) t.splits[0].cat = c; } ops.push(["put", t]); }
      else if (r.act === "match" && opts.point && r.ms) r.ms.forEach(y => ops.push(["put", setSide(y, accId, "pointee")]));
      else if (r.act === "match" && opts.point) ops.push(["put", {...setSide(r.m, accId, "pointee"), fitid: r.fitid || r.m.fitid || null}]);
    }
    setBusy([0, ops.length]); await Store.bulk(ops, (i, n) => setBusy([i, n])); close(); toast(ops.length + " opérations importées ou rapprochées");
  };
  const cols = csv ? csv[0] : [];
  const ColSel = ({k, label, opt}) => html`<${Field} label=${label} id=${"im-" + k}><select id=${"im-" + k} value=${map[k]} onChange=${e => setMap({...map, [k]: Number(e.target.value)})}>${opt && html`<option value="-1">Aucune</option>`}${cols.map((c, i) => html`<option value=${i}>${c || "Colonne " + (i + 1)}</option>`)}</select></${Field}>`;
  const cnt = a => analysed ? analysed.filter((r, i) => (actOf(r, i) === "dup" ? "ign" : actOf(r, i)) === (a === "dup" ? "ign" : a)).length : 0;
  return html`<${Sheet} title="Importer" close=${close}>
    <${Field} label="Dans le compte" id="im-acc"><${AccSelect} id="im-acc" v=${accId} set=${setAcc} /></${Field}>
    ${!rows && !csv && html`<${Field} label="Fichier de ta banque" help="Formats acceptés : OFX, QIF ou CSV. Les réglages du dernier import CSV de ce compte sont repris." id="im-f"><input id="im-f" type="file" accept=".csv,.ofx,.qfx,.qif,.txt,text/csv" onChange=${onFile} /></${Field}>`}
    ${(csv || !rows) && html`<div class="grid2">
      <${Field} label="Encodage" id="im-enc"><select id="im-enc" value=${cfg.enc} onChange=${e => setC("enc", e.target.value)}><option value="auto">Automatique</option><option value="utf-8">UTF-8</option><option value="windows-1252">Windows (Latin-1)</option></select></${Field}>
      <${Field} label="Format des dates" id="im-df"><select id="im-df" value=${cfg.df} onChange=${e => setC("df", e.target.value)}><option value="auto">Automatique</option><option value="dmy">jj/mm/aaaa</option><option value="mdy">mm/jj/aaaa</option><option value="ymd">aaaa-mm-jj</option></select></${Field}>
      <${Field} label="Lignes à sauter au début" id="im-sk"><input id="im-sk" type="number" min="0" value=${cfg.skip} onInput=${e => setC("skip", e.target.value)} /></${Field}>
      <div style="align-self:end"><${Toggle} on=${cfg.header} set=${v => setC("header", v)} label="1re ligne = titres" /></div>
    </div>`}
    ${csv && html`<div class="grid2"><${ColSel} k="date" label="Date" /><${ColSel} k="name" label="Libellé" /><${ColSel} k="amount" label="Montant" opt /><${ColSel} k="memo" label="Commentaire" opt /><${ColSel} k="debit" label="Débit" opt /><${ColSel} k="credit" label="Crédit" opt /><${ColSel} k="payee" label="Tiers" opt /></div>
      <div class="help">Exemple de ligne : ${csv[1]?.join(" · ")}</div><button class="btn pri" onClick=${fromCsv}>Continuer</button>`}
    ${analysed && html`
      <div class="chips"><span class="pill ok">${cnt("new")} nouvelles</span><span class="pill acc">${cnt("match")} rapprochées</span><span class="pill">${cnt("dup")} ignorées</span></div>
      <${Toggle} on=${opts.rules} set=${v => setOpts({...opts, rules: v})} label="Appliquer mes règles" sub="Pour catégoriser automatiquement." />
      <${Toggle} on=${opts.byName} set=${v => setOpts({...opts, byName: v})} label="Catégoriser d'après les opérations précédentes" sub="Même libellé, même catégorie." />
      <${Toggle} on=${opts.point} set=${v => setOpts({...opts, point: v})} label="Marquer comme validées" sub="Sinon elles arrivent avec le statut « importée ». Les opérations rapprochées sont pointées aussi." />
      <div class="help">Touche une ligne pour changer ce qui lui arrive : importer, ignorer ou rapprocher.</div>
      <div class="card">${analysed.slice(0, 300).map((r, i) => { const a = actOf(r, i); return html`<button class=${"row" + (a === "dup" || a === "ign" ? " planned" : "")} onClick=${() => cycle(r, i)}>
        <span class="grow"><div class="t1">${r.name}</div><div class="t2">${dayLabel(r.date)} · ${a === "dup" ? "déjà importée, ignorée" : a === "ign" ? "ignorée" : a === "match" ? "rapprochée avec « " + r.m.name + " »" : "à importer"}</div></span>
        <span class="amt ${r.amount > 0 ? "pos" : ""}">${fmt(r.amount, true)}</span></button>`; })}</div>
      <button class="btn pri" disabled=${!!busy || !(cnt("new") + cnt("match"))} onClick=${go}>${busy ? `Import ${busy[0]}/${busy[1]}…` : "Importer"}</button>`}
    ${err && html`<div class="banner" role="alert">${err}</div>`}
  </${Sheet}>`;
}

/* ============ Export ============ */
async function saveFile(filename, data, mime) {
  const blob = new Blob([data], {type: mime});
  try {
    const file = new File([blob], filename, {type: mime});
    if (navigator.canShare && navigator.canShare({files: [file]})) { await navigator.share({files: [file], title: filename}); return true; }
  } catch (e) { if (e && e.name === "AbortError") { toast("Partage annulé"); return false; } }
  try { const u = URL.createObjectURL(blob), a = document.createElement("a"); a.href = u; a.download = filename; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 4000); return true; }
  catch { SHEET.open({type: "copy", title: filename, text: data}); return true; }
}
function exportCSV(ids, only) {
  const keep = only ? new Set(only) : null;
  const lines = [["date","date de valeur","compte","libellé","tiers","montant","catégorie","projet","statut","moyen","commentaire"].join(";")];
  const q = v => /[;"\n]/.test(String(v ?? "")) ? '"' + String(v).replace(/"/g, '""') + '"' : String(v ?? "");
  for (const id of ids) for (const [t, v] of (idx()[id] || []).slice().sort((a, b) => a[0].date.localeCompare(b[0].date))) if (!keep || keep.has(t.id)) lines.push([t.date, t.vdate || t.date, accName(id), t.name, t.payee || "", String(v).replace(".", ","), txDesc(t, id), t.project || "", STATUS[sideSt(t, id)], PAY[t.pay] || "", t.comment || ""].map(q).join(";"));
  saveFile(`pecule-${ids.length === 1 ? slug(accName(ids[0])) : "operations"}-${today()}.csv`, "﻿" + lines.join("\r\n"), "text/csv");
}
function exportOther(fmtk, ids, only) {
  const keep = only ? new Set(only) : null;
  const rows = id => (idx()[id] || []).slice().sort((a, b) => a[0].date.localeCompare(b[0].date)).filter(([t]) => (!keep || keep.has(t.id)) && t.st !== "annulee");
  if (fmtk === "qif") {
    const L = [];
    for (const id of ids) { const a = A().acc[id]; L.push("!Account", "N" + a.name, "T" + (a.type === "carte" ? "CCard" : a.type === "especes" ? "Cash" : "Bank"), "^", "!Type:" + (a.type === "carte" ? "CCard" : a.type === "especes" ? "Cash" : "Bank"));
      for (const [t, v] of rows(id)) { const [y, m, d] = t.date.split("-"); L.push(`D${d}/${m}/${y}`, "T" + String(v).replace(".", ","), "P" + t.name, ...(t.comment ? ["M" + t.comment] : []), ...(t.num ? ["N" + t.num] : []), ...(sideSt(t, id) === "pointee" || sideSt(t, id) === "verrouillee" ? ["CX"] : []), "L" + (isTransfer(t) && t.splits.length === 1 ? "[" + accName(t.account === id ? t.splits[0].to : t.account) + "]" : catName(t.splits?.[0]?.cat)), "^"); } }
    saveFile(`pecule-${today()}.qif`, L.join("\r\n"), "application/qif"); return;
  }
  const esc = x => String(x || "").replace(/&/g, "&amp;").replace(/</g, "&lt;");
  const L = ["OFXHEADER:100", "DATA:OFXSGML", "VERSION:102", "SECURITY:NONE", "ENCODING:UTF-8", "CHARSET:NONE", "COMPRESSION:NONE", "OLDFILEUID:NONE", "NEWFILEUID:NONE", "", "<OFX><BANKMSGSRSV1>"];
  for (const id of ids) { const a = A().acc[id]; const r = rows(id);
    L.push("<STMTTRNRS><TRNUID>" + id + "<STMTRS><CURDEF>EUR<BANKACCTFROM><BANKID>PECULE<ACCTID>" + esc(a.number || a.name) + "<ACCTTYPE>CHECKING</BANKACCTFROM><BANKTRANLIST>");
    for (const [t, v] of r) L.push(`<STMTTRN><TRNTYPE>${v < 0 ? "DEBIT" : "CREDIT"}<DTPOSTED>${t.date.replace(/-/g, "")}<TRNAMT>${v.toFixed(2)}<FITID>${t.fitid || t.id}<NAME>${esc(t.name).slice(0, 32)}${t.comment ? "<MEMO>" + esc(t.comment) : ""}</STMTTRN>`);
    L.push(`</BANKTRANLIST><LEDGERBAL><BALAMT>${balance(id).toFixed(2)}<DTASOF>${today().replace(/-/g, "")}</LEDGERBAL></STMTRS></STMTTRNRS>`); }
  L.push("</BANKMSGSRSV1></OFX>");
  saveFile(`pecule-${today()}.ofx`, L.join("\r\n"), "application/x-ofx");
}
function ExportSheet({ids, only, close}) {
  const n = only ? only.length : ids.reduce((s, id) => s + (idx()[id] || []).length, 0);
  const go = f => { close(); f === "csv" ? exportCSV(ids, only) : exportOther(f, ids, only); };
  return html`<${Sheet} title="Exporter" close=${close}>
    <div class="help">${n} opérations · ${ids.length === 1 ? accName(ids[0]) : ids.length + " comptes"}${only ? ", selon la recherche et les filtres en cours" : ""}.</div>
    <button class="btn pri" onClick=${() => go("csv")}>CSV (Numbers, Excel)</button>
    <button class="btn" onClick=${() => go("qif")}>QIF</button>
    <button class="btn" onClick=${() => go("ofx")}>OFX</button>
  </${Sheet}>`;
}
async function exportJSON() {
  const ok = await saveFile(`pecule-sauvegarde-${today()}.json`, JSON.stringify({app: "pecule", version: 1, date: today(), docs: Store.all().filter(d => d.k !== "bak")}, null, 1), "application/json");
  if (ok) { Store.put({...S(), k: "set", id: "set_main", lastExport: today(), bakSnooze: null}); toast("Sauvegarde téléchargée · range-la dans Fichiers › iCloud Drive"); }
}
/* Rappel mensuel : télécharger une copie hors de Pécule */
function BackupNudge() {
  const s = S(), t = today(), last = s.lastExport, days = last ? daysBetween(last, t) : null;
  if ((last && days < 30) || (s.bakSnooze && s.bakSnooze > t) || !Object.keys(A().tx).length) return null;
  return html`<div class="card" role="status" style="padding:14px 16px;display:flex;flex-direction:column;gap:10px;border:1px solid color-mix(in srgb,var(--accent) 25%,transparent)">
    <div style="display:flex;gap:12px;align-items:flex-start"><span style="width:36px;height:36px;border-radius:12px;background:color-mix(in srgb,var(--accent) 12%,transparent);color:var(--accent);display:flex;align-items:center;justify-content:center;flex:none"><${Ic} n="save" s=${19} /></span>
      <span class="grow"><div style="font-size:15px;font-weight:700">${last ? "Dernière sauvegarde il y a " + days + " jours" : "Aucune sauvegarde téléchargée"}</div><div class="muted" style="font-size:13px;line-height:1.4;margin-top:2px">Tes données ne sont que sur cet appareil : garde une copie dans iCloud Drive.</div></span></div>
    <div style="display:flex;gap:8px;justify-content:flex-end"><button class="btn sm" onClick=${() => Store.put({...S(), k: "set", id: "set_main", bakSnooze: addDays(t, 7)})}>Plus tard</button><button class="btn sm pri" onClick=${exportJSON}>Télécharger</button></div>
  </div>`;
}
function CopySheet({title, text, close}) {
  return html`<${Sheet} title=${title} close=${close} left=${html`<button class="link" onClick=${close}>Fermer</button>`}>
    <div class="help">Le téléchargement direct n'est pas disponible ici. Copie le contenu puis colle-le dans un fichier.</div>
    <textarea readonly style="min-height:260px;font-size:12px;font-family:ui-monospace,monospace" value=${text}></textarea>
    <button class="btn pri" onClick=${async () => { try { await navigator.clipboard.writeText(text); toast("Copié"); } catch { toast("Sélectionne le texte et copie-le"); } }}>Copier</button>
  </${Sheet}>`;
}

