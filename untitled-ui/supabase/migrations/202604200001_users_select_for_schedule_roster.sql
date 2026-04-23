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
