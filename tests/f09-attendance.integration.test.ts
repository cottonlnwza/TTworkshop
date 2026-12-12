import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { Pool } from "pg";
import { performance } from "node:perf_hooks";
import { createApp } from "../api/app.js";
import { hashPassword } from "../api/password.js";
import { migrate } from "../api/migrate.js";
import { requireTestDatabaseUrl, assertTestDatabase } from "./helpers/testDatabase.js";

const origin = "http://localhost:5173";
const password = "synthetic-f09-attendance-password-not-prod";
const databaseUrl = requireTestDatabaseUrl(process.env.PG_TEST_URL);
const pool = new Pool({ connectionString: databaseUrl });

let fakeNow = new Date("2026-12-20T11:00:00.000Z");
const app = createApp(pool, {
  appOrigin: origin,
  production: false,
  sessionHours: 8,
  now: () => fakeNow
});

const emails = {
  participantA: "f09a.participant.a@example.test",
  participantB: "f09a.participant.b@example.test",
  participantC: "f09a.participant.c@example.test",
  participantD: "f09a.participant.d@example.test",
  organizerA: "f09a.organizer.a@example.test",
  organizerB: "f09a.organizer.b@example.test"
};
let ids: Record<keyof typeof emails, string>;

async function login(email: string): Promise<string> {
  const res = await request(app)
    .post("/api/v1/auth/login")
    .set("Origin", origin)
    .send({ email, password });
  expect(res.status).toBe(200);
  const header = res.headers["set-cookie"];
  const values = Array.isArray(header) ? header : header ? [header] : [];
  return values[0]?.split(";")[0] ?? "";
}

async function seedWorkshop(options: {
  ownerId?: string;
  title?: string | null;
  description?: string | null;
  location?: string | null;
  startsAt?: string | null;
  endsAt?: string | null;
  capacity?: number | null;
  deadline?: string | null;
  registrationClosed?: boolean;
  status?: "DRAFT" | "PUBLISHED";
} = {}): Promise<string> {
  const res = await pool.query(
    `INSERT INTO workshops (owner_user_id, title, description, location, starts_at, ends_at, capacity, registration_deadline, registration_closed, status)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`,
    [
      options.ownerId ?? ids.organizerA,
      options.title === undefined ? "Attendance Workshop" : options.title,
      options.description === undefined ? "Attendance summary test workshop" : options.description,
      options.location === undefined ? "Room 201" : options.location,
      options.startsAt === undefined ? "2026-12-20T10:00:00.000000Z" : options.startsAt,
      options.endsAt === undefined ? "2026-12-20T12:00:00.000000Z" : options.endsAt,
      options.capacity === undefined ? 10 : options.capacity,
      options.deadline === undefined ? null : options.deadline,
      options.registrationClosed ?? false,
      options.status ?? "PUBLISHED"
    ]
  );
  return String(res.rows[0].id);
}

async function seedRegistration(options: {
  workshopId: string;
  participantId: string;
  status?: "ACTIVE" | "CANCELLED";
  registeredAt?: string;
  checkedInAt?: string | null;
  cancelledAt?: string | null;
}): Promise<string> {
  const res = await pool.query(
    `INSERT INTO registrations (workshop_id, participant_user_id, status, registered_at, checked_in_at, cancelled_at)
     VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
    [
      options.workshopId,
      options.participantId,
      options.status ?? "ACTIVE",
      options.registeredAt ?? "2026-12-19T08:00:00.000000Z",
      options.checkedInAt ?? null,
      options.cancelledAt ?? (options.status === "CANCELLED" ? "2026-12-19T09:00:00.000000Z" : null)
    ]
  );
  return String(res.rows[0].id);
}

function percentile(sorted: number[], p: number): number {
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx]!;
}

beforeAll(async () => {
  await assertTestDatabase(pool);
  await migrate(pool);
});

beforeEach(async () => {
  fakeNow = new Date("2026-12-20T11:00:00.000Z");
  await pool.query("TRUNCATE TABLE registrations, workshops, sessions, users RESTART IDENTITY CASCADE");
  const passwordHash = await hashPassword(password);
  const inserted = await pool.query<{ id: string; email: string }>(
    `INSERT INTO users (email, password_hash, role) VALUES
      ($1, $7, 'PARTICIPANT'),
      ($2, $7, 'PARTICIPANT'),
      ($3, $7, 'PARTICIPANT'),
      ($4, $7, 'PARTICIPANT'),
      ($5, $7, 'ORGANIZER'),
      ($6, $7, 'ORGANIZER')
     RETURNING id::text AS id, email`,
    [
      emails.participantA,
      emails.participantB,
      emails.participantC,
      emails.participantD,
      emails.organizerA,
      emails.organizerB,
      passwordHash
    ]
  );
  const byEmail = new Map(inserted.rows.map(r => [r.email, r.id]));
  ids = {
    participantA: byEmail.get(emails.participantA)!,
    participantB: byEmail.get(emails.participantB)!,
    participantC: byEmail.get(emails.participantC)!,
    participantD: byEmail.get(emails.participantD)!,
    organizerA: byEmail.get(emails.organizerA)!,
    organizerB: byEmail.get(emails.organizerB)!
  };
});

afterAll(async () => {
  await pool.end();
});

describe("F-09 Part 2: Owner Attendance Summary & NFR-04 Benchmark", () => {
  it("STS-F09-04: returns authoritative PostgreSQL counts before/during workshop including exact now === ends_at with no_show_count=0 and workshop_ended=false", async () => {
    const workshopId = await seedWorkshop({
      capacity: 10,
      startsAt: "2026-12-20T10:00:00.000000Z",
      endsAt: "2026-12-20T12:00:00.000000Z"
    });
    await seedRegistration({ workshopId, participantId: ids.participantA, status: "ACTIVE", checkedInAt: "2026-12-20T10:05:00.000000Z" });
    await seedRegistration({ workshopId, participantId: ids.participantB, status: "ACTIVE", checkedInAt: "2026-12-20T10:15:00.000000Z" });
    await seedRegistration({ workshopId, participantId: ids.participantC, status: "ACTIVE", checkedInAt: null });
    await seedRegistration({ workshopId, participantId: ids.participantD, status: "CANCELLED", checkedInAt: null });

    const orgCookie = await login(emails.organizerA);

    // Before start
    fakeNow = new Date("2026-12-20T09:00:00.000Z");
    const beforeRes = await request(app)
      .get(`/api/v1/organizer/workshops/${workshopId}/attendance-summary`)
      .set("Cookie", orgCookie);
    expect(beforeRes.status).toBe(200);
    expect(beforeRes.headers["cache-control"]).toBe("no-store");
    expect(beforeRes.body.data).toEqual({
      workshop_id: workshopId,
      status: "PUBLISHED",
      capacity: 10,
      active_count: 3,
      cancelled_count: 1,
      checked_in_count: 2,
      remaining_seats: 7,
      no_show_count: 0,
      attendance_rate_percent: 66.67,
      workshop_ended: false
    });

    // During workshop
    fakeNow = new Date("2026-12-20T11:00:00.000Z");
    const duringRes = await request(app)
      .get(`/api/v1/organizer/workshops/${workshopId}/attendance-summary`)
      .set("Cookie", orgCookie);
    expect(duringRes.status).toBe(200);
    expect(duringRes.body.data.workshop_ended).toBe(false);
    expect(duringRes.body.data.no_show_count).toBe(0);

    // Exact inclusive end boundary: now === ends_at -> still not ended (DEC-09 §2.2)
    fakeNow = new Date("2026-12-20T12:00:00.000Z");
    const exactEndRes = await request(app)
      .get(`/api/v1/organizer/workshops/${workshopId}/attendance-summary`)
      .set("Cookie", orgCookie);
    expect(exactEndRes.status).toBe(200);
    expect(exactEndRes.body.data).toEqual({
      workshop_id: workshopId,
      status: "PUBLISHED",
      capacity: 10,
      active_count: 3,
      cancelled_count: 1,
      checked_in_count: 2,
      remaining_seats: 7,
      no_show_count: 0,
      attendance_rate_percent: 66.67,
      workshop_ended: false
    });
  });

  it("STS-F09-05: computes post-end no_show_count = active_count - checked_in_count when now > ends_at and excludes CANCELLED from no-show & denominator", async () => {
    const workshopId = await seedWorkshop({
      capacity: 10,
      startsAt: "2026-12-20T10:00:00.000000Z",
      endsAt: "2026-12-20T12:00:00.000000Z"
    });
    await seedRegistration({ workshopId, participantId: ids.participantA, status: "ACTIVE", checkedInAt: "2026-12-20T10:05:00.000000Z" });
    await seedRegistration({ workshopId, participantId: ids.participantB, status: "ACTIVE", checkedInAt: "2026-12-20T10:15:00.000000Z" });
    await seedRegistration({ workshopId, participantId: ids.participantC, status: "ACTIVE", checkedInAt: null });
    await seedRegistration({ workshopId, participantId: ids.participantD, status: "CANCELLED", checkedInAt: null });

    const orgCookie = await login(emails.organizerA);
    // 1 ms strictly after ends_at
    fakeNow = new Date("2026-12-20T12:00:00.001Z");
    const afterRes = await request(app)
      .get(`/api/v1/organizer/workshops/${workshopId}/attendance-summary`)
      .set("Cookie", orgCookie);
    expect(afterRes.status).toBe(200);
    expect(afterRes.headers["cache-control"]).toBe("no-store");
    expect(afterRes.body.data).toEqual({
      workshop_id: workshopId,
      status: "PUBLISHED",
      capacity: 10,
      active_count: 3,
      cancelled_count: 1,
      checked_in_count: 2,
      remaining_seats: 7,
      no_show_count: 1,
      attendance_rate_percent: 66.67,
      workshop_ended: true
    });
  });

  it("STS-F09-06: handles zero-active boundary with cancelled rows (attendance_rate_percent=0, no_show_count=0, remaining_seats=capacity) both before and after ends_at", async () => {
    const workshopId = await seedWorkshop({
      capacity: 5,
      startsAt: "2026-12-20T10:00:00.000000Z",
      endsAt: "2026-12-20T12:00:00.000000Z"
    });
    await seedRegistration({ workshopId, participantId: ids.participantA, status: "CANCELLED" });
    await seedRegistration({ workshopId, participantId: ids.participantB, status: "CANCELLED" });

    const orgCookie = await login(emails.organizerA);

    fakeNow = new Date("2026-12-20T11:00:00.000Z");
    const beforeEnd = await request(app)
      .get(`/api/v1/organizer/workshops/${workshopId}/attendance-summary`)
      .set("Cookie", orgCookie);
    expect(beforeEnd.status).toBe(200);
    expect(beforeEnd.body.data).toEqual({
      workshop_id: workshopId,
      status: "PUBLISHED",
      capacity: 5,
      active_count: 0,
      cancelled_count: 2,
      checked_in_count: 0,
      remaining_seats: 5,
      no_show_count: 0,
      attendance_rate_percent: 0,
      workshop_ended: false
    });
    expect(Number.isFinite(beforeEnd.body.data.attendance_rate_percent)).toBe(true);

    fakeNow = new Date("2026-12-20T13:00:00.000Z");
    const afterEnd = await request(app)
      .get(`/api/v1/organizer/workshops/${workshopId}/attendance-summary`)
      .set("Cookie", orgCookie);
    expect(afterEnd.status).toBe(200);
    expect(afterEnd.body.data).toEqual({
      workshop_id: workshopId,
      status: "PUBLISHED",
      capacity: 5,
      active_count: 0,
      cancelled_count: 2,
      checked_in_count: 0,
      remaining_seats: 5,
      no_show_count: 0,
      attendance_rate_percent: 0,
      workshop_ended: true
    });
    expect(Number.isFinite(afterEnd.body.data.attendance_rate_percent)).toBe(true);
  });

  it("STS-F09-07: enforces 401/403/404/409 INVALID_STATE on DRAFT, Cache-Control: no-store on all responses, and zero Participant PII", async () => {
    const publishedId = await seedWorkshop({ ownerId: ids.organizerA, status: "PUBLISHED", capacity: 6 });
    const draftId = await seedWorkshop({
      ownerId: ids.organizerA,
      status: "DRAFT",
      capacity: null,
      startsAt: null,
      endsAt: null
    });
    const foreignDraftId = await seedWorkshop({ ownerId: ids.organizerB, status: "DRAFT" });
    await seedRegistration({ workshopId: publishedId, participantId: ids.participantA, status: "ACTIVE" });

    // 401 anonymous
    const anon = await request(app).get(`/api/v1/organizer/workshops/${publishedId}/attendance-summary`);
    expect(anon.status).toBe(401);
    expect(anon.headers["cache-control"]).toBe("no-store");

    // 403 Participant
    const partCookie = await login(emails.participantA);
    const forbidden = await request(app)
      .get(`/api/v1/organizer/workshops/${publishedId}/attendance-summary`)
      .set("Cookie", partCookie);
    expect(forbidden.status).toBe(403);
    expect(forbidden.headers["cache-control"]).toBe("no-store");

    // 404 foreign PUBLISHED and foreign DRAFT (must not leak DRAFT status across organizers)
    const orgBCookie = await login(emails.organizerB);
    const foreignPub = await request(app)
      .get(`/api/v1/organizer/workshops/${publishedId}/attendance-summary`)
      .set("Cookie", orgBCookie);
    expect(foreignPub.status).toBe(404);
    expect(foreignPub.headers["cache-control"]).toBe("no-store");

    const orgACookie = await login(emails.organizerA);
    const foreignDraft = await request(app)
      .get(`/api/v1/organizer/workshops/${foreignDraftId}/attendance-summary`)
      .set("Cookie", orgACookie);
    expect(foreignDraft.status).toBe(404);
    expect(foreignDraft.headers["cache-control"]).toBe("no-store");

    // 404 invalid & missing IDs
    const badId = await request(app)
      .get("/api/v1/organizer/workshops/not-a-number/attendance-summary")
      .set("Cookie", orgACookie);
    expect(badId.status).toBe(404);
    expect(badId.headers["cache-control"]).toBe("no-store");

    const missingId = await request(app)
      .get("/api/v1/organizer/workshops/999999/attendance-summary")
      .set("Cookie", orgACookie);
    expect(missingId.status).toBe(404);
    expect(missingId.headers["cache-control"]).toBe("no-store");

    // 409 INVALID_STATE on owned DRAFT
    const ownDraft = await request(app)
      .get(`/api/v1/organizer/workshops/${draftId}/attendance-summary`)
      .set("Cookie", orgACookie);
    expect(ownDraft.status).toBe(409);
    expect(ownDraft.body.error.code).toBe("INVALID_STATE");
    expect(ownDraft.headers["cache-control"]).toBe("no-store");

    // 200 exact allowlisted keys & zero Participant PII
    const ok = await request(app)
      .get(`/api/v1/organizer/workshops/${publishedId}/attendance-summary`)
      .set("Cookie", orgACookie);
    expect(ok.status).toBe(200);
    expect(ok.headers["cache-control"]).toBe("no-store");
    expect(Object.keys(ok.body.data).sort()).toEqual([
      "active_count",
      "attendance_rate_percent",
      "cancelled_count",
      "capacity",
      "checked_in_count",
      "no_show_count",
      "remaining_seats",
      "status",
      "workshop_ended",
      "workshop_id"
    ]);
    const serialized = JSON.stringify(ok.body);
    expect(serialized).not.toContain(emails.participantA);
    expect(serialized).not.toContain("email");
    expect(serialized).not.toContain("participant_id");
    expect(serialized).not.toContain("name");
  });

  it("STS-F09-08 (NFR-04): 100 seeded published workshops under 10 concurrent Participant GET /api/v1/workshops requests (unfiltered & filtered) meet p95 <= 3000 ms", async () => {
    fakeNow = new Date("2026-12-10T10:00:00.000Z");

    // Seed 100 published workshops across open, full, and closed states
    const values: string[] = [];
    const params: unknown[] = [];
    for (let i = 1; i <= 100; i++) {
      const base = (i - 1) * 9;
      const isSpecial = i <= 20;
      const isClosed = i > 80;
      const title = isSpecial ? `Cloud Benchmark Workshop ${i}` : `Campus General Workshop ${i}`;
      const location = isSpecial ? `Lab Cloud-${i}` : `Room Hall-${i}`;
      const startsAt = new Date(Date.UTC(2026, 11, 15 + (i % 10), 10, 0, 0)).toISOString();
      const endsAt = new Date(Date.UTC(2026, 11, 15 + (i % 10), 12, 0, 0)).toISOString();
      const capacity = i === 25 ? 1 : 20;
      values.push(
        `($${base + 1}, $${base + 2}, $${base + 3}, $${base + 4}, $${base + 5}, $${base + 6}, $${base + 7}, $${base + 8}, $${base + 9}, 'PUBLISHED')`
      );
      params.push(
        ids.organizerA,
        title,
        `Seeded workshop #${i} for NFR-04 benchmark`,
        location,
        startsAt,
        endsAt,
        capacity,
        null,
        isClosed
      );
    }
    const inserted = await pool.query<{ id: string }>(
      `INSERT INTO workshops (owner_user_id, title, description, location, starts_at, ends_at, capacity, registration_deadline, registration_closed, status)
       VALUES ${values.join(",")} RETURNING id::text AS id`,
      params
    );
    expect(inserted.rowCount).toBe(100);

    // Add real active registrations so the LEFT JOIN / GROUP BY aggregates real rows
    await seedRegistration({ workshopId: inserted.rows[0]!.id, participantId: ids.participantB, status: "ACTIVE" });
    await seedRegistration({ workshopId: inserted.rows[24]!.id, participantId: ids.participantC, status: "ACTIVE" });

    const partCookie = await login(emails.participantA);

    async function runConcurrentBatch(path: string, expectedCount: number) {
      const results = await Promise.all(
        Array.from({ length: 10 }, async () => {
          const start = performance.now();
          const res = await request(app).get(path).set("Cookie", partCookie);
          const elapsedMs = performance.now() - start;
          return { status: res.status, count: Array.isArray(res.body?.data) ? res.body.data.length : -1, elapsedMs };
        })
      );
      for (const r of results) {
        expect(r.status).toBe(200);
        expect(r.count).toBe(expectedCount);
      }
      const sorted = results.map(r => r.elapsedMs).sort((a, b) => a - b);
      return {
        p50: Number(percentile(sorted, 50).toFixed(2)),
        p95: Number(percentile(sorted, 95).toFixed(2)),
        max: Number(sorted[sorted.length - 1]!.toFixed(2))
      };
    }

    const unfiltered = await runConcurrentBatch("/api/v1/workshops", 100);
    const filtered = await runConcurrentBatch("/api/v1/workshops?q=Cloud%20Benchmark&availability=open", 20);

    console.info(
      `[NFR-04 Benchmark] 100 workshops, 10 concurrent Participant GETs | ` +
      `unfiltered(100): p50=${unfiltered.p50}ms p95=${unfiltered.p95}ms max=${unfiltered.max}ms | ` +
      `filtered(20): p50=${filtered.p50}ms p95=${filtered.p95}ms max=${filtered.max}ms`
    );

    expect(unfiltered.p95).toBeLessThanOrEqual(3000);
    expect(filtered.p95).toBeLessThanOrEqual(3000);
  });
});
