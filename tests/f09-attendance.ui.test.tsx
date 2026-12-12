// @vitest-environment jsdom
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { OrganizerRegistrationRoster } from "../web/RegistrationViews.js";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const summaryBeforeEnd = {
  workshop_id: "88",
  status: "PUBLISHED",
  capacity: 10,
  active_count: 3,
  cancelled_count: 1,
  checked_in_count: 1,
  remaining_seats: 7,
  no_show_count: 0,
  attendance_rate_percent: 33.33,
  workshop_ended: false
};

const summaryAfterCheckIn = {
  ...summaryBeforeEnd,
  checked_in_count: 2,
  attendance_rate_percent: 66.67
};

const summaryAfterEnd = {
  ...summaryAfterCheckIn,
  no_show_count: 1,
  workshop_ended: true
};

const uncheckedRow = {
  registration_id: "881",
  participant_id: "31",
  status: "ACTIVE",
  registered_at: "2026-12-10T09:00:00.000000Z",
  cancelled_at: null,
  checked_in_at: null
};

const checkedInRow = {
  ...uncheckedRow,
  checked_in_at: "2026-12-20T10:15:00.000000Z"
};

describe("F-09 Part 2: Organizer Attendance Summary UI", () => {
  it("renders authoritative Attendance Summary with pending no-show annotation before workshop ends, and refreshes from server after check-in", async () => {
    let summaryCall = 0;
    const fetcher = vi.fn(async (url: string) => {
      if (url.endsWith("/attendance-summary")) {
        summaryCall += 1;
        return {
          ok: true,
          status: 200,
          json: async () => ({ data: summaryCall === 1 ? summaryBeforeEnd : summaryAfterCheckIn })
        };
      }
      if (url.endsWith("/check-in")) {
        return { ok: true, status: 200, json: async () => ({ data: checkedInRow }) };
      }
      return { ok: true, status: 200, json: async () => ({ data: [uncheckedRow], pagination: { next_cursor: null } }) };
    });
    vi.stubGlobal("fetch", fetcher);

    render(<OrganizerRegistrationRoster workshopId="88" />);

    const summaryRegion = await screen.findByRole("region", { name: "Attendance summary" });
    expect(await within(summaryRegion).findByText("33.33%")).toBeTruthy();
    expect(within(summaryRegion).getByText("10")).toBeTruthy();
    expect(within(summaryRegion).getByText("7")).toBeTruthy();
    expect(within(summaryRegion).getByText(/pending until workshop ends/i)).toBeTruthy();

    fireEvent.click(await screen.findByRole("button", { name: "Check in" }));

    expect(await screen.findByText(/Participant checked in/i)).toBeTruthy();
    expect(await within(summaryRegion).findByText("66.67%")).toBeTruthy();
    expect(summaryCall).toBe(2);
  });

  it("renders post-end no-show count without pending annotation and zero-active 0% cleanly", async () => {
    const fetcher = vi.fn(async (url: string) => {
      if (url.endsWith("/attendance-summary")) {
        return { ok: true, status: 200, json: async () => ({ data: summaryAfterEnd }) };
      }
      return { ok: true, status: 200, json: async () => ({ data: [], pagination: { next_cursor: null } }) };
    });
    vi.stubGlobal("fetch", fetcher);

    const { unmount } = render(<OrganizerRegistrationRoster workshopId="88" />);
    const summaryRegion = await screen.findByRole("region", { name: "Attendance summary" });
    expect(await within(summaryRegion).findByText("66.67%")).toBeTruthy();
    expect(within(summaryRegion).queryByText(/pending until workshop ends/i)).toBeNull();
    expect(within(summaryRegion).getByTestId("summary-no-show").textContent).toBe("1");
    unmount();

    // Zero-active boundary -> 0%
    const zeroFetcher = vi.fn(async (url: string) => {
      if (url.endsWith("/attendance-summary")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            data: {
              workshop_id: "89",
              status: "PUBLISHED",
              capacity: 5,
              active_count: 0,
              cancelled_count: 2,
              checked_in_count: 0,
              remaining_seats: 5,
              no_show_count: 0,
              attendance_rate_percent: 0,
              workshop_ended: true
            }
          })
        };
      }
      return { ok: true, status: 200, json: async () => ({ data: [], pagination: { next_cursor: null } }) };
    });
    vi.stubGlobal("fetch", zeroFetcher);

    render(<OrganizerRegistrationRoster workshopId="89" />);
    const zeroRegion = await screen.findByRole("region", { name: "Attendance summary" });
    expect(await within(zeroRegion).findByText("0%")).toBeTruthy();
    expect(within(zeroRegion).getByTestId("summary-remaining").textContent).toBe("5");
    expect(within(zeroRegion).getByTestId("summary-no-show").textContent).toBe("0");
  });

  it("discards stale initial attendance-summary response if post-check-in refresh resolves first", async () => {
    let resolveInitialSummary!: (val: unknown) => void;
    const initialSummaryPromise = new Promise(resolve => { resolveInitialSummary = resolve; });
    let summaryCall = 0;

    const fetcher = vi.fn(async (url: string) => {
      if (url.endsWith("/attendance-summary")) {
        summaryCall += 1;
        if (summaryCall === 1) return initialSummaryPromise;
        return { ok: true, status: 200, json: async () => ({ data: summaryAfterCheckIn }) };
      }
      if (url.endsWith("/check-in")) {
        return { ok: true, status: 200, json: async () => ({ data: checkedInRow }) };
      }
      return { ok: true, status: 200, json: async () => ({ data: [uncheckedRow], pagination: { next_cursor: null } }) };
    });
    vi.stubGlobal("fetch", fetcher);

    render(<OrganizerRegistrationRoster workshopId="88" />);
    // Roster loads while initial summary GET is still pending -> check in immediately
    fireEvent.click(await screen.findByRole("button", { name: "Check in" }));

    const summaryRegion = await screen.findByRole("region", { name: "Attendance summary" });
    expect(await within(summaryRegion).findByText("66.67%")).toBeTruthy();

    // Now resolve the older initial summary GET (33.33%) -> MUST NOT overwrite 66.67%
    resolveInitialSummary({ ok: true, status: 200, json: async () => ({ data: summaryBeforeEnd }) });
    await Promise.resolve();
    await Promise.resolve();

    expect(within(summaryRegion).getByTestId("summary-rate").textContent).toBe("66.67%");
    expect(within(summaryRegion).getByTestId("summary-checked-in").textContent).toBe("2");
  });

  it("shows isolated summary error without breaking loaded roster when attendance-summary returns 500", async () => {
    const fetcher = vi.fn(async (url: string) => {
      if (url.endsWith("/attendance-summary")) {
        return { ok: false, status: 500 };
      }
      return { ok: true, status: 200, json: async () => ({ data: [uncheckedRow], pagination: { next_cursor: null } }) };
    });
    vi.stubGlobal("fetch", fetcher);

    render(<OrganizerRegistrationRoster workshopId="88" />);
    expect(await screen.findByText("881")).toBeTruthy();
    const summaryRegion = await screen.findByRole("region", { name: "Attendance summary" });
    expect(await within(summaryRegion).findByRole("alert")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Check in" })).toBeTruthy();
  });

  it("clears previous workshop summary on workshopId change and discards stale summary response from prior workshop", async () => {
    let resolveWorkshopASummary!: (val: unknown) => void;
    const workshopASummaryPromise = new Promise(resolve => { resolveWorkshopASummary = resolve; });

    const fetcher = vi.fn(async (url: string) => {
      if (url === "/api/v1/organizer/workshops/88/attendance-summary") {
        return workshopASummaryPromise;
      }
      if (url === "/api/v1/organizer/workshops/99/attendance-summary") {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            data: {
              workshop_id: "99",
              status: "PUBLISHED",
              capacity: 20,
              active_count: 4,
              cancelled_count: 0,
              checked_in_count: 3,
              remaining_seats: 16,
              no_show_count: 0,
              attendance_rate_percent: 75,
              workshop_ended: false
            }
          })
        };
      }
      return { ok: true, status: 200, json: async () => ({ data: [], pagination: { next_cursor: null } }) };
    });
    vi.stubGlobal("fetch", fetcher);

    const { rerender } = render(<OrganizerRegistrationRoster workshopId="88" />);
    rerender(<OrganizerRegistrationRoster workshopId="99" />);

    const summaryRegion = await screen.findByRole("region", { name: "Attendance summary" });
    expect(await within(summaryRegion).findByText("75%")).toBeTruthy();
    expect(within(summaryRegion).getByTestId("summary-capacity").textContent).toBe("20");

    // Resolve stale workshop 88 summary -> MUST NOT overwrite workshop 99 summary
    resolveWorkshopASummary({ ok: true, status: 200, json: async () => ({ data: summaryBeforeEnd }) });
    await Promise.resolve();
    await Promise.resolve();

    expect(within(summaryRegion).getByTestId("summary-rate").textContent).toBe("75%");
    expect(within(summaryRegion).getByTestId("summary-capacity").textContent).toBe("20");
  });
});
