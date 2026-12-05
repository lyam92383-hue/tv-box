/* TV Box — lecture manette (Gamepad API) partagée par le lanceur et les sites.
 * Normalise les boutons (mapping "standard"), gère la répétition des directions
 * et détecte le type de manette (PlayStation / Xbox / autre) pour les icônes. */
(function () {
  if (window.TVPad) return;

  const NAMES = ['A', 'B', 'X', 'Y', 'L1', 'R1', 'L2', 'R2', 'SELECT', 'START', 'L3', 'R3', 'UP', 'DOWN', 'LEFT', 'RIGHT', 'HOME', 'TOUCHPAD'];
  const DIRS = new Set(['UP', 'DOWN', 'LEFT', 'RIGHT']);
  const REPEAT_DELAY = 380;
  const REPEAT_RATE = 105;
  const DEADZONE = 0.18;

  function padKind(id) {
    id = (id || '').toLowerCase();
    if (/sony|dualsense|dualshock|playstation|054c/.test(id)) return 'ps';
    if (/xbox|xinput|045e|microsoft/.test(id)) return 'xbox';
    if (/nintendo|057e|switch|joy-con/.test(id)) return 'nintendo';
    return 'generic';
  }

  const GLYPHS = {
    ps: { A: ['✕', '#7aa7ff'], B: ['○', '#ff6b6b'], X: ['□', '#ff8ad8'], Y: ['△', '#4be3b0'], START: ['Options'], SELECT: ['Create'], HOME: ['PS'], L1: ['L1'], R1: ['R1'], L2: ['L2'], R2: ['R2'], L3: ['L3'], R3: ['R3'] },
    xbox: { A: ['A', '#5fd35f'], B: ['B', '#ff5b5b'], X: ['X', '#4aa3ff'], Y: ['Y', '#ffd23f'], START: ['Menu'], SELECT: ['Vue'], HOME: ['Xbox'], L1: ['LB'], R1: ['RB'], L2: ['LT'], R2: ['RT'], L3: ['LS'], R3: ['RS'] },
    nintendo: { A: ['B'], B: ['A'], X: ['Y'], Y: ['X'], START: ['+'], SELECT: ['−'], HOME: ['⌂'], L1: ['L'], R1: ['R'], L2: ['ZL'], R2: ['ZR'], L3: ['L3'], R3: ['R3'] }
  };
  GLYPHS.generic = GLYPHS.xbox;
  const KEY_GLYPHS = { A: 'Entrée', B: 'Échap', X: 'Espace', Y: 'Clavier', START: 'Menu', HOME: 'Accueil' };

  const state = {
    kind: null,        // type de la dernière manette utilisée
    lastInput: 'keyboard',
    listeners: new Set()
  };

  function readPad(gp) {
    const b = {};
    const ax = gp.axes || [];
    if (gp.mapping === 'standard') {
      NAMES.forEach((n, i) => {
        const btn = gp.buttons[i];
        if (!btn) return;
        const v = typeof btn === 'object' ? btn.value : btn;
        b[n] = (typeof btn === 'object' ? btn.pressed : btn > 0.5) || v > 0.5;
        if (n === 'L2' || n === 'R2') b[n + 'v'] = v;
      });
    } else {
      // Manettes non reconnues : 4 premiers boutons + croix sur l'axe "hat" (souvent axes[9])
      ['A', 'B', 'X', 'Y', 'L1', 'R1', 'L2', 'R2', 'SELECT', 'START', 'L3', 'R3'].forEach((n, i) => {
        const btn = gp.buttons[i];
        if (btn) b[n] = btn.pressed || btn.value > 0.5;
      });
      const hat = ax[9];
      if (typeof hat === 'number' && hat >= -1.05 && hat <= 1.05) {
        const s = Math.round((hat + 1) * 3.5); // 0=haut ... 7=haut-gauche, >7 = rien
        b.UP = s === 0 || s === 1 || s === 7;
        b.RIGHT = s >= 1 && s <= 3;
        b.DOWN = s >= 3 && s <= 5;
        b.LEFT = s >= 5 && s <= 7;
      }
    }
    const dz = v => (Math.abs(v || 0) < DEADZONE ? 0 : v);
    return {
      buttons: b,
      lx: dz(ax[0]), ly: dz(ax[1]),
      rx: dz(ax[2]), ry: dz(ax[3]),
      rawLx: ax[0] || 0, rawLy: ax[1] || 0
    };
  }

  /**
   * Crée une boucle de lecture.
   * opts.onButton(name, {repeat}) — appui (et répétition pour les directions)
   * opts.onRelease(name, {heldMs})
   * opts.onFrame(state, dt) — chaque image, avec sticks
   * opts.stickAsDpad — le stick gauche agit comme la croix (lanceur)
   */
  function create(opts) {
    const prev = {};
    const pressedAt = {};
    const nextRepeat = {};
    let last = performance.now();
    let running = true;
    let raf;

    function frame(now) {
      if (!running) return;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      let pads = [];
      try { pads = navigator.getGamepads ? navigator.getGamepads() : []; } catch (e) { pads = []; }
      // Fusionne toutes les manettes connectées
      const merged = { buttons: {}, lx: 0, ly: 0, rx: 0, ry: 0, rawLx: 0, rawLy: 0, any: false };
      for (const gp of pads) {
        if (!gp || !gp.connected) continue;
        const s = readPad(gp);
        let active = false;
        for (const k in s.buttons) { if (s.buttons[k] === true) { merged.buttons[k] = true; active = true; } else if (typeof s.buttons[k] === 'number') merged.buttons[k] = Math.max(merged.buttons[k] || 0, s.buttons[k]); }
        for (const k of ['lx', 'ly', 'rx', 'ry', 'rawLx', 'rawLy']) if (Math.abs(s[k]) > Math.abs(merged[k])) { merged[k] = s[k]; if (k !== 'rawLx' && k !== 'rawLy' && s[k]) active = true; }
        if (active) {
          const kind = padKind(gp.id);
          if (state.kind !== kind || state.lastInput !== 'pad') { state.kind = kind; state.lastInput = 'pad'; notify(); }
        }
        merged.any = true;
      }
      if (opts.stickAsDpad) {
        const T = 0.6;
        if (Math.abs(merged.lx) > Math.abs(merged.ly)) {
          if (merged.lx < -T) merged.buttons.LEFT = true;
          if (merged.lx > T) merged.buttons.RIGHT = true;
        } else {
          if (merged.ly < -T) merged.buttons.UP = true;
          if (merged.ly > T) merged.buttons.DOWN = true;
        }
      }
      for (const n of NAMES) {
        const down = !!merged.buttons[n];
        if (down && !prev[n]) {
          pressedAt[n] = now;
          nextRepeat[n] = now + REPEAT_DELAY;
          opts.onButton && opts.onButton(n, { repeat: false });
        } else if (down && prev[n] && DIRS.has(n) && now >= nextRepeat[n]) {
          nextRepeat[n] = now + REPEAT_RATE;
          opts.onButton && opts.onButton(n, { repeat: true });
        } else if (!down && prev[n]) {
          opts.onRelease && opts.onRelease(n, { heldMs: now - (pressedAt[n] || now) });
        }
        if (down && prev[n] && opts.onHold) opts.onHold(n, now - pressedAt[n]);
        prev[n] = down;
      }
      opts.onFrame && opts.onFrame(merged, dt);
      raf = requestAnimationFrame(frame);
    }
    raf = requestAnimationFrame(frame);
    return { stop() { running = false; cancelAnimationFrame(raf); } };
  }

  function notify() { state.listeners.forEach(fn => { try { fn(state.kind, state.lastInput); } catch (e) {} }); }

  window.addEventListener('gamepadconnected', e => {
    state.kind = padKind(e.gamepad.id);
    state.lastInput = 'pad';
    notify();
    state.listeners.forEach(fn => { try { fn(state.kind, 'connected', e.gamepad.id); } catch (err) {} });
  });
  window.addEventListener('keydown', () => {
    if (state.lastInput !== 'keyboard') { state.lastInput = 'keyboard'; notify(); }
  }, true);

  /** Renvoie le HTML d'une icône de bouton adaptée à la manette utilisée. */
  function glyph(name) {
    if (state.lastInput === 'keyboard' || !state.kind) {
      return `<span class="tvg tvg-key">${KEY_GLYPHS[name] || name}</span>`;
    }
    const g = (GLYPHS[state.kind] || GLYPHS.generic)[name] || [name];
    const round = ['A', 'B', 'X', 'Y'].includes(name);
    const color = g[1] ? `style="color:${g[1]}"` : '';
    return `<span class="tvg ${round ? 'tvg-round' : 'tvg-pill'}" ${color}>${g[0]}</span>`;
  }

  function prettyName(id) {
    const k = padKind(id);
    return { ps: 'Manette PlayStation', xbox: 'Manette Xbox', nintendo: 'Manette Nintendo' }[k] || 'Manette';
  }

  window.TVPad = {
    create,
    glyph,
    prettyName,
    onChange(fn) { state.listeners.add(fn); return () => state.listeners.delete(fn); },
    setKind(kind) { if (!kind || state.kind) return; state.kind = kind; state.lastInput = 'pad'; notify(); },
    get kind() { return state.kind; },
    get lastInput() { return state.lastInput; }
  };
})();
