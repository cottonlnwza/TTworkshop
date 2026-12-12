import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { Pool } from "pg";
import { createApp } from "../api/app.js";
import { hashPassword } from "../api/password.js";
import { migrate } from "../api/migrate.js";
import { requireTestDatabaseUrl, assertTestDatabase } from "./helpers/testDatabase.js";

const origin = "http://localhost:5173";
const password = "synthetic-f09-filter-password-not-prod";
const databaseUrl = requireTestDatabaseUrl(process.env.PG_TEST_URL);
const pool = new Pool({ connectionString: databaseUrl });

let fakeNow = new Date("2026-12-10T10:00:00.000Z");
const app = createApp(pool, {
  appOrigin: origin,
  production: false,
  sessionHours: 8,
  now: () => fakeNow
});

const emails = {
  participantA: "f09f.participant.a@example.test",
  participantB: "f09f.participant.b@example.test",
  participantC: "f09f.participant.c@example.test",
  organizerA: "f09f.organizer.a@example.test",
  organizerB: "f09f.organizer.b@example.test"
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
      options.title === undefined ? "Default Workshop" : options.title,
      options.description === undefined ? "Default description" : options.description,
      options.location === undefined ? "Room 101" : options.location,
      options.startsAt === undefined ? "2026-12-20T10:00:00.000000Z" : options.startsAt,
      options.endsAt === undefined ? "2026-12-20T12:00:00.000000Z" : options.endsAt,
      options.capacity === undefined ? 5 : options.capacity,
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
      options.registeredAt ?? "2026-12-09T10:00:00.000000Z",
      options.checkedInAt ?? null,
      options.cancelledAt ?? (options.status === "CANCELLED" ? "2026-12-09T11:00:00.000000Z" : null)
    ]
  );
  return String(res.rows[0].id);
}

beforeAll(async () => {
  await assertTestDatabase(pool);
  await migrate(pool);
});

beforeEach(async () => {
  fakeNow = new Date("2026-12-10T10:00:00.000Z");
  await pool.query("TRUNCATE TABLE registrations, workshops, sessions, users RESTART IDENTITY CASCADE");
  const passwordHash = await hashPassword(password);
  const rows = await pool.query<{ id: string; email: string }>(
    `INSERT INTO users (email, password_hash, role) VALUES
      ($1,$6,'PARTICIPANT'), ($2,$6,'PARTICIPANT'), ($3,$6,'PARTICIPANT'),
      ($4,$6,'ORGANIZER'), ($5,$6,'ORGANIZER')
     RETURNING id::text AS id, email`,
    [emails.participantA, emails.participantB, emails.participantC, emails.organizerA, emails.organizerB, passwordHash]
  );
  const byEmail = Object.fromEntries(rows.rows.map(r => [r.email, r.id]));
  ids = {
    participantA: byEmail[emails.participantA]!,
    participantB: byEmail[emails.participantB]!,
    participantC: byEmail[emails.participantC]!,
    organizerA: byEmail[emails.organizerA]!,
    organizerB: byEmail[emails.organizerB]!
  };
});

afterAll(async () => {
  await pool.end();
});

describe("F-09 Bounded Filtering & Search (P3-01 / FR-15)", () => {
  it("STS-F09-01: GET /api/v1/workshops filters by q (including literal %, _, \\ without wildcard leakage), availability, from/to, and returns [] on zero matches", async () => {
    const cookie = await login(emails.participantA);

    // 1. Open workshop with literal % in title
    const wPercent = await seedWorkshop({
      title: "100% Python Basics",
      location: "Building A",
      description: "Intro coding session",
      startsAt: "2026-12-15T09:00:00.000000Z",
      endsAt: "2026-12-15T11:00:00.000000Z",
      capacity: 5
    });
    // Look-alike that would falsely match unescaped %
    const wPercentLookalike = await seedWorkshop({
      title: "1000 Python Basics",
      location: "Building B",
      description: "Other coding session",
      startsAt: "2026-12-16T09:00:00.000000Z",
      endsAt: "2026-12-16T11:00:00.000000Z",
      capacity: 5
    });
    // 2. Full workshop with literal _ in location
    const wUnderscoreFull = await seedWorkshop({
      title: "Robotics Studio",
      location: "Lab_Room_A",
      description: "Hands-on hardware",
      startsAt: "2026-12-18T09:00:00.000000Z",
      endsAt: "2026-12-18T11:00:00.000000Z",
      capacity: 1
    });
    await seedRegistration({ workshopId: wUnderscoreFull, participantId: ids.participantB, status: "ACTIVE" });
    // Look-alike that would falsely match unescaped _
    const wUnderscoreLookalike = await seedWorkshop({
      title: "Robotics Seminar",
      location: "LabXRoomXA",
      description: "Lecture only",
      startsAt: "2026-12-19T09:00:00.000000Z",
      endsAt: "2026-12-19T11:00:00.000000Z",
      capacity: 5
    });
    // 3. Manually closed workshop with literal \ in description
    const wBackslashClosed = await seedWorkshop({
      title: "Windows Tooling",
      location: "Hall C",
      description: "Configure C:\\Workshops path safely",
      startsAt: "2026-12-22T09:00:00.000000Z",
      endsAt: "2026-12-22T11:00:00.000000Z",
      capacity: 10,
      registrationClosed: true
    });
    // Look-alike without backslash
    const wBackslashLookalike = await seedWorkshop({
      title: "Linux Tooling",
      location: "Hall D",
      description: "Configure C:Workshops path safely",
      startsAt: "2026-12-23T09:00:00.000000Z",
      endsAt: "2026-12-23T11:00:00.000000Z",
      capacity: 10
    });
    // 4. Deadline-passed workshop (closed by effective deadline == fakeNow)
    const wDeadlineClosed = await seedWorkshop({
      title: "Early Bird Design",
      location: "Studio 2",
      description: "Deadline reached at exact boundary",
      startsAt: "2026-12-25T09:00:00.000000Z",
      endsAt: "2026-12-25T11:00:00.000000Z",
      deadline: "2026-12-10T10:00:00.000000Z",
      capacity: 10
    });
    // 5. Draft workshop must never appear
    await seedWorkshop({
      title: "100% Secret Draft",
      status: "DRAFT"
    });

    // Unfiltered preserves all 7 published in starts_at ASC order
    const allRes = await request(app).get("/api/v1/workshops").set("Cookie", cookie);
    expect(allRes.status).toBe(200);
    expect(allRes.body.data.map((w: { id: string }) => String(w.id))).toEqual([
      wPercent, wPercentLookalike, wUnderscoreFull, wUnderscoreLookalike,
      wBackslashClosed, wBackslashLookalike, wDeadlineClosed
    ]);

    // Literal % search matches ONLY wPercent
    const pctRes = await request(app).get("/api/v1/workshops").query({ q: "100%" }).set("Cookie", cookie);
    expect(pctRes.status).toBe(200);
    expect(pctRes.body.data.map((w: { id: string }) => String(w.id))).toEqual([wPercent]);

    // Literal _ search matches ONLY wUnderscoreFull (never LabXRoomXA)
    const undRes = await request(app).get("/api/v1/workshops").query({ q: "Lab_Room_A" }).set("Cookie", cookie);
    expect(undRes.status).toBe(200);
    expect(undRes.body.data.map((w: { id: string }) => String(w.id))).toEqual([wUnderscoreFull]);

    // Literal \ search matches ONLY wBackslashClosed (never C:Workshops, and never SQLSTATE 22025)
    const bsRes = await request(app).get("/api/v1/workshops").query({ q: "\\" }).set("Cookie", cookie);
    expect(bsRes.status).toBe(200);
    expect(bsRes.body.data.map((w: { id: string }) => String(w.id))).toEqual([wBackslashClosed]);

    // Availability = open (excludes full, manually closed, and deadline-passed)
    const openRes = await request(app).get("/api/v1/workshops").query({ availability: "open" }).set("Cookie", cookie);
    expect(openRes.status).toBe(200);
    expect(openRes.body.data.map((w: { id: string }) => String(w.id))).toEqual([
      wPercent, wPercentLookalike, wUnderscoreLookalike, wBackslashLookalike
    ]);

    // Availability = full
    const fullRes = await request(app).get("/api/v1/workshops").query({ availability: "full" }).set("Cookie", cookie);
    expect(fullRes.status).toBe(200);
    expect(fullRes.body.data.map((w: { id: string }) => String(w.id))).toEqual([wUnderscoreFull]);

    // Availability = closed (manually closed OR deadline passed)
    const closedRes = await request(app).get("/api/v1/workshops").query({ availability: "closed" }).set("Cookie", cookie);
    expect(closedRes.status).toBe(200);
    expect(closedRes.body.data.map((w: { id: string }) => String(w.id))).toEqual([wBackslashClosed, wDeadlineClosed]);

    // Date range from/to (inclusive bounds)
    const dateRes = await request(app)
      .get("/api/v1/workshops")
      .query({ from: "2026-12-16T09:00:00Z", to: "2026-12-19T09:00:00Z" })
      .set("Cookie", cookie);
    expect(dateRes.status).toBe(200);
    expect(dateRes.body.data.map((w: { id: string }) => String(w.id))).toEqual([
      wPercentLookalike, wUnderscoreFull, wUnderscoreLookalike
    ]);

    // Combined q + availability + date range
    const combinedRes = await request(app)
      .get("/api/v1/workshops")
      .query({ q: "robotics", availability: "open", from: "2026-12-18T00:00:00+00:00", to: "2026-12-20T00:00:00+00:00" })
      .set("Cookie", cookie);
    expect(combinedRes.status).toBe(200);
    expect(combinedRes.body.data.map((w: { id: string }) => String(w.id))).toEqual([wUnderscoreLookalike]);

    // Unmatched query returns 200 []
    const emptyRes = await request(app).get("/api/v1/workshops").query({ q: "nonexistent-xyz-999" }).set("Cookie", cookie);
    expect(emptyRes.status).toBe(200);
    expect(emptyRes.body.data).toEqual([]);
  });

  it("STS-F09-02: GET /api/v1/organizer/workshops and GET /api/v1/organizer/workshops/:id/registrations filter accurately with strict owner isolation and stable cursor pagination", async () => {
    const orgACookie = await login(emails.organizerA);
    const orgBCookie = await login(emails.organizerB);

    const orgADraft = await seedWorkshop({
      ownerId: ids.organizerA,
      title: "Draft 50% Workshop",
      location: "Room_Alpha",
      status: "DRAFT"
    });
    const orgAPub = await seedWorkshop({
      ownerId: ids.organizerA,
      title: "Published Cloud Workshop",
      location: "Room_Beta",
      status: "PUBLISHED"
    });
    // Foreign organizer B workshops with matching titles/locations must never leak
    await seedWorkshop({
      ownerId: ids.organizerB,
      title: "Draft 50% Workshop",
      location: "Room_Alpha",
      status: "DRAFT"
    });
    await seedWorkshop({
      ownerId: ids.organizerB,
      title: "Published Cloud Workshop",
      location: "Room_Beta",
      status: "PUBLISHED"
    });

    // Organizer A filters own workshops by status=DRAFT and literal q=%
    const draftRes = await request(app)
      .get("/api/v1/organizer/workshops")
      .set("Origin", origin)
      .set("Cookie", orgACookie)
      .query({ status: "DRAFT", q: "50%" });
    expect(draftRes.status).toBe(200);
    expect(draftRes.body.data.map((w: { id: string }) => String(w.id))).toEqual([orgADraft]);
    expect(draftRes.body.data.every((w: { owner_user_id: string }) => String(w.owner_user_id) === ids.organizerA)).toBe(true);

    // Organizer A filters by status=PUBLISHED
    const pubRes = await request(app)
      .get("/api/v1/organizer/workshops")
      .set("Origin", origin)
      .set("Cookie", orgACookie)
      .query({ status: "PUBLISHED" });
    expect(pubRes.status).toBe(200);
    expect(pubRes.body.data.map((w: { id: string }) => String(w.id))).toEqual([orgAPub]);

    // Seed mixed roster on orgAPub (newest first by registered_at DESC)
    const regCheckedInNewest = await seedRegistration({
      workshopId: orgAPub,
      participantId: ids.participantA,
      status: "ACTIVE",
      registeredAt: "2026-12-09T12:00:00.000000Z",
      checkedInAt: "2026-12-10T09:30:00.000000Z"
    });
    const regCheckedInOlder = await seedRegistration({
      workshopId: orgAPub,
      participantId: ids.participantB,
      status: "ACTIVE",
      registeredAt: "2026-12-09T11:00:00.000000Z",
      checkedInAt: "2026-12-10T09:15:00.000000Z"
    });
    const regActiveUnchecked = await seedRegistration({
      workshopId: orgAPub,
      participantId: ids.participantC,
      status: "ACTIVE",
      registeredAt: "2026-12-09T10:00:00.000000Z",
      checkedInAt: null
    });
    const regCancelled = await seedRegistration({
      workshopId: orgAPub,
      participantId: ids.participantA,
      status: "CANCELLED",
      registeredAt: "2026-12-09T09:00:00.000000Z",
      checkedInAt: null
    });

    // Filter roster: status=ACTIVE & attendance=CHECKED_IN with limit=1 cursor traversal
    const page1 = await request(app)
      .get(`/api/v1/organizer/workshops/${orgAPub}/registrations`)
      .set("Cookie", orgACookie)
      .query({ status: "ACTIVE", attendance: "CHECKED_IN", limit: "1" });
    expect(page1.status).toBe(200);
    expect(page1.headers["cache-control"]).toBe("no-store");
    expect(page1.body.data.map((r: { registration_id: string }) => r.registration_id)).toEqual([regCheckedInNewest]);
    expect(page1.body.pagination.next_cursor).toBeTruthy();

    const page2 = await request(app)
      .get(`/api/v1/organizer/workshops/${orgAPub}/registrations`)
      .set("Cookie", orgACookie)
      .query({ status: "ACTIVE", attendance: "CHECKED_IN", limit: "1", cursor: page1.body.pagination.next_cursor });
    expect(page2.status).toBe(200);
    expect(page2.body.data.map((r: { registration_id: string }) => r.registration_id)).toEqual([regCheckedInOlder]);
    expect(page2.body.pagination.next_cursor).toBeNull();

    // Filter roster: status=ACTIVE & attendance=NOT_CHECKED_IN
    const uncheckedRes = await request(app)
      .get(`/api/v1/organizer/workshops/${orgAPub}/registrations`)
      .set("Cookie", orgACookie)
      .query({ status: "ACTIVE", attendance: "NOT_CHECKED_IN" });
    expect(uncheckedRes.status).toBe(200);
    expect(uncheckedRes.body.data.map((r: { registration_id: string }) => r.registration_id)).toEqual([regActiveUnchecked]);

    // Filter roster: status=CANCELLED
    const cancelledRes = await request(app)
      .get(`/api/v1/organizer/workshops/${orgAPub}/registrations`)
      .set("Cookie", orgACookie)
      .query({ status: "CANCELLED" });
    expect(cancelledRes.status).toBe(200);
    expect(cancelledRes.body.data.map((r: { registration_id: string }) => r.registration_id)).toEqual([regCancelled]);

    // Foreign organizer B gets 404 even with valid filters
    const foreignRes = await request(app)
      .get(`/api/v1/organizer/workshops/${orgAPub}/registrations`)
      .set("Cookie", orgBCookie)
      .query({ status: "ACTIVE", attendance: "CHECKED_IN" });
    expect(foreignRes.status).toBe(404);
  });

  it("STS-F09-03: rejects invalid filter parameters across all three endpoints with 400 VALIDATION", async () => {
    const partCookie = await login(emails.participantA);
    const orgCookie = await login(emails.organizerA);
    const orgPub = await seedWorkshop({ ownerId: ids.organizerA, status: "PUBLISHED" });

    // Participant GET /workshops invalid params
    const badParticipantQueries = [
      { availability: "invalid" },
      { availability: "OPEN" },
      { q: "a".repeat(101) },
      { q: "bad\u0000query" },
      { from: "2026-12-01T10:00:00" }, // naive timestamp without offset
      { to: "not-a-timestamp" },
      { from: "2026-02-30T10:00:00Z" },
      { from: "2026-12-20T10:00:00Z", to: "2026-12-19T10:00:00Z" }, // from > to
      { from: "2026-12-20T10:00:00.000002Z", to: "2026-12-20T10:00:00.000001Z" } // microsecond from > to
    ];
    for (const query of badParticipantQueries) {
      const res = await request(app).get("/api/v1/workshops").query(query).set("Cookie", partCookie);
      expect(res.status, `Expected 400 for ${JSON.stringify(query)}`).toBe(400);
      expect(res.body.error?.code).toBe("VALIDATION");
    }

    // Repeated duplicate query parameter -> 400 VALIDATION
    const dupRes = await request(app).get("/api/v1/workshops?q=one&q=two").set("Cookie", partCookie);
    expect(dupRes.status).toBe(400);
    expect(dupRes.body.error?.code).toBe("VALIDATION");

    // Organizer GET /organizer/workshops invalid params
    for (const query of [{ status: "BAD" }, { status: "draft" }, { q: "x".repeat(101) }]) {
      const res = await request(app)
        .get("/api/v1/organizer/workshops")
        .set("Origin", origin)
        .set("Cookie", orgCookie)
        .query(query);
      expect(res.status, `Expected 400 for organizer query ${JSON.stringify(query)}`).toBe(400);
      expect(res.body.error?.code).toBe("VALIDATION");
    }

    // Organizer GET /organizer/workshops/:id/registrations invalid params
    for (const query of [{ status: "BAD" }, { attendance: "MAYBE" }, { status: "active" }, { attendance: "checked_in" }]) {
      const res = await request(app)
        .get(`/api/v1/organizer/workshops/${orgPub}/registrations`)
        .set("Cookie", orgCookie)
        .query(query);
      expect(res.status, `Expected 400 for roster query ${JSON.stringify(query)}`).toBe(400);
      expect(res.body.error?.code).toBe("VALIDATION");
    }
  });

  it("R-03 (AC-F09-03 / DEC-04): orders years 0001-0099 accurately and compares >9-digit fractional timestamps without truncation", async () => {
    const partCookie = await login(emails.participantA);
    await seedWorkshop({
      title: "Modern Workshop",
      startsAt: "2026-12-20T10:00:00.000000Z",
      endsAt: "2026-12-20T12:00:00.000000Z"
    });

    // Valid increasing range crossing year 0099 -> 0100 (Date.UTC(99,...) bug would treat 0099 as 1999)
    const validAncient = await request(app)
      .get("/api/v1/workshops")
      .query({ from: "0099-01-01T00:00:00Z", to: "0100-01-01T00:00:00Z" })
      .set("Cookie", partCookie);
    expect(validAncient.status).toBe(200);
    expect(validAncient.body.data).toEqual([]);

    // Reversed range 0100 -> 0099 MUST be rejected with 400 VALIDATION
    const reversedAncient = await request(app)
      .get("/api/v1/workshops")
      .query({ from: "0100-01-01T00:00:00Z", to: "0099-01-01T00:00:00Z" })
      .set("Cookie", partCookie);
    expect(reversedAncient.status).toBe(400);
    expect(reversedAncient.body.error?.code).toBe("VALIDATION");

    // Years 0001 -> 0002 accepted; 0002 -> 0001 rejected
    const validYear1 = await request(app)
      .get("/api/v1/workshops")
      .query({ from: "0001-01-01T00:00:00Z", to: "0002-01-01T00:00:00Z" })
      .set("Cookie", partCookie);
    expect(validYear1.status).toBe(200);

    const reversedYear1 = await request(app)
      .get("/api/v1/workshops")
      .query({ from: "0002-01-01T00:00:00Z", to: "0001-01-01T00:00:00Z" })
      .set("Cookie", partCookie);
    expect(reversedYear1.status).toBe(400);
    expect(reversedYear1.body.error?.code).toBe("VALIDATION");

    // Fractional digits beyond 9 digits: increasing accepted, reversed rejected (no silent 9-digit truncation)
    const validHighPrec = await request(app)
      .get("/api/v1/workshops")
      .query({ from: "2026-12-20T10:00:00.000000000001Z", to: "2026-12-20T10:00:00.000000000002Z" })
      .set("Cookie", partCookie);
    expect(validHighPrec.status).toBe(200);

    const reversedHighPrec = await request(app)
      .get("/api/v1/workshops")
      .query({ from: "2026-12-20T10:00:00.000000000002Z", to: "2026-12-20T10:00:00.000000000001Z" })
      .set("Cookie", partCookie);
    expect(reversedHighPrec.status).toBe(400);
    expect(reversedHighPrec.body.error?.code).toBe("VALIDATION");
  });

  it("R-04 (AC-F09-03): rejects explicitly supplied empty enum/timestamp filter values across all three endpoints while keeping blank trimmed q valid", async () => {
    const partCookie = await login(emails.participantA);
    const orgCookie = await login(emails.organizerA);
    const orgPub = await seedWorkshop({ ownerId: ids.organizerA, status: "PUBLISHED" });

    // Explicitly empty availability, from, to on GET /workshops -> 400 VALIDATION
    for (const qs of ["availability=", "from=", "to="]) {
      const res = await request(app).get(`/api/v1/workshops?${qs}`).set("Cookie", partCookie);
      expect(res.status, `Expected 400 for /workshops?${qs}`).toBe(400);
      expect(res.body.error?.code).toBe("VALIDATION");
    }

    // Blank trimmed q remains valid (unfiltered 200)
    const blankQ = await request(app).get("/api/v1/workshops?q=%20%20").set("Cookie", partCookie);
    expect(blankQ.status).toBe(200);

    // Explicitly empty status on GET /organizer/workshops -> 400 VALIDATION
    const orgEmptyStatus = await request(app)
      .get("/api/v1/organizer/workshops?status=")
      .set("Origin", origin)
      .set("Cookie", orgCookie);
    expect(orgEmptyStatus.status).toBe(400);
    expect(orgEmptyStatus.body.error?.code).toBe("VALIDATION");

    // Explicitly empty status or attendance on GET /organizer/workshops/:id/registrations -> 400 VALIDATION
    for (const qs of ["status=", "attendance="]) {
      const res = await request(app)
        .get(`/api/v1/organizer/workshops/${orgPub}/registrations?${qs}`)
        .set("Cookie", orgCookie);
      expect(res.status, `Expected 400 for roster?${qs}`).toBe(400);
      expect(res.body.error?.code).toBe("VALIDATION");
    }
  });
});
