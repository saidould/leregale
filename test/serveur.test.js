'use strict';
const { test, before, after } = require('node:test'), assert = require('node:assert/strict');
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path'), crypto = require('crypto');
const E = process.env, dir = fs.mkdtempSync(path.join(os.tmpdir(), 'resto-'));
let base, faux, S, session = { payment_status: 'unpaid' }, recu;
before(async () => {
  faux = http.createServer((q, r) => { let b = ''; q.on('data', d => b += d); q.on('end', () => { if (q.method === 'POST') recu = new URLSearchParams(b); r.setHeader('Content-Type', 'application/json'); r.end(JSON.stringify(q.method === 'POST' ? { id: 'cs_1', url: 'https://checkout.stripe.com/x' } : session)); }); });
  await new Promise(k => faux.listen(0, k));
  Object.assign(E, { DATA_DIR: dir, STRIPE_API_URL: 'http://localhost:' + faux.address().port, STRIPE_SECRET_KEY: 'sk_test_x', STRIPE_WEBHOOK_SECRET: 'whsec_x', ADMIN_PASSWORD: 'motdepasse-test', TRUST_PROXY: '1' });
  S = require('../server.js'); S.config.horaires = {}; /* tests valables à toute heure */ await new Promise(k => S.serveur.listen(0, k)); base = 'http://localhost:' + S.serveur.address().port;
});
after(() => { S.serveur.closeAllConnections(); S.serveur.close(); faux.closeAllConnections(); faux.close(); fs.rmSync(dir, { recursive: true }); });
let ip = 0;
const post = (u, b, h = {}) => fetch(base + u, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '10.0.0.' + ++ip, ...h }, body: JSON.stringify(b) });
const tacos = { id: 'tacos', format: 'double', qte: 2, options: { viandes: ['Kebab', 'Tenders'], supplements: ['Lardon', 'Œuf'], boisson: ['Coca-Cola'] } };
const cmd = x => ({ nom: 'Test', telephone: '06 12 34 56 78', mode: 'emporter', paiement: 'comptoir', lignes: [tacos], ...x });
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
  assert.equal(j.paiement, 'https://checkout.stripe.com/x'); assert.equal(recu.get('line_items[0][price_data][unit_amount]'), '1340');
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
  assert.doesNotMatch(await lire('/'), /noindex/);
  E.MODE_TEST = '1';
  try { assert.match(await lire('/'), /noindex/); assert.match(await lire('/mode.js'), /"test":true/); } finally { delete E.MODE_TEST; }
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
  assert.equal((await agir({ action: 'reglages', horaires, delaiMinutes: 30, fermetures: ['2026-02-31'] })).status, 400);
  assert.equal((await agir({ action: 'reglages', horaires, delaiMinutes: 30, fermetures: ['2027-05-01'] })).status, 200);
  const a = (date, jour) => S.creerCommande(cmd(), { date, jour, minutes: 720 });
  try { assert.throws(() => a('2027-05-01', 6), /exceptionnellement/); assert.equal(a('2027-05-02', 0).statut, 'nouvelle'); assert.match(await (await fetch(base + '/mode.js')).text(), /"delaiMinutes":30/); }
  finally { S.config.horaires = {}; S.config.fermetures = []; }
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
  const t = (l, o = { pizza: true }) => MENU.totaux(l.map(MENU.calculer), o).total;
  assert.equal(t([pz('reine', 'senior')]), 1000); assert.equal(t([pz('reine', 'senior', 2)]), 1000);
  assert.equal(t([pz('reine', 'senior'), pz('saumon', 'mega')]), 1600); assert.equal(t([pz('reine', 'senior', 3)]), 2000);
  assert.equal(t([pz('reine', 'senior', 2), pz('saumon', 'mega')]), 2600); assert.equal(t([pz('reine', 'senior', 2)], {}), 2000);
  const j = await (await post('/api/commandes', cmd({ lignes: [pz('reine', 'senior', 2)] }))).json(); assert.equal(j.total, 1000);
  await post('/api/commandes', cmd({ paiement: 'ligne', lignes: [pz('reine', 'senior', 2)] }));
  assert.equal(recu.get('line_items[0][price_data][unit_amount]'), '1000'); assert.equal(recu.get('line_items[1][quantity]'), null);
  const of = (await lireG('/api/gestion/offres')).offres;
  await agir({ action: 'offres', ...of, pizza: { actif: true, du: '2020-01-01', au: '2020-01-02' } });
  assert.equal((await (await post('/api/commandes', cmd({ lignes: [pz('reine', 'senior', 2)] }))).json()).total, 2000);
  assert.equal((await agir({ action: 'offres', ...of, fidelite: { ...of.fidelite, seuil: 0 } })).status, 400);
  await agir({ action: 'offres', ...of });
});
test('fidélité : compte, points gagnés à la remise, utilisés, puis rendus', async () => {
  const f = (b, j) => post('/api/fidelite', b, j ? { Authorization: 'Bearer ' + j } : {}), solde = async j => (await (await fetch(base + '/api/fidelite', { headers: { Authorization: 'Bearer ' + j } })).json()).points;
  const moi = { action: 'inscription', nom: 'Sam', telephone: '06 11 22 33 44', code: '7391' };
  for (const x of [{ code: '1234' }, { code: '3344' }, { code: 7391.5 }, { telephone: '12' }, { nom: '' }]) assert.equal((await f({ ...moi, ...x })).status, 400);
  const { jeton } = await (await f(moi)).json(); assert.equal((await f(moi)).status, 400); assert.equal((await fetch(base + '/api/fidelite')).status, 401);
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
  const { code } = await (await agir({ action: 'client', type: 'code', id })).json();
  assert.equal(await solde(jeton), undefined); assert.equal((await f({ ...moi, action: 'connexion' })).status, 400);
  assert.equal((await f({ ...moi, action: 'connexion', code })).status, 200);
  for (let i = 0; i < 5; i++) await f({ ...moi, action: 'connexion', code: '0000' });
  assert.match((await (await f({ ...moi, action: 'connexion', code })).json()).erreur, /Trop d’essais/);
  assert.equal((await fetch(base + '/api/gestion/offres')).status, 401);
  assert.doesNotMatch(JSON.stringify(await lireG('/api/gestion/offres')), /hash|jetons|"sel"/);
});
