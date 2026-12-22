export const GOOGLE_DRIVE_CLIENT_ID =
  '513301179615-atm6m3g91918rn6e99euvjcropsa5r9k.apps.googleusercontent.com';

const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
const BACKUP_FILENAME = 'fivemin-backup.json';
const DRIVE_FILE_ID_STORAGE_KEY = 'fivemin_drive_file_id';
const LAST_DRIVE_BACKUP_STORAGE_KEY = 'fivemin_last_drive_backup';
const LAST_LOCAL_BACKUP_STORAGE_KEY = 'fivemin_last_local_backup';
const DRIVE_FILES_ENDPOINT = 'https://www.googleapis.com/drive/v3/files';
const DRIVE_UPLOAD_ENDPOINT = 'https://www.googleapis.com/upload/drive/v3/files';
const SAFE_DRIVE_ID_PATTERN = /^[a-zA-Z0-9_-]{8,128}$/;

interface GisTokenResponse {
  access_token?: string;
  expires_in?: number | string;
  error?: string;
  error_description?: string;
}

interface GisErrorResponse {
  type?: string;
  message?: string;
}

interface GisTokenClient {
  requestAccessToken: (overrideConfig?: { prompt?: string }) => void;
}

interface GisOAuth2Namespace {
  initTokenClient: (config: {
    client_id: string;
    scope: string;
    callback: (response: GisTokenResponse) => void;
    error_callback?: (error: GisErrorResponse) => void;
  }) => GisTokenClient;
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        oauth2?: GisOAuth2Namespace;
      };
    };
  }
}

export interface DriveBackupFileMeta {
  id: string;
  name: string;
  modifiedTime?: string;
}

// Keep access token strictly in memory (never in localStorage or sessionStorage)
let cachedAccessToken: string | null = null;
let cachedTokenExpiresAtMs = 0;

let tokenClientInstance: GisTokenClient | null = null;
let pendingTokenRequest: {
  resolve: (token: string) => void;
  reject: (error: Error) => void;
} | null = null;

export function isGoogleDriveConfigured(): boolean {
  const id = GOOGLE_DRIVE_CLIENT_ID.trim();
  return (
    id.length > 0 &&
    !id.includes('YOUR_') &&
    !id.includes('PLACEHOLDER') &&
    id.endsWith('.apps.googleusercontent.com')
  );
}

export function getCachedDriveAccessToken(): string | null {
  if (cachedAccessToken && Date.now() < cachedTokenExpiresAtMs - 60_000) {
    return cachedAccessToken;
  }
  return null;
}

export function clearCachedDriveAccessToken(): void {
  cachedAccessToken = null;
  cachedTokenExpiresAtMs = 0;
}

export function getSavedDriveFileId(): string | null {
  try {
    const raw = localStorage.getItem(DRIVE_FILE_ID_STORAGE_KEY);
    if (raw && SAFE_DRIVE_ID_PATTERN.test(raw)) {
      return raw;
    }
    return null;
  } catch {
    return null;
  }
}

export function setSavedDriveFileId(fileId: string | null): void {
  try {
    if (fileId && SAFE_DRIVE_ID_PATTERN.test(fileId)) {
      localStorage.setItem(DRIVE_FILE_ID_STORAGE_KEY, fileId);
    } else {
      localStorage.removeItem(DRIVE_FILE_ID_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

export type DriveConnectionStatus = 'connected' | 'expired' | 'not_linked';

export function getLastDriveBackupAt(): string | null {
  try {
    const raw = localStorage.getItem(LAST_DRIVE_BACKUP_STORAGE_KEY);
    return raw && !Number.isNaN(Date.parse(raw)) ? raw : null;
  } catch {
    return null;
  }
}

export function setLastDriveBackupAt(isoTimestamp: string | null): void {
  try {
    if (isoTimestamp) {
      localStorage.setItem(LAST_DRIVE_BACKUP_STORAGE_KEY, isoTimestamp);
    } else {
      localStorage.removeItem(LAST_DRIVE_BACKUP_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

export function getLastLocalBackupAt(): string | null {
  try {
    const raw = localStorage.getItem(LAST_LOCAL_BACKUP_STORAGE_KEY);
    return raw && !Number.isNaN(Date.parse(raw)) ? raw : null;
  } catch {
    return null;
  }
}

export function setLastLocalBackupAt(isoTimestamp: string | null): void {
  try {
    if (isoTimestamp) {
      localStorage.setItem(LAST_LOCAL_BACKUP_STORAGE_KEY, isoTimestamp);
    } else {
      localStorage.removeItem(LAST_LOCAL_BACKUP_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

export function hasDriveLinked(): boolean {
  if (!isGoogleDriveConfigured()) return false;
  return Boolean(
    getCachedDriveAccessToken() || getSavedDriveFileId() || getLastDriveBackupAt()
  );
}

export function getDriveConnectionStatus(): DriveConnectionStatus {
  if (!isGoogleDriveConfigured()) return 'not_linked';
  if (getCachedDriveAccessToken()) return 'connected';
  if (getSavedDriveFileId() || getLastDriveBackupAt()) return 'expired';
  return 'not_linked';
}

export function disconnectGoogleDrive(): void {
  clearCachedDriveAccessToken();
  setSavedDriveFileId(null);
  setLastDriveBackupAt(null);
}

function mapGisError(code?: string, description?: string): string {
  if (code === 'popup_closed') {
    return 'Google sign-in popup was closed before completing.';
  }
  if (code === 'popup_failed_to_open') {
    return 'Google sign-in popup was blocked by your browser. Please allow pop-ups and try again.';
  }
  if (code === 'access_denied') {
    return 'Google Drive access was declined.';
  }
  if (description && description.trim().length > 0) {
    return description.trim();
  }
  return 'Could not sign in with Google. Please try again.';
}

function getOrCreateTokenClient(oauth2: GisOAuth2Namespace): GisTokenClient {
  if (tokenClientInstance) {
    return tokenClientInstance;
  }
  tokenClientInstance = oauth2.initTokenClient({
    client_id: GOOGLE_DRIVE_CLIENT_ID,
    scope: DRIVE_SCOPE,
    callback: (response: GisTokenResponse) => {
      const pending = pendingTokenRequest;
      pendingTokenRequest = null;
      if (!pending) return;

      if (response.error || !response.access_token) {
        clearCachedDriveAccessToken();
        pending.reject(new Error(mapGisError(response.error, response.error_description)));
        return;
      }

      const expiresInSec = Number(response.expires_in);
      const ttlMs =
        Number.isFinite(expiresInSec) && expiresInSec > 0 ? expiresInSec * 1000 : 3500 * 1000;
      cachedAccessToken = response.access_token;
      cachedTokenExpiresAtMs = Date.now() + ttlMs;
      pending.resolve(response.access_token);
    },
    error_callback: (err: GisErrorResponse) => {
      const pending = pendingTokenRequest;
      pendingTokenRequest = null;
      if (!pending) return;
      pending.reject(new Error(mapGisError(err.type, err.message)));
    },
  });
  return tokenClientInstance;
}

/**
 * MUST be invoked synchronously inside a user click handler (never after an await)
 * so mobile browsers do not block the GIS sign-in popup.
 */
export function requestDriveAccessToken(): Promise<string> {
  const existing = getCachedDriveAccessToken();
  if (existing) {
    return Promise.resolve(existing);
  }

  if (!isGoogleDriveConfigured()) {
    return Promise.reject(
      new Error('Google Drive sync is not configured (missing Google OAuth Client ID).')
    );
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return Promise.reject(
      new Error('You appear to be offline. Connect to the internet to sync with Google Drive.')
    );
  }

  const oauth2 = typeof window !== 'undefined' ? window.google?.accounts?.oauth2 : undefined;
  if (!oauth2) {
    return Promise.reject(
      new Error(
        'Google Sign-In is still loading or blocked. Wait a moment or check your connection, then try again.'
      )
    );
  }

  return new Promise<string>((resolve, reject) => {
    if (pendingTokenRequest) {
      pendingTokenRequest.reject(new Error('Previous sign-in request was replaced.'));
      pendingTokenRequest = null;
    }
    const client = getOrCreateTokenClient(oauth2);
    pendingTokenRequest = { resolve, reject };
    try {
      client.requestAccessToken({ prompt: '' });
    } catch {
      pendingTokenRequest = null;
      reject(
        new Error(
          'Google sign-in popup could not be opened. Please allow pop-ups for this site and try again.'
        )
      );
    }
  });
}

async function parseDriveErrorMessage(res: Response, fallback: string): Promise<string> {
  if (res.status === 401) {
    clearCachedDriveAccessToken();
    return 'Your Google Drive session expired. Tap the button again to sign in.';
  }
  if (res.status === 403) {
    return 'Google Drive denied access. Please grant file permission when signing in.';
  }
  try {
    const body = (await res.json()) as { error?: { message?: string } };
    if (body?.error?.message) {
      return body.error.message;
    }
  } catch {
    // Ignore non-JSON error body
  }
  return fallback;
}

export async function findDriveBackupFile(
  accessToken: string
): Promise<DriveBackupFileMeta | null> {
  const queryUrl =
    `${DRIVE_FILES_ENDPOINT}` +
    `?q=name%3D'${BACKUP_FILENAME}'%20and%20trashed%3Dfalse` +
    `&fields=files(id,name,modifiedTime)&spaces=drive`;

  const res = await fetch(queryUrl, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (!res.ok) {
    throw new Error(await parseDriveErrorMessage(res, 'Could not search Google Drive for backup.'));
  }

  const json = (await res.json()) as { files?: DriveBackupFileMeta[] };
  const validFiles = Array.isArray(json.files)
    ? json.files.filter(
        (f): f is DriveBackupFileMeta =>
          Boolean(f && typeof f.id === 'string' && SAFE_DRIVE_ID_PATTERN.test(f.id))
      )
    : [];

  if (validFiles.length === 0) {
    setSavedDriveFileId(null);
    return null;
  }

  // Prefer most recently modified if more than one copy exists
  validFiles.sort((a, b) => (b.modifiedTime ?? '').localeCompare(a.modifiedTime ?? ''));
  const match = validFiles[0];
  setSavedDriveFileId(match.id);
  return match;
}

async function createDriveBackupFile(
  accessToken: string,
  jsonString: string
): Promise<DriveBackupFileMeta> {
  const boundary = `fivemin_sync_${Date.now().toString(36)}_${Math.random()
    .toString(36)
    .slice(2, 10)}`;
  const metadata = JSON.stringify({
    name: BACKUP_FILENAME,
    mimeType: 'application/json',
  });

  const multipartBody =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${metadata}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: application/json\r\n\r\n` +
    `${jsonString}\r\n` +
    `--${boundary}--`;

  const res = await fetch(
    `${DRIVE_UPLOAD_ENDPOINT}?uploadType=multipart&fields=id,name,modifiedTime`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body: multipartBody,
    }
  );

  if (!res.ok) {
    throw new Error(
      await parseDriveErrorMessage(res, 'Failed to create fivemin-backup.json in Google Drive.')
    );
  }

  const created = (await res.json()) as DriveBackupFileMeta;
  if (!created?.id || !SAFE_DRIVE_ID_PATTERN.test(created.id)) {
    throw new Error('Google Drive returned an unexpected file response.');
  }
  setSavedDriveFileId(created.id);
  return created;
}

export async function backupJsonToGoogleDrive(
  accessToken: string,
  jsonString: string
): Promise<{ file: DriveBackupFileMeta; created: boolean }> {
  // First check Drive for an existing app-created fivemin-backup.json (and cache its id)
  const existing = await findDriveBackupFile(accessToken);
  const targetFileId = existing?.id ?? getSavedDriveFileId();

  if (targetFileId) {
    const patchRes = await fetch(
      `${DRIVE_UPLOAD_ENDPOINT}/${encodeURIComponent(targetFileId)}?uploadType=media&fields=id,name,modifiedTime`,
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: jsonString,
      }
    );

    if (patchRes.ok) {
      const updated = (await patchRes.json()) as DriveBackupFileMeta;
      setSavedDriveFileId(updated.id ?? targetFileId);
      return {
        file: {
          id: updated.id ?? targetFileId,
          name: updated.name ?? BACKUP_FILENAME,
          modifiedTime: updated.modifiedTime,
        },
        created: false,
      };
    }

    if (patchRes.status === 404) {
      // File was deleted in Drive — clear cached ID and create a fresh file
      setSavedDriveFileId(null);
      const created = await createDriveBackupFile(accessToken, jsonString);
      return { file: created, created: true };
    }

    throw new Error(
      await parseDriveErrorMessage(patchRes, 'Failed to update fivemin-backup.json in Google Drive.')
    );
  }

  const created = await createDriveBackupFile(accessToken, jsonString);
  return { file: created, created: true };
}

export async function downloadDriveBackupFile(
  accessToken: string,
  fileId: string
): Promise<string> {
  if (!SAFE_DRIVE_ID_PATTERN.test(fileId)) {
    setSavedDriveFileId(null);
    throw new Error('Invalid Google Drive file identifier.');
  }

  const res = await fetch(
    `${DRIVE_FILES_ENDPOINT}/${encodeURIComponent(fileId)}?alt=media`,
    {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    }
  );

  if (res.status === 404) {
    setSavedDriveFileId(null);
    throw new Error('No backup file found in Google Drive.');
  }

  if (!res.ok) {
    throw new Error(
      await parseDriveErrorMessage(res, 'Failed to download backup from Google Drive.')
    );
  }

  return res.text();
}
