import type { ReactNode, SVGProps } from "react";

/**
 * One consistent inline-SVG icon set: 24x24 viewBox, 1.75px stroke, round
 * caps and joins, currentColor. Icons are decorative by default (aria-hidden);
 * pass `title` to make one meaningful.
 */
const PATHS = {
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
  home: <path d="M4 11l8-7 8 7M6 9.5V20h12V9.5M10 20v-5.5h4V20" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  search: (
    <>
      <circle cx="11" cy="11" r="6.5" />
      <path d="M16 16l4.5 4.5" />
    </>
  ),
  filter: <path d="M4 5h16l-6 7v6l-4 2v-8z" />,
  "map-pin": (
    <>
      <path d="M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.8 12 21 12 21z" />
      <circle cx="12" cy="9.5" r="2.5" />
    </>
  ),
  map: (
    <>
      <path d="M9 4L3.5 6v14L9 18l6 2 5.5-2V4L15 6z" />
      <path d="M9 4v14M15 6v14" />
    </>
  ),
  camera: (
    <>
      <path d="M4 8h3l1.5-2.5h7L17 8h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z" />
      <circle cx="12" cy="13" r="3.5" />
    </>
  ),
  image: (
    <>
      <rect x="3.5" y="4.5" width="17" height="15" rx="2" />
      <circle cx="9" cy="10" r="1.6" />
      <path d="M20.5 16l-5-5-8 8" />
    </>
  ),
  upload: <path d="M12 16V4M7 9l5-5 5 5M4 17v2a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-2" />,
  download: <path d="M12 4v12M7 11l5 5 5-5M4 19h16" />,
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  "check-circle": (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M8 12.5l3 3 5-6" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3.5 2" />
    </>
  ),
  "alert-triangle": (
    <>
      <path d="M12 4L2.8 19.5h18.4z" />
      <path d="M12 10v4.5M12 17.4v.1" />
    </>
  ),
  info: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5.5M12 7.6v.1" />
    </>
  ),
  bell: (
    <>
      <path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15z" />
      <path d="M10 21a2.2 2.2 0 0 0 4 0" />
    </>
  ),
  "user-off": (
    <>
      <circle cx="12" cy="8.5" r="3.5" />
      <path d="M5 20c.6-3.6 3.4-5.5 7-5.5s6.4 1.9 7 5.5" />
      <path d="M4 4l16 16" />
    </>
  ),
  shield: <path d="M12 3l7.5 3v6c0 4.7-3.2 7.7-7.5 9-4.3-1.3-7.5-4.3-7.5-9V6z" />,
  "shield-check": (
    <>
      <path d="M12 3l7.5 3v6c0 4.7-3.2 7.7-7.5 9-4.3-1.3-7.5-4.3-7.5-9V6z" />
      <path d="M8.8 12l2.4 2.4 4-4.6" />
    </>
  ),
  "shield-alert": (
    <>
      <path d="M12 3l7.5 3v6c0 4.7-3.2 7.7-7.5 9-4.3-1.3-7.5-4.3-7.5-9V6z" />
      <path d="M12 8.5v4.5M12 16.2v.1" />
    </>
  ),
  lock: (
    <>
      <rect x="5" y="10.5" width="14" height="10" rx="2" />
      <path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" />
    </>
  ),
  eye: (
    <>
      <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" />
      <circle cx="12" cy="12" r="2.8" />
    </>
  ),
  "arrow-right": <path d="M4 12h16M14 6l6 6-6 6" />,
  "arrow-left": <path d="M20 12H4M10 6l-6 6 6 6" />,
  "chevron-down": <path d="M6 9l6 6 6-6" />,
  "chevron-right": <path d="M9 5l7 7-7 7" />,
  "external-link": <path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />,
  share: (
    <>
      <circle cx="6" cy="12" r="2.5" />
      <circle cx="18" cy="6" r="2.5" />
      <circle cx="18" cy="18" r="2.5" />
      <path d="M8.2 10.8l7.6-3.6M8.2 13.2l7.6 3.6" />
    </>
  ),
  copy: (
    <>
      <rect x="8.5" y="8.5" width="11" height="11" rx="2" />
      <path d="M15.5 8.5V6a1.5 1.5 0 0 0-1.5-1.5H6A1.5 1.5 0 0 0 4.5 6v8A1.5 1.5 0 0 0 6 15.5h2.5" />
    </>
  ),
  send: <path d="M21 3L10 14M21 3l-7 18-4-7-7-4z" />,
  "thumbs-up": <path d="M7 11v9H4v-9zM7 11l4-7c1.7 0 2.5 1.3 2.2 3L12.8 10H19a1.6 1.6 0 0 1 1.6 1.9l-1.4 7A1.6 1.6 0 0 1 17.6 20H7" />,
  users: (
    <>
      <circle cx="9" cy="8.5" r="3.2" />
      <path d="M3 20c.5-3.3 3-5 6-5s5.5 1.7 6 5" />
      <path d="M15.5 5.6a3.2 3.2 0 0 1 0 5.8M17.5 15.4c2 .5 3.2 2 3.5 4.6" />
    </>
  ),
  trophy: (
    <>
      <path d="M8 4h8v5a4 4 0 0 1-8 0z" />
      <path d="M8 6H4.5a3 3 0 0 0 3.5 4M16 6h3.5a3 3 0 0 1-3.5 4M12 13v4M8.5 20h7M10 17h4" />
    </>
  ),
  building: (
    <>
      <path d="M4 20V6l8-3 8 3v14M2.5 20h19" />
      <path d="M8.5 9.5h1.5M14 9.5h1.5M8.5 13h1.5M14 13h1.5M10.5 20v-3.5h3V20" />
    </>
  ),
  megaphone: <path d="M4 10v4h3l8 4.5V5.5L7 10zM18 9.5a3.5 3.5 0 0 1 0 5M8 14l1.2 5H12" />,
  "file-text": (
    <>
      <path d="M6 3.5h8l4 4V20a.5.5 0 0 1-.5.5h-11A.5.5 0 0 1 6 20z" />
      <path d="M14 3.5v4h4M9 12h6M9 15.5h6" />
    </>
  ),
  mail: (
    <>
      <rect x="3" y="5.5" width="18" height="13" rx="2" />
      <path d="M3.5 7l8.5 6 8.5-6" />
    </>
  ),
  phone: <path d="M5 4h4l1.5 4-2 1.3a11 11 0 0 0 5.2 5.2L15 12.5l4 1.5v4a1.5 1.5 0 0 1-1.6 1.5A15 15 0 0 1 3.5 5.6 1.5 1.5 0 0 1 5 4z" />,
  settings: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M18.4 5.6l-1.8 1.8M7.4 16.6l-1.8 1.8" />
    </>
  ),
  globe: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18M12 3c2.5 2.7 3.8 5.7 3.8 9S14.5 18.3 12 21c-2.5-2.7-3.8-5.7-3.8-9S9.5 5.7 12 3z" />
    </>
  ),
  "wifi-off": (
    <>
      <path d="M3 9.5a14 14 0 0 1 4-2.5M21 9.5a14 14 0 0 0-6.5-3.3M6.5 13a8.5 8.5 0 0 1 3-1.8M17.5 13a8.5 8.5 0 0 0-3.5-2M10 16.5a3.5 3.5 0 0 1 4 0" />
      <path d="M12 20v.1M4 4l16 16" />
    </>
  ),
  refresh: <path d="M20 11a8 8 0 0 0-14.5-3.8L4 9M4 4v5h5M4 13a8 8 0 0 0 14.5 3.8L20 15M20 20v-5h-5" />,
  target: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <circle cx="12" cy="12" r="4.5" />
      <circle cx="12" cy="12" r="0.8" />
    </>
  ),
  inbox: <path d="M3 13l2.5-8h13L21 13M3 13v6a1 1 0 0 0 1 1h16a1 1 0 0 0 1-1v-6M3 13h5a4 4 0 0 0 8 0h5" />,
  trash: <path d="M4 7h16M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13M10 11v6M14 11v6" />,
  star: <path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.8-5.2 2.8 1-5.8-4.3-4.1 5.9-.9z" />,
  plus: <path d="M12 5v14M5 12h14" />,
  route: (
    <>
      <circle cx="6" cy="18" r="2.2" />
      <circle cx="18" cy="6" r="2.2" />
      <path d="M8.2 18H15a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h6.8" />
    </>
  ),
  list: <path d="M9 6h11M9 12h11M9 18h11M4.5 6h.1M4.5 12h.1M4.5 18h.1" />,
  // "More" tab of the phone bottom bar: three dots
  more: (
    <>
      <circle cx="5.5" cy="12" r="1.25" />
      <circle cx="12" cy="12" r="1.25" />
      <circle cx="18.5" cy="12" r="1.25" />
    </>
  ),
  // Theme switch: sun (light), moon (dark), moon with a star (night / AMOLED)
  sun: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6L7 7M17 17l1.4 1.4M18.4 5.6L17 7M7 17l-1.4 1.4" />
    </>
  ),
  moon: <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" />,
  "moon-star": (
    <>
      <path d="M19 13.5A7.5 7.5 0 0 1 10 4.6a7.5 7.5 0 1 0 9 8.9z" />
      <path d="M17 3.5v3M15.5 5h3" />
    </>
  ),
  // iPhone "Share" glyph (square with an arrow out of the top), for the Add to Home Screen guide
  "share-ios": <path d="M12 15V3.5M8 7l4-4 4 4M7.5 10H6a1 1 0 0 0-1 1v8.5a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V11a1 1 0 0 0-1-1h-1.5" />,
  // Category icons
  sewer: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M7 9.5h10M6 12h12M7 14.5h10" />
    </>
  ),
  road: <path d="M8.5 3L5.5 21M15.5 3l3 18M12 4.5v3M12 10.5v3M12 16.5v3" />,
  bin: <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5" />,
  water: <path d="M12 3s6.5 6.6 6.5 11a6.5 6.5 0 0 1-13 0C5.5 9.6 12 3 12 3z" />,
  bolt: <path d="M13.5 2.5L4.5 14H11l-1 7.5L19.5 10H13z" />,
  flame: <path d="M12 3c.8 3.2 5.5 5.2 5.5 10.2a5.5 5.5 0 0 1-11 0c0-2.2 1-3.5 2.2-4.6.1 1.8.9 2.7 1.8 3 .3-3 .3-5.6 1.5-8.6z" />,
  lamp: (
    <>
      <path d="M12 3a6 6 0 0 0-3.8 10.6c.8.7 1.3 1.6 1.3 2.4h5c0-.8.5-1.7 1.3-2.4A6 6 0 0 0 12 3z" />
      <path d="M9.5 18.5h5M10.5 21h3" />
    </>
  ),
} satisfies Record<string, ReactNode>;

export type IconName = keyof typeof PATHS;

export interface IconProps extends Omit<SVGProps<SVGSVGElement>, "name"> {
  name: IconName;
  size?: number;
  title?: string;
  /** Flip horizontally in right-to-left layouts (arrows, chevrons). */
  mirror?: boolean;
}

export function Icon({ name, size = 20, title, mirror = false, className, ...props }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      role={title ? "img" : undefined}
      aria-hidden={title ? undefined : true}
      aria-label={title}
      focusable="false"
      className={[mirror ? "rtl:-scale-x-100" : "", "shrink-0", className ?? ""].join(" ").trim()}
      {...props}
    >
      {PATHS[name]}
    </svg>
  );
}

/** Icon keys stored in the `icon` field of the report categories. */
const CATEGORY_ICON_KEYS = ["sewer", "road", "bin", "water", "bolt", "flame", "lamp", "shield-alert"] as const;
export type CategoryIconKey = (typeof CATEGORY_ICON_KEYS)[number];

const BY_CATEGORY_ID: Record<string, CategoryIconKey> = {
  gutter_sewerage: "sewer",
  road_pothole: "road",
  garbage: "bin",
  water_supply: "water",
  electricity: "bolt",
  gas: "flame",
  street_light: "lamp",
  sensitive_activity: "shield-alert",
};

export interface CategoryIconProps extends Omit<IconProps, "name"> {
  /** A category id (e.g. "garbage") or an icon key (e.g. "bin"). */
  id: string;
}

/** The one place a category turns into a picture. Unknown ids fall back to a map pin. */
export function CategoryIcon({ id, ...props }: CategoryIconProps) {
  const key = BY_CATEGORY_ID[id] ?? ((CATEGORY_ICON_KEYS as readonly string[]).includes(id) ? (id as CategoryIconKey) : null);
  return <Icon name={key ?? "map-pin"} {...props} />;
}
