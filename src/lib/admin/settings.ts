import "server-only";
import { getPool, withTransaction } from "@/lib/db/pool";
import { actorLabel, type AdminRole, type AdminUser } from "@/lib/auth/types";
import { writeAudit } from "./audit";
import { AdminError } from "./errors";

export interface DatasetSettings {
  kind: "demo" | "production";
  coverageStart: string | null;
  coverageGaps: { year: number; countyCode: string }[];
  publicDataChangedAt: Date | null;
}

export async function getDatasetSettings(): Promise<DatasetSettings> {
  const db = getPool();
  const [settings, gaps] = await Promise.all([
    db.query<{ kind: "demo" | "production"; coverage_start: string | null; public_data_changed_at: Date | null }>(
      "select kind, coverage_start, public_data_changed_at from femicid.dataset_settings",
    ),
    db.query<{ year: number; county_code: string }>("select year, county_code from femicid.coverage_gaps order by year, county_code"),
  ]);
  const s = settings.rows[0];
  return {
    kind: s.kind,
    coverageStart: s.coverage_start,
    coverageGaps: gaps.rows.map((g) => ({ year: g.year, countyCode: g.county_code })),
    publicDataChangedAt: s.public_data_changed_at,
  };
}

export async function updateDatasetSettings(
  admin: AdminUser,
  coverageStart: string,
  gaps: { year: number; countyCode: string }[],
): Promise<void> {
  await withTransaction(async (db) => {
    const before = await db.query<{ coverage_start: string | null }>("select coverage_start from femicid.dataset_settings for update");
    const { rows: oldGaps } = await db.query<{ year: number; county_code: string }>("select year, county_code from femicid.coverage_gaps");
    await db.query(
      "update femicid.dataset_settings set coverage_start = $1, updated_by = $2, public_data_changed_at = now()",
      [coverageStart, admin.userId],
    );
    await db.query("delete from femicid.coverage_gaps");
    for (const g of gaps) {
      await db.query("insert into femicid.coverage_gaps (year, county_code) values ($1, $2) on conflict do nothing", [g.year, g.countyCode]);
    }
    await writeAudit(db, { userId: admin.userId, label: actorLabel(admin) }, {
      action: "settings.updated",
      entityType: "settings",
      details: {
        changes: {
          coverageStart: { from: before.rows[0]?.coverage_start ?? null, to: coverageStart },
          coverageGaps: {
            from: oldGaps.map((g) => `${g.year}:${g.county_code}`),
            to: gaps.map((g) => `${g.year}:${g.countyCode}`),
          },
        },
      },
    });
  });
}

export interface AdministratorRecord {
  userId: string;
  email: string;
  displayName: string;
  role: AdminRole;
  active: boolean;
  createdAt: Date;
}

export async function listAdministrators(): Promise<AdministratorRecord[]> {
  const { rows } = await getPool().query<{
    user_id: string;
    email: string;
    display_name: string;
    role: AdminRole;
    active: boolean;
    created_at: Date;
  }>("select user_id, email, display_name, role, active, created_at from femicid.administrators order by active desc, display_name");
  return rows.map((r) => ({
    userId: r.user_id,
    email: r.email,
    displayName: r.display_name,
    role: r.role,
    active: r.active,
    createdAt: r.created_at,
  }));
}

/**
 * Changes another account's role or active flag. The last active
 * administrator cannot be demoted or deactivated, and nobody can lock
 * themselves out from the web interface.
 */
export async function updateAdministrator(
  admin: AdminUser,
  userId: string,
  change: { role?: AdminRole; active?: boolean },
): Promise<void> {
  if (userId === admin.userId) throw new AdminError("Nu vă puteți modifica propriul cont din această pagină.");
  await withTransaction(async (db) => {
    const { rows } = await db.query<{ role: AdminRole; active: boolean; email: string }>(
      "select role, active, email from femicid.administrators where user_id = $1 for update",
      [userId],
    );
    const target = rows[0];
    if (!target) throw new AdminError("Contul nu există.");
    const losesAdmin = target.role === "admin" && target.active && (change.role === "editor" || change.active === false);
    if (losesAdmin) {
      const { rows: admins } = await db.query<{ count: string }>(
        "select count(*) from femicid.administrators where role = 'admin' and active and user_id <> $1",
        [userId],
      );
      if (Number(admins[0].count) === 0) throw new AdminError("Trebuie să rămână cel puțin un administrator activ.");
    }
    await db.query("update femicid.administrators set role = coalesce($2, role), active = coalesce($3, active) where user_id = $1", [
      userId,
      change.role ?? null,
      change.active ?? null,
    ]);
    const action =
      change.active === false
        ? "administrator.deactivated"
        : change.active === true
          ? "administrator.reactivated"
          : "administrator.role_changed";
    await writeAudit(db, { userId: admin.userId, label: actorLabel(admin) }, {
      action,
      entityType: "administrator",
      entityId: userId,
      details: { email: target.email, ...(change.role ? { changes: { role: { from: target.role, to: change.role } } } : {}) },
    });
  });
}
