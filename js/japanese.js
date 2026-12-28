// Japanese Kana Flashcards — mode switching, filters, quotes, auth, sakura toggle, boot
(function() {
  const JP = window.JPApp;
  const { D, $, state, injectIcons, refreshStats, syncProgressFromServer,
    flushPendingSync, resetAllProgress, speak, toast } = JP;

  // ========== Mode switching ==========
  function setMode(mode) {
    state.mode = mode;
    document.querySelectorAll('.jp-mode').forEach(b => b.classList.toggle('active', b.dataset.mode === mode));
    const targetPanel = 'panel' + mode.charAt(0).toUpperCase() + mode.slice(1);
    ['Chart', 'Study', 'Quiz', 'Trace', 'Words', 'Tricky'].forEach(m => {
      $('panel' + m).classList.toggle('hidden', 'panel' + m !== targetPanel);
    });
    if (mode === 'study') { JP.buildStudyQueue(); JP.showStudyCard(); }
    if (mode === 'quiz') {
      window._quizScore = 0; window._quizCombo = 0;
      $('quizScore').textContent = 0; $('quizCombo').textContent = 0;
      JP.nextQuiz();
    }
    if (mode === 'trace') JP.nextTrace();
    if (mode === 'words') { JP.renderWordCats(); JP.renderWordGrid(); JP.setWordView(state.wordView); }
    if (mode === 'tricky') { JP.renderTrickyList(); JP.setTrickyView('list'); }

    const tabs = document.querySelector('.jp-modes');
    if (tabs) {
      window.scrollTo({ top: tabs.getBoundingClientRect().top + window.scrollY - 12, behavior: 'smooth' });
    }
  }

  // ========== Script filters ==========
  function bindFilters() {
    document.querySelectorAll('.jp-pills').forEach(group => {
      const key = group.dataset.group;
      group.querySelectorAll('.jp-pill').forEach(pill => {
        pill.addEventListener('click', () => {
          group.querySelectorAll('.jp-pill').forEach(p => p.classList.remove('active'));
          pill.classList.add('active');
          if (key === 'script') state.script = pill.dataset.value;
          JP.renderChart();
          if (state.mode === 'study') { JP.buildStudyQueue(); JP.showStudyCard(); }
          if (state.mode === 'quiz') JP.nextQuiz();
          if (state.mode === 'trace') JP.nextTrace();
        });
      });
    });
  }

  // ========== Quote & fact rotation ==========
  function rotateQuote() {
    const q = D.quotes[state.quoteIdx % D.quotes.length];
    const el = $('jpQuote');
    el.style.opacity = 0;
    setTimeout(() => {
      el.querySelector('.jp-q-jp').textContent = q.jp;
      el.querySelector('.jp-q-en').textContent = q.romaji + ' — ' + q.en;
      el.style.opacity = 1;
    }, 300);
    state.quoteIdx++;
  }

  function showFact() {
    $('jpFact').textContent = D.facts[state.factIdx % D.facts.length];
  }

  // ========== GitHub OAuth & Cloud Progress ==========
  function initAuth() {
    const IC = window.InteractionsCommon;
    if (!IC) return;
    const loginBtn = $('jpLogin');
    const logoutBtn = $('jpLogout');
    const userChip = $('jpUserChip');
    const userAvatar = $('jpUserAvatar');
    const userName = $('jpUserName');
    if (!loginBtn || !userChip) return;

    function render(user) {
      const loggedIn = !!user && !!user.name;
      loginBtn.classList.toggle('hidden', loggedIn);
      userChip.classList.toggle('hidden', !loggedIn);
      if (loggedIn) {
        userName.textContent = user.name;
        userAvatar.textContent = '';
        const cleanAvatar = IC.safeAvatarUrl(user.avatar);
        if (cleanAvatar) {
          const img = document.createElement('img');
          img.src = cleanAvatar;
          img.alt = user.name || 'User';
          userAvatar.appendChild(img);
        } else {
          userAvatar.textContent = IC.getInitials(user.name);
        }
      }
    }

    function applyAuth(syncServer) {
      const auth = IC.getAuthState();
      const loggedIn = IC.isLoggedIn();
      render(loggedIn ? auth.user : null);
      JP.syncTree?.(false);
      if (loggedIn && syncServer) syncProgressFromServer();
    }

    const cb = IC.handleAuthCallback();
    if (cb && cb.pendingAuthSync) {
      cb.promise.then(() => applyAuth(true));
    } else {
      applyAuth(true);
    }

    window.addEventListener('auth-state-changed', (e) => {
      if (e.detail && e.detail.changed) applyAuth(true);
    });

    loginBtn.addEventListener('click', () => {
      window.location.href = IC.getLoginUrl(window.location.href);
    });
    logoutBtn.addEventListener('click', async () => {
      await flushPendingSync();
      await IC.clearAuthState();
      render(null);
      JP.syncTree?.(false);
      window.location.reload();
    });
  }

  // ========== Sakura Petals toggle ==========
  function initSakuraToggle() {
    const btn = $('sakuraToggle');
    const label = $('sakuraToggleLabel');
    const api = window.SakuraPetals;
    if (!btn || !api) return;
    const render = () => {
      const on = api.isEnabled();
      btn.setAttribute('aria-pressed', String(on));
      if (label) label.textContent = on ? 'Petals: On' : 'Petals: Off';
    };
    render();
    btn.addEventListener('click', () => {
      api.setEnabled(!api.isEnabled());
      render();
    });
  }

  // ========== Wire up ==========
  function init() {
    injectIcons();
    refreshStats();
    JP.renderChart();
    showFact();
    rotateQuote();
    setInterval(rotateQuote, 18000);
    bindFilters();
    initAuth();
    initSakuraToggle();

    // Modal close handlers
    document.querySelectorAll('#cardModal [data-close]').forEach(el => el.addEventListener('click', JP.closeModal));
    document.addEventListener('keydown', e => { if (e.key === 'Escape') JP.closeModal(); });

    // Mode tabs
    document.querySelectorAll('.jp-mode').forEach(b => b.addEventListener('click', () => {
      setMode(b.dataset.mode);
      JP.recordInteraction?.(1);
    }));

    // Study card & SRS buttons
    $('studyCard').addEventListener('click', () => {
      state.studyFlipped = !state.studyFlipped;
      $('studyCard').classList.toggle('flipped', state.studyFlipped);
      JP.recordInteraction?.(1);
    });
    $('studyAgain').addEventListener('click', e => { e.stopPropagation(); JP.studyAnswer('again'); });
    $('studyHard').addEventListener('click', e => { e.stopPropagation(); JP.studyAnswer('hard'); });
    $('studyGood').addEventListener('click', e => { e.stopPropagation(); JP.studyAnswer('good'); });
    $('studyEasy').addEventListener('click', e => { e.stopPropagation(); JP.studyAnswer('easy'); });
    $('studySpeak').addEventListener('click', e => { e.stopPropagation(); speak(state.quizCard?.c || ''); });

    // Quiz mode toggle & next
    document.querySelectorAll('[data-quiz]').forEach(p => {
      p.addEventListener('click', () => {
        document.querySelectorAll('[data-quiz]').forEach(x => x.classList.remove('active'));
        p.classList.add('active');
        state.quizMode = p.dataset.quiz;
        JP.nextQuiz();
      });
    });
    $('quizNext')?.addEventListener('click', JP.nextQuiz);

    // Trace mode controls & canvas stroke interaction tracking
    $('traceBoardClear').addEventListener('click', JP.clearTraceBoard);
    $('traceBoardReveal').addEventListener('click', JP.revealTrace);
    $('traceBoardNext').addEventListener('click', JP.advanceTrace);
    $('traceBoard')?.addEventListener('pointerup', () => JP.recordInteraction?.(1));
    $('traceCanvas')?.addEventListener('pointerup', () => JP.recordInteraction?.(1));
    $('kanaChart')?.addEventListener('click', e => { if (e.target.closest('.jp-chart-cell')) JP.recordInteraction?.(1); });
    $('wordGrid')?.addEventListener('click', e => { if (e.target.closest('.jp-word-card')) JP.recordInteraction?.(1); });

    // Words controls
    document.querySelectorAll('[data-wordview]').forEach(p => {
      p.addEventListener('click', () => JP.setWordView(p.dataset.wordview));
    });
    $('wordQuizNext')?.addEventListener('click', JP.nextWordQuiz);
    $('wordQuizSpeak')?.addEventListener('click', e => {
      e.stopPropagation();
      if (state.wordQuizCard) speak(state.wordQuizCard.w);
    });
    const rt = $('wordRomajiToggle');
    if (rt) {
      rt.checked = state.wordShowRomaji;
      JP.applyRomajiVisibility();
      rt.addEventListener('change', () => {
        state.wordShowRomaji = rt.checked;
        JP.applyRomajiVisibility();
      });
    }

    // Tricky controls
    $('trickyQuizBtn').addEventListener('click', () => {
      JP.setTrickyView(state.trickyView === 'quiz' ? 'list' : 'quiz');
    });
    $('trickyNext').addEventListener('click', JP.nextTrickyQuiz);
    $('trickyExit').addEventListener('click', () => JP.setTrickyView('list'));
    $('trickyQuizSpeak').addEventListener('click', e => {
      e.stopPropagation();
      if (state.trickyQuizCard) speak(state.trickyQuizCard.c);
    });

    // Fact & Tools
    $('factNext').addEventListener('click', () => { state.factIdx++; showFact(); JP.recordInteraction?.(1); });
    $('resetProgress').addEventListener('click', () => {
      if (confirm('Reset all progress and streak? This cannot be undone.')) {
        resetAllProgress();
        toast('Progress reset.');
      }
    });
    $('exportProgress').addEventListener('click', () => {
      const blob = new Blob([JSON.stringify(state.progress, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = 'kana-progress.json'; a.click();
      URL.revokeObjectURL(url);
    });

    // Keyboard shortcuts
    document.addEventListener('keydown', e => {
      if (e.target.matches('input, textarea')) return;
      if (state.mode === 'study') {
        if (e.code === 'Space') { e.preventDefault(); $('studyCard').click(); }
        if (e.key === '1') JP.studyAnswer('again');
        if (e.key === '2') JP.studyAnswer('hard');
        if (e.key === '3') JP.studyAnswer('good');
        if (e.key === '4') JP.studyAnswer('easy');
      }
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
