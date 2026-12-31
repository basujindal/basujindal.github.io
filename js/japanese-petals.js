// Sakura petal physics — notched bezier petals, 3D tumbling flutter, depth layers,
// organic wind gusts, settled-petal fadeout, pointer/scroll breeze, and dt-normalized loop.
(function() {
  const canvas = document.getElementById('sakuraCanvas');
  if (!canvas) return;

  const STORAGE_KEY = 'jp_sakura_enabled';
  const ctx = canvas.getContext('2d');
  const TARGET_FLYING = 22;
  const SETTLED_CAP = 120;
  const SPAWN_INTERVAL_MS = 240;
  const SURFACE_SEL = '.jp-fact, .jp-card, .jp-card-face, .jp-quiz-prompt, .jp-word-card, .jp-modal-card, .jp-stat, .jp-opt, .jp-tool-btn, .jp-chart-cell, .jp-pill, .jp-mini-pill, .jp-word-cat, .jp-btn, .jp-fact-next, .jp-speak-btn';

  // Light vs dark theme petal palettes: [stemBase, tip, vein]
  const PALETTES = {
    light: { alphaScale: 0.88, sheen: 'rgba(255, 255, 255, 0.45)', colors: [
      ['#f48fb1', '#ffe4ee', 'rgba(216, 90, 134, 0.32)'], ['#f7a1c0', '#fff0f6', 'rgba(216, 90, 134, 0.28)'],
      ['#ec7aa4', '#ffd8e7', 'rgba(194, 72, 118, 0.30)'], ['#f9b6ce', '#fff6f9', 'rgba(210, 100, 140, 0.25)'],
    ] },
    dark: { alphaScale: 0.74, sheen: 'rgba(255, 240, 248, 0.35)', colors: [
      ['#ff9abb', '#ffe3ee', 'rgba(255, 130, 170, 0.30)'], ['#ffb3cc', '#fff0f6', 'rgba(255, 150, 185, 0.25)'],
      ['#f782aa', '#ffd0e1', 'rgba(240, 100, 148, 0.28)'], ['#ffc7da', '#fff5f8', 'rgba(255, 165, 195, 0.24)'],
    ] },
  };

  // Multi-layer depth presets: far (0), mid (1, settles on UI), foreground (2)
  const LAYERS = [
    { sizeMin: 4.5,  sizeMax: 6.4,  speed: 0.58, alphaMin: 0.42, alphaMax: 0.62, canSettle: false },
    { sizeMin: 6.6,  sizeMax: 9.4,  speed: 1.00, alphaMin: 0.72, alphaMax: 0.94, canSettle: true  },
    { sizeMin: 10.0, sizeMax: 13.0, speed: 1.24, alphaMin: 0.40, alphaMax: 0.58, canSettle: false },
  ];

  const getPalette = () => document.documentElement.getAttribute('data-theme') === 'dark' ? PALETTES.dark : PALETTES.light;
  let palette = getPalette();

  // Cached 2x DPR offscreen notched-petal sprites (eliminates per-frame gradient/bezier churn)
  const SPRITE_R = 14, SPRITE_BOX = 34;
  let petalSprites = [], sheenSprite = null;
  function tracePetalPath(g, s) {
    g.beginPath(); g.moveTo(0, s * 0.95);
    g.bezierCurveTo(s * 0.62, s * 0.66, s * 0.86, -s * 0.16, s * 0.34, -s * 0.92);
    g.quadraticCurveTo(s * 0.14, -s * 0.84, 0, -s * 0.60);
    g.quadraticCurveTo(-s * 0.14, -s * 0.84, -s * 0.34, -s * 0.92);
    g.bezierCurveTo(-s * 0.86, -s * 0.16, -s * 0.62, s * 0.66, 0, s * 0.95);
    g.closePath();
  }
  function rebuildPetalSprites() {
    petalSprites = palette.colors.map(([cBase, cTip, cVein]) => {
      const cv = document.createElement('canvas'); cv.width = SPRITE_BOX * 2; cv.height = SPRITE_BOX * 2;
      const g = cv.getContext('2d'); g.scale(2, 2); g.translate(SPRITE_BOX / 2, SPRITE_BOX / 2);
      const grad = g.createLinearGradient(0, SPRITE_R * 0.95, 0, -SPRITE_R * 0.92);
      grad.addColorStop(0, cBase); grad.addColorStop(1, cTip);
      g.fillStyle = grad; tracePetalPath(g, SPRITE_R); g.fill();
      g.strokeStyle = cVein; g.lineWidth = 0.9;
      g.beginPath(); g.moveTo(0, SPRITE_R * 0.78); g.lineTo(0, -SPRITE_R * 0.44); g.stroke();
      return cv;
    });
    const sc = document.createElement('canvas'); sc.width = SPRITE_BOX * 2; sc.height = SPRITE_BOX * 2;
    const sg = sc.getContext('2d'); sg.scale(2, 2); sg.translate(SPRITE_BOX / 2, SPRITE_BOX / 2);
    sg.fillStyle = palette.sheen; tracePetalPath(sg, SPRITE_R); sg.fill();
    sheenSprite = sc;
  }
  rebuildPetalSprites();

  let enabled = (() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved === 'true') return true;
      if (saved === 'false') return false;
    } catch {}
    return !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  })();

  let dpr = 1, W = window.innerWidth, H = window.innerHeight;
  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth; H = window.innerHeight;
    canvas.width = W * dpr; canvas.height = H * dpr;
    canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  resize();

  // Cached surface rects + O(1) Map lookup for settled petals (zero per-petal layout queries)
  let surfaceEls = [], surfaceRects = [], rectsDirty = true, lastRectRefresh = 0;
  const surfaceRectMap = new Map();

  function rebuildSurfaceEls() {
    surfaceEls = Array.from(document.querySelectorAll(SURFACE_SEL));
    rectsDirty = true;
  }

  function refreshSurfaceRects() {
    surfaceRects.length = 0;
    surfaceRectMap.clear();
    for (let i = 0; i < surfaceEls.length; i++) {
      const el = surfaceEls[i];
      if (!el.isConnected || el.offsetParent === null) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 30 || r.bottom < -30 || r.top > H + 30) continue;
      const entry = { el, left: r.left, right: r.right, top: r.top, bottom: r.bottom };
      surfaceRects.push(entry);
      surfaceRectMap.set(el, entry);
    }
  }

  // Organic wind + periodic gusts + gentle pointer breeze
  let gustPhase = 0, gustActive = 0, gustDir = 1;
  let nextGustAt = 7000 + Math.random() * 5000;

  function updateWind(t, dt) {
    if (t >= nextGustAt) {
      gustPhase = 0.001;
      gustDir = Math.random() < 0.72 ? 1 : -0.75;
      nextGustAt = t + 9000 + Math.random() * 7000;
    }
    if (gustPhase > 0) {
      gustPhase += 0.009 * dt;
      if (gustPhase >= Math.PI) { gustPhase = 0; gustActive = 0; }
      else gustActive = Math.sin(gustPhase) * gustDir;
    }
    const baseWind = window.SakuraTree?.isVisible() ? 0.58 : 0.22;
    return baseWind + Math.sin(t * 0.00032) * 0.42 + Math.sin(t * 0.0011) * 0.22 + Math.sin(t * 0.0037) * 0.09 + gustActive * 1.45;
  }

  const pointer = { x: -9999, y: -9999, vx: 0, vy: 0, lastX: 0, lastY: 0, active: false };
  window.addEventListener('pointermove', (e) => {
    if (pointer.active) {
      pointer.vx = Math.max(-6, Math.min(6, (e.clientX - pointer.lastX) * 0.35));
      pointer.vy = Math.max(-4, Math.min(4, (e.clientY - pointer.lastY) * 0.25));
    }
    pointer.x = pointer.lastX = e.clientX;
    pointer.y = pointer.lastY = e.clientY;
    pointer.active = true;
  }, { passive: true });

  const pickLayer = () => { const r = Math.random(); return r < 0.28 ? 0 : r < 0.84 ? 1 : 2; };

  class Petal {
    constructor(initial, spawnPt) { this.reset(initial, spawnPt); }
    reset(initial, spawnPt) {
      this.layerIdx = pickLayer();
      const L = LAYERS[this.layerIdx];
      const treeOn = !!window.SakuraTree?.isVisible();
      const treePt = spawnPt || (treeOn ? window.SakuraTree.pickSpawnPoint() : null);
      if (treePt) {
        if (initial && !spawnPt) {
          const drift = Math.random();
          this.x = treePt.x + drift * Math.max(120, W - treePt.x) * 0.92 + (Math.random() - 0.5) * 26;
          this.y = treePt.y + drift * Math.max(90, H - treePt.y) * 0.68 + (Math.random() - 0.5) * 32;
        } else {
          this.x = treePt.x + (Math.random() - 0.5) * 10;
          this.y = treePt.y + (Math.random() - 0.5) * 8;
        }
        this.vx = (0.95 + Math.random() * 1.15) * L.speed;
        this.vy = (-0.25 + Math.random() * 0.90) * L.speed;
      } else {
        this.x = Math.random() * W;
        this.y = initial ? (-20 - Math.random() * H * 1.5) : (-18 - Math.random() * 110);
        this.vx = (Math.random() - 0.5) * 0.45 * L.speed;
        this.vy = (0.28 + Math.random() * 0.32) * L.speed;
      }
      this.rot = Math.random() * Math.PI * 2; this.vrot = (Math.random() - 0.5) * 0.028;
      this.flipPhase = Math.random() * Math.PI * 2; this.flipSpeed = 0.028 + Math.random() * 0.036;
      this.tiltPhase = Math.random() * Math.PI * 2; this.tiltSpeed = 0.018 + Math.random() * 0.024;
      this.size = L.sizeMin + Math.random() * (L.sizeMax - L.sizeMin);
      this.colorIdx = Math.floor(Math.random() * 4);
      this.baseOpacity = L.alphaMin + Math.random() * (L.alphaMax - L.alphaMin); this.opacity = this.baseOpacity;
      this.swayPhase = Math.random() * Math.PI * 2; this.swayAmp = 0.22 + Math.random() * 0.35;
      this.settled = false; this.settledEl = null; this.settledOffX = 0; this.settledAt = 0;
      this.fadingOut = false; this.fadeAlpha = 1;
    }

    liftIntoFlight(windForce) {
      this.settled = false; this.settledEl = null; this.fadingOut = false; this.fadeAlpha = 1;
      this.vy = -0.35 - Math.random() * 0.45;
      this.vx = windForce * (0.45 + Math.random() * 0.45);
      this.vrot = (Math.random() - 0.5) * 0.05;
    }

    update(t, dt, windForce) {
      if (this.settled) {
        const el = this.settledEl;
        if (!el || !el.isConnected || el.offsetParent === null) {
          this.liftIntoFlight(windForce * 0.3);
          return true;
        }
        if (!this.fadingOut && Math.abs(gustActive) > 0.62 && (t - this.settledAt) > 2500 && Math.random() < 0.0045 * dt) {
          this.liftIntoFlight(windForce);
          return true;
        }
        if (this.fadingOut) {
          this.fadeAlpha -= 0.012 * dt;
          if (this.fadeAlpha <= 0) return false;
        }
        const r = surfaceRectMap.get(el);
        if (!r || r.bottom < -20 || r.top > H + 20) {
          this.opacity = 0;
        } else {
          this.x = r.left + this.settledOffX;
          this.y = r.top - this.size * 0.35;
          this.opacity = this.baseOpacity * this.fadeAlpha;
          this.rot += Math.sin(t * 0.001 + this.swayPhase) * 0.0012 * dt;
        }
        return true;
      }

      const L = LAYERS[this.layerIdx];
      this.vy += 0.0055 * L.speed * dt;
      this.vx += (Math.sin(t * 0.0012 + this.swayPhase) * 0.018 * this.swayAmp + windForce * 0.013 * L.speed) * dt;

      if (pointer.active && (Math.abs(pointer.vx) > 0.1 || Math.abs(pointer.vy) > 0.1)) {
        const dx = this.x - pointer.x, dy = this.y - pointer.y, d2 = dx * dx + dy * dy;
        if (d2 < 14400) {
          const f = 1 - Math.sqrt(d2) / 120;
          this.vx += pointer.vx * 0.045 * f * dt;
          this.vy += pointer.vy * 0.03 * f * dt;
        }
      }

      this.vx *= Math.pow(0.985, dt);
      const maxVy = 1.25 * L.speed, maxVx = 2.65 * L.speed;
      this.vy = Math.min(this.vy, maxVy);
      this.vx = Math.max(-maxVx, Math.min(maxVx, this.vx));
      this.x += this.vx * dt; this.y += this.vy * dt;
      this.rot += this.vrot * dt;
      this.flipPhase += this.flipSpeed * dt;
      this.tiltPhase += this.tiltSpeed * dt;

      if (this.y > H + 40 || this.y < -320 || (window.SakuraTree?.isVisible() && (this.x > W + 36 || this.x < -36))) {
        this.reset(false); return true;
      }
      if (this.x < -36) this.x = W + 24;
      if (this.x > W + 36) this.x = -24;

      if (L.canSettle && this.vy > 0) {
        for (let i = 0; i < surfaceRects.length; i++) {
          const s = surfaceRects[i];
          if (this.y >= s.top - 2 && this.y <= s.top + this.vy * dt + 2.5 && this.x >= s.left + 4 && this.x <= s.right - 4) {
            this.settled = true; this.settledEl = s.el;
            this.settledOffX = (this.x - s.left) + (Math.random() - 0.5) * 4;
            this.settledAt = t; this.y = s.top - this.size * 0.35;
            this.vx = 0; this.vy = 0;
            break;
          }
        }
      }
      return true;
    }

    draw(c) {
      const alpha = this.opacity * palette.alphaScale;
      if (alpha <= 0.01) return;
      const sp = petalSprites[this.colorIdx % petalSprites.length];
      if (!sp) return;
      const k = this.size / SPRITE_R, half = (SPRITE_BOX * k) / 2, dim = SPRITE_BOX * k;

      c.save();
      c.translate(this.x, this.y);
      c.rotate(this.rot);
      if (!this.settled) {
        c.scale(0.34 + 0.66 * Math.abs(Math.cos(this.flipPhase)), 0.76 + 0.24 * Math.cos(this.tiltPhase));
      } else {
        c.scale(0.95, 0.58);
      }
      c.globalAlpha = alpha;
      c.drawImage(sp, -half, -half, dim, dim);

      if (!this.settled && sheenSprite) {
        const sheen = Math.max(0, Math.sin(this.flipPhase)) * 0.28;
        if (sheen > 0.04) {
          c.globalAlpha = alpha * sheen;
          c.drawImage(sheenSprite, -half, -half, dim, dim);
        }
      }
      c.restore();
    }
  }

  const petals = [];
  const treeTargetFlying = () => {
    if (!window.SakuraTree?.isVisible()) return TARGET_FLYING;
    const g = window.SakuraTree.getState?.().currentGrowth ?? 0.5;
    return Math.round(7 + g * (TARGET_FLYING - 7));
  };
  const seedPetals = () => {
    petals.length = 0;
    const n = treeTargetFlying();
    for (let i = 0; i < n; i++) petals.push(new Petal(true));
  };
  seedPetals();

  let lastScrollY = window.scrollY;
  window.addEventListener('scroll', () => {
    const dy = window.scrollY - lastScrollY;
    lastScrollY = window.scrollY;
    rectsDirty = true;
    if (dy === 0 || !enabled) return;
    for (let i = 0; i < petals.length; i++) {
      const p = petals[i];
      if (!p.settled) {
        p.y -= dy * (p.layerIdx === 0 ? 0.55 : p.layerIdx === 2 ? 1.15 : 0.95);
        p.vx += Math.max(-0.4, Math.min(0.4, dy * 0.004));
      }
    }
  }, { passive: true });

  let surfaceListAge = 0, lastSpawn = 0, lastFrameTime = 0, rafId = null, wasTreeVisible = false;

  function frame(t) {
    if (!enabled || document.hidden) { rafId = null; lastFrameTime = 0; return; }
    const rawDt = lastFrameTime ? (t - lastFrameTime) : 16.6667;
    lastFrameTime = t;
    const dt = Math.max(0.2, Math.min(rawDt / 16.6667, 2.5));

    surfaceListAge += rawDt;
    if (surfaceListAge > 1800) { rebuildSurfaceEls(); surfaceListAge = 0; }
    if (rectsDirty || t - lastRectRefresh > 500) {
      refreshSurfaceRects(); rectsDirty = false; lastRectRefresh = t;
    }

    const windForce = updateWind(t, dt);
    window.SakuraTree?.render(t, dt, windForce, gustActive);
    const treeNow = !!window.SakuraTree?.isVisible();
    if (treeNow !== wasTreeVisible) {
      wasTreeVisible = treeNow;
      seedPetals();
    }
    const pDecay = Math.pow(0.88, dt);
    pointer.vx *= pDecay; pointer.vy *= pDecay;

    let flyingCount = 0, settledCount = 0, oldestActiveSettled = null;
    for (let i = 0; i < petals.length; i++) {
      const p = petals[i];
      if (p.settled) { settledCount++; if (!p.fadingOut && !oldestActiveSettled) oldestActiveSettled = p; }
      else flyingCount++;
    }
    if (settledCount > SETTLED_CAP && oldestActiveSettled) oldestActiveSettled.fadingOut = true;
    const goalFlying = treeTargetFlying();
    const spawnGap = treeNow ? SPAWN_INTERVAL_MS * (1.85 - 0.95 * (window.SakuraTree.getState?.().currentGrowth ?? 0.5)) : SPAWN_INTERVAL_MS;
    if (flyingCount < goalFlying && t - lastSpawn > spawnGap) {
      petals.push(new Petal(false));
      lastSpawn = t;
    }

    ctx.clearRect(0, 0, W, H);
    for (let i = petals.length - 1; i >= 0; i--) {
      if (!petals[i].update(t, dt, windForce)) petals.splice(i, 1);
    }
    for (let layer = 0; layer < 3; layer++) {
      for (let i = 0; i < petals.length; i++) {
        if (petals[i].layerIdx === layer) petals[i].draw(ctx);
      }
    }
    rafId = requestAnimationFrame(frame);
  }

  function applyEnabledState(persist) {
    if (persist) { try { localStorage.setItem(STORAGE_KEY, String(enabled)); } catch {} }
    canvas.style.display = enabled ? 'block' : 'none';
    canvas.classList.toggle('sakura-active', enabled);
    window.SakuraTree?.setEnabled(enabled);
    if (!enabled) {
      if (rafId !== null) { cancelAnimationFrame(rafId); rafId = null; }
      lastFrameTime = 0;
      ctx.clearRect(0, 0, W, H);
      return;
    }
    resize();
    rebuildSurfaceEls();
    if (!petals.length) seedPetals();
    if (rafId === null && !document.hidden) { lastFrameTime = 0; rafId = requestAnimationFrame(frame); }
  }

  new MutationObserver(() => { palette = getPalette(); rebuildPetalSprites(); })
    .observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

  window.addEventListener('resize', () => { resize(); rebuildSurfaceEls(); });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && enabled && rafId === null) {
      rectsDirty = true; lastFrameTime = 0; rafId = requestAnimationFrame(frame);
    }
  });

  window.SakuraPetals = {
    isEnabled: () => enabled,
    setEnabled(val) { enabled = !!val; applyEnabledState(true); },
    burstFromTree(count = 2) {
      if (!enabled || !window.SakuraTree?.isVisible()) return;
      const n = Math.max(1, Math.min(6, count | 0));
      for (let i = 0; i < n; i++) {
        const pt = window.SakuraTree.pickSpawnPoint();
        if (pt) petals.push(new Petal(false, pt));
      }
    },
  };

  applyEnabledState(false);
})();
