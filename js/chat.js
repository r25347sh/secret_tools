/**
 * chat.js - WebRTC テキストチャット
 */

let roomManager = null;
let myUsername = null;

document.addEventListener('DOMContentLoaded', async () => {
  // common.js の ensureUsername 完了を待つ
  await new Promise((r) => setTimeout(r, 100));
  myUsername = await getUsername();

  roomManager = new RoomManager({
    onStatus: handleStatus,
    onPeerConnected: (peerId, username) => {
      appendSystemMessage(`${username || peerId} が参加しました`);
    },
    onPeerDisconnected: (peerId) => {
      appendSystemMessage(`ピアが退出しました`);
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

  // グローバルコールバック
  window.onRoomReady = onRoomReady;

  document.getElementById('btn-send').addEventListener('click', sendMessage);
  document.getElementById('chat-input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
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
  document.getElementById('chat-panel').classList.remove('hidden');

  document.getElementById('current-room-label').textContent = `ルーム: ${result.roomId}`;
  const badge = document.getElementById('role-badge');
  badge.textContent = result.isHost ? 'ホスト' : '参加者';
  badge.style.background = result.isHost
    ? 'rgba(166, 227, 161, 0.2)'
    : 'rgba(137, 180, 250, 0.2)';
  badge.style.color = result.isHost ? 'var(--success)' : 'var(--accent)';

  appendSystemMessage(
    result.isHost
      ? `ルーム「${result.roomId}」を作成しました。他の人にルーム名を伝えてください。`
      : `ルーム「${result.roomId}」に入場しました。`
  );
}

function handleData(data, peerId) {
  if (!data || !data.type) return;

  if (data.type === 'chat') {
    appendMessage(data.username || peerId, data.text, false, data.timestamp);
  } else if (data.type === 'welcome') {
    appendSystemMessage(`ホスト ${data.host || ''} からウェルカムメッセージ`);
  }
}

function sendMessage() {
  const input = document.getElementById('chat-input');
  const text = input.value.trim();
  if (!text || !roomManager) return;

  const payload = {
    type: 'chat',
    username: myUsername,
    text: text,
    timestamp: Date.now()
  };

  roomManager.broadcast(payload);
  appendMessage(myUsername, text, true, payload.timestamp);
  input.value = '';
  input.focus();
}

function appendMessage(username, text, isOwn, timestamp) {
  const container = document.getElementById('chat-messages');
  const div = document.createElement('div');
  div.className = `chat-message ${isOwn ? 'own' : ''}`;

  const time = timestamp
    ? new Date(timestamp).toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' })
    : '';

  div.innerHTML = `
    <div class="meta">${escapeHtml(username)} ${time}</div>
    <div class="bubble">${escapeHtml(text)}</div>
  `;

  container.appendChild(div);
  container.scrollTop = container.scrollHeight;
}

function appendSystemMessage(text) {
  const container = document.getElementById('chat-messages');
  const div = document.createElement('div');
  div.style.cssText = 'text-align:center; color:var(--text-muted); font-size:0.8rem; margin:0.75rem 0;';
  div.textContent = text;
  container.appendChild(div);
  container.scrollTop = container.scrollHeight;
}

function leaveRoom() {
  if (roomManager) {
    roomManager.destroy();
  }
  document.getElementById('chat-panel').classList.add('hidden');
  document.getElementById('room-panel').classList.remove('hidden');
  document.getElementById('chat-messages').innerHTML = '';
  document.getElementById('room-status').className = 'room-status';
  document.getElementById('room-status').textContent = '';
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}
