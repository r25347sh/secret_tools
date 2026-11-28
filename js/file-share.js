/**
 * file-share.js - P2P ファイル転送 (チャンク分割対応)
 */

const CHUNK_SIZE = 16 * 1024; // 16KB

let roomManager = null;
let myUsername = null;
let incomingFiles = new Map(); // fileId -> { name, size, chunks, received }

document.addEventListener('DOMContentLoaded', async () => {
  await new Promise((r) => setTimeout(r, 100));
  myUsername = await getUsername();

  roomManager = new RoomManager({
    onStatus: handleStatus,
    onPeerConnected: (peerId, username) => {
      appendTransferLog(`${username || peerId} が接続しました`, 'info');
    },
    onPeerDisconnected: () => {
      appendTransferLog('ピアが切断されました', 'info');
    },
    onData: handleData
  });

  await roomManager.init();

  setupRoomUI(roomManager, {
    roomNameInput: document.getElementById('room-name'),
    passwordInput: document.getElementById('room-password'),
    createBtn: document.getElementById('btn-create'),
    joinBtn: document.getElementById('btn-join'),
    statusEl: document.getElementById('room-status'),
    actionsEl: document.getElementById('room-actions')
  });

  window.onRoomReady = onRoomReady;

  const fileInput = document.getElementById('file-input');
  const sendBtn = document.getElementById('btn-send-files');

  fileInput.addEventListener('change', () => {
    sendBtn.disabled = fileInput.files.length === 0;
  });

  sendBtn.addEventListener('click', () => {
    const files = Array.from(fileInput.files);
    if (files.length === 0) return;
    files.forEach((file) => sendFile(file));
    fileInput.value = '';
    sendBtn.disabled = true;
  });

  document.getElementById('btn-leave').addEventListener('click', leaveRoom);
});

function handleStatus(type, message) {
  const el = document.getElementById('room-status');
  el.className = `room-status ${type}`;
  el.textContent = message;
}

function onRoomReady(result) {
  document.getElementById('room-panel').classList.add('hidden');
  document.getElementById('share-panel').classList.remove('hidden');

  document.getElementById('current-room-label').textContent = `ルーム: ${result.roomId}`;
  const badge = document.getElementById('role-badge');
  badge.textContent = result.isHost ? 'ホスト' : '参加者';
  badge.style.background = result.isHost
    ? 'rgba(166, 227, 161, 0.2)'
    : 'rgba(137, 180, 250, 0.2)';
  badge.style.color = result.isHost ? 'var(--success)' : 'var(--accent)';
}

function handleData(data, peerId) {
  if (!data || !data.type) return;

  switch (data.type) {
    case 'file-meta':
      startReceiving(data, peerId);
      break;
    case 'file-chunk':
      receiveChunk(data);
      break;
    case 'file-complete':
      finalizeFile(data.fileId);
      break;
  }
}

async function sendFile(file) {
  const fileId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const totalChunks = Math.ceil(file.size / CHUNK_SIZE);

  // メタ情報を先に送信
  roomManager.broadcast({
    type: 'file-meta',
    fileId,
    name: file.name,
    size: file.size,
    totalChunks,
    username: myUsername
  });

  appendTransferLog(`送信開始: ${file.name} (${formatSize(file.size)})`, 'info');

  // チャンク送信
  for (let i = 0; i < totalChunks; i++) {
    const start = i * CHUNK_SIZE;
    const end = Math.min(start + CHUNK_SIZE, file.size);
    const blob = file.slice(start, end);
    const arrayBuffer = await blob.arrayBuffer();

    // ArrayBufferをBase64に（PeerJSのJSONシリアライズ対応のため）
    const base64 = arrayBufferToBase64(arrayBuffer);

    roomManager.broadcast({
      type: 'file-chunk',
      fileId,
      index: i,
      data: base64
    });

    // 進捗表示を少し更新
    if (i % 10 === 0 || i === totalChunks - 1) {
      updateProgress(fileId, file.name, i + 1, totalChunks, true);
    }
  }

  roomManager.broadcast({
    type: 'file-complete',
    fileId
  });

  appendTransferLog(`送信完了: ${file.name}`, 'success');
}

function startReceiving(meta, peerId) {
  incomingFiles.set(meta.fileId, {
    name: meta.name,
    size: meta.size,
    totalChunks: meta.totalChunks,
    chunks: new Array(meta.totalChunks),
    received: 0,
    from: meta.username || peerId
  });

  appendTransferLog(`受信開始: ${meta.name} (from ${meta.username || peerId})`, 'info');
  updateProgress(meta.fileId, meta.name, 0, meta.totalChunks, false);
}

function receiveChunk(data) {
  const file = incomingFiles.get(data.fileId);
  if (!file) return;

  file.chunks[data.index] = base64ToArrayBuffer(data.data);
  file.received++;

  if (file.received % 5 === 0 || file.received === file.totalChunks) {
    updateProgress(data.fileId, file.name, file.received, file.totalChunks, false);
  }
}

function finalizeFile(fileId) {
  const file = incomingFiles.get(fileId);
  if (!file) return;

  // 欠けていないか確認
  if (file.received < file.totalChunks) {
    appendTransferLog(`不完全なファイル: ${file.name}`, 'error');
    incomingFiles.delete(fileId);
    return;
  }

  const blob = new Blob(file.chunks);
  const url = URL.createObjectURL(blob);

  const list = document.getElementById('received-list');
  const item = document.createElement('div');
  item.style.cssText = 'display:flex; align-items:center; justify-content:space-between; padding:0.6rem 0; border-bottom:1px solid var(--border);';
  item.innerHTML = `
    <div>
      <div style="font-weight:600;">${escapeHtml(file.name)}</div>
      <div style="font-size:0.8rem; color:var(--text-muted);">${formatSize(file.size)} / from ${escapeHtml(file.from)}</div>
    </div>
    <a href="${url}" download="${escapeHtml(file.name)}" class="btn btn-primary" style="padding:0.4rem 0.8rem; font-size:0.85rem;">ダウンロード</a>
  `;
  list.prepend(item);

  appendTransferLog(`受信完了: ${file.name}`, 'success');
  incomingFiles.delete(fileId);

  // 進捗バー削除
  const progressEl = document.getElementById(`progress-${fileId}`);
  if (progressEl) progressEl.remove();
}

function updateProgress(fileId, name, current, total, isSend) {
  let el = document.getElementById(`progress-${fileId}`);
  if (!el) {
    el = document.createElement('div');
    el.id = `progress-${fileId}`;
    el.style.cssText = 'margin:0.5rem 0; padding:0.5rem; background:var(--bg-surface); border-radius:8px; font-size:0.85rem;';
    document.getElementById('transfer-list').appendChild(el);
  }

  const pct = Math.round((current / total) * 100);
  el.innerHTML = `
    <div style="display:flex; justify-content:space-between; margin-bottom:0.3rem;">
      <span>${isSend ? '送信' : '受信'}: ${escapeHtml(name)}</span>
      <span>${pct}%</span>
    </div>
    <div style="height:6px; background:var(--border); border-radius:3px; overflow:hidden;">
      <div style="height:100%; width:${pct}%; background:var(--accent); transition:width 0.2s;"></div>
    </div>
  `;

  if (pct >= 100 && isSend) {
    setTimeout(() => el.remove(), 2000);
  }
}

function appendTransferLog(text, type) {
  // 簡易ログ（status風）
  console.log(`[${type}] ${text}`);
}

function leaveRoom() {
  if (roomManager) roomManager.destroy();
  incomingFiles.clear();
  document.getElementById('share-panel').classList.add('hidden');
  document.getElementById('room-panel').classList.remove('hidden');
  document.getElementById('transfer-list').innerHTML = '';
  document.getElementById('received-list').innerHTML = '';
  document.getElementById('room-status').className = 'room-status';
  document.getElementById('room-status').textContent = '';
}

function formatSize(bytes) {
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
  return (bytes / (1024 * 1024)).toFixed(2) + ' MB';
}

function arrayBufferToBase64(buffer) {
  let binary = '';
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToArrayBuffer(base64) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}
