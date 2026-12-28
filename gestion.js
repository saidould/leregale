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
  return { total: somme(ok), nb: ok.length, annulees: toutes.length - ok.length, remises: ok.reduce((s, c) => s + (c.remises || []).reduce((t, r) => t + r.montant, 0), 0), enLigne: somme(ok.filter(c => c.paye)), place: ok.filter(c => c.mode === 'place').length, comptoir: ok.filter(c => c.origine === 'comptoir').length, livrees: ok.filter(c => c.mode === 'livraison').length,
    jours: Object.entries(jours).map(([date, x]) => ({ date, ...x })), heures,
    plats: Object.entries(plats).map(([nom, x]) => ({ nom, ...x })).sort((a, b) => b.qte - a.qte || b.total - a.total).slice(0, 10),
    avant: { total: somme(avant), nb: avant.length } };
}

const MOYENS = { cb: 'Carte bleue', resto: 'Carte resto', especes: 'Espèces' }; // réglés au comptoir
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
  const moyens = Object.keys(MOYENS).filter(m => b.moyens?.includes?.(m));
  if (!moyens.length) erreur('Gardez au moins un moyen de paiement au comptoir.');
  return { horaires, moyens, delaiMinutes: b.delaiMinutes, fermetures: [...new Set(b.fermetures)].sort() };
}

// Livraison par un coursier extérieur, payée en ligne.
const LIVRAISON = { actif: false, codes: ['95100'], frais: 690, minimum: 2500, delai: 45, creneaux: [['11:30', '14:00'], ['18:00', '22:30']], pizza: false, pizzaDes: '18:00' };
function livraison(b) {
  const entier = (x, a, z, m) => Number.isInteger(x) && x >= a && x <= z ? x : erreur(m);
  if (!Array.isArray(b.codes) || !b.codes.length || b.codes.length > 20 || !b.codes.every(c => typeof c === 'string' && /^\d{5}$/.test(c))) erreur('Indiquez au moins un code postal à 5 chiffres.');
  if (!Array.isArray(b.creneaux) || !b.creneaux.length || b.creneaux.length > 3 || !b.creneaux.every(x => Array.isArray(x) && x.length === 2 && x.every(h => /^([01]\d|2[0-3]):[0-5]\d$/.test(h)) && x[0] < x[1])) erreur('Horaires de livraison invalides : la fin doit être après le début.');
  if (b.pizzaDes && !/^([01]\d|2[0-3]):[0-5]\d$/.test(b.pizzaDes)) erreur('Heure de livraison des pizzas invalide.');
  return { actif: b.actif === true, codes: [...new Set(b.codes)], frais: entier(b.frais, 0, 3000, 'Les frais doivent être entre 0 et 30 €.'), minimum: entier(b.minimum, 0, 20000, 'Le minimum doit être entre 0 et 200 €.'), delai: entier(b.delai, 15, 180, 'Le temps de livraison doit être entre 15 et 180 minutes.'), creneaux: b.creneaux.map(([a, z]) => [a, z]), pizza: b.pizza === true, pizzaDes: b.pizzaDes || '' };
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

function allergenes(MENU, decl, b) {
  if (!MENU.composants().some(g => g.liste.some(x => x.cle === b.cle))) erreur('Article inconnu.');
  if (b.liste === null) return void delete decl[b.cle];
  if (!Array.isArray(b.liste) || !b.liste.every(k => typeof k === 'string' && Object.hasOwn(MENU.ALLERGENES, k))) erreur('Allergène inconnu.');
  decl[b.cle] = [...new Set(b.liste)];
}

function offres(b) {
  const p = b.pizza || {}, f = b.fidelite || {}, date = d => d === '' || dateValide(d) ? d : erreur('Date invalide.');
  const entier = (x, a, z, m) => Number.isInteger(x) && x >= a && x <= z ? x : erreur(m);
  const pizza = { actif: p.actif === true, du: date(p.du), au: date(p.au) };
  if (pizza.du && pizza.au && pizza.du > pizza.au) erreur('La fin de l’offre est avant le début.');
  return { pizza, fidelite: { actif: f.actif === true, parEuro: entier(f.parEuro, 1, 100, 'Points par euro : entre 1 et 100.'), seuil: entier(f.seuil, 10, 100000, 'Points nécessaires : 10 minimum.'), valeur: entier(f.valeur, 50, 10000, 'Remise : entre 0,50 € et 100 €.') } };
}

/* ---------- Stock ---------- */
const arrondi = x => Math.round(x * 100) / 100;
const MOTIFS = { livraison: 'Livraison', perte: 'Perte ou casse', correction: 'Correction' };
function noter(db, x, delta, motif) {
  if (!delta) return;
  db.mouvements.push({ le: new Date().toISOString(), nom: x.nom, unite: x.unite, delta: arrondi(delta), qte: x.qte, motif });
  if (db.mouvements.length > 3000) db.mouvements.splice(0, db.mouvements.length - 3000);
}
// Retire du stock ce que la commande utilise. Le stock s'arrête à 0 et ne bloque jamais une commande.
function sortirStock(db, c) {
  if (c.sorties) return;
  const besoins = {}; c.sorties = {};
  for (const l of c.lignes) for (const cle of l.cles || []) for (const [id, q] of Object.entries(db.recettes[cle] || {})) besoins[id] = (besoins[id] || 0) + q * l.qte;
  for (const x of db.stock) if (besoins[x.id]) {
    const pris = Math.min(x.qte, arrondi(besoins[x.id])); if (!pris) continue;
    x.qte = arrondi(x.qte - pris); c.sorties[x.id] = pris; noter(db, x, -pris, `Commande n° ${c.numero}`);
  }
}
function rentrerStock(db, c) {
  for (const x of db.stock) if (c.sorties?.[x.id]) { x.qte = arrondi(x.qte + c.sorties[x.id]); noter(db, x, c.sorties[x.id], `Annulation n° ${c.numero}`); }
  delete c.sorties;
}
// Produits et quantités lus sur la carte du restaurant : un point de départ, à corriger par le patron.
const P = 'pièces', T = 'tranches', PO = 'portions', F = 'Fromage', S = 'Steaks 45 g', PM = 'Pains maison', TO = 'Tortillas', FR = 'Frites', O = 'Œufs', D = 'Dinde fumée', E = 'Escalopes de poulet', CB = 'Cordons bleus', G = 'Galettes de pomme de terre', K = 'Viande kebab', CU = 'Chicken curry', TA = 'Chicken tandoori', PP = 'Poulets panés', BU = 'Pains burger', B = 'Steaks 180 g', FI = 'Filets de poisson panés';
const UNITES = { [F]: T, [D]: T, [FR]: PO, [K]: PO, [CU]: PO, [TA]: PO };
function recettesDepart(MENU) {
  const r = {
    'mega/simple': { [B]: 1, [F]: 2 }, 'mega/double': { [B]: 2, [F]: 4 }, 'mega/triple': { [B]: 3, [F]: 6 },
    'cheese/simple': { [S]: 1, [F]: 1 }, 'cheese/double': { [S]: 2, [F]: 2 }, 'cheese/triple': { [S]: 3, [F]: 3 },
    'chicken/simple': { [PP]: 1, [F]: 1 }, 'chicken/double': { [PP]: 2, [F]: 2 }, 'fish/simple': { [FI]: 1, [F]: 1 }, 'fish/double': { [FI]: 2, [F]: 2 },
    'hummer/h1': { [S]: 2, [F]: 2 }, 'hummer/h2': { [S]: 4, [F]: 4 }, 'hummer/h3': { [S]: 6, [F]: 6 }, country: { [S]: 2, [G]: 1, [F]: 2 },
    kebab: { [K]: 1 }, steak: { [S]: 2, [F]: 2 }, escalope: { [E]: 1, [F]: 2 }, 'curry-tandoori/curry': { [CU]: 1, [F]: 2 }, 'curry-tandoori/tandoori': { [TA]: 1, [F]: 2 }, 'curry-tandoori/mixte': { [CU]: 0.5, [TA]: 0.5, [F]: 2 },
    farmer: { [S]: 3, [F]: 3, [G]: 1 }, radical: { [S]: 2, [CB]: 1, [F]: 2 }, 'triple-steak': { [S]: 3, [O]: 1, [D]: 1, [F]: 3 }, 'chicken-boursin': { [TA]: 1, [O]: 1, [F]: 2 }, 'le-must': { [S]: 2, [E]: 1, [F]: 2 }, '4x4': { [S]: 4, [F]: 4 }, 'le-tremblay': { [S]: 3, [O]: 1, [D]: 1, [E]: 1, [F]: 3 },
    tacos: { [TO]: 1 }, nuggets: { Nuggets: 8 }, wings: { Wings: 8 }, 'magnum/classic': { 'Magnum Classic': 1 }, 'magnum/almond': { 'Magnum Almond': 1 }, 'supplements:Œuf': { [O]: 1 },
    'pain:Pain maison': { [PM]: 1 }, 'pain:Tortilla': { [TO]: 1 }, 'painMaison:Avec 1 pain maison': { [PM]: 1 },
    'viandes:Kebab': { [K]: 1 }, 'viandes:Chicken curry': { [CU]: 1 }, 'viandes:Chicken tandoori': { [TA]: 1 }, 'viandes:Cordon bleu': { [CB]: 1 }, 'viandes:Escalope': { [E]: 1 }, 'viandes:Poulet pané': { [PP]: 1 }
  };
  const plus = (cle, nom) => (r[cle] ??= {})[nom] = 1;
  for (const b of MENU.groupes.boisson.choix) plus(`boisson:${b.nom}`, b.nom);
  for (const c of MENU.categories) for (const a of c.articles.flatMap(x => x.liste || [x])) {
    if (c.id === 'burgers') plus(a.id, BU);
    if (c.id === 'desserts' && a.id !== 'magnum') plus(a.id, a.nom);
    if (c.id === 'pizzas') for (const f of a.formats) plus(`${a.id}/${f.id}`, `Pâtes à pizza ${f.nom}`);
    if (a.options.includes('boisson')) plus(a.id, FR);
  }
  const cles = MENU.cles(); for (const k of Object.keys(r)) if (!Object.hasOwn(cles, k)) delete r[k];
  return r;
}
function modifierStock(db, b, MENU, nouvelId) {
  const stock = db.stock;
  const nombre = x => Number.isFinite(x) && x >= 0 && x <= 1e6 ? arrondi(x) : erreur('Quantité invalide.');
  const texte = (x, n) => typeof x === 'string' ? x.replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n) : '';
  const deNom = n => stock.find(x => x.nom.toLowerCase() === n.toLowerCase());
  if (b.type === 'ajout') {
    if (stock.length >= 500) erreur('Stock trop grand.');
    const nom = texte(b.nom, 60); if (!nom) erreur('Indiquez un nom.');
    if (deNom(nom)) erreur('Ce produit est déjà dans le stock.');
    const x = { id: nouvelId(), nom, unite: texte(b.unite, 20) || 'pièces', qte: nombre(b.qte), seuil: nombre(b.seuil) };
    stock.push(x); return noter(db, x, x.qte, 'Stock de départ');
  }
  if (b.type === 'depart') {
    for (const [cle, produits] of Object.entries(recettesDepart(MENU))) {
      if (db.recettes[cle]) continue; // ne touche pas à ce que le patron a déjà réglé
      const x = {};
      for (const [nom, q] of Object.entries(produits)) {
        let s = deNom(nom); if (!s) stock.push(s = { id: nouvelId(), nom, unite: UNITES[nom] || P, qte: 0, seuil: 0 });
        x[s.id] = q;
      }
      db.recettes[cle] = x;
    }
    return;
  }
  const x = stock.find(s => s.id === b.id); if (!x) erreur('Produit introuvable.');
  if (b.type === 'suppression') { stock.splice(stock.indexOf(x), 1); for (const c of Object.values(db.recettes)) delete c[x.id]; return; }
  if (b.type === 'recette') {
    if (typeof b.cle !== 'string' || !Object.hasOwn(MENU.cles(), b.cle)) erreur('Article inconnu.');
    const q = nombre(b.qte), c = db.recettes[b.cle] ??= {};
    if (q) c[x.id] = q; else delete c[x.id];
    return;
  }
  const avant = x.qte;
  if (b.type === 'mouvement') {
    if (!Object.hasOwn(MOTIFS, b.motif) || b.motif === 'correction') erreur('Motif inconnu.');
    const q = nombre(b.qte); if (!q) erreur('Indiquez une quantité.');
    x.qte = nombre(b.motif === 'perte' ? Math.max(0, x.qte - q) : x.qte + q);
  } else if (b.type === 'valeurs') { const q = nombre(b.qte), s = nombre(b.seuil); x.qte = q; x.seuil = s; b.motif = 'correction'; }
  else erreur('Action inconnue.');
  noter(db, x, x.qte - avant, MOTIFS[b.motif]);
}
module.exports = { allergenes, MOYENS, offres, stats, entre, periode, reglages, livraison, LIVRAISON, modifierCarte, modifierStock, sortirStock, rentrerStock, dateParis, plusJours };
