import { corsHeaders } from './utils.ts';

function unauthorized(message = 'Unauthorized') {
  return new Response(JSON.stringify({ error: message }), {
    status: 401,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

export function assertInternalAuth(req: Request): Response | null {
  const header = req.headers.get('Authorization') ?? '';
  const token = header.replace(/^Bearer\s+/i, '').trim();
  if (!token) return unauthorized('Missing Authorization');

  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  const internalSecret = Deno.env.get('INTERNAL_FUNCTION_SECRET') ?? '';

  // Explicit denylist: never accept publishable/anon tokens for internal calls.
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
  const publishableKey = Deno.env.get('SUPABASE_PUBLISHABLE_KEY') ?? '';
  const publishableKeys = (Deno.env.get('SUPABASE_PUBLISHABLE_KEYS') ?? '')
    .split(',')
    .map((k) => k.trim())
    .filter(Boolean);

  if (
    (anonKey && token === anonKey) ||
    (publishableKey && token === publishableKey) ||
    publishableKeys.includes(token)
  ) {
    return unauthorized('Publishable/anon keys are not accepted for internal functions');
  }

  if (serviceKey && token === serviceKey) return null;
  if (internalSecret && token === internalSecret) return null;

  return unauthorized();
}

export function getInternalCallToken(): string {
  return Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
}
