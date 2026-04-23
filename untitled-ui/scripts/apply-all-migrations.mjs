/**
 * Aplica las migraciones locales en orden (misma secuencia que el bundle SQL del repo).
 * Requiere DATABASE_URL en .env.local (ideal: connection pooler :6543).
 *
 * Uso: npm run db:apply-all-migrations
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
    console.error("Falta DATABASE_URL en .env.local");
    process.exit(1);
}

const files = [
    "supabase/migrations/202604140001_init_users.sql",
    "supabase/migrations/202604160001_sprint2_schedule.sql",
    "supabase/migrations/202604180001_sprint3_attendance_realtime.sql",
    "supabase/migrations/202604190001_sprint4_attendance_lifecycle.sql",
];

for (const rel of files) {
    const file = path.join(root, rel);
    console.log("\n→", rel);
    const result = spawnSync(
        "npx",
        ["--yes", "supabase@latest", "db", "query", "-f", file, "--db-url", dbUrl],
        { cwd: root, stdio: "inherit", env: process.env },
    );
    if (result.status !== 0) {
        console.error(`\nFalló: ${rel} (código ${result.status ?? "?"})`);
        process.exit(result.status ?? 1);
    }
}

console.log("\nListo: las 4 migraciones se aplicaron en orden.");
