import { NextResponse } from 'next/server';
import { clearSessionCookie } from '@/lib/auth';

export async function POST() {
  try {
    await clearSessionCookie();
    return NextResponse.json({
      success: true,
      message: 'Sessão encerrada com sucesso.',
    });
  } catch (err: any) {
    console.error('[API Logout Error]:', err);
    return NextResponse.json(
      { error: 'Falha ao encerrar sessão.' },
      { status: 500 },
    );
  }
}
