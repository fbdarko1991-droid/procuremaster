begin;
alter table public.documents drop constraint document_parent_type;
alter table public.documents add constraint document_parent_type check(entity_type in
 ('WORKSPACE','PROCUREMENT_REQUEST','RFP','COMPLIANCE_DOCUMENT','PROPOSAL','MESSAGE_ATTACHMENT','CONTRACT','PURCHASE_ORDER','INVOICE','REPORT_EXECUTION'));
alter table public.document_upload_reservations drop constraint document_upload_reservations_entity_type_check;
alter table public.document_upload_reservations add constraint document_upload_reservations_entity_type_check check(entity_type in
 ('WORKSPACE','PROCUREMENT_REQUEST','RFP','COMPLIANCE_DOCUMENT','PROPOSAL','MESSAGE_ATTACHMENT','CONTRACT','PURCHASE_ORDER','INVOICE','REPORT_EXECUTION'));

create table public.report_executions (
 id uuid primary key default gen_random_uuid(),
 organization_id uuid not null references public.organizations(id),
 report_definition_id uuid not null references public.report_definitions(id),
 requested_by_user_id uuid not null,
 report_parameters jsonb not null,
 requested_parameters jsonb not null,
 scope_key text not null,
 output_format text check (output_format in ('pdf','xlsx')),
 execution_status text not null default 'QUEUED' check(execution_status in ('QUEUED','PROCESSING','COMPLETED','FAILED')),
 result jsonb,
 generated_file_document_id uuid,
 idempotency_key uuid not null,
 lease_token uuid,
 lease_until timestamptz,
 attempts integer not null default 0,
 started_at timestamptz,
 completed_at timestamptz,
 created_at timestamptz not null default clock_timestamp(),
 unique(organization_id,requested_by_user_id,idempotency_key),
 foreign key(organization_id,requested_by_user_id) references public.users(organization_id,id),
 foreign key(organization_id,generated_file_document_id) references public.documents(organization_id,id)
);
create index report_execution_queue on public.report_executions(created_at,id) where execution_status in ('QUEUED','PROCESSING');
create index report_execution_owner on public.report_executions(organization_id,requested_by_user_id,created_at desc);
alter table public.report_executions enable row level security;
revoke all on public.report_executions from public,anon,authenticated,service_role;
create trigger report_execution_no_delete before delete or truncate on public.report_executions for each statement execute function identity_private.immutable();
create function analytics_private.freeze_report() returns trigger language plpgsql set search_path='' as $$
begin
 if old.execution_status in ('COMPLETED','FAILED') then raise exception 'Completed report executions are immutable' using errcode='42501'; end if;
 return new;
end$$;
create trigger report_execution_immutable before update on public.report_executions for each row execute function analytics_private.freeze_report();

create function analytics_private.run_visible(r public.report_executions, actor uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select r.requested_by_user_id=actor
 and r.scope_key=(scope.access->>'baseFingerprint')
 and analytics_private.report_allowed(actor,d.code)
 and not exists(select 1 from jsonb_array_elements_text(coalesce(r.result->'sourceProcurementIds','[]')) x(id)
                where not analytics_private.can_read_procurement(actor,x.id::uuid,d.code))
 and ((scope.access->>'isManager')::boolean or not exists(
   select 1 from jsonb_array_elements_text(coalesce(r.result->'sourceWorkflowIds','[]')) x(id)
   where not coalesce(scope.access->'workflowIds' ? x.id,false)))
 from public.report_definitions d
 cross join lateral (select analytics_private.scope(actor) access) scope
 where d.id=r.report_definition_id
$$;

create function analytics_private.run_json(r public.report_executions, full_result boolean default true) returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',r.id,'code',d.code,'status',r.execution_status,'format',r.output_format,
  'filters',r.report_parameters,'requestedAt',r.created_at,'completedAt',r.completed_at,'hasFile',r.generated_file_document_id is not null,
  'report',case when full_result and r.execution_status='COMPLETED' then r.result-'sourceProcurementIds'-'sourceWorkflowIds' end,
  'error',case when r.execution_status='FAILED' then 'Report generation failed. Start a new report to try again.' end)
 from public.report_definitions d where d.id=r.report_definition_id
$$;

create function public.reporting_dispatch(p_operation text,p_payload jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare a public.users; r public.report_executions; d public.report_definitions; current_scope jsonb;
 normalized jsonb; output text; request_key uuid; selected_code text; v public.document_versions;
begin
 a:=identity_private.lock_actor('reports.read');
 current_scope:=analytics_private.scope(a.id);
 if current_scope is null then raise exception 'Reporting access unavailable' using errcode='42501'; end if;
 perform procurement_private.keys(p_payload,case p_operation when 'catalog' then array[]::text[]
  when 'runs.list' then array['code'] when 'runs.create' then array['code','filters','format','idempotencyKey']
  when 'runs.get' then array['id'] when 'runs.download' then array['id'] else array[]::text[] end);
 if p_operation='catalog' then return analytics_private.catalog(a.id); end if;
 if p_operation='runs.list' then
   return coalesce((select jsonb_agg(analytics_private.run_json(item,false) order by item.created_at desc,item.id desc)
     from (select x.* from public.report_executions x join public.report_definitions def on def.id=x.report_definition_id
       where x.organization_id=a.organization_id and x.requested_by_user_id=a.id
         and (p_payload->>'code' is null or def.code=p_payload->>'code') and analytics_private.run_visible(x,a.id)
       order by x.created_at desc,x.id desc limit 50) item),'[]');
 end if;
 if p_operation='runs.create' then
   selected_code:=p_payload->>'code';
   if not analytics_private.report_allowed(a.id,selected_code) then
     raise exception 'Report unavailable' using errcode='42501';
   end if;
   select * into d from public.report_definitions where code=selected_code and is_active;
   if jsonb_typeof(p_payload->'filters') is distinct from 'object' then
     raise exception 'Report filters must be an object' using errcode='22023';
   end if;
   normalized:=analytics_private.normalize_filters(p_payload->'filters');
   output:=p_payload->>'format';
   request_key:=(p_payload->>'idempotencyKey')::uuid;
   if request_key is null or (output is not null and output not in ('pdf','xlsx')) then
     raise exception 'Invalid report parameters' using errcode='22023';
   end if;
   select * into r from public.report_executions where organization_id=a.organization_id and requested_by_user_id=a.id and idempotency_key=request_key;
   if r.id is not null then
     if r.report_definition_id<>d.id or r.requested_parameters is distinct from p_payload->'filters' or r.output_format is distinct from output or not coalesce(analytics_private.run_visible(r,a.id),false) then
       raise exception 'Report request changed' using errcode='PT409';
     end if;
   else
     insert into public.report_executions(organization_id,report_definition_id,requested_by_user_id,report_parameters,requested_parameters,output_format,scope_key,idempotency_key)
     values(a.organization_id,d.id,a.id,normalized,p_payload->'filters',output,current_scope->>'baseFingerprint',request_key) returning * into r;
   end if;
   return analytics_private.run_json(r);
 end if;
 if p_operation not in ('runs.get','runs.download') then raise exception 'Unknown report operation' using errcode='22023'; end if;
 select * into r from public.report_executions where id=(p_payload->>'id')::uuid and organization_id=a.organization_id;
 if r.id is null or not coalesce(analytics_private.run_visible(r,a.id),false) then raise exception 'Report unavailable' using errcode='42501'; end if;
 if p_operation='runs.get' then return analytics_private.run_json(r); end if;
 if r.execution_status<>'COMPLETED' or r.generated_file_document_id is null then raise exception 'Report export unavailable' using errcode='42501'; end if;
 select dv.* into v from public.document_versions dv join public.documents doc on doc.id=dv.document_id and doc.organization_id=dv.organization_id
 where doc.organization_id=a.organization_id and doc.id=r.generated_file_document_id
 and doc.entity_type='REPORT_EXECUTION' and doc.entity_id=r.id and doc.deleted_at is null and dv.version_number=1;
 if v.id is null then raise exception 'Report file unavailable' using errcode='42501'; end if;
 insert into public.document_access_logs(organization_id,document_id,version_id,user_id,action)
 values(a.organization_id,v.document_id,v.id,a.id,'DOWNLOAD');
 return to_jsonb(v);
end$$;

create function public.reporting_worker_claim(p_id uuid default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare r public.report_executions; d public.report_definitions; token uuid:=gen_random_uuid(); data jsonb; retired_object text;
begin
 if auth.role() is distinct from 'service_role' then raise exception 'Worker required' using errcode='42501'; end if;
 select * into r from public.report_executions x where (p_id is null or x.id=p_id)
 and (x.execution_status='QUEUED' or (x.execution_status='PROCESSING' and x.lease_until<=clock_timestamp()))
 order by x.created_at,x.id limit 1 for update skip locked;
 if r.id is null then return null; end if;
 if r.lease_token is not null and r.output_format is not null then
   retired_object:=r.organization_id||'/reports/'||r.id||'/'||r.lease_token||'.'||r.output_format;
 end if;
 if r.attempts>=3 or not coalesce(analytics_private.run_visible(r,r.requested_by_user_id),false) then
   update public.report_executions set execution_status='FAILED',completed_at=clock_timestamp(),lease_token=null,lease_until=null where id=r.id;
   return jsonb_build_object('processed',true,'previousPath',retired_object);
 end if;
 select * into d from public.report_definitions where id=r.report_definition_id and is_active;
 begin
   if d.id is null then raise exception 'Report definition unavailable'; end if;
   data:=analytics_private.report_data(r.requested_by_user_id,d.code,r.report_parameters);
   if jsonb_typeof(data) is distinct from 'object' or jsonb_typeof(data->'sourceProcurementIds') is distinct from 'array' then
     raise exception 'Report facts unavailable';
   end if;
 exception when others then
   update public.report_executions set execution_status='FAILED',completed_at=clock_timestamp(),lease_token=null,lease_until=null where id=r.id;
   return jsonb_build_object('processed',true,'previousPath',retired_object);
 end;
 update public.report_executions set execution_status='PROCESSING',lease_token=token,lease_until=clock_timestamp()+interval '5 minutes',
   result=data,attempts=attempts+1,started_at=coalesce(started_at,clock_timestamp()) where id=r.id;
 return jsonb_build_object('processed',true,'id',r.id,'leaseToken',token,'format',r.output_format,'report',data-'sourceProcurementIds'-'sourceWorkflowIds',
   'previousPath',retired_object,
   'path',case when r.output_format is not null then r.organization_id||'/reports/'||r.id||'/'||token||'.'||r.output_format end);
end$$;

create function public.reporting_worker_finish(p_id uuid,p_lease_token uuid,p_success boolean,p_sha256 text default null,p_size bigint default null)
returns boolean language plpgsql security definer set search_path='' as $$
declare r public.report_executions; doc_id uuid; res_id uuid; ver_id uuid; object_path text; file_name text; mime text; report_code text;
begin
 if auth.role() is distinct from 'service_role' then raise exception 'Worker required' using errcode='42501'; end if;
 select * into r from public.report_executions where id=p_id for update;
 if r.id is null or r.execution_status<>'PROCESSING' or r.lease_token is distinct from p_lease_token or r.lease_until<=clock_timestamp() then
   raise exception 'Report worker lease expired' using errcode='PT409';
 end if;
 if not coalesce(p_success,false) or not coalesce(analytics_private.run_visible(r,r.requested_by_user_id),false) then
   update public.report_executions set execution_status='FAILED',result=null,lease_token=null,lease_until=null,completed_at=clock_timestamp() where id=r.id;
   return false;
 end if;
 if r.output_format is not null then
   object_path:=r.organization_id||'/reports/'||r.id||'/'||p_lease_token||'.'||r.output_format;
   mime:=case r.output_format when 'pdf' then 'application/pdf' else 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' end;
   select code into report_code from public.report_definitions where id=r.report_definition_id;
   file_name:=report_code||'-'||r.id||'.'||r.output_format;
   if p_sha256 is null or p_sha256 !~ '^[0-9a-f]{64}$' or p_size is null or p_size not between 1 and 52428800
     or not exists(select 1 from storage.objects where bucket_id='attachments' and name=object_path
       and (metadata->>'size')::bigint=p_size and metadata->>'mimetype'=mime) then
     raise exception 'Stored report file unavailable' using errcode='22023';
   end if;
   doc_id:=gen_random_uuid(); res_id:=gen_random_uuid();
   insert into public.document_upload_reservations(id,organization_id,document_id,is_new,uploaded_by,file_name,file_extension,mime_type,
     file_size_bytes,storage_path,entity_type,entity_id,status,sha256)
   values(res_id,r.organization_id,doc_id,true,r.requested_by_user_id,file_name,r.output_format,mime,p_size,object_path,'REPORT_EXECUTION',r.id,'VALIDATED',p_sha256);
   insert into public.documents(id,organization_id,entity_type,entity_id,document_type,file_name,file_extension,mime_type,storage_bucket,
     storage_path,file_size_bytes,version_number,uploaded_by)
   values(doc_id,r.organization_id,'REPORT_EXECUTION',r.id,'GENERAL_ATTACHMENT',file_name,r.output_format,mime,'attachments',object_path,p_size,1,r.requested_by_user_id);
   insert into public.document_versions(organization_id,document_id,reservation_id,version_number,file_name,file_extension,mime_type,
     file_size_bytes,storage_bucket,storage_path,sha256,uploaded_by)
   values(r.organization_id,doc_id,res_id,1,file_name,r.output_format,mime,p_size,'attachments',object_path,p_sha256,r.requested_by_user_id) returning id into ver_id;
   update public.document_upload_reservations set status='COMPLETED',completed_version_id=ver_id where id=res_id;
 end if;
 update public.report_executions set execution_status='COMPLETED',generated_file_document_id=doc_id,lease_token=null,lease_until=null,
   completed_at=clock_timestamp() where id=r.id;
 return true;
end$$;

revoke all on function analytics_private.freeze_report(),analytics_private.run_visible(public.report_executions,uuid),
 analytics_private.run_json(public.report_executions,boolean),public.reporting_dispatch(text,jsonb),
 public.reporting_worker_claim(uuid),public.reporting_worker_finish(uuid,uuid,boolean,text,bigint) from public,anon,authenticated,service_role;
grant execute on function public.reporting_dispatch(text,jsonb) to authenticated;
grant execute on function public.reporting_worker_claim(uuid),public.reporting_worker_finish(uuid,uuid,boolean,text,bigint) to service_role;
commit;
