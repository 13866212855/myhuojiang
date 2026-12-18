import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export async function GET() {
  return NextResponse.json({
    ok: true,
    name: '教师获奖材料管理系统',
    time: new Date().toISOString(),
  });
}
