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
import {
  globalLimitViolation,
  photoLimitViolation,
  resolveMediaLimits,
  videoLimitViolation,
} from './media-limits';

export const ALLOWED_IMAGE_MIMES = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

export const ALLOWED_VIDEO_MIMES = [
  'video/mp4',
  'video/webm',
  'video/quicktime',
] as const;

export const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const SAFE_FILENAME_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|jpeg|png|webp|mp4|webm|mov)$/i;

export const MEDIA_PATH_REGEX =
  /^\/api\/media\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(?:jpg|jpeg|png|webp|mp4|webm|mov))$/i;

function sanitizeSlug(value: string, fallback: string, maxLen = 32): string {
  const normalized = (value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, maxLen);
  return normalized || fallback;
}

const EXT_MIME_MAP: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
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

    const limits = resolveMediaLimits(process.env);
    const globalViolation = globalLimitViolation(buffer.length, limits);
    if (globalViolation) {
      throw new PayloadTooLargeException(globalViolation);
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
        `Tipo de mídia (${detected.mime}) não permitido. Apenas JPEG, PNG, WebP, MP4, WebM e MOV são aceitos.`,
      );
    }

    if (isImage) {
      const photoViolation = photoLimitViolation(buffer.length, limits);
      if (photoViolation) {
        throw new PayloadTooLargeException(photoViolation);
      }
    }

    if (isVideo) {
      const videoViolation = videoLimitViolation(buffer.length, limits);
      if (videoViolation) {
        throw new PayloadTooLargeException(videoViolation);
      }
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
    download?: string,
  ) {
    if (!roomId || !UUID_REGEX.test(roomId)) {
      throw new BadRequestException('Identificador de câmara inválido.');
    }

    if (!filename || !SAFE_FILENAME_REGEX.test(filename)) {
      throw new BadRequestException(
        'Identificador de arquivo inválido ou formato não suportado.',
      );
    }

    const isDownload = download === '1' || download === 'true';

    if (session.roomId !== roomId) {
      throw new ForbiddenException(
        'Acesso negado: a mídia não pertence à sua câmara ritual.',
      );
    }

    if (isDownload && session.role !== 'admin' && session.role !== 'moderator') {
      throw new ForbiddenException(
        'Apenas Mestres e Moderadores podem baixar provas individualmente.',
      );
    }

    const resolvedRoomDir = path.resolve(getMediaDir(), 'rooms', roomId);
    const resolvedFilePath = path.resolve(resolvedRoomDir, filename);

    if (!resolvedFilePath.startsWith(resolvedRoomDir + path.sep)) {
      throw new ForbiddenException('Acesso ilegal detectado.');
    }

    let stat: fs.Stats;
    try {
      stat = await fs.promises.lstat(resolvedFilePath);
    } catch {
      throw new NotFoundException('Mídia não encontrada.');
    }

    if (!stat.isFile() || stat.isSymbolicLink()) {
      throw new ForbiddenException('Acesso ilegal detectado.');
    }

    const fileSize = stat.size;
    const ext = path.extname(filename).toLowerCase();
    const contentType = EXT_MIME_MAP[ext] || 'application/octet-stream';

    res.setHeader('Content-Type', contentType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'");

    const pipeStreamWithErrorHandling = (stream: fs.ReadStream) => {
      stream.on('error', () => {
        if (!res.headersSent) {
          res.status(500).end();
        } else {
          res.destroy();
        }
      });
      return stream.pipe(res);
    };

    if (isDownload) {
      const safeName = filename.replace(/[^a-zA-Z0-9._-]/g, '_');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="prova-${safeName}"`,
      );
      res.setHeader('Cache-Control', 'private, no-store');
      res.status(200);
      res.setHeader('Content-Length', fileSize);
      return pipeStreamWithErrorHandling(fs.createReadStream(resolvedFilePath));
    }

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

      return pipeStreamWithErrorHandling(
        fs.createReadStream(resolvedFilePath, { start, end }),
      );
    } else {
      res.status(200);
      res.setHeader('Content-Length', fileSize);
      return pipeStreamWithErrorHandling(fs.createReadStream(resolvedFilePath));
    }
  }

  private async resolveRoomMediaFiles(roomId: string) {
    const { rows } = await this.db.query(
      `SELECT s.id, s.media_path, s.status, s.created_at,
              u.username,
              c.title AS challenge_title
         FROM submissions s
         JOIN room_users u ON u.id = s.user_id
         JOIN challenges c ON c.id = s.challenge_id
        WHERE s.room_id = $1
          AND s.proof_type = 'media'
          AND s.media_path IS NOT NULL
        ORDER BY s.created_at ASC, s.id ASC`,
      [roomId],
    );

    const resolvedRoomDir = path.resolve(getMediaDir(), 'rooms', roomId);
    const validFiles: Array<{
      filePath: string;
      size: number;
      entryName: string;
    }> = [];
    let totalBytes = 0;
    let missingFilesCount = 0;

    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const match =
        typeof row.media_path === 'string'
          ? MEDIA_PATH_REGEX.exec(row.media_path.trim())
          : null;

      if (!match || match[1].toLowerCase() !== roomId.toLowerCase()) {
        missingFilesCount++;
        continue;
      }

      const filename = match[2];
      const resolvedFilePath = path.resolve(resolvedRoomDir, filename);

      if (!resolvedFilePath.startsWith(resolvedRoomDir + path.sep)) {
        missingFilesCount++;
        continue;
      }

      let stat: fs.Stats;
      try {
        stat = await fs.promises.lstat(resolvedFilePath);
      } catch {
        missingFilesCount++;
        continue;
      }

      if (!stat.isFile() || stat.isSymbolicLink()) {
        missingFilesCount++;
        continue;
      }

      const idx = String(validFiles.length + 1).padStart(3, '0');
      const challengeSlug = sanitizeSlug(row.challenge_title, 'desafio');
      const usernameSlug = sanitizeSlug(row.username, 'iniciado');
      const statusSlug = sanitizeSlug(row.status, 'pendente', 16);
      const shortId = String(row.id || '')
        .replace(/[^a-zA-Z0-9]/g, '')
        .slice(0, 8) || idx;
      const ext = path.extname(filename).toLowerCase();
      const rawEntry = `${idx}_${challengeSlug}_${usernameSlug}_${statusSlug}_${shortId}${ext}`;
      const entryName = rawEntry.replace(/[^a-zA-Z0-9._-]/g, '_');

      validFiles.push({
        filePath: resolvedFilePath,
        size: stat.size,
        entryName,
      });
      totalBytes += stat.size;
    }

    return { validFiles, totalBytes, missingFilesCount };
  }

  async getRoomMediaSummary(roomCode: string, session: SessionPayload) {
    const room = await this.getValidRoom(roomCode);

    if (session.roomId !== room.id || session.role !== 'admin') {
      throw new ForbiddenException(
        'Apenas o Mestre da câmara pode consultar o resumo de mídias.',
      );
    }

    const { validFiles, totalBytes, missingFilesCount } =
      await this.resolveRoomMediaFiles(room.id);

    return {
      hasMedia: validFiles.length > 0,
      fileCount: validFiles.length,
      totalBytes,
      missingFilesCount,
    };
  }

  async downloadAllRoomMedia(
    roomCode: string,
    session: SessionPayload,
    res: Response,
  ) {
    const room = await this.getValidRoom(roomCode);

    if (session.roomId !== room.id || session.role !== 'admin') {
      throw new ForbiddenException(
        'Apenas o Mestre da câmara pode baixar todas as mídias.',
      );
    }

    const { validFiles } = await this.resolveRoomMediaFiles(room.id);

    if (validFiles.length === 0) {
      throw new NotFoundException(
        'Nenhuma mídia submetida encontrada nesta câmara para download.',
      );
    }

    const safeRoomCode = String(room.code || 'CAMARA').replace(
      /[^a-zA-Z0-9._-]/g,
      '_',
    );

    res.status(200);
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="notivotombe-${safeRoomCode}-midias.zip"`,
    );
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'");
    res.setHeader('Cache-Control', 'private, no-store');

    const { ZipArchive } = await (Function(
      'return import("archiver")',
    )() as Promise<typeof import('archiver')>);
    const archive = new ZipArchive({ store: true });
    let archiveFinalized = false;

    archive.on('end', () => {
      archiveFinalized = true;
    });

    archive.on('warning', (err) => {
      if (err.code !== 'ENOENT') {
        if (!res.headersSent) {
          res.status(500).end();
        } else {
          res.destroy(err);
        }
      }
    });

    archive.on('error', (err) => {
      if (!res.headersSent) {
        res.status(500).json({ message: 'Falha ao gerar arquivo ZIP.' });
      } else {
        res.destroy(err);
      }
    });

    res.on('close', () => {
      if (!archiveFinalized && !res.writableEnded) {
        archive.abort();
      }
    });

    archive.pipe(res);

    for (const file of validFiles) {
      archive.file(file.filePath, { name: file.entryName });
    }

    await archive.finalize();
  }
}
