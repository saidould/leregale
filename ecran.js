'use strict';
// Menu pour les télévisions du restaurant : /ecran (toutes les vues) ou /ecran?vues=burgers,tacos.
// Tout est préparé ici, avec un script simple, pour marcher aussi sur les vieux navigateurs de télévision.
const h = s => String(s ?? '').replace(/[&<>"]/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[m]);
const euro = c => { const [a, b] = (c / 100).toFixed(2).split('.'); return `<b class="px">${a}<sup>,${b} €</sup></b>`; };
const VUES = { burgers: 'Burgers', sandwichs: 'Sandwichs', tacos: 'Tacos', pizzas: 'Pizzas', assiettes: 'Assiettes, salades et snacks', desserts: 'Desserts', site: 'Commander en ligne' };
const tete = (t, note = '') => `<div class="tete"><h1>${h(t)}</h1>${note ? `<p>${h(note)}</p>` : ''}</div>`;
const fini = '<span class="fin">Épuisé</span>';
const uni = a => a.formats.every(f => f.prix === a.formats[0].prix);
const tarifs = a => a.epuise ? fini : uni(a) ? euro(a.formats[0].prix) : a.formats.map(f => `<span class="f"><i>${h(f.nom)}</i>${euro(f.prix)}</span>`).join('');
const communs = l => l[0].filter(i => l.every(m => m.includes(i)));
const texte = a => a.formats.length > 1 && uni(a) ? communs(a.formats.map(f => f.desc.split(', '))).join(', ') || a.formats.map(f => f.nom).join(', ') : a.formats[0].desc;
const carte = a => `<div class="carte${a.epuise ? ' epuise' : ''}"><img src="/img/${h(a.img)}.webp" alt=""><div><div class="nom"><h2>${h(a.nom)}</h2><p>${h(texte(a))}</p></div><div class="tarifs">${tarifs(a)}</div></div></div>`;
const ligne = a => `<div class="ligne${a.epuise ? ' epuise' : ''}"><img src="/img/${h(a.img)}.webp" alt=""><div><h2>${h(a.nom)}</h2><p>${h(texte(a))}</p></div>${tarifs(a)}</div>`;

const rendu = {
  grille: (c, n) => `${tete(c.court || c.nom, c.note)}<div class="grille g${n}">${c.articles.map(carte).join('')}</div>`,
  burgers: c => rendu.grille(c, 3), assiettes: c => rendu.grille(c, 3), desserts: c => rendu.grille(c, 2),
  sandwichs: c => { const m = Math.ceil(c.articles.length / 2); return `${tete(c.nom, c.note)}<div class="sand"><div class="col">${c.articles.slice(0, m).map(ligne).join('')}</div><div class="col">${c.articles.slice(m).map(ligne).join('')}<p class="compris">Frites et boisson comprises</p></div></div>`; },
  tacos: (c, x) => { const a = c.articles[0]; return `${tete(c.nom, c.note)}<div class="tac"><div class="gros"><img src="/img/hero-tacos.webp" alt=""></div><div class="trois">${a.formats.map(f => `<div><h2>${h(f.nom)}</h2><p>${h(f.desc)}</p>${a.epuise ? fini : euro(f.prix)}</div>`).join('')}</div><p class="viandes"><b>Viandes au choix</b> ${x.MENU.groupes.viandes.choix.map(v => h(v.nom)).join(', ')}</p></div>`; },
  pizzas: (c, x) => {
    const tout = c.articles.flatMap(g => g.liste), F = tout[0].formats, memes = tout.every(a => a.formats.length === F.length && a.formats.every((f, i) => f.prix === F[i].prix));
    return `${tete(c.nom)}<div class="haut">${memes ? F.map(f => `<span class="f"><i>${h(f.nom)}</i>${euro(f.prix)}</span>`).join('') : ''}${x.pizza ? '<strong class="offre">1 achetée, la 2<sup>e</sup> offerte</strong>' : ''}</div><div class="piz">${c.articles.map(g => {
      // Ce que toutes les pizzas du groupe ont en commun est écrit une fois, dans le titre.
      const l = g.liste.map(a => a.formats[0].desc.split(', ')), commun = communs(l);
      return `<div class="col"><h3>${h(commun.join(', '))}</h3>${g.liste.map((a, i) => `<div class="ligne${a.epuise ? ' epuise' : ''}"><div><h2>${h(a.nom)}</h2><p>${h(l[i].filter(z => !commun.includes(z)).join(', ') || 'la classique')}</p></div>${a.epuise ? fini : memes ? '' : a.formats.map(f => euro(f.prix)).join('')}</div>`).join('')}</div>`; }).join('')}</div>`;
  },
  site: (_, x) => `<div class="web"><div><h1>Commandez avec votre téléphone</h1><p class="adr">${h(x.domaine)}</p><ol><li>Scannez le code</li><li>Choisissez et commandez</li><li>Récupérez au comptoir</li></ol>${x.fid ? `<p class="pts">Avec un compte gratuit, ${x.fid.seuil} points = ${(x.fid.valeur / 100).toLocaleString('fr-FR')} € de remise</p>` : ''}</div><div class="qr"><img src="/qr.svg" alt=""></div></div>`
};

const CSS = `@font-face{font-family:Anton;src:url(/fonts/anton-latin-400-normal.woff2)}@font-face{font-family:Barlow;font-weight:600;src:url(/fonts/barlow-latin-600-normal.woff2)}@font-face{font-family:Barlow;font-weight:700;src:url(/fonts/barlow-latin-700-normal.woff2)}
html{font-size:1vw;font-size:min(1vw,1.7778vh);height:100%;background:#17130e;overflow:hidden;cursor:none}*{box-sizing:border-box;margin:0;padding:0;min-width:0;min-height:0}
body{position:absolute;left:50%;top:50%;width:100rem;height:56.25rem;margin:-28.125rem 0 0 -50rem;font:600 1.45rem/1.25 Barlow,Arial,sans-serif;color:#fff;overflow:hidden}
section{position:absolute;top:0;left:0;right:0;bottom:3.6rem;padding:2rem 2.6rem 1.4rem;display:flex;flex-direction:column;opacity:0;visibility:hidden;transition:opacity .7s,visibility .7s}section.on{opacity:1;visibility:visible}
h1,h2,h3,.px,.offre,.adr{font-family:Anton,Impact,sans-serif;font-weight:400;line-height:1.15}
.tete{display:flex;align-items:flex-end;justify-content:space-between;border-bottom:.35rem solid #ffcb05;padding-bottom:.8rem;margin-bottom:1.5rem;flex:none}.tete h1{font-size:5rem;color:#ffcb05}.tete p{font-size:1.75rem;text-align:right;margin-left:2rem;padding-bottom:.5rem}
.px{font-size:3rem;color:#ffcb05;white-space:nowrap}.px sup{font-size:.55em;vertical-align:.55em;line-height:0}.f{display:inline-block;margin-right:1.7rem;white-space:nowrap}.f:last-child{margin-right:0}.f i{font-style:normal;font-size:1.35rem;margin-right:.5rem}
.fin{background:#c8161d;padding:.3rem 1rem;border-radius:.4rem;font-weight:700;white-space:nowrap}.epuise h2,.epuise p,.epuise img{opacity:.4}
.grille{flex:1;display:grid;grid-gap:1.4rem}.g3{grid-template-columns:repeat(3,1fr);grid-auto-rows:1fr}.g2{grid-template-columns:repeat(2,1fr);grid-auto-rows:1fr}
.carte{background:#fff;color:#17130e;border-radius:1rem;overflow:hidden;display:flex;flex-direction:column}.carte{background:#e6e3db}.carte img{flex:1;width:100%;object-fit:contain}.carte>div{flex:none;padding:.4rem 1.2rem .6rem;background:#2a231a;color:#fff}.nom{display:flex;align-items:center;justify-content:space-between}.nom h2{flex:none;font-size:2.6rem}.nom p{font-size:1.3rem;line-height:1.15;color:#e9e0d0;text-align:right;margin-left:1rem}.g3 img{-webkit-mask-image:linear-gradient(90deg,transparent 24%,#000 29%,#000 71%,transparent 76%);mask-image:linear-gradient(90deg,transparent 24%,#000 29%,#000 71%,transparent 76%)}.g3 img[src*=hummer],.g3 img[src*=panini]{object-position:left;-webkit-mask-image:linear-gradient(90deg,#000 45%,transparent 51%);mask-image:linear-gradient(90deg,#000 45%,transparent 51%)}.g3 .tarifs{display:flex;justify-content:space-between;align-items:center;min-height:3.45rem}.g3 .f{margin:0}.g3 .f .px{font-size:2.4rem}.g3 .f i{font-size:1.2rem;margin-right:.3rem}.g2 .carte{flex-direction:row}.g2 .carte>div{width:19rem;display:flex;flex-direction:column;justify-content:center;padding:1.6rem}.g2 .nom{display:block}.g2 .nom h2{font-size:3.2rem}.g2 .nom p{text-align:left;margin:.3rem 0 0;font-size:1.6rem}.g2 .px{font-size:4.4rem}
.sand,.piz{flex:1;display:grid;grid-template-columns:1fr 1fr;grid-gap:0 4rem}.col{display:flex;flex-direction:column}
.ligne{display:flex;justify-content:space-between;align-items:center;border-bottom:.1rem solid #51483b}.ligne>*{flex:none}.ligne>div{flex:1;padding-right:1rem}.sand .ligne{height:6.75rem;flex:none}.ligne h2{font-size:2.5rem}.ligne p{color:#e9e0d0;font-size:1.4rem}.sand .ligne img{width:8.6rem;height:5.85rem;object-fit:cover;border-radius:.6rem;margin-right:1.3rem}.compris{flex:1;margin-top:.5rem;background:#ffcb05;color:#17130e;border-radius:.6rem;font:400 2.6rem/1 Anton,Impact,sans-serif;display:flex;align-items:center;justify-content:center}
.piz .ligne{flex:1}.piz .ligne>div{display:flex;align-items:center}.piz .ligne h2{flex:none;width:15rem;font-size:2.3rem;line-height:1.1}.piz .ligne p{font-size:1.55rem;line-height:1.1}.piz .px{font-size:2rem;margin-left:1rem}.piz h3{background:#ffcb05;color:#17130e;font:700 1.7rem/1.2 Barlow,Arial,sans-serif;padding:.45rem 1rem;border-radius:.4rem}
.haut{position:absolute;right:2.6rem;top:2.2rem;display:flex;align-items:center}.haut .px{font-size:4rem}.haut .f i{font-size:1.9rem}.offre{background:#c8161d;font-size:2.7rem;padding:.6rem 1.4rem .7rem;margin-left:2.2rem;border-radius:.6rem}.offre sup{font-size:.6em;line-height:0}
.tac{flex:1;display:flex;flex-direction:column}.gros{flex:1;background:#ffcb05;border-radius:1rem;display:flex;align-items:center;justify-content:center;padding:1rem}.gros img{max-width:100%;max-height:100%;width:58rem}.trois{flex:none;display:grid;grid-template-columns:repeat(3,1fr);grid-gap:1.4rem;margin:1.4rem 0}.trois>div{background:#2a231a;border-radius:1rem;text-align:center;padding:.8rem}.trois h2{font-size:3rem}.trois p{font-size:1.7rem}.trois .px{font-size:4.6rem}.viandes{flex:none;font-size:1.65rem;text-align:center}.viandes b{color:#ffcb05;margin-right:.6rem}
.web{flex:1;display:flex;align-items:center;justify-content:space-between;padding:0 3rem}.web h1{font-size:6rem;max-width:46rem}.adr{font-size:6.4rem;color:#ffcb05;margin:.6rem 0 1.6rem}.web ol{list-style-position:inside;font-size:2.4rem;line-height:1.55}.pts{display:inline-block;background:#c8161d;border-radius:.6rem;padding:.7rem 1.3rem;font-size:1.9rem;margin-top:1.8rem}.qr{flex:none;width:36rem;height:36rem;background:#fff;border:1rem solid #ffcb05;border-radius:1.6rem;padding:.6rem}.qr img{width:100%;height:100%;display:block}
footer{position:absolute;left:0;right:0;bottom:0;height:3.6rem;background:#ffcb05;color:#17130e;display:flex;align-items:center;justify-content:space-between;padding:0 2.6rem;font-size:1.3rem;font-weight:700}footer b{font:400 2rem/1 Anton,Impact,sans-serif}`;

function ecran({ config, MENU, offres, site }, demande = '', duree) {
  const vues = [...new Set(String(demande || '').split(',').filter(v => Object.hasOwn(VUES, v)))], s = Math.min(120, Math.max(5, Number(duree) || 15));
  const x = { MENU, pizza: offres.pizza, fid: offres.fidelite, domaine: site.replace(/^https?:\/\//, '') };
  const pages = (vues.length ? vues : Object.keys(VUES)).map(v => `<section>${rendu[v](MENU.categories.find(c => c.id === v), x)}</section>`).join('');
  return `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Menu ${h(config.nom)}</title><link rel="icon" href="/favicon.svg" type="image/svg+xml"><style>${CSS}</style></head><body>${pages}
<footer><b>${h(config.nom)}</b><span>${h(config.telephone)}</span><span>Prix TTC. Photos non contractuelles. Allergènes : demandez à l’équipe.</span></footer>
<script>(function(){var s=document.getElementsByTagName('section'),n=(parseInt(location.hash.slice(1),10)||0)%s.length,vu=null,t;
function voir(i){s[n].className='';n=(i+s.length)%s.length;s[n].className='on';clearTimeout(t);if(s.length>1)t=setTimeout(function(){voir(n+1)},${s * 1000})}voir(n);
document.onkeydown=function(e){if(e.keyCode===39)voir(n+1);if(e.keyCode===37)voir(n-1)};
document.onclick=function(){var d=document.documentElement,f=d.requestFullscreen||d.webkitRequestFullscreen;if(f)f.call(d);veille()};
function veille(){if(navigator.wakeLock)navigator.wakeLock.request('screen').then(null,function(){})}veille();document.addEventListener('visibilitychange',function(){if(!document.hidden)veille()});
// Chaque minute : si la carte a changé, l'écran se met à jour. Sans réseau, il garde la dernière version.
setInterval(function(){var x=new XMLHttpRequest();x.open('GET',location.pathname+location.search);x.onload=function(){if(x.status!==200)return;if(vu===null)vu=x.responseText;else if(vu!==x.responseText){location.hash=n;location.reload()}};x.send()},60000);
(function(){var x=new XMLHttpRequest();x.open('GET',location.pathname+location.search);x.onload=function(){if(x.status===200&&vu===null)vu=x.responseText};x.send()})()})()</script></body></html>`;
}
module.exports = { ecran, VUES };
