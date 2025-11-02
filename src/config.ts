import { AppConfig } from "./types";
import dotenv from "dotenv";

// 環境変数を読み込む
dotenv.config();

export const config: AppConfig = {
  channelId: process.env.DISCORD_CHANNEL_ID || "",
  atlas: {
    columns: 11, // グリッドの列数
    rows: 31, // グリッドの行数
    cellWidth: 320, // 各セルの幅（px）
    cellHeight: 180, // 各セルの高さ（px）
    // アトラス画像の枚数は画像数に応じて自動計算されます
    outputDir: "./atlas",
  },
};
