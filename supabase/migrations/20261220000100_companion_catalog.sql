-- Use the same ten free IDs and upgrade path as the local Cat Studio.
insert into public.catalog (item_id, slot, price) values
  ('Honey','coat',0), ('Pebble','coat',0), ('Tux','coat',0), ('Mocha','coat',0),
  ('Lumi','coat',0), ('Maple','coat',0), ('Onyx','coat',0), ('Mist','coat',0),
  ('Momo','coat',0), ('Pip','coat',0);

alter table public.profiles alter column cat_style set default
  '{"coat":"Honey","collar":"No collar","accessory":"None","effect":"No effect"}'::jsonb;

update public.profiles as p
set cat_style = jsonb_set(p.cat_style, '{coat}', to_jsonb(mapping.new_id))
from (values ('Tuxedo','Tux'), ('Tabby','Pebble'), ('Panda','Pip'), ('Ginger','Honey'))
  as mapping(old_id,new_id)
where p.cat_style->>'coat' = mapping.old_id;

-- Preserve ownership records and historical wallet entries for prior purchases.
delete from public.catalog where slot = 'coat' and item_id in ('Tuxedo','Tabby','Panda','Ginger');
