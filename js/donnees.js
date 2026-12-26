"use strict";
/* Pécule — Outils, stockage sur l'appareil, moteur de simulation, filet de sécurité, historique.
   Scripts classiques chargés dans l'ordre (defer) : ils partagent leurs déclarations. Voir index.html. */
/* ============ Outils ============ */
const pad = n => String(n).padStart(2, "0");
const iso = d => `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
const P = s => { const [y,m,d] = s.split("-").map(Number); return new Date(y, m-1, d, 12); };
const today = () => iso(new Date());
const dim = (y, m) => new Date(y, m, 0).getDate();
const addDays = (s, n) => { const d = P(s); d.setDate(d.getDate()+n); return iso(d); };
const addMonths = (s, n, anchor) => { const [y,m,d] = s.split("-").map(Number); const t = y*12 + (m-1) + n; const Y = Math.floor(t/12), M = t%12 + 1; return `${Y}-${pad(M)}-${pad(Math.min(anchor || d, dim(Y, M)))}`; };
const ym = s => s.slice(0, 7);
const ymAdd = (k, n) => addMonths(k + "-01", n).slice(0, 7);
const eom = k => { const [y,m] = k.split("-").map(Number); return `${k}-${pad(dim(y, m))}`; };
const MOIS = ["janvier","février","mars","avril","mai","juin","juillet","août","septembre","octobre","novembre","décembre"];
const MOISC = ["janv.","févr.","mars","avr.","mai","juin","juil.","août","sept.","oct.","nov.","déc."];
const monthLabel = k => { const [y,m] = k.split("-").map(Number); return `${MOIS[m-1]} ${y}`; };
const monthShort = k => MOISC[Number(k.slice(5,7))-1];
const dayLabel = s => P(s).toLocaleDateString("fr-FR", {weekday:"short", day:"numeric", month:"short"});
const dayShort = s => P(s).toLocaleDateString("fr-FR", {day:"numeric", month:"short"});
const dayY = s => s ? dayShort(s) + (s.slice(0, 4) !== today().slice(0, 4) ? " " + s.slice(0, 4) : "") : "";
const daysBetween = (a, b) => Math.round((P(b) - P(a)) / 864e5);
const r2 = x => Math.round((x + Number.EPSILON) * 100) / 100;
const NF = new Intl.NumberFormat("fr-FR", {style:"currency", currency:"EUR"});
const fmt = (x, sign) => { x = r2(x || 0); const s = NF.format(Math.abs(x)); return (x < 0 ? "−" : (sign && x > 0 ? "+" : "")) + s; };
const fmt0 = x => { x = Math.round(x || 0); return (x < 0 ? "−" : "") + new Intl.NumberFormat("fr-FR", {style:"currency", currency:"EUR", maximumFractionDigits:0}).format(Math.abs(x)); };
const clone = o => JSON.parse(JSON.stringify(o));
const uid = p => p + "_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const slug = s => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const norm = s => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const amtStr = x => { if (!x) return ""; const v = r2(Math.abs(x)); return (Number.isInteger(v) ? String(v) : v.toFixed(2)).replace(".", ","); }; /* 58,10 et non 58,1 (v69) */
/* Part de ventilation : montant dans le sens de l'opération (négatif = part en sens inverse, ex. −10 € de bon d'achat sur un ticket) */
const partStr = x => x ? String(r2(x)).replace(".", ",") : "";

/* Calculette : accepte 12,5+3*2 */
function calc(str) {
  const s = String(str ?? "").replace(/\s|€| /g, "").replace(/,/g, ".").replace(/−/g, "-").replace(/×/g, "*");
  if (!s) return NaN;
  let i = 0;
  const num = () => { const j = i; while (i < s.length && /[0-9.]/.test(s[i])) i++; if (j === i) throw 0; return parseFloat(s.slice(j, i)); };
  const factor = () => { if (s[i] === "-") { i++; return -factor(); } if (s[i] === "+") { i++; return factor(); } if (s[i] === "(") { i++; const v = expr(); if (s[i++] !== ")") throw 0; return v; } return num(); };
  const term = () => { let v = factor(); while (s[i] === "*" || s[i] === "/") { const o = s[i++]; const w = factor(); v = o === "*" ? v*w : v/w; } return v; };
  const expr = () => { let v = term(); while (s[i] === "+" || s[i] === "-") { const o = s[i++]; const w = term(); v = o === "+" ? v+w : v-w; } return v; };
  try { const v = expr(); if (i !== s.length || !isFinite(v)) return NaN; return r2(v); } catch { return NaN; }
}

/* ============ Stockage synchronisé ============ */
const STANDALONE = true; /* version hébergée hors de Claude : données sur cet appareil uniquement */
/* Numéro de version : le même que CACHE dans sw.js (pecule-vNN), à augmenter ensemble à chaque mise à jour */
const APP_VERSION = 145;
/* Nouveautés montrées une fois après une mise à jour (quelques mots, du point de vue de l'utilisateur) */
const NEWS = {
  145: ["Page d'un compte : la courbe des 30 prochains jours est arrondie, plus douce à lire. Les montants et les dates ne changent pas."],
  144: ["Mode sombre en noir profond : le fond est un vrai noir et les cartes un gris très foncé. Les couleurs de tes comptes et de tes budgets ne changent pas, le mode clair non plus."],
  143: ["Page d'un compte : la courbe montre maintenant ton solde jour après jour sur les 30 prochains jours. La ligne du zéro est toujours visible, et ce qui passe dessous est en rouge avec ses dates.", "Touche la courbe pour ouvrir les prévisions de ce compte."],
  142: ["Budgets : tous les réglages d'un budget sont sur une seule page, en questions simples (Combien ? Pour quoi ? Quand ? Et s'il en reste ? Me prévenir ?). Touche une réponse pour la changer.", "« Quand ? » : tu choisis un mois, et le budget va du 1er au dernier jour. Tes budgets gardent leurs montants et leurs dates.", "L'alerte à 80 ou 100 % peut maintenant se changer après la création du budget."],
  141: ["Accueil : le cercle d'un compte d'épargne montre de nouveau ce qu'il restera à la date de ton choix, virements prévus compris. Touche « jusqu'au … » pour changer le jour."],
  140: ["Accueil : tes comptes en cercles, sans les cartes. Le compte choisi est en grand avec ses budgets dessous ; touche un petit cercle pour passer à un autre compte.", "« Voir le compte » ouvre ses opérations. Les cartes et les soldes validés sont dans l'onglet Comptes."],
  139: ["Le guide et son lexique sont retirés de l'app (bouton « ? » de l'accueil et lien dans les Réglages)."],
  138: ["Saisie : l'accueil n'apparaît plus un instant quand tu choisis le type d'opération ou que tu reviens en arrière."],
  137: ["Le + demande d'abord le type : Dépense, Revenu, Virement ou Échéance. L'écran s'adapte, et « ‹ Type » permet d'en changer. « Encore une fois ? » est retiré.", "Virement : montant, depuis, vers, avec une catégorie facultative de chaque côté, aussi pour une échéance.", "Compte joint : « Partage » (50/50 ou au prorata) se choisit dès la saisie. Rien n'est coché d'avance."],
  54: ["Mise à jour en un geste, depuis l'accueil ou les Réglages : plus besoin de fermer l'app.", "Le numéro de version est affiché dans Réglages."],
  55: ["Nouvelle échéance : choisis la date de la première fois et, si tu veux, une date de fin.", "La date de fin d'une échéance s'affiche dans l'échéancier."],
  56: ["Compte joint au prorata : une échéance qui commence plus tard ne change les virements qu'à partir de son premier mois."],
  57: ["Échéance « sauf en » : une échéance mensuelle peut sauter certains mois chaque année (par exemple le Navigo, sauf en août). Dans Modifier, sous la fréquence."],
  58: ["Plus de bandeau « Annuler » après chaque modification : pour revenir en arrière, Réglages › Annuler une modification."],
  59: ["La barre du bas reste entière après une saisie."],
  60: ["Saisie avec le + : la date choisie dans « Autre date » est bien gardée, même dans un autre mois."],
  61: ["Plus de zoom quand tu touches un champ de saisie : la page garde sa taille et la barre du bas reste entière."],
  62: ["Nouvelle fiche de saisie : le montant en couleur, l'essentiel en quatre lignes (libellé, catégorie, compte, date), tes libellés habituels en raccourcis et les options regroupées."],
  63: ["Opérations d'un compte triées des plus anciennes aux plus récentes : le solde « puis … » se suit maintenant ligne après ligne, même pour plusieurs opérations le même jour."],
  64: ["Budgets : plusieurs budgets sur la même catégorie (tes budgets Vacances) peuvent être regroupés en un seul, avec une ligne par séjour. Une dépense ne compte plus que pour un séjour.", "En saisissant une dépense de vacances, Pécule demande « Pour quel séjour ? »."],
  65: ["Budgets : « Réorganiser » (en bas de l'écran) pour choisir l'ordre des vignettes."],
  66: ["Budgets : une enveloppe peut avoir une date de dépense (chaque année ou une seule fois). Les Prévisions retirent ce qui reste à cette date, et ensuite Pécule te demande quoi faire de ce qui n'a pas été dépensé.", "Pour l'activer : ouvre une ligne de budget, puis « Date de dépense »."],
  67: ["Budgets : un budget annuel sans date affiche « Ajouter une date ». Une fois datés, tous tes budgets annuels se lisent pareil, avec leur date de dépense."],
  68: ["Valider une opération datée après aujourd'hui (un salaire versé la veille, par exemple) : Pécule te propose de la dater d'aujourd'hui pour qu'elle compte tout de suite dans le solde validé."],
  69: ["Fiche de saisie : le montant s'affiche en entier avec ses centimes (58,10 €), sans être coupé ni collé au « € »."],
  70: ["Virement entre tes comptes : une catégorie au départ et une à l'arrivée. L'argent passe d'un budget à l'autre (par exemple d'un budget de cadeaux sur un livret vers un budget de sorties sur le compte courant), sans compter comme une dépense.", "Le budget de chaque côté montre ce qu'il a reçu ou versé ; les Analyses ne comptent pas ces virements."],
  71: ["Virement : l'arrivée peut se répartir entre plusieurs budgets (« Répartir entre plusieurs budgets »). La dernière part vide prend ce qui reste.", "Revenu : sous la catégorie, choisis s'il reste un revenu, rembourse une dépense ou alimente le budget. Pécule reprend le choix de la dernière fois pour le même libellé."],
  72: ["Ventilation : une part « virement » peut avoir sa catégorie (touche la pastille sous le compte).", "Les moitiés 50/50 sont regroupées à part, calculées par Pécule : touche une ligne pour ouvrir la dépense. Enregistrer le virement 50/50 ne double plus les moitiés."],
  73: ["Remboursement 50/50 : choisis sa date dans Réglages › Compte joint › Remboursement 50/50, l'avant-dernier jour du mois ou un jour du mois suivant (par exemple le 1er)."],
  74: ["50/50 : plus de catégorie d'office pour les moitiés. Choisis celle de ta moitié et celle de l'autre moitié dans la dépense (sous « Remboursement 50/50 ») ou sur les lignes 50/50. Les 50/50 déjà saisis gardent la leur.", "La ligne de l'autre personne créée par Pécule porte « (50/50) » après son prénom."],
  75: ["50/50 : chaque dépense cochée crée ses deux lignes au jour du remboursement, ton virement vers le joint et la ligne « (50/50) » de l'autre personne. Elles suivent la dépense tant qu'elles ne sont pas validées.", "Ton virement 50/50 compte directement dans les budgets de ton compte, avec la catégorie que tu choisis. Tes opérations habituelles ne sont plus touchées."],
  76: ["50/50 : une seule paire par mois, ventilée avec une part par dépense, au lieu de deux lignes par dépense. Une fois validée, ce qui change ensuite part dans une paire « complément »."],
  77: ["50/50 : une part ajoutée à la main dans la paire du mois reste en place quand les dépenses changent."],
  78: ["50/50 : le virement de la paire est « prévu » sur les deux comptes, comme l'autre ligne.", "50/50 : le message à envoyer annonce le montant total de la ligne, avec la part 50/50 en détail."],
  79: ["Sécurité des données : Pécule te prévient tout de suite si l'enregistrement échoue, et ne remplace jamais des données qu'il n'arrive pas à lire.", "Une copie de tes données est gardée avant chaque mise à jour, restauration, import ou effacement : Réglages › Sauvegarde › Copies de sécurité."],
  80: ["Écran Comptes plus clair : chaque compte dans une poche de sa couleur, avec ce qu'il restera après le prévu ; chaque carte avec son prochain débit.", "En haut : ce que tu as à la banque aujourd'hui, et ce que les cartes prendront à leur prochain débit."],
  81: ["Page d'un compte sur une seule page : en-tête à sa couleur, puis ce qui reste à valider, ce qui est prévu jusqu'à la fin de la période et les opérations validées.", "La loupe en haut ouvre toutes les opérations (recherche, filtres, sélection). Le + du bas saisit sur le compte ouvert."],
  82: ["Échéancier plus clair : ce qu'il reste chaque mois après les échéances, la liste rangée par jour du mois, et le débit des cartes, le 50/50 et le prêt avec leur date et leur montant."],
  83: ["Analyses en questions : combien tu as mis de côté, où part ton argent, ce qui change, les mois à venir.", "Nouveau : « Ranger maintenant » pour donner une catégorie aux dépenses qui n'en ont pas, en un geste."],
  84: ["Accueil plus lisible : la date une seule fois par jour, les noms en entier, une légende ◷ prévue · ○ à valider.", "Les budgets qui n'ont pas encore commencé montrent leur montant."],
  85: ["Budgets : une poche à la couleur de chaque compte, avec ce qu'il reste en haut.", "Le montant habituel d'un budget s'affiche quand celui du mois est ajusté.", "Réorganiser, supprimer et les budgets masqués sont dans « ··· »."],
  86: ["Prévisions plus lisibles : « il te restera », des montants sur les barres, des lignes repères et la tendance d'un mois à l'autre.", "Plus de comparaison avec le solde d'aujourd'hui, qui inquiétait pour rien."],
  87: ["La fiche d'une échéance dit tout : compte, catégorie (à choisir d'un geste), coût sur un an, jusqu'à quand, parts et prochaines dates.", "Le formulaire d'une échéance est rangé : Quoi, Quand, Jusqu'à quand, puis « Plus de réglages »."],
  88: ["Le gros + tient sur une page : montant, chez qui, pour quoi, payé avec, quand, puis Enregistrer.", "Tes libellés habituels, tes catégories et tes cartes les plus utilisées sont proposés en pastilles : un toucher sur une habitude remplit le reste."],
  89: ["Le champ pour écrire ou coller une opération (« Monoprix 23,40 € hier ») revient en haut du +, avec Coller et Analyser."],
  90: ["Le + est plus aéré : le montant tient sur une ligne, et tes habitudes, catégories et cartes sont chacune sur une ligne qu'on fait glisser du doigt."],
  91: ["Débit de carte plus petit que prévu ? En le validant au montant de la banque, Pécule montre les achats des derniers jours qui expliquent l'écart et les passe sur le débit suivant d'un toucher."],
  92: ["Dans le +, le compte proposé suit l'ordre de tes comptes (Comptes › Réorganiser) : le premier de la liste, ou celui de la page ouverte. Tous tes comptes sont en pastilles, dans cet ordre."],
  93: ["Fusionner à la main : dans la liste d'un compte, sélectionne des opérations du même jour puis « Fusionner » (ou, dans la fiche d'une opération, « Fusionner avec d'autres du même jour »). Elles deviennent une seule ligne avec leur total ; chaque part garde sa catégorie, son budget et son calcul (prorata, 50/50). « Valider les N » valide tout d'un geste, « Séparer » remet les lignes. Pécule ne propose rien de lui-même."],
  94: ["Une fusion de virements entre tes comptes vaut des deux côtés : fusionnés sur un compte, ils forment aussi une seule ligne sur l'autre (« Virements vers… »), validés et séparés ensemble."],
  95: ["Pécule ne change jamais une fusion de lui-même : une fusion faite avant reste comme elle est, elle ne passe des deux côtés que si tu la modifies (« Modifier », puis « Enregistrer »)."],
  96: ["Nouveau + : écris comme tu parles (« Boulangerie 4,20 hier », « 200 vers le livret », « reçu 120 sur le joint », « Netflix 13,49 chaque mois le 5 ») ou colle une notification. Les mots compris se colorent, et dessous, ce que Pécule a compris en pastilles de couleur : touche-en une pour la changer. Catégorie d'après tes habitudes, carte ou compte, virement, revenu, jours, 50/50, plusieurs lignes d'un coup. À l'ouverture, « Encore une fois ? » propose 4 habitudes. Rien n'est enregistré sans le bouton."],
  97: ["Le + propose les mots pendant que tu tapes, dans une barre sous ton texte : dès la 1re lettre, tes libellés (avec leur catégorie), tes comptes et cartes, tes catégories, les jours. Après le montant, il propose ce qui manque : « Pour quoi ? », « Payé avec ? » (tous tes comptes, l'habituel d'abord), puis « Quand ? ». Un toucher écrit le mot. Aucun montant n'est proposé, et une habitude touchée n'écrit que son nom."],
  98: ["Nouveau compte et nouveau budget pas à pas : une question par écran, en grandes tuiles de couleur, avec un aperçu.", "Le solde d'un nouveau compte est celui de la date que tu choisis : aujourd'hui, la fin du mois dernier ou une autre date.", "Carte : débit différé ou immédiat. Une carte à débit immédiat met chaque achat directement sur son compte et garde la liste de ses achats.", "Nouvelles options, toutes facultatives : découvert autorisé, plafond d'une carte, plafond et objectif d'un livret, « vers Espèces » après « retrait », et pour un budget « me prévenir à 80 % ou 100 % »."],
  99: ["Nouvelle échéance pas à pas : le genre, quoi et combien, quand, jusqu'à quand, avec un aperçu comme dans l'Échéancier (les 3 prochaines dates, le coût sur un an).", "Depuis le +, « chaque mois » ouvre l'échéance déjà remplie, à la dernière étape : touche ce qui a été compris pour revenir à l'étape."],
  100: ["Budgets : les budgets annuels datés (Vacances, Anniversaires…) affichent eux aussi « il reste », la barre et « dépensés sur » leur montant, comme les budgets du mois."],
  101: ["Budgets : sous Vacances, Anniversaires et les autres budgets à plusieurs enveloppes, une ligne par enveloppe, comme les autres budgets : « il reste », la barre, « dépensés sur » et sa date. Touche-la pour son détail."],
  102: ["Fusionner : des opérations de jours différents se fusionnent aussi, et c'est toi qui choisis le jour de la ligne fusionnée. Chaque part garde sa date.", "La fenêtre « Fusionner » montre les opérations du compte jour par jour, une semaine avant et après, avec « Plus tôt » et « Plus tard » : tu coches tout ce qui va ensemble, même ce que tu n'avais pas sélectionné dans la liste."],
  103: ["Nouveau : Simuler, ton « Pécule bis ». Réglages › Simuler : crée un scénario (un nom, une couleur) et entre dedans. Tu y modifies librement l'échéancier et les budgets (supprimer le loyer, ajouter un crédit, une dépense une seule fois…) et les Prévisions suivent. Tes vrais comptes ne bougent jamais.", "Un scénario ne garde que tes écarts : il suit toujours ta vraie gestion. Si elle change ce qu'un écart touchait, Pécule te le signale et c'est toi qui choisis : garder, ajuster ou retirer.", "En simulation, une barre de la couleur du scénario reste au-dessus du menu : touche-la pour « Ce que j'ai changé » (le résultat face au réel, chaque écart annulable), ou « Quitter » pour revenir à la réalité. Remplace l'ancienne fenêtre « Et si… »."],
  104: ["Simuler, en plus simple : une seule page (Réglages › Simuler). Ajoute une dépense ou une rentrée, retire une échéance, change le montant d'une échéance ou d'un budget : Pécule te répond « Ça passe » ou « Ça ne passe pas », compte par compte, avec la courbe en vrai et avec tes hypothèses.", "Le partage du Joint est refait dans la simulation : si le loyer change, ta part et celle de l'autre personne aussi, comme en vrai.", "« Trouver » : quand ça ne passe pas, baisse tes budgets et un compteur te dit ce qu'il manque encore. Tes scénarios s'enregistrent ; ta vraie gestion ne bouge jamais. Remplace le mode simulation de la version 103."],
  105: ["Simuler : l'échéance de ton prêt (calculée par Pécule depuis Comptes › le prêt) est maintenant proposée dans « Changer » et « Retirer », sous « Prêts ». Change la mensualité à partir d'une date, ou arrête-la (prêt soldé, bien vendu) : capital et intérêts sont recalculés, et le partage au prorata aussi."],
  106: ["Simuler, plus clair : un seul compte à la fois, dans sa couleur, avec la réponse en grand (« Ça passe », « Ça passe, de justesse » si un compte passe sous ton alerte, ou « Ça ne passe pas » sous ton découvert autorisé) et ce que tu pourras dépenser chaque mois.", "Nouveau dans + Ajouter : un virement entre tes comptes, un nouveau crédit (Pécule calcule la mensualité), un nouveau budget, et une dépense payée par carte à débit différé (débitée le mois suivant).", "Le prorata dans la simulation : case « Au prorata » sur ce que tu ajoutes au Joint (dépense ou rentrée), et ↕ Changer › Le prorata pour simuler d'autres salaires. Objectif d'épargne et période jusqu'à une date au choix."],
  107: ["Simuler, étape 1 : la page colle d'abord à ta compta. Sans hypothèse, chaque compte montre exactement la courbe de Prévisions, avec des graduations (montants, mois, ligne du 0), sur 3 à 36 mois ; touche la courbe pour lire le solde d'un jour.", "Les hypothèses reviennent à l'étape 2 ; tes scénarios enregistrés restent sur ton iPhone sans rien appliquer."],
  108: ["Simuler colle à tes Prévisions : par défaut, la courbe passe par les mêmes points que tes barres (le solde le jour où s'arrête la période du compte, par exemple le 24, veille de ta paie). Mêmes chiffres, au centime.", "« Arrêté au » : choisis un autre jour du mois pour la simulation (le 5, le 15, la fin du mois…), sans changer tes Prévisions. « Jour par jour » montre aussi les creux entre deux dates."],
  109: ["Simuler, étape 2 : sous la courbe, l'échéancier et les budgets du compte tels qu'ils seraient dans la simulation. Touche une ligne pour changer son montant, sa date de départ, sa fréquence, son compte ou le prorata, ou pour l'enlever (« Rétablir » pour revenir). « + Ajouter » une échéance ou un budget.", "La courbe montre ta compta en pointillé et tes changements en couleur ; le partage au prorata est recalculé. Enregistre tes scénarios : la page s'ouvre toujours sur ta compta, touche une pastille pour en rouvrir un. Ta compta ne bouge jamais."],
  110: ["Simuler : enlever une enveloppe datée (vacances, cadeaux…) libère bien son argent : la courbe du compte remonte, au lieu de mettre le reste de côté tout de suite."],
  111: ["La page Simuler est retirée de Pécule (Réglages et Analyses). Ta compta, tes Prévisions et le prorata ne changent pas."],
  112: ["Mes comptes : chaque carte à débit différé affiche son encours validé, comme l'app de ta banque. Le prochain débit est écrit juste en dessous (« Débit le 4 janv. : … »)."],
  113: ["Prévisions : nouvelle vignette « Et si… ? ». Change le montant d'une échéance ou d'un budget, enlève-les ou ajoutes-en, et tes Prévisions montrent le résultat, avec ta compta en pointillés. « Ma compta » efface tout : ta compta n'est jamais modifiée."],
  114: ["Budgets : une enveloppe datée peut suivre les vacances scolaires (zone C). Choisis Toussaint, Noël, Hiver, Printemps ou Été, et le premier ou le dernier jour : la date suit le calendrier officiel chaque année."],
  115: ["Budgets au prorata : « Ajouter un supplément » sur un budget mensuel (par ex. +100 € de courses chaque mois). Il peut être partagé au prorata, ou payé par l'un de vous seulement : le budget augmente, et seule la part de celui qui paie change."],
  116: ["Accueil : sous le montant de chaque budget, le mois (« reste en décembre », « dépassé en décembre ») ou, pour une enveloppe de l'année, sa prochaine date."],
  117: ["Fin du mois : Pécule te demande ce que devient le reste de chaque budget du mois (sur le compte, gardé pour le mois suivant ou sur un autre budget). Rien ne change tant que tu ne valides pas."],
  118: ["Prévisions, « Et si… ? » : enlever une enveloppe de l'année (vacances…) à partir d'un mois à venir libère bien son argent : la courbe du compte remonte au lieu de baisser."],
  119: ["Petites retouches de textes : rien ne change dans tes comptes."],
  120: ["Rangement interne de l'app, pour des mises à jour plus sûres : rien ne change dans tes comptes."],
  121: ["50/50 : le message à copier est plus personnel (« 💕 My love, »), avec la date du virement. Après un changement, il donne l'écart et liste les dépenses les plus récentes en premier, les nouvelles marquées."],
  122: ["50/50 : le message à copier commence par « 💕 My love, »."],
  123: ["Petite mise à jour des catégories : aucune de tes opérations n'a été modifiée."],
  124: ["Accueil plus simple : le restant, ton solde et tes cartes, puis tous tes budgets en grille, sans avoir à faire défiler.", "Les opérations ne sont plus en bas de l'accueil : elles sont sur la page du compte. Sous « Solde validé », « 3 à valider › » t'y emmène quand des opérations attendent d'être pointées."],
  125: ["Accueil tout en rond : le restant dans un grand cercle, dont l'anneau montre les jours qui restent ; ton solde et tes cartes en pilules ; chaque budget dans une bulle qui se vide à mesure que tu dépenses."],
  126: ["Accueil plus harmonieux : le cercle du restant est un peu plus petit, et ton solde et tes cartes sont des pilules de même taille, côte à côte sur une ligne."],
  132: ["Accueil : les tuiles des cartes affichent leur solde validé, comme l'encours de ta banque, avec la date du débit. Plus de « à valider » sur l'accueil : les opérations à valider sont sur la page du compte. Même chose dans « Choisir un compte »."],
  133: ["Accueil : un budget à plusieurs enveloppes (par exemple des vacances en hiver, au printemps et en été) montre dans sa bulle la prochaine enveloppe à partir, avec son nom et sa date. Toutes les enveloppes restent dans l'écran du budget."],
  134: ["Coller depuis ta banque : les dates avec l'heure sont lues, et une seule opération suffit.", "Une opération « En cours » à la banque est ajoutée en « créée » : tu la valides quand elle est passée.", "S'il manque un montant ou une date dans le texte copié, Pécule te le dit au lieu de deviner."],
  136: ["Compte joint : une rentrée ponctuelle peut se partager en 50/50 (« Partage 50/50 » dans sa fiche) : chaque moitié vient en moins dans la paire 50/50 du mois.", "Une opération ponctuelle du joint ou de ses cartes, rentrée ou dépense, peut être « Au prorata des salaires » : elle compte une fois, dans le virement au prorata qui suit sa date.", "Quand ce qu'on a reçu dépasse les dépenses du mois, le reste est reporté sur le mois suivant (« Report de novembre »), en 50/50 comme au prorata."],
  135: ["Page d'un compte : la suite des opérations s'ouvre sur place, un mois à la fois, toujours dans le même ordre (« Voir janvier »). Le solde prévu à la fin de chaque mois est affiché, et « Réduire » referme tout.", "La recherche, les filtres et la sélection restent dans la loupe, en haut."],
  131: ["« Rattraper plusieurs jours » : un cadre pour coller le texte à la main (appui long, Coller) quand le bouton Coller ne marche pas. Le compte choisi pour la dernière capture est repris."],
  130: ["Nouveau dans le + : « Rattraper plusieurs jours ». Copie le texte d'une capture de la liste des opérations de ta banque (dans Photos, appui long sur le texte, Tout sélectionner, Copier) et colle-le : Pécule liste les opérations, repère celles déjà saisies et celles à valider, propose nom et catégorie, et retient tes choix. La saisie habituelle ne change pas."],
  129: ["Couleurs plus faciles à distinguer : chaque budget, compte et carte garde sa propre couleur (fond teinté, anneau et barre de la couleur vive), même quand deux couleurs sont proches."],
  128: ["Sur l'accueil, la bulle du restant n'affiche plus que la date (« jusqu'au … »), sans le nombre de jours."],
  127: ["Un budget dépassé garde sa couleur sur l'accueil : seul son montant passe en rouge."],
};
const KINDS = ["acc","tx","cat","sch","bud","bdg","rep","rule","per","pmv","grp","set","sim","bak"];
const blank = () => Object.fromEntries(KINDS.map(k => [k, {}]));
const Store = {
  d: blank(), v: 0, mode: "loading", ready: false, cache: false, col: null, ls: new Set(), q: {}, autoDone: false,
  sub(f) { this.ls.add(f); return () => this.ls.delete(f); },
  emit() { this.v++; this.ls.forEach(f => f(this.v)); },
  load(list) { const d = blank(); for (const o of list) if (o && o.k && d[o.k]) d[o.k][o.id] = o; this.d = d; },
  async init() {
    const slow = setTimeout(() => { if (!this.ready) { this.mode = this.mode === "loading" ? "slow" : this.mode; this.emit(); } }, 10000);
    for (let i = 0; i < 40 && !STANDALONE && !(window.claude && window.claude.use); i++) await sleep(100);
    if (STANDALONE) { await sleep(80); try { navigator.storage && navigator.storage.persist && navigator.storage.persist(); } catch {} }
    if (!STANDALONE && window.claude && window.claude.use) {
      try {
        const [db, user] = await Promise.all([window.claude.use("db"), window.claude.use("user")]);
        const id = user ? await user.id() : null;
        if (db && id) {
          this.col = db.collection("data/users/" + id);
          this.col.onSnapshot(s => {
            this.load(s.docs.map(x => ({...x.data(), id: x.id})));
            this.cache = s.metadata.fromCache;
            if (this.mode === "loading" || this.mode === "slow") this.mode = "cloud";
            if (!s.metadata.fromCache) { clearTimeout(slow); this.ready = true; }
            this.emit();
            if (this.ready && !this.autoDone) { this.autoDone = true; setTimeout(autoRun, 300); }
          }, e => { clearTimeout(slow); this.mode = "error"; this.err = e && e.code; this.emit(); });
          return;
        }
      } catch (e) { /* bascule en local */ }
    }
    clearTimeout(slow);
    this.mode = "local"; this.ready = true;
    let raw = null; try { raw = localStorage.getItem(LS_MAIN); } catch {}
    try { const l = JSON.parse(raw || "[]"); if (!Array.isArray(l)) throw new Error("format inattendu"); this.load(l); }
    catch (e) { this.bad = {raw}; console.error("données illisibles", e); try { if (localStorage.getItem(LS_SOS) !== raw) localStorage.setItem(LS_SOS, raw); } catch {} }
    if (!this.bad) { /* nouvelle version de l'app : copie des données telles qu'elles étaient, avant tout recalcul */
      let run = null; try { run = localStorage.getItem(LS_RUN); } catch {}
      if (A().set.set_main && run !== String(APP_VERSION)) { let from = Number(run) || null; if (!from) { try { from = Number(localStorage.getItem(VER_KEY)) || null; } catch {} } makeCopy("maj", {why: "maj", from: from === APP_VERSION ? null : from, to: APP_VERSION}); }
      try { localStorage.setItem(LS_RUN, String(APP_VERSION)); } catch {}
    }
    this.emit(); this.autoDone = true; if (!this.bad) setTimeout(autoRun, 300);
  },
  all() { return KINDS.filter(k => k !== "bak").flatMap(k => Object.values(this.d[k])); },
  allRaw() { return KINDS.flatMap(k => Object.values(this.d[k])); },
  saveLocal() {
    if (this.bad) return; /* données illisibles au démarrage : on n'écrit rien par-dessus */
    const data = JSON.stringify(this.allRaw()); let err = null;
    try { localStorage.setItem(LS_MAIN, data); }
    catch (e) { err = e; if (dropCopies()) { try { localStorage.setItem(LS_MAIN, data); err = null; } catch (e2) { err = e2; } } } /* place pleine : les copies de sécurité passent après tes données */
    const was = !!this.saveErr; this.saveErr = err ? {name: (err && err.name) || "Error"} : null;
    if (was !== !!this.saveErr) { if (err) console.error("enregistrement impossible", err); setTimeout(() => this.emit(), 0); }
  },
  w(id, f) {
    if (!this.col) { this.saveLocal(); return Promise.resolve(); }
    const run = async () => { for (let i = 0; ; i++) { try { return await f(); } catch (e) { if (e && e.code === "resource_exhausted" && i < 10) { await sleep(700 * (i + 1)); continue; } throw e; } } };
    const p = (this.q[id] || Promise.resolve()).then(run).catch(e => {
      const c = e && e.code;
      toast(c === "quota_exceeded" ? "Stockage plein : supprime d'anciennes opérations." : c === "resource_exhausted" ? "Trop d'écritures d'un coup, réessaie dans un instant." : "L'enregistrement a échoué. Vérifie ta connexion et réessaie.");
    });
    this.q[id] = p; return p;
  },
  /* Simuler (v104) : pendant un calcul de simulation, A() rend une vue « réel + hypothèses » ; rien ne peut alors être écrit */
  put(o) { if (SIM.view) return simNoWrite(); return this.realPut(o); },
  del(o) { if (SIM.view) return simNoWrite(); return this.realDel(o); },
  realPut(o) { o = JSON.parse(JSON.stringify(immFix(o))); Hist.rec(o.k, o.id, this.d[o.k][o.id], o); this.d[o.k][o.id] = o; this.emit(); return this.w(o.id, () => this.col.doc(o.id).set(o)); },
  realDel(o) { Hist.rec(o.k, o.id, this.d[o.k]?.[o.id], null); delete this.d[o.k][o.id]; this.emit(); return this.w(o.id, () => this.col.doc(o.id).delete()); },
  async bulk(list, prog) { if (SIM.view) return simNoWrite();
    for (let i = 0; i < list.length; i++) { const [op, o] = list[i]; await (op === "del" ? this.del(o) : this.put(o)); if (this.col) await sleep(110); prog && prog(i+1, list.length); } },
};
const A = () => SIM.view || Store.d;
const S = () => A().set.set_main || {};

/* ============ Simuler (v104) : une page, tes hypothèses, ta vraie gestion jamais touchée ============
   Un scénario {k:"sim", id, name, color, hyps, at} garde des hypothèses (v106 : virement, crédit, budget, salaires du prorata, carte, case « au prorata ») :
     {t:"add", …, to, card, prorata}   + virement (to : compte reçu), payée par une carte à débit différé (card), partagée au prorata sur le Joint
     {t:"credit", hid, name, capital, rate, years, ins, acc, date, prorata}   un nouveau crédit : Pécule calcule la mensualité
     {t:"bud", hid, name, amount, per:"m"|"y", acc, date, prorata}            un nouveau budget
     {t:"pr", hid, from:"AAAA-MM", me, partner}                              les salaires du prorata changés
     {t:"add", hid, name, amount, acc, date, every:"once"|"m"|"y"}  une dépense ou une rentrée (une fois, chaque mois, chaque année)
     {t:"del", hid, id, from}                                       une échéance retirée (dès une date, sinon tout de suite)
     {t:"chg", hid, k:"sch"|"bud", id, amount, was, from}            le montant d'une échéance ou d'un budget changé (dès une date)
   Pour calculer, Pécule fabrique une vue « réel + hypothèses » (jamais enregistrée), y refait le partage du Joint (prorata) comme il le ferait
   en vrai, et lance les mêmes calculs de prévision que partout ailleurs. Pendant ce calcul, Store refuse toute écriture. */
const SIM = {view: null, key: ""}, SIM_C = {key: null, v: null};
const SIM_COLORS = [["lilac", "lilas"], ["rose", "rose"], ["butter", "jaune"], ["sky", "bleu"], ["mint", "menthe"], ["peach", "pêche"]];
const sims = () => Object.values(Store.d.sim || {}).sort((a, b) => (b.at || "").localeCompare(a.at || ""));
function simNoWrite() { console.warn("Simuler : écriture refusée pendant un calcul"); return Promise.resolve(); }
function withView(v, key, f) { const pv = SIM.view, pk = SIM.key; SIM.view = v; SIM.key = key; try { return f(); } finally { SIM.view = pv; SIM.key = pk; } }
/* scénarios de la v103 (écarts) relus comme des hypothèses, sans rien réécrire */
function simHyps(sc) {
  if (!sc) return []; if (sc.hyps) return sc.hyps;
  const out = [];
  for (const o of Object.values(sc.ops || {})) {
    if (o.add && o.k === "sch") out.push({t: "add", hid: o.id, name: o.add.name, amount: o.add.amount, acc: o.add.account, date: o.add.next, every: o.add.left === 1 ? "once" : o.add.freq?.u === "y" ? "y" : "m"});
    else if (o.del && o.k === "sch") out.push({t: "del", hid: o.id, id: o.id});
    else if (o.set && o.set.amount != null && (o.k === "sch" || o.k === "bud")) out.push({t: "chg", hid: o.id, k: o.k, id: o.id, amount: o.set.amount, was: o.was?.amount ?? null});
  }
  return out;
}
const schScaled = (r, amt) => { const sp = r.splits || [], tot = sp.reduce((a, x) => a + (x.amount || 0), 0);
  return {amount: amt, splits: sp.length <= 1 ? [{...(sp[0] || {cat: null}), amount: amt}] : sp.map(x => ({...x, amount: tot ? r2(x.amount * amt / tot) : r2(amt / sp.length)}))}; };
const simFirst = (r, from) => { let d = r.next, g = 0; while (d < from && g++ < 800) d = step(d, r.freq, r.anchor); return d; };
const SIM_FREQ = {m: {n: 1, u: "m"}, q: {n: 3, u: "m"}, y: {n: 1, u: "y"}};
const simEvery = f => !f ? "m" : f.u === "y" ? "y" : f.u === "m" && f.n === 3 ? "q" : "m";
/* mensualité d'un crédit (capital + intérêts), taux annuel en %, durée en mois */
const loanMonthly = (cap, rate, n) => { const r = (Number(rate) || 0) / 1200; if (!(cap > 0) || !(n > 0)) return 0; return r2(r ? cap * r / (1 - Math.pow(1 + r, -n)) : cap / n); };
function simBuild(hyps) {
  const B = Store.d, v = {...B, sch: {...B.sch}, bud: {...B.bud}, bdg: {...B.bdg}, acc: {...B.acc}}, t = today();
  for (const h of hyps) {
    if (h.t === "add" || h.t === "credit") { const d = h.date && h.date > t ? h.date : t, id = "sch_sim_" + h.hid;
      const cr = h.t === "credit", n = cr ? Math.round((Number(h.years) || 0) * 12) : null, amt = cr ? -r2(loanMonthly(h.capital, h.rate, n) + (Number(h.ins) || 0)) : h.amount;
      const acc = !cr && h.card && v.acc[h.card] ? h.card : h.acc;
      v.sch[id] = {k: "sch", id, account: acc, name: h.name || (cr ? "Crédit" : "Hypothèse"), amount: amt, splits: [h.to ? {to: h.to, amount: amt} : {cat: null, amount: amt}], pay: h.to ? "virement" : h.card ? "cb" : "prelevement", freq: !cr && SIM_FREQ[h.every] ? SIM_FREQ[h.every] : {n: 1, u: "m"}, next: d, anchor: Number(d.slice(8)), start: d, end: null, left: cr ? n : h.every === "once" ? 1 : null, auto: false, paused: false, skips: [], ...(h.prorata ? {prorata: true} : {})};
      continue; }
    if (h.t === "bud") { const st = ym(h.date && h.date > t ? h.date : t) + "-01", bid = "bdg_sim_" + h.hid;
      v.bdg[bid] = {k: "bdg", id: bid, name: h.name || "Budget", emoji: "🎯", color: BUD_COLORS[0], accounts: h.acc ? [h.acc] : [], noCards: false, hidden: false, prorata: !!h.prorata, remaining: true, remAcc: null, payWith: null, order: 999, start: st, end: null, warnAt: 0};
      v.bud["bud_sim_" + h.hid] = {k: "bud", id: "bud_sim_" + h.hid, budget: bid, cat: "cat_sim_" + h.hid, label: h.name || "Budget", amount: Math.abs(Number(h.amount) || 0), income: false, carry: false, start: st, end: null, dur: {n: 1, u: h.per === "y" ? "y" : "m"}, hist: [], ...(h.prorata ? {prorata: true} : {})};
      continue; }
    if (h.t === "pr") { const sm = v.set.set_main || {}, P0 = sm.prorata; if (!P0) continue;
      v.set = {...(v.set || B.set), set_main: {...sm, prorata: {...P0, incomes: [...(P0.incomes || []).filter(x => x.from < h.from), {from: h.from, me: Number(h.me) || 0, partner: Number(h.partner) || 0}]}}};
      continue; }
    if (h.k === "loan") { const l = B.acc[h.id], L = l?.loan; if (!L) continue; const from = h.from && h.from > t ? h.from : t;
      v.acc[h.id] = {...l, loan: h.t === "del" ? {...L, stop: from} : {...L, pays: [...(L.pays || []).filter(x => x.from < from), {from, rate: Math.abs(h.amount)}]}};
      continue; }
    const r = B[h.k || "sch"]?.[h.id]; if (!r) continue;
    if (h.t === "del" && h.k === "bud") { const fp = (h.from ? ym(h.from) : ym(t)) + "-01"; v.bud[h.id] = {...r, end: addDays(fp, -1), simEnd: true}; continue; }
    if (h.t === "del") { if (h.from && r.next && h.from > r.next) v.sch[h.id] = {...r, end: addDays(h.from, -1)}; else delete v.sch[h.id]; continue; }
    if (h.t === "chg" && (h.k || "sch") === "sch") {
      /* v109 : on peut aussi changer la fréquence (once = une seule fois), le compte et le prorata */
      const fq = h.every ? (h.every === "once" ? {freq: {n: 1, u: "m"}, left: 1} : {freq: SIM_FREQ[h.every] || r.freq, left: null}) : {};
      const ex = {...schScaled(r, h.amount), ...fq, ...(h.acc && h.acc !== r.account ? {account: h.acc} : {}), ...(h.prorata != null ? {prorata: !!h.prorata} : {}), ov: {}};
      if (h.from && r.next && h.from > r.next) { const d = h.every ? h.from : simFirst(r, h.from); v.sch[h.id] = {...r, end: addDays(d, -1)}; v.sch[h.id + "_sim"] = {...r, ...ex, id: h.id + "_sim", next: d, start: d, anchor: h.every ? Number(d.slice(8)) : r.anchor, skips: []}; }
      else { const d = h.every && h.from ? h.from : r.next; v.sch[h.id] = {...r, ...ex, ...(h.every && h.from ? {next: d, anchor: Number(d.slice(8))} : {})}; }
      continue; }
    if (h.t === "chg" && h.k === "bud") { const fp = (h.from ? ym(h.from) : ym(t)) + "-01";
      v.bud[h.id] = {...r, hist: [...(r.hist || []).filter(x => x.from < fp), {from: fp, amount: h.amount}], ov: Object.fromEntries(Object.entries(r.ov || {}).filter(([k]) => k < fp))}; }
  }
  return v;
}
const simKey = hyps => Store.v + ":" + JSON.stringify(hyps);
/* la vue « réel + hypothèses », partage du Joint (prorata) refait dedans comme Pécule le ferait en vrai */
function simView(hyps) {
  const key = simKey(hyps); if (SIM_C.key === key) return SIM_C.v;
  let v = simBuild(hyps);
  const pr = withView(v, "b" + key, () => prOn() ? prWant() : []);
  if (pr.length) { v = {...v, sch: {...v.sch}}; for (const [op, o] of pr) { if (op === "del") delete v.sch[o.id]; else v.sch[o.id] = o; } }
  SIM_C.key = key; SIM_C.v = v; return v;
}
/* ce qu'une hypothèse touche n'existe plus, ou a changé en vrai depuis : Pécule le dit, tu décides (garder ou retirer) */
function simStale(h) {
  if (h.t === "add" || h.t === "credit" || h.t === "bud" || h.t === "pr") return null;
  if (h.k === "loan") { const L = Store.d.acc[h.id]?.loan; if (!L) return "gone"; return h.t === "chg" && h.was != null && Math.abs(loanPay(L) - Math.abs(h.was)) > 0.004 ? "changed" : null; }
  const r = Store.d[h.k || "sch"]?.[h.id]; if (!r) return "gone";
  if (h.t === "chg" && h.was != null) { const now = h.k === "bud" ? baseAmt(normLine(r), ym(today()) + "-01") : r.amount; if (Math.abs(now - h.was) > 0.004) return "changed"; }
  return null;
}
const loanPay = L => rateAt(L.pays, today(), L.payment);
/* les prêts (Comptes › le prêt) : leur échéance est calculée par Pécule, elle n'est pas dans l'échéancier */
const simLoans = () => Object.values(Store.d.acc).filter(l => l.type === "pret" && l.loan?.payment && l.loan.from && l.loan.first && !l.hidden && -balance(l.id) > 0.004);
const simRecurring = hyps => hyps.some(h => h.t === "del" || h.t === "chg" || h.t === "credit" || h.t === "bud" || h.t === "pr" || (h.t === "add" && h.every !== "once"));
const monthsTo = (a, b) => Math.max(1, daysBetween(a, b) / 30.44);
/* seuils d'un compte : découvert (autorisé ou 0 €) = ça ne passe pas ; « Alerte sous… » = ça passe de justesse */
const simFail = a => a.overdraft ? -Math.abs(Number(a.overdraft)) : 0;
const simWarn = a => a.warn != null && a.warn !== "" && !isNaN(Number(a.warn)) ? Number(a.warn) : null;
function simResult(hyps, months, until) {
  const t = today(), end = until && until > t ? until : addMonths(t, months), accs = accList().filter(a => a.type !== "pret" && a.type !== "carte"), ids = accs.map(a => a.id);
  const calc = () => { const o = {}; for (const id of ids) o[id] = dailySeries([id], t, end).filter(p => p[0] >= t); return o; };
  const real = calc(), v = hyps.length ? simView(hyps) : null, sim = v ? withView(v, "s" + simKey(hyps), calc) : real;
  const per = {};
  for (const id of ids) { const a = real[id], b = sim[id]; if (!a.length || !b.length) continue;
    let lo = 0, rlo = 0, neg = null; for (let i = 0; i < b.length; i++) { if (b[i][1] < b[lo][1]) lo = i; if (a[i] && a[i][1] < a[rlo][1]) rlo = i; if (neg == null && b[i][1] < -0.004 && (!a[i] || a[i][1] >= -0.004)) neg = i; }
    per[id] = {id, real: a, sim: b, low: b[lo], rlow: a[rlo], end: b[b.length - 1][1], rend: a[a.length - 1][1], neg: neg == null ? null : b[neg], changed: b.some((p, i) => a[i] && Math.abs(p[1] - a[i][1]) > 0.004)}; }
  for (const x of Object.values(per)) { const a = A().acc[x.id]; x.fail = simFail(a); x.warn = simWarn(a);
    x.neg = null; for (let i = 0; i < x.sim.length; i++) if (x.sim[i][1] < x.fail - 0.004 && !(x.real[i] && x.real[i][1] < x.fail - 0.004)) { x.neg = x.sim[i]; break; }
    /* « ne passe pas » : tes hypothèses font passer un jour sous le découvert ; « de justesse » : sous ton alerte (sans découvert) */
    const worse = (i, lim) => x.sim[i][1] < lim - 0.004 && x.sim[i][1] < (x.real[i]?.[1] ?? Infinity) - 0.5;
    x.badAt = null; x.tightAt = null;
    for (let i = 0; i < x.sim.length; i++) { if (!x.badAt && worse(i, x.fail)) x.badAt = x.sim[i]; if (!x.tightAt && x.warn != null && worse(i, x.warn)) x.tightAt = x.sim[i]; }
    x.tight = !x.badAt && !!x.tightAt;
    /* objectif d'épargne : quand il est atteint, en vrai et avec tes hypothèses */
    if (a.goal > 0) { const at = ser => (ser.find(p => p[1] >= a.goal) || [null])[0]; x.goal = {v: a.goal, sim: at(x.sim), real: at(x.real)}; } }
  const bad = Object.values(per).filter(x => x.badAt).sort((x, y) => x.badAt[0].localeCompare(y.badAt[0]));
  const tight = Object.values(per).filter(x => x.tight).sort((x, y) => x.tightAt[0].localeCompare(y.tightAt[0]));
  const rec = simRecurring(hyps); let need = 0, worst = bad[0] || null;
  /* ce qui manque : seulement le découvert que tes hypothèses ajoutent (pas celui que ta vraie gestion prévoit déjà) */
  const extra = (x, i) => Math.max(0, x.fail - x.sim[i][1]) - Math.max(0, x.fail - (x.real[i]?.[1] ?? x.fail));
  const h0 = hyps.reduce((m, h) => { const d = h.from || h.date || t; return d < m ? d : m; }, "9999"), st = h0 > t && h0 !== "9999" ? h0 : t;
  if (worst) { worst.sim.forEach((p, i) => { const e = extra(worst, i); if (e > 0) need = Math.max(need, rec ? e / monthsTo(st, p[0]) : e); }); need = Math.ceil(need / 10) * 10; }
  const changed = Object.values(per).filter(x => x.changed).sort((x, y) => x.low[1] - y.low[1]);
  /* partage : ta part et celle de l'autre personne, le mois où la dernière hypothèse commence */
  let share = null;
  if (v && prOn()) { const start = hyps.reduce((m, h) => { const d = h.from || h.date || t; return d > m ? d : m; }, t), k = ym(start > end ? end : start);
    const a = prMonth(k), b = withView(v, "s" + simKey(hyps), () => prMonth(k));
    if (Math.abs(b.mine - a.mine) > 0.5 || Math.abs(b.hers - a.hers) > 0.5) share = {k, me: r2(b.mine - a.mine), her: r2(b.hers - a.hers), r: b.r}; }
  /* ce que tu pourras dépenser chaque mois (compte de l'accueil) : ton restant d'aujourd'hui + ce que tes hypothèses changent par mois, une fois commencées */
  let rest = null; const mainId = mainAcc(), mx = per[mainId];
  if (mx && rec && v) { try { const r0 = glanceState(mainId).eomB, i0 = Math.max(0, mx.sim.findIndex(p => p[0] >= st)), L = mx.sim.length - 1, m = monthsTo(mx.sim[i0][0], mx.sim[L][0]);
    if (L > i0 && m >= 1) rest = {acc: mainId, real: r0, sim: r2(r0 + ((mx.sim[L][1] - mx.sim[i0][1]) - (mx.real[L][1] - mx.real[i0][1])) / m)}; } catch (e) { rest = null; } }
  return {ids, per, bad, tight, worst, need, rec, changed, share, months, end, rest, until: worst ? (worst.neg || worst.low)[0] : null};
}
/* ============ Filet de sécurité des données (v79) ============
   - l'enregistrement sur l'appareil ne peut plus échouer en silence (Store.saveErr → bandeau rouge) ;
   - des données présentes mais illisibles au démarrage ne sont jamais remplacées (Store.bad → écran « Récupérer mes données », copie dans pecule-secours) ;
   - une copie à part (hors de pecule-local) juste avant chaque nouvelle version de l'app (« maj ») et avant chaque grosse opération (« op » :
     restauration, import iCompta, effacement, retour à une copie). Réglages › Sauvegarde › Copies de sécurité. */
const LS_MAIN = "pecule-local", LS_SOS = "pecule-secours", LS_RUN = "pecule-run", COPY_SLOTS = ["maj", "op"];
const copyKey = s => "pecule-copie-" + s;
const nowLocal = () => { const d = new Date(); return iso(d) + "T" + pad(d.getHours()) + ":" + pad(d.getMinutes()); };
function copyInfo(slot) { try { const i = JSON.parse(localStorage.getItem(copyKey(slot) + "-info") || "null"); return i && i.at && localStorage.getItem(copyKey(slot)) ? {...i, slot} : null; } catch { return null; } }
const copies = () => COPY_SLOTS.map(copyInfo).filter(Boolean).sort((a, b) => b.at.localeCompare(a.at));
const copyDocs = slot => { try { const l = JSON.parse(localStorage.getItem(copyKey(slot)) || "null"); return Array.isArray(l) ? l : null; } catch { return null; } };
function makeCopy(slot, info) {
  const docs = Store.all(); /* sans les copies mensuelles */
  try { localStorage.setItem(copyKey(slot), JSON.stringify(docs)); localStorage.setItem(copyKey(slot) + "-info", JSON.stringify({...info, at: nowLocal(), count: docs.length})); return true; }
  catch (e) { try { localStorage.removeItem(copyKey(slot)); localStorage.removeItem(copyKey(slot) + "-info"); } catch {} console.warn("copie de sécurité impossible", e); return false; }
}
function dropCopies() { let n = 0; for (const s of COPY_SLOTS) { try { if (localStorage.getItem(copyKey(s))) n++; localStorage.removeItem(copyKey(s)); localStorage.removeItem(copyKey(s) + "-info"); } catch {} } return n; }
const copyLabel = c => c.why === "maj" ? (c.from ? `Avant la mise à jour ${c.from}\u00a0→\u00a0${c.to}` : `Avant la version ${c.to}`) : c.why === "import" ? "Avant l'import iCompta" : c.why === "effacement" ? "Avant l'effacement" : c.why === "retour" ? "Avant le retour à une copie" : "Avant la restauration";
const copyWhen = c => dayShort(c.at.slice(0, 10)) + " à " + Number(c.at.slice(11, 13)) + " h " + c.at.slice(14, 16);
/* Remplace toutes les données (sauf les copies mensuelles) par docs : restauration d'un fichier ou retour à une copie */
async function replaceAll(docs) {
  docs = docs.filter(d => d && KINDS.includes(d.k) && d.k !== "bak");
  const keep = new Set(docs.map(d => d.k + "|" + d.id)), same = d => JSON.stringify(A()[d.k]?.[d.id]) === JSON.stringify(d);
  const gone = Store.all().filter(d => !keep.has(d.k + "|" + d.id));
  await Store.bulk([...gone.map(d => ["del", d]), ...docs.filter(d => d.k !== "set" && !same(d)).map(d => ["put", d])]);
  for (const d of docs.filter(d => d.k === "set")) if (!same(d)) await Store.put(d);
}

/* ============ Historique : annuler à tout moment ============ */
const UI_KEYS = new Set(["prevSpan", "lastExport", "bakSnooze", "guideDone", "theme", "dashSpan", "glanceSpan", "planUntil", "mainAcc", "runMode", "hIgnore", "repAcc", "hidePlanned", "bdgAcc", "accSort", "accFlt", "txSort", "half50Sent"]);
const Hist = {
  list: (() => { try { return JSON.parse(localStorage.getItem("pecule-hist") || "[]"); } catch { return []; } })(),
  cur: null, timer: null, off: 0, ls: new Set(), last: null,
  save() { try { localStorage.setItem("pecule-hist", JSON.stringify(this.list.slice(0, 40))); } catch {} },
  emit() { this.ls.forEach(f => f()); },
  rec(k, id, prev, after) {
    if (this.off || k === "bak" || k === "sim" || !Store.ready) return;
    prev = prev ? JSON.parse(JSON.stringify(prev)) : null; after = after ? JSON.parse(JSON.stringify(after)) : null;
    if (JSON.stringify(prev) === JSON.stringify(after)) return;
    if (k === "set" && prev && after) { const ch = new Set([...Object.keys(prev), ...Object.keys(after)].filter(x => JSON.stringify(prev[x]) !== JSON.stringify(after[x]))); if ([...ch].every(x => UI_KEYS.has(x))) return; }
    if (!this.cur) this.cur = {id: uid("h"), at: new Date().toISOString(), ops: []};
    const o = this.cur.ops.find(x => x.k === k && x.id === id);
    if (o) o.after = after; else this.cur.ops.push({k, id, prev, after});
    clearTimeout(this.timer); this.timer = setTimeout(() => this.close(), 500);
  },
  close() {
    const c = this.cur; this.cur = null; if (!c) return;
    c.ops = c.ops.filter(o => JSON.stringify(o.prev) !== JSON.stringify(o.after)); if (!c.ops.length) return;
    c.label = histLabel(c); this.list = [c, ...this.list].slice(0, 40); this.save(); this.last = {id: c.id, until: Date.now() + 8000}; this.emit();
    setTimeout(() => this.emit(), 8100);
  },
  canUndo(c) { return c.ops.every(o => JSON.stringify(A()[o.k]?.[o.id] || null) === JSON.stringify(o.after)); },
  async undo(c) {
    this.close(); this.off++;
    try { for (const o of [...c.ops].reverse()) await (o.prev ? Store.put(o.prev) : Store.del({k: o.k, id: o.id})); }
    finally { this.off--; }
    this.list = this.list.filter(x => x.id !== c.id); this.last = null; this.save(); this.emit(); toast("Annulé : " + c.label.toLowerCase());
  },
};
const H_KIND = {tx: "opération", sch: "échéance", bdg: "budget", bud: "enveloppe de budget", acc: "compte", cat: "catégorie", set: "réglages", rule: "règle", per: "personne", stmt: "relevé"};
function histLabel(c) {
  if (c.ops.filter(o => o.k === "cat").length > 5) return "Réorganisation des catégories (" + c.ops.length + " éléments)";
  const main = c.ops.find(o => o.k === "tx" || o.k === "sch") || c.ops.find(o => o.k !== "set") || c.ops[0];
  const d = main.after || main.prev || {}, nm = d.name ? " « " + d.name + " »" : "", kind = H_KIND[main.k] || "élément";
  const verb = !main.prev ? "Ajout" : !main.after ? "Suppression" : "Modification";
  return verb + " " + (["opération", "échéance", "enveloppe de budget", "catégorie", "règle", "personne"].includes(kind) ? "d'une " : kind === "réglages" ? "des " : "d'un ") + kind + nm + (c.ops.length > 1 ? " (+" + (c.ops.length - 1) + ")" : "");
}

let memoV = -1; const memoM = new Map();
const memo = (key, fn) => { const v = Store.v + "|" + SIM.key; if (memoV !== v) { memoM.clear(); memoV = v; } if (!memoM.has(key)) memoM.set(key, fn()); return memoM.get(key); };

/* Toasts */
const Toasts = { list: [], ls: new Set() };
function toast(t) { const id = uid("t"); Toasts.list = [...Toasts.list, {id, t}]; Toasts.ls.forEach(f => f()); setTimeout(() => { Toasts.list = Toasts.list.filter(x => x.id !== id); Toasts.ls.forEach(f => f()); }, 2800); }

