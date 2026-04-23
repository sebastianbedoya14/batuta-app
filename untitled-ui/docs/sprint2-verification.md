# Verificación Sprint 2 — Cierre (calendario, categorías, edición de clases)

Usuarios de prueba: `npm run seed:users` (`scripts/seed-users.mjs`). Contraseña: `SEED_DEFAULT_PASSWORD` en `.env.local` o `ChangeMe123!`.

Antes de probar: migración `supabase/migrations/202604160001_sprint2_schedule.sql` aplicada en Supabase; `npm run seed:users` ejecutado.

## V1 — Clase individual en agenda

1. Login **admin** (`admin@estudio.com`).
2. Ir a **Agenda** (`/admin/schedule`).
3. **Nueva clase**: categoría **individual**, profesor, estudiante, fecha dentro del rango visible (día/semana/mes).
4. Comprobar que la clase aparece en **mes**, **semana** y **día** (navegar pestañas).
5. Login **profesor** asignado: `/teacher/schedule` — debe verse la misma clase.
6. Login **estudiante** asignado: `/student/schedule` — debe verse la misma clase.

## V2 — Clase grupal con 3 estudiantes

1. Admin: crear categoría **grupal** si no existe; **Nueva clase** grupal con **3** estudiantes inscritos.
2. Login cada uno de **estudiante1 / estudiante2 / estudiante3**: cada uno debe ver la clase en su agenda.
3. Profesor asignado: debe ver la clase.

## V3 — Profesor solo sus clases

1. Login profesor con clases asignadas a otro profesor en DB (si existen): no deben listarse.
2. En `/teacher/schedule` no debe aparecer el botón **Nueva clase**.

## V4 — Estudiante solo sus clases

1. Login estudiante: no ve clases individuales de otros; en grupales solo las inscritas.
2. No hay acciones Editar / Eliminar (solo admin con `allowClassManagement`).

## V5 — CRUD categorías

1. Admin `/admin/categories`: **crear** categoría.
2. **Editar** (modal): cambiar nombre/precios/modalidad; guardar.
3. **Desactivar** y **Reactivar**.
4. Intentar cambiar **formato** de individual → grupal (o al revés) cuando existan clases futuras incompatibles: el API debe responder **409** y el modal mostrar error.

## V6 — Editar clase (solo `scheduled`)

1. Admin: abrir una clase **programada** desde el calendario → **Editar** → cambiar hora/sala/notas → **Guardar**.
2. Simular en SQL una clase con `status <> 'scheduled'` y comprobar que **PATCH** `/api/classes/[id]` devuelve **409** (o que la UI no ofrece Editar).

## V7 — Eliminar clase programada

1. Admin: detalle de clase programada → **Eliminar** → confirmar.
2. La clase desaparece de la agenda; inscripciones grupales en cascada eliminadas con la fila de clase.

## UX extra

- Vista **móvil** (&lt; md): al cargar o redimensionar a estrecho, la vista debe pasar a **día** si estaba en semana/mes.
- **Ver lista**: alterna la lista textual bajo el calendario.
