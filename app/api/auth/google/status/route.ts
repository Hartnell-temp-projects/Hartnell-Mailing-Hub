import { NextRequest } from "next/server";
import { getSession } from "@/lib/auth/session";
import { hasGoogleCalendarConfiguration } from "@/lib/googleCalendar/config";
import { getGoogleTokenSet } from "@/lib/googleCalendar/tokenStore";
import { json } from "@/lib/storage/http";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const session = await getSession(request);
  if (!session) {
    return json({ connected: false, configured: false }, 401);
  }

  try {
    const connected = Boolean(
      await getGoogleTokenSet({ subject: session.subject, email: session.email })
    );
    return json({ connected, configured: hasGoogleCalendarConfiguration() });
  } catch (error) {
    console.error("Google Calendar status could not be read:", error);
    return json({ connected: false, configured: hasGoogleCalendarConfiguration() });
  }
}
