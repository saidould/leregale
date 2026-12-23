'use strict';
// Comptes de fidélité : un numéro de téléphone, un code à 4 chiffres et des points.
const crypto = require('crypto');
const refus = m => { throw Object.assign(new Error(m), { gestion: true }); };
const sha = s => crypto.createHash('sha256').update(String(s)).digest('hex');
const tel = t => { const n = String(t ?? '').replace(/[\s.-]/g, '').replace(/^(\+33|0033)/, '0'); return /^0[1-9]\d{8}$/.test(n) ? n : ''; };
const hacher = (code, sel) => crypto.scryptSync(code, sel, 32).toString('hex');
const ESSAIS = 5, BLOCAGE = 36e5, INACTIF = 2 * 365 * 864e5;

const parTel = (db, t) => { const n = tel(t); return n ? db.clients.find(c => c.telephone === n) : undefined; };
const parJeton = (db, j) => { if (typeof j !== 'string' || j.length < 20 || j.length > 100) return undefined; const h = sha(j); return db.clients.find(c => c.jetons.includes(h)); };
const vue = c => ({ nom: c.nom, telephone: c.telephone, points: c.points });
function ouvrir(c) { const j = crypto.randomBytes(24).toString('base64url'); c.jetons = [...c.jetons, sha(j)].slice(-5); c.vu = Date.now(); return { jeton: j, ...vue(c) }; }
function fixerCode(c, code) { c.sel = crypto.randomBytes(16).toString('hex'); c.hash = hacher(code, c.sel); c.echecs = 0; c.bloque = 0; }

function inscrire(db, b) {
  const telephone = tel(b.telephone), nom = typeof b.nom === 'string' ? b.nom.replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 60) : '';
  if (nom.length < 2) refus('Indiquez votre nom.');
  if (!telephone) refus('Indiquez un numéro de téléphone français valide.');
  if (!/^\d{4}$/.test(b.code)) refus('Choisissez un code à 4 chiffres.');
  if (/^(\d)\1{3}$/.test(b.code) || ['1234', '4321', telephone.slice(-4)].includes(b.code)) refus('Ce code est trop facile à deviner. Choisissez-en un autre.');
  if (parTel(db, telephone)) refus('Ce numéro a déjà un compte. Connectez-vous, ou demandez un nouveau code au restaurant.');
  const c = { id: crypto.randomUUID(), nom, telephone, points: 0, cree: Date.now(), jetons: [] };
  fixerCode(c, b.code); db.clients.push(c); return ouvrir(c);
}
function connecter(db, b, now = Date.now()) {
  const c = parTel(db, b.telephone);
  if (c?.bloque > now) refus('Trop d’essais. Réessayez dans une heure ou demandez un nouveau code au restaurant.');
  const code = /^\d{4}$/.test(b.code) ? b.code : '';
  const h = hacher(code, c?.sel || 'x');
  if (!c || !code || !crypto.timingSafeEqual(Buffer.from(h), Buffer.from(c.hash))) {
    if (c && ++c.echecs >= ESSAIS) { c.bloque = now + BLOCAGE; c.echecs = 0; }
    refus('Numéro ou code incorrect.');
  }
  c.echecs = 0; return ouvrir(c);
}
function nouveauCode(c) { let code; do code = String(crypto.randomInt(10000)).padStart(4, '0'); while (/^(\d)\1{3}$/.test(code) || code === '1234'); fixerCode(c, code); c.jetons = []; return code; }

/* ---------- Points d'une commande ---------- */
const client = (db, c) => db.clients.find(x => x.id === c.clientId);
// Points gagnés quand la commande est remise au client, sur le montant après remises.
function gagner(db, c) {
  const x = client(db, c); if (!x || c.pointsGagnes || !db.offres.fidelite.actif) return;
  c.pointsGagnes = Math.floor(c.total / 100) * db.offres.fidelite.parEuro; x.points += c.pointsGagnes; x.vu = Date.now();
}
function reprendre(db, c) { const x = client(db, c); if (x && c.pointsGagnes) x.points = Math.max(0, x.points - c.pointsGagnes); delete c.pointsGagnes; }
// Commande annulée ou jamais payée : les points utilisés reviennent sur le compte.
function rendre(db, c) { const x = client(db, c); if (x && c.pointsUtilises) x.points += c.pointsUtilises; c.pointsUtilises = 0; }
function nettoyer(db, now = Date.now()) { const n = db.clients.length; db.clients = db.clients.filter(c => (c.vu || c.cree) > now - INACTIF); return n !== db.clients.length; }

module.exports = { tel, parTel, parJeton, vue, inscrire, connecter, nouveauCode, gagner, reprendre, rendre, nettoyer };
