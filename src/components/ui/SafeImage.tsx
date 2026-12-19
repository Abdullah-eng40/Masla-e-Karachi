"use client";

import { useState, type ReactNode } from "react";
import Image, { type ImageProps } from "next/image";

export interface SafeImageProps extends Omit<ImageProps, "onError" | "alt"> {
  /** Text for screen readers. Use "" for a purely decorative picture. */
  alt: string;
  /** Shown instead when the file is missing or broken (default: nothing, so no broken-image icon ever appears). */
  fallback?: ReactNode;
}

/**
 * next/image that never shows a broken-image icon. The site's illustrations (hero, category tiles, empty states) are files the
 * owner adds under public/images/; until a file exists, or if it fails to load, the `fallback` (or nothing) is drawn instead and
 * the layout around it keeps working. width and height are required by next/image, so there is no layout shift.
 */
export default function SafeImage({ fallback = null, alt, ...props }: SafeImageProps) {
  const [failed, setFailed] = useState(false);
  if (failed) return <>{fallback}</>;
  return <Image {...props} alt={alt} onError={() => setFailed(true)} />;
}
