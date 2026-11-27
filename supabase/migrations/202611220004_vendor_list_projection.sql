-- Qualify company identifiers: vendor_admin_dispatch has a local variable id.
do $migration$
declare definition text;
begin
 definition:=pg_get_functiondef('public.vendor_admin_dispatch(text,jsonb)'::regprocedure);
 definition:=replace(definition,'paged as(select * from filtered order by updated_at desc,id limit sz','paged as(select filtered.* from filtered order by filtered.updated_at desc,filtered.id limit sz');
 definition:=replace(definition,'jsonb_agg(vendor_private.company_json(id) order by updated_at desc,id) from paged','jsonb_agg(vendor_private.company_json(company_page.id) order by company_page.updated_at desc,company_page.id) from paged company_page');
 execute definition;
end
$migration$;
