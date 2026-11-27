-- Release 2: identity infrastructure only. Apply with Supabase CLI as database owner.
begin;
create schema if not exists identity_private;
revoke all on schema identity_private from public, anon, authenticated;
create type public.user_status as enum ('INVITED','ACTIVE','SUSPENDED','DISABLED');
create type public.organization_status as enum ('ACTIVE','INACTIVE');
create type public.department_status as enum ('ACTIVE','INACTIVE');
create type public.audit_event_category as enum ('AUTHENTICATION','AUTHORIZATION','SYSTEM');
create type public.audit_entity_type as enum ('USER','ROLE','ORGANIZATION');
create type public.security_event_type as enum ('LOGIN','LOGOUT','PASSWORD_RESET','ACCESS_DENIED');
-- Internal sequence access is restricted; callers receive only the formatted code.
create sequence identity_private.user_code_sequence;
revoke all on sequence identity_private.user_code_sequence from public,anon,authenticated;
create function identity_private.next_user_code() returns text language sql volatile security definer set search_path = '' as $$
 select 'USR-' || extract(year from current_timestamp)::text || '-' || lpad(n::text,greatest(5,length(n::text)),'0')
 from (select nextval('identity_private.user_code_sequence'::regclass) as n) generated
$$;
create table public.organizations (
 id uuid primary key default gen_random_uuid(), code varchar(50) not null unique,
 name varchar(255) not null check(length(trim(name)) > 0), legal_name varchar(255), domain varchar(255),
 status public.organization_status not null default 'ACTIVE', created_at timestamptz not null default now(), updated_at timestamptz not null default now(), created_by uuid, updated_by uuid, deleted_at timestamptz
);
create table public.departments (
 id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id), code varchar(50) not null,
 name varchar(255) not null, description text, department_head_id uuid, status public.department_status not null default 'ACTIVE',
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(), created_by uuid, updated_by uuid, deleted_at timestamptz,
 unique(organization_id,id), unique(organization_id,code)
);
create table public.users (
 id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id),
 code varchar(50) not null default identity_private.next_user_code(), supabase_auth_id uuid not null unique references auth.users(id),
 department_id uuid, email varchar(255) not null unique check(email=lower(trim(email))), first_name varchar(100) not null check(length(trim(first_name))>0), last_name varchar(100) not null check(length(trim(last_name))>0),
 phone_number varchar(50), job_title varchar(255), status public.user_status not null default 'INVITED', last_login_at timestamptz,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(), created_by uuid, updated_by uuid, deleted_at timestamptz,
 unique(organization_id,id), unique(organization_id,code), foreign key(organization_id,department_id) references public.departments(organization_id,id)
);
alter table public.departments add foreign key(organization_id,department_head_id) references public.users(organization_id,id);
alter table public.departments add foreign key(organization_id,created_by) references public.users(organization_id,id);
alter table public.departments add foreign key(organization_id,updated_by) references public.users(organization_id,id);
alter table public.users add foreign key(organization_id,created_by) references public.users(organization_id,id);
alter table public.users add foreign key(organization_id,updated_by) references public.users(organization_id,id);
alter table public.organizations add foreign key(id,created_by) references public.users(organization_id,id);
alter table public.organizations add foreign key(id,updated_by) references public.users(organization_id,id);
create table public.roles (
 id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id), code varchar(50) not null,
 name varchar(100) not null check(length(trim(name))>0), description text, is_system_role boolean not null default false,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique(organization_id,id), unique(organization_id,code)
);
create table public.permissions (
 id uuid primary key default gen_random_uuid(), code varchar(100) not null unique, name varchar(255) not null, description text, module varchar(100) not null,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.user_roles (
 id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id), user_id uuid not null, role_id uuid not null,
 assigned_at timestamptz not null default now(), assigned_by uuid, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 unique(user_id,role_id), foreign key(organization_id,user_id) references public.users(organization_id,id), foreign key(organization_id,role_id) references public.roles(organization_id,id), foreign key(organization_id,assigned_by) references public.users(organization_id,id)
);
create table public.role_permissions (
 id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id), role_id uuid not null, permission_id uuid not null references public.permissions(id),
 granted_at timestamptz not null default now(), created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 unique(role_id,permission_id), foreign key(organization_id,role_id) references public.roles(organization_id,id)
);
create table public.audit_logs (
 id uuid primary key default gen_random_uuid(), code varchar(50) not null default ('AUD-' || replace(gen_random_uuid()::text,'-','')),
 organization_id uuid not null references public.organizations(id), event_category public.audit_event_category not null,
 event_type varchar(255) not null, entity_type public.audit_entity_type not null, entity_id uuid not null, actor_user_id uuid not null,
 action_description text, old_value jsonb, new_value jsonb, event_timestamp timestamptz not null default now(), created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 foreign key(organization_id,actor_user_id) references public.users(organization_id,id)
);
create table public.security_events (
 id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id), event_type public.security_event_type not null,
 user_id uuid not null, event_details jsonb not null default '{}', severity text not null default 'INFO', occurred_at timestamptz not null default now(), created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 foreign key(organization_id,user_id) references public.users(organization_id,id)
);
create index users_organization_status_idx on public.users(organization_id,status);
create index users_department_idx on public.users(department_id);
create index user_roles_role_idx on public.user_roles(role_id,user_id);
create index role_permissions_permission_idx on public.role_permissions(permission_id,role_id);
create index departments_head_idx on public.departments(department_head_id);
create index audit_logs_scope_time_idx on public.audit_logs(organization_id,event_timestamp desc);
create index audit_logs_entity_idx on public.audit_logs(entity_type,entity_id);
create index security_events_scope_time_idx on public.security_events(organization_id,occurred_at desc);
create index security_events_user_idx on public.security_events(user_id);

create function identity_private.actor() returns public.users language sql stable security definer set search_path = '' as $$
 select u from public.users u join public.organizations o on o.id=u.organization_id
 where u.supabase_auth_id=(select auth.uid()) and u.status='ACTIVE' and u.deleted_at is null and o.status='ACTIVE' and o.deleted_at is null
 and not exists(select 1 from public.user_roles ur join public.roles r on r.id=ur.role_id where ur.user_id=u.id and r.code='VENDOR' and r.is_system_role)
$$;
create function identity_private.has_permission(p_code text) returns boolean language sql stable security definer set search_path = '' as $$
 select exists(select 1 from identity_private.actor() a join public.user_roles ur on ur.user_id=a.id join public.role_permissions rp on rp.role_id=ur.role_id join public.permissions p on p.id=rp.permission_id where p.code=p_code)
$$;
create function identity_private.require_permission(p_code text) returns public.users language plpgsql security definer set search_path = '' as $$
 declare a public.users;
 begin a:=identity_private.actor(); if a.id is null or not identity_private.has_permission(p_code) then raise exception 'Identity access denied' using errcode='42501'; end if; return a; end $$;
create function identity_private.user_json(p_id uuid) returns jsonb language sql stable security definer set search_path = '' as $$
 select jsonb_build_object('id',u.id,'code',u.code,'organization_id',u.organization_id,'email',u.email,'first_name',u.first_name,'last_name',u.last_name,'status',u.status,
 'roles',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'code',r.code,'name',r.name,'is_system_role',r.is_system_role) order by r.code) from public.user_roles ur join public.roles r on r.id=ur.role_id where ur.user_id=u.id),'[]'::jsonb)) from public.users u where u.id=p_id
$$;
create function identity_private.role_json(p_id uuid) returns jsonb language sql stable security definer set search_path = '' as $$
 select jsonb_build_object('id',r.id,'code',r.code,'name',r.name,'description',r.description,'is_system_role',r.is_system_role,'permissions',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'code',p.code,'name',p.name,'module',p.module) order by p.code) from public.role_permissions rp join public.permissions p on p.id=rp.permission_id where rp.role_id=r.id),'[]'::jsonb)) from public.roles r where r.id=p_id
$$;
create function identity_private.audit(p_org uuid,p_actor uuid,p_type text,p_entity public.audit_entity_type,p_id uuid,p_old jsonb,p_new jsonb) returns void language sql security definer set search_path = '' as $$
 insert into public.audit_logs(organization_id,actor_user_id,event_category,event_type,entity_type,entity_id,old_value,new_value) values(p_org,p_actor,'AUTHORIZATION',p_type,p_entity,p_id,p_old,p_new)
$$;
create function identity_private.immutable() returns trigger language plpgsql set search_path = '' as $$ begin raise exception 'Immutable record' using errcode='42501'; end $$;
create trigger audit_logs_immutable before update or delete or truncate on public.audit_logs for each statement execute function identity_private.immutable();
create trigger security_events_immutable before update or delete or truncate on public.security_events for each statement execute function identity_private.immutable();
create function identity_private.protect_system_role() returns trigger language plpgsql set search_path = '' as $$ begin
 if old.is_system_role then raise exception 'System role is immutable' using errcode='42501'; end if;
 if tg_op='DELETE' then return old; end if;
 if new.is_system_role is distinct from old.is_system_role or new.organization_id<>old.organization_id or new.code<>old.code then raise exception 'Role identity is immutable' using errcode='42501'; end if;
 return new; end $$;
create trigger roles_system_immutable before update or delete on public.roles for each row execute function identity_private.protect_system_role();
create function identity_private.protect_system_grants() returns trigger language plpgsql set search_path = '' as $$ begin
 if tg_op='INSERT' then
  if exists(select 1 from public.roles r where r.id=new.role_id and r.is_system_role and exists(select 1 from public.users u where u.organization_id=r.organization_id)) then raise exception 'System grants are immutable' using errcode='42501'; end if;
  return new;
 end if;
 if exists(select 1 from public.roles where id=old.role_id and is_system_role) then raise exception 'System grants are immutable' using errcode='42501'; end if;
 if tg_op='DELETE' then return old; end if; return new; end $$;
create trigger role_permissions_system_immutable before insert or update or delete on public.role_permissions for each row execute function identity_private.protect_system_grants();

create function public.identity_context() returns jsonb language plpgsql stable security definer set search_path = '' as $$
 declare a public.users; result jsonb;
 begin a:=identity_private.actor(); if a.id is null then return null; end if;
 select jsonb_build_object('user',identity_private.user_json(a.id),'permissions',coalesce(jsonb_agg(p.code order by p.code),'[]'::jsonb)) into result from (select distinct p.code from public.user_roles ur join public.role_permissions rp on rp.role_id=ur.role_id join public.permissions p on p.id=rp.permission_id where ur.user_id=a.id) p; return result; end $$;
create function public.identity_list_users(p_page integer default 1,p_page_size integer default 25,p_search text default '',p_status text default null) returns jsonb language plpgsql stable security definer set search_path = '' as $$
 declare a public.users; result jsonb;
 begin a:=identity_private.require_permission('identity.users.read'); if p_page is null or p_page<1 or p_page_size is null or p_page_size<1 or p_page_size>100 or length(coalesce(p_search,''))>255 or (p_status is not null and p_status not in ('INVITED','ACTIVE','SUSPENDED','DISABLED')) then raise exception 'Invalid list input' using errcode='22023'; end if;
 with filtered as(select u.id,u.email from public.users u where u.organization_id=a.organization_id and u.deleted_at is null and (p_status is null or u.status::text=p_status) and (coalesce(p_search,'')='' or strpos(lower(u.id::text||' '||u.code||' '||u.email||' '||u.first_name||' '||u.last_name),lower(p_search))>0)), paged as(select * from filtered order by email,id limit p_page_size offset (p_page::bigint-1)*p_page_size)
 select jsonb_build_object('items',coalesce((select jsonb_agg(identity_private.user_json(id) order by email,id) from paged),'[]'::jsonb),'total',(select count(*) from filtered)) into result; return result; end $$;
create function public.identity_list_roles() returns jsonb language plpgsql stable security definer set search_path = '' as $$ declare a public.users; result jsonb; begin a:=identity_private.require_permission('identity.roles.read'); select coalesce(jsonb_agg(identity_private.role_json(id) order by code),'[]'::jsonb) into result from public.roles where organization_id=a.organization_id; return result; end $$;
create function public.identity_list_permissions() returns jsonb language plpgsql stable security definer set search_path = '' as $$ declare a public.users; result jsonb; begin a:=identity_private.require_permission('identity.roles.read'); select coalesce(jsonb_agg(jsonb_build_object('id',id,'code',code,'name',name,'module',module) order by code),'[]'::jsonb) into result from public.permissions; return result; end $$;

-- Serialize identity mutations per organization. Role edits and user edits share the lock,
-- so revocation and administrator availability checks cannot race each other.
create function identity_private.lock_actor(p_permission text) returns public.users language plpgsql security definer set search_path = '' as $$ declare a public.users; begin
 a:=identity_private.require_permission(p_permission); perform 1 from public.organizations where id=a.organization_id for update;
 a:=identity_private.require_permission(p_permission); return a; end $$;
create function identity_private.check_roles(p_actor uuid,p_org uuid,p_ids uuid[]) returns void language plpgsql security definer set search_path = '' as $$ begin
 if p_ids is null or cardinality(p_ids)=0 or array_position(p_ids,null) is not null or cardinality(p_ids)<>(select count(distinct x) from unnest(p_ids) x) or exists(select 1 from unnest(p_ids) x where not exists(select 1 from public.roles r where r.id=x and r.organization_id=p_org and not (r.is_system_role and r.code='VENDOR'))) then raise exception 'Invalid internal roles' using errcode='22023'; end if;
 if exists(select 1 from public.role_permissions rp where rp.role_id=any(p_ids) and not exists(select 1 from public.user_roles ur join public.role_permissions own on own.role_id=ur.role_id where ur.user_id=p_actor and own.permission_id=rp.permission_id)) then raise exception 'Cannot grant permissions exceeding own permissions' using errcode='42501'; end if; end $$;
create function identity_private.check_permissions(p_actor uuid,p_ids uuid[]) returns void language plpgsql security definer set search_path = '' as $$ begin
 if p_ids is null or array_position(p_ids,null) is not null or cardinality(p_ids)<>(select count(distinct x) from unnest(p_ids) x) or exists(select 1 from unnest(p_ids) x where not exists(select 1 from public.permissions p where p.id=x)) then raise exception 'Invalid permissions' using errcode='22023'; end if;
 if exists(select 1 from unnest(p_ids) x where not exists(select 1 from public.user_roles ur join public.role_permissions rp on rp.role_id=ur.role_id where ur.user_id=p_actor and rp.permission_id=x)) then raise exception 'Cannot grant permissions exceeding own permissions' using errcode='42501'; end if; end $$;
create function identity_private.check_admin(p_org uuid) returns void language plpgsql security definer set search_path = '' as $$ begin
 if not exists(select 1 from public.users u where u.organization_id=p_org and u.status='ACTIVE' and u.deleted_at is null and not exists(select 1 from public.user_roles ur join public.roles r on r.id=ur.role_id where ur.user_id=u.id and r.is_system_role and r.code='VENDOR') and (select count(distinct p.code) from public.user_roles ur join public.role_permissions rp on rp.role_id=ur.role_id join public.permissions p on p.id=rp.permission_id where ur.user_id=u.id and p.code in ('identity.users.read','identity.users.manage','identity.roles.read','identity.roles.manage','identity.organization.read'))=5) then raise exception 'An active identity administrator must remain' using errcode='42501'; end if; end $$;
create function public.identity_create_user(p_auth_id uuid,p_email text,p_first_name text,p_last_name text,p_role_ids uuid[],p_status text) returns jsonb language plpgsql security definer set search_path = '' as $$
 declare a public.users; target uuid; result jsonb; begin a:=identity_private.lock_actor('identity.users.manage');
 if p_status is null or p_status not in ('ACTIVE','INVITED') or not exists(select 1 from auth.users where id=p_auth_id and lower(email)=lower(trim(p_email))) then raise exception 'Invalid provider identity or status' using errcode='22023'; end if;
 perform identity_private.check_roles(a.id,a.organization_id,p_role_ids);
 insert into public.users(organization_id,supabase_auth_id,email,first_name,last_name,status,created_by,updated_by) values(a.organization_id,p_auth_id,lower(trim(p_email)),trim(p_first_name),trim(p_last_name),p_status::public.user_status,a.id,a.id) returning id into target;
 insert into public.user_roles(organization_id,user_id,role_id,assigned_by) select a.organization_id,target,x,a.id from unnest(p_role_ids) x;
 result:=identity_private.user_json(target); perform identity_private.audit(a.organization_id,a.id,'CREATE','USER',target,null,result); return result; end $$;
create function public.identity_update_user(p_user_id uuid,p_first_name text,p_last_name text,p_role_ids uuid[],p_status text) returns jsonb language plpgsql security definer set search_path = '' as $$
 declare a public.users; before_value jsonb; result jsonb; begin a:=identity_private.lock_actor('identity.users.manage');
 before_value:=identity_private.user_json(p_user_id);
 if not exists(select 1 from public.users where id=p_user_id and organization_id=a.organization_id and deleted_at is null) then raise exception 'User unavailable' using errcode='42501'; end if;
 if p_status is null or p_status not in ('ACTIVE','SUSPENDED','DISABLED') then raise exception 'Invalid status' using errcode='22023'; end if;
 perform identity_private.check_roles(a.id,a.organization_id,p_role_ids);
 if p_user_id=a.id and (p_status<>a.status::text or (select array_agg(x order by x) from unnest(p_role_ids) x) is distinct from (select array_agg(role_id order by role_id) from public.user_roles where user_id=a.id)) then raise exception 'Cannot change own status or roles' using errcode='42501'; end if;
 update public.users set first_name=trim(p_first_name),last_name=trim(p_last_name),status=p_status::public.user_status,updated_at=now(),updated_by=a.id where id=p_user_id;
 delete from public.user_roles where user_id=p_user_id;
 insert into public.user_roles(organization_id,user_id,role_id,assigned_by) select a.organization_id,p_user_id,x,a.id from unnest(p_role_ids) x;
 perform identity_private.check_admin(a.organization_id); result:=identity_private.user_json(p_user_id); perform identity_private.audit(a.organization_id,a.id,'UPDATE','USER',p_user_id,before_value,result); return result; end $$;
create function public.identity_disable_user(p_user_id uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
 declare a public.users; target public.users; target_roles uuid[]; begin
 a:=identity_private.lock_actor('identity.users.manage');
 select * into target from public.users where id=p_user_id and organization_id=a.organization_id and deleted_at is null for update;
 if target.id is null then raise exception 'User unavailable' using errcode='42501'; end if;
 select array_agg(role_id order by role_id) into target_roles from public.user_roles where user_id=target.id;
 return public.identity_update_user(target.id,target.first_name,target.last_name,target_roles,'DISABLED');
 end $$;
create function public.identity_create_role(p_code text,p_name text,p_description text,p_permission_ids uuid[]) returns jsonb language plpgsql security definer set search_path = '' as $$
 declare a public.users; target uuid; result jsonb; begin a:=identity_private.lock_actor('identity.roles.manage');
 if p_code is null or p_code !~ '^[A-Z][A-Z0-9_]{1,49}$' or p_code in ('PROCUREMENT_MANAGER','DEPARTMENT_HEAD','FINANCE_APPROVER','VENDOR') then raise exception 'Invalid role code' using errcode='22023'; end if;
 perform identity_private.check_permissions(a.id,p_permission_ids);
 insert into public.roles(organization_id,code,name,description) values(a.organization_id,p_code,trim(p_name),p_description) returning id into target;
 insert into public.role_permissions(organization_id,role_id,permission_id) select a.organization_id,target,x from unnest(p_permission_ids) x;
 result:=identity_private.role_json(target); perform identity_private.audit(a.organization_id,a.id,'CREATE','ROLE',target,null,result); return result; end $$;
create function public.identity_update_role(p_role_id uuid,p_name text,p_description text,p_permission_ids uuid[]) returns jsonb language plpgsql security definer set search_path = '' as $$
 declare a public.users; before_value jsonb; result jsonb; begin a:=identity_private.lock_actor('identity.roles.manage');
 if not exists(select 1 from public.roles where id=p_role_id and organization_id=a.organization_id and not is_system_role) then raise exception 'Role unavailable or immutable' using errcode='42501'; end if;
 perform identity_private.check_permissions(a.id,p_permission_ids); before_value:=identity_private.role_json(p_role_id);
 update public.roles set name=trim(p_name),description=p_description,updated_at=now() where id=p_role_id;
 delete from public.role_permissions where role_id=p_role_id;
 insert into public.role_permissions(organization_id,role_id,permission_id) select a.organization_id,p_role_id,x from unnest(p_permission_ids) x;
 perform identity_private.check_admin(a.organization_id); result:=identity_private.role_json(p_role_id); perform identity_private.audit(a.organization_id,a.id,'UPDATE','ROLE',p_role_id,before_value,result); return result; end $$;
create function public.identity_record_event(p_event_type text,p_details jsonb) returns void language plpgsql security definer set search_path = '' as $$
 declare a public.users; safe_details jsonb; begin a:=identity_private.actor(); if a.id is null then raise exception 'Identity access denied' using errcode='42501'; end if;
 if p_event_type is null or p_event_type not in ('LOGIN','LOGOUT','PASSWORD_RESET','ACCESS_DENIED') then raise exception 'Invalid event type' using errcode='22023'; end if;
 -- Allowlist primitive diagnostic fields; never persist arbitrary nested payloads or credentials.
 select coalesce(jsonb_object_agg(key,left(value #>> '{}',128)),'{}'::jsonb) into safe_details from jsonb_each(case when jsonb_typeof(p_details)='object' then p_details else '{}'::jsonb end) where key in ('reason_code','route') and jsonb_typeof(value)='string' and (value #>> '{}') ~ '^[A-Za-z0-9_./:-]{1,128}$';
 insert into public.security_events(organization_id,user_id,event_type,event_details) values(a.organization_id,a.id,p_event_type::public.security_event_type,safe_details);
 perform identity_private.audit(a.organization_id,a.id,p_event_type,'USER',a.id,null,safe_details); end $$;

insert into public.permissions(code,name,module) values
 ('identity.users.read','Read users','identity'),('identity.users.manage','Manage users','identity'),('identity.roles.read','Read roles','identity'),('identity.roles.manage','Manage roles','identity'),('identity.organization.read','Read organization','identity');
create function public.identity_bootstrap_admin(p_auth_id uuid,p_email text,p_first_name text,p_last_name text,p_organization_name text) returns jsonb language plpgsql security definer set search_path = '' as $$
 declare org uuid; target uuid; pm uuid; result jsonb; begin
 if coalesce(auth.role(),'')<>'service_role' then raise exception 'Service role required' using errcode='42501'; end if;
 perform pg_catalog.pg_advisory_xact_lock(703281902);
 if exists(select 1 from public.organizations) or exists(select 1 from public.users) then raise exception 'Installation already bootstrapped' using errcode='42501'; end if;
 if not exists(select 1 from auth.users where id=p_auth_id and lower(email)=lower(trim(p_email))) then raise exception 'Invalid provider identity' using errcode='22023'; end if;
 insert into public.organizations(code,name) values('ORG-'||extract(year from now())::text||'-00001',trim(p_organization_name)) returning id into org;
 insert into public.roles(organization_id,code,name,is_system_role) values(org,'PROCUREMENT_MANAGER','Procurement Manager',true),(org,'DEPARTMENT_HEAD','Department Head',true),(org,'FINANCE_APPROVER','Finance Approver',true),(org,'VENDOR','Vendor',true);
 select id into pm from public.roles where organization_id=org and code='PROCUREMENT_MANAGER';
 insert into public.role_permissions(organization_id,role_id,permission_id) select org,pm,id from public.permissions;
 insert into public.users(organization_id,supabase_auth_id,email,first_name,last_name,status) values(org,p_auth_id,lower(trim(p_email)),trim(p_first_name),trim(p_last_name),'ACTIVE') returning id into target;
 insert into public.user_roles(organization_id,user_id,role_id,assigned_by) values(org,target,pm,target);
 update public.organizations set created_by=target,updated_by=target where id=org;
 update public.users set created_by=target,updated_by=target where id=target;
 result:=identity_private.user_json(target); perform identity_private.audit(org,target,'BOOTSTRAP','ORGANIZATION',org,null,jsonb_build_object('administrator',result)); return result; end $$;

-- Read policies are defense in depth. All direct DML is denied even when RLS would
-- otherwise allow it: only narrow, audited RPCs can mutate identity tables.
do $$ declare t text; begin foreach t in array array['organizations','departments','users','roles','permissions','user_roles','role_permissions','audit_logs','security_events'] loop
 execute format('alter table public.%I enable row level security',t);
 execute format('revoke all on public.%I from public, anon, authenticated',t);
 execute format('grant select on public.%I to authenticated',t);
 execute format('create policy deny_insert on public.%I for insert to authenticated with check(false)',t);
 execute format('create policy deny_update on public.%I for update to authenticated using(false) with check(false)',t);
 execute format('create policy deny_delete on public.%I for delete to authenticated using(false)',t);
 end loop; end $$;
create policy organization_read on public.organizations for select to authenticated using(id=(select (identity_private.actor()).organization_id) and identity_private.has_permission('identity.organization.read'));
create policy department_read on public.departments for select to authenticated using(organization_id=(select (identity_private.actor()).organization_id) and identity_private.has_permission('identity.organization.read'));
create policy users_read on public.users for select to authenticated using(organization_id=(select (identity_private.actor()).organization_id) and (id=(select (identity_private.actor()).id) or identity_private.has_permission('identity.users.read')));
create policy roles_read on public.roles for select to authenticated using(organization_id=(select (identity_private.actor()).organization_id) and identity_private.has_permission('identity.roles.read'));
create policy permissions_read on public.permissions for select to authenticated using(identity_private.has_permission('identity.roles.read'));
create policy user_roles_read on public.user_roles for select to authenticated using(organization_id=(select (identity_private.actor()).organization_id) and (user_id=(select (identity_private.actor()).id) or identity_private.has_permission('identity.users.read')));
create policy role_permissions_read on public.role_permissions for select to authenticated using(organization_id=(select (identity_private.actor()).organization_id) and identity_private.has_permission('identity.roles.read'));
-- Audit/security streams deliberately have no SELECT grant or policies for clients.
revoke select on public.audit_logs,public.security_events from authenticated;
revoke all on all functions in schema identity_private from public,anon,authenticated;
grant usage on schema identity_private to authenticated;
grant execute on function identity_private.actor(),identity_private.has_permission(text) to authenticated;
-- Every public entry point is explicitly allowlisted; bootstrap is isolated.
revoke all on function public.identity_context(),public.identity_list_users(integer,integer,text,text),public.identity_list_roles(),public.identity_list_permissions(),public.identity_create_user(uuid,text,text,text,uuid[],text),public.identity_update_user(uuid,text,text,uuid[],text),public.identity_create_role(text,text,text,uuid[]),public.identity_update_role(uuid,text,text,uuid[]),public.identity_record_event(text,jsonb),public.identity_bootstrap_admin(uuid,text,text,text,text) from public,anon,authenticated;
grant execute on function public.identity_context(),public.identity_list_users(integer,integer,text,text),public.identity_list_roles(),public.identity_list_permissions(),public.identity_create_user(uuid,text,text,text,uuid[],text),public.identity_update_user(uuid,text,text,uuid[],text),public.identity_create_role(text,text,text,uuid[]),public.identity_update_role(uuid,text,text,uuid[]),public.identity_record_event(text,jsonb) to authenticated;
grant execute on function public.identity_bootstrap_admin(uuid,text,text,text,text) to service_role;
revoke all on function public.identity_disable_user(uuid) from public,anon,authenticated;
grant execute on function public.identity_disable_user(uuid) to authenticated;
commit;
