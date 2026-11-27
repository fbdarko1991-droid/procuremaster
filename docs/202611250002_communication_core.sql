-- Release 11 core, held for the local Release 10 database chain.
begin;
create schema communication_private;
revoke all on schema communication_private from public,anon,authenticated,service_role;
create sequence communication_private.thread_codes;
create table public.message_threads (
 id uuid primary key default gen_random_uuid(),
 code text not null default ('MSG-'||lpad(nextval('communication_private.thread_codes')::text,8,'0')),
 organization_id uuid not null references public.organizations(id),
 entity_type text not null check(entity_type in ('PROCUREMENT_REQUEST','RFP','PROPOSAL','CONTRACT','PURCHASE_ORDER','INVOICE','RENEWAL','VENDOR','APPROVAL')),
 entity_id uuid not null,
 thread_title varchar(255) not null check(length(trim(thread_title))>0),
 is_vendor_visible boolean not null,
 vendor_id uuid,
 created_by_user_id uuid,
 created_by_vendor_contact_id uuid,
 created_at timestamptz not null default clock_timestamp(),
 updated_at timestamptz not null default clock_timestamp(),
 unique(organization_id,id), unique(organization_id,code),
 foreign key(organization_id,vendor_id) references public.vendors(organization_id,id),
 foreign key(organization_id,created_by_user_id) references public.users(organization_id,id),
 foreign key(organization_id,created_by_vendor_contact_id) references public.vendor_contacts(organization_id,id),
 check(is_vendor_visible=(vendor_id is not null)),
 check(num_nonnulls(created_by_user_id,created_by_vendor_contact_id)=1),
 check(created_by_vendor_contact_id is null or is_vendor_visible)
);
create table public.message_thread_participants (
 organization_id uuid not null,
 thread_id uuid not null,
 user_id uuid not null,
 created_at timestamptz not null default clock_timestamp(),
 primary key(thread_id,user_id),
 foreign key(organization_id,thread_id) references public.message_threads(organization_id,id),
 foreign key(organization_id,user_id) references public.users(organization_id,id)
);
create index message_thread_participants_user_idx on public.message_thread_participants(organization_id,user_id,thread_id);
create index message_threads_parent_idx on public.message_threads(organization_id,entity_type,entity_id,updated_at desc,id desc);
create table public.messages (
 id uuid primary key default gen_random_uuid(),
 organization_id uuid not null,
 thread_id uuid not null,
 sender_type text not null check(sender_type in ('INTERNAL_USER','VENDOR_CONTACT','SYSTEM')),
 sender_user_id uuid,
 sender_vendor_contact_id uuid,
 message_body text not null check(length(trim(message_body)) between 1 and 10000),
 has_attachments boolean not null default false,
 revision integer not null default 1 check(revision>0),
 created_at timestamptz not null default clock_timestamp(),
 updated_at timestamptz not null default clock_timestamp(),
 unique(organization_id,id),
 foreign key(organization_id,thread_id) references public.message_threads(organization_id,id),
 foreign key(organization_id,sender_user_id) references public.users(organization_id,id),
 foreign key(organization_id,sender_vendor_contact_id) references public.vendor_contacts(organization_id,id),
 check((sender_type='INTERNAL_USER')=(sender_user_id is not null)),
 check((sender_type='VENDOR_CONTACT')=(sender_vendor_contact_id is not null))
);
create index messages_thread_idx on public.messages(thread_id,created_at desc,id desc);
create table public.message_reads (
 id uuid primary key default gen_random_uuid(),
 organization_id uuid not null,
 message_id uuid not null,
 reader_user_id uuid,
 reader_vendor_contact_id uuid,
 read_at timestamptz not null default clock_timestamp(),
 created_at timestamptz not null default clock_timestamp(),
 foreign key(organization_id,message_id) references public.messages(organization_id,id),
 foreign key(organization_id,reader_user_id) references public.users(organization_id,id),
 foreign key(organization_id,reader_vendor_contact_id) references public.vendor_contacts(organization_id,id),
 check(num_nonnulls(reader_user_id,reader_vendor_contact_id)=1)
);
create unique index message_reads_user_idx on public.message_reads(message_id,reader_user_id) where reader_user_id is not null;
create unique index message_reads_contact_idx on public.message_reads(message_id,reader_vendor_contact_id) where reader_vendor_contact_id is not null;
create table public.message_edits (
 id uuid primary key default gen_random_uuid(),
 organization_id uuid not null,
 message_id uuid not null,
 old_body text not null,
 old_revision integer not null,
 editor_user_id uuid,
 editor_vendor_contact_id uuid,
 created_at timestamptz not null default clock_timestamp(),
 unique(message_id,old_revision),
 foreign key(organization_id,message_id) references public.messages(organization_id,id),
 foreign key(organization_id,editor_user_id) references public.users(organization_id,id),
 foreign key(organization_id,editor_vendor_contact_id) references public.vendor_contacts(organization_id,id),
 check(num_nonnulls(editor_user_id,editor_vendor_contact_id)=1)
);
create table public.activity_feed_events (
 id uuid primary key default gen_random_uuid(),
 organization_id uuid not null,
 entity_type text not null,
 entity_id uuid not null,
 event_type varchar(100) not null,
 event_title varchar(255) not null,
 event_description text not null,
 thread_id uuid not null,
 triggered_by_user_id uuid,
 triggered_by_vendor_contact_id uuid,
 event_timestamp timestamptz not null default clock_timestamp(),
 created_at timestamptz not null default clock_timestamp(),
 foreign key(organization_id,thread_id) references public.message_threads(organization_id,id),
 foreign key(organization_id,triggered_by_user_id) references public.users(organization_id,id),
 foreign key(organization_id,triggered_by_vendor_contact_id) references public.vendor_contacts(organization_id,id),
 check(num_nonnulls(triggered_by_user_id,triggered_by_vendor_contact_id)=1)
);
create index activity_feed_parent_idx on public.activity_feed_events(organization_id,entity_type,entity_id,event_timestamp desc,id desc);
create table communication_private.write_keys (
 organization_id uuid not null references public.organizations(id),
 actor_user_id uuid,
 actor_contact_id uuid,
 key uuid not null,
 operation text not null,
 payload jsonb not null,
 result jsonb not null,
 foreign key(organization_id,actor_user_id) references public.users(organization_id,id),
 foreign key(organization_id,actor_contact_id) references public.vendor_contacts(organization_id,id),
 check(num_nonnulls(actor_user_id,actor_contact_id)=1)
);
create unique index communication_internal_write_retry_idx on communication_private.write_keys(organization_id,actor_user_id,key) where actor_user_id is not null;
create unique index communication_vendor_write_retry_idx on communication_private.write_keys(organization_id,actor_contact_id,key) where actor_contact_id is not null;

alter table public.message_threads enable row level security;
alter table public.messages enable row level security;
alter table public.message_thread_participants enable row level security;
alter table public.message_reads enable row level security;
alter table public.message_edits enable row level security;
alter table public.activity_feed_events enable row level security;
revoke all on public.message_threads,public.message_thread_participants,public.messages,public.message_reads,public.message_edits,public.activity_feed_events from public,anon,authenticated,service_role;
create trigger message_threads_no_delete before delete or truncate on public.message_threads for each statement execute function identity_private.immutable();
create trigger message_thread_participants_immutable before update or delete or truncate on public.message_thread_participants for each statement execute function identity_private.immutable();
create trigger messages_no_delete before delete or truncate on public.messages for each statement execute function identity_private.immutable();
create trigger message_reads_immutable before update or delete or truncate on public.message_reads for each statement execute function identity_private.immutable();
create trigger message_edits_immutable before update or delete or truncate on public.message_edits for each statement execute function identity_private.immutable();
create trigger activity_feed_immutable before update or delete or truncate on public.activity_feed_events for each statement execute function identity_private.immutable();

-- Explicit subject lookups are private. They allow notification recipients to be
-- checked with the same rules as callers without changing JWT state.
create function communication_private.internal_identity(p_user_id uuid) returns public.users
language sql stable security definer set search_path='' as $$
 select u from public.users u join public.organizations o on o.id=u.organization_id
 where u.id=p_user_id and u.status='ACTIVE' and u.deleted_at is null and o.status='ACTIVE' and o.deleted_at is null
 and not exists (
   select 1 from public.user_roles ur join public.roles r on r.id=ur.role_id and r.organization_id=ur.organization_id
   where ur.user_id=u.id and ur.organization_id=u.organization_id and r.is_system_role and r.code='VENDOR'
 )
$$;
create function communication_private.internal_permission(p_actor public.users,p_permission text) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.user_roles ur join public.role_permissions rp on rp.role_id=ur.role_id and rp.organization_id=ur.organization_id
 join public.permissions p on p.id=rp.permission_id
 where ur.user_id=p_actor.id and ur.organization_id=p_actor.organization_id and p.code=p_permission)
$$;
create function communication_private.vendor_identity(p_contact_id uuid) returns public.vendor_contacts
language sql stable security definer set search_path='' as $$
 select c from public.vendor_contacts c
 join public.vendors v on v.id=c.vendor_id and v.organization_id=c.organization_id
 join public.organizations o on o.id=c.organization_id
 where c.id=p_contact_id and c.supabase_auth_id is not null and c.status='ACTIVE' and v.status='ACTIVE'
 and v.onboarding_date is not null and v.deleted_at is null and o.status='ACTIVE' and o.deleted_at is null
 and not exists(select 1 from public.users u where u.supabase_auth_id=c.supabase_auth_id)
 and exists(select 1 from public.role_permissions rp join public.permissions p on p.id=rp.permission_id
 where rp.role_id=c.role_id and rp.organization_id=c.organization_id and p.code='vendor.portal')
$$;
create function communication_private.vendor_permission(p_actor public.vendor_contacts,p_permission text) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.role_permissions rp join public.permissions p on p.id=rp.permission_id
 where rp.role_id=p_actor.role_id and rp.organization_id=p_actor.organization_id and p.code=p_permission)
$$;

create function communication_private.parent_permission(p_type text) returns text
language sql immutable set search_path='' as $$
 select case p_type when 'RFP' then 'rfps.read' when 'PROPOSAL' then 'proposals.read'
 when 'CONTRACT' then 'contracts.read' when 'PURCHASE_ORDER' then 'purchase_orders.read'
 when 'INVOICE' then 'invoices.read' when 'RENEWAL' then 'renewals.read'
 when 'VENDOR' then 'vendors.read' when 'APPROVAL' then 'approvals.read' end
$$;
create function communication_private.internal_parent(p_type text,p_id uuid,p_actor public.users) returns boolean
language plpgsql stable security definer set search_path='' as $$
declare perm text:=communication_private.parent_permission(p_type); contract_id uuid;
begin
 if p_actor.id is null then return false; end if;
 if p_type='PROCUREMENT_REQUEST' then
   return exists(select 1 from public.procurement_requests q
     where q.id=p_id and q.organization_id=p_actor.organization_id and q.deleted_at is null and
     ((q.owner_id=p_actor.id and communication_private.internal_permission(p_actor,'procurements.read_own')) or
      (q.review_status<>'DRAFT' and communication_private.internal_permission(p_actor,'procurements.read_all'))));
 end if;
 if not communication_private.internal_permission(p_actor,perm) then return false; end if;
 case p_type
  when 'RFP' then return exists(select 1 from public.rfps f join public.procurement_requests q on q.id=f.procurement_request_id
    where f.id=p_id and f.organization_id=p_actor.organization_id and q.deleted_at is null);
  when 'PROPOSAL' then return exists(select 1 from public.proposals p where p.id=p_id and p.organization_id=p_actor.organization_id
    and p.deleted_at is null and p.current_version_number>0);
  when 'VENDOR' then return exists(select 1 from public.vendors v where v.id=p_id and v.organization_id=p_actor.organization_id and v.deleted_at is null);
  when 'APPROVAL' then
    return exists(select 1 from public.workflow_instances w where w.id=p_id and w.organization_id=p_actor.organization_id and (
      approval_private.user_role(p_actor.organization_id,p_actor.id,'PROCUREMENT_MANAGER',perm)
      or w.finance_approver_id=p_actor.id and approval_private.user_role(p_actor.organization_id,p_actor.id,'FINANCE_APPROVER',perm)
      or w.department_head_id=p_actor.id and approval_private.user_role(p_actor.organization_id,p_actor.id,'DEPARTMENT_HEAD',perm) and
        exists(select 1 from public.departments d where d.id=w.department_id and d.organization_id=p_actor.organization_id
          and d.department_head_id=p_actor.id and d.status='ACTIVE' and d.deleted_at is null)));
  when 'CONTRACT' then contract_id:=p_id;
  when 'PURCHASE_ORDER' then select po.contract_id into contract_id from public.purchase_orders po where po.id=p_id and po.organization_id=p_actor.organization_id;
  when 'INVOICE' then select i.contract_id into contract_id from public.invoices i where i.id=p_id and i.organization_id=p_actor.organization_id;
  when 'RENEWAL' then select n.contract_id into contract_id from public.renewal_cases n where n.id=p_id and n.organization_id=p_actor.organization_id;
  else return false;
 end case;
 return exists(select 1 from public.contracts c join public.procurement_requests q on q.id=c.procurement_request_id
   where c.id=contract_id and c.organization_id=p_actor.organization_id and q.deleted_at is null and (
     approval_private.user_role(p_actor.organization_id,p_actor.id,'PROCUREMENT_MANAGER',perm)
     or approval_private.user_role(p_actor.organization_id,p_actor.id,'FINANCE_APPROVER',perm)
     or approval_private.user_role(p_actor.organization_id,p_actor.id,'DEPARTMENT_HEAD',perm) and (
       p_type<>'RENEWAL' and q.owner_id=p_actor.id or
       exists(select 1 from public.departments d where d.id=q.department_id and d.organization_id=p_actor.organization_id
         and d.department_head_id=p_actor.id and d.status='ACTIVE' and d.deleted_at is null))));
end$$;

-- Each row represents a current, individual external audience. An internal user
-- may start a vendor thread only when the record resolves to one audience.
create function communication_private.parent_vendors(p_type text,p_id uuid,p_org uuid) returns setof uuid
language sql stable security definer set search_path='' as $$
 select v.id from public.vendors v where v.organization_id=p_org and v.deleted_at is null
 and v.status='ACTIVE' and v.onboarding_date is not null
 and case p_type
 when 'VENDOR' then v.id=p_id
 when 'RFP' then exists(select 1 from public.vendor_invitations i join public.rfps f on f.id=i.rfp_id
   where i.organization_id=p_org and i.rfp_id=p_id and i.vendor_id=v.id and f.published_package_id is not null and i.invitation_status<>'DECLINED')
 when 'PROPOSAL' then exists(select 1 from public.proposals p join public.vendor_invitations i on i.id=p.invitation_id
   where p.id=p_id and p.organization_id=p_org and p.vendor_id=v.id and p.current_version_number>0 and p.deleted_at is null
   and i.vendor_id=v.id and i.invitation_status<>'DECLINED')
 when 'PURCHASE_ORDER' then exists(select 1 from public.purchase_orders po where po.id=p_id and po.organization_id=p_org
   and po.vendor_id=v.id and po.published_version_number>0)
 when 'INVOICE' then exists(select 1 from public.invoices i where i.id=p_id and i.organization_id=p_org and i.vendor_id=v.id)
 else false end
$$;
create function communication_private.vendor_parent(p_type text,p_id uuid,p_actor public.vendor_contacts) returns boolean
language sql stable security definer set search_path='' as $$
 select p_actor.id is not null and communication_private.vendor_permission(p_actor,case p_type
   when 'VENDOR' then 'vendor.portal' when 'RFP' then 'vendor.invitations.read' when 'PROPOSAL' then 'vendor.proposals.read'
   when 'PURCHASE_ORDER' then 'vendor.purchase_orders.read' when 'INVOICE' then 'vendor.invoices.read' end)
 and exists(select 1 from communication_private.parent_vendors(p_type,p_id,p_actor.organization_id) v(id) where v.id=p_actor.vendor_id)
$$;
create function communication_private.internal_participant(p_thread_id uuid,p_user_id uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.message_threads t
 cross join communication_private.internal_identity(p_user_id) a
 where t.id=p_thread_id and t.organization_id=a.organization_id and communication_private.internal_parent(t.entity_type,t.entity_id,a)
 and ((not t.is_vendor_visible and exists(select 1 from public.message_thread_participants member
     where member.organization_id=t.organization_id and member.thread_id=t.id and member.user_id=a.id)) or (t.is_vendor_visible and
   approval_private.user_role(a.organization_id,a.id,'PROCUREMENT_MANAGER',communication_private.parent_permission(t.entity_type))
   and exists(select 1 from communication_private.parent_vendors(t.entity_type,t.entity_id,t.organization_id) v(id) where v.id=t.vendor_id))))
$$;
create function communication_private.vendor_participant(p_thread_id uuid,p_contact_id uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.message_threads t
 cross join communication_private.vendor_identity(p_contact_id) c
 where t.id=p_thread_id and t.organization_id=c.organization_id and t.is_vendor_visible and t.vendor_id=c.vendor_id
 and communication_private.vendor_parent(t.entity_type,t.entity_id,c))
$$;
create function communication_private.can_access_thread(p_thread_id uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select communication_private.internal_participant(p_thread_id,(identity_private.actor()).id)
     or communication_private.vendor_participant(p_thread_id,(vendor_private.actor()).id)
$$;
create function communication_private.thread_for_actor(p_thread_id uuid) returns public.message_threads
language plpgsql security definer set search_path='' as $$
declare thread public.message_threads; actor_org uuid;
begin
 actor_org:=coalesce((identity_private.actor()).organization_id,(vendor_private.actor()).organization_id);
 perform 1 from public.organizations o where o.id=actor_org for update;
 if not communication_private.can_access_thread(p_thread_id) then
   raise exception 'Conversation unavailable' using errcode='42501';
 end if;
 select t.* into thread from public.message_threads t where t.id=p_thread_id for update;
 return thread;
end$$;

create function communication_private.write_event(p_thread public.message_threads,p_type text,p_title text,p_user_id uuid,p_contact_id uuid)
returns void language sql security definer set search_path='' as $$
 insert into public.activity_feed_events(organization_id,entity_type,entity_id,event_type,event_title,event_description,thread_id,triggered_by_user_id,triggered_by_vendor_contact_id)
 values(p_thread.organization_id,p_thread.entity_type,p_thread.entity_id,p_type,p_title,p_title,p_thread.id,p_user_id,p_contact_id)
$$;

-- Reuse prior append-only business histories without copying domain tables or
-- inferring a false record activity. Vendor-visible legacy descriptions are
-- limited to generic state changes so internal notes cannot leak.
create view communication_private.legacy_activity as
 select e.id,e.organization_id,'PROCUREMENT_REQUEST'::text entity_type,e.request_id entity_id,e.type::text,
        e.description,e.actor_id actor_user_id,null::uuid actor_contact_id,e.created_at happened_at,false vendor_safe
 from public.procurement_events e
 union all
 select v.id,v.organization_id,'RFP',v.rfp_id,'RFP_VERSION',v.change_summary,v.author_id,null,v.created_at,false
 from public.rfp_versions v
 union all
 select e.id,e.organization_id,'PROPOSAL',e.proposal_id,e.event_type,e.event_description,e.triggered_by_user_id,
        e.triggered_by_contact_id,e.event_timestamp,e.event_type in ('PROPOSAL_SUBMITTED','PROPOSAL_WITHDRAWN')
 from public.proposal_timeline_events e
 union all
 select e.id,e.organization_id,'APPROVAL',e.workflow_instance_id,e.event_type,e.event_description,e.triggered_by_user_id,null,e.event_timestamp,false
 from public.workflow_timeline_events e
 union all
 select e.id,e.organization_id,
   case when e.invoice_id is not null then 'INVOICE' when e.purchase_order_id is not null then 'PURCHASE_ORDER' else 'CONTRACT' end,
   coalesce(e.invoice_id,e.purchase_order_id,e.contract_id),e.type,e.description,e.actor_user_id,e.actor_contact_id,e.created_at,
   e.type in ('PO_ISSUED','PO_ACKNOWLEDGED','PO_COMPLETE','PO_CANCEL','INVOICE_RECEIVED','INVOICE_STATUS')
 from public.operations_events e
 union all
 select e.id,e.organization_id,'RENEWAL',e.renewal_case_id,e.event_type,e.event_description,e.actor_id,null,e.event_timestamp,false
 from public.vendor_performance_timeline_events e where e.renewal_case_id is not null
 union all
 select e.id,e.organization_id,'VENDOR',e.vendor_id,e.type,e.description,e.actor_user_id,e.actor_vendor_contact_id,e.created_at,false
 from public.vendor_events e
 union all
 select e.id,e.organization_id,'PROCUREMENT_REQUEST',run.procurement_id,'AI_EVALUATION_COMPLETED',
        'An AI evaluation completed for this request.',e.actor_id,null,e.created_at,false
 from public.ai_events e join public.vendor_evaluation_runs run on run.id=e.entity_id and run.organization_id=e.organization_id
 where e.type='SCORED' and identity_private.has_permission('evaluations.read');

create function communication_private.activity(p_type text,p_id uuid,p_org uuid,p_vendor boolean,p_time timestamptz,p_key uuid,p_limit integer)
returns jsonb language sql stable security definer set search_path='' as $$
 with events as (
   select e.id,e.type,initcap(replace(e.type,'_',' ')) title,
          case when p_vendor then initcap(replace(e.type,'_',' ')) else e.description end description,
          e.actor_user_id,e.actor_contact_id,e.happened_at
   from communication_private.legacy_activity e
   where e.organization_id=p_org and e.entity_type=p_type and e.entity_id=p_id and (not p_vendor or e.vendor_safe)
   union all
   select e.id,e.event_type,e.event_title,e.event_description,e.triggered_by_user_id,
          e.triggered_by_vendor_contact_id,e.event_timestamp
   from public.activity_feed_events e
   where e.organization_id=p_org and e.entity_type=p_type and e.entity_id=p_id
     and communication_private.can_access_thread(e.thread_id)
 ), selected as (
   select * from events e where (e.happened_at,e.id)<(p_time,p_key)
   order by e.happened_at desc,e.id desc limit p_limit+1
 ), page as (
   select * from selected order by happened_at desc,id desc limit p_limit
 ), more as (
   select count(*)>p_limit has_more from selected
 )
 select jsonb_build_object(
   'items',coalesce((select jsonb_agg(jsonb_build_object('id',e.id,'type',e.type,'title',e.title,'description',e.description,
     'actorName',case when p_vendor and u.id is not null then 'Procurement team' else coalesce(u.first_name||' '||u.last_name,c.first_name||' '||c.last_name,'System') end,
     'createdAt',e.happened_at) order by e.happened_at desc,e.id desc)
     from page e left join public.users u on u.id=e.actor_user_id and u.organization_id=p_org
     left join public.vendor_contacts c on c.id=e.actor_contact_id and c.organization_id=p_org),'[]'::jsonb),
   'hasMore',more.has_more,
   'nextCursor',case when more.has_more then (select happened_at::text||'|'||id from page order by happened_at,id limit 1) end)
 from more
$$;
create function communication_private.message_page(p_thread public.message_threads,p_user_id uuid,p_contact_id uuid,p_time timestamptz,p_key uuid,p_limit integer)
returns jsonb language sql stable security definer set search_path='' as $$
 with selected as (
   select m.* from public.messages m where m.thread_id=p_thread.id and m.organization_id=p_thread.organization_id
     and (m.created_at,m.id)<(p_time,p_key)
   order by m.created_at desc,m.id desc limit p_limit+1
 ), page as (
   select * from selected order by created_at desc,id desc limit p_limit
 ), more as (
   select count(*)>p_limit has_more from selected
 )
 select jsonb_build_object(
  'items',coalesce((select jsonb_agg(jsonb_build_object(
    'id',m.id,'body',m.message_body,'senderType',m.sender_type,
    'senderName',coalesce(u.first_name||' '||u.last_name,c.first_name||' '||c.last_name,'System'),
    'createdAt',m.created_at,'updatedAt',m.updated_at,'revision',m.revision,
    'isMine',coalesce(m.sender_user_id=p_user_id or m.sender_vendor_contact_id=p_contact_id,false),
    'readAt',r.read_at,
    'recipientReadAt',case when m.sender_user_id=p_user_id or m.sender_vendor_contact_id=p_contact_id then
      (select min(receipt.read_at) from public.message_reads receipt
       where receipt.organization_id=m.organization_id and receipt.message_id=m.id
       and ((receipt.reader_user_id is not null and receipt.reader_user_id is distinct from p_user_id)
         or (receipt.reader_vendor_contact_id is not null and receipt.reader_vendor_contact_id is distinct from p_contact_id)))
    end,
    'attachments',coalesce((select jsonb_agg(jsonb_build_object('id',d.id,'fileName',d.file_name) order by d.created_at,d.id)
       from public.documents d where d.organization_id=m.organization_id and d.entity_id=m.id
         and d.entity_type='MESSAGE_ATTACHMENT' and d.document_type='THREAD_ATTACHMENT' and d.deleted_at is null),'[]'::jsonb)
   ) order by m.created_at desc,m.id desc)
   from page m
   left join public.users u on u.id=m.sender_user_id and u.organization_id=m.organization_id
   left join public.vendor_contacts c on c.id=m.sender_vendor_contact_id and c.organization_id=m.organization_id
   left join public.message_reads r on r.message_id=m.id and r.organization_id=m.organization_id
       and (r.reader_user_id=p_user_id or r.reader_vendor_contact_id=p_contact_id)),
   '[]'::jsonb),
  'hasMore',more.has_more,'canReply',true,
  'nextCursor',case when more.has_more then (select created_at::text||'|'||id from page order by created_at,id limit 1) end)
 from more
$$;

create function public.communication_dispatch(p_operation text,p_payload jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 a public.users; c public.vendor_contacts; org uuid; parent_type text; parent_id uuid;
 thread public.message_threads; message public.messages; result jsonb; prior communication_private.write_keys;
 allowed text[]; request_key uuid; vendor_ids uuid[]; audience_id uuid; shared boolean; can_share boolean:=false;
 page_size integer:=30; cursor_time timestamptz:='infinity'; cursor_key uuid:='ffffffff-ffff-ffff-ffff-ffffffffffff';
 cursor_text text; body text; title text; ids uuid[]; recipient_ids uuid[]; recipients jsonb;
begin
 allowed:=case p_operation
   when 'threads.list' then array['entityType','entityId']
   when 'threads.create' then array['entityType','entityId','title','vendorVisible','body','idempotencyKey','recipientIds']
   when 'messages.list' then array['threadId','before','limit']
   when 'messages.send' then array['threadId','body','idempotencyKey']
   when 'messages.edit' then array['threadId','messageId','body','expectedRevision']
   when 'messages.read' then array['threadId','messageIds']
   when 'activity.list' then array['entityType','entityId','before','limit']
 end;
 if allowed is null then raise exception 'Unknown communication operation' using errcode='22023'; end if;
 perform procurement_private.keys(p_payload,allowed);
 a:=identity_private.actor();
 c:=communication_private.vendor_identity((vendor_private.actor()).id);
 org:=coalesce(a.organization_id,c.organization_id);
 if org is null then raise exception 'Communication access denied' using errcode='42501'; end if;
 -- Share revocation and audience changes with the established organization lock.
 perform 1 from public.organizations o where o.id=org for update;
 a:=identity_private.actor();
 c:=communication_private.vendor_identity((vendor_private.actor()).id);
 if coalesce(a.organization_id,c.organization_id) is distinct from org then
   raise exception 'Communication access denied' using errcode='42501';
 end if;

 if p_operation in ('threads.list','threads.create','activity.list') then
   parent_type:=p_payload->>'entityType';
   parent_id:=(p_payload->>'entityId')::uuid;
   if parent_type is null or parent_id is null or not communication_private.internal_parent(parent_type,parent_id,a)
      and not communication_private.vendor_parent(parent_type,parent_id,c) then
     raise exception 'Record unavailable' using errcode='42501';
   end if;
   if c.id is not null then
     can_share:=true;
     audience_id:=c.vendor_id;
   elsif approval_private.user_role(org,a.id,'PROCUREMENT_MANAGER',communication_private.parent_permission(parent_type)) then
     select array_agg(v.id) into vendor_ids from communication_private.parent_vendors(parent_type,parent_id,org) v(id);
     can_share:=coalesce(cardinality(vendor_ids)=1,false);
     if can_share then audience_id:=vendor_ids[1]; end if;
   end if;
 else
   thread:=communication_private.thread_for_actor((p_payload->>'threadId')::uuid);
 end if;

 if p_operation in ('messages.list','activity.list') then
   if p_payload?'limit' then
     if jsonb_typeof(p_payload->'limit') is distinct from 'number' or p_payload->>'limit' !~ '^[1-9][0-9]?$' then
       raise exception 'Invalid page size' using errcode='22023';
     end if;
     page_size:=(p_payload->>'limit')::integer;
     if page_size>50 then raise exception 'Invalid page size' using errcode='22023'; end if;
   end if;
   if p_payload?'before' then
     cursor_text:=p_payload->>'before';
     if cursor_text is null or length(cursor_text)>100 or length(cursor_text)-length(replace(cursor_text,'|',''))<>1
        or split_part(cursor_text,'|',1) !~ '^\d{4}-\d{2}-\d{2} ' then
       raise exception 'Invalid page cursor' using errcode='22023';
     end if;
     cursor_time:=split_part(cursor_text,'|',1)::timestamptz;
     cursor_key:=split_part(cursor_text,'|',2)::uuid;
   end if;
 end if;

 if p_operation='threads.list' then
   if a.id is not null then
     select coalesce(jsonb_agg(jsonb_build_object('id',u.id,'name',u.first_name||' '||u.last_name)
       order by lower(u.first_name||' '||u.last_name),u.id),'[]'::jsonb)
     into recipients
     from public.users account cross join lateral communication_private.internal_identity(account.id) u
     where account.organization_id=org and account.id<>a.id and communication_private.internal_parent(parent_type,parent_id,u);
   end if;
   select jsonb_build_object('items',coalesce(jsonb_agg(jsonb_build_object(
      'id',t.id,'title',t.thread_title,'vendorVisible',t.is_vendor_visible,'createdAt',t.created_at,'updatedAt',t.updated_at
     ) order by t.updated_at desc,t.id desc),'[]'::jsonb),'canCreateInternal',a.id is not null,'canCreateVendor',can_share,'eligibleRecipients',coalesce(recipients,'[]'::jsonb))
     into result
   from public.message_threads t where t.organization_id=org and t.entity_type=parent_type and t.entity_id=parent_id
     and communication_private.can_access_thread(t.id);
   return result;
 elsif p_operation='messages.list' then
   return communication_private.message_page(thread,a.id,c.id,cursor_time,cursor_key,page_size);
 elsif p_operation='activity.list' then
   return communication_private.activity(parent_type,parent_id,org,c.id is not null,cursor_time,cursor_key,page_size);
 end if;

 if p_operation in ('threads.create','messages.send','messages.edit') then
   body:=p_payload->>'body';
   if jsonb_typeof(p_payload->'body') is distinct from 'string' or nullif(trim(body),'') is null or length(body)>10000 then
     raise exception 'Message text is required' using errcode='22023';
   end if;
 end if;
 if p_operation='threads.create' then
   title:=p_payload->>'title';
   if jsonb_typeof(p_payload->'title') is distinct from 'string' or nullif(trim(title),'') is null or length(title)>255
      or jsonb_typeof(p_payload->'vendorVisible') is distinct from 'boolean' then
     raise exception 'Title and conversation visibility are required' using errcode='22023';
   end if;
   shared:=(p_payload->>'vendorVisible')::boolean;
   if p_payload?'recipientIds' then
     if jsonb_typeof(p_payload->'recipientIds') is distinct from 'array' then
       raise exception 'Invalid recipient list' using errcode='22023';
     end if;
     if jsonb_array_length(p_payload->'recipientIds')>50
        or (shared and jsonb_array_length(p_payload->'recipientIds')>0) then
       raise exception 'Invalid recipient list' using errcode='22023';
     end if;
     select array_agg(distinct value::uuid) into recipient_ids from jsonb_array_elements_text(p_payload->'recipientIds');
     if exists(select 1 from unnest(recipient_ids) recipient(id)
       where not communication_private.internal_parent(parent_type,parent_id,communication_private.internal_identity(recipient.id))) then
       raise exception 'Recipient cannot access the record' using errcode='42501';
     end if;
   end if;
   if (shared and not can_share) or (not shared and c.id is not null) then
      raise exception 'Conversation audience unavailable' using errcode='42501';
   end if;
 end if;
 if p_operation in ('threads.create','messages.send') then
   request_key:=(p_payload->>'idempotencyKey')::uuid;
   if request_key is null then raise exception 'Idempotency key required' using errcode='22023'; end if;
   select k.* into prior from communication_private.write_keys k
   where k.organization_id=org and k.key=request_key and (k.actor_user_id=a.id or k.actor_contact_id=c.id);
   if found then
     if prior.operation<>p_operation or prior.payload<>p_payload then
       raise exception 'Idempotency key already used for a different message' using errcode='PT409';
     end if;
     if not communication_private.can_access_thread(coalesce(thread.id,(prior.result->>'id')::uuid)) then
       raise exception 'Conversation unavailable' using errcode='42501';
     end if;
     return prior.result;
   end if;
 end if;

 if p_operation='threads.create' then
   insert into public.message_threads(organization_id,entity_type,entity_id,thread_title,is_vendor_visible,vendor_id,created_by_user_id,created_by_vendor_contact_id)
   values(org,parent_type,parent_id,trim(title),shared,case when shared then audience_id end,a.id,c.id)
   returning * into thread;
   if not shared then
     insert into public.message_thread_participants(organization_id,thread_id,user_id)
     select org,thread.id,recipient.id from unnest(array_append(coalesce(recipient_ids,'{}'::uuid[]),a.id)) recipient(id)
     on conflict do nothing;
   end if;
   perform communication_private.write_event(thread,'THREAD_CREATED','Conversation started',a.id,c.id);
 end if;
 if p_operation in ('threads.create','messages.send') then
   insert into public.messages(organization_id,thread_id,sender_type,sender_user_id,sender_vendor_contact_id,message_body)
   values(org,thread.id,case when a.id is not null then 'INTERNAL_USER' else 'VENDOR_CONTACT' end,a.id,c.id,body)
   returning * into message;
   update public.message_threads t set updated_at=message.created_at where t.id=thread.id;
   perform communication_private.write_event(thread,'MESSAGE_SENT','Message sent',a.id,c.id);
   result:=case when p_operation='threads.create' then jsonb_build_object('id',thread.id,'messageId',message.id)
                else jsonb_build_object('id',message.id) end;
   insert into communication_private.write_keys(organization_id,actor_user_id,actor_contact_id,key,operation,payload,result)
   values(org,a.id,c.id,request_key,p_operation,p_payload,result);
   return result;
 elsif p_operation='messages.edit' then
   if jsonb_typeof(p_payload->'expectedRevision') is distinct from 'number' or p_payload->>'expectedRevision' !~ '^[1-9][0-9]{0,8}$' then
     raise exception 'Current message revision is required' using errcode='22023';
   end if;
   select m.* into message from public.messages m where m.id=(p_payload->>'messageId')::uuid and m.thread_id=thread.id and m.organization_id=org
     and (m.sender_user_id=a.id or m.sender_vendor_contact_id=c.id) for update;
   if not found then raise exception 'Message unavailable for editing' using errcode='42501'; end if;
   if message.revision<>(p_payload->>'expectedRevision')::integer then raise exception 'Message changed' using errcode='PT409'; end if;
   if message.message_body<>body then
     insert into public.message_edits(organization_id,message_id,old_body,old_revision,editor_user_id,editor_vendor_contact_id)
     values(org,message.id,message.message_body,message.revision,a.id,c.id);
     update public.messages m set message_body=body,revision=m.revision+1,updated_at=clock_timestamp() where m.id=message.id;
     perform communication_private.write_event(thread,'MESSAGE_EDITED','Message edited',a.id,c.id);
   end if;
   return jsonb_build_object('id',message.id);
 elsif p_operation='messages.read' then
   if jsonb_typeof(p_payload->'messageIds') is distinct from 'array' then
     raise exception 'Message IDs required' using errcode='22023';
   end if;
   if jsonb_array_length(p_payload->'messageIds') not between 1 and 100 then
     raise exception 'Invalid read receipt count' using errcode='22023';
   end if;
   select array_agg(distinct value::uuid) into ids from jsonb_array_elements_text(p_payload->'messageIds');
   if exists(select 1 from unnest(ids) x(id) where not exists(select 1 from public.messages m
      where m.id=x.id and m.thread_id=thread.id and m.organization_id=org)) then
     raise exception 'Message unavailable' using errcode='42501';
   end if;
   insert into public.message_reads(organization_id,message_id,reader_user_id,reader_vendor_contact_id)
   select org,x.id,a.id,c.id from unnest(ids) x(id) on conflict do nothing;
   return jsonb_build_object('ok',true);
 end if;
 raise exception 'Unknown communication operation' using errcode='22023';
end$$;
revoke all on all functions in schema communication_private from public,anon,authenticated,service_role;
revoke all on function public.communication_dispatch(text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.communication_dispatch(text,jsonb) to authenticated;
commit;
