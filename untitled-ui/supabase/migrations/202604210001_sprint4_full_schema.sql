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
