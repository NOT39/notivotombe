import { NextRequest, NextResponse } from 'next/server';
import { POST as createRoomPost } from '@/app/api/auth/rooms/create/route';

/**
 * POST /api/rooms
 * Alias de conveniência para criação de câmaras ritualísticas,
 * mapeando name/hostUsername/hostPassword para title/adminUsername/adminPassword se necessário.
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const normalizedBody = {
      title: body.title || body.name,
      adminUsername: body.adminUsername || body.hostUsername,
      adminPassword: body.adminPassword || body.hostPassword,
    };

    const forwardedReq = new NextRequest(req.url, {
      method: 'POST',
      headers: req.headers,
      body: JSON.stringify(normalizedBody),
    });

    return await createRoomPost(forwardedReq);
  } catch (err: any) {
    console.error('[API Rooms Alias POST Error]:', err);
    return NextResponse.json(
      { error: 'Falha ao processar criação de câmara.' },
      { status: 500 },
    );
  }
}
