export interface ImageMetadata {
  filename: string;
  path: string;
  messageId: string;
  messageUrl: string;
  timestamp: number; // Unix timestamp
  originalFilename: string;
}

export interface DownloadMetadata {
  images: ImageMetadata[];
  downloadedAt: number;
  channelId: string;
}

export interface AtlasConfig {
  columns: number;
  rows: number;
  cellWidth: number;
  cellHeight: number;
  outputDir: string;
}

export interface AppConfig {
  channelId: string;
  atlas: AtlasConfig;
}
