'use strict';
const { test, before, after } = require('node:test'), assert = require('node:assert/strict');
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path'), crypto = require('crypto');
const E = process.env, dir = fs.mkdtempSync(path.join(os.tmpdir(), 'resto-'));
let base, faux, S, session = { payment_status: 'unpaid' }, recu;
before(async () => {
  faux = http.createServer((q, r) => { let b = ''; q.on('data', d => b += d); q.on('end', () => { if (q.method === 'POST') recu = new URLSearchParams(b); r.setHeader('Content-Type', 'application/json'); r.end(JSON.stringify(q.method === 'POST' ? { id: 'cs_1', url: 'https://checkout.stripe.com/x' } : session)); }); });
  await new Promise(k => faux.listen(0, k));
  Object.assign(E, { MODE_TEST: '1', DATA_DIR: dir, STRIPE_API_URL: 'http://localhost:' + faux.address().port, STRIPE_SECRET_KEY: 'sk_test_x', STRIPE_WEBHOOK_SECRET: 'whsec_x', ADMIN_PASSWORD: 'motdepasse-test', TRUST_PROXY: '1' });
  S = require('../server.js'); S.config.horaires = {}; /* tests valables à toute heure */ await new Promise(k => S.serveur.listen(0, k)); base = 'http://localhost:' + S.serveur.address().port;
});
after(() => { S.serveur.closeAllConnections(); S.serveur.close(); faux.closeAllConnections(); faux.close(); fs.rmSync(dir, { recursive: true }); });
let ip = 0;
const post = (u, b, h = {}) => fetch(base + u, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '10.0.0.' + ++ip, ...h }, body: JSON.stringify(b) });
const tacos = { id: 'tacos', format: 'double', qte: 2, options: { viandes: ['Kebab', 'Tenders'], supplements: ['Lardon', 'Œuf'], boisson: ['Coca-Cola'] } };
const cmd = x => ({ nom: 'Test', telephone: '06 12 34 56 78', mode: 'emporter', paiement: 'comptoir', moyen: 'cb', lignes: [tacos], ...x });
const auth = { Authorization: 'Basic ' + Buffer.from('cuisine:motdepasse-test').toString('base64') };

test('prix calculé par le serveur', async () => {
  const r = await post('/api/commandes', cmd({ total: 1, lignes: [{ ...tacos, prix: 1 }] })), j = await r.json();
  assert.equal(r.status, 201); assert.equal(j.total, 2 * (1200 + 90 + 50)); assert.equal(j.statut, 'nouvelle');
});
test('commandes invalides refusées', async () => {
  for (const x of [{ lignes: [] }, { telephone: '123' }, { nom: '' }, { heure: '99:99' }, { mode: 'x' }, { lignes: [null] },
    { lignes: [{ ...tacos, qte: -1 }] }, { lignes: [{ ...tacos, qte: 1.5 }] }, { lignes: [{ ...tacos, id: '__proto__' }] },
    { lignes: [{ ...tacos, format: 'simple' }] }, { lignes: [{ ...tacos, options: { viandes: ['Kebab'] } }] },
    { lignes: [{ ...tacos, options: { ...tacos.options, viandes: ['Licorne'] } }] }]) assert.equal((await post('/api/commandes', cmd(x))).status, 400, JSON.stringify(x));
});
test('paiement Stripe : visible en cuisine seulement une fois payé', async () => {
  const j = await (await post('/api/commandes', cmd({ paiement: 'ligne' }))).json();
  assert.equal(j.paiement, 'https://checkout.stripe.com/x'); assert.equal(recu.get('payment_method_types[0]'), null); assert.equal(recu.get('allowed_payment_method_types[0]'), 'card'); assert.equal(recu.get('line_items[0][price_data][unit_amount]'), '1340');
  const cuisine = async () => (await (await fetch(base + '/api/cuisine', { headers: auth })).json()).commandes.some(c => c.id === j.id);
  const etat = async () => (await (await fetch(base + '/api/commandes/' + j.id)).json()).paye;
  assert.equal(await etat(), false); assert.equal(await cuisine(), false);
  session = { payment_status: 'paid', amount_total: 1, currency: 'eur' }; assert.equal(await etat(), false);
  session.amount_total = 2680; assert.equal(await etat(), true); assert.equal(await cuisine(), true);
});
test('webhook signé', async () => {
  const j = await (await post('/api/commandes', cmd({ paiement: 'ligne' }))).json();
  const ev = { type: 'checkout.session.completed', data: { object: { payment_status: 'paid', amount_total: 2680, currency: 'eur', metadata: { commande: j.id } } } };
  const t = Math.floor(Date.now() / 1000), sig = crypto.createHmac('sha256', 'whsec_x').update(t + '.' + JSON.stringify(ev)).digest('hex');
  assert.equal((await post('/api/stripe', ev, { 'Stripe-Signature': `t=${t},v1=${'0'.repeat(64)}` })).status, 400);
  assert.equal((await post('/api/stripe', ev, { 'Stripe-Signature': `t=${t},v1=${sig}` })).status, 200);
  const l = (await (await fetch(base + '/api/cuisine', { headers: auth })).json()).commandes; assert.equal(l.find(c => c.id === j.id).paye, true);
});
test('cuisine protégée, fichiers privés inaccessibles', async () => {
  assert.equal((await fetch(base + '/cuisine')).status, 401); assert.equal((await fetch(base + '/api/cuisine')).status, 401);
  for (const u of ['/..%2fserver.js', '/..%2fconfig.json', '/..%2f.env', '/%2e%2e/data/commandes.json']) assert.equal((await fetch(base + u)).status, 404);
  assert.equal((await fetch(base + '/')).status, 200);
});
test('fermeture depuis la cuisine', async () => {
  await post('/api/cuisine', { ouvert: false }, auth); assert.equal((await post('/api/commandes', cmd())).status, 409);
  await post('/api/cuisine', { ouvert: true }, auth); assert.equal((await post('/api/commandes', cmd())).status, 201);
});
test('horaires, y compris après minuit', () => {
  const h = { lundi: [['11:00', '14:00'], ['18:00', '01:00']], mardi: [] }, d = (jour, t) => S.dansHoraires(h, { jour, minutes: t * 60 });
  assert.deepEqual([d(1, 12), d(1, 15), d(1, 23), d(2, .5), d(2, 2), d(1, .5)], [true, false, true, true, false, false]);
});
test('fiche Google valide sur la page d’accueil', async () => {
  const p = await (await fetch(base + '/')).text(), j = JSON.parse(p.match(/ld\+json">(.*?)<\/script>/)[1]);
  assert.equal(j.address.postalCode, '95100'); assert.equal(j.address.addressLocality, 'Argenteuil'); assert.match(p, /<title>LE REGALE à Argenteuil/);
});
test('refus hors horaires, retrait possible à l’ouverture', () => {
  S.config.horaires = { mercredi: [['11:00', '23:00']] };
  const c = x => S.creerCommande(cmd(x), { jour: 3, minutes: 9 * 60 });
  try { assert.throws(() => c({}), /fermé/); assert.throws(() => c({ heure: '10:30' }), /fermé/); assert.equal(c({ heure: '11:30' }).heure, '11:30'); } finally { S.config.horaires = {}; }
});
test('limite de commandes par visiteur, même derrière Cloudflare', async () => {
  E.TRUST_PROXY = 'cf';
  try {
    const de = ip => post('/api/commandes', {}, { 'CF-Connecting-IP': ip, 'X-Forwarded-For': '9.9.9.9' });
    for (let i = 0; i < 10; i++) assert.equal((await de('1.1.1.1')).status, 400);
    assert.equal((await de('1.1.1.1')).status, 429); assert.equal((await de('2.2.2.2')).status, 400);
  } finally { E.TRUST_PROXY = '1'; }
});
test('mode test : annoncé au client et masqué à Google', async () => {
  const lire = async u => (await fetch(base + u)).text();
  E.MODE_TEST = '';
  assert.doesNotMatch(await lire('/'), /noindex/);
  E.MODE_TEST = '1';
  try { assert.match(await lire('/'), /noindex/); assert.match(await lire('/mode.js'), /"test":true/); } finally { E.MODE_TEST = '1'; }
});

/* ---------- Gestion ---------- */
const G = require('../gestion.js');
const lireG = async u => (await fetch(base + u, { headers: auth })).json(), agir = b => post('/api/gestion', b, auth);
test('gestion : accès protégé, mot de passe séparé de la cuisine', async () => {
  for (const u of ['/gestion', '/api/gestion', '/api/gestion/sauvegarde', '/api/gestion/commandes']) assert.equal((await fetch(base + u)).status, 401);
  assert.equal((await post('/api/gestion', { action: 'ouvert', ouvert: false })).status, 401);
  E.GESTION_PASSWORD = 'patron-seulement';
  try {
    const patron = { Authorization: 'Basic ' + Buffer.from('x:patron-seulement').toString('base64') };
    assert.equal((await fetch(base + '/gestion', { headers: auth })).status, 401);
    assert.equal((await fetch(base + '/gestion', { headers: patron })).status, 200);
    assert.equal((await fetch(base + '/cuisine', { headers: patron })).status, 200);
  } finally { delete E.GESTION_PASSWORD; }
});
test('gestion : prix et ruptures appliqués aux commandes', async () => {
  const total = async () => (await (await post('/api/commandes', cmd())).json()).total;
  assert.equal((await agir({ action: 'carte', cle: 'tacos/double', prix: 1300 })).status, 200);
  assert.equal(await total(), 2 * (1300 + 140));
  assert.equal((await post('/api/commandes', cmd({ totalAffiche: 2680 }))).status, 409);
  await agir({ action: 'carte', cle: 'tacos/double', prix: null }); assert.equal(await total(), 2680);
  for (const cle of ['tacos', 'viandes:Kebab']) {
    await agir({ action: 'carte', cle, rupture: true }); assert.match((await (await post('/api/commandes', cmd())).json()).erreur, /épuisé/);
    await agir({ action: 'carte', cle, rupture: false }); assert.equal(await total(), 2680);
  }
  for (const b of [{ cle: '__proto__', rupture: true }, { cle: 'tacos/double', prix: -1 }, { cle: 'tacos/double', prix: 1.5 }, { cle: 'tacos', prix: 5 }, { cle: 'tacos/double', rupture: true }]) assert.equal((await agir({ action: 'carte', ...b })).status, 400);
});
test('gestion : stock, livraison, perte et historique', async () => {
  const s = async () => lireG('/api/gestion'), st = b => agir({ action: 'stock', ...b });
  await st({ type: 'ajout', nom: 'Pain test', unite: 'pièces', qte: 10, seuil: 5 });
  assert.equal((await st({ type: 'ajout', nom: 'pain test', qte: 1, seuil: 0 })).status, 400);
  const id = (await s()).stock[0].id;
  await st({ type: 'mouvement', id, motif: 'livraison', qte: 5 }); assert.equal((await s()).stock[0].qte, 15);
  await st({ type: 'mouvement', id, motif: 'perte', qte: 99 });
  const d = await s(); assert.equal(d.stock[0].qte, 0); assert.deepEqual([d.mouvements[0].motif, d.mouvements[0].delta], ['Perte ou casse', -15]);
  for (const b of [{ type: 'valeurs', id, qte: 'x', seuil: 1 }, { type: 'mouvement', id, motif: '__proto__', qte: 1 }, { type: 'mouvement', id, motif: 'livraison', qte: 0 }, { type: 'recette', id, cle: 'inconnu', qte: 1 }]) assert.equal((await st(b)).status, 400);
  await st({ type: 'suppression', id }); assert.equal((await s()).stock.length, 0);
});
test('stock : une commande le diminue, une annulation le remet', async () => {
  const lireStock = async () => Object.fromEntries((await lireG('/api/gestion')).stock.map(x => [x.nom, x]));
  await agir({ action: 'stock', type: 'depart' }); let s = await lireStock();
  for (const [n, q] of [['Tortillas', 10], ['Coca-Cola', 1], ['Frites', 10]]) await agir({ action: 'stock', type: 'valeurs', id: s[n].id, qte: q, seuil: 0 });
  const ligne = { id: 'tacos', format: 'double', qte: 2, options: { viandes: ['Kebab', 'Escalope'], boisson: ['Coca-Cola'] } };
  const c = await (await post('/api/cuisine/commande', { mode: 'place', lignes: [ligne] }, auth)).json();
  assert.deepEqual([c.nom, c.origine, c.total, c.numero > 0], ['Comptoir', 'comptoir', 2400, true]);
  const q = async () => { s = await lireStock(); return [s.Tortillas.qte, s['Coca-Cola'].qte, s.Frites.qte]; };
  assert.deepEqual(await q(), [8, 0, 8]);
  for (let i = 0; i < 2; i++) await post('/api/cuisine', { id: c.id, statut: 'annulee' }, auth);
  assert.deepEqual(await q(), [10, 1, 10]);
  await agir({ action: 'stock', type: 'recette', cle: 'tacos', id: s.Frites.id, qte: 0 }); await agir({ action: 'stock', type: 'depart' });
  assert.equal((await lireG('/api/gestion')).recettes.tacos[s.Frites.id], undefined);
});
test('prise de commande : réservée à l’équipe, possible hors horaires', async () => {
  assert.equal((await fetch(base + '/commande')).status, 401); assert.equal((await post('/api/cuisine/commande', cmd())).status, 401);
  assert.equal((await fetch(base + '/commande', { headers: auth })).status, 200);
  assert.equal((await post('/api/cuisine/commande', cmd({ telephone: '12' }), auth)).status, 400);
  S.config.horaires = { lundi: [['11:00', '23:00']] };
  try { assert.throws(() => S.creerCommande(cmd(), { jour: 1, minutes: 60 }), /fermé/); assert.equal(S.creerCommande(cmd(), { jour: 1, minutes: 60 }, true).statut, 'nouvelle'); } finally { S.config.horaires = {}; }
});
test('gestion : horaires et fermeture exceptionnelle', async () => {
  const j = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'], horaires = Object.fromEntries(j.map(x => [x, [['11:00', '23:00']]]));
  assert.equal((await agir({ action: 'reglages', horaires, moyens: ['cb', 'especes'], delaiMinutes: 30, fermetures: ['2026-02-31'] })).status, 400);
  assert.equal((await agir({ action: 'reglages', horaires, moyens: ['cb', 'especes'], delaiMinutes: 30, fermetures: ['2027-05-01'] })).status, 200);
  const a = (date, jour) => S.creerCommande(cmd(), { date, jour, minutes: 720 });
  try { assert.throws(() => a('2027-05-01', 6), /exceptionnellement/); assert.equal(a('2027-05-02', 0).statut, 'nouvelle'); assert.match(await (await fetch(base + '/mode.js')).text(), /"delaiMinutes":30/); }
  finally { // ouvert jour et nuit pour la suite : les tests passent à toute heure
    const toujours = Object.fromEntries(j.map(x => [x, [['00:00', '12:00'], ['12:00', '00:00']]]));
    assert.equal((await agir({ action: 'reglages', horaires: toujours, moyens: ['cb', 'resto', 'especes'], delaiMinutes: 20, fermetures: [] })).status, 200);
  }
});
test('gestion : ventes à l’heure de Paris, sans les annulées ni les impayées', () => {
  const l = (creee, total, x) => ({ numero: 1, creee, total, statut: 'terminee', mode: 'emporter', lignes: [{ nom: 'Kebab', qte: 2, total }], ...x });
  const s = G.stats([l('2026-12-22T23:30:00Z', 1000), l('2026-12-23T12:00:00Z', 500, { mode: 'place', paye: true }), l('2026-12-23T12:00:00Z', 900, { statut: 'annulee' }), l('2026-12-23T12:00:00Z', 900, { numero: 0, statut: 'attente' }), l('2026-12-22T12:00:00Z', 700)], '2026-12-23', '2026-12-23');
  assert.deepEqual([s.total, s.nb, s.annulees, s.enLigne, s.place, s.avant.total, s.heures[0], s.heures[13], s.plats[0].qte], [1500, 2, 1, 500, 1, 700, 1, 1, 4]);
  assert.throws(() => G.stats([], '2020-01-01', '2026-01-01'), /an maximum/);
});

/* ---------- Offres et fidélité ---------- */
const MENU = require('../public/menu.js');
const pz = (id, format, qte = 1) => ({ id, format, qte, options: {} });
test('2e pizza offerte : la moins chère de chaque paire', async () => {
  const M = require('../public/menu.js'); assert.deepEqual(M.articles.saumon.formats.map(f => [f.id, f.prix]), [['senior', 1800], ['mega', 2400]]);
  S.db.modifs.prix = { 'reine/mega': 1000, 'saumon/mega': 1600 }; M.appliquer(S.db.modifs); // deux prix différents pour vérifier que la moins chère est offerte
  const t = (l, o = { pizza: true }) => MENU.totaux(l.map(MENU.calculer), o).total;
  assert.equal(t([pz('reine', 'mega')]), 1000); assert.equal(t([pz('reine', 'mega', 2)]), 1000);
  assert.equal(t([pz('reine', 'mega'), pz('saumon', 'mega')]), 1600); assert.equal(t([pz('reine', 'mega', 3)]), 2000);
  assert.equal(t([pz('reine', 'mega', 2), pz('saumon', 'mega')]), 2600); assert.equal(t([pz('reine', 'mega', 2)], {}), 2000);
  const j = await (await post('/api/commandes', cmd({ lignes: [pz('reine', 'mega', 2)] }))).json(); assert.equal(j.total, 1000);
  await post('/api/commandes', cmd({ paiement: 'ligne', lignes: [pz('reine', 'mega', 2)] }));
  assert.equal(recu.get('line_items[0][price_data][unit_amount]'), '1000'); assert.equal(recu.get('line_items[1][quantity]'), null);
  const of = (await lireG('/api/gestion/offres')).offres;
  await agir({ action: 'offres', ...of, pizza: { actif: true, du: '2020-01-01', au: '2020-01-02' } });
  assert.equal((await (await post('/api/commandes', cmd({ lignes: [pz('reine', 'mega', 2)] }))).json()).total, 2000);
  assert.equal((await agir({ action: 'offres', ...of, fidelite: { ...of.fidelite, seuil: 0 } })).status, 400);
  await agir({ action: 'offres', ...of });
  S.db.modifs.prix = {}; M.appliquer(S.db.modifs);
});
test('fidélité : compte, points gagnés à la remise, utilisés, puis rendus', async () => {
  const f = (b, j) => post('/api/compte', b, j ? { Authorization: 'Bearer ' + j } : {}), solde = async j => (await (await fetch(base + '/api/compte', { headers: { Authorization: 'Bearer ' + j } })).json()).points;
  const moi = { action: 'inscription', email: 'Sam@Exemple.fr', motDePasse: 'tacos-et-frites', telephone: '06 11 22 33 44' };
  for (const x of [{ motDePasse: 'court' }, { motDePasse: '12345678' }, { motDePasse: 'sam@exemple.fr' }, { motDePasse: 12345678 }, { email: 'sam' }, { telephone: '12' }]) assert.equal((await f({ ...moi, ...x })).status, 400);
  const { jeton } = await (await f(moi)).json(); assert.equal((await f(moi)).status, 400); assert.equal((await fetch(base + '/api/compte')).status, 401);
  const etat = (id, statut) => post('/api/cuisine', { id, statut }, auth);
  const c = await (await post('/api/commandes', cmd({ jeton }))).json(); assert.equal(await solde(jeton), 0);
  await etat(c.id, 'terminee'); await etat(c.id, 'terminee'); assert.equal(await solde(jeton), 26);
  await etat(c.id, 'prete'); assert.equal(await solde(jeton), 0);
  const { clients } = await lireG('/api/gestion/offres'), id = clients.find(x => x.telephone === '0611223344').id;
  await agir({ action: 'client', type: 'points', id, points: 250 });
  const d = await (await post('/api/commandes', cmd({ jeton, utiliserPoints: true }))).json(); assert.equal(d.total, 1680); assert.equal(await solde(jeton), 50);
  await etat(d.id, 'annulee'); await etat(d.id, 'annulee'); assert.equal(await solde(jeton), 250); assert.equal((await etat(d.id, 'nouvelle')).status, 409);
  assert.equal((await post('/api/commandes', cmd({ jeton: 'x'.repeat(32), utiliserPoints: true }))).status, 409);
  assert.equal((await post('/api/commandes', cmd({ utiliserPoints: true, telephone: moi.telephone }))).status, 409, 'le téléphone seul ne suffit pas');
  const p = await (await post('/api/commandes', cmd({ jeton, utiliserPoints: true, paiement: 'ligne' }))).json(); assert.equal(await solde(jeton), 50);
  session = { payment_status: 'unpaid', status: 'open' }; await S.paiementsAbandonnes(-1); assert.equal(await solde(jeton), 50);
  session.status = 'expired'; await S.paiementsAbandonnes(-1); await S.paiementsAbandonnes(-1); assert.equal(await solde(jeton), 250); assert.ok(p.id);
  const s = await (await post('/api/cuisine/commande', cmd({ telephone: moi.telephone, utiliserPoints: true }), auth)).json(); assert.equal(s.total, 1680); assert.equal(await solde(jeton), 50);
  const { code } = await (await agir({ action: 'client', type: 'motdepasse', id })).json();
  assert.equal(await solde(jeton), undefined); assert.equal((await f({ ...moi, action: 'connexion' })).status, 400);
  assert.equal((await f({ ...moi, action: 'connexion', motDePasse: code })).status, 200);
  for (let i = 0; i < 10; i++) await f({ ...moi, action: 'connexion', motDePasse: 'faux-faux' });
  assert.match((await (await f({ ...moi, action: 'connexion', motDePasse: code })).json()).erreur, /Trop d’essais/);
  assert.equal((await fetch(base + '/api/gestion/offres')).status, 401);
  assert.doesNotMatch(JSON.stringify(await lireG('/api/gestion/offres')), /hash|jetons|"sel"/);
});

test('compte : informations facultatives, profil, mot de passe, suppression', async () => {
  const f = (b, j) => post('/api/compte', b, j ? { Authorization: 'Bearer ' + j } : {}), lire = async j => (await fetch(base + '/api/compte', { headers: { Authorization: 'Bearer ' + j } }));
  const a = await (await f({ action: 'inscription', email: 'min@exemple.fr', motDePasse: 'pizza-du-soir' })).json(); assert.deepEqual([a.nom, a.telephone, a.adresse], ['', '', '']);
  const b = await (await f({ action: 'connexion', email: 'MIN@exemple.fr ', motDePasse: 'pizza-du-soir' })).json();
  assert.equal((await f({ action: 'profil', nom: 'Min', telephone: '0611223344' }, a.jeton)).status, 400, 'numéro déjà pris');
  assert.equal((await (await f({ action: 'profil', nom: 'Min', telephone: '', adresse: '1 rue X' }, a.jeton)).json()).adresse, '1 rue X');
  await post('/api/commandes', cmd({ jeton: a.jeton })); assert.equal((await (await lire(a.jeton)).json()).commandes.length, 1);
  assert.equal((await f({ action: 'motdepasse', actuel: 'faux', motDePasse: 'nouveau-secret' }, a.jeton)).status, 400);
  assert.equal((await f({ action: 'motdepasse', actuel: 'pizza-du-soir', motDePasse: 'nouveau-secret' }, a.jeton)).status, 200);
  assert.equal((await lire(b.jeton)).status, 401, 'autres appareils déconnectés'); assert.equal((await lire(a.jeton)).status, 200);
  await f({ action: 'suppression' }, a.jeton); assert.equal((await lire(a.jeton)).status, 401);
  assert.equal((await f({ action: 'connexion', email: 'min@exemple.fr', motDePasse: 'nouveau-secret' })).status, 400);
});
test('connexion Google : état vérifié, identité contrôlée, compte existant repris sans risque', async () => {
  assert.equal((await fetch(base + '/api/google')).status, 404);
  const cp = require('child_process'), dg = fs.mkdtempSync(path.join(os.tmpdir(), 'resto-g-')); let id = {};
  const g = http.createServer((q, r) => { q.resume(); r.setHeader('Content-Type', 'application/json'); r.end(JSON.stringify({ id_token: 'x.' + Buffer.from(JSON.stringify(id)).toString('base64url') + '.x' })); });
  await new Promise(k => g.listen(0, k));
  const p = cp.spawn(process.execPath, ['-e', "const S=require('./server.js');S.serveur.listen(0,()=>console.log(S.serveur.address().port))"], { cwd: path.join(__dirname, '..'), env: { ...E, DATA_DIR: dg, GOOGLE_CLIENT_ID: 'moi', GOOGLE_CLIENT_SECRET: 's', GOOGLE_TOKEN_URL: 'http://localhost:' + g.address().port } });
  try {
    const b2 = 'http://localhost:' + await new Promise(k => p.stdout.once('data', d => k(String(d).trim())));
    const api = (b, h = {}) => fetch(b2 + '/api/compte', { method: 'POST', headers: { 'Content-Type': 'application/json', ...h }, body: JSON.stringify(b) });
    const pirate = await (await api({ action: 'inscription', email: 'vrai@exemple.fr', motDePasse: 'mot-du-pirate' })).json();
    const tour = async (x, etat) => {
      id = { aud: 'moi', iss: 'https://accounts.google.com', exp: Date.now() / 1000 + 60, sub: '42', email: 'vrai@exemple.fr', email_verified: true, name: 'Vrai', ...x };
      const d = await fetch(b2 + '/api/google', { redirect: 'manual' }), s = new URL(d.headers.get('location')).searchParams.get('state'), ck = d.headers.getSetCookie()[0].split(';')[0];
      return fetch(`${b2}/api/google/retour?code=c&state=${etat || s}`, { redirect: 'manual', headers: { Cookie: ck } });
    };
    for (const [x, e] of [[{ aud: 'autre' }], [{ exp: 1 }], [{ email_verified: false }], [{ iss: 'https://pirate.fr' }], [{}, 'faux-etat']]) assert.equal((await tour(x, e)).headers.get('location'), '/?google=erreur');
    const ok = await tour({}); assert.equal(ok.headers.get('location'), '/?google=1');
    const ck = ok.headers.getSetCookie().find(c => c.startsWith('google_session')).split(';')[0], moi = await (await api({ action: 'google' }, { Cookie: ck })).json();
    assert.equal(moi.email, 'vrai@exemple.fr'); assert.equal(moi.motDePasse, false); assert.equal((await api({ action: 'google' })).status, 401);
    assert.equal((await fetch(b2 + '/api/compte', { headers: { Authorization: 'Bearer ' + pirate.jeton } })).status, 401);
    assert.equal((await api({ action: 'connexion', email: 'vrai@exemple.fr', motDePasse: 'mot-du-pirate' })).status, 400);
  } finally { p.kill(); g.closeAllConnections(); g.close(); fs.rmSync(dg, { recursive: true, force: true }); }
});

test('paiement au comptoir : moyens acceptés, choix enregistré', async () => {
  const garde = S.config.moyens; S.config.moyens = ['cb', 'resto'];
  try {
    const j = await (await post('/api/commandes', cmd({ moyen: 'resto' }))).json(); assert.equal(j.moyen, 'Carte resto');
    for (const moyen of ['especes', 'x', undefined, '__proto__']) assert.equal((await post('/api/commandes', cmd({ moyen }))).status, 400);
  } finally { S.config.moyens = garde; }
  const G = require('../gestion.js'), b = { horaires: Object.fromEntries(['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'].map(d => [d, [['11:00', '23:00']]])), delaiMinutes: 20, fermetures: [] };
  assert.deepEqual(G.reglages({ ...b, moyens: ['resto', 'x', 'cb'] }).moyens, ['cb', 'resto']); assert.throws(() => G.reglages({ ...b, moyens: [] }));
});
test('référencement : pages par plat, plan du site, robots', async () => {
  const lire = async u => { const r = await fetch(base + u); return [r.status, await r.text()]; };
  const P = require('../pages.js'), titres = new Set();
  for (const u of Object.keys(P.PAGES)) {
    const [s, t] = await lire(u); assert.equal(s, 200); assert.doesNotMatch(t, /undefined|NaN|\[object/); assert.match(t, /95100 Argenteuil/);
    assert.ok(t.includes(`rel="canonical" href="`) && t.includes(u + '">')); { const [, m] = JSON.parse(t.match(/ld\+json">(.*?)<\/script>/)[1]), l = m.hasMenuSection.flatMap(x => x.hasMenuItem); assert.ok(l.length && l.every(x => x.name && x.offers.every(o => +o.price > 0))); }
    titres.add(t.match(/<title>(.*?)</)[1]);
  }
  assert.equal(titres.size, Object.keys(P.PAGES).length); assert.match((await lire('/pizzas-argenteuil'))[1], /Margherita/); assert.match((await lire('/tacos-argenteuil'))[1], /Tenders/);
  const plan = (await lire('/sitemap.xml'))[1]; assert.equal(plan.match(/<loc>/g).length, titres.size + 1);
  assert.match((await lire('/robots.txt'))[1], /Sitemap: http/); assert.match((await lire('/'))[1], /href="\/pizzas-argenteuil"/); assert.equal((await lire('/pizzas-paris'))[0], 404);
});

test('heure de retrait : le soir, on peut commander pour le lendemain', () => {
  S.config.horaires = Object.fromEntries(['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'].map(d => [d, [['11:00', '23:00']]]));
  try {
    const c = x => S.creerCommande(cmd(x), { date: '2026-12-31', jour: 4, minutes: 1430 });
    assert.equal(c({ heure: '15:30', jour: '2027-01-01' }).heure, '15:30, le 01/01'); // 23:50, moins de 12 h après l'heure choisie
    assert.throws(() => c({ heure: '15:30', jour: '2026-12-31' }), /au moins/); assert.throws(() => c({ heure: '09:00', jour: '2027-01-01' }), /fermé/);
    for (const jour of ['2027-01-02', '2026-12-30', 'x', {}]) assert.throws(() => c({ heure: '15:30', jour }), /à nouveau/);
  } finally { S.config.horaires = {}; }
});

test('paiement en ligne : e-mail du compte transmis, clé de test cachée une fois ouvert', async () => {
  const k = await (await post('/api/compte', { action: 'inscription', email: 'stripe@exemple.fr', motDePasse: 'tacos-et-frites' })).json();
  await post('/api/commandes', cmd({ paiement: 'ligne', jeton: k.jeton })); assert.equal(recu.get('customer_email'), 'stripe@exemple.fr');
  await post('/api/commandes', cmd({ paiement: 'ligne' })); assert.equal(recu.get('customer_email'), null);
  const carte = async () => /"carte":true/.test(await (await fetch(base + '/mode.js')).text()); assert.equal(await carte(), true);
  try {
    E.MODE_TEST = ''; assert.equal(await carte(), false); assert.equal((await post('/api/commandes', cmd({ paiement: 'ligne' }))).status, 400);
    E.STRIPE_SECRET_KEY = 'sk_live_x'; assert.equal(await carte(), true);
  } finally { E.MODE_TEST = '1'; E.STRIPE_SECRET_KEY = 'sk_test_x'; }
});

test('livraison : cachée par défaut, adresse, minimum, frais, offre pizza et points', async () => {
  const mode = async () => JSON.parse((await (await fetch(base + '/mode.js')).text()).slice('window.SITE='.length).replace(/;$/, ''));
  const adresse = { rue: '3 rue de Paris', cp: '95100', ville: 'Argenteuil', infos: 'Code 12' }, midi = { date: '2026-12-29', jour: 2, minutes: 720 };
  const c = (x, now = midi) => S.creerCommande(cmd({ mode: 'livraison', paiement: 'ligne', adresse, ...x }), now);
  assert.equal((await mode()).livraison, null); assert.throws(() => c({}), /pas disponible/);
  const G = require('../gestion.js'), db = S.db;
  db.livraison = G.livraison({ ...G.LIVRAISON, actif: true });
  try {
    assert.equal((await mode()).livraison.frais, 690);
    const k = c({}); assert.equal(k.total, 2680 + 690); assert.equal(k.frais, 690); assert.deepEqual(k.adresse, adresse);
    assert.throws(() => c({ adresse: { ...adresse, cp: '75001' } }), /seulement/); assert.throws(() => c({ adresse: undefined }), /rue/);
    assert.throws(() => c({ paiement: 'comptoir' }), /en ligne/); assert.throws(() => c({ lignes: [{ ...tacos, qte: 1 }] }), /partir de/);
    assert.throws(() => c({}, { ...midi, minutes: 960 }), /Livraison possible/); assert.throws(() => c({ heure: '12:30', jour: midi.date }), /45 minutes/);
    assert.equal(c({ heure: '19:00', jour: midi.date }, { ...midi, minutes: 960 }).heure, '19:00');
    const p = require('../public/menu.js').categories.find(x => x.id === 'pizzas').articles[0].liste[0], pizzas = [{ id: p.id, format: p.formats.at(-1).id, qte: 4, options: {} }];
    assert.throws(() => c({ lignes: pizzas }), /pizzas sont livrées à partir de 18:00/);
    const soir = { ...midi, minutes: 1080 }; assert.equal(c({ lignes: pizzas, heure: '19:00', jour: midi.date }).heure, '19:00');
    assert.throws(() => c({ lignes: pizzas, heure: '13:30', jour: midi.date }), /18:00/); assert.throws(() => G.livraison({ ...G.LIVRAISON, pizzaDes: 'x' }));
    assert.equal(c({ lignes: pizzas }, soir).remises, undefined); assert.ok(c({ lignes: pizzas, mode: 'emporter' }).remises.length);
    const r = await post('/api/commandes', cmd({ mode: 'livraison', paiement: 'ligne', adresse, heure: undefined })); assert.ok([201, 409].includes(r.status));
    if (r.status === 201) { let s = 0; for (let i = 0; recu.get(`line_items[${i}][quantity]`); i++) s += recu.get(`line_items[${i}][quantity]`) * recu.get(`line_items[${i}][price_data][unit_amount]`); assert.equal(s, 3370); const pub = await (await fetch(base + '/api/commandes/' + (await r.json()).id)).json(); assert.equal(pub.adresse, undefined); }
    E.MODE_TEST = ''; assert.equal((await mode()).livraison, null);
    for (const x of [{ codes: [] }, { codes: ['abc'] }, { frais: -1 }, { creneaux: [['14:00', '11:00']] }, { delai: 1 }]) assert.throws(() => G.livraison({ ...G.LIVRAISON, ...x }));
    const x = { id: 'f', points: 0 }; require('../comptes.js').gagner({ clients: [x], offres: db.offres }, { clientId: 'f', total: 3370, frais: 690 }); assert.equal(x.points, 26);
  } finally { E.MODE_TEST = '1'; db.livraison = G.LIVRAISON; }
});

test('écrans menu : photos, prix, ruptures et offre à jour, publics', async () => {
  const lire = async n => { const r = await fetch(base + '/ecran' + n); assert.equal(r.status, 200); const t = await r.text(); assert.doesNotMatch(t, /undefined|NaN/); assert.match(t, /noindex/); return t; };
  assert.match(await lire(''), /ecran4/); assert.match(await lire(3), /1 achetée/); assert.equal((await fetch(base + '/ecran5')).status, 404);
  const n = t => t.split('data-v=').length - 1;
  for (const k of [1, 2, 4]) { const t = await lire(k); assert.equal(t.split('class="mini"').length, t.split('class="ligne').length); } // une photo par plat
  assert.equal((await lire(1)).split('/ecran/v-').length - 1, 10); assert.equal(n(await lire(1)), 7); assert.equal(n(await lire(2)), 11); assert.equal(n(await lire(4)), 11);
  for (const k of [1, 2, 3, 4]) for (const [, u] of (await lire(k)).matchAll(/src="([^"]+)"/g)) assert.equal((await fetch(base + u)).status, 200, u);
  const M = require('../public/menu.js'); M.appliquer({ prix: {}, rupture: { cheese: true } });
  try { const t = await lire(1); assert.match(t, /Épuisé/); assert.equal(n(t), 6); } finally { M.appliquer({ prix: {}, rupture: {} }); }
});

test('allergènes : rien de supposé, déclaration validée, visible par le client', async () => {
  const M = require('../public/menu.js'), G = require('../gestion.js'), d = S.db.allergenes, l = [{ id: 'reine', options: {} }, { id: 'tacos', options: { sauces: ['Curry'] } }];
  assert.deepEqual(M.allergenes(l, {}), { liste: [], manque: true });
  for (const b of [{ cle: 'x', liste: [] }, { cle: '__proto__', liste: [] }, { cle: 'reine', liste: ['x'] }, { cle: 'reine', liste: ['constructor'] }, { cle: 'reine' }]) assert.throws(() => G.allergenes(M, d, b));
  assert.match(await (await fetch(base + '/allergenes')).text(), /Pas encore indiqué/);
  try {
    G.allergenes(M, d, { cle: 'reine', liste: ['lait', 'gluten'] }); G.allergenes(M, d, { cle: 'tacos', liste: [] });
    assert.deepEqual(M.allergenes(l, d), { liste: ['Gluten', 'Lait'], manque: true });
    G.allergenes(M, d, { cle: 'choix:Curry', liste: ['moutarde'] }); assert.deepEqual(M.allergenes(l, d), { liste: ['Gluten', 'Lait', 'Moutarde'], manque: false });
    assert.match(await (await fetch(base + '/allergenes')).text(), /Reine<\/dt><dd>Gluten, Lait/);
  } finally { for (const k of Object.keys(d)) G.allergenes(M, d, { cle: k, liste: null }); }
  assert.deepEqual(d, {});
});
