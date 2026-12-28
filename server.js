'use strict';
// Serveur du site : fichiers, commandes, paiement Stripe, écran cuisine. Aucune dépendance.
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const MENU = require('./public/menu.js'), G = require('./gestion.js'), F = require('./comptes.js'), P = require('./pages.js');
const { ecran } = require('./ecran.js');
try { process.loadEnvFile(path.join(__dirname, '.env')); } catch {}

const E = process.env;
const PORT = +E.PORT || 3000;
const SITE = (E.SITE_URL || E.RENDER_EXTERNAL_URL || `http://localhost:${PORT}`).replace(/\/$/, '');
const DATA = path.resolve(__dirname, E.DATA_DIR || 'data');
const PUB = path.join(__dirname, 'public');
const STRIPE = E.STRIPE_API_URL || 'https://api.stripe.com';
const config = JSON.parse(fs.readFileSync(path.join(__dirname, 'config.json'), 'utf8'));
const JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];

/* ---------- Stockage ---------- */
fs.mkdirSync(DATA, { recursive: true });
const FICHIER = path.join(DATA, 'commandes.json');
let db = { numero: 0, ouvert: true, commandes: [] };
if (fs.existsSync(FICHIER)) db = JSON.parse(fs.readFileSync(FICHIER, 'utf8')); // illisible = arrêt, pour ne rien écraser
db.modifs ??= { prix: {}, rupture: {} }; db.stock ??= []; db.reglages ??= {}; db.recettes ??= {}; db.mouvements ??= []; db.clients ??= []; db.allergenes ??= {};
// Fidélité : 1 € = 1 point, 100 points = 5 € de remise. Réglable dans Gestion > Offres.
db.offres ??= { pizza: { actif: true, du: '', au: '' }, fidelite: { actif: true, parEuro: 1, seuil: 100, valeur: 500 } };
db.livraison ??= G.LIVRAISON;
const PIZZAS = new Set(MENU.categories.find(c => c.id === 'pizzas').articles.flatMap(g => g.liste.map(a => a.id)));
if (!db.pizzasDeuxTailles) { // une seule fois : nouveaux tarifs Senior et Mega, livraison des pizzas dès 18:00
  db.pizzasDeuxTailles = true;
  for (const k of Object.keys(db.modifs?.prix || {})) if (PIZZAS.has(k.split('/')[0])) delete db.modifs.prix[k];
  db.livraison = { ...db.livraison, pizzaDes: '18:00', creneaux: db.livraison.creneaux.map(([a, z]) => [a === '18:30' ? '18:00' : a, z]) };
}
// Proposée seulement si le client peut payer en ligne : le coursier n'encaisse pas.
const livraisonEnCours = () => { const { actif, ...l } = db.livraison; return actif && carteEnLigne() ? l : null; };
function offresEnCours() {
  const { pizza: p, fidelite: f } = db.offres, auj = G.dateParis(Date.now());
  return { pizza: p.actif && (!p.du || auj >= p.du) && (!p.au || auj <= p.au), pizzaAu: p.au, fidelite: f.actif ? { parEuro: f.parEuro, seuil: f.seuil, valeur: f.valeur } : null };
}
config.fermetures = [];
const appliquer = () => { MENU.appliquer(db.modifs); Object.assign(config, db.reglages); };
appliquer();
function sauver() {
  const tmp = FICHIER + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(db), { mode: 0o600 });
  fs.renameSync(tmp, FICHIER);
}
// RGPD : le nom et le téléphone sont effacés 90 jours après la commande.
function anonymiser() {
  const limite = Date.now() - 90 * 864e5; let n = 0;
  for (const c of db.commandes) if (c.telephone && Date.parse(c.creee) < limite) { c.nom = 'Client'; c.telephone = ''; c.note = ''; delete c.adresse; n++; }
  if (F.nettoyer(db) || n) sauver();
}
anonymiser(); setInterval(anonymiser, 864e5).unref();

/* ---------- Horaires (heure de Paris) ---------- */
const min = h => { const [a, b] = h.split(':').map(Number); return a * 60 + b; };
function maintenant(d = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', weekday: 'long', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(d).map(x => [x.type, x.value]));
  return { date: G.dateParis(d), jour: JOURS.indexOf(p.weekday), minutes: +p.hour * 60 + +p.minute };
}
function dansHoraires(h, { jour, minutes }) {
  if (!Object.values(h || {}).some(x => x.length)) return true; // horaires non renseignés
  const plages = i => h[JOURS[(i + 7) % 7]] || [];
  return plages(jour).some(([a, b]) => min(b) > min(a) ? minutes >= min(a) && minutes < min(b) : minutes >= min(a))
    || plages(jour - 1).some(([a, b]) => min(b) <= min(a) && minutes < min(b)); // fermeture après minuit
}

/* ---------- Commandes ---------- */
class Refus extends Error { constructor(m, code = 400) { super(m); this.code = code; } }
const texte = (x, n) => typeof x === 'string' ? x.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, n) : '';

// equipe : commande saisie par le restaurant (comptoir ou téléphone), sans contrôle d'horaires ni coordonnées obligatoires.
function creerCommande(b, now = maintenant(), equipe = false) {
  if (!db.ouvert && !equipe) throw new Refus('Les commandes en ligne sont momentanément fermées.', 409);
  const nom = texte(b.nom, 60) || (equipe ? 'Comptoir' : ''), telephone = texte(b.telephone, 20), note = texte(b.note, 200);
  if (nom.length < 2) throw new Refus('Indiquez votre nom.');
  if ((!equipe || telephone) && !/^(?:\+33|0)[1-9]\d{8}$/.test(telephone.replace(/[\s.-]/g, '').replace(/^0033/, '+33'))) throw new Refus('Indiquez un numéro de téléphone français valide.');
  const L = b.mode === 'livraison' && !equipe ? livraisonEnCours() : null; let adresse;
  if (b.mode === 'livraison' && !L) throw new Refus('La livraison n’est pas disponible.');
  if (!['emporter', 'place', 'livraison'].includes(b.mode)) throw new Refus('Choisissez à emporter ou sur place.');
  if (L) {
    adresse = { rue: texte(b.adresse?.rue, 120), cp: texte(b.adresse?.cp, 5), ville: texte(b.adresse?.ville, 60), infos: texte(b.adresse?.infos, 120) };
    if (adresse.rue.length < 5) throw new Refus('Indiquez le numéro et la rue.');
    if (!L.codes.includes(adresse.cp)) throw new Refus(`Nous livrons seulement ici : ${L.codes.join(', ')}.`);
    if (adresse.ville.length < 2) throw new Refus('Indiquez la ville.');
    if (b.paiement !== 'ligne') throw new Refus('La livraison se paie en ligne, par carte bleue.');
  }
  const delai = L ? L.delai : config.delaiMinutes;
  if (!['ligne', 'comptoir'].includes(b.paiement)) throw new Refus('Choisissez un moyen de paiement.');
  if (b.paiement === 'ligne' && !carteEnLigne()) throw new Refus('Le paiement en ligne n’est pas disponible.');
  if (b.paiement === 'comptoir' && !(equipe && !b.moyen) && !config.moyens.includes(b.moyen)) throw new Refus('Choisissez un moyen de paiement.');
  let heure = '', quand = now;
  if (b.heure) {
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(b.heure)) throw new Refus('Heure de retrait invalide.');
    heure = b.heure; let m = min(heure);
    // Une heure passée de plus de 12 h est comprise comme « après minuit ».
    if (b.jour && now.date && ![now.date, G.plusJours(now.date, 1)].includes(b.jour)) throw new Refus('Choisissez à nouveau l’heure de retrait.', 409);
    const demain = b.jour && now.date ? b.jour !== now.date : m < now.minutes && now.minutes - m > 720;
    if (!equipe && !demain && m < now.minutes + delai) throw new Refus(`Choisissez une heure dans au moins ${delai} minutes.`);
    if (demain && now.date) heure += `, le ${G.plusJours(now.date, 1).slice(5).split('-').reverse().join('/')}`; // visible en cuisine et sur le ticket
    quand = { date: demain && now.date ? G.plusJours(now.date, 1) : now.date, jour: demain ? (now.jour + 1) % 7 : now.jour, minutes: m };
  }
  if (!equipe && config.fermetures.includes(quand.date)) throw new Refus('Le restaurant est exceptionnellement fermé ce jour-là.', 409);
  if (!equipe && !dansHoraires(config.horaires, quand)) throw new Refus(heure ? 'Le restaurant est fermé à cette heure.' : 'Le restaurant est fermé. Choisissez une heure de retrait.', 409);
  if (L && !L.creneaux.some(([a, z]) => quand.minutes >= min(a) && quand.minutes <= min(z))) throw new Refus(`Livraison possible de ${L.creneaux.map(x => x.join(' à ')).join(' et de ')}. Choisissez une heure.`, 409);
  if (!Array.isArray(b.lignes) || !b.lignes.length || b.lignes.length > 40) throw new Refus('Votre panier est vide ou trop grand.');
  let lignes; try { lignes = b.lignes.map(MENU.calculer); } catch (e) { throw new Refus(e.message); }
  const offres = offresEnCours(), client = equipe ? F.parTel(db, telephone) : F.parJeton(db, b.jeton);
  if (b.utiliserPoints === true && !client) throw new Refus('Reconnectez-vous à votre compte pour utiliser vos points.', 409);
  const { brut, remises, sousTotal, total, pointsUtilises } = MENU.totaux(lignes, { ...offres, ...(L && { pizza: offres.pizza && L.pizza, frais: L.frais }), points: b.utiliserPoints === true ? client.points : 0 });
  if (L && L.pizzaDes && quand.minutes < min(L.pizzaDes) && lignes.some(l => PIZZAS.has(l.id))) throw new Refus(`Les pizzas sont livrées à partir de ${L.pizzaDes}. Choisissez une heure plus tard, ou le retrait.`, 409);
  if (L && sousTotal < L.minimum) throw new Refus(`Livraison à partir de ${(L.minimum / 100).toFixed(2).replace('.', ',')} € de commande.`);
  if (b.paiement === 'ligne' && total < 50) throw new Refus('Pour ce montant, choisissez le paiement au comptoir.');
  if (Number.isInteger(b.totalAffiche) && b.totalAffiche !== total) throw new Refus('Les prix viennent de changer. Rechargez la page pour voir le nouveau total.', 409);
  const c = { id: crypto.randomUUID(), numero: 0, creee: new Date().toISOString(), nom, telephone, note, mode: b.mode, heure, origine: equipe ? 'comptoir' : 'site', paiement: b.paiement, ...(b.paiement === 'comptoir' && b.moyen && { moyen: G.MOYENS[b.moyen] }), paye: false, statut: b.paiement === 'ligne' ? 'attente' : 'nouvelle', lignes, total, ...(L && { adresse, frais: L.frais }), ...(remises.length && { brut, remises }), ...(client && { clientId: client.id, pointsUtilises }) };
  if (client) { client.points -= pointsUtilises; client.vu = Date.now(); }
  if (c.statut === 'nouvelle') { c.numero = ++db.numero; G.sortirStock(db, c); }
  db.commandes.push(c); sauver();
  return c;
}
function marquerPayee(c, session) {
  if (c.paye || session.payment_status !== 'paid' || session.amount_total !== c.total || session.currency !== 'eur') return;
  c.paye = true; c.statut = 'nouvelle'; c.numero = ++db.numero; c.payeeLe = new Date().toISOString(); G.sortirStock(db, c); sauver();
}

/* ---------- Stripe ---------- */
async function stripe(chemin, corps, cle) {
  const r = await fetch(STRIPE + '/v1/' + chemin, {
    method: corps ? 'POST' : 'GET', body: corps, signal: AbortSignal.timeout(15000),
    // Version fixe : un changement chez Stripe ne casse pas le paiement.
    headers: { Authorization: 'Bearer ' + E.STRIPE_SECRET_KEY, 'Stripe-Version': '2026-09-30.endive', ...(corps && { 'Content-Type': 'application/x-www-form-urlencoded', 'Idempotency-Key': cle }) }
  });
  const j = await r.json();
  if (!r.ok) throw new Error('Stripe : ' + (j.error?.message || r.status));
  return j;
}
// Une clé de test refuse les vraies cartes : une fois le site ouvert aux clients, elle ne propose plus le paiement en ligne.
const carteEnLigne = () => !!E.STRIPE_SECRET_KEY && (!!E.MODE_TEST || !/^(sk|rk)_test_/.test(E.STRIPE_SECRET_KEY));
async function ouvrirPaiement(c) {
  const p = new URLSearchParams({ mode: 'payment', locale: 'fr', 'allowed_payment_method_types[0]': 'card', client_reference_id: c.id, 'metadata[commande]': c.id,
    success_url: `${SITE}/?commande=${c.id}`, cancel_url: `${SITE}/?annule=1`, expires_at: String(Math.floor(Date.now() / 1000) + 31 * 60) });
  // Stripe n'accepte pas de ligne négative : avec une remise, une seule ligne au montant final.
  const lignes = c.remises ? [{ qte: 1, unitaire: c.total, nom: `Commande ${config.nom}`, details: [...c.lignes.map(l => `${l.qte} x ${l.nom}`), ...c.remises.map(r => r.nom), ...(c.frais ? ['Livraison'] : [])] }] : c.frais ? [...c.lignes, { qte: 1, unitaire: c.frais, nom: 'Livraison', details: [] }] : c.lignes;
  lignes.forEach((l, i) => {
    const k = `line_items[${i}]`;
    p.set(`${k}[quantity]`, l.qte); p.set(`${k}[price_data][currency]`, 'eur'); p.set(`${k}[price_data][unit_amount]`, l.unitaire);
    p.set(`${k}[price_data][product_data][name]`, l.nom);
    if (l.details.length) p.set(`${k}[price_data][product_data][description]`, l.details.join(' / ').slice(0, 500));
  });
  // Client connecté : Stripe a déjà son e-mail et ne le demande pas.
  const email = db.clients.find(x => x.id === c.clientId)?.email; let s;
  if (email) { p.set('customer_email', email); try { s = await stripe('checkout/sessions', p, c.id + '-e'); } catch (e) { if (!/e-?mail/i.test(e.message)) throw e; p.delete('customer_email'); } }
  s ??= await stripe('checkout/sessions', p, c.id);
  c.session = s.id; sauver();
  return s.url;
}
function signatureValide(brut, entete, secret, now = Date.now()) {
  const parts = String(entete || '').split(',').map(x => x.split('='));
  const t = parts.find(x => x[0] === 't')?.[1];
  if (!secret || !t || Math.abs(now / 1000 - t) > 300) return false;
  const h = crypto.createHmac('sha256', secret).update(t + '.').update(brut).digest();
  return parts.some(([k, x]) => { if (k !== 'v1') return false; const b = Buffer.from(x || '', 'hex'); return b.length === h.length && crypto.timingSafeEqual(b, h); });
}

/* ---------- Référencement : fiche restaurant pour Google et aperçu de partage ---------- */
function pageAccueil() {
  const h = s => String(s).replace(/[&<>"]/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[m]);
  const [rue, cp = '', ville = ''] = config.adresse.split(/,\s*(\d{5})\s+/);
  const EN = { lundi: 'Monday', mardi: 'Tuesday', mercredi: 'Wednesday', jeudi: 'Thursday', vendredi: 'Friday', samedi: 'Saturday', dimanche: 'Sunday' };
  const heures = Object.entries(config.horaires).flatMap(([j, p]) => p.map(([opens, closes]) => ({ '@type': 'OpeningHoursSpecification', dayOfWeek: EN[j], opens, closes })));
  const fiche = { '@context': 'https://schema.org', '@type': 'FastFoodRestaurant', name: config.nom, url: SITE + '/', image: SITE + '/partage.jpg', menu: SITE + '/#la-carte',
    servesCuisine: ['Burgers', 'Kebab', 'Tacos', 'Pizza'], currenciesAccepted: 'EUR', paymentAccepted: config.moyens.map(m => G.MOYENS[m]).join(', '), hasMenu: Object.keys(P.PAGES).map(u => SITE + u), address: { '@type': 'PostalAddress', streetAddress: rue, postalCode: cp, addressLocality: ville, addressCountry: 'FR' },
    ...(config.telephone && { telephone: config.telephone }), ...(heures.length && { openingHoursSpecification: heures }) };
  const titre = h(`${config.nom}${ville ? ' à ' + ville : ''} : burgers, tacos, pizzas à commander en ligne`);
  const seo = `${E.MODE_TEST ? '<meta name="robots" content="noindex">' : ''}<link rel="canonical" href="${h(SITE)}/"><meta property="og:type" content="website"><meta property="og:locale" content="fr_FR"><meta property="og:title" content="${titre}"><meta property="og:url" content="${h(SITE)}/"><meta property="og:image" content="${h(SITE)}/partage.jpg"><meta name="twitter:card" content="summary_large_image">
<script type="application/ld+json">${JSON.stringify(fiche).replace(/</g, '\\u003c')}</script>`;
  return fs.readFileSync(path.join(PUB, 'index.html'), 'utf8').replace(/<title>.*?<\/title>/, () => `<title>${titre}</title>`).replace('<!--SEO-->', () => seo).replace('<!--PAGES-->', () => P.liens());
}

// Paiements abandonnés : la page Stripe expire après 31 minutes, les points utilisés reviennent alors sur le compte.
async function paiementsAbandonnes(age = 35 * 6e4) {
  for (const c of db.commandes.filter(x => x.statut === 'attente' && x.session && Date.parse(x.creee) < Date.now() - age)) try {
    const s = await stripe('checkout/sessions/' + encodeURIComponent(c.session));
    marquerPayee(c, s);
    if (!c.paye && s.status === 'expired') { c.statut = 'echec'; F.rendre(db, c); sauver(); }
  } catch (e) { console.error(e.message); }
}
setInterval(() => { if (E.STRIPE_SECRET_KEY) paiementsAbandonnes(); }, 3e5).unref();

/* ---------- Connexion avec Google (facultative) ---------- */
const GOOGLE = !!(E.GOOGLE_CLIENT_ID && E.GOOGLE_CLIENT_SECRET);
const cookie = (req, nom) => { const x = String(req.headers.cookie || '').split(/;\s*/).find(c => c.startsWith(nom + '=')); return x ? x.slice(nom.length + 1) : ''; };
const poserCookie = (nom, v, duree) => `${nom}=${v}; Path=/api; HttpOnly; SameSite=Lax; Max-Age=${duree}${SITE.startsWith('https') ? '; Secure' : ''}`;
// Le jeton d'identité vient directement de Google en HTTPS : son contenu est sûr, on vérifie qu'il est bien destiné à ce site.
async function identiteGoogle(code) {
  const r = await fetch(E.GOOGLE_TOKEN_URL || 'https://oauth2.googleapis.com/token', { method: 'POST', signal: AbortSignal.timeout(10000),
    body: new URLSearchParams({ code, client_id: E.GOOGLE_CLIENT_ID, client_secret: E.GOOGLE_CLIENT_SECRET, redirect_uri: SITE + '/api/google/retour', grant_type: 'authorization_code' }) });
  const j = await r.json(); if (!r.ok) throw new Error(j.error || r.status);
  const g = JSON.parse(Buffer.from(String(j.id_token).split('.')[1], 'base64url'));
  if (g.aud !== E.GOOGLE_CLIENT_ID || !['https://accounts.google.com', 'accounts.google.com'].includes(g.iss) || g.exp * 1000 < Date.now()) throw new Error('identité refusée');
  return g;
}

/* ---------- HTTP ---------- */
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
const compteur = new Map(); setInterval(() => compteur.clear(), 6e5).unref();
function limiter(req, sujet, max) {
  // « cf » : Cloudflare est devant (Render) et donne l'adresse du visiteur dans cf-connecting-ip.
  const ip = (E.TRUST_PROXY === 'cf' && req.headers['cf-connecting-ip'])
    || (E.TRUST_PROXY ? String(req.headers['x-forwarded-for'] || '').split(',').pop().trim() : req.socket.remoteAddress);
  const k = sujet + ip, n = (compteur.get(k) || 0) + 1; compteur.set(k, n);
  if (n > max) throw new Refus('Trop de tentatives. Réessayez dans quelques minutes.', 429);
}
function lire(req) {
  return new Promise((ok, ko) => {
    const m = []; let n = 0;
    req.on('data', d => { n += d.length; if (n > 262144) { ko(new Refus('Requête trop grande.', 413)); req.destroy(); } else m.push(d); });
    req.on('end', () => ok(Buffer.concat(m))); req.on('error', ko);
  });
}
async function lireJson(req) {
  if (!String(req.headers['content-type']).startsWith('application/json')) throw new Refus('Format attendu : JSON.', 415);
  try { const j = JSON.parse(await lire(req)); if (j && typeof j === 'object') return j; } catch (e) { if (e instanceof Refus) throw e; }
  throw new Refus('Requête illisible.');
}
const sha = x => crypto.createHash('sha256').update(x).digest();
// GESTION_PASSWORD réserve la gestion au patron ; sans lui, le mot de passe cuisine ouvre les deux écrans.
const cuisineAutorisee = (req, res) => autoriser(req, res, 'Cuisine', [E.ADMIN_PASSWORD, E.GESTION_PASSWORD]);
const gestionAutorisee = (req, res) => autoriser(req, res, 'Gestion', [E.GESTION_PASSWORD || E.ADMIN_PASSWORD]);
function autoriser(req, res, zone, possibles) {
  const mdps = possibles.filter(m => m && m.length >= 10);
  if (!mdps.length) throw new Refus('Écran désactivé : définir un mot de passe de 10 caractères minimum (ADMIN_PASSWORD ou GESTION_PASSWORD).', 503);
  const [t, v] = String(req.headers.authorization || '').split(' ');
  if (t === 'Basic' && v) {
    const recu = Buffer.from(v, 'base64').toString(), i = recu.indexOf(':');
    if (mdps.some(m => crypto.timingSafeEqual(sha(recu.slice(i + 1)), sha(m)))) return true;
    limiter(req, 'mdp', 20);
  }
  res.setHeader('WWW-Authenticate', `Basic realm="${zone}", charset="UTF-8"`);
  throw new Refus('Mot de passe requis.', 401);
}
const publique = c => ({ id: c.id, numero: c.numero, statut: c.statut, total: c.total, paye: c.paye, moyen: c.moyen, heure: c.heure, mode: c.mode, points: c.pointsGagnes || 0 });

async function traiter(req, res) {
  const u = new URL(req.url, SITE), chemin = u.pathname;
  const json = (o, code = 200) => { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(o)); };

  if (chemin === '/mode.js' && req.method === 'GET') {
    res.writeHead(200, { 'Content-Type': TYPES['.js'], 'Cache-Control': 'no-store' });
    return res.end('window.SITE=' + JSON.stringify({ ...config, demo: false, test: !!E.MODE_TEST, ouvert: db.ouvert, modifs: db.modifs, allergenes: db.allergenes, offres: offresEnCours(), livraison: livraisonEnCours(), google: GOOGLE, carte: carteEnLigne() }).replace(/</g, '\\u003c'));
  }
  if (chemin === '/api/commandes' && req.method === 'POST') {
    limiter(req, 'commande', 10);
    const c = creerCommande(await lireJson(req));
    if (c.paiement === 'comptoir') return json(publique(c), 201);
    try { return json({ id: c.id, paiement: await ouvrirPaiement(c) }, 201); }
    catch (e) { console.error(e.message); c.statut = 'echec'; F.rendre(db, c); sauver(); throw new Refus('Le paiement en ligne ne répond pas. Réessayez ou payez au comptoir.', 502); }
  }
  if (chemin === '/api/compte') {
    const jeton = String(req.headers.authorization || '').replace(/^Bearer /, ''), moi = F.parJeton(db, jeton);
    if (req.method === 'GET') {
      if (!moi) throw new Refus('Reconnectez-vous.', 401);
      return json({ ...F.vue(moi), commandes: db.commandes.filter(c => c.clientId === moi.id && c.numero).slice(-10).reverse().map(c => ({ numero: c.numero, le: c.payeeLe || c.creee, total: c.total, statut: c.statut, plats: c.lignes.map(l => `${l.qte} × ${l.nom}`) })) });
    }
    if (req.method !== 'POST') throw new Refus('Méthode non autorisée.', 405);
    limiter(req, 'compte', 30);
    const b = await lireJson(req);
    try {
      if (b.action === 'inscription') { const x = F.inscrire(db, b); sauver(); return json(x, 201); }
      if (b.action === 'connexion') try { return json(F.connecter(db, b)); } finally { sauver(); }
      if (b.action === 'google') { // échange le cookie posé au retour de Google contre la session du site
        const j = cookie(req, 'google_session'), x = F.parJeton(db, j); if (!x) throw new Refus('La connexion avec Google a expiré. Réessayez.', 401);
        res.setHeader('Set-Cookie', poserCookie('google_session', '', 0)); return json({ jeton: j, ...F.vue(x) });
      }
      if (!moi) throw new Refus('Reconnectez-vous.', 401);
      if (b.action === 'profil') F.profil(db, moi, b);
      else if (b.action === 'motdepasse') F.changer(moi, b, jeton);
      else if (b.action === 'deconnexion') F.deconnecter(moi, jeton);
      else if (b.action === 'suppression') db.clients.splice(db.clients.indexOf(moi), 1);
      else throw new Refus('Action inconnue.');
    } catch (e) { if (e.gestion) throw new Refus(e.message); throw e; }
    sauver(); return json(F.vue(moi));
  }
  if (chemin === '/api/google' && req.method === 'GET') {
    if (!GOOGLE) throw new Refus('La connexion avec Google n’est pas activée.', 404);
    limiter(req, 'google', 30);
    const etat = crypto.randomBytes(24).toString('base64url');
    const q = new URLSearchParams({ client_id: E.GOOGLE_CLIENT_ID, redirect_uri: SITE + '/api/google/retour', response_type: 'code', scope: 'openid email profile', state: etat, prompt: 'select_account' });
    res.writeHead(302, { Location: 'https://accounts.google.com/o/oauth2/v2/auth?' + q, 'Set-Cookie': poserCookie('google_etat', etat, 600), 'Cache-Control': 'no-store' }); return res.end();
  }
  if (chemin === '/api/google/retour' && req.method === 'GET') {
    if (!GOOGLE) throw new Refus('La connexion avec Google n’est pas activée.', 404);
    const cookies = [poserCookie('google_etat', '', 0)]; let ok = false;
    try {
      const etat = cookie(req, 'google_etat');
      if (etat && etat === u.searchParams.get('state') && u.searchParams.get('code')) { const j = F.google(db, await identiteGoogle(u.searchParams.get('code'))); sauver(); cookies.push(poserCookie('google_session', j, 120)); ok = true; }
    } catch (e) { console.error('Google :', e.message); }
    res.writeHead(302, { Location: ok ? '/?google=1' : '/?google=erreur', 'Set-Cookie': cookies, 'Cache-Control': 'no-store' }); return res.end();
  }
  let m = chemin.match(/^\/api\/commandes\/([\w-]{36})$/);
  if (m && req.method === 'GET') {
    const c = db.commandes.find(x => x.id === m[1]);
    if (!c) throw new Refus('Commande introuvable.', 404);
    if (c.statut === 'attente' && c.session) try { marquerPayee(c, await stripe('checkout/sessions/' + encodeURIComponent(c.session))); } catch (e) { console.error(e.message); }
    return json(publique(c));
  }
  if (chemin === '/api/stripe' && req.method === 'POST') {
    const brut = await lire(req);
    if (!signatureValide(brut, req.headers['stripe-signature'], E.STRIPE_WEBHOOK_SECRET)) throw new Refus('Signature invalide.');
    const ev = JSON.parse(brut), s = ev.data?.object;
    if (ev.type === 'checkout.session.completed') { const c = db.commandes.find(x => x.id === s.metadata?.commande); if (c) marquerPayee(c, s); }
    return json({ ok: true });
  }
  if (chemin === '/cuisine' && req.method === 'GET') { cuisineAutorisee(req, res); res.setHeader('Cache-Control', 'no-store'); return fichier(res, path.join(__dirname, 'cuisine.html')); }
  if (chemin === '/commande' && req.method === 'GET') { cuisineAutorisee(req, res); res.setHeader('Cache-Control', 'no-store'); return fichier(res, path.join(__dirname, 'commande.html')); }
  if (chemin === '/api/cuisine/client' && req.method === 'POST') {
    cuisineAutorisee(req, res);
    const x = db.offres.fidelite.actif && F.parTel(db, (await lireJson(req)).telephone); return json(x ? { nom: x.nom || 'Client', points: x.points } : {});
  }
  if (chemin === '/api/cuisine/commande' && req.method === 'POST') {
    cuisineAutorisee(req, res);
    return json(creerCommande({ ...await lireJson(req), paiement: 'comptoir' }, maintenant(), true), 201);
  }
  if (chemin === '/api/cuisine' && req.method === 'GET') {
    cuisineAutorisee(req, res);
    const depuis = Date.now() - 864e5;
    return json({ ouvert: db.ouvert, commandes: db.commandes.filter(c => c.numero && Date.parse(c.creee) > depuis) });
  }
  if (chemin === '/api/cuisine' && req.method === 'POST') {
    cuisineAutorisee(req, res);
    const b = await lireJson(req);
    if (typeof b.ouvert === 'boolean') db.ouvert = b.ouvert;
    else {
      const c = db.commandes.find(x => x.id === b.id && x.numero);
      if (!c || !['nouvelle', 'preparation', 'prete', 'terminee', 'annulee'].includes(b.statut)) throw new Refus('Commande ou statut inconnu.');
      if (c.statut === 'annulee' && b.statut !== 'annulee' && c.clientId) throw new Refus('Cette commande est annulée. Refaites-en une nouvelle.', 409);
      if (b.statut === 'annulee') F.rendre(db, c);
      if (b.statut === 'terminee') F.gagner(db, c); else F.reprendre(db, c);
      if (b.statut === 'annulee') G.rentrerStock(db, c); else if (c.statut === 'annulee') G.sortirStock(db, c);
      c.statut = b.statut;
    }
    sauver(); return json({ ok: true });
  }
  if (chemin === '/gestion' || chemin.startsWith('/api/gestion')) {
    gestionAutorisee(req, res); res.setHeader('Cache-Control', 'no-store');
    if (chemin === '/gestion' && req.method === 'GET') return fichier(res, path.join(__dirname, 'gestion.html'));
    const du = u.searchParams.get('du'), au = u.searchParams.get('au');
    try {
      if (req.method === 'GET') {
        if (chemin === '/api/gestion') return json({ nom: config.nom, test: !!E.MODE_TEST, ouvert: db.ouvert, aujourdhui: G.dateParis(Date.now()), modifs: db.modifs, allergenes: db.allergenes, stock: db.stock, recettes: db.recettes, mouvements: db.mouvements.slice(-100).reverse(), reglages: { horaires: config.horaires, moyens: config.moyens, delaiMinutes: config.delaiMinutes, fermetures: config.fermetures } });
        if (chemin === '/api/gestion/offres') return json({ offres: db.offres, livraison: db.livraison, carte: carteEnLigne(), clients: db.clients.map(c => ({ id: c.id, email: c.email || '', nom: c.nom, telephone: c.telephone, adresse: c.adresse || '', google: !!c.google, points: c.points, vu: c.vu || c.cree })).sort((a, b) => b.vu - a.vu) });
        if (chemin === '/api/gestion/stats') return json(G.stats(db.commandes, du, au));
        if (chemin === '/api/gestion/commandes') { G.periode(du, au); return json(G.entre(db.commandes, du, au).reverse().map(({ session, ...c }) => c)); }
        if (chemin === '/api/gestion/sauvegarde') { res.setHeader('Content-Disposition', `attachment; filename="sauvegarde-${G.dateParis(Date.now())}.json"`); return json(db); }
      } else if (req.method === 'POST' && chemin === '/api/gestion') {
        const b = await lireJson(req); let code;
        if (b.action === 'ouvert' && typeof b.ouvert === 'boolean') db.ouvert = b.ouvert;
        else if (b.action === 'carte') G.modifierCarte(MENU, db.modifs, b);
        else if (b.action === 'allergenes') G.allergenes(MENU, db.allergenes, b);
        else if (b.action === 'reglages') db.reglages = G.reglages(b);
        else if (b.action === 'stock') G.modifierStock(db, b, MENU, crypto.randomUUID);
        else if (b.action === 'offres') db.offres = G.offres(b);
        else if (b.action === 'livraison') db.livraison = G.livraison(b);
        else if (b.action === 'client') {
          const x = db.clients.find(c => c.id === b.id); if (!x) throw new Refus('Client introuvable.');
          if (b.type === 'points' && Number.isInteger(b.points) && b.points >= 0 && b.points <= 1e6) x.points = b.points;
          else if (b.type === 'motdepasse') code = F.provisoire(x);
          else if (b.type === 'suppression') db.clients.splice(db.clients.indexOf(x), 1);
          else throw new Refus('Valeur invalide.');
        }
        else throw new Refus('Action inconnue.');
        appliquer(); sauver(); return json({ ok: true, code, stock: db.stock, modifs: db.modifs, allergenes: db.allergenes, recettes: db.recettes, mouvements: db.mouvements.slice(-100).reverse() });
      }
    } catch (e) { if (e.gestion) throw new Refus(e.message); throw e; }
    throw new Refus('Page introuvable.', 404);
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') throw new Refus('Méthode non autorisée.', 405);
  let nom; try { nom = decodeURIComponent(chemin); } catch { throw new Refus('Adresse invalide.'); }
  if (nom === '/' || nom === '/index.html') { res.writeHead(200, { 'Content-Type': TYPES['.html'], 'Cache-Control': 'no-cache' }); return res.end(pageAccueil()); }
  if (/^\/ecran[1-4]?$/.test(nom)) { res.writeHead(200, { 'Content-Type': TYPES['.html'], 'Cache-Control': 'no-cache' }); return res.end(ecran(nom.slice(6), { config, MENU, offres: offresEnCours(), site: SITE })); }
  if (Object.hasOwn(P.PAGES, nom)) { res.writeHead(200, { 'Content-Type': TYPES['.html'], 'Cache-Control': 'no-cache' }); return res.end(P.page(nom, { config, MENU, site: SITE, test: !!E.MODE_TEST, pizzaOfferte: !!offresEnCours().pizza })); }
  if (nom === '/allergenes') { res.writeHead(200, { 'Content-Type': TYPES['.html'], 'Cache-Control': 'no-cache' }); return res.end(P.allergenes({ config, MENU, decl: db.allergenes, site: SITE, test: !!E.MODE_TEST })); }
  if (nom === '/robots.txt' || nom === '/sitemap.xml') { res.writeHead(200, { 'Content-Type': nom === '/robots.txt' ? 'text/plain; charset=utf-8' : 'application/xml; charset=utf-8' }); return res.end(nom === '/robots.txt' ? P.robots(SITE) : P.plan(SITE)); }
  const f = path.join(PUB, nom);
  if (!f.startsWith(PUB + path.sep) || !TYPES[path.extname(f)] || !fs.existsSync(f)) throw new Refus('Page introuvable.', 404);
  res.setHeader('Cache-Control', /\.(webp|woff2|jpg|svg)$/.test(f) ? 'public, max-age=604800' : 'no-cache');
  fichier(res, f);
}
function fichier(res, f) { res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] }); fs.createReadStream(f).pipe(res); }

const serveur = http.createServer((req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff'); res.setHeader('X-Frame-Options', 'DENY'); res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('Content-Security-Policy', "default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
  traiter(req, res).catch(e => {
    if (!(e instanceof Refus)) console.error(e);
    if (res.headersSent) return res.destroy();
    res.writeHead(e.code >= 400 && e instanceof Refus ? e.code : 500, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ erreur: e instanceof Refus ? e.message : 'Erreur du serveur. Réessayez.' }));
  });
});
if (require.main === module) serveur.listen(PORT, () => console.log(`Site : ${SITE}\nCuisine : ${SITE}/cuisine\nPrise de commande : ${SITE}/commande\nGestion : ${SITE}/gestion\nPaiement en ligne : ${E.STRIPE_SECRET_KEY ? 'actif' : 'inactif (STRIPE_SECRET_KEY absente)'}`));
module.exports = { serveur, dansHoraires, creerCommande, signatureValide, paiementsAbandonnes, config, db };
