'use client'

import { useState } from 'react'
import { supabase } from '@/lib/supabase'
import { formatearMoneda } from '@/lib/format'
import { formatearFechaYMD, hoyTucuman, parseYMD } from '@/lib/fechas'
import {
  CATEGORIAS_GASTO,
  desgloseGastosPorCategoria,
  desgloseGastosPorDia,
  etiquetaCategoriaGasto,
  etiquetaMetodoPago,
  resumirGastos,
  type DesgloseItem,
  type Gasto,
} from '@/lib/ventas'
import { useGastos, type Rango } from './use-ventas-data'

interface Props {
  rango: Rango
}

const formInicial = () => ({
  fecha: hoyTucuman(),
  concepto: '',
  categoria: 'insumos',
  monto: '',
  metodo_pago: 'efectivo',
  notas: '',
})

function DesgloseLista({ titulo, items }: { titulo: string; items: DesgloseItem[] }) {
  const max = items.length > 0 ? Math.max(...items.map(i => i.total), 1) : 1
  return (
    <div className="admin-card">
      <h2 className="admin-card-title">{titulo}</h2>
      {items.length === 0 ? (
        <div className="admin-empty">Sin datos en este período</div>
      ) : (
        <div style={{ display: 'grid', gap: 10 }}>
          {items.map(item => (
            <div key={item.clave}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14, marginBottom: 4 }}>
                <span>
                  {item.etiqueta}
                  <span style={{ color: 'var(--admin-text-muted)', fontSize: 12 }}>
                    {' '}· {item.cantidad} gasto{item.cantidad === 1 ? '' : 's'}
                  </span>
                </span>
                <span style={{ fontWeight: 700 }}>{formatearMoneda(item.total)}</span>
              </div>
              <div style={{ height: 8, borderRadius: 6, background: 'var(--admin-border)'}}>
                <div style={{
                  height: '100%',
                  width: `${Math.max(4, (item.total / max) * 100)}%`,
                  borderRadius: 6,
                  background: 'var(--color-primary)',
                }} />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

export default function GastosPanel({ rango }: Props) {
  const [revision, setRevision] = useState(0)
  const { gastos, cargando, error, paginado } = useGastos(rango, revision)

  const [editandoGasto, setEditandoGasto] = useState<number | null>(null)
  const [formGasto, setFormGasto] = useState(formInicial)

  const resumenGastos = resumirGastos(gastos)
  const porCategoria = desgloseGastosPorCategoria(gastos)
  const porDia = desgloseGastosPorDia(gastos)

  function abrirEditarGasto(g: Gasto) {
    setEditandoGasto(g.id)
    setFormGasto({
      fecha: g.fecha,
      concepto: g.concepto || '',
      categoria: g.categoria || 'otros',
      monto: String(g.monto ?? ''),
      metodo_pago: g.metodo_pago === 'transferencia' ? 'transferencia' : 'efectivo',
      notas: g.notas || '',
    })
  }

  function cancelarGasto() {
    setEditandoGasto(null)
    setFormGasto(formInicial())
  }

  async function guardarGasto() {
    const concepto = formGasto.concepto.trim()
    const montoStr = formGasto.monto.trim().replace(',', '.')
    if (!concepto) { alert('Completá el concepto del gasto'); return }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(formGasto.fecha) || parseYMD(formGasto.fecha) === null) {
      alert('Ingresá una fecha válida'); return
    }
    if (!/^\d+(\.\d{1,2})?$/.test(montoStr)) {
      alert('El monto debe ser positivo y tener como máximo 2 decimales'); return
    }
    const monto = Number(montoStr)
    if (!Number.isFinite(monto) || monto <= 0) {
      alert('El monto debe ser mayor a 0'); return
    }
    if (formGasto.metodo_pago !== 'efectivo' && formGasto.metodo_pago !== 'transferencia') {
      alert('Elegí un método de pago válido'); return
    }

    const payload = {
      fecha: formGasto.fecha,
      concepto,
      categoria: formGasto.categoria,
      monto,
      metodo_pago: formGasto.metodo_pago,
      notas: formGasto.notas.trim() || null,
    }

    const result = editandoGasto !== null
      ? await supabase.from('gastos').update(payload).eq('id', editandoGasto)
      : await supabase.from('gastos').insert(payload)

    if (result.error) { alert(`Error: ${result.error.message}`); return }
    cancelarGasto()
    setRevision(v => v + 1)
  }

  async function borrarGasto(g: Gasto) {
    if (!confirm(`¿Borrar el gasto "${g.concepto}" de ${formatearFechaYMD(g.fecha)}?`)) return
    const { error } = await supabase.from('gastos').delete().eq('id', g.id)
    if (error) { alert(`Error: ${error.message}`); return }
    if (editandoGasto === g.id) cancelarGasto()
    setRevision(v => v + 1)
  }

  return (
    <div>
      <div className="admin-card" style={{ marginBottom: 20 }}>
        <h2 className="admin-card-title">🧾 Gastos del período</h2>
        <div className="admin-stats-grid">
          <div className="admin-stat-card">
            <div className="admin-stat-label">Total gastos</div>
            <div className="admin-stat-value">{formatearMoneda(resumenGastos.total)}</div>
            <div className="admin-stat-sub">{resumenGastos.cantidad} gasto{resumenGastos.cantidad === 1 ? '' : 's'} registrado{resumenGastos.cantidad === 1 ? '' : 's'}</div>
          </div>
          <div className="admin-stat-card">
            <div className="admin-stat-label">Gastos en efectivo</div>
            <div className="admin-stat-value">{formatearMoneda(resumenGastos.efectivo)}</div>
          </div>
          <div className="admin-stat-card">
            <div className="admin-stat-label">Gastos por transferencia</div>
            <div className="admin-stat-value">{formatearMoneda(resumenGastos.transferencia)}</div>
          </div>
        </div>
        {cargando && (
          <div style={{ marginTop: 8, fontSize: 13, color: 'var(--admin-text-muted)' }}>Cargando gastos...</div>
        )}
        {error && (
          <div style={{ marginTop: 8, fontSize: 13, color: '#dc2626' }}>{error}</div>
        )}
        {paginado && !cargando && (
          <div style={{ marginTop: 8, fontSize: 12, color: 'var(--admin-text-muted)' }}>
            Período con más de 1000 gastos: los datos se cargaron paginados.
          </div>
        )}
      </div>

      <div className="admin-dashboard-grid" style={{ marginBottom: 20 }}>
        <DesgloseLista titulo="Desglose por categoría" items={porCategoria} />
        <DesgloseLista titulo="Desglose por día" items={porDia} />
      </div>

      <div className="admin-dashboard-grid">
        <div className="admin-card">
          <h2 className="admin-card-title">
            <span>{editandoGasto !== null ? 'Editar gasto' : 'Nuevo gasto'}</span>
          </h2>

          <div className="admin-label">Fecha</div>
          <input className="admin-input" type="date" value={formGasto.fecha}
            onChange={e => setFormGasto({ ...formGasto, fecha: e.target.value })} />

          <div className="admin-label">Concepto</div>
          <input className="admin-input" value={formGasto.concepto}
            onChange={e => setFormGasto({ ...formGasto, concepto: e.target.value })}
            placeholder="Compra de bebidas" />

          <div className="admin-grid2">
            <div>
              <div className="admin-label">Categoría</div>
              <select className="admin-input" value={formGasto.categoria}
                onChange={e => setFormGasto({ ...formGasto, categoria: e.target.value })}>
                {CATEGORIAS_GASTO.map(c => <option key={c.valor} value={c.valor}>{c.etiqueta}</option>)}
              </select>
            </div>
            <div>
              <div className="admin-label">Monto ($)</div>
              <input className="admin-input" type="number" step="0.01" min="0.01"
                value={formGasto.monto}
                onChange={e => setFormGasto({ ...formGasto, monto: e.target.value })}
                placeholder="1500,50" />
            </div>
          </div>

          <div className="admin-label">Método de pago</div>
          <select className="admin-input" value={formGasto.metodo_pago}
            onChange={e => setFormGasto({ ...formGasto, metodo_pago: e.target.value })}>
            <option value="efectivo">Efectivo</option>
            <option value="transferencia">Transferencia</option>
          </select>

          <div className="admin-label">Notas (opcional)</div>
          <textarea className="admin-input" style={{ minHeight: 70, resize: 'vertical' }}
            value={formGasto.notas}
            onChange={e => setFormGasto({ ...formGasto, notas: e.target.value })}
            placeholder="Detalle libre del gasto" />

          <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
            <button className="admin-btn-primary" onClick={guardarGasto}>
              {editandoGasto !== null ? 'Guardar cambios' : 'Agregar gasto'}
            </button>
            {editandoGasto !== null && (
              <button className="admin-btn-secondary" onClick={cancelarGasto}>Cancelar</button>
            )}
          </div>
        </div>

        <div className="admin-card">
          <div className="admin-card-title">
            <span>Gastos ({gastos.length})</span>
          </div>
          {gastos.length === 0 ? (
            <div className="admin-empty">Sin gastos registrados en este período</div>
          ) : (
            <div style={{ maxHeight: '70vh', overflowY: 'auto' }}>
              {gastos.map(g => (
                <div key={g.id} className="admin-prod-row" style={{ alignItems: 'flex-start' }}>
                  <div className="prod-details">
                    <div className="name">{g.concepto}</div>
                    <div className="meta">
                      {formatearFechaYMD(g.fecha)} · {etiquetaCategoriaGasto(g.categoria)} · {etiquetaMetodoPago(g.metodo_pago)}
                    </div>
                    {g.notas && <div className="meta" style={{ fontStyle: 'italic' }}>{g.notas}</div>}
                  </div>
                  <div style={{ fontWeight: 700, fontSize: 15, marginRight: 12, whiteSpace: 'nowrap' }}>
                    {formatearMoneda(g.monto)}
                  </div>
                  <div className="admin-prod-actions">
                    <button className="admin-btn-small" onClick={() => abrirEditarGasto(g)}>Editar</button>
                    <button className="admin-btn-small" style={{ background: '#fee2e2', color: '#dc2626' }} onClick={() => borrarGasto(g)}>Borrar</button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
