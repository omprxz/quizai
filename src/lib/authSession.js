import { auth } from '@/auth';
import { AppError } from '@/lib/errors';

/**
 * Retrieve the currently authenticated user from the Auth.js session.
 * Returns null if unauthenticated.
 */
export async function getSessionUser() {
  const session = await auth();
  if (!session?.user?.id) {
    return null;
  }
  return {
    id: session.user.id,
    name: session.user.name || '',
    email: session.user.email || '',
    image: session.user.image || null,
    role: session.user.role || 'user',
  };
}

/**
 * Require an authenticated user for API routes, throwing a standardized 401 AppError.
 */
export async function requireSessionUser() {
  const user = await getSessionUser();
  if (!user) {
    throw new AppError('Authentication required', {
      status: 401,
      code: 'UNAUTHORIZED',
    });
  }
  return user;
}
