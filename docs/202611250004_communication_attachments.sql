-- Held Release 11. Apply after the local communications core and notifications migrations.
begin;

alter table public.documents drop constraint documents_document_type_check;
alter table public.documents add constraint documents_document_type_check
  check(document_type in ('GENERAL_ATTACHMENT','COMPLIANCE_DOCUMENT','PROPOSAL_DOCUMENT',
    'CONTRACT_DOCUMENT','SIGNED_CONTRACT','AMENDMENT_DOCUMENT','PO_DOCUMENT','PO_ATTACHMENT',
    'INVOICE_DOCUMENT','THREAD_ATTACHMENT'));
alter table public.documents add constraint thread_attachment_parent
  check(document_type <> 'THREAD_ATTACHMENT' or entity_type = 'MESSAGE_ATTACHMENT');

create table public.communication_upload_contexts (
  reservation_id uuid primary key references public.document_upload_reservations(id),
  thread_id uuid not null references public.message_threads(id),
  message_id uuid not null references public.messages(id),
  created_at timestamptz not null default now()
);
alter table public.communication_upload_contexts enable row level security;
revoke all on public.communication_upload_contexts from public,anon,authenticated,service_role;
create trigger communication_upload_contexts_immutable
  before update or delete or truncate on public.communication_upload_contexts
  for each statement execute function identity_private.immutable();

create function communication_private.attachment_message(
  p_thread_id uuid,p_message_id uuid,p_write boolean
) returns public.messages language plpgsql security definer set search_path='' as $$
declare target_thread public.message_threads; target_message public.messages; internal_id uuid; external_id uuid;
begin
  target_thread:=communication_private.thread_for_actor(p_thread_id);
  select * into target_message from public.messages
  where id=p_message_id and thread_id=target_thread.id and organization_id=target_thread.organization_id;
  if target_message.id is null then
    raise exception 'Message unavailable' using errcode='42501';
  end if;
  if p_write then
    internal_id:=(identity_private.actor()).id;
    external_id:=(vendor_private.actor()).id;
    if target_message.sender_type='SYSTEM' or
      target_message.sender_user_id is distinct from internal_id or
      target_message.sender_vendor_contact_id is distinct from external_id then
      raise exception 'Only the sender can attach files' using errcode='42501';
    end if;
  end if;
  return target_message;
end
$$;

create function communication_private.own_attachment_upload(
  p_thread_id uuid,p_message_id uuid,p_reservation_id uuid
) returns public.document_upload_reservations language plpgsql security definer set search_path='' as $$
declare target_message public.messages; reservation public.document_upload_reservations;
begin
  target_message:=communication_private.attachment_message(p_thread_id,p_message_id,true);
  select r.* into reservation from public.document_upload_reservations r
  join public.communication_upload_contexts x on x.reservation_id=r.id
  where r.id=p_reservation_id and r.organization_id=target_message.organization_id
    and r.entity_type='MESSAGE_ATTACHMENT' and r.entity_id=target_message.id
    and x.message_id=target_message.id and x.thread_id=target_message.thread_id
    and r.uploaded_by is not distinct from target_message.sender_user_id
    and r.uploaded_by_vendor_contact_id is not distinct from target_message.sender_vendor_contact_id
  for update of r;
  if reservation.id is null then raise exception 'Attachment reservation unavailable' using errcode='42501'; end if;
  return reservation;
end
$$;

create function public.communication_attachment_reserve(p_thread_id uuid,p_message_id uuid,p_file_name text,p_mime_type text,p_file_size_bytes bigint)
returns jsonb language plpgsql security definer set search_path='' as $$
declare target_message public.messages; reservation_id uuid:=gen_random_uuid(); document_id uuid:=gen_random_uuid(); extension text; expected_mime text;
begin
  target_message:=communication_private.attachment_message(p_thread_id,p_message_id,true);
  if p_file_name is null or length(trim(p_file_name)) not between 1 and 255
    or p_file_name ~ '[[:cntrl:]]' or strpos(p_file_name,'/')>0 or strpos(p_file_name,chr(92))>0 or p_file_name in ('.','..')
    or p_file_size_bytes is null or p_file_size_bytes not between 1 and 52428800 then
    raise exception 'Invalid attachment metadata' using errcode='22023';
  end if;
  extension:=lower(substring(trim(p_file_name) from '\.([^.]+)$'));
  expected_mime:=case extension
    when 'pdf' then 'application/pdf'
    when 'docx' then 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    when 'xlsx' then 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  end;
  if expected_mime is null or p_mime_type is distinct from expected_mime then
    raise exception 'Unsupported attachment format' using errcode='22023';
  end if;
  insert into public.document_upload_reservations(id,organization_id,document_id,is_new,uploaded_by,
    uploaded_by_vendor_contact_id,file_name,file_extension,mime_type,file_size_bytes,storage_path,entity_type,entity_id)
  values(reservation_id,target_message.organization_id,document_id,true,target_message.sender_user_id,
    target_message.sender_vendor_contact_id,trim(p_file_name),extension,p_mime_type,p_file_size_bytes,
    target_message.organization_id::text||'/'||document_id::text||'/'||reservation_id::text||'.'||extension,
    'MESSAGE_ATTACHMENT',target_message.id);
  insert into public.communication_upload_contexts(reservation_id,thread_id,message_id)
  values(reservation_id,target_message.thread_id,target_message.id);
  return document_private.reservation_json(reservation_id);
end
$$;

create function public.communication_attachment_reservation(p_thread_id uuid,p_message_id uuid,p_reservation_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare reservation public.document_upload_reservations;
begin
  reservation:=communication_private.own_attachment_upload(p_thread_id,p_message_id,p_reservation_id);
  if reservation.status not in ('PENDING','VALIDATED','COMPLETED') then
    raise exception 'Attachment reservation unavailable' using errcode='42501';
  end if;
  return document_private.reservation_json(reservation.id);
end
$$;

-- This separate capability prevents earlier proposal-clarification APIs from using a thread reservation.
create function public.communication_attachment_validate(p_reservation_id uuid,p_sha256 text)
returns void language plpgsql security definer set search_path='' as $$
declare reservation public.document_upload_reservations; context_row public.communication_upload_contexts;
begin
  if auth.role() is distinct from 'service_role' then raise exception 'Service role required' using errcode='42501'; end if;
  select * into context_row from public.communication_upload_contexts where reservation_id=p_reservation_id;
  select * into reservation from public.document_upload_reservations where id=p_reservation_id;
  perform 1 from public.organizations where id=reservation.organization_id and status='ACTIVE' and deleted_at is null for update;
  if context_row.reservation_id is null or reservation.entity_type<>'MESSAGE_ATTACHMENT'
    or reservation.entity_id<>context_row.message_id or not exists(
      select 1 from public.messages m join public.message_threads t on t.id=m.thread_id
      join public.organizations o on o.id=t.organization_id
      where m.id=context_row.message_id and t.id=context_row.thread_id and o.id=reservation.organization_id
        and o.status='ACTIVE' and o.deleted_at is null
        and m.sender_user_id is not distinct from reservation.uploaded_by
        and m.sender_vendor_contact_id is not distinct from reservation.uploaded_by_vendor_contact_id
        and (communication_private.internal_participant(t.id,m.sender_user_id)
          or communication_private.vendor_participant(t.id,m.sender_vendor_contact_id))
    ) then raise exception 'Attachment reservation unavailable' using errcode='42501'; end if;
  perform vendor_private.validate_upload_base(p_reservation_id,p_sha256);
end
$$;

create function public.communication_attachment_complete(p_thread_id uuid,p_message_id uuid,p_reservation_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare reservation public.document_upload_reservations; version_id uuid;
begin
  reservation:=communication_private.own_attachment_upload(p_thread_id,p_message_id,p_reservation_id);
  if reservation.status='COMPLETED' then return document_private.document_json(reservation.document_id); end if;
  if reservation.status<>'VALIDATED' or reservation.expires_at<=now() or not exists(
    select 1 from storage.objects where bucket_id=reservation.storage_bucket and name=reservation.storage_path
      and (metadata->>'size')::bigint=reservation.file_size_bytes and metadata->>'mimetype'=reservation.mime_type
  ) then raise exception 'Validated stored attachment required' using errcode='42501'; end if;
  insert into public.documents(id,organization_id,entity_type,entity_id,document_type,file_name,file_extension,
    mime_type,file_size_bytes,version_number,uploaded_by,uploaded_by_vendor_contact_id,storage_bucket,storage_path)
  values(reservation.document_id,reservation.organization_id,reservation.entity_type,reservation.entity_id,'THREAD_ATTACHMENT',
    reservation.file_name,reservation.file_extension,reservation.mime_type,reservation.file_size_bytes,1,
    reservation.uploaded_by,reservation.uploaded_by_vendor_contact_id,reservation.storage_bucket,reservation.storage_path);
  insert into public.document_versions(organization_id,document_id,reservation_id,version_number,file_name,file_extension,
    mime_type,file_size_bytes,storage_bucket,storage_path,sha256,uploaded_by,uploaded_by_vendor_contact_id)
  values(reservation.organization_id,reservation.document_id,reservation.id,1,reservation.file_name,reservation.file_extension,
    reservation.mime_type,reservation.file_size_bytes,reservation.storage_bucket,reservation.storage_path,reservation.sha256,
    reservation.uploaded_by,reservation.uploaded_by_vendor_contact_id) returning id into version_id;
  update public.document_upload_reservations set status='COMPLETED',completed_version_id=version_id where id=reservation.id;
  update public.messages set has_attachments=true where id=reservation.entity_id and not has_attachments;
  return document_private.document_json(reservation.document_id);
end
$$;

create function public.communication_attachment_cancel(p_thread_id uuid,p_message_id uuid,p_reservation_id uuid)
returns void language plpgsql security definer set search_path='' as $$
declare reservation public.document_upload_reservations;
begin
  reservation:=communication_private.own_attachment_upload(p_thread_id,p_message_id,p_reservation_id);
  if reservation.status not in ('PENDING','VALIDATED') then raise exception 'Attachment reservation unavailable' using errcode='42501'; end if;
  update public.document_upload_reservations set status='CANCELLED' where id=reservation.id;
end
$$;

create function public.communication_attachment_access(p_thread_id uuid,p_message_id uuid,p_document_id uuid,p_action text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare target_message public.messages; stored_version public.document_versions;
begin
  target_message:=communication_private.attachment_message(p_thread_id,p_message_id,false);
  if p_action is null or p_action not in ('VIEW','DOWNLOAD') then raise exception 'Invalid document action' using errcode='22023'; end if;
  select v.* into stored_version from public.documents d
  join public.document_versions v on v.document_id=d.id and v.organization_id=d.organization_id and v.version_number=d.version_number
  where d.id=p_document_id and d.organization_id=target_message.organization_id and d.entity_type='MESSAGE_ATTACHMENT'
    and d.entity_id=target_message.id and d.document_type='THREAD_ATTACHMENT' and d.deleted_at is null;
  if stored_version.id is null then raise exception 'Attachment unavailable' using errcode='42501'; end if;
  insert into public.document_access_logs(organization_id,document_id,version_id,user_id,vendor_contact_id,action)
  values(stored_version.organization_id,p_document_id,stored_version.id,(identity_private.actor()).id,(vendor_private.actor()).id,p_action);
  return to_jsonb(stored_version);
end
$$;

revoke all on function communication_private.attachment_message(uuid,uuid,boolean),
  communication_private.own_attachment_upload(uuid,uuid,uuid) from public,anon,authenticated,service_role;
revoke all on function public.communication_attachment_validate(uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.communication_attachment_validate(uuid,text) to service_role;
revoke all on function public.communication_attachment_reserve(uuid,uuid,text,text,bigint),
  public.communication_attachment_reservation(uuid,uuid,uuid),public.communication_attachment_cancel(uuid,uuid,uuid),
  public.communication_attachment_complete(uuid,uuid,uuid),public.communication_attachment_access(uuid,uuid,uuid,text)
  from public,anon,authenticated,service_role;
grant execute on function public.communication_attachment_reserve(uuid,uuid,text,text,bigint),
  public.communication_attachment_reservation(uuid,uuid,uuid),public.communication_attachment_cancel(uuid,uuid,uuid),
  public.communication_attachment_complete(uuid,uuid,uuid),public.communication_attachment_access(uuid,uuid,uuid,text)
  to authenticated;

commit;
