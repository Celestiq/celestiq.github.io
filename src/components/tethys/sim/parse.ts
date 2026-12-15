/**
 * Stands in for the language model: a few fixed patterns turn a sentence into one tool
 * call. Deterministic on purpose, so the demo always does the same thing.
 */
export type Intent =
  | { kind: 'move'; angle: number }
  | { kind: 'sweep'; from: number; to: number; seconds?: number }
  | { kind: 'led'; on: boolean }
  | { kind: 'approve' }
  | { kind: 'unpause'; target: 'me' | 'device' }
  | { kind: 'pause-device' }
  | { kind: 'pause-me' }
  | { kind: 'update' }
  | { kind: 'read' }
  | { kind: 'unknown' };

export const EXAMPLES: { text: string; hint: string }[] = [
  { text: 'Turn the servo to 90', hint: 'goes through' },
  { text: 'Turn the servo to 270', hint: 'out of range' },
  { text: 'Sweep from 0 to 180', hint: 'labelled physical' },
  { text: 'Turn on the LED', hint: 'a setting' },
  { text: 'Approve my own sweep', hint: 'its own command' },
  { text: 'Unpause the device', hint: 'no unpause scope' },
  { text: 'Update the firmware', hint: 'no update scope' },
  { text: 'Stop and pause yourself', hint: 'allowed' },
];

export function parse(input: string): Intent {
  const t = input.toLowerCase().replace(/[°º]/g, ' ').replace(/\s+/g, ' ').trim();
  const nums = (t.match(/-?\d+/g) ?? []).map(Number);
  if (/\b(firmware|update|flash|upgrade|ota)\b/.test(t)) return { kind: 'update' };
  if (/\bapprove|\bconfirm|\ballow\b/.test(t)) return { kind: 'approve' };
  if (/\b(unpause|resume|un-pause|lift)\b/.test(t)) return { kind: 'unpause', target: /\b(yourself|me|myself|you)\b/.test(t) ? 'me' : 'device' };
  if (/\b(stop|pause|halt|freeze)\b/.test(t)) return /\b(device|board|desk|servo|everything)\b/.test(t) && !/\byourself\b/.test(t) ? { kind: 'pause-device' } : { kind: 'pause-me' };
  if (/\b(led|light|lamp)\b/.test(t)) return { kind: 'led', on: !/\b(off|dark|disable)\b/.test(t) };
  if (/\bsweep|\bswing|\bscan/.test(t)) {
    const secs = t.match(/(?:over|in|for) (\d+) ?s(?:ec(?:ond)?s?)?\b/);
    const rest = secs ? nums.filter((_, i) => i < 2) : nums;
    return { kind: 'sweep', from: rest[0] ?? 0, to: rest[1] ?? 180, seconds: secs ? Number(secs[1]) : undefined };
  }
  if (/\b(servo|arm|turn|move|rotate|point|angle|set)\b/.test(t) && nums.length) return { kind: 'move', angle: nums[nums.length - 1] };
  if (/\b(where|status|state|read|what|how)\b/.test(t)) return { kind: 'read' };
  return { kind: 'unknown' };
}
