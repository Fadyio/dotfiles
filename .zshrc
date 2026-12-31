# ── Prompt ────────────────────────────────────────────────────────────
# oh-my-posh init is slow to fork (~13ms) and emits a fresh UUID per run, so
# its output cannot be cached verbatim like _zcache's. Instead, regenerate
# only when the binary or config is newer: capture the secondary-prompt
# assignment, the POSH_MULTILINE_KEEPPROMPT value and the path of omp's own
# generated script from one real init run. Per shell we then just mint a
# session id from builtin expansions (no fork) and source omp's script.
# If the dispatcher's shape ever stops matching, the cache records a
# fallback marker and we eval the real init as before.
_omp_cached_init() {
  local bin=${${:-=oh-my-posh}:A} cfg=$HOME/.ohmyposh.json
  # Separate local: within one local statement later expansions don't see
  # earlier assignments (same reason _zcache splits bin/dir from file).
  local dir=${XDG_CACHE_HOME:-$HOME/.cache}/zsh
  local file=$dir/oh-my-posh-init.zsh
  local l1= l2= l3= l4= script= secondary= multiline=
  if [[ -r $file ]]; then
    { IFS= read -r l1; IFS= read -r l2; IFS= read -r l3; IFS= read -r l4; } <$file
  fi
  script=${l2#\# script:}
  if [[ $l1 != "# $bin" || $bin -nt $file || $cfg -nt $file || ! -r $script ]]; then
    mkdir -p $dir
    chmod 700 $dir 2>/dev/null || true
    local disp=$(oh-my-posh init zsh --config $cfg)
    script=${disp##*source }
    script=${script#\$\'}
    script=${script%\'}
    multiline=${disp##*POSH_MULTILINE_KEEPPROMPT=}
    multiline=${multiline%%;*}
    if [[ $disp != *"source $'"*"'" || $script == $disp || -z $multiline ]]; then
      { print -r -- "# $bin"; print -r -- '# fallback:1' } >$file.$$ && mv -f $file.$$ $file && chmod 600 $file
      return 1
    fi
    secondary=$(oh-my-posh print secondary --shell=zsh --eval)
    {
      print -r -- "# $bin"
      print -r -- "# script:$script"
      print -r -- "# secondary:$secondary"
      print -r -- "# multiline:$multiline"
    } >$file.$$ && mv -f $file.$$ $file && chmod 600 $file
    l3="# secondary:$secondary"
    l4="# multiline:$multiline"
  fi
  [[ $l2 == '# fallback:1' ]] && return 1
  secondary=${l3#\# secondary:}
  multiline=${l4#\# multiline:}
  [[ -n $script && -n $secondary && -n $multiline && -r $script ]] || return 1
  zmodload zsh/datetime 2>/dev/null
  local t=${EPOCHREALTIME//[^0-9]}
  export POSH_SESSION_ID="${t[1,8]}-${t[9,12]}-4${t[13,16]}-${$}-${RANDOM}${RANDOM}"
  export POSH_CONFIG=$cfg
  eval "$secondary"
  POSH_MULTILINE_KEEPPROMPT=$multiline
  source $script
}
if [[ "$TERM_PROGRAM" != "Apple_Terminal" ]] && [[ -n "${commands[oh-my-posh]:-}" ]]; then
  _omp_cached_init || eval "$(oh-my-posh init zsh --config ~/.ohmyposh.json)"
fi

# ── Environment ───────────────────────────────────────────────────────
export EDITOR="nvim"
export VISUAL="nvim"
export LANG="en_US.UTF-8"
export LC_ALL="en_US.UTF-8"
[[ -n $TTY ]] && export GPG_TTY=$TTY
export GREP_COLORS="ms=01;31:mc=01;36:sl=:cx=:fn=01;35:ln=01;32:bn=01;32:se=01;33"
export MANPAGER="nvim +Man!"

# ── PATH ──────────────────────────────────────────────────────────────
export PNPM_HOME="$HOME/Library/pnpm"

# -U keeps entries unique, so re-sourcing .zshrc does not grow PATH.
typeset -gU path
path=(
  "$HOME/.local/bin"
  "${GOPATH:-$HOME/go}/bin"
  "$PNPM_HOME/bin" # pnpm 12 installs binaries here
  $path
)
export PATH

# ── Shell Options ─────────────────────────────────────────────────────
setopt AUTO_CD EXTENDED_GLOB GLOB_DOTS COMPLETE_IN_WORD AUTO_LIST
unsetopt BEEP CORRECT_ALL

# ── History ──────────────────────────────────────────────────────────
# Atuin is the main history, but zsh still writes ~/.zsh_history (macOS
# /etc/zshrc sets SAVEHIST). Atuin's history_filter only covers Atuin, so
# apply the same patterns here, and skip commands typed with a leading space.
setopt HIST_IGNORE_SPACE
_zhist_filter() {
  local line=${1%%$'\n'}
  [[ $line =~ '^(doppler|qrencode|export|printenv)|^env( |$)|TOKEN=|SECRET=|API_KEY=|--token|gh auth token' ]] && return 1
  return 0
}
autoload -Uz add-zsh-hook
add-zsh-hook zshaddhistory _zhist_filter

# ── Init-script cache ────────────────────────────────────────────────
# _zcache <name> <cmd...>: source the output of <cmd>, cached on disk.
# The cache is regenerated when the resolved binary path changes (e.g. a
# Homebrew upgrade moves it to a new Cellar dir) or the binary is newer.
# Only use for static output; never for scripts that embed per-shell state.
_zcache() {
  local name=$1
  shift
  # Not $commands: zsh-vi-mode shadows it with a local when it runs
  # zvm_after_init. whence and =cmd are builtins, so this doesn't fork.
  whence -p -- $1 >/dev/null || return 1
  local bin=${${:-=$1}:A} dir=${XDG_CACHE_HOME:-$HOME/.cache}/zsh
  local file=$dir/$name.zsh line=
  [[ -r $file ]] && IFS= read -r line <$file
  if [[ $line != "# $bin" || $bin -nt $file ]]; then
    mkdir -p $dir
    chmod 700 $dir 2>/dev/null || true
    {
      print -r -- "# $bin"
      "$@"
    } >$file.$$ && mv -f $file.$$ $file && chmod 600 $file
  fi
  source $file
}

# _zcompile_once <file>: zcompile <file> if its .zwc is missing or stale.
# A stale .zwc is ignored by zsh automatically, so the worst case of a
# missed refresh is one slow start, never wrong code. Only the first shell
# after a change pays the compile cost (~10-35ms, once).
_zcompile_once() {
  local f=$1
  [[ -f $f && ( ! -e $f.zwc || $f -nt $f.zwc ) ]] && zcompile $f 2>/dev/null
}

# ── Plugin Manager ───────────────────────────────────────────────────
ZPLUGINDIR="$HOME/.zplugins"
[[ ! -d "$ZPLUGINDIR" ]] && mkdir -p "$ZPLUGINDIR"

# Pinned plugin commits — bump deliberately, don't track moving HEADs.
typeset -A ZPLUG_PINS=(
  fadyio/tv-tab 881769921bf0187efe58e554c87cfdb63f8138e6
  zsh-users/zsh-autosuggestions 85919cd1ffa7d2d5412f6d3fe437ebdbeeec4fc5
  zdharma-continuum/fast-syntax-highlighting 4672ad5dd9ad68a7effc1476d65afb7c584ce2b3
  jeffreytse/zsh-vi-mode 91cafe4a09b6670cb8e761aa413e5f7b9e00816f
)
ZSH_COMPLETIONS_PIN=989b23277ab33e8d5e82df6aed936e846db9d8b8

# _zplug_checkout <dir> <sha>: fetch one commit shallowly and check it out.
# GIT_TERMINAL_PROMPT=0: a credential prompt can hang every new shell.
_zplug_checkout() {
  GIT_TERMINAL_PROMPT=0 git -C "$1" fetch -q --depth=1 origin "$2" && git -C "$1" checkout -q FETCH_HEAD
}

# _zplug_sync <dir> <url> [sha]: clone <url> into <dir> if missing, then keep
# it on <sha>. The checked-out pin is recorded in <dir>/.git/zplug-pin and read
# with $(<file) (no fork), so bumping a pin above re-checks out the plugin on
# the next shell start, and an unchanged pin costs nothing.
_zplug_sync() {
  local dir=$1 url=$2 pin=$3 marker=$1/.git/zplug-pin cur=
  if [[ ! -d $dir ]]; then
    print -P "%F{33}▓▒░ Installing ${url:t:r}...%f"
    GIT_TERMINAL_PROMPT=0 git clone -q --depth=1 "$url" "$dir" || return 1
  fi
  [[ -n $pin ]] || return 0
  if [[ -r $marker ]]; then
    cur=$(<$marker)
  else
    cur=$(git -C "$dir" rev-parse HEAD 2>/dev/null) # one-time, seeds the marker
  fi
  if [[ $cur != $pin ]]; then
    print -P "%F{33}▓▒░ Pinning ${dir:t} to ${pin[1,12]}...%f"
    _zplug_checkout "$dir" "$pin" || return 1
  fi
  [[ $cur == $pin && -r $marker ]] || print -r -- "$pin" >$marker
}

zplug_safe() {
  local repo="$1"
  local dir="$ZPLUGINDIR/${repo:t}"
  _zplug_sync "$dir" "https://github.com/$repo.git" "${ZPLUG_PINS[$repo]}" || return 1

  # Explicit file targeting is safer than pure globs. Entry points are
  # zcompiled once (measured: vi-mode ~-4ms, fast-syntax ~-3ms per start;
  # tv-tab unchanged). Stale .zwc are ignored automatically, and a pin
  # bump re-checks out the plugin which makes its .zsh newer than the .zwc.
  if [[ -f "$dir/${repo:t}.plugin.zsh" ]]; then
    _zcompile_once "$dir/${repo:t}.plugin.zsh"
    source "$dir/${repo:t}.plugin.zsh"
  elif [[ -f "$dir/${repo:t}.zsh" ]]; then
    _zcompile_once "$dir/${repo:t}.zsh"
    source "$dir/${repo:t}.zsh"
  else
    local init=("$dir"/*.plugin.zsh(N) "$dir"/*.zsh(N))
    if ((${#init[@]})); then
      _zcompile_once "${init[1]}"
      source "${init[1]}"
    fi
  fi
}

# ── Completion System ────────────────────────────────────────────────
_zplug_sync "$ZPLUGINDIR/zsh-completions" https://github.com/zsh-users/zsh-completions.git "$ZSH_COMPLETIONS_PIN"
fpath=($ZPLUGINDIR/zsh-completions/src $fpath)

zmodload -i zsh/complist
autoload -Uz compinit
# Full compinit (with security audit) at most once a day. compinit only
# rewrites the dump when the completion file count changes, so touch it;
# otherwise a stale dump makes every shell take the slow path forever.
_zdump=${ZDOTDIR:-$HOME}/.zcompdump
if [[ -n $_zdump(#qN.mh-24) ]]; then
  compinit -C -d $_zdump
else
  compinit -d $_zdump && touch $_zdump
fi
# Warm path measured ~8ms faster with a compiled dump; the full path above
# rewrites the dump, so this also keeps the .zwc in step after a rebuild.
_zcompile_once $_zdump
unset _zdump
autoload -Uz bashcompinit && bashcompinit

zstyle ':completion:*' menu select
zstyle ':completion:*' rehash true
zstyle ':completion:*' list-colors ${(s.:.)LS_COLORS}
zstyle ':completion:*:descriptions' format $'\e[2;37mCompleting %d\e[m'
zstyle ':completion:*:git-checkout:*' sort false
zstyle ':completion:*' matcher-list 'm:{a-z}={A-Z}' 'r:|[._-]=* r:|=*' 'l:|=* r:|=*'
(($+commands[aws_completer])) && complete -C "${commands[aws_completer]}" aws
(($+commands[terraform])) && complete -o nospace -C "${commands[terraform]}" terraform
_zcache kubectl-completion kubectl completion zsh

# ── Plugins & UI (Strict Load Order Required) ─────────────────────────

zplug_safe "fadyio/tv-tab"
zplug_safe "zsh-users/zsh-autosuggestions"
zplug_safe "zdharma-continuum/fast-syntax-highlighting"

# Zoxide
_zcache zoxide-init zoxide init zsh --cmd cd

# 5. Vi-Mode & Atuin (Conflict Resolution)
# Vi-mode lazy-loads and wipes out external keybindings. We MUST use
# 'zvm_after_init' to load Atuin and custom binds so they survive the wipe.
function zvm_after_init() {
  _zcache atuin-init atuin init zsh

  # Custom binds go here too, or vi-mode overwrites them.
  bindkey '^w' autosuggest-execute
  bindkey '^e' autosuggest-accept

  # Ensure Delete key works in both Insert and Normal vi-modes
  bindkey "\e[3~" delete-char
  bindkey -a "\e[3~" delete-char
}
zplug_safe "jeffreytse/zsh-vi-mode"

# Fork-free drop-in for zsh-vi-mode's zvm_define_widget. Upstream runs
# $(zle -l -L) once per widget (48 subshells, ~40ms per shell). This reads
# the same data from $widgets/$functions. Verified identical widget table,
# wrappers and keymaps against the original. Remove if zvm changes it.
if (($+functions[zvm_define_widget])) && zmodload zsh/zleparameter 2>/dev/null; then
  function zvm_define_widget() {
    local widget=$1 func=$2
    if [[ ${widgets[$widget]} == user:* ]]; then
      local rawfunc=${widgets[$widget]#user:}
      local wrapper="zvm_${widget}-wrapper" called=false
      [[ ${functions[$func]} == *"\$rawfunc"* ]] && called=true
      eval "$wrapper() { zvm_widget_wrapper $rawfunc $func $called \"\$@\" }"
      func=$wrapper
    fi
    zle -N $widget $func
  }
fi

# PI_CODING_AGENT_DIR is exported in ~/.zshenv (sourced by every zsh
# invocation), so it is not repeated here.
# ── Aliases ───────────────────────────────────────────────────────────
alias c='clear'
alias v='nvim'
alias lg='lazygit'
alias gc="git commit -m"
alias gca="git commit -a -m"
alias gp="git push origin HEAD"
alias gpu="git pull origin"
alias gst="git status"
alias glog="git log --graph --topo-order --pretty='%w(100,0,6)%C(yellow)%h%C(bold)%C(black)%d %C(cyan)%ar %C(green)%an%n%C(bold)%C(white)%s %N' --abbrev-commit"
alias gdiff="git diff"
alias gco="git checkout"
alias gb='git branch'
alias gba='git branch -a'
alias gadd='git add'
alias ga='git add -p'
alias gr='git remote'
alias gre='git reset'
alias g='git'
alias cp='cp -riv'
alias mv='mv -iv'
alias rm='rm -i'
alias mkdir='mkdir -vp'
alias ls='eza --icons --color-scale-mode gradient --long --header --git --sort=extension'
alias l="eza -l --icons --git -a"
alias tree="eza --tree --level=2 --long --icons --git"
alias gleaks='betterleaks detect --source . -v'
alias g-main='git checkout main && git pull && git fetch -p'
# ytvid implementation function (called via alias with noglob so arguments aren't globbed)
ytvid_impl() {
  yt-dlp --remote-components ejs:github -P ~/Downloads -ciw \
    --format 'bv*[height<=720][ext=mp4]+ba[ext=m4a]/bv*[height<=720]+ba/best' \
    --merge-output-format mp4 \
    --embed-chapters \
    --sponsorblock-remove sponsor,intro,outro,selfpromo,interaction \
    --no-playlist \
    -o '%(title)s.%(ext)s' -- "$@"
}
# Alias that prefixes noglob so the shell doesn't attempt filename globbing on the URL before calling the function
alias ytvid='noglob ytvid_impl'
# ytlist implementation function (called via alias with noglob so arguments aren't globbed)
ytlist_impl() {
  yt-dlp --remote-components ejs:github -P ~/Downloads -ciw \
    --retries 20 --fragment-retries 10 --retry-sleep 3 --concurrent-fragments 4 \
    --format 'bv*[height<=720][ext=mp4]+ba[ext=m4a]/bv*[height<=720]+ba/best' \
    --embed-chapters --embed-metadata --embed-thumbnail \
    --sponsorblock-remove sponsor,intro,outro,selfpromo,interaction \
    --sleep-requests 0.5 --sleep-interval 2 --max-sleep-interval 6 \
    -o '%(playlist|YouTube Videos)s/%(playlist_index)02d - %(title)s.%(ext)s' -- "$@"
}
# Alias that prefixes noglob so the shell doesn't attempt filename globbing on the URL before calling the function
alias ytlist='noglob ytlist_impl'

# ── Functions ─────────────────────────────────────────────────────────
chpwd() {
  if (($+commands[eza])); then
    eza --icons --group-directories-first --color-scale all
  fi
}

gi() { curl -fLw '\n' https://www.toptal.com/developers/gitignore/api/"${(j:,:)@}"; }

_gitignoreio() {
  local cache_file="$ZPLUGINDIR/gitignore_list.txt"
  if [[ ! -s "$cache_file" || -n "$cache_file"(#qN.m+7) ]]; then
    # Write to a temp file and only replace the cache with a non-empty
    # result, so a failed fetch can't leave an empty "fresh" cache.
    {
      curl -sfL https://www.toptal.com/developers/gitignore/api/list | tr "," "\n" >"$cache_file.$$"
      if [[ -s $cache_file.$$ ]]; then mv -f "$cache_file.$$" "$cache_file"; else rm -f "$cache_file.$$"; fi
    } &|
  fi
  compset -P '*,'
  [[ -f "$cache_file" ]] && compadd -S '' ${(f)"$(<$cache_file)"}
}

compdef _gitignoreio gi

function y() {
  local tmp cwd
  tmp="$(mktemp -t "yazi-cwd.XXXXXX")"
  command yazi "$@" --cwd-file="$tmp"
  IFS= read -r -d '' cwd <"$tmp"
  [ "$cwd" != "$PWD" ] && [ -d "$cwd" ] && builtin cd -- "$cwd" || builtin true
  command rm -f -- "$tmp"
}

# >>> magpie agy >>>
unalias agy 2>/dev/null || true
agy() {
  if [ -x '/Applications/magpie.app/Contents/MacOS/magpie' ]; then '/Applications/magpie.app/Contents/MacOS/magpie' agy run "$@"; else command agy "$@"; fi
}
# <<< magpie agy <<<
