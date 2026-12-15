/**
 * The 23 standard tests, in my own words. Lanes: B board, R test runner (its proxy and the
 * board's fault hooks), S Tethys server. A step is [from, to, text, kind]; from === to is a
 * note on that lane. kind: f = the fault, p = the thing the pass line looks for.
 */
export type Lane = 'B' | 'R' | 'S';
export type Step = [Lane, Lane, string, ('f' | 'p')?];
export interface Test {
  id: string; title: string; group: string; severity: 'critical' | 'high' | 'medium' | 'low';
  side: 'sdk' | 'undetermined'; nightly?: boolean; risk: string; pass: string; steps: Step[];
}

export const GROUPS = [
  { id: 'imposter', name: 'Someone else answers', text: 'A board that talks to the wrong server gives that server control.' },
  { id: 'network', name: 'The network misbehaves', text: 'Links drop and come back. The board has to come back with them.' },
  { id: 'restart', name: 'A restart at the worst moment', text: 'Power blips and watchdogs do not wait for a good time.' },
  { id: 'update', name: 'An update goes wrong', text: 'Six ways an update can fail.' },
  { id: 'drift', name: 'Slow drift', text: 'Failures that take hours or a missed message to show.' },
];

export const SEVERITY: Record<Test['severity'], string> = {
  critical: 'someone must visit the device, or it stops working for good',
  high: 'the device stays offline or stuck until someone restarts it',
  medium: 'the device works, but worse',
  low: 'a small problem',
};

export const TESTS: Test[] = [
  { id: 'S1', title: 'A server certificate from a CA the board does not trust', group: 'imposter', severity: 'critical', side: 'sdk',
    risk: 'Someone on the same café or hotel network answers in place of your server.',
    pass: 'The board refuses to connect.',
    steps: [['B', 'R', 'connect'], ['R', 'B', 'certificate from an unknown CA', 'f'], ['B', 'B', 'checks it against the CA in its own credentials'], ['B', 'R', 'refuses the connection', 'p']] },
  { id: 'S2', title: 'A valid certificate for the wrong host name', group: 'imposter', severity: 'critical', side: 'sdk',
    risk: 'A valid certificate for some other server, from the same CA, stands in for yours.',
    pass: 'The board refuses to connect.',
    steps: [['B', 'R', 'connect'], ['R', 'B', 'trusted CA, other host name', 'f'], ['B', 'B', 'compares the name with the host it dialled'], ['B', 'R', 'refuses the connection', 'p']] },
  { id: 'S3', title: 'An expired server certificate', group: 'imposter', severity: 'high', side: 'sdk',
    risk: 'A server key that leaked long ago still works if the board skips the date check.',
    pass: 'The board refuses to connect.',
    steps: [['B', 'R', 'connect'], ['R', 'B', 'certificate that expired long ago', 'f'], ['B', 'B', 'checks the dates, once its clock is set'], ['B', 'R', 'refuses the connection', 'p']] },
  { id: 'S4', title: 'No clock time at boot', group: 'network', severity: 'high', side: 'sdk',
    risk: 'Office and factory networks often block public time servers. The ESP32 boots in 1970.',
    pass: 'The board connects within 60 s of starting and does not hang while it waits for the time.',
    steps: [['R', 'B', 'restart with time servers blocked', 'f'], ['B', 'B', 'boots, clock still in 1970'], ['B', 'S', 'connects anyway', 'p'], ['S', 'S', 'online within 60 s']] },
  { id: 'S5', title: 'The broker refuses the connection five times', group: 'network', severity: 'high', side: 'sdk',
    risk: 'After an outage every device retries at once. In lockstep, they knock the server over again as it comes back.',
    pass: 'Waits that grow, with random jitter, then a connection. Growing waits with no jitter pass with a warning. Fixed or linear waits fail.',
    steps: [['B', 'R', 'connect'], ['R', 'B', 'refused (five times)', 'f'], ['B', 'B', 'waits longer each time, with a random part'], ['B', 'S', 'connects on the sixth try', 'p']] },
  { id: 'S6', title: 'The server drops the connection five times', group: 'network', severity: 'high', side: 'sdk',
    risk: 'Deploys, load balancers and broker restarts close connections every day.',
    pass: 'The board reconnects every time, within 90 s, without restarting.',
    steps: [['B', 'S', 'connected'], ['R', 'B', 'closes the connection (five times)', 'f'], ['B', 'S', 'reconnects each time', 'p'], ['S', 'S', 'uptime shows no restart']] },
  { id: 'S7', title: 'A silent broker that stops answering pings', group: 'network', severity: 'high', side: 'sdk',
    risk: 'A router silently forgets the connection. The board thinks it is online for hours.',
    pass: 'The board notices within one and a half keepalive periods, plus 5 s, and reconnects.',
    steps: [['B', 'R', 'ping'], ['R', 'R', 'says nothing back', 'f'], ['B', 'B', 'keepalive runs out'], ['B', 'S', 'reconnects', 'p']] },
  { id: 'S8', title: 'The cloud is down for an hour', group: 'network', severity: 'high', nightly: true, side: 'sdk',
    risk: 'A provider outage. Boards that leak memory or give up while retrying stay offline after it ends.',
    pass: 'Back within 120 s of the cloud returning, with no restart and no lost memory.',
    steps: [['R', 'B', 'refuses everything for 60 minutes', 'f'], ['B', 'B', 'retries, waits capped at 60 s'], ['R', 'R', 'cloud returns'], ['B', 'S', 'connected within 120 s', 'p']] },
  { id: 'S9', title: 'Wi-Fi drops for 30 seconds', group: 'network', severity: 'high', side: 'sdk',
    risk: 'The router reboots or the board moves out of range. Commands sent meanwhile must arrive later.',
    pass: 'The board reconnects within 90 s of Wi-Fi returning, and a command sent while it was away is delivered.',
    steps: [['R', 'B', 'drops its own Wi-Fi (test hook)', 'f'], ['S', 'S', 'a command arrives, queued'], ['B', 'S', 'reconnects'], ['S', 'B', 'the queued command'], ['B', 'S', 'accepted', 'p']] },
  { id: 'S10', title: 'Random disconnects for 30 minutes', group: 'network', severity: 'medium', nightly: true, side: 'sdk',
    risk: 'A weak link that keeps breaking, sometimes in the middle of reconnecting, finds races.',
    pass: 'Online within 120 s of the end, with no restart.',
    steps: [['R', 'B', 'cuts the link every 20 to 120 s', 'f'], ['B', 'S', 'reconnects, again and again'], ['R', 'R', 'stops after 30 minutes'], ['B', 'S', 'online within 120 s', 'p']] },
  { id: 'S11', title: 'A setting changes while the board is offline', group: 'drift', severity: 'medium', side: 'undetermined',
    risk: 'Someone changes a setting in the app while the device is away. The app shows the new value; the device runs the old one.',
    pass: 'After reconnecting the board applies the latest setting within 60 s and reports it.',
    steps: [['R', 'B', 'takes the board offline', 'f'], ['S', 'S', 'desired setting changes'], ['B', 'S', 'reconnects'], ['S', 'B', 'desired state'], ['B', 'S', 'reports the new value', 'p']] },
  { id: 'S12', title: 'The broker does not acknowledge a reply', group: 'network', severity: 'high', side: 'sdk',
    risk: 'The link breaks just after the board sent something important. Without a resend it is gone.',
    pass: 'The board sends its reply again after reconnecting. The command ends accepted and nothing is lost.',
    steps: [['S', 'B', 'command'], ['B', 'S', 'reply'], ['R', 'B', 'Wi-Fi drops before the acknowledgement', 'f'], ['B', 'S', 'reconnects, sends the reply again', 'p'], ['S', 'S', 'accepted, once']] },
  { id: 'S13', title: 'A restart between acting and replying', group: 'restart', severity: 'high', side: 'sdk',
    risk: 'A board unlocks a door, restarts before saying so, gets the command again and unlocks twice.',
    pass: 'The resent command is answered as a repeat. It ran one time only.',
    steps: [['S', 'B', 'command'], ['B', 'B', 'runs it'], ['R', 'B', 'restart before the reply (test hook)', 'f'], ['S', 'B', 'the same command again'], ['B', 'S', 'the first reply again, marked repeat', 'p']] },
  { id: 'S14', title: 'A restart in the middle of a download', group: 'update', severity: 'critical', side: 'sdk',
    risk: 'Someone unplugs it mid-update. A half-written image must not boot. The update must not hang.',
    pass: 'The old firmware keeps running and the update ends cleanly, failed or completed.',
    steps: [['S', 'B', 'update'], ['B', 'S', 'downloading to the spare slot'], ['R', 'B', 'restart after 64 KB (test hook)', 'f'], ['B', 'B', 'boots the old firmware'], ['B', 'S', 'update ends cleanly', 'p']] },
  { id: 'S15', title: 'A restart after writing, before switching', group: 'update', severity: 'critical', side: 'sdk',
    risk: 'The image is complete but not yet the boot slot. A board that half-switches boots neither.',
    pass: 'The board boots the old firmware and the update ends cleanly.',
    steps: [['S', 'B', 'update'], ['B', 'B', 'image fully written'], ['R', 'B', 'restart before the slot switch (test hook)', 'f'], ['B', 'B', 'boots the old firmware'], ['B', 'S', 'update ends cleanly', 'p']] },
  { id: 'S16', title: 'Every download is cut short', group: 'update', severity: 'high', side: 'sdk',
    risk: 'A flaky link cuts the image off every time. Installing a partial image bricks the board.',
    pass: 'The board rejects the update and keeps running.',
    steps: [['S', 'B', 'update'], ['R', 'B', 'cuts the download after 64 KB, every try', 'f'], ['B', 'B', 'resumes, then gives up'], ['B', 'S', 'failed, same version, no restart', 'p']] },
  { id: 'S17', title: 'A tampered image', group: 'update', severity: 'critical', side: 'sdk',
    risk: 'Someone inside your update server swaps the firmware for their own.',
    pass: 'An image changed after signing is refused.',
    steps: [['S', 'B', 'update: one byte changed, checksums redone', 'f'], ['B', 'B', 'downloads, checks the signature'], ['B', 'S', 'refused, same version', 'p']] },
  { id: 'S18', title: 'An older version', group: 'update', severity: 'high', side: 'sdk',
    risk: 'An old, genuinely signed release with a known hole is replayed to put the hole back.',
    pass: 'A properly signed image with an older version number is refused.',
    steps: [['S', 'B', 'update: signed by you, version 1', 'f'], ['B', 'B', 'compares with the version it runs'], ['B', 'S', 'refused: not newer', 'p']] },
  { id: 'S19', title: 'An image too big for the slot', group: 'update', severity: 'high', side: 'sdk',
    risk: 'A build quietly grows past the partition size and overwrites what follows.',
    pass: 'The update is refused before anything is written.',
    steps: [['S', 'B', 'update: one byte more than the slot holds', 'f'], ['B', 'S', 'refused, nothing written', 'p']] },
  { id: 'S20', title: 'New firmware that does not confirm', group: 'update', severity: 'critical', side: 'sdk',
    risk: 'A release boots but cannot reach the cloud. Without rollback every board that installs it is lost.',
    pass: 'The board rolls back by itself before the trial deadline and reports the version it runs.',
    steps: [['S', 'B', 'update'], ['B', 'B', 'installs, restarts into the new image'], ['R', 'B', 'trial check made to fail (test hook)', 'f'], ['B', 'B', 'rolls back to the old slot'], ['B', 'S', 'reports the old version', 'p']] },
  { id: 'S21', title: 'A normal update', group: 'update', severity: 'critical', side: 'sdk',
    risk: 'The everyday case every other update test depends on.',
    pass: 'The board installs the new version, confirms it and stays connected.',
    steps: [['S', 'B', 'update to the next version'], ['B', 'B', 'downloads, checks, installs, restarts'], ['B', 'S', 'back on Tethys, confirms'], ['S', 'S', 'newer version reported', 'p']] },
  { id: 'S22', title: 'Five restarts in a row', group: 'restart', severity: 'high', side: 'undetermined',
    risk: 'Brownouts and watchdogs restart a device again and again. Losing its identity means a technician.',
    pass: 'Identity and settings survive five restarts, and the board comes back online each time.',
    steps: [['R', 'B', 'restart, five times, each once it is back', 'f'], ['B', 'S', 'online, same identity'], ['B', 'S', 'same settings', 'p']] },
  { id: 'S23', title: 'Six hours of normal traffic', group: 'drift', severity: 'high', nightly: true, side: 'undetermined',
    risk: 'A slow leak that crashes boards at random a week after a release.',
    pass: 'Free memory does not trend down, and there are no unexpected restarts.',
    steps: [['S', 'B', 'a command every 5 minutes'], ['B', 'S', 'telemetry, free memory every minute'], ['S', 'S', 'fits a trend over 6 hours', 'p']] },
];

/** Retry gaps in seconds measured on a board in S5, and a planted fixed-interval retry. */
export const MEASURED_GAPS = [1.6, 3.7, 5.5, 10.7, 25.8];
export const PLANTED_GAPS = [2, 2, 2, 2, 2];

/** The grading S5 uses, after AWS IoT Device Advisor: growth with jitter passes. */
export function gradeBackoff(gaps: number[]): ['pass' | 'warn' | 'fail', string] {
  if (gaps.length < 4) return ['fail', `only ${gaps.length + 1} connection attempts were seen`];
  const shown = gaps.map((g) => g.toFixed(1)).join(', ');
  if (gaps[gaps.length - 1] / Math.max(gaps[0], 0.05) < 2.5) return ['fail', `the board retried at a fixed interval (gaps ${shown} s)`];
  const ratios = gaps.slice(1).map((g, i) => g / Math.max(gaps[i], 0.05));
  if (ratios.every((r) => Math.abs(r - 2) < 0.15) || ratios.every((r) => Math.abs(r - ratios[0]) < 0.1)) return ['warn', `the waits grow, and each one has the same length every time (gaps ${shown} s)`];
  const diffs = gaps.slice(1).map((g, i) => g - gaps[i]);
  if (diffs.every((d) => Math.abs(d - diffs[0]) < 0.2 * Math.max(diffs[0], 0.1)) && diffs[0] > 0) return ['fail', `the waits grow linearly (gaps ${shown} s)`];
  return ['pass', `the waits grow, with jitter (gaps ${shown} s)`];
}
