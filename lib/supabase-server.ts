import { createClient, type SupabaseClient } from '@supabase/supabase-js'

function requireEnv(name: string) {
  const value = process.env[name]
  if (!value) {
    throw new Error(`Falta la variable de entorno ${name}`)
  }
  return value
}

let cached: SupabaseClient | null = null

// Cliente con la secret key (equivalente a service_role). Bypassea RLS y sólo
// debe usarse en el servidor. El endpoint público es el único punto de entrada
// y recalcula/valida todo antes de escribir, por eso es seguro usarlo aquí.
export function getSupabaseAdminClient() {
  if (cached) return cached
  cached = createClient(
    requireEnv('NEXT_PUBLIC_SUPABASE_URL'),
    requireEnv('SUPABASE_SECRET_KEY'),
    { auth: { persistSession: false, autoRefreshToken: false } }
  )
  return cached
}
