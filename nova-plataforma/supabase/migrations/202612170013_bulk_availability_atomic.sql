begin;

create or replace function public.monitor_set_accompaniment_slots_batch(target_changes jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
  item jsonb;
  start_text text;
  slot_start timestamptz;
  make_available boolean;
  total integer;
begin
  if actor is null or not exists (
    select 1 from public.accompaniment_monitor_profiles
    where profile_id = actor and is_enabled = true
  ) then
    raise exception 'Apenas monitores habilitados podem alterar a agenda.';
  end if;
  if jsonb_typeof(target_changes) is distinct from 'array' then
    raise exception 'A lista de horários é inválida.';
  end if;
  total := jsonb_array_length(target_changes);
  if total < 1 or total > 238 then
    raise exception 'Selecione entre 1 e 238 alterações por vez.';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(actor::text, 8731));

  for item in select value from jsonb_array_elements(target_changes) loop
    start_text := item->>'startsAt';
    if nullif(start_text, '') is null
       or jsonb_typeof(item->'available') is distinct from 'boolean' then
      raise exception 'Há um horário inválido na seleção.';
    end if;
    begin
      slot_start := start_text::timestamptz;
    exception when others then
      raise exception 'Data ou horário inválido: %.', start_text;
    end;
    make_available := (item->>'available')::boolean;

    if slot_start <= now()
       or extract(minute from slot_start)::integer not in (0,30)
       or extract(second from slot_start) <> 0 then
      raise exception 'Todos os horários precisam ser futuros e começar em blocos de 30 minutos.';
    end if;
    if not make_available and exists (
      select 1 from public.accompaniment_availability_slots s
      where s.monitor_id = actor and s.starts_at = slot_start and s.status = 'booked'
    ) then
      raise exception 'Um dos horários selecionados já está reservado e não pode ser bloqueado.';
    end if;
  end loop;

  if (
    select count(*) from (
      select (value->>'startsAt')::timestamptz
      from jsonb_array_elements(target_changes)
      group by (value->>'startsAt')::timestamptz
    ) grouped
  ) <> total then
    raise exception 'A seleção contém horários duplicados.';
  end if;

  for item in select value from jsonb_array_elements(target_changes) loop
    perform public.monitor_set_accompaniment_slot(
      (item->>'startsAt')::timestamptz,
      (item->>'available')::boolean
    );
  end loop;
  return total;
end;
$$;

revoke all on function public.monitor_set_accompaniment_slots_batch(jsonb) from public, anon;
grant execute on function public.monitor_set_accompaniment_slots_batch(jsonb) to authenticated;

create or replace function public.mentor_save_weekly_availability_batch(target_entries jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
  item jsonb;
  entry_id uuid;
  v_weekday smallint;
  v_start time;
  v_end time;
  v_slot integer;
  v_active boolean;
  result_rows jsonb;
  total integer;
begin
  if actor is null or not (
    public.is_admin()
    or exists (
      select 1 from public.profiles p
      where p.id = actor and p.role = 'mentor'::public.app_role
    )
    or exists (
      select 1 from public.mentor_profiles mp
      where mp.profile_id = actor and mp.is_enabled = true
    )
  ) then
    raise exception 'Apenas mentores habilitados podem editar a disponibilidade.';
  end if;
  if jsonb_typeof(target_entries) is distinct from 'array' then
    raise exception 'A lista de horários é inválida.';
  end if;
  total := jsonb_array_length(target_entries);
  if total > 100 then
    raise exception 'O máximo é de 100 faixas de disponibilidade.';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(actor::text, 8732));

  for item in select value from jsonb_array_elements(target_entries) loop
    if coalesce(item->>'weekday','') !~ '^[0-6]$'
       or coalesce(item->>'starts_at','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
       or coalesce(item->>'ends_at','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
       or coalesce(item->>'slot_minutes','') !~ '^(30|45|60|90|120)$'
       or coalesce(item->>'active','true') not in ('true','false') then
      raise exception 'Confira o dia, os horários, a duração e a situação de cada faixa.';
    end if;
    v_weekday := (item->>'weekday')::smallint;
    v_start := (item->>'starts_at')::time;
    v_end := (item->>'ends_at')::time;
    v_slot := (item->>'slot_minutes')::integer;
    v_active := coalesce((item->>'active')::boolean, true);
    if v_end <= v_start then
      raise exception 'O horário final precisa ser posterior ao inicial.';
    end if;

    entry_id := nullif(item->>'id','')::uuid;
    if entry_id is not null and not exists (
      select 1 from public.mentorship_weekly_availability a
      where a.id = entry_id and a.mentor_id = actor
    ) then
      raise exception 'Uma das faixas não pertence à sua agenda. Atualize a página.';
    end if;
  end loop;

  if exists (
    select 1
    from jsonb_array_elements(target_entries) with ordinality a(value, n)
    join jsonb_array_elements(target_entries) with ordinality b(value, n)
      on a.n < b.n
    where (a.value->>'weekday')::smallint = (b.value->>'weekday')::smallint
      and (a.value->>'starts_at')::time < (b.value->>'ends_at')::time
      and (b.value->>'starts_at')::time < (a.value->>'ends_at')::time
  ) then
    raise exception 'Existem faixas sobrepostas no mesmo dia.';
  end if;

  if exists (
    select 1 from jsonb_array_elements(target_entries) x
    where nullif(x->>'id','') is not null
    group by x->>'id'
    having count(*) > 1
  ) then
    raise exception 'A seleção contém faixas duplicadas.';
  end if;

  -- Substituição completa dentro da mesma transação evita conflitos
  -- intermediários ao reorganizar horários; reservas não referenciam esta tabela.
  delete from public.mentorship_weekly_availability where mentor_id = actor;

  for item in select value from jsonb_array_elements(target_entries) loop
    v_weekday := (item->>'weekday')::smallint;
    v_start := (item->>'starts_at')::time;
    v_end := (item->>'ends_at')::time;
    v_slot := (item->>'slot_minutes')::integer;
    v_active := coalesce((item->>'active')::boolean, true);
    insert into public.mentorship_weekly_availability(
      mentor_id, weekday, starts_at, ends_at, slot_minutes, active
    ) values (actor, v_weekday, v_start, v_end, v_slot, v_active);
  end loop;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', a.id, 'weekday', a.weekday,
    'starts_at', a.starts_at, 'ends_at', a.ends_at,
    'slot_minutes', a.slot_minutes, 'active', a.active
  ) order by a.weekday, a.starts_at), '[]'::jsonb)
  into result_rows
  from public.mentorship_weekly_availability a
  where a.mentor_id = actor;
  return result_rows;
end;
$$;

revoke all on function public.mentor_save_weekly_availability_batch(jsonb) from public, anon;
grant execute on function public.mentor_save_weekly_availability_batch(jsonb) to authenticated;

commit;
