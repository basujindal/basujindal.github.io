// Shared Interactions - Common code for blog and thoughts interactions
(function() {
  const API_BASE = (window.APP_CONFIG && window.APP_CONFIG.API_BASE) || 'https://server.basujindal.me/api';

  const STORAGE_KEYS = {
    isOwner: 'thoughts_is_owner',
    userName: 'thoughts_user_name',
    userAvatar: 'thoughts_user_avatar'
  };

  const SharedAPI = {
    githubLogin: `${API_BASE}/auth/github`,
    authMe: `${API_BASE}/auth/me`
  };

  let pendingAuthSyncPromise = null;

  // ===== AUTH MANAGEMENT =====

  function safeAvatarUrl(url) {
    if (!url || typeof url !== 'string' || url.length > 500) return '';
    try {
      const parsed = new URL(url.trim());
      const host = (parsed.hostname || '').toLowerCase();
      if (
        parsed.protocol === 'https:' &&
        !parsed.username && !parsed.password &&
        (parsed.port === '' || parsed.port === '443') &&
        (host === 'avatars.githubusercontent.com' || host.endsWith('.githubusercontent.com'))
      ) {
        return parsed.href;
      }
    } catch {}
    return '';
  }

  function getAuthState() {
    return {
      token: true,
      isOwner: localStorage.getItem(STORAGE_KEYS.isOwner) === 'true',
      user: {
        name: localStorage.getItem(STORAGE_KEYS.userName),
        avatar: safeAvatarUrl(localStorage.getItem(STORAGE_KEYS.userAvatar)) || null
      }
    };
  }

  function isLoggedIn() {
    return !!localStorage.getItem(STORAGE_KEYS.userName);
  }

  function clearLocalAuthKeys() {
    localStorage.removeItem(STORAGE_KEYS.isOwner);
    localStorage.removeItem(STORAGE_KEYS.userName);
    localStorage.removeItem(STORAGE_KEYS.userAvatar);
  }

  function setAuthState(isOwner, userName, userAvatar) {
    localStorage.setItem(STORAGE_KEYS.isOwner, isOwner ? 'true' : 'false');
    if (userName) localStorage.setItem(STORAGE_KEYS.userName, userName);
    const cleanAvatar = safeAvatarUrl(userAvatar);
    if (cleanAvatar) {
      localStorage.setItem(STORAGE_KEYS.userAvatar, cleanAvatar);
    } else {
      localStorage.removeItem(STORAGE_KEYS.userAvatar);
    }
  }

  function clearAuthState() {
    clearLocalAuthKeys();
    return fetch(`${API_BASE}/auth/logout`, { method: 'POST', credentials: 'include' }).catch(() => {});
  }

  function dispatchAuthChanged(detail) {
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
      window.dispatchEvent(new CustomEvent('auth-state-changed', { detail }));
    }
  }

  function syncAuthFromServer(force = false) {
    if (pendingAuthSyncPromise && !force) return pendingAuthSyncPromise;
    const req = fetch(SharedAPI.authMe, { credentials: 'include' })
      .then(async (resp) => {
        if (!resp.ok) return null;
        const data = await resp.json();
        if (data && data.authenticated === true && data.username) {
          const cleanAvatar = safeAvatarUrl(data.avatar_url);
          const owner = !!data.is_owner;
          const prev = getAuthState();
          const changed = !isLoggedIn() || prev.isOwner !== owner || prev.user.name !== data.username || (prev.user.avatar || '') !== cleanAvatar;
          setAuthState(owner, data.username, cleanAvatar);
          const detail = { authenticated: true, isOwner: owner, user: { name: data.username, avatar: cleanAvatar || null }, changed };
          dispatchAuthChanged(detail);
          return detail;
        }
        if (data && data.authenticated === false) {
          const changed = isLoggedIn() || localStorage.getItem(STORAGE_KEYS.isOwner) !== null;
          clearLocalAuthKeys();
          const detail = { authenticated: false, isOwner: false, user: { name: null, avatar: null }, changed };
          dispatchAuthChanged(detail);
          return detail;
        }
        return null;
      })
      .catch(() => null)
      .finally(() => {
        if (pendingAuthSyncPromise === req) pendingAuthSyncPromise = null;
      });
    pendingAuthSyncPromise = req;
    return req;
  }

  function stripAuthQueryParams(cleanUrlCallback) {
    if (cleanUrlCallback) {
      cleanUrlCallback();
      return;
    }
    const url = new URL(window.location.href);
    ['auth', 'is_owner', 'user_name', 'user_avatar', 'error'].forEach(k => url.searchParams.delete(k));
    window.history.replaceState({}, document.title, url.pathname + url.search + url.hash);
  }

  function handleAuthCallback(cleanUrlCallback) {
    const params = new URLSearchParams(window.location.search);
    const hasAuthFlag = params.has('auth');
    const error = params.get('error');
    const hasLegacyParams = params.has('is_owner') || params.has('user_name') || params.has('user_avatar');

    if (error) {
      const errorMessages = {
        'github_denied': 'GitHub authorization was denied.',
        'invalid_state': 'Authentication session expired. Please try again.',
        'token_exchange_failed': 'Authentication failed. Please try again.',
        'user_fetch_failed': 'Could not verify GitHub user.',
        'no_code': 'Authentication failed. Please try again.',
        'no_access_token': 'Authentication failed. Please try again.'
      };
      stripAuthQueryParams(cleanUrlCallback);
      return { success: false, error: errorMessages[error] || 'Authentication failed.' };
    }

    if (hasAuthFlag) {
      stripAuthQueryParams(cleanUrlCallback);
      return { pendingAuthSync: true, promise: syncAuthFromServer(true) };
    }

    if (hasLegacyParams) {
      stripAuthQueryParams(cleanUrlCallback);
    }

    return null;
  }

  function getLoginUrl(returnUrl) {
    if (returnUrl) {
      return `${SharedAPI.githubLogin}?return_url=${encodeURIComponent(returnUrl)}`;
    }
    return SharedAPI.githubLogin;
  }

  // ===== UTILITY FUNCTIONS =====

  function formatTimeAgo(date) {
    const now = new Date();
    const seconds = Math.floor((now - date) / 1000);

    if (seconds < 60) return 'Just now';
    if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
    if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
    if (seconds < 604800) return `${Math.floor(seconds / 86400)}d ago`;

    return date.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: date.getFullYear() !== now.getFullYear() ? 'numeric' : undefined
    });
  }

  function getInitials(name) {
    if (!name) return '?';
    return String(name).split(' ')
      .filter(Boolean)
      .map(part => part[0])
      .join('')
      .toUpperCase()
      .slice(0, 2) || '?';
  }

  function escapeHtml(text) {
    if (text == null) return '';
    return String(text).replace(/[&<>"']/g, (c) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    }[c]));
  }

  function safeUrl(url) {
    if (!url || typeof url !== 'string') return '';
    try {
      const parsed = new URL(url.trim());
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        return parsed.href;
      }
    } catch {}
    return '';
  }

  // ===== UI COMPONENTS =====

  function renderGitHubLoginButton(onClick) {
    return `
      <button class="github-login-btn" onclick="${escapeHtml(onClick)}">
        <svg viewBox="0 0 24 24" fill="currentColor" width="16" height="16">
          <path d="M12 0C5.37 0 0 5.37 0 12c0 5.31 3.435 9.795 8.205 11.385.6.105.825-.255.825-.57 0-.285-.015-1.23-.015-2.235-3.015.555-3.795-.735-4.035-1.41-.135-.345-.72-1.41-1.23-1.695-.42-.225-1.02-.78-.015-.795.945-.015 1.62.87 1.845 1.23 1.08 1.815 2.805 1.305 3.495.99.105-.78.42-1.305.765-1.605-2.67-.3-5.46-1.335-5.46-5.925 0-1.305.465-2.385 1.23-3.225-.12-.3-.54-1.53.12-3.18 0 0 1.005-.315 3.3 1.23.96-.27 1.98-.405 3-.405s2.04.135 3 .405c2.295-1.56 3.3-1.23 3.3-1.23.66 1.65.24 2.88.12 3.18.765.84 1.23 1.905 1.23 3.225 0 4.605-2.805 5.625-5.475 5.925.435.375.81 1.095.81 2.22 0 1.605-.015 2.895-.015 3.3 0 .315.225.69.825.57A12.02 12.02 0 0024 12c0-6.63-5.37-12-12-12z"/>
        </svg>
        Sign in with GitHub
      </button>
    `;
  }

  function renderAvatar(avatarUrl, name, className) {
    const cls = className || 'avatar';
    const clean = safeAvatarUrl(avatarUrl);
    if (clean) {
      return `<div class="${escapeHtml(cls)}"><img src="${escapeHtml(clean)}" alt="${escapeHtml(name || 'User')}"></div>`;
    }
    return `<div class="${escapeHtml(cls)}"><span class="avatar-initials">${escapeHtml(getInitials(name || 'A'))}</span></div>`;
  }

  function renderAvatarContent(avatarUrl, name) {
    const clean = safeAvatarUrl(avatarUrl);
    if (clean) {
      return `<img src="${escapeHtml(clean)}" alt="${escapeHtml(name || 'User')}">`;
    }
    return `<span class="avatar-initials">${escapeHtml(getInitials(name || 'A'))}</span>`;
  }

  function renderLikeButton(isLiked, likeCount, onClick) {
    return `
      <button class="like-btn ${isLiked ? 'liked' : ''}" onclick="${escapeHtml(onClick)}">
        <svg viewBox="0 0 24 24" fill="${isLiked ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2">
          <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/>
        </svg>
        <span class="like-count">${likeCount}</span>
        <span class="like-text">${likeCount === 1 ? 'like' : 'likes'}</span>
      </button>
    `;
  }

  function renderDeleteButton(onClick, title) {
    return `
      <button class="delete-btn" onclick="${escapeHtml(onClick)}" title="${escapeHtml(title || 'Delete')}">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>
        </svg>
      </button>
    `;
  }

  // ===== API HELPERS =====

  function getAuthHeaders() {
    return { 'Content-Type': 'application/json' };
  }

  async function fetchWithAuth(url, options = {}) {
    const headers = { ...getAuthHeaders(), ...options.headers };
    const response = await fetch(url, { ...options, headers, credentials: 'include' });

    if (response.status === 401 || response.status === 403) {
      return { error: 'unauthorized', response };
    }

    return { response };
  }

  // ===== CONTENT PROCESSING =====

  function extractDomain(url) {
    try {
      const urlObj = new URL(url);
      return urlObj.hostname.replace(/^www\./, '');
    } catch {
      return url;
    }
  }

  function getYouTubeVideoId(url) {
    try {
      const urlObj = new URL(url);
      const host = urlObj.hostname.toLowerCase();
      let id = null;
      if (host === 'youtube.com' || host.endsWith('.youtube.com')) {
        id = urlObj.searchParams.get('v');
      } else if (host === 'youtu.be') {
        id = urlObj.pathname.slice(1).split('/')[0];
      }
      if (id && /^[A-Za-z0-9_-]{6,20}$/.test(id)) return id;
    } catch {}
    return null;
  }

  function getTwitterTweetId(url) {
    try {
      const urlObj = new URL(url);
      const host = urlObj.hostname.toLowerCase();
      if (host === 'twitter.com' || host.endsWith('.twitter.com') ||
          host === 'x.com' || host.endsWith('.x.com')) {
        const match = urlObj.pathname.match(/\/status\/(\d+)/);
        return match ? match[1] : null;
      }
    } catch {}
    return null;
  }

  function renderYouTubeEmbed(videoId) {
    return `<div class="embed-container youtube-embed">
      <iframe
        src="https://www.youtube-nocookie.com/embed/${escapeHtml(videoId)}"
        frameborder="0"
        referrerpolicy="strict-origin-when-cross-origin"
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
        allowfullscreen>
      </iframe>
    </div>`;
  }

  function renderTwitterEmbed(url, tweetId) {
    const clean = safeUrl(url);
    if (!clean) return '';
    const twitterUrl = clean.replace(/(:\/\/)(www\.)?x\.com\//i, '$1twitter.com/');
    return `<div class="embed-container twitter-embed" data-tweet-id="${escapeHtml(tweetId)}">
      <blockquote class="twitter-tweet" data-dnt="true">
        <a href="${escapeHtml(twitterUrl)}">Loading tweet...</a>
      </blockquote>
    </div>`;
  }

  function loadTwitterWidgets() {
    if (typeof document === 'undefined' || !document.querySelector('.twitter-embed')) return;
    if (window.twttr && window.twttr.widgets) {
      window.twttr.widgets.load();
    } else if (!document.querySelector('script[src*="platform.twitter.com/widgets.js"]')) {
      const script = document.createElement('script');
      script.src = 'https://platform.twitter.com/widgets.js';
      script.async = true;
      script.charset = 'utf-8';
      document.body.appendChild(script);
    }
  }

  // CSP-safe delegated image error fallback for link previews (replaces inline onerror=)
  if (typeof document !== 'undefined') {
    document.addEventListener('error', (e) => {
      const el = e.target;
      if (!el || el.tagName !== 'IMG') return;
      if (el.classList.contains('link-preview-image')) {
        el.parentElement?.classList.remove('rich');
        el.remove();
      } else if (el.classList.contains('link-preview-favicon')) {
        el.style.display = 'none';
      }
    }, true);
  }

  function renderLinkPreview(url, metadata = null) {
    const cleanUrl = safeUrl(url);
    if (!cleanUrl) return escapeHtml(url);

    const youtubeId = getYouTubeVideoId(cleanUrl);
    if (youtubeId) return renderYouTubeEmbed(youtubeId);

    const tweetId = getTwitterTweetId(cleanUrl);
    if (tweetId) {
      if (typeof setTimeout === 'function') setTimeout(loadTwitterWidgets, 0);
      return renderTwitterEmbed(cleanUrl, tweetId);
    }

    const domain = extractDomain(cleanUrl);
    const faviconUrl = `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=32`;
    const arrowSvg = '<svg class="link-preview-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>';

    if (metadata && (metadata.title || metadata.image)) {
      const cleanImage = safeUrl(metadata.image);
      const hasImage = cleanImage.length > 0;
      const hasTitle = metadata.title && metadata.title.length > 0;
      const hasDescription = metadata.description && metadata.description.length > 0;
      const siteName = metadata.site_name || domain;

      if (hasImage) {
        return `<a href="${escapeHtml(cleanUrl)}" target="_blank" rel="noopener noreferrer" class="link-preview rich">
          <img src="${escapeHtml(cleanImage)}" alt="" class="link-preview-image">
          <div class="link-preview-body">
            <img src="${escapeHtml(faviconUrl)}" alt="" class="link-preview-favicon">
            <div class="link-preview-content">
              ${hasTitle ? `<span class="link-preview-title">${escapeHtml(metadata.title)}</span>` : ''}
              ${hasDescription ? `<span class="link-preview-description">${escapeHtml(metadata.description)}</span>` : ''}
              <span class="link-preview-site">${escapeHtml(siteName)}</span>
            </div>
            ${arrowSvg}
          </div>
        </a>`;
      } else if (hasTitle) {
        return `<a href="${escapeHtml(cleanUrl)}" target="_blank" rel="noopener noreferrer" class="link-preview">
          <img src="${escapeHtml(faviconUrl)}" alt="" class="link-preview-favicon">
          <div class="link-preview-content">
            <span class="link-preview-title">${escapeHtml(metadata.title)}</span>
            ${hasDescription ? `<span class="link-preview-description">${escapeHtml(metadata.description)}</span>` : ''}
            <span class="link-preview-site">${escapeHtml(siteName)}</span>
          </div>
          ${arrowSvg}
        </a>`;
      }
    }

    return `<a href="${escapeHtml(cleanUrl)}" target="_blank" rel="noopener noreferrer" class="link-preview">
      <img src="${escapeHtml(faviconUrl)}" alt="" class="link-preview-favicon">
      <div class="link-preview-content">
        <span class="link-preview-domain">${escapeHtml(domain)}</span>
        <span class="link-preview-url">${escapeHtml(cleanUrl)}</span>
      </div>
      ${arrowSvg}
    </a>`;
  }

  function processContent(text, linkPreviews = []) {
    if (!text) return '';

    const previewMap = {};
    if (linkPreviews && linkPreviews.length > 0) {
      linkPreviews.forEach(preview => {
        if (preview && preview.url) previewMap[preview.url] = preview;
      });
    }

    let processed = String(text);

    // 1. Extract fenced code blocks first so URLs, #colors, and $& inside code stay untouched
    const codeBlockPlaceholders = [];
    processed = processed.replace(/```(\w*)\n?([\s\S]*?)```/g, (_, lang, code) => {
      const idx = codeBlockPlaceholders.length;
      const token = `xCODEBLOCKPLACEHOLDERx${idx}xENDx`;
      codeBlockPlaceholders.push({ token, lang, code });
      return token;
    });

    // 2. Extract inline code before URLs/markdown/hashtags
    const inlineCodePlaceholders = [];
    processed = processed.replace(/`([^`\n]+)`/g, (_, code) => {
      const idx = inlineCodePlaceholders.length;
      const token = `xINLINECODEPLACEHOLDERx${idx}xENDx`;
      inlineCodePlaceholders.push({ token, code });
      return token;
    });

    // 3. Extract URLs before escaping/markdown/hashtags so #anchors & @handles in URLs aren't broken
    const urlPlaceholders = [];
    processed = processed.replace(/https?:\/\/[^\s<>"{}|\\^`\[\]]+/g, (url) => {
      const idx = urlPlaceholders.length;
      const token = `xURLPLACEHOLDERx${idx}xENDx`;
      urlPlaceholders.push({ token, url });
      return token;
    });

    // 4. Escape HTML on remaining prose
    processed = escapeHtml(processed);

    // 5. Inline markdown formatting + hashtags/mentions on prose only
    processed = processed.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
    processed = processed.replace(/__(.*?)__/g, '<strong>$1</strong>');
    processed = processed.replace(/\*(.*?)\*/g, '<em>$1</em>');
    processed = processed.replace(/(?<![a-zA-Z0-9])_(.*?)_(?![a-zA-Z0-9])/g, '<em>$1</em>');
    processed = processed.replace(/(^|[^\w&])#(\w+)/g, '$1<span class="hashtag">#$2</span>');
    processed = processed.replace(/(^|[^\w])@(\w+)/g, '$1<span class="mention">@$2</span>');

    // 6. Restore placeholders using function replacers so $&/$$/$' in code or URLs are literal
    inlineCodePlaceholders.forEach(({ token, code }) => {
      const html = `<code>${escapeHtml(code)}</code>`;
      processed = processed.replace(token, () => html);
    });

    codeBlockPlaceholders.forEach(({ token, lang, code }) => {
      const langClass = lang ? ` language-${escapeHtml(lang)}` : '';
      const html = `<pre class="code-block${langClass}"><code>${escapeHtml(code.trim())}</code></pre>`;
      processed = processed.replace(token, () => html);
    });

    urlPlaceholders.forEach(({ token, url }) => {
      const metadata = previewMap[url] || null;
      const html = renderLinkPreview(url, metadata);
      processed = processed.replace(token, () => html);
    });

    return processed;
  }

  window.InteractionsCommon = {
    API_BASE,
    SharedAPI,
    STORAGE_KEYS,
    getAuthState,
    isLoggedIn,
    setAuthState,
    clearAuthState,
    syncAuthFromServer,
    handleAuthCallback,
    getLoginUrl,
    formatTimeAgo,
    getInitials,
    escapeHtml,
    safeUrl,
    safeAvatarUrl,
    getYouTubeVideoId,
    getTwitterTweetId,
    processContent,
    renderGitHubLoginButton,
    renderAvatar,
    renderAvatarContent,
    renderLikeButton,
    renderDeleteButton,
    getAuthHeaders,
    fetchWithAuth,
    loadTwitterWidgets
  };
})();
