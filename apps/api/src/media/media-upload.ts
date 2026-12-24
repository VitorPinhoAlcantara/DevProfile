import { HttpStatus } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { MediaItem } from '@devprofile/shared';
import { ApiException } from '../common/api.exception.js';
import type { Media } from '../generated/prisma/client.js';
import {
  type MediaStorage,
  mediaUrl,
  UnsupportedMediaError,
} from './media-storage.js';

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

export const ImageUploadInterceptor = FileInterceptor('file', {
  limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 },
});

export const toMediaItem = (media: Media): MediaItem => ({
  id: media.id,
  key: media.storageKey,
  url: mediaUrl(media.storageKey),
  ref: `media:${media.storageKey}`,
  originalName: media.originalName,
  mimeType: media.mimeType,
  sizeBytes: media.sizeBytes,
  width: media.width,
  height: media.height,
  createdAt: media.createdAt.toISOString(),
});

export async function saveUpload(
  storage: MediaStorage,
  file: Express.Multer.File | undefined,
) {
  if (!file) {
    throw new ApiException(
      HttpStatus.BAD_REQUEST,
      'FILE_MISSING',
      'Envie o arquivo no campo "file".',
    );
  }
  try {
    return toMediaItem(await storage.save(file.buffer, file.originalname));
  } catch (error) {
    if (error instanceof UnsupportedMediaError) {
      throw new ApiException(
        HttpStatus.BAD_REQUEST,
        'UNSUPPORTED_MEDIA',
        'Envie uma imagem JPG, PNG, WebP ou GIF.',
      );
    }
    throw error;
  }
}
