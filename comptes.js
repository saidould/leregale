'use strict';
// Comptes clients (facultatifs) : e-mail et mot de passe, ou Google. Nom, téléphone et adresse facultatifs.
const crypto = require('crypto');
const refus = m => { throw Object.assign(new Error(m), { gestion: true }); };
const sha = s => crypto.createHash('sha256').update(String(s)).digest('hex');
const tel = t => { const n = String(t ?? '').replace(/[\s.-]/g, '').replace(/^(\+33|0033)/, '0'); return /^0[1-9]\d{8}$/.test(n) ? n : ''; };
const mail = m => { const e = typeof m === 'string' ? m.trim().toLowerCase() : ''; return e.length <= 150 && /^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"'.]{2,}$/.test(e) ? e : ''; };
const texte = (x, n) => typeof x === 'string' ? x.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, n) : '';
const hacher = (mdp, sel) => crypto.scryptSync(mdp.normalize('NFKC'), sel, 32).toString('hex');
const ESSAIS = 10, BLOCAGE = 9e5, INACTIF = 2 * 365 * 864e5;
const COURANTS = ['password', 'motdepasse', '12345678', '123456789', '1234567890', 'azertyuiop', 'qwertyuiop', 'azerty123', 'password1', 'leregale'];

const parTel = (db, t) => { const n = tel(t); return n ? db.clients.find(c => c.telephone === n) : undefined; };
const parMail = (db, m) => { const e = mail(m); return e ? db.clients.find(c => c.email === e) : undefined; };
const parJeton = (db, j) => { if (typeof j !== 'string' || j.length < 20 || j.length > 100) return undefined; const h = sha(j); return db.clients.find(c => c.jetons.includes(h)); };
const vue = c => ({ email: c.email, nom: c.nom, telephone: c.telephone, adresse: c.adresse || '', points: c.points, motDePasse: !!c.hash, google: !!c.google });
function ouvrir(c) { const j = crypto.randomBytes(24).toString('base64url'); c.jetons = [...c.jetons, sha(j)].slice(-5); c.vu = Date.now(); return { jeton: j, ...vue(c) }; }
function verifier(mdp, ...interdits) {
  if (typeof mdp !== 'string' || mdp.length < 8 || mdp.length > 200) refus('Choisissez un mot de passe de 8 caractères minimum.');
  if (COURANTS.includes(mdp.toLowerCase()) || /^(.)\1+$/.test(mdp) || interdits.includes(mdp.toLowerCase())) refus('Ce mot de passe est trop facile à deviner. Choisissez-en un autre.');
  return mdp;
}
function fixer(c, mdp) { c.sel = crypto.randomBytes(16).toString('hex'); c.hash = hacher(mdp, c.sel); c.echecs = 0; c.bloque = 0; }
const bon = (c, mdp) => { const h = hacher(typeof mdp === 'string' ? mdp.slice(0, 200) : '', c?.sel || 'x'); return !!c?.hash && crypto.timingSafeEqual(Buffer.from(h), Buffer.from(c.hash)); };
function profil(db, c, b) {
  const t = tel(b.telephone); if (texte(b.telephone, 30) && !t) refus('Ce numéro de téléphone n’est pas valide. Corrigez-le ou laissez la case vide.');
  const autre = parTel(db, t); if (autre && autre !== c) refus('Ce numéro est déjà utilisé par un autre compte.');
  c.nom = texte(b.nom, 60); c.telephone = t; c.adresse = texte(b.adresse, 200);
}
const creer = email => ({ id: crypto.randomUUID(), email, nom: '', telephone: '', adresse: '', points: 0, cree: Date.now(), jetons: [], echecs: 0, bloque: 0 });

function inscrire(db, b) {
  const email = mail(b.email); if (!email) refus('Indiquez une adresse e-mail valide.');
  const mdp = verifier(b.motDePasse, email, email.split('@')[0]);
  if (parMail(db, email)) refus('Cette adresse a déjà un compte. Connectez-vous.');
  const c = creer(email); profil(db, c, b); fixer(c, mdp); db.clients.push(c); return ouvrir(c);
}
function connecter(db, b, now = Date.now()) {
  const c = parMail(db, b.email);
  if (c?.bloque > now) refus('Trop d’essais. Réessayez dans 15 minutes.');
  if (!bon(c, b.motDePasse)) {
    if (c && ++c.echecs >= ESSAIS) { c.bloque = now + BLOCAGE; c.echecs = 0; }
    refus('E-mail ou mot de passe incorrect.');
  }
  c.echecs = 0; return ouvrir(c);
}
function changer(c, b, jeton) {
  if (c.hash && !bon(c, b.actuel)) refus('Le mot de passe actuel est incorrect.');
  fixer(c, verifier(b.motDePasse, c.email)); c.jetons = [sha(jeton)]; // déconnecte les autres appareils
}
const deconnecter = (c, jeton) => { c.jetons = c.jetons.filter(h => h !== sha(jeton)); };
// Google a vérifié l'adresse. Si un compte à mot de passe existe déjà, il a pu être créé par quelqu'un d'autre : son mot de passe et ses sessions sont annulés.
function google(db, g) {
  const email = mail(g.email); if (!g.sub || !email || g.email_verified !== true) refus('Compte Google non vérifié.');
  let c = db.clients.find(x => x.google === g.sub);
  if (!c) {
    c = parMail(db, email);
    if (c?.google) refus('Cette adresse est liée à un autre compte Google.');
    if (c) { delete c.hash; delete c.sel; c.jetons = []; c.bloque = 0; } else { c = creer(email); c.nom = texte(g.name, 60); db.clients.push(c); }
    c.google = String(g.sub);
  }
  return ouvrir(c).jeton;
}
function provisoire(c) { const m = crypto.randomBytes(8).toString('hex').match(/.{4}/g).join('-'); fixer(c, m); c.jetons = []; return m; }

/* ---------- Points d'une commande ---------- */
const client = (db, c) => db.clients.find(x => x.id === c.clientId);
// Points gagnés quand la commande est remise au client, sur le montant après remises.
function gagner(db, c) {
  const x = client(db, c); if (!x || c.pointsGagnes || !db.offres.fidelite.actif) return;
  c.pointsGagnes = Math.floor((c.total - (c.frais || 0)) / 100) * db.offres.fidelite.parEuro; x.points += c.pointsGagnes; x.vu = Date.now();
}
function reprendre(db, c) { const x = client(db, c); if (x && c.pointsGagnes) x.points = Math.max(0, x.points - c.pointsGagnes); delete c.pointsGagnes; }
// Commande annulée ou jamais payée : les points utilisés reviennent sur le compte.
function rendre(db, c) { const x = client(db, c); if (x && c.pointsUtilises) x.points += c.pointsUtilises; c.pointsUtilises = 0; }
function nettoyer(db, now = Date.now()) { const n = db.clients.length; db.clients = db.clients.filter(c => (c.vu || c.cree) > now - INACTIF); return n !== db.clients.length; }

module.exports = { tel, parTel, parJeton, vue, profil, inscrire, connecter, changer, deconnecter, google, provisoire, gagner, reprendre, rendre, nettoyer };
