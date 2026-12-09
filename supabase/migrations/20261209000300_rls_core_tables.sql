-- ============================================================================
-- Fase 1 (seguridad): RLS de las tablas núcleo
--
-- Contexto:
--   El panel admin escribe directo desde el browser con la anon key, por lo
--   que la seguridad depende 100% de RLS. Las políticas de pedidos, pedido_items,
--   productos, categorias y configuracion no estaban versionadas.
--
-- Qué hace esta migración:
--   - ELIMINA todas las políticas existentes de estas 5 tablas (no borra datos)
--     y las reemplaza por un conjunto conocido y auditable.
--   - Deja la anon key en modo LECTURA para el menú público, y sin acceso a
--     pedidos (las altas de pedidos las hace el route handler con la secret key).
--   - Da a los usuarios autenticados (admin) el CRUD necesario.
--
-- Modelo de acceso resultante:
--   categorias     anon: select (solo activas)   authenticated: select + CRUD
--   productos      anon: select (solo activos)   authenticated: select + CRUD
--   configuracion  anon: select                  authenticated: select + insert/update
--   pedidos        anon: sin acceso              authenticated: select + update
--   pedido_items   anon: sin acceso              authenticated: select
--
-- La API pública de pedidos usa SUPABASE_SECRET_KEY (service role) en el server,
-- por eso ya no necesita INSERT anónimo en pedidos/pedido_items.
--
-- ADITIVA en datos. Peligrosa sólo para políticas: si tenías políticas custom
-- en estas tablas, quedan reemplazadas. Correr a mano en el SQL Editor.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Reemplazar políticas existentes de las tablas núcleo
-- ----------------------------------------------------------------------------
do $$
declare
  r record;
begin
  for r in
    select policyname, tablename
    from pg_policies
    where schemaname = 'public'
      and tablename in ('pedidos', 'pedido_items', 'productos', 'categorias', 'configuracion')
  loop
    execute format('drop policy if exists %I on public.%I', r.policyname, r.tablename);
  end loop;
end $$;

alter table public.categorias     enable row level security;
alter table public.productos      enable row level security;
alter table public.configuracion  enable row level security;
alter table public.pedidos        enable row level security;
alter table public.pedido_items   enable row level security;

-- ----------------------------------------------------------------------------
-- 2. Gráficos de permisos (revocar lo amplio, otorgar lo mínimo)
-- ----------------------------------------------------------------------------
revoke all on public.categorias    from anon, authenticated;
revoke all on public.productos     from anon, authenticated;
revoke all on public.configuracion from anon, authenticated;
revoke all on public.pedidos       from anon, authenticated;
revoke all on public.pedido_items  from anon, authenticated;

grant select on public.categorias    to anon;
grant select, insert, update, delete on public.categorias to authenticated;

grant select on public.productos     to anon;
grant select, insert, update, delete on public.productos to authenticated;

grant select on public.configuracion to anon, authenticated;
grant insert, update on public.configuracion to authenticated;

grant select, update on public.pedidos to authenticated;
grant select on public.pedido_items to authenticated;

-- Secuencias usadas por los INSERT del admin (authenticated).
do $$
declare
  seq text;
begin
  foreach seq in array array[
    'categorias_id_seq',
    'productos_id_seq',
    'pedidos_id_seq',
    'pedido_items_id_seq'
  ] loop
    if exists (
      select 1
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public'
        and c.relname = seq
        and c.relkind = 'S'
    ) then
      execute format('revoke all on sequence public.%I from anon, authenticated', seq);
      execute format('grant usage, select on sequence public.%I to authenticated', seq);
    end if;
  end loop;
end $$;

-- ----------------------------------------------------------------------------
-- 3. Políticas: categorias
-- ----------------------------------------------------------------------------
create policy "categorias_select_anon"
  on public.categorias for select
  to anon
  using (activo = true);

create policy "categorias_select_authenticated"
  on public.categorias for select
  to authenticated
  using (true);

create policy "categorias_insert_authenticated"
  on public.categorias for insert
  to authenticated
  with check (true);

create policy "categorias_update_authenticated"
  on public.categorias for update
  to authenticated
  using (true)
  with check (true);

create policy "categorias_delete_authenticated"
  on public.categorias for delete
  to authenticated
  using (true);

-- ----------------------------------------------------------------------------
-- 4. Políticas: productos
-- ----------------------------------------------------------------------------
create policy "productos_select_anon"
  on public.productos for select
  to anon
  using (activo = true);

create policy "productos_select_authenticated"
  on public.productos for select
  to authenticated
  using (true);

create policy "productos_insert_authenticated"
  on public.productos for insert
  to authenticated
  with check (true);

create policy "productos_update_authenticated"
  on public.productos for update
  to authenticated
  using (true)
  with check (true);

create policy "productos_delete_authenticated"
  on public.productos for delete
  to authenticated
  using (true);

-- ----------------------------------------------------------------------------
-- 5. Políticas: configuracion (fila única id = 1)
-- ----------------------------------------------------------------------------
create policy "configuracion_select_anon"
  on public.configuracion for select
  to anon
  using (true);

create policy "configuracion_select_authenticated"
  on public.configuracion for select
  to authenticated
  using (true);

create policy "configuracion_insert_authenticated"
  on public.configuracion for insert
  to authenticated
  with check (id = 1);

create policy "configuracion_update_authenticated"
  on public.configuracion for update
  to authenticated
  using (id = 1)
  with check (id = 1);

-- ----------------------------------------------------------------------------
-- 6. Políticas: pedidos y pedido_items (sólo admin)
-- ----------------------------------------------------------------------------
create policy "pedidos_select_authenticated"
  on public.pedidos for select
  to authenticated
  using (true);

create policy "pedidos_update_authenticated"
  on public.pedidos for update
  to authenticated
  using (true)
  with check (true);

create policy "pedido_items_select_authenticated"
  on public.pedido_items for select
  to authenticated
  using (true);

