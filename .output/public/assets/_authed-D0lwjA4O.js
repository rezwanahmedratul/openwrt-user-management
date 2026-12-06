import { A as require_jsx_runtime, E as Link, M as __toESM, S as api, h as canManageGroup, j as require_react, o as Route, s as useAppContext, v as isAdmin, x as ApiError } from "./index-DLXW5cPK.js";
import { t as ChevronRight } from "./chevron-right-BQBXN3T1.js";
import { t as Clock } from "./clock-CiInGJnG.js";
import { t as FileDiff } from "./file-diff-BDdfzcQ6.js";
import { t as Wifi } from "./wifi-BwYujrz3.js";
import { t as ToggleSwitch } from "./ToggleSwitch-BJ_7ChXr.js";
import { i as formatScheduleSummary, o as formatUptime, r as formatRelativeTime } from "./format-Bj2JgWpj.js";
// src/pages/DashboardPage.tsx
var import_react = /* @__PURE__ */ __toESM(require_react(), 1);
var import_jsx_runtime = require_jsx_runtime();
var DashboardPage = ({ account, initialData, onDraftStateChange, onNotify }) => {
	const [data, setData] = (0, import_react.useState)(initialData);
	const pendingOpsRef = (0, import_react.useRef)(0);
	const groupQueueRef = (0, import_react.useRef)(/* @__PURE__ */ new Map());
	const groupSeqRef = (0, import_react.useRef)(/* @__PURE__ */ new Map());
	const admin = isAdmin(account);
	(0, import_react.useEffect)(() => {
		if (pendingOpsRef.current === 0) setData(initialData);
	}, [initialData]);
	const handleToggleGroup = (group, nextEnabled) => {
		const delta = nextEnabled ? 1 : -1;
		const nextSeq = (groupSeqRef.current.get(group.id) ?? 0) + 1;
		groupSeqRef.current.set(group.id, nextSeq);
		pendingOpsRef.current += 1;
		setData((curr) => ({
			...curr,
			groups: curr.groups.map((g) => g.id === group.id ? {
				...g,
				enabled: nextEnabled
			} : g),
			stats: {
				...curr.stats,
				activeGroups: Math.max(0, curr.stats.activeGroups + delta)
			}
		}));
		const task = (groupQueueRef.current.get(group.id) ?? Promise.resolve()).catch(() => {}).then(async () => {
			try {
				const res = await api.updateGroup(group.id, { enabled: nextEnabled });
				if (groupSeqRef.current.get(group.id) === nextSeq) {
					onDraftStateChange(res.draftState);
					setData((curr) => ({
						...curr,
						draftState: res.draftState,
						groups: curr.groups.map((g) => g.id === group.id && res.group ? res.group : g)
					}));
					onNotify(`${group.name} ${nextEnabled ? "enabled" : "paused"}`);
				}
			} catch (err) {
				if (groupSeqRef.current.get(group.id) === nextSeq) {
					setData((curr) => ({
						...curr,
						groups: curr.groups.map((g) => g.id === group.id ? {
							...g,
							enabled: !nextEnabled
						} : g),
						stats: {
							...curr.stats,
							activeGroups: Math.max(0, curr.stats.activeGroups - delta)
						}
					}));
					onNotify(err instanceof ApiError ? err.message : "Unable to update group", "error");
				}
			} finally {
				pendingOpsRef.current = Math.max(0, pendingOpsRef.current - 1);
			}
		});
		groupQueueRef.current.set(group.id, task);
	};
	const { stats, groups, heartbeat, recentActivity, draftState } = data;
	const syncMatched = heartbeat && heartbeat.configVersion === draftState.latestPublishedVersion;
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "space-y-6 lg:space-y-7",
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "hidden lg:flex items-center justify-between gap-4",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h1", {
					className: "text-2xl font-semibold tracking-tight text-ink",
					children: "Overview"
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "flex items-center gap-2 shrink-0",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Link, {
						to: "/devices",
						preload: "intent",
						className: "h-9 px-3.5 rounded-xl border border-hairline-strong bg-surface text-xs font-medium text-ink hover:bg-surface-hover transition-colors whitespace-nowrap inline-flex items-center",
						children: "Devices"
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Link, {
						to: "/preview",
						preload: "intent",
						className: "h-9 px-3.5 rounded-xl bg-accent text-on-accent text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-accent-hover transition-colors whitespace-nowrap",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(FileDiff, {
							className: "h-3.5 w-3.5",
							"aria-hidden": "true"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Review Diff" })]
					})]
				})]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("section", {
				"aria-label": "Network metrics",
				className: "grid grid-cols-2 lg:grid-cols-4 gap-3",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Link, {
						to: "/devices",
						preload: "intent",
						className: "text-left p-4 lg:p-5 rounded-2xl card-surface hover:border-hairline-strong active:scale-[0.99] transition-all space-y-1.5 block",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
								className: "text-xs font-medium text-ink-muted",
								children: "Allowed"
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "text-2xl font-semibold tracking-tight text-ink tabular-nums",
								children: [stats.allowedDevices, /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
									className: "text-sm font-normal text-ink-subtle",
									children: [" / ", stats.totalDevices]
								})]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "text-xs text-ink-subtle tabular-nums truncate",
								children: [stats.blockedDevices, " blocked"]
							})
						]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Link, {
						to: "/devices",
						preload: "intent",
						className: "text-left p-4 lg:p-5 rounded-2xl card-surface hover:border-hairline-strong active:scale-[0.99] transition-all space-y-1.5 block",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
								className: "text-xs font-medium text-ink-muted",
								children: "Groups"
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "text-2xl font-semibold tracking-tight text-ink tabular-nums",
								children: [stats.activeGroups, /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
									className: "text-sm font-normal text-ink-subtle",
									children: [" / ", stats.totalGroups]
								})]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "text-xs text-ink-subtle tabular-nums truncate",
								children: [groups.filter((g) => formatScheduleSummary(g)).length, " scheduled"]
							})
						]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Link, {
						to: "/preview",
						preload: "intent",
						className: "text-left p-4 lg:p-5 rounded-2xl card-surface hover:border-hairline-strong active:scale-[0.99] transition-all space-y-1.5 block",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
								className: "text-xs font-medium text-ink-muted",
								children: "Config"
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "text-2xl font-semibold tracking-tight text-ink tabular-nums",
								children: ["v", draftState.latestPublishedVersion]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
								className: "text-xs tabular-nums truncate",
								children: draftState.hasUnpublishedChanges ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
									className: "text-ink font-medium",
									children: [draftState.pendingActionCount, " unpublished"]
								}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
									className: "text-ink-subtle",
									children: "Up to date"
								})
							})
						]
					}),
					admin ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Link, {
						to: "/router",
						preload: "intent",
						className: "text-left p-4 lg:p-5 rounded-2xl card-surface hover:border-hairline-strong active:scale-[0.99] transition-all space-y-1.5 block",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
								className: "text-xs font-medium text-ink-muted",
								children: "Router"
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
								className: "text-2xl font-semibold tracking-tight text-ink tabular-nums",
								children: heartbeat ? heartbeat.wanStatus === "online" ? "Online" : "Offline" : "—"
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
								className: "text-xs text-ink-subtle tabular-nums truncate",
								children: heartbeat ? syncMatched ? `${formatUptime(heartbeat.uptime)} · v${heartbeat.configVersion}` : `On v${heartbeat.configVersion}` : "No signal"
							})
						]
					}) : /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "text-left p-4 lg:p-5 rounded-2xl card-surface space-y-1.5",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
								className: "text-xs font-medium text-ink-muted",
								children: "Router"
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
								className: "text-2xl font-semibold tracking-tight text-ink tabular-nums",
								children: heartbeat ? heartbeat.wanStatus === "online" ? "Online" : "Offline" : "—"
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
								className: "text-xs text-ink-subtle tabular-nums truncate",
								children: heartbeat ? syncMatched ? `${formatUptime(heartbeat.uptime)} · v${heartbeat.configVersion}` : `On v${heartbeat.configVersion}` : "No signal"
							})
						]
					})
				]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-6 items-start",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("section", {
					className: "lg:col-span-7 rounded-2xl card-surface overflow-hidden",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "px-4 sm:px-5 py-3.5 border-b border-hairline flex items-center justify-between gap-3",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", {
							className: "text-sm font-semibold text-ink",
							children: "Groups"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Link, {
							to: "/devices",
							preload: "intent",
							className: "h-8 px-2 -mr-2 text-xs font-medium text-ink-muted hover:text-ink inline-flex items-center gap-0.5 whitespace-nowrap",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "All devices" }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(ChevronRight, {
								className: "h-3.5 w-3.5",
								"aria-hidden": "true"
							})]
						})]
					}), groups.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "p-8 text-center space-y-3",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
							className: "text-sm text-ink-muted",
							children: "No groups yet."
						}), admin && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Link, {
							to: "/devices",
							preload: "intent",
							className: "inline-flex items-center justify-center h-11 sm:h-9 px-4 rounded-xl bg-accent text-on-accent text-xs font-semibold",
							children: "Create Group"
						})]
					}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
						className: "divide-y divide-hairline",
						children: groups.map((group) => {
							const manageable = canManageGroup(account, group.id);
							const schedule = formatScheduleSummary(group);
							return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "px-4 sm:px-5 py-3.5 min-h-[64px] flex items-center justify-between gap-4 hover:bg-surface-2/60 transition-colors",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Link, {
									to: "/devices",
									search: { groupId: group.id },
									preload: "intent",
									className: "min-w-0 text-left flex-1 space-y-1",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "flex items-center gap-2",
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
											className: "text-sm font-semibold text-ink truncate",
											children: group.name
										}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
											className: "text-xs text-ink-subtle tabular-nums shrink-0",
											children: [
												group.allowedCount ?? 0,
												"/",
												group.deviceCount ?? 0
											]
										})]
									}), (schedule || group.description) && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "text-xs text-ink-muted flex flex-wrap items-center gap-x-2 gap-y-0.5",
										children: [schedule && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
											className: "inline-flex items-center gap-1 font-mono text-[11px] text-ink-subtle",
											children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Clock, {
												className: "h-3 w-3 shrink-0",
												"aria-hidden": "true"
											}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: schedule })]
										}), !schedule && group.description && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
											className: "truncate",
											children: group.description
										})]
									})]
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "flex items-center gap-3 shrink-0",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
										className: "hidden sm:inline text-xs text-ink-subtle w-12 text-right",
										children: group.enabled ? "On" : "Paused"
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(ToggleSwitch, {
										checked: group.enabled,
										disabled: !manageable,
										onChange: (next) => handleToggleGroup(group, next),
										label: `Toggle group ${group.name}`
									})]
								})]
							}, group.id);
						})
					})]
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "lg:col-span-5 space-y-5 lg:space-y-6",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("section", {
						className: "rounded-2xl card-surface overflow-hidden",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "px-4 sm:px-5 py-3.5 border-b border-hairline flex items-center justify-between gap-3",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", {
								className: "text-sm font-semibold text-ink",
								children: "Router"
							}), admin && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Link, {
								to: "/router",
								preload: "intent",
								className: "h-8 px-2 -mr-2 text-xs font-medium text-ink-muted hover:text-ink inline-flex items-center gap-0.5 whitespace-nowrap",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Details" }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(ChevronRight, {
									className: "h-3.5 w-3.5",
									"aria-hidden": "true"
								})]
							})]
						}), heartbeat ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "p-4 sm:p-5 space-y-4",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "grid grid-cols-3 gap-3",
								children: [
									/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
										className: "text-[11px] text-ink-subtle",
										children: "CPU"
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
										className: "text-sm font-mono font-semibold text-ink tabular-nums mt-0.5",
										children: heartbeat.cpuUsage.toFixed(2)
									})] }),
									/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
										className: "text-[11px] text-ink-subtle",
										children: "Memory"
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "text-sm font-mono font-semibold text-ink tabular-nums mt-0.5",
										children: [heartbeat.memoryUsage.toFixed(1), "%"]
									})] }),
									/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
										className: "text-[11px] text-ink-subtle",
										children: "Clients"
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
										className: "text-sm font-mono font-semibold text-ink tabular-nums mt-0.5",
										children: heartbeat.clientCount
									})] })
								]
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "pt-3 border-t border-hairline flex items-center justify-between gap-2 text-xs text-ink-subtle",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
									className: "font-mono truncate",
									children: heartbeat.openwrtVersion
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
									className: "tabular-nums shrink-0",
									children: formatRelativeTime(heartbeat.createdAt)
								})]
							})]
						}) : /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "p-5 flex items-center gap-3 text-xs text-ink-muted",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Wifi, {
								className: "h-4 w-4 text-ink-subtle shrink-0",
								"aria-hidden": "true"
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "No heartbeat received yet." })]
						})]
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("section", {
						className: "rounded-2xl card-surface overflow-hidden",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "px-4 sm:px-5 py-3.5 border-b border-hairline flex items-center justify-between gap-3",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", {
								className: "text-sm font-semibold text-ink",
								children: "Activity"
							}), admin && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Link, {
								to: "/logs",
								preload: "intent",
								className: "h-8 px-2 -mr-2 text-xs font-medium text-ink-muted hover:text-ink inline-flex items-center gap-0.5 whitespace-nowrap",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "All logs" }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(ChevronRight, {
									className: "h-3.5 w-3.5",
									"aria-hidden": "true"
								})]
							})]
						}), recentActivity.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
							className: "p-5 text-xs text-ink-muted",
							children: "No recent activity."
						}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
							className: "divide-y divide-hairline",
							children: recentActivity.slice(0, 5).map((entry) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "px-4 sm:px-5 py-3 flex items-center justify-between gap-3",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "min-w-0 space-y-0.5",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
										className: "text-xs font-medium text-ink truncate",
										children: entry.action
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
										className: "text-[11px] text-ink-subtle truncate",
										children: entry.actorName ?? entry.actorLabel ?? "Deleted account"
									})]
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
									className: "text-[11px] text-ink-subtle whitespace-nowrap tabular-nums shrink-0",
									children: formatRelativeTime(entry.createdAt)
								})]
							}, entry.id))
						})]
					})]
				})]
			})
		]
	});
};
// src/routes/_authed/index.tsx?tsr-split=component
function DashboardRouteComponent() {
	const data = Route.useLoaderData();
	const { account, setDraftState, notify } = useAppContext();
	if (!account) return null;
	return /* @__PURE__ */ (0, import_jsx_runtime.jsx)(DashboardPage, {
		account,
		initialData: data,
		onDraftStateChange: setDraftState,
		onNotify: notify
	});
}
export { DashboardRouteComponent as component };
