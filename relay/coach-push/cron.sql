-- Réveil de coach-push chaque minute, seulement s'il y a une notification à envoyer dans les 40 s.
select cron.schedule('coach-push-tick', '* * * * *', $cron$
  select net.http_post(
    url := 'https://otyavxlxfswmchnmtyno.supabase.co/functions/v1/coach-push',
    body := '{"a":"tick"}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-tick', (select decrypted_secret from vault.decrypted_secrets where name = 'coach_push_tick')),
    timeout_milliseconds := 25000)
  where exists (select 1 from coach_push.jobs where sent_at is null and due_at <= now() + interval '40 seconds')
$cron$);
-- Ménage de l'historique de CE réveil seulement (1 440 lignes par jour), les autres tâches ne sont pas touchées.
select cron.schedule('coach-push-menage', '23 4 * * *', $cron$
  delete from cron.job_run_details where jobid in (select jobid from cron.job where jobname = 'coach-push-tick') and end_time < now() - interval '2 days'
$cron$);
