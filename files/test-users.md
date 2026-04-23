# Usuarios de prueba (seed) — `untitled-ui`

Estos usuarios se crean/actualizan con `npm run seed:users` (ver `untitled-ui/scripts/seed-users.mjs`).

## Credenciales

**Contraseña**

- Por defecto: `SEED_DEFAULT_PASSWORD` en `untitled-ui/.env.local`
- Si no está definida, el script usa: `ChangeMe123!`

**Usuarios**

| Rol | Email | Nombre |
|---|---|---|
| admin | `admin@estudio.com` | Admin Estudio |
| teacher | `profe1@estudio.com` | Profesor Uno |
| teacher | `profe2@estudio.com` | Profesor Dos |
| student | `estudiante1@estudio.com` | Estudiante Uno |
| student | `estudiante2@estudio.com` | Estudiante Dos |
| student | `estudiante3@estudio.com` | Estudiante Tres |

## Notas

- El seed también hace `upsert` en la tabla `public.users` (perfil) con el rol correspondiente.
- Si el usuario ya existía en Supabase Auth, el seed **resetea** su contraseña a `SEED_DEFAULT_PASSWORD`.

## Verificación manual Sprint 3–4 (antes de Sprint 5)

Ejecutar en dos ventanas de navegador (o perfiles) con la app en local o desplegada. Objetivo: cerrar el ciclo **clase → asistencia → estado** según [`11-sprint-plan.md`](11-sprint-plan.md).

1. **Admin** inicia sesión y abre `/admin/monitor`. **Profesor** inicia sesión y abre `/teacher/schedule` (y opcionalmente `/teacher/attendance`).
2. Con admin, programa una **clase grupal** en el horario actual (o dentro de la ventana “clases ahora”) con al menos dos estudiantes inscritos.
3. En el monitor, comprueba que aparece la sección de **asistencia en curso** con **Marcados 0 / N** (o que el contador arranca coherente tras abrir la clase).
4. Como profesor, abre el detalle de esa clase, elige **Dictada**, marca asistencia y **confirma** el cierre. Comprueba:
   - Toast o mensaje con **resumen** (asistentes vs ausentes) en la sesión del profesor.
   - En admin, el feed o toast refleja la clase **completada** y la fila sale del bloque “en curso” cuando corresponde.
5. **Individual:** repetir con una clase individual (marcar completada / no dictada) y verificar badge y realtime en ambas sesiones.
6. **Estudiante** (opcional): abre agenda y comprueba que solo ve sus clases; si marca “no puede asistir” en flujo individual, verificar política según UI vigente.

Si todos los pasos son correctos, se puede pasar a **Sprint 5** (nómina) según la regla del plan de sprints.

## Verificación post-hardening (Fase A del plan QA)

Una vez aplicadas las migraciones `202604280001_attendance_only_when_scheduled.sql` y `202604280002_drop_student_attendance_policies.sql`, comprobar:

1. **A1 — Realtime alumno + grupales:** sesión `estudiante2@estudio.com` con la agenda abierta + sesión `profe1@estudio.com` que cierra una clase grupal donde el alumno está inscrito. El badge del alumno debe actualizarse sin recargar en < 2 s.
2. **A2 — Asistencia con clase no `scheduled`:**
   - Vía API: `curl -X POST /api/classes/{id}/attendance` con sesión profesor sobre una clase ya `completed` → respuesta **HTTP 409** con `{ "error": "La clase no admite asistencia en su estado actual" }`.
   - Vía PostgREST con JWT del profesor (forzando insert directo) → la fila debe ser rechazada por RLS.
3. **A3 — Dictada individual con `cannot_attend`:** registrar `cannot_attend` para un estudiante de una clase individual (vía admin/SQL si la API ya bloquea al estudiante). El profesor abre el drawer; el tile **Dictada** debe estar deshabilitado y mostrar el motivo. Solo se permite confirmar como **No dictada**.
4. **A5 — Estudiante no puede llamar attendance:** sesión `estudiante1@estudio.com`, `POST /api/classes/{id}/attendance` con su propio `studentId` → **HTTP 403** (`No autorizado`). Intento directo a PostgREST → RLS deniega (no existen ya las policies `attendance_records_*_student`).

