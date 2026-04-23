-- =============================================================================
-- SNAPSHOT SPRINT 3 (congelado) — NO MODIFICAR
-- Fecha de corte: 2026-04-18
-- Restauración / referencia: estado DB equivalente a aplicar en orden:
--   202604140001_init_users.sql
--   202604160001_sprint2_schedule.sql
--   202604180001_sprint3_attendance_realtime.sql
-- No incluye Sprint 4 ni posteriores.
-- =============================================================================

-- --- 202604140001_init_users.sql ---

create extension if not exists "pgcrypto";

create table if not exists public.users (
    id uuid primary key references auth.users (id) on delete cascade,
    email text unique not null,
    full_name text not null,
    role text not null check (role in ('admin', 'teacher', 'student')),
    is_active boolean not null default true,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

alter table public.users enable row level security;

drop policy if exists "users_select_own_profile" on public.users;
create policy "users_select_own_profile"
on public.users
for select
to authenticated
using (auth.uid() = id);

drop policy if exists "users_update_own_profile" on public.users;
create policy "users_update_own_profile"
on public.users
for update
to authenticated
using (auth.uid() = id)
with check (auth.uid() = id);

-- --- 202604160001_sprint2_schedule.sql ---

-- Sprint 2: service_categories, scheduled_classes, class_group_enrollments + RLS
-- Admin read all users (for selects). Class creation via SECURITY DEFINER RPC (atomic).

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table if not exists public.service_categories (
    id uuid primary key default gen_random_uuid(),
    name text not null,
    format text not null check (format in ('individual', 'group')),
    modality text not null check (modality in ('in_studio', 'at_home')),
    discipline text,
    student_price numeric(10, 2) not null,
    teacher_rate numeric(10, 2) not null,
    is_active boolean not null default true,
    created_at timestamptz not null default now()
);

create table if not exists public.scheduled_classes (
    id uuid primary key default gen_random_uuid(),
    teacher_id uuid not null references public.users (id),
    student_id uuid references public.users (id),
    service_category_id uuid not null references public.service_categories (id),
    scheduled_at timestamptz not null,
    duration_minutes int not null default 60,
    location text,
    notes text,
    is_recurring boolean not null default false,
    recurrence_rule text,
    parent_class_id uuid references public.scheduled_classes (id),
    class_type text not null default 'regular' check (class_type in ('regular', 'makeup')),
    is_group boolean not null default false,
    max_students int,
    status text not null default 'scheduled' check (
        status in (
            'scheduled',
            'confirmed',
            'cancelled',
            'makeup_pending',
            'dispute',
            'dispute_resolved',
            'no_show'
        )
    ),
    confirmed_by_teacher_at timestamptz,
    confirmed_by_student_at timestamptz,
    student_confirmation text check (student_confirmation in ('confirmed', 'denied')),
    cancelled_by uuid references public.users (id),
    cancelled_at timestamptz,
    cancellation_reason text,
    dispute_reason text,
    dispute_resolved_by uuid references public.users (id),
    dispute_resolved_at timestamptz,
    dispute_resolution text,
    teacher_paid boolean not null default false,
    created_by uuid references public.users (id),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create table if not exists public.class_group_enrollments (
    id uuid primary key default gen_random_uuid(),
    class_id uuid not null references public.scheduled_classes (id) on delete cascade,
    student_id uuid not null references public.users (id),
    enrolled_at timestamptz not null default now(),
    enrolled_by uuid references public.users (id),
    is_active boolean not null default true,
    unique (class_id, student_id)
);

-- ---------------------------------------------------------------------------
-- Indexes (agenda + joins)
-- ---------------------------------------------------------------------------

create index if not exists idx_scheduled_classes_teacher on public.scheduled_classes (teacher_id);
create index if not exists idx_scheduled_classes_student on public.scheduled_classes (student_id);
create index if not exists idx_scheduled_classes_status on public.scheduled_classes (status);
create index if not exists idx_scheduled_classes_scheduled_at on public.scheduled_classes (scheduled_at);
create index if not exists idx_scheduled_classes_category on public.scheduled_classes (service_category_id);
create index if not exists idx_class_group_enrollments_class on public.class_group_enrollments (class_id);
create index if not exists idx_class_group_enrollments_student on public.class_group_enrollments (student_id);

-- ---------------------------------------------------------------------------
-- Triggers: updated_at + student_id vs is_group
-- ---------------------------------------------------------------------------

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
    new.updated_at = now();
    return new;
end;
$$;

drop trigger if exists tr_scheduled_classes_updated_at on public.scheduled_classes;
create trigger tr_scheduled_classes_updated_at
    before update on public.scheduled_classes
    for each row
    execute procedure public.set_updated_at();

create or replace function public.scheduled_classes_check_group_student()
returns trigger
language plpgsql
as $$
begin
    if new.is_group = false and new.student_id is null then
        raise exception 'scheduled_classes: individual class requires student_id';
    end if;
    if new.is_group = true and new.student_id is not null then
        raise exception 'scheduled_classes: group class must have null student_id';
    end if;
    return new;
end;
$$;

drop trigger if exists tr_scheduled_classes_group_student on public.scheduled_classes;
create trigger tr_scheduled_classes_group_student
    before insert or update on public.scheduled_classes
    for each row
    execute procedure public.scheduled_classes_check_group_student();

-- ---------------------------------------------------------------------------
-- RPC: admin creates class + optional group enrollments (atomic)
-- ---------------------------------------------------------------------------

create or replace function public.create_scheduled_class(
    p_teacher_id uuid,
    p_service_category_id uuid,
    p_scheduled_at timestamptz,
    p_duration_minutes int,
    p_location text,
    p_notes text,
    p_is_group boolean,
    p_student_id uuid,
    p_max_students int,
    p_class_type text,
    p_parent_class_id uuid,
    p_enrolled_student_ids uuid[]
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
    v_class_id uuid;
    v_cat_format text;
    v_class_type text;
begin
    if auth.uid() is null then
        raise exception 'not_authenticated' using errcode = '42501';
    end if;

    if not exists (select 1 from public.users where id = auth.uid() and role = 'admin') then
        raise exception 'forbidden' using errcode = '42501';
    end if;

    select sc.format
    into v_cat_format
    from public.service_categories sc
    where sc.id = p_service_category_id
      and sc.is_active = true;

    if v_cat_format is null then
        raise exception 'invalid_or_inactive_category';
    end if;

    if p_is_group then
        if v_cat_format <> 'group' then
            raise exception 'category_format_must_be_group';
        end if;
        if p_student_id is not null then
            raise exception 'group_class_student_id_must_be_null';
        end if;
        if p_enrolled_student_ids is null or coalesce(array_length(p_enrolled_student_ids, 1), 0) < 1 then
            raise exception 'group_class_requires_enrollments';
        end if;
    else
        if v_cat_format <> 'individual' then
            raise exception 'category_format_must_be_individual';
        end if;
        if p_student_id is null then
            raise exception 'individual_class_requires_student_id';
        end if;
    end if;

    if p_class_type is null or btrim(p_class_type) = '' then
        v_class_type := 'regular';
    elsif lower(btrim(p_class_type)) in ('regular', 'makeup') then
        v_class_type := lower(btrim(p_class_type));
    else
        raise exception 'invalid_class_type';
    end if;

    insert into public.scheduled_classes (
        teacher_id,
        student_id,
        service_category_id,
        scheduled_at,
        duration_minutes,
        location,
        notes,
        is_group,
        max_students,
        class_type,
        parent_class_id,
        status,
        created_by
    )
    values (
        p_teacher_id,
        case when p_is_group then null else p_student_id end,
        p_service_category_id,
        p_scheduled_at,
        coalesce(p_duration_minutes, 60),
        p_location,
        p_notes,
        p_is_group,
        p_max_students,
        v_class_type,
        p_parent_class_id,
        'scheduled',
        auth.uid()
    )
    returning id into v_class_id;

    if p_is_group then
        insert into public.class_group_enrollments (class_id, student_id, enrolled_by)
        select v_class_id, sid, auth.uid()
        from unnest(p_enrolled_student_ids) as sid;
    end if;

    return v_class_id;
end;
$$;

revoke all on function public.create_scheduled_class(
    uuid, uuid, timestamptz, int, text, text, boolean, uuid, int, text, uuid, uuid[]
) from public;

grant execute on function public.create_scheduled_class(
    uuid, uuid, timestamptz, int, text, text, boolean, uuid, int, text, uuid, uuid[]
) to authenticated;

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------

alter table public.service_categories enable row level security;
alter table public.scheduled_classes enable row level security;
alter table public.class_group_enrollments enable row level security;

-- service_categories
drop policy if exists "service_categories_select_authenticated" on public.service_categories;
create policy "service_categories_select_authenticated"
    on public.service_categories
    for select
    to authenticated
    using (
        is_active = true
        or exists (select 1 from public.users u where u.id = auth.uid() and u.role = 'admin')
    );

drop policy if exists "service_categories_insert_admin" on public.service_categories;
create policy "service_categories_insert_admin"
    on public.service_categories
    for insert
    to authenticated
    with check (exists (select 1 from public.users u where u.id = auth.uid() and u.role = 'admin'));

drop policy if exists "service_categories_update_admin" on public.service_categories;
create policy "service_categories_update_admin"
    on public.service_categories
    for update
    to authenticated
    using (exists (select 1 from public.users u where u.id = auth.uid() and u.role = 'admin'))
    with check (exists (select 1 from public.users u where u.id = auth.uid() and u.role = 'admin'));

-- scheduled_classes
drop policy if exists "scheduled_classes_select" on public.scheduled_classes;
create policy "scheduled_classes_select"
    on public.scheduled_classes
    for select
    to authenticated
    using (
        exists (select 1 from public.users u where u.id = auth.uid() and u.role = 'admin')
        or teacher_id = auth.uid()
        or student_id = auth.uid()
        or exists (
            select 1
            from public.class_group_enrollments cge
            where cge.class_id = scheduled_classes.id
              and cge.student_id = auth.uid()
              and cge.is_active = true
        )
    );

drop policy if exists "scheduled_classes_insert_admin" on public.scheduled_classes;
create policy "scheduled_classes_insert_admin"
    on public.scheduled_classes
    for insert
    to authenticated
    with check (exists (select 1 from public.users u where u.id = auth.uid() and u.role = 'admin'));

drop policy if exists "scheduled_classes_update_admin" on public.scheduled_classes;
create policy "scheduled_classes_update_admin"
    on public.scheduled_classes
    for update
    to authenticated
    using (exists (select 1 from public.users u where u.id = auth.uid() and u.role = 'admin'))
    with check (exists (select 1 from public.users u where u.id = auth.uid() and u.role = 'admin'));

drop policy if exists "scheduled_classes_delete_admin" on public.scheduled_classes;
create policy "scheduled_classes_delete_admin"
    on public.scheduled_classes
    for delete
    to authenticated
    using (exists (select 1 from public.users u where u.id = auth.uid() and u.role = 'admin'));

-- class_group_enrollments
drop policy if exists "class_group_enrollments_select" on public.class_group_enrollments;
create policy "class_group_enrollments_select"
    on public.class_group_enrollments
    for select
    to authenticated
    using (
        exists (select 1 from public.users u where u.id = auth.uid() and u.role = 'admin')
        or student_id = auth.uid()
        or exists (
            select 1
            from public.scheduled_classes sc
            where sc.id = class_group_enrollments.class_id
              and sc.teacher_id = auth.uid()
        )
    );

drop policy if exists "class_group_enrollments_insert_admin" on public.class_group_enrollments;
create policy "class_group_enrollments_insert_admin"
    on public.class_group_enrollments
    for insert
    to authenticated
    with check (exists (select 1 from public.users u where u.id = auth.uid() and u.role = 'admin'));

drop policy if exists "class_group_enrollments_update_admin" on public.class_group_enrollments;
create policy "class_group_enrollments_update_admin"
    on public.class_group_enrollments
    for update
    to authenticated
    using (exists (select 1 from public.users u where u.id = auth.uid() and u.role = 'admin'))
    with check (exists (select 1 from public.users u where u.id = auth.uid() and u.role = 'admin'));

drop policy if exists "class_group_enrollments_delete_admin" on public.class_group_enrollments;
create policy "class_group_enrollments_delete_admin"
    on public.class_group_enrollments
    for delete
    to authenticated
    using (exists (select 1 from public.users u where u.id = auth.uid() and u.role = 'admin'));

-- users: admin can read all rows (for teacher/student pickers)
drop policy if exists "users_select_admin" on public.users;
create policy "users_select_admin"
    on public.users
    for select
    to authenticated
    using (exists (select 1 from public.users u where u.id = auth.uid() and u.role = 'admin'));

-- --- 202604180001_sprint3_attendance_realtime.sql ---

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
