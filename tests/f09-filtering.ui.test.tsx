// @vitest-environment jsdom
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ParticipantApp } from "../web/ParticipantApp.js";
import { OrganizerApp } from "../web/OrganizerApp.js";
import { OrganizerRegistrationRoster } from "../web/RegistrationViews.js";

const defaultSummary = {
  workshop_id: "77",
  status: "PUBLISHED",
  capacity: 10,
  active_count: 2,
  cancelled_count: 0,
  checked_in_count: 1,
  remaining_seats: 8,
  no_show_count: 0,
  attendance_rate_percent: 50,
  workshop_ended: false
};

function routeSummary(rosterFetcher: (url: string, init?: RequestInit) => unknown) {
  return vi.fn((url: string, init?: RequestInit) => {
    if (String(url).endsWith("/attendance-summary")) {
      return Promise.resolve({ ok: true, status: 200, json: async () => ({ data: defaultSummary }) });
    }
    return rosterFetcher(url, init);
  });
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("F-09 Filtering UI controls, empty states, and reset (P3-01 / AC-F09-09)", () => {
  it("ParticipantApp submits q/availability filters, displays filtered empty state, and resets cleanly", async () => {
    const sample = {
      id: "11",
      title: "Cloud Security 101",
      location: "Room 401",
      starts_at: "2026-12-20T10:00:00.000Z",
      capacity: 10,
      remaining_seats: 8,
      registration_open: true
    };
    const fetcher = vi.fn()
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ data: [sample] }) })
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ data: [] }) })
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ data: [sample] }) });
    vi.stubGlobal("fetch", fetcher);

    render(<ParticipantApp />);
    expect(await screen.findByText("Cloud Security 101")).toBeTruthy();

    fireEvent.change(screen.getByLabelText("Search"), { target: { value: "Nonexistent" } });
    fireEvent.change(screen.getByLabelText("Availability"), { target: { value: "open" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply filters" }));

    expect(await screen.findByText("No workshops match your current filters")).toBeTruthy();
    expect(fetcher.mock.calls[1]![0]).toBe("/api/v1/workshops?q=Nonexistent&availability=open");

    fireEvent.click(screen.getByRole("button", { name: "Reset filters" }));
    expect(await screen.findByText("Cloud Security 101")).toBeTruthy();
    expect(fetcher.mock.calls[2]![0]).toBe("/api/v1/workshops");
  });

  it("OrganizerApp filters My Workshops by search and status, shows empty state, and resets cleanly", async () => {
    const sample = {
      id: "21",
      owner_user_id: "2",
      title: "Docker Workshop",
      description: "Containers",
      location: "Lab 2",
      starts_at: "2026-12-21T10:00:00.000Z",
      ends_at: "2026-12-21T12:00:00.000Z",
      capacity: 15,
      status: "PUBLISHED",
      registration_deadline: null,
      registration_closed: false,
      created_at: "2026-12-01T00:00:00.000Z"
    };
    const fetcher = vi.fn()
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ data: [sample] }) })
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ data: [] }) })
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ data: [sample] }) });
    vi.stubGlobal("fetch", fetcher);

    render(<OrganizerApp />);
    expect(await screen.findByText("Docker Workshop")).toBeTruthy();

    fireEvent.change(screen.getByLabelText("Search"), { target: { value: "Missing" } });
    fireEvent.change(screen.getByLabelText("Status"), { target: { value: "DRAFT" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply filters" }));

    expect(await screen.findByText("No workshops match your current filters")).toBeTruthy();
    expect(fetcher.mock.calls[1]![0]).toBe("/api/v1/organizer/workshops?q=Missing&status=DRAFT");

    fireEvent.click(screen.getByRole("button", { name: "Reset filters" }));
    expect(await screen.findByText("Docker Workshop")).toBeTruthy();
    expect(fetcher.mock.calls[2]![0]).toBe("/api/v1/organizer/workshops");
  });

  it("OrganizerRegistrationRoster filters by status and attendance, preserves filters on Load more, and resets cleanly", async () => {
    const row1 = {
      registration_id: "901",
      participant_id: "51",
      status: "ACTIVE",
      registered_at: "2026-12-10T09:00:00.000000Z",
      cancelled_at: null,
      checked_in_at: "2026-12-15T10:05:00.000000Z"
    };
    const row2 = {
      registration_id: "902",
      participant_id: "52",
      status: "ACTIVE",
      registered_at: "2026-12-10T08:00:00.000000Z",
      cancelled_at: null,
      checked_in_at: "2026-12-15T10:06:00.000000Z"
    };
    const fetcher = vi.fn()
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ data: [row1], pagination: { next_cursor: null } }) })
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ data: [row1], pagination: { next_cursor: "cur-1" } }) })
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ data: [row2], pagination: { next_cursor: null } }) })
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ data: [row1], pagination: { next_cursor: null } }) });
    vi.stubGlobal("fetch", routeSummary(fetcher));

    render(<OrganizerRegistrationRoster workshopId="77" />);
    expect(await screen.findByText("901")).toBeTruthy();

    fireEvent.change(screen.getByLabelText("Status"), { target: { value: "ACTIVE" } });
    fireEvent.change(screen.getByLabelText("Attendance"), { target: { value: "CHECKED_IN" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply filters" }));

    expect(await screen.findByRole("button", { name: "Load more registrations" })).toBeTruthy();
    expect(fetcher.mock.calls[1]![0]).toBe("/api/v1/organizer/workshops/77/registrations?status=ACTIVE&attendance=CHECKED_IN");

    fireEvent.click(screen.getByRole("button", { name: "Load more registrations" }));
    expect(await screen.findByText("902")).toBeTruthy();
    expect(fetcher.mock.calls[2]![0]).toBe("/api/v1/organizer/workshops/77/registrations?status=ACTIVE&attendance=CHECKED_IN&cursor=cur-1");

    fireEvent.click(screen.getByRole("button", { name: "Reset filters" }));
    expect(await screen.findByText("901")).toBeTruthy();
    expect(fetcher.mock.calls[3]![0]).toBe("/api/v1/organizer/workshops/77/registrations");
  });

  it("R-01 (AC-F09-02/09): check-in while ACTIVE + NOT_CHECKED_IN filter is active reconciles membership and shows filtered empty state for last matching row", async () => {
    const uncheckedRow = {
      registration_id: "911",
      participant_id: "61",
      status: "ACTIVE",
      registered_at: "2026-12-10T09:00:00.000000Z",
      cancelled_at: null,
      checked_in_at: null
    };
    const checkedInRow = {
      ...uncheckedRow,
      checked_in_at: "2026-12-15T10:15:00.000000Z"
    };
    const fetcher = vi.fn()
      // 1. Initial unfiltered load
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ data: [uncheckedRow], pagination: { next_cursor: null } }) })
      // 2. Apply ACTIVE + NOT_CHECKED_IN
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ data: [uncheckedRow], pagination: { next_cursor: "stale-cursor" } }) })
      // 3. POST check-in succeeds
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ data: checkedInRow }) })
      // 4. Re-fetch filtered roster -> empty now that last matching row was checked in
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ data: [], pagination: { next_cursor: null } }) });
    vi.stubGlobal("fetch", routeSummary(fetcher));

    render(<OrganizerRegistrationRoster workshopId="77" />);
    expect(await screen.findByText("911")).toBeTruthy();

    fireEvent.change(screen.getByLabelText("Status"), { target: { value: "ACTIVE" } });
    fireEvent.change(screen.getByLabelText("Attendance"), { target: { value: "NOT_CHECKED_IN" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply filters" }));
    expect(await screen.findByRole("button", { name: "Load more registrations" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Check in" }));

    expect(await screen.findByText("No registrations match your current filters")).toBeTruthy();
    expect(screen.queryByText("911")).toBeNull();
    expect(screen.queryByRole("button", { name: "Load more registrations" })).toBeNull();
    expect(screen.getByText(/Participant checked in/i)).toBeTruthy();
    expect(fetcher).toHaveBeenCalledTimes(4);
    expect(fetcher.mock.calls[3]![0]).toBe("/api/v1/organizer/workshops/77/registrations?status=ACTIVE&attendance=NOT_CHECKED_IN");
  });

  it("R-02 (AC-F09-02/09): discards delayed stale Load more response after Apply filters and prevents old cursor submission during filter replacement", async () => {
    const rowInitial = {
      registration_id: "921",
      participant_id: "71",
      status: "ACTIVE",
      registered_at: "2026-12-10T09:00:00.000000Z",
      cancelled_at: null,
      checked_in_at: null
    };
    const rowStalePage2 = {
      registration_id: "922",
      participant_id: "72",
      status: "ACTIVE",
      registered_at: "2026-12-10T08:00:00.000000Z",
      cancelled_at: null,
      checked_in_at: null
    };
    const rowCancelled = {
      registration_id: "923",
      participant_id: "73",
      status: "CANCELLED",
      registered_at: "2026-12-10T07:00:00.000000Z",
      cancelled_at: "2026-12-10T07:30:00.000000Z",
      checked_in_at: null
    };

    let resolveStalePage2!: (v: unknown) => void;
    const stalePage2Promise = new Promise(resolve => { resolveStalePage2 = resolve; });

    let resolvePendingFilter!: (v: unknown) => void;
    const pendingFilterPromise = new Promise(resolve => { resolvePendingFilter = resolve; });

    let resolveResetStale!: (v: unknown) => void;
    const resetStalePromise = new Promise(resolve => { resolveResetStale = resolve; });

    const fetcher = vi.fn()
      // 1. Initial load with cursor
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ data: [rowInitial], pagination: { next_cursor: "old-cur" } }) })
      // 2. Load more (delayed!)
      .mockImplementationOnce(() => stalePage2Promise)
      // 3. Apply filter CANCELLED (resolves BEFORE delayed old page 2!)
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ data: [rowCancelled], pagination: { next_cursor: "cancelled-cur" } }) })
      // 4. Reverse order: Apply filter ACTIVE (pending while checking Load more is cleared/unavailable)
      .mockImplementationOnce(() => pendingFilterPromise)
      // 5. Delayed Load more before Reset filters
      .mockImplementationOnce(() => resetStalePromise)
      // 6. Reset filters resolves cleanly
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ data: [rowInitial], pagination: { next_cursor: null } }) });
    vi.stubGlobal("fetch", routeSummary(fetcher));

    render(<OrganizerRegistrationRoster workshopId="77" />);
    expect(await screen.findByText("921")).toBeTruthy();

    // Order A: Click Load more (delayed), then immediately apply CANCELLED filter (resolves first)
    fireEvent.click(screen.getByRole("button", { name: "Load more registrations" }));
    fireEvent.change(screen.getByLabelText("Status"), { target: { value: "CANCELLED" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply filters" }));

    expect(await screen.findByText("923")).toBeTruthy();
    expect(screen.queryByText("921")).toBeNull();

    // Now resolve the delayed stale page 2 -> MUST NOT append row 922 or overwrite nextCursor
    resolveStalePage2({ ok: true, status: 200, json: async () => ({ data: [rowStalePage2], pagination: { next_cursor: "stale-next" } }) });
    await Promise.resolve();
    await Promise.resolve();
    expect(screen.queryByText("922")).toBeNull();
    expect(screen.getByText("923")).toBeTruthy();

    // Order B (reverse): Start Apply filter ACTIVE while cancelled-cur existed -> old Load more button disappears immediately
    fireEvent.change(screen.getByLabelText("Status"), { target: { value: "ACTIVE" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply filters" }));
    expect(screen.queryByRole("button", { name: "Load more registrations" })).toBeNull();

    resolvePendingFilter({ ok: true, status: 200, json: async () => ({ data: [rowInitial], pagination: { next_cursor: "active-cur" } }) });
    expect(await screen.findByRole("button", { name: "Load more registrations" })).toBeTruthy();

    // Order C (Reset supersedes delayed Load more error):
    fireEvent.click(screen.getByRole("button", { name: "Load more registrations" }));
    fireEvent.click(screen.getByRole("button", { name: "Reset filters" }));
    expect(await screen.findByText("921")).toBeTruthy();

    // Delayed old Load more fails with 500 -> MUST NOT overwrite current rows with an error
    resolveResetStale({ ok: false, status: 500 });
    await Promise.resolve();
    await Promise.resolve();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByText("921")).toBeTruthy();
  });

  it("R-01b (AC-F09-02/09): invalidates pre-mutation Reset GET when Check-in POST commits first, and reconciles ALL roster in both POST/GET orders", async () => {
    const uncheckedRow = {
      registration_id: "931",
      participant_id: "81",
      status: "ACTIVE",
      registered_at: "2026-12-10T09:00:00.000000Z",
      cancelled_at: null,
      checked_in_at: null
    };
    const checkedInRow = {
      ...uncheckedRow,
      checked_in_at: "2026-12-15T10:20:00.000000Z"
    };

    // Order 1: POST commits BEFORE stale Reset-to-ALL GET resolves -> stale GET must NOT overwrite checked-in state
    let resolvePost1!: (v: unknown) => void;
    const post1Promise = new Promise(resolve => { resolvePost1 = resolve; });
    let resolveStaleResetGet1!: (v: unknown) => void;
    const staleResetGet1Promise = new Promise(resolve => { resolveStaleResetGet1 = resolve; });

    const fetcher1 = vi.fn()
      // 1. Initial unfiltered load
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ data: [uncheckedRow], pagination: { next_cursor: null } }) })
      // 2. Apply ACTIVE + NOT_CHECKED_IN
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ data: [uncheckedRow], pagination: { next_cursor: null } }) })
      // 3. Check-in POST (held)
      .mockImplementationOnce(() => post1Promise)
      // 4. Reset filters to ALL (pre-mutation unchecked snapshot, held)
      .mockImplementationOnce(() => staleResetGet1Promise)
      // 5. Authoritative post-commit reconciliation GET for ALL
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ data: [checkedInRow], pagination: { next_cursor: null } }) });
    vi.stubGlobal("fetch", routeSummary(fetcher1));

    const { unmount } = render(<OrganizerRegistrationRoster workshopId="77" />);
    expect(await screen.findByText("931")).toBeTruthy();

    fireEvent.change(screen.getByLabelText("Status"), { target: { value: "ACTIVE" } });
    fireEvent.change(screen.getByLabelText("Attendance"), { target: { value: "NOT_CHECKED_IN" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply filters" }));
    expect(await screen.findByRole("button", { name: "Check in" })).toBeTruthy();

    // Click Check in (POST pending), then click Reset filters (GET pending; stale rows cleared during replacement)
    fireEvent.click(screen.getByRole("button", { name: "Check in" }));
    fireEvent.click(screen.getByRole("button", { name: "Reset filters" }));
    expect(screen.queryByRole("button", { name: "Check in" })).toBeNull();

    // Resolve POST first -> triggers authoritative post-commit GET (#5) and invalidates stale GET (#4)
    resolvePost1({ ok: true, status: 200, json: async () => ({ data: checkedInRow }) });
    expect(await screen.findByText(/Checked in \(/i)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Check in" })).toBeNull();

    // Release stale pre-mutation Reset GET (#4) LAST -> MUST be discarded and NOT re-enable Check in
    resolveStaleResetGet1({ ok: true, status: 200, json: async () => ({ data: [uncheckedRow], pagination: { next_cursor: null } }) });
    await Promise.resolve();
    await Promise.resolve();
    expect(screen.queryByRole("button", { name: "Check in" })).toBeNull();
    expect(screen.getByText(/Checked in \(/i)).toBeTruthy();
    expect(fetcher1).toHaveBeenCalledTimes(5);
    expect(fetcher1.mock.calls[4]![0]).toBe("/api/v1/organizer/workshops/77/registrations");
    unmount();

    // Order 2: Stale Reset-to-ALL GET resolves BEFORE POST commits -> POST still reconciles ALL roster
    let resolvePost2!: (v: unknown) => void;
    const post2Promise = new Promise(resolve => { resolvePost2 = resolve; });
    let resolveStaleResetGet2!: (v: unknown) => void;
    const staleResetGet2Promise = new Promise(resolve => { resolveStaleResetGet2 = resolve; });

    const fetcher2 = vi.fn()
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ data: [uncheckedRow], pagination: { next_cursor: null } }) })
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ data: [uncheckedRow], pagination: { next_cursor: null } }) })
      .mockImplementationOnce(() => post2Promise)
      .mockImplementationOnce(() => staleResetGet2Promise)
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ data: [checkedInRow], pagination: { next_cursor: null } }) });
    vi.stubGlobal("fetch", routeSummary(fetcher2));

    render(<OrganizerRegistrationRoster workshopId="77" />);
    expect(await screen.findByText("931")).toBeTruthy();

    fireEvent.change(screen.getByLabelText("Status"), { target: { value: "ACTIVE" } });
    fireEvent.change(screen.getByLabelText("Attendance"), { target: { value: "NOT_CHECKED_IN" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply filters" }));
    expect(await screen.findByRole("button", { name: "Check in" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Check in" }));
    fireEvent.click(screen.getByRole("button", { name: "Reset filters" }));

    // Stale Reset GET resolves BEFORE POST -> row appears but Check in stays disabled while POST is in flight
    resolveStaleResetGet2({ ok: true, status: 200, json: async () => ({ data: [uncheckedRow], pagination: { next_cursor: null } }) });
    const pendingBtn = await screen.findByRole("button", { name: /Checking in/i }) as HTMLButtonElement;
    expect(pendingBtn.disabled).toBe(true);

    // POST now commits -> reconciles ALL roster so Checked in renders and Check in button disappears
    resolvePost2({ ok: true, status: 200, json: async () => ({ data: checkedInRow }) });
    expect(await screen.findByText(/Checked in \(/i)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Check in/i })).toBeNull();
    expect(fetcher2).toHaveBeenCalledTimes(5);
  });

  it("R-05 (AC-F09-01/09, DEC-04): ParticipantApp displays university timezone consistently with labeled From/To controls, sends exact UTC boundaries, handles invalid range, and resets", async () => {
    const sample = {
      id: "41",
      title: "Bangkok Timezone Workshop",
      location: "Room BKK",
      starts_at: "2026-12-20T10:00:00.000Z", // 17:00 Asia/Bangkok
      capacity: 10,
      remaining_seats: 8,
      registration_open: true
    };
    const fetcher = vi.fn()
      // 1. Initial load
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ data: [sample] }) })
      // 2. Inclusive From/To boundary at 17:00 Asia/Bangkok -> 10:00:00.000Z
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ data: [sample] }) })
      // 3. Invalid reversed range -> 400 VALIDATION
      .mockResolvedValueOnce({
        ok: false,
        status: 400,
        json: async () => ({ error: { code: "VALIDATION", message: "Filter 'from' cannot be later than 'to'" } })
      })
      // 4. Reset -> unfiltered
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ data: [sample] }) });
    vi.stubGlobal("fetch", fetcher);

    render(<ParticipantApp />);
    // Schedule displays configured university timezone (17:00 Asia/Bangkok) matching From/To labels
    expect((await screen.findAllByText(/2026-12-20 17:00 Asia\/Bangkok/)).length).toBeGreaterThanOrEqual(1);

    const fromInput = screen.getByLabelText("From (Asia/Bangkok)") as HTMLInputElement;
    const toInput = screen.getByLabelText("To (Asia/Bangkok)") as HTMLInputElement;

    // Enter visible university time 2026-12-20T17:00 for both inclusive bounds
    fireEvent.change(fromInput, { target: { value: "2026-12-20T17:00" } });
    fireEvent.change(toInput, { target: { value: "2026-12-20T17:00" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply filters" }));

    expect(await screen.findByText("Bangkok Timezone Workshop")).toBeTruthy();
    expect(fetcher.mock.calls[1]![0]).toBe(
      "/api/v1/workshops?from=2026-12-20T10%3A00%3A00.000Z&to=2026-12-20T10%3A00%3A00.000Z"
    );

    // Reversed range -> displays 400 VALIDATION alert
    fireEvent.change(fromInput, { target: { value: "2026-12-20T18:00" } });
    fireEvent.change(toInput, { target: { value: "2026-12-20T17:00" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply filters" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Filter 'from' cannot be later than 'to'");

    // Reset clears inputs, clears error, and reloads unfiltered workshops
    fireEvent.click(screen.getByRole("button", { name: "Reset filters" }));
    expect(await screen.findByText("Bangkok Timezone Workshop")).toBeTruthy();
    expect(fromInput.value).toBe("");
    expect(toInput.value).toBe("");
    expect(fetcher.mock.calls[3]![0]).toBe("/api/v1/workshops");
  });

  it("R-06 (AC-F09-01/09, FR-15): register -> Back -> Apply new filter refreshes current filter without overwriting Beta with Alpha or reopening departed Alpha detail", async () => {
    const alphaSummary = {
      id: "51",
      title: "Alpha Robotics",
      location: "Room A1",
      starts_at: "2026-12-20T10:00:00.000Z",
      capacity: 5,
      remaining_seats: 5,
      registration_open: true
    };
    const alphaDetail = {
      ...alphaSummary,
      description: "Alpha detail description",
      ends_at: "2026-12-20T12:00:00.000Z",
      registration_deadline: null,
      status: "PUBLISHED"
    };
    const betaSummary = {
      id: "52",
      title: "Beta Chemistry",
      location: "Room B2",
      starts_at: "2026-12-21T10:00:00.000Z",
      capacity: 8,
      remaining_seats: 8,
      registration_open: true
    };

    let resolveRegisterPost!: (v: unknown) => void;
    const registerPostPromise = new Promise(resolve => { resolveRegisterPost = resolve; });

    const fetcher = vi.fn()
      // 1. Initial unfiltered load
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ data: [alphaSummary, betaSummary] }) })
      // 2. Apply q=Alpha
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ data: [alphaSummary] }) })
      // 3. View details for Alpha
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ data: alphaDetail }) })
      // 4. POST /workshops/51/registrations (held)
      .mockImplementationOnce(() => registerPostPromise)
      // 5. Back to workshops -> Apply q=Beta -> returns Beta
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ data: [betaSummary] }) })
      // 6. Post-registration availability refresh MUST fetch current filter q=Beta (NOT stale q=Alpha), and MUST NOT fetch/reopen Alpha detail
      .mockImplementation(async (url: string) => {
        if (url === "/api/v1/workshops?q=Beta") {
          return { ok: true, status: 200, json: async () => ({ data: [betaSummary] }) };
        }
        if (url === "/api/v1/workshops?q=Alpha") {
          return { ok: true, status: 200, json: async () => ({ data: [alphaSummary] }) };
        }
        return { ok: true, status: 200, json: async () => ({ data: alphaDetail }) };
      });
    vi.stubGlobal("fetch", fetcher);

    render(<ParticipantApp />);
    expect(await screen.findByText("Alpha Robotics")).toBeTruthy();

    // Filter q=Alpha and open Alpha details
    fireEvent.change(screen.getByLabelText("Search"), { target: { value: "Alpha" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply filters" }));
    expect(await screen.findByText("Alpha Robotics")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "View details" }));
    expect(await screen.findByText("Alpha detail description")).toBeTruthy();

    // Begin Register (POST held), click Back to workshops, change filter to q=Beta and Apply
    fireEvent.click(screen.getByRole("button", { name: "Register for workshop" }));
    fireEvent.click(screen.getByRole("button", { name: "Back to workshops" }));
    fireEvent.change(screen.getByLabelText("Search"), { target: { value: "Beta" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply filters" }));
    expect(await screen.findByText("Beta Chemistry")).toBeTruthy();

    // Now release successful POST -> refresh MUST query q=Beta, keep Beta visible, and NOT reopen Alpha detail
    resolveRegisterPost({
      ok: true,
      status: 201,
      json: async () => ({ data: { id: "reg-51", workshop_id: "51", status: "ACTIVE", registered_at: "2026-12-12T10:00:00Z" } })
    });
    expect(await screen.findByText(/Registration confirmed .* reg-51 .* ACTIVE/)).toBeTruthy();
    await Promise.resolve();
    await Promise.resolve();

    expect(screen.getByText("Beta Chemistry")).toBeTruthy();
    expect(screen.queryByText("Alpha Robotics")).toBeNull();
    expect(screen.queryByText("Alpha detail description")).toBeNull();
    expect(fetcher).toHaveBeenCalledTimes(6);
    expect(fetcher.mock.calls[5]![0]).toBe("/api/v1/workshops?q=Beta");
  });

  it("R-06 (AC-F09-01/09, FR-15): delayed viewDetails GET cannot reopen stale detail view after Apply or Reset filters", async () => {
    const alphaSummary = {
      id: "61",
      title: "Alpha Delayed",
      location: "Room A1",
      starts_at: "2026-12-20T10:00:00.000Z",
      capacity: 5,
      remaining_seats: 5,
      registration_open: true
    };
    const alphaDetail = {
      ...alphaSummary,
      description: "Delayed Alpha detail body",
      ends_at: "2026-12-20T12:00:00.000Z",
      registration_deadline: null,
      status: "PUBLISHED"
    };
    const betaSummary = {
      id: "62",
      title: "Beta Fresh",
      location: "Room B2",
      starts_at: "2026-12-21T10:00:00.000Z",
      capacity: 8,
      remaining_seats: 8,
      registration_open: true
    };

    let resolveDelayedDetail!: (v: unknown) => void;
    const delayedDetailPromise = new Promise(resolve => { resolveDelayedDetail = resolve; });

    const fetcher = vi.fn()
      // 1. Initial load
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ data: [alphaSummary, betaSummary] }) })
      // 2. Delayed viewDetails GET for Alpha
      .mockImplementationOnce(() => delayedDetailPromise)
      // 3. Apply q=Beta resolves while detail GET is still pending
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ data: [betaSummary] }) });
    vi.stubGlobal("fetch", fetcher);

    render(<ParticipantApp />);
    const detailButtons = await screen.findAllByRole("button", { name: "View details" });

    // Start viewDetails (held), then apply q=Beta
    fireEvent.click(detailButtons[0]!);
    fireEvent.change(screen.getByLabelText("Search"), { target: { value: "Beta" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply filters" }));
    expect(await screen.findByText("Beta Fresh")).toBeTruthy();

    // Release delayed Alpha detail GET -> MUST be discarded and MUST NOT open Alpha detail
    resolveDelayedDetail({ ok: true, status: 200, json: async () => ({ data: alphaDetail }) });
    await Promise.resolve();
    await Promise.resolve();

    expect(screen.queryByText("Delayed Alpha detail body")).toBeNull();
    expect(screen.getByText("Beta Fresh")).toBeTruthy();
  });

  it("R-06b (AC-F09-01/09, FR-15): post-registration refresh releases loading in both response orders when Beta filter GET is still pending, handles refresh failure recoverably, and respects later Apply/Reset superseding refresh", async () => {
    const alphaSummary = {
      id: "71",
      title: "Alpha Overlap",
      location: "Room A7",
      starts_at: "2026-12-20T10:00:00.000Z",
      capacity: 5,
      remaining_seats: 5,
      registration_open: true
    };
    const alphaDetail = {
      ...alphaSummary,
      description: "Alpha 71 detail body",
      ends_at: "2026-12-20T12:00:00.000Z",
      registration_deadline: null,
      status: "PUBLISHED"
    };
    const betaStale = {
      id: "72",
      title: "Beta Stale Snapshot",
      location: "Room B7",
      starts_at: "2026-12-21T10:00:00.000Z",
      capacity: 8,
      remaining_seats: 8,
      registration_open: true
    };
    const betaFresh = {
      id: "72",
      title: "Beta Authoritative Fresh",
      location: "Room B7",
      starts_at: "2026-12-21T10:00:00.000Z",
      capacity: 8,
      remaining_seats: 7,
      registration_open: true
    };
    const gammaSummary = {
      id: "73",
      title: "Gamma Newer Filter",
      location: "Room G7",
      starts_at: "2026-12-22T10:00:00.000Z",
      capacity: 6,
      remaining_seats: 6,
      registration_open: true
    };

    // Scenario A (Order 1: old Beta filter GET resolves BEFORE refresh Beta GET)
    {
      let resolvePost!: (v: unknown) => void;
      const postPromise = new Promise(resolve => { resolvePost = resolve; });
      let resolveBetaFilterGet!: (v: unknown) => void;
      const betaFilterGetPromise = new Promise(resolve => { resolveBetaFilterGet = resolve; });
      let resolveRefreshGet!: (v: unknown) => void;
      const refreshGetPromise = new Promise(resolve => { resolveRefreshGet = resolve; });

      const fetcher = vi.fn()
        .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ data: [alphaSummary] }) })
        .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ data: alphaDetail }) })
        .mockImplementationOnce(() => postPromise)
        .mockImplementationOnce(() => betaFilterGetPromise)
        .mockImplementationOnce(() => refreshGetPromise);
      vi.stubGlobal("fetch", fetcher);

      const { unmount } = render(<ParticipantApp />);
      expect(await screen.findByText("Alpha Overlap")).toBeTruthy();
      fireEvent.click(screen.getByRole("button", { name: "View details" }));
      expect(await screen.findByText("Alpha 71 detail body")).toBeTruthy();

      // Hold POST, click Back, Apply q=Beta (held, loading=true)
      fireEvent.click(screen.getByRole("button", { name: "Register for workshop" }));
      fireEvent.click(screen.getByRole("button", { name: "Back to workshops" }));
      fireEvent.change(screen.getByLabelText("Search"), { target: { value: "Beta" } });
      fireEvent.click(screen.getByRole("button", { name: "Apply filters" }));
      expect(screen.getByText(/Loading workshops/i)).toBeTruthy();

      // Resolve POST while Beta filter GET is still pending -> launches refresh GET (N+1)
      resolvePost({
        ok: true,
        status: 201,
        json: async () => ({ data: { id: "reg-71a", workshop_id: "71", status: "ACTIVE", registered_at: "2026-12-12T10:00:00Z" } })
      });
      expect(await screen.findByText(/Registration confirmed .* reg-71a .* ACTIVE/)).toBeTruthy();

      // Old Beta filter GET (N) resolves first -> superseded, must NOT clear loading or render stale snapshot
      resolveBetaFilterGet({ ok: true, status: 200, json: async () => ({ data: [betaStale] }) });
      await Promise.resolve();
      await Promise.resolve();
      expect(screen.queryByText("Beta Stale Snapshot")).toBeNull();

      // Authoritative refresh GET (N+1) resolves -> clears loading, renders fresh Beta, enables Apply/Reset/Refresh, never reopens Alpha
      resolveRefreshGet({ ok: true, status: 200, json: async () => ({ data: [betaFresh] }) });
      expect(await screen.findByText("Beta Authoritative Fresh")).toBeTruthy();
      expect(screen.queryByText(/Loading workshops/i)).toBeNull();
      expect(screen.queryByText("Alpha 71 detail body")).toBeNull();
      expect((screen.getByRole("button", { name: "Apply filters" }) as HTMLButtonElement).disabled).toBe(false);
      expect((screen.getByRole("button", { name: "Reset filters" }) as HTMLButtonElement).disabled).toBe(false);
      expect((screen.getByRole("button", { name: "Refresh workshops" }) as HTMLButtonElement).disabled).toBe(false);
      unmount();
    }

    // Scenario B (Order 2: refresh Beta GET resolves BEFORE old Beta filter GET)
    {
      let resolvePost!: (v: unknown) => void;
      const postPromise = new Promise(resolve => { resolvePost = resolve; });
      let resolveBetaFilterGet!: (v: unknown) => void;
      const betaFilterGetPromise = new Promise(resolve => { resolveBetaFilterGet = resolve; });
      let resolveRefreshGet!: (v: unknown) => void;
      const refreshGetPromise = new Promise(resolve => { resolveRefreshGet = resolve; });

      const fetcher = vi.fn()
        .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ data: [alphaSummary] }) })
        .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ data: alphaDetail }) })
        .mockImplementationOnce(() => postPromise)
        .mockImplementationOnce(() => betaFilterGetPromise)
        .mockImplementationOnce(() => refreshGetPromise);
      vi.stubGlobal("fetch", fetcher);

      const { unmount } = render(<ParticipantApp />);
      expect(await screen.findByText("Alpha Overlap")).toBeTruthy();
      fireEvent.click(screen.getByRole("button", { name: "View details" }));
      expect(await screen.findByText("Alpha 71 detail body")).toBeTruthy();

      fireEvent.click(screen.getByRole("button", { name: "Register for workshop" }));
      fireEvent.click(screen.getByRole("button", { name: "Back to workshops" }));
      fireEvent.change(screen.getByLabelText("Search"), { target: { value: "Beta" } });
      fireEvent.click(screen.getByRole("button", { name: "Apply filters" }));

      resolvePost({
        ok: true,
        status: 201,
        json: async () => ({ data: { id: "reg-71b", workshop_id: "71", status: "ACTIVE", registered_at: "2026-12-12T10:00:00Z" } })
      });
      expect(await screen.findByText(/Registration confirmed .* reg-71b .* ACTIVE/)).toBeTruthy();

      // Refresh GET (N+1) resolves first -> settles loading & renders fresh Beta
      resolveRefreshGet({ ok: true, status: 200, json: async () => ({ data: [betaFresh] }) });
      expect(await screen.findByText("Beta Authoritative Fresh")).toBeTruthy();
      expect(screen.queryByText(/Loading workshops/i)).toBeNull();

      // Stale Beta filter GET (N) resolves last -> discarded, does NOT overwrite fresh Beta
      resolveBetaFilterGet({ ok: true, status: 200, json: async () => ({ data: [betaStale] }) });
      await Promise.resolve();
      await Promise.resolve();
      expect(screen.getByText("Beta Authoritative Fresh")).toBeTruthy();
      expect(screen.queryByText("Beta Stale Snapshot")).toBeNull();
      expect((screen.getByRole("button", { name: "Apply filters" }) as HTMLButtonElement).disabled).toBe(false);
      unmount();
    }

    // Scenario C (Refresh GET fails while Beta filter GET was pending -> releases loading & shows recoverable error)
    {
      let resolvePost!: (v: unknown) => void;
      const postPromise = new Promise(resolve => { resolvePost = resolve; });
      let resolveBetaFilterGet!: (v: unknown) => void;
      const betaFilterGetPromise = new Promise(resolve => { resolveBetaFilterGet = resolve; });

      const fetcher = vi.fn()
        .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ data: [alphaSummary] }) })
        .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ data: alphaDetail }) })
        .mockImplementationOnce(() => postPromise)
        .mockImplementationOnce(() => betaFilterGetPromise)
        .mockRejectedValueOnce(new Error("refresh failed"));
      vi.stubGlobal("fetch", fetcher);

      const { unmount } = render(<ParticipantApp />);
      expect(await screen.findByText("Alpha Overlap")).toBeTruthy();
      fireEvent.click(screen.getByRole("button", { name: "View details" }));
      expect(await screen.findByText("Alpha 71 detail body")).toBeTruthy();

      fireEvent.click(screen.getByRole("button", { name: "Register for workshop" }));
      fireEvent.click(screen.getByRole("button", { name: "Back to workshops" }));
      fireEvent.change(screen.getByLabelText("Search"), { target: { value: "Beta" } });
      fireEvent.click(screen.getByRole("button", { name: "Apply filters" }));

      resolvePost({
        ok: true,
        status: 201,
        json: async () => ({ data: { id: "reg-71c", workshop_id: "71", status: "ACTIVE", registered_at: "2026-12-12T10:00:00Z" } })
      });
      expect((await screen.findByRole("alert")).textContent).toContain("availability could not be refreshed");
      expect(screen.queryByText(/Loading workshops/i)).toBeNull();
      expect((screen.getByRole("button", { name: "Refresh workshops" }) as HTMLButtonElement).disabled).toBe(false);
      expect((screen.getByRole("button", { name: "Reset filters" }) as HTMLButtonElement).disabled).toBe(false);
      resolveBetaFilterGet({ ok: true, status: 200, json: async () => ({ data: [betaStale] }) });
      await Promise.resolve();
      unmount();
    }

    // Scenario D (Later Apply q=Gamma supersedes an in-flight background refresh GET -> old refresh neither clears Gamma's loading nor overwrites Gamma rows)
    {
      let resolvePost!: (v: unknown) => void;
      const postPromise = new Promise(resolve => { resolvePost = resolve; });
      let resolveRefreshGet!: (v: unknown) => void;
      const refreshGetPromise = new Promise(resolve => { resolveRefreshGet = resolve; });
      let resolveGammaGet!: (v: unknown) => void;
      const gammaGetPromise = new Promise(resolve => { resolveGammaGet = resolve; });

      const fetcher = vi.fn()
        .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ data: [alphaSummary] }) })
        .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ data: alphaDetail }) })
        .mockImplementationOnce(() => postPromise)
        .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ data: [betaStale] }) })
        .mockImplementationOnce(() => refreshGetPromise)
        .mockImplementationOnce(() => gammaGetPromise);
      vi.stubGlobal("fetch", fetcher);

      render(<ParticipantApp />);
      expect(await screen.findByText("Alpha Overlap")).toBeTruthy();
      fireEvent.click(screen.getByRole("button", { name: "View details" }));
      expect(await screen.findByText("Alpha 71 detail body")).toBeTruthy();

      fireEvent.click(screen.getByRole("button", { name: "Register for workshop" }));
      fireEvent.click(screen.getByRole("button", { name: "Back to workshops" }));
      fireEvent.change(screen.getByLabelText("Search"), { target: { value: "Beta" } });
      fireEvent.click(screen.getByRole("button", { name: "Apply filters" }));
      expect(await screen.findByText("Beta Stale Snapshot")).toBeTruthy();

      // Release POST -> background refresh GET (N+1) starts and stays pending
      resolvePost({
        ok: true,
        status: 201,
        json: async () => ({ data: { id: "reg-71d", workshop_id: "71", status: "ACTIVE", registered_at: "2026-12-12T10:00:00Z" } })
      });
      expect(await screen.findByText(/Registration confirmed .* reg-71d .* ACTIVE/)).toBeTruthy();

      // User applies newer filter q=Gamma (N+2, loading=true) while background refresh (N+1) is still in flight
      fireEvent.change(screen.getByLabelText("Search"), { target: { value: "Gamma" } });
      fireEvent.click(screen.getByRole("button", { name: "Apply filters" }));
      expect(screen.getByText(/Loading workshops/i)).toBeTruthy();

      // Superseded background refresh (N+1) resolves -> must NOT clear Gamma's loading, must NOT render Beta, must NOT emit false error
      resolveRefreshGet({ ok: true, status: 200, json: async () => ({ data: [betaFresh] }) });
      await Promise.resolve();
      await Promise.resolve();
      expect(screen.getByText(/Loading workshops/i)).toBeTruthy();
      expect(screen.queryByText("Beta Authoritative Fresh")).toBeNull();
      expect(screen.queryByRole("alert")).toBeNull();

      // Now Gamma (N+2) resolves -> renders Gamma and enables controls
      resolveGammaGet({ ok: true, status: 200, json: async () => ({ data: [gammaSummary] }) });
      expect(await screen.findByText("Gamma Newer Filter")).toBeTruthy();
      expect(screen.queryByText(/Loading workshops/i)).toBeNull();
      expect((screen.getByRole("button", { name: "Apply filters" }) as HTMLButtonElement).disabled).toBe(false);
    }
  });
});
