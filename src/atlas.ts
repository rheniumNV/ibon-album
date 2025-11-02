import sharp from "sharp";
import * as fs from "fs/promises";
import * as path from "path";
import { DownloadMetadata, ImageMetadata, AtlasConfig } from "./types";
import { config } from "./config";

const METADATA_PATH = "./downloads/metadata.json";

async function loadMetadata(): Promise<DownloadMetadata> {
  try {
    const data = await fs.readFile(METADATA_PATH, "utf-8");
    return JSON.parse(data);
  } catch (error) {
    console.error("Error: Could not load metadata.json");
    console.error('Please run "npm run download" first to download images.');
    process.exit(1);
  }
}

async function ensureDirectory(dir: string): Promise<void> {
  try {
    await fs.mkdir(dir, { recursive: true });
  } catch (error) {
    // Directory already exists
  }
}

async function resizeAndFitImage(
  imagePath: string,
  width: number,
  height: number
): Promise<Buffer> {
  try {
    const image = sharp(imagePath);
    const metadata = await image.metadata();
    const imgWidth = metadata.width || width;
    const imgHeight = metadata.height || height;

    // アスペクト比を維持しながらリサイズ
    const scale = Math.min(width / imgWidth, height / imgHeight);
    const newWidth = Math.floor(imgWidth * scale);
    const newHeight = Math.floor(imgHeight * scale);

    // リサイズしてから、指定サイズの中央に配置（パディング）
    return await image
      .resize(newWidth, newHeight, {
        fit: "contain",
        background: { r: 0, g: 0, b: 0, alpha: 0 },
      })
      .extend({
        top: Math.floor((height - newHeight) / 2),
        bottom: Math.ceil((height - newHeight) / 2),
        left: Math.floor((width - newWidth) / 2),
        right: Math.ceil((width - newWidth) / 2),
        background: { r: 0, g: 0, b: 0, alpha: 0 },
      })
      .png()
      .toBuffer();
  } catch (error) {
    console.error(`Error processing image ${imagePath}:`, error);
    // エラー時は透明な画像を返す
    return sharp({
      create: {
        width,
        height,
        channels: 4,
        background: { r: 0, g: 0, b: 0, alpha: 0 },
      },
    })
      .png()
      .toBuffer();
  }
}

async function createAtlas(
  images: ImageMetadata[],
  atlasConfig: AtlasConfig,
  atlasIndex: number
): Promise<void> {
  const { columns, rows, cellWidth, cellHeight, outputDir } = atlasConfig;
  const imagesPerAtlas = columns * rows;
  const startIndex = atlasIndex * imagesPerAtlas;
  const endIndex = Math.min(startIndex + imagesPerAtlas, images.length);
  const atlasImages = images.slice(startIndex, endIndex);

  if (atlasImages.length === 0) {
    console.log(`No images for atlas ${atlasIndex + 1}`);
    return;
  }

  const atlasWidth = columns * cellWidth;
  const atlasHeight = rows * cellHeight;

  console.log(
    `Creating atlas ${atlasIndex + 1} with ${atlasImages.length} images...`
  );

  // 各セルの画像を準備
  const cellBuffers: Buffer[] = [];
  for (const imageMeta of atlasImages) {
    try {
      const buffer = await resizeAndFitImage(
        imageMeta.path,
        cellWidth,
        cellHeight
      );
      cellBuffers.push(buffer);
    } catch (error) {
      console.error(`Error processing ${imageMeta.filename}:`, error);
      // エラー時は透明なセルを追加
      const transparentCell = sharp({
        create: {
          width: cellWidth,
          height: cellHeight,
          channels: 4,
          background: { r: 0, g: 0, b: 0, alpha: 0 },
        },
      })
        .png()
        .toBuffer();
      cellBuffers.push(await transparentCell);
    }
  }

  // アトラス画像を作成
  const compositeImages = [];
  for (let i = 0; i < cellBuffers.length; i++) {
    const row = Math.floor(i / columns);
    const col = i % columns;
    compositeImages.push({
      input: cellBuffers[i],
      top: row * cellHeight,
      left: col * cellWidth,
    });
  }

  // 残りのセルは透明で埋める（必要な場合）
  if (atlasImages.length < imagesPerAtlas) {
    const transparentCell = await sharp({
      create: {
        width: cellWidth,
        height: cellHeight,
        channels: 4,
        background: { r: 0, g: 0, b: 0, alpha: 0 },
      },
    })
      .png()
      .toBuffer();

    for (let i = atlasImages.length; i < imagesPerAtlas; i++) {
      const row = Math.floor(i / columns);
      const col = i % columns;
      compositeImages.push({
        input: transparentCell,
        top: row * cellHeight,
        left: col * cellWidth,
      });
    }
  }

  const atlasBuffer = await sharp({
    create: {
      width: atlasWidth,
      height: atlasHeight,
      channels: 4,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    },
  })
    .composite(compositeImages)
    .png()
    .toBuffer();

  await ensureDirectory(outputDir);
  const outputPath = path.join(
    outputDir,
    `atlas-${String(atlasIndex + 1).padStart(3, "0")}.png`
  );
  await fs.writeFile(outputPath, atlasBuffer);

  console.log(`Created: ${outputPath}`);
}

async function main() {
  console.log("Loading metadata...");
  const metadata = await loadMetadata();

  if (metadata.images.length === 0) {
    console.error("Error: No images found in metadata");
    process.exit(1);
  }

  console.log(`Found ${metadata.images.length} images`);

  const { atlas } = config;
  const imagesPerAtlas = atlas.columns * atlas.rows;
  const totalImages = metadata.images.length;
  // 画像数に応じて必要な枚数を自動計算
  const atlasCount = Math.ceil(totalImages / imagesPerAtlas);

  console.log(`\nAtlas configuration:`);
  console.log(
    `  Grid: ${atlas.columns}x${atlas.rows} (${imagesPerAtlas} images per atlas)`
  );
  console.log(`  Cell size: ${atlas.cellWidth}x${atlas.cellHeight}px`);
  console.log(`  Creating ${atlasCount} atlas image(s)`);

  // 各アトラス画像を生成
  for (let i = 0; i < atlasCount; i++) {
    await createAtlas(metadata.images, atlas, i);
  }

  console.log(`\nAtlas generation complete!`);
  console.log(`Output directory: ${atlas.outputDir}`);
}

main().catch((error) => {
  console.error("Error:", error);
  process.exit(1);
});
