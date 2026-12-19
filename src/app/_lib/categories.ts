/**
 * Server-safe copy of the report categories.
 *
 * CATEGORIES in components/report/CategoryStep.tsx lives in a "use client"
 * file, and Next.js turns everything exported from such a file into a client
 * reference when a SERVER component imports it - so `CATEGORIES.find(...)`
 * crashes there. Server pages import this plain-data list instead.
 * Keep the ids in sync with CategoryStep.tsx and the authorities.categories column.
 */
export interface ServerCategory {
  id: string;
  /** Icon key (not an emoji). Render it with <CategoryIcon id={...} /> from "@/components/ui". */
  icon: string;
  labelEn: string;
  labelUr: string;
}

export const SERVER_CATEGORIES: ServerCategory[] = [
  { id: "gutter_sewerage", icon: "sewer", labelEn: "Gutter / Sewerage", labelUr: "گٹر / سیوریج" },
  { id: "road_pothole", icon: "road", labelEn: "Road / Potholes", labelUr: "سڑک / گڑھے" },
  { id: "garbage", icon: "bin", labelEn: "Garbage", labelUr: "کچرا" },
  { id: "water_supply", icon: "water", labelEn: "Water Supply", labelUr: "پانی کی فراہمی" },
  { id: "electricity", icon: "bolt", labelEn: "Electricity", labelUr: "بجلی" },
  { id: "gas", icon: "flame", labelEn: "Gas", labelUr: "گیس" },
  { id: "street_light", icon: "lamp", labelEn: "Street Light", labelUr: "اسٹریٹ لائٹ" },
  { id: "sensitive_activity", icon: "shield-alert", labelEn: "Illegal Activity (Sensitive)", labelUr: "غیر قانونی سرگرمی (حساس)" },
];
