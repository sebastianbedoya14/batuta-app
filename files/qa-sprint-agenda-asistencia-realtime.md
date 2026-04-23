# Informe de QA — Agenda, asistencia, estados de clase y realtime

**Alcance:** revisión estática del código en `untitled-ui` (APIs, migraciones RLS, drawer, confirmación/edición post-cierre, hooks de Realtime y flujos de asistencia).  
**Fecha de referencia:** abril 2026.  
**Nota:** no sustituye pruebas E2E en navegador; los hallazgos están trazados a archivos y políticas concretas.

---

## Resumen ejecutivo

| Severidad | Cantidad | Temas |
|-----------|----------|--------|
| Alto      | 3        | Realtime estudiante en grupales, asistencia sin validar estado de clase, confirmación individual que pisa `cannot_attend` |
| Medio     | 5        | Reset modo edición post-cierre, brecha estudiante/UI vs API, doble fetch Realtime, toasts admin genéricos, asistencia huérfana al cambiar resultado |
| Bajo      | 2        | Recuperación de canal Realtime, edición concurrente sin control de versión |

---

## Hallazgos priorizados

### Alto — 1. Realtime del estudiante no recibe cambios de clases grupales en `scheduled_classes`

**Descripción:** El hook `useRealtimeClasses` suscribe cambios en `scheduled_classes` con filtro `student_id=eq.${userId}` para rol `student`. En clases **grupales**, la fila suele tener `student_id` NULL (el alumno está en `class_group_enrollments`). El filtro no coincide con la fila, por lo que los `UPDATE` de la clase (cierre, cancelación, etc.) no llegan al cliente del estudiante.

**Cómo reproducir:** Dos sesiones: alumno A en agenda con clase grupal inscrita; profesor B cierra o cambia el estado de esa clase. La agenda del alumno sigue mostrando el estado anterior hasta recargar o cambiar el rango que dispare un `fetch` manual.

**Impacto:** Desincronización fuerte entre UI y servidor; percepción de “bug de datos”.

**Sugerencia de solución:** No depender solo de `student_id` para alumnos: suscripción complementaria (p. ej. por lista de `class_id` derivada de inscripciones activas), filtrado en cliente tras suscripción más amplia acotada por permisos, o patrón recomendado por Supabase para “mis clases” vía vista/materialized + Realtime.

**Referencias de código:** `src/hooks/useRealtimeClasses.ts` (filtro del canal para `student`).

---

### Alto — 2. API `POST /api/classes/[id]/attendance` no valida el estado de la clase

**Descripción:** `validateAttendanceIntent` en la ruta de asistencia comprueba inscripción y rol, pero no exige `cls.status === "scheduled"`. Las políticas RLS de profesor sobre `attendance_records` (insert/update) solo exigen ser el `teacher_id` de la clase, sin condicionar al estado.

**Cómo reproducir:** Con sesión de profesor (o estudiante donde RLS lo permita), llamar al endpoint con cuerpo válido sobre una clase ya `completed` o cancelada.

**Impacto:** Posibilidad de registrar o alterar asistencia fuera del ciclo de vida esperado; incoherencia con la UI que oculta paneles en estados cerrados.

**Sugerencia de solución:** En la API, rechazar con `409` si el estado no permite marcar asistencia (p. ej. solo `scheduled`). Opcional: reforzar RLS con `sc.status = 'scheduled'` en los `WITH CHECK` correspondientes.

**Referencias de código:** `src/app/api/classes/[id]/attendance/route.ts`; migración `supabase/migrations/202604180001_sprint3_attendance_realtime.sql` (políticas `attendance_records_insert` / `update`); políticas de estudiante en `202604190001_sprint4_attendance_lifecycle.sql`.

---

### Alto — 3. Confirmación “Dictada” en clase individual ignora `cannot_attend` del estudiante

**Descripción:** En el flujo de confirmación, para clase individual con estudiante, siempre se envía `postClassAttendance(..., "attended", null)` antes de `teacher_complete_individual`, sin leer el registro previo ni respetar `cannot_attend`.

**Cómo reproducir:** Estudiante registra “no puede asistir” con motivo (vía API o flujo que exista). Profesor elige “Dictada” y confirma sin que la UI refleje el bloqueo.

**Impacto:** Se sobrescribe la intención del estudiante; datos incorrectos y posible conflicto con lógica de `notifyAdmin`.

**Sugerencia de solución:** Antes de completar, leer asistencia actual (`records` / GET); si hay `cannot_attend`, impedir la confirmación como “Dictada” con mensaje explícito o forzar flujo “No dictada” / resolución admin.

**Referencias de código:** `src/components/schedule/class-confirmation-card.tsx` (rama `teacher_complete_individual`).

---

### Medio — 4. Modo edición post-cierre se resetea al cambiar `cls.updatedAt`

**Descripción:** Un `useEffect` dependiente de `cls.id` y `cls.updatedAt` fuerza `postCloseMode` a `"view"`. Si el padre refresca la clase mientras el usuario está en modo edición, puede volver a vista y perder el contexto de edición.

**Cómo reproducir:** Abrir “Editar” en el bloque post-cierre; provocar actualización del objeto `cls` en el padre (p. ej. otro evento que actualice la misma clase con nuevo `updatedAt`).

**Impacto:** UX frágil en escenarios concurrentes o refrescos agresivos.

**Sugerencia de solución:** Limitar el reset a cambio de `cls.id`, a cierre de drawer, o a guardado exitoso; no usar solo `updatedAt` como disparador mientras `postCloseMode === "edit"`.

**Referencias de código:** `src/components/schedule/class-confirmation-card.tsx`.

---

### Medio — 5. Especificación “Estudiante solo marca asistencia” vs implementación

**Descripción:** `GroupAttendancePanel` retorna `null` para `viewerRole === "student"` y el drawer documenta que el alumno no ve asistencia ahí. La API sí permite al estudiante upsert sobre su propio `student_id` cuando aplica.

**Cómo reproducir:** Como estudiante, abrir el detalle de clase programada: no hay UI de asistencia en el drawer; la capacidad solo existe vía API u otra pantalla si se añade.

**Impacto:** Brecha entre requisito de producto y superficie real; posible confusión en QA y negocio.

**Sugerencia de solución:** Alinear producto: o bien exponer UI acotada “Marcar mi asistencia” solo en `scheduled`, o restringir/documentar la API y el alcance del sprint.

**Referencias de código:** `src/components/schedule/group-attendance-panel.tsx`, `src/components/schedule/class-detail-drawer.tsx`.

---

### Medio — 6. Doble actualización en Realtime de clases (`merge` + `enrichClassRow`)

**Descripción:** Tras un evento de `scheduled_classes`, se actualiza el estado con el merge y en seguida se lanza un `fetch` completo por clase (`enrichClassRow`), provocando un segundo `setState`.

**Cómo reproducir:** Monitorizar renders o peticiones de red ante cada cambio de fila en la agenda.

**Impacto:** Parpadeos leves y trabajo duplicado; no suele corromper datos.

**Sugerencia de solución:** Debounce del enrich, o enrich solo cuando el payload parcial carezca de relaciones necesarias.

**Referencias de código:** `src/hooks/useRealtimeClasses.ts`.

---

### Medio — 7. Admin: toast de asistencia sin filtrar por contexto

**Descripción:** Para rol `admin`, la suscripción a `INSERT` en `attendance_records` muestra un toast genérico “Asistencia registrada” sin comprobar si la clase pertenece a la vista o al rango actual.

**Cómo reproducir:** Admin con agenda abierta; en otra parte del sistema se registra asistencia de una clase no visible.

**Impacto:** Ruido y sensación de falso positivo.

**Sugerencia de solución:** Mostrar toast solo si `class_id` está en el conjunto de clases cargadas o en el rango de fechas activo.

**Referencias de código:** `src/hooks/useRealtimeClasses.ts`.

---

### Medio — 8. Cambio de resultado post-cierre y filas de `attendance_records` huérfanas

**Descripción:** Las acciones de revisión de resultado (`teacher_revise_closed_class_outcome`, `admin_revise_class`) actualizan estado y textos pero no limpian ni invalidan filas de asistencia al pasar a “No dictada” (ni al revés de forma explícita).

**Cómo reproducir:** Clase grupal dictada con asistencia guardada; cambiar a “No dictada” con motivo; inspeccionar tabla `attendance_records`.

**Impacto:** Datos antiguos persisten; riesgo bajo en la UI actual si no se muestra asistencia en “no dictada”, pero confusión en informes o futuras pantallas.

**Sugerencia de solución:** Definir regla de negocio en RPC o en API (borrar, archivar o marcar obsoleto) al cambiar el outcome.

**Referencias de código:** `supabase/migrations/202604270001_teacher_revise_closed_class_outcome.sql`, `src/app/api/classes/[id]/transition/route.ts` (`admin_revise_class`).

---

### Bajo — 9. Recuperación explícita ante fallo de canal Realtime

**Descripción:** El estado del canal se expone (`CHANNEL_ERROR`, `TIMED_OUT`, etc.) pero no hay reintento manual visible ni mensaje persistente de “desconectado” para el usuario.

**Impacto:** Si el cliente no recupera solo, la agenda puede quedar estática sin explicación clara.

**Sugerencia de solución:** Banner con “Actualización en vivo desconectada” y acción “Reintentar” que vuelva a suscribir el canal.

**Referencias de código:** `src/hooks/useRealtimeClasses.ts`, contexto de sesión Realtime si aplica.

---

### Bajo — 10. Edición concurrente (profesor y admin) sin control de versión

**Descripción:** No hay comparación de `updated_at` ni bloqueo optimista; el último guardado gana.

**Impacto:** Pérdida silenciosa de cambios en escenarios raros de dos editores.

**Sugerencia de solución:** Enviar versión esperada y responder `409` con mensaje de conflicto si el servidor detecta desalineación.

---

## Matriz de cobertura frente al checklist solicitado

| Área                         | Evaluación breve |
|-----------------------------|------------------|
| Flujos críticos (crear/editar/confirmar) | Cubiertos en código; riesgo en individual + `cannot_attend` y asistencia post-estado. |
| Asistencia grupal / individual | Grupal alineado con checkboxes; individual con hueco en confirmación dictada. |
| Dictada / No dictada + motivo | Coherente en UI, Zod y RPC (`reason_required`); revisar interacción con asistencia previa. |
| Cancelaciones y edición posterior | Implementado con `post_close` vista/edición; revisar reset por `updatedAt`. |
| Coherencia estado vs asistencia | Riesgo si se permite POST asistencia con clase no `scheduled`. |
| Permisos por rol              | Admin/profesor razonablemente acotados en transiciones; estudiante sin UI en drawer. |
| UI vista vs edición          | Implementado en `ClassConfirmationCard` con `flow="post_close"`. |
| Realtime                      | Bug de filtro para estudiante en grupales; doble enrich; toasts admin. |
| Edge cases                    | Formularios incompletos cubiertos por validación; concurrencia y canal como bajo/medio. |

---

## Próximos pasos de verificación manual (recomendados)

1. **Alumno + clase grupal + Realtime:** dos navegadores; profesor cierra; comprobar si la agenda del alumno se actualiza sin recargar.  
2. **POST asistencia con clase `completed`:** comprobar respuesta HTTP y filas en BD.  
3. **Individual:** estudiante en `cannot_attend`; profesor intenta “Dictada”; comprobar comportamiento y datos.

---

*Documento generado a partir del análisis de QA del asistente sobre el repositorio `untitled-ui`.*
