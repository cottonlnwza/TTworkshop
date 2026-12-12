/// <reference types="vite/client" />
import React, { useEffect, useState, type FormEvent } from "react";

type WorkshopSummary = {
  id: string; title: string; location: string; starts_at: string;
  capacity: number; remaining_seats: number; registration_open: boolean;
  registration_deadline?: string | null;
  registration_closed?: boolean;
};
type Workshop = WorkshopSummary & {
  description: string; ends_at: string; registration_deadline: string | null; status: "PUBLISHED";
};
type ParticipantFilters = {
  q: string;
  availability: "all" | "open" | "full" | "closed";
  from: string;
  to: string;
};
const DEFAULT_FILTERS: ParticipantFilters = { q: "", availability: "all", from: "", to: "" };
const api = "/api/v1";
const UNIVERSITY_TZ = import.meta.env.VITE_UNIVERSITY_TIMEZONE || "Asia/Bangkok";
const universityDateParts = new Intl.DateTimeFormat("en-CA", {
  timeZone: UNIVERSITY_TZ,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23"
});

function localDateTimeToIso(value: string): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value);
  if (!match) return null;
  const [, yearText, monthText, dayText, hourText, minuteText] = match;
  const [year, month, day, hour, minute] = [yearText, monthText, dayText, hourText, minuteText].map(Number);
  const targetAsUtc = Date.UTC(year, month - 1, day, hour, minute);
  const check = new Date(targetAsUtc);
  if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 ||
      check.getUTCDate() !== day || check.getUTCHours() !== hour || check.getUTCMinutes() !== minute) return null;
  let timestamp = targetAsUtc;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const parts = universityDateParts.formatToParts(new Date(timestamp));
    const get = (type: string) => Number(parts.find(part => part.type === type)?.value);
    const representedAsUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"));
    timestamp += targetAsUtc - representedAsUtc;
  }
  return new Date(timestamp).toISOString();
}

function buildWorkshopsUrl(filters: ParticipantFilters): string {
  const params = new URLSearchParams();
  const trimmedQ = filters.q.trim();
  if (trimmedQ) params.set("q", trimmedQ);
  if (filters.availability !== "all") params.set("availability", filters.availability);
  if (filters.from) {
    const iso = localDateTimeToIso(filters.from) ?? filters.from;
    params.set("from", iso);
  }
  if (filters.to) {
    const iso = localDateTimeToIso(filters.to) ?? filters.to;
    params.set("to", iso);
  }
  const qs = params.toString();
  return qs ? `${api}/workshops?${qs}` : `${api}/workshops`;
}

function hasActiveFilters(filters: ParticipantFilters): boolean {
  return Boolean(filters.q.trim() || filters.availability !== "all" || filters.from || filters.to);
}

function errorMessage(body: unknown, fallback: string): string {
  if (body && typeof body === "object" && "error" in body) {
    const error = body.error;
    if (error && typeof error === "object" && "message" in error && typeof error.message === "string") return error.message;
  }
  return fallback;
}

function displayUtcTime(value: string): string {
  return value.replace("T", " ").replace(/\.\d{3}Z$/, "Z");
}

function displayUniversityTime(value: string): string | null {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const parts = universityDateParts.formatToParts(date);
  const get = (type: string) => parts.find(part => part.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")} ${get("hour")}:${get("minute")} ${UNIVERSITY_TZ}`;
}

function displayTime(value: string, suffix = ""): string {
  // DEC-04 §3 (R-05): Show configured VITE_UNIVERSITY_TIMEZONE matching From/To controls
  // while preserving canonical UTC text (and optional suffix) for existing F-07 views/tests.
  const utcText = `${displayUtcTime(value)}${suffix}`;
  const localText = displayUniversityTime(value);
  return localText ? `${utcText} · ${localText}` : utcText;
}

export function ParticipantApp() {
  const [workshops, setWorkshops] = useState<WorkshopSummary[]>([]);
  const [selected, setSelected] = useState<Workshop | null>(null);
  const [draftFilters, setDraftFilters] = useState<ParticipantFilters>(DEFAULT_FILTERS);
  const [appliedFilters, setAppliedFilters] = useState<ParticipantFilters>(DEFAULT_FILTERS);
  const [loading, setLoading] = useState(true);
  const [loadingDetails, setLoadingDetails] = useState(false);
  const [registering, setRegistering] = useState(false);
  const [registeredWorkshopIds, setRegisteredWorkshopIds] = useState<Set<string>>(() => new Set());
  const [signingOut, setSigningOut] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  async function loadWorkshops(filters: ParticipantFilters = appliedFilters) {
    setLoading(true); setError("");
    try {
      const response = await fetch(buildWorkshopsUrl(filters), { credentials: "same-origin" });
      const body: unknown = await response.json();
      if (!response.ok) throw new Error(errorMessage(body, "Unable to load published workshops."));
      if (!body || typeof body !== "object" || !("data" in body) || !Array.isArray(body.data)) {
        throw new Error("Unexpected workshop response.");
      }
      setWorkshops(body.data as WorkshopSummary[]);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to load published workshops.");
    } finally { setLoading(false); }
  }

  useEffect(() => { void loadWorkshops(DEFAULT_FILTERS); }, []);

  function applyFilters(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSelected(null);
    setSuccess("");
    const nextFilters = { ...draftFilters };
    setAppliedFilters(nextFilters);
    void loadWorkshops(nextFilters);
  }

  function resetFilters() {
    setSelected(null);
    setSuccess("");
    setDraftFilters(DEFAULT_FILTERS);
    setAppliedFilters(DEFAULT_FILTERS);
    void loadWorkshops(DEFAULT_FILTERS);
  }

  async function viewDetails(workshop: WorkshopSummary) {
    setLoadingDetails(true); setError(""); setSuccess(""); setSelected(null);
    try {
      const response = await fetch(`${api}/workshops/${workshop.id}`, { credentials: "same-origin" });
      const body: unknown = await response.json();
      if (!response.ok) throw new Error(errorMessage(body, "Unable to load workshop details."));
      if (!body || typeof body !== "object" || !("data" in body)) throw new Error("Unexpected workshop response.");
      setSelected((body as { data: Workshop }).data);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to load workshop details.");
    } finally { setLoadingDetails(false); }
  }

  async function refreshAvailability(workshopId: string): Promise<boolean> {
    try {
      const listResponse = await fetch(buildWorkshopsUrl(appliedFilters), { credentials: "same-origin" });
      const listBody: unknown = await listResponse.json();
      if (!listResponse.ok || !listBody || typeof listBody !== "object" ||
          !("data" in listBody) || !Array.isArray(listBody.data)) return false;
      setWorkshops(listBody.data as WorkshopSummary[]);

      const detailResponse = await fetch(`${api}/workshops/${workshopId}`, { credentials: "same-origin" });
      const detailBody: unknown = await detailResponse.json();
      if (!detailResponse.ok || !detailBody || typeof detailBody !== "object" || !("data" in detailBody)) return false;
      setSelected((detailBody as { data: Workshop }).data);
      return true;
    } catch {
      return false;
    }
  }

  async function register() {
    if (!selected || registering || registeredWorkshopIds.has(selected.id) ||
        selected.remaining_seats <= 0 || !selected.registration_open) return;
    setRegistering(true); setError(""); setSuccess("");
    try {
      const response = await fetch(`${api}/workshops/${selected.id}/registrations`, {
        method: "POST", credentials: "same-origin",
        headers: { "Content-Type": "application/json", Origin: window.location.origin }, body: "{}"
      });
      if (response.status !== 201) {
        const body: unknown = await response.json().catch(() => null);
        throw new Error(errorMessage(body, "Registration could not be completed."));
      }
      setRegisteredWorkshopIds(previous => new Set(previous).add(selected.id));
      setSuccess("Registration confirmed · ACTIVE");
      const body: unknown = await response.json().catch(() => null);
      if (body && typeof body === "object" && "data" in body && body.data &&
          typeof body.data === "object" && "id" in body.data && typeof body.data.id === "string") {
        setSuccess(`Registration confirmed · ${body.data.id} · ACTIVE`);
      }
      const refreshed = await refreshAvailability(selected.id);
      if (!refreshed) {
        setError("Registration succeeded, but availability could not be refreshed. Use Refresh workshops to retry.");
      }
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "Registration could not be completed.";
      setError(message);
      await refreshAvailability(selected.id);
    } finally { setRegistering(false); }
  }

  async function signOut() {
    setSigningOut(true); setError("");
    try {
      const response = await fetch(`${api}/auth/logout`, {
        method: "POST", credentials: "same-origin", headers: { Origin: window.location.origin }
      });
      if (!response.ok) throw new Error("Unable to sign out. Please try again.");
      window.location.reload();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to sign out. Please try again.");
      setSigningOut(false);
    }
  }

  return <main className="page">
    <header>
      <span className="brand">TT / WORKSHOP</span><span className="tag">Participant · Sprint 1</span>
      <a href="/my-registrations" style={{ marginLeft: "auto" }}>My registrations</a>
      <button type="button" onClick={signOut} disabled={signingOut} style={{ width: "auto" }}>
        {signingOut ? "Signing out…" : "Sign out"}
      </button>
    </header>
    <section className="panel" aria-label="Participant workshops">
      <p className="eyebrow">PUBLISHED WORKSHOPS</p>
      <h1>Discover workshops</h1>
      <p className="muted">Browse published workshops and check current seat availability.</p>
      {error && <p role="alert" className="error">{error}</p>}
      {success && <p role="status" className="success">{success}</p>}
      {!selected && (
        <form className="filter-form" onSubmit={applyFilters} aria-label="Filter workshops">
          <div className="filter-grid">
            <div>
              <label htmlFor="participant-search">Search</label>
              <input
                id="participant-search"
                type="search"
                maxLength={100}
                placeholder="Title, location, or description"
                value={draftFilters.q}
                onChange={e => setDraftFilters(prev => ({ ...prev, q: e.target.value }))}
              />
            </div>
            <div>
              <label htmlFor="participant-availability">Availability</label>
              <select
                id="participant-availability"
                value={draftFilters.availability}
                onChange={e => setDraftFilters(prev => ({ ...prev, availability: e.target.value as ParticipantFilters["availability"] }))}
              >
                <option value="all">All</option>
                <option value="open">Open</option>
                <option value="full">Full</option>
                <option value="closed">Closed</option>
              </select>
            </div>
            <div>
              <label htmlFor="participant-from">From ({UNIVERSITY_TZ})</label>
              <input
                id="participant-from"
                type="datetime-local"
                value={draftFilters.from}
                onChange={e => setDraftFilters(prev => ({ ...prev, from: e.target.value }))}
              />
            </div>
            <div>
              <label htmlFor="participant-to">To ({UNIVERSITY_TZ})</label>
              <input
                id="participant-to"
                type="datetime-local"
                value={draftFilters.to}
                onChange={e => setDraftFilters(prev => ({ ...prev, to: e.target.value }))}
              />
            </div>
          </div>
          <div className="filter-actions">
            <button type="submit" disabled={loading}>Apply filters</button>
            <button type="button" className="secondary" onClick={resetFilters} disabled={loading}>Reset filters</button>
          </div>
        </form>
      )}
      {selected ? <article aria-label="Workshop details">
        <h2>{selected.title}</h2><p>{selected.description}</p>
        <p><strong>Location:</strong> {selected.location}</p>
        <p><strong>Starts:</strong> {displayTime(selected.starts_at)}</p>
        <p><strong>Ends:</strong> {displayTime(selected.ends_at)}</p>
        <p><strong>Registration deadline:</strong> {displayTime(selected.registration_deadline ?? selected.starts_at, selected.registration_deadline ? "" : " (start time)")}</p>
        <p><strong>Seats remaining:</strong> {selected.remaining_seats} / {selected.capacity}</p>
        <p><strong>Registration:</strong> {selected.registration_closed ? "Closed" : selected.remaining_seats <= 0 ? "Full" : selected.registration_open ? "Open" : "Closed"}</p>
        <button type="button" disabled={registering || registeredWorkshopIds.has(selected.id) ||
          selected.remaining_seats <= 0 || !selected.registration_open} onClick={register}>
          {registering ? "Registering…" : registeredWorkshopIds.has(selected.id) ? "Already registered" : "Register for workshop"}
        </button>
        <button type="button" className="secondary" onClick={() => { setSelected(null); setError(""); setSuccess(""); }}>Back to workshops</button>
      </article> : loadingDetails ? <p role="status">Loading workshop details…</p> : loading ? <p role="status">Loading workshops…</p> : workshops.length === 0 ?
        <p className="muted">{hasActiveFilters(appliedFilters) ? "No workshops match your current filters" : "No published workshops are available right now."}</p> :
        <ul className="workshop-list">{workshops.map(workshop => <li key={workshop.id}>
          <h2>{workshop.title}</h2><p className="muted">{workshop.location} · {displayTime(workshop.starts_at)}</p>
          <p><strong>Registration deadline:</strong> {displayTime(workshop.registration_deadline ?? workshop.starts_at, workshop.registration_deadline ? "" : " (start time)")}</p>
          <p>Seats remaining: {workshop.remaining_seats} / {workshop.capacity}</p>
          <p><strong>Registration:</strong> {workshop.registration_closed ? "Closed" : workshop.remaining_seats <= 0 ? "Full" : workshop.registration_open ? "Open" : "Closed"}</p>
          <button type="button" onClick={() => { void viewDetails(workshop); }}>View details</button>
        </li>)}</ul>}
      <button type="button" className="secondary" onClick={() => { setSelected(null); setRegisteredWorkshopIds(new Set()); void loadWorkshops(appliedFilters); }} disabled={loading}>
        Refresh workshops
      </button>
    </section>
    <footer>F-03 Published Workshop Discovery & Registration</footer>
  </main>;
}
