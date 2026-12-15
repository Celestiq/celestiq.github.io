/**
 * Case A from byteline/agent_trajectories/*.md. Every excerpt below is copied from those
 * files (trimmed, not reworded). Where a step has no trace, the entry says so.
 * Order is the graph's real order. Timing is not recorded in the traces, so the replay's
 * pacing is invented and says so on screen.
 */

export type Outcome = 'done' | 'human' | 'pass' | 'reject' | 'dropped' | 'unknown';

export interface Excerpt { title: string; body: string; mono?: boolean; }

export interface Step {
  id: string;
  name: string;
  /** Short name for narrow cells. */
  short: string;
  /** Superstep row in the drawing. */
  row: number;
  source: string;
  input?: Excerpt;
  output?: Excerpt;
  note?: string;
  /** For builds: the QA rounds in order. */
  qa?: ('pass' | 'reject')[];
  outcome: Outcome;
}

export const STEPS: Step[] = [
  {
    id: 'preprocess', name: 'preprocess_article', short: 'parse', row: 0, outcome: 'done',
    source: '01_script_writer.md',
    input: { title: 'Input', body: 'A published study of India’s path to net-zero, 12116 characters long.' },
    output: { title: 'Output', body: 'The report cut into blocks. Each block has an ID, so a chart can say where its number came from. No AI model runs here.' },
  },
  {
    id: 'vizdir', name: 'visualization_director', short: 'viz director', row: 1, outcome: 'done',
    source: '02_visualization_director.md',
    input: { title: 'Instructions (excerpt)', mono: true, body: 'Generate 6-10 candidates, but only when directly supported by the article.\n- Every numeric DataPoint must include source_value_text containing the exact\n  supporting text from one referenced source block.\n- If a visual cannot be grounded exactly, omit it.' },
    output: { title: 'Output, idea 2 of 9 (shortened)', mono: true, body: '{\n  "id": "power-capacity-expansion",\n  "kind": "bar",\n  "data": [\n    { "label": "Currently", "value": 0.6, "unit": "TW",\n      "source_value_text": "Total generation capacity must expand from 0.6 terawatts (TW) currently" },\n    { "label": "2035", "value": 1.6, "unit": "TW",\n      "source_value_text": "to 1.6 TW by 2035" },\n    { "label": "2050", "value": 6.1, "unit": "TW",\n      "source_value_text": "and 6.1 TW by 2050" }\n  ]\n}' },
    note: 'The AI proposed 9 chart ideas. 8 passed the check. The trace does not say which idea failed.',
  },
  {
    id: 'script', name: 'script_writer', short: 'script', row: 1, outcome: 'done',
    source: '01_script_writer.md',
    input: { title: 'Instructions (excerpt)', mono: true, body: '- Target 130-150 spoken words unless explicitly instructed otherwise.\n- Preserve the article\'s numbers, meaning, causal claims, uncertainty and\n  qualifiers exactly.\n- Never add outside facts, invented statistics or unsupported explanations.' },
    output: { title: 'Output (first two sentences)', mono: true, body: '“India can grow into a near-high-income economy and still reach net-zero CO₂ emissions by 2070—but only if decisive action starts now. A model tailored to India finds that with GDP growth averaging 6.2% a year through 2050, per-capita income could quadruple to about US$11,400.”' },
    note: 'The author can also use their own script, or speak with no script.',
  },
  {
    id: 'await', name: 'await_recording', short: 'recording', row: 2, outcome: 'human',
    source: '06_human_checkpoint.md',
    input: { title: 'The pause', mono: true, body: 'payload = interrupt({"awaiting": "recording", "project_id": state["project_id"]})' },
    output: { title: 'Started again later, by the server', mono: true, body: 'await asyncio.to_thread(\n    graph.invoke, Command(resume=resume_payload), _config(project_id)\n)\n# resume_payload = {"video_path": ..., "final_script": ...}' },
    note: 'The program saves its state to a small database while it waits. So the wait can survive a restart. One of the 16 test runs is still waiting here.',
  },
  {
    id: 'audio', name: 'extract_audio', short: 'audio', row: 3, outcome: 'done', source: '06_human_checkpoint.md',
    note: 'The traces show no text for this step. If the recording has no sound, this step gives a warning.',
  },
  {
    id: 'transcribe', name: 'transcribe', short: 'transcribe', row: 4, outcome: 'done', source: 'README.md',
    note: 'OpenAI whisper-1 writes down the words, with the time of each word. The traces do not print the words.',
  },
  {
    id: 'maindir', name: 'main_director', short: 'main director', row: 5, outcome: 'done',
    source: '03_main_director.md',
    input: { title: 'Input: all it may know about the charts (3 of 9)', mono: true, body: '[\n  { "id": "emissions-pathways",\n    "short_description": "India CO₂ emissions: NZ2070 peaks at 4.2 Gt around 2035, versus 5.6 Gt under current policies by 2045." },\n  { "id": "renewable-electricity-share",\n    "short_description": "Non-hydro renewables rise from 52% of India’s electricity in 2035 to 84% in 2050 and 96% in 2070." },\n  { "id": "coal-capacity-phase-down",\n    "short_description": "Coal generation capacity peaks at 293 GW around 2030, falls to 158 GW by 2050, and phases out before 2070." },\n  ...\n]' },
    output: { title: 'Output (first 3 of 6 cues)', mono: true, body: '{ "start": 6.2,  "end": 9.94,  "visual_id": "emissions-pathways",\n  "presentation": "overlay", "transition": "fade", "emphasis": "push_in" }\n{ "start": 18.1, "end": 25.2,  "visual_id": "emissions-pathways",\n  "presentation": "fullscreen", "transition": "slide_up", "emphasis": "none" }\n{ "start": 28.3, "end": 35.24, "visual_id": "renewable-electricity-share",\n  "presentation": "fullscreen", "transition": "slide_side", "emphasis": "none" }' },
    note: 'This agent picks when each chart shows. It sees a name and one line for each chart. It does not see the numbers. All 6 cues passed the timing check.',
  },
  {
    id: 'music', name: 'music_director', short: 'music', row: 5, outcome: 'done',
    source: '04_music_director.md',
    input: { title: 'Input', body: 'The spoken words and the length of the video. This step runs at the same time as main_director.' },
    output: { title: 'Output (shortened)', mono: true, body: '{\n  "mood_summary": "Measured, forward-looking clean-energy policy underscore",\n  "lyria_prompt": "Understated contemporary ambient downtempo ... Maintain a measured, steady 78 BPM pulse ... Instrumental. No vocals, no lyrics, no spoken word. ..."\n}' },
    note: 'Google Lyria 3 makes music from this prompt. The music plays quietly under the voice. If this step fails, the video has no music.',
  },
  {
    id: 'lookup', name: 'lookup_selected_specs', short: 'lookup specs', row: 6, outcome: 'done', source: 'app/graph/nodes/visualization_builder.py',
    note: 'From the cue list and the code. 6 cues use 5 charts, because one chart shows twice. So 5 builders start at the same time.',
  },
  {
    id: 'b-emissions', name: 'build: emissions-pathways', short: 'emissions', row: 7, outcome: 'pass', qa: ['pass'],
    source: '05_visualization_builder_and_visuals_qa.md',
    input: { title: 'First draft (opening lines)', mono: true, body: 'def render(spec: dict, output_path: str) -> None:\n    width = int(spec["target_width"])\n    height = int(spec["target_height"])\n    ...\n# ... [64 more lines]' },
    output: { title: 'Picture check, round 1: passed', mono: true, body: '“The visualization is ready for video. All milestones are legible, lines accurately reflect the stated pathways, annotations are clear and unclipped, and the earlier/lower NZ2070 peak versus the higher current-policy pathway is the dominant message.”' },
  },
  {
    id: 'b-renew', name: 'build: renewable-electricity-share', short: 'renew', row: 7, outcome: 'unknown',
    source: '03_main_director.md', note: 'main_director chose this chart. The traces do not show how its build ended.',
  },
  {
    id: 'b-coal', name: 'build: coal-capacity-phase-down', short: 'coal', row: 7, outcome: 'dropped', qa: ['reject', 'reject', 'reject'],
    source: '05_visualization_builder_and_visuals_qa.md',
    input: { title: 'Picture check, why it failed each time', mono: true, body: 'Round 1: the “GW” axis label collides with the “293 GW” data label; the “Phased out before 2070” callout sits on the line.\nRound 2: the callout runs into the right canvas edge.\nRound 3: the callout overlaps the descending line again; the 0 GW endpoint marker is clipped.' },
    output: { title: 'Result', mono: true, body: 'qa_rounds=3, qa_passed=False, dropped=True' },
    note: 'The chart failed the picture check 3 times. The program dropped it. The video shows the speaker there, and the run goes on.',
  },
  {
    id: 'b-storage', name: 'build: storage-scale-up', short: 'storage', row: 7, outcome: 'unknown',
    source: '03_main_director.md', note: 'main_director chose this chart. The traces do not show how its build ended.',
  },
  {
    id: 'b-invest', name: 'build: transition-investment-and-savings', short: 'invest', row: 7, outcome: 'unknown',
    source: '03_main_director.md', note: 'main_director chose this chart. The traces do not show how its build ended.',
  },
  {
    id: 'render', name: 'render_video', short: 'render', row: 8, outcome: 'done', source: 'app/graph/graph.py',
    input: { title: 'The join, from the code', mono: true, body: 'graph.add_edge(["build_visualization", "music_director"], "render_video")' },
    output: { title: 'Expected output, from REPRODUCTION.md', mono: true, body: 'final.mp4  1080x1920  libx264/aac  30 fps' },
    note: 'From the code. It waits for all builders and for the music. Then it makes the video once, without the dropped chart.',
  },
  {
    id: 'validate', name: 'validate_output', short: 'validate', row: 9, outcome: 'done', source: 'app/services/moviepy_renderer.py',
    note: 'From the code. The run fails if the video is missing, has no sound, has the wrong size, or has the wrong length.',
  },
];

/** Order of lighting. Steps in one array run in parallel. */
export const SCHEDULE: string[][] = [
  ['preprocess'],
  ['vizdir', 'script'],
  ['await'],
  ['audio'],
  ['transcribe'],
  ['maindir', 'music'],
  ['lookup'],
  ['b-emissions', 'b-renew', 'b-coal', 'b-storage', 'b-invest'],
  ['render'],
  ['validate'],
];
