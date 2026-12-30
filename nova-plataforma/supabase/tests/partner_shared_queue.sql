-- Transactional integration test: ordinary and institutional students use the actual live RPCs.
-- All fixtures and queue actions roll back; do not use real user IDs.
begin;
do $$
declare inst uuid:=gen_random_uuid(); sa uuid:=gen_random_uuid(); sb uuid:=gen_random_uuid(); co uuid:=gen_random_uuid();
 cls uuid; plan uuid; ea uuid; eb uuid; assignment_a uuid; assignment_b uuid; queue_before bigint;
begin
 insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data) values
 (sa,'partner-queue-'||sa||'@example.invalid',now(),'{"full_name":"Fixture partner"}'),
 (sb,'ordinary-queue-'||sb||'@example.invalid',now(),'{"full_name":"Fixture ordinary"}'),
 (co,'corrector-queue-'||co||'@example.invalid',now(),'{"full_name":"Fixture corrector"}');
 insert into public.profiles(id,role) values(sa,'account'),(sb,'student'),(co,'corrector') on conflict(id) do update set role=excluded.role;
 insert into public.corrector_profiles(profile_id,is_available,is_enabled) values(co,true,true) on conflict(profile_id) do update set is_available=true,is_enabled=true;
 insert into public.partner_institutions(id,name,slug,kind,active) values(inst,'Fixture queue school','queue-'||inst,'school',true);
 insert into public.partner_classes(institution_id,name) values(inst,'Fixture class') returning id into cls;
 insert into public.partner_plans(institution_id,name,price,essay_credits,monitoring_credits) values(inst,'Fixture plan',50,2,1) returning id into plan;
 perform public.partner_link_member(sa,inst,'student',cls,plan);
 perform public.partner_release_cycle(inst,date_trunc('month',now() at time zone 'America/Recife')::date);
 insert into public.essay_credit_transactions(student_id,transaction_type,amount_delta,description,idempotency_key) values(sb,'adjustment',2,'Fixture grant','queue-test:'||sb);
 perform set_config('request.jwt.claim.sub',sa::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',sa,'role','authenticated')::text,true);
 insert into public.essays(student_id,title,submission_text) values(sa,'Fixture institutional','Test essay') returning id into ea;
 perform public.submit_essay_to_queue(ea);
 if (select status from public.essays where id=ea)<>'submitted' then raise exception 'Institutional submission failed'; end if;
 if (select sum(amount_delta) from public.essay_credit_transactions where student_id=sa)<>1 then raise exception 'Institutional credit debit mismatch'; end if;
 perform set_config('request.jwt.claim.sub',sb::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',sb,'role','authenticated')::text,true);
 insert into public.essays(student_id,title,submission_text) values(sb,'Fixture ordinary','Test essay') returning id into eb;
 perform public.submit_essay_to_queue(eb);
 if (select sum(amount_delta) from public.essay_credit_transactions where student_id=sb)<>1 then raise exception 'Ordinary credit debit mismatch'; end if;
 -- Put only the two fixtures at the front of the limited listing, without touching real submissions.
 update public.essays set submitted_at='2000-01-01 00:00:00+00' where id=ea;
 update public.essays set submitted_at='2000-01-01 00:00:01+00' where id=eb;
 perform set_config('request.jwt.claim.sub',co::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',co,'role','authenticated')::text,true);
 select count(*) into queue_before from public.list_shared_essay_queue() where essay_id in(ea,eb);
 if queue_before<>2 then raise exception 'Both origins must appear in the same queue'; end if;
 assignment_a:=public.claim_shared_essay(ea);
 assignment_b:=public.claim_shared_essay(eb);
 if (select count(*) from public.essay_assignments where id in(assignment_a,assignment_b) and corrector_id=co and status='active')<>2 then raise exception 'One corrector could not claim both origins'; end if;
 if exists(select 1 from public.list_shared_essay_queue() where essay_id in(ea,eb)) then raise exception 'Claimed items still visible'; end if;
 if (select sum(amount_delta) from public.essay_credit_transactions where student_id=sa)<>1 then raise exception 'Claim debited credit again'; end if;
end $$;
select 'PASS: institutional and ordinary submission, same FIFO queue, same corrector, one debit each' as result;
rollback;
