-- Synthetic local attachment workflow. All records and object metadata roll back.
begin;
create function pg_temp.check_result(value boolean, message text) returns void language plpgsql as $$
begin
  if value is distinct from true then raise exception '%',message; end if;
end
$$;
create function pg_temp.denied(statement text) returns void language plpgsql as $$
begin
  begin execute statement; exception when insufficient_privilege then return; end;
  raise exception 'Expected permission denial';
end
$$;

create temp table attachment_fixture (
  org uuid default gen_random_uuid(), pm uuid default gen_random_uuid(),
  pm_auth uuid default gen_random_uuid(), other_pm uuid default gen_random_uuid(),
  other_pm_auth uuid default gen_random_uuid(), vendor_auth uuid default gen_random_uuid(),
  other_auth uuid default gen_random_uuid(), vendor uuid default gen_random_uuid(),
  other_vendor uuid default gen_random_uuid(), thread uuid, message uuid, reply uuid,
  private_thread uuid, private_message uuid, reservation uuid, document uuid, pending uuid
);
insert into attachment_fixture default values;
grant all on attachment_fixture to authenticated,service_role;
insert into auth.users(id,email,encrypted_password)
select x,x||'@thread-attachment.test','rollback-only' from attachment_fixture f
cross join lateral unnest(array[f.pm_auth,f.other_pm_auth,f.vendor_auth,f.other_auth]) x;
insert into public.organizations(id,code,name) select org,'ATT-'||org,'Attachment fixture' from attachment_fixture;
insert into public.roles(organization_id,code,name,is_system_role)
select org,x,x,true from attachment_fixture cross join unnest(array['PROCUREMENT_MANAGER','VENDOR']) x;
insert into public.role_permissions(organization_id,role_id,permission_id)
select r.organization_id,r.id,p.id from public.roles r join attachment_fixture f on f.org=r.organization_id
cross join public.permissions p where r.code='PROCUREMENT_MANAGER' and p.code not like 'vendor.%'
on conflict(role_id,permission_id) do nothing;
insert into public.users(id,organization_id,supabase_auth_id,email,first_name,last_name,status)
select x.uid,f.org,x.auth,x.auth||'@thread-attachment.test','Fixture','Manager','ACTIVE'
from attachment_fixture f cross join lateral (values(f.pm,f.pm_auth),(f.other_pm,f.other_pm_auth)) x(uid,auth);
insert into public.user_roles(organization_id,user_id,role_id)
select f.org,manager,r.id from attachment_fixture f
join public.roles r on r.organization_id=f.org and r.code='PROCUREMENT_MANAGER'
cross join lateral unnest(array[f.pm,f.other_pm]) manager;
insert into public.vendors(id,organization_id,legal_name,idempotency_key,status,onboarding_date)
select x,f.org,x::text,gen_random_uuid(),'ACTIVE',current_date from attachment_fixture f cross join lateral unnest(array[f.vendor,f.other_vendor]) x;
insert into public.vendor_contacts(organization_id,vendor_id,role_id,supabase_auth_id,email,first_name,last_name,status)
select f.org,x.company,r.id,x.auth,x.auth||'@thread-attachment.test','Fixture','Contact','ACTIVE'
from attachment_fixture f join public.roles r on r.organization_id=f.org and r.code='VENDOR'
cross join lateral (values(f.vendor,f.vendor_auth),(f.other_vendor,f.other_auth)) x(company,auth);

select set_config('request.jwt.claims',jsonb_build_object('sub',pm_auth,'role','authenticated')::text,true) from attachment_fixture;
set local role authenticated;
do $$
declare f attachment_fixture; result jsonb;
begin
  select * into f from attachment_fixture;
  result:=public.communication_dispatch('threads.create',jsonb_build_object(
    'entityType','VENDOR','entityId',f.vendor,'title','Terms','vendorVisible',true,'body','Current terms','idempotencyKey',gen_random_uuid()));
  update attachment_fixture set thread=(result->>'id')::uuid,message=(result->>'messageId')::uuid;
  result:=public.communication_dispatch('threads.create',jsonb_build_object(
    'entityType','VENDOR','entityId',f.vendor,'title','Internal terms','vendorVisible',false,'body','Internal note','idempotencyKey',gen_random_uuid()));
  update attachment_fixture set private_thread=(result->>'id')::uuid,private_message=(result->>'messageId')::uuid;
end
$$;
update attachment_fixture set reservation=(public.communication_attachment_reserve(thread,message,'Terms.pdf','application/pdf',39)->>'id')::uuid;
select pg_temp.denied(format('select public.communication_attachment_reservation(%L,%L,%L)',private_thread,private_message,reservation)) from attachment_fixture;
select pg_temp.denied(format('select public.communication_attachment_complete(%L,%L,%L)',thread,message,reservation)) from attachment_fixture;
select pg_temp.denied(format('select public.communication_attachment_validate(%L,%L)',reservation,repeat('a',64))) from attachment_fixture;
reset role;

insert into storage.objects(bucket_id,name,metadata)
select r.storage_bucket,r.storage_path,jsonb_build_object('size',39,'mimetype','application/pdf')
from public.document_upload_reservations r join attachment_fixture f on f.reservation=r.id;
select set_config('request.jwt.claims','{"role":"service_role"}',true);
set local role service_role;
select pg_temp.denied(format('select public.document_validate_upload(%L,%L)',reservation,repeat('a',64))) from attachment_fixture;
select public.communication_attachment_validate(reservation,repeat('a',64)) from attachment_fixture;
reset role;

select set_config('request.jwt.claims',jsonb_build_object('sub',pm_auth,'role','authenticated')::text,true) from attachment_fixture;
set local role authenticated;
update attachment_fixture set document=(public.communication_attachment_complete(thread,message,reservation)->>'id')::uuid;
select pg_temp.check_result((public.communication_attachment_complete(thread,message,reservation)->>'id')::uuid=document,'completion retry returns the original file') from attachment_fixture;
select pg_temp.check_result((public.communication_dispatch('messages.list',jsonb_build_object('threadId',thread))->'items'->0->'attachments'->0->>'id')::uuid=document,'attachment appears on its original message') from attachment_fixture;
select pg_temp.denied(format('select public.communication_attachment_access(%L,%L,%L,%L)',private_thread,private_message,document,'DOWNLOAD')) from attachment_fixture;
select pg_temp.denied(format('select public.communication_attachment_cancel(%L,%L,%L)',thread,message,reservation)) from attachment_fixture;
select pg_temp.check_result(
  exists(select 1 from jsonb_array_elements(public.communication_global_activity()->'items') event
         where event->>'href' like '%threadId='||private_thread::text||'%'),
  'global feed links to the active caller''s private conversation'
) from attachment_fixture;

select set_config('request.jwt.claims',jsonb_build_object('sub',other_pm_auth,'role','authenticated')::text,true) from attachment_fixture;
select pg_temp.check_result(
  not exists(select 1 from jsonb_array_elements(public.communication_global_activity()->'items') event
         where event->>'href' like '%threadId='||private_thread::text||'%'),
  'another manager with record access cannot see a nonparticipant thread in the global feed'
) from attachment_fixture;
select pg_temp.denied(format('select public.communication_attachment_access(%L,%L,%L,%L)',private_thread,private_message,document,'DOWNLOAD')) from attachment_fixture;

select set_config('request.jwt.claims',jsonb_build_object('sub',vendor_auth,'role','authenticated')::text,true) from attachment_fixture;
select pg_temp.check_result(public.communication_attachment_access(thread,message,document,'DOWNLOAD')->>'file_name'='Terms.pdf','associated vendor may download the attachment') from attachment_fixture;
select pg_temp.denied('select public.communication_global_activity()');
select pg_temp.denied(format('select public.communication_attachment_reserve(%L,%L,%L,%L,39)',thread,message,'Forged.pdf','application/pdf')) from attachment_fixture;
update attachment_fixture set reply=(public.communication_dispatch('messages.send',jsonb_build_object('threadId',thread,'body','Vendor response','idempotencyKey',gen_random_uuid()))->>'id')::uuid;
update attachment_fixture set pending=(public.communication_attachment_reserve(thread,reply,'Vendor.pdf','application/pdf',39)->>'id')::uuid;
select public.communication_attachment_cancel(thread,reply,pending) from attachment_fixture;
select pg_temp.denied(format('select public.communication_attachment_reservation(%L,%L,%L)',thread,reply,pending)) from attachment_fixture;

select set_config('request.jwt.claims',jsonb_build_object('sub',other_auth,'role','authenticated')::text,true) from attachment_fixture;
select pg_temp.denied(format('select public.communication_attachment_access(%L,%L,%L,%L)',thread,message,document,'DOWNLOAD')) from attachment_fixture;
reset role;
select pg_temp.check_result(
  (select count(*)=1 from public.document_access_logs l join attachment_fixture f on f.document=l.document_id),
  'download is audited once against the actual vendor contact'
);
rollback;
