/* ============ v130 : rattraper plusieurs jours avec une capture d'écran ============
   Demande de Nicolas (16 déc. 2026) : en cas d'oubli, au lieu de ressaisir une semaine, copier le texte d'une capture
   de la liste des opérations de la banque (Texte en direct d'iOS, ou raccourci « Texte pour Pécule ») et le coller dans le +.
   En plus de la saisie habituelle, rien ne change pour le reste. L'image n'est jamais lue par Pécule : c'est l'iPhone qui en tire le texte.
   Format vu (appli de la banque, carte à débit différé) :
     Débit différé au 04 janvier            ← titre de groupe = date du débit de la carte
     FNAC                    −9,00 €        ← libellé (et souvent le montant sur la même ligne)
     Mer. 9 déc. - PARIS 9                  ← jour (sans année), parfois la ville
   Le texte copié peut aussi venir colonne par colonne (tous les libellés, puis tous les montants) : les deux sont lues.
   v134 : l'heure peut suivre le jour (« Ven. 11 déc. à 15h18 - VILLE ») et une ligne « • En cours » signale une opération pas encore passée. */

const CAP_MOIS = {janv: 1, janvier: 1, jan: 1, fevr: 2, fevrier: 2, fev: 2, mars: 3, avr: 4, avril: 4, mai: 5, juin: 6, juil: 7, juillet: 7, aout: 8, sept: 9, septembre: 9, sep: 9, oct: 10, octobre: 10, nov: 11, novembre: 11, dec: 12, decembre: 12};
const CAP_MRE = "(janvier|janv|jan|fevrier|fevr|fev|mars|avril|avr|mai|juin|juillet|juil|aout|septembre|sept|sep|octobre|oct|novembre|nov|decembre|dec)";
const CAP_AMT = /([+\-]?)\s*(\d{1,3}(?:[ .]\d{3})*|\d+),(\d{2})\s*(?:€|eur)?\s*[>›]?\s*$/i;
const CAP_NOISE = /^(\d{1,2}[:h]\d{2}|historique|gerer|operations?|a venir|rechercher|filtrer|modifier|voir plus|tout voir|encours\b.*|solde\b.*|[<>›‹|•·]+|\d{1,3} ?%|monsieur .*|madame .*)$/;

/* l'année d'un jour sans année : la plus proche d'aujourd'hui, côté passé pour un achat (futur pour un débit) */
function capYear(d, m, y, future) {
  const t = today();
  if (y) return `${y.length === 2 ? "20" + y : y}-${pad(m)}-${pad(d)}`;
  const ty = Number(t.slice(0, 4)), c = [ty - 1, ty, ty + 1].map(yy => `${yy}-${pad(m)}-${pad(d)}`);
  if (!future) return c.filter(x => x <= addDays(t, 1)).pop() || c[1];
  return c.reduce((b, x) => Math.abs(daysBetween(x, t)) < Math.abs(daysBetween(b, t)) ? x : b);
}

function capLine(l) {
  const orig = m => { const t = (m || "").trim(); if (!t) return ""; const i = norm(l).lastIndexOf(t.slice(0, 3)); return i >= 0 ? l.slice(i).trim() : t; };
  const n = norm(l).replace(/[’`]/g, "'").replace(/\s+/g, " ").trim();
  let m = new RegExp(`^d?e?bit(?:e|ee)?\\s+(?:differe\\s+)?(?:prevu\\s+)?(?:au|le|du)\\s+(\\d{1,2})(?:er)?\\s+${CAP_MRE}\\.?(?:\\s+(\\d{4}))?`).exec(n.replace(/^debite?\b/, "debit"));
  if (/^(debit|debite)\b/.test(n) && m) return {k: "S", vdebit: capYear(Number(m[1]), CAP_MOIS[m[2]], m[3], true)};
  if (/^(debit|debite)\b/.test(n)) return {k: "S", vdebit: null};
  m = new RegExp(`^(?:(?:lun|mar|mer|jeu|ven|sam|dim)[a-z]*\\.?,?\\s+)?(\\d{1,2})(?:er)?\\s+${CAP_MRE}\\.?(?:\\s+(\\d{4}))?(?:,?\\s*a?\\s*\\d{1,2}\\s*[h:]\\s*\\d{2})?\\s*(?:[-–—,]\\s*(.*))?$`).exec(n);
  if (m) return {k: "D", date: capYear(Number(m[1]), CAP_MOIS[m[2]], m[3]), place: orig(m[4])};
  m = /^(?:(?:lun|mar|mer|jeu|ven|sam|dim)[a-z]*\.?\s+)?(\d{1,2})[/.](\d{1,2})(?:[/.](\d{2,4}))?\s*(?:[-–—]\s*(.*))?$/.exec(n);
  if (m && Number(m[2]) <= 12) return {k: "D", date: capYear(Number(m[1]), Number(m[2]), m[3]), place: orig(m[4])};
  m = /^(aujourd'hui|hier)\b\s*(?:[-–—]\s*(.*))?$/.exec(n);
  if (m) return {k: "D", date: m[1] === "hier" ? addDays(today(), -1) : today(), place: orig(m[2])};
  if (/^[^a-z0-9]*(en cours|en attente)( de traitement)?[^a-z0-9]*$/.test(n)) return {k: "P"};
  if (CAP_NOISE.test(n) || !/[a-z0-9]/.test(n)) return {k: "N"};
  return {k: "T", text: l.trim()};
}

/* un texte → une suite de morceaux : libellé (T), montant (A), jour (D), titre de groupe (S), « en cours » (P), bruit (N) */
function capTokens(text) {
  const out = [];
  for (let l of String(text || "").replace(/[   ]/g, " ").replace(/[−–]/g, "-").split(/\r?\n/)) {
    l = l.trim(); if (!l) continue;
    const a = CAP_AMT.exec(l);
    if (a) { const rest = l.slice(0, a.index).trim(), v = Number(a[2].replace(/[ .]/g, "") + "." + a[3]) * (a[1] === "+" ? 1 : -1);
      if (rest) { const c = capLine(rest); if (c.k !== "N") out.push(c); }
      out.push({k: "A", v, sign: !!a[1], head: /encours|solde/.test(norm(rest))}); continue; }
    out.push(capLine(l));
  }
  return out;
}

/* nettoie un libellé de banque : références, « CB », ponctuation collée */
function capClean(s) {
  return String(s || "").replace(/^(paiement par carte|paiement cb|carte|cb|prlv sepa|prlv|prelevement)\s+/i, "")
    .replace(/[.*#]\s*[A-Z]{0,4}\d{4,}\w*/g, "").replace(/\s+[A-Z]{0,3}\d{5,}\w*$/g, "").replace(/\s+\d{2}\/\d{2}(\/\d{2,4})?\s*$/, "")
    .replace(/\s{2,}/g, " ").replace(/[\s.,;:\-]+$/, "").trim();
}

/* v134 : une seule lecture, par paquets. Un paquet = des opérations (libellé et jour) et leurs montants, dans l'ordre où ils arrivent : une
   ligne après l'autre (un paquet par opération) ou en colonnes (un seul paquet). Le 1er montant va à la 1re opération, etc.
   Un paquet où il manque un montant ou un jour n'est jamais deviné : ses opérations sont laissées de côté et signalées (`miss` sur la liste). */
function parseCapture(text) {
  const tk = capTokens(text), packs = []; let p = null, it = null, sec = null, last = null;
  const open = () => { packs.push(p = {items: [], am: []}); it = null; };
  const item = () => { p.items.push(it = {names: [], date: null, place: "", vdebit: sec, inl: null, pend: false}); return it; };
  open();
  for (const t of tk) {
    if (t.k === "N") continue;
    if (t.k === "S") { sec = t.vdebit; if (it && !it.date && it.inl == null) { p.items.pop(); it = null; } }
    else if (t.k === "T") {
      if (it && it.date && !p.am.length && /[,-]$/.test(it.place)) { it.place += " " + t.text; continue; }
      if (p.am.length) open();
      if (!it || it.date) item();
      it.names.push(t.text); }
    else if (t.k === "D") { if (!it || it.date) { if (p.am.length >= p.items.length && p.items.length) open(); item(); } it.date = t.date; it.place = t.place; }
    else if (t.k === "A") {
      if (t.head) { if (it && !it.date) { p.items.pop(); it = null; } continue; }
      if (!p.items.length) continue;
      p.am.push({v: t.v, pend: false}); if (it && !it.date) it.inl = t.v; }
    else if (t.k === "P") { if (last === "A" && p.am.length) p.am[p.am.length - 1].pend = true; else if (it) it.pend = true; }
    last = t.k;
  }
  const out = [], miss = []; let seen = false;
  const lab = o => { const raw = o.names.join(" ").replace(/\s+/g, " ").trim(); return {raw, label: capClean(raw) || raw}; };
  for (const q of packs) {
    let l = q.items;
    /* la ville coupée en deux lignes : un morceau sans jour juste après une opération datée */
    if (l.length === q.am.length + 1) { const k = l.findIndex((o, n) => n && !o.date && l[n - 1].date); if (k > 0) { l[k - 1].place += " " + l[k].names.join(" "); l.splice(k, 1); } }
    /* haut de la capture coupé : un jour seul, sans libellé ni montant */
    if (l.length === q.am.length + 1 && !l[0].names.length) l.shift();
    const whole = l.length === q.am.length && l.every(o => o.date);
    l.forEach((o, n) => { const {raw, label} = lab(o);
      if (whole && label && q.am[n].v) { seen = true; out.push({raw, label, amount: r2(q.am[n].v), date: o.date, place: o.place.trim(), vdebit: o.vdebit || null, pend: o.pend || q.am[n].pend}); }
      else if (o.date || (q.am.length && seen)) { seen = true; miss.push(label || "Opération du " + dayShort(o.date)); } });
  }
  out.miss = miss;
  return out;
}

/* texte collé dans le + : une liste d'au moins 2 opérations, ou une seule copiée de la banque (jour de la semaine abrégé sur sa ligne) */
function capReady(v) {
  const r = parseCapture(v), n = r.length + r.miss.length;
  return n >= 2 || (n === 1 && /^\s*(lun|mar|mer|jeu|ven|sam|dim)\.\s+\d{1,2}/im.test(v) && v.trim().split(/\n/).length >= 2);
}

/* nom et catégorie proposés : d'abord ce que tu as choisi pour ce libellé lors d'une capture, puis le même libellé déjà saisi,
   puis un libellé qui commence pareil (au moins 4 lettres), sinon le libellé de la banque en minuscules */
const capKey = s => norm(capClean(s)).replace(/[^a-z0-9]+/g, " ").trim();
function capGuess(label) {
  const k = capKey(label), mem = (S().capMap || {})[k];
  if (mem) return {name: mem.name, cat: mem.cat || null, why: "mem"};
  const byName = lastCatByName(), names = Object.values(A().tx).filter(t => t.name).sort((a, b) => b.date.localeCompare(a.date));
  let hit = names.find(t => capKey(t.name) === k);
  if (!hit && k.length >= 4) hit = names.find(t => { const n = capKey(t.name); return n.length >= 4 && (n.startsWith(k) || k.startsWith(n)); });
  if (hit) return {name: hit.name, cat: byName[norm(hit.name)] || null, why: "name"};
  const pretty = label.toLowerCase().replace(/(^|[\s'’\-.])(\p{L})/gu, (x, a, b) => a + b.toUpperCase())
    .replace(/(?<=\s)(De|Des|Du|La|Le|Les|Et|Au|Aux|En)(?=\s)/g, w => w.toLowerCase());
  return {name: pretty, cat: null, why: ""};
}

/* déjà là ? une opération du compte du même montant à 4 jours près : validée = déjà saisie ; créée ou importée = à valider (rapprochée),
   sauf si la banque la dit encore « en cours » : rien à faire */
function capAnalyse(rows, accId) {
  const ex = (idx()[accId] || []).map(([x]) => x).filter(x => x.st !== "annulee"), used = new Set();
  return rows.map(r => {
    const near = ex.filter(x => !used.has(x.id) && Math.abs(amtFor(x, accId) - r.amount) < 0.005 && Math.abs(daysBetween(x.date, r.date)) <= 4)
      .sort((a, b) => Math.abs(daysBetween(a.date, r.date)) - Math.abs(daysBetween(b.date, r.date)));
    const m = near[0];
    if (m) { used.add(m.id); return {...r, act: !r.pend && ["saisie", "importee"].includes(sideSt(m, accId)) ? "match" : "dup", m}; }
    return {...r, act: "new"};
  });
}

/* compte proposé : avec des titres « Débit différé », la carte à débit différé la plus utilisée ces 60 derniers jours */
function capAccount(rows) {
  const last = S().capAcc, def = last && A().acc[last] && !A().acc[last].hidden ? last : mainAcc(), cards = accList().filter(a => a.type === "carte" && !a.imm && !a.hidden);
  if (!rows.some(r => r.vdebit) || !cards.length) return def;
  const from = addDays(today(), -60), n = c => (idx()[c.id] || []).filter(([x]) => x.date >= from).length;
  return cards.slice().sort((a, b) => n(b) - n(a))[0].id;
}

/* la banque dit sur quel débit tombe l'achat : si Pécule le rangerait ailleurs d'après sa date, on pose la « Date de débit (carte) » */
function capVdate(c, r) {
  if (!c || c.type !== "carte" || c.imm || !r.vdebit || !c.debitDay) return null;
  if (cardDebitFor(c, r.date) === r.vdebit) return null;
  for (let k = 1; k <= 45; k++) { const d = addDays(r.date, k); if (cardDebitFor(c, d) === r.vdebit) return d; }
  return null;
}

const CAP_ACT = {new: "Nouvelle", match: "À valider", dup: "Déjà saisie", ign: "Ignorée"};
function CaptureSheet({text, close}) {
  const [rows, setRows] = useState(() => parseCapture(text || "")), [miss, setMiss] = useState(() => parseCapture(text || "").miss);
  const [accId, setAcc] = useState(() => capAccount(parseCapture(text || "")));
  const [over, setOver] = useState({}), [ed, setEd] = useState({}), [catAt, setCatAt] = useState(null), [busy, setBusy] = useState(false);
  const an = useMemo(() => capAnalyse(rows, accId).map(r => ({...r, g: capGuess(r.label)})), [rows, accId, Store.v]);
  const actOf = (r, i) => over[i] || r.act;
  const nameOf = (r, i) => ed[i]?.name ?? r.g.name, catOf = (r, i) => ed[i] && "cat" in ed[i] ? ed[i].cat : r.g.cat;
  const cycle = (r, i) => { const o = r.m ? [r.act, "new", "ign"] : ["new", "ign"]; const c = actOf(r, i); setOver({...over, [i]: o[(o.indexOf(c) + 1) % o.length]}); };
  /* un nom ou une catégorie changés valent pour toutes les lignes du même libellé de la banque */
  const setEdI = (i, p) => { const k = capKey(an[i].label), n = {...ed}; an.forEach((r, j) => { if (capKey(r.label) === k) n[j] = {...(n[j] || {}), ...p}; }); setEd(n); };
  /* v131 (Nicolas : « impossible de coller ») : l'iPhone peut refuser le bouton Coller (presse-papiers) ; un cadre permet toujours
     de coller à la main (appui long › Coller), et le texte collé y est lu tout de suite */
  const [pOpen, setPOpen] = useState(!rows.length), pRef = useRef(null);
  const addText = v => { const add = parseCapture(v); setMiss(add.miss); if (!add.length) { if (String(v || "").trim() && !add.miss.length) toast("Pécule n'a pas trouvé d'opérations dans ce texte"); return false; }
    const key = r => r.date + "|" + r.amount + "|" + capKey(r.label), have = new Set(rows.map(key)), nw = add.filter(r => !have.has(key(r)));
    if (!rows.length) setAcc(capAccount(add));
    setRows([...rows, ...nw].sort((a, b) => b.date.localeCompare(a.date))); setPOpen(false);
    if (rows.length) toast(nw.length ? nWord(nw.length, "opération") + " de plus" : "Déjà toutes dans la liste"); return true; };
  const more = async () => { let v = null; try { v = await navigator.clipboard.readText(); } catch {}
    if (v && addText(v)) return;
    setPOpen(true); setTimeout(() => pRef.current && pRef.current.focus(), 50);
    if (v == null) toast("Appuie longuement dans le cadre, puis Coller"); };
  const pasteBox = html`<div class="cap-pbox"><textarea ref=${pRef} class="cap-paste" rows="3" aria-label="Colle ici le texte de la capture" placeholder="Appuie longuement ici, puis « Coller »"
      onInput=${e => { if (addText(e.target.value)) e.target.value = ""; }}></textarea>
    <button type="button" class="qk-pst" onClick=${more}><${Ic} n="copy" s=${15} />Coller</button></div>`;
  const missBox = miss.length ? html`<div class="cap-miss" role="status"><b>${miss.length > 1 ? miss.length + " opérations laissées de côté" : "Une opération laissée de côté"}</b>
    <span>${miss.join(", ")}</span><span>Il manque un montant, un nom ou une date dans le texte copié. Recopie ${miss.length > 1 ? "ces lignes" : "cette ligne"}, ou saisis-${miss.length > 1 ? "les" : "la"} à la main.</span></div>` : "";
  const cnt = a => an.filter((r, i) => actOf(r, i) === a).length;
  const go = async () => {
    const ops = [], mem = {...(S().capMap || {})}, c = A().acc[accId];
    an.forEach((r, i) => { const a = actOf(r, i);
      if (a === "new") { const name = (nameOf(r, i) || r.label).trim(), cat = catOf(r, i);
        let t = {k: "tx", id: uid("tx"), account: accId, date: r.date, name, amount: r.amount, splits: [{cat, amount: r.amount}], st: r.pend ? "saisie" : "pointee", pay: c && c.type === "carte" ? "cb" : guessPay(r.raw)};
        const vd = capVdate(c, r); if (vd) t.vdate = vd;
        if (!cat) { t = applyRules(t, {isNew: true}); }
        ops.push(["put", t]);
        mem[capKey(r.label)] = {name, cat: t.splits[0].cat || null}; }
      else if (a === "match") ops.push(["put", setSide(r.m, accId, "pointee")]); });
    if (!ops.length) return close();
    ops.push(["put", {...S(), k: "set", id: "set_main", capMap: mem, capAcc: accId}]);
    setBusy(true); await Store.bulk(ops); close();
    toast(nWord(cnt("new"), "opération") + " ajoutée" + (cnt("new") > 1 ? "s" : "") + (cnt("match") ? " · " + cnt("match") + " validée" + (cnt("match") > 1 ? "s" : "") : ""));
  };
  if (!rows.length) return html`<${Sheet} title="Rattraper avec une capture" close=${close}>
    <div class="cap-empty"><p class="help">Dans l'app de ta banque, fais une capture de la liste des opérations. Ouvre-la dans Photos, appuie longuement sur le texte, « Tout sélectionner », puis « Copier ». Reviens ici et colle le texte dans le cadre.</p></div>
    ${missBox}${pasteBox}</${Sheet}>`;
  const groups = []; an.forEach((r, i) => { const k = r.vdebit || ""; let g = groups.find(x => x.k === k); if (!g) groups.push(g = {k, l: []}); g.l.push([r, i]); });
  return html`<${Sheet} title="Rattraper avec une capture" close=${close}>
    <div class="cap-top">
      <${Field} label="Sur le compte" id="cap-acc"><${AccSelect} id="cap-acc" v=${accId} set=${v => { setAcc(v); setOver({}); }} /></${Field}>
      <div class="chips"><span class="pill ok">${cnt("new")} nouvelle${cnt("new") > 1 ? "s" : ""}</span>${cnt("match") ? html`<span class="pill acc">${cnt("match")} à valider</span>` : ""}${cnt("dup") ? html`<span class="pill">${cnt("dup")} déjà saisie${cnt("dup") > 1 ? "s" : ""}</span>` : ""}</div>
      <div class="help">Touche l'étiquette d'une ligne pour l'ignorer ou la créer quand même. Pécule retient le nom et la catégorie que tu choisis pour chaque libellé de la banque.</div>
      ${missBox}
    </div>
    ${groups.map(g => html`${g.k && html`<div class="cap-sec">Débit le ${dayShort(g.k)}</div>`}<div class="cap-list">${g.l.map(([r, i]) => { const a = actOf(r, i), off = a === "dup" || a === "ign";
      return html`<div class=${"cap-row" + (off ? " off" : "")}>
        <div class="cap-l1"><span class="cap-bank">${r.label}${r.place ? " · " + r.place : ""}</span><span class=${"amt" + (r.amount > 0 ? " pos" : "")}>${fmt(r.amount, true)}</span></div>
        ${a === "new" ? html`<div class="cap-l2"><input class="cap-name" aria-label=${"Nom de l'opération " + r.label} value=${nameOf(r, i)} onInput=${e => setEdI(i, {name: e.target.value})} />
            <button type="button" class=${"cap-cat" + (catOf(r, i) ? "" : " none")} onClick=${() => setCatAt(catAt === i ? null : i)}>${catOf(r, i) ? html`<${CatGlyph} id=${catOf(r, i)} box=${20} s=${12} /> ${catName(catOf(r, i))}` : "+ Catégorie"}</button></div>
          ${catAt === i && html`<div class="cap-grid"><${CatGrid} v=${catOf(r, i)} income=${r.amount > 0} onPick=${c => { setEdI(i, {cat: c}); setCatAt(null); }} /></div>`}`
          : html`<div class="cap-l2 t2">${a === "ign" ? "Ne sera pas ajoutée" : "« " + r.m.name + " » du " + dayShort(r.m.date) + (a === "match" ? ", sera validée" : "")}</div>`}
        <div class="cap-l3"><span class="t2">${dayLabel(r.date)}${r.pend ? (a === "new" ? " · en cours, « créée »" : " · en cours") : ""}</span><button type="button" class=${"cap-act " + a} onClick=${() => cycle(r, i)}>${CAP_ACT[a]}</button></div>
      </div>`; })}</div>`)}
    ${pOpen ? pasteBox : html`<button type="button" class="link cap-more" onClick=${more}>+ Coller une autre capture</button>`}
    <button class="btn pri" disabled=${busy || !(cnt("new") + cnt("match"))} onClick=${go}>${cnt("new") + cnt("match") ? "Ajouter " + (cnt("new") ? nWord(cnt("new"), "opération") : "") + (cnt("new") && cnt("match") ? " et valider " + cnt("match") : cnt("match") ? "Valider " + cnt("match") : "") : "Rien à ajouter"}</button>
  </${Sheet}>`;
}
