"use client";

import { useEffect, useState } from "react";

interface ScheduledEmail {
  name: string;
  scheduleArn?: string;
  state?: string;
  sendAt?: string;
  subject: string;
  recipientCount: number;
}

interface Props {
  refreshKey?: number;
}

function localDateTimeValue(value: string | undefined): string {
  if (!value) {
    return "";
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "";
  }

  const localDate = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return localDate.toISOString().slice(0, 16);
}

function formatDate(value: string | undefined): string {
  if (!value) {
    return "Unknown time";
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "Unknown time";
  }

  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

function apiError(responseBody: unknown, fallback: string): string {
  if (responseBody && typeof responseBody === "object" && "error" in responseBody) {
    const error = responseBody.error;
    if (typeof error === "string") {
      return error;
    }
  }
  return fallback;
}

async function fetchScheduledEmails(): Promise<ScheduledEmail[]> {
  const response = await fetch("/api/email-schedules", {
    cache: "no-store",
    credentials: "same-origin",
  });
  const body = (await response.json().catch(() => ({}))) as {
    schedules?: ScheduledEmail[];
    error?: string;
  };

  if (!response.ok) {
    throw new Error(apiError(body, "Scheduled emails could not be loaded."));
  }

  return body.schedules ?? [];
}

export default function ScheduledEmails({ refreshKey = 0 }: Props) {
  const [schedules, setSchedules] = useState<ScheduledEmail[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editingName, setEditingName] = useState<string | null>(null);
  const [editSubject, setEditSubject] = useState("");
  const [editSendAt, setEditSendAt] = useState("");
  const [minimumEditSendAt] = useState(() =>
    localDateTimeValue(new Date(Date.now() + 60_000).toISOString())
  );
  const [savingName, setSavingName] = useState<string | null>(null);
  const [deletingName, setDeletingName] = useState<string | null>(null);

  const loadSchedules = async () => {
    setLoading(true);
    setError(null);

    try {
      setSchedules(await fetchScheduledEmails());
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : "Scheduled emails could not be loaded."
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let cancelled = false;

    void fetchScheduledEmails()
      .then((loadedSchedules) => {
        if (!cancelled) {
          setSchedules(loadedSchedules);
          setError(null);
        }
      })
      .catch((loadError) => {
        if (!cancelled) {
          setError(
            loadError instanceof Error
              ? loadError.message
              : "Scheduled emails could not be loaded."
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [refreshKey]);

  const beginEdit = (schedule: ScheduledEmail) => {
    setEditingName(schedule.name);
    setEditSubject(schedule.subject === "No subject" ? "" : schedule.subject);
    setEditSendAt(localDateTimeValue(schedule.sendAt));
    setError(null);
  };

  const cancelEdit = () => {
    setEditingName(null);
    setEditSubject("");
    setEditSendAt("");
  };

  const saveEdit = async (schedule: ScheduledEmail) => {
    if (!editSubject.trim() || !editSendAt || savingName) return;

    setSavingName(schedule.name);
    setError(null);

    try {
      const response = await fetch(
        `/api/email-schedules/${encodeURIComponent(schedule.name)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          credentials: "same-origin",
          body: JSON.stringify({
            subject: editSubject.trim(),
            sendAt: new Date(editSendAt).toISOString(),
          }),
        }
      );
      const body = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(apiError(body, "The scheduled email could not be updated."));
      }

      cancelEdit();
      await loadSchedules();
    } catch (saveError) {
      setError(
        saveError instanceof Error
          ? saveError.message
          : "The scheduled email could not be updated."
      );
    } finally {
      setSavingName(null);
    }
  };

  const deleteSchedule = async (schedule: ScheduledEmail) => {
    if (deletingName) return;
    if (!window.confirm(`Delete the scheduled email “${schedule.subject}”?`)) return;

    setDeletingName(schedule.name);
    setError(null);

    try {
      const response = await fetch(
        `/api/email-schedules/${encodeURIComponent(schedule.name)}`,
        {
          method: "DELETE",
          credentials: "same-origin",
        }
      );
      const body = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(apiError(body, "The scheduled email could not be deleted."));
      }

      setSchedules((current) => current.filter((item) => item.name !== schedule.name));
      if (editingName === schedule.name) cancelEdit();
    } catch (deleteError) {
      setError(
        deleteError instanceof Error
          ? deleteError.message
          : "The scheduled email could not be deleted."
      );
    } finally {
      setDeletingName(null);
    }
  };

  return (
    <section className="mt-8 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-800">Scheduled emails</h2>
          <p className="mt-1 text-sm text-slate-500">
            View and manage emails that have not been sent yet.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadSchedules()}
          disabled={loading}
          className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-700 transition-colors hover:border-[#8c1d40] hover:text-[#8c1d40] disabled:cursor-not-allowed disabled:opacity-60"
        >
          {loading ? "Refreshing…" : "Refresh"}
        </button>
      </div>

      {error && (
        <p className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      )}

      {!loading && schedules.length === 0 && !error && (
        <div className="mt-5 rounded-xl bg-slate-50 px-4 py-5 text-sm text-slate-500">
          You do not have any scheduled emails.
        </div>
      )}

      {schedules.length > 0 && (
        <div className="mt-5 space-y-3">
          {schedules.map((schedule) => {
            const isEditing = editingName === schedule.name;
            const isSaving = savingName === schedule.name;
            const isDeleting = deletingName === schedule.name;

            return (
              <div
                key={schedule.name}
                className="rounded-xl border border-slate-200 px-4 py-4"
              >
                {isEditing ? (
                  <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_auto]">
                    <div className="space-y-3">
                      <div>
                        <label
                          htmlFor={`schedule-subject-${schedule.name}`}
                          className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500"
                        >
                          Subject
                        </label>
                        <input
                          id={`schedule-subject-${schedule.name}`}
                          value={editSubject}
                          onChange={(event) => setEditSubject(event.target.value)}
                          className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-800 focus:border-transparent focus:outline-none focus:ring-2 focus:ring-blue-500"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor={`schedule-time-${schedule.name}`}
                          className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500"
                        >
                          Send at
                        </label>
                        <input
                          id={`schedule-time-${schedule.name}`}
                          type="datetime-local"
                          value={editSendAt}
                          min={minimumEditSendAt}
                          onChange={(event) => setEditSendAt(event.target.value)}
                          className="rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-800 focus:border-transparent focus:outline-none focus:ring-2 focus:ring-blue-500"
                        />
                      </div>
                    </div>
                    <div className="flex items-end gap-2 md:flex-col md:items-stretch md:justify-end">
                      <button
                        type="button"
                        onClick={() => void saveEdit(schedule)}
                        disabled={isSaving || isDeleting}
                        className="rounded-lg bg-[#8c1d40] px-3 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#721633] disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        {isSaving ? "Saving…" : "Save changes"}
                      </button>
                      <button
                        type="button"
                        onClick={cancelEdit}
                        disabled={isSaving}
                        className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-slate-800">{schedule.subject}</p>
                      <p className="mt-1 text-sm text-slate-500">
                        {formatDate(schedule.sendAt)} · {schedule.recipientCount} recipient
                        {schedule.recipientCount !== 1 ? "s" : ""}
                      </p>
                    </div>
                    <div className="flex shrink-0 gap-2">
                      <button
                        type="button"
                        onClick={() => beginEdit(schedule)}
                        disabled={isDeleting}
                        className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-700 transition-colors hover:border-[#8c1d40] hover:text-[#8c1d40] disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => void deleteSchedule(schedule)}
                        disabled={isDeleting}
                        className="rounded-lg border border-red-200 px-3 py-2 text-sm font-semibold text-red-700 transition-colors hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        {isDeleting ? "Deleting…" : "Delete"}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
