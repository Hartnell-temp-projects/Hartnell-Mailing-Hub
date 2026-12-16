import type { StorageUser } from "@/lib/box/userStorage";
import { getGoogleCalendarConfig, GOOGLE_TOKEN_ENDPOINT } from "./config";
import {deleteGoogleTokenSet, getGoogleTokenSet, saveGoogleTokenSet, type GoogleTokenSet} from "./tokenStore";

interface GoogleTokenResponse {
  access_token?: unknown;
  expires_in?: unknown;
  refresh_token?: unknown;
  scope?: unknown;
  error?: unknown;
  error_description?: unknown;
}

function tokenResponseError(body: GoogleTokenResponse): Error {
  const description = typeof body.error_description === "string" ? body.error_description : "";
  const error = typeof body.error === "string" ? body.error : "unknown_error";
  return new Error(`Google token request failed: ${error}${description ? ` (${description})` : ""}`);
}

async function refreshToken(user: StorageUser, tokenSet: GoogleTokenSet): Promise<GoogleTokenSet> {
  if (!tokenSet.refreshToken) {
    throw new Error("Google Calendar authorization expired. Please reconnect Google Calendar.");
  }

  const config = await getGoogleCalendarConfig();
  const response = await fetch(GOOGLE_TOKEN_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: config.clientId,
      client_secret: config.clientSecret,
      grant_type: "refresh_token",
      refresh_token: tokenSet.refreshToken,
    }),
    cache: "no-store",
  });
  const body = (await response.json()) as GoogleTokenResponse;
  if (!response.ok || typeof body.access_token !== "string") {
    throw tokenResponseError(body);
  }

  const refreshed: GoogleTokenSet = {
    accessToken: body.access_token,
    expiresAt:
      Date.now() + (typeof body.expires_in === "number" ? body.expires_in : 3600) * 1000,
    refreshToken: tokenSet.refreshToken,
    ...(typeof body.scope === "string" ? { scope: body.scope } : {}),
  };
  await saveGoogleTokenSet(user, refreshed);
  return refreshed;
}

export async function getGoogleAccessToken(user: StorageUser): Promise<string> {
  const tokenSet = await getGoogleTokenSet(user);
  if (!tokenSet) {
    throw new Error("Connect Google Calendar before creating an event.");
  }

  if (tokenSet.expiresAt > Date.now() + 60_000) {
    return tokenSet.accessToken;
  }

  return (await refreshToken(user, tokenSet)).accessToken;
}

export async function exchangeGoogleCode(input: {
  code: string;
  codeVerifier: string;
}): Promise<GoogleTokenSet> {
  const config = await getGoogleCalendarConfig();
  const response = await fetch(GOOGLE_TOKEN_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: config.clientId,
      client_secret: config.clientSecret,
      code: input.code,
      code_verifier: input.codeVerifier,
      grant_type: "authorization_code",
      redirect_uri: config.redirectUri,
    }),
    cache: "no-store",
  });
  const body = (await response.json()) as GoogleTokenResponse;
  if (!response.ok || typeof body.access_token !== "string") {
    throw tokenResponseError(body);
  }

  return {
    accessToken: body.access_token,
    expiresAt:
      Date.now() + (typeof body.expires_in === "number" ? body.expires_in : 3600) * 1000,
    ...(typeof body.refresh_token === "string" ? { refreshToken: body.refresh_token } : {}),
    ...(typeof body.scope === "string" ? { scope: body.scope } : {}),
  };
}

export async function revokeGoogleConnection(user: StorageUser): Promise<void> {
  const tokenSet = await getGoogleTokenSet(user);
  if (tokenSet) {
    await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(tokenSet.accessToken)}`, {
      method: "POST",
      cache: "no-store",
    });
  }
  await deleteGoogleTokenSet(user);
}
