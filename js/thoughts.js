// Thoughts - Twitter-like feed functionality with emoji picker, reply likes, and owner notifications
(function() {
  if (typeof InteractionsCommon === 'undefined') {
    console.error('InteractionsCommon not loaded');
    return;
  }

  const {
    API_BASE, getAuthState, clearAuthState, formatTimeAgo,
    getInitials, escapeHtml, safeUrl, safeAvatarUrl, processContent, loadTwitterWidgets
  } = InteractionsCommon;
  const { showToast, showModal, closeModal, showLoading } = window.ThoughtsUI;
  const cssEscape = (v) => (window.CSS && typeof window.CSS.escape === 'function')
    ? window.CSS.escape(String(v))
    : String(v).replace(/["\\]/g, '\\$&');
  const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/gif', 'image/webp']);

  const GITHUB_ICON = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 0C5.37 0 0 5.37 0 12c0 5.31 3.435 9.795 8.205 11.385.6.105.825-.255.825-.57 0-.285-.015-1.23-.015-2.235-3.015.555-3.795-.735-4.035-1.41-.135-.345-.72-1.41-1.23-1.695-.42-.225-1.02-.78-.015-.795.945-.015 1.62.87 1.845 1.23 1.08 1.815 2.805 1.305 3.495.99.105-.78.42-1.305.765-1.605-2.67-.3-5.46-1.335-5.46-5.925 0-1.305.465-2.385 1.23-3.225-.12-.3-.54-1.53.12-3.18 0 0 1.005-.315 3.3 1.23.96-.27 1.98-.405 3-.405s2.04.135 3 .405c2.295-1.56 3.3-1.23 3.3-1.23.66 1.65.24 2.88.12 3.18.765.84 1.23 1.905 1.23 3.225 0 4.605-2.805 5.625-5.475 5.925.435.375.81 1.095.81 2.22 0 1.605-.015 2.895-.015 3.3 0 .315.225.69.825.57A12.02 12.02 0 0024 12c0-6.63-5.37-12-12-12z"/></svg>';
  const SMILE_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M8 14s1.5 2 4 2 4-2 4-2"/><line x1="9" y1="9" x2="9.01" y2="9"/><line x1="15" y1="9" x2="15.01" y2="9"/></svg>';
  const TRASH_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>';
  const HEART_PATH = 'M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z';

  function avatarInner(user) {
    const clean = safeAvatarUrl(user && user.avatar);
    if (clean) {
      return `<img src="${escapeHtml(clean)}" alt="${escapeHtml(user.name || 'You')}">`;
    }
    return GITHUB_ICON;
  }

  function renderPersonAvatar(avatarUrl, name) {
    const clean = safeAvatarUrl(avatarUrl);
    if (clean) {
      return `<img src="${escapeHtml(clean)}" alt="${escapeHtml(name || 'User')}">`;
    }
    return escapeHtml(getInitials(name));
  }

  const API = {
    getPosts: (page, limit) => `${API_BASE}/get_posts?page=${page}&limit=${limit}`,
    submit: `${API_BASE}/submit`,
    like: `${API_BASE}/like`,
    comment: `${API_BASE}/comment`,
    commentLike: `${API_BASE}/comment/like`,
    githubLogin: `${API_BASE}/auth/github`,
    deletePost: (id) => `${API_BASE}/post/${id}`,
    deleteComment: (id) => `${API_BASE}/comment/${id}`,
    editPost: (id) => `${API_BASE}/post/${id}`,
    postComments: (id) => `${API_BASE}/post/${id}/comments`,
    notifications: `${API_BASE}/notifications`,
    notificationsRead: `${API_BASE}/notifications/read`,
    vapidKey: `${API_BASE}/push/vapid_public_key`,
    pushSubscribe: `${API_BASE}/push/subscribe`,
    pushStatus: `${API_BASE}/push/status`,
    pushUnsubscribe: `${API_BASE}/push/unsubscribe`,
  };

  // State
  let posts = [];
  let authToken = null;
  let isOwner = false;
  let currentUser = null;
  let selectedImages = [];
  let currentPage = 1;
  let hasMore = false;
  let isLoadingMore = false;
  let totalPosts = 0;
  let handledInitialHash = false;
  let infiniteScrollObserver = null;
  const openCommentPostIds = new Set();
  const pendingPostLikes = new Set();
  const pendingCommentLikes = new Set();

  // DOM Elements
  const feed = document.getElementById('thoughts-feed');
  const composeBox = document.getElementById('compose-box');
  const composeAvatar = document.getElementById('compose-avatar');
  const composeTextarea = document.getElementById('compose-text');
  const composeEmojiBtn = document.getElementById('compose-emoji-btn');
  const composeSubmit = document.getElementById('compose-submit');
  const imageInput = document.getElementById('image-input');
  const imagePreviewContainer = document.getElementById('image-preview-container');
  const lightbox = document.getElementById('image-lightbox');
  const lightboxImg = document.getElementById('lightbox-img');
  const loginBtn = document.getElementById('github-login-btn');

  // Owner notifications DOM
  const notifyWrap = document.getElementById('owner-notify-wrap');
  const notifyBtn = document.getElementById('owner-notify-btn');
  const notifyBadge = document.getElementById('owner-notify-badge');
  const notifyPopover = document.getElementById('owner-notify-popover');
  const notifyList = document.getElementById('owner-notify-list');
  const markAllReadBtn = document.getElementById('mark-all-read-btn');
  const pushToggleBtn = document.getElementById('push-toggle-btn');
  const pushToggleStatus = document.getElementById('push-toggle-status');
  let ownerNotifications = [];
  let ownerPushActive = false;
  let ownerHnActive = false;

  document.addEventListener('DOMContentLoaded', init);

  async function init() {
    const authRes = handleAuthCallback();
    setupEventListeners();
    if (authRes && authRes.pendingAuthSync) {
      await authRes.promise;
      applyLocalAuth();
    }
    updateAuthUI();
    loadPosts();
    if (authToken && isOwner) {
      initOwnerNotifications();
    }
    window.addEventListener('auth-state-changed', (e) => {
      if (!e.detail || !e.detail.changed) return;
      const wasAuth = !!authToken, wasOwner = !!isOwner;
      applyLocalAuth();
      updateAuthUI();
      if (!!authToken !== wasAuth) loadPosts();
      if (authToken && isOwner && !wasOwner) initOwnerNotifications();
    });
  }

  function applyLocalAuth() {
    const authState = getAuthState();
    authToken = InteractionsCommon.isLoggedIn();
    isOwner = authState.isOwner;
    currentUser = authState.user;
  }

  function handleAuthCallback() {
    const result = InteractionsCommon.handleAuthCallback();
    if (result && result.error) {
      showToast(result.error, 'error');
    }
    applyLocalAuth();
    return result;
  }

  function updateAuthUI() {
    const isAuthenticated = !!authToken;
    if (composeBox) composeBox.classList.toggle('hidden', !isAuthenticated || !isOwner);
    if (loginBtn) loginBtn.classList.toggle('hidden', isAuthenticated);
    if (composeAvatar) composeAvatar.innerHTML = avatarInner(currentUser);
    if (notifyWrap) notifyWrap.classList.toggle('hidden', !isAuthenticated || !isOwner);
  }

  function loginWithGitHub() {
    window.location.href = API.githubLogin;
  }

  function disconnectInfiniteScroll() {
    if (infiniteScrollObserver) {
      infiniteScrollObserver.disconnect();
      infiniteScrollObserver = null;
    }
  }

  function logout() {
    disconnectInfiniteScroll();
    clearAuthState();
    authToken = null;
    isOwner = false;
    currentUser = null;
    currentPage = 1;
    hasMore = false;
    isLoadingMore = false;
    posts = [];
    openCommentPostIds.clear();
    updateAuthUI();
    loadPosts();
  }

  function autoResizeTextarea(textarea) {
    if (!textarea) return;
    textarea.style.height = 'auto';
    const maxHeight = parseInt(getComputedStyle(textarea).maxHeight, 10) || 400;
    textarea.style.height = Math.min(textarea.scrollHeight, maxHeight) + 'px';
  }

  function setupEventListeners() {
    loginBtn?.addEventListener('click', loginWithGitHub);
    composeSubmit?.addEventListener('click', submitPost);

    composeEmojiBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      window.EmojiPicker?.toggle(composeEmojiBtn, composeTextarea);
    });

    if (composeTextarea) {
      composeTextarea.addEventListener('input', () => {
        updateSubmitButton();
        autoResizeTextarea(composeTextarea);
      });
      composeTextarea.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
          e.preventDefault();
          if (!composeSubmit.disabled) submitPost();
        }
      });
      composeTextarea.addEventListener('paste', handlePaste);
    }

    imageInput?.addEventListener('change', handleImageSelect);

    // Delegated click & keydown handlers on #thoughts-feed (no inline onclick, no duplicate listeners)
    if (feed) {
      feed.addEventListener('click', (e) => {
        const postImg = e.target.closest('.post-image');
        if (postImg && postImg.dataset.src) {
          openLightbox(postImg.dataset.src);
          return;
        }
        const likeBtn = e.target.closest('.like-btn');
        if (likeBtn) { handleLike(likeBtn.dataset.postId); return; }

        const commentBtn = e.target.closest('.comment-btn');
        if (commentBtn) { toggleComments(commentBtn.dataset.postId); return; }

        const shareBtn = e.target.closest('.share-btn');
        if (shareBtn) { handleShare(shareBtn.dataset.postId); return; }

        const editBtn = e.target.closest('.post-edit-btn');
        if (editBtn) { handleEditPost(editBtn.dataset.postId); return; }

        const delPostBtn = e.target.closest('.post-delete-btn');
        if (delPostBtn) { handleDeletePost(delPostBtn.dataset.postId); return; }

        const commentLikeBtn = e.target.closest('.comment-like-btn');
        if (commentLikeBtn) {
          handleCommentLike(commentLikeBtn.dataset.commentId, commentLikeBtn.dataset.postId);
          return;
        }

        const delCommentBtn = e.target.closest('.comment-delete-btn');
        if (delCommentBtn) {
          handleDeleteComment(delCommentBtn.dataset.commentId, delCommentBtn.dataset.postId);
          return;
        }

        const commentEmojiBtn = e.target.closest('.comment-emoji-btn');
        if (commentEmojiBtn) {
          e.stopPropagation();
          const container = commentEmojiBtn.closest('.comment-input-container');
          const input = container?.querySelector('.comment-input');
          if (input) window.EmojiPicker?.toggle(commentEmojiBtn, input);
          return;
        }

        const commentSubmit = e.target.closest('.comment-submit');
        if (commentSubmit) { submitComment(commentSubmit.dataset.postId); return; }

        const showAllBtn = e.target.closest('.show-all-comments-btn');
        if (showAllBtn) { loadAllComments(showAllBtn.dataset.postId, showAllBtn); return; }

        const retryBtn = e.target.closest('.feed-retry-btn');
        if (retryBtn) { loadNextPage(); }
      });

      feed.addEventListener('keydown', (e) => {
        const input = e.target.closest('.comment-input');
        if (input && e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault();
          submitComment(input.dataset.postId);
        }
      });
    }

    if (lightbox) {
      lightbox.addEventListener('click', (e) => {
        if (e.target === lightbox || e.target.classList.contains('image-lightbox-close')) {
          closeLightbox();
        }
      });
    }

    // Owner notifications popover wiring
    if (notifyBtn && notifyPopover) {
      notifyBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const isOpen = !notifyPopover.classList.toggle('hidden');
        notifyBtn.setAttribute('aria-expanded', String(isOpen));
        if (isOpen) {
          loadOwnerNotifications();
          refreshPushStatus();
        }
      });
      document.addEventListener('click', (e) => {
        if (!notifyWrap?.contains(e.target)) {
          notifyPopover.classList.add('hidden');
          notifyBtn.setAttribute('aria-expanded', 'false');
        }
      });
    }
    markAllReadBtn?.addEventListener('click', () => markNotificationsRead(null));
    pushToggleBtn?.addEventListener('click', toggleOwnerPush);
    notifyList?.addEventListener('click', (e) => {
      const item = e.target.closest('.notify-item');
      if (!item) return;
      const nid = item.dataset.id;
      if (item.classList.contains('unread') && nid) {
        markNotificationsRead([nid]);
      }
      const targetUrl = item.dataset.url;
      if (targetUrl) {
        try {
          const u = new URL(targetUrl, window.location.origin);
          if (u.origin !== window.location.origin) return;
          if (u.pathname === window.location.pathname && u.hash) {
            notifyPopover?.classList.add('hidden');
            notifyBtn?.setAttribute('aria-expanded', 'false');
            scrollToHashPost(u.hash);
            return;
          }
          window.location.href = u.href;
        } catch {}
      }
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (lightbox?.classList.contains('active')) closeLightbox();
        const modalOverlay = document.getElementById('modal-overlay');
        if (modalOverlay?.classList.contains('active')) closeModal();
        if (notifyPopover && !notifyPopover.classList.contains('hidden')) {
          notifyPopover.classList.add('hidden');
          notifyBtn?.setAttribute('aria-expanded', 'false');
        }
      }
    });
  }

  // ===== LOADING & RENDERING =====

  function showFeedLoading() { showLoading(feed); }

  function showLoginRequired() {
    if (feed) feed.innerHTML = `<div class="empty-state"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M12 15v2m0 0v2m0-2h2m-2 0H10m2-6V7a4 4 0 10-8 0v4h8z"/><rect x="5" y="11" width="14" height="10" rx="2"/></svg><h3>Login to View Thoughts</h3><p>Sign in with GitHub to see posts, like, and comment.</p></div><div class="login-preview"><div class="login-preview-title">Preview of what you'll see</div><div class="preview-post"><div class="preview-avatar"></div><div class="preview-content"><div class="preview-line"></div><div class="preview-line"></div><div class="preview-line"></div></div></div></div>`;
  }

  function loadNextPage() {
    if (!hasMore || isLoadingMore || !authToken) return;
    currentPage++;
    loadPosts(true);
  }

  function observeFeedSentinel() {
    disconnectInfiniteScroll();
    if (!hasMore) return;
    const sentinel = document.getElementById('feed-sentinel');
    if (!sentinel) return;

    if (typeof IntersectionObserver !== 'undefined') {
      infiniteScrollObserver = new IntersectionObserver((entries) => {
        if (entries.some(e => e.isIntersecting)) {
          loadNextPage();
        }
      }, { rootMargin: '400px 0px' });
      infiniteScrollObserver.observe(sentinel);
    }
  }

  async function loadPosts(append = false) {
    if (!append) {
      disconnectInfiniteScroll();
      currentPage = 1;
      isLoadingMore = false;
      showFeedLoading();
    } else {
      if (isLoadingMore) return;
      isLoadingMore = true;
      const sentinel = document.getElementById('feed-sentinel');
      if (sentinel) sentinel.innerHTML = '<div class="spinner feed-sentinel-spinner"></div>';
    }
    if (!authToken) { isLoadingMore = false; showLoginRequired(); return; }

    let appendFailed = false;
    try {
      const response = await fetch(API.getPosts(currentPage, 10), { credentials: 'include' });
      if (response.status === 401 || response.status === 403) { logout(); showLoginRequired(); return; }
      if (!response.ok) throw new Error('Failed to load posts');
      const data = await response.json();
      const incoming = data.posts || [];
      hasMore = !!data.has_more;
      totalPosts = data.total;

      if (append) {
        const existingIds = new Set(posts.map(p => String(p.id)));
        const fresh = incoming.filter(p => !existingIds.has(String(p.id)));
        posts = posts.concat(fresh);

        const sentinel = document.getElementById('feed-sentinel');
        if (fresh.length > 0 && sentinel) {
          sentinel.insertAdjacentHTML('beforebegin', fresh.map(post => renderPost(post)).join(''));
          loadTwitterWidgets();
        }
        if (!hasMore) {
          disconnectInfiniteScroll();
          sentinel?.remove();
        } else if (sentinel) {
          sentinel.innerHTML = '';
        }
      } else {
        posts = incoming;
        renderPosts();
      }

      if (!handledInitialHash && window.location.hash) {
        handledInitialHash = true;
        scrollToHashPost(window.location.hash);
      }
    } catch (error) {
      console.error('Error loading posts:', error);
      if (append) {
        appendFailed = true;
        disconnectInfiniteScroll();
        currentPage = Math.max(1, currentPage - 1);
        const sentinel = document.getElementById('feed-sentinel');
        if (sentinel) {
          sentinel.innerHTML = '<button type="button" class="feed-retry-btn">Could not load older posts — tap to retry</button>';
        }
      } else {
        showError('Failed to load posts. Please try again later.');
      }
    } finally {
      isLoadingMore = false;
      if (append && hasMore && !appendFailed) {
        // Re-observe sentinel so tall viewports keep auto-loading if sentinel is still in range
        observeFeedSentinel();
      }
    }
  }

  function scrollToHashPost(hash) {
    if (!hash || !hash.startsWith('#post-')) return;
    const postId = hash.slice('#post-'.length);
    const el = document.getElementById(`post-${postId}`);
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el.classList.remove('hash-highlight');
    void el.offsetWidth;
    el.classList.add('hash-highlight');
    const commentsSection = el.querySelector('.post-comments');
    if (commentsSection && commentsSection.classList.contains('hidden')) {
      commentsSection.classList.remove('hidden');
      openCommentPostIds.add(postId);
    }
  }

  function renderCommentHTML(c, postId) {
    const cAvatar = renderPersonAvatar(c.author_avatar, c.author);
    const likes = c.likes || 0;
    const isLiked = !!c.user_liked;
    const timeLabel = c.created_at ? formatTimeAgo(new Date(c.created_at)) : 'Just now';
    const delBtn = isOwner
      ? `<button class="comment-delete-btn" type="button" data-comment-id="${escapeHtml(c.id)}" data-post-id="${escapeHtml(postId)}" title="Delete comment" aria-label="Delete comment">${TRASH_ICON}</button>`
      : '';

    return `<div class="comment" data-comment-id="${escapeHtml(c.id)}">
      <div class="comment-avatar">${cAvatar}</div>
      <div class="comment-content">
        <span class="comment-author">${escapeHtml(c.author)}</span>
        <p class="comment-text">${escapeHtml(c.text)}</p>
        <div class="comment-footer">
          <span class="comment-time">${escapeHtml(timeLabel)}</span>
          <button class="comment-like-btn ${isLiked ? 'liked' : ''}" type="button" data-comment-id="${escapeHtml(c.id)}" data-post-id="${escapeHtml(postId)}" aria-label="Like reply" title="Like reply">
            <svg viewBox="0 0 24 24" fill="${isLiked ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="${HEART_PATH}"/></svg>
            <span class="comment-like-count">${likes > 0 ? likes : ''}</span>
          </button>
        </div>
      </div>
      ${delBtn}
    </div>`;
  }

  function renderPost(post) {
    const postDate = new Date(post.created_at);
    const timeAgo = formatTimeAgo(postDate);
    const fullDate = postDate.toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
    const images = (post.images || []).map(safeUrl).filter(Boolean);
    const comments = post.comments || [];
    const likeCount = post.likes || 0;
    const commentCount = post.comment_count != null ? post.comment_count : comments.length;
    const isLiked = !!post.user_liked;
    const isOpen = openCommentPostIds.has(String(post.id));

    const avatarContent = renderPersonAvatar(post.author_avatar, post.author);
    const imageClass = images.length === 1 ? 'single' : images.length === 2 ? 'double' : images.length === 3 ? 'triple' : 'quad';
    const imagesHTML = images.length
      ? `<div class="post-images-container"><div class="post-images ${imageClass}">${images.slice(0, 4).map(img => `<img src="${escapeHtml(img)}" data-src="${escapeHtml(img)}" alt="Post image" class="post-image" loading="lazy">`).join('')}</div></div>`
      : '';

    const commentsHTML = comments.map(c => renderCommentHTML(c, post.id)).join('');
    const showAllCommentsBtn = commentCount > comments.length
      ? `<button class="show-all-comments-btn" type="button" data-post-id="${escapeHtml(post.id)}" data-comment-count="${commentCount}">Show all ${commentCount} comments</button>`
      : '';

    const ownerBtns = isOwner
      ? `<button class="post-edit-btn" type="button" data-post-id="${escapeHtml(post.id)}" title="Edit post" aria-label="Edit post"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg></button><button class="post-delete-btn" type="button" data-post-id="${escapeHtml(post.id)}" title="Delete post" aria-label="Delete post">${TRASH_ICON}</button>`
      : '';

    const userAvatar = renderPersonAvatar(currentUser?.avatar, currentUser?.name || 'You');

    return `<article id="post-${escapeHtml(post.id)}" class="post-card fade-in" data-post-id="${escapeHtml(post.id)}">
      <div class="post-header"><div class="post-avatar">${avatarContent}</div><div class="post-meta"><div class="post-author">${escapeHtml(post.author)}</div><div class="post-time" data-tooltip="${escapeHtml(fullDate)}">${escapeHtml(timeAgo)}</div></div><div style="margin-left:auto;display:flex;gap:0.25rem;">${ownerBtns}</div></div>
      <div class="post-body"><div class="post-content">${processContent(post.text, post.link_previews || [])}</div></div>
      ${imagesHTML}
      <div class="post-actions">
        <button class="post-action like-btn ${isLiked ? 'liked' : ''}" type="button" data-post-id="${escapeHtml(post.id)}" aria-label="Like post"><svg viewBox="0 0 24 24" fill="${isLiked ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="${HEART_PATH}"/></svg><span class="post-action-count">${likeCount > 0 ? likeCount : ''}</span></button>
        <button class="post-action comment-btn" type="button" data-post-id="${escapeHtml(post.id)}" aria-label="Toggle comments"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg><span class="post-action-count">${commentCount > 0 ? commentCount : ''}</span></button>
        <button class="post-action share-btn" type="button" data-post-id="${escapeHtml(post.id)}" title="Share" aria-label="Share post"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/></svg></button>
      </div>
      <div class="post-comments ${isOpen ? '' : 'hidden'}" data-post-id="${escapeHtml(post.id)}">${commentsHTML}${showAllCommentsBtn}<div class="comment-input-container"><div class="comment-input-avatar">${userAvatar}</div><input type="text" class="comment-input" placeholder="Write a comment..." data-post-id="${escapeHtml(post.id)}"><button class="comment-emoji-btn" type="button" title="Add emoji" aria-label="Add emoji">${SMILE_ICON}</button><button class="comment-submit" type="button" data-post-id="${escapeHtml(post.id)}">Post</button></div></div>
    </article>`;
  }

  function renderPosts() {
    if (!feed) return;
    disconnectInfiniteScroll();
    if (posts.length === 0) {
      feed.innerHTML = `<div class="empty-state"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z"/></svg><h3>No thoughts yet</h3><p>Check back later for updates.</p></div>`;
      return;
    }
    let html = posts.map(post => renderPost(post)).join('');
    if (hasMore) {
      html += `<div id="feed-sentinel" class="feed-sentinel" aria-live="polite"></div>`;
    }
    feed.innerHTML = html;
    loadTwitterWidgets();
    observeFeedSentinel();
  }

  async function loadAllComments(postId, btn) {
    btn.textContent = 'Loading...';
    btn.disabled = true;
    try {
      const response = await fetch(API.postComments(postId), { credentials: 'include' });
      if (!response.ok) throw new Error('Failed to load comments');
      const allComments = await response.json();

      const post = posts.find(p => String(p.id) === String(postId));
      if (post) {
        post.comments = allComments;
        post.comment_count = allComments.length;
      }

      const commentsContainer = document.querySelector(`.post-comments[data-post-id="${cssEscape(postId)}"]`);
      if (commentsContainer) {
        const inputContainer = commentsContainer.querySelector('.comment-input-container');
        commentsContainer.innerHTML = allComments.map(c => renderCommentHTML(c, postId)).join('');
        if (inputContainer) commentsContainer.appendChild(inputContainer);
      }
    } catch (error) {
      console.error('Error loading comments:', error);
      showToast('Failed to load comments.', 'error');
      btn.textContent = 'Retry';
      btn.disabled = false;
    }
  }

  async function handleShare(postId) {
    const url = `${window.location.origin}${window.location.pathname}#post-${postId}`;
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = url;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }
    showToast('Link copied to clipboard!', 'success');
  }

  function handleEditPost(postId) {
    const post = posts.find(p => String(p.id) === String(postId));
    if (!post) return;
    const postCard = document.querySelector(`.post-card[data-post-id="${cssEscape(postId)}"]`);
    const contentEl = postCard?.querySelector('.post-content');
    if (!contentEl) return;
    // Prevent opening duplicate inline editors
    if (postCard.querySelector('.inline-edit-textarea')) return;

    const originalText = post.text;
    const textarea = document.createElement('textarea');
    textarea.className = 'inline-edit-textarea';
    textarea.value = originalText;

    const actionsDiv = document.createElement('div');
    actionsDiv.className = 'inline-edit-actions';
    actionsDiv.innerHTML = `<button class="compose-option inline-edit-emoji" type="button" title="Add emoji" aria-label="Add emoji">${SMILE_ICON}</button><div style="display:flex;gap:0.5rem;"><button class="inline-edit-cancel" type="button">Cancel</button><button class="inline-edit-save" type="button">Save</button></div>`;

    contentEl.style.display = 'none';
    contentEl.parentNode.insertBefore(textarea, contentEl.nextSibling);
    contentEl.parentNode.insertBefore(actionsDiv, textarea.nextSibling);

    autoResizeTextarea(textarea);
    textarea.focus();
    textarea.setSelectionRange(textarea.value.length, textarea.value.length);

    textarea.addEventListener('input', () => autoResizeTextarea(textarea));
    const editEmojiBtn = actionsDiv.querySelector('.inline-edit-emoji');
    editEmojiBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      window.EmojiPicker?.toggle(editEmojiBtn, textarea);
    });

    const restore = () => {
      window.EmojiPicker?.close();
      textarea.remove();
      actionsDiv.remove();
      contentEl.style.display = '';
    };

    actionsDiv.querySelector('.inline-edit-cancel').addEventListener('click', restore);
    actionsDiv.querySelector('.inline-edit-save').addEventListener('click', async () => {
      const newText = textarea.value.trim();
      const hasImages = post.images && post.images.length > 0;
      if (!newText && !hasImages) { showToast('Post cannot be empty', 'error'); return; }
      if (newText === originalText) { restore(); return; }

      const saveBtn = actionsDiv.querySelector('.inline-edit-save');
      saveBtn.disabled = true;
      saveBtn.textContent = 'Saving...';

      try {
        const response = await fetch(API.editPost(postId), {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: newText }),
          credentials: 'include'
        });
        if (!response.ok) throw new Error('Failed to edit post');
        const updatedPost = await response.json();
        post.text = updatedPost.text;
        post.link_previews = updatedPost.link_previews || [];
        contentEl.innerHTML = processContent(post.text, post.link_previews);
        restore();
        loadTwitterWidgets();
        showToast('Post updated successfully!', 'success');
      } catch (error) {
        console.error('Error editing post:', error);
        showToast('Failed to edit post. Please try again.', 'error');
        saveBtn.disabled = false;
        saveBtn.textContent = 'Save';
      }
    });

    textarea.addEventListener('keydown', e => {
      if (e.key === 'Escape') restore();
      else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        actionsDiv.querySelector('.inline-edit-save').click();
      }
    });
  }

  async function handleLike(postId) {
    if (pendingPostLikes.has(postId)) return;
    const btn = document.querySelector(`.like-btn[data-post-id="${cssEscape(postId)}"]`);
    if (!btn) return;
    pendingPostLikes.add(postId);

    const countSpan = btn.querySelector('.post-action-count');
    const svg = btn.querySelector('svg');
    const wasLiked = btn.classList.contains('liked');
    const currentCount = parseInt(countSpan.textContent, 10) || 0;
    const optimisticCount = Math.max(0, wasLiked ? currentCount - 1 : currentCount + 1);

    btn.classList.toggle('liked', !wasLiked);
    svg.setAttribute('fill', !wasLiked ? 'currentColor' : 'none');
    countSpan.textContent = optimisticCount > 0 ? String(optimisticCount) : '';

    try {
      const response = await fetch(API.like, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ post_id: postId, unlike: wasLiked }),
        credentials: 'include'
      });
      if (response.status === 401 || response.status === 403) { logout(); showLoginRequired(); return; }
      if (!response.ok) throw new Error('Failed to like post');

      const data = await response.json();
      const post = posts.find(p => String(p.id) === String(postId));
      if (post) { post.likes = data.likes; post.user_liked = data.user_liked; }
      countSpan.textContent = data.likes > 0 ? String(data.likes) : '';
      btn.classList.toggle('liked', data.user_liked);
      svg.setAttribute('fill', data.user_liked ? 'currentColor' : 'none');
    } catch (error) {
      console.error('Error liking post:', error);
      btn.classList.toggle('liked', wasLiked);
      svg.setAttribute('fill', wasLiked ? 'currentColor' : 'none');
      countSpan.textContent = currentCount > 0 ? String(currentCount) : '';
    } finally {
      pendingPostLikes.delete(postId);
    }
  }

  async function handleCommentLike(commentId, postId) {
    if (pendingCommentLikes.has(commentId)) return;
    const btn = document.querySelector(`.comment-like-btn[data-comment-id="${cssEscape(commentId)}"]`);
    if (!btn) return;
    pendingCommentLikes.add(commentId);

    const countSpan = btn.querySelector('.comment-like-count');
    const svg = btn.querySelector('svg');
    const wasLiked = btn.classList.contains('liked');
    const currentCount = parseInt(countSpan.textContent, 10) || 0;
    const optimisticCount = Math.max(0, wasLiked ? currentCount - 1 : currentCount + 1);

    btn.classList.toggle('liked', !wasLiked);
    svg.setAttribute('fill', !wasLiked ? 'currentColor' : 'none');
    countSpan.textContent = optimisticCount > 0 ? String(optimisticCount) : '';

    try {
      const response = await fetch(API.commentLike, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ comment_id: commentId, unlike: wasLiked }),
        credentials: 'include'
      });
      if (response.status === 401 || response.status === 403) { logout(); showLoginRequired(); return; }
      if (!response.ok) throw new Error('Failed to like comment');

      const data = await response.json();
      const post = posts.find(p => String(p.id) === String(postId));
      const comment = post?.comments?.find(c => String(c.id) === String(commentId));
      if (comment) { comment.likes = data.likes; comment.user_liked = data.user_liked; }
      countSpan.textContent = data.likes > 0 ? String(data.likes) : '';
      btn.classList.toggle('liked', data.user_liked);
      svg.setAttribute('fill', data.user_liked ? 'currentColor' : 'none');
    } catch (error) {
      console.error('Error liking comment:', error);
      btn.classList.toggle('liked', wasLiked);
      svg.setAttribute('fill', wasLiked ? 'currentColor' : 'none');
      countSpan.textContent = currentCount > 0 ? String(currentCount) : '';
    } finally {
      pendingCommentLikes.delete(commentId);
    }
  }

  function toggleComments(postId) {
    const section = document.querySelector(`.post-comments[data-post-id="${cssEscape(postId)}"]`);
    if (!section) return;
    const nowHidden = section.classList.toggle('hidden');
    if (nowHidden) {
      openCommentPostIds.delete(String(postId));
    } else {
      openCommentPostIds.add(String(postId));
      section.querySelector('.comment-input')?.focus();
    }
  }

  async function submitComment(postId) {
    const escPostId = cssEscape(postId);
    const input = document.querySelector(`.comment-input[data-post-id="${escPostId}"]`);
    if (!input) return;
    const text = input.value.trim();
    if (!text) return;

    const wordCount = text.split(/\s+/).filter(Boolean).length;
    if (wordCount > 100) {
      showToast(`Comment too long (${wordCount} words). Maximum is 100 words.`, 'error');
      return;
    }

    const submitBtn = document.querySelector(`.comment-submit[data-post-id="${escPostId}"]`);
    if (submitBtn.disabled) return;
    submitBtn.disabled = true;
    submitBtn.textContent = 'Posting...';

    try {
      const response = await fetch(API.comment, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ post_id: postId, text }),
        credentials: 'include'
      });
      if (response.status === 401 || response.status === 403) { logout(); showLoginRequired(); return; }
      if (!response.ok) throw new Error('Failed to post comment');

      const newComment = await response.json();
      const post = posts.find(p => String(p.id) === String(postId));
      if (post) {
        post.comments = post.comments || [];
        post.comments.push(newComment);
        post.comment_count = (post.comment_count || 0) + 1;
      }

      const commentsSection = document.querySelector(`.post-comments[data-post-id="${escPostId}"]`);
      const inputContainer = commentsSection?.querySelector('.comment-input-container');
      if (inputContainer) {
        inputContainer.insertAdjacentHTML('beforebegin', renderCommentHTML(newComment, postId));
      }

      input.value = '';
      const countSpan = document.querySelector(`.comment-btn[data-post-id="${escPostId}"] .post-action-count`);
      if (countSpan) countSpan.textContent = String((parseInt(countSpan.textContent, 10) || 0) + 1);
      showToast('Comment posted!', 'success');
    } catch (error) {
      console.error('Error posting comment:', error);
      showToast('Failed to post comment. Please try again.', 'error');
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = 'Post';
    }
  }

  async function handleDeletePost(postId) {
    if (!await showModal('Delete Post', 'Are you sure you want to delete this post? This action cannot be undone.', { confirmText: 'Delete', confirmClass: 'confirm' })) return;

    try {
      const response = await fetch(API.deletePost(postId), { method: 'DELETE', credentials: 'include' });
      if (response.status === 401 || response.status === 403) { showToast('You do not have permission to delete this post.', 'error'); return; }
      if (!response.ok) throw new Error('Failed to delete post');

      document.querySelector(`.post-card[data-post-id="${cssEscape(postId)}"]`)?.remove();
      posts = posts.filter(p => String(p.id) !== String(postId));
      openCommentPostIds.delete(String(postId));
      if (posts.length === 0) renderPosts();
      showToast('Post deleted successfully.', 'success');
    } catch (error) {
      console.error('Error deleting post:', error);
      showToast('Failed to delete post. Please try again.', 'error');
    }
  }

  async function handleDeleteComment(commentId, postId) {
    if (!await showModal('Delete Comment', 'Are you sure you want to delete this comment?', { confirmText: 'Delete', confirmClass: 'confirm' })) return;

    try {
      const response = await fetch(API.deleteComment(commentId), { method: 'DELETE', credentials: 'include' });
      if (response.status === 401 || response.status === 403) { showToast('You do not have permission to delete this comment.', 'error'); return; }
      if (!response.ok) throw new Error('Failed to delete comment');

      document.querySelector(`.comment[data-comment-id="${cssEscape(commentId)}"]`)?.remove();
      const post = posts.find(p => String(p.id) === String(postId));
      if (post) {
        post.comments = (post.comments || []).filter(c => String(c.id) !== String(commentId));
        post.comment_count = Math.max(0, (post.comment_count || 1) - 1);
      }
      const countSpan = document.querySelector(`.comment-btn[data-post-id="${cssEscape(postId)}"] .post-action-count`);
      if (countSpan) {
        const count = Math.max(0, (parseInt(countSpan.textContent, 10) || 0) - 1);
        countSpan.textContent = count > 0 ? String(count) : '';
      }
      showToast('Comment deleted.', 'success');
    } catch (error) {
      console.error('Error deleting comment:', error);
      showToast('Failed to delete comment. Please try again.', 'error');
    }
  }

  async function submitPost() {
    if (!composeTextarea || !authToken) return;
    const text = composeTextarea.value.trim();
    if (!text && selectedImages.length === 0) return;

    composeSubmit.disabled = true;
    composeSubmit.textContent = 'Posting...';

    try {
      const formData = new FormData();
      if (text) formData.append('text', text);
      selectedImages.forEach((file, i) => formData.append(`image_${i}`, file));

      const response = await fetch(API.submit, { method: 'POST', credentials: 'include', body: formData });
      if (response.status === 401) { showToast('Session expired. Please login again.', 'error'); logout(); return; }
      if (!response.ok) throw new Error('Failed to submit post');

      posts.unshift(await response.json());
      renderPosts();
      composeTextarea.value = '';
      composeTextarea.style.height = 'auto';
      selectedImages = [];
      imagePreviewContainer.innerHTML = '';
      composeSubmit.classList.add('success');
      setTimeout(() => composeSubmit.classList.remove('success'), 600);
      showToast('Posted successfully!', 'success');
    } catch (error) {
      console.error('Error submitting post:', error);
      showToast('Failed to post. Please try again.', 'error');
    } finally {
      composeSubmit.textContent = 'Post';
      updateSubmitButton();
    }
  }

  function handleImageSelect(e) { processImageFiles(Array.from(e.target.files)); e.target.value = ''; }

  function handlePaste(e) {
    const files = [...(e.clipboardData?.items || [])].filter(item => item.type.startsWith('image/')).map(item => item.getAsFile()).filter(Boolean);
    if (files.length) { e.preventDefault(); processImageFiles(files); }
  }

  function processImageFiles(files) {
    const MAX_FILE_SIZE = 20 * 1024 * 1024;
    files.slice(0, 4 - selectedImages.length).forEach(file => {
      if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
        showToast('Only JPEG, PNG, GIF, and WebP images are supported.', 'error');
        return;
      }
      if (file.size > MAX_FILE_SIZE) {
        showToast(`Image "${file.name}" is too large (${(file.size / (1024 * 1024)).toFixed(1)}MB). Maximum size is 20MB.`, 'error');
        return;
      }
      selectedImages.push(file);
      addImagePreview(file);
    });
    updateSubmitButton();
  }

  function addImagePreview(file) {
    const reader = new FileReader();
    reader.onload = e => {
      const preview = document.createElement('div');
      preview.className = 'image-preview';
      const img = document.createElement('img');
      img.src = typeof e.target.result === 'string' ? e.target.result : '';
      img.alt = 'Preview';
      const removeBtn = document.createElement('button');
      removeBtn.className = 'image-preview-remove';
      removeBtn.type = 'button';
      removeBtn.setAttribute('aria-label', 'Remove image');
      removeBtn.textContent = '\u00d7';
      removeBtn.addEventListener('click', () => {
        const idx = selectedImages.indexOf(file);
        if (idx > -1) selectedImages.splice(idx, 1);
        preview.remove();
        updateSubmitButton();
      });
      preview.appendChild(img);
      preview.appendChild(removeBtn);
      imagePreviewContainer.appendChild(preview);
    };
    reader.readAsDataURL(file);
  }

  function updateSubmitButton() {
    if (composeSubmit && composeTextarea) {
      composeSubmit.disabled = !(composeTextarea.value.trim().length > 0 || selectedImages.length > 0);
    }
  }

  function openLightbox(src) {
    const clean = safeUrl(src);
    if (lightbox && lightboxImg && clean) {
      lightboxImg.src = clean;
      lightbox.classList.add('active');
      document.body.style.overflow = 'hidden';
    }
  }

  function closeLightbox() {
    if (lightbox) {
      lightbox.classList.remove('active');
      document.body.style.overflow = '';
    }
  }

  function showError(message) {
    if (feed) feed.innerHTML = `<div class="empty-state"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg><h3>Something went wrong</h3><p>${escapeHtml(message)}</p></div>`;
  }

  // ===== OWNER NOTIFICATIONS & WEB PUSH =====

  function urlBase64ToUint8Array(base64String) {
    const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
    const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
    const raw = atob(base64);
    const output = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) output[i] = raw.charCodeAt(i);
    return output;
  }

  const pushSupported =
    'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

  async function getPushRegistration() {
    try { await navigator.serviceWorker.register('/sw.js'); } catch {}
    return navigator.serviceWorker.ready;
  }

  function initOwnerNotifications() {
    loadOwnerNotifications();
    refreshPushStatus();
  }

  async function loadOwnerNotifications() {
    if (!isOwner || !authToken) return;
    try {
      const resp = await fetch(API.notifications, { credentials: 'include' });
      if (!resp.ok) return;
      const data = await resp.json();
      ownerNotifications = data.notifications || [];
      updateNotifyBadge(data.unread_count || 0);
      renderOwnerNotifications();
    } catch {}
  }

  function updateNotifyBadge(count) {
    if (!notifyBadge) return;
    if (count > 0) {
      notifyBadge.textContent = count > 99 ? '99+' : String(count);
      notifyBadge.classList.remove('hidden');
    } else {
      notifyBadge.classList.add('hidden');
    }
  }

  function renderOwnerNotifications() {
    if (!notifyList) return;
    if (!ownerNotifications.length) {
      notifyList.innerHTML = '<div class="notify-empty">No activity yet.</div>';
      return;
    }
    notifyList.innerHTML = ownerNotifications.map(n => {
      const avatar = renderPersonAvatar(n.actor_avatar, n.actor);
      const time = n.created_at ? formatTimeAgo(new Date(n.created_at)) : '';
      return `<button type="button" class="notify-item ${n.is_read ? '' : 'unread'}" data-id="${escapeHtml(n.id)}" data-url="${escapeHtml(n.url || '')}">
        <span class="notify-item-avatar">${avatar}</span>
        <span class="notify-item-body">
          <span class="notify-item-summary">${escapeHtml(n.summary)}</span>
          <span class="notify-item-time">${escapeHtml(time)}</span>
        </span>
      </button>`;
    }).join('');
  }

  async function markNotificationsRead(ids) {
    try {
      const body = ids ? { ids } : {};
      const resp = await fetch(API.notificationsRead, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(body),
      });
      if (!resp.ok) return;
      const data = await resp.json();
      updateNotifyBadge(data.unread_count || 0);
      ownerNotifications.forEach(n => {
        if (!ids || ids.includes(String(n.id))) n.is_read = true;
      });
      renderOwnerNotifications();
    } catch {}
  }

  async function refreshPushStatus() {
    if (!pushToggleBtn || !pushToggleStatus) return;
    if (!pushSupported) {
      const isIos = /iPhone|iPad|iPod/i.test(navigator.userAgent);
      pushToggleStatus.textContent = isIos
        ? 'Add this site to your iPhone Home Screen to enable Web Push.'
        : 'Web Push is not supported in this browser.';
      pushToggleBtn.disabled = true;
      pushToggleBtn.textContent = 'Unavailable';
      return;
    }
    if (Notification.permission === 'denied') {
      pushToggleStatus.textContent = 'Blocked in browser settings.';
      pushToggleBtn.disabled = true;
      pushToggleBtn.textContent = 'Blocked';
      return;
    }
    try {
      const reg = await getPushRegistration();
      const sub = await reg.pushManager.getSubscription();
      if (!sub) {
        ownerPushActive = false;
        ownerHnActive = false;
        pushToggleStatus.textContent = 'Off on this device';
        pushToggleBtn.textContent = 'Enable';
        pushToggleBtn.classList.remove('active');
        pushToggleBtn.disabled = false;
        return;
      }
      const resp = await fetch(API.pushStatus, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ endpoint: sub.endpoint }),
      });
      const st = resp.ok ? await resp.json() : { subscribed: false, topics: { hn: false, thoughts: false } };
      ownerPushActive = !!(st.subscribed && st.topics && st.topics.thoughts);
      ownerHnActive = !!(st.subscribed && st.topics && st.topics.hn);
      pushToggleStatus.textContent = ownerPushActive ? 'Active on this device' : 'Off on this device';
      pushToggleBtn.textContent = ownerPushActive ? 'Disable' : 'Enable';
      pushToggleBtn.classList.toggle('active', ownerPushActive);
      pushToggleBtn.disabled = false;
    } catch {
      pushToggleStatus.textContent = 'Could not check status';
      pushToggleBtn.disabled = false;
    }
  }

  async function toggleOwnerPush() {
    if (!pushToggleBtn || !pushSupported) return;
    pushToggleBtn.disabled = true;
    try {
      const reg = await getPushRegistration();
      if (ownerPushActive) {
        const sub = await reg.pushManager.getSubscription();
        if (sub) {
          if (ownerHnActive) {
            const resp = await fetch(API.pushSubscribe, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              credentials: 'include',
              body: JSON.stringify({
                subscription: sub.toJSON(),
                topics: { thoughts: false },
              }),
            });
            if (!resp.ok) throw new Error('Failed to update push preferences');
          } else {
            const endpoint = sub.endpoint;
            await sub.unsubscribe().catch(() => {});
            await fetch(API.pushUnsubscribe, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              credentials: 'include',
              body: JSON.stringify({ endpoint }),
            }).catch(() => {});
          }
        }
        showToast('Push alerts disabled on this device.', 'info');
      } else {
        const permission = await Notification.requestPermission();
        if (permission !== 'granted') {
          showToast('Notification permission was not granted.', 'error');
          return;
        }
        const keyResp = await fetch(API.vapidKey);
        if (!keyResp.ok) throw new Error('Could not fetch VAPID key');
        const publicKey = (await keyResp.json()).public_key || '';
        const appServerKey = urlBase64ToUint8Array(publicKey);
        if (appServerKey.length !== 65) throw new Error('Invalid VAPID key');

        let sub = await reg.pushManager.getSubscription();
        if (!sub) {
          try {
            sub = await reg.pushManager.subscribe({
              userVisibleOnly: true,
              applicationServerKey: appServerKey,
            });
          } catch {
            throw new Error('On iPhone/iPad, add this site to your Home Screen first, then enable push.');
          }
        }
        const resp = await fetch(API.pushSubscribe, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({
            subscription: sub.toJSON(),
            topics: { thoughts: true },
          }),
        });
        if (!resp.ok) throw new Error('Failed to save push subscription');
        showToast('Push alerts enabled on this device!', 'success');
      }
    } catch (err) {
      showToast(err.message || 'Could not update push notifications.', 'error');
    } finally {
      await refreshPushStatus();
    }
  }

  window.thoughts = { openLightbox, refresh: loadPosts };
})();
