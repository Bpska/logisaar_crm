export interface ShortcutCandidate {
  id: string;
  shortcut: string;
  isActive: boolean;
}

/**
 * Matches composer input like `/pricing` (optionally followed by more text/whitespace) against
 * the org's active canned responses. Case-insensitive; returns null when nothing typed or no match.
 */
export function matchCannedResponseShortcut<T extends ShortcutCandidate>(input: string, candidates: readonly T[]): T | null {
  const m = /^\/([a-z0-9_-]+)/i.exec(input.trim());
  if (!m) return null;
  const typed = (m[1] ?? '').toLowerCase();
  return candidates.find((c) => c.isActive && c.shortcut.toLowerCase() === typed) ?? null;
}
