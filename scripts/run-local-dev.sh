#!/usr/bin/env bash
#
# Start (or stop/check) the full local dev stack:
#   Firestore + Storage emulators :8080 / :9199
#   ->  Express backend :3000  ->  ADK agent :8002
#   ->  Vite frontend :5173 (published through QA_PUBLIC_URL, usually the
#   Tailscale address http://far.tail210796.ts.net:5173).
#
# Usage:
#   bash scripts/run-local-dev.sh            # start everything not already up
#   bash scripts/run-local-dev.sh --seed     # start, then reset+seed the emulator
#   bash scripts/run-local-dev.sh --status
#   bash scripts/run-local-dev.sh --stop     # stop only what this script started
#
# Everything logs to .tmp/local-dev/ and records PIDs there, so --stop never
# touches processes you started by hand.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
STATE_DIR="$ROOT_DIR/.tmp/local-dev"
mkdir -p "$STATE_DIR"

QA_PUBLIC_URL="${QA_PUBLIC_URL:-http://far.tail210796.ts.net:5173}"
API_BASE_LOCAL_URL="${API_BASE_LOCAL_URL:-$QA_PUBLIC_URL}"
AGENT_BASE_LOCAL_URL="${AGENT_BASE_LOCAL_URL:-$QA_PUBLIC_URL}"
AGENT_API_TARGET="${AGENT_API_TARGET:-http://[::1]:3000}"
FIRESTORE_PORT="${FIRESTORE_PORT:-8080}"
STORAGE_PORT="${STORAGE_PORT:-9199}"
BACKEND_PORT="${BACKEND_PORT:-3000}"
AGENT_PORT="${AGENT_PORT:-8002}"
FRONTEND_PORT="${FRONTEND_PORT:-5173}"

log() { printf '\033[1;36m[local-dev]\033[0m %s\n' "$*"; }
warn() { printf '\033[1;33m[local-dev]\033[0m %s\n' "$*"; }
fail() { printf '\033[1;31m[local-dev]\033[0m %s\n' "$*" >&2; exit 1; }

http_ok_host() { # host port path
	curl -s -o /dev/null --max-time 1 "$1:$2$3" 2>/dev/null
}

http_ok() { # port path
	http_ok_host http://127.0.0.1 "$1" "$2"
}

backend_ok() {
	# The Express backend listens on IPv6 loopback ([::1]:3000) here.
	http_ok_host "http://[::1]" "$BACKEND_PORT" /api/auth/me ||
		http_ok "$BACKEND_PORT" /api/auth/me
}

wait_for_backend() { # timeout_seconds
	local timeout="${1:-120}" i=0
	until backend_ok; do
		i=$((i + 1))
		[ "$i" -ge "$timeout" ] && fail "backend did not become ready on :$BACKEND_PORT within ${timeout}s — see $STATE_DIR"
		sleep 1
	done
}

wait_for_http() { # name port path timeout_seconds
	local name="$1" port="$2" path="$3" timeout="${4:-90}" i=0
	while ! http_ok "$port" "$path"; do
		i=$((i + 1))
		if [ "$i" -ge "$timeout" ]; then
			fail "$name did not become ready on :$port within ${timeout}s — see $STATE_DIR"
		fi
		sleep 1
	done
}

pid_alive() { # pidfile
	local file="$STATE_DIR/$1.pid"
	[ -f "$file" ] && kill -0 "$(cat "$file")" 2>/dev/null
}

start_service() { # name workdir logfile command...
	local name="$1" workdir="$2" logfile="$3"
	shift 3
	(
		cd "$workdir"
		setsid nohup "$@" >"$logfile" 2>&1 < /dev/null &
		echo $! >"$STATE_DIR/$name.pid"
	)
	log "$name started (pid $(cat "$STATE_DIR/$name.pid"), log $logfile)"
}

stop_service() { # name
	local name="$1"
	local file="$STATE_DIR/$name.pid"
	[ -f "$file" ] || return 0
	local pid
	pid="$(cat "$file")"
	if kill -0 "$pid" 2>/dev/null; then
		# The service was started with setsid, so the PID is its process group.
		kill -TERM -- "-$pid" 2>/dev/null || kill -TERM "$pid" 2>/dev/null || true
		for _ in $(seq 1 20); do
			kill -0 "$pid" 2>/dev/null || break
			sleep 0.5
		done
		kill -0 "$pid" 2>/dev/null && kill -KILL -- "-$pid" 2>/dev/null || true
		log "$name stopped"
	fi
	rm -f "$file"
}

status() {
	local up=0 down=0
	check() { # name port path
		if http_ok "$2" "$3"; then
			printf '  %-12s :%s  up\n' "$1" "$2"
			up=$((up + 1))
		else
			printf '  %-12s :%s  down\n' "$1" "$2"
			down=$((down + 1))
		fi
	}
	check firestore "$FIRESTORE_PORT" /
	check storage "$STORAGE_PORT" /
	if backend_ok; then
		printf '  %-12s :%s  up\n' backend "$BACKEND_PORT"
		up=$((up + 1))
	else
		printf '  %-12s :%s  down\n' backend "$BACKEND_PORT"
		down=$((down + 1))
	fi
	check agent "$AGENT_PORT" /
	check frontend "$FRONTEND_PORT" /auth/login
	echo
	echo "  public URL : $QA_PUBLIC_URL"
	echo "  test login : http://localhost:$FRONTEND_PORT/auth/login (direct; proxy strips it)"
	echo "  logs       : $STATE_DIR"
	[ "$down" -gt 0 ]
}

read_env_secret() { # key
	local key="$1" value=""
	if [ -f "$ROOT_DIR/backend/.env" ]; then
		value="$(grep -E "^${key}=" "$ROOT_DIR/backend/.env" | head -1 | cut -d= -f2- | tr -d '\"' | tr -d "'" | xargs || true)"
	fi
	printf '%s' "$value"
}

firebase_cli() {
	if command -v bunx >/dev/null 2>&1; then
		printf 'bunx firebase-tools'
	elif command -v bun >/dev/null 2>&1; then
		printf 'bun x firebase-tools'
	else
		printf 'npx --yes firebase-tools'
	fi
}

require_java() {
	if command -v java >/dev/null 2>&1; then
		return
	fi
	# Common JDK locations that non-login shells often miss.
	for candidate in /usr/lib/jvm/*/bin /opt/java/*/bin /usr/local/java/*/bin; do
		[ -x "$candidate/java" ] && export PATH="$candidate:$PATH" && return
	done
	fail "Java is required by the Firestore emulator. Install a JRE/JDK (for example 'sudo apk add openjdk21-jre-headless' on Alpine) and re-run."
}

start_emulator() {
	if http_ok "$FIRESTORE_PORT" / && http_ok "$STORAGE_PORT" /; then
		log "firestore and storage emulators already up on :$FIRESTORE_PORT and :$STORAGE_PORT"
		return
	fi
	require_java
	local export_dir="$ROOT_DIR/.tmp/firebase-export"
	# Export on every shutdown so mock data survives restarts. Import only when
	# a previous export exists; the emulator is in-memory otherwise.
	local -a import_args=("--export-on-exit=$export_dir")
	[ -d "$export_dir" ] && import_args+=("--import=$export_dir")
	# shellcheck disable=SC2206 # Intentional word splitting for the CLI shim.
	local -a cli=($(firebase_cli))
	start_service firestore "$ROOT_DIR" "$STATE_DIR/firestore.log" \
		"${cli[@]}" emulators:start --only firestore,storage --project gefifi-demo-app "${import_args[@]}"
	wait_for_http firestore "$FIRESTORE_PORT" / 120
	wait_for_http storage "$STORAGE_PORT" / 120
}

start_backend() {
	if backend_ok; then
		log "backend already up on :$BACKEND_PORT"
		return
	fi
	start_service backend "$ROOT_DIR" "$STATE_DIR/backend.log" bash scripts/run-backend.sh
	# /api/auth/me answers 401 without a token; any HTTP response means it is up.
	wait_for_backend 120
}

start_agent() {
	if http_ok "$AGENT_PORT" /; then
		log "agent already up on :$AGENT_PORT"
		return
	fi
	[ -x "$ROOT_DIR/agents/.venv/bin/adk" ] || fail "agents/.venv/bin/adk missing; run the agents setup first"
	local secret
	secret="${JWT_SECRET:-$(read_env_secret JWT_SECRET)}"
	[ -n "$secret" ] || fail "JWT_SECRET not found in backend/.env"
	mkdir -p "$ROOT_DIR/agents/.local-state/local-qa-artifacts"
	start_service agent "$ROOT_DIR/agents" "$STATE_DIR/agent.log" \
		env API_BASE_URL="$AGENT_API_TARGET" JWT_SECRET="$secret" AGENT_ENV=production \
		.venv/bin/adk web --host 127.0.0.1 --port "$AGENT_PORT" \
		--allow_origins "$QA_PUBLIC_URL,http://localhost:$FRONTEND_PORT,http://127.0.0.1:$FRONTEND_PORT" \
		--session_service_uri "sqlite://./.local-state/local-qa-session.db" \
		--artifact_service_uri "file://$ROOT_DIR/agents/.local-state/local-qa-artifacts" \
		--log_level info
	wait_for_http agent "$AGENT_PORT" / 120
}

start_frontend() {
	if http_ok "$FRONTEND_PORT" /auth/login; then
		log "frontend already up on :$FRONTEND_PORT"
		return
	fi
	start_service frontend "$ROOT_DIR" "$STATE_DIR/frontend.log" \
		env VITE_API_BASE_LOCAL_URL="$API_BASE_LOCAL_URL" \
		VITE_AGENT_API_LOCAL_URL="$AGENT_BASE_LOCAL_URL" \
		DEV_TEST_LOGIN=1 \
		bun run dev -- --config vite.local.config.ts --host 0.0.0.0 --port "$FRONTEND_PORT" --strictPort
	wait_for_http frontend "$FRONTEND_PORT" /auth/login 120
}

seed_emulator() {
	warn "--seed clears and reseeds the local Firestore emulator (mock data is lost)."
	FIRESTORE_EMULATOR_HOST="127.0.0.1:$FIRESTORE_PORT" bun "$ROOT_DIR/backend/scripts/seed-local.ts"
}

case "${1:-start}" in
--stop)
	for service in frontend agent backend firestore; do stop_service "$service"; done
	log "done"
	;;
--status) status ;;
--seed | start)
	if [ "${SKIP_EMULATOR:-0}" = "1" ]; then
		warn "SKIP_EMULATOR=1: not starting the Firestore emulator"
	else
		start_emulator
	fi
	start_backend
	start_agent
	start_frontend
	if [ "${1:-}" = "--seed" ]; then
		[ "${SKIP_EMULATOR:-0}" = "1" ] && fail "--seed needs the Firestore emulator (unset SKIP_EMULATOR)"
		seed_emulator
	fi
	echo
	status || true
	echo
	log "test-user panel: $QA_PUBLIC_URL/auth/login (or http://localhost:$FRONTEND_PORT directly)"
	log "app (Google login): $QA_PUBLIC_URL"
	;;
*)
	echo "Usage: bash scripts/run-local-dev.sh [--seed|--status|--stop]" >&2
	exit 1
	;;
esac
