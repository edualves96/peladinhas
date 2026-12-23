-- Local database only (npm run db:reset): where the database finds the function that sends alerts.
-- Production has its own address, set once by hand (supabase/README.md).
select vault.create_secret('http://supabase_kong_Peladinhas:8000/functions/v1/send-notifications', 'notifications_url');
