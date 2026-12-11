"use strict";
/* Pécule — Modèle et calculs : comptes, échéances, prévisions, budgets.
   Scripts classiques chargés dans l'ordre (defer) : ils partagent leurs déclarations. Voir index.html. */
/* ============ Modèle ============ */
const TYPES = {courant:"Compte courant", carte:"Carte à débit différé", epargne:"Épargne", especes:"Espèces", pret:"Prêt"};
const GROUPS = [["courant","Au quotidien",["courant","especes"]],["carte","Cartes à débit différé",["carte"]],["epargne","Épargne",["epargne"]],["pret","Prêts",["pret"]]];
const PAY = {cb:"Carte", prelevement:"Prélèvement", virement:"Virement", cheque:"Chèque", especes:"Espèces", autre:"Autre"};
const STATUS = {prevue:"Prévue", saisie:"Créée", importee:"Créée (import)", pointee:"Validée", verrouillee:"Validée, relevé verrouillé", annulee:"Annulée"};
/* Solde affiché : le solde validé, cartes comprises (v48) ; un prêt garde son capital restant dû */
const shownBal = a => a.type === "pret" ? balance(a.id) : balance(a.id, {cleared: true});
const COLORS = ["#F2643D","#2F6FED","#13A38A","#E3579A","#F0A52E","#7B61FF","#D2486E","#5B6B8C","#3BA55C","#0EA5C6","#B7791F","#8A93AD"];

/* Ordre des comptes = celui de l'écran Comptes : par groupe, chaque compte suivi de ses cartes. Tous les menus le suivent. */
const accList = all => {
  const raw = Object.values(A().acc).filter(a => all || !a.hidden).sort((a, b) => (a.order ?? 99) - (b.order ?? 99) || a.name.localeCompare(b.name, "fr"));
  const out = [], seen = new Set(), add = a => { if (!seen.has(a.id)) { seen.add(a.id); out.push(a); } };
  for (const g of accGroups(raw.filter(x => !isKid(raw, x)))) for (const a of g.list) { add(a); kidsOf(raw, a.id).forEach(add); }
  raw.forEach(add);
  return out;
};
const accName = id => A().acc[id]?.name || "Compte supprimé";
const inCash = a => a.inCash != null ? a.inCash : (a.type === "courant" || a.type === "especes");
const inTotal = a => a.inTotal !== false;
/* v98 : carte à débit immédiat (a.imm) : ses achats sont enregistrés sur le compte débité, marqués viaCard ; la carte n'a pas de solde à elle */
const isImm = c => !!c && c.type === "carte" && !!c.imm;
const accTypeL = a => isImm(a) ? "Carte à débit immédiat" : a.type === "courant" && (a.joint || a.duo) ? "Compte joint" : TYPES[a.type];
const immOps = id => memo("imm" + id, () => Object.values(A().tx).filter(x => x.viaCard === id && x.st !== "annulee").sort((p, q) => q.date.localeCompare(p.date)));
/* dépensé avec une carte sur 30 jours glissants (plafond de paiement) */
const cardSpent30 = c => { const t = today(), from = addDays(t, -29); const l = isImm(c) ? immOps(c.id) : (idx()[c.id] || []).map(([x]) => x).filter(x => x.st !== "annulee" && x.account === c.id);
  return r2(-l.filter(x => x.date >= from && x.date <= t).reduce((s, x) => s + (x.amount || 0), 0)); };
/* seuil d'alerte d'un compte : « Alerte sous ce solde », sinon le découvert autorisé (v98), sinon 0 */
const accLim = a => a.warn != null && a.warn !== "" ? Number(a.warn) : a.overdraft ? -Math.abs(a.overdraft) : 0;
/* Un achat saisi « sur » une carte à débit immédiat va sur son compte, marqué viaCard ; un virement vers elle va vers ce compte */
function immFix(o) {
  if (!o || (o.k !== "tx" && o.k !== "sch")) return o;
  const D = Store.d.acc || {}, c = D[o.account];
  if (isImm(c) && D[c.linked]) o = {...o, account: c.linked, viaCard: c.id, pay: o.pay || "cb"};
  if ((o.splits || []).some(s => s.to && isImm(D[s.to]) && D[D[s.to].linked])) o = {...o, splits: o.splits.map(s => s.to && isImm(D[s.to]) && D[D[s.to].linked] ? {...s, to: D[s.to].linked} : s)};
  return o;
}

const cats = () => memo("cats", () => Object.values(A().cat).sort((a, b) => (a.order ?? 99) - (b.order ?? 99) || a.name.localeCompare(b.name, "fr")));
const topCats = () => cats().filter(c => !c.parent);
const kids = id => cats().filter(c => c.parent === id);
const cat = id => A().cat[id];
const catName = id => cat(id)?.name || "sans catégorie";
const catEmoji = id => { const c = cat(id); return c?.emoji || (c?.parent && cat(c.parent)?.emoji) || "·"; };
const catColor = id => { const c = cat(id); return c?.color || (c?.parent && cat(c.parent)?.color) || "#9AA1B5"; };
const catTop = id => { const c = cat(id); return c?.parent || id || null; };
const catSet = id => new Set([id, ...kids(id).map(c => c.id)]);
const findCat = name => cats().find(c => norm(c.name) === norm(name))?.id || null;
const people = () => Object.values(A().per).sort((a, b) => a.name.localeCompare(b.name, "fr"));

function sides(t) {
  const m = new Map();
  if (t.account) m.set(t.account, t.amount || 0);
  for (const s of t.splits || []) if (s.to && s.to !== t.account) m.set(s.to, (m.get(s.to) || 0) - (s.amount || 0));
  return [...m].map(([a, v]) => [a, r2(v)]);
}
const amtFor = (t, a) => { for (const [x, v] of sides(t)) if (x === a) return v; return 0; };
const sideSt = (t, a) => t.virtual ? "prevue" : t.st === "annulee" ? "annulee" : (!a || t.account === a) ? (t.st || "saisie") : (t.st2 || "saisie");
const setSide = (t, a, st) => t.account === a ? {...t, st} : {...t, st2: st};
/* Valider d'un geste : pour un virement entre tes comptes, les deux côtés à la fois (sauf un côté verrouillé par un relevé) */
/* Validée mais datée après aujourd'hui : le solde validé ne la compte qu'à sa date ; Pécule propose de la dater d'aujourd'hui (v68, salaire versé un jour plus tôt) */
const isValSt = s => s === "pointee" || s === "verrouillee";
const newlyVal = (b, t) => (isValSt(t.st) && !isValSt(b?.st)) || ((t.splits || []).some(x => x.to) && isValSt(t.st2) && !isValSt(b?.st2));
const askToday = ids => setTimeout(() => { const t0 = today(), l = ids.filter(i => { const t = A().tx[i]; return t && t.st !== "annulee" && t.date > t0; }); if (l.length) SHEET.open({type: "today", ids: l}); }, 60);
const setBoth = (t, st) => { const k = cur => cur === "verrouillee" ? cur : st; return (t.splits || []).some(x => x.to) ? {...t, st: k(t.st), st2: k(t.st2)} : {...t, st: k(t.st)}; };
const isTransfer = t => (t.splits || []).some(s => s.to);
/* Revenu : « refund » ou « feed » si la dernière rentrée de ce libellé dans cette catégorie l'était (v71) */
const lastMode = (name, c) => { const k = norm(name || "").trim(); if (!k || !c) return null; let best = null;
  for (const t of Object.values(A().tx)) { if (t.st === "annulee" || !(t.amount > 0) || norm(t.name || "").trim() !== k) continue; const sp = (t.splits || []).find(x => !x.to && x.cat === c && x.amount > 0); if (sp && (!best || t.date > best.t.date)) best = {t, sp}; }
  return best ? (best.sp.feed ? "feed" : best.sp.refund ? "refund" : null) : null; };
/* Virement à deux catégories (v70) : une catégorie au départ (s.cat), une à l'arrivée (s.cat2). L'argent passe d'un budget à l'autre :
   ni dépense ni revenu (hors des Analyses et du bilan), l'enveloppe du départ diminue, celle de l'arrivée augmente (lineMoved).
   Un virement avec la seule catégorie de départ garde l'ancien sens : compté comme une dépense de cette catégorie, comme dans iCompta. */
/* v71 : l'arrivée peut être répartie entre plusieurs budgets (s.arr : [{cat, amount}], montants positifs, total = montant du virement) ;
   un revenu (part positive sans virement) peut « alimenter le budget » de sa catégorie (s.feed) : ajouté au montant du budget, il reste un revenu dans les Analyses. */
const arrOf = sp => sp && sp.arr && sp.arr.length ? sp.arr.filter(x => x && x.cat && x.amount) : sp && sp.cat2 ? [{cat: sp.cat2, amount: Math.abs(sp.amount || 0)}] : [];
const isMove = s => !!(s && s.to && (s.cat2 || (s.arr && s.arr.length)));
const isFeed = s => !!(s && !s.to && s.feed && s.cat && (s.amount || 0) > 0);
const noStat = s => !!s.to && (!s.cat || isMove(s));

const idx = () => memo("idx", () => { const m = {}; for (const t of Object.values(A().tx)) for (const [a, v] of sides(t)) (m[a] || (m[a] = [])).push([t, v]); return m; });
function balance(a, o = {}) { if (!o.upTo) o = {...o, upTo: today()}; return memo("bal" + a + "|" + (o.upTo || "") + (o.cleared ? "c" : "") + (o.locked ? "l" : "") + (o.byValue ? "v" : ""), () => balance0(a, o)); }
function balance0(a, o) {
  let b = A().acc[a]?.initial || 0;
  for (const [t, v] of idx()[a] || []) {
    if (t.st === "annulee") continue;
    if (o.upTo && (o.byValue ? (t.vdate || t.date) : t.date) > o.upTo) continue;
    if (o.cleared) { const s = sideSt(t, a); if (s !== "pointee" && s !== "verrouillee") continue; }
    if (o.locked && sideSt(t, a) !== "verrouillee") continue;
    b += v;
  }
  return r2(b);
}

const step = (d, f, anchor) => { const n = Math.max(1, f?.n || 1); switch (f?.u) { case "d": return addDays(d, n); case "w": return addDays(d, 7*n); case "y": return addMonths(d, 12*n, anchor); default: return addMonths(d, n, anchor); } };
function freqLabel(f) { const n = f?.n || 1, u = f?.u || "m"; if (n === 1) return {d:"Chaque jour", w:"Chaque semaine", m:"Chaque mois", y:"Chaque année"}[u]; return `Tous les ${n} ${{d:"jours", w:"semaines", m:"mois", y:"ans"}[u]}`; }

const fromSched = (s, d, id) => { const ov = (s.ov || {})[d] || {}; return {virtual:true, kind:"sch", sch:s.id, id, date:ov.date || d, odate:d, account:ov.account || s.account, name:ov.name || s.name, amount:ov.amount ?? s.amount, splits:clone(ov.splits || s.splits || []), pay:s.pay, payee:s.payee, project:s.project, comment:s.comment, shares:s.shares, edited:!!s.ov?.[d], ...(s.viaCard && !ov.account ? {viaCard: s.viaCard} : {})}; };
const rateAt = (rates, d, def) => { let r = def || 0; for (const x of (rates || []).slice().sort((a, b) => a.from.localeCompare(b.from))) if (x.from <= d) r = x.rate; return r; };

/* Intérêts estimés : moyenne du solde jour par jour sur la période, au taux en vigueur */
function interestFor(a, from, to, extra) {
  const ev = [];
  for (const [t, v] of idx()[a.id] || []) if (t.st !== "annulee" && t.date >= from && t.date <= to) ev.push([t.date, v]);
  for (const o of extra || []) if (o.date >= from && o.date <= to) { const v = amtFor(o, a.id); if (v) ev.push([o.date, v]); }
  ev.sort((x, y) => x[0].localeCompare(y[0]));
  const rates = a.rates?.length ? a.rates : [{from: "1900-01-01", rate: a.rate || 0}];
  let bal = balance(a.id, {upTo: addDays(from, -1)}), d = from, i = 0, sum = 0;
  while (d <= to) {
    while (i < ev.length && ev[i][0] <= d) bal += ev[i++][1];
    let nd = i < ev.length ? ev[i][0] : addDays(to, 1);
    for (const r of rates) if (r.from > d && r.from < nd) nd = r.from;
    const days = daysBetween(d, nd);
    sum += Math.max(0, bal) * days * rateAt(rates, d) / 100 / 365;
    d = nd;
  }
  return r2(sum);
}

/* « Sauf en » : mois sans prélèvement (1 à 12), chaque année, pour une échéance en mois. Ces mois-là, l'échéance n'existe pas. */
const MOIS_L = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
const MOIS_C = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
const offOf = s => s?.freq?.u === "m" && Array.isArray(s.offM) && s.offM.length ? s.offM : null;
const isOff = (s, d) => { const o = offOf(s); return !!o && !!d && o.includes(Number(d.slice(5, 7))); };
const monthsList = ms => { const l = [...ms].sort((a, b) => a - b).map(m => MOIS_L[m - 1]); return l.length > 1 ? l.slice(0, -1).join(", ") + " et " + l[l.length - 1] : l[0] || ""; };
const offLabel = s => offOf(s) ? " sauf " + monthsList(offOf(s)) : "";
/* part mensuelle d'une échéance (lissage) en tenant compte des mois sautés */
function schPerMonth(s) {
  const o = offOf(s); if (!o) return perMonth(s.freq);
  let c = 0, d = s.next, g = 0; const lim = addMonths(s.next, 60, Number(s.next.slice(8)));
  while (d < lim && g++ < 400) { if (!isOff(s, d)) c++; d = step(d, s.freq, s.anchor); }
  return c / 60;
}

/* Occurrences prévues : échéancier, débits des cartes, prêts, intérêts d'épargne, restes de budget */
function occurrences(until) {
  return memo("occ" + until, () => {
    const D = A(), out = [], start = S().start || "2000-01-01";
    for (const s of Object.values(D.sch)) {
      if (s.paused || !s.next) continue;
      let d = s.next, left = s.left, g = 0;
      while (d <= until && g++ < 500) {
        if (s.end && d > s.end) break;
        if (left != null && left <= 0) break;
        if (isOff(s, d)) { d = step(d, s.freq, s.anchor); continue; }
        const id = "tx_s_" + s.id + "_" + d;
        if (!D.tx[id] && !(s.skips || []).includes(d)) out.push(fromSched(s, d, id));
        if (left != null) left--;
        d = step(d, s.freq, s.anchor);
      }
    }
    const schOut = out.slice();
    for (const c of Object.values(D.acc)) {
      if (c.type !== "carte" || !c.linked || !c.debitDay) continue;
      let k = ym(start), credits = 0, g = 0;
      const close = c.closeDay ? Number(c.closeDay) : 0;
      while (g++ < 240) {
        const [y, m] = k.split("-").map(Number);
        const date = `${k}-${pad(Math.min(c.debitDay, dim(y, m)))}`;
        if (date > until) break;
        const id = "tx_card_" + c.id + "_" + k;
        if (date >= start && !D.tx[id]) {
          let cut;
          if (!close) cut = eom(ymAdd(k, -1));
          else { const kk = close < c.debitDay ? k : ymAdd(k, -1); const [yy, mm] = kk.split("-").map(Number); cut = `${kk}-${pad(Math.min(close, dim(yy, mm)))}`; }
          let bal = balance(c.id, {upTo: cut, byValue: true}) + credits;
          if (c.initDebit && date < c.initDebit) bal -= (c.initial || 0);
          for (const o of schOut) if ((o.vdate || o.date) <= cut) bal += amtFor(o, c.id);
          const amt = r2(-bal);
          if (amt > 0.004) {
            out.push({virtual:true, kind:"card", card:c.id, id, date, account:c.linked, name:"Débit " + c.name, amount:-amt, splits:[{to:c.id, amount:-amt}], pay:"prelevement", cut});
            credits += amt;
          }
        }
        k = ymAdd(k, 1);
      }
    }
    for (const l of Object.values(D.acc)) {
      const L = l.loan;
      if (l.type !== "pret" || !L || !L.payment || !L.from || !L.first) continue;
      let d = L.first, paid = 0, g = 0, n = 0; const anchor = Number(L.first.slice(8));
      while (d <= until && g++ < 480 && !(L.stop && d >= L.stop)) {
        const id = "tx_loan_" + l.id + "_" + ym(d);
        if (!D.tx[id]) {
          const cap = r2(-balance(l.id, {upTo: d}) - paid);
          if (cap <= 0.004) break;
          const rate = rateAt(L.rates, d, L.rate);
          const intr = r2(cap * rate / 1200), ins = r2(L.ins || 0);
          const pay = rateAt(L.pays, d, L.payment);
          const capPart = r2(Math.max(0, Math.min(cap, pay - intr - ins)));
          const splits = [{to:l.id, amount:-capPart, memo:"capital"}];
          if (intr > 0) splits.push({cat:L.catInt || findCat("intérêts d'emprunt"), amount:-intr, memo:"intérêts"});
          if (ins > 0) splits.push({cat:L.catIns || findCat("assurance emprunt"), amount:-ins, memo:"assurance"});
          out.push({virtual:true, kind:"loan", loanId:l.id, id, date:d, account:L.from, name:"Échéance " + l.name, amount:r2(-(capPart + intr + ins)), splits, pay:"prelevement"});
          paid += capPart;
        }
        d = addMonths(d, 1, anchor);
      }
    }
    for (const a of Object.values(D.acc)) {
      if (a.type !== "epargne" || !(a.rate || a.rates?.length)) continue;
      const f = a.intFreq || "y", stepM = f === "m" ? 1 : f === "q" ? 3 : 12;
      let ps = f === "y" ? start.slice(0, 4) + "-01-01" : f === "q" ? `${start.slice(0, 4)}-${pad(Math.floor((Number(start.slice(5, 7)) - 1) / 3) * 3 + 1)}-01` : ym(start) + "-01", g = 0;
      while (g++ < 120) {
        const pe = addDays(addMonths(ps, stepM), -1);
        if (pe > until) break;
        const id = "tx_int_" + a.id + "_" + pe;
        if (!D.tx[id] && pe >= start) {
          const v = interestFor(a, ps < start ? start : ps, pe, schOut);
          if (v > 0.004) out.push({virtual:true, kind:"int", accId:a.id, id, date:pe, account:a.id, name:"Intérêts " + a.name + " (estimés)", amount:v, splits:[{cat:a.intCat || findCat("intérêts") || findCat("autres revenus"), amount:v}], pay:"virement"});
        }
        ps = addMonths(ps, stepM);
      }
    }
    for (const o of halfOccs(start, until)) out.push(o);
    const t = today(), base = out.slice();
    for (const b of budgets(true)) {
      if (b.remaining === false) continue;
      const pc = payCard(b), acc = pc ? pc.linked : budRemAcc(b);
      if (!acc) continue;
      for (const l of linesOf(b.id)) for (const [ps, pe] of periodsOf(l, t, until)) {
        if (pe < t || (pe > until && !(l.first && !l.income))) continue;
        /* v118 : enveloppe enlevée dans « Et si… » (simEnd) dont la période est coupée par l'enlèvement : son argent est libéré, pas retiré */
        if (l.simEnd && pe === l.end) { const nat = periodsOf({...l, end: null}, ps, ps)[0]; if (nat && nat[1] > pe) continue; }
        const id = "tx_b_" + l.id + "_" + ps;
        const rem = r2(lineBudget(l, ps) - lineActual(l, ps, pe) - linePlanned(l, ps, pe, base));
        if (rem > 0.004 && !D.tx[id]) { const v = l.income ? rem : -rem; const dated = l.first && !l.income, du = dated ? dueDay(l, pe) : pe, d0 = dated && du < t ? t : du;
          const dd = pc && !l.income ? cardDebitFor(pc, d0) : d0; if (dd > until) continue;
          out.push({virtual:true, kind:"bud", line:l.id, id, date:dd, account:acc, name:(dated ? remName(l) + " (enveloppe" : "Budget " + remName(l) + " (reste") + (pc && !l.income ? ", débit " + pc.name + ")" : ")"), amount:v, splits:[{cat:l.cat === "__other__" ? null : l.cat, amount:v}], pay:"autre"}); }
      }
      /* Enveloppe datée dont la période est finie : ce qui n'a pas été dépensé reste réservé (retiré aujourd'hui) jusqu'à ta décision */
      for (const l of linesOf(b.id)) { const q = dueAsk(l); if (!q || t > until) continue; const v = -q.rem;
        out.push({virtual:true, kind:"bud", line:l.id, id:"tx_bd_" + l.id + "_" + q.ps, date:t, account:acc, name:remName(l) + " (à décider)", amount:v, splits:[{cat:l.cat === "__other__" ? null : l.cat, amount:v}], pay:"autre"}); }
      /* v117 : reste d'un mois fini pas encore décidé (clôture du mois) : réservé aujourd'hui */
      for (const l of linesOf(b.id)) for (const q of closeAsk(l)) { if (q.rem <= 0.004 || t > until) continue; const v = -q.rem;
        out.push({virtual:true, kind:"bud", line:l.id, id:"tx_bc_" + l.id + "_" + q.ps, date:t, account:acc, name:"Budget " + remName(l) + " de " + monthOf(q.ps) + " (à décider)", amount:v, splits:[{cat:l.cat === "__other__" ? null : l.cat, amount:v}], pay:"autre"}); }
    }
    return out.sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name));
  });
}
/* Prochaine date encore à venir d'une échéance (saute celles déjà créées ou passées) */
function nextPending(s) {
  if (!s || s.paused || !s.next) return null;
  const D = A(); let d = s.next, left = s.left, g = 0;
  while (g++ < 600) {
    if (s.end && d > s.end) return null;
    if (left != null && left <= 0) return null;
    if (isOff(s, d)) { d = step(d, s.freq, s.anchor); continue; }
    if (!D.tx["tx_s_" + s.id + "_" + d] && !(s.skips || []).includes(d)) return d;
    if (left != null) left--;
    d = step(d, s.freq, s.anchor);
  }
  return null;
}
const dueNow = () => occurrences(today()).filter(o => o.date <= today() && o.kind !== "bud");

function advance(s, date) {
  const skips = s.skips || [], ov = {...(s.ov || {})}; delete ov[date];
  if (date !== s.next) { Store.put({...s, ov, skips: [...skips, date]}); return; }
  let next = step(s.next, s.freq, s.anchor), left = s.left != null ? s.left - 1 : null, g = 0;
  while ((A().tx["tx_s_" + s.id + "_" + next] || isOff(s, next)) && g++ < 60) { if (!isOff(s, next) && left != null) left--; next = step(next, s.freq, s.anchor); }
  Store.put({...s, next, left, ov, skips: skips.filter(x => x > next)});
}
/* v91 (proposition A) : un débit de carte validé plus petit que prévu. La banque a souvent laissé les achats des derniers jours
   du cycle pour le débit suivant : on les montre (7 derniers jours, par date de débit), on coche d'office ceux qui font exactement
   l'écart s'il y en a, et ceux qui restent cochés passent sur le débit suivant (date de débit = lendemain de l'arrêté). */
function cardGapInfo(o, typed) {
  const c = o && o.kind === "card" && A().acc[o.card]; if (!c || !o.cut || isNaN(typed) || !(typed >= 0)) return null;
  const gap = r2(-o.amount - typed); if (gap < 0.01) return null;
  const from = addDays(o.cut, -7), vd = t => t.vdate || t.date;
  const list = Object.values(A().tx).filter(t => t.account === c.id && t.st !== "annulee" && t.amount < 0 && !isTransfer(t) && vd(t) > from && vd(t) <= o.cut)
    .sort((a, b) => vd(b).localeCompare(vd(a)) || a.amount - b.amount).slice(0, 14);
  let exact = null;
  for (let m = 1; m < (1 << list.length) && !exact; m++) { let sum = 0; for (let i = 0; i < list.length; i++) if (m & (1 << i)) sum += list[i].amount;
    if (Math.abs(r2(-sum) - gap) < 0.005) exact = list.filter((_, i) => m & (1 << i)).map(t => t.id); }
  return {gap, list, exact, next: cardDebitFor(c, addDays(o.cut, 1)), moveTo: addDays(o.cut, 1)};
}
function validateOcc(o, over) {
  const t = {...clone(o), ...(over || {}), k:"tx"}; delete t.virtual; delete t.odate; delete t.edited; if (!t.st) t.st = "saisie";
  Store.put(t);
  if (o.kind === "sch" && A().sch[o.sch]) advance(A().sch[o.sch], o.odate || o.date);
}
function skipOcc(o) {
  if (o.kind === "sch") { const s = A().sch[o.sch]; const d = o.odate || o.date; if (s) { if (d === s.next) advance(s, d); else Store.put({...s, skips: [...(s.skips || []), d]}); } }
  else { const t = {...clone(o), k:"tx", st:"annulee", name:o.name + " (ignorée)"}; delete t.virtual; Store.put(t); }
}
const IC_CATS = [], IC_KEEP = [], IC_MAP = {};
async function migrateIcompta() {}
async function importIcompta() {}
/* v123 : une seule fois, catégories ajoutées à la demande, sur un seul Pécule (reconnu à ses comptes courant et joint).
   Seulement créées si aucune catégorie ne porte déjà ce nom ; aucune opération ni échéance n'est modifiée. */
const CAT_ADD = {accs: ["acc_ic_compte-courant_1a7c", "acc_ic_compte-joint_1d30"], cats: [
  ["Impôts et taxes", "receipt", "#5B6B8C", "dep"], ["Sport et loisirs", "sport", "#13A38A", "dep"], ["Vêtements", "shirt", "#E3579A", "dep"],
  ["Équipement / high-tech", "bag", "#7B61FF", "dep"], ["Coiffeur / soins", "scissors", "#D2486E", "dep"], ["Dons", "heart", "#F0A52E", "dep"],
  ["Remboursements", "euro", "#3BA55C", "rev"]]};
async function catAddMigrate() {
  const D = A(), st = S(); if (!st || st.catAdd123) return;
  if (CAT_ADD.accs.every(id => D.acc[id])) {
    const have = new Set(Object.values(D.cat).map(c => norm(c.name).trim())), tops = Object.values(D.cat).filter(c => !c.parent);
    let o = Math.max(0, ...tops.map(c => c.order || 0)); const ops = [];
    for (const [name, icon, color, type] of CAT_ADD.cats) if (!have.has(norm(name))) ops.push(["put", {k: "cat", id: uid("cat"), name, icon, color, type, parent: null, order: ++o}]);
    ops.push(["put", {...S(), k: "set", id: "set_main", catAdd123: true}]); await Store.bulk(ops);
  } else await Store.put({...st, k: "set", id: "set_main", catAdd123: true});
}
async function autoRun() {
  if (!S().start) return;
  await importIcompta();
  await migrateIcompta();
  await migrateBudgets();
  await catAddMigrate();
  try { if (await makeBackup(false)) console.log("sauvegarde mensuelle créée"); } catch {}
  const due = dueNow().filter(o => o.kind === "sch" && A().sch[o.sch]?.auto);
  for (const o of due) validateOcc(o);
  if (due.length) toast(due.length + (due.length > 1 ? " échéances passées automatiquement" : " échéance passée automatiquement"));
}

/* ============ Budgets ============ */
const DUR_DEF = {n: 1, u: "m"};
const budgets = all => Object.values(A().bdg).filter(b => all || !b.hidden).sort((a, b) => (a.order ?? 99) - (b.order ?? 99) || a.name.localeCompare(b.name, "fr"));
const normLine = l => ({...l, start: !l.start ? ym(S().start || today()) + "-01" : l.start.length === 7 ? l.start + "-01" : l.start, dur: l.dur || DUR_DEF, budget: l.budget || "__legacy"});
const linesOf = bid => memo("lines" + bid, () => Object.values(A().bud).map(normLine).filter(l => l.budget === bid).sort((a, b) => (a.income ? 1 : 0) - (b.income ? 1 : 0) || (a.cat === "__other__" ? 1 : 0) - (b.cat === "__other__" ? 1 : 0) || lineName(a).localeCompare(lineName(b), "fr")));
const lineById = id => A().bud[id] ? normLine(A().bud[id]) : null;
const lineName = l => l.label || (l.cat === "__other__" ? "autres catégories" : catName(l.cat));
/* Nom des lignes « Budget … (reste) » : le budget, puis la ligne s'il en a plusieurs (« Budget Vacances · Hiver ») (v64) */
const remName = l => { const b = A().bdg[l.budget]; if (!b) return lineName(l); return linesOf(b.id).length > 1 ? b.name + " · " + capF(lineName(l)) : b.name; };
const budgetOf = l => A().bdg[l.budget] || {id: "__legacy", name: "Budget", emoji: "🎯", accounts: l.accounts || []};
const bAccs = b => memo("ba" + b.id + (b.accounts || []).join(",") + (b.noCards ? 1 : 0), () => { const own = (b.accounts || []).filter(id => A().acc[id]); if (!own.length || b.noCards) return own; const cards = Object.values(A().acc).filter(a => a.type === "carte" && own.includes(a.linked) && !own.includes(a.id)).map(a => a.id); return [...own, ...cards]; });
function cardCutOf(c, k) { const close = c.closeDay ? Number(c.closeDay) : 0; if (!close) return eom(ymAdd(k, -1)); const kk = close < c.debitDay ? k : ymAdd(k, -1); const [yy, mm] = kk.split("-").map(Number); return `${kk}-${pad(Math.min(close, dim(yy, mm)))}`; }
function cardDebitFor(c, d) { let k = ym(d); for (let g = 0; g < 4; g++, k = ymAdd(k, 1)) if (cardCutOf(c, k) >= d) { const [y, m] = k.split("-").map(Number); return `${k}-${pad(Math.min(c.debitDay, dim(y, m)))}`; } return d; }
const payCard = b => { const c = b.payWith && A().acc[b.payWith]; return c && c.type === "carte" && c.linked && A().acc[c.linked] && c.debitDay ? c : null; };
const budRemAcc = b => { const D = A(); const own = bAccs(b); return own.find(id => inCash(D.acc[id])) || own.map(id => D.acc[id]).find(a => a.type === "carte" && D.acc[a.linked])?.linked || (own.length ? own[0] : accList().find(inCash)?.id) || null; };
const bAccLabel = b => { const own = (b.accounts || []).filter(id => A().acc[id]); if (!own.length) return "tous les comptes"; const extra = bAccs(b).filter(id => !own.includes(id)); return own.map(accName).join(", ") + (extra.length ? " + " + extra.map(accName).join(", ") : ""); };
const durLabel = d => { const n = d?.n || 1, u = d?.u || "m"; if (n === 1) return {d: "par jour", w: "par semaine", m: "par mois", y: "par an"}[u]; return `tous les ${n} ${{d: "jours", w: "semaines", m: "mois", y: "ans"}[u]}`; };
/* Enveloppe datée (option A, v66) : l.first = 1re date de dépense (AAAA-MM-JJ), l.once = une seule fois. Chaque période va du lendemain
   de la précédente (ou de l.start) à la fin du mois de la date de dépense ; ce qui reste est retiré à cette date. */
/* v114 : vacances scolaires de la zone C (arrêtés publiés) : [premier jour, reprise des cours] ; le dernier jour est la veille de la reprise.
   À compléter à chaque calendrier publié (environ deux ans d'avance). Au-delà : même jour un an plus tard, marqué « estimé ». */
const VAC_C = {
  toussaint: [["2025-10-18", "2025-11-03"], ["2026-10-17", "2026-11-02"], ["2027-10-23", "2027-11-08"]],
  noel: [["2025-12-20", "2026-01-05"], ["2026-12-19", "2027-01-04"], ["2027-12-18", "2028-01-03"]],
  hiver: [["2026-02-21", "2026-03-09"], ["2027-02-06", "2027-02-22"], ["2028-02-12", "2028-02-28"]],
  printemps: [["2026-04-18", "2026-05-04"], ["2027-04-03", "2027-04-19"], ["2028-04-15", "2028-05-02"]],
  ete: [["2025-07-05", "2025-09-01"], ["2026-07-04", "2026-09-01"], ["2027-07-03", "2027-09-02"], ["2028-07-04", null]],
};
const VAC_N = {toussaint: ["Toussaint", "de la Toussaint"], noel: ["Noël", "de Noël"], hiver: ["Hiver", "d'hiver"], printemps: ["Printemps", "de printemps"], ete: ["Été", "d'été"]};
const yPlus1 = d => { const y = Number(d.slice(0, 4)) + 1, m = Number(d.slice(5, 7)); return y + "-" + d.slice(5, 8) + pad(Math.min(Number(d.slice(8)), dim(y, m))); };
/* dates d'une enveloppe qui suit les vacances (l.school = {v, edge: "fin" | "debut"}), dans l'ordre ; est = date estimée */
const vacSeq = sc => memo("vac" + sc.v + sc.edge, () => {
  const out = (VAC_C[sc.v] || []).map(([a, b]) => sc.edge === "debut" ? a : b ? addDays(b, -1) : null).filter(Boolean).map(d => ({d, est: false}));
  let last = out.length ? out[out.length - 1].d : null; for (let i = 0; last && i < 40; i++) { last = yPlus1(last); out.push({d: last, est: true}); }
  return out;
});
/* la prochaine date (celle de la période en cours : fin de son mois pas encore passée) */
const vacNext = (sc, t) => vacSeq(sc).find(x => eom(ym(x.d)) >= t) || null;
const vacGuess = d => { const m = d ? Number(d.slice(5, 7)) : 7; return m === 10 || m === 11 ? "toussaint" : m === 12 || m === 1 ? "noel" : m === 2 || m === 3 ? "hiver" : m === 4 || m === 5 ? "printemps" : "ete"; };
const dueDay = (l, pe) => { if (l.school && !l.once) { const x = vacSeq(l.school).find(x => ym(x.d) === ym(pe)); if (x) return x.d; }
  return l.once ? l.first : pe.slice(0, 7) + "-" + pad(Math.min(Number(l.first.slice(8)), dim(Number(pe.slice(0, 4)), Number(pe.slice(5, 7))))); };
/* Début d'une enveloppe datée : la période qui finit le mois de la 1re date commence 12 mois plus tôt, jamais après le mois en cours */
const dueStart = (first, once) => { const cur = ym(today()) + "-01"; if (once) return cur < first ? cur : ym(first) + "-01"; const s0 = ymAdd(ym(first), -11) + "-01"; return s0 < cur ? s0 : cur; };
/* Champs d'une ligne qui passe en enveloppe datée (fiche de la ligne et « Ajouter une date », v67) */
const datedLine = (o, l0, first, once, school) => ({...o, first, once: !!once, school: !once && school ? {v: school.v, edge: school.edge} : null,
  start: l0 && ((l0.first === first && !!l0.once === !!once) || (school && !once && l0.first && !l0.once)) ? l0.start : dueStart(first, !!once), end: once ? eom(ym(first)) : null, dur: {n: 1, u: "y"}, carry: false, dueSince: l0?.first && l0.dueSince ? l0.dueSince : today()});
const dueHelp = first => first ? "Les Prévisions retirent ce qui reste le " + dayShort(first).replace(/\.$/, "") + ". Après la fin " + deN(MOIS[Number(first.slice(5, 7)) - 1]) + ", Pécule te demande quoi faire de ce qui n'a pas été dépensé." : "Les Prévisions retirent ce qui reste à cette date ; ensuite, Pécule te demande quoi faire de ce qui n'a pas été dépensé.";
/* Budget annuel sans date (une enveloppe par an) : la vignette propose « Ajouter une date » (v67) */
const yearlyUndated = l => !!l && !l.first && !l.income && ((Number(l.dur?.n || 1) === 1 && l.dur?.u === "y") || (Number(l.dur?.n) === 12 && (l.dur?.u || "m") === "m"));
function periodsOf(l, from, to) {
  /* v114 : enveloppe qui suit les vacances : chaque période finit le mois des vacances de l'année suivante */
  if (l.first && l.school && !l.once) return memo("pers" + l.id + "|" + from + to + l.start + l.first + l.school.v + l.school.edge + (l.end || ""), () => {
    const out = [], f0 = ym(l.first) + "-01"; let ps = l.start;
    for (const x of vacSeq(l.school)) {
      if (x.d < f0) continue; if (ps > to) break;
      let pe = eom(ym(x.d)); if (pe < ps) continue; if (l.end && pe > l.end) pe = l.end;
      if (pe >= from) out.push([ps, pe]);
      if (l.end && pe >= l.end) break; ps = addDays(pe, 1);
    }
    return out;
  });
  if (l.first) return memo("perd" + l.id + "|" + from + to + l.start + l.first + (l.once ? 1 : 0) + (l.end || ""), () => {
    const out = []; let ps = l.start, k = ym(l.first), g = 0;
    while (ps <= to && g++ < 300) {
      let pe = eom(k); if (l.end && pe > l.end) pe = l.end;
      if (pe >= ps && pe >= from) out.push([ps, pe]);
      if (l.once || (l.end && pe >= l.end)) break;
      ps = addDays(pe, 1); k = ymAdd(k, 12);
    }
    return out;
  });
  return memo("per" + l.id + "|" + from + to + l.start + (l.end || "") + (l.dur.n || 1) + l.dur.u, () => {
    const out = []; let ps = l.start, g = 0; const anchor = Number(l.start.slice(8));
    while (ps <= to && g++ < 5000) {
      if (l.end && ps > l.end) break;
      const nx = step(ps, l.dur, anchor); let pe = addDays(nx, -1); if (l.end && pe > l.end) pe = l.end;
      if (pe >= from) out.push([ps, pe]);
      ps = nx;
    }
    return out;
  });
}
const periodAt = (l, d) => (d < l.start || (l.end && d > l.end)) ? null : periodsOf(l, d, d)[0] || null;
/* Période précédente d'une ligne de budget, pour le report. Aucune avant le début des données de Pécule (S().start) :
   sans ses dépenses (restées dans iCompta), son enveloppe entière serait reportée à tort. */
const prevPeriod = (l, ps) => { if (ps <= l.start) return null; const pp = periodsOf(l, addDays(ps, -1), addDays(ps, -1))[0] || null;
  return pp && S().start && pp[1] < S().start ? null : pp; };
function periodLabel(ps, pe) {
  if (ps.slice(8) === "01" && pe === eom(ym(ps))) return monthLabel(ym(ps));
  if (ps.slice(5) === "01-01" && pe.slice(5) === "12-31" && ps.slice(0, 4) === pe.slice(0, 4)) return "année " + ps.slice(0, 4);
  if (ps.slice(8) === "01" && pe === eom(ym(pe)) && ps.slice(0, 4) === pe.slice(0, 4)) return monthShort(ps) + " → " + monthLabel(ym(pe));
  return dayShort(ps) + " → " + dayShort(pe) + (pe.slice(0, 4) !== today().slice(0, 4) ? " " + pe.slice(0, 4) : "");
}
function baseAmt(l, ps) {
  if (l.ov && l.ov[ps] != null) return l.ov[ps];
  let a = l.amount || 0;
  for (const h of (l.hist || []).slice().sort((x, y) => x.from.localeCompare(y.from))) if (h.from <= ps) a = h.amount;
  return a;
}
/* Enveloppe datée dont la dernière période est finie et dont il reste de l'argent : Pécule demande quoi en faire (v66).
   Seulement pour les périodes finies après la pose de la date (l.dueSince). */
function dueAsk(l) {
  /* v110 : une enveloppe enlevée dans Simuler (simEnd) n'est pas « arrivée à échéance » : son reste n'est pas mis de côté */
  if (!l.first || l.income || !l.dueSince) return null;
  const t = today(), ps = periodsOf(l, l.dueSince, addDays(t, -1)).filter(p => p[1] < t && p[1] >= l.dueSince && !(l.simEnd && p[1] === l.end)).pop();
  if (!ps || (l.done && l.done[ps[0]])) return null;
  const bud = lineBudget(l, ps[0]), spent = lineActual(l, ps[0], ps[1]), rem = r2(bud - spent);
  return rem > 0.004 ? {l, ps: ps[0], pe: ps[1], bud, spent, rem} : null;
}
const dueAsks = () => memo("dueAsks", () => budgets(true).flatMap(b => linesOf(b.id).map(dueAsk).filter(Boolean)));
/* « back » : rendu au compte ; « keep » : ajouté à la période suivante ; « move » : ajouté à l'enveloppe choisie (sa période en cours ou la prochaine) */
async function decideRest(q, choice, toId) {
  const raw = A().bud[q.l.id], ops = [], done = {...(raw.done || {}), [q.ps]: choice === "move" ? "move:" + toId : choice};
  const addTo = (r, ps) => ({...r, mv: {...(r.mv || {}), [ps]: r2(((r.mv || {})[ps] || 0) + q.rem)}});
  if (choice === "keep") { const nx = periodsOf(q.l, addDays(q.pe, 1), addDays(q.pe, 1))[0]; ops.push(["put", nx ? addTo({...raw, done}, nx[0]) : {...raw, done}]); }
  else if (choice === "move" && toId && A().bud[toId]) {
    const tl = lineById(toId), t = today(), p = periodAt(tl, t) || periodsOf(tl, t, addDays(t, 800))[0];
    ops.push(["put", {...raw, done}]); if (p) ops.push(["put", addTo(A().bud[toId], p[0])]);
  } else ops.push(["put", {...raw, done}]);
  await Store.bulk(ops);
}
/* v117 (maquette A « la clôture du mois ») : à la fin d'un mois, Pécule demande ce que devient le reste (ou le dépassement)
   de chaque budget mensuel. Rien n'est appliqué avant « Valider » ; le reste est réservé jusque-là. Les mois finis avant
   décembre 2026 gardent l'ancien report automatique (« Reporter le reste ») ; ensuite la case ne fait que proposer le choix. */
const CLOSE_FROM = "2026-12-01";
const monthCal = l => !!l && !l.income && !l.first && !!l.dur && l.dur.n === 1 && l.dur.u === "m" && (l.start || "").slice(8) === "01";
function closeAsk(l) {
  if (!monthCal(l)) return [];
  const t = today(); if (t <= CLOSE_FROM) return [];
  return periodsOf(l, CLOSE_FROM, addDays(t, -1)).filter(p => p[0] >= CLOSE_FROM && p[1] < t && !(l.done && l.done[p[0]])).map(p => {
    const bud = lineBudget(l, p[0]), spent = lineActual(l, p[0], p[1]); return {l, ps: p[0], pe: p[1], bud, spent, rem: r2(bud - spent)}; });
}
/* à décider : reste ou dépassement ; les budgets tout juste épuisés n'ont rien à décider */
const closeAll = () => memo("closeAll", () => budgets(true).flatMap(b => linesOf(b.id).flatMap(closeAsk)));
const closeAsks = () => closeAll().filter(q => Math.abs(q.rem) > 0.004);
const closeDefault = q => q.rem > 0 ? (q.l.carry ? "keep" : "back") : (q.l.carry ? "cut" : "absorb");
/* choix : back (reste remis sur le compte), keep (reste ajouté au mois suivant), move:<ligne> (reste ajouté à un autre budget),
   absorb (dépassement pris sur le compte), cut (dépassement retiré du mois suivant). Une seule modification pour tout. */
async function decideClose(list) {
  const w = {}, get = id => w[id] || (w[id] = clone(A().bud[id])), t = today();
  const add = (id, ps, v) => { const r = get(id); r.mv = {...(r.mv || {}), [ps]: r2(((r.mv || {})[ps] || 0) + v)}; };
  for (const {q, choice, to} of list) {
    const r = get(q.l.id); r.done = {...(r.done || {}), [q.ps]: choice === "move" ? "move:" + to : choice};
    if (choice === "keep" || choice === "cut") { const nx = periodsOf(q.l, addDays(q.pe, 1), addDays(q.pe, 1))[0]; if (nx) add(q.l.id, nx[0], q.rem); }
    else if (choice === "move" && to && A().bud[to]) { const tl = lineById(to), p = periodAt(tl, t) || periodsOf(tl, t, addDays(t, 800))[0]; if (p) add(to, p[0], q.rem); }
  }
  await Store.bulk(Object.values(w).map(r => ["put", r]));
}
const monthOf = ps => MOIS[Number(ps.slice(5, 7)) - 1];
let CLOSE_LATER = false;
function CloseCard() {
  const [later, setLater] = useState(CLOSE_LATER);
  const qs = closeAsks(); if (!qs.length || later) return null;
  const ms = [...new Set(qs.map(q => q.ps))].sort(), rest = r2(qs.filter(q => q.rem > 0).reduce((a, q) => a + q.rem, 0)), over = r2(qs.filter(q => q.rem < 0).reduce((a, q) => a - q.rem, 0));
  const title = ms.length === 1 ? capF(monthOf(ms[0])) + " est fini" : "Fin de mois : " + ms.length + " mois à clôturer";
  const sub = qs.length + (qs.length > 1 ? " budgets" : " budget") + " à décider" + (rest > 0 ? " · " + fmt(rest) + " de reste" : "") + (over > 0 ? (rest > 0 ? ", " : " · ") + fmt(over) + " de dépassement" : "");
  return html`<div class="closecard pc p-lilac" role="status"><div class="cc-t">${title}</div><div class="cc-s">${sub}</div>
    <div class="cc-b"><button class="chip on" onClick=${() => SHEET.open({type: "close"})}>Décider</button><button class="chip" onClick=${() => { CLOSE_LATER = true; setLater(true); }}>Plus tard</button></div></div>`;
}
function CloseSheet({close}) {
  const all = closeAll(), qs = all.filter(q => Math.abs(q.rem) > 0.004), t = today();
  const ms = [...new Set(all.map(q => q.ps))].sort();
  const key = q => q.l.id + "|" + q.ps;
  const [ch, setCh] = useState(() => Object.fromEntries(qs.map(q => [key(q), closeDefault(q)])));
  const others = useMemo(() => budgets(true).flatMap(b => linesOf(b.id)).filter(x => !x.income), []);
  const [to, setTo] = useState({});
  if (!qs.length) return html`<${Sheet} title="Fin du mois" close=${close}><div class="empty">Tout est décidé.</div></${Sheet}>`;
  const accOf = q => { const b = budgetOf(q.l), ba = bAccs(b); return ba[0] || ""; };
  const order = accList(true).map(a => a.id), grp = {};
  for (const q of all) (grp[accOf(q)] || (grp[accOf(q)] = [])).push(q);
  const gks = Object.keys(grp).sort((a, b) => (order.indexOf(a) + 1 || 999) - (order.indexOf(b) + 1 || 999));
  const several = ms.length > 1, title = several ? "Fin du mois" : "Fin de " + monthOf(ms[0]);
  const nxM = q => monthOf(addDays(q.pe, 1));
  const chip = (k, v, label) => html`<button type="button" class=${"chip" + (ch[k] === v ? " on" : "")} aria-pressed=${ch[k] === v ? "true" : "false"} onClick=${() => setCh({...ch, [k]: v})}>${label}</button>`;
  const row = q => {
    const k = key(q), l = q.l, nm = remName(l), when = several ? " en " + monthOf(q.ps) : "";
    if (Math.abs(q.rem) <= 0.004) return html`<div class="ccrow" key=${k}><div class="ccr-h">${lineGlyph(l, null, 28, 15)}<span class="grow ccr-n">${nm}</span><span class="muted ccr-z">tout dépensé${when}</span></div></div>`;
    const mv = others.filter(x => x.id !== l.id), tid = to[k] || mv[0]?.id || "";
    return html`<div class="ccrow" key=${k}><div class="ccr-h">${lineGlyph(l, null, 28, 15)}<span class="grow ccr-n">${nm}</span><b class=${"amt ccr-a" + (q.rem < 0 ? " neg" : "")}>${q.rem > 0 ? "il reste " + fmt(q.rem) : "dépassé de " + fmt(-q.rem)}${when}</b></div>
      <div class="chips ccr-c" role="group" aria-label=${"Que faire pour " + nm}>${q.rem > 0
        ? [chip(k, "back", "Sur le compte"), chip(k, "keep", "Garder pour " + nxM(q)), mv.length > 0 && chip(k, "move", "Autre budget…")]
        : [chip(k, "absorb", "Pris sur le compte"), chip(k, "cut", "Retiré de " + nxM(q))]}</div>
      ${ch[k] === "move" && html`<select class="ccr-sel" aria-label="Vers quel budget ?" value=${tid} onChange=${e => setTo({...to, [k]: e.target.value})}>${mv.map(x => { const r = lineAt(x, t); return html`<option value=${x.id}>${remName(x)}${r ? " · il reste " + fmt0(r.rest) : ""}</option>`; })}</select>`}</div>`;
  };
  const ok = async () => {
    await decideClose(qs.map(q => ({q, choice: ch[key(q)], to: to[key(q)] || others.filter(x => x.id !== q.l.id)[0]?.id})));
    close(); toast(qs.length > 1 ? qs.length + " choix enregistrés" : "Choix enregistré");
  };
  return html`<${Sheet} title=${title} close=${close} left=${html`<button class="link" onClick=${close}>Plus tard</button>`}>
    <div class="help" style="margin:0 4px">Pour chaque budget, ce que devient le reste. Rien ne change tant que tu ne valides pas ; d'ici là, le reste est mis de côté.</div>
    ${gks.map(a => html`<div class="card ccgrp" key=${a}><div class="ccg-h">${a ? accName(a) : "Sur tous les comptes"}</div>${grp[a].map(row)}</div>`)}
    <button class="btn pri" onClick=${ok}>Valider ${qs.length > 1 ? "les " + qs.length + " choix" : "le choix"}</button>
  </${Sheet}>`;
}
/* budgets pouvant recevoir une dépense de cette catégorie sur ce compte */
/* Budgets d'une ligne qui suivent la même catégorie sur les mêmes comptes (cas des 5 budgets « Vacances ») : une dépense
   de cette catégorie est déduite de chacun. Pécule propose de les regrouper : un budget, une sous-catégorie par ancien budget (v64) */
const bdgGroups = () => memo("bgrp", () => {
  const by = {}, ign = new Set(S().grpIgnore || []);
  for (const b of budgets(true)) { const ls = linesOf(b.id); if (ls.length !== 1) continue; const l = ls[0];
    if (l.income || !l.cat || l.cat === "__other__" || !cat(l.cat)) continue;
    const k = l.cat + "|" + (b.accounts || []).filter(id => A().acc[id]).sort().join(","); (by[k] = by[k] || []).push(b); }
  return Object.entries(by).filter(([k, v]) => v.length > 1 && !ign.has(k)).map(([key, list]) => ({key, cat: linesOf(list[0].id)[0].cat, list: list.slice().sort((x, y) => (x.order ?? 99) - (y.order ?? 99))}));
});
/* « Vacances d’hiver » + catégorie « Vacances » → « Hiver » ; « Léo - Anniversaire » + « Anniversaires » → « Léo » */
const grpSubName = (bn, cn) => { const c = norm(cn).trim(), c1 = c.replace(/s$/, ""), stop = new Set(["de", "d", "du", "des", "la", "le", "les", "l", "pour", "et"]);
  const w = String(bn || "").split(/[\s\-–—’'·:,]+/).filter(x => x && !stop.has(norm(x)) && norm(x).replace(/s$/, "") !== c1);
  return w.length ? capF(w.join(" ")) : String(bn || "").trim(); };
/* Sous-catégories qui servent de lignes de budget (les séjours de « Vacances ») : la fiche et le + demandent lequel */
const budKids = par => memo("bk" + par, () => { const ks = par ? kids(par) : []; if (ks.length < 2) return []; const used = new Set(Object.values(A().bud).map(l => l.cat)); return ks.some(k => used.has(k.id)) ? ks : []; });
const kidQ = par => /vacance|voyage|sejour/.test(norm(catName(par))) ? "Pour quel séjour ?" : "Lequel ?";
/* Opérations de la catégorie, sur les comptes du groupe, rattachées à aucun budget : à classer au regroupement */
function grpLoose(g) {
  const par = g.cat, acc = new Set(g.list.flatMap(b => bAccs(b))), t = today(), out = [];
  const from = g.list.map(b => { const l = linesOf(b.id)[0]; return (l && (periodAt(l, t) || [l.start])[0]) || t; }).sort()[0];
  const free = sp => sp.cat === par && sp.amount < 0 && !(sp.bdg && A().bdg[sp.bdg]);
  for (const d of Object.values(A().tx)) { if (d.date < from || d.st === "annulee" || !acc.has(d.account)) continue; (d.splits || []).forEach((sp, i) => { if (free(sp)) out.push({key: d.id + "#" + i, d, sp, date: d.date}); }); }
  for (const d of Object.values(A().sch)) { if (d.prAuto || !acc.has(d.account)) continue; (d.splits || []).forEach((sp, i) => { if (free(sp)) out.push({key: d.id + "#" + i, d, sp, date: d.next || d.date, sch: true}); }); }
  return out.sort((a, b) => (a.date || "").localeCompare(b.date || ""));
}
/* Séjour proposé pour une opération : celui dont l'enveloppe en cours à cette date se termine le plus tôt */
const grpGuess = (g, date) => { let best = "", be = null; for (const b of g.list) { const l = linesOf(b.id)[0], p = l && date && periodAt(l, date); if (p && (!be || p[1] < be)) { be = p[1]; best = b.id; } } return best; };
async function mergeBudgets(g, names, pick) {
  const par = g.cat, pc = cat(par), ids = new Set(g.list.map(b => b.id)), ex = kids(par), ops = [], sub = {}, used = new Set();
  g.list.forEach((b, i) => {
    let n = String(names[b.id] || "").trim() || grpSubName(b.name, pc.name);
    if (used.has(norm(n))) n = b.name.trim(); while (used.has(norm(n))) n += " " + (i + 1);
    used.add(norm(n));
    const old = ex.find(k => norm(k.name) === norm(n)), id = old ? old.id : uid("cat");
    if (!old) ops.push(["put", {k: "cat", id, name: n, icon: null, color: BUD_COLORS[i % BUD_COLORS.length], parent: par, type: pc.type || "both", order: i}]);
    sub[b.id] = id;
  });
  const b0 = g.list[0], nb = uid("bdg"), starts = g.list.map(b => b.start).filter(Boolean).sort();
  ops.push(["put", {k: "bdg", id: nb, name: capF(pc.name), emoji: b0.emoji || "🎯", color: b0.color || null, accounts: (b0.accounts || []).filter(id => A().acc[id]), noCards: !!b0.noCards, hidden: false,
    remaining: g.list.every(b => b.remaining !== false), remAcc: b0.remAcc || null, payWith: b0.payWith || null, prorata: g.list.some(b => b.prorata), order: b0.order ?? Object.keys(A().bdg).length, start: starts[0] || null, end: null}]);
  for (const b of g.list) { for (const l of linesOf(b.id)) ops.push(["put", {...A().bud[l.id], budget: nb, cat: sub[b.id]}]); ops.push(["del", A().bdg[b.id]]); }
  /* Les parts rattachées à un des anciens budgets passent dans leur séjour ; celles à classer, dans le séjour choisi */
  for (const k of ["tx", "sch"]) for (const d of Object.values(A()[k])) {
    let ch = false;
    const fix = (arr, tag) => (arr || []).map((sp, i) => { let o = sp;
      if (sp && sp.bdg && ids.has(sp.bdg)) { o = {...sp}; if (sp.cat === par) o.cat = sub[sp.bdg]; delete o.bdg; }
      else if (sp && sp.cat === par && pick[d.id + "#" + tag + i]) o = {...sp, cat: sub[pick[d.id + "#" + tag + i]] || sp.cat};
      if (o !== sp) ch = true; return o; });
    const nd = {...d, splits: fix(d.splits, "")};
    if (d.ov) { nd.ov = {}; for (const [dt, v] of Object.entries(d.ov)) nd.ov[dt] = v && v.splits ? {...v, splits: fix(v.splits, dt + ":")} : v; }
    if (ch) ops.push(["put", nd]);
  }
  await Store.bulk(ops);
  return nb;
}
const budgetsFor = (acc, cat) => !cat || !acc ? [] : budgets(true).filter(b => !b.hidden && (!bAccs(b).length || bAccs(b).includes(acc)) && linesOf(b.id).some(l => lineMatcher(l)(cat)));
function bSplits(b) {
  return memo("bsp" + b.id + bAccs(b).join(","), () => {
    const af = bAccs(b).length ? new Set(bAccs(b)) : null, out = [];
    for (const t of Object.values(A().tx)) {
      const acc = A().acc[t.account];
      if (t.st === "annulee" || !acc || acc.type === "pret") continue;
      if (af && !af.has(t.account)) continue;
      if (t.id.startsWith("tx_half_")) continue;
      for (const s of t.splits || []) { if (noStat(s) || isFeed(s) || s.nobud || (s.hf && !t.h50) || bdgElsewhere(s, b.id)) continue; out.push({d: s.bm ? addMonths(t.date, s.bm) : t.date, cat: s.cat || null, a: s.amount, rf: !!s.refund, t}); }
    }
    const hf = halfFrom();
    if (af && hf && af.has(hf)) for (const t of Object.values(A().tx)) { if (!t.half || t.st === "annulee" || !isJointAcc(t.account) || af.has(t.account) || !halfDoneOld().has(t.id)) continue;
      (t.splits || []).forEach((s, i) => { const c = t.halfCat?.me?.[i]; if (s.to || (s.amount || 0) >= 0 || !c) return; out.push({d: t.date, cat: c, a: r2(s.amount / 2), rf: false, t}); }); }
    /* ajouts manuels 50/50 avec catégorie : ta part compte dans tes budgets */
    if (af && hf && af.has(hf) && halfJoint()) for (const x of S().halfAdj || []) { if (!x.cat || !(Number(x.amount) > 0)) continue; out.push({d: halfDate(x.k) > eom(x.k) ? eom(x.k) : halfDate(x.k), cat: x.cat, a: -r2(Number(x.amount)), rf: false, t: {id: "adj_" + x.k + x.cat, adj: true, name: x.memo || "Ajout manuel (50/50)", date: halfDate(x.k)}}); }
    return out;
  });
}
/* Une part rattachée à un autre budget n'en est exclue que si cet autre budget couvre bien sa catégorie
   (sinon le rattachement est périmé : catégorie changée après coup, opération dupliquée…) */
function bdgElsewhere(sp, bid) {
  if (!sp.bdg || sp.bdg === bid || !A().bdg[sp.bdg]) return false;
  return memo("bdgc" + sp.bdg + "|" + (sp.cat || ""), () => Object.values(A().bud).some(l => l.budget === sp.bdg && lineMatcher(l)(sp.cat || null)));
}
function lineMatcher(l) {
  return memo("lm" + l.id + l.cat, () => {
    if (l.cat === "__other__") { const cov = new Set(linesOf(l.budget).filter(x => x.cat !== "__other__" && !!x.income === !!l.income).flatMap(x => [...catSet(x.cat)])); return c => !cov.has(c); }
    const set = catSet(l.cat); return c => set.has(c);
  });
}
const counts = (l, x) => l.income ? (x.a > 0 || x.rf) : (x.a < 0 || x.rf);
function lineActual(l, ps, pe) {
  return memo("la" + l.id + ps + pe, () => { const m = lineMatcher(l); let s = 0; for (const x of bSplits(budgetOf(l))) { if (x.d < ps || x.d > pe || !m(x.cat) || !counts(l, x)) continue; s += l.income ? x.a : -x.a; } return r2(s); });
}
function linePrevu(l, ps, pe) {
  return memo("lv" + l.id + ps + pe, () => { const m = lineMatcher(l); let s = 0; for (const x of bSplits(budgetOf(l))) { if (x.t.st !== "prevue" || x.d < ps || x.d > pe || !m(x.cat) || !counts(l, x)) continue; s += l.income ? x.a : -x.a; } return r2(s); });
}
function lineTxs(l, ps, pe) { const m = lineMatcher(l), seen = new Set(), out = []; for (const x of bSplits(budgetOf(l))) { if (x.t.adj || x.d < ps || x.d > pe || !m(x.cat) || !counts(l, x) || seen.has(x.t.id)) continue; seen.add(x.t.id); out.push(x.t); } return out.sort((a, b) => b.date.localeCompare(a.date)); }
/* Virements à deux catégories (v70) : ce qui sort d'une enveloppe (côté départ) et ce qui entre dans une autre (côté arrivée).
   Opérations (prévues comprises) et échéances pas encore passées ; ni les prêts ni les opérations annulées. */
const mvAccOk = id => !!A().acc[id] && A().acc[id].type !== "pret";
function mvPush(out, t, sp, d) { if (!sp || sp.nobud || !mvAccOk(t.account)) return;
  if (isFeed(sp)) { out.push({d, acc: t.account, cat: sp.cat, v: r2(sp.amount), t, kind: "feed", ocats: []}); return; }
  if (!isMove(sp) || !mvAccOk(sp.to)) return;
  const arr = arrOf(sp), sg = sp.amount > 0 ? -1 : 1;
  if (sp.cat) out.push({d, acc: t.account, cat: sp.cat, v: r2(sp.amount), t, kind: "out", other: sp.to, ocats: arr.map(x => x.cat)});
  for (const x of arr) out.push({d, acc: sp.to, cat: x.cat, v: r2(sg * Math.abs(x.amount)), t, kind: "in", other: t.account, ocats: sp.cat ? [sp.cat] : []}); }
const txMoves = () => memo("xmt", () => { const out = []; for (const t of Object.values(A().tx)) { if (t.st === "annulee") continue; for (const sp of t.splits || []) mvPush(out, t, sp, t.date); } return out; });
function schMoves(until) {
  return memo("xms" + until, () => { const D = A(), out = [];
    for (const s of Object.values(D.sch)) {
      const mv = x => isMove(x) || isFeed(x);
      if (s.paused || !s.next || !((s.splits || []).some(mv) || Object.values(s.ov || {}).some(o => (o?.splits || []).some(mv)))) continue;
      let d = s.next, left = s.left, g = 0;
      while (d <= until && g++ < 500) {
        if (s.end && d > s.end) break; if (left != null && left <= 0) break;
        if (isOff(s, d)) { d = step(d, s.freq, s.anchor); continue; }
        const id = "tx_s_" + s.id + "_" + d;
        if (!D.tx[id] && !(s.skips || []).includes(d)) { const o = fromSched(s, d, id); for (const sp of o.splits || []) mvPush(out, o, sp, o.date); }
        if (left != null) left--; d = step(d, s.freq, s.anchor);
      } }
    return out; });
}
function lineMoves(l, ps, pe) {
  if (l.income) return [];
  return memo("xml" + l.id + ps + pe, () => { const af = bAccs(budgetOf(l)), m = lineMatcher(l); return [...txMoves(), ...schMoves(pe)].filter(x => x.d >= ps && x.d <= pe && (!af.length || af.includes(x.acc)) && m(x.cat)).sort((p, q) => q.d.localeCompare(p.d)); });
}
const lineMoved = (l, ps, pe) => r2(lineMoves(l, ps, pe).reduce((s, x) => s + x.v, 0));
const envMoved = e => r2((e.main || []).reduce((s, x) => s + lineMoved(x.l, x.ps, x.pe), 0));
function lineBudget(l, ps, depth = 0) {
  let a = baseAmt(l, ps) + ((l.mv && l.mv[ps]) || 0) + (l.sup && l.sup.length && supOk(l) ? supAt(l, ym(ps)) : 0);
  { const p0 = periodsOf(l, ps, ps)[0]; if (p0 && p0[0] === ps) a += lineMoved(l, ps, p0[1]); }
  if (l.carry && depth < 60) { const pp = prevPeriod(l, ps); if (pp && !(monthCal(l) && pp[0] >= CLOSE_FROM)) { const c = lineBudget(l, pp[0], depth + 1) - lineActual(l, pp[0], pp[1]);
    // Une période pas encore finie : son reste est compté comme dépense prévue, on ne le reporte pas une 2e fois (seul un dépassement se reporte).
    a += pp[1] < today() ? c : Math.min(0, c); } }
  return r2(a);
}
function linePlanned(l, ps, pe, occ) {
  const af = bAccs(budgetOf(l)), m = lineMatcher(l); let s = 0;
  for (const o of occ) { if (o.kind === "bud" || o.kind === "half" || o.kind === "prorata" || o.date < ps || o.date > pe) continue; if (af.length && !af.includes(o.account)) continue;
    for (const sp of o.splits || []) { if (noStat(sp) || isFeed(sp) || sp.nobud || (sp.hf && !o.h50) || bdgElsewhere(sp, l.budget) || !m(sp.cat)) continue; if (l.income ? sp.amount > 0 : sp.amount < 0) s += l.income ? sp.amount : -sp.amount; } }
  return r2(s);
}
/* Déjà prévu dans l'échéancier sur la période (opérations rattachées au budget, pas encore passées) */
const linePlan = (l, ps, pe) => l.income ? 0 : memo("lp" + l.id + ps + pe, () => linePlanned(l, ps, pe, occurrences(pe)));
/* Les opérations prévues (échéancier) rattachées au budget le consomment comme les opérations réelles */
function lineAt(l, d) { const p = periodAt(l, d); if (!p) return null; const bud = lineBudget(l, p[0]), pv = linePrevu(l, p[0], p[1]), spent = r2(lineActual(l, p[0], p[1]) - pv), plan = r2(linePlan(l, p[0], p[1]) + pv), act = r2(spent + plan); return {l, ps: p[0], pe: p[1], bud, act, spent, plan, rest: r2(bud - act), pct: bud > 0 ? act / bud : (act > 0 ? 1.5 : 0)}; }
function avgLine(l, ref, n = 3) { let s = 0, c = 0; let p = periodAt(l, ref) || periodsOf(l, ref, ref)[0]; let pp = p ? prevPeriod(l, p[0]) : null; while (pp && c < n) { s += lineActual(l, pp[0], pp[1]); c++; pp = prevPeriod(l, pp[0]); }
  if (!c) { const set = l.cat === "__other__" ? null : catSet(l.cat); for (let i = 1; i <= n; i++) { const k = ymAdd(ym(ref), -i); for (const x of bSplits(budgetOf(l))) if (x.d.startsWith(k) && (set ? set.has(x.cat) : true) && counts(l, x)) s += l.income ? x.a : -x.a; } c = n; }
  return r2(s / c); }
async function migrateBudgets() {
  const old = Object.values(A().bud).filter(l => !l.budget); if (!old.length) return;
  const groups = {}; for (const l of old) { const key = (l.accounts || []).filter(id => A().acc[id]).sort().join(","); (groups[key] || (groups[key] = [])).push(l); }
  const ops = []; let i = Object.keys(A().bdg).length;
  for (const [key, ls] of Object.entries(groups)) {
    const accs = key ? key.split(",") : [];
    const id = "bdg_" + Date.now().toString(36) + i;
    ops.push(["put", {k: "bdg", id, name: accs.length ? "Budget " + accs.map(accName).join(", ") : "Budget mensuel", emoji: "🎯", accounts: accs, order: i++}]);
    for (const l of ls) { const n = normLine(l); ops.push(["put", {k: "bud", id: l.id, budget: id, cat: l.cat, amount: l.amount || 0, income: !!l.income, carry: !!l.carry, start: n.start, end: null, dur: DUR_DEF, label: l.label || null}]); }
  }
  await Store.bulk(ops);
}

/* Cash : ce qu'il reste à la fin du mois */
function cashInfo() {
  return memo("cash", () => {
    const t = today(), k = ym(t), E = eom(k);
    const accs = accList(true).filter(inCash), ids = new Set(accs.map(a => a.id));
    let now = 0; for (const a of accs) now += balance(a.id, {upTo: t});
    const items = [];
    for (const a of accs) for (const [tx, v] of idx()[a.id] || []) if (tx.st !== "annulee" && tx.date > t && tx.date <= E) items.push([tx, v, a.id]);
    const occ = occurrences(E);
    for (const o of occ) for (const [a, v] of sides(o)) if (ids.has(a)) items.push([o, v, a]);
    let inc = 0, out = 0; for (const [, v] of items) v > 0 ? inc += v : out += v;
    let bud = 0;
    for (const b of budgets(true)) {
      if (b.remaining !== false && budRemAcc(b) && ids.has(budRemAcc(b))) continue;
      const ba = bAccs(b);
      if (ba.length && !ba.some(id => ids.has(id) || (A().acc[id]?.type === "carte" && ids.has(A().acc[id].linked)))) continue;
      for (const l of linesOf(b.id)) { if (l.income) continue;
        for (const [ps, pe] of periodsOf(l, t, E)) {
          const rem = Math.max(0, lineBudget(l, ps) - lineActual(l, ps, pe) - linePlanned(l, ps, pe, occ));
          const from = ps > t ? ps : t, to = pe < E ? pe : E;
          bud += rem * (daysBetween(from, to) + 1) / (daysBetween(from, pe) + 1);
        } }
    }
    let cards = 0;
    for (const c of accList(true)) if (c.type === "carte" && ids.has(c.linked)) { let b = balance(c.id, {upTo: E}); for (const o of occ) b += amtFor(o, c.id); if (b < 0) cards -= b; }
    const useCards = S().cashCards !== false;
    const cash = r2(now + inc + out - bud - (useCards ? cards : 0));
    const byDay = {}; for (const [o, v] of items) { const d = o.date <= t ? t : o.date; byDay[d] = (byDay[d] || 0) + v; }
    const pts = []; let run = now; const n = daysBetween(t, E);
    for (let i = 0; i <= n; i++) { const d = addDays(t, i); run += byDay[d] || 0; pts.push([d, r2(run)]); }
    return {now:r2(now), inc:r2(inc), out:r2(out), bud:r2(bud), cards:r2(cards), useCards, cash, month:k, pts};
  });
}

/* Personnes : qui doit quoi à qui */
function personLines(pid) {
  const out = [];
  for (const t of Object.values(A().tx)) {
    if (t.st === "annulee") continue;
    for (const sh of t.shares || []) if (sh.per === pid) out.push({date:t.date, label:t.name, amount:r2(-t.amount * (sh.pct || 0) / 100), tx:t, kind:"part"});
    if (t.repay === pid) out.push({date:t.date, label:t.name, amount:r2(-t.amount), tx:t, kind:"rembt"});
  }
  for (const m of Object.values(A().pmv)) if (m.per === pid) out.push({date:m.date, label:m.label, amount:m.amount, pmv:m, kind:"avance"});
  return out.sort((a, b) => b.date.localeCompare(a.date));
}
const personBal = pid => r2(personLines(pid).reduce((s, l) => s + l.amount, 0));

/* Règles */
const rulesList = () => Object.values(A().rule).sort((a, b) => (a.order ?? 99) - (b.order ?? 99));
function ruleMatch(r, t, ctx) {
  const tests = (r.conds || []).map(c => {
    if (c.f === "new") return !!ctx?.isNew;
    if (c.f === "account") return t.account === c.v;
    if (c.f === "sign") return c.v === "in" ? t.amount > 0 : t.amount < 0;
    if (c.f === "nocat") return (t.splits || []).every(s => !s.cat && !s.to);
    if (c.f === "amount") { const val = Math.abs(t.amount), v = calc(c.v); if (isNaN(v)) return false; return c.op === "gt" ? val > v : c.op === "lt" ? val < v : Math.abs(val - v) < 0.005; }
    const raw = c.f === "comment" ? t.comment : c.f === "payee" ? t.payee : t.name;
    const val = norm(raw), v = norm(c.v);
    if (!v && c.op !== "empty") return false;
    switch (c.op) { case "starts": return val.startsWith(v); case "equals": return val === v; case "not": return !val.includes(v); case "empty": return !val; case "regex": try { return new RegExp(c.v, "i").test(raw || ""); } catch { return false; } default: return val.includes(v); }
  });
  if (!tests.length) return false;
  return r.match === "any" ? tests.some(Boolean) : tests.every(Boolean);
}
function ruleApply(r, x) {
  const a = r.set || {};
  if (a.cat && x.splits?.length === 1 && !x.splits[0].to) x.splits[0].cat = a.cat;
  if (a.rename) x.name = a.rename;
  if (a.re) { try { const field = a.reField || "name"; x[field] = String(x[field] || "").replace(new RegExp(a.re, "i"), a.reTo || "").trim(); } catch {} }
  if (a.payee) x.payee = a.payee;
  if (a.payeeFromName) x.payee = x.name;
  if (a.pay) x.pay = a.pay;
  if (a.project) x.project = a.project;
  if (a.comment) x.comment = a.comment;
  if (a.clearComment) x.comment = null;
  if (a.st) x.st = a.st;
  if (a.hl) x.hl = a.hl;
  if (a.dateRe) { try { const m = new RegExp(a.dateRe, "i").exec(x.name || ""); if (m) { const d = Number(m[1]), mo = Number(m[2]); let y = m[3] ? Number(m[3]) : Number(x.date.slice(0, 4)); if (y < 100) y += 2000; if (!m[3] && mo > Number(x.date.slice(5, 7)) + 1) y--; if (d >= 1 && d <= 31 && mo >= 1 && mo <= 12) { const v = `${y}-${pad(mo)}-${pad(d)}`; if ((a.dateField || "vdate") === "date") x.date = v; else x.vdate = v; } } } catch {} }
  return x;
}
function applyRules(t, ctx) {
  let x = clone(t), hit = false;
  for (const r of rulesList()) { if (r.off || !ruleMatch(r, x, ctx)) continue; hit = true; x = ruleApply(r, x); if (r.stop) break; }
  return hit ? x : t;
}

/* Import */
function parseNum(v) { let s = String(v ?? "").replace(/[\s €]/g, "").replace(/−/g, "-"); if (!s) return NaN; const c = s.lastIndexOf(","), d = s.lastIndexOf("."); if (c > -1 && d > -1) { s = c > d ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, ""); } else if (c > -1) s = s.replace(",", "."); const n = parseFloat(s); return isNaN(n) ? NaN : r2(n); }
function parseDateFmt(v, f) {
  if (!f || f === "auto") return parseDateAny(v);
  const p = String(v || "").trim().split(/[-/.' ]+/); if (p.length < 3) return null;
  let [y, m, d] = f === "dmy" ? [p[2], p[1], p[0]] : f === "mdy" ? [p[2], p[0], p[1]] : [p[0], p[1], p[2]];
  y = String(y).slice(0, 4); if (y.length === 2) y = "20" + y; d = String(d).slice(0, 2);
  if (!(Number(m) >= 1 && Number(m) <= 12 && Number(d) >= 1 && Number(d) <= 31)) return null;
  return `${y}-${pad(Number(m))}-${pad(Number(d))}`;
}
function parseDateAny(v) {
  v = String(v || "").trim().replace(/'/g, "/");
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(v); if (m) return `${m[1]}-${pad(m[2])}-${pad(m[3])}`;
  m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/.exec(v); if (m) { let y = m[3]; if (y.length === 2) y = "20" + y; return `${y}-${pad(m[2])}-${pad(m[1])}`; }
  m = /^(\d{4})(\d{2})(\d{2})/.exec(v); if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  return null;
}
const decodeEnt = s => s.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&apos;|&#39;/g, "'").replace(/&quot;/g, '"');
function parseOFX(txt) {
  const out = [], blocks = txt.split(/<STMTTRN>/i).slice(1);
  for (const raw of blocks) {
    const b = raw.split(/<\/STMTTRN>/i)[0];
    const g = tag => { const r = new RegExp("<" + tag + ">([^<\\r\\n]*)", "i").exec(b); return r ? r[1].trim() : ""; };
    const date = parseDateAny(g("DTPOSTED")), amount = parseNum(g("TRNAMT"));
    if (!date || isNaN(amount)) continue;
    const name = decodeEnt(g("NAME") || g("MEMO")), memo = decodeEnt(g("MEMO"));
    out.push({date, amount, name, memo: memo && memo !== name ? memo : "", fitid: g("FITID")});
  }
  return out;
}
function parseQIF(txt) {
  const out = []; let cur = {};
  for (const line of txt.split(/\r?\n/)) {
    const c = line[0], v = line.slice(1).trim();
    if (c === "^") { if (cur.date && !isNaN(cur.amount)) out.push({name:"", memo:"", ...cur}); cur = {}; }
    else if (c === "D") cur.date = parseDateAny(v);
    else if (c === "T" || c === "U") cur.amount = parseNum(v);
    else if (c === "P") cur.name = v;
    else if (c === "M") cur.memo = v;
    else if (c === "N") cur.num = v;
  }
  return out;
}
function parseCSV(txt) {
  const first = txt.split(/\r?\n/)[0] || "";
  const sep = [";", "\t", ","].map(s => [s, first.split(s).length]).sort((a, b) => b[1] - a[1])[0][0];
  const rows = []; let row = [], f = "", q = false;
  for (let i = 0; i < txt.length; i++) {
    const ch = txt[i];
    if (q) { if (ch === '"') { if (txt[i+1] === '"') { f += '"'; i++; } else q = false; } else f += ch; }
    else if (ch === '"') q = true;
    else if (ch === sep) { row.push(f); f = ""; }
    else if (ch === "\n" || ch === "\r") { if (ch === "\r" && txt[i+1] === "\n") i++; row.push(f); f = ""; if (row.some(x => x.trim())) rows.push(row.map(x => x.trim())); row = []; }
    else f += ch;
  }
  row.push(f); if (row.some(x => x.trim())) rows.push(row.map(x => x.trim()));
  return rows;
}
function guessPay(name) { const n = norm(name); if (/^(cb|carte|paiement par carte)/.test(n)) return "cb"; if (/prlv|prelev/.test(n)) return "prelevement"; if (/vir|virement/.test(n)) return "virement"; if (/cheque|chq/.test(n)) return "cheque"; if (/retrait|dab/.test(n)) return "especes"; return "autre"; }

