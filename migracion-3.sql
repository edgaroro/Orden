-- Orden: actualización 3 (nombre y tema por usuario, notas en tareas, Google Calendar)
-- Se puede correr más de una vez sin problema.

-- 1) Tareas: notas y vínculo con Google Calendar
alter table public.tareas add column if not exists notas text not null default '';
alter table public.tareas add column if not exists google_id text;
alter table public.tareas add column if not exists google_de uuid;

-- 2) Perfil de cada usuario (nombre y tema)
create table if not exists public.perfiles (
  id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  nombre text not null default '',
  tema text not null default 'azul',
  modo text not null default 'auto',
  actualizada timestamptz not null default now()
);

alter table public.perfiles enable row level security;
grant select, insert, update on public.perfiles to authenticated;

-- Los dos pueden ver el nombre del otro; cada uno solo cambia el suyo
drop policy if exists "perfiles: ver" on public.perfiles;
drop policy if exists "perfiles: crear" on public.perfiles;
drop policy if exists "perfiles: editar" on public.perfiles;
create policy "perfiles: ver" on public.perfiles for select to authenticated using (true);
create policy "perfiles: crear" on public.perfiles for insert to authenticated with check (id = auth.uid());
create policy "perfiles: editar" on public.perfiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

-- 3) Cambios en vivo
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'perfiles'
  ) then
    alter publication supabase_realtime add table public.perfiles;
  end if;
end $$;
