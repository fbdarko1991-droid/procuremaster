-- Release 6: private drafts, immutable submission packages and contextual clarifications.
begin;
create schema proposal_private;
revoke all on schema proposal_private from public,anon,authenticated,service_role;
create sequence proposal_private.proposal_codes;
create table public.proposals (
 id uuid primary key default gen_random_uuid(),organization_id uuid not null references public.organizations(id),code varchar(50),rfp_id uuid not null,vendor_id uuid not null,invitation_id uuid not null,submitted_by_contact_id uuid,
 proposal_title varchar(255) not null default '',executive_summary text not null default '',proposed_value numeric(18,2),currency_code varchar(3) not null default '',
 status text not null default 'DRAFT' check(status in ('DRAFT','SUBMITTED','UNDER_REVIEW','CLARIFICATION_REQUIRED','UPDATED','WITHDRAWN','SHORTLISTED','NOT_SHORTLISTED','SELECTED')),
 current_version_number integer not null default 0,revision integer not null default 1 check(revision>0),ai_status text not null default 'PENDING' check(ai_status in ('PENDING','PROCESSING','COMPLETED','FAILED')),
 submitted_at timestamptz,withdrawn_at timestamptz,withdrawal_reason text,created_at timestamptz not null default now(),updated_at timestamptz not null default now(),created_by uuid,updated_by uuid,created_by_contact_id uuid not null,updated_by_contact_id uuid,deleted_at timestamptz,
 unique(organization_id,id),unique(organization_id,code),unique(rfp_id,vendor_id),
 foreign key(organization_id,rfp_id) references public.rfps(organization_id,id),foreign key(organization_id,vendor_id) references public.vendors(organization_id,id),foreign key(organization_id,invitation_id) references public.vendor_invitations(organization_id,id),
 foreign key(organization_id,submitted_by_contact_id) references public.vendor_contacts(organization_id,id),foreign key(organization_id,created_by_contact_id) references public.vendor_contacts(organization_id,id),foreign key(organization_id,updated_by_contact_id) references public.vendor_contacts(organization_id,id),foreign key(organization_id,created_by) references public.users(organization_id,id),foreign key(organization_id,updated_by) references public.users(organization_id,id)
);
create table public.proposal_drafts (
 id uuid primary key default gen_random_uuid(),organization_id uuid not null,proposal_id uuid not null unique,vendor_id uuid not null,rfp_id uuid not null,
 draft_content jsonb not null default '{"title":"","executiveSummary":"","proposedValue":null,"currencyCode":"","submissionNotes":"","wizardStep":1}',
 auto_saved_at timestamptz not null default now(),created_at timestamptz not null default now(),updated_at timestamptz not null default now(),
 unique(vendor_id,rfp_id),foreign key(organization_id,proposal_id) references public.proposals(organization_id,id),foreign key(organization_id,vendor_id) references public.vendors(organization_id,id),foreign key(organization_id,rfp_id) references public.rfps(organization_id,id)
);
create table public.proposal_versions (
 id uuid primary key default gen_random_uuid(),organization_id uuid not null,proposal_id uuid not null,version_number integer not null,proposal_title varchar(255) not null,executive_summary text not null,proposed_value numeric(18,2) not null,currency_code varchar(3) not null,submission_notes text not null,created_by_contact_id uuid not null,idempotency_key uuid not null,submission_revision integer not null,created_at timestamptz not null default now(),
 unique(organization_id,id),unique(proposal_id,version_number),unique(proposal_id,idempotency_key),foreign key(organization_id,proposal_id) references public.proposals(organization_id,id),foreign key(organization_id,created_by_contact_id) references public.vendor_contacts(organization_id,id)
);
create table public.proposal_documents (
 organization_id uuid not null,proposal_id uuid not null,document_id uuid not null,role text not null check(role in ('PROPOSAL','PRICING','TECHNICAL','SUPPORTING')),created_at timestamptz not null default now(),primary key(proposal_id,document_id),foreign key(organization_id,proposal_id) references public.proposals(organization_id,id),foreign key(organization_id,document_id) references public.documents(organization_id,id)
);
create table public.proposal_version_documents (
 organization_id uuid not null,proposal_version_id uuid not null,document_id uuid not null,document_version_id uuid not null,role text not null check(role in ('PROPOSAL','PRICING','TECHNICAL','SUPPORTING','COMPLIANCE')),primary key(proposal_version_id,document_id),foreign key(organization_id,proposal_version_id) references public.proposal_versions(organization_id,id),foreign key(organization_id,document_id) references public.documents(organization_id,id),foreign key(organization_id,document_version_id) references public.document_versions(organization_id,id)
);
create table public.proposal_submission_checklists (
 id uuid primary key default gen_random_uuid(),organization_id uuid not null,proposal_id uuid not null,checklist_item varchar(255) not null,is_completed boolean not null,completed_at timestamptz,created_at timestamptz not null default now(),unique(proposal_id,checklist_item),foreign key(organization_id,proposal_id) references public.proposals(organization_id,id)
);
create table public.proposal_clarifications (
 id uuid primary key default gen_random_uuid(),organization_id uuid not null,proposal_id uuid not null,requested_by_user_id uuid not null,vendor_contact_id uuid,clarification_subject varchar(255) not null,clarification_request text not null,vendor_response text,status text not null default 'AWAITING_VENDOR_RESPONSE' check(status in ('OPEN','AWAITING_VENDOR_RESPONSE','RESPONDED','CLOSED')),revision integer not null default 1,
 requested_at timestamptz not null default now(),responded_at timestamptz,closed_at timestamptz,close_comment text,created_at timestamptz not null default now(),updated_at timestamptz not null default now(),unique(organization_id,id),foreign key(organization_id,proposal_id) references public.proposals(organization_id,id),foreign key(organization_id,requested_by_user_id) references public.users(organization_id,id),foreign key(organization_id,vendor_contact_id) references public.vendor_contacts(organization_id,id)
);
create table public.proposal_timeline_events (
 id uuid primary key default gen_random_uuid(),organization_id uuid not null,proposal_id uuid not null,event_type text not null,event_description text not null,triggered_by_user_id uuid,triggered_by_contact_id uuid,event_timestamp timestamptz not null default now(),created_at timestamptz not null default now(),check(num_nonnulls(triggered_by_user_id,triggered_by_contact_id)=1),foreign key(organization_id,proposal_id) references public.proposals(organization_id,id),foreign key(organization_id,triggered_by_user_id) references public.users(organization_id,id),foreign key(organization_id,triggered_by_contact_id) references public.vendor_contacts(organization_id,id)
);
create table public.proposal_activity_logs (
 id uuid primary key default gen_random_uuid(),organization_id uuid not null,proposal_id uuid not null,activity_type varchar(100) not null,activity_details jsonb not null,performed_by_user_id uuid,performed_by_contact_id uuid,created_at timestamptz not null default now(),check(num_nonnulls(performed_by_user_id,performed_by_contact_id)=1),foreign key(organization_id,proposal_id) references public.proposals(organization_id,id),foreign key(organization_id,performed_by_user_id) references public.users(organization_id,id),foreign key(organization_id,performed_by_contact_id) references public.vendor_contacts(organization_id,id)
);
create table public.proposal_upload_contexts (
 organization_id uuid not null,reservation_id uuid primary key,proposal_id uuid not null,role text not null,clarification_id uuid,foreign key(organization_id,reservation_id) references public.document_upload_reservations(organization_id,id),foreign key(organization_id,proposal_id) references public.proposals(organization_id,id),foreign key(organization_id,clarification_id) references public.proposal_clarifications(organization_id,id)
);
create index proposals_org_status_idx on public.proposals(organization_id,status,submitted_at desc);
create index proposals_vendor_idx on public.proposals(vendor_id);
create index proposal_versions_parent_idx on public.proposal_versions(proposal_id,version_number desc);
create index proposal_clarification_parent_idx on public.proposal_clarifications(proposal_id,status,requested_at);
create index proposal_timeline_parent_idx on public.proposal_timeline_events(proposal_id,event_type,event_timestamp);
create index proposal_activity_parent_idx on public.proposal_activity_logs(proposal_id,created_at);
create index proposal_pinned_document_idx on public.proposal_version_documents(document_id,document_version_id);
create index proposal_upload_parent_idx on public.proposal_upload_contexts(proposal_id);
do $$ declare t text;begin foreach t in array array['proposals','proposal_drafts','proposal_versions','proposal_documents','proposal_version_documents','proposal_submission_checklists','proposal_clarifications','proposal_timeline_events','proposal_activity_logs','proposal_upload_contexts'] loop execute format('alter table public.%I enable row level security',t);execute format('revoke all on public.%I from public,anon,authenticated',t);end loop;
 foreach t in array array['proposal_versions','proposal_version_documents','proposal_timeline_events','proposal_activity_logs','proposal_upload_contexts'] loop execute format('create trigger %I before update or delete or truncate on public.%I for each statement execute function identity_private.immutable()',t||'_immutable',t);end loop;end $$;
create trigger proposals_no_delete before delete or truncate on public.proposals for each statement execute function identity_private.immutable();
insert into public.permissions(code,name,module) select x,x,'proposals' from unnest(array['proposals.read','proposals.manage','vendor.proposals.read','vendor.proposals.manage','vendor.proposals.submit','vendor.proposals.withdraw','vendor.proposals.respond']) x;
create function proposal_private.seed_role() returns trigger language plpgsql security definer set search_path='' as $$ begin
 if new.is_system_role and new.code in ('PROCUREMENT_MANAGER','VENDOR') then insert into public.role_permissions(organization_id,role_id,permission_id) select new.organization_id,new.id,id from public.permissions where module='proposals' and ((new.code='PROCUREMENT_MANAGER' and code like 'proposals.%') or (new.code='VENDOR' and code like 'vendor.proposals.%')) on conflict(role_id,permission_id) do nothing;end if;return new;end $$;
create trigger proposal_role_defaults after insert on public.roles for each row execute function proposal_private.seed_role();
alter table public.role_permissions disable trigger role_permissions_system_immutable;
insert into public.role_permissions(organization_id,role_id,permission_id) select r.organization_id,r.id,p.id from public.roles r cross join public.permissions p where r.is_system_role and p.module='proposals' and ((r.code='PROCUREMENT_MANAGER' and p.code like 'proposals.%') or (r.code='VENDOR' and p.code like 'vendor.proposals.%')) on conflict(role_id,permission_id) do nothing;
alter table public.role_permissions enable trigger role_permissions_system_immutable;
alter table public.procurement_notifications alter column recipient_id drop not null,add column vendor_contact_id uuid,add foreign key(organization_id,vendor_contact_id) references public.vendor_contacts(organization_id,id),add check(num_nonnulls(recipient_id,vendor_contact_id)=1);
create index proposal_notification_vendor_idx on public.procurement_notifications(vendor_contact_id,created_at);

create function proposal_private.event(p public.proposals,t text,d text) returns void language plpgsql security definer set search_path='' as $$ declare a public.users;c public.vendor_contacts;begin
 a:=identity_private.actor();c:=vendor_private.actor();
 insert into public.proposal_timeline_events(organization_id,proposal_id,event_type,event_description,triggered_by_user_id,triggered_by_contact_id) values(p.organization_id,p.id,t,d,a.id,c.id);
 insert into public.proposal_activity_logs(organization_id,proposal_id,activity_type,activity_details,performed_by_user_id,performed_by_contact_id) values(p.organization_id,p.id,t,jsonb_build_object('description',d),a.id,c.id);end $$;
create function proposal_private.notify(p public.proposals,t text,d text,p_vendor boolean default false) returns void language plpgsql security definer set search_path='' as $$ begin
 if p_vendor then insert into public.procurement_notifications(organization_id,vendor_contact_id,title,message,href) select p.organization_id,c.id,t,d,'/vendor/proposals/'||p.id from public.vendor_contacts c join public.vendors v on v.id=c.vendor_id where c.vendor_id=p.vendor_id and c.organization_id=p.organization_id and c.status='ACTIVE' and v.status='ACTIVE' and exists(select 1 from public.role_permissions rp join public.permissions x on x.id=rp.permission_id where rp.role_id=c.role_id and x.code='vendor.proposals.read');
 else insert into public.procurement_notifications(organization_id,recipient_id,title,message,href) select p.organization_id,u.id,t,d,'/proposals/'||p.id from public.users u where u.organization_id=p.organization_id and u.status='ACTIVE' and u.deleted_at is null and exists(select 1 from public.user_roles ur join public.role_permissions rp on rp.role_id=ur.role_id join public.permissions x on x.id=rp.permission_id where ur.user_id=u.id and x.code='proposals.read');end if;end $$;
create function proposal_private.require_proposal(p_id uuid,p_write boolean default false,p_permission text default null) returns public.proposals language plpgsql security definer set search_path='' as $$ declare a public.users;c public.vendor_contacts;p public.proposals;begin
 c:=vendor_private.actor();a:=identity_private.actor();
 if c.id is not null then c:=vendor_private.require_actor(coalesce(p_permission,case when p_write then 'vendor.proposals.manage' else 'vendor.proposals.read' end));
 else if a.id is null then raise exception 'Proposal access denied' using errcode='42501';end if;perform 1 from public.organizations where id=a.organization_id for update;perform identity_private.require_permission(coalesce(p_permission,case when p_write then 'proposals.manage' else 'proposals.read' end));a:=identity_private.actor();end if;
 select * into p from public.proposals where id=p_id and organization_id=coalesce(c.organization_id,a.organization_id) and deleted_at is null for update;
 if p.id is null or (c.id is not null and (p.vendor_id<>c.vendor_id or not exists(select 1 from public.vendor_invitations i where i.id=p.invitation_id and i.vendor_id=c.vendor_id and i.rfp_id=p.rfp_id and i.invitation_status<>'DECLINED'))) or (a.id is not null and p.current_version_number=0) then raise exception 'Proposal access denied' using errcode='42501';end if;return p;end $$;
create function proposal_private.deadline(p_id uuid) returns timestamptz language sql stable security definer set search_path='' as $$ select x.submission_deadline from public.proposals p join public.rfps f on f.id=p.rfp_id join public.rfp_published_packages x on x.id=f.published_package_id where p.id=p_id $$;
create function proposal_private.content_gate(p public.proposals,p_operation text) returns jsonb language plpgsql security definer set search_path='' as $$ declare f public.rfps;deadline timestamptz;begin
 select * into f from public.rfps where id=p.rfp_id;deadline:=proposal_private.deadline(p.id);
 if deadline is not null and clock_timestamp()>=deadline then perform proposal_private.event(p,'LATE_ATTEMPT',p_operation||' rejected after published submission deadline');return '{"businessError":{"code":"DEADLINE_PASSED","message":"The published submission deadline has passed."}}'::jsonb;end if;
 if deadline is null or f.status in ('CLOSED','CANCELLED') or f.published_package_id is null or p.status='WITHDRAWN' then raise exception 'Proposal content is locked' using errcode='42501';end if;return null;end $$;
create function proposal_private.completeness(p_id uuid,p_vendor boolean default true) returns jsonb language plpgsql stable security definer set search_path='' as $$ declare p public.proposals;d jsonb;s boolean;v boolean;f boolean;c boolean;missing text[]:='{}';begin
 select * into p from public.proposals where id=p_id;
 if not p_vendor and p.current_version_number>0 then return '{"executiveSummary":true,"pricing":true,"proposalDocument":true,"compliance":true,"complete":true,"missing":[]}'::jsonb;end if;
 select draft_content into d from public.proposal_drafts where proposal_id=p_id;
 s:=length(trim(coalesce(d->>'title','')))>0 and length(trim(coalesce(d->>'executiveSummary','')))>0;
 v:=coalesce((d->>'proposedValue')::numeric>0,false) and coalesce(d->>'currencyCode','') ~ '^[A-Z]{3}$';
 f:=exists(select 1 from public.proposal_documents pd join public.documents x on x.id=pd.document_id join public.document_versions dv on dv.document_id=x.id and dv.version_number=x.version_number where pd.proposal_id=p_id and pd.role='PROPOSAL' and x.entity_type='PROPOSAL' and x.entity_id=p_id and x.deleted_at is null);
 c:=exists(select 1 from public.documents x join public.document_versions dv on dv.document_id=x.id and dv.version_number=x.version_number where x.organization_id=p.organization_id and x.entity_type='COMPLIANCE_DOCUMENT' and x.entity_id=p.vendor_id and x.deleted_at is null);
 if not s then missing:=array_append(missing,'Executive summary and title');end if;if not v then missing:=array_append(missing,'Pricing and currency');end if;if not f then missing:=array_append(missing,'Proposal document');end if;if not c then missing:=array_append(missing,'Company compliance document');end if;
 return jsonb_build_object('executiveSummary',s,'pricing',v,'proposalDocument',f,'compliance',c,'complete',s and v and f and c,'missing',to_jsonb(missing));end $$;
create function proposal_private.json(p_id uuid,p_vendor boolean,p_detail boolean default true) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',p.id,'code',p.code,'rfpId',p.rfp_id,'rfpCode',f.code,'rfpTitle',pk.title,'vendorId',p.vendor_id,'vendorName',coalesce(v.display_name,v.legal_name),'title',case when p_vendor then d.draft_content->>'title' else p.proposal_title end,'status',p.status,'currentVersionNumber',p.current_version_number,'submittedAt',p.submitted_at,'withdrawnAt',p.withdrawn_at,'proposedValue',case when p_vendor then d.draft_content->>'proposedValue' else p.proposed_value::text end,'currencyCode',case when p_vendor then d.draft_content->>'currencyCode' else p.currency_code end,'aiStatus',p.ai_status,'revision',p.revision,'deadline',pk.submission_deadline,'locked',p.status='WITHDRAWN' or f.status in ('CLOSED','CANCELLED') or pk.submission_deadline<=clock_timestamp(),'completeness',proposal_private.completeness(p.id,p_vendor))
 ||case when p_detail then jsonb_build_object('invitationId',p.invitation_id,'draft',case when p_vendor then d.draft_content||jsonb_build_object('revision',p.revision,'updatedAt',d.updated_at) else null end,
 'versions',coalesce((select jsonb_agg(jsonb_build_object('id',pv.id,'versionNumber',pv.version_number,'title',pv.proposal_title,'executiveSummary',pv.executive_summary,'proposedValue',pv.proposed_value::text,'currencyCode',pv.currency_code,'submissionNotes',pv.submission_notes,'authorName',vc.first_name||' '||vc.last_name,'createdAt',pv.created_at) order by pv.version_number desc) from public.proposal_versions pv join public.vendor_contacts vc on vc.id=pv.created_by_contact_id where pv.proposal_id=p.id),'[]'::jsonb),
 'clarifications',coalesce((select jsonb_agg(jsonb_build_object('id',cl.id,'subject',cl.clarification_subject,'request',cl.clarification_request,'response',cl.vendor_response,'status',cl.status,'revision',cl.revision,'requestedByName',u.first_name||' '||u.last_name,'respondedByName',vc.first_name||' '||vc.last_name,'requestedAt',cl.requested_at,'respondedAt',cl.responded_at,'closedAt',cl.closed_at) order by cl.requested_at desc) from public.proposal_clarifications cl join public.users u on u.id=cl.requested_by_user_id left join public.vendor_contacts vc on vc.id=cl.vendor_contact_id where cl.proposal_id=p.id),'[]'::jsonb),
 'history',coalesce((select jsonb_agg(jsonb_build_object('id',e.id,'type',e.event_type,'description',e.event_description,'actorName',coalesce(u.first_name||' '||u.last_name,c.first_name||' '||c.last_name),'createdAt',e.created_at) order by e.created_at desc,e.id) from public.proposal_timeline_events e left join public.users u on u.id=e.triggered_by_user_id left join public.vendor_contacts c on c.id=e.triggered_by_contact_id where e.proposal_id=p.id and e.event_type<>'LATE_ATTEMPT' and (p_vendor or e.event_type not in ('PROPOSAL_CREATED','DRAFT_SAVED','DOCUMENT_UPLOADED'))),'[]'::jsonb),
 'lateAttempts',case when p_vendor then '[]'::jsonb else coalesce((select jsonb_agg(jsonb_build_object('id',e.id,'type',e.event_type,'description',e.event_description,'actorName',coalesce(u.first_name||' '||u.last_name,c.first_name||' '||c.last_name),'createdAt',e.created_at) order by e.created_at desc) from public.proposal_timeline_events e left join public.users u on u.id=e.triggered_by_user_id left join public.vendor_contacts c on c.id=e.triggered_by_contact_id where e.proposal_id=p.id and e.event_type='LATE_ATTEMPT'),'[]'::jsonb) end) else '{}'::jsonb end
 from public.proposals p join public.rfps f on f.id=p.rfp_id join public.rfp_published_packages pk on pk.id=f.published_package_id join public.vendors v on v.id=p.vendor_id join public.proposal_drafts d on d.proposal_id=p.id where p.id=p_id $$;

create function public.proposal_dispatch(p_operation text,p_payload jsonb default '{}') returns jsonb language plpgsql security definer set search_path='' as $$
declare q jsonb:=p_payload;a public.users;c public.vendor_contacts;p public.proposals;i public.vendor_invitations;f public.rfps;pk public.rfp_published_packages;cl public.proposal_clarifications;d jsonb;rejection jsonb;allowed text[];k text;ver uuid;seq integer;is_vendor boolean;page integer;size integer;result jsonb;rev integer;
begin
 allowed:=case p_operation
 when 'vendor.list' then array['page','pageSize','search','status','submittedOnly'] when 'manager.list' then array['page','pageSize','search','status','vendorId','rfpId','from','to','sort','direction']
 when 'vendor.get' then array['id'] when 'manager.get' then array['id'] when 'vendor.create' then array['invitationId','idempotencyKey']
 when 'vendor.save' then array['id','expectedRevision','title','executiveSummary','proposedValue','currencyCode','submissionNotes','wizardStep']
 when 'vendor.submit' then array['id','expectedRevision','idempotencyKey'] when 'vendor.withdraw' then array['id','expectedRevision','reason'] when 'manager.review' then array['id','expectedRevision']
 when 'clarifications.request' then array['id','expectedRevision','subject','request'] when 'clarifications.respond' then array['id','clarificationId','expectedRevision','response'] when 'clarifications.close' then array['id','clarificationId','expectedRevision','comment'] else null end;
 if allowed is null then raise exception 'Unknown operation' using errcode='22023';end if;perform procurement_private.keys(q,allowed);
 foreach k in array array['id','invitationId','idempotencyKey','clarificationId','vendorId','rfpId','from','to','status','sort','direction','search'] loop
 if q?k and jsonb_typeof(q->k)<>'string' then raise exception 'Invalid string field' using errcode='22023';end if;end loop;
 foreach k in array array['page','pageSize','expectedRevision'] loop
 if q?k and (jsonb_typeof(q->k)<>'number' or q->>k !~ '^[1-9][0-9]{0,8}$') then raise exception 'Invalid integer field' using errcode='22023';end if;end loop;
 if p_operation not in ('vendor.list','manager.list','vendor.create') and q->>'id' is null then raise exception 'Proposal id required' using errcode='22023';end if;
 if p_operation='vendor.create' and q->>'invitationId' is null then raise exception 'Invitation id required' using errcode='22023';end if;
 if p_operation not in ('vendor.list','manager.list','vendor.get','manager.get','vendor.create') and q->>'expectedRevision' is null then raise exception 'Expected revision required' using errcode='22023';end if;
 if p_operation in ('clarifications.respond','clarifications.close') and q->>'clarificationId' is null then raise exception 'Clarification id required' using errcode='22023';end if;
 is_vendor:=p_operation like 'vendor.%' or p_operation='clarifications.respond';
 if is_vendor then c:=vendor_private.require_actor(case p_operation when 'vendor.save' then 'vendor.proposals.manage' when 'vendor.create' then 'vendor.proposals.manage' when 'vendor.submit' then 'vendor.proposals.submit' when 'vendor.withdraw' then 'vendor.proposals.withdraw' when 'clarifications.respond' then 'vendor.proposals.respond' else 'vendor.proposals.read' end,p_operation='vendor.submit');
 else a:=identity_private.actor();if a.id is null then raise exception 'Proposal access denied' using errcode='42501';end if;perform 1 from public.organizations where id=a.organization_id for update;perform identity_private.require_permission(case when p_operation in ('manager.get','manager.list') then 'proposals.read' else 'proposals.manage' end);a:=identity_private.actor();end if;
 foreach k in array array['title','executiveSummary','submissionNotes','subject','request','response','reason','comment','search','status','sort','direction','currencyCode'] loop
 perform procurement_private.text_value(q,k,case when k in ('executiveSummary','request','response') then 100000 when k in ('submissionNotes','reason','comment') then 10000 else 255 end,true);end loop;
 if q?'status' and q->>'status' not in ('DRAFT','SUBMITTED','UNDER_REVIEW','CLARIFICATION_REQUIRED','UPDATED','WITHDRAWN','SHORTLISTED','NOT_SHORTLISTED','SELECTED') then raise exception 'Invalid status' using errcode='22023';end if;
 if p_operation in ('vendor.list','manager.list') then
 page:=coalesce((q->>'page')::integer,1);size:=coalesce((q->>'pageSize')::integer,25);
 if page<1 or size not between 1 and 100 or coalesce(q->>'sort','submitted') not in ('submitted','vendor','status') or coalesce(q->>'direction','desc') not in ('asc','desc') then raise exception 'Invalid pagination' using errcode='22023';end if;
 if q?'submittedOnly' and jsonb_typeof(q->'submittedOnly')<>'boolean' then raise exception 'Invalid submitted filter' using errcode='22023';end if;
 with filtered as(select x.id,x.submitted_at,x.status,coalesce(v.display_name,v.legal_name) vendor_name from public.proposals x join public.vendors v on v.id=x.vendor_id join public.rfps r on r.id=x.rfp_id join public.rfp_published_packages published on published.id=r.published_package_id join public.proposal_drafts draft on draft.proposal_id=x.id where x.organization_id=coalesce(c.organization_id,a.organization_id) and x.deleted_at is null and (case when is_vendor then x.vendor_id=c.vendor_id else x.current_version_number>0 end) and (not coalesce((q->>'submittedOnly')::boolean,false) or x.current_version_number>0) and (q->>'status' is null or x.status=q->>'status') and (q->>'vendorId' is null or x.vendor_id=(q->>'vendorId')::uuid) and (q->>'rfpId' is null or x.rfp_id=(q->>'rfpId')::uuid) and (q->>'from' is null or x.submitted_at>=(q->>'from')::timestamptz) and (q->>'to' is null or x.submitted_at<((q->>'to')::date+1)::timestamptz) and (coalesce(q->>'search','')='' or strpos(lower(coalesce(x.code,'')||' '||(case when is_vendor then coalesce(draft.draft_content->>'title','') else x.proposal_title end)||' '||v.legal_name||' '||r.code||' '||published.title),lower(q->>'search'))>0)),ordered as(select *,row_number() over(order by
 case when coalesce(q->>'sort','submitted')='submitted' and coalesce(q->>'direction','desc')='desc' then submitted_at end desc nulls last,
 case when coalesce(q->>'sort','submitted')='submitted' and q->>'direction'='asc' then submitted_at end asc nulls last,
 case when q->>'sort'='vendor' and coalesce(q->>'direction','desc')='desc' then vendor_name end desc,case when q->>'sort'='vendor' and q->>'direction'='asc' then vendor_name end asc,
 case when q->>'sort'='status' and coalesce(q->>'direction','desc')='desc' then status end desc,case when q->>'sort'='status' and q->>'direction'='asc' then status end asc,id) pos from filtered),paged as(select * from ordered order by pos limit size offset (page::bigint-1)*size)
 select jsonb_build_object('items',coalesce((select jsonb_agg(proposal_private.json(id,is_vendor,false) order by pos) from paged),'[]'::jsonb),'total',(select count(*) from filtered)) into result;return result;end if;
 if p_operation='vendor.create' then
 if q->>'idempotencyKey' is null then raise exception 'Idempotency key required' using errcode='22023';end if;perform (q->>'idempotencyKey')::uuid;
 select * into i from public.vendor_invitations where id=(q->>'invitationId')::uuid and organization_id=c.organization_id and vendor_id=c.vendor_id;
 if i.id is null or i.invitation_status='DECLINED' then raise exception 'Invitation unavailable' using errcode='42501';end if;
 select * into p from public.proposals where vendor_id=c.vendor_id and rfp_id=i.rfp_id;
 if p.id is not null then return proposal_private.json(p.id,true);end if;
 select * into f from public.rfps where id=i.rfp_id;select * into pk from public.rfp_published_packages where id=f.published_package_id;
 if pk.submission_deadline is not null and clock_timestamp()>=pk.submission_deadline then perform vendor_private.event(c.organization_id,c.vendor_id,null,c.id,'LATE_PROPOSAL_CREATE','Proposal creation rejected after published deadline for RFP '||f.code);return '{"businessError":{"code":"DEADLINE_PASSED","message":"The published submission deadline has passed."}}'::jsonb;end if;
 if pk.id is null or pk.submission_deadline is null or f.status in ('CLOSED','CANCELLED') then raise exception 'RFP unavailable' using errcode='42501';end if;
 insert into public.proposals(organization_id,rfp_id,vendor_id,invitation_id,created_by_contact_id,updated_by_contact_id) values(c.organization_id,f.id,c.vendor_id,i.id,c.id,c.id) returning * into p;
 insert into public.proposal_drafts(organization_id,proposal_id,vendor_id,rfp_id) values(p.organization_id,p.id,p.vendor_id,p.rfp_id);
 perform proposal_private.event(p,'PROPOSAL_CREATED','Private proposal draft created');return proposal_private.json(p.id,true);end if;
 p:=proposal_private.require_proposal((q->>'id')::uuid,false,case p_operation when 'vendor.save' then 'vendor.proposals.manage' when 'vendor.submit' then 'vendor.proposals.submit' when 'vendor.withdraw' then 'vendor.proposals.withdraw' when 'clarifications.respond' then 'vendor.proposals.respond' when 'manager.review' then 'proposals.manage' when 'clarifications.request' then 'proposals.manage' when 'clarifications.close' then 'proposals.manage' else null end);
 if p_operation in ('vendor.get','manager.get') then return proposal_private.json(p.id,is_vendor);end if;
 if p_operation='manager.review' and p.status='UNDER_REVIEW' then return proposal_private.json(p.id,false);end if;
 if p_operation='vendor.submit' then
 if q->>'idempotencyKey' is null then raise exception 'Idempotency key required' using errcode='22023';end if;
 if exists(select 1 from public.proposal_versions where proposal_id=p.id and idempotency_key=(q->>'idempotencyKey')::uuid) then return proposal_private.json(p.id,true);end if;end if;
 if p_operation in ('vendor.save','vendor.submit') then rejection:=proposal_private.content_gate(p,p_operation);if rejection is not null then return rejection;end if;end if;
 rev:=(q->>'expectedRevision')::integer;
 if p_operation not in ('clarifications.respond','clarifications.close') and (rev is null or rev<>p.revision) then raise exception 'Proposal revision changed' using errcode='PT409';end if;
 if p_operation='vendor.save' then
 foreach k in array array['title','executiveSummary','submissionNotes','currencyCode'] loop if q?k and jsonb_typeof(q->k)<>'string' then raise exception 'Draft text must be a string' using errcode='22023';end if;end loop;
 if q?'currencyCode' and (jsonb_typeof(q->'currencyCode')<>'string' or q->>'currencyCode' !~ '^([A-Z]{3})?$') then raise exception 'Invalid currency' using errcode='22023';end if;
 if q?'proposedValue' and q->'proposedValue'<>'null'::jsonb and (jsonb_typeof(q->'proposedValue')<>'string' or q->>'proposedValue' !~ '^\d{1,16}(\.\d{1,2})?$' or (q->>'proposedValue')::numeric<=0) then raise exception 'Invalid proposed value' using errcode='22023';end if;
 if q?'wizardStep' and (jsonb_typeof(q->'wizardStep')<>'number' or q->>'wizardStep' !~ '^[1-5]$') then raise exception 'Invalid wizard step' using errcode='22023';end if;
 update public.proposal_drafts set draft_content=draft_content||(q-'id'-'expectedRevision'),auto_saved_at=now(),updated_at=now() where proposal_id=p.id;
 update public.proposals set revision=revision+1,updated_at=now(),updated_by_contact_id=c.id,updated_by=null where id=p.id;
 perform proposal_private.event(p,'DRAFT_SAVED','Private proposal draft saved');return proposal_private.json(p.id,true);end if;
 if p_operation='vendor.submit' then
 if not (proposal_private.completeness(p.id)->>'complete')::boolean then raise exception 'Proposal is incomplete' using errcode='22023';end if;
 select draft_content into d from public.proposal_drafts where proposal_id=p.id;seq:=p.current_version_number+1;
 insert into public.proposal_versions(organization_id,proposal_id,version_number,proposal_title,executive_summary,proposed_value,currency_code,submission_notes,created_by_contact_id,idempotency_key,submission_revision) values(p.organization_id,p.id,seq,d->>'title',d->>'executiveSummary',(d->>'proposedValue')::numeric,d->>'currencyCode',d->>'submissionNotes',c.id,(q->>'idempotencyKey')::uuid,p.revision) returning id into ver;
 insert into public.proposal_version_documents(organization_id,proposal_version_id,document_id,document_version_id,role) select p.organization_id,ver,x.id,dv.id,pd.role from public.proposal_documents pd join public.documents x on x.id=pd.document_id join public.document_versions dv on dv.document_id=x.id and dv.version_number=x.version_number where pd.proposal_id=p.id and x.deleted_at is null;
 insert into public.proposal_version_documents(organization_id,proposal_version_id,document_id,document_version_id,role) select p.organization_id,ver,x.id,dv.id,'COMPLIANCE' from public.documents x join public.document_versions dv on dv.document_id=x.id and dv.version_number=x.version_number where x.organization_id=p.organization_id and x.entity_type='COMPLIANCE_DOCUMENT' and x.entity_id=p.vendor_id and x.deleted_at is null;
 insert into public.proposal_submission_checklists(organization_id,proposal_id,checklist_item,is_completed,completed_at) select p.organization_id,p.id,x,true,now() from unnest(array['EXECUTIVE_SUMMARY','PRICING','PROPOSAL_DOCUMENT','COMPLIANCE']) x on conflict(proposal_id,checklist_item) do update set is_completed=true,completed_at=excluded.completed_at;
 update public.proposals set code=coalesce(code,'PROP-'||extract(year from now())::text||'-'||lpad(nextval('proposal_private.proposal_codes')::text,8,'0')),proposal_title=d->>'title',executive_summary=d->>'executiveSummary',proposed_value=(d->>'proposedValue')::numeric,currency_code=d->>'currencyCode',status=case when current_version_number=0 then 'SUBMITTED' else 'UPDATED' end,current_version_number=seq,submitted_at=now(),submitted_by_contact_id=c.id,revision=revision+1,updated_at=now(),updated_by_contact_id=c.id,updated_by=null where id=p.id returning * into p;
 update public.vendor_invitations set invitation_status='RESPONDED',responded_at=coalesce(responded_at,now()),updated_at=now() where id=p.invitation_id;
 perform proposal_private.event(p,case when seq=1 then 'PROPOSAL_SUBMITTED' else 'PROPOSAL_UPDATED' end,'Proposal version '||seq||' submitted');perform proposal_private.notify(p,'Proposal submitted',p.code||' version '||seq||' is ready for review');return proposal_private.json(p.id,true);end if;
 if p_operation='vendor.withdraw' then
 if p.current_version_number=0 or p.status='WITHDRAWN' or exists(select 1 from public.proposals where rfp_id=p.rfp_id and status='SELECTED') then raise exception 'Withdrawal unavailable' using errcode='42501';end if;
 if length(trim(coalesce(q->>'reason','')))=0 then raise exception 'Withdrawal reason required' using errcode='22023';end if;
 update public.proposals set status='WITHDRAWN',withdrawn_at=now(),withdrawal_reason=q->>'reason',revision=revision+1,updated_at=now(),updated_by_contact_id=c.id,updated_by=null where id=p.id;
 perform proposal_private.event(p,'PROPOSAL_WITHDRAWN',q->>'reason');perform proposal_private.notify(p,'Proposal withdrawn',p.code||' withdrawn');return proposal_private.json(p.id,true);end if;
 if p_operation='manager.review' then
 if p.status='UNDER_REVIEW' then return proposal_private.json(p.id,false);end if;
 if p.status not in ('SUBMITTED','UPDATED') then raise exception 'Review unavailable' using errcode='22023';end if;
 update public.proposals set status='UNDER_REVIEW',revision=revision+1,updated_at=now(),updated_by=a.id,updated_by_contact_id=null where id=p.id;perform proposal_private.event(p,'REVIEW_STARTED','Proposal review started');return proposal_private.json(p.id,false);end if;
 if p_operation='clarifications.request' then
 if p.status not in ('SUBMITTED','UPDATED','UNDER_REVIEW','CLARIFICATION_REQUIRED') then raise exception 'Clarification unavailable' using errcode='42501';end if;
 if length(trim(coalesce(q->>'subject','')))=0 or length(trim(coalesce(q->>'request','')))=0 then raise exception 'Clarification subject and request required' using errcode='22023';end if;
 insert into public.proposal_clarifications(organization_id,proposal_id,requested_by_user_id,clarification_subject,clarification_request) values(p.organization_id,p.id,a.id,q->>'subject',q->>'request');
 update public.proposals set status='CLARIFICATION_REQUIRED',revision=revision+1,updated_at=now(),updated_by=a.id,updated_by_contact_id=null where id=p.id;perform proposal_private.event(p,'CLARIFICATION_REQUESTED',q->>'subject');perform proposal_private.notify(p,'Clarification requested',q->>'subject',true);return proposal_private.json(p.id,false);end if;
 select * into cl from public.proposal_clarifications where id=(q->>'clarificationId')::uuid and proposal_id=p.id and organization_id=p.organization_id for update;
 if cl.id is null then raise exception 'Clarification unavailable' using errcode='42501';end if;
 if rev is null or rev<>cl.revision then raise exception 'Clarification revision changed' using errcode='PT409';end if;
 if p_operation='clarifications.respond' then
 if cl.status not in ('OPEN','AWAITING_VENDOR_RESPONSE') or p.status='WITHDRAWN' then raise exception 'Clarification response unavailable' using errcode='42501';end if;
 if length(trim(coalesce(q->>'response','')))=0 then raise exception 'Response required' using errcode='22023';end if;
 update public.proposal_clarifications set vendor_response=q->>'response',vendor_contact_id=c.id,status='RESPONDED',responded_at=now(),updated_at=now(),revision=revision+1 where id=cl.id;
 perform proposal_private.event(p,'CLARIFICATION_RESPONDED',cl.clarification_subject);perform proposal_private.notify(p,'Clarification response',cl.clarification_subject);return proposal_private.json(p.id,true);end if;
 if cl.status='CLOSED' then raise exception 'Clarification already closed' using errcode='PT409';end if;
 update public.proposal_clarifications set status='CLOSED',closed_at=now(),close_comment=q->>'comment',updated_at=now(),revision=revision+1 where id=cl.id;
 if not exists(select 1 from public.proposal_clarifications where proposal_id=p.id and status<>'CLOSED') and p.status='CLARIFICATION_REQUIRED' then update public.proposals set status='UNDER_REVIEW',revision=revision+1,updated_at=now(),updated_by=a.id,updated_by_contact_id=null where id=p.id;end if;
 perform proposal_private.event(p,'CLARIFICATION_CLOSED',cl.clarification_subject||coalesce(': '||(q->>'comment'),''));return proposal_private.json(p.id,false);
exception when invalid_text_representation or datetime_field_overflow or invalid_datetime_format or numeric_value_out_of_range or string_data_right_truncation then raise exception 'Invalid typed input' using errcode='22023';end $$;

alter table public.documents drop constraint document_parent_type,drop constraint documents_document_type_check;
alter table public.documents add constraint document_parent_type check(entity_type in ('WORKSPACE','PROCUREMENT_REQUEST','RFP','COMPLIANCE_DOCUMENT','PROPOSAL','MESSAGE_ATTACHMENT')),add check(document_type in ('GENERAL_ATTACHMENT','COMPLIANCE_DOCUMENT','PROPOSAL_DOCUMENT'));
alter table public.document_upload_reservations drop constraint document_upload_reservations_entity_type_check;
alter table public.document_upload_reservations add check(entity_type in ('WORKSPACE','PROCUREMENT_REQUEST','RFP','COMPLIANCE_DOCUMENT','PROPOSAL','MESSAGE_ATTACHMENT'));
-- Earlier document RPCs keep their existing parent allowlists and cannot see or
-- finalize proposal/clarification uploads. These parents require this module.
create function proposal_private.document_scope(p_id uuid,p_clarification_id uuid,p_write boolean default false) returns public.proposals language plpgsql security definer set search_path='' as $$ declare p public.proposals;c public.vendor_contacts;cl public.proposal_clarifications;begin
 c:=vendor_private.actor();p:=proposal_private.require_proposal(p_id,p_write,case when p_write and p_clarification_id is not null and c.id is not null then 'vendor.proposals.respond' else null end);
 if p_clarification_id is null then if p_write and c.id is null then raise exception 'Only vendor may change proposal documents' using errcode='42501';end if;
 else select * into cl from public.proposal_clarifications where id=p_clarification_id and proposal_id=p.id and organization_id=p.organization_id;
 if cl.id is null or (p_write and (cl.status='CLOSED' or p.status='WITHDRAWN')) then raise exception 'Clarification unavailable' using errcode='42501';end if;end if;return p;end $$;
create function proposal_private.own_upload(p_id uuid) returns public.document_upload_reservations language plpgsql security definer set search_path='' as $$ declare r public.document_upload_reservations;x public.proposal_upload_contexts;p public.proposals;a public.users;c public.vendor_contacts;begin
 select * into x from public.proposal_upload_contexts where reservation_id=p_id;
 p:=proposal_private.document_scope(x.proposal_id,x.clarification_id,true);a:=identity_private.actor();c:=vendor_private.actor();
 select * into r from public.document_upload_reservations where id=p_id for update;
 if r.id is null or r.organization_id<>p.organization_id or (r.uploaded_by is distinct from a.id) or (r.uploaded_by_vendor_contact_id is distinct from c.id) or r.entity_type<>(case when x.clarification_id is null then 'PROPOSAL' else 'MESSAGE_ATTACHMENT' end) or r.entity_id<>coalesce(x.clarification_id,p.id) then raise exception 'Upload unavailable' using errcode='42501';end if;return r;end $$;
create function public.proposal_document_reserve_upload(p_proposal_id uuid,p_file_name text,p_mime_type text,p_file_size_bytes bigint,p_document_id uuid default null,p_role text default 'PROPOSAL',p_clarification_id uuid default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare p public.proposals;d public.documents;a public.users;c public.vendor_contacts;r uuid:=gen_random_uuid();doc uuid:=coalesce(p_document_id,gen_random_uuid());ext text;expected text;rejection jsonb;begin
 p:=proposal_private.document_scope(p_proposal_id,p_clarification_id,true);a:=identity_private.actor();c:=vendor_private.actor();
 if p_role is null or p_role not in ('PROPOSAL','PRICING','TECHNICAL','SUPPORTING') then raise exception 'Invalid document role' using errcode='22023';end if;
 if p_clarification_id is null then rejection:=proposal_private.content_gate(p,'document reservation');if rejection is not null then return rejection;end if;end if;
 if p_document_id is not null then
 select * into d from public.documents where id=p_document_id and organization_id=p.organization_id and deleted_at is null and entity_type=case when p_clarification_id is null then 'PROPOSAL' else 'MESSAGE_ATTACHMENT' end and entity_id=coalesce(p_clarification_id,p.id);
 if d.id is null or (p_clarification_id is null and not exists(select 1 from public.proposal_documents where proposal_id=p.id and document_id=d.id and role=p_role)) then raise exception 'Document unavailable or role changed' using errcode='42501';end if;end if;
 if p_file_name is null or length(p_file_name) not between 1 and 255 or p_file_name ~ '[[:cntrl:]/\\]' or p_file_name in ('.','..') or p_file_size_bytes is null or p_file_size_bytes not between 1 and 52428800 then raise exception 'Invalid upload metadata' using errcode='22023';end if;
 ext:=lower(substring(p_file_name from '\.([^.]+)$'));expected:=case ext when 'pdf' then 'application/pdf' when 'docx' then 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' when 'xlsx' then 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' when 'png' then case when p_clarification_id is not null then 'image/png' end when 'jpg' then case when p_clarification_id is not null then 'image/jpeg' end when 'jpeg' then case when p_clarification_id is not null then 'image/jpeg' end end;
 if expected is null or p_mime_type is distinct from expected then raise exception 'Unsupported document type' using errcode='22023';end if;
 insert into public.document_upload_reservations(id,organization_id,document_id,is_new,uploaded_by,uploaded_by_vendor_contact_id,file_name,file_extension,mime_type,file_size_bytes,storage_path,entity_type,entity_id) values(r,p.organization_id,doc,p_document_id is null,a.id,c.id,p_file_name,ext,p_mime_type,p_file_size_bytes,p.organization_id::text||'/'||doc::text||'/'||r::text||'.'||ext,case when p_clarification_id is null then 'PROPOSAL' else 'MESSAGE_ATTACHMENT' end,coalesce(p_clarification_id,p.id));
 insert into public.proposal_upload_contexts(organization_id,reservation_id,proposal_id,role,clarification_id) values(p.organization_id,r,p.id,p_role,p_clarification_id);return document_private.reservation_json(r);end $$;
create function public.proposal_document_upload_reservation(p_reservation_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$ declare r public.document_upload_reservations;begin r:=proposal_private.own_upload(p_reservation_id);if r.status not in ('PENDING','VALIDATED','COMPLETED') then raise exception 'Reservation unavailable' using errcode='42501';end if;return document_private.reservation_json(r.id);end $$;
create function public.proposal_document_cancel_upload(p_reservation_id uuid) returns void language plpgsql security definer set search_path='' as $$ declare r public.document_upload_reservations;begin r:=proposal_private.own_upload(p_reservation_id);if r.status not in ('PENDING','VALIDATED') then raise exception 'Reservation unavailable' using errcode='42501';end if;update public.document_upload_reservations set status='CANCELLED' where id=r.id;end $$;
-- Retain the trusted binary validator and add proposal actor-context validation.
alter function public.document_validate_upload(uuid,text) set schema proposal_private;
alter function proposal_private.document_validate_upload(uuid,text) rename to validate_upload_r5;
create function public.document_validate_upload(p_reservation_id uuid,p_sha256 text) returns void language plpgsql security definer set search_path='' as $$
declare r public.document_upload_reservations;x public.proposal_upload_contexts;p public.proposals;c public.vendor_contacts;begin
 if coalesce(auth.role(),'')<>'service_role' then raise exception 'Service role required' using errcode='42501';end if;
 select * into r from public.document_upload_reservations where id=p_reservation_id for update;
 if r.entity_type in ('PROPOSAL','MESSAGE_ATTACHMENT') then
 select * into x from public.proposal_upload_contexts where reservation_id=r.id;select * into p from public.proposals where id=x.proposal_id and organization_id=r.organization_id;
 if p.id is null or p.status='WITHDRAWN' or (x.clarification_id is not null and not exists(select 1 from public.proposal_clarifications where id=x.clarification_id and proposal_id=p.id and status<>'CLOSED')) then raise exception 'Proposal unavailable' using errcode='42501';end if;
 if r.uploaded_by_vendor_contact_id is not null then
 select vc.* into c from public.vendor_contacts vc join public.vendors v on v.id=vc.vendor_id join public.organizations o on o.id=vc.organization_id where vc.id=r.uploaded_by_vendor_contact_id and vc.organization_id=r.organization_id and vc.vendor_id=p.vendor_id and vc.status='ACTIVE' and v.status in ('ACTIVE','INVITED') and v.deleted_at is null and o.status='ACTIVE' and o.deleted_at is null;
 if c.id is null or not exists(select 1 from public.role_permissions rp join public.permissions z on z.id=rp.permission_id where rp.role_id=c.role_id and z.code='vendor.portal') or not exists(select 1 from public.role_permissions rp join public.permissions z on z.id=rp.permission_id where rp.role_id=c.role_id and z.code=case when x.clarification_id is null then 'vendor.proposals.manage' else 'vendor.proposals.respond' end) then raise exception 'Vendor access denied' using errcode='42501';end if;
 else if x.clarification_id is null or not exists(select 1 from public.users u join public.organizations o on o.id=u.organization_id where u.id=r.uploaded_by and u.organization_id=r.organization_id and u.status='ACTIVE' and u.deleted_at is null and o.status='ACTIVE' and o.deleted_at is null and exists(select 1 from public.user_roles ur join public.role_permissions rp on rp.role_id=ur.role_id join public.permissions z on z.id=rp.permission_id where ur.user_id=u.id and z.code='proposals.manage')) then raise exception 'Manager access denied' using errcode='42501';end if;end if;
 perform vendor_private.validate_upload_base(p_reservation_id,p_sha256);
 else perform proposal_private.validate_upload_r5(p_reservation_id,p_sha256);end if;end $$;
create function public.proposal_document_complete_upload(p_reservation_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare r public.document_upload_reservations;x public.proposal_upload_contexts;p public.proposals;n integer;ver uuid;rejection jsonb;begin
 r:=proposal_private.own_upload(p_reservation_id);select * into x from public.proposal_upload_contexts where reservation_id=r.id;select * into p from public.proposals where id=x.proposal_id;
 if r.status='COMPLETED' then return document_private.document_json(r.document_id);end if;
 if x.clarification_id is null then rejection:=proposal_private.content_gate(p,'document completion');if rejection is not null then return rejection;end if;end if;
 if r.status<>'VALIDATED' or r.expires_at<=now() then raise exception 'Upload not validated or expired' using errcode='42501';end if;
 if not exists(select 1 from storage.objects where bucket_id=r.storage_bucket and name=r.storage_path and (metadata->>'size')::bigint=r.file_size_bytes and metadata->>'mimetype'=r.mime_type) then raise exception 'Stored object unavailable' using errcode='42501';end if;
 if r.is_new then n:=1;insert into public.documents(id,organization_id,entity_type,entity_id,document_type,file_name,file_extension,mime_type,file_size_bytes,version_number,uploaded_by,uploaded_by_vendor_contact_id,storage_bucket,storage_path) values(r.document_id,r.organization_id,r.entity_type,r.entity_id,case when x.clarification_id is null then 'PROPOSAL_DOCUMENT' else 'GENERAL_ATTACHMENT' end,r.file_name,r.file_extension,r.mime_type,r.file_size_bytes,n,r.uploaded_by,r.uploaded_by_vendor_contact_id,r.storage_bucket,r.storage_path);
 if x.clarification_id is null then insert into public.proposal_documents(organization_id,proposal_id,document_id,role) values(p.organization_id,p.id,r.document_id,x.role);end if;
 else select version_number+1 into n from public.documents where id=r.document_id and organization_id=p.organization_id and deleted_at is null for update;
 update public.documents set file_name=r.file_name,file_extension=r.file_extension,mime_type=r.mime_type,file_size_bytes=r.file_size_bytes,storage_bucket=r.storage_bucket,storage_path=r.storage_path,version_number=n,uploaded_by=r.uploaded_by,uploaded_by_vendor_contact_id=r.uploaded_by_vendor_contact_id,uploaded_at=now(),updated_at=now() where id=r.document_id;end if;
 insert into public.document_versions(organization_id,document_id,reservation_id,version_number,file_name,file_extension,mime_type,file_size_bytes,storage_bucket,storage_path,sha256,uploaded_by,uploaded_by_vendor_contact_id) values(r.organization_id,r.document_id,r.id,n,r.file_name,r.file_extension,r.mime_type,r.file_size_bytes,r.storage_bucket,r.storage_path,r.sha256,r.uploaded_by,r.uploaded_by_vendor_contact_id) returning id into ver;
 update public.document_upload_reservations set status='COMPLETED',completed_version_id=ver where id=r.id;
 perform proposal_private.event(p,case when x.clarification_id is null then 'DOCUMENT_UPLOADED' else 'CLARIFICATION_DOCUMENT_UPLOADED' end,case when x.clarification_id is null then 'Private proposal' else 'Clarification' end||' document version '||n||' published');return document_private.document_json(r.document_id);end $$;

-- A single authorized version projection drives list/version/access endpoints.
create function proposal_private.visible_documents(p_id uuid,p_version_id uuid default null,p_clarification_id uuid default null) returns table(document_id uuid,version_id uuid,role text) language plpgsql security definer set search_path='' as $$
declare p public.proposals;c public.vendor_contacts;v uuid;begin
 p:=proposal_private.document_scope(p_id,p_clarification_id);c:=vendor_private.actor();
 if p_clarification_id is not null then
 if p_version_id is not null then raise exception 'Submission version incompatible with clarification' using errcode='22023';end if;
 return query select d.id,dv.id,'SUPPORTING'::text from public.documents d join public.document_versions dv on dv.document_id=d.id and dv.version_number=d.version_number where d.organization_id=p.organization_id and d.entity_type='MESSAGE_ATTACHMENT' and d.entity_id=p_clarification_id and d.deleted_at is null;return;end if;
 if p_version_id is not null or c.id is null then
 select pv.id into v from public.proposal_versions pv where pv.proposal_id=p.id and (p_version_id is null and pv.version_number=p.current_version_number or pv.id=p_version_id);
 if v is null then raise exception 'Submitted version unavailable' using errcode='42501';end if;
 return query select pd.document_id,pd.document_version_id,pd.role from public.proposal_version_documents pd where pd.proposal_version_id=v;return;end if;
 return query select d.id,dv.id,pd.role from public.proposal_documents pd join public.documents d on d.id=pd.document_id join public.document_versions dv on dv.document_id=d.id and dv.version_number=d.version_number where pd.proposal_id=p.id and d.deleted_at is null;
end $$;
create function proposal_private.document_json(p_document uuid,p_version uuid,p_role text) returns jsonb language sql stable security definer set search_path='' as $$
 select (document_private.document_json(d.id)-'file_name'-'file_extension'-'mime_type'-'file_size_bytes'-'version_number'-'uploaded_at'-'uploaded_by'-'uploaded_by_vendor_contact_id')||jsonb_build_object('file_name',v.file_name,'file_extension',v.file_extension,'mime_type',v.mime_type,'file_size_bytes',v.file_size_bytes,'version_number',v.version_number,'uploaded_at',v.uploaded_at,'uploaded_by',v.uploaded_by,'uploaded_by_vendor_contact_id',v.uploaded_by_vendor_contact_id,'version_id',v.id,'role',p_role) from public.documents d join public.document_versions v on v.document_id=d.id and v.id=p_version where d.id=p_document $$;
create function public.proposal_document_list(p_proposal_id uuid,p_page integer default 1,p_page_size integer default 25,p_search text default '',p_role text default null,p_version_id uuid default null,p_clarification_id uuid default null) returns jsonb language plpgsql security definer set search_path='' as $$ declare result jsonb;begin
 if p_page is null or p_page<1 or p_page_size is null or p_page_size not between 1 and 100 or length(coalesce(p_search,''))>255 or p_role is not null and p_role not in ('PROPOSAL','PRICING','TECHNICAL','SUPPORTING','COMPLIANCE') then raise exception 'Invalid document filter' using errcode='22023';end if;
 with filtered as(select x.*,v.file_name from proposal_private.visible_documents(p_proposal_id,p_version_id,p_clarification_id) x join public.document_versions v on v.id=x.version_id where (p_role is null or x.role=p_role) and (coalesce(p_search,'')='' or strpos(lower(v.file_name),lower(p_search))>0)),paged as(select * from filtered order by file_name,document_id limit p_page_size offset (p_page::bigint-1)*p_page_size)
 select jsonb_build_object('items',coalesce((select jsonb_agg(proposal_private.document_json(document_id,version_id,role) order by file_name,document_id) from paged),'[]'::jsonb),'total',(select count(*) from filtered)) into result;return result;end $$;
create function public.proposal_document_versions_list(p_proposal_id uuid,p_document_id uuid,p_clarification_id uuid default null) returns jsonb language plpgsql security definer set search_path='' as $$ declare p public.proposals;c public.vendor_contacts;result jsonb;begin
 p:=proposal_private.document_scope(p_proposal_id,p_clarification_id);c:=vendor_private.actor();
 if p_clarification_id is not null then
 if not exists(select 1 from public.documents where id=p_document_id and organization_id=p.organization_id and entity_type='MESSAGE_ATTACHMENT' and entity_id=p_clarification_id and deleted_at is null) then raise exception 'Document unavailable' using errcode='42501';end if;
 elsif c.id is not null then
 if not exists(select 1 from public.proposal_documents where proposal_id=p.id and document_id=p_document_id) and not exists(select 1 from public.proposal_versions pv join public.proposal_version_documents pd on pd.proposal_version_id=pv.id where pv.proposal_id=p.id and pd.document_id=p_document_id) then raise exception 'Document unavailable' using errcode='42501';end if;
 else if not exists(select 1 from public.proposal_versions pv join public.proposal_version_documents pd on pd.proposal_version_id=pv.id where pv.proposal_id=p.id and pd.document_id=p_document_id) then raise exception 'Document unavailable' using errcode='42501';end if;end if;
 select coalesce(jsonb_agg(to_jsonb(v)-'storage_bucket'-'storage_path'-'reservation_id' order by v.version_number desc),'[]'::jsonb) into result from public.document_versions v where v.document_id=p_document_id and v.organization_id=p.organization_id and (p_clarification_id is not null or (c.id is not null and exists(select 1 from public.proposal_documents where proposal_id=p.id and document_id=p_document_id)) or exists(select 1 from public.proposal_versions pv join public.proposal_version_documents pd on pd.proposal_version_id=pv.id where pv.proposal_id=p.id and pd.document_version_id=v.id));return result;end $$;
create function public.proposal_document_access(p_proposal_id uuid,p_document_id uuid,p_version_id uuid default null,p_action text default 'VIEW',p_clarification_id uuid default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare p public.proposals;a public.users;c public.vendor_contacts;v public.document_versions;begin
 p:=proposal_private.document_scope(p_proposal_id,p_clarification_id);a:=identity_private.actor();c:=vendor_private.actor();
 if p_action is null or p_action not in ('VIEW','DOWNLOAD') then raise exception 'Invalid document action' using errcode='22023';end if;
 if p_version_id is null then
 select dv.* into v from proposal_private.visible_documents(p.id,null,p_clarification_id) x join public.document_versions dv on dv.id=x.version_id where x.document_id=p_document_id;
 else
 select dv.* into v from public.document_versions dv where dv.id=p_version_id and dv.document_id=p_document_id and dv.organization_id=p.organization_id and (
 (p_clarification_id is not null and exists(select 1 from public.documents d where d.id=dv.document_id and d.entity_type='MESSAGE_ATTACHMENT' and d.entity_id=p_clarification_id)) or
 (p_clarification_id is null and c.id is not null and exists(select 1 from public.proposal_documents pd where pd.proposal_id=p.id and pd.document_id=dv.document_id)) or
 (p_clarification_id is null and exists(select 1 from public.proposal_versions pv join public.proposal_version_documents pd on pd.proposal_version_id=pv.id where pv.proposal_id=p.id and pd.document_version_id=dv.id)));
 end if;
 if v.id is null then raise exception 'Document version unavailable' using errcode='42501';end if;
 insert into public.document_access_logs(organization_id,document_id,version_id,user_id,vendor_contact_id,action) values(p.organization_id,v.document_id,v.id,a.id,c.id,p_action);return to_jsonb(v)-'reservation_id';end $$;

-- Publication extensions require an explicit reason and a genuinely new RFP
-- version. The preserved dispatcher is private and cannot bypass this wrapper.
alter function public.procurement_dispatch(text,jsonb) set schema proposal_private;
alter function proposal_private.procurement_dispatch(text,jsonb) rename to procurement_dispatch_r5;
create function public.procurement_dispatch(p_operation text,p_payload jsonb default '{}') returns jsonb language plpgsql security definer set search_path='' as $$ declare a public.users;f public.rfps;pk public.rfp_published_packages;result jsonb;begin
 if p_operation='rfps.transition' and p_payload->>'action'='publish' then
 a:=identity_private.actor();if a.id is null then raise exception 'RFP access denied' using errcode='42501';end if;perform 1 from public.organizations where id=a.organization_id for update;perform identity_private.require_permission('rfps.publish');
 select * into f from public.rfps where id=(p_payload->>'id')::uuid and organization_id=a.organization_id;select * into pk from public.rfp_published_packages where id=f.published_package_id;
 if pk.id is not null and f.submission_deadline>pk.submission_deadline then
 if length(trim(coalesce(p_payload->>'comment','')))=0 or f.version_number<=pk.version_number then raise exception 'Deadline extension requires a reason and a new RFP version' using errcode='22023';end if;
 end if;
 end if;
 result:=proposal_private.procurement_dispatch_r5(p_operation,p_payload);
 if pk.id is not null and f.submission_deadline>pk.submission_deadline then perform identity_private.audit(a.organization_id,a.id,'RFP_DEADLINE_EXTENDED','RFP',f.id,jsonb_build_object('deadline',pk.submission_deadline,'packageId',pk.id),jsonb_build_object('deadline',f.submission_deadline,'reason',p_payload->>'comment','versionNumber',f.version_number));end if;
 return result;end $$;
revoke all on all functions in schema proposal_private from public,anon,authenticated,service_role;
revoke all on all sequences in schema proposal_private from public,anon,authenticated,service_role;
do $$ declare r record;begin for r in select p.oid::regprocedure signature,p.proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and (p.proname like 'proposal_%' or p.proname in ('procurement_dispatch','document_validate_upload')) loop
 execute format('revoke all on function %s from public,anon,authenticated',r.signature);execute format('grant execute on function %s to %I',r.signature,case when r.proname='document_validate_upload' then 'service_role' else 'authenticated' end);end loop;end $$;
commit;
