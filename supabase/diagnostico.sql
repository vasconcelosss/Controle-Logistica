-- DIAGNÓSTICO DO PROJETO "NF": SOMENTE LEITURA.
-- Não cria, não altera e não apaga nada. Mostra a estrutura e a quantidade de linhas, nunca o conteúdo delas.
-- Como usar: Supabase > projeto NF > SQL Editor > cole tudo > Run. Copie o resultado (uma célula) e envie na conversa.
with esquemas as (select oid, nspname from pg_namespace where nspname !~ '^pg_' and nspname not in ('information_schema','auth','extensions','graphql','graphql_public','net','pgbouncer','pgsodium','pgsodium_masks','realtime','supabase_functions','supabase_migrations','vault','cron','_analytics','_realtime'))
select jsonb_pretty(jsonb_build_object(
  'versao', current_setting('server_version'),
  'tabelas', (select jsonb_agg(jsonb_build_object('tabela', e.nspname || '.' || c.relname, 'tipo', c.relkind, 'rls', c.relrowsecurity, 'linhas_aprox', greatest(c.reltuples, 0)::bigint,
      'colunas', (select jsonb_agg(a.attname || ' ' || format_type(a.atttypid, a.atttypmod) || case when a.attnotnull then ' obrigatória' else '' end order by a.attnum) from pg_attribute a where a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped),
      'regras', (select jsonb_agg(pg_get_constraintdef(k.oid)) from pg_constraint k where k.conrelid = c.oid and k.contype in ('p','f','u','c'))) order by e.nspname, c.relname)
    from pg_class c join esquemas e on e.oid = c.relnamespace where c.relkind in ('r','p','v','m') and e.nspname <> 'storage'),
  'politicas', (select jsonb_agg(jsonb_build_object('tabela', schemaname || '.' || tablename, 'nome', policyname, 'para', roles::text, 'operacao', cmd, 'usando', qual, 'gravando', with_check)) from pg_policies where schemaname in (select nspname from esquemas)),
  'funcoes', (select jsonb_agg(e.nspname || '.' || p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')') from pg_proc p join esquemas e on e.oid = p.pronamespace where e.nspname <> 'storage'),
  'gatilhos', (select jsonb_agg(e.nspname || '.' || c.relname || ': ' || t.tgname) from pg_trigger t join pg_class c on c.oid = t.tgrelid join esquemas e on e.oid = c.relnamespace where not t.tgisinternal and e.nspname <> 'storage'),
  'extensoes', (select jsonb_agg(extname || ' ' || extversion) from pg_extension),
  'armazenamento', case when to_regclass('storage.buckets') is not null then (xpath('//x/text()', query_to_xml('select id || case when public then '' (público)'' else '' (privado)'' end as x from storage.buckets', true, false, '')))::text end
)) as diagnostico;
