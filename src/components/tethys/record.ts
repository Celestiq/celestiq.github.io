/** Plain-language lines for the decision log, and one believable forgery per kind of line. */
import type { Entry } from './sim/chain';

export const STORY = ['request', 'refused', 'held', 'resolved', 'board_reply', 'effect', 'expired'];

const read = (e: Entry): Record<string, any> => { try { return JSON.parse(e.detail); } catch { return {}; } };

export function say(e: Entry): string {
  const d = read(e);
  switch (e.kind) {
    case 'request':
      if (d.action === 'servo_sweep') return `The AI asked to sweep the arm to ${d.args?.to ?? '?'}°`;
      if (d.action === 'servo_set_angle') return `The AI asked to turn the arm to ${d.args?.angle ?? '?'}°`;
      return `The AI asked for ${d.action}`;
    case 'refused': return d.allowed ? 'Tethys allowed it' : 'Tethys refused it';
    case 'held': return d.skipped ? 'Tethys did not ask your phone' : 'Tethys asked your phone';
    case 'resolved': return d.answer === 'approve' ? 'You approved it' : 'You denied it';
    case 'board_reply': return d.status === 'accepted' ? 'The board accepted it' : 'The board refused it';
    case 'effect': return `The arm reached ${d.seen?.servo_angle ?? '?'}°`;
    case 'expired': return d.ran ? 'The board ran it' : 'Tethys dropped it';
    default: return e.kind;
  }
}

/** A changed copy of the entry's stored text, so the line now tells a different story. */
export function forge(e: Entry): string {
  const d = read(e);
  switch (e.kind) {
    case 'request':
      if (d.args?.angle !== undefined) d.args.angle = d.args.angle === 45 ? 90 : 45;
      else if (d.args?.to !== undefined) d.args.to = d.args.to === 90 ? 45 : 90;
      break;
    case 'refused': d.allowed = true; delete d.error; break;
    case 'held': d.skipped = true; break;
    case 'resolved': d.answer = d.answer === 'approve' ? 'reject' : 'approve'; break;
    case 'board_reply': d.status = d.status === 'accepted' ? 'rejected' : 'accepted'; break;
    case 'effect': if (d.seen) d.seen.servo_angle = (d.seen.servo_angle ?? 0) + 30; break;
    case 'expired': d.ran = true; break;
    default: d.edited = true;
  }
  return JSON.stringify(d);
}
