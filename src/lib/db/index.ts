import 'server-only';
import { createClient, type PostgrestError, type SupabaseClient } from '@supabase/supabase-js';
import { parseRpcDomainError, ServiceUnavailableError } from '@/lib/errors';

export { ServiceUnavailableError };

declare global {
  var __restroSupabaseAdmin: SupabaseClient | undefined;
}

export function isDatabaseConfigured(): boolean {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !serviceRoleKey) return false;
  if (
    url.includes('your-project-ref') ||
    url.includes('placeholder.supabase.co') ||
    serviceRoleKey.includes('your_supabase_service_role_key')
  ) {
    return false;
  }
  return true;
}

export function getSupabaseDb(): SupabaseClient | null {
  if (!isDatabaseConfigured()) return null;

  if (globalThis.__restroSupabaseAdmin) {
    return globalThis.__restroSupabaseAdmin;
  }

  const client = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!.trim(),
    process.env.SUPABASE_SERVICE_ROLE_KEY!.trim(),
    {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    }
  );

  globalThis.__restroSupabaseAdmin = client;
  return client;
}

export function requireSupabaseDb(): SupabaseClient {
  const client = getSupabaseDb();
  if (!client) {
    throw new ServiceUnavailableError(
      'Supabase database is not configured. Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local.'
    );
  }
  return client;
}

export function throwSupabaseError(error: PostgrestError, context = 'database'): never {
  const domainErr = parseRpcDomainError(error.message);
  if (domainErr) {
    throw domainErr;
  }
  console.error(`[RestroOS Supabase Error:${context}]`, {
    code: error.code,
    message: error.message,
  });
  throw new Error(`Database operation failed (${context}).`);
}

export function unwrapData<T>(
  result: { data: T | null; error: PostgrestError | null },
  context?: string
): T {
  if (result.error) {
    throwSupabaseError(result.error, context);
  }
  if (result.data === null || result.data === undefined) {
    throw new Error(`Expected data from Supabase (${context ?? 'query'}).`);
  }
  return result.data;
}

export function unwrapMaybe<T>(
  result: { data: T | null; error: PostgrestError | null },
  context?: string
): T | null {
  if (result.error) {
    throwSupabaseError(result.error, context);
  }
  return result.data ?? null;
}

export function unwrapList<T>(
  result: { data: T[] | null; error: PostgrestError | null },
  context?: string
): T[] {
  if (result.error) {
    throwSupabaseError(result.error, context);
  }
  return result.data ?? [];
}

export function unwrapVoid(result: { error: PostgrestError | null }, context?: string): void {
  if (result.error) {
    throwSupabaseError(result.error, context);
  }
}
