-- ============================================================================
-- Fase 2.1 (seguridad): Storage de productos y lectura de comprobantes.
--
-- 1) Versiona la configuración y las policies del bucket "productos", que
--    hasta ahora sólo existían en el dashboard (riesgo de drift):
--      - Público para lectura (se usa con getPublicUrl).
--      - Máximo 5 MB y sólo imágenes jpeg/png/webp.
--      - Escritura sólo para admin/encargado activos (puede_gestionar_menu()).
--
-- 2) Endurece la lectura de "comprobantes": en vez de dejar leer a cualquier
--    usuario autenticado, exige es_staff() (staff activo). Los empleados
--    siguen pudiendo ver los comprobantes desde caja.
--
-- Aditiva e idempotente. No modifica migraciones ya aplicadas.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Bucket "productos"
-- ----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'productos',
  'productos',
  true,
  5242880, -- 5 MB
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Lectura pública del catálogo.
drop policy if exists "productos_select_public" on storage.objects;
create policy "productos_select_public"
  on storage.objects for select
  to anon, authenticated
  using (bucket_id = 'productos');

-- Escritura sólo para admin/encargado activos.
drop policy if exists "productos_insert_gestion" on storage.objects;
create policy "productos_insert_gestion"
  on storage.objects for insert
  to authenticated
  with check (bucket_id = 'productos' and public.puede_gestionar_menu());

drop policy if exists "productos_update_gestion" on storage.objects;
create policy "productos_update_gestion"
  on storage.objects for update
  to authenticated
  using (bucket_id = 'productos' and public.puede_gestionar_menu())
  with check (bucket_id = 'productos' and public.puede_gestionar_menu());

drop policy if exists "productos_delete_gestion" on storage.objects;
create policy "productos_delete_gestion"
  on storage.objects for delete
  to authenticated
  using (bucket_id = 'productos' and public.puede_gestionar_menu());

-- ----------------------------------------------------------------------------
-- 2. Lectura de comprobantes: staff activo (admin/encargado/empleado)
-- ----------------------------------------------------------------------------
drop policy if exists "comprobantes_select_authenticated" on storage.objects;
create policy "comprobantes_select_authenticated"
  on storage.objects for select
  to authenticated
  using (bucket_id = 'comprobantes' and public.es_staff());

notify pgrst, 'reload schema';
