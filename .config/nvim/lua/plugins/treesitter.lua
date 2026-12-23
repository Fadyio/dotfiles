-- Treesitter parsers no enabled LazyVim extra installs. LazyVim core and the
-- extras in lazyvim.json already add the rest (bash, go, tsx, terraform, ...).
return {
  {
    "nvim-treesitter/nvim-treesitter",
    opts = { ensure_installed = { "vue", "zsh" } },
  },
}
