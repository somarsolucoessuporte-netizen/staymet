-- Fase 4: rotina diária dos alertas de tarifa sazonal (06:00 de Fortaleza = 09:00 UTC).
-- Mesmo padrão do ical-sync: pg_cron + pg_net, Bearer do Vault 'staymet_cron_secret' (nunca neste arquivo).
-- Idempotente: cron.schedule com o mesmo nome atualiza o job. Desligar: SELECT cron.unschedule('anfitriao-tarifa-sazonal');
CREATE EXTENSION IF NOT EXISTS pg_net;
CREATE EXTENSION IF NOT EXISTS pg_cron;

SELECT cron.schedule(
  'anfitriao-tarifa-sazonal',
  '0 9 * * *',
  $job$
  SELECT net.http_post(
    url := 'https://staymet.somar.ia.br/api/cron/tarifa-sazonal',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'staymet_cron_secret' LIMIT 1)
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000
  );
  $job$
);
