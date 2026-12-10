# Pig agent dir must be the REAL path, not ~/.pig (a symlink into
# ~/.dotfiles): pi-context-decisions' hardened settings store refuses
# any symlinked path segment, so with ~/.pig/agent it fails to load
# ~/.pig/agent/pi-context-decisions/settings.json and falls back to
# defaults (no decision model, tool filtering off) every session.
# .zshenv is sourced by every zsh invocation (interactive, login and
# non-interactive), unlike .zshrc which only covers interactive shells.
# ${dir:A} resolves symlinks like realpath but without forking, and the
# -d guards keep machines without Pig from exporting empty values.
() {
  local dir=${PIG_CODING_AGENT_DIR:-${PIG_HOME:-$HOME/.pig}/agent}
  [[ -d $dir ]] || return 0
  export PIG_CODING_AGENT_DIR=${dir:A}
  dir=${PI_CODING_AGENT_DIR:-$PIG_CODING_AGENT_DIR}
  [[ -d $dir ]] && export PI_CODING_AGENT_DIR=${dir:A}
  return 0
}
