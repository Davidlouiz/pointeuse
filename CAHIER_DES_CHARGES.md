
# Cahier des charges — Pointeuse personnelle

**Version :** 1.0  
**Type :** Progressive Web App (PWA)  
**Langue :** Français  
**Plateforme cible :** Android et iOS, navigateurs modernes  
**Hébergement :** GitHub Pages ou domaine personnalisé `pointeuse.davidlouise.fr`

---

# 1. Présentation du projet

## 1.1 Objectif

Développer une application personnelle de pointage permettant de :

- Enregistrer les heures de début et de fin de travail.
- Calculer automatiquement les durées travaillées.
- Suivre le temps de travail journalier, hebdomadaire et mensuel.
- Gérer les RTT, congés payés, jours fériés et autres absences.
- Suivre les droits annuels et les soldes de congés.
- Fonctionner sans connexion Internet.
- Synchroniser les données avec un Google Sheets hébergé dans le Drive personnel de l'utilisateur.

L'application doit être simple, rapide et particulièrement adaptée à une utilisation quotidienne sur smartphone.

## 1.2 Principes fondamentaux

- Aucun serveur applicatif dédié.
- Chaque utilisateur possède ses propres données dans son Google Drive.
- L'authentification est réalisée avec Google.
- Le stockage distant repose sur Google Sheets.
- Le stockage local repose sur IndexedDB.
- L'application est installable comme une application classique.
- Les nouvelles catégories d'absence doivent pouvoir être créées sans modifier le code source.
- L'application doit pouvoir devenir publique ultérieurement et accepter les comptes Google de nouveaux utilisateurs.

---

# 2. Architecture technique

## 2.1 Architecture générale

Développer une application frontend statique utilisant :

- HTML.
- CSS.
- JavaScript ou TypeScript.
- Progressive Web App.
- Service Worker.
- IndexedDB.
- Google Identity Services.
- Google Sheets API.

L'application sera hébergée sur GitHub Pages.

Un domaine personnalisé pourra être utilisé :

`pointeuse.davidlouise.fr`

Aucun backend personnel n'est nécessaire.

## 2.2 Hébergement

L'ensemble des fichiers nécessaires au fonctionnement de l'application doit être hébergé sous forme statique.

L'application doit pouvoir fonctionner sur GitHub Pages avec un chemin de déploiement configurable.

Le domaine personnalisé doit pouvoir être activé sans modification de l'architecture.

## 2.3 Compatibilité

Prévoir :
- Android.
- iOS.
- Chrome.
- Safari.
- Firefox.
- Navigateurs modernes compatibles avec les fonctionnalités PWA utilisées.

L'interface doit être responsive et pensée prioritairement pour les smartphones.

---

# 3. Authentification Google

## 3.1 Connexion

L'utilisateur doit pouvoir se connecter avec son compte Google.

L'application doit utiliser Google Identity Services et OAuth 2.0.

## 3.2 Gestion des utilisateurs

Chaque utilisateur possède son propre fichier Google Sheets dans son Drive.

L'application ne doit jamais mélanger les données de plusieurs utilisateurs.

La première version peut limiter les connexions à une liste de comptes Google autorisés.

L'architecture doit permettre une ouverture publique ultérieure.

## 3.3 Autorisations

Utiliser les autorisations Google minimales nécessaires.

Privilégier les permissions permettant de créer et modifier uniquement les fichiers gérés par l'application.

Ne jamais intégrer de secret OAuth privé dans le code frontend.

Ne jamais demander des autorisations inutiles sur le Drive de l'utilisateur.

## 3.4 Expiration des jetons

Prévoir la gestion de l'expiration des jetons OAuth.

Si une nouvelle authentification est nécessaire :
- Informer l'utilisateur.
- Conserver les opérations locales en attente.
- Ne jamais perdre les données non synchronisées.
- Reprendre la synchronisation après réauthentification.

---

# 4. Écran principal

L'écran principal constitue l'interface quotidienne de l'application.

Il doit afficher :

1. Le total mensuel des heures travaillées.
2. Le bouton principal « Démarrer » / « Terminer ».
3. Le menu déroulant « Insérer un pointage », intégré au côté droit du bouton
   principal derrière un chevron.
4. L'état de synchronisation.
5. La liste chronologique des périodes travaillées.
6. La durée de chaque période.
7. L'indication des périodes en cours.

Le mois courant est affiché par défaut.

Il est possible de consulter les mois précédents.

## 4.1 Pointage rapide

Un bouton principal « Démarrer » (ou « Terminer » pendant une période en cours) doit enregistrer immédiatement un événement à la date et à l'heure actuelles.

L'action doit être instantanée.

Aucun formulaire ne doit être nécessaire.

## 4.2 Insertion manuelle

L'entrée « Insérer un pointage » du menu déroulant du bouton principal permet d'ouvrir un formulaire avec :

- Une date.
- Une heure.

Cette fonction sert notamment à corriger un oubli.

## 4.3 Modification d'un pointage

Chaque pointage peut être modifié.

Il est possible de changer sa date et son heure.

Les périodes de travail doivent être recalculées automatiquement après modification.

## 4.4 Suppression d'un pointage

Chaque pointage peut être supprimé après confirmation.

La suppression doit être synchronisée avec Google Sheets.

---

# 5. Gestion des pointages

## 5.1 Principe général

Les pointages sont des événements indépendants.

Il n'existe aucune distinction explicite entre pointage du matin et pointage de l'après-midi.

Les pointages sont interprétés automatiquement par ordre chronologique.

- Premier pointage : début du travail.
- Deuxième pointage : fin du travail.
- Troisième pointage : début du travail.
- Quatrième pointage : fin du travail.

Et ainsi de suite.

## 5.2 Nombre de pointages

Une journée peut comporter :

- Aucun pointage.
- Un seul pointage.
- Deux pointages.
- Plusieurs paires de pointages.

Le nombre de périodes quotidiennes n'est pas limité.

## 5.3 Calcul des périodes

Une période travaillée correspond à deux pointages successifs.

Sa durée est calculée par différence entre les deux horaires.

Exemple :

| Pointage | Heure |
|---|---|
| Début | 08:00:00 |
| Fin | 12:00:00 |
| Début | 13:00:00 |
| Fin | 17:00:00 |

Résultat :
- Première période : 4 h.
- Deuxième période : 4 h.
- Total journalier : 8 h.

## 5.4 Pointages non appariés

Si le nombre de pointages est impair :

- Le dernier pointage ouvre une période de travail.
- Cette période est considérée comme en cours.
- Le temps écoulé est calculé jusqu'à l'heure actuelle.
- La durée écoulée s'actualise à chaque minute.
- Le temps provisoire est intégré au total mensuel.

Afficher visuellement la mention « En cours ».

## 5.5 Modification et réinterprétation

Après toute insertion, modification ou suppression :

- Trier tous les pointages chronologiquement.
- Réinterpréter automatiquement l'ensemble des événements concernés.
- Recalculer toutes les périodes.
- Recalculer les totaux journaliers, hebdomadaires et mensuels.

Ne jamais conserver des périodes calculées devenues incohérentes après une modification.

En cas de deux pointages ayant exactement le même horodatage, utiliser un ordre secondaire stable basé sur leur identifiant ou leur séquence de création.

---

# 6. Gestion du temps de travail

## 6.1 Objectif hebdomadaire

L'objectif de référence est de 36,5 heures par semaine.

Cela représente :

- 36 h 30 min par semaine.
- 5 journées théoriques.
- 7 h 18 min par journée.
- 3 h 39 min par demi-journée.

Aucun planning de jours travaillés ne doit être imposé.

L'application ne doit pas obliger l'utilisateur à définir ses jours de travail.

## 6.2 Période hebdomadaire

Une semaine va du lundi au dimanche.

L'objectif de référence est de 36 h 30.

Les absences configurées comme déductibles diminuent cet objectif.

## 6.3 Calcul journalier

Les durées des périodes travaillées sont additionnées.

Les périodes sont affichées individuellement avec leur durée.

## 6.4 Calcul mensuel

Afficher le total des heures réellement travaillées sur le mois civil.

Le total doit inclure les périodes terminées et les périodes en cours.

Le total évolue en temps réel, à la minute.

Il doit être possible de naviguer vers les mois précédents.

## 6.5 Affichage des durées

La granularité de saisie et d'affichage est la minute : les secondes ne sont ni demandées ni affichées.

Les durées détaillées utilisent le format :

`HH:MM`

Pour les indicateurs hebdomadaires, utiliser un affichage en heures décimales.

Exemples :
- 36,5 / 36,5
- 29,2 / 36,5
- 21,9 / 21,9

Ne pas utiliser de barre de progression.

## 6.6 Distinction des totaux

Distinguer :
- Temps réellement travaillé.
- Temps assimilé aux absences.
- Temps total comptabilisé.

Le total mensuel principal doit représenter uniquement le temps réellement travaillé.

Les absences doivent être présentées séparément.

---

# 7. Calcul hebdomadaire avec absences

## 7.1 Principe

L'objectif hebdomadaire de 36 h 30 est diminué par les événements d'absence configurés comme ayant un impact sur l'objectif.

Valeurs de référence :

| Événement | Déduction |
|---|---:|
| Journée complète | 7 h 18 |
| Demi-journée | 3 h 39 |

Ces valeurs sont configurables par catégorie.

## 7.2 Formule

Objectif ajusté = 36 h 30 - somme des déductions des absences de la semaine.

Temps comptabilisé = temps réellement travaillé + équivalent horaire des absences ayant un impact sur l'objectif.

## 7.3 Exemples

Semaine normale :

- Objectif : 36 h 30.
- Travail : 36 h 30.
- Affichage : 36,5 / 36,5.

Semaine avec un RTT :

- Objectif ajusté : 29 h 12.
- Travail : 29 h 12.
- RTT : 7 h 18.
- Affichage : 36,5 / 29,2 serait incorrect.

L'affichage doit utiliser la même base de comparaison des deux côtés.

Résultat attendu :

`29,2 / 29,2`

Semaine avec un RTT et un jour férié :

- Objectif ajusté : 21 h 54.
- Travail : 21 h 54.
- Affichage : 21,9 / 21,9.

## 7.4 Validation de la semaine

Lorsque le temps comptabilisé atteint ou dépasse l'objectif ajusté, afficher :

« Semaine effectuée »

Dans le cas contraire, afficher le temps restant.

Le calcul doit être actualisé automatiquement.

## 7.5 Règles des jours non travaillés

Aucune notion de planning de jours travaillés n'est utilisée.

Les déductions d'absence sont calculées sur la base de 7 h 18 par journée et 3 h 39 par demi-journée.

Les jours fériés sont ajoutés manuellement.

---

# 8. Gestion des catégories d'absence

## 8.1 Principe fondamental

Le système doit être entièrement générique.

Ne pas coder individuellement les catégories RTT, CP, Férié ou Maladie.

L'utilisateur doit pouvoir créer de nouvelles catégories depuis l'application, sans intervention technique.

## 8.2 Catégories initiales

Prévoir initialement :

- RTT.
- Congés payés.
- Férié.
- Arrêt maladie.

D'autres catégories pourront être créées ultérieurement.

## 8.3 Paramètres d'une catégorie

Chaque catégorie possède les paramètres suivants :

- Identifiant unique.
- Nom.
- Couleur.
- Présence ou absence d'un compteur de droits.
- Quantité attribuée si compteur actif.
- Date de début de période de pose.
- Date de fin de période de pose.
- Valeur horaire d'une journée.
- Valeur horaire d'une demi-journée.
- Possibilité de poser une journée complète.
- Possibilité de poser une demi-journée.
- Impact sur l'objectif hebdomadaire.
- Règle de renouvellement des droits.

Les catégories sans compteur n'ont pas de quantité annuelle attribuée.

La période de pose est l'unique période : elle délimite la saisie des absences,
leur décompte et l'expiration des droits.

## 8.4 Catégories avec compteur

Exemples :
- RTT.
- Congés payés.

Chaque catégorie possède ses propres droits et périodes.

Les quantités et périodes peuvent varier d'une année à l'autre.

Les droits non utilisés sont perdus à la fin de leur période.

Aucun report automatique n'est effectué.

## 8.5 Catégories sans compteur

Exemples :
- Férié.
- Arrêt maladie.

Ces catégories ne disposent pas de quantité annuelle.

Elles peuvent néanmoins diminuer l'objectif hebdomadaire.

La présence d'un compteur et l'impact sur l'objectif hebdomadaire doivent être deux paramètres indépendants.

## 8.6 Ajout d'une catégorie

L'utilisateur doit pouvoir créer une catégorie en configurant les propriétés précédentes.

L'ajout ne doit nécessiter aucune modification du code source.

---

# 9. Gestion des absences

## 9.1 Saisie

Les absences sont ajoutées manuellement.

Chaque absence comporte :

- Une catégorie.
- Une date.
- Une fraction de journée.
- Une valeur horaire calculée à partir des paramètres de la catégorie.

La date saisie doit être comprise dans la période de pose du droit de la
catégorie. Toute saisie hors période est refusée. Les catégories sans compteur
(par exemple les jours fériés) ne portent pas de droits et ne sont pas
concernées.

## 9.2 Fractionnement

La saisie doit permettre :

- Une journée complète.
- Une demi-journée.

Une journée complète représente deux demi-journées.

## 9.3 Journée partiellement travaillée

Il est possible de cumuler :

- Une demi-journée de travail.
- Une demi-journée d'absence.

Exemple :

- Matin : RTT.
- Après-midi : travail.

Le temps travaillé est calculé normalement.

Le RTT est comptabilisé séparément.

Les deux événements participent au calcul hebdomadaire.

## 9.4 Pointages et absences simultanés

L'application doit autoriser les pointages et les absences sur une même journée.

Elle ne doit pas interdire automatiquement leur coexistence.

Le calcul doit additionner les heures réellement travaillées et les équivalents des absences.

Aucun événement ne doit être supprimé automatiquement.

## 9.5 Saisie quotidienne

Chaque journée d'absence est ajoutée manuellement.

Ne pas prévoir de saisie automatique sur une plage de plusieurs jours dans cette version.

## 9.6 Modification et suppression

Une absence existante doit pouvoir être modifiée :

- Catégorie.
- Date.
- Fraction de journée.

La valeur horaire est recalculée à partir de la catégorie retenue. Une absence
peut également être supprimée ; dans les deux cas, les compteurs et l'objectif
hebdomadaire sont recalculés.

La nouvelle date doit elle aussi rester dans la période de pose du droit : une
modification qui en sortirait est refusée.

---

# 10. Gestion des jours fériés

Les jours fériés sont ajoutés manuellement.

Ils constituent une catégorie sans compteur de droits.

Ils diminuent l'objectif hebdomadaire selon leur valeur horaire configurée.

Il n'est pas nécessaire d'intégrer automatiquement un calendrier des jours fériés français.

---

# 11. Écran Mes compteurs

Créer un écran dédié à la consultation des droits.

Pour chaque catégorie avec compteur, afficher :

- Quantité attribuée.
- Quantité posée.
- Solde restant.
- Période de pose.

Exemple :

| Catégorie | Attribués | Posés | Restants |
|---|---:|---:|---:|
| RTT | 12 | 4,5 | 7,5 |
| CP | 25 | 8 | 17 |

Les dates de la période de pose doivent être clairement visibles.

Il doit être possible de consulter les différentes périodes.

Les droits sont calculés indépendamment pour chaque catégorie.

Les absences enregistrées diminuent automatiquement les soldes correspondants.

---

# 12. Stockage Google Sheets

## 12.1 Principe

Chaque utilisateur possède son propre fichier Google Sheets.

Le fichier est créé automatiquement dans son Drive lors de la première connexion.

Si le fichier existe déjà, l'application doit le retrouver et le réutiliser.

Ne jamais créer plusieurs fichiers pour un même utilisateur sans nécessité.

Conserver l'identifiant Google Drive du fichier pour retrouver le même document lors des connexions suivantes.

## 12.2 Organisation des onglets

Prévoir les onglets suivants :

### Configuration

Contient :
- Version du schéma.
- Objectif hebdomadaire.
- Paramètres généraux.
- Préférences.
- Date de création du fichier.

### Pointages

Colonnes :
- id.
- timestamp.
- created_at.
- updated_at.
- deleted_at si nécessaire.

### Absences

Colonnes :
- id.
- category_id.
- date.
- fraction.
- duration_seconds.
- created_at.
- updated_at.
- deleted_at si nécessaire.

### Catégories

Colonnes :
- id.
- name.
- color.
- has_counter.
- reduces_weekly_target.
- full_day_seconds.
- half_day_seconds.
- allows_full_day.
- allows_half_day.
- carryover_policy.
- created_at.
- updated_at.

### Droits

Colonnes :
- id.
- category_id.
- quantity_allocated.
- period_start.
- period_end.
- created_at.
- updated_at.

### Historique

Contient :
- Identifiant de l'opération.
- Type d'opération.
- Type de donnée concernée.
- Identifiant de la donnée concernée.
- Date de l'opération.
- Résultat de synchronisation si nécessaire.

## 12.3 Identifiants

Toutes les données doivent posséder un identifiant unique.

Privilégier des UUID.

Les identifiants doivent être créés localement avant la synchronisation.

Ne jamais dépendre du numéro de ligne Google Sheets comme identifiant.

## 12.4 Données calculées

Les totaux doivent être recalculés à partir des événements sources.

Ne pas utiliser les totaux stockés dans Google Sheets comme source de vérité.

---

# 13. Fonctionnement hors connexion

## 13.1 Objectif

L'application doit rester utilisable sans Internet.

Toutes les fonctions principales doivent être accessibles hors connexion.

## 13.2 Stockage local

Utiliser IndexedDB pour conserver :

- Les pointages.
- Les absences.
- Les catégories.
- Les droits.
- Les paramètres.
- Les opérations en attente de synchronisation.

## 13.3 File de synchronisation

Toute opération doit être enregistrée localement avant de tenter une synchronisation.

Prévoir une file d'attente contenant :

- Identifiant de l'opération.
- Type d'opération.
- Donnée concernée.
- Date de création.
- Statut.

## 13.4 Synchronisation

Lorsque Internet revient :

1. Vérifier la connexion Google.
2. Vérifier la validité du jeton.
3. Envoyer les opérations en attente.
4. Vérifier les réponses de Google Sheets.
5. Marquer les opérations confirmées comme synchronisées.
6. Récupérer les éventuelles modifications distantes.
7. Actualiser les données locales.

La synchronisation doit pouvoir être relancée sans créer de doublons.

## 13.5 Gestion des erreurs

Afficher clairement les états :

- Synchronisé.
- Hors connexion.
- Synchronisation en cours.
- Erreur de synchronisation.
- Reconnexion Google nécessaire.

Ne jamais supprimer une opération locale avant confirmation de son enregistrement distant.

## 13.6 Limite du fonctionnement en arrière-plan

La synchronisation doit être tentée automatiquement au retour dans l'application et lorsque le navigateur permet son exécution.

Ne pas supposer que le navigateur peut effectuer une synchronisation garantie lorsque l'application est complètement fermée.

---

# 14. Sécurité et confidentialité

- Les données sont stockées dans le Drive personnel de l'utilisateur.
- Chaque compte Google possède ses propres données.
- Aucun serveur personnel ne centralise les données.
- Les autorisations OAuth doivent être minimales.
- Aucun secret OAuth privé ne doit être intégré au frontend.
- Les jetons doivent être manipulés de manière sécurisée.
- Les données locales doivent être isolées par compte.
- Prévoir une déconnexion propre.
- Une déconnexion ne doit pas supprimer les données locales non synchronisées.

Le code hébergé sur GitHub Pages est public.

La confidentialité concerne les données personnelles et les autorisations Google, pas le secret du code source.

---

# 15. Interface utilisateur

## 15.1 Principes

L'interface doit être :

- Simple.
- Minimaliste.
- Rapide.
- Lisible sur smartphone.
- Adaptée à une utilisation quotidienne.
- Sans fonctionnalités superflues.

## 15.2 Navigation

Prévoir les écrans :

1. Pointeuse.
2. Compteurs.
3. Gestion des absences.
4. Paramètres.

## 15.3 Notifications

Aucune notification n'est nécessaire.

Ne pas développer de système de rappel de pointage.

---

# 16. PWA

L'application doit être installable sur smartphone.

Prévoir :
- Manifest.
- Icônes.
- Service Worker.
- Cache des fichiers nécessaires.
- Fonctionnement hors connexion.
- Gestion des mises à jour.

L'application doit pouvoir être ouverte depuis son icône comme une application classique.

---

# 17. Règles de développement

## 17.1 Architecture modulaire

Séparer clairement :

- Interface utilisateur.
- Gestion des pointages.
- Moteur de calcul.
- Gestion des absences.
- Gestion des compteurs.
- Stockage local.
- Synchronisation Google Sheets.
- Authentification.

## 17.2 Moteur de calcul

Centraliser les calculs.

Ne pas dupliquer les règles métier dans plusieurs composants de l'interface.

Toutes les durées doivent être calculées en secondes entières, avec une granularité métier à la minute : chaque pointage est enregistré à la minute inférieure.

Ne pas utiliser de nombres flottants pour stocker les durées.

Les heures décimales ne sont qu'un format d'affichage.

## 17.3 Gestion du temps

Utiliser des horodatages précis.

Prendre en compte le fuseau horaire local.

Prévoir les changements d'heure été/hiver.

Les dates civiles doivent être distinguées des horodatages.

## 17.4 Évolutivité

Le système de catégories doit être générique.

L'ajout d'une nouvelle catégorie ne doit pas nécessiter de modifier le moteur de calcul.

La structure Google Sheets doit être versionnée pour permettre des évolutions ultérieures.

---

# 18. Tests et critères d'acceptation

L'application ne sera considérée comme terminée que lorsque les tests suivants seront validés.

## 18.1 Pointages

- Enregistrer un pointage rapide.
- Insérer un pointage manuel.
- Modifier un pointage.
- Supprimer un pointage.
- Calculer une période.
- Gérer plusieurs périodes dans une journée.
- Gérer un nombre impair de pointages.
- Afficher le temps en cours à la minute.
- Recalculer toutes les périodes après modification.

## 18.2 Temps de travail

- Calcul journalier correct.
- Calcul hebdomadaire correct.
- Calcul mensuel correct.
- Gestion des semaines avec RTT.
- Gestion des semaines avec CP.
- Gestion des jours fériés.
- Gestion des demi-journées.
- Gestion des absences cumulées.
- Affichage correct des objectifs ajustés.

## 18.3 Compteurs

- Création d'un compteur RTT.
- Création d'un compteur CP.
- Attribution de droits.
- Calcul des jours posés.
- Calcul du solde restant.
- Gestion de périodes différentes.
- Perte des droits non utilisés à échéance.
- Affichage des périodes de pose.

## 18.4 Catégories

- Créer une catégorie personnalisée.
- Modifier une catégorie.
- Supprimer ou désactiver une catégorie sans perdre son historique.
- Créer une catégorie sans compteur.
- Créer une catégorie avec compteur.
- Configurer son impact sur l'objectif hebdomadaire.

## 18.5 Hors connexion

- Enregistrer un pointage hors connexion.
- Modifier un pointage hors connexion.
- Ajouter une absence hors connexion.
- Fermer puis rouvrir l'application.
- Retrouver les données locales.
- Se reconnecter.
- Synchroniser les opérations en attente.
- Vérifier l'absence de doublons.

## 18.6 Google

- Connexion avec Google.
- Création automatique du fichier Sheets.
- Création des onglets.
- Enregistrement des pointages.
- Enregistrement des absences.
- Retrouver le fichier après reconnexion.
- Utiliser un deuxième compte Google avec un fichier distinct.

## 18.7 Déploiement

- Hébergement GitHub Pages fonctionnel.
- Installation PWA.
- Compatibilité Android.
- Compatibilité iOS.
- Fonctionnement avec le domaine personnalisé.

---

# 19. Livrables attendus

L'agent développeur doit fournir :

1. Le code source complet.
2. Une application fonctionnelle.
3. Le fichier manifest PWA.
4. Le Service Worker.
5. Les instructions de configuration Google Cloud.
6. Les instructions de configuration OAuth.
7. Les instructions de création du projet Google Sheets API.
8. Les instructions de déploiement GitHub Pages.
9. Les instructions de configuration du domaine personnalisé.
10. Une documentation d'utilisation.
11. Une documentation technique.
12. Une suite de tests automatisés du moteur de calcul.
13. Une procédure de mise à jour de l'application.

Ne pas se contenter de produire des maquettes ou une démonstration.

L'objectif est de livrer une application réellement opérationnelle.

---

# 20. Consigne finale à l'agent développeur

Développer l'application complète conformément à ce cahier des charges.

Avant le développement, analyser les spécifications et identifier les éventuelles contradictions.

Ne pas inventer de règles métier en cas d'ambiguïté importante : documenter le point et demander une clarification.

Privilégier une architecture simple, robuste, modulaire et maintenable.

Ne pas introduire de backend si une solution statique répond correctement au besoin.

Ne pas ajouter de fonctionnalités non demandées.

Ne pas considérer une fonctionnalité comme terminée tant que son fonctionnement réel et ses tests ne sont pas validés.

L'application doit être utilisable au quotidien, avec une priorité absolue donnée à la fiabilité des pointages, aux calculs horaires et à la synchronisation des données.

