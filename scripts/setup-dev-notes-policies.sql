-- 为没有登录流程的开发项目开放默认工作区的笔记读写权限。
begin;

alter table public.notes enable row level security;
grant select, insert, update on public.notes to anon;

create policy dev_notes_read on public.notes
  for select to anon using (workspace_id = 1);

create policy dev_notes_create on public.notes
  for insert to anon with check (workspace_id = 1);

-- 重命名、软删除和协同正文持久化都使用更新操作。
create policy dev_notes_update on public.notes
  for update to anon using (workspace_id = 1) with check (workspace_id = 1);

commit;
