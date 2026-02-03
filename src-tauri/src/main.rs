#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::env;
use std::fs;
use std::path::PathBuf;
use std::collections::HashMap;
use serde::{Deserialize, Serialize};

/// Get Neovim config directory
/// - Windows: ~/AppData/Local/nvim
/// - Linux/macOS: $XDG_CONFIG_HOME/nvim or ~/.config/nvim
fn get_nvim_config_dir() -> PathBuf {
    if cfg!(windows) {
        let home = dirs::home_dir().expect("Could not find home directory");
        home.join("AppData").join("Local").join("nvim")
    } else {
        // Linux/macOS/WSL: Use XDG_CONFIG_HOME if set
        if let Ok(xdg_config) = env::var("XDG_CONFIG_HOME") {
            PathBuf::from(xdg_config).join("nvim")
        } else {
            let home = dirs::home_dir().expect("Could not find home directory");
            home.join(".config").join("nvim")
        }
    }
}

/// Get config file path (init.lua)
fn get_config_path() -> PathBuf {
    let nvim_dir = get_nvim_config_dir();
    fs::create_dir_all(&nvim_dir).ok();
    nvim_dir.join("init.lua")
}

/// Get lazy-lock.json path
fn get_lazy_lock_path() -> PathBuf {
    get_nvim_config_dir().join("lazy-lock.json")
}

/// Get lazy.nvim plugins directory
/// - Windows: ~/AppData/Local/nvim-data/lazy
/// - Linux/macOS: $XDG_DATA_HOME/nvim/lazy or ~/.local/share/nvim/lazy
fn get_lazy_plugins_dir() -> PathBuf {
    if cfg!(windows) {
        let home = dirs::home_dir().expect("Could not find home directory");
        home.join("AppData").join("Local").join("nvim-data").join("lazy")
    } else {
        // Linux/macOS/WSL: Use XDG_DATA_HOME if set
        if let Ok(xdg_data) = env::var("XDG_DATA_HOME") {
            PathBuf::from(xdg_data).join("nvim").join("lazy")
        } else {
            let home = dirs::home_dir().expect("Could not find home directory");
            home.join(".local").join("share").join("nvim").join("lazy")
        }
    }
}

#[derive(Serialize, Deserialize)]
struct LazyLockEntry {
    branch: Option<String>,
    commit: Option<String>,
}

#[derive(Serialize)]
struct ConfigInfo {
    path: String,
    content: String,
    exists: bool,
    platform: String,
}

#[tauri::command]
fn get_config_info() -> Result<ConfigInfo, String> {
    let path = get_config_path();
    let exists = path.exists();
    let content = if exists {
        fs::read_to_string(&path).unwrap_or_default()
    } else {
        String::new()
    };
    
    let platform = if cfg!(windows) {
        "windows"
    } else if cfg!(target_os = "macos") {
        "macos"
    } else {
        "linux"
    }.to_string();
    
    Ok(ConfigInfo {
        path: path.to_string_lossy().to_string(),
        content,
        exists,
        platform,
    })
}

#[tauri::command]
fn save_config(config: String) -> Result<String, String> {
    let path = get_config_path();
    
    // Create backup if file exists
    if path.exists() {
        let backup_path = path.with_extension("lua.bak");
        fs::copy(&path, &backup_path).map_err(|e| format!("Failed to create backup: {}", e))?;
    }
    
    // Write config
    fs::write(&path, &config).map_err(|e| format!("Failed to write config: {}", e))?;
    
    Ok(path.to_string_lossy().to_string())
}

#[tauri::command]
fn check_plugins(plugins: Vec<String>) -> Result<HashMap<String, String>, String> {
    let mut status: HashMap<String, String> = HashMap::new();
    
    // Read lazy-lock.json
    let lock_path = get_lazy_lock_path();
    let lock_data: HashMap<String, LazyLockEntry> = if lock_path.exists() {
        let content = fs::read_to_string(&lock_path).unwrap_or_default();
        serde_json::from_str(&content).unwrap_or_default()
    } else {
        HashMap::new()
    };
    
    // Check plugin directory
    let plugins_dir = get_lazy_plugins_dir();
    
    for plugin in plugins {
        let plugin_dir = plugins_dir.join(&plugin);
        
        if plugin_dir.exists() {
            status.insert(plugin, "installed".to_string());
        } else if lock_data.contains_key(&plugin) {
            status.insert(plugin, "missing".to_string());
        } else {
            status.insert(plugin, "".to_string());
        }
    }
    
    Ok(status)
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .invoke_handler(tauri::generate_handler![get_config_info, save_config, check_plugins])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
