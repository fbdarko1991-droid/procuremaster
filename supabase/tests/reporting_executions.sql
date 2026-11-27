-- Synthetic report history, worker lease, and retained private export checks.
begin;
create function pg_temp.check_result(value boolean, label text) returns void language plpgsql as $$
begin if value is distinct from true then raise exception '%', label; end if; end$$;
create function pg_temp.expect_error(statement text, expected text) returns void language plpgsql as $$
begin
 begin execute statement; exception when others then if sqlstate=expected then return; end if; raise; end;
 raise exception 'Expected SQL state %',expected;
end$$;
create temp table report_fixture(
 org uuid default gen_random_uuid(), owner_user uuid default gen_random_uuid(), other_user uuid default gen_random_uuid(),
 owner_auth uuid default gen_random_uuid(), other_auth uuid default gen_random_uuid(), run_id uuid, input jsonb,
 claimed jsonb, previous_claim jsonb, document uuid
);
insert into report_fixture default values;
grant all on report_fixture to authenticated,service_role;
insert into auth.users(id,email,encrypted_password)
select auth_id,auth_id||'@run-report.test','rollback-only'
from report_fixture f cross join lateral unnest(array[f.owner_auth,f.other_auth]) auth_id;
insert into public.organizations(id,code,name) select org,'REPORT-'||org,'Report fixture' from report_fixture;
insert into public.roles(organization_id,code,name,is_system_role)
select org,'PROCUREMENT_MANAGER','Procurement Manager',true from report_fixture;
insert into public.role_permissions(organization_id,role_id,permission_id)
select r.organization_id,r.id,p.id from report_fixture f join public.roles r on r.organization_id=f.org
cross join public.permissions p where p.code not like 'vendor.%' on conflict(role_id,permission_id) do nothing;
insert into public.users(id,organization_id,supabase_auth_id,email,first_name,last_name,status)
select person,f.org,auth_id,auth_id||'@run-report.test','Report','Manager','ACTIVE'
from report_fixture f cross join lateral (values(f.owner_user,f.owner_auth),(f.other_user,f.other_auth)) x(person,auth_id);
insert into public.user_roles(organization_id,user_id,role_id)
select f.org,person,r.id from report_fixture f join public.roles r on r.organization_id=f.org
cross join lateral unnest(array[f.owner_user,f.other_user]) person;

update report_fixture set input=jsonb_build_object('code','spend','filters','{}'::jsonb,'format','pdf','idempotencyKey',gen_random_uuid());
select set_config('request.jwt.claims',jsonb_build_object('sub',owner_auth,'role','authenticated')::text,true) from report_fixture;
set local role authenticated;
update report_fixture set run_id=(public.reporting_dispatch('runs.create',input)->>'id')::uuid;
select pg_temp.check_result((public.reporting_dispatch('runs.create',input)->>'id')::uuid=run_id,'retry returns original run') from report_fixture;
select pg_temp.expect_error(format('select public.reporting_dispatch(%L,%L)','runs.create',input||'{"format":"xlsx"}'::jsonb),'PT409') from report_fixture;
select pg_temp.expect_error(format('select public.reporting_worker_claim(%L)',run_id),'42501') from report_fixture;
select pg_temp.expect_error(format('select public.reporting_dispatch(%L,%L)','runs.download',jsonb_build_object('id',run_id)),'42501') from report_fixture;
reset role;

select set_config('request.jwt.claims','{"role":"service_role"}',true);
set local role service_role;
update report_fixture set claimed=public.reporting_worker_claim(run_id);
select pg_temp.check_result(claimed->>'id'=run_id::text and claimed->'report'->>'code'='spend','worker claimed authorized facts') from report_fixture;
select pg_temp.check_result(public.reporting_worker_claim(run_id) is null,'live lease cannot be claimed again') from report_fixture;
select pg_temp.expect_error(format('select public.reporting_worker_finish(%L,%L,true)',run_id,gen_random_uuid()),'PT409') from report_fixture;
reset role;
update public.report_executions set lease_until=clock_timestamp()-interval '1 second' where id=(select run_id from report_fixture);
update report_fixture set previous_claim=claimed;
set local role service_role;
update report_fixture set claimed=public.reporting_worker_claim(run_id);
select pg_temp.check_result(claimed->>'previousPath'=previous_claim->>'path' and claimed->>'leaseToken'<>previous_claim->>'leaseToken','expired attempt is replaced with a fresh storage path') from report_fixture;
select pg_temp.expect_error(format('select public.reporting_worker_finish(%L,%L,true)',run_id,previous_claim->>'leaseToken'),'PT409') from report_fixture;
reset role;
insert into storage.objects(bucket_id,name,metadata)
select 'attachments',claimed->>'path','{"size":39,"mimetype":"application/pdf"}'::jsonb from report_fixture;

select set_config('request.jwt.claims','{"role":"service_role"}',true);
set local role service_role;
select pg_temp.check_result(public.reporting_worker_finish(run_id,(claimed->>'leaseToken')::uuid,true,repeat('a',64),39),'worker published exact exported file') from report_fixture;
reset role;

select set_config('request.jwt.claims',jsonb_build_object('sub',owner_auth,'role','authenticated')::text,true) from report_fixture;
set local role authenticated;
select pg_temp.check_result(public.reporting_dispatch('runs.get',jsonb_build_object('id',run_id))->>'status'='COMPLETED','report history retains completion') from report_fixture;
select pg_temp.check_result(not ((public.reporting_dispatch('runs.get',jsonb_build_object('id',run_id))->'report')?|array['sourceProcurementIds','sourceWorkflowIds']),'report does not expose internal access metadata') from report_fixture;
update report_fixture set document=(public.reporting_dispatch('runs.download',jsonb_build_object('id',run_id))->>'document_id')::uuid;
select pg_temp.expect_error(format('select public.document_access(%L,null,%L)',document,'DOWNLOAD'),'42501') from report_fixture;

select set_config('request.jwt.claims',jsonb_build_object('sub',other_auth,'role','authenticated')::text,true) from report_fixture;
select pg_temp.check_result(jsonb_array_length(public.reporting_dispatch('runs.list'))=0,'same-organization managers see only their runs');
select pg_temp.expect_error(format('select public.reporting_dispatch(%L,%L)','runs.download',jsonb_build_object('id',run_id)),'42501') from report_fixture;
reset role;
select pg_temp.check_result((select count(*)=1 from public.document_access_logs l join report_fixture f on f.document=l.document_id),'only authorized export download was audited');
select pg_temp.expect_error(format('update public.report_executions set result=null where id=%L',run_id),'42501') from report_fixture;

update public.users set status='DISABLED' where id=(select owner_user from report_fixture);
select set_config('request.jwt.claims',jsonb_build_object('sub',owner_auth,'role','authenticated')::text,true) from report_fixture;
set local role authenticated;
select pg_temp.expect_error(format('select public.reporting_dispatch(%L,%L)','runs.get',jsonb_build_object('id',run_id)),'42501') from report_fixture;
reset role;
rollback;
