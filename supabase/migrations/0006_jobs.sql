-- Scheduled jobs and background HTTP (hosted Supabase only)
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;
select cron.schedule('majhoul-cleanup','17 3 * * *','select app.cleanup()');
-- Empties the file bin only when there is something in it
select cron.schedule('majhoul-files','*/15 * * * *',$$
  select net.http_post(url := (select value from app.secrets where key='worker_url'), body := '{"task":"files"}'::jsonb,
    headers := jsonb_build_object('content-type','application/json','x-worker-key',(select value from app.secrets where key='worker_key')))
  where exists(select 1 from app.trash_files) and exists(select 1 from app.secrets where key='worker_url')
$$);
