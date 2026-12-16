import { NextRequest, NextResponse } from "next/server";
import * as oidc from "openid-client";
import {setGoogleOAuthTransactionCookie, getSession} from "@/lib/auth/session";
import {GOOGLE_AUTHORIZATION_ENDPOINT,
  GOOGLE_CALENDAR_SCOPE,
  getGoogleRedirectUri,
  hasGoogleCalendarConfiguration,
} from "@/lib/googleCalendar/config";

export const runtime = "nodejs";

function publicUrl(path: string): URL {
  return new URL(path, getGoogleRedirectUri());
}

export async function GET(request: NextRequest) {
  const session = await getSession(request);
  if (!session) {
    return NextResponse.redirect(new URL("/?googleCalendar=login_required", request.url));
  }

  if (!hasGoogleCalendarConfiguration()) {
    return NextResponse.redirect(new URL("/?googleCalendar=not_configured", request.url));
  }

  try {
    const codeVerifier = oidc.randomPKCECodeVerifier();
    const codeChallenge = await oidc.calculatePKCECodeChallenge(codeVerifier);
    const state = oidc.randomState();
    const authorizationUrl = new URL(GOOGLE_AUTHORIZATION_ENDPOINT);
    authorizationUrl.search = new URLSearchParams({
      access_type: "offline",
      client_id: process.env.GOOGLE_CLIENT_ID!.trim(),
      code_challenge: codeChallenge,
      code_challenge_method: "S256",
      prompt: "consent",
      redirect_uri: getGoogleRedirectUri(),
      response_type: "code",
      scope: `openid email profile ${GOOGLE_CALENDAR_SCOPE}`,
      state,
    }).toString();

    const response = NextResponse.redirect(authorizationUrl);
    await setGoogleOAuthTransactionCookie(response, { state, codeVerifier });
    return response;
  } catch (error) {
    console.error("Google Calendar login could not be started:", error);
    return NextResponse.redirect(publicUrl("/?googleCalendar=error"));
  }
}
