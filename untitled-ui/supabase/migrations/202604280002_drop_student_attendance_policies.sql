-- Hardening QA (Fase A · A5): el estudiante NO escribe en `attendance_records`.
-- La asistencia la registra el profesor (o el admin) desde la UI/API.
-- Defensa en profundidad: eliminar las políticas de INSERT/UPDATE para estudiante.
-- La política de SELECT del estudiante (sus propias filas) se conserva para que pueda
-- consultar su asistencia en pantallas de lectura.

drop policy if exists "attendance_records_insert_student" on public.attendance_records;
drop policy if exists "attendance_records_update_student" on public.attendance_records;
