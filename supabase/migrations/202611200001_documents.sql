-- Release 3. Enum addition commits separately because PostgreSQL cannot use a new
-- enum label in the transaction that adds it. All document objects follow atomically.
begin;
alter type public.audit_entity_type add value if not exists 'DOCUMENT';
commit;
begin;
create schema document_private;
revoke all on schema document_private from public,anon,authenticated;
create sequence document_private.document_code_sequence;
create table public.documents (
 id uuid primary key, organization_id uuid not null references public.organizations(id),
 code text not null default ('DOC-'||extract(year from now())::text||'-'||lpad(nextval('document_private.document_code_sequence')::text,8,'0')),
 entity_type text not null default 'WORKSPACE' check(entity_type='WORKSPACE'), entity_id uuid not null,
 document_type text not null default 'GENERAL_ATTACHMENT' check(document_type='GENERAL_ATTACHMENT'),
 file_name text not null, file_extension text not null, mime_type text not null,
 storage_bucket text not null check(storage_bucket='attachments'), storage_path text not null unique,
 file_size_bytes bigint not null check(file_size_bytes between 1 and 52428800), version_number integer not null check(version_number>0),
 uploaded_by uuid not null, uploaded_at timestamptz not null default now(), created_at timestamptz not null default now(),updated_at timestamptz not null default now(),deleted_at timestamptz,
 unique(organization_id,id),unique(organization_id,code),check(entity_id=organization_id),
 foreign key(organization_id,uploaded_by) references public.users(organization_id,id)
);
create table public.document_upload_reservations (
 id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id), document_id uuid not null,
 is_new boolean not null, uploaded_by uuid not null, file_name text not null,file_extension text not null,mime_type text not null,
 file_size_bytes bigint not null check(file_size_bytes between 1 and 52428800),storage_bucket text not null default 'attachments' check(storage_bucket='attachments'),storage_path text not null unique,
 status text not null default 'PENDING' check(status in ('PENDING','VALIDATED','COMPLETED','CANCELLED')),sha256 text check(sha256 ~ '^[a-f0-9]{64}$'),
 expires_at timestamptz not null default (now()+interval '1 hour'),created_at timestamptz not null default now(),completed_version_id uuid,
 unique(organization_id,id),foreign key(organization_id,uploaded_by) references public.users(organization_id,id)
);
create table public.document_versions (
 id uuid primary key default gen_random_uuid(), organization_id uuid not null,document_id uuid not null, reservation_id uuid not null unique,
 version_number integer not null check(version_number>0),file_name text not null,file_extension text not null,mime_type text not null,file_size_bytes bigint not null check(file_size_bytes between 1 and 52428800),
 storage_bucket text not null check(storage_bucket='attachments'),storage_path text not null unique,sha256 text not null check(sha256 ~ '^[a-f0-9]{64}$'),uploaded_by uuid not null,uploaded_at timestamptz not null default now(),created_at timestamptz not null default now(),
 unique(organization_id,id),unique(document_id,version_number),
 foreign key(organization_id,document_id) references public.documents(organization_id,id),
 foreign key(organization_id,reservation_id) references public.document_upload_reservations(organization_id,id),
 foreign key(organization_id,uploaded_by) references public.users(organization_id,id)
);
alter table public.document_upload_reservations add foreign key(organization_id,completed_version_id) references public.document_versions(organization_id,id);
create table public.document_access_logs (
 id uuid primary key default gen_random_uuid(),organization_id uuid not null,document_id uuid not null,version_id uuid not null,user_id uuid not null,
 action text not null check(action in ('VIEW','DOWNLOAD')),accessed_at timestamptz not null default now(),
 foreign key(organization_id,document_id) references public.documents(organization_id,id),foreign key(organization_id,version_id) references public.document_versions(organization_id,id),foreign key(organization_id,user_id) references public.users(organization_id,id)
);
create index documents_library_idx on public.documents(organization_id,uploaded_at desc,id) where deleted_at is null;
create index documents_uploader_idx on public.documents(uploaded_by);
create index reservations_owner_idx on public.document_upload_reservations(uploaded_by,expires_at);
create index reservations_document_idx on public.document_upload_reservations(document_id);
create index reservations_cleanup_idx on public.document_upload_reservations(status,expires_at);
create index versions_document_idx on public.document_versions(organization_id,document_id,version_number desc);
create index versions_uploader_idx on public.document_versions(uploaded_by);
create index access_document_idx on public.document_access_logs(organization_id,document_id,accessed_at);
create index access_version_idx on public.document_access_logs(version_id);
create index access_user_idx on public.document_access_logs(user_id);
create trigger document_versions_immutable before update or delete or truncate on public.document_versions for each statement execute function identity_private.immutable();
create trigger document_access_immutable before update or delete or truncate on public.document_access_logs for each statement execute function identity_private.immutable();
-- Applied identity migration intentionally protects system grants. This owner-only
-- migration narrowly suspends that trigger while adding the approved PM defaults.
insert into public.permissions(code,name,module) values ('documents.read','Read documents','documents'),('documents.upload','Upload documents','documents'),('documents.download','Download documents','documents'),('documents.version','Upload document versions','documents');
alter table public.role_permissions disable trigger role_permissions_system_immutable;
insert into public.role_permissions(organization_id,role_id,permission_id) select r.organization_id,r.id,p.id from public.roles r cross join public.permissions p where r.is_system_role and r.code='PROCUREMENT_MANAGER' and p.module='documents';
alter table public.role_permissions enable trigger role_permissions_system_immutable;
create function document_private.document_json(p_id uuid) returns jsonb language sql stable security definer set search_path='' as $$ select to_jsonb(d)-'deleted_at'-'storage_bucket'-'storage_path' from public.documents d where d.id=p_id $$;
create function document_private.reservation_json(p_id uuid) returns jsonb language sql stable security definer set search_path='' as $$ select jsonb_build_object('id',id,'document_id',document_id,'organization_id',organization_id,'storage_bucket',storage_bucket,'storage_path',storage_path,'file_name',file_name,'mime_type',mime_type,'file_size_bytes',file_size_bytes,'expires_at',expires_at,'status',status) from public.document_upload_reservations where id=p_id $$;
create function document_private.own_reservation(p_id uuid,p_lock boolean default false) returns public.document_upload_reservations language plpgsql security definer set search_path='' as $$
 declare a public.users;r public.document_upload_reservations;
 begin a:=identity_private.actor();
 if p_lock then select * into r from public.document_upload_reservations where id=p_id for update; else select * into r from public.document_upload_reservations where id=p_id; end if;
 if a.id is null or r.id is null or r.organization_id<>a.organization_id or r.uploaded_by<>a.id then raise exception 'Document access denied' using errcode='42501'; end if;
 perform identity_private.require_permission(case when r.is_new then 'documents.upload' else 'documents.version' end);
 if not r.is_new and not exists(select 1 from public.documents where id=r.document_id and organization_id=a.organization_id and deleted_at is null) then raise exception 'Document unavailable' using errcode='42501'; end if;
 return r; end $$;
create function public.document_list(p_page integer default 1,p_page_size integer default 25,p_search text default '') returns jsonb language plpgsql stable security definer set search_path='' as $$
 declare a public.users;result jsonb;
 begin a:=identity_private.require_permission('documents.read');
 if p_page is null or p_page<1 or p_page_size is null or p_page_size not between 1 and 100 or length(coalesce(p_search,''))>255 then raise exception 'Invalid pagination' using errcode='22023'; end if;
 with filtered as(select id,uploaded_at from public.documents where organization_id=a.organization_id and deleted_at is null and (coalesce(p_search,'')='' or strpos(lower(file_name||' '||code),lower(p_search))>0)),paged as(select * from filtered order by uploaded_at desc,id limit p_page_size offset (p_page::bigint-1)*p_page_size)
 select jsonb_build_object('items',coalesce((select jsonb_agg(document_private.document_json(id) order by uploaded_at desc,id) from paged),'[]'::jsonb),'total',(select count(*) from filtered)) into result; return result; end $$;
create function public.document_versions_list(p_document_id uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
 declare a public.users;result jsonb;
 begin a:=identity_private.require_permission('documents.read');
 if not exists(select 1 from public.documents where id=p_document_id and organization_id=a.organization_id and deleted_at is null) then raise exception 'Document unavailable' using errcode='42501'; end if;
 select coalesce(jsonb_agg(to_jsonb(v)-'storage_bucket'-'storage_path'-'reservation_id' order by version_number desc),'[]'::jsonb) into result from public.document_versions v where document_id=p_document_id and organization_id=a.organization_id;return result;end $$;
create function public.document_reserve_upload(p_file_name text,p_mime_type text,p_file_size_bytes bigint,p_document_id uuid default null) returns jsonb language plpgsql security definer set search_path='' as $$
 declare a public.users;ext text;r uuid:=gen_random_uuid();d uuid:=coalesce(p_document_id,gen_random_uuid());expected text;
 begin a:=identity_private.lock_actor(case when p_document_id is null then 'documents.upload' else 'documents.version' end);
 if p_file_name is null or length(p_file_name) not between 1 and 255 or p_file_name ~ '[[:cntrl:]/\\]' or p_file_name in ('.','..') or p_file_size_bytes is null or p_file_size_bytes not between 1 and 52428800 then raise exception 'Invalid upload metadata' using errcode='22023';end if;
 ext:=lower(substring(p_file_name from '\.([^.]+)$'));
 expected:=case ext when 'pdf' then 'application/pdf' when 'docx' then 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' when 'xlsx' then 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' when 'png' then 'image/png' when 'jpg' then 'image/jpeg' when 'jpeg' then 'image/jpeg' end;
 if expected is null or p_mime_type is distinct from expected then raise exception 'Unsupported document type' using errcode='22023';end if;
 if p_document_id is not null and not exists(select 1 from public.documents where id=d and organization_id=a.organization_id and deleted_at is null) then raise exception 'Document unavailable' using errcode='42501';end if;
 insert into public.document_upload_reservations(id,organization_id,document_id,is_new,uploaded_by,file_name,file_extension,mime_type,file_size_bytes,storage_path) values(r,a.organization_id,d,p_document_id is null,a.id,p_file_name,ext,p_mime_type,p_file_size_bytes,a.organization_id::text||'/'||d::text||'/'||r::text||'.'||ext);
 return document_private.reservation_json(r);end $$;
create function public.document_upload_reservation(p_reservation_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$ declare r public.document_upload_reservations;begin r:=document_private.own_reservation(p_reservation_id);if r.status not in ('PENDING','VALIDATED','COMPLETED') then raise exception 'Reservation unavailable' using errcode='42501';end if;return document_private.reservation_json(r.id);end $$;
create function public.document_validate_upload(p_reservation_id uuid,p_sha256 text) returns void language plpgsql security definer set search_path='' as $$
 declare r public.document_upload_reservations;
 begin if coalesce(auth.role(),'')<>'service_role' then raise exception 'Service role required' using errcode='42501';end if;
 select * into r from public.document_upload_reservations where id=p_reservation_id for update;
 if r.id is null or r.status not in ('PENDING','VALIDATED') or r.expires_at<=now() or p_sha256 is null or p_sha256 !~ '^[a-f0-9]{64}$' then raise exception 'Reservation unavailable' using errcode='22023';end if;
 if not exists(select 1 from storage.objects where bucket_id=r.storage_bucket and name=r.storage_path and (metadata->>'size')::bigint=r.file_size_bytes and metadata->>'mimetype'=r.mime_type) then raise exception 'Stored object metadata mismatch' using errcode='22023';end if;
 if r.status='VALIDATED' and r.sha256<>p_sha256 then raise exception 'Validation mismatch' using errcode='22023';end if;
 update public.document_upload_reservations set status='VALIDATED',sha256=p_sha256 where id=r.id;end $$;
create function public.document_complete_upload(p_reservation_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
 declare r public.document_upload_reservations;a public.users;n integer;v uuid;result jsonb;
 begin a:=identity_private.actor();if a.id is null then raise exception 'Document access denied' using errcode='42501';end if;
 -- Same lock as identity edits: fresh permission checks serialize with revocation.
 perform 1 from public.organizations where id=a.organization_id for update;
 r:=document_private.own_reservation(p_reservation_id,true);
 if r.status='COMPLETED' then return document_private.document_json(r.document_id);end if;
 if r.status<>'VALIDATED' or r.expires_at<=now() then raise exception 'Upload not validated or expired' using errcode='42501';end if;
 if not exists(select 1 from storage.objects where bucket_id=r.storage_bucket and name=r.storage_path and (metadata->>'size')::bigint=r.file_size_bytes and metadata->>'mimetype'=r.mime_type) then raise exception 'Stored object unavailable' using errcode='42501';end if;
 if r.is_new then
 n:=1;insert into public.documents(id,organization_id,entity_id,file_name,file_extension,mime_type,file_size_bytes,version_number,uploaded_by,storage_bucket,storage_path) values(r.document_id,r.organization_id,r.organization_id,r.file_name,r.file_extension,r.mime_type,r.file_size_bytes,n,r.uploaded_by,r.storage_bucket,r.storage_path);
 else
 select version_number+1 into n from public.documents where id=r.document_id and organization_id=r.organization_id and deleted_at is null for update;
 if n is null then raise exception 'Document unavailable' using errcode='42501';end if;
 update public.documents set file_name=r.file_name,file_extension=r.file_extension,mime_type=r.mime_type,file_size_bytes=r.file_size_bytes,storage_bucket=r.storage_bucket,storage_path=r.storage_path,version_number=n,uploaded_by=r.uploaded_by,uploaded_at=now(),updated_at=now() where id=r.document_id;
 end if;
 insert into public.document_versions(organization_id,document_id,reservation_id,version_number,file_name,file_extension,mime_type,file_size_bytes,storage_bucket,storage_path,sha256,uploaded_by) values(r.organization_id,r.document_id,r.id,n,r.file_name,r.file_extension,r.mime_type,r.file_size_bytes,r.storage_bucket,r.storage_path,r.sha256,r.uploaded_by) returning id into v;
 update public.document_upload_reservations set status='COMPLETED',completed_version_id=v where id=r.id;
 result:=document_private.document_json(r.document_id);
 perform identity_private.audit(r.organization_id,a.id,case when r.is_new then 'DOCUMENT_UPLOAD' else 'DOCUMENT_VERSION' end,'DOCUMENT',r.document_id,null,jsonb_build_object('version_id',v,'version_number',n));return result;end $$;
create function public.document_access(p_document_id uuid,p_version_id uuid default null,p_action text default 'VIEW') returns jsonb language plpgsql security definer set search_path='' as $$
 declare a public.users;v public.document_versions;
 begin a:=identity_private.lock_actor('documents.read');
 if p_action is null or p_action not in ('VIEW','DOWNLOAD') then raise exception 'Invalid action' using errcode='22023';end if;
 if p_action='DOWNLOAD' then perform identity_private.require_permission('documents.download');end if;
 if not exists(select 1 from public.documents where id=p_document_id and organization_id=a.organization_id and deleted_at is null) then raise exception 'Document unavailable' using errcode='42501';end if;
 select * into v from public.document_versions where document_id=p_document_id and organization_id=a.organization_id and (p_version_id is null or id=p_version_id) order by version_number desc limit 1;
 if v.id is null then raise exception 'Version unavailable' using errcode='42501';end if;
 insert into public.document_access_logs(organization_id,document_id,version_id,user_id,action) values(a.organization_id,p_document_id,v.id,a.id,p_action);
 return to_jsonb(v)-'reservation_id';end $$;
create function public.document_cancel_upload(p_reservation_id uuid) returns void language plpgsql security definer set search_path='' as $$ declare r public.document_upload_reservations;a public.users;begin
 a:=identity_private.actor();if a.id is null then raise exception 'Document access denied' using errcode='42501';end if;
 select * into r from public.document_upload_reservations where id=p_reservation_id for update;
 if r.id is null or r.organization_id<>a.organization_id or r.uploaded_by<>a.id or r.status not in ('PENDING','VALIDATED') then raise exception 'Reservation unavailable' using errcode='42501';end if;
 update public.document_upload_reservations set status='CANCELLED' where id=r.id;end $$;
-- No metadata table is directly readable: narrow RPCs prevent leaking paths,
-- quarantine, checksums, other organizations or audit streams through PostgREST.
do $$ declare t text;begin foreach t in array array['documents','document_versions','document_upload_reservations','document_access_logs'] loop execute format('alter table public.%I enable row level security',t);execute format('revoke all on public.%I from public,anon,authenticated',t);end loop;end $$;
revoke all on all functions in schema document_private from public,anon,authenticated;
revoke all on all sequences in schema document_private from public,anon,authenticated;
do $$ declare r record;begin for r in select p.oid::regprocedure as signature,p.proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname in ('document_list','document_versions_list','document_reserve_upload','document_upload_reservation','document_validate_upload','document_complete_upload','document_access','document_cancel_upload') loop
 execute format('revoke all on function %s from public,anon,authenticated',r.signature);
 execute format('grant execute on function %s to %I',r.signature,case when r.proname='document_validate_upload' then 'service_role' else 'authenticated' end);
 end loop;end $$;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('attachments','attachments',false,52428800,array['application/pdf','application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','image/png','image/jpeg']) on conflict(id) do update set public=false,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;
-- Content uses a narrowly authorized server capability after document_access.
-- Direct client reads/signing would bypass audit and outlive permission revocation.
create policy document_objects_read_guard on storage.objects as restrictive for select to authenticated using(bucket_id<>'attachments');
create policy document_objects_anon_read_guard on storage.objects as restrictive for select to anon using(bucket_id<>'attachments');
-- Protect published originals even from accidental server-side overwrite/cleanup.
create function document_private.protect_published_object() returns trigger language plpgsql security definer set search_path='' as $$ begin
 if exists(select 1 from public.document_versions where storage_bucket=old.bucket_id and storage_path=old.name) then raise exception 'Published document objects are immutable' using errcode='42501';end if;
 if tg_op='DELETE' then return old;end if;return new;end $$;
revoke all on function document_private.protect_published_object() from public,anon,authenticated;
create trigger document_published_object_immutable before update or delete on storage.objects for each row when (old.bucket_id='attachments') execute function document_private.protect_published_object();
create policy document_objects_insert_guard on storage.objects as restrictive for insert to anon,authenticated with check(bucket_id<>'attachments');
create policy document_objects_update_guard on storage.objects as restrictive for update to anon,authenticated using(bucket_id<>'attachments') with check(bucket_id<>'attachments');
create policy document_objects_delete_guard on storage.objects as restrictive for delete to anon,authenticated using(bucket_id<>'attachments');
commit;
