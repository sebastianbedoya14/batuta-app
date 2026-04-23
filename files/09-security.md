# Seguridad — Checklist y Reglas

## Modelo de seguridad general

La seguridad se aplica en **tres capas**:
1. **Supabase Auth** — quién está autenticado
2. **Middleware Next.js** — qué rutas puede ver
3. **RLS de Supabase** — qué datos puede leer/escribir

Ninguna capa es suficiente sola. Las tres deben estar activas.

## Middleware de protección de rutas

```typescript
// middleware.ts
import { createServerClient } from '@supabase/ssr';
import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

const ROLE_ROUTES: Record<string, string> = {
  '/admin': 'admin',
  '/teacher': 'teacher',
  '/student': 'student',
};

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Crear cliente Supabase con cookies de la request
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { cookies: { /* ... */ } }
  );

  const { data: { user } } = await supabase.auth.getUser();

  // Rutas públicas — permitir siempre
  if (pathname.startsWith('/login') || pathname === '/') {
    if (user) {
      // Usuario ya autenticado → redirigir a su dashboard
      const { data: profile } = await supabase
        .from('users')
        .select('role')
        .eq('id', user.id)
        .single();
      return NextResponse.redirect(new URL(`/${profile?.role}/dashboard`, request.url));
    }
    return NextResponse.next();
  }

  // Rutas protegidas — verificar autenticación
  if (!user) {
    return NextResponse.redirect(new URL('/login', request.url));
  }

  // Verificar rol para la ruta
  const requiredRole = Object.entries(ROLE_ROUTES).find(
    ([route]) => pathname.startsWith(route)
  )?.[1];

  if (requiredRole) {
    const { data: profile } = await supabase
      .from('users')
      .select('role')
      .eq('id', user.id)
      .single();

    if (profile?.role !== requiredRole) {
      // Redirigir al dashboard correcto, no a 403
      return NextResponse.redirect(new URL(`/${profile?.role}/dashboard`, request.url));
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|api/public).*)'],
};
```

## Reglas de seguridad en API Routes

```typescript
// Patrón obligatorio en TODOS los API Routes sensibles
export async function POST(request: NextRequest) {
  const supabase = createSupabaseServerClient();

  // 1. Verificar autenticación
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });

  // 2. Verificar rol (SIEMPRE desde la DB, nunca del cliente)
  const { data: profile } = await supabase
    .from('users').select('role').eq('id', user.id).single();

  // 3. Verificar permiso específico
  if (profile?.role !== 'teacher' && profile?.role !== 'admin') {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  // 4. Para acciones sobre recursos de otros usuarios, verificar ownership
  const { classId } = await request.json();
  const { data: clase } = await supabase
    .from('scheduled_classes').select('teacher_id').eq('id', classId).single();

  if (profile.role === 'teacher' && clase?.teacher_id !== user.id) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  // 5. Proceder con la acción...
}
```

## Variables de entorno — reglas

| Variable | Expuesta al cliente | Uso |
|----------|--------------------|----|
| `NEXT_PUBLIC_SUPABASE_URL` | ✅ Sí | Cliente y servidor |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | ✅ Sí | Solo operaciones con RLS |
| `SUPABASE_SERVICE_ROLE_KEY` | ❌ NUNCA | Solo server-side, bypasea RLS |
| `ANTHROPIC_API_KEY` | ❌ NUNCA | Solo API Routes |
| `DATABASE_URL` | ❌ NUNCA | Solo Prisma en servidor |
| `RESEND_API_KEY` | ❌ NUNCA | Solo API Routes |
| `TWILIO_AUTH_TOKEN` | ❌ NUNCA | Solo API Routes |

## Checklist de seguridad antes de hacer deploy

- [ ] RLS habilitado en TODAS las tablas
- [ ] Políticas RLS probadas con usuarios de cada rol
- [ ] Variables de entorno secretas no expuestas en `NEXT_PUBLIC_`
- [ ] Middleware cubriendo todas las rutas protegidas
- [ ] API Routes verificando auth + rol en cada endpoint sensible
- [ ] Ownership verificado antes de modificar recursos de otros usuarios
- [ ] Audit log registrando todas las acciones críticas
- [ ] Rate limiting en endpoints de IA (evitar abuso de la API de Claude)
- [ ] Realtime solo habilitado en tablas necesarias (no en audit_log)
- [ ] Service role key NUNCA usada en código del cliente

## Rate limiting para la API de IA

```typescript
// app/api/ai/chat/route.ts — agregar rate limiting
import { rateLimit } from '@/lib/utils/rate-limit';

export async function POST(request: NextRequest) {
  // Limitar a 20 requests por usuario por hora
  const identifier = user?.id ?? request.ip;
  const { success } = await rateLimit(identifier, { limit: 20, window: '1h' });

  if (!success) {
    return NextResponse.json(
      { error: 'Demasiadas solicitudes. Intenta en unos minutos.' },
      { status: 429 }
    );
  }
  // ... continuar
}
```

## Datos sensibles — qué nunca exponer

- Información de nómina de un profesor → otro profesor no puede verla
- Información de paquetes de clases de un estudiante → otro estudiante no puede verla
- Tarifas de pago de los profesores → los estudiantes no deben verlas
- Audit log completo → solo admin
- Información bancaria de profesores → solo admin y el profesor mismo
