/* TV Box — pilotage manette des sites (Netflix, Prime Video, Anime-Sama, YouTube…).
 * Stick gauche = curseur, croix = saut de bouton en bouton (ou avance/volume pendant une vidéo),
 * A/✕ = clic, B/○ = retour (maintenir = accueil), X/□ = lecture/pause, Y/△ = clavier,
 * L1/R1 = -10 s / +10 s, L2/R2 = volume, stick droit = défilement, Select = plein écran,
 * Start/Options = menu rapide, PS/Xbox = accueil. */
(function () {
  if (window.top !== window || window.__tvbox) return;
  window.__tvbox = true;

  const HOST = location.hostname;
  const isYT = /(^|\.)youtube\.com$/.test(HOST);
  const isYTTV = () => isYT && location.pathname.startsWith('/tv');
  const isNetflix = /(^|\.)netflix\.com$/.test(HOST);
  const isPrime = /(^|\.)primevideo\.com$|(^|\.)amazon\./.test(HOST);
  const keyPlayers = isYT || isNetflix || isPrime || /disneyplus|crunchyroll|twitch/.test(HOST);

  const send = msg => new Promise(res => {
    try { chrome.runtime.sendMessage(msg, r => { void chrome.runtime.lastError; res(r); }); } catch (e) { res(null); }
  });
  const key = k => send({ cmd: 'key', key: k });

  // ---------- Calque d'affichage (toujours au-dessus, même en plein écran) ----------
  const hostEl = document.createElement('tvbox-overlay');
  hostEl.setAttribute('popover', 'manual');
  hostEl.style.cssText = 'all:initial;position:fixed;inset:0;width:100vw;height:100vh;max-width:none;max-height:none;margin:0;padding:0;border:0;background:transparent;pointer-events:none;z-index:2147483647;overflow:visible;display:block;color-scheme:normal';
  const root = hostEl.attachShadow({ mode: 'closed' });
  root.innerHTML = `<style>
    :host{all:initial}
    *{box-sizing:border-box}
    .ui{position:fixed;inset:0;pointer-events:none;font-family:-apple-system,"SF Pro Display","Segoe UI Variable Display","Segoe UI",system-ui,sans-serif;color:#fff;-webkit-font-smoothing:antialiased}
    .cursor{position:fixed;left:0;top:0;width:26px;height:26px;margin:-13px 0 0 -13px;border-radius:50%;
      background:rgba(255,255,255,.92);box-shadow:0 0 0 2px rgba(0,0,0,.35),0 4px 18px rgba(0,0,0,.5);opacity:0;transition:opacity .25s,width .15s,height .15s,margin .15s;will-change:transform}
    .cursor.on{opacity:1}
    .cursor.small{width:12px;height:12px;margin:-6px 0 0 -6px;opacity:.85}
    .cursor.click{animation:clk .3s ease}
    @keyframes clk{40%{transform:var(--t) scale(.6)}}
    .ring{position:fixed;left:0;top:0;border-radius:12px;opacity:0;transition:opacity .2s,left .12s ease-out,top .12s ease-out,width .12s ease-out,height .12s ease-out;
      box-shadow:0 0 0 3px #fff,0 0 0 6px #0a84ff,0 0 24px 6px rgba(10,132,255,.45),0 10px 40px rgba(0,0,0,.35)}
    .ring.on{opacity:1}
    .toast{position:fixed;top:28px;left:50%;transform:translate(-50%,-180%);padding:12px 22px;border-radius:99px;background:rgba(30,30,36,.86);
      backdrop-filter:blur(28px) saturate(1.6);font-size:17px;font-weight:600;box-shadow:0 12px 40px rgba(0,0,0,.45);transition:transform .45s cubic-bezier(.2,.9,.3,1.2),opacity .3s;opacity:0;white-space:nowrap;
      display:flex;gap:16px;align-items:center}
    .toast.show{transform:translate(-50%,0);opacity:1}
    .toast span{display:inline-flex;align-items:center;gap:7px}
    .menu{position:fixed;left:48px;top:50%;transform:translate(-30px,-50%);opacity:0;width:390px;padding:26px 18px 18px;border-radius:30px;pointer-events:auto;
      background:rgba(24,24,30,.84);backdrop-filter:blur(40px) saturate(1.7);border:1px solid rgba(255,255,255,.1);box-shadow:0 30px 90px rgba(0,0,0,.6);
      transition:opacity .25s,transform .35s cubic-bezier(.16,1,.3,1);visibility:hidden}
    .menu.on{opacity:1;transform:translate(0,-50%);visibility:visible}
    .menu h3{margin:0 0 4px 14px;font-size:23px;font-weight:700}
    .menu .sub{margin:0 0 16px 14px;font-size:14px;opacity:.55}
    .item{display:flex;align-items:center;gap:14px;padding:13px 16px;border-radius:14px;font-size:18px;font-weight:500;cursor:pointer;transition:background .15s,color .15s,transform .2s cubic-bezier(.2,.9,.3,1.2)}
    .item .ico{width:24px;text-align:center;opacity:.85}
    .item.on{background:#fff;color:#000;transform:scale(1.03)}
    .item.danger{color:#ff6961}.item.danger.on{background:#ff453a;color:#fff}
    .tvg{display:inline-flex;align-items:center;justify-content:center;font-weight:700;line-height:1;background:rgba(255,255,255,.17);color:#fff}
    .tvg-round{width:25px;height:25px;border-radius:50%;font-size:14px}
    .tvg-pill,.tvg-key{padding:4px 9px;border-radius:7px;font-size:12px}
    .osk-host{pointer-events:auto}
    .fx-island{font-size:16px}
    .ring{--beam-c:#64d2ff;--beam-w:3px}
    .menu.on .item,.menu.on h3,.menu.on .sub{animation:tv-item-in .5s cubic-bezier(.16,1,.3,1) both;animation-delay:calc(var(--i,0)*35ms + 60ms)}
    @keyframes tv-item-in{from{opacity:0;transform:translateX(-26px);filter:blur(4px)}}
  </style>
  <link rel="stylesheet" href="${chrome.runtime.getURL('shared/fx.css')}">
  <div class="ui">
    <div class="ring fx-beam"></div>
    <div class="cursor"></div>
    <div class="toast"></div>
    <div class="menu"></div>
    <div class="osk-host"></div>
  </div>`;
  const $ = s => root.querySelector(s);
  const cursorEl = $('.cursor'), ringEl = $('.ring'), toastEl = $('.toast'), menuEl = $('.menu');
  const osk = new TVKeyboard($('.osk-host'));

  function mount() {
    if (!hostEl.isConnected) (document.body || document.documentElement).appendChild(hostEl);
    bringToFront();
  }
  function bringToFront() {
    try {
      if (hostEl.matches(':popover-open')) hostEl.hidePopover();
      hostEl.showPopover();
    } catch (e) {}
  }
  document.addEventListener('fullscreenchange', () => setTimeout(bringToFront, 60), true);
  document.addEventListener('webkitfullscreenchange', () => setTimeout(bringToFront, 60), true);
  // Si le site retire notre calque (ex. : réécriture du <body>), on le remet
  setInterval(() => { if (!hostEl.isConnected) mount(); }, 1500);

  // ---------- Utilitaires ----------
  // Notifications en « Dynamic Island » (Skiper UI)
  const islandShow = TVFX.island($('.ui'));
  function toast(html, ms = 2600, icon, color) {
    islandShow(html, { ms, icon: icon ? TVFX.ICONS[icon] : '', color });
  }
  void toastEl;
  const g = n => TVPad.glyph(n);

  function deepActive() {
    let a = document.activeElement;
    while (a && a.shadowRoot && a.shadowRoot.activeElement) a = a.shadowRoot.activeElement;
    return a;
  }
  function isTextInput(el) {
    if (!el) return false;
    if (el.isContentEditable) return true;
    if (el.tagName === 'TEXTAREA') return true;
    if (el.tagName === 'INPUT') return /^(text|search|email|url|password|tel|number|)$/i.test(el.type || '');
    return false;
  }
  function visArea(r) {
    return Math.max(0, Math.min(r.right, innerWidth) - Math.max(r.left, 0)) * Math.max(0, Math.min(r.bottom, innerHeight) - Math.max(r.top, 0));
  }
  function mainVideo() {
    let best = null, area = 0;
    for (const v of document.querySelectorAll('video')) {
      const a = visArea(v.getBoundingClientRect());
      if (a > area) { area = a; best = v; }
    }
    return best && area > innerWidth * innerHeight * 0.8 ? best : null;
  }
  function bigFrame() {
    let best = null, area = 0;
    for (const f of document.querySelectorAll('iframe')) {
      const a = visArea(f.getBoundingClientRect());
      if (a > area) { area = a; best = f; }
    }
    return best && area > innerWidth * innerHeight * 0.12 ? best : null;
  }
  /** En train de regarder une vidéo : la croix sert alors à avancer / régler le volume. */
  function watching() {
    if (isYTTV()) return false;
    return !!document.fullscreenElement || !!mainVideo();
  }
  function centerOf(r) { return { x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2 }; }

  // ---------- Curseur ----------
  let cx = innerWidth / 2, cy = innerHeight / 2;
  let snapped = null;
  let cursorShown = false;
  let lastMove = 0, lastSent = 0, lastActivity = 0, dirty = false;
  let wheelX = 0, wheelY = 0, lastWheel = 0;

  function showCursor(on) {
    cursorShown = on;
    cursorEl.classList.toggle('on', on);
  }
  function placeCursor() {
    const t = `translate(${cx}px,${cy}px)`;
    cursorEl.style.transform = t;
    cursorEl.style.setProperty('--t', t);
  }
  function sendMove(force) {
    const now = performance.now();
    if (!force && now - lastSent < 45) { dirty = true; return; }
    lastSent = now; dirty = false;
    send({ cmd: 'mouse', kind: 'move', x: cx, y: cy });
  }

  // ---------- Navigation « de bouton en bouton » ----------
  const SEL = 'a[href],button,input:not([type=hidden]),select,textarea,summary,iframe,[role=button],[role=link],[role=tab],[role=menuitem],[role=option],[role=checkbox],[role=switch],[role=radio],[role=slider],[tabindex]:not([tabindex^="-"]),[contenteditable=""],[contenteditable=true]';

  function collect(rootNode, out, depth = 0) {
    rootNode.querySelectorAll(SEL).forEach(el => out.push(el));
    if (depth > 4) return;
    rootNode.querySelectorAll('*').forEach(el => { if (el.shadowRoot) collect(el.shadowRoot, out, depth + 1); });
  }
  function composedContains(a, b) {
    while (b) { if (a === b) return true; b = b.parentNode || b.host; }
    return false;
  }
  function deepHit(x, y) {
    let el = document.elementFromPoint(x, y);
    while (el && el.shadowRoot) {
      const inner = el.shadowRoot.elementFromPoint(x, y);
      if (!inner || inner === el) break;
      el = inner;
    }
    return el;
  }
  function candidates() {
    const raw = [];
    collect(document, raw);
    const W = innerWidth, H = innerHeight;
    const list = [];
    const set = new Set();
    for (const el of raw) {
      if (el === hostEl) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 8 || r.height < 8) continue;
      const c = centerOf(r);
      if (c.x < 0 || c.x > W) continue;                  // hors écran sur les côtés (carrousels)
      if (r.bottom < -H * 1.5 || r.top > H * 2.5) continue;
      if (el.tagName === 'IFRAME' && r.width * r.height < 40000) continue;
      const cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || cs.display === 'none' || +cs.opacity < 0.05 || cs.pointerEvents === 'none') continue;
      if (c.y > 0 && c.y < H) {                          // visible : vérifier qu'il n'est pas caché par autre chose
        const hit = deepHit(Math.min(W - 1, Math.max(0, c.x)), c.y);
        if (hit && !composedContains(el, hit) && !composedContains(hit, el)) continue;
      }
      list.push({ el, r });
      set.add(el);
    }
    // Retire les doublons imbriqués (ex. <div role=button><a>…</a></div> de même taille)
    return list.filter(({ el, r }) => {
      let p = el.parentElement, n = 0;
      while (p && n++ < 6) {
        if (set.has(p)) {
          const pr = p.getBoundingClientRect();
          if (Math.abs(pr.width - r.width) < 12 && Math.abs(pr.height - r.height) < 12) return false;
        }
        p = p.parentElement;
      }
      return true;
    });
  }

  function findNext(dir, cands) {
    const from = snapped && snapped.isConnected ? snapped.getBoundingClientRect() : { left: cx, right: cx, top: cy, bottom: cy };
    const fc = centerOf(from);
    let best = null, bestScore = Infinity;
    for (const c of cands) {
      if (c.el === snapped) continue;
      const r = c.r, cc = centerOf(r);
      // ignore les conteneurs de l'élément actuel
      if (r.left <= from.left + 1 && r.right >= from.right - 1 && r.top <= from.top + 1 && r.bottom >= from.bottom - 1) continue;
      let primary, secondary, overlap;
      if (dir === 'RIGHT') {
        if (cc.x <= fc.x + 4 || r.right <= from.right + 2) continue;
        primary = Math.max(0, r.left - from.right); secondary = Math.abs(cc.y - fc.y); overlap = r.top < from.bottom && r.bottom > from.top;
      } else if (dir === 'LEFT') {
        if (cc.x >= fc.x - 4 || r.left >= from.left - 2) continue;
        primary = Math.max(0, from.left - r.right); secondary = Math.abs(cc.y - fc.y); overlap = r.top < from.bottom && r.bottom > from.top;
      } else if (dir === 'DOWN') {
        if (cc.y <= fc.y + 4 || r.bottom <= from.bottom + 2) continue;
        primary = Math.max(0, r.top - from.bottom); secondary = Math.abs(cc.x - fc.x); overlap = r.left < from.right && r.right > from.left;
      } else {
        if (cc.y >= fc.y - 4 || r.top >= from.top - 2) continue;
        primary = Math.max(0, from.top - r.bottom); secondary = Math.abs(cc.x - fc.x); overlap = r.left < from.right && r.right > from.left;
      }
      const score = primary + secondary * (overlap ? 0.35 : 1.6) + (overlap ? 0 : 30);
      if (score < bestScore) { bestScore = score; best = c; }
    }
    return best;
  }

  function nearest(cands) {
    let best = null, d = Infinity;
    for (const c of cands) {
      if (visArea(c.r) < c.r.width * c.r.height * 0.6) continue;
      const cc = centerOf(c.r);
      const dd = Math.hypot(cc.x - cx, cc.y - cy);
      if (dd < d) { d = dd; best = c; }
    }
    return best;
  }

  function snapTo(el) {
    snapped = el;
    const r = el.getBoundingClientRect();
    if (r.top < 60 || r.bottom > innerHeight - 60) {
      try { el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'smooth' }); } catch (e) {}
    }
    showCursor(true);
    lastActivity = performance.now();
    setTimeout(() => { if (snapped === el) { const c = centerOf(el.getBoundingClientRect()); cx = c.x; cy = c.y; sendMove(true); } }, 60);
    setTimeout(() => { if (snapped === el) { const c = centerOf(el.getBoundingClientRect()); cx = c.x; cy = c.y; sendMove(true); } }, 420);
  }

  function dpadNav(dir) {
    const cands = candidates();
    if (!snapped || !snapped.isConnected) {
      const n = nearest(cands);
      if (n) return snapTo(n.el);
    }
    const next = findNext(dir, cands);
    if (next) return snapTo(next.el);
    // Rien dans cette direction : on fait défiler la page
    if (dir === 'DOWN' || dir === 'UP') {
      send({ cmd: 'mouse', kind: 'wheel', x: cx, y: cy, dx: 0, dy: (dir === 'DOWN' ? 1 : -1) * innerHeight * 0.6 });
      snapped = null;
    } else {
      send({ cmd: 'mouse', kind: 'wheel', x: cx, y: cy, dx: (dir === 'RIGHT' ? 1 : -1) * innerWidth * 0.5, dy: 0 });
    }
  }

  // ---------- Actions ----------
  function click() {
    showCursor(true);
    cursorEl.classList.remove('click'); void cursorEl.offsetWidth; cursorEl.classList.add('click');
    send({ cmd: 'mouse', kind: 'click', x: cx, y: cy });
    setTimeout(() => { if (isTextInput(deepActive())) openKeyboard(); }, 300);
  }

  function playPause() {
    const v = mainVideo();
    if (isNetflix || (isPrime && v)) return key(' ');
    if (v && !isYTTV()) { v.paused ? v.play().catch(() => key(' ')) : v.pause(); return; }
    if (v) { v.paused ? v.play().catch(() => {}) : v.pause(); return; }
    const f = bigFrame();
    if (f && document.activeElement !== f && !document.fullscreenElement) {
      const c = centerOf(f.getBoundingClientRect());
      return send({ cmd: 'mouse', kind: 'click', x: c.x, y: c.y });
    }
    key(' ');
  }

  function seek(sec) {
    const v = mainVideo() || (isYTTV() && document.querySelector('video'));
    if (v && !isNetflix && !isPrime && isFinite(v.duration)) {
      v.currentTime = Math.max(0, Math.min(v.duration - 1, v.currentTime + sec));
      toast(`${sec < 0 ? '⏪' : '⏩'} ${sec > 0 ? '+' : ''}${sec} s`, 900);
      return;
    }
    key(sec < 0 ? 'ArrowLeft' : 'ArrowRight');
  }

  function volume(delta) {
    const v = mainVideo() || document.querySelector('video');
    if (v && !isNetflix) {
      v.muted = false;
      v.volume = Math.max(0, Math.min(1, Math.round((v.volume + delta) * 10) / 10));
      toast(`${v.volume === 0 ? '🔇' : '🔊'} Volume ${Math.round(v.volume * 100)} %`, 1000);
      return;
    }
    key(delta < 0 ? 'ArrowDown' : 'ArrowUp');
  }

  function videoFullscreen() {
    if (document.fullscreenElement) { document.exitFullscreen().catch(() => key('Escape')); return; }
    if (keyPlayers) return key('f');
    const v = mainVideo() || document.querySelector('video');
    const target = (v && visArea(v.getBoundingClientRect()) > 20000) ? v : bigFrame();
    if (!target) return toast('Aucune vidéo à mettre en plein écran');
    const c = centerOf(target.getBoundingClientRect());
    send({ cmd: 'mouse', kind: 'dblclick', x: c.x, y: c.y });
  }

  function back() {
    if (document.fullscreenElement) { document.exitFullscreen().catch(() => key('Escape')); return; }
    if (isYTTV()) return key('Escape');
    if (history.length > 1) history.back();
    else goHome();
  }
  function goHome() { toast('Accueil', 900, 'home', '#0a84ff'); send({ cmd: 'home' }); }

  // ---------- Clavier virtuel ----------
  // ---------- Télécommande téléphone ----------
  /** Le téléphone ouvre son clavier : on place le focus dans un champ de recherche du site si besoin. */
  function focusTextField() {
    if (isTextInput(deepActive())) return;
    const search = [...document.querySelectorAll('input[type=search],input[name*=search i],input[placeholder*=recherch i],input[placeholder*=search i],input[aria-label*=recherch i],input[aria-label*=search i],[role=searchbox],input[type=text]')]
      .find(el => visArea(el.getBoundingClientRect()) > 0);
    if (search) {
      const c = centerOf(search.getBoundingClientRect());
      cx = c.x; cy = c.y; placeCursor();
      send({ cmd: 'mouse', kind: 'click', x: c.x, y: c.y });
    } else if (!isYTTV()) {
      toast('Touche d’abord un champ de texte avec le pavé', 2400, 'info');
    }
  }
  let powerAt = 0;
  function onRemote(m) {
    const now = performance.now();
    if (m.t === 'phones') { if (m.joined) toast('Téléphone connecté', 2000, 'check', '#30d158'); return; }
    if (m.t === 'power') {
      const was = powerAt;
      powerAt = m.at ? Date.now() + (m.at - m.now) : 0;
      const t = powerAt && new Date(powerAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
      if (powerAt && powerAt !== was) toast(powerAt - Date.now() < 70000 ? 'Le PC s’éteint dans 1 minute — Menu pour annuler' : 'Le PC s’éteindra à ' + t, 4000, 'power', '#5e5ce6');
      else if (!powerAt && was) toast('Extinction annulée', 2000, 'check', '#30d158');
      return;
    }
    if (m.t === 'btn') {
      if (m.b === 'B') {                       // le bouton Retour du téléphone = appui court
        if (osk.isOpen) return osk.handle('B');
        if (menu) return closeMenu();
        return back();
      }
      return onButton(m.b);
    }
    if (m.t === 'tap') {
      if (osk.isOpen) return osk.handle('A');
      if (menu) return menuButton('A');
      lastActivity = now;
      return click();
    }
    if (m.t === 'move') {
      if (menu || osk.isOpen) return;
      const scale = Math.max(0.8, innerWidth / 1600);
      cx = Math.max(0, Math.min(innerWidth - 1, cx + (+m.dx || 0) * scale));
      cy = Math.max(0, Math.min(innerHeight - 1, cy + (+m.dy || 0) * scale));
      snapped = null;
      lastMove = lastActivity = now;
      if (!cursorShown) showCursor(true);
      placeCursor();
      return sendMove();
    }
    if (m.t === 'scroll') {
      lastActivity = now;
      return send({ cmd: 'mouse', kind: 'wheel', x: cx, y: cy, dx: +m.dx || 0, dy: +m.dy || 0 });
    }
    if (m.t === 'focusText') return focusTextField();
  }
  chrome.runtime.onMessage.addListener(msg => { if (msg && msg.tvRemote) onRemote(msg.tvRemote); });

  function openKeyboard() {
    let target = deepActive();
    if (!isTextInput(target)) {
      const search = [...document.querySelectorAll('input[type=search],input[name*=search i],input[placeholder*=recherch i],input[placeholder*=search i],input[aria-label*=recherch i],input[aria-label*=search i],[role=searchbox],input[type=text]')]
        .find(el => visArea(el.getBoundingClientRect()) > 0);
      if (search) {
        const c = centerOf(search.getBoundingClientRect());
        cx = c.x; cy = c.y; placeCursor();
        send({ cmd: 'mouse', kind: 'click', x: c.x, y: c.y });
        target = search;
      } else if (isYTTV()) {
        // YouTube TV a son propre clavier : on tape quand même là où il y a le focus
      } else {
        return toast(`Clique d’abord dans un champ de texte (${g('A')})`);
      }
    }
    const hidden = target && target.type === 'password';
    osk.open({
      title: hidden ? 'Mot de passe' : 'Saisie',
      value: '',
      placeholder: hidden ? 'Tape ton mot de passe…' : 'Tape ici…',
      onKey: evt => {
        if (evt.type === 'char') send({ cmd: 'text', text: evt.ch });
        else if (evt.type === 'backspace') key('Backspace');
      },
      onSubmit: () => key('Enter')
    });
    if (hidden) {
      // n'affiche pas le mot de passe en clair dans le champ du clavier
      const origRender = osk.render.bind(osk);
      osk.render = () => { const v = osk.value; osk.value = '•'.repeat(v.length); origRender(); osk.value = v; };
      osk.render();
      const prevClose = osk.close.bind(osk);
      osk.close = s => { osk.render = origRender; osk.close = prevClose; prevClose(s); };
    }
  }

  // ---------- Menu rapide ----------
  let menu = null;
  // ---------- Bloqueur de pubs (Anime-Sama) ----------
  let ad = null;
  const AD_CSS = `
    ins.adsbygoogle, .adsbygoogle, [id^="google_ads"], [id^="div-gpt-ad"], [class*="advert" i], [id*="advert" i],
    iframe[src*="doubleclick"], iframe[src*="googlesyndication"], iframe[src*="ads." i], a[href*="://ad." i],
    [class*="banner-ad" i], [id*="banner-ad" i], [class*="popunder" i],
    .ad-container, .ad-label, .pc-label, #pubCollee, #bannLeft, #bannRight, #bannBot, #squBot { display: none !important; }`;
  /** Encadrés marqués « Publicité » (pubs maison du site) : on masque le bloc qui contient l'étiquette. */
  function hideLabeledAds() {
    document.querySelectorAll('span, div, p, small').forEach(el => {
      if (el.children.length || el.dataset.tvAd) return;
      if (!/^(publicit[ée]|advertisement|sponsoris[ée])$/i.test((el.textContent || '').trim())) return;
      el.dataset.tvAd = '1';
      const box = el.parentElement;
      if (box && box !== document.body && box.getBoundingClientRect().width < innerWidth * 0.9) box.style.setProperty('display', 'none', 'important');
    });
  }
  function adArea(el) { const r = el.getBoundingClientRect(); return visArea(r) / (innerWidth * innerHeight); }
  /** Retire les calques invisibles plein écran qui volent les clics (une pub s'ouvre au premier clic). */
  function removeClickjackers() {
    if (!document.body) return;
    const suspects = [...document.body.children].flatMap(el => [el, ...el.children]);
    for (const el of suspects) {
      if (el === hostEl || el.tagName === 'VIDEO' || el.tagName === 'SCRIPT' || el.tagName === 'STYLE') continue;
      const cs = getComputedStyle(el);
      if (cs.position !== 'fixed' && cs.position !== 'absolute') continue;
      if ((parseInt(cs.zIndex, 10) || 0) < 1000 || adArea(el) < 0.5) continue;
      const invisible = +cs.opacity < 0.1 || (cs.backgroundColor === 'rgba(0, 0, 0, 0)' && !el.innerText.trim() && !el.querySelector('video,img,canvas'));
      if (el.tagName === 'IFRAME' || invisible) { el.remove(); ad.removed = (ad.removed || 0) + 1; }
    }
  }
  async function initAdblock() {
    const res = await send({ cmd: 'adblock:state', host: HOST });
    ad = res && res.ok ? res.r : null;
    if (!ad || !ad.site || !ad.enabled) return;
    const st = document.createElement('style');
    st.textContent = AD_CSS;
    (document.head || document.documentElement).appendChild(st);
    removeClickjackers(); hideLabeledAds();
    setInterval(() => { removeClickjackers(); hideLabeledAds(); }, 1500);
    setTimeout(() => toast('Bloqueur de pubs actif', 2200, 'shield', '#30d158'), 900);
  }
  async function toggleAdblock() {
    const on = !(ad && ad.enabled);
    toast(on ? 'Bloqueur de pubs activé' : 'Bloqueur de pubs désactivé', 1500, 'shield', on ? '#30d158' : '#8e8e93');
    await send({ cmd: 'adblock:set', enabled: on });
  }

  async function openMenu() {
    if (ad && ad.site) { const r = await send({ cmd: 'adblock:state', host: HOST }); if (r && r.ok) ad = Object.assign(ad, r.r); }
    const adItem = ad && ad.site ? [{
      ico: '🛡', label: ad.enabled
        ? `Bloqueur de pubs : activé${ad.blocked != null ? ` (${ad.blocked + (ad.removed || 0)} bloquées)` : ''}`
        : 'Bloqueur de pubs : désactivé',
      run: toggleAdblock
    }] : [];
    const items = [
      { ico: '⌂', label: 'Accueil TV Box', run: goHome },
      ...adItem,
      ...(powerAt ? [{ ico: '✕', label: 'Annuler l’extinction du PC', run: () => send({ cmd: 'power', a: 'cancel' }) }] : []),
      { ico: '←', label: 'Page précédente', run: () => history.back() },
      { ico: '⌨', label: 'Clavier', run: openKeyboard },
      { ico: '⛶', label: 'Plein écran vidéo', run: videoFullscreen },
      { ico: '↻', label: 'Recharger la page', run: () => send({ cmd: 'reload' }) },
      { ico: '▣', label: 'Mode fenêtre / plein écran', run: () => send({ cmd: 'toggleWindowFullscreen' }) },
      { ico: '⏻', label: 'Quitter TV Box', danger: true, run: () => send({ cmd: 'quit' }) }
    ];
    menu = { items, i: 0 };
    renderMenu();
    menuEl.classList.add('on');
  }
  function renderMenu() {
    menuEl.innerHTML = `<h3>Menu rapide</h3><p class="sub">${g('A')} Choisir &nbsp; ${g('B')} Fermer</p>` +
      menu.items.map((it, i) => `<div class="item ${it.danger ? 'danger' : ''} ${i === menu.i ? 'on' : ''}" data-i="${i}" style="--i:${i + 2}"><span class="ico">${it.ico}</span>${it.label}</div>`).join('');
    menuEl.querySelectorAll('.item').forEach(el => el.addEventListener('click', () => { menu.i = +el.dataset.i; pickMenu(); }));
  }
  function closeMenu() { menu = null; menuEl.classList.remove('on'); }
  function pickMenu() { const it = menu.items[menu.i]; closeMenu(); it.run(); }
  function menuButton(b) {
    if (b === 'UP') { menu.i = (menu.i - 1 + menu.items.length) % menu.items.length; renderMenu(); }
    else if (b === 'DOWN') { menu.i = (menu.i + 1) % menu.items.length; renderMenu(); }
    else if (b === 'A' || b === 'RIGHT') pickMenu();
    else if (b === 'B' || b === 'START' || b === 'LEFT') closeMenu();
  }

  // ---------- Manette ----------
  let homeFired = false;
  function onButton(b) {
    lastActivity = performance.now();
    if (osk.isOpen) { if (b === 'HOME') { osk.close(true); goHome(); } else osk.handle(b); return; }
    if (menu) return menuButton(b);
    if (b === 'B') return;                     // traité au relâchement (appui court = retour, long = accueil)
    switch (b) {
      case 'UP': case 'DOWN': case 'LEFT': case 'RIGHT':
        if (isYTTV()) return key('Arrow' + b[0] + b.slice(1).toLowerCase());
        if (watching() && performance.now() - lastMove > 2500) {
          if (b === 'LEFT') return seek(-10);
          if (b === 'RIGHT') return seek(10);
          return volume(b === 'UP' ? 0.1 : -0.1);
        }
        return dpadNav(b);
      case 'A':
        if (isYTTV() && !cursorShown) return key('Enter');
        if (watching() && !cursorShown) {
          const skip = [...document.querySelectorAll('button,[role=button]')].find(el => /^(passer|ignorer|skip)\b/i.test((el.innerText || el.getAttribute('aria-label') || '').trim()) && visArea(el.getBoundingClientRect()) > 0);
          if (skip) { const c = centerOf(skip.getBoundingClientRect()); cx = c.x; cy = c.y; return click(); }
          return playPause();
        }
        return click();
      case 'X': return playPause();
      case 'Y': return openKeyboard();
      case 'L1': return seek(-10);
      case 'R1': return seek(10);
      case 'L2': return volume(-0.1);
      case 'R2': return volume(0.1);
      case 'L3': case 'R3': case 'SELECT': return videoFullscreen();
      case 'START': return openMenu();
      case 'HOME': return goHome();
      case 'TOUCHPAD': return openMenu();
      default: return;
    }
  }
  function onRelease(b, info) {
    if (b !== 'B') return;
    if (homeFired) { homeFired = false; return; }
    if (osk.isOpen) return osk.handle('B');
    if (menu) return closeMenu();
    if (info.heldMs < 650) back();
  }
  function onHold(b, ms) {
    if (b === 'B' && ms > 650 && !homeFired && !osk.isOpen && !menu) { homeFired = true; goHome(); }
  }

  function onFrame(s, dt) {
    const now = performance.now();
    const scale = Math.max(0.6, innerWidth / 1920);
    // Stick gauche → curseur libre
    if ((s.lx || s.ly) && !menu && !osk.isOpen) {
      const m = Math.min(1, Math.hypot(s.lx, s.ly));
      const speed = (180 + 2100 * Math.pow(m, 2.4)) * scale;
      cx = Math.max(0, Math.min(innerWidth - 1, cx + (s.lx / m) * m * speed * dt));
      cy = Math.max(0, Math.min(innerHeight - 1, cy + (s.ly / m) * m * speed * dt));
      snapped = null;
      lastMove = lastActivity = now;
      if (!cursorShown) showCursor(true);
      sendMove();
    } else if (dirty) sendMove(true);
    // Stick gauche dans les menus → comme la croix
    if ((menu || osk.isOpen) && (Math.abs(s.lx) > 0.6 || Math.abs(s.ly) > 0.6)) {
      if (!onFrame.navAt || now > onFrame.navAt) {
        onFrame.navAt = now + (onFrame.navAt && now - onFrame.navAt < 80 ? 120 : 320);
        const b = Math.abs(s.lx) > Math.abs(s.ly) ? (s.lx > 0 ? 'RIGHT' : 'LEFT') : (s.ly > 0 ? 'DOWN' : 'UP');
        onButton(b);
      }
    } else if (menu || osk.isOpen) onFrame.navAt = 0;
    // Stick droit → défilement
    if ((s.rx || s.ry) && !menu && !osk.isOpen) {
      wheelX += s.rx * Math.abs(s.rx) * 2600 * scale * dt;
      wheelY += s.ry * Math.abs(s.ry) * 2600 * scale * dt;
      lastActivity = now;
      if (now - lastWheel > 40 && (Math.abs(wheelX) > 1 || Math.abs(wheelY) > 1)) {
        lastWheel = now;
        send({ cmd: 'mouse', kind: 'wheel', x: cx, y: cy, dx: Math.round(wheelX), dy: Math.round(wheelY) });
        wheelX = wheelY = 0;
      }
    }
    // Suivi de l'élément sélectionné à la croix
    if (snapped) {
      if (!snapped.isConnected) { snapped = null; }
      else {
        const r = snapped.getBoundingClientRect();
        const c = centerOf(r);
        cx += (c.x - cx) * Math.min(1, dt * 16);
        cy += (c.y - cy) * Math.min(1, dt * 16);
        const pad = 4;
        Object.assign(ringEl.style, { left: (r.left - pad) + 'px', top: (r.top - pad) + 'px', width: (r.width + pad * 2) + 'px', height: (r.height + pad * 2) + 'px' });
        ringEl.style.borderRadius = Math.min(18, Math.max(8, Math.min(r.width, r.height) / 6)) + 'px';
      }
    }
    ringEl.classList.toggle('on', !!snapped && cursorShown);
    cursorEl.classList.toggle('small', !!snapped);
    // Cache le curseur quand on ne touche à rien (surtout pendant une vidéo)
    if (cursorShown && now - lastActivity > (watching() ? 2500 : 8000)) { showCursor(false); snapped = null; }
    placeCursor();
  }

  // ---------- Télécommande / clavier ----------
  window.addEventListener('keydown', e => {
    if (!e.isTrusted) return;
    if (osk.isOpen) {
      // Le vrai clavier tape directement dans le site ; on ne garde que Échap pour fermer
      if (e.key === 'Escape') { osk.close(); e.preventDefault(); e.stopImmediatePropagation(); }
      return;
    }
    if (menu) {
      const map = { ArrowUp: 'UP', ArrowDown: 'DOWN', ArrowLeft: 'LEFT', ArrowRight: 'RIGHT', Enter: 'A', Escape: 'B', Backspace: 'B', ContextMenu: 'START' };
      if (map[e.key]) { menuButton(map[e.key]); e.preventDefault(); e.stopImmediatePropagation(); }
      return;
    }
    if (e.key === 'BrowserHome' || (e.key === 'Home' && e.altKey)) { e.preventDefault(); goHome(); }
    else if (e.key === 'ContextMenu' || e.key === 'F1') { e.preventDefault(); e.stopImmediatePropagation(); openMenu(); }
    else if (e.key === 'BrowserBack' && history.length <= 1) { e.preventDefault(); goHome(); }
  }, true);

  // ---------- Démarrage ----------
  function start() {
    mount();
    placeCursor();
    try {
      chrome.storage.local.get('padKind', r => { if (r && r.padKind) TVPad.setKind(r.padKind); });
    } catch (e) {}
    TVPad.onChange((kind, ev) => {
      if (kind) try { chrome.storage.local.set({ padKind: kind }); } catch (e) {}
      if (ev === 'connected' && !sessionStorage.getItem('tvbox.hint')) {
        sessionStorage.setItem('tvbox.hint', '1');
        toast(`<span>${g('A')} Clic</span><span>${g('B')} Retour</span><span>Maintenir ${g('B')} : accueil</span><span>${g('START')} Menu</span>`, 5000, 'pad', '#30d158');
      }
      if (menu) renderMenu();
      if (osk.isOpen) osk.render();
    });
    TVPad.create({ onButton, onRelease, onHold, onFrame });
    initAdblock();
  }
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start, { once: true });
})();
