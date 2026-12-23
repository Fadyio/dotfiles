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
        "biome",
        "shfmt",
        "shellcheck",
        "terraform",
      },
    },
  },
  -- Go linting (LazyVim lang.go extra registers `golangcilint` for the `go`
  -- filetype): golangci-lint exits 7 ("error was logged") when a non-fatal
  -- error is logged during a run even with --issues-exit-code=0, and
  -- nvim-lint warns on any non-zero exit with no detail. Ignore the exit
  -- code (the parser below still surfaces Report.Error as a diagnostic);
  -- run from the module root so linting works when nvim's cwd is elsewhere
  -- (otherwise golangci-lint exits 5, "no go files to analyze"); and queue
  -- overlapping runs (--allow-serial-runners) instead of failing the lock.
  -- A function-valued linter is re-evaluated per buffer by nvim-lint, so
  -- cwd follows the buffer; deepcopy keeps the cached module pristine.
  {
    "mfussenegger/nvim-lint",
    optional = true,
    opts = {
      linters = {
        golangcilint = function()
          local linter = vim.deepcopy(require("lint.linters.golangcilint"))
          if linter.args and linter.args[1] == "run" then
            table.insert(linter.args, 2, "--allow-serial-runners")
          end
          linter.ignore_exitcode = true
          local upstream_parser = linter.parser
          linter.parser = function(output, bufnr, cwd)
            -- upstream decodes without a guard; with the exit code ignored, a
            -- fatal non-JSON message would make it throw
            local parsed, diagnostics = pcall(upstream_parser, output, bufnr, cwd)
            if not parsed then
              diagnostics = {}
            end
            if output ~= nil and output ~= "" then
              local ok, decoded = pcall(vim.json.decode, output)
              if ok and decoded then
                local err = decoded.Report and decoded.Report.Error
                if type(err) == "string" and err ~= "" and #diagnostics == 0 then
                  table.insert(diagnostics, {
                    bufnr = bufnr,
                    lnum = 0,
                    col = 0,
                    end_lnum = 0,
                    end_col = 0,
                    severity = vim.diagnostic.severity.WARN,
                    source = "golangci-lint",
                    message = err,
                  })
                end
              end
            end
            return diagnostics
          end
          local file = vim.api.nvim_buf_get_name(0)
          linter.cwd = vim.fs.root(vim.api.nvim_get_current_buf(), { "go.work", "go.mod" })
            or (file ~= "" and vim.fs.dirname(file))
            or vim.fn.getcwd()
          return linter
        end,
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
