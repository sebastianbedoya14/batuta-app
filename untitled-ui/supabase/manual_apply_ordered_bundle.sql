-- =============================================================================
-- BUNDLE: aplicar en Supabase SQL Editor en UN solo Run (o por secciones).
-- Orden: init_users → sprint2_schedule → sprint3_attendance → sprint4_lifecycle
--   → users_select_roster → sprint4_full_schema (202604210001) → teacher_complete_group (202604220001)
-- Si un bloque falla (objeto ya existe), revisa el error; en dev suele ser seguro
-- ejecutar migraciones individuales desde supabase/migrations/ en su lugar.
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

-- --- 202604190001_sprint4_attendance_lifecycle.sql ---
-- Sprint 4: attendance intents (attended/cannot_attend) + student RLS + lifecycle statuses
-- ---------------------------------------------------------------------------
-- attendance_records: widen CHECK, backfill, reason for cannot_attend, student policies
-- ---------------------------------------------------------------------------

alter table public.attendance_records drop constraint if exists attendance_records_status_check;
alter table public.attendance_records add constraint attendance_records_status_check
    check (status in ('present', 'absent', 'late', 'pending', 'attended', 'cannot_attend'));

alter table public.attendance_records drop constraint if exists attendance_records_reason_required;
alter table public.attendance_records add constraint attendance_records_reason_required
    check (
        status <> 'cannot_attend'
        or (notes is not null and length(trim(notes)) > 0)
    );

update public.attendance_records
set status = 'attended'
where status in ('present', 'late');

delete from public.attendance_records
where status = 'pending';

-- Student: insert own row when enrolled (individual or active group enrollment)
drop policy if exists "attendance_records_insert_student" on public.attendance_records;
create policy "attendance_records_insert_student"
    on public.attendance_records
    for insert
    to authenticated
    with check (
        student_id = auth.uid()
        and exists (
            select 1
            from public.scheduled_classes sc
            left join public.class_group_enrollments e
                on e.class_id = sc.id
                and e.student_id = auth.uid()
                and e.is_active = true
            where sc.id = class_id
              and (sc.student_id = auth.uid() or e.student_id is not null)
        )
    );

drop policy if exists "attendance_records_update_student" on public.attendance_records;
create policy "attendance_records_update_student"
    on public.attendance_records
    for update
    to authenticated
    using (student_id = auth.uid())
    with check (student_id = auth.uid());

-- ---------------------------------------------------------------------------
-- scheduled_classes: new lifecycle values + backfill legacy → new
-- ---------------------------------------------------------------------------

alter table public.scheduled_classes drop constraint if exists scheduled_classes_status_check;
alter table public.scheduled_classes add constraint scheduled_classes_status_check
    check (
        status in (
            'scheduled',
            'confirmed',
            'cancelled',
            'makeup_pending',
            'dispute',
            'dispute_resolved',
            'no_show',
            'completed',
            'not_completed',
            'pending_resolution'
        )
    );

update public.scheduled_classes
set status = 'completed'
where status in ('confirmed', 'dispute_resolved');

update public.scheduled_classes
set status = 'pending_resolution'
where status in ('makeup_pending', 'dispute');

update public.scheduled_classes
set status = 'not_completed'
where status = 'no_show';

-- ---------------------------------------------------------------------------
-- RPC: teacher-only lifecycle transitions (RLS otherwise blocks teacher UPDATE)
-- ---------------------------------------------------------------------------

create or replace function public.transition_scheduled_class_by_teacher(
    p_class_id uuid,
    p_action text,
    p_reason text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
    r public.scheduled_classes%rowtype;
begin
    if auth.uid() is null then
        raise exception 'not_authenticated' using errcode = '42501';
    end if;

    if not exists (select 1 from public.users where id = auth.uid() and role = 'teacher') then
        raise exception 'forbidden' using errcode = '42501';
    end if;

    select *
    into r
    from public.scheduled_classes
    where id = p_class_id
    for update;

    if not found then
        raise exception 'not_found' using errcode = 'P0002';
    end if;

    if r.teacher_id <> auth.uid() then
        raise exception 'forbidden' using errcode = '42501';
    end if;

    if r.status <> 'scheduled' then
        raise exception 'invalid_status' using errcode = 'P0001';
    end if;

    if p_action = 'teacher_complete_individual' then
        if r.is_group then
            raise exception 'group_not_allowed' using errcode = 'P0001';
        end if;

        update public.scheduled_classes
        set status = 'completed'
        where id = p_class_id;
    elsif p_action = 'teacher_cancel' then
        if length(trim(coalesce(p_reason, ''))) < 3 then
            raise exception 'reason_required' using errcode = 'P0001';
        end if;

        if r.is_group then
            update public.scheduled_classes
            set
                status = 'cancelled',
                cancelled_by = auth.uid(),
                cancelled_at = now(),
                cancellation_reason = p_reason
            where id = p_class_id;
        else
            update public.scheduled_classes
            set
                status = 'pending_resolution',
                cancelled_by = auth.uid(),
                cancelled_at = now(),
                cancellation_reason = p_reason
            where id = p_class_id;
        end if;
    else
        raise exception 'invalid_action' using errcode = 'P0001';
    end if;
end;
$$;

revoke all on function public.transition_scheduled_class_by_teacher(uuid, text, text) from public;
grant execute on function public.transition_scheduled_class_by_teacher(uuid, text, text) to authenticated;

-- --- 202604200001_users_select_for_schedule_roster.sql ---

-- Allow teachers to read student profiles for classes they teach (nested embeds on enrollments / individual).
-- Allow students to read co-enrollees in the same active group class (roster in UI).

drop policy if exists "users_select_for_schedule_roster" on public.users;
create policy "users_select_for_schedule_roster"
    on public.users
    for select
    to authenticated
    using (
        -- Teacher: students enrolled in my group classes
        exists (
            select 1
            from public.class_group_enrollments cge
            inner join public.scheduled_classes sc on sc.id = cge.class_id
            where cge.student_id = users.id
              and cge.is_active = true
              and sc.teacher_id = auth.uid()
        )
        or
        -- Teacher: student on my individual classes
        exists (
            select 1
            from public.scheduled_classes sc
            where sc.student_id = users.id
              and sc.student_id is not null
              and sc.teacher_id = auth.uid()
        )
        or
        -- Student: co-enrollees in the same active group class
        exists (
            select 1
            from public.class_group_enrollments me
            inner join public.class_group_enrollments peer on peer.class_id = me.class_id
            where me.student_id = auth.uid()
              and me.is_active = true
              and peer.is_active = true
              and peer.student_id = users.id
        )
    );

-- --- 202604210001_sprint4_full_schema.sql ---

-- Sprint 4 (extensión): perfiles, comercial, nómina, notificaciones y audit_log
-- Alineado con files/04-database.mdc — tablas nuevas + índices + RLS idempotente.

-- ---------------------------------------------------------------------------
-- Perfiles
-- ---------------------------------------------------------------------------

create table if not exists public.teacher_profiles (
    id uuid primary key references public.users (id) on delete cascade,
    bio text,
    instruments text[],
    payment_model text not null default 'per_class' check (payment_model in ('per_class', 'fixed_salary')),
    fixed_salary numeric(10, 2),
    bank_name text,
    bank_account text,
    bank_account_type text,
    id_number text,
    created_at timestamptz not null default now()
);

create table if not exists public.student_profiles (
    id uuid primary key references public.users (id) on delete cascade,
    billing_model text not null default 'package' check (billing_model in ('package', 'monthly')),
    parent_name text,
    parent_phone text,
    parent_email text,
    notes text,
    created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Comercial
-- ---------------------------------------------------------------------------

create table if not exists public.class_packages (
    id uuid primary key default gen_random_uuid(),
    student_id uuid not null references public.users (id) on delete cascade,
    total_classes int not null,
    used_classes int not null default 0,
    paid_amount numeric(10, 2) not null,
    paid_at timestamptz,
    expires_at timestamptz,
    is_active boolean not null default true,
    created_by uuid references public.users (id),
    created_at timestamptz not null default now()
);

create table if not exists public.monthly_plans (
    id uuid primary key default gen_random_uuid(),
    student_id uuid not null references public.users (id) on delete cascade,
    service_category_id uuid references public.service_categories (id),
    classes_per_month int not null,
    monthly_price numeric(10, 2) not null,
    start_date date not null,
    end_date date,
    is_active boolean not null default true,
    created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Nómina
-- ---------------------------------------------------------------------------

create table if not exists public.payroll_periods (
    id uuid primary key default gen_random_uuid(),
    period_start date not null,
    period_end date not null,
    status text not null default 'open' check (status in ('open', 'closed', 'approved', 'paid')),
    closed_at timestamptz,
    approved_by uuid references public.users (id),
    approved_at timestamptz,
    created_at timestamptz not null default now()
);

create table if not exists public.teacher_payroll (
    id uuid primary key default gen_random_uuid(),
    period_id uuid not null references public.payroll_periods (id) on delete restrict,
    teacher_id uuid not null references public.users (id) on delete restrict,
    total_classes int not null,
    gross_amount numeric(10, 2) not null,
    status text not null default 'pending' check (status in ('pending', 'approved', 'paid')),
    payment_method text,
    payment_reference text,
    paid_at timestamptz,
    approved_by uuid references public.users (id),
    notes text,
    created_at timestamptz not null default now(),
    unique (period_id, teacher_id)
);

create table if not exists public.teacher_payroll_detail (
    id uuid primary key default gen_random_uuid(),
    payroll_id uuid not null references public.teacher_payroll (id) on delete cascade,
    class_id uuid references public.scheduled_classes (id) on delete set null,
    category_name text not null,
    teacher_rate numeric(10, 2) not null,
    created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Operación
-- ---------------------------------------------------------------------------

create table if not exists public.notifications (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references public.users (id) on delete cascade,
    type text not null,
    title text not null,
    body text not null,
    channel text not null check (channel in ('in_app', 'whatsapp', 'email')),
    status text not null default 'pending' check (status in ('pending', 'sent', 'failed')),
    sent_at timestamptz,
    metadata jsonb,
    created_at timestamptz not null default now()
);

create table if not exists public.audit_log (
    id uuid primary key default gen_random_uuid(),
    actor_id uuid references public.users (id),
    action text not null,
    entity_type text not null,
    entity_id uuid not null,
    before_data jsonb,
    after_data jsonb,
    ip_address text,
    created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Índices (agenda existente ya cubierta en sprint2; solo tablas nuevas)
-- ---------------------------------------------------------------------------

create index if not exists idx_class_packages_student on public.class_packages (student_id);
create index if not exists idx_monthly_plans_student on public.monthly_plans (student_id);
create index if not exists idx_monthly_plans_category on public.monthly_plans (service_category_id);
create index if not exists idx_teacher_payroll_period on public.teacher_payroll (period_id);
create index if not exists idx_teacher_payroll_teacher on public.teacher_payroll (teacher_id);
create index if not exists idx_teacher_payroll_detail_payroll on public.teacher_payroll_detail (payroll_id);
create index if not exists idx_teacher_payroll_detail_class on public.teacher_payroll_detail (class_id);
create index if not exists idx_notifications_user on public.notifications (user_id);
create index if not exists idx_notifications_user_status on public.notifications (user_id, status);
create index if not exists idx_audit_log_entity on public.audit_log (entity_type, entity_id);
create index if not exists idx_audit_log_actor on public.audit_log (actor_id);

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------

alter table public.teacher_profiles enable row level security;
alter table public.student_profiles enable row level security;
alter table public.class_packages enable row level security;
alter table public.monthly_plans enable row level security;
alter table public.payroll_periods enable row level security;
alter table public.teacher_payroll enable row level security;
alter table public.teacher_payroll_detail enable row level security;
alter table public.notifications enable row level security;
alter table public.audit_log enable row level security;

-- teacher_profiles
drop policy if exists "teacher_profiles_select_own_or_admin" on public.teacher_profiles;
create policy "teacher_profiles_select_own_or_admin"
    on public.teacher_profiles
    for select
    to authenticated
    using (
        id = auth.uid()
        or exists (select 1 from public.users u where u.id = auth.uid() and u.role = 'admin')
    );

drop policy if exists "teacher_profiles_write_admin" on public.teacher_profiles;
create policy "teacher_profiles_write_admin"
    on public.teacher_profiles
    for all
    to authenticated
    using (exists (select 1 from public.users u where u.id = auth.uid() and u.role = 'admin'))
    with check (exists (select 1 from public.users u where u.id = auth.uid() and u.role = 'admin'));

-- student_profiles
drop policy if exists "student_profiles_select_own_or_admin" on public.student_profiles;
create policy "student_profiles_select_own_or_admin"
    on public.student_profiles
    for select
    to authenticated
    using (
        id = auth.uid()
        or exists (select 1 from public.users u where u.id = auth.uid() and u.role = 'admin')
    );

drop policy if exists "student_profiles_write_admin" on public.student_profiles;
create policy "student_profiles_write_admin"
    on public.student_profiles
    for all
    to authenticated
    using (exists (select 1 from public.users u where u.id = auth.uid() and u.role = 'admin'))
    with check (exists (select 1 from public.users u where u.id = auth.uid() and u.role = 'admin'));

-- class_packages
drop policy if exists "class_packages_select_own_or_admin" on public.class_packages;
create policy "class_packages_select_own_or_admin"
    on public.class_packages
    for select
    to authenticated
    using (
        student_id = auth.uid()
        or exists (select 1 from public.users u where u.id = auth.uid() and u.role = 'admin')
    );

drop policy if exists "class_packages_write_admin" on public.class_packages;
create policy "class_packages_write_admin"
    on public.class_packages
    for all
    to authenticated
    using (exists (select 1 from public.users u where u.id = auth.uid() and u.role = 'admin'))
    with check (exists (select 1 from public.users u where u.id = auth.uid() and u.role = 'admin'));

-- monthly_plans
drop policy if exists "monthly_plans_select_own_or_admin" on public.monthly_plans;
create policy "monthly_plans_select_own_or_admin"
    on public.monthly_plans
    for select
    to authenticated
    using (
        student_id = auth.uid()
        or exists (select 1 from public.users u where u.id = auth.uid() and u.role = 'admin')
    );

drop policy if exists "monthly_plans_write_admin" on public.monthly_plans;
create policy "monthly_plans_write_admin"
    on public.monthly_plans
    for all
    to authenticated
    using (exists (select 1 from public.users u where u.id = auth.uid() and u.role = 'admin'))
    with check (exists (select 1 from public.users u where u.id = auth.uid() and u.role = 'admin'));

-- payroll_periods (solo admin)
drop policy if exists "payroll_periods_admin_all" on public.payroll_periods;
create policy "payroll_periods_admin_all"
    on public.payroll_periods
    for all
    to authenticated
    using (exists (select 1 from public.users u where u.id = auth.uid() and u.role = 'admin'))
    with check (exists (select 1 from public.users u where u.id = auth.uid() and u.role = 'admin'));

-- teacher_payroll: profesor lee la suya; admin todo
drop policy if exists "teacher_payroll_select_own_or_admin" on public.teacher_payroll;
create policy "teacher_payroll_select_own_or_admin"
    on public.teacher_payroll
    for select
    to authenticated
    using (
        teacher_id = auth.uid()
        or exists (select 1 from public.users u where u.id = auth.uid() and u.role = 'admin')
    );

drop policy if exists "teacher_payroll_write_admin" on public.teacher_payroll;
create policy "teacher_payroll_write_admin"
    on public.teacher_payroll
    for insert
    to authenticated
    with check (exists (select 1 from public.users u where u.id = auth.uid() and u.role = 'admin'));

drop policy if exists "teacher_payroll_update_admin" on public.teacher_payroll;
create policy "teacher_payroll_update_admin"
    on public.teacher_payroll
    for update
    to authenticated
    using (exists (select 1 from public.users u where u.id = auth.uid() and u.role = 'admin'))
    with check (exists (select 1 from public.users u where u.id = auth.uid() and u.role = 'admin'));

drop policy if exists "teacher_payroll_delete_admin" on public.teacher_payroll;
create policy "teacher_payroll_delete_admin"
    on public.teacher_payroll
    for delete
    to authenticated
    using (exists (select 1 from public.users u where u.id = auth.uid() and u.role = 'admin'));

-- teacher_payroll_detail: profesor vía payroll propio; admin todo
drop policy if exists "teacher_payroll_detail_select" on public.teacher_payroll_detail;
create policy "teacher_payroll_detail_select"
    on public.teacher_payroll_detail
    for select
    to authenticated
    using (
        exists (select 1 from public.users u where u.id = auth.uid() and u.role = 'admin')
        or exists (
            select 1
            from public.teacher_payroll tp
            where tp.id = teacher_payroll_detail.payroll_id
              and tp.teacher_id = auth.uid()
        )
    );

drop policy if exists "teacher_payroll_detail_write_admin" on public.teacher_payroll_detail;
create policy "teacher_payroll_detail_write_admin"
    on public.teacher_payroll_detail
    for all
    to authenticated
    using (exists (select 1 from public.users u where u.id = auth.uid() and u.role = 'admin'))
    with check (exists (select 1 from public.users u where u.id = auth.uid() and u.role = 'admin'));

-- notifications
drop policy if exists "notifications_select_own_or_admin" on public.notifications;
create policy "notifications_select_own_or_admin"
    on public.notifications
    for select
    to authenticated
    using (
        user_id = auth.uid()
        or exists (select 1 from public.users u where u.id = auth.uid() and u.role = 'admin')
    );

drop policy if exists "notifications_update_own_or_admin" on public.notifications;
create policy "notifications_update_own_or_admin"
    on public.notifications
    for update
    to authenticated
    using (
        user_id = auth.uid()
        or exists (select 1 from public.users u where u.id = auth.uid() and u.role = 'admin')
    )
    with check (
        user_id = auth.uid()
        or exists (select 1 from public.users u where u.id = auth.uid() and u.role = 'admin')
    );

drop policy if exists "notifications_insert_admin" on public.notifications;
create policy "notifications_insert_admin"
    on public.notifications
    for insert
    to authenticated
    with check (exists (select 1 from public.users u where u.id = auth.uid() and u.role = 'admin'));

drop policy if exists "notifications_delete_admin" on public.notifications;
create policy "notifications_delete_admin"
    on public.notifications
    for delete
    to authenticated
    using (exists (select 1 from public.users u where u.id = auth.uid() and u.role = 'admin'));

-- audit_log: solo admin lectura; sin políticas de escritura para authenticated (service_role bypass)
drop policy if exists "audit_log_select_admin" on public.audit_log;
create policy "audit_log_select_admin"
    on public.audit_log
    for select
    to authenticated
    using (exists (select 1 from public.users u where u.id = auth.uid() and u.role = 'admin'));

-- --- 202604220001_teacher_complete_group.sql ---

-- Teacher: mark group class as completed after attendance (Dictada grupal).

create or replace function public.transition_scheduled_class_by_teacher(
    p_class_id uuid,
    p_action text,
    p_reason text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
    r public.scheduled_classes%rowtype;
begin
    if auth.uid() is null then
        raise exception 'not_authenticated' using errcode = '42501';
    end if;

    if not exists (select 1 from public.users where id = auth.uid() and role = 'teacher') then
        raise exception 'forbidden' using errcode = '42501';
    end if;

    select *
    into r
    from public.scheduled_classes
    where id = p_class_id
    for update;

    if not found then
        raise exception 'not_found' using errcode = 'P0002';
    end if;

    if r.teacher_id <> auth.uid() then
        raise exception 'forbidden' using errcode = '42501';
    end if;

    if r.status <> 'scheduled' then
        raise exception 'invalid_status' using errcode = 'P0001';
    end if;

    if p_action = 'teacher_complete_individual' then
        if r.is_group then
            raise exception 'group_not_allowed' using errcode = 'P0001';
        end if;

        update public.scheduled_classes
        set status = 'completed'
        where id = p_class_id;
    elsif p_action = 'teacher_complete_group' then
        if not r.is_group then
            raise exception 'group_required' using errcode = 'P0001';
        end if;

        update public.scheduled_classes
        set status = 'completed'
        where id = p_class_id;
    elsif p_action = 'teacher_cancel' then
        if length(trim(coalesce(p_reason, ''))) < 3 then
            raise exception 'reason_required' using errcode = 'P0001';
        end if;

        if r.is_group then
            update public.scheduled_classes
            set
                status = 'cancelled',
                cancelled_by = auth.uid(),
                cancelled_at = now(),
                cancellation_reason = p_reason
            where id = p_class_id;
        else
            update public.scheduled_classes
            set
                status = 'pending_resolution',
                cancelled_by = auth.uid(),
                cancelled_at = now(),
                cancellation_reason = p_reason
            where id = p_class_id;
        end if;
    else
        raise exception 'invalid_action' using errcode = 'P0001';
    end if;
end;
$$;

revoke all on function public.transition_scheduled_class_by_teacher(uuid, text, text) from public;
grant execute on function public.transition_scheduled_class_by_teacher(uuid, text, text) to authenticated;
