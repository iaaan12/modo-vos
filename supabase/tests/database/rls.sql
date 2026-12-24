begin;
select plan(12);

select has_table('public', 'writing_profiles', 'writing_profiles exists');
select has_table('public', 'analyses', 'analyses exists');
select has_table('public', 'analysis_requests', 'analysis_requests exists');

select row_security_active(
  'public.writing_profiles'::regclass,
  'RLS active on writing_profiles'
);
select row_security_active(
  'public.analyses'::regclass,
  'RLS active on analyses'
);
select row_security_active(
  'public.analysis_requests'::regclass,
  'RLS active on analysis_requests'
);

select policies_are(
  'public',
  'writing_profiles',
  array[
    'profiles_delete_own',
    'profiles_insert_own',
    'profiles_select_own',
    'profiles_update_own'
  ],
  'writing_profiles has ownership policies'
);

select policies_are(
  'public',
  'analyses',
  array[
    'analyses_delete_own',
    'analyses_insert_own',
    'analyses_select_own'
  ],
  'analyses has ownership policies'
);

select policies_are(
  'public',
  'analysis_requests',
  array[]::text[],
  'analysis_requests has no direct-access policies'
);

select table_privs_are(
  'public',
  'writing_profiles',
  'anon',
  array[]::text[],
  'anon has no profile privileges'
);
select table_privs_are(
  'public',
  'analyses',
  'anon',
  array[]::text[],
  'anon has no analysis privileges'
);
select table_privs_are(
  'public',
  'analysis_requests',
  'anon',
  array[]::text[],
  'anon has no request privileges'
);

select * from finish();
rollback;
