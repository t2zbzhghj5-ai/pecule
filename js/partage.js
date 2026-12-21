"use strict";
/* Pécule — Compte joint : remboursement 50/50 et prorata des salaires.
   Scripts classiques chargés dans l'ordre (defer) : ils partagent leurs déclarations. Voir index.html. */
/* ============ Remboursement 50/50 du compte joint ============ */
/* Compte joint = un compte courant marqué « Compte joint » (à la création, dans sa fiche ou à l'import iCompta). Jamais deviné d'après son nom. */
const isJoint = id => { const a = id && A().acc[id]; return !!a && !!a.joint && a.type === "courant" && !a.hidden; };
const halfJoint = () => { const h = S().halfJoint; if (isJoint(h)) return h; return accList().find(a => isJoint(a.id))?.id || null; };
/* Une fois, à la mise à jour : marque comme joint le compte où des dépenses 50/50 ont déjà été cochées (ou choisi dans les réglages) */
/* v74 : une seule fois, les dépenses 50/50 existantes reçoivent comme choix la catégorie que leurs moitiés avaient jusqu'ici */
function halfCatMigrate() {
  const D = A(), st = S(); if (st.halfCatMig || !Object.keys(D.acc).length) return; const ops = [];
  for (const t of Object.values(D.tx)) { if (!t.half || t.halfCat) continue; const me = {}, her = {};
    (t.splits || []).forEach((x, i) => { if (!x.to && (x.amount || 0) < 0 && x.cat) { me[i] = x.cat; her[i] = x.cat; } });
    if (Object.keys(me).length) ops.push(["put", {...t, halfCat: {me, her}}]); }
  ops.push(["put", {...st, k: "set", id: "set_main", halfCatMig: true}]); Store.bulk(ops);
}
function jointMigrate() {
  const D = A(), st = S(); if (st.jointMig || !Object.keys(D.acc).length) return;
  if (!Object.values(D.acc).some(a => a.joint)) {
    const ids = new Set(), add = id => { const a = D.acc[id]; if (!a) return; if (a.type === "carte" && a.linked) return add(a.linked); if (a.type === "courant") ids.add(a.id); };
    add(st.halfJoint); add(J()?.acc);
    for (const t of Object.values(D.tx)) if (t.half && t.st !== "annulee") add(t.account);
    Store.bulk([...[...ids].map(id => ["put", {...D.acc[id], joint: true}]), ["put", {...S(), k: "set", id: "set_main", jointMig: true}]]);
  } else Store.put({...st, k: "set", id: "set_main", jointMig: true});
}
/* 50/50 utilisé mais réglages encore devinés : Pécule pose la question une fois (accueil + Vérifications) */
const halfUsed = () => Object.values(A().tx).some(t => t.half && t.st !== "annulee") || (S().halfAdj || []).length > 0;
const halfNeedsOk = () => !S().halfOk && !!halfJoint() && halfUsed();
const halfConfirm = () => { Store.put({...S(), k: "set", id: "set_main", halfOk: true, halfJoint: halfJoint(), halfFrom: halfFrom(), halfName: halfName() === "Partenaire" ? S().halfName || null : halfName()}); toast("Remboursement 50/50 confirmé"); };
/* Compte d'où part ta moitié : le réglage, sinon le compte courant qui fait déjà le virement vers le joint
   (jamais un livret ou une épargne, même s'il lui arrive de virer vers le joint en fin de mois) */
const halfFrom = () => { const D = A(), f = S().halfFrom; if (f && D.acc[f]) return f; const j = halfJoint(); if (!j) return null;
  return memo("halfFrom", () => { const ok = id => id !== j && D.acc[id]?.type === "courant", n = {};
    for (const t of Object.values(D.tx)) { if (t.st === "annulee" || !ok(t.account)) continue; const sp = t.splits || [];
      if (!sp.length || !sp.every(x => x.to === j)) continue;
      const w = sp.some(x => x.hf) ? 100 : halfMonthOf(t.date) ? 10 : D.acc[t.account].type === "courant" ? 1 : 0;
      if (w) n[t.account] = (n[t.account] || 0) + w; }
    const best = Object.entries(n).sort((a, b) => b[1] - a[1])[0];
    return best ? best[0] : accList().find(a => a.type === "courant" && a.id !== j)?.id || null; }); };
const isJointAcc = id => { const j = halfJoint(), a = A().acc[id]; return !!j && !!a && (id === j || (a.type === "carte" && a.linked === j)); };
const normN = x => String(x || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim();
const halfGuess = () => memo("halfGuess", () => { const j = halfJoint(); if (!j) return null;
  const c = Object.values(A().tx).filter(t => t.account === j && t.st !== "annulee" && !t.kind && !!halfMonthOf(t.date) && (t.amount || 0) > 0 && !(t.splits || []).some(x => x.to)).sort((a, b) => b.date.localeCompare(a.date));
  return c.length ? c[0].name.replace(/\s*\((50\/50|prorata)\)\s*$/i, "").trim() : null; });
const halfName = () => S().halfName || (J()?.partner && A().per?.[J().partner]?.name) || A().acc[halfJoint()]?.partner || halfGuess() || "Partenaire";
/* v74 : la ligne de la partenaire créée par Pécule s'appelle « <prénom> (50/50) » ; une opération « <prénom> » déjà là reste la base */
const halfLine = () => halfName() + " (50/50)";
/* v73 : date du remboursement 50/50 réglable (Réglages › Remboursement 50/50). S().halfDays = [{since: "AAAA-MM", next, day}] :
   à partir du mois since, le 50/50 du mois k est remboursé le jour day du mois suivant (next) ; sinon l'avant-dernier jour du mois k (règle d'origine).
   Chaque règle ne vaut que pour les mois à partir de son since : les mois déjà remboursés gardent leur date. */
const halfRule = k => { let r = null; for (const x of (S().halfDays || []).slice().sort((a, b) => a.since.localeCompare(b.since))) if (x.since <= k) r = x; return r; };
const halfDateR = (k, r) => { if (r && r.next) { const n = ymAdd(k, 1), [y, m] = n.split("-").map(Number); return `${n}-${pad(Math.min(Math.max(1, Number(r.day) || 1), dim(y, m)))}`; }
  const [y, m] = k.split("-").map(Number); return `${k}-${pad(dim(y, m) - 1)}`; };
const halfDate = k => halfDateR(k, halfRule(k));
/* Le mois dont le 50/50 est remboursé ce jour-là (ou null) */
const halfMonthOf = d => { const k = ym(d); return halfDate(k) === d ? k : halfDate(ymAdd(k, -1)) === d ? ymAdd(k, -1) : null; };
const dayWord = n => Number(n) === 1 ? "1er" : String(n);
const dayShort1 = d => dayShort(d).replace(/^1(?=\s)/, "1er");
const halfWhen = (r = halfRule(ym(today()))) => r && r.next ? "le " + dayWord(r.day) + " du mois suivant" : "l'avant-dernier jour du mois";
/* Parts 50/50 d'un mois : ta moitié (virement vers le joint) et sa moitié (sa rentrée sur le joint). hf = opération d'origine */
/* Moitié de la partenaire : rembourse la dépense quand sa catégorie est une catégorie de dépense (ou mixte) ; sans catégorie ou catégorie de revenus : simple revenu */
const halfRefund = c => !!c && cat(c)?.type !== "rev";
/* v75 : moitiés d'UNE dépense 50/50 (ta moitié = part de virement vers le joint, la sienne = rentrée sur le joint). hf = dépense d'origine, hi = sa part.
   v74 : aucune catégorie d'office (« le tout automatique ne me convient pas ») : t.halfCat = {me: {i: cat}, her: {i: cat}} choisi par l'utilisateur. */
/* v136 : une RENTRÉE du joint cochée 50/50 se partage aussi : chaque moitié vient en moins (ton virement baisse, la ligne de la partenaire aussi).
   Une dépense ne partage que ses parts négatives, une rentrée que ses parts positives (comme avant pour les dépenses). */
function halfPartsOf(t) {
  const j = halfJoint(), mine = [], hers = []; if (!j) return {mine, hers};
  const inc = (t.amount || 0) > 0;
  (t.splits || []).forEach((sp, i) => {
    if (sp.to) return; const v = sp.amount || 0; if (inc ? v <= 0 : v >= 0) return;
    const me = r2(v / 2), her = r2(v - me), memo = `${t.name} · ${dayShort(t.date)}`, hc = t.halfCat || {}, cm = hc.me?.[i] || null, ch = hc.her?.[i] || null;
    mine.push({to: j, cat: cm, amount: me, memo, hf: t.id, hi: i}); hers.push({cat: ch, amount: -her, memo, ...(!inc && halfRefund(ch) ? {refund: true} : {}), hf: t.id, hi: i});
  });
  return {mine, hers};
}
const halfAdjParts = x => { const j = halfJoint(), v = r2(Number(x.amount)), memo = x.memo || "Ajout manuel";
  return {mine: [{to: j, cat: x.cat || null, amount: -v, memo, hf: "adj"}], hers: [{cat: x.cat || null, amount: v, memo, refund: true, hf: "adj"}]}; };
/* Toutes les moitiés des dépenses 50/50 d'un mois (alerte à la partenaire) */
function halfParts(k) { return memo("hp" + k, () => {
  const D = A(), j = halfJoint(), mine = [], hers = []; if (!j) return {mine, hers};
  const txs = Object.values(D.tx).filter(t => t.half && t.st !== "annulee" && isJointAcc(t.account) && ym(t.date) === k).sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  for (const t of txs) { const p = halfPartsOf(t); mine.push(...p.mine); hers.push(...p.hers); }
  for (const x of (S().halfAdj || []).filter(x => x.k === k && Number(x.amount) > 0)) { const p = halfAdjParts(x); mine.push(...p.mine); hers.push(...p.hers); }
  return {mine, hers}; }); }
const halfOpen = t => !!t && !["pointee", "verrouillee"].includes(t.st) && !["pointee", "verrouillee"].includes(t.st2);
/* v75 (28 nov. 2026) : chaque dépense du joint cochée 50/50 crée SES deux lignes, au jour du remboursement :
   « Virement au Joint (50/50) » depuis le compte qui rembourse (ta moitié, id tx_h50_<dépense>) et « <prénom> (50/50) » sur le joint (sa moitié, tx_h50m_<dépense>).
   Créées « prévues », elles suivent la dépense (montant, date, catégories choisies) tant qu'elles ne sont pas validées par la banque ; décocher le 50/50 ou
   supprimer la dépense les retire (si elles ne sont pas validées). Les opérations habituelles (virement vers le joint, « <prénom> ») ne sont plus touchées. */
const H50_OLD = /^tx_half(m?)_\d{4}-\d{2}(_\d+)?$/;
/* Dépenses déjà remboursées par l'ancien fonctionnement (moitiés ajoutées à une opération du jour, désormais validée) : pas de nouvelles lignes */
const halfDoneOld = () => memo("hdo", () => { const out = new Set();
  for (const t of Object.values(A().tx)) { if (t.h50 || halfOpen(t) || t.st === "annulee") continue; for (const x of t.splits || []) if (x.hf && x.hf !== "adj") out.add(x.hf); }
  return out; });
/* v76 (« On ne peut pas les ventiler sur une même opération ? C'est illisible ») : UNE paire par mois, à part, ventilée — une part par
   part de dépense 50/50 (catégorie choisie par l'utilisateur). Ids tx_h50_<AAAA-MM> (ton virement, h50s "me") et tx_h50m_<AAAA-MM> (la partenaire, "her") ;
   champ h50 = h50k = mois des dépenses. Tant que la paire n'est pas validée, elle suit les dépenses ; une fois validée, ce qui change ensuite part dans
   une paire « complément » (ids …_c1, _c2 : différences avec ce qui est déjà validé), jamais en modifiant ce qui est validé. */
const H50_SIDES = [["me", "tx_h50_"], ["her", "tx_h50m_"]];
const h50Key = x => x.hf + ":" + (x.hi ?? "");
function halfWanted() {
  const D = A(), j = halfJoint(), from = halfFrom(), out = {}; if (!j || !from) return out;
  const done = halfDoneOld(), byK = {};
  for (const t of Object.values(D.tx)) { if (!t.half || t.st === "annulee" || !isJointAcc(t.account) || done.has(t.id)) continue; (byK[ym(t.date)] ||= []).push(t); }
  for (const x of S().halfAdj || []) if (x.k && Number(x.amount) > 0) byK[x.k] ||= [];
  for (const [k, txs] of Object.entries(byK)) {
    const me = [], her = [];
    for (const t of txs.sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id))) { const p = halfPartsOf(t); me.push(...p.mine); her.push(...p.hers); }
    (S().halfAdj || []).forEach((x, i) => { if (x.k !== k || !(Number(x.amount) > 0)) return; const p = halfAdjParts(x); p.mine[0].hf = p.hers[0].hf = "adj" + i; me.push(...p.mine); her.push(...p.hers); });
    out[k] = {me, her};
  }
  return out;
}
/* v136 : ce que les paires 50/50 doivent être, mois par mois (sans rien écrire).
   Report : quand, pour un mois, ce qu'il reste à virer à la partenaire est NÉGATIF (une rentrée 50/50 dépasse les dépenses), rien n'est créé
   pour ce mois ; ses parts (différences avec ce qui est déjà validé) passent dans le mois suivant qui a des opérations 50/50, avec la mention
   « report de novembre » (champ rk = mois d'origine). Sans mois suivant, le report attend (plan.held) : aucune ligne, l'argent reste sur le joint. */
function halfPlan() { return memo("hplan", () => {
  const D = A(), j = halfJoint(), out = {write: [], out: {}, inn: {}, held: null}; if (!j || !halfFrom()) return out;
  const want = halfWanted(), mn = k => Number(k.slice(0, 4)) * 12 + Number(k.slice(5, 7)), all = Object.values(D.tx).filter(t => t.h50k && t.st !== "annulee");
  const ks = [...new Set([...Object.keys(want), ...all.map(t => t.h50k)])].sort();
  let carry = null;
  for (let ki = 0; ki < ks.length; ki++) { const k = ks[ki], sides = {};
    for (const [side, pre] of H50_SIDES) {
      const lines = all.filter(t => t.h50k === k && t.h50s === side), frozen = lines.filter(t => !halfOpen(t));
      const got = {}, tpl = {}; for (const t of frozen) for (const x of t.splits || []) if (x.hf) { const kk = h50Key(x); got[kk] = r2((got[kk] || 0) + (x.amount || 0)); tpl[kk] ||= x; }
      const wp = [...((want[k] || {})[side] || []), ...(carry ? carry[side] : [])], wsum = {}; for (const x of wp) { const kk = h50Key(x); wsum[kk] = r2((wsum[kk] || 0) + x.amount); tpl[kk] = x; }
      const parts = [];
      for (const kk of new Set([...Object.keys(wsum), ...Object.keys(got)])) { const dv = r2((wsum[kk] || 0) - (got[kk] || 0)); if (Math.abs(dv) < 0.005) continue;
        const x = tpl[kk], q = {...x, amount: dv}; delete q.bm; if (!(kk in wsum)) q.memo = (x.memo || "") + " (retirée)"; parts.push(q); }
      sides[side] = {pre, frozen, parts, wp};
    }
    if (carry) (out.inn[k] = carry);
    carry = null;
    const net = r2(sides.her.parts.reduce((a, x) => a + (x.amount || 0), 0));
    /* le report ne concerne que les mois où une rentrée 50/50 (ou un report) entre en jeu : une dépense retirée après validation garde son complément « (retirée) » */
    const credit = sides.her.wp.some(x => x.rk || (D.tx[x.hf]?.amount || 0) > 0), handOwn = all.some(t => t.h50k === k && halfOpen(t) && (t.splits || []).some(x => !x.hf));
    if (net < -0.004 && credit && !handOwn) {
      const tag = x => x.rk ? x : {...x, rk: k, memo: (x.memo || "") + " · report " + deN(MOIS[Number(k.slice(5)) - 1])};
      carry = {from: k, me: sides.me.parts.map(tag), her: sides.her.parts.map(tag), amount: net};
      out.out[k] = {to: ks[ki + 1] || null, amount: net}; continue;
    }
    /* la rentrée couvre exactement les dépenses : rien à virer, pas de ligne à 0 € */
    if (credit && !handOwn && Math.abs(net) < 0.005 && !sides.her.frozen.length && !sides.me.frozen.length) { out.out[k] = {to: null, amount: 0}; continue; }
    for (const side of ["me", "her"]) { const {pre, frozen, parts} = sides[side];
      const comp = frozen.length > 0, id = pre + k + (comp ? "_c" + frozen.length : ""), d0 = halfDate(k), d = comp && d0 < today() ? today() : d0;
      const cur = D.tx[id], own = cur ? (cur.splits || []).filter(x => !x.hf) : [];
      /* v77 : les parts ajoutées à la main dans la paire (pas des moitiés 50/50) restent telles quelles, devant les moitiés ;
         v136 : une part reportée compte dans le budget de son mois d'origine (rk) */
      const splits = [...own, ...parts.map(x => { const bm = mn(x.rk || k) - mn(ym(d)); return bm ? {...x, bm} : x; })];
      if (!splits.length) continue;
      const name = (side === "me" ? "Virement au " + accName(j) + " (50/50)" : halfLine()) + (comp ? " · complément" : "");
      out.write.push({id, cur, side, k, date: d, name, splits, amount: r2(splits.reduce((a, x) => a + (x.amount || 0), 0))});
    }
  }
  out.held = carry; return out; }); }
function halfSync() {
  if (!Store.ready) return; const D = A(), j = halfJoint(), from = halfFrom(); if (!j || !from) return;
  /* passage depuis la v75 (une paire par dépense) : lignes non validées supprimées (regroupées), lignes validées rangées dans leur mois */
  for (const t of Object.values(D.tx)) { if (!t.h50 || t.h50k) continue;
    if (halfOpen(t) && t.st !== "annulee") { Store.del(t); continue; }
    const e = D.tx[t.h50]; Store.put({...t, h50k: e ? ym(e.date) : (halfMonthOf(t.date) || ym(t.date)), h50s: t.id.startsWith("tx_h50m_") ? "her" : "me"}); }
  const plan = halfPlan(), keep = new Set();
  for (const w of plan.write) {
    const {id, cur, side, k} = w; keep.add(id);
    if (!cur) { Store.put({k: "tx", id, account: side === "me" ? from : j, date: w.date, name: w.name, amount: w.amount, splits: w.splits, st: "prevue", ...(side === "me" ? {st2: "prevue"} : {}), pay: "virement", h50: k, h50k: k, h50s: side}); continue; }
    if (!halfOpen(cur)) continue;
    /* v78 : le virement est « prévu » des deux côtés (avant, le côté du joint, sans état, valait « créée ») ; un état choisi à la main n'est pas touché */
    const n = {...cur, account: side === "me" ? from : j, date: w.date, amount: w.amount, splits: w.splits, h50: k, h50k: k, h50s: side, ...(side === "me" && cur.st === "prevue" && !cur.st2 ? {st2: "prevue"} : {})};
    if (JSON.stringify(n) !== JSON.stringify(cur)) Store.put(n);
  }
  for (const t of Object.values(A().tx)) {
    if (t.h50k) { if (!keep.has(t.id) && halfOpen(t) && t.st !== "annulee") Store.del(t); continue; }
    if (t.h50 || !halfOpen(t)) continue;
    /* avant la v75 : lignes mensuelles créées par Pécule pas encore validées → retirées ; moitiés ajoutées à une opération du jour → enlevées */
    if (H50_OLD.test(t.id)) { Store.del(t); continue; }
    if ((t.splits || []).some(x => x.hf)) { const splits = t.splits.filter(x => !x.hf); Store.put({...t, splits, amount: r2(splits.reduce((a, x) => a + (x.amount || 0), 0))}); }
  }
}
/* ============ Alerte 50/50 (maquette B) ============
   Quand la ligne de la partenaire sur le joint change (dépense cochée 50/50, modifiée ou décochée), un bandeau sur l'accueil
   ouvre le détail et un message prêt à copier dans un SMS. S().half50Sent = {"AAAA-MM": {sig, half, total, items}} : le dernier envoi, mois par mois. */
function half50(k) { return memo("h50" + k, () => {
  const j = halfJoint(); if (!j) return null;
  const D = A(), {hers} = halfParts(k), by = {}, d = halfDate(k);
  const lines = Object.values(D.tx).filter(t => t.h50k === k && t.h50s === "her" && t.st !== "annulee");
  for (const p of hers) { const t = p.hf !== "adj" ? D.tx[p.hf] : null, key = t ? t.id : "adj:" + p.memo;
    const it = by[key] ||= {key, name: t ? t.name : p.memo, date: t ? t.date : null, half: 0, paid: 0};
    it.half = r2(it.half + p.amount); if (!t) it.paid = r2(it.paid + p.amount * 2); }
  /* v136 : une rentrée 50/50 : « reçu » (montant positif, inc) ; sa moitié vient en moins */
  for (const it of Object.values(by)) { const t = D.tx[it.key]; if (!t) continue; const inc = (t.amount || 0) > 0;
    it.paid = r2(Math.abs((t.splits || []).filter(x => !x.to && (inc ? (x.amount || 0) > 0 : (x.amount || 0) < 0)).reduce((a, x) => a + x.amount, 0))); if (inc) it.inc = true; }
  /* v136 : report d'un mois précédent (une ligne par mois d'origine), et report de ce mois vers le suivant */
  const plan = halfPlan();
  for (const p of plan.inn[k]?.her || []) { const key = "rep:" + p.rk, it = by[key] ||= {key, name: "Report " + deN(MOIS[Number(p.rk.slice(5)) - 1]), date: null, half: 0, paid: 0, rep: p.rk}; it.half = r2(it.half + p.amount); }
  const rep = plan.out[k] || null;
  const items = Object.values(by).sort((a, b) => (a.rep ? 0 : 1) - (b.rep ? 0 : 1) || (a.date || "").localeCompare(b.date || "") || a.name.localeCompare(b.name));
  /* v78 : les parts ajoutées à la main dans la ligne de la partenaire (sans hf) comptent dans le virement annoncé ; la signature ne change pas sans elles */
  const half = r2(items.reduce((a, x) => a + x.half, 0)), fixed = r2(lines.reduce((a, t) => a + (t.splits || []).filter(x => !x.hf).reduce((b, x) => b + (x.amount || 0), 0), 0));
  const fx = Math.abs(fixed) > .004 ? [fixed] : [];
  return {k, j, items, half, fixed, rep, total: rep ? 0 : r2(half + fixed), open: !lines.length || lines.some(halfOpen), date: d, sig: JSON.stringify([items.map(x => [x.key, x.half]), ...fx])}; }); }
/* Le mois à signaler : celui en cours (et le précédent les 5 premiers jours), tant que la ligne n'est pas validée */
function half50Due() {
  const t = today(), k0 = ym(t), sent = S().half50Sent || {};
  for (const k of [...(Number(t.slice(8)) <= 5 || t <= halfDate(ymAdd(k0, -1)) ? [ymAdd(k0, -1)] : []), k0]) { const h = half50(k); if (!h || !h.open) continue;
    if (sent[k] ? sent[k].sig !== h.sig : h.items.length > 0) return h; }
  return null;
}
function half50Diff(h) {
  const s = (S().half50Sent || {})[h.k] || null, old = {}; for (const x of s?.items || []) old[x.key] = x;
  const rows = h.items.map(x => ({...x, st: !s ? "" : !old[x.key] ? "new" : Math.abs(old[x.key].half - x.half) > .004 ? "mod" : "", was: old[x.key]?.half}));
  const gone = (s?.items || []).filter(x => !h.items.some(y => y.key === x.key)).map(x => ({...x, st: "del"}));
  return {s, rows, gone, before: s ? s.half : null};
}
const h50Lbl = x => x.name + (x.date ? " " + dayShort(x.date) : "");
const h50Eur = v => Math.abs(v - Math.round(v)) < .005 ? fmt0(v) : fmt(v);
function half50Sum(d) {
  const add = d.rows.filter(x => x.st === "new"), mod = d.rows.filter(x => x.st === "mod"), out = [];
  if (!d.s) return d.rows.length + (d.rows.length > 1 ? " dépenses à partager" : " dépense à partager");
  if (add.length) out.push(add.length === 1 ? "Dépense ajoutée : " + h50Lbl(add[0]) : add.length + " dépenses ajoutées");
  if (mod.length) out.push(mod.length === 1 ? "Dépense modifiée : " + h50Lbl(mod[0]) : mod.length + " dépenses modifiées");
  if (d.gone.length) out.push(d.gone.length === 1 ? "Dépense retirée : " + h50Lbl(d.gone[0]) : d.gone.length + " dépenses retirées");
  return out.join(" · ") || "Montants mis à jour";
}
/* v121 : message pour la partenaire, comme on lui écrirait (« 💕 My love, »), avec la date du virement.
   Mise à jour (après un envoi, quelque chose a changé) : l'écart et les dépenses les plus récentes d'abord, les nouvelles marquées. */
function half50Msg(h) {
  const mo = deN(MOIS[Number(h.k.slice(5)) - 1]), when = dayShort1(h.date), d = half50Diff(h), upd = !!d.s && d.s.sig !== h.sig;
  const diff = upd ? r2(h.half - d.s.half) : 0, dtx = Math.abs(diff) > .004 ? ` (${fmt(diff, true)})` : "", fx = Math.abs(h.fixed) > .004, L = ["💕 My love,"];
  if (!h.items.length && !fx) return [...L, `Rien à partager en ${MOIS[Number(h.k.slice(5)) - 1]}, pas de virement.`].join("\n");
  /* v136 : la rentrée partagée dépasse les dépenses : pas de virement ce mois-ci, le reste est reporté */
  if (h.rep) { L.push(h.rep.amount < 0 ? `Pas de virement ${mo} : ce qu'on a reçu dépasse les dépenses. ${fmt(-h.rep.amount)} en moins pour toi ${h.rep.to ? "en " + MOIS[Number(h.rep.to.slice(5)) - 1] : "le mois prochain"}.` : `Pas de virement ${mo} : ce qu'on a reçu couvre les dépenses.`);
    for (const x of h.items) L.push(`· ${x.name}${x.date ? ", " + dayShort(x.date) : ""} : ${h50Eur(x.half)}`); L.push("Merci !"); return L.join("\n"); }
  if (fx) L.push(`Virement ${mo}${upd ? " mis à jour" : ""} : ${fmt(h.total)} le ${when}, dont 50/50 : ${fmt(h.half)}${dtx}`);
  else if (upd) L.push(`50/50 ${mo} mis à jour : ${fmt(h.half)}${dtx}, toujours le ${when}.`);
  else L.push(`50/50 ${mo} : ${fmt(h.half)}, à virer le ${when}.`);
  const st = {}; for (const x of d.rows) st[x.key] = x.st;
  const byDate = (a, b) => (a.date || "").localeCompare(b.date || "") || a.name.localeCompare(b.name);
  let it = [...h.items];
  if (upd) { it.sort((a, b) => byDate(b, a)); if (it.length > 4) it = it.slice(0, 3); }
  else if (it.length > 4) it = it.sort((a, b) => b.half - a.half).slice(0, 3).sort(byDate);
  for (const x of it) L.push(`· ${x.name}${x.date ? ", " + dayShort(x.date) : ""} : ${h50Eur(x.half)}${upd && st[x.key] === "new" ? " (nouveau)" : ""}`);
  if (h.items.length > 4) L.push(`· et ${h.items.length - 3} autres : ${h50Eur(r2(h.half - it.reduce((a, x) => a + x.half, 0)))}`);
  if (!h.items.length) L.push("Plus de dépense partagée ce mois-ci.");
  L.push("Merci !");
  return L.join("\n");
}
function half50Sent(h) {
  const all = {...(S().half50Sent || {})}, keep = ymAdd(ym(today()), -3);
  for (const k of Object.keys(all)) if (k < keep) delete all[k];
  all[h.k] = {sig: h.sig, half: h.half, total: h.total, items: h.items.map(({key, name, date, half}) => ({key, name, date, half}))};
  Store.put({...S(), k: "set", id: "set_main", half50Sent: all});
}
function halfOccs(start, until) { return []; /* v75 : remplacé par de vraies lignes (halfSync) */ }

/* ============ Compte joint au prorata des salaires ============
   Réglage S().prorata = {from: compte courant d'où part ta part, name: prénom, day: jour des lignes, since: "AAAA-MM", incomes: [{from: "AAAA-MM", me, partner}]}.
   Seuls les éléments cochés « Au prorata » comptent : échéances du joint et de ses cartes (s.prorata), lignes de budget rattachées au joint (l.prorata).
   Chaque mois : total (dépenses − rentrées cochées) réparti au prorata ; deux lignes prévues dans l'échéancier : ton virement et la ligne de la personne. */
const PR = () => S().prorata || null;
const prOn = () => { const p = PR(); return !!p && !!halfJoint() && !!A().acc[p.from] && (p.incomes || []).length > 0; };
const prIncome = k => { const l = (PR()?.incomes || []).slice().sort((a, b) => a.from.localeCompare(b.from)); let cur = l[0] || {me: 0, partner: 0}; for (const x of l) if (x.from <= k) cur = x; return cur; };
const prRatio = k => { const i = prIncome(k), tot = (i.me || 0) + (i.partner || 0); return tot ? (i.me || 0) / tot : .5; };
const prAccs = () => { const j = halfJoint(); return new Set(j ? [j, ...Object.values(A().acc).filter(a => a.type === "carte" && a.linked === j).map(a => a.id)] : []); };
const prSchOk = (acc, to) => prOn() && (prAccs().has(acc) || (!!to && prAccs().has(to)));
const prLineOk = bid => { const b = A().bdg[bid]; if (!b || !prOn()) return false; const accs = prAccs(); return bAccs(b).some(x => accs.has(x)); };
const perMonth = f => { const n = Number(f?.n) || 1; return f?.u === "y" ? 1 / (12 * n) : f?.u === "w" ? 52 / 12 / n : f?.u === "d" ? 365 / 12 / n : 1 / n; };
/* Échéances qui ont déjà eu au moins une occurrence enregistrée dans Pécule (opérations tx_s_<échéance>_<date>) */
const schOcc = () => memo("schOcc", () => { const set = new Set(); for (const id in A().tx) if (id.startsWith("tx_s_")) set.add(id.slice(5, id.lastIndexOf("_"))); return set; });
function prItems(k) {
  return memo("pri" + k, () => {
    const D = A(), accs = prAccs(), ps = k + "-01", pe = eom(k), out = [], cur = ym(today()); if (!accs.size) return out;
    for (const s of Object.values(D.sch)) {
      if (!s.prorata || s.prAuto || s.paused || !s.next || (s.end && s.end < ps)) continue;
      if (!accs.has(s.account) && !(s.splits || []).some(x => x.to && accs.has(x.to))) continue;
      /* montant vu depuis le joint et ses cartes : dépense = charge ; rentrée ou virement reçu = réduit le total */
      if (s.left != null) { if (s.left <= 0) continue; let d = s.next, i = 1, g = 0; while (isOff(s, d) && g++ < 24) d = step(d, s.freq, s.anchor); while (i < s.left && g++ < 600) { d = step(d, s.freq, s.anchor); if (!isOff(s, d)) i++; } if (d < ps) continue; }
      const monthly = s.freq?.u === "m" && (Number(s.freq.n) || 1) === 1;
      /* la date de début est respectée : rien n'est compté avant (lissage compris) */
      if (s.start && k < ym(s.start)) continue;
      let v;
      if (monthly) { const [y, m] = k.split("-").map(Number), d = `${k}-${pad(Math.min(s.anchor || Number(s.next.slice(8)), dim(y, m)))}`;
        /* échéance mensuelle créée avant que Pécule garde sa date de début, jamais encore passée : elle commence à sa prochaine date (mois à venir seulement) */
        const notYet = !s.start && k > cur && d < s.next && !s.id.startsWith("sch_ic_") && !schOcc().has(s.id);
        if ((s.skips || []).includes(d) || (s.end && d > s.end) || (s.start && d < s.start) || notYet || isOff(s, d)) continue; const o = s.ov?.[d] ? {...s, ...s.ov[d]} : s; v = r2([...accs].reduce((a, id) => a + amtFor(o, id), 0)); }
      else v = r2([...accs].reduce((a, id) => a + amtFor(s, id), 0) * schPerMonth(s));
      out.push({kind: "sch", id: s.id, name: s.name, acc: s.account, v: r2(-v), smooth: !monthly});
    }
    for (const l of Object.values(D.acc)) { const L = l.loan; if (l.type !== "pret" || !L?.prorata || !L.payment || !accs.has(L.from)) continue;
      if (L.first && ym(L.first) > k) continue; if (L.stop && ps >= L.stop) continue; if (-balance(l.id, {upTo: ps}) <= 0.004 && L.first && L.first < ps) continue;
      out.push({kind: "loan", id: l.id, name: "Échéance " + l.name, acc: L.from, v: r2(rateAt(L.pays, ps, L.payment))}); }
    for (const b of budgets(true)) { if (!bAccs(b).some(x => accs.has(x))) continue;
      for (const l of linesOf(b.id)) { if (!l.prorata && !b.prorata) continue; const p = periodAt(l, ps) || periodsOf(l, ps, pe)[0]; if (!p) continue;
        const mo = l.dur?.u === "m" && (Number(l.dur.n) || 1) === 1, a = r2(baseAmt(l, p[0]) * (mo ? 1 : perMonth(l.dur)) + (mo && supOk(l) ? supAt(l, k, "pr") : 0));
        out.push({kind: "bud", id: l.id, name: lineName(l) + " (budget)", v: l.income ? -a : a, smooth: !mo}); } }
    /* v136 : opérations ponctuelles du joint et de ses cartes cochées « Au prorata » (pas les échéances ni les lignes calculées par Pécule) ;
       comptées dans le virement au prorata qui suit leur date (prTxMonth) */
    for (const t of Object.values(D.tx)) { if (!t.prorata || t.st === "annulee" || t.kind || t.sch || t.h50k || t.id.startsWith("tx_s_") || prTxMonth(t.date) !== k) continue;
      if (!accs.has(t.account) && !(t.splits || []).some(x => x.to && accs.has(x.to))) continue;
      const v = r2([...accs].reduce((a, id) => a + amtFor(t, id), 0)); if (Math.abs(v) < 0.005) continue;
      out.push({kind: "tx", id: t.id, name: t.name, acc: t.account, date: t.date, v: r2(-v)}); }
    return out.sort((x, y) => y.v - x.v);
  });
}
/* v136 : le mois du virement au prorata qui suit une date (le jour des lignes compris) : avec des lignes le 1er, une dépense du 15 déc. compte en janvier */
const prTxMonth = d => { const day = Math.min(28, Math.max(1, Number(PR()?.day) || 1)), k = ym(d); return Number(d.slice(8)) <= day ? k : ymAdd(k, 1); };
/* v136 : premier mois pour le report (au plus 4 ans en arrière) */
const prLo = k => { const a = PR()?.since || ymAdd(ym(today()), -12), b = ymAdd(k, -48); return a > b ? a : b; };
/* v115 : suppléments d'une ligne de budget mensuelle au prorata : {id, amount, who: "pr" | "her" | "me", from: "AAAA-MM", to: null | "AAAA-MM"} */
const supOk = l => !!l && !l.income && !l.first && l.dur?.u === "m" && (Number(l.dur.n) || 1) === 1 && (l.prorata || A().bdg[l.budget]?.prorata) && prOn();
const supsAt = (l, k) => (l.sup || []).filter(x => k >= x.from && (!x.to || k <= x.to));
const supAt = (l, k, who) => r2(supsAt(l, k).filter(x => !who || x.who === who).reduce((a, x) => a + (Number(x.amount) || 0), 0));
function prMonth(k) {
  return memo("prm" + k, () => { const items = prItems(k), N = r2(items.reduce((a, x) => a + x.v, 0)), r = prRatio(k);
    /* suppléments payés par l'un seulement : ajoutés à sa part, hors partage */
    let meX = 0, herX = 0; const accs = prAccs();
    if (accs.size) for (const b of budgets(true)) { if (!bAccs(b).some(x => accs.has(x))) continue; for (const l of linesOf(b.id)) { if (!supOk(l)) continue; meX += supAt(l, k, "me"); herX += supAt(l, k, "her"); } }
    /* v136 : report. Quand une rentrée ponctuelle cochée (ou un report) rend le total négatif, le reste passe sur le mois suivant au lieu d'être perdu */
    const cin = k > prLo(k) ? prMonth(ymAdd(k, -1)).carry : 0, credit = cin < 0 || items.some(x => x.kind === "tx" && x.v < 0);
    const all = cin < 0 ? [...items, {kind: "rep", id: "rep", name: "Report " + deN(MOIS[Number(ymAdd(k, -1).slice(5)) - 1]), v: cin}] : items;
    const M = r2(N + cin), carry = credit && M < -0.004 ? M : 0;
    const base = r2(Math.max(0, M) * r), mine = r2(base + meX), hers = r2(Math.max(0, M) - base + herX);
    return {k, items: all, N: M, r, mine, hers, meX: r2(meX), herX: r2(herX), carry}; });
}
/* Deux vraies échéances mensuelles, visibles dans l'échéancier comme les autres : « Virement au Joint (prorata) » (ton compte courant → joint)
   et « <prénom> (prorata) » (sur le joint). Pécule tient leurs montants à jour : montant du prochain mois + montants modifiés (ov) pour les mois suivants.
   Une occurrence validée devient une opération et ne bouge plus. Désactiver le prorata supprime ces deux échéances. */
const PR_IDS = {me: "sch_pr_me", her: "sch_pr_her"};
function prSync() { const ops = prWant(); if (ops.length) Store.bulk(ops); }
/* ce que le partage au prorata doit être (sans rien écrire) : utilisé par prSync et par Simuler */
function prWant() {
  const D = A(), p = PR(), ops = [];
  if (!prOn()) { for (const id of Object.values(PR_IDS)) if (D.sch[id]) ops.push(["del", D.sch[id]]); return ops; }
  const j = halfJoint(), day = Math.min(28, Math.max(1, Number(p.day) || 1)), name = (p.name || "Partenaire").trim();
  const dateOf = k => { const [y, m] = k.split("-").map(Number); return `${k}-${pad(Math.min(day, dim(y, m)))}`; };
  const first = (() => { let k = p.since && p.since > ym(today()) ? p.since : ym(today()); if (dateOf(k) < today() && !(p.since && p.since > ym(today()))) k = ymAdd(k, 1); return dateOf(k); })();
  for (const who of ["me", "her"]) {
    const id = PR_IDS[who], cur = D.sch[id];
    let next = cur && cur.next && cur.anchor === day ? cur.next : first; if (next < first && !cur) next = first;
    const acc = who === "me" ? p.from : j, nm = who === "me" ? "Virement au " + accName(j) + " (prorata)" : name + " (prorata)";
    const val = k => { const x = prMonth(k); return who === "me" ? -x.mine : x.hers; };
    const mk = v => who === "me" ? [{to: j, amount: v}] : [{amount: v, cat: null}];
    const base = r2(val(ym(next))), ov = {};
    for (let k = ym(next), g = 0; g++ < 36; k = ymAdd(k, 1)) { const v = r2(val(k)); if (Math.abs(v - base) > 0.004) ov[dateOf(k)] = {date: dateOf(k), amount: v, name: nm, account: acc, splits: mk(v)}; }
    const want = {...(cur || {}), k: "sch", id, prAuto: who, account: acc, name: nm, amount: base, splits: mk(base), freq: {n: 1, u: "m"}, next, anchor: day, end: null, left: null, auto: false, paused: false, pay: "virement", payee: null, ov, comment: "Calculé par Pécule : partage au prorata des salaires"};
    if (!cur || JSON.stringify({...cur, v: undefined}) !== JSON.stringify({...want, v: undefined})) ops.push(["put", want]);
  }
  return ops;
}

