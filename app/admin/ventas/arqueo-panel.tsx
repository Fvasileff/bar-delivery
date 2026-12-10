'use client'

import { useState } from 'react'
import { supabase } from '@/lib/supabase'
import { formatearMoneda } from '@/lib/format'
import { formatearFechaYMD, hoyTucuman } from '@/lib/fechas'
import { resumirGastos, resumirVentas, type Arqueo } from '@/lib/ventas'
import { useArqueos, useGastos, useVentas } from './use-ventas-data'

interface Props {
  ventasRevision: number
  gastosRevision: number
}

export default function ArqueoPanel({ ventasRevision, gastosRevision }: Props) {
  const [fechaArqueo, setFechaArqueo] = useState(() => hoyTucuman())
  const [fondoInicial, setFondoInicial] = useState('')
  const [efectivoContado, setEfectivoContado] = useState('')
  const [notasArqueo, setNotasArqueo] = useState('')
  const [guardandoArqueo, setGuardandoArqueo] = useState(false)
  const [arqueosRevision, setArqueosRevision] = useState(0)

  const [arqueoParaAnular, setArqueoParaAnular] = useState<Arqueo | null>(null)
  const [motivoAnulacion, setMotivoAnulacion] = useState('')
  const [errorAnulacion, setErrorAnulacion] = useState('')
  const [guardandoAnulacion, setGuardandoAnulacion] = useState(false)

  const rango = { desde: fechaArqueo, hasta: fechaArqueo }
  const { pedidos, cargando: cargandoVentas } = useVentas(rango, ventasRevision)
  const { gastos, cargando: cargandoGastos } = useGastos(rango, gastosRevision)
  const { arqueos, cargando: cargandoArqueos, error: errorArqueos, paginado: arqueosPaginados } = useArqueos(arqueosRevision)

  const resumenVentas = resumirVentas(pedidos)
  const resumenGastos = resumirGastos(gastos)

  const fondoNum = fondoInicial.trim() === '' ? 0 : Number(fondoInicial.replace(',', '.'))
  const fondo = Number.isFinite(fondoNum) ? fondoNum : 0
  const contadoNum = efectivoContado.trim() === '' ? null : Number(efectivoContado.replace(',', '.'))
  const contadoValido = contadoNum !== null && Number.isFinite(contadoNum) ? contadoNum : null
  const efectivoEsperado = fondo + resumenVentas.efectivo - resumenGastos.efectivo
  const transferenciasNetas = resumenVentas.transferencia - resumenGastos.transferencia
  const resultadoFinal = resumenVentas.total - resumenGastos.total
  const diferencia = contadoValido === null ? null : contadoValido - efectivoEsperado
  const diferenciaTexto = diferencia === null
    ? ''
    : diferencia > 0
    ? `Sobrante: ${formatearMoneda(diferencia)}`
    : diferencia < 0
    ? `Faltante: ${formatearMoneda(Math.abs(diferencia))}`
    : 'Sin diferencia'
  const diferenciaColor = diferencia === null ? '#334155' : diferencia > 0 ? '#16a34a' : diferencia < 0 ? '#dc2626' : '#334155'
  const diferenciaFondo = diferencia === null ? '#f1f5f9' : diferencia > 0 ? '#dcfce7' : diferencia < 0 ? '#fee2e2' : '#f1f5f9'
  const filasArqueo: Array<[string, number, boolean?]> = [
    ['Ventas en efectivo', resumenVentas.efectivo],
    ['Ventas por transferencia', resumenVentas.transferencia],
    ['Gastos en efectivo', resumenGastos.efectivo],
    ['Gastos por transferencia', resumenGastos.transferencia],
    ['Fondo inicial', fondo],
    ['Efectivo esperado', efectivoEsperado, true],
    ['Transferencias netas', transferenciasNetas],
    ['Resultado final (ventas - gastos)', resultadoFinal, true],
  ]

  async function guardarArqueo() {
    const fondoStr = fondoInicial.trim().replace(',', '.')
    if (fondoStr !== '' && !/^\d+(\.\d{1,2})?$/.test(fondoStr)) {
      alert('El fondo inicial debe ser un número positivo con hasta 2 decimales'); return
    }
    const fondoValor = fondoStr === '' ? 0 : Number(fondoStr)
    if (!Number.isFinite(fondoValor) || fondoValor < 0) {
      alert('El fondo inicial no puede ser negativo'); return
    }

    const contadoStr = efectivoContado.trim().replace(',', '.')
    let contado: number | null = null
    if (contadoStr !== '') {
      if (!/^\d+(\.\d{1,2})?$/.test(contadoStr)) {
        alert('El efectivo contado debe ser un número positivo con hasta 2 decimales'); return
      }
      contado = Number(contadoStr)
    }

    const efectivoEsperadoCierre = fondoValor + resumenVentas.efectivo - resumenGastos.efectivo
    const diferenciaCierre = contado === null ? null : contado - efectivoEsperadoCierre
    const resultado = resumenVentas.total - resumenGastos.total

    if (!confirm(`¿Guardar el arqueo del ${formatearFechaYMD(fechaArqueo)}? Queda como snapshot y no se podrá editar; solo anular.`)) return

    setGuardandoArqueo(true)
    const payload = {
      periodo_tipo: 'personalizado',
      desde: fechaArqueo,
      hasta: fechaArqueo,
      fondo_inicial: fondoValor,
      ventas_total: resumenVentas.total,
      ventas_efectivo: resumenVentas.efectivo,
      ventas_transferencia: resumenVentas.transferencia,
      ventas_sin_especificar: resumenVentas.sinEspecificar,
      ventas_envio: resumenVentas.envio,
      gastos_total: resumenGastos.total,
      gastos_efectivo: resumenGastos.efectivo,
      gastos_transferencia: resumenGastos.transferencia,
      efectivo_esperado: efectivoEsperadoCierre,
      efectivo_contado: contado,
      diferencia: diferenciaCierre,
      resultado,
      notas: notasArqueo.trim() || null,
    }
    const { error } = await supabase.from('arqueos').insert(payload)
    setGuardandoArqueo(false)
    if (error) { alert(`Error: ${error.message}`); return }
    setFondoInicial('')
    setEfectivoContado('')
    setNotasArqueo('')
    setArqueosRevision(v => v + 1)
    alert('Arqueo guardado')
  }

  function abrirAnular(a: Arqueo) {
    setArqueoParaAnular(a)
    setMotivoAnulacion('')
    setErrorAnulacion('')
  }

  function cerrarAnular() {
    if (guardandoAnulacion) return
    setArqueoParaAnular(null)
    setMotivoAnulacion('')
    setErrorAnulacion('')
  }

  async function anularArqueo() {
    if (!arqueoParaAnular) return
    const motivo = motivoAnulacion.trim()
    if (motivo === '') {
      setErrorAnulacion('Indicá un motivo para anular el arqueo')
      return
    }

    setErrorAnulacion('')
    setGuardandoAnulacion(true)
    const { error } = await supabase
      .from('arqueos')
      .update({ anulado: true, motivo_anulacion: motivo })
      .eq('id', arqueoParaAnular.id)
    setGuardandoAnulacion(false)

    if (error) {
      setErrorAnulacion(error.message)
      return
    }

    setArqueoParaAnular(null)
    setMotivoAnulacion('')
    setArqueosRevision(v => v + 1)
  }

  return (
    <div>
      <div className="admin-card">
        <h2 className="admin-card-title">🧮 Arqueo de caja</h2>

        <div className="admin-grid2">
          <div>
            <div className="admin-label">Fecha a cerrar</div>
            <input className="admin-input" type="date" max={hoyTucuman()}
              value={fechaArqueo}
              onChange={e => setFechaArqueo(e.target.value || hoyTucuman())} />
          </div>
          <div>
            <div className="admin-label">Fondo inicial ($, opcional)</div>
            <input className="admin-input" type="number" step="0.01" min="0"
              value={fondoInicial}
              onChange={e => setFondoInicial(e.target.value)}
              placeholder="0" />
          </div>
        </div>

        <div className="admin-label">Efectivo contado ($)</div>
        <input className="admin-input" type="number" step="0.01" min="0"
          value={efectivoContado}
          onChange={e => setEfectivoContado(e.target.value)}
          placeholder="Opcional" />

        {(cargandoVentas || cargandoGastos) && (
          <div style={{ marginTop: 12, fontSize: 13, color: 'var(--admin-text-muted)' }}>
            Cargando datos del día...
          </div>
        )}

        <div style={{ marginTop: 12 }}>
          {filasArqueo.map(([label, valor, destacado]) => (
            <div key={label} style={{
              display: 'flex', justifyContent: 'space-between', padding: '8px 0',
              borderBottom: '1px solid var(--admin-border)', fontWeight: destacado ? 700 : 400,
            }}>
              <span>{label}</span>
              <span>{formatearMoneda(valor)}</span>
            </div>
          ))}
        </div>

        {diferencia !== null && (
          <div style={{
            marginTop: 12, padding: '10px 12px', borderRadius: 8,
            background: diferenciaFondo, color: diferenciaColor, fontWeight: 600,
          }}>
            {diferenciaTexto}
          </div>
        )}

        {resumenVentas.sinEspecificar > 0 && (
          <div style={{
            marginTop: 12, fontSize: 13, color: '#b45309',
            background: '#fef3c7', padding: '8px 12px', borderRadius: 8,
          }}>
            Pedidos sin método de pago (aparte, no entran en efectivo/transferencia):
            {' '}{resumenVentas.sinEspecificarCantidad} pedido{resumenVentas.sinEspecificarCantidad === 1 ? '' : 's'} por {formatearMoneda(resumenVentas.sinEspecificar)}.
          </div>
        )}

        <div className="admin-label">Notas del arqueo (opcional)</div>
        <textarea className="admin-input" style={{ minHeight: 70, resize: 'vertical' }}
          value={notasArqueo}
          onChange={e => setNotasArqueo(e.target.value)}
          placeholder="Observaciones del cierre" />

        <button className="admin-btn-primary" style={{ marginTop: 8, opacity: guardandoArqueo ? 0.6 : 1 }}
          onClick={guardarArqueo} disabled={guardandoArqueo}>
          {guardandoArqueo ? 'Guardando...' : 'Guardar arqueo'}
        </button>
        <div style={{ marginTop: 8, fontSize: 12, color: 'var(--admin-text-muted)' }}>
          El arqueo se guarda como snapshot: no se puede editar ni borrar, solo anular.
        </div>
      </div>

      <div className="admin-card" style={{ marginTop: 20 }}>
        <h2 className="admin-card-title">📚 Arqueos guardados ({arqueos.length})</h2>
        {cargandoArqueos && (
          <div style={{ fontSize: 13, color: 'var(--admin-text-muted)' }}>Cargando arqueos...</div>
        )}
        {errorArqueos && <div style={{ fontSize: 13, color: '#dc2626' }}>{errorArqueos}</div>}
        {arqueosPaginados && !cargandoArqueos && (
          <div style={{ fontSize: 12, color: 'var(--admin-text-muted)' }}>Más de 1000 arqueos: listado paginado.</div>
        )}
        {arqueos.length === 0 && !cargandoArqueos && !errorArqueos && (
          <div className="admin-empty">Todavía no hay arqueos guardados</div>
        )}
        {arqueos.map(a => (
          <details key={a.id} style={{
            border: '1px solid var(--admin-border)', borderRadius: 10,
            padding: '10px 12px', marginTop: 8,
            opacity: a.anulado ? 0.6 : 1,
          }}>
            <summary style={{
              cursor: 'pointer', fontWeight: 600,
              textDecoration: a.anulado ? 'line-through' : 'none',
            }}>
              {formatearFechaYMD(a.desde)} al {formatearFechaYMD(a.hasta)} · Resultado {formatearMoneda(a.resultado)}
              {a.anulado && (
                <span style={{
                  marginLeft: 8, fontSize: 11, fontWeight: 700, color: '#dc2626',
                  border: '1px solid #dc2626', borderRadius: 6, padding: '1px 6px',
                  textDecoration: 'none', display: 'inline-block',
                }}>
                  ANULADO
                </span>
              )}
            </summary>
            <div style={{ marginTop: 10, fontSize: 13, display: 'grid', gap: 4 }}>
              <div>Ventas: {formatearMoneda(a.ventas_total)} (efectivo {formatearMoneda(a.ventas_efectivo)} · transferencia {formatearMoneda(a.ventas_transferencia)})</div>
              <div>Gastos: {formatearMoneda(a.gastos_total)} (efectivo {formatearMoneda(a.gastos_efectivo)} · transferencia {formatearMoneda(a.gastos_transferencia)})</div>
              <div>Fondo inicial: {formatearMoneda(a.fondo_inicial)} · Efectivo esperado: {formatearMoneda(a.efectivo_esperado)}</div>
              <div>
                Efectivo contado: {a.efectivo_contado === null ? 'No informado' : formatearMoneda(a.efectivo_contado)}
                {' '}· Diferencia: {a.diferencia === null ? '—' : formatearMoneda(a.diferencia)}
              </div>
              {a.ventas_sin_especificar > 0 && <div>Sin método de pago (aparte): {formatearMoneda(a.ventas_sin_especificar)}</div>}
              {a.ventas_envio > 0 && <div>De los cuales envío: {formatearMoneda(a.ventas_envio)}</div>}
              {a.notas && <div style={{ fontStyle: 'italic' }}>Notas: {a.notas}</div>}
              <div style={{ color: 'var(--admin-text-muted)' }}>Guardado: {new Date(a.created_at).toLocaleString('es-AR')}</div>
              {a.anulado && (
                <div style={{ color: '#dc2626', fontWeight: 600 }}>
                  Anulado{a.anulado_at ? ` el ${new Date(a.anulado_at).toLocaleString('es-AR')}` : ''}
                  {a.motivo_anulacion ? ` · Motivo: ${a.motivo_anulacion}` : ''}
                </div>
              )}
              {!a.anulado && (
                <div style={{ marginTop: 6 }}>
                  <button
                    className="admin-btn-small"
                    style={{ background: '#fee2e2', color: '#dc2626' }}
                    onClick={() => abrirAnular(a)}
                  >
                    Anular
                  </button>
                </div>
              )}
            </div>
          </details>
        ))}
      </div>

      {arqueoParaAnular && (
        <div
          style={{
            position: 'fixed', inset: 0, background: 'rgba(15, 23, 42, 0.55)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            padding: 16, zIndex: 50,
          }}
          onClick={cerrarAnular}
        >
          <div className="admin-card" style={{ width: '100%', maxWidth: 420, margin: 0 }}
            onClick={e => e.stopPropagation()}>
            <h2 className="admin-card-title">Anular arqueo</h2>
            <p className="admin-drag-hint">
              {formatearFechaYMD(arqueoParaAnular.desde)} al {formatearFechaYMD(arqueoParaAnular.hasta)}
              {' '}· Resultado {formatearMoneda(arqueoParaAnular.resultado)}
            </p>

            <div className="admin-label">Motivo de anulación (obligatorio)</div>
            <textarea className="admin-input" style={{ minHeight: 90, resize: 'vertical' }}
              value={motivoAnulacion}
              onChange={e => setMotivoAnulacion(e.target.value)}
              placeholder="Explicá por qué se anula este arqueo"
              autoFocus />

            {errorAnulacion && (
              <div style={{ marginBottom: 10, fontSize: 13, color: '#dc2626' }}>{errorAnulacion}</div>
            )}

            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <button className="admin-btn-secondary" onClick={cerrarAnular} disabled={guardandoAnulacion}>
                Cancelar
              </button>
              <button
                className="admin-btn-primary"
                style={{ background: '#dc2626' }}
                onClick={anularArqueo}
                disabled={guardandoAnulacion}
              >
                {guardandoAnulacion ? 'Anulando...' : 'Anular arqueo'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
