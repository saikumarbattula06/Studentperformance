import { NextResponse } from 'next/server';
import { prisma } from '@/server/lib/prisma';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return NextResponse.json({
      status: 'ok',
      database: 'connected',
      runtime: 'nextjs-app-router',
      timestamp: new Date().toISOString(),
    });
  } catch {
    return NextResponse.json(
      {
        status: 'error',
        database: 'disconnected',
        runtime: 'nextjs-app-router',
        timestamp: new Date().toISOString(),
      },
      { status: 503 }
    );
  }
}
