# ツール統合サイト (secret_tools)

WebRTC を活用したブラウザ完結型のツール統合サイトです。  
サーバーを自分で立てなくても、PeerJS の無料クラウドシグナリングを使って P2P 通信ができます。

## 機能一覧

| ページ | 説明 |
|--------|------|
| **ホーム** (`index.html`) | ツール一覧と使い方の概要 |
| **チャット** (`chat.html`) | テキストリアルタイムチャット |
| **ファイル共有** (`file-share.html`) | チャンク分割対応の P2P ファイル転送 |
| **ミーティング** (`meeting.html`) | 動画 + 音声 + チャットの統合ルーム |

## 主な仕様

### ユーザー名管理
- IndexedDB にユーザー名を保存
- 未登録の場合は初回アクセス時に入力モーダルを表示
- 一度登録すれば同じブラウザでは自動認識

### ナビゲーション
- ハンバーガーメニュー
- サイト階層は `data/site-structure.json` で管理
- `js/menu.js` がその JSON を読み込み、メニュー HTML を自動生成
- HTML 側では `menu.js` を読み込むだけでメニューが完成

### ルームシステム（WebRTC ツール共通）
- **ルーム名**: 任意入力
  - 空欄で「作成」 → ランダムな 8 文字 ID を生成
  - 空欄のまま「入場」は不可
- **パスワード**: 任意。設定すると正しいパスワードを知っている人のみ入場可
- **作成ボタン**: そのルーム名が存在しなければ作成（自分がホスト）
- **入場ボタン**: ルームが存在すれば接続。存在しなければエラー
- 既に存在するルーム名では作成不可（PeerJS の ID 衝突で検知）

## 技術スタック

- 純粋な HTML / CSS / JavaScript（フレームワークなし）
- [PeerJS](https://peerjs.com/) 1.5.4（WebRTC ラッパー + 無料クラウドシグナリング）
- IndexedDB（ユーザー名永続化）
- Catppuccin Mocha 風ダークテーマ

## ディレクトリ構成

```
secret_tools/
├── index.html
├── chat.html
├── file-share.html
├── meeting.html
├── css/
│   ├── main.css          # 共通スタイル
│   ├── menu.css          # ハンバーガーメニュー
│   └── meeting.css       # ミーティング専用
├── js/
│   ├── common.js         # IndexedDB ユーザー名管理
│   ├── menu.js           # メニュー生成
│   ├── webrtc-common.js  # ルーム作成/入場共通ロジック
│   ├── chat.js
│   ├── file-share.js
│   └── meeting.js
└── data/
    └── site-structure.json  # サイト階層定義
```

## 使い方

1. このリポジトリを clone するか、GitHub Pages で公開
2. ブラウザで `index.html` を開く
3. 初回はユーザー名を登録
4. 各ツールページでルームを作成 / 入場

### ローカルで試す場合

```bash
# 簡易サーバー推奨（file:// だと一部機能が制限される場合あり）
npx serve .
# または
python -m http.server 8080
```

### GitHub Pages で公開

Settings → Pages → Source を `main` ブランチに設定するだけで公開できます。

## 注意事項

- PeerJS クラウドサーバー（`0.peerjs.com`）を使用しています。可用性は PeerJS 側に依存します。
- NAT 越えは STUN のみ使用（TURN サーバーは未設定）。厳しいファイアウォール環境では接続できない場合があります。
- ミーティングは簡易メッシュ構成のため、参加者は少人数（〜4人程度）を想定しています。
- ファイル転送は Base64 経由のため、非常に大きなファイルではメモリ消費に注意してください。

## ライセンス

MIT
