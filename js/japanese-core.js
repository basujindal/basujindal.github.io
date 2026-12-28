// Japanese Kana Flashcards — icons, state, progress + cloud sync, audio, haptics, helpers
(function() {
  const D = window.JP_DATA;
  const STORAGE_KEY = 'jp_kana_progress_v1';
  const $ = (id) => document.getElementById(id);

  // ========== Line-drawn icons (Lucide-style, currentColor) ==========
  const _SVG = (p) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
  const ICONS = {
    flame:    _SVG('<path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.4-.5-2-1-3-1-2.1-.2-4 2-6 .5 2.5 2 5 4 6.5s3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.2.4-2.3 1-3a2.5 2.5 0 0 0 2.5 2.5z"/>'),
    star:     _SVG('<polygon points="12 2 15.1 8.3 22 9.3 17 14.1 18.2 21 12 17.8 5.8 21 7 14.1 2 9.3 8.9 8.3 12 2"/>'),
    sparkles: _SVG('<path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1"/><circle cx="12" cy="12" r="3"/>'),
    target:   _SVG('<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>'),
    bulb:     _SVG('<line x1="9" y1="18" x2="15" y2="18"/><line x1="10" y1="22" x2="14" y2="22"/><path d="M15.1 14c.18-1 .65-1.7 1.4-2.5A4.65 4.65 0 0 0 18 8 6 6 0 0 0 6 8c0 1 .23 2.2 1.5 3.5.76.8 1.23 1.5 1.4 2.5"/>'),
    chevron:  _SVG('<polyline points="6 9 12 15 18 9"/>'),
    hand:     _SVG('<path d="M18 11V6a2 2 0 1 0-4 0"/><path d="M14 10V4a2 2 0 1 0-4 0v2"/><path d="M10 10.5V6a2 2 0 1 0-4 0v8"/><path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-6-2.34l-3.6-3.6a2 2 0 1 1 2.83-2.82L7 15"/>'),
    hash:     _SVG('<line x1="4" y1="9" x2="20" y2="9"/><line x1="4" y1="15" x2="20" y2="15"/><line x1="10" y1="3" x2="8" y2="21"/><line x1="16" y1="3" x2="14" y2="21"/>'),
    user:     _SVG('<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>'),
    users:    _SVG('<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>'),
    clock:    _SVG('<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>'),
    utensils: _SVG('<path d="M3 2v7a3 3 0 0 0 3 3h2a3 3 0 0 0 3-3V2"/><line x1="7" y1="12" x2="7" y2="22"/><path d="M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3v7"/>'),
    body:     _SVG('<circle cx="12" cy="5" r="2.5"/><path d="M12 8v6"/><path d="M9 11l3 3 3-3"/><path d="M9 21v-7M15 21v-7"/>'),
    box:      _SVG('<path d="M21 16V8a2 2 0 0 0-1-1.7l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.7l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.3 7 12 12 20.7 7"/><line x1="12" y1="22" x2="12" y2="12"/>'),
    pin:      _SVG('<path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/>'),
    mountain: _SVG('<path d="M22 19l-7-12-3 5-3-3-7 10z"/>'),
    palette:  _SVG('<circle cx="13.5" cy="6.5" r="0.5" fill="currentColor"/><circle cx="17.5" cy="10.5" r="0.5" fill="currentColor"/><circle cx="8.5" cy="7.5" r="0.5" fill="currentColor"/><circle cx="6.5" cy="12.5" r="0.5" fill="currentColor"/><path d="M12 22a10 10 0 1 1 10-10c0 1.7-1.5 3-3 3h-2c-1.7 0-3 1.3-3 3 0 1.4-1 2.5-2.4 2.8a4.5 4.5 0 0 1-3.6-1.3"/>'),
    paw:      _SVG('<circle cx="11" cy="4" r="2"/><circle cx="18" cy="8" r="2"/><circle cx="20" cy="16" r="2"/><circle cx="4" cy="8" r="2"/><circle cx="6" cy="16" r="2"/><path d="M8 22c1-3 3-4 4-4s3 1 4 4"/>'),
    sparkle:  _SVG('<path d="M12 3l1.6 4.4L18 9l-4.4 1.6L12 15l-1.6-4.4L6 9l4.4-1.6z"/><path d="M19 17l.5-1.5L21 15l-1.5-.5L19 13l-.5 1.5L17 15l1.5.5z"/>'),
    play:     _SVG('<polygon points="5 3 19 12 5 21 5 3"/>'),
  };
  const injectIcons = (root) => {
    (root || document).querySelectorAll('[data-icon]').forEach(el => {
      if (ICONS[el.dataset.icon]) el.innerHTML = ICONS[el.dataset.icon];
    });
  };

  // ========== Progress persistence & cloud sync ==========
  const defaultProgress = () => ({
    cards: {}, streak: 0, lastStudyDay: null, xp: 0,
    totalCorrect: 0, totalSeen: 0, reviewedToday: 0, reviewedDay: null,
    wordsSeen: {}, interactions: 0, version: 1,
  });

  function loadProgress() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? Object.assign(defaultProgress(), JSON.parse(raw)) : defaultProgress();
    } catch { return defaultProgress(); }
  }

  const state = {
    script: 'kata', mode: 'chart', progress: loadProgress(),
    studyQueue: [], studyIdx: 0, studyFlipped: false,
    quizMode: 'kana2roma', quizCard: null, quizCorrect: null,
    traceCard: null, traceCount: 0,
    factIdx: Math.floor(performance.now() % D.facts.length),
    quoteIdx: Math.floor(performance.now() % D.quotes.length),
    wordCat: 'all', wordView: 'quiz', wordShowRomaji: false,
    wordQuizCard: null, wordQuizCorrect: null,
    trickyView: 'list', trickyQuizCard: null, trickyQuizCorrect: null,
  };

  let cloudSyncTimer = null;
  let cloudSyncDirty = false;
  const isCloudLoggedIn = () => !!(window.InteractionsCommon && window.InteractionsCommon.isLoggedIn());
  const progressApiUrl = () => {
    const base = (window.InteractionsCommon && window.InteractionsCommon.API_BASE)
      || (window.APP_CONFIG && window.APP_CONFIG.API_BASE)
      || 'https://server.basujindal.me/api';
    return `${base}/japanese/progress`;
  };

  function parseDayKeyValue(dk) {
    if (!dk || typeof dk !== 'string') return 0;
    const parts = dk.split('-').map(n => parseInt(n, 10));
    return (parts.length === 3 && !parts.some(Number.isNaN)) ? parts[0] * 10000 + parts[1] * 100 + parts[2] : 0;
  }

  function mergeDayCounter(aDayStr, aVal, bDayStr, bVal) {
    const aDay = parseDayKeyValue(aDayStr), bDay = parseDayKeyValue(bDayStr);
    if (bDay > aDay) return [bDayStr, bVal || 0];
    if (aDay === bDay) return [aDayStr, Math.max(aVal || 0, bVal || 0)];
    return [aDayStr, aVal || 0];
  }

  const isSafeKey = (k) => k !== '__proto__' && k !== 'constructor' && k !== 'prototype';

  function mergeProgress(localRaw, remoteRaw) {
    const a = Object.assign(defaultProgress(), localRaw || {});
    const b = Object.assign(defaultProgress(), remoteRaw || {});
    const mergedCards = {};
    const keys = new Set([...Object.keys(a.cards || {}), ...Object.keys(b.cards || {})]);
    keys.forEach(ch => {
      if (!isSafeKey(ch)) return;
      const ca = (a.cards && a.cards[ch]) || { lvl: 0, seen: 0, correct: 0, lastSeen: 0, due: 0 };
      const cb = (b.cards && b.cards[ch]) || { lvl: 0, seen: 0, correct: 0, lastSeen: 0, due: 0 };
      const newer = (ca.lastSeen || 0) >= (cb.lastSeen || 0) ? ca : cb;
      mergedCards[ch] = {
        lvl: Math.max(ca.lvl || 0, cb.lvl || 0),
        seen: Math.max(ca.seen || 0, cb.seen || 0),
        correct: Math.max(ca.correct || 0, cb.correct || 0),
        lastSeen: Math.max(ca.lastSeen || 0, cb.lastSeen || 0),
        due: newer.due || Math.max(ca.due || 0, cb.due || 0),
      };
    });
    const mergedWords = {};
    Object.entries(b.wordsSeen || {}).forEach(([k, v]) => { if (isSafeKey(k)) mergedWords[k] = v; });
    Object.entries(a.wordsSeen || {}).forEach(([k, v]) => { if (isSafeKey(k)) mergedWords[k] = v; });
    const [lastStudyDay, streak] = mergeDayCounter(a.lastStudyDay, a.streak, b.lastStudyDay, b.streak);
    const [reviewedDay, reviewedToday] = mergeDayCounter(a.reviewedDay, a.reviewedToday, b.reviewedDay, b.reviewedToday);
    return {
      cards: mergedCards, streak, lastStudyDay,
      xp: Math.max(a.xp || 0, b.xp || 0),
      totalCorrect: Math.max(a.totalCorrect || 0, b.totalCorrect || 0),
      totalSeen: Math.max(a.totalSeen || 0, b.totalSeen || 0),
      reviewedToday, reviewedDay, wordsSeen: mergedWords,
      interactions: Math.max(a.interactions || 0, b.interactions || 0),
      version: 1,
    };
  }

  const hasAnyProgress = (p) => !!p && ((p.totalSeen || 0) > 0 || (p.xp || 0) > 0 ||
    (p.interactions || 0) > 0 || Object.keys(p.cards || {}).length > 0 || Object.keys(p.wordsSeen || {}).length > 0);
  const syncTree = (pulse = false) => window.SakuraTree?.updateFromProgress(state.progress, isCloudLoggedIn(), pulse);
  function recordInteraction(weight = 1) {
    state.progress.interactions = (state.progress.interactions || 0) + weight;
    saveProgress();
    syncTree(true);
  }

  function cancelPendingCloudSync() {
    if (cloudSyncTimer) { clearTimeout(cloudSyncTimer); cloudSyncTimer = null; }
    cloudSyncDirty = false;
  }

  function pushProgressToServer(useKeepalive = false) {
    if (!isCloudLoggedIn()) return Promise.resolve();
    cancelPendingCloudSync();
    return fetch(progressApiUrl(), {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      keepalive: useKeepalive,
      body: JSON.stringify({ progress: state.progress }),
    }).catch(() => {});
  }

  function scheduleCloudSync() {
    if (!isCloudLoggedIn()) return;
    cloudSyncDirty = true;
    if (cloudSyncTimer) clearTimeout(cloudSyncTimer);
    cloudSyncTimer = setTimeout(() => pushProgressToServer(false), 1200);
  }

  async function flushPendingSync() {
    if (cloudSyncDirty) await pushProgressToServer(false);
    cancelPendingCloudSync();
  }

  async function syncProgressFromServer() {
    if (!isCloudLoggedIn()) return;
    try {
      const resp = await fetch(progressApiUrl(), { credentials: 'include' });
      if (!resp.ok) return;
      const remote = (await resp.json())?.progress;
      if (remote && typeof remote === 'object') {
        const merged = mergeProgress(state.progress, remote);
        state.progress = merged;
        try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state.progress)); } catch {}
        refreshStats();
        JP.renderChart?.();
        JP.refreshWordsCounter?.();
        JP.updateStudyProgress?.();
        syncTree(false);
        if (JSON.stringify(merged) !== JSON.stringify(mergeProgress(remote, remote))) {
          pushProgressToServer(false);
        }
      } else if (hasAnyProgress(state.progress)) {
        pushProgressToServer(false);
      }
    } catch {}
  }

  function resetAllProgress() {
    cancelPendingCloudSync();
    state.progress = defaultProgress();
    saveProgress(true);
    refreshStats();
    JP.renderChart?.();
    JP.refreshWordsCounter?.();
    JP.updateStudyProgress?.();
    syncTree(false);
    if (isCloudLoggedIn()) fetch(progressApiUrl(), { method: 'DELETE', credentials: 'include' }).catch(() => {});
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && cloudSyncDirty) pushProgressToServer(true);
  });
  window.addEventListener('pagehide', () => {
    if (cloudSyncDirty) pushProgressToServer(true);
  });

  function saveProgress(skipCloud = false) {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state.progress)); } catch {}
    if (!skipCloud) scheduleCloudSync();
  }

  const dayKey = (d = new Date()) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;

  function touchStreakAndDailyCount() {
    const dk = dayKey();
    if (state.progress.lastStudyDay !== dk) {
      const yest = new Date(); yest.setDate(yest.getDate() - 1);
      state.progress.streak = state.progress.lastStudyDay === dayKey(yest) ? state.progress.streak + 1 : 1;
      state.progress.lastStudyDay = dk;
    }
    if (state.progress.reviewedDay !== dk) {
      state.progress.reviewedDay = dk;
      state.progress.reviewedToday = 0;
    }
    state.progress.reviewedToday++;
  }

  function getCard(char) {
    return state.progress.cards[char] || (state.progress.cards[char] = { lvl: 0, seen: 0, correct: 0, lastSeen: 0, due: 0 });
  }

  const SRS_INTERVALS = [60_000, 6 * 60_000, 10 * 60_000, 60 * 60_000, 12 * 3600_000, 4 * 24 * 3600_000, 14 * 24 * 3600_000];

  function recordAnswer(char, correct, quality) {
    const c = getCard(char);
    c.seen++;
    state.progress.totalSeen++;
    if (correct) {
      c.correct++;
      state.progress.totalCorrect++;
      state.progress.xp += (quality === 'easy' ? 15 : quality === 'good' ? 10 : 5);
      c.lvl = Math.min(5, c.lvl + (quality === 'easy' ? 2 : quality === 'good' ? 1 : 0));
    } else {
      c.lvl = Math.max(0, c.lvl - 1);
    }
    c.lastSeen = Date.now();
    c.due = Date.now() + (SRS_INTERVALS[c.lvl] || SRS_INTERVALS[SRS_INTERVALS.length - 1]);
    touchStreakAndDailyCount();
    saveProgress();
    refreshStats();
    syncTree(true);
  }

  function recordWordAnswer(wordKana, correct) {
    state.progress.totalSeen++;
    if (correct) { state.progress.totalCorrect++; state.progress.xp += 10; }
    state.progress.wordsSeen[wordKana] = 1;
    touchStreakAndDailyCount();
    saveProgress();
    refreshStats();
    JP.refreshWordsCounter?.();
    syncTree(true);
    if (correct) bumpStat('statXp');
  }

  // ========== Deck accessors & Stats UI ==========
  function activeDeck() {
    const out = [];
    const add = (key, script) => D.sets[key].forEach(k => out.push(Object.assign({ script }, k)));
    if (state.script === 'hira' || state.script === 'both') { add('hiraganaBasic', 'hira'); add('hiraganaDakuten', 'hira'); }
    if (state.script === 'kata' || state.script === 'both') { add('katakanaBasic', 'kata'); add('katakanaDakuten', 'kata'); }
    return out;
  }

  function refreshStats() {
    $('statStreak').textContent = state.progress.streak;
    $('statXp').textContent = state.progress.xp;
    $('statMastered').textContent = Object.values(state.progress.cards).filter(c => c.lvl >= 5).length;
    $('statTotal').textContent = Object.values(D.sets).reduce((s, a) => s + a.length, 0);
    const acc = state.progress.totalSeen ? Math.round(100 * state.progress.totalCorrect / state.progress.totalSeen) : null;
    $('statAcc').textContent = acc === null ? '—' : acc;
  }

  function bumpStat(id) {
    const el = $(id);
    if (!el) return;
    el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump');
  }

  // ========== Haptics & Audio ==========
  const HAPTIC_GOOD = 18;
  const HAPTIC_BAD = [16, 60, 16];
  const vibrate = (p) => { if (navigator.vibrate) { try { navigator.vibrate(p); } catch {} } };

  const KANA_TO_ROMAJI = {};
  Object.values(D.sets).forEach(arr => arr.forEach(k => { KANA_TO_ROMAJI[k.c] = k.r; }));
  const audioCache = new Map();
  let activeAudio = null;
  let cachedJpVoice = null;

  const NOVELTY_VOICES = /\b(eddy|flo|grandma|grandpa|reed|rocko|sandy|shelley|albert|bad news|bahh|bells|boing|bubbles|cellos|good news|jester|organ|superstar|trinoids|whisper|wobble|zarvox)\b/i;
  const PREFERRED_JP_VOICES = ['kyoko (premium)', 'kyoko (enhanced)', 'otoya (enhanced)', 'o-ren', 'hattori', 'kyoko', 'otoya', 'google 日本語', 'nanami', 'keita', 'haruka'];

  function pickJapaneseVoice() {
    if (!('speechSynthesis' in window)) return null;
    const jpVoices = (speechSynthesis.getVoices() || []).filter(v => v.lang && v.lang.toLowerCase().startsWith('ja'));
    if (!jpVoices.length) return null;
    const score = (v) => {
      const name = (v.name || '').toLowerCase();
      if (NOVELTY_VOICES.test(name)) return -100;
      for (let i = 0; i < PREFERRED_JP_VOICES.length; i++) {
        if (name.includes(PREFERRED_JP_VOICES[i])) return 100 - i * 5;
      }
      return (v.lang === 'ja-JP' ? 20 : 10) + (v.localService ? 5 : 0);
    };
    jpVoices.sort((a, b) => score(b) - score(a));
    return jpVoices[0];
  }

  if ('speechSynthesis' in window) {
    cachedJpVoice = pickJapaneseVoice();
    speechSynthesis.onvoiceschanged = () => { cachedJpVoice = pickJapaneseVoice(); };
  }

  function speakViaWebSpeech(text) {
    if (!('speechSynthesis' in window)) return;
    try {
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'ja-JP'; u.rate = 0.92; u.pitch = 1.0;
      const voice = cachedJpVoice || pickJapaneseVoice();
      if (voice) { cachedJpVoice = voice; u.voice = voice; }
      const needsDelay = window.speechSynthesis.speaking || window.speechSynthesis.pending;
      window.speechSynthesis.cancel();
      if (needsDelay) setTimeout(() => { try { window.speechSynthesis.speak(u); } catch {} }, 35);
      else window.speechSynthesis.speak(u);
    } catch {}
  }

  function speak(text) {
    if (!text) return;
    recordInteraction(1);
    const roma = KANA_TO_ROMAJI[text];
    if (roma) {
      try {
        if (activeAudio) { activeAudio.pause(); activeAudio.currentTime = 0; }
        let clip = audioCache.get(roma);
        if (!clip) { clip = new Audio(`audio/${roma}.mp3`); clip.preload = 'auto'; audioCache.set(roma, clip); }
        else clip.currentTime = 0;
        activeAudio = clip;
        const p = clip.play();
        if (p && typeof p.catch === 'function') p.catch(() => speakViaWebSpeech(text));
        return;
      } catch { speakViaWebSpeech(text); return; }
    }
    speakViaWebSpeech(text);
  }

  // ========== Helpers: shuffle, burst, toast ==========
  function shuffle(arr) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  function burst(el) {
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const colors = ['#ff8aa3', '#ffb7c5', '#d4a24c', '#84cc16', '#fcd34d'];
    const root = $('confetti');
    for (let i = 0; i < 14; i++) {
      const piece = document.createElement('div');
      piece.className = 'confetti-piece';
      piece.style.left = (rect.left + rect.width / 2 + (Math.random() - 0.5) * rect.width) + 'px';
      piece.style.top = (rect.top + rect.height / 2) + 'px';
      piece.style.background = colors[Math.floor(Math.random() * colors.length)];
      piece.style.animationDuration = '1.2s';
      root.appendChild(piece);
      setTimeout(() => piece.remove(), 1300);
    }
  }

  let toastTimer = null;
  function toast(msg) {
    const t = $('toast');
    t.textContent = msg;
    t.classList.add('show');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), 2400);
  }

  const JP = (window.JPApp = {
    D, $, state, injectIcons, defaultProgress, mergeProgress, saveProgress,
    syncProgressFromServer, flushPendingSync, resetAllProgress, syncTree, recordInteraction,
    getCard, recordAnswer, recordWordAnswer, activeDeck, refreshStats, bumpStat,
    HAPTIC_GOOD, HAPTIC_BAD, vibrate, NOVELTY_VOICES, PREFERRED_JP_VOICES,
    pickJapaneseVoice, speak, shuffle, burst, toast,
  });
  syncTree(false);
})();
