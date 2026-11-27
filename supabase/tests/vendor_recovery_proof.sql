-- Rollback-only Auth purpose proof fixtures. No Auth token exchange or mail.
begin;
create function pg_temp.ok(v boolean,m text) returns void language plpgsql as $$ begin if v is distinct from true then raise exception 'FAIL: %',m;end if;end $$;
create function pg_temp.denied(q text) returns void language plpgsql as $$ begin begin execute q;exception when insufficient_privilege then return;end;raise exception 'FAIL expected denied: %',q;end $$;
select pg_temp.ok(not has_function_privilege('anon','public.vendor_recovery_code_context(text)','execute'),'anon cannot inspect Auth recovery flow');
select pg_temp.ok(not has_function_privilege('authenticated','public.vendor_recovery_code_context(text)','execute'),'caller sessions cannot inspect Auth recovery flow');
select pg_temp.ok(has_function_privilege('service_role','public.vendor_recovery_code_context(text)','execute'),'trusted service can inspect recovery purpose');
create temp table recovery_proof_fixture(auth_id uuid,code text);
insert into recovery_proof_fixture values(gen_random_uuid(),gen_random_uuid()::text);
grant select on recovery_proof_fixture to authenticated,service_role;
insert into auth.users(id,email,encrypted_password) select auth_id,auth_id||'@recovery-proof.test','rollback-only' from recovery_proof_fixture;
insert into auth.flow_state(id,user_id,auth_code,authentication_method,code_challenge,code_challenge_method,provider_type,created_at,updated_at,auth_code_issued_at)
select gen_random_uuid(),f.auth_id,f.code||suffix,method,'rollback-challenge','s256',method,created,created,issued
from recovery_proof_fixture f cross join (values
 ('','recovery',now()-interval '1 minute',now()-interval '30 seconds'),
 ('-password','password',now()-interval '1 minute',now()-interval '30 seconds'),
 ('-magic','magiclink',now()-interval '1 minute',now()-interval '30 seconds'),
 ('-expired','recovery',now()-interval '2 hours',now()-interval '30 seconds'),
 ('-future','recovery',now()+interval '1 minute',now()+interval '2 minutes'),
 ('-future-issue','recovery',now()-interval '1 minute',now()+interval '1 minute'),
 ('-no-issue','recovery',now()-interval '1 minute',null::timestamptz)
) x(suffix,method,created,issued);
select set_config('request.jwt.claims','{"role":"authenticated"}',true);
set local role authenticated;
select pg_temp.denied(format('select public.vendor_recovery_code_context(%L)',code)) from recovery_proof_fixture;
reset role;
-- Even an owner execution needs service-role claim, not just function privilege.
select pg_temp.denied(format('select public.vendor_recovery_code_context(%L)',code)) from recovery_proof_fixture;
select set_config('request.jwt.claims','{"role":"service_role"}',true);
set local role service_role;
select pg_temp.ok(public.vendor_recovery_code_context(code)=auth_id,'fresh genuine recovery flow proves exact Auth subject') from recovery_proof_fixture;
select pg_temp.ok(public.vendor_recovery_code_context(code||'-no-issue')=auth_id,'recovery flow is fresh before optional issue timestamp') from recovery_proof_fixture;
select pg_temp.ok(public.vendor_recovery_code_context(code||'-password') is null,'password purpose cannot be relabeled') from recovery_proof_fixture;
select pg_temp.ok(public.vendor_recovery_code_context(code||'-magic') is null,'magic link is not recovery') from recovery_proof_fixture;
select pg_temp.ok(public.vendor_recovery_code_context(code||'-expired') is null,'expired recovery flow cannot prove purpose') from recovery_proof_fixture;
select pg_temp.ok(public.vendor_recovery_code_context(code||'-future') is null,'future flow cannot prove purpose') from recovery_proof_fixture;
select pg_temp.ok(public.vendor_recovery_code_context(code||'-future-issue') is null,'future issue timestamp rejected') from recovery_proof_fixture;
select pg_temp.ok(public.vendor_recovery_code_context('missing') is null,'unknown code reveals no identity');
select pg_temp.ok(public.vendor_recovery_code_context(null) is null,'null code proves nothing');
reset role;
select pg_temp.ok((select count(*) from auth.flow_state s where s.user_id=f.auth_id)=7,'lookup preserves Auth-owned flow rows for genuine exchange') from recovery_proof_fixture f;
rollback;
