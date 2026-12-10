'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { formatearMoneda, formatearMonedaCompacta } from '@/lib/format'
import {
  esAdmin,
  obtenerRolActual,
  puedeVerTab,
  puedeGestionarMenu,
  tabInicial,
  type AdminTab,
  type Rol,
} from '@/lib/roles'
import { usePointerSort } from './use-pointer-sort'
import UsuariosPanel from './usuarios-panel'
import './admin.css'

interface Categoria { id: number; nombre: string; orden: number; activo: boolean }
interface Producto {
  id: number; nombre: string; descripcion: string
  precio: number; emoji: string; categoria_id: number; activo: boolean
  orden: number; imagen_url?: string
}
interface Configuracion {
  id: number; nombre_bar: string; costo_envio: number
  pedido_minimo: number; esta_abierto: boolean
  horario_apertura: string; horario_cierre: string
}
interface PedidoItem {
  id: number; producto_id?: number; nombre: string; precio: number; cantidad: number
}
interface Pedido {
  id: number; numero: string; cliente_nombre: string; cliente_tel: string
  direccion: string; referencia: string | null; nota: string | null
  metodo_pago: 'efectivo' | 'transferencia' | null
  vuelto: number | null; subtotal?: number; envio?: number; total: number
  estado: string; created_at: string; comprobante_path?: string | null
  pedido_items?: PedidoItem[]
}
interface VentaItem { nombre: string; cantidad: number; precio: number }
interface PedidoVenta {
  id: number; total: number; envio: number
  metodo_pago: 'efectivo' | 'transferencia' | null
  created_at: string; pedido_items: VentaItem[]
}
interface Gasto {
  id: number; fecha: string; concepto: string; categoria: string
  monto: number; metodo_pago: string; notas: string | null; created_at: string
}
interface Arqueo {
  id: number; periodo_tipo: string; desde: string; hasta: string
  fondo_inicial: number; ventas_total: number; ventas_efectivo: number
  ventas_transferencia: number; ventas_sin_especificar: number; ventas_envio: number
  gastos_total: number; gastos_efectivo: number; gastos_transferencia: number
  efectivo_esperado: number; efectivo_contado: number | null
  diferencia: number | null; resultado: number; notas: string | null; created_at: string
}

function tiempoRelativo(fecha: string) {
  const diff = Math.floor((Date.now() - new Date(fecha).getTime()) / 1000)
  if (diff < 60) return 'hace unos segundos'
  if (diff < 3600) return `hace ${Math.floor(diff / 60)} min`
  if (diff < 86400) return `hace ${Math.floor(diff / 3600)} hs`
  return `hace ${Math.floor(diff / 86400)} día${Math.floor(diff / 86400) > 1 ? 's' : ''}`
}

function etiquetaMetodoPago(metodo: string | null | undefined) {
  if (metodo === 'efectivo') return 'Efectivo'
  if (metodo === 'transferencia') return 'Transferencia'
  return 'Sin especificar'
}

type PeriodoVentas = 'hoy' | 'semana' | 'mes' | 'ano' | 'personalizado'

const MESES = ['Ene','Feb','Mar','Abr','May','Jun','Jul','Ago','Sep','Oct','Nov','Dic']
const CATEGORIAS_GASTO = [
  { valor: 'insumos', etiqueta: 'Insumos / mercadería' },
  { valor: 'sueldos', etiqueta: 'Sueldos' },
  { valor: 'alquiler', etiqueta: 'Alquiler' },
  { valor: 'servicios', etiqueta: 'Servicios' },
  { valor: 'impuestos', etiqueta: 'Impuestos' },
  { valor: 'otros', etiqueta: 'Otros' },
] as const

function etiquetaCategoriaGasto(categoria: string | null | undefined) {
  return CATEGORIAS_GASTO.find(c => c.valor === categoria)?.etiqueta ?? (categoria || 'Otros')
}

const TZ_TUCUMAN = 'America/Argentina/Tucuman'

function partesTucuman(fecha: Date | string) {
  const d = typeof fecha === 'string' ? new Date(fecha) : fecha
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: TZ_TUCUMAN, year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(d)
  const get = (tipo: string) => parts.find(p => p.type === tipo)?.value ?? ''
  return { year: get('year'), month: get('month'), day: get('day') }
}

function ymdTucuman(fecha: Date | string) {
  const { year, month, day } = partesTucuman(fecha)
  return `${year}-${month}-${day}`
}

function hoyTucuman() {
  return ymdTucuman(new Date())
}

function parseYMD(valor: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(valor)
  if (!m) return null
  const ms = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
  return Number.isNaN(ms) ? null : ms
}

function formatearYMD(ms: number) {
  const d = new Date(ms)
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`
}

function sumarDiasYMD(valor: string, dias: number) {
  const ms = parseYMD(valor)
  return ms === null ? valor : formatearYMD(ms + dias * 86400000)
}

function formatearFechaYMD(valor: string) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(valor)
  return m ? `${m[3]}/${m[2]}/${m[1]}` : valor
}

function obtenerRango(periodo: PeriodoVentas, desdeStr: string, hastaStr: string) {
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

export default function Admin() {
  const [categorias, setCategorias] = useState<Categoria[]>([])
  const [productos, setProductos] = useState<Producto[]>([])
  const [pedidos, setPedidos] = useState<Pedido[]>([])
  const [tab, setTab] = useState<AdminTab>('pedidos')
  const [rol, setRol] = useState<Rol | null>(null)
  const [cargandoRol, setCargandoRol] = useState(true)
  const [editando, setEditando] = useState<Producto|null>(null)
  const [editandoCat, setEditandoCat] = useState<Categoria|null>(null)
  const [form, setForm] = useState({ nombre:'', descripcion:'', precio:'', emoji:'🍽️', categoria_id:'' })
  const [formCat, setFormCat] = useState({ nombre:'' })
  const reordenarCatsRef = useRef<(from: number, to: number) => void>(() => {})
  const reordenarProdsRef = useRef<(categoriaId: number, from: number, to: number) => void>(() => {})
  const catSort = usePointerSort((_group, from, to) => { reordenarCatsRef.current(from, to) })
  const prodSort = usePointerSort((group, from, to) => { reordenarProdsRef.current(Number(group), from, to) })
  const [imagenFile, setImagenFile] = useState<File|null>(null)
  const [imagenPreview, setImagenPreview] = useState<string>('')
  const [subiendoImagen, setSubiendoImagen] = useState(false)
  const [loading, setLoading] = useState(true)
  const [periodo, setPeriodo] = useState<PeriodoVentas>('hoy')
  const [desdePersonalizado, setDesdePersonalizado] = useState(() => hoyTucuman())
  const [hastaPersonalizado, setHastaPersonalizado] = useState(() => hoyTucuman())
  const [pedidosVentas, setPedidosVentas] = useState<PedidoVenta[]>([])
  const [cargandoVentas, setCargandoVentas] = useState(false)
  const [errorVentas, setErrorVentas] = useState<string | null>(null)
  const [ventasPaginadas, setVentasPaginadas] = useState(false)
  const [ventasRevision, setVentasRevision] = useState(0)
  const [gastos, setGastos] = useState<Gasto[]>([])
  const [cargandoGastos, setCargandoGastos] = useState(false)
  const [errorGastos, setErrorGastos] = useState<string | null>(null)
  const [gastosPaginados, setGastosPaginados] = useState(false)
  const [gastosRevision, setGastosRevision] = useState(0)
  const [editandoGasto, setEditandoGasto] = useState<number | null>(null)
  const [formGasto, setFormGasto] = useState({
    fecha: hoyTucuman(), concepto: '', categoria: 'insumos',
    monto: '', metodo_pago: 'efectivo', notas: ''
  })
  const [fondoInicial, setFondoInicial] = useState('')
  const [efectivoContado, setEfectivoContado] = useState('')
  const [notasArqueo, setNotasArqueo] = useState('')
  const [arqueos, setArqueos] = useState<Arqueo[]>([])
  const [cargandoArqueos, setCargandoArqueos] = useState(false)
  const [errorArqueos, setErrorArqueos] = useState<string | null>(null)
  const [arqueosPaginados, setArqueosPaginados] = useState(false)
  const [arqueosRevision, setArqueosRevision] = useState(0)
  const [guardandoArqueo, setGuardandoArqueo] = useState(false)

  const [busqueda, setBusqueda] = useState('')
  const [filtroEstado, setFiltroEstado] = useState<'todos'|'pendiente'|'preparando'|'en camino'|'entregado'>('todos')

  const [pedidoParaImprimir, setPedidoParaImprimir] = useState<Pedido | null>(null)
  const [autoImprimir, setAutoImprimir] = useState(() => {
    if (typeof window === 'undefined') return false
    return localStorage.getItem('autoImprimir') === 'true'
  })

  const [menuAbierto, setMenuAbierto] = useState(false)
  const [config, setConfig] = useState<Configuracion | null>(null)
  const [formConfig, setFormConfig] = useState({
    nombre_bar: '', costo_envio: '', pedido_minimo: '',
    horario_apertura: '', horario_cierre: ''
  })
  const [formPago, setFormPago] = useState({ titular: '', cbu: '', alias: '' })

  const [audioActivado, setAudioActivado] = useState(false)
  const [permisoNoti, setPermisoNoti] = useState<NotificationPermission>(() => {
    if (typeof window !== 'undefined' && 'Notification' in window) {
      return Notification.permission
    }
    return 'default'
  })

  useEffect(() => {
    if ('Notification' in window && Notification.permission === 'default') {
      Notification.requestPermission().then(p => setPermisoNoti(p))
    }
  }, [])

  useEffect(() => {
    let activo = true
    obtenerRolActual().then(rolActual => {
      if (!activo) return
      setRol(rolActual)
      if (rolActual) setTab(tabInicial(rolActual))
      setCargandoRol(false)
    })
    return () => {
      activo = false
    }
  }, [])

  const activarSonido = () => {
    const audio = new Audio('/notificacion.mp3')
    audio.play().then(() => {
      audio.pause()
      audio.currentTime = 0
      setAudioActivado(true)
    }).catch(() => {
      alert('No se pudo activar el sonido. Intentá de nuevo.')
    })
  }

  const notificarPedido = useCallback(() => {
    if (audioActivado) {
      const audio = new Audio('/notificacion.mp3')
      audio.play().catch(() => {})
    }
    if ('Notification' in window && Notification.permission === 'granted') {
      new Notification(`🛵 Nuevo pedido — ${config?.nombre_bar || 'Bar'}`, {
        body: 'Entrá al panel para verlo',
        icon: '/favicon.ico',
      })
    }
  }, [audioActivado, config?.nombre_bar])

  const cerrarSesion = async () => {
    try {
      const res = await fetch('/api/admin/logout', { method: 'POST' });
      if (res.ok) {
        window.location.replace('/admin/login'); 
      }
    } catch (error) {
      console.error("Error al cerrar sesión:", error);
    }
  };

  const imprimirPedido = useCallback((pedido: Pedido) => {
    setPedidoParaImprimir(pedido)
    setTimeout(() => {
      window.print()
    }, 250)
  }, [])

  const handleToggleAutoImprimir = (val: boolean) => {
    setAutoImprimir(val)
    localStorage.setItem('autoImprimir', String(val))
  }
  
  useEffect(() => {
    cargarDatos()

    // 1. Canal para escuchar los pedidos
    const canalPedidos = supabase
      .channel('cambios-pedidos')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'pedidos' },
        (payload) => {
          setVentasRevision(v => v + 1)
          if (payload.eventType === 'INSERT') {
            notificarPedido()
            cargarDatos().then((nuevosPeds) => {
              const isAuto = localStorage.getItem('autoImprimir') === 'true'
              if (isAuto && nuevosPeds) {
                const nuevo = nuevosPeds.find(p => p.id === payload.new.id)
                if (nuevo) {
                  imprimirPedido(nuevo)
                }
              }
            })
          } else {
            cargarDatos() 
          }
        }
      )
      .subscribe()

    // 2. Canal para escuchar la configuración
    const canalConfig = supabase
      .channel('cambios-config')
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'configuracion' },
        (payload) => {
          console.log("Configuración actualizada:", payload.new)
          setConfig(payload.new as Configuracion)
          setFormConfig({
            nombre_bar: payload.new.nombre_bar,
            costo_envio: payload.new.costo_envio.toString(),
            pedido_minimo: payload.new.pedido_minimo.toString(),
            horario_apertura: payload.new.horario_apertura,
            horario_cierre: payload.new.horario_cierre,
          })
        }
      )
      .subscribe()

    return () => {
      supabase.removeChannel(canalPedidos)
      supabase.removeChannel(canalConfig)
    }
  }, [notificarPedido, imprimirPedido]) // Aquí termina PERFECTAMENTE el useEffect

  // Ahora sí, cargarDatos queda afuera del useEffect y limpia de errores
 
  async function cargarDatos() {
    const [{ data: cats }, { data: prods }, { data: peds }, { data: conf }, { data: pago }] = await Promise.all([
      supabase.from('categorias').select('*').order('orden', { ascending: true }),
      supabase.from('productos').select('*').order('categoria_id').order('orden'),
      supabase.from('pedidos').select('*, pedido_items(*)').order('created_at', { ascending: false }),
      supabase.from('configuracion').select('*').single(),
      supabase.from('config_pago').select('titular,cbu,alias').eq('id', 1).single()
    ])
    setCategorias(cats || [])
    setProductos(prods || [])
    setPedidos(peds || [])
    if (conf) {
      setConfig(conf)
      setFormConfig({
        nombre_bar: conf.nombre_bar,
        costo_envio: conf.costo_envio.toString(),
        pedido_minimo: conf.pedido_minimo.toString(),
        horario_apertura: conf.horario_apertura,
        horario_cierre: conf.horario_cierre,
      })
    }
    if (pago) {
      setFormPago({
        titular: pago.titular || '',
        cbu: pago.cbu || '',
        alias: pago.alias || '',
      })
    }
    setLoading(false)
    return peds || []
  }

  function resumirVentas(peds: PedidoVenta[]) {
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

  function topProductos(peds: PedidoVenta[]) {
    const mapa: Record<string, { nombre: string; cantidad: number; total: number }> = {}
    peds.forEach(p => (p.pedido_items || []).forEach(item => {
      if (!mapa[item.nombre]) mapa[item.nombre] = { nombre: item.nombre, cantidad: 0, total: 0 }
      mapa[item.nombre].cantidad += item.cantidad
      mapa[item.nombre].total += item.precio * item.cantidad
    }))
    return Object.values(mapa).sort((a, b) => b.cantidad - a.cantidad)
  }

  function puntosVentas(peds: PedidoVenta[], desde: string, hasta: string) {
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

  useEffect(() => {
    if (tab !== 'ventas' || !puedeGestionarMenu(rol)) return
    let activo = true
    const rango = obtenerRango(periodo, desdePersonalizado, hastaPersonalizado)

    async function cargarVentas() {
      setCargandoVentas(true)
      setErrorVentas(null)
      try {
        const params = new URLSearchParams({ desde: rango.desde, hasta: rango.hasta })
        const res = await fetch(`/api/admin/ventas?${params.toString()}`, {
          cache: 'no-store',
        })
        const data = await res.json().catch(() => ({}))
        if (!res.ok) {
          throw new Error(data.error || 'No se pudieron cargar las ventas')
        }
        if (!activo) return
        setPedidosVentas((data.pedidos ?? []) as PedidoVenta[])
        setVentasPaginadas(Boolean(data.paginado))
      } catch (e) {
        if (!activo) return
        setPedidosVentas([])
        setErrorVentas('No se pudieron cargar las ventas del período. Intentá de nuevo.')
        console.error('Error cargando ventas:', e)
      } finally {
        if (activo) setCargandoVentas(false)
      }
    }

    cargarVentas()
    return () => { activo = false }
  }, [tab, rol, periodo, desdePersonalizado, hastaPersonalizado, ventasRevision])

  useEffect(() => {
    if (tab !== 'ventas' || !puedeGestionarMenu(rol)) return
    let activo = true
    const rango = obtenerRango(periodo, desdePersonalizado, hastaPersonalizado)

    async function cargarGastos() {
      setCargandoGastos(true)
      setErrorGastos(null)
      try {
        const pageSize = 1000
        const maxPaginas = 100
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
            .range(desdeFila, desdeFila + pageSize - 1)

          if (error) throw error
          const lote = data || []
          acumulado = acumulado.concat(lote)
          paginas += 1
          if (lote.length === pageSize) huboPaginaCompleta = true
          if (lote.length < pageSize || paginas >= maxPaginas) break
          desdeFila += pageSize
        }

        if (!activo) return
        setGastos(acumulado)
        setGastosPaginados(huboPaginaCompleta)
      } catch (e) {
        if (!activo) return
        setGastos([])
        setErrorGastos('No se pudieron cargar los gastos del período. Intentá de nuevo.')
        console.error('Error cargando gastos:', e)
      } finally {
        if (activo) setCargandoGastos(false)
      }
    }

    cargarGastos()
    return () => { activo = false }
  }, [tab, rol, periodo, desdePersonalizado, hastaPersonalizado, gastosRevision])

  useEffect(() => {
    if (tab !== 'ventas' || !puedeGestionarMenu(rol)) return
    let activo = true

    async function cargarArqueos() {
      setCargandoArqueos(true)
      setErrorArqueos(null)
      try {
        const pageSize = 1000
        const maxPaginas = 100
        let desdeFila = 0
        let paginas = 0
        let acumulado: Arqueo[] = []
        let huboPaginaCompleta = false

        while (true) {
          const { data, error } = await supabase
            .from('arqueos')
            .select('*')
            .order('created_at', { ascending: false })
            .range(desdeFila, desdeFila + pageSize - 1)

          if (error) throw error
          const lote = data || []
          acumulado = acumulado.concat(lote)
          paginas += 1
          if (lote.length === pageSize) huboPaginaCompleta = true
          if (lote.length < pageSize || paginas >= maxPaginas) break
          desdeFila += pageSize
        }

        if (!activo) return
        setArqueos(acumulado)
        setArqueosPaginados(huboPaginaCompleta)
      } catch (e) {
        if (!activo) return
        setArqueos([])
        setErrorArqueos('No se pudieron cargar los arqueos guardados.')
        console.error('Error cargando arqueos:', e)
      } finally {
        if (activo) setCargandoArqueos(false)
      }
    }

    cargarArqueos()
    return () => { activo = false }
  }, [tab, rol, arqueosRevision])

  function resumirGastos(lista: Gasto[]) {
    let total = 0, efectivo = 0, transferencia = 0
    lista.forEach(g => {
      const monto = Number(g.monto) || 0
      total += monto
      if (g.metodo_pago === 'efectivo') efectivo += monto
      else if (g.metodo_pago === 'transferencia') transferencia += monto
    })
    return { total, efectivo, transferencia, cantidad: lista.length }
  }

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
    setFormGasto({
      fecha: hoyTucuman(), concepto: '', categoria: 'insumos',
      monto: '', metodo_pago: 'efectivo', notas: ''
    })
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
    setGastosRevision(v => v + 1)
  }

  async function borrarGasto(g: Gasto) {
    if (!confirm(`¿Borrar el gasto "${g.concepto}" de ${formatearFechaYMD(g.fecha)}?`)) return
    const { error } = await supabase.from('gastos').delete().eq('id', g.id)
    if (error) { alert(`Error: ${error.message}`); return }
    if (editandoGasto === g.id) cancelarGasto()
    setGastosRevision(v => v + 1)
  }

  async function guardarArqueo() {
    const rango = obtenerRango(periodo, desdePersonalizado, hastaPersonalizado)
    const ventas = resumirVentas(pedidosVentas)
    const gastosPeriodo = resumirGastos(gastos)

    const fondoStr = fondoInicial.trim().replace(',', '.')
    if (fondoStr !== '' && !/^\d+(\.\d{1,2})?$/.test(fondoStr)) {
      alert('El fondo inicial debe ser un número positivo con hasta 2 decimales'); return
    }
    const fondo = fondoStr === '' ? 0 : Number(fondoStr)
    if (!Number.isFinite(fondo) || fondo < 0) {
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

    const efectivoEsperado = fondo + ventas.efectivo - gastosPeriodo.efectivo
    const diferencia = contado === null ? null : contado - efectivoEsperado
    const resultado = ventas.total - gastosPeriodo.total

    if (!confirm(`¿Guardar el arqueo de ${etiquetaPeriodo}? Queda como snapshot y no se podrá editar ni borrar.`)) return

    setGuardandoArqueo(true)
    const payload = {
      periodo_tipo: periodo,
      desde: rango.desde,
      hasta: rango.hasta,
      fondo_inicial: fondo,
      ventas_total: ventas.total,
      ventas_efectivo: ventas.efectivo,
      ventas_transferencia: ventas.transferencia,
      ventas_sin_especificar: ventas.sinEspecificar,
      ventas_envio: ventas.envio,
      gastos_total: gastosPeriodo.total,
      gastos_efectivo: gastosPeriodo.efectivo,
      gastos_transferencia: gastosPeriodo.transferencia,
      efectivo_esperado: efectivoEsperado,
      efectivo_contado: contado,
      diferencia,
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

  function abrirEditar(p: Producto) {
    setEditando(p)
    setForm({ nombre: p.nombre, descripcion: p.descripcion, precio: p.precio.toString(), emoji: p.emoji, categoria_id: p.categoria_id.toString() })
    setImagenFile(null)
    setImagenPreview(p.imagen_url || '')
  }

  function handleImagenChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (file) {
      setImagenFile(file)
      setImagenPreview(URL.createObjectURL(file))
    }
  }

  function comprimirImagen(file: File, maxSize = 400, quality = 0.8): Promise<Blob> {
    return new Promise((resolve) => {
      const img = new Image()
      img.onload = () => {
        const canvas = document.createElement('canvas')
        let w = img.width, h = img.height
        if (w > h) { if (w > maxSize) { h = Math.round(h * maxSize / w); w = maxSize } }
        else { if (h > maxSize) { w = Math.round(w * maxSize / h); h = maxSize } }
        canvas.width = w
        canvas.height = h
        const ctx = canvas.getContext('2d')!
        ctx.drawImage(img, 0, 0, w, h)
        canvas.toBlob((blob) => resolve(blob!), 'image/jpeg', quality)
      }
      img.src = URL.createObjectURL(file)
    })
  }

  async function guardarProducto() {
    if (!form.nombre || !form.precio) { alert('Completá nombre y precio'); return }
    setSubiendoImagen(true)
    try {
      let imagen_url: string | undefined = undefined
      if (imagenFile) {
        const comprimida = await comprimirImagen(imagenFile)
        const fileName = `${Date.now()}.jpg`
        const { error: uploadError } = await supabase.storage
          .from('productos')
          .upload(fileName, comprimida, { upsert: true, contentType: 'image/jpeg' })
        if (uploadError) {
          alert(`Error subiendo imagen: ${uploadError.message}`)
          setSubiendoImagen(false)
          return
        }
        const { data: urlData } = supabase.storage.from('productos').getPublicUrl(fileName)
        imagen_url = urlData.publicUrl
      }
      const data: {
        nombre: string
        descripcion: string
        precio: number
        emoji: string
        categoria_id: number
        imagen_url?: string
      } = {
        nombre: form.nombre,
        descripcion: form.descripcion,
        precio: parseInt(form.precio),
        emoji: form.emoji,
        categoria_id: parseInt(form.categoria_id),
      }
      if (imagen_url) data.imagen_url = imagen_url
      if (editando) {
        const result = await supabase.from('productos').update(data).eq('id', editando.id)
        if (result.error) { alert(`Error: ${result.error.message}`); setSubiendoImagen(false); return }
      } else {
        const result = await supabase.from('productos').insert({ ...data, activo: true })
        if (result.error) { alert(`Error: ${result.error.message}`); setSubiendoImagen(false); return }
      }
      setEditando(null)
      setForm({ nombre:'', descripcion:'', precio:'', emoji:'🍽️', categoria_id:'' })
      setImagenFile(null)
      setImagenPreview('')
      cargarDatos()
    } finally {
      setSubiendoImagen(false)
    }
  }

  async function quitarImagen() {
    if (!editando) return
    await supabase.from('productos').update({ imagen_url: null }).eq('id', editando.id)
    setImagenPreview('')
    setEditando({ ...editando, imagen_url: undefined })
    cargarDatos()
  }

  async function toggleActivo(p: Producto) {
    await supabase.from('productos').update({ activo: !p.activo }).eq('id', p.id)
    cargarDatos()
  }

  function productosDeCategoria(categoriaId: number) {
    return productos
      .filter(p => p.categoria_id === categoriaId)
      .sort((a, b) => a.orden - b.orden)
  }

  async function reordenarProductos(categoriaId: number, fromIndex: number, toIndex: number) {
    if (fromIndex === toIndex) return
    const enCategoria = productosDeCategoria(categoriaId)
    const reordered = [...enCategoria]
    const [moved] = reordered.splice(fromIndex, 1)
    reordered.splice(toIndex, 0, moved)
    const withNewOrder = reordered.map((p, i) => ({ ...p, orden: i + 1 }))
    const otros = productos.filter(p => p.categoria_id !== categoriaId)
    const catOrden = new Map(categorias.map(c => [c.id, c.orden]))
    const merged = [...otros, ...withNewOrder].sort((a, b) => {
      const catCmp = (catOrden.get(a.categoria_id) ?? 0) - (catOrden.get(b.categoria_id) ?? 0)
      return catCmp !== 0 ? catCmp : a.orden - b.orden
    })
    setProductos(merged)
    const results = await Promise.all(
      withNewOrder.map(p => supabase.from('productos').update({ orden: p.orden }).eq('id', p.id))
    )
    const error = results.find(r => r.error)?.error
    if (error) {
      alert(`Error al reordenar: ${error.message}`)
      cargarDatos()
    }
  }

  function siguienteOrdenCategoria() {
    if (categorias.length === 0) return 1
    return Math.max(...categorias.map(c => c.orden)) + 1
  }

  function abrirEditarCat(c: Categoria) {
    setEditandoCat(c)
    setFormCat({ nombre: c.nombre })
  }

  async function guardarCategoria() {
    if (!formCat.nombre) { alert('Completá el nombre'); return }
    let result
    if (editandoCat) {
      result = await supabase.from('categorias').update({ nombre: formCat.nombre }).eq('id', editandoCat.id)
    } else {
      result = await supabase.from('categorias').insert({ nombre: formCat.nombre, orden: siguienteOrdenCategoria(), activo: true })
    }
    if (result.error) {
      console.error('Error al guardar categoría:', result.error)
      alert(`Error: ${result.error.message}`)
      return
    }
    setEditandoCat(null)
    setFormCat({ nombre:'' })
    cargarDatos()
  }

  async function reordenarCategorias(fromIndex: number, toIndex: number) {
    if (fromIndex === toIndex) return
    const reordered = [...categorias]
    const [moved] = reordered.splice(fromIndex, 1)
    reordered.splice(toIndex, 0, moved)
    const withNewOrder = reordered.map((c, i) => ({ ...c, orden: i + 1 }))
    setCategorias(withNewOrder)
    const results = await Promise.all(
      withNewOrder.map(c => supabase.from('categorias').update({ orden: c.orden }).eq('id', c.id))
    )
    const error = results.find(r => r.error)?.error
    if (error) {
      alert(`Error al reordenar: ${error.message}`)
      cargarDatos()
    }
  }

  reordenarCatsRef.current = reordenarCategorias
  reordenarProdsRef.current = reordenarProductos

  async function toggleActivoCat(c: Categoria) {
    await supabase.from('categorias').update({ activo: !c.activo }).eq('id', c.id)
    cargarDatos()
  }

  async function actualizarMetodoPago(id: number, metodo: string) {
    const valor = metodo === 'efectivo' || metodo === 'transferencia' ? metodo : null
    const { error } = await supabase.from('pedidos').update({ metodo_pago: valor }).eq('id', id)
    if (error) { alert(`Error: ${error.message}`); return }
    setPedidos(prev => prev.map(p => p.id === id ? { ...p, metodo_pago: valor } : p))
  }

  async function cambiarEstado(id: number, estado: string, metodoActual: string | null) {
    if (estado === 'entregado' && metodoActual !== 'efectivo' && metodoActual !== 'transferencia') {
      alert('Elegí el método de pago (efectivo o transferencia) antes de finalizar el pedido.')
      return
    }
    // Al finalizar, confirmamos el método elegido por el cliente en el mismo update:
    // si el update de metodo_pago falla, el pedido no cambia de estado.
    const cambios: {
      estado: string
      metodo_pago?: 'efectivo' | 'transferencia'
    } = { estado }
    if (estado === 'entregado') {
      cambios.metodo_pago = metodoActual as 'efectivo' | 'transferencia'
    }
    const { error } = await supabase.from('pedidos').update(cambios).eq('id', id)
    if (error) { alert(`Error: ${error.message}`); return }
    setPedidos(prev => prev.map(p => p.id === id ? { ...p, ...cambios } : p))
  }

  async function guardarConfig() {
    await supabase.from('configuracion').update({
      nombre_bar: formConfig.nombre_bar,
      costo_envio: parseInt(formConfig.costo_envio),
      pedido_minimo: parseInt(formConfig.pedido_minimo),
      horario_apertura: formConfig.horario_apertura,
      horario_cierre: formConfig.horario_cierre,
    }).eq('id', 1)
    cargarDatos()
    alert('✅ Configuración guardada')
  }

  async function guardarDatosBancarios() {
    const titular = formPago.titular.trim()
    const cbu = formPago.cbu.trim()
    const alias = formPago.alias.trim()

    if (!titular) { alert('Ingresá el titular de la cuenta'); return }
    if (!/^\d{22}$/.test(cbu)) { alert('El CBU debe tener exactamente 22 dígitos'); return }
    if (alias.length < 6 || alias.length > 20) { alert('El alias debe tener entre 6 y 20 caracteres'); return }
    if (!/^[A-Za-z0-9._-]+$/.test(alias)) {
      alert('El alias solo puede tener letras, números, puntos, guiones y guiones bajos'); return
    }
    if (!confirm('¿Guardar los datos bancarios? Se mostrarán a los clientes que paguen por transferencia.')) return

    const { error } = await supabase
      .from('config_pago')
      .upsert({ id: 1, titular, cbu, alias, updated_at: new Date().toISOString() })

    if (error) { alert(`Error: ${error.message}`); return }
    setFormPago({ titular, cbu, alias })
    alert('✅ Datos bancarios guardados')
  }

  async function toggleAbierto() {
   await supabase.from('configuracion').update({ esta_abierto: !config?.esta_abierto }).eq('id', 1)
    cargarDatos()
  }

  if (loading || cargandoRol) return <div className="admin-loading">Cargando datos...</div>

  if (!rol) {
    return (
      <div className="admin-loading" style={{ flexDirection: 'column', gap: 12 }}>
        <div>Tu usuario no tiene un rol asignado o está inactivo.</div>
        <button className="admin-btn-primary" onClick={cerrarSesion}>
          Cerrar sesión
        </button>
      </div>
    )
  }

  const pedidosFiltrados = pedidos.filter(p => {
    if (filtroEstado !== 'todos' && p.estado !== filtroEstado) return false
    if (busqueda.trim() !== '') {
      const q = busqueda.toLowerCase()
      const matchesNum = String(p.numero).toLowerCase().includes(q)
      const matchesClient = String(p.cliente_nombre).toLowerCase().includes(q)
      const matchesTel = String(p.cliente_tel).toLowerCase().includes(q)
      const matchesAddress = String(p.direccion).toLowerCase().includes(q)
      return matchesNum || matchesClient || matchesTel || matchesAddress
    }
    return true
  })

  const rangoVentas = obtenerRango(periodo, desdePersonalizado, hastaPersonalizado)
  const resumenVentas = resumirVentas(pedidosVentas)
  const resumenGastos = resumirGastos(gastos)
  const top = topProductos(pedidosVentas)
  const { puntos: barras, porMes: barrasPorMes } = puntosVentas(pedidosVentas, rangoVentas.desde, rangoVentas.hasta)
  const maxBar = barras.length > 0 ? Math.max(...barras.map(b => b.valor), 1) : 1
  const etiquetaPeriodo = periodo === 'hoy'
    ? 'Hoy'
    : periodo === 'semana'
    ? 'Esta semana'
    : periodo === 'mes'
    ? 'Este mes'
    : periodo === 'ano'
    ? 'Este año'
    : `${formatearFechaYMD(rangoVentas.desde)} al ${formatearFechaYMD(rangoVentas.hasta)}`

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

  return (
    <div className="admin-wrap">
      {/* Header */}
      <header className="admin-header">
        <div className="admin-header-container">
          <div className="admin-header-left">
            <h1 className="admin-title">Bar El Rincón</h1>
            <nav className="admin-tabs">
              {puedeVerTab(rol, 'productos') && (
                <button className={`admin-tab ${tab==='productos' ? 'active' : ''}`} onClick={() => setTab('productos')}>Productos</button>
              )}
              {puedeVerTab(rol, 'categorias') && (
                <button className={`admin-tab ${tab==='categorias' ? 'active' : ''}`} onClick={() => setTab('categorias')}>Categorías</button>
              )}
              <button className={`admin-tab ${tab==='pedidos' ? 'active' : ''}`} onClick={() => setTab('pedidos')}>Pedidos ({pedidos.length})</button>
              {puedeVerTab(rol, 'ventas') && (
                <button className={`admin-tab ${tab==='ventas' ? 'active' : ''}`} onClick={() => setTab('ventas')}>Ventas</button>
              )}
              {puedeVerTab(rol, 'usuarios') && (
                <button className={`admin-tab ${tab==='usuarios' ? 'active' : ''}`} onClick={() => setTab('usuarios')}>Usuarios</button>
              )}
              {puedeVerTab(rol, 'config') && (
                <button className={`admin-tab ${tab==='config' ? 'active' : ''}`} onClick={() => setTab('config')}>⚙️ Config</button>
              )}
            </nav>
          </div>

          <div className="admin-header-actions">
            {!audioActivado ? (
              <button onClick={activarSonido} className="admin-btn-sonido">
                🔔 Activar sonido
              </button>
            ) : (
              <span style={{fontSize:12, opacity:0.8}}>🔔 Sonido OK</span>
            )}
            {permisoNoti === 'granted' ? (
              <span style={{fontSize:12, opacity:0.8}}>💬 Notis ON</span>
            ) : permisoNoti === 'denied' ? (
              <span style={{fontSize:11, color:'#f87171'}}>⚠️ Notis OFF</span>
            ) : null}
            <button onClick={cerrarSesion} className="admin-btn-logout">
              Cerrar Sesión
            </button>
          </div>

          {/* Hamburguesa para móviles */}
          <button className="admin-hamburger-btn" onClick={() => setMenuAbierto(true)}>
            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2.5} stroke="currentColor" style={{ width: 26, height: 26 }}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 6.75h16.5M3.75 12h16.5m-16.5 5.25h16.5" />
            </svg>
          </button>
        </div>
      </header>

      {/* Drawer Móvil */}
      <div className={`admin-drawer-overlay ${menuAbierto ? 'open' : ''}`} onClick={() => setMenuAbierto(false)}></div>
      <div className={`admin-mobile-drawer ${menuAbierto ? 'open' : ''}`}>
        <div className="admin-drawer-header">
          <span className="admin-title" style={{ fontSize: 18 }}>Menú</span>
          <button className="admin-drawer-close" onClick={() => setMenuAbierto(false)}>✕</button>
        </div>

        <nav className="admin-drawer-tabs">
          {puedeVerTab(rol, 'productos') && (
            <button className={`admin-drawer-tab ${tab==='productos' ? 'active' : ''}`} onClick={() => { setTab('productos'); setMenuAbierto(false); }}>Productos</button>
          )}
          {puedeVerTab(rol, 'categorias') && (
            <button className={`admin-drawer-tab ${tab==='categorias' ? 'active' : ''}`} onClick={() => { setTab('categorias'); setMenuAbierto(false); }}>Categorías</button>
          )}
          <button className={`admin-drawer-tab ${tab==='pedidos' ? 'active' : ''}`} onClick={() => { setTab('pedidos'); setMenuAbierto(false); }}>Pedidos ({pedidos.length})</button>
          {puedeVerTab(rol, 'ventas') && (
            <button className={`admin-drawer-tab ${tab==='ventas' ? 'active' : ''}`} onClick={() => { setTab('ventas'); setMenuAbierto(false); }}>Ventas</button>
          )}
          {puedeVerTab(rol, 'usuarios') && (
            <button className={`admin-drawer-tab ${tab==='usuarios' ? 'active' : ''}`} onClick={() => { setTab('usuarios'); setMenuAbierto(false); }}>Usuarios</button>
          )}
          {puedeVerTab(rol, 'config') && (
            <button className={`admin-drawer-tab ${tab==='config' ? 'active' : ''}`} onClick={() => { setTab('config'); setMenuAbierto(false); }}>⚙️ Config</button>
          )}
        </nav>

        <div className="admin-drawer-actions">
          {!audioActivado ? (
            <button onClick={() => { activarSonido(); setMenuAbierto(false); }} className="admin-btn-sonido" style={{ width: '100%' }}>
              🔔 Activar sonido
            </button>
          ) : (
            <span style={{ fontSize: 13, color: '#94a3b8', textAlign: 'center' }}>🔔 Sonido activado</span>
          )}
          {permisoNoti === 'granted' ? (
            <span style={{ fontSize: 12, color: '#94a3b8', textAlign: 'center' }}>💬 Notificaciones ON</span>
          ) : permisoNoti === 'denied' ? (
            <span style={{ fontSize: 12, color: '#f87171', textAlign: 'center' }}>⚠️ Notificaciones bloqueadas</span>
          ) : null}
          <button onClick={() => { cerrarSesion(); setMenuAbierto(false); }} className="admin-btn-logout" style={{ width: '100%', marginTop: 8 }}>
            Cerrar Sesión
          </button>
        </div>
      </div>
{/* Main Content */}
<main className="admin-content">
  
  {/* TAB: PRODUCTOS */}
  {tab === 'productos' && puedeVerTab(rol, 'productos') && (
    <div className="admin-dashboard-grid">
      {/* Editor de Producto */}
      <div className="admin-card">
        <h2 className="admin-card-title">
          <span>{editando ? 'Editar producto' : 'Nuevo producto'}</span>
        </h2>
        
        <div className="admin-label">Nombre</div>
        <input className="admin-input" value={form.nombre} onChange={e => setForm({...form, nombre: e.target.value})} placeholder="Cerveza artesanal"/>

        <div className="admin-grid2">
          <div>
            <div className="admin-label">Precio ($)</div>
            <input className="admin-input" type="number" value={form.precio} onChange={e => setForm({...form, precio: e.target.value})} placeholder="950"/>
          </div>
          <div>
            <div className="admin-label">Categoría</div>
            <select className="admin-input" value={form.categoria_id} onChange={e => setForm({...form, categoria_id: e.target.value})}>
              {categorias.map(c => <option key={c.id} value={c.id}>{c.nombre}</option>)}
            </select>
          </div>
        </div>

        <div className="admin-label">Descripción</div>
        <input className="admin-input" value={form.descripcion} onChange={e => setForm({...form, descripcion: e.target.value})} placeholder="500ml, lúpulo floral"/>

        <div className="admin-label">Emoji (fallback)</div>
        <input className="admin-input" value={form.emoji} onChange={e => setForm({...form, emoji: e.target.value})} placeholder="🍺"/>

        <div className="admin-label">Foto del producto</div>
        <div className="admin-upload-area">
          {imagenPreview && (
            <div className="admin-upload-preview">
              <img src={imagenPreview} alt="Preview" />
              <button className="remove-btn" onClick={() => { setImagenFile(null); setImagenPreview(''); if (editando) quitarImagen(); }}>✕</button>
            </div>
          )}
          <label className="admin-upload-label">
            📷 {imagenPreview ? 'Cambiar foto' : 'Subir foto'}
            <input type="file" accept="image/*" onChange={handleImagenChange} style={{display:'none'}} />
          </label>
        </div>

        <div style={{display:'flex', gap:8, marginTop:8}}>
          <button className="admin-btn-primary" style={{opacity: subiendoImagen ? 0.6 : 1}} onClick={guardarProducto} disabled={subiendoImagen}>
            {subiendoImagen ? 'Subiendo...' : editando ? 'Guardar cambios' : 'Agregar producto'}
          </button>
          {editando && <button className="admin-btn-secondary" onClick={() => { setEditando(null); setImagenFile(null); setImagenPreview('') }}>Cancelar</button>}
        </div>
      </div>

            {/* Listado de Productos */}
            <div className="admin-card">
              <div className="admin-card-title">
                <span>Productos ({productos.length})</span>
              </div>
              <p className="admin-drag-hint">Arrastrá los productos para cambiar el orden dentro de cada categoría</p>
              <div style={{maxHeight:'70vh', overflowY:'auto'}}>
                {categorias.map(cat => {
                  const prods = productosDeCategoria(cat.id)
                  if (prods.length === 0) return null
                  return (
                    <div key={cat.id} className="admin-prod-group">
                      <h3 className="admin-prod-group-title">{cat.nombre}</h3>
                      {prods.map((p, index) => (
                        <div
                          key={p.id}
                          {...prodSort.rowProps(String(cat.id), index)}
                          className={`admin-prod-row admin-cat-row${prodSort.isDragging(String(cat.id), index) ? ' dragging' : ''}${prodSort.isDragOver(String(cat.id), index) ? ' drag-over' : ''}`}
                          style={{opacity: p.activo ? 1 : 0.5}}
                        >
                          <span
                            className="admin-drag-handle"
                            title="Arrastrar para reordenar"
                            aria-hidden
                            onPointerDown={e => prodSort.startSort(e, String(cat.id), index)}
                          >⋮⋮</span>
                          {p.imagen_url ? (
                            <img src={p.imagen_url} alt={p.nombre} className="prod-thumb" />
                          ) : (
                            <span className="prod-emoji">{p.emoji}</span>
                          )}
                          <div className="prod-details">
                            <div className="name">{p.nombre}</div>
                            <div className="meta">${p.precio.toLocaleString('es-AR')}</div>
                          </div>
                          <div className="admin-prod-actions">
                            <button className="admin-btn-small" onClick={() => abrirEditar(p)}>Editar</button>
                            <button className="admin-btn-small" style={{background: p.activo?'#fee2e2':'#dcfce7', color: p.activo?'#dc2626':'#16a34a'}} onClick={() => toggleActivo(p)}>
                              {p.activo ? 'Desactivar' : 'Activar'}
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )
                })}
              </div>
            </div>
          </div>
        )}

      {/* TAB: CATEGORÍAS */}
        {tab === 'categorias' && puedeVerTab(rol, 'categorias') && (
          <div className="admin-dashboard-grid">
            {/* Editor de Categorías */}
            <div className="admin-card">
              <h2 className="admin-card-title">
                <span>{editandoCat ? 'Editar categoría' : 'Nueva categoría'}</span>
              </h2>
              <div className="admin-label">Nombre</div>
              <input className="admin-input" value={formCat.nombre} onChange={e => setFormCat({...formCat, nombre: e.target.value})} placeholder="Ej: Postres"/>
              <div style={{display:'flex', gap:8, marginTop:8}}>
                <button className="admin-btn-primary" onClick={guardarCategoria}>
                  {editandoCat ? 'Guardar cambios' : 'Agregar categoría'}
                </button>
                {editandoCat && <button className="admin-btn-secondary" onClick={() => setEditandoCat(null)}>Cancelar</button>}
              </div>
            </div>
            {/* Listado de Categorías */}
            <div className="admin-card">
              <div className="admin-card-title">
                <span>Categorías ({categorias.length})</span>
              </div>
              <p className="admin-drag-hint">Arrastrá las categorías para cambiar el orden</p>
              <div style={{maxHeight:'70vh', overflowY:'auto'}}>
                {categorias.map((c, index) => (
                  <div
                    key={c.id}
                    {...catSort.rowProps('cat', index)}
                    className={`admin-prod-row admin-cat-row${catSort.isDragging('cat', index) ? ' dragging' : ''}${catSort.isDragOver('cat', index) ? ' drag-over' : ''}`}
                    style={{opacity: c.activo ? 1 : 0.5}}
                  >
                    <span
                      className="admin-drag-handle"
                      title="Arrastrar para reordenar"
                      aria-hidden
                      onPointerDown={e => catSort.startSort(e, 'cat', index)}
                    >⋮⋮</span>
                    <div className="prod-details">
                      <div className="name">{c.nombre}</div>
                      <div className="meta">{productos.filter(p=>p.categoria_id===c.id).length} productos</div>
                    </div>
                    <div className="admin-prod-actions">
                      <button className="admin-btn-small" onClick={() => abrirEditarCat(c)}>Editar</button>
                      <button className="admin-btn-small" style={{background: c.activo?'#fee2e2':'#dcfce7', color: c.activo?'#dc2626':'#16a34a'}} onClick={() => toggleActivoCat(c)}>
                        {c.activo ? 'Desactivar' : 'Activar'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

      {/* TAB: PEDIDOS */}
          {tab === 'pedidos' && puedeVerTab(rol, 'pedidos') && (
            <div>
              <div className="admin-realtime">
                <span className="admin-pulse-dot"></span>
                Conectado en tiempo real
              </div>

              <div className="admin-card" style={{ marginBottom: 20 }}>
                <div className="admin-search-bar">
                  <input 
                    type="text" 
                    className="admin-input admin-search-input" 
                    placeholder="🔍 Buscar por cliente, teléfono, dirección o N° de pedido..." 
                    value={busqueda}
                    onChange={e => setBusqueda(e.target.value)}
                  />
                </div>

                <div className="admin-filter-pills">
                  {(['todos', 'pendiente', 'preparando', 'en camino', 'entregado'] as const).map(est => (
                    <button 
                      key={est} 
                      className={`admin-filter-pill ${filtroEstado === est ? 'active' : ''}`}
                      onClick={() => setFiltroEstado(est)}
                    >
                      {est === 'todos' ? 'Todos' : est.toUpperCase()}
                    </button>
                  ))}
                </div>
              </div>

              {pedidosFiltrados.length === 0 ? (
                <div className="admin-card">
                  <div className="admin-empty">No se encontraron pedidos en esta sección</div>
                </div>
              ) : (
                /* Cambiado el style inline por nuestra clase mágica */
                <div className="admin-pedidos-grid">
                  {pedidosFiltrados.map(p => (
                    <div 
                      key={p.id} 
                      className="admin-pedido-card" 
                      style={{
                        borderLeft: p.estado === 'pendiente' 
                          ? '6px solid #d97706' 
                          : p.estado === 'preparando' 
                          ? '6px solid #2563eb' 
                          : p.estado === 'en camino' 
                          ? '6px solid #7c3aed' 
                          : '6px solid #16a34a'
                      }}
                    >
                      <div className="admin-pedido-header">
                        <div className="admin-pedido-info">
                          <div className="admin-pedido-num-time">
                            <span className="admin-pedido-number">{p.numero}</span>
                            <span className="admin-pedido-time">⏱ {tiempoRelativo(p.created_at)}</span>
                          </div>
                          <div className="admin-pedido-customer">{p.cliente_nombre} · {p.cliente_tel}</div>
                          <div className="admin-pedido-address">{p.direccion}</div>
                          {p.referencia && <div className="admin-pedido-address" style={{ fontSize: 12 }}>Ref: {p.referencia}</div>}
                          {p.nota && <div className="admin-pedido-note">📝 Nota: {p.nota}</div>}
                        </div>
                        <span className={`admin-badge ${p.estado}`}>{p.estado}</span>
                      </div>

                      {(p.pedido_items?.length ?? 0) > 0 && (
                        <div className="admin-pedido-items-box">
                          <div className="admin-pedido-items-title">Detalle del Pedido</div>
                          {p.pedido_items?.map(item => (
                            <div key={item.id} className="admin-pedido-item">
                              <span>
                                <span className="admin-pedido-qty">{item.cantidad}x</span>
                                {item.nombre}
                              </span>
                              <span>${(item.precio * item.cantidad).toLocaleString('es-AR')}</span>
                            </div>
                          ))}
                        </div>
                      )}

                      {/* Agrupamos los datos económicos en un footer limpio */}
                      <div className="admin-pedido-footer-precios">
                        <div className="admin-pedido-payment">
                          Pago: <strong>{etiquetaMetodoPago(p.metodo_pago)}</strong>
                          {p.vuelto ? ` (Vuelto de $${p.vuelto.toLocaleString('es-AR')})` : ''}
                        </div>
                        <div className="admin-pedido-total">
                          Total: <strong>${p.total?.toLocaleString('es-AR')}</strong>
                        </div>
                      </div>

                      <div style={{display:'flex', alignItems:'center', gap:8, margin:'8px 0', flexWrap:'wrap'}}>
                        <span style={{fontSize:12, fontWeight:600, color:'var(--admin-text-muted)'}}>Método de pago:</span>
                        <select
                          className="admin-input"
                          style={{maxWidth:200, padding:'6px 8px'}}
                          value={p.metodo_pago === 'efectivo' || p.metodo_pago === 'transferencia' ? p.metodo_pago : ''}
                          onChange={e => actualizarMetodoPago(p.id, e.target.value)}
                        >
                          <option value="">Sin especificar</option>
                          <option value="efectivo">Efectivo</option>
                          <option value="transferencia">Transferencia</option>
                        </select>
                      </div>

                    {/* Agrupamos las acciones en un contenedor exclusivo */}
                      <div className="admin-pedido-acciones-box">
                        <div className="admin-pedido-estados">
                          {['pendiente','preparando','en camino','entregado'].map(e => (
                            <button 
                              key={e} 
                              className={`admin-btn-estado estado-${e.replace(' ','-')} ${p.estado===e?'active':''}`}
                              onClick={() => cambiarEstado(p.id, e, p.metodo_pago)}
                            >
                              {e.toUpperCase()}
                            </button>
                          ))}
                        </div>
                        <button className="admin-btn-imprimir" onClick={() => imprimirPedido(p)}>
                          🖨️ Imprimir
                        </button>
                      </div>

                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        {/* TAB: VENTAS */}
        {tab === 'ventas' && puedeVerTab(rol, 'ventas') && (
          <div>
            <div className="admin-card" style={{marginBottom: 20}}>
              <div style={{display:'flex', gap:8, flexWrap:'wrap'}}>
                {([
                  ['hoy','Hoy'],
                  ['semana','Semana'],
                  ['mes','Mes'],
                  ['ano','Año'],
                  ['personalizado','Personalizado'],
                ] as const).map(([valor, etiqueta]) => (
                  <button key={valor} onClick={() => setPeriodo(valor)}
                    className="admin-btn-small"
                    style={{
                      background: periodo===valor?'var(--admin-bg-header)':'#ffffff',
                      color: periodo===valor?'#ffffff':'#334155',
                      border: '1px solid var(--admin-border)'
                    }}
                  >
                    {etiqueta}
                  </button>
                ))}
              </div>

              {periodo === 'personalizado' && (
                <div style={{display:'flex', gap:12, marginTop:12, flexWrap:'wrap'}}>
                  <div>
                    <div className="admin-label">Desde</div>
                    <input className="admin-input" type="date" value={desdePersonalizado}
                      max={hastaPersonalizado}
                      onChange={e => setDesdePersonalizado(e.target.value)} />
                  </div>
                  <div>
                    <div className="admin-label">Hasta</div>
                    <input className="admin-input" type="date" value={hastaPersonalizado}
                      min={desdePersonalizado}
                      onChange={e => setHastaPersonalizado(e.target.value)} />
                  </div>
                </div>
              )}

              <div style={{marginTop:12, fontSize:13, color:'var(--admin-text-muted)'}}>
                Período: {etiquetaPeriodo} · {resumenVentas.pedidos} pedido{resumenVentas.pedidos === 1 ? '' : 's'} entregado{resumenVentas.pedidos === 1 ? '' : 's'}
              </div>
              {cargandoVentas && (
                <div style={{marginTop:8, fontSize:13, color:'var(--admin-text-muted)'}}>Cargando ventas...</div>
              )}
              {errorVentas && (
                <div style={{marginTop:8, fontSize:13, color:'#dc2626'}}>{errorVentas}</div>
              )}
              {ventasPaginadas && !cargandoVentas && (
                <div style={{marginTop:8, fontSize:12, color:'var(--admin-text-muted)'}}>
                  Período con más de 1000 pedidos: los datos se cargaron paginados.
                </div>
              )}
            </div>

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
                          style={{ height: `${Math.max(8, (punto.valor/maxBar)*150)}px` }}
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
                🏆 Productos más vendidos — {etiquetaPeriodo}
              </h2>
              {top.length === 0 ? (
                <div className="admin-empty">Sin estadísticas disponibles</div>
              ) : (
                <div>
                  {top.map((p, i) => (
                    <div key={p.nombre} className="admin-prod-row">
                      <div style={{
                        width:28, height:28, borderRadius:'50%', 
                        background:'var(--admin-bg-header)', color:'#fff', 
                        fontSize:12, fontWeight:700, display:'flex', 
                        alignItems:'center', justifyContent:'center', 
                        marginRight:16, flexShrink:0
                      }}>
                        {i+1}
                      </div>
                      <div className="prod-details">
                        <div className="name">{p.nombre}</div>
                        <div className="meta">{p.cantidad} unidades vendidas</div>
                      </div>
                      <div style={{fontWeight:700, fontSize:15}}>{formatearMoneda(p.total)}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="admin-card" style={{marginTop:20}}>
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
              {cargandoGastos && (
                <div style={{marginTop:8, fontSize:13, color:'var(--admin-text-muted)'}}>Cargando gastos...</div>
              )}
              {errorGastos && (
                <div style={{marginTop:8, fontSize:13, color:'#dc2626'}}>{errorGastos}</div>
              )}
              {gastosPaginados && !cargandoGastos && (
                <div style={{marginTop:8, fontSize:12, color:'var(--admin-text-muted)'}}>
                  Período con más de 1000 gastos: los datos se cargaron paginados.
                </div>
              )}
            </div>

            <div className="admin-dashboard-grid">
              <div className="admin-card">
                <h2 className="admin-card-title">
                  <span>{editandoGasto !== null ? 'Editar gasto' : 'Nuevo gasto'}</span>
                </h2>

                <div className="admin-label">Fecha</div>
                <input className="admin-input" type="date" value={formGasto.fecha}
                  onChange={e => setFormGasto({...formGasto, fecha: e.target.value})}/>

                <div className="admin-label">Concepto</div>
                <input className="admin-input" value={formGasto.concepto}
                  onChange={e => setFormGasto({...formGasto, concepto: e.target.value})}
                  placeholder="Compra de bebidas"/>

                <div className="admin-grid2">
                  <div>
                    <div className="admin-label">Categoría</div>
                    <select className="admin-input" value={formGasto.categoria}
                      onChange={e => setFormGasto({...formGasto, categoria: e.target.value})}>
                      {CATEGORIAS_GASTO.map(c => <option key={c.valor} value={c.valor}>{c.etiqueta}</option>)}
                    </select>
                  </div>
                  <div>
                    <div className="admin-label">Monto ($)</div>
                    <input className="admin-input" type="number" step="0.01" min="0.01"
                      value={formGasto.monto}
                      onChange={e => setFormGasto({...formGasto, monto: e.target.value})}
                      placeholder="1500,50"/>
                  </div>
                </div>

                <div className="admin-label">Método de pago</div>
                <select className="admin-input" value={formGasto.metodo_pago}
                  onChange={e => setFormGasto({...formGasto, metodo_pago: e.target.value})}>
                  <option value="efectivo">Efectivo</option>
                  <option value="transferencia">Transferencia</option>
                </select>

                <div className="admin-label">Notas (opcional)</div>
                <textarea className="admin-input" style={{minHeight:70, resize:'vertical'}}
                  value={formGasto.notas}
                  onChange={e => setFormGasto({...formGasto, notas: e.target.value})}
                  placeholder="Detalle libre del gasto"/>

                <div style={{display:'flex', gap:8, marginTop:8}}>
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
                  <div style={{maxHeight:'70vh', overflowY:'auto'}}>
                    {gastos.map(g => (
                      <div key={g.id} className="admin-prod-row" style={{alignItems:'flex-start'}}>
                        <div className="prod-details">
                          <div className="name">{g.concepto}</div>
                          <div className="meta">
                            {formatearFechaYMD(g.fecha)} · {etiquetaCategoriaGasto(g.categoria)} · {etiquetaMetodoPago(g.metodo_pago)}
                          </div>
                          {g.notas && <div className="meta" style={{fontStyle:'italic'}}>{g.notas}</div>}
                        </div>
                        <div style={{fontWeight:700, fontSize:15, marginRight:12, whiteSpace:'nowrap'}}>
                          {formatearMoneda(g.monto)}
                        </div>
                        <div className="admin-prod-actions">
                          <button className="admin-btn-small" onClick={() => abrirEditarGasto(g)}>Editar</button>
                          <button className="admin-btn-small" style={{background:'#fee2e2', color:'#dc2626'}} onClick={() => borrarGasto(g)}>Borrar</button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="admin-card" style={{marginTop:20}}>
              <h2 className="admin-card-title">🧮 Arqueo de caja — {etiquetaPeriodo}</h2>
              <div className="admin-grid2">
                <div>
                  <div className="admin-label">Fondo inicial ($, opcional)</div>
                  <input className="admin-input" type="number" step="0.01" min="0"
                    value={fondoInicial}
                    onChange={e => setFondoInicial(e.target.value)}
                    placeholder="0"/>
                </div>
                <div>
                  <div className="admin-label">Efectivo contado ($)</div>
                  <input className="admin-input" type="number" step="0.01" min="0"
                    value={efectivoContado}
                    onChange={e => setEfectivoContado(e.target.value)}
                    placeholder="Opcional"/>
                </div>
              </div>

              <div style={{marginTop:12}}>
                {filasArqueo.map(([label, valor, destacado]) => (
                  <div key={label} style={{
                    display:'flex', justifyContent:'space-between', padding:'8px 0',
                    borderBottom:'1px solid var(--admin-border)', fontWeight: destacado ? 700 : 400
                  }}>
                    <span>{label}</span>
                    <span>{formatearMoneda(valor)}</span>
                  </div>
                ))}
              </div>

              {diferencia !== null && (
                <div style={{
                  marginTop:12, padding:'10px 12px', borderRadius:8,
                  background:diferenciaFondo, color:diferenciaColor, fontWeight:600
                }}>
                  {diferenciaTexto}
                </div>
              )}

              {resumenVentas.sinEspecificar > 0 && (
                <div style={{
                  marginTop:12, fontSize:13, color:'#b45309',
                  background:'#fef3c7', padding:'8px 12px', borderRadius:8
                }}>
                  Pedidos sin método de pago (aparte, no entran en efectivo/transferencia):
                  {' '}{resumenVentas.sinEspecificarCantidad} pedido{resumenVentas.sinEspecificarCantidad === 1 ? '' : 's'} por {formatearMoneda(resumenVentas.sinEspecificar)}.
                </div>
              )}

              <div className="admin-label">Notas del arqueo (opcional)</div>
              <textarea className="admin-input" style={{minHeight:70, resize:'vertical'}}
                value={notasArqueo}
                onChange={e => setNotasArqueo(e.target.value)}
                placeholder="Observaciones del cierre"/>

              <button className="admin-btn-primary" style={{marginTop:8, opacity: guardandoArqueo ? 0.6 : 1}}
                onClick={guardarArqueo} disabled={guardandoArqueo}>
                {guardandoArqueo ? 'Guardando...' : 'Guardar arqueo'}
              </button>
              <div style={{marginTop:8, fontSize:12, color:'var(--admin-text-muted)'}}>
                El arqueo se guarda como snapshot: no se puede editar ni borrar.
              </div>
            </div>

            <div className="admin-card" style={{marginTop:20}}>
              <h2 className="admin-card-title">📚 Arqueos guardados ({arqueos.length})</h2>
              {cargandoArqueos && (
                <div style={{fontSize:13, color:'var(--admin-text-muted)'}}>Cargando arqueos...</div>
              )}
              {errorArqueos && <div style={{fontSize:13, color:'#dc2626'}}>{errorArqueos}</div>}
              {arqueosPaginados && !cargandoArqueos && (
                <div style={{fontSize:12, color:'var(--admin-text-muted)'}}>Más de 1000 arqueos: listado paginado.</div>
              )}
              {arqueos.length === 0 && !cargandoArqueos && !errorArqueos && (
                <div className="admin-empty">Todavía no hay arqueos guardados</div>
              )}
              {arqueos.map(a => (
                <details key={a.id} style={{
                  border:'1px solid var(--admin-border)', borderRadius:10,
                  padding:'10px 12px', marginTop:8
                }}>
                  <summary style={{cursor:'pointer', fontWeight:600}}>
                    {formatearFechaYMD(a.desde)} al {formatearFechaYMD(a.hasta)} · Resultado {formatearMoneda(a.resultado)}
                  </summary>
                  <div style={{marginTop:10, fontSize:13, display:'grid', gap:4}}>
                    <div>Ventas: {formatearMoneda(a.ventas_total)} (efectivo {formatearMoneda(a.ventas_efectivo)} · transferencia {formatearMoneda(a.ventas_transferencia)})</div>
                    <div>Gastos: {formatearMoneda(a.gastos_total)} (efectivo {formatearMoneda(a.gastos_efectivo)} · transferencia {formatearMoneda(a.gastos_transferencia)})</div>
                    <div>Fondo inicial: {formatearMoneda(a.fondo_inicial)} · Efectivo esperado: {formatearMoneda(a.efectivo_esperado)}</div>
                    <div>
                      Efectivo contado: {a.efectivo_contado === null ? 'No informado' : formatearMoneda(a.efectivo_contado)}
                      {' '}· Diferencia: {a.diferencia === null ? '—' : formatearMoneda(a.diferencia)}
                    </div>
                    {a.ventas_sin_especificar > 0 && <div>Sin método de pago (aparte): {formatearMoneda(a.ventas_sin_especificar)}</div>}
                    {a.ventas_envio > 0 && <div>De los cuales envío: {formatearMoneda(a.ventas_envio)}</div>}
                    {a.notas && <div style={{fontStyle:'italic'}}>Notas: {a.notas}</div>}
                    <div style={{color:'var(--admin-text-muted)'}}>Guardado: {new Date(a.created_at).toLocaleString('es-AR')}</div>
                  </div>
                </details>
              ))}
            </div>
          </div>
        )}

        {/* TAB: CONFIGURACIÓN */}
        {tab === 'config' && puedeVerTab(rol, 'config') && (
          <div className="admin-dashboard-grid">
            
            <div className="admin-card">
              <h2 className="admin-card-title">⚙️ Configuración general</h2>

              <div className="admin-label">Nombre del bar</div>
              <input className="admin-input" value={formConfig.nombre_bar}
                onChange={e => setFormConfig({...formConfig, nombre_bar: e.target.value})}
                placeholder="Bar El Rincón"/>

              <div className="admin-grid2">
                <div>
                  <div className="admin-label">Costo de envío ($)</div>
                  <input className="admin-input" type="number" value={formConfig.costo_envio}
                    onChange={e => setFormConfig({...formConfig, costo_envio: e.target.value})}
                    placeholder="500"/>
                </div>
                <div>
                  <div className="admin-label">Pedido mínimo ($)</div>
                  <input className="admin-input" type="number" value={formConfig.pedido_minimo}
                    onChange={e => setFormConfig({...formConfig, pedido_minimo: e.target.value})}
                    placeholder="1500"/>
                </div>
              </div>

              <div className="admin-grid2">
                <div>
                  <div className="admin-label">Horario apertura</div>
                  <input className="admin-input" type="time" value={formConfig.horario_apertura}
                    onChange={e => setFormConfig({...formConfig, horario_apertura: e.target.value})}/>
                </div>
                <div>
                  <div className="admin-label">Horario cierre</div>
                  <input className="admin-input" type="time" value={formConfig.horario_cierre}
                    onChange={e => setFormConfig({...formConfig, horario_cierre: e.target.value})}/>
                </div>
              </div>

              <button className="admin-btn-primary" onClick={guardarConfig}>Guardar configuración</button>
            </div>

            <div>
              <div className="admin-card">
                <h2 className="admin-card-title">Estado del bar</h2>
                <div className="admin-config-estado">
                  <div>
                    <div style={{fontWeight:600}}>El bar está actualmente:</div>
                    <div style={{
                      fontSize:16, 
                      color: config?.esta_abierto? '#16a34a' : '#dc2626', 
                      fontWeight:700, 
                      marginTop:4
                    }}>
                      {config?.esta_abierto?  '🟢 Abierto' : '🔴 Cerrado'}
                    </div>
                  </div>
                  <button
                    onClick={toggleAbierto}
                    className="admin-btn-primary" 
                    style={{
                      background: config?.esta_abierto ? '#ef4444' : '#16a34a',
                      boxShadow: 'none'
                    }}
                  >
                    {config?.esta_abierto ? 'Cerrar bar' : 'Abrir bar'}
                  </button>
                </div>
              </div>

              <div className="admin-card" style={{ marginTop: 20 }}>
                <h2 className="admin-card-title">🖨️ Impresión Automática</h2>
                <div className="admin-config-estado">
                  <div>
                    <div style={{fontWeight:600}}>Imprimir comandas automáticamente:</div>
                    <div style={{ fontSize: 13, color: 'var(--admin-text-muted)', marginTop: 4 }}>
                      Dispara la impresión al recibir un nuevo pedido.
                    </div>
                  </div>
                  <button 
                    onClick={() => handleToggleAutoImprimir(!autoImprimir)}
                    className="admin-btn-primary"
                    style={{
                      background: autoImprimir ? '#16a34a' : '#64748b',
                      boxShadow: 'none'
                    }}
                  >
                    {autoImprimir ? '🟢 HABILITADO' : '🔴 DESHABILITADO'}
                  </button>
                </div>
              </div>

              {esAdmin(rol) && (
                <div className="admin-card" style={{ marginTop: 20 }}>
                  <h2 className="admin-card-title">🏦 Datos bancarios (transferencias)</h2>

                  <div className="admin-label">Titular de la cuenta</div>
                  <input className="admin-input" value={formPago.titular}
                    onChange={e => setFormPago({...formPago, titular: e.target.value})}
                    placeholder="Nombre y apellido / razón social"/>

                  <div className="admin-label">CBU (22 dígitos)</div>
                  <input className="admin-input" inputMode="numeric" maxLength={22}
                    value={formPago.cbu}
                    onChange={e => setFormPago({...formPago, cbu: e.target.value.replace(/\D/g, '').slice(0, 22)})}
                    placeholder="0000000000000000000000"/>

                  <div className="admin-label">Alias (6 a 20 caracteres)</div>
                  <input className="admin-input" maxLength={20} value={formPago.alias}
                    onChange={e => setFormPago({...formPago, alias: e.target.value})}
                    placeholder="bar.rincon.tuc"/>

                  <div style={{ fontSize: 12, color: 'var(--admin-text-muted)', marginTop: 6 }}>
                    Se muestran en el checkout para pagos por transferencia, con botones para copiar.
                  </div>

                  <button className="admin-btn-primary" style={{ marginTop: 8 }} onClick={guardarDatosBancarios}>
                    Guardar datos bancarios
                  </button>
                </div>
              )}
            </div>

          </div>
        )}

        {tab === 'usuarios' && puedeVerTab(rol, 'usuarios') && <UsuariosPanel />}

      </main>

      <div id="ticket-impresion-container">
        {pedidoParaImprimir && (
          <div id="ticket-impresion">
            <div className="ticket-header">
              <div className="ticket-title">{config?.nombre_bar || 'Bar El Rincón'}</div>
              <div className="ticket-subtitle">COMANDA DE COCINA</div>
            </div>
            
            <div className="ticket-section" style={{ textAlign: 'center', fontSize: '18px', fontWeight: 'bold' }}>
              PEDIDO {pedidoParaImprimir.numero}
            </div>

            <div className="ticket-section">
              <div className="ticket-meta-row"><strong>Fecha:</strong> {new Date(pedidoParaImprimir.created_at).toLocaleString('es-AR')}</div>
              <div className="ticket-meta-row"><strong>Cliente:</strong> {pedidoParaImprimir.cliente_nombre}</div>
              <div className="ticket-meta-row"><strong>Tel:</strong> {pedidoParaImprimir.cliente_tel}</div>
              <div className="ticket-meta-row"><strong>Dirección:</strong> {pedidoParaImprimir.direccion}</div>
              {pedidoParaImprimir.referencia && (
                <div className="ticket-meta-row"><strong>Ref:</strong> {pedidoParaImprimir.referencia}</div>
              )}
              {pedidoParaImprimir.nota && (
                <div className="ticket-meta-row" style={{ marginTop: 6, padding: '4px', border: '1px solid #000' }}>
                  <strong>NOTA: {pedidoParaImprimir.nota}</strong>
                </div>
              )}
            </div>

            <div className="ticket-section">
              <div className="ticket-items-header">
                <span>Cant</span>
                <span>Producto</span>
                <span style={{ textAlign: 'right' }}>Subt</span>
              </div>
              <div style={{ borderBottom: '1px solid #000', marginBottom: 4 }} />
              {pedidoParaImprimir.pedido_items?.map(item => (
                <div key={item.id} className="ticket-item-row">
                  <span className="ticket-qty">{item.cantidad}x</span>
                  <span>{item.nombre}</span>
                  <span className="ticket-price">${(item.precio * item.cantidad).toLocaleString('es-AR')}</span>
                </div>
              ))}
            </div>

            <div className="ticket-total-box">
              TOTAL: ${pedidoParaImprimir.total?.toLocaleString('es-AR')}
            </div>

            <div className="ticket-section" style={{ borderTop: '1px dashed #000', marginTop: 10, paddingTop: 6 }}>
              <div className="ticket-meta-row"><strong>Pago:</strong> {etiquetaMetodoPago(pedidoParaImprimir.metodo_pago)}</div>
              {pedidoParaImprimir.vuelto && (
                <div className="ticket-meta-row"><strong>Vuelto:</strong> ${pedidoParaImprimir.vuelto.toLocaleString('es-AR')}</div>
              )}
            </div>

            <div className="ticket-footer">
              *** FIN DE COMANDA ***
            </div>
          </div>
        )}
      </div>

    </div>
  )
}