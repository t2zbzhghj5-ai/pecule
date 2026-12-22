"use strict";
/* Pécule — Saisie : texte, conversation, interpréter et valider.
   Scripts classiques chargés dans l'ordre (defer) : ils partagent leurs déclarations. Voir index.html. */

/* ============ Champs date sur iPhone ============ */
/* Safari iOS ne signale parfois le choix d'une date que par l'événement « change » : on le relaie en « input » pour que la valeur saisie ne soit jamais perdue. */
document.addEventListener("input", e => { const t = e.target; if (t && t.tagName === "INPUT") t.__pv = t.value; }, true);
const relayDate = e => { const t = e.target; if (!t || t.tagName !== "INPUT" || !["date", "month", "time", "datetime-local"].includes(t.type)) return; if (t.__pv === t.value) return; t.__pv = t.value; t.dispatchEvent(new Event("input", {bubbles: true})); };
document.addEventListener("change", relayDate, true);
document.addEventListener("blur", relayDate, true);

/* ============ Saisie conversationnelle ============ */
const QMOIS = ["janvier","fevrier","mars","avril","mai","juin","juillet","aout","septembre","octobre","novembre","decembre"];
const QJOURS = ["dimanche","lundi","mardi","mercredi","jeudi","vendredi","samedi"];
const QSYN = [
  [/\b(resto|restos|restaurant|restau|brasserie|bistrot|pizzeria|kebab|sushi|burger|mcdo|macdo|cafe|bar|terrasse|dejeuner|diner)\b/, "restaurants"],
  [/\b(cantine|ministere|self|cafeteria)\b/, "cantine"],
  [/\b(courses|supermarche|carrefour|monoprix|monop|franprix|leclerc|lidl|auchan|intermarche|casino|picard|biocoop|naturalia|boulangerie|boucherie|marche|epicerie)\b/, "courses"],
  [/\b(pharmacie|pharma|medicaments?)\b/, "pharmacie"],
  [/\b(medecin|docteur|generaliste|kine|osteo|consultation)\b/, "médecin"],
  [/\b(dentiste|opticien|lunettes|optique)\b/, "optique & dentaire"],
  [/\b(essence|carburant|gasoil|diesel|plein)\b/, "carburant"],
  [/\b(parking|peage|stationnement)\b/, "parking & péage"],
  [/\b(navigo|ratp|metro|bus|tram|rer)\b/, "transports en commun"],
  [/\b(sncf|train|tgv|ouigo|avion|vol|billet)\b/, "train & avion"],
  [/\b(velo|cycliste)\b/, "vélo"],
  [/\b(cine|cinema|concert|theatre|expo|musee|sortie|soiree)\b/, "sorties"],
  [/\b(yoga|sport|salle|piscine|abonnement sport)\b/, "sport & yoga"],
  [/\b(netflix|spotify|deezer|disney|abonnement|abo)\b/, "abonnements"],
  [/\b(livre|livres|journal|presse|magazine)\b/, "culture & presse"],
  [/\b(retrait|distributeur|dab|especes|liquide|cash)\b/, "cash"],
  [/\b(extra)\b/, "extra"],
  [/\b(cadeau|cadeaux|anniversaire)\b/, "cadeaux"],
  [/\b(loyer)\b/, "loyer"],
  [/\b(edf|electricite|engie)\b/, "électricité"],
  [/\b(orange|free|sfr|bouygues|sosh|internet|forfait|box)\b/, "internet & mobile"],
  [/\b(mutuelle)\b/, "mutuelle"],
  [/\b(impot|impots|taxe)\b/, "impôts"],
  [/\b(vetement|vetements|habits|chaussures|zara|uniqlo|decathlon)\b/, "vêtements"],
  [/\b(coiffeur|coiffure)\b/, "divers"],
  [/\b(salaire|paie|paye)\b/, "salaire"],
  [/\b(rembourse|remboursement|rembourser)\b/, "remboursements"],
];
const QFILL = new Set(["j","ai","je","jai","paye","payé","payer","depense","dépensé","depense","pour","avec","la","le","les","de","du","des","d","en","a","à","au","aux","sur","chez","un","une","eur","euro","euros","€","ma","mon","mes","me","m","ce","cet","cette","matin","midi","soir","aujourd","hui","aujourdhui","hier","avant","demain","apres","dernier","derniere","prochain","prochaine","et","fait","faire","acheté","achete","achat","via","par","carte","cb","cheque","chèque","virement","vire","viré","prelevement","prélèvement","depuis","vers","l","y","fois","compte","montant","categorie","catégorie","somme","total","operation","opération","nouvelle","nouveau"]);
function qDayOfMonth(t, day, monthIdx, year) {
  const [ty, tm] = t.split("-").map(Number);
  const y = year ? (year < 100 ? 2000 + year : year) : ty, m = monthIdx != null ? monthIdx + 1 : tm;
  const d = Math.min(day, dim(y, m));
  return `${y}-${pad(m)}-${pad(d)}`;
}
function qAccAliases() {
  const out = [];
  for (const a of accList(true)) {
    const n = norm(a.name), al = new Set([n]);
    /* v96 : une carte se nomme par ses chiffres ou par « cb / carte » + un mot (un prénom seul est une personne, pas la carte) */
    for (const w of n.split(/[^a-z0-9]+/)) if (w.length >= 3 && !["compte", "carte", "the"].includes(w)) { if (a.type === "carte" && !/^\d+$/.test(w)) { al.add("cb " + w); al.add("carte " + w); } else al.add(w); }
    if (a.type === "epargne") al.add("epargne");
    for (const x of al) out.push([x, a]);
  }
  return out.sort((p, q) => q[0].length - p[0].length);
}
/* kind (v137) : le type choisi à l'ouverture. Revenu : jamais un virement ni une dépense ; Dépense : un virement seulement si « vers <compte> » est écrit. */
function parseOne(text, ctxAcc, sharedDate, kind) {
  const t = today(); let s = " " + norm(text).replace(/['’]/g, " ").replace(/\b50\s*\/\s*50\b/g, " ").replace(/\b(moitie moitie|moitie|partage)\b/g, " ") + " ";
  const used = []; const cut = (m) => { s = s.replace(m, " ".repeat(m.length)); };
  let date = null, catX = null;
  { const mc = s.match(/\bcat[eé]gorie\s*:?\s+([a-z&' ]{3,30}?)(?=\s*(?:[,;.]|$|\s(?:de|du|le|la|les|montant|sur|vers|pour|avec|en|et|a|au)\s|\s\d))/);
    if (mc) { const w = mc[1].trim(); const c = cats().find(c => norm(c.name) === w) || cats().find(c => norm(c.name).startsWith(w.replace(/s$/, ""))) || cats().find(c => w.startsWith(norm(c.name).replace(/s$/, ""))); if (c) catX = c.id; else for (const [re, cn] of QSYN) if (re.test(" " + w + " ")) { catX = findCat(cn); if (catX) break; } cut(mc[0]); } }
  // dates explicites
  let m = s.match(/\b(\d{1,2})[\/.\-](\d{1,2})(?:[\/.\-](\d{2,4}))?\b/);
  if (m) { date = qDayOfMonth(t, Number(m[1]), Number(m[2]) - 1, m[3] ? Number(m[3]) : null); cut(m[0]); }
  if (!date && (m = s.match(new RegExp(`\\b(?:le\\s+)?(\\d{1,2}|1er)\\s+(${QMOIS.join("|")})(?:\\s+(\\d{4}))?`)))) { date = qDayOfMonth(t, m[1] === "1er" ? 1 : Number(m[1]), QMOIS.indexOf(m[2]), m[3] ? Number(m[3]) : null); cut(m[0]); }
  if (!date && (m = s.match(/\bavant[ -]hier\b/))) { date = addDays(t, -2); cut(m[0]); }
  if (!date && (m = s.match(/\bapres[ -]demain\b/))) { date = addDays(t, 2); cut(m[0]); }
  if (!date && (m = s.match(/\bhier\b/))) { date = addDays(t, -1); cut(m[0]); }
  if (!date && (m = s.match(/\bdemain\b/))) { date = addDays(t, 1); cut(m[0]); }
  if (!date && (m = s.match(/\b(aujourd hui|aujourdhui|ce matin|ce midi|ce soir|tout a l heure|maintenant)\b/))) { date = t; cut(m[0]); }
  if (!date && (m = s.match(new RegExp(`\\b(${QJOURS.join("|")})(\\s+(dernier|prochain))?\\b`)))) {
    const wd = QJOURS.indexOf(m[1]), cur = P(t).getDay(); let diff = (cur - wd + 7) % 7;
    if (m[3] === "prochain") date = addDays(t, ((wd - cur + 7) % 7) || 7); else date = addDays(t, -(diff || (m[3] === "dernier" ? 7 : 0)));
    cut(m[0]);
  }
  if (!date && (m = s.match(/\ble\s+(\d{1,2}|1er)\b(?!\s*(?:€|eur|,|\.\d))/))) { date = qDayOfMonth(t, m[1] === "1er" ? 1 : Number(m[1])); cut(m[0]); }
  // comptes
  const found = [];
  for (const [al, a] of qAccAliases()) {
    const re = new RegExp(`\\b${al.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`);
    const mm = s.match(re); if (!mm) continue;
    const idx = mm.index; const before = s.slice(Math.max(0, idx - 10), idx);
    if (!found.some(f => f.a.id === a.id)) found.push({a, idx, from: /\b(de|du|depuis|d)\s+(?:la\s+|le\s+|l\s+|mon\s+|ma\s+)?$/.test(before), to: /\b(vers|a|au|sur|pour)\s+(?:la\s+|le\s+|l\s+|mon\s+|ma\s+)?$/.test(before), vers: /\bvers\s+(?:la\s+|le\s+|l\s+|mon\s+|ma\s+)?$/.test(before)});
    cut(mm[0]);
  }
  found.sort((p, q) => p.idx - q.idx);
  const raw = " " + norm(text) + " ";
  let pay = /\b(cb|carte)\b/.test(raw) ? "cb" : /\bcheque\b/.test(raw) ? "cheque" : /\b(especes|liquide)\b/.test(raw) ? "especes" : /\bprelev/.test(raw) ? "prelevement" : /\bvir(ement|e)\b/.test(raw) ? "virement" : null;
  if (/\b(cb|carte)\b/.test(raw) && !found.some(f => f.a.type === "carte")) {
    const base = ctxAcc && A().acc[ctxAcc]; const cards = accList().filter(c => c.type === "carte" && (base ? c.linked === base.id || c.id === base.id : true));
    if (cards.length === 1) found.push({a: cards[0], idx: 999, from: false, to: false});
  }
  // montant
  let amount = null, mAll = [...s.matchAll(/(\d{1,3}(?:[   ]\d{3})+|\d+)(?:[.,](\d{1,2}))?\s*(€|eur\b|euros?\b)?/g)];
  const withEur = mAll.filter(x => x[3]); const pick = withEur.length ? withEur[withEur.length - 1] : mAll[mAll.length - 1];
  if (pick) { amount = Number(pick[1].replace(/[   ]/g, "") + (pick[2] ? "." + pick[2] : "")); cut(pick[0]); }
  // sens
  /* v96 : « 200 vers LDDS » est un virement, même sans le mot « virement » */
  const isTr = kind !== "income" && (kind !== "expense" || found.some(f => f.vers && f.a.type !== "carte")) && (/\b(virement|vire|transfert|transfere|verse|mets?)\b/.test(raw) || found.some(f => f.vers && f.a.type !== "carte")) && (found.length >= 2 || found.some(f => f.a.id !== ctxAcc && (f.a.type !== "carte")));
  const income = kind === "income" || kind !== "expense" && !isTr && /\b(rembourse|remboursement|recu|recois|touche|salaire|paie|vendu|vente|gagne|credit|rentree)\b/.test(raw) && !/\bje (lui |l )?rembourse\b/.test(raw);
  let account = ctxAcc || mainAcc(), to = null;
  if (isTr) {
    const fr = found.find(f => f.from), tt = found.find(f => f.to && f !== fr);
    if (fr && tt) { account = fr.a.id; to = tt.a.id; }
    else if (found.length >= 2) { account = (fr || found.find(f => f !== tt)).a.id; to = (tt || found.find(f => f.a.id !== account)).a.id; }
    else if (fr) { account = fr.a.id; to = ctxAcc && ctxAcc !== fr.a.id ? ctxAcc : mainAcc(); }
    else { const o = found.find(f => f.a.id !== account); to = o ? o.a.id : null; }
    if (to === account) to = null;
  } else if (found.length) account = (found.find(f => f.a.type === "carte") || found[found.length - 1]).a.id;
  // libellé
  let name = "";
  const chez = norm(text).match(/\bchez\s+([a-z0-9][\w'’\- ]{1,30}?)(?=\s+(?:\d|pour|avec|hier|aujourd|le\s|ce\s|en\s|par\s|cb|carte)|[,.;]|$)/);
  if (chez) name = chez[1];
  else name = s.split(/\s+/).filter(w => w && !QFILL.has(w) && !/^\d+$/.test(w)).join(" ");
  name = name.replace(/[,;:.!?«»"()]+/g, " ").trim().replace(/\s+/g, " ");
  if (name && !/[a-z]{2}/i.test(norm(name))) name = "";
  // garder la casse d'origine si possible
  if (name) { const ix = norm(text).indexOf(name); if (ix >= 0) name = text.slice(ix, ix + name.length); name = name.charAt(0).toUpperCase() + name.slice(1); }
  // catégorie
  let catId = catX;
  if (isTr && !catId) for (const [re, cn] of QSYN) if (re.test(raw) && !/\b(cash|retrait)\b/.test(raw)) { catId = findCat(cn); if (catId) break; }
  if (!isTr && !catId) {
    const probe = {k: "tx", name: name || text, account, amount: income ? (amount || 0) : -(amount || 0), splits: [{cat: null, amount: 0}]};
    try { const r = applyRules(probe, {isNew: true}); catId = r?.splits?.[0]?.cat || null; } catch {}
    if (!catId && name) { const nn = norm(name).split(" ")[0]; if (nn.length >= 3) { const cnt = {}; for (const x of Object.values(A().tx)) if (norm(x.name).startsWith(nn) && x.splits?.length === 1 && x.splits[0].cat) cnt[x.splits[0].cat] = (cnt[x.splits[0].cat] || 0) + 1; const best = Object.entries(cnt).sort((p, q) => q[1] - p[1])[0]; if (best) catId = best[0]; } }
    if (!catId) for (const c of cats()) { const cn = norm(c.name); if (cn.length >= 4 && new RegExp(`\\b${cn.replace(/[.*+?^${}()|[\]\\&]/g, "\\$&")}s?\\b`).test(raw)) { catId = c.id; break; } }
    if (!catId) for (const [re, cn] of QSYN) if (re.test(raw)) { catId = findCat(cn); if (catId) break; }
  }
  if (!name) name = isTr ? "Virement vers " + (to ? accName(to) : "…") : catId ? catName(catId).charAt(0).toUpperCase() + catName(catId).slice(1) : "";
  if (A().acc[account]?.type === "carte" && !pay) pay = "cb";
  const half = /\b(50\s*\/\s*50|moitie|moitie moitie|a deux|partage)\b/.test(raw);
  return {name: name.replace(/\b50\s*\/?\s*50\b/g, "").replace(/\s+/g, " ").trim(), amount, income, date: date || sharedDate || t, account, to, cat: catId, pay: pay || (isTr ? "virement" : "cb"), tr: isTr, half, accX: found.length > 0, fromX: isTr && (found.some(f => f.from) || (found.length >= 2 && A().acc[account]?.type !== "carte"))};
}
function parseOps(text, ctxAcc) {
  const raw = String(text || "").trim(); if (!raw) return [];
  let parts = raw.split(/\n|;/).map(x => x.trim()).filter(Boolean);
  parts = parts.flatMap(p => { const sub = p.split(/\s+(?:et|puis|\+)\s+/i); return sub.length > 1 && sub.every(x => /\d/.test(x)) ? sub : [p]; });
  const whole = parseOne(raw, ctxAcc, null), shared = parts.length > 1 && whole.date !== today() ? whole.date : null;
  return parts.map(p => parseOne(p, ctxAcc, shared));
}
/* ============ Saisie par le texte (v96, maquette A « Écris, c'est tout ») ============
   Le + comprend, au fil de la frappe, une phrase (« Boulangerie 4,20 hier carte perso ») ou une notification de banque collée.
   quickParse renvoie une opération par ligne qui a un montant (une seule pour une phrase ou une notification), avec les morceaux
   de texte compris (spans) pour les colorer. Rien n'est enregistré ici : c'est le bouton Enregistrer qui le fait. */
const QK_BANK = /\b(paiement|achat|debit|debite|credit|credite|votre carte|votre compte|retrait|prelevement|transaction)\b/;
const QK_FREQ = /\b(?:tous les|toutes les|chaque)\s+(?:\d+\s+)?(?:mois|ans?|annees?|semaines?|jours?)\b|\bpar (?:mois|an|semaine|jour)\b|\b(?:mensuel|hebdo|annuel|trimestriel|semestriel|quotidien)\w*/;
/* la dernière opération de ce nom (pour sa casse, son compte et sa catégorie habituels) */
const qkLast = name => { const k = norm(name || "").trim(); if (!k) return null; return memo("qkl", () => { const m = new Map();
  for (const t of Object.values(A().tx)) { if (t.kind || t.st === "annulee" || !t.name) continue; const n = norm(t.name).trim(), o = m.get(n); if (!o || t.date > o.date) m.set(n, t); }
  return m; }).get(k) || null; };
const qkCatLoose = cn => { const k = norm(cn); return cats().find(c => norm(c.name) === k)?.id || cats().find(c => norm(c.name).startsWith(k))?.id || cats().find(c => k.length >= 5 && norm(c.name).includes(k.replace(/s$/, "")))?.id || null; };
function quickOne(line, ctx) {
  const t = today(), nl = norm(line).replace(/[’]/g, "'"), ok = id => id && qkOk(id) ? id : null;
  let d = null, bank = false;
  /* v98 : « retrait 50 vers Porte-monnaie » est une phrase à toi (un virement vers un de tes comptes), pas une notification de la banque */
  if (QK_BANK.test(nl) && line.trim().length > 25) { const b = parseBankText(line)[0], p1 = b ? parseOne(line, ctx.acc || null, null, ctx.kind) : null;
    if (b && !(p1.tr && p1.to)) { bank = true; d = {name: b.name || "", amount: Math.abs(b.amount), income: b.amount > 0, date: b.date, account: b.account, accX: !!b.account, to: null, cat: null, tr: false, half: false, pay: b.amount > 0 ? "virement" : "cb"}; } }
  if (!d) d = parseOne(line, ctx.acc || null, null, ctx.kind);
  if (bank && ctx.kind) d.income = ctx.kind === "income";
  if (!bank && !ctx.kind && /(^|\s)\+\s?\d/.test(line)) d.income = !d.tr;
  const freq = !bank && QK_FREQ.test(nl) ? qFreq(line) : null;
  /* « le 28 » sans mois, pour une dépense passée : le 28 du mois dernier si le 28 de ce mois est encore à venir */
  if (!freq && !bank && d.date > addDays(t, 2) && /\ble\s+(\d{1,2}|1er)\b/.test(nl) && !new RegExp(`\\b(${QMOIS.join("|")}|demain|prochain)`).test(nl) && !/\d{1,2}[\/.\-]\d{1,2}/.test(nl)) {
    const [y, m, dd] = d.date.split("-").map(Number), py = m === 1 ? y - 1 : y, pm = m === 1 ? 12 : m - 1; d.date = `${py}-${pad(pm)}-${pad(Math.min(dd, dim(py, pm)))}`; }
  /* libellé : la forme déjà connue (« Intermarché »), sinon une majuscule ; une notification en capitales devient « Monoprix » */
  /* libellé tapé : sans « reçu », sans « chaque mois », sans signe, avec la casse de la frappe */
  let nm = (d.name || "").replace(/^\s*(?:j'?ai\s+)?(?:re[cç]u|re[cç]ue|re[cç]us)\b\s*/i, "");
  if (freq) nm = cleanFreqWords(nm);
  nm = nm.replace(/^[\s+\-−,;:.]+|[\s+\-−,;:]+$/g, "").trim();
  if (nm && !bank) { const ix = nl.indexOf(norm(nm)); if (ix >= 0) nm = line.slice(ix, ix + nm.length); nm = nm.charAt(0).toUpperCase() + nm.slice(1); }
  if (d.tr && !nm) nm = d.name;
  const last = nm ? qkLast(nm) : null;
  let name = (last && !isTransfer(last) ? last.name : nm || "").trim();
  if (!last && name && name === name.toUpperCase() && /[A-Z]{3}/.test(name)) name = name.charAt(0) + name.slice(1).toLowerCase();
  /* compte : celui écrit, sinon la page ouverte, le compte habituel de ce libellé, le premier compte */
  const fb = ok(ctx.acc) || ok(last && last.account) || ctx.def;
  const accFrom = d.accX ? "" : ok(ctx.acc) ? "cette page" : ok(last && last.account) ? "habituelle" : "";
  let account = d.accX && (!d.tr || d.fromX) ? d.account : fb, to = d.tr ? d.to : null;
  if (d.tr && !d.fromX && account === to) account = accList().find(a => qkOk(a.id) && a.id !== to && a.type !== "carte")?.id || account;
  let cat = d.tr ? null : d.cat;
  if (!d.tr && !cat && last && last.splits?.length === 1 && !last.splits[0].to) cat = last.splits[0].cat || null;
  if (!d.tr && !cat) for (const [re, cn] of QSYN) if (re.test(" " + nl + " ")) { cat = qkCatLoose(cn); if (cat) break; }
  /* v97 : « Essai 5 Divers » (catégorie choisie dans la barre) : le nom ne garde pas les mots de la catégorie */
  if (cat && name && /\s/.test(name)) { const cw = new Set(norm(catName(cat)).split(/[^a-z0-9]+/).filter(x => x.length >= 3)), ws = name.split(/\s+/), keep = ws.filter(x => !cw.has(norm(x).replace(/[^a-z0-9]/g, "")));
    if (keep.length && keep.length < ws.length) name = keep.join(" "); }
  const mode = d.tr && to ? "transfer" : d.tr ? "transfer" : d.income ? "income" : "expense";
  const o = {mode, amount: d.amount || 0, name, cat, account, to, date: d.date || t, half: !!d.half, freq, pay: d.pay, spans: [], accFrom};
  o.spans = qkSpans(line, nl, o, bank, d.tr || !nm);
  return o;
}
/* les morceaux compris, pour les colorer dans le champ : montant, nom, catégorie, compte, date, 50/50 et « chaque mois » */
function qkSpans(line, nl, o, bank, noName) {
  const sp = [], add = (s, e, k) => { if (s < 0 || e <= s || sp.some(x => s < x.e && e > x.s)) return; sp.push({s, e, k}); };
  const first = (re, k) => { const m = re.exec(nl); if (m) { const lead = m[0].length - m[0].trimStart().length; add(m.index + lead, m.index + m[0].trimEnd().length, k); } return m; };
  if (o.freq) { first(QK_FREQ, "date"); first(/\ble\s+(?:\d{1,2}|1er)\b/, "date"); }
  first(/\b(?:50\s*\/\s*50|moitie(?: moitie)?|a deux|partage)\b/, "extra");
  /* montant : le nombre qui vaut le montant compris */
  if (o.amount) { const re = /([+\-−]\s?)?(\d{1,3}(?:[   ]\d{3})+|\d+)(?:[.,](\d{1,2}))?(\s?(?:€|eur(?:os?)?\b))?/g; let m;
    while ((m = re.exec(nl))) { const v = Number(m[2].replace(/[   ]/g, "") + (m[3] ? "." + m[3] : "")); if (Math.abs(v - o.amount) < 0.005) { add(m.index, m.index + m[0].trimEnd().length, "amt"); break; } } }
  /* date */
  for (const re of [/\b\d{1,2}[\/.\-]\d{1,2}(?:[\/.\-]\d{2,4})?\b/, new RegExp(`\\b(?:le\\s+)?(?:\\d{1,2}|1er)\\s+(?:${QMOIS.map(x => x.slice(0, 3)).join("|")})[a-z]*\\.?(?:\\s+\\d{4})?`), /\bavant[ -]hier\b/, /\bapres[ -]demain\b/, /\bhier\b/, /\bdemain\b/, /\baujourd'?\s?hui\b/,
    new RegExp(`\\b(?:${QJOURS.join("|")})(?:\\s+(?:dernier|prochain))?\\b`), /\ble\s+(?:\d{1,2}|1er)\b(?!\s*(?:€|eur|,\d|\.\d))/]) if (first(re, "date")) break;
  /* comptes : ceux du texte qui sont le compte ou le compte d'arrivée compris */
  for (const [al, a] of qAccAliases()) { if (a.id !== o.account && a.id !== o.to) continue;
    const m = new RegExp(`(?:^|[^a-z0-9])(${al.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")})(?![a-z0-9])`).exec(nl); if (m) add(m.index + m[0].indexOf(m[1]), m.index + m[0].indexOf(m[1]) + m[1].length, "acc"); }
  { const m = /(?:\*{2,}|x{2,})\s?\d{4}\b/.exec(nl); if (m && bank) add(m.index, m.index + m[0].length, "acc"); }
  /* nom avant la catégorie quand c'est un nom propre (« Intermarché », « MONOPRIX ») ; « resto », « courses » restent la catégorie */
  const proper = o.name && !noName && (() => { const i = nl.indexOf(norm(o.name)); return i >= 0 && /[A-ZÀ-Ý]/.test(line.charAt(i)); })();
  const nameSpan = () => { if (!o.name || noName) return; const k = norm(o.name); let i = nl.indexOf(k);
    if (i < 0) { const w = k.split(/\s+/)[0]; if (w.length >= 2) i = nl.search(new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`)); if (i >= 0) add(i, i + w.length, "name"); }
    else add(i, i + k.length, "name"); };
  if (proper) nameSpan();
  /* catégorie écrite : son nom ou un mot qui la désigne (« resto ») */
  if (o.cat) { const cn = norm(catName(o.cat)).split(/[^a-z0-9]+/).filter(w => w.length >= 4);
    for (const w of cn) { const m = new RegExp(`\\b${w.replace(/s$/, "")}s?\\b`).exec(nl); if (m) { add(m.index, m.index + m[0].length, "cat"); break; } }
    for (const [re, c] of QSYN) { if (qkCatLoose(c) !== o.cat) continue; const m = new RegExp(re.source, "g").exec(nl); if (m) { const i = m.index + m[0].search(/\S/); add(i, i + m[0].trim().length, "cat"); } } }
  nameSpan();
  return sp.sort((a, b) => a.s - b.s);
}
/* v97 (maquette A « la barre propose la suite ») : la barre de propositions du champ.
   Pendant un mot : les mots déjà utilisés qui commencent pareil (libellés avec leur catégorie, comptes et cartes, catégories, jours) ;
   entre deux mots : ce qui manque, dans l'ordre « Pour quoi ? », « Payé avec ? » (ou « Reçu sur ? », « Vers quel compte ? »), « Quand ? ».
   Jamais de montant proposé : il se tape. Un toucher écrit le mot dans le champ. */
const QK_DAYS = ["aujourd'hui", "hier", "avant-hier", ...QJOURS.slice(1), QJOURS[0]];
const qkVoc = () => memo("qkvoc", () => { const m = new Map(), d0 = addDays(today(), -365);
  for (const t of [...Object.values(A().tx), ...Object.values(A().sch)]) { if (t.kind || t.st === "annulee" || !t.name) continue; const dd = t.date || t.next || ""; if (t.date && t.date < d0) continue;
    const k = norm(t.name).trim(); const e = m.get(k) || {k, n: 0, d: "", t}; e.n++; if (dd >= e.d) { e.d = dd; e.t = t; } m.set(k, e); }
  return [...m.values()].sort((a, b) => b.n - a.n || b.d.localeCompare(a.d)); });
function qkSuggest(txt, pos, o, has) {
  const before = txt.slice(0, pos), fm = /(\S+)$/.exec(before), frag = fm ? fm[1] : "", fs = pos - frag.length;
  const accIcK = id => A().acc[id]?.type === "carte" ? "card" : "wallet", accs = accList().filter(a => a.type !== "pret" && !a.hidden);
  if (frag && !/\d/.test(frag)) {
    const f = norm(frag).replace(/[’]/g, "'"), prev = norm((/(\S+)\s+$/.exec(before.slice(0, fs)) || [])[1] || ""), prevS = fs - ((/(\S+)\s+$/.exec(before.slice(0, fs)) || [""])[0].length);
    const hit = (l, w1) => { const n = norm(l); return n !== f && (n.startsWith(f) || ((w1 || f.length >= 2) && n.split(/[^a-z0-9']+/).some(w => w.startsWith(f)))); };
    const out = [];
    /* après « cb » ou « carte » : les cartes seulement, qui remplacent aussi ce mot */
    if (prev === "cb" || prev === "carte") { for (const a of accs) if (a.type === "carte" && norm(a.name).split(/[^a-z0-9]+/).some(w => w.startsWith(f))) out.push({t: a.name, k: "acc", ic: "card", s: prevS, e: pos, ins: a.name}); }
    else {
      const accFirst = /\b(vers|sur|du|de|depuis|au|avec|d')\s+(?:(?:le|la|l'|mon|ma)\s+)?$/.test(norm(before.slice(0, fs)).replace(/[’]/g, "'"));
      const afterAmt = /\d/.test(before.slice(0, fs));
      const nm = qkVoc().filter(e => !isTransfer(e.t) && hit(e.t.name)).slice(0, 4).map(e => { const c = e.t.splits?.length === 1 ? e.t.splits[0].cat : null; return {t: e.t.name, k: "name", sub: c ? catName(c) : "", cat: c, s: fs, e: pos, ins: e.t.name}; });
      const ac = accs.filter(a => hit(a.name, accFirst)).map(a => ({t: a.name, k: "acc", ic: accIcK(a.id), s: fs, e: pos, ins: a.name}));
      const dy = f.length >= 2 ? QK_DAYS.filter(x => x.startsWith(f) && x !== f).map(x => ({t: capF(x), k: "date", ic: "cal", s: fs, e: pos, ins: x})) : [];
      const ct = f.length >= 2 ? cats().filter(c => hit(c.name)).slice(0, 3).map(c => ({t: c.name, k: "cat", cat: c.id, s: fs, e: pos, ins: c.name})) : [];
      out.push(...(accFirst ? (ac.length ? ac : nm) : afterAmt ? [...dy, ...ac, ...nm, ...ct] : [...nm, ...ac, ...dy, ...ct]));
    }
    const seen = new Set(), uniq = out.filter(x => { const k = norm(x.t); if (seen.has(k)) return false; seen.add(k); return true; });
    return uniq.length ? {l: "Tu veux dire", items: uniq.slice(0, 7)} : null;
  }
  if (!has || !o || !o.amount) return null;
  /* entre deux mots : ce qui manque, après le montant */
  const kinds = new Set(o.spans.map(p => p.k)), at = txt.length, sp = /\s$/.test(txt) ? "" : " ";
  const add = ins => ({s: at, e: at, ins: sp + ins});
  /* v98 : « retrait 50 » : la barre propose aussi « vers <porte-monnaie> », si ce porte-monnaie a été réglé ainsi (création ou fiche) */
  const cashIt = o.mode === "expense" && !o.to && /\bretraits?\b/.test(norm(txt)) ? accList().filter(a => a.type === "especes" && a.cashSug && a.id !== o.account).map(a => ({t: "vers " + a.name, k: "acc", ic: "wallet", ...add("vers " + a.name)})) : [];
  if (cashIt.length && o.cat) return {l: "Vers ton porte-monnaie ?", items: cashIt};
  if (o.mode !== "transfer" && !o.cat) return {l: cashIt.length ? "Vers ton porte-monnaie, ou pour quoi ?" : o.mode === "income" ? "D'où vient cet argent ?" : "Pour quoi ?", items: [...cashIt, ...(qkCats(o.mode === "income").filter(id => cat(id)).slice(0, 6).length ? qkCats(o.mode === "income").filter(id => cat(id)).slice(0, 6) : cats().filter(c => !c.parent).slice(0, 6).map(c => c.id)).map(id => ({t: catName(id), k: "cat", cat: id, ...add(catName(id))}))]};
  if (o.mode === "transfer" && !o.to) return {l: "Vers quel compte ?", items: accs.filter(a => a.id !== o.account).map(a => ({t: a.name, k: "acc", ic: accIcK(a.id), ...add("vers " + a.name)}))};
  /* « … cb » ou « … carte » : les cartes, qui remplacent ce mot */
  { const m = /(?:^|\s)(cb|carte)\s*$/i.exec(txt); if (m && !kinds.has("acc")) { const s0 = m.index + m[0].indexOf(m[1]);
    return {l: "Quelle carte ?", items: accs.filter(a => a.type === "carte").map(a => ({t: a.name, k: "acc", ic: "card", s: s0, e: at, ins: a.name}))}; } }
  if (!kinds.has("acc")) { const l = [o.account, ...accs.map(a => a.id).filter(id => id !== o.account && id !== o.to)].filter(id => A().acc[id]);
    return {l: o.mode === "transfer" ? "Depuis ?" : o.mode === "income" ? "Reçu sur ?" : "Payé avec ?", items: l.map((id, i) => ({t: accName(id), k: "acc", ic: accIcK(id), sub: i === 0 && o.accFrom ? o.accFrom : "", ...add(o.mode === "transfer" ? "depuis " + accName(id) : accName(id))}))}; }
  if (!kinds.has("date")) { const t = today(), wd = [2, 3, 4, 5, 6].map(n => addDays(t, -n));
    return {l: "Quand ?", items: [{t: "Aujourd'hui", k: "date", ic: "cal", ...add("aujourd'hui")}, {t: "Hier", k: "date", ic: "cal", ...add("hier")},
      ...wd.map(d => ({t: capF(QJOURS[P(d).getDay()]), k: "date", ic: "cal", ...add(QJOURS[P(d).getDay()])})), {t: "Autre date…", k: "other", ic: "cal", s: at, e: at, ins: ""}]}; }
  return null;
}
function quickParse(text, ctx) {
  const raw = String(text || ""); if (!raw.trim()) return [];
  const lines = []; let off = 0; for (const l of raw.split("\n")) { lines.push({l, off}); off += l.length + 1; }
  const withAmt = lines.filter(x => /\d/.test(x.l) && x.l.replace(/\b\d{1,2}[\/.\-]\d{1,2}(?:[\/.\-]\d{2,4})?\b/g, "").match(/\d/));
  if (withAmt.length >= 2 && !QK_BANK.test(norm(raw))) return withAmt.map(x => { const o = quickOne(x.l, /(^|\s)\+\s?\d/.test(x.l) ? {...ctx, kind: "income"} : ctx); o.spans = o.spans.map(p => ({...p, s: p.s + x.off, e: p.e + x.off})); return o; });
  return [quickOne(raw.replace(/\n/g, " "), ctx)];
}
const draftTx = d => {
  const v = Math.abs(Number(d.amount) || 0), amt = d.tr || !d.income ? -v : v;
  return {account: d.account, date: d.date, name: d.name, amount: amt, pay: d.pay, ...(d.half ? {half: true} : {}), splits: d.tr && d.to ? [{to: d.to, amount: amt, ...(d.cat ? {cat: d.cat} : {})}] : [{cat: d.cat || null, amount: amt}]};
};
async function claudeParse(text, ctxAcc) {
  const sample = await getSample(); if (!sample) return null;
  const accs = accList(true).map(a => `${a.id} = ${a.name} (${TYPES[a.type]}${a.type === "carte" && a.linked ? ", débitée sur " + accName(a.linked) : ""})`).join("\n");
  const catList = cats().map(c => `${c.id} = ${c.parent ? catName(c.parent) + " > " : ""}${c.name}`).join("\n");
  const prompt = `Tu transformes une phrase en opérations bancaires pour une app de comptes personnelle française. Aujourd'hui : ${today()} (${QJOURS[P(today()).getDay()]}). Compte par défaut : ${ctxAcc || mainAcc()}.\nComptes (identifiant = nom) :\n${accs}\n\nCatégories (identifiant = nom) :\n${catList}\n\nPhrase : « ${text} »\n\nRéponds uniquement en JSON : {"items":[{"name":"libellé court","amount":nombre positif,"income":true|false,"date":"AAAA-MM-JJ","account":"id du compte débité ou crédité","to":"id du compte destinataire si virement entre deux comptes, sinon null","cat":"id de catégorie ou null","pay":"cb|virement|cheque|especes|prelevement|autre"}]}. Une entrée par opération. Si la carte est citée, account = l'id de la carte.`;
  try {
    const r = await sample.json(prompt, {modelTier: "quick"});
    const valid = new Set(accList(true).map(a => a.id)), vc = new Set(cats().map(c => c.id));
    return (r?.items || []).filter(x => valid.has(x.account) && Number(x.amount) > 0).map(x => ({name: String(x.name || "").slice(0, 80), amount: Number(x.amount), income: !!x.income && !x.to, date: /^\d{4}-\d{2}-\d{2}$/.test(x.date || "") ? x.date : today(), account: x.account, to: valid.has(x.to) && x.to !== x.account ? x.to : null, cat: vc.has(x.cat) ? x.cat : null, pay: PAY[x.pay] ? x.pay : "cb", tr: valid.has(x.to) && x.to !== x.account}));
  } catch { return null; }
}
function qFreq(text) {
  const r = " " + norm(text) + " ";
  let m;
  if ((m = r.match(/\btous les (\d+) mois\b/))) return {n: Number(m[1]), u: "m"};
  if (/\b(tous les mois|chaque mois|par mois|mensuel|mensuelle|mensuellement)\b/.test(r)) return {n: 1, u: "m"};
  if ((m = r.match(/\btoutes les (\d+) semaines\b/))) return {n: Number(m[1]), u: "w"};
  if (/\b(trimestre|trimestriel|trimestrielle)\b/.test(r)) return {n: 3, u: "m"};
  if (/\b(semestre|semestriel|semestrielle)\b/.test(r)) return {n: 6, u: "m"};
  if (/\b(tous les ans|chaque annee|par an|annuel|annuelle|annuellement)\b/.test(r)) return {n: 1, u: "y"};
  if (/\b(toutes les semaines|chaque semaine|par semaine|hebdo|hebdomadaire)\b/.test(r)) return {n: 1, u: "w"};
  if (/\b(tous les jours|chaque jour|quotidien)\b/.test(r)) return {n: 1, u: "d"};
  return {n: 1, u: "m"};
}
const stripFreq = t => String(t).replace(/\b(de |d')?(tous les|toutes les|chaque)\s+(\d+\s+)?(mois|ans?|années?|annees?|semaines?|jours?)\b/gi, " ").replace(/\b(par (mois|an|semaine|jour)|mensuel(le)?(ment)?|hebdo(madaire)?|annuel(le)?(ment)?|trimestriel(le)?|semestriel(le)?|quotidien(ne)?)\b/gi, " ").replace(/\s+/g, " ").trim();
const cleanFreqWords = n => n.replace(/\b(tous|toutes|les|chaque|mois|semaine|semaines|ans?|annee|an|par|mensuel(le)?|hebdo(madaire)?|annuel(le)?|trimestriel(le)?|semestriel(le)?|jours?|quotidien)\b/gi, "").replace(/\s+/g, " ").trim();
function openDraft(d, sch) {
  const mode = d.tr && d.to ? "transfer" : d.income ? "income" : "expense";
  if (!sch) return SHEET.open({type: "op", kind: "tx", acc: d.account, preset: {tx: draftTx(d), mode}});
  const freq = d.freq || {n: 1, u: "m"}; let next = d.date; while (next < today()) next = step(next, freq, Number(d.date.slice(8)));
  SHEET.open({type: "op", kind: "sch", acc: d.account, preset: {tx: {...draftTx(d), freq}, next, mode}});
}
const QE_PH = {tx: "« resto 23,50 hier avec la CB »", sch: "« Netflix 13,49 tous les mois »", bdg: "« budget resto 150 € par mois »", acc: "« livret A 1 500 € »", auto: "« courses 54 € ce matin »"};
const QE_LBL = {tx: "Saisir une opération en une phrase", sch: "Saisir une échéance en une phrase", bdg: "Saisir un budget en une phrase", acc: "Saisir un compte en une phrase", auto: "Saisir en une phrase"};
function manualFor(kind, acc) { if (kind === "bdg") return SHEET.open({type: "bdg"}); if (kind === "acc") return SHEET.open({type: "acc"}); SHEET.open({type: "op", kind: kind === "sch" ? "sch" : "tx", acc}); }
const QE_ADD = {tx: "Ajouter une opération", sch: "Nouvelle échéance", bdg: "Nouveau budget", acc: "Nouveau compte", auto: "Ajouter"};
/* Bouton d'ajout simple (la saisie écrite a été retirée) */
function QuickEntry({acc, sch, kind: kind0}) {
  const kind = kind0 || (sch ? "sch" : "tx");
  return html`<button class="btn" aria-label="Saisie manuelle" style="width:100%;min-height:44px;display:flex;align-items:center;justify-content:center;gap:8px" onClick=${() => manualFor(kind, acc)}><${Ic} n="plus" s=${17} />${QE_ADD[kind]}</button>`;
}
/* Saisie sur une seule page (v88, maquette A) : montant, chez qui, pour quoi, payé avec, quand, puis Enregistrer.
   v89 (à la demande de l'utilisateur) : le champ « Colle une notification ou écris… » revient en haut, avec Coller et Analyser.
   v90 (maquette B « une ligne par question ») : montant sur une ligne (.qk-amt), rubriques espacées (.qk-sec), pastilles sur une ligne qui défile (.qk-line).
   Tes libellés et catégories les plus utilisés viennent en premier, en pastilles ; les comptes suivent leur ordre (v92). */
const qkOk = id => { const a = A().acc[id]; return !!a && !a.hidden && a.type !== "pret"; };
const qkCats = inc => memo("qkc" + (inc ? 1 : 0), () => { const r = {}, y = {}, d0 = addDays(today(), -61), d1 = addDays(today(), -365), t0 = today();
  for (const t of Object.values(A().tx)) { if (t.kind || t.date < d1 || t.date > t0 || t.st === "annulee" || isTransfer(t) || (inc ? t.amount <= 0 : t.amount >= 0)) continue;
    for (const s of t.splits || []) { const c = s.cat && cat(s.cat); if (!c || s.hf) continue; const k = c.parent && budKids(c.parent).length ? c.parent : c.id;
      y[k] = (y[k] || 0) + 1; if (t.date >= d0) r[k] = (r[k] || 0) + 1; } }
  return Object.keys(y).sort((a, b) => (r[b] || 0) - (r[a] || 0) || y[b] - y[a]); });
const QK_INC = /salaire|pension|allocation|\bcaf\b|rembourse|prime|revenu|dividende|sasu/;
const QK_T = {expense: ["Dépense", "Nouvelle dépense", "peach"], income: ["Revenu", "Nouveau revenu", "mint"], transfer: ["Virement", "Nouveau virement", "sky"]};
/* v96 (maquette A « Écris, c'est tout ») : un grand champ où l'on écrit comme on parle ; les mots compris s'y colorent ;
   dessous, ce que Pécule a compris en pastilles de couleur, chacune se touche pour la changer ; Enregistrer ; « Plus d'options » et
   v137 (maquette « le type d'abord ») : à l'ouverture, le type (Dépense, Revenu, Virement, Échéance) ; « ‹ Type » y revient, le texte est gardé.
   Rien n'est enregistré sans le bouton. */
const QK_KC = {amt: "peach", name: "butter", cat: "mint", acc: "sky", date: "lilac", extra: "rose"};
const qkDateLbl = (d, t) => d === t ? "Aujourd'hui" : d === addDays(t, -1) ? "Hier, " + dayLabel(d) : d === addDays(t, 1) ? "Demain, " + dayLabel(d) : capF(dayLabel(d)) + (d.slice(0, 4) !== t.slice(0, 4) ? " " + d.slice(0, 4) : "");
const qkFreqLbl = f => !f ? "" : f.u === "m" ? (f.n === 1 ? "Chaque mois" : f.n === 3 ? "Chaque trimestre" : f.n === 6 ? "Chaque semestre" : `Tous les ${f.n} mois`) : f.u === "y" ? "Chaque année" : f.u === "w" ? (f.n === 1 ? "Chaque semaine" : `Toutes les ${f.n} semaines`) : "Chaque jour";
/* v137 : le type choisi à l'ouverture du + */
const QK_KINDS = [["expense", "Dépense", "Un achat, une facture", "up", "peach"], ["income", "Revenu", "Un salaire, un remboursement", "down", "mint"], ["transfer", "Virement", "Entre deux de tes comptes", "swap", "sky"], ["sch", "Échéance", "Ce qui revient : loyer, abonnement", "repeat", "lilac"]];
/* une catégorie facultative (virements) : en pointillés tant qu'elle n'est pas choisie */
function QkCat({id, v, set, label}) {
  const [open, setOpen] = useState(false);
  return html`<div class="qk-cw"><button type="button" id=${id} class=${"qk-cr p-mint" + (v ? "" : " miss")} aria-label=${label + " : " + (v ? catName(v) : "aucune")} aria-expanded=${open ? "true" : "false"} onClick=${() => setOpen(!open)}>
      <span class="qk-cl">${v ? "Catégorie" : "Catégorie ?"}</span><span class="qk-cv">${v ? html`<${CatGlyph} id=${v} box=${26} s=${14} />${catName(v)}` : "facultatif"}<${Ic} n="chev" s=${14} w=${2.4} /></span></button>
    ${open && html`<div class="fpgrid"><${CatGrid} v=${v} income=${false} onPick=${x => { set(x); setOpen(false); }} />${v && html`<button type="button" class="link" style="align-self:flex-start;margin-top:8px" onClick=${() => { set(null); setOpen(false); }}>Retirer la catégorie</button>`}</div>`}</div>`;
}
/* « Partage » (v137) : seulement si le compte joint ou une de ses cartes est concerné ; rien n'est coché d'avance */
const shOpts = (account, to, tr) => { const l = []; if (!tr && isJointAcc(account)) l.push(["half", "50/50"]); if (prSchOk(account, tr ? to : null)) l.push(["pr", "Au prorata"]); return l; };
function QkShare({account, to, tr, inc, v, set, date, hc, setHc, cat: c}) {
  const o = shOpts(account, to, tr); if (!o.length) return null;
  const cur = o.some(x => x[0] === v) ? v : "no", who = (PR()?.name || "").trim() || "l'autre personne";
  return html`<div class="qk-sec qk-share"><${WzSec} t="Partage"><${WzChips} fam="rose" label="Partage" v=${cur} set=${x => set(x === "no" ? null : x)} opts=${[["no", "Aucun"], ...o]} />
    ${cur === "half" && html`<p class="wz-help">${inc ? "Chaque moitié vient en moins dans le" : "Chaque moitié s'ajoute au"} 50/50 du ${dayShort1(halfDate(ym(date))).replace(/\.$/, "")}.</p><${HalfCatPick} inc=${inc} hc=${hc} set=${setHc} parts=${[{i: 0, cat: c || null}]} />`}
    ${cur === "pr" && html`<p class="wz-help">Compté une fois, partagé avec ${who} selon vos salaires.</p>`}</${WzSec}></div>`;
}
const shOf = (sh, d) => { const k = shOpts(d.account, d.to, d.tr).some(x => x[0] === sh) ? sh : null; return k === "half" ? {half: true} : k === "pr" ? {prorata: true} : {}; };
/* ouverture du + : le type d'abord */
function QkStart({pick, close}) {
  const to = p => () => { close(); setTimeout(() => SHEET.open(p), 40); };
  return html`<div class="wiz" role="dialog" aria-modal="true" aria-label="Nouvelle opération"><div class="wiz-in qk">
    <div class="qk-top"><button type="button" class="link" onClick=${close}>Annuler</button><h2 class="qk-t">Nouvelle opération</h2><span class="qk-sp"></span></div>
    <h3 class="wiz-q">Qu'est-ce que tu ajoutes ?</h3>
    <div class="qk-kinds" role="group" aria-label="Type d'opération">${QK_KINDS.map(([k, l, d, ic, fm]) => html`<button type="button" class=${"wz-wide p-" + fm} data-k=${k} onClick=${() => pick(k)}><span class="qk-hi"><${Ic} n=${ic} s=${22} /></span><span><b>${l}</b><span class="s">${d}</span></span></button>`)}</div>
    <button type="button" class="qk-cap" onClick=${to({type: "capture", text: ""})}><${Ic} n="import" s=${17} /><span><b>Rattraper plusieurs jours</b><span>avec une capture de ta banque</span></span><span class="qk-cap-c">›</span></button>
    <div class="qk-new"><button type="button" class="link" onClick=${to({type: "bdg"})}>Nouveau budget</button><button type="button" class="link" onClick=${to({type: "acc"})}>Nouveau compte</button></div>
  </div></div>`;
}
/* un virement : montant, depuis, vers, une catégorie facultative de chaque côté, quand */
function QkTransfer({acc, back, close}) {
  const t = today(), accs = accList().filter(a => qkOk(a.id) && a.type !== "carte"), dRef = useRef(null);
  const [f, setF] = useState(() => ({amt: "", from: accs.some(a => a.id === acc) ? acc : accs[0]?.id || "", to: "", cat: null, cat2: null, date: t, oth: false, sh: null}));
  const set = p => setF(x => ({...x, ...p})), n = calc(f.amt || "0"), ok = n > 0 && !isNaN(n) && f.from && f.to && f.to !== f.from;
  const chips = (label, v, s, ex) => html`<${WzChips} fam="sky" label=${label} v=${v} set=${s} opts=${accs.filter(a => a.id !== ex).map(a => [a.id, a.name, accGlyph(a)])} />`;
  const draft = () => { const date = (f.oth && dRef.current?.value) || f.date, v = n > 0 ? -r2(n) : 0;
    return {account: f.from, date, name: f.to ? "Virement vers " + accName(f.to) : "", amount: v, pay: "virement", splits: [{to: f.to, amount: v, ...(f.cat ? {cat: f.cat} : {}), ...(f.cat2 ? {cat2: f.cat2} : {})}], ...shOf(f.sh, {account: f.from, to: f.to, tr: true})}; };
  const more = () => { const tx = draft(); close(); setTimeout(() => SHEET.open({type: "op", kind: "tx", acc: f.from, preset: {mode: "transfer", tx}}), 40); };
  const save = () => { if (!ok) return; const d = draft(), [[, x]] = saveItem("tx", {account: d.account, date: d.date, name: d.name, amount: n, tr: true, to: f.to, pay: "virement"});
    Store.put({...x, splits: d.splits, ...(d.prorata ? {prorata: true} : {})}); close(); toast("Virement enregistré"); };
  return html`<div class="wiz" role="dialog" aria-modal="true" aria-label="Nouveau virement"><div class="wiz-in qk">
    <div class="qk-top"><button type="button" class="link" onClick=${back}>‹ Type</button><h2 class="qk-t">Nouveau virement</h2><span class="qk-sp"></span></div>
    <${WzAmt} id="qt-amt" fam="sky" label="Montant" sub=${/[+*/]|.-/.test(f.amt) && n > 0 ? "= " + fmt(n) : "un calcul marche : 40 + 2,10"} v=${f.amt} set=${x => set({amt: x})} />
    ${accs.length < 2 && html`<p class="wz-help">Il faut au moins deux comptes pour un virement.</p>`}
    <${WzSec} t="Depuis">${chips("Depuis", f.from, x => set({from: x, ...(x === f.to ? {to: ""} : {})}))}<${QkCat} id="qt-cat" label="Catégorie au départ" v=${f.cat} set=${x => set({cat: x})} /></${WzSec}>
    <${WzSec} t="Vers">${chips("Vers", f.to, x => set({to: x}), f.from)}<${QkCat} id="qt-cat2" label="Catégorie à l'arrivée" v=${f.cat2} set=${x => set({cat2: x})} /></${WzSec}>
    <${WzSec} t="Quand ?"><${WzChips} fam="lilac" label="Date" v=${f.oth ? "o" : f.date} set=${x => x === "o" ? set({oth: true}) : set({oth: false, date: x})} opts=${[[t, "Aujourd'hui"], [addDays(t, 1), "Demain"], ["o", "Autre date…"]]} />
      ${f.oth && html`<input type="date" ref=${dRef} class="qk-in" aria-label="Autre date" value=${f.date} onInput=${e => e.target.value && set({date: e.target.value})} onChange=${e => e.target.value && set({date: e.target.value})} />`}</${WzSec}>
    <${QkShare} account=${f.from} to=${f.to} tr=${true} v=${f.sh} set=${x => set({sh: x})} date=${f.date} />
    <button type="button" class="wgo" disabled=${!ok} onClick=${save}>Enregistrer${n > 0 ? html`<span class="wgo-s">${fmt(n)}</span>` : ""}</button>
    <div class="qk-foot"><button type="button" class="link" onClick=${more}>Plus d'options ›</button></div>
  </div></div>`;
}
/* le + : le type, puis sa saisie */
function QuickSheet({acc, close}) {
  const [kind, setKind] = useState(null), keep = useRef("");
  const pick = k => { if (k === "sch") { close(); setTimeout(() => SHEET.open({type: "op", kind: "sch", acc, quick: true}), 40); } else setKind(k); };
  const back = () => setKind(null);
  if (!kind) return html`<${QkStart} pick=${pick} close=${close} />`;
  return kind === "transfer" ? html`<${QkTransfer} acc=${acc} back=${back} close=${close} />` : html`<${QkText} key=${kind} kind=${kind} keep=${keep} acc=${acc} back=${back} close=${close} />`;
}
/* une dépense ou un revenu : le texte */
function QkText({kind, keep, acc, back, close}) {
  const t = today();
  const accOrd = accList().filter(x => qkOk(x.id)).map(x => x.id);
  const defAcc = () => accOrd[0] || mainAcc() || accList()[0]?.id;
  const [txt, setTxt] = useState(keep.current), [ov, setOv] = useState({}), [ed, setEd] = useState(null), [allC, setAllC] = useState(false), [oth, setOth] = useState(false), [pos, setPos] = useState(null);
  const taRef = useRef(null), dRef = useRef(null);
  const ctx = {acc: acc && qkOk(acc) ? acc : null, def: defAcc(), kind};
  const ops = quickParse(txt, ctx), multi = ops.length > 1, has = !!txt.trim();
  const b = ops[0] || {mode: kind, amount: 0, name: "", cat: null, account: ctx.acc || ctx.def, to: null, date: t, half: false, freq: null, spans: []};
  const w = {...b, ...ov}, mode = w.mode, inc = mode === "income", isTr = mode === "transfer";
  const n = ov.amt != null ? calc(ov.amt) : b.amount, ok = n > 0 && !isNaN(n);
  const to = isTr && w.to !== w.account ? w.to : null, sh = ov.sh !== undefined ? ov.sh : b.half ? "half" : null, halfOk = sh === "half" && !isTr && isJointAcc(w.account);
  const set = p => setOv(o => ({...o, ...p}));
  useEffect(() => { const el = taRef.current; if (el) { el.style.height = "auto"; el.style.height = Math.max(el.scrollHeight, 84) + "px"; } }, [txt]);
  /* v130 : une liste d'opérations copiée d'une capture (libellé, montant, jour sur sa ligne) ouvre la liste à vérifier */
  const capRef = useRef(false);
  const toCap = v => { if (capRef.current || typeof parseCapture !== "function" || !capReady(v)) return false;
    capRef.current = true; close(); setTimeout(() => SHEET.open({type: "capture", text: v}), 40); return true; };
  const onTxt = v => { setTxt(v); keep.current = v; if (v.length > txt.length + 20 && toCap(v)) return; if (!v.trim()) { setOv({}); setEd(null); setAllC(false); setOth(false); } };
  const caret = e => setPos(e.target.selectionStart);
  /* v97 : la barre de propositions ; un toucher écrit le mot dans le champ, le clavier reste ouvert */
  const sg = qkSuggest(txt, pos == null || pos > txt.length ? txt.length : pos, multi ? null : ops[0], has && !multi);
  const useSg = x => { const el = taRef.current;
    if (x.k === "other") { setEd("date"); setOth(true); return; }
    const rest = txt.slice(x.e).replace(/^\s+/, ""), v = txt.slice(0, x.s) + x.ins + " " + rest, np = x.s + x.ins.length + 1;
    setTxt(v); keep.current = v; setPos(np); if (el) { el.focus(); setTimeout(() => { try { el.setSelectionRange(np, np); } catch {} }, 0); } };
  const paste = async () => { try { const v = await navigator.clipboard.readText(); if (v) { onTxt(v); return; } } catch {} toast("Colle le texte avec un appui long dans le champ"); };
  /* texte coloré, derrière le champ : mêmes polices, mêmes retours à la ligne */
  const hl = (() => { const sp = ops.flatMap(o => o.spans), out = []; let i = 0;
    for (const p of sp) { if (p.s < i) continue; out.push(txt.slice(i, p.s)); out.push(html`<mark class=${"p-" + QK_KC[p.k]}>${txt.slice(p.s, p.e)}</mark>`); i = p.e; }
    out.push(txt.slice(i) + "​"); return out; })();
  const accIc = id => A().acc[id]?.type === "carte" ? "card" : "wallet";
  const autoName = () => isTr ? "Virement vers " + accName(to) : w.cat ? capF(catName(w.cat)) : QK_T[mode][0];
  const curDate = () => { const dv = oth && dRef.current?.value; return dv || w.date; };
  const dOf = o => ({account: o.account, name: (o.name || "").trim() || (o.mode === "transfer" ? "Virement vers " + accName(o.to) : o.cat ? capF(catName(o.cat)) : QK_T[o.mode][0]), amount: o.amount, income: o.mode === "income", tr: o.mode === "transfer", to: o.mode === "transfer" ? o.to : null,
    cat: o.mode === "transfer" ? null : o.cat, pay: o.mode !== "expense" ? "virement" : "cb", date: o.date, half: !!o.half});
  const cur = () => dOf({...w, amount: n, to, name: (w.name || "").trim() || autoName(), date: curDate()});
  const signed = r2(inc ? n : isTr ? -n : -n);
  const draft = d => ({account: d.account, date: d.date, name: d.name, amount: ok ? (d.income ? n : -n) : 0, splits: [d.tr ? {to: d.to, amount: ok ? -n : 0} : {cat: d.cat, amount: ok ? (d.income ? n : -n) : 0}], ...shOf(sh, d), ...(halfOk && ov.hc ? {halfCat: ov.hc} : {})});
  const more = () => { const d = cur(); close(); setTimeout(() => SHEET.open({type: "op", kind: "tx", acc: d.account, preset: {mode, tx: draft(d)}}), 40); };
  /* v99 : la nouvelle échéance pas à pas s'ouvre avec ce qui est écrit (rien d'écrit : à l'étape 1) ; « le 12 » déjà passé ce mois-ci → le 12 du mois suivant */
  const ech = () => { const d = cur(), fq = w.freq || {n: 1, u: "m"}; let next = d.date; if (next < t) { const an = Number(next.slice(8)); let g = 0; while (next < t && g++ < 400) next = step(next, fq, an); }
    const has0 = !!txt.trim(); close(); setTimeout(() => SHEET.open({type: "op", kind: "sch", acc: d.account, preset: has0 ? {mode, next, tx: {...draft(d), name: (w.name || "").trim(), freq: fq}} : null}), 40); };
  const saveOne = d => { let [[, tx]] = saveItem("tx", d); if (!d.tr && !d.cat) tx = applyRules(tx, {isNew: true});
    if (d.income && d.cat && tx.splits?.length === 1 && !tx.splits[0].to) { const m = lastMode(tx.name, d.cat); if (m) tx = {...tx, splits: [{...tx.splits[0], [m]: true}]}; } return tx; };
  const save = () => {
    if (multi) { const l = ops.filter(o => o.amount > 0 && (o.mode !== "transfer" || (o.to && o.to !== o.account))); if (!l.length) return;
      Store.bulk(l.map(o => ["put", saveOne(dOf(o))])); close(); toast(nWord(l.length, "opération") + " enregistrée" + (l.length > 1 ? "s" : "")); return; }
    if (!ok) return; if (isTr && !to) return toast("Choisis le compte qui reçoit le virement");
    if (w.freq) return ech();
    const d = cur(), k = shOf(sh, d); Store.put({...saveOne({...d, half: !!k.half}), ...(k.prorata ? {prorata: true} : {}), ...(k.half && ov.hc && Object.values(ov.hc).some(x => Object.keys(x || {}).length) ? {halfCat: ov.hc} : {})}); close(); toast(QK_T[mode][0] + (mode === "expense" ? " enregistrée" : " enregistré"));
  };
  /* pastilles : ce que Pécule a compris ; une pastille en pointillés = à choisir */
  const tok = (k, fam, label, icon, miss, onClick) => html`<button type="button" class=${"qk-tok p-" + fam + (miss ? " miss" : "") + (ed === k ? " on" : "")} data-k=${k} aria-expanded=${onClick ? null : ed === k ? "true" : "false"}
    onClick=${onClick || (() => { setEd(ed === k ? null : k); setAllC(false); })}>${icon}<span>${label}</span>${!onClick && html`<span class="qk-chv" aria-hidden="true"><${Ic} n="chev" s=${14} w=${2.4} /></span>`}</button>`;
  const toks = has && !multi ? [
    tok("amt", ok ? QK_T[mode][2] === "sky" ? "sky" : QK_T[mode][2] : "peach", ok ? (isTr ? "Virement " : inc ? "+" : "−") + fmt(n) : "Montant ?", html`<${Ic} n=${isTr ? "swap" : inc ? "down" : "up"} s=${15} />`, !ok),
    !isTr && (w.name || !w.cat) && tok("name", "butter", w.name || (inc ? "De qui ?" : "Chez qui ?"), html`<${Ic} n="tag" s=${15} />`, !w.name),
    !isTr && tok("cat", "mint", w.cat ? catName(w.cat) : "Catégorie ?", w.cat ? html`<${CatGlyph} id=${w.cat} box=${22} s=${13} />` : html`<${Ic} n="tag" s=${15} />`, !w.cat),
    tok("acc", "sky", accName(w.account), html`<${Ic} n=${accIc(w.account)} s=${15} />`, false),
    isTr && tok("to", "sky", to ? "vers " + accName(to) : "Vers quel compte ?", html`<${Ic} n="swap" s=${15} />`, !to),
    tok("date", "lilac", (w.freq ? "" : "") + qkDateLbl(w.date, t), html`<${Ic} n="cal" s=${15} />`, false),
    sh === "half" && !halfOk && !isTr && tok("half", "rose", "50/50 : seulement sur le compte joint", html`<${Ic} n="users" s=${15} />`, true, () => set({sh: null})),
    w.freq && tok("freq", "lilac", qkFreqLbl(w.freq) + " · échéance", html`<${Ic} n="repeat" s=${15} />`, false, () => set({freq: null}))] : [];
  /* la pastille ouverte : de quoi la changer */
  const catChips = (() => { let l = qkCats(inc).filter(id => cat(id)); if (l.length < 5) l = [...l, ...cats().filter(c => !c.parent && !l.includes(c.id)).map(c => c.id)]; l = l.slice(0, 5);
    const s0 = w.cat && (cat(w.cat)?.parent && budKids(cat(w.cat).parent).length ? cat(w.cat).parent : w.cat); return s0 && !l.includes(s0) ? [s0, ...l.slice(0, 4)] : l; })();
  const chip = (on, label, onClick, icon) => html`<button type="button" class=${"chip" + (on ? " on" : "")} aria-pressed=${on ? "true" : "false"} onClick=${onClick}>${icon || ""}${label}</button>`;
  const done = p => { set(p); setEd(null); setAllC(false); };
  const kidsOf = !isTr && w.cat ? cat(w.cat)?.parent || w.cat : null, ks = kidsOf ? budKids(kidsOf) : [];
  const edPanel = ed && has && !multi && html`<div class="qk-ed">
    ${ed === "amt" && html`<div class=${"qk-amt p-" + QK_T[mode][2]}><span class="qk-al"><label for="qk-amt">Montant</label><span>${ov.amt != null && /[+*/]|.-/.test(ov.amt) && ok ? "= " + fmt(n) : "un calcul marche : 40 + 2,10"}</span></span>
        <input id="qk-amt" inputmode="decimal" placeholder="0,00" value=${ov.amt ?? (b.amount ? amtStr(b.amount) : "")} onInput=${e => set({amt: e.target.value})} aria-label="Montant en euros" autocomplete="off" /><span class="qk-eur" aria-hidden="true">€</span></div>`}
    ${ed === "name" && html`<input id="qk-name" class="qk-in" aria-label=${inc ? "De qui" : "Chez qui"} value=${w.name || ""} onInput=${e => set({name: e.target.value})} placeholder=${inc ? "Salaire, remboursement…" : "Monoprix, boulangerie…"} autocomplete="off" />`}
    ${ed === "cat" && html`<div class="qk-h"><span>${inc ? "D'où vient cet argent ?" : "Pour quoi ?"}</span><button type="button" class="link" aria-expanded=${allC ? "true" : "false"} onClick=${() => setAllC(!allC)}>${allC ? "Fermer" : "Toutes ›"}</button></div>
      <div class="qk-row" aria-label="Catégories">${catChips.map(id => chip(!!w.cat && (w.cat === id || cat(w.cat)?.parent === id), catName(id), () => budKids(id).length ? set({cat: id}) : done({cat: id}), html`<${CatGlyph} id=${id} box=${24} s=${14} />`))}</div>
      ${ks.length > 0 && html`<div class="fkids p-sky" role="group" aria-label=${kidQ(kidsOf)}><span class="fkq">${kidQ(kidsOf)}</span>
        <span class="fkch">${ks.map(k => html`<button type="button" class=${"chip-k" + (w.cat === k.id ? " on" : "")} aria-pressed=${w.cat === k.id ? "true" : "false"} onClick=${() => set({cat: w.cat === k.id ? kidsOf : k.id})}><${CatGlyph} id=${k.id} box=${28} s=${15} />${k.name}</button>`)}</span>
        <span class="fkh">${w.cat === kidsOf ? "Sans choix, elle ne compte dans aucune de ces enveloppes." : "Elle ne comptera que dans " + catName(kidsOf) + " › " + catName(w.cat) + "."}</span></div>`}
      ${allC && html`<div class="fpgrid"><${CatGrid} v=${w.cat} income=${inc} onPick=${x => budKids(cat(x)?.parent || x).length ? (set({cat: x}), setAllC(false)) : done({cat: x})} /></div>`}`}
    ${ed === "acc" && html`<div class="qk-h"><span>${isTr ? "Depuis" : inc ? "Reçu sur" : "Payé avec"}</span></div>
      <div class="qk-row" aria-label="Compte">${accOrd.map(id => chip(w.account === id, accName(id), () => done({account: id, ...(w.to === id ? {to: null} : {})}), html`<${Ic} n=${accIc(id)} s=${16} />`))}</div>`}
    ${ed === "to" && html`<div class="qk-h"><span>Vers quel compte ?</span></div>
      <div class="qk-row" aria-label="Compte qui reçoit">${accList().filter(x => x.id !== w.account && x.type !== "pret").map(x => chip(to === x.id, x.name, () => done({to: x.id}), html`<${Ic} n=${accIc(x.id)} s=${16} />`))}</div>`}
    ${ed === "date" && html`<div class="qk-row" aria-label="Date">${chip(!oth && w.date === t, "Aujourd'hui", () => { setOth(false); done({date: t}); })}${chip(!oth && w.date === addDays(t, -1), "Hier", () => { setOth(false); done({date: addDays(t, -1)}); })}${chip(oth, "Autre date…", () => setOth(true))}</div>
      ${oth && html`<input type="date" ref=${dRef} class="qk-in" aria-label="Autre date" value=${w.date} onInput=${e => e.target.value && set({date: e.target.value})} onChange=${e => e.target.value && set({date: e.target.value})} onBlur=${e => e.target.value && e.target.value !== w.date && set({date: e.target.value})} />`}`}
  </div>`;
  const nOk = multi ? ops.filter(o => o.amount > 0).length : 0;
  const goOff = multi ? !nOk : !ok || (isTr && !to);
  const title = multi ? nWord(ops.length, "opération") : QK_T[mode][1];
  return html`<div class="wiz" role="dialog" aria-modal="true" aria-label=${title}><div class="wiz-in qk">
    <div class="qk-top"><button type="button" class="link" onClick=${back}>‹ Type</button><h2 class="qk-t">${title}</h2><span class="qk-sp"></span></div>
    <div class="qk-txt">
      <div class="qk-tw"><div class="qk-hl" aria-hidden="true">${hl}</div>
        <textarea ref=${taRef} rows="2" class="big-in" aria-label="Écris ou colle une opération" value=${txt} onInput=${e => { onTxt(e.target.value); caret(e); }} onKeyUp=${caret} onClick=${caret} onSelect=${caret} placeholder=${kind === "income" ? "Remboursement 25 hier" : "Intermarché 13,60 hier"} autocomplete="off" autocapitalize="sentences"></textarea></div>
      ${sg ? html`<div class="qk-sgb"><span class="qk-sgl">${sg.l}</span><div class="qk-line" key=${sg.l} aria-label="Propositions">${sg.items.map(x => html`<button type="button" class=${"qk-sg" + (x.k === "other" ? "" : " p-" + QK_KC[x.k])} onMouseDown=${e => e.preventDefault()} onClick=${() => useSg(x)}>
          ${x.k === "name" || x.k === "cat" ? (x.cat ? html`<${CatGlyph} id=${x.cat} box=${22} s=${13} />` : html`<${Ic} n="tag" s=${15} />`) : html`<${Ic} n=${x.ic || "tag"} s=${15} />`}<span>${x.t}</span>${x.sub && html`<span class="qk-sgs">${x.sub}</span>`}</button>`)}</div></div>`
      : html`<div class="qk-tf"><span>${!has ? "Écris comme tu parles, ou colle une notification de ta banque" : !multi && !ok ? "Tape le montant, par exemple 12,50" : "Écris comme tu parles : où, combien, quand, avec quelle carte"}</span>
        <button type="button" class="qk-pst" onClick=${paste}><${Ic} n="copy" s=${15} />Coller</button></div>`}</div>
    ${has && !multi && (ok || ov.amt != null || ed) && html`<div class="qk-sec"><div class="qk-h"><span>Pécule a compris</span><span>touche pour changer</span></div>
      <div class="qk-toks" aria-label="Pécule a compris">${toks.filter(Boolean)}</div>${edPanel}
      ${!w.freq && html`<${QkShare} account=${w.account} to=${to} tr=${isTr} inc=${inc} v=${sh} set=${x => set({sh: x})} date=${w.date} hc=${ov.hc || {}} setHc=${x => set({hc: x})} cat=${w.cat} />`}
      <div class="qk-note">Rien n'est enregistré tant que tu n'as pas touché ${w.freq ? "« Préparer l'échéance »" : "Enregistrer"}.</div></div>`}
    ${multi && html`<div class="qk-sec"><div class="qk-h"><span>Une ligne = une opération</span><button type="button" class="link" onClick=${() => { const ds = ops.map(o => ({...dOf(o), accX: true})); close(); setTimeout(() => SHEET.open({type: "drafts", drafts: ds}), 40); }}>Vérifier ›</button></div>
      <div class="qk-multi">${ops.map(o => html`<div class="qk-mr"><span class="qk-toks sm">
        <span class=${"qk-tok p-" + (o.amount ? QK_T[o.mode][2] : "peach") + (o.amount ? "" : " miss")}>${o.amount ? (o.mode === "transfer" ? "" : o.mode === "income" ? "+" : "−") + fmt(o.amount) : "Montant ?"}</span>
        <span class="qk-tok p-butter">${o.name || (o.mode === "transfer" ? "Virement vers " + accName(o.to) : o.cat ? capF(catName(o.cat)) : QK_T[o.mode][0])}</span>
        ${o.cat && o.mode !== "transfer" && html`<span class="qk-tok p-mint">${catName(o.cat)}</span>`}
        <span class="qk-tok p-sky">${accName(o.account)}${o.mode === "transfer" && o.to ? " → " + accName(o.to) : ""}</span>
        <span class="qk-tok p-lilac">${qkDateLbl(o.date, t)}</span></span></div>`)}</div></div>`}
    <button type="button" class="wgo" disabled=${goOff} onClick=${save}>${multi ? (nOk > 1 ? "Enregistrer les " + nOk : "Enregistrer") : w.freq && ok ? "Préparer l'échéance" : "Enregistrer"}${!multi && ok && !w.freq ? html`<span class="wgo-s">${isTr ? "" : inc ? "+" : "−"}${fmt(n)}</span>` : ""}</button>
    <div class="qk-foot"><button type="button" class="link" onClick=${more}>Plus d'options ›</button></div>
  </div></div>`;
}
function DraftsSheet({drafts, close}) {
  const [ds, setDs] = useState(drafts);
  const add = async () => {
    const ops = ds.filter(d => d.amount).map(d => { const x = draftTx(d); return ["put", {k: "tx", id: uid("tx"), ...x, st: "saisie", st2: "saisie", vdate: null, comment: null, payee: null, project: null}]; });
    await Store.bulk(ops); close(); toast(ops.length + " opérations ajoutées");
  };
  const edit = i => { const d = ds[i]; setDs(ds.filter((_, j) => j !== i)); SHEET.open({type: "op", kind: "tx", acc: d.account, preset: {tx: draftTx(d), mode: d.tr && d.to ? "transfer" : d.income ? "income" : "expense"}}); };
  return html`<${Sheet} title="Vérifier" close=${close}>
    <div class="help">Touche une ligne pour la modifier. Rien n'est enregistré avant « Ajouter ».</div>
    <div class="card">${ds.map((d, i) => html`<div class="row" style="gap:8px">
      <button class="grow" style="border:0;background:none;padding:0;text-align:left;min-width:0;color:inherit" onClick=${() => edit(i)}>
        <div class="t1">${d.name || "(sans libellé)"}</div>
        <div class="t2">${dayShort(d.date)} · ${accName(d.account)}${d.tr && d.to ? " → " + accName(d.to) : d.cat ? " · " + catName(d.cat) : " · sans catégorie"}</div></button>
      <span class=${"amt" + (d.income ? " pos" : "")}>${d.amount ? fmt(d.income ? d.amount : -d.amount, true) : "?"}</span>
      <button class="ibtn plain" aria-label="Retirer" onClick=${() => setDs(ds.filter((_, j) => j !== i))}><${Ic} n="x" s=${16} /></button></div>`)}</div>
    ${ds.length > 0 && html`<button class="btn pri" onClick=${add}>Ajouter ${ds.length} opération${ds.length > 1 ? "s" : ""}</button>`}
  </${Sheet}>`;
}

/* ============ Saisie : interpréter → confirmer → valider ============ */
const QCOLORS = [[/\bbleu(e)?\b/, "#2F6FED"], [/\borange\b/, "#F0A52E"], [/\bvert(e)?\b/, "#13A38A"], [/\brose\b/, "#E3579A"], [/\bviolet(te)?\b/, "#7B61FF"], [/\brouge\b/, "#F2643D"], [/\bcyan|turquoise\b/, "#0EA5C6"], [/\bvert clair\b/, "#3BA55C"], [/\bbordeaux|framboise\b/, "#D2486E"], [/\bjaune|ocre|moutarde\b/, "#B7791F"]];
function qMonthStart(raw, def) {
  const r = " " + norm(raw) + " "; const t = today();
  let m = r.match(new RegExp(`\\b(?:a partir d[eu]|des|dès|en|debut|début|depuis|commence(?:r)?(?: en| le)?)\\s+(?:le\\s+)?(?:(\\d{1,2}|1er)\\s+)?(${QMOIS.join("|")})(?:\\s+(\\d{4}))?`));
  if (!m) m = r.match(new RegExp(`\\b(?:(\\d{1,2}|1er)\\s+)?(${QMOIS.join("|")})(?:\\s+(\\d{4}))?`));
  if (!m) { if (/\b(mois prochain)\b/.test(r)) return ymAdd(ym(t), 1) + "-01"; if (/\b(ce mois|maintenant|aujourd)\b/.test(r)) return ym(t) + "-01"; return def; }
  const mi = QMOIS.indexOf(m[2]); let y = m[3] ? Number(m[3]) : Number(t.slice(0, 4)); if (!m[3] && mi + 1 < Number(t.slice(5, 7))) y++;
  return `${y}-${pad(mi + 1)}-${pad(m[1] ? (m[1] === "1er" ? 1 : Math.min(Number(m[1]), dim(y, mi + 1))) : 1)}`;
}
function qEnd(raw) {
  const r = " " + norm(raw) + " ";
  const m = r.match(new RegExp(`\\b(?:jusqu a|jusqu au|jusqu en|fin)\\s+(?:le\\s+)?(?:(\\d{1,2})\\s+)?(${QMOIS.join("|")})(?:\\s+(\\d{4}))?`));
  if (!m) return null;
  const mi = QMOIS.indexOf(m[2]); const t = today(); let y = m[3] ? Number(m[3]) : Number(t.slice(0, 4)); if (!m[3] && mi + 1 < Number(t.slice(5, 7))) y++;
  return `${y}-${pad(mi + 1)}-${pad(m[1] ? Math.min(Number(m[1]), dim(y, mi + 1)) : dim(y, mi + 1))}`;
}
function qCatsIn(raw) {
  const out = []; const r = " " + norm(raw) + " ";
  for (const c of cats()) { const cn = norm(c.name); if (cn.length >= 4 && new RegExp(`\\b${cn.replace(/[.*+?^${}()|[\]\\&]/g, "\\$&")}s?\\b`).test(r)) out.push(c.id); }
  for (const [re, cn] of QSYN) if (re.test(r)) { const id = findCat(cn); if (id && !out.includes(id)) out.push(id); }
  return out.filter((id, i) => !out.some((o, j) => j !== i && cat(o)?.parent === id && false));
}
function parseBudget(text, ctxAcc) {
  const raw = String(text || ""), r = " " + norm(raw) + " ";
  const dur = /\b(par semaine|hebdo|chaque semaine)\b/.test(r) ? "w" : /\b(par an|annuel|chaque annee|tous les ans)\b/.test(r) ? "y" : "m";
  const start = qMonthStart(raw, ym(today()) + "-01"), end = qEnd(raw);
  let color = null; for (const [re, c] of QCOLORS) if (re.test(r)) { color = c; break; }
  const carry = /\b(report|reporter|reporte|cumul)\b/.test(r);
  const accs = []; for (const [al, a] of qAccAliases()) if (new RegExp(`\\b${al.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).test(r) && !accs.includes(a.id) && a.type !== "pret") accs.push(a.id);
  // lignes : « resto 150 et ciné 50 » ou « 150 € pour les restos »
  const pre = raw.match(/^\s*(?:nouveau\s+|cr[ée]e?r?\s+(?:un\s+)?)?budget\s+([^:]{1,40}):/i);
  const clean = (pre ? raw.slice(pre[0].length) : raw).replace(new RegExp(`\\b(a partir d[eu]|à partir d[eu]|dès|des|depuis|en|jusqu'?(?:à|au|en))\\s+(le\\s+)?(\\d{1,2}\\s+|1er\\s+)?(${QMOIS.join("|")}|janvier|février|août|décembre)(\\s+\\d{4})?`, "gi"), " ");
  const parts = clean.split(/,|;|\s+et\s+|\s+\+\s+/i).map(x => x.trim()).filter(Boolean);
  let lines = [];
  for (const p of parts) {
    const mm = [...p.matchAll(/(\d{1,3}(?:[   ]\d{3})+|\d+)(?:[.,](\d{1,2}))?\s*(?:€|eur|euros?)?/gi)].filter(x => !/^\d{4}$/.test(x[1]));
    let cs = qCatsIn(p);
    if (cs.length > 1) { const np = norm(p); const pos = c => { const cn = norm(catName(c)); let i = np.indexOf(cn.slice(0, Math.max(4, cn.length - 1))); if (i < 0) for (const [re, n2] of QSYN) if (findCat(n2) === c) { const mt = np.match(re); if (mt) { i = mt.index; break; } } return i < 0 ? 1e9 : i; }; cs = [cs.slice().sort((x, y) => pos(x) - pos(y))[0]]; }
    if (mm.length) { const v = Number(mm[mm.length - 1][1].replace(/[   ]/g, "") + (mm[mm.length - 1][2] ? "." + mm[mm.length - 1][2] : "")); if (cs.length) cs.forEach(c => lines.push({cat: c, amount: v})); else lines.push({cat: null, amount: v}); }
    else if (cs.length && lines.length && !lines[lines.length - 1].cat) lines[lines.length - 1].cat = cs[0];
    else if (cs.length) cs.forEach(c => lines.push({cat: c, amount: null}));
  }
  const allCats = qCatsIn(raw);
  lines = lines.filter(l => l.amount || l.cat);
  for (const l of lines) if (!l.cat && allCats.length) l.cat = allCats.find(c => !lines.some(x => x.cat === c)) || null;
  const withAmt = lines.filter(l => l.amount); for (const l of lines) if (!l.amount && withAmt.length === 1) l.amount = withAmt[0].amount;
  lines = lines.filter((l, i) => l.cat && !lines.slice(0, i).some(x => x.cat === l.cat));
  let name = "";
  const nm = pre ? [null, pre[1]] : raw.match(/budget\s+(?:«\s*)?([^\d,;:«»"]+?)(?:\s*»)?(?=\s+(?:de|d'|à|a|pour|avec|sur|par|dès|des|à partir|en|\d)|[,;]|$)/i);
  if (nm) name = nm[1].trim().replace(/\s+(de|du|des|pour)$/i, "");
  if (!name && lines.length) name = catName(lines[0].cat);
  name = name ? name.charAt(0).toUpperCase() + name.slice(1) : "Budget";
  return {kind: "bdg", name, lines, dur, start, end, color: color || BUD_COLORS[budgets(true).length % BUD_COLORS.length], carry, accounts: accs.length ? accs : [ctxAcc || mainAcc()].filter(Boolean)};
}
function parseAccount(text) {
  const raw = String(text || ""), r = " " + norm(raw) + " ";
  const type = /\b(carte|cb|visa|mastercard|amex|debit differe)\b/.test(r) ? "carte" : /\b(livret|ldds|lep|pel|cel|epargne|assurance vie|pea)\b/.test(r) ? "epargne" : /\b(especes|liquide|porte monnaie|tirelire)\b/.test(r) ? "especes" : "courant";
  let debitDay = 4, m;
  if ((m = r.match(/\b(?:debit(?:ee|e)?|preleve(?:e)?)\s+le\s+(\d{1,2})\b/))) debitDay = Number(m[1]);
  let linked = null; for (const [al, a] of qAccAliases()) if (a.type !== "carte" && a.type !== "pret" && new RegExp(`\\b(sur|du|de)\\s+(le\\s+|la\\s+)?${al.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).test(r)) { linked = a.id; break; }
  if (type === "carte" && !linked) linked = accList().find(inCash)?.id || null;
  let s = raw.replace(/\b(débit(é|ée)?|debit(e|ee)?|prélev(é|ée)e?)\s+le\s+\d{1,2}\b/gi, " ");
  const mm = [...s.matchAll(/(-?\d{1,3}(?:[   ]\d{3})+|-?\d+)(?:[.,](\d{1,2}))?\s*(€|eur|euros?)?/gi)].filter(x => x[3] || !/^\d{4}$/.test(x[1].replace("-", "")));
  let initial = 0; const pick = mm.find(x => x[3]) || (type !== "carte" ? null : null) || mm.find(x => x[1].replace(/\D/g, "").length !== 4);
  if (pick) initial = Number(pick[1].replace(/[   ]/g, "") + (pick[2] ? "." + pick[2] : ""));
  if (/\b(decouvert|negatif|moins)\b/.test(r) || /-\s*\d/.test(s)) initial = -Math.abs(initial);
  if (type === "carte") initial = -Math.abs(initial);
  let name = raw.replace(/\b(débit(é|ée)?|debit(e|ee)?|prélev(é|ée)e?)\s+le\s+\d{1,2}\b/gi, " ");
  if (linked) { const ln = accName(linked).split(/\s+/).map(w => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("\\s+"); name = name.replace(new RegExp(`(sur|du|de)?\\s*(le|la|l')?\\s*${ln}`, "gi"), " "); for (const [al, ac] of qAccAliases()) if (ac.id === linked) name = name.replace(new RegExp(`\\b(sur|du|de)\\s+(le\\s+|la\\s+)?${al}\\b`, "gi"), " "); }
  name = name.replace(/(-?\d{1,3}(?:[   ]\d{3})+|-?\d+)(?:[.,]\d{1,2})?(?!\d)/g, m0 => m0.replace(/\D/g, "").length === 4 && type === "carte" ? m0 : " ");
  name = name.replace(/(à|a) débiter|en ?cours|de solde|solde|€|euros?\b/gi, " ").replace(/[,;:()]/g, " ");
  name = name.replace(/(^|\s)(nouveau|nouvelle|nouvel|créer|crée|creer|ouvrir|ouvre|ajouter|ajoute|un|une|mon|ma|avec|sur|le|la|du|de|à)(?=\s|$)/gi, " ").replace(/(^|\s)compte(?=\s+\S)/i, " ");
  name = name.replace(/\s+/g, " ").trim(); if (!name) name = TYPES[type];
  name = name.charAt(0).toUpperCase() + name.slice(1);
  const emoji = type === "carte" ? "💳" : type === "epargne" ? "🌱" : type === "especes" ? "💶" : "🏦";
  return {kind: "acc", name, type, initial: r2(initial), debitDay, linked: type === "carte" ? linked : null, emoji};
}
function detectKind(text, hint) {
  if (hint && hint !== "auto") return hint;
  const r = " " + norm(text) + " ";
  if (/\bbudget\b/.test(r)) return "bdg";
  if (/\b(nouveau|nouvelle|cree|creer|ouvre|ouvrir|ajoute)\b.{0,20}\b(compte|livret|carte|ldds|cb)\b/.test(r)) return "acc";
  if (/\b(tous les|toutes les|chaque mois|chaque semaine|chaque annee|par mois|mensuel|hebdo|annuel|trimestriel|abonnement)\b/.test(r)) return "sch";
  return "tx";
}
async function interpret(text, kind, acc) {
  const k = detectKind(text, kind);
  if (k === "bdg") return {kind: "bdg", items: [parseBudget(text, acc)]};
  if (k === "acc") return {kind: "acc", items: [parseAccount(text)]};
  if (k === "tx" && text.split(/\n/).filter(l => l.trim()).length >= 2) { const bk = parseBankText(text); if (bk.length >= 2 && bk.every(x => x.date)) return {kind: "bank"}; }
  let ds = parseOps(k === "sch" ? stripFreq(text) : text, acc);
  if (!ds.length || ds.some(d => !d.amount)) { const c = await claudeParse(text, acc); if (c && c.length) ds = c; }
  ds = ds.filter(d => d.amount);
  if (k === "sch") ds = ds.map(d => { const freq = qFreq(text); let next = d.date; while (next < today()) next = step(next, freq, Number(d.date.slice(8))); return {...d, freq, next}; });
  return {kind: k, items: ds};
}
// enregistrement direct
const FREQ_TXT = f => f.u === "m" ? (f.n === 1 ? "chaque mois" : `tous les ${f.n} mois`) : f.u === "y" ? "chaque année" : f.u === "w" ? (f.n === 1 ? "chaque semaine" : `toutes les ${f.n} semaines`) : "chaque jour";
function saveItem(kind, d) {
  if (kind === "tx") { const x = draftTx(d); return [["put", {k: "tx", id: uid("tx"), ...x, ...(d.half && isJointAcc(x.account) && x.amount !== 0 && !d.tr ? {half: true} : {}), st: "saisie", st2: "saisie", vdate: null, comment: null, payee: null, project: null}]]; }
  if (kind === "sch") { const x = draftTx(d); return [["put", {k: "sch", id: uid("sch"), ...x, freq: d.freq, next: d.next, anchor: Number(d.next.slice(8)), end: null, left: null, auto: false, paused: false, skips: [], comment: null, payee: null, project: null}]]; }
  if (kind === "bdg") { const id = uid("bdg"); const ops = [["put", {k: "bdg", id, name: d.name, emoji: "🎯", color: d.color, accounts: d.accounts, noCards: false, hidden: false, remaining: true, remAcc: null, order: Object.keys(A().bdg).length, start: d.start, end: d.end || null}]];
    for (const l of d.lines) ops.push(["put", {k: "bud", id: uid("bud"), budget: id, cat: l.cat, amount: Math.abs(l.amount || 0), income: (cat(l.cat)?.type || cat(cat(l.cat)?.parent)?.type) === "rev", carry: !!d.carry, start: d.start, end: d.end || null, dur: {n: 1, u: d.dur}, hist: []}]);
    return ops; }
  if (kind === "acc") { const a = {k: "acc", id: uid("acc"), name: d.name, type: d.type, emoji: d.emoji, color: COLORS[Object.keys(A().acc).length % COLORS.length], initial: d.initial, balDate: today(), warn: null, inTotal: true, inCash: null, hidden: false, order: Object.keys(A().acc).length, number: null, group: null, owner: null, resetDay: 1, comment: null, website: null};
    if (d.type === "carte") Object.assign(a, {debitDay: d.debitDay, closeDay: 0, linked: d.linked, initDebit: Math.abs(d.initial) > 0.004 ? debitDates(d.debitDay)[0] : null});
    return [["put", a]]; }
  return [];
}
function editItem(kind, d) {
  if (kind === "tx" || kind === "sch") return openDraft(d, kind === "sch");
  if (kind === "bdg") return SHEET.open({type: "bdg", pre: d});
  if (kind === "acc") return SHEET.open({type: "acc", pre: d});
}
function ItemSummary({kind, d}) {
  const chip = (l, v, st) => html`<span style=${"display:inline-flex;gap:4px;align-items:baseline;padding:3px 9px;border-radius:9px;background:var(--surface2);font-size:13px;" + (st || "")}><span class="muted" style="font-size:11.5px">${l}</span><b style="font-weight:700">${v}</b></span>`;
  if (kind === "tx" || kind === "sch") {
    const v = Math.abs(d.amount), tr = d.tr && d.to;
    return html`<div style="display:flex;flex-direction:column;gap:8px">
      <div style="display:flex;justify-content:space-between;gap:10px;align-items:baseline"><b style="font-size:17px">${d.name || "(sans libellé)"}</b><b style=${"font-size:19px;" + (d.income ? "color:var(--pos)" : "")}>${tr ? "" : d.income ? "+" : "−"}${fmt(v)}</b></div>
      <div style="display:flex;flex-wrap:wrap;gap:6px">
        ${chip(tr ? "Virement" : d.income ? "Revenu" : "Dépense", "")}
        ${kind === "sch" ? chip("Fréquence", FREQ_TXT(d.freq)) : null}
        ${chip(kind === "sch" ? "1re fois" : "Date", dayShort(kind === "sch" ? d.next : d.date) + " " + (kind === "sch" ? d.next : d.date).slice(0, 4))}
        ${chip(tr ? "De" : "Compte", accName(d.account))}
        ${tr ? chip("Vers", accName(d.to)) : null}
        ${tr ? (d.cat ? chip("Budget", catName(d.cat)) : null) : chip("Catégorie", d.cat ? catName(d.cat) : "à choisir", d.cat ? "" : "color:var(--warn)")}
        ${!tr && d.pay ? chip("Moyen", PAY[d.pay] || d.pay) : null}
      </div></div>`;
  }
  if (kind === "bdg") return html`<div style="display:flex;flex-direction:column;gap:8px">
    <div style="display:flex;align-items:center;gap:8px"><i style=${`width:12px;height:12px;border-radius:50%;background:${d.color}`}></i><b style="font-size:17px">Budget « ${d.name} »</b></div>
    ${d.lines.length ? d.lines.map(l => html`<div style="display:flex;justify-content:space-between"><span>${catName(l.cat)}</span><b>${l.amount ? fmt0(l.amount) : "montant ?"} / ${d.dur === "m" ? "mois" : d.dur === "w" ? "semaine" : "an"}</b></div>`) : html`<div class="t2" style="color:var(--warn)">Aucune catégorie reconnue : tu pourras l'ajouter en modifiant.</div>`}
    <div style="display:flex;flex-wrap:wrap;gap:6px">${chip("Début", dayShort(d.start) + " " + d.start.slice(0, 4))}${chip("Fin", d.end ? dayShort(d.end) + " " + d.end.slice(0, 4) : "aucune")}${chip("Comptes", d.accounts.map(accName).join(", ") || "tous")}${d.carry ? chip("Report", "oui") : null}</div></div>`;
  if (kind === "acc") return html`<div style="display:flex;flex-direction:column;gap:8px">
    <b style="font-size:17px">${d.emoji} ${d.name}</b>
    <div style="display:flex;flex-wrap:wrap;gap:6px">${chip("Type", TYPES[d.type])}${chip(d.type === "carte" ? "À débiter" : "Solde", fmt(Math.abs(d.type === "carte" ? d.initial : d.initial)))}${d.type === "carte" ? chip("Débit le", d.debitDay) : null}${d.type === "carte" ? chip("Sur", d.linked ? accName(d.linked) : "à choisir", d.linked ? "" : "color:var(--warn)") : null}</div></div>`;
  return null;
}
const KIND_TITLE = {tx: "opération", sch: "échéance", bdg: "budget", acc: "compte"};
function ConfirmSheet({kind, items, close}) {
  const [ds, setDs] = useState(items);
  const n = ds.length, plural = n > 1;
  const ok = async () => { const ops = ds.flatMap(d => saveItem(kind, d)); if (!ops.length) return close(); await Store.bulk(ops); close(); toast(n + " " + KIND_TITLE[kind] + (plural ? "s" : "") + " enregistré" + (kind === "tx" || kind === "sch" ? "e" : "") + (plural ? "s" : "")); };
  const edit = i => { const d = ds[i]; close(); setTimeout(() => editItem(kind, d), 40); };
  return html`<${Sheet} title="C'est bien ça ?" close=${close}>
    <div class="help">J'ai compris ${plural ? `${n} ${KIND_TITLE[kind]}s` : `${kind === "bdg" || kind === "acc" ? "ce " + KIND_TITLE[kind] : "cette " + KIND_TITLE[kind]}`}. Vérifie, puis valide. Touche « Modifier » pour corriger un détail.</div>
    ${ds.map((d, i) => html`<div class="card" style="padding:14px 16px;display:flex;flex-direction:column;gap:10px">
      <${ItemSummary} kind=${kind} d=${d} />
      ${kind === "tx" && !d.tr && isJointAcc(d.account) && html`<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap"><span class="grow" style="font-weight:700;font-size:14px">${d.income ? "Partage 50/50 ?" : "Remboursement 50/50 ?"}</span>${[[true, "Oui"], [false, "Non"]].map(([v, l]) => html`<button class=${"chip" + (!!d.half === v ? " on" : "")} onClick=${() => setDs(ds.map((x, j) => j === i ? {...x, half: v} : x))}>${l}</button>`)}</div>`}
      <div style="display:flex;gap:8px">
        <button class="btn sm" style="flex:1" onClick=${() => edit(i)}>Modifier</button>
        ${plural && html`<button class="btn sm" onClick=${() => setDs(ds.filter((_, j) => j !== i))} aria-label="Retirer">Retirer</button>`}
      </div></div>`)}
    ${n > 0 && html`<button class="btn pri" onClick=${ok}>${plural ? `Oui, enregistrer les ${n}` : "Oui, c'est ça"}</button>`}
  </${Sheet}>`;
}

