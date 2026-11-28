/**
 * meeting.js - 動画・音声・チャット統合ミーティング
 * 簡易メッシュ: ホスト中心 + ゲストがホストに接続
 * （小人数向け。大規模にはSFUが必要）
 */

let roomManager = null;
let myUsername = null;
let localStream = null;
let videoEnabled = true;
let audioEnabled = true;
const remoteVideos = new Map(); // peerId -> video element

document.addEventListener('DOMContentLoaded', async () => {
  await new Promise((r) => setTimeout(r, 100));
  myUsername = await getUsername();

  roomManager = new RoomManager({
    onStatus: handleStatus,
    onPeerConnected: onPeerConnected,
    onPeerDisconnected: onPeerDisconnected,
    onData: handleData,
    onStream: onRemoteStream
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

  document.getElementById('btn-toggle-video').addEventListener('click', toggleVideo);
  document.getElementById('btn-toggle-audio').addEventListener('click', toggleAudio);
  document.getElementById('btn-leave').addEventListener('click', leaveMeeting);
  document.getElementById('btn-meeting-send').addEventListener('click', sendChat);
  document.getElementById('meeting-chat-input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      sendChat();
    }
  });
});

function handleStatus(type, message) {
  const el = document.getElementById('room-status');
  el.className = `room-status ${type}`;
  el.textContent = message;
}

async function onRoomReady(result) {
  document.getElementById('room-panel').classList.add('hidden');
  document.getElementById('meeting-panel').classList.remove('hidden');

  document.getElementById('current-room-label').textContent = `ルーム: ${result.roomId}`;
  const badge = document.getElementById('role-badge');
  badge.textContent = result.isHost ? 'ホスト' : '参加者';
  badge.style.background = result.isHost
    ? 'rgba(166, 227, 161, 0.2)'
    : 'rgba(137, 180, 250, 0.2)';
  badge.style.color = result.isHost ? 'var(--success)' : 'var(--accent)';

  try {
    localStream = await navigator.mediaDevices.getUserMedia({
      video: true,
      audio: true
    });
    roomManager.setLocalStream(localStream);
    addLocalVideo();

    // ゲストの場合、ホストにコールを発信
    if (!result.isHost) {
      roomManager.callHost(localStream);
    }

    appendSystemMessage(
      result.isHost
        ? `ミーティングルーム「${result.roomId}」を作成しました`
        : `ミーティングルーム「${result.roomId}」に参加しました`
    );
  } catch (err) {
    console.error(err);
    handleStatus('error', 'カメラ/マイクへのアクセスが拒否されました');
    appendSystemMessage('カメラ/マイクを利用できません。チャットのみ使用できます。');
  }
}

function addLocalVideo() {
  const grid = document.getElementById('video-grid');
  const tile = document.createElement('div');
  tile.className = 'video-tile local';
  tile.id = 'local-video-tile';

  const video = document.createElement('video');
  video.srcObject = localStream;
  video.autoplay = true;
  video.muted = true; // 自分の声は聞こえないように
  video.playsInline = true;

  const label = document.createElement('div');
  label.className = 'label';
  label.textContent = `${myUsername} (あなた)`;

  tile.appendChild(video);
  tile.appendChild(label);
  grid.prepend(tile);
}

function onPeerConnected(peerId, username) {
  appendSystemMessage(`${username || peerId} が参加しました`);

  // ホストの場合、新しい参加者に自分のストリームを送る
  if (roomManager.isHost && localStream) {
    roomManager.callPeer(peerId, localStream);
  }
}

function onPeerDisconnected(peerId) {
  appendSystemMessage(`ピアが退出しました`);
  removeRemoteVideo(peerId);
}

function onRemoteStream(stream, peerId) {
  if (remoteVideos.has(peerId)) return;

  const grid = document.getElementById('video-grid');
  const tile = document.createElement('div');
  tile.className = 'video-tile';
  tile.id = `remote-${peerId}`;

  const video = document.createElement('video');
  video.srcObject = stream;
  video.autoplay = true;
  video.playsInline = true;

  const label = document.createElement('div');
  label.className = 'label';
  label.textContent = peerId.slice(0, 8);

  tile.appendChild(video);
  tile.appendChild(label);
  grid.appendChild(tile);

  remoteVideos.set(peerId, video);
}

function removeRemoteVideo(peerId) {
  const tile = document.getElementById(`remote-${peerId}`);
  if (tile) tile.remove();
  remoteVideos.delete(peerId);
}

function toggleVideo() {
  if (!localStream) return;
  videoEnabled = !videoEnabled;
  localStream.getVideoTracks().forEach((t) => {
    t.enabled = videoEnabled;
  });
  const btn = document.getElementById('btn-toggle-video');
  btn.classList.toggle('active', videoEnabled);
  btn.classList.toggle('muted', !videoEnabled);
}

function toggleAudio() {
  if (!localStream) return;
  audioEnabled = !audioEnabled;
  localStream.getAudioTracks().forEach((t) => {
    t.enabled = audioEnabled;
  });
  const btn = document.getElementById('btn-toggle-audio');
  btn.classList.toggle('active', audioEnabled);
  btn.classList.toggle('muted', !audioEnabled);
}

function handleData(data, peerId) {
  if (!data || !data.type) return;

  if (data.type === 'chat') {
    appendChatMessage(data.username || peerId, data.text, false);
  } else if (data.type === 'welcome') {
    appendSystemMessage(`ホスト ${data.host || ''} に接続しました`);
  }
}

function sendChat() {
  const input = document.getElementById('meeting-chat-input');
  const text = input.value.trim();
  if (!text || !roomManager) return;

  const payload = {
    type: 'chat',
    username: myUsername,
    text,
    timestamp: Date.now()
  };

  roomManager.broadcast(payload);
  appendChatMessage(myUsername, text, true);
  input.value = '';
}

function appendChatMessage(username, text, isOwn) {
  const container = document.getElementById('meeting-messages');
  const div = document.createElement('div');
  div.className = `chat-message ${isOwn ? 'own' : ''}`;
  div.innerHTML = `
    <div class="meta">${escapeHtml(username)}</div>
    <div class="bubble">${escapeHtml(text)}</div>
  `;
  container.appendChild(div);
  container.scrollTop = container.scrollHeight;
}

function appendSystemMessage(text) {
  const container = document.getElementById('meeting-messages');
  const div = document.createElement('div');
  div.style.cssText = 'text-align:center; color:var(--text-muted); font-size:0.8rem; margin:0.5rem 0;';
  div.textContent = text;
  container.appendChild(div);
  container.scrollTop = container.scrollHeight;
}

function leaveMeeting() {
  if (localStream) {
    localStream.getTracks().forEach((t) => t.stop());
    localStream = null;
  }
  if (roomManager) roomManager.destroy();

  remoteVideos.clear();
  document.getElementById('video-grid').innerHTML = '';
  document.getElementById('meeting-messages').innerHTML = '';
  document.getElementById('meeting-panel').classList.add('hidden');
  document.getElementById('room-panel').classList.remove('hidden');
  document.getElementById('room-status').className = 'room-status';
  document.getElementById('room-status').textContent = '';

  videoEnabled = true;
  audioEnabled = true;
  document.getElementById('btn-toggle-video').classList.add('active');
  document.getElementById('btn-toggle-video').classList.remove('muted');
  document.getElementById('btn-toggle-audio').classList.add('active');
  document.getElementById('btn-toggle-audio').classList.remove('muted');
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}
