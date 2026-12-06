import { A as require_jsx_runtime, M as __toESM, S as api, j as require_react, m as scheduleIdle, n as Route, p as prefetchRouterQuery, s as useAppContext, x as ApiError } from "./index-DLXW5cPK.js";
import { t as Check } from "./check-NgrQabOR.js";
import { t as ChevronDown } from "./chevron-down-Cj4tS1_-.js";
import { t as ChevronLeft } from "./chevron-left-CmarIZwH.js";
import { t as ChevronRight } from "./chevron-right-BQBXN3T1.js";
import { t as Copy } from "./copy-B2OXylzU.js";
import { t as createLucideIcon } from "./createLucideIcon-RgtGtFFP.js";
import { a as formatTimestamp, n as formatDiskFreeKB, o as formatUptime, r as formatRelativeTime } from "./format-Bj2JgWpj.js";
/**
* @license lucide-react v0.511.0 - ISC
*
* This source code is licensed under the ISC license.
* See the LICENSE file in the root directory of this source tree.
*/
var RefreshCw = createLucideIcon("refresh-cw", [
	["path", {
		d: "M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8",
		key: "v9h5vc"
	}],
	["path", {
		d: "M21 3v5h-5",
		key: "1q7to0"
	}],
	["path", {
		d: "M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16",
		key: "3uifl3"
	}],
	["path", {
		d: "M8 16H3v5",
		key: "1cv678"
	}]
]);
// src/pages/RouterPage.tsx
var import_react = /* @__PURE__ */ __toESM(require_react(), 1);
var import_jsx_runtime = require_jsx_runtime();
var SYNC_LIMIT_OPTIONS = [
	5,
	10,
	25,
	50
];
var RouterPage = ({ initialData, limit, page, onPaginationChange, onDraftStateChange, onNotify }) => {
	const [heartbeat, setHeartbeat] = (0, import_react.useState)(initialData.heartbeat);
	const [syncLogs, setSyncLogs] = (0, import_react.useState)(initialData.syncLogs);
	const [syncTotal, setSyncTotal] = (0, import_react.useState)(initialData.syncTotal);
	const [latestPublished, setLatestPublished] = (0, import_react.useState)(initialData.latestPublished);
	const [simulating, setSimulating] = (0, import_react.useState)(false);
	const [copiedSnippet, setCopiedSnippet] = (0, import_react.useState)(false);
	const [setupOpen, setSetupOpen] = (0, import_react.useState)(false);
	(0, import_react.useEffect)(() => {
		setHeartbeat(initialData.heartbeat);
		setSyncLogs(initialData.syncLogs);
		setSyncTotal(initialData.syncTotal);
		setLatestPublished(initialData.latestPublished);
	}, [initialData]);
	const handleSimulateSync = async () => {
		setSimulating(true);
		try {
			const res = await api.simulateRouterSync(limit);
			setHeartbeat(res.heartbeat);
			setSyncLogs(res.syncLogs);
			setSyncTotal(res.syncTotal);
			setLatestPublished(res.latestPublished);
			if (page !== 1) onPaginationChange({
				limit,
				page: 1
			});
			onDraftStateChange(res.draftState);
			onNotify(`Synced v${res.latestPublished?.version ?? 0}`);
		} catch (err) {
			onNotify(err instanceof ApiError ? err.message : "Sync failed", "error");
		} finally {
			setSimulating(false);
		}
	};
	const setupSnippet = `chmod +x /root/sync-config.sh

# /etc/crontabs/root
*/5 * * * * /root/sync-config.sh >> /tmp/sync-config.log 2>&1

# Test heartbeat
/root/sync-config.sh heartbeat`;
	const handleCopySnippet = async () => {
		try {
			await navigator.clipboard.writeText(setupSnippet);
			setCopiedSnippet(true);
			window.setTimeout(() => setCopiedSnippet(false), 1800);
		} catch {
			onNotify("Clipboard unavailable", "error");
		}
	};
	const isSynced = heartbeat !== null && latestPublished !== null && heartbeat.configVersion === latestPublished.version;
	const totalPages = Math.max(1, Math.ceil(syncTotal / limit));
	const startIndex = syncTotal === 0 ? 0 : (page - 1) * limit + 1;
	const endIndex = Math.min((page - 1) * limit + syncLogs.length, syncTotal);
	(0, import_react.useEffect)(() => {
		if (page >= totalPages) return;
		return scheduleIdle(() => {
			prefetchRouterQuery({
				limit,
				offset: page * limit
			});
		}, 1e3);
	}, [
		page,
		totalPages,
		limit
	]);
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "space-y-6",
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "flex flex-col sm:flex-row sm:items-center justify-between gap-3",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h1", {
					className: "hidden lg:block text-2xl font-semibold tracking-tight text-ink",
					children: "Router"
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
					type: "button",
					disabled: simulating || !latestPublished,
					onClick: () => void handleSimulateSync(),
					className: "w-full sm:w-auto h-12 sm:h-9 px-4 rounded-xl bg-accent text-on-accent text-sm sm:text-xs font-semibold hover:bg-accent-hover disabled:opacity-35 inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(RefreshCw, {
						className: `h-4 w-4 sm:h-3.5 sm:w-3.5 ${simulating ? "animate-spin" : ""}`,
						"aria-hidden": "true"
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: simulating ? "Syncing…" : "Test Sync" })]
				})]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("section", {
				"aria-label": "Router metrics",
				className: "grid grid-cols-2 lg:grid-cols-4 gap-3",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "p-4 lg:p-5 rounded-2xl card-surface space-y-1.5",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
								className: "text-xs font-medium text-ink-muted",
								children: "Status"
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
								className: "text-2xl font-semibold tracking-tight text-ink tabular-nums",
								children: heartbeat ? heartbeat.wanStatus === "online" ? "Online" : "Offline" : "—"
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
								className: "text-xs text-ink-subtle tabular-nums truncate",
								children: heartbeat ? isSynced ? `v${heartbeat.configVersion} synced` : `v${heartbeat.configVersion} of v${latestPublished?.version ?? 0}` : "No signal"
							})
						]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "p-4 lg:p-5 rounded-2xl card-surface space-y-1.5",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
								className: "text-xs font-medium text-ink-muted",
								children: "Uptime"
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
								className: "text-2xl font-semibold tracking-tight text-ink tabular-nums",
								children: heartbeat ? formatUptime(heartbeat.uptime) : "—"
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
								className: "text-xs text-ink-subtle tabular-nums truncate",
								children: heartbeat ? formatRelativeTime(heartbeat.createdAt) : "—"
							})
						]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "p-4 lg:p-5 rounded-2xl card-surface space-y-1.5",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
								className: "text-xs font-medium text-ink-muted",
								children: "Load / RAM"
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
								className: "text-xl lg:text-2xl font-semibold font-mono tracking-tight text-ink tabular-nums",
								children: heartbeat ? `${heartbeat.cpuUsage.toFixed(2)} · ${heartbeat.memoryUsage.toFixed(0)}%` : "—"
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
								className: "text-xs text-ink-subtle tabular-nums truncate",
								children: heartbeat ? `${formatDiskFreeKB(heartbeat.diskFree)} free` : "—"
							})
						]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "p-4 lg:p-5 rounded-2xl card-surface space-y-1.5",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
								className: "text-xs font-medium text-ink-muted",
								children: "Clients"
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
								className: "text-2xl font-semibold tracking-tight text-ink tabular-nums",
								children: heartbeat ? heartbeat.clientCount : "—"
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
								className: "text-xs text-ink-subtle font-mono truncate",
								children: heartbeat ? heartbeat.openwrtVersion : "—"
							})
						]
					})
				]
			}),
			heartbeat?.lastError && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
				role: "alert",
				className: "rounded-2xl border border-status-err/30 bg-surface px-4 py-3 text-xs text-status-err",
				children: heartbeat.lastError
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("section", {
				className: "rounded-2xl card-surface overflow-hidden",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "px-4 sm:px-5 py-3.5 border-b border-hairline flex items-center justify-between",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", {
							className: "text-sm font-semibold text-ink",
							children: "Sync History"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
							className: "text-xs text-ink-subtle tabular-nums",
							children: syncTotal
						})]
					}),
					syncLogs.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
						className: "p-8 text-center text-xs text-ink-muted",
						children: "No sync events yet."
					}) : /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
						className: "hidden md:block overflow-x-auto",
						children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("table", {
							className: "w-full text-left border-collapse text-xs",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("thead", { children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("tr", {
								className: "border-b border-hairline bg-surface-2/60 text-ink-muted",
								children: [
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
										className: "py-2.5 px-4 font-medium",
										children: "Version"
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
										className: "py-2.5 px-4 font-medium",
										children: "Status"
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
										className: "py-2.5 px-4 font-medium",
										children: "Note"
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
										className: "py-2.5 px-4 font-medium text-right",
										children: "Time"
									})
								]
							}) }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("tbody", {
								className: "divide-y divide-hairline",
								children: syncLogs.map((log) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("tr", {
									className: "hover:bg-surface-2/40",
									children: [
										/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("td", {
											className: "py-3 px-4 font-mono font-medium text-ink tabular-nums whitespace-nowrap",
											children: ["v", log.version]
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
											className: "py-3 px-4 whitespace-nowrap",
											children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
												className: `font-medium capitalize ${log.status === "applied" ? "text-status-ok" : log.status === "rolled_back" ? "text-status-warn" : "text-status-err"}`,
												children: log.status.replace("_", " ")
											})
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
											className: "py-3 px-4 text-ink-muted",
											children: log.error ?? "—"
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
											className: "py-3 px-4 text-right font-mono text-ink-subtle tabular-nums whitespace-nowrap",
											children: formatTimestamp(log.createdAt)
										})
									]
								}, log.id))
							})]
						})
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
						className: "md:hidden divide-y divide-hairline",
						children: syncLogs.map((log) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "px-4 py-3.5 space-y-1",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "flex items-center justify-between gap-2",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "flex items-center gap-2",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
										className: "font-mono text-sm font-semibold text-ink tabular-nums",
										children: ["v", log.version]
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
										className: `text-xs font-medium capitalize ${log.status === "applied" ? "text-status-ok" : log.status === "rolled_back" ? "text-status-warn" : "text-status-err"}`,
										children: log.status.replace("_", " ")
									})]
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
									className: "text-[11px] font-mono text-ink-subtle tabular-nums",
									children: formatTimestamp(log.createdAt)
								})]
							}), log.error && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
								className: "text-xs text-status-err",
								children: log.error
							})]
						}, log.id))
					})] }),
					(syncTotal > 0 || page > 1) && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "px-4 sm:px-5 py-3 border-t border-hairline bg-surface-2/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "flex flex-wrap items-center justify-between sm:justify-start gap-3",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
								className: "text-ink-subtle tabular-nums",
								children: syncTotal === 0 ? "0 sync events" : `Showing ${startIndex}–${endIndex} of ${syncTotal}`
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", {
								className: "inline-flex items-center gap-2 text-ink-muted",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Show" }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("select", {
									"aria-label": "Sync history rows per page",
									value: limit,
									onChange: (e) => onPaginationChange({
										limit: Number(e.target.value),
										page: 1
									}),
									className: "h-8 rounded-lg border border-hairline-strong bg-canvas px-2 text-xs text-ink tabular-nums",
									children: SYNC_LIMIT_OPTIONS.map((opt) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
										value: opt,
										children: opt
									}, opt))
								})]
							})]
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "flex items-center justify-between sm:justify-end gap-2",
							children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
									type: "button",
									disabled: page <= 1,
									onMouseEnter: () => page > 1 && prefetchRouterQuery({
										limit,
										offset: Math.max(0, (page - 2) * limit)
									}),
									onFocus: () => page > 1 && prefetchRouterQuery({
										limit,
										offset: Math.max(0, (page - 2) * limit)
									}),
									onTouchStart: () => page > 1 && prefetchRouterQuery({
										limit,
										offset: Math.max(0, (page - 2) * limit)
									}),
									onClick: () => onPaginationChange({
										limit,
										page: Math.max(1, page - 1)
									}),
									className: "h-9 sm:h-8 px-3 rounded-xl border border-hairline-strong bg-surface text-xs font-medium text-ink hover:bg-surface-hover disabled:opacity-35 disabled:cursor-not-allowed inline-flex items-center gap-1 whitespace-nowrap",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(ChevronLeft, {
										className: "h-3.5 w-3.5",
										"aria-hidden": "true"
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Previous" })]
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
									className: "px-2 text-ink-muted tabular-nums whitespace-nowrap",
									children: [
										"Page ",
										page,
										" of ",
										totalPages
									]
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
									type: "button",
									disabled: page >= totalPages,
									onMouseEnter: () => page < totalPages && prefetchRouterQuery({
										limit,
										offset: page * limit
									}),
									onFocus: () => page < totalPages && prefetchRouterQuery({
										limit,
										offset: page * limit
									}),
									onTouchStart: () => page < totalPages && prefetchRouterQuery({
										limit,
										offset: page * limit
									}),
									onClick: () => onPaginationChange({
										limit,
										page: Math.min(totalPages, page + 1)
									}),
									className: "h-9 sm:h-8 px-3 rounded-xl border border-hairline-strong bg-surface text-xs font-medium text-ink hover:bg-surface-hover disabled:opacity-35 disabled:cursor-not-allowed inline-flex items-center gap-1 whitespace-nowrap",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Next" }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(ChevronRight, {
										className: "h-3.5 w-3.5",
										"aria-hidden": "true"
									})]
								})
							]
						})]
					})
				]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("section", {
				className: "rounded-2xl card-surface overflow-hidden",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
					type: "button",
					onClick: () => setSetupOpen((v) => !v),
					"aria-expanded": setupOpen,
					className: "w-full px-4 sm:px-5 py-4 flex items-center justify-between gap-3 text-left hover:bg-surface-2/40 transition-colors",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
						className: "text-sm font-semibold text-ink",
						children: "Router Setup Script"
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(ChevronDown, {
						className: `h-4 w-4 text-ink-muted transition-transform duration-150 ${setupOpen ? "rotate-180" : ""}`,
						"aria-hidden": "true"
					})]
				}), setupOpen && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "border-t border-hairline",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "px-4 sm:px-5 py-2.5 bg-surface-2/40 flex items-center justify-between",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
							className: "text-xs font-mono text-ink-subtle",
							children: "sync-config.sh"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
							type: "button",
							onClick: () => void handleCopySnippet(),
							className: "h-9 sm:h-8 px-3 rounded-lg border border-hairline bg-surface text-xs font-medium text-ink hover:bg-surface-hover inline-flex items-center gap-1.5 whitespace-nowrap",
							children: [copiedSnippet ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Check, {
								className: "h-3.5 w-3.5",
								"aria-hidden": "true"
							}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Copy, {
								className: "h-3.5 w-3.5",
								"aria-hidden": "true"
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: copiedSnippet ? "Copied" : "Copy" })]
						})]
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("pre", {
						className: "p-4 sm:p-5 overflow-x-auto font-mono text-xs leading-6 text-ink-muted bg-canvas/50",
						children: setupSnippet
					})]
				})]
			})
		]
	});
};
// src/routes/_authed/router.tsx?tsr-split=component
function RouterRouteComponent() {
	const data = Route.useLoaderData();
	const search = Route.useSearch();
	const navigate = Route.useNavigate();
	const { setDraftState, notify } = useAppContext();
	const limit = search.limit ?? 10;
	const page = search.page ?? 1;
	return /* @__PURE__ */ (0, import_jsx_runtime.jsx)(RouterPage, {
		initialData: data,
		limit,
		page,
		onPaginationChange: (next) => {
			const nextLimit = next.limit ?? limit;
			const nextPage = next.page ?? 1;
			navigate({
				search: {
					limit: nextLimit !== 10 ? nextLimit : void 0,
					page: nextPage > 1 ? nextPage : void 0
				},
				replace: true
			});
		},
		onDraftStateChange: setDraftState,
		onNotify: notify
	});
}
export { RouterRouteComponent as component };
