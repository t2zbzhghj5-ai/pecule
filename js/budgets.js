"use strict";
/* Pécule — Échéancier, budgets, analyses, rapports.
   Scripts classiques chargés dans l'ordre (defer) : ils partagent leurs déclarations. Voir index.html. */
/* ============ Échéancier ============ */
const SCH_ACC = {v: ""};
const SCH_FREQS = [["m1", "Chaque mois", {n: 1, u: "m"}], ["m2", "Tous les 2 mois", {n: 2, u: "m"}], ["y1", "Chaque année", {n: 1, u: "y"}], ["o", "Autre…", null]];
function SchDetail({id, aid, close}) {
  const x = A().sch[id], [pick, setPick] = useState(false); if (!x) { close(); return null; }
  const v = amtFor(x, aid || x.account), np = nextPending(x), list = [];
  if (np) { let d = np, left = x.left != null ? x.left : null, g = 0; while (list.length < 3 && d && g++ < 60) { if (x.end && d > x.end) break; if (left != null && left <= 0) break; if (isOff(x, d)) { d = step(d, x.freq, x.anchor); continue; } if (!(x.skips || []).includes(d) && !A().tx["tx_s_" + x.id + "_" + d]) list.push(d); if (left != null) left--; d = step(d, x.freq, x.anchor); } }
  const isM = x.freq?.u === "m" && (Number(x.freq.n) || 1) === 1, tr = (x.splits || []).find(sp => sp.to), day = np ? Number(np.slice(8)) : Number(x.anchor) || 0;
  /* v87 (maquette A) : la fiche dit tout d'un coup d'œil : compte, catégorie, coût sur un an, jusqu'à quand, parts, prochaines dates */
  const when = (isM && day ? "Le " + (day === 1 ? "1er" : day) + " de chaque mois" : freqLabel(x.freq)) + (offOf(x) ? ", sauf en " + monthsList(offOf(x)) : "");
  const n = Number(x.freq?.n) || 1, u = x.freq?.u || "m", perY = u === "m" ? 12 / n - (n === 1 && offOf(x) ? offOf(x).length : 0) : u === "y" ? 1 / n : u === "w" ? 52 / n : 365 / n;
  const sps = x.splits || [], sp0 = sps.length === 1 ? sps[0] : null, sg = x.amount < 0 ? -1 : 1;
  const word = x.pay === "prelevement" ? "prélèvements" : x.pay === "virement" ? "virements" : "fois", payL = PAY[x.pay] && x.pay !== "autre" ? PAY[x.pay].toLowerCase() : "";
  const until = x.end ? (x.left != null ? "encore " + x.left + " fois, jusqu'au " + dayY(x.end) : "le " + dayY(x.end)) : x.left != null ? "encore " + x.left + " fois" : "sans fin";
  const dup = sps.length > 1 && sps.some((p, i) => !p.memo && sps.some((q, j) => j !== i && !q.memo && !p.to && !q.to && (p.cat || null) === (q.cat || null)));
  const yS = d => P(d).toLocaleDateString("fr-FR", {weekday: "short"}) + " " + dayShort(d) + (d.slice(0, 4) !== today().slice(0, 4) ? " " + d.slice(0, 4) : "");
  const amtAt = d => { const o = (x.ov || {})[d]; return o && o.amount != null ? (aid && aid !== x.account ? -o.amount : o.amount) : null; };
  const setCat = c => { Store.put({...x, splits: [{...sp0, cat: c || null, bdg: null}]}); setPick(false); toast(c ? "Catégorie : " + catName(c) : "Sans catégorie"); };
  return html`<${Sheet} title=${x.name} close=${close} left=${html`<button class="link" onClick=${close}>Fermer</button>`} right=${html`<button class="link" onClick=${() => { close(); setTimeout(() => SHEET.open({type: "op", kind: "sch", src: x}), 40); }}>Modifier</button>`}>
    <div style="text-align:center;padding:4px 0 2px">
      <div style=${"font-family:var(--display);font-size:40px;font-weight:700;letter-spacing:-0.02em;color:" + (v > 0 ? "var(--pos)" : "var(--ink)")}>${fmt(v, true)}</div>
      <div class="muted" style="font-size:15px">${when}</div>
    </div>
    <div class="card sdc">
      <div class="sdr"><span class="fic p-sky"><${Ic} n=${tr && sp0 ? "swap" : "wallet"} s=${18} /></span><span class="grow sdl">Compte</span><span class="sdv">${tr && sp0 ? accName(x.account) + " → " + accName(tr.to) : accName(x.account)}${payL && html`<small>${payL}</small>`}</span></div>
      ${sp0 && !sp0.to && html`<div class="sdr"><span class="fic p-mint"><${Ic} n="tag" s=${18} /></span><span class="grow sdl">Catégorie</span>${sp0.cat ? html`<button class="sdv sdv-b" onClick=${() => setPick(!pick)} aria-expanded=${pick}>${catName(sp0.cat)}</button>` : html`<span class="sdv muted" style="font-weight:600">sans catégorie</span><button class="sd-pick" onClick=${() => setPick(!pick)} aria-expanded=${pick}>Choisir</button>`}</div>
        ${pick && html`<div class="fpgrid" style="margin:0 12px 12px"><${CatGrid} v=${sp0.cat || null} income=${x.amount > 0} onPick=${setCat} /></div>`}`}
      ${perY > 0 && html`<div class="sdr"><span class="fic p-butter"><${Ic} n="repeat" s=${18} /></span><span class="grow sdl">Par an</span><span class="sdv">${fmt(r2(Math.abs(v) * perY) * (v > 0 ? 1 : 1))}${Number.isInteger(perY) && html`<small>${perY} ${perY > 1 ? word : word === "fois" ? "fois" : word.replace(/s$/, "")}</small>`}</span></div>`}
      <div class="sdr"><span class="fic p-lilac"><${Ic} n="target" s=${18} /></span><span class="grow sdl">Jusqu'à</span><span class="sdv">${until}</span></div>
    </div>
    ${sps.length > 1 && html`<div><div class="fgh" style="padding:0 2px 8px">Ventilation · ${sps.length} parts</div><div class="card sdc">${sps.map(p => html`<div class="sdr">${p.to ? html`<span class="fic p-sky"><${Ic} n="swap" s=${16} /></span>` : html`<${CatGlyph} id=${p.cat} box=${32} s=${16} />`}<span class="grow"><span class="t1" style="display:block;font-size:15px;font-weight:600">${p.to ? "→ " + accName(p.to) + (p.cat ? " · " + catName(p.cat) : "") : p.cat ? catName(p.cat) : "sans catégorie"}</span>${p.memo && html`<span class="muted" style="font-size:13px">${p.memo}</span>`}</span><span class="sdv">${fmt(r2(p.amount * sg))}</span></div>`)}</div>
      ${dup && html`<p class="help" style="margin:8px 2px 0">Plusieurs parts portent le même nom : « Modifier », puis « Options de la part », pour donner une note à chacune.</p>`}</div>`}
    ${offOf(x) && isM && html`<div><div class="fgh" style="padding:0 2px 8px">Sur une année</div><div class="ystrip" role="img" aria-label=${"Prélevée " + (12 - offOf(x).length) + " mois sur 12, pas en " + monthsList(offOf(x))}>${MOIS_C.map((m, i) => { const off = offOf(x).includes(i + 1); return html`<span class="yc"><span class=${"c" + (off ? " off" : "")}><${Ic} n=${off ? "x" : "check"} s=${13} w=${2.4} /></span><span class=${"m" + (off ? " off" : "")}>${m.replace(".", "")}</span></span>`; })}</div></div>`}
    ${list.length > 0 && html`<div><div class="fgh" style="padding:0 2px 8px">${list.length > 1 ? "Les " + list.length + " prochaines" : "La prochaine"}</div><div class="card sdc">${list.map(d => { const o = amtAt(d); return html`<div class="sdr sdn"><span class="grow" style="font-size:15px;font-weight:600">${yS(d)}${o != null && html`<span class="muted" style="font-size:12.5px;font-weight:500"> · modifiée</span>`}</span><span class="sdv">${fmt(o != null ? o : v, true)}</span></div>`; })}</div></div>`}
    ${!np && html`<div class="help" style="text-align:center">${x.paused ? "Échéance suspendue." : "Plus de date à venir."}</div>`}
    <div style=${"display:grid;gap:10px;margin-top:6px;grid-template-columns:" + (np ? "1fr 1fr" : "1fr")}>
      ${np && html`<button class="btn" onClick=${() => { Store.put({...x, skips: [...(x.skips || []), np]}); close(); toast("Le " + dayShort(np) + " est sauté"); }}>Sauter le ${dayShort(np)}</button>`}
      <button class="btn" onClick=${() => { Store.put({...x, paused: !x.paused}); close(); toast(x.paused ? "Échéance reprise" : "Échéance suspendue"); }}>${x.paused ? "Reprendre" : "Suspendre"}</button>
    </div>
    <button class="link" style="color:var(--neg);font-size:15px;padding:12px;width:100%" onClick=${() => confirmIt("Supprimer cette échéance ?", "Les opérations déjà passées restent dans tes comptes.", "Supprimer", () => { Store.del(x); close(); toast("Échéance supprimée"); })}>Supprimer l'échéance</button>
  </${Sheet}>`;
}
function Schedules() {
  const schs = Object.values(A().sch), t = today();
  const inv = (x, aid) => x.account === aid || (x.splits || []).some(sp => sp.to === aid);
  const ended = s => (s.end && s.next > s.end) || (s.left != null && s.left <= 0);
  const mEq = f => { f = f || {}; return f.u === "m" ? 1 / (f.n || 1) : f.u === "y" ? 1 / (12 * (f.n || 1)) : f.u === "w" ? 52 / 12 / (f.n || 1) : 365 / 12 / (f.n || 1); };
  const autoOf = aid => { const out = []; const a = A().acc[aid];
    for (const c of accList()) if (c.type === "carte" && !c.imm && c.linked === aid) out.push(["Débit " + c.name, "le " + c.debitDay + " de chaque mois, selon les dépenses de la carte"]);
    if (aid === halfFrom() && halfJoint()) out.push(["Remboursement 50/50", "vers " + accName(halfJoint()) + ", " + halfWhen()]);
    if (aid === halfJoint()) out.push(["Part de " + halfName() + " (50/50)", halfWhen()]);
    if (a?.type === "pret" && a.loan) out.push(["Mensualités", fmt(a.loan.payment) + " par mois"]);
    return out; };
  const accs = accList().filter(a => schs.some(x => inv(x, a.id)) || autoOf(a.id).length);
  const [sel0, setSel0] = useState(SCH_ACC.v || mainAcc());
  const sel = A().acc[sel0] && !A().acc[sel0].hidden ? sel0 : accs[0]?.id;
  const setSel = v => { SCH_ACC.v = v; setSel0(v); };
  const rec = sel ? schs.filter(x => inv(x, sel)) : [];
  const off = x => x.paused || ended(x) || !nextPending(x);
  const isM = x => x.freq?.u === "m" && (Number(x.freq.n) || 1) === 1;
  const npOf = x => nextPending(x) || x.next || "";
  const act = rec.filter(x => !off(x));
  const incM = r2(act.reduce((s2, x) => s2 + Math.max(0, amtFor(x, sel)) * (offOf(x) ? schPerMonth(x) : mEq(x.freq)), 0)), outM = r2(act.reduce((s2, x) => s2 + Math.min(0, amtFor(x, sel)) * (offOf(x) ? schPerMonth(x) : mEq(x.freq)), 0));
  const offs = act.filter(x => offOf(x) && isM(x));
  const nx = act.filter(x => npOf(x)).sort((a, b) => npOf(a).localeCompare(npOf(b)))[0];
  const due = dueNow().filter(o => sides(o).some(([y]) => y === sel));
  /* v82, maquette A « le mois jour par jour » (canevas « Pécule — échéancier ») : en haut rentrées, sorties et ce qu'il reste ; les mensuelles rangées
     par jour du mois ; les autres rythmes à part ; « Calculé par Pécule » (débit des cartes, 50/50, prêts) avec date et montant */
  const net = r2(incM + outM), dayOf = x => Number(x.anchor) || Number(npOf(x).slice(8)) || 1;
  const cmpAmt = (a, b) => { const va = amtFor(a, sel), vb = amtFor(b, sel); return (va < 0) !== (vb < 0) ? (va < 0 ? -1 : 1) : Math.abs(vb) - Math.abs(va) || a.name.localeCompare(b.name, "fr"); };
  const monthly = act.filter(isM), days = [...new Set(monthly.map(dayOf))].sort((a, b) => a - b);
  const others = act.filter(x => !isM(x)).sort((a, b) => npOf(a).localeCompare(npOf(b))), dead = rec.filter(off).sort((a, b) => a.name.localeCompare(b.name, "fr"));
  const yearly = others.length > 0 && others.every(x => x.freq?.u === "y" && (Number(x.freq.n) || 1) === 1);
  const what = x => { const tr = (x.splits || []).find(sp => sp.to); return tr ? (x.account === sel ? "→ " + accName(tr.to) : "← " + accName(x.account)) : x.splits?.[0]?.cat ? catName(x.splits[0].cat) : "sans catégorie"; };
  const dayLbl = d => d === 1 ? "1er" : String(d);
  const Row = ({x, mode}) => { const v = amtFor(x, sel), np = npOf(x), isDead = mode === "dead";
    const bits = [what(x)];
    if (isDead) bits.push(x.paused ? "suspendue" : "terminée");
    else {
      if (mode === "other" && !yearly) bits.push(freqLabel(x.freq).toLowerCase());
      if (offOf(x)) bits.push("sauf en " + monthsList(offOf(x)));
      if (x.left != null) bits.push("encore " + x.left + " fois"); else if (x.end) bits.push("jusqu'au " + dayY(x.end));
      if (mode === "m" && np && !offOf(x) && np > addDays(t, 31)) bits.push("à partir de " + MOIS[Number(np.slice(5, 7)) - 1] + (np.slice(0, 4) !== t.slice(0, 4) ? " " + np.slice(0, 4) : ""));
      if (mode === "other" && np) bits.push("prochaine le " + dayY(np));
    }
    return html`<button class="row" style=${"min-height:64px" + (isDead ? ";opacity:.55" : "")} onClick=${() => SHEET.open({type: "schDetail", id: x.id, aid: sel})}>
      <span class="dcirc">${mode === "m" ? html`<b>${dayLbl(dayOf(x))}</b>` : np && !isDead ? html`<b>${Number(np.slice(8))}</b><span>${monthShort(np)}</span>` : html`<b>–</b>`}</span>
      <span class="grow"><div class="t1">${x.name}</div><div class="t2">${bits.join(" · ")}</div></span>
      <span class=${"amt" + (v > 0 ? " pos" : "")} style="font-size:15px">${fmt(v, true)}</span></button>`; };
  /* calculé par Pécule : prochain montant et date */
  const occ = sel ? occurrences(addDays(t, 70)) : [];
  const calc = [];
  if (sel) {
    for (const c of accList()) if (c.type === "carte" && !c.imm && c.linked === sel) { const o = occ.find(y => y.card === c.id && y.date >= t);
      calc.push({k: "c" + c.id, ic: html`<${Ic} n="card" s=${19} />`, fam: accFam(c), name: "Débit " + c.name, sub: (o ? "le " + dayShort(o.date) + " · " : "le " + c.debitDay + " de chaque mois · ") + "selon les dépenses de la carte", v: o ? amtFor(o, sel) : null, go: () => NAV.push({v: "acc", id: c.id})}); }
    const pair = side => Object.values(A().tx).filter(x => x.h50 && x.h50s === side && x.account === sel && x.date >= t && x.st !== "annulee").sort((a, b) => a.date.localeCompare(b.date))[0];
    if (sel === halfFrom() && halfJoint()) { const x = pair("me"); calc.push({k: "h", ic: html`<${Ic} n="users" s=${19} />`, fam: "rose", name: "Remboursement 50/50", sub: x ? "le " + dayShort(x.date) + " · vers " + accName(halfJoint()) : "vers " + accName(halfJoint()) + ", " + halfWhen(), v: x ? x.amount : null}); }
    if (sel === halfJoint()) { const x = pair("her"); calc.push({k: "hh", ic: html`<${Ic} n="users" s=${19} />`, fam: "rose", name: "Part de " + halfName() + " (50/50)", sub: x ? "le " + dayShort(x.date) : halfWhen(), v: x ? x.amount : null}); }
    for (const l of accList().filter(l => l.type === "pret" && l.loan?.payment && l.loan.from === sel)) { const o = occ.find(y => y.kind === "loan" && y.loanId === l.id);
      calc.push({k: "l" + l.id, ic: html`<${Ic} n="home" s=${19} />`, fam: accFam(l), name: "Échéance " + l.name, sub: (o ? "le " + dayShort(o.date) + " · " : "chaque mois · ") + (l.loan.prorata ? "au prorata · " : "") + "capital, intérêts et assurance", v: o ? o.amount : -rateAt(l.loan.pays, t, l.loan.payment), go: () => SHEET.open({type: "acc", id: l.id})}); }
    const sa = A().acc[sel]; if (sa?.type === "pret" && sa.loan) calc.push({k: "m", ic: html`<${Ic} n="home" s=${19} />`, fam: accFam(sa), name: "Mensualités", sub: "chaque mois", v: null, txt: fmt(sa.loan.payment) + " par mois"});
  }
  const later = [calc.some(c => c.k[0] === "c") ? (calc.filter(c => c.k[0] === "c").length > 1 ? "les dépenses des cartes" : "les dépenses de la carte") : "", calc.some(c => c.k[0] === "h") ? "le 50/50" : "", calc.some(c => c.k[0] === "l") ? "la mensualité du prêt" : ""].filter(Boolean);
  const laterTxt = later.length ? "Avant " + (later.length > 1 ? later.slice(0, -1).join(", ") + " et " + later[later.length - 1] : later[0]) + ", calculés à part (en bas)." : "";
  const sa = sel && A().acc[sel], fam = sa ? accFam(sa) : "sky";
  return html`
    <${Top} title="Échéancier" sub="Ce qui revient, mois après mois" right=${html`<button class="ibtn" aria-label="Importer un échéancier" onClick=${() => SHEET.open({type: "schedImport"})}><${Ic} n="import" /></button>`} />
    <main class="scr wide dash sch2" style="gap:16px">
      <div class="dash-full" style="display:flex;align-items:center;min-width:0"><${AccPill} cur=${sel || null} onPick=${setSel} tint=${true} /></div>
      ${due.length > 0 && html`<div class="banner dash-full" style="padding:10px 14px;align-items:center"><span class="grow"><b>${due.length} à valider</b></span><button class="link" onClick=${() => confirmIt("Tout valider ?", due.length + " échéances seront enregistrées avec leur montant prévu.", "Tout valider", async () => { for (const o of due) { validateOcc(o); await sleep(80); } toast("Échéances validées"); }, false)}>Tout valider</button></div>`}
      ${sel && !rec.length && !calc.length && html`<div class="card dash-full"><div class="empty"><b>Rien de prévu sur ce compte</b>Ajoute une échéance avec le bouton +, ou choisis un autre compte.</div></div>`}
      <div class="dash-l">${sel && rec.length > 0 && html`<section class=${"schsum p-" + fam}>
        <div class="cap">Chaque mois sur ce compte</div>
        <div class="schsum-g">
          <div><div class="l">Rentrées</div><div class="v pos">${fmt(incM, true)}</div></div>
          <div><div class="l">Sorties</div><div class="v">${fmt(outM, true)}</div></div>
          <div class="schsum-r"><div class="l">Il reste</div><div class=${"v" + (net < 0 ? " bad" : "")}>${fmt(net, true)}</div></div>
        </div>
        ${(laterTxt || offs.length > 0) && html`<div class="n">${laterTxt}${laterTxt && offs.length ? " " : ""}${offs.length > 0 ? offs.map(x => x.name + " compté pour " + (12 - offOf(x).length) + " mois sur 12").join(", ") + "." : ""}</div>`}
      </section>`}
      ${calc.length > 0 && html`<div class="sch-auto"><div class="sec-h"><h2>Calculé par Pécule</h2><span class="muted">les prochains</span></div><div class="card">${calc.map(c => { const inner = html`<span class=${"dcirc p-" + c.fam} style="background:var(--pb);color:var(--pi)">${c.ic}</span><span class="grow"><div class="t1">${c.name}</div><div class="t2" style="white-space:normal">${c.sub}</div></span>${c.v != null ? html`<span class=${"amt" + (c.v > 0 ? " pos" : "")} style="font-size:15px">${fmt(c.v, true)}</span>` : c.txt && html`<span class="amt" style="font-size:15px">${c.txt}</span>`}`;
        return c.go ? html`<button class="row" style="min-height:64px" onClick=${c.go}>${inner}</button>` : html`<div class="row" style="min-height:64px">${inner}</div>`; })}</div></div>`}</div>
      <div class="dash-r">
        ${days.map(d => html`<div><div class="sec-h"><h2>${d === 1 ? "Le 1er du mois" : "Le " + d}</h2></div><div class="card">${monthly.filter(x => dayOf(x) === d).sort(cmpAmt).map(x => html`<${Row} x=${x} mode="m" key=${x.id} />`)}</div></div>`)}
        ${others.length > 0 && html`<div><div class="sec-h"><h2>${yearly ? "Une fois par an" : "Autres rythmes"}</h2></div><div class="card">${others.map(x => html`<${Row} x=${x} mode="other" key=${x.id} />`)}</div></div>`}
        ${dead.length > 0 && html`<div><div class="sec-h"><h2>Suspendues ou terminées</h2></div><div class="card">${dead.map(x => html`<${Row} x=${x} mode="dead" key=${x.id} />`)}</div></div>`}
      </div>
      ${!accs.length && html`<div class="card dash-full"><div class="empty"><b>Rien de prévu</b>Ajoute ton salaire, ton loyer, tes abonnements… avec le bouton +.</div></div>`}
    </main>`;
}

/* ============ Budgets : écrans ============ */
function BudBar({col, pct, over, h = 9, ppct = 0, tr}) {
  const a = Math.min(100, Math.max(0, pct * 100)), b = Math.min(100 - a, Math.max(0, ppct * 100));
  return html`<span aria-hidden="true" class="bbar" style=${`display:block;position:relative;height:${h}px;border-radius:6px;background:${tr || `color-mix(in srgb, ${col} 22%, var(--surface2))`}`}>${b > 0 && html`<span style=${`position:absolute;top:0;bottom:0;left:${a}%;width:${b}%;border-radius:6px;background:repeating-linear-gradient(135deg, color-mix(in srgb, ${col} 55%, transparent) 0 4px, color-mix(in srgb, ${col} 35%, transparent) 4px 8px)`}></span>`}<span style=${`position:absolute;inset:0 auto 0 0;width:${Math.min(100, Math.max(0, pct * 100))}%;border-radius:6px;transition:width .3s;background:${over ? "var(--neg)" : col}`}></span></span>`;
}
const elOf = (ps, pe, t = today()) => Math.min(1, Math.max(0, (daysBetween(ps, t) + 1) / (daysBetween(ps, pe) + 1)));
const budDot = b => html`<i style=${`width:12px;height:12px;border-radius:50%;background:${budColor(b)};display:inline-block;flex:none`}></i>`;
/* Maquette P « l'enveloppe » : un budget = une enveloppe. On voit d'abord ce qui reste,
   le montant se change d'un geste (✎), et on choisit à partir de quand. */
const DUR_W = {
  m: {sl: "/ mois", cur: "ce mois-ci", fromCur: "À partir de ce mois", fromNext: "À partir du mois prochain", after: "les mois suivants", last: "des 3 derniers mois", nxt: "au mois suivant", hist: "Les six derniers mois"},
  y: {sl: "/ an", cur: "cette année", fromCur: "À partir de cette année", fromNext: "À partir de l'année prochaine", after: "les années suivantes", last: "des 3 dernières années", nxt: "à l'année suivante", hist: "Les dernières années"},
  w: {sl: "/ semaine", cur: "cette semaine", fromCur: "À partir de cette semaine", fromNext: "À partir de la semaine prochaine", after: "les semaines suivantes", last: "des 3 dernières semaines", nxt: "à la semaine suivante", hist: "Les dernières semaines"},
  d: {sl: "/ jour", cur: "aujourd'hui", fromCur: "À partir d'aujourd'hui", fromNext: "À partir de demain", after: "les jours suivants", last: "des 3 derniers jours", nxt: "au jour suivant", hist: "Les derniers jours"},
};
const durWords = dur => (dur?.n || 1) > 1 ? {sl: durLabel(dur), cur: "cette période", fromCur: "À partir de cette période", fromNext: "À partir de la période suivante", after: "les périodes suivantes", last: "des 3 dernières périodes", nxt: "à la période suivante", hist: "Les dernières périodes"} : DUR_W[dur?.u || "m"];
const capF = s => s ? s[0].toUpperCase() + s.slice(1) : s;
const deN = s => (/^[aeiouyhéèêàâîôû]/i.test(s) ? "d'" : "de ") + s;
const isMonthly = l => (l.dur?.n || 1) === 1 && (l.dur?.u || "m") === "m";
/* Nom court d'une période : « novembre », « 2026 », sinon ses dates */
function budPer(l, ps, pe) {
  const n = l.dur?.n || 1, u = l.dur?.u || "m";
  if (n === 1 && u === "m" && ps.slice(8) === "01") return MOIS[Number(ps.slice(5, 7)) - 1] + (ps.slice(0, 4) !== today().slice(0, 4) ? " " + ps.slice(0, 4) : "");
  if (n === 1 && u === "y" && ps.slice(5) === "01-01") return ps.slice(0, 4);
  return periodLabel(ps, pe);
}
const perShort = (l, ps) => { const n = l.dur?.n || 1, u = l.dur?.u || "m"; return n === 1 && u === "m" && ps.slice(8) === "01" ? monthShort(ps) : n === 1 && u === "y" ? ps.slice(0, 4) : dayShort(ps); };
const perOf = (l, ps, pe) => { const n = l.dur?.n || 1, u = l.dur?.u || "m"; return n === 1 && (u === "m" && ps.slice(8) === "01" || u === "y" && ps.slice(5) === "01-01") ? deN(budPer(l, ps, pe)) : "du " + dayShort(ps) + " au " + dayShort(pe); };
/* Une enveloppe à une date : ses lignes en cours, additionnées (les revenus seulement s'il n'y a que ça) */
function envAt(lines, d) {
  const xs = lines.map(l => lineAt(l, d)).filter(Boolean), exp = xs.filter(x => !x.l.income), inc = xs.filter(x => x.l.income), main = exp.length ? exp : inc;
  const sum = k => r2(main.reduce((s, x) => s + (x[k] || 0), 0)), bud = sum("bud"), act = sum("act");
  return {xs, exp, inc, main, income: !exp.length && inc.length > 0, bud, act, spent: sum("spent"), plan: sum("plan"), rest: r2(bud - act), base: r2(main.reduce((s, x) => s + baseAmt(x.l, x.ps), 0)), ps: main[0]?.ps, pe: main[0]?.pe, l: main[0]?.l};
}
/* Échéances pas encore passées qui comptent dans une ligne (les mêmes que linePlanned) */
function linePlanOccs(l, ps, pe) {
  if (l.income) return [];
  const af = bAccs(budgetOf(l)), m = lineMatcher(l);
  return occurrences(pe).filter(o => o.kind !== "bud" && o.kind !== "half" && o.kind !== "prorata" && o.date >= ps && o.date <= pe && (!af.length || af.includes(o.account))
    && (o.splits || []).some(sp => !(noStat(sp) || sp.nobud || (sp.hf && !o.h50) || bdgElsewhere(sp, l.budget) || !m(sp.cat)) && sp.amount < 0));
}
const remCol = (rest, bud) => rest < 0 ? "var(--neg)" : bud > 0 && rest / bud < .2 ? "color-mix(in srgb, var(--warn) 78%, var(--ink))" : "var(--ink)";
const envPr = (b, lines) => prLineOk(b.id) && (!!b.prorata || lines.some(l => l.prorata));
const lineGlyph = (l, col, box = 30, s = 17) => l && l.cat && l.cat !== "__other__" ? html`<${CatGlyph} id=${l.cat} box=${box} s=${s} col=${col} />` : html`<${CatGlyph} k="dots" box=${box} s=${s} col=${col} />`;
/* Nouveau montant d'une ligne. once : cette période seulement (ov). from / next : à partir de cette période ou de la suivante (hist),
   les périodes d'avant gardent leur montant ; les ajustements et changements prévus après la date choisie sont remplacés. */
function setLineAmount(id, v, mode, ps, pe) {
  const o = {...A().bud[id]}, l = normLine(o), ov = {...(o.ov || {})};
  if (mode === "once") { ov[ps] = v; return Store.put({...o, ov}); }
  const from = mode === "next" ? addDays(pe, 1) : ps, first = baseAmt({...l, ov: {}}, l.start);
  for (const k of Object.keys(ov)) if (k >= from) delete ov[k];
  if (from <= l.start) return Store.put({...o, amount: v, hist: [], ov});
  const hist = (o.hist || []).filter(h => h.from < from);
  if (!hist.some(h => h.from <= l.start)) hist.unshift({from: l.start, amount: first});
  return Store.put({...o, amount: v, hist: [...hist, {from, amount: v}], ov});
}
function Budgets() {
  const [showHidden, setSH] = useState(false), [del, setDel] = useState(false), [ord, setOrd] = useState(false), [m, setM] = useState(() => ym(today()));
  useEffect(() => { migrateBudgets(); }, []);
  const t = today(), curM = ym(t), d = m === curM ? t : m < curM ? eom(m) : m + "-01";
  const sel = S().bdgAcc && A().acc[S().bdgAcc] ? S().bdgAcc : null, setSel = v => Store.put({...S(), k: "set", id: "set_main", bdgAcc: v || null});
  const scopeOf = id => new Set(A().acc[id]?.type === "carte" ? [id] : [id, ...Object.values(A().acc).filter(c => c.type === "carte" && c.linked === id).map(c => c.id)]);
  const inScope = (b, sc) => { const ba = bAccs(b); return !ba.length || ba.some(x => sc.has(x)); };
  const scope = sel ? scopeOf(sel) : null, mine = b => !scope || inScope(b, scope);
  const keep = a => a.type !== "pret" && budgets(true).some(b => inScope(b, scopeOf(a.id)));
  const order = accList(true).map(a => a.id), pos = b => { const own = (b.accounts || []).filter(id => A().acc[id]).map(id => order.indexOf(id)); return own.length ? Math.min(...own) : 1e6; };
  const list = budgets(true).filter(mine).filter(b => showHidden || !b.hidden).sort((x, y) => pos(x) - pos(y));
  /* Réorganiser (v65) : un budget monte ou descend parmi ceux affichés du même compte ; l'ordre est gardé (b.order) */
  const sibsOf = b => list.filter(x => pos(x) === pos(b));
  const move = async (b, dir) => {
    const sib = sibsOf(b), i = sib.findIndex(x => x.id === b.id), j = i + dir; if (i < 0 || j < 0 || j >= sib.length) return;
    const sw = [...sib]; [sw[i], sw[j]] = [sw[j], sw[i]];
    const ids = new Set(sib.map(x => x.id)); let q = 0;
    const seq = budgets(true).map(x => ids.has(x.id) ? sw[q++] : x);
    await Store.bulk(seq.map((x, k) => x.order === k ? null : ["put", {...A().bdg[x.id], order: k}]).filter(Boolean));
  };
  const ordRow = b => { const sib = sibsOf(b), i = sib.findIndex(x => x.id === b.id), l = linesOf(b.id)[0];
    return html`<div class="row">${lineGlyph(l, null, 34, 18)}<span class="grow t1">${b.name}${b.hidden ? html`<span class="tag">masqué</span>` : ""}</span><button class="ibtn plain" aria-label=${"Monter " + b.name} disabled=${i <= 0} onClick=${() => move(b, -1)}>↑</button><button class="ibtn plain" aria-label=${"Descendre " + b.name} disabled=${i < 0 || i >= sib.length - 1} onClick=${() => move(b, 1)}>↓</button></div>`; };
  /* En tête : les enveloppes mensuelles des budgets affichés */
  let hb = 0, ha = 0, hs = 0, hp = 0;
  for (const b of budgets(false).filter(mine)) for (const l of linesOf(b.id)) { if (l.income || !isMonthly(l)) continue; const x = lineAt(l, d); if (!x) continue; hb += x.bud; ha += x.act; hs += x.spent; hp += x.plan; }
  const hr = r2(hb - ha), dl = m === curM ? daysBetween(t, eom(m)) + 1 : 0;
  const mName = MOIS[Number(m.slice(5)) - 1] + (m.slice(0, 4) !== curM.slice(0, 4) ? " " + m.slice(0, 4) : "");
  const hLbl = m === curM ? (hr >= 0 ? "Il te reste à dépenser ce mois-ci" : "Dépassement ce mois-ci") : m < curM ? (hr >= 0 ? "Il t'est resté en " + mName : "Dépassement en " + mName) : "À dépenser en " + mName;
  const sub = m === curM ? (dl > 1 ? `Encore ${dl} jours dans le mois` : "Dernier jour du mois") : m < curM ? "Mois terminé" : "Mois à venir";
  const card = b => {
    const lines = linesOf(b.id), e = envAt(lines, d), col = budColor(b), first = e.l || lines[0], w = durWords(first?.dur);
    if (del) return html`<div class="card" style="padding:12px 16px;display:flex;align-items:center;gap:10px">${budDot(b)}<span class="grow t1">${b.name}</span><button class="btn sm danger" onClick=${() => delBudget(b)}><${Ic} n="trash" s=${16} />Supprimer</button></div>`;
    const open = () => NAV.push({v: "budget", id: b.id}), one = e.main.length === 1;
    const edit = () => one ? SHEET.open({type: "amt", line: e.main[0].l.id, d}) : open();
    const sb = capF(bAccLabel(b)) + (envPr(b, lines) ? " · au prorata" : "") + (e.main.length === 1 && e.main[0].l.first && !e.income ? " · le " + dayShort(dueDay(e.main[0].l, e.main[0].pe)) : "");
    const soon = !e.main.length && lines.filter(l => l.start > d).map(l => l.start).sort()[0];
    /* Maquette R : une enveloppe pastel par budget, en mosaïque */
    const fam = pfam(col), left = e.income ? (e.rest > 0 ? "Encore " + fmt0(e.rest) + " attendus" : "Objectif atteint") : null;
    /* Une ligne d'enveloppe en largeur : nom, puce de date, reste, barre, « sur X » (v64, v66 ; v67 : aussi seule dans sa carte) */
    const wRow = (x, nm, go, one) => { const du = x.l.first ? dueDay(x.l, x.pe) : null, add = (x.l.mv && x.l.mv[x.ps]) || 0, mvd = lineMoved(x.l, x.ps, x.pe), fs = one ? "16px" : "15.5px";
      const sub = [x.spent > .004 ? fmt0(x.spent) + " dépensés" : "", x.plan > .004 ? fmt0(x.plan) + " prévus" : "", add > .004 ? "dont " + fmt0(add) + " ajoutés" : "", mvd > .004 ? "dont " + fmt0(mvd) + " reçus" : mvd < -.004 ? fmt0(-mvd) + " versés" : "", du ? "" : "jusqu'au " + dayShort(x.pe)].filter(Boolean).join(" · ") || "rien de dépensé";
      return html`<button class=${"bwide-r" + (one ? " bw-one" : "")} onClick=${go}>${lineGlyph(x.l, null, 40, 19)}
        <span class="grow" style="min-width:0;display:flex;flex-direction:column;gap:5px"><span class="bw-t"><span style="display:flex;align-items:center;flex-wrap:wrap;gap:4px 8px;min-width:0"><span style=${"font-size:" + fs + ";font-weight:" + (one ? 700 : 600)}>${nm}${one && b.hidden ? html`<span class="tag">masqué</span>` : ""}</span>${du && html`<span class=${"bw-chip pc p-" + pfam(catColor(x.l.cat))}>${x.l.school ? "🎒 " : ""}le ${dayShort(du)}</span>`}</span><span class="amt" style=${"flex:none;font-size:" + fs + ";font-weight:700;color:" + (x.rest < 0 ? "var(--neg)" : "var(--ink)")}>${x.rest < 0 ? "−" : ""}${fmt0(Math.abs(x.rest))}</span></span>
        <${BudBar} col=${catColor(x.l.cat)} pct=${x.bud > 0 ? x.spent / x.bud : x.spent > 0 ? 1 : 0} ppct=${x.bud > 0 ? x.plan / x.bud : 0} over=${x.act > x.bud + .004} h=${6} />
        <span class="bw-s"><span>${sub}</span><span style="flex:none">sur ${fmt0(x.bud)}</span></span></span></button>`; };
    /* Plusieurs enveloppes aux dates différentes (séjours de « Vacances ») : une carte en largeur, une ligne par enveloppe (maquette 1a, v64) */
    if (!e.income && e.main.length > 1 && (new Set(e.main.map(x => x.pe)).size > 1 || e.main.some(x => x.l.first))) {
      const yr = e.main.every(x => x.l.dur?.u === "y" && (x.l.dur?.n || 1) === 1);
      /* Enveloppes datées (v66) : la prochaine date à venir */
      const nx = e.main.filter(x => x.l.first).map(x => ({x, d: dueDay(x.l, x.pe)})).filter(o => o.d >= t).sort((p, q) => p.d.localeCompare(q.d))[0];
      return html`<div class="bwide">
        <button class="bwide-h" onClick=${open}>${(par => par ? html`<${CatGlyph} id=${par} box=${34} s=${18} />` : lineGlyph(first, null, 34, 18))(e.main.every(x => cat(x.l.cat)?.parent && cat(x.l.cat).parent === cat(e.main[0].l.cat).parent) ? cat(e.main[0].l.cat).parent : null)}<span class="grow" style="min-width:0;display:flex;flex-direction:column"><span style="font-size:18px;font-weight:700">${b.name}${b.hidden ? html`<span class="tag">masqué</span>` : ""}</span><span class="k">${nx ? "Prochaine : " + capF(lineName(nx.x.l)) + ", le " + dayShort(nx.d) : e.main.length + " enveloppes" + (yr ? " · " + fmt0(e.base) + " par an" : "")}</span></span>
          <span style="display:flex;flex-direction:column;align-items:flex-end;flex:none"><span class="k">${e.rest >= 0 ? "Il reste" : "Dépassé de"}</span><span class="amt" style=${"font-size:20px;font-weight:700;color:" + (e.rest < 0 ? "var(--neg)" : "var(--ink)")}>${fmt0(Math.abs(e.rest))}</span></span></button>
        ${e.main.slice().sort((p, q) => p.pe.localeCompare(q.pe)).map(x => wRow(x, capF(lineName(x.l)), () => NAV.push({v: "line", id: x.l.id, d: x.ps})))}
      </div>`;
    }
    /* Budget annuel daté d'une seule enveloppe (Noël - Cadeaux) : une carte en largeur, comme Anniversaires et Vacances (v67) */
    if (!e.income && one && e.main[0].l.first) return html`<div class="bwide">${wRow(e.main[0], b.name, open, true)}</div>`;
    const due = !e.income && one && yearlyUndated(e.main[0].l);
    return html`<div class=${"card benv pc p-" + fam}>
      <button class="benv-main" onClick=${open}>
        <span class="benv-n">${lineGlyph(first, "var(--pc,var(--pi))", 28, 16)}<span class="t1">${b.name}${b.hidden ? html`<span class="tag">masqué</span>` : ""}</span></span>
        <span class="benv-sb">${sb}</span>
        ${e.main.length > 0 ? html`<span class="benv-k">${e.income ? "Reçu" : e.rest >= 0 ? "Il reste" : "Dépassé de"}</span>
          <span class="amt benv-big" style=${"color:" + (e.income ? "var(--ink)" : e.rest < 0 ? "var(--neg)" : "var(--ink)")}>${fmt0(e.income ? e.act : Math.abs(e.rest))}</span>
          <${BudBar} col=${e.income ? "var(--pos)" : "var(--pc,var(--pi))"} tr="var(--track)" pct=${e.bud > 0 ? e.spent / e.bud : e.spent > 0 ? 1 : 0} ppct=${e.bud > 0 ? e.plan / e.bud : 0} over=${!e.income && e.act > e.bud + .004} h=${8} />
          <span class="benv-left">${left || html`${fmt0(e.spent)} dépensés<br />${e.plan > .004 ? fmt0(e.plan) + " à venir" : "rien à venir"}${(m => m > .004 ? html`<br />${fmt0(m)} reçus` : m < -.004 ? html`<br />${fmt0(-m)} versés` : "")(envMoved(e))}`}</span>`
          : html`<span class="benv-left">${!lines.length ? "Aucune catégorie pour l'instant" : soon ? "Commence le " + dayShort(soon) + (soon.slice(0, 4) !== t.slice(0, 4) ? " " + soon.slice(0, 4) : "") : "Rien en cours à cette date"}</span>`}
      </button>
      ${e.main.length > 0 && html`<button class="benv-amt" aria-label=${(one ? "Modifier le montant de " : "Voir les montants de ") + b.name + " : " + fmt0(e.base) + " " + w.sl.replace("/ ", "par ")} onClick=${edit}>${fmt0(e.base)} ${w.sl.replace("/ ", "par ")}<${Ic} n="edit" s=${13} /></button>`}
      ${due && html`<button class="benv-due" aria-label=${"Ajouter une date à " + b.name} onClick=${() => SHEET.open({type: "due", line: e.main[0].l.id})}><${Ic} n="cal" s=${14} />Ajouter une date</button>`}
    </div>`;
  };
  /* v85 (maquette C) : une poche par compte, à sa couleur ; une ligne par budget : ce qui reste, la barre, le montant habituel s'il diffère de celui du mois */
  const nm = addDays(eom(m), 1), mL = MOIS[Number(m.slice(5)) - 1];
  const regAt = (lines, k) => r2(lines.filter(l => !l.income && isMonthly(l) && l.start <= k && (!l.end || l.end >= k)).reduce((s2, l) => s2 + baseAmt({...l, ov: {}}, k), 0));
  const mvTxt = v => v > .004 ? " · dont " + fmt0(v) + " reçus" : v < -.004 ? " · " + fmt0(-v) + " versés" : "";
  const brow = b => {
    const lines = linesOf(b.id), e = envAt(lines, d), first = e.l || lines[0], open = () => NAV.push({v: "budget", id: b.id});
    const par = e.main.length > 1 && e.main.every(x => cat(x.l.cat)?.parent && cat(x.l.cat).parent === cat(e.main[0].l.cat).parent) ? cat(e.main[0].l.cat).parent : null;
    const mon = e.main.length > 0 && !e.income && e.main.every(x => isMonthly(x.l)), multi = !e.income && e.main.length > 1 && (new Set(e.main.map(x => x.pe)).size > 1 || e.main.some(x => x.l.first));
    const soon = !e.main.length && lines.filter(l => l.start > d).map(l => l.start).sort()[0];
    const spentT = (e.spent > .004 ? fmt0(e.spent) + " dépensés" : "rien de dépensé") + (e.plan > .004 ? " et " + fmt0(e.plan) + " à venir" : "");
    let right = "", lab = "", sub = "", bar = false, neg = false, mut = false;
    if (e.income) { right = fmt0(e.act); lab = "reçus"; sub = e.rest > 0 ? "encore " + fmt0(e.rest) + " attendus" : "objectif atteint"; }
    else if (!e.main.length) { const r = soon ? regAt(lines, soon) : 0; right = r > .004 ? fmt0(r) : "—"; lab = r > .004 ? "par mois" : ""; mut = r <= .004;
      sub = !lines.length ? "aucune catégorie pour l'instant" : soon ? "dès le " + dayShort(soon) + (soon.slice(0, 4) !== t.slice(0, 4) ? " " + soon.slice(0, 4) : "") : "rien en cours à cette date"; }
    else if (mon && e.bud < .005 && e.act < .005) { const r = regAt(lines, nm); right = r > .004 ? fmt0(r) : "—"; lab = r > .004 ? "par mois" : ""; mut = r <= .004; sub = (r > .004 ? "dès le " + dayShort(nm) + " · " : "") + "rien en " + mL; }
    else if (multi) { const nx = e.main.filter(x => x.l.first).map(x => ({x, d: dueDay(x.l, x.pe)})).filter(o => o.d >= t).sort((p, q) => p.d.localeCompare(q.d))[0];
      /* v100 : comme les autres budgets, « il reste », la barre et « X dépensés sur Y » (budgets annuels du LDDS) */
      right = fmt0(Math.abs(e.rest)); neg = e.rest < 0; lab = neg ? "dépassé" : "il reste"; bar = true;
      sub = (nx ? "prochaine : " + capF(lineName(nx.x.l)) + ", le " + dayShort(nx.d) + " · " : "") + spentT + " sur " + fmt0(e.bud) + " · " + e.main.length + " enveloppes" + mvTxt(envMoved(e)); }
    else { const x0 = e.main[0], du = e.main.length === 1 && x0.l.first ? dueDay(x0.l, x0.pe) : null;
      right = fmt0(Math.abs(e.rest)); neg = e.rest < 0; lab = neg ? "dépassé" : "il reste"; bar = true;
      if (du) sub = "le " + dayShort(du) + " · " + spentT + " sur " + fmt0(e.bud) + mvTxt(envMoved(e));
      else if (mon) { const r = regAt(lines, nm); sub = spentT + " sur " + fmt0(e.bud) + " en " + mL + mvTxt(envMoved(e)) + (r > .004 && Math.abs(r - e.bud) > .5 ? " · " + fmt0(r) + " par mois" : ""); }
      else sub = spentT + " sur " + fmt0(e.bud) + " jusqu'au " + dayShort(e.pe) + mvTxt(envMoved(e)); }
    const due = !e.income && e.main.length === 1 && yearlyUndated(e.main[0].l);
    /* v101 : budget à plusieurs enveloppes (Vacances, Anniversaires) : sous le total, une ligne par enveloppe, comme les autres budgets (« il reste », barre, « dépensés sur ») */
    const envRow = x => { const du = x.l.first ? dueDay(x.l, x.pe) : null, ng = x.rest < 0, mv = lineMoved(x.l, x.ps, x.pe), nm = capF(lineName(x.l));
      const s = (x.spent > .004 ? fmt0(x.spent) + " dépensés" : "rien de dépensé") + (x.plan > .004 ? " et " + fmt0(x.plan) + " à venir" : "") + " sur " + fmt0(x.bud) + (du ? "" : " jusqu'au " + dayShort(x.pe)) + mvTxt(mv);
      return html`<button class="bp-env" aria-label=${nm + " : " + (ng ? "dépassé de " : "il reste ") + fmt0(Math.abs(x.rest)) + ", " + s} onClick=${() => NAV.push({v: "line", id: x.l.id, d: x.ps})}>${lineGlyph(x.l, null, 28, 14)}
        <span class="grow"><span class="bp-h"><span class="bp-n">${nm}${du && html`<span class=${"bw-chip pc p-" + pfam(catColor(x.l.cat))}>${x.l.school ? "🎒 " : ""}le ${dayShort(du)}</span>`}</span><span class="bp-r"><b class=${"amt" + (ng ? " neg" : "")}>${fmt0(Math.abs(x.rest))}</b><small>${ng ? "dépassé" : "il reste"}</small></span></span>
          <${BudBar} col=${catColor(x.l.cat)} tr="color-mix(in srgb, var(--pi) 14%, transparent)" pct=${x.bud > 0 ? x.spent / x.bud : x.spent > 0 ? 1 : 0} ppct=${x.bud > 0 ? x.plan / x.bud : 0} over=${x.act > x.bud + .004} h=${5} />
          <span class="bp-s">${s}</span></span></button>`; };
    const envs = multi ? e.main.slice().sort((p, q) => (p.l.first ? dueDay(p.l, p.pe) : p.pe).localeCompare(q.l.first ? dueDay(q.l, q.pe) : q.pe)) : [];
    return html`<div class="bprow-w"><button class="bprow" onClick=${open}>${par ? html`<${CatGlyph} id=${par} box=${36} s=${17} />` : lineGlyph(first, null, 36, 17)}
      <span class="grow"><span class="bp-h"><span class="bp-n">${b.name}${b.hidden ? html`<span class="tag">masqué</span>` : ""}</span><span class="bp-r"><b class=${"amt" + (neg ? " neg" : mut ? " mut" : "")}>${right}</b>${lab && html`<small>${lab}</small>`}</span></span>
        ${bar && html`<${BudBar} col=${catColor(first?.cat)} tr="color-mix(in srgb, var(--pi) 14%, transparent)" pct=${e.bud > 0 ? e.spent / e.bud : e.spent > 0 ? 1 : 0} ppct=${e.bud > 0 ? e.plan / e.bud : 0} over=${e.act > e.bud + .004} h=${6} />`}
        <span class="bp-s">${sub}</span></span></button>
      ${envs.length > 0 && html`<div class="bp-envs" role="group" aria-label=${"Enveloppes de " + b.name}>${envs.map(envRow)}</div>`}
      ${due && html`<button class="bp-due" aria-label=${"Ajouter une date à " + b.name} onClick=${() => SHEET.open({type: "due", line: e.main[0].l.id})}><${Ic} n="cal" s=${14} />Ajouter une date</button>`}</div>`;
  };
  const accOf = b => (b.accounts || []).filter(id => A().acc[id]).sort((x, y) => order.indexOf(x) - order.indexOf(y))[0] || null;
  const groups = []; for (const b of list) { const k = accOf(b); let g = groups.find(x => x.k === k); if (!g) groups.push(g = {k, list: []}); g.list.push(b); }
  /* En tête de poche : ce qui reste ce mois-ci ; sinon ce qui commence le mois prochain ; sinon ce qui reste dans les enveloppes */
  const ghead = g => { let hb2 = 0, ha2 = 0, hs2 = 0, hp2 = 0, yr = 0, ny = 0, allY = true; const vis = g.list.filter(b => !b.hidden);
    for (const b of vis) { const ls = linesOf(b.id);
      for (const l of ls) { if (l.income || !isMonthly(l)) continue; const x = lineAt(l, d); if (x) { hb2 += x.bud; ha2 += x.act; hs2 += x.spent; hp2 += x.plan; } }
      const e = envAt(ls, d); if (!e.income && e.main.length && !e.main.every(x => isMonthly(x.l))) { yr += e.rest; ny++; if (!e.main.every(x => x.l.dur?.u === "y" || (x.l.dur?.u === "m" && Number(x.l.dur?.n) === 12))) allY = false; } }
    if (hb2 > .004) { const r = r2(hb2 - ha2); return [m === curM ? (r >= 0 ? "Il reste ce mois-ci" : "Dépassé ce mois-ci") : m < curM ? (r >= 0 ? "Il t'est resté en " + mName : "Dépassé en " + mName) : "À dépenser en " + mName, fmt0(Math.abs(r)), fmt0(hs2) + " dépensés" + (hp2 > .004 ? " et " + fmt0(hp2) + " à venir" : "") + " sur " + fmt0(hb2), r < 0]; }
    const up = r2(vis.reduce((s2, b) => s2 + regAt(linesOf(b.id), nm), 0));
    if (up > .004 && !ny) return ["Dès le " + dayShort(nm), fmt0(up), "par mois, rien en " + mL, false];
    if (ny) return [yr >= 0 ? "Il reste" : "Dépassé", fmt0(Math.abs(r2(yr))), ny + (ny > 1 ? " enveloppes" : " enveloppe") + (allY ? " de l'année" : " en cours"), yr < 0];
    return ["", "", "", false]; };
  const poche = g => { const a = g.k && A().acc[g.k], [lb, v, sb, ng] = ghead(g);
    return html`<section class=${"bpoche apoche p-" + (a ? accFam(a) : "none")} aria-label=${a ? a.name : "Sur tous les comptes"}>
      <div class="bp-head"><span class="aic">${a ? (a.type === "carte" ? html`<${Ic} n="card" s=${18} />` : html`<${IcSvg} k=${accGlyph(a)} s=${18} />`) : ALL_IC}</span>
        <span class="grow"><span class="t1">${a ? a.name : "Sur tous les comptes"}</span>${sb && html`<span class="t2">${sb}</span>`}</span>
        ${v && html`<span class="bp-tot"><span>${lb}</span><b class=${ng ? "neg" : ""}>${v}</b></span>`}</div>
      <div class="bkids">${g.list.map(brow)}</div></section>`; };
  const hasHidden = budgets(true).filter(mine).some(b => b.hidden);
  const menu = [...(list.length > 1 ? [["swap", "Réorganiser", "L'ordre des budgets dans chaque compte", () => { setOrd(true); appTop(); }]] : []),
    ...(list.length ? [["trash", "Supprimer des budgets", "Choisir les budgets à supprimer", () => setDel(true)]] : []),
    ...(hasHidden ? [["layers", showHidden ? "Cacher les budgets masqués" : "Afficher les budgets masqués", "Ceux que tu as masqués dans leurs réglages", () => setSH(!showHidden)]] : [])];
  return html`
    <${Top} title="Budgets" sub=${sub} right=${ord ? html`<button class="ibtn" aria-label="Terminer la réorganisation" onClick=${() => setOrd(false)}><${Ic} n="check" /></button>` : del ? html`<button class="ibtn on" aria-label="Terminer" onClick=${() => setDel(false)}><${Ic} n="check" /></button>` : (list.length > 0 || hasHidden) && html`<button class="ibtn" aria-label="Plus d'actions" onClick=${() => SHEET.open({type: "menu", title: "Budgets", items: menu})}><${Ic} n="more" /></button>`} />
    <main class="scr wide">
      <div style="display:flex;align-items:center;gap:10px"><span style="flex:1;min-width:0;display:flex"><${AccPill} cur=${sel} onPick=${setSel} allLbl="Tous les comptes" keep=${keep} tint /></span>
        <label class="chip" style="position:relative;display:inline-flex;align-items:center;gap:4px;text-transform:capitalize;font-weight:600;flex:none">${mName}<span style="display:inline-flex;transform:rotate(-90deg)"><${Ic} n="back" s=${14} /></span>
        <input type="month" value=${m} onInput=${e => e.target.value && setM(e.target.value)} aria-label="Choisir le mois" style="position:absolute;inset:0;opacity:0;min-height:0;width:100%" /></label></div>
      ${m !== curM && html`<button class="link" style="align-self:center" onClick=${() => setM(curM)}>Revenir à ce mois-ci</button>`}
      ${!del && !ord && html`<${RestBanners} only=${mine} />`}
      ${!del && !ord && bdgGroups().filter(g => g.list.some(mine)).map(g => html`<button class="row prow p-peach" onClick=${() => SHEET.open({type: "regroup", gkey: g.key})}><${Ic} n="layers" /><span class="grow"><div class="t1" style="white-space:normal">${g.list.length} budgets suivent la catégorie ${catName(g.cat)}</div><div class="t2" style="white-space:normal">Une dépense est déduite de chacun. Regroupe-les en un seul budget.</div></span><span style="color:var(--pi)">›</span></button>`)}
      ${ord && html`<div class="help">Monte ou descends les budgets : les vignettes suivent cet ordre.${new Set(list.map(pos)).size > 1 ? " Chaque budget se range parmi ceux de son compte." : ""}</div><div class="card">${list.map(ordRow)}</div>`}
      ${list.length > 0 && !ord && (del ? html`<div class="bgrid">${list.map(card)}</div>` : groups.map(poche))}
      ${!list.length && sel && budgets(true).length > 0 && html`<div class="card"><div class="empty"><b>Aucun budget sur ${accName(sel)}</b>Les budgets suivent les comptes choisis dans leurs réglages.<div class="btns" style="margin-top:14px;justify-content:center"><button class="btn" onClick=${() => setSel(null)}>Tous les comptes</button><button class="btn pri" onClick=${() => SHEET.open({type: "bdg"})}>Créer un budget</button></div></div></div>`}
      ${!list.length && !(sel && budgets(true).length > 0) && html`<div class="card"><div class="empty"><b>Pas encore de budget</b>Un budget est une enveloppe : un montant par mois (ou par an) pour une ou plusieurs catégories, sur les comptes que tu choisis. Ce qui reste à dépenser alimente ton Cash.<div style="margin-top:14px"><button class="btn pri" onClick=${() => SHEET.open({type: "bdg"})}>Créer un budget</button></div></div></div>`}
      ${ord && html`<button class="link" style="align-self:center" onClick=${() => setOrd(false)}>Terminer</button>`}
      ${list.length > 0 && !del && !ord && html`<p class="help" style="text-align:center">Touche un budget pour ses dépenses et son montant ; une enveloppe de l'année pour le détail de ses dates.</p>`}
      <${QuickEntry} kind="bdg" acc=${mainAcc()} />
    </main>`;
}
function BudgetView({id}) {
  const b = A().bdg[id];
  if (!b) return html`<${Top} title="Budget" back /><main class="scr"><div class="empty">Ce budget n'existe plus.</div></main>`;
  return html`<${EnvDetail} key=${id} b=${b} lines=${linesOf(id)} />`;
}
function LineView({id, d}) {
  const l = lineById(id);
  if (!l) return html`<${Top} title="Ligne" back /><main class="scr"><div class="empty">Cette ligne n'existe plus.</div></main>`;
  return html`<${EnvDetail} key=${id} b=${budgetOf(l)} lines=${[l]} line=${l} d0=${d} />`;
}
/* Barres des dernières périodes : dépensé, et le montant prévu en pointillés. Touche une barre pour revoir cette période. */
function HistBars({bars, sel, col, income, onPick}) {
  const H = 84, max = Math.max(1, ...bars.map(x => Math.max(x.bud, x.act)));
  return html`<div class="hbars" role="group" aria-label="Historique">${bars.map(x => { const on = x.ps === sel, over = !income && x.act > x.bud + .004;
    return html`<button class=${"hb" + (on ? " on" : "")} aria-pressed=${on ? "true" : "false"} aria-label=${capF(x.name) + " : " + fmt0(x.act) + (income ? " reçus" : " dépensés") + " sur " + fmt0(x.bud)} onClick=${() => onPick(x)}>
      <span class="hp" style=${`height:${H + 16}px`}><i style=${`height:${Math.max(2, x.act / max * H)}px;background:${over ? "var(--neg)" : on ? col : `color-mix(in srgb, ${col} 38%, var(--surface2))`}`}></i>${x.bud > 0 && html`<b style=${`bottom:${x.bud / max * H}px`}></b>`}<span class="hv" style=${`bottom:${Math.max(2, x.act / max * H) + 3}px`}>${Math.round(x.act)}</span></span>
      <span class="hl">${x.short}</span></button>`; })}</div>`;
}
function EnvDetail({b, lines, line, d0}) {
  const t = today();
  const [d, setD] = useState(() => { const p = d0 && lines[0] && periodAt(lines[0], d0); return !p || (p[0] <= t && p[1] >= t) ? t : p[1] < t ? p[1] : p[0]; });
  const [all, setAll] = useState(false);
  const e = envAt(lines, d), ref = e.l || lines[0], w = durWords(ref?.dur), col = e.income ? "var(--pos)" : budColor(b);
  const cur = !!e.ps && e.ps <= t && e.pe >= t, single = e.main.length === 1, x1 = single ? e.main[0] : null;
  /* Lignes aux périodes différentes (séjours d'un budget regroupé) : pas de période commune à afficher (v64) */
  const mixed = new Set(e.main.map(x => x.pe)).size > 1;
  const pr = envPr(b, lines), off = lines.filter(l => !periodAt(l, d));
  /* Dépenses de la période : opérations passées et échéances à venir */
  const txs = [], seen = new Set();
  for (const x of e.main) { for (const tx of lineTxs(x.l, x.ps, x.pe)) if (!seen.has(tx.id)) { seen.add(tx.id); txs.push(tx); }
    for (const o of linePlanOccs(x.l, x.ps, x.pe)) if (!seen.has(o.id)) { seen.add(o.id); txs.push(o); } }
  txs.sort((p, q) => q.date.localeCompare(p.date));
  /* Les six dernières périodes, jusqu'à celle d'aujourd'hui (ou celle affichée si elle est après) */
  const bars = [];
  if (ref) { let p = periodAt(ref, t) || periodsOf(ref, ref.start, t).slice(-1)[0] || null; if (e.ps && (!p || e.ps > p[0])) p = [e.ps, e.pe];
    while (p && bars.length < 6) { const s = envAt(lines, p[0]); if (s.main.length) bars.unshift({ps: p[0], pe: p[1], bud: s.bud, act: s.act, name: budPer(ref, p[0], p[1]), short: perShort(ref, p[0])}); p = prevPeriod(ref, p[0]); } }
  const pick = x => setD(x.ps <= t && x.pe >= t ? t : x.pe < t ? x.pe : x.ps);
  const dl = cur ? daysBetween(t, e.pe) + 1 : 0, carry = x1 ? r2(x1.bud - baseAmt(x1.l, x1.ps) - lineMoved(x1.l, x1.ps, x1.pe) - (supOk(x1.l) ? supAt(x1.l, ym(x1.ps)) : 0)) : 0;
  /* Virements à deux catégories de la période (v70) */
  const mvs = e.ps && !e.income ? e.main.flatMap(x => lineMoves(x.l, x.ps, x.pe)) : [], mvSum = envMoved(e);
  const mvTxt = mvSum > .004 ? ` · dont ${fmt0(mvSum)} reçus` : mvSum < -.004 ? ` · ${fmt0(-mvSum)} versés` : "";
  const mvIn = mvs.some(x => x.v > 0), mvOut = mvs.some(x => x.v < 0), mvH = (mvIn && mvOut ? "Reçus et versés " : mvIn ? "Reçus " : "Versés ") + (e.ps ? perOf(ref, e.ps, e.pe) : "");
  const mvOpen = x => x.t.virtual ? SHEET.open({type: "op", kind: "tx", occ: x.t, acc: x.acc}) : SHEET.open({type: "op", kind: "tx", src: A().tx[x.t.id] || x.t, acc: x.acc});
  const mvSub = x => dayShort(x.d) + " · " + (x.kind === "feed" ? "revenu qui alimente le budget" : (x.v > 0 ? "← " : "→ ") + accName(x.other) + (x.ocats.length ? " · " + x.ocats.map(catName).join(", ") : "")) + (x.t.virtual ? " · prévu" : "");
  const heroTxt = !e.ps ? "" : mixed ? fmt(e.spent) + " dépensés" + (e.plan > .004 ? " · " + fmt(e.plan) + " prévus" : "") + " · " + e.main.length + " enveloppes en cours" : e.income ? (e.rest > 0 ? `Encore ${fmt(e.rest)} attendus` : "Objectif atteint")
    : e.ps > t ? (e.plan > .004 ? fmt(e.plan) + " déjà prévus" : "Pas encore commencé")
    : fmt(e.spent) + " dépensés" + (e.plan > .004 ? " · " + fmt(e.plan) + " à venir" : "") + (cur && e.rest > 0 && dl > 0 ? ` · environ ${fmt0(e.rest / dl)} par jour jusqu'au ${e.pe.slice(0, 7) === t.slice(0, 7) ? P(e.pe).getDate() : dayShort(e.pe)}` : "");
  const amtRow = x => html`<button class="benv-amt" aria-label=${"Modifier le montant de " + lineName(x.l) + " : " + fmt0(baseAmt(x.l, x.ps)) + " " + durLabel(x.l.dur)} onClick=${() => SHEET.open({type: "amt", line: x.l.id, d})}>${fmt0(baseAmt(x.l, x.ps))}<${Ic} n="edit" s=${14} /></button>`;
  const lineRows = xs => html`<div class="card">${xs.map(x => html`<div class="row" style="padding:0 6px 0 0;gap:0">
    <button class="benv-li" onClick=${() => NAV.push({v: "line", id: x.l.id, d: x.ps})}>${lineGlyph(x.l, x.l.income ? "var(--pos)" : budColor(b))}
      <span class="grow" style="min-width:0;display:flex;flex-direction:column;gap:5px"><span><div class="t1">${capF(lineName(x.l))}</div><div class="t2" style=${!x.l.income && x.rest < 0 ? "color:var(--neg)" : ""}>${x.l.first ? "le " + dayShort(dueDay(x.l, x.pe)) + " · " : mixed ? "jusqu'au " + dayShort(x.pe) + " · " : ""}${fmt0(x.act)} ${x.l.income ? "reçus" : "dépensés"} · ${x.l.income ? (x.rest > 0 ? "encore " + fmt0(x.rest) : "atteint") : x.rest >= 0 ? "reste " + fmt0(x.rest) : "dépassé de " + fmt0(-x.rest)}</div></span>
      <${BudBar} col=${x.l.income ? "var(--pos)" : budColor(b)} pct=${x.bud > 0 ? x.spent / x.bud : x.spent > 0 ? 1 : 0} ppct=${x.bud > 0 ? x.plan / x.bud : 0} over=${!x.l.income && x.act > x.bud + .004} h=${6} /></span></button>
    ${amtRow(x)}</div>`)}</div>`;
  /* Réglages */
  const tgt = line ? [line] : lines.filter(l => !l.income), carryOn = tgt.length > 0 && tgt.every(l => l.carry);
  const setCarry = v => Store.bulk(tgt.map(l => ["put", {...A().bud[l.id], carry: v}]));
  const prAll = !!b.prorata || (lines.length > 0 && lines.every(l => l.prorata)), prSome = lines.filter(l => l.prorata);
  const setPr = v => Store.bulk([["put", {...A().bdg[b.id], prorata: v}], ...(v ? [] : prSome.map(l => ["put", {...A().bud[l.id], prorata: false}]))]);
  const prWho = `ton virement au ${accName(halfJoint())} et la ligne ${deN((PR()?.name || "").trim() || "l'autre personne")}`;
  const catAct = () => line || lines.length === 1 ? SHEET.open({type: "line", id: (line || lines[0]).id}) : lines.length ? SHEET.open({type: "bdgLines", budget: b.id}) : SHEET.open({type: "line", budget: b.id});
  return html`
    <${Top} title=${line ? lineName(line) : b.name} sub=${line ? b.name : capF(bAccLabel(b)) + (pr ? " · au prorata" : "")} back right=${line
      ? html`<button class="ibtn" aria-label="Modifier la ligne" onClick=${() => SHEET.open({type: "line", id: line.id})}><${Ic} n="edit" /></button>`
      : html`<button class="ibtn" aria-label="Actions du budget" onClick=${() => SHEET.open({type: "bdgActions", id: b.id})}><${Ic} n="more" /></button>`} />
    <main class="scr">
      ${e.main.length > 0 && html`<section class="card" style="padding:16px 18px;display:flex;flex-direction:column;gap:10px" aria-label="Situation">
        <span class="t2" style="margin:0">${mixed ? "En cours" : capF(budPer(ref, e.ps, e.pe))} · ${e.income ? "reçu" : e.rest >= 0 ? "il reste" : "dépassé de"}</span>
        <span style="display:flex;align-items:baseline;gap:8px;flex-wrap:wrap"><span class="amt" style=${"font-size:38px;text-align:left;letter-spacing:-.02em;line-height:1.05;color:" + (e.income ? "var(--ink)" : remCol(e.rest, e.bud))}>${fmt0(e.income ? e.act : Math.abs(e.rest))}</span><span class="muted" style="font-size:14px;font-weight:600">sur ${fmt0(e.bud)}</span></span>
        <${BudBar} col=${col} pct=${e.bud > 0 ? e.spent / e.bud : e.spent > 0 ? 1 : 0} ppct=${e.bud > 0 ? e.plan / e.bud : 0} over=${!e.income && e.act > e.bud + .004} h=${10} />
        <span class="t2" style="margin:0;white-space:normal">${heroTxt}${carry ? ` · dont report ${fmt(carry, true)}` : ""}${mvTxt}</span>
        ${single && html`<button class="benv-mrow" onClick=${() => SHEET.open({type: "amt", line: x1.l.id, d})}><span class="grow">Montant : <b>${fmt0(baseAmt(x1.l, x1.ps) + (supOk(x1.l) ? supAt(x1.l, ym(x1.ps)) : 0))} ${durLabel(x1.l.dur)}</b>${supOk(x1.l) && supAt(x1.l, ym(x1.ps)) > 0 ? html`<span class="t2" style="display:block">dont ${fmt0(supAt(x1.l, ym(x1.ps)))} de supplément</span>` : ""}${x1.l.ov && x1.l.ov[x1.ps] != null ? html`<span class="t2" style="display:block">ajusté pour ${budPer(ref, x1.ps, x1.pe)}, d'habitude ${fmt0(baseAmt({...x1.l, ov: {}}, x1.ps))}</span>` : ""}</span><span class="benv-go"><${Ic} n="edit" s=${15} />Modifier</span></button>`}
      </section>`}
      ${single && supOk(x1.l) && html`<${SupCard} l=${x1.l} k=${ym(x1.ps)} />`}
      ${single && x1.l.first && !x1.l.income && (du => html`<div class="card duecard"><${Ic} n="cal" /><span class="grow"><div class="t1">Dépense prévue le ${dayShort(du)}${du.slice(0, 4) !== t.slice(0, 4) ? " " + du.slice(0, 4) : ""}</div>${x1.l.school && html`<div class="t2">🎒 ${x1.l.school.edge === "fin" ? "Dernier" : "Premier"} jour des vacances ${VAC_N[x1.l.school.v][1]} (zone C)</div>`}<div class="t2" style="white-space:normal">${du >= t ? (x1.rest > .004 ? "Les Prévisions y retirent les " + fmt0(x1.rest) + " qui restent" : "Tout est déjà dépensé ou prévu") : "Date passée : ce qui reste est réservé jusqu'à la fin du mois"}${x1.l.once ? "" : " · chaque année"}${x1.l.mv && x1.l.mv[x1.ps] ? " · dont " + fmt0(x1.l.mv[x1.ps]) + " ajoutés" : ""}</div></span></div>`)(dueDay(x1.l, x1.pe))}
      ${e.ps && !cur && html`<button class="link" style="align-self:center;margin-top:-8px" onClick=${() => setD(t)}>Revenir ${w.cur === "ce mois-ci" ? "à ce mois-ci" : "à aujourd'hui"}</button>`}
      ${!single && e.main.length > 0 && html`<section><div class="sec-h"><h2>${e.income ? "Revenus attendus" : mixed ? "Enveloppes" : "Catégories"}</h2><span class="t2">touche le montant pour le changer</span></div>${lineRows(mixed ? e.main.slice().sort((p, q) => p.pe.localeCompare(q.pe)) : e.main)}</section>`}
      ${!e.income && e.inc.length > 0 && html`<section><div class="sec-h"><h2>Revenus attendus</h2></div>${lineRows(e.inc)}</section>`}
      ${e.ps && html`<section class="card" style="padding-top:4px"><div class="sec-h" style="margin:12px 16px 6px"><h2>${mixed ? "Dépenses des enveloppes en cours" : (e.income ? "Rentrées " : "Dépenses ") + perOf(ref, e.ps, e.pe)}</h2>${txs.length > 0 && html`<span class="t2">${txs.length} opération${txs.length > 1 ? "s" : ""}</span>`}</div>
        ${txs.length ? (all ? txs : txs.slice(0, 6)).map(tx => html`<${TxRow} t=${tx} showAcc />`) : html`<div class="empty" style="padding:14px 18px 20px;font-size:14px">Rien pour l'instant.</div>`}
        ${txs.length > 6 && !all && html`<button class="row" style="justify-content:center;color:var(--accent);font-weight:600;min-height:48px" onClick=${() => setAll(true)}>Voir les ${txs.length} opérations</button>`}
      </section>`}
      ${mvs.length > 0 && html`<section class="card" style="padding-top:4px" aria-label="Reçus et versés"><div class="sec-h" style="margin:12px 16px 6px"><h2>${mvH}</h2><span class="t2" style=${mvSum > 0 ? "color:var(--pos);font-weight:700" : ""}>${mvSum >= 0 ? "+" : "−"}${fmt0(Math.abs(mvSum))}</span></div>
        ${mvs.map(x => html`<button class="row mvrow" onClick=${() => mvOpen(x)}><${CatGlyph} id=${x.cat} box=${40} s=${18} /><span class="grow" style="min-width:0"><div class="t1">${x.t.name || "Virement"}</div><div class="t2" style="white-space:normal">${mvSub(x)}</div></span><span class="amt" style=${"font-weight:700" + (x.v > 0 ? ";color:var(--pos)" : "")}>${fmt(x.v, true)}</span></button>`)}
        <p class="help" style="margin:4px 16px 14px">Ils changent le montant du budget, pas ce qui a été dépensé.</p></section>`}
      ${bars.length > 1 && !mixed && html`<section class="card" style="padding:12px 16px 14px"><div class="sec-h" style="margin:0 0 8px"><h2>${w.hist}</h2></div>
        <${HistBars} bars=${bars} sel=${e.ps} col=${col} income=${e.income} onPick=${pick} />
        <p class="help" style="margin:10px 0 0">Pointillés : le montant prévu. Touche une barre pour revoir cette période.</p></section>`}
      ${!lines.length && html`<div class="card"><div class="empty"><b>Aucune catégorie</b>Ajoute la catégorie que ce budget doit suivre.<div class="btns" style="margin-top:14px"><button class="btn" onClick=${() => addMissing(b)}>Toutes les catégories</button><button class="btn pri" onClick=${() => SHEET.open({type: "line", budget: b.id})}>Ajouter une catégorie</button></div></div></div>`}
      ${off.length > 0 && html`<section><div class="sec-h"><h2>Pas en cours à cette date</h2></div><div class="card">${off.map(l => html`<button class="row planned" onClick=${() => SHEET.open({type: "line", id: l.id})}><span class="grow"><div class="t1">${lineName(l)}</div><div class="t2">${l.start > d ? "commence le " + dayShort(l.start) + " " + l.start.slice(0, 4) : "terminée le " + dayShort(l.end) + " " + l.end.slice(0, 4)}</div></span><span class="muted">›</span></button>`)}</div></section>`}
      <section><div class="sec-h"><h2>Réglages</h2></div><div class="card setcard">
        <button class="row" onClick=${catAct}><span class="grow t1">${!line && lines.length > 1 ? "Catégories" : "Catégorie et période"}</span><span class="t2" style="max-width:55%">${line ? lineName(line) + ", " + durLabel(line.dur) : lines.length ? lines.map(lineName).join(", ") + (lines.length === 1 ? ", " + durLabel(lines[0].dur) : "") : "à ajouter"}</span><span class="muted">›</span></button>
        ${!line && html`<button class="row" onClick=${() => SHEET.open({type: "bdg", id: b.id})}><span class="grow t1">Comptes</span><span class="t2" style="max-width:55%">${capF(bAccLabel(b))}</span><span class="muted">›</span></button>`}
        ${tgt.length > 0 && html`<${Toggle} on=${carryOn} set=${setCarry} label="Reporter le reste" sub=${`Ce qui n'est pas dépensé s'ajoute ${w.nxt}, un dépassement s'en retire.`} />`}
        ${prLineOk(b.id) && (line
          ? (b.prorata ? html`<div class="row" style="min-height:0"><span class="t2" style="white-space:normal">Tout le budget « ${b.name} » est au prorata des salaires.</span></div>`
            : html`<${Toggle} on=${!!line.prorata} set=${v => Store.put({...A().bud[line.id], prorata: v})} label="Au prorata des salaires" sub=${line.prorata ? "Comptée chaque mois dans " + prWho + "." : "Partager cette enveloppe au prorata de vos salaires."} />`)
          : html`<${Toggle} on=${prAll} set=${setPr} label="Au prorata des salaires" sub=${prAll ? "Compté chaque mois dans " + prWho + "." : prSome.length ? "Seulement pour : " + prSome.map(lineName).join(", ") + ". Active pour tout le budget." : "Partager ce budget au prorata de vos salaires."} />`)}
        ${!line && html`<button class="row" onClick=${() => SHEET.open({type: "bdgActions", id: b.id})}><span class="grow t1">Plus d'options</span><span class="t2">dates, moyenne, supprimer…</span><span class="muted">›</span></button>`}
      </div></section>
    </main>`;
}
/* « Modifier le montant » : nouveau montant, et à partir de quand */
function AmtSheet({line, d, close}) {
  const l = lineById(line), t = today(), dd = d || t;
  const p = l ? (periodAt(l, dd) || periodsOf(l, dd, dd)[0] || null) : null;
  const [v, setV] = useState(() => l && p ? amtStr(baseAmt(l, p[0])) : "");
  const [mode, setMode] = useState("from"), [err, setErr] = useState("");
  if (!l || !p) return html`<${Sheet} title="Montant" close=${close}><div class="empty">Cette ligne n'a pas de période à cette date.</div></${Sheet}>`;
  const [ps, pe] = p, b = budgetOf(l), w = durWords(l.dur), cur = ps <= t && pe >= t;
  const base = baseAmt(l, ps), habit = baseAmt({...l, ov: {}}, ps), hasOv = l.ov?.[ps] != null;
  const nps = addDays(pe, 1), np = !l.end || nps <= l.end ? (periodAt(l, nps) || [nps, nps]) : null;
  const N = budPer(l, ps, pe), NN = np ? budPer(l, np[0], np[1]) : "", after = np ? baseAmt({...l, ov: {}}, nps) : habit;
  const x = calc(v || "0"), ok = !isNaN(x) && x >= 0, X = ok ? fmt0(x) : "…";
  const avg = avgLine(l, ps), carry = r2(lineBudget(l, ps) - base - (supOk(l) ? supAt(l, ym(ps)) : 0));
  const opts = [
    ["once", (cur ? capF(w.cur) : capF(N)) + " seulement", `${capF(N)} passe à ${X}, puis retour à ${fmt0(after)}`],
    ["from", cur ? w.fromCur : "À partir " + deN(N), `${capF(N)} et ${w.after} : ${X}`],
    ...(np ? [["next", cur ? w.fromNext : "À partir " + deN(NN), `${capF(N)} reste à ${fmt0(base)}, ${X} dès ${NN}`]] : []),
  ];
  const save = () => {
    if (!ok) return setErr("Le montant doit être un nombre positif ou 0.");
    const val = r2(x);
    if (mode === "once" && Math.abs(val - habit) < .005) { const o = A().bud[l.id], ov = {...(o.ov || {})}; delete ov[ps]; Store.put({...o, ov}); }
    else setLineAmount(l.id, val, mode, ps, pe);
    close(); toast("Montant enregistré");
  };
  const back = () => { const o = A().bud[l.id], ov = {...(o.ov || {})}; delete ov[ps]; Store.put({...o, ov}); close(); toast(capF(N) + " revient à " + fmt0(habit)); };
  return html`<${Sheet} title=${linesOf(l.budget).length > 1 ? lineName(l) : b.name} close=${close} right=${html`<button class="link" onClick=${save}>Enregistrer</button>`}>
    <label class="lb" for="am-v">${l.income ? "Montant attendu " : "Nouveau montant "}${w.sl.replace("/ ", "par ")}</label>
    <div style="display:flex;align-items:baseline;gap:6px;border-bottom:2px solid var(--accent);padding-bottom:4px"><input id="am-v" class="amount-in" style="text-align:left;flex:1;min-width:0" inputmode="decimal" value=${v} onInput=${e => { setV(e.target.value); setErr(""); }} /><span class="amt muted" style="font-size:30px">€</span></div>
    <div class="help">Avant : ${fmt0(base)}${hasOv ? ` (ajusté pour ${N}, d'habitude ${fmt0(habit)})` : ""}${avg > 0 ? html` · moyenne ${w.last} : <button type="button" class="link" style="font-size:inherit;padding:0" aria-label=${"Utiliser la moyenne : " + fmt0(avg)} onClick=${() => setV(amtStr(Math.round(avg)))}>${fmt0(avg)}</button>` : ""}${carry ? ` · report ${fmt(carry, true)} en plus` : ""}</div>
    <div class="lb" id="am-q" style="margin-top:6px;font-size:15px;color:var(--ink)">À partir de quand ?</div>
    <div role="radiogroup" aria-labelledby="am-q" style="display:flex;flex-direction:column;gap:8px">${opts.map(([k, tt, s]) => html`<button type="button" role="radio" aria-checked=${mode === k ? "true" : "false"} class=${"pick" + (mode === k ? " on" : "")} onClick=${() => setMode(k)}><span class="rad"></span><span class="grow" style="min-width:0"><div class="t1">${tt}</div><div class="t2" style="white-space:normal">${s}</div></span></button>`)}</div>
    ${prLineOk(l.budget) && (l.prorata || b.prorata) && html`<div class="help" style="display:flex;gap:8px;align-items:flex-start"><${Ic} n="users" s=${16} /><span>Au prorata : ton virement et la ligne ${deN((PR()?.name || "").trim() || "l'autre personne")} seront recalculés.</span></div>`}
    ${err && html`<div class="banner" role="alert">${err}</div>`}
    <button class="btn pri" onClick=${save}>Enregistrer</button>
    ${hasOv && html`<button class="btn" onClick=${back}>Revenir à ${fmt0(habit)} pour ${N}</button>`}
  </${Sheet}>`;
}
function BdgLines({budget, close}) {
  const b = A().bdg[budget], ls = linesOf(budget), t = today();
  const go = f => { close(); setTimeout(f, 30); };
  return html`<${Sheet} title="Catégories" close=${close} left=${html`<button class="link" onClick=${close}>Fermer</button>`}>
    <div class="help">« ${b?.name || "Budget"} » suit les opérations de ces catégories. Touche une ligne pour changer sa catégorie, sa période ou ses dates.</div>
    <div class="card">${ls.map(l => html`<button class="row" onClick=${() => go(() => SHEET.open({type: "line", id: l.id}))}>${lineGlyph(l, l.income ? "var(--pos)" : b ? budColor(b) : null)}<span class="grow"><div class="t1">${capF(lineName(l))}</div><div class="t2">${fmt0(baseAmt(l, (periodAt(l, t) || [l.start])[0]))} ${durLabel(l.dur)}${l.income ? " · revenu attendu" : ""}</div></span><span class="muted">›</span></button>`)}</div>
    <button class="btn" onClick=${() => go(() => SHEET.open({type: "line", budget}))}><${Ic} n="plus" s=${18} />Ajouter une catégorie</button>
  </${Sheet}>`;
}
/* Regrouper des budgets qui suivent la même catégorie (maquette 1b « Regrouper », v64) */
function RegroupSheet({gkey, close}) {
  const [g] = useState(() => bdgGroups().find(x => x.key === gkey) || null);
  const [names, setNames] = useState(() => g ? Object.fromEntries(g.list.map(b => [b.id, grpSubName(b.name, catName(g.cat))])) : {});
  const [loose] = useState(() => g ? grpLoose(g) : []);
  const [pick, setPick] = useState(() => g ? Object.fromEntries(loose.map(x => [x.key, grpGuess(g, x.date)])) : {});
  const [busy, setBusy] = useState(false);
  if (!g) return html`<${Sheet} title="Regrouper" close=${close}><div class="empty">Ces budgets sont déjà regroupés.</div></${Sheet}>`;
  const cn = catName(g.cat), seen = new Set(), clash = g.list.some(b => { const n = norm((names[b.id] || "").trim()); if (!n || seen.has(n)) return true; seen.add(n); return false; });
  const go = async () => { if (clash || busy) return; setBusy(true); const id = await mergeBudgets(g, names, pick); close(); toast("Budgets regroupés dans « " + capF(cn) + " »"); setTimeout(() => NAV.push({v: "budget", id}), 40); };
  const ignore = () => { Store.put({...S(), k: "set", id: "set_main", grpIgnore: [...(S().grpIgnore || []), g.key]}); close(); };
  const n = g.list.length, nl = loose.length;
  return html`<${Sheet} title="Regrouper" close=${close} left=${html`<button class="link" onClick=${close}>Plus tard</button>`}>
    <div class="row prow p-peach" style="align-items:flex-start;cursor:default;flex:none"><${Ic} n="layers" /><span class="grow"><div class="t1" style="white-space:normal">${n} budgets suivent la catégorie ${cn}</div><div class="t2" style="white-space:normal;line-height:1.45">Une dépense de cette catégorie est déduite de chacun d'eux. Regroupés, chaque dépense ne compte que pour une seule enveloppe.</div></span></div>
    <div class="fgh" style="padding:4px 4px 0">Chaque budget devient une ligne de « ${capF(cn)} »</div>
    <div class="card" style="padding:4px 0;flex:none">${g.list.map(b => html`<div class="grp-row">${lineGlyph(linesOf(b.id)[0], null, 34, 17)}<span class="grow" style="min-width:0;font-size:14.5px">${b.name}</span><span class="muted" aria-hidden="true">›</span>
      <input aria-label=${"Nouveau nom pour " + b.name} value=${names[b.id]} onInput=${e => { const v = e.target.value; setNames(o => ({...o, [b.id]: v})); }} /></div>`)}</div>
    ${clash && html`<div class="help" role="alert" style="color:var(--neg)">Donne un nom différent à chaque ligne.</div>`}
    <ol style="flex:none;margin:0;padding:0 4px 0 22px;display:flex;flex-direction:column;gap:8px;font-size:14.5px;line-height:1.45">
      <li>Chaque ligne devient une sous-catégorie de ${cn}.</li>
      <li>Les ${n} budgets deviennent un seul budget « ${capF(cn)} », avec les mêmes montants et les mêmes dates.</li>
      <li>Les opérations et échéances rattachées à un de ces budgets passent dans leur ligne.</li>
      ${nl > 0 && html`<li>${nl === 1 ? "Une opération" : nl + " opérations"} de ${cn} sans budget précis : choisis ci-dessous.</li>`}
    </ol>
    ${nl > 0 && html`<div class="fgh" style="padding:4px 4px 0">À classer</div><div class="card" style="padding:4px 0;flex:none">${loose.map(x => html`<div class="grp-row" style="flex-wrap:wrap">
      <span class="grow" style="min-width:0"><div class="t1">${x.d.name}</div><div class="t2">${x.sch ? "échéance · " : ""}${dayShort(x.date)} ${(x.date || "").slice(0, 4)} · ${fmt(x.sp.amount)}</div></span>
      <select aria-label=${"Ligne pour " + x.d.name} value=${pick[x.key] || ""} onChange=${e => { const v = e.target.value; setPick(o => ({...o, [x.key]: v})); }} style="width:auto;min-height:40px">
        ${g.list.map(b => html`<option value=${b.id}>${(names[b.id] || "").trim() || b.name}</option>`)}<option value="">Aucune</option></select></div>`)}</div>
      <div class="help">« Aucune » : elle reste dans ${cn} et ne compte dans aucune enveloppe.</div>`}
    <div class="help">Tu peux revenir en arrière : Réglages › Annuler une modification.</div>
    <button class="btn pri" disabled=${clash || busy} onClick=${go}><${Ic} n="layers" s=${18} />Regrouper en un budget « ${capF(cn)} »</button>
    <button class="link" style="align-self:center" onClick=${ignore}>Ne plus le proposer pour ces budgets</button>
  </${Sheet}>`;
}
function LineTxView({id, ps, pe}) {
  const l = lineById(id); if (!l) return html`<${Top} title="Opérations" back />`;
  const list = lineTxs(l, ps, pe);
  return html`<${Top} title=${lineName(l)} sub=${periodLabel(ps, pe) + " · " + fmt(lineActual(l, ps, pe))} back />
    <main class="scr"><div class="card">${list.length ? list.map(t => html`<${TxRow} t=${t} showAcc />`) : html`<div class="empty">Aucune opération sur cette période.</div>`}</div>
    <p class="help">Une part peut être rattachée au mois précédent ou suivant, ou exclue des budgets, depuis la fiche de l'opération.</p></main>`;
}
function BdgSheet({id, pre, close}) {
  const b0 = id ? A().bdg[id] : null;
  const ls0 = b0 ? linesOf(b0.id) : [];
  const same = k => ls0.length && ls0.every(l => (l[k] || "") === (ls0[0][k] || "")) ? (ls0[0][k] || "") : null;
  const s0 = b0 ? (ls0.length ? same("start") : b0.start || "") : ym(today()) + "-01", e0 = b0 ? (ls0.length ? same("end") : b0.end || "") : "";
  const [rows, setRows] = useState(() => pre && pre.lines?.length ? pre.lines.map(l => ({cat: l.cat, amt: l.amount ? amtStr(l.amount) : ""})) : [{cat: null, amt: ""}]), [dur, setDur] = useState(pre?.dur || "m");
  const setRow = (i, o) => setRows(r => r.map((x, j) => j === i ? {...x, ...o} : x));
  const [f, setF] = useState(() => ({...(b0 ? {...clone(b0), accounts: (b0.accounts || []).filter(id => A().acc[id])} : {name: pre?.name || "", emoji: "🎯", accounts: pre?.accounts || [], hidden: false, remaining: true, remAcc: "", color: pre?.color || null}), start: pre?.start || s0 || "", end: pre?.end || e0 || ""}));
  const set = (k, v) => setF(o => ({...o, [k]: v}));
  const [err, setErr] = useState("");
  const tog = a => set("accounts", f.accounts.includes(a) ? f.accounts.filter(x => x !== a) : [...f.accounts, a]);
  const save = () => {
    if (!f.name.trim()) return setErr("Donne un nom au budget.");
    if (f.start && f.end && f.end < f.start) return setErr("La date de fin est avant le début.");
    const b = {...(b0 || {}), k: "bdg", id: b0?.id || uid("bdg"), name: f.name.trim(), emoji: f.emoji || "🎯", color: f.color || (b0 ? b0.color || null : BUD_COLORS[budgets(true).length % BUD_COLORS.length]), accounts: f.accounts, noCards: !!f.noCards, hidden: !!f.hidden, prorata: !!f.prorata && prOn() && f.accounts.some(x => prAccs().has(x)), remaining: f.remaining !== false, remAcc: null, payWith: f.payWith || null, order: f.order ?? Object.keys(A().bdg).length, start: f.start || null, end: f.end || null};
    delete b.endOn;
    const ops = [["put", b]];
    if (!b0) { const seen = new Set(); for (const r of rows) { if (!r.cat || seen.has(r.cat)) continue; seen.add(r.cat); const v = calc(r.amt || "0"); const c = cat(r.cat); ops.push(["put", {k: "bud", id: uid("bud"), budget: b.id, cat: r.cat, amount: isNaN(v) ? 0 : Math.abs(v), income: (c?.type || cat(c?.parent)?.type) === "rev", carry: false, start: f.start || ym(today()) + "-01", end: f.end || null, dur: {n: 1, u: dur}, hist: []}]); } }
    const chS = f.start && f.start !== (s0 || ""), chE = f.end !== (e0 ?? "") && !(e0 === null && !f.end);
    if (chS || chE) for (const l of ls0) { const o = {...A().bud[l.id]}; if (chS) o.start = f.start; if (chE) o.end = f.end || null; ops.push(["put", o]); }
    Store.bulk(ops); close(); if (b0 && (chS || chE) && ls0.length) toast("Dates appliquées aux " + ls0.length + " lignes"); if (!b0) setTimeout(() => NAV.push({v: "budget", id: b.id}), 30);
  };
  return html`<${Sheet} title=${b0 ? "Modifier le budget" : "Nouveau budget"} close=${close} right=${html`<button class="link" onClick=${save}>Enregistrer</button>`}>
    <div class="grid2" style="grid-template-columns:72px 1fr"><${Field} label="Icône" id="bg-e"><input id="bg-e" value=${f.emoji} onInput=${e => set("emoji", e.target.value)} style="text-align:center;font-size:22px" /></${Field}>
      <${Field} label="Nom" id="bg-n"><input id="bg-n" value=${f.name} onInput=${e => set("name", e.target.value)} placeholder="Ex. Foyer, Perso, Vacances" /></${Field}></div>
    <div class="field"><span class="lb">Couleur</span><div style="display:flex;flex-wrap:wrap;gap:10px">${BUD_COLORS.map(c => { const cur = f.color || (b0 ? budColor(b0) : BUD_COLORS[budgets(true).length % BUD_COLORS.length]); return html`<button type="button" aria-label=${"Couleur " + c} aria-pressed=${cur === c} onClick=${() => set("color", c)} style=${`width:34px;height:34px;border-radius:50%;background:${c};border:3px solid ${cur === c ? "var(--ink)" : "transparent"};box-shadow:inset 0 0 0 2px var(--surface)`}></button>`; })}</div></div>
    ${!b0 && html`<div class="field"><span class="lb">Catégories</span>
      ${rows.map((r, i) => html`<div style="display:flex;flex-direction:column;gap:8px;padding:10px;border:1px solid var(--line);border-radius:16px;background:var(--surface)">
        <${CatField} id=${"bg-c" + i} v=${r.cat} set=${v => setRow(i, {cat: v})} />
        ${r.cat && html`<div style="display:flex;gap:8px;align-items:center"><input id=${"bg-a" + i} inputmode="decimal" placeholder="Montant" aria-label=${"Montant pour " + catName(r.cat)} value=${r.amt} onInput=${e => setRow(i, {amt: e.target.value})} style="flex:1" /><span class="muted" style="white-space:nowrap;font-weight:600">€ / ${dur === "m" ? "mois" : dur === "w" ? "semaine" : "an"}</span>${rows.length > 1 && html`<button type="button" class="ibtn plain" aria-label="Retirer" onClick=${() => setRows(rows.filter((_, j) => j !== i))}><${Ic} n="x" s=${18} /></button>`}</div>`}
      </div>`)}
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><button type="button" class="link" onClick=${() => setRows([...rows, {cat: null, amt: ""}])}>+ Ajouter une catégorie</button>
        <select aria-label="Période" value=${dur} onChange=${e => setDur(e.target.value)} style="width:auto;min-height:36px;padding:6px 10px"><option value="m">par mois</option><option value="w">par semaine</option><option value="y">par an</option></select></div>
      <div class="help">Le budget suit les dépenses de ces catégories. Tu pourras en ajouter ou en retirer plus tard.</div></div>`}
    <div class="field"><span class="lb">Dates du budget</span>
      <div class="grid2"><${Field} label="Début" id="bg-s"><input id="bg-s" type="date" value=${f.start} placeholder=${s0 === null ? "selon les lignes" : ""} onInput=${e => set("start", e.target.value)} /></${Field}>
        <${Field} label="Fin" id="bg-f"><input id="bg-f" type="date" value=${f.end} min=${f.start || null} onInput=${e => set("end", e.target.value)} /></${Field}></div>
      <div class="help">${f.end ? html`Le budget s'arrête le ${dayShort(f.end)} ${f.end.slice(0, 4)}. <button type="button" class="link" onClick=${() => set("end", "")}>Sans fin</button>` : "Sans date de fin : le budget continue de période en période."}${b0 && ls0.length ? html`<br />` : ""}${b0 && ls0.length ? (s0 === null || e0 === null ? " Tes lignes ont des dates différentes : ce que tu changes ici s'applique à toutes." : "Les dates s'appliquent à toutes les lignes.") : ""}</div></div>
    <div class="field"><span class="lb">Comptes surveillés</span>
      <div class="chips"><button type="button" class=${"chip" + (!f.accounts.length ? " on" : "")} onClick=${() => set("accounts", [])}>Tous les comptes</button>
      ${accList().filter(a => a.type !== "pret").map(a => html`<button type="button" class=${"chip" + (f.accounts.includes(a.id) ? " on" : "")} aria-pressed=${f.accounts.includes(a.id) ? "true" : "false"} onClick=${() => tog(a.id)}>${a.emoji} ${a.name}</button>`)}</div>
      <div class="help">Seules les opérations de ces comptes comptent.</div></div>
    ${f.accounts.length > 0 && html`<${Toggle} on=${!f.noCards} set=${v => set("noCards", !v)} label="Inclure les cartes débitées sur ces comptes" sub=${(() => { const c = Object.values(A().acc).filter(a => a.type === "carte" && f.accounts.includes(a.linked) && !f.accounts.includes(a.id)); return c.length ? "Ajoute automatiquement : " + c.map(a => a.name).join(", ") + "." : "Aucune carte à débit différé n'est débitée sur ces comptes."; })()} />`}
    <${Toggle} on=${f.remaining !== false} set=${v => set("remaining", v)} label="Compter le reste comme une dépense prévue" sub=${"Ce qu'il reste à dépenser est déduit de ton solde prévu en fin de période" + ((r => r ? ", sur " + accName(r) : "")(budRemAcc({id: "tmp", accounts: f.accounts, noCards: f.noCards}))) + "."} />
    ${prOn() && f.accounts.some(x => prAccs().has(x)) && html`<${Toggle} on=${!!f.prorata} set=${v => set("prorata", v)} label="Au prorata des salaires" sub=${f.prorata ? `Toutes les enveloppes de ce budget sont comptées chaque mois dans ton virement au ${accName(halfJoint())} et la ligne ${(PR().name || "").trim()}` : "Partager les enveloppes de ce budget au prorata de vos salaires"} />`}
    ${b0 && html`<${Toggle} on=${!!f.hidden} set=${v => set("hidden", v)} label="Masquer le budget" />`}
    ${err && html`<div class="banner" role="alert">${err}</div>`}
    <button class="btn pri" onClick=${save}>Enregistrer</button>
    ${b0 && html`<button class="btn danger" onClick=${() => delBudget(b0, () => { close(); NAV.pop(); })}><${Ic} n="trash" s=${18} />Supprimer le budget</button>`}
  </${Sheet}>`;
}
/* ============ v98 : nouveau budget pas à pas (maquette C) : 1 pour quoi, 2 combien, 3 sur quels comptes ============
   « Me prévenir » (b.warnAt) : Pécule te prévient quand une ligne atteint 80 % ou 100 % de son montant. */
function BdgWizard({pre, close}) {
  const t = today(), k0 = ym(t), k1 = ymAdd(k0, 1);
  const top = useMemo(() => { const n = {}, from = addDays(t, -90);
    for (const x of Object.values(A().tx)) { if (x.st === "annulee" || x.date < from || x.date > t) continue;
      for (const s of x.splits || []) if (!s.to && s.cat && (s.amount || 0) < 0) { const c = catTop(s.cat); if (c && cat(c) && cat(c).type !== "rev") n[c] = (n[c] || 0) + 1; } }
    const used = Object.keys(n).sort((p, q) => n[q] - n[p]);
    return {used: new Set(used), list: [...used, ...topCats().filter(c => c.type !== "rev" && !n[c.id]).map(c => c.id)]}; }, []);
  const [f, setF] = useState(() => ({cats: (pre?.lines || []).map(l => l.cat).filter(c => c === "__other__" || cat(c)), amts: Object.fromEntries((pre?.lines || []).map(l => [l.cat, l.amount ? amtStr(l.amount) : ""])),
    per: ["m", "w", "y"].includes(pre?.dur) ? pre.dur : "m", carry: !!pre?.carry, warn: 80, accs: (pre?.accounts || []).filter(id => A().acc[id]), start: pre?.start ? pre.start.slice(0, 7) : k0, sOth: !!pre?.start && ![k0, k1].includes(pre.start.slice(0, 7)), name: pre?.name || "", nameEd: !!pre?.name, more: false}));
  const set = o => setF(x => ({...x, ...o}));
  const [st, setSt] = useState(0), [err, setErr] = useState("");
  const cl = c => c === "__other__" ? "Toutes les catégories" : catName(c);
  const cfam = c => c === "__other__" ? "peach" : pfam(catColor(c));
  const cic = c => c === "__other__" ? "dots" : catIc(c) || "tag";
  const fam = f.cats.length ? cfam(f.cats[0]) : "mint";
  const autoName = l => !l.length ? "" : l.length === 1 ? cl(l[0]) : l.length === 2 ? cl(l[0]) + " et " + cl(l[1]) : cl(l[0]) + ", " + cl(l[1]) + " et " + nWord(l.length - 2, "autre");
  const name = f.nameEd ? f.name : autoName(f.cats);
  const tog = c => setF(x => { const cats = c === "__other__" ? (x.cats.includes(c) ? [] : ["__other__"]) : x.cats.includes(c) ? x.cats.filter(y => y !== c) : [...x.cats.filter(y => y !== "__other__"), c]; return {...x, cats}; });
  const togA = id => setF(x => ({...x, accs: x.accs.includes(id) ? x.accs.filter(y => y !== id) : [...x.accs, id]}));
  const amtOf = c => { const v = calc(f.amts[c] || "0"); return isNaN(v) ? NaN : Math.abs(v); };
  const total = r2(f.cats.reduce((s, c) => s + (amtOf(c) || 0), 0));
  const perL = {m: "par mois", w: "par semaine", y: "par an", 1: "une seule fois"}[f.per];
  const endL = {m: "du mois", w: "de la semaine", y: "de l'année"}[f.per] || "";
  const nextL = {m: "Passe au mois suivant", w: "Passe à la semaine suivante", y: "Passe à l'année suivante"}[f.per] || "";
  const accs = accList().filter(a => !["carte", "pret"].includes(a.type));
  const mL = k => capF(MOIS_L[Number(k.slice(5, 7)) - 1]) + (k.slice(0, 4) !== t.slice(0, 4) ? " " + k.slice(0, 4) : "");
  const back = () => { setErr(""); if (st) { setSt(st - 1); wzTop(); } else close(); };
  const next = () => { setErr("");
    if (st === 0 && !f.cats.length) return setErr("Choisis au moins une catégorie.");
    if (st === 1 && f.cats.some(c => isNaN(amtOf(c)))) return setErr("Un montant n'est pas un nombre.");
    setSt(st + 1); wzTop(); };
  const create = () => { setErr("");
    if (!name.trim()) return setErr("Donne un nom au budget.");
    if (!/^\d{4}-\d{2}$/.test(f.start)) return setErr("Choisis le mois de départ.");
    const start = f.start + "-01", once = f.per === "1", end = once ? eom(f.start) : null, dur = {n: 1, u: once ? "m" : f.per}, id = uid("bdg");
    const c0 = f.cats[0], color = c0 && c0 !== "__other__" && cat(c0)?.color ? catColor(c0) : BUD_COLORS[budgets(true).length % BUD_COLORS.length];
    const ops = [["put", {k: "bdg", id, name: name.trim(), emoji: c0 && c0 !== "__other__" ? catEmoji(c0) : "🎯", color, accounts: f.accs, noCards: false, hidden: false, prorata: false, remaining: true, remAcc: null, payWith: null, order: Object.keys(A().bdg).length, start, end, warnAt: Number(f.warn) || 0}]];
    for (const c of f.cats) ops.push(["put", {k: "bud", id: uid("bud"), budget: id, cat: c, amount: r2(amtOf(c) || 0), income: false, carry: !once && !!f.carry, start, end, dur, hist: []}]);
    Store.bulk(ops); close(); toast("Budget créé"); setTimeout(() => NAV.push({v: "budget", id}), 30); };
  const go = (t1, f1) => html`<button type="button" class="wgo" onClick=${f1}>${t1}</button>`;
  const errB = err && html`<div class="banner" role="alert" style="background:color-mix(in srgb,var(--neg) 14%,var(--surface))">${err}</div>`;
  const tile = (c, sub) => html`<button type="button" class=${"wz-tile p-" + cfam(c) + (f.cats.includes(c) ? " on" : "")} aria-pressed=${f.cats.includes(c) ? "true" : "false"} onClick=${() => tog(c)}><span class="qk-hi"><${WIc} k=${cic(c)} s=${20} /></span><span><b>${cl(c)}</b>${sub ? html`<br /><span class="s">${sub}</span>` : ""}</span></button>`;
  let body;
  if (st === 0) { const shown = top.list.slice(0, 5), rest = top.list.slice(5);
    body = html`<${WzQ} k="Étape 1" q="Pour quoi ?" sub="Une ou plusieurs catégories." />
    <div class="wz-tiles">${shown.map((c, i) => tile(c, i === 0 && top.used.has(c) ? "le plus utilisé" : ""))}${tile("__other__", "")}</div>
    ${rest.length > 0 && html`<div class="wz-sec"><div class="qk-h"><span>Autres catégories</span><button type="button" class="link" aria-expanded=${f.more ? "true" : "false"} onClick=${() => set({more: !f.more})}>${f.more ? "Fermer" : "Voir ›"}</button></div>
      ${(f.more || rest.some(c => f.cats.includes(c))) && html`<div class="qk-row" role="group" aria-label="Autres catégories">${rest.map(c => html`<button type="button" class=${"chip" + (f.cats.includes(c) ? " on" : "")} aria-pressed=${f.cats.includes(c) ? "true" : "false"} onClick=${() => tog(c)}><${CatGlyph} id=${c} box=${24} s=${14} />${catName(c)}</button>`)}</div>`}</div>`}
    ${errB}${go("Continuer", next)}`; }
  else if (st === 1) body = html`<${WzQ} k="Étape 2" q="Combien ?" />
    ${f.cats.map((c, i) => html`<${WzAmt} id=${"wz-b" + i} fam=${cfam(c)} label=${cl(c)} sub=${f.per === "1" ? "en tout" : "pour chaque période"} v=${f.amts[c] || ""} set=${v => setF(x => ({...x, amts: {...x.amts, [c]: v}}))} ph="0" />`)}
    <${WzChips} fam=${fam} label="Période" v=${f.per} set=${v => set({per: v})} opts=${[["m", "par mois"], ["w", "par semaine"], ["y", "par an"], ["1", "une seule fois"]]} />
    ${f.per !== "1" && html`<${WzSec} t=${"Ce qui reste à la fin " + endL}><${WzChips} fam=${fam} label="Ce qui reste" v=${f.carry ? "1" : "0"} set=${v => set({carry: v === "1"})} opts=${[["0", "Repart à zéro"], ["1", nextL]]} /></${WzSec}>`}
    <${WzSec} t="Me prévenir"><${WzChips} fam=${fam} label="Me prévenir" v=${f.warn} set=${v => set({warn: v})} opts=${[[80, "à 80 %"], [100, "à 100 %"], [0, "Jamais"]]} /></${WzSec}>
    ${errB}${go("Continuer", next)}`;
  else { const accL = !f.accs.length ? "tous les comptes" : f.accs.length === 1 ? accName(f.accs[0]) : nWord(f.accs.length, "compte");
    body = html`<${WzQ} k="Étape 3" q="Sur quels comptes ?" />
    <div class="qk-row wz-o p-sky" role="group" aria-label="Comptes"><button type="button" class=${"chip" + (!f.accs.length ? " on" : "")} aria-pressed=${!f.accs.length ? "true" : "false"} onClick=${() => set({accs: []})}>Tous</button>${accs.map(a => html`<button type="button" class=${"chip" + (f.accs.includes(a.id) ? " on" : "")} aria-pressed=${f.accs.includes(a.id) ? "true" : "false"} onClick=${() => togA(a.id)}><${WIc} k=${accGlyph(a)} s=${16} />${a.name}</button>`)}</div>
    <p class="wz-help">Avec leurs cartes.</p>
    <${WzSec} t=${f.per === "1" ? "Quel mois ?" : "À partir de"}><div class="qk-row wz-o p-lilac" role="group" aria-label="Mois de départ">${[[k0, "Ce mois-ci"], [k1, mL(k1)]].map(([k, l]) => html`<button type="button" class=${"chip" + (!f.sOth && f.start === k ? " on" : "")} aria-pressed=${!f.sOth && f.start === k ? "true" : "false"} onClick=${() => set({start: k, sOth: false})}><${Ic} n="cal" s=${16} />${l}</button>`)}<button type="button" class=${"chip" + (f.sOth ? " on" : "")} aria-pressed=${f.sOth ? "true" : "false"} onClick=${() => set({sOth: true})}><${Ic} n="cal" s=${16} />${f.sOth && /^\d{4}-\d{2}$/.test(f.start) && ![k0, k1].includes(f.start) ? mL(f.start) : "Autre…"}</button></div>
      ${f.sOth && html`<input type="month" class="qk-in" aria-label="Mois de départ" value=${f.start} onInput=${e => e.target.value && set({start: e.target.value})} onChange=${e => e.target.value && set({start: e.target.value})} />`}</${WzSec}>
    <div class="wz-sec"><label class="qk-h" for="wz-bn"><span>Son nom</span></label><input id="wz-bn" class="qk-in" value=${name} onInput=${e => set({name: e.target.value, nameEd: true})} autocomplete="off" /></div>
    <${WzAp} ecran="Budgets"><${WzPoche} fam=${fam} ic=${f.cats.length === 1 ? cic(f.cats[0]) : "target"} name=${name || "Budget"} sub=${perL + " · " + accL + " · dès " + monthShort(f.start || k0).replace(".", "")} amt=${fmt0(total)} /></${WzAp}>
    ${errB}${go("Créer le budget", create)}`; }
  return html`<div class="wiz" role="dialog" aria-modal="true" aria-label="Nouveau budget"><div class="wiz-in qk wz">
    <div class="qk-top"><button type="button" class="link" onClick=${back}>${st ? "Retour" : "Annuler"}</button><h2 class="qk-t">Nouveau budget</h2><span class="qk-sp"></span></div>
    <${WzDots} i=${st} n=${3} />
    ${body}
  </div></div>`;
}
function delBudget(b, after) {
  const n = linesOf(b.id).length;
  confirmIt(`Supprimer « ${b.name} » ?`, (n ? `Ses ${n} ligne${n > 1 ? "s" : ""} ser${n > 1 ? "ont" : "a"} supprimée${n > 1 ? "s" : ""}. ` : "") + "Tes opérations ne sont pas touchées.", "Supprimer", async () => { after && after(); await Store.bulk([...linesOf(b.id).map(l => ["del", A().bud[l.id]]), ["del", A().bdg[b.id] || b]]); toast("Budget supprimé"); });
}
function BdgActions({id, close}) {
  const b = A().bdg[id];
  const go = f => { close(); setTimeout(f, 30); };
  const It = ({ic, l, f}) => html`<button class="row" onClick=${() => go(f)}><span class="ic sm" style="background:var(--surface2)">${ic}</span><span class="grow t1">${l}</span></button>`;
  return html`<${Sheet} title=${b.name} close=${close} left=${html`<button class="link" onClick=${close}>Fermer</button>`}>
    <div class="card">
      <${It} ic="➕" l="Ajouter une catégorie" f=${() => SHEET.open({type: "line", budget: id})} />
      <${It} ic="🗂️" l="Ajouter toutes les catégories (à 0 €)" f=${() => addMissing(b)} />
      <${It} ic="📅" l="Changer les dates de plusieurs lignes" f=${() => SHEET.open({type: "lineDates", budget: id})} />
      <${It} ic="📊" l="Remplir avec la moyenne des 3 dernières périodes" f=${() => SHEET.open({type: "fillAvg", budget: id})} />
      <${It} ic="✏️" l="Modifier le budget" f=${() => SHEET.open({type: "bdg", id})} />
    </div>
    <button class="btn danger" onClick=${() => delBudget(b, () => { close(); NAV.pop(); })}><${Ic} n="trash" s=${18} />Supprimer le budget</button></${Sheet}>`;
}
async function addMissing(b) {
  const have = new Set(linesOf(b.id).flatMap(l => l.cat === "__other__" ? [] : [...catSet(l.cat)]));
  const start = b.start || ym(today()) + "-01";
  const ops = topCats().filter(c => !have.has(c.id)).map(c => ["put", {k: "bud", id: uid("bud"), budget: b.id, cat: c.id, amount: 0, income: c.type === "rev", carry: false, start, end: b.end || null, dur: DUR_DEF}]);
  if (!ops.length) { toast("Toutes les catégories ont déjà une ligne"); return; }
  await Store.bulk(ops); toast(ops.length + " lignes ajoutées à 0 €, à toi de fixer les montants");
}
function LineSheet({id, budget, close}) {
  const l0 = id ? lineById(id) : null;
  const bid = l0?.budget || budget;
  const [f, setF] = useState(() => l0 ? {...clone(l0), amt: amtStr(l0.amount), endOn: !!l0.end, label: l0.label || "", dated: !!l0.first, first: l0.first || "", once: !!l0.once, school: l0.school && !l0.once ? l0.school : null} : {cat: null, amt: "", income: false, carry: false, start: A().bdg[bid]?.start || ym(today()) + "-01", end: A().bdg[bid]?.end || "", endOn: !!A().bdg[bid]?.end, dur: {n: 1, u: "m"}, label: "", dated: false, first: "", once: false, school: null});
  /* Enveloppe datée (option A, v66) : une date de dépense, chaque année ou une seule fois ; la période en découle */
  const dated = f.dated && !f.income;
  const set = (k, v) => setF(o => ({...o, [k]: v}));
  const [err, setErr] = useState("");
  const t = today();
  const avg = f.cat ? avgLine(normLine({...f, id: l0?.id || "tmp", budget: bid, end: f.endOn ? f.end : null}), t) : 0;
  const build = () => { const o = {...(l0 ? A().bud[l0.id] : {}), k: "bud", id: l0?.id || uid("bud"), budget: bid, cat: f.cat, income: !!f.income, carry: !!f.carry, prorata: prLineOk(bid) && !!f.prorata, start: f.start, end: f.endOn && f.end ? f.end : null, dur: {n: Math.max(1, Number(f.dur.n) || 1), u: f.dur.u}, label: f.label.trim() || null, first: null, once: null};
    const nx = dated && f.school && vacNext(f.school, today());
    return dated && nx ? datedLine(o, l0, nx.d, false, f.school) : dated && f.first ? datedLine(o, l0, f.first, f.once) : {...o, school: null}; };
  const save = () => {
    setErr("");
    if (!f.cat) return setErr("Choisis une catégorie ou « autres catégories ».");
    const v = calc(f.amt || "0"); if (isNaN(v) || v < 0) return setErr("Le montant doit être un nombre positif ou 0.");
    if (dated && f.school && !vacNext(f.school, t)) return setErr("Ces vacances ne sont pas dans le calendrier de Pécule.");
    if (dated && !f.school && !f.first) return setErr("Indique la date de la dépense.");
    if (dated && !f.school && f.once && f.first < ym(t) + "-01") return setErr("Choisis une date à venir.");
    if (!dated && !f.start) return setErr("Indique la date de début.");
    if (!dated && f.endOn && f.end && f.end < f.start) return setErr("La date de fin est avant le début.");
    const nl = build();
    if (linesOf(bid).some(x => x.id !== l0?.id && x.cat === f.cat && !!x.income === !!f.income && (!x.end || x.end >= nl.start) && (!nl.end || x.start <= nl.end))) return setErr("Une autre ligne couvre déjà cette catégorie sur ces dates.");
    const firstPe = periodsOf(normLine(nl), nl.start, nl.start)[0]?.[1];
    if (l0 && Math.abs(v - (l0.amount || 0)) > 0.004 && firstPe && firstPe < t) {
      const cur = periodAt(normLine(nl), t)?.[0] || t;
      SHEET.open({type: "choice", title: "Nouveau montant", text: `Le montant passe de ${fmt(l0.amount || 0)} à ${fmt(v)}. Les périodes passées gardent leur montant si tu choisis « à partir de maintenant ».`, options: [
        ["À partir de la période en cours", () => { const hist = (l0.hist && l0.hist.length ? l0.hist : [{from: l0.start, amount: l0.amount || 0}]).filter(h => h.from < cur); Store.put({...nl, amount: v, hist: [...hist, {from: cur, amount: v}]}); close(); }],
        ["Toutes les périodes", () => { Store.put({...nl, amount: v, hist: []}); close(); }],
      ]});
      return;
    }
    Store.put({...nl, amount: v, hist: l0 ? (A().bud[l0.id].hist || []) : []}); close();
  };
  return html`<${Sheet} title=${l0 ? "Ligne de budget" : "Nouvelle ligne"} close=${close} right=${html`<button class="link" onClick=${save}>Enregistrer</button>`}>
    <${Field} label="Catégorie" id="ln-c"><${CatField} id="ln-c" v=${f.cat === "__other__" ? null : f.cat} set=${v => { set("cat", v); const c = cat(v); set("income", (c?.type || cat(c?.parent)?.type) === "rev"); }} />
      <button type="button" class=${"chip" + (f.cat === "__other__" ? " on" : "")} style="align-self:flex-start" onClick=${() => set("cat", "__other__")}>✳️ Autres catégories (tout ce qui n'a pas sa ligne)</button></${Field}>
    <${Seg} v=${f.income ? "inc" : "exp"} set=${v => set("income", v === "inc")} opts=${[["exp", "Dépense prévue"], ["inc", "Revenu attendu"]]} />
    ${!f.income && html`<${Seg} v=${f.dated ? "date" : "per"} set=${v => set("dated", v === "date")} opts=${[["per", "Période régulière"], ["date", "Date de dépense"]]} />`}
    <${Field} label=${dated ? (f.once ? "Montant" : "Montant par an") : "Montant par période"} id="ln-a" help=${avg > 0 ? html`Moyenne des 3 périodes précédentes : <button class="link" onClick=${() => set("amt", amtStr(Math.round(avg)))}>${fmt(avg)}, l'utiliser</button>` : "0 € est accepté, pour suivre une catégorie sans plafond."}>
      <input id="ln-a" class="amount-in" style="text-align:left;font-size:30px" inputmode="decimal" value=${f.amt} onInput=${e => set("amt", e.target.value)} placeholder="0,00" /></${Field}>
    ${dated && html`<${DueField} pre="ln" first=${f.first} setFirst=${v => set("first", v)} once=${f.once} setOnce=${v => set("once", v)} school=${f.school} setSchool=${v => set("school", v)} />`}
    ${!dated && html`<div class="grid2">
      <${Field} label="Durée d'une période" id="ln-n"><div style="display:flex;gap:6px"><input id="ln-n" type="number" min="1" style="width:70px" value=${f.dur.n} onInput=${e => set("dur", {...f.dur, n: e.target.value})} /><select aria-label="Unité" value=${f.dur.u} onChange=${e => set("dur", {...f.dur, u: e.target.value})}><option value="d">jours</option><option value="w">semaines</option><option value="m">mois</option><option value="y">ans</option></select></div></${Field}>
      <${Field} label="Début" id="ln-s"><input id="ln-s" type="date" value=${f.start} onInput=${e => set("start", e.target.value)} /></${Field}>
    </div>
    <div class="help">À la fin de chaque période, une nouvelle commence et le compteur repart de zéro. Les périodes sont calées sur la date de début : un 1er du mois donne des mois civils.</div>
    <${Field} label="Fin" id="ln-e" help=${f.endOn && f.end ? html`<button type="button" class="link" onClick=${() => { set("end", ""); set("endOn", false); }}>Retirer la date de fin</button>` : "Vide : la ligne continue indéfiniment."}><input id="ln-e" type="date" min=${f.start || null} value=${f.endOn ? f.end || "" : ""} onInput=${e => { set("end", e.target.value); set("endOn", !!e.target.value); }} /></${Field}>`}
    ${prLineOk(bid) && A().bdg[bid]?.prorata && html`<p class="help" style="margin:0">Ce budget est entièrement au prorata des salaires (réglage du budget).</p>`}
    ${prLineOk(bid) && !A().bdg[bid]?.prorata && html`<${Toggle} on=${!!f.prorata} set=${v => set("prorata", v)} label="Au prorata des salaires" sub=${f.prorata ? `L'enveloppe est comptée chaque mois dans ton virement au ${accName(halfJoint())} et la ligne ${(PR().name || "").trim() || "de l'autre personne"}` : "Partager cette enveloppe au prorata de vos salaires"} />`}
    ${!dated && html`<${Toggle} on=${!!f.carry} set=${v => set("carry", v)} label="Reporter le reste sur la période suivante" sub=${f.dur && f.dur.n === 1 && f.dur.u === "m" ? "À la fin du mois, Pécule te proposera de garder le reste (ou de retirer le dépassement) pour le mois suivant : tu valides." : "Ce qui n'est pas dépensé s'ajoute à la période d'après, un dépassement s'en retire."} />`}
    <${Field} label="Nom affiché (facultatif)" id="ln-l"><input id="ln-l" value=${f.label} onInput=${e => set("label", e.target.value)} placeholder=${f.cat ? (f.cat === "__other__" ? "autres catégories" : catName(f.cat)) : ""} /></${Field}>
    ${err && html`<div class="banner" role="alert">${err}</div>`}
    <button class="btn pri" onClick=${save}>Enregistrer</button>
    ${l0 && html`<button class="btn danger" onClick=${() => confirmIt("Supprimer cette ligne ?", "Les opérations ne sont pas touchées.", "Supprimer", () => { Store.del(A().bud[l0.id]); close(); NAV.pop(); })}>Supprimer la ligne</button>`}
  </${Sheet}>`;
}
function LineDates({budget, close}) {
  const lines = linesOf(budget);
  const [sel, setSel] = useState(new Set(lines.map(l => l.id)));
  const [st, setSt] = useState(""), [en, setEn] = useState(""), [clearEnd, setCE] = useState(false);
  const tog = id => { const n = new Set(sel); n.has(id) ? n.delete(id) : n.add(id); setSel(n); };
  const apply = async () => { const ops = lines.filter(l => sel.has(l.id)).map(l => { const o = {...A().bud[l.id]}; if (st) o.start = st; if (clearEnd) o.end = null; else if (en) o.end = en; return ["put", o]; }); close(); await Store.bulk(ops); toast(ops.length + " lignes modifiées"); };
  return html`<${Sheet} title="Changer les dates" close=${close} right=${html`<button class="link" onClick=${apply}>Appliquer</button>`}>
    <div class="grid2"><${Field} label="Nouveau début" id="ld-s"><input id="ld-s" type="date" value=${st} onInput=${e => setSt(e.target.value)} /></${Field}><${Field} label="Nouvelle fin" id="ld-e"><input id="ld-e" type="date" value=${en} disabled=${clearEnd} onInput=${e => setEn(e.target.value)} /></${Field}></div>
    <${Toggle} on=${clearEnd} set=${setCE} label="Retirer la date de fin" />
    <div class="help">Laisse un champ vide pour ne pas le changer.</div>
    <div class="card">${lines.map(l => html`<button class="row" onClick=${() => tog(l.id)}><span class=${"check" + (sel.has(l.id) ? " on" : "")}>${sel.has(l.id) && html`<${Ic} n="check" s=${14} w=${3} />`}</span><span class="grow"><div class="t1">${lineName(l)}</div><div class="t2">${dayShort(l.start)} ${l.start.slice(0, 4)} → ${l.end ? dayShort(l.end) + " " + l.end.slice(0, 4) : "sans fin"}</div></span></button>`)}</div>
    <button class="btn pri" onClick=${apply}>Appliquer à ${sel.size} lignes</button>
  </${Sheet}>`;
}
function FillAvg({budget, close}) {
  const t = today(), lines = linesOf(budget).map(l => ({l, avg: Math.round(avgLine(l, t))}));
  const [sel, setSel] = useState(new Set(lines.filter(x => x.avg > 0).map(x => x.l.id)));
  const tog = id => { const n = new Set(sel); n.has(id) ? n.delete(id) : n.add(id); setSel(n); };
  const apply = async () => { const cur = ym(t) + "-01"; const ops = lines.filter(x => sel.has(x.l.id)).map(({l, avg}) => { const o = A().bud[l.id]; const hist = (o.hist && o.hist.length ? o.hist : [{from: l.start, amount: o.amount || 0}]).filter(h => h.from < cur); return ["put", {...o, amount: avg, hist: l.start < cur ? [...hist, {from: cur, amount: avg}] : []}]; }); close(); await Store.bulk(ops); toast(ops.length + " lignes mises à jour à partir de ce mois"); };
  return html`<${Sheet} title="Remplir avec la moyenne" close=${close} right=${html`<button class="link" onClick=${apply}>Appliquer</button>`}>
    <div class="help">Montant moyen réellement dépensé ou reçu sur les 3 dernières périodes de chaque ligne. Les périodes passées gardent leur montant.</div>
    <div class="card">${lines.map(({l, avg}) => html`<button class="row" onClick=${() => tog(l.id)}><span class=${"check" + (sel.has(l.id) ? " on" : "")}>${sel.has(l.id) && html`<${Ic} n="check" s=${14} w=${3} />`}</span><span class="grow"><div class="t1">${lineName(l)}</div><div class="t2">actuellement ${fmt0(l.amount)}</div></span><span class="amt">${fmt0(avg)}</span></button>`)}</div>
    <button class="btn pri" onClick=${apply}>Appliquer</button>
  </${Sheet}>`;
}
function BdgFromTx({ids, close}) {
  const txs = ids.map(i => A().tx[i]).filter(Boolean);
  const dates = txs.map(t => t.date).sort();
  const months = dates.length ? Math.max(1, (Number(dates[dates.length - 1].slice(0, 4)) * 12 + Number(dates[dates.length - 1].slice(5, 7))) - (Number(dates[0].slice(0, 4)) * 12 + Number(dates[0].slice(5, 7))) + 1) : 1;
  const sums = {}; for (const t of txs) for (const s of t.splits || []) { if (s.to) continue; const key = (s.cat || "__other__") + "|" + (s.amount > 0 ? "i" : "e"); sums[key] = (sums[key] || 0) + Math.abs(s.amount); }
  const rows = Object.entries(sums).map(([k, v]) => { const [c, ie] = k.split("|"); return {cat: c, income: ie === "i", avg: Math.round(v / months)}; }).sort((a, b) => b.avg - a.avg);
  const [name, setName] = useState("Budget moyen");
  const accs = [...new Set(txs.map(t => t.account))];
  const create = async () => { const id = uid("bdg"); const start = ym(today()) + "-01"; await Store.bulk([["put", {k: "bdg", id, name: name || "Budget moyen", emoji: "📊", accounts: accs, order: Object.keys(A().bdg).length}], ...rows.map(r => ["put", {k: "bud", id: uid("bud"), budget: id, cat: r.cat, amount: r.avg, income: r.income, carry: false, start, end: null, dur: DUR_DEF}])]); close(); NAV.push({v: "budget", id}); };
  return html`<${Sheet} title="Budget depuis la sélection" close=${close} right=${html`<button class="link" onClick=${create}>Créer</button>`}>
    <div class="help">${txs.length} opérations sur ${months} mois, comptes : ${accs.map(accName).join(", ")}. Chaque ligne reçoit la moyenne mensuelle.</div>
    <${Field} label="Nom" id="bft-n"><input id="bft-n" value=${name} onInput=${e => setName(e.target.value)} /></${Field}>
    <div class="card">${rows.map(r => html`<div class="row"><span class="grow t1">${r.cat === "__other__" ? "autres catégories" : catName(r.cat)}${r.income ? html`<span class="tag">revenu</span>` : ""}</span><span class="amt">${fmt0(r.avg)} / mois</span></div>`)}</div>
    <button class="btn pri" onClick=${create}>Créer le budget</button>
  </${Sheet}>`;
}
function Choice({title, text, options, close}) {
  return html`<${Sheet} title=${title} close=${close}>
    <p style="margin:0;font-size:16px">${text}</p>
    ${options.map(([l, f], i) => html`<button class=${"btn" + (i === 0 ? " pri" : "")} onClick=${() => { close(); f(); }}>${l}</button>`)}
    <button class="btn" onClick=${close}>Annuler</button>
  </${Sheet}>`;
}

function CatTx({cat: cid, k, income, bud, months, accs}) {
  const ks = months || [k];
  const set = catSet(cid);
  const list = Object.values(A().tx).filter(t => t.st !== "annulee" && ks.includes(ym(t.date)) && (!accs || !accs.length || accs.includes(t.account)) && repIn(t.account) && (t.splits || []).some(s => !noStat(s) && set.has(s.cat))).sort((a, b) => b.date.localeCompare(a.date));
  const tot = r2(list.reduce((s, t) => s + (t.splits || []).filter(x => !noStat(x) && set.has(x.cat)).reduce((a, x) => a + x.amount, 0), 0));
  return html`<${Top} title=${catName(cid)} sub=${(ks.length > 1 ? monthLabel(ks[0]) + " → " + monthLabel(ks[ks.length - 1]) : monthLabel(k)) + " · " + fmt(tot)} back right=${bud && html`<button class="ibtn" aria-label="Modifier le budget" onClick=${() => SHEET.open({type: "bud", id: bud, k})}><${Ic} n="edit" /></button>`} />
    <main class="scr"><div class="card">${list.length ? list.map(t => html`<${TxRow} t=${t} showAcc />`) : html`<div class="empty">Aucune opération sur cette période.</div>`}</div></main>`;
}

/* ============ Analyses ============ */
const REP = {acc: ""};
const repIn = id => !REP.acc || id === REP.acc;
/* v83 : Analyses, maquette C « une question par carte » (canevas « Pécule — analyses ») : chaque carte répond à une question et ouvre le détail
   (repMonths, repCats, repRanger, repChanges) ; l'onglet Soldes disparaît (c'est Prévisions) ; Bilan du mois, Et si… et Mes rapports en clair */
const repK = () => REP.k || ym(today());
/* rentrées, dépenses par catégorie principale et dépenses sans catégorie d'un mois (mêmes règles que l'écran des catégories) */
function repMonth(k) {
  return memo("repMonth" + k + "|" + REP.acc, () => {
    let inc = 0; const cats = {}, none = [];
    for (const t of Object.values(A().tx)) { if (t.st === "annulee" || !t.date.startsWith(k) || !A().acc[t.account] || !repIn(t.account)) continue;
      (t.splits || []).forEach((sp, i) => { if (noStat(sp) || sp.noRep) return;
        if (sp.amount > 0 && !sp.refund) { inc += sp.amount; return; }
        const key = catTop(sp.cat) || "none"; cats[key] = (cats[key] || 0) - sp.amount;
        if (!sp.cat && sp.amount < 0 && !sp.to) none.push({key: t.id + ":" + i, id: t.id, i, v: -sp.amount}); }); }
    for (const x in cats) cats[x] = r2(cats[x]);
    const exp = r2(Object.values(cats).reduce((a, b) => a + b, 0));
    return {inc: r2(inc), exp, net: r2(inc - exp), cats, none: none.sort((a, b) => b.v - a.v), noneV: cats.none || 0};
  });
}
const repStart = () => S().start ? ym(S().start) : ym(today());
/* rentrées et dépenses prévues d'un mois à venir (opérations saisies + échéances), comme « Mois après mois » */
function repPlanned(k) {
  let inc = 0, exp = 0;
  for (const t of Object.values(A().tx)) { if (t.st === "annulee" || !t.date.startsWith(k) || !A().acc[t.account] || !repIn(t.account)) continue; for (const sp of t.splits || []) { if (noStat(sp) || sp.noRep) continue; sp.amount > 0 && !sp.refund ? inc += sp.amount : exp -= sp.amount; } }
  for (const o of occurrences(eom(k))) { if (!o.date.startsWith(k) || !repIn(o.account)) continue; for (const sp of o.splits || []) { if (noStat(sp)) continue; sp.amount > 0 ? inc += sp.amount : exp -= sp.amount; } }
  return {inc: r2(inc), exp: r2(exp)};
}
function RepAccPill() {
  const [, set] = useState(0);
  return html`<${AccPill} cur=${REP.acc || null} allLbl="Tous les comptes" onPick=${v => { REP.acc = v || ""; set(n => n + 1); }} />`;
}
function RepMonthNav({k, set}) {
  const cur = ym(today()), first = repStart();
  return html`<div class="mnav"><button class="ibtn plain" aria-label="Mois précédent" disabled=${k <= first} onClick=${() => set(ymAdd(k, -1))}><${Ic} n="back" /></button><strong style="text-transform:capitalize">${monthLabel(k)}</strong><button class="ibtn plain" aria-label="Mois suivant" disabled=${k >= cur} onClick=${() => set(ymAdd(k, 1))}><span style="display:inline-flex;transform:scaleX(-1)"><${Ic} n="back" /></span></button></div>`;
}
function Reports() {
  const [k, setK0] = useState(repK()), [, bump] = useState(0); const setK = v => { REP.k = v; setK0(v); };
  if (REP.acc && !A().acc[REP.acc]) REP.acc = "";
  const m = repMonth(k), mois = MOIS[Number(k.slice(5)) - 1], who = REP.acc ? accName(REP.acc) : "tous comptes";
  /* mois en cours : prévu compris jusqu'à la fin du mois, comme « Mois après mois » */
  const isCur = k === ym(today()), q1 = isCur ? repPlanned(k) : {inc: m.inc, exp: m.exp}, net = r2(q1.inc - q1.exp);
  const top = Object.entries(m.cats).filter(([c, v]) => c !== "none" && v > 0).sort((a, b) => b[1] - a[1]), t5 = top.slice(0, 5), max = t5[0]?.[1] || 1;
  const prev = ymAdd(k, -1), hasPrev = prev >= repStart(), pm = hasPrev ? repMonth(prev) : null;
  const chg = pm ? Object.keys({...m.cats, ...pm.cats}).filter(c => c !== "none").map(c => [c, r2((m.cats[c] || 0) - (pm.cats[c] || 0))]).filter(([, d]) => Math.abs(d) >= 1).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).slice(0, 3) : [];
  const nk = ymAdd(k, 1), np = repPlanned(nk);
  const Q = ({t, cls, children}) => html`<section class=${"rq" + (cls ? " " + cls : "")}><h2 class="rq-t">${t}</h2>${children}</section>`;
  const go = (v, x) => NAV.push({v, k, ...(x || {})});
  return html`<${Top} title="Analyses" />
    <main class="scr rep3" onClick=${() => bump(n => n + 1)}>
      <div style="display:flex"><${RepAccPill} /></div>
      <${RepMonthNav} k=${k} set=${setK} />
      <${Q} t=${`Combien as-tu mis de côté en ${mois} ?`} cls="p-lilac">
        <div class=${"rq-big" + (net < 0 ? " bad" : "")}>${fmt(net, true)}</div>
        <div class="rq-s">Rentrées ${fmt(q1.inc, true)} · dépenses ${fmt(-q1.exp, true)}, ${who}${isCur ? ", prévu compris jusqu'à la fin du mois" : ""}.</div>
        <button class="link rq-l" onClick=${() => go("repMonths")}>Mois après mois ›</button></${Q}>
      <${Q} t="Où part ton argent ?">
        ${t5.length ? t5.map(([c, v]) => html`<button class="rq-bar" onClick=${() => NAV.push({v: "catTx", cat: c, k})}><span class="rq-bl"><span>${catName(c)}</span><b>${fmt(v)}</b></span><span class="rq-bt" aria-hidden="true"><i style=${`width:${Math.max(2, v / max * 100)}%;background:${catColor(c)}`}></i></span></button>`) : html`<div class="rq-s">Aucune dépense rangée dans une catégorie ce mois-ci.</div>`}
        <button class="link rq-l" onClick=${() => go("repCats")}>Toutes les catégories ›</button></${Q}>
      ${m.none.length > 0 && html`<${Q} t="Qu'est-ce qui reste à ranger ?" cls="p-peach">
        <div class="rq-s" style="color:var(--ink)"><b>${fmt(m.noneV)}</b> de dépenses n'${m.none.length > 1 ? "ont" : "a"} pas de catégorie : ${m.exp > 0 ? Math.round(m.noneV / m.exp * 100) : 0} % du mois. Les ranger rendra tout le reste plus juste.</div>
        <button class="btn pri rq-go" onClick=${() => go("repRanger")}>Ranger maintenant</button></${Q}>`}
      <${Q} t="Qu'est-ce qui change ?">
        ${!hasPrev ? html`<div class="rq-s">Dès ${MOIS[Number(ymAdd(repStart(), 1).slice(5)) - 1]}, Pécule comparera chaque catégorie au mois d'avant (ce qui monte, ce qui baisse).</div>`
          : chg.length ? html`${chg.map(([c, d]) => html`<button class="rq-ch" onClick=${() => NAV.push({v: "catTx", cat: c, k, months: [prev, k]})}><span class="grow">${catName(c)}</span><span class=${d > 0 ? "up" : "down"}>${d > 0 ? "▲ +" : "▼ "}${fmt(d)}</span><span class="muted">${fmt(pm.cats[c] || 0)} → ${fmt(m.cats[c] || 0)}</span></button>`)}<div class="rq-s">Par rapport à ${MOIS[Number(prev.slice(5)) - 1]}.</div>`
          : html`<div class="rq-s">Rien de notable par rapport à ${MOIS[Number(prev.slice(5)) - 1]}.</div>`}</${Q}>
      <${Q} t="Et les mois à venir ?">
        <div class="rq-s" style="color:var(--ink)"><span style="text-transform:capitalize">${MOIS[Number(nk.slice(5)) - 1]}</span> prévu : <b>${fmt(np.inc, true)}</b> de rentrées, <b>${fmt(-np.exp, true)}</b> de dépenses.</div>
        <button class="link rq-l" onClick=${() => go("repMonths")}>Mois après mois ›</button></${Q}>
      <section><div class="sec-h"><h2>Aller plus loin</h2></div>
        <div class="card">
          <button class="row" onClick=${() => NAV.push({v: "close"})}><span class="ic sm" style="background:var(--surface2)"><${Ic} n="cal" s=${18} /></span><span class="grow"><div class="t1">Bilan du mois</div><div class="t2">le mois écoulé en une page</div></span><span class="muted">›</span></button>
          <button class="row" onClick=${() => NAV.push({v: "repMine"})}><span class="ic sm" style="background:var(--surface2)"><${Ic} n="layers" s=${18} /></span><span class="grow"><div class="t1">Mes rapports</div><div class="t2">tes vues sur mesure</div></span><span class="muted">›</span></button>
        </div></section>
    </main>`;
}
function RepCatsView() {
  return html`<${Top} title="Où part ton argent ?" back /><main class="scr"><div style="display:flex"><${RepAccPill} /></div><${RepCat} /></main>`;
}
function RepMonthsView() {
  return html`<${Top} title="Mois après mois" back /><main class="scr"><div style="display:flex"><${RepAccPill} /></div><${RepFlux} /></main>`;
}
function RepMineView() {
  return html`<${Top} title="Mes rapports" back /><main class="scr"><${MyReports} /></main>`;
}
/* catégories proposées pour une dépense sans catégorie : règles, mêmes libellés, échéances, libellés qui commencent pareil */
function catSuggest(t, sp) {
  const out = [], add = c => { if (c && cat(c) && !out.includes(c)) out.push(c); };
  const g = applyRules({k: "tx", account: t.account, name: t.name, amount: sp.amount, splits: [{cat: null, amount: sp.amount}]}, {isNew: true}); add(g.splits?.[0]?.cat);
  const n = norm(t.name).trim(), w = n.split(/\s+/)[0] || "", cnt = {}, cntW = {};
  for (const x of Object.values(A().tx)) { if (x.id === t.id) continue; const nx = norm(x.name).trim();
    for (const y of x.splits || []) { if (!y.cat || Math.sign(y.amount) !== Math.sign(sp.amount)) continue;
      if (nx === n) cnt[y.cat] = (cnt[y.cat] || 0) + 1; else if (w.length >= 4 && nx.split(/\s+/)[0] === w) cntW[y.cat] = (cntW[y.cat] || 0) + 1; } }
  Object.entries(cnt).sort((a, b) => b[1] - a[1]).forEach(([c]) => add(c));
  for (const x of Object.values(A().sch)) if (norm(x.name).trim() === n) add(x.splits?.[0]?.cat);
  Object.entries(cntW).sort((a, b) => b[1] - a[1]).forEach(([c]) => add(c));
  /* sinon, tes catégories de dépenses les plus utilisées ces deux derniers mois */
  if (out.length < 3) { const since = ymAdd(ym(today()), -1), used = {};
    for (const x of Object.values(A().tx)) if (ym(x.date) >= since) for (const y of x.splits || []) if (y.cat && y.amount < 0 && !y.to) used[y.cat] = (used[y.cat] || 0) + 1;
    Object.entries(used).sort((a, b) => b[1] - a[1]).forEach(([c]) => out.length < 3 && add(c)); }
  return out.slice(0, 3);
}
function RepRanger({k: k0}) {
  const k = k0 || repK(), [keys] = useState(() => repMonth(k).none.map(x => x.key)), [open, setOpen] = useState(null), [grid, setGrid] = useState(null);
  const items = keys.map(key => { const [id, i] = key.split(":"), t = A().tx[id], sp = t?.splits?.[Number(i)]; return t && sp ? {key, t, i: Number(i), sp} : null; }).filter(Boolean);
  const done = items.filter(x => x.sp.cat).length, tot = r2(items.reduce((a, x) => a - x.sp.amount, 0));
  const setCat = (x, c) => { const t = A().tx[x.t.id]; if (!t) return; Store.put({...t, splits: t.splits.map((y, j) => j === x.i ? (({bdg, ...r}) => ({...r, cat: c}))(y) : y)}); setOpen(null); setGrid(null); };
  const mois = MOIS[Number(k.slice(5)) - 1];
  return html`<${Top} title="À ranger" back />
    <main class="scr rgr">
      <section class="rq p-peach"><div class="rq-s" style="color:var(--ink)">${items.length ? html`<b>${items.length} ${items.length > 1 ? "dépenses" : "dépense"}</b> sans catégorie en ${mois} · <b>${fmt(tot)}</b>` : html`Aucune dépense sans catégorie en ${mois}.`}</div>
        ${items.length > 0 && html`<span class="rgr-bar" aria-hidden="true"><i style=${`width:${Math.round(done / items.length * 100)}%`}></i></span><div class="rq-s">${done} ${done > 1 ? "rangées" : "rangée"} sur ${items.length} · les plus grosses d'abord</div>`}</section>
      ${items.length > 0 && html`<div class="help" style="margin-top:-4px">Les catégories proposées viennent de tes autres opérations ; rien n'est rangé sans ton choix.</div>`}
      ${items.length > 0 && html`<div class="card">${items.map(x => { const ok = !!x.sp.cat && open !== x.key, sug = ok ? [] : catSuggest(x.t, x.sp);
        return html`<div class=${"rgr-it" + (ok ? " ok" : "")} key=${x.key}>
          <div class="rgr-h"><span class="grow"><div class="t1">${x.t.name}</div><div class="t2">${dayShort(x.t.date)} · ${accName(x.t.account)}</div></span><b class="amt">${fmt(x.sp.amount)}</b></div>
          ${ok ? html`<div class="rgr-ok"><${Ic} n="check" s=${16} w=${2.6} />${catName(x.sp.cat)}<button class="link" style="font-size:14px" onClick=${() => setOpen(x.key)}>Changer</button></div>`
            : html`<div class="rgr-ch">${sug.map(c => html`<button class=${"chip" + (x.sp.cat === c ? " on" : "")} onClick=${() => setCat(x, c)}>${catName(c)}</button>`)}<button class="chip" onClick=${() => setGrid(grid === x.key ? null : x.key)}>Autre…</button></div>
              ${grid === x.key && html`<div class="fpgrid"><${CatGrid} v=${x.sp.cat || null} income=${false} onPick=${c => c && setCat(x, c)} /></div>`}`}</div>`; })}</div>`}
    </main>`;
}
function RepCat() {
  const [k, setK0] = useState(repK()), [span, setSpan] = useState(1), [parent, setParent] = useState(null), [inc, setInc] = useState(false); const setK = v => { REP.k = v; setK0(v); };
  const months = Array.from({length: span}, (_, i) => ymAdd(k, i - span + 1));
  const sums = {};
  for (const t of Object.values(A().tx)) { if (t.st === "annulee" || !months.includes(ym(t.date)) || !A().acc[t.account] || !repIn(t.account)) continue;
    for (const s of t.splits || []) { if (noStat(s) || s.noRep) continue; if (inc ? (s.amount <= 0 || s.refund) : (s.amount >= 0 && !s.refund)) continue; const key = parent ? (s.cat === parent || cat(s.cat)?.parent === parent ? s.cat : null) : catTop(s.cat); if (parent && key === null && !(s.cat === parent)) continue; sums[key ?? "none"] = (sums[key ?? "none"] || 0) + (inc ? s.amount : -s.amount); } }
  const parts = Object.entries(sums).map(([id, v]) => ({id: id === "none" ? null : id, v: r2(v), c: id === "none" ? "#9AA1B5" : (cat(id)?.color || catColor(id))})).sort((a, b) => b.v - a.v);
  if (parent) parts.forEach((p, i) => { p.c = `color-mix(in srgb, ${catColor(parent)} ${100 - i * 14}%, var(--surface))`; });
  const total = r2(parts.reduce((s, p) => s + p.v, 0));
  return html`
    <div class="mnav"><button class="ibtn plain" aria-label="Période précédente" onClick=${() => setK(ymAdd(k, -span))}><${Ic} n="back" /></button><strong>${span === 1 ? monthLabel(k) : monthShort(months[0]) + " → " + monthLabel(k)}</strong><button class="ibtn plain" aria-label="Période suivante" onClick=${() => setK(ymAdd(k, span))} style="transform:scaleX(-1)"><${Ic} n="back" /></button></div>
    <${Seg} v=${inc ? "inc" : "exp"} set=${v => { setInc(v === "inc"); setParent(null); }} opts=${[["exp", "Dépenses"], ["inc", "Revenus"]]} />
    <div style="display:flex;gap:8px;flex-wrap:wrap">${[[1, "1 mois"], [3, "3 mois"], [12, "12 mois"]].map(([n, l]) => html`<button class=${"chip" + (span === n ? " on" : "")} onClick=${() => setSpan(n)}>${l}</button>`)}</div>
    <section class="card" style="padding:16px;display:flex;flex-direction:column;align-items:center;gap:8px">
      ${parent && html`<button class="link" style="align-self:flex-start" onClick=${() => setParent(null)}>‹ Toutes les catégories</button>`}
      <${Donut} parts=${parts} total=${total} label=${parent ? catName(parent) : inc ? "de revenus" : "de dépenses"} />
      ${span > 1 && total > 0 && html`<div class="t2">soit ${fmt(total / span)} par mois</div>`}
    </section>
    <div class="card">${parts.length ? parts.map(p => html`<button class="row" onClick=${() => !parent && p.id && kids(p.id).length ? setParent(p.id) : p.id ? NAV.push({v: "catTx", cat: p.id, k, months}) : !inc && span === 1 && NAV.push({v: "repRanger", k})}>
      <${CatIcon} id=${p.id} sm /><span class="grow"><div class="t1">${p.id ? catName(p.id) : "sans catégorie"}</div><div class="progress" style="margin-top:6px;height:6px"><i style=${`width:${p.v / parts[0].v * 100}%;background:${p.c}`}></i></div></span>
      <span class="amt">${fmt(p.v)}<small>${Math.round(p.v / total * 100)} %</small></span></button>`) : html`<div class="empty">Aucune ${inc ? "rentrée" : "dépense"} sur cette période.</div>`}</div>`;
}
function RepFlux() {
  const cur = ym(today()), from = repStart() > ymAdd(cur, -5) ? repStart() : ymAdd(cur, -5), ks = [];
  for (let k = from; k <= ymAdd(cur, 1); k = ymAdd(k, 1)) ks.push(k);
  const rows = ks.map(k => {
    let inc = 0, exp = 0;
    for (const t of Object.values(A().tx)) { if (t.st === "annulee" || !t.date.startsWith(k) || !A().acc[t.account] || !repIn(t.account)) continue; for (const s of t.splits || []) { if (noStat(s) || s.noRep) continue; s.amount > 0 && !s.refund ? inc += s.amount : exp -= s.amount; } }
    if (k >= cur) for (const o of occurrences(eom(k))) { if (!o.date.startsWith(k) || !repIn(o.account)) continue; for (const s of o.splits || []) { if (noStat(s)) continue; s.amount > 0 ? inc += s.amount : exp -= s.amount; } }
    return {k, inc: r2(inc), exp: r2(exp), cur: k === cur, future: k > cur};
  });
  const cr = rows.find(r => r.cur) || {inc: 0, exp: 0}, past = rows.filter(r => !r.future && !r.cur), avgNet = past.length ? past.reduce((s, r) => s + r.inc - r.exp, 0) / past.length : 0;
  return html`<section class="card" style="padding:16px 12px 10px"><${Bars} rows=${rows} />
      <div class="legend" style="margin:8px 4px 0"><span><i style="background:var(--pos)"></i>Revenus</span><span><i style="background:var(--accent)"></i>Dépenses</span><span>clair = prévu</span></div></section>
    <div class="tiles"><div class="tile"><div class="k">Mis de côté en moyenne</div>${past.length ? html`<div class=${"v " + (avgNet < 0 ? "bad" : "pos")}>${fmt0(avgNet)}</div>` : html`<div class="v" style="font-size:14px;font-weight:600">dès le premier mois complet</div>`}</div><div class="tile"><div class="k">Ce mois, prévu compris</div><div class=${"v " + (cr.inc - cr.exp < 0 ? "bad" : "")}>${fmt0(cr.inc - cr.exp)}</div></div></div>
    <div class="card">${rows.slice().reverse().map(r => html`<div class="row"><span class="grow"><div class="t1"><span style="text-transform:capitalize">${monthLabel(r.k)}</span>${r.future || r.cur ? html`<span class="tag">${r.cur ? "en cours" : "prévu"}</span>` : ""}</div><div class="t2">+${fmt0(r.inc)} · −${fmt0(r.exp)}</div></span><span class=${"amt " + (r.inc - r.exp >= 0 ? "pos" : "bad")}>${fmt(r.inc - r.exp, true)}</span></div>`)}</div>`;
}
/* ============ Rapports personnalisés ============ */
const REP_TYPES = {table: "Tableau", compare: "Comparatif", pie: "Camembert", bars: "Barres"};
const REP_GROUPS = {cat: "Catégorie", top: "Catégorie principale", payee: "Tiers", acc: "Compte", owner: "Personne", project: "Projet", pay: "Moyen de paiement", total: "Aucun (total)"};
function repPeriods(r) {
  const n = Math.max(1, Math.min(36, Number(r.count) || 6)), u = r.period || "m", stepM = u === "m" ? 1 : u === "q" ? 3 : 12;
  const ref = ym(r.until || today());
  const last = u === "m" ? ref : u === "q" ? `${ref.slice(0, 4)}-${pad(Math.floor((Number(ref.slice(5)) - 1) / 3) * 3 + 1)}` : ref.slice(0, 4) + "-01";
  return Array.from({length: n}, (_, i) => { const k = ymAdd(last, -(n - 1 - i) * stepM); return {k, from: k + "-01", to: eom(ymAdd(k, stepM - 1)), label: u === "m" ? monthShort(k) + " " + k.slice(2, 4) : u === "q" ? "T" + (Math.floor((Number(k.slice(5)) - 1) / 3) + 1) + " " + k.slice(2, 4) : k.slice(0, 4)}; });
}
const repKey = (r, t, s) => { switch (r.group) { case "top": return catTop(s.cat) || "none"; case "payee": return t.payee || "none"; case "acc": return t.account; case "project": return t.project || "none"; case "pay": return t.pay || "none"; case "owner": return s.owner || A().acc[t.account]?.owner || "me"; case "total": return "all"; default: return s.cat || "none"; } };
const repLabel = (r, k) => { if (k === "none") return {cat: "sans catégorie", top: "sans catégorie", payee: "sans tiers", project: "sans projet", pay: "non précisé"}[r.group] || "—"; switch (r.group) { case "cat": case "top": return catName(k); case "acc": return accName(k); case "pay": return PAY[k] || k; case "owner": return k === "me" ? "Moi" : (A().per[k]?.name || "?"); case "total": return "Total"; default: return k; } };
const repColor = (r, k, i) => (r.group === "cat" || r.group === "top") && k !== "none" ? catColor(k) : r.group === "acc" ? (A().acc[k]?.color || COLORS[i % COLORS.length]) : COLORS[i % COLORS.length];
function repMatch(r, t, s) {
  if (t.st === "annulee" || !A().acc[t.account] || noStat(s) || s.noRep) return false;
  if (r.accounts?.length && !r.accounts.includes(t.account)) return false;
  if (r.kind === "exp" && !(s.amount < 0 || (s.refund && s.amount > 0))) return false;
  if (r.kind === "inc" && !(s.amount > 0 && !s.refund)) return false;
  if (r.cats?.length) { const top = catTop(s.cat); if (!r.cats.includes(s.cat) && !r.cats.includes(top)) return false; }
  if (r.text) { const q = norm(r.text); if (!norm(t.name).includes(q) && !norm(t.payee).includes(q) && !norm(t.comment).includes(q) && !norm(t.project).includes(q)) return false; }
  return true;
}
function repData(r) {
  return memo("rep" + JSON.stringify(r), () => {
    const per = repPeriods(r), rows = {};
    const sign = r.kind === "exp" ? -1 : 1;
    for (const t of Object.values(A().tx)) {
      if (t.date < per[0].from || t.date > per[per.length - 1].to) continue;
      const pi = per.findIndex(p => t.date >= p.from && t.date <= p.to); if (pi < 0) continue;
      for (const s of t.splits || []) { if (!repMatch(r, t, s)) continue; const k = repKey(r, t, s); (rows[k] || (rows[k] = Array(per.length).fill(0)))[pi] += sign * s.amount; }
    }
    const list = Object.entries(rows).map(([k, vals], i) => { vals = vals.map(r2); const total = r2(vals.reduce((a, b) => a + b, 0)); return {k, label: repLabel(r, k), vals, total, avg: r2(total / per.length)}; }).sort((a, b) => Math.abs(b.total) - Math.abs(a.total));
    list.forEach((x, i) => x.c = repColor(r, x.k, i));
    const tot = per.map((_, i) => r2(list.reduce((a, x) => a + x.vals[i], 0)));
    return {per, list, tot, total: r2(tot.reduce((a, b) => a + b, 0))};
  });
}
function StackBars({per, list}) {
  const W = 340, H = 190, top = 12, bot = 26, left = 4;
  const top6 = list.slice(0, 6), rest = list.slice(6);
  const series = [...top6, ...(rest.length ? [{label: "autres", c: "#9AA1B5", vals: per.map((_, i) => rest.reduce((a, x) => a + x.vals[i], 0))}] : [])];
  const totals = per.map((_, i) => series.reduce((a, x) => a + Math.max(0, x.vals[i]), 0));
  const mx = Math.max(1, ...totals), nice = (() => { const p = Math.pow(10, Math.floor(Math.log10(mx))); return Math.ceil(mx / p) * p; })();
  const bw = (W - left) / per.length, y = v => top + (H - top - bot) * (1 - v / nice);
  return html`<svg class="chart" viewBox=${`0 0 ${W} ${H}`} role="img" aria-label="Barres empilées par période">
    ${[0, .5, 1].map(f => html`<line x1=${left} x2=${W} y1=${y(nice * f)} y2=${y(nice * f)} stroke="var(--line)" /><text x=${W} y=${y(nice * f) - 3} text-anchor="end">${fmt0(nice * f)}</text>`)}
    ${per.map((p, i) => { let acc = 0; const x0 = left + i * bw + bw * .2, w = bw * .6; return html`<g>${series.map(sr => { const v = Math.max(0, sr.vals[i]); const y1 = y(acc + v), y0 = y(acc); acc += v; return v > 0 ? html`<rect x=${x0} y=${y1} width=${w} height=${Math.max(0, y0 - y1)} fill=${sr.c} />` : null; })}
      <text x=${x0 + w / 2} y=${H - 8} text-anchor="middle">${p.label}</text></g>`; })}
  </svg>
  <div class="legend" style="margin-top:8px">${series.map(sr => html`<span><i style=${`background:${sr.c}`}></i>${sr.label}</span>`)}</div>`;
}
function MyReports() {
  const list = Object.values(A().rep).sort((a, b) => (a.order ?? 99) - (b.order ?? 99) || a.name.localeCompare(b.name, "fr"));
  return html`<div class="card">${list.length ? list.map(r => html`<button class="row" onClick=${() => NAV.push({v: "report", id: r.id})}><span class="ic sm" style="background:var(--surface2)">${r.emoji || "📈"}</span><span class="grow"><div class="t1">${r.name}</div><div class="t2">${REP_TYPES[r.type]} · ${REP_GROUPS[r.group]} · ${r.count} ${{m: "mois", q: "trimestres", y: "années"}[r.period]}</div></span><span class="muted">›</span></button>`)
    : html`<div class="empty"><b>Aucun rapport enregistré</b>Crée tes propres vues : dépenses par tiers sur 12 mois, comparaison trimestre par trimestre, projet travaux…</div>`}</div>
    <button class="btn pri" onClick=${() => SHEET.open({type: "rep"})}><${Ic} n="plus" s=${18} />Nouveau rapport</button>`;
}
function ReportView({id}) {
  const r = A().rep[id];
  if (!r) return html`<${Top} title="Rapport" back />`;
  const {per, list, tot, total} = repData(r);
  const drill = (k, pi) => NAV.push({v: "repTx", id, k, pi});
  const last = per.length - 1;
  return html`<${Top} title=${r.name} sub=${REP_TYPES[r.type] + " · " + per[0].label + " → " + per[last].label} back right=${html`<button class="ibtn" aria-label="Modifier le rapport" onClick=${() => SHEET.open({type: "rep", id})}><${Ic} n="edit" /></button>`} />
    <main class="scr">
      ${r.type === "pie" && html`<section class="card" style="padding:16px;display:flex;justify-content:center"><${Donut} parts=${list.filter(x => x.total > 0).map(x => ({v: x.total, c: x.c}))} total=${r2(list.filter(x => x.total > 0).reduce((a, x) => a + x.total, 0))} label=${r.kind === "inc" ? "de revenus" : r.kind === "exp" ? "de dépenses" : "au total"} /></section>`}
      ${r.type === "bars" && html`<section class="card" style="padding:16px 12px 12px"><${StackBars} per=${per} list=${list} /></section>`}
      ${r.type === "compare" && per.length > 1 && html`<div class="card">${list.map(x => { const a = x.vals[last - 1], b = x.vals[last], d = r2(b - a);
        return html`<button class="row" onClick=${() => drill(x.k, last)}><span class="ic sm" style=${`background:color-mix(in srgb, ${x.c} 20%, transparent)`}></span><span class="grow"><div class="t1">${x.label}</div><div class="t2">${per[last - 1].label} : ${fmt0(a)} → ${per[last].label} : ${fmt0(b)}</div></span>
          <span class=${"amt " + (r.kind === "exp" ? (d > 0 ? "bad" : "pos") : (d >= 0 ? "pos" : "bad"))}>${fmt(d, true)}<small>${a ? (d >= 0 ? "+" : "") + Math.round(d / Math.abs(a) * 100) + " %" : "nouveau"}</small></span></button>`; })}</div>`}
      ${(r.type === "table" || r.type === "pie" || r.type === "bars") && html`<div class="card" style="overflow-x:auto">
        <table style="border-collapse:collapse;font-size:13.5px;min-width:100%;font-variant-numeric:tabular-nums">
          <thead><tr style="color:var(--muted);font-weight:600"><th style="text-align:left;padding:10px 12px;position:sticky;left:0;background:var(--surface)">${REP_GROUPS[r.group]}</th>${r.type === "table" ? per.map(p => html`<th style="text-align:right;padding:10px 8px;white-space:nowrap">${p.label}</th>`) : ""}${r.totals !== false && html`<th style="text-align:right;padding:10px 8px">Total</th>`}${r.avgs !== false && html`<th style="text-align:right;padding:10px 12px">Moy.</th>`}</tr></thead>
          <tbody>${list.map(x => html`<tr style="border-top:1px solid var(--line)"><td style="padding:10px 12px;position:sticky;left:0;background:var(--surface);font-weight:600;white-space:nowrap"><i style=${`display:inline-block;width:9px;height:9px;border-radius:3px;margin-right:7px;background:${x.c}`}></i>${x.label}</td>
            ${r.type === "table" ? x.vals.map((v, i) => html`<td style="text-align:right;padding:10px 8px;white-space:nowrap" onClick=${() => drill(x.k, i)}>${v ? fmt0(v) : html`<span class="muted">–</span>`}</td>`) : ""}
            ${r.totals !== false && html`<td style="text-align:right;padding:10px 8px;font-weight:700;white-space:nowrap" onClick=${() => drill(x.k, -1)}>${fmt0(x.total)}</td>`}${r.avgs !== false && html`<td style="text-align:right;padding:10px 12px;white-space:nowrap" class="muted">${fmt0(x.avg)}</td>`}</tr>`)}
          <tr style="border-top:2px solid var(--line);font-weight:700"><td style="padding:10px 12px;position:sticky;left:0;background:var(--surface)">Total</td>${r.type === "table" ? tot.map(v => html`<td style="text-align:right;padding:10px 8px;white-space:nowrap">${fmt0(v)}</td>`) : ""}${r.totals !== false && html`<td style="text-align:right;padding:10px 8px">${fmt0(total)}</td>`}${r.avgs !== false && html`<td style="text-align:right;padding:10px 12px">${fmt0(total / per.length)}</td>`}</tr></tbody>
        </table></div>`}
      ${!list.length && html`<div class="empty">Aucune opération ne correspond à ce rapport.</div>`}
      <p class="help">Touche une valeur pour voir les opérations correspondantes.</p>
    </main>`;
}
function RepTx({id, k, pi}) {
  const r = A().rep[id]; if (!r) return html`<${Top} title="Opérations" back />`;
  const per = repPeriods(r), from = pi < 0 ? per[0].from : per[pi].from, to = pi < 0 ? per[per.length - 1].to : per[pi].to;
  const list = Object.values(A().tx).filter(t => t.date >= from && t.date <= to && (t.splits || []).some(s => repMatch(r, t, s) && repKey(r, t, s) === k)).sort((a, b) => b.date.localeCompare(a.date));
  return html`<${Top} title=${repLabel(r, k)} sub=${(pi < 0 ? per[0].label + " → " + per[per.length - 1].label : per[pi].label)} back /><main class="scr"><div class="card">${list.length ? list.map(t => html`<${TxRow} t=${t} showAcc />`) : html`<div class="empty">Aucune opération.</div>`}</div></main>`;
}
function RepSheet({id, close}) {
  const r0 = id ? A().rep[id] : null;
  const [f, setF] = useState(() => r0 ? clone(r0) : {name: "", emoji: "📈", type: "table", kind: "exp", period: "m", count: 6, group: "top", accounts: [], cats: [], text: "", totals: true, avgs: true, until: ""});
  const set = (k, v) => setF(o => ({...o, [k]: v}));
  const tog = (k, v) => set(k, f[k].includes(v) ? f[k].filter(x => x !== v) : [...f[k], v]);
  const save = () => { const r = {...f, k: "rep", id: r0?.id || uid("rep"), name: f.name.trim() || (REP_TYPES[f.type] + " par " + REP_GROUPS[f.group].toLowerCase()), count: Math.max(1, Math.min(36, Number(f.count) || 6)), until: f.until || null}; Store.put(r); close(); if (!r0) setTimeout(() => NAV.push({v: "report", id: r.id}), 30); };
  return html`<${Sheet} title=${r0 ? "Modifier le rapport" : "Nouveau rapport"} close=${close} right=${html`<button class="link" onClick=${save}>Enregistrer</button>`}>
    <div class="grid2" style="grid-template-columns:72px 1fr"><${Field} label="Icône" id="rp-e"><input id="rp-e" value=${f.emoji} onInput=${e => set("emoji", e.target.value)} style="text-align:center;font-size:22px" /></${Field}><${Field} label="Nom" id="rp-n"><input id="rp-n" value=${f.name} onInput=${e => set("name", e.target.value)} placeholder="Ex. Courses par enseigne" /></${Field}></div>
    <${Field} label="Type"><${Seg} v=${f.type} set=${v => set("type", v)} opts=${Object.entries(REP_TYPES)} /></${Field}>
    <${Field} label="Montants"><${Seg} v=${f.kind} set=${v => set("kind", v)} opts=${[["exp", "Dépenses"], ["inc", "Revenus"], ["net", "Solde net"]]} /></${Field}>
    <div class="grid2"><${Field} label="Regrouper par" id="rp-g"><select id="rp-g" value=${f.group} onChange=${e => set("group", e.target.value)}>${Object.entries(REP_GROUPS).map(([k, l]) => html`<option value=${k}>${l}</option>`)}</select></${Field}>
      <${Field} label="Par" id="rp-p"><select id="rp-p" value=${f.period} onChange=${e => set("period", e.target.value)}><option value="m">mois</option><option value="q">trimestre</option><option value="y">année</option></select></${Field}>
      <${Field} label="Nombre de périodes" id="rp-c"><input id="rp-c" type="number" min="1" max="36" value=${f.count} onInput=${e => set("count", e.target.value)} /></${Field}>
      <${Field} label="Jusqu'à" id="rp-u" help="Vide : la période en cours."><input id="rp-u" type="date" value=${f.until || ""} onInput=${e => set("until", e.target.value)} /></${Field}></div>
    <div class="field"><span class="lb">Comptes</span><div class="chips"><button type="button" class=${"chip" + (!f.accounts.length ? " on" : "")} onClick=${() => set("accounts", [])}>Tous</button>${accList().map(a => html`<button type="button" class=${"chip" + (f.accounts.includes(a.id) ? " on" : "")} onClick=${() => tog("accounts", a.id)}>${a.emoji} ${a.name}</button>`)}</div></div>
    <div class="field"><span class="lb">Catégories</span><div class="chips"><button type="button" class=${"chip" + (!f.cats.length ? " on" : "")} onClick=${() => set("cats", [])}>Toutes</button>${topCats().map(c => html`<button type="button" class=${"chip" + (f.cats.includes(c.id) ? " on" : "")} onClick=${() => tog("cats", c.id)}><${CatGlyph} id=${c.id} box=${20} s=${13} /> ${c.name}</button>`)}</div><div class="help">Une catégorie principale inclut ses sous-catégories.</div></div>
    <${Field} label="Texte (libellé, tiers, commentaire ou projet)" id="rp-t"><input id="rp-t" value=${f.text} onInput=${e => set("text", e.target.value)} placeholder="Facultatif" /></${Field}>
    <${Toggle} on=${f.totals !== false} set=${v => set("totals", v)} label="Afficher les totaux" />
    <${Toggle} on=${f.avgs !== false} set=${v => set("avgs", v)} label="Afficher les moyennes par période" />
    <button class="btn pri" onClick=${save}>Enregistrer</button>
    ${r0 && html`<button class="btn danger" onClick=${() => confirmIt("Supprimer ce rapport ?", "Les opérations ne sont pas touchées.", "Supprimer", () => { Store.del(r0); close(); NAV.pop(); })}>Supprimer le rapport</button>`}
  </${Sheet}>`;
}

