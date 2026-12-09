'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabase'

export default function Restablecer() {
  const [password, setPassword] = useState('')
  const [confirmar, setConfirmar] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [verificando, setVerificando] = useState(true)
  const [sinSesion, setSinSesion] = useState(false)
  const [forzado, setForzado] = useState(false)
  const router = useRouter()

  useEffect(() => {
    const esForzado =
      new URLSearchParams(window.location.search).get('forzado') === '1'
    queueMicrotask(() => setForzado(esForzado))

    supabase.auth.getUser().then(({ data }) => {
      setSinSesion(!data.user)
      setVerificando(false)
    })
  }, [])

  async function guardar() {
    if (password.length < 8) {
      setError('La contraseña debe tener al menos 8 caracteres')
      return
    }
    if (password !== confirmar) {
      setError('Las contraseñas no coinciden')
      return
    }

    setLoading(true)
    setError('')

    try {
      const res = await fetch('/api/auth/cambiar-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || 'No se pudo cambiar la contraseña')

      await supabase.auth.signOut()
      router.replace('/admin/login?actualizada=1')
      router.refresh()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo cambiar la contraseña')
      setLoading(false)
    }
  }

  const inputStyle = {
    width: '100%',
    padding: '12px 14px',
    border: '1px solid #ddd',
    borderRadius: 10,
    fontSize: 14,
    boxSizing: 'border-box' as const,
    outline: 'none',
  }

  return (
    <div style={{ minHeight:'100vh', background:'#1a1a2e', display:'flex', alignItems:'center', justifyContent:'center', fontFamily:'sans-serif' }}>
      <div style={{ background:'#fff', borderRadius:16, padding:40, width:'100%', maxWidth:380, boxShadow:'0 20px 60px rgba(0,0,0,0.3)' }}>

        <div style={{ textAlign:'center', marginBottom:32 }}>
          <div style={{ fontSize:40, marginBottom:12 }}>🔒</div>
          <h1 style={{ fontSize:22, fontWeight:600, color:'#1a1a2e', marginBottom:4 }}>
            {forzado ? 'Cambiá tu contraseña' : 'Nueva contraseña'}
          </h1>
          <p style={{ fontSize:14, color:'#666' }}>
            {forzado
              ? 'Un administrador te pidió que actualices tu contraseña para ingresar.'
              : 'Elegí una contraseña nueva para tu cuenta.'}
          </p>
        </div>

        {verificando ? (
          <p style={{ fontSize:14, color:'#666', textAlign:'center' }}>Verificando sesión...</p>
        ) : sinSesion ? (
          <div>
            <div style={{ background:'#fee2e2', color:'#dc2626', padding:'10px 14px', borderRadius:8, fontSize:13, marginBottom:16 }}>
              No hay una sesión activa. Ingresá con tu contraseña actual y volvé a intentarlo.
            </div>
            <button
              style={{ width:'100%', padding:'13px', background:'#1a1a2e', color:'#fff', border:'none', borderRadius:10, fontSize:15, fontWeight:500, cursor:'pointer' }}
              onClick={() => router.replace('/admin/login')}
            >
              Volver al login
            </button>
          </div>
        ) : (
          <>
            <div style={{ marginBottom:16 }}>
              <div style={{ fontSize:12, color:'#666', marginBottom:4, fontWeight:500 }}>Contraseña nueva</div>
              <input
                style={inputStyle}
                type="password"
                value={password}
                onChange={e => setPassword(e.target.value)}
                placeholder="Mínimo 8 caracteres"
                autoFocus
              />
            </div>

            <div style={{ marginBottom:24 }}>
              <div style={{ fontSize:12, color:'#666', marginBottom:4, fontWeight:500 }}>Confirmar contraseña</div>
              <input
                style={inputStyle}
                type="password"
                value={confirmar}
                onChange={e => setConfirmar(e.target.value)}
                placeholder="Repetí la contraseña"
                onKeyDown={e => e.key === 'Enter' && guardar()}
              />
            </div>

            {error && (
              <div style={{ background:'#fee2e2', color:'#dc2626', padding:'10px 14px', borderRadius:8, fontSize:13, marginBottom:16 }}>
                {error}
              </div>
            )}

            <button
              style={{ width:'100%', padding:'13px', background:'#1a1a2e', color:'#fff', border:'none', borderRadius:10, fontSize:15, fontWeight:500, cursor: loading ? 'not-allowed' : 'pointer', opacity: loading ? 0.7 : 1 }}
              onClick={guardar}
              disabled={loading}
            >
              {loading ? 'Guardando...' : 'Guardar contraseña'}
            </button>
          </>
        )}
      </div>
    </div>
  )
}
