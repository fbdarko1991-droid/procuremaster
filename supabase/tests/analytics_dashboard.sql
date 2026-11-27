-- Rollback-only validation of viewer isolation, cache invalidation and retained snapshots.
begin;
select set_config('request.jwt.claims','{}',true);
create function pg_temp.check_analytics(ok boolean, message text) returns void language plpgsql as $$
begin if ok is distinct from true then raise exception '%',message; end if; end
$$;
create function pg_temp.denied_analytics(statement text) returns void language plpgsql as $$
begin
 begin execute statement; exception when insufficient_privilege then return; end;
 raise exception 'Expected permission denial';
end
$$;
create temp table dashboard_fixture (
 org uuid default gen_random_uuid(), manager_auth uuid default gen_random_uuid(), manager_id uuid default gen_random_uuid(),
 head_auth uuid default gen_random_uuid(), head_id uuid default gen_random_uuid(), active_department uuid default gen_random_uuid(),
 other_department uuid default gen_random_uuid(), request_id uuid default gen_random_uuid()
);
insert into dashboard_fixture default values;
grant all on dashboard_fixture to authenticated,service_role;
insert into auth.users(id,email,encrypted_password)
select x,x||'@analytics-dashboard.test','fixture' from dashboard_fixture f cross join lateral unnest(array[f.manager_auth,f.head_auth]) x;
insert into public.organizations(id,code,name) select org,'KPI-'||org,'Analytics dashboard fixture' from dashboard_fixture;
insert into public.roles(organization_id,code,name,is_system_role)
select org,role_code,role_code,true from dashboard_fixture cross join unnest(array['PROCUREMENT_MANAGER','DEPARTMENT_HEAD','FINANCE_APPROVER']) role_code;
insert into public.role_permissions(organization_id,role_id,permission_id)
select r.organization_id,r.id,p.id from public.roles r join dashboard_fixture f on f.org=r.organization_id
cross join public.permissions p where r.code='PROCUREMENT_MANAGER' and p.code not like 'vendor.%'
on conflict(role_id,permission_id) do nothing;
insert into public.users(id,organization_id,supabase_auth_id,email,first_name,last_name,status)
select actor_id,org,auth_id,auth_id||'@analytics-dashboard.test','Fixture',actor_name,'ACTIVE'
from dashboard_fixture f cross join lateral (values(f.manager_id,f.manager_auth,'Manager'),(f.head_id,f.head_auth,'Head')) actors(actor_id,auth_id,actor_name);
insert into public.user_roles(organization_id,user_id,role_id)
select f.org,case r.code when 'PROCUREMENT_MANAGER' then f.manager_id else f.head_id end,r.id
from dashboard_fixture f join public.roles r on r.organization_id=f.org and r.code in ('PROCUREMENT_MANAGER','DEPARTMENT_HEAD','FINANCE_APPROVER');
insert into public.departments(id,organization_id,code,name,status,department_head_id)
select f.active_department,f.org,'CURRENT','Current department','ACTIVE'::public.department_status,f.head_id from dashboard_fixture f
union all select f.other_department,f.org,'OTHER','Other department','ACTIVE',null from dashboard_fixture f;
select set_config('request.jwt.claims',jsonb_build_object('sub',manager_auth,'role','authenticated')::text,true) from dashboard_fixture;
insert into public.procurement_requests(id,organization_id,department_id,owner_id,title,status,review_status,submitted_at,idempotency_key)
select request_id,org,active_department,manager_id,'Scoped request','SUBMITTED','SUBMITTED',now(),gen_random_uuid()
from dashboard_fixture;

select set_config('request.jwt.claims',jsonb_build_object('sub',head_auth,'role','authenticated')::text,true) from dashboard_fixture;
set local role authenticated;
select pg_temp.check_analytics(public.analytics_dashboard()->>'generatedAt' is null,'a cold GET does not calculate reports');
select pg_temp.denied_analytics('select * from public.dashboard_widget_data');
select pg_temp.denied_analytics(format('select public.analytics_refresh_dashboard(%L)',manager_id)) from dashboard_fixture;
reset role;

select set_config('request.jwt.claims','{"role":"service_role"}',true);
set local role service_role;
select pg_temp.check_analytics((public.analytics_refresh_dashboard(head_id)->>'processed')::boolean,'worker refreshes a permitted actor') from dashboard_fixture;
select pg_temp.check_analytics(not (public.analytics_refresh_dashboard(head_id)->>'processed')::boolean,'duplicate refreshes are throttled') from dashboard_fixture;
select pg_temp.check_analytics((public.analytics_refresh_batch()->>'refreshed')::int=1,'scheduled worker refreshes the other authorized viewer');
reset role;

select pg_temp.check_analytics((select count(*)>0 from public.kpi_snapshots s where s.viewer_user_id=f.head_id),'daily KPI snapshots persist') from dashboard_fixture f;
select pg_temp.check_analytics((select count(*)>0 from public.analytics_snapshots s where s.viewer_user_id=f.head_id),'monthly analytics snapshots persist') from dashboard_fixture f;
select pg_temp.denied_analytics('delete from public.kpi_snapshots');
select pg_temp.denied_analytics('update public.analytics_snapshots set snapshot_data=''{}''');

select set_config('request.jwt.claims',jsonb_build_object('sub',head_auth,'role','authenticated')::text,true) from dashboard_fixture;
set local role authenticated;
select pg_temp.check_analytics(
  exists(select 1 from jsonb_array_elements(public.analytics_dashboard()->'widgets') w where w->>'key'='active_procurement' and w->>'value'='1'),
  'the assigned department head sees scoped cached data'
);
reset role;
select set_config('request.jwt.claims',jsonb_build_object('sub',manager_auth,'role','authenticated')::text,true) from dashboard_fixture;
update public.procurement_requests q set department_id=f.other_department from dashboard_fixture f where q.id=f.request_id;
select pg_temp.check_analytics(analytics_private.can_read_procurement(head_id,request_id),'Finance role still sees the moved procurement in its own scope') from dashboard_fixture;
select set_config('request.jwt.claims',jsonb_build_object('sub',head_auth,'role','authenticated')::text,true) from dashboard_fixture;
set local role authenticated;
select pg_temp.check_analytics(public.analytics_dashboard()->>'generatedAt' is null,'a moved source invalidates the Department Head cache despite its other Finance role');
reset role;
rollback;
