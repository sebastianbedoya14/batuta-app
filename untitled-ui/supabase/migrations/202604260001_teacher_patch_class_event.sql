-- Allow teacher to patch basic event fields (scheduled_at, duration, location, notes)
-- in the same interaction as status transition (Dictada / No dictada).

create or replace function public.teacher_patch_scheduled_class_event(
    p_class_id uuid,
    p_scheduled_at timestamptz default null,
    p_duration_minutes int default null,
    p_location text default null,
    p_notes text default null,
    p_cancellation_reason text default null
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

    if r.status not in ('scheduled', 'completed', 'cancelled', 'not_completed', 'pending_resolution') then
        raise exception 'invalid_status' using errcode = 'P0001';
    end if;

    if p_scheduled_at is null and p_duration_minutes is null and p_location is null and p_notes is null and p_cancellation_reason is null then
        return;
    end if;

    if p_cancellation_reason is not null and r.status not in ('cancelled', 'pending_resolution') then
        raise exception 'reason_not_allowed' using errcode = 'P0001';
    end if;

    if p_cancellation_reason is not null and length(trim(p_cancellation_reason)) < 3 then
        raise exception 'reason_required' using errcode = 'P0001';
    end if;

    update public.scheduled_classes
    set
        scheduled_at = coalesce(p_scheduled_at, scheduled_at),
        duration_minutes = coalesce(p_duration_minutes, duration_minutes),
        location = coalesce(p_location, location),
        notes = coalesce(p_notes, notes),
        cancellation_reason = coalesce(p_cancellation_reason, cancellation_reason)
    where id = p_class_id;
end;
$$;

revoke all on function public.teacher_patch_scheduled_class_event(uuid, timestamptz, int, text, text, text) from public;
grant execute on function public.teacher_patch_scheduled_class_event(uuid, timestamptz, int, text, text, text) to authenticated;

