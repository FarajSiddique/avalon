#!/bin/sh
[ -e .git ] || exit 0

git config core.hooksPath .githooks

if git config --get-all remote.origin.fetch | grep -q '^+*refs/heads/\*:'; then
  git config --replace-all remote.origin.fetch \
    '^refs/heads/ci-evidence' '^\^refs/heads/ci-evidence$'
fi
