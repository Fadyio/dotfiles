-- Match the Zed theme (Catppuccin Mocha)
return {
  {
    "LazyVim/LazyVim",
    opts = {
      colorscheme = "catppuccin-mocha",
    },
  },
  {
    "catppuccin/nvim",
    name = "catppuccin",
    optional = true,
    opts = {
      -- Disable catppuccin's auto-integration scan (vim.pack/lazy plugin
      -- enumeration on every startup) and pin the exact integrations that
      -- auto-detection previously resolved to, so colours are unchanged.
      -- LazyVim's spec supplies most of these; the barbecue/dropbar/
      -- colorful_winsep/lir/indent_blankline defaults come from catppuccin
      -- itself. Verify with :CatppuccinCompile after changing.
      auto_integrations = false,
      integrations = {
        blink_cmp = true,
        cmp = true,
        dadbod_ui = true,
        flash = true,
        fzf = true,
        gitsigns = true,
        grug_far = true,
        illuminate = true,
        lsp_trouble = true,
        mason = true,
        mini = true,
        noice = true,
        notify = true,
        render_markdown = true,
        snacks = true,
        which_key = true,
        aerial = true,
        alpha = true,
        dashboard = true,
        headlines = true,
        leap = true,
        navic = { enabled = true, custom_bg = "lualine" },
        neotest = true,
        neotree = true,
        telescope = true,
        treesitter_context = true,
        barbecue = { dim_dirname = true, bold_basename = true, dim_context = false, alt_background = false },
        colorful_winsep = { color = "red" },
        dropbar = { color_mode = false },
        lir = { git_status = false },
        indent_blankline = { enabled = true, scope_color = "", colored_indent_levels = false },
      },
    },
  },
}
