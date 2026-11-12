import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
  GoneException,
  PayloadTooLargeException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import * as path from 'node:path';
import * as fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import { Response } from 'express';
import { DatabaseService } from '../database/database.service';
import { SessionPayload } from '../common/types';

export const MAX_PHOTO_BYTES = 5 * 1024 * 1024; // 5 MB (D-05)
export const MAX_VIDEO_BYTES = 50 * 1024 * 1024; // 50 MB (D-05)

export const ALLOWED_IMAGE_MIMES = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

export const ALLOWED_VIDEO_MIMES = [
  'video/mp4',
  'video/webm',
] as const;

export const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const SAFE_FILENAME_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|jpeg|png|webp|mp4|webm)$/i;

const EXT_MIME_MAP: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
};

export function getMediaDir(): string {
  const configuredDir = process.env.MEDIA_DIR;
  if (configuredDir) {
    try {
      if (!fs.existsSync(configuredDir)) {
        fs.mkdirSync(configuredDir, { recursive: true });
      }
      return configuredDir;
    } catch {
      // Fallback para desenvolvimento local
    }
  }

  const fallback = path.resolve(process.cwd(), 'data', 'media');
  if (!fs.existsSync(fallback)) {
    fs.mkdirSync(fallback, { recursive: true });
  }
  return fallback;
}

@Injectable()
export class MediaService {
  constructor(private readonly db: DatabaseService) {}

  private async detectFileType(buffer: Buffer) {
    const fileTypeModule = await (Function('return import("file-type")')() as Promise<any>);
    return fileTypeModule.fileTypeFromBuffer(buffer);
  }

  private async getValidRoom(roomCode: string) {
    const code = (roomCode || '').trim().toUpperCase();
    const roomRes = await this.db.query(
      `SELECT id, code, title, expires_at FROM rooms WHERE code = $1`,
      [code],
    );

    if (roomRes.rows.length === 0) {
      throw new NotFoundException('Câmara não encontrada.');
    }

    const room = roomRes.rows[0];
    if (new Date(room.expires_at).getTime() < Date.now()) {
      throw new GoneException('Câmara ritual expirada.');
    }

    return room;
  }

  async uploadMedia(
    roomCode: string,
    file: Express.Multer.File | undefined,
    session: SessionPayload,
  ) {
    if (!file || !file.buffer) {
      throw new BadRequestException('Campo "file" ausente ou inválido.');
    }

    const buffer = file.buffer;
    if (buffer.length === 0) {
      throw new BadRequestException('Arquivo vazio não permitido.');
    }

    if (buffer.length > MAX_VIDEO_BYTES) {
      throw new PayloadTooLargeException(
        'O arquivo excede o limite máximo global de 50 MB.',
      );
    }

    const room = await this.getValidRoom(roomCode);

    if (session.roomId !== room.id) {
      throw new ForbiddenException('Não tens autoridade nesta câmara.');
    }

    // Validação estrita por Magic Numbers
    const detected = await this.detectFileType(buffer);
    if (!detected) {
      throw new UnsupportedMediaTypeException(
        'Formato de arquivo não reconhecido ou corrompido. Extensões forjadas são bloqueadas.',
      );
    }

    const isImage = (ALLOWED_IMAGE_MIMES as readonly string[]).includes(detected.mime);
    const isVideo = (ALLOWED_VIDEO_MIMES as readonly string[]).includes(detected.mime);

    if (!isImage && !isVideo) {
      throw new UnsupportedMediaTypeException(
        `Tipo de mídia (${detected.mime}) não permitido. Apenas JPEG, PNG, WebP, MP4 e WebM são aceitos.`,
      );
    }

    if (isImage && buffer.length > MAX_PHOTO_BYTES) {
      throw new PayloadTooLargeException(
        'Fotos não podem exceder o teto de 5 MB (D-05).',
      );
    }

    if (isVideo && buffer.length > MAX_VIDEO_BYTES) {
      throw new PayloadTooLargeException(
        'Vídeos não podem exceder o teto de 50 MB (D-05).',
      );
    }

    const filename = `${randomUUID()}.${detected.ext}`;
    const roomMediaDir = path.join(getMediaDir(), 'rooms', room.id);

    await fs.promises.mkdir(roomMediaDir, { recursive: true });
    const targetPath = path.join(roomMediaDir, filename);

    await fs.promises.writeFile(targetPath, buffer);

    const mediaPath = `/api/media/${room.id}/${filename}`;

    return {
      message: 'Mídia enviada e validada com sucesso.',
      media_path: mediaPath,
      filename,
      mime: detected.mime,
      size: buffer.length,
      type: isImage ? 'photo' : 'video',
    };
  }

  async streamMedia(
    roomId: string,
    filename: string,
    session: SessionPayload,
    rangeHeader: string | undefined,
    res: Response,
  ) {
    if (!roomId || !UUID_REGEX.test(roomId)) {
      throw new BadRequestException('Identificador de câmara inválido.');
    }

    if (!filename || !SAFE_FILENAME_REGEX.test(filename)) {
      throw new BadRequestException(
        'Identificador de arquivo inválido ou formato não suportado.',
      );
    }

    if (session.roomId !== roomId) {
      throw new ForbiddenException(
        'Acesso negado: a mídia não pertence à sua câmara ritual.',
      );
    }

    const roomMediaDir = path.join(getMediaDir(), 'rooms', roomId);
    const safeFilePath = path.join(roomMediaDir, filename);

    if (!safeFilePath.startsWith(roomMediaDir)) {
      throw new ForbiddenException('Acesso ilegal detectado.');
    }

    if (!fs.existsSync(safeFilePath)) {
      throw new NotFoundException('Mídia não encontrada.');
    }

    const stat = await fs.promises.stat(safeFilePath);
    const fileSize = stat.size;
    const ext = path.extname(filename).toLowerCase();
    const contentType = EXT_MIME_MAP[ext] || 'application/octet-stream';

    res.setHeader('Content-Type', contentType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'");
    res.setHeader('Cache-Control', 'private, max-age=86400');
    res.setHeader('Accept-Ranges', 'bytes');

    if (rangeHeader && rangeHeader.startsWith('bytes=')) {
      const parts = rangeHeader.replace(/bytes=/, '').split('-');
      const start = parseInt(parts[0], 10);
      const end = parts[1] ? parseInt(parts[1], 10) : fileSize - 1;

      if (start >= fileSize || end >= fileSize || start > end) {
        res.status(416); // REQUESTED_RANGE_NOT_SATISFIABLE
        res.setHeader('Content-Range', `bytes */${fileSize}`);
        return res.end();
      }

      const chunkSize = end - start + 1;
      res.status(206); // PARTIAL_CONTENT
      res.setHeader('Content-Range', `bytes ${start}-${end}/${fileSize}`);
      res.setHeader('Content-Length', chunkSize);

      const stream = fs.createReadStream(safeFilePath, { start, end });
      return stream.pipe(res);
    } else {
      res.status(200);
      res.setHeader('Content-Length', fileSize);
      const stream = fs.createReadStream(safeFilePath);
      return stream.pipe(res);
    }
  }
}
