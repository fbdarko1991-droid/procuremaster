-- Release 5: additive external company/contact portal. Prior migrations unchanged.
begin;
create schema vendor_private;
revoke all on schema vendor_private from public,anon,authenticated;
create sequence vendor_private.vendor_codes;
create table public.vendors (
 id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id),
 code text not null default ('VEN-'||extract(year from now())::text||'-'||lpad(nextval('vendor_private.vendor_codes')::text,8,'0')),
 legal_name varchar(255) not null check(length(trim(legal_name))>0),display_name varchar(255),website varchar(255),tax_id varchar(100),country varchar(100),state varchar(100),city varchar(100),address text check(length(address)<=5000),
 status text not null default 'INVITED' check(status in ('INVITED','ACTIVE','SUSPENDED','BLACKLISTED','ARCHIVED')),onboarding_date date,revision integer not null default 1 check(revision>0),idempotency_key uuid not null,
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),created_by uuid,updated_by uuid,updated_by_vendor_contact_id uuid,deleted_at timestamptz,
 unique(organization_id,id),unique(organization_id,code),unique(organization_id,idempotency_key),foreign key(organization_id,created_by) references public.users(organization_id,id),foreign key(organization_id,updated_by) references public.users(organization_id,id),check(not(updated_by is not null and updated_by_vendor_contact_id is not null))
);
create table public.vendor_contacts (
 id uuid primary key default gen_random_uuid(),organization_id uuid not null,vendor_id uuid not null,supabase_auth_id uuid unique references auth.users(id),role_id uuid not null,
 email varchar(255) not null unique check(email=lower(trim(email)) and email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'),first_name varchar(100) not null check(length(trim(first_name))>0),last_name varchar(100) not null check(length(trim(last_name))>0),phone_number varchar(50),title varchar(255),is_primary_contact boolean not null default false,
 status public.user_status not null default 'INVITED',last_login_at timestamptz,created_at timestamptz not null default now(),updated_at timestamptz not null default now(),
 unique(organization_id,id),foreign key(organization_id,vendor_id) references public.vendors(organization_id,id),foreign key(organization_id,role_id) references public.roles(organization_id,id)
);
alter table public.vendors add foreign key(organization_id,updated_by_vendor_contact_id) references public.vendor_contacts(organization_id,id);
create unique index vendor_primary_contact_idx on public.vendor_contacts(vendor_id) where is_primary_contact;
create table public.vendor_contact_invitations (
 id uuid primary key default gen_random_uuid(),organization_id uuid not null,vendor_contact_id uuid not null,invitation_digest text not null unique check(invitation_digest ~ '^[a-f0-9]{64}$'),expires_at timestamptz not null,accepted_at timestamptz,invited_by uuid not null,
 status text not null default 'PENDING' check(status in ('PENDING','CLAIMED','ACCEPTED','REVOKED')),claim_id uuid unique,claimed_at timestamptz,password_fingerprint_at_claim text,created_at timestamptz not null default now(),
 unique(organization_id,id),foreign key(organization_id,vendor_contact_id) references public.vendor_contacts(organization_id,id),foreign key(organization_id,invited_by) references public.users(organization_id,id),check((claim_id is null)=(claimed_at is null))
);
create unique index contact_one_pending_invite_idx on public.vendor_contact_invitations(vendor_contact_id) where status in ('PENDING','CLAIMED');
create table public.vendor_invitations (
 id uuid primary key default gen_random_uuid(),organization_id uuid not null,rfp_id uuid not null,vendor_id uuid not null,invitation_status text not null default 'PENDING' check(invitation_status in ('PENDING','VIEWED','RESPONDED','DECLINED','EXPIRED')),
 invited_at timestamptz not null default now(),viewed_at timestamptz,responded_at timestamptz,invited_by uuid not null,created_at timestamptz not null default now(),updated_at timestamptz not null default now(),
 unique(organization_id,id),unique(rfp_id,vendor_id),foreign key(organization_id,rfp_id) references public.rfps(organization_id,id),foreign key(organization_id,vendor_id) references public.vendors(organization_id,id),foreign key(organization_id,invited_by) references public.users(organization_id,id)
);
create table public.vendor_events (
 id uuid primary key default gen_random_uuid(),organization_id uuid not null,vendor_id uuid not null,actor_user_id uuid,actor_vendor_contact_id uuid,type text not null,description text not null,created_at timestamptz not null default now(),
 foreign key(organization_id,vendor_id) references public.vendors(organization_id,id),foreign key(organization_id,actor_user_id) references public.users(organization_id,id),foreign key(organization_id,actor_vendor_contact_id) references public.vendor_contacts(organization_id,id),check(num_nonnulls(actor_user_id,actor_vendor_contact_id)=1)
);
create trigger vendor_events_immutable before update or delete or truncate on public.vendor_events for each statement execute function identity_private.immutable();
create index vendor_company_scope_idx on public.vendors(organization_id,status,updated_at desc);
create index vendor_contact_company_idx on public.vendor_contacts(organization_id,vendor_id);
create index vendor_contact_role_idx on public.vendor_contacts(role_id);
create index vendor_activation_contact_idx on public.vendor_contact_invitations(organization_id,vendor_contact_id);
create index vendor_invitation_company_idx on public.vendor_invitations(organization_id,vendor_id,invited_at desc);
create index vendor_event_company_idx on public.vendor_events(organization_id,vendor_id,created_at desc);
insert into public.permissions(code,name,module) select x,x,'vendors' from unnest(array['vendors.read','vendors.manage','vendors.invite','vendor.portal','vendor.profile.read','vendor.profile.manage','vendor.documents.read','vendor.documents.upload','vendor.documents.version','vendor.documents.download','vendor.invitations.read']) x;
-- Seeds are DB owned; actual access always joins role_permissions, never app roles.
create function vendor_private.seed_role() returns trigger language plpgsql security definer set search_path='' as $$ begin
 if new.is_system_role and new.code in ('PROCUREMENT_MANAGER','VENDOR') then
 insert into public.role_permissions(organization_id,role_id,permission_id) select new.organization_id,new.id,p.id from public.permissions p where (new.code='PROCUREMENT_MANAGER' and p.code in ('vendors.read','vendors.manage','vendors.invite')) or (new.code='VENDOR' and p.code like 'vendor.%') on conflict(role_id,permission_id) do nothing;end if;return new;end $$;
create trigger vendor_role_defaults after insert on public.roles for each row execute function vendor_private.seed_role();
-- Bootstrap also grants all current permissions; tolerate the role seed's defaults.
do $$ declare definition text;begin
 select pg_get_functiondef('public.identity_bootstrap_admin(uuid,text,text,text,text)'::regprocedure) into definition;
 definition:=replace(definition,'insert into public.role_permissions(organization_id,role_id,permission_id) select org,pm,id from public.permissions;','insert into public.role_permissions(organization_id,role_id,permission_id) select org,pm,id from public.permissions on conflict(role_id,permission_id) do nothing;');execute definition;
end $$;
alter table public.role_permissions disable trigger role_permissions_system_immutable;
insert into public.roles(organization_id,code,name,is_system_role) select id,'VENDOR','Vendor',true from public.organizations on conflict(organization_id,code) do nothing;
insert into public.role_permissions(organization_id,role_id,permission_id) select r.organization_id,r.id,p.id from public.roles r cross join public.permissions p where r.is_system_role and ((r.code='PROCUREMENT_MANAGER' and p.code in ('vendors.read','vendors.manage','vendors.invite')) or (r.code='VENDOR' and p.code like 'vendor.%')) on conflict(role_id,permission_id) do nothing;
alter table public.role_permissions enable trigger role_permissions_system_immutable;
-- Prevent either provisioning direction from creating mixed portal identities.
create function vendor_private.identity_guard() returns trigger language plpgsql security definer set search_path='' as $$ begin
 perform pg_advisory_xact_lock(hashtextextended(lower(new.email),0));
 if tg_table_name='vendor_contacts' then
 if exists(select 1 from public.users where email=new.email or supabase_auth_id=new.supabase_auth_id) or (new.supabase_auth_id is not null and not exists(select 1 from auth.users where id=new.supabase_auth_id and lower(email)=new.email)) then raise exception 'Identity conflict' using errcode='42501';end if;
 else if exists(select 1 from public.vendor_contacts where email=new.email or supabase_auth_id=new.supabase_auth_id) then raise exception 'Identity conflict' using errcode='42501';end if;end if;return new;end $$;
create trigger vendor_contact_identity_guard before insert or update of email,supabase_auth_id on public.vendor_contacts for each row execute function vendor_private.identity_guard();
create trigger internal_vendor_identity_guard before insert or update of email,supabase_auth_id on public.users for each row execute function vendor_private.identity_guard();
create function vendor_private.actor() returns public.vendor_contacts language sql stable security definer set search_path='' as $$
 select c.* from public.vendor_contacts c join public.vendors v on v.id=c.vendor_id and v.organization_id=c.organization_id join public.organizations o on o.id=c.organization_id where c.supabase_auth_id=auth.uid() and c.status='ACTIVE' and v.status in ('INVITED','ACTIVE') and v.deleted_at is null and o.status='ACTIVE' and o.deleted_at is null and not exists(select 1 from public.users u where u.supabase_auth_id=auth.uid()) and exists(select 1 from public.role_permissions rp join public.permissions p on p.id=rp.permission_id where rp.organization_id=c.organization_id and rp.role_id=c.role_id and p.code='vendor.portal') $$;
create function vendor_private.require_actor(p_permission text default 'vendor.portal',p_onboarded boolean default false) returns public.vendor_contacts language plpgsql security definer set search_path='' as $$ declare c public.vendor_contacts;begin
 c:=vendor_private.actor();if c.id is null then raise exception 'Vendor access denied' using errcode='42501';end if;
 perform 1 from public.organizations where id=c.organization_id for update; c:=vendor_private.actor();
 if c.id is null or not exists(select 1 from public.role_permissions rp join public.permissions p on p.id=rp.permission_id where rp.organization_id=c.organization_id and rp.role_id=c.role_id and p.code=p_permission) or (p_onboarded and not exists(select 1 from public.vendors v where v.id=c.vendor_id and v.status='ACTIVE' and v.onboarding_date is not null)) then raise exception 'Vendor access denied' using errcode='42501';end if;return c;end $$;
create function vendor_private.event(p_org uuid,p_vendor uuid,p_internal uuid,p_contact uuid,p_type text,p_description text) returns void language sql security definer set search_path='' as $$ insert into public.vendor_events(organization_id,vendor_id,actor_user_id,actor_vendor_contact_id,type,description) values(p_org,p_vendor,p_internal,p_contact,p_type,p_description) $$;
create function vendor_private.company_json(p_id uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',id,'code',code,'legalName',legal_name,'displayName',display_name,'website',website,'taxId',tax_id,'country',country,'state',state,'city',city,'address',address,'status',status,'onboardingDate',onboarding_date,'revision',revision,'completionPercent',((case when nullif(trim(legal_name),'') is not null then 1 else 0 end+case when nullif(trim(country),'') is not null then 1 else 0 end+case when nullif(trim(city),'') is not null then 1 else 0 end+case when nullif(trim(address),'') is not null then 1 else 0 end)*100/4)) from public.vendors where id=p_id $$;
create function vendor_private.contact_json(p_id uuid) returns jsonb language sql stable security definer set search_path='' as $$ select jsonb_build_object('id',id,'vendorId',vendor_id,'email',email,'firstName',first_name,'lastName',last_name,'phoneNumber',phone_number,'title',title,'isPrimaryContact',is_primary_contact,'status',status) from public.vendor_contacts where id=p_id $$;
create function vendor_private.identity_json(p_id uuid) returns jsonb language sql stable security definer set search_path='' as $$ select jsonb_build_object('company',vendor_private.company_json(v.id),'contact',vendor_private.contact_json(c.id),'onboardingComplete',v.status='ACTIVE' and v.onboarding_date is not null) from public.vendor_contacts c join public.vendors v on v.id=c.vendor_id where c.id=p_id $$;
create function vendor_private.record_json(p_id uuid) returns jsonb language sql stable security definer set search_path='' as $$ select vendor_private.company_json(p_id)||jsonb_build_object('contacts',coalesce((select jsonb_agg(vendor_private.contact_json(id) order by is_primary_contact desc,email) from public.vendor_contacts where vendor_id=p_id),'[]'::jsonb),'history',coalesce((select jsonb_agg(jsonb_build_object('id',e.id,'description',e.description,'actorName',coalesce(u.first_name||' '||u.last_name,c.first_name||' '||c.last_name),'createdAt',e.created_at) order by e.created_at desc,e.id) from public.vendor_events e left join public.users u on u.id=e.actor_user_id left join public.vendor_contacts c on c.id=e.actor_vendor_contact_id where e.vendor_id=p_id),'[]'::jsonb)) $$;
create function vendor_private.validate_company(p jsonb,p_full boolean default false) returns void language plpgsql set search_path='' as $$ declare k text;begin
 foreach k in array array['legalName','displayName','website','taxId','country','state','city','address','firstName','lastName','phoneNumber','title','email'] loop perform procurement_private.text_value(p,k,case when k='address' then 5000 when k in ('taxId','country','state','city','firstName','lastName') then 100 when k='phoneNumber' then 50 else 255 end,true);end loop;
 if p?'legalName' and length(trim(coalesce(p->>'legalName','')))=0 then raise exception 'Legal name required' using errcode='22023';end if;
 if p_full then foreach k in array array['legalName','country','city','address','firstName','lastName'] loop if length(trim(coalesce(p->>k,'')))=0 then raise exception 'Profile incomplete' using errcode='22023';end if;end loop;end if;end $$;
create function vendor_private.save_company(p_id uuid,p jsonb,p_internal uuid,p_contact uuid) returns void language plpgsql security definer set search_path='' as $$ begin
 update public.vendors set legal_name=case when p?'legalName' then trim(p->>'legalName') else legal_name end,display_name=case when p?'displayName' then p->>'displayName' else display_name end,website=case when p?'website' then p->>'website' else website end,tax_id=case when p?'taxId' then p->>'taxId' else tax_id end,country=case when p?'country' then p->>'country' else country end,state=case when p?'state' then p->>'state' else state end,city=case when p?'city' then p->>'city' else city end,address=case when p?'address' then p->>'address' else address end,status=case when p?'status' then p->>'status' else status end,revision=revision+1,updated_at=now(),updated_by=p_internal,updated_by_vendor_contact_id=p_contact where id=p_id;end $$;

-- Immutable publication packages: content and attachments are captured together.
create table public.rfp_published_packages (
 id uuid primary key default gen_random_uuid(),organization_id uuid not null,rfp_id uuid not null,rfp_version_id uuid not null,version_number integer not null,title text not null,sections jsonb not null,criteria jsonb not null,submission_deadline timestamptz,published_at timestamptz not null default now(),
 unique(organization_id,id),foreign key(organization_id,rfp_id) references public.rfps(organization_id,id),foreign key(organization_id,rfp_version_id) references public.rfp_versions(organization_id,id)
);
alter table public.rfps add column published_package_id uuid,add foreign key(organization_id,published_package_id) references public.rfp_published_packages(organization_id,id);
create table public.rfp_published_documents (
 organization_id uuid not null,package_id uuid not null,document_id uuid not null,version_id uuid not null,primary key(package_id,document_id),foreign key(organization_id,package_id) references public.rfp_published_packages(organization_id,id),foreign key(organization_id,document_id) references public.documents(organization_id,id),foreign key(organization_id,version_id) references public.document_versions(organization_id,id)
);
create trigger rfp_package_immutable before update or delete or truncate on public.rfp_published_packages for each statement execute function identity_private.immutable();
create trigger rfp_package_documents_immutable before update or delete or truncate on public.rfp_published_documents for each statement execute function identity_private.immutable();
create function vendor_private.capture_package(p_id uuid,p_published_at timestamptz default null) returns uuid language plpgsql security definer set search_path='' as $$ declare f public.rfps;v public.rfp_versions;package uuid;begin
 select * into f from public.rfps where id=p_id;select * into v from public.rfp_versions where rfp_id=f.id and version_number=f.version_number;
 if v.id is null then raise exception 'Published RFP version unavailable' using errcode='22023';end if;
 insert into public.rfp_published_packages(organization_id,rfp_id,rfp_version_id,version_number,title,sections,criteria,submission_deadline,published_at) values(f.organization_id,f.id,v.id,v.version_number,v.title,v.content::jsonb->'sections',v.content::jsonb->'criteria',v.submission_deadline,coalesce(p_published_at,f.published_at,now())) returning id into package;
 insert into public.rfp_published_documents(organization_id,package_id,document_id,version_id) select d.organization_id,package,d.id,dv.id from public.documents d join public.document_versions dv on dv.document_id=d.id and dv.organization_id=d.organization_id and dv.version_number=d.version_number where d.organization_id=f.organization_id and d.entity_type='RFP' and d.entity_id=f.id and d.deleted_at is null;
 return package;end $$;
-- BEFORE trigger captures the old row's already-saved immutable version and reads
-- attachments while the existing dispatch holds its organization mutation lock.
create function vendor_private.publish_package() returns trigger language plpgsql security definer set search_path='' as $$ begin
 if new.status='PUBLISHED' and old.status<>'PUBLISHED' then new.published_package_id:=vendor_private.capture_package(new.id,new.published_at);end if;return new;end $$;
create trigger z_vendor_rfp_package before update of status on public.rfps for each row execute function vendor_private.publish_package();
-- Existing published content is immutable R4 history, never current draft content.
-- Backfill uses owner-only trigger suspension because this is schema installation.
alter table public.rfps disable trigger rfp_actor_audit;
update public.rfps set published_package_id=vendor_private.capture_package(id) where status in ('PUBLISHED','CLOSED') and exists(select 1 from public.rfp_versions v where v.rfp_id=rfps.id and v.version_number=rfps.version_number);
alter table public.rfps enable trigger rfp_actor_audit;
create function vendor_private.invitation_json(p_id uuid) returns jsonb language sql stable security definer set search_path='' as $$ select jsonb_build_object('id',i.id,'rfpId',i.rfp_id,'rfpCode',f.code,'rfpTitle',s.title,'status',i.invitation_status,'submissionDeadline',s.submission_deadline,'invitedAt',i.invited_at,'viewedAt',i.viewed_at,'respondedAt',i.responded_at) from public.vendor_invitations i join public.rfps f on f.id=i.rfp_id join public.rfp_published_packages s on s.id=f.published_package_id where i.id=p_id $$;
create function vendor_private.require_invitation(p_id uuid) returns public.vendor_invitations language plpgsql security definer set search_path='' as $$ declare c public.vendor_contacts;i public.vendor_invitations;begin c:=vendor_private.require_actor('vendor.invitations.read',true);select * into i from public.vendor_invitations where id=p_id and organization_id=c.organization_id and vendor_id=c.vendor_id;if i.id is null or not exists(select 1 from public.rfps f where f.id=i.rfp_id and f.published_package_id is not null) then raise exception 'Invitation unavailable' using errcode='42501';end if;return i;end $$;
create function public.vendor_admin_dispatch(p_operation text,p_payload jsonb default '{}') returns jsonb language plpgsql security definer set search_path='' as $$
#variable_conflict use_variable
declare a public.users;p jsonb:=p_payload;v public.vendors;c public.vendor_contacts;i public.vendor_contact_invitations;inv public.vendor_invitations;f public.rfps;id uuid;rid uuid;allowed text[];pg integer;sz integer;srch text;st text;result jsonb;email text;
begin
 allowed:=case p_operation when 'companies.list' then array['page','pageSize','search','status'] when 'companies.get' then array['id'] when 'companies.create' then array['legalName','displayName','website','taxId','country','state','city','address','idempotencyKey'] when 'companies.save' then array['id','expectedRevision','legalName','displayName','website','taxId','country','state','city','address','status'] when 'contacts.reserve' then array['vendorId','email','firstName','lastName','phoneNumber','title','isPrimaryContact','invitationDigest','expiresAt'] when 'contacts.bind' then array['contactId','authId'] when 'contacts.invitation_failed' then array['invitationId'] when 'rfps.invite' then array['vendorId','rfpId'] when 'rfps.list' then array['rfpId'] else null end;
 if allowed is null then raise exception 'Unknown operation' using errcode='22023';end if;perform procurement_private.keys(p,allowed);
 a:=identity_private.lock_actor(case when p_operation in ('companies.list','companies.get','rfps.list') then 'vendors.read' when p_operation like 'contacts.%' or p_operation='rfps.invite' then 'vendors.invite' else 'vendors.manage' end);
 if p_operation='companies.list' then
 pg:=coalesce((p->>'page')::integer,1);sz:=coalesce((p->>'pageSize')::integer,25);srch:=coalesce(p->>'search','');st:=p->>'status';if pg<1 or sz not between 1 and 100 or length(srch)>255 or (st is not null and st not in ('INVITED','ACTIVE','SUSPENDED','BLACKLISTED','ARCHIVED')) then raise exception 'Invalid filter' using errcode='22023';end if;
 with filtered as(select * from public.vendors where organization_id=a.organization_id and deleted_at is null and (st is null or status=st) and (srch='' or strpos(lower(code||' '||legal_name||' '||coalesce(display_name,'')),lower(srch))>0)),paged as(select * from filtered order by updated_at desc,id limit sz offset (pg::bigint-1)*sz)
 select jsonb_build_object('items',coalesce((select jsonb_agg(vendor_private.company_json(id) order by updated_at desc,id) from paged),'[]'::jsonb),'total',(select count(*) from filtered)) into result;return result;end if;
 if p_operation='companies.create' then
 perform vendor_private.validate_company(p);if nullif(trim(p->>'legalName'),'') is null or p->>'idempotencyKey' is null then raise exception 'Company fields required' using errcode='22023';end if;
 select * into v from public.vendors where organization_id=a.organization_id and idempotency_key=(p->>'idempotencyKey')::uuid;if v.id is not null then return vendor_private.record_json(v.id);end if;
 insert into public.vendors(organization_id,legal_name,display_name,website,tax_id,country,state,city,address,idempotency_key,created_by,updated_by) values(a.organization_id,trim(p->>'legalName'),p->>'displayName',p->>'website',p->>'taxId',p->>'country',p->>'state',p->>'city',p->>'address',(p->>'idempotencyKey')::uuid,a.id,a.id) returning * into v;
 perform vendor_private.event(a.organization_id,v.id,a.id,null,'COMPANY_CREATED','Supplier company created');return vendor_private.record_json(v.id);end if;
 if p_operation in ('companies.get','companies.save','contacts.reserve','rfps.invite') then
 id:=(case when p_operation in ('contacts.reserve','rfps.invite') then p->>'vendorId' else p->>'id' end)::uuid;select * into v from public.vendors where vendors.id=id and organization_id=a.organization_id and deleted_at is null for update;if v.id is null then raise exception 'Company unavailable' using errcode='42501';end if;end if;
 if p_operation='companies.get' then return vendor_private.record_json(v.id);end if;
 if p_operation='companies.save' then
 perform vendor_private.validate_company(p);if p->>'expectedRevision' is null or (p->>'expectedRevision')::integer<>v.revision then raise exception 'Company revision changed' using errcode='40001';end if;
 if p?'status' and (p->>'status' is null or p->>'status' not in ('INVITED','ACTIVE','SUSPENDED','BLACKLISTED','ARCHIVED')) then raise exception 'Invalid status' using errcode='22023';end if;
 if p->>'status'='ACTIVE' and v.onboarding_date is null then raise exception 'Onboarding required' using errcode='22023';end if;
 if coalesce(p->>'status',v.status)='ACTIVE' and (nullif(trim(case when p?'country' then p->>'country' else v.country end),'') is null or nullif(trim(case when p?'city' then p->>'city' else v.city end),'') is null or nullif(trim(case when p?'address' then p->>'address' else v.address end),'') is null) then raise exception 'Onboarding fields required' using errcode='22023';end if;
 perform vendor_private.save_company(v.id,p,a.id,null);perform vendor_private.event(a.organization_id,v.id,a.id,null,'COMPANY_UPDATED','Supplier company updated');return vendor_private.record_json(v.id);end if;
 if p_operation='contacts.reserve' then
 perform vendor_private.validate_company(p);email:=lower(trim(p->>'email'));
 if v.status not in ('INVITED','ACTIVE') or email is null or email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' or nullif(trim(p->>'firstName'),'') is null or nullif(trim(p->>'lastName'),'') is null or p->>'invitationDigest' is null or p->>'invitationDigest' !~ '^[a-f0-9]{64}$' or (p->>'expiresAt')::timestamptz<=now() or (p->>'expiresAt')::timestamptz>now()+interval '7 days' or p->>'expiresAt' is null or (p?'isPrimaryContact' and jsonb_typeof(p->'isPrimaryContact')<>'boolean') then raise exception 'Invalid invitation' using errcode='22023';end if;
 perform pg_advisory_xact_lock(hashtextextended(email,0));if exists(select 1 from public.users u where u.email=email) then raise exception 'Identity conflict' using errcode='42501';end if;
 select * into c from public.vendor_contacts vc where vc.email=email for update;
 if c.id is not null and (c.vendor_id<>v.id or c.organization_id<>a.organization_id or c.status<>'INVITED') then raise exception 'Identity conflict' using errcode='42501';end if;
 if c.id is null then
 select r.id into rid from public.roles r where r.organization_id=a.organization_id and r.is_system_role and r.code='VENDOR';if rid is null then raise exception 'Vendor role unavailable' using errcode='42501';end if;
 if coalesce((p->>'isPrimaryContact')::boolean,false) then update public.vendor_contacts set is_primary_contact=false where vendor_id=v.id;end if;
 insert into public.vendor_contacts(organization_id,vendor_id,role_id,email,first_name,last_name,phone_number,title,is_primary_contact) values(a.organization_id,v.id,rid,email,trim(p->>'firstName'),trim(p->>'lastName'),p->>'phoneNumber',p->>'title',coalesce((p->>'isPrimaryContact')::boolean,false)) returning * into c;end if;
 update public.vendor_contact_invitations set status='REVOKED' where vendor_contact_id=c.id and status in ('PENDING','CLAIMED');
 insert into public.vendor_contact_invitations(organization_id,vendor_contact_id,invitation_digest,expires_at,invited_by) values(a.organization_id,c.id,p->>'invitationDigest',(p->>'expiresAt')::timestamptz,a.id) returning * into i;
 perform vendor_private.event(a.organization_id,v.id,a.id,null,'CONTACT_INVITED','Contact activation invitation prepared');return jsonb_build_object('contact',vendor_private.contact_json(c.id),'invitationId',i.id);end if;
 if p_operation='contacts.bind' then
 select * into c from public.vendor_contacts vc where vc.id=(p->>'contactId')::uuid;
 if c.id is null or c.organization_id<>a.organization_id or c.status<>'INVITED' or p->>'authId' is null or (c.supabase_auth_id is not null and c.supabase_auth_id<>(p->>'authId')::uuid) then raise exception 'Contact unavailable' using errcode='42501';end if;
 update public.vendor_contacts set supabase_auth_id=(p->>'authId')::uuid,updated_at=now() where vendor_contacts.id=c.id;perform vendor_private.event(a.organization_id,c.vendor_id,a.id,null,'CONTACT_BOUND','Invited contact bound to verified provider identity');return jsonb_build_object('ok',true);end if;
 if p_operation='contacts.invitation_failed' then
 select * into i from public.vendor_contact_invitations where vendor_contact_invitations.id=(p->>'invitationId')::uuid and organization_id=a.organization_id for update;if i.id is null or i.status='ACCEPTED' then raise exception 'Invitation unavailable' using errcode='42501';end if;
 update public.vendor_contact_invitations set status='REVOKED' where vendor_contact_invitations.id=i.id;select * into c from public.vendor_contacts where vendor_contacts.id=i.vendor_contact_id;perform vendor_private.event(a.organization_id,c.vendor_id,a.id,null,'INVITATION_FAILED','Activation invitation revoked after delivery or activation failure');return jsonb_build_object('ok',true);end if;
 if p_operation='rfps.invite' then
 if v.status<>'ACTIVE' or v.onboarding_date is null then raise exception 'Onboarding required' using errcode='22023';end if;
 select * into f from public.rfps where rfps.id=(p->>'rfpId')::uuid and organization_id=a.organization_id and status='PUBLISHED' and published_package_id is not null;if f.id is null then raise exception 'Published RFP unavailable' using errcode='42501';end if;
 select * into inv from public.vendor_invitations where rfp_id=f.id and vendor_id=v.id;if inv.id is not null then return vendor_private.invitation_json(inv.id);end if;
 insert into public.vendor_invitations(organization_id,rfp_id,vendor_id,invited_by) values(a.organization_id,f.id,v.id,a.id) returning * into inv;
 perform vendor_private.event(a.organization_id,v.id,a.id,null,'RFP_INVITED','Invited to published RFP '||f.code);perform procurement_private.event(a,f.procurement_request_id,'VENDOR_INVITED','Supplier invited to published RFP');return vendor_private.invitation_json(inv.id);end if;
 if p_operation='rfps.list' then
 if not exists(select 1 from public.rfps where rfps.id=(p->>'rfpId')::uuid and organization_id=a.organization_id) then raise exception 'RFP unavailable' using errcode='42501';end if;
 select coalesce(jsonb_agg(vendor_private.invitation_json(x.id) order by invited_at desc),'[]'::jsonb) into result from public.vendor_invitations x where x.rfp_id=(p->>'rfpId')::uuid and x.organization_id=a.organization_id;return result;end if;
 raise exception 'Unknown operation' using errcode='22023';
exception when invalid_text_representation or datetime_field_overflow or invalid_datetime_format or numeric_value_out_of_range or string_data_right_truncation then raise exception 'Invalid typed input' using errcode='22023';end $$;

create function public.vendor_dispatch(p_operation text,p_payload jsonb default '{}') returns jsonb language plpgsql security definer set search_path='' as $$
#variable_conflict use_variable
declare p jsonb:=p_payload;c public.vendor_contacts;v public.vendors;i public.vendor_contact_invitations;inv public.vendor_invitations;s public.rfp_published_packages;f public.rfps;allowed text[];result jsonb;pg integer;sz integer;srch text;st text;
begin
 allowed:=case p_operation when 'context' then array[]::text[] when 'activation.context' then array['invitationDigest'] when 'activation.claim' then array['invitationDigest'] when 'activation.finish' then array['claimId'] when 'dashboard' then array[]::text[] when 'profile.get' then array[]::text[] when 'profile.save' then array['expectedRevision','legalName','displayName','website','taxId','country','state','city','address','firstName','lastName','phoneNumber','title'] when 'invitations.list' then array['page','pageSize','search','status'] when 'invitations.get' then array['id'] when 'invitations.acknowledge' then array['id'] when 'auth.event' then array['type'] else null end;
 if allowed is null then raise exception 'Unknown operation' using errcode='22023';end if;perform procurement_private.keys(p,allowed);
 if p_operation like 'activation.%' then
 if auth.uid() is null then raise exception 'Verified vendor session required' using errcode='42501';end if;
 select vc.* into c from public.vendor_contacts vc join public.vendors vv on vv.id=vc.vendor_id join public.organizations o on o.id=vc.organization_id join auth.users au on au.id=vc.supabase_auth_id and lower(au.email)=vc.email where vc.supabase_auth_id=auth.uid() and vc.status='INVITED' and vv.status in ('INVITED','ACTIVE') and vv.deleted_at is null and o.status='ACTIVE' and o.deleted_at is null and not exists(select 1 from public.users u where u.supabase_auth_id=auth.uid());
 if c.id is null then raise exception 'Activation unavailable' using errcode='42501';end if;
 perform 1 from public.organizations where id=c.organization_id for update;select vc.* into c from public.vendor_contacts vc join public.vendors vv on vv.id=vc.vendor_id join public.organizations o on o.id=vc.organization_id where vc.id=c.id and vc.supabase_auth_id=auth.uid() and vc.status='INVITED' and vv.status in ('INVITED','ACTIVE') and vv.deleted_at is null and o.status='ACTIVE' and o.deleted_at is null for update of vc;if c.id is null then raise exception 'Activation unavailable' using errcode='42501';end if;
 select * into i from public.vendor_contact_invitations where vendor_contact_id=c.id and organization_id=c.organization_id and ((p_operation='activation.finish' and claim_id=(p->>'claimId')::uuid and status='CLAIMED' and claimed_at>now()-interval '1 hour') or (p_operation<>'activation.finish' and invitation_digest=p->>'invitationDigest' and status='PENDING')) and expires_at>now() for update;
 if i.id is null then raise exception 'Activation unavailable' using errcode='42501';end if;
 if p_operation='activation.context' then select * into v from public.vendors where id=c.vendor_id;return jsonb_build_object('companyName',coalesce(v.display_name,v.legal_name),'email',c.email,'firstName',c.first_name,'lastName',c.last_name);end if;
 if p_operation='activation.claim' then update public.vendor_contact_invitations set status='CLAIMED',claim_id=gen_random_uuid(),claimed_at=now(),password_fingerprint_at_claim=(select md5(coalesce(au.encrypted_password,'')) from auth.users au where au.id=auth.uid()) where id=i.id returning * into i;return jsonb_build_object('claimId',i.claim_id);end if;
 if not exists(select 1 from auth.users au where au.id=auth.uid() and nullif(au.encrypted_password,'') is not null and md5(au.encrypted_password) is distinct from i.password_fingerprint_at_claim) then raise exception 'Password provisioning required' using errcode='42501';end if;
 update public.vendor_contact_invitations set status='ACCEPTED',accepted_at=now() where id=i.id;update public.vendor_contacts set status='ACTIVE',updated_at=now() where id=c.id;
 perform vendor_private.event(c.organization_id,c.vendor_id,null,c.id,'CONTACT_ACTIVATED','Contact account activated');return jsonb_build_object('identity',vendor_private.identity_json(c.id));end if;
 if p_operation='context' then c:=vendor_private.actor();if c.id is null then return null;end if;return vendor_private.identity_json(c.id);end if;
 c:=vendor_private.require_actor(case when p_operation='profile.save' then 'vendor.profile.manage' when p_operation='profile.get' then 'vendor.profile.read' when p_operation like 'invitations.%' then 'vendor.invitations.read' else 'vendor.portal' end,p_operation like 'invitations.%');
 select * into v from public.vendors where id=c.vendor_id for update;
 if p_operation='profile.get' then return vendor_private.record_json(v.id);end if;
 if p_operation='profile.save' then
 perform vendor_private.validate_company(p,true);if p->>'expectedRevision' is null or (p->>'expectedRevision')::integer<>v.revision then raise exception 'Company revision changed' using errcode='40001';end if;
 perform vendor_private.save_company(v.id,p,null,c.id);update public.vendor_contacts set first_name=trim(p->>'firstName'),last_name=trim(p->>'lastName'),phone_number=p->>'phoneNumber',title=p->>'title',updated_at=now() where id=c.id;
 update public.vendors set status='ACTIVE',onboarding_date=coalesce(onboarding_date,current_date) where id=v.id and status in ('INVITED','ACTIVE');perform vendor_private.event(c.organization_id,v.id,null,c.id,'PROFILE_UPDATED','Company and contact profile updated');return vendor_private.identity_json(c.id);end if;
 if p_operation='auth.event' then
 if p->>'type' is null or p->>'type' not in ('LOGIN','LOGOUT','PASSWORD_RESET') then raise exception 'Invalid authentication event' using errcode='22023';end if;
 if p->>'type'='LOGIN' then update public.vendor_contacts set last_login_at=now() where id=c.id;end if;perform vendor_private.event(c.organization_id,v.id,null,c.id,p->>'type','Vendor '||lower(p->>'type'));return jsonb_build_object('ok',true);end if;
 if p_operation='dashboard' then
 return jsonb_build_object('activeInvitations',case when v.status='ACTIVE' and v.onboarding_date is not null then (select count(*) from public.vendor_invitations vi join public.rfps rf on rf.id=vi.rfp_id join public.rfp_published_packages sp on sp.id=rf.published_package_id where vi.vendor_id=v.id and vi.invitation_status in ('PENDING','VIEWED') and rf.status<>'CLOSED' and sp.submission_deadline>now()) else 0 end,'complianceDocuments',(select count(*) from public.documents where organization_id=c.organization_id and entity_type='COMPLIANCE_DOCUMENT' and entity_id=v.id and deleted_at is null),'onboardingComplete',v.status='ACTIVE' and v.onboarding_date is not null,'recentInvitations',case when v.status='ACTIVE' and v.onboarding_date is not null then coalesce((select jsonb_agg(vendor_private.invitation_json(x.id) order by invited_at desc) from(select * from public.vendor_invitations where vendor_id=v.id order by invited_at desc limit 5)x),'[]'::jsonb) else '[]'::jsonb end);end if;
 if p_operation='invitations.list' then
 pg:=coalesce((p->>'page')::integer,1);sz:=coalesce((p->>'pageSize')::integer,25);srch:=coalesce(p->>'search','');st:=p->>'status';if pg<1 or sz not between 1 and 100 or length(srch)>255 or (st is not null and st not in ('PENDING','VIEWED','RESPONDED','DECLINED','EXPIRED')) then raise exception 'Invalid filter' using errcode='22023';end if;
 with filtered as(select vi.* from public.vendor_invitations vi join public.rfps rf on rf.id=vi.rfp_id join public.rfp_published_packages sp on sp.id=rf.published_package_id where vi.organization_id=c.organization_id and vi.vendor_id=v.id and (st is null or vi.invitation_status=st) and (srch='' or strpos(lower(rf.code||' '||sp.title),lower(srch))>0)),paged as(select * from filtered order by invited_at desc,id limit sz offset (pg::bigint-1)*sz)
 select jsonb_build_object('items',coalesce((select jsonb_agg(vendor_private.invitation_json(id) order by invited_at desc,id) from paged),'[]'::jsonb),'total',(select count(*) from filtered)) into result;return result;end if;
 inv:=vendor_private.require_invitation((p->>'id')::uuid);
 if p_operation='invitations.acknowledge' then
 if inv.invitation_status='PENDING' then update public.vendor_invitations set invitation_status='VIEWED',viewed_at=now(),updated_at=now() where id=inv.id;perform vendor_private.event(c.organization_id,v.id,null,c.id,'INVITATION_VIEWED','Published RFP invitation acknowledged');end if;return vendor_private.invitation_json(inv.id);end if;
 if p_operation='invitations.get' then
 select * into f from public.rfps where id=inv.rfp_id;select * into s from public.rfp_published_packages where id=f.published_package_id;
 return jsonb_build_object('id',f.id,'code',f.code,'title',s.title,'status',case when f.status='CLOSED' then 'CLOSED' else 'PUBLISHED' end,'submissionDeadline',s.submission_deadline,'sections',s.sections,'criteria',s.criteria,'publishedAt',s.published_at,'versionNumber',s.version_number,'invitationId',inv.id);end if;
 raise exception 'Unknown operation' using errcode='22023';
exception when invalid_text_representation or datetime_field_overflow or invalid_datetime_format or numeric_value_out_of_range or string_data_right_truncation then raise exception 'Invalid typed input' using errcode='22023';end $$;

-- Actor-aware universal registry: exactly one real internal or vendor actor.
alter table public.documents alter column uploaded_by drop not null,add column uploaded_by_vendor_contact_id uuid,add foreign key(organization_id,uploaded_by_vendor_contact_id) references public.vendor_contacts(organization_id,id),add check(num_nonnulls(uploaded_by,uploaded_by_vendor_contact_id)=1);
alter table public.document_upload_reservations alter column uploaded_by drop not null,add column uploaded_by_vendor_contact_id uuid,add foreign key(organization_id,uploaded_by_vendor_contact_id) references public.vendor_contacts(organization_id,id),add check(num_nonnulls(uploaded_by,uploaded_by_vendor_contact_id)=1);
alter table public.document_versions alter column uploaded_by drop not null,add column uploaded_by_vendor_contact_id uuid,add foreign key(organization_id,uploaded_by_vendor_contact_id) references public.vendor_contacts(organization_id,id),add check(num_nonnulls(uploaded_by,uploaded_by_vendor_contact_id)=1);
alter table public.document_access_logs alter column user_id drop not null,add column vendor_contact_id uuid,add foreign key(organization_id,vendor_contact_id) references public.vendor_contacts(organization_id,id),add check(num_nonnulls(user_id,vendor_contact_id)=1);
alter table public.documents drop constraint document_parent_type,drop constraint documents_document_type_check;
alter table public.documents add constraint document_parent_type check(entity_type in ('WORKSPACE','PROCUREMENT_REQUEST','RFP','COMPLIANCE_DOCUMENT')),add check(document_type in ('GENERAL_ATTACHMENT','COMPLIANCE_DOCUMENT'));
alter table public.document_upload_reservations drop constraint document_upload_reservations_entity_type_check;
alter table public.document_upload_reservations add check(entity_type in ('WORKSPACE','PROCUREMENT_REQUEST','RFP','COMPLIANCE_DOCUMENT'));
create index documents_vendor_actor_idx on public.documents(uploaded_by_vendor_contact_id);
create index reservations_vendor_actor_idx on public.document_upload_reservations(uploaded_by_vendor_contact_id);
create index versions_vendor_actor_idx on public.document_versions(uploaded_by_vendor_contact_id);
create index access_vendor_actor_idx on public.document_access_logs(vendor_contact_id);
-- Preserve all R4 parent rules, adding manager read/download of real companies.
alter function procurement_private.document_allowed(text,uuid,text) rename to document_allowed_r4;
create function procurement_private.document_allowed(p_type text,p_id uuid,p_action text) returns boolean language plpgsql stable security definer set search_path='' as $$ declare a public.users;begin
 if p_type<>'COMPLIANCE_DOCUMENT' then return procurement_private.document_allowed_r4(p_type,p_id,p_action);end if;
 a:=identity_private.actor();return a.id is not null and p_action in ('read','download') and identity_private.has_permission('vendors.read') and identity_private.has_permission('documents.'||p_action) and exists(select 1 from public.vendors v where v.id=p_id and v.organization_id=a.organization_id and v.deleted_at is null);end $$;
-- Existing list API signature is unchanged; only its parent allowlist expands.
do $$ declare definition text;begin
 select pg_get_functiondef('public.document_list(integer,integer,text,text,uuid)'::regprocedure) into definition;
 definition:=replace(definition, $r5$p_entity_type not in ('WORKSPACE','PROCUREMENT_REQUEST','RFP')$r5$, $r5$p_entity_type not in ('WORKSPACE','PROCUREMENT_REQUEST','RFP','COMPLIANCE_DOCUMENT')$r5$);
 execute definition;end $$;
create function vendor_private.require_document(p_id uuid,p_permission text default 'vendor.documents.read') returns public.documents language plpgsql security definer set search_path='' as $$ declare c public.vendor_contacts;d public.documents;begin
 c:=vendor_private.require_actor(p_permission);select * into d from public.documents where id=p_id and organization_id=c.organization_id and entity_type='COMPLIANCE_DOCUMENT' and entity_id=c.vendor_id and deleted_at is null;if d.id is null then raise exception 'Document unavailable' using errcode='42501';end if;return d;end $$;
create function vendor_private.own_reservation(p_id uuid) returns public.document_upload_reservations language plpgsql security definer set search_path='' as $$ declare c public.vendor_contacts;r public.document_upload_reservations;d public.documents;begin
 c:=vendor_private.require_actor();select * into r from public.document_upload_reservations where id=p_id for update;
 if r.id is null or r.organization_id<>c.organization_id or r.uploaded_by_vendor_contact_id is distinct from c.id or r.entity_type<>'COMPLIANCE_DOCUMENT' or r.entity_id<>c.vendor_id then raise exception 'Reservation unavailable' using errcode='42501';end if;
 c:=vendor_private.require_actor(case when r.is_new then 'vendor.documents.upload' else 'vendor.documents.version' end);if not r.is_new then d:=vendor_private.require_document(r.document_id);end if;return r;end $$;
create function public.vendor_document_reserve_upload(p_file_name text,p_mime_type text,p_file_size_bytes bigint,p_document_id uuid default null) returns jsonb language plpgsql security definer set search_path='' as $$ declare c public.vendor_contacts;d public.documents;ext text;expected text;r uuid:=gen_random_uuid();doc uuid:=coalesce(p_document_id,gen_random_uuid());begin
 c:=vendor_private.require_actor(case when p_document_id is null then 'vendor.documents.upload' else 'vendor.documents.version' end);
 if p_document_id is not null then d:=vendor_private.require_document(p_document_id);end if;
 if p_file_name is null or length(p_file_name) not between 1 and 255 or p_file_name ~ '[[:cntrl:]/\\]' or p_file_name in ('.','..') or p_file_size_bytes is null or p_file_size_bytes not between 1 and 52428800 then raise exception 'Invalid upload metadata' using errcode='22023';end if;
 ext:=lower(substring(p_file_name from '\.([^.]+)$'));expected:=case ext when 'pdf' then 'application/pdf' when 'docx' then 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' when 'xlsx' then 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' end;
 if expected is null or p_mime_type is distinct from expected then raise exception 'Unsupported document type' using errcode='22023';end if;
 insert into public.document_upload_reservations(id,organization_id,document_id,is_new,uploaded_by_vendor_contact_id,file_name,file_extension,mime_type,file_size_bytes,storage_path,entity_type,entity_id) values(r,c.organization_id,doc,p_document_id is null,c.id,p_file_name,ext,p_mime_type,p_file_size_bytes,c.organization_id::text||'/'||doc::text||'/'||r::text||'.'||ext,'COMPLIANCE_DOCUMENT',c.vendor_id);return document_private.reservation_json(r);end $$;
create function public.vendor_document_upload_reservation(p_reservation_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$ declare r public.document_upload_reservations;begin r:=vendor_private.own_reservation(p_reservation_id);if r.status not in ('PENDING','VALIDATED','COMPLETED') then raise exception 'Reservation unavailable' using errcode='42501';end if;return document_private.reservation_json(r.id);end $$;
-- Keep the reviewed metadata/hash validation pipeline under service-only wrapper.
alter function public.document_validate_upload(uuid,text) set schema vendor_private;
alter function vendor_private.document_validate_upload(uuid,text) rename to validate_upload_base;
create function public.document_validate_upload(p_reservation_id uuid,p_sha256 text) returns void language plpgsql security definer set search_path='' as $$ declare r public.document_upload_reservations;c public.vendor_contacts;begin
 if coalesce(auth.role(),'')<>'service_role' then raise exception 'Service role required' using errcode='42501';end if;
 select * into r from public.document_upload_reservations where id=p_reservation_id for update;
 if r.uploaded_by_vendor_contact_id is not null then
 select vc.* into c from public.vendor_contacts vc join public.vendors v on v.id=vc.vendor_id join public.organizations o on o.id=vc.organization_id where vc.id=r.uploaded_by_vendor_contact_id and vc.organization_id=r.organization_id and vc.status='ACTIVE' and v.status in ('ACTIVE','INVITED') and v.deleted_at is null and o.status='ACTIVE' and o.deleted_at is null and r.entity_type='COMPLIANCE_DOCUMENT' and r.entity_id=v.id;
 if c.id is null or not exists(select 1 from public.role_permissions rp join public.permissions p on p.id=rp.permission_id where rp.organization_id=c.organization_id and rp.role_id=c.role_id and p.code='vendor.portal') or not exists(select 1 from public.role_permissions rp join public.permissions p on p.id=rp.permission_id where rp.organization_id=c.organization_id and rp.role_id=c.role_id and p.code=case when r.is_new then 'vendor.documents.upload' else 'vendor.documents.version' end) then raise exception 'Vendor access denied' using errcode='42501';end if;end if;
 perform vendor_private.validate_upload_base(p_reservation_id,p_sha256);end $$;
create function public.vendor_document_complete_upload(p_reservation_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$ declare c public.vendor_contacts;r public.document_upload_reservations;n integer;version uuid;begin
 c:=vendor_private.require_actor();r:=vendor_private.own_reservation(p_reservation_id);
 if r.status='COMPLETED' then return document_private.document_json(r.document_id);end if;
 if r.status<>'VALIDATED' or r.expires_at<=now() then raise exception 'Upload not validated or expired' using errcode='42501';end if;
 if not exists(select 1 from storage.objects where bucket_id=r.storage_bucket and name=r.storage_path and (metadata->>'size')::bigint=r.file_size_bytes and metadata->>'mimetype'=r.mime_type) then raise exception 'Stored object unavailable' using errcode='42501';end if;
 if r.is_new then n:=1;insert into public.documents(id,organization_id,entity_type,entity_id,document_type,file_name,file_extension,mime_type,file_size_bytes,version_number,uploaded_by_vendor_contact_id,storage_bucket,storage_path) values(r.document_id,r.organization_id,'COMPLIANCE_DOCUMENT',c.vendor_id,'COMPLIANCE_DOCUMENT',r.file_name,r.file_extension,r.mime_type,r.file_size_bytes,n,c.id,r.storage_bucket,r.storage_path);
 else select version_number+1 into n from public.documents where id=r.document_id for update;update public.documents set file_name=r.file_name,file_extension=r.file_extension,mime_type=r.mime_type,file_size_bytes=r.file_size_bytes,storage_bucket=r.storage_bucket,storage_path=r.storage_path,version_number=n,uploaded_by=null,uploaded_by_vendor_contact_id=c.id,uploaded_at=now(),updated_at=now() where id=r.document_id;end if;
 insert into public.document_versions(organization_id,document_id,reservation_id,version_number,file_name,file_extension,mime_type,file_size_bytes,storage_bucket,storage_path,sha256,uploaded_by_vendor_contact_id) values(r.organization_id,r.document_id,r.id,n,r.file_name,r.file_extension,r.mime_type,r.file_size_bytes,r.storage_bucket,r.storage_path,r.sha256,c.id) returning id into version;
 update public.document_upload_reservations set status='COMPLETED',completed_version_id=version where id=r.id;perform vendor_private.event(c.organization_id,c.vendor_id,null,c.id,case when r.is_new then 'DOCUMENT_UPLOAD' else 'DOCUMENT_VERSION' end,'Compliance document version '||n||' published');return document_private.document_json(r.document_id);end $$;
create function public.vendor_document_cancel_upload(p_reservation_id uuid) returns void language plpgsql security definer set search_path='' as $$ declare r public.document_upload_reservations;begin r:=vendor_private.own_reservation(p_reservation_id);if r.status not in ('PENDING','VALIDATED') then raise exception 'Reservation unavailable' using errcode='42501';end if;update public.document_upload_reservations set status='CANCELLED' where id=r.id;end $$;
create function public.vendor_document_list(p_page integer default 1,p_page_size integer default 25,p_search text default '') returns jsonb language plpgsql security definer set search_path='' as $$ declare c public.vendor_contacts;result jsonb;begin
 c:=vendor_private.require_actor('vendor.documents.read');if p_page is null or p_page<1 or p_page_size is null or p_page_size not between 1 and 100 or length(coalesce(p_search,''))>255 then raise exception 'Invalid pagination' using errcode='22023';end if;
 with filtered as(select id,uploaded_at from public.documents where organization_id=c.organization_id and entity_type='COMPLIANCE_DOCUMENT' and entity_id=c.vendor_id and deleted_at is null and (coalesce(p_search,'')='' or strpos(lower(file_name||' '||code),lower(p_search))>0)),paged as(select * from filtered order by uploaded_at desc,id limit p_page_size offset (p_page::bigint-1)*p_page_size) select jsonb_build_object('items',coalesce((select jsonb_agg(document_private.document_json(id) order by uploaded_at desc,id) from paged),'[]'::jsonb),'total',(select count(*) from filtered)) into result;return result;end $$;
create function public.vendor_document_versions_list(p_document_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$ declare d public.documents;result jsonb;begin d:=vendor_private.require_document(p_document_id);select coalesce(jsonb_agg(to_jsonb(v)-'storage_bucket'-'storage_path'-'reservation_id' order by version_number desc),'[]'::jsonb) into result from public.document_versions v where document_id=d.id and organization_id=d.organization_id;return result;end $$;
create function public.vendor_document_access(p_document_id uuid,p_version_id uuid default null,p_action text default 'VIEW') returns jsonb language plpgsql security definer set search_path='' as $$ declare c public.vendor_contacts;d public.documents;v public.document_versions;begin
 if p_action is null or p_action not in ('VIEW','DOWNLOAD') then raise exception 'Invalid action' using errcode='22023';end if;
 c:=vendor_private.require_actor(case when p_action='DOWNLOAD' then 'vendor.documents.download' else 'vendor.documents.read' end);d:=vendor_private.require_document(p_document_id);
 select * into v from public.document_versions where document_id=d.id and organization_id=c.organization_id and (p_version_id is null or id=p_version_id) order by version_number desc limit 1;if v.id is null then raise exception 'Version unavailable' using errcode='42501';end if;
 insert into public.document_access_logs(organization_id,document_id,version_id,vendor_contact_id,action) values(c.organization_id,d.id,v.id,c.id,p_action);return to_jsonb(v)-'reservation_id';end $$;
create function public.vendor_rfp_documents(p_invitation_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$ declare i public.vendor_invitations;result jsonb;begin
 i:=vendor_private.require_invitation(p_invitation_id);
 select jsonb_build_object('items',coalesce(jsonb_agg((document_private.document_json(d.id)-'file_name'-'file_extension'-'mime_type'-'file_size_bytes'-'version_number'-'uploaded_at'-'uploaded_by'-'uploaded_by_vendor_contact_id')||jsonb_build_object('file_name',v.file_name,'file_extension',v.file_extension,'mime_type',v.mime_type,'file_size_bytes',v.file_size_bytes,'version_number',v.version_number,'uploaded_at',v.uploaded_at,'version_id',v.id) order by v.file_name),'[]'::jsonb),'total',count(*)) into result from public.rfps f join public.rfp_published_documents pd on pd.package_id=f.published_package_id join public.documents d on d.id=pd.document_id join public.document_versions v on v.id=pd.version_id where f.id=i.rfp_id;return result;end $$;
create function public.vendor_rfp_document_access(p_invitation_id uuid,p_document_id uuid,p_version_id uuid,p_action text default 'VIEW') returns jsonb language plpgsql security definer set search_path='' as $$ declare c public.vendor_contacts;i public.vendor_invitations;v public.document_versions;begin
 i:=vendor_private.require_invitation(p_invitation_id);c:=vendor_private.require_actor('vendor.invitations.read',true);
 if p_action is null or p_action not in ('VIEW','DOWNLOAD') then raise exception 'Invalid action' using errcode='22023';end if;
 select dv.* into v from public.rfps f join public.rfp_published_documents pd on pd.package_id=f.published_package_id join public.document_versions dv on dv.id=pd.version_id where f.id=i.rfp_id and pd.document_id=p_document_id and pd.version_id=p_version_id and pd.organization_id=c.organization_id;
 if v.id is null then raise exception 'Published attachment unavailable' using errcode='42501';end if;
 insert into public.document_access_logs(organization_id,document_id,version_id,vendor_contact_id,action) values(c.organization_id,v.document_id,v.id,c.id,p_action);return to_jsonb(v)-'reservation_id'-'uploaded_by';end $$;
do $$ declare t text;r record;begin
 foreach t in array array['vendors','vendor_contacts','vendor_contact_invitations','vendor_invitations','vendor_events','rfp_published_packages','rfp_published_documents'] loop execute format('alter table public.%I enable row level security',t);execute format('revoke all on public.%I from public,anon,authenticated',t);end loop;
 for r in select p.oid::regprocedure signature,p.proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and (p.proname like 'vendor_%' or p.proname='document_validate_upload') loop execute format('revoke all on function %s from public,anon,authenticated',r.signature);execute format('grant execute on function %s to %I',r.signature,case when r.proname='document_validate_upload' then 'service_role' else 'authenticated' end);end loop;
end $$;
-- Recovery proof is issued by the server after verifying provider OTP/PKCE.
-- The browser cannot mint a grant or read its digest; a verified session alone
-- cannot reset a password without the separately issued random nonce.
create table public.vendor_recovery_grants (
 id uuid primary key default gen_random_uuid(),organization_id uuid not null,vendor_contact_id uuid not null,auth_id uuid not null references auth.users(id),session_id uuid not null,digest text not null unique check(digest ~ '^[a-f0-9]{64}$'),expires_at timestamptz not null,consumed_at timestamptz,revoked_at timestamptz,created_at timestamptz not null default now(),
 unique(auth_id,session_id),foreign key(organization_id,vendor_contact_id) references public.vendor_contacts(organization_id,id)
);
alter table public.vendor_recovery_grants enable row level security;
revoke all on public.vendor_recovery_grants from public,anon,authenticated;
create index vendor_recovery_contact_idx on public.vendor_recovery_grants(organization_id,vendor_contact_id,session_id);
create function public.vendor_recovery_issue(p_auth_id uuid,p_session_id uuid,p_digest text,p_expires_at timestamptz) returns void language plpgsql security definer set search_path='' as $$ declare c public.vendor_contacts;begin
 if coalesce(auth.role(),'')<>'service_role' then raise exception 'Service role required' using errcode='42501';end if;
 if p_auth_id is null or p_session_id is null or p_digest is null or p_digest !~ '^[a-f0-9]{64}$' or p_expires_at is null or p_expires_at<=now() or p_expires_at>now()+interval '1 hour' then raise exception 'Invalid recovery grant' using errcode='22023';end if;
 select vc.* into c from public.vendor_contacts vc join public.vendors v on v.id=vc.vendor_id and v.organization_id=vc.organization_id join public.organizations o on o.id=vc.organization_id join auth.users au on au.id=vc.supabase_auth_id and lower(au.email)=vc.email where vc.supabase_auth_id=p_auth_id and vc.status='ACTIVE' and v.status in ('INVITED','ACTIVE') and v.deleted_at is null and o.status='ACTIVE' and o.deleted_at is null and not exists(select 1 from public.users u where u.supabase_auth_id=p_auth_id) and exists(select 1 from public.role_permissions rp join public.permissions p on p.id=rp.permission_id where rp.organization_id=vc.organization_id and rp.role_id=vc.role_id and p.code='vendor.portal') for update of vc;
 if c.id is null then raise exception 'Recovery unavailable' using errcode='42501';end if;
 if exists(select 1 from public.vendor_recovery_grants where auth_id=p_auth_id and session_id=p_session_id) then raise exception 'Recovery proof already used' using errcode='42501';end if;
 insert into public.vendor_recovery_grants(organization_id,vendor_contact_id,auth_id,session_id,digest,expires_at) values(c.organization_id,c.id,p_auth_id,p_session_id,p_digest,p_expires_at);
end $$;
create function public.vendor_recovery_consume(p_digest text) returns void language plpgsql security definer set search_path='' as $$ declare c public.vendor_contacts;r public.vendor_recovery_grants;sid text;begin
 c:=vendor_private.require_actor();sid:=auth.jwt()->>'session_id';
 if p_digest is null or p_digest !~ '^[a-f0-9]{64}$' or sid is null then raise exception 'Recovery unavailable' using errcode='42501';end if;
 select * into r from public.vendor_recovery_grants where digest=p_digest and organization_id=c.organization_id and vendor_contact_id=c.id and auth_id=auth.uid() and session_id::text=sid and expires_at>now() and consumed_at is null and revoked_at is null for update;
 if r.id is null then raise exception 'Recovery unavailable' using errcode='42501';end if;
 update public.vendor_recovery_grants set consumed_at=now() where id=r.id;
 perform vendor_private.event(c.organization_id,c.vendor_id,null,c.id,'RECOVERY_CONSUMED','Verified recovery grant consumed');
end $$;
revoke all on function public.vendor_recovery_issue(uuid,uuid,text,timestamptz),public.vendor_recovery_consume(text) from public,anon,authenticated;
grant execute on function public.vendor_recovery_issue(uuid,uuid,text,timestamptz) to service_role;
grant execute on function public.vendor_recovery_consume(text) to authenticated;
revoke all on all functions in schema vendor_private from public,anon,authenticated,service_role;
revoke all on all sequences in schema vendor_private from public,anon,authenticated,service_role;
revoke all on function procurement_private.document_allowed(text,uuid,text),procurement_private.document_allowed_r4(text,uuid,text) from public,anon,authenticated;
commit;
