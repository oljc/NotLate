use std::{
    env, fs, io,
    path::{Path, PathBuf},
    process::Command,
};

const LABEL: &str = "io.github.oljc.notlate";

pub(crate) fn set_autostart(enabled: bool) -> io::Result<()> {
    if cfg!(test) {
        return Ok(());
    }
    set_autostart_in(&autostart_path()?, enabled, &current_exe()?)
}

pub(crate) fn notify(title: &str, body: &str) -> io::Result<()> {
    if cfg!(test) {
        return Ok(());
    }
    notify_os(title, body)
}

fn current_exe() -> io::Result<PathBuf> {
    env::current_exe()
}

fn autostart_path() -> io::Result<PathBuf> {
    #[cfg(target_os = "macos")]
    {
        let home = env::var_os("HOME").ok_or(io::ErrorKind::NotFound)?;
        Ok(PathBuf::from(home)
            .join("Library/LaunchAgents")
            .join(format!("{LABEL}.plist")))
    }
    #[cfg(target_os = "windows")]
    {
        Ok(PathBuf::from(
            "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run\\NotLate",
        ))
    }
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    {
        Err(io::Error::other("当前平台不支持开机启动"))
    }
}

fn set_autostart_in(path: &Path, enabled: bool, exe: &Path) -> io::Result<()> {
    #[cfg(target_os = "macos")]
    {
        if !enabled {
            return match fs::remove_file(path) {
                Ok(()) => Ok(()),
                Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(()),
                Err(error) => Err(error),
            };
        }
        if let Some(parent) = path.parent() {
            fs::create_dir_all(parent)?;
        }
        fs::write(path, launch_agent(exe)?)?;
        Ok(())
    }
    #[cfg(target_os = "windows")]
    {
        let _ = path;
        if enabled {
            let value = format!("\"{}\" --silent", exe.display());
            let status = Command::new("reg")
                .args([
                    "add",
                    r"HKCU\Software\Microsoft\Windows\CurrentVersion\Run",
                    "/v",
                    "NotLate",
                    "/t",
                    "REG_SZ",
                    "/d",
                    &value,
                    "/f",
                ])
                .status()?;
            if status.success() {
                Ok(())
            } else {
                Err(io::Error::other("无法写入开机启动项"))
            }
        } else {
            let status = Command::new("reg")
                .args([
                    "delete",
                    r"HKCU\Software\Microsoft\Windows\CurrentVersion\Run",
                    "/v",
                    "NotLate",
                    "/f",
                ])
                .status()?;
            if status.success() || status.code() == Some(1) {
                Ok(())
            } else {
                Err(io::Error::other("无法移除开机启动项"))
            }
        }
    }
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    {
        let _ = (path, enabled, exe);
        Err(io::Error::other("当前平台不支持开机启动"))
    }
}

#[cfg(target_os = "macos")]
fn launch_agent(exe: &Path) -> io::Result<String> {
    let exe = exe
        .to_str()
        .ok_or_else(|| io::Error::other("程序路径无效"))?;
    Ok(format!(
        r#"<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>{LABEL}</string>
  <key>ProgramArguments</key>
  <array>
    <string>{}</string>
    <string>--silent</string>
  </array>
  <key>RunAtLoad</key>
  <true/>
</dict>
</plist>
"#,
        xml_escape(exe)
    ))
}

#[cfg(target_os = "macos")]
fn xml_escape(value: &str) -> String {
    value
        .replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
}

fn notify_os(title: &str, body: &str) -> io::Result<()> {
    #[cfg(target_os = "macos")]
    {
        let script = format!(
            "display notification {} with title {}",
            apple_string(body),
            apple_string(title)
        );
        let status = Command::new("osascript").args(["-e", &script]).status()?;
        if status.success() {
            Ok(())
        } else {
            Err(io::Error::other("无法发送系统通知"))
        }
    }
    #[cfg(target_os = "windows")]
    {
        let script = format!(
            "[Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] > $null; $xml = [Windows.UI.Notifications.ToastNotificationManager]::GetTemplateContent([Windows.UI.Notifications.ToastTemplateType]::ToastText02); $xml.GetElementsByTagName('text').Item(0).AppendChild($xml.CreateTextNode({})) > $null; $xml.GetElementsByTagName('text').Item(1).AppendChild($xml.CreateTextNode({})) > $null; [Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier('NotLate').Show([Windows.UI.Notifications.ToastNotification]::new($xml))",
            powershell_string(title),
            powershell_string(body)
        );
        let status = Command::new("powershell")
            .args(["-NoProfile", "-NonInteractive", "-Command", &script])
            .status()?;
        if status.success() {
            Ok(())
        } else {
            Err(io::Error::other("无法发送系统通知"))
        }
    }
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    {
        let _ = (title, body);
        Err(io::Error::other("当前平台不支持系统通知"))
    }
}

#[cfg(target_os = "macos")]
fn apple_string(value: &str) -> String {
    format!("\"{}\"", value.replace('\\', "\\\\").replace('"', "\\\""))
}

#[cfg(target_os = "windows")]
fn powershell_string(value: &str) -> String {
    format!("'{}'", value.replace('\'', "''"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn writes_and_removes_a_silent_launch_agent_without_touching_the_real_home() -> io::Result<()> {
        let dir = env::temp_dir().join(format!("notlate-autostart-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir)?;
        let path = dir.join("agent.plist");
        let exe = PathBuf::from("/Applications/NotLate.app/Contents/MacOS/notlate");
        set_autostart_in(&path, true, &exe)?;
        #[cfg(target_os = "macos")]
        {
            let text = fs::read_to_string(&path)?;
            assert!(text.contains("--silent"));
            assert!(text.contains("/Applications/NotLate.app/Contents/MacOS/notlate"));
        }
        set_autostart_in(&path, false, &exe)?;
        assert!(!path.exists());
        fs::remove_dir_all(dir)
    }
}
