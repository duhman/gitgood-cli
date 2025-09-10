export type GitGoodOutputLine = { type: 'output' | 'success' | 'error' | 'info'; content: string };

export interface GitRepoState {
  initialized: boolean;
  workingFiles: Record<string, 'untracked' | 'modified' | 'clean'>;
  staged: Set<string>;
  commits: { id: string; message: string; files: string[] }[];
  branches: Record<string, string>;
  head: { type: 'branch'; name: string } | { type: 'detached'; commit: string };
  config: { [k: string]: string | undefined };
  remotes: Record<string, string>;
  upstream: Record<string, { remote: string; branch: string } | undefined>;
  pushedBranches: Set<string>;
  tags: Set<string>;
  stash: Array<{
    workingFiles: Record<string, 'untracked' | 'modified' | 'clean'>;
    staged: string[];
  }>;
}

export interface Challenge {
  id: string;
  title: string;
  description: string;
  hint?: string;
  lore?: string;
  learnedCommands?: string[];
  setup: (repo: GitRepoState) => GitRepoState;
  isComplete: (repo: GitRepoState) => boolean;
}

export interface EngineState {
  repo: GitRepoState;
  challengeIndex: number;
  completedIds: Set<string>;
  score: number;
  hintUsedForCurrent: boolean;
}

export interface ProcessResult {
  lines: GitGoodOutputLine[];
  state: EngineState;
  exit?: boolean;
}

function makeEmptyRepo(): GitRepoState {
  return {
    initialized: false,
    workingFiles: {},
    staged: new Set(),
    commits: [],
    branches: { main: '' },
    head: { type: 'branch', name: 'main' },
    config: {},
    remotes: {},
    upstream: {},
    pushedBranches: new Set(),
    tags: new Set(),
    stash: [],
  };
}

function cloneRepo(repo: GitRepoState): GitRepoState {
  return {
    initialized: repo.initialized,
    workingFiles: { ...repo.workingFiles },
    staged: new Set(Array.from(repo.staged)),
    commits: repo.commits.map((c) => ({ ...c, files: [...c.files] })),
    branches: { ...repo.branches },
    head:
      repo.head.type === 'branch'
        ? { type: 'branch', name: repo.head.name }
        : { type: 'detached', commit: repo.head.commit },
  } as GitRepoState;
}

function currentBranch(repo: GitRepoState): string | null {
  return repo.head.type === 'branch' ? repo.head.name : null;
}

function addCommit(repo: GitRepoState, message: string): string {
  const id = (repo.commits.length + 1).toString(16).padStart(7, '0');
  const files = Array.from(repo.staged);
  repo.commits.push({ id, message, files });
  repo.staged.clear();
  files.forEach((f) => (repo.workingFiles[f] = 'clean'));
  const br = currentBranch(repo);
  if (br) repo.branches[br] = id;
  if (repo.head.type === 'detached') repo.head.commit = id;
  return id;
}

function listStatus(repo: GitRepoState): string[] {
  const lines: string[] = [];
  lines.push('On branch ' + (currentBranch(repo) || '(detached)'));
  if (!repo.initialized) {
    lines.push('fatal: not a git repository (or any of the parent directories): .git');
    return lines;
  }
  const staged = Array.from(repo.staged);
  const untracked = Object.keys(repo.workingFiles).filter(
    (f) => repo.workingFiles[f] === 'untracked'
  );
  const modified = Object.keys(repo.workingFiles).filter(
    (f) => repo.workingFiles[f] === 'modified'
  );
  if (staged.length === 0 && modified.length === 0 && untracked.length === 0) {
    lines.push('nothing to commit, working tree clean');
    return lines;
  }
  if (staged.length > 0) {
    lines.push('Changes to be committed:');
    staged.forEach((f) => lines.push('  new file:   ' + f));
  }
  if (modified.length > 0) {
    lines.push('Changes not staged for commit:');
    modified.forEach((f) => lines.push('  modified:   ' + f));
  }
  if (staged.length === 0 && untracked.length > 0) {
    lines.push('Untracked files:');
    untracked.forEach((f) => lines.push('  ' + f));
  }
  return lines;
}

function tokenize(input: string): string[] {
  const s = input.trim();
  if (!s) return [];
  const tokens: string[] = [];
  let buf = '';
  let inQuotes = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
      continue;
    }
    if (!inQuotes && /\s/.test(ch)) {
      if (buf) {
        tokens.push(buf);
        buf = '';
      }
      while (i + 1 < s.length && /\s/.test(s[i + 1])) i++;
      continue;
    }
    buf += ch;
  }
  if (buf) tokens.push(buf);
  return tokens;
}

export function getChallenges(): Challenge[] {
  return [
    {
      id: 'init',
      title: 'Initialize a repository',
      description: 'Create a new Git repository in the current folder.',
      hint: 'Use: git init',
      lore: 'The neon glow hums. Your terminal awaits. Forge the first commit tomb by initializing the sanctum.',
      learnedCommands: ['git init', 'git status'],
      setup: (repo) => {
        const r = cloneRepo(repo);
        r.workingFiles['README.md'] = 'untracked';
        return r;
      },
      isComplete: (repo) => repo.initialized,
    },
    {
      id: 'stage',
      title: 'Stage changes',
      description: 'Stage README.md for commit.',
      hint: 'Try: git add README.md (or git add .)',
      lore: 'Your notes flicker in phosphor green. Prepare them for the ledger of history.',
      learnedCommands: ['git add README.md', 'git add .', 'git status'],
      setup: (repo) => {
        const r = cloneRepo(repo);
        r.initialized = true;
        r.workingFiles['README.md'] = 'modified';
        r.staged.clear();
        return r;
      },
      isComplete: (repo) => repo.staged.has('README.md'),
    },
    {
      id: 'commit',
      title: 'Commit changes',
      description: 'Create a commit with a message for staged changes.',
      hint: 'Use: git commit -m "your message"',
      lore: 'Inscribe your intent; the commit is your spell — cast with care.',
      learnedCommands: ['git commit -m "…"', 'git log'],
      setup: (repo) => {
        const r = cloneRepo(repo);
        r.initialized = true;
        r.workingFiles['README.md'] = 'modified';
        r.staged = new Set(['README.md']);
        return r;
      },
      isComplete: (repo) => repo.commits.length > 0,
    },
    {
      id: 'branch',
      title: 'Create and switch to a branch',
      description: 'Create a new branch named feature/login and switch to it.',
      hint: 'Try: git switch -c feature/login (or git checkout -b feature/login)',
      lore: 'Split the timeline — a parallel reality where new features grow.',
      learnedCommands: ['git switch -c feature/login', 'git branch'],
      setup: (repo) => {
        const r = cloneRepo(repo);
        r.initialized = true;
        return r;
      },
      isComplete: (repo) => repo.head.type === 'branch' && repo.head.name === 'feature/login',
    },
    {
      id: 'config',
      title: 'Configure your identity',
      description: 'Set your user name and email for commits.',
      hint: 'git config user.name "Your Name"; git config user.email "you@example.com"',
      lore: 'Every legend signs their work. Bind your identity to the ledger.',
      learnedCommands: ['git config user.name "…"', 'git config user.email "…"'],
      setup: (repo) => {
        const r = cloneRepo(repo);
        r.initialized = true;
        r.config = {};
        return r;
      },
      isComplete: (repo) => Boolean(repo.config['user.name'] && repo.config['user.email']),
    },
    {
      id: 'feature-commit',
      title: 'Commit on a new branch',
      description: 'Create branch feature/ui, add README.md, and commit with message.',
      hint: 'git switch -c feature/ui; git add README.md; git commit -m "Add UI scaffold"',
      lore: 'On a fresh branch, shape the interface rune and seal it with a commit.',
      learnedCommands: [
        'git switch -c feature/ui',
        'git add README.md',
        'git commit -m "Add UI scaffold"',
      ],
      setup: (repo) => {
        const r = cloneRepo(repo);
        r.initialized = true;
        r.workingFiles['README.md'] = 'modified';
        r.staged.clear();
        return r;
      },
      isComplete: (repo) =>
        repo.head.type === 'branch' && repo.head.name === 'feature/ui' && repo.commits.length > 0,
    },
    {
      id: 'merge',
      title: 'Merge feature/ui into main',
      description: 'Switch to main and merge feature/ui (fast-forward).',
      hint: 'git switch main; git merge feature/ui',
      lore: 'Unite the timelines — let the work converge into one destiny.',
      learnedCommands: ['git switch main', 'git merge feature/ui'],
      setup: (repo) => {
        const r = cloneRepo(repo);
        r.initialized = true;
        r.branches['feature/ui'] = r.branches['main'] || '';
        r.head = { type: 'branch', name: 'feature/ui' } as const;
        r.workingFiles['README.md'] = 'modified';
        r.staged = new Set(['README.md']);
        addCommit(r, 'Feature UI');
        r.head = { type: 'branch', name: 'main' } as const;
        return r;
      },
      isComplete: (repo) =>
        repo.head.type === 'branch' &&
        repo.head.name === 'main' &&
        repo.branches['main'] === repo.branches['feature/ui'],
    },
    {
      id: 'remote',
      title: 'Add a remote',
      description: 'Add a remote named origin with any URL.',
      hint: 'git remote add origin https://example.com/repo.git',
      lore: 'Connect to the upstream — a distant constellation called origin.',
      learnedCommands: ['git remote add origin <url>'],
      setup: (repo) => {
        const r = cloneRepo(repo);
        r.initialized = true;
        r.remotes = {};
        return r;
      },
      isComplete: (repo) => Boolean(repo.remotes?.['origin']),
    },
    {
      id: 'push',
      title: 'Push main to origin',
      description: 'Push main to origin with upstream tracking.',
      hint: 'git push -u origin main',
      lore: 'Transmit your changes — let the mainline echo into the void.',
      learnedCommands: ['git push -u origin main'],
      setup: (repo) => {
        const r = cloneRepo(repo);
        r.initialized = true;
        r.remotes['origin'] = 'https://example.com/repo.git';
        r.head = { type: 'branch', name: 'main' } as const;
        if (r.commits.length === 0) {
          r.workingFiles['README.md'] = 'modified';
          r.staged = new Set(['README.md']);
          addCommit(r, 'Initial');
        }
        return r;
      },
      isComplete: (repo) => repo.pushedBranches.has('main'),
    },
    {
      id: 'tag',
      title: 'Create a release tag',
      description: 'Create tag v1.0 on the current commit.',
      hint: 'git tag v1.0',
      lore: 'Mark this commit with a sigil: v1.0 — a beacon in history.',
      learnedCommands: ['git tag v1.0'],
      setup: (repo) => {
        const r = cloneRepo(repo);
        r.initialized = true;
        if (r.commits.length === 0) {
          r.workingFiles['README.md'] = 'modified';
          r.staged = new Set(['README.md']);
          addCommit(r, 'Initial');
        }
        return r;
      },
      isComplete: (repo) => repo.tags.has('v1.0'),
    },
    {
      id: 'stash',
      title: 'Stash your changes',
      description: 'Save local changes using git stash.',
      hint: 'git stash',
      lore: 'Hide your work in a hidden cache — a shadowy pocket dimension.',
      learnedCommands: ['git stash', 'git stash pop'],
      setup: (repo) => {
        const r = cloneRepo(repo);
        r.initialized = true;
        r.workingFiles['EXPERIMENT.txt'] = 'modified';
        r.stash = [];
        return r;
      },
      isComplete: (repo) => repo.stash.length > 0,
    },
  ];
}

export function createInitialState(): EngineState {
  const repo = makeEmptyRepo();
  const challenges = getChallenges();
  const first = challenges[0].setup(repo);
  return {
    repo: first,
    challengeIndex: 0,
    completedIds: new Set(),
    score: 0,
    hintUsedForCurrent: false,
  };
}

export function createStateAt(index: number, completedIds?: string[]): EngineState {
  const repo = makeEmptyRepo();
  const challenges = getChallenges();
  const i = Math.max(0, Math.min(challenges.length - 1, index | 0));
  const nextRepo = challenges[i].setup(repo);
  return {
    repo: nextRepo,
    challengeIndex: i,
    completedIds: new Set(completedIds ?? []),
    score: 0,
    hintUsedForCurrent: false,
  };
}

export function getNextActions(state: EngineState): { narrative: string; commands: string[] } {
  const ch = getChallenges()[state.challengeIndex];
  const r = state.repo;
  switch (ch.id) {
    case 'init':
      return r.initialized
        ? {
            narrative: 'The sanctum is initialized. Proceed to shape your first change.',
            commands: ['git status'],
          }
        : { narrative: 'Awaken the empty chamber into a Git repository.', commands: ['git init'] };
    case 'stage':
      return r.staged.has('README.md')
        ? {
            narrative: 'The offering is prepared. Commit it to history.',
            commands: ['git commit -m "Write a log of intent"'],
          }
        : {
            narrative: 'Prepare README.md for the ledger of history.',
            commands: ['git add README.md', 'git status'],
          };
    case 'commit':
      return r.commits.length > 0
        ? {
            narrative: 'A commit now lives in the timeline. Venture to branching.',
            commands: ['git log'],
          }
        : {
            narrative: 'Seal the changes with a commit message.',
            commands: ['git commit -m "Initial notes"'],
          };
    case 'branch':
      return r.head.type === 'branch' && r.head.name === 'feature/login'
        ? {
            narrative: 'You have diverged the timeline. Continue crafting.',
            commands: ['git status'],
          }
        : {
            narrative: 'Split a new path named feature/login and step into it.',
            commands: ['git switch -c feature/login'],
          };
    case 'feature-commit':
      return r.commits.length > 0 && r.head.type === 'branch' && r.head.name === 'feature/ui'
        ? {
            narrative: 'The feature rune has been committed. Return to the mainline.',
            commands: ['git switch main'],
          }
        : {
            narrative: 'Shape the UI rune and commit it on a fresh branch.',
            commands: [
              'git switch -c feature/ui',
              'git add README.md',
              'git commit -m "Add UI scaffold"',
            ],
          };
    case 'merge':
      if (r.head.type === 'branch' && r.head.name !== 'main') {
        return {
          narrative: 'Return to the mainline before merging fate.',
          commands: ['git switch main'],
        };
      }
      return {
        narrative: 'Unite the timelines: bring feature/ui into main.',
        commands: ['git merge feature/ui'],
      };
    case 'config':
      return r.config['user.name'] && r.config['user.email']
        ? { narrative: 'Your signature is bound. Advance.', commands: ['git status'] }
        : {
            narrative: 'Bind your identity to each commit.',
            commands: [
              'git config user.name "Your Name"',
              'git config user.email "you@example.com"',
            ],
          };
    case 'remote':
      return r.remotes['origin']
        ? {
            narrative: 'Origin constellation linked. Prepare to transmit.',
            commands: ['git push -u origin main'],
          }
        : {
            narrative: 'Link the origin constellation to this repository.',
            commands: ['git remote add origin https://example.com/repo.git'],
          };
    case 'push':
      return r.pushedBranches.has('main')
        ? {
            narrative: 'Mainline echoes across the void. Tag a beacon.',
            commands: ['git tag v1.0'],
          }
        : {
            narrative: 'Transmit main to origin and mark upstream.',
            commands: ['git push -u origin main'],
          };
    case 'tag':
      return r.tags.has('v1.0')
        ? {
            narrative: 'The beacon shines. Consider stashing experiments.',
            commands: ['git stash'],
          }
        : { narrative: 'Create a v1.0 beacon on the current commit.', commands: ['git tag v1.0'] };
    case 'stash':
      return r.stash.length > 0
        ? {
            narrative: 'Your experiments slumber safely in the stash.',
            commands: ['git stash pop'],
          }
        : {
            narrative: 'Hide your work temporarily; the shadows will keep it.',
            commands: ['git stash'],
          };
    default:
      return { narrative: 'Advance the story.', commands: ['git status'] };
  }
}

export function processGitGoodCommand(state: EngineState, input: string): ProcessResult {
  const trimmed = input.trim();
  const lines: GitGoodOutputLine[] = [];
  if (!trimmed) return { lines, state };

  if (/^(exit|quit)$/i.test(trimmed)) {
    return { lines: [{ type: 'info', content: 'Exiting Git Good.' }], state, exit: true };
  }
  if (/^help$/i.test(trimmed)) {
    lines.push({
      type: 'info',
      content: 'Commands: git … | help | hint | next | reset | status | show | exit',
    });
    return { lines, state };
  }
  if (/^show$/i.test(trimmed)) {
    const ch = getChallenges()[state.challengeIndex];
    lines.push({ type: 'info', content: `${ch.title}` });
    lines.push({ type: 'output', content: ch.description });
    return { lines, state };
  }
  if (/^hint$/i.test(trimmed)) {
    const ch = getChallenges()[state.challengeIndex];
    const deduction = 5;
    const newScore = Math.max(0, (state.score ?? 0) - deduction);
    const cmds = (ch.learnedCommands || []).filter(Boolean);
    if (cmds.length > 0) {
      cmds.forEach((cmd) => lines.push({ type: 'output', content: `- ${cmd}` }));
    } else if (ch.hint) {
      lines.push({ type: 'output', content: ch.hint.replace(/^\s*(Use:|Try:)\s*/i, '') });
    } else {
      lines.push({ type: 'output', content: 'No hint available.' });
    }
    lines.push({ type: 'info', content: `Hint used (-${deduction} points).` });
    return { lines, state: { ...state, score: newScore, hintUsedForCurrent: true } };
  }
  if (/^next$/i.test(trimmed)) {
    const nextIdx = Math.min(state.challengeIndex + 1, getChallenges().length - 1);
    const next = getChallenges()[nextIdx];
    const repo = next.setup(state.repo);
    const newState: EngineState = {
      ...state,
      repo,
      challengeIndex: nextIdx,
      hintUsedForCurrent: false,
    };
    lines.push({ type: 'info', content: `Skipped. New challenge: ${next.title}` });
    lines.push({ type: 'output', content: next.description });
    return { lines, state: newState };
  }
  if (/^reset$/i.test(trimmed)) {
    const ch = getChallenges()[state.challengeIndex];
    const repo = ch.setup(state.repo);
    const newState: EngineState = { ...state, repo, hintUsedForCurrent: false };
    lines.push({ type: 'info', content: `Challenge reset: ${ch.title}` });
    return { lines, state: newState };
  }
  if (/^status$/i.test(trimmed)) {
    listStatus(state.repo).forEach((l) => lines.push({ type: 'output', content: l }));
    return { lines, state };
  }

  if (!/^git\b/i.test(trimmed)) {
    lines.push({ type: 'error', content: 'Unknown command. Type help for options.' });
    return { lines, state };
  }

  const tokens = tokenize(trimmed);
  const cmd = (tokens[1] || '').toLowerCase();
  const args = tokens.slice(2);
  const repo = cloneRepo(state.repo);

  switch (cmd) {
    case 'init': {
      repo.initialized = true;
      lines.push({
        type: 'output',
        content: 'Initialized empty Git repository in C:/PROJECT/.git/',
      });
      break;
    }
    case 'config': {
      const key = args[0];
      const val = args.slice(1).join(' ').replace(/^"|"$/g, '');
      if (!key || !val) {
        lines.push({ type: 'error', content: 'usage: git config key value' });
        break;
      }
      repo.config[key as keyof typeof repo.config] = val;
      lines.push({ type: 'output', content: '' });
      break;
    }
    case 'status': {
      listStatus(repo).forEach((l) => lines.push({ type: 'output', content: l }));
      break;
    }
    case 'add': {
      if (args.length === 0) {
        lines.push({ type: 'error', content: 'fatal: pathspec is required' });
        break;
      }
      const spec = args[0];
      if (spec === '.' || spec === '-A' || spec === '--ALL') {
        Object.keys(repo.workingFiles).forEach((f) => {
          if (repo.workingFiles[f] !== 'clean') repo.staged.add(f);
        });
        lines.push({ type: 'output', content: 'Added changes to staging area.' });
      } else if (repo.workingFiles[spec]) {
        repo.staged.add(spec);
        lines.push({ type: 'output', content: `Added ${spec}` });
      } else {
        lines.push({ type: 'error', content: `fatal: pathspec '${spec}' did not match any files` });
      }
      break;
    }
    case 'commit': {
      const mIdx = args.findIndex((a) => a === '-m' || a === '--message');
      if (mIdx === -1 || mIdx === args.length - 1) {
        lines.push({ type: 'error', content: 'error: commit message required (-m "...")' });
        break;
      }
      if (repo.staged.size === 0) {
        lines.push({ type: 'error', content: 'nothing to commit' });
        break;
      }
      const message = args
        .slice(mIdx + 1)
        .join(' ')
        .replace(/^"|"$/g, '');
      const id = addCommit(repo, message);
      lines.push({ type: 'output', content: `[${currentBranch(repo)} ${id}] ${message}` });
      break;
    }
    case 'log': {
      if (repo.commits.length === 0) {
        lines.push({
          type: 'output',
          content: 'fatal: your current branch does not have any commits yet',
        });
      } else {
        [...repo.commits]
          .reverse()
          .forEach((c) =>
            lines.push({ type: 'output', content: `commit ${c.id}\n    ${c.message}` })
          );
      }
      break;
    }
    case 'diff': {
      const modified = Object.keys(repo.workingFiles).filter(
        (f) => repo.workingFiles[f] === 'modified'
      );
      if (modified.length === 0) {
        lines.push({
          type: 'output',
          content: 'no changes added to commit (use "git add" and/or "git commit -a")',
        });
      } else {
        modified.forEach((f) => {
          lines.push({ type: 'output', content: `diff --git a/${f} b/${f}` });
          lines.push({ type: 'output', content: `+ /* changes in ${f} */` });
        });
      }
      break;
    }
    case 'branch': {
      if (args.length === 0) {
        const cur = currentBranch(repo);
        Object.keys(repo.branches).forEach((b) =>
          lines.push({ type: 'output', content: `${b === cur ? '* ' : '  '}${b}` })
        );
        break;
      }
      const name = args[0];
      repo.branches[name] = repo.branches[currentBranch(repo) || 'main'] || '';
      lines.push({ type: 'output', content: `Created branch ${name}` });
      break;
    }
    case 'checkout':
    case 'switch': {
      if (args.length === 0) {
        lines.push({ type: 'error', content: `usage: git ${cmd} <branch>` });
        break;
      }
      if (args[0] === '-b' || args[0] === '-c' || args[0] === '--create' || args[0] === '-C') {
        const name = args[1];
        if (!name) {
          lines.push({ type: 'error', content: `usage: git ${cmd} -b <name>` });
          break;
        }
        repo.branches[name] = repo.branches[currentBranch(repo) || 'main'] || '';
        repo.head = { type: 'branch', name } as const;
        lines.push({ type: 'output', content: `Switched to a new branch '${name}'` });
        break;
      }
      if (args[0] === '-c') {
        const name = args[1];
        if (!name) {
          lines.push({ type: 'error', content: `usage: git switch -c <name>` });
          break;
        }
        repo.branches[name] = repo.branches[currentBranch(repo) || 'main'] || '';
        repo.head = { type: 'branch', name } as const;
        lines.push({ type: 'output', content: `Switched to a new branch '${name}'` });
        break;
      }
      const name = args[0];
      if (!repo.branches[name]) {
        lines.push({
          type: 'error',
          content: `error: pathspec '${name}' did not match any file(s) known to git`,
        });
        break;
      }
      repo.head = { type: 'branch', name } as const;
      lines.push({ type: 'output', content: `Switched to branch '${name}'` });
      break;
    }
    case 'merge': {
      const name = args[0];
      if (!name) {
        lines.push({ type: 'error', content: 'usage: git merge <branch>' });
        break;
      }
      if (!repo.branches[name]) {
        lines.push({ type: 'error', content: `fatal: '${name}' - not a valid branch` });
        break;
      }
      const cur = currentBranch(repo) || 'main';
      repo.branches[cur] = repo.branches[name];
      lines.push({ type: 'output', content: `Fast-forward ${cur} -> ${name}` });
      break;
    }
    case 'remote': {
      if (args[0] === 'add' && args[1] && args[2]) {
        const name = args[1];
        const url = args[2];
        repo.remotes[name] = url;
        lines.push({ type: 'output', content: '' });
      } else {
        lines.push({ type: 'error', content: 'usage: git remote add <name> <url>' });
      }
      break;
    }
    case 'push': {
      const hasU = args.includes('-u') || args.includes('--set-upstream');
      const filtered = args.filter((a) => a !== '-u' && a !== '--set-upstream');
      const remote = filtered[0];
      const branch = filtered[1] || currentBranch(repo) || 'main';
      if (!remote || !repo.remotes[remote]) {
        lines.push({
          type: 'error',
          content: `fatal: '${remote || ''}' does not appear to be a git repository`,
        });
        break;
      }
      repo.pushedBranches.add(branch);
      if (hasU) repo.upstream[branch] = { remote, branch };
      lines.push({ type: 'output', content: `To ${repo.remotes[remote]}` });
      lines.push({ type: 'output', content: ` * [new branch]      ${branch} -> ${branch}` });
      break;
    }
    case 'tag': {
      const name = args[0];
      if (!name) {
        lines.push({ type: 'error', content: 'usage: git tag <name>' });
        break;
      }
      repo.tags.add(name);
      lines.push({ type: 'output', content: '' });
      break;
    }
    case 'stash': {
      const sub = args[0] || '';
      if (sub.toLowerCase() === 'pop') {
        const last = repo.stash.pop();
        if (!last) {
          lines.push({ type: 'error', content: 'No stash entries found.' });
        } else {
          Object.assign(repo.workingFiles, last.workingFiles);
          last.staged.forEach((f) => repo.staged.add(f));
          lines.push({ type: 'output', content: 'Applied and dropped stash.' });
        }
      } else {
        const snapshot = {
          workingFiles: Object.fromEntries(
            Object.entries(repo.workingFiles).filter(([_, s]) => s !== 'clean')
          ) as Record<string, 'untracked' | 'modified' | 'clean'>,
          staged: Array.from(repo.staged),
        };
        repo.stash.push(snapshot);
        Object.keys(repo.workingFiles).forEach((f) => {
          if (repo.workingFiles[f] !== 'clean') repo.workingFiles[f] = 'clean';
        });
        repo.staged.clear();
        lines.push({
          type: 'output',
          content: 'Saved working directory and index state WIP on main',
        });
      }
      break;
    }
    default: {
      lines.push({ type: 'error', content: `Command not supported in Git Good: git ${cmd}` });
      break;
    }
  }

  const challenges = getChallenges();
  const ch = challenges[state.challengeIndex];
  let newState: EngineState = { ...state, repo };
  if (ch.isComplete(repo)) {
    lines.push({ type: 'success', content: `✔ Completed: ${ch.title}` });
    lines.push({ type: 'output', content: '' });
    const completed = new Set(state.completedIds);
    completed.add(ch.id);
    const reward = 10;
    const newScore = (state.score ?? 0) + reward;
    lines.push({ type: 'info', content: `+${reward} points for completing the challenge.` });
    const nextIdx = Math.min(state.challengeIndex + 1, challenges.length - 1);
    if (nextIdx !== state.challengeIndex) {
      const next = challenges[nextIdx];
      const nextRepo = next.setup(repo);
      newState = {
        ...newState,
        repo: nextRepo,
        challengeIndex: nextIdx,
        completedIds: completed,
        score: newScore,
        hintUsedForCurrent: false,
      };
      lines.push({ type: 'info', content: `Next: ${next.title}` });
      lines.push({ type: 'output', content: next.description });
    } else {
      newState = {
        ...newState,
        completedIds: completed,
        score: newScore,
        hintUsedForCurrent: false,
      };
    }
  }

  return { lines, state: newState };
}
