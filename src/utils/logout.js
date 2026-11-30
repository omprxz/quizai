'use client';
import { signOut } from 'next-auth/react';
import showToast from '@/components/showToast';
import { useState } from 'react';

export default function useLogout() {
  const [loggingOut, setLoggingOut] = useState(false);

  const logOut = async () => {
    setLoggingOut(true);
    try {
      await signOut({ redirect: false });
      await fetch('/api/logout', { method: 'POST' });
      if (typeof window !== 'undefined') {
        localStorage.removeItem('authToken');
        window.location.assign(new URL('/login', window.location.origin).toString());
      }
    } catch (error) {
      console.error('Logout error:', error);
      showToast.error('Failed to logout');
      setLoggingOut(false);
    }
  };

  return { logOut, loggingOut };
}
