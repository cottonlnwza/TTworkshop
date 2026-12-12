import React, { useEffect, useRef, useState, type FormEvent } from "react";

type Registration = {
  registration_id: string;
  status: string;
  registered_at: string;
  cancelled_at?: string | null;
  checked_in_at?: string | null;
  workshop: { workshop_id: string; title: string; starts_at: string };
};
type RosterRow = {
  registration_id: string;
  participant_id: string;
  status: string;
  registered_at: string;
  cancelled_at?: string | null;
  checked_in_at?: string | null;
};
type AttendanceSummary = {
  workshop_id: string;
  status: string;
  capacity: number;
  active_count: number;
  cancelled_count: number;
  checked_in_count: number;
  remaining_seats: number;
  no_show_count: number;
  attendance_rate_percent: number;
  workshop_ended: boolean;
};
type ViewError = "expired" | "forbidden" | "unavailable" | "general";
const api = "/api/v1";

function apiErrorMessage(body: unknown, fallback: string): string {
  if (body && typeof body === "object" && "error" in body) {
    const error = body.error;
    if (error && typeof error === "object" && "message" in error && typeof error.message === "string") {
      return error.message;
    }
  }
  return fallback;
}

function displayTime(value: string): string {
  return new Date(value).toLocaleString("th-TH", { dateStyle: "medium", timeStyle: "short" });
}

function errorForStatus(status: number): { kind: ViewError; message: string } {
  if (status === 401) return { kind: "expired", message: "Your session has expired. Please sign in again." };
  if (status === 403) return { kind: "forbidden", message: "You do not have permission to view this information." };
  if (status === 404) return { kind: "unavailable", message: "This registration or workshop roster is unavailable." };
  return { kind: "general", message: "Unable to load registration information. Please try again." };
}

function ViewHeader({ title, backHref, backLabel }: {
  title: string; backHref: string; backLabel: string;
}) {
  return <header>
    <span className="brand">TT / WORKSHOP</span>
    <span className="tag">{title}</span>
    <a href={backHref} style={{ marginLeft: "auto" }}>{backLabel}</a>
  </header>;
}

export function ParticipantRegistrationViews({ registrationId }: { registrationId?: string }) {
  const [rows, setRows] = useState<Registration[]>([]);
  const [detail, setDetail] = useState<Registration | null>(null);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState("");
  const [actionError, setActionError] = useState("");
  const [error, setError] = useState("");
  const [errorKind, setErrorKind] = useState<ViewError | null>(null);

  async function cancelRegistration(targetId: string) {
    if (cancellingId) return;
    setCancellingId(targetId);
    setActionError("");
    setActionMessage("");
    try {
      const response = await fetch(
        api + "/me/registrations/" + encodeURIComponent(targetId) + "/cancel",
        {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json", Origin: window.location.origin },
          body: "{}"
        }
      );
      const body: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        if (response.status === 401) {
          setActionError("Your session has expired. Please sign in again.");
          return;
        }
        setActionError(apiErrorMessage(body, "Unable to cancel registration. Please try again."));
        return;
      }
      setActionMessage("Registration cancelled · CANCELLED");
      await load();
    } catch {
      setActionError("Unable to cancel registration. Please try again.");
    } finally {
      setCancellingId(null);
    }
  }

  async function load(cursor?: string, append = false) {
    if (append) setLoadingMore(true);
    else setLoading(true);
    setError("");
    setErrorKind(null);
    try {
      const path = registrationId
        ? api + "/me/registrations/" + encodeURIComponent(registrationId)
        : api + "/me/registrations" + (cursor ? "?cursor=" + encodeURIComponent(cursor) : "");
      const response = await fetch(path, { credentials: "same-origin" });
      if (!response.ok) {
        const failure = errorForStatus(response.status);
        setError(failure.message);
        setErrorKind(failure.kind);
        setRows([]);
        setDetail(null);
        setNextCursor(null);
        return;
      }
      const body: unknown = await response.json();
      if (!body || typeof body !== "object" || !("data" in body)) {
        throw new Error("Unexpected response");
      }
      if (registrationId) {
        setDetail(body.data as Registration);
      } else {
        const page = body as { data: Registration[]; pagination?: { next_cursor?: string | null } };
        if (!Array.isArray(page.data) || !page.pagination) throw new Error("Unexpected response");
        setRows(previous => append ? [...previous, ...page.data] : page.data);
        setNextCursor(page.pagination.next_cursor ?? null);
      }
    } catch {
      setError("Unable to load registration information. Please try again.");
      setErrorKind("general");
      setRows([]);
      setDetail(null);
      setNextCursor(null);
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  }

  useEffect(() => { void load(); }, [registrationId]);

  return <main className="page">
    <ViewHeader title="Participant registrations" backHref="/" backLabel="Back to workshops" />
    <section className="panel" aria-label="Participant registrations">
      <h1>{registrationId ? "Registration details" : "My registrations"}</h1>
      {loading ? <p role="status">Loading registrations...</p> : null}
      {error && <p role="alert" className="error" data-error-kind={errorKind}>{error}</p>}
      {actionError && <p role="alert" className="error">{actionError}</p>}
      {actionMessage && <p role="status" className="success">{actionMessage}</p>}
      {!loading && !error && registrationId && detail && <>
        <h2>{detail.workshop.title}</h2>
        <p><strong>Registration:</strong> {detail.registration_id}</p>
        <p><strong>Status:</strong> {detail.status}</p>
        <p><strong>Workshop starts:</strong> {displayTime(detail.workshop.starts_at)}</p>
        <p><strong>Registered:</strong> {displayTime(detail.registered_at)}</p>
        {detail.cancelled_at && <p><strong>Cancelled:</strong> {displayTime(detail.cancelled_at)}</p>}
        {detail.checked_in_at && <p><strong>Attendance:</strong> Checked in ({displayTime(detail.checked_in_at)})</p>}
        {detail.status === "ACTIVE" && (
          <button
            type="button"
            disabled={cancellingId === detail.registration_id || Boolean(detail.checked_in_at)}
            onClick={() => { void cancelRegistration(detail.registration_id); }}
          >
            {cancellingId === detail.registration_id ? "Cancelling..." : "Cancel registration"}
          </button>
        )}
      </>}
      {!loading && !error && !registrationId && rows.length === 0 &&
        <p className="muted">You do not have any registrations yet.</p>}
      {!registrationId && rows.length > 0 && <ul className="workshop-list">
        {rows.map(row => <li key={row.registration_id}>
          <h2>{row.workshop.title}</h2>
          <p><strong>Status:</strong> {row.status}</p>
          <p><strong>Workshop starts:</strong> {displayTime(row.workshop.starts_at)}</p>
          <p><strong>Registered:</strong> {displayTime(row.registered_at)}</p>
          {row.cancelled_at && <p><strong>Cancelled:</strong> {displayTime(row.cancelled_at)}</p>}
          {row.checked_in_at && <p><strong>Attendance:</strong> Checked in ({displayTime(row.checked_in_at)})</p>}
          {row.status === "ACTIVE" && (
            <button
              type="button"
              disabled={cancellingId === row.registration_id || Boolean(row.checked_in_at)}
              onClick={() => { void cancelRegistration(row.registration_id); }}
            >
              {cancellingId === row.registration_id ? "Cancelling..." : "Cancel registration"}
            </button>
          )}
          <a href={"/my-registrations/" + encodeURIComponent(row.registration_id)}>View registration</a>
        </li>)}
      </ul>}
      {!registrationId && nextCursor && !error &&
        <button type="button" disabled={loadingMore} onClick={() => { void load(nextCursor, true); }}>
          {loadingMore ? "Loading..." : "Load more registrations"}
        </button>}
    </section>
    <footer>F-04 Participant Registration Views</footer>
  </main>;
}

type RosterFilters = {
  status: "ALL" | "ACTIVE" | "CANCELLED";
  attendance: "ALL" | "CHECKED_IN" | "NOT_CHECKED_IN";
};
const DEFAULT_ROSTER_FILTERS: RosterFilters = { status: "ALL", attendance: "ALL" };

function buildRosterUrl(workshopId: string, filters: RosterFilters, cursor?: string): string {
  const base = api + "/organizer/workshops/" + encodeURIComponent(workshopId) + "/registrations";
  const params = new URLSearchParams();
  if (filters.status !== "ALL") params.set("status", filters.status);
  if (filters.attendance !== "ALL") params.set("attendance", filters.attendance);
  if (cursor) params.set("cursor", cursor);
  const qs = params.toString();
  return qs ? `${base}?${qs}` : base;
}

function hasRosterFilters(filters: RosterFilters): boolean {
  return filters.status !== "ALL" || filters.attendance !== "ALL";
}

function parseAttendanceSummary(body: unknown): AttendanceSummary | null {
  if (!body || typeof body !== "object" || !("data" in body)) return null;
  const data = (body as { data: unknown }).data;
  if (!data || typeof data !== "object" || Array.isArray(data)) return null;
  const candidate = data as Record<string, unknown>;
  if (
    typeof candidate.workshop_id !== "string" ||
    typeof candidate.status !== "string" ||
    typeof candidate.capacity !== "number" ||
    typeof candidate.active_count !== "number" ||
    typeof candidate.cancelled_count !== "number" ||
    typeof candidate.checked_in_count !== "number" ||
    typeof candidate.remaining_seats !== "number" ||
    typeof candidate.no_show_count !== "number" ||
    typeof candidate.attendance_rate_percent !== "number" ||
    typeof candidate.workshop_ended !== "boolean"
  ) {
    return null;
  }
  return candidate as unknown as AttendanceSummary;
}

export function OrganizerRegistrationRoster({ workshopId }: { workshopId: string }) {
  const [rows, setRows] = useState<RosterRow[]>([]);
  const [summary, setSummary] = useState<AttendanceSummary | null>(null);
  const [summaryLoading, setSummaryLoading] = useState(true);
  const [summaryError, setSummaryError] = useState("");
  const summarySeqRef = useRef(0);
  const [draftFilters, setDraftFilters] = useState<RosterFilters>(DEFAULT_ROSTER_FILTERS);
  const [appliedFilters, setAppliedFilters] = useState<RosterFilters>(DEFAULT_ROSTER_FILTERS);
  const appliedFiltersRef = useRef<RosterFilters>(DEFAULT_ROSTER_FILTERS);
  const activeWorkshopIdRef = useRef(workshopId);
  const requestSeqRef = useRef(0);
  const inFlightGetCountRef = useRef(0);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [checkingInId, setCheckingInId] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState("");
  const [actionError, setActionError] = useState("");
  const [error, setError] = useState("");
  const [errorKind, setErrorKind] = useState<ViewError | null>(null);

  async function loadSummary(targetWorkshopId: string = workshopId) {
    const seq = ++summarySeqRef.current;
    setSummaryLoading(true);
    setSummaryError("");
    try {
      const response = await fetch(
        api + "/organizer/workshops/" + encodeURIComponent(targetWorkshopId) + "/attendance-summary",
        { credentials: "same-origin" }
      );
      if (seq !== summarySeqRef.current || activeWorkshopIdRef.current !== targetWorkshopId) return;
      if (!response.ok) {
        const failure = errorForStatus(response.status);
        setSummary(null);
        setSummaryError(
          response.status === 409
            ? "Attendance summary is only available for published workshops."
            : failure.kind === "unavailable"
              ? "Attendance summary is unavailable."
              : failure.message
        );
        return;
      }
      const body: unknown = await response.json();
      if (seq !== summarySeqRef.current || activeWorkshopIdRef.current !== targetWorkshopId) return;
      const parsed = parseAttendanceSummary(body);
      if (!parsed) throw new Error("Unexpected summary response");
      setSummary(parsed);
    } catch {
      if (seq !== summarySeqRef.current || activeWorkshopIdRef.current !== targetWorkshopId) return;
      setSummary(null);
      setSummaryError("Unable to load attendance summary. Please try again.");
    } finally {
      if (seq === summarySeqRef.current && activeWorkshopIdRef.current === targetWorkshopId) {
        setSummaryLoading(false);
      }
    }
  }

  async function checkInRegistration(targetId: string) {
    if (checkingInId) return;
    const targetWorkshopId = workshopId;
    const preMutationSeq = requestSeqRef.current;
    setCheckingInId(targetId);
    setActionError("");
    setActionMessage("");
    try {
      const response = await fetch(
        api + "/organizer/workshops/" + encodeURIComponent(targetWorkshopId) +
        "/registrations/" + encodeURIComponent(targetId) + "/check-in",
        {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json", Origin: window.location.origin },
          body: "{}"
        }
      );
      const body: unknown = await response.json().catch(() => null);
      if (activeWorkshopIdRef.current !== targetWorkshopId) return;
      if (!response.ok) {
        if (response.status === 401) {
          setActionError("Your session has expired. Please sign in again.");
          return;
        }
        setActionError(apiErrorMessage(body, "Unable to check in participant. Please try again."));
        return;
      }
      setActionMessage("Participant checked in");
      const currentFilters = appliedFiltersRef.current;
      const hadConcurrentGet = inFlightGetCountRef.current > 0 || requestSeqRef.current !== preMutationSeq;
      if (currentFilters.attendance !== "ALL" || hadConcurrentGet) {
        // R-01 / R-01b: Invalidate any pre-mutation GET (including ALL after Reset/Apply)
        // and re-fetch authoritative post-commit membership with coherent pagination.
        await Promise.all([
          load(undefined, false, currentFilters),
          loadSummary(targetWorkshopId)
        ]);
      } else {
        if (body && typeof body === "object" && "data" in body && body.data) {
          const updated = body.data as RosterRow;
          setRows(previous => previous.map(r => r.registration_id === updated.registration_id ? updated : r));
        }
        await loadSummary(targetWorkshopId);
      }
    } catch {
      if (activeWorkshopIdRef.current !== targetWorkshopId) return;
      setActionError("Unable to check in participant. Please try again.");
    } finally {
      setCheckingInId(null);
    }
  }

  async function load(cursor?: string, append = false, filters: RosterFilters = appliedFiltersRef.current) {
    if (append && loading) return;
    const reqId = ++requestSeqRef.current;
    inFlightGetCountRef.current += 1;
    if (append) {
      setLoadingMore(true);
    } else {
      setLoading(true);
      setLoadingMore(false);
      // R-01b / R-02: Clear stale rows and cursor immediately on replacement loads
      // so stale items cannot be clicked or paginated while new results are loading.
      setRows([]);
      setNextCursor(null);
    }
    setError("");
    setErrorKind(null);
    try {
      const path = buildRosterUrl(workshopId, filters, cursor);
      const response = await fetch(path, { credentials: "same-origin" });
      if (reqId !== requestSeqRef.current) return;
      if (!response.ok) {
        const failure = errorForStatus(response.status);
        setError(failure.kind === "unavailable"
          ? "This workshop roster is unavailable."
          : failure.message);
        setErrorKind(failure.kind);
        setRows([]);
        setNextCursor(null);
        if (response.status === 401 || response.status === 403 || response.status === 404) {
          summarySeqRef.current += 1;
          setSummary(null);
          setSummaryError("");
          setSummaryLoading(false);
        }
        return;
      }
      const body: unknown = await response.json();
      if (reqId !== requestSeqRef.current) return;
      if (!body || typeof body !== "object" || !("data" in body)) throw new Error("Unexpected response");
      const page = body as { data: RosterRow[]; pagination?: { next_cursor?: string | null } };
      if (!Array.isArray(page.data) || !page.pagination) throw new Error("Unexpected response");
      setRows(previous => append ? [...previous, ...page.data] : page.data);
      setNextCursor(page.pagination.next_cursor ?? null);
    } catch {
      if (reqId !== requestSeqRef.current) return;
      setError("Unable to load the workshop roster. Please try again.");
      setErrorKind("general");
      setRows([]);
      setNextCursor(null);
    } finally {
      inFlightGetCountRef.current = Math.max(0, inFlightGetCountRef.current - 1);
      if (reqId === requestSeqRef.current) {
        setLoading(false);
        setLoadingMore(false);
      }
    }
  }

  useEffect(() => {
    activeWorkshopIdRef.current = workshopId;
    appliedFiltersRef.current = DEFAULT_ROSTER_FILTERS;
    setDraftFilters(DEFAULT_ROSTER_FILTERS);
    setAppliedFilters(DEFAULT_ROSTER_FILTERS);
    setSummary(null);
    setSummaryError("");
    void load(undefined, false, DEFAULT_ROSTER_FILTERS);
    void loadSummary(workshopId);
    return () => {
      requestSeqRef.current += 1;
      summarySeqRef.current += 1;
    };
  }, [workshopId]);

  function applyRosterFilters(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const nextFilters = { ...draftFilters };
    appliedFiltersRef.current = nextFilters;
    setAppliedFilters(nextFilters);
    void load(undefined, false, nextFilters);
  }

  function resetRosterFilters() {
    appliedFiltersRef.current = DEFAULT_ROSTER_FILTERS;
    setDraftFilters(DEFAULT_ROSTER_FILTERS);
    setAppliedFilters(DEFAULT_ROSTER_FILTERS);
    void load(undefined, false, DEFAULT_ROSTER_FILTERS);
  }

  return <main className="page">
    <ViewHeader title="Organizer roster" backHref="/" backLabel="Back to workshops" />
    <section className="panel" aria-label="Workshop registration roster">
      <h1>Workshop registrations</h1>
      {!error && (
        <section className="summary-panel" aria-label="Attendance summary">
          <h2>Attendance summary</h2>
          {summaryLoading && !summary ? <p className="muted">Loading attendance summary...</p> : null}
          {!loading && summaryError ? <p role="alert" className="error">{summaryError}</p> : null}
          {summary && (
            <dl className="summary-grid">
              <div className="summary-item">
                <dt>Capacity</dt>
                <dd data-testid="summary-capacity">{summary.capacity}</dd>
              </div>
              <div className="summary-item">
                <dt>Active</dt>
                <dd data-testid="summary-active">{summary.active_count}</dd>
              </div>
              <div className="summary-item">
                <dt>Remaining seats</dt>
                <dd data-testid="summary-remaining">{summary.remaining_seats}</dd>
              </div>
              <div className="summary-item">
                <dt>Cancelled</dt>
                <dd data-testid="summary-cancelled">{summary.cancelled_count}</dd>
              </div>
              <div className="summary-item">
                <dt>Checked-in</dt>
                <dd data-testid="summary-checked-in">{summary.checked_in_count}</dd>
              </div>
              <div className="summary-item">
                <dt>No-show</dt>
                <dd data-testid="summary-no-show">
                  {summary.workshop_ended
                    ? summary.no_show_count
                    : `${summary.no_show_count} (pending until workshop ends)`}
                </dd>
              </div>
              <div className="summary-item">
                <dt>Attendance rate</dt>
                <dd data-testid="summary-rate">{`${summary.attendance_rate_percent}%`}</dd>
              </div>
            </dl>
          )}
        </section>
      )}
      <form className="filter-form" onSubmit={applyRosterFilters} aria-label="Filter workshop registrations">
        <div className="filter-grid">
          <div>
            <label htmlFor="roster-status">Status</label>
            <select
              id="roster-status"
              value={draftFilters.status}
              onChange={e => setDraftFilters(prev => ({ ...prev, status: e.target.value as RosterFilters["status"] }))}
            >
              <option value="ALL">All</option>
              <option value="ACTIVE">Active</option>
              <option value="CANCELLED">Cancelled</option>
            </select>
          </div>
          <div>
            <label htmlFor="roster-attendance">Attendance</label>
            <select
              id="roster-attendance"
              value={draftFilters.attendance}
              onChange={e => setDraftFilters(prev => ({ ...prev, attendance: e.target.value as RosterFilters["attendance"] }))}
            >
              <option value="ALL">All</option>
              <option value="CHECKED_IN">Checked-in</option>
              <option value="NOT_CHECKED_IN">Not checked-in</option>
            </select>
          </div>
        </div>
        <div className="filter-actions">
          <button type="submit" disabled={loading}>Apply filters</button>
          <button type="button" className="secondary" onClick={resetRosterFilters} disabled={loading}>Reset filters</button>
        </div>
      </form>
      {loading ? <p role="status">Loading workshop roster...</p> : null}
      {error && <p role="alert" className="error" data-error-kind={errorKind}>{error}</p>}
      {actionError && <p role="alert" className="error">{actionError}</p>}
      {actionMessage && <p role="status" className="success">{actionMessage}</p>}
      {!loading && !error && rows.length === 0 &&
        <p className="muted">
          {hasRosterFilters(appliedFilters)
            ? "No registrations match your current filters"
            : "No registrations for this workshop yet."}
        </p>}
      {rows.length > 0 && <ul className="workshop-list">
        {rows.map(row => <li key={row.registration_id}>
          <p><strong>Registration:</strong> {row.registration_id}</p>
          <p><strong>Participant ID:</strong> {row.participant_id}</p>
          <p><strong>Status:</strong> {row.status}</p>
          <p><strong>Registered:</strong> {displayTime(row.registered_at)}</p>
          {row.cancelled_at && <p><strong>Cancelled:</strong> {displayTime(row.cancelled_at)}</p>}
          {row.checked_in_at ? (
            <p><strong>Attendance:</strong> Checked in ({displayTime(row.checked_in_at)})</p>
          ) : row.status === "ACTIVE" ? (
            <button
              type="button"
              disabled={checkingInId !== null || loading}
              onClick={() => { void checkInRegistration(row.registration_id); }}
            >
              {checkingInId === row.registration_id ? "Checking in..." : "Check in"}
            </button>
          ) : null}
        </li>)}
      </ul>}
      {nextCursor && !error && !loading &&
        <button type="button" disabled={loading || loadingMore} onClick={() => { void load(nextCursor, true); }}>
          {loadingMore ? "Loading..." : "Load more registrations"}
        </button>}
    </section>
    <footer>F-04 Organizer Registration Views</footer>
  </main>;
}
