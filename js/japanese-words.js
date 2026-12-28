// Japanese Kana Flashcards — Words browse & quiz, Tricky lookalikes list & quiz
(function() {
  const JP = window.JPApp;
  const { D, $, state, injectIcons, recordAnswer, recordWordAnswer,
    vibrate, HAPTIC_GOOD, HAPTIC_BAD, speak, shuffle, toast } = JP;

  // ========== Words mode ==========
  function filteredWords() {
    return state.wordCat === 'all' ? D.words : D.words.filter(w => w.cat === state.wordCat);
  }

  function refreshWordsCounter() {
    const seenCount = Object.keys(state.progress.wordsSeen || {}).length;
    if ($('wordSeen')) $('wordSeen').textContent = seenCount;
    if ($('wordTotal')) $('wordTotal').textContent = D.words.length;
  }

  function renderWordCats() {
    const root = $('wordCats');
    root.innerHTML = '';
    D.wordCategories.forEach(cat => {
      const count = cat.id === 'all' ? D.words.length : D.words.filter(w => w.cat === cat.id).length;
      const btn = document.createElement('button');
      btn.className = 'jp-word-cat' + (state.wordCat === cat.id ? ' active' : '');
      btn.dataset.cat = cat.id;
      btn.innerHTML = `<span class="jp-word-cat-icon" data-icon="${cat.icon}"></span><span>${cat.label}</span><span class="jp-word-cat-count">${count}</span>`;
      btn.addEventListener('click', () => {
        state.wordCat = cat.id;
        renderWordCats();
        renderWordGrid();
      });
      root.appendChild(btn);
    });
    injectIcons(root);
  }

  function renderWordGrid() {
    const grid = $('wordGrid');
    grid.innerHTML = '';
    filteredWords().forEach(w => {
      const card = document.createElement('div');
      card.className = 'jp-word-card' + (state.progress.wordsSeen[w.w] ? ' seen' : '');
      card.dataset.w = w.w;
      card.innerHTML = `
        <div class="jp-wc-kanji">${w.k || ''}</div>
        <div class="jp-wc-kana">${w.w}</div>
        <div class="jp-wc-romaji">${w.r}</div>
        <div class="jp-wc-meaning">${w.m}</div>`;
      card.addEventListener('click', () => JP.openWordModal(w));
      grid.appendChild(card);
    });
    refreshWordsCounter();
  }

  function setWordView(view) {
    state.wordView = view;
    document.querySelectorAll('[data-wordview]').forEach(p => p.classList.toggle('active', p.dataset.wordview === view));
    $('wordGrid').classList.toggle('hidden', view !== 'browse');
    $('wordCats').classList.toggle('hidden', view !== 'browse');
    $('wordQuizPanel').classList.toggle('hidden', view !== 'quiz');
    if (view === 'quiz') nextWordQuiz();
    if (view === 'browse') renderWordGrid();
  }

  function applyRomajiVisibility() {
    document.body.classList.toggle('hide-romaji', !state.wordShowRomaji);
  }

  function nextWordQuiz() {
    const fb = $('wordQuizFeedback'); fb.textContent = ''; fb.className = 'jp-quiz-feedback';
    $('wordQuizNext').classList.add('hidden');
    const pool = filteredWords();
    if (pool.length < 4) {
      $('wordQuizQuestion').textContent = '?';
      $('wordQuizRomaji').textContent = '';
      $('wordQuizOptions').innerHTML = '<p style="grid-column:1/-1;text-align:center;color:var(--text-secondary);">Pick a category with 4+ words.</p>';
      return;
    }
    const q = pool[Math.floor(Math.random() * pool.length)];
    state.wordQuizCard = q;
    state.wordQuizCorrect = q.m;
    $('wordQuizQuestion').textContent = q.w;
    $('wordQuizRomaji').textContent = q.r;
    $('wordQuizQuestion').className = 'jp-word-quiz-question';
    const distractors = shuffle(D.words.filter(o => o.m !== q.m));
    const options = shuffle([q, ...distractors.slice(0, 3)]);
    const opts = $('wordQuizOptions');
    opts.innerHTML = '';
    options.forEach(o => {
      const btn = document.createElement('button');
      btn.className = 'jp-opt';
      btn.textContent = o.m;
      btn.dataset.value = o.m;
      btn.addEventListener('click', () => answerWordQuiz(btn, o.m === q.m));
      opts.appendChild(btn);
    });
  }

  function answerWordQuiz(btn, correct) {
    document.querySelectorAll('#wordQuizOptions .jp-opt').forEach(b => {
      b.disabled = true;
      if (b.dataset.value === state.wordQuizCorrect) b.classList.add('correct');
    });
    if (!correct) btn.classList.add('wrong');
    const fb = $('wordQuizFeedback');
    const q = state.wordQuizCard;
    const summary = `${q.w} (${q.r}) = ${q.m}` + (q.k ? ` · ${q.k}` : '');
    if (correct) {
      fb.textContent = `✓ ${summary}`;
      fb.className = 'jp-quiz-feedback good';
      $('wordQuizQuestion').classList.add('pulse');
      vibrate(HAPTIC_GOOD);
      speak(q.w);
      window._wordCombo = (window._wordCombo || 0) + 1;
      if (window._wordCombo % 5 === 0) toast(`🎋 ${window._wordCombo}× combo!`);
    } else {
      fb.textContent = `✗ ${summary}`;
      fb.className = 'jp-quiz-feedback bad';
      $('wordQuizQuestion').classList.add('shake');
      vibrate(HAPTIC_BAD);
      window._wordCombo = 0;
    }
    recordWordAnswer(q.w, correct);
    $('wordQuizNext').classList.remove('hidden');
    $('wordQuizNext').focus();
  }

  // ========== Tricky (easily confused kana) ==========
  function trickyDeck() {
    const out = [];
    D.tricky.forEach(g => g.kana.forEach(k => out.push(Object.assign({ script: g.script }, k))));
    return out;
  }

  function renderTrickyList() {
    const root = $('trickyList');
    root.innerHTML = '';
    D.tricky.forEach(group => {
      const card = document.createElement('div');
      card.className = 'jp-tricky-card';
      const scriptLabel = group.script === 'hira' ? 'ひらがな · Hiragana'
        : group.script === 'kata' ? 'カタカナ · Katakana'
        : 'Cross-script · ひらがな vs カタカナ';
      const row = group.kana.map(k =>
        `<div class="jp-tricky-glyph" data-c="${k.c}" data-r="${k.r}">
          <div class="jp-tricky-glyph-c">${k.c}</div>
          <div class="jp-tricky-glyph-r">${k.r}</div>
        </div>`
      ).join('');
      card.innerHTML = `
        <div class="jp-tricky-script">${scriptLabel}</div>
        <div class="jp-tricky-row">${row}</div>
        <div class="jp-tricky-hint">${group.hint}</div>`;
      card.querySelectorAll('.jp-tricky-glyph').forEach(el => {
        el.addEventListener('click', () => speak(el.dataset.c));
      });
      root.appendChild(card);
    });
  }

  function setTrickyView(view) {
    state.trickyView = view;
    $('trickyList').classList.toggle('hidden', view !== 'list');
    $('trickyQuizPanel').classList.toggle('hidden', view !== 'quiz');
    $('trickyQuizBtn').textContent = view === 'quiz' ? 'Show list' : 'Practice quiz';
    if (view === 'quiz') nextTrickyQuiz();
  }

  function nextTrickyQuiz() {
    const fb = $('trickyFeedback'); fb.textContent = ''; fb.className = 'jp-quiz-feedback';
    $('trickyNext').classList.add('hidden');
    const group = D.tricky[Math.floor(Math.random() * D.tricky.length)];
    const q = group.kana[Math.floor(Math.random() * group.kana.length)];
    state.trickyQuizCard = q;
    state.trickyQuizCorrect = q.r;
    $('trickyQuestion').textContent = q.c;
    $('trickyQuestion').className = 'jp-quiz-question';
    let distractors = group.kana.filter(k => k.r !== q.r).slice();
    if (distractors.length < 3) {
      const extra = shuffle(trickyDeck().filter(k => k.r !== q.r && !distractors.some(d => d.r === k.r)));
      distractors = distractors.concat(extra.slice(0, 3 - distractors.length));
    }
    const options = shuffle([q, ...shuffle(distractors).slice(0, 3)]);
    const opts = $('trickyOptions');
    opts.innerHTML = '';
    options.forEach(o => {
      const btn = document.createElement('button');
      btn.className = 'jp-opt';
      btn.textContent = o.r;
      btn.dataset.value = o.r;
      btn.addEventListener('click', () => answerTrickyQuiz(btn, o.r === q.r));
      opts.appendChild(btn);
    });
  }

  function answerTrickyQuiz(btn, correct) {
    document.querySelectorAll('#trickyOptions .jp-opt').forEach(b => {
      b.disabled = true;
      if (b.dataset.value === state.trickyQuizCorrect) b.classList.add('correct');
    });
    if (!correct) btn.classList.add('wrong');
    const fb = $('trickyFeedback');
    const q = state.trickyQuizCard;
    fb.textContent = `${correct ? '✓' : '✗'} ${q.c} = ${q.r}`;
    fb.className = 'jp-quiz-feedback ' + (correct ? 'good' : 'bad');
    $('trickyQuestion').classList.add(correct ? 'pulse' : 'shake');
    vibrate(correct ? HAPTIC_GOOD : HAPTIC_BAD);
    recordAnswer(q.c, correct, correct ? 'good' : 'again');
    $('trickyNext').classList.remove('hidden');
    $('trickyNext').focus();
  }

  Object.assign(JP, {
    renderWordCats, renderWordGrid, refreshWordsCounter,
    setWordView, applyRomajiVisibility, nextWordQuiz,
    renderTrickyList, setTrickyView, nextTrickyQuiz,
  });
})();
