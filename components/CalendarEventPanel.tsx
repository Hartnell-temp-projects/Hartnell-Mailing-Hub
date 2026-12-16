"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";

interface CalendarEventPanelProps {
  recipientEmails: string[];
}

function localDateTimeValue(date: Date): string {
  const localDate = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return localDate.toISOString().slice(0, 16);
}

function localInputToIso(value: string): string {
  return new Date(value).toISOString();
}

export default function CalendarEventPanel({ recipientEmails }: CalendarEventPanelProps) {
  const [configured, setConfigured] = useState(false);
  const [connected, setConnected] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [summary, setSummary] = useState("");
  const [start, setStart] = useState(() => localDateTimeValue(new Date(Date.now() + 30 * 60_000)));
  const [end, setEnd] = useState(() => localDateTimeValue(new Date(Date.now() + 90 * 60_000)));
  const [location, setLocation] = useState("");
  const [description, setDescription] = useState("");
  const router = useRouter();

  const timeZone = useMemo(() => Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC", []);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/auth/google/status", { cache: "no-store" })
      .then(async (response) => (await response.json()) as { configured?: boolean; connected?: boolean })
      .then((body) => {
        if (cancelled) return;
        setConfigured(Boolean(body.configured));
        setConnected(Boolean(body.connected));
      })
      .catch(() => {
        if (!cancelled) {
          setError("Google Calendar status could not be loaded.");
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const handleSubmit = async () => {
    setSaving(true);
    setMessage(null);
    setError(null);

    try {
      const response = await fetch("/api/calendar/events", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          summary,
          start: localInputToIso(start),
          end: localInputToIso(end),
          timeZone,
          location,
          description,
          attendees: recipientEmails,
        }),
      });
      const body = (await response.json()) as { error?: string; htmlLink?: string };
      if (!response.ok) {
        throw new Error(body.error || "The calendar event could not be created.");
      }
      setMessage(
        body.htmlLink
          ? `Event created. Google Calendar sent invitations to ${recipientEmails.length} recipient${recipientEmails.length === 1 ? "" : "s"}.`
          : "Event created and invitations sent."
      );
      setSummary("");
      setDescription("");
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "The calendar event could not be created.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="rounded-xl border border-slate-200 bg-slate-50 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-700">Google Calendar</h2>
          <p className="mt-1 text-sm text-slate-500">
            Create an event and invite the recipients currently loaded above.
          </p>
        </div>
        {!connected && (
          <button
            type="button"
            onClick={() => {
              router.push("/api/auth/google/login");
            }}
            disabled={loading || !configured}
            className="rounded-lg border border-[#8c1d40] bg-white px-3 py-2 text-sm font-semibold text-[#8c1d40] transition-colors hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Connect Google Calendar
          </button>
        )}
        {connected && (
          <span className="rounded-full bg-emerald-100 px-3 py-1.5 text-xs font-semibold text-emerald-700">
            Connected
          </span>
        )}
      </div>

      {!configured && !loading && (
        <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
          Google OAuth is not configured in this environment yet.
        </p>
      )}

      {connected && (
        <div className="mt-4 grid gap-3 md:grid-cols-2">
          <div className="md:col-span-2">
            <label htmlFor="calendar-summary" className="mb-1 block text-sm font-semibold text-slate-600">
              Event title
            </label>
            <input
              id="calendar-summary"
              required
              value={summary}
              onChange={(event) => setSummary(event.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <div>
            <label htmlFor="calendar-start" className="mb-1 block text-sm font-semibold text-slate-600">
              Starts
            </label>
            <input
              id="calendar-start"
              type="datetime-local"
              required
              value={start}
              onChange={(event) => setStart(event.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <div>
            <label htmlFor="calendar-end" className="mb-1 block text-sm font-semibold text-slate-600">
              Ends
            </label>
            <input
              id="calendar-end"
              type="datetime-local"
              required
              value={end}
              onChange={(event) => setEnd(event.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <div>
            <label htmlFor="calendar-location" className="mb-1 block text-sm font-semibold text-slate-600">
              Location (optional)
            </label>
            <input
              id="calendar-location"
              value={location}
              onChange={(event) => setLocation(event.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <div>
            <label htmlFor="calendar-description" className="mb-1 block text-sm font-semibold text-slate-600">
              Description (optional)
            </label>
            <input
              id="calendar-description"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 md:col-span-2">
            <p className="text-sm text-slate-500">
              Invitations will be sent to {recipientEmails.length} recipient{recipientEmails.length === 1 ? "" : "s"}.
            </p>
            <button
              type="button"
              onClick={() => void handleSubmit()}
              disabled={saving || recipientEmails.length === 0}
              className="rounded-lg bg-[#ffc627] px-4 py-2 text-sm font-semibold text-black shadow-sm transition-colors hover:bg-[#e6ae22] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {saving ? "Creating event…" : "Create event"}
            </button>
          </div>
        </div>
      )}

      {recipientEmails.length === 0 && connected && (
        <p className="mt-3 text-sm text-amber-700">Add recipients above before creating an event.</p>
      )}
      {message && <p className="mt-3 text-sm font-medium text-emerald-700">{message}</p>}
      {error && <p className="mt-3 text-sm font-medium text-red-700">{error}</p>}
    </section>
  );
}
