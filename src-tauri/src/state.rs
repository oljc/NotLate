use serde::{Deserialize, Serialize};
use std::{
    fs::{self, OpenOptions},
    io::{self, Write},
    path::{Path, PathBuf},
    sync::Mutex,
};

#[derive(Clone, Copy, Debug, Default, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) enum Theme {
    #[default]
    System,
    Light,
    Dark,
}

impl Theme {
    pub(crate) fn native(self) -> Option<tauri::Theme> {
        match self {
            Self::System => None,
            Self::Dark => Some(tauri::Theme::Dark),
            Self::Light => Some(tauri::Theme::Light),
        }
    }
}

#[derive(Default, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct Appearance {
    theme: Theme,
}

#[derive(Clone, Copy, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Snapshot {
    pub(crate) theme: Theme,
    pub(crate) storage_warning: bool,
    version: &'static str,
    #[serde(skip)]
    pub(crate) first_launch: bool,
}

pub(crate) struct AppState {
    path: PathBuf,
    snapshot: Mutex<Snapshot>,
}

impl AppState {
    pub(crate) fn load(directory: &Path) -> Self {
        let path = directory.join("appearance.json");
        let result = fs::read(&path).and_then(|bytes| {
            serde_json::from_slice::<Appearance>(&bytes).map_err(io::Error::other)
        });
        let first_launch = matches!(&result, Err(e) if e.kind() == io::ErrorKind::NotFound);
        let snapshot = Snapshot {
            first_launch,
            storage_warning: !first_launch && result.is_err(),
            theme: result.unwrap_or_default().theme,
            version: env!("CARGO_PKG_VERSION"),
        };
        Self {
            path,
            snapshot: Mutex::new(snapshot),
        }
    }

    pub(crate) fn snapshot(&self) -> io::Result<Snapshot> {
        self.snapshot
            .lock()
            .map(|s| *s)
            .map_err(|_| io::Error::other("state unavailable"))
    }

    pub(crate) fn set_theme(&self, theme: Theme) -> io::Result<Snapshot> {
        let mut snapshot = self
            .snapshot
            .lock()
            .map_err(|_| io::Error::other("state unavailable"))?;
        let result = save(&self.path, theme);
        if snapshot.first_launch {
            snapshot.first_launch = false;
            snapshot.storage_warning = result.is_err();
        }
        result?;
        snapshot.theme = theme;
        snapshot.storage_warning = false;
        Ok(*snapshot)
    }
}

fn save(path: &Path, theme: Theme) -> io::Result<()> {
    let parent = path.parent().ok_or(io::ErrorKind::InvalidInput)?;
    fs::create_dir_all(parent)?;
    let bytes = serde_json::to_vec(&Appearance { theme })?;
    let temp = path.with_extension(format!("{}.tmp", std::process::id()));
    let mut options = OpenOptions::new();
    options.write(true).create_new(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        options.mode(0o600);
    }
    let mut file = options.open(&temp)?;
    let result = file.write_all(&bytes).and_then(|()| file.sync_all());
    drop(file);
    result
        .and_then(|()| fs::rename(&temp, path))
        .inspect_err(|_| {
            let _ = fs::remove_file(temp);
        })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn silent_launch_does_not_skip_settings_and_only_committed_changes_survive() -> io::Result<()> {
        let dir = std::env::temp_dir().join(format!("notlate-test-{}", std::process::id()));
        fs::create_dir(&dir)?;
        let state = AppState::load(&dir);
        assert!(!state.path.exists());
        assert!(state.snapshot()?.first_launch);
        assert_eq!(state.snapshot()?.theme, Theme::System);
        assert!(!state.set_theme(Theme::System)?.first_launch);
        state.set_theme(Theme::Dark)?;
        let state = AppState::load(&dir);
        assert!(!state.snapshot()?.first_launch);
        assert_eq!(
            serde_json::to_value(state.snapshot()?)?,
            serde_json::json!({
                "theme": "dark", "storageWarning": false, "version": env!("CARGO_PKG_VERSION")
            })
        );
        fs::remove_file(&state.path)?;
        fs::create_dir(&state.path)?;
        assert!(state.set_theme(Theme::Light).is_err());
        assert_eq!(state.snapshot()?.theme, Theme::Dark);
        fs::remove_dir(&state.path)?;
        fs::write(&state.path, br#"{"theme":"unexpected"}"#)?;
        let state = AppState::load(&dir);
        assert!(state.snapshot()?.storage_warning);
        assert_eq!(state.snapshot()?.theme, Theme::System);
        assert!(!state.set_theme(Theme::Light)?.storage_warning);
        fs::remove_dir_all(dir)
    }
}
