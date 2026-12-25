// Impression des tickets (imprimante 80 ou 58 mm). Utilisé par la cuisine, la prise de commande et la gestion.
(function () {
  const esc = s => String(s ?? '').replace(/[&<>"']/g, m => '&#' + m.charCodeAt(0) + ';'), euro = c => (c / 100).toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' });
  const lu = (k, d) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } };
  const quand = d => new Date(d).toLocaleString('fr-FR', { timeZone: 'Europe/Paris', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  const tete = c => `<div class="t-num">N° ${c.numero}</div><div class="t-mode">${{ place: 'SUR PLACE', livraison: 'LIVRAISON' }[c.mode] || 'À EMPORTER'}</div>${c.heure ? `<div class="t-mode">Pour ${esc(c.heure)}</div>` : ''}${c.adresse ? `<div class="t-adr">${esc(c.nom)}<br>${esc(c.adresse.rue)}<br>${esc(c.adresse.cp)} ${esc(c.adresse.ville)}${c.adresse.infos ? '<br>' + esc(c.adresse.infos) : ''}<br>${esc(c.telephone)}</div>` : ''}<div class="t-c">${quand(c.payeeLe || c.creee)}</div>`;
  const cuisine = c => `<section class="t-cuisine">${tete(c)}<div class="t-c">${esc(c.nom)}</div>${c.lignes.map(l => `<div class="t-l"><b>${l.qte} x ${esc(l.nom)}</b>${l.details.map(d => `<div>${esc(d)}</div>`).join('')}</div>`).join('')}${c.note ? `<div class="t-note">${esc(c.note)}</div>` : ''}</section>`;
  const client = c => `<section><div class="t-nom">${esc(SITE.nom)}</div><div class="t-c">${esc(SITE.adresse)}<br>${esc(SITE.telephone)}</div>${tete(c)}${c.lignes.map(l => `<div class="t-l"><div class="t-p"><b>${l.qte} x ${esc(l.nom)}</b><span>${euro(l.total)}</span></div>${l.details.map(d => `<div>${esc(d)}</div>`).join('')}</div>`).join('')}${(c.remises || []).map(r => `<div class="t-p t-l"><span>${esc(r.nom)}</span><span>-${euro(r.montant)}</span></div>`).join('')}${c.frais ? `<div class="t-p t-l"><span>Livraison</span><span>${euro(c.frais)}</span></div>` : ''}<div class="t-p t-total"><b>TOTAL</b><b>${euro(c.total)}</b></div><div class="t-c">${c.paye ? 'Payée en ligne' : 'À régler au comptoir' + (c.moyen ? ' : ' + esc(c.moyen.toLowerCase()) : '')}<br>Bon de commande, ne vaut pas ticket de caisse.<br>Merci et bon appétit !</div></section>`;
  const style = document.createElement('style');
  style.textContent = `#ticket{display:none}@media print{@page{margin:0}html,body{background:#fff!important;display:block!important;min-height:0!important}body>*:not(#ticket){display:none!important}
#ticket{display:block;width:72mm;padding:2mm 3mm;color:#000;font:13px/1.35 Arial,sans-serif}#ticket.p58{width:50mm;padding:2mm 1mm;font-size:12px}#ticket section{break-after:page;padding-bottom:6mm}#ticket section:last-child{break-after:auto}
.t-adr{border:2px solid #000;padding:2mm;margin:2mm 0;font-size:17px;font-weight:700;overflow-wrap:anywhere}.t-nom{font-size:22px;font-weight:700;text-align:center}.t-c{text-align:center;margin:1mm 0}.t-num{font-size:30px;font-weight:700;text-align:center;line-height:1.2}.t-mode{font-size:17px;font-weight:700;text-align:center}.t-l{border-top:1px dashed #000;padding:1.5mm 0;break-inside:avoid}.t-p{display:flex;justify-content:space-between;gap:3mm}.t-p span{white-space:nowrap}.t-total{border-top:2px solid #000;font-size:18px;padding:1.5mm 0}.t-cuisine .t-l{font-size:15px}.t-cuisine .t-l b{font-size:19px}.t-note{border:2px solid #000;padding:1.5mm;font-size:16px;font-weight:700}}`;
  document.head.append(style);
  // types : liste parmi 'client' et 'cuisine'. Chaque ticket sort sur sa propre page.
  window.TICKET = {
    lu, garder: (k, v) => { try { localStorage.setItem(k, v); } catch {} },
    imprimer(commandes, types) {
      let t = document.getElementById('ticket'); if (!t) { t = document.createElement('div'); t.id = 'ticket'; document.body.append(t); }
      t.className = lu('papier', '80') === '58' ? 'p58' : '';
      t.innerHTML = [].concat(commandes).flatMap(c => types.map(x => x === 'client' ? client(c) : cuisine(c))).join('');
      if (t.innerHTML) window.print();
    }
  };
})();
