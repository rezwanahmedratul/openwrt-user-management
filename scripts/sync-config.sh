#!/bin/ash
# ==============================================================================
# OpenWrt Access Manager — Config Sync & Telemetry Client Script
# Syncs /etc/config/firewall and /etc/ethers with the OpenWrt Access Manager
# web panel using Bearer ROUTER_SECRET authentication.
#
# Usage:
#   /root/sync-config.sh              # Full config check, download, apply & heartbeat
#   /root/sync-config.sh heartbeat    # Telemetry heartbeat only
#
# Crontab example (every 5 minutes):
#   */5 * * * * /root/sync-config.sh >> /tmp/sync-config.log 2>&1
# ==============================================================================

SERVER_URL="${ACCESS_MANAGER_URL:-https://your-panel.example.com}"
AUTH_TOKEN="${ROUTER_SECRET:-change-me-in-production}"
FIREWALL_FILE="${FIREWALL_CONFIG:-/etc/config/firewall}"
ETHERS_FILE="${ETHERS_CONFIG:-/etc/ethers}"

STATE_DIR="${STATE_DIRECTORY:-/tmp/access-manager}"
HASH_FILE="$STATE_DIR/last_config_hash"
VERSION_FILE="$STATE_DIR/last_config_version"
LAST_ERROR_FILE="$STATE_DIR/last_error"
TMP_DIR="$STATE_DIR/downloads"
LOCK_FILE="$STATE_DIR/sync.lock"

MAX_RETRIES=3
RETRY_DELAY=5
TRANSFER_TIMEOUT=30

log() {
    echo "[$(date '+%Y-%m-%d %H:%M:%S')] $1"
}

log_error() {
    echo "[$(date '+%Y-%m-%d %H:%M:%S')] ERROR: $1" >&2
}

cleanup() {
    rm -rf "$TMP_DIR" 2>/dev/null
    rm -f "$LOCK_FILE" 2>/dev/null
}

trap cleanup EXIT INT TERM

acquire_lock() {
    if [ -f "$LOCK_FILE" ]; then
        old_pid=$(cat "$LOCK_FILE" 2>/dev/null)
        if [ -n "$old_pid" ] && kill -0 "$old_pid" 2>/dev/null; then
            log "Another instance (PID $old_pid) is already running. Exiting."
            trap - EXIT INT TERM
            exit 0
        fi
        rm -f "$LOCK_FILE"
    fi
    echo $$ > "$LOCK_FILE"
}

http_get() {
    _url="$1"
    _output="$2"
    _attempt=1
    while [ "$_attempt" -le "$MAX_RETRIES" ]; do
        rm -f "$_output" 2>/dev/null
        _rc=1
        if command -v curl >/dev/null 2>&1; then
            curl -s -f -k -m "$TRANSFER_TIMEOUT" \
                -H "Authorization: Bearer $AUTH_TOKEN" \
                -o "$_output" "$_url" 2>/dev/null
            _rc=$?
        else
            wget -q -T "$TRANSFER_TIMEOUT" --no-check-certificate \
                --header="Authorization: Bearer $AUTH_TOKEN" \
                -O "$_output" "$_url" 2>/dev/null
            _rc=$?
        fi
        if [ "$_rc" -eq 0 ] && [ -f "$_output" ]; then
            return 0
        fi
        rm -f "$_output" 2>/dev/null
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
            curl -s -f -k -m "$TRANSFER_TIMEOUT" -X POST \
                -H "Authorization: Bearer $AUTH_TOKEN" \
                -H "Content-Type: application/json" \
                -d "$_data" "$_url" >/dev/null 2>&1 && return 0
        else
            wget -q -T "$TRANSFER_TIMEOUT" --no-check-certificate \
                --header="Authorization: Bearer $AUTH_TOKEN" \
                --header="Content-Type: application/json" \
                --post-data="$_data" -O /dev/null "$_url" >/dev/null 2>&1 && return 0
        fi
        _attempt=$(( _attempt + 1 ))
        [ "$_attempt" -le "$MAX_RETRIES" ] && sleep "$RETRY_DELAY"
    done
    return 1
}

validate_firewall() {
    _file="$1"
    [ -s "$_file" ] || return 1
    grep -qiE '<html|<body|<error' "$_file" && return 1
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
    grep -qiE '<html|<body|<error' "$_file" && return 1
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
    _safe_err=$(echo "$_err" | sed 's/"/\\"/g' | tr -d '\n\r')
    _err_json="null"
    [ -n "$_safe_err" ] && _err_json="\"$_safe_err\""
    http_post "$SERVER_URL/api/config/status" "{\"version\":${_ver:-0},\"status\":\"${_status}\",\"error\":${_err_json}}"
}

send_heartbeat() {
    _cfg_ver="${1:-0}"
    _err="${2:-}"
    _uptime=$(awk '{print int($1)}' /proc/uptime 2>/dev/null || echo 0)
    _owrt_ver=$(grep 'DISTRIB_DESCRIPTION=' /etc/openwrt_release 2>/dev/null | cut -d"'" -f2 || echo "OpenWrt")
    _cpu=$(awk '{print $1}' /proc/loadavg 2>/dev/null || echo 0)
    _mem=$(awk '/MemTotal/{t=$2}/MemAvailable/{a=$2}END{if(t>0)printf "%.1f",((t-a)/t)*100;else print 0}' /proc/meminfo 2>/dev/null || echo 0)
    _disk=$(df -k / 2>/dev/null | awk 'NR==2{print $4}' || echo 0)
    _wan="offline"
    (ping -c 1 -W 2 1.1.1.1 >/dev/null 2>&1 || ping -c 1 -W 2 8.8.8.8 >/dev/null 2>&1) && _wan="online"
    _clients=$(wc -l < /tmp/dhcp.leases 2>/dev/null || echo 0)
    _safe_err=$(echo "$_err" | sed 's/"/\\"/g' | tr -d '\n\r')
    _err_json="null"
    [ -n "$_safe_err" ] && _err_json="\"$_safe_err\""

    _payload="{\"uptime\":${_uptime:-0},\"openwrt_version\":\"${_owrt_ver}\",\"config_version\":${_cfg_ver:-0},\"cpu_usage\":${_cpu:-0},\"memory_usage\":${_mem:-0},\"disk_free\":${_disk:-0},\"wan_status\":\"${_wan}\",\"client_count\":${_clients:-0},\"last_error\":${_err_json}}"
    http_post "$SERVER_URL/api/config/heartbeat" "$_payload"
}

main() {
    if [ "$1" = "heartbeat" ] || [ "$1" = "--heartbeat" ]; then
        mkdir -p "$STATE_DIR"
        send_heartbeat "$(cat "$VERSION_FILE" 2>/dev/null || echo 0)" "$(cat "$LAST_ERROR_FILE" 2>/dev/null || echo "")"
        exit 0
    fi

    mkdir -p "$STATE_DIR" "$TMP_DIR"
    acquire_lock
    _local_version=$(cat "$VERSION_FILE" 2>/dev/null || echo 0)
    _local_hash=$(cat "$HASH_FILE" 2>/dev/null || echo "")

    _version_file="$TMP_DIR/version.json"
    if ! http_get "$SERVER_URL/api/config/version" "$_version_file" || [ ! -s "$_version_file" ]; then
        send_heartbeat "$_local_version" "Cannot reach server version endpoint"
        exit 1
    fi

    _remote_hash=$(sed 's/.*"hash"[[:space:]]*:[[:space:]]*"//;s/".*//' "$_version_file")
    _remote_version=$(sed 's/.*"version"[[:space:]]*:[[:space:]]*//;s/[,}].*//' "$_version_file" | tr -d ' "')

    if [ -z "$_remote_hash" ] || [ -z "$_remote_version" ]; then
        send_heartbeat "$_local_version" "Invalid server version response"
        exit 1
    fi

    if [ "$_remote_hash" = "$_local_hash" ]; then
        rm -f "$LAST_ERROR_FILE" 2>/dev/null
        send_heartbeat "$_local_version" ""
        exit 0
    fi

    _fw_tmp="$TMP_DIR/firewall"
    _eth_tmp="$TMP_DIR/ethers"
    if ! http_get "$SERVER_URL/api/config/firewall?download=true" "$_fw_tmp" || \
       ! http_get "$SERVER_URL/api/config/ethers?download=true" "$_eth_tmp"; then
        report_status "$_remote_version" "failed" "Failed to download config files"
        send_heartbeat "$_local_version" "Download failed for v$_remote_version"
        exit 1
    fi

    if ! validate_firewall "$_fw_tmp" || ! validate_ethers "$_eth_tmp"; then
        report_status "$_remote_version" "failed" "Pre-apply config validation failed"
        send_heartbeat "$_local_version" "Validation failed for v$_remote_version"
        exit 1
    fi

    if ! verify_checksum "$_fw_tmp" "$_eth_tmp" "$_remote_hash"; then
        report_status "$_remote_version" "failed" "SHA256 checksum mismatch"
        send_heartbeat "$_local_version" "Checksum mismatch for v$_remote_version"
        exit 1
    fi

    backup_config "$FIREWALL_FILE"
    backup_config "$ETHERS_FILE"
    cp -f "$_fw_tmp" "$FIREWALL_FILE" && cp -f "$_eth_tmp" "$ETHERS_FILE"
    reload_services

    if ! test_connectivity; then
        rollback
        reload_services
        report_status "$_remote_version" "rolled_back" "Post-apply WAN connectivity test failed"
        send_heartbeat "$_local_version" "Rolled back v$_remote_version"
        exit 1
    fi

    echo "$_remote_hash" > "$HASH_FILE"
    echo "$_remote_version" > "$VERSION_FILE"
    rm -f "$LAST_ERROR_FILE" 2>/dev/null
    report_status "$_remote_version" "applied"
    send_heartbeat "$_remote_version" ""
}

main "$@"
