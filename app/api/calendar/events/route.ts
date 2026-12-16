import { NextRequest } from "next/server";
import { getSession } from "@/lib/auth/session";
import { getGoogleAccessToken } from "@/lib/googleCalendar/client";
import { json, readJsonBody } from "@/lib/storage/http";

export const runtime = "nodejs";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function text(value: unknown, field: string, required = false): string {
  if (typeof value !== "string") {
    if (required) {
      throw new Error(`${field} is required.`);
    }
    return "";
  }
  const trimmed = value.trim();
  if (required && !trimmed) {
    throw new Error(`${field} is required.`);
  }
  return trimmed;
}

function attendeeEmails(value: unknown): string[] {
  if (!Array.isArray(value) || value.length === 0) {
    throw new Error("At least one recipient is required for the event.");
  }
  const emails = Array.from(
    new Set(
      value
        .filter((item): item is string => typeof item === "string")
        .map((email) => email.trim().toLowerCase())
        .filter((email) => EMAIL_PATTERN.test(email))
    )
  );
  if (emails.length === 0) {
    throw new Error("At least one valid recipient is required.");
  }
  if (emails.length > 1_000) {
    throw new Error("An event can include at most 1,000 attendees.");
  }
  return emails;
}

export async function POST(request: NextRequest) {
  const session = await getSession(request);
  if (!session) {
    return json({ error: "Please log in before creating a calendar event." }, 401);
  }

  try {
    const body = (await readJsonBody(request)) as Record<string, unknown>;
    const summary = text(body.summary, "Event title", true);
    const start = text(body.start, "Start time", true);
    const end = text(body.end, "End time", true);
    const timeZone = text(body.timeZone, "Time zone", true);
    const startDate = new Date(start);
    const endDate = new Date(end);
    if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime())) {
      throw new Error("Start and end times must be valid dates.");
    }
    if (endDate <= startDate) {
      throw new Error("End time must be after start time.");
    }

    const attendees = attendeeEmails(body.attendees);
    const accessToken = await getGoogleAccessToken({ subject: session.subject, email: session.email });
    const response = await fetch(
      "https://www.googleapis.com/calendar/v3/calendars/primary/events?sendUpdates=all",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          summary,
          ...(text(body.description, "Description")
            ? { description: text(body.description, "Description") }
            : {}),
          ...(text(body.location, "Location")
            ? { location: text(body.location, "Location") }
            : {}),
          start: { dateTime: startDate.toISOString(), timeZone },
          end: { dateTime: endDate.toISOString(), timeZone },
          attendees: attendees.map((email) => ({ email })),
        }),
        cache: "no-store",
      }
    );

    const responseBody = (await response.json()) as { id?: string; htmlLink?: string; error?: unknown };
    if (!response.ok) {
      console.error("Google Calendar event creation failed:", responseBody.error ?? responseBody);
      return json({ error: "Google Calendar could not create the event." }, response.status);
    }

    return json({ id: responseBody.id, htmlLink: responseBody.htmlLink });
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "Unable to create calendar event." }, 400);
  }
}
