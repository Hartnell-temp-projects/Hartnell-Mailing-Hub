import type { StorageUser } from "@/lib/box/userStorage";
import { decryptServerData, encryptServerData } from "@/lib/auth/session";
import { readCollection, updateCollection } from "@/lib/box/userStorage";

const CONNECTION_FILE = "google-calendar-connection.json";
const TOKEN_AUDIENCE = "hartnell-mailer:google-calendar-token";
const TOKEN_TTL_SECONDS = 365 * 24 * 60 * 60;

export interface GoogleTokenSet {
  accessToken: string;
  refreshToken?: string;
  expiresAt: number;
  scope?: string;
}

interface StoredConnection {
  id: "primary";
  encryptedToken: string;
  updatedAt: string;
}

function isStoredConnection(value: unknown): value is StoredConnection {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const connection = value as Partial<StoredConnection>;
  return (
    connection.id === "primary" &&
    typeof connection.encryptedToken === "string" &&
    typeof connection.updatedAt === "string"
  );
}

export async function saveGoogleTokenSet(
  user: StorageUser,
  tokenSet: GoogleTokenSet
): Promise<void> {
  const encryptedToken = await encryptServerData(
    { ...tokenSet },
    TOKEN_AUDIENCE,
    TOKEN_TTL_SECONDS
  );
  const record: StoredConnection = {
    id: "primary",
    encryptedToken,
    updatedAt: new Date().toISOString(),
  };

  await updateCollection(user, CONNECTION_FILE, isStoredConnection, () => [record]);
}

export async function getGoogleTokenSet(
  user: StorageUser
): Promise<GoogleTokenSet | undefined> {
  const [record] = await readCollection(user, CONNECTION_FILE, isStoredConnection);
  if (!record) {
    return undefined;
  }

  const payload = await decryptServerData(record.encryptedToken, TOKEN_AUDIENCE);
  if (
    typeof payload?.accessToken !== "string" ||
    typeof payload.expiresAt !== "number" ||
    (payload.refreshToken !== undefined && typeof payload.refreshToken !== "string")
  ) {
    return undefined;
  }

  return {
    accessToken: payload.accessToken,
    expiresAt: payload.expiresAt,
    ...(payload.refreshToken ? { refreshToken: payload.refreshToken } : {}),
    ...(typeof payload.scope === "string" ? { scope: payload.scope } : {}),
  };
}

export async function deleteGoogleTokenSet(user: StorageUser): Promise<void> {
  await updateCollection(user, CONNECTION_FILE, isStoredConnection, () => []);
}
