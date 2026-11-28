/**
 * menu.js
 * site-structure.json を読み込み、ハンバーガーメニューを生成する
 * HTML側ではこのJSを読み込むだけでメニューが完成する
 */

(function () {
  const STRUCTURE_URL = 'data/site-structure.json';

  /**
   * メニューHTMLを生成
   */
  function buildMenuHTML(structure) {
    const items = structure.items || [];
    let navItems = '';

    items.forEach((item) => {
      const icon = getIconSVG(item.icon);
      navItems += `
        <a href="${item.href}" class="menu-item" data-href="${item.href}">
          <span class="menu-icon">${icon}</span>
          <span class="menu-label">
            <span class="menu-title">${item.label}</span>
            ${item.description ? `<span class="menu-desc">${item.description}</span>` : ''}
          </span>
        </a>
      `;
    });

    return `
      <button id="hamburger-btn" class="hamburger-btn" aria-label="メニューを開く" aria-expanded="false">
        <span class="hamburger-line"></span>
        <span class="hamburger-line"></span>
        <span class="hamburger-line"></span>
      </button>

      <div id="menu-overlay" class="menu-overlay"></div>

      <nav id="side-menu" class="side-menu" aria-hidden="true">
        <div class="menu-header">
          <h2 class="menu-site-title">${structure.title || 'ツール統合サイト'}</h2>
          <button id="menu-close-btn" class="menu-close-btn" aria-label="メニューを閉じる">&times;</button>
        </div>
        <div class="menu-user">
          <span class="user-label">現在のユーザー</span>
          <span id="current-username" class="user-name">読み込み中...</span>
        </div>
        <div class="menu-items">
          ${navItems}
        </div>
        <div class="menu-footer">
          <small>WebRTC Tools &copy; secret_tools</small>
        </div>
      </nav>
    `;
  }

  /**
   * シンプルなSVGアイコン
   */
  function getIconSVG(name) {
    const icons = {
      home: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>`,
      chat: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>`,
      folder: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>`,
      video: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="23 7 16 12 23 17 23 7"/><rect x="1" y="5" width="15" height="14" rx="2" ry="2"/></svg>`
    };
    return icons[name] || icons.home;
  }

  /**
   * 現在ページをハイライト
   */
  function highlightCurrentPage() {
    const current = window.location.pathname.split('/').pop() || 'index.html';
    document.querySelectorAll('.menu-item').forEach((el) => {
      if (el.dataset.href === current || (current === '' && el.dataset.href === 'index.html')) {
        el.classList.add('active');
      }
    });
  }

  /**
   * メニュー開閉
   */
  function setupToggle() {
    const btn = document.getElementById('hamburger-btn');
    const menu = document.getElementById('side-menu');
    const overlay = document.getElementById('menu-overlay');
    const closeBtn = document.getElementById('menu-close-btn');

    function openMenu() {
      menu.classList.add('open');
      overlay.classList.add('open');
      btn.setAttribute('aria-expanded', 'true');
      menu.setAttribute('aria-hidden', 'false');
      document.body.style.overflow = 'hidden';
    }

    function closeMenu() {
      menu.classList.remove('open');
      overlay.classList.remove('open');
      btn.setAttribute('aria-expanded', 'false');
      menu.setAttribute('aria-hidden', 'true');
      document.body.style.overflow = '';
    }

    btn.addEventListener('click', openMenu);
    closeBtn.addEventListener('click', closeMenu);
    overlay.addEventListener('click', closeMenu);

    // ESCで閉じる
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && menu.classList.contains('open')) {
        closeMenu();
      }
    });
  }

  /**
   * 初期化
   */
  async function initMenu() {
    try {
      const res = await fetch(STRUCTURE_URL);
      if (!res.ok) throw new Error('structure load failed');
      const structure = await res.json();

      // メニューコンテナを挿入
      const container = document.createElement('div');
      container.id = 'menu-root';
      container.innerHTML = buildMenuHTML(structure);
      document.body.prepend(container);

      setupToggle();
      highlightCurrentPage();

      // common.js の updateUserDisplay が後で呼ばれる想定
      // 念のため少し待って再取得
      setTimeout(() => {
        if (typeof updateUserDisplay === 'function') {
          updateUserDisplay();
        }
      }, 300);
    } catch (err) {
      console.error('Menu init error:', err);
    }
  }

  // DOM準備完了後に実行
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initMenu);
  } else {
    initMenu();
  }
})();
