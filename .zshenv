# Pi's agent dir must be the REAL path, not ~/.pi (a symlink into
# ~/.dotfiles): pi-context-decisions' hardened settings store refuses
# any symlinked path segment, so with ~/.pi/agent it fails to load
# ~/.pi/agent/pi-context-decisions/settings.json and falls back to
# defaults (no decision model, tool filtering off) every session.
# .zshenv is sourced by every zsh invocation (interactive, login and
# non-interactive), unlike .zshrc which only covers interactive shells.
# ${dir:A} resolves symlinks like realpath but without forking, and the
# -d guard keeps machines without Pi from exporting an empty value.
() {
  local dir=${PI_CODING_AGENT_DIR:-$HOME/.pi/agent}
  # A stale inherited value pointing at a missing dir (e.g. left over from
  # before the agent-dir rename) falls back to the agent dir Pi uses now
  # instead of passing it through untouched.
  [[ -d $dir ]] || dir=$HOME/.pi/agent
  [[ -d $dir ]] && export PI_CODING_AGENT_DIR=${dir:A}
  return 0
}
