# Arquitectura del Sistema

## Estructura de carpetas completa

```
studio-app/
├── .cursor/rules/              ← reglas para Cursor (01 al 06)
├── docs/                       ← documentación de referencia (07 al 11)
├── app/
│   ├── (auth)/
│   │   ├── login/page.tsx
│   │   └── layout.tsx
│   ├── (admin)/
│   │   ├── monitor/page.tsx    ← PRIORIDAD: panel tiempo real
│   │   ├── schedule/page.tsx
│   │   ├── teachers/
│   │   ├── students/
│   │   ├── payroll/
│   │   ├── disputes/page.tsx
│   │   ├── reports/
│   │   ├── categories/
│   │   └── layout.tsx
│   ├── (teacher)/
│   │   ├── schedule/page.tsx
│   │   ├── attendance/
│   │   │   └── [classId]/page.tsx  ← pase de lista
│   │   ├── payroll/page.tsx
│   │   └── layout.tsx
│   ├── (student)/
│   │   ├── schedule/page.tsx
│   │   ├── balance/page.tsx
│   │   └── layout.tsx
│   └── api/
│       ├── ai/chat/route.ts
│       ├── classes/
│       │   ├── confirm/route.ts
│       │   ├── cancel/route.ts
│       │   └── dispute/route.ts
│       ├── attendance/
│       │   ├── submit/route.ts     ← procesa el pase de lista completo
│       │   └── mark/route.ts       ← marca un estudiante individual
│       ├── payroll/
│       │   ├── calculate/route.ts
│       │   └── approve/route.ts
│       └── notifications/send/route.ts
├── components/
│   ├── admin/
│   │   ├── LiveMonitorPanel.tsx    ← panel tiempo real
│   │   ├── ActivityFeedLive.tsx    ← activity feed con Realtime
│   │   ├── DisputeResolver.tsx
│   │   ├── PayrollSummaryTable.tsx
│   │   └── ScheduleEditor.tsx
│   ├── teacher/
│   │   ├── AgendaView.tsx
│   │   ├── AttendanceSheet.tsx     ← pase de lista grupal
│   │   ├── ClassConfirmCard.tsx
│   │   └── PayrollView.tsx
│   ├── student/
│   │   ├── UpcomingClasses.tsx
│   │   ├── BalanceWidget.tsx
│   │   └── AttendanceHistory.tsx
│   └── shared/
│       ├── AIChat.tsx              ← chat flotante con Claude
│       ├── ClassStatusBadge.tsx
│       ├── RealtimeIndicator.tsx   ← punto verde/naranja de conexión
│       ├── NotificationBell.tsx
│       └── ConfirmDialog.tsx
├── lib/
│   ├── ai/
│   │   ├── claude.ts
│   │   ├── chat.ts
│   │   ├── prompts.ts
│   │   └── context.ts
│   ├── db/
│   │   ├── supabase.ts             ← clientes servidor y browser
│   │   └── queries/
│   │       ├── classes.ts
│   │       ├── attendance.ts       ← NUEVO
│   │       ├── payroll.ts
│   │       └── students.ts
│   ├── realtime/
│   │   ├── client.ts               ← canales por rol
│   │   └── events.ts               ← tipos de eventos
│   ├── business/
│   │   ├── class-transitions.ts    ← validador de estados
│   │   ├── attendance-processor.ts ← procesa pase de lista
│   │   ├── payroll-calculator.ts
│   │   └── notifications.ts
│   └── utils/
│       ├── dates.ts
│       └── formatters.ts
├── types/
│   ├── database.ts                 ← generados por Supabase
│   ├── business.ts                 ← tipos de dominio
│   └── api.ts
├── hooks/
│   ├── useRealtimeClasses.ts
│   ├── useAttendanceSession.ts     ← NUEVO
│   ├── usePayroll.ts
│   └── useAIChat.ts
├── utils/
│   ├── cx.ts                       ← wrapper de tailwind-merge para UUI
│   └── is-react-component.ts       ← utility de UUI
├── styles/
│   ├── globals.css
│   └── theme.css                   ← tokens de Untitled UI
├── prisma/schema.prisma
├── supabase/
│   ├── migrations/
│   └── rls-policies.sql
└── middleware.ts                   ← protección de rutas por rol
```

## Flujo de datos general

```
Browser (Client Component)
    ↓ fetch
API Route (Next.js server)
    ↓ verifica auth + rol con Supabase
    ↓ llama lib/business/ para validar
    ↓ escribe en DB via Prisma
    ↓ DB dispara evento Realtime
    ↓ cron job / trigger → notificaciones
    ↑ responde al cliente
Browser actualiza UI optimísticamente
    ↑ Supabase Realtime confirma el cambio
    ↑ Otros clientes suscritos reciben el delta
```

## Decisiones de arquitectura clave

### Por qué Supabase Realtime y no WebSockets custom
- Integración nativa con PostgreSQL — cualquier cambio en la DB llega al cliente automáticamente
- RLS se aplica también a las suscripciones Realtime — un profesor nunca recibe eventos de otro profesor
- Sin infraestructura adicional — Supabase lo maneja

### Por qué Untitled UI y no shadcn/ui
- Componentes más completos (calendarios, activity feeds, métricas) — menos código custom
- Consistencia visual profesional lista para usar
- Basado en React Aria — accesibilidad incluida sin trabajo extra
- Compatible con Tailwind v4

### Por qué snapshots en nómina
- Las tarifas pueden cambiar. Si `teacher_payroll_detail` guardara una FK a `service_categories`,
  un cambio de tarifa alteraría el historial de pagos pasado retroactivamente.
- El snapshot `teacher_rate` congela el valor en el momento de la liquidación.

### Por qué no API abierta todavía
- El sistema es interno — no hay terceros que necesiten acceder
- La integración con IA se hace via API Routes propias, no exponiendo Supabase directamente
- En el futuro: API pública con tokens por si se necesita integrar con otros sistemas

## Variables de entorno requeridas

```env
# Supabase
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=          ← NUNCA exponer en cliente

# Prisma
DATABASE_URL=                        ← URL directa a PostgreSQL de Supabase

# Anthropic
ANTHROPIC_API_KEY=                   ← NUNCA exponer en cliente

# Resend (email)
RESEND_API_KEY=

# Twilio (WhatsApp)
TWILIO_ACCOUNT_SID=
TWILIO_AUTH_TOKEN=
TWILIO_WHATSAPP_FROM=               ← ej: whatsapp:+14155238886

# App
NEXT_PUBLIC_APP_URL=                 ← ej: https://studio.tudominio.com
```
