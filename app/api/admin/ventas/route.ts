import { NextResponse } from 'next/server'
import { requireGestionVentas } from '@/lib/admin-auth'

const OFFSET_TUCUMAN = '-03:00'
const TZ_TUCUMAN = 'America/Argentina/Tucuman'

interface VentaItem {
  nombre: string
  cantidad: number
  precio: number
}

interface FilaVenta {
  id: number
  total: number
  envio: number
  metodo_pago: string | null
  created_at: string
  pedido_items: VentaItem[]
}

function esYMD(valor: string | null): valor is string {
  if (!valor || !/^\d{4}-\d{2}-\d{2}$/.test(valor)) return false
  const [anio, mes, dia] = valor.split('-').map(Number)
  const fecha = new Date(Date.UTC(anio, mes - 1, dia))
  return (
    fecha.getUTCFullYear() === anio &&
    fecha.getUTCMonth() === mes - 1 &&
    fecha.getUTCDate() === dia
  )
}

function hoyTucuman(): string {
  const partes = new Intl.DateTimeFormat('en-US', {
    timeZone: TZ_TUCUMAN,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date())
  const get = (tipo: string) => partes.find(p => p.type === tipo)?.value ?? ''
  return `${get('year')}-${get('month')}-${get('day')}`
}

function sumarUnDia(ymd: string): string {
  const [anio, mes, dia] = ymd.split('-').map(Number)
  const fecha = new Date(Date.UTC(anio, mes - 1, dia + 1))
  return `${fecha.getUTCFullYear()}-${String(fecha.getUTCMonth() + 1).padStart(2, '0')}-${String(fecha.getUTCDate()).padStart(2, '0')}`
}

export async function GET(request: Request) {
  const auth = await requireGestionVentas()
  if (!auth.ok) return auth.response

  const { searchParams } = new URL(request.url)
  const desdeParam = searchParams.get('desde')
  const hastaParam = searchParams.get('hasta')
  const hoy = hoyTucuman()
  const desde = esYMD(desdeParam) ? desdeParam : hoy
  const hasta = esYMD(hastaParam) ? hastaParam : desde
  const [inicio, fin] = hasta >= desde ? [desde, hasta] : [hasta, desde]

  const { admin } = auth
  const pageSize = 1000
  const maxPaginas = 100
  let offset = 0
  let paginas = 0
  let acumulado: FilaVenta[] = []
  let huboPaginaCompleta = false

  try {
    while (true) {
      const { data, error } = await admin
        .from('pedidos')
        .select('id,total,envio,metodo_pago,created_at,pedido_items(nombre,cantidad,precio)')
        .eq('estado', 'entregado')
        .gte('created_at', `${inicio}T00:00:00${OFFSET_TUCUMAN}`)
        .lt('created_at', `${sumarUnDia(fin)}T00:00:00${OFFSET_TUCUMAN}`)
        .order('created_at', { ascending: true })
        .range(offset, offset + pageSize - 1)

      if (error) throw error

      const lote = (data ?? []) as FilaVenta[]
      acumulado = acumulado.concat(lote)
      paginas += 1

      if (lote.length === pageSize) huboPaginaCompleta = true
      if (lote.length < pageSize || paginas >= maxPaginas) break
      offset += pageSize
    }

    return NextResponse.json({ pedidos: acumulado, paginado: huboPaginaCompleta })
  } catch (error) {
    console.error('Error cargando ventas:', error)
    return NextResponse.json(
      { error: 'No se pudieron cargar las ventas del período' },
      { status: 500 }
    )
  }
}
