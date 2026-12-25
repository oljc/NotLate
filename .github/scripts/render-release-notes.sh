#!/usr/bin/env bash
set -euo pipefail

if [[ $# -ne 2 ]]; then
  echo "Usage: $0 <tag> <output-file>" >&2
  exit 1
fi

tag="$1"
output="$2"
repo="${GITHUB_REPOSITORY:-}"

if [[ -z "$repo" ]]; then
  echo "GITHUB_REPOSITORY is required" >&2
  exit 1
fi

if [[ ! "$tag" =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
  echo "Invalid release tag: $tag" >&2
  exit 1
fi

download_base="https://github.com/${repo}/releases/download/${tag}"

previous_tag=""
if command -v gh >/dev/null 2>&1; then
  previous_tag="$(
    gh release list \
      --repo "$repo" \
      --exclude-drafts \
      --exclude-pre-releases \
      --limit 100 \
      --json tagName,publishedAt \
      | jq -r --arg tag "$tag" '
        map(select(.tagName != $tag and .publishedAt != null))
        | sort_by(.publishedAt)
        | last
        | .tagName // empty
      '
  )"
fi

append_download_table() {
  cat <<EOF
## 下载

| 平台 | 架构 | 系统要求 | 安装包 |
| :--- | :--- | :--- | :--- |
| macOS | Apple Silicon | macOS 13+ | [NotLate-macos-arm64.dmg](${download_base}/NotLate-macos-arm64.dmg) |
| macOS | Intel | macOS 13+ | [NotLate-macos-x64.dmg](${download_base}/NotLate-macos-x64.dmg) |
| Windows | x64 | Windows 10 22H2+ / 11 | [NotLate-windows-x64.exe](${download_base}/NotLate-windows-x64.exe) |

完整性校验：[SHA256SUMS.txt](${download_base}/SHA256SUMS.txt)
EOF
}

append_install_notes() {
  cat <<'EOF'
## 安装说明

- macOS 安装包采用 ad-hoc 签名，尚未公证。首次启动如出现 Gatekeeper 提示，请在系统设置的「隐私与安全性」中确认应用状态。
- Windows 安装包尚未签名，运行需要 WebView2。系统可能出现 SmartScreen 或企业安全策略提示。
- SHA-256 仅用于校验文件完整性，不能替代身份签名。请遵守系统及企业安全策略，不要关闭安全控制。
- 卸载前请先从系统托盘退出应用。
EOF
}

commit_subject() {
  local subject="$1"
  subject="${subject#feat: }"
  subject="${subject#feat(*): }"
  subject="${subject#fix: }"
  subject="${subject#fix(*): }"
  subject="${subject#perf: }"
  subject="${subject#perf(*): }"
  subject="${subject#style: }"
  subject="${subject#style(*): }"
  subject="${subject#refactor: }"
  subject="${subject#refactor(*): }"
  subject="${subject#docs: }"
  subject="${subject#docs(*): }"
  subject="${subject#test: }"
  subject="${subject#test(*): }"
  subject="${subject#build: }"
  subject="${subject#build(*): }"
  subject="${subject#ci: }"
  subject="${subject#ci(*): }"
  subject="${subject#chore: }"
  subject="${subject#chore(*): }"
  printf '%s' "$subject"
}

classify_commit() {
  local subject="$1"
  if [[ "$subject" == feat:* || "$subject" == feat\(* ]]; then
    printf 'features'
  elif [[ "$subject" == fix:* || "$subject" == fix\(* ]]; then
    printf 'fixes'
  elif [[ "$subject" == perf:* || "$subject" == perf\(* || "$subject" == style:* || "$subject" == style\(* ]]; then
    printf 'improvements'
  else
    printf 'engineering'
  fi
}

append_section() {
  local title="$1"
  local items="$2"
  if [[ -n "$items" ]]; then
    printf '\n## %s\n\n%s\n' "$title" "$items"
  fi
}

{
  append_download_table
  printf '\n'

  if [[ -z "$previous_tag" ]]; then
    cat <<EOF
## Initial Release

NotLate ${tag} 是首个公开版本。这是一款面向 macOS 与 Windows 的轻量托盘考勤助手，用于在真实到岗、离岗且获得企业授权的前提下，协助完成上下班考勤、计划管理和结果查看。

应用以系统托盘为主要入口，业务状态、任务调度与本地持久化由 Rust 统一管理，界面使用系统 WebView。配置与执行记录保存在本机，不依赖独立服务器或云同步。自动执行默认关闭，需在完成账号验证并确认计划后由用户主动开启。

## 功能新增

- 系统托盘面板展示今日日期、考勤状态与计划时间，并提供上班打卡、下班打卡、状态刷新和功能入口。
- 支持固定时间与弹性区间。默认计划为上班 08:25、下班 17:31；上下班可分别配置定时、启动与唤醒触发。
- 按工作日、国务院办公厅 2026 与 2027 年节假日及调休安排判断执行日期，并允许覆盖单日规则。未收录官方安排的年份会明确提示，不会编造放假安排。
- 提供考勤计划、执行记录与应用设置。执行记录滚动保留最近 30 天，区分成功、跳过与异常。
- 支持验证登录、本地验证码识别、开机静默启动、系统通知，以及浅色、深色和跟随系统主题。识别失败会停止当前认证。
- 未验证账号、超出有效窗口、休息日或已有有效记录时，不会提交考勤。结果不确定时先核验，不宣称成功。

EOF
    append_install_notes
    cat <<EOF
- 换季日期尚未确认。确认前，下班自动执行会跳过；手动下班按 17:30 起判断。
- 当前目标考勤服务使用 HTTP，账号与密码以明文保存在本机配置中。请仅在授权环境使用，并妥善保管设备。

完整提交历史：[${tag}](https://github.com/${repo}/commits/${tag})
EOF
  else
    if ! git rev-parse --verify --quiet "${previous_tag}^{commit}" >/dev/null; then
      git fetch --no-tags origin "refs/tags/${previous_tag}:refs/tags/${previous_tag}"
    fi
    if ! git rev-parse --verify --quiet "${tag}^{commit}" >/dev/null; then
      git fetch --no-tags origin "refs/tags/${tag}:refs/tags/${tag}"
    fi

    features=""
    improvements=""
    fixes=""
    engineering=""

    while IFS= read -r subject; do
      [[ -z "$subject" ]] && continue
      bullet="- $(commit_subject "$subject")"
      case "$(classify_commit "$subject")" in
        features) features+="${bullet}"$'\n' ;;
        improvements) improvements+="${bullet}"$'\n' ;;
        fixes) fixes+="${bullet}"$'\n' ;;
        *) engineering+="${bullet}"$'\n' ;;
      esac
    done < <(git log --no-merges --pretty=format:'%s' "${previous_tag}..${tag}")

    printf '## 更新说明\n\n'
    printf 'NotLate %s 相对 %s 的变更如下。\n' "$tag" "$previous_tag"

    append_section "功能新增" "$features"
    append_section "体验优化" "$improvements"
    append_section "问题修复" "$fixes"
    append_section "工程改进" "$engineering"

    printf '\n'
    append_install_notes
    printf '\n完整变更记录：[%s...%s](https://github.com/%s/compare/%s...%s)\n' \
      "$previous_tag" "$tag" "$repo" "$previous_tag" "$tag"
  fi
} > "$output"
