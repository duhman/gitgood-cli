# GitGood CLI

Interactive Git learning experience for your terminal. This is a standalone CLI reusing the core logic from the Web DOS Emulator's Git Good game, with a terminal UI and no image/asset generation.

## Install (local)

```bash
# From project root
cd cli/gitgood-cli
bun install || npm install
bun run build || npm run build
node dist/index.js
```

## Build native executables (optional)

```bash
# Produces binaries in ./build for macOS (x64/arm64) and Linux x64
bun run pkg || npm run pkg
```

## Homebrew (template)

See `Formula/gitgood.rb` for a template formula.

### Automated release helper

```bash
cd cli/gitgood-cli
npm run build
# Build tarballs + checksums and print a ready formula (replace repo and version)
npm run release -- --version 0.1.0 --repo yourusername/gitgood-cli
```

This generates tarballs under `release/`:

- `gitgood-cli-v0.1.0-macos-x64.tar.gz`
- `gitgood-cli-v0.1.0-macos-arm64.tar.gz`
- `gitgood-cli-v0.1.0-linux-x64.tar.gz`

It also prints a complete, per-arch Homebrew formula you can paste into your tap.

### Create your tap and publish

```bash
# 1) Create the tap repo
gh repo create yourusername/homebrew-gitgood --public
git clone https://github.com/yourusername/homebrew-gitgood.git
cd homebrew-gitgood
mkdir -p Formula

# 2) Paste the generated formula into Formula/gitgood.rb
$EDITOR Formula/gitgood.rb

# 3) Commit and push
git add Formula/gitgood.rb
git commit -m "feat: add gitgood formula v0.1.0"
git push origin main

# 4) Create a GitHub Release on your main CLI repo and upload the tarballs from release/
#    Tag should match v0.1.0 to align with the generated URLs

# 5) Users can install:
brew tap yourusername/gitgood
brew install gitgood
```

## Notes

- No network/image generation is included.
- Progress persists to `~/.gitgood-cli/progress.json`.
- The CLI supports the same commands as the in-browser version: `help`, `hint`, `show`, `status`, `next`, `reset`, and `git ...`.
