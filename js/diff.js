(function() {
  const MAX_DP_CELLS = 2_500_000;
  const MAX_PAIR_MATRIX = 4000;
  const SLIDING_PAIR_WINDOW = 15;
  const IMMEDIATE_LINE_THRESHOLD = 600;

  const graphemeSegmenter = typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function'
    ? new Intl.Segmenter(undefined, { granularity: 'grapheme' })
    : null;
  const wordSegmenter = typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function'
    ? new Intl.Segmenter(undefined, { granularity: 'word' })
    : null;

  function normalizeText(str) {
    return String(str == null ? '' : str).replace(/\r\n?/g, '\n');
  }

  function splitGraphemes(str) {
    if (!str) return [];
    if (graphemeSegmenter) {
      return Array.from(graphemeSegmenter.segment(str), s => s.segment);
    }
    return Array.from(str);
  }

  function splitWords(str) {
    if (!str) return [];
    const raw = wordSegmenter
      ? Array.from(wordSegmenter.segment(str), s => s.segment)
      : (str.match(/[\p{L}\p{N}_]+|\s+|[^\p{L}\p{N}_\s]/gu) || Array.from(str));
    // Split dotted/colon code tokens (e.g. user.name, v1.2.3, foo:bar) into sub-tokens
    const out = [];
    for (let i = 0; i < raw.length; i++) {
      const seg = raw[i];
      if (seg.length > 1 && /[.:]/.test(seg)) {
        const parts = seg.split(/([.:])/);
        for (let j = 0; j < parts.length; j++) {
          if (parts[j]) out.push(parts[j]);
        }
      } else {
        out.push(seg);
      }
    }
    return out;
  }

  function escapeHtml(text) {
    return String(text == null ? '' : text).replace(/[&<>"']/g, c => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
  }

  // Fast array diff: trims common prefix/suffix, uses flat Int32Array DP + push/reverse,
  // with linear fallback if the changed region exceeds MAX_DP_CELLS.
  function diffArrays(a, b) {
    const m = a.length;
    const n = b.length;
    let start = 0;
    while (start < m && start < n && a[start] === b[start]) start++;

    let endA = m;
    let endB = n;
    while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
      endA--;
      endB--;
    }

    const result = [];
    for (let i = 0; i < start; i++) {
      result.push({ type: 'unchanged', value: a[i] });
    }

    const midM = endA - start;
    const midN = endB - start;

    if (midM === 0) {
      for (let j = start; j < endB; j++) result.push({ type: 'added', value: b[j] });
    } else if (midN === 0) {
      for (let i = start; i < endA; i++) result.push({ type: 'removed', value: a[i] });
    } else if (midM * midN > MAX_DP_CELLS) {
      for (let i = start; i < endA; i++) result.push({ type: 'removed', value: a[i] });
      for (let j = start; j < endB; j++) result.push({ type: 'added', value: b[j] });
    } else {
      const stride = midN + 1;
      const dp = new Int32Array((midM + 1) * stride);
      for (let i = 1; i <= midM; i++) {
        const row = i * stride;
        const prevRow = (i - 1) * stride;
        const ai = a[start + i - 1];
        for (let j = 1; j <= midN; j++) {
          if (ai === b[start + j - 1]) {
            dp[row + j] = dp[prevRow + j - 1] + 1;
          } else {
            const up = dp[prevRow + j];
            const left = dp[row + j - 1];
            dp[row + j] = up >= left ? up : left;
          }
        }
      }

      const midDiff = [];
      let i = midM;
      let j = midN;
      while (i > 0 || j > 0) {
        if (i > 0 && j > 0 && a[start + i - 1] === b[start + j - 1]) {
          midDiff.push({ type: 'unchanged', value: a[start + i - 1] });
          i--;
          j--;
        } else if (j > 0 && (i === 0 || dp[i * stride + (j - 1)] >= dp[(i - 1) * stride + j])) {
          midDiff.push({ type: 'added', value: b[start + j - 1] });
          j--;
        } else {
          midDiff.push({ type: 'removed', value: a[start + i - 1] });
          i--;
        }
      }
      for (let k = midDiff.length - 1; k >= 0; k--) {
        result.push(midDiff[k]);
      }
    }

    for (let i = endA; i < m; i++) {
      result.push({ type: 'unchanged', value: a[i] });
    }
    return result;
  }

  function charDiff(s1, s2) {
    return diffArrays(splitGraphemes(s1), splitGraphemes(s2));
  }

  function wordDiff(s1, s2) {
    return diffArrays(splitWords(s1), splitWords(s2));
  }

  // O(L1 + L2) character-weighted multiset overlap upper bound to skip dissimilar line pairs
  function fastBagSimilarity(t1, t2, maxChars) {
    if (maxChars === 0) return 0;
    const counts = new Map();
    for (let i = 0; i < t1.length; i++) {
      counts.set(t1[i], (counts.get(t1[i]) || 0) + 1);
    }
    let commonChars = 0;
    for (let j = 0; j < t2.length; j++) {
      const tok = t2[j];
      const c = counts.get(tok);
      if (c > 0) {
        commonChars += tok.length;
        counts.set(tok, c - 1);
      }
    }
    return commonChars / maxChars;
  }

  function findSimilarPairs(removed, added, granularity = 'char') {
    if (!removed.length || !added.length) return [];
    const tokenize = granularity === 'word' ? splitWords : splitGraphemes;
    const remTokens = removed.map(tokenize);
    const addTokens = added.map(tokenize);
    const pairs = [];
    const usedAdded = new Set();
    const useWindow = removed.length * added.length > MAX_PAIR_MATRIX;

    for (let remIdx = 0; remIdx < removed.length; remIdx++) {
      const t1 = remTokens[remIdx];
      const len1 = removed[remIdx].length;
      let bestMatch = -1;
      let bestScore = 0.3;
      let bestDiff = null;

      const jStart = useWindow ? Math.max(0, remIdx - SLIDING_PAIR_WINDOW) : 0;
      const jEnd = useWindow ? Math.min(added.length, remIdx + SLIDING_PAIR_WINDOW + 1) : added.length;

      for (let addIdx = jStart; addIdx < jEnd; addIdx++) {
        if (usedAdded.has(addIdx)) continue;
        const t2 = addTokens[addIdx];
        const maxChars = Math.max(len1, added[addIdx].length);
        if (maxChars === 0) continue;
        if (fastBagSimilarity(t1, t2, maxChars) <= bestScore) continue;

        const d = diffArrays(t1, t2);
        let commonChars = 0;
        for (let k = 0; k < d.length; k++) {
          if (d[k].type === 'unchanged') commonChars += d[k].value.length;
        }
        const score = commonChars / maxChars;
        if (score > bestScore) {
          bestScore = score;
          bestMatch = addIdx;
          bestDiff = d;
        }
      }

      if (bestMatch !== -1) {
        pairs.push({
          removed: removed[remIdx],
          added: added[bestMatch],
          remIdx,
          addIdx: bestMatch,
          charDiff: bestDiff,
        });
        usedAdded.add(bestMatch);
      }
    }
    return pairs;
  }

  // Group contiguous runs of removed/added items (in any order) into hunks
  function groupHunks(lineDiff) {
    const groups = [];
    let leftLine = 0;
    let rightLine = 0;
    let i = 0;

    while (i < lineDiff.length) {
      if (lineDiff[i].type === 'unchanged') {
        leftLine++;
        rightLine++;
        groups.push({ type: 'unchanged', value: lineDiff[i].value, leftLine, rightLine });
        i++;
      } else {
        const removedLines = [];
        const removedNums = [];
        const addedLines = [];
        const addedNums = [];
        while (i < lineDiff.length && lineDiff[i].type !== 'unchanged') {
          if (lineDiff[i].type === 'removed') {
            leftLine++;
            removedLines.push(lineDiff[i].value);
            removedNums.push(leftLine);
          } else {
            rightLine++;
            addedLines.push(lineDiff[i].value);
            addedNums.push(rightLine);
          }
          i++;
        }
        groups.push({ type: 'hunk', removedLines, removedNums, addedLines, addedNums });
      }
    }
    return groups;
  }

  // Emit hunk rows in ascending source order so line numbers never jump backwards
  function orderHunkEntries(hunk, pairs) {
    const pairByRem = new Map();
    const pairedAdd = new Set();
    pairs.forEach(p => {
      pairByRem.set(p.remIdx, p);
      pairedAdd.add(p.addIdx);
    });

    const entries = [];
    let nextAdd = 0;

    for (let r = 0; r < hunk.removedLines.length; r++) {
      const pair = pairByRem.get(r);
      if (pair) {
        // Emit any unpaired added lines that appeared before this paired added line
        while (nextAdd < pair.addIdx) {
          if (!pairedAdd.has(nextAdd)) {
            entries.push({
              type: 'added',
              value: hunk.addedLines[nextAdd],
              leftLine: null,
              rightLine: hunk.addedNums[nextAdd],
            });
          }
          nextAdd++;
        }
        entries.push({
          type: 'modified',
          pair,
          leftLine: hunk.removedNums[r],
          rightLine: hunk.addedNums[pair.addIdx],
        });
        if (pair.addIdx >= nextAdd) nextAdd = pair.addIdx + 1;
      } else {
        entries.push({
          type: 'removed',
          value: hunk.removedLines[r],
          leftLine: hunk.removedNums[r],
          rightLine: null,
        });
      }
    }

    for (let a = 0; a < hunk.addedLines.length; a++) {
      if (!pairedAdd.has(a) && a >= nextAdd) {
        entries.push({
          type: 'added',
          value: hunk.addedLines[a],
          leftLine: null,
          rightLine: hunk.addedNums[a],
        });
      }
    }
    return entries;
  }

  function renderInlineCharDiffTokens(tokens, side, emptyPlaceholder = '\u200b') {
    let out = '';
    for (let i = 0; i < tokens.length; i++) {
      const item = tokens[i];
      let cls = null;
      if (item.type === 'added' && side === 'modified') cls = 'inline-added';
      else if (item.type === 'removed' && side === 'original') cls = 'inline-removed';
      else if (item.type === 'unchanged') cls = 'inline-text';
      if (!cls) continue;

      let run = item.value;
      while (i + 1 < tokens.length && tokens[i + 1].type === item.type) {
        run += tokens[++i].value;
      }
      out += `<span class="${cls}">${escapeHtml(run)}</span>`;
    }
    return out || emptyPlaceholder;
  }

  // Piecewise-linear anchor mapping between left/right scroll coordinates.
  // Anchors are sorted pairs [[y1, y2], ...]; common sections move 1:1, asymmetric hunks interpolate smoothly.
  function mapScrollCoordinate(anchors, srcY, fromSide) {
    if (!anchors || anchors.length < 2) return srcY;
    const sIdx = fromSide === 'left' ? 0 : 1;
    const tIdx = fromSide === 'left' ? 1 : 0;
    if (srcY <= anchors[0][sIdx]) return anchors[0][tIdx];
    const last = anchors[anchors.length - 1];
    if (srcY >= last[sIdx]) return last[tIdx];

    // Binary search for the rightmost anchor with anchor[sIdx] <= srcY
    let lo = 0;
    let hi = anchors.length - 1;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >> 1;
      if (anchors[mid][sIdx] <= srcY) lo = mid;
      else hi = mid;
    }
    const a = anchors[lo];
    const b = anchors[hi];
    const span = b[sIdx] - a[sIdx];
    if (span <= 0.001) return a[tIdx];
    const frac = (srcY - a[sIdx]) / span;
    return a[tIdx] + frac * (b[tIdx] - a[tIdx]);
  }

  // Expose pure diff engine for unit tests
  window.DiffEngine = {
    normalizeText,
    splitGraphemes,
    splitWords,
    escapeHtml,
    diffArrays,
    charDiff,
    wordDiff,
    findSimilarPairs,
    groupHunks,
    orderHunkEntries,
    renderInlineCharDiffTokens,
    mapScrollCoordinate,
  };

  // ===== DOM Wiring =====
  const text1 = document.getElementById('text1');
  const text2 = document.getElementById('text2');
  if (!text1 || !text2) return;

  const text1Overlay = document.getElementById('text1-overlay');
  const text2Overlay = document.getElementById('text2-overlay');
  const text1Gutter = document.getElementById('text1-gutter');
  const text2Gutter = document.getElementById('text2-gutter');
  const diffOutput = document.getElementById('diff-output');
  const addedCount = document.getElementById('added-count');
  const removedCount = document.getElementById('removed-count');
  const unchangedCount = document.getElementById('unchanged-count');
  const setStats = (a, r, u) => {
    addedCount.textContent = String(a);
    removedCount.textContent = String(r);
    unchangedCount.textContent = String(u);
  };
  const granularityGroups = Array.from(document.querySelectorAll('[data-granularity-group]'));
  const lineNumbersToggle = document.getElementById('line-numbers-toggle');
  const inlineDiffToggle = document.getElementById('inline-diff-toggle');
  const fullscreenBtn = document.getElementById('fullscreen-btn');
  const exitFullscreenBtn = document.getElementById('exit-fullscreen-btn');
  const swapBtn = document.getElementById('swap-btn');
  const swapBtnFs = document.getElementById('swap-btn-fs');
  const lineNumbersToggleFs = document.getElementById('line-numbers-toggle-fs');
  const inlineDiffToggleFs = document.getElementById('inline-diff-toggle-fs');
  const syncScrollToggle = document.getElementById('sync-scroll-toggle');
  const syncScrollToggleFs = document.getElementById('sync-scroll-toggle-fs');
  const syncScrollContainer = document.getElementById('sync-scroll-container');
  const syncScrollContainerFs = document.getElementById('sync-scroll-container-fs');
  const diffEditBtn = document.getElementById('diff-edit-btn');

  // Feature-detect plaintext-only so older browsers fall back cleanly to editable mode
  const EDITABLE_MODE = (() => {
    const probe = document.createElement('span');
    probe.contentEditable = 'plaintext-only';
    return probe.contentEditable === 'plaintext-only' ? 'plaintext-only' : 'true';
  })();

  let diffGranularity = 'word';
  let timeout = null;
  let inlineDiffTimer = null;
  let pendingInlineFocus = null;
  let gutterRafId = null;
  let lastGroups = [];
  let lastHunkPairs = new Map();
  let scrollAnchors = [[0, 0]];
  let suppressScrollSide = null;
  let suppressTimer = null;
  let isComposingInline = false;
  const inlineUndoStack = [];
  const inlineRedoStack = [];
  const MAX_INLINE_UNDO = 100;
  let lastUndoPushTime = 0;
  let lastUndoLine = -1;

  function resetUndoCoalescing() {
    lastUndoPushTime = 0;
    lastUndoLine = -1;
  }

  function flushPendingInlineDiff(restoreFocus = false) {
    if (inlineDiffTimer === null) return;
    clearTimeout(inlineDiffTimer);
    inlineDiffTimer = null;
    const focus = pendingInlineFocus;
    pendingInlineFocus = null;
    const prevScrollTop = diffOutput.scrollTop;
    computeDiff();
    diffOutput.scrollTop = prevScrollTop;
    if (restoreFocus && focus) focusInlineLine(focus.line, focus.offset);
  }

  function updateSyncToggleVisibility() {
    const hide = inlineDiffToggle.checked;
    syncScrollContainer?.classList.toggle('hidden', hide);
    syncScrollContainerFs?.classList.toggle('hidden', hide);
  }

  function setInlineUnifiedMode(active) {
    inlineDiffToggle.checked = active;
    if (inlineDiffToggleFs) inlineDiffToggleFs.checked = active;
    document.body.classList.toggle('unified-diff-mode', active);
    updateSyncToggleVisibility();
  }

  function updateInlineMode() {
    document.body.classList.toggle('unified-diff-mode', inlineDiffToggle.checked);
    updateSyncToggleVisibility();
  }

  function updateLineNumbersMode() {
    document.body.classList.toggle('show-line-numbers', lineNumbersToggle.checked);
  }

  function syncToggle(a, b, callback) {
    const handler = (src, tgt) => () => {
      if (tgt) tgt.checked = src.checked;
      callback?.();
      clearTimeout(timeout);
      computeDiff();
    };
    a?.addEventListener('change', handler(a, b));
    b?.addEventListener('change', handler(b, a));
  }

  function setDiffGranularity(mode, triggerCompute = true) {
    if (mode !== 'line' && mode !== 'word' && mode !== 'char') return;
    diffGranularity = mode;
    granularityGroups.forEach(group => {
      group.querySelectorAll('.seg-btn').forEach(btn => {
        const active = btn.dataset.granularity === mode;
        btn.classList.toggle('active', active);
        btn.setAttribute('aria-checked', String(active));
        btn.tabIndex = active ? 0 : -1;
      });
    });
    if (triggerCompute) {
      clearTimeout(timeout);
      computeDiff();
    }
  }

  granularityGroups.forEach(group => {
    const btns = Array.from(group.querySelectorAll('.seg-btn'));
    group.addEventListener('click', e => {
      const btn = e.target.closest('.seg-btn');
      if (btn) setDiffGranularity(btn.dataset.granularity);
    });
    group.addEventListener('keydown', e => {
      const isPrev = e.key === 'ArrowLeft' || e.key === 'ArrowUp';
      const isNext = e.key === 'ArrowRight' || e.key === 'ArrowDown';
      if (!isPrev && !isNext) return;
      const idx = btns.findIndex(b => b.dataset.granularity === diffGranularity);
      if (idx === -1) return;
      e.preventDefault();
      const next = btns[(idx + (isNext ? 1 : btns.length - 1)) % btns.length];
      setDiffGranularity(next.dataset.granularity);
      next.focus();
    });
  });

  syncToggle(lineNumbersToggle, lineNumbersToggleFs, updateLineNumbersMode);
  syncToggle(inlineDiffToggle, inlineDiffToggleFs, updateInlineMode);
  syncToggle(syncScrollToggle, syncScrollToggleFs, () => {
    if (syncScrollToggle?.checked && !inlineDiffToggle.checked) {
      syncCompanionScroll('left');
    }
  });

  function swapTexts() {
    clearTimeout(timeout);
    clearTimeout(inlineDiffTimer);
    inlineDiffTimer = null;
    pendingInlineFocus = null;
    inlineUndoStack.length = 0;
    inlineRedoStack.length = 0;
    resetUndoCoalescing();
    [text1.value, text2.value] = [text2.value, text1.value];
    computeDiff();
  }
  swapBtn?.addEventListener('click', swapTexts);
  swapBtnFs?.addEventListener('click', swapTexts);

  diffEditBtn?.addEventListener('click', () => {
    setInlineUnifiedMode(false);
    clearTimeout(timeout);
    computeDiff();
    syncGuttersAfterLayout();
    text1.focus();
  });

  // Fullscreen & coalesced layout sync (avoids redundant layout reads)
  const syncGuttersAfterLayout = () => {
    if (gutterRafId !== null) return;
    gutterRafId = requestAnimationFrame(() => {
      gutterRafId = null;
      if (inlineDiffToggle.checked) return;
      if (lineNumbersToggle.checked) {
        syncGutterHeights(text1, text1Overlay, text1Gutter);
        syncGutterHeights(text2, text2Overlay, text2Gutter);
      }
      rebuildScrollAnchors();
    });
  };
  fullscreenBtn?.addEventListener('click', () => {
    document.body.classList.add('diff-fullscreen');
    syncGuttersAfterLayout();
  });
  exitFullscreenBtn?.addEventListener('click', () => {
    document.body.classList.remove('diff-fullscreen');
    syncGuttersAfterLayout();
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && !isComposingInline && !e.isComposing && document.body.classList.contains('diff-fullscreen')) {
      document.body.classList.remove('diff-fullscreen');
      syncGuttersAfterLayout();
    }
  });

  // Build monotonic pixel-offset anchors from unchanged & paired lines so common sections move 1:1
  // and asymmetric diff hunks smoothly interpolate between anchors.
  function rebuildScrollAnchors() {
    if (inlineDiffToggle.checked) {
      scrollAnchors = [[0, 0]];
      return;
    }
    const els1 = text1Overlay.querySelectorAll('.overlay-line');
    const els2 = text2Overlay.querySelectorAll('.overlay-line');
    const top1 = new Float64Array(els1.length);
    const top2 = new Float64Array(els2.length);
    const padTop1 = els1.length ? els1[0].offsetTop : 0;
    const padTop2 = els2.length ? els2[0].offsetTop : 0;
    for (let i = 0; i < els1.length; i++) top1[i] = Math.max(0, els1[i].offsetTop - padTop1);
    for (let i = 0; i < els2.length; i++) top2[i] = Math.max(0, els2[i].offsetTop - padTop2);

    const max1 = Math.max(0, text1.scrollHeight - text1.clientHeight);
    const max2 = Math.max(0, text2.scrollHeight - text2.clientHeight);
    const anchors = [[0, 0]];
    const pushAnchor = (y1, y2) => {
      if (y1 >= max1 || y2 >= max2) return;
      const prev = anchors[anchors.length - 1];
      const ny1 = Math.max(prev[0], y1);
      const ny2 = Math.max(prev[1], y2);
      if (ny1 > prev[0] || ny2 > prev[1]) anchors.push([ny1, ny2]);
    };

    lastGroups.forEach((g, idx) => {
      if (g.type === 'unchanged') {
        const lIdx = g.leftLine - 1;
        const rIdx = g.rightLine - 1;
        if (lIdx < top1.length && rIdx < top2.length) {
          pushAnchor(top1[lIdx], top2[rIdx]);
        }
      } else if (g.type === 'hunk') {
        const pairs = lastHunkPairs.get(idx);
        if (pairs && pairs.length) {
          pairs.forEach(pair => {
            const lIdx = g.removedNums[pair.remIdx] - 1;
            const rIdx = g.addedNums[pair.addIdx] - 1;
            if (lIdx < top1.length && rIdx < top2.length) {
              pushAnchor(top1[lIdx], top2[rIdx]);
            }
          });
        }
      }
    });

    const last = anchors[anchors.length - 1];
    if (max1 > last[0] || max2 > last[1]) anchors.push([max1, max2]);
    scrollAnchors = anchors;
  }

  // Sync scroll between textarea, overlay, gutter, and (when enabled) companion split pane
  function syncScrollPosition(textarea, overlay, gutter) {
    overlay.scrollTop = textarea.scrollTop;
    overlay.scrollLeft = textarea.scrollLeft;
    if (gutter) gutter.scrollTop = textarea.scrollTop;
  }

  function syncCompanionScroll(sourceSide) {
    if (inlineDiffToggle.checked || (syncScrollToggle && !syncScrollToggle.checked)) return;
    const src = sourceSide === 'left' ? text1 : text2;
    const dst = sourceSide === 'left' ? text2 : text1;
    const dstOverlay = sourceSide === 'left' ? text2Overlay : text1Overlay;
    const dstGutter = sourceSide === 'left' ? text2Gutter : text1Gutter;
    const dstSide = sourceSide === 'left' ? 'right' : 'left';

    const maxDst = Math.max(0, dst.scrollHeight - dst.clientHeight);
    const mapped = Math.max(0, Math.min(maxDst, mapScrollCoordinate(scrollAnchors, src.scrollTop, sourceSide)));
    if (Math.abs(dst.scrollTop - mapped) < 0.5) return;

    suppressScrollSide = dstSide;
    dst.scrollTop = mapped;
    syncScrollPosition(dst, dstOverlay, dstGutter);
    clearTimeout(suppressTimer);
    suppressTimer = setTimeout(() => { suppressScrollSide = null; }, 40);
  }

  function bindScrollSync(textarea, overlay, gutter, side) {
    textarea.addEventListener('scroll', () => {
      syncScrollPosition(textarea, overlay, gutter);
      if (suppressScrollSide === side) return;
      syncCompanionScroll(side);
    }, { passive: true });
  }
  bindScrollSync(text1, text1Overlay, text1Gutter, 'left');
  bindScrollSync(text2, text2Overlay, text2Gutter, 'right');

  // Measure each wrapped overlay line height so gutter numbers stay aligned on soft wraps
  function syncGutterHeights(textarea, overlay, gutter) {
    if (inlineDiffToggle.checked || !lineNumbersToggle.checked || !gutter) return;
    const lineEls = overlay.querySelectorAll('.overlay-line');
    if (lineEls.length === 0) {
      gutter.innerHTML = '<div>1</div>';
      return;
    }
    let html = '';
    for (let i = 0; i < lineEls.length; i++) {
      const h = lineEls[i].getBoundingClientRect().height;
      const style = h > 0 ? ` style="height:${h}px"` : '';
      html += `<div${style}>${i + 1}</div>`;
    }
    const extraBottom = Math.max(0, textarea.scrollHeight - overlay.scrollHeight);
    if (extraBottom > 0) {
      html += `<div style="height:${extraBottom}px"></div>`;
    }
    gutter.innerHTML = html;
    syncScrollPosition(textarea, overlay, gutter);
  }

  if (typeof ResizeObserver !== 'undefined') {
    const ro = new ResizeObserver(() => {
      if (!inlineDiffToggle.checked) syncGuttersAfterLayout();
    });
    ro.observe(text1Overlay);
    ro.observe(text2Overlay);
  }

  function renderInlineOverlays(lines1, lines2, groups, hunkPairs, useCharDiff) {
    const status1 = new Array(lines1.length).fill('unchanged');
    const status2 = new Array(lines2.length).fill('unchanged');
    const pairMap1 = new Map();
    const pairMap2 = new Map();

    groups.forEach((g, idx) => {
      if (g.type !== 'hunk') return;
      for (let r = 0; r < g.removedNums.length; r++) {
        status1[g.removedNums[r] - 1] = 'removed';
      }
      for (let a = 0; a < g.addedNums.length; a++) {
        status2[g.addedNums[a] - 1] = 'added';
      }
      if (useCharDiff) {
        const pairs = hunkPairs.get(idx) || [];
        pairs.forEach(pair => {
          const rPos = g.removedNums[pair.remIdx] - 1;
          const aPos = g.addedNums[pair.addIdx] - 1;
          status1[rPos] = 'modified';
          status2[aPos] = 'modified';
          pairMap1.set(rPos, pair.charDiff);
          pairMap2.set(aPos, pair.charDiff);
        });
      }
    });

    const renderSide = (lines, status, pairMap, side, placeholder) => {
      if (lines.length === 0) {
        return `<div class="overlay-line"><span class="inline-placeholder">${placeholder}</span></div>`;
      }
      const lineClass = side === 'original' ? 'inline-line-removed' : 'inline-line-added';
      const targetStatus = side === 'original' ? 'removed' : 'added';
      let out = '';
      for (let idx = 0; idx < lines.length; idx++) {
        const line = lines[idx];
        const st = status[idx];
        if (st === targetStatus) {
          const content = line ? escapeHtml(line) : '\u200b';
          out += `<div class="overlay-line ${lineClass}">${content}</div>`;
        } else if (st === 'modified' && pairMap.has(idx)) {
          out += `<div class="overlay-line ${lineClass}">${renderInlineCharDiffTokens(pairMap.get(idx), side)}</div>`;
        } else {
          const content = line ? escapeHtml(line) : '\u200b';
          out += `<div class="overlay-line"><span class="inline-text">${content}</span></div>`;
        }
      }
      return out;
    };

    text1Overlay.innerHTML = renderSide(lines1, status1, pairMap1, 'original', 'Paste original text here...');
    text2Overlay.innerHTML = renderSide(lines2, status2, pairMap2, 'modified', 'Paste modified text here...');

    syncGutterHeights(text1, text1Overlay, text1Gutter);
    syncGutterHeights(text2, text2Overlay, text2Gutter);
    rebuildScrollAnchors();
    syncScrollPosition(text1, text1Overlay, text1Gutter);
    syncScrollPosition(text2, text2Overlay, text2Gutter);
  }

  function computeDiff() {
    clearTimeout(inlineDiffTimer);
    inlineDiffTimer = null;
    pendingInlineFocus = null;
    const val1 = normalizeText(text1.value);
    const val2 = normalizeText(text2.value);
    const granularity = diffGranularity;
    const useTokenDiff = granularity !== 'line';
    const showLineNumbers = lineNumbersToggle.checked;
    const useUnifiedInline = inlineDiffToggle.checked;

    if (!val1 && !val2) {
      lastGroups = [];
      lastHunkPairs = new Map();
      scrollAnchors = [[0, 0]];
      if (useUnifiedInline) {
        const emptyGutter = showLineNumbers
          ? '<span class="line-gutter"><span class="line-number">    </span><span class="line-number">   1</span></span>'
          : '';
        diffOutput.innerHTML = `<div class="line line-unchanged line-editable line-empty" data-right-line="0">${emptyGutter}<span class="line-symbol"> </span><span class="line-content" contenteditable="${EDITABLE_MODE}" spellcheck="false" role="textbox" aria-label="Modified line 1" data-placeholder="Type or paste modified text here..."><br></span></div>`;
      } else {
        diffOutput.innerHTML = '';
      }
      text1Overlay.innerHTML = '<div class="overlay-line"><span class="inline-placeholder">Paste original text here...</span></div>';
      text2Overlay.innerHTML = '<div class="overlay-line"><span class="inline-placeholder">Paste modified text here...</span></div>';
      text1Gutter.innerHTML = '<div>1</div>';
      text2Gutter.innerHTML = '<div>1</div>';
      setStats(0, 0, 0);
      return;
    }

    const lines1 = val1 ? val1.split('\n') : [];
    const lines2 = val2 ? val2.split('\n') : [];
    const lineDiff = diffArrays(lines1, lines2);

    let added = 0;
    let removed = 0;
    let unchanged = 0;
    for (let i = 0; i < lineDiff.length; i++) {
      const t = lineDiff[i].type;
      if (t === 'added') added++;
      else if (t === 'removed') removed++;
      else unchanged++;
    }
    setStats(added, removed, unchanged);

    const groups = groupHunks(lineDiff);
    const hunkPairs = new Map();
    if (useTokenDiff) {
      groups.forEach((g, idx) => {
        if (g.type === 'hunk') {
          hunkPairs.set(idx, findSimilarPairs(g.removedLines, g.addedLines, granularity));
        }
      });
    }
    lastGroups = groups;
    lastHunkPairs = hunkPairs;

    if (!useUnifiedInline) {
      renderInlineOverlays(lines1, lines2, groups, hunkPairs, useTokenDiff);
      return;
    }

    // Build single-window unified inline diff with live-editable modified lines
    const renderRow = (rowClass, left, right, symbol, bodyHtml, editable = false, placeholder = '') => {
      const gutter = showLineNumbers
        ? `<span class="line-gutter"><span class="line-number">${left !== null ? String(left).padStart(4) : '    '}</span><span class="line-number">${right !== null ? String(right).padStart(4) : '    '}</span></span>`
        : '';
      if (editable) {
        const isEmpty = !bodyHtml;
        const emptyCls = isEmpty && placeholder ? ' line-empty' : '';
        const phAttr = placeholder ? ` data-placeholder="${escapeHtml(placeholder)}"` : '';
        const label = right > 0 ? `Modified line ${right}` : 'New modified line';
        return `<div class="line ${rowClass} line-editable${emptyCls}" data-right-line="${right}">${gutter}<span class="line-symbol">${symbol}</span><span class="line-content" contenteditable="${EDITABLE_MODE}" spellcheck="false" role="textbox" aria-label="${label}"${phAttr}>${bodyHtml || '<br>'}</span></div>`;
      }
      return `<div class="line ${rowClass}">${gutter}<span class="line-symbol">${symbol}</span><span class="line-content">${bodyHtml || '\u200b'}</span></div>`;
    };

    let html = '';
    groups.forEach((g, idx) => {
      if (g.type === 'unchanged') {
        html += renderRow('line-unchanged', g.leftLine, g.rightLine, ' ', escapeHtml(g.value), true);
        return;
      }

      if (useTokenDiff) {
        const pairs = hunkPairs.get(idx) || [];
        const ordered = orderHunkEntries(g, pairs);
        ordered.forEach(entry => {
          if (entry.type === 'removed') {
            html += renderRow('line-removed', entry.leftLine, null, '-', escapeHtml(entry.value), false);
          } else if (entry.type === 'modified') {
            html += renderRow('line-removed line-paired-removed', entry.leftLine, null, '-', renderInlineCharDiffTokens(entry.pair.charDiff, 'original', '\u200b'), false);
            html += renderRow('line-added line-paired-added', null, entry.rightLine, '+', renderInlineCharDiffTokens(entry.pair.charDiff, 'modified', ''), true);
          } else {
            html += renderRow('line-added', null, entry.rightLine, '+', escapeHtml(entry.value), true);
          }
        });
      } else {
        for (let r = 0; r < g.removedLines.length; r++) {
          html += renderRow('line-removed', g.removedNums[r], null, '-', escapeHtml(g.removedLines[r]), false);
        }
        for (let a = 0; a < g.addedLines.length; a++) {
          html += renderRow('line-added', null, g.addedNums[a], '+', escapeHtml(g.addedLines[a]), true);
        }
      }
    });

    if (lines2.length === 0) {
      html += renderRow('line-added', null, 0, '+', '', true, 'Type or paste modified text here...');
    }

    diffOutput.innerHTML = html;
    text1Overlay.innerHTML = '';
    text2Overlay.innerHTML = '';
  }

  // ===== Live Inline Editing for Modified Text =====
  function getEditableLineText(contentEl) {
    return normalizeText(contentEl.textContent || '');
  }

  function offsetInContainer(root, container, offset) {
    if (container === root) {
      let total = 0;
      for (let i = 0; i < offset && i < root.childNodes.length; i++) {
        total += (root.childNodes[i].textContent || '').length;
      }
      return total;
    }
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let total = 0;
    let node;
    while ((node = walker.nextNode())) {
      if (node === container) return total + Math.min(offset, node.nodeValue.length);
      total += node.nodeValue.length;
    }
    return total;
  }

  function getCaretOffsets(contentEl) {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) {
      const len = getEditableLineText(contentEl).length;
      return [len, len];
    }
    const range = sel.getRangeAt(0);
    if (!contentEl.contains(range.startContainer) || !contentEl.contains(range.endContainer)) {
      const len = getEditableLineText(contentEl).length;
      return [len, len];
    }
    const start = offsetInContainer(contentEl, range.startContainer, range.startOffset);
    const end = offsetInContainer(contentEl, range.endContainer, range.endOffset);
    return start <= end ? [start, end] : [end, start];
  }

  function setCaretOffset(contentEl, targetOffset) {
    const sel = window.getSelection();
    if (!sel) return;
    const clamped = Math.max(0, Math.min(targetOffset, getEditableLineText(contentEl).length));
    const range = document.createRange();
    const walker = document.createTreeWalker(contentEl, NodeFilter.SHOW_TEXT);
    let remaining = clamped;
    let node;
    let lastNode = null;
    while ((node = walker.nextNode())) {
      lastNode = node;
      const len = node.nodeValue.length;
      if (remaining <= len) {
        range.setStart(node, remaining);
        range.collapse(true);
        sel.removeAllRanges();
        sel.addRange(range);
        return;
      }
      remaining -= len;
    }
    if (lastNode) {
      range.setStart(lastNode, lastNode.nodeValue.length);
    } else {
      range.setStart(contentEl, 0);
    }
    range.collapse(true);
    sel.removeAllRanges();
    sel.addRange(range);
  }

  function focusInlineLine(rightLine, offset) {
    let row = diffOutput.querySelector(`.line[data-right-line="${rightLine}"]`);
    if (!row && rightLine <= 1) row = diffOutput.querySelector('.line[data-right-line="0"]');
    if (!row) {
      const rows = diffOutput.querySelectorAll('.line[data-right-line]');
      row = rows[rows.length - 1];
    }
    const contentEl = row?.querySelector('.line-content');
    if (!contentEl) return;
    contentEl.focus({ preventScroll: true });
    setCaretOffset(contentEl, offset);
    // Keep row visible inside #diff-output without scrolling outer window
    const outRect = diffOutput.getBoundingClientRect();
    const rowRect = row.getBoundingClientRect();
    if (rowRect.top < outRect.top) {
      diffOutput.scrollTop -= (outRect.top - rowRect.top) + 4;
    } else if (rowRect.bottom > outRect.bottom) {
      diffOutput.scrollTop += (rowRect.bottom - outRect.bottom) + 4;
    }
  }

  function pushInlineUndo(prevValue, line, offset, force = false) {
    inlineRedoStack.length = 0;
    const now = Date.now();
    if (!force && inlineUndoStack.length > 0 && line === lastUndoLine && now - lastUndoPushTime < 450) {
      lastUndoPushTime = now;
      return;
    }
    inlineUndoStack.push({ value: prevValue, line, offset });
    if (inlineUndoStack.length > MAX_INLINE_UNDO) inlineUndoStack.shift();
    lastUndoPushTime = now;
    lastUndoLine = line;
  }

  function getTotalLineEstimate() {
    return (text1.value.match(/\n/g)?.length || 0) + (text2.value.match(/\n/g)?.length || 0) + 2;
  }

  function applyModifiedLines(lines2, focusLine, focusOffset, prevValue, undoLine, undoOffset, forceUndo = false, allowDefer = false) {
    if (prevValue !== null) pushInlineUndo(prevValue, undoLine, undoOffset, forceUndo);
    text2.value = lines2.join('\n');
    clearTimeout(timeout);
    clearTimeout(inlineDiffTimer);
    inlineDiffTimer = null;
    pendingInlineFocus = null;

    const totalLines = getTotalLineEstimate();
    if (allowDefer && totalLines > IMMEDIATE_LINE_THRESHOLD) {
      pendingInlineFocus = { line: focusLine, offset: focusOffset };
      inlineDiffTimer = setTimeout(() => flushPendingInlineDiff(true), totalLines > 1500 ? 150 : 90);
      return;
    }

    const prevScrollTop = diffOutput.scrollTop;
    computeDiff();
    diffOutput.scrollTop = prevScrollTop;
    focusInlineLine(focusLine, focusOffset);
  }

  function insertPlainTextAtSelection(contentEl, row, text) {
    const rightLine = Number(row.dataset.rightLine);
    const [start, end] = getCaretOffsets(contentEl);
    if (!text && start === end) return;
    flushPendingInlineDiff(false);

    const prevValue = text2.value;
    const lines2 = getCurrentLines2();
    const cur = rightLine === 0 ? '' : (lines2[rightLine - 1] ?? '');
    const merged = cur.slice(0, start) + text + cur.slice(end);
    const parts = merged.split('\n');
    const insertedLines = text.split('\n');
    const targetLine = (rightLine === 0 ? 1 : rightLine) + insertedLines.length - 1;
    const targetOffset = insertedLines.length === 1
      ? start + text.length
      : insertedLines[insertedLines.length - 1].length;

    if (rightLine === 0) {
      applyModifiedLines(parts, targetLine, targetOffset, prevValue, 0, 0, true);
    } else {
      lines2.splice(rightLine - 1, 1, ...parts);
      applyModifiedLines(lines2, targetLine, targetOffset, prevValue, rightLine, start, true);
    }
  }

  function splitInlineLine(contentEl, row) {
    const rightLine = Number(row.dataset.rightLine);
    const [start, end] = getCaretOffsets(contentEl);
    flushPendingInlineDiff(false);
    const prevValue = text2.value;
    const lines2 = getCurrentLines2();
    if (rightLine === 0) {
      applyModifiedLines(['', ''], 2, 0, prevValue, 0, 0, true);
    } else {
      const cur = lines2[rightLine - 1] ?? '';
      lines2.splice(rightLine - 1, 1, cur.slice(0, start), cur.slice(end));
      applyModifiedLines(lines2, rightLine + 1, 0, prevValue, rightLine, start, true);
    }
  }

  function getCurrentLines2() {
    const val = normalizeText(text2.value);
    return val ? val.split('\n') : [];
  }

  diffOutput.addEventListener('compositionstart', () => { isComposingInline = true; });
  diffOutput.addEventListener('compositionend', e => {
    isComposingInline = false;
    e.target.dispatchEvent(new Event('input', { bubbles: true }));
  });

  diffOutput.addEventListener('focusout', e => {
    if (inlineDiffTimer !== null && !diffOutput.contains(e.relatedTarget)) {
      flushPendingInlineDiff(false);
    }
  });

  diffOutput.addEventListener('beforeinput', e => {
    const contentEl = e.target.closest('.line-content[contenteditable]');
    const row = contentEl?.closest('.line[data-right-line]');
    if (!contentEl || !row) return;
    if ((e.inputType === 'insertParagraph' || e.inputType === 'insertLineBreak') && !isComposingInline) {
      e.preventDefault();
      splitInlineLine(contentEl, row);
    } else if (e.inputType && e.inputType.startsWith('format')) {
      e.preventDefault();
    }
  });

  diffOutput.addEventListener('mousedown', e => {
    const row = e.target.closest('.line-editable');
    if (!row || e.target.closest('.line-content')) return;
    const contentEl = row.querySelector('.line-content');
    if (!contentEl) return;
    e.preventDefault();
    contentEl.focus({ preventScroll: true });
    setCaretOffset(contentEl, getEditableLineText(contentEl).length);
  });

  diffOutput.addEventListener('input', e => {
    if (isComposingInline || e.isComposing) return;
    const contentEl = e.target.closest('.line-content[contenteditable]');
    const row = contentEl?.closest('.line[data-right-line]');
    if (!contentEl || !row) return;

    const rightLine = Number(row.dataset.rightLine);
    const newText = getEditableLineText(contentEl);
    const [, caretEnd] = getCaretOffsets(contentEl);
    const prevValue = text2.value;
    const lines2 = getCurrentLines2();

    if (rightLine === 0) {
      if (!newText) return;
      const parts = newText.split('\n');
      const targetLine = parts.length;
      const targetOffset = parts.length === 1 ? caretEnd : parts[parts.length - 1].length;
      applyModifiedLines(parts, targetLine, targetOffset, prevValue, 0, 0, true);
      return;
    }

    const idx = rightLine - 1;
    if (idx < 0 || idx >= lines2.length) return;
    const prevLine = lines2[idx];
    const preOffset = Math.max(0, caretEnd - (newText.length - prevLine.length));

    if (newText.includes('\n')) {
      const parts = newText.split('\n');
      lines2.splice(idx, 1, ...parts);
      applyModifiedLines(lines2, rightLine + parts.length - 1, parts[parts.length - 1].length, prevValue, rightLine, preOffset, true);
    } else {
      lines2[idx] = newText;
      const focusLine = lines2.length === 1 && newText === '' ? 0 : rightLine;
      const forceImmediate = focusLine === 0;
      applyModifiedLines(lines2, focusLine, caretEnd, prevValue, rightLine, preOffset, false, !forceImmediate);
    }
  });

  diffOutput.addEventListener('paste', e => {
    const contentEl = e.target.closest('.line-content[contenteditable]');
    const row = contentEl?.closest('.line[data-right-line]');
    if (!contentEl || !row) return;
    e.preventDefault();
    insertPlainTextAtSelection(contentEl, row, normalizeText(e.clipboardData?.getData('text/plain') || ''));
  });

  diffOutput.addEventListener('drop', e => {
    const contentEl = e.target.closest('.line-content[contenteditable]');
    const row = contentEl?.closest('.line[data-right-line]');
    if (!contentEl || !row) return;
    e.preventDefault();
    insertPlainTextAtSelection(contentEl, row, normalizeText(e.dataTransfer?.getData('text/plain') || ''));
  });

  diffOutput.addEventListener('keydown', e => {
    const contentEl = e.target.closest('.line-content[contenteditable]');
    const row = contentEl?.closest('.line[data-right-line]');
    if (!contentEl || !row) return;

    const rightLine = Number(row.dataset.rightLine);
    const [start, end] = getCaretOffsets(contentEl);
    const isMod = e.metaKey || e.ctrlKey;

    if (isMod && e.key.toLowerCase() === 'z' && !e.shiftKey) {
      if (!inlineUndoStack.length) return;
      e.preventDefault();
      flushPendingInlineDiff(false);
      resetUndoCoalescing();
      inlineRedoStack.push({ value: text2.value, line: rightLine, offset: start });
      const snap = inlineUndoStack.pop();
      applyModifiedLines(snap.value ? normalizeText(snap.value).split('\n') : [], snap.line, snap.offset, null);
      return;
    }
    if (isMod && ((e.key.toLowerCase() === 'z' && e.shiftKey) || e.key.toLowerCase() === 'y')) {
      if (!inlineRedoStack.length) return;
      e.preventDefault();
      flushPendingInlineDiff(false);
      resetUndoCoalescing();
      inlineUndoStack.push({ value: text2.value, line: rightLine, offset: start });
      const snap = inlineRedoStack.pop();
      applyModifiedLines(snap.value ? normalizeText(snap.value).split('\n') : [], snap.line, snap.offset, null);
      return;
    }

    if (e.key === 'Enter' && !isComposingInline) {
      e.preventDefault();
      splitInlineLine(contentEl, row);
      return;
    }

    if (e.key === 'Backspace' && start === 0 && end === 0 && rightLine > 1) {
      e.preventDefault();
      flushPendingInlineDiff(false);
      const prevValue = text2.value;
      const lines2 = getCurrentLines2();
      const joinOffset = lines2[rightLine - 2].length;
      lines2[rightLine - 2] += lines2[rightLine - 1];
      lines2.splice(rightLine - 1, 1);
      applyModifiedLines(lines2, rightLine - 1, joinOffset, prevValue, rightLine, 0, true);
      return;
    }

    if (e.key === 'Delete' && start === end && rightLine >= 1) {
      const lines2 = getCurrentLines2();
      const cur = lines2[rightLine - 1] ?? '';
      if (end === cur.length && rightLine < lines2.length) {
        e.preventDefault();
        flushPendingInlineDiff(false);
        const prevValue = text2.value;
        lines2[rightLine - 1] = cur + lines2[rightLine];
        lines2.splice(rightLine, 1);
        applyModifiedLines(lines2, rightLine, end, prevValue, rightLine, end, true);
      }
      return;
    }

    if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && !e.shiftKey && rightLine >= 1) {
      const lh = parseFloat(getComputedStyle(contentEl).lineHeight) || 26;
      const isSingleVisualLine = contentEl.getBoundingClientRect().height <= lh * 1.5;
      const textLen = getEditableLineText(contentEl).length;
      const canJump = isSingleVisualLine || (e.key === 'ArrowUp' ? start === 0 : end === textLen);
      if (!canJump) return;
      const target = rightLine + (e.key === 'ArrowDown' ? 1 : -1);
      if (target < 1) return;
      const targetRow = diffOutput.querySelector(`.line[data-right-line="${target}"]`);
      if (targetRow) {
        e.preventDefault();
        focusInlineLine(target, start);
      }
    }
  });

  function scheduleDiff() {
    clearTimeout(timeout);
    const totalLines = (text1.value.match(/\n/g)?.length || 0) + (text2.value.match(/\n/g)?.length || 0) + 2;
    if (totalLines <= IMMEDIATE_LINE_THRESHOLD) {
      computeDiff();
    } else {
      timeout = setTimeout(computeDiff, totalLines > 1500 ? 120 : 60);
    }
  }

  text1.addEventListener('input', scheduleDiff);
  text2.addEventListener('input', () => {
    inlineUndoStack.length = 0;
    inlineRedoStack.length = 0;
    resetUndoCoalescing();
    scheduleDiff();
  });

  // Initial render + bfcache/form restore support
  window.DiffEngine._getScrollAnchors = () => scrollAnchors;
  setDiffGranularity('word', false);
  updateInlineMode();
  updateLineNumbersMode();
  computeDiff();
  window.addEventListener('pageshow', computeDiff);
})();
