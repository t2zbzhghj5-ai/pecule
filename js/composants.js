"use strict";
/* Pécule — Icônes, navigation, composants communs, fusion, graphiques.
   Scripts classiques chargés dans l'ordre (defer) : ils partagent leurs déclarations. Voir index.html. */
/* ============ Icônes ============ */
const I = {
  undo: "M9 14 4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11",
  home: "M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z",
  trend: "M3 17l6-6 4 4 8-8M15 7h6v6",
  info: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 11v5M12 8h.01",
  wallet: "M3 7a2 2 0 0 1 2-2h13v4M3 7v11a2 2 0 0 0 2 2h15V9H5a2 2 0 0 1-2-2zm13 7h1.5",
  cal: "M4 6h16v14H4zM4 10h16M9 3v4M15 3v4",
  target: "M12 3a9 9 0 1 0 9 9M12 7a5 5 0 1 0 5 5M12 12l7-7M16 5h3v3",
  chart: "M4 20V11M10 20V5M16 20v-6M3 20h18",
  plus: "M12 5v14M5 12h14",
  back: "M15 5l-7 7 7 7",
  gear: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z",
  search: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4",
  check: "M5 12.5l4.5 4.5L19 7.5",
  copy: "M9 9h11v11H9zM5 15H4V4h11v1",
  up: "M12 19V5M6 11l6-6 6 6",
  card: "M5 5h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM3 10h18M7 15h4",
  down: "M12 5v14M6 13l6 6 6-6",
  chev: "M6 9l6 6 6-6",
  lock: "M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3",
  clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2",
  x: "M6 6l12 12M18 6 6 18",
  trash: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13",
  edit: "M4 20h4L19 9l-4-4L4 16zM14 6l4 4",
  refresh: "M20 11a8 8 0 1 0-2.3 5.7M20 5v6h-6",
  split: "M6 3.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM6 15.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM8 7.5L20 18M8 16.5L20 6",
  swap: "M7 7h13l-4-4M17 17H4l4 4",
  more: "M5 12h.01M12 12h.01M19 12h.01",
  repeat: "M17 2l4 4-4 4M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4M21 13v2a3 3 0 0 1-3 3H3",
  import: "M12 3v12M7 10l5 5 5-5M5 21h14",
  tag: "M20.6 13.4l-7.2 7.2a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8zM7.5 7.5h.01",
  users: "M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM23 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8",
  heart: "M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21.2l8.8-8.8a5.5 5.5 0 0 0 0-7.8z",
  save: "M12 3c4.4 0 8 1.3 8 3s-3.6 3-8 3-8-1.3-8-3 3.6-3 8-3zM4 6v6c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6",
  shield: "M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10zM9 12l2 2 4-4",
  cal: "M8 2v4M16 2v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z",
  magic: "M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9zM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z",
  layers: "M12 3l9 5-9 5-9-5zM3 13l9 5 9-5",
};
const Ic = ({n, s = 22, w = 2}) => html`<svg width=${s} height=${s} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width=${w} stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d=${I[n]} /></svg>`;

/* ============ Navigation ============ */
const NAV = {push(){}, pop(){}, tab(){}};
const VISIBLE = {};
const planHorizon = () => { const t = today(), p = S().planUntil || "m3"; const mm = /^m(\d+)$/.exec(p); if (mm) return eom(ymAdd(ym(t), Number(mm[1]) - 1)); return p === "eom" ? eom(ym(t)) : p === "eoy" ? t.slice(0, 4) + "-12-31" : p === "d90" ? addDays(t, 90) : p === "d30" ? addDays(t, 30) : eom(ymAdd(ym(t), 1)); };
const SHEET = {open(){}, close(){}};
const TABS = [["comptes","Accueil","home"],["budgets","Budgets","target"],["prev","Prévisions","trend"],["mes","Comptes","wallet"]];
const TABS_SIDE = [["echeancier","Échéancier","repeat",1],["analyses","Analyses","chart",1]];
const ROUTES = ["comptes","budgets","prev","mes","echeancier","analyses"];
const readHash = () => { const h = location.hash.slice(1); return ROUTES.includes(h) ? h : "comptes"; };
const openOcc = o => o.kind === "bud" ? NAV.push({v: "line", id: o.line}) : SHEET.open({type: "op", kind: "tx", occ: o});
const confirmIt = (title, text, ok, onOk, danger = true) => SHEET.open({type:"confirm", title, text, ok, onOk, danger});

/* ============ Composants communs ============ */
function Top({title, sub, back, right, left}) {
  return html`<header class="top">
    ${left || (back && html`<button class="ibtn" onClick=${NAV.pop} aria-label="Retour"><${Ic} n="back" /></button>`)}
    <div class="ttl"><h1 style=${back || left ? "font-size:24px" : ""}>${title}</h1>${sub && html`<div class="sub">${sub}</div>`}</div>
    ${right}
  </header>`;
}
function SyncSub() {
  const m = Store.mode;
  const txt = m === "local" ? "Sur cet appareil seulement" : Store.cache ? "Hors ligne, synchro en attente" : "Synchronisé";
  return html`<span class=${"dot" + (m === "local" || Store.cache ? " off" : "")}></span>${txt}`;
}
function Sheet({title, close, right, children, left}) {
  return html`<div class="sheet-back" onClick=${e => e.target === e.currentTarget && close()}>
    <div class="sheet" role="dialog" aria-modal="true" aria-label=${title}>
      <div class="sheet-h"><span class="l">${left !== undefined ? left : html`<button class="link" onClick=${close}>Annuler</button>`}</span><strong>${title}</strong><span class="r">${right || ""}</span></div>
      <div class="sheet-b">${children}</div>
    </div></div>`;
}
const Field = ({label, help, children, id}) => html`<div class="field">${label && html`<label class="lb" for=${id}>${label}</label>`}${children}${help && html`<div class="help">${help}</div>`}</div>`;
const Toggle = ({on, set, label, sub}) => html`<button type="button" class=${"toggle" + (on ? " on" : "")} role="switch" aria-checked=${on ? "true" : "false"} onClick=${() => set(!on)}><span><span class="t1" style="white-space:normal">${label}</span>${sub && html`<div class="t2" style="white-space:normal">${sub}</div>`}</span><span class="sw"></span></button>`;
const Seg = ({opts, v, set, cls = ""}) => html`<div class=${"seg " + cls} role="tablist">${opts.map(([k, l]) => html`<button type="button" role="tab" aria-selected=${v === k ? "true" : "false"} class=${v === k ? "on" : ""} onClick=${() => set(k)}>${l}</button>`)}</div>`;
/* ============ Icônes des catégories (maquette N : pictos au trait, de la couleur de la catégorie) ============ */
const CAT_IC = {
  cart: ["Courses", "M3 4h2.5l2 10.5h10.5l2-7.5H6.2 M7.7 19.5a1.3 1.3 0 1 0 2.6 0a1.3 1.3 0 1 0 -2.6 0 M15.7 19.5a1.3 1.3 0 1 0 2.6 0a1.3 1.3 0 1 0 -2.6 0"],
  coffee: ["Café, restaurant", "M4 8h13v5a6 6 0 0 1-6 6h-1a6 6 0 0 1-6-6z M17 9h1.5a2.5 2.5 0 0 1 0 5H17 M8 2.5v2.5 M12 2.5v2.5"],
  utensils: ["Repas", "M7 3v8 M5 3v4a2 2 0 0 0 4 0V3 M7 11v10 M17 3c-1.7 0-3 2-3 5s1.3 4 3 4v9"],
  home: ["Logement", "M3 11l9-8 9 8 M5 9.5V21h14V9.5 M10 21v-6h4v6"],
  bolt: ["Énergie", "M13 2L4 14h7l-1 8 9-12h-7z"],
  drop: ["Eau", "M12 3c3 4 6 7.5 6 11a6 6 0 0 1-12 0c0-3.5 3-7 6-11z"],
  phone: ["Téléphone, internet", "M7 2h10a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1z M11 18h2"],
  screen: ["Abonnement", "M3 5h18v12H3z M8 21h8 M10 8.5v5l4-2.5z"],
  train: ["Transports", "M6 3h12a2 2 0 0 1 2 2v10a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3V5a2 2 0 0 1 2-2z M4 11h16 M8 21l2-3 M16 21l-2-3"],
  car: ["Voiture", "M5 16v-5l2-5h10l2 5v5 M3 16h18v3H3z M7 19v2 M17 19v2 M5 11h14"],
  bike: ["Vélo", "M5.5 17.5a3.5 3.5 0 1 0 0.01 0z M18.5 17.5a3.5 3.5 0 1 0 0.01 0z M5.5 17.5l4-8h6l3 8 M9.5 9.5L12 17.5h1 M14 6h2.5"],
  plane: ["Avion, voyage", "M10 20l2-6-7-3 1-2 8 1 4-6a1.5 1.5 0 0 1 2.5 1.5L17 12l1 8-2 1-3-7-3 6z"],
  child: ["Enfants", "M10 11a3.2 3.2 0 1 0 0-6.4a3.2 3.2 0 0 0 0 6.4z M4 21c0-3.6 2.7-6.5 6-6.5s6 2.9 6 6.5 M18 3.5a2.2 2.6 0 1 0 0.01 0z M18 8.7v4"],
  person: ["Personne", "M12 11a4 4 0 1 0 0-8a4 4 0 0 0 0 8z M4 21c0-4.4 3.6-8 8-8s8 3.6 8 8"],
  people: ["Famille, allocations", "M9 11a3 3 0 1 0 0-6a3 3 0 0 0 0 6z M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6 M17 11a2.5 2.5 0 1 0 0-5 M16.5 14c2.7.3 4.5 2.6 4.5 5.5"],
  swim: ["Natation", "M2 17c2 1.5 3.5 1.5 5 0s3.5-1.5 5 0 3.5 1.5 5 0 3.5-1.5 5 0 M2 21c2 1.5 3.5 1.5 5 0s3.5-1.5 5 0 3.5 1.5 5 0 3.5-1.5 5 0 M15 9a2.5 2.5 0 1 0 0-5a2.5 2.5 0 0 0 0 5z M6 14l4-5 3 2"],
  sport: ["Sport", "M6 7v10 M18 7v10 M3 10v4 M21 10v4 M6 12h12"],
  grad: ["Études", "M2 9l10-5 10 5-10 5z M6 11v5c3 2.5 9 2.5 12 0v-5 M22 9v6"],
  backpack: ["École", "M6 8a6 6 0 0 1 12 0v12a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1z M9 21v-5h6v5 M9 6V4a3 3 0 0 1 6 0v2"],
  cash: ["Espèces", "M2 7h20v10H2z M12 14.5a2.5 2.5 0 1 0 0-5a2.5 2.5 0 0 0 0 5z M5 10v4 M19 10v4"],
  euro: ["Revenus", "M12 21a9 9 0 1 0 0-18a9 9 0 0 0 0 18z M15.5 8.5a4 4 0 1 0 0 7 M7.5 11h6 M7.5 13.5h6"],
  piggy: ["Épargne", "M5 11a7 6 0 0 1 13-1h2v4h-2a7 6 0 0 1-3 3v3h-3v-2h-2v2H7v-3.5A6 6 0 0 1 5 11z M15 10h.01"],
  sparkles: ["Extra", "M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z M19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z"],
  beach: ["Vacances", "M12 3v2 M4 12a8 8 0 0 1 16 0z M12 12v8 M12 20c0 1 1 1.5 2 1.5"],
  shield: ["Assurance", "M12 3l8 3v6c0 4.5-3.5 8-8 9c-4.5-1-8-4.5-8-9V6z M9 12l2 2 4-4"],
  health: ["Santé", "M9 3h6v6h6v6h-6v6H9v-6H3V9h6z"],
  key: ["Prêt, immobilier", "M8 15a4 4 0 1 0 0-8a4 4 0 0 0 0 8z M11 12h10 M17 12v3 M20 12v2"],
  trend: ["Intérêts, placements", "M3 17l6-6 4 4 8-8 M15 7h6v6"],
  bank: ["Banque", "M3 10h18 M12 3l9 5H3z M5 10v8 M9.5 10v8 M14.5 10v8 M19 10v8 M3 21h18"],
  receipt: ["Impôts, taxes", "M6 2h12v20l-3-2-3 2-3-2-3 2z M9 7h6 M9 11h6 M9 15h4"],
  building: ["Copropriété", "M4 21V5l8-3 8 3v16 M2 21h20 M9 9h1 M14 9h1 M9 13h1 M14 13h1 M10 21v-4h4v4"],
  snow: ["Neige, hiver", "M12 2v20 M3.3 7l17.4 10 M3.3 17l17.4-10 M9.5 3.5L12 5.5l2.5-2 M9.5 20.5L12 18.5l2.5 2"],
  flower: ["Printemps", "M9 8a3 3 0 1 0 6 0a3 3 0 1 0 -6 0 M12 11v10 M12 17c-3 0-5-2-5-4.5 M12 17c3 0 5-2 5-4.5"],
  leaf: ["Automne", "M5 19c0-8 5-14 15-14 0 10-6 15-14 15 M5 19l8-8"],
  tree: ["Noël", "M12 2l5 7h-3l4 6h-3l4 6H5l4-6H6l4-6H7z"],
  cake: ["Anniversaire", "M4 21h16 M5 21v-7h14v7 M5 16c2 1.5 4 1.5 7 0s5-1.5 7 0 M12 14v-4 M12 6.5c-1 1-1 2 0 2.5c1-.5 1-1.5 0-2.5"],
  gift: ["Cadeaux", "M3 9h18v4H3z M5 13v8h14v-8 M12 9v12 M12 9c-2-4-6-4-6-1.5S10 9 12 9z M12 9c2-4 6-4 6-1.5S14 9 12 9z"],
  shirt: ["Vêtements", "M8 3l-5 3 2 4 3-1.5V21h8V8.5L19 10l2-4-5-3c-.5 1.5-2 2.5-4 2.5S8.5 4.5 8 3z"],
  bag: ["Shopping", "M5 8h14l-1 13H6z M9 8V6a3 3 0 0 1 6 0v2"],
  paw: ["Animaux", "M12 14c-3 0-5 2.5-5 4.5 0 1.5 1.5 2.5 3 2l2-.5 2 .5c1.5.5 3-.5 3-2 0-2-2-4.5-5-4.5z M6 10.5a1.5 2 0 1 0 0.01 0z M18 10.5a1.5 2 0 1 0 0.01 0z M9.5 6a1.5 2 0 1 0 0.01 0z M14.5 6a1.5 2 0 1 0 0.01 0z"],
  scissors: ["Coiffeur, beauté", "M6 9a3 3 0 1 0 0-6a3 3 0 0 0 0 6z M6 21a3 3 0 1 0 0-6a3 3 0 0 0 0 6z M8.5 7.5L20 19 M8.5 16.5L20 5"],
  tools: ["Travaux", "M14 7a4 4 0 0 0 5 5l-8.5 8.5a2.1 2.1 0 0 1-3-3z M17 4l3 3"],
  book: ["Culture, presse", "M4 4h6a2 2 0 0 1 2 2v14a2 2 0 0 0-2-2H4z M20 4h-6a2 2 0 0 0-2 2v14a2 2 0 0 1 2-2h6z"],
  ticket: ["Sorties, loisirs", "M3 7h18v3a2 2 0 0 0 0 4v3H3v-3a2 2 0 0 0 0-4z M14 7v10"],
  music: ["Musique", "M9 18V5l11-2v13 M6 21a3 3 0 1 0 0-6a3 3 0 0 0 0 6z M17 19a3 3 0 1 0 0-6a3 3 0 0 0 0 6z"],
  heart: ["Dons", "M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.5-7 10-7 10z"],
  swap: ["Virements", "M4 8h14l-3-3 M20 16H6l3 3"],
  dots: ["Divers", "M5 12a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0 -3 0 M10.5 12a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0 -3 0 M16 12a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0 -3 0"],
  tag: ["Étiquette", "M3 12V4a1 1 0 0 1 1-1h8l9 9-9 9z M8 8h.01"],
};
const CAT_NONE = "M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6V14 M12 17.5h.01";
const CAT_GUESS = [
  [/interet/, "trend"], [/assurance|prevoyance/, "shield"], [/pret|credit|emprunt|immobilier|capital|hypotheque/, "key"],
  [/courses|alimentation|supermarche|marche|epicerie|monoprix|carrefour|leclerc|franprix/, "cart"], [/cantine|repas|dejeuner/, "utensils"],
  [/restau|resto|cafe|\bbar\b|brasserie|boulangerie/, "coffee"], [/vetement|habillement/, "shirt"], [/periscolaire|enfant|garde|creche|nounou|bebe/, "child"],
  [/natation|piscine/, "swim"], [/\bsport|yoga|\bgym|fitness|\bclub\b|\bdanse/, "sport"], [/etude|universite|formation|\bfac\b/, "grad"], [/scolarit|ecole|fourniture|rentree|college|lycee/, "backpack"],
  [/energie|electricit|\bgaz\b|\bedf\b|engie/, "bolt"], [/\beau\b/, "drop"], [/internet|mobile|telephone|\btel\b|sosh|\bbox\b|forfait|high.?tech/, "phone"],
  [/abonnement|streaming|netflix|spotify|\btele\b|\btv\b/, "screen"], [/avion|\bvols?\b/, "plane"], [/transport|train|sncf|navigo|metro|\bbus\b|ratp/, "train"],
  [/voiture|carburant|essence|parking|peage|\bauto\b|garage/, "car"], [/velo/, "bike"], [/\bhiver\b|\bski\b|neige/, "snow"], [/printemps|paques/, "flower"], [/automne|toussaint/, "leaf"], [/vacance|voyage|sejour|hotel|\bete\b|week.?end/, "beach"],
  [/loyer|logement|habitation|maison|appart|sous.?location|charges/, "home"], [/appel de fonds|copro|syndic/, "building"],
  [/cash|retrait|espece|liquide/, "cash"], [/salaire|revenu|paie|indemnit|chomage|pension|retraite|\bprime/, "euro"], [/epargne|livret|ldds|economie/, "piggy"],
  [/\bcaf\b|allocation|famille/, "people"], [/sante|medecin|pharmacie|mutuelle|optique|dentaire|docteur|kine|hopital/, "health"],
  [/frais bancaire|banque|cotisation|agios/, "bank"], [/impot|taxe|fonciere|amende/, "receipt"], [/noel/, "tree"], [/anniversaire/, "cake"], [/cadeau/, "gift"],
  [/shopping|achat|amazon|deco/, "bag"], [/animal|animaux|\bchat\b|chien|veto/, "paw"], [/coiff|beaute|esthetique/, "scissors"], [/travaux|bricolage|equipement|reparation/, "tools"],
  [/culture|presse|livre|journal|lecture|abonnement presse/, "book"], [/cinema|spectacle|concert|sortie|loisir/, "ticket"], [/musique/, "music"],
  [/\bdons?\b|solidarit|association|caritati/, "heart"], [/virement|transfert/, "swap"], [/extra|plaisir/, "sparkles"], [/divers|autre/, "dots"],
];
const guessIc = name => { const n = normN(name); for (const [re, k] of CAT_GUESS) if (re.test(n)) return k; return null; };
const catIc = id => { const c = cat(id); if (!c) return null; const p = c.parent && cat(c.parent); return (CAT_IC[c.icon] && c.icon) || guessIc(c.name) || (p && ((CAT_IC[p.icon] && p.icon) || guessIc(p.name))) || "tag"; };
const IcSvg = ({k, s = 20, d}) => html`<svg width=${s} height=${s} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d=${d || (CAT_IC[k] || CAT_IC.tag)[1]} /></svg>`;
/* Pastille d'icône d'une catégorie : cercle teinté + pictogramme de sa couleur */
const CatGlyph = ({id, box = 30, s = 17, col, k}) => html`<span class="cic" aria-hidden="true" style=${`--c:${col || (id ? catColor(id) : "#8A93AD")};width:${box}px;height:${box}px`}><${IcSvg} k=${k || (id ? catIc(id) : null)} s=${s} d=${!k && !id ? CAT_NONE : null} /></span>`;
const AccIcon = ({a, sm}) => html`<span class=${"ic" + (sm ? " sm" : "")} style=${`background:color-mix(in srgb, ${a?.color || "#8A93AD"} 18%, transparent)`}>${a?.emoji || "💳"}</span>`;
const CatIcon = ({id, sm, t}) => {
  if (t && isTransfer(t) && (t.splits || []).length === 1) return html`<span class=${"ic" + (sm ? " sm" : "")} style="background:var(--surface2);color:var(--muted)"><${Ic} n="swap" s=${sm ? 15 : 18} /></span>`;
  if (t && (t.splits || []).length > 1) return html`<span class=${"ic" + (sm ? " sm" : "")} style="background:var(--surface2)">${t.kind === "loan" ? "🏠" : "✂️"}</span>`;
  return html`<span class=${"ic cic" + (sm ? " sm" : "")} style=${`--c:${id ? catColor(id) : "#8A93AD"}`}><${IcSvg} k=${id ? catIc(id) : null} d=${id ? null : CAT_NONE} s=${sm ? 16 : 21} /></span>`;
};
function AccSelect({v, set, id, all, none, exclude}) {
  return html`<select id=${id} value=${v || ""} onChange=${e => set(e.target.value)}>
    ${none && html`<option value="">${none}</option>`}
    ${accList(all).filter(a => a.id !== exclude).map(a => html`<option value=${a.id}>${a.name}</option>`)}
  </select>`;
}
function CatGrid({v, income, onPick}) {
  const [q, setQ] = useState(""), [all, setAll] = useState(false);
  const qq = norm(q);
  const fits = c => income === undefined || all || c.type === "both" || (income ? c.type === "rev" : c.type !== "rev");
  const tops = topCats().filter(fits);
  return html`<div style="display:flex;flex-direction:column;gap:10px">
    <div class="searchbox"><${Ic} n="search" s=${18} /><input type="search" placeholder="Chercher une catégorie" value=${q} onInput=${e => setQ(e.target.value)} aria-label="Chercher une catégorie" /></div>
    ${!qq && html`<button type="button" class=${"catbtn" + (!v ? " on" : "")} onClick=${() => onPick(null)}><span class="e">❔</span>sans catégorie</button>`}
    ${tops.map(c => { const showP = !qq || norm(c.name).includes(qq); const chs = kids(c.id).filter(k => showP || norm(k.name).includes(qq)); if (!showP && !chs.length) return null;
      return html`<div class="field" style="gap:6px"><span class="lb" style="display:flex;align-items:center;gap:8px"><${CatGlyph} id=${c.id} box=${24} s=${14} />${c.name}</span><div class="catgrid">
        ${showP && html`<button type="button" class=${"catbtn" + (v === c.id ? " on" : "")} onClick=${() => onPick(c.id)} style=${`background:color-mix(in srgb, ${c.color} 10%, var(--surface))`}><span class="e"><${CatGlyph} id=${c.id} box=${28} s=${16} /></span>${c.name}</button>`}
        ${chs.map(k => html`<button type="button" class=${"catbtn" + (v === k.id ? " on" : "")} onClick=${() => onPick(k.id)}><span class="e"><${CatGlyph} id=${k.id} box=${28} s=${16} /></span>${k.name}</button>`)}
      </div></div>`; })}
    ${!tops.length && html`<div class="help">Aucune catégorie${qq ? " ne correspond" : ""}. <button type="button" class="link" onClick=${() => SHEET.open({type: "cat"})}>Créer une catégorie</button></div>`}
    ${income !== undefined && !all && html`<button type="button" class="link" style="align-self:flex-start" onClick=${() => setAll(true)}>Afficher aussi les catégories de ${income ? "dépenses" : "revenus"}</button>`}
  </div>`;
}
/* Fiche opération (maquette A) : la catégorie en ligne, la grille s'ouvre dessous */
function CatRow({v, set, income, label = "Catégorie", clear, id = "op-cat"}) {
  const [open, setOpen] = useState(false), c = v && cat(v);
  return html`<div class="frow-col">
    <button type="button" id=${id} class="frow frow-btn" aria-expanded=${open ? "true" : "false"} onClick=${() => setOpen(!open)}>
      ${v ? html`<${CatGlyph} id=${v} box=${36} s=${18} />` : html`<span class="fic p-mint"><${Ic} n="tag" s=${18} /></span>`}
      <span class="fl">${label}</span><span class="fv">${c ? c.name : "Choisir"}</span><span class="muted" aria-hidden="true" style=${"transition:transform .2s;transform:rotate(" + (open ? 90 : 0) + "deg)"}>›</span></button>
    ${open && html`<div class="frow-grid"><${CatGrid} v=${v} income=${income} onPick=${x => { set(x); setOpen(false); }} />${clear && v && html`<button type="button" class="link" style="align-self:flex-start;margin-top:8px" onClick=${() => { set(null); setOpen(false); }}>Retirer la catégorie</button>`}</div>`}
  </div>`;
}
function CatField({v, set, id, income}) {
  const [open, setOpen] = useState(false);
  return html`<div style="display:flex;flex-direction:column;gap:10px">
    <button type="button" id=${id} class="selbtn" aria-expanded=${open ? "true" : "false"} onClick=${() => setOpen(!open)} style=${open ? "border-color:var(--accent)" : ""}>
      <${CatIcon} id=${v} sm /><span class="grow t1">${v ? catName(v) : "Choisir une catégorie"}</span><span class="muted" style=${"transition:transform .2s;transform:rotate(" + (open ? 90 : 0) + "deg)"}>›</span></button>
    ${open && html`<div style="padding:12px;border-radius:16px;background:var(--surface2);border:1px solid var(--line)"><${CatGrid} v=${v} income=${income} onPick=${x => { set(x); setOpen(false); }} /></div>`}
  </div>`;
}

function txDesc(t, a) {
  const sp = t.splits || [];
  if (sp.length === 1 && sp[0].to) { const c = t.account === a ? sp[0].cat : arrOf(sp[0]).map(x => catName(x.cat)).join(", "); return (t.account === a ? "→ " + accName(sp[0].to) : "← " + accName(t.account)) + (c ? " · " + (t.account === a ? catName(c) : c) : ""); }
  if (t.kind === "loan") return "capital + intérêts";
  if (sp.length > 1) return "ventilée · " + sp.length + " parts";
  return catName(sp[0]?.cat);
}
function StIcon({s}) {
  if (s === "pointee") return html`<span style="color:var(--pos)"><${Ic} n="check" s=${18} w=${2.6} /></span>`;
  if (s === "verrouillee") return html`<span style="color:var(--pos)"><${Ic} n="lock" s=${16} /></span>`;
  if (s === "prevue") return html`<${Ic} n="clock" s=${17} />`;
  if (s === "annulee") return html`<${Ic} n="x" s=${16} />`;
  if (s === "importee") return html`<span style="width:16px;height:16px;border-radius:50%;border:2px solid var(--accent);display:block;background:color-mix(in srgb,var(--accent) 20%,transparent)"></span>`;
  return html`<span style="width:16px;height:16px;border-radius:50%;border:2px solid var(--line);display:block"></span>`;
}
function TxRow({t, a, run, sel, onSel, showAcc, dateCol, sameDay, noPv, cls}) {
  const v = a ? amtFor(t, a) : t.amount;
  const s = sideSt(t, a || t.account);
  const open = () => onSel ? onSel(t) : t.kind === "bud" && t.virtual ? NAV.push({v: "line", id: t.line}) : t.virtual ? SHEET.open({type:"op", kind:"tx", occ:t, acc:a}) : SHEET.open({type:"op", kind:"tx", src:t, acc:a});
  const toggle = e => { e.stopPropagation(); if (t.virtual) { if (t.kind === "bud") { toast("Prévision de budget : elle se recalcule toute seule"); return; } validateOcc(t); toast("Échéance validée"); return; } if (s === "prevue") { Store.put(setBoth(t, "saisie")); toast("Passée en « créée »"); } else if (s === "saisie" || s === "importee") { Store.put(setBoth(t, "pointee")); if (t.date > today()) askToday([t.id]); else toast("Validée : comptée dans le solde"); } else if (s === "pointee") { Store.put(setBoth(t, "saisie")); toast("Repassée en « créée »"); } else if (s === "verrouillee") toast("Opération verrouillée par un relevé"); };
  return html`<div class=${"row" + (t.virtual || s === "prevue" ? " planned" : "") + (s === "annulee" ? " cancel" : "") + (cls ? " " + cls : "")} style=${"padding-right:8px" + (t.hl ? `;box-shadow:inset 4px 0 0 ${t.hl};background:color-mix(in srgb, ${t.hl} 7%, transparent)` : "")}>
    ${onSel && html`<span class=${"check" + (sel ? " on" : "")} onClick=${open}>${sel && html`<${Ic} n="check" s=${14} w=${3} />`}</span>`}
    <button class="grow" style="display:flex;align-items:center;gap:12px;background:none;border:0;padding:0;text-align:left;min-width:0" onClick=${open}>
      ${dateCol ? (sameDay ? html`<span class="dcol"><span class="sr">${dayShort(t.date)}</span></span>` : html`<span class="dcol"><b>${P(t.date).getDate()}</b><span>${dateCol === "m" ? monthShort(t.date) : P(t.date).toLocaleDateString("fr-FR", {weekday: "short"})}</span></span>`) : html`<${CatIcon} id=${t.splits?.[0]?.cat} t=${t} />`}
      <span class="grow"><div class="t1">${t.name}</div><div class="t2">${showAcc ? accName(t.account) + " · " : ""}${t.virtual ? (t.edited ? (noPv ? "modifiée · " : "prévue, modifiée · ") : noPv ? "" : "prévue · ") : s === "prevue" && !noPv ? "prévue · " : ""}${t.payee ? t.payee + " · " : ""}${txDesc(t, a || t.account)}${t.project ? " · " + t.project : ""}${(t.shares || []).length ? " · partagée" : ""}</div></span>
      <span class="amt ${v > 0 ? "pos" : ""}">${fmt(v, true)}${run != null && html`<small>${dateCol ? "puis " : ""}${fmt(run)}</small>`}</span>
    </button>
    <button class="st" onClick=${toggle} aria-label=${t.virtual ? "Valider l'échéance" : s === "prevue" ? "Statut : Prévue. Passer en créée" : "Statut : " + STATUS[s]} title=${STATUS[s]}><${StIcon} s=${s} /></button>
  </div>`;
}

/* ============ Fusion manuelle (v93) ============
   Plusieurs opérations du même jour sur un compte, que la banque montre en un seul mouvement (virements reçus le même jour, versements…),
   fusionnées à la main : {k:"grp", id, account, date, name, members:[ids]}. Chaque part reste une opération à part entière (catégorie, budget,
   prorata, 50/50) ; seul l'affichage du compte du regroupement change. Pécule ne propose jamais de fusion de lui-même.
   Les ids des parts sont stables : une échéance prévue « tx_s_<échéance>_<date> » garde son id une fois validée. */
const nWord = (n, w) => n + " " + w + (n > 1 ? "s" : "");
/* v94 : un virement entre deux de tes comptes est une seule opération ; une fusion faite uniquement de virements entre les deux mêmes comptes
   vaut des deux côtés (also = l'autre compte, name2 = son nom de ce côté-là) : même ligne, même « Valider », même « Séparer ».
   Seulement quand l'utilisateur fusionne ou modifie une fusion : jamais de changement de lui-même sur une fusion existante (v95). */
const grpOf = acc => memo("grp|" + acc, () => { const m = new Map(); for (const g of Object.values(A().grp || {})) if (g.account === acc || g.also === acc) for (const id of g.members || []) m.set(id, g); return m; });
const grpName = (g, a) => g.also === a && g.account !== a ? (g.name2 || g.name) : g.name;
/* l'autre compte, si toutes les parts sont des virements entre a et ce compte et qu'aucune n'est déjà dans une autre fusion de ce côté-là (skip : fusions qui vont les perdre) */
function grpMirror(a, items, skip) {
  if (items.length < 2 || !items.every(isTransfer)) return null;
  const b = grpSrc(items[0], a)?.acc; if (!b || !A().acc[b] || !items.every(x => grpSrc(x, a)?.acc === b)) return null;
  const gm = grpOf(b); return items.some(x => { const g = gm.get(x.id); return g && !(skip && skip.has(g.id)); }) ? null : b;
}
/* remplace les parts présentes dans la liste (au moins 2) par une ligne {grp, items}, datée du jour choisi pour la fusion (v102 : les parts
   peuvent être de jours différents), placée là où la dernière part est cumulée dans le solde « puis » ; desc = liste des plus récentes d'abord */
function grpFold(list, acc, desc) {
  const gm = grpOf(acc); if (!gm.size) return list;
  const by = new Map(); list.forEach((x, i) => { const g = gm.get(x.id); if (g) { if (!by.has(g.id)) by.set(g.id, []); by.get(g.id).push(i); } });
  const drop = new Set(), at = new Map();
  for (const [gid, ix] of by) {
    if (ix.length < 2) continue;
    const g = gm.get(list[ix[0]].id), last = desc ? ix[0] : ix[ix.length - 1];
    ix.forEach(i => drop.add(i)); at.set(last, {grp: g, id: gid, date: g.date, items: ix.map(i => list[i]), last: list[last]});
  }
  return at.size ? list.flatMap((x, i) => at.has(i) ? [at.get(i)] : drop.has(i) ? [] : [x]) : list;
}
/* le jour où une opération est montrée sur ce compte : celui de sa fusion, sinon le sien */
const grpD = (x, acc) => { const g = acc && grpOf(acc).get(x.id); return g ? g.date : x.date; };
/* tant qu'une part attend, les parts déjà validées restent avec elle (dans « À valider » ou « À venir ») */
function grpPull(open, all, acc, isVal) {
  const gm = grpOf(acc); if (!gm.size) return [];
  const gids = new Set(open.filter(x => gm.has(x.id)).map(x => gm.get(x.id).id));
  return gids.size ? all.filter(x => isVal(x) && gm.has(x.id) && gids.has(gm.get(x.id).id)) : [];
}
/* « Valider les N » : un seul geste, toutes les parts comptées dans le solde (une échéance prévue est créée directement validée) */
function grpValidate(items, a) {
  const fut = [];
  for (const x of items) {
    const s = sideSt(x, a); if (isValSt(s) || s === "annulee" || (x.virtual && x.kind === "bud")) continue;
    if (x.virtual) { const p = setBoth(clone(x), "pointee"); validateOcc(x, p.st2 ? {st: p.st, st2: p.st2} : {st: p.st}); }
    else Store.put(setBoth(x, "pointee"));
    fut.push(x.id);
  }
  const t0 = today(); if (items.some(x => x.date > t0)) askToday(fut); else toast(nWord(fut.length, "opération") + " validée" + (fut.length > 1 ? "s" : "") + " d'un coup");
}
/* le compte d'en face d'une part (virement entre tes comptes), sinon le tiers ou le premier mot du libellé */
function grpSrc(x, a) {
  if (isTransfer(x)) { const o = sides(x).map(([id]) => id).filter(id => id !== a); if (o.length === 1) return {k: "a:" + o[0], acc: o[0]}; }
  const w = (x.payee || "").trim() || ((x.name || "").trim().split(/[\s(]/)[0] || ""); return w.length >= 2 ? {k: "p:" + norm(w), w} : null;
}
const accDu = n => (/^[aeéèêiîoôuyh]/i.test(n) ? "d'" : "du ") + n;
function grpDefName(items, a, d) {
  if (!items.length) return "";
  const ss = items.map(x => grpSrc(x, a)), s0 = ss[0], tot = items.reduce((s, x) => s + amtFor(x, a), 0);
  if (s0 && ss.every(s => s && s.k === s0.k)) return s0.acc ? (tot >= 0 ? "Virements " + accDu(accName(s0.acc)) : "Virements vers " + accName(s0.acc)) : (tot >= 0 ? "Versements de " : "") + (items.find(x => x.payee)?.payee || s0.w);
  return "Opérations du " + dayShort(d || items[0].date).replace(/\.$/, "") + ".";
}
/* ce qui peut être fusionné : les opérations de ce compte entre deux dates, saisies ou prévues (hors restes de budget, qui se recalculent),
   des plus récentes aux plus anciennes (v102 : plus seulement un jour) */
function fuseCands(acc, from, to = from) {
  const real = (idx()[acc] || []).map(([x]) => x).filter(x => x.date >= from && x.date <= to && sideSt(x, acc) !== "annulee");
  const occ = occurrences(to).filter(o => o.date >= from && o.date <= to && o.kind !== "bud" && sides(o).some(([x]) => x === acc));
  return sortTx([...occ, ...real], "dd");
}
function GrpRow({r, a, run, dateCol, sameDay, cls, sel, onSel}) {
  const [op, setOp] = useState(false);
  const {grp: g, items} = r, n = items.length, v = r2(items.reduce((s, x) => s + amtFor(x, a), 0));
  const sts = items.map(x => sideSt(x, a)), todo = items.filter((x, i) => !isValSt(sts[i]) && sts[i] !== "annulee");
  const s = !todo.length ? (sts.every(x => x === "verrouillee") ? "verrouillee" : "pointee") : todo.every(x => x.virtual || sideSt(x, a) === "prevue") ? "prevue" : "saisie";
  /* le compte d'en face, quand toutes les parts en viennent et que le nom ne le dit pas déjà */
  const nm = grpName(g, a);
  const src = (k => k && k.acc && items.every(x => grpSrc(x, a)?.k === k.k) && !norm(nm).includes(norm(accName(k.acc))) ? (v >= 0 ? "← " : "→ ") + accName(k.acc) : null)(grpSrc(items[0], a));
  const stl = !todo.length ? (s === "verrouillee" ? "verrouillées" : "validées") : todo.length === n ? (s === "prevue" ? "prévues" : "à\u00a0valider") : (n - todo.length) + "\u00a0validée" + (n - todo.length > 1 ? "s" : "") + " sur\u00a0" + n;
  const toggle = e => { e.stopPropagation(); if (todo.length) grpValidate(todo, a); else if (s === "pointee") { Store.bulk(items.filter(x => sideSt(x, a) === "pointee").map(x => ["put", setBoth(x, "saisie")])); toast("Repassées en « créées »"); } else toast("Opérations verrouillées par un relevé"); };
  const split = () => { Store.del(g); toast(g.also ? "Lignes séparées, des deux côtés" : "Lignes séparées, comme avant"); };
  const allSel = onSel && items.every(x => sel && sel.has(x.id));
  const open = () => onSel ? onSel(items) : setOp(!op);
  return html`<div class=${"grpw" + (op ? " open" : "") + (cls ? " " + cls : "")}>
    <div class=${"row grow-r" + (s === "prevue" ? " planned" : "")} style="padding-right:8px">
      ${onSel && html`<span class=${"check" + (allSel ? " on" : "")} onClick=${open}>${allSel && html`<${Ic} n="check" s=${14} w=${3} />`}</span>`}
      <button class="grow" style="display:flex;align-items:center;gap:12px;background:none;border:0;padding:0;text-align:left;min-width:0" onClick=${open} aria-expanded=${onSel ? null : op} aria-label=${nm + ", " + nWord(n, "part") + ", " + fmt(v) + (onSel ? "" : op ? ". Replier" : ". Voir les parts")}>
        ${dateCol ? (sameDay ? html`<span class="dcol"><span class="sr">${dayShort(r.date)}</span></span>` : html`<span class="dcol"><b>${P(r.date).getDate()}</b><span>${dateCol === "m" ? monthShort(r.date) : P(r.date).toLocaleDateString("fr-FR", {weekday: "short"})}</span></span>`) : html`<span class="cic grp-ic" aria-hidden="true"><${Ic} n="layers" s=${17} /></span>`}
        <span class="grow"><div class="t1">${nm}<span class="grp-n">${n}</span></div><div class="t2 grp-s">${n + "\u00a0parts"} · ${stl}${src ? " · " + src : ""}</div></span>
        <span class="amt ${v > 0 ? "pos" : ""}">${fmt(v, true)}${run != null && html`<small>${dateCol ? "puis " : ""}${fmt(run)}</small>`}</span>
        ${!onSel && html`<span class="grp-chev" aria-hidden="true"><${Ic} n="chev" s=${18} w=${2.4} /></span>`}
      </button>
      <button class="st" onClick=${toggle} aria-label=${todo.length ? "Valider les " + n + " parts" : "Statut : " + STATUS[s]} title=${STATUS[s]}><${StIcon} s=${s} /></button>
    </div>
    ${op && !onSel && html`<div class="grp-in">
      ${items.map(x => html`<${TxRow} t=${x} a=${a} cls="gsub" />`)}
      <div class="grp-act">
        ${todo.length > 0 && html`<button class="btn pri" onClick=${() => grpValidate(todo, a)}>${todo.length === n ? "Valider les " + n : "Valider les " + todo.length + " restantes"}</button>`}
        <button class="btn" onClick=${() => SHEET.open({type: "fuse", gid: g.id, acc: a, date: r.date})}>Modifier</button>
        <button class="btn" onClick=${split}>Séparer</button>
      </div></div>`}
  </div>`;
}
/* « Fusionner » : tu coches ce qui fait un seul mouvement à la banque, sur ce compte, et tu choisis le jour de la ligne (v102 : les opérations
   peuvent être de jours différents ; la liste couvre une semaine avant et après, « Plus tôt » et « Plus tard » l'élargissent). Avec gid : modifier une fusion. */
function FuseSheet({acc, date, ids0, gid, close}) {
  const g0 = gid ? A().grp[gid] : null, a = acc || g0?.account, d0 = g0?.date || date;
  const mem0 = g0 ? g0.members : ids0 || [], memD = mem0.map(i => A().tx[i]?.date).filter(Boolean);
  const [rng, setRng] = useState(() => [[addDays(d0, -7), ...memD].sort()[0], [addDays(d0, 7), ...memD].sort().pop()]);
  const cands = fuseCands(a, rng[0], rng[1]), gm = grpOf(a);
  const [sel, setSel] = useState(() => new Set(mem0));
  const [nm, setNm] = useState(g0 ? grpName(g0, a) : null);
  /* le jour de la ligne : celui que tu choisis ; tant que tu n'as rien choisi, le dernier jour coché */
  const [day0, setDay] = useState(g0 ? g0.date : null);
  const on = cands.filter(x => sel.has(x.id)), tot = r2(on.reduce((s, x) => s + amtFor(x, a), 0));
  const days = [...new Set(on.map(x => x.date))].sort(), day = day0 || days[days.length - 1] || d0, def = grpDefName(on, a, day);
  const tog = x => { const n = new Set(sel); n.has(x.id) ? n.delete(x.id) : n.add(x.id); setSel(n); };
  /* raccourcis : cocher d'un coup ce qui vient du même compte ou de la même personne le même jour (au moins 2 lignes) */
  const src = []; for (const x of cands) { const k = grpSrc(x, a); if (!k) continue; const kk = k.k + "|" + x.date; let e = src.find(y => y.kk === kk); if (!e) src.push(e = {...k, kk, date: x.date, ids: []}); e.ids.push(x.id); }
  const chips = src.filter(e => e.ids.length >= 2).map(e => {
    const v = cands.filter(x => e.ids.includes(x.id)).reduce((s, x) => s + amtFor(x, a), 0);
    return {...e, l: (e.acc ? (v >= 0 ? (/^[aeéèêiîoôuyh]/i.test(accName(e.acc)) ? "D'" : "Du ") : "Vers ") + accName(e.acc) : (v >= 0 ? "De " : "") + (cands.find(x => e.ids.includes(x.id) && x.payee)?.payee || e.w)) + " le " + dayShort1(e.date).replace(/\.$/, "")};
  });
  /* fusions de ce compte qui perdent des parts cochées ; l'autre côté d'un virement entre tes comptes */
  const confl = Object.values(A().grp).filter(g => g.id !== (g0 && g0.id) && (g.account === a || g.also === a) && g.members.some(m => sel.has(m) && on.some(x => x.id === m)));
  const mir = grpMirror(a, on, new Set([...confl.map(g => g.id), ...(g0 ? [g0.id] : [])]));
  const save = async () => {
    const ids = on.map(x => x.id); if (ids.length < 2) return;
    const id = g0 ? g0.id : uid("grp"), ops = [], typed = (nm || "").trim(), custom = !!typed && typed !== def;
    for (const g of confl) { const rest = g.members.filter(m => !ids.includes(m)); ops.push(rest.length >= 2 ? ["put", {...g, members: rest}] : ["del", g]); }
    ops.push(["put", {k: "grp", id, account: a, also: mir, date: day, name: typed || def, ...(mir ? {name2: custom ? typed : grpDefName(on, mir, day)} : {}), members: ids}]);
    close(); await Store.bulk(ops); toast((g0 ? "Fusion enregistrée" : nWord(ids.length, "ligne") + " fusionnées en une") + " · " + dayShort1(day).replace(/\.$/, "") + (mir ? ", aussi sur " + accName(mir) : ""));
  };
  /* la liste, jour par jour */
  const byDay = []; for (const x of cands) { if (!byDay.length || byDay[byDay.length - 1][0] !== x.date) byDay.push([x.date, []]); byDay[byDay.length - 1][1].push(x); }
  const more = (k, txt) => html`<button class="link fz-more" onClick=${() => setRng(k ? [rng[0], addDays(rng[1], 14)] : [addDays(rng[0], -14), rng[1]])}>${txt}</button>`;
  return html`<${Sheet} title=${g0 ? "Modifier la fusion" : "Fusionner"} close=${close} left=${html`<button class="link" onClick=${close}>Annuler</button>`}>
    <div class="help" style="margin-top:0"><b>${accName(a)}</b><br />Coche ce qui fait un seul mouvement à la banque, même sur plusieurs jours, puis choisis le jour de la ligne.</div>
    ${chips.length > 0 && html`<div class="chips" aria-label="Cocher d'un coup">${chips.map(e => { const same = e.ids.length === sel.size && e.ids.every(i => sel.has(i));
      return html`<button class=${"chip" + (same ? " on" : "")} aria-pressed=${same} onClick=${() => setSel(new Set(e.ids))}>${e.l} · ${e.ids.length}</button>`; })}</div>`}
    <div class="card fz-list">
      ${more(true, "Plus tard ›")}
      ${byDay.length ? byDay.map(([dd, l]) => html`<div class="mhead fz-day">${capF(dayLabel(dd))}</div>${l.map(x => { const v = amtFor(x, a), og = gm.get(x.id), other = og && og.id !== (g0 && g0.id);
      return html`<button class="fz-row" role="checkbox" aria-checked=${sel.has(x.id)} onClick=${() => tog(x)}>
        <span class=${"check" + (sel.has(x.id) ? " on" : "")}>${sel.has(x.id) && html`<${Ic} n="check" s=${14} w=${3} />`}</span>
        <span class="grow" style=${x.virtual ? "opacity:.75" : ""}><div class="t1" style=${x.virtual ? "font-style:italic" : ""}>${x.name}</div><div class="t2">${other ? "dans « " + grpName(og, a) + " » · " : ""}${x.virtual ? (x.edited ? "prévue, modifiée · " : "prévue · ") : STATUS[sideSt(x, a)].toLowerCase() + " · "}${txDesc(x, a)}</div></span>
        <span class=${"amt" + (v > 0 ? " pos" : "")}>${fmt(v, true)}</span></button>`; })}`) : html`<div class="empty">Aucune opération sur ces jours-là.</div>`}
      ${more(false, "‹ Plus tôt")}
    </div>
    <div class="fz-tot"><span style="font-weight:700">${on.length ? "Total coché · " + nWord(on.length, "ligne") : "Rien de coché"}</span><b class=${tot > 0 ? "pos" : ""}>${fmt(tot, true)}</b></div>
    <${Field} label="Jour de la ligne" id="fz-d" help=${days.length > 1 ? "Les parts gardent leur propre date ; dans la liste du compte, la ligne fusionnée se place à ce jour-là." : null}>
      <div class="chips" role="group" aria-label="Jour de la ligne">${days.map(x => html`<button class=${"chip" + (x === day ? " on" : "")} aria-pressed=${x === day} onClick=${() => setDay(x)}>${dayShort1(x).replace(/\.$/, "")}</button>`)}
        <input id="fz-d" type="date" class=${"fz-date" + (days.includes(day) ? "" : " on")} aria-label="Autre jour" value=${day} onInput=${e => e.target.value && setDay(e.target.value)} /></div>
    </${Field}>
    <${Field} label="Nom de la ligne" id="fz-nm"><input id="fz-nm" value=${nm ?? def} placeholder=${def || "Nom"} onInput=${e => setNm(e.target.value)} /></${Field}>
    ${mir && html`<div class="banner" style="margin:0"><${Ic} n="swap" s=${18} /><span>Virements entre tes comptes : la même ligne apparaît aussi sur <b>${accName(mir)}</b>.</span></div>`}
    <div class="help">Une seule ligne dans la liste du compte, avec ses parts. Chaque part garde sa date, sa catégorie, son budget et son calcul (prorata, 50/50) ; le total suit. « Séparer » remet les lignes comme avant.</div>
    <button class="btn pri" disabled=${on.length < 2} onClick=${save}>${on.length < 2 ? "Coche au moins 2 lignes" : g0 ? "Enregistrer" : "Fusionner en 1 ligne"}</button>
    ${g0 && html`<button class="btn" onClick=${() => { close(); Store.del(A().grp[g0.id] || g0); toast(g0.also ? "Lignes séparées, des deux côtés" : "Lignes séparées, comme avant"); }}>Séparer</button>`}
  </${Sheet}>`;
}
/* une ligne de liste : une opération, ou un regroupement */
const ListLine = p => p.t.grp ? html`<${GrpRow} r=${p.t} a=${p.a} run=${p.run} dateCol=${p.dateCol} sameDay=${p.sameDay} cls=${p.cls} sel=${p.selSet} onSel=${p.onSelG} />` : html`<${TxRow} ...${p} />`;

/* ============ Graphiques ============ */
function Donut({parts, total, label}) {
  const R = 62, r = 40, C = 80; let a0 = -Math.PI / 2;
  const segs = parts.filter(p => p.v > 0).map(p => {
    const a1 = a0 + (p.v / total) * Math.PI * 2 * 0.9999, large = a1 - a0 > Math.PI ? 1 : 0;
    const pt = (rad, a) => `${(C + rad * Math.cos(a)).toFixed(2)},${(C + rad * Math.sin(a)).toFixed(2)}`;
    const d = `M${pt(R, a0)}A${R},${R} 0 ${large} 1 ${pt(R, a1)}L${pt(r, a1)}A${r},${r} 0 ${large} 0 ${pt(r, a0)}Z`;
    a0 = a1; return html`<path d=${d} fill=${p.c} stroke="var(--surface)" stroke-width="1.5" />`;
  });
  return html`<svg viewBox="0 0 160 160" width="160" height="160" role="img" aria-label=${label}>
    ${total > 0 ? segs : html`<circle cx=${C} cy=${C} r=${(R + r) / 2} fill="none" stroke="var(--surface2)" stroke-width=${R - r} />`}
    <text x=${C} y=${C - 2} text-anchor="middle" style="fill:var(--ink);font-family:var(--display);font-size:17px;font-weight:700">${fmt0(total)}</text>
    <text x=${C} y=${C + 15} text-anchor="middle" style="font-size:11px">${label}</text>
  </svg>`;
}
function Bars({rows}) {
  const W = 340, H = 180, top = 12, bot = 26, left = 6;
  const mx = Math.max(1, ...rows.flatMap(r => [r.inc, r.exp]));
  const nice = (() => { const p = Math.pow(10, Math.floor(Math.log10(mx))); return Math.ceil(mx / p) * p; })();
  const bw = (W - left) / rows.length, y = v => top + (H - top - bot) * (1 - v / nice);
  return html`<svg class="chart" viewBox=${`0 0 ${W} ${H}`} role="img" aria-label="Revenus et dépenses par mois">
    ${[0, .5, 1].map(f => html`<line x1=${left} x2=${W} y1=${y(nice * f)} y2=${y(nice * f)} stroke="var(--line)" /><text x=${W} y=${y(nice * f) - 3} text-anchor="end">${fmt0(nice * f)}</text>`)}
    ${rows.map((r, i) => { const x0 = left + i * bw + bw * .18, w = bw * .3; return html`
      <rect x=${x0} y=${y(r.inc)} width=${w} height=${Math.max(0, y(0) - y(r.inc))} rx="3" fill="var(--pos)" opacity=${r.future ? .4 : 1} />
      <rect x=${x0 + w + 2} y=${y(r.exp)} width=${w} height=${Math.max(0, y(0) - y(r.exp))} rx="3" fill="var(--accent)" opacity=${r.future ? .4 : 1} />
      <text x=${x0 + w} y=${H - 8} text-anchor="middle" style=${r.cur ? "fill:var(--ink);font-weight:700" : ""}>${monthShort(r.k)}</text>`; })}
  </svg>`;
}
function Line({pts, splitAt}) {
  if (pts.length < 2) return html`<div class="empty">Pas encore assez d'historique.</div>`;
  const W = 340, H = 190, top = 14, bot = 26, left = 6, right = 6;
  const vals = pts.map(p => p.v), mn0 = Math.min(...vals), mx0 = Math.max(...vals), pad0 = (mx0 - mn0) * .12 || Math.abs(mx0) * .1 || 100;
  const mn = mn0 - pad0, mx = mx0 + pad0, avg = vals.reduce((a, b) => a + b, 0) / vals.length;
  const x = i => left + i * (W - left - right) / (pts.length - 1), y = v => top + (H - top - bot) * (1 - (v - mn) / (mx - mn));
  const path = arr => arr.map(([i, v], j) => `${j ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join("");
  const past = pts.map((p, i) => [i, p.v]).filter(([i]) => i <= splitAt), fut = pts.map((p, i) => [i, p.v]).filter(([i]) => i >= splitAt);
  const area = path(past) + `L${x(past[past.length - 1][0])},${H - bot}L${x(0)},${H - bot}Z`;
  const ref = (v, l) => html`<line x1=${left} x2=${W - right} y1=${y(v)} y2=${y(v)} stroke="var(--muted)" stroke-dasharray="2 4" opacity=".55" /><text x=${left + 2} y=${y(v) - 3}>${l} ${fmt0(v)}</text>`;
  return html`<svg class="chart" viewBox=${`0 0 ${W} ${H}`} role="img" aria-label="Évolution du solde">
    ${ref(mx0, "max")}${ref(mn0, "min")}${Math.abs(avg - mx0) > (mx - mn) * .1 && Math.abs(avg - mn0) > (mx - mn) * .1 ? ref(avg, "moy.") : ""}
    ${mn < 0 && mx > 0 && html`<line x1=${left} x2=${W - right} y1=${y(0)} y2=${y(0)} stroke="var(--neg)" opacity=".5" />`}
    <path d=${area} fill="color-mix(in srgb, var(--accent) 12%, transparent)" />
    <path d=${path(past)} fill="none" stroke="var(--accent)" stroke-width="2.4" stroke-linejoin="round" />
    ${fut.length > 1 && html`<path d=${path(fut)} fill="none" stroke="var(--accent)" stroke-width="2.4" stroke-dasharray="5 5" />`}
    ${pts.map((p, i) => html`<circle cx=${x(i)} cy=${y(p.v)} r=${i === splitAt ? 4.5 : 2.5} fill=${i === splitAt ? "var(--accent)" : "var(--surface)"} stroke="var(--accent)" stroke-width="2" />`)}
    ${pts.map((p, i) => (i % Math.ceil(pts.length / 7) === 0 || i === pts.length - 1) && html`<text x=${x(i)} y=${H - 8} text-anchor=${i === 0 ? "start" : i === pts.length - 1 ? "end" : "middle"} style=${i === splitAt ? "fill:var(--ink);font-weight:700" : ""}>${p.l}</text>`)}
  </svg>`;
}

