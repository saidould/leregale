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
