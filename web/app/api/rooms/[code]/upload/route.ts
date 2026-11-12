import { NextRequest, NextResponse } from 'next/server';
import path from 'node:path';
import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import { fileTypeFromBuffer } from 'file-type';
import { db } from '@/lib/db';
import { getSession } from '@/lib/auth';
import {
  getMediaDir,
  MAX_PHOTO_BYTES,
  MAX_VIDEO_BYTES,
  ALLOWED_IMAGE_MIMES,
  ALLOWED_VIDEO_MIMES,
} from '@/lib/media';

export const dynamic = 'force-dynamic';

interface RouteParams {
  params: {
    code: string;
  };
}

/**
 * POST /api/rooms/[code]/upload
 * Endpoint de upload seguro de mídias para comprovação de desafios (D-05 e RNF-04/12).
 * Validação por magic numbers (file-type), limites de 5MB (foto) / 50MB (vídeo)
 * e armazenamento sob UUID em diretório isolado por câmara.
 */
export async function POST(req: NextRequest, { params }: RouteParams) {
  try {
    const session = await getSession(req);
    if (!session) {
      return NextResponse.json(
        { error: 'Sessão inválida ou não autenticada.' },
        { status: 401 },
      );
    }

    const roomCode = params.code?.toUpperCase();
    const client = await db.connect();
    let room: { id: string; expires_at: Date };

    try {
      const roomRes = await client.query(
        `SELECT id, expires_at FROM rooms WHERE code = $1`,
        [roomCode],
      );

      if (roomRes.rows.length === 0) {
        return NextResponse.json({ error: 'Câmara não encontrada.' }, { status: 404 });
      }

      room = roomRes.rows[0];
      if (session.roomId !== room.id) {
        return NextResponse.json(
          { error: 'Não tens autoridade nesta câmara.' },
          { status: 403 },
        );
      }

      if (new Date(room.expires_at).getTime() < Date.now()) {
        return NextResponse.json({ error: 'Câmara ritual expirada.' }, { status: 410 });
      }
    } finally {
      client.release();
    }

    // Leitura do FormData multipart
    let formData: FormData;
    try {
      formData = await req.formData();
    } catch {
      return NextResponse.json(
        { error: 'Corpo da requisição inválido. Envie como multipart/form-data.' },
        { status: 400 },
      );
    }

    const file = formData.get('file');
    if (!file || !(file instanceof Blob)) {
      return NextResponse.json(
        { error: 'Campo "file" ausente ou inválido.' },
        { status: 400 },
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    // Verificação de teto global defensivo
    if (buffer.length === 0) {
      return NextResponse.json(
        { error: 'Arquivo vazio não permitido.' },
        { status: 400 },
      );
    }

    if (buffer.length > MAX_VIDEO_BYTES) {
      return NextResponse.json(
        { error: 'O arquivo excede o limite máximo global de 50 MB.' },
        { status: 413 },
      );
    }

    // Validação estrita via Magic Numbers (file-type)
    const detected = await fileTypeFromBuffer(buffer);
    if (!detected) {
      return NextResponse.json(
        {
          error:
            'Formato de arquivo não reconhecido ou corrompido. Extensões forjadas são bloqueadas.',
        },
        { status: 415 },
      );
    }

    const isImage = (ALLOWED_IMAGE_MIMES as readonly string[]).includes(detected.mime);
    const isVideo = (ALLOWED_VIDEO_MIMES as readonly string[]).includes(detected.mime);

    if (!isImage && !isVideo) {
      return NextResponse.json(
        {
          error: `Tipo de mídia (${detected.mime}) não permitido. Apenas JPEG, PNG, WebP, MP4 e WebM são aceitos.`,
        },
        { status: 415 },
      );
    }

    // Validação de limite por tipo de mídia (D-05)
    if (isImage && buffer.length > MAX_PHOTO_BYTES) {
      return NextResponse.json(
        { error: 'Fotos não podem exceder o teto de 5 MB (D-05).' },
        { status: 413 },
      );
    }

    if (isVideo && buffer.length > MAX_VIDEO_BYTES) {
      return NextResponse.json(
        { error: 'Vídeos não podem exceder o teto de 50 MB (D-05).' },
        { status: 413 },
      );
    }

    // Geração de nome imprevisível: UUID.ext
    const filename = `${randomUUID()}.${detected.ext}`;
    const roomMediaDir = path.join(getMediaDir(), 'rooms', room.id);

    await fs.promises.mkdir(roomMediaDir, { recursive: true });
    const targetPath = path.join(roomMediaDir, filename);

    await fs.promises.writeFile(targetPath, buffer);

    const mediaPath = `/api/media/${room.id}/${filename}`;

    return NextResponse.json(
      {
        message: 'Mídia enviada e validada com sucesso.',
        media_path: mediaPath,
        filename,
        mime: detected.mime,
        size: buffer.length,
        type: isImage ? 'photo' : 'video',
      },
      { status: 201 },
    );
  } catch (err: any) {
    console.error('[API Upload POST Error]:', err);
    return NextResponse.json(
      { error: 'Erro ao processar upload de mídia.' },
      { status: 500 },
    );
  }
}
