-- Held Release 12 facts. Apply after the Release 11 local migration chain.
begin;

create schema analytics_private;
revoke all on schema analytics_private from public,anon,authenticated,service_role;

create table public.report_definitions (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  report_name text not null,
  report_description text not null,
  report_type text not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);
alter table public.report_definitions enable row level security;
revoke all on public.report_definitions from public,anon,authenticated,service_role;
insert into public.report_definitions(code,report_name,report_description,report_type) values
 ('procurement-cycle-time','Procurement cycle time','Days from recorded request submission to final vendor selection. The selection date determines the reporting period.','PROCUREMENT'),
 ('vendor-evaluations','Vendor evaluation activity','Submitted proposals with recorded scores in completed evaluations. The scoring completion date determines the reporting period.','VENDOR'),
 ('productivity','Procurement team productivity','Submitted requests, completed vendor evaluations, created contracts and first-issued purchase orders grouped by the responsible manager.','PROCUREMENT'),
 ('compliance','Compliance violations','Missing, expired and deficient contract compliance evidence still requiring action. The obligation creation date determines the reporting period.','COMPLIANCE'),
 ('renewals','Contract renewal misses','Signed terms ending during the period without a terminal renewal decision by the expiry date. Each contract counts once in the summary.','CONTRACT'),
 ('spend','Procurement spend','Contracts signed in the period valued at its end, first-issued purchase orders and recorded invoices shown separately in their original currencies.','SPEND'),
 ('vendor-performance','Vendor performance','Completed vendor reviews with frozen delivery, compliance and weighted scores. The review completion date determines the period.','VENDOR'),
 ('approvals','Approval workflow analytics','Task duration, overdue tasks, rejected decisions and requests for re-evaluation. The completion date, or due date for open overdue tasks, determines the period.','APPROVAL'),
 ('contracts','Contract portfolio','Signed contracts active, expiring or expired as of the period end and renewals completed in the period.','CONTRACT');

insert into public.permissions(code,name,module) values ('reports.read','View reporting and analytics','reporting');
create function analytics_private.seed_role() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.is_system_role and new.code in ('PROCUREMENT_MANAGER','DEPARTMENT_HEAD','FINANCE_APPROVER') then
   insert into public.role_permissions(organization_id,role_id,permission_id)
   select new.organization_id,new.id,p.id from public.permissions p where p.code='reports.read'
   on conflict(role_id,permission_id) do nothing;
 end if;
 return new;
end$$;
create trigger analytics_role_defaults after insert on public.roles for each row execute function analytics_private.seed_role();
alter table public.role_permissions disable trigger role_permissions_system_immutable;
insert into public.role_permissions(organization_id,role_id,permission_id)
select r.organization_id,r.id,p.id from public.roles r cross join public.permissions p
where r.is_system_role and r.code in ('PROCUREMENT_MANAGER','DEPARTMENT_HEAD','FINANCE_APPROVER') and p.code='reports.read'
on conflict(role_id,permission_id) do nothing;
alter table public.role_permissions enable trigger role_permissions_system_immutable;

create function analytics_private.scope(p_user_id uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
  actor public.users:=communication_private.internal_identity(p_user_id);
  manager boolean; finance boolean; head boolean; departments jsonb; permissions jsonb; workflows jsonb;
begin
  if actor.id is null then return null; end if;
  manager:=approval_private.user_role(actor.organization_id,actor.id,'PROCUREMENT_MANAGER','reports.read');
  finance:=approval_private.user_role(actor.organization_id,actor.id,'FINANCE_APPROVER','reports.read');
  head:=approval_private.user_role(actor.organization_id,actor.id,'DEPARTMENT_HEAD','reports.read');
  if not(manager or finance or head) then return null; end if;
  select coalesce(jsonb_agg(id order by id),'[]') into departments
  from public.departments where organization_id=actor.organization_id and department_head_id=actor.id
    and status='ACTIVE' and deleted_at is null;
  if head and not(manager or finance) and departments='[]' then return null; end if;
  select coalesce(jsonb_agg(distinct role.code||':'||permission.code order by role.code||':'||permission.code),'[]')
  into permissions from public.user_roles user_role join public.roles role on role.id=user_role.role_id
  join public.role_permissions grant_row on grant_row.role_id=role.id
  join public.permissions permission on permission.id=grant_row.permission_id
  where user_role.user_id=actor.id and user_role.organization_id=actor.organization_id;
  select coalesce(jsonb_agg(w.id order by w.id),'[]') into workflows from public.workflow_instances w
  where not manager and w.organization_id=actor.organization_id and
    (finance and w.finance_approver_id=actor.id or head and w.department_head_id=actor.id and departments ? w.department_id::text);
  return jsonb_build_object('organizationId',actor.organization_id,'isManager',manager,'isFinance',finance,
    'isDepartmentHead',head,'departmentIds',departments,'workflowIds',workflows,
    'baseFingerprint',md5(jsonb_build_array(actor.organization_id,actor.id,permissions)::text),
    'fingerprint',md5(jsonb_build_array(actor.organization_id,actor.id,permissions,departments,workflows)::text));
end$$;

create function analytics_private.can_read_procurement(p_user_id uuid,p_procurement_id uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.procurement_requests q
 cross join communication_private.internal_identity(p_user_id) actor
 where q.id=p_procurement_id and q.organization_id=actor.organization_id and q.deleted_at is null and
   (approval_private.user_role(actor.organization_id,actor.id,'PROCUREMENT_MANAGER','reports.read') or
    approval_private.user_role(actor.organization_id,actor.id,'FINANCE_APPROVER','reports.read') or
    approval_private.user_role(actor.organization_id,actor.id,'DEPARTMENT_HEAD','reports.read') and exists(
      select 1 from public.departments d where d.id=q.department_id and d.organization_id=q.organization_id
      and d.department_head_id=actor.id and d.deleted_at is null and d.status='ACTIVE')))
$$;

-- A Finance assignment does not broaden the Department Head's sourcing reports.
create function analytics_private.can_read_procurement(p_user_id uuid,p_procurement_id uuid,p_code text) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.procurement_requests q
 cross join communication_private.internal_identity(p_user_id) actor
 where q.id=p_procurement_id and q.organization_id=actor.organization_id and q.deleted_at is null and
   (approval_private.user_role(actor.organization_id,actor.id,'PROCUREMENT_MANAGER','reports.read') or
    p_code in ('spend','contracts','renewals','approvals') and
      approval_private.user_role(actor.organization_id,actor.id,'FINANCE_APPROVER','reports.read') or
    approval_private.user_role(actor.organization_id,actor.id,'DEPARTMENT_HEAD','reports.read') and exists(
      select 1 from public.departments d where d.id=q.department_id and d.organization_id=q.organization_id
      and d.department_head_id=actor.id and d.deleted_at is null and d.status='ACTIVE')))
$$;
create function analytics_private.normalize_filters(p_filters jsonb) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare first_date date; last_date date; key text; normalized jsonb;
begin
  p_filters:=coalesce(p_filters,'{}');
  if jsonb_typeof(p_filters)<>'object' or exists(
    select 1 from jsonb_object_keys(p_filters) k where k not in ('from','to','departmentId','vendorId','managerId')
  ) then raise exception 'Invalid report filters' using errcode='22023'; end if;
  foreach key in array array['from','to'] loop
    if p_filters ? key and (jsonb_typeof(p_filters->key)<>'string' or p_filters->>key !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$') then
      raise exception 'Report filters require ISO dates' using errcode='22023';
    end if;
  end loop;
  last_date:=coalesce((p_filters->>'to')::date,current_date);
  first_date:=coalesce((p_filters->>'from')::date,last_date-89);
  if first_date>last_date or last_date>current_date or last_date-first_date>3652 then
    raise exception 'Report date range is invalid' using errcode='22023';
  end if;
  normalized:=jsonb_build_object('from',first_date,'to',last_date);
  foreach key in array array['departmentId','vendorId','managerId'] loop
    if p_filters ? key then
      if jsonb_typeof(p_filters->key)<>'string' then raise exception 'Invalid report identifier' using errcode='22023'; end if;
      normalized:=normalized||jsonb_build_object(key,(p_filters->>key)::uuid);
    end if;
  end loop;
  return normalized;
end$$;

create function analytics_private.report_allowed(p_user_id uuid,p_code text) returns boolean
language sql stable security definer set search_path='' as $$
 select coalesce(case p_code
  when 'procurement-cycle-time' then (s->>'isManager')::boolean or (s->>'isDepartmentHead')::boolean
  when 'vendor-evaluations' then communication_private.internal_permission(a,'evaluations.read') and
    ((s->>'isManager')::boolean or (s->>'isDepartmentHead')::boolean)
  when 'productivity' then (s->>'isManager')::boolean
  when 'compliance' then communication_private.internal_permission(a,'performance.read') and
    ((s->>'isManager')::boolean or (s->>'isDepartmentHead')::boolean)
  when 'vendor-performance' then communication_private.internal_permission(a,'performance.read') and
    ((s->>'isManager')::boolean or (s->>'isDepartmentHead')::boolean)
  when 'renewals' then communication_private.internal_permission(a,'renewals.read')
  when 'spend' then communication_private.internal_permission(a,'contracts.read') and
    communication_private.internal_permission(a,'purchase_orders.read') and communication_private.internal_permission(a,'invoices.read')
  when 'approvals' then communication_private.internal_permission(a,'approvals.read')
  when 'contracts' then communication_private.internal_permission(a,'contracts.read')
  else false end,false)
 from communication_private.internal_identity(p_user_id) a
 cross join lateral (select analytics_private.scope(p_user_id) s) scope
 where s is not null
$$;

create function analytics_private.catalog(p_user_id uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare access_scope jsonb:=analytics_private.scope(p_user_id); org uuid;
begin
 if access_scope is null then raise exception 'Reporting unavailable' using errcode='42501'; end if;
 org:=(access_scope->>'organizationId')::uuid;
 return jsonb_build_object(
   'reports',coalesce((select jsonb_agg(jsonb_build_object('code',code,'title',report_name,'description',report_description) order by code)
     from public.report_definitions where is_active and analytics_private.report_allowed(p_user_id,code)),'[]'),
   'departments',coalesce((select jsonb_agg(jsonb_build_object('id',d.id,'name',d.name) order by d.name,d.id)
     from public.departments d where d.organization_id=org and d.deleted_at is null and
     ((access_scope->>'isManager')::boolean or (access_scope->>'isFinance')::boolean or access_scope->'departmentIds' ? d.id::text)),'[]'),
   'vendors',coalesce((select jsonb_agg(jsonb_build_object('id',v.id,'name',v.legal_name) order by v.legal_name,v.id)
     from public.vendors v where v.organization_id=org and v.deleted_at is null and (
       (access_scope->>'isManager')::boolean and communication_private.internal_permission(communication_private.internal_identity(p_user_id),'vendors.read')
       or exists(select 1 from public.contracts c where c.vendor_id=v.id and
         analytics_private.can_read_procurement(p_user_id,c.procurement_request_id)))),'[]'),
   'managers',coalesce((select jsonb_agg(jsonb_build_object('id',u.id,'name',u.first_name||' '||u.last_name) order by u.first_name,u.last_name,u.id)
     from public.users u where u.organization_id=org and u.deleted_at is null and
     approval_private.user_role(org,u.id,'PROCUREMENT_MANAGER','reports.read') and (
       (access_scope->>'isManager')::boolean or exists(select 1 from public.procurement_requests q
       where q.owner_id=u.id and analytics_private.can_read_procurement(p_user_id,q.id)))),'[]')
 );
end$$;

-- Every row is traceable to its authorized procurement and named measurement.
-- Missing numeric source data stays null; no exchange rates are inferred.
create function analytics_private.facts(p_user_id uuid,p_code text,p_filters jsonb)
returns table(procurement_id uuid,row_id uuid,row_label text,row_href text,period_date date,
  category text,vendor_name text,actor_name text,metric text,amount numeric,currency text,count_id uuid)
language plpgsql stable security definer set search_path='' as $$
declare
  access_scope jsonb:=analytics_private.scope(p_user_id); org uuid;
  manager boolean; finance boolean; head boolean;
  first_date date:=(p_filters->>'from')::date; cutoff date:=(p_filters->>'to')::date;
  department_filter uuid:=(p_filters->>'departmentId')::uuid;
  vendor_filter uuid:=(p_filters->>'vendorId')::uuid;
  manager_filter uuid:=(p_filters->>'managerId')::uuid;
begin
  if access_scope is null or analytics_private.report_allowed(p_user_id,p_code) is distinct from true then
    raise exception 'Report unavailable' using errcode='42501';
  end if;
  org:=(access_scope->>'organizationId')::uuid;
  manager:=(access_scope->>'isManager')::boolean;
  finance:=(access_scope->>'isFinance')::boolean;
  head:=(access_scope->>'isDepartmentHead')::boolean;

  return query
  with requests as materialized (
    select q.id,q.code,q.owner_id,q.department_id,q.submitted_at
    from public.procurement_requests q
    where q.organization_id=org and q.deleted_at is null
      and (department_filter is null or q.department_id=department_filter)
      -- The viewer's roles and active departments were resolved by scope above.
      and (manager
        or finance and p_code in ('spend','contracts','renewals','approvals')
        or head and (access_scope->'departmentIds') ? q.department_id::text)
  ), contracts_scope as materialized (
    select c.* from public.contracts c join requests q on q.id=c.procurement_request_id
    where c.organization_id=org and (vendor_filter is null or c.vendor_id=vendor_filter)
    and (p_code='productivity' or manager_filter is null or c.created_by=manager_filter)
  ), names as materialized (
    select v.id,coalesce(nullif(trim(v.display_name),''),v.legal_name) name
    from public.vendors v where v.organization_id=org
  ), managers as materialized (
    select u.id,u.first_name||' '||u.last_name name from public.users u where u.organization_id=org
  ), scores as materialized (
    select q.id request_id,q.code,e.id evaluation_id,e.created_by,x.proposal_id,p.vendor_id,p.code proposal_code,
           x.scored_at
    from public.vendor_evaluation_runs e join requests q on q.id=e.procurement_id
    join lateral (
      select sc.proposal_id,min(sc.created_at) scored_at from public.vendor_score_components sc
      where sc.evaluation_id=e.id and sc.organization_id=e.organization_id
      group by sc.proposal_id
    ) x on true
    join public.proposals p on p.id=x.proposal_id and p.organization_id=e.organization_id
    where p_code in ('vendor-evaluations','productivity') and e.organization_id=org and e.status='COMPLETED'
      and x.scored_at::date between first_date and cutoff
      and (vendor_filter is null or p.vendor_id=vendor_filter)
      and (manager_filter is null or e.created_by=manager_filter)
  ), issued_orders as materialized (
    select po.*,c.procurement_request_id,first_version.issued_at first_issued,
      first_version.issued_by first_issuer,last_version.value published_value,last_version.currency_code published_currency
    from public.purchase_orders po join contracts_scope c on c.id=po.contract_id
    join lateral (select pv.issued_at,pv.issued_by from public.purchase_order_versions pv
      where pv.purchase_order_id=po.id and pv.organization_id=org order by pv.version_number limit 1) first_version on true
    join lateral (select pv.value,pv.currency_code from public.purchase_order_versions pv
      where pv.purchase_order_id=po.id and pv.organization_id=org and pv.issued_at::date<=cutoff
      order by pv.version_number desc limit 1) last_version on true
    where p_code in ('spend','productivity') and po.organization_id=org and first_version.issued_at::date between first_date and cutoff
  ), terms as materialized (
    select c.procurement_request_id,c.id contract_id,c.code,c.vendor_id,c.created_by,c.terminated_at,
           n.id,n.reference_end_date,
           exists(select 1 from public.vendor_performance_timeline_events e
             where e.renewal_case_id=n.id and e.organization_id=org and e.event_type in ('RENEWAL_RENEW','RENEWAL_DO_NOT_RENEW')
               and e.event_timestamp::date<=n.reference_end_date)
           or exists(select 1 from public.contract_renewals r where r.contract_id=c.id and r.organization_id=org
               and r.previous_end_date=n.reference_end_date and r.approved_at::date<=n.reference_end_date) timely,
           (c.end_date=n.reference_end_date or exists(
             select 1 from public.contract_renewals r where r.contract_id=c.id and r.organization_id=org
               and r.previous_end_date=n.reference_end_date and r.approved_at::date>n.reference_end_date)
             or (select cv.snapshot->>'end_date' from public.contract_versions cv where cv.contract_id=c.id and cv.organization_id=org
                 and cv.created_at::date<=n.reference_end_date order by cv.version_number desc limit 1)=n.reference_end_date::text) effective_expiry
    from public.renewal_cases n join contracts_scope c on c.id=n.contract_id
    where p_code='renewals' and n.organization_id=org and c.signed_at is not null
      and n.reference_end_date between first_date and cutoff and n.reference_end_date<current_date
      and (c.terminated_at is null or c.terminated_at::date>n.reference_end_date)
  ), report_facts as (
    select q.id req,s.workflow_instance_id id,q.code label,'/procurements/'||q.id href,s.created_at::date event_day,
      'Final selection' category,v.name vendor,u.name responsible,'cycle.averageDays' metric,
      extract(epoch from s.created_at-q.submitted_at)/86400 amount,null::text currency,s.workflow_instance_id count_id
    from public.approval_selections s join requests q on q.id=s.procurement_id
    join public.proposals p on p.id=s.proposal_id and p.organization_id=org
    left join names v on v.id=p.vendor_id left join managers u on u.id=s.selected_by_user_id
    where p_code='procurement-cycle-time' and s.organization_id=org and s.created_at::date between first_date and cutoff
      and q.submitted_at is not null and q.submitted_at<=s.created_at
      and (manager_filter is null or s.selected_by_user_id=manager_filter)
      and (vendor_filter is null or p.vendor_id=vendor_filter)
    union all
    select x.request_id,x.proposal_id,x.proposal_code,'/evaluations/'||x.evaluation_id,x.scored_at::date,
      'Completed vendor evaluation',v.name,u.name,
      case when p_code='productivity' then 'productivity.vendorsEvaluated' else 'evaluation.vendorsEvaluated' end,
      1,null,null
    from scores x left join names v on v.id=x.vendor_id left join managers u on u.id=x.created_by
    union all
    select q.id,q.id,q.code,'/procurements/'||q.id,q.submitted_at::date,'Submitted request',null,u.name,
      'productivity.requestsProcessed',1,null,q.id
    from requests q left join managers u on u.id=q.owner_id
    where p_code='productivity' and q.submitted_at::date between first_date and cutoff
      and (manager_filter is null or q.owner_id=manager_filter)
      and (vendor_filter is null or exists(select 1 from public.approval_selections sel
        join public.proposals p on p.id=sel.proposal_id and p.organization_id=org
        where sel.procurement_id=q.id and sel.organization_id=org and p.vendor_id=vendor_filter))
    union all
    select c.procurement_request_id,c.id,c.code,'/contracts/'||c.id,c.created_at::date,'Created contract',v.name,u.name,
      'productivity.contractsManaged',1,null,c.id
    from contracts_scope c left join names v on v.id=c.vendor_id left join managers u on u.id=c.created_by
    where p_code='productivity' and c.created_at::date between first_date and cutoff and (manager_filter is null or c.created_by=manager_filter)
    union all
    select po.procurement_request_id,po.id,po.code,'/purchase-orders/'||po.id,po.first_issued::date,'First-issued purchase order',v.name,u.name,
      'productivity.purchaseOrdersGenerated',1,null,po.id
    from issued_orders po left join names v on v.id=po.vendor_id left join managers u on u.id=po.first_issuer
    where p_code='productivity' and (manager_filter is null or po.first_issuer=manager_filter)
    union all
    select c.procurement_request_id,o.id,o.name,'/contracts/'||c.id,o.created_at::date,
      case when (evidence.snapshot->>'documentId' is null or evidence.snapshot->>'status'='MISSING') then 'Missing'
           when (evidence.snapshot->>'expiresAt')::date<cutoff then 'Expired'
           else 'Deficient' end,
      v.name,u.name,case when (evidence.snapshot->>'documentId' is null or evidence.snapshot->>'status'='MISSING') then 'compliance.missing'
        when (evidence.snapshot->>'expiresAt')::date<cutoff then 'compliance.expired'
        else 'compliance.deficient' end,1,null,c.vendor_id
    from public.contract_compliance_obligations o join contracts_scope c on c.id=o.contract_id
    join lateral (select h.snapshot from public.contract_compliance_evidence_history h where h.obligation_id=o.id and
      h.organization_id=org and h.created_at::date<=cutoff order by h.created_at desc,h.id desc limit 1) evidence on true
    left join names v on v.id=c.vendor_id left join managers u on u.id=c.created_by
    where p_code='compliance' and o.organization_id=org and o.created_at::date between first_date and cutoff
      and ((evidence.snapshot->>'documentId' is null or evidence.snapshot->>'status'='MISSING') or (evidence.snapshot->>'verified')::boolean is distinct from true
        or evidence.snapshot->>'validFrom' is null or evidence.snapshot->>'expiresAt' is null
        or (evidence.snapshot->>'validFrom')::date>cutoff
        or (evidence.snapshot->>'expiresAt')::date<cutoff)
    union all
    select t.procurement_request_id,t.id,t.code,'/renewals/'||t.id,t.reference_end_date,
      case when t.timely then 'Decided before expiry' when t.effective_expiry then 'Missed' else 'Superseded' end,
      v.name,u.name,case when t.timely then 'renewals.reviewed' when t.effective_expiry then 'renewals.misses' else 'renewals.superseded' end,
      1,null,t.contract_id
    from terms t left join names v on v.id=t.vendor_id left join managers u on u.id=t.created_by
    union all
    select c.procurement_request_id,c.id,c.code,'/contracts/'||c.id,c.signed_at::date,'Contract commitments',v.name,u.name,
      case when p_code='contracts' then 'contracts.value' else 'spend.contractValue' end,
      (cv.snapshot->>'contract_value')::numeric,cv.snapshot->>'currency_code',c.id
    from contracts_scope c join lateral (
      select h.snapshot from public.contract_versions h where h.contract_id=c.id and h.organization_id=org
        and h.created_at::date<=cutoff order by h.version_number desc limit 1
    ) cv on true
    left join names v on v.id=c.vendor_id left join managers u on u.id=c.created_by
    where p_code in ('spend','contracts') and c.signed_at::date between first_date and cutoff
    union all
    select po.procurement_request_id,po.id,po.code,'/purchase-orders/'||po.id,po.first_issued::date,'Purchase orders',v.name,u.name,
      'spend.poValue',po.published_value,po.published_currency,po.id
    from issued_orders po left join names v on v.id=po.vendor_id left join managers u on u.id=po.first_issuer
    where p_code='spend' and not exists(select 1 from public.operations_events e where e.purchase_order_id=po.id
      and e.organization_id=org and e.type='PO_CANCEL' and e.created_at::date<=cutoff)
    union all
    select c.procurement_request_id,i.id,i.code,'/invoices/'||i.id,i.invoice_date,'Recorded invoices',v.name,u.name,
      'spend.invoiceValue',i.invoice_value,i.currency_code,i.id
    from public.invoices i join contracts_scope c on c.id=i.contract_id
    left join names v on v.id=c.vendor_id left join managers u on u.id=c.created_by
    where p_code='spend' and i.organization_id=org and i.invoice_date between first_date and cutoff and i.received_at::date<=cutoff
    union all
    select c.procurement_request_id,r.id,r.code,'/performance/reviews/'||r.id,r.reviewed_at::date,
      'Completed review',v.name,u.name,m.metric,m.amount,null,r.id
    from public.vendor_performance_reviews r join contracts_scope c on c.id=r.contract_id
    left join names v on v.id=c.vendor_id left join managers u on u.id=c.created_by
    cross join lateral (values('vendorPerformance.delivery',r.delivery_score),
       ('vendorPerformance.compliance',r.compliance_score),('vendorPerformance.overall',r.overall_score)) m(metric,amount)
    where p_code='vendor-performance' and r.organization_id=org and r.review_status='COMPLETED' and r.reviewed_at::date between first_date and cutoff
    union all
    select q.id,t.id,t.code,'/approvals/'||w.id,coalesce(t.completed_at,t.due_at)::date,
      t.assigned_role_code,u2.name,u.name,m.metric,m.amount,null,t.id
    from public.approval_tasks t join public.workflow_instances w on w.id=t.workflow_instance_id and w.organization_id=org
    join requests q on q.id=w.entity_id
    left join public.approval_decisions d on d.approval_task_id=t.id and d.organization_id=org
    left join public.approval_sla_tracking sla on sla.approval_task_id=t.id and sla.organization_id=org
    left join public.approval_packets packet on packet.workflow_instance_id=w.id and packet.organization_id=org
    left join public.proposals p on p.id=packet.recommended_proposal_id and p.organization_id=org
    left join names u2 on u2.id=p.vendor_id left join managers u on u.id=w.started_by_user_id
    cross join lateral (values
      ('approvals.averageHours',case when t.completed_at is not null and sla.started_at<=t.completed_at then extract(epoch from t.completed_at-sla.started_at)/3600 end),
      ('approvals.rejected',case when d.decision_type='REJECTED' then 1 end),
      ('approvals.reevaluation',case when d.request_reevaluation then 1 end),
      ('approvals.bottlenecks',case when coalesce(t.completed_at,t.due_at+interval '1 second')>t.due_at
        and (t.task_status in ('PENDING','APPROVED','REJECTED','EXPIRED')) then 1 end)
    ) m(metric,amount)
    where p_code='approvals' and t.organization_id=org and coalesce(t.completed_at,t.due_at)::date between first_date and cutoff
      and (manager or finance and w.finance_approver_id=p_user_id or head and w.department_head_id=p_user_id
        and access_scope->'departmentIds' ? w.department_id::text)
      and (manager_filter is null or w.started_by_user_id=manager_filter)
      and (vendor_filter is null or p.vendor_id=vendor_filter)
    union all
    select c.procurement_request_id,c.id,c.code,'/contracts/'||c.id,cutoff,
      case when (cv.snapshot->>'end_date')::date<cutoff then 'Expired'
           when (cv.snapshot->>'end_date')::date<=cutoff+90 then 'Expiring in 90 days'
           else 'Active' end,
      v.name,u.name,case when (cv.snapshot->>'end_date')::date<cutoff then 'contracts.expired'
        when (cv.snapshot->>'end_date')::date<=cutoff+90 then 'contracts.expiring'
        else 'contracts.active' end,1,null,c.id
    from contracts_scope c join lateral (select h.snapshot from public.contract_versions h
      where h.contract_id=c.id and h.organization_id=org and h.created_at::date<=cutoff
      order by h.version_number desc limit 1) cv on true
    left join names v on v.id=c.vendor_id left join managers u on u.id=c.created_by
    where p_code='contracts' and c.signed_at::date<=cutoff and (cv.snapshot->>'start_date')::date<=cutoff
      and (c.terminated_at is null or c.terminated_at::date>cutoff)
    union all
    select c.procurement_request_id,r.id,r.code,'/contracts/'||c.id,r.approved_at::date,'Renewed contract',v.name,u.name,
      'contracts.renewed',1,null,c.id
    from public.contract_renewals r join contracts_scope c on c.id=r.contract_id
    left join names v on v.id=c.vendor_id left join managers u on u.id=c.created_by
    where p_code='contracts' and r.organization_id=org and r.approved_at::date between first_date and cutoff
  )
  select f.req,f.id,f.label,f.href,f.event_day,f.category,f.vendor,f.responsible,f.metric,f.amount,f.currency,f.count_id
  from report_facts f;
end$$;

create view analytics_private.report_metrics as
select m.report_code,m.metric,m.label,m.unit,m.stat,m.position
from (values
 ('procurement-cycle-time','cycle.averageDays','Average cycle time','days','average',1),
 ('procurement-cycle-time','cycle.selected','Final selections with measured cycle time','count','distinct',2),
 ('vendor-evaluations','evaluation.vendorsEvaluated','Completed vendor evaluations','count','sum',1),
 ('productivity','productivity.requestsProcessed','Requests processed','count','sum',1),
 ('productivity','productivity.vendorsEvaluated','Vendors evaluated','count','sum',2),
 ('productivity','productivity.contractsManaged','Contracts managed','count','sum',3),
 ('productivity','productivity.purchaseOrdersGenerated','Purchase orders generated','count','sum',4),
 ('compliance','compliance.violations','Vendors with compliance violations','count','distinct',1),
 ('compliance','compliance.missing','Missing requirements','count','sum',2),
 ('compliance','compliance.expired','Expired requirements','count','sum',3),
 ('compliance','compliance.deficient','Deficient requirements','count','sum',4),
 ('renewals','renewals.misses','Contracts with missed renewals','count','distinct',1),
 ('renewals','renewals.reviewed','Terms decided before expiry','count','sum',2),
 ('spend','spend.contractValue','Contract commitments','currency','sum',1),
 ('spend','spend.poValue','Issued purchase orders','currency','sum',2),
 ('spend','spend.invoiceValue','Recorded invoices','currency','sum',3),
 ('vendor-performance','vendorPerformance.delivery','Average delivery performance','percent','average',1),
 ('vendor-performance','vendorPerformance.compliance','Average compliance score','percent','average',2),
 ('vendor-performance','vendorPerformance.overall','Average overall vendor score','percent','average',3),
 ('vendor-performance','vendorPerformance.reviews','Completed performance reviews','count','distinct',4),
 ('approvals','approvals.averageHours','Average approval time','hours','average',1),
 ('approvals','approvals.rejected','Rejected approvals','count','sum',2),
 ('approvals','approvals.reevaluation','Re-evaluation requests','count','sum',3),
 ('approvals','approvals.bottlenecks','Overdue approvals','count','sum',4),
 ('contracts','contracts.active','Active beyond 90 days','count','sum',1),
 ('contracts','contracts.expiring','Expiring within 90 days','count','sum',2),
 ('contracts','contracts.expired','Expired contracts','count','sum',3),
 ('contracts','contracts.renewed','Contracts renewed','count','distinct',4),
 ('contracts','contracts.value','Signed contract commitments','currency','sum',5)
) m(report_code,metric,label,unit,stat,position);

create function analytics_private.report_data(p_user_id uuid,p_code text,p_filters jsonb) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare normalized jsonb:=analytics_private.normalize_filters(p_filters); result jsonb;
  definition public.report_definitions;
begin
  if analytics_private.report_allowed(p_user_id,p_code) is distinct from true then
    raise exception 'Report unavailable' using errcode='42501';
  end if;
  select * into definition from public.report_definitions where code=p_code and is_active;
  if definition.id is null then raise exception 'Report unavailable' using errcode='42501'; end if;

  with data as materialized (
    select * from analytics_private.facts(p_user_id,p_code,normalized)
  ), measurements as materialized (
    select d.metric,d.amount,d.currency,d.count_id,d.period_date,d.actor_name from data d
    union all
    select m.metric,1,null,d.count_id,d.period_date,d.actor_name from data d
    join (values('cycle.averageDays','cycle.selected'),('vendorPerformance.overall','vendorPerformance.reviews'))
      m(original,metric) on m.original=d.metric
    union all
    select 'compliance.violations',1,null,d.count_id,d.period_date,d.actor_name from data d where p_code='compliance'
  ), metric_def as (
    select m.* from analytics_private.report_metrics m where m.report_code=p_code
  ), metric_currencies as (
    select m.*,c.currency from metric_def m cross join lateral (
      select distinct z.currency from measurements z where m.unit='currency' and z.currency is not null
      union all select null::text where m.unit<>'currency'
    ) c
  ), summary as (
    select m.metric,m.label,m.unit,m.position,m.currency,
      case m.stat when 'average' then round(avg(x.amount),2)
                  when 'distinct' then count(distinct x.count_id) filter(where x.amount is not null)
                  when 'sum' then coalesce(sum(x.amount),0) end::text value
    from metric_currencies m left join measurements x on x.metric=m.metric and x.currency is not distinct from m.currency
    group by m.metric,m.label,m.unit,m.position,m.currency,m.stat
  ), trend as (
    select date_trunc('month',x.period_date)::date period,m.metric,m.label,x.currency,
      case m.stat when 'average' then round(avg(x.amount),2)
                  when 'distinct' then count(distinct x.count_id) filter(where x.amount is not null)
                  when 'sum' then coalesce(sum(x.amount),0) end::text value
    from measurements x join metric_def m on m.metric=x.metric
    group by date_trunc('month',x.period_date)::date,m.metric,m.label,x.currency,m.stat
  ), rows as (
    select d.row_id,d.row_label,d.row_href,d.period_date,d.category,d.vendor_name,d.actor_name,d.currency,
      jsonb_object_agg(d.metric,case when d.amount is null then null else round(d.amount,2)::text end) metrics,
      1 priority,case when p_code='spend' then max(d.amount) end sort_amount
    from data d
    group by d.row_id,d.row_label,d.row_href,d.period_date,d.category,d.vendor_name,d.actor_name,d.currency
    union all
    select r.vendor_id,d.vendor_name,'/performance/vendors/'||r.vendor_id,(normalized->>'to')::date,
      'Vendor ranking',d.vendor_name,null,null,
      jsonb_build_object(
        'vendorPerformance.delivery',round(avg(d.amount) filter(where d.metric='vendorPerformance.delivery'),2)::text,
        'vendorPerformance.compliance',round(avg(d.amount) filter(where d.metric='vendorPerformance.compliance'),2)::text,
        'vendorPerformance.overall',round(avg(d.amount) filter(where d.metric='vendorPerformance.overall'),2)::text
      ),0,avg(d.amount) filter(where d.metric='vendorPerformance.overall')
    from data d join public.vendor_performance_reviews r on r.id=d.row_id
    where p_code='vendor-performance'
    group by r.vendor_id,d.vendor_name
    union all
    select coalesce(c.vendor_id,po.vendor_id,i.vendor_id),d.vendor_name,null,(normalized->>'to')::date,
      'Vendor spend by currency',d.vendor_name,null,d.currency,
      jsonb_build_object(
        'spend.contractValue',(sum(d.amount) filter(where d.metric='spend.contractValue'))::text,
        'spend.poValue',(sum(d.amount) filter(where d.metric='spend.poValue'))::text,
        'spend.invoiceValue',(sum(d.amount) filter(where d.metric='spend.invoiceValue'))::text
      ),0,sum(d.amount) filter(where d.metric='spend.invoiceValue')
    from data d
    left join public.contracts c on d.metric='spend.contractValue' and c.id=d.row_id
    left join public.purchase_orders po on d.metric='spend.poValue' and po.id=d.row_id
    left join public.invoices i on d.metric='spend.invoiceValue' and i.id=d.row_id
    where p_code='spend'
    group by coalesce(c.vendor_id,po.vendor_id,i.vendor_id),d.vendor_name,d.currency
    union all
    select coalesce(q.owner_id,e.created_by,c.created_by,po.issued_by),d.actor_name,null,(normalized->>'to')::date,
      'Manager workload',null,d.actor_name,null,
      jsonb_build_object(
        'productivity.requestsProcessed',(sum(d.amount) filter(where d.metric='productivity.requestsProcessed'))::text,
        'productivity.vendorsEvaluated',(sum(d.amount) filter(where d.metric='productivity.vendorsEvaluated'))::text,
        'productivity.contractsManaged',(sum(d.amount) filter(where d.metric='productivity.contractsManaged'))::text,
        'productivity.purchaseOrdersGenerated',(sum(d.amount) filter(where d.metric='productivity.purchaseOrdersGenerated'))::text
      ),0,sum(d.amount)
    from data d
    left join public.procurement_requests q on d.metric='productivity.requestsProcessed' and q.id=d.row_id
    left join public.vendor_evaluation_runs e on d.metric='productivity.vendorsEvaluated'
      and e.id=case when d.metric='productivity.vendorsEvaluated' then split_part(d.row_href,'/',3)::uuid end
    left join public.contracts c on d.metric='productivity.contractsManaged' and c.id=d.row_id
    left join public.purchase_order_versions po on d.metric='productivity.purchaseOrdersGenerated'
      and po.purchase_order_id=d.row_id and po.version_number=1
    where p_code='productivity'
    group by coalesce(q.owner_id,e.created_by,c.created_by,po.issued_by),d.actor_name
  ), page as (
    select * from rows order by priority,currency,category,sort_amount desc nulls last,period_date desc,row_label,row_id
    limit 1000
  ), columns as (
    select jsonb_build_array(
      jsonb_build_object('key','date','label','Date'),
      jsonb_build_object('key','category','label','Activity'),
      jsonb_build_object('key','vendor','label','Vendor'),
      jsonb_build_object('key','manager','label','Procurement Manager')
    ) || case when p_code in ('spend','contracts') then jsonb_build_array(jsonb_build_object('key','currency','label','Currency'))
       else '[]'::jsonb end
       || coalesce((select jsonb_agg(jsonb_build_object('key',m.metric,'label',m.label) order by m.position)
         from metric_def m where exists(select 1 from data d where d.metric=m.metric)), '[]') value
  )
  select jsonb_build_object(
    'code',definition.code,'title',definition.report_name,'description',definition.report_description,
    'filters',normalized,'generatedAt',now(),
    'summary',coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('key',m.metric,'label',m.label,
      'unit',m.unit,'currency',m.currency))||jsonb_build_object('value',m.value) order by m.position,m.currency) from summary m),'[]'),
    'columns',(select columns.value from columns),
    'rows',coalesce((select jsonb_agg(jsonb_build_object(
      'id',md5(r.row_id::text||coalesce(r.row_href,'')||r.category||r.period_date::text||coalesce(r.currency,''))::uuid,'label',r.row_label,'href',r.row_href,
      'values',jsonb_build_object('date',r.period_date::text,'category',r.category,'vendor',r.vendor_name,
        'manager',r.actor_name,'currency',r.currency)||r.metrics)
      order by r.priority,r.currency,r.category,r.sort_amount desc nulls last,r.period_date desc,r.row_label,r.row_id) from page r),'[]'),
    'trend',coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('period',t.period,'key',t.metric,'label',t.label,
      'currency',t.currency))||jsonb_build_object('value',t.value) order by t.period,t.metric,t.currency) from trend t),'[]'),
    'sourceProcurementIds',coalesce((select jsonb_agg(x.procurement_id order by x.procurement_id)
      from (select distinct d.procurement_id from data d) x),'[]'),
    'sourceWorkflowIds',coalesce((select jsonb_agg(x.workflow_id order by x.workflow_id)
      from (select distinct split_part(d.row_href,'/',3)::uuid workflow_id from data d where p_code='approvals') x),'[]'),
    'truncated',(select count(*)>1000 from rows)
  ) into result;
  return result;
end$$;

revoke all on all functions in schema analytics_private from public,anon,authenticated,service_role;
revoke all on all tables in schema analytics_private from public,anon,authenticated,service_role;
commit;
