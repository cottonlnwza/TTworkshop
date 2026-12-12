import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { chromium, type Browser, type Page } from "playwright-core";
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

const password = "synthetic-f09-attendance-browser-password";
const participantEmail = "participant.f09a.browser@example.test";
const organizerEmail = "organizer.f09a.browser@example.test";
const databaseUrl = requireTestDatabaseUrl(process.env.PG_TEST_URL);
const pool = new Pool({ connectionString: databaseUrl });

let apiProcess: ChildProcess;
let apiPort: number;
let vite: ViteDevServer;
let browser: Browser;
let webOrigin: string;
let activeWorkshopId: string;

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
  if (!address || typeof address === "string") throw new Error("Unable to reserve F-09 attendance API port");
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
    const timeout = setTimeout(() => { void fail("Timed out waiting for F-09 attendance API", output); }, 15000);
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
    child.once("error", error => { void fail("F-09 attendance API spawn error: " + error.message, output); });
    child.once("exit", (code, signal) => {
      if (!settled) void fail(`F-09 attendance API exited early (${code}/${signal})`, output);
    });
  });
}

async function assertNoHorizontalOverflow(page: Page, label: string) {
  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth
  }));
  expect(
    metrics.scrollWidth,
    `${label}: horizontal overflow detected (scrollWidth=${metrics.scrollWidth} > innerWidth=${metrics.innerWidth})`
  ).toBeLessThanOrEqual(metrics.innerWidth);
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
  const users = await pool.query<{ id: string; role: string }>(
    "INSERT INTO users(email,password_hash,role) VALUES ($1,$3,'PARTICIPANT'),($2,$3,'ORGANIZER') RETURNING id::text AS id, role",
    [participantEmail, organizerEmail, passwordHash]
  );
  const participantId = users.rows.find(r => r.role === "PARTICIPANT")!.id;
  const organizerId = users.rows.find(r => r.role === "ORGANIZER")!.id;
  const now = new Date();
  const activeStart = new Date(now.getTime() - 15 * 60_000).toISOString();
  const activeEnd = new Date(now.getTime() + 90 * 60_000).toISOString();
  const futureStart = new Date(now.getTime() + 7 * 24 * 60 * 60_000).toISOString();
  const futureEnd = new Date(now.getTime() + 7 * 24 * 60 * 60_000 + 2 * 60 * 60_000).toISOString();

  const activeWs = await pool.query<{ id: string }>(
    `INSERT INTO workshops(owner_user_id,title,description,location,starts_at,ends_at,capacity,registration_deadline,status)
     VALUES ($1,'Live Attendance E2E Workshop','Active window workshop for attendance summary','Main Hall 101',$2,$3,5,NULL,'PUBLISHED') RETURNING id::text AS id`,
    [organizerId, activeStart, activeEnd]
  );
  activeWorkshopId = activeWs.rows[0]!.id;

  await pool.query(
    `INSERT INTO workshops(owner_user_id,title,description,location,starts_at,ends_at,capacity,registration_deadline,status)
     VALUES ($1,'Upcoming Responsive Workshop','Future workshop for participant discovery','Lab 202',$2,$3,10,NULL,'PUBLISHED')`,
    [organizerId, futureStart, futureEnd]
  );
  await pool.query(
    `INSERT INTO workshops(owner_user_id,title,description,location,starts_at,ends_at,capacity,registration_deadline,status)
     VALUES ($1,'Draft Responsive Workshop','Draft workshop for edit form','Lab 203',$2,$3,8,NULL,'DRAFT')`,
    [organizerId, futureStart, futureEnd]
  );

  await pool.query(
    "INSERT INTO registrations(workshop_id, participant_user_id, status) VALUES ($1,$2,'ACTIVE')",
    [activeWorkshopId, participantId]
  );
});

afterAll(async () => {
  await browser?.close();
  await vite?.close();
  await stopApiProcess(apiProcess);
  await pool.end();
});

describe("F-09 Part 2 Browser E2E & NFR-05 Responsive Viewports", () => {
  it("STS-F09-09: Organizer views live Attendance Summary, checks in Participant, observes refreshed server metrics across reload, and all critical journeys have zero horizontal overflow at 375x812 and 1280x800", async () => {
    for (const viewport of [
      { name: "mobile-375x812", width: 375, height: 812 },
      { name: "desktop-1280x800", width: 1280, height: 800 }
    ]) {
      const context = await browser.newContext({ viewport: { width: viewport.width, height: viewport.height } });
      const page = await context.newPage();
      try {
        // 1. Login screen
        await page.goto(webOrigin);
        await page.waitForSelector('input[type="email"]');
        await assertNoHorizontalOverflow(page, `${viewport.name} login`);

        // 2. Participant discovery, filters, detail, and My Registrations
        await page.fill('input[type="email"]', participantEmail);
        await page.fill('input[type="password"]', password);
        await page.click('button:has-text("Sign in")');

        await page.waitForSelector('text=Upcoming Responsive Workshop');
        await assertNoHorizontalOverflow(page, `${viewport.name} participant discovery`);

        await page.fill('#participant-search', 'NoSuchResponsiveWorkshop');
        await page.click('button:has-text("Apply filters")');
        await page.getByText("No workshops match your current filters").waitFor();
        await assertNoHorizontalOverflow(page, `${viewport.name} participant empty filtered state`);
        await page.getByRole("button", { name: "Reset filters" }).click();
        await page.getByText("Live Attendance E2E Workshop").waitFor();
        await assertNoHorizontalOverflow(page, `${viewport.name} participant reset`);
        await page.fill('#participant-search', 'Upcoming');
        await page.click('button:has-text("Apply filters")');
        await page.waitForSelector('text=Upcoming Responsive Workshop');
        await assertNoHorizontalOverflow(page, `${viewport.name} participant filtered`);

        await page.click('button:has-text("View details")');
        await page.waitForSelector('article[aria-label="Workshop details"]');
        await assertNoHorizontalOverflow(page, `${viewport.name} participant detail`);

        await page.goto(`${webOrigin}/my-registrations`);
        await page.waitForSelector('text=Live Attendance E2E Workshop');
        await assertNoHorizontalOverflow(page, `${viewport.name} my registrations`);

        // Sign out Participant
        await page.goto(webOrigin);
        await page.click('button:has-text("Sign out")');
        await page.waitForSelector('input[type="email"]');

        // 3. Organizer list, edit form, and roster + Attendance Summary
        await page.fill('input[type="email"]', organizerEmail);
        await page.fill('input[type="password"]', password);
        await page.click('button:has-text("Sign in")');

        await page.waitForSelector('text=Live Attendance E2E Workshop');
        await assertNoHorizontalOverflow(page, `${viewport.name} organizer list`);

        await page.click('button:has-text("Edit workshop") >> nth=0');
        await page.waitForSelector('#pub-edit-title');
        await assertNoHorizontalOverflow(page, `${viewport.name} organizer edit`);

        await page.goto(`${webOrigin}/organizer/workshops/${activeWorkshopId}/registrations`);
        const summary = page.locator('section[aria-label="Workshop summary"]');
        await summary.getByTestId("summary-rate").waitFor();
        await page.getByText(/Participant ID:/i).first().waitFor();
        await assertNoHorizontalOverflow(page, `${viewport.name} organizer populated roster + attendance summary`);
        await page.locator("#roster-status").selectOption("CANCELLED");
        await page.getByRole("button", { name: "Apply filters" }).click();
        await page.getByText("No registrations match your current filters").waitFor();
        await assertNoHorizontalOverflow(page, `${viewport.name} organizer empty filtered roster`);
        await page.getByRole("button", { name: "Reset filters" }).click();
        await page.getByText(/Participant ID:/i).first().waitFor();
        await assertNoHorizontalOverflow(page, `${viewport.name} organizer reset populated roster`);

        // Verify live summary refresh on check-in during the first (mobile) pass,
        // and persisted post-check-in summary during the second (desktop) pass.
        if (viewport.width === 375) {
          expect(await summary.getByTestId("summary-rate").textContent()).toBe("0%");
          expect(await summary.getByTestId("summary-checked-in").textContent()).toBe("0");
          expect(await summary.getByTestId("summary-no-show").textContent()).toContain("pending until workshop ends");

          await page.click('button:has-text("Check in")');
          await page.waitForSelector('text=Participant checked in');
          await summary.getByTestId("summary-rate").filter({ hasText: "100%" }).waitFor();
          expect(await summary.getByTestId("summary-checked-in").textContent()).toBe("1");

          await page.reload();
          await summary.getByTestId("summary-rate").filter({ hasText: "100%" }).waitFor();
          expect(await summary.getByTestId("summary-checked-in").textContent()).toBe("1");
          await page.getByText(/Participant ID:/i).first().waitFor();
          await assertNoHorizontalOverflow(page, `${viewport.name} organizer populated roster after reload`);
        } else {
          await summary.getByTestId("summary-rate").filter({ hasText: "100%" }).waitFor();
          expect(await summary.getByTestId("summary-checked-in").textContent()).toBe("1");
        }
      } finally {
        await context.close();
      }
    }
  }, 60000);
});
