#!/usr/bin/env node
import fs from 'fs';
import os from 'os';
import path from 'path';
import readline from 'readline';
import chalk from 'chalk';
import {
  createInitialState,
  processGitGoodCommand,
  getChallenges,
  type EngineState,
} from './engine.js';

const DATA_DIR = path.join(os.homedir(), '.gitgood-cli');
const SAVE_FILE = path.join(DATA_DIR, 'progress.json');

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
}

function saveState(state: EngineState): void {
  ensureDataDir();
  const serializable = {
    challengeIndex: state.challengeIndex,
    completed: Array.from(state.completedIds),
    score: state.score,
  };
  fs.writeFileSync(SAVE_FILE, JSON.stringify(serializable, null, 2), 'utf8');
}

function loadState(): EngineState | null {
  try {
    if (!fs.existsSync(SAVE_FILE)) return null;
    const raw = JSON.parse(fs.readFileSync(SAVE_FILE, 'utf8')) as {
      challengeIndex?: number;
      completed?: string[];
      score?: number;
    };
    const s = createInitialState();
    const idx = Number.isFinite(raw.challengeIndex) ? (raw.challengeIndex as number) : 0;
    s.challengeIndex = Math.max(0, Math.min(getChallenges().length - 1, idx));
    s.completedIds = new Set(Array.isArray(raw.completed) ? raw.completed : []);
    s.score = Number.isFinite(raw.score) ? (raw.score as number) : 0;
    return s;
  } catch {
    return null;
  }
}

function drawProgressBar(percent: number, width = 24): string {
  const filled = Math.round((percent / 100) * width);
  return '[' + '#'.repeat(filled) + '-'.repeat(Math.max(0, width - filled)) + `] ${percent}%`;
}

function printWelcome(state: EngineState): void {
  const ch = getChallenges()[state.challengeIndex];
  console.log(
    chalk.green('SYNOPSIS: Hack your way to mastery. Type help for actions, exit to return.')
  );
  console.log();
  console.log(chalk.yellow(`Challenge ${state.challengeIndex + 1}: ${ch.title}`));
  console.log(chalk.green(ch.description));
  if (ch.lore) console.log(chalk.dim(`Lore: ${ch.lore}`));
  console.log();
}

function printHud(state: EngineState): void {
  const total = getChallenges().length;
  const progressPct = Math.round((state.completedIds.size / total) * 100);
  const rank =
    progressPct < 10
      ? 'Script Kiddie'
      : progressPct < 30
      ? 'Terminal Tinkerer'
      : progressPct < 50
      ? 'Branch Bender'
      : progressPct < 70
      ? 'Merge Mage'
      : progressPct < 90
      ? 'Remote Ronin'
      : 'Git Ninja';
  console.log(chalk.cyan('┌ GIT GOOD HUD ┐'));
  console.log(chalk.cyan(`Progress: ${drawProgressBar(progressPct)}`));
  console.log(
    chalk.cyan(
      `Completed: ${String(state.completedIds.size).padStart(2, '0')}/${String(total).padStart(
        2,
        '0'
      )}  Rank: ${rank}`
    )
  );
  console.log(chalk.cyan(`Score: ${state.score}`));
  console.log(chalk.cyan('Tip: type hint | show | status'));
  console.log(chalk.cyan('└──────────────┘'));
}

async function main(): Promise<void> {
  if (process.argv.includes('--version') || process.argv.includes('-v')) {
    const pkgJsonPath = path.join(__dirname, '..', 'package.json');
    try {
      const raw = fs.readFileSync(pkgJsonPath, 'utf8');
      const pkg = JSON.parse(raw) as { version?: string };
      console.log(pkg.version || '0.0.0');
    } catch {
      console.log('0.0.0');
    }
    process.exit(0);
  }
  let state = loadState() ?? createInitialState();
  printWelcome(state);
  printHud(state);

  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
    prompt: chalk.green('C\\GITGOOD> '),
  });
  rl.prompt();

  rl.on('line', (line) => {
    const cmd = line.trim();
    if (!cmd) {
      rl.prompt();
      return;
    }
    const res = processGitGoodCommand(state, cmd);
    res.lines.forEach((l) => {
      const c =
        l.type === 'error'
          ? chalk.red
          : l.type === 'success'
          ? chalk.green
          : l.type === 'info'
          ? chalk.yellow
          : chalk.white;
      console.log(c(l.content));
    });
    state = res.state;
    saveState(state);
    if (res.exit) {
      rl.close();
      return;
    }
    rl.prompt();
  });

  rl.on('close', () => {
    console.log(chalk.yellow('Goodbye.'));
    process.exit(0);
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
