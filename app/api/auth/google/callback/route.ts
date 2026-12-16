import { NextRequest, NextResponse } from "next/server";
import {clearGoogleOAuthTransactionCookie, getSession, readGoogleOAuthTransaction} from "@/lib/auth/session";
import { getGoogleRedirectUri } from "@/lib/googleCalendar/config";
import { exchangeGoogleCode } from "@/lib/googleCalendar/client";
import { saveGoogleTokenSet } from "@/lib/googleCalendar/tokenStore";

export const runtime = "nodejs";

function publicUrl(path: string): URL {
  return new URL(path, getGoogleRedirectUri());
}

function failureRedirect(reason: string) {
  const response = NextResponse.redirect(publicUrl(`/?googleCalendar=${reason}`));
  clearGoogleOAuthTransactionCookie(response);
  return response;
}

export async function GET(request: NextRequest) {
  try {
    const transaction = await readGoogleOAuthTransaction(request);
    const session = await getSession(request);
    const returnedState = request.nextUrl.searchParams.get("state");
    const code = request.nextUrl.searchParams.get("code");

    if (!transaction || !session || !returnedState || returnedState !== transaction.state || !code) {
      console.error("Google Calendar callback failed: transaction, session, state, or code missing.");
      return failureRedirect("error");
    }

    const tokenSet = await exchangeGoogleCode({ code, codeVerifier: transaction.codeVerifier });
    await saveGoogleTokenSet(
      { subject: session.subject, email: session.email },
      tokenSet
    );

    const response = NextResponse.redirect(publicUrl("/?googleCalendar=connected"));
    clearGoogleOAuthTransactionCookie(response);
    return response;
  } catch (error) {
    console.error("Google Calendar callback failed:", error);
    return failureRedirect("error");
  }
}
