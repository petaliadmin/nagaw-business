-- The trade of a shop, which gives it the screens made for it (ADR-085),
-- and what it does in its own words, under its name. A display setting like
-- the offer (ADR-047). No trade: the shop keeps the screens it has, so that
-- existing shops change nothing until their owner chooses.

alter table app.organizations
  add column trade text
    constraint organizations_trade_check check (
      trade in ('commerce', 'couture', 'beaute', 'quincaillerie', 'telephonie',
        'restaurant', 'ecole', 'pharmacie')
    ),
  add column activity text not null default ''
    constraint organizations_activity_check check (char_length(activity) <= 40);
