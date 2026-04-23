-- Hardening QA (Fase A · A2): refuerzo en RLS de `attendance_records`.
-- Las políticas de INSERT y UPDATE para profesor/admin sólo deben permitir filas cuando
-- la clase asociada está en estado `scheduled`. La validación equivalente en la API
-- vive en src/app/api/classes/[id]/attendance/route.ts (devuelve 409).

drop policy if exists "attendance_records_insert" on public.attendance_records;
create policy "attendance_records_insert"
    on public.attendance_records
    for insert
    to authenticated
    with check (
        (
            exists (select 1 from public.users u where u.id = auth.uid() and u.role = 'admin')
            or exists (
                select 1
                from public.scheduled_classes sc
                where sc.id = class_id
                  and sc.teacher_id = auth.uid()
            )
        )
        and exists (
            select 1
            from public.scheduled_classes sc2
            where sc2.id = class_id
              and sc2.status = 'scheduled'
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
        (
            exists (select 1 from public.users u where u.id = auth.uid() and u.role = 'admin')
            or exists (
                select 1
                from public.scheduled_classes sc
                where sc.id = class_id
                  and sc.teacher_id = auth.uid()
            )
        )
        and exists (
            select 1
            from public.scheduled_classes sc2
            where sc2.id = class_id
              and sc2.status = 'scheduled'
        )
    );
