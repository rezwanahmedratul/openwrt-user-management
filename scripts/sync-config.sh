#!/bin/ash
# ==============================================================================
# OpenWrt Access Manager — Config Sync & Telemetry Client Script
# Syncs /etc/config/firewall and /etc/ethers with the OpenWrt Access Manager
# web panel using Bearer ROUTER_SECRET authentication.
#
# Usage:
#   /root/sync-config.sh              # Full config check, download, apply & heartbeat
#   /root/sync-config.sh heartbeat    # Telemetry heartbeat only
#   /root/sync-config.sh reboot-check # Check for pending reboot request, ack & reboot
#
# Crontab example (every 2 minutes, using /root/openwrt-sync-env.sh wrapper):
#   */2 * * * * /root/openwrt-sync-env.sh >> /tmp/sync-config.log 2>&1
# ==============================================================================

umask 077

SERVER_URL="${ACCESS_MANAGER_URL:-}"
AUTH_TOKEN="${ROUTER_SECRET:-}"
FIREWALL_FILE="${FIREWALL_CONFIG:-/etc/config/firewall}"
ETHERS_FILE="${ETHERS_CONFIG:-/etc/ethers}"
CA_CERT="${ROUTER_CA_CERT:-}"

STATE_DIR="${STATE_DIRECTORY:-/var/run/access-manager}"
HASH_FILE="$STATE_DIR/last_config_hash"
VERSION_FILE="$STATE_DIR/last_config_version"
LAST_ERROR_FILE="$STATE_DIR/last_error"
TMP_DIR="$STATE_DIR/downloads"
LOCK_DIR="$STATE_DIR/sync.lock.d"

MAX_RETRIES=3
RETRY_DELAY=5
TRANSFER_TIMEOUT=30

log() {
    echo "[$(date '+%Y-%m-%d %H:%M:%S')] $1"
}

log_error() {
    echo "[$(date '+%Y-%m-%d %H:%M:%S')] ERROR: $1" >&2
}

record_error() {
    _msg="$1"
    printf '%s\n' "$_msg" > "$LAST_ERROR_FILE" 2>/dev/null || true
    log_error "$_msg"
}

json_escape() {
    printf '%s' "$1" | sed 's/\\/\\\\/g; s/"/\\"/g' | tr -d '\n\r\t'
}

cleanup() {
    rm -rf "$TMP_DIR" 2>/dev/null || true
    rm -f "${FIREWALL_FILE}.new.$$" "${ETHERS_FILE}.new.$$" 2>/dev/null || true
    rmdir "$LOCK_DIR" 2>/dev/null || true
}

trap cleanup EXIT INT TERM

validate_config_env() {
    case "$SERVER_URL" in
        https://*) ;;
        http://*)
            if [ "${ALLOW_INSECURE_HTTP:-0}" != "1" ]; then
                log_error "ACCESS_MANAGER_URL must use https:// (set ALLOW_INSECURE_HTTP=1 only for local dev)"
                exit 1
            fi
            ;;
        *)
            log_error "ACCESS_MANAGER_URL is not configured (expected https://...)"
            exit 1
            ;;
    esac

    if [ -z "$AUTH_TOKEN" ] || \
       [ "$AUTH_TOKEN" = "change-me-in-production" ] || \
       [ "$AUTH_TOKEN" = "openwrt-secret-token-change-in-production" ]; then
        log_error "ROUTER_SECRET is missing or still set to a placeholder value"
        exit 1
    fi
}

ensure_state_dir() {
    mkdir -p "$STATE_DIR"
    chmod 700 "$STATE_DIR" 2>/dev/null || true
}

acquire_lock() {
    if ! mkdir "$LOCK_DIR" 2>/dev/null; then
        old_pid=$(cat "$LOCK_DIR/pid" 2>/dev/null || echo "")
        if [ -n "$old_pid" ] && kill -0 "$old_pid" 2>/dev/null; then
            log "Another instance (PID $old_pid) is already running. Exiting."
            trap - EXIT INT TERM
            exit 0
        fi
        rm -rf "$LOCK_DIR" 2>/dev/null || true
        mkdir "$LOCK_DIR" 2>/dev/null || {
            log_error "Unable to acquire sync lock"
            exit 1
        }
    fi
    echo $$ > "$LOCK_DIR/pid"
}

http_get() {
    _url="$1"
    _output="$2"
    _attempt=1
    _err_file="$TMP_DIR/.http_get.err.$$"
    while [ "$_attempt" -le "$MAX_RETRIES" ]; do
        rm -f "$_output" "$_err_file" 2>/dev/null
        _rc=1
        if command -v curl >/dev/null 2>&1; then
            {
                printf 'header = "Authorization: Bearer %s"\n' "$AUTH_TOKEN"
                [ -n "$CA_CERT" ] && printf 'cacert = "%s"\n' "$CA_CERT"
            } | curl -s -S -f -m "$TRANSFER_TIMEOUT" -K - -o "$_output" "$_url" 2>"$_err_file"
            _rc=$?
        else
            if [ -n "$CA_CERT" ]; then
                wget -q -T "$TRANSFER_TIMEOUT" --ca-certificate="$CA_CERT" \
                    --header="Authorization: Bearer $AUTH_TOKEN" \
                    -O "$_output" "$_url" 2>"$_err_file"
            else
                wget -q -T "$TRANSFER_TIMEOUT" \
                    --header="Authorization: Bearer $AUTH_TOKEN" \
                    -O "$_output" "$_url" 2>"$_err_file"
            fi
            _rc=$?
        fi
        if [ "$_rc" -eq 0 ] && [ -f "$_output" ]; then
            rm -f "$_err_file" 2>/dev/null
            return 0
        fi
        rm -f "$_output" 2>/dev/null
        if [ "$_attempt" -eq "$MAX_RETRIES" ]; then
            _detail=$(tr '\r\n' ' ' < "$_err_file" 2>/dev/null | sed 's/[[:space:]]*$//')
            if [ -n "$_detail" ]; then
                log_error "GET $_url failed (exit $_rc): $_detail"
            else
                log_error "GET $_url failed (exit $_rc)"
            fi
        fi
        rm -f "$_err_file" 2>/dev/null
        _attempt=$(( _attempt + 1 ))
        [ "$_attempt" -le "$MAX_RETRIES" ] && sleep "$RETRY_DELAY"
    done
    return 1
}

http_post() {
    _url="$1"
    _data="$2"
    _attempt=1
    while [ "$_attempt" -le "$MAX_RETRIES" ]; do
        if command -v curl >/dev/null 2>&1; then
            {
                printf 'header = "Authorization: Bearer %s"\n' "$AUTH_TOKEN"
                [ -n "$CA_CERT" ] && printf 'cacert = "%s"\n' "$CA_CERT"
            } | curl -s -f -m "$TRANSFER_TIMEOUT" -K - -X POST \
                -H "Content-Type: application/json" \
                -d "$_data" "$_url" >/dev/null 2>&1 && return 0
        else
            if [ -n "$CA_CERT" ]; then
                wget -q -T "$TRANSFER_TIMEOUT" --ca-certificate="$CA_CERT" \
                    --header="Authorization: Bearer $AUTH_TOKEN" \
                    --header="Content-Type: application/json" \
                    --post-data="$_data" -O /dev/null "$_url" >/dev/null 2>&1 && return 0
            else
                wget -q -T "$TRANSFER_TIMEOUT" \
                    --header="Authorization: Bearer $AUTH_TOKEN" \
                    --header="Content-Type: application/json" \
                    --post-data="$_data" -O /dev/null "$_url" >/dev/null 2>&1 && return 0
            fi
        fi
        _attempt=$(( _attempt + 1 ))
        [ "$_attempt" -le "$MAX_RETRIES" ] && sleep "$RETRY_DELAY"
    done
    return 1
}

looks_like_html_error() {
    head -n 5 "$1" | grep -qiE '^\s*(<!doctype|<html|<head|<body)'
}

validate_firewall() {
    _file="$1"
    [ -s "$_file" ] || return 1
    looks_like_html_error "$_file" && return 1
    grep -q "^config " "$_file" || return 1
    if command -v uci >/dev/null 2>&1; then
        _parent_dir=$(dirname "$_file")
        uci -c "$_parent_dir" show "$(basename "$_file")" >/dev/null 2>&1 || return 1
    fi
    return 0
}

validate_ethers() {
    _file="$1"
    [ -f "$_file" ] || return 1
    looks_like_html_error "$_file" && return 1
    return 0
}

verify_checksum() {
    _fw="$1"
    _eth="$2"
    _expected_hash="$3"
    _comb="$TMP_DIR/combined_check.txt"
    printf "firewall:\n" > "$_comb"
    cat "$_fw" >> "$_comb"
    printf "\n---\nethers:\n" >> "$_comb"
    cat "$_eth" >> "$_comb"

    if command -v sha256sum >/dev/null 2>&1; then
        _computed_hash=$(sha256sum "$_comb" | awk '{print $1}')
    elif command -v openssl >/dev/null 2>&1; then
        _computed_hash=$(openssl dgst -sha256 "$_comb" | awk '{print $NF}')
    else
        rm -f "$_comb" 2>/dev/null
        return 1
    fi
    rm -f "$_comb" 2>/dev/null
    [ "$_computed_hash" = "$_expected_hash" ]
}

backup_config() {
    [ -f "$1" ] && cp -f "$1" "${1}.bak"
}

install_atomic() {
    _src="$1"
    _dest="$2"
    _stage="${_dest}.new.$$"
    cp -f "$_src" "$_stage" && chmod 644 "$_stage" && mv -f "$_stage" "$_dest"
}

rollback() {
    for _f in "$FIREWALL_FILE" "$ETHERS_FILE"; do
        [ -f "${_f}.bak" ] && cp -f "${_f}.bak" "$_f"
    done
}

reload_services() {
    if [ -x /etc/init.d/firewall ]; then /etc/init.d/firewall reload 2>/dev/null; fi
    if [ -x /etc/init.d/dnsmasq ]; then /etc/init.d/dnsmasq reload 2>/dev/null; fi
}

test_connectivity() {
    [ "${SKIP_CONNECTIVITY_TEST:-0}" = "1" ] && return 0
    ping -c 2 -W 3 "${CONNECTIVITY_TEST_HOST:-1.1.1.1}" >/dev/null 2>&1 && return 0
    ping -c 2 -W 3 8.8.8.8 >/dev/null 2>&1 && return 0
    return 1
}

report_status() {
    _ver="$1"
    _status="$2"
    _err="${3:-}"
    _safe_err=$(json_escape "$_err")
    _err_json="null"
    [ -n "$_safe_err" ] && _err_json="\"$_safe_err\""
    http_post "$SERVER_URL/api/config/status" "{\"version\":${_ver:-0},\"status\":\"${_status}\",\"error\":${_err_json}}"
}

send_heartbeat() {
    _cfg_ver="${1:-0}"
    _err="${2:-}"
    _uptime=$(awk '{print int($1)}' /proc/uptime 2>/dev/null || echo 0)
    _owrt_ver=$(grep 'DISTRIB_DESCRIPTION=' /etc/openwrt_release 2>/dev/null | cut -d"'" -f2)
    [ -z "$_owrt_ver" ] && _owrt_ver="OpenWrt"
    _safe_owrt=$(json_escape "$_owrt_ver")
    _cpu=$(awk '{print $1}' /proc/loadavg 2>/dev/null || echo 0)
    _mem=$(awk '/MemTotal/{t=$2}/MemAvailable/{a=$2}END{if(t>0)printf "%.1f",((t-a)/t)*100;else print 0}' /proc/meminfo 2>/dev/null || echo 0)
    _disk=$(df -k / 2>/dev/null | awk 'NR==2{print $4}' || echo 0)
    _wan="offline"
    (ping -c 1 -W 2 1.1.1.1 >/dev/null 2>&1 || ping -c 1 -W 2 8.8.8.8 >/dev/null 2>&1) && _wan="online"
    _clients=$(wc -l < /tmp/dhcp.leases 2>/dev/null || echo 0)
    _safe_err=$(json_escape "$_err")
    _err_json="null"
    [ -n "$_safe_err" ] && _err_json="\"$_safe_err\""

    _payload="{\"uptime\":${_uptime:-0},\"openwrt_version\":\"${_safe_owrt}\",\"config_version\":${_cfg_ver:-0},\"cpu_usage\":${_cpu:-0},\"memory_usage\":${_mem:-0},\"disk_free\":${_disk:-0},\"wan_status\":\"${_wan}\",\"client_count\":${_clients:-0},\"last_error\":${_err_json}}"
    http_post "$SERVER_URL/api/config/heartbeat" "$_payload"
}

extract_reboot_id() {
    _file="$1"
    [ -s "$_file" ] || return 0
    _raw_id=$(tr -d '\r\n' < "$_file" | sed -n 's/.*"rebootRequest"[[:space:]]*:[[:space:]]*{[^}]*"id"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p')
    if [ -z "$_raw_id" ]; then
        return 0
    fi
    if printf '%s' "$_raw_id" | grep -qE '^[A-Za-z0-9_-]+$'; then
        printf '%s' "$_raw_id"
    else
        log_error "Ignoring rebootRequest with unsafe id"
    fi
}

ack_and_maybe_reboot() {
    _reboot_id="$1"
    if [ -z "$_reboot_id" ]; then
        return 0
    fi
    if ! printf '%s' "$_reboot_id" | grep -qE '^[A-Za-z0-9_-]+$'; then
        log_error "Ignoring reboot request with invalid id"
        return 1
    fi
    log "Acknowledging reboot request $_reboot_id"
    if ! http_post "$SERVER_URL/api/config/reboot-ack" "{\"id\":\"${_reboot_id}\"}"; then
        log_error "Failed to acknowledge reboot request $_reboot_id; aborting reboot"
        return 1
    fi
    if [ "${SKIP_REBOOT:-0}" = "1" ]; then
        log "SKIP_REBOOT=1 set; skipping reboot for $_reboot_id"
        return 0
    fi
    log "Reboot request $_reboot_id acknowledged; rebooting in 2s"
    sleep 2 && reboot
}

main() {
    validate_config_env
    ensure_state_dir

    if [ "$1" = "heartbeat" ] || [ "$1" = "--heartbeat" ]; then
        send_heartbeat "$(cat "$VERSION_FILE" 2>/dev/null || echo 0)" "$(cat "$LAST_ERROR_FILE" 2>/dev/null || echo "")"
        exit 0
    fi

    if [ "$1" = "reboot-check" ] || [ "$1" = "--reboot-check" ]; then
        mkdir -p "$TMP_DIR"
        chmod 700 "$TMP_DIR" 2>/dev/null || true
        acquire_lock
        _version_file="$TMP_DIR/version.json"
        if ! http_get "$SERVER_URL/api/config/version" "$_version_file" || [ ! -s "$_version_file" ]; then
            log_error "Cannot reach server version endpoint"
            exit 1
        fi
        _reboot_id=$(extract_reboot_id "$_version_file")
        ack_and_maybe_reboot "$_reboot_id" || exit 1
        exit 0
    fi

    mkdir -p "$TMP_DIR"
    chmod 700 "$TMP_DIR" 2>/dev/null || true
    acquire_lock
    _local_version=$(cat "$VERSION_FILE" 2>/dev/null || echo 0)
    _local_hash=$(cat "$HASH_FILE" 2>/dev/null || echo "")

    _version_file="$TMP_DIR/version.json"
    if ! http_get "$SERVER_URL/api/config/version" "$_version_file" || [ ! -s "$_version_file" ]; then
        record_error "Cannot reach server version endpoint"
        send_heartbeat "$_local_version" "Cannot reach server version endpoint"
        exit 1
    fi

    _remote_hash=$(sed 's/.*"hash"[[:space:]]*:[[:space:]]*"//;s/".*//' "$_version_file")
    _remote_version=$(sed 's/.*"version"[[:space:]]*:[[:space:]]*//;s/[,}].*//' "$_version_file" | tr -d ' "')
    _reboot_id=$(extract_reboot_id "$_version_file")

    if ! printf '%s' "$_remote_hash" | grep -qE '^[0-9a-f]{64}$' || \
       ! printf '%s' "$_remote_version" | grep -qE '^[0-9]+$'; then
        record_error "Invalid server version response"
        send_heartbeat "$_local_version" "Invalid server version response"
        exit 1
    fi

    if [ "$_remote_hash" = "$_local_hash" ]; then
        rm -f "$LAST_ERROR_FILE" 2>/dev/null
        send_heartbeat "$_local_version" ""
        ack_and_maybe_reboot "$_reboot_id" || exit 1
        exit 0
    fi

    _fw_tmp="$TMP_DIR/firewall"
    _eth_tmp="$TMP_DIR/ethers"
    if ! http_get "$SERVER_URL/api/config/firewall?version=${_remote_version}&download=true" "$_fw_tmp" || \
       ! http_get "$SERVER_URL/api/config/ethers?version=${_remote_version}&download=true" "$_eth_tmp"; then
        record_error "Download failed for v$_remote_version"
        report_status "$_remote_version" "failed" "Failed to download config files"
        send_heartbeat "$_local_version" "Download failed for v$_remote_version"
        exit 1
    fi

    if ! validate_firewall "$_fw_tmp" || ! validate_ethers "$_eth_tmp"; then
        record_error "Validation failed for v$_remote_version"
        report_status "$_remote_version" "failed" "Pre-apply config validation failed"
        send_heartbeat "$_local_version" "Validation failed for v$_remote_version"
        exit 1
    fi

    if ! verify_checksum "$_fw_tmp" "$_eth_tmp" "$_remote_hash"; then
        record_error "Checksum mismatch for v$_remote_version"
        report_status "$_remote_version" "failed" "SHA256 checksum mismatch"
        send_heartbeat "$_local_version" "Checksum mismatch for v$_remote_version"
        exit 1
    fi

    backup_config "$FIREWALL_FILE"
    backup_config "$ETHERS_FILE"
    if ! install_atomic "$_fw_tmp" "$FIREWALL_FILE" || ! install_atomic "$_eth_tmp" "$ETHERS_FILE"; then
        rollback
        record_error "Failed writing config files for v$_remote_version"
        report_status "$_remote_version" "failed" "Failed writing config files to flash"
        send_heartbeat "$_local_version" "Failed writing config files for v$_remote_version"
        exit 1
    fi
    reload_services

    if ! test_connectivity; then
        rollback
        reload_services
        record_error "Rolled back v$_remote_version"
        report_status "$_remote_version" "rolled_back" "Post-apply WAN connectivity test failed"
        send_heartbeat "$_local_version" "Rolled back v$_remote_version"
        exit 1
    fi

    echo "$_remote_hash" > "$HASH_FILE"
    echo "$_remote_version" > "$VERSION_FILE"
    rm -f "$LAST_ERROR_FILE" 2>/dev/null
    report_status "$_remote_version" "applied"
    send_heartbeat "$_remote_version" ""
    ack_and_maybe_reboot "$_reboot_id" || exit 1
}

main "$@"
