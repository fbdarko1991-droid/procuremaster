-- Release 12 scoped dashboard caches and append-only analytics snapshots.
begin;
create table public.kpi_definitions (
 id uuid primary key default gen_random_uuid(), code text unique not null, kpi_name text not null,
 kpi_description text not null, calculation_method text not null,
 display_format text not null check(display_format in ('NUMBER','PERCENTAGE','CURRENCY','DURATION')),
 is_active boolean not null default true, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.dashboard_widgets (
 id uuid primary key default gen_random_uuid(), widget_code text unique not null,
 kpi_definition_id uuid not null references public.kpi_definitions(id),
 widget_name text not null, widget_description text not null,
 widget_type text not null default 'KPI_CARD' check(widget_type in ('KPI_CARD','TABLE','LIST','CHART','ACTION_PANEL')),
 report_code text not null, metric_key text not null, display_order int not null,
 is_active boolean not null default true, created_at timestamptz not null default now()
);
create table public.dashboard_widget_data (
 organization_id uuid not null, viewer_user_id uuid not null, scope_fingerprint text not null,
 widgets jsonb not null check(jsonb_typeof(widgets)='array'), sources_by_report jsonb not null check(jsonb_typeof(sources_by_report)='object'),
 generated_at timestamptz not null, primary key(organization_id,viewer_user_id),
 foreign key(organization_id,viewer_user_id) references public.users(organization_id,id)
);
create index dashboard_widget_refresh_idx on public.dashboard_widget_data(generated_at);
create table public.kpi_snapshots (
 id uuid primary key default gen_random_uuid(), organization_id uuid not null, viewer_user_id uuid not null,
 scope_fingerprint text not null, kpi_definition_id uuid not null references public.kpi_definitions(id),
 snapshot_date date not null, currency_code text not null default '', metric_value numeric, previous_value numeric,
 calculated_at timestamptz not null default now(), created_at timestamptz not null default now(),
 unique(organization_id,viewer_user_id,scope_fingerprint,kpi_definition_id,snapshot_date,currency_code),
 foreign key(organization_id,viewer_user_id) references public.users(organization_id,id)
);
create index kpi_snapshots_period_idx on public.kpi_snapshots(kpi_definition_id,snapshot_date);
create table public.analytics_snapshots (
 id uuid primary key default gen_random_uuid(), organization_id uuid not null, viewer_user_id uuid not null,
 scope_fingerprint text not null, snapshot_date date not null, snapshot_type text not null,
 snapshot_data jsonb not null, created_at timestamptz not null default now(),
 unique(organization_id,viewer_user_id,scope_fingerprint,snapshot_date,snapshot_type),
 foreign key(organization_id,viewer_user_id) references public.users(organization_id,id)
);

-- A rollup retains the canonical measured values, units, filters, and time series
-- emitted by the source calculator. Currency values are stored separately.
do $$
declare table_name text;
begin
 foreach table_name in array array['procurement_metrics','procurement_productivity_metrics','vendor_evaluation_metrics',
  'compliance_metrics','contract_metrics','spend_analytics','approval_analytics','ai_analytics'] loop
  execute format('create table public.%I (
   id uuid primary key default gen_random_uuid(), organization_id uuid not null, viewer_user_id uuid not null,
   scope_fingerprint text not null, reporting_period date not null, metrics jsonb not null, calculated_at timestamptz not null default now(),
   unique(organization_id,viewer_user_id,scope_fingerprint,reporting_period),
   foreign key(organization_id,viewer_user_id) references public.users(organization_id,id))',table_name);
  execute format('create index on public.%I(reporting_period)',table_name);
 end loop;
 foreach table_name in array array['kpi_definitions','dashboard_widgets','dashboard_widget_data','kpi_snapshots','analytics_snapshots',
  'procurement_metrics','procurement_productivity_metrics','vendor_evaluation_metrics','compliance_metrics','contract_metrics',
  'spend_analytics','approval_analytics','ai_analytics'] loop
  execute format('alter table public.%I enable row level security',table_name);
  execute format('revoke all on public.%I from public,anon,authenticated,service_role',table_name);
  if table_name not in ('kpi_definitions','dashboard_widgets','dashboard_widget_data') then
   execute format('create trigger analytics_history_immutable before update or delete or truncate on public.%I
    for each statement execute function identity_private.immutable()',table_name);
  end if;
 end loop;
end
$$;

with definitions(code,label,description,format,report,metric,position) as (
 values
 ('ACTIVE_PROCUREMENT','Active procurements','Open submitted procurement requests','NUMBER','procurement-cycle-time','activeProcurements',10),
 ('CYCLE_TIME','Average procurement cycle time','Days from submission to final vendor selection','DURATION','procurement-cycle-time','cycle.averageDays',20),
 ('VENDOR_REVIEW','Vendors awaiting review','Submitted proposals without a completed evaluation','NUMBER','vendor-evaluations','vendorsAwaitingReview',30),
 ('VENDORS_EVALUATED','Vendor evaluations','Vendors included in completed evaluations','NUMBER','vendor-evaluations','evaluation.vendorsEvaluated',40),
 ('PRODUCTIVITY','Requests processed','Procurement requests processed in the reporting window','NUMBER','productivity','productivity.requestsProcessed',50),
 ('COMPLIANCE','Compliance risks','Vendors with missing, expired or deficient obligations','NUMBER','compliance','compliance.violations',60),
 ('EXPIRING','Contracts expiring soon','Contracts approaching expiry','NUMBER','contracts','contracts.expiring',70),
 ('ACTIVE_CONTRACTS','Active contracts','Current contract commitments','NUMBER','contracts','contracts.active',80),
 ('RENEWAL_MISSES','Renewal misses','Terms expired without a timely terminal renewal decision','NUMBER','renewals','renewals.misses',90),
 ('APPROVAL_TIME','Average approval time','Elapsed approval workflow time in hours','DURATION','approvals','approvals.averageHours',100),
 ('APPROVAL_BOTTLENECKS','Approval bottlenecks','Approval steps delayed beyond their SLA','NUMBER','approvals','approvals.bottlenecks',110),
 ('AI_RECOMMENDATIONS','AI recommendations awaiting review','Current pending AI recommendations','NUMBER','vendor-evaluations','aiRecommendations',120),
 ('CONTRACT_VALUE','Contract commitments','Recorded contract value by currency','CURRENCY','spend','spend.contractValue',130),
 ('PO_VALUE','Purchase order commitments','Issued purchase order value by currency','CURRENCY','spend','spend.poValue',140),
 ('INVOICE_VALUE','Invoice value','Recorded invoice value by currency','CURRENCY','spend','spend.invoiceValue',150),
 ('DELIVERY','Vendor delivery performance','Measured scores in completed performance reviews','PERCENTAGE','vendor-performance','vendorPerformance.delivery',160)
), inserted as (
 insert into public.kpi_definitions(code,kpi_name,kpi_description,calculation_method,display_format)
 select code,label,description,description,format from definitions returning id,code
)
insert into public.dashboard_widgets(widget_code,kpi_definition_id,widget_name,widget_description,report_code,metric_key,display_order)
select d.code,i.id,d.label,d.description,d.report,d.metric,d.position from definitions d join inserted i using(code);

create function analytics_private.dashboard_extras(p_user_id uuid,p_scope jsonb)
returns jsonb language sql stable security definer set search_path='' as $$
 with eligible as (
  select q.id,q.status,q.submitted_at,
    (p_scope->>'isManager')::boolean or
    (p_scope->>'isDepartmentHead')::boolean and (p_scope->'departmentIds') ? q.department_id::text as sourcing_visible
  from public.procurement_requests q
  where q.organization_id=(p_scope->>'organizationId')::uuid and q.deleted_at is null
 ), active_requests as (
  select id from eligible where submitted_at is not null and status not in ('COMPLETED','CANCELLED')
    and sourcing_visible
 ), pending_vendor_reviews as (
  select distinct p.vendor_id,e.id request_id from active_requests e
  join public.rfps f on f.procurement_request_id=e.id join public.proposals p on p.rfp_id=f.id
  where approval_private.user_role((p_scope->>'organizationId')::uuid,p_user_id,'PROCUREMENT_MANAGER','proposals.read')
    and p.status='SUBMITTED' and p.deleted_at is null and not exists(
      select 1 from public.vendor_evaluation_runs v join public.vendor_score_components c on c.evaluation_id=v.id and c.proposal_id=p.id
      where v.procurement_id=e.id and v.status='COMPLETED' and not v.stale)
 ), recommendations as (
  select e.id,r.id result_id from eligible e
  join public.vendor_evaluation_runs v on v.procurement_id=e.id and not v.stale
  join public.ai_jobs j on j.entity_id=v.id and j.job_type='VENDOR_RECOMMENDATION'
  join lateral (select a.* from public.ai_result_versions a where a.job_id=j.id order by a.version_number desc limit 1) r on true
  where (e.sourcing_visible or (p_scope->>'isFinance')::boolean)
    and approval_private.user_role((p_scope->>'organizationId')::uuid,p_user_id,'PROCUREMENT_MANAGER','ai.read')
    and r.review_status='PENDING' and not r.stale and ai_private.parent_current(j)
 )
 select jsonb_build_object(
  'procurement-cycle-time',jsonb_build_array(jsonb_build_object('key','activeProcurements','unit','count',
    'value',(select count(*)::text from active_requests))),
  'vendor-evaluations',jsonb_build_array(
   jsonb_build_object('key','vendorsAwaitingReview','unit','count','value',
     case when approval_private.user_role((p_scope->>'organizationId')::uuid,p_user_id,'PROCUREMENT_MANAGER','proposals.read')
       then (select count(distinct vendor_id)::text from pending_vendor_reviews) end),
   jsonb_build_object('key','aiRecommendations','unit','count','value',
     case when approval_private.user_role((p_scope->>'organizationId')::uuid,p_user_id,'PROCUREMENT_MANAGER','ai.read')
       then (select count(*)::text from recommendations) end)),
  'sourceProcurementIds',jsonb_build_object(
    'procurement-cycle-time',coalesce((select jsonb_agg(id) from active_requests),'[]'::jsonb),
    'vendor-evaluations',coalesce((select jsonb_agg(id) from (
      select request_id id from pending_vendor_reviews union select id from recommendations
    ) sources),'[]'::jsonb)))
$$;

create function analytics_private.analytic_reports(p_user_id uuid,p_catalog jsonb,p_filters jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare report_code text; output jsonb:='{}'::jsonb;
begin
 for report_code in select value->>'code' from jsonb_array_elements(p_catalog->'reports') loop
  output:=output||jsonb_build_object(report_code,analytics_private.report_data(p_user_id,report_code,p_filters));
 end loop;
 return output;
end
$$;

create function analytics_private.snapshot_values(p_report jsonb)
returns jsonb language sql immutable set search_path='' as $$
 select jsonb_build_object('filters',p_report->'filters','summary',p_report->'summary','trend',p_report->'trend')
$$;

create function analytics_private.store_analytics_history(p_user_id uuid,p_scope jsonb,p_catalog jsonb,p_reports jsonb,p_day date)
returns void language plpgsql security definer set search_path='' as $$
declare org uuid:=(p_scope->>'organizationId')::uuid; fingerprint text:=p_scope->>'fingerprint';
 previous_month date:=(date_trunc('month',p_day::timestamp)-interval '1 month')::date;
 month_end date:=date_trunc('month',p_day::timestamp)::date-1;
 report_code text; target_table text; metrics jsonb; monthly jsonb;
begin
 for report_code,target_table in select * from (values
  ('procurement-cycle-time','procurement_metrics'),('productivity','procurement_productivity_metrics'),
  ('vendor-evaluations','vendor_evaluation_metrics'),('compliance','compliance_metrics'),
  ('contracts','contract_metrics'),('spend','spend_analytics'),('approvals','approval_analytics')
 ) targets(code,table_name)
 loop
  if p_reports ? report_code and p_reports->report_code<>'null'::jsonb then
   execute format('insert into public.%I(organization_id,viewer_user_id,scope_fingerprint,reporting_period,metrics)
     values($1,$2,$3,$4,$5) on conflict do nothing',target_table)
    using org,p_user_id,fingerprint,p_day,analytics_private.snapshot_values(p_reports->report_code);
  end if;
 end loop;

 if approval_private.user_role(org,p_user_id,'PROCUREMENT_MANAGER','ai.read') then
  insert into public.ai_analytics(organization_id,viewer_user_id,scope_fingerprint,reporting_period,metrics)
  select org,p_user_id,fingerprint,p_day,jsonb_build_object(
   'aiJobsCompleted',count(*) filter(where j.status='COMPLETED'), 'aiJobsFailed',count(*) filter(where j.status='FAILED'),
   'aiOverridesCount',(select count(*) from public.ai_overrides o where o.organization_id=org and o.created_at>=p_day-89 and o.created_at<p_day+1),
   'averageConfidenceScore',round(avg(r.confidence),2))
  from public.ai_jobs j left join lateral (select v.confidence from public.ai_result_versions v where v.job_id=j.id
    order by v.version_number desc limit 1) r on true
  where j.organization_id=org and coalesce(j.completed_at,j.created_at)>=p_day-89
    and coalesce(j.completed_at,j.created_at)<p_day+1 on conflict do nothing;
 end if;

 if exists(select 1 from public.analytics_snapshots s where s.organization_id=org and s.viewer_user_id=p_user_id
   and s.scope_fingerprint=fingerprint and s.snapshot_date=previous_month) then return; end if;
 monthly:=analytics_private.analytic_reports(p_user_id,p_catalog,jsonb_build_object('from',previous_month,'to',month_end));
 for report_code,metrics in select key,analytics_private.snapshot_values(value) from jsonb_each(monthly) where value<>'null'::jsonb loop
  insert into public.analytics_snapshots(organization_id,viewer_user_id,scope_fingerprint,snapshot_date,snapshot_type,snapshot_data)
  values(org,p_user_id,fingerprint,previous_month,report_code,metrics) on conflict do nothing;
 end loop;
end
$$;

create function analytics_private.dashboard_sources_visible(p_user_id uuid,p_sources jsonb)
returns boolean language sql stable security definer set search_path='' as $$
 with viewer as materialized (select analytics_private.scope(p_user_id) as access)
 select not exists(
   select 1 from viewer cross join jsonb_each(p_sources) scope(code,ids)
   where analytics_private.report_allowed(p_user_id,scope.code) is distinct from true
     or exists(select 1 from jsonb_array_elements_text(scope.ids) source(id)
       left join public.procurement_requests q
         on q.id=source.id::uuid and q.organization_id=(viewer.access->>'organizationId')::uuid
         and q.deleted_at is null
       where q.id is null or (
         (viewer.access->>'isManager')::boolean
         or (viewer.access->>'isFinance')::boolean and scope.code in ('spend','contracts','renewals','approvals')
         or (viewer.access->>'isDepartmentHead')::boolean and (viewer.access->'departmentIds') ? q.department_id::text
       ) is distinct from true)
 )
$$;

create function public.analytics_dashboard()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=(identity_private.actor()).id; current_scope jsonb; cached public.dashboard_widget_data;
begin
 current_scope:=analytics_private.scope(actor);
 if current_scope is null then raise exception 'Reporting access denied' using errcode='42501'; end if;
 select * into cached from public.dashboard_widget_data d where d.viewer_user_id=actor
  and d.organization_id=(current_scope->>'organizationId')::uuid and d.scope_fingerprint=current_scope->>'fingerprint';
 if cached.viewer_user_id is null or not analytics_private.dashboard_sources_visible(actor,cached.sources_by_report) then
   return jsonb_build_object('generatedAt',null,'widgets','[]'::jsonb,'refreshAvailable',true);
 end if;
 return jsonb_build_object('generatedAt',cached.generated_at,'widgets',cached.widgets,'refreshAvailable',true);
end
$$;

create function public.analytics_refresh_dashboard(p_user_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare current_scope jsonb; org uuid; fingerprint text; day date:=current_date; catalog jsonb; reports jsonb;
 extras jsonb; widgets jsonb; sources jsonb; finished timestamptz; cached public.dashboard_widget_data;
begin
 if auth.role() is distinct from 'service_role' then raise exception 'Analytics worker required' using errcode='42501'; end if;
 if p_user_id is null then raise exception 'Viewer is required' using errcode='22023'; end if;
 perform pg_advisory_xact_lock(hashtextextended('analytics-dashboard:'||p_user_id::text,0));
 current_scope:=analytics_private.scope(p_user_id);
 if current_scope is null then raise exception 'Reporting access denied' using errcode='42501'; end if;
 org:=(current_scope->>'organizationId')::uuid;
 fingerprint:=current_scope->>'fingerprint';
 select * into cached from public.dashboard_widget_data d where d.organization_id=org and d.viewer_user_id=p_user_id
  and d.scope_fingerprint=fingerprint and d.generated_at>clock_timestamp()-interval '30 seconds';
 if found and analytics_private.dashboard_sources_visible(p_user_id,cached.sources_by_report) then
  return jsonb_build_object('processed',false);
 end if;

 catalog:=analytics_private.catalog(p_user_id);
 reports:=analytics_private.analytic_reports(p_user_id,catalog,jsonb_build_object('from',day-89,'to',day));
 extras:=analytics_private.dashboard_extras(p_user_id,current_scope);
 select coalesce(jsonb_object_agg(r.code,
   coalesce(r.data->'sourceProcurementIds','[]'::jsonb)||coalesce(extras->'sourceProcurementIds'->r.code,'[]'::jsonb)),
   '{}'::jsonb) into sources
 from jsonb_each(reports) r(code,data) where r.data<>'null'::jsonb;

 finished:=clock_timestamp();
 with measurements as (
  select w.*,metric from public.dashboard_widgets w
  join public.kpi_definitions k on k.id=w.kpi_definition_id and k.is_active
  cross join lateral jsonb_array_elements(
   coalesce(reports->w.report_code->'summary','[]'::jsonb)||coalesce(extras->w.report_code,'[]'::jsonb)
  ) metric
  where w.is_active and reports ? w.report_code and reports->w.report_code<>'null'::jsonb and metric->>'key'=w.metric_key
   and (w.metric_key not in ('vendorsAwaitingReview','aiRecommendations') or metric->>'value' is not null)
 ), saved as (
  insert into public.kpi_snapshots(organization_id,viewer_user_id,scope_fingerprint,kpi_definition_id,snapshot_date,
    currency_code,metric_value,previous_value,calculated_at)
  select org,p_user_id,fingerprint,m.kpi_definition_id,day,coalesce(m.metric->>'currency',''),(m.metric->>'value')::numeric,
   (select s.metric_value from public.kpi_snapshots s where s.organization_id=org and s.viewer_user_id=p_user_id
    and s.scope_fingerprint=fingerprint and s.kpi_definition_id=m.kpi_definition_id and s.snapshot_date<day
    and s.currency_code=coalesce(m.metric->>'currency','') order by s.snapshot_date desc limit 1),finished
  from measurements m on conflict do nothing returning id
 )
 select coalesce(jsonb_agg(jsonb_build_object(
  'key',lower(m.widget_code)||coalesce('-'||(m.metric->>'currency'),''),
  'label',m.widget_name,'reportCode',m.report_code,'value',m.metric->'value','unit',m.metric->'unit'
 )||case when m.metric ? 'currency' then jsonb_build_object('currency',m.metric->'currency') else '{}'::jsonb end
 order by m.display_order,m.metric->>'currency'),'[]'::jsonb) into widgets from measurements m;

 insert into public.dashboard_widget_data(organization_id,viewer_user_id,scope_fingerprint,widgets,sources_by_report,generated_at)
 values(org,p_user_id,fingerprint,widgets,sources,finished)
 on conflict(organization_id,viewer_user_id) do update set scope_fingerprint=excluded.scope_fingerprint,
  widgets=excluded.widgets,sources_by_report=excluded.sources_by_report,generated_at=excluded.generated_at;
 perform analytics_private.store_analytics_history(p_user_id,current_scope,catalog,reports,day);
 return jsonb_build_object('processed',true);
end
$$;

create function public.analytics_refresh_batch(p_limit integer default 6)
returns jsonb language plpgsql security definer set search_path='' as $$
declare viewer uuid; refreshed integer:=0; failures integer:=0; result jsonb;
begin
 if auth.role() is distinct from 'service_role' then raise exception 'Analytics worker required' using errcode='42501'; end if;
 if p_limit is null or p_limit not between 1 and 20 then raise exception 'Invalid batch limit' using errcode='22023'; end if;
 if not pg_try_advisory_xact_lock(hashtextextended('analytics-dashboard-scheduler',0)) then
  return jsonb_build_object('refreshed',0,'failed',0);
 end if;
 for viewer in
  select u.id from public.users u
  left join public.dashboard_widget_data d on d.organization_id=u.organization_id and d.viewer_user_id=u.id
  cross join lateral analytics_private.scope(u.id) as scopes(viewer_scope)
  where u.status='ACTIVE' and u.deleted_at is null and viewer_scope is not null
   and (d.generated_at is null or d.generated_at<date_trunc('day',now()) or d.scope_fingerprint<>viewer_scope->>'fingerprint')
  order by d.generated_at nulls first,u.id limit p_limit
 loop
  begin
   result:=public.analytics_refresh_dashboard(viewer);
   if (result->>'processed')::boolean then refreshed:=refreshed+1; end if;
  exception when others then
   failures:=failures+1;
  end;
 end loop;
 return jsonb_build_object('refreshed',refreshed,'failed',failures);
end
$$;

revoke all on function analytics_private.dashboard_extras(uuid,jsonb),analytics_private.analytic_reports(uuid,jsonb,jsonb),
 analytics_private.snapshot_values(jsonb),analytics_private.dashboard_sources_visible(uuid,jsonb),analytics_private.store_analytics_history(uuid,jsonb,jsonb,jsonb,date)
 from public,anon,authenticated,service_role;
revoke all on function public.analytics_dashboard(),public.analytics_refresh_dashboard(uuid),public.analytics_refresh_batch(integer)
 from public,anon,authenticated,service_role;
grant execute on function public.analytics_dashboard() to authenticated;
grant execute on function public.analytics_refresh_dashboard(uuid),public.analytics_refresh_batch(integer) to service_role;
commit;
