"use client";

import { useEffect, useId, useMemo, useState, type DragEvent } from "react";
import Image from "next/image";
import { Icon, cn } from "@/components/ui";

const ACCEPT = "image/jpeg,image/png,image/webp";

function formatSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Photo picker: dashed drop area with a camera icon, drag-over highlight, and a thumbnail with a
 * remove button once a photo is chosen. The file itself is handed to the parent; nothing is uploaded here.
 */
export default function DropZone({
  file,
  onFile,
  label,
  title,
  hint,
  removeLabel,
  disabled,
  error,
}: {
  file: File | null;
  onFile: (file: File | null) => void;
  label: string;
  title: string;
  hint: string;
  removeLabel: string;
  disabled?: boolean;
  error?: string;
}) {
  const id = useId();
  const [over, setOver] = useState(false);
  // Object URL for the thumbnail; released again when the file changes or the component goes away.
  const preview = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);

  useEffect(() => {
    return () => {
      if (preview) URL.revokeObjectURL(preview);
    };
  }, [preview]);

  function onDrop(e: DragEvent<HTMLLabelElement>) {
    e.preventDefault();
    setOver(false);
    if (disabled) return;
    const dropped = e.dataTransfer.files?.[0];
    if (dropped && ACCEPT.split(",").includes(dropped.type)) onFile(dropped);
  }

  return (
    <div className="flex flex-col gap-2">
      <span className="text-sm font-medium text-ink" id={`${id}-label`}>
        {label}
      </span>

      {file ? (
        <div className="flex items-center gap-3 rounded-xl border border-neon/35 bg-neon/5 p-3">
          <div className="relative h-16 w-20 shrink-0 overflow-hidden rounded-lg border border-line bg-surface-2">
            {preview && <Image src={preview} alt="" fill unoptimized sizes="80px" className="object-cover" />}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-ink" dir="ltr">
              {file.name}
            </p>
            <p className="font-mono text-xs text-ink-3" dir="ltr">
              {formatSize(file.size)}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onFile(null)}
            disabled={disabled}
            aria-label={removeLabel}
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-line text-ink-2 transition-colors hover:border-danger/60 hover:text-danger disabled:opacity-45"
          >
            <Icon name="trash" size={18} />
          </button>
        </div>
      ) : (
        <label
          htmlFor={id}
          onDragOver={(e) => {
            e.preventDefault();
            if (!disabled) setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={onDrop}
          className={cn(
            "flex cursor-pointer flex-col items-center gap-2 rounded-xl border border-dashed px-4 py-6 text-center transition-[border-color,background-color] duration-200",
            over ? "border-neon bg-neon/10" : "border-line bg-surface-2/60 hover:border-neon/60",
            error && "border-danger/60",
            disabled && "pointer-events-none opacity-45"
          )}
        >
          <span className="flex h-11 w-11 items-center justify-center rounded-full bg-surface-3 text-ink" aria-hidden="true">
            <Icon name="camera" size={22} />
          </span>
          <span className="text-sm font-medium text-ink">{title}</span>
          <span className="text-xs text-ink-3">{hint}</span>
        </label>
      )}

      <input
        id={id}
        type="file"
        accept={ACCEPT}
        disabled={disabled}
        aria-labelledby={`${id}-label`}
        onChange={(e) => {
          const chosen = e.target.files?.[0] ?? null;
          if (chosen) onFile(chosen);
          e.target.value = "";
        }}
        className="sr-only"
      />

      {error && (
        <p role="alert" className="flex items-start gap-1.5 text-sm text-danger">
          <Icon name="alert-triangle" size={16} className="mt-1" />
          <span>{error}</span>
        </p>
      )}
    </div>
  );
}
