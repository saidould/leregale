'use strict';
// Calculs et contrôles de l'écran de gestion (sans accès au disque ni au réseau).
const jourFmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' });
const heureFmt = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Paris', hour: '2-digit', hourCycle: 'h23' });
const dateParis = d => jourFmt.format(new Date(d));
const plusJours = (date, n) => new Date(Date.parse(date + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const dateValide = d => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && !isNaN(Date.parse(d + 'T12:00:00Z')) && plusJours(d, 0) === d;
const JOURS = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'];
const erreur = m => { throw Object.assign(new Error(m), { gestion: true }); };

function periode(du, au) {
  if (!dateValide(du) || !dateValide(au) || du > au) erreur('Période invalide.');
  const n = Math.round((Date.parse(au) - Date.parse(du)) / 864e5) + 1;
  if (n > 366) erreur('Choisissez une période d’un an maximum.');
  return n;
}
const moment = c => c.payeeLe || c.creee;
const entre = (l, du, au) => l.filter(c => { if (!c.numero) return false; const d = dateParis(moment(c)); return d >= du && d <= au; });

// Les commandes annulées et les paiements non confirmés ne comptent pas dans les ventes.
function stats(commandes, du, au) {
  const n = periode(du, au), toutes = entre(commandes, du, au), ok = toutes.filter(c => c.statut !== 'annulee');
  const somme = l => l.reduce((s, c) => s + c.total, 0);
  const jours = {}; for (let i = 0; i < n; i++) jours[plusJours(du, i)] = { total: 0, nb: 0 };
  const heures = Array.from({ length: 24 }, () => 0), plats = {};
  for (const c of ok) {
    const j = jours[dateParis(moment(c))]; j.total += c.total; j.nb++;
    heures[+heureFmt.format(new Date(moment(c)))]++;
    for (const l of c.lignes) { const p = plats[l.nom] ??= { qte: 0, total: 0 }; p.qte += l.qte; p.total += l.total; }
  }
  const avant = entre(commandes, plusJours(du, -n), plusJours(du, -1)).filter(c => c.statut !== 'annulee');
  return { total: somme(ok), nb: ok.length, annulees: toutes.length - ok.length, enLigne: somme(ok.filter(c => c.paye)), place: ok.filter(c => c.mode === 'place').length,
    jours: Object.entries(jours).map(([date, x]) => ({ date, ...x })), heures,
    plats: Object.entries(plats).map(([nom, x]) => ({ nom, ...x })).sort((a, b) => b.qte - a.qte || b.total - a.total).slice(0, 10),
    avant: { total: somme(avant), nb: avant.length } };
}

function reglages(b) {
  const horaires = {};
  for (const j of JOURS) {
    const p = b.horaires?.[j];
    if (!Array.isArray(p) || p.length > 3) erreur(`Horaires du ${j} invalides.`);
    horaires[j] = p.map(x => {
      if (!Array.isArray(x) || x.length !== 2 || !x.every(h => /^([01]\d|2[0-3]):[0-5]\d$/.test(h)) || x[0] === x[1]) erreur(`Horaires du ${j} invalides.`);
      return [x[0], x[1]];
    });
  }
  if (!Object.values(horaires).some(p => p.length)) erreur('Gardez au moins un jour d’ouverture. Pour tout arrêter, fermez les commandes en ligne.');
  if (!Number.isInteger(b.delaiMinutes) || b.delaiMinutes < 5 || b.delaiMinutes > 180) erreur('Le délai doit être entre 5 et 180 minutes.');
  if (!Array.isArray(b.fermetures) || b.fermetures.length > 100 || !b.fermetures.every(dateValide)) erreur('Date de fermeture invalide.');
  return { horaires, delaiMinutes: b.delaiMinutes, fermetures: [...new Set(b.fermetures)].sort() };
}

function modifierCarte(MENU, modifs, b) {
  const cles = MENU.cles();
  if (typeof b.cle !== 'string' || !Object.hasOwn(cles, b.cle)) erreur('Article inconnu.');
  if ('rupture' in b) {
    if (cles[b.cle] === 'format') erreur('Article inconnu.');
    if (b.rupture === true) modifs.rupture[b.cle] = true; else delete modifs.rupture[b.cle];
  } else {
    if (cles[b.cle] === 'article') erreur('Article inconnu.');
    if (b.prix === null) delete modifs.prix[b.cle];
    else if (Number.isInteger(b.prix) && b.prix >= (cles[b.cle] === 'format' ? 1 : 0) && b.prix <= 20000) modifs.prix[b.cle] = b.prix;
    else erreur('Prix invalide.');
  }
}

function modifierStock(stock, b, id) {
  const nombre = (x, min) => Number.isFinite(x) && x >= min && x <= 1e6 ? Math.round(x * 100) / 100 : erreur('Quantité invalide.');
  const texte = (x, n) => typeof x === 'string' ? x.replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n) : '';
  if (b.type === 'ajout') {
    if (stock.length >= 500) erreur('Stock trop grand.');
    const nom = texte(b.nom, 60); if (!nom) erreur('Indiquez un nom.');
    if (stock.some(x => x.nom.toLowerCase() === nom.toLowerCase())) erreur('Ce produit est déjà dans le stock.');
    return void stock.push({ id, nom, unite: texte(b.unite, 20) || 'unités', qte: nombre(b.qte, 0), seuil: nombre(b.seuil, 0) });
  }
  const i = stock.findIndex(x => x.id === b.id); if (i < 0) erreur('Produit introuvable.');
  if (b.type === 'suppression') return void stock.splice(i, 1);
  if (b.type === 'mouvement') { if (!Number.isFinite(b.delta)) erreur('Quantité invalide.'); return void (stock[i].qte = nombre(Math.max(0, stock[i].qte + b.delta), 0)); }
  if (b.type === 'valeurs') { const q = nombre(b.qte, 0), s = nombre(b.seuil, 0); stock[i].qte = q; stock[i].seuil = s; return; }
  erreur('Action inconnue.');
}
module.exports = { stats, entre, periode, reglages, modifierCarte, modifierStock, dateParis, plusJours };
