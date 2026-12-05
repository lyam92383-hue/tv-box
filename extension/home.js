/* TV Box — logique du lanceur. */
(function () {
  const $ = s => document.querySelector(s);
  const EXT = typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.id;
  const KEY = 'tvbox.state.v1';
  const PALETTE = ['#ff375f', '#ff9f0a', '#30d158', '#64d2ff', '#5e5ce6', '#bf5af2', '#ff453a', '#0a84ff'];

  // ---------- État persistant ----------
  function load() {
    try { return Object.assign({ order: [], hidden: [], custom: [] }, JSON.parse(localStorage.getItem(KEY) || '{}')); }
    catch (e) { return { order: [], hidden: [], custom: [] }; }
  }
  const store = load();
  const save = () => localStorage.setItem(KEY, JSON.stringify(store));

  function esc(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

  function customApp(c) {
    return {
      id: c.id, name: c.name, url: c.url, custom: true,
      tagline: c.url.replace(/^https?:\/\//, '').replace(/\/$/, ''),
      bg: `linear-gradient(135deg, ${c.color} 0%, ${shade(c.color)} 100%)`, accent: c.color, hero: ['#08080c', c.color],
      face: `<div class="face-custom"><div class="letter">${esc(c.name.trim()[0] || '?').toUpperCase()}</div><span>${esc(c.name)}</span></div>`
    };
  }
  function shade(hex) {
    const n = parseInt(hex.slice(1), 16);
    const f = v => Math.max(0, Math.round(v * 0.45));
    return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
  }
  const ADD = {
    id: '__add', name: 'Ajouter une app', tagline: 'Ajoute n’importe quel site : il s’ouvrira en plein écran et se pilotera à la manette.',
    bg: 'transparent', accent: '#8e8e93', hero: ['#0a0a0e', '#3a3a44'],
    face: `<div class="face-add"><div class="plus">+</div><span>Ajouter</span></div>`
  };

  let apps = [];
  function rebuild() {
    const all = [...window.TV_APPS, ...store.custom.map(customApp)];
    const byId = Object.fromEntries(all.map(a => [a.id, a]));
    const ordered = store.order.filter(id => byId[id]);
    for (const a of all) if (!ordered.includes(a.id)) ordered.push(a.id);
    store.order = ordered;
    apps = ordered.filter(id => !store.hidden.includes(id)).map(id => byId[id]);
    apps.push(ADD);
  }

  // ---------- Rendu ----------
  const grid = $('#grid');
  function renderGrid() {
    grid.innerHTML = apps.map((a, i) => `
      <div class="tile-wrap" data-i="${i}" style="--i:${i};--tile-accent:${a.accent}">
        <div class="tile fx-beam" style="background:${a.bg}">
          <div class="face">${a.face}</div>
          <div class="shine"></div><div class="glare"></div><div class="edge"></div>
        </div>
        <div class="tile-label">${esc(a.name)}</div>
      </div>`).join('');
    grid.querySelectorAll('.tile-wrap').forEach(w => {
      const i = +w.dataset.i;
      w.addEventListener('mouseenter', () => { if (!moving) setFocus({ zone: 'grid', i }, true); });
      w.addEventListener('mousemove', e => tiltFromMouse(w, e));
      w.addEventListener('mouseleave', () => resetTilt(w));
      w.addEventListener('click', () => { setFocus({ zone: 'grid', i }, true); activate(); });
    });
    applyFocus();
  }

  let heroToggle = false;
  let heroId = null;
  function renderHero(app) {
    if (!app || app.id === heroId) return;
    heroId = app.id;
    document.documentElement.style.setProperty('--accent', app.accent);
    if (aur) aur.setColors([app.hero[0], app.accent, app.hero[1]]);
    const art = $('.hero-art');
    const layer = document.createElement('div');
    layer.className = 'hero-layer';
    const [c0, c1] = app.hero;
    layer.style.background = aur
      ? `radial-gradient(ellipse at 78% 30%, ${c1}55 0%, ${c1}00 55%)`
      : `radial-gradient(ellipse at 78% 30%, ${c1}cc 0%, ${c1}00 58%), radial-gradient(ellipse at 15% -10%, ${c1}66 0%, ${c1}00 45%), ${c0}`;
    layer.innerHTML = `<div class="ghost">${app.face}</div><div class="sweep"></div>`;
    art.appendChild(layer);
    requestAnimationFrame(() => requestAnimationFrame(() => layer.classList.add('on')));
    [...art.children].slice(0, -1).forEach(old => { old.classList.remove('on'); setTimeout(() => old.remove(), 800); });

    const text = $('.hero-text');
    text.classList.add('swap');
    clearTimeout(renderHero.t);
    renderHero.t = setTimeout(() => {
      $('.hero-kicker').textContent = app.id === '__add' ? 'Personnaliser' : (app.custom ? 'Mon app' : 'À la une');
      $('.hero-logo').innerHTML = app.id === '__add'
        ? `<div style="font-size:4rem;font-weight:700;letter-spacing:-.03em">Ajouter une app</div>`
        : app.face;
      const logo = $('.hero-logo');
      logo.classList.remove('pop', 'plain'); void logo.offsetWidth;
      logo.classList.add('pop');
      if (app.id === '__add') logo.classList.add('plain');
      TVFX.blurText($('.hero-tag'), app.tagline, { delay: 28, start: 120 });
      renderCta();
      text.classList.remove('swap');
    }, 180);
  }
  function renderCta() {
    const app = apps[focus.i];
    if (!app) return;
    const g = TVPad.glyph;
    $('.hero-cta').innerHTML = app.id === '__add'
      ? `<span class="pill primary">${g('A')} Ajouter</span>`
      : `<span class="pill primary">${g('A')} Ouvrir ${esc(app.name)}</span><span class="pill">${g('START')} Options</span>`;
  }

  function renderHints() {
    const g = TVPad.glyph;
    const pad = TVPad.lastInput === 'pad' && TVPad.kind;
    let status;
    if (padName) status = `<span class="pad-ico">${TVFX.ICONS.pad}</span> ${esc(padName)}`;
    else status = 'Branche une manette et appuie sur un bouton';
    if (phones > 0 && !padName) status = `<span class="pad-ico">${PHONE_ICO}</span> Téléphone connecté`;
    $('#hints .dock').innerHTML = moving
      ? `<span class="h">◀ ▶ Déplacer</span><span class="h">${g('A')} Valider</span><span class="h">${g('B')} Annuler</span>`
      : `<span class="h">${g('A')} Ouvrir</span><span class="h">${g('X')} Déplacer</span><span class="h">${g('START')} Options</span>
         <span class="h">${g('Y')} Télécommande</span><span class="sep"></span><span class="h pad">${status}</span>`;
    void pad;
    renderCta();
  }

  // ---------- Focus & navigation ----------
  let focus = { zone: 'grid', i: 0 };
  let moving = false;
  let padName = null;
  const lastId = localStorage.getItem('tvbox.focus');

  function cols() { return getComputedStyle(grid).gridTemplateColumns.split(' ').length || 5; }

  function setFocus(f, fromMouse) {
    const changed = f.zone !== focus.zone || f.i !== focus.i;
    focus = f;
    if (changed && !fromMouse) sfx('move');
    applyFocus();
  }

  function applyFocus() {
    grid.classList.toggle('has-focus', focus.zone === 'grid');
    grid.querySelectorAll('.tile-wrap').forEach(w => {
      const on = focus.zone === 'grid' && +w.dataset.i === focus.i;
      w.classList.toggle('focus', on);
      w.classList.toggle('moving', on && moving);
      if (!on) resetTilt(w);
    });
    document.querySelectorAll('.top-btn').forEach((b, i) => b.classList.toggle('focus', focus.zone === 'top' && focus.i === i));
    if (focus.zone === 'grid') {
      const app = apps[focus.i];
      renderHero(app);
      if (app && app.id !== '__add') localStorage.setItem('tvbox.focus', app.id);
      const row = Math.floor(focus.i / cols());
      const first = grid.querySelector('.tile-wrap');
      const step = first ? first.offsetHeight + parseFloat(getComputedStyle(grid).rowGap || 0) : 0;
      $('#shelf').style.transform = `translateY(${-row * step}px)`;
      document.body.classList.toggle('scrolled', row > 0);
    } else {
      $('#shelf').style.transform = '';
      document.body.classList.remove('scrolled');
    }
  }

  function move(dir) {
    const c = cols();
    const n = apps.length;
    if (focus.zone === 'top') {
      if (dir === 'LEFT') setFocus({ zone: 'top', i: Math.max(0, focus.i - 1) });
      else if (dir === 'RIGHT') setFocus({ zone: 'top', i: Math.min(1, focus.i + 1) });
      else if (dir === 'DOWN') setFocus({ zone: 'grid', i: Math.min(n - 1, focus.lastGrid || 0) });
      else sfx('edge');
      return;
    }
    let i = focus.i;
    const row = Math.floor(i / c), col = i % c;
    if (dir === 'LEFT') { if (col > 0) i--; else return bump(); }
    if (dir === 'RIGHT') { if (col < c - 1 && i < n - 1) i++; else return bump(); }
    if (dir === 'UP') {
      if (row === 0) { if (moving) return bump(); return setFocus({ zone: 'top', i: 0, lastGrid: i }); }
      i -= c;
    }
    if (dir === 'DOWN') {
      if ((row + 1) * c >= n) return bump();
      i = Math.min(n - 1, i + c);
    }
    if (moving) {
      if (apps[i].id === '__add') return bump();
      [apps[focus.i], apps[i]] = [apps[i], apps[focus.i]];
      store.order = apps.filter(a => a.id !== '__add').map(a => a.id).concat(store.hidden);
      save();
      focus.i = i;
      renderGrid();
      sfx('move');
      return;
    }
    setFocus({ zone: 'grid', i });
  }

  function bump() {
    sfx('edge');
    const w = grid.querySelector('.tile-wrap.focus .tile');
    if (!w) return;
    w.animate([{ translate: '0 0' }, { translate: '.35rem 0' }, { translate: '-.25rem 0' }, { translate: '0 0' }], { duration: 260 });
  }

  // ---------- Effet 3D ----------
  function tiltFromMouse(w, e) {
    if (!w.classList.contains('focus')) return;
    const r = w.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
    setTilt(w, x, y);
  }
  function setTilt(w, x, y) {
    const t = w.querySelector('.tile');
    t.style.setProperty('--ry', `${x * 14}deg`);
    t.style.setProperty('--rx', `${-y * 10}deg`);
    t.style.setProperty('--sx', `${50 + x * 90}%`);
    t.style.setProperty('--sy', `${50 + y * 110}%`);
  }
  function resetTilt(w) { setTilt(w, -0.15, -0.45); }

  // ---------- Actions ----------
  function activate() {
    if (focus.zone === 'top') return focus.i === 0 ? openMenu() : openPower();
    const app = apps[focus.i];
    if (!app) return;
    if (moving) { moving = false; applyFocus(); renderHints(); sfx('select'); return; }
    if (app.id === '__add') return addAppFlow();
    launch(app);
  }

  function launch(app) {
    sfx('select');
    const w = grid.querySelector('.tile-wrap.focus .tile');
    if (w) {
      const rr = w.getBoundingClientRect();
      TVFX.spark(rr.left + rr.width / 2, rr.top + rr.height / 2, { color: app.accent, count: 16, radius: rr.width * 0.55, size: 22 });
      w.animate([{ transform: 'scale(1.13)' }, { transform: 'scale(1.04)' }, { transform: 'scale(1.13)' }], { duration: 220, easing: 'ease-out' });
    }
    setTimeout(() => zoomLaunch(app, w), 200);
  }
  function zoomLaunch(app, w) {
    const L = $('#launch');
    const r = w ? w.getBoundingClientRect() : { left: innerWidth / 2 - 100, top: innerHeight / 2 - 60, width: 200, height: 120 };
    L.className = '';
    Object.assign(L.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px', background: app.bg, borderRadius: '1.15rem', transform: 'none' });
    L.innerHTML = `<div class="face">${app.face}</div><div class="spin"></div>`;
    void L.offsetWidth;
    L.classList.add('go');
    Object.assign(L.style, { left: '0px', top: '0px', width: innerWidth + 'px', height: innerHeight + 'px', borderRadius: '0' });
    L.firstElementChild.animate([{ transform: 'scale(1)' }, { transform: 'scale(2.2)' }], { duration: 550, easing: 'cubic-bezier(.7,0,.2,1)', fill: 'forwards' });
    setTimeout(() => { location.href = app.url; }, 520);
  }
  window.addEventListener('pageshow', () => { const L = $('#launch'); L.className = ''; L.style.cssText = ''; L.innerHTML = ''; });

  let quitArmed = 0;
  function quit() {
    if (Date.now() - quitArmed > 2500) {
      quitArmed = Date.now();
      toast('Appuie encore pour quitter TV Box', 'power', '#ff453a');
      return;
    }
    if (EXT) chrome.runtime.sendMessage({ cmd: 'quit' });
    else window.close();
  }

  function toggleFullscreen() {
    if (EXT) chrome.runtime.sendMessage({ cmd: 'toggleWindowFullscreen' });
    else if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen().catch(() => {});
  }

  // ---------- Menu Options ----------
  const menuEl = $('#menu');
  const scrim = document.createElement('div');
  scrim.className = 'scrim';
  document.body.appendChild(scrim);
  scrim.addEventListener('click', () => closeMenu());
  let menu = null;

  function openMenu() {
    const app = focus.zone === 'grid' ? apps[focus.i] : null;
    const real = app && app.id !== '__add' ? app : null;
    const items = [];
    if (real) {
      items.push({ ico: '▶', label: `Ouvrir ${real.name}`, run: () => launch(real) });
      items.push({ ico: '⇄', label: `Déplacer ${real.name}`, run: () => { moving = true; applyFocus(); renderHints(); } });
      if (real.custom) items.push({ ico: '✕', label: `Supprimer ${real.name}`, danger: true, run: () => removeApp(real) });
      else items.push({ ico: '◌', label: `Masquer ${real.name}`, run: () => hideApp(real) });
    }
    items.push({ ico: '+', label: 'Ajouter une application', run: addAppFlow });
    if (store.hidden.length) items.push({ ico: '↺', label: `Réafficher les apps masquées (${store.hidden.length})`, run: () => { store.hidden = []; save(); rebuild(); renderGrid(); toast('Toutes les apps sont de retour'); } });
    items.push({ ico: '⛶', label: 'Plein écran', run: toggleFullscreen });
    items.push({ ico: '📱', label: 'Télécommande (téléphone)', run: showRemote });
    items.push({ ico: '?', label: 'Aide manette', run: showHelp });
    items.push({ ico: '⏻', label: 'Quitter TV Box', danger: true, run: () => { quitArmed = Date.now(); quit(); } });
    menu = { items, i: 0 };
    renderMenu();
    menuEl.classList.remove('hidden');
    document.body.classList.add('menu-open');
    sfx('open');
  }
  function renderMenu() {
    menuEl.innerHTML = `<h2>${esc(menu.title || 'Options')}</h2><p class="sub">${menu.sub ? esc(menu.sub) + '<br>' : ''}${TVPad.glyph('A')} Choisir &nbsp; ${TVPad.glyph('B')} Fermer</p>` +
      menu.items.map((it, i) => `<div class="item ${it.danger ? 'danger' : ''} ${i === menu.i ? 'focus' : ''}" data-i="${i}" style="--i:${i + 2}"><span class="ico">${it.ico}</span>${esc(it.label)}</div>`).join('');
    menuEl.querySelectorAll('.item').forEach(el => {
      el.addEventListener('mouseenter', () => { menu.i = +el.dataset.i; renderMenu(); });
      el.addEventListener('click', () => { menu.i = +el.dataset.i; pickMenu(); });
    });
  }
  function closeMenu() {
    if (!menu) return;
    menu = null;
    menuEl.classList.add('hidden');
    document.body.classList.remove('menu-open');
  }
  function pickMenu() {
    const it = menu.items[menu.i];
    closeMenu();
    sfx('select');
    it.run();
  }
  function menuButton(b) {
    if (b === 'UP') { menu.i = (menu.i - 1 + menu.items.length) % menu.items.length; sfx('move'); renderMenu(); }
    else if (b === 'DOWN') { menu.i = (menu.i + 1) % menu.items.length; sfx('move'); renderMenu(); }
    else if (b === 'A') pickMenu();
    else if (b === 'B' || b === 'START' || b === 'LEFT') closeMenu();
  }

  function showHelp() {
    const g = TVPad.glyph;
    menu = {
      items: [{ ico: '←', label: 'Retour', run: () => {} }], i: 0
    };
    menuEl.innerHTML = `<h2>Sur les sites</h2><p class="sub">Comment piloter Netflix, Prime, Anime-Sama…</p>
      <div style="font-size:1.15rem;line-height:2.3rem;margin:0 1rem 2rem">
        <div>Stick gauche — déplacer le curseur</div>
        <div>Croix — sauter d’un bouton à l’autre</div>
        <div>${g('A')} Cliquer &nbsp; ${g('B')} Retour</div>
        <div>${g('X')} Lecture / pause &nbsp; ${g('Y')} Clavier</div>
        <div>${g('L1')} ${g('R1')} Reculer / avancer de 10 s</div>
        <div>${g('L2')} ${g('R2')} Volume</div>
        <div>Stick droit — faire défiler</div>
        <div>${g('SELECT')} Plein écran vidéo</div>
        <div>${g('START')} Menu rapide &nbsp; ${g('HOME')} Accueil</div>
        <div style="opacity:.6;font-size:1rem">Maintenir ${g('B')} = revenir à l’accueil</div>
      </div>
      <div class="item focus" data-i="0"><span class="ico">←</span>Retour</div>`;
    menuEl.querySelector('.item').addEventListener('click', closeMenu);
    menuEl.classList.remove('hidden');
    document.body.classList.add('menu-open');
  }

  // ---------- Télécommande téléphone ----------
  const PHONE_ICO = '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="2" width="12" height="20" rx="3" opacity=".35"/><rect x="7.6" y="4" width="8.8" height="14" rx="1.2"/><circle cx="12" cy="20" r=".9"/></svg>';
  let phones = 0, remoteInfo = null;
  async function fetchRemoteInfo() {
    for (const p of [8765, 8766, 8767, 8768, 8769]) {
      try {
        const r = await fetch(`http://127.0.0.1:${p}/info`, { cache: 'no-store' });
        if (r.ok) { remoteInfo = await r.json(); phones = remoteInfo.phones || 0; return remoteInfo; }
      } catch (e) {}
    }
    remoteInfo = null;
    return null;
  }
  async function showRemote() {
    closeMenu();
    menu = { items: [{ ico: '←', label: 'Fermer', run: () => {} }], i: 0, custom: true };
    menuEl.innerHTML = `<h2>Télécommande</h2><p class="sub">Pilote TV Box avec ton téléphone</p><div class="remote-box"><div class="qr-wait">Recherche du serveur…</div></div>`;
    menuEl.classList.remove('hidden');
    document.body.classList.add('menu-open');
    sfx('open');
    const info = await fetchRemoteInfo();
    if (!menu || !menu.custom) return;
    const box = menuEl.querySelector('.remote-box');
    if (!info) {
      box.innerHTML = `<p class="remote-err">La télécommande n’est pas disponible.<br>Ferme TV Box puis relance-le depuis l’icône <b>TV Box</b> du Bureau.</p>
        <div class="item focus"><span class="ico">←</span>Fermer</div>`;
    } else {
      box.innerHTML = `
        <ol class="remote-steps">
          <li>Connecte ton téléphone au <b>même Wi-Fi</b> que ce PC.</li>
          <li>Scanne ce QR code avec l’appareil photo.</li>
        </ol>
        <div class="qr">${TVQR.svg(info.url)}</div>
        <div class="remote-url">${esc(info.url.replace(/^http:\/\//, ''))}</div>
        <div class="remote-state ${phones ? 'on' : ''}"><i></i>${phones ? `${phones} téléphone${phones > 1 ? 's' : ''} connecté${phones > 1 ? 's' : ''}` : 'En attente du téléphone…'}</div>
        <p class="remote-tip">Astuce : ajoute la page à l’écran d’accueil du téléphone pour l’avoir comme une appli.</p>
        <div class="item focus"><span class="ico">←</span>Fermer</div>`;
    }
    box.querySelector('.item').addEventListener('click', closeMenu);
  }
  function onRemote(m) {
    document.body.classList.add('hide-cursor');
    if (m.t === 'power') return setPower(m);
    if (m.t === 'phones') {
      phones = m.n;
      if (m.joined) toast('Téléphone connecté', 'check', '#30d158');
      renderHints();
      if (menu && menu.custom && menuEl.querySelector('.remote-state')) showRemote();
      return;
    }
    if (m.t === 'btn') return onButton(m.b);
    if (m.t === 'tap') return onButton('A');
    if (m.t === 'move') {
      // sur l'accueil, un glissement sur le pavé = déplacement d'une tuile
      onRemote.ax = (onRemote.ax || 0) + (+m.dx || 0);
      onRemote.ay = (onRemote.ay || 0) + (+m.dy || 0);
      const T = 110;
      if (Math.abs(onRemote.ax) > T || Math.abs(onRemote.ay) > T) {
        const b = Math.abs(onRemote.ax) > Math.abs(onRemote.ay) ? (onRemote.ax > 0 ? 'RIGHT' : 'LEFT') : (onRemote.ay > 0 ? 'DOWN' : 'UP');
        onRemote.ax = onRemote.ay = 0;
        onButton(b);
      }
      clearTimeout(onRemote.t);
      onRemote.t = setTimeout(() => { onRemote.ax = onRemote.ay = 0; }, 300);
      return;
    }
    if (m.t === 'text' && osk.isOpen) { for (const ch of String(m.s)) osk.emit({ type: 'char', ch }); osk.render(); return; }
    if (m.t === 'key' && osk.isOpen) { if (m.k === 'Enter') osk.submit(); else { osk.emit({ type: 'backspace' }); osk.render(); } }
  }
  if (EXT) chrome.runtime.onMessage.addListener(msg => { if (msg && msg.tvRemote) onRemote(msg.tvRemote); });

  // ---------- Éteindre le PC / minuterie de sommeil ----------
  let powerAt = 0;   // heure d'extinction prévue (horloge locale, ms), 0 = rien
  const hhmm = t => new Date(t).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  function setPower(st) {
    const was = powerAt;
    powerAt = st && st.at ? Date.now() + (st.at - st.now) : 0;
    if (!powerAt && was && was - Date.now() > 1500) toast('Extinction annulée', 'check', '#30d158');
    else if (powerAt && powerAt !== was && powerAt - Date.now() > 70000) toast(`Le PC s’éteindra à ${hhmm(powerAt)}`, 'power', '#5e5ce6');
    renderPower();
  }
  async function powerCall(a, min) {
    const info = remoteInfo || await fetchRemoteInfo();
    if (!info || !info.code) {
      toast('Lance TV Box depuis l’icône du Bureau pour éteindre le PC', 'power', '#ff453a');
      return;
    }
    try {
      const port = new URL(info.url).port;
      const r = await fetch(`http://127.0.0.1:${port}/power?k=${encodeURIComponent(info.code)}&a=${a}&min=${min || 1}`, { method: 'POST' });
      setPower(await r.json());
    } catch (e) {
      remoteInfo = null;
      toast('Impossible de joindre TV Box — relance-le depuis le Bureau', 'power', '#ff453a');
    }
  }
  const powerOverlayOn = () => !$('#power-overlay').hidden;
  function renderPower() {
    const left = powerAt ? Math.max(0, Math.round((powerAt - Date.now()) / 1000)) : 0;
    const chip = $('.clock .sleep-chip');
    chip.hidden = !powerAt;
    if (powerAt) chip.innerHTML = `${TVFX.ICONS.power} Extinction à ${hhmm(powerAt)}`;
    const ov = $('#power-overlay');
    const show = powerAt && left <= 65;
    if (show && ov.hidden) {
      ov.hidden = false;
      closeMenu();
      ov.querySelector('.po-btn').innerHTML = `${TVPad.glyph('A')} Annuler`;
      sfx('open');
    }
    if (!show) ov.hidden = true;
    if (show) {
      ov.querySelector('.po-num').textContent = left;
      ov.querySelector('.po-bar').style.strokeDashoffset = String(339.3 * (1 - left / 60));
    }
  }
  setInterval(renderPower, 1000);
  $('#power-overlay .po-btn').addEventListener('click', () => powerCall('cancel'));

  function openPower() {
    const items = [];
    if (powerAt) items.push({ ico: '✕', label: `Annuler l’extinction (${hhmm(powerAt)})`, run: () => powerCall('cancel') });
    items.push({ ico: '⏻', label: 'Éteindre le PC maintenant', danger: true, run: () => powerCall('shutdown', 1) });
    items.push({ ico: '🌙', label: 'Éteindre dans 15 min', run: () => powerCall('shutdown', 15) });
    items.push({ ico: '🌙', label: 'Éteindre dans 30 min', run: () => powerCall('shutdown', 30) });
    items.push({ ico: '🌙', label: 'Éteindre dans 1 h', run: () => powerCall('shutdown', 60) });
    items.push({ ico: '🌙', label: 'Éteindre dans 2 h', run: () => powerCall('shutdown', 120) });
    items.push({ ico: '⇥', label: 'Quitter TV Box seulement', run: () => { quitArmed = Date.now(); quit(); } });
    menu = { items, i: 0, title: 'Éteindre', sub: 'Minuterie de sommeil : le PC s’éteint tout seul' };
    renderMenu();
    menuEl.classList.remove('hidden');
    document.body.classList.add('menu-open');
    sfx('open');
  }

  function hideApp(app) {
    store.hidden.push(app.id); save(); rebuild();
    focus.i = Math.min(focus.i, apps.length - 1);
    renderGrid(); toast(`${app.name} masqué — Options pour le réafficher`);
  }
  function removeApp(app) {
    store.custom = store.custom.filter(c => c.id !== app.id);
    store.order = store.order.filter(id => id !== app.id);
    save(); rebuild();
    focus.i = Math.min(focus.i, apps.length - 1);
    renderGrid(); toast(`${app.name} supprimé`);
  }

  // ---------- Ajout d'une app (clavier virtuel) ----------
  const osk = new TVKeyboard($('#osk-root'));
  function addAppFlow() {
    osk.open({
      title: 'Nom de l’application', placeholder: 'ex. Canal+',
      onSubmit: name => {
        name = name.trim();
        if (!name) return toast('Nom vide — ajout annulé');
        setTimeout(() => osk.open({
          title: `Adresse du site pour « ${name} »`, value: 'https://', placeholder: 'https://…',
          onSubmit: url => {
            url = url.trim();
            if (!/^https?:\/\//i.test(url)) url = 'https://' + url;
            try { new URL(url); } catch (e) { return toast('Adresse invalide'); }
            const color = PALETTE[[...name].reduce((s, ch) => s + ch.charCodeAt(0), 0) % PALETTE.length];
            const id = 'c' + Date.now();
            store.custom.push({ id, name, url, color });
            save(); rebuild();
            focus = { zone: 'grid', i: apps.findIndex(a => a.id === id) };
            renderGrid(); toast(`${name} ajouté`, 'check', '#30d158'); sfx('select');
          }
        }), 60);
      }
    });
  }

  // ---------- Toast ----------
  const islandShow = TVFX.island(document.body);
  function toast(msg, icon = 'info', color) {
    const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim();
    islandShow(esc(msg), { icon: TVFX.ICONS[icon] || '', color: color || accent || '#0a84ff' });
  }

  // ---------- Sons discrets ----------
  let actx = null;
  function sfx(kind) {
    try {
      if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)();
      if (actx.state === 'suspended') actx.resume();
      const o = actx.createOscillator(), g = actx.createGain();
      const f = { move: 1250, edge: 300, select: 880, open: 660 }[kind] || 1000;
      const d = kind === 'move' ? 0.035 : 0.09;
      o.type = kind === 'edge' ? 'triangle' : 'sine';
      o.frequency.value = f;
      if (kind === 'select') o.frequency.exponentialRampToValueAtTime(1320, actx.currentTime + d);
      g.gain.setValueAtTime(kind === 'move' ? 0.025 : 0.05, actx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.0001, actx.currentTime + d);
      o.connect(g).connect(actx.destination);
      o.start(); o.stop(actx.currentTime + d + 0.02);
    } catch (e) {}
  }

  // ---------- Entrées ----------
  function onButton(b) {
    document.body.classList.add('hide-cursor');
    if (powerOverlayOn()) { if (b === 'A' || b === 'B' || b === 'START') powerCall('cancel'); return; }
    if (osk.isOpen) return osk.handle(b);
    if (menu) return menuButton(b);
    switch (b) {
      case 'UP': case 'DOWN': case 'LEFT': case 'RIGHT': move(b); break;
      case 'A': activate(); break;
      case 'B':
        if (moving) { moving = false; applyFocus(); renderHints(); }
        else if (focus.zone === 'top') setFocus({ zone: 'grid', i: focus.lastGrid || 0 });
        break;
      case 'X':
        if (focus.zone === 'grid' && apps[focus.i].id !== '__add') { moving = !moving; applyFocus(); renderHints(); sfx('open'); }
        break;
      case 'START': openMenu(); break;
      case 'Y': showRemote(); break;
      case 'SELECT': toggleFullscreen(); break;
      case 'HOME': toast('Tu es déjà sur l’accueil', 'home'); break;
      default: break;
    }
  }

  TVPad.create({
    stickAsDpad: true,
    onButton: (n) => onButton(n),
    onFrame: (s) => {
      // Petite inclinaison 3D de la tuile avec le stick (comme la télécommande Apple TV)
      const w = grid.querySelector('.tile-wrap.focus');
      if (w && TVPad.lastInput === 'pad' && !moving) {
        const x = Math.abs(s.rawLx) < 0.55 ? s.rawLx : 0, y = Math.abs(s.rawLy) < 0.55 ? s.rawLy : 0;
        if (x || y || w._tilted) { setTilt(w, x * 0.9 - 0.15 * (1 - Math.min(1, Math.abs(x) * 4)), y * 0.9 - 0.45 * (1 - Math.min(1, Math.abs(y) * 4))); w._tilted = !!(x || y); }
      }
    }
  });

  const KEYMAP = {
    ArrowUp: 'UP', ArrowDown: 'DOWN', ArrowLeft: 'LEFT', ArrowRight: 'RIGHT',
    Enter: 'A', ' ': 'A', Escape: 'B', Backspace: 'B', BrowserBack: 'B', GoBack: 'B',
    ContextMenu: 'START', m: 'START', M: 'START', F1: 'START', BrowserHome: 'HOME', MediaPlayPause: 'A'
  };
  window.addEventListener('keydown', e => {
    if (osk.isOpen) { if (osk.handleKey(e)) e.preventDefault(); return; }
    const b = KEYMAP[e.key];
    if (!b) return;
    e.preventDefault();
    onButton(b);
  });
  let mouseTimer;
  window.addEventListener('mousemove', () => {
    document.body.classList.remove('hide-cursor');
    clearTimeout(mouseTimer);
    mouseTimer = setTimeout(() => document.body.classList.add('hide-cursor'), 3000);
  });
  document.querySelectorAll('.top-btn').forEach((b, i) => {
    b.addEventListener('mouseenter', () => setFocus({ zone: 'top', i, lastGrid: focus.zone === 'grid' ? focus.i : focus.lastGrid }, true));
    b.addEventListener('click', () => { focus = { zone: 'top', i }; activate(); });
  });

  TVPad.onChange((kind, ev, id) => {
    if (ev === 'connected') { padName = TVPad.prettyName(id); toast(`${padName} connectée`, 'pad', '#30d158'); }
    else if (kind && !padName) padName = TVPad.prettyName(kind === 'ps' ? 'sony' : kind === 'xbox' ? 'xbox' : '');
    renderHints();
    if (menu && !menu.custom && !menuEl.querySelector('h2')?.textContent.startsWith('Sur')) renderMenu();
    if (osk.isOpen) osk.render();
  });
  window.addEventListener('gamepaddisconnected', () => {
    const left = [...(navigator.getGamepads() || [])].filter(Boolean);
    if (!left.length) { padName = null; renderHints(); toast('Manette déconnectée', 'pad', '#ff453a'); }
  });

  // ---------- Horloge ----------
  const setTime = TVFX.rollingText($('.clock .time'));
  function tick() {
    const d = new Date();
    setTime(d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }));
    $('.clock .date').textContent = d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
    const h = d.getHours();
    const greet = h < 5 ? 'Bonne nuit' : h < 12 ? 'Bonjour' : h < 18 ? 'Bon après-midi' : h < 22 ? 'Bonsoir' : 'Bonne nuit';
    const gEl = $('.clock .greet');
    if (gEl.dataset.v !== greet) { gEl.dataset.v = greet; gEl.textContent = greet; gEl.className = 'greet fx-shiny'; }
  }

  // ---------- Démarrage ----------
  const aur = TVFX.aurora($('#aurora'), { scale: 0.5 });
  if (aur) document.body.classList.add('has-aurora');

  const firstBoot = !sessionStorage.getItem('tvbox.booted');
  const splash = $('#splash');
  if (firstBoot) {
    sessionStorage.setItem('tvbox.booted', '1');
    document.documentElement.style.setProperty('--boot-delay', '1150ms');
    TVFX.blurText($('.splash-title'), 'TV Box', { by: 'letters', delay: 70, start: 250 });
    setTimeout(() => splash.classList.add('out'), 1250);
    setTimeout(() => splash.remove(), 2400);
  } else {
    splash.remove();
  }
  setTimeout(() => { document.body.classList.remove('booting'); grid.classList.add('ready'); }, firstBoot ? 2600 : 1400);

  fetchRemoteInfo().then(i => { if (i) setPower({ at: i.shutdownAt, now: i.now }); });
  rebuild();
  const start = apps.findIndex(a => a.id === lastId);
  focus = { zone: 'grid', i: start >= 0 ? start : 0 };
  if (aur && apps[focus.i]) { const a0 = apps[focus.i]; aur.jump([a0.hero[0], a0.accent, a0.hero[1]]); }
  renderGrid();
  renderHints();
  tick(); setInterval(tick, 1000 * 5);
  window.addEventListener('resize', applyFocus);
})();
