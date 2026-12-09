-- Permiso de gestión de ventas (admin + encargado), mismo patrón que puede_gestionar_menu()
create or replace function public.puede_gestionar_ventas()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.rol_actual() in ('admin'::public.rol_usuario, 'encargado'::public.rol_usuario);
$$;

-- Anulación de arqueos (no se borran, se marcan)
alter table public.arqueos
  add column if not exists anulado boolean not null default false,
  add column if not exists motivo_anulacion text,
  add column if not exists anulado_por uuid,
  add column if not exists anulado_at timestamptz;

create or replace function public.proteger_snapshot_arqueo()
returns trigger
language plpgsql
as $$
begin
  if (to_jsonb(new) - array['anulado','motivo_anulacion','anulado_por','anulado_at'])
     is distinct from
     (to_jsonb(old) - array['anulado','motivo_anulacion','anulado_por','anulado_at']) then
    raise exception 'El arqueo es un snapshot: solo se puede anular';
  end if;
  if old.anulado and not new.anulado then
    raise exception 'Un arqueo anulado no se puede reactivar';
  end if;
  if new.anulado and not old.anulado then
    if coalesce(btrim(new.motivo_anulacion), '') = '' then
      raise exception 'El motivo de anulación es obligatorio';
    end if;
    new.anulado_por := auth.uid();
    new.anulado_at := now();
  end if;
  return new;
end;
$$;

drop trigger if exists trg_proteger_snapshot_arqueo on public.arqueos;
create trigger trg_proteger_snapshot_arqueo
  before update on public.arqueos
  for each row execute function public.proteger_snapshot_arqueo();