const INVALID_QUERY_CHARS = /[\u0000-\u001F\u007F\uD800-\uDFFF]/u;

export type ParticipantAvailabilityFilter = "all" | "open" | "full" | "closed";
export type OrganizerWorkshopStatusFilter = "ALL" | "DRAFT" | "PUBLISHED";
export type OrganizerRosterStatusFilter = "ALL" | "ACTIVE" | "CANCELLED";
export type OrganizerRosterAttendanceFilter = "ALL" | "CHECKED_IN" | "NOT_CHECKED_IN";

type ParseResult<T> = { ok: true; value: T } | { ok: false; message: string };

function readOptionalString(value: unknown, name: string): ParseResult<string | undefined> {
  if (value === undefined) return { ok: true, value: undefined };
  if (typeof value !== "string") {
    return { ok: false, message: `Query parameter '${name}' must be a single string` };
  }
  return { ok: true, value };
}

export function escapeIlikePattern(keyword: string): string {
  return "%" + keyword.replace(/([\\_%])/g, "\\$1") + "%";
}

export function parseSearchPattern(raw: unknown): ParseResult<string | null> {
  const str = readOptionalString(raw, "q");
  if (!str.ok) return str;
  if (str.value === undefined) return { ok: true, value: null };
  if (INVALID_QUERY_CHARS.test(str.value)) {
    return { ok: false, message: "Search query contains invalid control characters" };
  }
  const trimmed = str.value.trim();
  if (trimmed.length === 0) return { ok: true, value: null };
  if (trimmed.length > 100) {
    return { ok: false, message: "Search query must be at most 100 characters" };
  }
  return { ok: true, value: escapeIlikePattern(trimmed) };
}

type ParsedIsoInstant = {
  raw: string;
  utcSeconds: bigint;
  fracDigits: string;
};

export function parseIsoOffsetTimestamp(value: string): ParsedIsoInstant | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d+))?(Z|([+-])(\d{2}):(\d{2}))$/.exec(value);
  if (!match) return null;
  const [, yearText, monthText, dayText, hourText, minuteText, secondText, fracText, tzText, signText, offsetHourText, offsetMinuteText] = match;
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const hour = Number(hourText);
  const minute = Number(minuteText);
  const second = Number(secondText);
  const offsetHour = Number(offsetHourText ?? 0);
  const offsetMinute = Number(offsetMinuteText ?? 0);
  const leapYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const daysInMonth = [31, leapYear ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1] ?? 0;
  if (
    year < 1 ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > daysInMonth ||
    hour > 23 ||
    minute > 59 ||
    second > 59 ||
    offsetHour > 14 ||
    offsetMinute > 59 ||
    (offsetHour === 14 && offsetMinute !== 0)
  ) {
    return null;
  }
  // Use setUTCFullYear (never Date.UTC) so years 0001-0099 are NOT mapped to 1901-1999 (R-03).
  const utcDate = new Date(0);
  utcDate.setUTCFullYear(year, month - 1, day);
  utcDate.setUTCHours(hour, minute, second, 0);
  const baseMs = utcDate.getTime();
  if (Number.isNaN(baseMs)) return null;
  const offsetSign = tzText === "Z" ? 0n : signText === "+" ? 1n : -1n;
  const offsetSeconds = offsetSign * BigInt((offsetHour * 60 + offsetMinute) * 60);
  const utcSeconds = BigInt(Math.trunc(baseMs / 1000)) - offsetSeconds;
  return { raw: value, utcSeconds, fracDigits: fracText ?? "" };
}

function isInstantAfter(a: ParsedIsoInstant, b: ParsedIsoInstant): boolean {
  if (a.utcSeconds !== b.utcSeconds) return a.utcSeconds > b.utcSeconds;
  const maxLen = Math.max(a.fracDigits.length, b.fracDigits.length);
  if (maxLen === 0) return false;
  return a.fracDigits.padEnd(maxLen, "0") > b.fracDigits.padEnd(maxLen, "0");
}

export type ParticipantWorkshopFilters = {
  pattern: string | null;
  availability: ParticipantAvailabilityFilter;
  from: string | null;
  to: string | null;
};

const VALID_AVAILABILITY = new Set<ParticipantAvailabilityFilter>(["all", "open", "full", "closed"]);

export function parseParticipantWorkshopFilters(
  query: Record<string, unknown>
): ParseResult<ParticipantWorkshopFilters> {
  const patternRes = parseSearchPattern(query.q);
  if (!patternRes.ok) return patternRes;

  const availStr = readOptionalString(query.availability, "availability");
  if (!availStr.ok) return availStr;
  let availability: ParticipantAvailabilityFilter = "all";
  if (availStr.value !== undefined) {
    if (!VALID_AVAILABILITY.has(availStr.value as ParticipantAvailabilityFilter)) {
      return { ok: false, message: "Availability must be one of: all, open, full, closed" };
    }
    availability = availStr.value as ParticipantAvailabilityFilter;
  }

  const fromStr = readOptionalString(query.from, "from");
  if (!fromStr.ok) return fromStr;
  const toStr = readOptionalString(query.to, "to");
  if (!toStr.ok) return toStr;

  let parsedFrom: ParsedIsoInstant | null = null;
  if (fromStr.value !== undefined) {
    parsedFrom = parseIsoOffsetTimestamp(fromStr.value);
    if (!parsedFrom) {
      return { ok: false, message: "Filter 'from' must be a valid ISO 8601 date-time with an explicit offset" };
    }
  }

  let parsedTo: ParsedIsoInstant | null = null;
  if (toStr.value !== undefined) {
    parsedTo = parseIsoOffsetTimestamp(toStr.value);
    if (!parsedTo) {
      return { ok: false, message: "Filter 'to' must be a valid ISO 8601 date-time with an explicit offset" };
    }
  }

  if (parsedFrom && parsedTo && isInstantAfter(parsedFrom, parsedTo)) {
    return { ok: false, message: "Filter 'from' cannot be later than 'to'" };
  }

  return {
    ok: true,
    value: {
      pattern: patternRes.value,
      availability,
      from: parsedFrom ? parsedFrom.raw : null,
      to: parsedTo ? parsedTo.raw : null
    }
  };
}

export type OrganizerWorkshopFilters = {
  pattern: string | null;
  status: OrganizerWorkshopStatusFilter;
};

const VALID_WORKSHOP_STATUS = new Set<OrganizerWorkshopStatusFilter>(["ALL", "DRAFT", "PUBLISHED"]);

export function parseOrganizerWorkshopFilters(
  query: Record<string, unknown>
): ParseResult<OrganizerWorkshopFilters> {
  const patternRes = parseSearchPattern(query.q);
  if (!patternRes.ok) return patternRes;

  const statusStr = readOptionalString(query.status, "status");
  if (!statusStr.ok) return statusStr;
  let status: OrganizerWorkshopStatusFilter = "ALL";
  if (statusStr.value !== undefined) {
    if (!VALID_WORKSHOP_STATUS.has(statusStr.value as OrganizerWorkshopStatusFilter)) {
      return { ok: false, message: "Status must be one of: ALL, DRAFT, PUBLISHED" };
    }
    status = statusStr.value as OrganizerWorkshopStatusFilter;
  }

  return {
    ok: true,
    value: {
      pattern: patternRes.value,
      status
    }
  };
}

export type OrganizerRosterFilters = {
  status: OrganizerRosterStatusFilter;
  attendance: OrganizerRosterAttendanceFilter;
};

const VALID_ROSTER_STATUS = new Set<OrganizerRosterStatusFilter>(["ALL", "ACTIVE", "CANCELLED"]);
const VALID_ROSTER_ATTENDANCE = new Set<OrganizerRosterAttendanceFilter>(["ALL", "CHECKED_IN", "NOT_CHECKED_IN"]);

export function parseOrganizerRosterFilters(
  query: Record<string, unknown>
): ParseResult<OrganizerRosterFilters> {
  const statusStr = readOptionalString(query.status, "status");
  if (!statusStr.ok) return statusStr;
  let status: OrganizerRosterStatusFilter = "ALL";
  if (statusStr.value !== undefined) {
    if (!VALID_ROSTER_STATUS.has(statusStr.value as OrganizerRosterStatusFilter)) {
      return { ok: false, message: "Status must be one of: ALL, ACTIVE, CANCELLED" };
    }
    status = statusStr.value as OrganizerRosterStatusFilter;
  }

  const attendanceStr = readOptionalString(query.attendance, "attendance");
  if (!attendanceStr.ok) return attendanceStr;
  let attendance: OrganizerRosterAttendanceFilter = "ALL";
  if (attendanceStr.value !== undefined) {
    if (!VALID_ROSTER_ATTENDANCE.has(attendanceStr.value as OrganizerRosterAttendanceFilter)) {
      return { ok: false, message: "Attendance must be one of: ALL, CHECKED_IN, NOT_CHECKED_IN" };
    }
    attendance = attendanceStr.value as OrganizerRosterAttendanceFilter;
  }

  return {
    ok: true,
    value: {
      status,
      attendance
    }
  };
}
