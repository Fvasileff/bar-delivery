'use client'

import { formatearMoneda, formatearMonedaCompacta } from '@/lib/format'
import {
  puntosVentas,
  resumirGastos,
  resumirVentas,
  topProductos,
} from '@/lib/ventas'
import { useGastos, useVentas, type Rango } from './use-ventas-data'

interface Props {
  rango: Rango
  revision: number
  gastosRevision: number
  etiqueta: string
}

export default function VentasResumen({ rango, revision, gastosRevision, etiqueta }: Props) {
  const { pedidos, cargando, error, paginado } = useVentas(rango, revision)
  const { gastos, cargando: cargandoGastos } = useGastos(rango, gastosRevision)

  const resumenVentas = resumirVentas(pedidos)
  const resumenGastos = resumirGastos(gastos)
  const resultado = resumenVentas.total - resumenGastos.total
  const top = topProductos(pedidos)
  const { puntos: barras, porMes: barrasPorMes } = puntosVentas(pedidos, rango.desde, rango.hasta)
  const maxBar = barras.length > 0 ? Math.max(...barras.map(b => b.valor), 1) : 1

  return (
    <div>
      <div style={{marginBottom:12, fontSize:13, color:'var(--admin-text-muted)'}}>
        {etiqueta} · {resumenVentas.pedidos} pedido{resumenVentas.pedidos === 1 ? '' : 's'} entregado{resumenVentas.pedidos === 1 ? '' : 's'}
      </div>
      {cargando && (
        <div style={{marginBottom:8, fontSize:13, color:'var(--admin-text-muted)'}}>Cargando ventas...</div>
      )}
      {error && (
        <div style={{marginBottom:8, fontSize:13, color:'#dc2626'}}>{error}</div>
      )}
      {paginado && !cargando && (
        <div style={{marginBottom:8, fontSize:12, color:'var(--admin-text-muted)'}}>
          Período con más de 1000 pedidos: los datos se cargaron paginados.
        </div>
      )}

      <div className="admin-stats-grid">
        <div className="admin-stat-card">
          <div className="admin-stat-label">Total vendido</div>
          <div className="admin-stat-value">{formatearMoneda(resumenVentas.total)}</div>
          <div className="admin-stat-sub">{resumenVentas.pedidos} pedidos finalizados</div>
        </div>
        <div className="admin-stat-card">
          <div className="admin-stat-label">En efectivo</div>
          <div className="admin-stat-value">{formatearMoneda(resumenVentas.efectivo)}</div>
          <div className="admin-stat-sub">Ventas cobradas en efectivo</div>
        </div>
        <div className="admin-stat-card">
          <div className="admin-stat-label">Por transferencia</div>
          <div className="admin-stat-value">{formatearMoneda(resumenVentas.transferencia)}</div>
          <div className="admin-stat-sub">Ventas cobradas por transferencia</div>
        </div>
        <div className="admin-stat-card">
          <div className="admin-stat-label">De los cuales envío</div>
          <div className="admin-stat-value">{formatearMoneda(resumenVentas.envio)}</div>
          <div className="admin-stat-sub">Incluido en el total, no se resta</div>
        </div>
        {resumenVentas.sinEspecificar > 0 && (
          <div className="admin-stat-card">
            <div className="admin-stat-label">Sin método especificado</div>
            <div className="admin-stat-value">{formatearMoneda(resumenVentas.sinEspecificar)}</div>
            <div className="admin-stat-sub">Pedidos finalizados sin método de pago</div>
          </div>
        )}
        <div className="admin-stat-card">
          <div className="admin-stat-label">Resultado (ventas − gastos)</div>
          <div className="admin-stat-value" style={{ color: resultado >= 0 ? '#16a34a' : '#dc2626' }}>
            {cargandoGastos ? '…' : formatearMoneda(resultado)}
          </div>
          <div className="admin-stat-sub">
            Ventas {formatearMoneda(resumenVentas.total)} − gastos {formatearMoneda(resumenGastos.total)}
          </div>
        </div>
      </div>

      <div className="admin-card">
        <h2 className="admin-card-title">
          {barrasPorMes ? 'Ventas por mes' : 'Ventas por día'}
        </h2>
        {resumenVentas.pedidos === 0 ? (
          <div className="admin-empty">Sin ventas registradas para este período</div>
        ) : (
          <div className="admin-chart-container">
            <div className="admin-chart-bar-group" style={{ minWidth: barras.length * 52 }}>
              {barras.map((punto, i) => (
                <div key={`${punto.label}-${i}`} className="admin-chart-bar-wrapper">
                  <div className="admin-chart-value">{formatearMonedaCompacta(punto.valor)}</div>
                  <div
                    className="admin-chart-bar"
                    style={{ height: `${Math.max(8, (punto.valor / maxBar) * 150)}px` }}
                  />
                  <div className="admin-chart-label">{punto.label}</div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="admin-card">
        <h2 className="admin-card-title">
          🏆 Productos más vendidos — {etiqueta}
        </h2>
        {top.length === 0 ? (
          <div className="admin-empty">Sin estadísticas disponibles</div>
        ) : (
          <div>
            {top.map((p, i) => (
              <div key={p.nombre} className="admin-prod-row">
                <div style={{
                  width: 28, height: 28, borderRadius: '50%',
                  background: 'var(--admin-bg-header)', color: '#fff',
                  fontSize: 12, fontWeight: 700, display: 'flex',
                  alignItems: 'center', justifyContent: 'center',
                  marginRight: 16, flexShrink: 0,
                }}>
                  {i + 1}
                </div>
                <div className="prod-details">
                  <div className="name">{p.nombre}</div>
                  <div className="meta">{p.cantidad} unidades vendidas</div>
                </div>
                <div style={{ fontWeight: 700, fontSize: 15 }}>{formatearMoneda(p.total)}</div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
