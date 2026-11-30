# Analyse du cahier des charges — ambiguïtés et décisions

Ce document recense les points du cahier des charges qui se prêtaient à
plusieurs interprétations, et les décisions appliquées. Les décisions sont
implémentées et couvertes par les tests lorsque le calcul est concerné.

## 1. Contradiction entre §7.2 et §7.3 (affichage hebdomadaire)

**Texte.** Le §7.2 définit « temps comptabilisé = temps travaillé + équivalent
horaire des absences » et « objectif ajusté = 36 h 30 − déductions ». Le §7.3
indique ensuite qu'une semaine avec un RTT de 7 h 18 doit s'afficher
`29,2 / 29,2` et interdit explicitement `36,5 / 29,2`.

**Incohérence.** Avec la formule du §7.2 (`36,5` comptabilisé / `29,2` objectif
ajusté), l'affichage serait `36,5 / 29,2` — précisément la valeur que le §7.3
déclare incorrecte.

**Décision.** Le ratio affiché compare **le temps réellement travaillé** à
**l'objectif ajusté** :

- RTT 7 h 18 dans la semaine → objectif 29 h 12, travail 29 h 12 → `29,2 / 29,2` ;
- RTT + férié → objectif 21 h 54, travail 21 h 54 → `21,9 / 21,9`.

Conformément au §6.6, les trois grandeurs restent visibles séparément : travail,
absences déduites, objectif ajusté (ainsi que le « temps comptabilisé » dans la
synthèse mensuelle).

**Tests** : `tests/engine.test.ts` (« ajuste l'objectif avec un RTT »,
« … un RTT et un jour férié », « semaine complète »).

## 2. « Journée » et franchissement de minuit

**Texte.** Le §5.3 associe une période à une journée sans préciser le cas d'une
période qui commence avant minuit (travail de nuit).

**Décision.** Une période appartient à la **date civile de son début**
(calculée avec le décalage horaire en vigueur au moment du pointage). Une
période 22:00 → 06:00 est donc comptée sur la journée de début, ce qui évite
tout découpage arbitraire et conserve une durée exacte.

**Test** : « rattache une période de nuit à la journée de son début ».

## 3. Quantités et périodes : catégorie ou droit ?

**Texte.** Le §8.3 place « quantité attribuée », « période de référence » et
« période de pose » dans la **catégorie**. Le §12.2 place `quantity_allocated`,
`reference_start/end` et `booking_start/end` dans l'onglet **Droits**, et le
§8.4 précise que « les quantités et périodes peuvent varier d'une année à
l'autre ». La période de référence a depuis été supprimée : seule la période
de pose subsiste.

**Décision.**

- La **catégorie** porte des **modèles** : `default_quantity_days`,
  `period_start_md`/`period_end_md` (période de pose) au format `MM-JJ`.
- Chaque **droit** est une **instance annuelle** avec des dates concrètes,
  pré-remplies depuis le modèle lors de la création (bouton « Attribuer »).

Cela permet des périodes différentes selon les années sans dupliquer les
réglages de catégorie.

La distinction entre période de référence et période de pose a été abandonnée :
une **période unique**, la période de pose, suffit. Les classeurs et caches
locaux antérieurs sont relus en conservant la période de pose, à défaut la
période de référence.

## 4. Fenêtre de décompte des droits

**Texte.** Le §8.3 définit la période de pose. Le §11 demande d'afficher
« quantité posée » sans préciser la fenêtre.

**Décision.** Les absences sont décomptées sur la **période de pose** du droit,
qui est aussi sa fenêtre de validité (droits perdus à son terme). Toute
absence dont la date sort de cette période est **refusée à la saisie et à la
modification** ; les catégories sans compteur ne portent pas de droits et
échappent donc à ce contrôle.

La fenêtre est affichée sur la fiche du compteur.

**Tests** : « ignore les absences hors de la période de pose », « refuse une
absence hors de la période de pose du droit ».

## 5. Catégories sans compteur mais avec impact

**Texte.** Le §8.5 exige que « présence d'un compteur » et « impact sur
l'objectif » soient **deux paramètres indépendants**.

**Décision.** `hasCounter` et `reducesWeeklyTarget` sont deux booléens
distincts. Une absence d'une catégorie sans impact est enregistrée, apparaît
dans les listes, mais n'entre ni dans l'objectif ajusté ni dans le temps
comptabilisé.

**Test** : « exclut du total les absences sans impact sur l'objectif ».

## 6. Objectif hebdomadaire figé ou paramétrable

**Texte.** Le §6.1 énonce 36 h 30 comme référence ; le §8.3 rend la valeur
horaire d'une journée configurable par catégorie.

**Décision.** L'objectif est **paramétrable** (Réglages) avec 36,5 h par défaut.
Les valeurs par défaut d'une journée (7 h 18) et d'une demi-journée (3 h 39)
sont également paramétrables et proposées à la création d'une catégorie.

## 7. « Semaine effectuée » et temps restant

**Texte.** Le §7.4 compare « le temps comptabilisé » à l'objectif ajusté.

**Décision.** Cohérente avec le §7.3 (cf. point 1) : la semaine est déclarée
effectuée lorsque **le temps travaillé atteint ou dépasse l'objectif ajusté**.
Le temps restant est affiché sinon.

## 8. Suppression d'une catégorie

**Texte.** Le §18.4 exige de pouvoir « supprimer ou désactiver une catégorie
sans perdre son historique » ; le §12.2 ne prévoit pas de colonne dédiée dans
l'onglet `Catégories`.

**Décision.** L'interface propose **Archiver / Réactiver**. Une catégorie
archivée disparaît des formulaires de saisie mais reste associée aux absences,
droits et calculs existants. La colonne `archived_at` a été ajoutée à l'onglet
`Catégories` (extension documentée, cf. `docs/TECHNIQUE.md`).

## 9. Suppressions et synchronisation

**Texte.** Le §12.2 mentionne `deleted_at` « si nécessaire », le §13.4 exige
une synchronisation relançable sans doublons.

**Décision.** Les suppressions sont **logiques** (tombstones) et propagées
comme des mises à jour normales. La synchronisation réécrit chaque onglet à
partir de l'état fusionné par identifiant : elle est idempotente et ne peut
pas créer de doublons.

## 10. Restriction des comptes autorisés

**Texte.** Le §3.2 autorise une première version limitée à une liste de
comptes, tout en permettant une ouverture ultérieure.

**Décision.** La restriction est assurée uniquement par les *utilisateurs de
test* de l'écran de consentement Google Cloud : aucun autre compte ne peut
obtenir de jeton, donc l'application (et le classeur Drive associé) reste
inaccessible aux tiers.

Un filtre local (liste d'adresses stockée dans le navigateur puis vérifiée au
clic sur « Se connecter ») a existé, mais il a été **retiré** : contournable en
vidant le stockage local, non appliqué aux renouvellements de jeton et non
partagé entre appareils, il n'offrait aucune garantie et donnait une fausse
impression de sécurité. Il n'était de toute façon pas nécessaire : les données
ne quittent jamais le Drive de l'utilisateur connecté, et un visiteur muni de
son propre compte Google n'y verrait qu'un classeur vide.

Pour ouvrir l'application à d'autres comptes, publier l'écran de consentement ;
la protection des données repose alors sur les comptes Google eux-mêmes
(authentification et partage du classeur).

## 11. Journalisation des opérations

**Texte.** Le §12.2 décrit un onglet `Historique` (opération, type, donnée,
date, résultat de synchronisation).

**Décision.** Chaque mutation locale crée une entrée dans la file
(`outbox`) et dans l'historique local, avec le **même identifiant
d'opération**. Les entrées manquantes sont ajoutées à l'onglet `Historique`
avec déduplication par `op_id`, puis la file est vidée. L'historique reste
consultable même après synchronisation.

## 12. Fonctionnement en arrière-plan

**Texte.** Le §13.6 interdit de supposer une synchronisation garantie lorsque
l'application est fermée.

**Décision.** La synchronisation est déclenchée : au démarrage, après chaque
mutation (avec temporisation), au retour du réseau, au retour au premier plan
et manuellement. Aucun mécanisme de synchronisation en arrière-plan
(Push/Periodic Sync) n'est utilisé.

## 13. Éléments volontairement hors périmètre

Conformément au §17.3 / §15.3 / §10 :

- pas de notifications ni de rappels de pointage ;
- pas de calendrier de jours fériés pré-rempli (saisie manuelle) ;
- pas de saisie d'absence sur une plage de plusieurs jours (§9.5) ;
- pas de planning de jours travaillés (§6.1) ;
- pas de barre de progression (§6.5).

## 14. Extensions de schéma par rapport au §12.2

| Onglet | Colonne ajoutée | Justification |
| --- | --- | --- |
| `Pointages` | `tz_offset_minutes` | restitution exacte de l'heure locale et des changements d'heure (§17.3) |
| `Catégories` | `default_quantity_days`, `period_start_md`, `period_end_md` | modèle de période du §8.3, concrétisé dans `Droits` (§12.2) |
| `Catégories` | `archived_at` | désactivation sans perte d'historique (§18.4) |
| Toutes | `deleted_at` | suppressions propagées (§12.2, §13.4) |

`Configuration` utilise un format clé/valeur (`key`, `value`, `updated_at`)
pour absorber les futurs paramètres sans changer la structure.
