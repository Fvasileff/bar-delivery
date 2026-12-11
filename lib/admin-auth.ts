import type { SupabaseClient, User } from '@supabase/supabase-js'
import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'
import { getSupabaseAdminClient } from '@/lib/supabase-server'
import { esRolValido, puedeGestionarMenu, type Rol } from '@/lib/roles-core'

export interface PerfilAdmin {
  id: string
  email: string
  nombre: string | null
  rol: Rol
  activo: boolean
}

export type SesionAdmin =
  | { ok: true; user: User; admin: SupabaseClient; perfil: PerfilAdmin }
  | { ok: false; response: NextResponse }

export async function getSesionAdmin(): Promise<SesionAdmin> {
  const cookieStore = await cookies()

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll()
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options)
            )
          } catch {
            // En route handlers el refresh de cookies puede fallar sin romper la request.
          }
        },
      },
    }
  )

  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    return {
      ok: false,
      response: NextResponse.json({ error: 'No autenticado' }, { status: 401 }),
    }
  }

  const admin = getSupabaseAdminClient()
  const { data: perfil, error } = await admin
    .from('usuarios')
    .select('id,email,nombre,rol,activo,debe_cambiar_password')
    .eq('id', user.id)
    .maybeSingle()

  if (error) {
    console.error('Error consultando el perfil del usuario:', error)
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'No se pudo validar el usuario' },
        { status: 500 }
      ),
    }
  }

  if (!perfil || !esRolValido(perfil.rol) || perfil.activo !== true) {
    return {
      ok: false,
      response: NextResponse.json({ error: 'Usuario inactivo o sin rol' }, { status: 403 }),
    }
  }

  if (perfil.debe_cambiar_password === true) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          error: 'Debés cambiar tu contraseña antes de continuar',
          code: 'password_change_required',
        },
        { status: 403 }
      ),
    }
  }

  return {
    ok: true,
    user,
    admin,
    perfil: {
      id: perfil.id,
      email: perfil.email ?? user.email ?? '',
      nombre: perfil.nombre ?? null,
      rol: perfil.rol,
      activo: true,
    },
  }
}

export async function requireAdmin(): Promise<SesionAdmin> {
  const sesion = await getSesionAdmin()
  if (!sesion.ok) return sesion

  if (sesion.perfil.rol !== 'admin') {
    return {
      ok: false,
      response: NextResponse.json({ error: 'Sin permisos' }, { status: 403 }),
    }
  }

  return sesion
}

export async function requireGestionVentas(): Promise<SesionAdmin> {
  const sesion = await getSesionAdmin()
  if (!sesion.ok) return sesion

  if (!puedeGestionarMenu(sesion.perfil.rol)) {
    return {
      ok: false,
      response: NextResponse.json({ error: 'Sin permisos' }, { status: 403 }),
    }
  }

  return sesion
}
