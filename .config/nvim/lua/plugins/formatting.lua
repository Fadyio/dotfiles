-- Format-on-save is ON by default in LazyVim (conform.nvim + LSP fallback).
-- This spec decides which formatter wins per filetype:
--   * biome projects (biome.json present) -> biome-check
--   * everywhere else                     -> oxfmt (Homebrew)
--   * filetypes oxfmt can't format        -> LSP formatting (fallback)
-- oxfmt, oxlint and tsc (TypeScript 7) come from Homebrew, not Mason:
--   brew install oxfmt oxlint typescript
-- TypeScript LSP is TypeScript 7's native `tsc --lsp` (lang.typescript.tsc extra).

---@diagnostic disable: inject-field

-- Filetypes oxfmt formats (checked against oxfmt 0.82). Svelte and Astro are
-- not formatted by oxfmt; their language servers format them instead.
local oxfmt_filetypes = {
  "javascript",
  "javascriptreact",
  "typescript",
  "typescriptreact",
  "json",
  "jsonc",
  "json5",
  "css",
  "scss",
  "less",
  "html",
  "vue",
  "graphql",
  "yaml",
  "toml",
}

-- Biome formats these; in a biome project biome-check wins over oxfmt.
local biome_filetypes = {
  javascript = true,
  javascriptreact = true,
  typescript = true,
  typescriptreact = true,
  json = true,
  jsonc = true,
  css = true,
  scss = true,
  graphql = true,
  vue = true,
}

local function has_biome_config(path)
  return vim.fs.root(path, { "biome.json", "biome.jsonc", ".biome.json", ".biome.jsonc" }) ~= nil
end

return {
  {
    "mason-org/mason.nvim",
    opts = {
      ensure_installed = {
        "shellcheck",
        "terraform",
      },
    },
  },
  {
    "neovim/nvim-lspconfig",
    opts = {
      servers = {
        -- TypeScript 7 from Homebrew provides `tsc --lsp`; don't let Mason install a copy.
        tsc = { mason = false },
        -- oxlint LSP from Homebrew. Upstream only starts it when a project has an
        -- oxlint config; here it also runs in plain JS/TS projects, but not in
        -- biome projects (biome's own linter covers those).
        oxlint = {
          mason = false,
          root_dir = function(bufnr, on_dir)
            local path = vim.api.nvim_buf_get_name(bufnr)
            local markers = { ".oxlintrc.json", ".oxlintrc.jsonc", "oxlint.config.ts" }
            local git = vim.fs.root(bufnr, ".git")
            local configured = (git and vim.fs.root(git, markers)) or vim.fs.root(bufnr, markers)
            if configured then
              return on_dir(configured)
            end
            if has_biome_config(path) then
              return
            end
            on_dir(
              vim.fs.root(bufnr, { "package.json", "tsconfig.json", "jsconfig.json", ".git" }) or vim.fs.dirname(path)
            )
          end,
          settings = { fixKind = "safe_fix" },
        },
      },
    },
  },
  {
    "stevearc/conform.nvim",
    optional = true,
    opts = function(_, opts)
      opts.formatters_by_ft = opts.formatters_by_ft or {}

      for _, ft in ipairs(oxfmt_filetypes) do
        if biome_filetypes[ft] then
          -- biome-check has `require_cwd = true` (set by the biome extra), so it
          -- is skipped outside biome projects and oxfmt takes over.
          opts.formatters_by_ft[ft] = { "biome-check", "oxfmt", stop_after_first = true }
        else
          opts.formatters_by_ft[ft] = { "oxfmt" }
        end
      end

      -- Markdown extra sets { prettier, markdownlint-cli2, markdown-toc }:
      -- swap prettier for oxfmt, keep the markdown linters/TOC.
      for _, ft in ipairs({ "markdown", "markdown.mdx" }) do
        local formatters = vim.tbl_filter(function(name)
          return name ~= "prettier"
        end, opts.formatters_by_ft[ft] or { "markdownlint-cli2", "markdown-toc" })
        table.insert(formatters, 1, "oxfmt")
        opts.formatters_by_ft[ft] = formatters
      end

      -- zsh config files (dotfiles, tv-tab, ...) via shfmt
      opts.formatters_by_ft.zsh = { "shfmt" }
    end,
  },
}
