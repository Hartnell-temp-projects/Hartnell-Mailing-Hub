import { getSecret } from "@/lib/secrets";

export const GOOGLE_AUTHORIZATION_ENDPOINT = "https://accounts.google.com/o/oauth2/v2/auth";
export const GOOGLE_TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token";
export const GOOGLE_CALENDAR_SCOPE = "https://www.googleapis.com/auth/calendar.events";

export interface GoogleCalendarConfig {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
}
export function getGoogleRedirectUri(): string {
  const redirectUri = process.env.GOOGLE_REDIRECT_URI?.trim();
  if (!redirectUri) {
    throw new Error("Missing required environment variable: GOOGLE_REDIRECT_URI");
  }
  return redirectUri;
}

export function hasGoogleCalendarConfiguration(): boolean {
  return Boolean(process.env.GOOGLE_CLIENT_ID?.trim() && process.env.GOOGLE_REDIRECT_URI?.trim());
}

export async function getGoogleCalendarConfig(): Promise<GoogleCalendarConfig> {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  if (!clientId) {
    throw new Error("Missing required environment variable: GOOGLE_CLIENT_ID");
  }

  const clientSecret = await getSecret("GOOGLE_CLIENT_SECRET");

  return { clientId, clientSecret, redirectUri: getGoogleRedirectUri() };
}
