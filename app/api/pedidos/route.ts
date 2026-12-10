import { NextResponse } from 'next/server'
import { z } from 'zod'
import { getSupabaseAdminClient } from '@/lib/supabase-server'

const MAX_COMPROBANTE_BYTES = 5 * 1024 * 1024
const MIMES_COMPROBANTE = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'application/pdf',
])

const itemSchema = z.object({
  id: z.coerce.number().int().positive(),
  qty: z.coerce.number().int().positive().max(999),
})

const textoOpcional = z
  .string()
  .trim()
  .max(500)
  .optional()
  .nullable()
  .transform(v => (v ? v : null))

const pedidoSchema = z.object({
  cliente_nombre: z.string().trim().min(1, 'Falta el nombre').max(120),
  cliente_tel: z.string().trim().min(5, 'Teléfono inválido').max(40),
  direccion: z.string().trim().min(1, 'Falta la dirección').max(200),
  referencia: textoOpcional,
  nota: textoOpcional,
  metodo_pago: z.enum(['efectivo', 'transferencia']),
  vuelto: z.preprocess(
    v => (v === '' || v === null || v === undefined ? null : v),
    z.coerce.number().int().nonnegative().nullable()
  ),
  comprobante_path: z.string().trim().optional().nullable(),
  items: z
    .array(itemSchema)
    .min(1, 'El pedido no tiene productos')
    .max(100, 'Demasiados productos en el pedido'),
})

export async function POST(request: Request) {
  const supabase = getSupabaseAdminClient()

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Body inválido' }, { status: 400 })
  }

  const parsed = pedidoSchema.safeParse(body)
  if (!parsed.success) {
    const primerError = parsed.error.issues[0]?.message ?? 'Datos del pedido inválidos'
    return NextResponse.json({ error: primerError }, { status: 400 })
  }

  const data = parsed.data

  // El local debe estar abierto para aceptar pedidos (el cliente también lo
  // bloquea, pero el servidor es la fuente de verdad).
  const { data: config, error: errorConfig } = await supabase
    .from('configuracion')
    .select('costo_envio,pedido_minimo,esta_abierto')
    .eq('id', 1)
    .single()

  if (errorConfig || !config) {
    console.error('Error consultando configuración:', errorConfig)
    return NextResponse.json({ error: 'No se pudo obtener la configuración del local' }, { status: 500 })
  }

  if (config.esta_abierto !== true) {
    return NextResponse.json(
      { error: 'El local está cerrado en este momento. No se pueden confirmar pedidos.' },
      { status: 400 }
    )
  }

  // Para transferencias exigimos un comprobante subido al bucket privado,
  // con el formato de ruta que genera el checkout: "pedidos/<archivo>".
  let comprobantePath: string | null = null
  if (data.metodo_pago === 'transferencia') {
    const path = data.comprobante_path
    if (typeof path !== 'string' || !/^pedidos\/[A-Za-z0-9._-]+$/.test(path)) {
      return NextResponse.json({ error: 'Falta el comprobante de la transferencia' }, { status: 400 })
    }

    // Confirmar contra Storage que el archivo realmente se subió (y con el
    // tamaño/tipo esperados) antes de crear el pedido.
    const { data: archivo, error: errorArchivo } = await supabase.storage
      .from('comprobantes')
      .info(path)

    if (errorArchivo || !archivo) {
      const noEncontrado = errorArchivo?.status === 404 || errorArchivo?.statusCode === '404'
      if (!noEncontrado) {
        console.error('Error consultando el comprobante:', errorArchivo)
      }
      return NextResponse.json(
        { error: noEncontrado ? 'El comprobante no se encontró. Volvé a subirlo.' : 'No se pudo validar el comprobante' },
        { status: noEncontrado ? 400 : 500 }
      )
    }

    if (
      (archivo.size ?? 0) > MAX_COMPROBANTE_BYTES ||
      !archivo.contentType ||
      !MIMES_COMPROBANTE.has(archivo.contentType)
    ) {
      return NextResponse.json(
        { error: 'El comprobante debe ser una imagen o PDF de hasta 5 MB' },
        { status: 400 }
      )
    }

    comprobantePath = path
  }

  // Agrupar cantidades por producto (evita ids duplicados en el payload).
  const cantidades = new Map<number, number>()
  for (const item of data.items) {
    cantidades.set(item.id, (cantidades.get(item.id) ?? 0) + item.qty)
  }
  const ids = [...cantidades.keys()]

  // Recalcular TODO desde la base: el cliente no fija precios ni totales.
  const { data: productos, error: errorProductos } = await supabase
    .from('productos')
    .select('id,nombre,precio')
    .in('id', ids)
    .eq('activo', true)

  if (errorProductos) {
    console.error('Error consultando productos:', errorProductos)
    return NextResponse.json({ error: 'Error al validar los productos del pedido' }, { status: 500 })
  }

  const productosPorId = new Map((productos ?? []).map(p => [p.id, p]))
  if (productosPorId.size !== ids.length) {
    return NextResponse.json(
      { error: 'Hay productos que ya no están disponibles. Actualizá el menú e intentá de nuevo.' },
      { status: 400 }
    )
  }

  const itemsParaInsertar = ids.map(id => {
    const producto = productosPorId.get(id)!
    const qty = cantidades.get(id)!
    return {
      producto_id: id,
      nombre: producto.nombre,
      precio: Number(producto.precio),
      cantidad: qty,
    }
  })

  const subtotal = itemsParaInsertar.reduce((acc, i) => acc + i.precio * i.cantidad, 0)
  const envio = Number(config.costo_envio) || 0
  const total = subtotal + envio
  const pedidoMinimo = Number(config.pedido_minimo) || 0

  if (pedidoMinimo > 0 && subtotal < pedidoMinimo) {
    return NextResponse.json(
      { error: `El pedido mínimo es de $${pedidoMinimo.toLocaleString('es-AR')}` },
      { status: 400 }
    )
  }

  // Alta atómica (pedido + items) vía RPC. El número lo asigna la secuencia
  // en el DEFAULT de pedidos.numero.
  const { data: pedido, error: errorPedido } = await supabase.rpc('crear_pedido', {
    p_cliente_nombre: data.cliente_nombre,
    p_cliente_tel: data.cliente_tel,
    p_direccion: data.direccion,
    p_referencia: data.referencia ?? null,
    p_nota: data.nota ?? null,
    p_metodo_pago: data.metodo_pago,
    p_vuelto: data.vuelto ?? null,
    p_subtotal: subtotal,
    p_envio: envio,
    p_total: total,
    p_comprobante_path: comprobantePath,
    p_items: itemsParaInsertar,
  })

  if (errorPedido || !pedido) {
    console.error('Error creando pedido:', errorPedido)
    return NextResponse.json({ error: 'Error al guardar el pedido' }, { status: 500 })
  }

  return NextResponse.json({ pedido })
}
