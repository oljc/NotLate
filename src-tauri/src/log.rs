use std::{
    fs::{self, OpenOptions},
    io::{self, Write},
    path::{Path, PathBuf},
    sync::Mutex,
    time::{SystemTime, UNIX_EPOCH},
};

const MAX_BYTES: u64 = 2 * 1024 * 1024;
const KEEP: usize = 5;

pub(crate) struct Logger {
    dir: Mutex<PathBuf>,
    file: Mutex<Option<fs::File>>,
}

impl Logger {
    pub(crate) fn open(dir: &Path) -> Self {
        let _ = fs::create_dir_all(dir);
        Self {
            dir: Mutex::new(dir.to_path_buf()),
            file: Mutex::new(None),
        }
    }

    pub(crate) fn relocate(&self, dir: &Path) {
        let _ = fs::create_dir_all(dir);
        if let Ok(mut file) = self.file.lock() {
            *file = None;
        }
        if let Ok(mut current) = self.dir.lock() {
            *current = dir.to_path_buf();
        }
    }

    pub(crate) fn log_dir(&self) -> PathBuf {
        self.dir
            .lock()
            .map(|dir| dir.clone())
            .unwrap_or_else(|_| PathBuf::new())
    }

    pub(crate) fn write(&self, level: &str, message: &str) {
        let _ = self.write_line(level, message);
    }

    fn write_line(&self, level: &str, message: &str) -> io::Result<()> {
        let mut guard = self
            .file
            .lock()
            .map_err(|_| io::Error::other("log unavailable"))?;
        if guard.is_none() {
            *guard = Some(self.open_current()?);
        }
        let file = guard.as_mut().ok_or(io::ErrorKind::NotFound)?;
        if file.metadata()?.len() >= MAX_BYTES {
            drop(guard);
            self.rotate()?;
            return self.write_line(level, message);
        }
        let stamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_secs())
            .unwrap_or(0);
        writeln!(file, "{stamp} {level} {}", redact(message))?;
        file.flush()
    }

    fn dir(&self) -> io::Result<PathBuf> {
        self.dir
            .lock()
            .map(|dir| dir.clone())
            .map_err(|_| io::Error::other("log unavailable"))
    }

    fn open_current(&self) -> io::Result<fs::File> {
        OpenOptions::new()
            .create(true)
            .append(true)
            .open(self.dir()?.join("notlate.log"))
    }

    fn rotate(&self) -> io::Result<()> {
        let mut guard = self
            .file
            .lock()
            .map_err(|_| io::Error::other("log unavailable"))?;
        *guard = None;
        let dir = self.dir()?;
        let oldest = dir.join(format!("notlate.{KEEP}.log"));
        let _ = fs::remove_file(oldest);
        for index in (1..KEEP).rev() {
            let from = dir.join(format!("notlate.{index}.log"));
            let to = dir.join(format!("notlate.{}.log", index + 1));
            let _ = fs::rename(from, to);
        }
        let _ = fs::rename(dir.join("notlate.log"), dir.join("notlate.1.log"));
        *guard = Some(self.open_current()?);
        Ok(())
    }
}

fn redact(message: &str) -> String {
    let lower = message.to_ascii_lowercase();
    if [
        "password",
        "passwd",
        "cookie",
        "token",
        "captcha",
        "验证码",
        "密码",
    ]
    .iter()
    .any(|key| lower.contains(key))
    {
        "[已过滤敏感内容]".into()
    } else {
        message.into()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn redacts_secret_keywords_and_writes_utf8_lines() -> io::Result<()> {
        let dir = std::env::temp_dir().join(format!("notlate-log-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        let logger = Logger::open(&dir);
        logger.write("INFO", "启动完成");
        logger.write("WARN", "password=secret");
        let text = fs::read_to_string(dir.join("notlate.log"))?;
        assert!(text.contains("启动完成"));
        assert!(text.contains("[已过滤敏感内容]"));
        assert!(!text.contains("secret"));
        fs::remove_dir_all(dir)
    }
}
