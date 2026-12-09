-- ============================================================================
-- RLS por rol
--
-- Reemplaza las policies "authenticated = admin" por permisos según
-- public.usuarios.rol:
--
--   categorias / productos   -> lectura staff, escritura admin + encargado
--   configuracion            -> lectura staff, escritura admin + encargado
--   pedidos / pedido_items   -> lectura/update staff
--   gastos / arqueos         -> todo admin
--   config_pago              -> lectura pública (checkout), escritura admin
--
-- Además agrega un trigger para que un usuario que no sea admin no pueda
-- modificar los montos de un pedido (subtotal, envío, total, created_at).
--
-- ADITIVA e IDEMPOTENTE. Se apoya en public.rol_usuario y helpers de
-- 20261209000400_roles_usuarios.sql.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Reemplazar policies de las tablas involucradas
-- ----------------------------------------------------------------------------
do $$
declare
  r record;
begin
  for r in
    select policyname, tablename
    from pg_policies
    where schemaname = 'public'
      and tablename in (
        'categorias', 'productos', 'configuracion', 'pedidos', 'pedido_items',
        'gastos', 'arqueos', 'config_pago'
      )
  loop
    execute format('drop policy if exists %I on public.%I', r.policyname, r.tablename);
  end loop;
end $$;

-- ----------------------------------------------------------------------------
-- 2. Grants (las policies restringen; los grants habilitan la operación)
-- ----------------------------------------------------------------------------
grant select on public.categorias to anon;
grant select, insert, update, delete on public.categorias to authenticated;

grant select on public.productos to anon;
grant select, insert, update, delete on public.productos to authenticated;

grant select on public.configuracion to anon, authenticated;
grant insert, update on public.configuracion to authenticated;

grant select, update on public.pedidos to authenticated;
grant select on public.pedido_items to authenticated;

grant select, insert, update, delete on public.gastos to authenticated;
grant select, insert on public.arqueos to authenticated;
grant select on public.config_pago to anon, authenticated;
grant insert, update on public.config_pago to authenticated;

-- ----------------------------------------------------------------------------
-- 3. Categorías
-- ----------------------------------------------------------------------------
create policy "categorias_select_anon"
  on public.categorias for select
  to anon
  using (activo = true);

create policy "categorias_select_staff"
  on public.categorias for select
  to authenticated
  using (public.es_staff());

create policy "categorias_insert_gestion"
  on public.categorias for insert
  to authenticated
  with check (public.puede_gestionar_menu());

create policy "categorias_update_gestion"
  on public.categorias for update
  to authenticated
  using (public.puede_gestionar_menu())
  with check (public.puede_gestionar_menu());

create policy "categorias_delete_gestion"
  on public.categorias for delete
  to authenticated
  using (public.puede_gestionar_menu());

-- ----------------------------------------------------------------------------
-- 4. Productos
-- ----------------------------------------------------------------------------
create policy "productos_select_anon"
  on public.productos for select
  to anon
  using (activo = true);

create policy "productos_select_staff"
  on public.productos for select
  to authenticated
  using (public.es_staff());

create policy "productos_insert_gestion"
  on public.productos for insert
  to authenticated
  with check (public.puede_gestionar_menu());

create policy "productos_update_gestion"
  on public.productos for update
  to authenticated
  using (public.puede_gestionar_menu())
  with check (public.puede_gestionar_menu());

create policy "productos_delete_gestion"
  on public.productos for delete
  to authenticated
  using (public.puede_gestionar_menu());

-- ----------------------------------------------------------------------------
-- 5. Configuración
-- ----------------------------------------------------------------------------
create policy "configuracion_select_anon"
  on public.configuracion for select
  to anon
  using (true);

create policy "configuracion_select_staff"
  on public.configuracion for select
  to authenticated
  using (public.es_staff());

create policy "configuracion_insert_gestion"
  on public.configuracion for insert
  to authenticated
  with check (id = 1 and public.puede_gestionar_menu());

create policy "configuracion_update_gestion"
  on public.configuracion for update
  to authenticated
  using (id = 1 and public.puede_gestionar_menu())
  with check (id = 1 and public.puede_gestionar_menu());

-- ----------------------------------------------------------------------------
-- 6. Pedidos y pedido_items
-- ----------------------------------------------------------------------------
create policy "pedidos_select_staff"
  on public.pedidos for select
  to authenticated
  using (public.es_staff());

create policy "pedidos_update_staff"
  on public.pedidos for update
  to authenticated
  using (public.es_staff())
  with check (public.es_staff());

create policy "pedido_items_select_staff"
  on public.pedido_items for select
  to authenticated
  using (public.es_staff());

-- ----------------------------------------------------------------------------
-- 7. Gastos y arqueos: sólo admin
-- ----------------------------------------------------------------------------
create policy "gastos_select_admin"
  on public.gastos for select
  to authenticated
  using (public.es_admin());

create policy "gastos_insert_admin"
  on public.gastos for insert
  to authenticated
  with check (public.es_admin());

create policy "gastos_update_admin"
  on public.gastos for update
  to authenticated
  using (public.es_admin())
  with check (public.es_admin());

create policy "gastos_delete_admin"
  on public.gastos for delete
  to authenticated
  using (public.es_admin());

create policy "arqueos_select_admin"
  on public.arqueos for select
  to authenticated
  using (public.es_admin());

create policy "arqueos_insert_admin"
  on public.arqueos for insert
  to authenticated
  with check (public.es_admin());

-- ----------------------------------------------------------------------------
-- 8. Datos bancarios: lectura pública (checkout), escritura admin
-- ----------------------------------------------------------------------------
create policy "config_pago_select_public"
  on public.config_pago for select
  to anon, authenticated
  using (true);

create policy "config_pago_insert_admin"
  on public.config_pago for insert
  to authenticated
  with check (id = 1 and public.es_admin());

create policy "config_pago_update_admin"
  on public.config_pago for update
  to authenticated
  using (id = 1 and public.es_admin())
  with check (id = 1 and public.es_admin());

-- ----------------------------------------------------------------------------
-- 9. Trigger: los no-admin no pueden tocar montos ni fecha del pedido
-- ----------------------------------------------------------------------------
create or replace function public.proteger_montos_pedido()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if coalesce(auth.role(), '') = 'service_role' or public.es_admin() then
    return new;
  end if;

  if new.subtotal is distinct from old.subtotal
     or new.envio is distinct from old.envio
     or new.total is distinct from old.total
     or new.created_at is distinct from old.created_at then
    raise exception 'Solo un administrador puede modificar los montos del pedido';
  end if;

  return new;
end;
$$;

drop trigger if exists proteger_montos_pedido_trg on public.pedidos;
create trigger proteger_montos_pedido_trg
before update on public.pedidos
for each row execute function public.proteger_montos_pedido();
