-- Sprint 3: attendance_records + Realtime publication + RLS

-- ---------------------------------------------------------------------------
-- attendance_records (one row per student per class)
-- ---------------------------------------------------------------------------

create table if not exists public.attendance_records (
    id uuid primary key default gen_random_uuid(),
    class_id uuid not null references public.scheduled_classes (id) on delete cascade,
    student_id uuid not null references public.users (id),
    status text not null default 'pending' check (status in ('present', 'absent', 'late', 'pending')),
    marked_by uuid references public.users (id),
    marked_at timestamptz not null default now(),
    notes text,
    created_at timestamptz not null default now(),
    unique (class_id, student_id)
);

create index if not exists idx_attendance_records_class on public.attendance_records (class_id);
create index if not exists idx_attendance_records_student on public.attendance_records (student_id);

alter table public.attendance_records enable row level security;

drop policy if exists "attendance_records_select" on public.attendance_records;
create policy "attendance_records_select"
    on public.attendance_records
    for select
    to authenticated
    using (
        exists (select 1 from public.users u where u.id = auth.uid() and u.role = 'admin')
        or student_id = auth.uid()
        or exists (
            select 1
            from public.scheduled_classes sc
            where sc.id = attendance_records.class_id
              and sc.teacher_id = auth.uid()
        )
    );

drop policy if exists "attendance_records_insert" on public.attendance_records;
create policy "attendance_records_insert"
    on public.attendance_records
    for insert
    to authenticated
    with check (
        exists (select 1 from public.users u where u.id = auth.uid() and u.role = 'admin')
        or exists (
            select 1
            from public.scheduled_classes sc
            where sc.id = class_id
              and sc.teacher_id = auth.uid()
        )
    );

drop policy if exists "attendance_records_update" on public.attendance_records;
create policy "attendance_records_update"
    on public.attendance_records
    for update
    to authenticated
    using (
        exists (select 1 from public.users u where u.id = auth.uid() and u.role = 'admin')
        or exists (
            select 1
            from public.scheduled_classes sc
            where sc.id = attendance_records.class_id
              and sc.teacher_id = auth.uid()
        )
    )
    with check (
        exists (select 1 from public.users u where u.id = auth.uid() and u.role = 'admin')
        or exists (
            select 1
            from public.scheduled_classes sc
            where sc.id = class_id
              and sc.teacher_id = auth.uid()
        )
    );

drop policy if exists "attendance_records_delete_admin" on public.attendance_records;
create policy "attendance_records_delete_admin"
    on public.attendance_records
    for delete
    to authenticated
    using (exists (select 1 from public.users u where u.id = auth.uid() and u.role = 'admin'));

-- ---------------------------------------------------------------------------
-- Supabase Realtime: add tables to supabase_realtime publication
-- ---------------------------------------------------------------------------

do $pub$
begin
    begin
        execute 'alter publication supabase_realtime add table public.scheduled_classes';
    exception when others then
        if sqlerrm not ilike '%already%' and sqlerrm not ilike '%duplicate%' then
            raise;
        end if;
    end;
    begin
        execute 'alter publication supabase_realtime add table public.attendance_records';
    exception when others then
        if sqlerrm not ilike '%already%' and sqlerrm not ilike '%duplicate%' then
            raise;
        end if;
    end;
    begin
        execute 'alter publication supabase_realtime add table public.class_group_enrollments';
    exception when others then
        if sqlerrm not ilike '%already%' and sqlerrm not ilike '%duplicate%' then
            raise;
        end if;
    end;
end
$pub$;
