# Guide d'utilisation

## 1. Premier lancement

1. Ouvrir l'application.
2. (Optionnel mais recommandé) Onglet **Réglages** → **Se connecter avec
   Google** : le classeur `Pointeuse` est créé automatiquement dans le Drive.
3. Vérifier l'objectif hebdomadaire (36,5 h par défaut) et les valeurs de
   journée (7 h 18) / demi-journée (3 h 39).

Les données saisies avant la connexion sont conservées et reprises par le
compte Google lors de la première connexion.

## 2. Écran Pointeuse

- **Récapitulatif du mois** : carte unique regroupant le temps travaillé
  (période en cours incluse, mis à jour chaque minute), le nombre de jours
  d'absences (demi-journées incluses) et le total du travail plus les absences.
- **Rapport mensuel PDF** : le bouton « Exporter le rapport PDF » ouvre un
  aperçu A4 du mois affiché (horaires et durées des périodes, absences et
  totaux). Le mois de 31 jours tient sur une seule page avec
  jusqu'à trois périodes par journée ; au-delà (quatre ou cinq périodes, par
  exemple), le rapport se poursuit sur une deuxième page A4 avec l'en-tête du
  tableau répété, sans jamais tronquer de journée. L'enregistrement se fait via
  « Enregistrer au format PDF » dans la boîte d'impression du navigateur.
- **Démarrer / Terminer** : enregistre immédiatement l'heure actuelle, à la
  minute près (les secondes ne sont pas enregistrées).
  - Si une période est en cours, le bouton garde la même couleur et indique
    « Terminer » : l'appui clôt la période en cours.
  - Sinon, « Démarrer » commence une nouvelle période.
- **Insérer un pointage** : accessible depuis le menu déroulant logé dans la
  partie droite du bouton principal (chevron). Saisie manuelle d'une date et
  d'une heure (pour corriger un oubli). La date se choisit avec des roulettes
  jour / mois / année (ordre français) et l'heure avec des roulettes heures /
  minutes.
- **Journées** : liste des journées du mois (la plus récente en premier) avec la
  durée de chaque période. Chaque semaine pointée est précédée d'une petite note
  indiquant, si elle est complète, le total couvert / l'objectif et ce qui la
  remplit (travail, RTT, férié…), sinon le temps restant. Lorsqu'une période
  traverse minuit, l'heure de fin est précédée de sa date (« 22:00 → 01/12
  02:00 »). Taper sur une heure ouvre la modification : changer la
  date/l'heure ou supprimer le pointage.
- **Navigation** : `‹` / `›` changent de mois, le libellé du mois ramène au
  mois courant.

## 3. Règle d'interprétation des pointages

Les pointages sont indépendants et interprétés dans l'ordre chronologique :

| Pointages | Interprétation |
| --- | --- |
| 0 | journée sans travail |
| 1 | période en cours (décomptée en temps réel) |
| 2 | une période terminée |
| 3 | une période terminée + une période en cours |
| 4, 6, 8… | plusieurs périodes terminées |

Une période rattachée à une journée de nuit (début avant minuit) est comptée
sur la journée de son début.

## 4. Absences

Onglet **Absences** :

1. **Ajouter une absence** ;
2. choisir la catégorie (RTT, congés payés, férié, arrêt maladie, ou toute
   catégorie créée) ;
3. faire défiler les roulettes jour / mois / année pour choisir la date ;
4. choisir **Journée** ou **Demi-journée** (les fractions non autorisées par la
   catégorie sont grisées) ;
5. valider.

La date doit tomber dans la période de pose du droit de la catégorie. Sinon la
saisie est refusée avec un message rappelant les périodes autorisées ; pour une
catégorie à compteur encore sans droit, il faut d'abord utiliser **Attribuer**
dans l'onglet Compteurs. Les catégories sans compteur (fériés, arrêt maladie)
ne sont pas concernées.

Une journée peut cumuler travail et absence (par exemple matin en RTT,
après-midi travaillé) : les deux sont pris en compte dans le calcul
hebdomadaire, rien n'est supprimé automatiquement.

Après validation, la vue bascule sur le mois de la date saisie : une absence
posée en fin de mois pour le mois suivant est donc visible immédiatement.

Chaque absence du mois peut ensuite être **Modifiée** (catégorie, date,
journée ou demi-journée) ou **Supprimée** depuis la liste ; les compteurs et
l'objectif hebdomadaire sont recalculés automatiquement.

## 5. Compteurs de droits

Onglet **Compteurs** : pour chaque catégorie disposant d'un compteur, la carte
affiche le solde restant, les quantités attribuées/posées/restantes et la
période de pose.

- **Attribuer** crée une période de droits : quantité en jours et dates de
  pose. Les dates sont pré-remplies à partir du modèle défini sur la catégorie
  (par exemple 01-01 → 12-31).
- **Modifier** / **Supprimer** rectifient une période existante (quantité ou
  dates), y compris la période en cours.
- Les quantités acceptent jusqu'à deux décimales (par exemple 2,08 jours).
- **Autres périodes** : les périodes passées et à venir restent consultables.
  Leurs droits non utilisés sont perdus (aucun report automatique).
- Les absences de la catégorie décomptent automatiquement le solde, à condition
  d'être posées dans la période du droit (sinon la saisie est refusée).

## 6. Réglages

| Section | Rôle |
| --- | --- |
| Compte Google | Connexion/déconnexion, accès direct au classeur |
| Synchronisation | État, opérations en attente, dernière synchronisation, envoi manuel |
| Temps de travail | Objectif hebdomadaire, journée et demi-journée de référence |
| Catégories d'absence | Création, modification, archivage |
| À propos | Versions et rappel sur le stockage |

### Créer une catégorie

**Nouvelle catégorie** permet de définir :

- nom et couleur ;
- **compteur de droits** (quantité annuelle) ;
- **impact sur l'objectif hebdomadaire** (indépendant du compteur) ;
- **jour férié** : la catégorie est comptée séparément des absences dans les
  récapitulatifs (elle continue de réduire l'objectif hebdomadaire) ;
- valeurs horaires d'une journée et d'une demi-journée ;
- fractions autorisées (journée / demi-journée) ;
- période de pose (format `MM-JJ`).

Aucune modification du code n'est nécessaire : le moteur traite toutes les
catégories de la même manière.

### Archiver une catégorie

**Archiver** masque la catégorie des saisies futures **sans supprimer** les
absences ni les droits existants. **Réactiver** la rend de nouveau disponible.

## 7. Hors connexion

- Toutes les actions fonctionnent sans réseau ; elles sont enregistrées
  immédiatement dans le navigateur.
- Le badge d'en-tête indique l'état : `Local`, `Hors ligne`, `Synchro…`,
  `Synchronisé`, `Erreur`, `Reconnexion`.
- Le compteur affiché à droite du badge correspond aux opérations en attente.
- Le retour du réseau ou de l'application au premier plan relance
  automatiquement la synchronisation.
- Si Google demande une reconnexion, le badge indique **Reconnexion** :
  aller dans **Réglages → Se connecter avec Google**. Les opérations en attente
  ne sont pas perdues et sont envoyées après reconnexion.

## 8. Installation sur téléphone

- **Android / Chrome** : menu ⋮ → *Installer l'application* (ou *Ajouter à
  l'écran d'accueil*).
- **iOS / Safari** : bouton *Partager* → *Sur l'écran d'accueil*.

L'application s'ouvre alors en plein écran, sans barre d'adresse.

## 9. Données et confidentialité

- Les données sont stockées dans le navigateur (IndexedDB), isolées par compte
  Google, puis synchronisées dans un Google Sheets du Drive personnel.
- Aucun serveur de l'application ne reçoit de données.
- Se déconnecter ne supprime **jamais** les données locales.
- Supprimer le classeur Sheets n'efface pas les données de l'appareil ; elles
  seront renvoyées à la prochaine synchronisation dans un nouveau classeur.
