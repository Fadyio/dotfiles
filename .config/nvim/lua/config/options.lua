-- Options are automatically loaded before lazy.nvim startup
-- Default options that are always set: https://github.com/LazyVim/LazyVim/blob/main/lua/lazyvim/config/options.lua
-- Add any additional options here

-- Zed parity: soft wrap (LazyVim already sets relativenumber and linebreak)
vim.opt.wrap = true

-- Format on save is ON by default in LazyVim. Toggle per-session with
-- <leader>uf, per-buffer with <leader>uF. Nothing to set here.

vim.g.lazyvim_lua_lsp = "emmylua_ls"
