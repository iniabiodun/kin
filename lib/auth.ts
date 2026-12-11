import { SignJWT, jwtVerify } from 'jose';
import { cookies } from 'next/headers';
import { NextRequest } from 'next/server';

const JWT_SECRET = new TextEncoder().encode(
  process.env.JWT_SECRET || 'kin-secret-change-in-production'
);

const PASSCODE = process.env.AUTH_PASSCODE || 'writing-is-thinking';
const API_TOKEN = process.env.API_TOKEN || 'ellis-api-token';

export async function createSession(): Promise<string> {
  const token = await new SignJWT({ authenticated: true })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('30d')
    .sign(JWT_SECRET);
  
  return token;
}

export async function verifySession(token: string): Promise<boolean> {
  try {
    await jwtVerify(token, JWT_SECRET);
    return true;
  } catch {
    return false;
  }
}

export function validatePasscode(input: string): boolean {
  return input === PASSCODE;
}

export function validateApiToken(token: string): boolean {
  return token === API_TOKEN;
}

export async function getAuthFromCookies(): Promise<boolean> {
  const cookieStore = await cookies();
  const sessionCookie = cookieStore.get('session');
  
  if (!sessionCookie?.value) {
    return false;
  }
  
  return verifySession(sessionCookie.value);
}

export async function getAuthFromRequest(request: NextRequest): Promise<boolean> {
  const authHeader = request.headers.get('authorization');
  
  if (authHeader?.startsWith('Bearer ')) {
    const token = authHeader.slice(7);
    if (validateApiToken(token)) {
      return true;
    }
    return verifySession(token);
  }
  
  const sessionCookie = request.cookies.get('session');
  if (sessionCookie?.value) {
    return verifySession(sessionCookie.value);
  }
  
  return false;
}
