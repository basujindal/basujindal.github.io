// Lightweight vanilla JS Emoji Picker (single shared popover, theme-aware)
window.EmojiPicker = (function() {
  const RECENT_KEY = 'thoughts_recent_emojis';
  const MAX_RECENT = 16;

  const CATEGORIES = [
    {
      id: 'recent',
      label: 'Recent',
      icon: '🕘',
      items: [],
    },
    {
      id: 'smileys',
      label: 'Smileys',
      icon: '😀',
      items: [
        ['😀', 'grin smile happy'], ['😂', 'joy laugh lol tears'], ['🥹', 'touched happy cry'],
        ['😊', 'blush smile warm'], ['😍', 'heart eyes love'], ['🤩', 'star struck excited'],
        ['😎', 'cool sunglasses'], ['🥳', 'party celebrate birthday'], ['🤔', 'thinking hmm'],
        ['🤨', 'raised eyebrow skeptic'], ['😏', 'smirk'], ['😮', 'wow surprised'],
        ['🤯', 'mind blown shocked'], ['😅', 'sweat nervous laugh'], ['😭', 'sob cry sad'],
        ['😤', 'huff determined'], ['😡', 'angry mad'], ['😴', 'sleep tired'],
        ['🫠', 'melting'], ['🙃', 'upside down'], ['😇', 'angel innocent'],
        ['🤓', 'nerd glasses geek'], ['🧐', 'monocle inspect'], ['🫡', 'salute respect'],
      ],
    },
    {
      id: 'gestures',
      label: 'Gestures',
      icon: '👍',
      items: [
        ['👍', 'thumbs up yes good ok'], ['👎', 'thumbs down no'], ['👏', 'clap applause bravo'],
        ['🙌', 'raised hands hooray'], ['🤝', 'handshake deal agree'], ['🙏', 'please thanks pray'],
        ['💪', 'muscle strong flex'], ['✌️', 'peace victory'], ['🤞', 'fingers crossed luck'],
        ['👋', 'wave hello bye'], ['🫶', 'heart hands love'], ['👌', 'ok perfect'],
        ['👀', 'eyes look watching'], ['🧠', 'brain smart think'], ['✍️', 'writing note'],
        ['🤷', 'shrug dunno'],
      ],
    },
    {
      id: 'reactions',
      label: 'Hearts & Reactions',
      icon: '❤️',
      items: [
        ['❤️', 'red heart love'], ['🧡', 'orange heart'], ['💛', 'yellow heart'],
        ['💚', 'green heart'], ['💙', 'blue heart'], ['💜', 'purple heart'],
        ['🖤', 'black heart'], ['🤍', 'white heart'], ['🔥', 'fire hot lit'],
        ['✨', 'sparkles magic shine'], ['💯', '100 hundred perfect'], ['🎉', 'tada party confetti'],
        ['🚀', 'rocket launch ship fast'], ['⚡', 'lightning zap fast'], ['💡', 'bulb idea'],
        ['✅', 'check done yes'], ['❌', 'cross no wrong'], ['⭐', 'star favorite'],
        ['🏆', 'trophy win award'], ['🎯', 'target bullseye goal'], ['💬', 'speech bubble chat'],
        ['❓', 'question ask'], ['❗', 'exclamation alert'], ['🔔', 'bell notify'],
      ],
    },
    {
      id: 'tech',
      label: 'Tech & Objects',
      icon: '💻',
      items: [
        ['💻', 'laptop computer code'], ['🖥️', 'desktop monitor'], ['📱', 'phone iphone mobile'],
        ['⌨️', 'keyboard type'], ['🤖', 'robot ai bot'], ['⚙️', 'gear settings'],
        ['🔧', 'wrench tool fix'], ['🧪', 'test tube lab science'], ['📊', 'chart stats graph'],
        ['📚', 'books read study'], ['📝', 'memo note write'], ['📌', 'pin pushpin'],
        ['🔗', 'link chain url'], ['📷', 'camera photo'], ['🎧', 'headphones music'],
        ['🎮', 'game controller'], ['🔒', 'lock secure'], ['🔑', 'key auth'],
      ],
    },
    {
      id: 'nature',
      label: 'Nature & Food',
      icon: '🌸',
      items: [
        ['🌸', 'sakura cherry blossom japan'], ['🌿', 'herb leaf plant'], ['🌻', 'sunflower'],
        ['🌈', 'rainbow'], ['☀️', 'sun sunny'], ['🌙', 'moon night'],
        ['⭐', 'star'], ['🌊', 'wave ocean'], ['⛰️', 'mountain hike'],
        ['☕', 'coffee cafe espresso'], ['🍵', 'matcha tea green'], ['🍜', 'ramen noodles'],
        ['🍣', 'sushi japan'], ['🍕', 'pizza'], ['🍔', 'burger'],
        ['🍰', 'cake dessert'], ['🍺', 'beer cheers'], ['🥂', 'champagne toast'],
      ],
    },
  ];

  let popover = null;
  let searchInput = null;
  let tabsEl = null;
  let gridEl = null;
  let activeCategory = 'smileys';
  let activeTarget = null;
  let activeTrigger = null;

  const KNOWN_EMOJIS = new Set();
  CATEGORIES.forEach(cat => cat.items.forEach(([em]) => KNOWN_EMOJIS.add(em)));

  function loadRecent() {
    try {
      const raw = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
      return Array.isArray(raw)
        ? raw.filter(e => typeof e === 'string' && KNOWN_EMOJIS.has(e)).slice(0, MAX_RECENT)
        : [];
    } catch {
      return [];
    }
  }

  function saveRecent(emoji) {
    if (!KNOWN_EMOJIS.has(emoji)) return;
    try {
      const list = loadRecent().filter(e => e !== emoji);
      list.unshift(emoji);
      localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, MAX_RECENT)));
    } catch {}
  }

  function insertAtCursor(input, emoji) {
    if (!input) return;
    const start = typeof input.selectionStart === 'number' ? input.selectionStart : input.value.length;
    const end = typeof input.selectionEnd === 'number' ? input.selectionEnd : input.value.length;
    const before = input.value.slice(0, start);
    const after = input.value.slice(end);
    input.value = before + emoji + after;
    const nextPos = start + emoji.length;
    input.focus();
    if (typeof input.setSelectionRange === 'function') {
      input.setSelectionRange(nextPos, nextPos);
    }
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }

  function ensureDOM() {
    if (popover) return;
    popover = document.createElement('div');
    popover.className = 'emoji-picker-popover hidden';
    popover.setAttribute('role', 'dialog');
    popover.setAttribute('aria-label', 'Emoji picker');
    popover.innerHTML = `
      <div class="emoji-picker-header">
        <input type="search" class="emoji-picker-search" placeholder="Search emoji..." aria-label="Search emoji">
      </div>
      <div class="emoji-picker-tabs" role="tablist"></div>
      <div class="emoji-picker-grid" role="listbox"></div>
    `;
    document.body.appendChild(popover);

    searchInput = popover.querySelector('.emoji-picker-search');
    tabsEl = popover.querySelector('.emoji-picker-tabs');
    gridEl = popover.querySelector('.emoji-picker-grid');

    CATEGORIES.forEach(cat => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'emoji-picker-tab';
      btn.dataset.cat = cat.id;
      btn.title = cat.label;
      btn.setAttribute('aria-label', cat.label);
      btn.textContent = cat.icon;
      tabsEl.appendChild(btn);
    });

    tabsEl.addEventListener('click', (e) => {
      const tab = e.target.closest('.emoji-picker-tab');
      if (!tab) return;
      activeCategory = tab.dataset.cat;
      searchInput.value = '';
      renderGrid();
    });

    searchInput.addEventListener('input', renderGrid);

    gridEl.addEventListener('click', (e) => {
      const btn = e.target.closest('.emoji-btn');
      if (!btn || !activeTarget) return;
      const emoji = btn.dataset.emoji;
      insertAtCursor(activeTarget, emoji);
      saveRecent(emoji);
      if (!e.shiftKey) close();
    });

    document.addEventListener('click', (e) => {
      if (!popover || popover.classList.contains('hidden')) return;
      if (popover.contains(e.target)) return;
      if (activeTrigger && activeTrigger.contains(e.target)) return;
      close();
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && popover && !popover.classList.contains('hidden')) {
        const target = activeTarget;
        close();
        target?.focus();
      }
    });
  }

  function renderGrid() {
    const query = (searchInput.value || '').trim().toLowerCase();
    tabsEl.querySelectorAll('.emoji-picker-tab').forEach(btn => {
      btn.classList.toggle('active', !query && btn.dataset.cat === activeCategory);
    });

    let emojis = [];
    if (query) {
      const seen = new Set();
      CATEGORIES.forEach(cat => {
        cat.items.forEach(([em, kw]) => {
          if (!seen.has(em) && (kw.includes(query) || em.includes(query))) {
            seen.add(em);
            emojis.push(em);
          }
        });
      });
    } else if (activeCategory === 'recent') {
      emojis = loadRecent();
    } else {
      const cat = CATEGORIES.find(c => c.id === activeCategory) || CATEGORIES[1];
      emojis = cat.items.map(([em]) => em);
    }

    gridEl.textContent = '';
    if (!emojis.length) {
      const empty = document.createElement('div');
      empty.className = 'emoji-picker-empty';
      empty.textContent = query ? 'No matching emoji' : 'No recent emoji yet';
      gridEl.appendChild(empty);
      return;
    }

    const frag = document.createDocumentFragment();
    emojis.forEach(em => {
      if (!KNOWN_EMOJIS.has(em)) return;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'emoji-btn';
      btn.dataset.emoji = em;
      btn.setAttribute('aria-label', em);
      btn.textContent = em;
      frag.appendChild(btn);
    });
    gridEl.appendChild(frag);
  }

  function positionPopover(trigger) {
    const rect = trigger.getBoundingClientRect();
    const popW = 296;
    const popH = 310;
    const margin = 8;

    let top = rect.bottom + margin;
    if (top + popH > window.innerHeight - margin) {
      top = Math.max(margin, rect.top - popH - margin);
    }
    let left = rect.left;
    if (left + popW > window.innerWidth - margin) {
      left = Math.max(margin, window.innerWidth - popW - margin);
    }

    popover.style.top = `${top + window.scrollY}px`;
    popover.style.left = `${left + window.scrollX}px`;
  }

  function toggle(triggerBtn, targetInput) {
    ensureDOM();
    if (!popover.classList.contains('hidden') && activeTrigger === triggerBtn) {
      close();
      return;
    }
    activeTrigger = triggerBtn;
    activeTarget = targetInput;
    if (activeCategory === 'recent' && loadRecent().length === 0) {
      activeCategory = 'smileys';
    }
    searchInput.value = '';
    renderGrid();
    popover.classList.remove('hidden');
    positionPopover(triggerBtn);
    searchInput.focus();
  }

  function close() {
    if (popover) popover.classList.add('hidden');
    activeTrigger = null;
    activeTarget = null;
  }

  return { toggle, close, insertAtCursor };
})();
