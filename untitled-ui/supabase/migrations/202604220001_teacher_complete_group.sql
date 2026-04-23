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
