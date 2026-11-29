-- Ensure Supabase's extensions schema (pgcrypto, vector) is usable by disha_api and disha_readonly.
create schema if not exists extensions;
grant usage on schema extensions to disha_api, disha_readonly;
