-- Public entry pages are explicitly published by administrators.
-- Keep the institution table private; the server reads only the public fields.
alter table public.partner_institutions
 add column entry_enabled boolean not null default false,
 add column entry_title text not null default '' check (char_length(entry_title)<=180),
 add column entry_description text not null default '' check (char_length(entry_description)<=2000),
 add column entry_cta text not null default 'Entrar no portal' check (char_length(entry_cta)<=80);
