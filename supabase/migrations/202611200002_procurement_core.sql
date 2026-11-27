-- Release 4. Additive procurement/RFP security boundary; no client table grants.
begin;
alter type public.audit_entity_type add value if not exists 'PROCUREMENT_REQUEST';
alter type public.audit_entity_type add value if not exists 'RFP';
alter type public.audit_entity_type add value if not exists 'DEPARTMENT';
commit;
begin;
create schema procurement_private;
revoke all on schema procurement_private from public,anon,authenticated;
create sequence procurement_private.request_codes;
create sequence procurement_private.rfp_codes;
create table public.procurement_requests (
 id uuid primary key default gen_random_uuid(),organization_id uuid not null references public.organizations(id),
 code text not null default ('PR-'||extract(year from now())::text||'-'||lpad(nextval('procurement_private.request_codes')::text,8,'0')),
 owner_id uuid not null,department_id uuid,title text not null default '' check(length(title)<=255),description text not null default '' check(length(description)<=100000),description_rich_text text check(length(description_rich_text)<=500000),business_justification text not null default '' check(length(business_justification)<=100000),estimated_budget numeric(18,2) check(estimated_budget>0),required_delivery_date date,
 review_status text not null default 'DRAFT' check(review_status in ('DRAFT','SUBMITTED','UNDER_REVIEW','CLARIFICATION_REQUIRED','APPROVED','REJECTED','ARCHIVED')),
 status text not null default 'DRAFT' check(status in ('DRAFT','SUBMITTED','UNDER_REVIEW','RFP_IN_PROGRESS','EVALUATION_IN_PROGRESS','APPROVAL_IN_PROGRESS','CONTRACT_PENDING','COMPLETED','CANCELLED')),stage text not null default 'REQUIREMENT_INTAKE' check(stage in ('REQUIREMENT_INTAKE','RFP_GENERATION','RFP_PUBLISHED','VENDOR_RESPONSES','EVALUATION','APPROVAL','CONTRACTING','CLOSED')),revision integer not null default 1 check(revision>0),wizard_step integer not null default 1 check(wizard_step between 1 and 5),idempotency_key uuid not null,
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),submitted_at timestamptz,
 unique(organization_id,id),unique(organization_id,code),unique(owner_id,idempotency_key),foreign key(organization_id,owner_id) references public.users(organization_id,id),foreign key(organization_id,department_id) references public.departments(organization_id,id)
);
create table public.procurement_requirement_items (
 organization_id uuid not null,request_id uuid not null,position integer not null check(position between 1 and 100),description text not null check(length(trim(description)) between 1 and 2000),primary key(request_id,position),foreign key(organization_id,request_id) references public.procurement_requests(organization_id,id)
);
create table public.evaluation_criteria_templates (
 id uuid primary key default gen_random_uuid(),organization_id uuid not null references public.organizations(id),name text not null check(length(trim(name)) between 1 and 255),description text,is_default boolean not null default false,status text not null default 'ACTIVE' check(status in ('ACTIVE','INACTIVE')),created_at timestamptz not null default now(),updated_at timestamptz not null default now(),unique(organization_id,id)
);
create unique index evaluation_template_default_idx on public.evaluation_criteria_templates(organization_id) where is_default and status='ACTIVE';
create table public.evaluation_criteria_template_items (
 id uuid primary key default gen_random_uuid(),organization_id uuid not null,template_id uuid not null,criterion_name text not null check(length(trim(criterion_name)) between 1 and 255),description text,weight_percentage numeric(5,2) not null check(weight_percentage between 0 and 100),display_order integer not null check(display_order between 1 and 50),created_at timestamptz not null default now(),updated_at timestamptz not null default now(),unique(template_id,display_order),foreign key(organization_id,template_id) references public.evaluation_criteria_templates(organization_id,id)
);
-- Seed existing organizations; future organizations receive the same DB-owned defaults.
create function procurement_private.seed_criteria(p_org uuid) returns void language plpgsql security definer set search_path='' as $$ declare template uuid;begin
 insert into public.evaluation_criteria_templates(organization_id,name,is_default) values(p_org,'Default Vendor Evaluation Template',true) returning id into template;
 insert into public.evaluation_criteria_template_items(organization_id,template_id,criterion_name,weight_percentage,display_order) values(p_org,template,'Price',50,1),(p_org,template,'Compliance',15,2),(p_org,template,'Technical Capability',15,3),(p_org,template,'Delivery Timeline',20,4);
end $$;
select procurement_private.seed_criteria(id) from public.organizations;
create function procurement_private.seed_organization_criteria() returns trigger language plpgsql security definer set search_path='' as $$ begin perform procurement_private.seed_criteria(new.id);return new;end $$;
create trigger organization_criteria_seed after insert on public.organizations for each row execute function procurement_private.seed_organization_criteria();
create table public.procurement_evaluation_criteria (
 id uuid primary key default gen_random_uuid(),organization_id uuid not null,request_id uuid not null,name text not null check(length(trim(name)) between 1 and 255),weight numeric(5,2) not null check(weight between 0 and 100),position integer not null check(position between 1 and 50),unique(request_id,position),foreign key(organization_id,request_id) references public.procurement_requests(organization_id,id)
);
create table public.procurement_events (
 id uuid primary key default gen_random_uuid(),organization_id uuid not null,request_id uuid not null,actor_id uuid not null,type text not null,description text not null,created_at timestamptz not null default now(),foreign key(organization_id,request_id) references public.procurement_requests(organization_id,id),foreign key(organization_id,actor_id) references public.users(organization_id,id)
);
create table public.procurement_amendments (
 id uuid primary key default gen_random_uuid(),organization_id uuid not null,request_id uuid not null,number integer not null,base_revision integer not null,idempotency_key uuid not null,reason text not null check(length(trim(reason)) between 1 and 5000),summary text not null check(length(trim(summary)) between 1 and 5000),status text not null default 'PENDING' check(status in ('PENDING','APPROVED','REJECTED')),decision_comment text,decided_by uuid,decided_at timestamptz,created_at timestamptz not null default now(),
 proposed_title text,proposed_description text,proposed_rich_text text,proposed_justification text,proposed_budget numeric(18,2),proposed_delivery_date date,
 changes_title boolean not null,changes_description boolean not null,changes_rich_text boolean not null,changes_justification boolean not null,changes_budget boolean not null,changes_delivery_date boolean not null,changes_requirements boolean not null,
 unique(organization_id,id),unique(request_id,number),unique(request_id,idempotency_key),foreign key(organization_id,request_id) references public.procurement_requests(organization_id,id),foreign key(organization_id,decided_by) references public.users(organization_id,id)
);
create table public.procurement_amendment_items (organization_id uuid not null,amendment_id uuid not null,position integer not null check(position between 1 and 100),description text not null check(length(trim(description)) between 1 and 2000),primary key(amendment_id,position),foreign key(organization_id,amendment_id) references public.procurement_amendments(organization_id,id));
create table public.rfps (
 id uuid primary key default gen_random_uuid(),organization_id uuid not null,procurement_request_id uuid not null,
 code text not null default ('RFP-'||extract(year from now())::text||'-'||lpad(nextval('procurement_private.rfp_codes')::text,8,'0')),title text not null check(length(title) between 1 and 255),status text not null default 'DRAFT' check(status in ('DRAFT','UNDER_REVIEW','PUBLISHED','CLOSED')),submission_deadline timestamptz,revision integer not null default 1,version_number integer not null default 1,generated_by_ai boolean not null default false,created_at timestamptz not null default now(),updated_at timestamptz not null default now(),unique(organization_id,id),unique(procurement_request_id),unique(organization_id,code),foreign key(organization_id,procurement_request_id) references public.procurement_requests(organization_id,id)
);
create table public.rfp_sections (
 organization_id uuid not null,rfp_id uuid not null,key text not null check(key in ('overview','objectives','scope','requirements','qualifications','evaluation','submission','timeline','terms')),title text not null check(length(title) between 1 and 255),body text not null default '' check(length(body)<=100000),rich_text text check(length(rich_text)<=500000),ai_generated boolean not null default false,position integer not null,primary key(rfp_id,key),foreign key(organization_id,rfp_id) references public.rfps(organization_id,id)
);
create table public.rfp_versions (
 id uuid primary key default gen_random_uuid(),organization_id uuid not null,rfp_id uuid not null,version_number integer not null,title text not null,content text not null,submission_deadline timestamptz,generated_by_ai boolean not null,change_summary text not null,author_id uuid not null,created_at timestamptz not null default now(),unique(organization_id,id),unique(rfp_id,version_number),foreign key(organization_id,rfp_id) references public.rfps(organization_id,id),foreign key(organization_id,author_id) references public.users(organization_id,id)
);
create table public.procurement_notifications (
 id uuid primary key default gen_random_uuid(),organization_id uuid not null,recipient_id uuid not null,title text not null,message text not null,href text not null,created_at timestamptz not null default now(),read_at timestamptz,foreign key(organization_id,recipient_id) references public.users(organization_id,id)
);
alter table public.procurement_requests add column parent_request_id uuid,add column completed_at timestamptz,add column cancelled_at timestamptz,add column created_by uuid,add column updated_by uuid,add column deleted_at timestamptz,add foreign key(organization_id,parent_request_id) references public.procurement_requests(organization_id,id),add foreign key(organization_id,created_by) references public.users(organization_id,id),add foreign key(organization_id,updated_by) references public.users(organization_id,id);
alter table public.rfps add column published_at timestamptz,add column created_by uuid,add column updated_by uuid,add foreign key(organization_id,created_by) references public.users(organization_id,id),add foreign key(organization_id,updated_by) references public.users(organization_id,id);
-- Match the specification's persistent actor audit fields at every RPC mutation.
create function procurement_private.track_business_actor() returns trigger language plpgsql security definer set search_path='' as $$ declare a public.users;begin
 a:=identity_private.actor();if a.id is null or a.organization_id<>new.organization_id then raise exception 'Business actor required' using errcode='42501';end if;
 if tg_op='INSERT' then new.created_by:=a.id;end if;new.updated_by:=a.id;
 if tg_table_name='rfps' then if new.status='PUBLISHED' and (tg_op='INSERT' or old.status<>'PUBLISHED') then new.published_at:=now();end if;
 elsif new.status='CANCELLED' and (tg_op='INSERT' or old.status<>'CANCELLED') then new.cancelled_at:=now();end if;
 return new;end $$;
create trigger request_actor_audit before insert or update on public.procurement_requests for each row execute function procurement_private.track_business_actor();
create trigger rfp_actor_audit before insert or update on public.rfps for each row execute function procurement_private.track_business_actor();
create index request_owner_idx on public.procurement_requests(organization_id,owner_id,updated_at desc);
create index request_queue_idx on public.procurement_requests(organization_id,review_status,updated_at desc);
create index request_department_idx on public.procurement_requests(organization_id,department_id);
create index criteria_request_idx on public.procurement_evaluation_criteria(organization_id,request_id);
create index events_request_idx on public.procurement_events(organization_id,request_id,created_at);
create index events_actor_idx on public.procurement_events(actor_id);
create index amendments_request_idx on public.procurement_amendments(organization_id,request_id);
create index amendments_decider_idx on public.procurement_amendments(decided_by);
create index rfp_scope_idx on public.rfps(organization_id,status,updated_at desc);
create index rfp_versions_author_idx on public.rfp_versions(author_id);
create index notifications_recipient_idx on public.procurement_notifications(organization_id,recipient_id,created_at desc);
create trigger procurement_events_immutable before update or delete or truncate on public.procurement_events for each statement execute function identity_private.immutable();
create trigger rfp_versions_immutable before update or delete or truncate on public.rfp_versions for each statement execute function identity_private.immutable();
insert into public.permissions(code,name,module) select x,x,'procurement' from unnest(array['departments.read','departments.manage','procurements.read_own','procurements.create','procurements.edit_own','procurements.submit','procurements.amend','procurements.read_all','procurements.review','rfps.read','rfps.manage','rfps.publish','notifications.read','identity.roles.assign_system']) x;
alter table public.role_permissions disable trigger role_permissions_system_immutable;
insert into public.role_permissions(organization_id,role_id,permission_id)
 select r.organization_id,r.id,p.id from public.roles r cross join public.permissions p where r.is_system_role and (
 (r.code='PROCUREMENT_MANAGER' and p.code=any(array['departments.read','departments.manage','procurements.read_all','procurements.review','rfps.read','rfps.manage','rfps.publish','notifications.read','identity.roles.assign_system'])) or
 (r.code='DEPARTMENT_HEAD' and p.code=any(array['departments.read','procurements.read_own','procurements.create','procurements.edit_own','procurements.submit','procurements.amend','notifications.read'])) or (r.code='FINANCE_APPROVER' and p.code='notifications.read')) on conflict(role_id,permission_id) do nothing;
alter table public.role_permissions enable trigger role_permissions_system_immutable;
create or replace function identity_private.check_roles(p_actor uuid,p_org uuid,p_ids uuid[]) returns void language plpgsql security definer set search_path='' as $$ begin
 if p_ids is null or cardinality(p_ids)=0 or array_position(p_ids,null) is not null or cardinality(p_ids)<>(select count(distinct x) from unnest(p_ids) x) or exists(select 1 from unnest(p_ids) x where not exists(select 1 from public.roles r where r.id=x and r.organization_id=p_org and not(r.is_system_role and r.code='VENDOR'))) then raise exception 'Invalid internal roles' using errcode='22023';end if;
 if exists(select 1 from public.role_permissions rp join public.roles r on r.id=rp.role_id where rp.role_id=any(p_ids) and not(r.is_system_role and r.organization_id=p_org and r.code in ('PROCUREMENT_MANAGER','DEPARTMENT_HEAD','FINANCE_APPROVER') and exists(select 1 from public.user_roles ur join public.role_permissions own on own.role_id=ur.role_id join public.permissions p on p.id=own.permission_id where ur.user_id=p_actor and ur.organization_id=p_org and p.code='identity.roles.assign_system')) and not exists(select 1 from public.user_roles ur join public.role_permissions own on own.role_id=ur.role_id where ur.user_id=p_actor and own.permission_id=rp.permission_id)) then raise exception 'Cannot grant permissions exceeding own permissions' using errcode='42501';end if;
 end $$;
-- JSON input is transport only; allowlists fail closed, including nested rows.
create function procurement_private.keys(p jsonb,allowed text[]) returns void language plpgsql set search_path='' as $$ begin
 if p is null or jsonb_typeof(p)<>'object' or exists(select 1 from jsonb_object_keys(p) k where not(k=any(allowed))) then raise exception 'Invalid payload fields' using errcode='22023';end if;end $$;
create function procurement_private.text_value(p jsonb,k text,maxlen integer,nullable boolean default false) returns void language plpgsql set search_path='' as $$ begin
 if p ? k and not(nullable and p->k='null'::jsonb) and (jsonb_typeof(p->k)<>'string' or length(p->>k)>maxlen) then raise exception 'Invalid text field: %',k using errcode='22023';end if;end $$;
create function procurement_private.validate_draft(p jsonb) returns void language plpgsql set search_path='' as $$ declare x jsonb; begin
 perform procurement_private.text_value(p,'title',255);perform procurement_private.text_value(p,'description',100000);perform procurement_private.text_value(p,'businessJustification',100000);perform procurement_private.text_value(p,'descriptionRichText',500000,true);
 if p ? 'estimatedBudget' and p->'estimatedBudget'<>'null'::jsonb and (jsonb_typeof(p->'estimatedBudget')<>'string' or p->>'estimatedBudget' !~ '^[0-9]{1,16}(\.[0-9]{1,2})?$' or (p->>'estimatedBudget')::numeric<=0) then raise exception 'Invalid budget' using errcode='22023';end if;
 if p ? 'requiredDeliveryDate' and p->'requiredDeliveryDate'<>'null'::jsonb then if jsonb_typeof(p->'requiredDeliveryDate')<>'string' or p->>'requiredDeliveryDate' !~ '^\d{4}-\d{2}-\d{2}$' or to_char((p->>'requiredDeliveryDate')::date,'YYYY-MM-DD')<>p->>'requiredDeliveryDate' then raise exception 'Invalid delivery date' using errcode='22023';end if;end if;
 if p ? 'wizardStep' and (jsonb_typeof(p->'wizardStep')<>'number' or p->>'wizardStep' !~ '^[1-5]$') then raise exception 'Invalid wizard step' using errcode='22023';end if;
 if p ? 'requirements' then
 if jsonb_typeof(p->'requirements')<>'array' or jsonb_array_length(p->'requirements')>100 then raise exception 'Invalid requirement items' using errcode='22023';end if;
 for x in select value from jsonb_array_elements(p->'requirements') loop if jsonb_typeof(x)<>'string' or length(trim(x#>>'{}')) not between 1 and 2000 then raise exception 'Invalid requirement item' using errcode='22023';end if;end loop;end if;
 end $$;
create function procurement_private.can_read_request(p_id uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.procurement_requests r,identity_private.actor() a where r.id=p_id and r.organization_id=a.organization_id and ((r.owner_id=a.id and identity_private.has_permission('procurements.read_own')) or (r.review_status<>'DRAFT' and identity_private.has_permission('procurements.read_all')))) $$;
create function procurement_private.require_request(p_id uuid) returns public.procurement_requests language plpgsql security definer set search_path='' as $$ declare r public.procurement_requests;begin
 if not procurement_private.can_read_request(p_id) then raise exception 'Request access denied' using errcode='42501';end if;select * into r from public.procurement_requests where id=p_id;return r;end $$;
create function procurement_private.criteria_json(p_id uuid) returns jsonb language sql stable security definer set search_path='' as $$ select coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name,'weight',weight::text) order by position),'[]'::jsonb) from public.procurement_evaluation_criteria where request_id=p_id $$;
create function procurement_private.department_json(p_id uuid) returns jsonb language sql stable security definer set search_path='' as $$ select jsonb_build_object('id',id,'code',code,'name',name,'description',description,'status',status,'headUserId',department_head_id) from public.departments where id=p_id $$;
create function procurement_private.request_json(p_id uuid,p_detail boolean default true) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',r.id,'code',r.code,'title',r.title,'description',r.description,'descriptionRichText',r.description_rich_text,'businessJustification',r.business_justification,'estimatedBudget',r.estimated_budget::text,'requiredDeliveryDate',r.required_delivery_date,'departmentId',r.department_id,'departmentName',d.name,'ownerId',r.owner_id,'ownerName',u.first_name||' '||u.last_name,'reviewStatus',r.review_status,'status',r.status,'stage',r.stage,'revision',r.revision,'wizardStep',r.wizard_step,'requirements',coalesce((select jsonb_agg(i.description order by position) from public.procurement_requirement_items i where request_id=r.id),'[]'::jsonb),'createdAt',r.created_at,'updatedAt',r.updated_at,'submittedAt',r.submitted_at)
 || case when p_detail then jsonb_build_object('rfpId',(select id from public.rfps where procurement_request_id=r.id),'criteria',procurement_private.criteria_json(r.id),'timeline',coalesce((select jsonb_agg(jsonb_build_object('id',e.id,'type',e.type,'description',e.description,'actorName',a.first_name||' '||a.last_name,'createdAt',e.created_at) order by e.created_at,e.id) from public.procurement_events e join public.users a on a.id=e.actor_id where e.request_id=r.id),'[]'::jsonb),'amendments',coalesce((select jsonb_agg(jsonb_build_object('id',m.id,'number',m.number,'reason',m.reason,'summary',m.summary,'status',m.status,'createdAt',m.created_at,'decisionComment',m.decision_comment,'changes',jsonb_strip_nulls(jsonb_build_object('title',case when m.changes_title then m.proposed_title end,'description',case when m.changes_description then m.proposed_description end,'descriptionRichText',case when m.changes_rich_text then m.proposed_rich_text end,'businessJustification',case when m.changes_justification then m.proposed_justification end,'estimatedBudget',case when m.changes_budget then m.proposed_budget::text end,'requiredDeliveryDate',case when m.changes_delivery_date then m.proposed_delivery_date end)) || case when m.changes_requirements then jsonb_build_object('requirements',coalesce((select jsonb_agg(i.description order by position) from public.procurement_amendment_items i where amendment_id=m.id),'[]'::jsonb)) else '{}'::jsonb end) order by m.number desc) from public.procurement_amendments m where m.request_id=r.id),'[]'::jsonb)) else '{}'::jsonb end
 from public.procurement_requests r join public.users u on u.id=r.owner_id left join public.departments d on d.id=r.department_id where r.id=p_id $$;
create function procurement_private.sections_json(p_id uuid) returns jsonb language sql stable security definer set search_path='' as $$ select coalesce(jsonb_agg(jsonb_build_object('key',key,'title',title,'body',body,'richText',rich_text,'aiGenerated',ai_generated) order by position),'[]'::jsonb) from public.rfp_sections where rfp_id=p_id $$;
create function procurement_private.rfp_json(p_id uuid,p_detail boolean default true) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',r.id,'code',r.code,'procurementRequestId',r.procurement_request_id,'procurementCode',q.code,'title',r.title,'status',r.status,'submissionDeadline',r.submission_deadline,'revision',r.revision,'versionNumber',r.version_number,'generatedByAi',r.generated_by_ai,'sections',procurement_private.sections_json(r.id),'criteria',procurement_private.criteria_json(q.id),'createdAt',r.created_at,'updatedAt',r.updated_at) || case when p_detail then jsonb_build_object('versions',coalesce((select jsonb_agg(jsonb_build_object('id',v.id,'versionNumber',v.version_number,'title',v.title,'sections',v.content::jsonb->'sections','criteria',v.content::jsonb->'criteria','submissionDeadline',v.submission_deadline,'generatedByAi',v.generated_by_ai,'changeSummary',v.change_summary,'authorName',u.first_name||' '||u.last_name,'createdAt',v.created_at) order by v.version_number desc) from public.rfp_versions v join public.users u on u.id=v.author_id where v.rfp_id=r.id),'[]'::jsonb)) else '{}'::jsonb end from public.rfps r join public.procurement_requests q on q.id=r.procurement_request_id where r.id=p_id $$;
create function procurement_private.event(a public.users,r uuid,t text,d text) returns void language plpgsql security definer set search_path='' as $$ begin
 insert into public.procurement_events(organization_id,request_id,actor_id,type,description) values(a.organization_id,r,a.id,t,d);
 perform identity_private.audit(a.organization_id,a.id,t,'PROCUREMENT_REQUEST',r,null,jsonb_build_object('description',d));end $$;
create function procurement_private.notify(a public.users,r public.procurement_requests,t text,msg text,pm boolean) returns void language sql security definer set search_path='' as $$
 insert into public.procurement_notifications(organization_id,recipient_id,title,message,href) select a.organization_id,u.id,t,msg,'/procurements/'||r.id from public.users u where u.organization_id=a.organization_id and u.status='ACTIVE' and u.deleted_at is null and (case when pm then exists(select 1 from public.user_roles ur join public.role_permissions rp on rp.role_id=ur.role_id join public.permissions p on p.id=rp.permission_id where ur.user_id=u.id and p.code='procurements.review') else u.id=r.owner_id end) and not exists(select 1 from public.user_roles ur join public.roles ro on ro.id=ur.role_id where ur.user_id=u.id and ro.code='VENDOR' and ro.is_system_role) $$;
create function procurement_private.apply_draft(p_id uuid,p jsonb) returns void language plpgsql security definer set search_path='' as $$ begin
 update public.procurement_requests set title=case when p?'title' then p->>'title' else title end,description=case when p?'description' then p->>'description' else description end,description_rich_text=case when p?'descriptionRichText' then p->>'descriptionRichText' else description_rich_text end,business_justification=case when p?'businessJustification' then p->>'businessJustification' else business_justification end,estimated_budget=case when p?'estimatedBudget' then (p->>'estimatedBudget')::numeric else estimated_budget end,required_delivery_date=case when p?'requiredDeliveryDate' then (p->>'requiredDeliveryDate')::date else required_delivery_date end,department_id=case when p?'departmentId' then (p->>'departmentId')::uuid else department_id end,wizard_step=case when p?'wizardStep' then (p->>'wizardStep')::integer else wizard_step end where id=p_id;
 if p?'requirements' then delete from public.procurement_requirement_items where request_id=p_id;insert into public.procurement_requirement_items(organization_id,request_id,position,description) select r.organization_id,r.id,i.ordinality,i.value#>>'{}' from public.procurement_requests r,jsonb_array_elements(p->'requirements') with ordinality i(value,ordinality) where r.id=p_id;end if;end $$;
create function procurement_private.validate_sections(p jsonb) returns void language plpgsql set search_path='' as $$ declare x jsonb;begin
 if jsonb_typeof(p->'sections') is distinct from 'array' or jsonb_array_length(p->'sections')<>9 then raise exception 'Nine sections required' using errcode='22023';end if;
 for x in select value from jsonb_array_elements(p->'sections') loop
 perform procurement_private.keys(x,array['key','title','body','richText','aiGenerated']);
 if not(x->>'key'=any(array['overview','objectives','scope','requirements','qualifications','evaluation','submission','timeline','terms'])) or x->>'key' is null or jsonb_typeof(x->'title') is distinct from 'string' or length(trim(x->>'title')) not between 1 and 255 or jsonb_typeof(x->'body') is distinct from 'string' then raise exception 'Invalid section' using errcode='22023';end if;
 perform procurement_private.text_value(x,'body',100000);perform procurement_private.text_value(x,'richText',500000,true);
 if x?'aiGenerated' and jsonb_typeof(x->'aiGenerated')<>'boolean' then raise exception 'Invalid AI flag' using errcode='22023';end if;end loop;
 if (select count(distinct value->>'key') from jsonb_array_elements(p->'sections'))<>9 or (select sum(length(value->>'body')) from jsonb_array_elements(p->'sections'))>500000 then raise exception 'Invalid section aggregate' using errcode='22023';end if;
 if jsonb_typeof(p->'criteria') is distinct from 'array' or jsonb_array_length(p->'criteria') not between 1 and 50 then raise exception 'Invalid criteria' using errcode='22023';end if;
 for x in select value from jsonb_array_elements(p->'criteria') loop perform procurement_private.keys(x,array['id','name','weight']);if jsonb_typeof(x->'name') is distinct from 'string' or length(trim(x->>'name')) not between 1 and 255 or jsonb_typeof(x->'weight') is distinct from 'string' or x->>'weight' !~ '^\d{1,3}(\.\d{1,2})?$' or (x->>'weight')::numeric>100 then raise exception 'Invalid criterion' using errcode='22023';end if;end loop;
 end $$;
create function procurement_private.save_rfp(a public.users,r public.rfps,p jsonb) returns void language plpgsql security definer set search_path='' as $$ begin
 perform procurement_private.validate_sections(p);
 if jsonb_typeof(p->'title') is distinct from 'string' or length(trim(p->>'title')) not between 1 and 255 or jsonb_typeof(p->'changeSummary') is distinct from 'string' or length(trim(p->>'changeSummary')) not between 1 and 5000 then raise exception 'Title and change summary required' using errcode='22023';end if;
 if p?'generatedByAi' and jsonb_typeof(p->'generatedByAi')<>'boolean' then raise exception 'Invalid AI flag' using errcode='22023';end if;
 if p?'submissionDeadline' and p->'submissionDeadline'<>'null'::jsonb and (jsonb_typeof(p->'submissionDeadline')<>'string' or p->>'submissionDeadline' !~ '^\d{4}-\d{2}-\d{2}T') then raise exception 'Invalid deadline' using errcode='22023';end if;
 delete from public.rfp_sections where rfp_id=r.id;
 insert into public.rfp_sections(organization_id,rfp_id,key,title,body,rich_text,ai_generated,position) select a.organization_id,r.id,x.value->>'key',x.value->>'title',x.value->>'body',x.value->>'richText',coalesce((x.value->>'aiGenerated')::boolean,false),x.ordinality from jsonb_array_elements(p->'sections') with ordinality x(value,ordinality);
 delete from public.procurement_evaluation_criteria where request_id=r.procurement_request_id;
 insert into public.procurement_evaluation_criteria(organization_id,request_id,name,weight,position) select a.organization_id,r.procurement_request_id,x.value->>'name',(x.value->>'weight')::numeric,x.ordinality from jsonb_array_elements(p->'criteria') with ordinality x(value,ordinality);
 update public.rfps set title=trim(p->>'title'),submission_deadline=(p->>'submissionDeadline')::timestamptz,generated_by_ai=coalesce((p->>'generatedByAi')::boolean,false),revision=revision+1,version_number=version_number+1,updated_at=now() where id=r.id returning * into r;
 insert into public.rfp_versions(organization_id,rfp_id,version_number,title,content,submission_deadline,generated_by_ai,change_summary,author_id) values(a.organization_id,r.id,r.version_number,r.title,jsonb_build_object('sections',procurement_private.sections_json(r.id),'criteria',procurement_private.criteria_json(r.procurement_request_id))::text,r.submission_deadline,r.generated_by_ai,p->>'changeSummary',a.id);
 perform procurement_private.event(a,r.procurement_request_id,'RFP_SAVED',p->>'changeSummary');end $$;
create function public.procurement_dispatch(p_operation text,p_payload jsonb default '{}') returns jsonb language plpgsql security definer set search_path='' as $$
#variable_conflict use_variable
declare a public.users;r public.procurement_requests;f public.rfps;m public.procurement_amendments;v public.rfp_versions;d public.departments;p jsonb:=p_payload;c jsonb;result jsonb;id uuid;dep uuid;act text;next_status text;allowed text[];pg integer;sz integer;off bigint;srch text;st text;rev integer;old_content jsonb;mut boolean;
begin
 if p_operation is null or not(p_operation=any(array['departments.list','departments.save','dashboard','requests.list','requests.get','requests.create','requests.save','requests.transition','requests.amend','requests.amend_decide','rfps.list','rfps.get','rfps.create','rfps.save','rfps.transition','rfps.restore','notifications.list','notifications.read'])) then raise exception 'Unknown operation' using errcode='22023';end if;
 mut:=p_operation=any(array['departments.save','requests.create','requests.save','requests.transition','requests.amend','requests.amend_decide','rfps.create','rfps.save','rfps.transition','rfps.restore','notifications.read']);
 a:=identity_private.actor();if a.id is null then raise exception 'Procurement access denied' using errcode='42501';end if;
 if mut then perform 1 from public.organizations where public.organizations.id=a.organization_id for update;a:=identity_private.actor();if a.id is null then raise exception 'Procurement access denied' using errcode='42501';end if;end if;
 allowed:=case p_operation
 when 'departments.list' then array[]::text[] when 'departments.save' then array['id','name','description','headUserId','status','userIds']
 when 'dashboard' then array[]::text[] when 'requests.list' then array['page','pageSize','search','status','sort','direction']
 when 'requests.get' then array['id'] when 'requests.create' then array['idempotencyKey','title','description','descriptionRichText','businessJustification','estimatedBudget','requiredDeliveryDate','departmentId','requirements','wizardStep']
 when 'requests.save' then array['id','expectedRevision','title','description','descriptionRichText','businessJustification','estimatedBudget','requiredDeliveryDate','departmentId','requirements','wizardStep']
 when 'requests.transition' then array['id','expectedRevision','action','comment']
 when 'requests.amend' then array['id','expectedRevision','idempotencyKey','reason','summary','changes']
 when 'requests.amend_decide' then array['id','amendmentId','expectedRevision','approve','comment']
 when 'rfps.list' then array['page','pageSize','search','status','departmentId','from','to','procurementRequestId'] when 'rfps.get' then array['id']
 when 'rfps.create' then array['procurementRequestId','title'] when 'rfps.save' then array['id','expectedRevision','title','submissionDeadline','sections','criteria','changeSummary','generatedByAi']
 when 'rfps.transition' then array['id','expectedRevision','action','comment'] when 'rfps.restore' then array['id','expectedRevision','versionId','changeSummary']
 when 'notifications.list' then array['page','pageSize'] when 'notifications.read' then array['id'] end;
 perform procurement_private.keys(p,allowed);
 -- Reject explicit nulls and wrong JSON scalar types before casts/coalescing.
 for act in select jsonb_object_keys(p) loop
 if act=any(array['id','idempotencyKey','amendmentId','versionId','procurementRequestId','action','status','sort','direction','search','from','to','name','reason','summary','changeSummary']) and jsonb_typeof(p->act)<>'string' then raise exception 'Invalid string field: %',act using errcode='22023';end if;
 if act=any(array['departmentId','headUserId']) and p->act<>'null'::jsonb and jsonb_typeof(p->act)<>'string' then raise exception 'Invalid parent field: %',act using errcode='22023';end if;
 end loop;
 if p?'id' and (jsonb_typeof(p->'id')<>'string' or p->>'id' is null) then raise exception 'Invalid id' using errcode='22023';end if;
 if p?'id' then id:=(p->>'id')::uuid;end if;
 if p_operation=any(array['requests.save','requests.transition','requests.amend','requests.amend_decide','rfps.save','rfps.transition','rfps.restore']) then
 if jsonb_typeof(p->'expectedRevision') is distinct from 'number' or p->>'expectedRevision' !~ '^[1-9][0-9]{0,8}$' then raise exception 'Expected revision required' using errcode='22023';end if;rev:=(p->>'expectedRevision')::integer;end if;
 perform procurement_private.text_value(p,'comment',5000,true);
 if p_operation='departments.list' then perform identity_private.require_permission('departments.read');select coalesce(jsonb_agg(procurement_private.department_json(x.id) order by x.name),'[]'::jsonb) into result from public.departments x where x.organization_id=a.organization_id and x.deleted_at is null;return result;end if;
 if p_operation='departments.save' then
 perform identity_private.require_permission('departments.manage');
 if jsonb_typeof(p->'name') is distinct from 'string' or length(trim(p->>'name')) not between 1 and 255 then raise exception 'Department name required' using errcode='22023';end if;
 perform procurement_private.text_value(p,'description',5000,true);
 if p?'status' and (jsonb_typeof(p->'status')<>'string' or not(p->>'status'=any(array['ACTIVE','INACTIVE']))) then raise exception 'Invalid department status' using errcode='22023';end if;
 if p?'headUserId' and p->'headUserId'<>'null'::jsonb and not exists(select 1 from public.users u where u.id=(p->>'headUserId')::uuid and u.organization_id=a.organization_id and u.status='ACTIVE' and u.deleted_at is null and not exists(select 1 from public.user_roles ur join public.roles ro on ro.id=ur.role_id where ur.user_id=u.id and ro.code='VENDOR')) then raise exception 'Invalid department head' using errcode='22023';end if;
 if id is null then id:=gen_random_uuid();insert into public.departments(id,organization_id,code,name,description,department_head_id,status,created_by,updated_by) values(id,a.organization_id,'DEP-'||substr(replace(id::text,'-',''),1,12),trim(p->>'name'),p->>'description',(p->>'headUserId')::uuid,coalesce(p->>'status','ACTIVE')::public.department_status,a.id,a.id);
 else select * into d from public.departments x where x.id=id and x.organization_id=a.organization_id and x.deleted_at is null for update;if d.id is null then raise exception 'Department unavailable' using errcode='42501';end if;
 update public.departments x set name=trim(p->>'name'),description=case when p?'description' then p->>'description' else x.description end,department_head_id=case when p?'headUserId' then (p->>'headUserId')::uuid else x.department_head_id end,status=coalesce(p->>'status',x.status::text)::public.department_status,updated_by=a.id,updated_at=now() where x.id=id;end if;
 if p?'userIds' then
 if jsonb_typeof(p->'userIds')<>'array' or jsonb_array_length(p->'userIds')>1000 or exists(select 1 from jsonb_array_elements(p->'userIds') j where jsonb_typeof(j)<>'string' or not exists(select 1 from public.users u where u.id=(j#>>'{}')::uuid and u.organization_id=a.organization_id and u.status='ACTIVE' and u.deleted_at is null and not exists(select 1 from public.user_roles ur join public.roles ro on ro.id=ur.role_id where ur.user_id=u.id and ro.code='VENDOR'))) then raise exception 'Invalid department users' using errcode='22023';end if;
 update public.users u set department_id=id,updated_at=now(),updated_by=a.id where u.organization_id=a.organization_id and u.id in(select (value#>>'{}')::uuid from jsonb_array_elements(p->'userIds'));end if;
 perform identity_private.audit(a.organization_id,a.id,'DEPARTMENT_SAVED','DEPARTMENT',id,null,procurement_private.department_json(id));return procurement_private.department_json(id);end if;
 if p_operation='dashboard' then
 if not(identity_private.has_permission('procurements.read_own') or identity_private.has_permission('procurements.read_all') or identity_private.has_permission('notifications.read')) then raise exception 'Dashboard access denied' using errcode='42501';end if;
 return jsonb_build_object('requestCounts',coalesce((select jsonb_object_agg(review_status,n) from(select q.review_status,count(*) n from public.procurement_requests q where procurement_private.can_read_request(q.id) group by q.review_status) s),'{}'::jsonb),'rfpCounts',coalesce((select jsonb_object_agg(status,n) from(select x.status,count(*) n from public.rfps x where x.organization_id=a.organization_id and identity_private.has_permission('rfps.read') group by x.status)s),'{}'::jsonb),'recentRequests',coalesce((select jsonb_agg(procurement_private.request_json(x.id,false) order by x.updated_at desc) from(select q.id,q.updated_at from public.procurement_requests q where procurement_private.can_read_request(q.id) order by q.updated_at desc limit 5)x),'[]'::jsonb),'recentRfps',coalesce((select jsonb_agg(procurement_private.rfp_json(x.id,false) order by x.updated_at desc) from(select q.id,q.updated_at from public.rfps q where q.organization_id=a.organization_id and identity_private.has_permission('rfps.read') order by q.updated_at desc limit 5)x),'[]'::jsonb),'unreadNotifications',(select count(*) from public.procurement_notifications n where n.organization_id=a.organization_id and n.recipient_id=a.id and n.read_at is null and identity_private.has_permission('notifications.read')));end if;
 if p_operation like 'notifications.%' then
 perform identity_private.require_permission('notifications.read');
 if p_operation='notifications.read' then update public.procurement_notifications n set read_at=coalesce(n.read_at,now()) where n.id=id and n.organization_id=a.organization_id and n.recipient_id=a.id;if not found then raise exception 'Notification unavailable' using errcode='42501';end if;return '{"ok":true}'::jsonb;end if;end if;
 if p_operation=any(array['requests.list','rfps.list','notifications.list']) then
 if p?'page' and (jsonb_typeof(p->'page')<>'number' or p->>'page' !~ '^[1-9][0-9]{0,6}$') or p?'pageSize' and (jsonb_typeof(p->'pageSize')<>'number' or p->>'pageSize' !~ '^[1-9][0-9]{0,2}$') then raise exception 'Invalid pagination' using errcode='22023';end if;
 pg:=coalesce((p->>'page')::integer,1);sz:=coalesce((p->>'pageSize')::integer,25);if sz>100 then raise exception 'Invalid page size' using errcode='22023';end if;off:=(pg::bigint-1)*sz;
 perform procurement_private.text_value(p,'search',255);srch:=coalesce(p->>'search','');st:=p->>'status';
 if p_operation='notifications.list' then with filtered as(select n.* from public.procurement_notifications n where n.organization_id=a.organization_id and n.recipient_id=a.id),paged as(select * from filtered order by created_at desc,filtered.id limit sz offset off) select jsonb_build_object('items',coalesce((select jsonb_agg(jsonb_build_object('id',n.id,'title',n.title,'message',n.message,'href',n.href,'createdAt',n.created_at,'readAt',n.read_at) order by n.created_at desc,n.id) from paged n),'[]'::jsonb),'total',(select count(*) from filtered)) into result;return result;end if;
 if p_operation='requests.list' then
 if not(identity_private.has_permission('procurements.read_own') or identity_private.has_permission('procurements.read_all')) then raise exception 'Request access denied' using errcode='42501';end if;
 if (p?'status' and (jsonb_typeof(p->'status')<>'string' or not(st=any(array['DRAFT','SUBMITTED','UNDER_REVIEW','CLARIFICATION_REQUIRED','APPROVED','REJECTED','ARCHIVED'])))) or (p?'sort' and not(p->>'sort'=any(array['updated','created','budget']))) or (p?'direction' and not(p->>'direction'=any(array['asc','desc']))) then raise exception 'Invalid list filter' using errcode='22023';end if;
 with filtered as(select q.* from public.procurement_requests q left join public.departments d on d.id=q.department_id where procurement_private.can_read_request(q.id) and (st is null or q.review_status=st) and (srch='' or strpos(lower(q.code||' '||q.title||' '||coalesce(d.name,'')||' '||q.review_status),lower(srch))>0)),paged as(select * from filtered order by case when p->>'sort'='budget' and p->>'direction'='asc' then estimated_budget end asc nulls last,case when p->>'sort'='budget' and coalesce(p->>'direction','desc')='desc' then estimated_budget end desc nulls last,case when coalesce(p->>'sort','updated')='updated' and p->>'direction'='asc' then updated_at when p->>'sort'='created' and p->>'direction'='asc' then created_at end asc,case when coalesce(p->>'sort','updated')='updated' and coalesce(p->>'direction','desc')='desc' then updated_at when p->>'sort'='created' and coalesce(p->>'direction','desc')='desc' then created_at end desc,filtered.id limit sz offset off)
 select jsonb_build_object('items',coalesce((select jsonb_agg(procurement_private.request_json(x.id,false)) from paged x),'[]'::jsonb),'total',(select count(*) from filtered)) into result;return result;end if;
 perform identity_private.require_permission('rfps.read');if p?'status' and (jsonb_typeof(p->'status')<>'string' or not(st=any(array['DRAFT','UNDER_REVIEW','PUBLISHED','CLOSED']))) then raise exception 'Invalid RFP status' using errcode='22023';end if;
 with filtered as(select x.* from public.rfps x join public.procurement_requests q on q.id=x.procurement_request_id where x.organization_id=a.organization_id and (st is null or x.status=st) and (srch='' or strpos(lower(x.code||' '||x.title||' '||q.code),lower(srch))>0) and (not(p?'departmentId') or q.department_id=(p->>'departmentId')::uuid) and (not(p?'procurementRequestId') or q.id=(p->>'procurementRequestId')::uuid) and (not(p?'from') or x.created_at>=(p->>'from')::date) and (not(p?'to') or x.created_at<(p->>'to')::date+interval '1 day')),paged as(select * from filtered order by updated_at desc,filtered.id limit sz offset off) select jsonb_build_object('items',coalesce((select jsonb_agg(procurement_private.rfp_json(x.id,false) order by x.updated_at desc,x.id) from paged x),'[]'::jsonb),'total',(select count(*) from filtered)) into result;return result;
 end if;
 if p_operation='requests.create' then
 perform identity_private.require_permission('procurements.create');
 if jsonb_typeof(p->'idempotencyKey') is distinct from 'string' then raise exception 'Idempotency key required' using errcode='22023';end if;
 select * into r from public.procurement_requests q where q.owner_id=a.id and q.idempotency_key=(p->>'idempotencyKey')::uuid;if r.id is not null then return procurement_private.request_json(r.id);end if;
 perform procurement_private.validate_draft(p);
 dep:=(p->>'departmentId')::uuid;if dep is not null and not exists(select 1 from public.departments x where x.id=dep and x.organization_id=a.organization_id and x.status='ACTIVE' and x.deleted_at is null and (a.department_id=x.id or x.department_head_id=a.id)) then raise exception 'Department access denied' using errcode='42501';end if;
 insert into public.procurement_requests(organization_id,owner_id,idempotency_key) values(a.organization_id,a.id,(p->>'idempotencyKey')::uuid) returning * into r;perform procurement_private.apply_draft(r.id,p);
 insert into public.procurement_evaluation_criteria(organization_id,request_id,name,weight,position) select a.organization_id,r.id,i.criterion_name,i.weight_percentage,i.display_order from public.evaluation_criteria_templates t join public.evaluation_criteria_template_items i on i.template_id=t.id and i.organization_id=t.organization_id where t.organization_id=a.organization_id and t.is_default and t.status='ACTIVE';
 perform procurement_private.event(a,r.id,'REQUEST_CREATED','Draft created');return procurement_private.request_json(r.id);end if;
 if p_operation like 'requests.%' then
 r:=procurement_private.require_request(id);
 if p_operation='requests.get' then return procurement_private.request_json(r.id);end if;
 select * into r from public.procurement_requests q where q.id=id for update;
 -- Successful idempotent amendment replay precedes stale revision comparison.
 if p_operation='requests.amend' and exists(select 1 from public.procurement_amendments x where x.request_id=r.id and x.idempotency_key=(p->>'idempotencyKey')::uuid) then if r.owner_id<>a.id then raise exception 'Owner required' using errcode='42501';end if;return procurement_private.request_json(r.id);end if;
 if r.revision<>rev then raise exception 'Stale request revision' using errcode='40001';end if;
 if p_operation='requests.save' then
 perform identity_private.require_permission('procurements.edit_own');if r.owner_id<>a.id or r.review_status not in ('DRAFT','CLARIFICATION_REQUIRED') then raise exception 'Request is not editable' using errcode='42501';end if;
 perform procurement_private.validate_draft(p);dep:=case when p?'departmentId' then (p->>'departmentId')::uuid else r.department_id end;
 if dep is not null and not exists(select 1 from public.departments x where x.id=dep and x.organization_id=a.organization_id and x.status='ACTIVE' and x.deleted_at is null and (a.department_id=x.id or x.department_head_id=a.id)) then raise exception 'Department access denied' using errcode='42501';end if;
 perform procurement_private.apply_draft(r.id,p);update public.procurement_requests q set revision=q.revision+1,updated_at=now() where q.id=r.id;perform procurement_private.event(a,r.id,'DRAFT_SAVED','Request draft saved');return procurement_private.request_json(r.id);end if;
 if p_operation='requests.transition' then
 act:=p->>'action';if jsonb_typeof(p->'action') is distinct from 'string' then raise exception 'Action required' using errcode='22023';end if;
 if act='submit' then
 perform identity_private.require_permission('procurements.submit');if r.owner_id<>a.id or r.review_status not in ('DRAFT','CLARIFICATION_REQUIRED') then raise exception 'Cannot submit request' using errcode='42501';end if;
 if length(trim(r.title))=0 or length(trim(r.description))=0 or length(trim(r.business_justification))=0 or r.estimated_budget is null or r.required_delivery_date is null or not exists(select 1 from public.departments x where x.id=r.department_id and x.organization_id=a.organization_id and x.status='ACTIVE' and x.deleted_at is null and (a.department_id=x.id or x.department_head_id=a.id)) then raise exception 'Complete required request fields and active department' using errcode='22023';end if;next_status:='SUBMITTED';
 elsif act='archive' then
 if exists(select 1 from public.rfps x where x.procurement_request_id=r.id) or not((r.owner_id=a.id and identity_private.has_permission('procurements.edit_own') and r.review_status in ('DRAFT','REJECTED')) or (identity_private.has_permission('procurements.review') and r.review_status in ('SUBMITTED','UNDER_REVIEW','CLARIFICATION_REQUIRED','APPROVED','REJECTED'))) then raise exception 'Cannot archive request' using errcode='42501';end if;next_status:='ARCHIVED';
 else
 perform identity_private.require_permission('procurements.review');
 if act='start_review' and r.review_status='SUBMITTED' then next_status:='UNDER_REVIEW';elsif act in ('approve','reject','clarify') and r.review_status in ('SUBMITTED','UNDER_REVIEW') then next_status:=case act when 'approve' then 'APPROVED' when 'reject' then 'REJECTED' else 'CLARIFICATION_REQUIRED' end;else raise exception 'Illegal review transition' using errcode='22023';end if;
 if act in ('reject','clarify') and length(trim(coalesce(p->>'comment','')))=0 then raise exception 'A reason is required' using errcode='22023';end if;end if;
 update public.procurement_requests q set review_status=next_status,status=case when next_status='ARCHIVED' then 'CANCELLED' when next_status='SUBMITTED' then 'SUBMITTED' when next_status='UNDER_REVIEW' then 'UNDER_REVIEW' else q.status end,submitted_at=case when next_status='SUBMITTED' then coalesce(q.submitted_at,now()) else q.submitted_at end,revision=q.revision+1,updated_at=now() where q.id=r.id;
 perform procurement_private.event(a,r.id,'REQUEST_'||upper(act),coalesce(nullif(trim(p->>'comment'),''),'Request '||replace(next_status,'_',' ')));
 if act='submit' then perform procurement_private.notify(a,r,case when r.review_status='CLARIFICATION_REQUIRED' then 'Request resubmitted' else 'Request submitted' end,r.code||' is ready for review',true);elsif act in ('clarify','approve','reject') then perform procurement_private.notify(a,r,'Request '||lower(next_status),coalesce(p->>'comment',r.code||' review updated'),false);end if;
 return procurement_private.request_json(r.id);end if;
 if p_operation='requests.amend' then
 perform identity_private.require_permission('procurements.amend');if r.owner_id<>a.id or r.review_status in ('DRAFT','REJECTED','ARCHIVED') then raise exception 'Cannot amend request' using errcode='42501';end if;
 if jsonb_typeof(p->'idempotencyKey') is distinct from 'string' or jsonb_typeof(p->'reason') is distinct from 'string' or length(trim(p->>'reason')) not between 1 and 5000 or jsonb_typeof(p->'summary') is distinct from 'string' or length(trim(p->>'summary')) not between 1 and 5000 then raise exception 'Amendment key, reason and summary required' using errcode='22023';end if;
 c:=p->'changes';perform procurement_private.keys(c,array['title','description','descriptionRichText','businessJustification','estimatedBudget','requiredDeliveryDate','requirements']);if c='{}'::jsonb then raise exception 'Changes required' using errcode='22023';end if;perform procurement_private.validate_draft(c);
 -- Proposed submitted content cannot clear mandatory fields.
 if c?'title' and length(trim(c->>'title'))=0 or c?'description' and length(trim(c->>'description'))=0 or c?'businessJustification' and length(trim(c->>'businessJustification'))=0 or c?'estimatedBudget' and c->'estimatedBudget'='null'::jsonb or c?'requiredDeliveryDate' and c->'requiredDeliveryDate'='null'::jsonb then raise exception 'Mandatory fields cannot be cleared' using errcode='22023';end if;
 insert into public.procurement_amendments(organization_id,request_id,number,base_revision,idempotency_key,reason,summary,proposed_title,proposed_description,proposed_rich_text,proposed_justification,proposed_budget,proposed_delivery_date,changes_title,changes_description,changes_rich_text,changes_justification,changes_budget,changes_delivery_date,changes_requirements)
 values(a.organization_id,r.id,(select coalesce(max(x.number),0)+1 from public.procurement_amendments x where x.request_id=r.id),r.revision+1,(p->>'idempotencyKey')::uuid,p->>'reason',p->>'summary',c->>'title',c->>'description',c->>'descriptionRichText',c->>'businessJustification',(c->>'estimatedBudget')::numeric,(c->>'requiredDeliveryDate')::date,c?'title',c?'description',c?'descriptionRichText',c?'businessJustification',c?'estimatedBudget',c?'requiredDeliveryDate',c?'requirements') returning * into m;
 if c?'requirements' then insert into public.procurement_amendment_items(organization_id,amendment_id,position,description) select a.organization_id,m.id,x.ordinality,x.value#>>'{}' from jsonb_array_elements(c->'requirements') with ordinality x(value,ordinality);end if;
 update public.procurement_requests q set revision=q.revision+1,updated_at=now() where q.id=r.id;
 perform procurement_private.event(a,r.id,'AMENDMENT_SUBMITTED',p->>'summary');perform procurement_private.notify(a,r,'Amendment submitted',r.code||': '||(p->>'summary'),true);return procurement_private.request_json(r.id);end if;
 if p_operation='requests.amend_decide' then
 perform identity_private.require_permission('procurements.review');if jsonb_typeof(p->'approve') is distinct from 'boolean' then raise exception 'Boolean decision required' using errcode='22023';end if;
 select * into m from public.procurement_amendments x where x.id=(p->>'amendmentId')::uuid and x.request_id=r.id and x.organization_id=a.organization_id for update;
 if m.id is null or m.status<>'PENDING' or r.review_status in ('DRAFT','REJECTED','ARCHIVED') then raise exception 'Amendment unavailable' using errcode='42501';end if;
 if (p->>'approve')::boolean then
 if m.base_revision<>r.revision then raise exception 'Amendment based on stale content' using errcode='40001';end if;
 old_content:=procurement_private.request_json(r.id,false);
 update public.procurement_requests q set title=case when m.changes_title then m.proposed_title else q.title end,description=case when m.changes_description then m.proposed_description else q.description end,description_rich_text=case when m.changes_rich_text then m.proposed_rich_text else q.description_rich_text end,business_justification=case when m.changes_justification then m.proposed_justification else q.business_justification end,estimated_budget=case when m.changes_budget then m.proposed_budget else q.estimated_budget end,required_delivery_date=case when m.changes_delivery_date then m.proposed_delivery_date else q.required_delivery_date end where q.id=r.id;
 if m.changes_requirements then delete from public.procurement_requirement_items where request_id=r.id;insert into public.procurement_requirement_items(organization_id,request_id,position,description) select a.organization_id,r.id,x.position,x.description from public.procurement_amendment_items x where x.amendment_id=m.id;end if;
 perform identity_private.audit(a.organization_id,a.id,'AMENDMENT_APPLIED','PROCUREMENT_REQUEST',r.id,old_content,procurement_private.request_json(r.id,false));
 else if length(trim(coalesce(p->>'comment','')))=0 then raise exception 'Rejection reason required' using errcode='22023';end if;end if;
 update public.procurement_amendments x set status=case when (p->>'approve')::boolean then 'APPROVED' else 'REJECTED' end,decision_comment=p->>'comment',decided_by=a.id,decided_at=now() where x.id=m.id;
 update public.procurement_requests q set revision=q.revision+1,updated_at=now() where q.id=r.id;
 perform procurement_private.event(a,r.id,'AMENDMENT_DECIDED',case when (p->>'approve')::boolean then 'Amendment approved; published RFP content requires an explicit revision' else 'Amendment rejected: '||(p->>'comment') end);
 perform procurement_private.notify(a,r,'Amendment decision',case when (p->>'approve')::boolean then 'Amendment approved' else 'Amendment rejected' end,false);return procurement_private.request_json(r.id);end if;
 end if;
 if p_operation like 'rfps.%' then
 perform identity_private.require_permission(case when p_operation='rfps.get' then 'rfps.read' when p_operation='rfps.transition' and p->>'action'='publish' then 'rfps.publish' else 'rfps.manage' end);
 if p_operation='rfps.create' then
 r:=procurement_private.require_request((p->>'procurementRequestId')::uuid);if r.review_status<>'APPROVED' then raise exception 'Approved request required' using errcode='22023';end if;
 select * into f from public.rfps x where x.procurement_request_id=r.id;if f.id is not null then return procurement_private.rfp_json(f.id);end if;
 perform procurement_private.text_value(p,'title',255);if p?'title' and length(trim(p->>'title'))=0 then raise exception 'RFP title required' using errcode='22023';end if;
 insert into public.rfps(organization_id,procurement_request_id,title) values(a.organization_id,r.id,coalesce(p->>'title',r.title)) returning * into f;
 insert into public.rfp_sections(organization_id,rfp_id,key,title,position) select a.organization_id,f.id,k,initcap(k),n from unnest(array['overview','objectives','scope','requirements','qualifications','evaluation','submission','timeline','terms']) with ordinality x(k,n);
 insert into public.rfp_versions(organization_id,rfp_id,version_number,title,content,submission_deadline,generated_by_ai,change_summary,author_id) values(a.organization_id,f.id,1,f.title,jsonb_build_object('sections',procurement_private.sections_json(f.id),'criteria',procurement_private.criteria_json(r.id))::text,null,false,'RFP created',a.id);
 update public.procurement_requests q set stage='RFP_GENERATION',status='RFP_IN_PROGRESS',revision=q.revision+1,updated_at=now() where q.id=r.id;
 perform procurement_private.event(a,r.id,'RFP_CREATED','RFP created');return procurement_private.rfp_json(f.id);end if;
 select * into f from public.rfps x where x.id=id and x.organization_id=a.organization_id;if f.id is null then raise exception 'RFP access denied' using errcode='42501';end if;
 if p_operation='rfps.get' then return procurement_private.rfp_json(f.id);end if;
 select * into f from public.rfps x where x.id=id for update;if f.revision<>rev then raise exception 'Stale RFP revision' using errcode='40001';end if;
 if p_operation='rfps.save' then if f.status not in ('DRAFT','UNDER_REVIEW') then raise exception 'RFP is not editable' using errcode='42501';end if;perform procurement_private.save_rfp(a,f,p);return procurement_private.rfp_json(f.id);end if;
 if p_operation='rfps.restore' then
 if f.status not in ('DRAFT','UNDER_REVIEW') then raise exception 'RFP is not editable' using errcode='42501';end if;
 select * into v from public.rfp_versions x where x.id=(p->>'versionId')::uuid and x.rfp_id=f.id and x.organization_id=a.organization_id;if v.id is null then raise exception 'Version unavailable' using errcode='42501';end if;
 c:=v.content::jsonb||jsonb_build_object('title',v.title,'submissionDeadline',v.submission_deadline,'generatedByAi',v.generated_by_ai,'changeSummary',p->>'changeSummary');perform procurement_private.save_rfp(a,f,c);return procurement_private.rfp_json(f.id);end if;
 if p_operation='rfps.transition' then
 act:=p->>'action';r:=procurement_private.require_request(f.procurement_request_id);
 if act='publish' then
 if f.status not in ('DRAFT','UNDER_REVIEW') or r.review_status<>'APPROVED' then raise exception 'RFP not eligible for publication' using errcode='22023';end if;
 if f.submission_deadline is null or f.submission_deadline<=clock_timestamp() or (select count(*) from public.rfp_sections where rfp_id=f.id)<>9 or exists(select 1 from public.rfp_sections where rfp_id=f.id and length(trim(body))=0) or (select coalesce(sum(weight),0) from public.procurement_evaluation_criteria where request_id=r.id)<>100 then raise exception 'Complete sections, future deadline and 100 percent criteria required' using errcode='22023';end if;next_status:='PUBLISHED';
 elsif act='close' and f.status='PUBLISHED' then next_status:='CLOSED';elsif act='begin_revision' and f.status='PUBLISHED' then next_status:='DRAFT';else raise exception 'Illegal RFP transition' using errcode='22023';end if;
 update public.rfps x set status=next_status,revision=x.revision+1,updated_at=now() where x.id=f.id;
 update public.procurement_requests q set stage=case when next_status='PUBLISHED' then 'RFP_PUBLISHED' when next_status='CLOSED' then 'VENDOR_RESPONSES' else 'RFP_GENERATION' end,revision=q.revision+1,updated_at=now() where q.id=r.id;
 perform procurement_private.event(a,r.id,'RFP_'||upper(act),coalesce(nullif(p->>'comment',''),'RFP '||lower(next_status)));perform identity_private.audit(a.organization_id,a.id,'RFP_'||upper(act),'RFP',f.id,null,jsonb_build_object('status',next_status));return procurement_private.rfp_json(f.id);end if;
 end if;
 raise exception 'Unsupported operation' using errcode='22023';
exception when invalid_text_representation or datetime_field_overflow or invalid_datetime_format or numeric_value_out_of_range then raise exception 'Invalid typed input' using errcode='22023';
end $$;
-- Parent inheritance replaces workspace-only guards at every capability boundary.
alter table public.documents drop constraint documents_entity_type_check;
alter table public.documents drop constraint documents_check;
alter table public.documents add constraint document_parent_type check(entity_type in ('WORKSPACE','PROCUREMENT_REQUEST','RFP'));
alter table public.documents add constraint document_workspace_parent check(entity_type<>'WORKSPACE' or entity_id=organization_id);
alter table public.document_upload_reservations add column entity_type text not null default 'WORKSPACE' check(entity_type in ('WORKSPACE','PROCUREMENT_REQUEST','RFP'));
alter table public.document_upload_reservations add column entity_id uuid;
update public.document_upload_reservations set entity_id=organization_id;
alter table public.document_upload_reservations alter column entity_id set not null;
create index document_parent_idx on public.documents(organization_id,entity_type,entity_id) where deleted_at is null;
create function procurement_private.document_allowed(p_type text,p_id uuid,p_action text) returns boolean language plpgsql stable security definer set search_path='' as $$ declare a public.users;r public.procurement_requests;f public.rfps;begin
 a:=identity_private.actor();if a.id is null or p_type is null or p_id is null or p_action is null or p_action not in ('read','upload','version','download') then return false;end if;
 if p_type='WORKSPACE' then return p_id=a.organization_id and identity_private.has_permission('documents.'||p_action);end if;
 if p_type='PROCUREMENT_REQUEST' then
 if not procurement_private.can_read_request(p_id) then return false;end if;
 select * into r from public.procurement_requests where id=p_id and organization_id=a.organization_id;
 if p_action in ('read','download') then return true;end if;
 return r.owner_id=a.id and r.review_status in ('DRAFT','CLARIFICATION_REQUIRED') and identity_private.has_permission('procurements.edit_own');
 elsif p_type='RFP' then select * into f from public.rfps where id=p_id and organization_id=a.organization_id;if f.id is null then return false;end if;
 if p_action in ('read','download') then return identity_private.has_permission('rfps.read');end if;
 return f.status in ('DRAFT','UNDER_REVIEW') and identity_private.has_permission('rfps.manage');end if;return false;end $$;
create or replace function document_private.own_reservation(p_id uuid,p_lock boolean default false) returns public.document_upload_reservations language plpgsql security definer set search_path='' as $$
 declare a public.users;r public.document_upload_reservations;d public.documents;
 begin a:=identity_private.actor();
 if p_lock then select * into r from public.document_upload_reservations where id=p_id for update;else select * into r from public.document_upload_reservations where id=p_id;end if;
 if a.id is null or r.id is null or r.organization_id<>a.organization_id or r.uploaded_by<>a.id or not procurement_private.document_allowed(r.entity_type,r.entity_id,case when r.is_new then 'upload' else 'version' end) then raise exception 'Document access denied' using errcode='42501';end if;
 if not r.is_new then select * into d from public.documents where id=r.document_id and organization_id=a.organization_id and deleted_at is null;if d.id is null or d.entity_type<>r.entity_type or d.entity_id<>r.entity_id then raise exception 'Document unavailable' using errcode='42501';end if;end if;return r;end $$;
drop function public.document_list(integer,integer,text);
create function public.document_list(p_page integer default 1,p_page_size integer default 25,p_search text default '',p_entity_type text default null,p_entity_id uuid default null) returns jsonb language plpgsql stable security definer set search_path='' as $$
 declare a public.users;result jsonb;begin a:=identity_private.actor();if a.id is null then raise exception 'Document access denied' using errcode='42501';end if;
 if p_page is null or p_page<1 or p_page_size is null or p_page_size not between 1 and 100 or length(coalesce(p_search,''))>255 or p_entity_type is not null and p_entity_type not in ('WORKSPACE','PROCUREMENT_REQUEST','RFP') or (p_entity_type is null)<>(p_entity_id is null) then raise exception 'Invalid document filter' using errcode='22023';end if;
 if p_entity_type is not null and not procurement_private.document_allowed(p_entity_type,p_entity_id,'read') then raise exception 'Parent access denied' using errcode='42501';end if;
 with filtered as(select id,uploaded_at from public.documents d where d.organization_id=a.organization_id and d.deleted_at is null and procurement_private.document_allowed(d.entity_type,d.entity_id,'read') and (p_entity_type is null or d.entity_type=p_entity_type and d.entity_id=p_entity_id) and (coalesce(p_search,'')='' or strpos(lower(d.file_name||' '||d.code),lower(p_search))>0)),paged as(select * from filtered order by uploaded_at desc,id limit p_page_size offset (p_page::bigint-1)*p_page_size)
 select jsonb_build_object('items',coalesce((select jsonb_agg(document_private.document_json(id) order by uploaded_at desc,id) from paged),'[]'::jsonb),'total',(select count(*) from filtered)) into result;return result;end $$;
drop function public.document_reserve_upload(text,text,bigint,uuid);
create function public.document_reserve_upload(p_file_name text,p_mime_type text,p_file_size_bytes bigint,p_document_id uuid default null,p_entity_type text default 'WORKSPACE',p_entity_id uuid default null) returns jsonb language plpgsql security definer set search_path='' as $$
 declare a public.users;ext text;r uuid:=gen_random_uuid();d uuid:=coalesce(p_document_id,gen_random_uuid());expected text;parent_type text;parent_id uuid;doc public.documents;
 begin a:=identity_private.actor();if a.id is null then raise exception 'Document access denied' using errcode='42501';end if;perform 1 from public.organizations where id=a.organization_id for update;a:=identity_private.actor();if a.id is null then raise exception 'Document access denied' using errcode='42501';end if;
 parent_type:=p_entity_type;parent_id:=coalesce(p_entity_id,a.organization_id);
 if p_document_id is not null then select * into doc from public.documents where id=d and organization_id=a.organization_id and deleted_at is null;
 if doc.id is null or (p_entity_id is not null and (p_entity_id<>doc.entity_id or p_entity_type<>doc.entity_type)) then raise exception 'Document unavailable' using errcode='42501';end if;parent_type:=doc.entity_type;parent_id:=doc.entity_id;end if;
 if not procurement_private.document_allowed(parent_type,parent_id,case when p_document_id is null then 'upload' else 'version' end) then raise exception 'Parent access denied' using errcode='42501';end if;
 if p_file_name is null or length(p_file_name) not between 1 and 255 or p_file_name ~ '[[:cntrl:]/\\]' or p_file_name in ('.','..') or p_file_size_bytes is null or p_file_size_bytes not between 1 and 52428800 then raise exception 'Invalid upload metadata' using errcode='22023';end if;
 ext:=lower(substring(p_file_name from '\.([^.]+)$'));
 expected:=case ext when 'pdf' then 'application/pdf' when 'docx' then 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' when 'xlsx' then 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' when 'png' then 'image/png' when 'jpg' then 'image/jpeg' when 'jpeg' then 'image/jpeg' end;
 if expected is null or p_mime_type is distinct from expected then raise exception 'Unsupported document type' using errcode='22023';end if;
 insert into public.document_upload_reservations(id,organization_id,document_id,is_new,uploaded_by,file_name,file_extension,mime_type,file_size_bytes,storage_path,entity_type,entity_id) values(r,a.organization_id,d,p_document_id is null,a.id,p_file_name,ext,p_mime_type,p_file_size_bytes,a.organization_id::text||'/'||d::text||'/'||r::text||'.'||ext,parent_type,parent_id);
 return document_private.reservation_json(r);end $$;

create or replace function public.document_versions_list(p_document_id uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
 declare a public.users;result jsonb;
 begin a:=identity_private.actor();
 if not exists(select 1 from public.documents where id=p_document_id and organization_id=a.organization_id and deleted_at is null and procurement_private.document_allowed(entity_type,entity_id,'read')) then raise exception 'Document unavailable' using errcode='42501'; end if;
 select coalesce(jsonb_agg(to_jsonb(v)-'storage_bucket'-'storage_path'-'reservation_id' order by version_number desc),'[]'::jsonb) into result from public.document_versions v where document_id=p_document_id and organization_id=a.organization_id;return result;end $$;

create or replace function public.document_complete_upload(p_reservation_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
 declare r public.document_upload_reservations;a public.users;n integer;v uuid;result jsonb;
 begin a:=identity_private.actor();if a.id is null then raise exception 'Document access denied' using errcode='42501';end if;
 -- Same lock as identity edits: fresh permission checks serialize with revocation.
 perform 1 from public.organizations where id=a.organization_id for update;
 r:=document_private.own_reservation(p_reservation_id,true);
 if r.status='COMPLETED' then return document_private.document_json(r.document_id);end if;
 if r.status<>'VALIDATED' or r.expires_at<=now() then raise exception 'Upload not validated or expired' using errcode='42501';end if;
 if not exists(select 1 from storage.objects where bucket_id=r.storage_bucket and name=r.storage_path and (metadata->>'size')::bigint=r.file_size_bytes and metadata->>'mimetype'=r.mime_type) then raise exception 'Stored object unavailable' using errcode='42501';end if;
 if r.is_new then
 n:=1;insert into public.documents(id,organization_id,entity_type,entity_id,file_name,file_extension,mime_type,file_size_bytes,version_number,uploaded_by,storage_bucket,storage_path) values(r.document_id,r.organization_id,r.entity_type,r.entity_id,r.file_name,r.file_extension,r.mime_type,r.file_size_bytes,n,r.uploaded_by,r.storage_bucket,r.storage_path);
 else
 select version_number+1 into n from public.documents where id=r.document_id and organization_id=r.organization_id and deleted_at is null for update;
 if n is null then raise exception 'Document unavailable' using errcode='42501';end if;
 update public.documents set file_name=r.file_name,file_extension=r.file_extension,mime_type=r.mime_type,file_size_bytes=r.file_size_bytes,storage_bucket=r.storage_bucket,storage_path=r.storage_path,version_number=n,uploaded_by=r.uploaded_by,uploaded_at=now(),updated_at=now() where id=r.document_id;
 end if;
 insert into public.document_versions(organization_id,document_id,reservation_id,version_number,file_name,file_extension,mime_type,file_size_bytes,storage_bucket,storage_path,sha256,uploaded_by) values(r.organization_id,r.document_id,r.id,n,r.file_name,r.file_extension,r.mime_type,r.file_size_bytes,r.storage_bucket,r.storage_path,r.sha256,r.uploaded_by) returning id into v;
 update public.document_upload_reservations set status='COMPLETED',completed_version_id=v where id=r.id;
 result:=document_private.document_json(r.document_id);
 perform identity_private.audit(r.organization_id,a.id,case when r.is_new then 'DOCUMENT_UPLOAD' else 'DOCUMENT_VERSION' end,'DOCUMENT',r.document_id,null,jsonb_build_object('version_id',v,'version_number',n));return result;end $$;

create or replace function public.document_access(p_document_id uuid,p_version_id uuid default null,p_action text default 'VIEW') returns jsonb language plpgsql security definer set search_path='' as $$
 declare a public.users;v public.document_versions;
 begin a:=identity_private.actor();if a.id is null then raise exception 'Document access denied' using errcode='42501';end if;perform 1 from public.organizations where id=a.organization_id for update;a:=identity_private.actor();if a.id is null then raise exception 'Document access denied' using errcode='42501';end if;
 if p_action is null or p_action not in ('VIEW','DOWNLOAD') then raise exception 'Invalid action' using errcode='22023';end if;

 if not exists(select 1 from public.documents where id=p_document_id and organization_id=a.organization_id and deleted_at is null and procurement_private.document_allowed(entity_type,entity_id,case when p_action='DOWNLOAD' then 'download' else 'read' end)) then raise exception 'Document unavailable' using errcode='42501';end if;
 select * into v from public.document_versions where document_id=p_document_id and organization_id=a.organization_id and (p_version_id is null or id=p_version_id) order by version_number desc limit 1;
 if v.id is null then raise exception 'Version unavailable' using errcode='42501';end if;
 insert into public.document_access_logs(organization_id,document_id,version_id,user_id,action) values(a.organization_id,p_document_id,v.id,a.id,p_action);
 return to_jsonb(v)-'reservation_id';end $$;
-- RLS is defense in depth: all access remains narrow SECURITY DEFINER RPCs.
do $$ declare t text;begin foreach t in array array['procurement_requests','procurement_requirement_items','evaluation_criteria_templates','evaluation_criteria_template_items','procurement_evaluation_criteria','procurement_events','procurement_amendments','procurement_amendment_items','rfps','rfp_sections','rfp_versions','procurement_notifications'] loop execute format('alter table public.%I enable row level security',t);execute format('revoke all on public.%I from public,anon,authenticated',t);end loop;end $$;
revoke all on all functions in schema procurement_private from public,anon,authenticated;
revoke all on all sequences in schema procurement_private from public,anon,authenticated;
revoke all on function public.procurement_dispatch(text,jsonb) from public,anon,authenticated;
grant execute on function public.procurement_dispatch(text,jsonb) to authenticated;
revoke all on function public.document_list(integer,integer,text,text,uuid) from public,anon,authenticated;
grant execute on function public.document_list(integer,integer,text,text,uuid) to authenticated;
revoke all on function public.document_reserve_upload(text,text,bigint,uuid,text,uuid) from public,anon,authenticated;
grant execute on function public.document_reserve_upload(text,text,bigint,uuid,text,uuid) to authenticated;
commit;
