# Contratos de API

Todos los endpoints usan JSON. Todos requieren autenticación vía cookie de sesión de Supabase.
Los errores siempre retornan `{ error: string }`.

---

## Clases

### POST /api/classes/confirm
Confirma que una clase individual se realizó.
- **Quién puede:** `teacher` (solo sus clases), `admin`
```typescript
// Request
{ classId: string }

// Response 200
{ success: true; class: ScheduledClass }

// Errores
401 No autorizado
403 No es tu clase
409 Transición inválida (ej: ya está confirmed)
```

### POST /api/classes/cancel
Cancela una clase. El profesor notifica al admin; el admin cancela directamente.
- **Quién puede:** `teacher` (solo sus clases), `admin`
```typescript
// Request
{ classId: string; reason: string }

// Response 200
{ success: true; class: ScheduledClass }
```

### POST /api/classes/deny
El estudiante niega una clase que el profesor ya confirmó → genera disputa.
- **Quién puede:** `student` (solo sus clases), `admin`
```typescript
// Request
{ classId: string; reason: string }

// Response 200
{ success: true; class: ScheduledClass } // class.status = 'dispute'
```

### POST /api/classes/dispute/resolve
Admin resuelve una disputa.
- **Quién puede:** `admin` únicamente
```typescript
// Request
{ classId: string; resolution: string; teacherPaid: boolean }

// Response 200
{ success: true; class: ScheduledClass }
```

### POST /api/classes/schedule (admin only)
Agenda una clase nueva o reposición.
```typescript
// Request
{
  teacherId: string;
  studentId?: string;           // null para grupales
  serviceCategoryId: string;
  scheduledAt: string;          // ISO 8601
  durationMinutes?: number;
  location?: string;
  isGroup?: boolean;
  classType?: 'regular' | 'makeup';
  parentClassId?: string;       // si es makeup, referencia la cancelada
  enrolledStudentIds?: string[]; // para clases grupales
}

// Response 201
{ success: true; class: ScheduledClass }
```

---

## Asistencia

### POST /api/attendance/mark
Marca la asistencia de un estudiante individual durante el pase de lista.
- **Quién puede:** `teacher` (solo sus clases), `admin`
```typescript
// Request
{ classId: string; studentId: string; status: 'present' | 'absent' | 'late'; notes?: string }

// Response 200
{ success: true; record: AttendanceRecord }
// Supabase Realtime emite el cambio automáticamente
```

### POST /api/attendance/submit
Finaliza el pase de lista y procesa todos los estados.
- **Quién puede:** `teacher` (solo sus clases), `admin`
```typescript
// Request
{ classId: string }

// Response 200
{
  success: true;
  summary: {
    present: number;
    absent: number;
    late: number;
    processedAt: string;
  }
}
// Efectos: actualiza scheduled_classes por enrollment, actualiza saldos de paquetes
```

### GET /api/attendance/[classId]
Obtiene el registro de asistencia de una clase.
- **Quién puede:** `teacher` (solo sus clases), `admin`
```typescript
// Response 200
{
  class: ScheduledClass;
  enrolledStudents: User[];
  records: AttendanceRecord[];
  isComplete: boolean;
}
```

---

## Nómina

### POST /api/payroll/calculate
Calcula la nómina del período actual (o un período específico).
- **Quién puede:** `admin` únicamente
```typescript
// Request
{ periodId?: string } // si no se pasa, usa el período actual abierto

// Response 200
{
  period: PayrollPeriod;
  summaries: {
    teacherId: string;
    teacherName: string;
    totalClasses: number;
    grossAmount: number;
    details: PayrollDetail[];
  }[];
}
```

### PATCH /api/payroll/approve
Aprueba y registra el pago de la nómina de un profesor.
- **Quién puede:** `admin` únicamente
```typescript
// Request
{
  payrollId: string;
  paymentMethod: string;
  paymentReference: string;
  notes?: string;
}

// Response 200
{ success: true; payroll: TeacherPayroll }
// Efecto: notificación WhatsApp al profesor
```

---

## IA

### POST /api/ai/chat
Envía un mensaje al asistente IA con contexto del usuario autenticado.
- **Quién puede:** cualquier usuario autenticado
```typescript
// Request
{
  messages: { role: 'user' | 'assistant'; content: string }[];
}

// Response 200
{ reply: string }

// Rate limit: 20 requests por hora por usuario
```

---

## Notificaciones

### GET /api/notifications
Obtiene las notificaciones in-app del usuario autenticado.
```typescript
// Response 200
{
  notifications: Notification[];
  unreadCount: number;
}
```

### PATCH /api/notifications/[id]/read
Marca una notificación como leída.
```typescript
// Response 200
{ success: true }
```

---

## Tipos TypeScript de dominio

```typescript
// types/business.ts

export type ClassStatus =
  | 'scheduled' | 'confirmed' | 'cancelled'
  | 'makeup_pending' | 'dispute' | 'dispute_resolved' | 'no_show';

export type AttendanceStatus = 'present' | 'absent' | 'late' | 'pending';

export interface ScheduledClass {
  id: string;
  teacherId: string;
  studentId: string | null;
  serviceCategoryId: string;
  scheduledAt: string;
  durationMinutes: number;
  status: ClassStatus;
  isGroup: boolean;
  classType: 'regular' | 'makeup';
  parentClassId: string | null;
  confirmedByTeacherAt: string | null;
  confirmedByStudentAt: string | null;
  studentConfirmation: 'confirmed' | 'denied' | null;
  disputeReason: string | null;
  disputeResolution: string | null;
  createdAt: string;
  updatedAt: string;
  // Relations
  teacher?: User;
  student?: User;
  serviceCategory?: ServiceCategory;
}

export interface AttendanceRecord {
  id: string;
  classId: string;
  studentId: string;
  status: AttendanceStatus;
  markedBy: string | null;
  markedAt: string | null;
  notes: string | null;
  createdAt: string;
}

export interface TeacherPayroll {
  id: string;
  periodId: string;
  teacherId: string;
  totalClasses: number;
  grossAmount: number;
  status: 'pending' | 'approved' | 'paid';
  paidAt: string | null;
  createdAt: string;
}
```
