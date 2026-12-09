-- ============================================================================
-- Roles de usuario
--
-- Modelo:
--   admin      -> dueño: acceso total
--   encargado  -> operación + menú (sin facturación)
--   empleado   -> solo pedidos
--
-- Qué hace esta migración:
--   - Crea el enum public.rol_usuario.
--   - Crea public.usuarios (perfil + rol ligado a auth.users).
--   - Crea un trigger para que todo usuario nuevo en Auth tenga perfil.
--   - Backfillea los usuarios existentes como 'empleado' (el dueño se marca
--     como 'admin' a mano después de aplicar la migración).
--   - Define los helpers usados por RLS: rol_actual(), es_admin(),
--     puede_gestionar_menu(), es_staff().
--
-- ADITIVA e IDEMPOTENTE. Asume que auth.users ya existe (Supabase).
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Enum de roles
-- ----------------------------------------------------------------------------
do $$
begin
  if not exists (
    select 1
    from pg_type t
    join pg_namespace n on n.oid = t.typnamespace
    where t.typname = 'rol_usuario'
      and n.nspname = 'public'
  ) then
    create type public.rol_usuario as enum ('admin', 'encargado', 'empleado');
  end if;
end $$;

-- ----------------------------------------------------------------------------
-- 2. Tabla de perfiles
-- ----------------------------------------------------------------------------
create table if not exists public.usuarios (
  id         uuid primary key references auth.users(id) on delete cascade,
  email      text not null default '',
  nombre     text,
  rol        public.rol_usuario not null default 'empleado',
  activo     boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists usuarios_rol_idx on public.usuarios (rol);
create index if not exists usuarios_activo_idx on public.usuarios (activo);

alter table public.usuarios enable row level security;

-- ----------------------------------------------------------------------------
-- 3. Helpers de autorización (SECURITY DEFINER para evitar recursión en RLS)
-- ----------------------------------------------------------------------------
create or replace function public.rol_actual()
returns public.rol_usuario
language sql
stable
security definer
set search_path = public
as $$
  select u.rol
  from public.usuarios u
  where u.id = auth.uid()
    and u.activo = true
  limit 1;
$$;

create or replace function public.es_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.rol_actual() = 'admin'::public.rol_usuario;
$$;

create or replace function public.puede_gestionar_menu()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.rol_actual() in ('admin'::public.rol_usuario, 'encargado'::public.rol_usuario);
$$;

create or replace function public.es_staff()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.rol_actual() is not null;
$$;

revoke all on function public.rol_actual() from public;
revoke all on function public.es_admin() from public;
revoke all on function public.puede_gestionar_menu() from public;
revoke all on function public.es_staff() from public;

grant execute on function public.rol_actual() to authenticated, service_role;
grant execute on function public.es_admin() to authenticated, service_role;
grant execute on function public.puede_gestionar_menu() to authenticated, service_role;
grant execute on function public.es_staff() to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 4. Políticas de usuarios
-- ----------------------------------------------------------------------------
drop policy if exists "usuarios_select_propio_o_admin" on public.usuarios;
create policy "usuarios_select_propio_o_admin"
  on public.usuarios for select
  to authenticated
  using (id = auth.uid() or public.es_admin());

drop policy if exists "usuarios_update_admin" on public.usuarios;
create policy "usuarios_update_admin"
  on public.usuarios for update
  to authenticated
  using (public.es_admin())
  with check (public.es_admin());

revoke all on public.usuarios from anon, authenticated;
grant select on public.usuarios to authenticated;
grant update on public.usuarios to authenticated;

-- ----------------------------------------------------------------------------
-- 5. Trigger: perfil automático para usuarios nuevos de Auth
-- ----------------------------------------------------------------------------
create or replace function public.crear_perfil_usuario()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.usuarios (id, email, nombre, rol)
  values (
    new.id,
    coalesce(new.email, ''),
    nullif(new.raw_user_meta_data ->> 'nombre', ''),
    'empleado'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.crear_perfil_usuario();

-- ----------------------------------------------------------------------------
-- 6. Backfill de usuarios existentes
-- ----------------------------------------------------------------------------
insert into public.usuarios (id, email, nombre, rol)
select
  u.id,
  coalesce(u.email, ''),
  nullif(u.raw_user_meta_data ->> 'nombre', ''),
  'empleado'
from auth.users u
on conflict (id) do nothing;

-- ----------------------------------------------------------------------------
-- 7. updated_at automático
-- ----------------------------------------------------------------------------
create or replace function public.tocar_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists usuarios_updated_at on public.usuarios;
create trigger usuarios_updated_at
before update on public.usuarios
for each row execute function public.tocar_updated_at();
