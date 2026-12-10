import { supabase } from '@/lib/supabase'
import { esRolValido, type Rol } from '@/lib/roles-core'

export * from '@/lib/roles-core'

export async function obtenerRolActual(): Promise<Rol | null> {
  const { data, error } = await supabase.rpc('rol_actual')
  if (error) {
    console.error('Error obteniendo el rol del usuario:', error)
    return null
  }
  return esRolValido(data) ? data : null
}
