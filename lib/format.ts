export function formatearMoneda(valor: number | null | undefined) {
  const n = Number(valor ?? 0)
  if (!Number.isFinite(n)) return '$0'
  return '$' + Math.round(n).toLocaleString('es-AR')
}

export function formatearMonedaCompacta(valor: number | null | undefined) {
  const n = Number(valor ?? 0)
  if (!Number.isFinite(n)) return '$0'
  const abs = Math.abs(n)
  if (abs >= 1_000_000) {
    return '$' + (n / 1_000_000).toLocaleString('es-AR', { maximumFractionDigits: 1 }) + 'M'
  }
  if (abs >= 1_000) {
    return '$' + (n / 1_000).toLocaleString('es-AR', { maximumFractionDigits: 1 }) + 'k'
  }
  return '$' + Math.round(n).toLocaleString('es-AR')
}
