# Configuration Google Cloud et OAuth

Cette procédure crée les identifiants nécessaires à la synchronisation Google
Sheets. Elle est à faire **une seule fois** pour l'application, avec le compte
Google propriétaire du projet Google Cloud (pas nécessairement le même que
celui des données, mais c'est plus simple).

> **État actuel du projet (déjà configuré)**
>
> | Élément | Valeur |
> | --- | --- |
> | Projet Google Cloud | `pointeuse` — identifiant `pointeuse-516311` |
> | API activées | Google Sheets API, Google Drive API |
> | Écran de consentement | Google Auth Platform, type **Externe**, état **Test** |
> | Champs d'application | `openid`, `email`, `profile`, `.../auth/drive.file` |
> | Utilisateur de test | le compte propriétaire du projet (1/100) |
> | Client OAuth | `Pointeuse Web` (Application Web) — son ID est dans `public/config.json` |
> | Origines autorisées | `https://davidlouiz.github.io`, `https://pointeuse.davidlouise.fr`, `http://localhost:5173`, `http://localhost:4173` |
>
> Les sections suivantes décrivent la procédure complète, utile pour recréer la
> configuration ou en ouvrir une nouvelle.

> Aucun secret n'est nécessaire : le flux utilisé est le modèle « token » de
> Google Identity Services (application de type *Web*, sans `client_secret`).
> L'identifiant client est public par nature.

## 1. Créer le projet Google Cloud

1. Ouvrir <https://console.cloud.google.com/>.
2. En haut de page, sélectionner le sélecteur de projet → **Nouveau projet**.
   - Nom : `pointeuse` (ou tout autre nom).
   - Emplacement : *Aucune organisation* suffit.
3. Attendre la création puis sélectionner le projet.

## 2. Activer les API nécessaires

Menu **API et services → Bibliothèque**, puis activer :

1. **Google Sheets API** — lecture et écriture des onglets.
2. **Google Drive API** — création et recherche du classeur
   (`drive.file` n'autorise que les fichiers créés par l'application).

*(L'API « People » / « userinfo » n'a pas besoin d'être activée : l'endpoint
`oauth2/v3/userinfo` est disponible par défaut avec les scopes `openid`/`email`.)*

## 3. Configurer l'écran de consentement OAuth

Menu **API et services → Écran de consentement OAuth**.

1. Type d'utilisateur : **Externe** (permet une ouverture publique ultérieure).
2. Renseigner :
   - Nom de l'application : `Pointeuse`.
   - Adresse e-mail d'assistance : votre adresse.
   - Coordonnées du développeur : votre adresse.
3. **Scopes** : ajouter
   - `openid`, `email`, `profile`
   - `https://www.googleapis.com/auth/drive.file`
4. **Utilisateurs de test** : tant que l'application est en mode *Test*,
   ajouter l'adresse Google qui utilisera l'application. C'est la restriction
   réellement appliquée par Google avant validation publique.
5. Enregistrer.

> Pour ouvrir l'application à d'autres comptes, il faudra publier l'application
> (bouton **Publier l'application**). Les scopes utilisés (`drive.file` +
> identité) sont classés « sensibles mais non restreints » ; Google peut
> demander une vérification. En attendant, seuls les utilisateurs de test
> peuvent se connecter — ce qui correspond au besoin d'une première version
> limitée à une liste de comptes.

## 4. Créer le client OAuth

Menu **API et services → Identifiants → Créer des identifiants → ID client
OAuth**.

1. Type d'application : **Application Web**.
2. Nom : `Pointeuse Web`.
3. **Origines JavaScript autorisées** — ajouter chaque origine utilisée, sans
   chemin :
   - `http://localhost:5173` (développement)
   - `http://localhost:4173` (aperçu du build)
   - `https://davidlouiz.github.io` (GitHub Pages)
   - `https://pointeuse.davidlouise.fr` (domaine personnalisé, si utilisé)
4. **URI de redirection autorisés** : aucun n'est nécessaire (le flux token
   reste dans la page).
5. Créer, puis copier l'**ID client** (de la forme
   `1234567890-xxxxxxxx.apps.googleusercontent.com`).

## 5. Renseigner l'application

Éditer `public/config.json` :

```json
{
  "googleClientId": "1234567890-xxxxxxxx.apps.googleusercontent.com",
  "appName": "Pointeuse",
  "version": "1.0.0"
}
```

Puis reconstruire et redéployer (`npm run build`, cf.
[docs/DEPLOIEMENT.md](DEPLOIEMENT.md)).

## 6. Vérifications

1. Ouvrir l'application, onglet **Réglages → Compte Google → Se connecter avec
   Google**.
2. Accepter les autorisations demandées (identité + accès aux fichiers créés
   par l'application).
3. Un classeur **Pointeuse** doit apparaître dans le Drive
   (`https://drive.google.com/`), avec les onglets `Configuration`,
   `Pointages`, `Absences`, `Catégories`, `Droits`, `Historique`.
4. Le badge de synchronisation passe à « Synchronisé ».

## Dépannage

| Symptôme | Cause probable | Solution |
| --- | --- | --- |
| `Erreur 400: origin_mismatch` | Origine absente du client OAuth | Ajouter l'origine exacte (`https://…`, sans slash final) dans la console |
| `Erreur 403: access_denied` | Compte non listé en utilisateur de test | Ajouter l'adresse dans l'écran de consentement |
| Aucun classeur créé | API Drive/Sheets non activées | Activer les deux API dans le projet |
| `Synchronisation impossible : Google API 403` | Fichier créé par un autre client OAuth | Utiliser le même ID client ou supprimer l'ancien classeur |
| Classeur introuvable après réinstallation | Le fichier existe mais `drive.file` ne le voit plus | Ne pas supprimer l'ancien fichier ; le retrouver depuis le Drive, ou repartir d'un nouveau classeur (les données locales sont renvoyées) |
