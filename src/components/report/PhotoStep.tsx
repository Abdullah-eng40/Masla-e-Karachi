"use client";

import { ChangeEvent, DragEvent, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { Button, Icon, cn } from "@/components/ui";
import { getLocaleFromPathname } from "@/components/layout/locale";
import { formatMessage, getMessages } from "@/messages";
import { MAX_IMAGE_INPUT_BYTES, MAX_UPLOAD_BYTES, compressImage, formatBytes } from "./compress-image";

export type PhotoKind = "image";

export interface PhotoValue {
  file: File | null;
  previewUrl: string | null;
  kind: PhotoKind | null;
}

export const EMPTY_PHOTO: PhotoValue = { file: null, previewUrl: null, kind: null };

export interface PhotoStepProps {
  value: PhotoValue;
  onChange: (value: PhotoValue) => void;
  className?: string;
}

const MAX_UPLOAD_MB = MAX_UPLOAD_BYTES / (1024 * 1024);
const MAX_IMAGE_INPUT_MB = MAX_IMAGE_INPUT_BYTES / (1024 * 1024);

/**
 * Step 3 of the report form: a photo (required). Videos are not accepted.
 * Photos are shrunk on the phone (canvas, max ~1600px, JPEG 0.75) so the
 * upload fits the 4 MB limit shared with the server and the hosting.
 * EXIF stripping still happens again on the server as a second layer.
 */
export default function PhotoStep({ value, onChange, className }: PhotoStepProps) {
  const pathname = usePathname();
  const m = getMessages(getLocaleFromPathname(pathname));
  const t = m.report;
  const inputRef = useRef<HTMLInputElement>(null);
  const runIdRef = useRef(0); // ignores a slow compression that finished after the person picked something else
  const [error, setError] = useState<string | null>(null);
  const [compressing, setCompressing] = useState(false);
  const [dragging, setDragging] = useState(false);

  // Revoke the object URL whenever we swap files or unmount, so we don't
  // leak memory across repeated selections.
  useEffect(() => {
    const urlToRevoke = value.previewUrl;
    return () => {
      if (urlToRevoke) URL.revokeObjectURL(urlToRevoke);
    };
  }, [value.previewUrl]);

  const rejectFile = (message: string) => {
    setError(message);
    setCompressing(false);
    if (inputRef.current) inputRef.current.value = "";
  };

  const processFile = async (file: File) => {
    const runId = ++runIdRef.current;
    setError(null);

    if (!file.type.startsWith("image/")) {
      rejectFile(t.fileTypeError);
      return;
    }

    if (file.size > MAX_IMAGE_INPUT_BYTES) {
      rejectFile(formatMessage(t.fileSizeError, { mb: MAX_IMAGE_INPUT_MB }));
      return;
    }

    setCompressing(true);
    try {
      const compressed = await compressImage(file);
      if (runId !== runIdRef.current) return; // a newer pick or a removal won
      onChange({ file: compressed, previewUrl: URL.createObjectURL(compressed), kind: "image" });
      setCompressing(false);
    } catch {
      if (runId === runIdRef.current) rejectFile(t.compressFailed);
    }
  };

  const handleFile = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    void processFile(file);
  };

  const handleDrop = (event: DragEvent<HTMLLabelElement>) => {
    event.preventDefault();
    setDragging(false);
    const file = event.dataTransfer.files?.[0];
    if (file) void processFile(file);
  };

  const handleRemove = () => {
    runIdRef.current++;
    onChange(EMPTY_PHOTO);
    setError(null);
    setCompressing(false);
    if (inputRef.current) inputRef.current.value = "";
  };

  return (
    <div className={cn("flex flex-col gap-5", className)}>
      <div>
        <h2 className="text-xl font-semibold text-ink sm:text-2xl">{t.addPhoto}</h2>
        <p className="mt-1 text-sm text-ink-3">{t.photoHint}</p>
      </div>

      {compressing ? (
        <div
          role="status"
          className="flex h-56 flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-neon/40 bg-neon/5 text-center"
        >
          <svg className="h-8 w-8 animate-spin text-neon" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.25" strokeWidth="3" />
            <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
          </svg>
          <span className="text-sm font-medium text-ink">{t.compressing}</span>
        </div>
      ) : !value.file ? (
        <label
          onDragOver={(event) => {
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={handleDrop}
          className={cn(
            "group flex min-h-56 cursor-pointer flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed px-4 py-8 text-center",
            "transition-[border-color,background-color,box-shadow] duration-200 focus-within:border-neon focus-within:ring-[3px] focus-within:ring-neon/15",
            dragging
              ? "border-neon bg-neon/10"
              : "border-line bg-surface-2/60 hover:border-neon/60 hover:bg-neon/5"
          )}
        >
          <span
            className="flex h-16 w-16 items-center justify-center rounded-full bg-surface-3 text-ink transition-transform duration-200 group-hover:scale-105"
            aria-hidden="true"
          >
            <Icon name="camera" size={28} />
          </span>
          <span className="text-sm font-semibold text-ink">{t.tapChoose}</span>
          <span className="hidden text-sm text-ink-3 sm:inline">{t.photoDrop}</span>
          <span className="max-w-sm text-xs text-ink-3">{formatMessage(t.fileHint, { mb: MAX_UPLOAD_MB })}</span>
          <input
            ref={inputRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="sr-only"
            onChange={handleFile}
          />
        </label>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-neon/40 bg-surface-2/60 motion-safe:animate-fade-in">
          {value.previewUrl ? (
            <div className="bg-bg-deep">
              {/* eslint-disable-next-line @next/next/no-img-element -- transient object URL, not an optimizable asset */}
              <img src={value.previewUrl} alt="" className="max-h-72 w-full object-contain" />
            </div>
          ) : null}
          <div className="flex items-center justify-between gap-3 border-t border-line/60 p-3 sm:px-4">
            <span className="flex min-w-0 items-center gap-2 text-sm text-ink">
              <Icon name="check-circle" size={18} className="text-neon" />
              <span className="truncate">{formatMessage(t.photoReady, { size: formatBytes(value.file.size) })}</span>
            </span>
            <Button type="button" variant="danger" size="sm" onClick={handleRemove}>
              <Icon name="trash" size={16} />
              {m.common.remove}
            </Button>
          </div>
        </div>
      )}

      {error && (
        <p
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-danger/40 bg-danger/10 p-3 text-sm text-danger"
        >
          <Icon name="alert-triangle" size={18} className="mt-1" />
          <span>{error}</span>
        </p>
      )}

      <p className="flex items-start gap-2.5 text-xs leading-relaxed text-ink-3">
        <Icon name="shield-check" size={16} className="mt-0.5 text-neon" />
        <span>{t.photoPrivacy}</span>
      </p>
    </div>
  );
}
