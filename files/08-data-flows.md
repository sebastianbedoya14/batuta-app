# Flujos de Datos y Eventos en Tiempo Real

**Nota (implementación actual, Sprint 3–4):** los endpoints genéricos `POST /api/classes/confirm`, `POST /api/attendance/mark`, etc., del texto histórico abajo se sustituyeron en el código por rutas anidadas `POST /api/classes/{id}/transition` y `POST /api/classes/{id}/attendance`. El cierre de una clase grupal deja **una** fila `scheduled_classes` en estado `completed` y el detalle por estudiante en `attendance_records`. El consumo automático de paquetes (`class_packages.used_classes`) **aún no** está enlazado a ese cierre en la aplicación. Ver [`11-sprint-plan.md`](11-sprint-plan.md) (auditoría Sprint 3–4).

## Flujo 1 — Confirmación de clase individual

```
Profesor toca "Confirmar clase"
    → POST /api/classes/confirm { classId }
    → Server verifica: auth.uid() === clase.teacher_id
    → Valida transición: scheduled → confirmed ✓
    → UPDATE scheduled_classes SET status='confirmed', confirmed_by_teacher_at=now()
    → INSERT audit_log { action: 'class.confirmed', ... }
    → Supabase Realtime emite evento UPDATE a:
        - Canal admin-monitor (admin ve en su activity feed)
        - Canal student-{studentId} (estudiante recibe notificación)
    → POST /api/notifications/send { userId: studentId, type: 'CLASS_CONFIRMED' }
    → Cliente del profesor recibe confirmación → UI actualiza badge a "Confirmada"
```

## Flujo 2 — Pase de lista en clase grupal (sede)

```
Profesor abre /teacher/attendance/[classId]
    → Server Component carga lista de enrolled students
    → Se crea canal Realtime: attendance-{classId}
    → Admin ve en su monitor: "Asistencia en progreso: [clase]"

Profesor marca cada estudiante (Toggle presente/ausente):
    → POST /api/attendance/mark { classId, studentId, status: 'present' | 'absent' | 'late' }
    → Server: INSERT/UPDATE attendance_records
    → Supabase Realtime emite a:
        - Canal admin-monitor (admin ve progreso en vivo: "5/8 marcados")
        - Canal student-{studentId} (estudiante ve su asistencia)

Profesor toca "Confirmar pase de lista":
    → POST /api/attendance/submit { classId }
    → Server procesa todos los attendance_records:
        - 'present' → UPDATE scheduled_classes status='confirmed' (por enrollment)
                    → INCREMENTA used_classes en class_packages
                    → GENERA entrada en teacher_payroll_detail
        - 'absent'/'late' → UPDATE scheduled_classes status='no_show' (por enrollment)
    → Notificaciones en bulk a todos los padres
    → Admin ve en monitor: "Pase de lista completo: [clase] — 6 presentes, 2 ausentes"
```

## Flujo 3 — Disputa

```
Estudiante niega clase confirmada por el profesor:
    → POST /api/classes/dispute { classId, reason }
    → Server verifica: auth.uid() === clase.student_id
    → Valida transición: confirmed → dispute ✓
    → UPDATE scheduled_classes SET status='dispute', dispute_reason=...
    → INSERT audit_log

    → Supabase Realtime emite CRITICAL a:
        - Canal admin-monitor (aparece Alert rojo sticky)
        - Canal teacher-{teacherId} (profesor ve notificación)

    → Admin ve en su dashboard: ⚠️ DISPUTA ABIERTA [clase] [Resolver]

Admin resuelve:
    → POST /api/classes/dispute/resolve { classId, resolution, teacherPaid: boolean }
    → UPDATE scheduled_classes SET status='dispute_resolved', dispute_resolution=...
    → Si teacherPaid: INCLUYE la clase en el próximo cálculo de nómina
    → INSERT audit_log
    → Notificaciones al profesor y estudiante con la resolución
```

## Flujo 4 — Cierre de quincena y nómina

```
Cron job se ejecuta el día 15 y último día del mes:
    → lib/business/payroll-calculator.ts
    → Por cada profesor activo:
        - SELECT clases WHERE status IN ('confirmed', 'dispute_resolved')
          AND scheduled_at BETWEEN period_start AND period_end
          AND teacher_id = profesor.id
        - Calcula gross_amount = SUM(teacher_rate) [desde el snapshot]
        - INSERT teacher_payroll { period_id, teacher_id, total_classes, gross_amount }
        - INSERT teacher_payroll_detail por cada clase (con snapshots)
    → INSERT notifications para cada profesor: "Tu liquidación está lista"
    → Realtime emite a cada canal teacher-{id}: actualización de estado

Admin reconoce la liquidación (paso 1):
    → PATCH /api/payroll/[id]/approve { notes? }
    → UPDATE teacher_payroll SET status='approved', approved_by=<admin>
    → INSERT notifications (type='payroll_approved'): "Tu liquidación fue aprobada"

Admin registra el pago (paso 2, cuando efectivamente se pagó):
    → PATCH /api/payroll/[id]/record-payment { paidAt, paymentMethod?, paymentReference?, notes? }
    → UPDATE teacher_payroll SET status='paid', paid_at=paidAt, payment_method=..., payment_reference=...
    → INSERT notifications (type='payroll_paid'): "Tu pago fue registrado"

WhatsApp / email externos quedan fuera del alcance de Sprint 5 (ver Sprint 6).
```

## Flujo 5 — Alerta de saldo bajo

```
Trigger en DB (o cron cada hora):
    SELECT student_id, (total_classes - used_classes) as remaining
    FROM class_packages
    WHERE is_active = true AND (total_classes - used_classes) <= 2

    → Para cada estudiante con saldo bajo:
        → POST /api/notifications/send { type: 'LOW_BALANCE', ... }
        → WhatsApp al padre/estudiante
        → In-app al admin (para que pueda hacer seguimiento)
```

## Eventos Realtime — mapa completo

| Tabla | Evento DB | Canal receptor | Acción en UI |
|-------|-----------|---------------|-------------|
| `scheduled_classes` | UPDATE status → `confirmed` | admin, student | Badge verde, activity feed |
| `scheduled_classes` | UPDATE status → `cancelled` | admin, teacher, student | Badge rojo, alert |
| `scheduled_classes` | UPDATE status → `dispute` | admin, teacher | Alert CRÍTICO sticky (admin), notificación (teacher) |
| `scheduled_classes` | UPDATE status → `dispute_resolved` | admin, teacher, student | Resolución visible |
| `scheduled_classes` | UPDATE status → `makeup_pending` | admin | Badge amarillo, tarea pendiente |
| `attendance_records` | INSERT / UPDATE | admin (monitor), student | Progreso de pase de lista en vivo |
| `teacher_payroll` | INSERT | teacher | Notificación "Tu liquidación está lista" |
| `teacher_payroll` | UPDATE status → `approved` | teacher | Notificación `payroll_approved` "Tu liquidación fue aprobada" |
| `teacher_payroll` | UPDATE status → `paid` | teacher | Notificación `payroll_paid` "Tu pago fue registrado" (badge + `paid_at` visible) |
| `notifications` | INSERT | user específico | Campana con badge en header |

## Canales Realtime por actor

```typescript
// Admin — escucha TODO
channel: 'admin-monitor'
filters: ninguno (ve todos los cambios)

// Profesor — solo sus clases y asistencia
channel: `teacher-${teacherId}`
filters: scheduled_classes.teacher_id = teacherId

// Estudiante — solo sus clases y asistencia
channel: `student-${studentId}`
filters: scheduled_classes.student_id = studentId
         OR class_group_enrollments.student_id = studentId
```

## Reglas de idempotencia

Los endpoints deben ser idempotentes — si el mismo request llega dos veces (por retry), el resultado debe ser el mismo:

```typescript
// Confirmar clase: si ya está 'confirmed', retornar 200 sin error
// Marcar asistencia: usar INSERT ... ON CONFLICT DO UPDATE
// Calcular nómina: verificar si ya existe teacher_payroll para ese período antes de insertar
```
