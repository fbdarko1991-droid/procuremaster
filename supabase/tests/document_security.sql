-- Run as database owner after both migrations. Safe on seeded installations:
-- fixtures use fresh UUIDs; no bootstrap, existing account edits, or committed data.
begin;
create function pg_temp.ok(v boolean,m text) returns void language plpgsql as $$ begin if v is distinct from true then raise exception 'FAIL: %',m; end if; end $$;
create function pg_temp.denied(q text) returns void language plpgsql as $$ begin begin execute q; exception when insufficient_privilege then return; end; raise exception 'FAIL expected denied: %',q; end $$;
create function pg_temp.invalid(q text) returns void language plpgsql as $$ begin begin execute q; exception when invalid_parameter_value then return; end; raise exception 'FAIL expected invalid: %',q; end $$;
select pg_temp.ok(not has_function_privilege('authenticated','public.document_validate_upload(uuid,text)','execute'),'validation is server-only');
select pg_temp.ok(not has_table_privilege('authenticated','public.document_versions','insert'),'direct version insertion denied');
select pg_temp.ok(not has_table_privilege('authenticated','public.document_access_logs','select'),'access log privacy');
create temp table fixture(org uuid,other_org uuid,actor uuid,auth_id uuid,outsider uuid,outsider_auth uuid,reservation uuid,doc uuid,version uuid);
insert into fixture values(gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),null,null,null);
insert into auth.users(id,email) select auth_id,auth_id||'@document.test' from fixture union all select outsider_auth,outsider_auth||'@document.test' from fixture;
insert into public.organizations(id,code,name) select org,'TEST-'||org,'Document test' from fixture union all select other_org,'TEST-'||other_org,'Other document test' from fixture;
-- Grant before adding users, respecting immutable system-grant rules.
insert into public.roles(organization_id,code,name,is_system_role) select org,'PROCUREMENT_MANAGER','Procurement Manager',true from fixture;
insert into public.role_permissions(organization_id,role_id,permission_id) select f.org,r.id,p.id from fixture f join public.roles r on r.organization_id=f.org cross join public.permissions p where p.module='documents';
-- The outsider has equivalent document capabilities in a different organization:
-- cross-organization denial must not be explained by missing permissions.
insert into public.roles(organization_id,code,name,is_system_role) select other_org,'DOCUMENT_TEST','Document test role',false from fixture;
insert into public.role_permissions(organization_id,role_id,permission_id) select f.other_org,r.id,p.id from fixture f join public.roles r on r.organization_id=f.other_org cross join public.permissions p where p.code in ('documents.read','documents.upload','documents.download','documents.version');
insert into public.users(id,organization_id,supabase_auth_id,email,first_name,last_name,status) select actor,org,auth_id,auth_id||'@document.test','Test','Actor','ACTIVE'::public.user_status from fixture union all select outsider,other_org,outsider_auth,outsider_auth||'@document.test','Other','Actor','ACTIVE'::public.user_status from fixture;
insert into public.user_roles(organization_id,user_id,role_id) select f.org,f.actor,r.id from fixture f join public.roles r on r.organization_id=f.org;
alter table fixture add column expired_reservation uuid;
insert into public.user_roles(organization_id,user_id,role_id) select f.other_org,f.outsider,r.id from fixture f join public.roles r on r.organization_id=f.other_org;
grant select,update on fixture to authenticated;
select set_config('request.jwt.claims',jsonb_build_object('sub',auth_id,'role','authenticated')::text,true) from fixture;
set local role authenticated;
select pg_temp.denied('select * from public.documents');
select pg_temp.denied('select * from public.document_versions');
select pg_temp.invalid($q$select public.document_reserve_upload('../unsafe.pdf','application/pdf',10)$q$);
select pg_temp.invalid($q$select public.document_reserve_upload('bad.pdf','image/png',10)$q$);
select pg_temp.invalid($q$select public.document_reserve_upload('large.pdf','application/pdf',52428801)$q$);
select pg_temp.denied($q$select public.document_reserve_upload('x.pdf','application/pdf',10,gen_random_uuid())$q$);
update fixture set reservation=(public.document_reserve_upload('safe.pdf','application/pdf',10)->>'id')::uuid;
update fixture set doc=(public.document_upload_reservation(reservation)->>'document_id')::uuid;
select pg_temp.ok((public.document_list()->>'total')::integer=0,'quarantine is invisible');
select pg_temp.denied(format('select public.document_complete_upload(%L)',reservation)) from fixture;
select pg_temp.denied(format('select public.document_validate_upload(%L,%L)',reservation,repeat('a',64))) from fixture;
select pg_temp.denied(format($q$insert into storage.objects(bucket_id,name) values('attachments',%L)$q$,public.document_upload_reservation(reservation)->>'storage_path')) from fixture;
reset role;
-- Storage metadata fixture represents completed direct transfer. Bytes/signature
-- validation is tested in the server binary-validator suite, not faked by SQL.
insert into storage.objects(bucket_id,name,metadata) select 'attachments',r.storage_path,jsonb_build_object('size',10,'mimetype','application/pdf') from fixture f join public.document_upload_reservations r on r.id=f.reservation;
select set_config('request.jwt.claims','{"role":"service_role"}',true);
select public.document_validate_upload(reservation,repeat('a',64)) from fixture;
select set_config('request.jwt.claims',jsonb_build_object('sub',auth_id,'role','authenticated')::text,true) from fixture;
set local role authenticated;
select public.document_complete_upload(reservation) from fixture;
select pg_temp.ok(public.document_upload_reservation(reservation)->>'status'='COMPLETED','completed reservation remains available for retry') from fixture;
select public.document_complete_upload(reservation) from fixture;
select pg_temp.ok(jsonb_array_length(public.document_versions_list(doc))=1,'completion retry is idempotent') from fixture;
select pg_temp.ok(not (public.document_versions_list(doc)->0 ? 'storage_path'),'history hides paths') from fixture;
update fixture set version=(public.document_access(doc,null,'VIEW')->>'id')::uuid;
select pg_temp.ok((select count(*) from storage.objects where bucket_id='attachments' and split_part(name,'/',2)=(select doc::text from fixture))=0,'published object direct read denied');
select pg_temp.denied(format('select public.document_cancel_upload(%L)',reservation)) from fixture;
reset role;
select pg_temp.ok((select d.storage_path=v.storage_path and d.storage_bucket=v.storage_bucket from public.documents d join public.document_versions v on v.document_id=d.id and v.version_number=d.version_number where d.id=(select doc from fixture)),'latest pointer agrees with version');
select pg_temp.ok(not exists(select 1 from pg_policies where schemaname='storage' and tablename='objects' and policyname='document_objects_read'),'no permissive attachment read policy');
select pg_temp.ok(to_regprocedure('document_private.can_read_object(text,text)') is null,'no client storage authorization helper');
-- Completed retries must remain possible after original transfer expiry.
update public.document_upload_reservations set expires_at=now()-interval '1 second' where id=(select reservation from fixture);
set local role authenticated;
select pg_temp.ok(public.document_upload_reservation(reservation)->>'status'='COMPLETED','completed reservation ignores transfer expiry') from fixture;
select public.document_complete_upload(reservation) from fixture;
reset role;
select pg_temp.denied('update public.document_versions set sha256=repeat(''b'',64)');
select pg_temp.denied('delete from public.document_access_logs');
select pg_temp.ok((select count(*) from public.document_versions where document_id=(select doc from fixture))=1,'only one version persisted');
select pg_temp.ok((select count(*) from public.audit_logs where entity_id=(select doc from fixture) and event_type='DOCUMENT_UPLOAD')=1,'exactly one atomic audit');
-- Expired transfer metadata remains available for owner cancellation/recovery.
set local role authenticated;
update fixture set expired_reservation=(public.document_reserve_upload('expired.pdf','application/pdf',10)->>'id')::uuid;
reset role;
update public.document_upload_reservations set expires_at=now()-interval '1 second' where id=(select expired_reservation from fixture);
set local role authenticated;
select pg_temp.ok(public.document_upload_reservation(expired_reservation)->>'status'='PENDING','expired pending reservation can be inspected') from fixture;
select pg_temp.denied(format('select public.document_complete_upload(%L)',expired_reservation)) from fixture;
select public.document_cancel_upload(expired_reservation) from fixture;
select pg_temp.denied(format('select public.document_upload_reservation(%L)',expired_reservation)) from fixture;
reset role;
select set_config('request.jwt.claims',jsonb_build_object('sub',outsider_auth,'role','authenticated')::text,true) from fixture;
set local role authenticated;
select pg_temp.denied(format('select public.document_access(%L,%L)',doc,version)) from fixture;
select pg_temp.denied(format('select public.document_upload_reservation(%L)',reservation)) from fixture;
select pg_temp.ok((public.document_list()->>'total')::integer=0,'authorized outsider has empty own organization library');
select pg_temp.denied(format('select public.document_reserve_upload(''cross-org.pdf'',''application/pdf'',10,%L)',doc)) from fixture;
select pg_temp.ok((select count(*) from storage.objects where bucket_id='attachments' and split_part(name,'/',2)=(select doc::text from fixture))=0,'outsider cannot read objects');
reset role;
update public.users set status='DISABLED' where id=(select actor from fixture);
select set_config('request.jwt.claims',jsonb_build_object('sub',auth_id,'role','authenticated')::text,true) from fixture;
set local role authenticated;
select pg_temp.denied('select public.document_list()');
select pg_temp.denied(format('select public.document_access(%L)',doc)) from fixture;
select pg_temp.ok((select count(*) from storage.objects where bucket_id='attachments' and split_part(name,'/',2)=(select doc::text from fixture))=0,'disabled identity cannot read objects');
reset role;
rollback;
