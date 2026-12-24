drop function if exists public.claim_analysis_slot(integer, integer);

create function public.claim_analysis_slot()
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_minute_count integer;
  v_day_count integer;
begin
  if v_user_id is null then
    raise exception 'authentication required';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_user_id::text, 0)
  );

  delete from public.analysis_requests
  where user_id = v_user_id
    and created_at < now() - interval '24 hours';

  select count(*) into v_minute_count
  from public.analysis_requests
  where user_id = v_user_id
    and created_at >= now() - interval '1 minute';

  if v_minute_count >= 10 then
    return 'minute';
  end if;

  select count(*) into v_day_count
  from public.analysis_requests
  where user_id = v_user_id
    and created_at >= now() - interval '24 hours';

  if v_day_count >= 50 then
    return 'day';
  end if;

  insert into public.analysis_requests (user_id) values (v_user_id);
  return 'ok';
end;
$$;

revoke all on function public.claim_analysis_slot() from public, anon;
grant execute on function public.claim_analysis_slot() to authenticated;
