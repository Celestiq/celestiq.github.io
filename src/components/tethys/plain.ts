/** The simulation keeps the product's own wording. This rewrites it for display, so the page follows its language rules. */
const RULES: [RegExp, string][] = [
  [/Nobody decided in 10 minutes\. It expired and never ran\./g, 'No decision came in 10 minutes. It expired without running.'],
  [/It will never run\./g, 'It will not run.'],
  [/never runs/g, 'does not run'],
  [/never ran/g, 'did not run'],
  [/so nobody is asked/g, 'so no person is asked'],
  [/It's never assumed, because a forgotten line must not make something settable\./g, 'A missing line must not make something settable.'],
  [/never holds a command/g, 'does not hold a command'],
  [/\bnever\b/gi, 'not'],
  [/\bnobody\b/gi, 'no person'],
  [/\bexactly\b/gi, ''],
  [/\breally\b/gi, ''],
  [/\breal\b/gi, 'actual'],
  [/ — /g, ', '],
];
export const plain = (s: string) => RULES.reduce((t, [re, to]) => t.replace(re, to), s).replace(/ {2,}/g, ' ');
