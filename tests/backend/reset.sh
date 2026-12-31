#!/bin/sh
# Recreates the local test database from the real migrations (0006 needs hosted Supabase).
set -e
cd "$(dirname "$0")/../.."
export PGHOST=${PGHOST:-127.0.0.1} PGPORT=${PGPORT:-5499} PGUSER=${PGUSER:-postgres}
psql -q postgres -c 'drop database if exists mj with (force)' -c 'create database mj'
psql -q postgres -c 'drop role if exists anon' -c 'drop role if exists authenticated' -c 'drop role if exists service_role'
psql -q -v ON_ERROR_STOP=1 mj -f tests/backend/stub.sql
for f in supabase/migrations/000[1-5789]_*.sql; do psql -q -v ON_ERROR_STOP=1 mj -f "$f"; done
echo ready
