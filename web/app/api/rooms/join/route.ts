import { NextRequest, NextResponse } from 'next/server';
import { POST as joinRoomPost } from '@/app/api/auth/rooms/join/route';

/**
 * POST /api/rooms/join
 * Alias de conveniência para entrada em câmaras ritualísticas.
 */
export async function POST(req: NextRequest) {
  try {
    return await joinRoomPost(req);
  } catch (err: any) {
    console.error('[API Rooms Join Alias POST Error]:', err);
    return NextResponse.json(
      { error: 'Falha ao processar entrada na câmara.' },
      { status: 500 },
    );
  }
}
