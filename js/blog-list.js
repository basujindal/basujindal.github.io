// Shared blog/draft listing logic
// Reads window.BLOG_LIST_CONFIG = { items, folder, section, defaultShow }
// Uses embedded title/date when provided; falls back to fetching .md frontmatter.
(function() {
  const config = window.BLOG_LIST_CONFIG;
  if (!config) return;

  const { items, folder, section, defaultShow } = config;
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));

  async function loadItems() {
    const grid = document.getElementById('blog-grid');
    if (!grid) return;

    const resolved = await Promise.all(items.map(async (item) => {
      if (item && item.url) {
        return {
          url: item.url,
          title: item.title || item.url,
          date: item.date || '',
          show: item.show !== false,
          description: item.description || ''
        };
      }
      const slug = typeof item === 'string' ? item : item.slug;
      const description = typeof item === 'string' ? '' : (item.description || '');
      if (typeof item === 'object' && item.title && item.date) {
        return {
          slug,
          title: item.title,
          date: item.date,
          show: item.show !== undefined ? item.show : defaultShow,
          description
        };
      }

      try {
        const res = await fetch(`../${folder}/${slug}.md`);
        if (!res.ok) return null;
        const text = await res.text();
        const frontMatter = text.match(/^---\n([\s\S]*?)\n---/);
        let title = slug;
        let date = '';
        let show = defaultShow;
        let summary = '';
        if (frontMatter) {
          const titleMatch = frontMatter[1].match(/title:\s*["']?(.+?)["']?\s*$/m);
          const dateMatch = frontMatter[1].match(/date:\s*(\d{4}-\d{2}-\d{2})/);
          const showMatch = frontMatter[1].match(/show:\s*(true|false)/);
          const summaryMatch = frontMatter[1].match(/summary:\s*["']?(.+?)["']?\s*$/m);
          if (titleMatch) title = titleMatch[1];
          if (dateMatch) date = dateMatch[1];
          if (showMatch) show = showMatch[1] === 'true';
          if (summaryMatch) summary = summaryMatch[1];
        }
        return { slug, title, date, show, description: description || summary };
      } catch {
        return null;
      }
    }));

    const data = resolved.filter(d => d && d.show);
    data.sort((a, b) => (b.date || '').localeCompare(a.date || ''));

    grid.innerHTML = data.map((item, index) => {
      let formatted = '';
      if (item.date) {
        const dateObj = new Date(item.date + 'T00:00:00');
        if (!Number.isNaN(dateObj.getTime())) {
          formatted = dateObj.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
        }
      }
      const delay = Math.min(index + 2, 5);
      const isExternal = item.url && /^https?:\/\//i.test(item.url);
      const href = isExternal
        ? item.url
        : `/post/?section=${encodeURIComponent(section)}&p=${encodeURIComponent(item.slug)}`;
      const linkAttrs = isExternal ? ' target="_blank" rel="noopener noreferrer"' : '';
      return `
        <a href="${esc(href)}"${linkAttrs} class="blog-card fade-in" style="animation-delay: ${delay * 0.1}s; opacity: 0;">
          <div class="blog-card-content">
            ${formatted ? `<time datetime="${esc(item.date)}">${esc(formatted)}</time>` : ''}
            <h2>${esc(item.title)}</h2>
            ${item.description ? `<p>${esc(item.description)}</p>` : ''}
          </div>
          <span class="blog-card-arrow">${isExternal ? '&#8599;' : '&rarr;'}</span>
        </a>
      `;
    }).join('');
  }

  loadItems();
})();
