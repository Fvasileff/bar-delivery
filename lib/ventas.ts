import { MESES, parseYMD, sumarDiasYMD, ymdTucuman } from '@/lib/fechas'

export interface VentaItem {
  nombre: string
  cantidad: number
  precio: number
}

export interface PedidoVenta {
  id: number
  total: number
  envio: number
  metodo_pago: 'efectivo' | 'transferencia' | null
  created_at: string
  pedido_items: VentaItem[]
}

export interface Gasto {
  id: number
  fecha: string
  concepto: string
  categoria: string
  monto: number
  metodo_pago: string
  notas: string | null
  created_at: string
}

export interface Arqueo {
  id: number
  periodo_tipo: string
  desde: string
  hasta: string
  fondo_inicial: number
  ventas_total: number
  ventas_efectivo: number
  ventas_transferencia: number
  ventas_sin_especificar: number
  ventas_envio: number
  gastos_total: number
  gastos_efectivo: number
  gastos_transferencia: number
  efectivo_esperado: number
  efectivo_contado: number | null
  diferencia: number | null
  resultado: number
  notas: string | null
  anulado: boolean
  motivo_anulacion: string | null
  anulado_por: string | null
  anulado_at: string | null
  created_at: string
}

export const CATEGORIAS_GASTO = [
  { valor: 'insumos', etiqueta: 'Insumos / mercadería' },
  { valor: 'sueldos', etiqueta: 'Sueldos' },
  { valor: 'alquiler', etiqueta: 'Alquiler' },
  { valor: 'servicios', etiqueta: 'Servicios' },
  { valor: 'impuestos', etiqueta: 'Impuestos' },
  { valor: 'otros', etiqueta: 'Otros' },
] as const

export function etiquetaCategoriaGasto(categoria: string | null | undefined) {
  return CATEGORIAS_GASTO.find(c => c.valor === categoria)?.etiqueta ?? (categoria || 'Otros')
}

export function etiquetaMetodoPago(metodo: string | null | undefined) {
  if (metodo === 'efectivo') return 'Efectivo'
  if (metodo === 'transferencia') return 'Transferencia'
  return 'Sin especificar'
}

export function resumirVentas(peds: PedidoVenta[]) {
  let total = 0, efectivo = 0, transferencia = 0, sinEspecificar = 0, envio = 0
  let sinEspecificarCantidad = 0
  peds.forEach(p => {
    const t = p.total || 0
    total += t
    envio += p.envio || 0
    if (p.metodo_pago === 'efectivo') efectivo += t
    else if (p.metodo_pago === 'transferencia') transferencia += t
    else { sinEspecificar += t; sinEspecificarCantidad += 1 }
  })
  return { total, efectivo, transferencia, sinEspecificar, sinEspecificarCantidad, envio, pedidos: peds.length }
}

export function resumirGastos(lista: Gasto[]) {
  let total = 0, efectivo = 0, transferencia = 0
  lista.forEach(g => {
    const monto = Number(g.monto) || 0
    total += monto
    if (g.metodo_pago === 'efectivo') efectivo += monto
    else if (g.metodo_pago === 'transferencia') transferencia += monto
  })
  return { total, efectivo, transferencia, cantidad: lista.length }
}

export function topProductos(peds: PedidoVenta[]) {
  const mapa: Record<string, { nombre: string; cantidad: number; total: number }> = {}
  peds.forEach(p => (p.pedido_items || []).forEach(item => {
    if (!mapa[item.nombre]) mapa[item.nombre] = { nombre: item.nombre, cantidad: 0, total: 0 }
    mapa[item.nombre].cantidad += item.cantidad
    mapa[item.nombre].total += item.precio * item.cantidad
  }))
  return Object.values(mapa).sort((a, b) => b.cantidad - a.cantidad)
}

export function puntosVentas(peds: PedidoVenta[], desde: string, hasta: string) {
  const desdeMs = parseYMD(desde)
  const hastaMs = parseYMD(hasta)
  if (desdeMs === null || hastaMs === null) return { puntos: [], porMes: false }
  const dias = Math.round((hastaMs - desdeMs) / 86400000) + 1
  const porMes = dias > 62
  const acumulado = new Map<string, number>()
  peds.forEach(p => {
    const ymd = ymdTucuman(p.created_at)
    const key = porMes ? ymd.slice(0, 7) : ymd
    acumulado.set(key, (acumulado.get(key) || 0) + (p.total || 0))
  })

  const puntos: { label: string; valor: number }[] = []
  if (porMes) {
    const finY = Number(hasta.slice(0, 4))
    const finM = Number(hasta.slice(5, 7))
    let y = Number(desde.slice(0, 4))
    let m = Number(desde.slice(5, 7))
    while (y < finY || (y === finY && m <= finM)) {
      const key = `${y}-${String(m).padStart(2, '0')}`
      puntos.push({ label: MESES[m - 1], valor: acumulado.get(key) || 0 })
      m += 1
      if (m > 12) { m = 1; y += 1 }
    }
  } else {
    for (let cursor = desde; cursor <= hasta; cursor = sumarDiasYMD(cursor, 1)) {
      const label = `${cursor.slice(8, 10)}/${cursor.slice(5, 7)}`
      puntos.push({ label, valor: acumulado.get(cursor) || 0 })
    }
  }
  return { puntos, porMes }
}

export interface DesgloseItem {
  clave: string
  etiqueta: string
  total: number
  cantidad: number
}

export function desgloseGastosPorCategoria(lista: Gasto[]): DesgloseItem[] {
  const mapa = new Map<string, { total: number; cantidad: number }>()
  lista.forEach(g => {
    const clave = g.categoria || 'otros'
    const actual = mapa.get(clave) ?? { total: 0, cantidad: 0 }
    actual.total += Number(g.monto) || 0
    actual.cantidad += 1
    mapa.set(clave, actual)
  })
  return [...mapa.entries()]
    .map(([clave, datos]) => ({
      clave,
      etiqueta: etiquetaCategoriaGasto(clave),
      total: datos.total,
      cantidad: datos.cantidad,
    }))
    .sort((a, b) => b.total - a.total)
}

export function desgloseGastosPorDia(lista: Gasto[]): DesgloseItem[] {
  const mapa = new Map<string, { total: number; cantidad: number }>()
  lista.forEach(g => {
    const clave = g.fecha
    const actual = mapa.get(clave) ?? { total: 0, cantidad: 0 }
    actual.total += Number(g.monto) || 0
    actual.cantidad += 1
    mapa.set(clave, actual)
  })
  return [...mapa.entries()]
    .map(([clave, datos]) => ({
      clave,
      etiqueta: clave,
      total: datos.total,
      cantidad: datos.cantidad,
    }))
    .sort((a, b) => a.clave.localeCompare(b.clave))
}
