-- ============================================================================
-- Fase 1 de seguridad: comprobantes, RPC de pedidos y columnas de pedidos.
--
-- Aditiva e idempotente. No modifica migraciones ya aplicadas.
--
-- 1) Cierra la subida anónima directa al bucket "comprobantes". Las subidas
--    ahora usan URLs firmadas generadas por el servidor con la service role.
-- 2) Impide que anon/public invoquen crear_pedido por RPC; sólo la service
--    role (usada por el route handler) mantiene el permiso.
-- 3) Restringe las columnas de pedidos que puede actualizar un usuario
--    autenticado (staff): sólo estado y metodo_pago.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Storage: cerrar subida anónima libre
-- ----------------------------------------------------------------------------
drop policy if exists "comprobantes_insert_anon" on storage.objects;

-- ----------------------------------------------------------------------------
-- 2. RPC crear_pedido: sólo service_role puede ejecutarla
-- ----------------------------------------------------------------------------
revoke execute on function public.crear_pedido(
  text, text, text, text, text, text, integer, numeric, numeric, numeric, text, jsonb
) from public, anon, authenticated;

grant execute on function public.crear_pedido(
  text, text, text, text, text, text, integer, numeric, numeric, numeric, text, jsonb
) to service_role;

-- ----------------------------------------------------------------------------
-- 3. Pedidos: staff sólo puede actualizar estado y metodo_pago
-- ----------------------------------------------------------------------------
revoke update on public.pedidos from authenticated;
grant update (estado, metodo_pago) on public.pedidos to authenticated;

notify pgrst, 'reload schema';
