// Loaded only in reviewer runs (agents/reviewer.md, subagentOnlyExtensions).
// Blocks any bash command that is not on a read-only allowlist, so the
// reviewer cannot change files even if its instructions are ignored.
//
// The check is deliberately strict: a command passes only if every word is
// understood. Anything the shell could expand into another command ($, `,
// redirection to a file, background &, env assignments, newlines) is refused.

// Simple commands that only read. Flags that write or run programs are refused per command.
const READERS = new Set([
  "basename",
  "cat",
  "cd",
  "cmp",
  "comm",
  "cut",
  "diff",
  "dirname",
  "echo",
  "false",
  "fd",
  "file",
  "find",
  "grep",
  "head",
  "jq",
  "ls",
  "nl",
  "printf",
  "pwd",
  "realpath",
  "rg",
  "sort",
  "stat",
  "tail",
  "test",
  "tr",
  "true",
  "uniq",
  "wc",
  "[",
]);

// git subcommands that only read the repository.
const GIT_READERS = new Set([
  "blame",
  "cat-file",
  "describe",
  "diff",
  "diff-tree",
  "grep",
  "log",
  "ls-files",
  "ls-tree",
  "merge-base",
  "name-rev",
  "range-diff",
  "rev-list",
  "rev-parse",
  "shortlog",
  "show",
  "status",
]);

// Flags, per command, that write files or start other programs. `long` matches whole
// arguments; `short` lists letters refused anywhere in a short-flag cluster such as -nro.
const DENIED_FLAGS = {
  fd: { long: [/^--exec(-batch)?(=|$)/], short: "xX" },
  file: { long: [/^--compile$/], short: "C" },
  find: { long: [/^-exec/, /^-ok/, /^-delete$/, /^-fprint/, /^-fls$/] },
  rg: { long: [/^--pre(-glob)?(=|$)/, /^--hostname-bin(=|$)/] },
  sort: { long: [/^--output(=|$)/, /^--compress-program(=|$)/], short: "o" },
  git: { long: [/^--output(=|$)/, /^--open-files-in-pager(=|$)/, /^--ext-diff$/], short: "O" },
};

// Redirections allowed: only to /dev/null or between stdout and stderr.
const SAFE_REDIRECT = /^(\d?>|&>|\d?>>)(\/dev\/null|&[12])$/;

// Each reader starts at command[i] and returns [nextIndex, text] for quoted text,
// or null when the shell would expand something there.
const readSingleQuoted = (command, i) => {
  const end = command.indexOf("'", i + 1);
  return end < 0 ? null : [end + 1, command.slice(i + 1, end)];
};

const readDoubleQuoted = (command, i) => {
  let text = "";
  let j = i + 1;
  for (; j < command.length && command[j] !== '"'; j++) {
    if (command[j] === "$" || command[j] === "`") return null;
    // Inside double quotes a backslash only escapes $, `, ", backslash and newline.
    if (command[j] === "\\" && '$`"\\\n'.includes(command[j + 1] ?? "")) j++;
    text += command[j];
  }
  return j >= command.length ? null : [j + 1, text];
};

const readEscaped = (command, i) =>
  i + 1 >= command.length || command[i + 1] === "\n" ? null : [i + 2, command[i + 1]];

const QUOTE_READERS = { "'": readSingleQuoted, '"': readDoubleQuoted, "\\": readEscaped };

// Reads an operator or a safe redirection at command[i]. `word` is the word just before
// it, which joins a redirection when it is a bare fd number (2>/dev/null).
// Returns [nextIndex, token, joinsWord] or null for anything else (<, >file, &).
const readOperator = (command, i, word) => {
  const rest = command.slice(i);
  const redirect = rest.match(/^(&>|>>|>)(\/dev\/null|&[12])(?=$|[\s|;&])/);
  if (redirect) {
    const joinsWord = Boolean(word && !word.quoted && /^\d$/.test(word.text) && command[i] === ">");
    const text = (joinsWord ? word.text : "") + redirect[0];
    return [i + redirect[0].length, { text, redirect: true }, joinsWord];
  }
  const op = rest.match(/^(\|\||&&|\||;)/);
  return op ? [i + op[0].length, { text: op[0], op: true }, false] : null;
};

// Reads one piece of a command at command[i] into state ({ tokens, word }) and returns
// the next index, or -1 when the shell would expand something there.
const step = (command, i, state) => {
  const c = command[i];
  const reader = QUOTE_READERS[c];
  if (reader) {
    const read = reader(command, i);
    if (!read) return -1;
    state.word = { text: (state.word?.text ?? "") + read[1], quoted: true };
    return read[0];
  }
  if (c === " " || c === "\t") {
    endWord(state);
    return i + 1;
  }
  if (/[\n\r$`(){}]/.test(c) || c < " ") return -1;
  if ("|&;<>".includes(c)) {
    const read = readOperator(command, i, state.word);
    if (!read) return -1;
    if (read[2]) state.word = null;
    else endWord(state);
    state.tokens.push(read[1]);
    return read[0];
  }
  state.word = { text: (state.word?.text ?? "") + c, quoted: state.word?.quoted ?? false };
  return i + 1;
};

const endWord = (state) => {
  if (state.word !== null) state.tokens.push(state.word);
  state.word = null;
};

// Splits a command into words and operators the way the shell would, or returns null
// when it meets anything that could run code: $, `, a newline, or an unclosed quote.
export function tokenize(command) {
  const state = { tokens: [], word: null };
  for (let i = 0; i < command.length;) {
    i = step(command, i, state);
    if (i < 0) return null;
  }
  endWord(state);
  return state.tokens;
}

const deniedFlag = (command, args) => {
  const { long = [], short = "" } = DENIED_FLAGS[command] ?? {};
  return args.some(
    (arg) =>
      long.some((re) => re.test(arg)) ||
      (/^-[^-]/.test(arg) && [...short].some((letter) => arg.includes(letter))),
  );
};

const isReadOnlyGit = (args) => {
  let i = 0;
  // Global options: -C <dir>, --no-pager, --git-dir=…, --work-tree=…. Others (for example -c,
  // which can set core.pager or an alias) are refused.
  while (i < args.length && args[i].startsWith("-")) {
    if (args[i] === "-C") i += 2;
    else if (args[i] === "--no-pager" || /^--(git-dir|work-tree)=/.test(args[i])) i++;
    else return false;
  }
  return GIT_READERS.has(args[i]) && !deniedFlag("git", args.slice(i + 1));
};

const isReadOnlySimple = (words) => {
  if (!words.length) return false;
  const [command, ...args] = words;
  if (command === "git") return isReadOnlyGit(args);
  if (command === "uniq" && args.filter((a) => !a.startsWith("-")).length > 1) return false; // uniq IN OUT writes OUT
  return READERS.has(command) && !deniedFlag(command, args);
};

// True when every part of a pipeline or command list only reads.
export function isReadOnlyCommand(command) {
  if (typeof command !== "string" || !command.trim()) return false;
  const tokens = tokenize(command);
  if (!tokens) return false;
  let words = [];
  const segments = [];
  for (const token of tokens) {
    if (token.op) {
      segments.push(words);
      words = [];
    } else if (!token.redirect) {
      // VAR=value before a command changes its environment (GIT_EXTERNAL_DIFF, PAGER, …).
      if (!words.length && !token.quoted && /^[A-Za-z_][A-Za-z0-9_]*=/.test(token.text))
        return false;
      words.push(token.text);
    } else if (!SAFE_REDIRECT.test(token.text)) return false;
  }
  segments.push(words);
  return segments.every(isReadOnlySimple);
}

export const BLOCK_REASON =
  "Reviewer runs are read-only. Allowed: git " +
  [...GIT_READERS].join("/") +
  ", and " +
  [...READERS].filter((c) => c !== "[").join(", ") +
  ", joined with |, &&, || or ;. Redirection only to /dev/null. No $, backticks, env assignments, or flags that write files or run programs.";

// Git and ripgrep can run programs named in config files: a repository's .git/config or
// a global config can set core.fsmonitor, diff.external or core.pager, and RIPGREP_CONFIG_PATH
// can add --pre. Command-line config wins over every config file, so this prefix turns
// those off for each allowed command. Textconv drivers (diff.<name>.textconv) have
// per-repo names and are not covered; review untrusted repositories with care.
export const SAFE_ENV =
  "export GIT_PAGER=cat PAGER=cat GIT_EXTERNAL_DIFF= RIPGREP_CONFIG_PATH= GIT_CONFIG_NOSYSTEM=1 " +
  "GIT_CONFIG_COUNT=3 GIT_CONFIG_KEY_0=core.fsmonitor GIT_CONFIG_VALUE_0=false " +
  "GIT_CONFIG_KEY_1=diff.external GIT_CONFIG_VALUE_1= GIT_CONFIG_KEY_2=core.pager GIT_CONFIG_VALUE_2=cat; ";

export default function (pi) {
  pi.on("tool_call", (event) => {
    if (event.toolName !== "bash") return undefined;
    const command = event.input?.command;
    // A command that already carries the prefix (a re-dispatched call) is judged without it.
    const body =
      typeof command === "string" && command.startsWith(SAFE_ENV)
        ? command.slice(SAFE_ENV.length)
        : command;
    if (!isReadOnlyCommand(body)) return { block: true, reason: BLOCK_REASON };
    event.input.command = SAFE_ENV + body;
    return undefined;
  });
}
