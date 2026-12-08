# Pécule

Application de comptes personnels, légère et claire, inspirée d'iCompta.

**Ouvrir Pécule : [t2zbzhghj5-ai.github.io/pecule](https://t2zbzhghj5-ai.github.io/pecule/)**

- **Données privées** : tout reste dans le stockage de l'appareil (iPhone, iPad, Mac). Rien n'est envoyé sur internet, aucun compte n'est nécessaire.
- **Installation sur iPhone** : ouvrir la page dans Safari › Partager › « Sur l'écran d'accueil ».
- **Hors connexion** : une fois installée, l'app fonctionne sans réseau.
- **Sauvegardes** : Réglages › Sauvegarde et export › Télécharger, puis « Enregistrer dans Fichiers » (iCloud Drive). Un rappel apparaît chaque mois.
- **Import iCompta** : au premier lancement ou dans Réglages, choisir le fichier `.cdb` de la base iCompta.

Ce dépôt ne contient que le code : aucune donnée personnelle.

## Organisation du code

L'app est une page web sans étape de construction : `index.html` charge, dans cet ordre, la bibliothèque
`vendor/htm-preact.js` puis les fichiers de `js/` (scripts classiques `defer`, qui partagent leurs déclarations),
et le style `css/pecule.css`.

| Fichier | Contenu |
|---|---|
| `js/saisie.js` | Saisie : texte, conversation, interpréter et valider |
| `js/partage.js` | Compte joint : remboursement 50/50, prorata des salaires |
| `js/donnees.js` | Outils, stockage sur l'appareil, version et nouveautés (`APP_VERSION`, `NEWS`), simulation, historique |
| `js/calculs.js` | Modèle et calculs : comptes, échéances, prévisions, budgets, clôture du mois |
| `js/composants.js` | Icônes, navigation, composants communs, graphiques |
| `js/accueil.js` | Accueil, vérifications, mise à jour, sauvegardes, comptes, prévisions |
| `js/operations.js` | Page d'un compte, saisie complète, échéances, création de compte, relevé, import et export |
| `js/budgets.js` | Échéancier, budgets, analyses, rapports |
| `js/reglages.js` | Réglages, démarrage, import iCompta |
| `js/app.js` | Application et lancement |

À chaque version : même numéro dans `APP_VERSION` (`js/donnees.js`), `CACHE` (`sw.js`) et les `?v=` de `index.html`.
Un nouveau fichier de `js/` s'ajoute dans `index.html` et dans `const JS` de `sw.js`. Une fonction déclarée en haut
d'un fichier ne doit pas porter le nom d'un objet du navigateur (test `decoupage_sans_conflit`).
`python3 tests/verifier_publication.py` vérifie tout cela avant de publier.
