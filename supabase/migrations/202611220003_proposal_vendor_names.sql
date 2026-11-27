-- Optional empty display names must fall back to the required legal name.
do $migration$
declare target regprocedure; definition text;
begin
 foreach target in array array['proposal_private.json(uuid,boolean,boolean)'::regprocedure,'public.proposal_dispatch(text,jsonb)'::regprocedure] loop
  definition:=pg_get_functiondef(target);
  definition:=replace(definition,'coalesce(v.display_name,v.legal_name)','coalesce(nullif(trim(v.display_name),''''),v.legal_name)');
  execute definition;
 end loop;
end
$migration$;
