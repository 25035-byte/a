#!/bin/sh
# Builds the app against tests/backend and serves it on :4173
cd "$(dirname "$0")/.." && VITE_SUPABASE_URL=http://127.0.0.1:5480 VITE_SUPABASE_KEY=test npx vite build --outDir /tmp/mj-dist --emptyOutDir "$@" >/tmp/mj-build.log 2>&1 || cat /tmp/mj-build.log
