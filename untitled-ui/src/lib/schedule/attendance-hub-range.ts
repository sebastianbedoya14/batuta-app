/** Ventana corta (ayer–mañana) para el hub “Pasar lista” del profesor. */
export function getTeacherAttendanceHubRange(now: Date = new Date()): { fromIso: string; toIso: string } {
    const from = new Date(now);
    from.setDate(from.getDate() - 1);
    from.setHours(0, 0, 0, 0);
    const to = new Date(now);
    to.setDate(to.getDate() + 1);
    to.setHours(23, 59, 59, 999);
    return { fromIso: from.toISOString(), toIso: to.toISOString() };
}
