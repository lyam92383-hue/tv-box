/* TV Box — effets visuels en JavaScript pur.
 * Inspirés de React Bits (Aurora, BlurText, ShinyText, ClickSpark, Noise),
 * VengeanceUI (Border Beam, Glass Dock, Animated Number, Reveal Loader)
 * et Skiper UI (Dynamic Island). Réécrits sans React pour tourner dans l'extension. */
(function () {
  if (window.TVFX) return;

  /* ---------------- Aurora (fond WebGL animé) ---------------- */
  const VERT = `attribute vec2 p; void main(){ gl_Position = vec4(p, 0.0, 1.0); }`;
  const FRAG = `
  precision highp float;
  uniform vec2 uRes; uniform float uTime;
  uniform vec3 uC0; uniform vec3 uC1; uniform vec3 uC2; uniform float uAmp;
  vec3 permute(vec3 x){ return mod(((x*34.0)+1.0)*x, 289.0); }
  float snoise(vec2 v){
    const vec4 C = vec4(0.211324865405187, 0.366025403784439, -0.577350269189626, 0.024390243902439);
    vec2 i = floor(v + dot(v, C.yy)); vec2 x0 = v - i + dot(i, C.xx);
    vec2 i1 = (x0.x > x0.y) ? vec2(1.0,0.0) : vec2(0.0,1.0);
    vec4 x12 = x0.xyxy + C.xxzz; x12.xy -= i1; i = mod(i, 289.0);
    vec3 p = permute(permute(i.y + vec3(0.0, i1.y, 1.0)) + i.x + vec3(0.0, i1.x, 1.0));
    vec3 m = max(0.5 - vec3(dot(x0,x0), dot(x12.xy,x12.xy), dot(x12.zw,x12.zw)), 0.0);
    m = m*m; m = m*m;
    vec3 x = 2.0*fract(p*C.www) - 1.0; vec3 h = abs(x) - 0.5; vec3 ox = floor(x + 0.5); vec3 a0 = x - ox;
    m *= 1.79284291400159 - 0.85373472095314*(a0*a0 + h*h);
    vec3 g; g.x = a0.x*x0.x + h.x*x0.y; g.yz = a0.yz*x12.xz + h.yz*x12.yw;
    return 130.0*dot(m, g);
  }
  vec3 ramp(float t){
    t = clamp(t, 0.0, 1.0);
    return t < 0.5 ? mix(uC0, uC1, t*2.0) : mix(uC1, uC2, (t-0.5)*2.0);
  }
  void main(){
    vec2 uv = gl_FragCoord.xy / uRes;
    float x = uv.x * uRes.x / uRes.y;
    float t = uTime * 0.12;
    vec3 col = vec3(0.0); float cover = 0.0;
    for (int k = 0; k < 3; k++) {
      float l = float(k);
      float w = snoise(vec2(x*0.55 + t*(0.6 - l*0.12) + l*7.3, t*0.5 + l*3.1)) * 0.6
              + snoise(vec2(x*1.4 - t*0.4 + l*11.0, t*0.8 - l)) * 0.25;
      float hem = 0.42 + l*0.11 + w * 0.17 * uAmp;
      float d = uv.y - hem;
      float band = smoothstep(-0.35 - l*0.05, 0.02, d) * (1.0 - smoothstep(0.0, 0.28 + l*0.1, d));
      float streak = 0.75 + 0.25*snoise(vec2(x*6.0 + l*5.0, uv.y*2.0 + t*2.0));
      float a = band * streak * (k == 0 ? 0.95 : 0.55 / l);
      vec3 tint = ramp(uv.x + 0.15*sin(t*1.7 + l*2.0) + l*0.12);
      col = 1.0 - (1.0 - col) * (1.0 - tint * a);
      cover = 1.0 - (1.0 - cover) * (1.0 - a);
    }
    float vign = smoothstep(1.25, 0.2, length((uv - vec2(0.5, 0.45)) * vec2(1.0, 1.25)));
    gl_FragColor = vec4(col * vign, 1.0);
  }`;

  function hexToRgb(h) {
    if (h.startsWith('rgb')) return h.match(/\d+/g).slice(0, 3).map(n => n / 255);
    h = h.replace('#', '');
    if (h.length === 3) h = h.split('').map(c => c + c).join('');
    const n = parseInt(h.slice(0, 6), 16);
    return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255];
  }

  function aurora(canvas, opts = {}) {
    const gl = canvas.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'low-power' });
    if (!gl) return null;
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
    const prog = gl.createProgram();
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
    gl.useProgram(prog);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'p');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const U = n => gl.getUniformLocation(prog, n);
    const uRes = U('uRes'), uTime = U('uTime'), uC = [U('uC0'), U('uC1'), U('uC2')], uAmp = U('uAmp');
    const scale = opts.scale || 0.5;
    let cur = [[0.1, 0.1, 0.2], [0.2, 0.3, 0.9], [0.6, 0.2, 0.9]];
    let target = cur.map(c => c.slice());
    let raf, t0 = performance.now(), last = t0;

    function resize() {
      canvas.width = Math.max(2, Math.round(innerWidth * scale));
      canvas.height = Math.max(2, Math.round(innerHeight * scale));
      gl.viewport(0, 0, canvas.width, canvas.height);
    }
    resize();
    addEventListener('resize', resize);

    function frame(now) {
      const dt = Math.min(0.1, (now - last) / 1000); last = now;
      const k = 1 - Math.exp(-dt * 2.2);
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) cur[i][j] += (target[i][j] - cur[i][j]) * k;
      gl.uniform2f(uRes, canvas.width, canvas.height);
      gl.uniform1f(uTime, (now - t0) / 1000);
      gl.uniform1f(uAmp, 1.0);
      cur.forEach((c, i) => gl.uniform3f(uC[i], c[0], c[1], c[2]));
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      raf = requestAnimationFrame(frame);
    }
    raf = requestAnimationFrame(frame);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) cancelAnimationFrame(raf); else { last = performance.now(); raf = requestAnimationFrame(frame); }
    });
    return {
      setColors(cols) { target = cols.map(hexToRgb); },
      jump(cols) { target = cols.map(hexToRgb); cur = target.map(c => c.slice()); }
    };
  }

  /* ---------------- BlurText / SplitText (apparition mot par mot) ---------------- */
  function blurText(el, text, opts = {}) {
    const by = opts.by || 'words';
    const delay = opts.delay ?? 35;
    const parts = by === 'letters' ? [...text] : text.split(/(\s+)/);
    el.textContent = '';
    el.setAttribute('aria-label', text);
    let i = 0;
    for (const part of parts) {
      if (/^\s+$/.test(part)) { el.appendChild(document.createTextNode(part)); continue; }
      const s = document.createElement('span');
      s.className = 'fx-blur';
      s.setAttribute('aria-hidden', 'true');
      s.textContent = part;
      s.style.animationDelay = (opts.start || 0) + i++ * delay + 'ms';
      el.appendChild(s);
    }
  }

  /* ---------------- ClickSpark (étincelles) ---------------- */
  let sparkCanvas, sctx, sparks = [], sparkRaf;
  function spark(x, y, opts = {}) {
    if (!sparkCanvas) {
      sparkCanvas = document.createElement('canvas');
      sparkCanvas.className = 'fx-sparks';
      document.body.appendChild(sparkCanvas);
      sctx = sparkCanvas.getContext('2d');
    }
    sparkCanvas.width = innerWidth * devicePixelRatio;
    sparkCanvas.height = innerHeight * devicePixelRatio;
    const n = opts.count || 14, color = opts.color || '#fff', radius = opts.radius || 90;
    const now = performance.now();
    for (let i = 0; i < n; i++) {
      sparks.push({ x, y, a: (Math.PI * 2 * i) / n + Math.random() * 0.25, t0: now + Math.random() * 40, color, radius: radius * (0.7 + Math.random() * 0.5), size: opts.size || 16 });
    }
    if (!sparkRaf) sparkRaf = requestAnimationFrame(drawSparks);
  }
  function drawSparks(now) {
    const d = devicePixelRatio;
    sctx.clearRect(0, 0, sparkCanvas.width, sparkCanvas.height);
    sparks = sparks.filter(s => now - s.t0 < 520);
    for (const s of sparks) {
      const p = Math.max(0, (now - s.t0) / 520);
      const e = 1 - Math.pow(1 - p, 3);
      const r = e * s.radius, len = s.size * (1 - p);
      const x1 = s.x + Math.cos(s.a) * r, y1 = s.y + Math.sin(s.a) * r;
      const x2 = s.x + Math.cos(s.a) * (r + len), y2 = s.y + Math.sin(s.a) * (r + len);
      sctx.strokeStyle = s.color;
      sctx.globalAlpha = 1 - p * 0.6;
      sctx.lineWidth = 3 * d;
      sctx.lineCap = 'round';
      sctx.beginPath(); sctx.moveTo(x1 * d, y1 * d); sctx.lineTo(x2 * d, y2 * d); sctx.stroke();
    }
    if (sparks.length) sparkRaf = requestAnimationFrame(drawSparks);
    else { sparkRaf = null; sctx.clearRect(0, 0, sparkCanvas.width, sparkCanvas.height); }
  }

  /* ---------------- Animated Number (chiffres qui roulent) ---------------- */
  function rollingText(el) {
    let prev = '';
    return function set(text) {
      if (text === prev) return;
      const old = prev; prev = text;
      if (el.children.length !== text.length) {
        el.innerHTML = [...text].map(ch => /\d/.test(ch)
          ? `<span class="fx-roll"><span class="fx-roll-in">${ch}</span></span>`
          : `<span class="fx-roll-sep">${ch}</span>`).join('');
        return;
      }
      [...text].forEach((ch, i) => {
        const slot = el.children[i];
        if (!slot.classList.contains('fx-roll') || old[i] === ch) return;
        const out = slot.firstElementChild;
        const inn = document.createElement('span');
        inn.className = 'fx-roll-in fx-roll-enter';
        inn.textContent = ch;
        out.classList.add('fx-roll-leave');
        slot.appendChild(inn);
        setTimeout(() => out.remove(), 650);
      });
    };
  }

  /* ---------------- Dynamic Island (notifications) ---------------- */
  function island(container) {
    const el = document.createElement('div');
    el.className = 'fx-island';
    el.innerHTML = '<div class="fx-island-ico"></div><div class="fx-island-txt"></div>';
    container.appendChild(el);
    let timer;
    return function show(text, opts = {}) {
      el.querySelector('.fx-island-ico').innerHTML = opts.icon || '';
      el.querySelector('.fx-island-ico').style.display = opts.icon ? '' : 'none';
      el.querySelector('.fx-island-txt').innerHTML = text;
      el.style.setProperty('--island-accent', opts.color || '#0a84ff');
      el.classList.remove('open');
      void el.offsetWidth;
      el.classList.add('open');
      clearTimeout(timer);
      timer = setTimeout(() => el.classList.remove('open'), opts.ms || 2800);
    };
  }

  const ICONS = {
    pad: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M7.5 6h9a5.5 5.5 0 0 1 5.3 7l-1.2 4.3a2.6 2.6 0 0 1-4.5 1L14.7 16H9.3l-1.4 2.3a2.6 2.6 0 0 1-4.5-1L2.2 13A5.5 5.5 0 0 1 7.5 6Zm-.5 3.2a.8.8 0 0 0-.8.8v1.2H5a.8.8 0 0 0 0 1.6h1.2V14a.8.8 0 0 0 1.6 0v-1.2H9a.8.8 0 0 0 0-1.6H7.8V10a.8.8 0 0 0-.8-.8Zm9.6.3a1 1 0 1 0 0 2 1 1 0 0 0 0-2Zm-2 2.2a1 1 0 1 0 0 2 1 1 0 0 0 0-2Z"/></svg>',
    check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
    info: '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="12" r="10" opacity=".25"/><rect x="11" y="10" width="2" height="7" rx="1"/><circle cx="12" cy="7.3" r="1.3"/></svg>',
    power: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M12 3v8"/><path d="M6.3 6.8a8 8 0 1 0 11.4 0"/></svg>',
    shield: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2.5 4 5.6v6c0 5 3.4 9.1 8 10.4 4.6-1.3 8-5.4 8-10.4v-6Zm-1.2 13.4-3.6-3.6 1.4-1.4 2.2 2.2 4.8-4.8 1.4 1.4Z"/></svg>',
    home: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 3.2 2.5 11h2.8v9h5v-6h3.4v6h5v-9h2.8z"/></svg>'
  };

  window.TVFX = { aurora, blurText, spark, rollingText, island, ICONS, hexToRgb };
})();
