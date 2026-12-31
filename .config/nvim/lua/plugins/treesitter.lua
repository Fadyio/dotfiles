-- Treesitter parsers no enabled LazyVim extra installs. LazyVim core and the
-- extras in lazyvim.json already add the rest (bash, go, tsx, terraform, ...).
return {
  {
    "nvim-treesitter/nvim-treesitter",
    opts = { ensure_installed = { "vue", "zsh" } },
  },
  -- LazyVim loads ts-autotag on LazyFile (i.e. the first file opened), but it
  -- only ever attaches in markup filetypes. Loading it for Lua/Go/Rust/etc.
  -- costs ~7ms on first-file open for nothing. Restrict it to the markup
  -- filetypes it supports (incl. the markdown.mdx alias for .mdx files).
  {
    "windwp/nvim-ts-autotag",
    optional = true,
    -- lazy.nvim unions list triggers across fragments, so the LazyVim
    -- spec's `event = "LazyFile"` would still load this on any file;
    -- clear it so only the ft trigger below applies.
    event = function()
      return {}
    end,
    ft = {
      "astro",
      "eruby",
      "heex",
      "html",
      "htmldjango",
      "javascript",
      "javascriptreact",
      "markdown",
      "markdown.mdx",
      "ocaml.mlx",
      "php",
      "rescript",
      "svelte",
      "twig",
      "typescript",
      "typescriptreact",
      "vento",
      "vue",
      "xml",
    },
  },
}
