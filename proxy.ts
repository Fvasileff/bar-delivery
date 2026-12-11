import { NextRequest, NextResponse } from 'next/server'
import { createServerClient } from '@supabase/ssr'

async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl

  if (!pathname.startsWith('/admin') || pathname.startsWith('/admin/login')) {
    return NextResponse.next()
  }

  const response = NextResponse.next()

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options)
          )
        },
      },
    }
  )

  const { data: { user } } = await supabase.auth.getUser()

  if (!user) {
    return NextResponse.redirect(new URL('/admin/login', request.url))
  }

  const { data: perfil, error } = await supabase
    .from('usuarios')
    .select('activo,debe_cambiar_password')
    .eq('id', user.id)
    .maybeSingle()

  if (error || !perfil?.activo) {
    return NextResponse.redirect(new URL('/admin/login?inactivo=1', request.url))
  }

  // Si debe cambiar la contraseña, sólo puede acceder a la pantalla de
  // restablecer (que ya sale por el early-return de /admin/login).
  if (perfil.debe_cambiar_password === true) {
    return NextResponse.redirect(
      new URL('/admin/login/restablecer?forzado=1', request.url)
    )
  }

  return response
}

export default proxy

export const config = {
  matcher: ['/admin/:path*']
}