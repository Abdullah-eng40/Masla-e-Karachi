// Same key and change event as src/app/[locale]/track/TrackForm.tsx and
// my-complaints/MyComplaintsList.tsx. Keep the three in sync.
export const SAVED_CODES_KEY = "mek_saved_codes";
export const SAVED_CODES_EVENT = "mek-saved-codes-changed";

/** Set to "off" (by the Settings page) to stop keeping anything on this device. Missing = on. */
export const DEVICE_SAVE_KEY = "mek_device_save";
export const DEVICE_SAVE_EVENT = "mek-device-save-changed";

/** True unless the person chose "do not save on this device". Storage errors count as on. */
export function isDeviceSaveEnabled(): boolean {
  try {
    return window.localStorage.getItem(DEVICE_SAVE_KEY) !== "off";
  } catch {
    return true;
  }
}

/** Tracking code format: MEK-XXXX-XX (same charset as the server, no 0/O/1/I). */
export const TRACKING_CODE_PATTERN = /^MEK-[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{4}-[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{2}$/;

/** Raw JSON string of the saved list ("[]" if empty or storage is blocked). */
export function readSavedCodesRaw(): string {
  try {
    return window.localStorage.getItem(SAVED_CODES_KEY) ?? "[]";
  } catch {
    return "[]";
  }
}

/** Parses the raw saved list safely. Anything that is not a string is dropped. */
export function parseSavedCodes(raw: string | null): string[] {
  if (raw === null) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((c): c is string => typeof c === "string") : [];
  } catch {
    return [];
  }
}

function writeCodes(codes: string[]): boolean {
  try {
    window.localStorage.setItem(SAVED_CODES_KEY, JSON.stringify(codes));
    window.dispatchEvent(new Event(SAVED_CODES_EVENT));
    return true;
  } catch {
    return false; // private mode / storage disabled
  }
}

/** Adds a tracking code to this browser's saved list. Returns false if storage is blocked or saving is switched off. */
export function saveTrackingCode(code: string): boolean {
  if (!isDeviceSaveEnabled()) return false;
  const codes = parseSavedCodes(readSavedCodesRaw());
  if (codes.includes(code)) {
    window.dispatchEvent(new Event(SAVED_CODES_EVENT));
    return true;
  }
  return writeCodes([...codes, code]);
}

/** Removes one tracking code from this browser's saved list. */
export function removeTrackingCode(code: string): boolean {
  return writeCodes(parseSavedCodes(readSavedCodesRaw()).filter((c) => c !== code));
}

/** Removes every saved tracking code from this browser. */
export function clearSavedCodes(): boolean {
  try {
    window.localStorage.removeItem(SAVED_CODES_KEY);
    window.dispatchEvent(new Event(SAVED_CODES_EVENT));
    return true;
  } catch {
    return false;
  }
}
