"use strict";
/* Pécule — Application et lancement.
   Scripts classiques chargés dans l'ordre (defer) : ils partagent leurs déclarations. Voir index.html. */
/* ============ Application ============ */
function SheetHost({s, close}) {
  const p = {...s, close};
  switch (s.type) {
    case "op": return p.kind === "sch" && !p.src && !p.occ && !p.full && !((p.preset?.tx?.splits || []).length > 1) ? html`<${SchWizard} ...${p} />` : html`<${OpSheet} ...${p} />`;
    case "catpick": return html`<${CatPick} ...${p} />`;
    case "acc": return p.id ? html`<${AccSheet} ...${p} />` : html`<${AccWizard} ...${p} />`;
    case "schDetail": return html`<${SchDetail} ...${p} />`;
    case "icImport": return html`<${IcImport} ...${p} />`;
    case "accPick": return html`<${AccPickSheet} ...${p} />`;
    case "half": return html`<${HalfSheet} ...${p} />`;
    case "accActions": return html`<${AccActions} ...${p} />`;
    case "reconcile": return html`<${Reconcile} ...${p} />`;
    case "import": return html`<${ImportSheet} ...${p} />`;
    case "capture": return html`<${CaptureSheet} ...${p} />`;
    case "bdg": return html`<${BdgWizard} ...${p} />`;
    case "bWhat": return html`<${BWhat} ...${p} />`;
    case "bEach": return html`<${BEach} ...${p} />`;
    case "bWhen": return html`<${BWhen} ...${p} />`;
    case "bRest": return html`<${BRest} ...${p} />`;
    case "bWarn": return html`<${BWarn} ...${p} />`;
    case "line": return html`<${LineSheet} ...${p} />`;
    case "amt": return html`<${AmtSheet} ...${p} />`;
    case "menu": return html`<${MenuSheet} ...${p} />`;
    case "news": return html`<${NewsSheet} ...${p} />`;
    case "half50": return html`<${Half50Sheet} ...${p} />`;
    case "regroup": return html`<${RegroupSheet} ...${p} />`;
    case "rest": return html`<${RestSheet} ...${p} />`;
    case "close": return html`<${CloseSheet} ...${p} />`;
    case "due": return html`<${DueSheet} ...${p} />`;
    case "fillAvg": return html`<${FillAvg} ...${p} />`;
    case "bdgFromTx": return html`<${BdgFromTx} ...${p} />`;
    case "choice": return html`<${Choice} ...${p} />`;
    case "bulk": return html`<${BulkSheet} ...${p} />`;
    case "filter": return html`<${FilterSheet} ...${p} />`;
    case "export": return html`<${ExportSheet} ...${p} />`;
    case "cash": return html`<${CashSheet} ...${p} />`;
    case "reset": return html`<${ResetSheet} ...${p} />`;
    case "paste": return html`<${PasteSheet} ...${p} />`;
    case "drafts": return html`<${DraftsSheet} ...${p} />`;
    case "quick": return html`<${QuickSheet} ...${p} />`;
    case "interpret": return html`<${ConfirmSheet} ...${p} />`;
    case "simhyp": return html`<${SimHyp} ...${p} />`;
    case "simedit": return html`<${SimEdit} ...${p} />`;
    case "etsipick": return html`<${EtsiPick} ...${p} />`;
    case "sup": return html`<${SupSheet} ...${p} />`;
    case "simfind": return html`<${SimFind} ...${p} />`;
    case "jointSetup": return html`<${JointSetup} ...${p} />`;
    case "jointTransfer": return html`<${JointTransfer} ...${p} />`;
    case "claudeCat": return html`<${ClaudeCatSheet} ...${p} />`;
    case "schedImport": return html`<${SchedImport} ...${p} />`;
    case "batchMore": return html`<${BatchMore} ...${p} />`;
    case "fuse": return html`<${FuseSheet} ...${p} />`;
    case "rep": return html`<${RepSheet} ...${p} />`;
    case "archive": return html`<${ArchiveSheet} ...${p} />`;
    case "cat": return html`<${CatSheet} ...${p} />`;
    case "rule": return html`<${RuleSheet} ...${p} />`;
    case "per": return html`<${PerSheet} ...${p} />`;
    case "pmv": return html`<${PmvSheet} ...${p} />`;
    case "copy": return html`<${CopySheet} ...${p} />`;
    case "confirm": return html`<${Confirm} ...${p} />`;
    case "today": return html`<${TodaySheet} ...${p} />`;
  }
  return null;
}
function View({v}) {
  switch (v.v) {
    case "prev": return html`<${Previsions} key=${v.id} acc=${v.id} />`;
    case "acc": return html`<${AccountView} id=${v.id} />`;
    case "settings": return html`<${Settings} />`;
    case "sim": return html`<${SimPage} />`;
    case "cats": return html`<${CatsView} />`;
    case "rules": return html`<${RulesView} />`;
    case "people": return html`<${PeopleView} />`;
    case "person": return html`<${PersonView} id=${v.id} />`;
    case "data": return html`<${DataSafetyView} />`;
    case "prefs": return html`<${Prefs} />`;
    case "catTx": return html`<${CatTx} ...${v} />`;
    case "budget": return html`<${BudgetView} id=${v.id} />`;
    case "bdgSet": return html`<${BdgSet} key=${v.id} id=${v.id} />`;
    case "bdgOpt": return html`<${BdgOpt} key=${v.id} id=${v.id} />`;
    case "line": return html`<${LineView} id=${v.id} d=${v.d} />`;
    case "lineTx": return html`<${LineTxView} ...${v} />`;
    case "hidden": return html`<${HiddenAccs} />`;
    case "accList": return html`<${AccListView} />`;
    case "stmts": return html`<${StatementsView} id=${v.id} />`;
    case "allTx": return html`<${AllTx} ...${v} />`;
    case "health": return html`<${HealthView} />`;
    case "hist": return html`<${HistView} />`;
    case "joint": return html`<${JointView} />`;
    case "close": return html`<${MonthClose} k=${v.k} />`;
    case "report": return html`<${ReportView} id=${v.id} />`;
    case "repTx": return html`<${RepTx} ...${v} />`;
    case "repCats": return html`<${RepCatsView} />`;
    case "repMonths": return html`<${RepMonthsView} />`;
    case "repMine": return html`<${RepMineView} />`;
    case "repRanger": return html`<${RepRanger} k=${v.k} />`;
    case "stmt": return html`<${StatementView} ...${v} />`;
  }
  return null;
}
/* Plus de bandeau « Annuler » après une modification (v58) : l'historique reste dans Réglages › Annuler une modification */
function HistView() {
  const [, setN] = useState(0); useEffect(() => { const f = () => setN(n => n + 1); Hist.ls.add(f); return () => Hist.ls.delete(f); }, []);
  const L = Hist.list;
  const when = iso => { const d = new Date(iso); return d.toLocaleDateString("fr-FR", {day: "numeric", month: "short"}) + " à " + d.toLocaleTimeString("fr-FR", {hour: "2-digit", minute: "2-digit"}); };
  return html`<${Top} title="Historique" back /><main class="scr">
    <div class="help" style="padding:0 4px">Tes 40 dernières modifications sur cet appareil. Touche « Annuler » pour revenir en arrière.</div>
    <div class="card">${L.length ? L.map(c => { const ok = Hist.canUndo(c); return html`<div class="row" style="min-height:56px"><span class="grow"><div class="t1" style="white-space:normal">${c.label}</div><div class="t2">${when(c.at)}${ok ? "" : " · modifié depuis"}</div></span>${ok ? html`<button class="btn sm" onClick=${() => Hist.undo(c)}>Annuler</button>` : html`<button class="btn sm" onClick=${() => confirmIt("Annuler quand même ?", "Ces éléments ont été modifiés depuis. Ils reviendront à leur état d'avant cette modification.", "Annuler quand même", () => Hist.undo(c))}>Annuler</button>`}</div>`; }) : html`<div class="empty"><b>Rien pour l'instant</b>Tes ajouts, modifications et suppressions apparaîtront ici.</div>`}</div>
  </main>`;
}
function ToastHost() {
  const [, setN] = useState(0); useEffect(() => { const f = () => setN(n => n + 1); Toasts.ls.add(f); return () => Toasts.ls.delete(f); }, []);
  return html`<div class="toasts" aria-live="polite">${Toasts.list.map(t => html`<div class="toast" key=${t.id}>${t.t}</div>`)}</div>`;
}
function App() {
  const [, setV] = useState(0); useEffect(() => { const u = Store.sub(setV); setV(Store.v); return u; }, []);
  const [tab, setTab] = useState(readHash());
  const [stack, setStack] = useState([]);
  const [sheets, setSheets] = useState([]);
  useEffect(() => { const f = () => { setTab(readHash()); setStack([]); }; addEventListener("hashchange", f); return () => removeEventListener("hashchange", f); }, []);
  NAV.push = v => { setStack(s => [...s, v]); appTop(); };
  NAV.pop = () => setStack(s => s.slice(0, -1));
  NAV.tab = t => { setStack([]); setTab(t); try { history.replaceState(null, "", "#" + t); } catch { location.hash = t; } appTop(); };
  SHEET.open = s => setSheets(x => [...x, {...s, key: uid("sh")}]);
  SHEET.close = () => { setSheets(x => x.slice(0, -1)); resetSoon(); }; /* après une saisie : la page et la barre du bas reprennent leur place */
  const hasSet = !!A().set.set_main;
  if (!NEWS_DONE && (hasSet || Store.ready)) { NEWS_DONE = true; newsBoot(hasSet); }
  { const th = S().theme; const el = document.documentElement; if (th === "light" || th === "dark") { if (el.dataset.theme !== th) el.dataset.theme = th; } else if (el.dataset.theme) delete el.dataset.theme; }
  if (Store.bad) return html`<${Recover} /><${ToastHost} />`;
  if (Store.mode === "error") return html`<div class="ob"><h1>Pécule</h1><p class="lead">Impossible d'accéder à tes données pour le moment. Recharge la page dans un instant.</p></div>`;
  if (!hasSet && !Store.ready) return html`<div class="ob" style="align-items:center;text-align:center;padding-top:30vh"><h1>Pécule</h1><p class="lead">${Store.mode === "slow" ? "Tes données mettent du temps à arriver… vérifie ta connexion." : "Chargement de tes comptes…"}</p></div>`;
  if (!hasSet) return html`<${Onboarding} />${Store.saveErr && html`<${SaveErrBar} />`}<${ToastHost} />`;
  if (S().pin && UNLOCKED !== S().pin) return html`<${LockScreen} onOk=${() => setV(x => x + 1)} />`;
  const top = stack[stack.length - 1];
  const content = top ? html`<${View} v=${top} key=${stack.length} />` : tab === "comptes" ? html`<${Accounts} />` : tab === "echeancier" ? html`<${Schedules} />` : tab === "budgets" ? html`<${Budgets} />` : tab === "analyses" ? html`<${Reports} />` : tab === "prev" ? html`<${Previsions} />` : tab === "mes" ? html`<${AccListView} asTab />` : html`<${Accounts} />`;
  return html`<div class="app">
    ${Store.saveErr && html`<${SaveErrBar} />`}
    ${content}
    <nav class="tabbar" aria-label="Navigation"><div class="tabbar-in"><div class="side side-brand" aria-hidden="true">Pécule</div>${[...TABS.slice(0, 2), null, ...TABS.slice(2), "sep", ...TABS_SIDE].map(x => x === "sep" ? html`<div class="side side-sep"></div>` : x ? (([k, l, ic, side]) => html`<button class=${"tab" + (side ? " side" : "") + (tab === k && !top ? " on" : "")} aria-current=${tab === k && !top ? "page" : null} onClick=${() => NAV.tab(k)}><${Ic} n=${ic} s=${22} />${l}</button>`)(x) : html`<div class="tab-plus" style="position:relative"><button aria-label="Saisir" onClick=${() => SHEET.open({type: "quick", ...(top && top.v === "acc" ? {acc: top.id} : {})})}><${Ic} n="plus" s=${22} w=${2.6} /><span class="plus-l" aria-hidden="true">Saisir</span></button></div>`)}</div></nav>
    ${sheets.map((s, i) => html`<${SheetHost} key=${s.key} s=${s} close=${() => setSheets(x => x.filter(y => y.key !== s.key))} />`)}
    <${ToastHost} />
  </div>`;
}
/* 50/50 (v75) : chaque dépense cochée a ses deux lignes (virement vers le joint, ligne de la partenaire), tenues à jour par halfSync */
let halfT = null;
Store.sub(() => { if (halfT || Store.bad || SIM.view) return; halfT = setTimeout(() => { halfT = null; try { jointMigrate(); halfCatMigrate(); halfSync(); prSync(); } catch (e) { console.error(e); } }, 60); });
/* Haut de l'écran : c'est #app qui défile, pas la page */
function appTop() { const el = document.getElementById("app"); if (el) el.scrollTop = 0; }
/* iOS décale parfois la page quand le clavier se ferme : on la remet en place pour que la barre du bas reste collée en bas */
/* iOS 26 : après la fermeture du clavier (une saisie validée par exemple), la page peut rester décalée ou plus haute que l'écran,
   et la barre du bas est alors coupée. On remet la page en haut et on cale tout ce qui est accroché en bas sur la partie visible (--vvb). */
const typing = () => { const a = document.activeElement; return !!a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName); };
function fitViewport() {
  const vv = window.visualViewport, root = document.documentElement; if (!vv) return;
  const gap = Math.round(window.innerHeight - vv.height - vv.offsetTop);
  const v = typing() || gap > 120 || gap < 1 || Math.abs((vv.scale || 1) - 1) > .01 ? 0 : gap; /* clavier ouvert ou page agrandie : rien ; petit écart sans clavier : la barre remonte d'autant */
  root.style.setProperty("--vvb", (v + .01) + "px"); /* changer la valeur force iOS à replacer la barre */
  requestAnimationFrame(() => root.style.setProperty("--vvb", v + "px"));
}
function resetPage() { if (typing()) return; window.scrollTo(0, 0); document.documentElement.scrollTop = 0; document.body.scrollTop = 0; fitViewport(); }
const resetSoon = () => [60, 300, 700].forEach(t => setTimeout(resetPage, t));
document.addEventListener("focusout", () => setTimeout(() => { if (!typing()) resetSoon(); }, 20));
if (window.visualViewport) { visualViewport.addEventListener("resize", () => { if (!typing()) resetSoon(); }); visualViewport.addEventListener("scroll", () => { if (!typing()) fitViewport(); }); }
window.addEventListener("resize", fitViewport);
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") resetSoon(); });
setTimeout(fitViewport, 400);
render(html`<${App} />`, document.getElementById("app"));
Store.init();
if ("serviceWorker" in navigator) { try { navigator.serviceWorker.register("./sw.js"); } catch {} }
