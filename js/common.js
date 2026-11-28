/**
 * common.js
 * 共通処理: IndexedDBによるユーザー名管理 + ユーティリティ
 */

const DB_NAME = 'ToolSiteDB';
const DB_VERSION = 1;
const STORE_NAME = 'user';

/**
 * IndexedDBを開く
 */
function openDB() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event) => {
      const db = event.target.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };

    request.onsuccess = (event) => resolve(event.target.result);
    request.onerror = (event) => reject(event.target.error);
  });
}

/**
 * ユーザー名を取得
 */
async function getUsername() {
  try {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const request = store.get('current');

      request.onsuccess = () => {
        const data = request.result;
        resolve(data ? data.username : null);
      };
      request.onerror = () => reject(request.error);
    });
  } catch (e) {
    console.error('getUsername error:', e);
    return null;
  }
}

/**
 * ユーザー名を保存
 */
async function setUsername(username) {
  try {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const request = store.put({ id: 'current', username: username.trim() });

      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  } catch (e) {
    console.error('setUsername error:', e);
    throw e;
  }
}

/**
 * ユーザー名登録モーダルを表示し、登録完了まで待つ
 * すでに登録済みなら何もしない
 */
async function ensureUsername() {
  const existing = await getUsername();
  if (existing) {
    return existing;
  }

  return new Promise((resolve) => {
    // オーバーレイ作成
    const overlay = document.createElement('div');
    overlay.id = 'username-overlay';
    overlay.style.cssText = `
      position: fixed;
      inset: 0;
      background: rgba(0, 0, 0, 0.75);
      display: flex;
      align-items: center;
      justify-content: center;
      z-index: 10000;
      backdrop-filter: blur(4px);
    `;

    const modal = document.createElement('div');
    modal.style.cssText = `
      background: #1e1e2e;
      color: #cdd6f4;
      padding: 2rem;
      border-radius: 16px;
      width: min(90vw, 400px);
      box-shadow: 0 20px 40px rgba(0,0,0,0.4);
      border: 1px solid #313244;
      font-family: system-ui, -apple-system, sans-serif;
    `;

    modal.innerHTML = `
      <h2 style="margin: 0 0 0.5rem; font-size: 1.4rem; color: #89b4fa;">ユーザー名登録</h2>
      <p style="margin: 0 0 1.25rem; font-size: 0.95rem; color: #a6adc8;">
        このサイトを利用するにはユーザー名が必要です。<br>
        一度登録すると、このブラウザでは自動で認識されます。
      </p>
      <input type="text" id="username-input" placeholder="表示名を入力..." maxlength="32"
        style="
          width: 100%;
          padding: 0.75rem 1rem;
          border-radius: 8px;
          border: 1px solid #45475a;
          background: #181825;
          color: #cdd6f4;
          font-size: 1rem;
          outline: none;
          box-sizing: border-box;
          margin-bottom: 1rem;
        ">
      <button id="username-submit" style="
        width: 100%;
        padding: 0.8rem;
        border: none;
        border-radius: 8px;
        background: #89b4fa;
        color: #1e1e2e;
        font-weight: 600;
        font-size: 1rem;
        cursor: pointer;
        transition: background 0.2s;
      ">登録して入場</button>
      <p id="username-error" style="color: #f38ba8; font-size: 0.85rem; margin: 0.75rem 0 0; display: none;"></p>
    `;

    overlay.appendChild(modal);
    document.body.appendChild(overlay);

    const input = modal.querySelector('#username-input');
    const submit = modal.querySelector('#username-submit');
    const errorEl = modal.querySelector('#username-error');

    input.focus();

    const submitHandler = async () => {
      const name = input.value.trim();
      if (!name) {
        errorEl.textContent = 'ユーザー名を入力してください';
        errorEl.style.display = 'block';
        return;
      }
      if (name.length < 2) {
        errorEl.textContent = '2文字以上で入力してください';
        errorEl.style.display = 'block';
        return;
      }

      try {
        await setUsername(name);
        overlay.remove();
        resolve(name);
      } catch (e) {
        errorEl.textContent = '保存に失敗しました。もう一度お試しください。';
        errorEl.style.display = 'block';
      }
    };

    submit.addEventListener('click', submitHandler);
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') submitHandler();
    });
  });
}

/**
 * 現在のユーザー名を表示するヘッダー要素を更新
 */
async function updateUserDisplay() {
  const name = await getUsername();
  const el = document.getElementById('current-username');
  if (el && name) {
    el.textContent = name;
  }
}

/**
 * ランダムなルーム名を生成 (8文字)
 */
function generateRandomRoomId(length = 8) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  let result = '';
  for (let i = 0; i < length; i++) {
    result += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return result;
}

/**
 * ページ初期化時に呼ぶ共通処理
 */
async function initCommon() {
  await ensureUsername();
  await updateUserDisplay();
}

// ページ読み込み完了後に自動実行
document.addEventListener('DOMContentLoaded', () => {
  initCommon();
});
