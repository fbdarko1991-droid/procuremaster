-- Held Release 11. Apply after communication_core on an isolated database.
begin;
create schema notification_private;
revoke all on schema notification_private from public, anon, authenticated, service_role;

create table public.notifications (
  id uuid primary key references public.procurement_notifications(id),
  code text not null unique default ('NTF-' || gen_random_uuid()),
  organization_id uuid not null references public.organizations(id),
  notification_type text not null,
  category text not null,
  title text not null,
  message text not null,
  href text not null,
  entity_type text,
  entity_id uuid,
  thread_id uuid references public.message_threads(id),
  priority text not null check (priority in ('LOW','MEDIUM','HIGH','CRITICAL')),
  created_at timestamptz not null,
  unique(organization_id,id)
);
create table public.notification_recipients (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  notification_id uuid not null unique,
  recipient_user_id uuid,
  recipient_vendor_contact_id uuid,
  read_at timestamptz,
  archived_at timestamptz,
  created_at timestamptz not null,
  check (num_nonnulls(recipient_user_id,recipient_vendor_contact_id)=1),
  foreign key(organization_id,notification_id) references public.notifications(organization_id,id),
  foreign key(organization_id,recipient_user_id) references public.users(organization_id,id),
  foreign key(organization_id,recipient_vendor_contact_id) references public.vendor_contacts(organization_id,id)
);
create table public.notification_delivery_logs (
  id uuid primary key default gen_random_uuid(),
  notification_id uuid not null references public.notifications(id),
  recipient_id uuid not null references public.notification_recipients(id),
  recipient_user_id uuid references public.users(id),
  recipient_vendor_contact_id uuid references public.vendor_contacts(id),
  delivery_status text not null check (delivery_status in ('QUEUED','DELIVERED','FAILED')),
  delivered_at timestamptz,
  created_at timestamptz not null default now()
);
create table public.notification_audit_events (
  id uuid primary key default gen_random_uuid(),
  notification_id uuid not null references public.notifications(id),
  recipient_id uuid not null references public.notification_recipients(id),
  event_type text not null check(event_type in ('GENERATED','READ','ARCHIVED')),
  created_at timestamptz not null default now(),
  unique(notification_id,event_type)
);
create table public.user_notification_preferences (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id),
  notification_type text not null,
  is_enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(user_id,notification_type)
);
create index notification_type_idx on public.notifications(notification_type);
create index notification_entity_idx on public.notifications(entity_type,entity_id);
create index notification_priority_idx on public.notifications(priority);
create index notification_recipient_user_idx on public.notification_recipients(organization_id,recipient_user_id,archived_at,read_at);
create index notification_recipient_vendor_idx on public.notification_recipients(organization_id,recipient_vendor_contact_id,archived_at,read_at);

-- Existing modules continue writing to their recipient-scoped inbox. The mirror
-- preserves IDs and legacy unread counters while adding typed metadata and audit.
alter table public.procurement_notifications
  add column communication_thread_id uuid references public.message_threads(id),
  add column event_type text;
create function notification_private.import_legacy(p public.procurement_notifications) returns void
language plpgsql security definer set search_path='' as $$
declare
  record_type text;
  record_id uuid;
  event_type text;
  category text;
  priority text;
  recipient uuid;
  matched text[];
begin
  matched:=regexp_match(p.href,'^/(?:vendor/)?([^/]+)/([0-9a-fA-F-]{36})(?:[/?#]|$)');
  if matched is not null and matched[2] ~ '^[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}$' then
    record_id:=matched[2]::uuid;
  end if;
  record_type:=case matched[1]
    when 'procurements' then 'PROCUREMENT_REQUEST' when 'rfps' then 'RFP'
    when 'proposals' then 'PROPOSAL' when 'approvals' then 'APPROVAL'
    when 'contracts' then 'CONTRACT' when 'renewals' then 'RENEWAL'
    when 'purchase-orders' then 'PURCHASE_ORDER' when 'invoices' then 'INVOICE'
    when 'vendors' then 'VENDOR' end;
  if p.event_type like 'PERFORMANCE_%' then
    record_type:='VENDOR';
    if p.href ~ '^/performance/vendors/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
      record_id:=split_part(p.href,'/',4)::uuid;
    end if;
  end if;
  if p.communication_thread_id is not null then
    select t.entity_type,t.entity_id into record_type,record_id from public.message_threads t
    where t.id=p.communication_thread_id and t.organization_id=p.organization_id;
  end if;
  if p.event_type like 'AI_%' then
    record_type:='AI_JOB';
    if p.href ~ '^/ai/jobs/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
      record_id:=split_part(p.href,'/',4)::uuid;
    end if;
  end if;
  event_type:=coalesce(p.event_type,case
    when p.title in ('Request submitted','Request resubmitted') then 'PROCUREMENT_CREATED'
    when p.title='Proposal submitted' then 'PROPOSAL_SUBMITTED'
    when p.title='Approval required' then 'APPROVAL_REQUIRED'
    when p.title='Approval deadline approaching' then 'APPROVAL_REMINDER'
    when p.title='Approval overdue' then 'APPROVAL_OVERDUE'
    when p.title='Recommendation rejected' then 'APPROVAL_REJECTED'
    when p.title='Vendor selected' then 'VENDOR_SELECTED'
    when p.title='Purchase order issued' then 'PO_GENERATED'
    when p.title='Delivery delayed' then 'DELIVERY_DELAY'
    when p.title in ('Invoice received','Invoice document uploaded') then 'INVOICE_UPLOADED'
    when p.title='Invoice status recorded' and p.message like 'Tracking label: PAID%' then 'INVOICE_PAID'
    when p.title='Invoice status recorded' then 'INVOICE_STATUS'
    when p.title='Contract renewal reminder' then
      case when record_type='RENEWAL' then 'RENEWAL_REMINDER' else 'CONTRACT_EXPIRING' end
    else 'STATUS_UPDATE' end);
  category:=case
    when event_type='MESSAGE_RECEIVED' then 'MESSAGES'
    when event_type like 'PERFORMANCE_%' then 'PERFORMANCE'
    when record_type='PROCUREMENT_REQUEST' then 'PROCUREMENT'
    when record_type='APPROVAL' then 'APPROVALS'
    when record_type='CONTRACT' then 'CONTRACTS'
    when record_type='RENEWAL' then 'RENEWALS'
    when record_type='PURCHASE_ORDER' then 'PURCHASE_ORDERS'
    when record_type='INVOICE' then 'INVOICES'
    when record_type='AI_JOB' then 'AI_INSIGHTS'
    else 'VENDOR_ACTIVITIES' end;
  priority:=case
    when event_type='APPROVAL_OVERDUE'
      or event_type='AI_FAILED'
      or (p.title='Contract renewal reminder' and p.message like '%(30-day reminder)') then 'CRITICAL'
    when event_type in ('APPROVAL_REQUIRED','APPROVAL_REJECTED','APPROVAL_REMINDER','CONTRACT_EXPIRING','RENEWAL_REMINDER','DELIVERY_DELAY') then 'HIGH'
    when event_type='STATUS_UPDATE' then 'LOW'
    else 'MEDIUM' end;

  insert into public.notifications(id,organization_id,notification_type,category,title,message,href,entity_type,entity_id,thread_id,priority,created_at)
  values(p.id,p.organization_id,event_type,category,p.title,p.message,p.href,record_type,record_id,p.communication_thread_id,priority,p.created_at);
  insert into public.notification_recipients(organization_id,notification_id,recipient_user_id,recipient_vendor_contact_id,read_at,created_at)
  values(p.organization_id,p.id,p.recipient_id,p.vendor_contact_id,p.read_at,p.created_at)
  returning id into recipient;
  insert into public.notification_delivery_logs(notification_id,recipient_id,recipient_user_id,recipient_vendor_contact_id,delivery_status,delivered_at,created_at)
  values(p.id,recipient,p.recipient_id,p.vendor_contact_id,'DELIVERED',p.created_at,p.created_at);
  insert into public.notification_audit_events(notification_id,recipient_id,event_type,created_at)
  values(p.id,recipient,'GENERATED',p.created_at);
  if p.read_at is not null then
    insert into public.notification_audit_events(notification_id,recipient_id,event_type,created_at)
    values(p.id,recipient,'READ',p.read_at);
  end if;
end $$;

create function notification_private.mirror_legacy() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if tg_op='INSERT' then
    perform notification_private.import_legacy(new);
  elsif new.read_at is not null and old.read_at is null then
    update public.notification_recipients set read_at=new.read_at where notification_id=new.id;
    insert into public.notification_audit_events(notification_id,recipient_id,event_type,created_at)
    select new.id,r.id,'READ',new.read_at from public.notification_recipients r where r.notification_id=new.id
    on conflict do nothing;
  end if;
  return new;
end $$;
select notification_private.import_legacy(n) from public.procurement_notifications n;
create trigger notification_mirror_legacy after insert or update of read_at on public.procurement_notifications
for each row execute function notification_private.mirror_legacy();

create function notification_private.record_href(p_thread public.message_threads,p_vendor boolean) returns text
language plpgsql stable security definer set search_path='' as $$
declare path text; route_id uuid:=p_thread.entity_id;
begin
  if p_vendor then
    path:=case p_thread.entity_type
      when 'RFP' then '/vendor/rfps/' when 'PROPOSAL' then '/vendor/proposals/'
      when 'PURCHASE_ORDER' then '/vendor/purchase-orders/' when 'INVOICE' then '/vendor/invoices/' end;
    if p_thread.entity_type='VENDOR' then
      return '/vendor/profile?threadId='||p_thread.id||'#record-communication';
    elsif p_thread.entity_type='RFP' then
      select i.id into route_id from public.vendor_invitations i
      where i.rfp_id=p_thread.entity_id and i.vendor_id=p_thread.vendor_id and i.organization_id=p_thread.organization_id;
    end if;
  else
    path:=case p_thread.entity_type
      when 'PROCUREMENT_REQUEST' then '/procurements/' when 'RFP' then '/rfps/'
      when 'PROPOSAL' then '/proposals/' when 'APPROVAL' then '/approvals/'
      when 'CONTRACT' then '/contracts/' when 'PURCHASE_ORDER' then '/purchase-orders/'
      when 'INVOICE' then '/invoices/' when 'RENEWAL' then '/renewals/' when 'VENDOR' then '/vendors/' end;
  end if;
  if path is null or route_id is null then return null; end if;
  return path||route_id||'?threadId='||p_thread.id||'#record-communication';
end $$;

create function notification_private.message_posted() returns trigger
language plpgsql security definer set search_path='' as $$
declare t public.message_threads; internal_href text; vendor_href text;
begin
  select * into strict t from public.message_threads where id=new.thread_id and organization_id=new.organization_id;
  internal_href:=notification_private.record_href(t,false);
  vendor_href:=notification_private.record_href(t,true);
  if internal_href is not null then
    insert into public.procurement_notifications(organization_id,recipient_id,title,message,href,communication_thread_id,event_type)
    select t.organization_id,u.id,'New record message','A new message is available in the record conversation.',internal_href,t.id,'MESSAGE_RECEIVED'
    from public.users u
    where u.organization_id=t.organization_id and u.id is distinct from new.sender_user_id
      and communication_private.internal_participant(t.id,u.id)
      and exists(select 1 from public.user_roles ur join public.role_permissions rp on rp.role_id=ur.role_id
        join public.permissions p on p.id=rp.permission_id
        where ur.organization_id=t.organization_id and ur.user_id=u.id and p.code='notifications.read');
  end if;
  if t.is_vendor_visible and vendor_href is not null and new.sender_vendor_contact_id is null then
    insert into public.procurement_notifications(organization_id,vendor_contact_id,title,message,href,communication_thread_id,event_type)
    select t.organization_id,c.id,'New record message','The procurement team posted a message in the record conversation.',vendor_href,t.id,'MESSAGE_RECEIVED'
    from public.vendor_contacts c
    where c.organization_id=t.organization_id and c.vendor_id=t.vendor_id
      and communication_private.vendor_participant(t.id,c.id);
  end if;
  return new;
end $$;
create trigger notification_message_posted after insert on public.messages
for each row execute function notification_private.message_posted();

create function notification_private.vendor_record_visible(
  p_notification public.notifications,p_contact_id uuid
) returns boolean
language plpgsql stable security definer set search_path='' as $$
declare contact public.vendor_contacts; permission text;
begin
  contact:=vendor_private.actor();
  if contact.id is distinct from p_contact_id
    or contact.organization_id is distinct from p_notification.organization_id then
    return false;
  end if;
  if p_notification.entity_type='RFP' then
    -- The legacy vendor route stores the invitation ID. Invited contacts may
    -- see the invitation alert before completing their company profile.
    return communication_private.vendor_permission(contact,'vendor.invitations.read')
      and exists(select 1 from public.vendor_invitations i
        join public.rfps f on f.id=i.rfp_id and f.organization_id=i.organization_id
        where i.id=p_notification.entity_id and i.organization_id=contact.organization_id
          and i.vendor_id=contact.vendor_id and i.invitation_status<>'DECLINED'
          and f.published_package_id is not null);
  end if;
  permission:=case p_notification.entity_type
    when 'PROPOSAL' then 'vendor.proposals.read'
    when 'PURCHASE_ORDER' then 'vendor.purchase_orders.read'
    when 'INVOICE' then 'vendor.invoices.read' end;
  return permission is not null
    and communication_private.vendor_permission(contact,permission)
    and communication_private.vendor_parent(p_notification.entity_type,p_notification.entity_id,contact);
end $$;

create function notification_private.visible_to(
  p_recipient public.notification_recipients,p_notification public.notifications,
  p_user_id uuid,p_contact_id uuid,p_org uuid
) returns boolean
language sql stable security definer set search_path='' as $$
  select p_recipient.organization_id=p_org and (
    (p_user_id is not null and p_recipient.recipient_user_id=p_user_id
      and (p_notification.thread_id is null or communication_private.internal_participant(p_notification.thread_id,p_user_id)))
    or (p_contact_id is not null and p_recipient.recipient_vendor_contact_id=p_contact_id
      and case when p_notification.thread_id is null then notification_private.vendor_record_visible(p_notification,p_contact_id)
        else communication_private.vendor_participant(p_notification.thread_id,p_contact_id) end)
  )
$$;

create function public.notification_dispatch(p_operation text,p_payload jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor public.users;
  contact public.vendor_contacts;
  org uuid;
  uid uuid;
  cid uuid;
  target_id uuid;
  archived boolean;
  selected_state text;
  search text;
  from_date date;
  to_date date;
  per_page integer;
  page_number integer;
  response jsonb;
  changed_count integer;
begin
  if p_operation not in ('list','count','read','readAll','archive') or p_operation is null
    or jsonb_typeof(p_payload) is distinct from 'object' then
    raise exception 'Unsupported notification operation' using errcode='22023';
  end if;
  if p_operation in ('list','count') then
    actor:=identity_private.actor();
  else
    actor:=identity_private.actor();
    if actor.id is not null then actor:=identity_private.lock_actor('notifications.read'); end if;
  end if;
  contact:=vendor_private.actor();
  if actor.id is not null and contact.id is null then
    perform identity_private.require_permission('notifications.read');
    uid:=actor.id;
    org:=actor.organization_id;
  elsif contact.id is not null and actor.id is null then
    cid:=contact.id;
    org:=contact.organization_id;
    if p_operation not in ('list','count') then
      perform 1 from public.organizations where id=org for update;
      if (vendor_private.actor()).id is distinct from cid then
        raise exception 'Vendor session changed' using errcode='42501';
      end if;
    end if;
  else
    raise exception 'An active notification recipient is required' using errcode='42501';
  end if;

  if p_operation='count' then
    perform procurement_private.keys(p_payload,array[]::text[]);
    return jsonb_build_object('unread',(
      select count(*) from public.notification_recipients r join public.notifications n on n.id=r.notification_id
      where r.organization_id=org and (r.recipient_user_id=uid or r.recipient_vendor_contact_id=cid) and r.archived_at is null and r.read_at is null
        and notification_private.visible_to(r,n,uid,cid,org)));
  elsif p_operation='list' then
    perform procurement_private.keys(p_payload,array['page','pageSize','archived','state','search','category','eventType','from','to']);
    page_number:=coalesce((p_payload->>'page')::integer,1);
    per_page:=coalesce((p_payload->>'pageSize')::integer,25);
    archived:=coalesce((p_payload->>'archived')::boolean,false);
    selected_state:=coalesce(p_payload->>'state','all');
    search:=lower(trim(coalesce(p_payload->>'search','')));
    from_date:=(p_payload->>'from')::date;
    to_date:=(p_payload->>'to')::date;
    if page_number not between 1 and 100000 or per_page not between 1 and 100
      or selected_state not in ('all','read','unread') or length(search)>200 or from_date>to_date then
      raise exception 'Invalid notification filters' using errcode='22023';
    end if;
    with scoped as materialized (
      select n.*,r.read_at,r.archived_at
      from public.notification_recipients r join public.notifications n on n.id=r.notification_id
      where r.organization_id=org and (r.recipient_user_id=uid or r.recipient_vendor_contact_id=cid)
        and (r.archived_at is not null)=archived
        and (selected_state='all' or (r.read_at is null)=(selected_state='unread'))
        and (search='' or strpos(lower(n.title||' '||n.message),search)>0)
        and (p_payload->>'category' is null or n.category=p_payload->>'category')
        and (p_payload->>'eventType' is null or n.notification_type=p_payload->>'eventType')
        and (from_date is null or n.created_at >= (from_date::timestamp at time zone 'UTC'))
        and (to_date is null or n.created_at < ((to_date + 1)::timestamp at time zone 'UTC'))
        and notification_private.visible_to(r,n,uid,cid,org)
    ), page as (
      select * from scoped order by created_at desc,id desc limit per_page offset (page_number-1)*per_page
    )
    select jsonb_build_object('total',(select count(*) from scoped),'items',coalesce(jsonb_agg(jsonb_build_object(
      'id',id,'title',title,'message',message,'href',href,'createdAt',created_at,
      'readAt',read_at,'archivedAt',archived_at,'eventType',notification_type,'category',category,'priority',priority
    ) order by created_at desc,id desc),'[]'::jsonb)) into response from page;
    return response;
  elsif p_operation='readAll' then
    perform procurement_private.keys(p_payload,array[]::text[]);
    update public.procurement_notifications legacy set read_at=clock_timestamp()
    from public.notification_recipients r join public.notifications n on n.id=r.notification_id
    where legacy.id=n.id and r.organization_id=org and (r.recipient_user_id=uid or r.recipient_vendor_contact_id=cid)
      and r.archived_at is null and legacy.read_at is null
      and notification_private.visible_to(r,n,uid,cid,org);
    get diagnostics changed_count=row_count;
    return jsonb_build_object('ok',true,'updated',changed_count);
  end if;

  perform procurement_private.keys(p_payload,array['id']);
  target_id:=(p_payload->>'id')::uuid;
  if not exists(select 1 from public.notification_recipients r join public.notifications n on n.id=r.notification_id
    where n.id=target_id and notification_private.visible_to(r,n,uid,cid,org)) then
    raise exception 'Notification unavailable' using errcode='42501';
  end if;
  update public.procurement_notifications set read_at=clock_timestamp()
  where id=target_id and read_at is null;
  if p_operation='archive' then
    with changed as (
      update public.notification_recipients r set archived_at=clock_timestamp()
      where r.notification_id=target_id and r.archived_at is null
      returning r.id,r.notification_id,r.archived_at
    ) insert into public.notification_audit_events(notification_id,recipient_id,event_type,created_at)
      select c.notification_id,c.id,'ARCHIVED',c.archived_at from changed c on conflict do nothing;
  end if;
  return '{"ok":true}'::jsonb;
end $$;

-- Reuse events already emitted by the operational modules and only add
-- producers where the earlier modules did not deliver an in-app notification.
create function notification_private.notify_managers(
  p_org uuid,p_permission text,p_type text,p_title text,p_message text,p_href text
) returns void language sql security definer set search_path='' as $$
  insert into public.procurement_notifications(organization_id,recipient_id,title,message,href,event_type)
  select p_org,u.id,p_title,p_message,p_href,p_type from public.users u
  where u.organization_id=p_org and approval_private.user_role(p_org,u.id,'PROCUREMENT_MANAGER',p_permission)
    and approval_private.user_role(p_org,u.id,'PROCUREMENT_MANAGER','notifications.read')
$$;

create function notification_private.vendor_recipients(p_org uuid,p_vendor uuid,p_permission text)
returns setof uuid language sql stable security definer set search_path='' as $$
  select c.id from public.vendor_contacts c
  join public.vendors v on v.id=c.vendor_id and v.organization_id=c.organization_id
  join public.organizations o on o.id=c.organization_id
  where c.organization_id=p_org and c.vendor_id=p_vendor and c.status='ACTIVE'
    and v.status in ('INVITED','ACTIVE') and v.deleted_at is null
    and o.status='ACTIVE' and o.deleted_at is null
    and exists(select 1 from public.role_permissions rp join public.permissions p on p.id=rp.permission_id
      where rp.role_id=c.role_id and rp.organization_id=p_org and p.code='vendor.portal')
    and exists(select 1 from public.role_permissions rp join public.permissions p on p.id=rp.permission_id
      where rp.role_id=c.role_id and rp.organization_id=p_org and p.code=p_permission)
$$;

create function notification_private.invitation_notice() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  insert into public.procurement_notifications(organization_id,vendor_contact_id,title,message,href,event_type)
  select new.organization_id,c.id,'New RFP invitation','You have been invited to respond to a procurement event.','/vendor/rfps/'||new.id,'RFP_INVITED'
  from notification_private.vendor_recipients(new.organization_id,new.vendor_id,'vendor.invitations.read') c(id);
  return new;
end $$;
create trigger notice_invitation after insert on public.vendor_invitations
for each row execute function notification_private.invitation_notice();

create function notification_private.selection_notice() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  insert into public.procurement_notifications(organization_id,vendor_contact_id,title,message,href,event_type)
  select new.organization_id,c.id,
    case when p.id=new.proposal_id then 'Proposal selected' else 'Proposal not selected' end,
    case when p.id=new.proposal_id then 'Your proposal was selected for this procurement.' else 'Your proposal was not selected for this procurement.' end,
    '/vendor/proposals/'||p.id,case when p.id=new.proposal_id then 'VENDOR_SELECTED' else 'VENDOR_NOT_SELECTED' end
  from public.proposals selected
  join public.proposals p on p.rfp_id=selected.rfp_id and p.organization_id=selected.organization_id
  cross join lateral notification_private.vendor_recipients(p.organization_id,p.vendor_id,'vendor.proposals.read') c(id)
  where selected.id=new.proposal_id and selected.organization_id=new.organization_id
    and p.current_version_number>0 and p.status<>'WITHDRAWN' and p.deleted_at is null;
  return new;
end $$;
create trigger notice_selection after insert on public.approval_selections
for each row execute function notification_private.selection_notice();

create function notification_private.ai_notice() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if new.status is distinct from old.status and new.status in ('COMPLETED','FAILED') then
    perform notification_private.notify_managers(
      new.organization_id,'ai.read',
      case new.status when 'COMPLETED' then 'AI_COMPLETED' else 'AI_FAILED' end,
      case new.status when 'COMPLETED' then 'AI processing completed' else 'AI processing failed' end,
      case new.status when 'COMPLETED' then 'An AI processing job has results to review.' else 'An AI processing job could not complete.' end,
      '/ai/jobs/'||new.id
    );
  end if;
  return new;
end $$;
create trigger notice_ai_status after update of status on public.ai_jobs
for each row execute function notification_private.ai_notice();

create function notification_private.operations_notice() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  case new.type
    when 'CONTRACT_CREATED' then
      perform notification_private.notify_managers(new.organization_id,'contracts.read','CONTRACT_CREATED','Contract created','A contract was created after approved selection.','/contracts/'||new.contract_id);
    when 'CONTRACT_ACTIVATED' then
      perform notification_private.notify_managers(new.organization_id,'contracts.read','CONTRACT_SIGNED','Contract active','A signed contract is now active.','/contracts/'||new.contract_id);
    when 'CONTRACT_RENEWED' then
      perform notification_private.notify_managers(new.organization_id,'contracts.read','CONTRACT_RENEWED','Contract renewed','A contract renewal was recorded.','/contracts/'||new.contract_id);
    when 'PO_ISSUED' then
      perform notification_private.notify_managers(new.organization_id,'purchase_orders.read','PO_GENERATED','Purchase order issued','A purchase order was issued to the vendor.','/purchase-orders/'||new.purchase_order_id);
    when 'DELIVERY_DELAY' then
      insert into public.procurement_notifications(organization_id,vendor_contact_id,title,message,href,event_type)
      select new.organization_id,c.id,'Delivery delayed','The expected delivery date for an issued purchase order has passed.','/vendor/purchase-orders/'||p.id,'DELIVERY_DELAY'
      from public.purchase_orders p
      cross join lateral notification_private.vendor_recipients(p.organization_id,p.vendor_id,'vendor.purchase_orders.read') c(id)
      where p.id=new.purchase_order_id and p.organization_id=new.organization_id and p.published_version_number>0;
    when 'PO_COMPLETE','PO_COMPLETED' then
      perform notification_private.notify_managers(new.organization_id,'purchase_orders.read','PO_COMPLETED','Purchase order completed','Delivery completion was recorded.','/purchase-orders/'||new.purchase_order_id);
    else null;
  end case;
  return new;
end $$;
create trigger notice_operational_event after insert on public.operations_events
for each row execute function notification_private.operations_notice();

create function notification_private.renewal_decision_notice() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if new.event_type='RENEWAL_DO_NOT_RENEW' then
    perform notification_private.notify_managers(new.organization_id,'renewals.read','RENEWAL_DECLINED','Renewal declined','A decision not to renew the contract was recorded.','/renewals/'||new.renewal_case_id);
  end if;
  return new;
end $$;
create trigger notice_renewal_decision after insert on public.vendor_performance_timeline_events
for each row execute function notification_private.renewal_decision_notice();

create function notification_private.performance_notice() returns trigger
language plpgsql security definer set search_path='' as $$
declare previous public.vendor_performance_history;
begin
  select h.* into previous from public.vendor_performance_history h
  where h.organization_id=new.organization_id and h.contract_id=new.contract_id and h.id<>new.id
  order by h.created_at desc,h.id desc limit 1;
  if new.delivery_score<70 and (previous.id is null or previous.delivery_score>=70) then
    perform notification_private.notify_managers(new.organization_id,'performance.read','PERFORMANCE_DELIVERY_RISK','Delivery performance risk','A completed review recorded delivery performance below 70%.','/performance/vendors/'||new.vendor_id);
  end if;
  if previous.id is not null and previous.compliance_score=100 and new.compliance_score<100 then
    perform notification_private.notify_managers(new.organization_id,'performance.read','PERFORMANCE_COMPLIANCE_DROP','Compliance score declined','A completed review found a compliance gap after a fully compliant review.','/performance/vendors/'||new.vendor_id);
  end if;
  return new;
end $$;
create trigger notice_performance_history after insert on public.vendor_performance_history
for each row execute function notification_private.performance_notice();

create table public.compliance_expiry_notifications (
  obligation_id uuid not null references public.contract_compliance_obligations(id),
  expires_at date not null,
  recipient_id uuid not null references public.users(id),
  created_at timestamptz not null default now(),
  primary key(obligation_id,expires_at,recipient_id)
);
create function notification_private.expiry_notices() returns integer
language plpgsql security definer set search_path='' as $$
declare added integer;
begin
  with due as (
    select c.id,c.vendor_id,c.organization_id,c.expires_at,u.id AS recipient
    from public.contract_compliance_obligations c
    join public.contracts contract on contract.id=c.contract_id and contract.organization_id=c.organization_id
    join public.users u on u.organization_id=c.organization_id
    where c.expires_at<current_date and c.verified and c.version_id is not null
      and contract.contract_status in ('ACTIVE','EXPIRING_SOON')
      and current_date between contract.start_date and contract.end_date
      and approval_private.user_role(c.organization_id,u.id,'PROCUREMENT_MANAGER','performance.read')
      and approval_private.user_role(c.organization_id,u.id,'PROCUREMENT_MANAGER','notifications.read')
  ), newly_due as (
    insert into public.compliance_expiry_notifications(obligation_id,expires_at,recipient_id)
    select d.id,d.expires_at,d.recipient from due d
    on conflict do nothing returning obligation_id,expires_at,recipient_id
  )
  insert into public.procurement_notifications(organization_id,recipient_id,title,message,href,event_type)
  select d.organization_id,d.recipient,'Compliance evidence expired','A verified compliance document has passed its recorded expiry date.','/performance/vendors/'||d.vendor_id,'PERFORMANCE_COMPLIANCE_EXPIRED'
  from due d join newly_due n on n.obligation_id=d.id and n.expires_at=d.expires_at and n.recipient_id=d.recipient;
  get diagnostics added=row_count;
  return added;
end $$;

create or replace function public.operations_reminder_sweep() returns jsonb
language plpgsql security definer set search_path='' as $$
declare processed integer;
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'Service role required' using errcode='42501';
  end if;
  processed:=performance_private.sweep();
  return jsonb_build_object('processed',processed+notification_private.expiry_notices());
end $$;

do $$
declare name text;
begin
  foreach name in array array['notifications','notification_recipients','notification_delivery_logs','notification_audit_events','user_notification_preferences','compliance_expiry_notifications'] loop
    execute format('alter table public.%I enable row level security',name);
    execute format('revoke all on public.%I from public, anon, authenticated, service_role',name);
    execute format('create trigger notification_no_delete before delete or truncate on public.%I for each statement execute function identity_private.immutable()',name);
  end loop;
  foreach name in array array['notifications','notification_delivery_logs','notification_audit_events','compliance_expiry_notifications'] loop
    execute format('create trigger notification_no_update before update on public.%I for each statement execute function identity_private.immutable()',name);
  end loop;
end $$;
revoke all on all functions in schema notification_private from public, anon, authenticated, service_role;
revoke all on function public.notification_dispatch(text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.notification_dispatch(text,jsonb) to authenticated;
-- Enforce the same visibility on the earlier, still-public inbox entry point.
alter function public.procurement_dispatch(text,jsonb) set schema notification_private;
alter function notification_private.procurement_dispatch(text,jsonb) rename to procurement_dispatch_before_inbox;
revoke all on function notification_private.procurement_dispatch_before_inbox(text,jsonb) from public,anon,authenticated,service_role;

create function public.procurement_dispatch(p_operation text,p_payload jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
  if p_operation in ('notifications.list','notifications.read') then
    perform identity_private.require_permission('notifications.read');
    return public.notification_dispatch(
      case p_operation when 'notifications.list' then 'list' else 'read' end,p_payload);
  end if;
  result:=notification_private.procurement_dispatch_before_inbox(p_operation,p_payload);
  if p_operation='dashboard' and identity_private.has_permission('notifications.read') then
    return result||jsonb_build_object('unreadNotifications',public.notification_dispatch('count','{}')->'unread');
  end if;
  return result;
end $$;
revoke all on function public.procurement_dispatch(text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.procurement_dispatch(text,jsonb) to authenticated;

commit;
