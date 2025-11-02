# ibon-album

Discord チャンネルから画像をダウンロードし、グリッド状に配置したアトラス画像を生成するツールです。

## 機能

- Discord の特定チャンネルから画像を自動ダウンロード
- 元のファイル名を維持（同名の場合はメッセージ ID をサフィックスとして追加）
- 日時情報を含むメタデータで画像を管理
- ダウンロードした画像をグリッド状に配置したアトラス画像を生成
- コンフィグでアトラスのサイズやレイアウトを指定可能
- 画像数に応じて自動的に必要な枚数のアトラスを生成

## セットアップ

### 1. 依存関係のインストール

```bash
npm install
```

### 2. Discord Bot Token の取得

1. [Discord Developer Portal](https://discord.com/developers/applications)にアクセス
2. 新しいアプリケーションを作成（または既存のアプリケーションを選択）
3. 「Bot」セクションに移動
4. 「Add Bot」をクリック
5. 「TOKEN」の下にある「Reset Token」をクリックしてトークンを取得
6. トークンをコピー

### 3. チャンネル ID の取得

1. Discord で開発者モードを有効化（設定 > 詳細設定 > 開発者モード）
2. 画像をダウンロードしたいチャンネルで右クリック
3. 「ID をコピー」を選択

### 4. 環境変数の設定

プロジェクトルートに`.env`ファイルを作成し、以下の内容を記入してください：

```env
DISCORD_BOT_TOKEN=your_bot_token_here
DISCORD_CHANNEL_ID=your_channel_id_here
```

### 5. Bot の設定（重要）

1. Discord Developer Portal で Bot 設定を開く
2. 「Bot」セクションで「Privileged Gateway Intents」の以下を有効化：
   - ✅ **MESSAGE CONTENT INTENT**（必須：添付ファイルを取得するために必要）
3. 「OAuth2」>「URL Generator」に移動
4. 「Scopes」で`bot`を選択
5. 「Bot Permissions」で以下を選択：
   - Read Messages/View Channels
   - Read Message History
   - Attach Files
6. 生成された URL で Bot をサーバーに招待

## 使い方

### 画像のダウンロード

```bash
npm run download
```

このコマンドを実行すると：

- 指定した Discord チャンネルから最新 100 件のメッセージを取得
- メッセージに添付された画像ファイルを`downloads/images/`ディレクトリに保存
- 画像のメタデータを`downloads/metadata.json`に保存
- 既にダウンロード済みのファイルはスキップ

**ファイル名の扱い：**

- 元のファイル名をそのまま使用
- 同名ファイルが既に存在する場合、`filename-メッセージID.png`の形式で保存

### アトラス画像の生成

```bash
npm run atlas
```

このコマンドを実行すると：

- `downloads/metadata.json`から画像リストを読み込み
- `src/config.ts`の設定に基づいてアトラス画像を生成
- 画像数に応じて必要な枚数のアトラス画像を自動生成
- アトラス画像を`atlas/`ディレクトリに保存

### クリーンアップ

```bash
npm run clean
```

このコマンドを実行すると：

- `downloads/`ディレクトリ（ダウンロードした画像とメタデータ）を削除
- `atlas/`ディレクトリ（生成したアトラス画像）を削除
- `debug/`ディレクトリ（デバッグファイル）を削除

最初からやり直す場合や、ディスク容量を確保したい場合に使用します。

## 設定

アトラスの設定は`src/config.ts`で変更できます：

```typescript
atlas: {
  columns: 10,      // グリッドの列数
  rows: 10,         // グリッドの行数
  cellWidth: 160,   // 各セルの幅（px）
  cellHeight: 90,   // 各セルの高さ（px）
  // アトラス画像の枚数は画像数に応じて自動計算されます
  outputDir: "./atlas"
}
```

**注意**: アトラス画像の枚数は画像数に応じて自動的に計算されます。

- 画像が 100 枚、グリッドが 10×10（1 アトラスあたり 100 画像）の場合 → 1 枚生成
- 画像が 150 枚、グリッドが 10×10 の場合 → 2 枚生成

### 設定例

**高解像度のアトラス（10x10 グリッド、各セル 500x500px）：**

```typescript
columns: 10,
rows: 10,
cellWidth: 500,
cellHeight: 500,
```

**小さなセルのアトラス（20x20 グリッド、各セル 100x100px）：**

```typescript
columns: 20,
rows: 20,
cellWidth: 100,
cellHeight: 100,
```

## 出力ファイル

### ダウンロード後の構造

```
downloads/
  images/
    image-001.png
    image-002.jpg
    photo-1234567890.png  (同名ファイルがある場合の形式)
    ...
  metadata.json
```

### アトラス生成後の構造

```
atlas/
  atlas-001.png
  atlas-002.png
  ...
```

## 注意事項

- 初期設定では最新 100 件のメッセージのみ取得します。より多くのメッセージを取得する場合は`src/download.ts`の`limit: 100`を変更してください
- 画像はアスペクト比を維持したままリサイズされ、セルサイズに合わせて白い背景でパディングされます
- 同名ファイルが複数ある場合、メッセージ ID がサフィックスとして追加されます（例: `filename-1234567890.jpg`）
- 既にダウンロード済みの画像はスキップされるため、`npm run download`を何度実行しても重複しません

## トラブルシューティング

### Bot がログインできない

- `.env`ファイルが正しく設定されているか確認
- Bot Token が正しいか確認
- Bot がサーバーに招待されているか確認

### チャンネルが見つからない

- チャンネル ID が正しいか確認
- Bot にチャンネルへのアクセス権限があるか確認

### 画像がダウンロードされない

- チャンネルのメッセージに画像が添付されているか確認
- Bot に「Read Message History」権限があるか確認
- **MESSAGE CONTENT INTENT**が Developer Portal で有効化されているか確認（必須）
- Bot をサーバーから削除して再招待しているか確認（Intent 設定変更後は必須）

## ライセンス

MIT
