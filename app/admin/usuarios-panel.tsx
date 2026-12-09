'use client'

import { useCallback, useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { etiquetaRol, type Rol } from '@/lib/roles'

interface Usuario {
  id: string
  email: string
  nombre: string | null
  rol: Rol
  activo: boolean
  debe_cambiar_password?: boolean
  created_at?: string
}

const ROLES: Rol[] = ['admin', 'encargado', 'empleado']

const formInicial = {
  email: '',
  nombre: '',
  password: '',
  rol: 'empleado' as Rol,
}

type Toast = { tipo: 'exito' | 'error'; mensaje: string }

export default function UsuariosPanel() {
  const [usuarios, setUsuarios] = useState<Usuario[]>([])
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [aviso, setAviso] = useState<string | null>(null)
  const [guardando, setGuardando] = useState(false)
  const [form, setForm] = useState(formInicial)
  const [currentUserId, setCurrentUserId] = useState<string | null>(null)
  const [toast, setToast] = useState<Toast | null>(null)

  const [passwordModal, setPasswordModal] = useState<Usuario | null>(null)
  const [nuevaPassword, setNuevaPassword] = useState('')
  const [confirmarPassword, setConfirmarPassword] = useState('')
  const [errorPassword, setErrorPassword] = useState('')
  const [guardandoPassword, setGuardandoPassword] = useState(false)

  const mostrarToast = useCallback((tipo: Toast['tipo'], mensaje: string) => {
    setToast({ tipo, mensaje })
  }, [])

  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(null), 3500)
    return () => clearTimeout(timer)
  }, [toast])

  useEffect(() => {
    let activo = true
    supabase.auth.getUser().then(({ data }) => {
      if (activo) setCurrentUserId(data.user?.id ?? null)
    })
    return () => {
      activo = false
    }
  }, [])

  const cargar = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/usuarios', { cache: 'no-store' })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || 'No se pudieron cargar los usuarios')
      setUsuarios(data.usuarios ?? [])
      setError(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudieron cargar los usuarios')
    } finally {
      setCargando(false)
    }
  }, [])

  useEffect(() => {
    queueMicrotask(() => {
      void cargar()
    })
  }, [cargar])

  async function crearUsuario() {
    setError(null)
    setAviso(null)
    setGuardando(true)
    try {
      const res = await fetch('/api/admin/usuarios', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: form.email.trim(),
          nombre: form.nombre.trim() || null,
          password: form.password,
          rol: form.rol,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || 'No se pudo crear el usuario')
      setForm(formInicial)
      setAviso('Usuario creado. Pasale la contraseña temporal para que ingrese.')
      await cargar()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo crear el usuario')
    } finally {
      setGuardando(false)
    }
  }

  async function actualizar(id: string, cambios: { rol?: Rol; activo?: boolean }) {
    setError(null)
    setAviso(null)
    try {
      const res = await fetch('/api/admin/usuarios', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, ...cambios }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || 'No se pudo actualizar el usuario')
      setUsuarios(prev =>
        prev.map(u => (u.id === id ? { ...u, ...(data.usuario ?? cambios) } : u))
      )
      mostrarToast('exito', cambios.rol ? 'Rol actualizado' : 'Usuario actualizado')
    } catch (e) {
      mostrarToast(
        'error',
        e instanceof Error ? e.message : 'No se pudo actualizar el usuario'
      )
      await cargar()
    }
  }

  function abrirPasswordModal(usuario: Usuario) {
    setPasswordModal(usuario)
    setNuevaPassword('')
    setConfirmarPassword('')
    setErrorPassword('')
  }

  function limpiarPasswordModal() {
    setPasswordModal(null)
    setNuevaPassword('')
    setConfirmarPassword('')
    setErrorPassword('')
  }

  function cerrarPasswordModal() {
    if (guardandoPassword) return
    limpiarPasswordModal()
  }

  async function cambiarPassword() {
    if (!passwordModal) return
    setErrorPassword('')

    if (nuevaPassword.length < 8) {
      setErrorPassword('La contraseña debe tener al menos 8 caracteres')
      return
    }

    if (nuevaPassword !== confirmarPassword) {
      setErrorPassword('Las contraseñas no coinciden')
      return
    }

    setGuardandoPassword(true)
    try {
      const res = await fetch('/api/admin/usuarios/password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: passwordModal.id, password: nuevaPassword }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || 'No se pudo cambiar la contraseña')

      setUsuarios(prev =>
        prev.map(u =>
          u.id === passwordModal.id ? { ...u, debe_cambiar_password: true } : u
        )
      )
      mostrarToast(
        'exito',
        'Contraseña actualizada. El usuario deberá cambiarla al ingresar.'
      )
      limpiarPasswordModal()
    } catch (e) {
      const mensaje = e instanceof Error ? e.message : 'No se pudo cambiar la contraseña'
      setErrorPassword(mensaje)
      mostrarToast('error', mensaje)
    } finally {
      setGuardandoPassword(false)
    }
  }

  const puedeCrear =
    form.email.trim() !== '' &&
    form.password.length >= 8 &&
    !guardando

  return (
    <div className="admin-dashboard-grid">
      <div className="admin-card">
        <h2 className="admin-card-title">Nuevo usuario</h2>
        <p className="admin-drag-hint">
          Los usuarios se crean con una contraseña temporal y rol asignado.
        </p>

        <div className="admin-label">Email</div>
        <input
          className="admin-input"
          type="email"
          value={form.email}
          onChange={e => setForm({ ...form, email: e.target.value })}
          placeholder="empleado@bar.com"
        />

        <div className="admin-label">Nombre</div>
        <input
          className="admin-input"
          value={form.nombre}
          onChange={e => setForm({ ...form, nombre: e.target.value })}
          placeholder="Nombre y apellido"
        />

        <div className="admin-label">Contraseña temporal</div>
        <input
          className="admin-input"
          type="password"
          value={form.password}
          onChange={e => setForm({ ...form, password: e.target.value })}
          placeholder="Mínimo 8 caracteres"
        />

        <div className="admin-label">Rol</div>
        <select
          className="admin-input"
          value={form.rol}
          onChange={e => setForm({ ...form, rol: e.target.value as Rol })}
        >
          {ROLES.map(r => (
            <option key={r} value={r}>
              {etiquetaRol(r)}
            </option>
          ))}
        </select>

        {error && (
          <div style={{ marginTop: 10, fontSize: 13, color: '#dc2626' }}>{error}</div>
        )}
        {aviso && (
          <div style={{ marginTop: 10, fontSize: 13, color: '#16a34a' }}>{aviso}</div>
        )}

        <button
          className="admin-btn-primary"
          style={{ marginTop: 10, opacity: puedeCrear ? 1 : 0.6 }}
          onClick={crearUsuario}
          disabled={!puedeCrear}
        >
          {guardando ? 'Creando...' : 'Crear usuario'}
        </button>
      </div>

      <div className="admin-card">
        <div className="admin-card-title">
          <span>Usuarios ({usuarios.length})</span>
        </div>

        {cargando ? (
          <div className="admin-empty">Cargando usuarios...</div>
        ) : usuarios.length === 0 ? (
          <div className="admin-empty">Todavía no hay usuarios cargados</div>
        ) : (
          <div style={{ maxHeight: '70vh', overflowY: 'auto' }}>
            {usuarios.map(u => {
              const esMiCuenta = u.id === currentUserId
              const tituloPropio = esMiCuenta
                ? 'No podés modificar tu propia cuenta'
                : undefined

              return (
                <div
                  key={u.id}
                  className="admin-prod-row"
                  style={{ opacity: u.activo ? 1 : 0.5, alignItems: 'flex-start' }}
                >
                  <div className="prod-details">
                    <div className="name">
                      {u.nombre ? (
                        u.nombre
                      ) : (
                        <span style={{ color: '#94a3b8', fontWeight: 400 }}>
                          Sin nombre
                        </span>
                      )}
                    </div>
                    <div className="meta">{u.email}</div>
                    <div className="meta" style={{ marginTop: 4 }}>
                      {u.activo ? 'Activo' : 'Inactivo'}
                      {u.debe_cambiar_password ? ' · Debe cambiar contraseña' : ''}
                    </div>
                  </div>

                  <select
                    className="admin-input"
                    style={{
                      maxWidth: 150,
                      padding: '6px 8px',
                      cursor: esMiCuenta ? 'not-allowed' : 'pointer',
                    }}
                    value={u.rol}
                    title={tituloPropio}
                    disabled={esMiCuenta}
                    onChange={e => actualizar(u.id, { rol: e.target.value as Rol })}
                  >
                    {ROLES.map(r => (
                      <option key={r} value={r}>
                        {etiquetaRol(r)}
                      </option>
                    ))}
                  </select>

                  <div className="admin-prod-actions">
                    <button
                      className="admin-btn-small"
                      onClick={() => abrirPasswordModal(u)}
                    >
                      Cambiar contraseña
                    </button>
                    <button
                      className="admin-btn-small"
                      style={{
                        background: u.activo ? '#fee2e2' : '#dcfce7',
                        color: u.activo ? '#dc2626' : '#16a34a',
                        cursor: esMiCuenta ? 'not-allowed' : 'pointer',
                        opacity: esMiCuenta ? 0.5 : 1,
                      }}
                      title={tituloPropio}
                      disabled={esMiCuenta}
                      onClick={() => actualizar(u.id, { activo: !u.activo })}
                    >
                      {u.activo ? 'Desactivar' : 'Activar'}
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      {passwordModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.55)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
            zIndex: 50,
          }}
          onClick={cerrarPasswordModal}
        >
          <div
            className="admin-card"
            style={{ width: '100%', maxWidth: 420, margin: 0 }}
            onClick={e => e.stopPropagation()}
          >
            <h2 className="admin-card-title">Cambiar contraseña</h2>
            <p className="admin-drag-hint">
              {passwordModal.nombre || passwordModal.email}
            </p>

            <div className="admin-label">Contraseña nueva</div>
            <input
              className="admin-input"
              type="password"
              value={nuevaPassword}
              onChange={e => setNuevaPassword(e.target.value)}
              placeholder="Mínimo 8 caracteres"
              autoFocus
            />

            <div className="admin-label">Confirmar contraseña</div>
            <input
              className="admin-input"
              type="password"
              value={confirmarPassword}
              onChange={e => setConfirmarPassword(e.target.value)}
              placeholder="Repetí la contraseña"
              onKeyDown={e => e.key === 'Enter' && cambiarPassword()}
            />

            {errorPassword && (
              <div style={{ marginBottom: 10, fontSize: 13, color: '#dc2626' }}>
                {errorPassword}
              </div>
            )}

            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <button
                className="admin-btn-secondary"
                onClick={cerrarPasswordModal}
                disabled={guardandoPassword}
              >
                Cancelar
              </button>
              <button
                className="admin-btn-primary"
                onClick={cambiarPassword}
                disabled={guardandoPassword}
              >
                {guardandoPassword ? 'Guardando...' : 'Guardar'}
              </button>
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div
          style={{
            position: 'fixed',
            bottom: 24,
            right: 24,
            zIndex: 60,
            padding: '12px 18px',
            borderRadius: 10,
            fontSize: 14,
            fontWeight: 500,
            color: '#fff',
            background: toast.tipo === 'exito' ? '#16a34a' : '#dc2626',
            boxShadow: '0 10px 30px rgba(0,0,0,0.25)',
            maxWidth: 360,
          }}
          role="status"
        >
          {toast.mensaje}
        </div>
      )}
    </div>
  )
}
