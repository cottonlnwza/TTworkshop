// @vitest-environment jsdom
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ParticipantApp } from "../web/ParticipantApp.js";
import { OrganizerApp } from "../web/OrganizerApp.js";
import { OrganizerRegistrationRoster } from "../web/RegistrationViews.js";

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
    vi.stubGlobal("fetch", fetcher);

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
    vi.stubGlobal("fetch", fetcher);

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
    vi.stubGlobal("fetch", fetcher);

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
});
