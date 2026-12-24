revoke all on table public.writing_profiles from authenticated;
revoke all on table public.analyses from authenticated;

grant select, insert, update, delete
  on table public.writing_profiles
  to authenticated;

grant select, insert, delete
  on table public.analyses
  to authenticated;

revoke all on function public.set_updated_at()
  from public, anon, authenticated;
