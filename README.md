# My Dotfiles

<div align="center">
  <img alt="Logo" src="https://github.com/Fadyio/Fadyio.com/blob/main/public/static/logo.svg" height="200"/>
</div>

<p align="center">
  <a href="https://github.com/Fadyio/dotfiles/stargazers">
    <img
      alt="Stargazers"
      src="https://img.shields.io/github/stars/Fadyio/dotfiles?style=for-the-badge&logo=starship&color=c678dd&logoColor=d9e0ee&labelColor=282a36"
    />
  </a>
  <a href="https://github.com/Fadyio/dotfiles/issues">
    <img
      alt="Issues"
      src="https://img.shields.io/github/issues/Fadyio/dotfiles?style=for-the-badge&logo=gitbook&color=f0c062&logoColor=d9e0ee&labelColor=282a36"
    />
  </a>
  <a href="https://github.com/Fadyio/dotfiles/contributors">
    <img
      alt="Contributors"
      src="https://img.shields.io/github/contributors/Fadyio/dotfiles?style=for-the-badge&logo=opensourceinitiative&color=abcf84&logoColor=d9e0ee&labelColor=282a36"
    />
  </a>
    <a href="https://github.com/Fadyio/dotfiles">
    <img src="https://img.shields.io/github/repo-size/Fadyio/dotfiles?color=%23DDB6F2&label=SIZE&logo=codesandbox&style=for-the-badge&logoColor=D9E0EE&labelColor=302D41" alt="Repo Size">
  </a>

  <img src="https://img.shields.io/github/last-commit/Fadyio/dotfiles?&style=for-the-badge&color=C9CBFF&logoColor=D9E0EE&labelColor=302D41" alt="Last Commit">
</p>

## Table of Contents

- [Screenshots](#screenshots)
- [Details](#details)
- [How to Use](#how-to-use)
- [Contributing](#contributing)

## Screenshots

![Arch](Assets/Arch1.png)
![Arch](Assets/Arch2.png)

## Details

**OS**: [Arch Linux](https://archlinux.org) And [macOS](https://www.apple.com/macos/)

**Bar (Linux)**: [i3status-rust](https://github.com/greshake/i3status-rust)

**Notifications (Linux)**: [dunst](https://github.com/dunst-project/dunst)

**Wallpaper Loader (Linux)**: [Feh](https://feh.finalrewind.org)

**Terminal**: [Rex](https://rex.superlogical.dev)

**Editors**: Neovim (LazyVim) and [Zed](https://zed.dev)

**Prompt**: [oh-my-posh](https://ohmyposh.dev) with [eza](https://github.com/eza-community/eza), [zoxide](https://github.com/ajeetdsouza/zoxide), [Atuin](https://atuin.sh), and [television](https://github.com/alexpasmantier/television)

**Font**: [Nerd Font](https://www.nerdfonts.com/)

**Theme and Wallpaper**: [catppuccin](https://github.com/catppuccin/catppuccin)

Dependencies worth installing first (Homebrew names on macOS): `stow zsh tmux git neovim ghostty oh-my-posh eza zoxide atuin television yazi delta yt-dlp`.

I use [GNU Stow](https://www.gnu.org/software/stow/) to manage my dotfiles. It includes my `zsh`, `tmux`, `git`, `ghostty`, `zed`, `karabiner`, ... config files. Linux-only configs (i3, dunst, picom, keyd) are stowed harmlessly on macOS; delete those symlinks if they bother you.

### Notes

- **Neovim** is a LazyVim config tracked in `.config/nvim` (based on the LazyVim starter).
- **Git signing key** is machine-local: create `~/.config/git/config.local` (gitignored) containing a `[user]` section with `signingkey = <your key id>`; the tracked config includes it if present. Commit and tag signing are on, so commits fail on a new machine until this file exists.
- **Git filter**: `.gitattributes` runs `.pi/agent/settings.json` through the `pi-settings` filter, defined in `.config/git/config`, to strip Pi's version stamps. It only takes effect after stowing, and needs `jq`.
- **Pi** keeps its agent dir at `~/.pi` (a symlink into this repo, linked by hand after stowing). Only hand-written config under `.pi/agent/` is tracked: `settings.json`, `keybindings.json`, `AGENTS.md`, `web-search.json`, `pi-fff.json`, `extensions/pi-lens.json`, `extensions/omp/`, `extensions/pi-harness/settings.json`, `themes/`, `prompts/` and `agents/`; sessions, models, packages, the managed install, credentials and generated `extensions/magpie.ts` are gitignored. Install Pi with `curl -fsSL https://pi.dev/install.sh | sh`, then copy `auth.json` and `models.json` into `~/.pi/agent/` (mode 600). Pi installs the packages listed in `settings.json` on first start. `~/.zshenv` exports `PI_CODING_AGENT_DIR` as the real dotfiles path. After a Pi update, bump the pinned `1.11.0` paths in `.pi/agent/extensions/omp/tsconfig.json` and its test files.
- **Zsh plugins** are cloned into `~/.zplugins` on first shell start, pinned to commits in `.zshrc` (`ZPLUG_PINS`). Bumping a pin checks the new commit out on the next shell start.
- **Yazi** flavors are pinned in `.config/yazi/package.toml`; run `ya pkg install` after stowing.

## How to Use

These instructions assume you have Git and GNU Stow installed.

1. **Clone the repository:**

   ```bash
   git clone https://github.com/Fadyio/dotfiles.git ~/.dotfiles
   ```

2. **Navigate to the cloned directory:**

   ```bash
   cd ~/.dotfiles
   ```

3. **Install using Stow:**

   ```bash
   stow -n -v .   # dry run first
   stow .
   ```

   This symlinks everything not listed in `.stow-local-ignore` (README, LICENSE, Assets, …) into your home directory. `.stowrc` sets `--no-folding` and `--target=~`, so directories in `~` stay real and only files are linked; apps' runtime files then land in `~`, not in the repo. Remove with `stow -D .`. The repo stows as a single package.

4. **Link what Stow skips:**

   ```bash
   ln -s .dotfiles/.pi ~/.pi
   ln -s ../.dotfiles/.config/karabiner ~/.config/karabiner
   ```

   Pi needs its agent dir reachable as one real path, and Karabiner replaces a symlinked `karabiner.json` on save, so both are linked as directories.

## License

<p align="center"><a href="https://github.com/Fadyio/dotfiles/blob/main/LICENSE.md"><img src="https://img.shields.io/static/v1.svg?style=for-the-badge&label=License&message=MIT&logoColor=d9e0ee&colorA=363a4f&colorB=b7bdf8"/></a></p>

Copyright (c) 2026 [@Fadyio.com](https://fadyio.com)

