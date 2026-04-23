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
