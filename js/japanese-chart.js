// Japanese Kana Flashcards — Gojuon chart, Detail modal, Study SRS, Kana Quiz, Trace mode
(function() {
  const JP = window.JPApp;
  const { D, $, state, getCard, recordAnswer, saveProgress, activeDeck, bumpStat,
    vibrate, HAPTIC_GOOD, HAPTIC_BAD, speak, shuffle, burst, toast } = JP;

  // ========== Gojuon Chart ==========
  const KANA_LAYOUT_BASIC = [
    ['',  [0,  1,  2,  3,  4]],
    ['k', [5,  6,  7,  8,  9]],
    ['s', [10, 11, 12, 13, 14]],
    ['t', [15, 16, 17, 18, 19]],
    ['n', [20, 21, 22, 23, 24]],
    ['h', [25, 26, 27, 28, 29]],
    ['m', [30, 31, 32, 33, 34]],
    ['y', [35, null, 36, null, 37]],
    ['r', [38, 39, 40, 41, 42]],
    ['w', [43, null, null, null, 44]],
    ['n', [45, null, null, null, null]],
  ];
  const KANA_LAYOUT_DAKUTEN = [
    ['g', [0,  1,  2,  3,  4]],
    ['z', [5,  6,  7,  8,  9]],
    ['d', [10, 11, 12, 13, 14]],
    ['b', [15, 16, 17, 18, 19]],
    ['p', [20, 21, 22, 23, 24]],
  ];

  function makeChartCell(cls, txt) {
    const e = document.createElement('div');
    e.className = cls;
    e.textContent = txt;
    return e;
  }

  function appendChartSection(root, title, dataset, layout, script, inlineFilters) {
    const heading = document.createElement('h3');
    heading.className = 'jp-chart-heading';
    heading.textContent = title;
    if (inlineFilters) {
      const headerRow = document.createElement('div');
      headerRow.className = 'jp-chart-header';
      headerRow.appendChild(heading);
      headerRow.appendChild(inlineFilters);
      root.appendChild(headerRow);
    } else {
      root.appendChild(heading);
    }
    const grid = document.createElement('div');
    grid.className = 'jp-chart-grid';
    grid.appendChild(makeChartCell('jp-chart-corner', ''));
    ['a', 'i', 'u', 'e', 'o'].forEach(v => grid.appendChild(makeChartCell('jp-chart-collabel', v)));
    layout.forEach(([label, indices]) => {
      grid.appendChild(makeChartCell('jp-chart-rowlabel', label || '–'));
      indices.forEach(idx => {
        if (idx == null) {
          grid.appendChild(makeChartCell('jp-chart-empty', ''));
          return;
        }
        const k = dataset[idx];
        const cell = document.createElement('div');
        cell.className = 'jp-chart-cell';
        cell.dataset.mastery = getCard(k.c).lvl;
        cell.innerHTML = `<span class="jp-mastery-dot"></span>
          <span class="jp-chart-cell-glyph">${k.c}</span>
          <span class="jp-chart-cell-romaji">${k.r}</span>`;
        cell.addEventListener('click', () => openModal(Object.assign({ script }, k)));
        grid.appendChild(cell);
      });
    });
    root.appendChild(grid);
  }

  function renderChart() {
    const root = $('kanaChart');
    const filters = document.querySelector('.jp-filters');
    if (filters) filters.remove();
    root.innerHTML = '';
    const showHira = state.script === 'hira' || state.script === 'both';
    const showKata = state.script === 'kata' || state.script === 'both';
    let firstFilters = filters;
    if (showHira) {
      appendChartSection(root, 'Hiragana ひらがな', D.sets.hiraganaBasic, KANA_LAYOUT_BASIC, 'hira', firstFilters);
      firstFilters = null;
      appendChartSection(root, 'Dakuten · Handakuten', D.sets.hiraganaDakuten, KANA_LAYOUT_DAKUTEN, 'hira');
    }
    if (showKata) {
      appendChartSection(root, 'Katakana カタカナ', D.sets.katakanaBasic, KANA_LAYOUT_BASIC, 'kata', firstFilters);
      firstFilters = null;
      appendChartSection(root, 'Dakuten · Handakuten', D.sets.katakanaDakuten, KANA_LAYOUT_DAKUTEN, 'kata');
    }
  }

  // ========== Shared Trace Canvas helper (live theme colors) ==========
  function createTraceCanvas(canvas, lineWidth, guideAlpha) {
    const ctx = canvas.getContext('2d');
    const W = canvas.width, H = canvas.height;
    const getColors = () => {
      const s = getComputedStyle(document.documentElement);
      return {
        ink: (s.getPropertyValue('--accent') || '').trim() || '#525252',
        guide: (s.getPropertyValue('--text-secondary') || '').trim() || '#999',
      };
    };

    function drawFadedGlyph(char) {
      ctx.globalAlpha = guideAlpha;
      ctx.fillStyle = getColors().guide;
      ctx.font = `${Math.floor(W * 0.78)}px "Hiragino Mincho ProN", "Yu Mincho", serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(char, W / 2, H / 2 + W * 0.04);
      ctx.globalAlpha = 1;
    }

    function clearAll(showGuide) {
      ctx.clearRect(0, 0, W, H);
      ctx.strokeStyle = getColors().guide;
      ctx.globalAlpha = 0.18;
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 6]);
      ctx.beginPath();
      ctx.moveTo(W / 2, 0); ctx.lineTo(W / 2, H);
      ctx.moveTo(0, H / 2); ctx.lineTo(W, H / 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
      if (showGuide) drawFadedGlyph(showGuide);
    }

    let drawing = false, lastX = 0, lastY = 0;
    const pos = (e) => {
      const r = canvas.getBoundingClientRect();
      return { x: (e.clientX - r.left) * (W / r.width), y: (e.clientY - r.top) * (H / r.height) };
    };
    canvas.onpointerdown = e => {
      e.preventDefault();
      canvas.setPointerCapture?.(e.pointerId);
      drawing = true;
      const p = pos(e); lastX = p.x; lastY = p.y;
    };
    canvas.onpointermove = e => {
      if (!drawing) return;
      const p = pos(e);
      ctx.strokeStyle = getColors().ink;
      ctx.lineWidth = lineWidth;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(lastX, lastY);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
      lastX = p.x; lastY = p.y;
    };
    canvas.onpointerup = canvas.onpointercancel = () => { drawing = false; };

    return { clearAll, drawFadedGlyph };
  }

  // ========== Detail Modal ==========
  let modalTraceBoard = null;

  function openModal(k) {
    $('modalGlyph').textContent = k.c;
    $('modalRomaji').textContent = k.r;
    $('modalMnemonic').textContent = '';
    $('modalMnemonic').classList.add('hidden');
    $('modalExWord').textContent = k.w + ' (' + k.wr + ')';
    $('modalExMeaning').textContent = k.wm;
    $('modalKanji').classList.add('hidden');
    document.querySelector('.jp-modal-example').style.display = '';
    $('modalSpeak').onclick = () => speak(k.c);
    const wrap = $('modalTrace');
    const canvas = $('traceCanvas');
    if (wrap && canvas) {
      wrap.classList.remove('hidden');
      if (!modalTraceBoard) modalTraceBoard = createTraceCanvas(canvas, 5, 0.22);
      modalTraceBoard.clearAll(k.c);
      $('traceClear').onclick = () => modalTraceBoard.clearAll(k.c);
    }
    $('cardModal').classList.remove('hidden');
  }

  function openWordModal(word) {
    $('modalGlyph').textContent = word.w;
    $('modalRomaji').textContent = word.r;
    $('modalMnemonic').textContent = word.m;
    $('modalMnemonic').classList.remove('hidden');
    if (word.k) { $('modalKanji').textContent = word.k; $('modalKanji').classList.remove('hidden'); }
    else $('modalKanji').classList.add('hidden');
    document.querySelector('.jp-modal-example').style.display = 'none';
    $('modalSpeak').onclick = () => speak(word.w);
    $('modalTrace').classList.add('hidden');
    $('cardModal').classList.remove('hidden');
    if (!state.progress.wordsSeen[word.w]) {
      state.progress.wordsSeen[word.w] = 1;
      saveProgress();
      JP.refreshWordsCounter?.();
      const card = document.querySelector(`.jp-word-card[data-w="${word.w}"]`);
      if (card) card.classList.add('seen');
    }
  }

  function closeModal() { $('cardModal').classList.add('hidden'); }

  // ========== Study (SRS) ==========
  function buildStudyQueue() {
    const deck = activeDeck();
    deck.sort((a, b) => {
      const ca = getCard(a.c), cb = getCard(b.c);
      const ra = (Date.now() > ca.due ? 100 : 0) + (5 - ca.lvl) * 10 + Math.random() * 5;
      const rb = (Date.now() > cb.due ? 100 : 0) + (5 - cb.lvl) * 10 + Math.random() * 5;
      return rb - ra;
    });
    state.studyQueue = deck;
    state.studyIdx = 0;
    state.studyFlipped = false;
  }

  function updateStudyProgress() {
    $('studyCount').textContent = state.progress.reviewedToday;
    $('studyBar').style.width = Math.min(100, (state.progress.reviewedToday / 20) * 100) + '%';
  }

  function showStudyCard() {
    const k = state.studyQueue[state.studyIdx % state.studyQueue.length];
    state.quizCard = k;
    state.studyFlipped = false;
    $('studyCard').classList.remove('flipped');
    $('studyGlyph').textContent = k.c;
    $('studyRomaji').textContent = k.r;
    $('studyExWord').textContent = k.w + (k.wr === k.w ? '' : ' · ' + k.wr);
    $('studyExMeaning').textContent = k.wm;
    $('studyMini').textContent = (k.script === 'hira' ? 'ひらがな' : 'カタカナ') + ' · L' + getCard(k.c).lvl;
    const g = $('studyGlyph'); g.style.animation = 'none'; void g.offsetWidth; g.style.animation = '';
    updateStudyProgress();
  }

  function studyAnswer(quality) {
    const k = state.quizCard;
    const correct = quality !== 'again';
    recordAnswer(k.c, correct, quality);
    vibrate(correct ? HAPTIC_GOOD : HAPTIC_BAD);
    bumpStat('statXp');
    if (quality === 'easy') burst($('studyCard'));
    state.studyIdx++;
    setTimeout(showStudyCard, 250);
  }

  // ========== Kana Quiz ==========
  function pickWeightedCard(deck) {
    const pool = deck.slice().sort((a, b) =>
      (5 - getCard(a.c).lvl) - (5 - getCard(b.c).lvl) + (Math.random() - 0.5)
    );
    return pool[Math.floor(Math.random() * Math.min(8, pool.length))];
  }

  function nextQuiz() {
    const fb = $('quizFeedback'); fb.textContent = ''; fb.className = 'jp-quiz-feedback';
    $('quizNext').classList.add('hidden');
    const deck = activeDeck();
    if (deck.length < 4) {
      $('quizQuestion').textContent = '?';
      $('quizOptions').innerHTML = '<p>Need at least 4 kana selected.</p>';
      return;
    }
    const q = pickWeightedCard(deck);
    state.quizCard = q;
    const otherKey = state.quizMode === 'kana2roma' ? 'r' : 'c';
    const promptKey = state.quizMode === 'kana2roma' ? 'c' : 'r';
    $('quizQuestion').textContent = q[promptKey];
    $('quizQuestion').className = 'jp-quiz-question';
    const distractors = shuffle(deck.filter(d => d[otherKey] !== q[otherKey]));
    const options = shuffle([q, ...distractors.slice(0, 3)]);
    state.quizCorrect = q[otherKey];
    const opts = $('quizOptions');
    opts.innerHTML = '';
    options.forEach(o => {
      const btn = document.createElement('button');
      btn.className = 'jp-opt';
      btn.textContent = o[otherKey];
      btn.dataset.value = o[otherKey];
      btn.addEventListener('click', () => answerQuiz(btn, o[otherKey] === q[otherKey]));
      opts.appendChild(btn);
    });
  }

  function answerQuiz(btn, correct) {
    document.querySelectorAll('#quizOptions .jp-opt').forEach(b => {
      b.disabled = true;
      if (b.dataset.value === state.quizCorrect) b.classList.add('correct');
    });
    if (!correct) btn.classList.add('wrong');
    const fb = $('quizFeedback');
    if (correct) {
      fb.textContent = `✓ Correct! ${state.quizCard.c} = ${state.quizCard.r}`;
      fb.className = 'jp-quiz-feedback good';
      $('quizQuestion').classList.add('pulse');
      vibrate(HAPTIC_GOOD);
      window._quizScore = (window._quizScore || 0) + 1;
      window._quizCombo = (window._quizCombo || 0) + 1;
      if (window._quizCombo % 5 === 0) toast(`🔥 ${window._quizCombo}× combo!`);
    } else {
      fb.textContent = `✗ Was ${state.quizCard.c} = ${state.quizCard.r}`;
      fb.className = 'jp-quiz-feedback bad';
      $('quizQuestion').classList.add('shake');
      vibrate(HAPTIC_BAD);
      window._quizCombo = 0;
    }
    $('quizScore').textContent = window._quizScore || 0;
    $('quizCombo').textContent = window._quizCombo || 0;
    recordAnswer(state.quizCard.c, correct, correct ? 'good' : 'again');
    $('quizNext').classList.remove('hidden');
    $('quizNext').focus();
  }

  // ========== Trace Mode ==========
  let traceTabBoard = null;
  function ensureTraceBoard() {
    if (!traceTabBoard) {
      const canvas = $('traceBoard');
      if (canvas) traceTabBoard = createTraceCanvas(canvas, 6, 0.18);
    }
    return traceTabBoard;
  }

  function nextTrace() {
    const deck = activeDeck();
    if (!deck.length) return;
    const k = pickWeightedCard(deck);
    state.traceCard = k;
    $('tracePromptRomaji').textContent = k.r;
    $('traceAnswer').classList.add('hidden');
    $('traceAnswerGlyph').textContent = k.c;
    const board = ensureTraceBoard();
    if (board) board.clearAll(false);
  }

  function revealTrace() {
    const k = state.traceCard;
    if (!k) return;
    const board = ensureTraceBoard();
    if (board) board.drawFadedGlyph(k.c);
    $('traceAnswer').classList.remove('hidden');
    recordAnswer(k.c, true, 'good');
  }

  function advanceTrace() {
    const wasRevealed = !$('traceAnswer').classList.contains('hidden');
    if (state.traceCard && !wasRevealed) recordAnswer(state.traceCard.c, true, 'good');
    state.traceCount++;
    $('traceCount').textContent = state.traceCount;
    nextTrace();
  }

  function clearTraceBoard() {
    const board = ensureTraceBoard();
    const revealed = !$('traceAnswer').classList.contains('hidden');
    if (board) board.clearAll(revealed && state.traceCard ? state.traceCard.c : false);
  }

  Object.assign(JP, {
    renderChart, openModal, openWordModal, closeModal,
    buildStudyQueue, showStudyCard, updateStudyProgress, studyAnswer,
    nextQuiz, nextTrace, revealTrace, advanceTrace, clearTraceBoard,
  });
})();
