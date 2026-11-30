import { cookies } from 'next/headers';
import { signOut } from '@/auth';
import { apiSuccess } from '@/lib/errors';

async function clearAllAuthCookies() {
  const cookieStore = await cookies();
  for (const name of [
    'token',
    'authjs.session-token',
    '__Secure-authjs.session-token',
    'next-auth.session-token',
    '__Secure-next-auth.session-token',
  ]) {
    cookieStore.set(name, '', {
      maxAge: 0,
      path: '/',
      httpOnly: true,
      sameSite: 'lax',
      ...(name.startsWith('__Secure-') ? { secure: true } : {}),
    });
  }
}

export async function POST() {
  try {
    await signOut({ redirect: false });
  } catch {
    // Ignore if invoked outside request context
  }
  await clearAllAuthCookies();
  return apiSuccess({}, { message: 'Logged out successfully' });
}

export async function GET() {
  return POST();
}
