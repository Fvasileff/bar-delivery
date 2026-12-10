'use client'

import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import type { Arqueo, Gasto, PedidoVenta } from '@/lib/ventas'

export interface Rango {
  desde: string
  hasta: string
}

const PAGE_SIZE = 1000
const MAX_PAGINAS = 100

export function useVentas(rango: Rango, revision: number) {
  const [pedidos, setPedidos] = useState<PedidoVenta[]>([])
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [paginado, setPaginado] = useState(false)

  useEffect(() => {
    let activo = true

    async function cargarVentas() {
      setCargando(true)
      setError(null)
      try {
        const params = new URLSearchParams({ desde: rango.desde, hasta: rango.hasta })
        const res = await fetch(`/api/admin/ventas?${params.toString()}`, { cache: 'no-store' })
        const data = await res.json().catch(() => ({}))
        if (!res.ok) throw new Error(data.error || 'No se pudieron cargar las ventas')

        if (!activo) return
        setPedidos((data.pedidos ?? []) as PedidoVenta[])
        setPaginado(Boolean(data.paginado))
      } catch (e) {
        if (!activo) return
        setPedidos([])
        setError('No se pudieron cargar las ventas del período. Intentá de nuevo.')
        console.error('Error cargando ventas:', e)
      } finally {
        if (activo) setCargando(false)
      }
    }

    cargarVentas()
    return () => { activo = false }
  }, [rango.desde, rango.hasta, revision])

  return { pedidos, cargando, error, paginado }
}

export function useGastos(rango: Rango, revision: number) {
  const [gastos, setGastos] = useState<Gasto[]>([])
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [paginado, setPaginado] = useState(false)

  useEffect(() => {
    let activo = true

    async function cargarGastos() {
      setCargando(true)
      setError(null)
      try {
        let desdeFila = 0
        let paginas = 0
        let acumulado: Gasto[] = []
        let huboPaginaCompleta = false

        while (true) {
          const { data, error } = await supabase
            .from('gastos')
            .select('id,fecha,concepto,categoria,monto,metodo_pago,notas,created_at')
            .gte('fecha', rango.desde)
            .lte('fecha', rango.hasta)
            .order('fecha', { ascending: false })
            .order('created_at', { ascending: false })
            .range(desdeFila, desdeFila + PAGE_SIZE - 1)

          if (error) throw error
          const lote = data || []
          acumulado = acumulado.concat(lote)
          paginas += 1
          if (lote.length === PAGE_SIZE) huboPaginaCompleta = true
          if (lote.length < PAGE_SIZE || paginas >= MAX_PAGINAS) break
          desdeFila += PAGE_SIZE
        }

        if (!activo) return
        setGastos(acumulado)
        setPaginado(huboPaginaCompleta)
      } catch (e) {
        if (!activo) return
        setGastos([])
        setError('No se pudieron cargar los gastos del período. Intentá de nuevo.')
        console.error('Error cargando gastos:', e)
      } finally {
        if (activo) setCargando(false)
      }
    }

    cargarGastos()
    return () => { activo = false }
  }, [rango.desde, rango.hasta, revision])

  return { gastos, cargando, error, paginado }
}

export function useArqueos(revision: number) {
  const [arqueos, setArqueos] = useState<Arqueo[]>([])
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [paginado, setPaginado] = useState(false)

  useEffect(() => {
    let activo = true

    async function cargarArqueos() {
      setCargando(true)
      setError(null)
      try {
        let desdeFila = 0
        let paginas = 0
        let acumulado: Arqueo[] = []
        let huboPaginaCompleta = false

        while (true) {
          const { data, error } = await supabase
            .from('arqueos')
            .select('*')
            .order('created_at', { ascending: false })
            .range(desdeFila, desdeFila + PAGE_SIZE - 1)

          if (error) throw error
          const lote = (data || []) as Arqueo[]
          acumulado = acumulado.concat(lote)
          paginas += 1
          if (lote.length === PAGE_SIZE) huboPaginaCompleta = true
          if (lote.length < PAGE_SIZE || paginas >= MAX_PAGINAS) break
          desdeFila += PAGE_SIZE
        }

        if (!activo) return
        setArqueos(acumulado)
        setPaginado(huboPaginaCompleta)
      } catch (e) {
        if (!activo) return
        setArqueos([])
        setError('No se pudieron cargar los arqueos guardados.')
        console.error('Error cargando arqueos:', e)
      } finally {
        if (activo) setCargando(false)
      }
    }

    cargarArqueos()
    return () => { activo = false }
  }, [revision])

  return { arqueos, cargando, error, paginado }
}
