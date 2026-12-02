-- Menu copied from the customer-provided VYNEE .19 price list.
-- Recipe quantities are intentionally omitted until the cafe confirms them.
begin;

create temporary table selero_menu_catalog (
  name text not null,
  category text not null,
  price_idr bigint not null,
  icon text not null,
  color text not null,
  sort_order integer not null
) on commit drop;

insert into selero_menu_catalog (name, category, price_idr, icon, color, sort_order) values
('caramel','Coffee',25000,'☕','caramel',1),
('aren','Coffee',25000,'☕','latte',2),
('palm sugar','Coffee',25000,'☕','caramel',3),
('chochonut','Coffee',25000,'☕','cocoa',4),
('huzelnut','Coffee',25000,'☕','latte',5),
('butterscotch','Coffee',25000,'☕','caramel',6),
('cappuchino','Coffee',25000,'☕','latte',7),
('vanilla','Coffee',25000,'☕','cream',8),
('pandan','Coffee',25000,'☕','matcha',9),
('americano','Coffee',25000,'☕','espresso',10),
('espresso','Coffee',25000,'☕','espresso',11),
('bon - bon','Coffee',25000,'☕','cocoa',12),
('coklat','Non-coffee',25000,'🍫','cocoa',13),
('coklat caramel','Non-coffee',25000,'🍫','caramel',14),
('coklat vanila','Non-coffee',25000,'🍫','cream',15),
('coklat huzelnut','Non-coffee',25000,'🍫','cocoa',16),
('matcha','Non-coffee',25000,'🍵','matcha',17),
('red velvet','Non-coffee',25000,'🥤','rose',18),
('taro','Non-coffee',25000,'🥤','lavender',19),
('lemon tea','Non-coffee',25000,'🍋','lemon',20),
('susu pandan','Non-coffee',25000,'🥤','matcha',21),
('susu huzelnut','Non-coffee',25000,'🥤','latte',22),
('susu caramel','Non-coffee',25000,'🥤','caramel',23),
('avocado','Non-coffee',25000,'🥑','matcha',24),
('avocado caramel','Non-coffee',25000,'🥑','caramel',25),
('avocado hazelnut','Non-coffee',25000,'🥑','latte',26),
('mojito melon','Fresh',18000,'🍈','matcha',27),
('mojito lychee','Fresh',18000,'🍹','rose',28),
('mojito mangga','Fresh',18000,'🥭','lemon',29),
('mojito coco pandan','Fresh',18000,'🥥','matcha',30),
('mixplater','Snack',30000,'🍟','toast',31),
('kentang goreng','Snack',20000,'🍟','banana',32),
('kentang + sosis','Snack',25000,'🌭','toast',33),
('kentang + nugget','Snack',25000,'🍗','toast',34),
('sosis','Snack',20000,'🌭','rose',35),
('nugget','Snack',20000,'🍗','banana',36),
('nugget + sosis','Snack',25000,'🍗','toast',37),
('roti bakar','Snack',20000,'🍞','toast',38),
('pop mie kuah','Snack',15000,'🍜','lemon',39),
('pop mie goreng','Snack',15000,'🍜','caramel',40);

do $$
declare target_business uuid;
begin
  select id into target_business
  from public.businesses
  where lower(name) = lower('Selero Coffee')
  order by created_at
  limit 1;

  if target_business is null then
    raise exception 'Selero Coffee business was not found; menu was not inserted';
  end if;

  update public.products p
  set category = m.category,
      price_idr = m.price_idr,
      icon = m.icon,
      color = m.color,
      active = true,
      sort_order = m.sort_order
  from selero_menu_catalog m
  where p.business_id = target_business
    and lower(p.name) = lower(m.name);

  insert into public.products (business_id, name, category, price_idr, icon, color, active, sort_order)
  select target_business, m.name, m.category, m.price_idr, m.icon, m.color, true, m.sort_order
  from selero_menu_catalog m
  where not exists (
    select 1 from public.products p
    where p.business_id = target_business and lower(p.name) = lower(m.name)
  );
end $$;

commit;

