-- ============================================================================
-- Fase 1: número de pedido atómico con secuencia
--
-- Problema que resuelve:
--   El route handler calculaba el número con count(*) + 1, lo que generaba
--   números duplicados bajo pedidos concurrentes.
--
-- Cómo funciona:
--   - Crea una secuencia dedicada.
--   - Sincroniza la secuencia con el mayor número ya existente (ej. "#42").
--   - Deja el DEFAULT de pedidos.numero en '#<nextval>', de modo que la DB
--     asigna el número de forma atómica al insertar.
--
-- IMPORTANTE (orden de deploy):
--   1) Correr esta migración en el SQL Editor de Supabase.
--   2) Recién después desplegar el código que YA NO envía `numero` en el INSERT.
--   Si se despliega el código primero, el INSERT fallará por falta de DEFAULT.
--
-- Migración ADITIVA e IDEMPOTENTE. No borra datos.
-- ============================================================================

create sequence if not exists public.pedidos_numero_seq;

-- Sincronizar con el máximo número existente para no repetir valores.
-- is_called = false => el próximo nextval() devuelve exactamente este valor.
select setval(
  'public.pedidos_numero_seq',
  coalesce((
    select max(nullif(regexp_replace(numero, '[^0-9]', '', 'g'), '')::bigint)
    from public.pedidos
  ), 0) + 1,
  false
);

alter table public.pedidos
  alter column numero set default ('#' || nextval('public.pedidos_numero_seq'));

grant usage, select on sequence public.pedidos_numero_seq to anon, authenticated;

