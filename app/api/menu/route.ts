import { NextResponse } from 'next/server'
import { getSupabaseAdminClient } from '@/lib/supabase-server'

export async function GET() {
  const supabase = getSupabaseAdminClient()

  const { data: categorias, error: errorCats } = await supabase
    .from('categorias')
    .select('*')
    .eq('activo', true)
    .order('orden', { ascending: true })

  const { data: productos, error: errorProds } = await supabase
    .from('productos')
    .select('*')
    .eq('activo', true)
    .order('orden', { ascending: true })

  const { data: configuracion, error: errorConfig } = await supabase
    .from('configuracion')
    .select('*')
    .single()

  if (errorCats || errorProds || errorConfig) {
    return NextResponse.json({ error: 'Error al obtener el menú' }, { status: 500 })
  }

  return NextResponse.json({ categorias, productos, configuracion })
}
