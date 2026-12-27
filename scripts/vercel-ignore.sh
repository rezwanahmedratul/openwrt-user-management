#!/bin/sh
# Vercel Ignored Build Step (ADR-0007):
# Exit 0 to skip build when only Android, docs, or GitHub CI files changed.
# Exit 1 to proceed with the Vercel web/API deployment.

if [ -z "$VERCEL_GIT_PREVIOUS_SHA" ] || [ -z "$VERCEL_GIT_COMMIT_SHA" ]; then
  exit 1
fi

if [ "$VERCEL_GIT_PREVIOUS_SHA" = "$VERCEL_GIT_COMMIT_SHA" ]; then
  exit 1
fi

if ! git cat-file -e "$VERCEL_GIT_PREVIOUS_SHA^{commit}" 2>/dev/null; then
  exit 1
fi

if git diff --quiet "$VERCEL_GIT_PREVIOUS_SHA" "$VERCEL_GIT_COMMIT_SHA" -- \
  . \
  ':(exclude)android' \
  ':(exclude)docs' \
  ':(exclude).github' \
  ':(exclude)GLOSSARY.md' \
  ':(exclude)README.md'; then
  echo "Skipping Vercel build: only Android, docs, or CI files changed."
  exit 0
fi

exit 1
