import { createClient } from "@supabase/supabase-js";
import { config as loadEnv } from "dotenv";

loadEnv({ path: ".env.local" });

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const defaultPassword = process.env.SEED_DEFAULT_PASSWORD ?? "ChangeMe123!";

if (!supabaseUrl || !serviceRoleKey) {
    throw new Error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY");
}

const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
});

const users = [
    { email: "admin@estudio.com", full_name: "Admin Estudio", role: "admin" },
    { email: "profe1@estudio.com", full_name: "Profesor Uno", role: "teacher" },
    { email: "profe2@estudio.com", full_name: "Profesor Dos", role: "teacher" },
    { email: "estudiante1@estudio.com", full_name: "Estudiante Uno", role: "student" },
    { email: "estudiante2@estudio.com", full_name: "Estudiante Dos", role: "student" },
    { email: "estudiante3@estudio.com", full_name: "Estudiante Tres", role: "student" },
];

async function findAuthUserIdByEmail(email) {
    const { data, error } = await supabase.auth.admin.listUsers({
        page: 1,
        perPage: 1000,
    });

    if (error) {
        throw error;
    }

    const user = data.users.find((item) => item.email?.toLowerCase() === email.toLowerCase());
    return user?.id ?? null;
}

for (const user of users) {
    let authUserId = null;
    let existedAlready = false;

    const { data: created, error: createError } = await supabase.auth.admin.createUser({
        email: user.email,
        password: defaultPassword,
        email_confirm: true,
    });

    if (createError) {
        existedAlready = true;
        authUserId = await findAuthUserIdByEmail(user.email);
        if (!authUserId) {
            throw createError;
        }
    } else {
        authUserId = created.user.id;
    }

    if (existedAlready) {
        const { error: updatePasswordError } = await supabase.auth.admin.updateUserById(authUserId, {
            password: defaultPassword,
            email_confirm: true,
        });

        if (updatePasswordError) {
            throw updatePasswordError;
        }
    }

    const { error: upsertError } = await supabase.from("users").upsert(
        {
            id: authUserId,
            email: user.email,
            full_name: user.full_name,
            role: user.role,
            is_active: true,
        },
        { onConflict: "id" },
    );

    if (upsertError) {
        throw upsertError;
    }

    // eslint-disable-next-line no-console
    console.log(`Seeded ${user.role}: ${user.email}`);
}

// eslint-disable-next-line no-console
console.log("User seed complete.");
