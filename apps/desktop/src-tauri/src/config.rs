use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;
use tauri::Manager;

fn default_model_id() -> String {
    "jiji".to_string()
}

fn default_cursor_toy() -> String {
    "yarn".to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppConfig {
    #[serde(default = "default_model_id")]
    pub model_id: String,
    pub preset_id: String,
    pub fur_color: String,
    pub secondary_color: String,
    #[serde(default)]
    pub accent_color: Option<String>,
    pub eye_color: String,
    pub pattern: String,
    pub size: f64,
    pub speed: f64,
    pub show_dot: bool,
    #[serde(default = "default_cursor_toy")]
    pub cursor_toy: String,
    #[serde(default)]
    pub click_to_move: bool,
    pub hide_os_cursor: bool,
    pub sound_enabled: bool,
    pub volume: f64,
    #[serde(default)]
    pub custom_sound_data_url: Option<String>,
    pub locale: String,
    pub paused: bool,
    pub power_save_enabled: bool,
}

impl Default for AppConfig {
    fn default() -> Self {
        Self {
            model_id: default_model_id(),
            preset_id: "midnight".to_string(),
            fur_color: "#111113".to_string(),
            secondary_color: "#252529".to_string(),
            accent_color: None,
            eye_color: "#e9b53a".to_string(),
            pattern: "solid".to_string(),
            size: 1.0,
            speed: 1.0,
            show_dot: true,
            cursor_toy: default_cursor_toy(),
            click_to_move: false,
            hide_os_cursor: false,
            sound_enabled: false,
            volume: 0.45,
            custom_sound_data_url: None,
            locale: detect_system_locale(),
            paused: false,
            power_save_enabled: true,
        }
    }
}

fn detect_system_locale() -> String {
    for key in ["LC_ALL", "LC_MESSAGES", "LANG"] {
        if let Ok(val) = std::env::var(key) {
            if val.to_lowercase().starts_with("vi") {
                return "vi".to_string();
            }
        }
    }
    "en".to_string()
}

pub fn config_path(app: &tauri::AppHandle) -> Option<PathBuf> {
    let dir = app.path().app_config_dir().ok()?;
    let _ = fs::create_dir_all(&dir);
    Some(dir.join("config.json"))
}

pub fn load_config(app: &tauri::AppHandle) -> AppConfig {
    if let Some(path) = config_path(app) {
        if let Ok(raw) = fs::read_to_string(path) {
            if let Ok(cfg) = serde_json::from_str::<AppConfig>(&raw) {
                return cfg;
            }
        }
    }
    AppConfig::default()
}

pub fn save_config_to_disk(app: &tauri::AppHandle, config: &AppConfig) -> Result<(), String> {
    let path = config_path(app).ok_or_else(|| "Unable to resolve app config directory".to_string())?;
    let json = serde_json::to_string_pretty(config).map_err(|e| e.to_string())?;
    fs::write(path, json).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn default_config_roundtrips_json() {
        let cfg = AppConfig::default();
        let json = serde_json::to_string(&cfg).expect("serialize");
        assert!(json.contains("\"presetId\""));
        assert!(json.contains("\"furColor\""));
        assert!(json.contains("\"powerSaveEnabled\""));
        assert!(json.contains("\"clickToMove\""));
        let parsed: AppConfig = serde_json::from_str(&json).expect("deserialize");
        assert_eq!(parsed.preset_id, "midnight");
        assert_eq!(parsed.eye_color, "#e9b53a");
        assert_eq!(parsed.size, 1.0);
        assert!(!parsed.click_to_move);
    }

    #[test]
    fn old_config_without_click_to_move_defaults_false() {
        let legacy_json = r##"{
            "presetId": "midnight",
            "furColor": "#111113",
            "secondaryColor": "#252529",
            "eyeColor": "#e9b53a",
            "pattern": "solid",
            "size": 1.0,
            "speed": 1.0,
            "showDot": true,
            "hideOsCursor": false,
            "soundEnabled": false,
            "volume": 0.45,
            "locale": "vi",
            "paused": false,
            "powerSaveEnabled": true
        }"##;
        let parsed: AppConfig = serde_json::from_str(legacy_json).expect("deserialize legacy");
        assert!(!parsed.click_to_move);
        assert_eq!(parsed.model_id, "jiji");
        assert_eq!(parsed.cursor_toy, "yarn");
    }
}
