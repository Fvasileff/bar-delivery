import { NextResponse } from 'next/server'
import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import { z } from 'zod'
import { getSupabaseAdminClient } from '@/lib/supabase-server'

const cambiarPasswordSchema = z.object({
  password: z
    .string()
    .min(8, 'La contraseña debe tener al menos 8 caracteres')
    .max(72, 'La contraseña es demasiado larga'),
})

async function leerJson(request: Request): Promise<unknown> {
  try {
    return await request.json()
  } catch {
    return null
  }
}

export async function POST(request: Request) {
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
    return NextResponse.json({ error: 'No autenticado' }, { status: 401 })
  }

  const parsed = cambiarPasswordSchema.safeParse(await leerJson(request))
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Datos inválidos' },
      { status: 400 }
    )
  }

  const admin = getSupabaseAdminClient()

  const { error: errorAuth } = await admin.auth.admin.updateUserById(user.id, {
    password: parsed.data.password,
  })

  if (errorAuth) {
    console.error('Error actualizando la contraseña:', errorAuth)
    return NextResponse.json(
      { error: errorAuth.message || 'No se pudo cambiar la contraseña' },
      { status: 400 }
    )
  }

  const { error: errorFlag } = await admin
    .from('usuarios')
    .update({ debe_cambiar_password: false })
    .eq('id', user.id)

  if (errorFlag) {
    console.error('Error limpiando el cambio obligatorio:', errorFlag)
    return NextResponse.json(
      { error: 'La contraseña se cambió pero no se pudo actualizar el perfil' },
      { status: 500 }
    )
  }

  return NextResponse.json({ ok: true })
}
