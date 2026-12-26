{
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[m]);
  const euro = c => (c / 100).toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' });
  const SITE = window.SITE || { nom: 'LE REGALE', horaires: {}, mentions: {}, ouvert: false };
  const lire = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
  const ecrire = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };

  MENU.appliquer(SITE.modifs);

  /* ---------- Panier (les lignes devenues invalides sont retirées) ---------- */
  let panier = lire('panier', []);
  panier = Array.isArray(panier) ? panier.filter(l => { try { MENU.calculer(l); return true; } catch { return false; } }) : [];
  const OFFRES = SITE.offres || {}, FID = OFFRES.fidelite;
  let jeton = SITE.demo ? null : lire('jeton', null), compte = null;
  const L = SITE.livraison, livre = () => !!L && $('m-livraison').checked;
  const calcul = () => MENU.totaux(panier.map(MENU.calculer), { ...OFFRES, ...(livre() && { pizza: OFFRES.pizza && L.pizza, frais: L.frais }), points: FID && compte && $('utiliser').checked ? compte.points : 0 });
  const total = () => calcul().total;
  const nombre = () => panier.reduce((s, l) => s + l.qte, 0);

  const large = matchMedia('(min-width:1100px)');

  /* ---------- Carte ---------- */
  const min = a => Math.min(...a.formats.map(f => f.prix));
  const ou = l => l.length > 1 ? l.slice(0, -1).join(', ') + ' ou ' + l.at(-1) : l[0];
  const fiche = a => { const n = a.formats.length, une = n === 1, varie = a.formats.some(f => f.prix !== a.formats[0].prix); return `<article id="${a.id === 'tacos' ? 'tacos-menu' : a.id}" class="${a.epuise ? 'epuise' : ''}">
    <img src="img/${a.img}.webp" alt="${esc(a.nom)}" width="960" height="720" loading="lazy">
    <div><h3>${esc(a.nom)}</h3><p>${esc(une ? a.formats[0].desc : ou(a.formats.map(f => f.nom)))}</p>
    <div class="prix"><b>${varie ? '<small>dès</small> ' : ''}${euro(min(a))}</b>${a.epuise ? '<span class="fin">Épuisé</span>' : `<button type="button" class="btn jaune" data-id="${a.id}" data-format="${a.formats[0].id}" aria-label="${a.options.length || !une ? 'Choisir' : 'Ajouter'} ${esc(a.nom)}">${a.options.length || !une ? 'Choisir' : 'Ajouter'}</button>`}</div></div></article>`; };
  const pizza = photo => a => `<div class="pizza ${a.epuise ? 'epuise' : ''}" id="plat-${a.id}"><img src="img/${photo}.webp" alt="" width="260" height="260" loading="lazy"><h4>${esc(a.nom)}</h4><p>${esc(a.formats[0].desc)}</p><div>${a.epuise ? '<span class="fin">Épuisé</span>' : a.formats.map(f =>
    `<button type="button" data-id="${a.id}" data-format="${f.id}" aria-label="Ajouter ${esc(a.nom)} ${f.nom}, ${euro(f.prix)}">${f.nom} <b>${euro(f.prix)}</b></button>`).join('')}</div></div>`;
  const toutes = MENU.categories.find(c => c.id === 'pizzas').articles.flatMap(g => g.liste);
  const prixPizzas = toutes[0].formats.map((f, i) => { const p = toutes.map(a => a.formats[i].prix), m = Math.min(...p); return `${f.nom} ${p.some(x => x !== m) ? 'dès ' : ''}${euro(m)}`; }).join(', ');
  document.querySelector('.p-tacos em').textContent = `1, 2 ou 3 viandes, dès ${euro(min(MENU.articles.tacos))}`;
  document.querySelector('.p-pizzas em').textContent = prixPizzas;
  document.querySelector('.p-assiette em').textContent = `Frites et boisson, ${euro(min(MENU.articles.assiette))}`;
  $('carte').innerHTML = MENU.categories.map(c => `<section class="rayon" id="${c.id}">
    ${c.id === 'pizzas' ? `<div class="banniere"><div><h2>${esc(c.nom)}</h2><p>${prixPizzas}</p></div><img src="img/hero-pizza1.webp" alt="" loading="lazy"></div>` : `<h2>${esc(c.nom)}</h2>${c.note ? `<p class="note">${esc(c.note)}</p>` : ''}`}
    ${c.articles[0].liste ? c.articles.map(g => `<div class="groupe"><h3>${esc(g.titre)}</h3><div class="pizzas">${g.liste.map(pizza(g.photo)).join('')}</div></div>`).join('') + '<p class="petit">Photos d’illustration : la garniture change selon la pizza.</p>'
      : `<div class="grille">${c.articles.map(fiche).join('')}</div>`}</section>`).join('');
  const plats = c => c.articles.flatMap(a => a.liste || [a]);
  /* ---------- Recherche (sans accents ni majuscules) ---------- */
  const simple = s => s.toLowerCase().replace(/œ/g, 'oe').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const index = MENU.categories.flatMap(c => plats(c).map(a => ({
    el: c.id === 'pizzas' ? $('plat-' + a.id) : $(a.id === 'tacos' ? 'tacos-menu' : a.id),
    mots: simple([c.nom, a.nom, ...a.formats.flatMap(f => [f.nom, f.desc]), ...a.options.filter(g => !['boisson', 'sauces', 'supplements'].includes(g)).flatMap(g => MENU.groupes[g].choix.map(x => x.nom))].join(' '))
  })));
  $('recherche').addEventListener('input', e => {
    const q = simple(e.target.value).split(/\s+/).filter(Boolean);
    let n = 0; index.forEach(x => { const ok = q.every(m => x.mots.includes(m)); x.el.hidden = !ok; n += ok; });
    document.querySelectorAll('.groupe,#carte>section').forEach(s => s.hidden = !s.querySelector('article:not([hidden]),.pizza:not([hidden])'));
    $('nav').hidden = q.length > 0; $('rien').hidden = n > 0;
  });

  const MINI = { burgers: 'country', sandwichs: 'tremblay', tacos: 'tacos', pizzas: 'pizza', assiettes: 'salade', desserts: 'magnum' };
  $('nav').innerHTML = MENU.categories.map(c => `<a href="#${c.id}"><img src="img/mini-${MINI[c.id]}.webp" alt="">${esc(c.court || c.nom)}</a>`).join('');
  const vue = new IntersectionObserver(es => es.forEach(e => {
    if (!e.isIntersecting) return;
    for (const a of $('nav').children) {
      const ici = a.hash === '#' + e.target.id; a.classList.toggle('ici', ici);
      if (ici) $('nav').scrollTo({ left: a.offsetLeft - 40 });
    }
  }), { rootMargin: '-30% 0px -65% 0px' });
  document.querySelectorAll('.rayon').forEach(s => vue.observe(s));

  $('carte').addEventListener('click', e => {
    const b = e.target.closest('button[data-id]'); if (!b) return;
    const a = MENU.articles[b.dataset.id];
    if (a.options.length || (a.formats.length > 1 && !b.closest('.pizza'))) return ouvrirProduit(a, b.dataset.format);
    ajouter({ id: a.id, format: b.dataset.format, qte: 1, options: {} });
    if (b.closest('.pizza') && calcul().pizzaSeule) return ouvrirDeuxieme();
    if (!large.matches) ouvrirPanier();
  });

  /* ---------- Offre : choix de la 2e pizza ---------- */
  let versPanier = false;
  function ouvrirDeuxieme(depuisPanier) {
    versPanier = !!depuisPanier || !large.matches;
    const p = toutes.flatMap(a => a.formats.map(f => f.prix)), egal = p.every(x => x === p[0]);
    $('d-texte').textContent = egal ? 'Elle est offerte. Vous pouvez reprendre la même ou en choisir une autre.' : 'La moins chère des deux est offerte. Vous pouvez reprendre la même ou en choisir une autre.';
    $('d-liste').innerHTML = MENU.categories.find(c => c.id === 'pizzas').articles.map(g => `<h3>${esc(g.titre)}</h3><div>${g.liste.filter(a => !a.epuise).flatMap(a => a.formats.map(f =>
      `<button type="button" data-id="${a.id}" data-format="${f.id}"><img src="img/${g.photo}.webp" alt="" width="260" height="260"><span><b>${esc(a.nom)}${a.formats.length > 1 ? ' ' + esc(f.nom) : ''}</b><small>${esc(a.formats[0].desc)}</small></span><i>${egal ? 'Offerte' : euro(f.prix)}</i></button>`)).join('')}</div>`).join('');
    $('panier').close(); $('deuxieme').showModal(); $('deuxieme').scrollTop = 0;
  }
  $('d-liste').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    ajouter({ id: b.dataset.id, format: b.dataset.format, qte: 1, options: {} }); $('deuxieme').close();
  });
  $('deuxieme').addEventListener('close', () => { if (versPanier) ouvrirPanier(); });

  /* ---------- Images des choix : photos, et dessins pour les sauces et boissons ---------- */
  const PHOTOS = { 'Pain maison': 'maison', 'Avec 1 pain maison': 'maison', Tortilla: 'tortilla', 'Chicken curry': 'curry', Chicken: 'curry', Nuggets: 'nuggets', 'Chicken tandoori': 'tandoori', 'Chicken mixte': 'mixte', Kebab: 'kebab', 'Steak haché': 'steak', Steak: 'steak', Merguez: 'merguez', 'Cordon bleu': 'cordon', Tenders: 'tenders', 'Poulet pané': 'pane', Escalope: 'escalope', Mozzarella: 'mozzarella', Champignon: 'champignon', 'Chèvre': 'chevre', Boursin: 'boursin', Raclette: 'raclette', Reblochon: 'reblochon', 'Œuf': 'oeuf', Lardon: 'lardon', Chorizo: 'chorizo', 'Jambon de dinde': 'jambon', '3 fromages': 'raclette', Thon: 'thon' };
  // Couleur de la sauce, puis couleur des herbes ou épices s'il y en a.
  const SAUCES = { Biggy: ['#eda57c', '#b5532f'], 'Cheesy Easy': ['#f9b52b'], Blanche: ['#faf6ea', '#5f8f3e'], 'Samouraï': ['#ee7a3b', '#b8321a'], Curry: ['#e3ad1e', '#a87408'], Marocaine: ['#cf5a2c', '#7d2a12'], Andalouse: ['#ec9360', '#c0392b'], 'Algérienne': ['#dd8f3a', '#8f4a16'], Mayonnaise: ['#fbeeb4'], 'Chili Thaï': ['#dd3a20', '#ffd27a'], Ketchup: ['#c3161c'], Fish: ['#f6f3df', '#7c9a3a'], Barbecue: ['#5b2416'], Moutarde: ['#d9a514'], Poivre: ['#cbb08a', '#3a2c20'] };
  const BOISSONS = { 'Coca-Cola': '#d3121d', 'Coca-Cola Zéro': '#1b1b1b', Orangina: '#f6921e', 'Ice Tea': '#e2b33c', Eau: '' };
  const sauce = ([c, e]) => `<svg viewBox="0 0 80 56" aria-hidden="true"><path d="M10 20 17 48q1 5 7 5h32q6 0 7-5l7-28z" fill="#e9e4da"/><path d="M10 20 17 48q1 5 7 5h6L22 20z" fill="#fff" opacity=".7"/><ellipse cx="40" cy="20" rx="32" ry="13" fill="#cfc8ba"/><ellipse cx="40" cy="20" rx="28.5" ry="10.5" fill="${c}"/><path d="M20 19q9-8 20-4t19 0q-6 9-18 6t-21-2z" fill="#fff" opacity=".28"/>${e ? [[24, 22], [31, 16], [38, 25], [46, 18], [54, 23], [59, 18], [43, 13]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1.7" fill="${e}"/>`).join('') : ''}</svg>`;
  const boisson = c => c ? `<svg viewBox="0 0 80 56" aria-hidden="true"><path d="M27 7h26l3 5v33l-4 7H28l-4-7V12z" fill="${c}"/><path d="M28 12h5v36h-3l-2-4z" fill="#fff" opacity=".4"/><path d="M27 7h26l3 5H24zM24 46h32l-4 6H28z" fill="#c9ccd0"/></svg>`
    : '<svg viewBox="0 0 80 56" aria-hidden="true"><path d="M36 7h8v6q7 4 7 11v25q0 4-4 4H33q-4 0-4-4V24q0-7 7-11z" fill="#bfe3f5"/><path d="M29 28h22v12H29z" fill="#2f86c5"/><path d="M35 3h10v6H35z" fill="#2f86c5"/><path d="M32 20h3v30h-3z" fill="#fff" opacity=".7"/></svg>';
  const image = (g, nom) => { const o = (x, k) => Object.hasOwn(x, k);
    if (g === 'sauces') return o(SAUCES, nom) ? sauce(SAUCES[nom]) : '';
    if (g === 'boisson') return o(BOISSONS, nom) ? boisson(BOISSONS[nom]) : '';
    return o(PHOTOS, nom) ? `<img src="img/c-${PHOTOS[nom]}.webp" alt="" loading="lazy">` : ''; };

  /* ---------- Composition d'un article ---------- */
  let en = null;
  function ouvrirProduit(a, format, index = -1) {
    const l = index >= 0 ? structuredClone(panier[index]) : { id: a.id, format, qte: 1, options: {} };
    en = { a, l, index }; dessinerProduit(); $('produit').showModal(); $('produit').scrollTop = 0;
  }
  function dessinerProduit() {
    const { a, l, index } = en, f = a.formats.find(x => x.id === l.format);
    $('p-form').innerHTML = `<div class="tete"><h2 id="p-titre">${esc(a.nom)}</h2><button type="button" class="fermer" data-fermer aria-label="Fermer">×</button></div>
      ${a.img ? `<img class="grande" src="img/${a.img}.webp" alt="" width="960" height="720">` : ''}
      ${a.formats.length > 1 ? `<fieldset><legend>Format</legend><div class="choix rangs">${a.formats.map(x => `<label><input type="radio" name="format" value="${x.id}" ${x === f ? 'checked' : ''}><span><span>${esc(x.nom)}${x.desc ? `<small>${esc(x.desc)}</small>` : ''}</span><b>${euro(x.prix)}</b></span></label>`).join('')}</div></fieldset>` : ''}
      <p class="desc" id="p-desc"></p>
      ${a.options.map(gid => { const g = MENU.groupes[gid]; return `<fieldset data-g="${gid}"><legend>${esc(g.nom)} <small></small></legend><div class="choix cartes">${g.choix.map(ch =>
        `<label><input type="${g.min === 1 && g.max === 1 && !g.selonFormat ? 'radio' : 'checkbox'}" name="${gid}" value="${esc(ch.nom)}" ${(l.options[gid] || []).includes(ch.nom) ? 'checked' : ''} ${ch.epuise ? 'disabled data-fin' : ''}><span>${image(gid, ch.nom)}<em>${esc(ch.nom)}${ch.epuise ? ' (épuisé)' : ''}</em>${ch.prix ? ` <b>+${euro(ch.prix)}</b>` : ''}</span></label>`).join('')}</div></fieldset>`; }).join('')}
      <div class="pied"><div class="qte"><button type="button" data-q="-1" aria-label="Moins">−</button><output id="p-qte"></output><button type="button" data-q="1" aria-label="Plus">+</button></div>
      <button class="btn rouge">${index >= 0 ? 'Modifier' : 'Ajouter'} <span id="p-prix"></span></button></div>`;
    majProduit();
  }
  function majProduit() {
    const { a, l } = en, f = a.formats.find(x => x.id === l.format); let prix = f.prix;
    $('p-desc').textContent = a.formats.length > 1 ? '' : f.desc;
    for (const gid of a.options) {
      const g = MENU.groupes[gid], { min, max } = MENU.limites(g, f), fs = $('p-form').querySelector(`[data-g="${gid}"]`);
      const inputs = [...fs.querySelectorAll('input')];
      inputs.filter(i => i.checked).slice(max).forEach(i => i.checked = false);
      const ch = inputs.filter(i => i.checked);
      l.options[gid] = ch.map(i => i.value);
      if (inputs[0].type === 'checkbox') inputs.forEach(i => i.disabled = 'fin' in i.dataset || (!i.checked && ch.length >= max));
      fs.querySelector('small').textContent = min && max === 1 ? '(1 au choix)' : min ? `(de 1 à ${max})` : max === 1 || max >= g.choix.length ? '(facultatif)' : `(facultatif, ${max} maximum)`;
      if (ch.length >= min) fs.classList.remove('manque');
      prix += g.choix.filter(c => l.options[gid].includes(c.nom)).reduce((s, c) => s + c.prix, 0);
    }
    $('p-qte').textContent = l.qte; $('p-prix').textContent = euro(prix * l.qte);
  }
  $('p-form').addEventListener('change', e => { if (e.target.name === 'format') en.l.format = e.target.value; majProduit(); });
  $('p-form').addEventListener('click', e => { const b = e.target.closest('[data-q]'); if (b) { en.l.qte = Math.min(20, Math.max(1, en.l.qte + +b.dataset.q)); majProduit(); } });
  $('p-form').addEventListener('submit', e => {
    e.preventDefault();
    const { a, l, index } = en;
    const manque = a.options.filter(g => MENU.groupes[g].min > l.options[g].length);
    if (manque.length) {
      manque.forEach(g => $('p-form').querySelector(`[data-g="${g}"]`).classList.add('manque'));
      const fs = $('p-form').querySelector('.manque'); fs.querySelector('small').textContent = 'à choisir'; fs.scrollIntoView({ block: 'center' }); fs.querySelector('input').focus({ preventScroll: true });
      return;
    }
    if (index >= 0) panier[index] = l; else ajouter(l);
    majPanier(); $('produit').close(); if (index >= 0 && !large.matches) ouvrirPanier();
  });

  /* ---------- Vitrine d'accueil : les plats mis en avant ---------- */
  const VEDETTES = ['chicken', 'tacos', 'kebab', 'le-tremblay', 'assiette'], dispo = VEDETTES.filter(id => !MENU.articles[id].epuise);
  const UNE = (dispo.length ? dispo : VEDETTES).map(id => { const a = MENU.articles[id]; return { a, img: a.img, prix: a.formats[0].prix, des: a.formats.length > 1, nom: a.nom }; });
  if (toutes.some(a => !a.epuise)) { const p = toutes.map(a => min(a)), m = Math.min(...p); UNE.splice(1, 0, { rayon: 'pizzas', img: 'pizza', prix: m, des: p.some(x => x !== m), nom: 'Pizzas' }); } // mène au rayon
  $('vitrine').innerHTML = `${UNE.map((u, i) => `<img src="img/hero-${u.img}.webp" alt="${esc(u.nom)}" ${i ? '' : 'fetchpriority="high"'}>`).join('')}
    <button type="button" id="v-choisir"><span id="v-nom"></span><b id="v-prix"></b><i>Choisir</i></button>`;
  $('vignettes').innerHTML = UNE.map((u, i) => `<button type="button" data-v="${i}"><img src="img/mini-${u.img}.webp" alt=""><span>${esc(u.nom)}</span></button>`).join('');
  let une = 0, tours = 0;
  function montrer(i) {
    une = i; const u = UNE[i];
    $('vitrine').querySelectorAll('img').forEach((x, k) => { x.classList.toggle('actif', k === i); x.ariaHidden = k !== i; });
    $('vignettes').querySelectorAll('button').forEach((x, k) => x.setAttribute('aria-pressed', k === i));
    $('v-nom').textContent = u.nom + (u.des ? ', dès' : ''); $('v-prix').textContent = euro(u.prix);
  }
  montrer(0);
  // Un seul tour automatique, arrêté dès que le visiteur touche à la vitrine.
  const defile = matchMedia('(prefers-reduced-motion:reduce)').matches ? 0 : setInterval(() => { if (document.querySelector('dialog[open]')) return; montrer((une + 1) % UNE.length); if (++tours >= UNE.length) clearInterval(defile); }, 4500);
  for (const e of ['pointerenter', 'focusin', 'click']) for (const z of ['vitrine', 'vignettes']) $(z).addEventListener(e, () => clearInterval(defile));
  $('vignettes').addEventListener('click', e => { const b = e.target.closest('button'); if (b) montrer(+b.dataset.v); });
  $('v-choisir').hidden = !dispo.length && !UNE.some(u => u.rayon);
  $('v-choisir').onclick = () => { const u = UNE[une]; if (u.rayon) $(u.rayon).scrollIntoView(); else ouvrirProduit(u.a, u.a.formats[0].id); };

  /* ---------- Panier et commande ---------- */
  function ajouter(l) {
    const k = x => JSON.stringify([x.id, x.format, x.options]), d = panier.find(x => k(x) === k(l) && x.qte + l.qte <= 20);
    if (d) d.qte += l.qte; else panier.push(l);
    majPanier();
  }
  // Desserts proposés dans le panier, tant que le client n'en a pas pris.
  const DESSERTS = MENU.categories.find(c => c.id === 'desserts').articles;
  function propose() {
    if (panier.some(l => DESSERTS.some(a => a.id === l.id))) return '';
    const p = DESSERTS.filter(a => !a.epuise).flatMap(a => a.formats.map(f => { const nom = a.formats.length > 1 ? `${a.nom} ${f.nom}` : a.nom;
      return `<button type="button" data-dessert="${a.id}" data-format="${f.id}" aria-label="Ajouter ${esc(nom)}, ${euro(f.prix)}"><img src="img/mini-${a.img}.webp" alt=""><span>${esc(nom)}</span><b>+ ${euro(f.prix)}</b></button>`; }));
    return p.length ? `<div class="desserts"><h3>Un dessert avec ça ?</h3><div>${p.join('')}</div></div>` : '';
  }
  function majPanier() {
    ecrire('panier', panier);
    const n = nombre(), T = calcul(), t = T.total;
    $('nb').textContent = n; $('barre').hidden = !n;
    $('barre').innerHTML = `<span>Voir le panier (${n})</span><span>${euro(t)}</span>`;
    $('commande').hidden = !n;
    const lignes = panier.map((l, i) => { const c = MENU.calculer(l); return `<div class="ligne"><div><strong>${esc(c.nom)}</strong><b>${euro(c.total)}</b></div>${c.details.length ? `<p>${c.details.map(esc).join('<br>')}</p>` : ''}
      <div><span>${MENU.articles[l.id].options.length ? `<button type="button" class="lien" data-modif="${i}">Modifier</button>` : ''}<button type="button" class="lien" data-retirer="${i}">Retirer</button></span>
      <div class="qte"><button type="button" data-i="${i}" data-q="-1" aria-label="Un de moins">−</button><output>${l.qte}</output><button type="button" data-i="${i}" data-q="1" aria-label="Un de plus">+</button></div></div></div>`; }).join('');
    const somme = `${T.remises.map(r => `<p class="remise"><span>${esc(r.nom)}</span><span>−${euro(r.montant)}</span></p>`).join('')}${T.pizzaSeule ? '<button type="button" class="astuce choix2" data-deuxieme><span>2e pizza offerte</span><b>Choisir ma pizza</b></button>' : ''}${livre() ? `<p class="total frais"><span>Livraison</span><span>${euro(L.frais)}</span></p>${OFFRES.pizza && !L.pizza ? '<p class="petit">La 2e pizza offerte est réservée au retrait et sur place.</p>' : ''}${T.sousTotal < L.minimum ? `<p class="astuce">Livraison dès ${euro(L.minimum)} : il manque ${euro(L.minimum - T.sousTotal)}.</p>` : ''}` : ''}<p class="total"><span>Total</span><span>${euro(t)}</span></p>`;
    $('lignes').innerHTML = n ? lignes + propose() + somme : '<div class="vide"><p>Votre panier est vide.</p><button type="button" class="btn noir" data-fermer>Voir la carte</button></div>';
    $('resume').innerHTML = `<h2>Votre commande</h2>${n ? `<div class="defile">${lignes}</div>${somme}<button type="button" class="btn jaune large" data-finir>Finaliser la commande</button>` : '<p class="creux">Votre panier est vide. Choisissez un plat pour commencer.</p>'}`;
    majPoints(t); majValider();
  }
  const choisi = n => document.querySelector(`input[name="${n}"]:checked`).value;
  const majValider = () => { $('valider').textContent = (choisi('paiement') === 'ligne' ? 'Payer ' : 'Commander et payer au comptoir : ') + euro(total()); $('bloc-heure').hidden = choisi('quand') !== 'heure';
    const r = choisi('paiement') === 'resto'; $('info-resto').hidden = !r; if (r) $('info-resto').textContent = total() > 2500 ? `Les cartes resto sont limitées à 25 € par jour : il restera au moins ${euro(total() - 2500)} à payer autrement au comptoir.` : 'Présentez votre carte resto au comptoir. Limite : 25 € par jour.'; };
  // Heures de retrait possibles aujourd'hui et demain, à l'heure de Paris, tous les quarts d'heure.
  function majHeures() {
    const jours = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'], H = SITE.horaires || {}, libre = !Object.values(H).some(x => x.length);
    const t = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date()).map(x => [x.type, x.value]));
    const m = x => +x.slice(0, 2) * 60 + +x.slice(3), ici = +t.hour * 60 + +t.minute, date = d => new Date(Date.UTC(t.year, t.month - 1, +t.day + d));
    const ouvert = (d, n) => { const j = date(d).getUTCDay(), p = i => H[jours[(i + 7) % 7]] || [];
      return !SITE.fermetures?.includes(date(d).toISOString().slice(0, 10)) && (libre || p(j).some(([a, b]) => m(b) > m(a) ? n >= m(a) && n < m(b) : n >= m(a)) || p(j - 1).some(([a, b]) => m(b) <= m(a) && n < m(b))); };
    const avant = $('heure').value, delai = livre() ? L.delai : SITE.delaiMinutes, permis = n => !livre() || L.creneaux.some(([a, b]) => n >= m(a) && n <= m(b));
    $('heure').innerHTML = ['Aujourd’hui', 'Demain'].map((nom, d) => { let o = '';
      for (let n = 0; n < 1440; n += 15) if ((d || n > ici + delai) && ouvert(d, n) && permis(n) && (n < delai || ouvert(d, n - delai))) { const x = `${String(n / 60 | 0).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`; o += `<option value="${date(d).toISOString().slice(0, 10)} ${x}">${nom} à ${x}</option>`; }
      return o && `<optgroup label="${nom}">${o}</optgroup>`; }).join('');
    if ([...$('heure').options].some(o => o.value === avant)) $('heure').value = avant;
    const vite = document.querySelector('input[name="quand"]:not(#q-heure)'), en = ouvert(0, ici) && permis(ici);
    vite.disabled = !en; vite.parentElement.hidden = !en; if (!en) $('q-heure').checked = true; // fermé : on commande pour plus tard
  }
  const ouvrirPanier = () => { majHeures(); majValider(); if (!$('panier').open) $('panier').showModal(); };
  $('ouvrir-panier').onclick = $('barre').onclick = ouvrirPanier;
  for (const zone of ['lignes', 'resume']) $(zone).addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if ('finir' in b.dataset) return ouvrirPanier();
    if ('deuxieme' in b.dataset) return ouvrirDeuxieme(zone === 'lignes');
    if (b.dataset.modif) { const i = +b.dataset.modif; $('panier').close(); return ouvrirProduit(MENU.articles[panier[i].id], null, i); }
    if (b.dataset.dessert) { ajouter({ id: b.dataset.dessert, format: b.dataset.format, qte: 1, options: {} }); return $('lignes').querySelector('.ligne:last-of-type [data-q="1"]')?.focus(); }
    if (b.dataset.retirer) panier.splice(+b.dataset.retirer, 1);
    else if (b.dataset.q) { const l = panier[+b.dataset.i]; l.qte = Math.min(20, l.qte + +b.dataset.q); if (l.qte < 1) panier.splice(+b.dataset.i, 1); }
    else return;
    majPanier();
  });
  const champs = ['nom', 'telephone', 'note', 'rue', 'cp', 'ville', 'infos'], brouillon = lire('client', {});
  champs.forEach(k => { $(k).value = brouillon[k] || ''; });
  $('commande').addEventListener('input', () => { ecrire('client', Object.fromEntries(champs.map(k => [k, $(k).value]))); majValider(); });
  // Livraison : adresse demandée, paiement en ligne seulement.
  let ancien;
  function majMode() {
    const l = livre(), p = [...document.querySelectorAll('input[name="paiement"]')];
    $('bloc-livraison').hidden = !l; $('t-heure').textContent = l ? 'Heure de livraison' : 'Heure de retrait';
    if (l) { ancien ??= choisi('paiement'); $('p-ligne').checked = true; } else if (ancien) { p.find(x => x.value === ancien).checked = true; ancien = null; }
    p.forEach(x => { if (x.value !== 'ligne') x.parentElement.hidden = l; });
    majHeures(); majPanier();
  }
  document.querySelectorAll('input[name="mode"]').forEach(x => x.addEventListener('change', majMode));
  if (L) {
    $('opt-livraison').hidden = false; $('cp').value ||= L.codes[0]; if (L.codes[0] === '95100') $('ville').value ||= 'Argenteuil';
    $('info-livraison').textContent = `${euro(L.frais)} de livraison, dès ${euro(L.minimum)} de commande. Zone : ${L.codes.join(', ')}. De ${L.creneaux.map(x => x.join(' à ')).join(' et de ')}. Comptez environ ${L.delai} minutes. Paiement en ligne par carte bleue.`;
  }

  const refuser = (m, champ) => { $('erreur').textContent = m; $('erreur').hidden = false; if (champ) $(champ).focus(); else $('erreur').scrollIntoView({ block: 'center' }); };
  $('commande').addEventListener('submit', async e => {
    e.preventDefault(); $('erreur').hidden = true;
    const heure = choisi('quand') === 'heure' ? $('heure').value.slice(11) : '';
    if (choisi('quand') === 'heure' && !heure) return refuser('Aucune heure n’est disponible aujourd’hui ni demain.', 'heure');
    if ($('nom').value.trim().length < 2) return refuser('Indiquez votre nom.', 'nom');
    if (!/^(?:\+33|0033|0)[1-9]\d{8}$/.test($('telephone').value.replace(/[\s.-]/g, ''))) return refuser('Indiquez un numéro de téléphone français valide.', 'telephone');
    if (livre()) {
      if (calcul().sousTotal < L.minimum) return refuser(`Livraison à partir de ${euro(L.minimum)} de commande.`);
      if ($('rue').value.trim().length < 5) return refuser('Indiquez le numéro et la rue.', 'rue');
      if (!L.codes.includes($('cp').value.trim())) return refuser(`Nous livrons seulement ici : ${L.codes.join(', ')}.`, 'cp');
      if ($('ville').value.trim().length < 2) return refuser('Indiquez la ville.', 'ville');
    }
    const corps = { jeton: jeton || undefined, utiliserPoints: !!compte && $('utiliser').checked && calcul().pointsUtilises > 0, lignes: panier, totalAffiche: total(), mode: choisi('mode'), ...(livre() && { adresse: Object.fromEntries(['rue', 'cp', 'ville', 'infos'].map(k => [k, $(k).value])) }), ...(choisi('paiement') === 'ligne' ? { paiement: 'ligne' } : { paiement: 'comptoir', moyen: choisi('paiement') }), heure, ...(heure && { jour: $('heure').value.slice(0, 10) }), nom: $('nom').value, telephone: $('telephone').value, note: $('note').value };
    if (SITE.demo) return fini({ demo: true, total: total(), heure, mode: corps.mode, ligne: corps.paiement === 'ligne' });
    $('valider').disabled = true;
    try {
      const r = await fetch('/api/commandes', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corps) });
      const j = await r.json();
      if (!r.ok) return refuser(j.erreur);
      if (j.paiement) { location.href = j.paiement; return; }
      history.replaceState(null, '', '/?commande=' + j.id); fini(j); suivre(j.id);
    } catch { refuser('Connexion impossible. Vérifiez votre réseau avant de réessayer.'); }
    finally { $('valider').disabled = false; }
  });

  /* ---------- Suivi ---------- */
  const ETAPES = [['nouvelle', 'Commande reçue'], ['preparation', 'En préparation'], ['prete', 'Prête'], ['terminee', 'Remise']];
  function fini(c) {
    if (c.demo || c.numero) { panier = []; $('note').value = ''; ecrire('client', Object.fromEntries(champs.map(k => [k, $(k).value]))); $('utiliser').checked = false; majPanier(); chargerCompte(); }
    if ($('panier').open) $('panier').close();
    $('s-etapes').innerHTML = '';
    if (c.demo) {
      $('s-titre').textContent = 'Démonstration terminée';
      $('s-texte').textContent = `Aucune commande n’a été envoyée et rien n’a été débité. Sur le vrai site, ${c.ligne ? `le client serait maintenant sur la page de paiement Stripe pour régler ${euro(c.total)}` : `la commande de ${euro(c.total)} s’afficherait maintenant en cuisine`}.`;
    } else if (c.statut === 'attente' || c.statut === 'echec') {
      $('s-titre').textContent = 'Paiement non confirmé'; $('s-texte').textContent = 'Nous attendons la confirmation de votre paiement. Cette page se met à jour toute seule.';
    } else if (c.statut === 'annulee') {
      $('s-titre').textContent = `Commande n° ${c.numero} annulée`; $('s-texte').textContent = 'Contactez le restaurant pour plus d’informations.';
    } else {
      const i = ETAPES.findIndex(x => x[0] === c.statut);
      $('s-titre').textContent = `Commande n° ${c.numero}`;
      $('s-texte').textContent = `${c.paye ? 'Payée' : 'À régler au comptoir' + (c.moyen ? ' (' + c.moyen.toLowerCase() + ')' : '')} : ${euro(c.total)}. ${c.heure ? `${c.mode === 'livraison' ? 'Livraison prévue' : 'Retrait prévu'} à ${c.heure}.` : `Comptez environ ${c.mode === 'livraison' && L ? L.delai : SITE.delaiMinutes} minutes.`}${c.points ? ` Vous avez gagné ${c.points} points.` : ''}`;
      $('s-etapes').innerHTML = ETAPES.map((x, j) => `<li class="${j <= i ? 'fait' : ''}">${j === 3 && c.mode === 'livraison' ? 'Remise au coursier' : x[1]}</li>`).join('');
    }
    if (!$('suivi').open) $('suivi').showModal();
  }
  let minuteur;
  async function suivre(id) {
    clearTimeout(minuteur);
    try {
      const r = await fetch('/api/commandes/' + encodeURIComponent(id)); if (r.status === 404) return;
      const c = await r.json(); if (r.ok) { fini(c); if (['terminee', 'annulee'].includes(c.statut)) return; }
    } catch {}
    minuteur = setTimeout(() => suivre(id), 10000);
  }
  $('suivi').addEventListener('close', () => { clearTimeout(minuteur); if (!SITE.demo) history.replaceState(null, '', '/'); });

  /* ---------- Offres et fidélité ---------- */
  const regle = FID && `1 € dépensé = ${FID.parEuro} point${FID.parEuro > 1 ? 's' : ''}. ${FID.seuil} points = ${euro(FID.valeur)} de remise.`;
  const jusquau = OFFRES.pizzaAu ? ` Jusqu’au ${OFFRES.pizzaAu.split('-').reverse().join('/')}.` : '';
  $('offres').hidden = !OFFRES.pizza && !FID; $('o-pizza').hidden = !OFFRES.pizza; $('o-points').hidden = !FID; $('mes-points').hidden = $('bloc-points').hidden = !!SITE.demo;
  $('o-pizza-t').textContent = 'La moins chère des deux est offerte.' + jusquau;
  if (OFFRES.pizza) {
    const b = document.querySelector('.banniere'); b.classList.add('promo');
    b.firstElementChild.insertAdjacentHTML('beforeend', `<p class="offre"><b>1 achetée</b><b>la 2<sup>e</sup> offerte</b></p><p class="cond">La moins chère des deux est offerte.${jusquau}</p>`);
    document.querySelector('.p-pizzas em').insertAdjacentHTML('beforebegin', '<b class="pastille">1 achetée, la 2<sup>e</sup> offerte</b>');
    [...$('nav').children].find(a => a.hash === '#pizzas').insertAdjacentHTML('beforeend', '<b class="pastille">2<sup>e</sup> offerte</b>');
  }
  if (FID) { $('o-points-n').textContent = 'Cumulez des points à chaque commande'; $('o-points-t').textContent = $('f-regle').textContent = regle; }
  $('l-offres').textContent = [OFFRES.pizza && `Pour 1 pizza achetée, une 2e est offerte : pour chaque paire, la moins chère est gratuite. Offre valable à emporter et sur place${L ? (L.pizza ? ', et en livraison' : ', pas en livraison') : ''}.${jusquau}`, FID && `${regle} Les points sont calculés sur le montant payé, ajoutés à la remise de la commande, et rendus en cas d’annulation. Ils ne sont pas échangeables contre de l’argent.`].filter(Boolean).join(' ') || 'Aucune offre en ce moment.';
  const GAGNE = { nouvelle: 'Reçue', preparation: 'En préparation', prete: 'Prête', terminee: 'Remise', annulee: 'Annulée' };
  function majPoints(t) {
    $('mes-points').textContent = compte ? 'Mon compte' : 'Se connecter';
    $('bp-compte').hidden = !!compte; $('f-form').hidden = !!compte; $('f-compte').hidden = !compte; $('f-fid').hidden = !FID;
    const gain = FID ? Math.floor(t / 100) * FID.parEuro : 0, assez = !!FID && !!compte && compte.points >= FID.seuil;
    $('bp-choix').hidden = !assez;
    $('bp-texte').textContent = !FID ? (compte ? `Connecté : ${compte.email}` : 'Retrouvez vos informations et vos commandes.') : compte ? `Vous avez ${compte.points} points. Cette commande vous en rapporte ${gain}.` : `Avec un compte, cette commande vous rapporte ${gain} points.`;
    if (FID) $('bp-label').textContent = `Utiliser mes points (${FID.seuil} points = ${euro(FID.valeur)})`;
    if (!compte) return;
    $('f-mail').textContent = compte.email + (compte.google ? ' (Google)' : ''); $('m-actuel-b').hidden = !compte.motDePasse;
    if (FID) { $('f-points').textContent = compte.points; $('f-barre').max = FID.seuil; $('f-barre').value = Math.min(FID.seuil, compte.points);
      $('f-reste').textContent = assez ? 'Vous pouvez utiliser vos points dès maintenant, dans le panier.' : `Encore ${FID.seuil - compte.points} points pour obtenir ${euro(FID.valeur)} de remise.`; }
    $('f-commandes').innerHTML = compte.commandes?.length ? compte.commandes.map(c => `<p><b>N° ${c.numero}, ${new Date(c.le).toLocaleDateString('fr-FR')} : ${euro(c.total)}</b><br>${c.plats.map(esc).join(', ')}<br><small>${GAGNE[c.statut] || ''}</small></p>`).join('') : '<p>Aucune commande pour le moment.</p>';
  }
  const api = corps => fetch('/api/compte', { method: corps ? 'POST' : 'GET', headers: { ...(jeton && { Authorization: 'Bearer ' + jeton }), 'Content-Type': 'application/json' }, body: corps && JSON.stringify(corps) });
  function sortir() { jeton = compte = null; ecrire('jeton', null); $('utiliser').checked = false; majPanier(); }
  // Remplit le formulaire de commande avec les informations du compte, sans effacer ce que le client a déjà écrit.
  function entrer(j) {
    if (j.jeton) { jeton = j.jeton; ecrire('jeton', jeton); }
    compte = j; for (const [a, b] of [['nom', 'nom'], ['telephone', 'telephone']]) if (!$(a).value) $(a).value = j[b];
    for (const [a, b] of [['m-nom', 'nom'], ['m-tel', 'telephone'], ['m-adresse', 'adresse']]) if (document.activeElement !== $(a)) $(a).value = j[b];
    majPanier();
  }
  async function chargerCompte() {
    if (!jeton) return;
    try { const r = await api(); if (r.status === 401) return sortir(); if (r.ok) entrer(await r.json()); } catch {}
  }
  const fAction = () => document.querySelector('input[name="f-action"]:checked').value;
  function majF() { const i = fAction() === 'inscription'; $('f-plus').hidden = !i; $('f-mdp-l').textContent = i ? 'Mot de passe (8 caractères minimum)' : 'Mot de passe'; $('f-motdepasse').autocomplete = i ? 'new-password' : 'current-password'; $('f-ok').textContent = i ? 'Créer mon compte' : 'Me connecter'; $('f-erreur').hidden = true; }
  const ouvrirCompte = () => { $('f-info').hidden = true; if (!$('f-tel').value) $('f-tel').value = $('telephone').value; if (!$('f-nom').value) $('f-nom').value = $('nom').value; majF(); chargerCompte(); if (!$('fidelite').open) $('fidelite').showModal(); };
  const erreurCompte = m => { $('f-erreur').textContent = m; $('f-erreur').hidden = false; };
  $('mes-points').onclick = $('o-points').onclick = $('bp-compte').onclick = ouvrirCompte;
  $('f-google').hidden = !SITE.google; if (!SITE.google) document.querySelector('#f-form legend').textContent = 'Votre compte';
  document.querySelectorAll('input[name="f-action"]').forEach(x => x.onchange = majF);
  $('utiliser').onchange = majPanier;
  $('f-form').onsubmit = async e => {
    e.preventDefault(); $('f-erreur').hidden = true; $('f-ok').disabled = true;
    try {
      const i = fAction() === 'inscription', r = await api({ action: fAction(), email: $('f-email').value, motDePasse: $('f-motdepasse').value, ...(i && { nom: $('f-nom').value, telephone: $('f-tel').value, adresse: $('f-adresse').value }) }), j = await r.json();
      if (!r.ok) throw new Error(j.erreur);
      $('f-motdepasse').value = ''; entrer(j); chargerCompte();
    } catch (x) { erreurCompte(x instanceof TypeError ? 'Connexion impossible. Réessayez.' : x.message); }
    finally { $('f-ok').disabled = false; }
  };
  const modifier = async (corps, ok) => {
    let m = ok, bon = false; try { const r = await api(corps), j = await r.json(); if (r.ok) { bon = true; entrer({ ...compte, ...j }); } else if (r.status === 401) return sortir(); else m = j.erreur; } catch { m = 'Connexion impossible. Réessayez.'; }
    $('f-info').textContent = m; $('f-info').className = bon ? 'f-bon' : 'erreur'; $('f-info').hidden = false; $('f-info').scrollIntoView({ block: 'nearest' }); return bon;
  };
  $('f-profil').onsubmit = e => { e.preventDefault(); modifier({ action: 'profil', nom: $('m-nom').value, telephone: $('m-tel').value, adresse: $('m-adresse').value }, 'Informations enregistrées.'); };
  $('f-mdp').onsubmit = async e => { e.preventDefault(); if (await modifier({ action: 'motdepasse', actuel: $('m-actuel').value, motDePasse: $('m-nouveau').value }, 'Mot de passe changé.')) $('m-actuel').value = $('m-nouveau').value = ''; };
  $('f-sortir').onclick = async () => { try { await api({ action: 'deconnexion' }); } catch {} sortir(); };
  $('f-supprimer').onclick = async () => { if (!confirm('Supprimer votre compte et vos points ? C’est définitif.')) return; try { const r = await api({ action: 'suppression' }); if (r.ok || r.status === 401) sortir(); } catch {} };
  async function retourGoogle(etat) {
    history.replaceState(null, '', '/'); let m = 'La connexion avec Google n’a pas abouti. Réessayez.';
    if (etat === '1') try { const r = await api({ action: 'google' }), j = await r.json(); if (r.ok) { entrer(j); m = ''; } else m = j.erreur; } catch {}
    ouvrirCompte(); if (m) erreurCompte(m);
  }

  /* ---------- Informations ---------- */
  const vide = SITE.demo ? 'À compléter' : '';
  document.querySelectorAll('[data-nom]').forEach(x => x.textContent = SITE.nom);
  
  const [rue, ville = ''] = (SITE.adresse || '').split(/,\s*(?=\d{5})/);
  $('adresse').textContent = SITE.adresse ? rue + '\n' + ville : 'Adresse à compléter';
  $('bref-adresse').textContent = rue; $('bref-ville').textContent = ville;
  $('bref-delai').textContent = `Préparation en ${SITE.delaiMinutes} minutes environ`;
  { const n = { cb: 'carte bleue', resto: 'carte resto', especes: 'espèces' }, l = SITE.moyens.map(m => n[m]).join(', ');
    $('bref-paiement').textContent = (SITE.carte ? 'En ligne ou au comptoir : ' : 'Au comptoir : ') + l; }
  $('faq-ligne').hidden = !SITE.carte; $('faq-resto').textContent = SITE.moyens.includes('resto') ? 'Oui, au comptoir, quand vous récupérez votre commande. Choisissez « Carte resto au comptoir » en commandant. La limite est de 25 € par jour.' : 'Non, pas pour le moment.';
  if (L) $('bref-delai').previousElementSibling.textContent = 'À emporter, sur place ou livré';
  $('pied-adresse').textContent = SITE.adresse;
  const dest = encodeURIComponent(SITE.adresse || '');
  document.querySelectorAll('[data-itineraire]').forEach(x => { x.href = 'https://www.google.com/maps/dir/?api=1&destination=' + dest; x.target = '_blank'; x.rel = 'noopener'; });
  Object.assign($('waze'), { href: 'https://waze.com/ul?navigate=yes&q=' + dest, target: '_blank', rel: 'noopener' });
  $('contact').innerHTML = [SITE.telephone && `<a href="tel:${esc(SITE.telephone.replace(/\s/g, ''))}">${esc(SITE.telephone)}</a>`, SITE.email && `<a href="mailto:${esc(SITE.email)}">${esc(SITE.email)}</a>`].filter(Boolean).join('<br>') || (vide && 'Téléphone à compléter');
  const h = Object.entries(SITE.horaires || {});
  const plage = p => p.length ? p.map(x => esc(x.join(' à '))).join(', ') : 'Fermé';
  const memes = h.length === 7 && h.every(x => JSON.stringify(x[1]) === JSON.stringify(h[0][1]));
  $('horaires').innerHTML = h.some(x => x[1].length) ? (memes ? [['tous les jours', h[0][1]]] : h).map(([d, p]) => `<p><span>${esc(d[0].toUpperCase() + d.slice(1))}</span><span>${plage(p)}</span></p>`).join('') : (vide ? 'Horaires à compléter' : 'Contactez le restaurant.');
  // Ouvert ou fermé en ce moment, à l'heure de Paris.
  function statut() {
    if (!h.some(x => x[1].length)) return;
    const t = Object.fromEntries(new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', weekday: 'long', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date()).map(x => [x.type, x.value]));
    const auj = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    if (SITE.fermetures?.includes(auj)) { $('statut').hidden = false; $('statut').className = 'ferme'; $('statut').textContent = 'Fermé exceptionnellement aujourd’hui'; return; }
    const la = `${t.hour}:${t.minute}`, i = h.findIndex(x => x[0] === t.weekday), jour = h[i]?.[1] || [], veille = h[(i + 6) % 7]?.[1] || [];
    const en = jour.find(([a, b]) => b > a ? la >= a && la < b : la >= a) || veille.find(([a, b]) => b <= a && la < b), suivant = jour.find(([a]) => a > la);
    $('statut').hidden = false; $('statut').className = en ? 'ouvert' : 'ferme';
    $('statut').textContent = en ? `Ouvert jusqu’à ${en[1]}` : suivant ? `Fermé, ouvre à ${suivant[0]}` : 'Fermé pour aujourd’hui';
  }
  statut(); setInterval(statut, 60000);
  $('l-liste').innerHTML = [['Société', 'societe'], ['SIRET', 'siret'], ['Siège', 'siege'], ['Responsable de la publication', 'responsable'], ['Hébergeur', 'hebergeur'], ['Médiateur de la consommation', 'mediateur']]
    .map(([t, k]) => `<dt>${t}</dt><dd>${esc(SITE.mentions?.[k] || 'À compléter')}</dd>`).join('');
  $('ouvrir-mentions').onclick = () => $('mentions').showModal();
  if (SITE.demo) { $('etat').textContent = 'Version de démonstration : aucune commande n’est envoyée.'; $('etat').hidden = false; }
  else if (SITE.test) { $('etat').textContent = 'Site en test : les commandes ne sont pas préparées.'; $('etat').hidden = false; }
  else if (!SITE.ouvert) { $('etat').textContent = 'Les commandes en ligne sont momentanément fermées.'; $('etat').hidden = false; }
  { const permis = [...(SITE.carte || SITE.demo ? ['ligne'] : []), ...SITE.moyens], choix = [...document.querySelectorAll('input[name="paiement"]')];
    choix.forEach(x => { if (!permis.includes(x.value)) x.parentElement.remove(); });
    choix.find(x => permis.includes(x.value)).checked = true; }

  document.addEventListener('click', e => { if (e.target.closest('[data-fermer]')) e.target.closest('dialog').close(); else if (e.target.nodeName === 'DIALOG') e.target.close(); });
  majPanier(); chargerCompte();
  if (!SITE.demo) {
    const q = new URLSearchParams(location.search);
    if (q.get('google')) retourGoogle(q.get('google'));
    if (q.get('commande')) suivre(q.get('commande'));
    if (q.get('annule')) { history.replaceState(null, '', '/'); if (nombre()) { ouvrirPanier(); refuser('Paiement annulé. Votre panier est conservé.'); } }
  }
}
