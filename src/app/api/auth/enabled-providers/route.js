import { NextResponse } from 'next/server';
import { getEnabledOAuthProviders } from '@/lib/env';

export async function GET() {
  return NextResponse.json({
    success: true,
    providers: getEnabledOAuthProviders(),
  });
}
