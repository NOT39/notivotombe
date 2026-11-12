import { NextRequest, NextResponse } from 'next/server';
import path from 'node:path';
import fs from 'node:fs';
import { getSession } from '@/lib/auth';
import { getMediaDir } from '@/lib/media';

export const dynamic = 'force-dynamic';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const SAFE_FILENAME_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(jpg|jpeg|png|webp|mp4|webm)$/i;

const EXT_MIME_MAP: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
};

interface RouteParams {
  params: {
    roomId: string;
    filename: string;
  };
}

/**
 * GET /api/media/[roomId]/[filename]
 * Endpoint de acesso e streaming defensivo de mídias validadas (AppSec §4).
 * Inclui cabeçalhos de segurança, suporte a range requests para vídeo e isolamento multitenant.
 */
export async function GET(req: NextRequest, { params }: RouteParams) {
  try {
    const session = await getSession(req);
    if (!session) {
      return NextResponse.json(
        { error: 'Sessão inválida ou não autenticada.' },
        { status: 401 },
      );
    }

    const { roomId, filename } = params;

    // 1. Validação de formato para evitar Directory Traversal e injeção de caminho
    if (!roomId || !UUID_REGEX.test(roomId)) {
      return NextResponse.json(
        { error: 'Identificador de câmara inválido.' },
        { status: 400 },
      );
    }

    if (!filename || !SAFE_FILENAME_REGEX.test(filename)) {
      return NextResponse.json(
        { error: 'Identificador de arquivo inválido ou formato não suportado.' },
        { status: 400 },
      );
    }

    // 2. Isolamento Multitenant: o usuário deve pertencer à mesma sala da mídia
    if (session.roomId !== roomId) {
      return NextResponse.json(
        { error: 'Acesso negado: a mídia não pertence à sua câmara ritual.' },
        { status: 403 },
      );
    }

    // 3. Localização segura no disco
    const roomMediaDir = path.join(getMediaDir(), 'rooms', roomId);
    const safeFilePath = path.join(roomMediaDir, filename);

    // Salvaguarda contra path traversal
    if (!safeFilePath.startsWith(roomMediaDir)) {
      return NextResponse.json({ error: 'Acesso ilegal detectado.' }, { status: 403 });
    }

    if (!fs.existsSync(safeFilePath)) {
      return NextResponse.json({ error: 'Mídia não encontrada.' }, { status: 404 });
    }

    const stat = await fs.promises.stat(safeFilePath);
    const ext = path.extname(filename).toLowerCase();
    const contentType = EXT_MIME_MAP[ext] || 'application/octet-stream';

    // Headers defensivos de segurança (AppSec §4)
    const baseHeaders: Record<string, string> = {
      'Content-Type': contentType,
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'",
      'Cache-Control': 'private, max-age=86400',
      'Accept-Ranges': 'bytes',
    };

    // 4. Suporte a Range Requests (HTTP 206) para streaming de vídeo
    const rangeHeader = req.headers.get('range');
    if (rangeHeader && rangeHeader.startsWith('bytes=')) {
      const parts = rangeHeader.replace(/bytes=/, '').split('-');
      const start = parseInt(parts[0], 10);
      const end = parts[1] ? parseInt(parts[1], 10) : stat.size - 1;

      if (start >= stat.size || end >= stat.size || start > end) {
        return new NextResponse(null, {
          status: 416,
          headers: {
            'Content-Range': `bytes */${stat.size}`,
          },
        });
      }

      const chunkLength = end - start + 1;
      const fileStream = fs.createReadStream(safeFilePath, { start, end });
      const webStream = new ReadableStream({
        start(controller) {
          fileStream.on('data', (chunk) => controller.enqueue(chunk));
          fileStream.on('end', () => controller.close());
          fileStream.on('error', (err) => controller.error(err));
        },
      });

      return new NextResponse(webStream as any, {
        status: 206,
        headers: {
          ...baseHeaders,
          'Content-Range': `bytes ${start}-${end}/${stat.size}`,
          'Content-Length': String(chunkLength),
        },
      });
    }

    // 5. Envio completo do arquivo (HTTP 200)
    const fileStream = fs.createReadStream(safeFilePath);
    const webStream = new ReadableStream({
      start(controller) {
        fileStream.on('data', (chunk) => controller.enqueue(chunk));
        fileStream.on('end', () => controller.close());
        fileStream.on('error', (err) => controller.error(err));
      },
    });

    return new NextResponse(webStream as any, {
      status: 200,
      headers: {
        ...baseHeaders,
        'Content-Length': String(stat.size),
      },
    });
  } catch (err: any) {
    console.error('[API Media Streaming GET Error]:', err);
    return NextResponse.json(
      { error: 'Erro ao transmitir mídia.' },
      { status: 500 },
    );
  }
}
