import 'server-only';
import type { PhoneSessionDto } from '@nagaw/shared';
import { authErrorMessage } from '@/lib/auth/messages';
import type { FormState } from '@/lib/auth/schemas';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export const NOT_CONFIGURED: FormState = {
  status: 'error',
  message:
    'L’authentification n’est pas encore configurée sur cet environnement.',
};

/**
 * Keeps the session the API opened (ADR-058) in the cookies of the site,
 * as a sign-in with Supabase would.
 */
export async function keepSession(
  session: PhoneSessionDto,
): Promise<FormState | null> {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NOT_CONFIGURED;
  const { error } = await supabase.auth.setSession({
    access_token: session.accessToken,
    refresh_token: session.refreshToken,
  });
  if (error) {
    console.error('Session ouverte par l’API refusée', error.code, error);
    return { status: 'error', message: authErrorMessage(error.code) };
  }
  return null;
}
