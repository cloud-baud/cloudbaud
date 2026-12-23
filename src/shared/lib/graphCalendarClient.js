import { Client } from "@microsoft/microsoft-graph-client";
import { calendarReadRequest, calendarWriteRequest } from "./authConfig";

const WINDOWS_PACIFIC_TZ = "Pacific Standard Time";
const IANA_PACIFIC_TZ = "America/Los_Angeles";

const WEEKDAY_GRAPH = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const WEEKDAY_ICS = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];

function getDayOfWeekIndex(isoDate) {
    const [y, m, d] = String(isoDate || "").split("-").map(Number);
    if (!y || !m || !d) return 2; // Tuesday fallback
    return new Date(y, m - 1, d).getDay();
}

async function getGraphClient(instance, account, scopes) {
    if (!instance || !account) {
        throw new Error("Microsoft 365 account is not connected.");
    }
    const request = { scopes, account };
    let tokenResponse;
    try {
        tokenResponse = await instance.acquireTokenSilent(request);
    } catch {
        tokenResponse = await instance.acquireTokenPopup(request);
    }
    return Client.init({
        authProvider: (done) => done(null, tokenResponse.accessToken),
    });
}

/**
 * Fetch Outlook calendar events in [startIso, endIso] using Microsoft Graph /me/calendarView.
 * Returns items normalized for WorkspaceCalendar.
 */
export async function fetchOutlookCalendarView(instance, account, startIso, endIso) {
    const client = await getGraphClient(instance, account, calendarReadRequest.scopes);
    const startDateTime = `${startIso}T00:00:00`;
    const endDateTime = `${endIso}T23:59:59`;

    const res = await client
        .api("/me/calendarView")
        .header("Prefer", `outlook.timezone="${WINDOWS_PACIFIC_TZ}"`)
        .query({ startDateTime, endDateTime, $top: 100 })
        .select("id,subject,start,end,location,isAllDay,isOnlineMeeting,onlineMeeting,attendees,bodyPreview,seriesMasterId")
        .orderby("start/dateTime")
        .get();

    const rows = Array.isArray(res?.value) ? res.value : [];
    return rows.map((ev) => {
        const startRaw = String(ev.start?.dateTime || "");
        const endRaw = String(ev.end?.dateTime || "");
        const date = startRaw.slice(0, 10);
        const start_time = ev.isAllDay ? null : startRaw.slice(11, 16) || null;
        const end_time = ev.isAllDay ? null : endRaw.slice(11, 16) || null;

        return {
            id: `outlook-${ev.id}`,
            graph_id: ev.id,
            kind: "outlook",
            title: ev.subject || "Outlook Event",
            date,
            start_time,
            end_time,
            category: "Outlook M365",
            location: ev.location?.displayName || (ev.isOnlineMeeting ? "Microsoft Teams" : ""),
            notes: ev.bodyPreview || "",
            onlineMeetingUrl: ev.onlineMeeting?.joinUrl || null,
            seriesMasterId: ev.seriesMasterId || null,
        };
    });
}

/**
 * Create a single or recurring event in the signed-in user's Outlook calendar via Microsoft Graph.
 */
export async function createOutlookCalendarEvent(instance, account, eventInput) {
    const client = await getGraphClient(instance, account, calendarWriteRequest.scopes);
    const {
        title,
        event_date,
        start_time = "14:00",
        end_time = "14:30",
        location = "Microsoft Teams",
        notes = "",
        attendees = [],
        recurrence = "none", // 'none' | 'weekly' | 'biweekly'
        isOnlineMeeting = true,
    } = eventInput;

    const payload = {
        subject: title,
        body: {
            contentType: "Text",
            content: notes || "",
        },
        start: {
            dateTime: `${event_date}T${start_time}:00`,
            timeZone: WINDOWS_PACIFIC_TZ,
        },
        end: {
            dateTime: `${event_date}T${end_time}:00`,
            timeZone: WINDOWS_PACIFIC_TZ,
        },
        location: location ? { displayName: location } : undefined,
        isOnlineMeeting: Boolean(isOnlineMeeting),
        onlineMeetingProvider: isOnlineMeeting ? "teamsForBusiness" : undefined,
        attendees: attendees
            .filter(Boolean)
            .map((email) => ({
                emailAddress: { address: email.trim() },
                type: "required",
            })),
    };

    if (recurrence === "weekly" || recurrence === "biweekly") {
        const dayName = WEEKDAY_GRAPH[getDayOfWeekIndex(event_date)];
        payload.recurrence = {
            pattern: {
                type: "weekly",
                interval: recurrence === "biweekly" ? 2 : 1,
                daysOfWeek: [dayName],
            },
            range: {
                type: "noEnd",
                startDate: event_date,
            },
        };
    }

    return client.api("/me/events").post(payload);
}

/**
 * Generate a standard RFC 5545 .ics calendar invite string (compatible with Outlook & Google Calendar).
 */
export function buildIcsContent({
    title,
    event_date,
    start_time = "14:00",
    end_time = "14:30",
    location = "Microsoft Teams",
    notes = "",
    attendees = [],
    recurrence = "none",
    organizerEmail = "jishnu.nath@seattlecolleges.edu",
}) {
    const compactDate = String(event_date).replace(/-/g, "");
    const compactStart = String(start_time).replace(/:/g, "").slice(0, 4).padEnd(4, "0") + "00";
    const compactEnd = String(end_time).replace(/:/g, "").slice(0, 4).padEnd(4, "0") + "00";
    const nowStamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
    const uid = `${compactDate}-${compactStart}-${Math.random().toString(36).slice(2, 10)}@seattlecolleges.edu`;

    const escapeText = (str) =>
        String(str || "")
            .replace(/\\/g, "\\\\")
            .replace(/;/g, "\\;")
            .replace(/,/g, "\\,")
            .replace(/\r?\n/g, "\\n");

    const lines = [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//Seattle Colleges//SC Workspace Calendar//EN",
        "CALSCALE:GREGORIAN",
        "METHOD:PUBLISH",
        "BEGIN:VEVENT",
        `UID:${uid}`,
        `DTSTAMP:${nowStamp}`,
        `DTSTART;TZID=${IANA_PACIFIC_TZ}:${compactDate}T${compactStart}`,
        `DTEND;TZID=${IANA_PACIFIC_TZ}:${compactDate}T${compactEnd}`,
        `SUMMARY:${escapeText(title)}`,
        `DESCRIPTION:${escapeText(notes)}`,
        `LOCATION:${escapeText(location)}`,
        `ORGANIZER:mailto:${organizerEmail}`,
    ];

    for (const email of attendees.filter(Boolean)) {
        lines.push(`ATTENDEE;CN=${escapeText(email.trim())};RSVP=TRUE:mailto:${email.trim()}`);
    }

    if (recurrence === "weekly" || recurrence === "biweekly") {
        const dayCode = WEEKDAY_ICS[getDayOfWeekIndex(event_date)];
        const interval = recurrence === "biweekly" ? ";INTERVAL=2" : "";
        lines.push(`RRULE:FREQ=WEEKLY${interval};BYDAY=${dayCode}`);
    }

    lines.push("END:VEVENT", "END:VCALENDAR");
    return lines.join("\r\n");
}

export function downloadIcsEvent(eventInput, filename = "sc-calendar-event.ics") {
    const content = buildIcsContent(eventInput);
    const blob = new Blob([content], { type: "text/calendar;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
}
