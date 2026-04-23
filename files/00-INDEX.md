# 🎵 Studio App — Documentación Base
### Índice de documentos fundacionales para Cursor

---

## Cómo usar estos documentos

Coloca todos estos archivos en la raíz de tu proyecto. Cursor los leerá
como contexto cuando trabajes en cada área. El archivo `.cursor/rules/`
contiene las reglas activas; los demás son documentos de referencia que
puedes citar en tus prompts.

```
tu-proyecto/
├── .cursor/
│   └── rules/
│       ├── 01-core.mdc              ← SIEMPRE activo
│       ├── 02-business.mdc          ← SIEMPRE activo
│       ├── 03-realtime.mdc          ← activo en lib/realtime/** y hooks/**
│       ├── 04-database.mdc          ← activo en prisma/** y supabase/**
│       ├── 05-ai-integration.mdc    ← activo en lib/ai/**
│       └── 06-frontend.mdc          ← activo en app/** y components/**
└── docs/
    ├── 00-INDEX.md                  ← este archivo
    ├── 07-architecture.md           ← referencia de arquitectura
    ├── 08-data-flows.md             ← flujos de datos y tiempo real
    ├── 09-security.md               ← seguridad y RLS
    ├── 10-api-contracts.md          ← contratos de API
    └── 11-sprint-plan.md            ← plan de desarrollo por sprints
```

---

## Documentos incluidos

| # | Archivo | Tipo | Cuándo usarlo |
|---|---------|------|---------------|
| 01 | `core.mdc` | Cursor Rule | Stack, TypeScript, convenciones — siempre |
| 02 | `business.mdc` | Cursor Rule | Reglas de negocio — siempre |
| 03 | `realtime.mdc` | Cursor Rule | Tiempo real, asistencia, confirmaciones |
| 04 | `database.mdc` | Cursor Rule | DB, Prisma, RLS, migraciones |
| 05 | `ai-integration.mdc` | Cursor Rule | Claude API, system prompts, chat |
| 06 | `frontend.mdc` | Cursor Rule | Untitled UI, componentes, UX |
| 07 | `architecture.md` | Referencia | Decisiones de arquitectura |
| 08 | `data-flows.md` | Referencia | Flujos de datos y eventos en tiempo real |
| 09 | `security.md` | Referencia | Seguridad, RLS completo, auth |
| 10 | `api-contracts.md` | Referencia | Todos los endpoints y sus tipos |
| 11 | `sprint-plan.md` | Referencia | Roadmap detallado por sprint |

---

## Primer prompt recomendado

```
Lee todos los archivos en docs/ y .cursor/rules/ antes de escribir
cualquier código. Empezamos con el Sprint 1 del archivo 11-sprint-plan.md.
```
