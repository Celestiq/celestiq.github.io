import { url } from '~/lib/url';

export type Cond = 'ring' | 'dynamic_ring' | 'fixed_random' | 'dynamic_random' | 'full';
export const CONDS: Cond[] = ['ring', 'dynamic_ring', 'fixed_random', 'dynamic_random', 'full'];
export const COND_NAME: Record<Cond, string> = {
  ring: 'Ring', dynamic_ring: 'Reshuffled ring', fixed_random: 'Fixed random', dynamic_random: 'Reshuffled random', full: 'Everyone to everyone',
};
/** Emphasis palette: the two rings carry the story, full is the reference, the random graphs recede. */
export const COND_STYLE: Record<Cond, { color: string; width: number; dash?: string }> = {
  ring: { color: '#CF1F2E', width: 2 },
  dynamic_ring: { color: '#0A3A9E', width: 2 },
  full: { color: '#0B1620', width: 2 },
  fixed_random: { color: '#7d8a93', width: 1.5 },
  dynamic_random: { color: '#7d8a93', width: 1.5, dash: '5 4' },
};

interface Band { mean: number[]; min: number[]; max: number[] }
interface Final { mean: number; std: number; per_seed: number[] }
export interface CondData {
  rho: number | null; rho_mean_per_round: number; mean_degree: number | null;
  rounds: number[]; loss: Band; gap: Band; acc: Band;
  final: { loss: Final; gap: Final; acc: Final; agree: Final };
  seed0: { preds: string[]; node_acc: number[]; node_agree_majority: number[] };
  swarm: [number, number][][]; spread?: [number, number][][];
}
export interface Study {
  meta: { rounds: number; seeds: number; checkpoints: number[]; pred_points: number; n_test: number };
  nodes: { size: number[]; pos_frac: number[] };
  test_labels: number[];
  conditions: Record<Cond, CondData>;
  pca: { explained_shared: number[]; explained_spread: number[] };
}

let p: Promise<Study> | null = null;
export const loadStudy = () => (p ??= fetch(url('/d-psgd/study2.json')).then((r) => r.json()));
