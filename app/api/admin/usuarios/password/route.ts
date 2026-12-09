import { NextResponse } from 'next/server'
import { z } from 'zod'
import { requireAdmin } from '@/lib/admin-auth'

const cambiarPasswordSchema = z.object({
  id: z.string().uuid('Usuario inválido'),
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
  const auth = await requireAdmin()
  if (!auth.ok) return auth.response

  const parsed = cambiarPasswordSchema.safeParse(await leerJson(request))
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Datos inválidos' },
      { status: 400 }
    )
  }

  const { id, password } = parsed.data
  const { admin } = auth

  const { data: usuario, error: errorUsuario } = await admin
    .from('usuarios')
    .select('id')
    .eq('id', id)
    .maybeSingle()

  if (errorUsuario) {
    console.error('Error consultando el usuario:', errorUsuario)
    return NextResponse.json(
      { error: 'No se pudo cambiar la contraseña' },
      { status: 500 }
    )
  }

  if (!usuario) {
    return NextResponse.json({ error: 'Usuario no encontrado' }, { status: 404 })
  }

  const { error: errorAuth } = await admin.auth.admin.updateUserById(id, {
    password,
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
    .update({ debe_cambiar_password: true })
    .eq('id', id)

  if (errorFlag) {
    console.error('Error marcando el cambio de contraseña:', errorFlag)
    return NextResponse.json(
      { error: 'La contraseña se cambió pero no se pudo marcar para cambio obligatorio' },
      { status: 500 }
    )
  }

  return NextResponse.json({ ok: true })
}
