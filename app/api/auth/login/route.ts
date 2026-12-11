import { NextRequest, NextResponse } from 'next/server';
import { createSession, validatePasscode } from '@/lib/auth';

export async function POST(request: NextRequest) {
  try {
    const { passcode } = await request.json();

    if (!validatePasscode(passcode)) {
      return NextResponse.json({ error: 'Invalid passcode' }, { status: 401 });
    }

    const token = await createSession();

    const response = NextResponse.json({ success: true });
    response.cookies.set('session', token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 60 * 60 * 24 * 30,
      path: '/',
    });

    return response;
  } catch {
    return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  }
}
