-- ============================================================================
-- Fase 2 (seguridad): limitar las columnas públicas de configuracion.
--
-- El checkout anónimo sólo necesita leer los datos operativos del local. Hoy
-- el grant era `select` a nivel tabla sobre todas las columnas (incluida
-- `impresion_automatica`, que es interna del panel).
--
-- Esta migración reemplaza ese grant por uno a nivel columna para `anon`.
-- `authenticated` conserva el `select` completo (lo otorga la migración 0500).
--
-- IMPORTANTE: PostgREST rechaza `select=*` si al rol le faltan columnas, por
-- eso `app/page.tsx` y `app/api/menu/route.ts` piden columnas explícitas (el
-- route de menú además usa el cliente de servidor con la secret key).
--
-- Aditiva e idempotente. No modifica migraciones ya aplicadas.
-- ============================================================================

revoke select on public.configuracion from anon;

grant select (
  id,
  nombre_bar,
  costo_envio,
  pedido_minimo,
  horario_apertura,
  horario_cierre,
  esta_abierto,
  horario_apertura_2,
  horario_cierre_2
) on public.configuracion to anon;

notify pgrst, 'reload schema';
