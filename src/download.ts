import { Client, GatewayIntentBits, ChannelType, Message } from "discord.js";
import * as fs from "fs/promises";
import * as path from "path";
import { createWriteStream } from "fs";
import { pipeline } from "stream/promises";
import * as https from "https";
import * as http from "http";
import dotenv from "dotenv";
import { ImageMetadata, DownloadMetadata } from "./types";
import { config } from "./config";

dotenv.config();

const DOWNLOAD_DIR = "./downloads/images";
const METADATA_PATH = "./downloads/metadata.json";

async function ensureDirectory(dir: string): Promise<void> {
  try {
    await fs.mkdir(dir, { recursive: true });
  } catch (error) {
    // Directory already exists
  }
}

async function downloadImage(url: string, outputPath: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const protocol = url.startsWith("https:") ? https : http;
    const request = protocol.get(url, (response) => {
      if (response.statusCode === 301 || response.statusCode === 302) {
        // Handle redirects
        return downloadImage(response.headers.location!, outputPath)
          .then(resolve)
          .catch(reject);
      }
      if (response.statusCode !== 200) {
        reject(new Error(`Failed to download: ${response.statusCode}`));
        return;
      }
      const fileStream = createWriteStream(outputPath);
      pipeline(response, fileStream)
        .then(() => resolve())
        .catch(reject);
    });
    request.on("error", reject);
  });
}

function sanitizeFilename(filename: string): string {
  // ファイル名から無効な文字を除去または置換
  return filename.replace(/[<>:"/\\|?*]/g, "_");
}

async function getExistingMetadata(): Promise<DownloadMetadata | null> {
  try {
    const data = await fs.readFile(METADATA_PATH, "utf-8");
    return JSON.parse(data);
  } catch {
    return null;
  }
}

async function saveMetadata(metadata: DownloadMetadata): Promise<void> {
  await ensureDirectory(path.dirname(METADATA_PATH));
  await fs.writeFile(METADATA_PATH, JSON.stringify(metadata, null, 2));
}

async function main() {
  const botToken = process.env.DISCORD_BOT_TOKEN;
  if (!botToken) {
    console.error("Error: DISCORD_BOT_TOKEN is not set in .env file");
    console.error("\nPlease create a .env file in the project root with:");
    console.error("DISCORD_BOT_TOKEN=your_bot_token_here");
    console.error("DISCORD_CHANNEL_ID=your_channel_id_here");
    console.error("\nSee README.md for detailed setup instructions.");
    process.exit(1);
  }

  if (!config.channelId) {
    console.error("Error: DISCORD_CHANNEL_ID is not set in .env file");
    console.error("\nPlease add DISCORD_CHANNEL_ID to your .env file:");
    console.error("DISCORD_CHANNEL_ID=your_channel_id_here");
    console.error("\nSee README.md for detailed setup instructions.");
    process.exit(1);
  }

  await ensureDirectory(DOWNLOAD_DIR);

  const client = new Client({
    intents: [
      GatewayIntentBits.Guilds,
      GatewayIntentBits.GuildMessages,
      GatewayIntentBits.MessageContent, // 添付ファイルを取得するために必要
    ],
  });

  try {
    console.log("Logging in to Discord...");
    try {
      await client.login(botToken);
      console.log("Successfully logged in!");
    } catch (loginError: any) {
      if (
        loginError.message &&
        loginError.message.includes("disallowed intents")
      ) {
        console.error(
          "\n❌ Error: Message Content Intent is not enabled in Discord Developer Portal"
        );
        console.error("\nPlease follow these steps:");
        console.error("1. Go to https://discord.com/developers/applications");
        console.error("2. Select your bot application");
        console.error("3. Go to the 'Bot' section");
        console.error("4. Scroll down to 'Privileged Gateway Intents'");
        console.error("5. Enable 'MESSAGE CONTENT INTENT'");
        console.error("6. Save the changes");
        console.error("7. Remove the bot from your server and re-invite it");
        console.error("8. Run this command again\n");
        process.exit(1);
      }
      throw loginError;
    }

    const channel = await client.channels.fetch(config.channelId);
    if (!channel || channel.type !== ChannelType.GuildText) {
      console.error("Error: Invalid channel or channel is not a text channel");
      process.exit(1);
    }

    console.log(`Fetching messages from channel: ${(channel as any).name}...`);
    const messages = await (channel as any).messages.fetch({ limit: 100 });
    console.log(`Found ${messages.size} messages`);

    const existingMetadata = await getExistingMetadata();
    const existingFilenames = new Set(
      existingMetadata?.images.map((img) => img.filename) || []
    );

    const newImages: ImageMetadata[] = [];
    let downloadCount = 0;

    // メッセージを時系列順（古い順）にソート
    const messageArray: Message[] = Array.from(messages.values());
    const sortedMessages = messageArray.sort(
      (a, b) => a.createdTimestamp - b.createdTimestamp
    );

    for (const message of sortedMessages) {
      const attachments = Array.from(message.attachments.values());
      const embeds = Array.from(message.embeds.values());

      // 埋め込み画像も処理
      for (const embed of embeds) {
        if (embed.image) {
          const imageUrl = embed.image.url;
          const imageProxyUrl = embed.image.proxyURL || imageUrl;

          // URLからファイル名を抽出
          const urlPath = new URL(imageUrl).pathname;
          const urlFilename =
            path.basename(urlPath) || `embed-image-${message.id}`;
          let filename = sanitizeFilename(urlFilename);

          // 拡張子がない場合は推測
          if (!path.extname(filename)) {
            filename += ".png"; // デフォルトでpng
          }

          const ext = path.extname(filename);
          const baseName = path.basename(filename, ext);

          if (existingFilenames.has(filename)) {
            filename = `${baseName}-${message.id}${ext}`;
          }

          const filePath = path.join(DOWNLOAD_DIR, filename);

          try {
            await fs.access(filePath);
            continue;
          } catch {
            // File doesn't exist, proceed with download
          }

          try {
            await downloadImage(imageProxyUrl || imageUrl, filePath);
            downloadCount++;

            const imageMetadata: ImageMetadata = {
              filename,
              path: filePath,
              messageId: message.id,
              messageUrl: message.url,
              timestamp: message.createdTimestamp,
              originalFilename: urlFilename,
            };

            newImages.push(imageMetadata);
            existingFilenames.add(filename);
          } catch (error) {
            console.error(`Failed to download embed image ${filename}:`, error);
          }
        }
      }

      for (const attachment of attachments) {
        // 画像ファイルのみ処理
        // contentTypeがない場合も、拡張子で判定
        const isImage =
          attachment.contentType?.startsWith("image/") ||
          /\.(jpg|jpeg|png|gif|webp|bmp|svg)$/i.test(attachment.name || "");

        if (!isImage) {
          continue;
        }

        const originalFilename = sanitizeFilename(attachment.name);
        let filename = originalFilename;
        const ext = path.extname(filename);
        const baseName = path.basename(filename, ext);

        // 同名ファイルが既に存在する場合はメッセージIDをサフィックスとして追加
        if (existingFilenames.has(filename)) {
          filename = `${baseName}-${message.id}${ext}`;
        }

        const filePath = path.join(DOWNLOAD_DIR, filename);

        // 既にダウンロード済みのファイルはスキップ
        try {
          await fs.access(filePath);
          continue;
        } catch {
          // File doesn't exist, proceed with download
        }

        try {
          await downloadImage(attachment.url, filePath);
          downloadCount++;

          const imageMetadata: ImageMetadata = {
            filename,
            path: filePath,
            messageId: message.id,
            messageUrl: message.url,
            timestamp: message.createdTimestamp,
            originalFilename: attachment.name,
          };

          newImages.push(imageMetadata);
          existingFilenames.add(filename);
        } catch (error) {
          console.error(`Failed to download ${filename}:`, error);
        }
      }
    }

    // メタデータを更新
    const allImages = [...(existingMetadata?.images || []), ...newImages];
    const updatedMetadata: DownloadMetadata = {
      images: allImages.sort((a, b) => a.timestamp - b.timestamp), // 日時でソート
      downloadedAt: Date.now(),
      channelId: config.channelId,
    };

    await saveMetadata(updatedMetadata);

    console.log(`\nDownload complete!`);
    console.log(`Downloaded ${downloadCount} new images`);
    console.log(`Total images: ${allImages.length}`);
    console.log(`Images saved to: ${DOWNLOAD_DIR}`);
    console.log(`Metadata saved to: ${METADATA_PATH}`);
  } catch (error) {
    console.error("Error:", error);
    process.exit(1);
  } finally {
    client.destroy();
  }
}

main();
