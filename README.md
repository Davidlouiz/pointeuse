# Pointeuse personnelle

PWA de pointage et de suivi du temps de travail : pointages rapides, calcul
automatique des périodes, objectifs hebdomadaires ajustés aux absences,
compteurs de droits (RTT, congés…), fonctionnement hors connexion et
synchronisation avec un Google Sheets personnel.

- **Application** : HTML/CSS/TypeScript, aucune dépendance de framework.
- **Stockage local** : IndexedDB (source de vérité hors ligne).
- **Stockage distant** : Google Sheets dans le Drive de l'utilisateur.
- **Authentification** : Google Identity Services (flux « token », sans secret).
- **Hébergement** : statique (GitHub Pages ou domaine personnalisé).

## Sommaire de la documentation

| Document | Contenu |
| --- | --- |
| [docs/GOOGLE_CLOUD.md](docs/GOOGLE_CLOUD.md) | Création du projet Google Cloud, de l'écran de consentement, du client OAuth et activation de l'API Sheets |
| [docs/DEPLOIEMENT.md](docs/DEPLOIEMENT.md) | Publication sur GitHub Pages, domaine personnalisé, déploiement manuel |
| [docs/UTILISATION.md](docs/UTILISATION.md) | Guide utilisateur : pointage, absences, compteurs, réglages |
| [docs/TECHNIQUE.md](docs/TECHNIQUE.md) | Architecture, modèle de données, moteur de calcul, synchronisation |
| [docs/MISE_A_JOUR.md](docs/MISE_A_JOUR.md) | Procédure de mise à jour de l'application et du schéma |
| [docs/SPECIFICATIONS_ANALYSE.md](docs/SPECIFICATIONS_ANALYSE.md) | Analyse du cahier des charges, ambiguïtés et décisions retenues |

## Démarrage rapide (développement)

```bash
npm install
npm run dev            # http://localhost:5173
npm test               # suite de tests (moteur, stockage, synchronisation)
npm run build          # build de production dans dist/
npm run preview        # prévisualisation du build
```

Sans identifiant client OAuth, l'application fonctionne **en local uniquement**
(IndexedDB). Pour activer la synchronisation Google Sheets :

1. suivre [docs/GOOGLE_CLOUD.md](docs/GOOGLE_CLOUD.md) ;
2. renseigner `googleClientId` dans [public/config.json](public/config.json) ;
3. ajouter l'origine de déploiement (par ex. `https://davidlouiz.github.io`) dans
   les « origines JavaScript autorisées » du client OAuth.

## Structure du dépôt

```
src/
  core/        moteur métier pur (temps, périodes, objectifs, compteurs)
  store/       IndexedDB + dépôt (mutations, file de synchronisation, historique)
  auth/        Google Identity Services
  sync/        client Drive/Sheets, schéma des onglets, réconciliation
  ui/          interface (écrans, dialogues, contrôleur)
  styles.css   feuille de styles unique
public/        config.json, icônes PWA
tests/         suite Vitest (moteur, stockage, API, synchronisation)
docs/          documentation
```

## Points de vigilance

- Aucun secret OAuth n'est présent dans le code : seul un identifiant client
  public est fourni via `public/config.json`.
- Les données ne quittent jamais l'appareil autrement que vers le Drive de
  l'utilisateur.
- Les durées sont calculées en secondes entières, mais la saisie et l'affichage
  sont à la minute ; les heures décimales ne sont qu'un format d'affichage.
