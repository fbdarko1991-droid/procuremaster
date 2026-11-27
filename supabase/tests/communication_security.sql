-- Release 11 communication checks. All fixtures are rolled back.
begin;
create function pg_temp.ok(v boolean,m text) returns void language plpgsql as $$begin if v is distinct from true then raise exception 'FAIL: %',m;end if;end$$;
create function pg_temp.denied(q text) returns void language plpgsql as $$begin begin execute q;exception when insufficient_privilege then return;end;raise exception 'FAIL: expected denied';end$$;
create function pg_temp.conflict(q text) returns void language plpgsql as $$begin begin execute q;exception when sqlstate 'PT409' then return;end;raise exception 'FAIL: expected conflict';end$$;
select pg_temp.ok(not has_function_privilege('anon','public.communication_dispatch(text,jsonb)','execute'),'anonymous dispatch denied');
select pg_temp.ok(not has_table_privilege('authenticated','public.messages','select'),'no direct messages');

create temp table cf(org uuid,other_org uuid,pm uuid,pm_auth uuid,v_auth uuid,peer_auth uuid,foreign_auth uuid,fin uuid,fin_auth uuid,
 vendor uuid,peer uuid,outsider uuid,internal_id uuid,shared_id uuid,opening_id uuid,reply_id uuid,key uuid,request uuid);
insert into cf select gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),
 gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),null,null,null,null,gen_random_uuid(),gen_random_uuid();
alter table cf add column shared_participant_id uuid, add column rfp uuid default gen_random_uuid(),
 add column rfp_package uuid default gen_random_uuid(), add column rfp_version uuid default gen_random_uuid(),
 add column approval uuid default gen_random_uuid(), add column department uuid default gen_random_uuid(), add column rfp_thread uuid;
grant select,update on cf to authenticated;
insert into auth.users(id,email,encrypted_password)
 select x,x||'@communication.test','fixture' from cf cross join lateral unnest(array[pm_auth,v_auth,peer_auth,foreign_auth,fin_auth]) x;
insert into public.organizations(id,code,name) select x,'CM-'||x,'Messaging fixture' from cf cross join lateral unnest(array[org,other_org]) x;
insert into public.roles(organization_id,code,name,is_system_role)
 select org,x,x,true from cf cross join unnest(array['PROCUREMENT_MANAGER','VENDOR','FINANCE_APPROVER']) x
 union all select other_org,'VENDOR','VENDOR',true from cf;
insert into public.role_permissions(organization_id,role_id,permission_id)
 select r.organization_id,r.id,p.id from cf join public.roles r on r.organization_id=cf.org
 join public.permissions p on (r.code='PROCUREMENT_MANAGER' and p.code not like 'vendor.%') or (r.code='FINANCE_APPROVER' and p.code='vendors.read')
 on conflict(role_id,permission_id) do nothing;
insert into public.users(id,organization_id,supabase_auth_id,email,first_name,last_name,status)
 select pm,org,pm_auth,pm_auth||'@communication.test','Procurement','Manager','ACTIVE' from cf union all
 select fin,org,fin_auth,fin_auth||'@communication.test','Finance','Approver','ACTIVE'::public.user_status from cf;
insert into public.user_roles(organization_id,user_id,role_id)
 select cf.org,case r.code when 'PROCUREMENT_MANAGER' then pm else fin end,r.id
 from cf join public.roles r on r.organization_id=cf.org and r.code in ('PROCUREMENT_MANAGER','FINANCE_APPROVER');
insert into public.vendors(id,organization_id,legal_name,idempotency_key,status,onboarding_date)
 select vendor,org,'Vendor A',gen_random_uuid(),'ACTIVE',current_date from cf union all
 select peer,org,'Vendor B',gen_random_uuid(),'ACTIVE',current_date from cf union all
 select outsider,other_org,'Vendor C',gen_random_uuid(),'ACTIVE',current_date from cf;
insert into public.vendor_contacts(organization_id,vendor_id,role_id,supabase_auth_id,email,first_name,last_name,status)
 select r.organization_id,x.vendor_id,r.id,x.auth_id,x.auth_id||'@communication.test','Vendor','Contact','ACTIVE'
 from cf cross join lateral(values(org,vendor,v_auth),(org,peer,peer_auth),(other_org,outsider,foreign_auth)) x(org_id,vendor_id,auth_id)
 join public.roles r on r.organization_id=x.org_id and r.code='VENDOR';

select set_config('request.jwt.claims',jsonb_build_object('sub',pm_auth,'role','authenticated')::text,true) from cf;
insert into public.procurement_requests(id,organization_id,owner_id,title,description,business_justification,review_status,status,idempotency_key)
 select request,org,pm,'Request fixture','Internal','Justification','APPROVED','UNDER_REVIEW',gen_random_uuid() from cf;
insert into public.procurement_events(organization_id,request_id,actor_id,type,description)
 select org,request,pm,'FIXTURE_EVENT','Existing history' from cf;
insert into public.rfps(id,organization_id,procurement_request_id,title,status)
 select rfp,org,request,'Shared RFP','PUBLISHED' from cf;
insert into public.rfp_versions(id,organization_id,rfp_id,version_number,title,content,generated_by_ai,change_summary,author_id)
 select rfp_version,org,rfp,1,'Shared RFP','{}',false,'Package published',pm from cf;
insert into public.rfp_published_packages(id,organization_id,rfp_id,rfp_version_id,version_number,title,sections,criteria)
 select rfp_package,org,rfp,rfp_version,1,'Shared RFP','[]','[]' from cf;
update public.rfps f set published_package_id=cf.rfp_package from cf where f.id=cf.rfp;
insert into public.vendor_invitations(organization_id,rfp_id,vendor_id,invited_by)
 select org,rfp,v,pm from cf cross join lateral unnest(array[vendor,peer]) v;
insert into public.departments(id,organization_id,code,name,department_head_id)
 select department,org,'CM-APPROVAL','Communications approval fixture',pm from cf;
insert into public.workflow_instances(id,organization_id,workflow_definition_id,entity_id,rfp_id,department_id,attempt_number,
 department_head_id,finance_approver_id,started_by_user_id,idempotency_key)
 select approval,org,w.id,request,rfp,department,1,pm,fin,pm,gen_random_uuid()
 from cf join public.workflow_definitions w on w.organization_id=cf.org and w.workflow_type='PROCUREMENT_APPROVAL';
set local role authenticated;
select pg_temp.ok((public.communication_dispatch('activity.list',jsonb_build_object('entityType','PROCUREMENT_REQUEST','entityId',request))->'items'->0->>'description')='Existing history','existing activity projected') from cf;
select pg_temp.ok(not (public.communication_dispatch('threads.list',jsonb_build_object('entityType','RFP','entityId',rfp))->>'canCreateVendor')::boolean,'ambiguous RFP never picks an arbitrary vendor') from cf;
select pg_temp.ok(exists(select 1 from jsonb_array_elements(public.communication_dispatch('threads.list',jsonb_build_object('entityType','APPROVAL','entityId',approval))->'eligibleRecipients') x where (x->>'id')::uuid=fin),'approval parent includes assigned finance participant') from cf;
select pg_temp.denied(format('select public.communication_dispatch(%L,%L)','threads.create',jsonb_build_object('entityType','APPROVAL','entityId',approval,'title','External approval','body','Forbidden','vendorVisible',true,'idempotencyKey',gen_random_uuid()))) from cf;
update cf set internal_id=(public.communication_dispatch('threads.create',jsonb_build_object('entityType','VENDOR','entityId',vendor,'title','Internal','body','Internal evidence','vendorVisible',false,'idempotencyKey',gen_random_uuid()))->>'id')::uuid;
with result as (select public.communication_dispatch('threads.create',jsonb_build_object('entityType','VENDOR','entityId',vendor,'title','Shared','body','Opening note','vendorVisible',true,'idempotencyKey',key)) x from cf)
update cf set shared_id=(x->>'id')::uuid,opening_id=(x->>'messageId')::uuid from result;
select pg_temp.ok((public.communication_dispatch('threads.create',jsonb_build_object('entityType','VENDOR','entityId',vendor,'title','Shared','body','Opening note','vendorVisible',true,'idempotencyKey',key))->>'id')::uuid=shared_id,'creation retry returns same thread') from cf;
select pg_temp.conflict(format('select public.communication_dispatch(%L,%L)','threads.create',jsonb_build_object('entityType','VENDOR','entityId',vendor,'title','Changed','body','Opening note','vendorVisible',true,'idempotencyKey',key))) from cf;
select pg_temp.ok(jsonb_array_length(public.communication_dispatch('threads.list',jsonb_build_object('entityType','VENDOR','entityId',vendor))->'items')=2,'manager sees both audiences') from cf;
select pg_temp.ok(exists(select 1 from jsonb_array_elements(public.communication_dispatch('threads.list',jsonb_build_object('entityType','VENDOR','entityId',vendor))->'eligibleRecipients') x where (x->>'id')::uuid=fin),'eligible recipients can read parent') from cf;
select pg_temp.denied(format('select public.communication_dispatch(%L,%L)','threads.create',jsonb_build_object('entityType','VENDOR','entityId',vendor,'title','Invalid recipient','body','Forbidden','vendorVisible',false,'idempotencyKey',gen_random_uuid(),'recipientIds',jsonb_build_array(gen_random_uuid())))) from cf;

select set_config('request.jwt.claims',jsonb_build_object('sub',v_auth,'role','authenticated')::text,true) from cf;
select pg_temp.ok(jsonb_array_length(public.communication_dispatch('threads.list',jsonb_build_object('entityType','VENDOR','entityId',vendor))->'items')=1,'vendor sees only its shared audience') from cf;
update cf set rfp_thread=(public.communication_dispatch('threads.create',jsonb_build_object('entityType','RFP','entityId',rfp,'title','Vendor A RFP question','body','Question about public package','vendorVisible',true,'idempotencyKey',gen_random_uuid()))->>'id')::uuid;
select pg_temp.denied(format('select public.communication_dispatch(%L,%L)','threads.list',jsonb_build_object('entityType','APPROVAL','entityId',approval))) from cf;
select pg_temp.denied(format('select public.communication_dispatch(%L,%L)','messages.list',jsonb_build_object('threadId',internal_id))) from cf;
select pg_temp.denied(format('select public.communication_dispatch(%L,%L)','messages.edit',jsonb_build_object('threadId',shared_id,'messageId',opening_id,'body','Forged edit','expectedRevision',1))) from cf;
select pg_temp.ok((public.communication_dispatch('messages.read',jsonb_build_object('threadId',shared_id,'messageIds',jsonb_build_array(opening_id)))->>'ok')::boolean,'recipient read recorded') from cf;
select pg_temp.ok(public.communication_dispatch('messages.list',jsonb_build_object('threadId',shared_id))->'items'->0->>'readAt' is not null,'read receipt shown only to its reader') from cf;
select pg_temp.ok(public.communication_dispatch('messages.list',jsonb_build_object('threadId',shared_id))->'items'->0->>'recipientReadAt' is null,'incoming message does not show other recipients’ read timestamps') from cf;
select set_config('request.jwt.claims',jsonb_build_object('sub',pm_auth,'role','authenticated')::text,true) from cf;
select pg_temp.ok(public.communication_dispatch('messages.list',jsonb_build_object('threadId',shared_id))->'items'->0->>'recipientReadAt' is not null,'sender sees first recipient read time') from cf;
select set_config('request.jwt.claims',jsonb_build_object('sub',v_auth,'role','authenticated')::text,true) from cf;
update cf set reply_id=(public.communication_dispatch('messages.send',jsonb_build_object('threadId',shared_id,'body','Vendor reply','idempotencyKey',gen_random_uuid()))->>'id')::uuid;
select public.communication_dispatch('messages.edit',jsonb_build_object('threadId',shared_id,'messageId',reply_id,'body','Corrected reply','expectedRevision',1)) from cf;
select pg_temp.conflict(format('select public.communication_dispatch(%L,%L)','messages.edit',jsonb_build_object('threadId',shared_id,'messageId',reply_id,'body','Stale edit','expectedRevision',1))) from cf;
select pg_temp.ok((public.communication_dispatch('messages.list',jsonb_build_object('threadId',shared_id,'limit',1))->>'hasMore')::boolean,'keyset pagination reports next page') from cf;
select pg_temp.ok((public.communication_dispatch('messages.list',jsonb_build_object('threadId',shared_id,'before',public.communication_dispatch('messages.list',jsonb_build_object('threadId',shared_id,'limit',1))->>'nextCursor'))->'items'->0->>'id')::uuid=opening_id,'keyset pagination retains preceding message') from cf;
select pg_temp.denied(format('select public.communication_dispatch(%L,%L)','threads.create',jsonb_build_object('entityType','VENDOR','entityId',vendor,'title','Hidden','body','No internal vendor threads','vendorVisible',false,'idempotencyKey',gen_random_uuid()))) from cf;

select set_config('request.jwt.claims',jsonb_build_object('sub',peer_auth,'role','authenticated')::text,true) from cf;
select pg_temp.ok(jsonb_array_length(public.communication_dispatch('threads.list',jsonb_build_object('entityType','RFP','entityId',rfp))->'items')=0,'shared RFP does not share threads across invitees') from cf;
select pg_temp.denied(format('select public.communication_dispatch(%L,%L)','messages.list',jsonb_build_object('threadId',rfp_thread))) from cf;
select pg_temp.denied(format('select public.communication_dispatch(%L,%L)','messages.list',jsonb_build_object('threadId',shared_id))) from cf;
select set_config('request.jwt.claims',jsonb_build_object('sub',foreign_auth,'role','authenticated')::text,true) from cf;
select pg_temp.denied(format('select public.communication_dispatch(%L,%L)','messages.list',jsonb_build_object('threadId',shared_id))) from cf;
select set_config('request.jwt.claims',jsonb_build_object('sub',pm_auth,'role','authenticated')::text,true) from cf;
update cf set shared_participant_id=(public.communication_dispatch('threads.create',jsonb_build_object('entityType','VENDOR','entityId',vendor,'title','With Finance','body','Assigned to the participant','vendorVisible',false,'idempotencyKey',gen_random_uuid(),'recipientIds',jsonb_build_array(fin)))->>'id')::uuid;
select set_config('request.jwt.claims',jsonb_build_object('sub',fin_auth,'role','authenticated')::text,true) from cf;
select pg_temp.denied(format('select public.communication_dispatch(%L,%L)','messages.list',jsonb_build_object('threadId',internal_id))) from cf;
select pg_temp.ok(public.communication_dispatch('messages.list',jsonb_build_object('threadId',shared_participant_id))->'items'->0->>'body'='Assigned to the participant','authorized internal participant can read') from cf;
select pg_temp.denied(format('select public.communication_dispatch(%L,%L)','messages.list',jsonb_build_object('threadId',shared_id))) from cf;

reset role;
select pg_temp.ok((select old_body='Vendor reply' from public.message_edits where message_id=cf.reply_id),'edit audit retains previous body') from cf;
update public.vendor_contacts set status='DISABLED' where supabase_auth_id=(select v_auth from cf);
set local role authenticated;
select set_config('request.jwt.claims',jsonb_build_object('sub',v_auth,'role','authenticated')::text,true) from cf;
select pg_temp.denied(format('select public.communication_dispatch(%L,%L)','messages.send',jsonb_build_object('threadId',shared_id,'body','Revoked','idempotencyKey',gen_random_uuid()))) from cf;
reset role;
rollback;
