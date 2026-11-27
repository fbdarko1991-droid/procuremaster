-- Held Release 11. Apply after the local communication core.
begin;
create index activity_feed_global_idx on public.activity_feed_events(organization_id,event_timestamp desc,id desc);

create function public.communication_global_activity(p_before text default null,p_limit integer default 25)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor public.users; cursor_time timestamptz:='infinity';
  cursor_id uuid:='ffffffff-ffff-ffff-ffff-ffffffffffff'; response jsonb;
begin
  actor:=identity_private.actor();
  if actor.id is null then raise exception 'Internal session required' using errcode='42501'; end if;
  if p_limit is null or p_limit not between 1 and 50 then
    raise exception 'Invalid page size' using errcode='22023';
  end if;
  if p_before is not null then
    if length(p_before)>100 or length(p_before)-length(replace(p_before,'|',''))<>1
      or split_part(p_before,'|',1) !~ '^\d{4}-\d{2}-\d{2} ' then
      raise exception 'Invalid page cursor' using errcode='22023';
    end if;
    cursor_time:=split_part(p_before,'|',1)::timestamptz;
    cursor_id:=split_part(p_before,'|',2)::uuid;
  end if;

  with candidates as (
    select e.id,e.entity_type,e.entity_id,e.type,initcap(replace(e.type,'_',' ')) title,
      e.description,e.actor_user_id,e.actor_contact_id,e.happened_at,null::uuid thread_id
    from communication_private.legacy_activity e
    where e.organization_id=actor.organization_id and (e.happened_at,e.id)<(cursor_time,cursor_id)
      and communication_private.internal_parent(e.entity_type,e.entity_id,actor)
    union all
    select e.id,e.entity_type,e.entity_id,e.event_type,e.event_title,e.event_description,
      e.triggered_by_user_id,e.triggered_by_vendor_contact_id,e.event_timestamp,e.thread_id
    from public.activity_feed_events e
    where e.organization_id=actor.organization_id and (e.event_timestamp,e.id)<(cursor_time,cursor_id)
      and communication_private.internal_participant(e.thread_id,actor.id)
  ), selected as (
    select * from candidates order by happened_at desc,id desc limit p_limit+1
  ), page as (
    select * from selected order by happened_at desc,id desc limit p_limit
  ), more as (select count(*)>p_limit has_more from selected)
  select jsonb_build_object(
    'items',coalesce((
      select jsonb_agg(jsonb_build_object(
        'id',e.id,'type',e.type,'title',e.title,'description',e.description,
        'actorName',coalesce(u.first_name||' '||u.last_name,c.first_name||' '||c.last_name,'System'),
        'createdAt',e.happened_at,
        'href',(case e.entity_type
          when 'PROCUREMENT_REQUEST' then '/procurements/' when 'RFP' then '/rfps/'
          when 'PROPOSAL' then '/proposals/' when 'CONTRACT' then '/contracts/'
          when 'PURCHASE_ORDER' then '/purchase-orders/' when 'INVOICE' then '/invoices/'
          when 'RENEWAL' then '/renewals/' when 'APPROVAL' then '/approvals/'
          when 'VENDOR' then '/vendors/' end)||e.entity_id||
          case when e.thread_id is not null then '?threadId='||e.thread_id||'#record-communication' else '' end
      ) order by e.happened_at desc,e.id desc)
      from page e left join public.users u on u.id=e.actor_user_id and u.organization_id=actor.organization_id
      left join public.vendor_contacts c on c.id=e.actor_contact_id and c.organization_id=actor.organization_id
    ),'[]'::jsonb),
    'hasMore',more.has_more,
    'nextCursor',case when more.has_more then (select happened_at::text||'|'||id from page order by happened_at,id limit 1) end
  ) into response from more;
  return response;
end
$$;
revoke all on function public.communication_global_activity(text,integer) from public,anon,authenticated,service_role;
grant execute on function public.communication_global_activity(text,integer) to authenticated;
commit;
