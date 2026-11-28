/**
 * webrtc-common.js
 * PeerJS を使ったルーム作成・入場の共通ロジック
 *
 * 仕様:
 * - ルーム名任意。空なら作成時にランダム生成。空のまま入場は不可。
 * - パスワード任意。
 * - 作成ボタン: ルームが存在しなければ作成（自分をホストにする）
 * - 入場ボタン: ルームが存在すれば接続。存在しなければエラー。
 * - 同名ルームは作成不可（PeerJSのID衝突で検知）
 */

// PeerJS クラウドサーバー設定
const PEER_CONFIG = {
  host: '0.peerjs.com',
  port: 443,
  path: '/',
  secure: true,
  debug: 1,
  config: {
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' }
    ]
  }
};

/**
 * ルーム管理クラス
 */
class RoomManager {
  constructor(options = {}) {
    this.peer = null;
    this.isHost = false;
    this.roomId = null;
    this.password = null;
    this.username = null;
    this.connections = new Map(); // peerId -> DataConnection or MediaConnection
    this.onStatus = options.onStatus || (() => {});
    this.onPeerConnected = options.onPeerConnected || (() => {});
    this.onPeerDisconnected = options.onPeerDisconnected || (() => {});
    this.onData = options.onData || (() => {});
    this.onStream = options.onStream || (() => {}); // for meeting
    this.mediaStream = null;
  }

  /**
   * ユーザー名をセット
   */
  async init() {
    if (typeof getUsername === 'function') {
      this.username = await getUsername();
    }
    return this.username;
  }

  /**
   * ステータス通知
   */
  _status(type, message) {
    this.onStatus(type, message);
  }

  /**
   * ルーム作成（ホストになる）
   * roomName が空ならランダム生成
   */
  async createRoom(roomName, password = '') {
    if (this.peer) {
      this.destroy();
    }

    let finalRoomId = (roomName || '').trim();
    if (!finalRoomId) {
      finalRoomId = typeof generateRandomRoomId === 'function'
        ? generateRandomRoomId()
        : Math.random().toString(36).substring(2, 10);
    }

    this.password = (password || '').trim() || null;
    this.isHost = true;

    return new Promise((resolve, reject) => {
      this.peer = new Peer(finalRoomId, PEER_CONFIG);

      this.peer.on('open', (id) => {
        this.roomId = id;
        this._status('success', `ルーム作成成功: ${id}`);
        this._setupHostListeners();
        resolve({ roomId: id, isHost: true });
      });

      this.peer.on('error', (err) => {
        if (err.type === 'unavailable-id') {
          this._status('error', `ルーム名「${finalRoomId}」は既に存在します。入場してください。`);
          this.destroy();
          reject(new Error('ROOM_EXISTS'));
        } else {
          this._status('error', `作成エラー: ${err.type || err.message}`);
          this.destroy();
          reject(err);
        }
      });
    });
  }

  /**
   * ルーム入場（ゲスト）
   * roomName 必須
   */
  async joinRoom(roomName, password = '') {
    const finalRoomId = (roomName || '').trim();
    if (!finalRoomId) {
      this._status('error', 'ルーム名を入力してください。空のまま入場はできません。');
      throw new Error('EMPTY_ROOM_NAME');
    }

    if (this.peer) {
      this.destroy();
    }

    this.password = (password || '').trim() || null;
    this.isHost = false;
    this.roomId = finalRoomId;

    return new Promise((resolve, reject) => {
      // 一時的なPeerを作成してホストに接続を試みる
      this.peer = new Peer(PEER_CONFIG); // 自動ID

      this.peer.on('open', () => {
        this._status('info', `ルーム「${finalRoomId}」へ接続中...`);

        const conn = this.peer.connect(finalRoomId, {
          reliable: true,
          metadata: {
            username: this.username,
            password: this.password,
            type: 'join-request'
          }
        });

        const timeout = setTimeout(() => {
          this._status('error', '接続タイムアウト。ルームが存在しないか、ホストがオフラインです。');
          this.destroy();
          reject(new Error('TIMEOUT'));
        }, 10000);

        conn.on('open', () => {
          clearTimeout(timeout);
          // パスワード認証はホスト側で行う想定。ここではまず接続成功
          this.connections.set(finalRoomId, conn);
          this._setupDataConnection(conn, finalRoomId);
          this._status('success', `ルーム「${finalRoomId}」に入場しました`);
          resolve({ roomId: finalRoomId, isHost: false, connection: conn });
        });

        conn.on('error', (err) => {
          clearTimeout(timeout);
          this._status('error', `接続失敗: ルームが存在しない可能性があります`);
          this.destroy();
          reject(err);
        });
      });

      this.peer.on('error', (err) => {
        this._status('error', `Peerエラー: ${err.type || err.message}`);
        this.destroy();
        reject(err);
      });
    });
  }

  /**
   * ホスト側のリスナー設定
   */
  _setupHostListeners() {
    this.peer.on('connection', (conn) => {
      const meta = conn.metadata || {};

      // パスワードチェック
      if (this.password) {
        if (meta.password !== this.password) {
          conn.on('open', () => {
            conn.send({ type: 'auth-failed', message: 'パスワードが違います' });
            setTimeout(() => conn.close(), 500);
          });
          this._status('error', `不正なパスワードでの接続を拒否: ${meta.username || 'unknown'}`);
          return;
        }
      }

      conn.on('open', () => {
        this.connections.set(conn.peer, conn);
        this._setupDataConnection(conn, conn.peer);
        this._status('info', `${meta.username || conn.peer} が参加しました`);
        this.onPeerConnected(conn.peer, meta.username);

        // ウェルカムメッセージ
        conn.send({
          type: 'welcome',
          roomId: this.roomId,
          host: this.username
        });
      });

      conn.on('close', () => {
        this.connections.delete(conn.peer);
        this.onPeerDisconnected(conn.peer);
        this._status('info', `ピアが退出しました`);
      });
    });

    // メディア呼び出し対応（ミーティング用）
    this.peer.on('call', (call) => {
      if (this.mediaStream) {
        call.answer(this.mediaStream);
      } else {
        call.answer();
      }
      call.on('stream', (remoteStream) => {
        this.onStream(remoteStream, call.peer);
      });
    });
  }

  /**
   * DataConnectionの共通処理
   */
  _setupDataConnection(conn, peerId) {
    conn.on('data', (data) => {
      if (data && data.type === 'auth-failed') {
        this._status('error', data.message || '認証に失敗しました');
        this.destroy();
        return;
      }
      this.onData(data, peerId);
    });

    conn.on('close', () => {
      this.connections.delete(peerId);
      this.onPeerDisconnected(peerId);
    });
  }

  /**
   * 全接続先にデータを送信
   */
  broadcast(data) {
    this.connections.forEach((conn) => {
      if (conn.open) {
        conn.send(data);
      }
    });
  }

  /**
   * 特定ピアに送信
   */
  sendTo(peerId, data) {
    const conn = this.connections.get(peerId);
    if (conn && conn.open) {
      conn.send(data);
    }
  }

  /**
   * ローカルメディアストリームをセット（ミーティング用）
   */
  setLocalStream(stream) {
    this.mediaStream = stream;
  }

  /**
   * ホストにメディアコールを発信（ゲスト用）
   */
  callHost(stream) {
    if (this.isHost || !this.roomId) return null;
    const call = this.peer.call(this.roomId, stream);
    call.on('stream', (remoteStream) => {
      this.onStream(remoteStream, this.roomId);
    });
    return call;
  }

  /**
   * 他のピアにコール（ホストがゲスト同士を仲介する場合などに拡張可能）
   */
  callPeer(peerId, stream) {
    const call = this.peer.call(peerId, stream);
    call.on('stream', (remoteStream) => {
      this.onStream(remoteStream, peerId);
    });
    return call;
  }

  /**
   * クリーンアップ
   */
  destroy() {
    this.connections.forEach((conn) => {
      try { conn.close(); } catch (e) {}
    });
    this.connections.clear();

    if (this.peer) {
      try { this.peer.destroy(); } catch (e) {}
      this.peer = null;
    }

    if (this.mediaStream) {
      this.mediaStream.getTracks().forEach((t) => t.stop());
      this.mediaStream = null;
    }

    this.roomId = null;
    this.isHost = false;
  }
}

/**
 * ルームUIの共通セットアップ
 * roomNameInput, passwordInput, createBtn, joinBtn, statusEl を持つ想定
 */
function setupRoomUI(manager, elements) {
  const {
    roomNameInput,
    passwordInput,
    createBtn,
    joinBtn,
    statusEl,
    actionsEl
  } = elements;

  // 入力があったらボタンを表示
  function updateActionsVisibility() {
    // 仕様: 入力したら作成・入場ボタンが出てくる
    // ルーム名が空でも作成は可能（ランダム）、入場は不可
    if (actionsEl) {
      actionsEl.classList.add('visible');
    }
  }

  // 最初から表示しておくか、フォーカスで表示。ここでは常に表示しつつ状態管理
  if (actionsEl) {
    actionsEl.classList.add('visible');
  }

  roomNameInput?.addEventListener('input', updateActionsVisibility);
  passwordInput?.addEventListener('input', updateActionsVisibility);

  createBtn?.addEventListener('click', async () => {
    const name = roomNameInput?.value || '';
    const pass = passwordInput?.value || '';

    createBtn.disabled = true;
    joinBtn.disabled = true;

    try {
      const result = await manager.createRoom(name, pass);
      if (roomNameInput && !name.trim()) {
        roomNameInput.value = result.roomId; // 生成されたIDを表示
      }
      // 成功後のUI切り替えは各ページで
      if (typeof onRoomReady === 'function') {
        onRoomReady(result);
      }
    } catch (e) {
      // エラーは status で通知済み
    } finally {
      createBtn.disabled = false;
      joinBtn.disabled = false;
    }
  });

  joinBtn?.addEventListener('click', async () => {
    const name = roomNameInput?.value || '';
    const pass = passwordInput?.value || '';

    if (!name.trim()) {
      manager._status('error', 'ルーム名を入力してください。空のまま入場はできません。');
      return;
    }

    createBtn.disabled = true;
    joinBtn.disabled = true;

    try {
      const result = await manager.joinRoom(name, pass);
      if (typeof onRoomReady === 'function') {
        onRoomReady(result);
      }
    } catch (e) {
      // エラーは status で通知済み
    } finally {
      createBtn.disabled = false;
      joinBtn.disabled = false;
    }
  });
}
