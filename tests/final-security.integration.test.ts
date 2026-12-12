import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { Pool } from "pg";
import { createApp } from "../api/app.js";
import { hashPassword } from "../api/password.js";
import { migrate } from "../api/migrate.js";
import { assertTestDatabase, requireTestDatabaseUrl } from "./helpers/testDatabase.js";

const origin = "http://localhost:5173";
const password = "synthetic-final-audit-password";
const pool = new Pool({ connectionString: requireTestDatabaseUrl(process.env.PG_TEST_URL) });
const app = createApp(pool, {
  appOrigin: origin, production: false, sessionHours: 8,
  now: () => new Date("2026-12-20T11:00:00Z")
});
type Role = "PARTICIPANT" | "ORGANIZER";
type Method = "get" | "post" | "patch";
type Actor = "pA" | "pB" | "oA" | "oB";
const cookies = {} as Record<Actor, string>;
const ids = {} as Record<Actor, string>;
let publishedA: string, publishedB: string, draftA: string, regA: string, regB: string;
async function call(method: Method, path: string, actor?: Actor, body = {}, requestOrigin = origin) {
  const req = request(app)[method]("/api/v1" + path).set("Origin", requestOrigin);
  if (actor) req.set("Cookie", cookies[actor]);
  if (method !== "get") req.send(body);
  return req;
}
async function snapshot() {
  const result = await pool.query(
    "SELECT (SELECT jsonb_agg(to_jsonb(w) ORDER BY id) FROM workshops w) AS workshops," +
    "(SELECT jsonb_agg(to_jsonb(r) ORDER BY id) FROM registrations r) AS registrations"
  );
  return result.rows[0];
}
function denied(res: Awaited<ReturnType<typeof call>>, status: number, code: string) {
  expect(res.status).toBe(status);
  expect(res.body).toEqual({ error: { code, message: expect.any(String) } });
}
beforeAll(async () => {
  await assertTestDatabase(pool);
  await migrate(pool);
  await pool.query("TRUNCATE TABLE registrations, workshops, sessions, users RESTART IDENTITY CASCADE");
  const hash = await hashPassword(password);
  for (const [actor, role] of [["pA", "PARTICIPANT"], ["pB", "PARTICIPANT"], ["oA", "ORGANIZER"], ["oB", "ORGANIZER"]] as [Actor, Role][]) {
    const email = actor.toLowerCase() + ".final-audit@example.test";
    const user = await pool.query("INSERT INTO users(email,password_hash,role) VALUES($1,$2,$3) RETURNING id::text", [email, hash, role]);
    ids[actor] = user.rows[0].id;
    const login = await request(app).post("/api/v1/auth/login").set("Origin", origin).send({email, password});
    expect(login.status).toBe(200);
    const header = login.headers["set-cookie"];
    cookies[actor] = (Array.isArray(header) ? header[0] : header).split(";")[0];
  }
  async function workshop(owner: Actor, title: string, status: "DRAFT" | "PUBLISHED") {
    const result = await pool.query(
      "INSERT INTO workshops(owner_user_id,title,description,location,starts_at,ends_at,capacity,status) " +
      "VALUES($1,$2,'Synthetic audit workshop','Room A','2026-12-20T10:00:00Z','2026-12-20T12:00:00Z',10,$3) RETURNING id::text",
      [ids[owner], title, status]
    );
    return result.rows[0].id as string;
  }
  publishedA = await workshop("oA", "Audit published A", "PUBLISHED");
  publishedB = await workshop("oB", "Audit published B", "PUBLISHED");
  draftA = await workshop("oA", "Audit private draft A", "DRAFT");
  for (const [workshopId, participant] of [[publishedA, "pA"], [publishedB, "pB"]] as [string, Actor][]) {
    const result = await pool.query("INSERT INTO registrations(workshop_id,participant_user_id,status) VALUES($1,$2,'ACTIVE') RETURNING id::text", [workshopId, ids[participant]]);
    if (participant === "pA") regA = result.rows[0].id;
    else regB = result.rows[0].id;
  }
});
afterAll(async () => { await pool.end(); });

type Probe = { label: string; method: Method; path: () => string; role: Role; foreign?: Actor; body?: Record<string, unknown> };
const probes: Probe[] = [
  {label:"F02 create",method:"post",path:()=>"/workshops",role:"ORGANIZER"},
  {label:"F02/F09 organizer filtered list",method:"get",path:()=>"/organizer/workshops?q=Audit&status=ALL",role:"ORGANIZER"},
  {label:"F02 organizer detail",method:"get",path:()=>"/organizer/workshops/"+draftA,role:"ORGANIZER",foreign:"oB"},
  {label:"F02 draft edit",method:"patch",path:()=>"/organizer/workshops/"+draftA,role:"ORGANIZER",foreign:"oB",body:{title:"Forbidden update"}},
  {label:"F02 publish",method:"post",path:()=>"/organizer/workshops/"+draftA+"/publish",role:"ORGANIZER",foreign:"oB"},
  {label:"F07 published edit",method:"patch",path:()=>"/organizer/workshops/"+publishedA,role:"ORGANIZER",foreign:"oB",body:{capacity:11}},
  {label:"F06 deadline",method:"patch",path:()=>"/organizer/workshops/"+publishedA+"/registration-deadline",role:"ORGANIZER",foreign:"oB",body:{registration_deadline:null}},
  {label:"F06 close",method:"post",path:()=>"/organizer/workshops/"+publishedA+"/close-registration",role:"ORGANIZER",foreign:"oB"},
  {label:"F06 reopen",method:"post",path:()=>"/organizer/workshops/"+publishedA+"/reopen-registration",role:"ORGANIZER",foreign:"oB"},
  {label:"F04/F09 filtered roster",method:"get",path:()=>"/organizer/workshops/"+publishedA+"/registrations?status=ACTIVE&attendance=ALL",role:"ORGANIZER",foreign:"oB"},
  {label:"F08 check-in",method:"post",path:()=>"/organizer/workshops/"+publishedA+"/registrations/"+regA+"/check-in",role:"ORGANIZER",foreign:"oB"},
  {label:"F09 attendance summary",method:"get",path:()=>"/organizer/workshops/"+publishedA+"/attendance-summary",role:"ORGANIZER",foreign:"oB"},
  {label:"F03/F09 participant filtered discovery",method:"get",path:()=>"/workshops?q=Audit&availability=all",role:"PARTICIPANT"},
  {label:"F03 participant detail",method:"get",path:()=>"/workshops/"+publishedA,role:"PARTICIPANT"},
  {label:"F03/BR05b registration",method:"post",path:()=>"/workshops/"+publishedA+"/registrations",role:"PARTICIPANT",body:{participant_user_id:"999999"}},
  {label:"F04 participant list",method:"get",path:()=>"/me/registrations",role:"PARTICIPANT"},
  {label:"F04 participant private detail",method:"get",path:()=>"/me/registrations/"+regA,role:"PARTICIPANT",foreign:"pB"},
  {label:"F05 cancellation",method:"post",path:()=>"/me/registrations/"+regA+"/cancel",role:"PARTICIPANT",foreign:"pB"}
];

describe("Final baseline API security audit (BR-01 / NFR-01, Issue #91)", () => {
  it.each(probes)("$label rejects anonymous, wrong role, foreign owner where applicable and wrong Origin writes without DB mutation", async ({method,path,role,foreign,body}) => {
    const before = await snapshot();
    denied(await call(method,path(),undefined,body),401,"UNAUTHENTICATED");
    denied(await call(method,path(),role==="ORGANIZER"?"pA":"oA",body),403,"FORBIDDEN");
    if (foreign) denied(await call(method,path(),foreign,body),404,"NOT_FOUND");
    if (method !== "get") denied(await call(method,path(),role==="ORGANIZER"?"oA":"pA",body,"https://foreign.example.test"),403,"FORBIDDEN_ORIGIN");
    expect(await snapshot()).toEqual(before);
  });

  it("F01 session endpoints reject anonymous /me and logout; valid identity stays server-derived", async () => {
    denied(await call("get","/auth/me"),401,"UNAUTHENTICATED");
    denied(await call("post","/auth/logout"),401,"UNAUTHENTICATED");
    denied(await call("post","/auth/logout","pA",{},"https://foreign.example.test"),403,"FORBIDDEN_ORIGIN");
    const res = await call("get","/auth/me","pA");
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({id:ids.pA,role:"PARTICIPANT"});
    expect(res.body.data).not.toHaveProperty("password_hash");
  });

  it("F02/F03/F04/F09 list isolation, private drafts and cross-workshop check-in remain backend enforced", async () => {
    const before = await snapshot();
    const owned = await call("get","/organizer/workshops?q=Audit","oB");
    expect(owned.status).toBe(200);
    expect(owned.body.data.map((w: {id:string})=>String(w.id))).toEqual([publishedB]);
    const discovery = await call("get","/workshops?q=Audit","pA");
    expect(discovery.status).toBe(200);
    expect(discovery.body.data.map((w: {id:string})=>String(w.id)).sort()).toEqual([publishedA,publishedB].sort());
    denied(await call("get","/workshops/"+draftA,"pA"),404,"NOT_FOUND");
    denied(await call("post","/workshops/"+draftA+"/registrations","pA"),404,"NOT_FOUND");
    const mine = await call("get","/me/registrations","pB");
    expect(mine.status).toBe(200);
    expect(mine.body.data.map((r: {registration_id:string})=>r.registration_id)).toEqual([regB]);
    denied(await call("post","/organizer/workshops/"+publishedA+"/registrations/"+regB+"/check-in","oA"),404,"NOT_FOUND");
    const summary = await call("get","/organizer/workshops/"+publishedA+"/attendance-summary","oA");
    expect(summary.status).toBe(200);
    expect(summary.headers["cache-control"]).toBe("no-store");
    expect(Object.keys(summary.body.data).sort()).toEqual(["workshop_id","status","capacity","active_count","cancelled_count","checked_in_count","remaining_seats","no_show_count","attendance_rate_percent","workshop_ended"].sort());
    expect(await snapshot()).toEqual(before);
  });

  it("F02 invalid publish IDs return safe 404 rather than DB error", async () => {
    const before = await snapshot();
    for (const id of ["not-a-number","9223372036854775808","999999"]) {
      denied(await call("post","/organizer/workshops/"+id+"/publish","oA"),404,"NOT_FOUND");
    }
    expect(await snapshot()).toEqual(before);
  });
});
