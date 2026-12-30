-- Run against a test Supabase database after applying the partnership migration.
-- All fixtures are rolled back; never use actual student IDs.
begin;
do $$
declare a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); sa uuid:=gen_random_uuid(); sb uuid:=gen_random_uuid(); ta uuid:=gen_random_uuid();
 ca uuid; cb uuid; pa uuid; pb uuid; theme_b uuid; request_id uuid:=gen_random_uuid(); released int;
begin
 insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data) values
 (sa,'partner-test-'||sa||'@example.invalid',now(),'{"full_name":"Fixture A"}'),
 (sb,'partner-test-'||sb||'@example.invalid',now(),'{"full_name":"Fixture B"}'),
 (ta,'partner-test-'||ta||'@example.invalid',now(),'{"full_name":"Fixture T"}');
 insert into public.profiles(id,role) values(sa,'account'),(sb,'account'),(ta,'account') on conflict(id) do nothing;
 insert into public.partner_institutions(id,name,slug,kind,active) values(a,'Fixture school A','test-'||a,'school',true),(b,'Fixture school B','test-'||b,'school',true);
 insert into public.partner_classes(institution_id,name) values(a,'Class A') returning id into ca;
 insert into public.partner_classes(institution_id,name) values(b,'Class B') returning id into cb;
 insert into public.partner_plans(institution_id,name,price,essay_credits,monitoring_credits) values(a,'Plan A',50,4,2) returning id into pa;
 insert into public.partner_plans(institution_id,name,price,essay_credits,monitoring_credits) values(b,'Plan B',30,2,0) returning id into pb;
 perform public.partner_link_member(sa,a,'student',ca,pa);
 perform public.partner_link_member(sb,b,'student',cb,pb);
 perform public.partner_link_member(ta,a,'teacher',null,null);
 begin
  insert into public.partner_class_teachers(institution_id,class_id,teacher_id) values(a,cb,ta);
  raise exception 'Cross-tenant teacher assignment was allowed';
 exception when foreign_key_violation then null; end;
 begin
  update public.partner_members set class_id=cb where user_id=sa;
  raise exception 'Cross-tenant student assignment was allowed';
 exception when foreign_key_violation then null; end;
 released:=public.partner_release_cycle(a,date_trunc('month',now() at time zone 'America/Recife')::date);
 if released<>1 then raise exception 'Expected one credit grant'; end if;
 released:=public.partner_release_cycle(a,date_trunc('month',now() at time zone 'America/Recife')::date);
 if released<>0 then raise exception 'Expected idempotent release'; end if;
 if (select coalesce(sum(amount_delta),0) from public.essay_credit_transactions where student_id=sa)<>4 then raise exception 'Incorrect essay balance'; end if;
 if (select coalesce(sum(amount_delta),0) from public.monitoring_wallet_transactions where student_id=sa)<>2 then raise exception 'Incorrect monitor balance'; end if;
 if exists(select 1 from public.essay_credit_transactions where student_id=sb) then raise exception 'Cross-tenant release'; end if;
 update public.partner_institutions set credit_mode='pool',pool_essay_credits=3,pool_monitoring_credits=1 where id=b;
 perform public.partner_allocate_pool(b,sb,date_trunc('month',now() at time zone 'America/Recife')::date,2,1,request_id);
 perform public.partner_allocate_pool(b,sb,date_trunc('month',now() at time zone 'America/Recife')::date,2,1,request_id);
 if (select coalesce(sum(amount_delta),0) from public.essay_credit_transactions where student_id=sb)<>2 then raise exception 'Pool duplicate grant'; end if;
 begin
  perform public.partner_allocate_pool(b,sb,date_trunc('month',now() at time zone 'America/Recife')::date,2,0,gen_random_uuid());
  raise exception 'Pool budget exceeded';
 exception when others then if SQLERRM<>'Saldo do banco coletivo insuficiente.' then raise; end if; end;
 insert into public.partner_themes(institution_id,class_id,title) values(b,cb,'Fixture theme') returning id into theme_b;
 begin
  insert into public.essays(student_id,title,submission_text,partner_theme_id) values(sa,'Bad theme','test',theme_b);
  raise exception 'Cross-tenant theme was allowed';
 exception when others then
  if SQLERRM<>'Tema institucional indisponível.' then raise; end if;
 end;
 perform set_config('request.jwt.claim.sub',sa::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',sa,'role','authenticated')::text,true);
 if public.qb_access() then raise exception 'Partner account can access ordinary question bank'; end if;
 if has_table_privilege('authenticated','public.partner_institutions','select') or has_table_privilege('authenticated','public.partner_members','insert') then raise exception 'Unexpected client grant'; end if;
 if not has_table_privilege('service_role','public.essays','select') or not has_table_privilege('service_role','public.essay_corrections','select') or not has_table_privilege('service_role','public.essay_monitoring_feedback','select') then raise exception 'Service read grants missing'; end if;
 if has_function_privilege('authenticated','public.partner_release_cycle(uuid,date)','execute') then raise exception 'Unexpected release permission'; end if;
 perform set_config('partner_test.institution',a::text,true);
end $$;
set local role service_role;
do $$ begin
 if public.partner_release_cycle(current_setting('partner_test.institution')::uuid,date_trunc('month',now() at time zone 'America/Recife')::date)<>0 then raise exception 'Service role release unexpectedly repeated'; end if;
 if (select count(*) from public.partner_members where institution_id=current_setting('partner_test.institution')::uuid)<>2 then raise exception 'Service role institution read failed'; end if;
 perform count(*) from public.essays; perform count(*) from public.essay_corrections;
end $$;
reset role;
set local role authenticated;
do $$ begin
 if (select count(*) from public.partner_members)<>1 then raise exception 'Membership RLS does not limit self'; end if;
end $$;
reset role;
rollback;
