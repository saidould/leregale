// LA CARTE. Tous les prix sont en centimes : 1050 = 10,50 €.
// Ce fichier est lu par le site ET par le serveur : changer un prix ici suffit.
(function (racine) {
  const v = (id, nom, prix, desc, extra) => ({ id, nom, prix, desc, ...extra });
  const c = (...noms) => noms.map(n => Array.isArray(n) ? { nom: n[0], prix: n[1] } : { nom: n, prix: 0 });

  const groupes = {
    boisson: { nom: 'Boisson', min: 1, max: 1, choix: c('Coca-Cola', 'Coca-Cola Zéro', 'Orangina', 'Ice Tea', 'Eau') },
    sauces: { nom: 'Sauces', min: 0, max: 2, choix: c('Biggy', 'Cheesy Easy', 'Blanche', 'Samouraï', 'Curry', 'Marocaine', 'Andalouse', 'Algérienne', 'Mayonnaise', 'Chili Thaï', 'Ketchup', 'Fish', 'Barbecue', 'Moutarde', 'Poivre') },
    pain: { nom: 'Pain', min: 1, max: 1, choix: c('Pain maison', 'Tortilla') },
    viandes: { nom: 'Viandes', min: 1, max: 1, selonFormat: true, choix: c('Chicken curry', 'Nuggets', 'Chicken tandoori', 'Kebab', 'Steak haché', 'Merguez', 'Cordon bleu', 'Tenders', 'Poulet pané', 'Escalope') },
    supplements: { nom: 'Suppléments', min: 0, max: 10, choix: c(['Mozzarella', 50], ['Champignon', 50], ['Chèvre', 50], ['Boursin', 50], ['Raclette', 50], ['Reblochon', 50], ['Œuf', 50], ['Lardon', 90], ['Chorizo', 90], ['Jambon de dinde', 90]) },
    panini: { nom: 'Garniture', min: 1, max: 1, choix: c('Steak', 'Kebab', 'Jambon de dinde', 'Escalope', '3 fromages') },
    croque: { nom: 'Supplément viande', min: 0, max: 1, choix: c(['Kebab', 100], ['Steak', 100], ['Merguez', 100]) },
    salade: { nom: 'Garniture', min: 1, max: 1, choix: c('Tenders', 'Nuggets', 'Chicken', 'Chèvre', 'Thon') },
    assiette: { nom: 'Viande', min: 1, max: 1, choix: c('Kebab', 'Steak haché', 'Escalope', 'Chicken curry', 'Chicken tandoori', 'Chicken mixte', '2 steaks veggie') },
    painMaison: { nom: 'Pain maison', min: 0, max: 1, choix: c('Avec 1 pain maison') }
  };

  const menu = ['sauces', 'boisson'], sandwich = ['pain', 'sauces', 'boisson'];
  const un = (id, nom, prix, desc, img, options) => ({ id, nom, img, options, formats: [v('u', '', prix, desc)] });
  const pizza = (id, nom, desc) => ({ id, nom, options: [], formats: [v('senior', 'Senior', 1800, desc), v('mega', 'Mega', 2400, desc)] });

  const categories = [
    { id: 'burgers', nom: 'Burgers', note: 'Servis en menu, avec frites et boisson.', articles: [
      { id: 'mega', nom: 'Mega', img: 'mega', options: menu, formats: [v('simple', 'Simple', 1000, '1 steak 180 g, 2 fromages'), v('double', 'Double', 1120, '2 steaks 180 g, 4 fromages'), v('triple', 'Triple', 1500, '3 steaks 180 g, 6 fromages')] },
      { id: 'cheese', nom: 'Cheese', img: 'cheese', options: menu, formats: [v('simple', 'Simple', 650, '1 steak, 1 fromage'), v('double', 'Double', 850, '2 steaks, 2 fromages'), v('triple', 'Triple', 1000, '3 steaks, 3 fromages')] },
      { id: 'chicken', nom: 'Chicken', img: 'chicken', options: menu, formats: [v('simple', 'Simple', 850, '1 poulet pané, 1 fromage'), v('double', 'Double', 1000, '2 poulets panés, 2 fromages')] },
      { id: 'fish', nom: 'Fish', img: 'fish', options: menu, formats: [v('simple', 'Simple', 850, '1 filet de poisson pané, 1 fromage'), v('double', 'Double', 1000, '2 filets de poisson panés, 2 fromages')] },
      { id: 'hummer', nom: 'Hummer', img: 'hummer', options: menu, formats: [v('h1', 'H1', 920, '2 steaks, 2 fromages'), v('h2', 'H2', 1120, '4 steaks, 4 fromages'), v('h3', 'H3', 1350, '6 steaks, 6 fromages')] },
      un('country', 'Country', 1000, '2 steaks 45 g, 1 galette de pomme de terre, 2 fromages', 'country', menu)
    ] },
    { id: 'sandwichs', nom: 'Sandwichs', note: 'Pain maison ou tortilla. Servis en menu, avec frites et boisson.', articles: [
      un('kebab', 'Kebab', 1000, 'Viande de poulet', 'kebab', sandwich),
      un('steak', 'Steak', 950, '2 steaks, 2 fromages', 'steak', sandwich),
      un('escalope', 'Escalope', 1000, 'Escalope de poulet, 2 fromages', 'escalope', sandwich),
      { id: 'curry-tandoori', nom: 'Curry, Tandoori ou Mixte', img: 'mixte', options: sandwich, formats: [v('curry', 'Curry', 1000, 'Chicken curry, 2 fromages'), v('tandoori', 'Tandoori', 1000, 'Chicken tandoori, 2 fromages'), v('mixte', 'Mixte', 1000, 'Curry et tandoori, 2 fromages')] },
      un('farmer', 'Farmer', 1150, '3 steaks, 3 fromages, galette de pomme de terre', 'farmer', sandwich),
      un('radical', 'Radical', 1150, '2 steaks 45 g, cordon bleu, 2 fromages', 'radical', sandwich),
      un('triple-steak', 'Triple Steak', 1150, '3 steaks 45 g, œuf, dinde fumée, 3 fromages', 'triple-steak', sandwich),
      un('chicken-boursin', 'Chicken Boursin', 1150, 'Chicken tandoori, œuf, Boursin, 2 fromages', 'boursin', sandwich),
      un('le-must', 'Le Must', 1150, '2 steaks 45 g, escalope de poulet, 2 fromages', 'must', sandwich),
      un('4x4', '4x4', 1150, '4 steaks 45 g, 4 fromages', '4x4', sandwich),
      un('le-tremblay', 'Le Tremblay', 1250, '3 steaks 45 g, œuf, dinde fumée, escalope de poulet, 3 fromages', 'tremblay', sandwich)
    ] },
    { id: 'tacos', nom: 'Tacos', note: 'Sauce fromagère maison, frites à l’intérieur et à l’extérieur. Boisson comprise.', articles: [
      { id: 'tacos', nom: 'Tacos', img: 'tacos', options: ['viandes', 'sauces', 'supplements', 'boisson'], formats: [v('simple', 'Simple', 1050, '1 viande', { viandes: 1 }), v('double', 'Double', 1200, '2 viandes', { viandes: 2 }), v('triple', 'Triple', 1300, '3 viandes', { viandes: 3 })] }
    ] },
    { id: 'pizzas', nom: 'Pizzas', note: '', articles: [
      { titre: 'Base sauce tomate', photo: 'pizza-tomate', liste: [
        pizza('margherita', 'Margherita', 'Sauce tomate, mozzarella, origan'),
        pizza('reine', 'Reine', 'Sauce tomate, mozzarella, jambon, champignon, origan'),
        pizza('tunisienne', 'Tunisienne', 'Sauce tomate, mozzarella, harissa, thon, poivron, œuf, origan'),
        pizza('vegetarienne', 'Végétarienne', 'Sauce tomate, mozzarella, poivron, champignon, olive, oignon, origan'),
        pizza('regina', 'Regina', 'Sauce tomate, mozzarella, chorizo, champignon, olive, origan'),
        pizza('orientale', 'Orientale', 'Sauce tomate, mozzarella, merguez, champignon, œuf, origan'),
        pizza('fruits-de-mer', 'Fruits de mer', 'Sauce tomate, mozzarella, fruits de mer, origan'),
        pizza('4-fromages', '4 fromages', 'Sauce tomate, mozzarella, chèvre, brie, bleu, origan'),
        pizza('campione', 'Campione', 'Sauce tomate, mozzarella, viande hachée, champignon, œuf, origan'),
        pizza('mexicaine', 'Mexicaine', 'Sauce tomate, mozzarella, viande hachée, merguez, poivron, olive, origan')] },
      { titre: 'Base crème fraîche', photo: 'pizza-creme', liste: [
        pizza('milano', 'Milano', 'Crème fraîche, mozzarella, lardon, pomme de terre, œuf, origan'),
        pizza('chevre-miel', 'Chèvre miel', 'Crème fraîche, mozzarella, chèvre, miel, origan'),
        pizza('chicago', 'Chicago', 'Crème fraîche, mozzarella, viande hachée, jambon de dinde, origan'),
        pizza('fermiere', 'Fermière', 'Crème fraîche, mozzarella, poulet fumé, champignon, pomme de terre, origan'),
        pizza('western', 'Western', 'Crème fraîche, mozzarella, lardon, chorizo, poivron, origan'),
        pizza('raclette', 'Raclette', 'Crème fraîche, mozzarella, jambon, pomme de terre, raclette, origan'),
        pizza('tartiflette', 'Tartiflette', 'Crème fraîche, mozzarella, lardon, oignon, brie, origan'),
        pizza('pizza-chicken-curry', 'Chicken curry', 'Crème fraîche, mozzarella, chicken curry, pomme de terre, oignon, origan'),
        pizza('paysanne', 'Paysanne', 'Crème fraîche, mozzarella, jambon, pomme de terre, olive, origan'),
        pizza('saumon', 'Saumon', 'Crème fraîche, mozzarella, saumon, origan')] }
    ] },
    { id: 'assiettes', nom: 'Assiettes, salades et snacks', court: 'Assiettes et snacks', note: 'Tout est servi avec frites et boisson, sauf la salade.', articles: [
      un('assiette', 'Assiette', 1450, 'Viande au choix, crudités, frites et boisson', 'assiette', ['assiette', 'painMaison', 'sauces', 'boisson']),
      un('salade', 'Salade', 800, 'Salade, tomates, maïs, olives, vinaigrette et garniture au choix', 'salade', ['salade']),
      un('panini', 'Panini', 850, 'Steak, kebab, jambon de dinde, escalope ou 3 fromages', 'panini', ['panini', 'boisson']),
      un('croque', 'Croque', 650, 'Supplément viande possible : kebab, steak ou merguez', 'croque', ['croque', 'boisson']),
      un('nuggets', '8 Nuggets', 920, 'Tex-mex, en menu', 'nuggets', menu),
      un('wings', '8 Wings', 1000, 'Tex-mex, en menu', 'wings', menu)
    ] },
    { id: 'desserts', nom: 'Desserts', note: '', articles: [
      un('daim', 'Tarte au Daim', 390, '', 'daim', []),
      un('brownie', 'Brownie', 300, '', 'brownie', []),
      { id: 'magnum', nom: 'Magnum', img: 'magnum', options: [], formats: [v('classic', 'Classic', 350, ''), v('almond', 'Almond', 350, '')] },
      un('tiramisu', 'Tiramisu', 390, '', 'tiramisu', [])
    ] }
  ];

  const articles = {};
  for (const cat of categories) for (const a of cat.articles) for (const x of a.liste || [a]) articles[x.id] = x;

  // Changements faits depuis l'écran de gestion : prix et ruptures. Clés : « mega », « mega/simple », « boisson:Orangina ».
  for (const a of Object.values(articles)) for (const f of a.formats) f.base = f.prix;
  for (const g of Object.values(groupes)) for (const x of g.choix) x.base = x.prix;
  function cles() {
    const k = {};
    for (const a of Object.values(articles)) { k[a.id] = 'article'; for (const f of a.formats) k[`${a.id}/${f.id}`] = 'format'; }
    for (const [id, g] of Object.entries(groupes)) for (const x of g.choix) k[`${id}:${x.nom}`] = 'choix';
    return k;
  }
  function appliquer(m) {
    const prix = m?.prix || {}, rupture = m?.rupture || {};
    for (const [id, g] of Object.entries(groupes)) for (const x of g.choix) { x.prix = prix[`${id}:${x.nom}`] ?? x.base; x.epuise = !!rupture[`${id}:${x.nom}`]; }
    for (const a of Object.values(articles)) {
      for (const f of a.formats) f.prix = prix[`${a.id}/${f.id}`] ?? f.base;
      // Un article est aussi épuisé quand un choix obligatoire n'a plus rien à proposer.
      a.epuise = !!rupture[a.id] || a.options.some(o => groupes[o].min && groupes[o].choix.every(x => x.epuise));
    }
  }

  // Limites d'un groupe pour un format donné (tacos : 1, 2 ou 3 viandes).
  const limites = (g, f) => ({ min: g.min, max: g.selonFormat ? f.viandes : g.max });

  // Vérifie une ligne de commande et calcule son prix. Lève une erreur si elle est invalide.
  function calculer(l) {
    const a = l && typeof l.id === 'string' && Object.hasOwn(articles, l.id) ? articles[l.id] : null;
    if (!a) throw new Error('Article inconnu');
    if (a.epuise) throw new Error(`${a.nom} : épuisé pour le moment`);
    const f = a.formats.find(x => x.id === l.format);
    if (!f) throw new Error(`${a.nom} : format inconnu`);
    const q = l.qte;
    if (!Number.isInteger(q) || q < 1 || q > 20) throw new Error(`${a.nom} : quantité invalide`);
    let prix = f.prix; const details = [], cles = [a.id, `${a.id}/${f.id}`]; // cles : sert à sortir les produits du stock
    const opts = l.options || {};
    for (const gid of a.options) {
      const g = groupes[gid], { min, max } = limites(g, f);
      const choisis = Array.isArray(opts[gid]) ? opts[gid] : [];
      if (new Set(choisis).size !== choisis.length || choisis.length > max) throw new Error(`${a.nom} : trop de choix pour « ${g.nom} »`);
      if (choisis.length < min) throw new Error(`${a.nom} : choisissez « ${g.nom} »`);
      for (const n of choisis) {
        const ch = g.choix.find(x => x.nom === n);
        if (!ch) throw new Error(`${a.nom} : choix inconnu`);
        if (ch.epuise) throw new Error(`${a.nom} : « ${n} » est épuisé pour le moment`);
        prix += ch.prix; cles.push(`${gid}:${n}`);
      }
      if (choisis.length) details.push(`${g.nom} : ${choisis.join(', ')}`);
    }
    return { id: a.id, nom: a.nom + (f.nom ? ' ' + f.nom : ''), details, cles, unitaire: prix, qte: q, total: prix * q };
  }

  // Total avec les offres. o.pizza : la 2e pizza offerte. o.fidelite : { seuil, valeur }. o.points : points que le client veut utiliser.
  const pizzas = new Set(categories.find(x => x.id === 'pizzas').articles.flatMap(g => g.liste.map(a => a.id)));
  function totaux(lignes, o = {}) {
    const brut = lignes.reduce((s, l) => s + l.total, 0), remises = []; let total = brut, pointsUtilises = 0, sousTotal;
    const prix = lignes.filter(l => pizzas.has(l.id)).flatMap(l => Array(l.qte).fill(l.unitaire)).sort((a, b) => b - a);
    if (o.pizza && prix.length > 1) { // par paire, la moins chère est offerte
      const offertes = prix.filter((_, i) => i % 2), m = offertes.reduce((s, x) => s + x, 0);
      remises.push({ nom: offertes.length > 1 ? `${offertes.length} pizzas offertes` : '2e pizza offerte', montant: m }); total -= m;
    }
    sousTotal = total; // sert au minimum de livraison : ni les points ni les frais n'y comptent
    if (o.fidelite && o.points) {
      const n = Math.min(Math.floor(o.points / o.fidelite.seuil), Math.floor(total / o.fidelite.valeur));
      if (n > 0) { pointsUtilises = n * o.fidelite.seuil; remises.push({ nom: `${pointsUtilises} points utilisés`, montant: n * o.fidelite.valeur }); total -= n * o.fidelite.valeur; }
    }
    return { brut, remises, sousTotal, total: total + (o.frais || 0), pointsUtilises, pizzaSeule: !!o.pizza && prix.length % 2 === 1 };
  }

  // Les 14 allergènes à déclarer. Rien n'est supposé : un plat sans déclaration est « non indiqué ».
  const ALLERGENES = { gluten: 'Gluten', crustaces: 'Crustacés', oeufs: 'Œufs', poisson: 'Poisson', arachides: 'Arachides', soja: 'Soja', lait: 'Lait', noix: 'Fruits à coque', celeri: 'Céleri', moutarde: 'Moutarde', sesame: 'Sésame', sulfites: 'Sulfites', lupin: 'Lupin', mollusques: 'Mollusques' };
  const composants = () => [...categories.map(c => ({ titre: c.nom, liste: c.articles.flatMap(a => a.liste || [a]).map(a => ({ cle: a.id, nom: a.nom })) })),
    { titre: 'Choix : pains, sauces, viandes, suppléments et boissons', liste: [...new Set(Object.values(groupes).flatMap(g => g.choix.map(x => x.nom)))].map(nom => ({ cle: 'choix:' + nom, nom })) }];
  function allergenes(lignes, decl) {
    const cles = lignes.flatMap(l => [l.id, ...Object.values(l.options || {}).flat().map(n => 'choix:' + n)]), a = new Set(cles.flatMap(k => decl[k] || []));
    return { liste: Object.keys(ALLERGENES).filter(k => a.has(k)).map(k => ALLERGENES[k]), manque: cles.some(k => !Object.hasOwn(decl, k)) };
  }

  const MENU = { ALLERGENES, composants, allergenes, totaux, groupes, categories, articles, limites, calculer, cles, appliquer };
  if (typeof module !== 'undefined' && module.exports) module.exports = MENU; else racine.MENU = MENU;
})(typeof self !== 'undefined' ? self : this);
