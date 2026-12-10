import { supabase } from '@/lib/supabase'

export type Rol = 'admin' | 'encargado' | 'empleado'

export type AdminTab =
  | 'productos'
  | 'categorias'
  | 'pedidos'
  | 'ventas'
  | 'config'
  | 'usuarios'

const ROLES: Rol[] = ['admin', 'encargado', 'empleado']

export function esRolValido(valor: unknown): valor is Rol {
  return typeof valor === 'string' && ROLES.includes(valor as Rol)
}

export async function obtenerRolActual(): Promise<Rol | null> {
  const { data, error } = await supabase.rpc('rol_actual')
  if (error) {
    console.error('Error obteniendo el rol del usuario:', error)
    return null
  }
  return esRolValido(data) ? data : null
}

export function esAdmin(rol: Rol | null): boolean {
  return rol === 'admin'
}

export function puedeGestionarMenu(rol: Rol | null): boolean {
  return rol === 'admin' || rol === 'encargado'
}

export function puedeVerTab(rol: Rol | null, tab: AdminTab): boolean {
  if (!rol) return false
  if (tab === 'pedidos') return true
  if (tab === 'productos' || tab === 'categorias' || tab === 'config') {
    return puedeGestionarMenu(rol)
  }
  if (tab === 'ventas' || tab === 'usuarios') return requiereGestionVentas(rol)
  return false
}

export function tabInicial(rol: Rol | null): AdminTab {
  return puedeGestionarMenu(rol) ? 'productos' : 'pedidos'
}

export function requiereGestionVentas(rol: Rol | null): boolean {
  return rol === 'admin' || rol === 'encargado'
}

export function etiquetaRol(rol: Rol): string {
  if (rol === 'admin') return 'Administrador'
  if (rol === 'encargado') return 'Encargado'
  return 'Empleado'
}
