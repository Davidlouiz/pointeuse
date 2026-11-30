# Documentation technique

## 1. Architecture

```
┌────────────────────────── Interface (src/ui) ───────────────────────────┐
│ app.ts : contrôleur, rendu, actions       dialogs.ts / screens/*.ts     │
└──────────────────────────────────┬─────────────────────────────────────┘
                                   │ lecture d'un snapshot immuable
┌──────────────────────────────────▼─────────────────────────────────────┐
│ Moteur métier pur (src/core)                                           │
│  time.ts     dates civiles, instants, fuseaux, formats                 │
│  engine.ts   périodes, journées, semaines, mois, compteurs             │
│  categories.ts  catégories génériques, période de pose                 │
│  types.ts    modèle de données et version de schéma                    │
└──────────────────────────────────┬─────────────────────────────────────┘
                                   │
┌──────────────────────────────────▼─────────────────────────────────────┐
│ Stockage local (src/store)                                             │
│  db.ts          IndexedDB (entités, paramètres, file, historique)      │
│  repository.ts  mutations, file de synchronisation, notifications      │
└──────────────────────────────────┬─────────────────────────────────────┘
                                   │
┌──────────────────────────────────▼─────────────────────────────────────┐
│ Synchronisation (src/sync)                                             │
│  api.ts     appels REST Drive + Sheets (401/429 gérés)                 │
│  schema.ts  mapping lignes ↔ objets, fusion                           │
│  sync.ts    réconciliation complète et idempotente                     │
└────────────────────────────────────────────────────────────────────────┘
```

Principes :

- **Le moteur ne connaît ni le DOM ni le réseau** : toutes les règles de calcul
  sont des fonctions pures, testables, exécutées en secondes entières. La
  granularité métier est la minute : les pointages sont arrondis à la minute
  inférieure et les durées sont tronquées à la minute.
- **Le dépôt local est la source de vérité** pour l'interface ; Sheets est une
  réplique synchronisée.
- **Aucune durée stockée n'est utilisée pour les totaux** : ils sont toujours
  recalculés à partir des pointages et absences.

## 2. Modèle de données

### Pointage

| Champ | Type | Description |
| --- | --- | --- |
| `id` | UUID | Identifiant créé localement |
| `at` | epoch ms | Instant du pointage, arrondi à la minute inférieure |
| `tzOffsetMinutes` | entier | Décalage local **à l'est de UTC** au moment du pointage (UTC+1 → 60) |
| `createdAt`, `updatedAt` | epoch ms | Traçabilité, utilisée par la fusion |
| `deletedAt` | epoch ms \| null | Suppression logique (tombstone) |

### Absence

`id`, `categoryId`, `date` (date civile `YYYY-MM-DD`), `fraction` (`full` |
`half`), `durationSeconds` (**figée** à la saisie à partir de la catégorie),
`createdAt`, `updatedAt`, `deletedAt`.

### Catégorie

`id`, `name`, `color`, `hasCounter`, `reducesWeeklyTarget`, `fullDaySeconds`,
`halfDaySeconds`, `allowsFullDay`, `allowsHalfDay`, `carryoverPolicy`,
`defaultQuantityDays`, `periodStartMd` / `periodEndMd` (`MM-JJ`),
`archivedAt`, `createdAt`, `updatedAt`, `deletedAt`.

La période est stockée au format `MM-JJ` : chaque `Droit` porte ensuite ses
dates concrètes. Une période dont la fin précède le début se termine l'année
suivante (`06-01 → 05-31`).

### Droit (`Entitlement`)

`id`, `categoryId`, `allocatedHalves` (quantité en **demi-journées** : 24 = 12
jours ; une valeur fractionnaire autorise une saisie au centième de jour, ex.
4,16 = 2,08 jours), `periodStart`, `periodEnd` (période de pose), `createdAt`,
`updatedAt`, `deletedAt`.

### Paramètres

`schemaVersion`, `weeklyTargetSeconds` (131 400 par défaut), `defaultFullDaySeconds`
(26 280), `defaultHalfDaySeconds` (13 140), `spreadsheetId`, `createdAt`,
`updatedAt`.

### File de synchronisation et historique

`OutboxEntry` : `id`, `accountId`, `entity`, `entityId`, `op`
(`upsert` | `delete`), `createdAt`, `status`, `error`, `attempts`.

`HistoryEntry` : `id` (= `opId`), `accountId`, `opId`, `type`, `entity`,
`entityId`, `at`, `result`. Chaque mutation produit **une** entrée, réutilisée
comme clé d'idempotence dans l'onglet `Historique`.

## 3. Moteur de calcul

### 3.1 Interprétation des pointages

`buildPeriods(pointages, now)` :

1. filtre les pointages supprimés ;
2. trie par `at`, puis `createdAt`, puis `id` (ordre total, cf. §5.5) ;
3. apparie les pointages deux à deux ; un pointage impair ouvre une période
   `ongoing` dont la durée vaut `now - début`, bornée à zéro ;
4. rattache chaque période à la **date civile de son début**
   (`civilDateOfInstant(at, tzOffsetMinutes)`).

Aucune période n'est persistée : toute modification (insertion, édition,
suppression) reconstruit l'ensemble.

### 3.2 Semaine

```
absenceDeduction = Σ durée(absence de la semaine dont la catégorie réduit l'objectif)
objectifAjusté   = max(0, objectifHebdo - absenceDeduction)
travail          = Σ périodes dont la date de début ∈ [lundi, dimanche]
comptabilisé     = travail + absenceDeduction
reste            = max(0, objectifAjusté - travail)
semaine faite    = travail ≥ objectifAjusté
```

Le détail des absences déductibles par catégorie est exposé dans
`absenceByCategory` pour l'affichage (travail, RTT, férié, etc.).

La note hebdomadaire affiche `comptabilisé / objectif de base` pour une semaine
complète (par exemple `29,2 / 29,2 · RTT`, cf. §7.3 du cahier des charges) et le
temps restant sinon. Le « temps comptabilisé » demandé au §6.6 est affiché
séparément.

### 3.3 Mois

Somme des périodes rattachées au mois (période en cours incluse) ; les absences
et les semaines chevauchantes sont exposées pour l'affichage.

### 3.4 Compteurs

Pour chaque droit d'une catégorie avec compteur :

```
fenêtre   = période de pose du droit
consommé  = Σ (journée = 2 demi-journées, demi-journée = 1) sur la fenêtre
restant   = attribué - consommé
disponible = 0 si la date du jour dépasse la fin de la période, sinon max(0, restant)
```

Une absence dont la date sort de la fenêtre du droit de sa catégorie est
refusée à la saisie comme à la modification (catégories sans compteur
exceptées, faute de droits).

La quantité attribuée peut comporter des centièmes de jour (2,08 jours = 4,16
demi-journées) ; l'affichage est arrondi à deux décimales. Les droits non
utilisés sont donc perdus à échéance (aucun report).

### 3.5 Fuseaux horaires

- Un instant est un epoch en millisecondes.
- Une date civile est une chaîne `YYYY-MM-DD`, indépendante de tout fuseau.
- Chaque pointage conserve le décalage **en vigueur au moment de l'événement** :
  les changements d'heure été/hiver ne déplacent donc jamais une journée.
- Une saisie `date + heure` est convertie via `parseLocalDateTime`, qui laisse
  le navigateur appliquer le décalage correct pour cette date.

## 4. Stockage local (IndexedDB)

Base `pointeuse`, version 1 :

| Store | Clé | Index |
| --- | --- | --- |
| `pointages`, `absences`, `categories`, `entitlements` | `id` | `byAccount` |
| `meta` | `settings:<accountId>` | — |
| `outbox` | `id` | `byAccount` |
| `history` | `id` | `byAccount`, `byOpId` |

Chaque enregistrement porte un `accountId` :

- `local` avant la première connexion ;
- `g:<sub>` (identifiant Google stable) ensuite.

Lors de la première connexion, si le compte Google est vierge **et** que des
données locales existent, elles sont transférées (`adoptAccount`). Dans tous
les autres cas, les comptes restent strictement isolés.

### Mutations

Toute mutation :

1. écrit l'entité (ou son tombstone) ;
2. ajoute une opération dans `outbox` ;
3. ajoute une entrée dans `history` (même identifiant d'opération) ;
4. met à jour le cache mémoire et notifie l'interface.

L'interface ne fait jamais d'écriture directe en base.

## 5. Synchronisation Google Sheets

### 5.1 Structure du classeur

Le classeur `Pointeuse` est marqué par `appProperties: { pointeuse: "1" }`, ce
qui permet de le retrouver sans parcourir tout le Drive. Onglets et colonnes :
cf. `src/sync/schema.ts` et le tableau ci-dessous.

| Onglet | Colonnes (ordre réel) |
| --- | --- |
| `Configuration` | `key`, `value`, `updated_at` |
| `Pointages` | `id`, `timestamp`, `tz_offset_minutes`, `created_at`, `updated_at`, `deleted_at` |
| `Absences` | `id`, `category_id`, `date`, `fraction`, `duration_seconds`, `created_at`, `updated_at`, `deleted_at` |
| `Catégories` | `id`, `name`, `color`, `has_counter`, `reduces_weekly_target`, `full_day_seconds`, `half_day_seconds`, `allows_full_day`, `allows_half_day`, `carryover_policy`, `default_quantity_days`, `period_start_md`, `period_end_md`, `archived_at`, `created_at`, `updated_at`, `deleted_at` |
| `Droits` | `id`, `category_id`, `quantity_allocated`, `period_start`, `period_end`, `created_at`, `updated_at`, `deleted_at` |
| `Historique` | `op_id`, `type`, `entity`, `entity_id`, `at`, `result` |

Les colonnes ajoutées par rapport au cahier des charges
(`tz_offset_minutes`, `default_quantity_days`, `*_md`, `archived_at`) sont
documentées au §5.4.

### 5.2 Algorithme de réconciliation

`SyncEngine.sync()` (idempotent, un seul appel concurrent) :

1. vérifier le réseau (`navigator.onLine`) ;
2. obtenir/renouveler le jeton Google ;
3. retrouver le classeur (`spreadsheetId` local → recherche `drive.file` →
   création) et vérifier les onglets ;
4. lire les six onglets et s'assurer que `Historique` possède son en-tête
   (l'onglet n'étant jamais réécrit, l'en-tête est posé à la première
   synchronisation puis réparé si besoin) ;
5. fusionner local + distant **par identifiant** :
   la version dont `updated_at` est le plus récent gagne ; à égalité, la version
   locale est conservée (jamais d'écrasement d'une saisie en attente) ;
   un classeur encore vierge reçoit les catégories initiales, et les doublons
   stricts de catégories (même nom et mêmes réglages) créés par plusieurs
   premiers lancements sont fusionnés : la plus ancienne est conservée, les
   autres deviennent des tombstones et leurs absences/droits sont réaffectés ;
6. réécrire chaque onglet complet (en-tête + lignes), ce qui garantit
   l'absence de doublons ;
7. ajouter dans `Historique` les opérations absentes (déduplication par
   `op_id`) ;
8. remplacer le cache local par l'état fusionné ;
9. vider la file de synchronisation.

Comme chaque envoi réécrit l'état complet, relancer la synchronisation ne crée
jamais de doublon, même après une coupure au milieu d'un envoi.

### 5.3 Jetons et erreurs

- Jeton conservé en mémoire et dans le `sessionStorage` de l'onglet (jamais en
  `localStorage`, jamais partagé entre onglets, effacé à la fermeture de
  l'onglet et à la déconnexion) : un rechargement de page ne fait pas perdre la
  connexion. Aucun `client_secret` n'est manipulé.
- Renouvellement silencieux au démarrage (si le jeton conservé a expiré) et à
  l'expiration ; la tentative silencieuse est bornée à 12 s, une popup bloquée
  par le navigateur ne laisse donc pas l'application sans issue.
- `401/403` → état `auth-required` et conservation de la file.
- `429` et `5xx` → deux tentatives avec temporisation.
- `404` sur le classeur → nouveau classeur, données locales réenvoyées.

### 5.4 Évolutions de schéma

`Configuration.schema_version` vaut `2`. Pour une évolution :

1. incrémenter `SCHEMA_VERSION` dans `src/core/types.ts` ;
2. ajouter une migration de lecture dans `src/sync/schema.ts`
   (`*FromRecord`) et, pour les données locales, dans
   `src/store/migrations.ts` ;
3. documenter la nouvelle colonne dans ce fichier ;
4. les anciennes feuilles restent lisibles : la lecture se fait par nom
   d'en-tête, les anciennes colonnes sont reconnues via
   `LEGACY_HEADER_ALIASES`, les colonnes inconnues sont ignorées et les
   colonnes manquantes prennent leur valeur par défaut. Chaque
   synchronisation réécrit ensuite l'onglet au format courant.

La version `2` a fusionné les périodes de référence et de pose en une seule
période de pose : un classeur ou un cache local de la version `1` conserve la
période de pose, à défaut la période de référence.

## 6. Interface

- Rendu par templates typés (`html` étiquette de gabarit qui échappe toute
  interpolation) ; aucune donnée utilisateur n'est injectée sans échappement.
- Écrans : Pointeuse, Absences, Compteurs, Réglages (barre d'onglets fixe).
- Les dialogues utilisent `<dialog>` natif (accessibilité clavier, focus).
- Les valeurs « vivantes » (total du mois, période en cours, semaine) sont
  mises à jour chaque minute par `data-live*`, sans reconstruire le DOM — les
  champs de formulaire ne perdent donc jamais le focus.
- Styles uniques, thème clair/sombre via `prefers-color-scheme`, zones sûres
  iOS (`env(safe-area-inset-*)`).

## 7. PWA

- `vite-plugin-pwa` génère le manifest, le service worker (Workbox) et le
  précache du socle applicatif.
- Les appels Google sont explicitement exclus du cache (`NetworkOnly`).
- Mise à jour : l'application signale une nouvelle version par un bandeau
  « Mettre à jour » ; l'utilisateur décide du rechargement
  (`registerType: 'prompt'`), ce qui évite de recharger pendant une saisie.

## 8. Tests

`npm test` (Vitest) — 116 cas répartis en dix fichiers :

| Fichier | Couverture |
| --- | --- |
| `tests/time.test.ts` | formats, semaines, mois, changement d'heure, horodatages |
| `tests/engine.test.ts` | périodes, journées, objectifs ajustés, mois, compteurs |
| `tests/schema.test.ts` | sérialisation Sheets, fusion, tombstones, configuration |
| `tests/store.test.ts` | IndexedDB, file, persistance, isolation par compte |
| `tests/sync.test.ts` | création du classeur, idempotence, fusion distante, hors ligne, 401 |
| `tests/api.test.ts` | onglets, recherche Drive, renouvellement de jeton, valeurs |

Les tests utilisent `fake-indexeddb` pour simuler le stockage et une API Sheets
en mémoire pour la synchronisation.
