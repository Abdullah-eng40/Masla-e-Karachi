"use client";

import { useRef, type KeyboardEvent } from "react";
import { Icon, cn, type IconName } from "@/components/ui";

export interface TabItem<T extends string> {
  id: T;
  label: string;
  icon?: IconName;
  /** Small number shown inside the tab (for example how many items are waiting). */
  count?: number;
}

export function tabId(base: string, id: string) {
  return `${base}-tab-${id}`;
}
export function tabPanelId(base: string) {
  return `${base}-panel`;
}

/**
 * Segmented tab bar. Arrow keys, Home and End move between tabs (the arrows follow the reading
 * direction, so they work the same way in Urdu). On phones the bar scrolls sideways instead of wrapping.
 */
export default function Tabs<T extends string>({
  items,
  value,
  onChange,
  label,
  idBase,
}: {
  items: TabItem<T>[];
  value: T;
  onChange: (value: T) => void;
  label: string;
  idBase: string;
}) {
  const listRef = useRef<HTMLDivElement>(null);

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    const list = listRef.current;
    if (!list) return;
    const rtl = getComputedStyle(list).direction === "rtl";
    const index = items.findIndex((i) => i.id === value);
    let next = index;
    if (e.key === "ArrowRight") next = rtl ? index - 1 : index + 1;
    else if (e.key === "ArrowLeft") next = rtl ? index + 1 : index - 1;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = items.length - 1;
    else return;
    e.preventDefault();
    next = (next + items.length) % items.length;
    onChange(items[next].id);
    list.querySelector<HTMLElement>(`[data-tab="${items[next].id}"]`)?.focus();
  }

  return (
    <div className="no-scrollbar -mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
      <div
        ref={listRef}
        role="tablist"
        aria-label={label}
        onKeyDown={onKeyDown}
        className="inline-flex min-w-max gap-1 rounded-2xl border border-line bg-surface-1 p-1"
      >
        {items.map((item) => {
          const active = item.id === value;
          return (
            <button
              key={item.id}
              id={tabId(idBase, item.id)}
              data-tab={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              aria-controls={tabPanelId(idBase)}
              tabIndex={active ? 0 : -1}
              onClick={() => onChange(item.id)}
              className={cn(
                "inline-flex min-h-11 items-center gap-2 whitespace-nowrap rounded-xl px-4 text-sm font-medium transition-[background-color,color,box-shadow] duration-200",
                active
                  ? "bg-ink text-bg"
                  : "text-ink-2 hover:bg-surface-3 hover:text-ink"
              )}
            >
              {item.icon && <Icon name={item.icon} size={18} />}
              {item.label}
              {item.count !== undefined && item.count > 0 && (
                <span
                  className={cn(
                    "min-w-6 rounded-full px-1.5 text-center font-mono text-xs leading-6 tabular",
                    active ? "bg-bg/15 text-bg" : "bg-surface-3 text-ink"
                  )}
                  dir="ltr"
                >
                  {item.count}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
