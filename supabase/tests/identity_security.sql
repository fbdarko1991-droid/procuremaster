-- Run on a DISPOSABLE, empty local Supabase database AFTER migrations.
-- psql "$LOCAL_DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/identity_security.sql
-- All fixtures and mutations roll back. Uses real authenticated role + auth.uid().
begin;
create function pg_temp.assert_true(value boolean, message text) returns void language plpgsql as $$ begin
 if value is distinct from true then raise exception 'FAIL: %',message; end if;
end $$;
create function pg_temp.denied(statement text) returns void language plpgsql as $$ begin
 begin execute statement; exception when insufficient_privilege then return; end;
 raise exception 'FAIL: expected insufficient_privilege: %',statement;
end $$;
create function pg_temp.invalid(statement text) returns void language plpgsql as $$ begin
 begin execute statement; exception when invalid_parameter_value then return; end;
 raise exception 'FAIL: expected invalid_parameter_value: %',statement;
end $$;

insert into auth.users(id,email) values
 ('10000000-0000-0000-0000-000000000001','admin@example.test'),
 ('10000000-0000-0000-0000-000000000002','head@example.test'),
 ('10000000-0000-0000-0000-000000000003','disabled@example.test'),
 ('10000000-0000-0000-0000-000000000004','vendor@example.test'),
 ('10000000-0000-0000-0000-000000000005','other@example.test'),
 ('10000000-0000-0000-0000-000000000006','new@example.test');
set local request.jwt.claims='{"sub":"10000000-0000-0000-0000-000000000001","role":"service_role"}';
set local role service_role;
select pg_temp.invalid($q$select public.identity_bootstrap_admin('10000000-0000-0000-0000-000000000099','admin@example.test','Named','Administrator','Test organization')$q$);
select pg_temp.invalid($q$select public.identity_bootstrap_admin('10000000-0000-0000-0000-000000000001','mismatch@example.test','Named','Administrator','Test organization')$q$);
select public.identity_bootstrap_admin('10000000-0000-0000-0000-000000000001','admin@example.test','Named','Administrator','Test organization');
select pg_temp.denied($q$select public.identity_bootstrap_admin('10000000-0000-0000-0000-000000000001','admin@example.test','Named','Administrator','Again')$q$);
reset role;
-- Fixture construction is owner-only. Normal application callers never do this.
insert into public.users(id,organization_id,supabase_auth_id,email,first_name,last_name,status)
select ('20000000-0000-0000-0000-00000000000'||n)::uuid,o.id,('10000000-0000-0000-0000-00000000000'||n)::uuid,
 case n when 2 then 'head@example.test' when 3 then 'disabled@example.test' else 'vendor@example.test' end,
 'Fixture','User',case n when 3 then 'DISABLED'::public.user_status else 'ACTIVE'::public.user_status end
from public.organizations o cross join generate_series(2,4) n;
insert into public.user_roles(organization_id,user_id,role_id)
select r.organization_id,u.id,r.id from public.users u join public.roles r on r.organization_id=u.organization_id
where (u.email='head@example.test' and r.code='DEPARTMENT_HEAD') or (u.email='disabled@example.test' and r.code='PROCUREMENT_MANAGER') or (u.email='vendor@example.test' and r.code='VENDOR');
insert into public.organizations(id,code,name) values('30000000-0000-0000-0000-000000000001','ORG-OTHER','Other organization');
insert into public.users(id,organization_id,supabase_auth_id,email,first_name,last_name,status)
values('20000000-0000-0000-0000-000000000005','30000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000005','other@example.test','Other','User','ACTIVE');
insert into public.roles(id,organization_id,code,name)
values('40000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000001','OTHER','Other');

set local role anon;
select pg_temp.denied('select public.identity_context()');
reset role;
set local role authenticated;
set local request.jwt.claims='{"sub":"10000000-0000-0000-0000-000000000002","role":"authenticated"}';
select pg_temp.assert_true((public.identity_context()->'user'->>'email')='head@example.test','auth.uid resolves own profile');
select pg_temp.assert_true((select count(*)=1 from public.users),'non-admin RLS only own profile');
select pg_temp.denied('select public.identity_list_users(1,25,null,null)');
select pg_temp.denied('select public.identity_list_roles()');
select pg_temp.denied('select public.identity_create_role(''ESCALATED'',''Escalated'',null,array[]::uuid[])');
select pg_temp.denied('insert into public.roles(organization_id,code,name) values(gen_random_uuid(),''BYPASS'',''Bypass'')');
select pg_temp.denied('update public.users set status=''ACTIVE''');
select pg_temp.denied('delete from public.user_roles');
select pg_temp.denied('insert into public.audit_logs default values');
select pg_temp.denied('select identity_private.user_json(''20000000-0000-0000-0000-000000000005'')');
select pg_temp.denied('select public.identity_bootstrap_admin(null,null,null,null,null)');

set local request.jwt.claims='{"sub":"10000000-0000-0000-0000-000000000003","role":"authenticated"}';
select pg_temp.assert_true(public.identity_context() is null,'disabled identity denied');
select pg_temp.assert_true((select count(*)=0 from public.users),'disabled SQL reads isolated');
select pg_temp.denied('select public.identity_list_users(1,25,null,null)');
select pg_temp.denied('select public.identity_record_event(''LOGIN'',''{}'')');
set local request.jwt.claims='{"sub":"10000000-0000-0000-0000-000000000004","role":"authenticated"}';
select pg_temp.assert_true(public.identity_context() is null,'vendor has no internal identity');
select pg_temp.assert_true((select count(*)=0 from public.users),'vendor SQL reads isolated');
select pg_temp.denied('select public.identity_list_roles()');
set local request.jwt.claims='{"sub":"10000000-0000-0000-0000-000000000099","role":"authenticated"}';
select pg_temp.assert_true(public.identity_context() is null,'unprovisioned auth identity denied');

set local request.jwt.claims='{"sub":"10000000-0000-0000-0000-000000000001","role":"authenticated"}';
select pg_temp.assert_true((public.identity_list_users(1,25,'',null)->>'total')::int=4,'admin list scoped to organization');
select pg_temp.assert_true((public.identity_list_users(1,25,'20000000-0000-0000-0000-000000000002',null)->>'total')::int=1 and public.identity_list_users(1,25,'20000000-0000-0000-0000-000000000002',null)->'items'->0->>'id'='20000000-0000-0000-0000-000000000002','UUID search resolves exactly the own-organization target');
select pg_temp.assert_true((public.identity_list_users(1,25,'20000000-0000-0000-0000-000000000005',null)->>'total')::int=0,'UUID search excludes cross-organization target');
select pg_temp.assert_true((select count(*)=4 from public.users),'admin direct SELECT scoped');
select pg_temp.assert_true(jsonb_array_length(public.identity_list_roles())=4,'four business roles');
select pg_temp.denied($q$select public.identity_update_user('20000000-0000-0000-0000-000000000005','Changed','Other',array['40000000-0000-0000-0000-000000000001'::uuid],'ACTIVE')$q$);
select pg_temp.denied($q$select public.identity_disable_user('20000000-0000-0000-0000-000000000005')$q$);
select pg_temp.denied($q$select public.identity_disable_user((public.identity_context()->'user'->>'id')::uuid)$q$);
select pg_temp.denied($q$select public.identity_update_user((public.identity_context()->'user'->>'id')::uuid,'Named','Administrator',array[(public.identity_list_roles()->0->>'id')::uuid],'DISABLED')$q$);
select pg_temp.denied($q$select public.identity_update_role((select id from public.roles where code='PROCUREMENT_MANAGER'),'Changed',null,array[]::uuid[])$q$);
select pg_temp.denied('update public.roles set is_system_role=false');
select pg_temp.denied('delete from public.role_permissions');
-- Successful creates and event writes; never pass provider tokens through audit payloads.
select pg_temp.invalid($q$select public.identity_create_user('10000000-0000-0000-0000-000000000099','new@example.test','New','User',array[(select id from public.roles where code='DEPARTMENT_HEAD')],'ACTIVE')$q$);
select pg_temp.invalid($q$select public.identity_create_user('10000000-0000-0000-0000-000000000006','mismatch@example.test','New','User',array[(select id from public.roles where code='DEPARTMENT_HEAD')],'ACTIVE')$q$);
select public.identity_create_user('10000000-0000-0000-0000-000000000006','new@example.test','New','User',array[(select id from public.roles where code='DEPARTMENT_HEAD')],'ACTIVE');
select public.identity_create_role('CUSTOM_READER','Custom reader','Test',array[(select id from public.permissions where code='identity.users.read')]);
select public.identity_record_event('LOGIN','{"password":"secret","access_token":"secret","nested":{"password":"secret"},"route":"/login","reason_code":"OK"}');
reset role;
select pg_temp.assert_true((select count(*)=1 from public.audit_logs where event_type='CREATE' and entity_type='USER'),'user create audit committed atomically');
select pg_temp.assert_true((select count(*)=1 from public.audit_logs where event_type='CREATE' and entity_type='ROLE'),'role create audit committed atomically');
select pg_temp.assert_true((select event_details='{"route":"/login","reason_code":"OK"}'::jsonb from public.security_events where event_type='LOGIN'),'event payload strips credentials');
select pg_temp.denied('update public.audit_logs set event_type=''TAMPERED''');
select pg_temp.denied('delete from public.audit_logs');
select pg_temp.denied('truncate public.audit_logs');
select pg_temp.denied('delete from public.security_events');
select pg_temp.denied('update public.roles set name=''Changed'' where is_system_role');
-- Failed mutation rolls back both state and audit; emulate audit writer failure.
create function pg_temp.fail_audit() returns trigger language plpgsql as $$ begin raise exception 'Synthetic audit failure'; end $$;
create trigger test_fail_audit before insert on public.audit_logs for each row execute function pg_temp.fail_audit();
set local role authenticated;
do $$ begin
 begin
  perform public.identity_create_role('ROLLBACK_TEST','Rollback',null,array[]::uuid[]);
  raise exception 'FAIL: audit failure did not abort';
 exception when raise_exception then
  if sqlerrm<>'Synthetic audit failure' then raise; end if;
 end;
end $$;
reset role;
select pg_temp.assert_true(not exists(select 1 from public.roles where code='ROLLBACK_TEST'),'audit failure rolls back role');
drop trigger test_fail_audit on public.audit_logs;
-- A delegated user administrator cannot grant privileges it does not possess,
-- and cannot disable the last administrator who also manages roles.
insert into public.roles(id,organization_id,code,name)
select '40000000-0000-0000-0000-000000000002',organization_id,'USER_ADMIN_ONLY','User administrator only'
from public.users where email='head@example.test';
insert into public.role_permissions(organization_id,role_id,permission_id)
select r.organization_id,r.id,p.id from public.roles r cross join public.permissions p
where r.code='USER_ADMIN_ONLY' and p.code='identity.users.manage';
insert into public.user_roles(organization_id,user_id,role_id)
select organization_id,id,'40000000-0000-0000-0000-000000000002' from public.users where email='head@example.test';
set local role authenticated;
set local request.jwt.claims='{"sub":"10000000-0000-0000-0000-000000000002","role":"authenticated"}';
-- users.manage alone can disable a lower-privilege target without users.read.
reset role;
do $$ declare target uuid; begin
 select id into target from public.users where email='new@example.test';
 execute 'set local role authenticated';
 perform pg_temp.assert_true(public.identity_disable_user(target)->>'status'='DISABLED','users.manage-only actor can disable a lower-privilege user');
 execute 'reset role';
end $$;
set local role authenticated;
-- A target PM role contains additional permissions, so assignment is denied.
select pg_temp.denied($q$select public.identity_update_user('20000000-0000-0000-0000-000000000002','Fixture','User',array[(public.identity_context()->'user'->'roles'->0->>'id')::uuid],'DISABLED')$q$);
reset role;
-- Run with owner-resolved IDs so the limited actor does not need roles.read.
do $$ declare admin_id uuid; own_role uuid; pm_role uuid; q text; begin
 select id into admin_id from public.users where email='admin@example.test';
 select id into own_role from public.roles where code='USER_ADMIN_ONLY';
 select id into pm_role from public.roles where code='PROCUREMENT_MANAGER';
 execute 'set local role authenticated';
 perform pg_temp.denied(format('select public.identity_update_user(%L,''Named'',''Administrator'',array[%L::uuid],''DISABLED'')',admin_id,own_role));
 perform pg_temp.denied(format('select public.identity_update_user(%L,''New'',''User'',array[%L::uuid],''ACTIVE'')','20000000-0000-0000-0000-000000000002',pm_role));
 execute 'reset role';
end $$;
-- A delegated role editor can grant only its own permission subset.
insert into public.role_permissions(organization_id,role_id,permission_id)
select r.organization_id,r.id,p.id from public.roles r cross join public.permissions p
where r.code='USER_ADMIN_ONLY' and p.code='identity.roles.manage';
do $$ declare unavailable_permission uuid; begin
 select id into unavailable_permission from public.permissions where code='identity.organization.read';
 execute 'set local role authenticated';
 perform pg_temp.denied(format('select public.identity_create_role(''ESCALATED_ROLE'',''Escalated'',null,array[%L::uuid])',unavailable_permission));
 execute 'reset role';
end $$;
-- Cross-organization composite foreign keys reject even privileged fixture mistakes.
do $$ begin
 begin
  insert into public.user_roles(organization_id,user_id,role_id)
  select organization_id,id,'40000000-0000-0000-0000-000000000001' from public.users where email='admin@example.test';
  raise exception 'FAIL: cross-organization FK accepted';
 exception when foreign_key_violation then null; end;
end $$;
rollback;
