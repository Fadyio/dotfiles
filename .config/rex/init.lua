-- ~/.config/rex/init.lua
-- Native Rex config, ported from ~/.tmux.conf. Prefix: Ctrl+Space

local SHELL = "com.superlogical.terminal.shell"
local P = "ctrl+space>"

-- ── Helpers ────────────────────────────────────────────────────────
-- Foreground process of a pane (what tmux calls #{pane_current_command}).
local function foreground(ctx)
  local r = rex.call("block.method", {
    session_id = ctx.session_id,
    block_id = ctx.block_id,
    method = "process",
    args = {},
  })
  return r and r.foreground, r
end

-- Working directory of a pane (tmux's #{pane_current_path}).
local function pane_cwd(ctx)
  local fg, r = foreground(ctx)
  if fg and fg.cwd then
    return fg.cwd
  end
  local anc = r and r.ancestors
  if anc and anc[1] and anc[1].cwd then
    return anc[1].cwd
  end
  return nil
end

local function shell_block(ctx)
  return rex.layout.block({ flavor = SHELL, options = { cwd = pane_cwd(ctx) } })
end

local function check(_, err)
  if err ~= nil then
    error(err, 0)
  end
end

-- ── Prefix ─────────────────────────────────────────────────────────
-- Press Ctrl+Space twice to send a literal Ctrl+Space to the program.
rex.bind(P .. "ctrl+space", "pane.send_key", { key = "ctrl+space" })

-- ── Reload config (moved off `r` so `r`/`R` can be rename tab/session)
rex.bind(P .. "ctrl+r", "client.config.reload")

-- ── Tabs (tmux windows) ────────────────────────────────────────────
-- tmux: bind c new-window -c '#{pane_current_path}'
rex.action({
  name = "new_tab_here",
  title = "New Tab in Current Directory",
  run = function(ctx)
    local r, err = rex.session.new_window({ layout = shell_block(ctx) })
    check(r, err)
    rex.client.queue("session.select", {
      session_id = ctx.session_id,
      window_id = r.window_id,
    })
  end,
})
rex.bind(P .. "c", "new_tab_here")

rex.bind(P .. "n", "client.tab.next")
rex.bind(P .. "p", "client.tab.previous")
rex.bind(P .. "shift+,", "client.tab.move.backward") -- tmux <
rex.bind(P .. "shift+.", "client.tab.move.forward") -- tmux >
-- Rename tab (r) / Rename session (R = shift+r)
rex.bind(P .. "r", "client.tab.rename")
rex.bind(P .. "shift+r", "session.rename")
for i = 1, 9 do
  rex.bind(P .. i, "client.tab.goto", { index = i })
end
-- Toggle the tab bar (with vertical tabs, the tabs live in the sidebar)
rex.bind(P .. "e", "client.sidebar.toggle")

-- ── Panes (splits) ─────────────────────────────────────────────────
-- tmux: bind | / - split-window -c '#{pane_current_path}'
local function split_here(name, title, direction)
  rex.action({
    name = name,
    title = title,
    run = function(ctx)
      check(rex.session.new_split({
        anchor_id = ctx.block_id,
        direction = direction,
        side = "after",
        focus = true,
        layout = shell_block(ctx),
      }))
    end,
  })
end
split_here("split_right_here", "Split Right in Current Directory", "horizontal")
split_here("split_down_here", "Split Down in Current Directory", "vertical")
rex.bind(P .. "shift+\\", "split_right_here") -- tmux |
rex.bind(P .. "-", "split_down_here") -- tmux -

rex.bind(P .. "z", "pane.zoom") -- toggle zoom

-- ── Scratchpad + minimize/restore (leader . / leader m) ────────────
-- Leader . toggles ONE floating scratchpad in the focused pane's directory:
-- first press opens it, second press minimizes it, third restores it, etc.
-- It is found by block label across every window, so it never duplicates.
rex.action({
  name = "scratchpad",
  title = "Scratchpad Terminal",
  description = "Toggle a floating scratchpad terminal in the current pane's directory.",
  category = "Floating",
  keywords = "scratchpad scratch sticky popup overlay float terminal toggle",
  run = function(ctx)
    local view, verr = rex.session.view({})
    if view == nil then
      error("scratchpad: couldn't read session view (" .. tostring(verr) .. ")", 0)
    end
    local scratch = nil
    for _, w in ipairs(view.windows or {}) do
      for _, l in ipairs(w.layers or {}) do
        if l.kind ~= "tiled" then
          for _, b in ipairs(l.blocks or {}) do
            if b.label == "scratchpad" then
              scratch = l
              break
            end
          end
        end
        if scratch ~= nil then
          break
        end
      end
      if scratch ~= nil then
        break
      end
    end
    if scratch ~= nil then
      if scratch.state == "minimized" then
        local _, err = rex.session.set_layer_state({ layer_id = scratch.layer_id, state = "normal", focus = true })
        if err ~= nil then
          error("scratchpad: couldn't restore (" .. tostring(err) .. ")", 0)
        end
      else
        local _, err = rex.session.set_layer_state({ layer_id = scratch.layer_id, state = "minimized" })
        if err ~= nil then
          error("scratchpad: couldn't hide (" .. tostring(err) .. ")", 0)
        end
      end
      return
    end
    local _, err = rex.session.new_layer({
      bounds = { 0.12, 0.14, 0.76, 0.72 },
      focus = true,
      layout = { block = { flavor = SHELL, label = "scratchpad", options = { cwd = pane_cwd(ctx) } } },
    })
    if err ~= nil then
      error("scratchpad: couldn't open (" .. tostring(err) .. ")", 0)
    end
  end,
})
rex.bind(P .. ".", "scratchpad")

rex.action({
  name = "toggle_minimize_floating",
  title = "Minimize/Restore Floating Layer",
  description = "Minimize the focused floating layer, or restore a minimized one (pick when several).",
  category = "Floating",
  keywords = "float floating minimize restore scratchpad overlay popup",
  run = function(ctx)
    local view, verr = rex.session.view({})
    if view == nil then
      error("minimize/restore: couldn't read session view (" .. tostring(verr) .. ")", 0)
    end
    local win = nil
    for _, w in ipairs(view.windows or {}) do
      if w.window_id == view.active_window_id then
        win = w
        break
      end
    end
    if win == nil then
      error("minimize/restore: no active window", 0)
    end
    local layers = win.layers or {}
    local focus_id = ctx.block_id or win.focused_block_id
    local focused_layer = nil
    for _, l in ipairs(layers) do
      for _, b in ipairs(l.blocks or {}) do
        if b.block_id == focus_id then
          focused_layer = l
          break
        end
      end
      if focused_layer ~= nil then
        break
      end
    end
    -- Focus is in a normal floating layer: minimize it.
    if focused_layer ~= nil and focused_layer.kind ~= "tiled" and focused_layer.state ~= "minimized" then
      local _, err = rex.session.set_layer_state({ layer_id = focused_layer.layer_id, state = "minimized" })
      if err ~= nil then
        error("minimize/restore: couldn't minimize (" .. tostring(err) .. ")", 0)
      end
      return
    end
    local function pick_layer(title, placeholder, list)
      if #list == 1 then
        return list[1]
      end
      local items = {}
      for _, l in ipairs(list) do
        local nblocks = (l.blocks and #l.blocks) or 0
        local label = (l.blocks and l.blocks[1] and l.blocks[1].label) or l.layer_id
        items[#items + 1] = { id = l.layer_id, title = label, subtitle = nblocks .. " pane(s)", icon = "terminal" }
      end
      local picked = rex.ui.pick({ title = title, placeholder = placeholder, items = items })
      if picked == nil then
        return nil
      end
      for _, l in ipairs(list) do
        if l.layer_id == picked then
          return l
        end
      end
      return nil
    end
    local visible, minimized = {}, {}
    for _, l in ipairs(layers) do
      if l.kind ~= "tiled" then
        if l.state == "minimized" then
          minimized[#minimized + 1] = l
        else
          visible[#visible + 1] = l
        end
      end
    end
    -- Floating layers are showing (focus is in the tiled pane): minimize one.
    if #visible > 0 then
      local target = pick_layer("Minimize Floating Layer", "Filter floating layers", visible)
      if target == nil then
        return
      end
      local _, err = rex.session.set_layer_state({ layer_id = target.layer_id, state = "minimized" })
      if err ~= nil then
        error("minimize/restore: couldn't minimize (" .. tostring(err) .. ")", 0)
      end
      return
    end
    -- Nothing showing: restore a minimized one (pick when several).
    if #minimized == 0 then
      error("minimize/restore: no floating layers in this tab", 0)
    end
    local target = pick_layer("Restore Floating Layer", "Filter minimized layers", minimized)
    if target == nil then
      return
    end
    local _, err = rex.session.set_layer_state({ layer_id = target.layer_id, state = "normal", focus = true })
    if err ~= nil then
      error("minimize/restore: couldn't restore (" .. tostring(err) .. ")", 0)
    end
  end,
})
rex.bind(P .. "m", "toggle_minimize_floating")
-- (leader o is the Rexessions session picker; see Sessions section)

rex.action({
  name = "close_pane",
  title = "Close Pane",
  run = function(ctx)
    check(rex.call("block.close", {
      session_id = ctx.session_id, -- rex.call doesn't fill this in
      block_id = ctx.block_id,
    }))
  end,
})
rex.bind(P .. "x", "close_pane")
rex.bind(P .. "shift+7", "client.tab.close") -- tmux & kill-window
rex.bind(P .. "w", "pane.go_to") -- tmux w choose-tree

-- ── Sessions ───────────────────────────────────────────────────────
rex.bind(P .. "s", "session.switch")

-- ── Rexessions: fuzzy session picker with terminal preview (leader o) ─
-- Fuzzy filter is built into the palette prompt. Each row shows the
-- session label, its tab count, the active tab, and a snippet of the
-- active pane's latest terminal output. (The palette list has no side
-- preview pane like sesh, so the preview is inline in each row.)
-- Needs Remote Control on (same as new_tab_here's session.select).
local function preview_snippet(content, max_chars)
  if type(content) ~= "string" or content == "" then
    return nil
  end
  local lines = {}
  for line in (content .. "\n"):gmatch("([^\n]*)\n") do
    local trimmed = line:gsub("%s+$", ""):gsub("^%s+", "")
    if trimmed ~= "" then
      lines[#lines + 1] = trimmed
    end
  end
  local snippet = ""
  for i = math.max(1, #lines - 1), #lines do
    if snippet ~= "" then
      snippet = snippet .. " · "
    end
    snippet = snippet .. lines[i]
  end
  if #snippet > max_chars then
    snippet = snippet:sub(1, max_chars - 1) .. "…"
  end
  return snippet ~= "" and snippet or nil
end

local function session_preview(sid)
  local ok, view = pcall(rex.call, "session.view", { session_id = sid })
  if not ok or type(view) ~= "table" then
    return nil
  end
  local windows = view.windows or {}
  local active_label, block_id = nil, nil
  for _, w in ipairs(windows) do
    if w.window_id == view.active_window_id then
      active_label = w.label
      block_id = w.focused_block_id
      break
    end
  end
  if block_id == nil and windows[1] then
    active_label = windows[1].label
    block_id = windows[1].focused_block_id
  end
  local snippet = nil
  if block_id ~= nil then
    local fok, fres = pcall(rex.call, "block.method", {
      session_id = sid,
      block_id = block_id,
      method = "format",
      args = { trim = true, max_bytes = 4000 },
    })
    if fok and type(fres) == "table" then
      snippet = preview_snippet(fres.content, 100)
    end
  end
  return { tabs = #windows, active_label = active_label, snippet = snippet }
end

rex.action({
  name = "session_picker",
  title = "Rexessions: Switch Session…",
  run = function(ctx)
    local list, lerr = rex.call("session.list")
    if list == nil then
      error(lerr or "session.list failed", 0)
    end
    local items = {}
    for _, s in ipairs(list.sessions or {}) do
      local info = session_preview(s.session_id)
      local subtitle = info and info.active_label or nil
      if info and info.snippet then
        subtitle = ((subtitle and subtitle .. " — " or "") .. info.snippet)
      end
      local detail = info and (info.tabs .. (info.tabs == 1 and " tab" or " tabs")) or ""
      if s.session_id == ctx.session_id then
        detail = detail .. " · current"
      end
      items[#items + 1] = {
        id = s.session_id,
        title = s.label or s.session_id,
        subtitle = subtitle,
        detail = detail,
        icon = "terminal",
      }
    end
    if #items == 0 then
      return
    end
    local picked = rex.ui.pick({
      title = "Switch Session",
      placeholder = "Filter sessions",
      items = items,
    })
    if picked == nil then
      return
    end
    rex.client.queue("session.select", { session_id = picked })
  end,
})
rex.bind(P .. "o", "session_picker") -- was pane.focus_next (still in palette)

-- ── Copy mode + find ───────────────────────────────────────────────
-- Leader [ enters native copy mode (same as Cmd+Shift+C, which is unchanged).
-- Selection colors are set to follow the Rex theme (Catppuccin Mocha) first,
-- so copy-mode highlights match the rest of the app.
-- h/j/k/l, word motions, gg/G, / navigate; v/Shift+V/Ctrl+V select;
-- y/Enter yanks to clipboard; q/Esc exits. Leader / keeps find open.
rex.action({
  name = "copy_mode_themed",
  title = "Enter Copy Mode",
  description = "Enter copy mode with selection colors following the Rex theme.",
  category = "Copy",
  keywords = "copy mode select selection theme yank scrollback visual",
  run = function()
    rex.client.queue("client.setting.terminal.selection.background", { value = "theme" })
    rex.client.queue("client.setting.terminal.selection.foreground", { value = "theme" })
    rex.client.queue("pane.copy_mode.enter")
  end,
})
rex.bind(P .. "[", "copy_mode_themed")
rex.bind(P .. "/", "client.find.open")

-- ── URLs: floating TV picker over the focused pane's scrollback (leader u) ──
-- Extracts http(s) URLs from the focused pane's scrollback and shows them in
-- a floating television picker. Choosing one opens it with `rex open` on the
-- machine of the app showing the session; cancelling closes the layer.
-- (Needs Remote Control on for `rex open`, like new_tab_here's session.select.)
local function scrollback_tail(ctx, max_bytes)
  local function fmt(args)
    return rex.call("block.method", {
      session_id = ctx.session_id,
      block_id = ctx.block_id,
      method = "format",
      args = args,
    })
  end
  local first = fmt({ unwrap = true, trim = true, max_bytes = 65536 })
  if first == nil or first.content == nil then
    return nil
  end
  if first.id == nil then
    return first.content
  end
  local total = first.total or 0
  local off, parts = math.max(0, total - max_bytes), {}
  while true do
    local b = rex.call("block.method", {
      session_id = ctx.session_id,
      block_id = ctx.block_id,
      method = "blob_read",
      args = { id = first.id, offset = off, max_bytes = 983040 },
    })
    if b == nil or b.data == nil or #b.data == 0 then
      break
    end
    parts[#parts + 1] = b.data
    off = off + #b.data
    if b.eof then
      break
    end
    if off >= total then
      break
    end
  end
  return table.concat(parts)
end

local function extract_urls(text)
  local seen, ordered = {}, {}
  for raw in text:gmatch("https?://%S+") do
    local u = raw:gsub("^[%(%\"'<]+", "")
    -- strip trailing punctuation, keeping balanced parens (wikipedia etc.)
    while #u > 0 do
      local last = u:sub(-1)
      if last == ")" then
        local opens, closes = 0, 0
        for i = 1, #u do
          local c = u:sub(i, i)
          if c == "(" then
            opens = opens + 1
          elseif c == ")" then
            closes = closes + 1
          end
        end
        if closes > opens then
          u = u:sub(1, -2)
        else
          break
        end
      elseif last:match("[%.%,;:!?'\"%]>%]]") then
        u = u:sub(1, -2)
      else
        break
      end
    end
    if #u > 8 and not seen[u] then
      seen[u] = true
      ordered[#ordered + 1] = u
    end
  end
  return ordered
end

rex.action({
  name = "url_picker",
  title = "URLs: Open from Scrollback…",
  description = "Fuzzy-find URLs in the focused pane's scrollback in a floating TV picker and open the chosen one.",
  category = "URLs",
  keywords = "url link open browser scrollback tv television picker",
  run = function(ctx)
    if ctx.block_id == nil then
      error("url_picker: no focused pane", 0)
    end
    local text = scrollback_tail(ctx, 1048576)
    if text == nil or text == "" then
      error("url_picker: couldn't read the pane's scrollback", 0)
    end
    local urls = extract_urls(text)
    if #urls == 0 then
      error("url_picker: no URLs in this pane's scrollback", 0)
    end
    -- newest first, capped so the picker stays snappy
    local command = nil
    do
      local argv = { "sh", "-c" }
      -- Local sessions: `open` works without Remote Control, so fall back to it
      -- when `rex open` refuses. Remote sessions must use `rex open` (the host
      -- may be headless), so surface the Remote Control hint instead.
      local open_step
      if ctx.server ~= nil then
        open_step = 'if ! out=$(rex open "$pick" 2>&1); then\n'
          .. "  printf '%s\\n' \"$out\"\n"
          .. "  printf '\\n(Rex.app needs Remote Control on under Settings > General for rex open.)\\nPress enter to close.'\n"
          .. "  read -r _; exit 1\n"
          .. "fi"
      else
        open_step = 'if ! out=$(rex open "$pick" 2>&1); then\n'
          .. "  printf '%s\\n' \"$out\"\n"
          .. '  open "$pick" || { printf \'\\ncould not open: %s\\nPress enter to close.\' "$pick"; read -r _; exit 1; }\n'
          .. "fi"
      end
      local script = table.concat({
        "if ! command -v tv >/dev/null 2>&1; then",
        "  printf 'television (tv) is not installed on %s. Install it, then try again.\\nPress enter to close.' \"$(uname -n)\"; read -r _; exit 1",
        "fi",
        'pick="$(printf \'%s\\n\' "$@" | tv --no-remote)" || exit 0',
        '[ -n "$pick" ] || exit 0',
        open_step,
      }, "\n")
      argv[3], argv[4] = script, "rex-urls"
      local n = 0
      for i = #urls, 1, -1 do
        n = n + 1
        if n > 1000 then
          break
        end
        argv[#argv + 1] = urls[i]
      end
      command = argv
    end
    local options = { command = command, path_prepend = { "/opt/homebrew/bin" } }
    local dir = pane_cwd(ctx)
    if dir ~= nil and dir ~= "" then
      options.cwd = dir
    end
    local _, err = rex.session.new_layer({
      bounds = { 0.2, 0.15, 0.6, 0.55 },
      focus = true,
      layout = { block = { flavor = SHELL, label = "urls", options = options } },
    })
    if err ~= nil then
      error("url_picker: couldn't open the picker (" .. tostring(err) .. ")", 0)
    end
  end,
})
rex.bind(P .. "u", "url_picker")

-- ── Resize (tmux: bind -r h/j/k/l resize-pane) ─────────────────────
-- Prefix + h/j/k/l resizes once and drops into a sticky resize mode,
-- so further h/j/k/l taps keep resizing (like tmux's -r repeat).
-- Esc or Enter leaves the mode.
rex.mode("resize", { exclusive = true })

local resize = {
  h = { direction = "left", amount = 24 },
  j = { direction = "down", amount = 12 },
  k = { direction = "up", amount = 12 },
  l = { direction = "right", amount = 24 },
}
for key, args in pairs(resize) do
  local name = "resize_" .. args.direction
  rex.action({
    name = name,
    title = "Resize Pane " .. args.direction,
    run = function()
      rex.client.queue("pane.resize", args)
      rex.client.queue("client.mode.enter", { name = "resize" })
    end,
  })
  rex.bind(P .. key, name)
  rex.bind("resize/" .. key, "pane.resize", args)
end
rex.bind("resize/=", "pane.balance")
rex.bind("resize/escape", "client.mode.exit")
rex.bind("resize/enter", "client.mode.exit")

-- ── Vim-aware Ctrl+h/j/k/l pane navigation ─────────────────────────
-- Same rule as the tmux is_vim check: if the foreground program is
-- (n)vim/view/vimdiff the key passes through, otherwise focus moves.
local function in_vim(ctx)
  local ok, fg = pcall(foreground, ctx)
  if not ok or not fg then
    return false
  end
  for _, field in ipairs({ fg.argv0, fg.path, fg.name }) do
    if type(field) == "string" then
      local base = field:match("([^/]+)$") or field
      if base:match("^g?n?vim?x?$") or base:match("^g?n?vim?x?diff$") or base:match("^g?view$") then
        return true
      end
    end
  end
  return false
end

local function nav(key, direction)
  rex.bind(key, function(ctx)
    if in_vim(ctx) then
      return false
    end
    local _, err = rex.session.focus_direction({ direction = direction })
    if err then
      rex.log("error", "focus_direction: " .. tostring(err))
    end
    return true
  end)
end

nav("ctrl+h", "left")
nav("ctrl+j", "down")
nav("ctrl+k", "up")
nav("ctrl+l", "right")
