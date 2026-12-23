-- Digital correction: original source snapshot, colored annotations, criterion comments and private audio.
begin;
alter table public.essays add column if not exists preferred_rubric_id uuid references public.essay_rubrics(id) on delete set null;
alter table public.essay_corrections
  add column if not exists digital_feedback jsonb,
  add column if not exists audio_storage_path text;
alter table public.essay_corrections drop constraint if exists essay_digital_feedback_shape;
alter table public.essay_corrections add constraint essay_digital_feedback_shape check (
  digital_feedback is null or (jsonb_typeof(digital_feedback)='object' and digital_feedback->>'version'='1'
    and jsonb_typeof(digital_feedback->'marks')='array' and jsonb_array_length(digital_feedback->'marks')<=350
    and jsonb_typeof(digital_feedback->'criterionFeedback')='object'
    and jsonb_typeof(digital_feedback->'colors')='object'
    and digital_feedback#>>'{source,kind}' in ('text','file')
    and octet_length(digital_feedback::text)<=1200000)
);
alter table public.essay_corrections drop constraint if exists essay_audio_path_scope;
alter table public.essay_corrections add constraint essay_audio_path_scope check (
 audio_storage_path is null or (split_part(audio_storage_path,'/',1)=corrector_id::text
  and split_part(audio_storage_path,'/',2)=assignment_id::text
  and audio_storage_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\.(webm|ogg|m4a|mp3|wav|aac)$')
);

-- Validate and freeze the source snapshot using the actual essay, not client input.
create or replace function public.validate_digital_essay_feedback()
returns trigger language plpgsql security definer set search_path='' as $$
declare source_row public.essays%rowtype;
begin
 if tg_op='UPDATE' and old.status='completed' and
   (new.digital_feedback is distinct from old.digital_feedback or new.audio_storage_path is distinct from old.audio_storage_path)
 then raise exception 'A devolutiva digital concluída não pode ser alterada.'; end if;
 if new.digital_feedback is not null and (tg_op='INSERT' or new.digital_feedback is distinct from old.digital_feedback) then
   select * into source_row from public.essays where id=new.essay_id;
   if not found then raise exception 'Redação não encontrada.'; end if;
   if new.digital_feedback#>>'{source,kind}'='text' and nullif(btrim(source_row.submission_text),'') is not null then
     new.digital_feedback:=jsonb_set(new.digital_feedback,'{source}',jsonb_build_object('kind','text','text',source_row.submission_text));
   elsif new.digital_feedback#>>'{source,kind}'='file' and source_row.storage_path is not null then
     new.digital_feedback:=jsonb_set(new.digital_feedback,'{source}',jsonb_build_object('kind','file','path',source_row.storage_path));
   else raise exception 'Documento original indisponível.'; end if;
 end if;
 if new.audio_storage_path is not null and not exists (
   select 1 from storage.objects o where o.bucket_id='essay-correction-audio' and o.name=new.audio_storage_path
 ) then raise exception 'Áudio de devolutiva não encontrado.'; end if;
 return new;
end $$;
drop trigger if exists essay_digital_feedback_guard on public.essay_corrections;
create trigger essay_digital_feedback_guard before insert or update of digital_feedback,audio_storage_path,status
 on public.essay_corrections for each row execute function public.validate_digital_essay_feedback();
revoke all on function public.validate_digital_essay_feedback() from public,anon,authenticated;

-- Enabled correctors may use any active rubric, including those suggested by a student in a course.
drop policy if exists essay_rubrics_read_corrector on public.essay_rubrics;
create policy essay_rubrics_read_corrector on public.essay_rubrics for select to authenticated using (
 is_active and public.is_corrector_account(auth.uid())
);

-- Students receive only finalized corrections, including files.
drop policy if exists essay_corrections_read_participants on public.essay_corrections;
create policy essay_corrections_read_participants on public.essay_corrections for select to authenticated using (
 public.is_admin() or corrector_id=auth.uid() or (status='completed' and public.is_essay_owner(essay_id))
);
drop policy if exists essay_correction_storage_read_participants on storage.objects;
create policy essay_correction_storage_read_participants on storage.objects for select to authenticated using (
 bucket_id='essay-corrections' and exists(select 1 from public.essay_corrections c where c.correction_storage_path=storage.objects.name
 and (public.is_admin() or c.corrector_id=auth.uid() or (c.status='completed' and public.is_essay_owner(c.essay_id))))
);
-- Preserve read access to the precise original used in a completed digital correction if the essay is resubmitted.
drop policy if exists essay_snapshot_storage_read_participants on storage.objects;
create policy essay_snapshot_storage_read_participants on storage.objects for select to authenticated using (
 bucket_id='essay-submissions' and exists(select 1 from public.essay_corrections c
 where c.status='completed' and c.digital_feedback#>>'{source,path}'=storage.objects.name
 and (public.is_admin() or c.corrector_id=auth.uid() or public.is_essay_owner(c.essay_id)))
);

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values
 ('essay-correction-audio','essay-correction-audio',false,20971520,
 array['audio/webm','audio/ogg','audio/mp4','audio/mpeg','audio/wav','audio/x-wav','audio/x-m4a','audio/aac'])
 on conflict(id) do update set public=false,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;

drop policy if exists essay_audio_insert_own_assignment on storage.objects;
create policy essay_audio_insert_own_assignment on storage.objects for insert to authenticated with check (
 bucket_id='essay-correction-audio' and split_part(name,'/',1)=auth.uid()::text
 and public.is_corrector_account(auth.uid())
 and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\.(webm|ogg|m4a|mp3|wav|aac)$'
 and exists(select 1 from public.essay_assignments a where a.id::text=split_part(name,'/',2)
 and a.corrector_id=auth.uid() and a.status='active')
);
drop policy if exists essay_audio_read_participants on storage.objects;
create policy essay_audio_read_participants on storage.objects for select to authenticated using (
 bucket_id='essay-correction-audio' and (
   public.is_admin() or (split_part(name,'/',1)=auth.uid()::text and exists(
     select 1 from public.essay_assignments a where a.id::text=split_part(name,'/',2) and a.corrector_id=auth.uid()
   )) or exists(select 1 from public.essay_corrections c where c.audio_storage_path=storage.objects.name
      and c.status='completed' and public.is_essay_owner(c.essay_id))
 )
);
-- An unused recording can be deleted by its author, never a referenced recording.
drop policy if exists essay_audio_delete_unused on storage.objects;
create policy essay_audio_delete_unused on storage.objects for delete to authenticated using (
 bucket_id='essay-correction-audio' and split_part(name,'/',1)=auth.uid()::text
 and exists(select 1 from public.essay_assignments a where a.id::text=split_part(name,'/',2) and a.corrector_id=auth.uid())
 and not exists(select 1 from public.essay_corrections c where c.audio_storage_path=storage.objects.name)
);
commit;
