'use strict';
// Menu animé pour les 4 télévisions du restaurant : /ecran1 à /ecran4. /ecran sert à choisir.
// Une grande photo change toutes les 7 secondes ; la liste des prix reste toujours visible.
// Script simple exprès : il doit marcher aussi sur les vieux navigateurs de télévision.
const h = s => String(s ?? '').replace(/[&<>"]/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[m]);
const euro = c => { const [a, b] = (c / 100).toFixed(2).split('.'); return `<b class="px">${a}<sup>,${b} €</sup></b>`; };
const ECRANS = { 1: 'Burgers et tacos', 2: 'Sandwichs', 3: 'Pizzas', 4: 'Assiettes, snacks et desserts' };
// Taille des photos sans fond, dans public/ecran.
const TAILLES = {'4x4':[1150,409],assiette:[1150,606],boursin:[1150,531],brownie:[1010,459],cheese:[1120,1063],chicken:[1150,758],country:[1150,882],croque:[1150,757],daim:[1027,465],escalope:[1150,561],farmer:[1150,429],fish:[1150,836],hummer:[1150,1056],kebab:[1150,557],magnum:[771,592],mega:[1150,900],mixte:[1150,512],must:[1150,412],nuggets:[626,382],panini:[1150,754],radical:[1150,410],salade:[1150,759],steak:[1150,415],tacos:[1150,373],tiramisu:[1125,399],tremblay:[1150,435],'triple-steak':[1150,431],wings:[477,430]};
const COUPEES = ['hummer', 'panini']; // photos coupées à gauche : posées contre le bord de l'écran
const VIANDES = { 'Chicken curry': 'curry', Nuggets: 'nuggets', 'Chicken tandoori': 'tandoori', Kebab: 'kebab', 'Steak haché': 'steak', Merguez: 'merguez', 'Cordon bleu': 'cordon', Tenders: 'tenders', 'Poulet pané': 'pane', Escalope: 'escalope' };
const mini = a => a.img ? `<span class="mini"><img src="/ecran/${h(a.img)}.webp" alt=""></span>` : '';
const fini = '<span class="fin">Épuisé</span>';
const uni = a => a.formats.every(f => f.prix === a.formats[0].prix);
const tarifs = a => a.epuise ? fini : uni(a) ? euro(a.formats[0].prix) : a.formats.map(f => `<span class="f"><i>${h(f.nom)}</i>${euro(f.prix)}</span>`).join('');
const communs = l => l[0].filter(i => l.every(m => m.includes(i)));
const texte = a => a.formats.length > 1 && uni(a) ? communs(a.formats.map(f => f.desc.split(', '))).join(', ') || a.formats.map(f => f.nom).join(', ') : a.formats[0].desc;
const titre = (t, note = '') => `<div class="tete"><h1>${h(t)}</h1>${note ? `<p>${h(note)}</p>` : ''}</div>`;
const ligne = a => `<div class="ligne${a.epuise ? ' epuise' : ''}" data-l="${h(a.id)}">${mini(a)}<div class="quoi"><h2>${h(a.nom)}</h2><p>${h(texte(a))}</p></div><div class="prix">${tarifs(a)}</div></div>`;
const liste = l => `<div class="liste" style="flex:${l.length} 1 0">${l.map(ligne).join('')}</div>`;
function vedette(a) {
  const [w, z] = TAILLES[a.img] || [960, 720], coupee = COUPEES.includes(a.img);
  const large = Math.min(coupee ? 36 : 40, 29.5 * w / z, w * 1.2 / 19.2); // jamais agrandie au point d'être floue
  return `<div class="v${coupee ? ' coupee' : ''}" data-v="${h(a.id)}"><div class="photo"><div class="bouge" style="width:${large.toFixed(1)}rem"><img src="/ecran/${h(a.img)}.webp" alt=""></div></div><div class="legende"><h2>${h(a.nom)}</h2><p>${h(texte(a))}</p><div class="prix">${tarifs(a)}</div></div></div>`;
}
const qr = x => `<div class="v" data-v="qr"><div class="photo"><div class="qr"><img src="/qr.svg" alt=""></div></div><div class="legende"><h2>${h(x.domaine)}</h2><p>Scannez, commandez, récupérez au comptoir</p>${x.fid ? `<p class="pts">Compte gratuit : ${x.fid.seuil} points = ${(x.fid.valeur / 100).toLocaleString('fr-FR')} € de remise</p>` : ''}</div></div>`;
const scene = v => `<div class="scene"><div class="rayons"></div><div class="noir"></div>${v}</div>`;

const rendu = {
  1: (R, x) => { const t = R.tacos.articles[0]; return scene([...R.burgers.articles, t].filter(a => !a.epuise).map(vedette).join('')) + `<div class="cote">${titre('Burgers', R.burgers.note)}${liste(R.burgers.articles)}${titre('Tacos', 'Frites et boisson comprises, viandes au choix')}<div class="trois${t.epuise ? ' epuise' : ''}" data-l="${h(t.id)}">${t.formats.map(f => `<div><h2>${h(f.nom)}</h2><p>${h(f.desc)}</p>${t.epuise ? fini : euro(f.prix)}</div>`).join('')}</div><div class="viandes">${x.MENU.groupes.viandes.choix.map(v => `<span${v.epuise ? ' class="epuise"' : ''}>${Object.hasOwn(VIANDES, v.nom) ? `<img src="/ecran/v-${VIANDES[v.nom]}.webp" alt="">` : ''}<p>${h(v.nom)}</p></span>`).join('')}</div></div>`; },
  2: R => scene(R.sandwichs.articles.filter(a => !a.epuise).map(vedette).join('')) + `<div class="cote serre">${titre('Sandwichs', 'Pain maison ou tortilla, frites et boisson comprises')}${liste(R.sandwichs.articles)}</div>`,
  3: (R, x) => {
    const tout = R.pizzas.articles.flatMap(g => g.liste), F = tout[0].formats, memes = tout.every(a => a.formats.length === F.length && a.formats.every((f, i) => f.prix === F[i].prix));
    return `<div class="cote pizzas">${titre('Pizzas', memes ? '' : 'Prix ' + F.map(f => f.nom).join(' / '))}<div class="deux">${R.pizzas.articles.map(g => {
      // Ce que toutes les pizzas du groupe ont en commun est écrit une fois, dans le titre.
      const l = g.liste.map(a => a.formats[0].desc.split(', ')), commun = communs(l);
      return `<div class="col"><h3>${h(commun.join(', '))}</h3>${g.liste.map((a, i) => `<div class="ligne${a.epuise ? ' epuise' : ''}" data-l="${h(a.id)}"><img class="ronde" src="/ecran/${h(g.photo)}.webp" alt=""><div class="quoi"><h2>${h(a.nom)}</h2><p>${h(l[i].filter(z => !commun.includes(z)).join(', ') || 'La classique')}</p></div><div class="prix">${a.epuise ? fini : memes ? '' : a.formats.map(f => euro(f.prix)).join('')}</div></div>`).join('')}</div>`; }).join('')}</div></div>
      <div class="scene droite"><div class="rayons"></div><div class="noir"></div>${R.pizzas.articles.map(g => `<div class="v"><div class="grande"><img src="/ecran/${h(g.photo)}.webp" alt=""></div></div>`).join('')}<div class="bas">${memes ? F.map(f => `<div><i>${h(f.nom)}</i>${euro(f.prix)}</div>`).join('') : ''}</div>${x.pizza ? '<div class="offre"><b>1 achetée</b><b>la 2<sup>e</sup> offerte</b></div>' : ''}</div>`;
  },
  4: (R, x) => scene([...R.assiettes.articles, ...R.desserts.articles].filter(a => !a.epuise).map(vedette).join('') + qr(x)) + `<div class="cote">${titre('Assiettes et snacks', 'Avec frites et boisson, sauf salade')}${liste(R.assiettes.articles)}${titre('Desserts')}<div class="desserts" style="flex:2 1 0">${liste(R.desserts.articles)}</div></div>`
};

const CSS = `@font-face{font-family:Anton;src:url(/fonts/anton-latin-400-normal.woff2)}@font-face{font-family:Barlow;font-weight:600;src:url(/fonts/barlow-latin-600-normal.woff2)}@font-face{font-family:Barlow;font-weight:700;src:url(/fonts/barlow-latin-700-normal.woff2)}
html{font-size:1vw;font-size:min(1vw,1.7778vh);height:100%;background:#17130e;overflow:hidden}*{box-sizing:border-box;margin:0;padding:0;min-width:0;min-height:0}
body{position:absolute;left:50%;top:50%;width:100rem;height:56.25rem;margin:-28.125rem 0 0 -50rem;font:600 1.4rem/1.2 Barlow,Arial,sans-serif;color:#fff;background:#17130e;overflow:hidden;cursor:none}
h1,h2,.px,.offre{font-family:Anton,Impact,sans-serif;font-weight:400;line-height:1.15}i{font-style:normal}
.scene{position:absolute;left:0;top:0;bottom:2.6rem;width:43rem;background:#ffcb05;overflow:hidden}.scene.droite{left:auto;right:0;width:37rem}
.rayons{position:absolute;left:50%;top:18rem;width:90rem;height:90rem;margin:-45rem 0 0 -45rem;border-radius:50%;background:repeating-conic-gradient(#ffdc52 0 10deg,transparent 10deg 20deg);animation:tourne 90s linear infinite}
.noir{position:absolute;left:0;right:0;bottom:0;height:20.5rem;background:#17130e;border-top:0;-webkit-clip-path:polygon(0 24%,100% 0,100% 100%,0 100%);clip-path:polygon(0 24%,100% 0,100% 100%,0 100%)}
.v{position:absolute;left:0;top:0;right:0;bottom:0;opacity:0;transition:opacity .6s}.v.on{opacity:1}
.photo{position:absolute;left:0;right:0;top:1.5rem;height:35rem;display:flex;align-items:center;justify-content:center}.coupee .photo{justify-content:flex-start}
.bouge{position:relative;flex:none}.bouge img{display:block;width:100%}.bouge:after{content:"";position:absolute;z-index:-1;left:6%;right:6%;bottom:-6%;height:16%;background:radial-gradient(closest-side,#0009,transparent)}.v.on .bouge{animation:entre .9s cubic-bezier(.2,1.2,.4,1) both,flotte 6s 1s ease-in-out infinite alternate}.coupee .bouge{transform-origin:0 50%}.coupee.on .bouge{animation:glisse .9s cubic-bezier(.2,.9,.3,1) both,respire 6s 1s ease-in-out infinite alternate}
.legende{position:absolute;left:2.4rem;right:1.6rem;bottom:1.1rem}.legende h2{font-size:4.3rem}.legende p{font-size:1.65rem;color:#e9e0d0;margin:.1rem 0 .3rem}.v.on .legende{animation:monte .7s .2s both}.legende .px{font-size:4rem}.legende .f{margin-right:1.8rem}.legende .f .px{font-size:3.2rem}
.px{color:#ffcb05;white-space:nowrap}.px sup{font-size:.55em;vertical-align:.55em;line-height:0}.f{display:inline-block;white-space:nowrap}.f i{font-size:1.25rem;margin-right:.4rem}
.fin{background:#c8161d;padding:.3rem 1rem;border-radius:.4rem;font-weight:700;white-space:nowrap}.epuise h2,.epuise p{opacity:.45}
.cote{position:absolute;left:43rem;right:0;top:0;bottom:2.6rem;padding:1.2rem 2rem 1rem 2rem;display:flex;flex-direction:column}.cote.pizzas{left:0;right:37rem}
.tete{flex:none;display:flex;align-items:flex-end;justify-content:space-between;border-bottom:.3rem solid #ffcb05;padding-bottom:.3rem;margin-bottom:.5rem}.tete h1{flex:none;font-size:4rem;color:#ffcb05}.tete p{font-size:1.45rem;text-align:right;margin-left:1.5rem;padding-bottom:.6rem}
.liste{display:flex;flex-direction:column}.ligne{flex:1;display:flex;align-items:center;justify-content:space-between;padding:0 .9rem;border-radius:.6rem;border-bottom:.1rem solid #41392e;transition:background-color .5s,color .5s}.quoi{flex:1;padding-right:1rem}.mini{flex:none;width:6.6rem;height:88%;margin-right:1.1rem;background:#ffcb05;border-radius:.6rem;padding:.25rem .3rem;transition:background-color .5s}.mini img{display:block;width:100%;height:100%;object-fit:contain}.vu .mini{background:#fff}.epuise .mini{opacity:.4}.ligne h2{font-size:2.3rem;line-height:1.12}.ligne p{font-size:1.3rem;line-height:1.1;color:#e9e0d0}.ligne .prix{flex:none;display:flex}.ligne .px{font-size:2.9rem}.ligne .f{display:block;width:8.1rem;text-align:right}.ligne .f i{display:block;font-size:1.2rem;line-height:1;margin:0}.ligne .f .px{display:block;font-size:2.4rem;line-height:1.1}
.serre .ligne h2{font-size:2.1rem;line-height:1.1}.serre .ligne p{font-size:1.25rem}
.vu,.trois.vu>div{background:#ffcb05;color:#17130e}.vu p,.vu .px{color:#17130e!important}
.trois{flex:none;display:grid;grid-template-columns:repeat(3,1fr);grid-gap:1rem;border-radius:.6rem}.trois.vu{background:none}.trois>div{background:#2a231a;border-radius:.6rem;display:grid;grid-template-columns:1fr auto;padding:.3rem 1rem;align-items:center;transition:background-color .5s,color .5s}.trois h2{font-size:2rem}.trois p{font-size:1.25rem;grid-row:2;color:#e9e0d0}.trois .px,.trois .fin{grid-column:2;grid-row:1/3;font-size:2.7rem}.trois .fin{font-size:1.2rem}.viandes{flex:none;display:flex;justify-content:space-between;padding-top:.6rem}.viandes span{flex:1;text-align:center}.viandes img{display:block;margin:0 auto .2rem;width:4.7rem;height:2.9rem;object-fit:contain}.viandes p{font-size:1.05rem;line-height:1.05;padding:0 .1rem}
.desserts .liste{height:100%;display:grid;grid-template-columns:1fr 1fr;grid-gap:0 1.5rem}
.deux{flex:1;display:grid;grid-template-columns:1fr 1fr;grid-gap:0 1.6rem}.col{display:flex;flex-direction:column}.col h3{flex:none;background:#2a231a;color:#ffcb05;font:700 1.45rem/1.2 Barlow,Arial,sans-serif;padding:.4rem .8rem;border-radius:.4rem}.pizzas .ligne{padding:0 .6rem}.pizzas .ligne h2{font-size:2.05rem;line-height:1.1}.pizzas .ligne p{font-size:1.2rem;white-space:nowrap;letter-spacing:-.01em}.pizzas .quoi{padding-right:0}.pizzas .px{font-size:1.9rem;margin-left:.7rem}
.grande{position:absolute;left:2.5rem;top:1rem;width:32rem}.v.on .grande{animation:roule 1.1s cubic-bezier(.2,.9,.3,1) both}.grande img{display:block;width:100%}.v.on .grande img{animation:tourne 60s linear infinite}.ronde{flex:none;width:3.7rem;height:3.7rem;margin-right:.7rem}.epuise .ronde{opacity:.4}.bas{position:absolute;left:0;right:0;bottom:1.6rem;display:flex;justify-content:space-around;text-align:center}.bas i{display:block;font-size:2.2rem;font-weight:700}.bas .px{font-size:6rem}
.offre{position:absolute;left:2.5rem;right:2.5rem;top:27.3rem;background:#c8161d;border:.5rem solid #fff;border-radius:1rem;padding:.9rem;text-align:center;font-size:4.1rem;animation:bat 2.4s ease-in-out infinite}.offre b{display:block;font-weight:400}.offre b+b{color:#ffcb05}.offre sup{font-size:.6em;line-height:0}
.qr{width:28rem;height:28rem;background:#fff;border-radius:1.4rem;padding:.4rem}.qr img{display:block;width:100%;height:100%}.legende .pts{display:inline-block;background:#c8161d;color:#fff;border-radius:.5rem;padding:.4rem 1rem;margin-top:.5rem}
footer{position:absolute;z-index:2;left:0;right:0;bottom:0;height:2.6rem;background:#ffcb05;color:#17130e;display:flex;align-items:center;justify-content:space-between;padding:0 2rem;font-size:1.15rem;font-weight:700}footer b{font:400 1.6rem/1 Anton,Impact,sans-serif}
.choix{position:absolute;left:0;right:0;top:0;bottom:2.6rem;display:grid;grid-template-columns:1fr 1fr;grid-gap:2rem;padding:3rem;cursor:pointer}.choix a{background:#2a231a;color:#fff;text-decoration:none;border-radius:1rem;border:.4rem solid transparent;display:flex;flex-direction:column;align-items:center;justify-content:center;font-size:2.6rem;text-align:center;outline:0}.choix a:focus,.choix a:hover{border-color:#ffcb05}.choix b{font:400 7rem/1.2 Anton,Impact,sans-serif;color:#ffcb05}
@keyframes tourne{to{transform:rotate(360deg)}}@keyframes entre{from{transform:translateX(-30rem) scale(.6) rotate(-8deg)}to{transform:none}}@keyframes flotte{from{transform:none}to{transform:translateY(-1.1rem) scale(1.05) rotate(1.5deg)}}@keyframes glisse{from{transform:translateX(-36rem)}to{transform:none}}@keyframes respire{from{transform:none}to{transform:scale(1.05)}}@keyframes monte{from{transform:translateY(4rem);opacity:0}to{transform:none;opacity:1}}@keyframes roule{from{transform:translateX(38rem) rotate(200deg)}to{transform:none}}@keyframes bat{0%,60%,100%{transform:none}30%{transform:scale(1.045)}}`;

const debut = (config, t) => `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${h(t)}, ${h(config.nom)}</title><link rel="icon" href="/favicon.svg" type="image/svg+xml"><style>${CSS}</style></head><body>`;
const pied = (config, site) => `<footer><b>${h(config.nom)}</b><span>${h(config.telephone)}</span><span>Prix TTC. Photos non contractuelles. Allergènes : demandez à l’équipe ou voir ${h(site.replace(/^https?:\/\//, ''))}/allergenes</span></footer>`;

function ecran(n, { config, MENU, offres, site }) {
  if (!Object.hasOwn(ECRANS, n)) return `${debut(config, 'Écrans menu')}<nav class="choix">${Object.entries(ECRANS).map(([k, t]) => `<a href="/ecran${k}"><b>Écran ${k}</b>${h(t)}</a>`).join('')}</nav>${pied(config, site)}</body></html>`;
  const R = Object.fromEntries(MENU.categories.map(c => [c.id, c]));
  return `${debut(config, 'Écran ' + n)}${rendu[n](R, { MENU, pizza: offres.pizza, fid: offres.fidelite, domaine: site.replace(/^https?:\/\//, '') })}${pied(config, site)}
<script>(function(){var v=document.querySelectorAll('.v'),l=document.querySelectorAll('[data-l]'),n=(parseInt(location.hash.slice(1),10)||0)%(v.length||1),vu=null,t,i;
function voir(k){if(!v.length)return;v[n].className=v[n].className.replace(' on','');n=(k+v.length)%v.length;v[n].className+=' on';for(i=0;i<l.length;i++)l[i].className=l[i].className.replace(' vu','')+(l[i].getAttribute('data-l')===v[n].getAttribute('data-v')?' vu':'');clearTimeout(t);if(v.length>1)t=setTimeout(function(){voir(n+1)},7000)}voir(n);
document.onkeydown=function(e){if(e.keyCode===39)voir(n+1);if(e.keyCode===37)voir(n-1);if(e.keyCode===13)plein()};document.onclick=plein;
function plein(){var d=document.documentElement,f=d.requestFullscreen||d.webkitRequestFullscreen,p=f&&f.call(d);if(p&&p.then)p.then(null,function(){});veille()}
function veille(){if(navigator.wakeLock)navigator.wakeLock.request('screen').then(null,function(){})}veille();document.addEventListener('visibilitychange',function(){if(!document.hidden)veille()});
// Chaque minute : si la carte a changé, l'écran se met à jour. Sans réseau, il garde la dernière version.
function lire(){var x=new XMLHttpRequest();x.open('GET',location.pathname);x.onload=function(){if(x.status!==200)return;if(vu===null)vu=x.responseText;else if(vu!==x.responseText){location.hash=n;location.reload()}};x.send()}lire();setInterval(lire,60000)})()</script></body></html>`;
}
module.exports = { ecran, ECRANS };
