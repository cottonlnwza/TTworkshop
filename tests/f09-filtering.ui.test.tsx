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
});
