// Living sumi-e sakura branches — 4 cohesive left-edge calligraphic ink boughs, dense
// layered 5-petal pink sakura clusters & crimson buds (no leaves), login-gated growth.
(function() {
  const canvas = document.getElementById('sakuraTreeCanvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const smoothstep = (x) => { const t = clamp(x, 0, 1); return t * t * (3 - 2 * t); };

  const THEMES = {
    light: {
      barkDark: '#1b181d', barkMid: '#37313a', barkHi: 'rgba(255, 250, 244, 0.24)',
      deepCore: '#a42345', deepMid: '#dc5375', deepTip: '#f5b3c4',
      petalCore: '#bc3658', petalMid: '#e9708e', petalTip: '#fad0db',
      paleCore: '#d86684', paleMid: '#f6aec0', paleTip: '#fff5f8',
      petalStroke: 'rgba(155, 36, 66, 0.28)', stamen: '#4e1a28', anther: '#e2a84c',
      budDark: '#a62646', budTip: '#ef7b96', calyx: '#2e252c',
      wind: 'rgba(184, 50, 82, ', windMax: 0.095,
    },
    dark: {
      barkDark: '#47404c', barkMid: '#6b6073', barkHi: 'rgba(234, 226, 240, 0.26)',
      deepCore: '#cc4468', deepMid: '#ee7c9c', deepTip: '#ffd2e0',
      petalCore: '#dc5678', petalMid: '#f695ae', petalTip: '#ffe3ec',
      paleCore: '#ea82a0', paleMid: '#ffc5d6', paleTip: '#fff6f9',
      petalStroke: 'rgba(255, 210, 225, 0.26)', stamen: '#ffe5a8', anther: '#ffd166',
      budDark: '#d64b70', budTip: '#ff9cb5', calyx: '#3a323e',
      wind: 'rgba(255, 196, 214, ', windMax: 0.07,
    },
  };
  const getTheme = () => document.documentElement.getAttribute('data-theme') === 'dark' ? THEMES.dark : THEMES.light;
  let theme = getTheme();

  let dpr = 1, W = window.innerWidth, H = window.innerHeight;
  let enabled = true, loggedIn = false, previewGrowth = null;
  let targetGrowth = 0.08, currentGrowth = 0.08, initializedGrowth = false;
  let shimmer = 0, lastPulseAt = 0, wasDrawn = false;
  const liveBlossomPoints = [], liveTipPoints = [];

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth; H = window.innerHeight;
    canvas.width = W * dpr; canvas.height = H * dpr;
    canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  resize();

  // Cached 2x DPR pure sakura blossom sprites (deep rose, classic pink, blush-ivory) & crimson buds
  let sprites = null;
  function makeBlossomSprite(size, th, variant, tone) {
    const s = Math.ceil(size * 2.4), c = document.createElement('canvas');
    c.width = s * 2; c.height = s * 2;
    const g = c.getContext('2d'); g.scale(2, 2);
    const cx = s / 2, cy = s / 2, r = size * 0.48;
    const [cCore, cMid, cTip] = tone === 'deep'
      ? [th.deepCore, th.deepMid, th.deepTip]
      : tone === 'pale' ? [th.paleCore, th.paleMid, th.paleTip]
      : [th.petalCore, th.petalMid, th.petalTip];
    if (th === THEMES.dark) {
      const aura = g.createRadialGradient(cx, cy, 0, cx, cy, r * 1.42);
      aura.addColorStop(0, 'rgba(246, 149, 174, 0.20)'); aura.addColorStop(1, 'rgba(246, 149, 174, 0)');
      g.fillStyle = aura; g.beginPath(); g.arc(cx, cy, r * 1.42, 0, Math.PI * 2); g.fill();
    }
    const petals = variant === 'side' ? 3 : 5, baseRot = variant === 'side' ? -0.9 : -Math.PI / 2;
    for (let i = 0; i < petals; i++) {
      g.save(); g.translate(cx, cy); g.rotate(baseRot + (variant === 'side' ? (i - 1) * 0.72 : (i * Math.PI * 2) / 5));
      const grad = g.createLinearGradient(0, 0, 0, -r * 1.05);
      grad.addColorStop(0, cCore); grad.addColorStop(0.54, cMid); grad.addColorStop(1, cTip);
      g.fillStyle = grad; g.strokeStyle = th.petalStroke; g.lineWidth = 0.52;
      g.beginPath(); g.moveTo(0, -r * 0.08);
      g.bezierCurveTo(r * 0.35, -r * 0.26, r * 0.43, -r * 0.72, r * 0.14, -r * 1.02);
      g.quadraticCurveTo(r * 0.05, -r * 0.92, 0, -r * 0.78);
      g.quadraticCurveTo(-r * 0.05, -r * 0.92, -r * 0.14, -r * 1.02);
      g.bezierCurveTo(-r * 0.43, -r * 0.72, -r * 0.35, -r * 0.26, 0, -r * 0.08);
      g.closePath(); g.fill(); g.stroke(); g.restore();
    }
    g.strokeStyle = th.stamen; g.lineWidth = Math.max(0.55, r * 0.044);
    const sc = variant === 'side' ? 4 : 7;
    for (let i = 0; i < sc; i++) {
      const a = (i * Math.PI * 2) / sc + 0.3, len = r * (0.26 + (i % 2) * 0.12);
      const ex = cx + Math.cos(a) * len, ey = cy + Math.sin(a) * len;
      g.beginPath(); g.moveTo(cx, cy); g.lineTo(ex, ey); g.stroke();
      g.fillStyle = th.anther; g.beginPath(); g.arc(ex, ey, Math.max(0.68, r * 0.055), 0, Math.PI * 2); g.fill();
    }
    g.fillStyle = cCore; g.beginPath(); g.arc(cx, cy, Math.max(1.3, r * 0.13), 0, Math.PI * 2); g.fill();
    return { canvas: c, size: s };
  }

  function makeBudSprite(size, th) {
    const s = Math.ceil(size * 2.2), c = document.createElement('canvas');
    c.width = s * 2; c.height = s * 2;
    const g = c.getContext('2d'); g.scale(2, 2);
    const cx = s / 2, cy = s / 2, r = size * 0.46;
    const grad = g.createLinearGradient(cx, cy + r * 0.7, cx, cy - r);
    grad.addColorStop(0, th.budDark); grad.addColorStop(1, th.budTip);
    g.fillStyle = grad; g.beginPath(); g.moveTo(cx, cy + r * 0.65);
    g.bezierCurveTo(cx + r * 0.52, cy + r * 0.35, cx + r * 0.45, cy - r * 0.42, cx, cy - r * 0.95);
    g.bezierCurveTo(cx - r * 0.45, cy - r * 0.42, cx - r * 0.52, cy + r * 0.35, cx, cy + r * 0.65);
    g.closePath(); g.fill();
    g.fillStyle = th.calyx; g.beginPath(); g.ellipse(cx, cy + r * 0.62, r * 0.28, r * 0.18, 0, 0, Math.PI * 2); g.fill();
    return { canvas: c, size: s };
  }

  const rebuildSprites = () => {
    sprites = {
      lg: makeBlossomSprite(35, theme, 'full', 'mid'),
      deep: makeBlossomSprite(30, theme, 'full', 'deep'),
      md: makeBlossomSprite(27, theme, 'full', 'mid'),
      pale: makeBlossomSprite(27, theme, 'full', 'pale'),
      sm: makeBlossomSprite(20, theme, 'full', 'deep'),
      side: makeBlossomSprite(23, theme, 'side', 'pale'),
      bud: makeBudSprite(15, theme),
    };
  };
  rebuildSprites();

  // 4 balanced closely clustered left-edge boughs growing harmoniously as ONE sakura canopy
  // Blossom tuple: [u, sideOff, spKey, rot, birth, span, clusterExtra]
  const CLUSTER_KINDS = ['pale', 'deep', 'sm', 'md', 'side', 'bud'];
  const SEGMENTS = [
    // Bough 0 (y≈138px): Primary slender arching bough + early sprout buds + rich weeping twigs
    [0,  0, -1, 0.0,  0.38, -0.18,  0.14,  5.2, 3.4, 0.04, 0.00, 0.20, [[0.42, -7, 'sm', -0.35, 0.04, 0.26, 0], [0.80, 8, 'bud', 0.55, 0.09, 0.18, 0], [0.92, -10, 'deep', 1.1, 0.16, 0.20, 3]]],
    [1,  0,  0, 1.0,  0.36,  0.20, -0.15,  3.3, 1.8, 0.10, 0.14, 0.24, [[0.36, -11, 'lg', 0.5, 0.22, 0.22, 4], [0.74, 10, 'pale', 1.9, 0.30, 0.22, 4]]],
    [2,  0,  1, 1.0,  0.32, -0.20,  0.14,  1.8, 0.75,0.20, 0.32, 0.26, [[0.40, -8, 'deep', 0.9, 0.42, 0.22, 3], [0.78, 7, 'lg', 2.4, 0.52, 0.22, 4], [1.0, 0, 'pale', 0.4, 0.60, 0.20, 3]]],
    [3,  0,  0, 0.62, 0.30, -0.60, -0.14,  2.4, 1.0, 0.15, 0.18, 0.22, [[0.44, -9, 'md', 1.4, 0.28, 0.20, 3], [0.86, 7, 'pale', 0.3, 0.38, 0.22, 4]]],
    [4,  0,  3, 0.82, 0.24,  0.40,  0.14,  1.0, 0.5, 0.28, 0.36, 0.24, [[0.48, -7, 'deep', 2.2, 0.48, 0.22, 3], [0.95, 3, 'side', 0.5, 0.58, 0.20, 3]]],
    [5,  0,  1, 0.42, 0.29,  0.74,  0.18,  1.7, 0.65,0.28, 0.24, 0.24, [[0.38,  8, 'pale', 0.6, 0.34, 0.22, 3], [0.78, -8, 'deep', 1.8, 0.46, 0.22, 4], [1.0, 1, 'bud', 2.8, 0.54, 0.20, 2]]],
    [6,  0,  1, 0.86, 0.26,  0.84, -0.16,  1.3, 0.5, 0.34, 0.40, 0.24, [[0.44, -6, 'side', 1.2, 0.52, 0.22, 3], [0.86, 6, 'lg', 0.1, 0.62, 0.20, 4]]],
    [7,  0,  2, 0.54, 0.24,  0.68,  0.18,  1.0, 0.45,0.38, 0.56, 0.24, [[0.48,  6, 'sm', 2.4, 0.66, 0.20, 3], [0.94, -3, 'lg', 0.8, 0.74, 0.18, 3]]],
    [8,  0,  3, 0.42, 0.21, -0.48,  0.14,  1.1, 0.5, 0.26, 0.46, 0.22, [[0.48, -6, 'pale', 1.0, 0.58, 0.20, 3], [0.92, 4, 'deep', 2.1, 0.68, 0.18, 3]]],
    // Bough 1 (y≈198px): Balanced mid bough growing in stride beneath Bough 0
    [9,  1, -1, 0.0,  0.35,  0.16, -0.15,  4.6, 2.8, 0.05, 0.10, 0.22, [[0.50, -10, 'deep', 0.7, 0.22, 0.22, 3], [0.88, 10, 'lg', 1.9, 0.32, 0.22, 4]]],
    [10, 1,  9, 1.0,  0.34, -0.22,  0.15,  2.7, 1.3, 0.13, 0.26, 0.24, [[0.38,  9, 'pale', 2.5, 0.38, 0.22, 3], [0.80, -8, 'deep', 0.4, 0.48, 0.22, 4]]],
    [11, 1, 10, 1.0,  0.29,  0.24, -0.14,  1.3, 0.55,0.26, 0.44, 0.24, [[0.44, -6, 'md', 1.5, 0.56, 0.22, 3], [0.90, 5, 'pale', 0.9, 0.68, 0.20, 4]]],
    [12, 1,  9, 0.55, 0.29,  0.62,  0.18,  1.8, 0.65,0.24, 0.32, 0.24, [[0.42, -8, 'lg', 2.1, 0.44, 0.22, 3], [0.82, 7, 'deep', 0.2, 0.56, 0.22, 4], [1.0, 0, 'bud', 2.5, 0.64, 0.20, 2]]],
    [13, 1, 10, 0.48, 0.24, -0.54, -0.14,  1.3, 0.55,0.30, 0.48, 0.22, [[0.48,  6, 'pale', 1.0, 0.60, 0.20, 3], [0.92, -5, 'md', 2.8, 0.72, 0.18, 3]]],
    [14, 1, 12, 0.62, 0.22,  0.54, -0.16,  1.0, 0.45,0.35, 0.58, 0.22, [[0.50,  5, 'side', 0.4, 0.68, 0.18, 3], [0.96, -3, 'sm', 1.7, 0.78, 0.16, 3]]],
    // Bough 2 (y≈46px): Balanced sweeping upper bough refracting through Liquid Glass header
    [15, 2, -1, 0.0,  0.40, -0.02, -0.10,  4.2, 2.7, 0.05, 0.16, 0.22, [[0.38,  8, 'pale', 0.4, 0.28, 0.20, 4], [0.78, -8, 'lg', 1.7, 0.36, 0.20, 4]]],
    [16, 2, 15, 1.0,  0.39,  0.03,  0.10,  2.6, 1.6, 0.12, 0.32, 0.24, [[0.38, -8, 'deep', 2.3, 0.44, 0.20, 5], [0.80, 8, 'pale', 0.9, 0.52, 0.18, 5]]],
    [17, 2, 16, 1.0,  0.34, -0.02, -0.10,  1.5, 0.9, 0.20, 0.50, 0.24, [[0.40, -7, 'lg', 1.4, 0.60, 0.18, 5], [0.86, 6, 'deep', 2.5, 0.68, 0.16, 4]]],
    [18, 2, 17, 1.0,  0.26,  0.03,  0.10,  0.9, 0.45,0.28, 0.66, 0.22, [[0.46,  6, 'pale', 0.7, 0.74, 0.16, 4], [0.92, -4, 'lg', 2.1, 0.82, 0.14, 3]]],
    [19, 2, 15, 0.60, 0.30,  0.44,  0.14,  1.5, 0.6, 0.24, 0.38, 0.22, [[0.46,  6, 'lg', 1.5, 0.48, 0.18, 4], [0.88, -5, 'pale', 2.4, 0.58, 0.16, 4]]],
    [25, 2, 16, 0.58, 0.28, -0.24, -0.12,  1.2, 0.5, 0.28, 0.54, 0.20, [[0.48, -5, 'deep', 0.6, 0.64, 0.16, 4], [0.92, 4, 'pale', 2.0, 0.74, 0.14, 3]]],
    // Bough 3 (y≈262px): Balanced lower weeping bough growing in sync with the canopy
    [20, 3, -1, 0.0,  0.34,  0.28,  0.14,  4.2, 2.4, 0.05, 0.26, 0.24, [[0.48, -9, 'deep', 0.8, 0.38, 0.20, 3], [0.86, 8, 'lg', 2.0, 0.48, 0.20, 4]]],
    [21, 3, 20, 1.0,  0.30,  0.16, -0.14,  2.3, 1.1, 0.14, 0.44, 0.24, [[0.42,  8, 'pale', 1.3, 0.54, 0.20, 3], [0.84, -7, 'md', 2.7, 0.64, 0.18, 4]]],
    [22, 3, 21, 1.0,  0.25, -0.22,  0.14,  1.0, 0.45,0.28, 0.62, 0.22, [[0.48, -5, 'deep', 0.5, 0.72, 0.16, 3], [0.94, 4, 'pale', 1.8, 0.80, 0.14, 3]]],
    [23, 3, 20, 0.56, 0.26, -0.50, -0.12,  1.5, 0.6, 0.22, 0.48, 0.22, [[0.46, -7, 'pale', 2.2, 0.58, 0.18, 3], [0.88, 5, 'lg', 0.4, 0.68, 0.16, 3]]],
    [24, 3, 21, 0.54, 0.24,  0.60,  0.16,  1.0, 0.45,0.34, 0.64, 0.20, [[0.50,  5, 'side', 1.1, 0.74, 0.16, 3], [0.96, -2, 'bud', 2.6, 0.82, 0.14, 2]]],
  ];

  function computeGrowth(progress) {
    const p = progress || {};
    const mastered = p.cards ? Object.values(p.cards).filter(c => (c.lvl || 0) >= 4).length : 0;
    const words = p.wordsSeen ? Object.keys(p.wordsSeen).length : 0;
    const score = (p.interactions || 0) * 1.5 + (p.totalSeen || 0) * 3.5 + mastered * 10 + words * 3 + (p.xp || 0) * 0.2 + (p.streak || 0) * 8;
    return Math.min(1, 0.08 + 0.92 * (1 - Math.exp(-score / 110)));
  }

  const stageFor = (g) => g < 0.22 ? 'Sprouting' : g < 0.45 ? 'Budding' : g < 0.70 ? 'Branching' : g < 0.88 ? 'Blooming' : 'Full Bloom (満開)';

  function updateToggleTitle() {
    const btn = document.getElementById('sakuraToggle');
    if (btn) btn.title = loggedIn ? `Toggle cherry blossoms · ${stageFor(targetGrowth)} (${Math.round(targetGrowth * 100)}%)` : 'Toggle falling cherry blossoms';
  }

  function layoutMetrics() {
    const margin = Math.max(0, (W - 980) / 2);
    if (W >= 1360) return { reach: clamp(margin + 205, 405, 475), alpha: 1.0, maxBough: 3 };
    if (W >= 1100) return { reach: clamp(margin + 135, 280, 350), alpha: 0.94, maxBough: 3 };
    if (W >= 640)  return { reach: 195, alpha: 0.72, maxBough: 2 };
    return { reach: 125, alpha: 0.50, maxBough: 1 };
  }

  // Tightly clustered vertical anchors (only ~60-75px apart!) forming ONE unified upper-left canopy
  const boughAnchorY = (b) => b === 0 ? clamp(0.155 * H, 118, 152)
    : b === 1 ? clamp(0.225 * H, 178, 218)
    : b === 2 ? clamp(0.052 * H, 42, 52)
    : clamp(0.295 * H, 238, 285);

  function quadAt(x0, y0, cx, cy, x1, y1, u) {
    const m = 1 - u;
    return {
      x: m * m * x0 + 2 * m * u * cx + u * u * x1,
      y: m * m * y0 + 2 * m * u * cy + u * u * y1,
      tx: 2 * m * (cx - x0) + 2 * u * (x1 - cx),
      ty: 2 * m * (cy - y0) + 2 * u * (y1 - cy),
    };
  }

  // Precompute continuation child (atT === 1.0) so exposed tips ALWAYS taper to a living point
  const CONT_CHILD = new Array(SEGMENTS.length).fill(-1);
  for (let i = 0; i < SEGMENTS.length; i++) {
    if (SEGMENTS[i][2] >= 0 && SEGMENTS[i][3] >= 0.99) CONT_CHILD[SEGMENTS[i][2]] = i;
  }

  function drawCalligraphicBranch(x0, y0, cx, cy, x1, y1, r0, r1, pointed) {
    const steps = 8, left = [], right = [];
    let endPt = null;
    for (let i = 0; i <= steps; i++) {
      const u = i / steps, pt = quadAt(x0, y0, cx, cy, x1, y1, u);
      const tl = Math.hypot(pt.tx, pt.ty) || 1, nx = -pt.ty / tl, ny = pt.tx / tl;
      const taper = pointed ? (1 - Math.pow(u, 1.45)) : (1 - u);
      const r = Math.max(0.35, (r0 * taper + r1 * (1 - taper)) * (1 + 0.12 * Math.sin(u * Math.PI * 2.2)));
      left.push([pt.x + nx * r, pt.y + ny * r]); right.push([pt.x - nx * r, pt.y - ny * r]);
      if (i === steps) endPt = { x: pt.x, y: pt.y, tx: pt.tx / tl, ty: pt.ty / tl, r };
    }
    if (r0 >= 1.6) {
      const grad = ctx.createLinearGradient(x0, y0, x1, y1);
      grad.addColorStop(0, theme.barkDark); grad.addColorStop(1, theme.barkMid);
      ctx.fillStyle = grad;
    } else {
      ctx.fillStyle = theme.barkMid;
    }
    ctx.beginPath(); ctx.moveTo(left[0][0], left[0][1]);
    for (let i = 1; i <= steps; i++) ctx.lineTo(left[i][0], left[i][1]);
    if (pointed) ctx.lineTo(endPt.x + endPt.tx * Math.max(2.2, endPt.r * 2.6), endPt.y + endPt.ty * Math.max(2.2, endPt.r * 2.6));
    else ctx.quadraticCurveTo(endPt.x + endPt.tx * endPt.r * 0.85, endPt.y + endPt.ty * endPt.r * 0.85, right[steps][0], right[steps][1]);
    for (let i = steps; i >= 0; i--) ctx.lineTo(right[i][0], right[i][1]);
    ctx.closePath(); ctx.fill();
    if (r0 >= 2.2) {
      ctx.strokeStyle = theme.barkHi; ctx.lineWidth = Math.max(0.65, r0 * 0.11); ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(left[0][0], left[0][1]);
      for (let i = 1; i < steps; i++) ctx.lineTo(left[i][0], left[i][1]);
      ctx.stroke();
    }
  }

  function drawWindWisps(t, gustActive, reach) {
    const strength = Math.abs(gustActive);
    if (strength <= 0.30) return;
    const alpha = smoothstep((strength - 0.30) / 0.65) * theme.windMax, dir = gustActive >= 0 ? 1 : -1;
    ctx.save(); ctx.lineCap = 'round';
    for (let i = 0; i < 2; i++) {
      const yB = H * (0.22 + i * 0.24) + Math.sin(t * 0.0012 + i * 2.1) * 14;
      const x0 = dir > 0 ? Math.max(20, reach * 0.35) : W * 0.72, x1 = dir > 0 ? Math.min(W * 0.80, reach + 480) : Math.max(30, reach * 0.3);
      const grad = ctx.createLinearGradient(x0, yB, x1, yB);
      grad.addColorStop(0, theme.wind + '0)'); grad.addColorStop(0.35, theme.wind + alpha.toFixed(3) + ')');
      grad.addColorStop(0.75, theme.wind + (alpha * 0.65).toFixed(3) + ')'); grad.addColorStop(1, theme.wind + '0)');
      ctx.strokeStyle = grad; ctx.lineWidth = 1.6 - i * 0.35; ctx.beginPath(); ctx.moveTo(x0, yB);
      ctx.bezierCurveTo(x0 + (x1 - x0) * 0.33, yB - 26 + i * 18, x0 + (x1 - x0) * 0.66, yB + 24 - i * 12, x1, yB - 8 + i * 10);
      ctx.stroke();
    }
    ctx.restore();
  }

  const isVisible = () => enabled && (loggedIn || previewGrowth !== null);
  const clearCanvas = () => {
    if (wasDrawn) { ctx.clearRect(0, 0, W, H); wasDrawn = false; }
    liveBlossomPoints.length = 0; liveTipPoints.length = 0;
  };

  const poses = new Array(SEGMENTS.length);
  const bLayers = [[], [], []];

  function render(t, dt, windForce, gustActive) {
    if (!isVisible()) { clearCanvas(); return; }
    const goal = previewGrowth !== null ? previewGrowth : targetGrowth;
    currentGrowth = Math.abs(goal - currentGrowth) > 0.0005 ? currentGrowth + (goal - currentGrowth) * Math.min(1, 0.075 * dt) : goal;
    if (shimmer > 0) shimmer = Math.max(0, shimmer - 0.02 * dt);

    const { reach, alpha, maxBough } = layoutMetrics();
    const scrollShift = -Math.min(window.scrollY * 0.08, 48);
    ctx.clearRect(0, 0, W, H); wasDrawn = true;
    liveBlossomPoints.length = 0; liveTipPoints.length = 0;
    poses.fill(null); bLayers[0].length = 0; bLayers[1].length = 0; bLayers[2].length = 0;

    ctx.save(); ctx.globalAlpha = alpha;
    drawWindWisps(t, gustActive, reach);

    for (let i = 0; i < SEGMENTS.length; i++) {
      const [id, bough, parentIdx, atT, lenRatio, baseAngle, bend, r0, r1, flex, birth, span, blossoms] = SEGMENTS[i];
      if (bough > maxBough) continue;
      const g = smoothstep((currentGrowth - birth) / span);
      if (g <= 0.005) continue;

      let x0, y0, parentAng;
      if (parentIdx === -1) { x0 = -14; y0 = boughAnchorY(bough) + scrollShift; parentAng = 0; }
      else {
        const pp = poses[parentIdx];
        if (!pp || pp.g < atT * 0.85) continue;
        const a = quadAt(pp.x0, pp.y0, pp.cx, pp.cy, pp.x1, pp.y1, clamp(atT / Math.max(pp.g, 0.01), 0, 1));
        x0 = a.x; y0 = a.y; parentAng = pp.ang;
      }

      const sway = (windForce * 0.13 + gustActive * 0.15) * flex + Math.sin(t * 0.0014 + id * 1.17) * 0.026 * flex;
      const ang = parentAng + baseAngle + sway, len = reach * lenRatio * g;
      const x1 = x0 + Math.cos(ang) * len, y1 = y0 + Math.sin(ang) * len;
      const mx = (x0 + x1) * 0.5 - Math.sin(ang) * len * bend, my = (y0 + y1) * 0.5 + Math.cos(ang) * len * bend;
      const radScale = 0.35 + 0.65 * g;
      const contIdx = CONT_CHILD[id];
      const contG = contIdx >= 0 ? smoothstep((currentGrowth - SEGMENTS[contIdx][10]) / SEGMENTS[contIdx][11]) : 0;
      const isLivingTip = g < 0.96 || contG < 0.30;
      const wStart = r0 * radScale;
      const wEnd = isLivingTip ? Math.min(r1 * radScale, 0.55 + 0.55 * contG) : (r1 * radScale * contG + 0.7 * (1 - contG));
      drawCalligraphicBranch(x0, y0, mx, my, x1, y1, wStart, wEnd, isLivingTip || r1 <= 1.2);
      poses[id] = { x0, y0, cx: mx, cy: my, x1, y1, ang, g };
      if (x1 > 4 && x1 < W - 4 && y1 > 4 && y1 < H - 4) liveTipPoints.push({ x: x1, y: y1 });

      // Delicate crimson bud perched on every active growing shoot tip
      if (g > 0.08 && g < 0.85) {
        const tipPt = quadAt(x0, y0, mx, my, x1, y1, 1);
        const tipAng = Math.atan2(tipPt.ty, tipPt.tx);
        bLayers[2].push({ x: x1 + Math.cos(tipAng) * 2.5, y: y1 + Math.sin(tipAng) * 2.5, spKey: 'bud', rot: tipAng + Math.PI / 2, bg: 0.22 + 0.14 * g, id: 2400 + id });
      }

      for (let b = 0; b < blossoms.length; b++) {
        const [bu, sideOff, spKey, rot, bBirth, bSpan, extra] = blossoms[b];
        const bg = smoothstep((currentGrowth - bBirth) / bSpan);
        if (bg <= 0.02 || bu > g + 0.05) continue;
        const pt = quadAt(x0, y0, mx, my, x1, y1, clamp(bu / Math.max(g, 0.01), 0, 1));
        const tl = Math.hypot(pt.tx, pt.ty) || 1;
        const bx = pt.x + (-pt.ty / tl) * sideOff * radScale, by = pt.y + (pt.tx / tl) * sideOff * radScale;
        bLayers[1].push({ x: bx, y: by, spKey, rot: rot + sway * 1.6, bg, id: id * 40 + b * 6 });

        for (let k = 1; k <= (extra || 0); k++) {
          const cg = smoothstep((currentGrowth - (bBirth + k * 0.036)) / bSpan);
          if (cg <= 0.03) continue;
          const ca = rot + k * 1.92 + (id % 5) * 0.42;
          const dist = (9.5 + k * 4.4) * (0.68 + 0.32 * radScale);
          bLayers[k % 2].push({
            x: bx + Math.cos(ca) * dist, y: by + Math.sin(ca) * dist,
            spKey: CLUSTER_KINDS[(id * 3 + b * 2 + k) % CLUSTER_KINDS.length],
            rot: ca + sway * 1.7, bg: cg, id: id * 40 + b * 6 + k,
          });
        }
      }
    }

    for (let z = 0; z < 3; z++) {
      const bucket = bLayers[z];
      for (let i = 0; i < bucket.length; i++) {
        const b = bucket[i], pulseBoost = 1 + shimmer * 0.14 * Math.sin(t * 0.012 + b.id);
        const isBud = b.spKey === 'bud' || b.bg < 0.36;
        const openT = isBud ? 0 : smoothstep((b.bg - 0.30) / 0.70);
        const sc = (isBud ? 0.50 + 0.62 * Math.min(1, b.bg / 0.36) : 0.58 + 0.48 * openT) * pulseBoost;
        const sp = isBud ? sprites.bud : (sprites[b.spKey] || sprites.md);
        ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(b.rot); ctx.scale(sc, sc);
        ctx.drawImage(sp.canvas, -sp.size / 2, -sp.size / 2, sp.size, sp.size);
        ctx.restore();
        if (b.x > 4 && b.x < W - 4 && b.y > 4 && b.y < H - 4) {
          if (!isBud && openT >= 0.30) liveBlossomPoints.push({ x: b.x, y: b.y });
          else liveTipPoints.push({ x: b.x, y: b.y });
        }
      }
    }
    ctx.restore();
  }

  function pickSpawnPoint() {
    if (!isVisible()) return null;
    if (liveBlossomPoints.length) return liveBlossomPoints[Math.floor(Math.random() * liveBlossomPoints.length)];
    if (liveTipPoints.length) return liveTipPoints[Math.floor(Math.random() * liveTipPoints.length)];
    return { x: 24, y: boughAnchorY(0) };
  }

  function setEnabled(val) {
    enabled = !!val;
    canvas.style.display = enabled ? 'block' : 'none';
    canvas.classList.toggle('sakura-active', enabled);
    if (!enabled) clearCanvas();
  }

  function updateFromProgress(progress, isUserLoggedIn, pulse) {
    const prevTarget = targetGrowth;
    loggedIn = !!isUserLoggedIn;
    targetGrowth = computeGrowth(progress);
    if (!initializedGrowth) { currentGrowth = targetGrowth; initializedGrowth = true; }
    if (!loggedIn && previewGrowth === null) { clearCanvas(); }
    else if (pulse && targetGrowth > prevTarget && isVisible()) {
      const now = performance.now();
      if (now - lastPulseAt > 250) { lastPulseAt = now; shimmer = 1; window.SakuraPetals?.burstFromTree?.(3); }
    }
    updateToggleTitle();
  }

  function setPreview(val) {
    if (val === null || val === undefined) { previewGrowth = null; if (!isVisible()) clearCanvas(); return; }
    previewGrowth = clamp(Number(val) || 0, 0, 1);
    currentGrowth = previewGrowth;
    render(performance.now(), 1, 0.55, 0);
  }

  new MutationObserver(() => { theme = getTheme(); rebuildSprites(); if (isVisible()) render(performance.now(), 1, 0.5, 0); })
    .observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  window.addEventListener('resize', resize);

  window.SakuraTree = {
    isVisible, setEnabled, updateFromProgress, setPreview, computeGrowth, render, pickSpawnPoint,
    getState: () => {
      const activeTarget = previewGrowth !== null ? previewGrowth : targetGrowth;
      return { loggedIn, enabled, currentGrowth, targetGrowth: activeTarget, stage: stageFor(activeTarget) };
    },
  };
})();
