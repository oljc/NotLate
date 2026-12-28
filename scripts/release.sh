#!/usr/bin/env bash
# NotLate release entrypoint: version bump, changelog, notes, and publish prep.

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
RELEASE_TAG_PATTERN='^v[0-9]+\.[0-9]+\.[0-9]+$'
VERSION_PATTERN='^[0-9]+\.[0-9]+\.[0-9]+$'

die() {
  echo "error: $*" >&2
  exit 1
}

require_cmd() {
  command -v "$1" >/dev/null 2>&1 || die "missing required command: $1"
}

git_cliff() {
  (
    cd "$ROOT"
    if command -v git-cliff >/dev/null 2>&1; then
      git-cliff "$@"
      return
    fi
    if [[ -f "$ROOT/node_modules/.bin/git-cliff" || -f "$ROOT/node_modules/.bin/git-cliff.cmd" ]]; then
      pnpm exec git-cliff "$@"
      return
    fi
    die "git-cliff 2.14.2 is required; run pnpm install --frozen-lockfile"
  )
}

read_package_version() {
  node -e 'const fs=require("fs"); const pkg=JSON.parse(fs.readFileSync(process.argv[1],"utf8")); if(typeof pkg.version!=="string") process.exit(1); process.stdout.write(pkg.version);' \
    "$ROOT/package.json"
}

read_cargo_version() {
  node -e '
    const fs = require("fs");
    const text = fs.readFileSync(process.argv[1], "utf8");
    const match = text.match(/^version\s*=\s*"([^"]+)"/m);
    if (!match) process.exit(1);
    process.stdout.write(match[1]);
  ' "$ROOT/src-tauri/Cargo.toml"
}

read_cargo_lock_version() {
  node -e '
    const fs = require("fs");
    const text = fs.readFileSync(process.argv[1], "utf8").replace(/\r\n/g, "\n");
    const match = text.match(/\[\[package\]\]\nname = "notlate"\nversion = "([^"]+)"/);
    if (!match) process.exit(1);
    process.stdout.write(match[1]);
  ' "$ROOT/src-tauri/Cargo.lock"
}

assert_semver() {
  [[ "$1" =~ $VERSION_PATTERN ]] || die "invalid version: $1"
}

assert_tag() {
  [[ "$1" =~ $RELEASE_TAG_PATTERN ]] || die "invalid release tag: $1"
}

tag_from_version() {
  printf 'v%s\n' "$1"
}

version_from_tag() {
  printf '%s\n' "${1#v}"
}

latest_release_tag() {
  git -C "$ROOT" tag --list 'v[0-9]*.[0-9]*.[0-9]*' --sort=-v:refname | head -n 1
}

bump_version() {
  local current="$1"
  local bump="$2"
  assert_semver "$current"
  node -e '
    const current = process.argv[1];
    const bump = process.argv[2];
    const parts = current.split(".").map((part) => Number(part));
    if (parts.length !== 3 || parts.some((part) => !Number.isInteger(part) || part < 0)) {
      process.exit(1);
    }
    if (bump === "major") {
      parts[0] += 1;
      parts[1] = 0;
      parts[2] = 0;
    } else if (bump === "minor") {
      parts[1] += 1;
      parts[2] = 0;
    } else if (bump === "patch") {
      parts[2] += 1;
    } else {
      process.exit(1);
    }
    process.stdout.write(parts.join("."));
  ' "$current" "$bump"
}

write_package_version() {
  local version="$1"
  node -e '
    const fs = require("fs");
    const path = process.argv[1];
    const version = process.argv[2];
    const pkg = JSON.parse(fs.readFileSync(path, "utf8"));
    pkg.version = version;
    fs.writeFileSync(path, `${JSON.stringify(pkg, null, 2)}\n`);
  ' "$ROOT/package.json" "$version"
}

write_cargo_version() {
  local version="$1"
  node -e '
    const fs = require("fs");
    const path = process.argv[1];
    const version = process.argv[2];
    const text = fs.readFileSync(path, "utf8");
    if (!/^version\s*=\s*"[^"]+"/m.test(text)) process.exit(1);
    fs.writeFileSync(path, text.replace(/^version\s*=\s*"[^"]+"/m, `version = "${version}"`));
  ' "$ROOT/src-tauri/Cargo.toml" "$version"
}

write_cargo_lock_version() {
  local version="$1"
  node -e '
    const fs = require("fs");
    const path = process.argv[1];
    const version = process.argv[2];
    const raw = fs.readFileSync(path, "utf8");
    const newline = raw.includes("\r\n") ? "\r\n" : "\n";
    const text = raw.replace(/\r\n/g, "\n");
    const next = text.replace(
      /(\[\[package\]\]\nname = "notlate"\nversion = ")[^"]+(")/,
      `$1${version}$2`,
    );
    if (next === text && !text.includes(`name = "notlate"\nversion = "${version}"`)) {
      process.exit(1);
    }
    fs.writeFileSync(path, next.replace(/\n/g, newline));
  ' "$ROOT/src-tauri/Cargo.lock" "$version"
}

github_repository() {
  if [[ -n "${GITHUB_REPOSITORY:-}" ]]; then
    printf '%s\n' "$GITHUB_REPOSITORY"
    return
  fi
  local remote
  remote="$(git -C "$ROOT" remote get-url origin 2>/dev/null || true)"
  if [[ "$remote" =~ github.com[:/](.+/[^/.]+)(\.git)?$ ]]; then
    printf '%s\n' "${BASH_REMATCH[1]}"
    return
  fi
  printf 'oljc/NotLate\n'
}

changelog_epoch() {
  git -C "$ROOT" log --diff-filter=A --reverse --format='%H' -- cliff.toml | head -n 1
}

is_legacy_commit() {
  local commit="$1"
  local epoch="$2"
  [[ -n "$epoch" ]] || return 1
  [[ "$commit" != "$epoch" ]] || return 1
  git -C "$ROOT" merge-base --is-ancestor "$commit" "$epoch"
}

check_versions() {
  require_cmd node
  local expected_tag="${1:-}"
  local package_version cargo_version lock_version tauri_version expected_version

  package_version="$(read_package_version)"
  cargo_version="$(read_cargo_version)"
  lock_version="$(read_cargo_lock_version)"
  assert_semver "$package_version"

  if [[ "$package_version" != "$cargo_version" || "$package_version" != "$lock_version" ]]; then
    die "version mismatch: package.json=$package_version Cargo.toml=$cargo_version Cargo.lock=$lock_version"
  fi

  tauri_version="$(
    node -e '
      const fs = require("fs");
      const conf = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
      process.stdout.write(String(conf.version ?? ""));
    ' "$ROOT/src-tauri/tauri.conf.json"
  )"

  if [[ "$tauri_version" != "../package.json" && "$tauri_version" != "$package_version" ]]; then
    die "tauri.conf.json version must be ../package.json or $package_version, found $tauri_version"
  fi

  if [[ -n "$expected_tag" ]]; then
    assert_tag "$expected_tag"
    expected_version="$(version_from_tag "$expected_tag")"
    if [[ "$package_version" != "$expected_version" ]]; then
      die "tag $expected_tag does not match source version $package_version"
    fi
  fi

  echo "versions aligned at $package_version"
}

commit_footer_value() {
  local message="$1"
  local token="$2"
  printf '%s\n' "$message" | awk -v token="$token" '
    $0 ~ "^" token ":[[:space:]]*" {
      sub("^" token ":[[:space:]]*", "", $0)
      print
      exit
    }
  '
}

validate_commits() {
  local range="${1:-}"
  local latest_tag epoch failures conventional_re category_re generic_re
  local commit subject message note category breaking

  if [[ -z "$range" ]]; then
    latest_tag="$(latest_release_tag)"
    if [[ -n "$latest_tag" ]]; then
      range="${latest_tag}..HEAD"
    else
      range="HEAD"
    fi
  fi

  epoch="$(changelog_epoch)"
  failures=0
  conventional_re='^(feat|fix|perf|refactor|style|docs|test|build|ci|chore|revert)(\([a-z0-9._/-]+\))?(!)?: .+'
  category_re='^(feature|improvement|fix|performance|security|breaking)$'
  generic_re='^(更新|优化|修复|改进|调整|完善)(了)?(一下|相关)?(功能|问题|体验|内容)?[。.!！]?$'

  while IFS= read -r commit; do
    [[ -n "$commit" ]] || continue
    subject="$(git -C "$ROOT" log -1 --format='%s' "$commit")"
    message="$(git -C "$ROOT" log -1 --format='%B' "$commit")"

    if [[ "$subject" =~ ^Merge\  ]]; then
      continue
    fi

    if is_legacy_commit "$commit" "$epoch"; then
      continue
    fi

    if [[ -n "$epoch" && "$commit" == "$epoch" ]]; then
      note="$(commit_footer_value "$message" "Release-Note")"
      if [[ -z "$note" || "$note" == "skip" ]]; then
        continue
      fi
    fi

    if [[ ! "$subject" =~ $conventional_re ]]; then
      echo "error: $commit is not a Conventional Commit: $subject" >&2
      failures=$((failures + 1))
      continue
    fi

    note="$(commit_footer_value "$message" "Release-Note")"
    category="$(commit_footer_value "$message" "Release-Note-Category")"
    breaking=0
    if [[ "$subject" =~ ^[a-z]+(\([a-z0-9._/-]+\))?!: ]] || printf '%s\n' "$message" | grep -q '^BREAKING CHANGE:'; then
      breaking=1
    fi

    if [[ -z "$note" ]]; then
      echo "error: $commit is missing Release-Note footer: $subject" >&2
      failures=$((failures + 1))
      continue
    fi

    if [[ "$note" == "skip" ]]; then
      if [[ "$breaking" -eq 1 ]]; then
        echo "error: $commit is breaking and cannot use Release-Note: skip" >&2
        failures=$((failures + 1))
      fi
      continue
    fi

    if [[ -n "$category" && ! "$category" =~ $category_re ]]; then
      echo "error: $commit has invalid Release-Note-Category: $category" >&2
      failures=$((failures + 1))
    fi

    if ! node -e 'process.exit(/\p{Script=Han}/u.test(process.argv[1]) ? 0 : 1)' "$note"; then
      echo "error: $commit Release-Note must be a concrete Chinese user-facing note" >&2
      failures=$((failures + 1))
    fi

    if [[ "$note" =~ $generic_re ]]; then
      echo "error: $commit Release-Note is too generic: $note" >&2
      failures=$((failures + 1))
    fi
  done < <(git -C "$ROOT" rev-list --reverse "$range")

  if [[ "$failures" -ne 0 ]]; then
    die "$failures commit(s) failed release-note validation"
  fi

  echo "release notes validated for $range"
}

normalize_changelog() {
  node -e '
    const fs = require("fs");
    const input = fs.readFileSync(0, "utf8").replace(/\r\n/g, "\n");
    const lines = input.split("\n");
    const output = [];
    let inGroup = false;
    const seen = new Set();

    const flushBlank = () => {
      if (output.length === 0) return;
      if (output[output.length - 1] !== "") output.push("");
    };

    for (const raw of lines) {
      const line = raw.replace(/\s+$/, "");
      if (line.startsWith("## ")) {
        flushBlank();
        output.push(line);
        inGroup = false;
        seen.clear();
        continue;
      }
      if (line.startsWith("### ")) {
        flushBlank();
        output.push(line);
        output.push("");
        inGroup = true;
        seen.clear();
        continue;
      }
      if (inGroup && line.startsWith("- ")) {
        const note = line.replace(/ \(\[[0-9a-f]+\]\([^)]+\)\)\s*$/, "");
        if (seen.has(note)) continue;
        seen.add(note);
        output.push(line);
        continue;
      }
      if (line === "") {
        if (output.length > 0 && output[output.length - 1] !== "") output.push("");
        continue;
      }
      if (inGroup && output[output.length - 1] !== "" && !output[output.length - 1].startsWith("- ")) {
        output.push("");
      }
      inGroup = false;
      output.push(line);
    }

    process.stdout.write(output.join("\n").replace(/\n{3,}/g, "\n\n").trim() + "\n");
  '
}

remove_version_section() {
  local file="$1"
  local version="$2"
  node -e '
    const fs = require("fs");
    const path = process.argv[1];
    const version = process.argv[2];
    if (!fs.existsSync(path)) process.exit(0);
    const text = fs.readFileSync(path, "utf8").replace(/\r\n/g, "\n");
    const heading = `## [${version}]`;
    const start = text.indexOf(heading);
    if (start === -1) process.exit(0);
    const rest = text.slice(start + heading.length);
    const next = rest.search(/\n## \[/);
    const end = next === -1 ? text.length : start + heading.length + next + 1;
    const nextText = `${text.slice(0, start).trimEnd()}\n\n${text.slice(end).trimStart()}`.trim() + "\n";
    fs.writeFileSync(path, nextText);
  ' "$file" "$version"
}

generate_changelog() {
  require_cmd node
  local mode=""
  local tag=""
  local output=""
  local prepend=""
  local generated normalized version tmp

  while [[ $# -gt 0 ]]; do
    case "$1" in
      --tag)
        tag="${2:-}"
        shift 2
        ;;
      --current)
        mode="current"
        shift
        ;;
      --unreleased)
        mode="unreleased"
        shift
        ;;
      --output)
        output="${2:-}"
        shift 2
        ;;
      --prepend)
        prepend="${2:-}"
        mode="unreleased"
        shift 2
        ;;
      *)
        die "usage: release.sh changelog [--current] [--unreleased] [--tag vX.Y.Z] [--prepend CHANGELOG.md] [--output FILE]"
        ;;
    esac
  done

  if [[ -z "$mode" ]]; then
    if [[ -n "$tag" ]]; then
      mode="unreleased"
    else
      die "usage: release.sh changelog [--current] [--unreleased] [--tag vX.Y.Z] [--prepend CHANGELOG.md] [--output FILE]"
    fi
  fi

  if [[ "$mode" != "current" ]]; then
    [[ -n "$tag" ]] || die "changelog generation requires --tag vX.Y.Z"
    assert_tag "$tag"
  fi

  if [[ "$mode" == "current" ]]; then
    generated="$(git_cliff --config "$ROOT/cliff.toml" --offline --strip header --current)"
  else
    generated="$(git_cliff --config "$ROOT/cliff.toml" --offline --strip header --unreleased --tag "$tag")"
  fi

  normalized="$(printf '%s\n' "$generated" | normalize_changelog)"

  if [[ -n "$prepend" ]]; then
    version="$(version_from_tag "$tag")"
    if [[ ! -f "$prepend" ]]; then
      cat > "$prepend" <<'EOF'
# 更新日志

本文件记录面向用户的版本变更。内部维护提交不会出现在此处。
EOF
    fi
    remove_version_section "$prepend" "$version"
    tmp="$(mktemp)"
    {
      node -e '
        const fs = require("fs");
        const text = fs.readFileSync(process.argv[1], "utf8").replace(/\r\n/g, "\n");
        const marker = "本文件记录面向用户的版本变更。内部维护提交不会出现在此处。";
        const index = text.indexOf(marker);
        if (index === -1) {
          process.stdout.write(text.trimEnd() + "\n");
          process.exit(0);
        }
        process.stdout.write(text.slice(0, index + marker.length).trimEnd() + "\n");
      ' "$prepend"
      printf '\n%s\n' "$normalized"
      node -e '
        const fs = require("fs");
        const text = fs.readFileSync(process.argv[1], "utf8").replace(/\r\n/g, "\n");
        const marker = "本文件记录面向用户的版本变更。内部维护提交不会出现在此处。";
        const index = text.indexOf(marker);
        const body = index === -1 ? text : text.slice(index + marker.length);
        const trimmed = body.trim();
        if (trimmed) process.stdout.write(`\n${trimmed}\n`);
      ' "$prepend"
    } > "$tmp"
    mv "$tmp" "$prepend"
    echo "updated $prepend for $tag"
    return
  fi

  if [[ -n "$output" ]]; then
    printf '%s\n' "$normalized" > "$output"
    echo "wrote $output"
  else
    printf '%s\n' "$normalized"
  fi
}

extract_changelog_section() {
  local version_or_tag="${1:-}"
  local version changelog
  [[ -n "$version_or_tag" ]] || die "usage: release.sh extract-section <version|tag>"

  if [[ "$version_or_tag" =~ $RELEASE_TAG_PATTERN ]]; then
    version="$(version_from_tag "$version_or_tag")"
  else
    version="$version_or_tag"
    assert_semver "$version"
  fi

  changelog="$ROOT/CHANGELOG.md"
  [[ -f "$changelog" ]] || die "CHANGELOG.md is missing"

  node -e '
    const fs = require("fs");
    const version = process.argv[1];
    const text = fs.readFileSync(process.argv[2], "utf8").replace(/\r\n/g, "\n");
    const heading = `## [${version}]`;
    const start = text.indexOf(heading);
    if (start === -1) {
      console.error(`CHANGELOG.md is missing section ${heading}`);
      process.exit(1);
    }
    const fromHeading = text.slice(start);
    const next = fromHeading.slice(heading.length).search(/\n## \[/);
    const section = (next === -1 ? fromHeading : fromHeading.slice(0, heading.length + next)).trim();
    if (!section) process.exit(1);
    process.stdout.write(`${section}\n`);
  ' "$version" "$changelog"
}

verify_changelog() {
  local tag="${1:-}"
  local section version generated normalized_section normalized_generated
  [[ -n "$tag" ]] || die "usage: release.sh verify-changelog <tag>"
  assert_tag "$tag"

  section="$(extract_changelog_section "$tag")"
  version="$(version_from_tag "$tag")"

  if [[ "$version" == "0.1.0" ]]; then
    echo "accepted historical changelog section for $tag"
    return
  fi

  generated="$(generate_changelog --current)"
  normalized_section="$(printf '%s\n' "$section" | node -e 'const fs=require("fs"); process.stdout.write(fs.readFileSync(0,"utf8").replace(/\r\n/g,"\n").trim()+"\n");')"
  normalized_generated="$(printf '%s\n' "$generated" | node -e 'const fs=require("fs"); process.stdout.write(fs.readFileSync(0,"utf8").replace(/\r\n/g,"\n").trim()+"\n");')"

  if [[ "$normalized_section" != "$normalized_generated" ]]; then
    echo "error: CHANGELOG.md section for $tag does not match git-cliff output" >&2
    diff -u <(printf '%s\n' "$normalized_section") <(printf '%s\n' "$normalized_generated") >&2 || true
    exit 1
  fi

  echo "changelog section for $tag matches git-cliff"
}

render_release_page() {
  if [[ $# -lt 2 || $# -gt 3 ]]; then
    die "usage: release.sh render-page <tag> <output-file> [sha256sums-file]"
  fi

  local tag="$1"
  local output="$2"
  local checksums="${3:-}"
  local repo version download_base section notes previous_tag

  assert_tag "$tag"
  repo="$(github_repository)"
  version="$(version_from_tag "$tag")"
  download_base="https://github.com/${repo}/releases/download/${tag}"
  section="$(extract_changelog_section "$tag")"
  notes="$(
    printf '%s\n' "$section" | node -e '
      const fs = require("fs");
      const text = fs.readFileSync(0, "utf8").replace(/\r\n/g, "\n").trim().split("\n");
      process.stdout.write(text.slice(1).join("\n").trim());
    '
  )"
  previous_tag="$(
    git -C "$ROOT" tag --list 'v[0-9]*.[0-9]*.[0-9]*' --sort=-v:refname \
      | awk -v tag="$tag" '$0 != tag { print; exit }'
  )"

  {
    printf 'NotLate %s\n\n' "$tag"
    if [[ -n "$notes" ]]; then
      printf '## 更新内容\n\n%s\n\n' "$notes"
    fi

    cat <<EOF
## 下载

| 平台 | 架构 | 系统要求 | 安装包 |
| :--- | :--- | :--- | :--- |
| macOS | Apple Silicon | macOS 13+ | [NotLate-macos-arm64.dmg](${download_base}/NotLate-macos-arm64.dmg) |
| macOS | Intel | macOS 13+ | [NotLate-macos-x64.dmg](${download_base}/NotLate-macos-x64.dmg) |
| Windows | x64 | Windows 10 22H2+ / 11 | [NotLate-windows-x64.exe](${download_base}/NotLate-windows-x64.exe) |

## 安装说明

- macOS 安装包采用 ad-hoc 签名，尚未公证。首次启动如出现 Gatekeeper 提示，请在系统设置的「隐私与安全性」中确认应用状态。
- Windows 安装包尚未签名，运行需要 WebView2。系统可能出现 SmartScreen 或企业安全策略提示。
- Windows 10 常规支持已结束，兼容不代表安全推荐。
- SHA-256 仅用于校验文件完整性，不能替代身份签名。请遵守系统及企业安全策略，不要关闭安全控制。
- 卸载前请先从系统托盘退出应用。

## 校验

EOF

    if [[ -n "$checksums" && -f "$checksums" ]]; then
      printf '```\n'
      cat "$checksums"
      printf '```\n\n'
    fi

    printf '完整性校验文件：[SHA256SUMS.txt](%s/SHA256SUMS.txt)\n\n' "$download_base"

    if [[ -n "$previous_tag" ]]; then
      printf '完整变更记录：[CHANGELOG.md](https://github.com/%s/blob/%s/CHANGELOG.md) · [%s...%s](https://github.com/%s/compare/%s...%s)\n' \
        "$repo" "$tag" "$previous_tag" "$tag" "$repo" "$previous_tag" "$tag"
    else
      printf '完整变更记录：[CHANGELOG.md](https://github.com/%s/blob/%s/CHANGELOG.md) · [%s](https://github.com/%s/commits/%s)\n' \
        "$repo" "$tag" "$tag" "$repo" "$tag"
    fi
  } > "$output"
}

run_release() {
  local bump="$1"
  local dry_run=0
  shift || true

  while [[ $# -gt 0 ]]; do
    case "$1" in
      --dry-run)
        dry_run=1
        shift
        ;;
      *)
        die "usage: release.sh <patch|minor|major> [--dry-run]"
        ;;
    esac
  done

  require_cmd git
  require_cmd node
  require_cmd pnpm
  cd "$ROOT"

  local branch current_version latest_tag latest_version recover_tag head_subject
  local resume=0 next_version="" next_tag="" head_commit remote_commit parent_commit

  branch="$(git rev-parse --abbrev-ref HEAD)"
  [[ "$branch" == "main" ]] || die "release must run on main, current branch is $branch"

  if [[ -n "$(git status --porcelain)" ]]; then
    die "working tree must be clean before release"
  fi

  if [[ "$dry_run" -eq 0 ]]; then
    git fetch origin --tags
  fi

  check_versions

  current_version="$(read_package_version)"
  latest_tag="$(latest_release_tag)"

  if [[ -n "$latest_tag" ]]; then
    latest_version="$(version_from_tag "$latest_tag")"
    if [[ "$current_version" != "$latest_version" ]]; then
      recover_tag="$(tag_from_version "$current_version")"
      head_subject="$(git log -1 --format='%s')"
      if [[ "$head_subject" == "chore(release): prepare ${recover_tag}" ]]; then
        echo "resuming unpublished release $recover_tag"
        next_version="$current_version"
        next_tag="$recover_tag"
        resume=1
      elif ! git rev-parse --verify --quiet "refs/tags/${recover_tag}" >/dev/null; then
        echo "releasing unpublished version $current_version"
        next_version="$current_version"
        next_tag="$recover_tag"
      else
        die "package version $current_version does not match latest tag $latest_tag"
      fi
    fi
  fi

  if [[ "$resume" -eq 0 && -z "$next_version" ]]; then
    next_version="$(bump_version "$current_version" "$bump")"
    next_tag="$(tag_from_version "$next_version")"
  fi

  if [[ "$dry_run" -eq 0 ]] && git rev-parse --verify --quiet origin/main >/dev/null; then
    head_commit="$(git rev-parse HEAD)"
    remote_commit="$(git rev-parse origin/main)"
    if [[ "$resume" -eq 1 ]]; then
      parent_commit="$(git rev-parse HEAD^)"
      if [[ "$head_commit" != "$remote_commit" && "$parent_commit" != "$remote_commit" ]]; then
        die "local release commit is not based on origin/main"
      fi
    elif [[ "$head_commit" != "$remote_commit" ]]; then
      die "main must match origin/main before release"
    fi
  fi

  if git rev-parse --verify --quiet "refs/tags/${next_tag}" >/dev/null; then
    die "tag $next_tag already exists"
  fi

  if [[ "$resume" -eq 0 ]]; then
    validate_commits "${latest_tag:+$latest_tag..}HEAD"
  fi

  if [[ "$dry_run" -eq 1 ]]; then
    echo "dry-run: $current_version -> $next_version"
    if [[ "$resume" -eq 0 ]]; then
      generate_changelog --unreleased --tag "$next_tag"
    fi
    return
  fi

  if [[ "${NOTLATE_RELEASE_SKIP_GATES:-}" != "1" ]]; then
    pnpm check
    pnpm test
  fi

  if [[ "$resume" -eq 0 ]]; then
    write_package_version "$next_version"
    write_cargo_version "$next_version"
    write_cargo_lock_version "$next_version"
    check_versions "$next_tag"
    generate_changelog --tag "$next_tag" --prepend CHANGELOG.md
    extract_changelog_section "$next_tag" >/dev/null

    git add package.json src-tauri/Cargo.toml src-tauri/Cargo.lock CHANGELOG.md
    git commit -m "$(cat <<EOF
chore(release): prepare ${next_tag}

Release-Note: skip
EOF
)"
  fi

  if git config --get tag.gpgsign | grep -qi '^true$'; then
    git tag -s -m "NotLate ${next_tag}" "$next_tag"
  else
    git tag -a -m "NotLate ${next_tag}" "$next_tag"
  fi

  git push origin HEAD
  git push origin "$next_tag"

  echo "pushed ${next_tag}; GitHub Actions will build, verify, and publish the release"
}

usage() {
  cat <<'EOF' >&2
Usage:
  pnpm release:patch | pnpm release:minor | pnpm release:major
  bash scripts/release.sh <patch|minor|major> [--dry-run]
  bash scripts/release.sh check-versions [vX.Y.Z]
  bash scripts/release.sh validate-commits [range]
  bash scripts/release.sh changelog [--current] [--unreleased] [--tag vX.Y.Z] [--prepend CHANGELOG.md]
  bash scripts/release.sh verify-changelog <vX.Y.Z>
  bash scripts/release.sh render-page <vX.Y.Z> <output-file> [sha256sums-file]
EOF
  exit 1
}

main() {
  set -euo pipefail
  local command="${1:-}"
  [[ -n "$command" ]] || usage
  shift || true

  case "$command" in
    patch | minor | major)
      run_release "$command" "$@"
      ;;
    check-versions)
      check_versions "$@"
      ;;
    validate-commits)
      validate_commits "$@"
      ;;
    changelog)
      generate_changelog "$@"
      ;;
    extract-section)
      extract_changelog_section "$@"
      ;;
    verify-changelog)
      verify_changelog "$@"
      ;;
    render-page)
      render_release_page "$@"
      ;;
    *)
      usage
      ;;
  esac
}

if [[ "${BASH_SOURCE[0]}" == "$0" ]]; then
  main "$@"
fi
