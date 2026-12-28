(function() {
  const MAX_DP_CELLS = 2_500_000;
  const MAX_PAIR_MATRIX = 4000;
  const SLIDING_PAIR_WINDOW = 15;
  const IMMEDIATE_LINE_THRESHOLD = 600;

  const graphemeSegmenter = typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function'
    ? new Intl.Segmenter(undefined, { granularity: 'grapheme' })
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

  // O(L1 + L2) multiset overlap upper bound to avoid running LCS on dissimilar line pairs
  function fastBagSimilarity(g1, g2) {
    const maxLen = Math.max(g1.length, g2.length);
    if (maxLen === 0) return 0;
    const counts = new Map();
    for (let i = 0; i < g1.length; i++) {
      counts.set(g1[i], (counts.get(g1[i]) || 0) + 1);
    }
    let common = 0;
    for (let j = 0; j < g2.length; j++) {
      const c = counts.get(g2[j]);
      if (c > 0) {
        common++;
        counts.set(g2[j], c - 1);
      }
    }
    return common / maxLen;
  }

  function findSimilarPairs(removed, added) {
    if (!removed.length || !added.length) return [];
    const remGraphemes = removed.map(splitGraphemes);
    const addGraphemes = added.map(splitGraphemes);
    const pairs = [];
    const usedAdded = new Set();
    const useWindow = removed.length * added.length > MAX_PAIR_MATRIX;

    for (let remIdx = 0; remIdx < removed.length; remIdx++) {
      const g1 = remGraphemes[remIdx];
      let bestMatch = -1;
      let bestScore = 0.3;
      let bestDiff = null;

      const jStart = useWindow ? Math.max(0, remIdx - SLIDING_PAIR_WINDOW) : 0;
      const jEnd = useWindow ? Math.min(added.length, remIdx + SLIDING_PAIR_WINDOW + 1) : added.length;

      for (let addIdx = jStart; addIdx < jEnd; addIdx++) {
        if (usedAdded.has(addIdx)) continue;
        const g2 = addGraphemes[addIdx];
        const maxLen = Math.max(g1.length, g2.length);
        if (maxLen === 0) continue;
        // Skip pairs that cannot possibly beat current bestScore
        if (fastBagSimilarity(g1, g2) <= bestScore) continue;

        const d = diffArrays(g1, g2);
        let common = 0;
        for (let k = 0; k < d.length; k++) {
          if (d[k].type === 'unchanged') common++;
        }
        const score = common / maxLen;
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

  function renderCharDiffTokens(tokens) {
    let out = '';
    for (let i = 0; i < tokens.length; i++) {
      const item = tokens[i];
      const cls = item.type === 'added' ? 'char-added' : item.type === 'removed' ? 'char-removed' : 'char-unchanged';
      // Coalesce adjacent spans of the same class to reduce DOM node count
      let run = item.value;
      while (i + 1 < tokens.length && tokens[i + 1].type === item.type) {
        run += tokens[++i].value;
      }
      out += `<span class="${cls}">${escapeHtml(run)}</span>`;
    }
    return out;
  }

  function renderInlineCharDiffTokens(tokens, side) {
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
    return out || '\u200b';
  }

  function renderCharDiff(str1, str2) {
    return renderCharDiffTokens(charDiff(str1, str2));
  }

  // Expose pure diff engine for unit tests
  window.DiffEngine = {
    normalizeText,
    splitGraphemes,
    escapeHtml,
    diffArrays,
    charDiff,
    findSimilarPairs,
    groupHunks,
    orderHunkEntries,
    renderCharDiff,
    renderCharDiffTokens,
    renderInlineCharDiffTokens,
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
  const charDiffToggle = document.getElementById('char-diff-toggle');
  const lineNumbersToggle = document.getElementById('line-numbers-toggle');
  const inlineDiffToggle = document.getElementById('inline-diff-toggle');
  const fullscreenBtn = document.getElementById('fullscreen-btn');
  const exitFullscreenBtn = document.getElementById('exit-fullscreen-btn');
  const swapBtn = document.getElementById('swap-btn');
  const swapBtnFs = document.getElementById('swap-btn-fs');
  const lineNumbersToggleFs = document.getElementById('line-numbers-toggle-fs');
  const charDiffToggleFs = document.getElementById('char-diff-toggle-fs');
  const inlineDiffToggleFs = document.getElementById('inline-diff-toggle-fs');
  const diffOnlyToggle = document.getElementById('diff-only-toggle');
  const originalPanel = document.querySelector('[data-panel="original"]');
  const modifiedPanel = document.querySelector('[data-panel="modified"]');

  let isDiffOnlyMode = false;
  let timeout = null;

  function setDiffOnlyState(active) {
    isDiffOnlyMode = active;
    if (originalPanel) originalPanel.classList.toggle('hidden', active);
    if (modifiedPanel) modifiedPanel.classList.toggle('hidden', active);
    if (diffOnlyToggle) {
      diffOnlyToggle.classList.toggle('active', active);
      const lbl = diffOnlyToggle.querySelector('.toggle-label');
      if (lbl) lbl.textContent = active ? 'Show All' : 'Diff Only';
    }
  }

  function updateInlineMode() {
    document.body.classList.toggle('inline-diff-mode', inlineDiffToggle.checked);
    if (inlineDiffToggle.checked) {
      setDiffOnlyState(false);
    }
  }

  function updateLineNumbersMode() {
    document.body.classList.toggle('show-line-numbers', lineNumbersToggle.checked);
  }

  function syncToggle(a, b, callback) {
    const handler = (src, tgt) => () => {
      tgt.checked = src.checked;
      callback?.();
      clearTimeout(timeout);
      computeDiff();
    };
    a?.addEventListener('change', handler(a, b));
    b?.addEventListener('change', handler(b, a));
  }

  syncToggle(lineNumbersToggle, lineNumbersToggleFs, updateLineNumbersMode);
  syncToggle(inlineDiffToggle, inlineDiffToggleFs, updateInlineMode);
  syncToggle(charDiffToggle, charDiffToggleFs);

  function swapTexts() {
    clearTimeout(timeout);
    [text1.value, text2.value] = [text2.value, text1.value];
    computeDiff();
  }
  swapBtn?.addEventListener('click', swapTexts);
  swapBtnFs?.addEventListener('click', swapTexts);

  function toggleDiffOnlyMode() {
    if (!isDiffOnlyMode) {
      inlineDiffToggle.checked = false;
      if (inlineDiffToggleFs) inlineDiffToggleFs.checked = false;
      document.body.classList.remove('inline-diff-mode');
      setDiffOnlyState(true);
    } else {
      setDiffOnlyState(false);
    }
    clearTimeout(timeout);
    computeDiff();
  }
  diffOnlyToggle?.addEventListener('click', toggleDiffOnlyMode);

  // Fullscreen
  const syncGuttersAfterLayout = () => {
    requestAnimationFrame(() => {
      syncGutterHeights(text1, text1Overlay, text1Gutter);
      syncGutterHeights(text2, text2Overlay, text2Gutter);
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
    if (e.key === 'Escape' && document.body.classList.contains('diff-fullscreen')) {
      document.body.classList.remove('diff-fullscreen');
      syncGuttersAfterLayout();
    }
  });

  // Sync scroll between textarea, overlay, and gutter
  function syncScrollPosition(textarea, overlay, gutter) {
    overlay.scrollTop = textarea.scrollTop;
    overlay.scrollLeft = textarea.scrollLeft;
    if (gutter) gutter.scrollTop = textarea.scrollTop;
  }

  function bindScrollSync(textarea, overlay, gutter) {
    textarea.addEventListener('scroll', () => syncScrollPosition(textarea, overlay, gutter), { passive: true });
  }
  bindScrollSync(text1, text1Overlay, text1Gutter);
  bindScrollSync(text2, text2Overlay, text2Gutter);

  // Measure each wrapped overlay line height so gutter numbers stay aligned on soft wraps
  function syncGutterHeights(textarea, overlay, gutter) {
    if (!inlineDiffToggle.checked || !lineNumbersToggle.checked || !gutter) return;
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
    // Add bottom padding if textarea has a horizontal scrollbar so gutter scrolls equally far
    const extraBottom = Math.max(0, textarea.scrollHeight - overlay.scrollHeight);
    if (extraBottom > 0) {
      html += `<div style="height:${extraBottom}px"></div>`;
    }
    gutter.innerHTML = html;
    syncScrollPosition(textarea, overlay, gutter);
  }

  if (typeof ResizeObserver !== 'undefined') {
    const ro = new ResizeObserver(() => {
      if (inlineDiffToggle.checked && lineNumbersToggle.checked) {
        syncGutterHeights(text1, text1Overlay, text1Gutter);
        syncGutterHeights(text2, text2Overlay, text2Gutter);
      }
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
    syncScrollPosition(text1, text1Overlay, text1Gutter);
    syncScrollPosition(text2, text2Overlay, text2Gutter);
  }

  function computeDiff() {
    const val1 = normalizeText(text1.value);
    const val2 = normalizeText(text2.value);
    const useCharDiff = charDiffToggle.checked;
    const showLineNumbers = lineNumbersToggle.checked;
    const useInlineDiff = inlineDiffToggle.checked;

    if (!val1 && !val2) {
      diffOutput.innerHTML = '<div class="line line-unchanged">Paste text in the panels to see the diff...</div>';
      text1Overlay.innerHTML = '<div class="overlay-line"><span class="inline-placeholder">Paste original text here...</span></div>';
      text2Overlay.innerHTML = '<div class="overlay-line"><span class="inline-placeholder">Paste modified text here...</span></div>';
      text1Gutter.innerHTML = '<div>1</div>';
      text2Gutter.innerHTML = '<div>1</div>';
      addedCount.textContent = '0';
      removedCount.textContent = '0';
      unchangedCount.textContent = '0';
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
    addedCount.textContent = String(added);
    removedCount.textContent = String(removed);
    unchangedCount.textContent = String(unchanged);

    const groups = groupHunks(lineDiff);
    const hunkPairs = new Map();
    if (useCharDiff) {
      groups.forEach((g, idx) => {
        if (g.type === 'hunk') {
          hunkPairs.set(idx, findSimilarPairs(g.removedLines, g.addedLines));
        }
      });
    }

    if (useInlineDiff) {
      renderInlineOverlays(lines1, lines2, groups, hunkPairs, useCharDiff);
      return;
    }

    // Build unified diff panel only when visible (not in inline mode)
    const linePrefix = (left, right, symbol) => {
      if (!showLineNumbers) return symbol + ' ';
      const l = left !== null ? String(left).padStart(4) : '    ';
      const r = right !== null ? String(right).padStart(4) : '    ';
      return `<span class="line-number">${l} ${r}</span> ${symbol} `;
    };

    let html = '';
    groups.forEach((g, idx) => {
      if (g.type === 'unchanged') {
        const displayValue = escapeHtml(g.value) || ' ';
        html += `<div class="line line-unchanged">${linePrefix(g.leftLine, g.rightLine, ' ')}${displayValue}</div>`;
        return;
      }

      if (useCharDiff) {
        const pairs = hunkPairs.get(idx) || [];
        const ordered = orderHunkEntries(g, pairs);
        ordered.forEach(entry => {
          if (entry.type === 'removed') {
            html += `<div class="line line-removed">${linePrefix(entry.leftLine, null, '-')}${escapeHtml(entry.value) || ' '}</div>`;
          } else if (entry.type === 'modified') {
            const charHtml = renderCharDiffTokens(entry.pair.charDiff);
            html += `<div class="line line-modified">${linePrefix(entry.leftLine, entry.rightLine, '~')}${charHtml || ' '}</div>`;
          } else {
            html += `<div class="line line-added">${linePrefix(null, entry.rightLine, '+')}${escapeHtml(entry.value) || ' '}</div>`;
          }
        });
      } else {
        for (let r = 0; r < g.removedLines.length; r++) {
          html += `<div class="line line-removed">${linePrefix(g.removedNums[r], null, '-')}${escapeHtml(g.removedLines[r]) || ' '}</div>`;
        }
        for (let a = 0; a < g.addedLines.length; a++) {
          html += `<div class="line line-added">${linePrefix(null, g.addedNums[a], '+')}${escapeHtml(g.addedLines[a]) || ' '}</div>`;
        }
      }
    });

    diffOutput.innerHTML = html;
    text1Overlay.innerHTML = '';
    text2Overlay.innerHTML = '';
  }

  function scheduleDiff() {
    clearTimeout(timeout);
    const totalLines = (text1.value.match(/\n/g)?.length || 0) + (text2.value.match(/\n/g)?.length || 0) + 2;
    if (totalLines <= IMMEDIATE_LINE_THRESHOLD) {
      computeDiff();
    } else {
      timeout = setTimeout(computeDiff, 60);
    }
  }

  text1.addEventListener('input', scheduleDiff);
  text2.addEventListener('input', scheduleDiff);

  // Initial render + bfcache/form restore support
  updateInlineMode();
  updateLineNumbersMode();
  computeDiff();
  window.addEventListener('pageshow', computeDiff);
})();
