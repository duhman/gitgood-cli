#!/usr/bin/env node
import fs from 'fs';
import path from 'path';
import os from 'os';
import crypto from 'crypto';
import { spawnSync } from 'child_process';

interface ReleaseArgs {
  version: string;
  repo: string; // github org/repo for releases, e.g. yourusername/gitgood-cli
  skipPkg: boolean;
}

function parseArgs(argv: string[]): ReleaseArgs {
  let version = '';
  let repo = '';
  let skipPkg = false;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--version' && argv[i + 1]) {
      version = argv[++i];
    } else if (a === '--repo' && argv[i + 1]) {
      repo = argv[++i];
    } else if (a === '--skip-pkg') {
      skipPkg = true;
    }
  }
  if (!version) {
    console.error('Error: --version X.Y.Z is required');
    process.exit(1);
  }
  if (!repo) {
    console.error('Error: --repo yourusername/gitgood-cli is required');
    process.exit(1);
  }
  return { version, repo, skipPkg };
}

function ensureDir(dir: string): void {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

function sha256File(filePath: string): string {
  const hash = crypto.createHash('sha256');
  const data = fs.readFileSync(filePath);
  hash.update(data);
  return hash.digest('hex');
}

function run(cmd: string, args: string[], cwd: string): void {
  const res = spawnSync(cmd, args, { stdio: 'inherit', cwd, env: process.env });
  if (res.status !== 0) {
    console.error(`Command failed: ${cmd} ${args.join(' ')}`);
    process.exit(res.status || 1);
  }
}

function fileExists(p: string): boolean {
  try {
    fs.accessSync(p, fs.constants.R_OK);
    return true;
  } catch {
    return false;
  }
}

function main(): void {
  const { version, repo, skipPkg } = parseArgs(process.argv.slice(2));
  const ROOT = process.cwd();
  const DIST = path.join(ROOT, 'dist');
  const BUILD = path.join(ROOT, 'build');
  const RELEASE = path.join(ROOT, 'release');
  ensureDir(BUILD);
  ensureDir(RELEASE);

  // Ensure built JS exists
  if (!fileExists(path.join(DIST, 'index.js'))) {
    console.log('dist/index.js not found. Running build...');
    run('npm', ['run', 'build'], ROOT);
  }

  // Try to build binaries with pkg
  const targets = [
    { key: 'macos-x64', target: 'node18-macos-x64' },
    { key: 'macos-arm64', target: 'node18-macos-arm64' },
    { key: 'linux-x64', target: 'node18-linux-x64' },
  ];

  if (!skipPkg) {
    const which = spawnSync('which', ['pkg']);
    if (which.status !== 0) {
      console.warn('pkg not found. Skipping binary builds. Install with: npm i -g pkg');
    } else {
      console.log('Building standalone binaries with pkg...');
      const r = spawnSync(
        'pkg',
        [
          '--compress',
          'Brotli',
          '--public',
          '--targets',
          targets.map((t) => t.target).join(','),
          '--out-path',
          'build',
          'dist/index.js',
        ],
        { stdio: 'inherit', cwd: ROOT, env: process.env }
      );
      if (r.status !== 0) {
        console.warn('pkg build failed; continuing with Node wrapper shims');
      }
    }
  }

  // Normalize binary names
  const produced: { key: string; binaryPath: string }[] = [];
  for (const t of targets) {
    // pkg tends to name output after the input file (index) with target suffix
    const candidates = [
      path.join(BUILD, `index-${t.target}`),
      path.join(BUILD, `dist-index-${t.target}`),
      path.join(BUILD, `gitgood-${t.key}`),
      path.join(BUILD, `gitgood-${t.target}`),
    ];
    let found = candidates.find(fileExists);
    if (!found) {
      // If pkg didn’t run, fallback to Node runner wrapper
      const fallback = path.join(BUILD, `gitgood-${t.key}`);
      const wrapper = `#!/usr/bin/env bash
DIR="$(cd "$(dirname "$0")" && pwd)"
node "$DIR/../dist/index.js" "$@"
`;
      fs.writeFileSync(fallback, wrapper, { encoding: 'utf8' });
      fs.chmodSync(fallback, 0o755);
      found = fallback;
    }
    const renamed = path.join(BUILD, `gitgood-${t.key}`);
    if (found !== renamed) {
      try {
        fs.renameSync(found, renamed);
      } catch {
        /* ignore */
      }
    }
    // Ensure executable
    try {
      fs.chmodSync(renamed, 0o755);
    } catch {
      /* ignore */
    }
    produced.push({ key: t.key, binaryPath: renamed });
  }

  // Create per-arch tarballs containing a single 'gitgood' binary
  const archives: { key: string; tarPath: string; sha256: string }[] = [];
  for (const p of produced) {
    const stageDir = fs.mkdtempSync(path.join(os.tmpdir(), `gitgood-${p.key}-`));
    const binName = 'gitgood';
    const stagedBin = path.join(stageDir, binName);
    fs.copyFileSync(p.binaryPath, stagedBin);
    try {
      fs.chmodSync(stagedBin, 0o755);
    } catch {
      /* ignore */
    }
    const tarName = `gitgood-cli-v${version}-${p.key}.tar.gz`;
    const tarPath = path.join(RELEASE, tarName);
    // Use system tar
    run('tar', ['-czf', tarPath, '-C', stageDir, binName], ROOT);
    const sum = sha256File(tarPath);
    archives.push({ key: p.key, tarPath, sha256: sum });
  }

  // Output a Homebrew formula template with per-platform URLs and checksums
  const murl = (key: string) =>
    `https://github.com/${repo}/releases/download/v${version}/gitgood-cli-v${version}-${key}.tar.gz`;

  const macX64 = archives.find((a) => a.key === 'macos-x64');
  const macArm = archives.find((a) => a.key === 'macos-arm64');
  const linuxX64 = archives.find((a) => a.key === 'linux-x64');

  console.log('\n\n==== Homebrew Formula (copy-paste into your tap: Formula/gitgood.rb) ====');
  console.log(`class Gitgood < Formula
  desc "Interactive Git learning experience for the terminal"
  homepage "https://github.com/${repo}"
  license "MIT"

  on_macos do
    on_intel do
      url "${murl('macos-x64')}"
      sha256 "${macX64?.sha256 || ''}"
    end
    on_arm do
      url "${murl('macos-arm64')}"
      sha256 "${macArm?.sha256 || ''}"
    end
  end

  on_linux do
    on_intel do
      url "${murl('linux-x64')}"
      sha256 "${linuxX64?.sha256 || ''}"
    end
  end

  def install
    bin.install "gitgood"
  end

  test do
    system "#{bin}/gitgood", "--version"
  end
end`);

  console.log('\nArtifacts written to:', RELEASE);
  for (const a of archives) {
    console.log(`- ${path.basename(a.tarPath)}  sha256=${a.sha256}`);
  }
}

main();
