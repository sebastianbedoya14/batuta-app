# Plan de Desarrollo por Sprints

Cada sprint cierra un ciclo completo y funcional. No pasar al siguiente
hasta que el anterior esté 100% funcionando en el browser.

---

## Sprint 1 — Base del proyecto (semanas 1-2)
**Objetivo:** Proyecto corriendo, autenticado, con navegación por roles.

### Tareas
- [ ] `npx untitledui@latest init --nextjs` — setup inicial
- [ ] Configurar `theme.css`, `globals.css`, `utils/cx.ts`
- [ ] Estructura de carpetas completa (archivos vacíos donde corresponda)
- [ ] Configurar Supabase Auth y clientes (browser + server)
- [ ] Migración inicial: tabla `users` con rol
- [ ] Middleware de protección de rutas por rol
- [ ] Layouts con Sidebar Navigation de Untitled UI (uno por rol)
- [ ] Dashboards placeholder con nombre de usuario y rol
- [ ] Script de seed: 1 admin, 2 profesores, 2 estudiantes
- [ ] `.env.local.example` con todas las variables documentadas

### Verificación de done
- Login con admin@estudio.com → ve `/admin/dashboard`
- Login con profesor → ve `/teacher/dashboard`
- Login con estudiante → ve `/student/dashboard`
- Intentar acceder a `/admin/*` como profesor → redirige a `/teacher/dashboard`
- Logout funciona desde el header

---

## Sprint 2 — Categorías y agenda básica (semanas 3-4)
**Objetivo:** Admin puede crear clases. Profesor y estudiante pueden verlas.

### Tareas
- [ ] Migraciones: `service_categories`, `scheduled_classes`, `class_group_enrollments`
- [ ] RLS en todas las tablas nuevas
- [ ] CRUD de categorías de servicio (solo admin)
- [ ] Vista de agenda con Calendar de Untitled UI (3 vistas: día, semana, mes)
- [ ] Modal de "Nueva clase" con Form de Untitled UI (react-hook-form + zod)
- [ ] Vista de agenda del profesor (solo sus clases, read-only)
- [ ] Vista de agenda del estudiante (solo sus clases, read-only)
- [ ] ClassStatusBadge con colores de Untitled UI

### Verificación de done
- Admin crea clase individual → aparece en agenda
- Admin crea clase grupal con 3 estudiantes inscritos → aparece para cada uno
- Profesor ve su agenda con sus clases
- Estudiante ve solo sus clases

---

## Sprint 3 — Confirmación de clases y tiempo real (semanas 5-6)
**Objetivo:** Profesor confirma clases. Admin ve los cambios en tiempo real.

### Tareas
- [ ] Endpoint `POST /api/classes/confirm`
- [ ] Endpoint `POST /api/classes/cancel`
- [ ] Endpoint `POST /api/classes/deny` (estudiante)
- [ ] Validador de transiciones: `lib/business/class-transitions.ts`
- [ ] Supabase Realtime habilitado en `scheduled_classes`
- [ ] Hook `useRealtimeClasses.ts`
- [ ] `RealtimeIndicator.tsx` — punto verde/naranja en header
- [ ] Panel `/admin/monitor` con Activity Feed de Untitled UI
- [ ] Metrics cards en el monitor: clases ahora, sin confirmar, disputas
- [ ] Alert sticky de Untitled UI para disputas críticas
- [ ] Card de confirmación para el profesor con botones Confirmar / Cancelar
- [ ] Audit log para cada cambio de estado

### Verificación de done
- Profesor confirma clase → admin ve el evento en su feed en <2 segundos
- Estudiante niega clase → aparece Alert rojo en dashboard del admin sin recargar *(pendiente de producto: no hay flujo `deny` cableado aún; ver auditoría Sprint 3–4)*
- Badge de estado se actualiza en tiempo real en todas las vistas

---

## Sprint 4 — Asistencia grupal y pase de lista (semanas 7-8)
**Objetivo:** Profesor pasa lista en clases grupales. Admin monitorea en vivo.

### Tareas
- [ ] Migración: tabla `attendance_records`
- [ ] RLS en `attendance_records`
- [ ] Índices en `class_id` y `student_id`
- [ ] Endpoint `POST /api/attendance/mark`
- [ ] Endpoint `POST /api/attendance/submit`
- [ ] Endpoint `GET /api/attendance/[classId]`
- [ ] Supabase Realtime habilitado en `attendance_records`
- [ ] Hook `useAttendanceSession.ts`
- [ ] Página `/teacher/attendance/[classId]` con lista de estudiantes + Toggle de UUI
- [ ] Progress indicator de UUI mostrando "X/N marcados"
- [ ] Botón "Confirmar pase de lista" deshabilitado hasta completar
- [ ] Admin ve progreso de asistencia en vivo en el monitor
- [ ] Procesador: `lib/business/attendance-processor.ts`

### Verificación de done (modelo implementado en código)
- Profesor abre asistencia (hub `/teacher/attendance` o confirmación en el drawer de agenda) → admin ve en el monitor la fila de **asistencia en curso** con **Marcados X / N** (N = inscritos activos en la clase grupal), actualizado vía Realtime sobre `attendance_records`.
- Profesor marca estudiantes (presente/ausente en flujo Dictada) → el contador **X / N** del monitor sube en tiempo real conforme existen filas de asistencia.
- Profesor (o admin en “Gestionar clase”) confirma el cierre → la **clase grupal** pasa a `completed` (una sola fila en `scheduled_classes`); el detalle por persona queda en `attendance_records` (`attended` / `absent` / `cannot_attend` según el caso). El profesor ve un resumen en pantalla (toast) con asistentes vs ausentes.
- **Paquetes / `used_classes`:** el consumo automático al cerrar asistencia **no está implementado** en aplicación aún; la vista `/student/balance` muestra paquetes tal como están en base de datos. Cuando exista la regla de negocio y triggers o API de consumo, volver a añadir aquí la verificación de saldos.

---

## Sprint 5 — Nómina quincenal (semanas 9-10)
**Objetivo:** Cálculo automático, aprobación y notificación de nómina.

### Tareas
- [ ] Migraciones: `payroll_periods`, `teacher_payroll`, `teacher_payroll_detail`
- [ ] `lib/business/payroll-calculator.ts`
- [ ] Endpoint `POST /api/payroll/calculate`
- [ ] Endpoint `PATCH /api/payroll/[id]/approve` (`pending` → `approved`)
- [ ] Endpoint `PATCH /api/payroll/[id]/record-payment` (`approved` → `paid`, persiste `paid_at`, método, referencia, notas)
- [ ] Cron job (Vercel Cron) para cierre automático los días 15 y último del mes
- [ ] Vista `/admin/payroll` con tabla de liquidaciones, totales por estado y acciones “Aprobar liquidación” / “Registrar pago”
- [ ] Vista de detalle por profesor con desglose clase a clase y bloque de pago (fecha, método, referencia)
- [ ] Vista `/teacher/payroll` con historial e indicador claro de pago registrado (`paid_at`)
- [ ] Notificaciones in-app: `payroll_approved` al aprobar y `payroll_paid` al registrar pago

### Verificación de done
- Al día 15 del mes, el sistema genera liquidaciones automáticamente
- Admin reconoce la liquidación (`pending` → `approved`) y luego, como paso separado, registra el pago (`approved` → `paid`) con fecha obligatoria
- Profesor ve su liquidación con el detalle clase a clase y, cuando se registra el pago, un badge “Pagado” con la fecha
- Los snapshots de tarifas son correctos aunque cambie la tarifa después

---

## Sprint 6 — IA y notificaciones externas (semanas 11-12)
**Objetivo:** Asistente IA por rol. WhatsApp y email funcionando.

### Tareas
- [ ] `lib/ai/claude.ts`, `lib/ai/chat.ts`, `lib/ai/prompts.ts`, `lib/ai/context.ts`
- [ ] Endpoint `POST /api/ai/chat` con rate limiting
- [ ] Componente `AIChat.tsx` flotante (Messaging de UUI)
- [ ] Integración Resend para emails (recordatorios, liquidaciones)
- [ ] Integración Twilio para WhatsApp (cancelaciones, pagos, disputas)
- [ ] Centro de notificaciones in-app (Notification de UUI)
- [ ] Hook `useRealtimeNotifications.ts`
- [ ] Alertas de saldo bajo (cron cada hora)

### Verificación de done
- Admin pregunta "¿Cuántas clases dio María esta semana?" → respuesta correcta con datos reales
- Profesor pregunta "¿Cuánto me deben esta quincena?" → cálculo correcto
- Al cancelar clase → WhatsApp llega al estudiante en <30 segundos
- Al aprobar nómina → WhatsApp llega al profesor con el monto

---

## Sprint 7 — Pulido, reportes y deploy (semanas 13-14)
**Objetivo:** App lista para producción.

### Tareas
- [ ] Reportes descargables (PDF/Excel): nómina mensual, asistencia por estudiante
- [ ] Vista `/admin/disputes` con historial completo
- [ ] Vista `/admin/reports` con métricas generales
- [ ] Empty states con ilustraciones de Untitled UI
- [ ] Error boundaries y páginas de error 404/500
- [ ] PWA básico para mobile (manifest + service worker)
- [ ] Tests de RLS con usuarios de cada rol
- [ ] Checklist de seguridad completo (ver `09-security.md`)
- [ ] Deploy en Vercel con variables de entorno de producción
- [ ] Supabase: habilitar backups automáticos

### Verificación de done
- App funciona en mobile (responsive con Untitled UI)
- Ningún usuario puede ver datos de otro rol
- Deploy exitoso en Vercel con dominio custom
- Backup de DB configurado

---

## Auditoría Sprint 3–4 (checklist vs código)

Referencia de implementación en el repo `untitled-ui/`. Clasificación: **OK** (coincide o nombre distinto), **Diseño distinto** (misma intención, otra forma), **Falta** (no implementado o solo esquema sin uso en app).

### Sprint 3

| Ítem original | Estado | Dónde / notas |
|---------------|--------|----------------|
| `POST /api/classes/confirm`, `cancel`, `deny` | Diseño distinto | Transiciones unificadas: [`src/app/api/classes/[id]/transition/route.ts`](../untitled-ui/src/app/api/classes/[id]/transition/route.ts), más [`src/app/api/classes/[id]/route.ts`](../untitled-ui/src/app/api/classes/[id]/route.ts) según acción. |
| `lib/business/class-transitions.ts` | Diseño distinto | [`src/lib/schedule/lifecycle.ts`](../untitled-ui/src/lib/schedule/lifecycle.ts) (admin), validación en route y reglas en SQL/RPC. |
| Realtime `scheduled_classes` + `useRealtimeClasses.ts` | OK | Migración [`supabase/migrations/202604180001_sprint3_attendance_realtime.sql`](../untitled-ui/supabase/migrations/202604180001_sprint3_attendance_realtime.sql); hook [`src/hooks/useRealtimeClasses.ts`](../untitled-ui/src/hooks/useRealtimeClasses.ts). |
| `RealtimeIndicator.tsx` | OK (otro nombre) | Indicador en header: [`src/components/realtime/role-layout-header-chrome.tsx`](../untitled-ui/src/components/realtime/role-layout-header-chrome.tsx). |
| `/admin/monitor` + Activity Feed + métricas | OK | [`src/components/admin/admin-monitor-client.tsx`](../untitled-ui/src/components/admin/admin-monitor-client.tsx), [`admin-monitor-metrics-row.tsx`](../untitled-ui/src/components/admin/admin-monitor-metrics-row.tsx). |
| Alert sticky disputas | Falta | No hay alerta dedicada en dashboard admin; estados `pending_resolution` existen en modelo. |
| Card confirmación profesor | OK | [`src/components/schedule/class-confirmation-card.tsx`](../untitled-ui/src/components/schedule/class-confirmation-card.tsx) (integrada con Dictada / asistencia grupal). |
| Audit log por cambio de estado | Falta en app | Tabla `audit_log` en [`supabase/migrations/202604210001_sprint4_full_schema.sql`](../untitled-ui/supabase/migrations/202604210001_sprint4_full_schema.sql); sin escrituras desde `src/`. |
| Estudiante niega clase | Falta / no cableado | Campos y mappers (`studentConfirmation`) sin API/UI de `deny` localizada. |

### Sprint 4

| Ítem original | Estado | Dónde / notas |
|---------------|--------|----------------|
| Migración `attendance_records`, RLS, índices | OK | [`202604180001_sprint3_attendance_realtime.sql`](../untitled-ui/supabase/migrations/202604180001_sprint3_attendance_realtime.sql), evolución en [`202604190001_sprint4_attendance_lifecycle.sql`](../untitled-ui/supabase/migrations/202604190001_sprint4_attendance_lifecycle.sql). |
| `POST/GET /api/attendance/*` | Diseño distinto | REST anidado: [`src/app/api/classes/[id]/attendance/route.ts`](../untitled-ui/src/app/api/classes/[id]/attendance/route.ts). |
| Realtime + `useAttendanceSession.ts` | OK | Publicación en migración Sprint 3; hook [`src/hooks/useAttendanceSession.ts`](../untitled-ui/src/hooks/useAttendanceSession.ts). |
| `/teacher/attendance/[classId]` | Diseño distinto | Hub [`src/app/(teacher)/teacher/attendance/page.tsx`](../untitled-ui/src/app/(teacher)/teacher/attendance/page.tsx) + componente de lista de clases; asistencia también en drawer de agenda. |
| Progress X/N + confirmación | OK | Conteo en monitor; toggles en [`class-confirmation-card.tsx`](../untitled-ui/src/components/schedule/class-confirmation-card.tsx) / [`group-attendance-panel.tsx`](../untitled-ui/src/components/schedule/group-attendance-panel.tsx). |
| Admin ve progreso en vivo | OK | Suscripción `attendance_records` en [`admin-monitor-client.tsx`](../untitled-ui/src/components/admin/admin-monitor-client.tsx). |
| `lib/business/attendance-processor.ts` | Diseño distinto | Lógica en API + RLS + RPC `transition_scheduled_class_by_teacher` / `admin_set`. |
| Verificación antigua (N clases `confirmed`/`no_show` + saldos auto) | Obsoleto vs código | Ver bloque “Verificación de done” actualizado arriba para Sprint 4. |
| Feedback al cerrar pase de lista (resumen) | OK | Toasts en [`class-confirmation-card.tsx`](../untitled-ui/src/components/schedule/class-confirmation-card.tsx) y [`admin-class-management-card.tsx`](../untitled-ui/src/components/schedule/admin-class-management-card.tsx); mensaje de completado en [`useRealtimeClasses.ts`](../untitled-ui/src/hooks/useRealtimeClasses.ts) + actividad en monitor. |
| Vistas `/admin/teachers` y `/student/balance` | OK (MVP) | [`teachers/page.tsx`](../untitled-ui/src/app/(admin)/admin/teachers/page.tsx) (tabla `users`); [`balance/page.tsx`](../untitled-ui/src/app/(student)/student/balance/page.tsx) (`class_packages` + `student_profiles.billing_model`). |

### Regla respecto a Sprint 5

No iniciar nómina (Sprint 5) hasta completar la **verificación manual en navegador** del ciclo clase → asistencia → cierre (`completed` + registros). Lista sugerida: [`test-users.md`](test-users.md) sección “Verificación manual Sprint 3–4”.

---

## Regla de sprints

> **No pasar al Sprint N+1 hasta que el Sprint N esté 100% verificado.**
> Si Cursor hace algo que contradice los documentos base, corrígelo antes de continuar.
> Cada sprint debe terminar con un commit limpio y funcionando.
