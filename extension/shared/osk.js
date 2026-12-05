/* TV Box — clavier virtuel AZERTY navigable à la manette. */
(function () {
  if (window.TVKeyboard) return;

  const LOWER = [
    ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'],
    ['a', 'z', 'e', 'r', 't', 'y', 'u', 'i', 'o', 'p'],
    ['q', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l', 'm'],
    ['⇧', 'w', 'x', 'c', 'v', 'b', 'n', "'", '-', '⌫'],
    ['@', '.', '/', ':', 'ESPACE', 'é', 'OK']
  ];
  const WIDE = { ESPACE: 3, OK: 2 };

  const CSS = `
  .osk-wrap{position:fixed;left:0;right:0;bottom:0;display:flex;justify-content:center;padding:0 0 3vh;z-index:10;pointer-events:auto;
    animation:osk-in .28s cubic-bezier(.2,.9,.3,1.2)}
  @keyframes osk-in{from{transform:translateY(40%);opacity:0}to{transform:none;opacity:1}}
  .osk{background:rgba(28,28,34,.82);backdrop-filter:blur(30px) saturate(1.6);-webkit-backdrop-filter:blur(30px) saturate(1.6);
    border:1px solid rgba(255,255,255,.12);border-radius:28px;padding:22px 24px 24px;box-shadow:0 30px 80px rgba(0,0,0,.55);
    font-family:-apple-system,"SF Pro Display","Segoe UI Variable Display","Segoe UI",system-ui,sans-serif;color:#fff;min-width:min(900px,92vw)}
  .osk-title{font-size:15px;opacity:.6;margin:0 4px 8px;letter-spacing:.02em}
  .osk-field{background:rgba(255,255,255,.08);border-radius:14px;padding:14px 18px;font-size:26px;min-height:34px;margin-bottom:16px;
    white-space:nowrap;overflow:hidden;text-overflow:ellipsis;direction:ltr}
  .osk-field .caret{display:inline-block;width:2px;height:28px;background:#fff;vertical-align:-4px;margin-left:2px;animation:osk-blink 1s steps(1) infinite}
  .osk-field .ph{opacity:.35}
  @keyframes osk-blink{50%{opacity:0}}
  .osk-row{display:grid;grid-template-columns:repeat(10,1fr);gap:8px;margin-top:8px}
  .osk-key{height:58px;border-radius:14px;background:rgba(255,255,255,.09);display:flex;align-items:center;justify-content:center;
    font-size:24px;font-weight:500;transition:transform .12s,background .12s,color .12s;user-select:none;cursor:pointer}
  .osk-key.small{font-size:16px;font-weight:600;letter-spacing:.04em}
  .osk-key.on{background:#fff;color:#111;transform:scale(1.1);box-shadow:0 10px 30px rgba(0,0,0,.45)}
  .osk-key.ok{background:rgba(10,132,255,.55)}
  .osk-key.ok.on{background:#fff}
  .osk-key.shift-on{color:#0a84ff}
  .osk-help{display:flex;gap:22px;justify-content:center;margin-top:16px;font-size:14px;opacity:.7}
  .osk-help span{display:inline-flex;align-items:center;gap:7px}
  `;

  class TVKeyboard {
    /** root : élément ou ShadowRoot où afficher le clavier. */
    constructor(root) {
      this.root = root;
      this.isOpen = false;
      this.r = 1; this.c = 4; this.shift = false;
      this.value = '';
      const style = document.createElement('style');
      style.textContent = CSS;
      root.appendChild(style);
    }

    /** opts: {title, value, placeholder, onKey(evt), onSubmit(value), onClose()} */
    open(opts = {}) {
      this.opts = opts;
      this.value = opts.value || '';
      this.shift = false;
      this.isOpen = true;
      if (!this.el) {
        this.el = document.createElement('div');
        this.el.className = 'osk-wrap';
        this.el.addEventListener('mousedown', e => e.preventDefault());
        this.root.appendChild(this.el);
      }
      this.el.style.display = '';
      this.render();
    }

    close(silent) {
      if (!this.isOpen) return;
      this.isOpen = false;
      if (this.el) this.el.style.display = 'none';
      if (!silent && this.opts && this.opts.onClose) this.opts.onClose();
    }

    layout() {
      return LOWER.map(row => row.map(k => (this.shift && k.length === 1 ? k.toUpperCase() : k)));
    }

    render() {
      const rows = this.layout();
      this.r = Math.min(this.r, rows.length - 1);
      this.c = Math.min(this.c, rows[this.r].length - 1);
      const g = n => (window.TVPad ? window.TVPad.glyph(n) : n);
      const esc = s => s.replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
      const field = this.value
        ? esc(this.value) + '<span class="caret"></span>'
        : `<span class="caret"></span><span class="ph">${esc(this.opts.placeholder || 'Tape ici…')}</span>`;
      this.el.innerHTML = `
        <div class="osk">
          ${this.opts.title ? `<div class="osk-title">${esc(this.opts.title)}</div>` : ''}
          <div class="osk-field">${field}</div>
          ${rows.map((row, ri) => `<div class="osk-row">${row.map((k, ci) => {
            const w = WIDE[k] ? `style="grid-column:span ${WIDE[k]}"` : '';
            const cls = ['osk-key', k.length > 1 && k !== '⇧' && k !== '⌫' ? 'small' : '', k === 'OK' ? 'ok' : '',
              ri === this.r && ci === this.c ? 'on' : '', k === '⇧' && this.shift ? 'shift-on' : ''].join(' ');
            return `<div class="${cls}" data-r="${ri}" data-c="${ci}" ${w}>${k === 'ESPACE' ? 'espace' : esc(k)}</div>`;
          }).join('')}</div>`).join('')}
          <div class="osk-help"><span>${g('Y')} Effacer</span><span>${g('X')} Espace</span><span>${g('START')} Valider</span><span>${g('B')} Fermer</span></div>
        </div>`;
      this.el.querySelectorAll('.osk-key').forEach(k => {
        k.addEventListener('click', () => { this.r = +k.dataset.r; this.c = +k.dataset.c; this.press(); });
      });
    }

    emit(evt) {
      if (evt.type === 'char') this.value += evt.ch;
      else if (evt.type === 'backspace') this.value = this.value.slice(0, -1);
      if (this.opts.onKey) this.opts.onKey(evt);
    }

    press() {
      const k = this.layout()[this.r][this.c];
      if (k === '⇧') { this.shift = !this.shift; }
      else if (k === '⌫') this.emit({ type: 'backspace' });
      else if (k === 'ESPACE') this.emit({ type: 'char', ch: ' ' });
      else if (k === 'OK') { this.submit(); return; }
      else {
        this.emit({ type: 'char', ch: k });
        if (this.shift) this.shift = false;
      }
      this.render();
    }

    submit() {
      const v = this.value;
      const cb = this.opts.onSubmit;
      this.close(true);
      if (cb) cb(v);
    }

    move(dr, dc) {
      const rows = this.layout();
      if (dr) {
        // garde la position horizontale "visuelle" en tenant compte des touches larges
        const x = this.colX(this.r, this.c);
        this.r = (this.r + dr + rows.length) % rows.length;
        this.c = this.colFromX(this.r, x);
      } else {
        const n = rows[this.r].length;
        this.c = (this.c + dc + n) % n;
      }
      this.render();
    }

    colX(r, c) {
      let x = 0;
      const row = this.layout()[r];
      for (let i = 0; i < c; i++) x += WIDE[row[i]] || 1;
      return x + ((WIDE[row[c]] || 1) - 1) / 2;
    }

    colFromX(r, x) {
      const row = this.layout()[r];
      let acc = 0;
      for (let i = 0; i < row.length; i++) {
        const w = WIDE[row[i]] || 1;
        if (x < acc + w) return i;
        acc += w;
      }
      return row.length - 1;
    }

    /** Traite un bouton manette. Renvoie true si consommé. */
    handle(btn) {
      if (!this.isOpen) return false;
      switch (btn) {
        case 'UP': this.move(-1, 0); break;
        case 'DOWN': this.move(1, 0); break;
        case 'LEFT': this.move(0, -1); break;
        case 'RIGHT': this.move(0, 1); break;
        case 'A': this.press(); break;
        case 'Y': this.emit({ type: 'backspace' }); this.render(); break;
        case 'X': this.emit({ type: 'char', ch: ' ' }); this.render(); break;
        case 'START': case 'R3': this.submit(); break;
        case 'L1': this.shift = !this.shift; this.render(); break;
        case 'B': this.close(); break;
        default: break;
      }
      return true;
    }

    /** Saisie au vrai clavier pendant que le clavier virtuel est ouvert (mode "valeur"). */
    handleKey(e) {
      if (!this.isOpen) return false;
      if (e.key === 'Escape') { this.close(); return true; }
      if (e.key === 'Enter') { this.submit(); return true; }
      if (e.key === 'Backspace') { this.emit({ type: 'backspace' }); this.render(); return true; }
      if (e.key.startsWith('Arrow')) {
        ({ ArrowUp: () => this.move(-1, 0), ArrowDown: () => this.move(1, 0), ArrowLeft: () => this.move(0, -1), ArrowRight: () => this.move(0, 1) })[e.key]();
        return true;
      }
      if (e.key.length === 1 && !e.ctrlKey && !e.metaKey) { this.emit({ type: 'char', ch: e.key }); this.render(); return true; }
      return false;
    }
  }

  window.TVKeyboard = TVKeyboard;
})();
