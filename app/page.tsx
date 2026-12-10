'use client'

import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'

interface Categoria { id: number; nombre: string; orden: number }
interface Producto { id: number; nombre: string; descripcion: string; precio: number; emoji: string; categoria_id: number; activo: boolean; orden: number; imagen_url?: string }
interface CartItem extends Producto { qty: number }
interface ConfigBar {
  nombre_bar: string; costo_envio: number; pedido_minimo: number
  esta_abierto: boolean; horario_apertura: string; horario_cierre: string
}

export default function Home() {
  const [categorias, setCategorias] = useState<Categoria[]>([])
  const [config, setConfig] = useState<ConfigBar | null>(null)
  const [productos, setProductos] = useState<Producto[]>([])
  const [currentCat, setCurrentCat] = useState('Todo')
  const [cart, setCart] = useState<Record<number, CartItem>>({})
  const [step, setStep] = useState('menu')
  const [pagoSel, setPagoSel] = useState('efectivo')
  const [nota, setNota] = useState('')
  const [nombre, setNombre] = useState('')
  const [tel, setTel] = useState('')
  const [dir, setDir] = useState('')
  const [ref, setRef] = useState('')
  const [vuelto, setVuelto] = useState('')
  const [pedidoNum, setPedidoNum] = useState('')
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null) // ✅ NUEVO: para mostrar si algo falló al cargar
  const [enviando, setEnviando] = useState(false) // ✅ CAMBIO 1: nuevo estado para bloquear doble click
  const [recordar, setRecordar] = useState(false) // ✅ NUEVO: checkbox "Recordar mis datos"
  const [configPago, setConfigPago] = useState<{ titular: string; cbu: string; alias: string } | null>(null)
  const [comprobante, setComprobante] = useState<File | null>(null)
  const [copiado, setCopiado] = useState<string | null>(null)

  // ✅ MODIFICACIÓN: localStorage en su propio useEffect separado
  // antes estaba mezclado con el de Supabase y fallaba inconsistentemente
  useEffect(() => {
    const guardado = localStorage.getItem('datosCliente')
    if (!guardado) return
    try {
      const datos = JSON.parse(guardado)
      queueMicrotask(() => {
        setNombre(datos.nombre || '')
        setTel(datos.tel || '')
        setDir(datos.dir || '')
        setRef(datos.ref || '')
        setRecordar(true)
      })
    } catch {
      localStorage.removeItem('datosCliente')
    }
  }, [])

  useEffect(() => {
    const cargarDatos = async () => {
      // ✅ CORREGIDO: try/catch/finally para que loading siempre se apague
      // y podamos ver el error real en consola en vez de spinner infinito
      try {
        setLoadError(null)

        const { data: cats, error: e1 } = await supabase
          .from('categorias')
          .select('*')
          .eq('activo', true)
          .order('orden', { ascending: true })

        const { data: prods, error: e2 } = await supabase
          .from('productos')
          .select('*')
          .eq('activo', true)
          .order('orden', { ascending: true })

        const { data: cfg, error: e3 } = await supabase
          .from('configuracion')
          .select('nombre_bar,costo_envio,pedido_minimo,esta_abierto,horario_apertura,horario_cierre')
          .single()

        const { data: cfgPago, error: e4 } = await supabase
          .from('config_pago')
          .select('titular,cbu,alias')
          .eq('id', 1)
          .single()

        if (e1) console.error('Error cargando categorías:', e1)
        if (e2) console.error('Error cargando productos:', e2)
        if (e3) console.error('Error cargando configuración:', e3)
        if (e4) console.error('Error cargando datos de pago:', e4)

        setCategorias(cats || [])
        setProductos(prods || [])
        setConfig(cfg)
        setConfigPago(cfgPago || null)
      } catch (err) {
        console.error('Error cargando datos:', err)
        setLoadError('No se pudo cargar el menú. Revisá tu conexión e intentá de nuevo.')
      } finally {
        setLoading(false) // ✅ esto SIEMPRE se ejecuta, haya error o no
      }
    }

    cargarDatos()

    const canalMenu = supabase
      .channel('menu-realtime')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'productos' },
        () => cargarDatos()
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'categorias' },
        () => cargarDatos()
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'configuracion' },
        () => cargarDatos()
      )
      .subscribe()

    return () => {
      supabase.removeChannel(canalMenu)
    }
  }, [])

  const cats = ['Todo', ...categorias.map(c => c.nombre)]

  const productosOrdenados = [...productos].sort((a, b) => {
    const catA = categorias.find(c => c.id === a.categoria_id)
    const catB = categorias.find(c => c.id === b.categoria_id)
    const cmpCat = (catA?.orden ?? 999) - (catB?.orden ?? 999)
    return cmpCat !== 0 ? cmpCat : a.orden - b.orden
  })

  const filtered = currentCat === 'Todo'
    ? productosOrdenados
    : productosOrdenados.filter(p => {
        const cat = categorias.find(c => c.nombre === currentCat)
        return cat && p.categoria_id === cat.id
      })

  const secciones = currentCat === 'Todo'
    ? categorias
        .map(cat => ({
          nombre: cat.nombre,
          productos: filtered.filter(p => p.categoria_id === cat.id),
        }))
        .filter(s => s.productos.length > 0)
    : [{ nombre: currentCat, productos: filtered }]

  const addToCart = (p: Producto) => {
    setCart(prev => ({
      ...prev,
      [p.id]: { ...p, qty: (prev[p.id]?.qty || 0) + 1 }
    }))
  }

  const changeQty = (id: number, delta: number) => {
    setCart(prev => {
      const item = prev[id]
      if (!item) return prev
      const newQty = item.qty + delta
      if (newQty <= 0) {
        const next = { ...prev }
        delete next[id]
        return next
      }
      return { ...prev, [id]: { ...item, qty: newQty } }
    })
  }

  const cartItems = Object.values(cart)
  const cartCount = cartItems.reduce((a, i) => a + i.qty, 0)
  const cartSubtotal = cartItems.reduce((a, i) => a + i.precio * i.qty, 0)
  const envio = Number(config?.costo_envio) || 0
  const cartTotal = cartSubtotal + envio
  const barCerrado = config?.esta_abierto === false
  const pedidoMinimo = Number(config?.pedido_minimo) || 0
  const cumplePedidoMinimo = pedidoMinimo <= 0 || cartSubtotal >= pedidoMinimo
  const faltantePedidoMinimo = Math.max(0, pedidoMinimo - cartSubtotal)

  const copiar = async (texto: string, campo: string) => {
    try {
      await navigator.clipboard.writeText(texto)
      setCopiado(campo)
      setTimeout(() => setCopiado(null), 2000)
    } catch {
      alert(`No se pudo copiar automáticamente. Copiá manualmente: ${texto}`)
    }
  }

  const handleComprobanteChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] || null
    if (!file) { setComprobante(null); return }
    if (file.size > 5 * 1024 * 1024) {
      alert('El comprobante no puede superar los 5 MB')
      e.target.value = ''
      setComprobante(null)
      return
    }
    const permitido = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf']
    if (!permitido.includes(file.type)) {
      alert('El comprobante debe ser una imagen o un PDF')
      e.target.value = ''
      setComprobante(null)
      return
    }
    setComprobante(file)
  }

  // ✅ CAMBIO 2: función confirmar protegida contra doble click
  const confirmar = async () => {
    if (!nombre || !tel || !dir) { alert('Completá nombre, teléfono y dirección'); return }
    if (barCerrado) { alert('El local está cerrado en este momento. No podés confirmar pedidos.'); return }
    if (!cumplePedidoMinimo) {
      alert(`El pedido mínimo es de $${pedidoMinimo.toLocaleString('es-AR')}`)
      return
    }
    if (pagoSel === 'transferencia' && !comprobante) {
      alert('Adjuntá el comprobante de la transferencia para confirmar el pedido')
      return
    }
    if (enviando) return       // corta si ya se está enviando
    setEnviando(true)          // bloquea el botón
    try {
      // ✅ NUEVO: guardar o limpiar datos según el checkbox
      if (recordar) {
        localStorage.setItem('datosCliente', JSON.stringify({ nombre, tel, dir, ref }))
      } else {
        localStorage.removeItem('datosCliente')
      }

      let comprobantePath: string | null = null
      if (pagoSel === 'transferencia' && comprobante) {
        const resFirma = await fetch('/api/pedidos/comprobante', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contentType: comprobante.type,
            size: comprobante.size,
          }),
        })
        if (!resFirma.ok) {
          const errData = await resFirma.json().catch(() => ({}))
          alert(errData.error || 'No se pudo preparar la subida del comprobante. Intentá de nuevo.')
          return
        }
        const { path, token } = await resFirma.json()

        const { error: uploadError } = await supabase.storage
          .from('comprobantes')
          .uploadToSignedUrl(path, token, comprobante, { contentType: comprobante.type })
        if (uploadError) {
          alert('No se pudo subir el comprobante. Intentá de nuevo.')
          return
        }
        comprobantePath = path
      }

      const res = await fetch('/api/pedidos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          cliente_nombre: nombre, cliente_tel: tel, direccion: dir,
          referencia: ref, nota, metodo_pago: pagoSel,
          vuelto: vuelto ? parseInt(vuelto) : null,
          comprobante_path: comprobantePath,
          items: cartItems.map(i => ({ id: i.id, qty: i.qty }))
        })
      })
      if (!res.ok) {
        // ✅ NUEVO: si el server responde error, avisamos en vez de quedar colgado
        const errData = await res.json().catch(() => ({}))
        alert(errData.error || 'No se pudo confirmar el pedido. Intentá de nuevo.')
        return
      }
      const data = await res.json()
      setPedidoNum(data.pedido.numero)
      setCart({})
      setComprobante(null)
      setStep('ok')
    } catch (err) {
      console.error('Error confirmando pedido:', err)
      alert('Error de conexión al confirmar el pedido. Intentá de nuevo.')
    } finally {
      setEnviando(false)       // reactiva si algo falla
    }
  }

  const nuevoPedido = () => {
    const guardado = localStorage.getItem('datosCliente')
    let datos: { nombre?: string; tel?: string; dir?: string; ref?: string } | null = null
    if (guardado) {
      try {
        datos = JSON.parse(guardado)
      } catch {
        localStorage.removeItem('datosCliente')
      }
    }
    if (datos) {
      setNombre(datos.nombre || '')
      setTel(datos.tel || '')
      setDir(datos.dir || '')
      setRef(datos.ref || '')
      setRecordar(true)
    } else {
      setNombre(''); setTel(''); setDir(''); setRef('')
      setRecordar(false)
    }
    setNota(''); setVuelto('')
    setComprobante(null)
    setStep('menu')
  }

  if (loading) return <div className="loading">Cargando menú...</div>

  // ✅ NUEVO: si falló la carga, mostramos mensaje con botón de reintentar
  // en vez de spinner infinito o pantalla en blanco
  if (loadError) {
    return (
      <div className="loading" style={{ flexDirection: 'column', gap: 12 }}>
        <div>{loadError}</div>
        <button className="confirm-btn" onClick={() => window.location.reload()}>
          Reintentar
        </button>
      </div>
    )
  }

  return (
    <div className="phone-frame">

    
      {/* STEP MENU */}
      {step === 'menu' && (
        <>
          <div className="header">
            <div className="header-top">
              <div>
                <div className="bar-name">{config?.nombre_bar || 'Bar'}</div>
                <div className="bar-sub">Delivery · Pedidos online</div>
              </div>
              <span className={config?.esta_abierto ? 'open-badge' : 'closed-badge'}>
                {config?.esta_abierto ? 'Abierto' : 'Cerrado'}
              </span>
            </div>
            <div className="delivery-info">
              <div className="dinfo">Entrega: <span>{config?.horario_apertura || ''} - {config?.horario_cierre || ''}</span></div>
              <div className="dinfo">Envío: <span>${config?.costo_envio?.toLocaleString('es-AR') || '0'}</span></div>
              <div className="dinfo">Min: <span>${config?.pedido_minimo?.toLocaleString('es-AR') || '0'}</span></div>
            </div>
          </div>
          <div className="cats-scroll">
            {cats.map(c => (
              <button key={c} className={`cat-pill${c === currentCat ? ' active' : ''}`} onClick={() => setCurrentCat(c)}>{c}</button>
            ))}
          </div>

          <div>
            {secciones.map(({ nombre, productos: prods }) => (
              <div key={nombre}>
                {currentCat === 'Todo' && <div className="section-label">{nombre}</div>}
                {prods.map(p => (
                  <div key={p.id} className="product-card" onClick={() => addToCart(p)}>
                    <div className="prod-img">{p.imagen_url ? <img src={p.imagen_url} alt={p.nombre} style={{width:'100%', height:'100%', objectFit:'cover', borderRadius:'inherit'}} /> : <span>{p.emoji}</span>}</div>
                    <div className="prod-info">
                      <div className="prod-name">{p.nombre}</div>
                      <div className="prod-desc">{p.descripcion}</div>
                      <div className="prod-price">${p.precio.toLocaleString('es-AR')}</div>
                    </div>
                    {cart[p.id] && <span style={{fontSize:13,fontWeight:500,color:'#1a1a2e',marginRight:4}}>{cart[p.id].qty}</span>}
                    <button className="add-btn" onClick={e => { e.stopPropagation(); addToCart(p) }}>+</button>
                  </div>
                ))}
              </div>
            ))}
          </div>

          {cartCount > 0 && (
            <div style={{position:'sticky',bottom:0}}>
              <div className="cart-bar" onClick={() => setStep('cart')}>
                <span className="cart-count">{cartCount}</span>
                <span className="cart-label">Ver pedido</span>
                <span className="cart-total">${cartSubtotal.toLocaleString('es-AR')}</span>
              </div>
            </div>
          )}
        </>
      )}

      {/* STEP CART */}
      {step === 'cart' && (
        <>
          <div className="back-btn" onClick={() => setStep('menu')}>
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none"><path d="M10 3L5 8l5 5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/></svg>
            Volver al menú
          </div>
          <div className="section-label">Tu pedido</div>
          {cartItems.map(i => (
            <div key={i.id} className="cart-item">
              <span style={{fontSize:20,marginRight:4}}>{i.imagen_url ? <img src={i.imagen_url} alt={i.nombre} style={{width:20, height:20, objectFit:'cover', borderRadius:4}} /> : i.emoji}</span>
              <span className="ci-name">{i.nombre}</span>
              <span className="ci-price">${(i.precio*i.qty).toLocaleString('es-AR')}</span>
              <div className="qty-ctrl">
                <button className="qbtn" onClick={() => changeQty(i.id,-1)}>−</button>
                <span className="qty-num">{i.qty}</span>
                <button className="qbtn" onClick={() => changeQty(i.id,1)}>+</button>
              </div>
            </div>
          ))}
          <div style={{padding:'0 16px',marginTop:8}}>
            <div className="subtotal-row"><span>Subtotal</span><span>${cartSubtotal.toLocaleString('es-AR')}</span></div>
            <div className="subtotal-row"><span>Envío</span><span>${envio.toLocaleString('es-AR')}</span></div>
            <div className="subtotal-row total"><span>Total</span><span>${cartTotal.toLocaleString('es-AR')}</span></div>
          </div>
          <div style={{padding:'0 16px 16px',marginTop:8}}>
            <div className="form-label">Nota para cocina (opcional)</div>
            <textarea className="nota-input" value={nota} onChange={e => setNota(e.target.value)} placeholder="Ej: sin cebolla, extra salsa..."/>
            {barCerrado && (
              <div style={{background:'#fef2f2', border:'1px solid #fecaca', color:'#b91c1c', borderRadius:10, padding:'10px 12px', fontSize:13, marginBottom:10}}>
                El local está cerrado ahora. Podés armar el pedido, pero no confirmarlo hasta que abra.
              </div>
            )}
            {!cumplePedidoMinimo && (
              <div style={{background:'#fffbeb', border:'1px solid #fde68a', color:'#92400e', borderRadius:10, padding:'10px 12px', fontSize:13, marginBottom:10}}>
                El pedido mínimo es de ${pedidoMinimo.toLocaleString('es-AR')}. Te faltan ${faltantePedidoMinimo.toLocaleString('es-AR')}.
              </div>
            )}
            <button
              className="confirm-btn"
              onClick={() => setStep('datos')}
              disabled={barCerrado || !cumplePedidoMinimo}
              style={{ opacity: barCerrado || !cumplePedidoMinimo ? 0.6 : 1, cursor: barCerrado || !cumplePedidoMinimo ? 'not-allowed' : 'pointer' }}
            >
              Continuar con mis datos
            </button>
          </div>
        </>
      )}

      {/* STEP DATOS */}
      {step === 'datos' && (
        <>
          <div className="back-btn" onClick={() => setStep('cart')}>
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none"><path d="M10 3L5 8l5 5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/></svg>
            Volver al pedido
          </div>
          <div className="form-section">
            <div className="section-label" style={{padding:'0 0 12px'}}>Tus datos</div>
            <div className="form-label">Nombre y apellido</div>
            <input className="form-input" value={nombre} onChange={e => setNombre(e.target.value)} placeholder="Juan Pérez"/>
            <div className="form-label">Teléfono</div>
            <input className="form-input" value={tel} onChange={e => setTel(e.target.value)} placeholder="381 555-1234"/>
            <div className="form-label">Dirección de entrega</div>
            <input className="form-input" value={dir} onChange={e => setDir(e.target.value)} placeholder="Av. Independencia 1234"/>
            <div className="form-label">Referencia (opcional)</div>
            <input className="form-input" value={ref} onChange={e => setRef(e.target.value)} placeholder="Portón negro, timbre B"/>
            <div className="form-label" style={{marginBottom:8}}>Método de pago</div>
            <div className="radio-group">
              {['efectivo','transferencia'].map(p => (
                <div key={p} className={`radio-opt${pagoSel===p?' sel':''}`} onClick={() => setPagoSel(p)}>{p.charAt(0).toUpperCase()+p.slice(1)}</div>
              ))}
            </div>
            {pagoSel === 'efectivo' && (
              <>
                <div className="form-label">Con cuánto va a pagar (vuelto)</div>
                <input className="form-input" value={vuelto} onChange={e => setVuelto(e.target.value)} type="number" placeholder="Ej: 5000"/>
              </>
            )}
            {pagoSel === 'transferencia' && (
              <div style={{background:'#f8fafc', border:'1px solid #e2e8f0', borderRadius:12, padding:14, marginBottom:16}}>
                <div style={{fontSize:13, color:'#555', marginBottom:4}}>Importe a transferir</div>
                <div style={{fontSize:22, fontWeight:700, color:'#1a1a2e', marginBottom:12}}>
                  ${cartTotal.toLocaleString('es-AR')}
                </div>

                {configPago && (configPago.titular || configPago.cbu || configPago.alias) ? (
                  <div style={{display:'grid', gap:10}}>
                    {configPago.titular && (
                      <div>
                        <div className="form-label" style={{marginBottom:2}}>Titular</div>
                        <div style={{display:'flex', alignItems:'center', gap:8}}>
                          <span style={{flex:1, fontSize:14, color:'#1a1a2e'}}>{configPago.titular}</span>
                          <button type="button" className="qbtn" style={{fontSize:12, padding:'4px 10px'}}
                            onClick={() => copiar(configPago.titular, 'titular')}>
                            {copiado === 'titular' ? 'Copiado' : 'Copiar'}
                          </button>
                        </div>
                      </div>
                    )}
                    {configPago.cbu && (
                      <div>
                        <div className="form-label" style={{marginBottom:2}}>CBU</div>
                        <div style={{display:'flex', alignItems:'center', gap:8}}>
                          <span style={{flex:1, fontSize:14, color:'#1a1a2e', letterSpacing:1}}>{configPago.cbu}</span>
                          <button type="button" className="qbtn" style={{fontSize:12, padding:'4px 10px'}}
                            onClick={() => copiar(configPago.cbu, 'cbu')}>
                            {copiado === 'cbu' ? 'Copiado' : 'Copiar'}
                          </button>
                        </div>
                      </div>
                    )}
                    {configPago.alias && (
                      <div>
                        <div className="form-label" style={{marginBottom:2}}>Alias</div>
                        <div style={{display:'flex', alignItems:'center', gap:8}}>
                          <span style={{flex:1, fontSize:14, color:'#1a1a2e'}}>{configPago.alias}</span>
                          <button type="button" className="qbtn" style={{fontSize:12, padding:'4px 10px'}}
                            onClick={() => copiar(configPago.alias, 'alias')}>
                            {copiado === 'alias' ? 'Copiado' : 'Copiar'}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <div style={{fontSize:13, color:'#888'}}>
                    El local todavía no cargó los datos bancarios. Contactalo para coordinar la transferencia.
                  </div>
                )}

                <div className="form-label" style={{marginTop:12}}>Comprobante de transferencia (obligatorio)</div>
                <input type="file" accept="image/*,application/pdf" onChange={handleComprobanteChange}/>
                {comprobante && (
                  <div style={{fontSize:12, color:'#16a34a', marginTop:4}}>Adjunto: {comprobante.name}</div>
                )}
                <div style={{fontSize:12, color:'#888', marginTop:4}}>Imagen o PDF, máximo 5 MB.</div>
              </div>
            )}
            {/* ✅ NUEVO: checkbox para recordar datos */}
            <div style={{display:'flex', alignItems:'center', gap:8, margin:'4px 0 16px'}}>
              <input
                type="checkbox"
                id="recordar"
                checked={recordar}
                onChange={e => setRecordar(e.target.checked)}
                style={{width:16, height:16, cursor:'pointer', accentColor:'#1a1a2e'}}
              />
              <label htmlFor="recordar" style={{fontSize:13, color:'#555', cursor:'pointer'}}>
                Recordar mis datos para la próxima vez
              </label>
            </div>
            {barCerrado && (
              <div style={{background:'#fef2f2', border:'1px solid #fecaca', color:'#b91c1c', borderRadius:10, padding:'10px 12px', fontSize:13, marginBottom:10}}>
                El local está cerrado ahora. No podés confirmar pedidos hasta que abra.
              </div>
            )}
            {!cumplePedidoMinimo && (
              <div style={{background:'#fffbeb', border:'1px solid #fde68a', color:'#92400e', borderRadius:10, padding:'10px 12px', fontSize:13, marginBottom:10}}>
                El pedido mínimo es de ${pedidoMinimo.toLocaleString('es-AR')}. Te faltan ${faltantePedidoMinimo.toLocaleString('es-AR')}.
              </div>
            )}
            <button
              className="confirm-btn"
              onClick={confirmar}
              disabled={enviando || barCerrado || !cumplePedidoMinimo}
              style={{ opacity: enviando || barCerrado || !cumplePedidoMinimo ? 0.6 : 1, cursor: enviando || barCerrado || !cumplePedidoMinimo ? 'not-allowed' : 'pointer' }}
            >
              {enviando ? 'Enviando...' : 'Confirmar pedido'}
            </button>
          </div>
        </>
      )}

      {/* STEP OK */}
      {step === 'ok' && (
        <div className="success-screen">
          <div className="success-icon">
            <svg width="28" height="28" viewBox="0 0 28 28" fill="none"><path d="M5 14l7 7L23 7" stroke="#27500A" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/></svg>
          </div>
          <div className="success-title">Pedido recibido</div>
          <div className="success-sub">Ya le avisamos a cocina. Te llegará en 30–45 minutos.</div>
          <div className="order-num">
            <div className="order-num-label">Número de pedido</div>
            <div className="order-num-val">{pedidoNum}</div>
          </div>
          <button className="confirm-btn" onClick={nuevoPedido}>Hacer otro pedido</button>
        </div>
      )}

    </div>
  )
}