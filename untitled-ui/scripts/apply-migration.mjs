/**
 * Aplica un archivo SQL remoto usando `supabase db query` y DATABASE_URL (.env.local).
 * Uso: node scripts/apply-migration.mjs [ruta/al/archivo.sql]
 * Por defecto: supabase/migrations/202604160001_sprint2_schedule.sql
 */
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { config } from "dotenv";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");

config({ path: path.join(root, ".env.local") });

const dbUrl = process.env.DATABASE_URL?.trim();
if (!dbUrl) {
    console.error(
        "Falta DATABASE_URL en .env.local (URI Postgres; en Supabase: Settings → Database → Connection string).\n" +
            "Alternativa: pega el contenido de supabase/migrations/202604160001_sprint2_schedule.sql en el SQL Editor del proyecto.",
    );
    process.exit(1);
}

const rel = process.argv[2] ?? "supabase/migrations/202604160001_sprint2_schedule.sql";
const file = path.isAbsolute(rel) ? rel : path.join(root, rel);

// Pasar el URI sin encodeURIComponent: el CLI parsea el DSN literal (spawn argv evita el shell).
const result = spawnSync(
    "npx",
    ["--yes", "supabase@latest", "db", "query", "-f", file, "--db-url", dbUrl],
    { cwd: root, stdio: "inherit", env: process.env },
);

process.exit(result.status ?? 1);
