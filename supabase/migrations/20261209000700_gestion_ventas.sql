-- ============================================================================
-- Migración 0700: Gestión de Ventas - RLS por rol
--
-- Aditiva e IDEMPOTENTE: usa drop policy if exists + create policy.
-- Admin y Encargado ven las 3 sub-pestañas (Resumen | Gastos | Arqueo).
-- Empleado no ve el menú Ventas.
--
-- Políticas gestionadas por puede_gestionar_menu() (definido en 0500)
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Reemplazar policies existentes de gastos y arqueos (obligatorio por idempotencia)
-- ----------------------------------------------------------------------------
do $$
declare
  r record;
begin
  for r in
    select policyname, tablename
    from pg_policies
    where schemaname = 'public'
      and tablename in ('gastos', 'arqueos')
  loop
    execute format('drop policy if exists %I on public.%I', r.policyname, r.tablename);
  end loop;
end $$;

-- ----------------------------------------------------------------------------
-- 2. Grants base (solo habilitan operaciones, las policies restringen)
-- ----------------------------------------------------------------------------
grant select, insert, update, delete on public.gastos to authenticated;
grant usage, select on sequence public.gastos_id_seq to authenticated;

grant select, insert, update on public.arqueos to authenticated;
grant usage, select on sequence public.arqueos_id_seq to authenticated;

-- ----------------------------------------------------------------------------
-- 3. Gastos: políticas separadas por operación, sin delete (solo admin+encargado)
-- ----------------------------------------------------------------------------
create policy "gastos_select_gestion"
  on public.gastos for select
  to authenticated
  using (public.puede_gestionar_menu());

create policy "gastos_insert_gestion"
  on public.gastos for insert
  to authenticated
  with check (public.puede_gestionar_menu());

create policy "gastos_update_gestion"
  on public.gastos for update
  to authenticated
  using (public.puede_gestionar_menu());

create policy "gastos_delete_gestion"
  on public.gastos for delete
  to authenticated
  using (public.puede_gestionar_menu());

-- ----------------------------------------------------------------------------
-- 4. Arqueos: políticas separadas (select, insert, update) SIN delete
--    El arqueo es un snapshot inmutable; solo admin+encargado pueden gestionarlo
--    Usa pode_gestionar_menu() definido en migración 0500.
-- ----------------------------------------------------------------------------
create policy "arqueos_select_gestion"
  on public.arqueos for select
  to authenticated
  using (public.puede_gestionar_menu());

create policy "arqueos_insert_gestion"
  on public.arqueos for insert
  to authenticated
  with check (public.puede_gestionar_menu());

create policy "arqueos_update_gestion"
  on public.arqueos for update
  to authenticated
  using (public.puede_gestionar_menu());

-- ----------------------------------------------------------------------------
-- 5. Otras tablas: dejar intactas las policies ya definidas en 0500.
--    Solo agregamos las nuevas que hacen falta para el módulo ventas.
-- ----------------------------------------------------------------------------
-- categorias, productos, configuracion, pedidos, pedido_items ya tienen policies
-- en la migración 0500. No las tocamos.

-- ----------------------------------------------------------------------------
-- 6. vista_ventas_resumen: eliminada (no se usa en app/ ni en lib/)
-- ----------------------------------------------------------------------------

-- ----------------------------------------------------------------------------
-- 7. Fin de migración
-- ----------------------------------------------------------------------------