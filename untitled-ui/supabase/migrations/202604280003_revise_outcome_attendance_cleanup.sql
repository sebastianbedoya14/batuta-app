-- Hardening QA (Fase A · A7): al revisar el resultado de una clase cerrada y pasarlo
-- a "no dictada", deben eliminarse las filas previas de attendance_records para no
-- dejar datos huérfanos que ya no corresponden al outcome final.
--
-- - teacher_revise_closed_class_outcome: extendida con delete previo dentro del mismo
--   bloque transaccional (atómico).
-- - admin_revise_class (server-side): la limpieza equivalente se realiza desde
--   src/app/api/classes/[id]/transition/route.ts (no atómica estricta; ver nota allí).

create or replace function public.teacher_revise_closed_class_outcome(
    p_class_id uuid,
    p_outcome text,
    p_description text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
    r public.scheduled_classes%rowtype;
    d text := lower(trim(coalesce(p_outcome, '')));
    desc_trim text := trim(coalesce(p_description, ''));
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

    if r.status not in ('completed', 'cancelled', 'pending_resolution', 'not_completed') then
        raise exception 'invalid_status' using errcode = 'P0001';
    end if;

    if d not in ('dictada', 'no_dictada') then
        raise exception 'invalid_outcome' using errcode = 'P0001';
    end if;

    if d = 'no_dictada' and length(desc_trim) < 3 then
        raise exception 'reason_required' using errcode = 'P0001';
    end if;

    if d = 'dictada' then
        update public.scheduled_classes
        set
            status = 'completed',
            notes = nullif(desc_trim, ''),
            cancellation_reason = null,
            cancelled_by = null,
            cancelled_at = null
        where id = p_class_id;
    else
        -- Limpieza atómica: las filas de asistencia dejan de tener sentido cuando la
        -- clase pasa a "no dictada". Se borran antes del cambio de estado.
        delete from public.attendance_records
        where class_id = p_class_id;

        if r.is_group then
            update public.scheduled_classes
            set
                status = 'cancelled',
                cancelled_by = auth.uid(),
                cancelled_at = now(),
                cancellation_reason = desc_trim
            where id = p_class_id;
        else
            update public.scheduled_classes
            set
                status = 'pending_resolution',
                cancelled_by = auth.uid(),
                cancelled_at = now(),
                cancellation_reason = desc_trim
            where id = p_class_id;
        end if;
    end if;
end;
$$;

revoke all on function public.teacher_revise_closed_class_outcome(uuid, text, text) from public;
grant execute on function public.teacher_revise_closed_class_outcome(uuid, text, text) to authenticated;
