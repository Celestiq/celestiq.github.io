/** One source for the résumé page, the structured data and the text files that AI tools read.
 *  Every fact here comes from Aayush's CVs or the project repos. */
export const summary =
  'I build AI agents, connected devices and the software around them. I take a project from the first idea to a working product, alone or in a small team.';

export const jobs = [
  { role: 'AI Research Analyst', org: 'Turing', from: '2025-09', to: '', when: 'Sep 2025 to present', points: [
    'I design tests for new browser and reasoning agents. The tests cover task completion, tool use, reasoning and recovery from errors.',
    'I sort agent failures into types and check the scores with human reviewers.',
    'I built quality checks for a pool of more than 120 contributors, so that scores stay consistent.' ] },
  { role: 'AI Consultant', org: 'SiriusAI', from: '2024-07', to: '2025-04', when: 'Jul 2024 to Apr 2025', points: [
    'I built an AI pipeline that reads and checks invoices for banking and finance clients. It used Llama 3, RAG and FAISS. It cut the checking time by 90%.',
    'I led a team of 3 that built a platform for company sustainability (ESG) data. It covered more than 400 reports and 10,000 data points.',
    'I ran AI models on local servers with Docker, and built the back end with Django and PostgreSQL.' ] },
  { role: 'Team Lead, Mars Rover, and Secretary, Robotics Club', org: 'IIT Guwahati', from: '2022-05', to: '2023-04', when: 'May 2022 to Apr 2023', points: [
    'I led the team of more than 60 people that built the Yuvaan Mars rover. We reached the finals of the International Rover Challenge.',
    'I designed, built and tested the robot arm of the rover.',
    'I ran a club of more than 100 members and 6 technical teams. I started its corporate team and raised 2,00,000 rupees from sponsors.' ] },
];

export const projects = [
  { slug: 'tethys', name: 'Tethys', kind: 'Platform for AI control of devices', stack: ['C', 'ESP-IDF', 'ESP32', 'Python', 'MQTT', 'TLS', 'MCP'],
    text: 'Tethys lets AI agents control ESP32 devices with human approval. It includes device firmware, a server, a command-line tool and an MCP server. It has signed updates with automatic rollback, a tamper-evident log and 789 automated tests. It runs on two boards.' },
  { slug: 'peerlink', name: 'PeerLink', kind: 'Peer-to-peer networking library', stack: ['C', 'Go', 'ESP-IDF', 'FreeRTOS', 'ICE', 'STUN', 'TURN'],
    text: 'PeerLink connects two ESP32 devices on different networks through their routers, with a relay as a fallback. It has a custom binary protocol in C and Go, and Ed25519 device identity. A simulator runs the device code on a laptop. Version 0.1 works end to end in simulation.' },
  { slug: 'd-psgd', name: 'D-PSGD study', kind: 'Machine learning research', stack: ['Python', 'PyTorch', 'NumPy', 'scikit-learn'],
    text: 'A reproduction and extension of decentralized SGD on 100 nodes with different data. The ring network had the lowest training loss and the worst test accuracy. I gave each node new neighbours in each round. Over 15 runs, accuracy rose from 68.0% to 70.6%, with the same number of connections.' },
  { slug: 'heddly', name: 'Heddly', kind: 'AI interview product', stack: ['Python', 'FastAPI', 'PostgreSQL', 'Next.js', 'TypeScript', 'Claude', 'Google Cloud Run'],
    text: 'Heddly interviews people in a chat and returns a table. Each answer links to a quote from the person. Ordinary code controls the time, the follow-up questions and the end of the chat. Five simulated people test each prompt change.' },
  { slug: 'byteline', name: 'Byteline', kind: 'Multi-agent video pipeline', stack: ['Python', 'LangGraph', 'FastAPI', 'Docker', 'MoviePy', 'Next.js'],
    text: 'Byteline turns a research article and a one-minute recording into a short video with charts and captions. It checks cited numbers and quotes against the article. In 16 test runs it took 2 to 5 minutes and cost less than one dollar per video.' },
  { slug: 'schemes', name: 'Scheme Finder (Public Scheme Agent)', kind: 'AI search agent', stack: ['Python', 'LangGraph', 'FAISS', 'OpenAI', 'SQLite'],
    text: 'An AI agent that searches 3,148 Indian government schemes, asks for missing facts, and answers in common words.' },
];

export const other = [
  'mySaras: a learning platform that writes books of more than 60 pages in about 3 minutes. FastAPI, Supabase, payments with PayPal and Cashfree, hosted on Google Cloud and Vercel.',
  'Marjanator: a boat that collects rubbish from the Brahmaputra river (student team).',
  'A belt that guides blind people with small vibrations.',
];
export const education = [
  { what: 'B.Tech. in Mechanical Engineering', org: 'Indian Institute of Technology Guwahati', when: 'Nov 2020 to May 2024' },
  { what: 'Graduate Certificate in Public Policy (Technology and Policy)', org: 'Takshashila Institution', when: 'Jan 2026 to Apr 2026' },
];
export const skills = [
  { group: 'Languages', list: ['Python', 'C', 'C++', 'Go', 'TypeScript', 'JavaScript', 'SQL'] },
  { group: 'AI', list: ['AI agents', 'Agent evaluation', 'LangGraph', 'LangChain', 'RAG', 'FAISS', 'MCP', 'PyTorch', 'TensorFlow', 'scikit-learn', 'Hugging Face'] },
  { group: 'Back end', list: ['FastAPI', 'Django', 'PostgreSQL', 'Supabase', 'REST APIs', 'Docker', 'Google Cloud'] },
  { group: 'Devices', list: ['ESP32', 'ESP-IDF', 'FreeRTOS', 'MQTT', 'TLS', 'Robot arm design'] },
];
