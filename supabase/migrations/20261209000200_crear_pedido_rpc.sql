-- ============================================================================
-- Fase 1: alta atómica de pedido + items
--
-- Problema que resuelve:
--   El route handler insertaba el pedido y luego los items en dos llamadas.
--   Si fallaba la segunda, quedaba un pedido huérfano.
--
-- Solución:
--   Función que inserta pedido + items en una sola transacción. El número de
--   pedido lo sigue asignando la secuencia (DEFAULT de pedidos.numero).
--
-- Seguridad:
--   La función es SECURITY INVOKER (no DEFINER): respeta RLS. El route handler
--   la invoca con la secret key (service role), que hace bypass de RLS. Si un
--   anónimo intentara llamarla por RPC, RLS bloquea el INSERT porque no hay
--   policy de INSERT anónimo en pedidos/pedido_items.
--
-- Depende de: 20261209000100_pedidos_numero_secuencia.sql
-- Se aplica con `supabase db push`.
-- ============================================================================

create or replace function public.crear_pedido(
  p_cliente_nombre   text,
  p_cliente_tel      text,
  p_direccion        text,
  p_referencia       text,
  p_nota             text,
  p_metodo_pago      text,
  p_vuelto           integer,
  p_subtotal         numeric,
  p_envio            numeric,
  p_total            numeric,
  p_comprobante_path text,
  p_items            jsonb
)
returns public.pedidos
language plpgsql
set search_path = public
as $$
declare
  v_pedido public.pedidos;
begin
  insert into public.pedidos (
    cliente_nombre, cliente_tel, direccion, referencia, nota,
    metodo_pago, vuelto, subtotal, envio, total, comprobante_path, estado
  )
  values (
    p_cliente_nombre, p_cliente_tel, p_direccion, p_referencia, p_nota,
    p_metodo_pago, p_vuelto, p_subtotal, p_envio, p_total, p_comprobante_path, 'pendiente'
  )
  returning * into v_pedido;

  insert into public.pedido_items (pedido_id, producto_id, nombre, precio, cantidad)
  select
    v_pedido.id,
    (item ->> 'producto_id')::bigint,
    item ->> 'nombre',
    (item ->> 'precio')::numeric,
    (item ->> 'cantidad')::integer
  from jsonb_array_elements(p_items) as item;

  return v_pedido;
end;
$$;

notify pgrst, 'reload schema';

