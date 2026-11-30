# Déploiement

L'application est entièrement statique. Deux méthodes sont disponibles :
GitHub Actions (recommandé) et déploiement manuel de `dist/`.

## 1. GitHub Pages via GitHub Actions

> **Prérequis : le dépôt doit être public.** Sur un compte GitHub gratuit,
> GitHub Pages n'est disponible que pour les dépôts publics (un dépôt privé
> nécessite GitHub Pro/Team). Le code ne contient aucun secret : cf.
> [SPECIFICATIONS_ANALYSE.md](SPECIFICATIONS_ANALYSE.md) et la section
> « Sécurité » du [README](../README.md).
>
> Pour rendre le dépôt public : **Settings → General → Danger zone →
> Change repository visibility → Make public** (saisir le nom du dépôt pour
> confirmer). L'opération est réversible.

Le workflow [.github/workflows/deploy.yml](../.github/workflows/deploy.yml)
construit et publie automatiquement l'application à chaque push sur `main`.

### Activation (une seule fois)

1. Pousser le dépôt sur GitHub (branche `main`).
2. Dans le dépôt : **Settings → Pages**.
3. **Build and deployment → Source** : choisir **GitHub Actions**.
4. Aller dans l'onglet **Actions**, sélectionner « Déploiement GitHub Pages »
   et cliquer sur **Re-run all jobs** si le premier passage a eu lieu avant
   l'activation de Pages.
5. L'URL publiée est affichée dans **Settings → Pages** :
   `https://<compte>.github.io/pointeuse/`.

### Chemin de déploiement

Le build utilise `base: './'` : les chemins des ressources sont relatifs. Le
même build fonctionne donc :

- à la racine d'un domaine (`https://pointeuse.davidlouise.fr/`) ;
- dans un sous-dossier GitHub Pages (`https://<compte>.github.io/pointeuse/`).

Aucune variable n'est à modifier lors d'un changement de domaine.

### N'oublier pas le client OAuth

L'URL de déploiement doit figurer dans les **origines JavaScript autorisées**
du client OAuth (cf. [GOOGLE_CLOUD.md](GOOGLE_CLOUD.md#4-créer-le-client-oauth)) :

- `https://<compte>.github.io` (sans `/pointeuse`) ;
- `https://pointeuse.davidlouise.fr` si le domaine personnalisé est utilisé.

## 2. Déploiement manuel

```bash
npm ci
npm test
npm run build
```

Le dossier `dist/` contient l'application complète (`index.html`, `assets/`,
`sw.js`, `manifest.webmanifest`, `config.json`, `icons/`). Il peut être publié
sur n'importe quel hébergeur statique (Netlify, Cloudflare Pages, serveur
Apache/Nginx…).

Exemple avec le serveur d'aperçu local :

```bash
npm run preview -- --port 4173
```

## 3. Domaine personnalisé `pointeuse.davidlouise.fr`

### Côté DNS

Créer un enregistrement `CNAME` :

| Type | Nom | Valeur | TTL |
| --- | --- | --- | --- |
| CNAME | `pointeuse` | `<compte>.github.io.` | 10800 |

> **Ne pas** ajouter de fichier `CNAME` au dépôt : avec un déploiement par
> GitHub Actions, ce fichier est ignoré et n'est pas nécessaire. Le domaine se
> configure uniquement dans **Settings → Pages → Custom domain**.

**Chez Gandi** (console `admin.gandi.net` → *Nom de domaine* → `davidlouise.fr`
→ *Enregistrements DNS* → *Ajouter un enregistrement*) :

- Type : `CNAME`
- TTL : `10800` secondes
- Nom : `pointeuse` (le champ affiche `.davidlouise.fr` à droite)
- Nom d'hôte : `davidlouiz.github.io.` (le point final est important)

La prévisualisation doit afficher :

```
pointeuse 10800 IN CNAME davidlouiz.github.io.
```

Vérification :

```bash
dig +short CNAME pointeuse.davidlouise.fr @ns-99-b.gandi.net   # -> davidlouiz.github.io.
dig +short pointeuse.davidlouise.fr @8.8.8.8                   # -> 185.199.108.153 (etc.)
```

> Avec un domaine racine (`davidlouise.fr`), utiliser des enregistrements `A`
> vers les IP de GitHub Pages. Ici, le sous-domaine `pointeuse` impose un
> `CNAME`.

### Côté GitHub

1. **Settings → Pages → Custom domain** : saisir `pointeuse.davidlouise.fr`,
   puis **Save**.
2. Patienter le temps de la vérification DNS, puis cocher
   **Enforce HTTPS** (certificat Let's Encrypt fourni par GitHub).
3. GitHub crée automatiquement un fichier `CNAME` dans la branche publiée.

### Côté Google Cloud

Ajouter `https://pointeuse.davidlouise.fr` dans les origines JavaScript
autorisées du client OAuth, sinon la connexion Google est refusée
(`origin_mismatch`).

## 4. Vérification après déploiement

1. Ouvrir l'URL publiée : l'écran Pointeuse s'affiche avec le total à
   `00:00:00`.
2. **Installation PWA** :
   - Android/Chrome : menu ⋮ → *Installer l'application* ;
   - iOS/Safari : *Partager* → *Sur l'écran d'accueil*.
3. Créer un pointage, fermer l'application, la rouvrir : le pointage est
   toujours présent.
4. Activer le mode avion, créer un pointage : il est enregistré localement et
   le badge indique « Hors ligne ».
5. Désactiver le mode avion, revenir dans l'application : la synchronisation
   se déclenche et le badge passe à « Synchronisé ».

## 5. Rollback

Les déploiements GitHub Pages sont rattachés à un commit :

1. Onglet **Actions** → sélectionner un déploiement antérieur réussi ;
2. **Re-run all jobs** sur ce commit, ou revenir au commit précédent
   (`git revert`) et pousser.

L'application étant hors ligne d'abord, un rollback de courte durée n'entraîne
aucune perte de données : chaque appareil conserve sa copie locale.
