-- Each operator's storefront address: book.descubrecatano.com/<page>. Empty = the operator's code.
-- Safe to run more than once.
alter table public.operators add column if not exists page text;
create unique index if not exists operators_page_key on public.operators (page) where page is not null;

update public.operators set page = 'srpr' where code = 'mariah' and page is null;
update public.operators set page = 'vip' where code = 'moisty' and page is null;
