# Pi's agent dir is exported as the REAL path, not ~/.pi (a symlink into
# ~/.dotfiles), so tools and extension settings stores always resolve one
# canonical path instead of mixing the symlink and the dotfiles path.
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
