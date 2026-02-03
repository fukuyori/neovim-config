# Neovim Config GUI

A desktop application for visually configuring Neovim. Built with Tauri v2 + Vite.

![Version](https://img.shields.io/badge/version-0.1.0-blue)
![Platform](https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-lightgrey)

## Features

### ⚙️ Settings Management
- 123 `vim.opt` settings organized by category
- Visual toggles, dropdowns, and number inputs
- Real-time change tracking
- Search across all settings

### 📦 Plugin Management (lazy.nvim)
- Plugin catalog with popular plugins
- Manual plugin addition with GitHub autocomplete
- Drag & drop reordering
- Plugin options editor
- **packer.nvim → lazy.nvim migration support**

### ✎ Custom Code Editor
- Write keymaps, autocmds, and custom Lua
- Syntax-aware parsing preserves your code

### 🔄 Smart Parser
- Reads existing `init.lua` configuration
- Supports both lazy.nvim and packer.nvim formats
- Automatically converts packer to lazy format on save
- Preserves unrecognized code in Custom tab

## Installation

### Prerequisites
- [Node.js](https://nodejs.org/) (v18+)
- [Rust](https://www.rust-lang.org/tools/install)
- [Tauri CLI](https://tauri.app/v1/guides/getting-started/prerequisites)

### Build from Source

```bash
# Clone or extract the project
cd neovim-config

# Install dependencies
npm install

# Development mode
npm run tauri dev

# Build for production
npm run tauri build
```

## Usage

### Config Location
The app automatically detects your Neovim config:

| OS | Path |
|----|------|
| Windows | `%LOCALAPPDATA%\nvim\init.lua` |
| macOS | `~/.config/nvim/init.lua` |
| Linux | `~/.config/nvim/init.lua` |

### Workflow

1. **Launch** - App loads existing `init.lua` (if present)
2. **Configure** - Use Settings, Plugins, and Custom tabs
3. **Preview** - Click Preview to see generated Lua
4. **Save** - Click Save to write `init.lua`

### Tabs

| Tab | Description |
|-----|-------------|
| **Settings** | Configure `vim.opt.*` options |
| **Plugins** | Manage lazy.nvim plugins |
| **Custom** | Keymaps, autocmds, and other Lua code |

### Keyboard Shortcuts

| Key | Action |
|-----|--------|
| `Ctrl+S` | Save configuration |
| `Ctrl+P` | Preview init.lua |

## Supported Formats

### Reading (Input)
- ✅ lazy.nvim plugin definitions
- ✅ packer.nvim plugin definitions (auto-converted)
- ✅ `vim.opt.xxx = value`
- ✅ `o.xxx = value` (shorthand)
- ✅ `vim.cmd([[colorscheme name]])`

### Writing (Output)
- Always generates **lazy.nvim** format
- Includes lazy.nvim bootstrap code
- Preserves custom code sections

## Project Structure

```
neovim-config/
├── index.html          # Main HTML
├── src/
│   ├── main.js         # Application logic
│   └── styles.css      # Styles
├── src-tauri/
│   ├── src/main.rs     # Rust backend
│   ├── Cargo.toml      # Rust dependencies
│   └── tauri.conf.json # Tauri config
├── package.json
└── vite.config.js
```

## Limitations

- Modular configs (`require("config.options")`) are not followed
- Complex Lua expressions in settings are moved to Custom
- Table-style settings (`vim.opt.listchars = {...}`) go to Custom

## License

MIT

## Contributing

Issues and pull requests are welcome!
