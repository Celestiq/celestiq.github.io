/** Story order on the bench. `ask` is the question every project opens with. */
export interface Item { slug: string; name: string; ask: string; line: string; go: string; stack: string; repo?: string; }
export const bench: Item[] = [
  { slug: 'tethys', name: 'Tethys', ask: 'How do you let an AI control a machine safely?',
    line: 'Tethys makes the AI ask first. You say yes or no.', go: 'See Tethys',
    stack: 'C, ESP32, Python, MQTT, MCP' },
  { slug: 'peerlink', name: 'PeerLink', ask: 'How can two devices in two different homes talk directly?',
    line: 'PeerLink finds a direct path between them.', go: 'See PeerLink',
    stack: 'C, Go, WebRTC standards', repo: 'https://github.com/celestiq/peerlink' },
  { slug: 'd-psgd', name: 'D-PSGD', ask: 'Can 100 computers train one AI model without a main computer?',
    line: 'Yes. The way you connect them decides how well it works.', go: 'See the study',
    stack: 'Python, PyTorch', repo: 'https://github.com/celestiq/d-psgd' },
  { slug: 'heddly', name: 'Heddly', ask: 'What if a form could ask a follow-up question?',
    line: 'Heddly interviews each person, then gives you a table.', go: 'See Heddly',
    stack: 'Python, Postgres, Next.js, Claude' },
  { slug: 'byteline', name: 'Byteline', ask: 'How do you turn a long report into a one-minute video people can trust?',
    line: 'Byteline checks each number against the report.', go: 'See Byteline',
    stack: 'Python, LangGraph, Next.js', repo: 'https://github.com/celestiq/byteline' },
  { slug: 'schemes', name: 'Scheme Finder', ask: 'Which government schemes can you apply for?',
    line: 'Describe your life in a sentence. It searches 3,148 schemes.', go: 'Find a scheme',
    stack: 'Python, LangGraph, FAISS', repo: 'https://github.com/celestiq/public-scheme-agent' },
];
export const item = (slug: string) => bench.find((b) => b.slug === slug)!;
export const after = (slug: string) => bench[(bench.findIndex((b) => b.slug === slug) + 1) % bench.length];
