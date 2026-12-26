# Site de commande du restaurant

Site avec carte, panier, commande à emporter ou sur place, paiement par carte (Stripe) ou au comptoir, et un écran cuisine.
Aucune dépendance à installer : il faut seulement Node.js 20.12 ou plus récent.

## Lancer

```bash
cp .env.example .env
```

```bash
npm start
```

- Site : http://localhost:3000
- Cuisine : http://localhost:3000/cuisine (identifiant libre, mot de passe = `ADMIN_PASSWORD` du fichier `.env`)

- Gestion : http://localhost:3000/gestion (mot de passe = `GESTION_PASSWORD`, ou `ADMIN_PASSWORD` s'il est vide)

## Écran de gestion

Ventes, historique des commandes et export Excel, prix et ruptures, stock, horaires et fermetures exceptionnelles.
Les changements faits là s'appliquent tout de suite et passent avant `config.json` et `public/menu.js`. Ils sont enregistrés dans `DATA_DIR`.
Ce n'est pas un logiciel de caisse : les paiements au comptoir ne sont pas enregistrés.

## Offres et fidélité

Réglables dans Gestion > Offres et clients : 2e pizza offerte (dates facultatives) et points de fidélité.
Les comptes clients sont facultatifs : e-mail et mot de passe (haché), ou Google. Nom, téléphone et adresse facultatifs. Les points s'ajoutent quand la commande est remise et reviennent si elle est annulée ou jamais payée.

### Activer « Continuer avec Google »

1. Sur https://console.cloud.google.com, créer un projet, puis configurer l'écran de consentement (type Externe).
2. Créer un identifiant « ID client OAuth », type « Application Web ».
3. URI de redirection autorisée : `SITE_URL` suivi de `/api/google/retour` (exemple : `https://leregale.fr/api/google/retour`).
4. Mettre `GOOGLE_CLIENT_ID` et `GOOGLE_CLIENT_SECRET` dans les variables de l'hébergeur. Sans eux, le bouton est caché.

### Installer sur un VPS (IONOS, OVH...)

Serveur Ubuntu 24.04 seul, sans Plesk. `hebergement/installe-leregale.sh` installe tout (Node.js, HTTPS, pare-feu, sauvegarde de nuit) et sert aussi aux mises à jour. Réglages : `/etc/leregale.env`. Données : `/var/lib/leregale`. Ouverture aux clients : ajouter `--ouvrir`. Clés Stripe et Google : ajouter `--cles`. Mise à jour depuis le serveur : `bash /opt/leregale/hebergement/installe-leregale.sh`.

## Prise de commande et tickets

- http://localhost:3000/commande (mot de passe cuisine) : commandes au comptoir ou par téléphone, envoyées en cuisine.
- Tickets client et cuisine, papier 80 ou 58 mm, avec l'imprimante installée sur l'appareil.
- Pour imprimer sans fenêtre de confirmation, ouvrir Chrome avec l'option `--kiosk-printing`.
- Chaque commande sort du stock les produits réglés dans Gestion > Stock ; une annulation les remet.

## Modifier

| Quoi | Où |
|---|---|
| Nom, adresse, téléphone, horaires, mentions légales | `config.json` |
| Plats, prix (en centimes), sauces, boissons, suppléments | `public/menu.js` |
| Photos | `public/img/` |
| Plats de la vitrine en haut de page | liste `UNE` dans `public/app.js` (image `hero-` et `mini-` du plat) |
| Textes et prix des 3 bannières | `public/index.html`, section `promos` (à changer aussi si un prix change) |

Horaires, exemple avec deux services et une fermeture après minuit :
`"vendredi": [["11:30", "14:30"], ["18:00", "01:00"]]`. Tant que tous les jours sont vides, le site accepte les commandes 24 h/24.
Redémarrer le serveur après une modification.

## Mettre en ligne

1. Prendre un hébergeur qui fait tourner Node.js en continu **avec un disque persistant** (un VPS, Render, Railway...). Un hébergement de pages statiques ne suffit pas. Une seule instance du serveur.
2. Brancher le nom de domaine en HTTPS, et renseigner dans l'hébergeur : `SITE_URL` (https://...), `ADMIN_PASSWORD`, `DATA_DIR` (sur le disque persistant), `TRUST_PROXY` (`cf` chez Render, `1` derrière un autre proxy). Chez Render, `hebergement/render-production.yaml` règle tout sauf `ADMIN_PASSWORD` et les clés Stripe.
3. Créer un compte Stripe au nom du restaurant. Mettre d'abord la clé `sk_test_...` dans `STRIPE_SECRET_KEY` et commander avec la carte de test 4242 4242 4242 4242.
4. Dans Stripe, ajouter un webhook vers `https://VOTRE-DOMAINE/api/stripe` pour l'événement `checkout.session.completed`, et copier son secret dans `STRIPE_WEBHOOK_SECRET`. Sans lui, un client qui ferme la page juste après avoir payé n'apparaît pas en cuisine.
5. Quand tout marche, passer aux clés `sk_live_...` et refaire un webhook en mode réel.

Les remboursements se font dans Stripe. Les commandes sont dans `DATA_DIR/commandes.json` : à sauvegarder.

## Passer de l'essai gratuit à la version définitive (Render)

`render.yaml` installe une version d'essai gratuite, sans sauvegarde des commandes. Pour ouvrir aux clients, copier `hebergement/render-production.yaml` à la place de `render.yaml`, et supprimer la variable `MODE_TEST` dans Render.

## Tests

```bash
npm test
```

## Menu sur les télévisions

Quatre écrans animés : `/ecran1` (burgers et tacos), `/ecran2` (sandwichs), `/ecran3` (pizzas), `/ecran4` (assiettes, snacks, desserts). `/ecran` permet de choisir avec la télécommande. Chaque écran relit la carte toutes les minutes.
