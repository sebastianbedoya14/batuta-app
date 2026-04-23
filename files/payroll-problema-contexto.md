# Contexto del problema — Nómina, liquidaciones y alineación negocio–producto (Batuta)

Este documento consolida **el problema que el equipo busca resolver** o delinear: qué hace hoy el producto, qué expectativas tiene el negocio del estudio de música, dónde hay brechas, qué riesgos existen y qué decisiones de producto quedan pendientes. Sirve como **brief de contexto** para diseño, ingeniería y operación.

---

## 1. Qué es Batuta en este alcance

- Aplicación **Next.js** (`untitled-ui/`) con **Supabase** (Auth, Postgres, RLS).
- Roles: **admin**, **teacher**, **student**.
- Módulo relevante: **nómina / liquidaciones** (Sprint 5), con vistas admin y profesor, APIs y cálculo por período.

---

## 2. Estado actual del módulo de nómina (técnico-resumido)

### 2.1 Datos principales

| Tabla / concepto | Rol |
|------------------|-----|
| `payroll_periods` | Un período de liquidación (rango de fechas + estado del período). |
| `teacher_payroll` | Una fila por **profesor y período**: totales, `status` (`pending` → `approved` → `paid`), `paid_at`, método/referencia/notas, `approved_by`. |
| `teacher_payroll_detail` | Detalle **clase a clase** con snapshot de `teacher_rate` y categoría. |

### 2.2 Flujo operativo ya implementado (dos pasos semánticos)

1. **Liquidación reconocida**: admin pasa de `pending` a **`approved`** (`PATCH /api/payroll/[id]/approve`). No implica que el dinero ya se haya transferido.
2. **Pago registrado**: admin pasa de `approved` a **`paid`** y persiste fecha y metadata opcional (`PATCH /api/payroll/[id]/record-payment`).

Notificaciones in-app distintas: `payroll_approved` vs `payroll_paid`.

### 2.3 Cómo se calcula hoy el monto (`payroll-calculator.ts`)

- Se consideran clases en `scheduled_classes` con **`status = 'completed'`** y `scheduled_at` dentro del rango del período (límites en ISO resueltos por la API).
- El monto por clase viene de **`service_categories.teacher_rate`** al momento del cálculo y se **congela** en `teacher_payroll_detail` (snapshot).
- Clases **grupales**: por simplicidad MVP, **una sola vez por evento dictado** (no por estudiante asistente).

**Importante:** el documento `files/08-data-flows.md` en un tramo histórico menciona otros estados para el SELECT del cron; la **fuente de verdad del código** usa `completed` en `untitled-ui/src/lib/business/payroll-calculator.ts`. Cualquier alineación de documentación debe partir del código.

### 2.4 Idempotencia al “calcular” un período

- `POST /api/payroll/calculate` rechaza **409** si ya existe un `payroll_periods` con el **mismo par exacto** `period_start` + `period_end`.
- Rangos **solapados pero distintos** (p. ej. 01–15 vs 01–30 vs 01–17) generan **períodos distintos**. No hay fusión automática en servidor por solapamiento.

### 2.5 UX observada (problema de pantalla)

- La página `/admin/payroll` lista **todos los períodos** (hasta un límite de consulta) como **tarjetas apiladas**, cada una con resumen y tabla si hay filas.
- Cada vez que se crea un período nuevo con fechas distintas, **crece el scroll** y puede haber **solapamiento conceptual** entre rangos (misma quincena “vista” de formas distintas).
- Los totales “Por aprobar / Por pagar / Pagado” compiten visualmente con el rango de fechas; en móvil o pantallas estrechas la **jerarquía** se debilita.
- Objetivo de mejora UX (planificado, no necesariamente ya desplegado): acordeón, compactar períodos vacíos, avisos de solapamiento, mejor formato de montos, sin romper APIs en una primera fase.

---

## 3. Primer eje del problema de negocio: dos tipos de profesor

En **base de datos** (`teacher_profiles`) ya existen campos orientados a dos modelos:

- `payment_model`: `'per_class' | 'fixed_salary'`
- `fixed_salary`: monto cuando aplica salario fijo.

**Brecha crítica:** el motor de nómina **no lee** `payment_model` ni `fixed_salary`. Solo agrega por clases `completed` × tarifa de categoría.

### 3.1 Consecuencias en producto

| Perfil | Expectativa de negocio típica | Comportamiento actual aproximado |
|--------|-------------------------------|----------------------------------|
| **Contratista (por clase)** | Pago ligado a clases dictadas y a reglas de ingreso del estudio. | Coherente con “sumar clases completadas”. |
| **Salario fijo** | Monto por período (o regla de prorrateo) **aunque no haya clases** o con narrativa distinta. | Puede **no aparecer** en la liquidación si no hay clases `completed` en el rango; o aparecer solo por clases, **subrepresentando** el fijo real. |

Riesgo: el admin o el profesor **cree** que el perfil “fijo” gobierna el cálculo cuando **solo está almacenado**, no aplicado en `calculateForPeriod`.

---

## 4. Segundo eje del problema de negocio: paquete / mensualidad del alumno

### 4.1 Regla verbal del negocio (según conversación)

- En general el alumno paga por **paquete** o **mensualidad**.
- Ese producto puede **reponerse**; si **no se repone**, el estudio **deja de percibir** ese ingreso.
- La intención operativa: eso **debería reflejarse** (o al menos estar alineado) con lo que **se le paga al profesor contratista** — no solo “¿se dictó la clase?”.

### 4.2 Qué hace hoy el cálculo

- El cálculo actual responde a: **“¿hubo clase completada en el rango?”** y **“¿cuál es la tarifa docente de la categoría?”**.
- **No** incorpora explícitamente, en el motor de nómina, una condición del tipo: **“¿la clase estaba cubierta por paquete/mensualidad vigente y pagada?”**

### 4.3 Por qué importa (producto y confianza)

- **Desalineación estudio–profesor:** el profesor ve liquidación por clases; si el estudio no cobró por falta de reposición, pueden chocar la **percepción de justicia** y el **flujo de caja real** frente a lo que el sistema sugiere pagar.
- **Transparencia:** sin una etiqueta o motivo (“no pagable: alumno sin cobertura”), sube el **soporte** y las disputas informales.
- **Clases grupales:** hay que definir si el pago al profesor depende de **todos** los inscritos, de **al menos uno**, o de un prorrateo — el MVP actual simplifica el evento, no la cobranza por alumno.

### 4.4 Dirección de solución “de negocio” recomendada (sin imponer implementación)

1. **Documentar una definición única** de **“clase pagable al profesor contratista”** (ej.: dictada + cobertura de pago en el momento X, más excepciones explícitas como cortesía).
2. **Separar conceptos:** cobro al alumno / consumo / liquidación al profesor — aunque luego se automaticen con las mismas tablas.
3. **Fases en producto:** transparencia (mostrar motivo por clase) antes o en paralelo a endurecer el motor de cálculo; evitar cambiar números sin comunicación en UI.

---

## 5. Tercer eje: saturación de información y períodos duplicados “conceptualmente”

- Cada cálculo con fechas nuevas añade una **tarjeta-período** más.
- Períodos **sin liquidaciones** ocupan espacio similar a los que tienen tabla.
- Solapamiento de rangos (01–15, 01–30, 01–17) **no es bug de idempotencia** (el sistema permite rangos distintos), pero **sí es problema de UX y de gobernanza de datos** si el equipo no pretendía tantos cortes.

Mitigación planificada (bajo riesgo de romper backend): acordeón, resumen compacto para vacíos, aviso de solapamiento en cliente, deep link cuando el API devuelve 409 con `periodId`.

---

## 6. Riesgos si se avanza sin cerrar reglas

| Riesgo | Descripción |
|--------|-------------|
| **Doble pago o huecos** | Añadir “fijo” o “solo si alumno pagó” sin matriz de casos → errores en quincenas puntuales. |
| **Expectativa vs código** | Configurar `fixed_salary` en perfil y asumir que la nómina lo respeta. |
| **RLS y auditoría** | Cambiar quién puede ver o editar motivos de “no pagable” sin trazabilidad. |
| **Alcance legal** | El MVP es operativo; nómina legal, cotizaciones y retenciones pueden estar fuera del software — hay que explicitarlo a usuarios internos. |

---

## 7. Referencias rápidas en el repositorio

- Cálculo: `untitled-ui/src/lib/business/payroll-calculator.ts`
- API calcular: `untitled-ui/src/app/api/payroll/calculate/route.ts`
- API aprobar / registrar pago: `untitled-ui/src/app/api/payroll/[id]/approve/route.ts`, `.../record-payment/route.ts`
- Lista admin: `untitled-ui/src/app/(admin)/admin/payroll/page.tsx`
- Profesor: `untitled-ui/src/app/(teacher)/teacher/payroll/page.tsx`
- Esquema nómina y `teacher_profiles`: `untitled-ui/supabase/migrations/202604210001_sprint4_full_schema.sql` (y bundle manual si aplica)
- Flujo documentado (revisar alineación con código): `files/08-data-flows.md`
- Plan de sprint: `files/11-sprint-plan.md`

---

## 8. Resumen en una frase

**El problema que se busca resolver no es solo “mejorar la pantalla de nómina”, sino alinear el producto con un modelo de negocio mixto (contratista vs fijo) y con la realidad del cobro al alumno (paquete/mensualidad y reposición), mientras se mantiene un flujo de liquidación y pago registrado claro y auditable — hoy el motor implementado es esencialmente “por clase completada según tarifa de categoría”, y los demás matices están definidos solo parcialmente en datos o en conversación, no en la regla de cálculo central.**

---

*Documento generado para contexto compartido del equipo. Actualizar cuando se cierren políticas de negocio o cuando cambie el contrato del API / del calculador.*
