-- =====================================================================
-- AI Document Intelligence Platform: migration 001
-- Run once in Supabase -> SQL Editor. Safe to re-run.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. SECURITY: stop users from granting themselves admin.
--    Before this, the "Users can update own profile" policy let any
--    logged-in user run:
--      supabase.from('profiles').update({ is_admin: true }).eq('id', myId)
--    from the browser, which unlocks the admin dashboard for every user.
-- ---------------------------------------------------------------------
drop policy if exists "Users can update own profile" on public.profiles;
revoke update on public.profiles from anon, authenticated;

-- Keep self-insert working (for signup triggers / flows) but never as admin.
drop policy if exists "Users can insert own profile" on public.profiles;
create policy "Users can insert own profile"
  on public.profiles for insert
  with check (auth.uid() = id and coalesce(is_admin, false) = false);

-- Only the backend (service role) writes documents and chat history.
-- The browser only ever reads them, so remove direct write access.
drop policy if exists "Users can insert own documents" on public.documents;
drop policy if exists "Users can delete own documents" on public.documents;
drop policy if exists "Users can insert own chat history" on public.chat_history;

-- ---------------------------------------------------------------------
-- 2. Page numbers for citations
-- ---------------------------------------------------------------------
alter table public.document_chunks     add column if not exists page_number int;
alter table public.document_embeddings add column if not exists page_number int;
alter table public.document_embeddings add column if not exists chunk_index int;

-- ---------------------------------------------------------------------
-- 3. Retrieval functions (return page numbers).
--    Return type changes, so the old function must be dropped first.
-- ---------------------------------------------------------------------
drop function if exists public.match_document_chunks(vector, double precision, integer, bigint);

create function public.match_document_chunks(
  query_embedding vector,
  match_threshold double precision,
  match_count integer,
  p_document_id bigint
)
returns table (
  id bigint,
  document_id bigint,
  chunk_text text,
  page_number int,
  chunk_index int,
  similarity double precision
)
language sql stable
as $$
  select
    e.id,
    e.document_id,
    e.chunk_text,
    e.page_number,
    e.chunk_index,
    1 - (e.embedding <=> query_embedding) as similarity
  from public.document_embeddings e
  where e.document_id = p_document_id
    and 1 - (e.embedding <=> query_embedding) > match_threshold
  order by e.embedding <=> query_embedding
  limit match_count;
$$;

-- Semantic search across ALL of one user's documents (powers /api/search).
create or replace function public.match_user_chunks(
  query_embedding vector,
  match_threshold double precision,
  match_count integer,
  p_user_id uuid
)
returns table (
  document_id bigint,
  file_name text,
  summary text,
  chunk_text text,
  page_number int,
  similarity double precision
)
language sql stable
as $$
  select
    e.document_id,
    d.file_name,
    d.summary,
    e.chunk_text,
    e.page_number,
    1 - (e.embedding <=> query_embedding) as similarity
  from public.document_embeddings e
  join public.documents d on d.id = e.document_id
  where d.user_id = p_user_id
    and 1 - (e.embedding <=> query_embedding) > match_threshold
  order by e.embedding <=> query_embedding
  limit match_count;
$$;

-- ---------------------------------------------------------------------
-- 4. Atomic daily usage limits (fixes the read-then-write race where
--    parallel requests could all pass the limit check).
--    Returns the new count, or NULL when the limit is already reached.
-- ---------------------------------------------------------------------
create or replace function public.consume_usage(
  p_user uuid,
  p_kind text,
  p_limit int
)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_today date := (now() at time zone 'utc')::date;
  v_count int;
begin
  if p_kind not in ('chat', 'summary') then
    raise exception 'invalid usage kind: %', p_kind;
  end if;

  insert into daily_usage (user_id, usage_date, chat_count, summary_count)
  values (p_user, v_today, 0, 0)
  on conflict (user_id, usage_date) do nothing;

  if p_kind = 'chat' then
    update daily_usage
       set chat_count = chat_count + 1
     where user_id = p_user and usage_date = v_today and chat_count < p_limit
    returning chat_count into v_count;
  else
    update daily_usage
       set summary_count = summary_count + 1
     where user_id = p_user and usage_date = v_today and summary_count < p_limit
    returning summary_count into v_count;
  end if;

  return v_count;
end;
$$;

-- Give back a reserved unit when the AI call fails.
create or replace function public.refund_usage(p_user uuid, p_kind text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_today date := (now() at time zone 'utc')::date;
begin
  if p_kind = 'chat' then
    update daily_usage set chat_count = greatest(chat_count - 1, 0)
     where user_id = p_user and usage_date = v_today;
  elsif p_kind = 'summary' then
    update daily_usage set summary_count = greatest(summary_count - 1, 0)
     where user_id = p_user and usage_date = v_today;
  end if;
end;
$$;

-- ---------------------------------------------------------------------
-- 5. Admin dashboard: one aggregated query instead of 2 queries per user.
-- ---------------------------------------------------------------------
create or replace function public.admin_user_stats(p_limit int, p_offset int)
returns table (
  id uuid,
  email text,
  is_admin boolean,
  created_at timestamp,
  documents bigint,
  summaries bigint,
  chats bigint,
  storage_bytes bigint
)
language sql stable
security definer
set search_path = public
as $$
  select
    p.id,
    p.email,
    p.is_admin,
    p.created_at,
    (select count(*) from documents d where d.user_id = p.id),
    (select count(*) from documents d where d.user_id = p.id and d.summary is not null),
    (select count(*) from chat_history c where c.user_id = p.id),
    (select coalesce(sum(d.file_size), 0) from documents d where d.user_id = p.id)
  from profiles p
  order by p.created_at desc
  limit p_limit offset p_offset;
$$;

-- ---------------------------------------------------------------------
-- 6. These functions must only be callable by the backend (service role),
--    never directly from a browser with the public anon key.
-- ---------------------------------------------------------------------
revoke execute on function public.consume_usage(uuid, text, int)                         from public, anon, authenticated;
revoke execute on function public.refund_usage(uuid, text)                               from public, anon, authenticated;
revoke execute on function public.admin_user_stats(int, int)                             from public, anon, authenticated;
revoke execute on function public.match_document_chunks(vector, double precision, integer, bigint) from public, anon, authenticated;
revoke execute on function public.match_user_chunks(vector, double precision, integer, uuid)        from public, anon, authenticated;

grant execute on function public.consume_usage(uuid, text, int)                         to service_role;
grant execute on function public.refund_usage(uuid, text)                               to service_role;
grant execute on function public.admin_user_stats(int, int)                             to service_role;
grant execute on function public.match_document_chunks(vector, double precision, integer, bigint) to service_role;
grant execute on function public.match_user_chunks(vector, double precision, integer, uuid)        to service_role;

-- ---------------------------------------------------------------------
-- 7. Enforce "one active PDF per user" in the database, not just in code,
--    so two parallel uploads cannot both succeed.
--    If a user already has 2+ documents this index cannot be created;
--    the block below reports it instead of failing the whole script.
-- ---------------------------------------------------------------------
do $$
begin
  create unique index if not exists documents_one_per_user on public.documents (user_id);
exception when unique_violation then
  raise notice 'Skipped documents_one_per_user: some users already have more than one document. Delete the extras and re-run.';
end $$;

-- ---------------------------------------------------------------------
-- 8. After running this, existing documents have no page numbers.
--    Delete and re-upload your test PDF so it gets page-level citations.
-- ---------------------------------------------------------------------
