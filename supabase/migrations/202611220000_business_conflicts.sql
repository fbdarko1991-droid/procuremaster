-- Application optimistic conflicts must not request a PostgREST transaction retry.
-- CREATE OR REPLACE preserves function ownership, grants and security attributes.
do $migration$
declare f record; definition text;
begin
 for f in
  select p.oid from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname in ('public','procurement_private','vendor_private')
    and p.prokind='f' and p.prosrc ~ 'errcode\s*=\s*''40001'''
 loop
  definition:=pg_get_functiondef(f.oid);
  definition:=regexp_replace(definition,'errcode(\s*=\s*)''40001''','errcode\1''PT409''','g');
  execute definition;
 end loop;
end
$migration$;
