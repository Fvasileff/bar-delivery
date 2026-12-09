-- ============================================================================
-- Cambio de contraseña obligatorio
--
-- Agrega una marca en public.usuarios para indicar que el usuario debe
-- cambiar su contraseña en el próximo inicio de sesión (por ejemplo, cuando
-- un administrador le resetea la contraseña).
--
-- ADITIVA e IDEMPOTENTE.
-- ============================================================================

alter table public.usuarios
  add column if not exists debe_cambiar_password boolean not null default false;
