# Procédure de mise à jour

## 1. Mettre à jour l'application

### Cas normal (aucune donnée déplacée)

1. Modifier le code sur `main`.
2. Vérifier localement :

   ```bash
   npm test
   npm run build
   npm run preview
   ```

3. Mettre à jour `version` dans `public/config.json` et `version` dans
   `package.json` (affiché dans **Réglages → À propos**).
4. Commiter et pousser : le workflow GitHub Actions reconstruit et redéploie.
5. Sur chaque appareil, ouvrir l'application : un bandeau « Une nouvelle
   version est disponible » apparaît ; toucher **Mettre à jour**. Sans
   rechargement, **Réglages → À propos → Vérifier les mises à jour** force la
   vérification en ligne et affiche le bandeau si besoin.

### Déploiement manuel

```bash
npm ci && npm test && npm run build
# publier le contenu de dist/ sur l'hébergeur statique
```

## 2. Mettre à jour le schéma de données

Le schéma est versionné dans l'onglet `Configuration` (`schema_version`).

### Ajouter un champ (compatible)

1. Ajouter le champ dans `src/core/types.ts` avec une valeur par défaut.
2. Ajouter la colonne dans `HEADERS` et dans `*ToRow` / `*FromRecord`
   (`src/sync/schema.ts`). `*FromRecord` doit tolérer l'absence de la colonne
   (valeur par défaut).
3. Incrémenter `SCHEMA_VERSION` si le sens des données change.
4. Ajouter un test aller-retour dans `tests/schema.test.ts`.
5. Documenter la colonne dans [TECHNIQUE.md](TECHNIQUE.md#51-structure-du-classeur).

Les anciennes feuilles restent lisibles ; les nouvelles colonnes apparaissent
automatiquement à la première synchronisation.

### Renommer ou supprimer un champ (incompatible)

1. Écrire la conversion dans `*FromRecord` (lecture de l'ancien nom).
2. Garder la lecture de l'ancienne colonne pendant au moins une version.
3. Incrémenter `SCHEMA_VERSION`.
4. Documenter la migration dans ce fichier.

Aucune perte de données n'est possible : le classeur est réécrit à partir de
l'état fusionné, et l'appareil conserve toujours sa copie locale.

## 3. Mettre à jour les catégories et paramètres

Ces changements se font **dans l'application**, sans redéploiement :

- objectif hebdomadaire, journée/demi-journée de référence : Réglages ;
- nouvelle catégorie, compteur, impact sur l'objectif, valeurs horaires :
  Réglages → Catégories ;
- droits annuels : Compteurs → Attribuer.

## 4. Changer de compte Google

1. Réglages → **Se déconnecter** (les données locales sont conservées).
2. **Se connecter avec Google** avec l'autre compte : un classeur distinct est
   créé ou retrouvé, les données de chaque compte restent séparées.

## 5. Restaurer des données

Les données de référence sont dans le Google Sheets (Drive → historique des
versions du fichier : *Fichier → Historique des versions*).

Pour restaurer une version antérieure :

1. ouvrir le classeur, **Fichier → Historique des versions → Voir l'historique
   des versions** ;
2. restaurer la version souhaitée ;
3. relancer la synchronisation depuis l'application (Réglages →
   **Synchroniser maintenant**) : les lignes restaurées sont fusionnées selon
   `updated_at`.

> La version la plus récemment modifiée gagne. Si l'appareil possède des
> modifications plus récentes, elles sont conservées : faites la restauration
> depuis un appareil à jour, ou supprimez les données locales avant de
> resynchroniser.

## 6. Vérifications après mise à jour

- [ ] `npm test` passe intégralement.
- [ ] Le build ne présente pas d'avertissement bloquant.
- [ ] L'application s'ouvre, les données existantes sont visibles.
- [ ] Un pointage de test est enregistré puis supprimé.
- [ ] La synchronisation passe à « Synchronisé » et le classeur contient la
      ligne.
- [ ] Le bandeau de mise à jour fonctionne sur mobile.
- [ ] **Réglages → Vérifier les mises à jour** répond « dernière version »
      quand rien n'a changé et détecte une version publiée plus récente.
