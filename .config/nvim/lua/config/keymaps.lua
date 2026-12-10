-- Keymaps are automatically loaded on the VeryLazy event
-- Default keymaps that are always set: https://github.com/LazyVim/LazyVim/blob/main/lua/lazyvim/config/keymaps.lua
-- Add any additional keymaps here
--
-- Ported from ~/.vimrc and the old Zed keymap: black-hole delete/paste,
-- visual indent stays in visual mode, J/K move lines, trailing ;/,
-- clear search highlight.
-- NOTE: Zed's <leader>sv/<leader>sh splits are intentionally not mapped:
-- <leader>s is LazyVim's search group. Use <leader>| / <leader>- instead.
-- Zed's <leader>e / <leader>w / <leader>ff / <leader>fg / <leader>fs and
-- <leader>a (agent) already match LazyVim + Sidekick defaults.
local map = vim.keymap.set

-- Save with <leader>w (like Zed's <leader>w). LazyVim uses <leader>w as a
-- window prefix (<leader>wd, <leader>wm); remove those two so <leader>w
-- fires immediately. Window delete still works via <C-w>c, zoom via <leader>uZ.
pcall(vim.keymap.del, "n", "<leader>wd")
pcall(vim.keymap.del, "n", "<leader>wm")
map("n", "<leader>w", "<cmd>write<CR>", { desc = "Save" })

-- Delete char without copying it
map("n", "x", '"_x', { desc = "Delete char (black hole)" })

-- Paste over a selection without losing the yank register
map("x", "p", '"_dP', { desc = "Paste over (black hole)" })

-- Stay in indent mode
map("v", "<", "<gv", { desc = "Indent left" })
map("v", ">", ">gv", { desc = "Indent right" })

-- Move text up and down in visual mode
map("x", "J", ":move '>+1<CR>gv-gv", { desc = "Move line down" })
map("x", "K", ":move '<-2<CR>gv-gv", { desc = "Move line up" })

-- Yank without moving the cursor
map("v", "y", "myy`y", { desc = "Yank, keep cursor" })
map("v", "Y", "myY`y", { desc = "Yank line, keep cursor" })

-- Unhighlight search
map("n", "<Esc><Esc>", "<cmd>nohlsearch<CR>", { desc = "Clear search highlight" })

-- Easy trailing ; or , from insert mode
map("i", ";;", "<Esc>A;", { desc = "Append semicolon" })
map("i", ",,", "<Esc>A,", { desc = "Append comma" })
