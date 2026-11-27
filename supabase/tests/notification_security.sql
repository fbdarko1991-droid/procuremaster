-- Release 11 notification checks. Fixtures are rolled back.
begin;
create function pg_temp.ok(value boolean,description text) returns void language plpgsql as $$begin
  if value is distinct from true then raise exception 'FAIL: %',description;end if;
end$$;
create function pg_temp.denied(query text) returns void language plpgsql as $$begin
  begin execute query; exception when insufficient_privilege then return; end;
  raise exception 'Expected notification access denial';
end$$;

create temp table nf(
  org uuid default gen_random_uuid(),
  manager uuid default gen_random_uuid(),
  manager_auth uuid default gen_random_uuid(),
  vendor uuid default gen_random_uuid(),
  vendor_auth uuid default gen_random_uuid(),
  unrelated_vendor uuid default gen_random_uuid(),
  unrelated_auth uuid default gen_random_uuid(),
  legacy_id uuid default gen_random_uuid(),
  thread_id uuid,
  manager_notice uuid,
  vendor_notice uuid
);
insert into nf default values;
grant select,update on nf to authenticated;
insert into auth.users(id,email,encrypted_password)
select x,x||'@notices.test','fixture' from nf cross join lateral unnest(array[manager_auth,vendor_auth,unrelated_auth]) x;
insert into public.organizations(id,code,name) select org,'NTF-'||org,'Notification fixtures' from nf;
insert into public.roles(organization_id,code,name,is_system_role)
select org,x,x,true from nf cross join unnest(array['PROCUREMENT_MANAGER','VENDOR']) x;
insert into public.role_permissions(organization_id,role_id,permission_id)
select org,r.id,p.id from nf join public.roles r on r.organization_id=nf.org and r.code='PROCUREMENT_MANAGER'
cross join public.permissions p where p.code not like 'vendor.%'
on conflict(role_id,permission_id) do nothing;
insert into public.users(id,organization_id,supabase_auth_id,email,first_name,last_name,status)
select manager,org,manager_auth,manager_auth||'@notices.test','Procurement','Manager','ACTIVE' from nf;
insert into public.user_roles(organization_id,user_id,role_id)
select org,manager,r.id from nf join public.roles r on r.organization_id=nf.org and r.code='PROCUREMENT_MANAGER';
insert into public.vendors(id,organization_id,legal_name,idempotency_key,status,onboarding_date)
select vendor,org,'Vendor A',gen_random_uuid(),'ACTIVE',current_date from nf union all
select unrelated_vendor,org,'Vendor B',gen_random_uuid(),'ACTIVE',current_date from nf;
insert into public.vendor_contacts(organization_id,vendor_id,role_id,supabase_auth_id,email,first_name,last_name,status)
select org,x.id,r.id,x.auth,x.auth||'@notices.test','Vendor','Contact','ACTIVE'
from nf join public.roles r on r.organization_id=nf.org and r.code='VENDOR'
cross join lateral(values(vendor,vendor_auth),(unrelated_vendor,unrelated_auth)) x(id,auth);

insert into public.procurement_notifications(id,organization_id,recipient_id,title,message,href)
select legacy_id,org,manager,'Approval required','Legacy inbox item','/approvals/'||gen_random_uuid() from nf;
select pg_temp.ok(not has_function_privilege('anon','public.notification_dispatch(text,jsonb)','execute'),'anonymous inbox denied');
select pg_temp.ok(not has_table_privilege('authenticated','public.notifications','select'),'direct metadata access denied');
select pg_temp.ok((select count(*) from public.notification_delivery_logs where notification_id=legacy_id and delivery_status='DELIVERED')=1,'one in-app delivery audit record') from nf;

select set_config('request.jwt.claims',jsonb_build_object('sub',manager_auth,'role','authenticated')::text,true) from nf;
set local role authenticated;
select pg_temp.ok((public.notification_dispatch('count','{}')->>'unread')::int=1,'manager sees own unread count');
select pg_temp.ok((public.notification_dispatch('list','{"eventType":"APPROVAL_REQUIRED","search":"legacy"}')->'items'->0->>'id')::uuid=legacy_id,'legacy inbox ID and typed search preserved') from nf;
select public.notification_dispatch('archive',jsonb_build_object('id',legacy_id)) from nf;
select public.notification_dispatch('archive',jsonb_build_object('id',legacy_id)) from nf;
select pg_temp.ok((public.notification_dispatch('list','{"archived":true}')->>'total')::int=1,'archived history is retained');
select pg_temp.ok((public.notification_dispatch('count','{}')->>'unread')::int=0,'archive also clears unread');
update nf set thread_id=(public.communication_dispatch('threads.create',jsonb_build_object(
  'entityType','VENDOR','entityId',vendor,'title','Vendor discussion','body','Private message text, never an inbox preview','vendorVisible',true,'idempotencyKey',gen_random_uuid()
))->>'id')::uuid;
select pg_temp.ok((public.notification_dispatch('count','{}')->>'unread')::int=0,'no self-notification');

select set_config('request.jwt.claims',jsonb_build_object('sub',vendor_auth,'role','authenticated')::text,true) from nf;
update nf set vendor_notice=(public.notification_dispatch('list','{}')->'items'->0->>'id')::uuid;
select pg_temp.ok((public.notification_dispatch('list','{}')->>'total')::int=1,'related vendor receives the initial message notification');
select pg_temp.ok((public.notification_dispatch('list','{}')->'items'->0->>'href')='/vendor/profile?threadId='||thread_id||'#record-communication','vendor link points directly to the thread') from nf;
select pg_temp.ok(not ((public.notification_dispatch('list','{}')::text) like '%Private message text%'),'notification omits private message content');
select pg_temp.denied(format('select public.notification_dispatch(%L,%L)','read',jsonb_build_object('id',legacy_id))) from nf;
select public.communication_dispatch('messages.send',jsonb_build_object('threadId',thread_id,'body','Vendor reply','idempotencyKey',gen_random_uuid())) from nf;
select pg_temp.ok((public.notification_dispatch('count','{}')->>'unread')::int=1,'vendor reply does not notify vendor contacts');
select pg_temp.ok((public.notification_dispatch('readAll','{}')->>'updated')::int=1,'vendor can mark their own inbox read');

select set_config('request.jwt.claims',jsonb_build_object('sub',unrelated_auth,'role','authenticated')::text,true) from nf;
select pg_temp.ok((public.notification_dispatch('count','{}')->>'unread')::int=0,'unrelated vendor inbox isolated');
select pg_temp.denied(format('select public.notification_dispatch(%L,%L)','archive',jsonb_build_object('id',vendor_notice))) from nf;

select set_config('request.jwt.claims',jsonb_build_object('sub',manager_auth,'role','authenticated')::text,true) from nf;
select pg_temp.ok((public.notification_dispatch('count','{}')->>'unread')::int=1,'manager receives vendor reply');
update nf set manager_notice=(public.notification_dispatch('list','{"category":"MESSAGES"}')->'items'->0->>'id')::uuid;
select pg_temp.ok((public.notification_dispatch('list','{"category":"MESSAGES"}')->'items'->0->>'href')='/vendors/'||vendor||'?threadId='||thread_id||'#record-communication','manager navigates to the originating record') from nf;
select pg_temp.ok((public.notification_dispatch('readAll','{}')->>'updated')::int=1,'bulk read is scoped and tracked');
select pg_temp.ok((public.procurement_dispatch('dashboard','{}')->>'unreadNotifications')::int=0,'legacy dashboard counter remains synchronized');
reset role;
select pg_temp.ok((select count(*) from public.notification_audit_events where notification_id=legacy_id)=3,'one generated, read and archived audit event each') from nf;
-- Existing invitation links use invitation IDs, including for a vendor who
-- still needs to finish onboarding. Recheck the actual recipient and role.
alter table nf add column request_id uuid default gen_random_uuid(),
  add column rfp_id uuid, add column invitation_id uuid, add column other_invitation_id uuid,
  add column invitation_notice_id uuid, add column revoked_role_id uuid default gen_random_uuid();
insert into public.procurement_requests(
  id,organization_id,owner_id,title,description,business_justification,estimated_budget,review_status,status,idempotency_key
)
select request_id,org,manager,'Request','Internal','Justification',100,'APPROVED','UNDER_REVIEW',gen_random_uuid() from nf;
insert into public.procurement_evaluation_criteria(organization_id,request_id,name,weight,position)
select org,request_id,'Price',100,1 from nf;
set local role authenticated;
update nf set rfp_id=(public.procurement_dispatch('rfps.create',jsonb_build_object('procurementRequestId',request_id))->>'id')::uuid;
select public.procurement_dispatch('rfps.save',jsonb_build_object(
  'id',rfp_id,'expectedRevision',1,'title','Notice fixture RFP',
  'submissionDeadline',to_char(now()+interval '1 day','YYYY-MM-DD"T"HH24:MI:SS"Z"'),
  'sections',(select jsonb_agg(s||jsonb_build_object('body','Published content'))
     from jsonb_array_elements(public.procurement_dispatch('rfps.get',jsonb_build_object('id',rfp_id))->'sections') s),
  'criteria',public.procurement_dispatch('rfps.get',jsonb_build_object('id',rfp_id))->'criteria','changeSummary','Publish')
) from nf;
select public.procurement_dispatch('rfps.transition',jsonb_build_object('id',rfp_id,'expectedRevision',2,'action','publish')) from nf;
update nf set invitation_id=(public.vendor_admin_dispatch('rfps.invite',jsonb_build_object('vendorId',vendor,'rfpId',rfp_id))->>'id')::uuid;
update nf set other_invitation_id=(public.vendor_admin_dispatch('rfps.invite',jsonb_build_object('vendorId',unrelated_vendor,'rfpId',rfp_id))->>'id')::uuid;
reset role;
insert into public.procurement_notifications(organization_id,vendor_contact_id,title,message,href,event_type)
select nf.org,c.id,'Mismatched invitation fixture','Another vendor invitation','/vendor/rfps/'||nf.other_invitation_id,'RFP_INVITED'
from nf join public.vendor_contacts c on c.vendor_id=nf.vendor and c.organization_id=nf.org;
update public.vendors set status='INVITED',onboarding_date=null where id=(select vendor from nf);
select set_config('request.jwt.claims',jsonb_build_object('sub',vendor_auth,'role','authenticated')::text,true) from nf;
set local role authenticated;
select pg_temp.ok((public.notification_dispatch('list','{"eventType":"RFP_INVITED"}')->>'total')::int=1,'own invitation remains visible before onboarding, mismatched link hidden');
select pg_temp.ok((public.notification_dispatch('list','{"eventType":"RFP_INVITED"}')->'items'->0->>'href')='/vendor/rfps/'||invitation_id,'invitation ID retained in vendor link') from nf;
update nf set invitation_notice_id=(public.notification_dispatch('list','{"eventType":"RFP_INVITED"}')->'items'->0->>'id')::uuid;
reset role;
insert into public.roles(id,organization_id,code,name,is_system_role)
select revoked_role_id,org,'PORTAL_ONLY','Portal only',false from nf;
insert into public.role_permissions(organization_id,role_id,permission_id)
select org,revoked_role_id,p.id from nf join public.permissions p on p.code='vendor.portal';
update public.vendor_contacts set role_id=(select revoked_role_id from nf) where vendor_id=(select vendor from nf);
set local role authenticated;
select pg_temp.ok((public.notification_dispatch('count','{}')->>'unread')::int=0,'revoked invitations permission is applied to unread count');
select pg_temp.ok((public.notification_dispatch('list','{"eventType":"RFP_INVITED"}')->>'total')::int=0,'revoked invitation permission is applied to list');
select pg_temp.denied(format('select public.notification_dispatch(%L,%L)','read',jsonb_build_object('id',invitation_notice_id))) from nf;
select pg_temp.denied(format('select public.notification_dispatch(%L,%L)','archive',jsonb_build_object('id',invitation_notice_id))) from nf;
reset role;

select set_config('request.jwt.claims',jsonb_build_object('sub',manager_auth,'role','authenticated')::text,true) from nf;
-- Losing access to the underlying vendor thread takes effect in both inbox APIs.
update public.vendors set status='SUSPENDED' where id=(select vendor from nf);
set local role authenticated;
select pg_temp.ok((public.notification_dispatch('list','{}')->>'total')::int=0,'revoked thread drops out of active inbox');
select pg_temp.ok((public.procurement_dispatch('notifications.list','{}')->>'total')::int=0,'legacy inbox applies the same thread visibility');
select pg_temp.denied(format('select public.notification_dispatch(%L,%L)','archive',jsonb_build_object('id',manager_notice))) from nf;
reset role;
rollback;
