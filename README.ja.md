# Neovim Config GUI

Neovimの設定をGUIで管理するデスクトップアプリケーションです。Tauri v2 + Viteで構築されています。

![Version](https://img.shields.io/badge/version-0.1.0-blue)
![Platform](https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-lightgrey)

## 機能

### ⚙️ 設定管理
- カテゴリ別に整理された123個の `vim.opt` 設定
- トグル、ドロップダウン、数値入力による視覚的な操作
- 変更箇所のリアルタイム追跡
- 全設定の横断検索

### 📦 プラグイン管理 (lazy.nvim)
- 人気プラグインのカタログ
- GitHubオートコンプリート付きの手動追加
- ドラッグ＆ドロップによる並び替え
- プラグインオプションエディタ
- **packer.nvim → lazy.nvim 移行サポート**

### ✎ カスタムコードエディタ
- キーマップ、autocmd、カスタムLuaコードを記述
- 構文を認識してコードを保持

### 🔄 スマートパーサー
- 既存の `init.lua` 設定を読み込み
- lazy.nvim と packer.nvim の両形式に対応
- 保存時にpackerからlazyへ自動変換
- 認識できないコードはCustomタブに保持

## インストール

### 必要環境
- [Node.js](https://nodejs.org/) (v18以上)
- [Rust](https://www.rust-lang.org/tools/install)
- [Tauri CLI](https://tauri.app/v1/guides/getting-started/prerequisites)

### ソースからビルド

```bash
# プロジェクトを展開
cd neovim-config

# 依存関係をインストール
npm install

# 開発モード
npm run tauri dev

# 本番ビルド
npm run tauri build
```

## 使い方

### 設定ファイルの場所
アプリは自動的にNeovimの設定ファイルを検出します：

| OS | パス |
|----|------|
| Windows | `%LOCALAPPDATA%\nvim\init.lua` |
| macOS | `~/.config/nvim/init.lua` |
| Linux | `~/.config/nvim/init.lua` |

### ワークフロー

1. **起動** - 既存の `init.lua` を自動読み込み
2. **設定** - Settings, Plugins, Customタブで編集
3. **プレビュー** - Previewボタンで生成コードを確認
4. **保存** - Saveボタンで `init.lua` に書き込み

### タブ

| タブ | 説明 |
|------|------|
| **Settings** | `vim.opt.*` オプションを設定 |
| **Plugins** | lazy.nvimプラグインを管理 |
| **Custom** | キーマップ、autocmd、その他のLuaコード |

### キーボードショートカット

| キー | 動作 |
|------|------|
| `Ctrl+S` | 設定を保存 |
| `Ctrl+P` | init.luaをプレビュー |

## 対応フォーマット

### 読み込み（入力）
- ✅ lazy.nvim プラグイン定義
- ✅ packer.nvim プラグイン定義（自動変換）
- ✅ `vim.opt.xxx = value`
- ✅ `o.xxx = value`（省略形）
- ✅ `vim.cmd([[colorscheme name]])`

### 書き出し（出力）
- 常に **lazy.nvim** 形式で生成
- lazy.nvim ブートストラップコードを含む
- カスタムコードセクションを保持

## プロジェクト構成

```
neovim-config/
├── index.html          # メインHTML
├── src/
│   ├── main.js         # アプリケーションロジック
│   └── styles.css      # スタイル
├── src-tauri/
│   ├── src/main.rs     # Rustバックエンド
│   ├── Cargo.toml      # Rust依存関係
│   └── tauri.conf.json # Tauri設定
├── package.json
└── vite.config.js
```

## 制限事項

- モジュラー構成（`require("config.options")`）は追跡不可
- 複雑なLua式の設定はCustomに移動
- テーブル形式の設定（`vim.opt.listchars = {...}`）はCustomに移動

## ライセンス

MIT

## 貢献

Issue、プルリクエスト歓迎です！
