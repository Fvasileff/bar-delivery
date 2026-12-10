import { NextResponse } from 'next/server'
import { z } from 'zod'
import { requireAdmin } from '@/lib/admin-auth'
import { esRolValido, type Rol } from '@/lib/roles-core'

const rolSchema = z.enum(['admin', 'encargado', 'empleado'])

const crearUsuarioSchema = z.object({
  email: z.string().trim().email('Email inválido').max(200),
  nombre: z.string().trim().max(120).optional().nullable(),
  password: z
    .string()
    .min(8, 'La contraseña debe tener al menos 8 caracteres')
    .max(72, 'La contraseña es demasiado larga'),
  rol: rolSchema,
})

const actualizarUsuarioSchema = z
  .object({
    id: z.string().uuid('Usuario inválido'),
    rol: rolSchema.optional(),
    activo: z.boolean().optional(),
    nombre: z.string().trim().max(120).optional().nullable(),
  })
  .refine(
    v => v.rol !== undefined || v.activo !== undefined || v.nombre !== undefined,
    { message: 'No hay cambios para aplicar' }
  )

async function leerJson(request: Request): Promise<unknown> {
  try {
    return await request.json()
  } catch {
    return null
  }
}

export async function GET() {
  const auth = await requireAdmin()
  if (!auth.ok) return auth.response

  const { admin } = auth
  const [{ data: authData, error: authError }, { data: perfiles, error: perfilesError }] =
    await Promise.all([
      admin.auth.admin.listUsers({ page: 1, perPage: 1000 }),
      admin
        .from('usuarios')
        .select('id,email,nombre,rol,activo,debe_cambiar_password,created_at'),
    ])

  if (authError || perfilesError) {
    console.error('Error listando usuarios:', authError ?? perfilesError)
    return NextResponse.json(
      { error: 'No se pudieron cargar los usuarios' },
      { status: 500 }
    )
  }

  const porId = new Map((perfiles ?? []).map(p => [p.id, p]))

  const usuarios = (authData?.users ?? []).map(user => {
    const perfil = porId.get(user.id)
    const rol: Rol = perfil && esRolValido(perfil.rol) ? perfil.rol : 'empleado'
    return {
      id: user.id,
      email: user.email ?? perfil?.email ?? '',
      nombre:
        perfil?.nombre ??
        (typeof user.user_metadata?.nombre === 'string' ? user.user_metadata.nombre : null),
      rol,
      activo: perfil?.activo ?? false,
      debe_cambiar_password: perfil?.debe_cambiar_password ?? false,
      created_at: user.created_at,
    }
  })

  usuarios.sort((a, b) => a.email.localeCompare(b.email))

  return NextResponse.json({ usuarios })
}

export async function POST(request: Request) {
  const auth = await requireAdmin()
  if (!auth.ok) return auth.response

  const parsed = crearUsuarioSchema.safeParse(await leerJson(request))
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Datos inválidos' },
      { status: 400 }
    )
  }

  const { email, nombre, password, rol } = parsed.data
  const { admin } = auth

  const { data: creado, error: errorAuth } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { nombre: nombre ?? '' },
  })

  if (errorAuth || !creado?.user) {
    console.error('Error creando usuario en Auth:', errorAuth)
    return NextResponse.json(
      { error: errorAuth?.message ?? 'No se pudo crear el usuario' },
      { status: 400 }
    )
  }

  const { data: perfil, error: errorPerfil } = await admin
    .from('usuarios')
    .upsert(
      {
        id: creado.user.id,
        email,
        nombre: nombre ?? null,
        rol,
        activo: true,
      },
      { onConflict: 'id' }
    )
    .select('id,email,nombre,rol,activo,debe_cambiar_password,created_at')
    .single()

  if (errorPerfil) {
    console.error('Error guardando el perfil:', errorPerfil)
    await admin.auth.admin.deleteUser(creado.user.id)
    return NextResponse.json(
      { error: 'No se pudo guardar el perfil del usuario' },
      { status: 500 }
    )
  }

  return NextResponse.json({ usuario: perfil }, { status: 201 })
}

export async function PATCH(request: Request) {
  const auth = await requireAdmin()
  if (!auth.ok) return auth.response

  const parsed = actualizarUsuarioSchema.safeParse(await leerJson(request))
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Datos inválidos' },
      { status: 400 }
    )
  }

  const { id, rol, activo, nombre } = parsed.data

  if (
    id === auth.user.id &&
    ((rol !== undefined && rol !== 'admin') || activo === false)
  ) {
    return NextResponse.json(
      { error: 'No podés modificarte el rol ni desactivar tu propia cuenta' },
      { status: 400 }
    )
  }

  const { data: actual, error: errorActual } = await auth.admin
    .from('usuarios')
    .select('id,rol,activo')
    .eq('id', id)
    .maybeSingle()

  if (errorActual) {
    console.error('Error consultando el usuario:', errorActual)
    return NextResponse.json(
      { error: 'No se pudo actualizar el usuario' },
      { status: 500 }
    )
  }

  if (!actual) {
    return NextResponse.json({ error: 'Usuario no encontrado' }, { status: 404 })
  }

  const dejaDeSerAdminActivo =
    actual.rol === 'admin' &&
    actual.activo === true &&
    ((rol !== undefined && rol !== 'admin') || activo === false)

  if (dejaDeSerAdminActivo) {
    const { count, error: errorCount } = await auth.admin
      .from('usuarios')
      .select('id', { count: 'exact', head: true })
      .eq('rol', 'admin')
      .eq('activo', true)
      .neq('id', id)

    if (errorCount) {
      console.error('Error contando administradores:', errorCount)
      return NextResponse.json(
        { error: 'No se pudo actualizar el usuario' },
        { status: 500 }
      )
    }

    if ((count ?? 0) === 0) {
      return NextResponse.json(
        {
          error:
            'No podés desactivar ni degradar al último administrador activo',
        },
        { status: 403 }
      )
    }
  }

  const cambios: Record<string, unknown> = {}
  if (rol !== undefined) cambios.rol = rol
  if (activo !== undefined) cambios.activo = activo
  if (nombre !== undefined) cambios.nombre = nombre

  const { data: perfil, error } = await auth.admin
    .from('usuarios')
    .update(cambios)
    .eq('id', id)
    .select('id,email,nombre,rol,activo,debe_cambiar_password,created_at')
    .maybeSingle()

  if (error) {
    console.error('Error actualizando usuario:', error)
    return NextResponse.json(
      { error: 'No se pudo actualizar el usuario' },
      { status: 500 }
    )
  }

  if (!perfil) {
    return NextResponse.json({ error: 'Usuario no encontrado' }, { status: 404 })
  }

  return NextResponse.json({ usuario: perfil })
}
