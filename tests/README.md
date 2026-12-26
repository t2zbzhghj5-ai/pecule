# Batterie de tests de Pécule

À lancer **avant chaque mise à jour** de l'app. Elle ouvre Pécule dans un navigateur automatisé
(Chromium), au 11 novembre 2026, et vérifie l'app de bout en bout.

```
pip install playwright && playwright install chromium   # une seule fois
python3 tests/run_tests.py                              # tout, sur 4 navigateurs à la fois (environ 7 min)
python3 tests/run_tests.py -j 1                         # un test après l'autre (environ 25 min)
python3 tests/run_tests.py -k cartes                    # seulement les tests dont le nom contient « cartes »
python3 tests/run_tests.py --icompta /chemin/fichier.cdb  # en plus : comparaison avec un vrai fichier iCompta
```

Avant et après chaque publication :

```
python3 tests/verifier_publication.py          # avant de pousser : versions, syntaxe et NEWS, données personnelles
python3 tests/verifier_publication.py --apres  # après avoir poussé : GitHub Pages a bien publié le commit
```

La liste des mots à ne jamais publier (prénoms, numéros de carte…) est dans `tests/out/mots-interdits.txt`,
un par ligne : elle reste sur la machine (jamais dans Git). Seules les lignes ajoutées depuis la version en
ligne sont vérifiées.

Aucune donnée personnelle ici : `fixture_icompta.py` fabrique un fichier iCompta **inventé**
(Courant, Joint, Livret, trois cartes à débit différé, un prêt, échéances, budgets, 50/50 avec « Claire »)
à partir de la seule structure des tables (`icompta-schema.sql`). Un vrai fichier passé avec `--icompta`
reste sur la machine ; rien n'est écrit dans le dépôt (`tests/out/` est ignoré par Git).

## Ce qui est vérifié

| Test | Vérifie |
|---|---|
| `import_fictif_soldes` | Import « opérations en cours » : solde projeté de chaque compte = iCompta, à 5 dates |
| `import_fictif_historique` | Import complet : mêmes soldes |
| `import_fictif_details` | Échéance annuelle hors fenêtre, échéance limitée, prévue passée, annulée, ponctuelle, catégories mixtes |
| `budgets_reste` | Reste de chaque budget = projection d'iCompta, de novembre à février |
| `cartes_coherence` | Validé + à valider + prévus = prochain débit ; même montant sur l'accueil et dans « Choisir un compte » |
| `ecrans_iphone` | Tous les onglets, écrans et fenêtres sur iPhone : aucune erreur, aucun NaN, pas de débordement |
| `ecrans_mac_sombre` | Idem sur grand écran, thème sombre, menu latéral |
| `saisie_assistant` | Bouton + (une seule page) : dépense, revenu, virement ; catégorie et soldes |
| `carte_debit_ecart` | v91 : débit de carte validé plus petit que prévu : les achats des derniers jours qui font l'écart sont cochés, « Valider et passer 1 achat au 4 janv. » leur donne une date de débit au 1er déc., le débit de janvier les reprend |
| `fusion_deux_cotes` | v94 : fusion de virements entre deux comptes de l'app : même ligne des deux côtés (« Virements du Courant » / « Virements vers Joint »), la feuille le dit, une fusion v93 n'est jamais changée au démarrage (v95) et ne passe des deux côtés que si on l'enregistre soi-même, « Séparer » depuis l'autre côté sépare les deux |
| `fusion_manuelle` | v93 : fusion faite à la main (rien sans demande) : sélection de 3 lignes du 1er déc. du Joint › « Fusionner » (nom proposé, total coché, nom qui suit les cases), une seule ligne avec 3 parts et le solde « puis » de la dernière, le Courant inchangé, « Fusionnée dans… » dans la fiche d'une part, « Valider les 3 » d'un geste (échéances créées validées, échéance avancée), le relevé coche la fusion d'un coup, « Séparer » |
| `fusion_jours_differents` | v102 : une seule ligne cochée ouvre « Fusionner », qui montre les autres jours (« Plus tôt », « Plus tard ») ; fusion de deux versements du 1er et du 3 déc. au jour choisi (le 2) : les parts gardent leur date, une seule ligne avec le total et le solde « puis » de l’ensemble |
| `saisie_une_page` | v96 (maquette A « Écris, c'est tout ») : grand champ, « Encore une fois ? » (habitudes, une touchée écrit son nom (v97 : sans montant) et choisit son compte), mots compris colorés, pastilles « Pécule a compris » qui se changent, compte proposé = premier dans l'ordre (toutes les pastilles de comptes dans l'ordre), virement grisé sans compte d'arrivée, « Plus d'options » reprend la saisie, libellé connu proposé dans la barre (v97), deux lignes = deux opérations |
| `saisie_propositions` | v97 (maquette A « la barre propose la suite ») : barre dans le champ du + : mots déjà utilisés dès la 1re lettre (libellés, comptes, cartes, catégories, jours), jamais de montant ; après le montant « Pour quoi ? », « Payé avec ? » (tous les comptes), « Quand ? » ; un toucher écrit le mot ; « carte p » → la carte ; après « vers » les comptes seulement ; « Autre date… » ; enregistré seulement au bouton |
| `creation_compte_pas_a_pas` | v98 (maquette C) : nouveau compte en étapes (type, nom et couleur, solde à la date choisie, découvert autorisé) ; la fiche montre « Solde au <date choisie> » ; carte à débit immédiat : l'achat saisi sur la carte va sur son compte, la carte n'a pas de solde, sa page liste ses achats ; plafond prévenu à 80 % ; découvert dépassé prévenu |
| `creation_options` | v98 : livret (taux, plafond Livret A, objectif en barre), porte-monnaie (« vers Porte-monnaie » après « retrait »), carte à débit différé, prêt (mensualité calculée), compte joint sans partage |
| `page_compte_30_jours` | v143 : courbe des 30 prochains jours sur la page d'un compte : mêmes montants que Prévisions, passages sous zéro datés, point le plus bas, toucher ouvre les Prévisions du compte |
| `mode_sombre_noir` | v144 : mode sombre en noir profond, cartes en gris neutre, barre d'état du téléphone ; mode clair inchangé |
| `budget_reglages` | v142 (maquette B) : tous les réglages d'un budget sur une page de questions ; enregistrer sans rien toucher ne change rien ; mois de départ et de fin, alerte, reste, catégories, date à part, comptes, plus d'options, suppression |
| `creation_budget_pas_a_pas` | v98 (maquette C) : nouveau budget en 3 étapes (pour quoi, combien, sur quels comptes), aperçu, « une seule fois », « me prévenir à 80 % » |
| `echeance_pas_a_pas` | v99 (maquette A) : nouvelle échéance en 4 étapes (genre, quoi et combien, quand, jusqu'à quand + sauf en + aperçu), « Retour » garde les choix ; revenu annuel ; virement sans cartes |
| `saisie_texte_comprend` | v96 : ce que le texte du + comprend (montant, nom, catégorie, compte, « cb/carte + mot », virement « vers », revenu, jours, « le 28 » passé, 50/50, plusieurs lignes, notification, « chaque mois » → échéance à vérifier) ; rien sans le bouton |
| `pas_de_zoom_saisie` | iPhone (écran tactile) : tous les champs du + et du formulaire sont en 16 px au moins, pour que Safari ne zoome pas en les touchant |
| `fiche_saisie` | Fiche de saisie (maquette A) : bloc du montant, 4 lignes, options ; champs retirés absents ; « Déjà passée à la banque » valide ; date de débit seulement pour une carte |
| `saisie_autre_date` | Bouton + : « Autre date… » dans un autre mois (dépense) et 1re date d'une échéance (« Échéance », en bas du +) gardées même si le champ change sans événement (comme sur l'iPhone) |
| `saisie_texte_et_suggestions` | Champ de texte en haut du + : « Boulangerie 4,20 € hier » : montant, libellé et date remplis ; libellés proposés dès la 1re lettre |
| `saisie_echeance` | (v99 : par la nouvelle échéance pas à pas) Bouton + › « Échéance » : la fiche reprend la saisie ; fin avant la prochaine refusée ; création et occurrences |
| `cinquante_cinquante` | 50/50 ajouté au virement et à l'opération de la partenaire ; décocher ; mois suivant en prévu |
| `cinquante_cinquante_depuis_le_courant` | 50/50 : un livret qui vire parfois vers le joint en fin de mois n'est jamais pris pour le compte d'où part ta moitié |
| `cinquante_cinquante_sans_compte_joint` | Compte joint indiqué explicitement, jamais deviné par son nom : sans compte joint (cas d'une autre utilisatrice), rien du 50/50 ; l'interrupteur « Compte joint » de la fiche du compte l'active |
| `compte_joint_import_et_mise_a_jour` | Import iCompta : réponse à « Un de ces comptes est-il un compte joint ? » enregistrée ; mise à jour : le compte où des dépenses 50/50 sont déjà cochées est marqué joint |
| `ventilation_part_negative` | Ventilation : part négative (bouton ±), équilibre sur la somme signée, signe conservé à la réouverture |
| `ventilation_avec_virement` | Ventilation : « + Ajouter un virement » (part vers un autre compte, dépense ou revenu, signe ±), soldes des deux comptes, compte conservé |
| `compte_joint_prorata` | Prorata des salaires : réglage, cases « Au prorata » (échéance du joint, enveloppe du joint, pas hors joint), total (annuelle lissée, rentrée déduite), deux lignes par mois, ligne validée figée, écran |
| `verifications_donnees` | Question 50/50 posée une fois sur l'accueil ; Vérifications : 50/50 sur un livret, carte sans compte débité, opération liée à un compte supprimé, ventilation fausse, livret négatif, budget périmé (« Nettoyer ») ; aucun signalement sur un fichier propre |
| `import_echeances_semaines_et_montant` | Import iCompta : échéance toutes les 4 semaines (unité iCompta 1 = semaine) et montant porté par l'échéance elle-même (« useSumOfSplits » à 0) |
| `valider_supprimer_annuler` | Valider une opération, la supprimer, annuler |
| `valider_virement` | Virement entre tes comptes : un geste valide (ou dé-valide) les deux côtés |
| `reorganiser_comptes` | Comptes › Réorganiser : cartes sous leur compte, ↑/↓ entre voisines affichées, l'accueil suit |
| `menus_comptes_dans_l_ordre` | Les menus déroulants de comptes suivent l'ordre de l'écran Comptes (chaque compte suivi de ses cartes), même si l'ordre enregistré est désordonné |
| `echeancier_choix_du_compte` | Échéancier : même menu « Choisir un compte » que l'accueil (cartes sous leur compte), choix propre à l'échéancier |
| `rentrees_et_solde_de_depart` | Accueil sans « Prochaine rentrée » ; avertissement quand on change le solde de départ (signe) |
| `icones_categories` | Icônes des catégories choisies d'après le nom, modifiables, pictogrammes à la saisie et dans les réglages |
| `etat_prevue` | État « Prévue » choisi à la main (formulaire, modification groupée), rond de statut qui la repasse en créée, comptée « à venir » dans les budgets avec le même total |
| `budgets_par_compte` | Budgets : menu « Choisir un compte » (le compte et ses cartes, ou « Tous les comptes »), prêts absents du menu, choix retenu après réouverture |
| `restant_mois_suivant` | Fin du restant « le 24 du mois suivant » (fenêtre « jusqu'au … ») : accueil = solde prévu ce jour-là, débit carte du 4 compris ; dates des mois suivants ; les autres comptes ne changent pas |
| `alerte_cinquante_cinquante` | Alerte 50/50 : bandeau sur l'accueil quand la ligne de la partenaire change, détail (dernier envoi, nouveau, retiré), message prêt à copier (presse-papiers), « C'est envoyé », plus d'alerte une fois la ligne validée |
| `previsions_variation` | Prévisions : sous le montant, l'écart avec la barre d'avant (entourée) ou avec aujourd'hui pour la première, mis à jour quand on touche une barre |
| `reglages_clarte` | Réglages (passage clarté) : carte d'état (points à regarder, sauvegarde, tout est en ordre), parties Organisation / Partage / Données, menus Compte joint et Importer |
| `accueil_comptes_sans_cartes` | v140 (maquette E) : comptes en cercles sur l'accueil, jamais une carte ni un prêt ; toucher un petit cercle le passe en grand avec ses budgets ; livret (v141) = même calcul que les autres comptes, enveloppe lointaine pas retirée avant sa date, date au choix ; « Voir le compte » |
| `comptes_solde_valide_cartes` | Écran Comptes et en-tête d'une carte : solde validé (comme les comptes), l'encours en complément |
| `echeance_date_de_fin` | Plus aucune occurrence après la date de fin (prochaine date, prévisions) ; fin visible dans l'échéancier ; au prorata, une échéance ne compte ni avant son début ni après sa fin |
| `echeance_sauf_mois` | « Sauf en » : échéance mensuelle qui saute août chaque année ; réglée dans Modifier, sans bandeau « Annuler » (historique dans Réglages) ; aucune occurrence en août, prochaine date de juillet à septembre ; ligne, total 11/12 et fiche de l'échéancier ; prorata à 0 € en août |
| `barre_du_bas_apres_saisie` | Après une saisie validée, barre du bas entière ; page plus haute que l'écran (bogue d'iOS après le clavier) : la barre remonte d'autant ; clavier ouvert : rien ne bouge |
| `mise_a_jour` | Même numéro dans l'app et sw.js ; « Rechercher » quand tout est à jour ; bandeau sur l'accueil et ligne des Réglages quand une version plus récente est en ligne ; « Mettre à jour » recharge ; « Nouveautés » une seule fois |
| `design_enveloppes` | Maquette R : restant dans un bloc jaune (rose sous zéro), tuiles et budgets pastel, Prévisions dans le bloc jaune ; clair et sombre lisibles |
| `enveloppe_datee` | Ligne passée en « Date de dépense » : reste retiré à la date, dépense rattachée déduite (500 € comptés une fois), période finie → reste réservé et question « Que veux-tu en faire ? » (garder pour l'an prochain, mettre sur une autre enveloppe) |
| `budget_annuel_date` | Budget annuel sans date : « Ajouter une date » sur la vignette (pas sur un mensuel), fiche partant de la fin de période, date enregistrée chaque année, reste retiré à la date, carte en ligne avec puce ; « Une seule fois » refuse une date passée |
| `valider_date_future` | Valider une opération datée après aujourd'hui : question « Passée à la banque aujourd'hui ? » (rond de statut, fiche) ; « Garder » ne change rien, « La dater d'aujourd'hui » la compte dans le solde validé ; carte : date de débit gardée ; rien pour une opération déjà datée |
| `montant_fiche_entier` | Fiche de saisie : le grand montant s'affiche en entier (ni rogné ni collé au « € ») et avec ses centimes (58,10) |
| `virement_deux_categories` | Virement à deux catégories (v70) : fiche « Au départ / À l'arrivée », catégorie d'arrivée reprise de celle du départ puis changée, « il reste A → B » de chaque côté ; l'enveloppe du départ diminue, celle de l'arrivée augmente, sans dépense (budgets, Analyses, bilan) ; écrans du budget et vignettes ; échéance comptée chaque mois ; un virement à la seule catégorie de départ reste compté en dépense |
| `alimenter_plusieurs_budgets` | v71 : arrivée d'un virement répartie entre plusieurs budgets (dernière part = le reste, total faux refusé) ; revenu « Alimente le budget » (ajouté au montant, reste un revenu dans les Analyses), choix repris de la dernière fois pour le même libellé ; revenu réparti avec un choix par part ; échéance qui alimente chaque mois |
| `budgets_ordre` | Budgets › « Réorganiser » : ↑/↓ change l'ordre des vignettes parmi celles du même compte, ordre gardé |
| `regrouper_budgets` | Trois budgets annuels sur la même catégorie : une dépense sans budget précis est déduite des trois ; « Regrouper » en fait un budget à sous-catégories (échéance rattachée suivie, dépense classée), chaque enveloppe ne compte plus que ses dépenses ; « Pour quel séjour ? » dans la fiche et le + |
| `soldes_courants_ordre` | Opérations d'un compte sur 12 mois, tri ancien → récent puis l'inverse : chaque « puis … » = ligne d'avant + montant, même avec plusieurs opérations prévues le même jour |
| `accueil_a_valider_solde` | Accueil, « À valider » : chaque opération en retard affiche « puis … », du solde validé à la dernière, enchaîné avec les suivantes |
| `budgets_enveloppe` | Budgets façon enveloppe : liste avec « Il te reste à dépenser », montant changé d'un geste (ce mois-ci seulement, à partir de ce mois, à partir du mois prochain), barres des derniers mois, report, budget à plusieurs catégories, autre mois |
| `budgets_report` | Report du reste : rien n'est reporté depuis les mois d'avant Pécule ; un dépassement du mois en cours se reporte |
| `budgets_suivent_les_saisies` | Dépense par carte → budget de sa catégorie ; changer de catégorie change de budget ; rattachement périmé ignoré |
| `valider_echeance` | Valider une échéance à venir : opération créée, échéancier avancé, soldes inchangés |
| `supplement_prorata` | v115 : supplément mensuel d'un budget au prorata : payé par l'autre seulement (sa part +100, la mienne inchangée), au prorata, suppression |
| `vacances_scolaires` | v114 : une enveloppe datée suit les vacances scolaires (zone C) : fiche, dates de chaque année, reste retiré ce jour-là, repère 🎒, retour à une date fixe |
| `etsi_previsions` | v113 : Prévisions › « Et si… ? » : loyer modifié, budget enlevé ; barres = calcul de Prévisions dans la vue simulée, compta en pointillés, rien d'écrit, « Ma compta » efface |
| `simulation_retiree` | v111 : la page Simuler est retirée (plus d'entrée dans Réglages ni Analyses) |
| `simulation_etape1` | v107-108, Simuler étape 1 : s'ouvre sans hypothèse (« Identique à ta compta », un scénario enregistré n'est pas appliqué) ; pour chaque compte, les points de Simuler sont exactement les barres de Prévisions lues à l'écran (même jour d'arrêt) ; chiffre de fin affiché ; « Arrêté au » le 10 ; « Jour par jour » ; graduations ; toucher la courbe ; rien n'est écrit |
| `simulation_etape2` | v109, Simuler étape 2 (échéancier en miroir) : loyer modifié dès une date (étiquette, ancien montant barré, courbe « ta compta » en pointillé, partage refait : Joint à l'équilibre, Courant en baisse) ; fréquence trimestrielle et compte changés (« déplacée », comptée sur le Courant) ; enlever puis « Rétablir » ; échéance ajoutée ; budgets modifié, enlevé, ajouté ; aucun texte coupé à 320 px ; enregistrer, rouvrir après rechargement (la page s'ouvre sur ta compta) ; ta compta jamais modifiée |
| `simulation_budget_enleve` | v110 : enlever un budget dans Simuler fait remonter la courbe de son compte (mensuel, annuel, enveloppe datée sur un livret) ; ta compta ne change pas |
| `simulation_moteur` | moteur des hypothèses (étape 2) : loyer au prorata (partage refait), achat, virement, crédit, budget, dépense au prorata, salaires du prorata, carte à débit différé, prêt changé ou arrêté, « de justesse » ; aucune écriture pendant un calcul |
| `echeance_modifiee` | Modifier une échéance : les prévisions suivent |
| `sauvegarde_aller_retour` | Télécharger la sauvegarde puis la restaurer sur une app vide : tout est identique |
| `restauration_exacte` | Restaurer depuis Réglages : retour exact à l'état sauvegardé |
| `previsions_et_themes` | Prévisions 12/24/36 mois sur chaque compte ; thèmes |
| `vrai_fichier_icompta` | (avec `--icompta`) soldes projetés = iCompta, à la date du fichier et jusqu'à l'horizon où iCompta a créé ses opérations prévues ; cartes (s'il y en a), budgets du mois, tous les écrans |

Les textes interdits dans la version installée (« Claude », « tous tes appareils »…) font aussi échouer les tests d'écrans.

Pour accéder aux calculs, le serveur de test ajoute `window.__dbg` à la page servie ; le fichier
`index.html` du dépôt n'est pas modifié.
