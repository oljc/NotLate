use serde::{Serialize, de::DeserializeOwned};
use std::{
    fs::{self, OpenOptions},
    io::{self, Write},
    path::Path,
};

pub(crate) fn read_json<T: DeserializeOwned>(path: &Path) -> io::Result<T> {
    let bytes = fs::read(path)?;
    serde_json::from_slice(&bytes).map_err(io::Error::other)
}

pub(crate) fn write_json(path: &Path, value: &impl Serialize) -> io::Result<()> {
    let parent = path.parent().ok_or(io::ErrorKind::InvalidInput)?;
    fs::create_dir_all(parent)?;
    let bytes = serde_json::to_vec(value)?;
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
            let _ = fs::remove_file(&temp);
        })
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde::Deserialize;

    #[derive(Debug, Deserialize, PartialEq, Serialize)]
    struct Sample {
        enabled: bool,
    }

    #[test]
    fn atomic_write_replaces_the_previous_file_and_rejects_corrupt_json() -> io::Result<()> {
        let dir = std::env::temp_dir().join(format!("notlate-store-{}", std::process::id()));
        fs::create_dir_all(&dir)?;
        let path = dir.join("sample.json");
        write_json(&path, &Sample { enabled: false })?;
        write_json(&path, &Sample { enabled: true })?;
        assert_eq!(read_json::<Sample>(&path)?, Sample { enabled: true });
        fs::write(&path, b"{")?;
        assert!(read_json::<Sample>(&path).is_err());
        fs::remove_dir_all(dir)
    }
}
