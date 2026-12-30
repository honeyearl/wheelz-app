-- Each operator's logo, shown next to Descubre's in their back office (and later on their storefront).
-- Safe to run more than once.
alter table public.operators add column if not exists logo_url text;

update public.operators set logo_url = '/wheelz-logo.svg' where code = 'wheelz' and logo_url is null;
