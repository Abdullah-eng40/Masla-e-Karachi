type ClassValue = string | number | null | boolean | undefined | ClassValue[];

/**
 * Joins class names together, dropping falsy values.
 * Lightweight stand-in for `clsx` so this folder has zero extra
 * dependencies to install.
 */
export function cn(...inputs: ClassValue[]): string {
  const out: string[] = [];

  const flatten = (input: ClassValue) => {
    if (!input) return;
    if (Array.isArray(input)) {
      input.forEach(flatten);
      return;
    }
    out.push(String(input));
  };

  inputs.forEach(flatten);
  return out.join(" ");
}
