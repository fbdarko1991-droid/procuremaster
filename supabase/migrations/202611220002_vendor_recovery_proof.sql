-- Read Auth-owned PKCE purpose BEFORE exchange consumes the flow row.
-- Never expose auth.flow_state or the lookup to untrusted callers.
begin;
create function public.vendor_recovery_code_context(p_auth_code text) returns uuid
language plpgsql stable security definer set search_path='' as $$
declare auth_id uuid;
begin
 if coalesce(auth.role(),'')<>'service_role' then raise exception 'Service role required' using errcode='42501';end if;
 if p_auth_code is null or length(p_auth_code) not between 1 and 2048 then return null;end if;
 select f.user_id into auth_id from auth.flow_state f
 where f.auth_code=p_auth_code and f.authentication_method='recovery'
 and f.created_at>=now()-interval '1 hour' and f.created_at<=now()
 and (f.auth_code_issued_at is null or (f.auth_code_issued_at>=f.created_at and f.auth_code_issued_at<=now()))
 and f.user_id is not null
 order by f.created_at desc limit 1;
 return auth_id;
end $$;
revoke all on function public.vendor_recovery_code_context(text) from public,anon,authenticated;
grant execute on function public.vendor_recovery_code_context(text) to service_role;
commit;
