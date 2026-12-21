#!/usr/bin/env bash
set -euo pipefail

mode=${1:?usage: evidence-branch.sh publish|prune}
branch=ci-evidence
ref=refs/heads/$branch
sweep_limit=${SWEEP_LIMIT:-20}
sweep_min_age=${SWEEP_MIN_AGE:-3600}
export GIT_NO_LAZY_FETCH=1

case "$mode" in
  publish)
    : "${DIR:?}" "${IN:?}" "${FILES:?}"
    title="Evidence for #$PR at ${DIR##*/}"
    ;;
  prune) title="Prune evidence for #$PR" ;;
  *)
    echo "Unknown mode: $mode" >&2
    exit 2
    ;;
esac

pr_info() {
  local out err rc=0
  err=$(mktemp)
  out=$(gh api "repos/$GH_REPO/pulls/$1" \
    --jq '"\(.state) \(if .closed_at then now - (.closed_at | fromdateiso8601) | floor else -1 end)"' 2> "$err") || rc=$?
  if [ "$rc" -eq 0 ]; then
    rm -f "$err"
    echo "$out"
    return 0
  fi
  if grep -qE 'HTTP (403|429)' "$err"; then
    rc=2
  else
    rc=1
  fi
  rm -f "$err"

  return "$rc"
}

sweeping=true
checked=0
declare -A verdict=()

stop_sweep() {
  if [ "$sweeping" = true ]; then
    echo "GitHub is throttling this token: stopping the sweep and keeping every other folder"
  fi
  sweeping=false
}

sweepable() {
  local state age
  read -r state age <<< "$1"
  [ "$state" = closed ] && [ "$age" -ge "$sweep_min_age" ]
}

classify() {
  local number=$1 info rc=0
  [ -z "${verdict[$number]:-}" ] || return 0
  if [ "$sweeping" != true ] || grep -qx "$number" <<< "$open"; then
    verdict[$number]=keep
    return 0
  fi
  if [ "$checked" -ge "$sweep_limit" ]; then
    verdict[$number]=keep
    return 0
  fi
  checked=$((checked + 1))
  info=$(pr_info "$number") || rc=$?
  case $rc in
    0)
      if sweepable "$info"; then
        verdict[$number]=sweep
      else
        verdict[$number]=keep
      fi
      ;;
    2)
      stop_sweep
      verdict[$number]=keep
      ;;
    *)
      echo "Keeping pr-$number: could not read its state"
      verdict[$number]=keep
      ;;
  esac
}

read_own_state() {
  if ! own=$(pr_info "$PR"); then
    echo "Could not read the state of #$PR" >&2
    exit 1
  fi
  own=${own%% *}
}

publish=false
own_closed=false
case "$mode" in
  publish)
    read_own_state
    [ "$own" != open ] || publish=true
    ;;
  prune)
    if own=$(pr_info "$PR") && [ "${own%% *}" = closed ]; then
      own_closed=true
    else
      echo "Keeping pr-$PR: it is not confirmed closed"
    fi
    ;;
esac

reconfirm() {
  local changed=0 folder number info rc
  for folder in "${stale[@]}"; do
    number=${folder#pr-}
    [ "$number" != "$PR" ] || continue
    if [ "$sweeping" != true ]; then
      changed=1
      break
    fi
    rc=0
    info=$(pr_info "$number") || rc=$?
    if [ "$rc" -eq 2 ]; then
      stop_sweep
      changed=1
    elif [ "$rc" -ne 0 ] || ! sweepable "$info"; then
      echo "Keeping pr-$number: its state changed before the push"
      verdict[$number]=keep
      changed=1
    fi
  done
  if [ "$publish" = true ]; then
    if ! info=$(pr_info "$PR"); then
      echo "Could not read the state of #$PR right before the push: publishing nothing" >&2
      echo "published=false" >> "${GITHUB_OUTPUT:-/dev/null}"
      exit 1
    fi
    if [ "${info%% *}" != open ]; then
      publish=false
      changed=1
    fi
  fi
  if [ "$own_closed" = true ]; then
    if ! info=$(pr_info "$PR") || [ "${info%% *}" != closed ]; then
      own_closed=false
      changed=1
    fi
  fi

  return "$changed"
}

work=$(mktemp -d)
cd "$work"
git init -q
git config user.name "github-actions[bot]"
git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
git remote add origin "https://x-access-token:${GH_TOKEN}@github.com/${GH_REPO}.git"

open=""
listed=false
published=false
attempt=1
while :; do
  rm -f .git/index
  old=""
  if ! refs=$(git ls-remote -q origin "$ref"); then
    echo "Could not read the $branch branch" >&2
    exit 1
  fi
  if [ -n "$(awk -v ref="$ref" '$2 == ref' <<< "$refs")" ]; then
    git fetch -q --depth=1 --filter=blob:none --no-tags origin "$ref"
    old=$(git rev-parse FETCH_HEAD)
    git read-tree "$old"
  elif [ "$mode" = prune ]; then
    echo "No $branch branch"
    exit 0
  fi

  if [ -n "$old" ] && [ "$listed" = false ]; then
    listed=true
    if ! open=$(gh api --paginate "repos/$GH_REPO/pulls?state=open&per_page=100" --jq '.[].number'); then
      echo "Could not list the open pull requests: skipping the sweep"
      sweeping=false
    fi
  fi

  stale=()
  if [ -n "$old" ]; then
    for folder in $(git ls-tree -d --name-only "$old" | grep -E '^pr-[0-9]+$' || true); do
      number=${folder#pr-}
      if [ "$number" = "$PR" ]; then
        if [ "$publish" = true ] || [ "$own_closed" = true ]; then
          stale+=("$folder")
        fi
        continue
      fi
      classify "$number"
      if [ "$sweeping" = true ] && [ "${verdict[$number]}" = sweep ]; then
        stale+=("$folder")
      fi
    done
  fi
  for folder in "${stale[@]}"; do
    git rm -r -q --cached "$folder" > /dev/null
  done

  written=()
  if [ "$publish" = true ]; then
    for f in $FILES; do
      [ "$(stat -c %s "$IN/$f" 2> /dev/null || stat -f %z "$IN/$f")" -le 10000000 ] || continue
      git update-index --add --cacheinfo 100644 "$(git hash-object -w "$IN/$f")" "$DIR/$f"
      written+=("$f")
    done
  elif [ "$mode" = publish ]; then
    echo "#$PR is not open: publishing nothing"
  fi

  tree=$(git write-tree --missing-ok)
  if [ -n "$old" ] && [ "$tree" = "$(git rev-parse "$old^{tree}")" ]; then
    echo "$branch already up to date"
    published=$publish
    break
  fi

  message=$title
  others=()
  for folder in "${stale[@]}"; do
    [ "$folder" = "pr-$PR" ] || others+=("${folder#pr-}")
  done
  if [ "${#others[@]}" -gt 0 ]; then
    message="$message"$'\n\n'"Sweep closed pull requests: ${others[*]}"
  fi

  commit=$(git commit-tree "$tree" -m "$message")
  if ! reconfirm; then
    echo "A pull request changed state: rebuilding the tree"
    continue
  fi
  if git push -q --force-with-lease="$ref:$old" origin "$commit:$ref"; then
    echo "Pushed $commit, removed: ${stale[*]:-none}"
    published=$publish
    break
  fi
  [ "$attempt" -lt 5 ] || exit 1
  sleep $((attempt * 3))
  attempt=$((attempt + 1))
done

if [ "$published" = true ] && [ -n "${PUBLISHED:-}" ]; then
  printf '%s\n' "${written[@]}" > "$PUBLISHED"
fi
echo "published=$published" >> "${GITHUB_OUTPUT:-/dev/null}"
