// Stats Dashboard JavaScript
// Uses: InteractionsCommon, StatsCharts (stats-charts.js)
(function() {
  const API_BASE = InteractionsCommon.API_BASE;
  const STATS_API = `${API_BASE}/stats`;
  const VALID_TABS = new Set(['all', 'traffic', 'visitors', 'logins', 'content']);

  const authRequired = document.getElementById('auth-required');
  const statsDashboard = document.getElementById('stats-dashboard');
  const statsLoading = document.getElementById('stats-loading');
  const statsContent = document.getElementById('stats-content');
  const loginBtn = document.getElementById('github-login-btn');

  let cachedData = null;
  let activeTab = 'all';
  let visitsChartRendered = false;
  let visitorMapRendered = false;

  async function init() {
    const authResult = InteractionsCommon.handleAuthCallback(cleanUrl);
    if (authResult && authResult.error) {
      showToast(authResult.error, 'error');
    }
    bindTabs();
    bindCollapsibles();
    loginBtn?.addEventListener('click', handleLogin);
    if (authResult && authResult.pendingAuthSync) {
      await authResult.promise;
    }
    checkAuth();
    window.addEventListener('auth-state-changed', (e) => {
      if (e.detail && e.detail.changed) checkAuth();
    });
  }

  function tabFromHash() {
    const raw = (window.location.hash || '').replace(/^#/, '').toLowerCase();
    return VALID_TABS.has(raw) ? raw : 'all';
  }

  function ensureVisibleVisualizations() {
    if (!cachedData) return;
    if ((activeTab === 'all' || activeTab === 'traffic') && !visitsChartRendered) {
      visitsChartRendered = true;
      StatsCharts.renderVisitsChart(cachedData.visits_by_day);
    }
    if (activeTab === 'all' || activeTab === 'visitors') {
      // Re-run or lazily init so Leaflet sizes cleanly after becoming visible
      visitorMapRendered = true;
      StatsCharts.renderVisitorMap(cachedData.visit_locations);
    }
  }

  function setActiveTab(tabName) {
    activeTab = VALID_TABS.has(tabName) ? tabName : 'all';
    document.querySelectorAll('.stats-tab').forEach(btn => {
      const selected = btn.dataset.tab === activeTab;
      btn.classList.toggle('active', selected);
      btn.setAttribute('aria-selected', String(selected));
    });
    document.querySelectorAll('.stats-group').forEach(group => {
      const show = activeTab === 'all' || group.dataset.group === activeTab;
      group.classList.toggle('hidden', !show);
    });
    ensureVisibleVisualizations();
  }

  function bindTabs() {
    document.querySelectorAll('.stats-tab').forEach(btn => {
      btn.addEventListener('click', () => {
        const nextTab = btn.dataset.tab;
        setActiveTab(nextTab);
        const hash = nextTab === 'all' ? '' : `#${nextTab}`;
        if (window.location.hash !== hash) {
          window.history.replaceState({}, document.title, window.location.pathname + window.location.search + hash);
        }
      });
    });
    setActiveTab(tabFromHash());
    window.addEventListener('hashchange', () => {
      setActiveTab(tabFromHash());
    });
  }

  function bindCollapsibles() {
    const pairs = [
      ['visitor-details-toggle', 'visitor-details-content'],
      ['visits-by-page-toggle', 'visits-by-page-content'],
    ];
    pairs.forEach(([toggleId, contentId]) => {
      const toggle = document.getElementById(toggleId);
      const content = document.getElementById(contentId);
      if (toggle && content) {
        toggle.addEventListener('click', () => {
          toggle.classList.toggle('collapsed');
          content.classList.toggle('collapsed');
        });
      }
    });
  }

  function cleanUrl() {
    const url = new URL(window.location);
    ['auth', 'is_owner', 'user_name', 'user_avatar', 'error'].forEach(k => url.searchParams.delete(k));
    window.history.replaceState({}, document.title, url.toString());
  }

  function checkAuth() {
    const auth = InteractionsCommon.getAuthState();
    if (InteractionsCommon.isLoggedIn() && auth.isOwner) {
      authRequired.classList.add('hidden');
      statsDashboard.classList.remove('hidden');
      loadStats();
    } else if (InteractionsCommon.isLoggedIn() && !auth.isOwner) {
      showToast('Only the site owner can access this page.', 'error');
      authRequired.classList.remove('hidden');
      statsDashboard.classList.add('hidden');
    } else {
      authRequired.classList.remove('hidden');
      statsDashboard.classList.add('hidden');
    }
  }

  function handleLogin() {
    const returnUrl = window.location.href.split('?')[0];
    window.location.href = InteractionsCommon.getLoginUrl(returnUrl);
  }

  async function loadStats() {
    try {
      const response = await fetch(STATS_API, { credentials: 'include' });
      if (!response.ok) {
        statsLoading.classList.add('hidden');
        if (response.status === 401 || response.status === 403) {
          showToast('Access denied. Owner authentication required.', 'error');
          return;
        }
        throw new Error('Failed to fetch stats');
      }
      const data = await response.json();
      cachedData = data;
      statsLoading.classList.add('hidden');
      statsContent.classList.remove('hidden');
      renderStats(data);
    } catch (error) {
      console.error('Error loading stats:', error);
      statsLoading.classList.add('hidden');
      showToast('Failed to load stats. Please try again.', 'error');
    }
  }

  function setText(id, value) {
    const el = document.getElementById(id);
    if (el) el.textContent = value;
  }

  function renderStats(data) {
    const visitsByType = data.visits_by_type || calculateVisitsByType(data.visit_locations);

    setText('stat-total-visits', formatNumber(visitsByType.total || 0));
    setText('stat-blog-visits', formatNumber(visitsByType.blogs || 0));
    setText('stat-thoughts-visits', formatNumber(visitsByType.thoughts || 0));
    setText('stat-diffchecker-visits', formatNumber(visitsByType.diffchecker || 0));
    setText('stat-other-visits', formatNumber(visitsByType.other || 0));

    renderContentSummary(data);
    renderVisitorDetails(data.visit_locations);
    renderVisitsByPage(data.visits_by_page);
    StatsCharts.renderCountryGrid(data.visits_by_country);
    renderBlogTable(data.blog_stats);
    renderGitHubLogins(data);

    visitsChartRendered = false;
    visitorMapRendered = false;
    ensureVisibleVisualizations();
  }

  function renderContentSummary(data) {
    const totals = data.totals || {};
    const blogStats = data.blog_stats || [];
    const fallbackBlogLikes = blogStats.reduce((sum, b) => sum + (b.likes || 0), 0);
    const fallbackBlogComments = blogStats.reduce((sum, b) => sum + (b.comment_count || 0), 0);

    setText('stat-thoughts-posts', formatNumber(totals.posts || 0));
    setText('stat-thoughts-likes', formatNumber(totals.thoughts_likes || 0));
    setText('stat-thoughts-comments', formatNumber(totals.thoughts_comments || 0));
    setText('stat-blog-likes', formatNumber(totals.blog_likes != null ? totals.blog_likes : fallbackBlogLikes));
    setText('stat-blog-comments', formatNumber(totals.blog_comments != null ? totals.blog_comments : fallbackBlogComments));
  }

  function renderUserCell(username, avatarUrl) {
    const cleanName = username || 'unknown';
    const cleanAvatar = InteractionsCommon.safeAvatarUrl(avatarUrl);
    const avatarHtml = cleanAvatar
      ? `<img src="${escapeHtml(cleanAvatar)}" alt="${escapeHtml(cleanName)}" loading="lazy">`
      : `<span class="stats-user-initials">${escapeHtml(InteractionsCommon.getInitials(cleanName))}</span>`;
    const ghUrl = `https://github.com/${encodeURIComponent(cleanName)}`;
    return `<a href="${escapeHtml(ghUrl)}" target="_blank" rel="noopener noreferrer" class="stats-user-cell">
      <span class="stats-user-avatar">${avatarHtml}</span>
      <span class="stats-user-handle">@${escapeHtml(cleanName)}</span>
    </a>`;
  }

  function renderGitHubLogins(data) {
    const totals = data.totals || {};
    const users = data.user_login_counts || [];
    const recent = data.recent_logins || [];

    const uniqueCount = totals.unique_users != null ? totals.unique_users : users.length;
    const totalCount = totals.total_logins != null ? totals.total_logins : recent.length;

    setText('stat-unique-users', formatNumber(uniqueCount));
    setText('stat-total-logins', formatNumber(totalCount));
    setText('tab-users-badge', formatNumber(uniqueCount));

    const usersTbody = document.querySelector('#github-users-table tbody');
    if (usersTbody) {
      if (!users.length) {
        usersTbody.innerHTML = '<tr><td colspan="4" style="text-align: center; color: var(--text-secondary);">No GitHub logins recorded yet</td></tr>';
      } else {
        usersTbody.innerHTML = users.map(u => `
          <tr>
            <td>${renderUserCell(u.username, u.avatar_url)}</td>
            <td><strong>${u.login_count || 0}</strong></td>
            <td class="visitor-time">${u.first_login ? escapeHtml(formatDateTime(new Date(u.first_login))) : '-'}</td>
            <td class="visitor-time">${u.last_login ? escapeHtml(formatDateTime(new Date(u.last_login))) : '-'}</td>
          </tr>
        `).join('');
      }
    }

    const recentTbody = document.querySelector('#recent-logins-table tbody');
    if (recentTbody) {
      if (!recent.length) {
        recentTbody.innerHTML = '<tr><td colspan="2" style="text-align: center; color: var(--text-secondary);">No login history yet</td></tr>';
      } else {
        recentTbody.innerHTML = recent.map(item => `
          <tr>
            <td>${renderUserCell(item.username, item.avatar_url)}</td>
            <td class="visitor-time">${item.logged_in_at ? escapeHtml(formatDateTime(new Date(item.logged_in_at))) : '-'}</td>
          </tr>
        `).join('');
      }
    }
  }

  function calculateVisitsByType(locations) {
    const result = { total: 0, blogs: 0, thoughts: 0, diffchecker: 0, other: 0 };
    if (!locations || locations.length === 0) return result;

    locations.forEach(visit => {
      result.total++;
      const page = (visit.page || '').toLowerCase();
      if (page.includes('section=blogs') || page.includes('/blogs')) result.blogs++;
      else if (page.includes('section=posts') || page.includes('/posts') || page.includes('section=thoughts') || page.includes('/thoughts')) result.thoughts++;
      else if (page.includes('diff') || page.includes('diffchecker')) result.diffchecker++;
      else result.other++;
    });
    return result;
  }

  function renderVisitsByPage(visitsByPage) {
    const tbody = document.querySelector('#visits-by-page-table tbody');
    if (!visitsByPage || visitsByPage.length === 0) {
      tbody.innerHTML = '<tr><td colspan="2" style="text-align: center; color: var(--text-secondary);">No page data yet</td></tr>';
      return;
    }

    tbody.innerHTML = visitsByPage.map(page => {
      const pageStr = page.page || '(homepage)';
      return `<tr><td class="page-path">${escapeHtml(pageStr)}</td><td>${page.count}</td></tr>`;
    }).join('');
  }

  function renderBlogTable(blogStats) {
    const tbody = document.querySelector('#blog-table tbody');
    if (!blogStats || blogStats.length === 0) {
      tbody.innerHTML = '<tr><td colspan="3" style="text-align: center; color: var(--text-secondary);">No blog data yet</td></tr>';
      return;
    }

    tbody.innerHTML = blogStats.map(blog => `
      <tr>
        <td class="blog-slug"><a href="/post/?section=blogs&p=${encodeURIComponent(blog.slug)}" target="_blank" rel="noopener noreferrer">${escapeHtml(blog.slug)}</a></td>
        <td><span class="stat-number likes-col"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>${blog.likes}</span></td>
        <td><span class="stat-number comments-col"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg>${blog.comment_count}</span></td>
      </tr>
    `).join('');
  }

  function renderVisitorDetails(locations) {
    const tbody = document.querySelector('#visitor-table tbody');
    if (!locations || locations.length === 0) {
      tbody.innerHTML = '<tr><td colspan="6" style="text-align: center; color: var(--text-secondary);">No visitor data yet</td></tr>';
      return;
    }

    const sortedLocations = [...locations].sort((a, b) => new Date(b.visited_at) - new Date(a.visited_at));

    tbody.innerHTML = sortedLocations.map(visit => {
      const locationStr = visit.city ? `${visit.city}` : '-';
      const countryStr = visit.country || '-';
      const timeStr = formatDateTime(new Date(visit.visited_at));
      const ipStr = visit.ip_address || '-';
      const pageStr = visit.page || '-';
      const uaStr = visit.user_agent || '-';

      return `
        <tr>
          <td class="visitor-time">${escapeHtml(timeStr)}</td>
          <td class="visitor-ip">${escapeHtml(ipStr)}</td>
          <td class="visitor-location">${escapeHtml(locationStr)}</td>
          <td class="visitor-country">${escapeHtml(countryStr)}</td>
          <td class="visitor-page">${escapeHtml(pageStr)}</td>
          <td class="visitor-ua" title="${escapeHtml(uaStr)}">${escapeHtml(truncateUA(uaStr))}</td>
        </tr>
      `;
    }).join('');
  }

  function formatDateTime(date) {
    return date.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  }

  function truncateUA(ua) {
    if (!ua || ua === '-') return '-';
    return ua.length > 50 ? ua.substring(0, 50) + '...' : ua;
  }

  function formatNumber(num) {
    if (num >= 1000000) return (num / 1000000).toFixed(1) + 'M';
    if (num >= 1000) return (num / 1000).toFixed(1) + 'K';
    return num.toString();
  }

  function escapeHtml(text) { return InteractionsCommon.escapeHtml(text); }

  function showToast(message, type = 'info') {
    const container = document.getElementById('toast-container');
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.textContent = message;
    container.appendChild(toast);
    setTimeout(() => { toast.remove(); }, 5000);
  }

  // Re-render chart with cached data when theme toggles (or defer if traffic group is hidden)
  const observer = new MutationObserver((mutations) => {
    for (const mutation of mutations) {
      if (mutation.attributeName === 'data-theme' && cachedData) {
        if (activeTab === 'all' || activeTab === 'traffic') {
          visitsChartRendered = true;
          StatsCharts.renderVisitsChart(cachedData.visits_by_day);
        } else {
          visitsChartRendered = false;
        }
      }
    }
  });

  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-theme']
  });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
