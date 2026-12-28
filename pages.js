'use strict';
// Pages lisibles par Google : une page par type de plat, le plan du site et robots.txt.
const h = s => String(s ?? '').replace(/[&<>"]/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[m]);
const json = o => JSON.stringify(o).replace(/</g, '\\u003c');
const euro = c => (c / 100).toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' });
const PAGES = {
  '/pizzas-argenteuil': { rayon: 'pizzas', lien: 'Pizzas', titre: 'Pizzas à Argenteuil', texte: 'Pizzas à base de sauce tomate ou de crème, en taille Senior ou Mega, à emporter ou à manger sur place.' },
  '/tacos-argenteuil': { rayon: 'tacos', lien: 'Tacos', titre: 'Tacos à Argenteuil', texte: 'Tacos avec 1, 2 ou 3 viandes, sauce fromagère maison, frites et boisson comprise.' },
  '/burgers-argenteuil': { rayon: 'burgers', lien: 'Burgers', titre: 'Burgers à Argenteuil', texte: 'Burgers au steak, au poulet ou au poisson, servis en menu avec frites et boisson.' },
  '/kebab-sandwichs-argenteuil': { rayon: 'sandwichs', lien: 'Kebab et sandwichs', titre: 'Kebab et sandwichs à Argenteuil', texte: 'Kebab, steak, escalope et autres sandwichs, en pain maison ou en tortilla, servis en menu avec frites et boisson.' },
  '/assiettes-salades-argenteuil': { rayon: 'assiettes', lien: 'Assiettes et salades', titre: 'Assiettes, salades et paninis à Argenteuil', texte: 'Assiettes complètes, salades, paninis et croques, à emporter ou à manger sur place.' }
};
const plat = config => a => {
  const memeTexte = a.formats.every(f => f.desc === a.formats[0].desc);
  return `<article>${a.img ? `<img src="/img/${h(a.img)}.webp" alt="${h(`${a.nom}, ${config.nom} à Argenteuil`)}" width="960" height="720" loading="lazy">` : ''}<div><h3>${h(a.nom)}</h3>${memeTexte && a.formats[0].desc ? `<p>${h(a.formats[0].desc)}</p>` : ''}<ul class="tarifs">${a.formats.map(f => `<li><span>${h([f.nom, memeTexte ? '' : f.desc].filter(Boolean).join(' : ') || 'Prix')}</span><b>${euro(f.prix)}</b></li>`).join('')}</ul></div></article>`;
};
const liens = (sauf = '') => Object.entries(PAGES).filter(([u]) => u !== sauf).map(([u, p]) => `<a href="${u}">${h(p.lien)} à Argenteuil</a>`).join('');

function page(chemin, { config, MENU, site, test, pizzaOfferte }) {
  const p = PAGES[chemin], c = MENU.categories.find(x => x.id === p.rayon), url = site + chemin, titre = `${p.titre} : carte et prix | ${config.nom}`;
  const horaires = Object.entries(config.horaires), pareil = horaires.every(x => json(x[1]) === json(horaires[0][1])), dire = l => l.length ? l.map(x => x.join(' à ')).join(', ') : 'fermé';
  const viandes = p.rayon === 'tacos' ? `<h2>Viandes au choix</h2><p>${MENU.groupes.viandes.choix.map(x => h(x.nom)).join(', ')}.</p>` : '';
  const fil = { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: config.nom, item: site + '/' }, { '@type': 'ListItem', position: 2, name: p.titre, item: url }] };
  const menu = { '@context': 'https://schema.org', '@type': 'Menu', name: p.titre, url, inLanguage: 'fr', hasMenuSection: (c.articles[0].liste ? c.articles : [{ titre: c.nom, liste: c.articles }]).map(g => ({ '@type': 'MenuSection', name: g.titre, hasMenuItem: g.liste.map(a => ({
    '@type': 'MenuItem', name: a.nom, ...(a.formats[0].desc && { description: a.formats[0].desc }), ...(a.img && { image: `${site}/img/${a.img}.webp` }), offers: a.formats.map(f => ({ '@type': 'Offer', ...(f.nom && { name: f.nom }), price: (f.prix / 100).toFixed(2), priceCurrency: 'EUR' })) })) })) };
  return `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${h(titre)}</title>
<meta name="description" content="${h(`${p.texte} ${config.nom}, ${config.adresse}. Commandez en ligne.`)}">${test ? '<meta name="robots" content="noindex">' : ''}<link rel="canonical" href="${h(url)}">
<meta property="og:type" content="website"><meta property="og:locale" content="fr_FR"><meta property="og:title" content="${h(titre)}"><meta property="og:url" content="${h(url)}"><meta property="og:image" content="${h(site)}/partage.jpg">
<link rel="icon" href="/favicon.svg" type="image/svg+xml"><link rel="stylesheet" href="/style.css"><script type="application/ld+json">${json([fil, menu])}</script></head><body>
<header><a class="logo" href="/">${h(config.nom)}</a><a class="btn jaune" href="/#${p.rayon}">Commander</a></header>
<main class="page"><h1>${h(p.titre)}</h1><p class="intro">${h(p.texte)}</p>${p.rayon === 'pizzas' && pizzaOfferte ? '<p class="promo-page">1 pizza achetée, la 2<sup>e</sup> offerte. La moins chère des deux est offerte.</p>' : ''}
<p><a class="btn rouge" href="/#${p.rayon}">Commander en ligne</a></p>
<section class="rayon">${c.articles[0].liste ? c.articles.map(g => `<h2>${h(g.titre)}</h2><div class="grille">${g.liste.map(plat(config)).join('')}</div>`).join('') : `<h2>Carte et prix</h2><div class="grille">${c.articles.map(plat(config)).join('')}</div>`}${viandes}</section>
<section><h2>Où nous trouver</h2><p>${h(config.nom)}, ${h(config.adresse)}<br><a href="tel:${h(config.telephone.replace(/\s/g, ''))}">${h(config.telephone)}</a></p><p>${pareil ? `Tous les jours : ${h(dire(horaires[0][1]))}` : horaires.map(([j, l]) => h(`${j[0].toUpperCase()}${j.slice(1)} : ${dire(l)}`)).join('<br>')}</p></section>
<div class="autres">${liens(chemin)}</div></main>
<footer><p class="logo">${h(config.nom)}</p><p>${h(config.adresse)}</p><p>Photos non contractuelles.</p></footer></body></html>`;
}
function allergenes({ config, MENU, decl, site, test }) {
  const tel = `<a href="tel:${h(config.telephone.replace(/\s/g, ''))}">${h(config.telephone)}</a>`, N = MENU.ALLERGENES;
  const dire = k => !Object.hasOwn(decl, k) ? '<span class="gris">Pas encore indiqué</span>' : decl[k].length ? Object.keys(N).filter(x => decl[k].includes(x)).map(x => h(N[x])).join(', ') : 'Aucun des 14';
  return `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${h(`Allergènes | ${config.nom}`)}</title>${test ? '<meta name="robots" content="noindex">' : ''}<link rel="canonical" href="${h(site)}/allergenes"><link rel="icon" href="/favicon.svg" type="image/svg+xml"><link rel="stylesheet" href="/style.css"></head><body>
<header><a class="logo" href="/">${h(config.nom)}</a><a class="btn jaune" href="/#la-carte">Voir la carte</a></header>
<main class="page"><h1>Allergènes</h1><p class="intro">Pour un plat composé, regardez le plat et chacun de vos choix : pain, sauce, viande, supplément, boisson.</p>
<p class="astuce">En cas d’allergie, appelez le ${tel} avant de commander. Tout est préparé dans la même cuisine : des traces sont possibles. Si un plat n’est pas encore indiqué, ne supposez pas qu’il est sans allergène.</p>
${MENU.composants().map(g => `<section><h2>${h(g.titre)}</h2><dl class="allerg">${g.liste.map(x => `<div><dt>${h(x.nom)}</dt><dd>${dire(x.cle)}</dd></div>`).join('')}</dl></section>`).join('')}
<section><h2>Les 14 allergènes à déclaration obligatoire</h2><p>${Object.values(N).map(h).join(', ')}.</p></section></main>
<footer><p class="logo">${h(config.nom)}</p><p>${h(config.adresse)}</p></footer></body></html>`;
}
const robots = site => `User-agent: *\nDisallow: /api/\n\nSitemap: ${site}/sitemap.xml\n`;
const plan = site => `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${['/', ...Object.keys(PAGES)].map(u => `  <url><loc>${h(site + u)}</loc></url>`).join('\n')}\n</urlset>\n`;
module.exports = { allergenes, PAGES, page, liens, robots, plan };
