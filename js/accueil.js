"use strict";
/* Pécule — Accueil, vérifications, mise à jour, sauvegardes, clôture du mois, comptes, vue d'ensemble.
   Scripts classiques chargés dans l'ordre (defer) : ils partagent leurs déclarations. Voir index.html. */
/* ============ Accueil ============ */
/* ============ Vérifications ============ */
const hKey = c => c.key || String(c.title).replace(/\d[\d\s.,/−-]*(€|k€)?/g, "#").replace(/le #[^ ]*\s?\S*/g, "").trim();
function healthChecks() { const ig = new Set(S().hIgnore || []); return healthChecksAll().filter(c => !ig.has(hKey(c))); }
function healthChecksAll() {
  return memo("health", () => {
    const D = A(), t = today(), out = [];
    const due = dueNow();
    const cardDue = due.filter(o => o.kind === "card");
    if (cardDue.length) out.push({lvl: "bad", ic: "💳", title: cardDue.length + " débit" + (cardDue.length > 1 ? "s" : "") + " de carte à valider", text: cardDue.map(o => `${o.name} du ${dayShort(o.date)} : ${fmt(-o.amount)}`).join(" · ") + ". Tant qu'ils ne sont pas validés, le compte débité et l'encours de la carte sont faux.", act: ["Valider", () => { for (const o of cardDue) validateOcc(o); toast("Débits validés"); }]});
    const otherDue = due.filter(o => o.kind !== "card");
    if (otherDue.length) out.push({lvl: "warn", ic: "⏰", title: otherDue.length + " échéance" + (otherDue.length > 1 ? "s" : "") + " passée" + (otherDue.length > 1 ? "s" : "") + " à valider", text: otherDue.slice(0, 4).map(o => `${o.name} (${dayShort(o.date)})`).join(", ") + (otherDue.length > 4 ? "…" : ""), act: ["Voir", () => NAV.tab("echeancier")]});
    const uncat = Object.values(D.tx).filter(x => x.st !== "annulee" && (x.splits || []).some(s => !s.cat && !s.to));
    if (uncat.length) out.push({lvl: "warn", ic: "❔", title: uncat.length + " opération" + (uncat.length > 1 ? "s" : "") + " sans catégorie", text: "Elles ne comptent dans aucun budget ni dans les analyses par catégorie.", act: ["Voir", () => NAV.push({v: "allTx", f0: {cats: ["none"]}})], act2: STANDALONE ? null : ["✨ Ranger avec Claude", () => SHEET.open({type: "claudeCat"})]});
    const bl = budgets(true);
    if (bl.length && !bl.some(b => !bAccs(b).length)) {
      const mon = new Set(bl.flatMap(b => bAccs(b)));
      const covered = new Set(bl.flatMap(b => linesOf(b.id).filter(l => !l.income && l.cat !== "__other__").flatMap(l => [...catSet(l.cat)])));
      const k = ym(t), pk = ymAdd(k, -1), hits = {};
      for (const x of Object.values(D.tx)) { const a = D.acc[x.account]; if (!a || mon.has(a.id) || a.type === "pret" || x.st === "annulee" || !(x.date.startsWith(k) || x.date.startsWith(pk))) continue;
        for (const s of x.splits || []) if (!s.to && s.amount < 0 && covered.has(s.cat)) hits[a.id] = (hits[a.id] || 0) + 1; }
      const ids = Object.keys(hits);
      if (ids.length) out.push({lvl: "warn", ic: "🎯", title: "Dépenses budgétées sur un compte qu'aucun budget ne surveille", text: ids.map(id => `${accName(id)} : ${hits[id]} opération${hits[id] > 1 ? "s" : ""}`).join(" · ") + ". Elles ont une catégorie suivie par un budget, mais ne sont pas comptées.", act: ["Régler", () => SHEET.open({type: "bdg", id: bl[0].id})]});
    }
    for (const a of accList()) {
      if (!["courant", "epargne"].includes(a.type)) continue;
      const txs = (idx()[a.id] || []).map(([x]) => x).filter(x => x.st !== "annulee" && x.date <= t);
      if (!txs.length) continue;
      const last = a.lastStatement?.date, oldest = txs.reduce((m, x) => x.date < m ? x.date : m, t);
      const ref = last || oldest;
      if (daysBetween(ref, t) > 40) out.push({lvl: "info", ic: "🧾", title: `${a.name} : relevé à pointer`, text: last ? `Dernier relevé verrouillé le ${dayShort(last)}.` : "Aucun relevé verrouillé pour l'instant.", act: ["Pointer", () => SHEET.open({type: "reconcile", id: a.id})]});
    }
    for (const l of Object.values(D.acc)) { if (l.type !== "pret" || !l.loan) continue;
      for (const s of Object.values(D.sch)) if (!s.paused && s.account === l.loan.from && Math.abs(Math.abs(s.amount) - l.loan.payment) < 1)
        out.push({lvl: "bad", ic: "🏠", title: "Mensualité de prêt en double", text: `L'échéance « ${s.name} » (${fmt(s.amount)}) fait doublon avec ${l.name}, que Pécule calcule déjà chaque mois.`, act: ["Ouvrir", () => SHEET.open({type: "op", kind: "sch", src: s})]}); }
    for (const a of accList().filter(inCash)) {
      const ser = dailySeries([a.id], t, restEndOf(a));
      const lim = accLim(a), od = (a.warn == null || a.warn === "") && a.overdraft;
      const low = ser.find(p => p[1] < lim);
      if (low) out.push({lvl: "bad", ic: "📉", title: od ? `${a.name} dépasse ton découvert autorisé le ${dayShort(low[0])}` : `${a.name} passe sous ${fmt0(lim)} le ${dayShort(low[0])}`, text: `Solde prévu ce jour-là : ${fmt(low[1])}. Pense à un virement avant.`, act: ["Virement", () => SHEET.open({type: "op", kind: "tx", acc: a.id, preset: {mode: "transfer"}})]});
    }
    /* v98 : réglages choisis à la création (ou dans la fiche) : plafond d'une carte, plafond d'un livret, « me prévenir » d'un budget */
    for (const c of accList()) { if (c.type !== "carte" || !(c.limit > 0)) continue; const sp = cardSpent30(c), r = sp / c.limit;
      if (r >= 0.8) out.push({lvl: r >= 1 ? "bad" : "warn", ic: "💳", title: `${c.name} : ${Math.round(r * 100)} % du plafond`, text: `${fmt0(sp)} payés en 30 jours, pour un plafond de ${fmt0(c.limit)}.`, act: ["Voir", () => NAV.push({v: "acc", id: c.id})]}); }
    for (const a of accList()) { if (a.type !== "epargne" || !(a.cap > 0)) continue; const b = balance(a.id);
      const over = b > a.cap + 0.004 ? [t, b] : dailySeries([a.id], t, addDays(t, 90)).find(p => p[1] > a.cap + 0.004);
      if (over) out.push({lvl: "bad", ic: "🌱", title: over[0] <= t ? `${a.name} dépasse son plafond` : `${a.name} dépassera son plafond le ${dayShort(over[0])}`, text: `Solde ${over[0] <= t ? "" : "prévu "}: ${fmt(over[1])}, pour un plafond de ${fmt0(a.cap)}.`, act: ["Voir", () => NAV.push({v: "acc", id: a.id})]}); }
    for (const b of budgets()) { const w = Number(b.warnAt) || 0; if (!w) continue;
      for (const l of linesOf(b.id)) { if (l.income) continue; const x = lineAt(l, t); if (!x || !(x.bud > 0)) continue; const r = x.spent / x.bud;
        if (r >= w / 100) out.push({lvl: r >= 1 ? "bad" : "warn", ic: "🎯", title: `${lineName(l)} : ${Math.round(r * 100)} % du budget`, text: `${fmt0(x.spent)} dépensés sur ${fmt0(x.bud)}${b.name !== lineName(l) ? " (" + b.name + ")" : ""}.`, act: ["Voir", () => NAV.push({v: "line", id: l.id})]}); } }
    const seen = {}, dups = [];
    for (const x of Object.values(D.tx)) { if (x.st === "annulee") continue; const key = x.account + x.date + x.amount + norm(x.name); if (seen[key]) dups.push(x); else seen[key] = x; }
    if (dups.length) out.push({lvl: "warn", ic: "👯", title: dups.length + " doublon" + (dups.length > 1 ? "s" : "") + " possible" + (dups.length > 1 ? "s" : ""), text: dups.slice(0, 3).map(x => `${x.name} ${fmt(x.amount)} le ${dayShort(x.date)} (${accName(x.account)})`).join(" · "), act: ["Voir", () => NAV.push({v: "allTx", q0: dups[0].name})]});
    const imp = Object.values(D.tx).filter(x => x.st === "importee" && daysBetween(x.date, t) > 10);
    if (imp.length) out.push({lvl: "info", ic: "📥", title: imp.length + " opération" + (imp.length > 1 ? "s" : "") + " importée" + (imp.length > 1 ? "s" : "") + " pas encore pointée" + (imp.length > 1 ? "s" : ""), text: "Vérifie-les et pointe-les, ou verrouille un relevé.", act: ["Voir", () => NAV.push({v: "allTx", f0: {st: ["importee"]}})]});
    out.push(...dataChecks());
    const order = {bad: 0, warn: 1, info: 2};
    return out.sort((a, b) => order[a.lvl] - order[b.lvl]);
  });
}
/* Cohérence des données : ce que Pécule ne devrait jamais contenir (key = identifiant stable pour « Ignorer ») */
function dataChecks() {
  const D = A(), t = today(), out = [], openTx = x => SHEET.open({type: "op", kind: "tx", src: x}), live = Object.values(D.tx).filter(x => x.st !== "annulee");
  const plural = (n, w) => n + " " + w + (n > 1 ? "s" : "");
  if (halfNeedsOk()) out.push({key: "half-ok", lvl: "warn", ic: "🤝", title: "Remboursement 50/50 à confirmer", text: `Pécule a deviné : ta moitié part du ${accName(halfFrom())} vers le ${accName(halfJoint())}, et sa moitié s'appelle « ${halfName()} ».`, act: ["C'est bon", halfConfirm], act2: ["Changer", () => SHEET.open({type: "half"})]});
  const hf = halfFrom(), hj = halfJoint();
  if (hj && hf && halfUsed() && D.acc[hf]?.type !== "courant") out.push({key: "half-from", lvl: "bad", ic: "🤝", title: `Ta moitié 50/50 part du ${accName(hf)}`, text: "Ce n'est pas un compte courant : chaque mois, une ligne « Virement … (50/50) » y apparaît. Choisis le compte qui rembourse vraiment.", act: ["Régler", () => SHEET.open({type: "half"})]});
  for (const c of Object.values(D.acc)) { if (c.type !== "carte" || c.hidden) continue; const l = c.linked && D.acc[c.linked];
    if (!l || l.hidden || ["carte", "pret"].includes(l.type)) out.push({key: "card-" + c.id, lvl: "bad", ic: "💳", title: `${c.name} : compte débité introuvable`, text: "Sans compte débité valable, le débit mensuel de cette carte n'est pas calculé.", act: ["Régler", () => SHEET.open({type: "acc", id: c.id})]}); }
  const nan = live.filter(x => !Number.isFinite(Number(x.amount)) || (x.splits || []).some(sp => !Number.isFinite(Number(sp.amount))));
  if (nan.length) out.push({key: "nan", lvl: "bad", ic: "⚠️", title: plural(nan.length, "opération") + " au montant illisible", text: nan.slice(0, 3).map(x => `${x.name || "Sans libellé"} (${accName(x.account)}, ${dayShort(x.date)})`).join(" · "), act: ["Ouvrir", () => openTx(nan[0])]});
  const lost = live.filter(x => !D.acc[x.account] || (x.splits || []).some(sp => sp.to && !D.acc[sp.to]));
  if (lost.length) out.push({key: "lost", lvl: "bad", ic: "🔗", title: plural(lost.length, "opération") + " liée" + (lost.length > 1 ? "s" : "") + " à un compte supprimé", text: "Elles faussent les soldes : " + lost.slice(0, 3).map(x => `${x.name || "Sans libellé"}, ${fmt(x.amount)} le ${dayShort(x.date)}`).join(" · "), act: ["Ouvrir", () => openTx(lost[0])]});
  const off = live.filter(x => (x.splits || []).length && Number.isFinite(Number(x.amount)) && Math.abs(x.splits.reduce((a, sp) => a + (Number(sp.amount) || 0), 0) - Number(x.amount)) > 0.005);
  if (off.length) out.push({key: "split-sum", lvl: "bad", ic: "🧮", title: plural(off.length, "ventilation") + " qui ne tombe" + (off.length > 1 ? "nt" : "") + " pas juste", text: "La somme des lignes diffère du montant de l'opération : " + off.slice(0, 3).map(x => `${x.name || "Sans libellé"}, ${fmt(x.amount)} le ${dayShort(x.date)}`).join(" · "), act: ["Ouvrir", () => openTx(off[0])]});
  for (const a of accList()) if (a.type === "epargne") { const b = balance(a.id, {upTo: t}); if (b < -0.004) out.push({key: "neg-" + a.id, lvl: "warn", ic: "🌱", title: `${a.name} est à ${fmt(b)}`, text: "Un livret ne peut pas être à découvert : une opération est sans doute sur le mauvais compte, ou de mauvais signe.", act: ["Voir", () => NAV.push({v: "acc", id: a.id})]}); }
  const stale = []; for (const x of live) for (const sp of x.splits || []) if (sp.bdg && (!D.bdg[sp.bdg] || !Object.values(D.bud).some(l => l.budget === sp.bdg && lineMatcher(l)(sp.cat || null)))) { stale.push(x); break; }
  if (stale.length) out.push({key: "bdg-stale", lvl: "info", ic: "🎯", title: plural(stale.length, "opération") + " rattachée" + (stale.length > 1 ? "s" : "") + " à un budget qui ne suit pas sa catégorie", text: "Pécule ignore déjà ce rattachement et compte l'opération d'après sa catégorie. « Nettoyer » le retire.", act: ["Nettoyer", () => { Store.bulk(stale.map(x => ["put", {...x, splits: x.splits.map(sp => sp.bdg && (!D.bdg[sp.bdg] || !Object.values(D.bud).some(l => l.budget === sp.bdg && lineMatcher(l)(sp.cat || null))) ? {...sp, bdg: null} : sp)}])); toast("Rattachements nettoyés"); }]});
  const old = live.filter(x => x.st === "saisie" && x.date < addDays(t, -60) && !x.kind);
  if (old.length) out.push({key: "old-saisie", lvl: "info", ic: "🕰️", title: plural(old.length, "opération") + " non validée" + (old.length > 1 ? "s" : "") + " depuis plus de deux mois", text: "Si la banque les a passées, valide-les ; sinon elles n'existeront peut-être jamais (à supprimer).", act: ["Voir", () => NAV.push({v: "allTx", f0: {st: ["saisie"]}})]});
  return out;
}
/* Accueil : question 50/50 posée une fois, et incohérences graves (même présentation que le rappel de sauvegarde) */
function NudgeCard({icon, col = "var(--accent)", title, text, children}) {
  return html`<div class="card" role="status" style=${`padding:14px 16px;display:flex;flex-direction:column;gap:10px;border:1px solid color-mix(in srgb,${col} 25%,transparent)`}>
    <div style="display:flex;gap:12px;align-items:flex-start"><span style=${`width:36px;height:36px;border-radius:12px;background:color-mix(in srgb,${col} 12%,transparent);color:${col};display:flex;align-items:center;justify-content:center;flex:none`}><${Ic} n=${icon} s=${19} /></span>
      <span class="grow"><div style="font-size:15px;font-weight:700">${title}</div><div class="muted" style="font-size:13px;line-height:1.4;margin-top:2px">${text}</div></span></div>
    <div style="display:flex;gap:8px;justify-content:flex-end">${children}</div></div>`;
}
/* Enveloppes datées passées : « Hiver : 120 € non dépensés » → que veux-tu en faire ? (v66) */
function RestBanners({only}) {
  return dueAsks().filter(q => !only || only(budgetOf(q.l))).map(q => html`<button class="row prow p-peach" onClick=${() => SHEET.open({type: "rest", line: q.l.id})}><${Ic} n="cal" /><span class="grow"><div class="t1" style="white-space:normal">${remName(q.l)} : ${fmt0(q.rem)} non dépensés</div><div class="t2" style="white-space:normal">Que veux-tu en faire ?</div></span><span style="color:var(--pi)" aria-hidden="true">›</span></button>`);
}
function RestSheet({line, close}) {
  const l = lineById(line), q = l && dueAsk(l), t = today();
  const [ch, setCh] = useState("back");
  const others = useMemo(() => budgets(true).flatMap(b => linesOf(b.id)).filter(x => !x.income && l && x.id !== l.id).sort((a, b) => (a.budget === l?.budget ? 0 : 1) - (b.budget === l?.budget ? 0 : 1)), []);
  const [to, setTo] = useState(() => others[0]?.id || "");
  if (!q) return html`<${Sheet} title="Ce qui reste" close=${close}><div class="empty">C'est déjà décidé.</div></${Sheet}>`;
  const nx = !l.once && periodsOf(l, addDays(q.pe, 1), addDays(q.pe, 1))[0], nb = nx ? lineBudget(l, nx[0]) : 0, acc = accName(budRemAcc(budgetOf(l)) || "");
  const ok = async () => { await decideRest(q, ch, ch === "move" ? to : null); close(); toast(ch === "back" ? fmt0(q.rem) + " remis sur le " + acc : ch === "keep" ? fmt0(q.rem) + " gardés pour l'an prochain" : fmt0(q.rem) + " mis sur " + remName(lineById(to))); };
  const opt = (v, t1, t2) => html`<button type="button" role="radio" aria-checked=${ch === v ? "true" : "false"} class="row" style="align-items:flex-start" onClick=${() => setCh(v)}><span class=${"radio" + (ch === v ? " on" : "")} aria-hidden="true"></span><span class="grow"><div class="t1" style="white-space:normal">${t1}</div><div class="t2" style="white-space:normal">${t2}</div></span></button>`;
  return html`<${Sheet} title="Ce qui reste" close=${close} left=${html`<button class="link" onClick=${close}>Plus tard</button>`}>
    <div class="card pc p-peach" style="background:var(--pb);padding:16px;display:flex;flex-direction:column;gap:12px;flex:none">
      <div style="display:flex;align-items:center;gap:10px">${lineGlyph(l, null, 36, 18)}<span class="grow"><div class="t1" style="white-space:normal">${fmt0(q.rem)} n'ont pas été dépensés</div><div class="t2" style="color:var(--pi)">${remName(l)} · ${periodLabel(q.ps, q.pe)}</div></span></div>
      <div style="display:grid;grid-template-columns:repeat(3,1fr);text-align:center;color:var(--pi);font-size:12.5px">${[["Prévu", q.bud], ["Dépensé", q.spent], ["Reste", q.rem]].map(([k, v]) => html`<span>${k}<b class="amt" style="display:block;font-size:18px;color:var(--ink)">${fmt0(v)}</b></span>`)}</div></div>
    <div class="fgh" style="padding:4px 4px 0">Que veux-tu en faire ?</div>
    <div class="card" role="radiogroup" aria-label="Que faire de ce qui reste" style="flex:none">
      ${opt("back", "Les remettre sur le " + acc, "Ils redeviennent de l'argent libre.")}
      ${nx && opt("keep", "Les garder pour l'an prochain", capF(lineName(l)) + " " + nx[1].slice(0, 4) + " commencera avec " + fmt0(nb + q.rem) + " au lieu de " + fmt0(nb) + ".")}
      ${others.length > 0 && opt("move", "Les mettre sur une autre enveloppe", "Elle les ajoute à ce qu'elle a déjà.")}
    </div>
    ${ch === "move" && html`<${Field} label="Quelle enveloppe ?" id="rs-to"><select id="rs-to" value=${to} onChange=${e => setTo(e.target.value)}>${others.map(x => { const r = lineAt(x, t); return html`<option value=${x.id}>${remName(x)}${r ? " · il reste " + fmt0(r.rest) : ""}</option>`; })}</select></${Field}>`}
    <button class="btn pri" onClick=${ok}>Valider</button>
    <div class="help" style="text-align:center">« Plus tard » : les ${fmt0(q.rem)} restent réservés et la question revient sur l'accueil et dans Budgets.</div>
  </${Sheet}>`;
}
/* v115 : suppléments d'un budget au prorata (ex. +100 € de courses payés par la partenaire seule, chaque mois) */
const supWho = w => w === "her" ? (PR()?.name || "l'autre personne") : w === "me" ? "moi" : "vous deux, au prorata";
const monthLong = k => new Date(k + "-15T12:00:00").toLocaleDateString("fr-FR", {month: "long", year: "numeric"});
function SupCard({l, k}) {
  const sups = l.sup || [], pm = prMonth(k), nm = PR()?.name || "Partenaire";
  return html`<section class="card supcard" aria-label="Suppléments">
    ${sups.length > 0 && html`<div class="sec-h" style="margin:12px 16px 2px"><h2>Suppléments</h2></div>
      ${sups.map(x => html`<button class="row" key=${x.id} onClick=${() => SHEET.open({type: "sup", line: l.id, sid: x.id})}><span class="supic" aria-hidden="true">＋</span><span class="grow" style="min-width:0"><div class="t1">${x.who === "pr" ? "Partagé au prorata" : "Payé par " + (x.who === "her" ? nm : "moi")}</div><div class="t2" style="white-space:normal">Chaque mois depuis ${monthLong(x.from)} · ${x.to ? "jusqu'à " + monthLong(x.to) : "sans fin"}</div></span><b class="amt" style="white-space:nowrap;color:color-mix(in srgb, var(--pos) 80%, var(--ink))">+${fmt0(x.amount)}</b></button>`)}`}
    <button class="supadd p-mint" onClick=${() => SHEET.open({type: "sup", line: l.id})}><span aria-hidden="true" style="font-size:20px">＋</span><span class="grow"><b>Ajouter un supplément</b><span>Payé par vous deux ou par l'un de vous, chaque mois</span></span></button>
    ${sups.length > 0 && html`<div class="sec-h" style="margin:14px 16px 2px"><h2>Partage du Joint · ${monthLong(k).split(" ")[0]}</h2></div>
      <div class="row"><span class="grow"><div class="t1">Ta part (${Math.round(pm.r * 100)} %${pm.meX ? " + " + fmt0(pm.meX) : ""})</div><div class="t2">Virement au ${accName(halfJoint())}</div></span><b class="amt" style="white-space:nowrap">${fmt(pm.mine)}</b></div>
      <div class="row"><span class="grow"><div class="t1">${nm} (${100 - Math.round(pm.r * 100)} %${pm.herX ? " + " + fmt0(pm.herX) : ""})</div>${pm.herX > 0 && html`<div class="t2">${fmt(r2(pm.hers - pm.herX))} + ${fmt(pm.herX)} de supplément</div>`}</span><b class="amt" style="white-space:nowrap">${fmt(pm.hers)}</b></div>`}
  </section>`;
}
function SupSheet({line, sid, close}) {
  const t = today(), l = A().bud[line], x0 = sid ? (l?.sup || []).find(x => x.id === sid) : null, nm = PR()?.name || "Partenaire";
  const [f, setF] = useState(() => x0 ? {amt: amtStr(x0.amount), who: x0.who, from: x0.from, until: !!x0.to, to: x0.to || ym(t)} : {amt: "", who: "her", from: ym(t), until: false, to: ym(t)});
  const [err, setErr] = useState(""), set = (k, v) => setF(o => ({...o, [k]: v}));
  if (!l) return null;
  const v = calc(f.amt || "0"), base = baseAmt(normLine(l), f.from + "-01"), others = supAt({...l, sup: (l.sup || []).filter(x => x.id !== sid)}, f.from);
  const put = sup => Store.put({...A().bud[line], sup});
  const save = async () => {
    setErr("");
    if (isNaN(v) || v <= 0) return setErr("Indique un montant positif.");
    if (!f.from) return setErr("Indique le premier mois.");
    if (f.until && (!f.to || f.to < f.from)) return setErr("Le dernier mois est avant le premier.");
    const nx = {id: x0?.id || uid("sup"), amount: r2(v), who: f.who, from: f.from, to: f.until ? f.to : null};
    const ops = [["put", {...A().bud[line], sup: [...(l.sup || []).filter(x => x.id !== sid), nx]}]];
    /* le mois en cours : si le virement au prorata de ce mois est déjà passé, une rentrée à part est prévue pour le supplément */
    const k = ym(t), extra = r2(nx.amount - (x0 && x0.who === nx.who && k >= x0.from && (!x0.to || k <= x0.to) ? x0.amount : 0)), j = halfJoint(), p = PR();
    if (extra > 0.004 && k >= nx.from && (!nx.to || k <= nx.to) && j && p) {
      const due = `${k}-${pad(Math.min(28, Math.max(1, Number(p.day) || 1)))}`;
      const herPart = nx.who === "her" ? extra : nx.who === "pr" ? r2(extra * (1 - prRatio(k))) : 0, mePart = r2(extra - herPart);
      const her = A().sch[PR_IDS.her], me = A().sch[PR_IDS.me];
      if (herPart > 0.004 && (!her || her.next > due)) ops.push(["put", {k: "tx", id: uid("tx"), account: j, date: t, name: nm + " · supplément " + lineName(normLine(l)), amount: herPart, splits: [{amount: herPart, cat: null}], st: "saisie", pay: "virement", payee: null, project: null, comment: "Supplément de " + monthLong(k)}]);
      if (mePart > 0.004 && (!me || me.next > due) && p.from) ops.push(["put", {k: "tx", id: uid("tx"), account: p.from, date: t, name: "Supplément " + lineName(normLine(l)) + " au " + accName(j), amount: -mePart, splits: [{amount: -mePart, to: j}], st: "saisie", st2: "saisie", pay: "virement", payee: null, project: null, comment: "Supplément de " + monthLong(k)}]);
    }
    await Store.bulk(ops); close();
  };
  const who = [["pr", "Au prorata"], ["her", nm], ["me", "Moi"]];
  return html`<${Sheet} title=${"Supplément " + lineName(normLine(l))} close=${close} right=${html`<button class="link" onClick=${save}>${x0 ? "Enregistrer" : "Ajouter"}</button>`}>
    <${Field} label="Montant par mois" id="sp-a"><input id="sp-a" class="amount-in" style="text-align:left;font-size:30px" inputmode="decimal" value=${f.amt} onInput=${e => set("amt", e.target.value)} placeholder="0,00" /></${Field}>
    <${Field} label="Qui paie ?"><${Seg} v=${f.who} set=${v => set("who", v)} opts=${who} /></${Field}>
    <${Field} label="À partir de" id="sp-f"><input id="sp-f" type="month" value=${f.from} onInput=${e => set("from", e.target.value)} onChange=${e => set("from", e.target.value)} /></${Field}>
    <${Field} label="Jusqu'à"><${Seg} v=${f.until ? "1" : "0"} set=${v => set("until", v === "1")} opts=${[["0", "Sans fin"], ["1", "Un mois précis"]]} /></${Field}>
    ${f.until && html`<${Field} label="Dernier mois" id="sp-t"><input id="sp-t" type="month" value=${f.to} onInput=${e => set("to", e.target.value)} onChange=${e => set("to", e.target.value)} /></${Field}>`}
    ${v > 0 && html`<div class="vacinfo" id="sp-i">Chaque mois, le budget ${lineName(normLine(l))} passe à <b>${fmt0(base + others + v)}</b>.<br />${f.who === "her" ? html`La part de ${nm} (prorata) augmente de <b>${fmt0(v)}</b> chaque mois.<br />Ton virement au ${accName(halfJoint())} ne change pas.` : f.who === "me" ? html`Ton virement au ${accName(halfJoint())} augmente de <b>${fmt0(v)}</b> chaque mois.<br />La part de ${nm} ne change pas.` : html`Les ${fmt0(v)} sont partagés au prorata de vos salaires.`}</div>`}
    ${x0 && html`<div class="grid2">
      ${x0.from < ym(t) && html`<button class="btn" onClick=${async () => { await put((l.sup || []).map(x => x.id === sid ? {...x, to: ym(t)} : x)); close(); }}>Arrêter après ${monthLong(ym(t)).split(" ")[0]}</button>`}
      <button class="btn danger" onClick=${async () => { await put((l.sup || []).filter(x => x.id !== sid)); close(); }}>Supprimer</button></div>`}
    ${err && html`<div class="err" role="alert">${err}</div>`}
    <button class="btn pri" onClick=${save}>${x0 ? "Enregistrer" : "Ajouter"}</button>
  </${Sheet}>`;
}
/* v114 : « Quand part l'argent ? » : une date, ou les vacances scolaires (zone C), dont la date suit le calendrier chaque année */
const vacLong = d => new Date(d + "T12:00:00").toLocaleDateString("fr-FR", {weekday: "long", day: "numeric", month: "short", year: "numeric"});
function DueField({first, setFirst, once, setOnce, school, setSchool, pre}) {
  const t = today(), nx = school && vacNext(school, t), N = school && VAC_N[school.v];
  return html`<${Field} label="Quand part l'argent ?"><${Seg} v=${school ? "vac" : "date"} set=${v => setSchool(v === "vac" ? (school || {v: vacGuess(first), edge: "fin"}) : null)} opts=${[["date", "Une date"], ["vac", "Les vacances scolaires"]]} /></${Field}>
    ${school ? html`<${Field} label="Quelles vacances ?"><div class="vacgrid" role="radiogroup" aria-label="Quelles vacances">${Object.entries(VAC_N).map(([k, n]) => html`<button type="button" role="radio" aria-checked=${school.v === k} class=${school.v === k ? "on" : ""} onClick=${() => setSchool({...school, v: k})}>${n[0]}</button>`)}</div></${Field}>
      <${Field} label="Quel jour ?"><${Seg} v=${school.edge} set=${v => setSchool({...school, edge: v})} opts=${[["debut", "Premier jour"], ["fin", "Dernier jour"]]} /></${Field}>
      <div class="vaczone">Zone C · Paris, Créteil, Versailles…</div>
      ${nx && html`<div class="vacinfo" id=${pre + "-vi"}>Cette fois : <b>${vacLong(nx.d)}</b>${nx.est ? " (estimée : le calendrier de cette année n'est pas encore publié)" : ""}<br />Ensuite, chaque année, le ${school.edge === "fin" ? "dernier" : "premier"} jour des vacances ${N[1]} du calendrier officiel.</div>`}
      <div class="help">Les Prévisions retirent ce qui reste ce jour-là. Le calendrier scolaire est intégré à Pécule et mis à jour avec l'app, sans réseau.</div>`
    : html`<${Field} label="Date de la dépense" id=${pre + "-d"}><input id=${pre + "-d"} type="date" value=${first} onInput=${e => setFirst(e.target.value)} onChange=${e => setFirst(e.target.value)} /></${Field}>
      <${Seg} v=${once ? "1" : "y"} set=${v => setOnce(v === "1")} opts=${[["y", "Chaque année"], ["1", "Une seule fois"]]} />
      <div class="help">${dueHelp(first)}</div>`}`;
}
/* « Ajouter une date » sur un budget annuel : la date de dépense, chaque année ou une seule fois (v67, maquette « budgets annuels datés ») */
function DueSheet({line, close}) {
  const l = lineById(line), t = today(), p = l && (periodAt(l, t) || periodsOf(l, t, addDays(t, 800))[0]);
  const [first, setFirst] = useState(() => l?.first || p?.[1] || ""), [once, setOnce] = useState(!!l?.once), [err, setErr] = useState(""), [school, setSchool] = useState(() => l?.school && !l.once ? l.school : null);
  if (!l) return html`<${Sheet} title="Date de dépense" close=${close}><div class="empty">Ce budget n'existe plus.</div></${Sheet}>`;
  const b = budgetOf(l);
  const save = () => {
    setErr("");
    const nx = school && vacNext(school, t);
    if (school && !nx) return setErr("Ces vacances ne sont pas dans le calendrier de Pécule.");
    if (!school && !first) return setErr("Indique la date de la dépense.");
    if (!school && once && first < ym(t) + "-01") return setErr("Choisis une date à venir.");
    const nl = school ? datedLine({...A().bud[l.id]}, l, nx.d, false, school) : datedLine({...A().bud[l.id]}, l, first, once);
    const np = periodAt(nl, t) || periodsOf(nl, t, addDays(t, 800))[0];
    Store.put(nl); close(); toast("Date enregistrée : le " + dayShort(np ? dueDay(nl, np[1]) : first));
  };
  return html`<${Sheet} title="Date de dépense" close=${close} right=${html`<button class="link" onClick=${save}>Enregistrer</button>`}>
    <div class=${"card pc p-" + pfam(budColor(b))} style="background:var(--pb);padding:14px 16px;display:flex;align-items:center;gap:12px;flex:none">${lineGlyph(l, null, 40, 20)}<span class="grow" style="min-width:0"><div class="t1" style="font-size:17px;font-weight:700;white-space:normal">${b.name}${lineName(l) !== b.name ? " › " + lineName(l) : ""}</div><div class="t2" style="color:var(--pi);white-space:normal">${fmt0(baseAmt(l, p?.[0] || l.start))} par an · ${bAccLabel(b)}</div></span></div>
    <${DueField} pre="du" first=${first} setFirst=${setFirst} once=${once} setOnce=${setOnce} school=${school} setSchool=${setSchool} />
    ${err && html`<div class="banner" role="alert">${err}</div>`}
    <button class="btn pri" onClick=${save}>Enregistrer</button>
  </${Sheet}>`;
}
function Half50Banner() {
  const h = half50Due(); if (!h) return null;
  const d = half50Diff(h), diff = d.before != null ? r2(h.half - d.before) : null, mo = deN(MOIS[Number(h.k.slice(5)) - 1]);
  return html`<button class="card h50b" onClick=${() => SHEET.open({type: "half50", k: h.k})}>
    <span class="h50i"><${Ic} n="users" s=${19} /></span>
    <span class="grow" style="min-width:0"><div class="t1">${halfName()} · 50/50 ${mo} : ${h.rep ? "rien à virer" : fmt(h.half)}</div><div class="t2">${[...(diff != null && Math.abs(diff) > .004 ? [fmt(diff, true)] : []), half50Sum(d)].join(" · ")}</div></span>
    <span class="muted" aria-hidden="true">›</span></button>`;
}
function Half50Sheet({k, close}) {
  const h = half50(k) || {k, items: [], half: 0, fixed: 0, total: 0, j: halfJoint(), date: halfDate(k), sig: ""};
  const d = half50Diff(h), [txt, setTxt] = useState(() => half50Msg(h)), [sig, setSig] = useState(h.sig), ta = useRef(null);
  if (sig !== h.sig) { setSig(h.sig); setTxt(half50Msg(h)); }
  const nm = halfName(), mois = MOIS[Number(k.slice(5)) - 1], diff = d.before != null ? r2(h.half - d.before) : null;
  const copy = async () => {
    let ok = false;
    try { await navigator.clipboard.writeText(txt); ok = true; } catch (e) {}
    if (!ok && ta.current) { try { ta.current.focus(); ta.current.select(); ok = document.execCommand("copy"); } catch (e) {} }
    toast(ok ? "Message copié : colle-le dans un SMS" : "Copie impossible : sélectionne le texte et copie-le");
  };
  const sent = () => { half50Sent(h); close(); toast("Noté. Le bandeau reviendra si le 50/50 change."); };
  const tag = (x) => x.st === "new" ? html`<span class="tag acc">Nouveau</span>` : x.st === "mod" ? html`<span class="tag acc">Modifié</span>` : x.st === "del" ? html`<span class="tag">Retiré</span>` : "";
  return html`<${Sheet} title=${"50/50 " + deN(nm)} close=${close} left=${html`<button class="link" onClick=${close}>Fermer</button>`}>
    <div class="h50cmp">
      <div class="card"><span class="t2">Dernier envoi</span><b>${d.before != null ? fmt(d.before) : "aucun"}</b></div>
      <span class="muted" aria-hidden="true">→</span>
      <div class="card on"><span class="t2">${capF(mois)}${diff != null && Math.abs(diff) > .004 ? " · " + fmt(diff, true) : ""}</span><b>${fmt(h.half)}</b></div>
    </div>
    <div class="card">
      <div class="t2" style="padding:12px 16px 4px;font-weight:600">${h.items.some(x => x.inc || x.rep) ? "Partagé" : "Dépenses partagées"} ${deN(mois)}</div>
      ${[...d.rows, ...d.gone].map(x => html`<div class=${"row" + (x.st === "del" ? " cancel" : "")} style="min-height:56px">
        <span class="grow" style="min-width:0"><div class="t1">${x.name}${tag(x)}</div><div class="t2">${x.date ? dayShort(x.date) + " · " : ""}${x.st === "del" ? "plus partagée" : x.rep ? "reste d'un mois précédent" : fmt0(x.paid) + (x.inc ? " reçus" : " payés")}${x.st === "mod" ? " · avant " + h50Eur(x.was) : ""}</div></span>
        <span style="text-align:right;flex:none"><div class="t1" style=${x.st === "del" ? "text-decoration:line-through" : ""}>${h50Eur(x.half)}</div><div class="t2">pour ${nm}</div></span></div>`)}
      ${!d.rows.length && !d.gone.length && html`<div class="empty" style="padding:14px 16px">Aucune dépense partagée ce mois-ci.</div>`}
      ${Math.abs(h.fixed) > .004 && html`<div class="row"><span class="grow t2">Autres montants de la ligne</span><span class="t1">${fmt(h.fixed)}</span></div>`}
      ${h.rep ? html`<div class="row"><span class="grow t2" style="white-space:normal">Pas de virement${h.rep.amount < 0 ? " : reporté " + (h.rep.to ? "en " + MOIS[Number(h.rep.to.slice(5)) - 1] : "sur le prochain mois partagé") : " : les rentrées couvrent les dépenses"}</span><span class="t1" style="white-space:nowrap">${fmt(h.rep.amount)}</span></div>`
        : html`<div class="row"><span class="grow t2">Virement de ${nm}, le ${dayShort(h.date)}</span><span class="t1" style="white-space:nowrap">${fmt(h.total)}</span></div>`}
    </div>
    <label class="lb" for="h50m">Message (tu peux le modifier)</label>
    <textarea id="h50m" ref=${ta} rows=${Math.min(8, txt.split("\n").length + 1)} value=${txt} onInput=${e => setTxt(e.target.value)} style="font:inherit;font-size:15px;line-height:1.5;resize:none"></textarea>
    <button class="btn pri" onClick=${copy}><${Ic} n="copy" s=${18} />Copier le message</button>
    <button class="btn" onClick=${sent}><${Ic} n="check" s=${18} />C'est envoyé</button>
    <div class="help" style="text-align:center">Le bandeau reste sur l'accueil jusqu'à « C'est envoyé ».</div>
  </${Sheet}>`;
}
/* ============ Mise à jour de l'app ============
   La version en ligne se lit dans sw.js (CACHE = "pecule-vNN"). Vérifiée au lancement, au retour dans l'app
   (au plus toutes les 10 minutes) et à la demande dans Réglages. Mettre à jour = recharger : les données restent sur l'appareil. */
const UPD = {online: null, checking: false, busy: false, hide: false, at: 0, ls: new Set()};
const updEmit = () => UPD.ls.forEach(f => f(x => x + 1));
function useUpd() { const [, f] = useState(0); useEffect(() => { UPD.ls.add(f); return () => UPD.ls.delete(f); }, []); }
async function updCheck(manual) {
  if (UPD.checking) return; UPD.checking = true; updEmit();
  let v = null;
  try { const r = await fetch("./sw.js?check=" + Date.now(), {cache: "no-store"}); if (r.ok) v = Number((/pecule-v(\d+)/.exec(await r.text()) || [])[1]) || null; } catch {}
  UPD.checking = false; UPD.at = Date.now(); if (v) UPD.online = v; updEmit();
  if (manual && !(v > APP_VERSION)) toast(v == null ? "Pas de connexion : vérification impossible" : "Pécule est à jour (version " + APP_VERSION + ")");
}
function updAuto() { if (navigator.onLine === false || Date.now() - UPD.at < 10 * 60e3) return; updCheck(false); }
async function applyUpdate() {
  if (UPD.busy) return; UPD.busy = true; updEmit();
  try { const reg = await navigator.serviceWorker?.getRegistration?.(); if (reg) await Promise.race([reg.update(), new Promise(r => setTimeout(r, 4000))]); } catch {}
  location.reload();
}
setTimeout(updAuto, 2500);
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") updAuto(); });
function UpdBanner() {
  useUpd();
  if (!(UPD.online > APP_VERSION) || UPD.hide) return null;
  return html`<div class="updb" role="status">
    <span class="updb-ic"><${Ic} n="refresh" s=${19} w=${2} /></span>
    <span class="grow" style="min-width:0"><div class="t1">Nouvelle version</div><div class="t2">Données intactes</div></span>
    <button class="updb-go" onClick=${applyUpdate} disabled=${UPD.busy}>${UPD.busy ? "Mise à jour…" : "Mettre à jour"}</button>
    <button class="updb-x" aria-label="Plus tard" onClick=${() => { UPD.hide = true; updEmit(); }}><${Ic} n="x" s=${16} w=${2.2} /></button>
  </div>`;
}
function UpdRow() {
  useUpd();
  const nw = UPD.online > APP_VERSION;
  const sub = UPD.checking ? "Recherche…" : nw ? "Version " + UPD.online + " disponible" : "Version " + APP_VERSION + (UPD.online != null ? ", à jour" : "");
  return html`<div class="row upd-row" style="min-height:64px"><span class="ic sm" style="background:var(--surface2);color:var(--accent)"><${Ic} n="refresh" s=${18} /></span>
    <span class="grow"><div class="t1">Mise à jour</div><div class="t2" style=${nw ? "color:var(--pos);font-weight:600" : ""}>${sub}</div></span>
    <button class=${"updr" + (nw ? " on" : "")} disabled=${UPD.checking || UPD.busy} onClick=${() => nw ? applyUpdate() : updCheck(true)}>${UPD.busy ? "Mise à jour…" : nw ? "Mettre à jour" : "Rechercher"}</button></div>`;
}
/* Après une mise à jour : une fois, ce qui a changé. Le numéro vu est gardé à part des données (une restauration n'y touche pas). */
const VER_KEY = "pecule-ver"; let NEWS_DONE = false;
function newsBoot(hasData) {
  let seen; try { seen = Number(localStorage.getItem(VER_KEY)) || 0; } catch { return; }
  if (!seen) seen = hasData ? 53 : APP_VERSION; /* 53 : dernière version sans cette fenêtre */
  const notes = Object.keys(NEWS).map(Number).filter(v => v > seen && v <= APP_VERSION).sort((a, b) => a - b).flatMap(v => NEWS[v]);
  try { localStorage.setItem(VER_KEY, String(APP_VERSION)); } catch {}
  if (notes.length) setTimeout(() => SHEET.open({type: "news", notes}), 500);
}
function NewsSheet({notes, close}) {
  return html`<${Sheet} title="Pécule est à jour" close=${close} left=${null}>
    <div class="news" style="display:flex;flex-direction:column;gap:6px;padding:4px 4px 0">
      <span class="news-ic"><${Ic} n="check" s=${26} w=${2.4} /></span>
      <div class="muted" style="font-size:15px;margin-top:10px">Version ${APP_VERSION}</div>
      <div class="mhead" style="padding:14px 0 4px;background:none">Nouveautés</div>
      <ul style="list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:10px">${notes.map(t => html`<li>${t}</li>`)}</ul>
      <button class="btn pri" style="margin-top:22px;width:100%" onClick=${close}>OK</button>
    </div>
  </${Sheet}>`;
}
function DataNudge() {
  if (halfNeedsOk()) return html`<${NudgeCard} icon="users" title="Remboursement 50/50 : c'est bien ça ?" text=${html`Ta moitié part du <b>${accName(halfFrom())}</b> vers le ${accName(halfJoint())}, et sa moitié s'appelle « ${halfName()} ».`}>
    <button class="btn sm" onClick=${() => SHEET.open({type: "half"})}>Changer</button><button class="btn sm pri" onClick=${halfConfirm}>Oui</button></${NudgeCard}>`;
  const bad = healthChecks().filter(c => c.key && c.lvl === "bad" && c.key !== "half-ok");
  if (!bad.length) return null;
  return html`<${NudgeCard} icon="shield" col="var(--neg)" title=${bad.length > 1 ? bad.length + " incohérences dans tes données" : bad[0].title} text=${bad.length > 1 ? bad.map(c => c.title).join(" · ") : bad[0].text}>
    <button class="btn sm pri" onClick=${() => NAV.push({v: "health"})}>Voir</button></${NudgeCard}>`;
}
function HealthView() {
  const list = healthChecks();
  const col = {bad: "var(--neg)", warn: "var(--warn)", info: "var(--accent)"};
  return html`<${Top} title="Vérifications" sub=${list.length ? list.length + " point" + (list.length > 1 ? "s" : "") + " à regarder" : "Tout est en ordre"} back /><main class="scr">
    ${!list.length && html`<div class="card"><div class="empty"><b>✅ Tout est en ordre</b>Aucun débit de carte en attente, aucune opération sans catégorie, aucun doublon, aucun découvert prévu ce mois-ci.</div></div>`}
    ${list.map(c => html`<div class="card pad" style=${`border-left:4px solid ${col[c.lvl]}`}>
      <div style="display:flex;gap:12px;align-items:flex-start"><span style="font-size:22px">${c.ic}</span><span class="grow"><div class="t1" style="white-space:normal">${c.title}</div><div class="t2" style="white-space:normal;margin-top:3px">${c.text}</div></span></div>
      <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:10px;flex-wrap:wrap"><button class="btn sm" onClick=${() => { Store.put({...S(), k: "set", id: "set_main", hIgnore: [...(S().hIgnore || []), hKey(c)]}); toast("Point ignoré"); }}>Ignorer</button>${c.act2 && html`<button class="btn sm" onClick=${c.act2[1]}>${c.act2[0]}</button>`}${c.act && html`<button class="btn sm pri" onClick=${c.act[1]}>${c.act[0]}</button>`}</div>
    </div>`)}
  </main>`;
}

/* ============ Sauvegardes automatiques ============ */
const BAK_CHUNK = 180000;
const backups = () => { const m = {}; for (const d of Object.values(A().bak || {})) { (m[d.month] || (m[d.month] = {month: d.month, date: d.date, parts: d.parts, docs: []})).docs.push(d); } return Object.values(m).sort((a, b) => b.month.localeCompare(a.month)); };
async function makeBackup(force) {
  const k = ym(today());
  if (!force && backups().some(b => b.month === k && b.docs.length === b.parts)) return false;
  const data = JSON.stringify(Store.all()), n = Math.max(1, Math.ceil(data.length / BAK_CHUNK)), ops = [];
  for (let i = 0; i < n; i++) ops.push(["put", {k: "bak", id: `bak_${k}_${i}`, month: k, part: i, parts: n, date: today(), count: Store.all().length, data: data.slice(i * BAK_CHUNK, (i + 1) * BAK_CHUNK)}]);
  for (const d of Object.values(A().bak || {})) if (d.month === k && d.part >= n) ops.push(["del", d]);
  const keep = new Set([k, ...backups().map(b => b.month).filter(m => m !== k).slice(0, 2)]);
  for (const d of Object.values(A().bak || {})) if (!keep.has(d.month)) ops.push(["del", d]);
  await Store.bulk(ops); return true;
}
async function restoreBackup(b) {
  const data = b.docs.slice().sort((x, y) => x.part - y.part).map(d => d.data).join("");
  let docs; try { docs = JSON.parse(data); } catch { toast("Cette sauvegarde est incomplète, impossible de la restaurer"); return; }
  makeCopy("op", {why: "restauration"});
  const keepIds = new Set(docs.map(d => d.id));
  const ops = [...Store.all().filter(d => !keepIds.has(d.id)).map(d => ["del", d]), ...docs.filter(d => KINDS.includes(d.k) && d.k !== "bak").map(d => ["put", d])];
  toast("Restauration en cours…"); await Store.bulk(ops); toast("Sauvegarde du " + dayShort(b.date) + " restaurée");
}

/* ============ Compte joint à deux ============ */
const J = () => S().joint || null;
const jPartner = () => A().per[J()?.partner] || null;
const jIncome = k => { const l = (J()?.incomes || []).slice().sort((a, b) => a.from.localeCompare(b.from)); let cur = l[0] || {me: 0, partner: 0}; for (const x of l) if (x.from <= k) cur = x; return cur; };
const jRatio = k => { const i = jIncome(k); const tot = (i.me || 0) + (i.partner || 0); return tot ? (i.me || 0) / tot : .5; };
function jWho(t, s) {
  const j = J(), pid = j?.partner, pn = norm(jPartner()?.name || "§");
  if (t.jointBy) return t.jointBy;
  if (s?.owner === pid || t.repay === pid) return "partner";
  if (s?.owner === "me") return "me";
  if (pn.length > 1 && (norm(t.name).includes(pn) || norm(t.payee).includes(pn))) return "partner";
  return "common";
}
function jointMonth(k) {
  return memo("jm" + k, () => {
    const j = J(); if (!j || !A().acc[j.acc]) return null;
    const D = A(), jid = j.acc;
    const cards = new Set(Object.values(D.acc).filter(a => a.type === "carte" && a.linked === jid).map(a => a.id));
    const loans = new Set(Object.values(D.acc).filter(a => a.type === "pret").map(a => a.id));
    const charges = {}, deposits = [], commons = []; let C = 0, R = 0, pm = 0, pp = 0;
    for (const t of Object.values(D.tx)) {
      if (t.st === "annulee" || !t.date.startsWith(k)) continue;
      if (t.account === jid || cards.has(t.account)) {
        for (const s of t.splits || []) {
          if (s.to) { if (loans.has(s.to)) { const v = -s.amount; C += v; charges.__loan = (charges.__loan || 0) + v; }
            else if (t.account === jid && !cards.has(s.to) && D.acc[s.to]) { const v = s.amount; const w = t.jointBy || (D.acc[s.to].owner && D.acc[s.to].owner === j.partner ? "partner" : "me"); deposits.push({t, v, who: w, out: true}); w === "me" ? pm += v : pp += v; }
            continue; }
          if (s.amount < 0 || s.refund) { const v = -s.amount; C += v; const c = catTop(s.cat) || "none"; charges[c] = (charges[c] || 0) + v; }
          else if (t.account === jid) { const w = jWho(t, s); if (w === "common") { R += s.amount; commons.push({t, v: s.amount}); } else { deposits.push({t, v: s.amount, who: w, ext: true}); w === "me" ? pm += s.amount : pp += s.amount; } }
        }
      } else {
        const src = D.acc[t.account]; if (!src) continue;
        for (const s of t.splits || []) if (s.to === jid) { const v = -s.amount; const w = t.jointBy || (src.owner && src.owner === j.partner ? "partner" : "me"); deposits.push({t, v, who: w}); w === "me" ? pm += v : pp += v; }
      }
    }
    const N = r2(C - R), E = Math.min(N, j.extra || 0), r = jRatio(k);
    const dm = r2((N - E) * r + E / 2), dp = r2(N - dm);
    const em = r2(pm - dm), ep = r2(pp - dp), settle = r2((em - ep) / 2);
    return {k, C: r2(C), R: r2(R), N, E, r, dm, dp, pm: r2(pm), pp: r2(pp), em, ep, settle, charges: Object.entries(charges).map(([c, v]) => ({c, v: r2(v)})).sort((a, b) => b.v - a.v), deposits, commons};
  });
}
function jointPlan() {
  return memo("jplan", () => {
    const j = J(); if (!j || !A().acc[j.acc]) return null;
    const D = A(), jid = j.acc, items = [];
    const mEq = f => { const n = f?.n || 1; return f?.u === "y" ? 1 / (12 * n) : f?.u === "w" ? 52 / 12 / n : f?.u === "d" ? 365 / 12 / n : 1 / n; };
    const cardIds = new Set(Object.values(D.acc).filter(a => a.type === "carte" && a.linked === jid).map(a => a.id));
    for (const s of Object.values(D.sch)) { if (s.paused || (s.end && s.end < today())) continue; if (s.account !== jid && !cardIds.has(s.account)) continue; if ((s.splits || []).some(x => x.to)) continue; if (s.amount > 0 && jPartner() && norm(s.name + " " + (s.payee || "")).includes(norm(jPartner().name))) continue; items.push({name: s.name, v: r2(-s.amount * mEq(s.freq)), cat: s.splits?.[0]?.cat}); }
    for (const l of Object.values(D.acc)) if (l.type === "pret" && l.loan?.from === jid) items.push({name: l.name, v: rateAt(l.loan.pays, today(), l.loan.payment), cat: "__loan"});
    const nk = ymAdd(ym(today()), 1);
    for (const b of budgets(true)) { const ba = bAccs(b); if (!ba.includes(jid)) continue; for (const ln of linesOf(b.id)) { if (ln.income) continue; const p = periodAt(ln, nk + "-01"); if (!p) continue; const m = ln.dur.u === "m" ? 1 / (ln.dur.n || 1) : ln.dur.u === "y" ? 1 / (12 * (ln.dur.n || 1)) : ln.dur.u === "w" ? 52 / 12 / (ln.dur.n || 1) : 365 / 12 / (ln.dur.n || 1); items.push({name: "Budget " + lineName(ln), v: r2(lineBudget(ln, p[0]) * m), cat: ln.cat, bud: true}); } }
    const N = r2(items.reduce((s, x) => s + x.v, 0)), E = Math.min(N, j.extra || 0), r = jRatio(nk);
    const me = r2((N - E) * r + E / 2), partner = r2(N - me);
    return {items: items.sort((a, b) => b.v - a.v), N, E, r, me, partner, k: nk};
  });
}
function JointView() {
  const j = halfJoint(), [k, setK] = useState(() => PR()?.since && PR().since > ym(today()) ? PR().since : ym(today()));
  if (!j) return html`<${Top} title="Compte joint au prorata" back /><main class="scr"><div class="card"><div class="empty"><b>Aucun compte joint</b>Indique d'abord ton compte joint : Comptes › le compte › Modifier › « Compte joint ».</div></div></main>`;
  if (!prOn()) return html`<${Top} title="Compte joint au prorata" back /><main class="scr">
    <div class="card pad"><div class="t1" style="white-space:normal;font-size:17px">Partager les charges du ${accName(j)} au prorata de vos salaires</div>
    <p class="help" style="margin:8px 0 14px">Tu coches « Au prorata des salaires » sur les échéances du joint (et de ses cartes) et les budgets du joint que vous partagez. Chaque mois, Pécule fait le total et ajoute deux lignes dans l'échéancier : ton virement depuis ton compte courant, et la ligne de l'autre personne, chacune selon votre part.</p>
    <button class="btn pri" onClick=${() => SHEET.open({type: "jointSetup"})}>Configurer</button></div></main>`;
  const p = PR(), nm = (p.name || "").trim() || "Partenaire", m = prMonth(k), inc = prIncome(k);
  return html`<${Top} title="Compte joint au prorata" sub=${accName(j) + " · avec " + nm} back right=${html`<button class="ibtn" aria-label="Réglages du partage" onClick=${() => SHEET.open({type: "jointSetup"})}><${Ic} n="gear" /></button>`} />
    <main class="scr">
      <div class="mnav"><button class="ibtn plain" aria-label="Mois précédent" onClick=${() => setK(ymAdd(k, -1))}><${Ic} n="back" /></button><strong>${monthLabel(k)}</strong><button class="ibtn plain" aria-label="Mois suivant" onClick=${() => setK(ymAdd(k, 1))} style="transform:scaleX(-1)"><${Ic} n="back" /></button></div>
      <section class="hero">
        <div class="big" style="font-size:30px">${fmt(Math.max(0, m.N))} à partager</div>
        <div style="margin-top:14px"><div style="display:flex;justify-content:space-between;font-size:14px;font-weight:700"><span>Toi ${fmt(m.mine)}</span><span>${nm} ${fmt(m.hers)}</span></div>
          <div style="height:10px;border-radius:99px;background:var(--surface2);overflow:hidden;margin-top:6px"><div style=${`height:100%;width:${m.r * 100}%;background:var(--accent)`}></div></div>
          <div style="display:flex;justify-content:space-between;font-size:12px;color:var(--hero-muted);margin-top:4px"><span>${Math.round(m.r * 100)} % · ${fmt0(inc.me)} net / mois</span><span>${100 - Math.round(m.r * 100)} % · ${fmt0(inc.partner)} net / mois</span></div></div>
        <div class="hint" style="margin-top:10px">Deux lignes le ${(Number(p.day) || 1) === 1 ? "1er" : Number(p.day)} du mois : ton virement depuis le ${accName(p.from)}, et « ${nm} (prorata) » sur le ${accName(j)}.</div>
      </section>
      <section class="card"><div class="sec-h" style="margin:12px 16px 4px"><h2>Ce qui est coché</h2><span class="muted" style="font-size:13px">${m.items.length} élément${m.items.length > 1 ? "s" : ""}</span></div>
        ${m.items.map(x => html`<button class="row" disabled=${x.kind === "rep"} onClick=${() => x.kind === "sch" ? SHEET.open({type: "op", kind: "sch", src: A().sch[x.id]}) : x.kind === "tx" ? SHEET.open({type: "op", kind: "tx", src: A().tx[x.id]}) : x.kind === "rep" ? null : NAV.push({v: "line", id: x.id})}><span class="grow"><div class="t1">${x.name}</div><div class="t2">${x.kind === "sch" ? accName(x.acc) + " · échéance" : x.kind === "tx" ? accName(x.acc) + " · " + dayShort(x.date) + " · une fois" : x.kind === "rep" ? "ce qui dépassait le mois précédent" : "enveloppe du mois"}${x.smooth ? " · lissée sur le mois" : ""}</div></span><span class=${"amt" + (x.v < 0 ? " pos" : "")}>${fmt(-x.v, true)}</span></button>`)}
        ${m.carry < 0 && html`<div class="row"><span class="grow t2" style="white-space:normal">Les rentrées dépassent les charges : ${fmt(-m.carry)} reportés sur ${MOIS[Number(ymAdd(k, 1).slice(5)) - 1]}.</span></div>`}
        ${!m.items.length && html`<div class="empty">Rien n'est coché pour l'instant.</div>`}</section>
      <p class="help">Pour ajouter un élément : ouvre une échéance du ${accName(j)} ou d'une de ses cartes, une ligne d'un budget du ${accName(j)}, ou une opération ponctuelle, et active « Au prorata des salaires ». Une rentrée cochée réduit le total ; ce qui dépasse est reporté sur le mois suivant. Une opération ponctuelle compte dans le virement qui suit sa date. Le remboursement 50/50 reste à part.</p>
    </main>`;
}
function JointSetup({close}) {
  const p0 = PR() || {}, j = halfJoint(), inc = PR() ? prIncome(ym(today())) : jIncome(ym(today())); /* reprend les revenus de l'ancien partage s'il était réglé */
  const [f, setF] = useState(() => ({from: p0.from || halfFrom() || accList().find(a => a.type === "courant" && a.id !== j)?.id || "", name: p0.name || jPartner()?.name || A().acc[j]?.partner || (halfName() === "Partenaire" ? "" : halfName()), me: amtStr(inc.me) || "", pa: amtStr(inc.partner) || "", since: ym(today()), day: String(p0.day || 1)}));
  const set = (k, v) => setF(o => ({...o, [k]: v}));
  const [err, setErr] = useState("");
  const save = () => {
    const me = calc(f.me), pa = calc(f.pa), day = Math.min(28, Math.max(1, Number(f.day) || 1));
    if (!j) return setErr("Indique d'abord ton compte joint (fiche du compte).");
    if (!f.from || f.from === j) return setErr("Choisis le compte d'où part ton virement.");
    if (!f.name.trim()) return setErr("Indique le prénom.");
    if (!(me >= 0) || !(pa >= 0) || me + pa <= 0) return setErr("Indique les deux salaires nets mensuels.");
    const incomes = (p0.incomes || []).filter(x => x.from < f.since); incomes.push({from: f.since, me, partner: pa});
    Store.put({...S(), k: "set", id: "set_main", prorata: {from: f.from, name: f.name.trim(), day, since: p0.since || ymAdd(ym(today()), 1), incomes}}); close(); toast("Partage au prorata enregistré");
  };
  const stop = () => { Store.put({...S(), k: "set", id: "set_main", prorata: null}); close(); toast("Partage au prorata désactivé"); };
  const r = (calc(f.me) || 0) + (calc(f.pa) || 0) > 0 ? (calc(f.me) || 0) / ((calc(f.me) || 0) + (calc(f.pa) || 0)) : null;
  return html`<${Sheet} title="Compte joint au prorata" close=${close} right=${html`<button class="link" onClick=${save}>Enregistrer</button>`}>
    <p class="help" style="margin-top:0">Compte joint : <b>${j ? accName(j) : "aucun"}</b>. Seules les échéances et enveloppes cochées « Au prorata des salaires » sont partagées.</p>
    <${Field} label="Ton virement part du" id="pr-f"><select id="pr-f" value=${f.from} onChange=${e => set("from", e.target.value)}><option value="">Choisir…</option>${accList().filter(a => a.type === "courant" && a.id !== j).map(a => html`<option value=${a.id}>${a.name}</option>`)}</select></${Field}>
    <${Field} label="Prénom" id="pr-n" help="Nom de sa ligne dans l'échéancier."><input id="pr-n" value=${f.name} onInput=${e => set("name", e.target.value)} placeholder="Prénom" /></${Field}>
    <div class="grid2"><${Field} label="Ton salaire net / mois" id="pr-m"><input id="pr-m" inputmode="decimal" value=${f.me} onInput=${e => set("me", e.target.value)} /></${Field}>
      <${Field} label="Son salaire net / mois" id="pr-p"><input id="pr-p" inputmode="decimal" value=${f.pa} onInput=${e => set("pa", e.target.value)} /></${Field}></div>
    ${r != null && html`<div class="pill ok" style="align-self:flex-start">Toi ${Math.round(r * 100)} % · ${(f.name || "").trim() || "l'autre"} ${100 - Math.round(r * 100)} %</div>`}
    <div class="grid2"><${Field} label="Salaires valables à partir de" id="pr-s" help="Quand un salaire change, indique le mois : les mois d'avant gardent l'ancien prorata."><input id="pr-s" type="month" value=${f.since} onInput=${e => set("since", e.target.value)} /></${Field}>
      <${Field} label="Jour des deux lignes" id="pr-d" help=${PR() ? null : "Les lignes commencent le mois prochain."}><input id="pr-d" type="number" min="1" max="28" inputmode="numeric" value=${f.day} onInput=${e => set("day", e.target.value)} /></${Field}></div>
    ${err && html`<div class="banner" role="alert">${err}</div>`}
    <button class="btn pri" onClick=${save}>Enregistrer</button>
    ${PR() && html`<button class="btn danger" onClick=${stop}>Désactiver le partage au prorata</button>`}
  </${Sheet}>`;
}
function JointTransfer({amount, close}) {
  const j = J(), ex = Object.values(A().sch).find(s => s.jointAuto);
  const [from, setFrom] = useState(ex?.account || accList().find(a => inCash(a) && a.id !== j.acc)?.id), [day, setDay] = useState(ex ? Number(ex.next.slice(8)) : 1), [amt, setAmt] = useState(amtStr(amount));
  const save = () => { const v = calc(amt); if (!(v > 0)) return; const k = ymAdd(ym(today()), 1); const next = `${k}-${pad(Math.min(28, Number(day) || 1))}`;
    Store.put({...(ex || {}), k: "sch", id: ex?.id || uid("sch"), jointAuto: true, account: from, name: "Virement vers " + accName(j.acc), amount: -v, splits: [{to: j.acc, amount: -v}], pay: "virement", freq: {n: 1, u: "m"}, next: ex && ex.next > today() && ex.next.slice(0, 7) === k ? ex.next : next, anchor: Number(next.slice(8)), end: null, left: null, auto: !!ex?.auto, skips: []});
    close(); toast(ex ? "Virement mensuel mis à jour" : "Virement mensuel ajouté à l'échéancier"); };
  return html`<${Sheet} title="Mon virement mensuel" close=${close} right=${html`<button class="link" onClick=${save}>Enregistrer</button>`}>
    <input class="amount-in" inputmode="decimal" value=${amt} onInput=${e => setAmt(e.target.value)} aria-label="Montant du virement" />
    <div class="grid2"><${Field} label="Depuis" id="jt-f"><${AccSelect} id="jt-f" v=${from} set=${setFrom} exclude=${j.acc} /></${Field}><${Field} label="Le" id="jt-d"><input id="jt-d" type="number" min="1" max="28" value=${day} onInput=${e => setDay(e.target.value)} /></${Field}></div>
    <div class="help">Ajouté à l'échéancier vers ${accName(j.acc)}, chaque mois à partir du mois prochain.</div>
    <button class="btn pri" onClick=${save}>Enregistrer</button>
  </${Sheet}>`;
}

/* ============ Clôture du mois ============ */
const closeTarget = () => { const t = today(), pk = ymAdd(ym(t), -1); return Number(t.slice(8)) <= 12 && eom(pk) >= (S().start || "2000-01-01") ? pk : ym(t); };
function monthBilan(k) {
  return memo("bil" + k, () => {
    const accs = accList(true).filter(a => a.type !== "pret" && a.type !== "epargne"), ids = new Set(accs.map(a => a.id));
    let inc = 0, exp = 0; const cats = {};
    for (const t of Object.values(A().tx)) { if (t.st === "annulee" || !t.date.startsWith(k) || !ids.has(t.account)) continue;
      for (const s of t.splits || []) { if (s.noRep) continue; if (s.to && !s.cat) { if (A().acc[s.to]?.type === "pret") { exp -= s.amount; cats.__loan = (cats.__loan || 0) - s.amount; } continue; } if (isMove(s)) continue;
        if (s.amount > 0 && !s.refund) inc += s.amount; else { exp -= s.amount; const c = catTop(s.cat) || "none"; cats[c] = (cats[c] || 0) - s.amount; } } }
    const nw = d => r2(accList(true).filter(inTotal).reduce((s, a) => s + balance(a.id, {upTo: d}), 0));
    return {inc: r2(inc), exp: r2(exp), net: r2(inc - exp), cats, nwEnd: nw(eom(k)), nwStart: nw(addDays(k + "-01", -1))};
  });
}
function MonthClose({k: k0}) {
  const [k, setK] = useState(k0 || closeTarget()), [step, setStep] = useState(0);
  const E = eom(k), pk = ymAdd(k, -1), closed = (S().closed || {})[k];
  const due = dueNow().filter(o => o.date <= E);
  const stmAccs = accList().filter(a => ["courant", "epargne"].includes(a.type) && (idx()[a.id] || []).length);
  const stmLate = stmAccs.filter(a => !a.lastStatement || a.lastStatement.date < E);
  const uncat = Object.values(A().tx).filter(t => t.st !== "annulee" && t.date.startsWith(k) && (t.splits || []).some(s => !s.cat && !s.to));
  const lines = budgets().flatMap(b => linesOf(b.id).filter(l => !l.income).map(l => { const p = periodAt(l, E); if (!p || p[1] > E) return null; const bud = lineBudget(l, p[0]), act = lineActual(l, p[0], p[1]); return {l, b, p, bud, act, rest: r2(bud - act)}; }).filter(Boolean)).sort((a, b) => a.rest - b.rest);
  const bil = monthBilan(k), prev = monthBilan(pk);
  const catRows = Object.entries(bil.cats).map(([c, v]) => ({c, v: r2(v), d: r2(v - (prev.cats[c] || 0))})).sort((a, b) => b.v - a.v);
  const steps = [
    ["Échéances", due.length === 0], ["Relevés", stmLate.length === 0], ["Catégories", uncat.length === 0], ["Budgets", true], ["Bilan", !!closed]];
  const Nav = () => html`<div class="btns" style="margin-top:4px">${step > 0 && html`<button class="btn" onClick=${() => setStep(step - 1)}>Retour</button>`}${step < 4 && html`<button class="btn pri" onClick=${() => setStep(step + 1)}>${steps[step][1] ? "Étape suivante" : "Passer cette étape"}</button>`}</div>`;
  return html`<${Top} title=${"Bilan de " + MOIS[Number(k.slice(5)) - 1]} sub=${closed ? "Terminé le " + dayShort(closed) : "5 étapes pour finir le mois au propre"} back />
    <main class="scr">
      <div class="mnav"><button class="ibtn plain" aria-label="Mois précédent" onClick=${() => { setK(ymAdd(k, -1)); setStep(0); }}><${Ic} n="back" /></button><strong>${monthLabel(k)}</strong><button class="ibtn plain" aria-label="Mois suivant" disabled=${k >= ym(today())} onClick=${() => { setK(ymAdd(k, 1)); setStep(0); }} style="transform:scaleX(-1)"><${Ic} n="back" /></button></div>
      <div style="display:flex;gap:6px">${steps.map(([l, ok], i) => html`<button onClick=${() => setStep(i)} style=${`flex:1;border:0;background:none;padding:0;display:flex;flex-direction:column;gap:5px;align-items:center;font-size:11.5px;font-weight:700;color:${i === step ? "var(--accent)" : "var(--muted)"}`}><span style=${`height:6px;width:100%;border-radius:9px;background:${ok ? "var(--pos)" : i === step ? "var(--accent)" : "var(--line)"}`}></span>${ok ? "✓ " : ""}${l}</button>`)}</div>

      ${step === 0 && html`<section class="card pad"><div class="sec-h" style="margin:0 0 6px"><h2>1. Échéances du mois</h2></div>
        ${due.length ? html`<p class="help" style="margin:0 0 10px">${due.length} échéance${due.length > 1 ? "s" : ""} prévue${due.length > 1 ? "s" : ""} jusqu'au ${dayShort(E)} pas encore validée${due.length > 1 ? "s" : ""}. Vérifie les montants sur ton relevé.</p>
          <div class="card" style="box-shadow:none;border:1px solid var(--line)">${due.map(o => html`<div class="row"><span class="datebox"><b>${Number(o.date.slice(8))}</b>${monthShort(o.date)}</span><button class="grow" style="background:none;border:0;padding:0;text-align:left;min-width:0" onClick=${() => SHEET.open({type: "op", kind: "tx", occ: o})}><div class="t1">${o.name}</div><div class="t2">${accName(o.account)} · ${fmt(o.amount, true)}</div></button><button class="btn sm pri" onClick=${() => validateOcc(o)}>Valider</button></div>`)}</div>
          <button class="btn" style="margin-top:10px;width:100%" onClick=${async () => { for (const o of due) { validateOcc(o); await sleep(80); } toast("Échéances validées"); }}>Tout valider tel quel</button>`
        : html`<div class="empty"><b>✅ Rien en attente</b>Toutes les échéances du mois sont validées.</div>`}</section>`}

      ${step === 1 && html`<section class="card pad"><div class="sec-h" style="margin:0 0 6px"><h2>2. Relevés bancaires</h2></div>
        <p class="help" style="margin:0 0 10px">Pointe chaque compte avec le relevé de fin de mois de ta banque, puis verrouille-le.</p>
        <div class="card" style="box-shadow:none;border:1px solid var(--line)">${stmAccs.map(a => { const ok = a.lastStatement && a.lastStatement.date >= E; return html`<div class="row"><${AccIcon} a=${a} sm /><span class="grow"><div class="t1">${a.name}</div><div class="t2">${a.lastStatement ? "dernier relevé le " + dayShort(a.lastStatement.date) : "jamais pointé"}</div></span>${ok ? html`<span class="pill ok">✓ à jour</span>` : html`<button class="btn sm pri" onClick=${() => SHEET.open({type: "reconcile", id: a.id})}>Pointer</button>`}</div>`; })}</div></section>`}

      ${step === 2 && html`<section class="card pad"><div class="sec-h" style="margin:0 0 6px"><h2>3. Opérations sans catégorie</h2></div>
        ${uncat.length ? html`<p class="help" style="margin:0 0 10px">${uncat.length} opération${uncat.length > 1 ? "s" : ""} de ${MOIS[Number(k.slice(5)) - 1]} sans catégorie : elles faussent les budgets et le bilan.</p>
          <div class="btns"><button class="btn pri" onClick=${() => SHEET.open({type: "claudeCat", ids: uncat.map(t => t.id)})} hidden=${STANDALONE}>✨ Ranger avec Claude</button><button class="btn" onClick=${() => Store.bulk(categorizeLikePrevious(uncat)).then(() => toast("Catégorisées d'après les précédentes"))}>D'après les précédentes</button></div>
          <div class="card" style="box-shadow:none;border:1px solid var(--line);margin-top:10px">${uncat.slice(0, 30).map(t => html`<${TxRow} t=${t} showAcc />`)}</div>`
        : html`<div class="empty"><b>✅ Tout est rangé</b>Chaque opération du mois a sa catégorie.</div>`}</section>`}

      ${step === 3 && html`<section class="card pad"><div class="sec-h" style="margin:0 0 6px"><h2>4. Budgets</h2></div>
        ${lines.length ? html`<p class="help" style="margin:0 0 10px">${lines.filter(x => x.rest < 0).length ? lines.filter(x => x.rest < 0).length + " ligne" + (lines.filter(x => x.rest < 0).length > 1 ? "s dépassées" : " dépassée") + "." : "Aucun dépassement."} Les lignes avec report transfèrent leur reste sur le mois suivant.</p>
          <div class="card" style="box-shadow:none;border:1px solid var(--line)">${lines.map(x => html`<button class="row" onClick=${() => NAV.push({v: "line", id: x.l.id})}><${CatIcon} id=${x.l.cat === "__other__" ? null : x.l.cat} sm /><span class="grow"><div class="t1">${lineName(x.l)}</div><div class="t2">${fmt0(x.act)} sur ${fmt0(x.bud)}${x.l.carry ? " · report " + fmt(x.rest, true) : ""}</div></span><span class=${"pill " + (x.rest < 0 ? "bad" : "ok")}>${x.rest < 0 ? "−" + fmt0(-x.rest) : "+" + fmt0(x.rest)}</span></button>`)}</div>`
        : html`<div class="empty">Aucune ligne de budget ne se termine ce mois-ci.</div>`}</section>`}

      ${step === 4 && html`
        <section class="hero"><div class="lbl">Bilan de ${monthLabel(k)}</div><div class="big">${fmt(bil.net, true)}</div>
          <div class="hint">${bil.net >= 0 ? "mis de côté" : "dépensé de plus que gagné"} sur tes comptes du quotidien et tes cartes.</div>
          <div class="brk"><span>Revenus</span><span class="v">${fmt(bil.inc)}</span><span>Dépenses</span><span class="v">${fmt(-bil.exp)}</span><span>vs ${MOIS[Number(pk.slice(5)) - 1]}</span><span class="v">${fmt(bil.net - prev.net, true)}</span><span>Patrimoine net</span><span class="v">${fmt(bil.nwEnd - bil.nwStart, true)}</span></div></section>
        <section class="card pad"><div class="sec-h" style="margin:0 0 10px"><h2>Par catégorie</h2><span class="muted" style="font-size:13px">écart vs ${MOISC[Number(pk.slice(5)) - 1]}</span></div>
          <div style="display:flex;flex-direction:column;gap:10px">${catRows.slice(0, 8).map(c => html`<div style="display:flex;align-items:center;gap:10px">${c.c === "__loan" ? html`<span class="ic sm" style="background:var(--surface2)">🏠</span>` : html`<${CatIcon} id=${c.c === "none" ? null : c.c} sm />`}<span class="grow t1" style="font-size:14.5px">${c.c === "__loan" ? "prêt (capital)" : c.c === "none" ? "sans catégorie" : catName(c.c)}</span><span class="amt" style="font-size:14.5px">${fmt(c.v)}<small class=${c.d > 0 ? "bad" : "pos"}>${fmt(c.d, true)}</small></span></div>`)}</div></section>
        ${lines.filter(x => x.rest < 0).length > 0 && html`<div class="banner"><span>🎯</span><span class="grow">Dépassements : ${lines.filter(x => x.rest < 0).map(x => lineName(x.l) + " (" + fmt0(-x.rest) + ")").join(", ")}.</span></div>`}
        ${closed ? html`<div class="banner" style="background:color-mix(in srgb,var(--pos) 14%,var(--surface))"><span>✅</span><span class="grow">Mois terminé le ${dayShort(closed)}.</span></div>`
          : html`<button class="btn pri" onClick=${() => { Store.put({...S(), k: "set", id: "set_main", closed: {...(S().closed || {}), [k]: today()}}); toast(monthLabel(k) + " terminé"); }}>Terminer ${monthLabel(k)}</button>`}`}
      <${Nav} />
    </main>`;
}

/* ============ Simuler (v104) : la page (maquette A « un compte à la fois » + « Trouver », validée le 5 déc. 2026) ============
   En haut tes scénarios ; la réponse (« Ça passe » / « Ça ne passe pas ») ; la courbe d'un compte, en vrai et avec tes hypothèses ;
   le solde final de chaque compte ; tes hypothèses (+ ajouter, − retirer, ↕ changer) ; Enregistrer / Effacer. */
const SIMPG = {add: null};
const simCash = () => accList().filter(a => a.type !== "pret" && a.type !== "carte");
const monYY = d => P(d).toLocaleDateString("fr-FR", {month: "short", year: "2-digit"});
const simPerL = l => { const n = Number(l.dur?.n) || 1; return l.dur?.u === "m" && n === 1 ? "par mois" : (l.dur?.u === "m" && n === 12) || (l.dur?.u === "y" && n === 1) ? "par an" : "par période"; };
const simNow = l => { const p = periodAt(l, today()); return baseAmt(l, p ? p[0] : ym(today()) + "-01"); };
function simHypInfo(h) {
  const st = simStale(h), pr = h.prorata ? " · au prorata" : "";
  if (h.t === "add" && h.to) return {sy: "⇄", fam: "sky", title: h.name || "Virement", sub: fmt0(Math.abs(h.amount)) + (h.every === "once" ? " une fois, le " : h.every === "y" ? " chaque année dès le " : " chaque mois dès le ") + dayY(h.date) + " · de " + accName(h.acc) + " vers " + accName(h.to), v: Math.abs(h.amount), vs: false, st};
  if (h.t === "add") return {sy: h.amount < 0 ? "−" : "+", fam: h.amount < 0 ? "rose" : "mint", title: h.name || "Hypothèse", sub: fmt(h.amount, true) + (h.every === "once" ? " une fois, le " : h.every === "y" ? " chaque année dès le " : " chaque mois dès le ") + dayY(h.date) + " · " + (h.card && Store.d.acc[h.card] ? Store.d.acc[h.card].name + ", débitée sur " : "") + accName(h.acc) + pr, v: h.amount, vs: true, st};
  if (h.t === "credit") { const n = Math.round((Number(h.years) || 0) * 12), m = loanMonthly(h.capital, h.rate, n) + (Number(h.ins) || 0);
    return {sy: "%", fam: "lilac", title: h.name || "Crédit", sub: fmt0(h.capital) + " · " + amtStr(Number(h.rate) || 0) + " % · " + h.years + " ans → " + fmt(-m, true) + " par mois dès le " + dayY(h.date) + " · " + accName(h.acc) + pr, v: -m, vs: true, st}; }
  if (h.t === "bud") return {sy: "◎", fam: "butter", title: "Budget " + (h.name || ""), sub: fmt0(h.amount) + (h.per === "y" ? " par an" : " par mois") + " dès " + MOIS[Number(h.date.slice(5, 7)) - 1] + " · " + accName(h.acc) + pr, v: -Math.abs(h.amount), vs: true, st};
  if (h.t === "pr") return {sy: "⚖", fam: "peach", title: "Salaires du prorata", sub: "dès " + MOIS[Number(h.from.slice(5, 7)) - 1] + " " + h.from.slice(0, 4) + " : toi " + fmt0(h.me) + ", " + (PR()?.name || "l'autre personne") + " " + fmt0(h.partner), v: null, st};
  if (h.t === "add") return {sy: "+", fam: "mint", title: h.name || "Hypothèse", sub: fmt(h.amount, true) + (h.every === "once" ? " une fois, le " : h.every === "y" ? " chaque année dès le " : " chaque mois dès le ") + dayY(h.date) + " · " + accName(h.acc), st};
  if (h.k === "loan") { const l = Store.d.acc[h.id], L = l?.loan, nm = l ? "Échéance " + l.name : "Prêt supprimé";
    if (h.t === "del") return {sy: "−", fam: "rose", v: L ? loanPay(L) : null, vs: true, title: nm, sub: (L ? fmt(-loanPay(L), true) + " · " : "") + "arrêtée" + (h.from && h.from > today() ? " dès le " + dayY(h.from) : "") + (L ? " · " + accName(L.from) : ""), st};
    return {sy: "↕", fam: "peach", v: h.amount, vs: true, title: nm, sub: (h.was != null ? fmt(h.was, true) + " → " : "") + fmt(h.amount, true) + (h.from && h.from > today() ? " dès le " + dayY(h.from) : "") + (L ? " · " + accName(L.from) : ""), st}; }
  if ((h.k || "sch") === "sch") { const r = Store.d.sch[h.id];
    if (h.t === "del") return {sy: "−", fam: "rose", v: r ? -r.amount : null, vs: true, title: r ? r.name : "Échéance supprimée", sub: (r ? fmt(r.amount, true) + " · " : "") + "retirée" + (h.from && h.from > today() ? " dès le " + dayY(h.from) : "") + (r ? " · " + accName(r.account) : ""), st};
    return {sy: "↕", fam: "peach", v: h.amount, vs: true, title: r ? r.name : "Échéance supprimée", sub: (h.was != null ? fmt(h.was, true) + " → " : "") + fmt(h.amount, true) + (h.from && r && h.from > r.next ? " dès le " + dayY(h.from) : "") + (r ? " · " + accName(r.account) : ""), st}; }
  const l = Store.d.bud[h.id] ? normLine(Store.d.bud[h.id]) : null, b = l && Store.d.bdg[l.budget];
  return {sy: "↕", fam: "peach", v: -Math.abs(h.amount), vs: true, title: l ? "Budget " + lineName(l) + (b && linesOf(b.id).length > 1 ? " · " + b.name : "") : "Budget supprimé", sub: (h.was != null ? fmt0(h.was) + " → " : "") + fmt0(h.amount) + (l ? " " + simPerL(l) : "") + (h.from ? " dès " + MOIS[Number(h.from.slice(5, 7)) - 1] : ""), st};
}
function SimChart({real, sim, fam, lim}) {
  const W = 340, H = 170, n = sim.length; if (n < 2) return null;
  const st = Math.max(1, Math.round(n / 90)), idx = []; for (let i = 0; i < n; i += st) idx.push(i); if (idx[idx.length - 1] !== n - 1) idx.push(n - 1);
  const vs = [...idx.map(i => sim[i][1]), ...idx.map(i => real[i]?.[1] ?? sim[i][1])];
  let mn = Math.min(...vs), mx = Math.max(...vs); if (lim != null && lim > mn && lim < mx + (mx - mn)) { mn = Math.min(mn, lim); mx = Math.max(mx, lim); }
  if (mn > 0 && mn < mx * .25) mn = 0; const pd = (mx - mn) * .1 || 100; mn -= pd; mx += pd;
  const X = j => j * W / (idx.length - 1), Y = v => 10 + (H - 20) * (1 - (v - mn) / (mx - mn)), pi = "var(--pi-" + fam + ")";
  const lo = sim.reduce((b, p, i) => p[1] < sim[b][1] ? i : b, 0), lj = idx.findIndex(i => i >= lo);
  return html`<svg viewBox=${`0 0 ${W} ${H}`} role="img" aria-label=${"Solde sur la période, en vrai et avec tes hypothèses ; au plus bas " + fmt0(sim[lo][1]) + " le " + dayY(sim[lo][0])} style="width:100%;height:auto;display:block">
    ${mn < 0 && html`<rect x="0" y=${Y(0)} width=${W} height=${Math.max(0, H - Y(0))} fill="var(--neg)" opacity=".12" /><line x1="0" x2=${W} y1=${Y(0)} y2=${Y(0)} stroke="var(--neg)" stroke-width="1.2" opacity=".6" />`}
    ${lim != null && lim > mn && lim < mx && html`<line x1="0" x2=${W} y1=${Y(lim)} y2=${Y(lim)} stroke=${pi} stroke-opacity=".55" stroke-width="1.5" stroke-dasharray="4 4" /><text x=${W - 4} y=${Y(lim) - 6} font-size="11" text-anchor="end" fill=${pi} font-weight="700">alerte ${fmt0(lim)}</text>`}
    <path d=${smoothPath(idx.map((i, j) => [X(j), Y(real[i]?.[1] ?? sim[i][1])]))} fill="none" stroke=${pi} stroke-opacity=".45" stroke-width="2" stroke-dasharray="5 5" />
    <path d=${smoothPath(idx.map((i, j) => [X(j), Y(sim[i][1])]))} fill="none" stroke=${pi} stroke-width="3.5" stroke-linecap="round" />
    <circle cx=${X(lj)} cy=${Y(sim[idx[lj]][1])} r="6" fill=${pi} stroke=${"var(--p-" + fam + ")"} stroke-width="3" />
  </svg>`;
}
let SIM_RES = {key: null, r: null};
/* Étape 1 (v107, maquette A validée le 5 déc. 2026) : Simuler colle d'abord à ta compta. Sans hypothèse, chaque compte montre la même
   courbe que Prévisions (même calcul : soldes validés, opérations créées et prévues, échéancier, budgets, prêts), graduée.
   Les hypothèses (moteur simResult, déjà prêt) reviennent à l'étape 2 ; tes scénarios enregistrés restent, sans rien appliquer. */
const SIM_SPANS = [3, 6, 12, 24, 36];
/* graduations « rondes » d'un axe (0, 500, 1 000… ou 0, 2 k€, 4 k€…) */
function niceTicks(mn, mx, n = 4) {
  if (mx - mn < 1) { mn -= 50; mx += 50; }
  const raw = (mx - mn) / n, mag = Math.pow(10, Math.floor(Math.log10(raw))), step = [1, 2, 2.5, 5, 10].map(x => x * mag).find(x => x >= raw) || 10 * mag;
  const lo = Math.floor(mn / step) * step, hi = Math.ceil(mx / step) * step, out = [];
  for (let v = lo; v <= hi + step / 1e6; v += step) out.push(Math.round(v * 100) / 100);
  return out;
}
const tickLab = v => Math.abs(v) >= 1000 ? (Math.round(v / 100) / 10).toLocaleString("fr-FR") + " k€" : Math.round(v).toLocaleString("fr-FR") + " €";
function SimAxisChart({ser, pts, fam, months, daily, cser, cpts}) {
  const [pick, setPick] = useState(null);
  const P = daily ? ser : pts, n = P.length; if (n < 2) return null;
  const C = (daily ? cser : cpts) || null;
  const W = 340, H = 210, L = 50, R = 10, T = 12, B = 24, w = W - L - R, h = H - T - B;
  const vals = P.map(p => p[1]), all = C ? [...vals, ...C.map(p => p[1])] : vals, mn0 = Math.min(...vals), mnA = Math.min(...all), mx0 = Math.max(...all);
  const ticks = niceTicks(mnA > 0 && mnA < mx0 * .35 ? 0 : mnA, mx0), lo = ticks[0], hi = ticks[ticks.length - 1];
  const X = i => L + (n === 1 ? w / 2 : i * w / (n - 1)), Y = v => T + h * (1 - (v - lo) / (hi - lo));
  const pi = "var(--pi-" + fam + ")";
  const st = daily ? Math.max(1, Math.floor(n / 120)) : 1, idx = []; for (let i = 0; i < n; i += st) idx.push(i); if (idx[idx.length - 1] !== n - 1) idx.push(n - 1);
  const line = idx.map((i, k) => (k ? "L" : "M") + X(i).toFixed(1) + "," + Y(P[i][1]).toFixed(1)).join(" ");
  const base = Y(lo < 0 && hi > 0 ? 0 : lo);
  const area = line + ` L${X(n - 1).toFixed(1)},${base.toFixed(1)} L${X(0).toFixed(1)},${base.toFixed(1)} Z`;
  /* repères en bas : en points, une étiquette sur 1, 2, 3 ou 6 ; jour par jour, le 1er des mois */
  const lab = d => MOIS_C[Number(d.slice(5, 7)) - 1] + (d.slice(5, 7) === "01" ? " " + d.slice(2, 4) : "");
  const marks = [];
  if (!daily) { const ev = n <= 6 ? 1 : n <= 12 ? 2 : n <= 24 ? 4 : 6; for (let i = 0; i < n; i += ev) marks.push(i); }
  else { const ev = months <= 6 ? 1 : months <= 12 ? 2 : months <= 24 ? 4 : 6; P.forEach((p, i) => { if (p[0].slice(8) === "01" && (Number(p[0].slice(0, 4)) * 12 + Number(p[0].slice(5, 7))) % ev === 0) marks.push(i); }); }
  const lowI = vals.indexOf(mn0), sel = pick;
  const onPick = e => { const r = e.currentTarget.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * W; setPick(Math.max(0, Math.min(n - 1, Math.round((x - L) / w * (n - 1))))); };
  return html`<div style="position:relative">
    <svg viewBox=${`0 0 ${W} ${H}`} role="img" aria-label=${(daily ? "Solde de chaque jour" : "Solde à chaque date d'arrêt") + " : de " + fmt0(P[0][1]) + " à " + fmt0(P[n - 1][1]) + ", au plus bas " + fmt0(mn0) + " le " + dayY(P[lowI][0])} style="width:100%;height:auto;display:block;touch-action:pan-y" onClick=${onPick}>
      ${ticks.map(v => html`<line x1=${L} x2=${W - R} y1=${Y(v)} y2=${Y(v)} stroke=${v === 0 ? "var(--ink)" : "var(--line)"} stroke-opacity=${v === 0 ? ".55" : "1"} stroke-width=${v === 0 ? 1.5 : 1} /><text x=${L - 8} y=${Y(v) + 4} font-size="11" text-anchor="end" fill="var(--muted)">${tickLab(v)}</text>`)}
      ${marks.map(i => html`<line x1=${X(i)} x2=${X(i)} y1=${T + h} y2=${T + h + 4} stroke="var(--muted)" /><text x=${X(i)} y=${H - 6} font-size="11" text-anchor="middle" fill="var(--muted)">${lab(P[i][0])}</text>`)}
      <path d=${area} fill=${pi} opacity=".13" />
      ${C && C.length === n && html`<path d=${idx.map((i, k) => (k ? "L" : "M") + X(i).toFixed(1) + "," + Y(C[i][1]).toFixed(1)).join(" ")} fill="none" stroke="var(--muted)" stroke-width="2" stroke-dasharray="5 5" />`}
      <path d=${line} fill="none" stroke=${pi} stroke-width="3" stroke-linejoin="round" stroke-linecap="round" />
      ${!daily && P.map((p, i) => html`<circle cx=${X(i)} cy=${Y(p[1])} r=${n > 18 ? 2.5 : 3.5} fill=${p[1] < 0 ? "var(--neg)" : pi} />`)}
      <circle cx=${X(lowI)} cy=${Y(mn0)} r="5" fill="var(--surface)" stroke=${mn0 < 0 ? "var(--neg)" : pi} stroke-width="2.5" />
      ${sel != null && html`<line x1=${X(sel)} x2=${X(sel)} y1=${T} y2=${T + h} stroke=${pi} stroke-dasharray="3 3" /><circle cx=${X(sel)} cy=${Y(P[sel][1])} r="5.5" fill=${pi} />`}
    </svg>
    ${sel != null && html`<div role="status" style="position:absolute;top:0;left:58px;right:8px;background:var(--surface);border-radius:10px;padding:4px 10px;font-size:13px;font-weight:700;box-shadow:0 2px 10px rgba(0,0,0,.12)">${dayY(P[sel][0])} : ${fmt0(P[sel][1])}${C && C[sel] && Math.abs(C[sel][1] - P[sel][1]) > 0.5 ? html` <span class="muted" style="font-weight:600">(compta : ${fmt0(C[sel][1])})</span>` : ""}</div>`}
  </div>`;
}
/* jour d'arrêt d'un compte, comme ses Prévisions : la veille de son jour de début de période (ex. 25 → le 24) ; 0 = fin du mois */
const simStopDay = a => { const r = Math.min(31, Math.max(1, Number(a?.resetDay) || 1)); return r === 1 ? 0 : r - 1; };
/* les points de Simuler : exactement ceux de Prévisions si le jour d'arrêt est le même ; sinon, la même règle avec ton jour */
const simPoints = (a, months, day) => prevPoints(day === simStopDay(a) ? a : {...a, resetDay: day === 0 ? 1 : day + 1, restEnd: null}, months);
/* la série jour par jour d'un compte (même fonction que Prévisions) */
const simSeries = (id, months) => { const t = today(); return dailySeries([id], t, addMonths(t, months)).filter(p => p[0] >= t); };
/* Étape 2 (v109, maquette B « l'échéancier en miroir », validée le 5 déc. 2026) : sous la courbe, l'échéancier et les budgets du compte
   tels qu'ils seraient dans la simulation ; touche une ligne pour la modifier (montant, date, fréquence, compte, prorata) ou l'enlever ;
   + Ajouter. Tes changements restent des hypothèses (moteur simBuild) : ta compta ne bouge jamais. */
const SIMED = {get: null, set: null};
/* v113 : « Et si… » dans Prévisions. Les changements essayés restent en mémoire sur l'appareil, jamais dans ta compta ;
   Prévisions les calcule dans une vue (simView), avec le même calcul que d'habitude (prevPoints). */
const ETSI = {h: (() => { try { const x = JSON.parse(localStorage.getItem("pecule-etsi") || "[]"); return Array.isArray(x) ? x : []; } catch (e) { return []; } })(), ls: new Set()};
const etsiSet = f => { ETSI.h = f(ETSI.h); try { localStorage.setItem("pecule-etsi", JSON.stringify(ETSI.h)); } catch (e) {} ETSI.ls.forEach(g => g(x => x + 1)); };
function useEtsi() { const [, f] = useState(0); useEffect(() => { ETSI.ls.add(f); return () => ETSI.ls.delete(f); }, []); return ETSI.h.filter(h => simStale(h) !== "gone"); }
/* une ligne de « Tes changements » : nom, étiquette, détail, et la feuille qui le modifie */
function etsiRow(h) {
  const t = today();
  if ((h.k || "sch") === "sch" && (h.t === "chg" || h.t === "del")) { const r = Store.d.sch[h.id]; if (!r) return null;
    return {name: r.name, tag: h.t === "del" ? ["enlevée", "del"] : ["modifiée", ""], edit: {kind: "sch", id: h.id},
      d: h.t === "del" ? fmt(Math.abs(r.amount)) + " · " + simFreqTxt(r) + (h.from ? " · dès le " + dayShort(h.from) : "") + " · " + accName(r.account)
        : fmt(Math.abs(h.amount)) + " au lieu de " + fmt(Math.abs(r.amount)) + ", dès le " + dayShort(h.from || r.next) + " · " + accName(h.acc || r.account)}; }
  if (h.k === "bud" && (h.t === "chg" || h.t === "del")) { const r0 = Store.d.bud[h.id]; if (!r0) return null; const r = normLine(r0), b = Store.d.bdg[r.budget];
    return {name: "Budget " + (b && b.name !== lineName(r) ? b.name + " › " : "") + lineName(r), tag: h.t === "del" ? ["enlevé", "del"] : ["modifié", ""], edit: {kind: "bud", id: h.id},
      d: h.t === "del" ? fmt0(simNow(r)) + " " + simPerL(r) + (h.from ? " · dès le " + dayShort(h.from) : "") : fmt0(h.amount) + " au lieu de " + fmt0(simNow(r)) + " " + simPerL(r) + ", dès le " + dayShort(h.from || t)}; }
  if (h.t === "add") return {name: h.name, tag: ["ajoutée", "add"], edit: {kind: "addsch", hid: h.hid},
    d: fmt(h.amount, true) + " · " + ({once: "une fois", m: "chaque mois", q: "chaque trimestre", y: "chaque année"}[h.every] || "") + " · dès le " + dayShort(h.date) + " · " + accName(h.acc)};
  if (h.t === "bud") return {name: "Budget " + h.name, tag: ["ajouté", "add"], edit: {kind: "addbud", hid: h.hid}, d: fmt0(h.amount) + (h.per === "y" ? " par an" : " par mois") + " · dès le " + dayShort(h.date) + " · " + accName(h.acc)};
  return null;
}
/* « Et si… » : choisir une échéance ou un budget à changer (ceux du compte affiché d'abord) */
function EtsiPick({acc, close}) {
  const t = today(), [k, setK] = useState("sch"), [q, setQ] = useState(""), m = x => !q || norm(x).includes(norm(q));
  const go = o => { close(); SHEET.open({type: "simedit", acc, ...o}); };
  const schs = Object.values(Store.d.sch).filter(x => simActive(x, t) && !x.prAuto && m(x.name)).sort((x, y) => (simInv(y, acc) - simInv(x, acc)) || x.name.localeCompare(y.name));
  const buds = budgets().flatMap(b => linesOf(b.id).filter(l => !l.income && (!l.end || l.end >= t)).map(l => ({l, b}))).filter(x => m(x.b.name + " " + lineName(x.l)))
    .sort((x, y) => (simBudAcc(y.b, acc) - simBudAcc(x.b, acc)) || x.b.name.localeCompare(y.b.name));
  return html`<${Sheet} title="Et si…" close=${close}>
    <div class="simseg" role="group" aria-label="Quoi changer"><button class=${k === "sch" ? "on" : ""} onClick=${() => setK("sch")}>Une échéance</button><button class=${k === "bud" ? "on" : ""} onClick=${() => setK("bud")}>Un budget</button></div>
    <${Field} label="Chercher" id="ep-q"><input id="ep-q" value=${q} placeholder=${k === "sch" ? "Ex. : loyer, Fondation…" : "Ex. : vacances, courses…"} onInput=${e => setQ(e.target.value)} /></${Field}>
    <div class="card">${k === "sch" ? schs.map(x => html`<button class="row" key=${x.id} onClick=${() => go({kind: "sch", id: x.id})}><span class="grow" style="min-width:0"><div class="t1">${x.name}</div><div class="t2">${fmt(x.amount, true)} · ${simFreqTxt(x)} · ${accName(x.account)}${x.prorata ? " · au prorata" : ""}</div></span><span class="muted">›</span></button>`)
      : buds.map(({l, b}) => html`<button class="row" key=${l.id} onClick=${() => go({kind: "bud", id: l.id})}><span class="grow" style="min-width:0"><div class="t1">${b.name !== lineName(l) ? b.name + " › " : ""}${lineName(l)}</div><div class="t2">${fmt0(simNow(l))} ${simPerL(l)} · ${bAccLabel(b)}</div></span><span class="muted">›</span></button>`)}
      ${(k === "sch" ? schs : buds).length === 0 && html`<div class="empty">Rien ne correspond.</div>`}</div>
    <button class="link" style="align-self:center" onClick=${() => go({kind: k === "sch" ? "newsch" : "newbud"})}>${k === "sch" ? "+ Nouvelle échéance" : "+ Nouveau budget"}</button>
  </${Sheet}>`;
}
const simActive = (x, t) => !x.paused && x.next && (!x.end || x.end >= t) && !(x.left != null && x.left <= 0);
const simInv = (x, id) => x.account === id || (x.splits || []).some(sp => sp.to === id);
const simFreqTxt = x => x.left === 1 ? "une fois" : freqLabel(x.freq).toLowerCase();
const simBudAcc = (b, id) => { const ba = bAccs(b); return !ba.length || ba.includes(id); };
function simShare(hyps, v) {
  if (!v || !prOn()) return null;
  const t = today(), start = hyps.reduce((m, h) => { const d = h.from || h.date || t; return d > m ? d : m; }, t), k = ym(start);
  const a = prMonth(k), b = withView(v, "sh" + simKey(hyps), () => prMonth(k));
  return Math.abs(b.mine - a.mine) > 0.5 || Math.abs(b.hers - a.hers) > 0.5 ? {k, me: r2(b.mine - a.mine), her: r2(b.hers - a.hers)} : null;
}
function SimPage() {
  const accs = simCash(), m0 = Number(S().prevSpan), def = SIM_SPANS.includes(m0) ? m0 : 12, t = today(), list = sims();
  const [accSel, setAcc] = useState(() => mainAcc() && accs.some(a => a.id === mainAcc()) ? mainAcc() : accs[0]?.id);
  const [months, setMonths] = useState(def), [days, setDays] = useState({}), [daily, setDaily] = useState(false), [tab, setTab] = useState("sch");
  const [cur, setCur] = useState(null), [hyps, setHyps] = useState([]), [naming, setNaming] = useState(null);
  SIMED.get = () => hyps; SIMED.set = f => setHyps(h => f(h));
  const saved = cur ? Store.d.sim?.[cur] : null, dirty = saved ? JSON.stringify(simHyps(saved)) !== JSON.stringify(hyps) : hyps.length > 0;
  const openSc = id => { const go = () => { setCur(id); setHyps(id ? simHyps(Store.d.sim[id]).slice() : []); setNaming(null); };
    if (dirty) confirmIt("Laisser tes changements ?", "Ils ne sont pas enregistrés.", "Laisser", go); else go(); };
  const save = name => { const nm = (name ?? saved?.name ?? "").trim() || "Scénario";
    const doc = {...(saved || {k: "sim", id: uid("sim"), created: nowLocal(), color: SIM_COLORS[list.length % SIM_COLORS.length][0]}), name: nm, hyps, at: nowLocal()}; delete doc.ops;
    Store.put(doc); setCur(doc.id); setNaming(null); toast("Scénario enregistré"); };
  const v = hyps.length ? simView(hyps) : null, vk = "sv" + simKey(hyps), inV = f => v ? withView(v, vk, f) : f();
  const sel = accs.some(a => a.id === accSel) ? accSel : accs[0]?.id, a = sel ? A().acc[sel] : null, fam = a ? accFam(a) : "lilac";
  const day = a ? (days[a.id] ?? simStopDay(a)) : 0, same = a && day === simStopDay(a);
  const rv = a ? simPoints(a, months, day) : {out: [], now: null, ser: []}, sv = a ? (v ? inV(() => simPoints(A().acc[a.id], months, day)) : rv) : rv;
  const cut = arr => arr.filter(p => p[0] <= (sv.out[sv.out.length - 1]?.[0] || p[0]));
  const pts = sv.out, ser = cut(sv.ser), P = daily ? ser : pts, C = v ? (daily ? cut(rv.ser) : rv.out) : null;
  const vals = P.map(p => p[1]), lowV = vals.length ? Math.min(...vals) : 0, lowP = P[vals.indexOf(lowV)], last = P[P.length - 1], cl = C && C[C.length - 1];
  /* un compte qui passe sous zéro avec tes changements (et pas dans ta compta) */
  const negOf = id => { if (!v) return null; const ac = A().acc[id], d = days[id] ?? simStopDay(ac), r0 = simPoints(ac, months, d).out, s0 = inV(() => simPoints(A().acc[id], months, d)).out;
    const i = s0.findIndex((p, k) => p[1] < -0.004 && !(r0[k] && r0[k][1] < -0.004)); return i < 0 ? null : s0[i]; };
  const negs = v ? accs.map(x => ({x, p: negOf(x.id)})).filter(o => o.p) : [];
  const dayL = d => d === 0 ? "fin du mois" : "le " + (d === 1 ? "1er" : d);
  const share = simShare(hyps, v);
  /* ---- l'échéancier du compte, tel qu'il serait dans la simulation ---- */
  const hOf = id => hyps.find(h => (h.k || "sch") === "sch" && h.id === id && (h.t === "chg" || h.t === "del"));
  const VS = v ? v.sch : Store.d.sch;
  const schRows = !a ? [] : (() => {
    const rows = [];
    for (const x of Object.values(VS)) {
      if (!simActive(x, t) || !simInv(x, sel)) continue;
      if (x.id.endsWith("_sim") && !x.id.startsWith("sch_sim_")) { const base = x.id.slice(0, -4), r = Store.d.sch[base]; rows.push({x, id: base, st: "mod", old: r ? amtFor(r, sel) : null}); continue; }
      if (VS[x.id + "_sim"]) continue;
      if (x.id.startsWith("sch_sim_")) { rows.push({x, id: x.id, st: "add", hid: x.id.slice(8)}); continue; }
      const h = hOf(x.id); rows.push({x, id: x.id, st: h && h.t === "chg" ? "mod" : null, old: h && h.t === "chg" ? amtFor(Store.d.sch[x.id], sel) : null});
    }
    for (const h of hyps) { const r = (h.k || "sch") === "sch" && Store.d.sch[h.id];
      if (!r || !simInv(r, sel) || !simActive(r, t)) continue;
      if (h.t === "del") rows.push({x: r, id: r.id, st: "del"});
      else if (h.t === "chg" && h.acc && h.acc !== r.account && !simInv({...r, account: h.acc}, sel)) rows.push({x: r, id: r.id, st: "moved", to: h.acc}); }
    return rows.sort((p, q) => (p.x.next || "").localeCompare(q.x.next || "") || p.x.name.localeCompare(q.x.name, "fr"));
  })();
  /* ---- les budgets du compte ---- */
  const VB = v ? v.bud : Store.d.bud, VG = v ? v.bdg : Store.d.bdg;
  const budRows = !a ? [] : Object.values(VB).map(l => normLine(l)).filter(l => !l.income && VG[l.budget] && !VG[l.budget].hidden && simBudAcc(VG[l.budget], sel)).map(l => {
    const h = hyps.find(x => x.k === "bud" && x.id === l.id && (x.t === "chg" || x.t === "del")), added = l.id.startsWith("bud_sim_");
    const nowA = inV(() => { const p = periodAt(l, t) || [ym(t) + "-01"]; return baseAmt(l, p[0]); }), fut = h && h.t === "chg" ? h.amount : nowA;
    return {l, b: VG[l.budget], st: added ? "add" : h ? (h.t === "del" ? "del" : "mod") : null, amt: fut, old: h && h.t === "chg" ? h.was : null, hid: added ? l.id.slice(8) : null, from: h?.from};
  }).sort((p, q) => lineName(p.l).localeCompare(lineName(q.l), "fr"));
  const tagOf = st => st === "mod" ? html`<span class="simtag mod">modifiée</span>` : st === "add" ? html`<span class="simtag add">ajoutée</span>` : st === "del" ? html`<span class="simtag del">enlevée</span>` : st === "moved" ? html`<span class="simtag del">déplacée</span>` : "";
  const restore = id => setHyps(h => h.filter(x => x.id !== id));
  const edit = (o) => SHEET.open({type: "simedit", acc: sel, ...o});
  return html`<${Top} title="Simuler" back /><main class="scr" style="display:flex;flex-direction:column;gap:18px">
    ${list.length > 0 && html`<div class="simchips" role="list" aria-label="Tes scénarios">
      <button class=${"simchip new" + (!cur ? " on" : "")} onClick=${() => cur && openSc(null)}>Ta compta</button>
      ${list.map(sc => html`<button role="listitem" class=${"simchip p-" + (sc.color || "lilac") + (cur === sc.id ? " on" : "")} aria-pressed=${cur === sc.id ? "true" : "false"} onClick=${() => cur !== sc.id && openSc(sc.id)}>${sc.name}</button>`)}
    </div>`}
    ${hyps.length ? html`<section class="simok p-lilac" role="status"><span aria-hidden="true" style="font-size:16px">✎</span><span style="flex:1">${hyps.length} changement${hyps.length > 1 ? "s" : ""} · ta compta n'est pas modifiée</span><button class="link" style="flex:none;white-space:nowrap;font-weight:700" onClick=${() => confirmIt("Tout effacer ?", "Tes changements disparaissent. Ta compta ne change pas.", "Tout effacer", () => setHyps([]))}>Tout effacer</button></section>`
      : html`<section class="simok p-mint" role="status"><${Ic} n="check" s=${20} /><span>Identique à ta compta : aucun changement pour l'instant.</span></section>`}
    ${!accs.length ? html`<div class="card"><div class="empty"><b>Aucun compte</b>Crée un compte pour voir sa courbe.</div></div>` : html`
    <div class="simpills" role="group" aria-label="Compte">${accs.map(x => html`<button class=${"p-" + accFam(x) + (sel === x.id ? " on" : "")} aria-pressed=${sel === x.id ? "true" : "false"} onClick=${() => setAcc(x.id)}>${x.name}${negs.some(o => o.x.id === x.id) && html`<i class="dot neg" aria-label="passe sous zéro"></i>`}</button>`)}</div>
    <div class="simseg" role="group" aria-label="Période, en mois">${SIM_SPANS.map(m => html`<button class=${months === m ? "on" : ""} aria-pressed=${months === m ? "true" : "false"} aria-label=${m + " mois"} onClick=${() => setMonths(m)}>${months === m ? m + " mois" : m}</button>`)}</div>
    ${a && html`<div class="simday">
      <label for="sim-day">Arrêté au</label>
      <select id="sim-day" value=${String(day)} onChange=${e => setDays(o => ({...o, [a.id]: Number(e.target.value)}))}>
        ${[...Array.from({length: 28}, (_, i) => i + 1), 0].map(d => html`<option value=${String(d)}>${dayL(d)}</option>`)}
      </select>
      <span class=${"simday-h" + (same ? " ok" : "")} style="flex-basis:100%">${same ? "comme Prévisions" : html`<button class="link" onClick=${() => setDays(o => ({...o, [a.id]: simStopDay(a)}))}>Prévisions : ${dayL(simStopDay(a))}</button>`}</span></div>`}
    ${a && P.length > 1 && html`<section class="card pad" style="display:flex;flex-direction:column;gap:14px;border-radius:26px">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap"><b style="font-size:17px">${a.name}</b>
        <span class="simtg" role="group" aria-label="Affichage"><button class=${!daily ? "on" : ""} aria-pressed=${!daily ? "true" : "false"} onClick=${() => setDaily(false)}>${day === 0 ? "Fin de mois" : "Le " + (day === 1 ? "1er" : day)}</button><button class=${daily ? "on" : ""} aria-pressed=${daily ? "true" : "false"} onClick=${() => setDaily(true)}>Jour par jour</button></span></div>
      <${SimAxisChart} ser=${ser} pts=${pts} cser=${v ? cut(rv.ser) : null} cpts=${v ? rv.out : null} fam=${fam} months=${months} daily=${daily} key=${sel + months + day + daily + vk} />
      ${v && html`<div style="display:flex;gap:16px;flex-wrap:wrap;font-size:13px" class="muted"><span style="display:flex;align-items:center;gap:6px"><i style=${"width:14px;height:3px;border-radius:2px;display:inline-block;background:var(--pi-" + fam + ")"}></i>avec tes changements</span><span style="display:flex;align-items:center;gap:6px"><i style="width:14px;border-top:2px dashed var(--muted);display:inline-block"></i>ta compta</span></div>`}
      <div class="simstats">
        <div><div class="l">Aujourd'hui</div><b>${fmt0(sv.now ?? ser[0]?.[1] ?? 0)}</b></div>
        <div><div class="l">Au plus bas</div><b class=${lowV < 0 ? "neg" : ""}>${fmt0(lowV)}</b><div class="l">${dayY(lowP[0])}</div></div>
        <div><div class="l">${"Le " + dayShort(last[0])}</div><b class=${last[1] < 0 ? "neg" : ""}>${fmt0(last[1])}</b>${cl && Math.abs(cl[1] - last[1]) > 0.5 && html`<div class="l">au lieu de ${fmt0(cl[1])}</div>`}</div>
      </div>
      <div class="muted" style="font-size:12px;line-height:1.4">${daily ? "Le solde de chaque jour, creux du mois compris." : (day === 0 ? "Le solde à la fin de chaque mois" : "Le solde du " + (day === 1 ? "1er" : day) + " de chaque mois") + (same ? ", comme les barres de tes Prévisions." : ".")} Touche la courbe pour lire un point.</div>
    </section>`}
    ${negs.map(o => html`<section class="simok p-rose" role="alert" style="font-weight:600">${o.x.name} passe sous zéro le ${dayY(o.p[0])} avec tes changements (${fmt0(o.p[1])}).</section>`)}
    ${a && html`
    <div class="sec-h" style="margin:4px 0 -8px;flex-wrap:wrap;gap:4px 10px"><h2>${a.name} dans la simulation</h2><span class="muted" style="font-size:13px">touche pour modifier</span></div>
    <div class="simseg" role="group" aria-label="Quoi"><button class=${tab === "sch" ? "on" : ""} aria-pressed=${tab === "sch" ? "true" : "false"} onClick=${() => setTab("sch")}>Échéancier</button><button class=${tab === "bud" ? "on" : ""} aria-pressed=${tab === "bud" ? "true" : "false"} onClick=${() => setTab("bud")}>Budgets</button></div>
    ${tab === "sch" ? html`<div class="card">${schRows.length ? schRows.map(r => { const amt = amtFor(r.x, sel), off = r.st === "del" || r.st === "moved";
        return html`<div class="row simrow" key=${r.id + (r.st || "")}>
          <button class="grow simrow-b" disabled=${off || r.x.prAuto} onClick=${() => r.x.prAuto ? null : edit(r.st === "add" ? {kind: "addsch", hid: r.hid} : {kind: "sch", id: r.id})}>
            <div class="t1" style=${"white-space:normal" + (off ? ";text-decoration:line-through;color:var(--muted)" : "")}>${r.x.name}</div>
            <div class="t2" style="white-space:normal">${tagOf(r.st)}${r.st === "moved" ? "vers " + accName(r.to) : (r.x.next ? "le " + dayShort(r.x.next) + " · " : "") + simFreqTxt(r.x) + (r.x.prorata ? " · au prorata" : "") + (r.x.prAuto ? " · partage calculé par Pécule" : "")}</div></button>
          <span style="text-align:right;flex:none"><div class=${"amt" + (amt > 0 ? " pos" : "")} style=${"font-size:15px" + (off ? ";text-decoration:line-through;opacity:.6" : "")}>${fmt(amt, true)}</div>${r.old != null && Math.abs(r.old - amt) > 0.004 && html`<div class="t2" style="text-decoration:line-through">${fmt(r.old, true)}</div>`}</span>
          ${off ? html`<button class="link" style="flex:none;font-weight:700" onClick=${() => restore(r.id)}>Rétablir</button>` : !r.x.prAuto && html`<span class="muted" aria-hidden="true">›</span>`}</div>`; })
        : html`<div class="empty"><b>Aucune échéance</b>Ajoute-en une pour la simulation.</div>`}</div>
      <button class="btn simaddb p-mint" onClick=${() => edit({kind: "newsch"})}>+ Ajouter une échéance${" au " + a.name}</button>`
    : html`<div class="card">${budRows.length ? budRows.map(r => { const off = r.st === "del";
        return html`<div class="row simrow" key=${r.l.id}>
          <button class="grow simrow-b" disabled=${off} onClick=${() => edit(r.st === "add" ? {kind: "addbud", hid: r.hid} : {kind: "bud", id: r.l.id})}>
            <div class="t1" style=${"white-space:normal" + (off ? ";text-decoration:line-through;color:var(--muted)" : "")}>${lineName(r.l)}${r.b.name !== lineName(r.l) ? html`<span class="muted" style="font-weight:500"> · ${r.b.name}</span>` : ""}</div>
            <div class="t2" style="white-space:normal">${tagOf(r.st)}${simPerL(r.l)}${r.from && r.st ? " · dès " + MOIS[Number(r.from.slice(5, 7)) - 1] : ""}${(r.l.prorata || r.b.prorata) ? " · au prorata" : ""}</div></button>
          <span style="text-align:right;flex:none"><div class="amt" style=${"font-size:15px" + (off ? ";text-decoration:line-through;opacity:.6" : "")}>${fmt0(r.amt)}</div>${r.old != null && Math.abs(r.old - r.amt) > 0.004 && html`<div class="t2" style="text-decoration:line-through">${fmt0(r.old)}</div>`}</span>
          ${off ? html`<button class="link" style="flex:none;font-weight:700" onClick=${() => restore(r.l.id)}>Rétablir</button>` : html`<span class="muted" aria-hidden="true">›</span>`}</div>`; })
        : html`<div class="empty"><b>Aucun budget sur ce compte</b>Ajoute-en un pour la simulation.</div>`}</div>
      <button class="btn simaddb p-butter" onClick=${() => edit({kind: "newbud"})}>+ Ajouter un budget${" au " + a.name}</button>`}
    ${share && html`<div class="help">Partage recalculé dès ${MOIS[Number(share.k.slice(5)) - 1]} : ta part ${share.me >= 0 ? "+" : "−"}${fmt0(Math.abs(share.me))}, ${(PR()?.name || "l'autre personne").trim()} ${share.her >= 0 ? "+" : "−"}${fmt0(Math.abs(share.her))} par mois.</div>`}
    `}`}
    ${naming != null ? html`<div class="card pad" style="display:flex;flex-direction:column;gap:10px"><${Field} label="Nom du scénario" id="sim-nm"><input id="sim-nm" value=${naming} onInput=${e => setNaming(e.target.value)} /></${Field}><button class="btn pri" onClick=${() => save(naming)}>Enregistrer</button></div>`
      : html`<div style="display:flex;gap:10px;flex-wrap:wrap">${dirty && html`<button class="btn pri" style="flex:1 1 200px" onClick=${() => saved ? save() : setNaming("Scénario " + (list.length + 1))}>Enregistrer ce scénario</button>`}${saved && html`<button class="btn" style="flex:1 1 120px" onClick=${() => confirmIt("Supprimer « " + saved.name + " » ?", "Le scénario disparaît. Ta compta ne change pas.", "Supprimer", () => { Store.del(saved); setCur(null); setHyps([]); toast("Scénario supprimé"); })}>Supprimer</button>`}</div>`}
    <div class="help" style="margin-top:-4px">Pécule part de ta compta du jour : soldes validés, opérations créées et prévues, échéancier, budgets, prêts, partage du Joint. Rien n'est enregistré dans tes comptes.</div>
  </main>`;
}
/* Modifier, enlever ou ajouter une échéance ou un budget dans la simulation */
function SimEdit({kind, id, hid, acc, close}) {
  const t = today(), nextM = ymAdd(ym(t), 1) + "-01", cash = simCash(), hy = SIMED.get ? SIMED.get() : [], setH = f => SIMED.set && SIMED.set(f);
  const r = kind === "sch" ? Store.d.sch[id] : kind === "bud" ? Store.d.bud[id] && normLine(Store.d.bud[id]) : null;
  const hx = kind === "sch" || kind === "bud" ? hy.find(h => h.id === id && (h.k || "sch") === kind && h.t === "chg") : hy.find(h => h.hid === hid);
  const b0 = kind === "bud" && r ? Store.d.bdg[r.budget] : null;
  const init = kind === "sch" ? {amt: amtStr(Math.abs(hx?.amount ?? r.amount)), sign: (hx?.amount ?? r.amount) < 0 ? -1 : 1, from: hx?.from || r.next, every: hx?.every || (r.left === 1 ? "once" : simEvery(r.freq)), acc: hx?.acc || r.account, prorata: hx?.prorata ?? !!r.prorata}
    : kind === "bud" ? {amt: amtStr(hx?.amount ?? simNow(r)), from: hx?.from || nextM}
    : kind === "addsch" ? {name: hx.name, amt: amtStr(Math.abs(hx.amount)), sign: hx.amount < 0 ? -1 : 1, from: hx.date, every: hx.every, acc: hx.acc, prorata: !!hx.prorata}
    : kind === "addbud" ? {name: hx.name, amt: amtStr(hx.amount), from: hx.date, per: hx.per, acc: hx.acc, prorata: !!hx.prorata}
    : kind === "newbud" ? {name: "", amt: "", from: nextM, per: "m", acc, prorata: null}
    : {name: "", amt: "", sign: -1, from: nextM, every: "m", acc, prorata: null};
  const [f, setF] = useState(init); const set = (k, v) => setF(x => ({...x, [k]: v}));
  const num = Math.abs(parseNum(f.amt)), sch = kind === "sch" || kind === "addsch" || kind === "newsch";
  const prA = x => prOn() && x && prAccs().has(x), prV = f.prorata == null ? prA(f.acc) : f.prorata;
  const replace = (pred, h) => setH(list => [...list.filter(x => !pred(x)), ...(h ? [h] : [])]);
  const apply = () => {
    if (kind === "sch") { const amount = r2(f.sign * num), h = {hid: hx?.hid || uid("h"), t: "chg", k: "sch", id, amount, was: r.amount, from: f.from || r.next,
        ...(f.every !== (r.left === 1 ? "once" : simEvery(r.freq)) ? {every: f.every} : {}), ...(f.acc !== r.account ? {acc: f.acc} : {}), ...(!!f.prorata !== !!r.prorata ? {prorata: !!f.prorata} : {})};
      const noop = Math.abs(amount - r.amount) < 0.004 && !h.every && !h.acc && h.prorata == null;
      replace(x => x.id === id && (x.k || "sch") === "sch", noop ? null : h); }
    else if (kind === "bud") { const h = {hid: hx?.hid || uid("h"), t: "chg", k: "bud", id, amount: num, was: simNow(r), from: f.from || nextM};
      replace(x => x.id === id && x.k === "bud", Math.abs(num - simNow(r)) < 0.004 ? null : h); }
    else if (kind === "addsch" || kind === "newsch") { const h = {hid: hx?.hid || uid("h"), t: "add", name: (f.name || "").trim() || (f.sign < 0 ? "Dépense" : "Rentrée"), amount: r2(f.sign * num), acc: f.acc, date: f.from < t ? t : f.from, every: f.every, ...(prV && prA(f.acc) ? {prorata: true} : {})};
      replace(x => hx && x.hid === hx.hid, h); }
    else { const h = {hid: hx?.hid || uid("h"), t: "bud", name: (f.name || "").trim() || "Budget", amount: num, per: f.per, acc: f.acc, date: f.from < t ? t : f.from, ...(prV && prA(f.acc) ? {prorata: true} : {})};
      replace(x => hx && x.hid === hx.hid, h); }
    close(); };
  const remove = () => {
    if (kind === "sch" || kind === "bud") replace(x => x.id === id && (x.k || "sch") === kind, {hid: uid("h"), t: "del", k: kind, id, from: f.from && f.from > t ? f.from : null});
    else if (hx) replace(x => x.hid === hx.hid, null);
    close(); };
  const title = kind === "sch" ? "Modifier : " + r.name : kind === "bud" ? "Modifier : " + lineName(r) : kind === "addsch" || kind === "addbud" ? "Modifier : " + (hx?.name || "") : kind === "newbud" ? "Nouveau budget" : "Nouvelle échéance";
  const EV = [["once", "Une fois"], ["m", "Chaque mois"], ["q", "Chaque trimestre"], ["y", "Chaque année"]];
  return html`<${Sheet} title=${title} close=${close}>
    ${kind === "sch" && html`<div class="card pad" style="font-size:13px;line-height:1.45"><span class="muted">Dans ta compta :</span> <b>${fmt(r.amount, true)}</b> <span class="muted">le ${dayShort(r.next)}, ${simFreqTxt(r)}, sur ${accName(r.account)}${r.prorata ? ", au prorata" : ""}.</span></div>`}
    ${kind === "bud" && html`<div class="card pad" style="font-size:13px;line-height:1.45"><span class="muted">Dans ta compta :</span> <b>${fmt0(simNow(r))}</b> <span class="muted">${simPerL(r)}${b0 ? " · " + b0.name : ""}.</span></div>`}
    ${(kind === "newsch" || kind === "addsch" || kind === "newbud" || kind === "addbud") && html`<${Field} label="Quoi ?" id="se-n"><input id="se-n" value=${f.name} placeholder=${sch ? "Ex. : Crédit voiture, Prime" : "Ex. : Charges copro"} onInput=${e => set("name", e.target.value)} /></${Field}>`}
    ${sch && (kind !== "sch") && html`<div class="simseg" role="group" aria-label="Sens"><button class=${f.sign < 0 ? "on" : ""} onClick=${() => set("sign", -1)}>Une dépense</button><button class=${f.sign > 0 ? "on" : ""} onClick=${() => set("sign", 1)}>Une rentrée</button></div>`}
    <div class="grid2"><${Field} label="Montant" id="se-a"><input id="se-a" inputmode="decimal" placeholder="0,00" value=${f.amt} onInput=${e => set("amt", e.target.value)} /></${Field}>
      <${Field} label="À partir du" id="se-f"><input id="se-f" type="date" min=${t} value=${f.from} onInput=${e => set("from", e.target.value)} /></${Field}></div>
    ${sch && html`<div class="field"><span class="lb">Fréquence</span><div class="simgrid2" role="group" aria-label="Fréquence">${EV.map(([k, l]) => html`<button class=${f.every === k ? "on" : ""} aria-pressed=${f.every === k ? "true" : "false"} onClick=${() => set("every", k)}>${l}</button>`)}</div></div>`}
    ${(kind === "newbud" || kind === "addbud") && html`<div class="simseg" role="group" aria-label="Période"><button class=${f.per === "m" ? "on" : ""} onClick=${() => set("per", "m")}>Par mois</button><button class=${f.per === "y" ? "on" : ""} onClick=${() => set("per", "y")}>Par an</button></div>`}
    ${(sch || kind === "newbud" || kind === "addbud") && html`<${Field} label="Compte" id="se-c"><select id="se-c" value=${f.acc} onChange=${e => set("acc", e.target.value)}>${cash.map(x => html`<option value=${x.id}>${x.name}</option>`)}</select></${Field}>`}
    ${(sch || kind === "newbud" || kind === "addbud") && prA(f.acc) && html`<${Toggle} on=${!!prV} set=${val => set("prorata", val)} label="Au prorata des salaires" />`}
    ${kind === "sch" && prA(f.acc) && prV && num > 0 && Math.abs(num - Math.abs(r.amount)) > 0.004 && (d => html`<div class="help">Au prorata : ta part ${d > 0 ? "monte" : "baisse"} d'environ ${fmt0(Math.abs(d) * prRatio(ym(f.from || t)))} ${simFreqTxt(r) === "chaque mois" ? "par mois" : ""}, celle de ${S().prorata?.name || "l'autre personne"} d'environ ${fmt0(Math.abs(d) * (1 - prRatio(ym(f.from || t))))}.</div>`)((num - Math.abs(r.amount)) * (r.amount < 0 ? 1 : -1))}
    <button class="btn pri" disabled=${!(num > 0) && !(kind === "bud" && f.amt !== "")} onClick=${apply}>Voir dans mes Prévisions</button>
    ${kind !== "newsch" && kind !== "newbud" && html`<button class="btn" style="color:var(--neg)" onClick=${remove}>${kind === "sch" || kind === "bud" ? (f.from && f.from > t ? "Enlever dès le " + dayShort(f.from) : "Enlever") : "Retirer cet ajout"}</button>`}
  </${Sheet}>`;
}
/* + Ajouter (dépense, rentrée, virement, crédit, budget) / − Retirer / ↕ Changer (échéance, prêt, budget, salaires du prorata) */
function SimHyp({t, close}) {
  const td = today(), nextM = ymAdd(ym(td), 1) + "-01", cash = simCash(), jt = halfJoint(), pron = prOn();
  const [f, setF] = useState({kind0: t === "add" ? null : "x", name: "", amt: "", sign: -1, acc: mainAcc() && cash.some(a => a.id === mainAcc()) ? mainAcc() : cash[0]?.id, to: "", card: "", date: nextM, every: "once", kind: "sch", pick: null, from: "",
    cap: "", rate: "", years: "20", ins: "", per: "m", prorata: null, me: "", partner: ""});
  const set = (k, v) => setF(x => ({...x, [k]: v}));
  const done = h => { SIMPG.add && SIMPG.add({hid: uid("h"), ...h}); close(); };
  const num = Math.abs(parseNum(f.amt));
  const prAuto = acc => pron && acc && prAccs().has(acc), prOnF = acc => f.prorata == null ? prAuto(acc) : f.prorata && prAuto(acc);
  const PrSw = ({acc}) => prAuto(acc) ? html`<${Toggle} on=${prOnF(acc)} set=${v => set("prorata", v)} label="Au prorata des salaires" />` : null;
  const Every = html`<div class="simseg" role="group" aria-label="Combien de fois"><button class=${f.every === "once" ? "on" : ""} onClick=${() => set("every", "once")}>Une fois</button><button class=${f.every === "m" ? "on" : ""} onClick=${() => set("every", "m")}>Chaque mois</button><button class=${f.every === "y" ? "on" : ""} onClick=${() => set("every", "y")}>Chaque année</button></div>`;
  const AccSel = (k, label, list) => html`<${Field} label=${label} id=${"sh-" + k}><select id=${"sh-" + k} value=${f[k]} onChange=${e => set(k, e.target.value)}>${k === "to" && html`<option value="">Choisis…</option>`}${list.map(a => html`<option value=${a.id}>${a.name}</option>`)}</select></${Field}>`;
  if (t === "add" && !f.kind0) {
    const O = (k, sy, fam, tt, sub) => html`<button class="row" onClick=${() => setF(x => ({...x, kind0: k, sign: k === "in" ? 1 : -1}))}><span class=${"sy2 p-" + fam} aria-hidden="true">${sy}</span><span class="grow"><div class="t1">${tt}</div><div class="t2">${sub}</div></span><span class="muted">›</span></button>`;
    return html`<${Sheet} title="Ajouter" close=${close}><div class="card">
      ${O("out", "−", "rose", "Une dépense", "une fois, chaque mois, chaque année")}
      ${O("in", "+", "mint", "Une rentrée", "une prime, une hausse de salaire…")}
      ${O("tr", "⇄", "sky", "Un virement entre tes comptes", "un apport, une épargne chaque mois…")}
      ${O("cr", "%", "lilac", "Un nouveau crédit", "montant, taux, durée : Pécule calcule la mensualité")}
      ${O("bud", "◎", "butter", "Un nouveau budget", "une enveloppe de plus, par mois ou par an")}
    </div></${Sheet}>`; }
  const backA = html`<button class="link" style="align-self:flex-start" onClick=${() => set("kind0", null)}>‹ Ajouter autre chose</button>`;
  if (t === "add" && (f.kind0 === "out" || f.kind0 === "in")) {
    const cards = f.kind0 === "out" ? Object.values(Store.d.acc).filter(c => c.type === "carte" && !c.imm && c.linked === f.acc && !c.hidden) : [];
    const card = cards.find(c => c.id === f.card), deb = card && f.date ? ymAdd(ym(f.date), 1) + "-" + pad(Math.min(Number(card.debitDay) || 4, 28)) : null;
    return html`<${Sheet} title=${f.kind0 === "out" ? "Une dépense" : "Une rentrée"} close=${close}>${backA}
    <${Field} label="Quoi ?" id="sh-n"><input id="sh-n" value=${f.name} placeholder=${f.kind0 === "out" ? "Ex. : Meubles, Vélo" : "Ex. : Prime, Hausse de salaire"} onInput=${e => set("name", e.target.value)} /></${Field}>
    <div class="grid2"><${Field} label="Montant" id="sh-a"><input id="sh-a" inputmode="decimal" placeholder="0,00" value=${f.amt} onInput=${e => set("amt", e.target.value)} /></${Field}>
      <${Field} label="Date" id="sh-d"><input id="sh-d" type="date" min=${td} value=${f.date} onInput=${e => set("date", e.target.value)} /></${Field}></div>
    ${Every}
    ${AccSel("acc", "Sur quel compte ?", cash)}
    ${cards.length > 0 && html`<${Field} label="Payée avec" id="sh-k"><select id="sh-k" value=${f.card} onChange=${e => set("card", e.target.value)}><option value="">Le compte (prélèvement, virement…)</option>${cards.map(c => html`<option value=${c.id}>${c.name} · débit le ${c.debitDay || 4}</option>`)}</select></${Field}>`}
    ${deb && html`<div class="help" style="margin-top:-6px">Débitée de ${accName(f.acc)} le ${dayY(deb)}, comme tes vrais achats par carte.</div>`}
    <${PrSw} acc=${f.acc} />
    <button class="btn pri" disabled=${!(num > 0) || !f.acc || !f.date} onClick=${() => done({t: "add", name: f.name.trim() || (f.sign < 0 ? "Dépense" : "Rentrée"), amount: r2(f.sign * num), acc: f.acc, date: f.date < td ? td : f.date, every: f.every, ...(card ? {card: card.id} : {}), ...(prOnF(f.acc) ? {prorata: true} : {})})}>Ajouter l'hypothèse</button>
  </${Sheet}>`; }
  if (t === "add" && f.kind0 === "tr") return html`<${Sheet} title="Un virement" close=${close}>${backA}
    <${Field} label="Pour quoi ?" id="sh-n"><input id="sh-n" value=${f.name} placeholder="Ex. : Apport, Épargne" onInput=${e => set("name", e.target.value)} /></${Field}>
    <div class="grid2">${AccSel("acc", "Depuis", cash)}${AccSel("to", "Vers", cash.filter(a => a.id !== f.acc))}</div>
    <div class="grid2"><${Field} label="Montant" id="sh-a"><input id="sh-a" inputmode="decimal" placeholder="0,00" value=${f.amt} onInput=${e => set("amt", e.target.value)} /></${Field}>
      <${Field} label="Date" id="sh-d"><input id="sh-d" type="date" min=${td} value=${f.date} onInput=${e => set("date", e.target.value)} /></${Field}></div>
    ${Every}
    <button class="btn pri" disabled=${!(num > 0) || !f.acc || !f.to || f.to === f.acc} onClick=${() => done({t: "add", name: f.name.trim() || "Virement", amount: -num, acc: f.acc, to: f.to, date: f.date < td ? td : f.date, every: f.every})}>Ajouter l'hypothèse</button>
  </${Sheet}>`;
  if (t === "add" && f.kind0 === "cr") { const cap = Math.abs(parseNum(f.cap)), rate = parseNum(f.rate) || 0, yrs = Number(f.years) || 0, ins = Math.abs(parseNum(f.ins)) || 0, n = Math.round(yrs * 12), m = loanMonthly(cap, rate, n), pr = prOnF(f.acc), rr = prRatio(ym(f.date || td));
    return html`<${Sheet} title="Un nouveau crédit" close=${close}>${backA}
    <${Field} label="Pour quoi ?" id="sh-n"><input id="sh-n" value=${f.name} placeholder="Ex. : Achat appart, Voiture" onInput=${e => set("name", e.target.value)} /></${Field}>
    <${Field} label="Montant emprunté" id="sh-c"><input id="sh-c" inputmode="decimal" placeholder="0" value=${f.cap} onInput=${e => set("cap", e.target.value)} /></${Field}>
    <div class="grid2"><${Field} label="Taux (%)" id="sh-r"><input id="sh-r" inputmode="decimal" placeholder="3,4" value=${f.rate} onInput=${e => set("rate", e.target.value)} /></${Field}>
      <${Field} label="Durée (ans)" id="sh-y"><input id="sh-y" inputmode="decimal" value=${f.years} onInput=${e => set("years", e.target.value)} /></${Field}></div>
    <div class="grid2"><${Field} label="Assurance par mois" id="sh-i"><input id="sh-i" inputmode="decimal" placeholder="0" value=${f.ins} onInput=${e => set("ins", e.target.value)} /></${Field}>
      <${Field} label="1re échéance" id="sh-d"><input id="sh-d" type="date" min=${td} value=${f.date} onInput=${e => set("date", e.target.value)} /></${Field}></div>
    ${AccSel("acc", "Payé depuis", cash)}
    <${PrSw} acc=${f.acc} />
    ${m > 0 && html`<section class="simverd p-lilac"><div style="font-size:13px;font-weight:700">Mensualité</div><b style="font-size:32px;letter-spacing:-.02em">${fmt0(m + ins)} <span style="font-size:15px;font-weight:600">par mois</span></b>
      <div style="font-size:13px;font-weight:600;line-height:1.4">${ins ? fmt0(m) + " de capital et intérêts + " + fmt0(ins) + " d'assurance · " : ""}coût du crédit ${fmt0(m * n - cap + ins * n)}${pr ? " · ta part " + fmt0((m + ins) * rr) + ", " + (PR()?.name || "l'autre personne") + " " + fmt0((m + ins) * (1 - rr)) + " par mois" : ""}</div></section>`}
    <button class="btn pri" disabled=${!(m > 0) || !f.acc} onClick=${() => done({t: "credit", name: f.name.trim() || "Crédit", capital: cap, rate, years: yrs, ins, acc: f.acc, date: f.date < td ? td : f.date, ...(pr ? {prorata: true} : {})})}>Ajouter l'hypothèse</button>
  </${Sheet}>`; }
  if (t === "add" && f.kind0 === "bud") return html`<${Sheet} title="Un nouveau budget" close=${close}>${backA}
    <${Field} label="Pour quoi ?" id="sh-n"><input id="sh-n" value=${f.name} placeholder="Ex. : Charges copro, Garde des enfants" onInput=${e => set("name", e.target.value)} /></${Field}>
    <div class="grid2"><${Field} label="Montant" id="sh-a"><input id="sh-a" inputmode="decimal" placeholder="0" value=${f.amt} onInput=${e => set("amt", e.target.value)} /></${Field}>
      <${Field} label="Dès" id="sh-d"><input id="sh-d" type="date" min=${td} value=${f.date} onInput=${e => set("date", e.target.value)} /></${Field}></div>
    <div class="simseg" role="group" aria-label="Période"><button class=${f.per === "m" ? "on" : ""} onClick=${() => set("per", "m")}>Par mois</button><button class=${f.per === "y" ? "on" : ""} onClick=${() => set("per", "y")}>Par an</button></div>
    ${AccSel("acc", "Sur quel compte ?", cash)}
    <${PrSw} acc=${f.acc} />
    <button class="btn pri" disabled=${!(num > 0) || !f.acc} onClick=${() => done({t: "bud", name: f.name.trim() || "Budget", amount: num, per: f.per, acc: f.acc, date: f.date < td ? td : f.date, ...(prOnF(f.acc) ? {prorata: true} : {})})}>Ajouter l'hypothèse</button>
  </${Sheet}>`;
  /* ----- Retirer / Changer ----- */
  const schs = Object.values(Store.d.sch).filter(x => !x.prAuto && !x.paused && x.next && (!x.end || x.end >= td) && !(x.left != null && x.left <= 0)).sort((a, b) => a.name.localeCompare(b.name, "fr"));
  const buds = budgets().flatMap(b => linesOf(b.id).filter(l => !l.income).map(l => ({l, b})));
  const title = t === "del" ? "Retirer une échéance" : "Changer un montant";
  const loans = simLoans();
  if (t === "chg" && f.kind === "pr") { const P0 = PR(), inc = prIncome(ym(td));
    return html`<${Sheet} title="Salaires du prorata" close=${close}>
      <button class="link" style="align-self:flex-start" onClick=${() => set("kind", "sch")}>‹ Choisir autre chose</button>
      <div class="help">Aujourd'hui : toi ${fmt0(inc.me)}, ${P0.name || "l'autre personne"} ${fmt0(inc.partner)} (${Math.round(prRatio(ym(td)) * 100)} % pour toi).</div>
      <div class="grid2"><${Field} label="Ton salaire" id="sh-m"><input id="sh-m" inputmode="decimal" placeholder=${amtStr(inc.me)} value=${f.me} onInput=${e => set("me", e.target.value)} /></${Field}>
        <${Field} label=${"Salaire de " + (P0.name || "l'autre personne")} id="sh-p"><input id="sh-p" inputmode="decimal" placeholder=${amtStr(inc.partner)} value=${f.partner} onInput=${e => set("partner", e.target.value)} /></${Field}></div>
      <${Field} label="À partir du" id="sh-f"><input id="sh-f" type="date" min=${td} value=${f.from || nextM} onInput=${e => set("from", e.target.value)} /></${Field}>
      <button class="btn pri" onClick=${() => done({t: "pr", from: ym(f.from || nextM), me: f.me === "" ? inc.me : Math.abs(parseNum(f.me)), partner: f.partner === "" ? inc.partner : Math.abs(parseNum(f.partner))})}>Changer dans la simulation</button>
    </${Sheet}>`; }
  const pickL = f.pick && f.kind === "loan" ? Store.d.acc[f.pick] : null;
  if (pickL) { const L = pickL.loan, pay = loanPay(L), back = html`<button class="link" onClick=${() => setF(y => ({...y, kind: "sch", pick: null}))}>‹ Choisir autre chose</button>`;
    const head = html`<div class="card pad"><div class="t1">Échéance ${pickL.name}</div><div class="t2">${fmt(-pay, true)} chaque mois · ${accName(L.from)} · reste ${fmt0(-balance(pickL.id))} à rembourser</div></div>`;
    if (t === "del") return html`<${Sheet} title=${title} close=${close}>${back}${head}
      <${Field} label="À partir du" id="sh-f" help="Par exemple si le prêt est soldé ou le bien vendu. Laisse vide pour l'arrêter tout de suite."><input id="sh-f" type="date" min=${td} value=${f.from} onInput=${e => set("from", e.target.value)} /></${Field}>
      <button class="btn pri" onClick=${() => done({t: "del", k: "loan", id: pickL.id, from: f.from || null})}>Arrêter dans la simulation</button></${Sheet}>`;
    return html`<${Sheet} title=${title} close=${close}>${back}${head}
      <div class="grid2"><${Field} label="Nouvelle mensualité" id="sh-a"><input id="sh-a" inputmode="decimal" placeholder=${amtStr(pay)} value=${f.amt} onInput=${e => set("amt", e.target.value)} /></${Field}>
        <${Field} label="À partir du" id="sh-f"><input id="sh-f" type="date" min=${td} value=${f.from || nextM} onInput=${e => set("from", e.target.value)} /></${Field}></div>
      <div class="help">Pécule recalcule capital et intérêts avec cette mensualité, comme pour ton vrai prêt.</div>
      <button class="btn pri" disabled=${!(num > 0)} onClick=${() => done({t: "chg", k: "loan", id: pickL.id, amount: -num, was: -pay, from: f.from || nextM})}>Changer dans la simulation</button></${Sheet}>`; }
  const pickS = f.pick && f.kind === "sch" ? Store.d.sch[f.pick] : null, pickB = f.pick && f.kind === "bud" ? buds.find(x => x.l.id === f.pick) : null;
  if (pickS || pickB) {
    const back = html`<button class="link" onClick=${() => set("pick", null)}>‹ Choisir autre chose</button>`;
    if (t === "del") return html`<${Sheet} title=${title} close=${close}>${back}
      <div class="card pad"><div class="t1">${pickS.name}</div><div class="t2">${fmt(pickS.amount, true)} · ${freqLabel(pickS.freq).toLowerCase()} · ${accName(pickS.account)}</div></div>
      <${Field} label="À partir du" id="sh-f" help="Laisse vide pour la retirer tout de suite."><input id="sh-f" type="date" min=${td} value=${f.from} onInput=${e => set("from", e.target.value)} /></${Field}>
      <button class="btn pri" onClick=${() => done({t: "del", k: "sch", id: pickS.id, from: f.from || null})}>Retirer de la simulation</button></${Sheet}>`;
    const was = pickS ? pickS.amount : simNow(pickB.l), sgn = pickS && pickS.amount > 0 ? 1 : -1;
    return html`<${Sheet} title=${title} close=${close}>${back}
      <div class="card pad"><div class="t1">${pickS ? pickS.name : "Budget " + lineName(pickB.l) + " · " + pickB.b.name}</div><div class="t2">aujourd'hui : ${pickS ? fmt(pickS.amount, true) + " · " + freqLabel(pickS.freq).toLowerCase() : fmt0(was) + " " + simPerL(pickB.l)}</div></div>
      <div class="grid2"><${Field} label="Nouveau montant" id="sh-a"><input id="sh-a" inputmode="decimal" placeholder=${amtStr(Math.abs(was))} value=${f.amt} onInput=${e => set("amt", e.target.value)} /></${Field}>
        <${Field} label="À partir du" id="sh-f"><input id="sh-f" type="date" min=${td} value=${f.from || (pickS ? pickS.next : nextM)} onInput=${e => set("from", e.target.value)} /></${Field}></div>
      <button class="btn pri" disabled=${!(num >= 0) || f.amt === ""} onClick=${() => done(pickS ? {t: "chg", k: "sch", id: pickS.id, amount: r2(sgn * num), was, from: f.from || pickS.next} : {t: "chg", k: "bud", id: pickB.l.id, amount: num, was, from: f.from || nextM})}>Changer dans la simulation</button></${Sheet}>`;
  }
  return html`<${Sheet} title=${title} close=${close}>
    ${t === "chg" && html`<div class="simseg" role="group" aria-label="Quoi"><button class=${f.kind === "sch" ? "on" : ""} onClick=${() => set("kind", "sch")}>Une échéance</button><button class=${f.kind === "bud" ? "on" : ""} onClick=${() => set("kind", "bud")}>Un budget</button>${pron && html`<button onClick=${() => set("kind", "pr")}>Le prorata</button>`}</div>`}
    ${(f.kind === "sch" || t === "del") && loans.length > 0 && html`<div class="sec-h"><h2>Prêts</h2></div><div class="card">${loans.map(l => html`<button class="row" key=${l.id} onClick=${() => setF(y => ({...y, kind: "loan", pick: l.id}))}><span class="grow"><div class="t1">Échéance ${l.name}</div><div class="t2">chaque mois · ${accName(l.loan.from)}</div></span><span class="amt" style="font-size:15px">${fmt(-loanPay(l.loan), true)}</span></button>`)}</div><div class="sec-h"><h2>Échéancier</h2></div>`}
    ${f.kind === "sch" || t === "del" ? html`<div class="card">${schs.length ? schs.map(x => html`<button class="row" key=${x.id} onClick=${() => setF(y => ({...y, kind: "sch", pick: x.id}))}><span class="grow"><div class="t1">${x.name}</div><div class="t2">${freqLabel(x.freq).toLowerCase()} · ${accName(x.account)}</div></span><span class=${"amt" + (x.amount > 0 ? " pos" : "")} style="font-size:15px">${fmt(x.amount, true)}</span></button>`) : html`<div class="empty"><b>Aucune échéance</b>Ton échéancier est vide.</div>`}</div>`
      : html`<div class="card">${buds.length ? buds.map(({l, b}) => html`<button class="row" key=${l.id} onClick=${() => set("pick", l.id)}><span class="grow"><div class="t1">${lineName(l)}</div><div class="t2">${b.name} · ${simPerL(l)}</div></span><span class="amt" style="font-size:15px">${fmt0(simNow(l))}</span></button>`) : html`<div class="empty"><b>Aucun budget</b>Crée d'abord un budget.</div>`}</div>`}
  </${Sheet}>`;
}
/* « Trouver » : baisser des budgets jusqu'à combler ce qui manque ; Pécule fait le compte, tu choisis */
function SimFind({need, rec, until, hyps, close}) {
  const td = today(), k = ym(td), from = ymAdd(k, 1) + "-01", jt = halfJoint(), r = prOn() ? prRatio(k) : 1;
  const rows = budgets().flatMap(b => linesOf(b.id).filter(l => !l.income).map(l => { const ex = hyps.find(h => h.t === "chg" && h.k === "bud" && h.id === l.id);
    const annual = simPerL(l) === "par an", share = jt && prOn() && (l.prorata || b.prorata) && bAccs(b).includes(jt) ? r : 1;
    return {l, b, annual, share, base: ex ? ex.amount : simNow(l)}; })).filter(x => simPerL(x.l) !== "par période");
  const [nv, setNv] = useState({});
  const mUntil = until ? monthsTo(td, until) : 12;
  const gain = x => { const d = Math.max(0, x.base - (nv[x.l.id] ?? x.base)) * x.share; return rec ? (x.annual ? d / 12 : d) : (x.annual ? d * Math.min(1, mUntil / 12) : d * Math.max(1, Math.floor(mUntil))); };
  const found = r2(rows.reduce((a, x) => a + gain(x), 0)), miss = Math.max(0, r2(need - found)), pct = Math.min(100, Math.round(found / (need || 1) * 100));
  const ch = rows.filter(x => (nv[x.l.id] ?? x.base) !== x.base);
  const stp = (x, dir) => setNv(o => { const s = x.annual ? 50 : 10, c = o[x.l.id] ?? x.base; return {...o, [x.l.id]: Math.max(0, r2(c + dir * s))}; });
  const add = () => { SIMPG.add && SIMPG.add(ch.map(x => ({hid: uid("h"), t: "chg", k: "bud", id: x.l.id, amount: nv[x.l.id], was: simNow(x.l), from}))); close(); };
  const Row = x => { const v = nv[x.l.id] ?? x.base, d = x.base - v;
    return html`<div class="row" style="min-height:64px" key=${x.l.id}><span class="grow" style="min-width:0"><div class="t1">${lineName(x.l)}</div><div class="t2">${x.b.name !== lineName(x.l) ? x.b.name + " · " : ""}${fmt0(x.base)} ${simPerL(x.l)}</div>
      ${d > 0 && html`<div class="t2" style="color:var(--pos);font-weight:600">−${fmt0(d)}${x.share < 1 ? " · ta part −" + fmt0(d * x.share) : ""}</div>`}</span>
      <span class="simstep"><button aria-label=${"Baisser " + lineName(x.l)} onClick=${() => stp(x, -1)}>−</button><span>${fmt0(v)}</span><button aria-label=${"Monter " + lineName(x.l)} onClick=${() => stp(x, 1)}>+</button></span></div>`; };
  const mo = rows.filter(x => !x.annual), an = rows.filter(x => x.annual);
  return html`<${Sheet} title=${"Trouver " + fmt0(need) + (rec ? " par mois" : "")} close=${close}>
    <section class=${"simverd " + (miss ? "p-peach" : "p-mint")} role="status">
      <div style="display:flex;justify-content:space-between;align-items:baseline;gap:8px"><b style="font-size:20px">${miss ? "Il manque encore " + fmt0(miss) : "C'est trouvé !"}</b><span style="font-size:14px;font-weight:700">${rec ? "par mois" : "d'ici le " + dayY(until)}</span></div>
      <div class="simbar2"><i style=${"width:" + pct + "%"}></i></div>
      <div style="font-size:13px;font-weight:600">${fmt0(found)} trouvés sur ${fmt0(need)}. Pécule ne choisit rien à ta place : baisse les budgets que tu veux.</div>
    </section>
    ${mo.length > 0 && html`<div class="sec-h"><h2>Tes budgets du mois</h2></div><div class="card">${mo.map(Row)}</div>`}
    ${an.length > 0 && html`<div class="sec-h"><h2>Enveloppes annuelles</h2></div><div class="card">${an.map(Row)}</div>`}
    ${!rows.length && html`<div class="card"><div class="empty"><b>Aucun budget</b>Crée des budgets pour pouvoir les baisser ici.</div></div>`}
    ${r < 1 && html`<div class="help">Un budget partagé du Joint ne te libère que ta part (${Math.round(r * 100)} % au prorata) : le compteur en tient compte.</div>`}
    <button class="btn pri" disabled=${!ch.length} onClick=${add}>${ch.length ? (ch.length > 1 ? "Ajouter ces " + ch.length + " baisses" : "Ajouter cette baisse") + " aux hypothèses" : "Baisse un budget pour commencer"}</button>
  </${Sheet}>`;
}

/* ============ Comptes ============ */
/* Cartes à débit différé rangées sous leur compte */
const kidsOf = (accs, id) => accs.filter(c => c.type === "carte" && c.linked === id);
const isKid = (accs, c) => c.type === "carte" && c.linked && accs.some(a => a.id === c.linked);
const nextDebit = c => cardDebitFor(c, today());
/* Prochain débit prévu d'une carte à débit différé (montant calculé par l'échéancier) */
const cardNext = c => { const t = today(), o = occurrences(addDays(t, 45)).find(o => o.card === c.id && o.date >= t); return o ? {amt: -o.amount, date: o.date, cut: o.cut} : null; };
/* Opérations de la carte pas encore validées (pointées), jusqu'à aujourd'hui */
const cardPending = id => { const t = today(); let n = 0, s = 0; for (const [x, v] of idx()[id] || []) { if (x.date > t || Math.abs(v) < 0.005) continue; const st = sideSt(x, id); if (st === "annulee" || st === "pointee" || st === "verrouillee") continue; n++; s += v; } return {n, amt: r2(-s)}; };
function accGroups(accs) {
  const out = [], byName = {};
  for (const a of accs) {
    let key, label;
    if (a.group) { key = "g:" + a.group; label = a.group; }
    else { const g = GROUPS.find(x => x[2].includes(a.type)) || GROUPS[0]; key = "t:" + g[0]; label = g[1]; }
    if (!byName[key]) { byName[key] = {key, label, list: [], custom: !!a.group}; out.push(byName[key]); }
    byName[key].list.push(a);
  }
  return out;
}
function CashStrip() {
  const ci = cashInfo(), due = dueNow();
  return html`<div style="display:flex;gap:10px">
    <button class="tile grow" style="border:0;text-align:left;background:linear-gradient(135deg,var(--hero),var(--hero2));color:#fff" onClick=${() => SHEET.open({type: "cash"})}>
      <div class="k" style="color:rgba(255,255,255,.8)">Cash fin ${MOIS[Number(ci.month.slice(5)) - 1]}</div><div class="v">${fmt(ci.cash)}</div></button>
    ${due.length > 0 && html`<button class="tile" style="border:0;text-align:left;min-width:110px" onClick=${() => NAV.tab("echeancier")}>
      <div class="k">À valider</div><div class="v" style="color:var(--accent)">${due.length}</div></button>`}
  </div>`;
}
function CashSheet({close}) {
  const ci = cashInfo(), t = today();
  const cashIds = accList().filter(inCash).map(a => a.id);
  const ser = cashIds.length ? dailySeries(cashIds, addDays(t, -30), eom(ym(t))) : null;
  return html`<${Sheet} title="Cash du mois" close=${close} left=${html`<button class="link" onClick=${close}>Fermer</button>`}>
    <section class="hero"><div class="lbl">Cash fin ${MOIS[Number(ci.month.slice(5)) - 1]}</div><div class="big">${fmt(ci.cash)}</div>
      <div class="hint">Ce qu'il te restera sur les comptes du quotidien une fois passées les échéances, les budgets et les cartes.</div>
      ${ser && html`<${AreaChart} series=${ser} split=${t} light />`}
      <div class="brk">
        <span>Sur tes comptes aujourd'hui</span><span class="v">${fmt(ci.now)}</span>
        <span>Rentrées prévues</span><span class="v">${fmt(ci.inc, true)}</span>
        <span>Sorties prévues (budgets compris)</span><span class="v">${fmt(ci.out)}</span>
        ${ci.bud > 0 && html`<span>Autres budgets à dépenser</span><span class="v">${fmt(-ci.bud)}</span>`}
        ${ci.useCards && html`<span>Encours cartes, débit le mois prochain</span><span class="v">${fmt(-ci.cards)}</span>`}
      </div></section>
  </${Sheet}>`;
}
/* ============ Vue d'ensemble ============ */
const mainAcc = () => { const id = S().mainAcc; return A().acc[id] && !A().acc[id].hidden ? id : (accList().find(a => isJoint(a.id)) || accList().find(inCash) || accList()[0])?.id; };
function glanceState(id) {
  return memo("glance" + id, () => {
    const a = A().acc[id], t = today(), k = ym(t), [ps, E0] = accPeriod(a), E = restEndOf(a);
    const cardIds = Object.values(A().acc).filter(c => c.type === "carte" && c.linked === id).map(c => c.id);
    const scope = new Set([id, ...cardIds]);
    const b = shownBal(a), bAll = balance(id), occ = occurrences(E);
    const eomB = r2(balance(id, {upTo: E}) + occ.reduce((s, o) => s + amtFor(o, id), 0));
    const span = [3, 6, 12, 24].includes(Number(S().glanceSpan)) ? Number(S().glanceSpan) : 12;
    const ser = a.type === "pret" ? null : dailySeries([id], t, addMonths(t, span));
    const lim = accLim(a);
    const lowPt = ser && inCash(a) ? ser.find(p => p[0] >= t && p[0] <= E && p[1] < lim) : null;
    const lines = budgets().filter(bd => { const ba = bAccs(bd); return !ba.length || ba.some(x => scope.has(x)); }).flatMap(bd => linesOf(bd.id).filter(l => !l.income).map(l => lineAt(l, t)).filter(x => x && x.bud > 0));
    const over = lines.filter(x => x.act > x.bud);
    const bTot = r2(lines.reduce((s, x) => s + x.bud, 0)), bAct = r2(lines.reduce((s, x) => s + x.act, 0));
    const dN = daysBetween(ps, E0) + 1, dNow = daysBetween(ps, t) + 1, elapsed = dNow / dN;
    const pace = bTot ? r2(bAct - bTot * elapsed) : 0;
    const due = dueNow().filter(o => sides(o).some(([x]) => scope.has(x)));
    const uncat = Object.values(A().tx).filter(x => scope.has(x.account) && x.st !== "annulee" && x.date >= ps && x.date <= t && (x.splits || []).some(sp => !sp.cat && !sp.to)).length;
    const todo = due.length + uncat;
    let lvl = "ok", title = "Tout roule", sub = a.type === "carte" ? "Rien d'anormal sur cette carte." : a.restNext || E !== eom(k) ? "Ce compte tient jusqu'au " + dayShort(E) + "." : "Ce compte tient jusqu'à la fin du mois.";
    if (lowPt) { lvl = "bad"; title = `Sous ${fmt0(lim)} le ${dayShort(lowPt[0])}`; sub = `Solde prévu ce jour-là : ${fmt(lowPt[1])}. Pense à un virement avant.`; }
    else if (over.length) { lvl = "warn"; title = over.length === 1 ? `Budget ${lineName(over[0].l)} dépassé` : `${over.length} budgets dépassés`; sub = over.map(x => `${lineName(x.l)} +${fmt0(x.act - x.bud)}`).join(" · "); }
    else if (bTot && pace > bTot * .1) { lvl = "warn"; title = "Tu dépenses un peu vite"; sub = `${fmt0(pace)} d'avance sur le rythme des budgets de ce compte.`; }
    else if (due.length) { lvl = "warn"; title = due.length + " échéance" + (due.length > 1 ? "s" : "") + " à valider"; sub = due.slice(0, 3).map(o => o.name).join(", "); }
    else if (uncat) { lvl = "warn"; title = uncat + " opération" + (uncat > 1 ? "s" : "") + " à ranger"; sub = "Sans catégorie, elles échappent aux budgets."; }
    const inR = (x, f, to) => x.date >= f && x.date <= to;
    const spent = (f, to) => { let e = 0; for (const x of Object.values(A().tx)) { if (x.st === "annulee" || !scope.has(x.account) || !inR(x, f, to)) continue; for (const sp of x.splits || []) if (!sp.to && !sp.noRep && (sp.amount < 0 || sp.refund)) e -= sp.amount; } return r2(e); };
    const income = (f, to) => { let e = 0; for (const x of Object.values(A().tx)) { if (x.st === "annulee" || !inR(x, f, to)) continue; if (x.account === id) { for (const sp of x.splits || []) if (!sp.to && sp.amount > 0 && !sp.refund) e += sp.amount; } else if (!cardIds.includes(x.account)) for (const sp of x.splits || []) if (sp.to === id) e -= sp.amount; } return r2(e); };
    const pps = accPeriod({...a, restEnd: null}, addDays(ps, -1))[0];
    const sNow = spent(ps, E0), sPrev = spent(pps, addDays(pps, dNow - 1)), inNow = income(ps, E0);
    return {a, b, bAll, eomB, span, ser, lvl, title, sub, lines, bTot, bAct, elapsed, dNow, dN, pace, todo, due, uncat, sNow, sPrev, inNow, prevOk: addDays(ps, -1) >= (S().start || "2000-01-01"), cardIds, ps, pe: E};
  });
}
function Ring({pct, size = 54, stroke = 6, color = "var(--accent)", children}) {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r, p = Math.max(0, Math.min(1, pct));
  return html`<span style=${`position:relative;width:${size}px;height:${size}px;flex:none;display:inline-grid;place-items:center`}>
    <svg width=${size} height=${size} style="position:absolute;inset:0;transform:rotate(-90deg)" aria-hidden="true"><circle cx=${size / 2} cy=${size / 2} r=${r} fill="none" stroke="var(--surface2)" stroke-width=${stroke} /><circle cx=${size / 2} cy=${size / 2} r=${r} fill="none" stroke=${color} stroke-width=${stroke} stroke-linecap="round" stroke-dasharray=${`${c * p} ${c}`} /></svg>
    <span style="position:relative;font-size:12px;font-weight:800">${children}</span></span>`;
}
const BUD_COLORS = ["#2F6FED","#F0A52E","#13A38A","#E3579A","#7B61FF","#F2643D","#0EA5C6","#3BA55C","#D2486E","#B7791F"];
/* Maquette R : famille pastel la plus proche d'une couleur (budget, catégorie) */
function pfam(col) {
  let h0 = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(col || "").trim())?.[1]; if (!h0) return "sky";
  if (h0.length === 3) h0 = h0.replace(/./g, c => c + c);
  const n = parseInt(h0, 16), r = (n >> 16) / 255, g = (n >> 8 & 255) / 255, b = (n & 255) / 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  if (d < .12) return "sky";
  /* v129 (piste C, choix de Nicolas) : plus de « famille la plus proche » (un bleu, un turquoise et un vert d'eau finissaient dans le même bleu) ;
     chaque couleur a sa propre famille « c » + hex : fond = teinte légère de la couleur, texte = la couleur foncée, rond, anneau et barre = la couleur vive */
  return pvReg(h0.toLowerCase());
}
const PV_SEEN = new Set();
function pvReg(hx) {
  const k = "c" + hx;
  if (!PV_SEEN.has(hx)) {
    PV_SEEN.add(hx);
    let el = document.getElementById("pv-css"); if (!el) { el = document.createElement("style"); el.id = "pv-css"; document.head.appendChild(el); }
    const c = "#" + hx, dk = `--p-${k}:color-mix(in srgb,${c} 26%,#13141D);--pi-${k}:color-mix(in srgb,${c} 48%,#fff)`;
    el.textContent += `:root{--p-${k}:color-mix(in srgb,${c} 15%,#fff);--pi-${k}:color-mix(in srgb,${c} 62%,#000)}`
      + `@media (prefers-color-scheme: dark){:root:not([data-theme="light"]){${dk}}}:root[data-theme="dark"]{${dk}}`
      + `.p-${k}{--pc:${c};--pcon:#fff;--pb:var(--p-${k});--pi:var(--pi-${k})}`;
  }
  return k;
}
const CARD_FAMS = ["lilac", "peach", "mint", "rose"];
/* v129 : la tuile d'une carte prend la couleur de la carte ; deux cartes de même couleur (ou sans couleur) gardent les anciennes familles, pour rester distinctes */
const cardFam = (cards, i) => { const col = x => String(x.color || "").toLowerCase(), c = col(cards[i]);
  return /^#[0-9a-f]{6}$/.test(c) && !cards.some((x, j) => j !== i && col(x) === c) ? pfam(c) : CARD_FAMS[i % CARD_FAMS.length]; };
const budColor = b => b.color || BUD_COLORS[(budgets(true).findIndex(x => x.id === b.id) + BUD_COLORS.length) % BUD_COLORS.length];
/* v116 (maquette A « le mois sous les vignettes ») : sous le montant d'une vignette de l'accueil, la période à laquelle il se rapporte */
function bdgWhen(ls, st) {
  if (!ls || !ls.length) return "";
  if (ls.every(x => x.ps.slice(8) === "01" && x.pe === eom(ym(x.ps))) && new Set(ls.map(x => ym(x.ps))).size === 1) {
    const m = MOIS[Number(ls[0].ps.slice(5, 7)) - 1]; return (st === "over" ? "dépassé en " : st === "done" ? "en " : "reste en ") + m; }
  const all = ls.filter(x => x.l.first).map(x => dueDay(x.l, x.pe)).sort(), t = today(), due = all.filter(d => d >= t);
  const d = (due.length ? due : all)[0];
  const nb = x => dayShort1(x).replace(/\s/g, "\u00a0");
  if (d) return (ls.length > 1 ? "prochaine le " : "pour le ") + nb(d);
  return "jusqu'au " + nb(ls.map(x => x.pe).sort()[0]);
}
function BudgetCursors({id, cardIds, card}) {
  const t = today(), scope = new Set([id, ...(cardIds || [])]);
  const rows = budgets().filter(bd => { const ba = bAccs(bd); return !ba.length || ba.some(x => scope.has(x)); }).map(bd => {
    const ls = linesOf(bd.id).filter(l => !l.income).map(l => lineAt(l, t)).filter(x => x && x.bud > 0);
    if (!ls.length) {
      const fut = linesOf(bd.id).filter(l => !l.income && l.start > t && (!l.end || l.end >= l.start));
      if (!fut.length) return null;
      const st = fut.reduce((m, l) => l.start < m ? l.start : m, fut[0].start);
      const tot = r2(fut.filter(l => l.start === st).map(l => lineAt(l, st)).filter(Boolean).reduce((s2, x) => s2 + x.bud, 0));
      return {bd, ls: [], tot, act: 0, el: 0, col: budColor(bd), soon: st};
    }
    /* v133 (demande de Nicolas, maquette « accueil du LDDS ») : un budget à plusieurs enveloppes (Vacances : Hiver, Printemps, Été) ne montre
       sur l'accueil que la prochaine à partir (date de dépense à venir la plus proche, sinon celle qui finit le plus tôt) ; l'écran du budget garde toutes les enveloppes */
    if (card && ls.length > 1 && (new Set(ls.map(x => x.pe)).size > 1 || ls.some(x => x.l.first))) {
      const due = x => x.l.first ? dueDay(x.l, x.pe) : null;
      const nx = ls.filter(x => due(x) && due(x) >= t).sort((p, q) => due(p).localeCompare(due(q)))[0] || ls.slice().sort((p, q) => p.pe.localeCompare(q.pe))[0];
      const el1 = Math.min(1, Math.max(0, (daysBetween(nx.ps, t) + 1) / (daysBetween(nx.ps, nx.pe) + 1)));
      return {bd, ls: [nx], tot: r2(nx.bud), act: r2(nx.act), el: el1, col: budColor(bd), env: capF(lineName(nx.l)), envDue: due(nx) || nx.pe};
    }
    const tot = r2(ls.reduce((s2, x) => s2 + x.bud, 0)), act = r2(ls.reduce((s2, x) => s2 + x.act, 0));
    const el = ls.reduce((s2, x) => s2 + x.bud * Math.min(1, Math.max(0, (daysBetween(x.ps, t) + 1) / (daysBetween(x.ps, x.pe) + 1))), 0) / tot;
    return {bd, ls, tot, act, el, col: budColor(bd)};
  }).filter(Boolean).sort((a, b) => (!!a.soon - !!b.soon) || (a.bd.order ?? 0) - (b.bd.order ?? 0));
  if (!rows.length) return null;
  const body = html`<div style="margin-top:10px;display:flex;flex-direction:column;gap:12px;position:relative">
    ${rows.map(r => { const pct = Math.min(1, r.act / r.tot), over = r.act > r.tot, pace = r.tot * Math.max(r.el, .05), ratio = r.act / pace;
      const stc = `color-mix(in srgb, ${r.col} var(--bmix), white)`, fast = !over && !r.soon && ratio > 1.1 && r.act < r.tot, ahead = r.act > r.tot * r.el * 1.1, done = !over && !r.soon && r.tot - r.act < 0.005;
      return html`<button onClick=${() => NAV.push({v: "budget", id: r.bd.id})} aria-label=${r.soon ? `${r.bd.name} : commence le ${dayShort(r.soon)}, ${fmt0(r.tot)}` : `${r.bd.name} : ${fmt0(r.act)} sur ${fmt0(r.tot)}`} style="border:0;background:none;padding:0;text-align:left;width:100%;color:inherit">
        <span style="display:flex;align-items:center;gap:8px;font-size:14px"><span aria-hidden="true" style=${"width:10px;height:10px;border-radius:5px;flex:none;background:" + stc}></span><b class="grow" style="font-weight:700;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${r.bd.name}</b>
          <span class="muted" style="font-weight:600">${r.soon ? `commence le ${dayShort(r.soon)} · ${fmt0(r.tot)}` : over ? html`<b style="color:var(--neg)">+${fmt0(r.act - r.tot)}</b>` : done ? html`<span>Épuisé</span>` : html`<span style="color:var(--ink)">${fast ? html`<span style="color:var(--warn)" title="Dépensé plus vite que prévu">⚡ </span>` : ""}Reste ${fmt0(r.tot - r.act)}</span>`}</span></span>
        <span style=${`display:block;position:relative;height:10px;margin-top:6px;border-radius:6px;transition:background .3s;background:color-mix(in srgb, ${stc} 22%, var(--surface2))`}>
          <span style=${`position:absolute;inset:0 auto 0 0;width:${pct * 100}%;border-radius:6px;transition:width .3s, background .3s;background:${over ? "var(--neg)" : stc};opacity:${done ? .5 : 1}`}></span></span>
      </button>`; })}
  </div>`;
  const rest = r2(rows.filter(r => !r.soon).reduce((s2, r) => s2 + Math.max(0, r.tot - r.act), 0));
  if (card) return html`<section><div class="sec-h" style="align-items:center"><h2 style="display:flex;align-items:center;gap:8px">Budgets</h2><button class="link" style="font-size:14px" onClick=${() => NAV.tab("budgets")}>Tout voir</button></div>
    <div class="bgrid2 bbubs">${rows.map(r => { const over = r.act > r.tot, left = r2(r.tot - r.act), done = !over && !r.soon && left < 0.005;
      const when = r.soon ? "" : r.env ? r.env + " · " + dayShort1(r.envDue).replace(/\s/g, "\u00a0") : bdgWhen(r.ls, over ? "over" : done ? "done" : ""), BC = 2 * Math.PI * 40, frac = r.soon || done ? 0 : over ? 1 : Math.max(0, left / r.tot);
      /* v125 (maquette A « les bulles ») : une bulle par budget, l'anneau se vide à mesure qu'on dépense ; v127 : dépassé = la bulle garde sa couleur, seul le montant passe en rouge */
      return html`<button class=${"bpill pc p-" + pfam(r.col) + (over ? " over" : "")} onClick=${() => NAV.push({v: "budget", id: r.bd.id})} aria-label=${r.bd.name + " : " + (r.soon ? "commence le " + dayShort(r.soon) + ", " + fmt0(r.tot) : (over ? "dépassé de " + fmt(-left) : done ? "épuisé" : "reste " + fmt(left)) + (when ? ", " + when : ""))}>
        <span class="bb-c" aria-hidden="true"><svg viewBox="0 0 96 96"><circle cx="48" cy="48" r="46" class="bb-bg" /><circle cx="48" cy="48" r="40" class="bb-tr" /><circle cx="48" cy="48" r="40" class="bb-on" stroke-dasharray=${(BC * frac).toFixed(1) + " " + BC.toFixed(1)} transform="rotate(-90 48 48)" /></svg>
          <span class="bb-in"><span class="bb-k">${r.soon ? "à venir" : over ? "dépassé" : done ? "épuisé" : "reste"}</span>${(v => html`<span class=${"bb-v" + (v.length > 7 ? " long" : "")}>${v}</span>`)(r.soon ? fmt0(r.tot) : over ? "+" + fmt0(-left) : done ? "0 €" : fmt0(left))}</span></span>
        <span class="bpn">${r.bd.name}</span>
        ${r.soon ? html`<span class="bb-s">à partir du ${dayShort(r.soon)}</span>` : when ? html`<span class="bwhen bb-s">${when}</span>` : html`<span class="bb-s">sur ${fmt0(r.tot)}</span>`}
      </button>`; })}</div></section>`;
  return body;
}
function BudgetBar({g}) {
  const rows = g.lines.slice().sort((x, y) => y.bud - x.bud);
  const col = x => x.l.cat === "__other__" ? "#8A93AD" : catColor(x.l.cat);
  return html`<div style="margin-top:12px;position:relative">
    <div style="display:flex;justify-content:space-between;font-size:12px;font-weight:700;color:var(--muted)"><span>Budgets : ${fmt0(g.bAct)} sur ${fmt0(g.bTot)}</span><span>Jour ${g.dNow}/${g.dN}</span></div>
    <div style="position:relative;display:flex;gap:2px;height:12px;margin-top:6px" role="img" aria-label=${"Budgets du mois : " + rows.map(x => `${lineName(x.l)} ${fmt0(x.act)} sur ${fmt0(x.bud)}`).join(", ")}>
      ${rows.map(x => { const c = col(x), f = Math.min(1, x.act / x.bud); return html`<button onClick=${() => NAV.push({v: "line", id: x.l.id})} aria-label=${lineName(x.l)} style=${`flex:${x.bud} 1 0;min-width:6px;border:0;padding:0;border-radius:4px;overflow:hidden;position:relative;background:color-mix(in srgb, ${c} 22%, var(--surface2));${x.act > x.bud ? "box-shadow:0 0 0 2px var(--neg)" : ""}`}><span style=${`position:absolute;inset:0 auto 0 0;width:${f * 100}%;background:${c}`}></span></button>`; })}
      <span style=${`position:absolute;top:-3px;bottom:-3px;left:calc(${g.elapsed * 100}% - 1px);width:2px;border-radius:2px;background:var(--ink);opacity:.6;pointer-events:none`}></span>
    </div>
    <div style="display:flex;flex-wrap:wrap;gap:6px 12px;margin-top:8px">${rows.map(x => html`<button onClick=${() => NAV.push({v: "line", id: x.l.id})} style="border:0;background:none;padding:0;display:inline-flex;align-items:center;gap:5px;font-size:12px;font-weight:600;color:var(--muted)"><i style=${`width:9px;height:9px;border-radius:3px;background:${col(x)};display:inline-block`}></i>${lineName(x.l)} <b style=${"color:" + (x.act > x.bud ? "var(--neg)" : "var(--ink)")}>${Math.round(x.act / x.bud * 100)} %</b></button>`)}</div>
    <div class="t2" style="margin-top:6px;white-space:normal">${Math.abs(g.pace) < g.bTot * .03 ? "Pile dans le rythme." : g.pace > 0 ? `${fmt0(g.pace)} d'avance sur le rythme : le trait marque où tu devrais en être aujourd'hui.` : `${fmt0(-g.pace)} de marge sur le rythme.`}</div>
  </div>`;
}
/* Jour de fin du restant ↔ jour de début du mois du compte (resetDay = lendemain) */
const RESET_OPTS = [[1, "dernier jour du mois"], [31, "avant-dernier jour du mois"], ...Array.from({length: 29}, (_, i) => [i + 2, (i === 0 ? "1er" : i + 1) + " de chaque mois" + (i + 1 >= 28 ? " (ou fin février)" : "")])];
function ResetSheet({id, close}) {
  const a = A().acc[id];
  const [day, setDay] = useState(Number(a.resetDay) || 1), [custom, setCustom] = useState(a.restEnd && a.restEnd >= today() ? a.restEnd : ""), [useC, setUseC] = useState(!!(a.restEnd && a.restEnd >= today())), [nxt, setNxt] = useState(!!a.restNext);
  const tmp = {...a, resetDay: day, restEnd: useC ? custom : null, restNext: nxt}, preview = accPeriod(tmp), pEnd = restEndOf(tmp);
  const save = () => { Store.put({...A().acc[id], resetDay: Number(day) || 1, restEnd: useC && custom ? custom : null, restNext: nxt}); close(); toast("Restant calculé jusqu'au " + dayShort(pEnd)); };
  const sal = Object.values(A().sch).filter(x => x.amount > 0 && (x.account === id || (x.splits || []).some(sp => sp.to === id))).sort((p, q) => q.amount - p.amount)[0];
  return html`<${Sheet} title="Fin du restant" close=${close} right=${html`<button class="link" onClick=${save}>Enregistrer</button>`}>
    <div class="help">Choisis le jour où tu veux connaître ton restant, chaque mois. Le tableau de bord affiche un point du graphe à cette date, et le rythme des dépenses suit cette période.</div>
    <${Field} label="Restant calculé jusqu'au" id="rs-d"><select id="rs-d" value=${day} onChange=${e => setDay(Number(e.target.value))}>${RESET_OPTS.map(([v, l]) => html`<option value=${v}>${l}</option>`)}</select></${Field}>
    <div class="lb" id="rs-m">Quel mois ?</div>
    <${Seg} v=${nxt ? "n" : "c"} set=${v => setNxt(v === "n")} opts=${[["c", "Ce mois-ci"], ["n", "Le mois suivant"]]} />
    <div class="help" style="margin-top:-4px">${nxt ? `Pendant tout ${MOIS[Number(today().slice(5, 7)) - 1]}, l'accueil montre ce qu'il restera le ${dayShort(pEnd).replace(/\.$/, "")}. Pratique avec une carte à débit différé : le débit de tes achats du mois est compté.` : "Le restant s'arrête dans le mois en cours (ou au début du suivant selon le jour choisi)."}</div>
    ${sal && Number(sal.next.slice(8)) !== day && Number(sal.next.slice(8)) <= 28 && Number(sal.next.slice(8)) > 1 && html`<button class="chip" style="align-self:flex-start" onClick=${() => setDay(Number(sal.next.slice(8)))}>Veille de « ${sal.name} » : le ${Number(sal.next.slice(8)) - 1}</button>`}
    <${Toggle} on=${useC} set=${setUseC} label="Ce mois-ci, jusqu'à une date précise" sub="Par exemple si la paie arrive plus tôt. Revient au calcul habituel une fois la date passée." />
    ${useC && html`<${Field} label="Restant calculé jusqu'au" id="rs-c"><input id="rs-c" type="date" min=${today()} value=${custom} onInput=${e => setCustom(e.target.value)} /></${Field}>`}
    <div class="card pad"><div class="kv"><span>Restant calculé jusqu'au</span><span>${dayShort(pEnd)}${pEnd.slice(0, 4) !== today().slice(0, 4) ? " " + pEnd.slice(0, 4) : ""}</span></div><div class="kv"><span>Jours restants</span><span>${Math.max(0, daysBetween(today(), pEnd))}</span></div>${!nxt && html`<div class="kv"><span>Période en cours</span><span>${dayShort(preview[0])} → ${dayShort(preview[1])}</span></div>`}</div>
    <div class="help">Pour que les budgets suivent le même rythme, mets aussi leurs lignes au même jour de début (fiche budget › Changer les dates).</div>
    <button class="btn pri" onClick=${save}>Enregistrer</button>
  </${Sheet}>`;
}
function monoPath(P) {
  const n = P.length; if (n < 2) return "";
  const d = [], m = new Array(n).fill(0);
  for (let i = 0; i < n - 1; i++) d.push((P[i + 1][1] - P[i][1]) / ((P[i + 1][0] - P[i][0]) || 1));
  m[0] = d[0]; m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;
  for (let i = 0; i < n - 1; i++) { if (d[i] === 0) { m[i] = 0; m[i + 1] = 0; continue; } const a = m[i] / d[i], b = m[i + 1] / d[i], h = a * a + b * b; if (h > 9) { const t = 3 / Math.sqrt(h); m[i] = t * a * d[i]; m[i + 1] = t * b * d[i]; } }
  let p = `M${P[0][0].toFixed(1)},${P[0][1].toFixed(1)}`;
  for (let i = 0; i < n - 1; i++) { const dx = (P[i + 1][0] - P[i][0]) / 3; p += `C${(P[i][0] + dx).toFixed(1)},${(P[i][1] + m[i] * dx).toFixed(1)} ${(P[i + 1][0] - dx).toFixed(1)},${(P[i + 1][1] - m[i + 1] * dx).toFixed(1)} ${P[i + 1][0].toFixed(1)},${P[i + 1][1].toFixed(1)}`; }
  return p;
}
function niceStep(range, n) { const raw = range / Math.max(1, n), p = Math.pow(10, Math.floor(Math.log10(raw || 1))); for (const k of [1, 2, 2.5, 5, 10]) if (k * p >= raw) return k * p; return 10 * p; }
const fmtAxis = v => { const a = Math.abs(v), sg = v < 0 ? "−" : ""; if (a >= 1e6) return sg + (Math.round(a / 1e5) / 10).toString().replace(".", ",") + " M€"; if (a >= 1000) return sg + (Math.round(a / 100) / 10).toString().replace(".", ",") + " k€"; return sg + Math.round(a) + " €"; };
/* Courbe épurée de la maquette : zéro en pointillés, bleu au-dessus, orange en dessous, point bas marqué */
function MaqChart({pts}) {
  if (!pts || pts.length < 2) return null;
  const W = 340, H = 118, pad = 10, vals = pts.map(p => p[1]);
  const mn = Math.min(0, ...vals), mx = Math.max(0, ...vals);
  const y = v => pad + (H - 2 * pad) * (1 - (v - mn) / ((mx - mn) || 1)), x = i => 6 + i * (W - 12) / (pts.length - 1), y0 = y(0);
  const line = pts.map((p, i) => x(i).toFixed(1) + "," + y(p[1]).toFixed(1)).join(" ");
  const area = `${x(0)},${y0} ${line} ${x(pts.length - 1)},${y0}`;
  const li = vals.indexOf(Math.min(...vals)), id0 = "m" + Math.random().toString(36).slice(2, 7);
  const dots = [pts.length - 1, ...(vals[li] < 0 && li !== pts.length - 1 ? [li] : [])];
  return html`<svg viewBox=${`0 0 ${W} ${H}`} style="width:100%;height:auto;display:block;margin:4px 0 2px" role="img" aria-label=${"Restant prévu : " + pts.map(p => dayShort(p[0]) + " " + fmt0(p[1])).join(", ")}>
    <defs><clipPath id=${id0 + "a"}><rect x="0" y="0" width=${W} height=${y0} /></clipPath><clipPath id=${id0 + "b"}><rect x="0" y=${y0} width=${W} height=${H} /></clipPath></defs>
    <polygon points=${area} fill="var(--accent)" fill-opacity=".10" clip-path=${`url(#${id0}a)`} />
    <polygon points=${area} fill="var(--low)" fill-opacity=".14" clip-path=${`url(#${id0}b)`} />
    <line x1="0" x2=${W} y1=${y0} y2=${y0} stroke="var(--muted)" stroke-opacity=".45" stroke-width="1" stroke-dasharray="3 4" />
    <polyline points=${line} fill="none" stroke="var(--accent)" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" clip-path=${`url(#${id0}a)`} />
    <polyline points=${line} fill="none" stroke="var(--low)" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" clip-path=${`url(#${id0}b)`} />
    ${dots.map(i => html`<circle cx=${x(i)} cy=${y(vals[i])} r="4.5" fill=${vals[i] < 0 ? "var(--low)" : "var(--accent)"} stroke="var(--surface)" stroke-width="2" />`)}
  </svg>`;
}
/* Guide pas à pas de Pécule (6 chapitres) */
const GUIDE = [
  {id: "acc", icon: "home", title: "L'accueil", hint: "Ce que tu peux dépenser, d'un coup d'œil", min: 2, steps: [
    ["Choisis un compte", "Touche le nom du compte en haut. Les cartes à débit différé sont rangées sous leur compte, avec leur date de débit.", [["pill", "Compte courant ⌄"]]],
    ["Lis le restant", "« Tu peux encore dépenser » : ce qu'il te restera à la date choisie, une fois passées les opérations prévues et le reste des budgets. Touche « jusqu'au … » pour changer la date.", [["small", "Tu peux encore dépenser"], ["big", "50,41 €"], ["small", "jusqu'au 24 nov."]]],
    ["Valide tes opérations", "« Solde validé » est le solde de ta banque. Les opérations pas encore pointées sont sur la page du compte (onglet Comptes), « À valider » en haut. Touche le petit rond pour valider.", [["row", "4|Pharmacie|−18,60 €"]]],
    ["Tes budgets d'un coup d'œil", "Dessous, une vignette par budget : ce qui reste et le mois. Touche-en une pour l'ouvrir ; « Tout voir » mène à l'onglet Budgets. Les opérations à venir sont sur la page du compte.", [["bar", "Cash / Retrait|84|24,31 €"]]]]},
  {id: "add", icon: "plus", title: "Saisir", hint: "Le gros bouton +, tout sur une page", min: 2, steps: [
    ["Touche le gros +", "Au centre du menu. En haut, choisis Dépense, Revenu ou Virement.", [["chips", "Dépense|Revenu|Virement"]]],
    ["Tape le montant", "Le montant s'écrit en grand. Tu peux taper un calcul : 40 + 2,10.", [["small", "Montant"], ["big", "12,50 €"]]],
    ["Touche une habitude", "Sous « Chez qui ? », tes libellés habituels : un toucher remplit la catégorie et le compte, et le montant de la dernière fois s'il est vide.", [["chips", "Boulangerie|Marché|Pharmacie"]]],
    ["Vérifie et enregistre", "Catégorie, compte et date sont des pastilles : « Toutes › » ouvre toutes les catégories. « Plus d'options » pour ventiler ou ajouter une note ; « Échéance », en bas, pour ce qui revient.", [["btn", "Enregistrer"]]]]},
  {id: "ech", icon: "repeat", title: "L'échéancier", hint: "Ce qui revient, mois après mois", min: 3, steps: [
    ["Ouvre l'échéancier", "Onglet Prévisions, puis « Échéancier ». Choisis le compte avec les pastilles en haut.", [["chips", "Courant|Joint|LDDS"]]],
    ["Une règle, une ligne", "Chaque échéance apparaît une seule fois, à sa prochaine date, rangée en début, milieu ou fin de mois.", [["row", "18|Orange · chaque mois|−20,99 €"]]],
    ["Modifier, sauter, supprimer", "Touche une échéance : ses 3 prochaines dates et les boutons Modifier, Sauter la prochaine, Supprimer.", [["btn", "Sauter la prochaine"]]],
    ["Ce que Pécule calcule seul", "Les débits des cartes, le 50/50 du compte joint et le prêt sont calculés automatiquement : rien à saisir.", [["small", "⚙︎ Débit de la carte · le 4 de chaque mois"]]]]},
  {id: "bud", icon: "target", title: "Les budgets", hint: "Des enveloppes pour chaque mois", min: 2, steps: [
    ["Une enveloppe par poste", "Un budget fixe un montant par mois pour une ou plusieurs catégories, sur un compte. Par exemple Courses, 1 000 € sur le compte joint.", [["bar", "Courses|51|512,10 €"]]],
    ["Le reste se lit en couleur", "Sur l'accueil, chaque carte montre ce qui reste. « Épuisé » quand tout est dépensé, « Dépassé de » au-delà.", [["bar", "Cash / Retrait|84|24,31 €"]]],
    ["Le reste compte dans le restant", "Ce qui reste dans une enveloppe est déduit du restant : tu ne le dépenses pas deux fois.", [["small", "Restant = solde − prévu − reste des budgets"]]]]},
  {id: "prev", icon: "trend", title: "Les prévisions", hint: "Ton compte sur 12 mois", min: 1, steps: [
    ["Une barre par période", "Onglet Prévisions : le restant en fin de chaque période, sur 12 mois. Touche une barre pour lire le montant.", [["bars", "50|-65|-26|67|70|72"]]],
    ["L'orange, c'est le découvert", "Une barre orange signale une période où le compte passerait sous zéro. À anticiper !", [["small", "Point bas : −65 € en déc."]]]]},
  {id: "cpt", icon: "wallet", title: "Comptes et réglages", hint: "Cartes, apparence, annuler une erreur", min: 2, steps: [
    ["Tes comptes et leurs cartes", "Onglet Comptes : chaque carte à débit différé sous son compte. Les débits tombent le 4 du mois suivant.", [["nest", "Compte joint|Carte A · Carte B"]]],
    ["Jour, nuit ou automatique", "Le bouton rond en haut de Comptes passe d'un mode à l'autre. Automatique suit ton iPhone.", [["chips", "Auto|Jour|Nuit"]]],
    ["Une erreur ? On annule", "Réglages › « Annuler une modification » : chaque changement peut être défait, même une suppression.", [["btn", "Annuler une modification"]]]]}
];
const GUIDE_COL = ["#2F5BEA", "#64748B", "#7C3AED", "#E8604C", "#0E9F6E", "#F59E0B"];
function GuideIll({k, v}) {
  if (k === "small") return html`<span style="font-size:13px;color:var(--muted);text-align:center">${v}</span>`;
  if (k === "big") return html`<span style="font-family:var(--display);font-size:34px;font-weight:700;letter-spacing:-0.02em">${v}</span>`;
  if (k === "pill") return html`<span class="accpill" style="height:36px">${v}</span>`;
  if (k === "btn") return html`<span style="height:40px;padding:0 18px;border-radius:12px;background:var(--accent);color:var(--surface);font-size:14px;font-weight:600;display:flex;align-items:center">${v}</span>`;
  if (k === "row") { const [a, b, c] = v.split("|"); return html`<span style="width:100%;display:flex;align-items:center;gap:10px;background:var(--surface);border-radius:12px;padding:10px 12px"><b style="font-size:16px;width:22px;text-align:center">${a}</b><span style="flex:1;font-size:14px;font-weight:600">${b}</span><span style="font-size:14px;font-weight:600">${c}</span><span style="width:16px;height:16px;border-radius:8px;border:2px solid var(--line)"></span></span>`; }
  if (k === "switch") return html`<span style="width:100%;display:flex;justify-content:space-between;align-items:center;background:var(--surface);border-radius:12px;padding:10px 12px;font-size:14px">${v}<span class="wsw on" style="width:40px;height:24px;padding:2px"><i style="width:20px;height:20px"></i></span></span>`;
  if (k === "bar") { const [a, p, r] = v.split("|"); return html`<span style="width:100%;background:var(--surface);border-radius:12px;padding:10px 12px;display:flex;flex-direction:column;gap:6px"><span style="display:flex;justify-content:space-between;font-size:13px;font-weight:600"><span>${a}</span><span>Reste ${r}</span></span><span style="display:block;height:6px;border-radius:3px;background:color-mix(in srgb,var(--accent) 15%,transparent)"><span style=${`display:block;height:6px;border-radius:3px;background:var(--accent);width:${p}%`}></span></span></span>`; }
  if (k === "bars") { const vals = v.split("|").map(Number), mx = Math.max(...vals.map(Math.abs)); return html`<span style="display:flex;align-items:center;gap:6px;height:70px;width:70%">${vals.map(x => html`<span style=${`flex:1;border-radius:4px;align-self:${x >= 0 ? "flex-start" : "flex-end"};margin-${x >= 0 ? "top" : "bottom"}:${(35 - Math.abs(x) / mx * 33).toFixed(0)}px;height:${(Math.abs(x) / mx * 33).toFixed(0)}px;background:${x < 0 ? "var(--low)" : "var(--accent)"}`}></span>`)}</span>`; }
  if (k === "nest") { const [a, b] = v.split("|"); return html`<span style="display:flex;flex-direction:column;gap:4px;align-items:flex-start"><span style="padding:8px 12px;border-radius:10px;background:var(--surface);font-size:13px;font-weight:700">${a}</span><span style="margin-left:18px;padding:8px 12px;border-radius:10px;background:var(--surface);font-size:13px;color:var(--muted);border-left:2px solid var(--line)">${b}</span></span>`; }
  return html`<span style="display:flex;flex-wrap:wrap;gap:6px;justify-content:center">${v.split("|").map((t, i) => html`<span style=${k === "tiles" ? "padding:10px 12px;border-radius:12px;background:var(--surface);font-size:13px;font-weight:600;border:1px solid var(--line)" : "padding:7px 14px;border-radius:16px;font-size:13px;font-weight:600;" + (i === 0 ? "background:var(--ink);color:var(--surface)" : "background:var(--surface);border:1px solid var(--line)")}>${t}</span>`)}</span>`;
}
function GuideView() {
  const [ch, setCh] = useState(null), done = S().guideDone || {}, nDone = GUIDE.filter(c => done[c.id]).length;
  const mark = id => Store.put({...S(), k: "set", id: "set_main", guideDone: {...done, [id]: true}});
  useEffect(() => { appTop(); }, [ch]);
  if (ch == null) return html`<${Top} title="Guide de Pécule" sub="Bien démarrer, en 12 minutes" back />
    <main class="scr" style="gap:16px">
      <div class="card" style="padding:14px 16px;display:flex;flex-direction:column;gap:8px">
        <div style="display:flex;justify-content:space-between;font-size:13px"><span class="muted">Ta progression</span><b>${nDone} sur ${GUIDE.length} chapitres</b></div>
        <div style="height:6px;border-radius:3px;background:var(--line);overflow:hidden"><div style=${`height:6px;border-radius:3px;background:var(--accent);width:${Math.round(nDone / GUIDE.length * 100)}%`}></div></div>
      </div>
      <div style="display:flex;flex-direction:column;gap:10px">${GUIDE.map((c, i) => html`<button class="card" style="display:flex;align-items:center;gap:14px;text-align:left;padding:14px 16px;border:0;color:var(--ink)" onClick=${() => setCh(i)}>
        <span style=${`width:44px;height:44px;border-radius:14px;background:color-mix(in srgb, ${GUIDE_COL[i]} 14%, transparent);color:${GUIDE_COL[i]};display:flex;align-items:center;justify-content:center;flex:none`}><${Ic} n=${c.icon} s=${22} /></span>
        <span class="grow"><span style="display:block;font-size:16px;font-weight:700">${i + 1}. ${c.title}</span><span style="display:block;font-size:13px" class="muted">${c.hint}</span></span>
        <span style=${"font-size:12px;font-weight:600;flex:none;color:" + (done[c.id] ? "var(--pos)" : "var(--muted)")}>${done[c.id] ? "✓ Lu" : c.min + " min"}</span></button>`)}</div>
      <button class="link" style="align-self:center;font-size:14px;padding:8px" onClick=${() => SHEET.open({type: "gloss"})}>Lexique des mots de Pécule</button>
    </main>`;
  const c = GUIDE[ch], last = ch === GUIDE.length - 1;
  return html`<${Top} title=${c.title} sub=${"Chapitre " + (ch + 1) + " sur " + GUIDE.length + " · " + c.min + " min"} left=${html`<button class="ibtn" onClick=${() => setCh(null)} aria-label="Retour au sommaire"><${Ic} n="back" /></button>`} />
    <main class="scr" style="gap:14px">
      ${c.steps.map(([t, d, ill], i) => html`<section class="card" style="padding:16px;display:flex;flex-direction:column;gap:12px">
        <div style="display:flex;gap:12px;align-items:flex-start"><span style="width:28px;height:28px;border-radius:14px;background:var(--accent);color:var(--surface);font-size:14px;font-weight:700;display:flex;align-items:center;justify-content:center;flex:none">${i + 1}</span>
          <span><span style="display:block;font-size:16px;font-weight:700">${t}</span><span style="display:block;font-size:14px;line-height:1.5;margin-top:4px;color:color-mix(in srgb,var(--ink) 80%,var(--muted))">${d}</span></span></div>
        <div aria-hidden="true" style="background:color-mix(in srgb,var(--ink) 5%,var(--bg));border-radius:16px;padding:14px;display:flex;flex-direction:column;align-items:center;gap:8px">${ill.map(([k, v]) => html`<${GuideIll} k=${k} v=${v} />`)}</div>
      </section>`)}
      <div style="display:flex;gap:10px">
        ${ch > 0 && html`<button class="btn" style="flex:1" onClick=${() => setCh(ch - 1)}>‹ Précédent</button>`}
        <button class="btn pri" style="flex:2" onClick=${() => { mark(c.id); setCh(last ? null : ch + 1); }}>${last ? "Terminer le guide" : "Chapitre suivant ›"}</button>
      </div>
    </main>`;
}
const GLOSSARY = [
  ["Restant", "Ce qu'il te restera à une date donnée, une fois passées les opérations prévues et le reste des budgets."],
  ["Solde validé", "Le solde avec seulement les opérations validées : celui de ta banque."],
  ["Échéance", "Une règle qui revient, par exemple « Orange, 20,99 €, le 18 de chaque mois ». Elle crée les opérations prévues."],
  ["Prévue, créée, validée", "Prévue : générée par l'échéancier. Créée : saisie ou importée, en attente. Validée : vue sur ton relevé."],
  ["À valider", "Les opérations passées pas encore pointées sur ton relevé."],
  ["Débit différé", "Les achats de la carte sont débités en une fois, le 4 du mois suivant, sur le compte rattaché."],
  ["Budget", "Une enveloppe mensuelle pour des catégories ; ce qui reste est déduit du restant."],
  ["50/50", "Le remboursement de fin de mois entre ton compte et le compte joint."],
  ["Annuler une modification", "Réglages › « Annuler une modification » : chaque changement peut être défait, même une suppression."]
];
function GlossSheet({close}) {
  return html`<${Sheet} title="Lexique" close=${close} left=${html`<button class="link" onClick=${close}>Fermer</button>`}>
    <div class="card" style="padding:4px 16px">${GLOSSARY.map(([t, d], i) => html`<div style=${"padding:12px 0" + (i ? ";border-top:1px solid var(--line)" : "")}><div style="font-size:15px;font-weight:700">${t}</div><div style="font-size:14px;color:var(--muted);line-height:1.5">${d}</div></div>`)}</div>
  </${Sheet}>`;
}
function Glance() {
  const id = mainAcc(); if (!id) return null;
  const g = glanceState(id), t = today(), a = g.a;
  const isCard = a.type === "carte", isLoan = a.type === "pret";
  if (isLoan) return html`<section class="hero"><div class="cap" style="margin:0">Capital restant dû</div><div class="big">${fmt(-g.b)}</div></section>`;
  if (isCard) { const nx = cardNext(a), val = balance(id, {cleared: true}), pend = cardPending(id), enc = balance(id), diff = nx ? r2(nx.amt + enc) : 0, lk = a.linked && A().acc[a.linked];
    return html`<section style="display:flex;flex-direction:column;gap:10px"><div class="hero">
      <div class="cap" style="margin:0">${nx ? "Prochain débit le " + dayShort(nx.date) : "Encours"}</div><div class="big">${nx ? fmt(nx.amt) : fmt(enc)}</div>
      ${nx && Math.abs(diff) > 0.004 && html`<div style="font-size:14px;color:var(--muted);margin-top:4px">${diff > 0 ? "dont " + fmt(diff) + " prévus d'ici le " + dayShort(nx.cut || nx.date) : fmt(-diff) + " d'achats après le " + dayShort(nx.cut || nx.date) + " partiront au débit suivant"}</div>`}
      ${lk && html`<button class="link" style="margin-top:10px;font-size:14px;font-weight:500;color:var(--muted);padding:6px 0;text-align:left" onClick=${() => Store.put({...S(), k: "set", id: "set_main", mainAcc: a.linked})}>Débitée sur le <b style="color:var(--accent)">${A().acc[a.linked].name.replace(/^Compte/, "compte")}</b>${nx ? "" : " le " + dayShort(nextDebit(a))} ›</button>`}</div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
        <div class="tile pc p-sky"><div class="l">Solde validé</div><div class="v">${fmt(-val)}</div></div>
        <div class="tile pc p-lilac"><div class="l">${"À valider" + (pend.n ? " · " + pend.n + (pend.n > 1 ? " opérations" : " opération") : "")}</div><div class="v">${fmt(pend.amt)}</div></div>
      </div></section>`; }
  /* Débit différé des cartes du compte (maquette F) : à la place de l'ancienne « Prochaine rentrée » */
  const cards = kidsOf(accList(), id).filter(c => c.type === "carte");
  /* v124 (maquette A « accueil sans opérations ») : les opérations restent sur la page du compte ; l'accueil dit seulement combien attendent */
  /* v132 (demande de Nicolas) : plus de « n à valider › » sous le solde validé ; les opérations à valider sont sur la page du compte */
  /* Maquette K : une tuile par carte, à côté du solde validé, avec le nom exact de la carte */
  /* Maquette R : le restant dans un bloc jaune (rose s'il passe sous zéro), puis des tuiles pastel */
  /* v126 (maquette C « le trio ») : cercle de 192 px, solde et cartes en pilules égales sur une ligne (3 par ligne au plus)
     v125 (maquette A « les bulles ») : le restant dans un grand cercle, l'anneau = les jours qui restent jusqu'à la fin du restant ; solde et cartes en pilules */
  /* v128 (demande de Nicolas) : la pastille ne montre que la date, plus le nombre de jours (débit différé : la date choisie compte, pas le décompte) */
  const [ps0] = accPeriod(a), dLeft = Math.max(0, daysBetween(t, g.pe)), dTot = Math.max(1, daysBetween(ps0 < g.pe ? ps0 : t, g.pe) + 1), dFrac = Math.min(1, dLeft / dTot);
  const RC = 2 * Math.PI * 110, rTxt = fmt(g.eomB), rSize = rTxt.length <= 8 ? 34 : rTxt.length <= 10 ? 29 : rTxt.length <= 12 ? 25 : 22;
  return html`<section style="display:flex;flex-direction:column;gap:12px;padding-top:2px">
    <div class=${"rblock rround" + (g.eomB < 0 ? " neg" : "")}>
      <svg class="rr-ring" viewBox="0 0 236 236" aria-hidden="true"><circle cx="118" cy="118" r="110" class="rr-bg" /><circle cx="118" cy="118" r="110" class="rr-tr" /><circle cx="118" cy="118" r="110" class="rr-on" stroke-dasharray=${(RC * dFrac).toFixed(1) + " " + RC.toFixed(1)} transform="rotate(-90 118 118)" /></svg>
      <div class="rr-in">
        <div class="rb-l">Tu peux encore dépenser</div>
        <div class="rb-big" style=${"font-size:" + rSize + "px"}>${rTxt}</div>
        <button class="rb-pill" onClick=${() => SHEET.open({type: "reset", id})} aria-label=${"Restant calculé jusqu'au " + dayShort(g.pe) + ", toucher pour changer la date"}>jusqu'au ${dayShort(g.pe)}</button>
      </div>
    </div>
    <div class=${"ktiles kpills n" + Math.min(3, 1 + cards.length)}>
      <div class="tile ktile pc p-sky"><div class="l">Solde validé</div><div class="v" style=${g.b < 0 ? "color:var(--neg)" : ""}>${fmt(g.b)}</div><div class="s">à la banque</div></div>
      ${cards.map((c, i) => {
        /* v132 (demande de Nicolas) : sur l'accueil, hors restant, les montants sont ceux de la banque : la tuile d'une carte montre son solde validé
           (l'« Encours » de l'app de la banque), plus le prochain débit prévu ; dessous, la date du débit seulement (pas de « n à valider », demande de Nicolas) */
        const v = balance(c.id, {cleared: true}), d = isImm(c) ? null : nextDebit(c);
        const sub = isImm(c) ? "débit immédiat" : d ? "débit le " + dayShort(d) : "";
        return html`<button class=${"tile ktile dtile pc p-" + cardFam(cards, i)} onClick=${() => Store.put({...S(), k: "set", id: "set_main", mainAcc: c.id})} aria-label=${c.name + " : solde validé " + fmt(v) + (sub ? ", " + sub : "") + ". Ouvrir la carte"}>
          <div class="l kname">${c.name}</div><div class="v">${fmt(v)}</div><div class="s">${sub}</div></button>`; })}
    </div>
  </section>`;
}
function GlanceBudgets() {
  const id = mainAcc(); if (!id) return null; const g = glanceState(id);
  return html`<${BudgetCursors} id=${id} cardIds=${g.cardIds} card />`;
}
const ALL_IC = html`<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="4" width="6.5" height="6.5" rx="1.5" /><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5" /><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5" /><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5" /></svg>`;
function AccPill({cur, onPick, allLbl, keep, tint}) {
  const main = cur !== undefined ? cur : mainAcc(), a = main && A().acc[main], tn = tint && a && a.type !== "carte";
  return html`<button class=${"accpill" + (tn ? " tinted p-" + accFam(a) : "")} onClick=${() => SHEET.open(onPick ? {type: "accPick", cur: main, onPick, allLbl, keep} : {type: "accPick"})} aria-label=${"Changer de compte, compte affiché : " + (a ? a.name : allLbl || "aucun")}>
    <span class="ini">${tn ? html`<${IcSvg} k=${accGlyph(a)} s=${16} />` : !a && allLbl ? ALL_IC : (a?.name || "?").replace(/^compte\s+/i, "").charAt(0).toUpperCase()}</span><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${a ? a.name : allLbl || "Choisir un compte"}</span>
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="flex:none;color:var(--muted)"><path d="M6 9l6 6 6-6" /></svg></button>`;
}
function HalfSheet({close}) {
  const [n, setN] = useState(halfName() === "Partenaire" ? "" : halfName()), [from, setFrom] = useState(halfFrom() || ""), [jt, setJt] = useState(halfJoint() || "");
  const fromBad = from && A().acc[from] && A().acc[from].type !== "courant";
  /* v73 : date du remboursement. La nouvelle règle vaut dès le mois en cours, sauf si son 50/50 est déjà validé (alors dès le mois suivant) */
  const k0 = ym(today()), r0 = halfRule(k0), [dn, setDn] = useState(!!(r0 && r0.next)), [dd, setDd] = useState(String(r0?.day || 1));
  const since = Object.values(A().tx).some(t => (t.h50k === k0 || (H50_OLD.test(t.id) && t.date === halfDate(k0))) && !halfOpen(t) && t.st !== "annulee") ? ymAdd(k0, 1) : k0;
  const rNew = dn ? {next: true, day: Number(dd) || 1} : null, same = !!(r0 && r0.next) === dn && (!dn || Number(r0.day) === Number(dd));
  const save = () => { const days = same ? S().halfDays || null : [...(S().halfDays || []).filter(x => x.since < since), {since, next: dn, ...(dn ? {day: Number(dd) || 1} : {})}];
    const ops = [["put", {...S(), k: "set", id: "set_main", halfName: n.trim() || null, halfFrom: from || null, halfJoint: jt || null, halfOk: true, halfDays: days}]];
    if (jt && A().acc[jt] && !A().acc[jt].joint) ops.push(["put", {...A().acc[jt], joint: true}]);
    Store.bulk(ops); close(); toast("Remboursement 50/50 enregistré"); };
  const courants = accList().filter(a => a.type === "courant");
  return html`<${Sheet} title="Remboursement 50/50" close=${close} right=${html`<button class="link" onClick=${save}>Enregistrer</button>`}>
    <div class="help">Les dépenses cochées « 50/50 » sur le ${halfJoint() ? accName(halfJoint()) : "compte joint"} sont regroupées chaque mois dans deux opérations, ${halfWhen(rNew)} : un virement de ton compte vers le joint (ta moitié) et « ${n.trim() || halfName()} (50/50) » sur le joint (l'autre moitié), avec une part par dépense. Tu choisis leurs catégories. Tes opérations habituelles ne sont pas touchées.</div>
    <${Field} label="Prénom" id="hs-n"><input id="hs-n" value=${n} placeholder="Prénom" onInput=${e => setN(e.target.value)} /></${Field}>
    <${Field} label="Compte joint" id="hs-j"><select id="hs-j" value=${jt} onChange=${e => setJt(e.target.value)}><option value="">Aucun compte joint</option>${courants.map(a => html`<option value=${a.id}>${a.name}</option>`)}</select></${Field}>
    <${Field} label="Ta moitié part du" id="hs-f"><${AccSelect} id="hs-f" v=${from} set=${setFrom} exclude=${jt || halfJoint()} /></${Field}>
    ${fromBad && html`<div class="banner" role="status" style="padding:10px 14px;font-size:14px">${accName(from)} n'est pas un compte courant : les virements 50/50 partiront de là chaque mois. C'est bien ce que tu veux ?</div>`}
    <${Field} label="Date du remboursement"><${Seg} v=${dn ? "next" : "end"} set=${v => setDn(v === "next")} opts=${[["end", "Avant-dernier jour"], ["next", "Mois suivant"]]} /></${Field}>
    ${dn && html`<${Field} label="Jour du mois suivant" id="hs-d"><select id="hs-d" value=${dd} onChange=${e => setDd(e.target.value)}>${Array.from({length: 28}, (_, i) => html`<option value=${String(i + 1)}>${i === 0 ? "1er" : i + 1}</option>`)}</select></${Field}>`}
    ${!same && html`<div class="help" role="status" id="hs-when">${MOIS_L[Number(since.slice(5)) - 1].replace(/^./, c => c.toUpperCase())} sera remboursé le ${dayShort1(halfDateR(since, rNew))}, puis ${halfWhen(rNew).replace(/du mois suivant$/, "de chaque mois")}.${since !== k0 ? " " + MOIS_L[Number(k0.slice(5)) - 1].replace(/^./, c => c.toUpperCase()) + " est déjà validé : sa date ne change pas." : ""}</div>`}
    <button class="btn pri" onClick=${save}>Enregistrer</button>
  </${Sheet}>`;
}
function AccPickSheet({close, cur, onPick, allLbl, keep}) {
  const main = cur !== undefined ? cur : mainAcc(), all0 = accList(), pick = id => { if (onPick) onPick(id); else Store.put({...S(), k: "set", id: "set_main", mainAcc: id}); close(); };
  /* keep : ne proposer que certains comptes (un compte reste si lui ou une de ses cartes est gardé) */
  const all = keep ? all0.filter(a => keep(a) || (!isKid(all0, a) && kidsOf(all0, a.id).some(keep))) : all0;
  const accs = [...all.filter(a => a.type !== "pret" && !isKid(all, a)), ...all.filter(a => a.type === "pret")];
  const ini = a => a.name.replace(/^compte\s+/i, "").charAt(0).toUpperCase();
  return html`<${Sheet} title="Choisir un compte" close=${close}>
    <div class="card">${allLbl && html`<button class="row" style="min-height:58px;border-top:0" onClick=${() => pick(null)} aria-current=${!main ? "true" : null}>
      <span class="accpill" style="border:0;padding:0;background:none;height:auto;max-width:none"><span class="ini">${ALL_IC}</span></span>
      <span class="grow"><div class="t1">${allLbl}</div></span>
      <span style="width:22px;color:var(--accent);font-weight:700;text-align:center">${!main ? "✓" : ""}</span></button>`}
    ${accs.map((a, k) => html`<button class="row" style=${"min-height:58px" + (k === 0 && !allLbl ? ";border-top:0" : "")} onClick=${() => pick(a.id)} aria-current=${a.id === main ? "true" : null}>
      <span class="accpill" style="border:0;padding:0;background:none;height:auto;max-width:none"><span class="ini">${ini(a)}</span></span>
      <span class="grow"><div class="t1">${a.name}</div></span><span class="muted" style="font-size:14px">${fmt(a.type === "pret" ? -shownBal(a) : shownBal(a))}</span>
      <span style="width:22px;color:var(--accent);font-weight:700;text-align:center">${a.id === main ? "✓" : ""}</span></button>
      ${kidsOf(all, a.id).length > 0 && html`<div class="nest">${kidsOf(all, a.id).map(c => html`<button class="row" style="border-top:0" onClick=${() => pick(c.id)} aria-current=${c.id === main ? "true" : null} aria-label=${c.name + ", carte débitée sur " + a.name + (isImm(c) ? ", débit immédiat" : " le " + dayShort(nextDebit(c)))}>
        <span class="grow"><div class="t1" style="font-size:15px">${c.name}</div><div class="t2">${isImm(c) ? "débit immédiat" : "débit le " + dayShort(nextDebit(c))}</div></span><span class="muted" style="font-size:14px" aria-label=${"Solde validé " + fmt(balance(c.id, {cleared: true}))}>${fmt(balance(c.id, {cleared: true}))}</span>
        <span style="width:22px;color:var(--accent);font-weight:700;text-align:center">${c.id === main ? "✓" : ""}</span></button>`)}</div>`}`)}</div>
    ${!allLbl && html`<button class="btn" style="margin-top:14px;width:100%" onClick=${() => { close(); NAV.tab("mes"); }}>Cartes, prêt et tous les comptes</button>`}
  </${Sheet}>`;
}
function Accounts() {
  const main = mainAcc();
  return html`
    <header class="top" style="align-items:center;gap:8px"><span style="display:flex;align-items:center;gap:6px;min-width:0;flex:1"><${AccPill} tint /></span><span class="muted" style="font-size:13px;font-weight:500;white-space:nowrap">${(d => d.charAt(0).toUpperCase() + d.slice(1))(P(today()).toLocaleDateString("fr-FR", {weekday: "short", day: "numeric", month: "short"}))}</span><button class="hbtn" style="width:40px;height:40px;font-size:18px;font-weight:700;flex:none" aria-label="Guide de Pécule" onClick=${() => NAV.push({v: "guide"})}>?</button></header>
    <main class="scr home" style="gap:20px">
      <div><${UpdBanner} /><${BackupNudge} /><${DataNudge} /><${Half50Banner} /><${CloseCard} /><${RestBanners} /></div>
      <${Glance} />
      ${main && html`<${GlanceBudgets} />`}
      ${!main && html`<div class="card"><div class="empty"><b>Aucun compte</b><button class="link" onClick=${() => SHEET.open({type:"acc"})}>+ Ajouter un compte</button></div></div>`}
    </main>`;
}
/* Les points de Prévisions : le solde à la fin de chaque période du compte (ex. le 24, veille de la paie), N périodes.
   Partagé avec Simuler (v108) pour que les deux donnent exactement les mêmes chiffres. aa : le compte, ou une copie avec une autre fin de période. */
function prevPoints(aa, N) {
  const t = today(), ser = dailySeries([aa.id], t, addMonths(t, N + 1)), byD = {}; for (const p of ser) byD[p[0]] = p[1];
  const out = []; let E = accPeriod(aa)[1], k = 0; while (out.length < N && k++ < N * 3 + 4) { if (byD[E] != null) out.push([E, byD[E]]); E = accPeriod({...aa, restEnd: null}, addDays(E, 1))[1]; }
  return {out, now: byD[t] ?? null, ser: ser.filter(p => p[0] >= t)};
}
/* Prévisions : restant en fin de période, sur 12 mois, en barres */
function Previsions() {
  const hy = useEtsi(); SIMED.get = () => ETSI.h; SIMED.set = etsiSet;
  const id = mainAcc(), a = id && A().acc[id], t = today(), N = [12, 24, 36].includes(S().prevSpan) ? S().prevSpan : 12, step = N / 12, gap = N > 12 ? 2 : 5;
  /* v113 : avec des changements « Et si… », les barres sont calculées dans la vue simulée ; ta compta reste en pointillés */
  const rv = !a || a.type === "pret" ? {out: [], now: null} : prevPoints(a, N), on = hy.length > 0 && rv.out.length > 0;
  const pv = on ? withView(simView(hy), simKey(hy), () => prevPoints(a, N)) : rv, pts = pv.out, rpts = on ? rv.out : [];
  const [sel, setSel] = useState(() => Math.max(0, a ? pts.findIndex(p => p[0] === restEndOf(a)) : 0)), i0 = Math.min(sel, Math.max(0, pts.length - 1));
  /* v86 (maquette A) : l'écart se compare à la barre d'avant ; plus de comparaison avec le solde d'aujourd'hui pour la première */
  const prevV = i0 > 0 ? pts[i0 - 1]?.[1] : null, dv = pts.length && prevV != null ? r2(pts[i0][1] - prevV) : null, prevL = i0 > 0 && pts[i0 - 1] ? "au " + dayShort(pts[i0 - 1][0]) : "";
  const vals = pts.map(p => p[1]), rvals = rpts.map(p => p[1]), mn = Math.min(0, ...vals, ...rvals), mx = Math.max(0, ...vals, ...rvals), H = 170, TOP = 18, sc = v => (v - mn) / ((mx - mn) || 1) * (H - TOP - 6), zero = Math.round(H - 4 - sc(0));
  const yr = d => d.slice(0, 4) !== t.slice(0, 4) ? " " + d.slice(0, 4) : "", dS = d => dayShort(d) + yr(d);
  /* Lignes repères (1 000 €, 2 000 €…) : un pas rond, trois lignes au plus */
  const gstep = (() => { const r = mx - mn; if (r <= 0) return 0; const p10 = Math.pow(10, Math.floor(Math.log10(r / 3))); for (const m of [1, 2, 5, 10]) if (r / (m * p10) <= 3) return m * p10; return 10 * p10; })();
  const glines = []; if (gstep) for (let g = Math.ceil(mn / gstep) * gstep; g <= mx; g += gstep) if (Math.abs(g) > .5) glines.push(g);
  const GL = glines.length ? 30 : 0, fmtK = g => Math.abs(g) >= 1000 && Math.abs(g) % 1000 === 0 ? (g < 0 ? "−" : "") + Math.abs(g) / 1000 + " k€" : fmt0(g).replace(/\s/g, "\u202f");
  const iMin = vals.indexOf(Math.min(...vals)), labeled = new Set([0, pts.length - 1, i0, ...(N === 12 ? [3, 6, 9] : [])]);
  /* Tendance : écart moyen d'une période à l'autre */
  const avg = pts.length > 1 ? (vals[vals.length - 1] - vals[0]) / (vals.length - 1) : 0, avgR = Math.abs(avg) >= 50 ? Math.round(avg / 10) * 10 : Math.round(avg);
  const neg = pts.filter(p => p[1] < 0), last = pts[pts.length - 1];
  const dEnd = pts.length ? Number(pts[0][0].slice(8)) : 0, monthEnd = pts.length > 0 && pts.every(p => p[0] === eom(ym(p[0])));
  const sub = monthEnd ? "Ce qu'il te restera à chaque fin de mois" : "Ce qu'il te restera chaque " + (dEnd === 1 ? "1er" : dEnd) + " du mois";
  return html`<header class="top" style="align-items:center"><${AccPill} tint /></header>
  <main class="scr wide" style="gap:14px">
    <div style="padding:0 4px"><h1 style="margin:4px 0 2px;font-family:var(--display);font-size:28px;font-weight:700;letter-spacing:-0.02em">Prévisions</h1><div class="muted" style="font-size:14px">${pts.length ? sub : "Ce qu'il te restera, période après période"}</div></div>
    ${on && html`<div class="etsiband p-mint" role="status"><span class="grow" style="min-width:0"><b>✨ Et si… · ${hy.length} changement${hy.length > 1 ? "s" : ""}</b><span>Ta compta ne bouge pas</span></span><button onClick=${() => etsiSet(() => [])}>Ma compta</button></div>`}
    ${pts.length ? html`<section class="card rblock pv" style="padding:20px 18px 16px">
      <div style="font-size:14px">Le ${dS(pts[i0][0])}, il te ${on ? "resterait" : "restera"}</div>
      <div style=${"font-family:var(--display);font-size:42px;font-weight:700;letter-spacing:-.03em;line-height:1.12;color:" + (pts[i0][1] < 0 ? "var(--neg)" : "var(--pn-butter)")}>${fmt(pts[i0][1])}</div>
      ${pts.length > 1 && i0 === iMin && html`<span class="ptag">le plus bas des ${pts.length} mois</span>`}
      ${on && rpts[i0] && (d => html`<div class="pvar">${Math.abs(d) < .005 ? html`<span class="muted">Identique à ta compta</span>` : html`<span class="muted">au lieu de <b style="white-space:nowrap">${fmt(rpts[i0][1])}</b> dans ta compta :</span> <b style=${"white-space:nowrap;color:color-mix(in srgb, " + (d > 0 ? "var(--pos)" : "var(--neg)") + " 80%, var(--ink))"}>${fmt(d, true)}</b>`}</div>`)(r2(pts[i0][1] - rpts[i0][1]))}
      ${!on && dv != null && html`<div class="pvar">${Math.abs(dv) < .005 ? html`<span class="muted">Identique ${prevL}</span>` : html`<span class="pvar-v" style=${"color:color-mix(in srgb, " + (dv > 0 ? "var(--pos)" : "var(--low)") + " 72%, var(--ink))"}><${Ic} n=${dv > 0 ? "up" : "down"} s=${15} />${fmt(dv, true)}</span><span class="muted">par rapport ${prevL}</span>`}</div>`}
      <div style="position:relative;margin-top:12px">
      ${glines.map(g => { const y = Math.round(H - 4 - sc(g)); return html`<div aria-hidden="true" class="pgl" style=${`top:${y}px;left:${GL}px`}></div><span aria-hidden="true" class="pgl-l" style=${`top:${y - 7}px;width:${GL - 5}px`}>${fmtK(g)}</span>`; })}
      <div style=${`position:relative;height:${H}px;margin-left:${GL}px;display:grid;grid-template-columns:repeat(${pts.length},minmax(0,1fr));gap:${gap}px`}>
        <div aria-hidden="true" style=${`position:absolute;left:0;right:0;top:${zero}px;border-top:1.5px dashed color-mix(in srgb,var(--pi-butter) 40%,transparent)`}></div>
        ${pts.map((p, i) => { const h = Math.max(3, Math.abs(sc(p[1]) - sc(0))), top = p[1] >= 0 ? zero - h : zero, col = p[1] < 0 ? "var(--pv-neg)" : i === i0 ? "var(--pn-butter)" : "var(--pv-bar)";
          return html`<button onClick=${() => setSel(i)} aria-pressed=${i === i0} aria-label=${dayShort(p[0]) + " : " + fmt(p[1])} style=${`position:relative;height:${H}px;border:0;background:none;padding:0`}><span style=${`position:absolute;left:0;right:0;top:${top}px;height:${h}px;border-radius:7px;background:${col}`}></span>${on && rpts[i] && Math.abs(rpts[i][1] - p[1]) > .5 && (rh => html`<span aria-hidden="true" class="pghost" style=${`top:${rpts[i][1] >= 0 ? zero - rh : zero}px;height:${rh}px`}></span>`)(Math.max(3, Math.abs(sc(rpts[i][1]) - sc(0))))}${labeled.has(i) && html`<span class=${"pbl" + (i === i0 ? " on" : "")} aria-hidden="true" style=${`top:${(p[1] >= 0 ? top : zero) - 15}px`}>${fmt0(p[1]).replace(/\s?€$/, "")}</span>`}${i === i0 - 1 && html`<span class="pring" aria-hidden="true" style=${`top:${top - 4}px;height:${h + 8}px;border-color:var(--pn-butter);border-width:2px;border-radius:10px`}></span>`}</button>`; })}
      </div></div>
      <div style=${`display:grid;grid-template-columns:repeat(${pts.length},minmax(0,1fr));gap:${gap}px;margin-top:6px;margin-left:${GL}px`}>${pts.map((p, i) => html`<span style=${"font-size:10px;text-align:center;white-space:nowrap;overflow:visible;color:" + (i === i0 ? "var(--pn-butter);font-weight:700" : "var(--pi-butter)")}>${step === 1 || i % step === 0 ? monthShort(p[0]).replace(".", "") : ""}</span>`)}</div>
      ${on && html`<div class="plg" aria-hidden="true"><span><i style="background:var(--pv-bar)"></i>Et si…</span><span><i class="g"></i>Ta compta</span></div>`}
      ${pts.length > 1 && html`<div class="ptrend">${Math.abs(avg) < 5 ? html`Ensuite, à peu près stable : <b>${fmt0(last[1])}</b> le ${dS(last[0])}.` : avg > 0 ? html`Ensuite, environ <b>+${fmt0(avgR)} de plus chaque mois</b> : ${fmt0(last[1])} le ${dS(last[0])}.` : html`Ensuite, environ <b>${fmt0(-avgR)} de moins chaque mois</b> : ${fmt0(last[1])} le ${dS(last[0])}.`}</div>`}
      ${neg.length > 0 && html`<div class="ptrend" style="color:var(--neg);font-weight:600">${neg.length === 1 ? "Un mois sous zéro" : neg.length + " mois sous zéro"}, d'abord le ${dS(neg[0][0])} (${fmt0(neg[0][1])}).</div>`}
    </section>` : html`<div class="card"><div class="empty">Pas de prévision pour ce compte.</div></div>`}
    <${Seg} v=${String(N)} set=${v => { setSel(0); Store.put({...S(), k: "set", id: "set_main", prevSpan: Number(v)}); }} opts=${[["12", "12 mois"], ["24", "24 mois"], ["36", "36 mois"]]} />
    ${on && html`<section class="card etsil" aria-label="Tes changements"><div class="sec-h" style="padding:12px 14px 0"><h2 style="font-size:16px">Tes changements</h2></div>
      ${hy.map(h => etsiRow(h)).map((x, j) => x && html`<div class="row" key=${hy[j].hid}><button class="grow" style="all:unset;flex:1;min-width:0;cursor:pointer" onClick=${() => SHEET.open({type: "simedit", acc: id, ...x.edit})}><div class="t1">${x.name}</div><div class="t2"><span class=${"simtag " + x.tag[1]}>${x.tag[0]}</span>${x.d}</div></button><button class="ibtn plain" aria-label=${"Retirer le changement : " + x.name} onClick=${() => etsiSet(l => l.filter(y => y.hid !== hy[j].hid))}>✕</button></div>`)}
      <button class="link" style="padding:12px 14px;align-self:flex-start" onClick=${() => SHEET.open({type: "etsipick", acc: id})}>+ Ajouter un changement</button></section>`}
    <div class="plinks">
      <button class="plink wide p-sky" onClick=${() => NAV.tab("echeancier")}><${Ic} n="repeat" s=${22} /><span class="pw"><b>Échéancier</b><span>Ce qui revient chaque mois</span></span><span aria-hidden="true">›</span></button>
      <button class="plink p-mint" onClick=${() => SHEET.open({type: "etsipick", acc: id})}><span aria-hidden="true" style="font-size:18px;line-height:20px">✨</span><b>Et si… ?</b><span>Teste un changement sans toucher à ta compta</span></button>
      <button class="plink p-lilac" onClick=${() => NAV.tab("analyses")}><${Ic} n="chart" s=${20} /><b>Analyses</b><span>Où part ton argent, ce que tu mets de côté</span></button>
    </div>
  </main>`;
}
function AccListView({asTab}) {
  const [edit, setEdit] = useState(false);
  const accs = accList(), t = today();
  const total = r2(accs.filter(a => inTotal(a) && ["courant", "epargne", "especes"].includes(a.type)).reduce((s, a) => s + shownBal(a), 0));
  /* prochain débit de chaque carte, et total par date de débit (en haut de l'écran) */
  const occ = occurrences(addDays(t, 40)), nx = {}, deb = {};
  for (const c of accs) if (c.type === "carte") { const n = occ.find(o => o.card === c.id); if (n) { nx[c.id] = n; const x = deb[n.date] ||= {amt: 0, n: 0}; x.amt = r2(x.amt + n.amount); x.n++; } }
  /* Réorganiser comme on le voit : un compte se déplace parmi ceux de son groupe (avec ses cartes), une carte parmi les cartes de son compte */
  const sibsOf = a => { const vis = accList(), tops = vis.filter(x => !isKid(vis, x)); return isKid(vis, a) ? kidsOf(vis, a.linked) : (accGroups(tops).find(g => g.list.some(x => x.id === a.id))?.list || []); };
  const move = async (a, dir) => {
    const vis = accList(), tops = vis.filter(x => !isKid(vis, x)), groups = accGroups(tops), kid = isKid(vis, a), sib = sibsOf(a);
    const i = sib.findIndex(x => x.id === a.id), j = i + dir; if (i < 0 || j < 0 || j >= sib.length) return;
    const sw = [...sib]; [sw[i], sw[j]] = [sw[j], sw[i]];
    const seq = [];
    for (const g of groups) for (const p of (!kid && g.list.some(x => x.id === a.id) ? sw : g.list)) { seq.push(p); seq.push(...(kid && p.id === a.linked ? sw : kidsOf(vis, p.id))); }
    for (const x of accList(true)) if (!seq.some(y => y.id === x.id)) seq.push(x);
    await Store.bulk(seq.map((x, k) => x.order === k ? null : ["put", {...x, order: k}]).filter(Boolean));
  };
  const editRow = a => { const sib = sibsOf(a), i = sib.findIndex(x => x.id === a.id); return html`<div class="row"><${AccIcon} a=${a} /><span class="grow t1">${a.name}</span><button class="ibtn plain" aria-label=${"Monter " + a.name} disabled=${i <= 0} onClick=${() => move(a, -1)}>↑</button><button class="ibtn plain" aria-label=${"Descendre " + a.name} disabled=${i < 0 || i >= sib.length - 1} onClick=${() => move(a, 1)}>↓</button></div>`; };
  return html`
    <${Top} title=${asTab ? "Comptes" : "Mes comptes"} back=${!asTab} right=${edit ? html`<button class="ibtn" aria-label="Terminer la réorganisation" onClick=${() => setEdit(false)}><${Ic} n="check" /></button>` : html`<button class="ibtn" aria-label="Réglages" onClick=${() => NAV.push({v: "settings"})}><${Ic} n="gear" /></button>`} />
    <main class="scr">
      ${!edit && accs.length > 0 && html`<div class="card asum"><span class="t2">À la banque aujourd'hui · comptes et épargne</span><span class="asv">${fmt(total)}</span>
        ${Object.keys(deb).sort().map(d => html`<div class="asd"><span><${Ic} n="card" s=${18} />${deb[d].n > 1 ? "Débit des cartes" : "Débit de la carte"} le ${dayShort(d)}</span><b>${fmt(deb[d].amt)}</b></div>`)}</div>`}
      ${edit && html`<div class="help">Monte ou descends les comptes ; les cartes se rangent entre elles, sous leur compte. Pour créer un groupe, ouvre un compte et remplis « Groupe ».</div>`}
      ${edit ? accGroups(accs.filter(a => !isKid(accs, a))).map(g => html`<section><div class="sec-h"><h2>${g.label}</h2></div>
        <div class="card">${g.list.map(a => html`${editRow(a)}${kidsOf(accs, a.id).length > 0 && html`<div class="nest">${kidsOf(accs, a.id).map(c => editRow(c))}</div>`}`)}</div></section>`)
        : accSections(accs.filter(a => !isKid(accs, a))).map(g => { const po = g.list.filter(a => !TILE_T.includes(a.type)), ti = g.list.filter(a => TILE_T.includes(a.type)), sum = r2(g.list.reduce((s, a) => s + shownBal(a), 0));
        return html`<section class="asec"><div class="sec-h"><h2>${g.label}</h2>${!g.list.some(a => a.type === "pret") && html`<span class="amt muted" style="font-size:15px">${fmt(sum)}</span>`}</div>
        <div style="display:flex;flex-direction:column;gap:10px">${po.map(a => html`<${AccPoche} a=${a} kids=${kidsOf(accs, a.id)} nx=${nx} />`)}
        ${ti.length > 0 && html`<div class="atiles">${ti.map(a => html`<${AccTile} a=${a} />`)}</div>`}</div></section>`; })}
      <div style="display:flex;gap:16px;justify-content:center;flex-wrap:wrap"><button class="link" onClick=${() => SHEET.open({type:"acc"})}>+ Ajouter un compte</button><button class="link" onClick=${() => { setEdit(!edit); scrollTo(0, 0); }}>${edit ? "Terminer" : "Réorganiser"}</button>${accList(true).some(a => a.hidden) && html`<button class="link" onClick=${() => NAV.push({v:"hidden"})}>Comptes masqués</button>`}</div>

    </main>`;
}
/* v80 : sections de l'écran Comptes ; « Épargne » et « Prêts » (groupes par défaut) n'en font qu'une, en vignettes */
const TILE_T = ["epargne", "pret"];
function accSections(tops) {
  const out = [];
  for (const g of accGroups(tops)) { const last = out[out.length - 1];
    if (last && last.tiles && (g.key === "t:epargne" || g.key === "t:pret")) { last.list.push(...g.list); last.label = "Épargne et " + (last.list.filter(a => a.type === "pret").length > 1 ? "prêts" : "prêt"); }
    else out.push({...g, list: [...g.list], tiles: g.key === "t:epargne" || g.key === "t:pret"}); }
  return out;
}
/* couleur de la poche : celle du compte (fiche du compte › Couleur), en famille propre depuis la v129 */
const accFam = a => pfam(a.color);
const accGlyph = a => a.type === "epargne" ? "piggy" : a.type === "pret" ? "home" : a.type === "especes" ? "cash" : a.type === "carte" ? null : a.joint || a.duo ? "people" : "bank";
const accEnd = a => { const E = restEndOf(a); return [E, r2(balance(a.id, {upTo: E}) + occurrences(E).reduce((s, o) => s + amtFor(o, a.id), 0))]; };
/* v112 : une carte à débit différé montre son encours validé (comme l'app de la banque) ; le prochain débit passe en dessous */
function AccPoche({a, kids, nx}) {
  const b = shownBal(a), card = a.type === "carte", [E, e] = card ? [null, null] : accEnd(a), n = card ? nx[a.id] : null;
  const low = !card && ((a.warn != null && a.warn !== "" && e < Number(a.warn)) || (inCash(a) && e < 0));
  return html`<div class=${"apoche p-" + accFam(a)}>
    <button class="arow" onClick=${() => NAV.push({v: "acc", id: a.id})}>
      <span class="aic">${card ? html`<${Ic} n="card" s=${18} />` : html`<${IcSvg} k=${accGlyph(a)} s=${18} />`}</span>
      <span class="grow"><span class="t1">${a.name}</span><span class=${"t2" + (low ? " bad" : "")}>${card ? (n ? "Débit le " + dayShort(n.date) + (isImm(a) ? "" : " : " + fmt(n.amount)) : "Rien à débiter") : html`Après le prévu, <span style="white-space:nowrap">au ${dayShort(E)} : <b>${fmt(e)}</b></span>`}</span></span>
      <span class="amt">${fmt(card ? (isImm(a) ? (n ? n.amount : 0) : balance(a.id, {cleared: true})) : b)}</span></button>
    ${kids.length > 0 && html`<div class="akids">${kids.map(c => { const k = nx[c.id], im = isImm(c), mt = im ? r2(immOps(c.id).filter(x => x.date.startsWith(ym(today()))).reduce((s, x) => s + (x.amount || 0), 0)) : 0; return html`<button class="arow" onClick=${() => NAV.push({v: "acc", id: c.id})}>
      <${Ic} n="card" s=${18} /><span class="grow"><span class="t1">${c.name}</span><span class="t2">${im ? "Débit immédiat · ce mois-ci" : k ? "Débit le " + dayShort(k.date) + " : " + fmt(k.amount) : "Rien à débiter"}</span></span>
      <span class="amt">${fmt(im ? mt : balance(c.id, {cleared: true}))}</span></button>`; })}</div>`}
  </div>`;
}
function AccTile({a}) {
  const b = shownBal(a); let sub;
  if (a.type === "pret") { const lp = loanPlan(a); sub = "restant dû" + (lp && isFinite(lp.n) ? " · " + lp.n + " mensualités" : ""); }
  else { const [E, e] = accEnd(a); sub = Math.abs(e - b) > .004 ? "au " + dayShort(E) + " : " + fmt(e) : a.rate ? "taux " + String(a.rate).replace(".", ",") + " %" : "épargne"; }
  /* v98 : objectif d'épargne, en barre de progression */
  const goal = a.type === "epargne" && a.goal > 0 ? Math.max(0, Math.min(100, Math.round(b / a.goal * 100))) : null;
  return html`<button class=${"atile p-" + accFam(a)} onClick=${() => NAV.push({v: "acc", id: a.id})}>
    <span class="atn"><${IcSvg} k=${accGlyph(a)} s=${16} /><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${a.name}</span></span>
    <span class="atv">${fmt(a.type === "pret" ? -b : b)}</span><span class="t2">${goal != null ? goal + " % de " + fmt0(a.goal) : sub}</span>${goal != null && html`<span class="agoal" role="img" aria-label=${"Objectif : " + goal + " %"}><i style=${"width:" + goal + "%"}></i></span>`}</button>`;
}
function AccRow({a}) {
  const b = shownBal(a), t = today();
  let sub = accTypeL(a);
  if (isImm(a)) sub = "Débit immédiat sur " + accName(a.linked);
  else if (a.type === "carte") { const nx = occurrences(addDays(t, 40)).find(o => o.card === a.id); sub = nx ? `Débit le ${dayShort(nx.date)} : ${fmt(-nx.amount)}` : "Rien à débiter"; }
  else if (a.type === "pret") sub = "Capital restant dû";
  else if (a.type === "epargne" && a.rate) sub = `Taux ${String(a.rate).replace(".", ",")} %`;
  else { sub = "Avec les opérations créées : " + fmt(balance(a.id)); }
  const low = a.warn != null && a.warn !== "" && b < Number(a.warn);
  return html`<button class="row" onClick=${() => NAV.push({v:"acc", id:a.id})}>
    <${AccIcon} a=${a} /><span class="grow"><div class="t1">${a.name}</div><div class="t2">${sub}</div></span>
    <span class="amt ${low || (b < 0 && a.type === "courant") ? "bad" : ""}">${fmt(b)}</span></button>`;
}
function HiddenAccs() {
  return html`<${Top} title="Comptes masqués" back /><main class="scr"><div class="card">${accList(true).filter(a => a.hidden).map(a => html`<${AccRow} a=${a} />`)}</div></main>`;
}

