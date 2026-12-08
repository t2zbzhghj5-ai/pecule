"use strict";
/* Pécule — Réglages, démarrage, import iCompta.
   Scripts classiques chargés dans l'ordre (defer) : ils partagent leurs déclarations. Voir index.html. */
/* ============ Réglages ============ */
function Settings() {
  const Item = ({icon, label, sub, go}) => html`<button class="row" onClick=${go}><span class="ic sm" style="background:var(--surface2);color:var(--accent)"><${Ic} n=${icon} s=${18} /></span><span class="grow"><div class="t1">${label}</div>${sub && html`<div class="t2">${sub}</div>`}</span><span class="muted">›</span></button>`;
  const H = l => html`<div class="mhead" style="padding:4px 4px 0;background:none">${l}</div>`;
  /* En haut, une seule question : est-ce que tout va bien ? (vérifications et sauvegarde) */
  const nh = healthChecks().length, t = today(), last = S().lastExport, days = last ? daysBetween(last, t) : null, bakOld = !last || days >= 30;
  const ok = !nh && !bakOld, saved = last ? "Sauvegardé le " + dayShort(last) + (last.slice(0, 4) !== t.slice(0, 4) ? " " + last.slice(0, 4) : "") : "Aucune sauvegarde téléchargée";
  const stTitle = nh ? nh + (nh > 1 ? " points à regarder" : " point à regarder") : bakOld ? "Sauvegarde à faire" : "Tout est en ordre";
  const stSub = nh ? saved : bakOld ? (last ? "Dernière il y a " + days + " jours · aucune incohérence" : "Aucune sauvegarde · aucune incohérence") : saved + " · aucune incohérence";
  const stCol = ok ? "var(--pos)" : "var(--warn)";
  const pct = prOn() ? Math.round(prRatio(ym(t)) * 100) : null;
  const jointSub = !halfJoint() ? "Aucun compte joint" : "50/50" + (pct != null ? " et prorata" : "") + " avec " + ((halfName() || "").trim() || "l'autre personne");
  const hist = Hist.list.length ? "Dernière : " + Hist.list[0].label : "Historique de tes changements";
  const closed = (S().closed || {})[closeTarget()], cm = capF(MOIS[Number(closeTarget().slice(5)) - 1]);
  return html`<${Top} title="Réglages" back /><main class="scr">
    <button class="card st-card" onClick=${() => NAV.push({v: nh || !bakOld ? "health" : "data"})}>
      <span class="st-ic" style=${"background:color-mix(in srgb," + stCol + " 14%,transparent);color:" + stCol}><${Ic} n=${ok ? "check" : nh ? "shield" : "save"} s=${20} /></span>
      <span class="grow"><div class="t1">${stTitle}</div><div class="t2">${stSub}</div></span><span class="muted">›</span></button>
    ${H("Organisation")}
    <div class="card">
      <${Item} icon="tag" label="Catégories" sub=${cats().length + " catégories"} go=${() => NAV.push({v: "cats"})} />
      <${Item} icon="magic" label="Règles" sub="Ranger les opérations automatiquement" go=${() => NAV.push({v: "rules"})} />
      <${Item} icon="cal" label="Bilan du mois" sub=${cm + (closed ? " terminé" : " à finir")} go=${() => NAV.push({v: "close"})} />
    </div>
    ${H("Partage")}
    <div class="card">
      <${Item} icon="heart" label="Compte joint" sub=${jointSub} go=${() => SHEET.open({type: "menu", title: "Compte joint", items: "joint"})} />
      <${Item} icon="users" label="Personnes" sub="Qui doit quoi" go=${() => NAV.push({v: "people"})} />
    </div>
    ${H("Données")}
    <div class="card">
      <${Item} icon="save" label="Sauvegarde" sub=${last ? "Dernière le " + dayShort(last) + (last.slice(0, 4) !== t.slice(0, 4) ? " " + last.slice(0, 4) : "") : "Jamais téléchargée"} go=${() => NAV.push({v: "data"})} />
      <${Item} icon="import" label="Importer" sub="iCompta, CSV, OFX, QIF" go=${() => SHEET.open({type: "menu", title: "Importer", items: "import"})} />
      <${Item} icon="undo" label="Annuler une modification" sub=${hist} go=${() => NAV.push({v: "hist"})} />
    </div>
    ${H("Application")}
    <div class="card"><${UpdRow} /></div>
    <div class="set-foot">
      <button class="link" onClick=${() => NAV.push({v: "prefs"})}><${Ic} n="gear" s=${17} />Préférences</button>
      <button class="link" onClick=${() => NAV.push({v: "guide"})}><${Ic} n="info" s=${17} />Guide</button>
    </div>
    <p class="help" style="text-align:center;margin-top:-6px">${STANDALONE ? "Tes données restent sur cet appareil." : "Tes données sont privées : elles sont rangées dans ton espace personnel de Claude et suivent ton compte sur tous tes appareils."}</p>
  </main>`;
}
/* Petit menu des Réglages : compte joint (50/50 et prorata) et imports */
function MenuSheet({title, items, close}) {
  const go = f => { close(); setTimeout(f, 30); };
  const pct = prOn() ? Math.round(prRatio(ym(today())) * 100) : null, who = (PR()?.name || "").trim() || "l'autre";
  const L = Array.isArray(items) ? items : items === "joint" ? [
    ["users", "Remboursement 50/50", halfJoint() ? "Avec " + halfName() + (halfFrom() ? " · depuis le " + accName(halfFrom()) : "") : "Aucun compte joint", () => SHEET.open({type: "half"})],
    ["heart", "Au prorata des salaires", !halfJoint() ? "Aucun compte joint" : pct != null ? `Toi ${pct} % · ${who} ${100 - pct} % · le ${(Number(PR()?.day) || 1) === 1 ? "1er" : Number(PR()?.day)} du mois` : "Pas activé", () => NAV.push({v: "joint"})],
  ] : [
    ["import", "Depuis iCompta", "Comptes, opérations en cours, échéancier, catégories, budgets", () => SHEET.open({type: "icImport"})],
    ["import", "Fichier de ta banque", "CSV, OFX ou QIF", () => SHEET.open({type: "import"})],
  ];
  return html`<${Sheet} title=${title} close=${close} left=${html`<button class="link" onClick=${close}>Fermer</button>`}>
    <div class="card">${L.map(([ic, l, sub, f]) => html`<button class="row" style="min-height:64px" onClick=${() => go(f)}><span class="ic sm" style="background:var(--surface2);color:var(--accent)"><${Ic} n=${ic} s=${18} /></span><span class="grow"><div class="t1">${l}</div><div class="t2" style="white-space:normal">${sub}</div></span><span class="muted">›</span></button>`)}</div>
  </${Sheet}>`;
}
function Prefs() {
  const s = S(); const up = (k, v) => Store.put({...s, k: "set", id: "set_main", [k]: v});
  return html`<${Top} title="Préférences" back /><main class="scr">
    <div class="field"><span class="lb">Apparence</span><div class="seg" role="group" aria-label="Apparence">${[["auto", "Automatique"], ["light", "Clair"], ["dark", "Sombre"]].map(([v, l]) => html`<button type="button" class=${(s.theme || "auto") === v ? "on" : ""} aria-pressed=${(s.theme || "auto") === v} onClick=${() => up("theme", v)}>${l}</button>`)}</div><div class="help">Automatique suit le réglage clair ou sombre de ton iPhone.</div></div>
    <${Toggle} on=${!s.hidePlanned} set=${v => up("hidePlanned", !v)} label="Afficher les opérations prévues dans les comptes" sub="En italique, avec une horloge." />
    ${!s.hidePlanned && html`<${Field} label="Afficher les prévues jusqu'à" id="pf-pu"><select id="pf-pu" value=${s.planUntil || "m3"} onChange=${e => up("planUntil", e.target.value)}><option value="m1">1 mois</option><option value="m3">3 mois</option><option value="m6">6 mois</option><option value="m9">9 mois</option><option value="m12">12 mois</option><option value="eom">la fin du mois</option><option value="eonm">la fin du mois prochain</option><option value="d30">dans 30 jours</option><option value="d90">dans 90 jours</option><option value="eoy">la fin de l'année</option></select></${Field}>`}
    <${Field} label="Solde affiché sous chaque opération" id="pf-rm" help="Le cumul « opérations affichées » suit la recherche et les filtres."><select id="pf-rm" value=${s.runMode || "all"} onChange=${e => up("runMode", e.target.value)}><option value="all">Ce qui reste sur le compte après l'opération</option><option value="shown">Cumul des opérations affichées</option><option value="none">Ne pas afficher</option></select></${Field}>
        <${PinPref} />
    <${Field} label="Début de la comptabilité dans Pécule" id="pf-s" help="Les soldes de départ des comptes sont ceux de la veille."><input id="pf-s" type="date" value=${s.start} onChange=${e => e.target.value && up("start", e.target.value)} /></${Field}>
  </main>`;
}
const pinHash = async pin => { const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("pecule:" + pin)); return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, "0")).join(""); };
let UNLOCKED = (() => { try { return sessionStorage.getItem("pecule-unlock") || ""; } catch { return ""; } })();
function PinPref() {
  const s = S(); const [a, setA] = useState(""), [b, setB] = useState(""), [msg, setMsg] = useState("");
  const save = async () => { if (!/^\d{4,8}$/.test(a)) return setMsg("Le code doit faire 4 à 8 chiffres."); if (a !== b) return setMsg("Les deux codes ne sont pas identiques."); const h = await pinHash(a); UNLOCKED = h; try { sessionStorage.setItem("pecule-unlock", h); } catch {} Store.put({...s, k: "set", id: "set_main", pin: h}); setA(""); setB(""); setMsg(""); toast("Code enregistré"); };
  return html`<div class="field"><span class="lb">Code à l'ouverture</span>
    ${s.pin ? html`<div class="help">Un code est demandé à chaque ouverture de Pécule. C'est une protection d'affichage : tes données ne sont pas chiffrées pour autant.</div><button class="btn" onClick=${() => { Store.put({...s, k: "set", id: "set_main", pin: null}); toast("Code retiré"); }}>Retirer le code</button>`
      : html`<div class="grid2"><input type="password" inputmode="numeric" aria-label="Nouveau code" placeholder="Nouveau code" value=${a} onInput=${e => setA(e.target.value)} /><input type="password" inputmode="numeric" aria-label="Confirmer le code" placeholder="Confirmer" value=${b} onInput=${e => setB(e.target.value)} /></div>
        ${msg && html`<div class="help" style="color:var(--neg)">${msg}</div>`}<button class="btn" onClick=${save}>Définir un code</button>`}</div>`;
}
function LockScreen({onOk}) {
  const [v, setV] = useState(""), [err, setErr] = useState(false);
  const tryIt = async val => { if ((await pinHash(val)) === S().pin) { UNLOCKED = S().pin; try { sessionStorage.setItem("pecule-unlock", S().pin); } catch {} onOk(); } else { setErr(true); setV(""); } };
  return html`<div class="ob" style="align-items:center;text-align:center;padding-top:22vh"><h1>Pécule</h1><p class="lead">Saisis ton code</p>
    <input type="password" class="big-in" inputmode="numeric" autofocus aria-label="Code" value=${v} style="max-width:220px;text-align:center;font-size:28px;letter-spacing:.4em" onInput=${e => { setV(e.target.value); setErr(false); if (e.target.value.length >= 4 && e.target.value.length === (S().pinLen || e.target.value.length)) {} }} onKeyDown=${e => e.key === "Enter" && tryIt(v)} />
    <button class="btn pri" style="min-width:220px" onClick=${() => tryIt(v)}>Déverrouiller</button>
    ${err && html`<div class="help" style="color:var(--neg)">Code incorrect.</div>`}</div>`;
}
function DataSafetyView() {
  const n = Object.keys(A().tx).length;
  const restore = async e => {
    const file = e.target.files[0]; if (!file) return;
    try { const j = JSON.parse(await file.text()); if (j.app !== "pecule" || !Array.isArray(j.docs)) throw 0;
      confirmIt("Restaurer cette sauvegarde ?", `Tes données reviendront exactement à leur état du ${j.date ? dayShort(String(j.date).slice(0, 10)) : "jour de la sauvegarde"} (${j.docs.length} éléments). Ce qui a été saisi ou importé depuis sera effacé.`, "Restaurer", async () => {
        toast("Restauration en cours…"); makeCopy("op", {why: "restauration"}); await replaceAll(j.docs);
        toast("Sauvegarde restaurée"); }, false);
    } catch { toast("Ce fichier n'est pas une sauvegarde Pécule"); }
  };
  return html`<${Top} title="Sauvegarde" back /><main class="scr">
    <div class="card" style="padding:14px 16px"><div class="kv"><span>Opérations</span><span>${n}</span></div><div class="kv"><span>Comptes</span><span>${Object.keys(A().acc).length}</span></div><div class="kv"><span>Échéances</span><span>${Object.keys(A().sch).length}</span></div></div>
    <${SafetyCopies} />
    <div class="field"><span class="lb">Sauvegardes automatiques</span>
      <div class="help">Pécule garde une copie complète de tes données au début de chaque mois, pour les 3 derniers mois, dans ton espace.</div>
      <div class="card">${backups().length ? backups().map(b => html`<div class="row"><span class="ic sm" style="background:var(--surface2)">🗂️</span><span class="grow"><div class="t1">${monthLabel(b.month)}</div><div class="t2">copie du ${dayShort(b.date)} · ${b.docs[0]?.count || "?"} éléments${b.docs.length !== b.parts ? " · incomplète" : ""}</div></span>
        <button class="btn sm" disabled=${b.docs.length !== b.parts} onClick=${() => confirmIt("Restaurer la copie de " + monthLabel(b.month) + " ?", "Toutes tes données reviendront à leur état du " + dayShort(b.date) + ". Ce qui a été saisi depuis sera perdu.", "Restaurer", () => restoreBackup(b))}>Restaurer</button></div>`) : html`<div class="empty">Aucune copie pour l'instant.</div>`}</div>
      <button class="btn" onClick=${async () => { await makeBackup(true); toast("Copie du mois mise à jour"); }}>Mettre à jour la copie de ce mois maintenant</button></div>
    <div class="field"><span class="lb">Copie hors de Pécule</span>
      <div class="help">${S().lastExport ? "Dernière sauvegarde téléchargée le " + dayShort(S().lastExport) + " " + S().lastExport.slice(0, 4) + "." : "Aucune sauvegarde téléchargée pour l'instant."} Range le fichier dans Fichiers › iCloud Drive › Pécule : il te protège même si cet appareil ou Pécule avait un problème. Un rappel apparaît sur l'accueil tous les mois.</div>
      <button class="btn pri" onClick=${exportJSON}>Télécharger une sauvegarde complète (JSON)</button></div>
    <div class="field"><span class="lb">iCompta</span><div class="help">Reprendre une base iCompta : comptes, opérations en cours, échéancier, catégories, budgets.</div><button class="btn" onClick=${() => SHEET.open({type: "icImport"})}>Importer depuis iCompta</button></div>
    <button class="btn" onClick=${() => SHEET.open({type: "export", ids: accList(true).map(a => a.id)})}>Exporter toutes les opérations (CSV, QIF, OFX)</button>
    <${Field} label="Restaurer une sauvegarde" id="dv-r"><input id="dv-r" type="file" accept=".json,application/json" onChange=${restore} /></${Field}>
    <button class="btn danger" onClick=${() => confirmIt("Tout effacer ?", "Comptes, opérations, échéances, budgets et réglages seront supprimés" + (STANDALONE ? " de cet appareil" : " sur tous tes appareils") + ". Fais une sauvegarde avant.", "Tout effacer", async () => { toast("Effacement…"); makeCopy("op", {why: "effacement"}); await Store.bulk(Store.all().filter(d => d.id !== "set_main").map(d => ["del", d])); Store.del(A().set.set_main); })}>Tout effacer</button>
  </main>`;
}
function SafetyCopies() {
  const cps = copies();
  const back = c => confirmIt("Revenir à cet état ?", `Tes données reviendront à leur état du ${copyWhen(c)} (${c.count} éléments). L'état actuel est gardé dans une copie : tu pourras y revenir.`, "Revenir", async () => {
    const docs = copyDocs(c.slot); if (!docs) return toast("Cette copie est illisible");
    toast("Retour en cours…"); makeCopy("op", {why: "retour"}); await replaceAll(docs); toast("Données revenues au " + copyWhen(c)); }, false);
  const dl = c => saveFile(`pecule-copie-${c.at.slice(0, 10)}-${c.slot}.json`, JSON.stringify({app: "pecule", version: 1, date: c.at.slice(0, 10), docs: copyDocs(c.slot) || []}, null, 1), "application/json");
  return html`<div class="field"><span class="lb">Copies de sécurité</span>
    <div class="help">Pécule garde aussi une copie de tes données juste avant chaque nouvelle version de l'app, et avant chaque restauration, import ou effacement. Si quelque chose ne va pas, tu peux revenir à cet état.</div>
    <div class="card">${cps.length ? cps.map(c => html`<div class="row" data-copy=${c.slot}><span class="ic sm" style="background:var(--surface2);color:var(--accent)"><${Ic} n="shield" s=${18} /></span><span class="grow" style="min-width:0"><div class="t1" style="white-space:normal">${copyLabel(c)}</div><div class="t2" style="white-space:normal">${copyWhen(c)} · ${c.count} éléments · <button class="link" style="font-size:inherit;padding:0" onClick=${() => dl(c)}>Télécharger</button></div></span>
      <button class="btn sm" onClick=${() => back(c)}>Revenir</button></div>`) : html`<div class="empty" style="padding:14px 16px">Aucune copie pour l'instant.</div>`}</div></div>`;
}
/* Données illisibles au démarrage : rien n'est remplacé sans ton choix */
function Recover() {
  const raw = (Store.bad && Store.bad.raw) || "", [pick, setPick] = useState(null), [msg, setMsg] = useState("");
  const cps = copies().filter(c => copyDocs(c.slot));
  const onFile = async e => { const f = e.target.files[0]; e.target.value = ""; if (!f) return;
    try { const j = JSON.parse(await f.text()); if (j.app !== "pecule" || !Array.isArray(j.docs)) throw 0; setMsg(""); setPick({label: "la sauvegarde du " + (j.date ? dayShort(String(j.date).slice(0, 10)) : "fichier"), docs: j.docs.filter(d => d && KINDS.includes(d.k) && d.k !== "bak")}); }
    catch { setMsg("Ce fichier n'est pas une sauvegarde Pécule."); } };
  const apply = () => { try { if (localStorage.getItem(LS_SOS) !== raw) localStorage.setItem(LS_SOS, raw); } catch {}
    try { localStorage.setItem(LS_MAIN, JSON.stringify(pick.docs)); } catch { return setMsg("Enregistrement impossible sur cet appareil. Télécharge la copie de tes données et garde-la."); }
    location.reload(); };
  const box = "padding:16px;display:flex;flex-direction:column;gap:10px", txt = "font-size:14px;line-height:1.45";
  return html`<div class="ob recover">
    <h1>Pécule</h1>
    <p class="lead">Impossible de lire tes données au démarrage.</p>
    <div class="banner" role="alert">Elles n'ont pas été effacées : elles sont gardées de côté sur cet appareil, et rien ne sera enregistré tant que tu n'as pas choisi quoi faire.</div>
    ${msg && html`<div class="help" style="color:var(--neg)">${msg}</div>`}
    ${pick ? html`<div class="card" style=${box}><b>Remplacer par ${pick.label} ?</b><span class="muted" style=${txt}>${pick.docs.length} éléments. Les données illisibles restent gardées de côté sur cet appareil.</span>
        <button class="btn pri" onClick=${apply}>Remplacer</button><button class="btn" onClick=${() => setPick(null)}>Annuler</button></div>`
      : html`<button class="btn pri" onClick=${() => location.reload()}>Réessayer</button>
      <div class="card" style=${box}><b>Garder une copie</b><span class="muted" style=${txt}>Télécharge ces données telles qu'elles sont, pour les garder ou les faire réparer.</span>
        <button class="btn" onClick=${() => saveFile(`pecule-donnees-illisibles-${today()}.json`, raw, "application/json")}>Télécharger la copie de mes données</button></div>
      <div class="card" style=${box}><b>Repartir d'une sauvegarde</b><span class="muted" style=${txt}>Choisis ton dernier fichier « pecule-sauvegarde-….json ».</span>
        <label class="btn" style="display:flex;align-items:center;justify-content:center;cursor:pointer">Restaurer une sauvegarde<input id="rc-r" type="file" accept=".json,application/json" style="display:none" onChange=${onFile} /></label>
        ${cps.map(c => html`<button class="btn" onClick=${() => setPick({label: "la copie « " + copyLabel(c).toLowerCase() + " » du " + copyWhen(c), docs: copyDocs(c.slot)})}>${copyLabel(c)} · ${copyWhen(c)}</button>`)}</div>`}
  </div>`;
}
/* Enregistrement impossible : bandeau tant que ça dure */
function SaveErrBar() {
  return html`<div class="banner saveerr" role="alert"><span class="grow"><b>Pécule n'arrive plus à enregistrer sur cet appareil.</b> Ce que tu modifies maintenant sera perdu à la fermeture de l'app : télécharge une sauvegarde tout de suite.</span><button class="btn sm pri" onClick=${exportJSON}>Télécharger</button></div>`;
}
async function moveCat(arr, i) { const l = arr.map((x, k) => ({...x, order: k})); [l[i].order, l[i - 1].order] = [i - 1, i]; await Store.bulk([["put", l[i]], ["put", l[i - 1]]]); }
function CatsView() {
  return html`<${Top} title="Catégories" back right=${html`<button class="ibtn" aria-label="Nouvelle catégorie" onClick=${() => SHEET.open({type: "cat"})}><${Ic} n="plus" /></button>`} /><main class="scr">
    <p class="help">Les flèches changent l'ordre. Pour déplacer une sous-catégorie, ouvre-la et choisis une autre catégorie « Dans ».</p>
    ${topCats().map((c, i, arr) => html`<div class="card">
      <div style="display:flex">${i > 0 ? html`<button class="ibtn plain" style="height:auto;border-radius:0" aria-label=${"Monter " + c.name} onClick=${() => moveCat(arr, i)}>↑</button>` : html`<span style="width:40px"></span>`}<button class="row grow" onClick=${() => SHEET.open({type: "cat", id: c.id})}><${CatIcon} id=${c.id} /><span class="grow"><div class="t1">${c.name}</div><div class="t2">${c.type === "rev" ? "revenus" : c.type === "both" ? "dépenses et revenus" : "dépenses"} · ${kids(c.id).length} sous-catégories</div></span><span class="muted">›</span></button></div>
      ${kids(c.id).map((k, j, ks) => html`<div style="display:flex;border-top:1px solid var(--line)">${j > 0 ? html`<button class="ibtn plain" style="height:auto;border-radius:0;margin-left:20px" aria-label=${"Monter " + k.name} onClick=${() => moveCat(ks, j)}>↑</button>` : html`<span style="width:60px"></span>`}<button class="row grow" style="border-top:0;padding-left:4px;min-height:48px" onClick=${() => SHEET.open({type: "cat", id: k.id})}><${CatIcon} id=${k.id} sm /><span class="grow t1" style="font-weight:500">${k.name}</span></button></div>`)}
      <button class="row" style="padding-left:30px;min-height:44px;color:var(--accent);font-weight:600" onClick=${() => SHEET.open({type: "cat", parent: c.id})}>+ Sous-catégorie</button>
    </div>`)}
  </main>`;
}
function CatSheet({id, parent, close}) {
  const c0 = id ? cat(id) : null;
  const [f, setF] = useState(() => c0 ? {...c0} : {name: "", icon: null, color: parent ? cat(parent)?.color : COLORS[0], parent: parent || null, type: parent ? cat(parent)?.type : "dep"});
  const set = (k, v) => setF(o => ({...o, [k]: v}));
  const used = id ? Object.values(A().tx).filter(t => (t.splits || []).some(s => s.cat === id || s.cat2 === id || (s.arr || []).some(x => x.cat === id))).length : 0;
  const save = () => { if (!f.name.trim()) return; Store.put({...f, k: "cat", id: c0?.id || "cat_" + slug(f.name) + "_" + Math.random().toString(36).slice(2, 5), name: f.name.trim().toLowerCase()}); close(); };
  return html`<${Sheet} title=${c0 ? "Catégorie" : "Nouvelle catégorie"} close=${close} right=${html`<button class="link" onClick=${save}>Enregistrer</button>`}>
    <div style="display:flex;gap:12px;align-items:flex-end"><${CatGlyph} k=${(CAT_IC[f.icon] && f.icon) || guessIc(f.name) || (f.parent && catIc(f.parent)) || "tag"} col=${f.color || (f.parent && catColor(f.parent)) || "#8A93AD"} box=${52} s=${28} /><div style="flex:1"><${Field} label="Nom" id="ct-n"><input id="ct-n" value=${f.name} onInput=${e => set("name", e.target.value)} /></${Field}></div></div>
    <${Field} label="Icône" id="ct-ic"><div class="icgrid" id="ct-ic" role="group" aria-label="Icône de la catégorie">${["", ...Object.keys(CAT_IC)].map(k => html`<button type="button" class=${"icpick" + ((f.icon || "") === k ? " on" : "")} aria-pressed=${(f.icon || "") === k} aria-label=${k ? CAT_IC[k][0] : "Automatique, d'après le nom"} title=${k ? CAT_IC[k][0] : "Automatique"} style=${`--c:${f.color || (f.parent && catColor(f.parent)) || "#8A93AD"}`} onClick=${() => set("icon", k || null)}>${k ? html`<${IcSvg} k=${k} s=${22} />` : "Auto"}</button>`)}</div></${Field}>
    <div class="chips">${COLORS.map(c => html`<button type="button" aria-label=${"Couleur " + c} onClick=${() => set("color", c)} style=${`width:30px;height:30px;border-radius:10px;border:3px solid ${f.color === c ? "var(--ink)" : "transparent"};background:${c}`}></button>`)}</div>
    <${Field} label="Dans" id="ct-p"><select id="ct-p" value=${f.parent || ""} onChange=${e => set("parent", e.target.value || null)}><option value="">Catégorie principale</option>${topCats().filter(c => c.id !== id).map(c => html`<option value=${c.id}>${c.name}</option>`)}</select></${Field}>
    ${!f.parent && html`<${Seg} v=${f.type || "dep"} set=${v => set("type", v)} opts=${[["dep", "Dépenses"], ["rev", "Revenus"], ["both", "Les deux"]]} />`}
    <button class="btn pri" onClick=${save}>Enregistrer</button>
    ${c0 && html`<button class="btn danger" onClick=${() => confirmIt("Supprimer cette catégorie ?", used ? `${used} opérations deviendront « sans catégorie ».` : "Elle n'est utilisée par aucune opération.", "Supprimer", async () => { close(); const ops = Object.values(A().tx).filter(t => (t.splits || []).some(s => s.cat === id || s.cat2 === id || (s.arr || []).some(x => x.cat === id))).map(t => ["put", {...t, splits: t.splits.map(s => s.cat === id || s.cat2 === id || (s.arr || []).some(x => x.cat === id) ? {...s, ...(s.cat === id ? {cat: null} : {}), ...(s.cat2 === id ? {cat2: null} : {}), ...((s.arr || []).some(x => x.cat === id) ? {arr: s.arr.filter(x => x.cat !== id)} : {})} : s)}]); ops.push(...kids(id).map(k => ["put", {...k, parent: null}]), ...Object.values(A().bud).filter(b => b.cat === id).map(b => ["del", b]), ["del", c0]); await Store.bulk(ops); })}>Supprimer</button>`}
  </${Sheet}>`;
}
function RulesView() {
  const rs = rulesList();
  return html`<${Top} title="Règles" back right=${html`<button class="ibtn" aria-label="Nouvelle règle" onClick=${() => SHEET.open({type: "rule"})}><${Ic} n="plus" /></button>`} /><main class="scr">
    <p class="help">Une règle reconnaît une opération et la range toute seule. Elle s'applique à l'import, quand tu saisis une opération sans catégorie, ou à la demande, dans l'ordre de la liste.</p>
    ${rs.length > 0 && html`<button class="btn" onClick=${async () => { const ops = Object.values(A().tx).filter(t => t.st !== "verrouillee").map(t => [t, applyRules(t)]).filter(([a, b]) => a !== b).map(([, b]) => ["put", b]); await Store.bulk(ops); toast(ops.length + " opérations modifiées"); }}>Appliquer toutes les règles aux opérations existantes</button>`}
    <div class="card">${rs.length ? rs.map((r, i) => html`<div style="display:flex;align-items:stretch">${i > 0 ? html`<button class="ibtn plain" style="height:auto;border-radius:0" aria-label=${"Monter la règle " + r.name} onClick=${async () => { const prev = rs[i - 1]; const list = rs.map((x, j) => ({...x, order: j})); list[i].order = i - 1; list[i - 1].order = i; await Store.bulk([["put", list[i]], ["put", list[i - 1]]]); }}>↑</button>` : html`<span style="width:40px"></span>`}<button class=${"row grow" + (r.off ? " planned" : "")} onClick=${() => SHEET.open({type: "rule", id: r.id})}><span class="ic sm" style="background:var(--surface2)">${i + 1}</span><span class="grow"><div class="t1">${r.name}</div><div class="t2">${(r.conds || []).map(condText).join(r.match === "any" ? " ou " : " et ")}${r.set?.cat ? " → " + catName(r.set.cat) : ""}</div></span></button></div>`)
      : html`<div class="empty"><b>Aucune règle</b>Ex. : libellé contient « monop » → courses.</div>`}</div></main>`;
}
const RULE_F = {name: "Libellé", payee: "Tiers", comment: "Commentaire", amount: "Montant", account: "Compte", sign: "Sens", nocat: "Sans catégorie", new: "Opération en création"};
const RULE_OPS = {contains: "contient", not: "ne contient pas", starts: "commence par", equals: "est exactement", empty: "est vide", regex: "expression régulière"};
function condText(c) {
  if (c.f === "account") return "compte = " + accName(c.v);
  if (c.f === "sign") return c.v === "in" ? "crédit" : "débit";
  if (c.f === "nocat") return "sans catégorie";
  if (c.f === "new") return "en création ou import";
  if (c.f === "amount") return `montant ${{equals: "=", gt: ">", lt: "<"}[c.op]} ${c.v}`;
  return `${RULE_F[c.f].toLowerCase()} ${RULE_OPS[c.op] || c.op}${c.op === "empty" ? "" : " « " + c.v + " »"}`;
}
function RuleSheet({id, close}) {
  const r0 = id ? A().rule[id] : null;
  const [f, setF] = useState(() => r0 ? clone(r0) : {name: "", match: "all", conds: [{f: "name", op: "contains", v: ""}], set: {}, off: false});
  const set = (k, v) => setF(o => ({...o, [k]: v}));
  const setA = (k, v) => setF(o => ({...o, set: {...o.set, [k]: v}}));
  const setC = (i, c) => { const n = [...f.conds]; n[i] = c; set("conds", n); };
  const matches = Object.values(A().tx).filter(t => ruleMatch(f, t));
  const sample = matches[0] ? ruleApply(f, clone(matches[0])) : null;
  const save = async (apply) => {
    const r = {...f, k: "rule", id: r0?.id || uid("rule"), name: f.name.trim() || (f.conds[0] ? "Si " + condText(f.conds[0]) : "Règle"), order: f.order ?? rulesList().length};
    Store.put(r); close();
    if (apply) { const ops = matches.filter(t => t.st !== "verrouillee").map(t => ["put", ruleApply(r, clone(t))]); await Store.bulk(ops); toast(`Règle appliquée à ${ops.length} opérations`); }
  };
  const condRow = (c, i) => html`<div style="display:grid;grid-template-columns:1fr 1fr 36px;gap:8px;padding:8px;border-radius:12px;background:var(--surface2)">
    <select aria-label="Champ" value=${c.f} onChange=${e => { const v = e.target.value; setC(i, {f: v, op: v === "amount" ? "equals" : "contains", v: v === "account" ? accList()[0]?.id : v === "sign" ? "out" : ""}); }}>${Object.entries(RULE_F).map(([k, l]) => html`<option value=${k}>${l}</option>`)}</select>
    ${c.f === "account" ? html`<${AccSelect} v=${c.v} set=${v => setC(i, {...c, v})} />`
      : c.f === "sign" ? html`<select aria-label="Sens" value=${c.v} onChange=${e => setC(i, {...c, v: e.target.value})}><option value="out">débit</option><option value="in">crédit</option></select>`
      : c.f === "nocat" || c.f === "new" ? html`<span></span>`
      : html`<select aria-label="Condition" value=${c.op} onChange=${e => setC(i, {...c, op: e.target.value})}>${c.f === "amount" ? html`<option value="equals">égal à</option><option value="gt">supérieur à</option><option value="lt">inférieur à</option>` : Object.entries(RULE_OPS).map(([k, l]) => html`<option value=${k}>${l}</option>`)}</select>`}
    <button type="button" class="ibtn plain" aria-label="Retirer la condition" onClick=${() => set("conds", f.conds.filter((_, j) => j !== i))}><${Ic} n="x" s=${16} /></button>
    ${!["account", "sign", "nocat", "new"].includes(c.f) && c.op !== "empty" && html`<input style="grid-column:1/3" aria-label="Valeur" value=${c.v} onInput=${e => setC(i, {...c, v: e.target.value})} placeholder=${c.op === "regex" ? "ex. ^CB (.*) \\d{2}/\\d{2}$" : ""} />`}
  </div>`;
  const A2 = f.set || {};
  return html`<${Sheet} title=${r0 ? "Règle" : "Nouvelle règle"} close=${close} right=${html`<button class="link" onClick=${() => save(false)}>Enregistrer</button>`}>
    <${Field} label="Nom" id="ru-n"><input id="ru-n" value=${f.name} onInput=${e => set("name", e.target.value)} placeholder="Ex. Courses Monoprix" /></${Field}>
    <div class="field"><span class="lb">Si</span>
      ${f.conds.map(condRow)}
      <div style="display:flex;justify-content:space-between;align-items:center"><button type="button" class="link" onClick=${() => set("conds", [...f.conds, {f: "name", op: "contains", v: ""}])}>+ Condition</button>${f.conds.length > 1 && html`<${Seg} v=${f.match} set=${v => set("match", v)} opts=${[["all", "toutes"], ["any", "au moins une"]]} />`}</div>
    </div>
    <div class="field"><span class="lb">Alors</span>
      <${CatField} v=${A2.cat} set=${v => setA("cat", v)} />
      <input aria-label="Renommer en" placeholder="Renommer le libellé en… (facultatif)" value=${A2.rename || ""} onInput=${e => setA("rename", e.target.value)} />
      <div style="padding:8px;border-radius:12px;background:var(--surface2);display:flex;flex-direction:column;gap:8px">
        <span class="help">Remplacer par expression régulière ($1, $2… reprennent les morceaux entre parenthèses)</span>
        <div class="grid2"><select aria-label="Champ à modifier" value=${A2.reField || "name"} onChange=${e => setA("reField", e.target.value)}><option value="name">dans le libellé</option><option value="payee">dans le tiers</option><option value="comment">dans le commentaire</option></select><input aria-label="Chercher" placeholder="Chercher, ex. ^CB " value=${A2.re || ""} onInput=${e => setA("re", e.target.value)} /></div>
        <input aria-label="Remplacer par" placeholder="Remplacer par (vide = supprimer)" value=${A2.reTo || ""} onInput=${e => setA("reTo", e.target.value)} />
      </div>
      <div class="grid2"><input aria-label="Tiers" list="dl-rp" placeholder="Tiers" value=${A2.payee || ""} onInput=${e => setA("payee", e.target.value)} /><input aria-label="Projet" placeholder="Projet" value=${A2.project || ""} onInput=${e => setA("project", e.target.value)} /></div>
      <datalist id="dl-rp">${suggest("payee").map(x => html`<option value=${x} />`)}</datalist>
      <div class="grid2"><select aria-label="Moyen de paiement" value=${A2.pay || ""} onChange=${e => setA("pay", e.target.value || null)}><option value="">Moyen inchangé</option>${Object.entries(PAY).map(([k, l]) => html`<option value=${k}>${l}</option>`)}</select>
        <select aria-label="Statut" value=${A2.st || ""} onChange=${e => setA("st", e.target.value || null)}><option value="">Statut inchangé</option><option value="pointee">Pointée</option><option value="saisie">Saisie</option></select></div>
      <input aria-label="Commentaire" placeholder="Mettre ce commentaire" value=${A2.comment || ""} onInput=${e => setA("comment", e.target.value)} />
      <div style="padding:8px;border-radius:12px;background:var(--surface2);display:flex;flex-direction:column;gap:8px">
        <span class="help">Extraire une date du libellé : (jour)(mois) et éventuellement (année) entre parenthèses, dans cet ordre.</span>
        <div class="grid2"><input aria-label="Expression de date" placeholder="ex. (\\d{2})/(\\d{2})" value=${A2.dateRe || ""} onInput=${e => setA("dateRe", e.target.value)} /><select aria-label="Champ de date" value=${A2.dateField || "vdate"} onChange=${e => setA("dateField", e.target.value)}><option value="vdate">→ date de valeur</option><option value="date">→ date</option></select></div>
      </div>
      <${Toggle} on=${!!A2.payeeFromName} set=${v => setA("payeeFromName", v)} label="Copier le libellé dans le tiers" sub="Après le remplacement éventuel." />
      <${Toggle} on=${!!A2.clearComment} set=${v => setA("clearComment", v)} label="Vider le commentaire" />
    </div>
    <${Toggle} on=${!!f.stop} set=${v => set("stop", v)} label="Arrêter après cette règle" />
    ${r0 && html`<${Toggle} on=${!f.off} set=${v => set("off", !v)} label="Règle active" />`}
    <div class="help">${matches.length} opérations existantes correspondent.${sample ? html` Exemple : « ${matches[0].name} » → « ${sample.name} »${sample.payee ? ", tiers « " + sample.payee + " »" : ""}${sample.splits?.[0]?.cat ? ", " + catName(sample.splits[0].cat) : ""}.` : ""}</div>
    <button class="btn pri" onClick=${() => save(false)}>Enregistrer</button>
    ${matches.length > 0 && html`<button class="btn" onClick=${() => save(true)}>Enregistrer et appliquer aux ${matches.length} opérations</button>`}
    ${r0 && html`<button class="btn danger" onClick=${() => { Store.del(r0); close(); }}>Supprimer la règle</button>`}
  </${Sheet}>`;
}
function PeopleView() {
  return html`<${Top} title="Personnes" back right=${html`<button class="ibtn" aria-label="Ajouter une personne" onClick=${() => SHEET.open({type: "per"})}><${Ic} n="plus" /></button>`} /><main class="scr">
    <p class="help">Partage une dépense avec quelqu'un depuis la fiche opération : Pécule tient le compte de qui doit quoi.</p>
    <div class="card">${people().length ? people().map(p => { const b = personBal(p.id); return html`<button class="row" onClick=${() => NAV.push({v: "person", id: p.id})}><span class="ic" style="background:var(--surface2)">${p.emoji || "🙂"}</span><span class="grow"><div class="t1">${p.name}</div><div class="t2">${b > 0 ? "te doit" : b < 0 ? "tu lui dois" : "à jour"}</div></span><span class=${"amt " + (b > 0 ? "pos" : b < 0 ? "bad" : "muted")}>${fmt(Math.abs(b))}</span></button>`; }) : html`<div class="empty"><b>Personne pour l'instant</b>Ajoute ton ou ta partenaire, un ami, un enfant…</div>`}</div>
  </main>`;
}
function PersonView({id}) {
  const p = A().per[id]; if (!p) return html`<${Top} title="Personne" back />`;
  const lines = personLines(id), b = personBal(id);
  return html`<${Top} title=${p.name} back right=${html`<button class="ibtn" aria-label="Modifier" onClick=${() => SHEET.open({type: "per", id})}><${Ic} n="edit" /></button>`} /><main class="scr">
    <section class="hero"><div class="lbl">${b > 0 ? p.name + " te doit" : b < 0 ? "Tu dois à " + p.name : "Vous êtes à jour"}</div><div class="big">${fmt(Math.abs(b))}</div></section>
    <div class="btns">
      <button class="btn pri" onClick=${() => SHEET.open({type: "op", kind: "tx", preset: {mode: b < 0 ? "expense" : "income", tx: {name: (b < 0 ? "Remboursement à " : "Remboursement de ") + p.name, amount: -b, repay: id, splits: [{cat: b < 0 ? null : findCat("remboursements"), amount: -b}]}}})}>${b < 0 ? "Je rembourse" : "Remboursement reçu"}</button>
      <button class="btn" onClick=${() => SHEET.open({type: "pmv", per: id})}>Avance hors compte</button>
    </div>
    <div class="card">${lines.length ? lines.map(l => html`<button class="row" onClick=${() => l.tx ? SHEET.open({type: "op", kind: "tx", src: l.tx}) : SHEET.open({type: "pmv", id: l.pmv.id})}>
      <span class="grow"><div class="t1">${l.label}</div><div class="t2">${dayLabel(l.date)} · ${{part: "sa part", rembt: "remboursement", avance: "avance"}[l.kind]}</div></span><span class=${"amt " + (l.amount > 0 ? "pos" : "bad")}>${fmt(l.amount, true)}</span></button>`) : html`<div class="empty">Aucun mouvement.</div>`}</div>
  </main>`;
}
function PerSheet({id, close}) {
  const p0 = id ? A().per[id] : null;
  const [n, setN] = useState(p0?.name || ""), [e, setE] = useState(p0?.emoji || "🙂");
  const save = () => { if (!n.trim()) return; Store.put({...(p0 || {}), k: "per", id: p0?.id || uid("per"), name: n.trim(), emoji: e}); close(); };
  return html`<${Sheet} title=${p0 ? "Modifier" : "Nouvelle personne"} close=${close} right=${html`<button class="link" onClick=${save}>Enregistrer</button>`}>
    <div class="grid2" style="grid-template-columns:72px 1fr"><${Field} label="Icône" id="pe-e"><input id="pe-e" value=${e} onInput=${x => setE(x.target.value)} style="text-align:center;font-size:22px" /></${Field}><${Field} label="Prénom" id="pe-n"><input id="pe-n" value=${n} onInput=${x => setN(x.target.value)} /></${Field}></div>
    <button class="btn pri" onClick=${save}>Enregistrer</button>
    ${p0 && html`<button class="btn danger" onClick=${() => confirmIt("Supprimer " + p0.name + " ?", "Les opérations restent, sans le partage.", "Supprimer", () => { Store.del(p0); close(); NAV.pop(); })}>Supprimer</button>`}
  </${Sheet}>`;
}
function PmvSheet({id, per, close}) {
  const m0 = id ? A().pmv[id] : null;
  const [f, setF] = useState(() => m0 ? {...m0, amt: amtStr(m0.amount), dir: m0.amount > 0 ? "me" : "them"} : {per, label: "", date: today(), amt: "", dir: "them"});
  const set = (k, v) => setF(o => ({...o, [k]: v}));
  const name = A().per[f.per]?.name || "";
  const save = () => { const v = calc(f.amt); if (!(v > 0)) return; Store.put({k: "pmv", id: m0?.id || uid("pmv"), per: f.per, label: f.label || "Avance", date: f.date, amount: f.dir === "me" ? v : -v}); close(); };
  return html`<${Sheet} title="Avance hors compte" close=${close} right=${html`<button class="link" onClick=${save}>Enregistrer</button>`}>
    <${Seg} v=${f.dir} set=${v => set("dir", v)} opts=${[["them", name + " a payé pour moi"], ["me", "J'ai payé pour " + name]]} />
    <input class="amount-in" inputmode="decimal" value=${f.amt} placeholder="0,00" onInput=${e => set("amt", e.target.value)} aria-label="Montant" />
    <${Field} label="Pour quoi" id="pm-l"><input id="pm-l" value=${f.label} onInput=${e => set("label", e.target.value)} /></${Field}>
    <${Field} label="Date" id="pm-d"><input id="pm-d" type="date" value=${f.date} onInput=${e => set("date", e.target.value)} /></${Field}>
    <button class="btn pri" onClick=${save}>Enregistrer</button>
    ${m0 && html`<button class="btn danger" onClick=${() => { Store.del(m0); close(); }}>Supprimer</button>`}
  </${Sheet}>`;
}
/* « Passée à la banque aujourd'hui ? » : une opération validée datée après aujourd'hui (v68). Rien ne change sans ton choix. */
function TodaySheet({ids, close}) {
  const t0 = today(), list = ids.map(i => A().tx[i]).filter(t => t && t.date > t0);
  if (!list.length) return html`<${Sheet} title="Passée à la banque aujourd'hui ?" close=${close}><div class="empty">Déjà datée d'aujourd'hui ou avant.</div></${Sheet}>`;
  const one = list.length === 1, d1 = list[0].date, same = list.every(t => t.date === d1), card = list.some(t => A().acc[t.account]?.type === "carte" && !t.vdate);
  const go = async () => {
    await Store.bulk(list.map(t => ["put", {...t, date: t0, ...(A().acc[t.account]?.type === "carte" && !t.vdate ? {vdate: t.date} : {})}]));
    close(); toast(one ? "Datée d'aujourd'hui : comptée dans le solde validé" : list.length + " opérations datées d'aujourd'hui");
  };
  return html`<${Sheet} title="Passée à la banque aujourd'hui ?" close=${close}>
    <div class="card" style="padding:4px 16px;flex:none">${list.map((t, i) => html`<div style=${"display:flex;align-items:center;gap:12px;padding:10px 0;border-top:" + (i ? "1px solid var(--line)" : "0")}><span class="grow" style="min-width:0"><div class="t1">${t.name}</div><div class="t2">${accName(t.account)} · datée du ${dayShort(t.date)}</div></span><span class=${"amt" + (t.amount > 0 ? " pos" : "")}>${fmt(t.amount, true)}</span></div>`)}</div>
    <div class="help">Le solde validé ne compte que ce qui est daté d'aujourd'hui ou avant. ${one ? "Datée du " + dayShort(d1) + ", elle n'y entrera que ce jour-là." : "Avec leurs dates, elles n'y entreront qu'à ces jours-là."}${card ? " Pour un achat par carte, le débit de la carte ne change pas." : ""}</div>
    <button class="btn pri" onClick=${go}>${(one ? "La dater" : "Les dater") + " d'aujourd'hui (" + dayShort(t0) + ")"}</button>
    <button class="btn" onClick=${close}>${one || same ? "Garder le " + dayShort(d1) : "Garder leurs dates"}</button>
  </${Sheet}>`;
}
function Confirm({title, text, ok, onOk, danger, close}) {
  return html`<${Sheet} title=${title} close=${close}>
    <p style="margin:0;font-size:16px">${text}</p>
    <button class=${"btn " + (danger ? "danger" : "pri")} onClick=${() => { close(); onOk(); }}>${ok}</button>
    <button class="btn" onClick=${close}>Annuler</button>
  </${Sheet}>`;
}

/* ============ Démarrage ============ */
/* ============ Import iCompta : lecture directe du fichier .cdb (SQLite) dans le navigateur ============ */
/* Lecteur SQLite minimal, en lecture seule : tables b-tree, enregistrements, pages de débordement. */
function sqliteOpen(buf) {
  const u8 = new Uint8Array(buf), dv = new globalThis.DataView(buf);
  if (new TextDecoder().decode(u8.subarray(0, 15)) !== "SQLite format 3") throw new Error("Ce fichier n'est pas une base iCompta (SQLite).");
  let ps = dv.getUint16(16); if (ps === 1) ps = 65536;
  const U = ps - u8[20], td = new TextDecoder("utf-8");
  const pg = n => (n - 1) * ps;
  const varint = p => { let v = 0; for (let i = 0; i < 8; i++) { const b = u8[p + i]; v = v * 128 + (b & 0x7f); if (!(b & 0x80)) return [v, p + i + 1]; } return [v * 256 + u8[p + 8], p + 9]; };
  const payload = (p, P) => {
    const X = U - 35;
    if (P <= X) return u8.subarray(p, p + P);
    const M = Math.floor((U - 12) * 32 / 255) - 23, K = M + ((P - M) % (U - 4)), L = K <= X ? K : M;
    const out = new Uint8Array(P); out.set(u8.subarray(p, p + L)); let got = L, ov = dv.getUint32(p + L);
    while (got < P && ov) { const o = pg(ov), n = Math.min(U - 4, P - got); out.set(u8.subarray(o + 4, o + 4 + n), got); got += n; ov = dv.getUint32(o); }
    return out;
  };
  const record = b => {
    const v = new globalThis.DataView(b.buffer, b.byteOffset, b.byteLength); let p = 0;
    const vi = () => { let x = 0; for (let i = 0; i < 9; i++) { const c = b[p++]; if (i === 8) return x * 256 + c; x = x * 128 + (c & 0x7f); if (!(c & 0x80)) return x; } return x; };
    const hs = vi(), types = []; while (p < hs) types.push(vi());
    let q = hs; const out = [];
    for (const t of types) {
      if (t === 0) out.push(null);
      else if (t >= 1 && t <= 6) { const n = [0, 1, 2, 3, 4, 6, 8][t]; let val = 0; for (let i = 0; i < n; i++) val = val * 256 + b[q + i]; if (b[q] & 0x80) val -= Math.pow(2, 8 * n); out.push(val); q += n; }
      else if (t === 7) { out.push(v.getFloat64(q)); q += 8; }
      else if (t === 8) out.push(0); else if (t === 9) out.push(1);
      else if (t >= 12 && t % 2 === 0) { const n = (t - 12) / 2; out.push(b.subarray(q, q + n)); q += n; }
      else if (t >= 13) { const n = (t - 13) / 2; out.push(td.decode(b.subarray(q, q + n))); q += n; }
      else out.push(null);
    }
    return out;
  };
  const walk = (n, cb) => {
    const o = pg(n), h = n === 1 ? o + 100 : o, type = u8[h], cells = dv.getUint16(h + 3);
    if (type === 13) { for (let i = 0; i < cells; i++) { let p = o + dv.getUint16(h + 8 + i * 2), P, rowid; [P, p] = varint(p); [rowid, p] = varint(p); cb(rowid, record(payload(p, P))); } }
    else if (type === 5) { for (let i = 0; i < cells; i++) walk(dv.getUint32(o + dv.getUint16(h + 12 + i * 2)), cb); walk(dv.getUint32(h + 8), cb); }
  };
  const master = []; walk(1, (r, v) => master.push({type: v[0], name: v[1], root: v[3], sql: v[4]}));
  const cols = sql => { const s = sql.slice(sql.indexOf("(") + 1, sql.lastIndexOf(")")); const out = []; let d = 0, cur = "";
    for (const ch of s) { if (ch === "(") d++; if (ch === ")") d--; if (ch === "," && !d) { out.push(cur); cur = ""; } else cur += ch; } out.push(cur);
    return out.map(x => x.trim()).filter(x => x && !/^(PRIMARY|UNIQUE|CHECK|FOREIGN|CONSTRAINT)\b/i.test(x)).map(x => { const m = x.match(/^"([^"]+)"|^(\S+)/); return {name: m[1] || m[2], pk: /INTEGER\s+PRIMARY\s+KEY/i.test(x)}; }); };
  return {
    has: name => master.some(m => m.type === "table" && m.name === name),
    rows(name) {
      const m = master.find(x => x.type === "table" && x.name === name); if (!m) return [];
      const cs = cols(m.sql), out = [];
      walk(m.root, (rowid, v) => { const o = {}; cs.forEach((c, i) => { o[c.name] = c.pk && v[i] == null ? rowid : (v[i] === undefined ? null : v[i]); }); out.push(o); });
      return out;
    }
  };
}
/* Conversion iCompta → Pécule. Opérations : toutes celles du mois en cours + toutes celles non validées ;
   soldes : opérations validées avant le 1er du mois ; échéancier, catégories, budgets en option. */
function icompta2pecule(db, now, onlyPending) {
  const F = x => x == null || x === "" ? 0 : Math.round(parseFloat(x) * 100) / 100;
  const slug2 = s => String(s).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "x";
  const sid = s => String(s).replace(/[^A-Za-z0-9_-]/g, "_");
  const start = now.slice(0, 7) + "-01", ymOf = d => d.slice(0, 7);
  const end = new Date(Date.UTC(+now.slice(0, 4), +now.slice(5, 7), 0)).toISOString().slice(0, 10);
  /* date de la k-ième occurrence d'une échéance iCompta (unités : 1 jour, 2 mois, 3 an, 4 semaine) */
  const occDate = (d0, k, n, u) => { const y = +d0.slice(0, 4), m = +d0.slice(5, 7) - 1, d = +d0.slice(8, 10);
    if (u === 0 || u === 1) return new Date(Date.UTC(y, m, d + k * n * (u === 1 ? 7 : 1))).toISOString().slice(0, 10);
    const mm = m + k * n * (u === 3 ? 12 : 1), last = new Date(Date.UTC(y, mm + 1, 0)).getUTCDate();
    return new Date(Date.UTC(y, mm, Math.min(d, last))).toISOString().slice(0, 10); };
  const ST = {ClearedStatus: "pointee", CreatedStatus: "saisie", LockedStatus: "verrouillee", CanceledStatus: "annulee", PlannedStatus: "prevue"};
  const st = s => ST[String(s || "").split(".").pop()] || "saisie";
  const PAL = ["#2F6FED", "#13A38A", "#7B61FF", "#0EA5C6", "#E3579A", "#3BA55C", "#B7791F", "#F2643D", "#5B6B8C", "#E0A100"];
  /* comptes */
  const rawAcc = db.rows("ICAccount").filter(a => a.class === "ICAccount");
  const TY = {CheckingAccount: "courant", CreditCardAccount: "carte", SavingsAccount: "epargne", LoanAccount: "pret", CashAccount: "especes"};
  const schAll = db.rows("ICScheduledTransaction"), schById = Object.fromEntries(schAll.map(s => [s.ID, s]));
  const acc = {}, accDocs = [];
  rawAcc.forEach((a, i) => {
    const type = TY[String(a.type || "").split(".").pop()] || "courant";
    const id = "acc_ic_" + slug2(a.name).slice(0, 20) + "_" + sid(a.ID).slice(0, 4).toLowerCase();
    acc[a.ID] = id;
    accDocs.push({k: "acc", id, name: a.name.trim(), type, emoji: {courant: "💳", carte: "💳", epargne: "🌱", pret: "🏠", especes: "💶"}[type], color: PAL[i % PAL.length], order: i, inTotal: a.includedInTotal !== 0, hidden: !!a.hidden, initial: 0, _ic: a.ID});
  });
  const accType = Object.fromEntries(accDocs.map(d => [d.id, d.type]));
  for (const d of accDocs) {
    if (d.type === "carte") { const l = schById[d._ic + "-CreditCardAccount-LinkedTransaction"]; d.linked = l ? acc[l.account] || null : null; d.debitDay = l ? Number(l.date.slice(8)) : 4; d.closeDay = 0; }
    if (d.type === "pret") { const info = db.rows("ICLoanAccountInfo").find(x => x.account === d._ic), l = schById[d._ic + "-LoanAccount-LinkedTransaction"];
      d.loan = {payment: Math.abs(F(info && info.linkedTransactionAmount)), rate: Math.round(parseFloat((info && info.rate) || 0) * 10000) / 100, ins: 0, from: l ? acc[l.account] || null : null, first: l ? start.slice(0, 8) + l.date.slice(8) : start.slice(0, 8) + "05"}; }
  }
  const CARDS = new Set(accDocs.filter(d => d.type === "carte").map(d => d.id)), LOANS = new Set(accDocs.filter(d => d.type === "pret").map(d => d.id));
  /* catégories */
  const rawCat = db.rows("ICCategory"), catIds = new Set(rawCat.map(c => c.ID)), cat = {}, catDocs = [];
  rawCat.forEach(c => { cat[c.ID] = "cat_ic_" + slug2(c.name).slice(0, 24) + "_" + sid(c.ID).slice(0, 3).toLowerCase(); });
  rawCat.forEach(c => { const col = /^#?[0-9a-f]{6}/i.test(c.color || "") ? "#" + c.color.replace("#", "").slice(0, 6) : PAL[catDocs.length % PAL.length];
    catDocs.push({k: "cat", id: cat[c.ID], name: c.name.trim(), emoji: "🏷️", color: col, type: c.expense && c.income ? "both" : c.income ? "rev" : "dep", parent: catIds.has(c.parent) ? cat[c.parent] : null, order: c.index || 0}); });
  /* opérations */
  const tx = {}; for (const t of db.rows("ICTransaction")) tx[t.ID] = t;
  const sp = {}, bytx = {};
  for (const s of db.rows("ICTransactionSplit").sort((a, b) => (a.index || 0) - (b.index || 0))) { sp[s.ID] = s; (bytx[s.transaction] = bytx[s.transaction] || []).push(s); }
  /* Opérations dont le montant est porté par l'opération elle-même (« useSumOfSplits » à 0) : iCompta compte ce montant,
     même si la ligne de catégorie est vide. On le reporte sur les lignes (ou on ajoute une ligne pour l'écart). */
  for (const t of Object.values(tx)) {
    if (Number(t.useSumOfSplits) !== 0 || t.amount == null || t.amount === "") continue;
    const total = F(t.amount), l = bytx[t.ID] = bytx[t.ID] || [], known = l.filter(x => x.amount != null && x.amount !== "");
    if (!known.length && l.length) { l[0] = {...l[0], amount: String(total)}; sp[l[0].ID] = l[0]; continue; }
    const diff = Math.round((total - known.reduce((x, y) => x + F(y.amount), 0)) * 100) / 100;
    if (Math.abs(diff) > 0.004) { const x = {ID: t.ID + "#reste", transaction: t.ID, amount: String(diff), index: l.length}; l.push(x); sp[x.ID] = x; }
  }
  const items = Object.fromEntries(db.rows("ICBudgetItem").map(r => [r.ID, r]));
  const bips = Object.fromEntries(db.rows("ICBudgetItemPeriod").map(r => [r.ID, r]));
  const B = Object.fromEntries(db.rows("ICBudget").map(r => [r.ID, r]));
  const bdgId = bid => "bdg_ic_" + slug2(B[bid].name).slice(0, 24) + "_" + sid(bid).slice(0, 3).toLowerCase();
  const bdgOf = bip => { const p = bips[bip], it = p && items[p.item]; return it && B[it.budget] ? bdgId(it.budget) : null; };
  const otherTx = s => { const l = sp[s.linkedSplit]; return l ? tx[l.transaction] : null; };
  const early = new Set();
  for (const s of Object.values(sp)) { const p = bips[s.budgetItemPeriod], t = tx[s.transaction]; if (p && p.startDate >= start && t && t.date < start && !["prevue", "annulee"].includes(st(t.status))) early.add(t.ID); }
  const bal = {};
  const valid = s => s === "pointee" || s === "verrouillee";
  /* débit de carte et mensualité de prêt du mois : toujours repris, même validés (Pécule en a besoin pour ses calculs) */
  const isCL = t => { const a = acc[t.account]; if (CARDS.has(a) || LOANS.has(a)) return (bytx[t.ID] || []).some(x => otherTx(x));
    return (bytx[t.ID] || []).some(x => { const o = otherTx(x); return o && (CARDS.has(acc[o.account]) || LOANS.has(acc[o.account])); }); };
  const structural = t => onlyPending && t.date >= start && isCL(t);
  for (const t of Object.values(tx)) { const a = acc[t.account]; if (!a) continue; const s = st(t.status);
    if (onlyPending ? (!valid(s) || structural(t)) : (t.date >= start || early.has(t.ID) || !valid(s))) continue;
    bal[a] = Math.round(((bal[a] || 0) + (bytx[t.ID] || []).reduce((x, y) => x + F(y.amount), 0)) * 100) / 100; }
  const mkSplits = t => { const res = [];
    for (const s of bytx[t.ID] || []) { const o = {amount: F(s.amount)}; const ot = otherTx(s);
      if (ot && acc[ot.account]) o.to = acc[ot.account];
      o.cat = cat[s.category] || null; if (s.comment) o.memo = s.comment;
      const b = bdgOf(s.budgetItemPeriod); if (b) o.bdg = b;
      if (s.refund || (b && o.amount > 0 && !o.to)) o.refund = true;
      const p = bips[s.budgetItemPeriod], it = p && items[p.item];
      if (b && it && it.durationUnit === 2) { const dm = (Number(p.startDate.slice(0, 4)) - Number(t.date.slice(0, 4))) * 12 + Number(p.startDate.slice(5, 7)) - Number(t.date.slice(5, 7)); if (dm) o.bm = dm; }
      if (!o.amount && !o.to) continue; res.push(o); }
    return res; };
  const used = new Set(), outTx = [];
  const BUDPROJ = /\(.*\d\d\/\d\d\/\d{4} - \d\d\/\d\d\/\d{4}\)/;
  const planNow = t => t.date <= end && !BUDPROJ.test(t.name) && !isCL(t);
  const keep = t => { const s = st(t.status); if (s === "annulee") return false; if (s === "prevue") return planNow(t); return onlyPending ? (!valid(s) || structural(t)) : (t.date >= start || early.has(t.ID) || !valid(s)); };
  const list = Object.values(tx).filter(t => acc[t.account] && keep(t)).sort((a, b) => (a.date + a.ID).localeCompare(b.date + b.ID));
  for (const t of list) {
    if (used.has(t.ID)) continue;
    const a = acc[t.account], splits = mkSplits(t);
    const others = new Set((bytx[t.ID] || []).map(otherTx).filter(Boolean).map(x => x.ID));
    const oAcc = new Set([...others].map(x => acc[tx[x].account]).filter(Boolean));
    const touchCL = [...oAcc].some(x => CARDS.has(x) || LOANS.has(x));
    if ((CARDS.has(a) || LOANS.has(a)) && others.size) continue;
    if (others.size && splits.reduce((x, y) => x + y.amount, 0) > 0 && !touchCL && [...others].some(x => !used.has(x) && keep(tx[x]))) continue;
    others.forEach(x => used.add(x)); used.add(t.ID);
    const s = st(t.status) === "prevue" ? "saisie" : st(t.status);
    const d = {k: "tx", id: "tx_ic_" + sid(t.ID).toLowerCase(), account: a, date: t.date, name: t.name.trim(), amount: Math.round(splits.reduce((x, y) => x + y.amount, 0) * 100) / 100, splits, st: s, pay: others.size ? "virement" : "cb", payee: null, project: null, comment: "Importé d'iCompta"};
    if (others.size) d.st2 = (x => x === "prevue" ? "saisie" : x)(st(tx[[...others][0]].status));
    const card = [...oAcc].find(x => CARDS.has(x)), loan = [...oAcc].find(x => LOANS.has(x));
    if (card) { d.splits = d.splits.map(x => { const y = {...x}; delete y.cat; delete y.bdg; delete y.bm; delete y.refund; return y; }); d.id = `tx_card_${card}_${ymOf(t.date)}`; d.kind = "card"; d.card = card; d.cut = new Date(Date.UTC(+t.date.slice(0, 4), +t.date.slice(5, 7) - 1, 0)).toISOString().slice(0, 10); d.pay = "prelevement"; }
    if (loan) { d.id = `tx_loan_${loan}_${ymOf(t.date)}`; d.kind = "loan"; d.loanId = loan; d.pay = "prelevement"; }
    outTx.push(d);
  }
  /* opérations prévues ponctuelles (hors échéancier et hors projections de budget) */
  for (const t of Object.values(tx).sort((a, b) => a.date.localeCompare(b.date))) {
    if (st(t.status) !== "prevue" || t.scheduledTransaction || !acc[t.account] || used.has(t.ID) || isCL(t)) continue;
    if (BUDPROJ.test(t.name)) continue;
    const splits = mkSplits(t), others = new Set((bytx[t.ID] || []).map(otherTx).filter(Boolean).map(x => x.ID));
    others.forEach(x => used.add(x)); used.add(t.ID);
    const d = {k: "tx", id: "tx_ic_" + sid(t.ID).toLowerCase(), account: acc[t.account], date: t.date, name: t.name.trim(), amount: Math.round(splits.reduce((x, y) => x + y.amount, 0) * 100) / 100, splits, st: "prevue", pay: others.size ? "virement" : "cb", payee: null, project: null, comment: "Importé d'iCompta"};
    if (others.size) d.st2 = "prevue"; outTx.push(d);
  }
  /* échéancier */
  const ssp = {}, byS = {};
  for (const s of db.rows("ICScheduledTransactionSplit").sort((a, b) => (a.index || 0) - (b.index || 0))) { ssp[s.ID] = s; (byS[s.transaction] = byS[s.transaction] || []).push(s); }
  /* Échéances dont le montant est porté par l'échéance elle-même (« useSumOfSplits » à 0, lignes de catégorie vides) : même règle que pour les opérations */
  for (const s of db.rows("ICScheduledTransaction")) {
    if (Number(s.useSumOfSplits) !== 0 || s.amount == null || s.amount === "") continue;
    const total = F(s.amount), l = byS[s.ID] = byS[s.ID] || [], known = l.filter(x => x.amount != null && x.amount !== "");
    if (!known.length) { if (l.length) { l[0] = {...l[0], amount: String(total)}; ssp[l[0].ID] = l[0]; } else { const x = {ID: s.ID + "#montant", transaction: s.ID, amount: String(total), index: 0}; l.push(x); ssp[x.ID] = x; } continue; }
    const diff = Math.round((total - known.reduce((x, y) => x + F(y.amount), 0)) * 100) / 100;
    if (Math.abs(diff) > 0.004) { const x = {ID: s.ID + "#reste", transaction: s.ID, amount: String(diff), index: l.length}; l.push(x); ssp[x.ID] = x; }
  }
  const plan = {}, done = {};
  for (const t of Object.values(tx)) if (t.scheduledTransaction) { if (st(t.status) === "prevue") (plan[t.scheduledTransaction] = plan[t.scheduledTransaction] || []).push(t); else done[t.scheduledTransaction] = (done[t.scheduledTransaction] || 0) + 1; }
  Object.values(plan).forEach(v => v.sort((a, b) => a.date.localeCompare(b.date)));
  const outSch = [], usedS = new Set(), U = {0: "d", 1: "w", 2: "m", 3: "y"}; /* unités iCompta : 0 jour, 1 semaine, 2 mois, 3 an */
  for (const s of schAll) {
    if (usedS.has(s.ID) || !acc[s.account] || /-(CreditCardAccount|LoanAccount)-/.test(s.ID)) continue;
    if (!s.date) continue;
    const a = acc[s.account];
    if ((CARDS.has(a) || LOANS.has(a)) && (byS[s.ID] || []).some(x => ssp[x.linkedSplit])) continue;
    const links = (byS[s.ID] || []).map(x => [x, ssp[x.linkedSplit]]).filter(([, l]) => l && schById[l.transaction] && acc[schById[l.transaction].account]);
    const oAcc = new Set(links.map(([, l]) => acc[schById[l.transaction].account]));
    if ([...oAcc].some(x => CARDS.has(x) || LOANS.has(x))) continue;
    /* première occurrence après le mois en cours (celles du mois sont reprises comme opérations) ;
       si iCompta n'a pas encore créé une occurrence du mois, on repart d'elle */
    const fn = Number(s.frequency) || 1, fu = s.frequencyUnit == null || s.frequencyUnit === "" || isNaN(Number(s.frequencyUnit)) ? 2 : Number(s.frequencyUnit), nb = Number(s.numberOfOccurrences) || 0;
    let k = 0; while (k < 100000 && occDate(s.date, k, fn, fu) <= end) k++;
    const gen = s.nextOccurrence == null || s.nextOccurrence === "" ? null : Number(s.nextOccurrence);
    if (gen != null && gen < k) k = gen;
    if (nb && k >= nb) continue;
    const nextDate = occDate(s.date, k, fn, fu);
    const total = (byS[s.ID] || []).reduce((x, y) => x + F(y.amount), 0);
    if (links.length) { const os = links[0][1].transaction; if (total > 0 && !usedS.has(os)) continue; usedS.add(os); }
    usedS.add(s.ID);
    const pl = plan[s.ID] || [], nxt = pl.find(x => x.date > end) || pl[0], occ = nxt ? bytx[nxt.ID] || [] : [];
    const splits = (byS[s.ID] || []).map((x, i) => { const o = {amount: F(x.amount), cat: cat[x.category] || null}; const l = ssp[x.linkedSplit];
      if (l && schById[l.transaction] && acc[schById[l.transaction].account]) o.to = acc[schById[l.transaction].account];
      if (x.comment) o.memo = x.comment; if (x.refund) o.refund = true; const b = occ[i] && bdgOf(occ[i].budgetItemPeriod); if (b) o.bdg = b; return o; });
    const u = U[s.frequencyUnit] || "m";
    const d = {k: "sch", id: "sch_ic_" + sid(s.ID).toLowerCase(), account: a, name: s.name.trim(), amount: Math.round(splits.reduce((x, y) => x + y.amount, 0) * 100) / 100, splits,
      freq: {n: fn, u}, next: nextDate, anchor: Number(s.date.slice(8, 10)), start: occDate(s.date, 0, fn, fu), left: nb ? nb - k : null, end: null, paused: false, auto: false,
      pay: links.length ? "virement" : "prelevement", payee: null, project: null, comment: "Importé d'iCompta", skips: []};
    /* montants modifiés à la main sur une occurrence future déjà créée par iCompta */
    const ov = {};
    for (const o of pl.filter(x => x.date > end).slice(0, 24)) { if (o.account !== s.account) continue; const os = mkSplits(o), tot = Math.round(os.reduce((x, y) => x + y.amount, 0) * 100) / 100;
      if (Math.abs(tot - d.amount) > 0.004) ov[o.date] = {date: o.date, amount: tot, name: o.name.trim(), account: a, splits: os}; }
    if (Object.keys(ov).length) d.ov = ov;
    outSch.push(d);
  }
  /* budgets : ce qui est déjà validé sur la période en cours, par ligne de budget */
  const usedB = {};
  if (onlyPending) for (const sx of Object.values(sp)) { const p = bips[sx.budgetItemPeriod], t = tx[sx.transaction]; if (!p || !t || !valid(st(t.status))) continue;
    if (!(p.startDate <= now && (!p.endDate || p.endDate >= now))) continue;
    const u = usedB[p.item] || (usedB[p.item] = {ps: p.startDate.slice(0, 10), v: 0}); u.v = Math.round((u.v + F(sx.amount)) * 100) / 100; }
  const outB = [], outL = []; let bi = 0;
  for (const b of Object.values(B).filter(b => b.class === "ICBudget").sort((x, y) => (x.parent || "").localeCompare(y.parent || "") || (x.index || 0) - (y.index || 0))) {
    const its = Object.values(items).filter(it => it.budget === b.ID);
    let accs = [], rem = []; try { accs = JSON.parse(b.accounts || "[]").map(x => acc[x]).filter(x => x && !CARDS.has(x)); rem = JSON.parse(b.remainingTransactionsAccounts || "[]").map(x => acc[x]).filter(Boolean); } catch {}
    const id = bdgId(b.ID);
    outB.push({k: "bdg", id, name: b.name.trim(), accounts: accs, color: PAL[bi % PAL.length], emoji: "🎯", hidden: !!b.hidden, order: bi++, noCards: false, remaining: true, remAcc: rem[0] || null, start: its.length ? its.map(x => x.startDate).sort()[0] : start, end: null});
    for (const it of its) { const l = {k: "bud", id: "bud_ic_" + sid(it.ID).toLowerCase(), budget: id, cat: cat[it.category] || null, amount: Math.abs(F(it.amount)), income: !!it.income, start: it.startDate, end: it.endDate || null, dur: {n: it.duration || 1, u: U[it.durationUnit] || "m"}, carry: false, hist: []};
      /* Seulement les opérations en cours : l'enveloppe de la période en cours est réduite de ce qui est déjà validé dans iCompta */
      const c = usedB[it.ID]; if (onlyPending && c && !l.income) l.ov = {[c.ps]: Math.max(0, Math.round((l.amount + c.v) * 100) / 100)};
      outL.push(l); }
  }
  const shown = {};
  for (const d of accDocs) { d.initial = bal[d.id] || 0; delete d._ic; shown[d.id] = d.initial; }
  for (const t of outTx) { if (valid(t.st)) shown[t.account] = (shown[t.account] || 0) + t.amount;
    for (const x of t.splits || []) if (x.to && shown[x.to] != null && valid(t.st2 || t.st)) shown[x.to] -= x.amount; }
  return {start, shown: Object.fromEntries(Object.entries(shown).map(([k, v]) => [k, Math.round(v * 100) / 100])), acc: accDocs, cat: catDocs, tx: outTx, sch: outSch, bdg: outB, bud: outL,
    counts: {acc: accDocs.length, cat: catDocs.length, tx: outTx.length, sch: outSch.length, bdg: outB.length}};
}

function obCatDocs() {
  const docs = [];
  OB_CATS.forEach(([n, e, c, t, ch], i) => { const pid = "cat_" + slug(n); docs.push({k: "cat", id: pid, name: n, emoji: e, color: c, type: t, order: i, parent: null}); ch.forEach((x, j) => docs.push({k: "cat", id: "cat_" + slug(x), name: x, parent: pid, type: t, order: j})); });
  return docs;
}
/* Écran d'import iCompta : choisir le fichier, cocher ce qu'on reprend, importer */
function IcImport({close}) {
  const [r, setR] = useState(null), [err, setErr] = useState(null), [busy, setBusy] = useState(null), [fname, setFname] = useState("");
  const [opt, setOpt] = useState({sch: true, cat: true, bdg: true, pend: true}), [joint, setJoint] = useState([]);
  const [dbf, setDbf] = useState(null);
  useEffect(() => { if (dbf) { try { setR(icompta2pecule(dbf, today(), opt.pend)); } catch (x) { setErr(x && x.message ? x.message : "Lecture impossible."); } } }, [dbf, opt.pend]);
  const had = Object.keys(A().acc).length > 0;
  const pick = async e => { const f = e.target.files && e.target.files[0]; if (!f) return; setErr(null); setR(null); setFname(f.name); setBusy("lecture");
    try { const buf = await f.arrayBuffer(); const db = sqliteOpen(buf); if (!db.has("ICTransaction") || !db.has("ICAccount")) throw new Error("Ce fichier n'a pas la structure d'une base iCompta."); setDbf(db); }
    catch (x) { setErr(x && x.message ? x.message : "Lecture impossible."); } setBusy(null); };
  const run = async () => {
    const ops = [];
    if (had) makeCopy("op", {why: "import"});
    if (had) for (const k of ["acc", "tx", "sch", "bdg", "bud", "cat"]) for (const o of Object.values(A()[k] || {})) ops.push(["del", o]);
    const strip = sp => sp.map(x => { const y = {...x}; if (!opt.cat) delete y.cat; if (!opt.bdg) { delete y.bdg; delete y.bm; } return y; });
    const fixTx = o => ({...o, splits: strip(o.splits || []), ...(o.ov ? {ov: Object.fromEntries(Object.entries(o.ov).map(([k, v]) => [k, {...v, splits: strip(v.splits || [])}]))} : {})});
    for (const d of r.acc) ops.push(["put", {...d, joint: d.type === "courant" && joint.includes(d.id)}]);
    for (const d of opt.cat ? r.cat : obCatDocs()) ops.push(["put", d]);
    if (opt.bdg) for (const d of [...r.bdg, ...r.bud]) ops.push(["put", d]);
    if (opt.sch) for (const d of r.sch) ops.push(["put", fixTx(d)]);
    for (const d of r.tx) ops.push(["put", fixTx(d)]);
    setBusy([0, ops.length + 1]);
    await Store.bulk(ops, (i, n) => setBusy([i, n + 1]));
    await Store.put({...S(), k: "set", id: "set_main", start: r.start, cashCards: true, created: S().created || today(), jointMig: true, halfJoint: null, halfOk: false});
    toast("Import iCompta terminé"); close();
  };
  const Opt = ({k, label, n, hint}) => html`<button class=${"wbig" + (opt[k] ? " on" : "")} role="switch" aria-checked=${opt[k]} onClick=${() => setOpt(o => ({...o, [k]: !o[k]}))}><span class="grow"><span style="display:block">${label} · ${n}</span><span style="display:block;font-size:12px;font-weight:500;color:var(--muted)">${hint}</span></span><span class=${"wsw" + (opt[k] ? " on" : "")}><i></i></span></button>`;
  const TY = {courant: "Compte", carte: "Carte à débit différé", epargne: "Épargne", pret: "Prêt", especes: "Espèces"};
  return html`<div class="wiz" role="dialog" aria-modal="true" aria-label="Importer depuis iCompta"><div class="wiz-in">
    <div style="display:flex;align-items:center;justify-content:space-between"><button class="ibtn" style="border-radius:20px;box-shadow:none;background:var(--bg)" aria-label="Fermer" onClick=${close}><${Ic} n="x" /></button><span></span></div>
    <div><div class="wiz-k">iCompta</div><h2 class="wiz-q">Importer ta base iCompta</h2></div>
    ${!r && html`<p class="muted" style="font-size:15px;line-height:1.5;margin:0">Choisis le fichier <b>.cdb</b> de ta base iCompta (par exemple « COMPTABILITE.cdb »), depuis Fichiers ou iCloud Drive. Il est lu sur ton appareil : il n'est envoyé nulle part.</p>
      <label class="wgo" style="display:flex;align-items:center;justify-content:center;cursor:pointer">${busy === "lecture" ? "Lecture du fichier…" : "Choisir le fichier iCompta"}<input type="file" style="display:none" onChange=${pick} /></label>
      ${err && html`<div class="banner" role="alert" style="border-color:var(--neg)"><span class="grow"><b>Impossible de lire ce fichier.</b><br />${err}</span></div>`}
      <div class="help">Pécule reprend tes comptes et leurs soldes validés, puis tu choisis : les opérations créées et prévues seulement, ou aussi les validées du mois ; l'échéancier, les catégories et les budgets. Ce qui est validé reste dans iCompta, résumé dans le solde.</div>`}
    ${r && !Array.isArray(busy) && html`
      <div class="card" style="padding:4px 16px;background:var(--bg);box-shadow:none;flex:none">
        <div class="fgh" style="padding:12px 0 4px">${fname} · ${r.acc.length} comptes</div>
        ${r.acc.map(a => html`<div style="display:flex;justify-content:space-between;gap:10px;padding:10px 0;border-top:1px solid var(--line);font-size:14px"><span><b>${a.name}</b><span class="muted"> · ${TY[a.type]}${a.linked ? " → " + (r.acc.find(x => x.id === a.linked) || {}).name : ""}</span></span><span style="font-weight:600;white-space:nowrap">${fmt(r.shown && r.shown[a.id] != null ? r.shown[a.id] : a.initial)}</span></div>`)}
      </div>
      ${r.acc.some(a => a.type === "courant") && html`<div style="display:flex;flex-direction:column;gap:8px;flex:none"><div class="fgh" style="padding:4px 0 0" id="ic-joint">Un de ces comptes est-il un compte joint ?</div>
        <div class="chips" role="group" aria-labelledby="ic-joint"><button type="button" class=${"chip" + (!joint.length ? " on" : "")} aria-pressed=${!joint.length ? "true" : "false"} onClick=${() => setJoint([])}>Aucun</button>${r.acc.filter(a => a.type === "courant").map(a => html`<button type="button" class=${"chip" + (joint.includes(a.id) ? " on" : "")} aria-pressed=${joint.includes(a.id) ? "true" : "false"} onClick=${() => setJoint(l => l.includes(a.id) ? l.filter(x => x !== a.id) : [...l, a.id])}>${a.name}</button>`)}</div>
        <div class="help" style="margin:0">Partagé avec une autre personne : Pécule proposera le remboursement 50/50 sur ce compte et ses cartes. Modifiable ensuite dans la fiche du compte.</div></div>`}
      <div class="help">Soldes validés à aujourd'hui. ${opt.pend ? r.tx.length + " opérations reprises : les créées, plus le débit des cartes et la mensualité du prêt du mois." : r.tx.length + " opérations reprises : tout le mois en cours et celles non validées."}</div>
      <div style="display:flex;flex-direction:column;gap:10px">
        <${Opt} k="pend" label="Seulement les opérations créées et prévues" n=${r.tx.length} hint=${opt.pend ? "Les validées restent dans iCompta ; les budgets du mois partent de ce qu'il te reste" : "Reprend aussi les opérations validées du mois en cours"} />
        <${Opt} k="sch" label="Échéancier (opérations prévues)" n=${r.sch.length} hint="Conseillé : sans lui, les prévisions sont vides" />
        <${Opt} k="cat" label="Catégories" n=${r.cat.length} hint="Sinon, Pécule propose ses catégories de base" />
        <${Opt} k="bdg" label="Budgets" n=${r.bdg.length} hint="Avec leurs montants et périodes" />
      </div>
      ${had && html`<div class="banner" role="alert"><span class="grow">Cet import <b>remplace</b> les comptes et opérations déjà dans Pécule. Pense à télécharger une sauvegarde avant.</span></div>`}
      <div class="help">À compléter ensuite à la main si besoin : le détail d'un prêt (assurance).</div>
      <div style="display:flex;gap:10px"><label class="btn" style="flex:1;display:flex;align-items:center;justify-content:center;cursor:pointer">Autre fichier<input type="file" style="display:none" onChange=${pick} /></label><button class="wgo" style="flex:2" onClick=${run}>Importer</button></div>`}
    ${Array.isArray(busy) && html`<div style="flex:1;display:flex;flex-direction:column;justify-content:center;gap:12px;text-align:center"><b>Import en cours… ne ferme pas l'app</b><div style="height:8px;border-radius:4px;background:var(--line);overflow:hidden"><div style=${`height:8px;background:var(--accent);width:${Math.round(busy[0] / busy[1] * 100)}%`}></div></div><span class="muted">${busy[0]} / ${busy[1]}</span></div>`}
  </div></div>`;
}

const OB_CATS = [
  ["alimentation", "🛒", "#F2643D", "dep", ["courses", "restaurants", "cantine"]],
  ["logement", "🏠", "#2F6FED", "dep", ["loyer", "électricité", "internet & mobile", "assurance habitation", "équipement & travaux"]],
  ["transport", "🚲", "#13A38A", "dep", ["transports en commun", "vélo", "carburant", "train & avion", "parking & péage"]],
  ["santé", "🩺", "#E3579A", "dep", ["mutuelle", "médecin", "pharmacie", "optique & dentaire"]],
  ["enfants", "🧸", "#F0A52E", "dep", ["école", "garde & périscolaire", "activités enfants", "vêtements enfants"]],
  ["loisirs", "🎈", "#7B61FF", "dep", ["sorties", "sport & yoga", "abonnements", "culture & presse", "vacances"]],
  ["shopping", "🛍️", "#D2486E", "dep", ["vêtements", "high-tech", "maison & déco"]],
  ["finances", "🏦", "#5B6B8C", "dep", ["intérêts d'emprunt", "assurance emprunt", "frais bancaires", "impôts"]],
  ["cadeaux", "🎁", "#E8604C", "dep", []],
  ["cash", "💵", "#3BA55C", "dep", []],
  ["extra", "✨", "#7B61FF", "dep", []],
  ["divers", "✳️", "#8A93AD", "dep", []],
  ["revenus", "💶", "#12895A", "rev", ["salaire", "pension", "sous-location", "remboursements", "allocations", "autres revenus"]],
];
const OB_ACCS = [
  {key: "cc", name: "Compte courant", type: "courant", emoji: "💳", color: "#2F6FED"},
  {key: "cj", name: "Compte Joint", type: "courant", emoji: "🏡", color: "#13A38A"},
  {key: "c1", name: "Carte à débit différé", type: "carte", emoji: "💳", color: "#7B61FF", debitDay: 4, linked: "cc"},
  {key: "ld", name: "Livret", type: "epargne", emoji: "🌱", color: "#3BA55C", rate: ""},
  {key: "pi", name: "Prêt immobilier", type: "pret", emoji: "🏠", color: "#B7791F", loan: {payment: "", rate: "", ins: "", from: "cc", day: 5}},
];
function Onboarding() {
  const [stepN, setStep] = useState(0);
  const [start, setStart] = useState(ym(today()) + "-01");
  const [accs, setAccs] = useState(() => OB_ACCS.map(a => ({...a, bal: "", neg: false})));
  const [off, setOff] = useState(new Set());
  const [busy, setBusy] = useState(null), [imp, setImp] = useState(false);
  const ref = dayShort(addDays(start, -1));
  const upd = (i, k, v) => setAccs(l => l.map((a, j) => j === i ? {...a, [k]: v} : a));
  const updL = (i, k, v) => setAccs(l => l.map((a, j) => j === i ? {...a, loan: {...a.loan, [k]: v}} : a));
  const missing = accs.filter(a => a.bal === "" || isNaN(calc(a.bal)));
  const create = async () => {
    const docs = [];
    docs.push({k: "set", id: "set_main", start, cashCards: true, created: today()});
    OB_CATS.forEach(([n, e, c, t, ch], i) => { const pid = "cat_" + slug(n); docs.push({k: "cat", id: pid, name: n, emoji: e, color: c, type: t, order: i, parent: null}); ch.forEach((x, j) => { if (!off.has(x)) docs.push({k: "cat", id: "cat_" + slug(x), name: x, parent: pid, type: t, order: j}); }); });
    accs.forEach((a, i) => {
      const v = calc(a.bal) || 0;
      const d = {k: "acc", id: "acc_" + a.key + "_" + Math.random().toString(36).slice(2, 5), name: a.name, type: a.type, emoji: a.emoji, color: a.color, order: i, inTotal: true, initial: r2(a.type === "carte" || a.type === "pret" ? -Math.abs(v) : a.neg ? -Math.abs(v) : v)};
      a._id = d.id; docs.push(d);
    });
    for (const d of docs) if (d.k === "acc") { const a = accs.find(x => x._id === d.id);
      if (a.type === "carte") { d.debitDay = Number(a.debitDay) || 4; d.linked = accs.find(x => x.key === a.linked)?._id || null; }
      if (a.type === "epargne" && a.rate) d.rate = calc(a.rate) || null;
      if (a.type === "pret") d.loan = {payment: calc(a.loan.payment) || 0, rate: calc(a.loan.rate) || 0, ins: calc(a.loan.ins) || 0, from: accs.find(x => x.key === a.loan.from)?._id, first: `${ym(start)}-${pad(Number(a.loan.day) || 5)}`};
    }
    const setDoc = docs.shift();
    setBusy([0, docs.length + 1]);
    await Store.bulk(docs.map(d => ["put", d]), (i, n) => setBusy([i, n + 1]));
    await Store.put(setDoc);
  };
  const others = accs.filter(a => a.type === "courant" || a.type === "especes");
  return html`<div class="ob">
    <div class="steps">${[0, 1, 2, 3].map(i => html`<i class=${i <= stepN ? "on" : ""}></i>`)}</div>
    ${stepN === 0 && html`
      <h1>Bienvenue dans Pécule</h1>
      <p class="lead">Tes comptes comme dans iCompta, en plus léger. On prépare ton départ en trois étapes, tu valides chacune.</p>
      <${Field} label="Date de départ" id="ob-s" help=${"Les soldes à saisir seront ceux du " + ref + " au soir."}><input id="ob-s" type="date" value=${start} onInput=${e => setStart(e.target.value)} /></${Field}>
      ${Store.mode === "local" && html`<div class="banner">Tes données restent sur cet appareil : rien n'est envoyé sur internet. Pense aux sauvegardes mensuelles dans iCloud Drive.</div>`}
      <button class="btn pri" onClick=${() => setStep(1)}>Valider et continuer</button>
      <div class="card" style="padding:16px;display:flex;flex-direction:column;gap:10px;margin-top:6px"><b>Tu utilises iCompta ?</b><span class="muted" style="font-size:14px;line-height:1.45">Reprends directement tes comptes, tes opérations en cours, ton échéancier, tes catégories et tes budgets.</span><button class="btn" onClick=${() => setImp(true)}>Importer depuis iCompta</button></div>
      <div class="card" style="padding:16px;display:flex;flex-direction:column;gap:10px"><b>Tu as déjà une sauvegarde Pécule ?</b><span class="muted" style="font-size:14px;line-height:1.45">Choisis le fichier « pecule-sauvegarde-….json » : tu retrouves tout, comptes, opérations, échéancier, budgets et réglages.</span>
        <label class="btn" style="display:flex;align-items:center;justify-content:center;cursor:pointer">${busy === "rest" ? "Restauration en cours…" : "Restaurer une sauvegarde"}<input type="file" accept=".json,application/json" style="display:none" onChange=${async e => { const f = e.target.files && e.target.files[0]; if (!f) return;
          try { const j = JSON.parse(await f.text()); if (j.app !== "pecule" || !Array.isArray(j.docs)) throw 0; setBusy("rest");
            const docs = j.docs.filter(d => KINDS.includes(d.k)); await Store.bulk(docs.filter(d => d.k !== "set").map(d => ["put", d])); for (const d of docs.filter(d => d.k === "set")) await Store.put(d);
            toast("Sauvegarde restaurée : " + docs.length + " éléments"); } catch { setBusy(null); toast("Ce fichier n'est pas une sauvegarde Pécule"); } }} /></label></div>
      ${imp && html`<${IcImport} close=${() => setImp(false)} />`}`}
    ${stepN === 1 && html`
      <h1>Tes comptes</h1>
      <p class="lead">Saisis les soldes au ${ref}. Tu peux renommer, retirer ou ajouter des comptes.</p>
      ${accs.map((a, i) => html`<div class="acc-ed">
        <div class="hd"><${AccIcon} a=${a} /><input value=${a.name} aria-label="Nom du compte" onInput=${e => upd(i, "name", e.target.value)} /><button class="ibtn plain" aria-label="Retirer ce compte" onClick=${() => setAccs(accs.filter((_, j) => j !== i))}><${Ic} n="x" s=${18} /></button></div>
        <select aria-label="Type" value=${a.type} onChange=${e => upd(i, "type", e.target.value)}>${Object.entries(TYPES).map(([k, l]) => html`<option value=${k}>${l}</option>`)}</select>
        <${Field} label=${a.type === "carte" ? "Encours à débiter" : a.type === "pret" ? "Capital restant dû" : "Solde"} id=${"ob-b" + i}>
          <div style="display:flex;gap:8px">${a.type !== "carte" && a.type !== "pret" && html`<button class="btn sm" style="min-width:52px" aria-label="Changer le signe" onClick=${() => upd(i, "neg", !a.neg)}>${a.neg ? "−" : "+"}</button>`}<input id=${"ob-b" + i} inputmode="decimal" placeholder="0,00" value=${a.bal} onInput=${e => upd(i, "bal", e.target.value)} /></div></${Field}>
        ${a.type === "carte" && html`<div class="grid2"><${Field} label="Débitée sur" id=${"ob-l" + i}><select id=${"ob-l" + i} value=${a.linked || ""} onChange=${e => upd(i, "linked", e.target.value)}>${others.map(o => html`<option value=${o.key}>${o.name}</option>`)}</select></${Field}><${Field} label="Jour du débit" id=${"ob-d" + i}><input id=${"ob-d" + i} type="number" value=${a.debitDay || 4} onInput=${e => upd(i, "debitDay", e.target.value)} /></${Field}></div>`}
        ${a.type === "epargne" && html`<${Field} label="Taux (%)" id=${"ob-r" + i}><input id=${"ob-r" + i} inputmode="decimal" value=${a.rate || ""} onInput=${e => upd(i, "rate", e.target.value)} placeholder="Facultatif" /></${Field}>`}
        ${a.type === "pret" && html`<div class="grid2">
          <${Field} label="Mensualité" id=${"ob-lp" + i}><input id=${"ob-lp" + i} inputmode="decimal" value=${a.loan?.payment} onInput=${e => updL(i, "payment", e.target.value)} /></${Field}>
          <${Field} label="Taux (%)" id=${"ob-lr" + i}><input id=${"ob-lr" + i} inputmode="decimal" value=${a.loan?.rate} onInput=${e => updL(i, "rate", e.target.value)} /></${Field}>
          <${Field} label="Prélevée le" id=${"ob-ld" + i}><input id=${"ob-ld" + i} type="number" value=${a.loan?.day} onInput=${e => updL(i, "day", e.target.value)} /></${Field}>
          <${Field} label="Sur" id=${"ob-lf" + i}><select id=${"ob-lf" + i} value=${a.loan?.from} onChange=${e => updL(i, "from", e.target.value)}>${others.map(o => html`<option value=${o.key}>${o.name}</option>`)}</select></${Field}>
          <${Field} label="Dont assurance / mois" id=${"ob-li" + i}><input id=${"ob-li" + i} inputmode="decimal" placeholder="0,00" value=${a.loan?.ins} onInput=${e => updL(i, "ins", e.target.value)} /></${Field}>
        </div>`}
      </div>`)}
      <button class="btn" onClick=${() => setAccs([...accs, {key: "n" + Date.now().toString(36), name: "Nouveau compte", type: "courant", emoji: "💳", color: COLORS[accs.length % COLORS.length], bal: "", neg: false}])}>+ Ajouter un compte</button>
      ${missing.length > 0 && html`<div class="help">Il manque le solde de : ${missing.map(a => a.name).join(", ")}.</div>`}
      <div class="btns"><button class="btn" onClick=${() => setStep(0)}>Retour</button><button class="btn pri" disabled=${missing.length > 0} onClick=${() => setStep(2)}>Valider les comptes</button></div>`}
    ${stepN === 2 && html`
      <h1>Tes catégories</h1>
      <p class="lead">En minuscules, comme tu les aimes. Touche une sous-catégorie pour la retirer ; tout reste modifiable ensuite.</p>
      ${OB_CATS.map(([n, e, , , ch]) => html`<div class="field"><span class="lb">${e} ${n}</span>${ch.length > 0 && html`<div class="chips">${ch.map(x => html`<button class=${"chip" + (off.has(x) ? " off" : "")} onClick=${() => { const s = new Set(off); s.has(x) ? s.delete(x) : s.add(x); setOff(s); }}>${x}</button>`)}</div>`}</div>`)}
      <div class="btns"><button class="btn" onClick=${() => setStep(1)}>Retour</button><button class="btn pri" onClick=${() => setStep(3)}>Valider les catégories</button></div>`}
    ${stepN === 3 && html`
      <h1>On y est</h1>
      <p class="lead">Vérifie une dernière fois, puis Pécule crée tout ça. Tu saisiras ensuite tes opérations récurrentes dans l'échéancier.</p>
      <div class="card" style="padding:12px 16px">${accs.map(a => html`<div class="kv"><span>${a.emoji} ${a.name}</span><span>${fmt(a.type === "carte" || a.type === "pret" ? -Math.abs(calc(a.bal) || 0) : (a.neg ? -1 : 1) * Math.abs(calc(a.bal) || 0))}</span></div>`)}</div>
      <div class="help">Les débits des cartes le ${accs.find(a => a.type === "carte")?.debitDay || 4} et l'échéance du prêt sont calculés automatiquement.</div>
      <div class="btns"><button class="btn" disabled=${!!busy} onClick=${() => setStep(2)}>Retour</button><button class="btn pri" disabled=${!!busy} onClick=${create}>${busy ? `Création ${busy[0]}/${busy[1]}…` : "Créer mon Pécule"}</button></div>`}
  </div>`;
}

