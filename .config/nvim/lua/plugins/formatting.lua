-- Format-on-save is already ON by default in LazyVim (conform.nvim +
-- LSP fallback). This spec only decides *which* formatter wins per
-- filetype so biome and prettier never fight:
--   * biome projects (biome.json present) -> biome-check
--   * everywhere else                     -> prettier
--   * no formatter available              -> LSP formatting (fallback)
-- `stop_after_first` guarantees exactly one formatter runs.
return {
  {
    "mason-org/mason.nvim",
    opts = {
      ensure_installed = {
        "prettier",
        "shellcheck",
        "terraform",
      },
    },
  },
  {
    "stevearc/conform.nvim",
    optional = true,
    ---@param opts conform.setupOpts
    opts = function(_, opts)
      opts.formatters_by_ft = opts.formatters_by_ft or {}

      -- biome-check has `require_cwd = true` (set by the biome extra),
      -- so it is unavailable outside biome projects and prettier takes over.
      for _, ft in ipairs({
        "javascript",
        "javascriptreact",
        "typescript",
        "typescriptreact",
        "json",
        "jsonc",
        "json5",
        "css",
        "scss",
        "graphql",
        "vue",
      }) do
        opts.formatters_by_ft[ft] = { "biome-check", "prettier", stop_after_first = true }
      end

      -- Formats prettier handles natively everywhere
      opts.formatters_by_ft.yaml = { "prettier" }
      opts.formatters_by_ft.html = { "prettier" }
      opts.formatters_by_ft.less = { "prettier" }

      -- Markdown extra already sets { prettier, markdownlint-cli2, markdown-toc };
      -- keep that, just guarantee prettier is in the list.
      for _, ft in ipairs({ "markdown", "markdown.mdx" }) do
        local formatters = opts.formatters_by_ft[ft] or { "markdownlint-cli2", "markdown-toc" }
        if not vim.tbl_contains(formatters, "prettier") then
          table.insert(formatters, 1, "prettier")
        end
        opts.formatters_by_ft[ft] = formatters
      end

      -- zsh config files (dotfiles, tv-tab, ...) via shfmt
      opts.formatters_by_ft.zsh = { "shfmt" }
    end,
  },
}
