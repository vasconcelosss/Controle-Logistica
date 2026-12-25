-- AGENDAMENTO da sincronização no Supabase. Rode só depois de publicar a função "sincronizar" e testar uma chamada.
-- Antes, ative as extensões pg_cron e pg_net em Database > Extensions e guarde os dois valores em Vault:
--   sincronizar_url    https://SEU-PROJETO.supabase.co/functions/v1/sincronizar
--   sincronizar_chave  o mesmo valor de CHAVE_AGENDAMENTO
select cron.schedule('prestacao-sincronizar', '*/15 * * * *', $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'sincronizar_url'),
    headers := jsonb_build_object('content-type', 'application/json', 'x-chave-agendamento', (select decrypted_secret from vault.decrypted_secrets where name = 'sincronizar_chave')),
    body := '{}'::jsonb, timeout_milliseconds := 60000) $$);
-- Conferir as últimas execuções:  select * from cron.job_run_details order by start_time desc limit 10;
-- Parar:                          select cron.unschedule('prestacao-sincronizar');
