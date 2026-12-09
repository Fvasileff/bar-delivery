export type PeriodoVentas = 'hoy' | 'semana' | 'mes' | 'ano' | 'personalizado'

export const MESES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic']

export const TZ_TUCUMAN = 'America/Argentina/Tucuman'
export const OFFSET_TUCUMAN = '-03:00'

export function partesTucuman(fecha: Date | string) {
  const d = typeof fecha === 'string' ? new Date(fecha) : fecha
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: TZ_TUCUMAN, year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(d)
  const get = (tipo: string) => parts.find(p => p.type === tipo)?.value ?? ''
  return { year: get('year'), month: get('month'), day: get('day') }
}

export function ymdTucuman(fecha: Date | string) {
  const { year, month, day } = partesTucuman(fecha)
  return `${year}-${month}-${day}`
}

export function hoyTucuman() {
  return ymdTucuman(new Date())
}

export function parseYMD(valor: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(valor)
  if (!m) return null
  const ms = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
  return Number.isNaN(ms) ? null : ms
}

export function esYMD(valor: string | null | undefined): valor is string {
  if (!valor || !/^\d{4}-\d{2}-\d{2}$/.test(valor)) return false
  const [anio, mes, dia] = valor.split('-').map(Number)
  const fecha = new Date(Date.UTC(anio, mes - 1, dia))
  return (
    fecha.getUTCFullYear() === anio &&
    fecha.getUTCMonth() === mes - 1 &&
    fecha.getUTCDate() === dia
  )
}

export function formatearYMD(ms: number) {
  const d = new Date(ms)
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`
}

export function sumarDiasYMD(valor: string, dias: number) {
  const ms = parseYMD(valor)
  return ms === null ? valor : formatearYMD(ms + dias * 86400000)
}

export function sumarUnDiaYMD(valor: string) {
  return sumarDiasYMD(valor, 1)
}

export function formatearFechaYMD(valor: string) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(valor)
  return m ? `${m[3]}/${m[2]}/${m[1]}` : valor
}

export function obtenerRango(periodo: PeriodoVentas, desdeStr: string, hastaStr: string) {
  const hoy = hoyTucuman()
  if (periodo === 'hoy') return { desde: hoy, hasta: hoy }
  if (periodo === 'semana') {
    const dia = new Date(parseYMD(hoy)!).getUTCDay()
    const desplazamiento = (dia + 6) % 7
    const desde = sumarDiasYMD(hoy, -desplazamiento)
    return { desde, hasta: sumarDiasYMD(desde, 6) }
  }
  if (periodo === 'mes') {
    const y = hoy.slice(0, 4), m = hoy.slice(5, 7)
    return {
      desde: `${y}-${m}-01`,
      hasta: formatearYMD(Date.UTC(Number(y), Number(m), 0)),
    }
  }
  if (periodo === 'ano') {
    const y = hoy.slice(0, 4)
    return { desde: `${y}-01-01`, hasta: `${y}-12-31` }
  }
  const desde = /^\d{4}-\d{2}-\d{2}$/.test(desdeStr) ? desdeStr : hoy
  const hasta = /^\d{4}-\d{2}-\d{2}$/.test(hastaStr) ? hastaStr : desde
  return hasta >= desde ? { desde, hasta } : { desde: hasta, hasta: desde }
}

export function etiquetaPeriodo(periodo: PeriodoVentas, desde: string, hasta: string) {
  if (periodo === 'hoy') return 'Hoy'
  if (periodo === 'semana') return 'Esta semana'
  if (periodo === 'mes') return 'Este mes'
  if (periodo === 'ano') return 'Este año'
  return `${formatearFechaYMD(desde)} al ${formatearFechaYMD(hasta)}`
}
