// Theme toggle
(function() {
  const toggle = document.getElementById('theme-toggle');
  const prefersDark = window.matchMedia('(prefers-color-scheme: dark)');
  const sunIcon = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/></svg>';
  const moonIcon = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>';

  const getTheme = () => localStorage.getItem('theme') || (prefersDark.matches ? 'dark' : 'light');
  const applyTheme = (theme, persist) => {
    document.documentElement.setAttribute('data-theme', theme);
    if (persist) localStorage.setItem('theme', theme);
    if (toggle) toggle.innerHTML = theme === 'dark' ? sunIcon : moonIcon;
  };

  applyTheme(getTheme(), false);
  toggle?.addEventListener('click', () => applyTheme(document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark', true));
  prefersDark.addEventListener('change', e => { if (!localStorage.getItem('theme')) applyTheme(e.matches ? 'dark' : 'light', false); });
})();

// Visit tracking
(function() {
  const API_BASE = window.APP_CONFIG.API_BASE;
  const VISIT_KEY = 'last_visit_tracked';

  // Only track once per session per page
  const page = window.location.pathname + window.location.search;
  const sessionKey = `${VISIT_KEY}_${page}`;

  if (sessionStorage.getItem(sessionKey)) return;

  // Don't track stats page visits
  if (window.location.pathname === '/stats' || window.location.pathname.startsWith('/stats/')) return;

  // Don't track owner's visits
  if (localStorage.getItem('thoughts_is_owner') === 'true') return;

  // Defer visit tracking off the critical paint path
  const sendVisit = () => {
    if (localStorage.getItem('thoughts_is_owner') === 'true') return;
    fetch(`${API_BASE}/visit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      keepalive: true,
      body: JSON.stringify({
        page: page,
        referrer: document.referrer || ''
      })
    }).then(() => {
      sessionStorage.setItem(sessionKey, Date.now().toString());
    }).catch(() => {
      // Silently fail - don't break the page if tracking fails
    });
  };

  if (typeof window.requestIdleCallback === 'function') {
    window.requestIdleCallback(sendVisit, { timeout: 2000 });
  } else {
    setTimeout(sendVisit, 1200);
  }
})();

// Lightbox for photography
(function() {
  const gallery = document.querySelector('.gallery');
  if (!gallery) return;

  const items = Array.from(gallery.querySelectorAll('.gallery-item'));
  const lb = document.getElementById('lightbox');
  if (!lb) return;

  const img = document.getElementById('lb-img');
  const title = document.getElementById('lb-title');
  const desc = document.getElementById('lb-desc');
  const meta = document.getElementById('lb-meta');
  let current = 0;

  const toggleFullscreen = () => lb.classList.toggle('fullscreen');

  const show = index => {
    current = index;
    const item = items[index];
    if (!item) return;

    img.src = item.dataset.src;
    img.alt = item.dataset.alt || '';
    title.textContent = item.dataset.title || '';
    desc.textContent = item.dataset.description || '';

    meta.textContent = '';
    const labels = ['Camera', 'Lens', 'Settings', 'Location', 'Date'];
    ['camera', 'lens', 'settings', 'location', 'date'].forEach((f, i) => {
      const val = item.dataset[f];
      if (!val) return;
      const li = document.createElement('li');
      const span = document.createElement('span');
      span.textContent = `${labels[i]}:`;
      li.appendChild(span);
      li.appendChild(document.createTextNode(` ${val}`));
      meta.appendChild(li);
    });

    lb.classList.add('open');
    document.body.style.overflow = 'hidden';
  };

  const close = () => { lb.classList.remove('open', 'fullscreen'); document.body.style.overflow = ''; img.src = ''; };
  const prev = () => show(current <= 0 ? items.length - 1 : current - 1);
  const next = () => show(current >= items.length - 1 ? 0 : current + 1);

  items.forEach((item, i) => {
    item.addEventListener('click', () => show(i));
    item.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); show(i); } });
    item.tabIndex = 0;
  });

  document.getElementById('lb-close')?.addEventListener('click', close);
  document.getElementById('lb-prev')?.addEventListener('click', prev);
  document.getElementById('lb-next')?.addEventListener('click', next);
  document.getElementById('lb-fullscreen')?.addEventListener('click', toggleFullscreen);
  lb.addEventListener('click', e => { if (e.target === lb) close(); });

  document.addEventListener('keydown', e => {
    if (!lb.classList.contains('open')) return;
    if (e.key === 'Escape') close();
    if (e.key === 'ArrowLeft') prev();
    if (e.key === 'ArrowRight') next();
    if (e.key === 'f') toggleFullscreen();
  });
})();

// Service Worker registration
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}
