'use strict';
/* ui/quick.js: Quick Access (favourite toolbar commands, on their own Quick Access ribbon tab) and hiding ribbon tabs you don't use */

let qaIds, qaGrp, qaMenu, ribHide;

const qaLabel = id => { const b = $(id); return (b?.querySelector('span')?.textContent || b?.title || id).trim(); };

function qaRender() {
  if (!qaGrp) return;
  const ids = qaIds.filter(id => $(id));
  qaGrp.querySelector('.tbs').innerHTML = ids.length ? '' : '<span class="mute qanote">Right-click any toolbar button and pick Add to Quick Access, or press ☆ in Ctrl+K.</span>';
  if (ids.length) qaGrp.querySelector('.tbs').innerHTML = ids.map(id => { const b = $(id); return '<button class="tb" type="button" data-qa="' + esc(id) + '" title="' + esc(b.title || qaLabel(id)) + '">' + b.innerHTML + '</button>'; }).join('');
  qaGrp.querySelectorAll('.tbs [id]').forEach(n => n.removeAttribute('id'));   // copied inner markup must not repeat ids
  qaSync();
}

/* the copies follow their command's on / disabled state */
function qaSync() { if (!qaGrp || qaGrp.hidden) return; for (const c of qaGrp.querySelectorAll('[data-qa]')) { const b = $(c.dataset.qa); if (!b) continue; c.classList.toggle('on', b.classList.contains('on')); c.disabled = b.disabled; } }

function qaToggle(id, on = !qaIds.includes(id)) {
  qaIds = qaIds.filter(x => x !== id); if (on) qaIds.push(id);
  store.set('qa', qaIds); qaRender(); toast(on ? qaLabel(id) + ' added to Quick Access' : qaLabel(id) + ' removed from Quick Access');
}

/* ribbon tabs you chose to hide (Home and All tools always stay) */
function ribHideApply() {
  for (const b of ribEl.querySelectorAll('[data-rib-t]')) { const k = b.dataset.ribT; b.hidden = k !== 'home' && k !== 'all' && k !== ribTab && ribHide.includes(k); }
}

function ribRows() {
  return sRow('Ribbon tabs', '<div class="uigrid">' + RIB.filter(([k]) => k !== 'home' && k !== 'all').map(([k, l]) => '<label class="chk"><input type="checkbox" data-ribshow="' + k + '"' + (ribHide.includes(k) ? '' : ' checked') + '> ' + esc(l) + '</label>').join('') + '</div>', 'Untick the tabs you don\'t use. Their commands stay in All tools and Ctrl+K.') +
    sRow('Quick Access', qaIds.length ? '<span class="mute">' + qaIds.filter(id => $(id)).map(qaLabel).map(esc).join(', ') + '</span> <button data-qaclear>Clear</button>' : '<span class="mute">Empty</span>', 'Right-click any toolbar button, or use Ctrl+K and press the ☆, to add it. Quick Access shows on every tab.');
}

function wire_ui_quick() {
  qaIds = store.get('qa', []); if (!Array.isArray(qaIds)) qaIds = [];
  ribHide = store.get('ribHide', []); if (!Array.isArray(ribHide)) ribHide = [];
  const tools = barEl.querySelector('.tools');
  /* Quick Access is a ribbon tab of its own (Ahmed, 18 Dec): no space kept for it on the other tabs */
  if (!RIB.some(r => r[0] === 'qa')) RIB.push(['qa', 'Quick Access']);
  qaGrp = document.createElement('div'); qaGrp.className = 'tgp qagrp'; qaGrp.dataset.rib = 'qa';
  qaGrp.innerHTML = '<div class="tbs"></div><small>Your tools</small>';
  tools.appendChild(qaGrp);
  qaGrp.addEventListener('click', e => { const c = e.target.closest('[data-qa]'); if (c) $(c.dataset.qa)?.click(); });
  qaMenu = popNew('qamenu');
  barEl.addEventListener('contextmenu', e => {
    const b = e.target.closest('.tb[id], [data-qa]'); if (!b) return; e.preventDefault();
    const id = b.dataset.qa || b.id, on = qaIds.includes(id);
    qaMenu.innerHTML = '<h4>' + esc(qaLabel(id)) + '</h4><button data-qam="' + esc(id) + '">' + (on ? '★ Remove from Quick Access' : '☆ Add to Quick Access') + '</button>';
    popAt(qaMenu, e.clientX, e.clientY + 4);
  });
  qaMenu.addEventListener('click', e => { const b = e.target.closest('[data-qam]'); if (!b) return; popClose(qaMenu); qaToggle(b.dataset.qam); });
  setDlg.addEventListener('change', e => { const k = e.target.dataset?.ribshow; if (!k) return; ribHide = ribHide.filter(x => x !== k); if (!e.target.checked) ribHide.push(k); store.set('ribHide', ribHide); ribHideApply(); });
  setDlg.addEventListener('click', e => { if (e.target.closest('[data-qaclear]')) { qaIds = []; store.set('qa', qaIds); qaRender(); renderSet(); } });
  new MutationObserver(ribHideApply).observe(ribEl, {childList: true}); ribHideApply();
  qaRender(); setTimeout(qaRender, 1500);   // some commands are added by tools after start-up
  setRib(ribTab, true);
  setInterval(qaSync, 500);
}
