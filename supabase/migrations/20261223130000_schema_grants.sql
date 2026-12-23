/*
Ensures the API roles can reach the public schema. A brand-new Supabase
project ships with these grants; this migration keeps migrations replayable
on a database whose public schema was recreated manually.
*/
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.run_analysis(text, text, text, boolean) TO service_role;
GRANT EXECUTE ON FUNCTION public.admin_stats() TO service_role;
GRANT EXECUTE ON FUNCTION public.admin_set_role(uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.apply_to_job(uuid, text, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.update_application_status(uuid, text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.withdraw_application(uuid) TO service_role;

ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO service_role;
