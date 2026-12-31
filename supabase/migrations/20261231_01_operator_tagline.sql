-- An optional line under the operator's name on its page: English, plus Spanish (empty = the English one).
-- Safe to run more than once.
alter table public.operators add column if not exists tagline text;
alter table public.operators add column if not exists tagline_es text;
