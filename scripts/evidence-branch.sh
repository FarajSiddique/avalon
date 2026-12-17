#!/usr/bin/env bash
set -euo pipefail

mode=${1:?usage: evidence-branch.sh publish|prune}
branch=ci-evidence
export GIT_NO_LAZY_FETCH=1

case "$mode" in
  publish)
    : "${DIR:?}" "${IN:?}" "${FILES:?}"
    message="Evidence for #$PR at ${DIR##*/}"
    ;;
  prune) message="Prune evidence for #$PR" ;;
  *)
    echo "Unknown mode: $mode" >&2
    exit 2
    ;;
esac

work=$(mktemp -d)
cd "$work"
git init -q
git config user.name "github-actions[bot]"
git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
git remote add origin "https://x-access-token:${GH_TOKEN}@github.com/${GH_REPO}.git"

published=false
for attempt in 1 2 3 4 5; do
  rm -f .git/index
  old=""
  if git fetch -q --depth=1 --filter=blob:none --no-tags origin "$branch" 2> /dev/null; then
    old=$(git rev-parse FETCH_HEAD)
    git read-tree "$old"
  elif [ "$mode" = prune ]; then
    echo "No $branch branch"
    exit 0
  fi

  open=$(gh api --paginate "repos/$GH_REPO/pulls?state=open&per_page=100" --jq '.[].number')
  publish=false
  if [ "$mode" = publish ] && grep -qx "$PR" <<< "$open"; then
    publish=true
  fi

  stale=()
  if [ -n "$old" ]; then
    for folder in $(git ls-tree -d --name-only "$old" | grep -E '^pr-[0-9]+$' || true); do
      if [ "$folder" = "pr-$PR" ] || ! grep -qx "${folder#pr-}" <<< "$open"; then
        stale+=("$folder")
      fi
    done
  fi
  for folder in "${stale[@]}"; do
    git rm -r -q --cached "$folder" > /dev/null
  done

  if [ "$publish" = true ]; then
    for f in $FILES; do
      [ "$(stat -c %s "$IN/$f" 2> /dev/null || stat -f %z "$IN/$f")" -le 10000000 ] || continue
      git update-index --add --cacheinfo 100644 "$(git hash-object -w "$IN/$f")" "$DIR/$f"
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

  others=()
  for folder in "${stale[@]}"; do
    [ "$folder" = "pr-$PR" ] || others+=("${folder#pr-}")
  done
  if [ "${#others[@]}" -gt 0 ]; then
    message="$message"$'\n\n'"Sweep closed pull requests: ${others[*]}"
  fi

  commit=$(git commit-tree "$tree" -m "$message")
  if git push -q --force-with-lease="refs/heads/$branch:$old" origin "$commit:refs/heads/$branch"; then
    echo "Pushed $commit, removed: ${stale[*]:-none}"
    published=$publish
    break
  fi
  [ "$attempt" -lt 5 ] || exit 1
  sleep $((attempt * 3))
done

echo "published=$published" >> "${GITHUB_OUTPUT:-/dev/null}"
