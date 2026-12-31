// Shared post rendering logic for blogs and inprogress sections
(function() {
  const escapeHtml = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));

  function resolveMarkdownImageHref(href) {
    if (!href || typeof href !== 'string') return '';
    if (/^(https?:)?\/\//i.test(href) || href.startsWith('data:') || href.startsWith('/')) {
      if (href.startsWith('/assets/img/')) return '/images/' + href.slice('/assets/img/'.length);
      if (href.startsWith('/static/images/')) return '/images/' + href.slice('/static/images/'.length);
      return href;
    }
    if (href.startsWith('../../images/')) return '/images/' + href.slice('../../images/'.length);
    if (href.startsWith('../images/')) return '/images/' + href.slice('../images/'.length);
    if (href.startsWith('images/')) return '/images/' + href.slice('images/'.length);
    if (!href.includes('/')) return '/images/' + href;
    return href;
  }

  function restoreMathSafely(sanitizedHtml, mathPlaceholders) {
    // Escape HTML metacharacters inside restored LaTeX so math blocks cannot bypass DOMPurify.
    return sanitizedHtml.replace(/xMATHPLACEHOLDERx(\d+)xENDMATHx/g, (_, idx) => {
      const raw = mathPlaceholders[parseInt(idx, 10)] || '';
      return escapeHtml(raw);
    });
  }

  window.PostHelpers = { resolveMarkdownImageHref, restoreMathSafely, escapeHtml };

  const contentEl = document.getElementById('content');
  if (!contentEl) return;

  const params = new URLSearchParams(window.location.search);
  const postName = params.get('p');
  const section = params.get('section') || 'blogs';

  const sectionFolders = {
    'blogs': 'blog-posts',
    'inprogress': 'drafts'
  };
  const contentFolder = sectionFolders[section];
  const validSlug = !!postName && /^[A-Za-z0-9._/-]{1,200}$/.test(postName) &&
    !postName.includes('..') && !postName.startsWith('/') && !postName.endsWith('/');

  if (!postName || !contentFolder || !validSlug) {
    contentEl.innerHTML = '<p class="error">No post specified.</p>';
    return;
  }

  fetch(`../${contentFolder}/${postName}.md`)
    .then(res => { if (!res.ok) throw new Error('Post not found'); return res.text(); })
    .then(text => {
      let content = text, title = postName, date = '';
      const fmMatch = text.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
      if (fmMatch) {
        content = fmMatch[2];
        title = fmMatch[1].match(/title:\s*["']?([^"'\n]+)["']?/)?.[1] || postName;
        date = fmMatch[1].match(/date:\s*(\S+)/)?.[1] || '';
      }

      document.title = title + ' - Basu Jindal';

      const schemaScript = document.getElementById('schema-json-ld');
      if (schemaScript) {
        const schema = JSON.parse(schemaScript.textContent);
        Object.assign(schema, { headline: title, name: title, url: window.location.href });
        schema.mainEntityOfPage.url = window.location.href;
        if (date) schema.datePublished = schema.dateModified = date;
        schemaScript.textContent = JSON.stringify(schema);
      }

      const headings = content.match(/^##\s+.+$/gm) || [];
      const toc = headings.length ? '<nav class="toc"><h3>Table of Contents</h3><ul>' +
        headings.map(h => {
          const headingText = h.replace(/^##\s+/, '');
          return `<li><a href="#${escapeHtml(headingText.toLowerCase().replace(/[^\w]+/g, '-'))}">${escapeHtml(headingText)}</a></li>`;
        }).join('') + '</ul></nav>' : '';

      marked.setOptions({ gfm: true, breaks: false });

      const mathPlaceholders = [];
      const mathMarker = (i) => `xMATHPLACEHOLDERx${i}xENDMATHx`;
      content = content.replace(/\$\$([\s\S]*?)\$\$/g, (match) => {
        mathPlaceholders.push(match);
        return mathMarker(mathPlaceholders.length - 1);
      });
      content = content.replace(/\$([^\$\n]+?)\$/g, (match) => {
        mathPlaceholders.push(match);
        return mathMarker(mathPlaceholders.length - 1);
      });

      marked.use({ renderer: {
        heading(token) {
          const id = token.text.toLowerCase().replace(/[^\w]+/g, '-');
          return `<h${token.depth} id="${escapeHtml(id)}">${token.text}</h${token.depth}>`;
        },
        image(token) {
          const href = resolveMarkdownImageHref(token.href);
          return `<img src="${escapeHtml(href)}" alt="${escapeHtml(token.text || '')}" title="${escapeHtml(token.title || '')}" loading="lazy">`;
        }
      }});

      let html = DOMPurify.sanitize(marked.parse(content));
      html = restoreMathSafely(html, mathPlaceholders);

      contentEl.innerHTML = `
        <div class="post-header"><h1>${escapeHtml(title)}</h1>${date ? `<time class="post-date">${escapeHtml(date)}</time>` : ''}</div>
        ${html}`;
      window.dispatchEvent(new CustomEvent('post-content-loaded'));

      if (toc) {
        const tocSidebar = document.createElement('aside');
        tocSidebar.className = 'toc-sidebar';
        tocSidebar.innerHTML = toc;
        document.body.appendChild(tocSidebar);

        const mobileTocBtn = document.createElement('button');
        mobileTocBtn.className = 'mobile-toc-btn';
        mobileTocBtn.setAttribute('aria-label', 'Table of Contents');
        mobileTocBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 6h16M4 12h16M4 18h16"/></svg>';
        document.body.appendChild(mobileTocBtn);

        const mobileTocModal = document.createElement('div');
        mobileTocModal.className = 'mobile-toc-modal';
        mobileTocModal.innerHTML = `<div class="mobile-toc-content"><h3>Table of Contents</h3>${toc.replace('<nav class="toc"><h3>Table of Contents</h3>', '').replace('</nav>', '')}</div>`;
        document.body.appendChild(mobileTocModal);

        mobileTocBtn.addEventListener('click', () => mobileTocModal.classList.add('open'));
        mobileTocModal.addEventListener('click', e => { if (e.target === mobileTocModal || e.target.tagName === 'A') mobileTocModal.classList.remove('open'); });
      }

      renderMathInElement(contentEl, {
        delimiters: [{left: '$$', right: '$$', display: true}, {left: '$', right: '$', display: false},
                     {left: '\\[', right: '\\]', display: true}, {left: '\\(', right: '\\)', display: false}],
        throwOnError: false
      });
      hljs.highlightAll();

      document.querySelectorAll('pre code').forEach(block => {
        const btn = document.createElement('button');
        btn.className = 'copy-btn';
        btn.textContent = 'Copy';
        block.parentElement.appendChild(btn);
        btn.addEventListener('click', () => {
          navigator.clipboard.writeText(block.textContent).then(() => {
            btn.textContent = 'Copied!';
            btn.classList.add('copied');
            setTimeout(() => { btn.textContent = 'Copy'; btn.classList.remove('copied'); }, 2000);
          });
        });
      });

      const goToTopBtn = document.createElement('button');
      goToTopBtn.className = 'go-to-top';
      goToTopBtn.setAttribute('aria-label', 'Go to top');
      goToTopBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M18 15l-6-6-6 6"/></svg>';
      document.body.appendChild(goToTopBtn);
      goToTopBtn.addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));
      window.addEventListener('scroll', () => goToTopBtn.classList.toggle('visible', window.scrollY > 300), { passive: true });
    })
    .catch(err => { contentEl.innerHTML = `<p class="error">Error loading post: ${escapeHtml(err.message)}</p>`; });
})();
