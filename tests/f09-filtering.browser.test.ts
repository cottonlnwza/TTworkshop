import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { chromium, type Browser } from "playwright-core";
import { existsSync } from "node:fs";
import { spawn, type ChildProcess } from "node:child_process";
import { createServer as createNetServer } from "node:net";
import { resolve } from "node:path";
import { createServer, type ViteDevServer } from "vite";
import react from "@vitejs/plugin-react";
import { Pool } from "pg";
import { migrate } from "../api/migrate.js";
import { hashPassword } from "../api/password.js";
import { requireTestDatabaseUrl, assertTestDatabase } from "./helpers/testDatabase.js";

const password = "synthetic-f09-browser-password";
const participantEmail = "participant.f09f.browser@example.test";
const organizerEmail = "organizer.f09f.browser@example.test";
const databaseUrl = requireTestDatabaseUrl(process.env.PG_TEST_URL);
const pool = new Pool({ connectionString: databaseUrl });
let apiProcess: ChildProcess;
let apiPort: number;
let vite: ViteDevServer;
let browser: Browser;
let webOrigin: string;
let publishedWorkshopId: string;

function chromePath(): string | undefined {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  if (process.platform === "win32") {
    const paths = [
      "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
      "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
      process.env.LOCALAPPDATA ? process.env.LOCALAPPDATA + "\\Google\\Chrome\\Application\\chrome.exe" : undefined
    ];
    return paths.find((path): path is string => Boolean(path && existsSync(path)));
  }
  if (process.platform === "darwin") {
    const path = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
    return existsSync(path) ? path : undefined;
  }
  return undefined;
}

async function reservePort(): Promise<number> {
  const server = createNetServer();
  await new Promise<void>((resolvePromise, rejectPromise) => {
    server.once("error", rejectPromise);
    server.listen(0, "127.0.0.1", resolvePromise);
  });
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Unable to reserve F-09 API port");
  const port = address.port;
  await new Promise<void>((resolvePromise, rejectPromise) => {
    server.close(error => (error ? rejectPromise(error) : resolvePromise()));
  });
  return port;
}

async function stopApiProcess(child: ChildProcess | undefined): Promise<void> {
  if (!child || child.exitCode !== null || child.signalCode !== null) return;
  await new Promise<void>(resolvePromise => {
    child.once("close", () => resolvePromise());
    if (!child.kill("SIGTERM")) resolvePromise();
  });
}

async function startApiProcess(): Promise<ChildProcess> {
  const child = spawn(process.execPath, [
    resolve(process.cwd(), "node_modules/tsx/dist/cli.mjs"),
    resolve(process.cwd(), "api/server.ts")
  ], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      DATABASE_URL: databaseUrl,
      APP_ORIGIN: webOrigin,
      PORT: String(apiPort),
      NODE_ENV: "test"
    },
    stdio: ["ignore", "pipe", "pipe"]
  });
  return new Promise<ChildProcess>((resolvePromise, rejectPromise) => {
    let output = "";
    let settled = false;
    const timeout = setTimeout(() => { void fail("Timed out waiting for F-09 API", output); }, 15000);
    const fail = async (message: string, detail: string) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      await stopApiProcess(child);
      rejectPromise(new Error(message + "\n" + detail));
    };
    child.stdout?.setEncoding("utf8").on("data", (chunk: string) => {
      output += chunk;
      if (!settled && output.includes("localhost:" + apiPort)) {
        settled = true;
        clearTimeout(timeout);
        resolvePromise(child);
      }
    });
    child.stderr?.setEncoding("utf8").on("data", (chunk: string) => { output += chunk; });
    child.once("error", error => { void fail("F-09 API spawn error: " + error.message, output); });
    child.once("exit", (code, signal) => {
      if (!settled) void fail(`F-09 API exited early (${code}/${signal})`, output);
    });
  });
}

beforeAll(async () => {
  await assertTestDatabase(pool);
  await migrate(pool);
  apiPort = await reservePort();
  const webPort = await reservePort();
  webOrigin = `http://localhost:${webPort}`;
  apiProcess = await startApiProcess();
  vite = await createServer({
    root: resolve(process.cwd(), "web"),
    plugins: [react()],
    server: {
      host: "127.0.0.1",
      port: webPort,
      strictPort: true,
      proxy: { "/api": `http://127.0.0.1:${apiPort}` }
    }
  });
  await vite.listen();
  const executablePath = chromePath();
  browser = await chromium.launch({
    headless: true,
    ...(executablePath ? { executablePath } : {})
  });
}, 60000);

beforeEach(async () => {
  await pool.query("TRUNCATE TABLE registrations, workshops, sessions, users RESTART IDENTITY CASCADE");
  const passwordHash = await hashPassword(password);
  const users = await pool.query(
    "INSERT INTO users(email,password_hash,role) VALUES ($1,$3,'PARTICIPANT'),($2,$3,'ORGANIZER') RETURNING id,role",
    [participantEmail, organizerEmail, passwordHash]
  );
  const participantId = String(users.rows.find(row => row.role === "PARTICIPANT").id);
  const organizerId = String(users.rows.find(row => row.role === "ORGANIZER").id);
  const futureStart1 = new Date(Date.now() + 2 * 86400_000).toISOString();
  const futureEnd1 = new Date(Date.now() + 2 * 86400_000 + 7200_000).toISOString();
  const futureStart2 = new Date(Date.now() + 5 * 86400_000).toISOString();
  const futureEnd2 = new Date(Date.now() + 5 * 86400_000 + 7200_000).toISOString();

  const wOpen = await pool.query(
    `INSERT INTO workshops(owner_user_id,title,description,location,starts_at,ends_at,capacity,registration_deadline,registration_closed,status)
     VALUES ($1,'Quantum Computing Lab','Hands-on qubits','Room Q1',$2,$3,5,NULL,false,'PUBLISHED') RETURNING id`,
    [organizerId, futureStart1, futureEnd1]
  );
  publishedWorkshopId = String(wOpen.rows[0].id);

  await pool.query(
    `INSERT INTO workshops(owner_user_id,title,description,location,starts_at,ends_at,capacity,registration_deadline,registration_closed,status)
     VALUES ($1,'Closed Robotics Track','Manually closed workshop','Room R9',$2,$3,5,NULL,true,'PUBLISHED')`,
    [organizerId, futureStart2, futureEnd2]
  );

  await pool.query(
    `INSERT INTO workshops(owner_user_id,title,description,location,status)
     VALUES ($1,'Unpublished Draft Seminar','Draft only','Room D1','DRAFT')`,
    [organizerId]
  );

  await pool.query(
    `INSERT INTO registrations(workshop_id, participant_user_id, status, checked_in_at)
     VALUES ($1,$2,'ACTIVE', now())`,
    [publishedWorkshopId, participantId]
  );
});

afterAll(async () => {
  await browser?.close();
  await vite?.close();
  await stopApiProcess(apiProcess);
  await pool.end();
});

describe("F-09 Filtering Browser E2E (P3-01)", () => {
  it("Participant filters discovery by search and availability, sees empty state, and resets; Organizer filters workshops and roster", async () => {
    // 1. Participant filtering journey
    const partCtx = await browser.newContext();
    const partPage = await partCtx.newPage();
    try {
      await partPage.goto(webOrigin);
      await partPage.fill('input[type="email"]', participantEmail);
      await partPage.fill('input[type="password"]', password);
      await partPage.click('button:has-text("Sign in")');

      await partPage.getByText("Quantum Computing Lab").waitFor();
      await partPage.getByText("Closed Robotics Track").waitFor();

      // Filter availability=open
      await partPage.getByLabel("Availability").selectOption("open");
      await partPage.getByRole("button", { name: "Apply filters" }).click();
      await partPage.getByText("Quantum Computing Lab").waitFor();
      await partPage.waitForFunction(() => !document.body.textContent?.includes("Closed Robotics Track"));

      // Search unmatched -> empty state
      await partPage.getByLabel("Search").fill("NoSuchTopic999");
      await partPage.getByRole("button", { name: "Apply filters" }).click();
      await partPage.getByText("No workshops match your current filters").waitFor();

      // Reset -> both visible again
      await partPage.getByRole("button", { name: "Reset filters" }).click();
      await partPage.getByText("Closed Robotics Track").waitFor();
    } finally {
      await partCtx.close();
    }

    // 2. Organizer list and roster filtering journey
    const orgCtx = await browser.newContext();
    const orgPage = await orgCtx.newPage();
    try {
      await orgPage.goto(webOrigin);
      await orgPage.fill('input[type="email"]', organizerEmail);
      await orgPage.fill('input[type="password"]', password);
      await orgPage.click('button:has-text("Sign in")');

      await orgPage.getByText("Unpublished Draft Seminar").waitFor();
      await orgPage.getByLabel("Status").selectOption("DRAFT");
      await orgPage.getByRole("button", { name: "Apply filters" }).click();
      await orgPage.getByText("Unpublished Draft Seminar").waitFor();
      await orgPage.waitForFunction(() => !document.body.textContent?.includes("Quantum Computing Lab"));

      await orgPage.getByRole("button", { name: "Reset filters" }).click();
      await orgPage.getByText("Quantum Computing Lab").waitFor();

      // Open roster and filter attendance
      await orgPage.goto(`${webOrigin}/organizer/workshops/${publishedWorkshopId}/registrations`);
      await orgPage.getByText(/Participant ID:/i).first().waitFor();

      await orgPage.getByLabel("Attendance").selectOption("NOT_CHECKED_IN");
      await orgPage.getByRole("button", { name: "Apply filters" }).click();
      await orgPage.getByText("No registrations match your current filters").waitFor();

      await orgPage.getByRole("button", { name: "Reset filters" }).click();
      await orgPage.getByText(/Participant ID:/i).first().waitFor();
    } finally {
      await orgCtx.close();
    }
  }, 45000);

  it("R-01 Browser E2E: checking in the last NOT_CHECKED_IN row removes it from filtered roster and displays empty state without reload", async () => {
    const now = Date.now();
    const activeStart = new Date(now - 15 * 60_000).toISOString();
    const activeEnd = new Date(now + 60 * 60_000).toISOString();
    const orgRow = await pool.query<{ id: string }>("SELECT id::text AS id FROM users WHERE email=$1", [organizerEmail]);
    const partRow = await pool.query<{ id: string }>("SELECT id::text AS id FROM users WHERE email=$1", [participantEmail]);
    const ws = await pool.query<{ id: string }>(
      `INSERT INTO workshops(owner_user_id,title,description,location,starts_at,ends_at,capacity,registration_deadline,registration_closed,status)
       VALUES ($1,'Live Checkin Filter Workshop','Active window','Room C1',$2,$3,5,NULL,false,'PUBLISHED') RETURNING id::text AS id`,
      [orgRow.rows[0]!.id, activeStart, activeEnd]
    );
    const liveWorkshopId = ws.rows[0]!.id;
    await pool.query(
      `INSERT INTO registrations(workshop_id, participant_user_id, status, checked_in_at)
       VALUES ($1,$2,'ACTIVE',NULL)`,
      [liveWorkshopId, partRow.rows[0]!.id]
    );

    const orgCtx = await browser.newContext();
    const orgPage = await orgCtx.newPage();
    try {
      await orgPage.goto(webOrigin);
      await orgPage.fill('input[type="email"]', organizerEmail);
      await orgPage.fill('input[type="password"]', password);
      await orgPage.click('button:has-text("Sign in")');
      await orgPage.getByText("Live Checkin Filter Workshop").waitFor();

      await orgPage.goto(`${webOrigin}/organizer/workshops/${liveWorkshopId}/registrations`);
      await orgPage.getByRole("button", { name: "Check in" }).waitFor();

      // Apply ACTIVE + NOT_CHECKED_IN filter
      await orgPage.getByLabel("Status").selectOption("ACTIVE");
      await orgPage.getByLabel("Attendance").selectOption("NOT_CHECKED_IN");
      await orgPage.getByRole("button", { name: "Apply filters" }).click();
      await orgPage.getByRole("button", { name: "Check in" }).waitFor();

      // Check in the sole matching row -> must disappear from NOT_CHECKED_IN results without reload
      await orgPage.getByRole("button", { name: "Check in" }).click();
      await orgPage.getByText("No registrations match your current filters").waitFor();
      expect(await orgPage.locator('button:has-text("Check in")').count()).toBe(0);
    } finally {
      await orgCtx.close();
    }
  }, 45000);

  it("R-05 Browser E2E: Participant copies visible university-timezone schedule into labeled From/To inclusive filters, sees exact match, handles invalid range, and resets", async () => {
    const orgRow = await pool.query<{ id: string }>("SELECT id::text AS id FROM users WHERE email=$1", [organizerEmail]);
    await pool.query(
      `INSERT INTO workshops(owner_user_id,title,description,location,starts_at,ends_at,capacity,registration_deadline,registration_closed,status)
       VALUES
         ($1,'Bangkok Target Session','Exact boundary target','Room TZ1','2026-12-20T10:00:00Z','2026-12-20T12:00:00Z',5,NULL,false,'PUBLISHED'),
         ($1,'Later December Session','Outside range','Room TZ2','2026-12-25T10:00:00Z','2026-12-25T12:00:00Z',5,NULL,false,'PUBLISHED')`,
      [orgRow.rows[0]!.id]
    );

    const partCtx = await browser.newContext();
    const partPage = await partCtx.newPage();
    try {
      await partPage.goto(webOrigin);
      await partPage.fill('input[type="email"]', participantEmail);
      await partPage.fill('input[type="password"]', password);
      await partPage.click('button:has-text("Sign in")');

      await partPage.getByText("Bangkok Target Session").waitFor();
      await partPage.getByText(/2026-12-20 17:00 Asia\/Bangkok/).first().waitFor();

      // Fill visible Asia/Bangkok time 2026-12-20T17:00 into labeled From/To controls
      await partPage.getByLabel("From (Asia/Bangkok)").fill("2026-12-20T17:00");
      await partPage.getByLabel("To (Asia/Bangkok)").fill("2026-12-20T17:00");
      await partPage.getByRole("button", { name: "Apply filters" }).click();

      await partPage.getByText("Bangkok Target Session").waitFor();
      await partPage.waitForFunction(() => !document.body.textContent?.includes("Later December Session"));

      // Enter reversed invalid range -> real backend returns 400 VALIDATION alert
      await partPage.getByLabel("From (Asia/Bangkok)").fill("2026-12-20T18:00");
      await partPage.getByLabel("To (Asia/Bangkok)").fill("2026-12-20T17:00");
      await partPage.getByRole("button", { name: "Apply filters" }).click();
      await partPage.getByRole("alert").getByText(/cannot be later than/i).waitFor();

      // Reset -> clears inputs and restores both workshops
      await partPage.getByRole("button", { name: "Reset filters" }).click();
      await partPage.getByText("Later December Session").waitFor();
    } finally {
      await partCtx.close();
    }
  }, 45000);
});
