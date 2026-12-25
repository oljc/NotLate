use crate::storage::{read_json, write_json};
use serde::{Deserialize, Serialize};
use std::{
    fs, io,
    path::{Path, PathBuf},
    process::Command,
};

#[derive(Clone, Debug)]
pub(crate) struct StorePaths {
    pub appearance: PathBuf,
    pub config: PathBuf,
    pub records: PathBuf,
    pub logs: PathBuf,
    pub root: PathBuf,
    pub pointer: PathBuf,
    pub default_config: PathBuf,
    pub default_data: PathBuf,
    pub default_logs: PathBuf,
    pub custom: bool,
    pub available: bool,
}

#[derive(Serialize, Deserialize)]
struct DataRoot {
    path: PathBuf,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct DataLocation {
    pub path: String,
    pub is_default: bool,
    pub available: bool,
}

impl StorePaths {
    pub(crate) fn resolve(default_config: &Path, default_data: &Path, default_logs: &Path) -> Self {
        let pointer = default_config.join("data-root.json");
        let fallback = Self::defaults(default_config, default_data, default_logs, pointer.clone());
        let Ok(saved) = read_json::<DataRoot>(&pointer) else {
            return fallback;
        };
        match Self::custom(
            default_config,
            default_data,
            default_logs,
            pointer.clone(),
            &saved.path,
        ) {
            Ok(paths) => paths,
            Err(_) => Self {
                available: false,
                ..fallback
            },
        }
    }

    fn defaults(
        default_config: &Path,
        default_data: &Path,
        default_logs: &Path,
        pointer: PathBuf,
    ) -> Self {
        Self {
            appearance: default_config.join("appearance.json"),
            config: default_config.join("config.json"),
            records: default_data.join("records.json"),
            logs: default_logs.to_path_buf(),
            root: default_config.to_path_buf(),
            pointer,
            default_config: default_config.to_path_buf(),
            default_data: default_data.to_path_buf(),
            default_logs: default_logs.to_path_buf(),
            custom: false,
            available: true,
        }
    }

    fn custom(
        default_config: &Path,
        default_data: &Path,
        default_logs: &Path,
        pointer: PathBuf,
        root: &Path,
    ) -> io::Result<Self> {
        ensure_usable(root)?;
        Ok(Self {
            appearance: root.join("appearance.json"),
            config: root.join("config.json"),
            records: root.join("records.json"),
            logs: root.join("logs"),
            root: root.to_path_buf(),
            pointer,
            default_config: default_config.to_path_buf(),
            default_data: default_data.to_path_buf(),
            default_logs: default_logs.to_path_buf(),
            custom: true,
            available: true,
        })
    }

    pub(crate) fn location(&self) -> DataLocation {
        DataLocation {
            path: self.root.display().to_string(),
            is_default: !self.custom,
            available: self.available,
        }
    }
}

pub(crate) fn pick_directory() -> io::Result<Option<PathBuf>> {
    #[cfg(target_os = "macos")]
    {
        let output = Command::new("osascript")
            .args([
                "-e",
                "POSIX path of (choose folder with prompt \"选择 NotLate 数据目录\")",
            ])
            .output()?;
        if !output.status.success() {
            return Ok(None);
        }
        let path = String::from_utf8_lossy(&output.stdout).trim().to_string();
        if path.is_empty() {
            return Ok(None);
        }
        Ok(Some(PathBuf::from(path)))
    }
    #[cfg(target_os = "windows")]
    {
        let output = Command::new("powershell")
            .args([
                "-NoProfile",
                "-Command",
                "Add-Type -AssemblyName System.Windows.Forms; $d = New-Object System.Windows.Forms.FolderBrowserDialog; $d.Description = '选择 NotLate 数据目录'; if ($d.ShowDialog() -eq 'OK') { $d.SelectedPath }",
            ])
            .output()?;
        if !output.status.success() {
            return Ok(None);
        }
        let path = String::from_utf8_lossy(&output.stdout).trim().to_string();
        if path.is_empty() {
            return Ok(None);
        }
        Ok(Some(PathBuf::from(path)))
    }
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    {
        Err(io::Error::other("unsupported"))
    }
}

pub(crate) fn migrate(from: &StorePaths, to: &StorePaths) -> io::Result<()> {
    if from.root == to.root && from.custom == to.custom {
        return Ok(());
    }
    if to.custom {
        prepare_target(&to.root)?;
    } else {
        fs::create_dir_all(&to.default_config)?;
        fs::create_dir_all(&to.default_data)?;
        fs::create_dir_all(&to.default_logs)?;
    }
    let overwrite = !to.custom;
    copy_file(&from.config, &to.config, overwrite)?;
    copy_file(&from.appearance, &to.appearance, overwrite)?;
    copy_file(&from.records, &to.records, overwrite)?;
    copy_logs(&from.logs, &to.logs, overwrite)?;
    if to.custom {
        write_json(
            &to.pointer,
            &DataRoot {
                path: to.root.clone(),
            },
        )?;
    } else if to.pointer.exists() {
        fs::remove_file(&to.pointer)?;
    }
    Ok(())
}

pub(crate) fn target_paths(current: &StorePaths, root: Option<&Path>) -> io::Result<StorePaths> {
    match root {
        Some(path) => StorePaths::custom(
            &current.default_config,
            &current.default_data,
            &current.default_logs,
            current.pointer.clone(),
            path,
        ),
        None => Ok(StorePaths::defaults(
            &current.default_config,
            &current.default_data,
            &current.default_logs,
            current.pointer.clone(),
        )),
    }
}

fn prepare_target(root: &Path) -> io::Result<()> {
    if root.exists() && !root.is_dir() {
        return Err(io::Error::other("not a directory"));
    }
    fs::create_dir_all(root)?;
    ensure_usable(root)?;
    if occupied(root)? {
        return Err(io::Error::other("directory not empty"));
    }
    Ok(())
}

fn occupied(root: &Path) -> io::Result<bool> {
    for entry in fs::read_dir(root)? {
        let name = entry?.file_name();
        let name = name.to_string_lossy();
        if name != ".DS_Store" && name != "Thumbs.db" {
            return Ok(true);
        }
    }
    Ok(false)
}

fn ensure_usable(path: &Path) -> io::Result<()> {
    if !path.is_absolute() {
        return Err(io::Error::other("path must be absolute"));
    }
    fs::create_dir_all(path)?;
    let probe = path.join(format!(".notlate-write-{}", std::process::id()));
    fs::write(&probe, b"ok")?;
    fs::remove_file(probe)?;
    Ok(())
}

fn copy_file(from: &Path, to: &Path, overwrite: bool) -> io::Result<()> {
    if !from.exists() {
        return Ok(());
    }
    if to.exists() && !overwrite {
        return Err(io::Error::other("target exists"));
    }
    if let Some(parent) = to.parent() {
        fs::create_dir_all(parent)?;
    }
    fs::copy(from, to)?;
    Ok(())
}

fn copy_logs(from: &Path, to: &Path, overwrite: bool) -> io::Result<()> {
    if !from.exists() {
        return Ok(());
    }
    fs::create_dir_all(to)?;
    for entry in fs::read_dir(from)? {
        let entry = entry?;
        let dest = to.join(entry.file_name());
        if dest.exists() && !overwrite {
            return Err(io::Error::other("target exists"));
        }
        if entry.file_type()?.is_file() {
            fs::copy(entry.path(), dest)?;
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn migrate_copies_files_and_refuses_occupied_target() -> io::Result<()> {
        let base = std::env::temp_dir().join(format!("notlate-paths-{}", std::process::id()));
        let _ = fs::remove_dir_all(&base);
        let config = base.join("config");
        let data = base.join("data");
        let logs = base.join("logs");
        let custom = base.join("custom");
        fs::create_dir_all(&config)?;
        fs::create_dir_all(&data)?;
        fs::create_dir_all(&logs)?;
        fs::write(config.join("config.json"), b"{}")?;
        fs::write(logs.join("notlate.log"), b"ok")?;
        let from = StorePaths::resolve(&config, &data, &logs);
        let to = target_paths(&from, Some(&custom))?;
        migrate(&from, &to)?;
        assert!(custom.join("config.json").exists());
        assert!(custom.join("logs/notlate.log").exists());
        assert!(!custom.join("appearance.json").exists());
        assert!(!custom.join("records.json").exists());
        let occupied = base.join("occupied");
        fs::create_dir_all(&occupied)?;
        fs::write(occupied.join("other.txt"), b"keep")?;
        assert!(target_paths(&from, Some(&occupied)).is_ok());
        assert!(migrate(&from, &target_paths(&from, Some(&occupied))?).is_err());
        assert!(occupied.join("other.txt").exists());
        fs::remove_dir_all(base)
    }
}
