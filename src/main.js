// Tauri API (v2, fallback)
let isTauri = false;
let invoke = null;
let configPath = '';

async function initTauri() {
  console.log('=== initTauri called ===');
  console.log('window.__TAURI_INTERNALS__:', window.__TAURI_INTERNALS__);
  try {
    if (window.__TAURI_INTERNALS__) {
      console.log('Tauri detected, importing API...');
      const { invoke: tauriInvoke } = await import('@tauri-apps/api/core');
      isTauri = true;
      invoke = tauriInvoke;
      console.log('Tauri API loaded successfully');
    } else {
      console.log('No Tauri detected - browser mode');
    }
  } catch (e) {
    console.error('initTauri error:', e);
  }
}

// ============================================================
// Config Parser - Parse existing init.lua
// ============================================================
function parseInitLua(content) {
  const result = {
    settings: {},
    plugins: [],
    custom: [],
    sourceFormat: 'unknown', // 'lazy', 'packer', 'none'
  };
  
  if (!content) return result;
  
  const lines = content.split('\n');
  let inLazySetup = false;
  let lazyDepth = 0;
  let currentPlugin = null;
  let pluginLines = [];
  let customLines = [];
  let inLazyBootstrap = false;
  
  // Packer state
  let inPackerBootstrap = false;
  let inPackerSetup = false;
  let packerDepth = 0;
  let packerUseLines = [];
  
  // 既知の設定キー一覧（これに含まれる設定はCustomに入れない）
  const knownSettings = new Set([
    'number', 'relativenumber', 'cursorline', 'cursorcolumn', 'wrap', 'linebreak',
    'showmatch', 'showcmd', 'showmode', 'ruler', 'laststatus', 'cmdheight',
    'scrolloff', 'sidescrolloff', 'signcolumn', 'colorcolumn', 'list',
    'expandtab', 'tabstop', 'shiftwidth', 'softtabstop', 'autoindent', 'smartindent',
    'shiftround', 'breakindent', 'hlsearch', 'incsearch', 'ignorecase', 'smartcase',
    'wrapscan', 'inccommand', 'clipboard', 'backspace', 'mouse', 'virtualedit',
    'termguicolors', 'background', 'splitbelow', 'splitright', 'pumheight', 'belloff',
    'title', 'backup', 'backupdir', 'swapfile', 'directory', 'undofile', 'undodir',
    'undolevels', 'updatetime', 'completeopt', 'wildmenu', 'wildmode', 'wildignorecase',
    'fileencoding', 'fileencodings', 'fileformat', 'fileformats', 'encoding',
    'history', 'synmaxcol', 'timeoutlen', 'ttimeoutlen', 'lazyredraw', 'autochdir'
  ]);
  
  // Helper: Convert packer options to lazy options
  function convertPackerToLazyOptions(opts) {
    if (!opts) return '';
    // run -> build
    opts = opts.replace(/\brun\s*=/, 'build =');
    // requires -> dependencies
    opts = opts.replace(/\brequires\s*=/, 'dependencies =');
    // after -> dependencies (approximate)
    opts = opts.replace(/\bafter\s*=/, 'dependencies =');
    // opt -> lazy
    opts = opts.replace(/\bopt\s*=\s*true/, 'lazy = true');
    return opts;
  }
  
  // Helper: Parse packer use() call
  function parsePackerUse(useContent) {
    const trimmed = useContent.trim();
    
    // Simple string: use("user/repo")
    const simpleMatch = /^["']([^"']+)["']$/.exec(trimmed);
    if (simpleMatch) {
      return { name: simpleMatch[1], options: '', expanded: false };
    }
    
    // Table format: use({ "user/repo", ... })
    const tableMatch = /^\{\s*["']([^"']+)["']\s*,?\s*([\s\S]*)\}$/.exec(trimmed);
    if (tableMatch) {
      const name = tableMatch[1];
      let opts = tableMatch[2].trim();
      if (opts.endsWith(',')) opts = opts.slice(0, -1).trim();
      opts = convertPackerToLazyOptions(opts);
      return { name, options: opts, expanded: false };
    }
    
    return null;
  }
  
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();
    
    // Skip empty lines
    if (trimmed === '') {
      continue;
    }
    
    // Skip all comments (don't add to custom)
    if (trimmed.startsWith('--')) {
      continue;
    }
    
    // ============================================================
    // Packer bootstrap detection
    // ============================================================
    if (/local\s+install_path\s*=.*packer/.test(trimmed) || 
        /local\s+fn\s*=\s*vim\.fn/.test(trimmed)) {
      inPackerBootstrap = true;
      continue;
    }
    
    // Skip the `end` after vim.cmd("packadd packer.nvim")
    if (inPackerBootstrap && /vim\.cmd.*packadd\s+packer/.test(trimmed)) {
      // Continue bootstrap mode to skip the following `end`
      continue;
    }
    
    // End of packer bootstrap (the `end` of the if block)
    if (inPackerBootstrap && trimmed === 'end') {
      inPackerBootstrap = false;
      continue;
    }
    
    if (inPackerBootstrap) {
      continue;
    }
    
    // ============================================================
    // Packer setup detection
    // ============================================================
    if (/require\s*\(\s*["']packer["']\s*\)\s*\.startup\s*\(/.test(trimmed)) {
      inPackerSetup = true;
      result.sourceFormat = 'packer';
      packerDepth = 0;
      for (const c of trimmed) {
        if (c === '(') packerDepth++;
        if (c === ')') packerDepth--;
      }
      continue;
    }
    
    if (inPackerSetup) {
      // Track parentheses depth
      let prevDepth = packerDepth;
      for (const c of trimmed) {
        if (c === '(') packerDepth++;
        if (c === ')') packerDepth--;
      }
      
      // Detect use() calls
      // Single line: use("plugin") or use({ "plugin", ... })
      const singleUseMatch = /^use\s*\(\s*([\s\S]+)\s*\)$/.exec(trimmed);
      if (singleUseMatch) {
        const plugin = parsePackerUse(singleUseMatch[1]);
        if (plugin) {
          result.plugins.push(plugin);
        }
        continue;
      }
      
      // Multi-line use() start
      const useStartMatch = /^use\s*\(\s*\{\s*["']([^"']+)["']\s*,?\s*(.*)$/.exec(trimmed);
      if (useStartMatch) {
        currentPlugin = { name: useStartMatch[1], options: '', expanded: false };
        packerUseLines = [];
        if (useStartMatch[2] && useStartMatch[2].trim()) {
          packerUseLines.push(useStartMatch[2].trim());
        }
        continue;
      }
      
      // Inside multi-line use()
      if (currentPlugin) {
        // End of use()
        if (/^\}\s*\)/.test(trimmed)) {
          let opts = packerUseLines.join('\n').replace(/,\s*$/, '');
          opts = convertPackerToLazyOptions(opts);
          currentPlugin.options = opts;
          result.plugins.push(currentPlugin);
          currentPlugin = null;
          packerUseLines = [];
          continue;
        }
        // Collect content
        if (trimmed !== '{' && trimmed !== '}') {
          packerUseLines.push(trimmed);
        }
        continue;
      }
      
      // End of packer.startup - also match standalone "end)"
      if (packerDepth <= 0 || /^end\s*\)?$/.test(trimmed)) {
        inPackerSetup = false;
        currentPlugin = null;
        continue;  // Skip this line (don't add to custom)
      }
      continue;
    }
    
    // ============================================================
    // Lazy.nvim bootstrap detection
    // ============================================================
    if (/local\s+lazypath\s*=/.test(trimmed)) {
      inLazyBootstrap = true;
      continue;
    }
    
    // Detect lazy.nvim bootstrap end
    if (inLazyBootstrap && /vim\.opt\.rtp:prepend/.test(trimmed)) {
      inLazyBootstrap = false;
      continue;
    }
    
    // Skip lazy bootstrap lines
    if (inLazyBootstrap) {
      continue;
    }
    
    // Skip "local o = vim.opt"
    if (/^local\s+o\s*=\s*vim\.opt/.test(trimmed)) {
      continue;
    }
    
    // ============================================================
    // Lazy.nvim setup detection
    // ============================================================
    if (/require\s*\(\s*["']lazy["']\s*\)\s*\.setup\s*\(/.test(trimmed)) {
      inLazySetup = true;
      result.sourceFormat = 'lazy';
      lazyDepth = 0;
      for (const c of trimmed) {
        if (c === '{') lazyDepth++;
        if (c === '}') lazyDepth--;
      }
      continue;
    }
    
    // Inside lazy.setup
    if (inLazySetup) {
      let prevDepth = lazyDepth;
      // Remove inline comments before counting braces
      let codeOnly = trimmed;
      const commentIdx = codeOnly.indexOf('--');
      if (commentIdx >= 0) {
        // Check if '--' is inside a string
        const beforeComment = codeOnly.substring(0, commentIdx);
        const singleQuotes = (beforeComment.match(/'/g) || []).length;
        const doubleQuotes = (beforeComment.match(/"/g) || []).length;
        if (singleQuotes % 2 === 0 && doubleQuotes % 2 === 0) {
          codeOnly = beforeComment;
        }
      }
      for (const c of codeOnly) {
        if (c === '{') lazyDepth++;
        if (c === '}') lazyDepth--;
      }
      
      // Detect plugin name (string in quotes) - allow inline comments
      const codeForName = trimmed.replace(/\s*--.*$/, ''); // Remove inline comment
      const nameMatch = /^['"]([^'"]+)['"],?\s*$/.exec(codeForName);
      if (nameMatch && currentPlugin && !currentPlugin.name) {
        currentPlugin.name = nameMatch[1];
        continue;
      }
      
      // Detect plugin start - opening brace
      if (trimmed === '{' && lazyDepth === 2 && prevDepth === 1) {
        if (currentPlugin && currentPlugin.name) {
          result.plugins.push(currentPlugin);
        }
        currentPlugin = { name: '', options: '', expanded: false };
        pluginLines = [];
        continue;
      }
      
      // Detect single-line plugin
      const singleLineMatch = /^\{\s*['"]([^'"]+)['"](.*)\}[,]?\s*$/.exec(trimmed);
      if (singleLineMatch && prevDepth === 1) {
        const pluginName = singleLineMatch[1];
        let opts = singleLineMatch[2].trim();
        if (opts.startsWith(',')) opts = opts.slice(1).trim();
        if (opts.endsWith(',')) opts = opts.slice(0, -1).trim();
        result.plugins.push({ name: pluginName, options: opts, expanded: false });
        continue;
      }
      
      // Detect inline plugin start
      const inlineMatch = /^\{\s*['"]([^'"]+)['"],?\s*(.*)$/.exec(trimmed);
      if (inlineMatch && prevDepth === 1 && lazyDepth >= 2) {
        if (currentPlugin && currentPlugin.name) {
          result.plugins.push(currentPlugin);
        }
        currentPlugin = { name: inlineMatch[1], options: '', expanded: false };
        pluginLines = [];
        if (inlineMatch[2] && inlineMatch[2].trim()) {
          pluginLines.push(inlineMatch[2].trim());
        }
        continue;
      }
      
      // Collect plugin content
      if (currentPlugin && lazyDepth >= 2) {
        if (trimmed !== '{' && trimmed !== '}' && trimmed !== '},') {
          pluginLines.push(trimmed);
        }
      }
      
      // Plugin end
      if (currentPlugin && lazyDepth === 1 && prevDepth === 2) {
        if (currentPlugin.name) {
          currentPlugin.options = pluginLines.join('\n').replace(/,\s*$/, '');
          result.plugins.push(currentPlugin);
        }
        currentPlugin = null;
        pluginLines = [];
      }
      
      // lazy.setup end
      if (lazyDepth <= 0) {
        inLazySetup = false;
        if (currentPlugin && currentPlugin.name) {
          currentPlugin.options = pluginLines.join('\n').replace(/,\s*$/, '');
          result.plugins.push(currentPlugin);
        }
        currentPlugin = null;
      }
      continue;
    }
    
    // Parse vim.opt.xxx = value OR o.xxx = value
    const optMatch = /^(?:vim\.opt|o)\.(\w+)\s*=\s*(.+)$/.exec(trimmed);
    if (optMatch) {
      const [, key, rawValue] = optMatch;
      let value = rawValue.trim();
      
      // Remove trailing comment
      const commentIdx = value.indexOf(' --');
      if (commentIdx > 0) {
        value = value.slice(0, commentIdx).trim();
      }
      
      // Complex values go to custom (tables, functions, vim.* calls)
      if (value.startsWith('{') || value.includes('[[') || value.includes('vim.') || value.includes('function')) {
        customLines.push(line);
        continue;
      }
      
      // Parse simple values
      if (value === 'true') {
        result.settings[key] = true;
      } else if (value === 'false') {
        result.settings[key] = false;
      } else if (/^\d+$/.test(value)) {
        result.settings[key] = parseInt(value);
      } else if ((value.startsWith('"') && value.endsWith('"')) || 
                 (value.startsWith("'") && value.endsWith("'"))) {
        result.settings[key] = value.slice(1, -1);
      }
      continue;
    }
    
    // vim.opt method calls (like :append) go to custom
    if (/^(?:vim\.opt|o)\.\w+:/.test(trimmed)) {
      customLines.push(line);
      continue;
    }
    
    // vim.g settings go to custom
    if (/^vim\.g\.\w+\s*=/.test(trimmed)) {
      customLines.push(line);
      continue;
    }
    
    // Parse colorscheme from vim.cmd
    const colorschemeMatch = /^vim\.cmd\s*\(\s*\[\[colorscheme\s+(\S+)\]\]\s*\)/.exec(trimmed) ||
                             /^vim\.cmd\s*\(\s*["']colorscheme\s+(\S+)["']\s*\)/.exec(trimmed) ||
                             /^vim\.cmd\s*\[\[colorscheme\s+(\S+)\]\]/.exec(trimmed);
    if (colorschemeMatch) {
      result.settings['colorscheme'] = colorschemeMatch[1];
      continue;
    }
    
    // Skip 'end' keyword only at top level (not inside functions)
    // Actually, let's keep 'end' in custom code for proper function definitions
    
    // Everything else that's not recognized goes to custom
    // But only if it looks like actual code (not just settings we don't understand)
    if (!knownSettings.has(trimmed.split(/[=\s]/)[0].replace(/^(?:vim\.opt|o)\./, ''))) {
      customLines.push(line);
    }
  }
  
  // Clean up custom lines
  let customText = customLines.join('\n');
  customText = customText.replace(/^\n+/, '').replace(/\n+$/, '').replace(/\n{3,}/g, '\n\n');
  result.custom = customText;
  
  return result;
}

// ============================================================
// Settings Configuration (vim.opt)
// Neovimの実際のデフォルト値を使用
// ============================================================
const SETTINGS = {
  display: {
    name: 'Display',
    items: [
      { id: 'number', label: 'Line Numbers', type: 'bool', default: false, desc: '行番号を表示' },
      { id: 'relativenumber', label: 'Relative Numbers', type: 'bool', default: false, desc: '相対行番号を表示' },
      { id: 'cursorline', label: 'Cursor Line', type: 'bool', default: false, desc: 'カーソル行をハイライト' },
      { id: 'cursorcolumn', label: 'Cursor Column', type: 'bool', default: false, desc: 'カーソル列をハイライト' },
      { id: 'wrap', label: 'Word Wrap', type: 'bool', default: true, desc: '長い行を折り返す' },
      { id: 'linebreak', label: 'Line Break', type: 'bool', default: false, desc: '単語の途中で折り返さない' },
      { id: 'showmatch', label: 'Match Brackets', type: 'bool', default: false, desc: '対応する括弧をハイライト' },
      { id: 'showcmd', label: 'Show Command', type: 'bool', default: true, desc: '入力中のコマンドを表示' },
      { id: 'showmode', label: 'Show Mode', type: 'bool', default: true, desc: '現在のモードを表示' },
      { id: 'ruler', label: 'Ruler', type: 'bool', default: true, desc: 'カーソル位置を表示' },
      { id: 'laststatus', label: 'Status Line', type: 'select', default: '2', options: [['0', 'Never'], ['1', 'Multi Window'], ['2', 'Always'], ['3', 'Global']], desc: 'ステータスライン表示' },
      { id: 'cmdheight', label: 'Command Height', type: 'number', default: 1, min: 0, max: 10, desc: 'コマンドラインの高さ' },
      { id: 'scrolloff', label: 'Scroll Offset', type: 'number', default: 0, min: 0, max: 999, desc: 'スクロール時の余白行数' },
      { id: 'sidescrolloff', label: 'Side Scroll Offset', type: 'number', default: 0, min: 0, max: 999, desc: '横スクロール時の余白' },
      { id: 'signcolumn', label: 'Sign Column', type: 'select', default: 'auto', options: [['auto', 'Auto'], ['yes', 'Always'], ['no', 'Never']], desc: 'サイン列の表示' },
      { id: 'colorcolumn', label: 'Color Column', type: 'number', default: 0, min: 0, max: 999, desc: '色付き縦線の位置(0=無効)' },
      { id: 'list', label: 'Show Whitespace', type: 'bool', default: false, desc: '不可視文字を表示' },
    ]
  },
  indent: {
    name: 'Indent',
    items: [
      { id: 'expandtab', label: 'Expand Tab', type: 'bool', default: false, desc: 'タブをスペースに変換' },
      { id: 'tabstop', label: 'Tab Width', type: 'number', default: 8, min: 1, max: 32, desc: 'タブの表示幅' },
      { id: 'shiftwidth', label: 'Shift Width', type: 'number', default: 8, min: 0, max: 32, desc: 'インデント幅(0=tabstop)' },
      { id: 'softtabstop', label: 'Soft Tab', type: 'number', default: 0, min: -1, max: 32, desc: 'Tab/BSでの空白数' },
      { id: 'autoindent', label: 'Auto Indent', type: 'bool', default: true, desc: '新行で前行のインデント継続' },
      { id: 'smartindent', label: 'Smart Indent', type: 'bool', default: false, desc: 'スマートインデント' },
      { id: 'shiftround', label: 'Shift Round', type: 'bool', default: false, desc: 'インデントをshiftwidthの倍数に' },
      { id: 'breakindent', label: 'Break Indent', type: 'bool', default: false, desc: '折り返し行もインデント' },
    ]
  },
  search: {
    name: 'Search',
    items: [
      { id: 'hlsearch', label: 'Highlight Search', type: 'bool', default: true, desc: '検索結果をハイライト' },
      { id: 'incsearch', label: 'Incremental Search', type: 'bool', default: true, desc: '入力中に検索を実行' },
      { id: 'ignorecase', label: 'Ignore Case', type: 'bool', default: false, desc: '大文字小文字を区別しない' },
      { id: 'smartcase', label: 'Smart Case', type: 'bool', default: false, desc: '大文字を含むと区別する' },
      { id: 'wrapscan', label: 'Wrap Scan', type: 'bool', default: true, desc: 'ファイル末尾で先頭に戻る' },
      { id: 'inccommand', label: 'Inc Command', type: 'select', default: 'nosplit', options: [['', 'Disabled'], ['nosplit', 'No Split'], ['split', 'Split']], desc: '置換プレビュー' },
    ]
  },
  edit: {
    name: 'Edit',
    items: [
      { id: 'clipboard', label: 'Clipboard', type: 'select', default: '', options: [['', 'Disabled'], ['unnamed', 'Primary'], ['unnamedplus', 'System']], desc: 'システムクリップボード連携' },
      { id: 'backspace', label: 'Backspace', type: 'select', default: 'indent,eol,start', options: [['indent,eol,start', 'All'], ['indent,eol', 'Indent+EOL']], desc: 'BSキーの動作' },
      { id: 'mouse', label: 'Mouse', type: 'select', default: 'nvi', options: [['', 'Disabled'], ['a', 'All'], ['n', 'Normal'], ['v', 'Visual'], ['nvi', 'Normal+Visual+Insert']], desc: 'マウスサポート' },
      { id: 'virtualedit', label: 'Virtual Edit', type: 'select', default: '', options: [['', 'Disabled'], ['block', 'Block'], ['all', 'All']], desc: '仮想編集モード' },
    ]
  },
  appearance: {
    name: 'Appearance',
    items: [
      { id: 'colorscheme', label: 'Color Scheme', type: 'colorscheme', default: '', desc: 'カラースキーム' },
      { id: 'termguicolors', label: 'True Color', type: 'bool', default: false, desc: '24bitカラーを使用' },
      { id: 'background', label: 'Background', type: 'select', default: 'dark', options: [['dark', 'Dark'], ['light', 'Light']], desc: '背景色のタイプ' },
    ]
  },
  ui: {
    name: 'UI',
    items: [
      { id: 'splitbelow', label: 'Split Below', type: 'bool', default: false, desc: '横分割は下に開く' },
      { id: 'splitright', label: 'Split Right', type: 'bool', default: false, desc: '縦分割は右に開く' },
      { id: 'pumheight', label: 'Popup Height', type: 'number', default: 0, min: 0, max: 50, desc: 'ポップアップメニューの高さ(0=無制限)' },
      { id: 'belloff', label: 'Bell Off', type: 'select', default: 'all', options: [['', 'None'], ['all', 'All']], desc: 'ベル音を無効化' },
      { id: 'title', label: 'Window Title', type: 'bool', default: false, desc: 'ウィンドウタイトルを設定' },
    ]
  },
  backup: {
    name: 'Backup',
    items: [
      { id: 'backup', label: 'Backup', type: 'bool', default: false, desc: 'バックアップファイルを作成' },
      { id: 'backupdir', label: 'Backup Dir', type: 'text', default: '', desc: '保存先 (例: ~/.local/state/nvim/backup//)' },
      { id: 'swapfile', label: 'Swap File', type: 'bool', default: true, desc: 'スワップファイルを作成' },
      { id: 'directory', label: 'Swap Dir', type: 'text', default: '', desc: '保存先 (例: ~/.local/state/nvim/swap//)' },
      { id: 'undofile', label: 'Undo File', type: 'bool', default: false, desc: 'Undoファイルを永続化' },
      { id: 'undodir', label: 'Undo Dir', type: 'text', default: '', desc: '保存先 (例: ~/.local/state/nvim/undo//)' },
      { id: 'undolevels', label: 'Undo Levels', type: 'number', default: 1000, min: 0, max: 10000, desc: 'Undo履歴の最大数' },
      { id: 'updatetime', label: 'Update Time', type: 'number', default: 4000, min: 0, max: 10000, desc: '自動保存の間隔(ms)' },
    ]
  },
  completion: {
    name: 'Completion',
    items: [
      { id: 'completeopt', label: 'Complete Options', type: 'select', default: 'menu,preview', options: [['menu,preview', 'Menu+Preview'], ['menu,menuone,noselect', 'Modern'], ['menuone,noinsert,noselect', 'LSP']], desc: '補完メニューの動作' },
      { id: 'wildmenu', label: 'Wild Menu', type: 'bool', default: true, desc: 'コマンド補完メニュー表示' },
      { id: 'wildmode', label: 'Wild Mode', type: 'select', default: 'full', options: [['full', 'Full'], ['longest:full,full', 'Longest+Full']], desc: 'コマンド補完の動作' },
      { id: 'wildignorecase', label: 'Wild Ignore Case', type: 'bool', default: false, desc: 'ファイル補完で大小区別なし' },
    ]
  },
  encoding: {
    name: 'Encoding',
    items: [
      { id: 'fileencoding', label: 'File Encoding', type: 'select', default: 'utf-8', options: [['utf-8', 'UTF-8'], ['cp932', 'CP932'], ['euc-jp', 'EUC-JP']], desc: 'ファイルのエンコーディング' },
      { id: 'fileencodings', label: 'File Encodings', type: 'select', default: 'ucs-bom,utf-8,default,latin1', options: [['ucs-bom,utf-8,default,latin1', 'Default'], ['utf-8,cp932,euc-jp', 'Japanese'], ['utf-8', 'UTF-8 Only']], desc: '自動検出の順序' },
      { id: 'fileformat', label: 'File Format', type: 'select', default: 'unix', options: [['unix', 'Unix (LF)'], ['dos', 'DOS (CRLF)']], desc: '改行コード' },
      { id: 'fileformats', label: 'File Formats', type: 'select', default: 'unix,dos', options: [['unix,dos', 'Unix+DOS'], ['unix', 'Unix Only']], desc: '自動検出の順序' },
    ]
  },
  performance: {
    name: 'Performance',
    items: [
      { id: 'history', label: 'History Size', type: 'number', default: 10000, min: 0, max: 100000, desc: 'コマンド履歴の数' },
      { id: 'synmaxcol', label: 'Syntax Max Col', type: 'number', default: 3000, min: 0, max: 99999, desc: 'シンタックス解析の最大列' },
      { id: 'timeoutlen', label: 'Mapping Timeout', type: 'number', default: 1000, min: 0, max: 10000, desc: 'マッピングタイムアウト(ms)' },
      { id: 'ttimeoutlen', label: 'Key Code Timeout', type: 'number', default: 50, min: -1, max: 1000, desc: 'キーコードタイムアウト(ms)' },
      { id: 'lazyredraw', label: 'Lazy Redraw', type: 'bool', default: false, desc: 'マクロ実行中は再描画しない' },
    ]
  },
};

// ============================================================
// Plugin Catalog
// ============================================================
const PLUGIN_CATALOG = {
  ui: {
    name: 'UI',
    plugins: [
      { name: 'nvim-lualine/lualine.nvim', desc: 'ステータスライン', config: `opts = { options = { theme = "auto" } }` },
      { name: 'akinsho/bufferline.nvim', desc: 'バッファタブ', config: `dependencies = { "nvim-tree/nvim-web-devicons" },\n  opts = {}` },
      { name: 'nvim-tree/nvim-tree.lua', desc: 'ファイラー', config: `dependencies = { "nvim-tree/nvim-web-devicons" },\n  opts = {}` },
      { name: 'nvim-neo-tree/neo-tree.nvim', desc: 'モダンファイラー', config: `branch = "v3.x",\n  dependencies = { "nvim-lua/plenary.nvim", "nvim-tree/nvim-web-devicons", "MunifTanjim/nui.nvim" }` },
      { name: 'lukas-reineke/indent-blankline.nvim', desc: 'インデントガイド', config: `main = "ibl",\n  opts = {}` },
      { name: 'folke/which-key.nvim', desc: 'キーバインドヘルプ', config: `event = "VeryLazy",\n  opts = {}` },
      { name: 'nvim-tree/nvim-web-devicons', desc: 'ファイルアイコン', config: `opts = {}` },
      { name: 'goolord/alpha-nvim', desc: 'スタートスクリーン', config: `dependencies = { "nvim-tree/nvim-web-devicons" }` },
    ]
  },
  editor: {
    name: 'Editor',
    plugins: [
      { name: 'numToStr/Comment.nvim', desc: 'コメント操作', config: `opts = {}` },
      { name: 'windwp/nvim-autopairs', desc: '括弧自動補完', config: `event = "InsertEnter",\n  opts = {}` },
      { name: 'kylechui/nvim-surround', desc: '囲み文字操作', config: `event = "VeryLazy",\n  opts = {}` },
      { name: 'ggandor/leap.nvim', desc: '高速移動', config: `config = function() require("leap").add_default_mappings() end` },
      { name: 'folke/flash.nvim', desc: 'モーション強化', config: `event = "VeryLazy",\n  opts = {}` },
      { name: 'RRethy/vim-illuminate', desc: '同一単語ハイライト', config: `` },
    ]
  },
  search: {
    name: 'Search',
    plugins: [
      { name: 'nvim-telescope/telescope.nvim', desc: 'ファジーファインダ', config: `tag = "0.1.8",\n  dependencies = { "nvim-lua/plenary.nvim" }` },
      { name: 'ibhagwan/fzf-lua', desc: 'FZF統合', config: `dependencies = { "nvim-tree/nvim-web-devicons" }` },
    ]
  },
  git: {
    name: 'Git',
    plugins: [
      { name: 'lewis6991/gitsigns.nvim', desc: 'Git差分表示', config: `opts = {}` },
      { name: 'tpope/vim-fugitive', desc: 'Git操作', config: `` },
      { name: 'sindrets/diffview.nvim', desc: 'Diff表示', config: `` },
      { name: 'kdheepak/lazygit.nvim', desc: 'LazyGit統合', config: `dependencies = { "nvim-lua/plenary.nvim" }` },
    ]
  },
  lsp: {
    name: 'LSP',
    plugins: [
      { name: 'neovim/nvim-lspconfig', desc: 'LSP設定', config: `` },
      { name: 'williamboman/mason.nvim', desc: 'LSPインストーラ', config: `opts = {}` },
      { name: 'williamboman/mason-lspconfig.nvim', desc: 'Mason-LSP連携', config: `opts = {}` },
      { name: 'folke/trouble.nvim', desc: '診断リスト', config: `opts = {}` },
      { name: 'j-hui/fidget.nvim', desc: 'LSP進捗表示', config: `opts = {}` },
    ]
  },
  completion: {
    name: 'Completion',
    plugins: [
      { name: 'hrsh7th/nvim-cmp', desc: '補完エンジン', config: `` },
      { name: 'hrsh7th/cmp-nvim-lsp', desc: 'LSP補完ソース', config: `` },
      { name: 'hrsh7th/cmp-buffer', desc: 'バッファ補完', config: `` },
      { name: 'hrsh7th/cmp-path', desc: 'パス補完', config: `` },
      { name: 'L3MON4D3/LuaSnip', desc: 'スニペットエンジン', config: `version = "v2.*"` },
      { name: 'saadparwaiz1/cmp_luasnip', desc: 'LuaSnip補完', config: `` },
    ]
  },
  syntax: {
    name: 'Syntax',
    plugins: [
      { name: 'nvim-treesitter/nvim-treesitter', desc: '構文解析', config: `build = ":TSUpdate",\n  opts = { highlight = { enable = true }, indent = { enable = true } }` },
      { name: 'nvim-treesitter/nvim-treesitter-textobjects', desc: 'テキストオブジェクト', config: `` },
      { name: 'windwp/nvim-ts-autotag', desc: 'タグ自動閉じ', config: `opts = {}` },
    ]
  },
  colorscheme: {
    name: 'Colorscheme',
    plugins: [
      { name: 'folke/tokyonight.nvim', desc: 'Tokyo Night', config: `lazy = false,\n  priority = 1000` },
      { name: 'catppuccin/nvim', desc: 'Catppuccin', config: `name = "catppuccin",\n  priority = 1000` },
      { name: 'rebelot/kanagawa.nvim', desc: 'Kanagawa', config: `priority = 1000` },
      { name: 'EdenEast/nightfox.nvim', desc: 'Nightfox', config: `priority = 1000` },
      { name: 'sainnhe/gruvbox-material', desc: 'Gruvbox Material', config: `priority = 1000` },
    ]
  },
  util: {
    name: 'Utility',
    plugins: [
      { name: 'akinsho/toggleterm.nvim', desc: 'ターミナル', config: `version = "*",\n  opts = {}` },
      { name: 'folke/todo-comments.nvim', desc: 'TODO強調', config: `dependencies = { "nvim-lua/plenary.nvim" },\n  opts = {}` },
      { name: 'folke/noice.nvim', desc: 'UI強化', config: `event = "VeryLazy",\n  dependencies = { "MunifTanjim/nui.nvim", "rcarriga/nvim-notify" }` },
      { name: 'nvim-lua/plenary.nvim', desc: 'ユーティリティ', config: `` },
    ]
  },
};

// ============================================================
// State
// ============================================================
let settingValues = {};
let plugins = [];
let customCode = '';
let currentTab = 'settings';
let currentCategory = 'display';
let searchQuery = '';
let catalogCategory = 'ui';
let selectedCatalogPlugins = new Set();
let pluginStatus = {};

// ============================================================
// Initialize
// ============================================================
async function init() {
  console.log('=== init called ===');
  await initTauri();
  console.log('After initTauri - isTauri:', isTauri);
  initSettings();
  
  // Load existing config
  await loadExistingConfig();
  console.log('After loadExistingConfig');
  
  renderTabs();
  renderCategories();
  renderSettings();
  renderPlugins();
  setupEventListeners();
  updateSettingsCount();
  console.log('=== init complete ===');
}

async function loadExistingConfig() {
  console.log('=== loadExistingConfig called ===');
  console.log('isTauri:', isTauri);
  console.log('invoke:', invoke);
  
  if (isTauri && invoke) {
    try {
      console.log('Calling get_config_info...');
      const info = await invoke('get_config_info');
      console.log('Config info:', info);
      configPath = info.path;
      
      if (info.exists && info.content) {
        console.log('Config exists, parsing...');
        console.log('Content length:', info.content.length);
        const parsed = parseInitLua(info.content);
        console.log('Parsed settings:', Object.keys(parsed.settings).length);
        console.log('Parsed plugins:', parsed.plugins.length);
        console.log('Source format:', parsed.sourceFormat);
        
        // Apply settings
        for (const [key, value] of Object.entries(parsed.settings)) {
          if (settingValues.hasOwnProperty(key)) {
            settingValues[key] = value;
          }
        }
        
        // Apply plugins
        plugins = parsed.plugins;
        
        // Apply custom code
        customCode = parsed.custom;
        const customEl = document.getElementById('custom-code');
        if (customEl) customEl.value = customCode;
        
        // Notify if packer format was detected
        if (parsed.sourceFormat === 'packer') {
          setStatus(`Loaded (packer→lazy): ${configPath}`, 'success');
          showPackerMigrationNotice();
        } else {
          setStatus(`Loaded: ${configPath}`, 'success');
        }
      } else {
        console.log('Config does not exist or is empty');
        setStatus(`New config: ${configPath}`, '');
      }
    } catch (e) {
      console.error('Failed to load config:', e);
      setStatus(`Error loading config: ${e}`, 'error');
    }
  } else {
    console.log('Not in Tauri mode, skipping config load');
    setStatus('Browser mode - no config loaded', '');
  }
}

// Packer migration notice
function showPackerMigrationNotice() {
  const notice = document.createElement('div');
  notice.id = 'packer-notice';
  notice.innerHTML = `
    <div class="notice-content">
      <div class="notice-icon">⚠️</div>
      <div class="notice-text">
        <strong>packer.nvim形式を検出しました</strong>
        <p>保存時にlazy.nvim形式に変換されます。</p>
        <p><small>packer.nvimは2023年8月に開発終了しました。</small></p>
      </div>
      <button class="notice-close" onclick="this.parentElement.parentElement.remove()">✕</button>
    </div>
  `;
  document.body.appendChild(notice);
  
  // Auto-hide after 10 seconds
  setTimeout(() => {
    if (notice.parentElement) {
      notice.remove();
    }
  }, 10000);
}

function initSettings() {
  settingValues = {};
  for (const cat of Object.values(SETTINGS)) {
    for (const item of cat.items) {
      settingValues[item.id] = item.default;
    }
  }
}

function updateSettingsCount() {
  let count = 0;
  for (const cat of Object.values(SETTINGS)) {
    count += cat.items.length;
  }
  document.getElementById('settings-count').textContent = `${count} settings, ${plugins.length} plugins`;
}

// ============================================================
// Tab Management
// ============================================================
function renderTabs() {
  document.querySelectorAll('#tab-bar .tab-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.tab === currentTab);
  });
  
  document.querySelectorAll('.tab-content').forEach(content => {
    content.classList.toggle('active', content.id === `tab-${currentTab}`);
  });
  
  // Show/hide sidebar (only for settings tab)
  const sidebar = document.getElementById('sidebar');
  if (sidebar) {
    sidebar.style.display = currentTab === 'settings' ? 'flex' : 'none';
  }
}

function switchTab(tab) {
  currentTab = tab;
  renderTabs();
  
  // タブに応じて内容を更新
  if (tab === 'settings') {
    renderCategories();
    renderSettings();
  } else if (tab === 'plugins') {
    renderPlugins();
  } else if (tab === 'custom') {
    const customEl = document.getElementById('custom-code');
    if (customEl) {
      customEl.value = customCode;
    }
  }
}

// ============================================================
// Settings Tab
// ============================================================
function renderCategories() {
  const list = document.getElementById('category-list');
  list.innerHTML = '';
  
  for (const [key, cat] of Object.entries(SETTINGS)) {
    const btn = document.createElement('button');
    btn.className = `cat-btn ${key === currentCategory ? 'active' : ''}`;
    btn.textContent = cat.name;
    btn.onclick = () => selectCategory(key);
    list.appendChild(btn);
  }
}

function selectCategory(key) {
  currentCategory = key;
  searchQuery = '';
  document.getElementById('search-input').value = '';
  renderCategories();
  renderSettings();
}

function filterSettings() {
  const query = searchQuery.toLowerCase();
  const results = [];
  
  for (const [catKey, cat] of Object.entries(SETTINGS)) {
    for (const item of cat.items) {
      if (item.label.toLowerCase().includes(query) || 
          item.id.toLowerCase().includes(query) ||
          item.desc.toLowerCase().includes(query)) {
        results.push({ ...item, category: cat.name });
      }
    }
  }
  return results;
}

function renderSettings() {
  const list = document.getElementById('settings-list');
  list.innerHTML = '';
  
  let items, title;
  
  if (searchQuery) {
    items = filterSettings();
    title = `Search Results (${items.length})`;
  } else {
    const cat = SETTINGS[currentCategory];
    items = cat.items;
    title = `${cat.name} Settings`;
  }
  
  document.getElementById('content-title').textContent = title;
  
  if (items.length === 0) {
    list.innerHTML = '<div class="no-results">No settings found</div>';
    return;
  }
  
  for (const item of items) {
    const row = document.createElement('div');
    row.className = 'setting-row';
    
    let control;
    if (item.type === 'bool') control = createToggle(item);
    else if (item.type === 'number') control = createNumber(item);
    else if (item.type === 'select') control = createSelect(item);
    else if (item.type === 'text') control = createText(item);
    else if (item.type === 'colorscheme') control = createColorscheme(item);
    
    const info = document.createElement('div');
    info.className = 'setting-info';
    
    const labelRow = document.createElement('div');
    labelRow.className = 'setting-label-row';
    
    const label = document.createElement('span');
    label.className = 'setting-label';
    label.textContent = item.label;
    
    const id = document.createElement('span');
    id.className = 'setting-id';
    id.textContent = item.id;
    
    labelRow.appendChild(label);
    labelRow.appendChild(id);
    
    if (item.category) {
      const badge = document.createElement('span');
      badge.className = 'setting-badge';
      badge.textContent = item.category;
      labelRow.appendChild(badge);
    }
    
    const desc = document.createElement('div');
    desc.className = 'setting-desc';
    desc.textContent = item.desc;
    
    info.appendChild(labelRow);
    info.appendChild(desc);
    
    row.appendChild(control);
    row.appendChild(info);
    list.appendChild(row);
  }
}

function createToggle(item) {
  const wrap = document.createElement('label');
  wrap.className = 'toggle setting-control';
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.checked = settingValues[item.id];
  input.onchange = () => { settingValues[item.id] = input.checked; };
  const slider = document.createElement('span');
  slider.className = 'toggle-slider';
  wrap.appendChild(input);
  wrap.appendChild(slider);
  return wrap;
}

function createNumber(item) {
  const input = document.createElement('input');
  input.type = 'number';
  input.className = 'number-input setting-control';
  input.value = settingValues[item.id];
  input.min = item.min;
  input.max = item.max;
  input.oninput = () => {
    let v = parseInt(input.value);
    if (!isNaN(v)) {
      v = Math.max(item.min, Math.min(item.max, v));
      settingValues[item.id] = v;
    }
  };
  input.onblur = () => {
    let v = parseInt(input.value) || item.default;
    v = Math.max(item.min, Math.min(item.max, v));
    settingValues[item.id] = v;
    input.value = v;
  };
  return input;
}

function createSelect(item) {
  const wrap = document.createElement('div');
  wrap.className = 'select-wrap setting-control';
  const select = document.createElement('select');
  select.className = 'select-input';
  for (const [val, label] of item.options) {
    const opt = document.createElement('option');
    opt.value = val;
    opt.textContent = label;
    opt.selected = settingValues[item.id] === val;
    select.appendChild(opt);
  }
  select.onchange = () => { settingValues[item.id] = select.value; };
  wrap.appendChild(select);
  return wrap;
}

function createText(item) {
  const input = document.createElement('input');
  input.type = 'text';
  input.className = 'text-input setting-control';
  input.value = settingValues[item.id];
  input.placeholder = item.desc.match(/例: ([^)]+)/)?.[1] || '';
  input.oninput = () => { settingValues[item.id] = input.value; };
  return input;
}

// Colorscheme options (Neovim built-in only)
const COLORSCHEME_OPTIONS = [
  { value: '', label: '-- Default --' },
  { value: 'default', label: 'default' },
  { value: 'vim', label: 'vim' },
  { value: 'blue', label: 'blue' },
  { value: 'darkblue', label: 'darkblue' },
  { value: 'delek', label: 'delek' },
  { value: 'desert', label: 'desert' },
  { value: 'elflord', label: 'elflord' },
  { value: 'evening', label: 'evening' },
  { value: 'habamax', label: 'habamax' },
  { value: 'industry', label: 'industry' },
  { value: 'koehler', label: 'koehler' },
  { value: 'lunaperche', label: 'lunaperche' },
  { value: 'morning', label: 'morning' },
  { value: 'murphy', label: 'murphy' },
  { value: 'pablo', label: 'pablo' },
  { value: 'peachpuff', label: 'peachpuff' },
  { value: 'quiet', label: 'quiet' },
  { value: 'retrobox', label: 'retrobox' },
  { value: 'ron', label: 'ron' },
  { value: 'shine', label: 'shine' },
  { value: 'slate', label: 'slate' },
  { value: 'sorbet', label: 'sorbet' },
  { value: 'torte', label: 'torte' },
  { value: 'wildcharm', label: 'wildcharm' },
  { value: 'zaatar', label: 'zaatar' },
  { value: 'zellner', label: 'zellner' },
];

function createColorscheme(item) {
  const wrap = document.createElement('div');
  wrap.className = 'colorscheme-control setting-control';
  
  // Select
  const selectWrap = document.createElement('div');
  selectWrap.className = 'select-wrap';
  const select = document.createElement('select');
  select.className = 'select-input';
  
  // Built-in options
  for (const opt of COLORSCHEME_OPTIONS) {
    const option = document.createElement('option');
    option.value = opt.value;
    option.textContent = opt.label;
    option.selected = settingValues[item.id] === opt.value;
    select.appendChild(option);
  }
  
  // Custom option
  const customOpt = document.createElement('option');
  customOpt.value = '__custom__';
  customOpt.textContent = '-- Custom (plugin) --';
  select.appendChild(customOpt);
  
  // Check if current value is custom
  const isCustom = settingValues[item.id] && 
    !COLORSCHEME_OPTIONS.some(opt => opt.value === settingValues[item.id]);
  if (isCustom) {
    customOpt.selected = true;
  }
  
  selectWrap.appendChild(select);
  wrap.appendChild(selectWrap);
  
  // Custom input
  const customInput = document.createElement('input');
  customInput.type = 'text';
  customInput.className = 'colorscheme-custom-input';
  customInput.placeholder = 'e.g. tokyonight, gruvbox';
  customInput.value = isCustom ? settingValues[item.id] : '';
  customInput.style.display = isCustom ? 'block' : 'none';
  wrap.appendChild(customInput);
  
  // Event handlers
  select.onchange = () => {
    if (select.value === '__custom__') {
      customInput.style.display = 'block';
      customInput.focus();
      settingValues[item.id] = customInput.value || '';
    } else {
      customInput.style.display = 'none';
      settingValues[item.id] = select.value;
    }
  };
  
  customInput.oninput = () => {
    settingValues[item.id] = customInput.value;
  };
  
  return wrap;
}

// ============================================================
// Plugins Tab
// ============================================================
let draggedPluginIndex = null;

function renderPlugins() {
  const list = document.getElementById('plugins-list');
  list.innerHTML = '';
  
  if (plugins.length === 0) {
    list.innerHTML = '<div class="plugins-empty">No plugins added. Click "Add from Catalog" or "Add Manual" to add plugins.</div>';
    return;
  }
  
  for (let i = 0; i < plugins.length; i++) {
    const plugin = plugins[i];
    const item = document.createElement('div');
    item.className = 'plugin-item';
    item.draggable = true;
    item.dataset.index = i;
    
    // Drag & Drop event handlers
    item.ondragstart = (e) => {
      draggedPluginIndex = i;
      item.classList.add('dragging');
      e.dataTransfer.effectAllowed = 'move';
    };
    
    item.ondragend = () => {
      item.classList.remove('dragging');
      draggedPluginIndex = null;
      document.querySelectorAll('.plugin-item').forEach(el => {
        el.classList.remove('drag-over');
      });
    };
    
    item.ondragover = (e) => {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      const targetIndex = parseInt(item.dataset.index);
      if (draggedPluginIndex !== null && draggedPluginIndex !== targetIndex) {
        item.classList.add('drag-over');
      }
    };
    
    item.ondragleave = () => {
      item.classList.remove('drag-over');
    };
    
    item.ondrop = (e) => {
      e.preventDefault();
      item.classList.remove('drag-over');
      const targetIndex = parseInt(item.dataset.index);
      if (draggedPluginIndex !== null && draggedPluginIndex !== targetIndex) {
        // Reorder plugins
        const [movedPlugin] = plugins.splice(draggedPluginIndex, 1);
        plugins.splice(targetIndex, 0, movedPlugin);
        renderPlugins();
        showToast('Plugin order updated', 'success');
      }
    };
    
    const header = document.createElement('div');
    header.className = 'plugin-header';
    
    // Drag handle
    const dragHandle = document.createElement('span');
    dragHandle.className = 'plugin-drag-handle';
    dragHandle.textContent = '⋮⋮';
    dragHandle.title = 'Drag to reorder';
    
    const status = document.createElement('div');
    const pluginShortName = plugin.name.split('/').pop();
    status.className = `plugin-status ${pluginStatus[pluginShortName] || ''}`;
    
    const name = document.createElement('span');
    name.className = 'plugin-name';
    name.textContent = plugin.name;
    
    const toggle = document.createElement('span');
    toggle.className = 'plugin-toggle';
    toggle.textContent = plugin.expanded ? '[-]' : '[+]';
    
    const deleteBtn = document.createElement('button');
    deleteBtn.className = 'plugin-delete';
    deleteBtn.textContent = 'x';
    deleteBtn.onclick = (e) => { e.stopPropagation(); removePlugin(i); };
    
    header.appendChild(dragHandle);
    header.appendChild(status);
    header.appendChild(name);
    header.appendChild(toggle);
    header.appendChild(deleteBtn);
    
    header.onclick = (e) => {
      // Don't toggle when clicking drag handle or delete button
      if (e.target.classList.contains('plugin-drag-handle') || 
          e.target.classList.contains('plugin-delete')) {
        return;
      }
      plugin.expanded = !plugin.expanded;
      renderPlugins();
    };
    
    const options = document.createElement('div');
    options.className = `plugin-options ${plugin.expanded ? 'open' : ''}`;
    
    const textarea = document.createElement('textarea');
    textarea.value = plugin.options || '';
    textarea.placeholder = 'branch = "main",\nbuild = ":TSUpdate",';
    textarea.onchange = () => { plugin.options = textarea.value; };
    
    options.appendChild(textarea);
    
    item.appendChild(header);
    item.appendChild(options);
    list.appendChild(item);
  }
  
  updateSettingsCount();
}

function addPlugin(name, options = '') {
  if (plugins.some(p => p.name === name)) {
    showToast(`${name} is already added`, 'error');
    return;
  }
  plugins.push({ name, options, expanded: false });
  renderPlugins();
  showToast(`Added: ${name}`, 'success');
}

function removePlugin(index) {
  const name = plugins[index].name;
  plugins.splice(index, 1);
  renderPlugins();
  showToast(`Removed: ${name}`, 'success');
}

// ============================================================
// Catalog Modal
// ============================================================
function openCatalogModal() {
  selectedCatalogPlugins.clear();
  catalogCategory = 'ui';
  renderCatalogCategories();
  renderCatalogList();
  document.getElementById('catalog-modal').classList.remove('hidden');
}

function closeCatalogModal() {
  document.getElementById('catalog-modal').classList.add('hidden');
}

function renderCatalogCategories() {
  const container = document.getElementById('catalog-categories');
  container.innerHTML = '';
  
  for (const [key, cat] of Object.entries(PLUGIN_CATALOG)) {
    const btn = document.createElement('button');
    btn.className = `catalog-cat-btn ${key === catalogCategory ? 'active' : ''}`;
    btn.textContent = cat.name;
    btn.onclick = () => { catalogCategory = key; renderCatalogCategories(); renderCatalogList(); };
    container.appendChild(btn);
  }
}

function renderCatalogList() {
  const container = document.getElementById('catalog-list');
  container.innerHTML = '';
  
  const cat = PLUGIN_CATALOG[catalogCategory];
  
  for (const plugin of cat.plugins) {
    const item = document.createElement('div');
    item.className = `catalog-item ${selectedCatalogPlugins.has(plugin.name) ? 'selected' : ''}`;
    
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.checked = selectedCatalogPlugins.has(plugin.name);
    checkbox.onchange = () => {
      if (checkbox.checked) {
        selectedCatalogPlugins.add(plugin.name);
      } else {
        selectedCatalogPlugins.delete(plugin.name);
      }
      renderCatalogList();
      updateCatalogPreview();
    };
    
    const name = document.createElement('span');
    name.className = 'catalog-item-name';
    name.textContent = plugin.name;
    
    const desc = document.createElement('span');
    desc.className = 'catalog-item-desc';
    desc.textContent = plugin.desc;
    
    item.appendChild(checkbox);
    item.appendChild(name);
    item.appendChild(desc);
    
    item.onclick = (e) => {
      if (e.target !== checkbox) {
        checkbox.checked = !checkbox.checked;
        checkbox.onchange();
      }
    };
    
    container.appendChild(item);
  }
}

function updateCatalogPreview() {
  const preview = document.getElementById('catalog-preview-code');
  
  if (selectedCatalogPlugins.size === 0) {
    preview.textContent = '-- Select plugins to see preview';
    return;
  }
  
  const lines = [];
  for (const name of selectedCatalogPlugins) {
    const plugin = findCatalogPlugin(name);
    if (plugin) {
      if (plugin.config) {
        lines.push(`{ "${name}",`);
        lines.push(`  ${plugin.config.split('\n').join('\n  ')}`);
        lines.push(`},`);
      } else {
        lines.push(`{ "${name}" },`);
      }
    }
  }
  
  preview.textContent = lines.join('\n');
}

function findCatalogPlugin(name) {
  for (const cat of Object.values(PLUGIN_CATALOG)) {
    for (const plugin of cat.plugins) {
      if (plugin.name === name) return plugin;
    }
  }
  return null;
}

function addSelectedFromCatalog() {
  for (const name of selectedCatalogPlugins) {
    const plugin = findCatalogPlugin(name);
    if (plugin && !plugins.some(p => p.name === name)) {
      plugins.push({ name, options: plugin.config, expanded: false });
    }
  }
  renderPlugins();
  closeCatalogModal();
  showToast(`Added ${selectedCatalogPlugins.size} plugins`, 'success');
}

// ============================================================
// Manual Add Modal
// ============================================================
function openManualModal() {
  document.getElementById('manual-name').value = '';
  document.getElementById('manual-options').value = '';
  document.getElementById('manual-suggestions').innerHTML = '';
  document.getElementById('manual-modal').classList.remove('hidden');
}

function closeManualModal() {
  document.getElementById('manual-modal').classList.add('hidden');
}

function updateManualSuggestions(query) {
  const container = document.getElementById('manual-suggestions');
  container.innerHTML = '';
  
  if (!query || query.length < 2) return;
  
  const q = query.toLowerCase();
  const matches = [];
  
  for (const cat of Object.values(PLUGIN_CATALOG)) {
    for (const plugin of cat.plugins) {
      if (plugin.name.toLowerCase().includes(q)) {
        matches.push(plugin);
      }
    }
  }
  
  for (const plugin of matches.slice(0, 5)) {
    const item = document.createElement('div');
    item.className = 'suggestion-item';
    item.innerHTML = `<span class="suggestion-name">${plugin.name}</span><span class="suggestion-desc">${plugin.desc}</span>`;
    item.onclick = () => {
      document.getElementById('manual-name').value = plugin.name;
      document.getElementById('manual-options').value = plugin.config || '';
      container.innerHTML = '';
    };
    container.appendChild(item);
  }
}

function addFromManual() {
  const name = document.getElementById('manual-name').value.trim();
  const options = document.getElementById('manual-options').value.trim();
  
  if (!name) {
    showToast('Please enter a plugin name', 'error');
    return;
  }
  
  addPlugin(name, options);
  closeManualModal();
}

// ============================================================
// Config Generation
// ============================================================
function generateConfig() {
  const lines = [];
  
  lines.push('-- Generated by Neovim Config');
  lines.push('-- https://github.com/...');
  lines.push('');
  
  // Settings
  lines.push('-- ============================================================');
  lines.push('-- Settings');
  lines.push('-- ============================================================');
  lines.push('local o = vim.opt');
  lines.push('');
  
  for (const [catKey, cat] of Object.entries(SETTINGS)) {
    const catLines = [];
    
    for (const item of cat.items) {
      const val = settingValues[item.id];
      if (val === item.default) continue;
      
      // Skip colorscheme here (handle separately)
      if (item.type === 'colorscheme') continue;
      
      if (item.type === 'bool') {
        catLines.push(`o.${item.id} = ${val}`);
      } else if (item.type === 'number') {
        catLines.push(`o.${item.id} = ${val}`);
      } else if (item.type === 'text' && val !== '') {
        catLines.push(`o.${item.id} = "${val}"`);
      } else if (item.type === 'select' && val !== '') {
        catLines.push(`o.${item.id} = "${val}"`);
      }
    }
    
    if (catLines.length > 0) {
      lines.push(`-- ${cat.name}`);
      lines.push(...catLines);
      lines.push('');
    }
  }
  
  // Colorscheme (vim.cmd)
  const colorscheme = settingValues['colorscheme'];
  if (colorscheme && colorscheme.trim() !== '') {
    lines.push('-- Colorscheme');
    lines.push(`vim.cmd([[colorscheme ${colorscheme}]])`);
    lines.push('');
  }
  
  // Plugins
  if (plugins.length > 0) {
    lines.push('-- ============================================================');
    lines.push('-- Plugins (lazy.nvim)');
    lines.push('-- ============================================================');
    lines.push('local lazypath = vim.fn.stdpath("data") .. "/lazy/lazy.nvim"');
    lines.push('if not vim.loop.fs_stat(lazypath) then');
    lines.push('  vim.fn.system({');
    lines.push('    "git", "clone", "--filter=blob:none",');
    lines.push('    "https://github.com/folke/lazy.nvim.git",');
    lines.push('    "--branch=stable", lazypath,');
    lines.push('  })');
    lines.push('end');
    lines.push('vim.opt.rtp:prepend(lazypath)');
    lines.push('');
    lines.push('require("lazy").setup({');
    
    for (const plugin of plugins) {
      if (plugin.options) {
        lines.push(`  { "${plugin.name}",`);
        for (const line of plugin.options.split('\n')) {
          lines.push(`    ${line}`);
        }
        lines.push('  },');
      } else {
        lines.push(`  { "${plugin.name}" },`);
      }
    }
    
    lines.push('})');
    lines.push('');
  }
  
  // Custom
  customCode = document.getElementById('custom-code')?.value || '';
  if (customCode.trim()) {
    lines.push('-- ============================================================');
    lines.push('-- Custom');
    lines.push('-- ============================================================');
    lines.push(customCode);
    lines.push('');
  }
  
  return lines.join('\n');
}

// ============================================================
// Syntax Check
// ============================================================
function checkSyntax() {
  const errors = [];
  
  // Check Lua syntax (basic)
  customCode = document.getElementById('custom-code')?.value || '';
  const luaErrors = checkLuaSyntax(customCode);
  errors.push(...luaErrors);
  
  // Check plugin status
  checkPluginStatus();
  
  // Update status
  if (errors.length > 0) {
    setStatus(`Errors: ${errors.join(', ')}`, 'error');
  } else {
    setStatus('Syntax OK', 'success');
  }
  
  renderPlugins();
}

function checkLuaSyntax(code) {
  const errors = [];
  
  // Check bracket matching
  const brackets = { '(': ')', '{': '}', '[': ']' };
  const stack = [];
  
  let inString = false;
  let stringChar = '';
  
  for (let i = 0; i < code.length; i++) {
    const c = code[i];
    
    // Handle strings
    if (!inString && (c === '"' || c === "'")) {
      inString = true;
      stringChar = c;
      continue;
    }
    if (inString && c === stringChar && code[i-1] !== '\\') {
      inString = false;
      continue;
    }
    if (inString) continue;
    
    // Handle comments
    if (c === '-' && code[i+1] === '-') {
      const lineEnd = code.indexOf('\n', i);
      i = lineEnd === -1 ? code.length : lineEnd;
      continue;
    }
    
    // Check brackets
    if (brackets[c]) {
      stack.push({ char: c, pos: i });
    } else if (Object.values(brackets).includes(c)) {
      const expected = Object.entries(brackets).find(([k,v]) => v === c);
      if (stack.length === 0 || brackets[stack.pop().char] !== c) {
        errors.push(`Unmatched bracket: ${c}`);
      }
    }
  }
  
  if (stack.length > 0) {
    errors.push(`Unclosed bracket: ${stack[stack.length - 1].char}`);
  }
  
  // Check end matching
  const endKeywords = ['function', 'if', 'for', 'while', 'do'];
  let depth = 0;
  const lines = code.split('\n');
  
  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith('--')) continue;
    
    for (const kw of endKeywords) {
      const regex = new RegExp(`\\b${kw}\\b`);
      if (regex.test(trimmed) && !trimmed.startsWith('end')) {
        depth++;
      }
    }
    if (/\bend\b/.test(trimmed)) {
      depth--;
    }
  }
  
  if (depth > 0) {
    errors.push(`Missing 'end' keyword (${depth})`);
  } else if (depth < 0) {
    errors.push(`Extra 'end' keyword (${-depth})`);
  }
  
  return errors;
}

async function checkPluginStatus() {
  if (isTauri && invoke) {
    try {
      const names = plugins.map(p => p.name.split('/').pop());
      const result = await invoke('check_plugins', { plugins: names });
      pluginStatus = result;
    } catch (e) {
      console.error('Failed to check plugin status:', e);
    }
  } else {
    // Browser mode: use fetch or skip
    pluginStatus = {};
  }
}

// ============================================================
// Save / Preview
// ============================================================
async function saveConfig() {
  console.log('=== saveConfig called ===');
  console.log('isTauri:', isTauri);
  console.log('invoke:', invoke);
  
  const config = generateConfig();
  console.log('config length:', config.length);
  console.log('config preview:', config.substring(0, 200));
  
  if (isTauri && invoke) {
    try {
      console.log('Calling Tauri invoke...');
      const result = await invoke('save_config', { config });
      console.log('Save result:', result);
      showToast(`Saved: ${result}`, 'success');
      setStatus(`Saved: ${result}`, 'success');
    } catch (e) {
      console.error('Save error:', e);
      showToast(`Error: ${e}`, 'error');
      setStatus(`Error: ${e}`, 'error');
    }
  } else {
    console.log('Browser mode - downloading file');
    const blob = new Blob([config], { type: 'text/plain' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'init.lua';
    a.click();
    URL.revokeObjectURL(a.href);
    showToast('Downloaded: init.lua', 'success');
  }
}

function showPreview() {
  document.getElementById('modal-body').textContent = generateConfig();
  document.getElementById('modal').classList.remove('hidden');
}

function closeModal() {
  document.getElementById('modal').classList.add('hidden');
}

function resetAll() {
  if (!confirm('Reset all settings, plugins, and custom code to defaults?')) return;
  initSettings();
  plugins = [];
  customCode = '';
  document.getElementById('custom-code').value = '';
  renderSettings();
  renderPlugins();
  showToast('Reset to defaults', 'success');
  setStatus('Reset to defaults', '');
}

async function reloadConfig() {
  if (!confirm('Reload config from disk? Unsaved changes will be lost.')) return;
  await loadExistingConfig();
  renderSettings();
  renderPlugins();
  const customEl = document.getElementById('custom-code');
  if (customEl) customEl.value = customCode;
  showToast('Config reloaded', 'success');
}

// ============================================================
// UI Helpers
// ============================================================
function showToast(message, type = 'success') {
  const toast = document.getElementById('toast');
  toast.textContent = message;
  toast.className = type;
  setTimeout(() => { toast.className = 'hidden'; }, 3000);
}

function setStatus(text, type = '') {
  const status = document.getElementById('status-text');
  status.textContent = text;
  status.className = type;
  
  // Update config path display
  const pathEl = document.getElementById('config-path');
  if (pathEl && configPath) {
    pathEl.textContent = configPath;
  }
}

// ============================================================
// Event Listeners
// ============================================================
function setupEventListeners() {
  // Tabs
  document.querySelectorAll('#tab-bar .tab-btn').forEach(btn => {
    btn.onclick = () => switchTab(btn.dataset.tab);
  });
  
  // Actions
  document.getElementById('btn-save').onclick = saveConfig;
  document.getElementById('btn-preview').onclick = showPreview;
  document.getElementById('btn-check').onclick = checkSyntax;
  document.getElementById('btn-reload').onclick = reloadConfig;
  document.getElementById('btn-reset').onclick = resetAll;
  
  // Search
  document.getElementById('search-input').oninput = (e) => {
    searchQuery = e.target.value;
    if (searchQuery) {
      document.querySelectorAll('.cat-btn').forEach(btn => btn.classList.remove('active'));
    } else {
      renderCategories();
    }
    renderSettings();
  };
  
  // Custom code - 即時保存
  document.getElementById('custom-code').oninput = (e) => {
    customCode = e.target.value;
  };
  
  // Preview modal
  document.getElementById('modal-close').onclick = closeModal;
  document.getElementById('modal').onclick = (e) => {
    if (e.target.id === 'modal') closeModal();
  };
  
  // Catalog modal
  document.getElementById('btn-add-catalog').onclick = openCatalogModal;
  document.getElementById('catalog-close').onclick = closeCatalogModal;
  document.getElementById('catalog-modal').onclick = (e) => {
    if (e.target.id === 'catalog-modal') closeCatalogModal();
  };
  document.getElementById('catalog-add').onclick = addSelectedFromCatalog;
  
  // Manual modal
  document.getElementById('btn-add-manual').onclick = openManualModal;
  document.getElementById('manual-close').onclick = closeManualModal;
  document.getElementById('manual-modal').onclick = (e) => {
    if (e.target.id === 'manual-modal') closeManualModal();
  };
  document.getElementById('manual-name').oninput = (e) => {
    updateManualSuggestions(e.target.value);
  };
  document.getElementById('manual-add').onclick = addFromManual;
  
  // Keyboard shortcuts
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeModal();
      closeCatalogModal();
      closeManualModal();
    }
    if (e.ctrlKey || e.metaKey) {
      if (e.key === 's') { e.preventDefault(); saveConfig(); }
      if (e.key === 'p') { e.preventDefault(); showPreview(); }
    }
    if (e.key === '/' && document.activeElement.tagName !== 'INPUT' && document.activeElement.tagName !== 'TEXTAREA') {
      e.preventDefault();
      document.getElementById('search-input').focus();
    }
  });
}

// ============================================================
// Init
// ============================================================
document.addEventListener('DOMContentLoaded', init);
