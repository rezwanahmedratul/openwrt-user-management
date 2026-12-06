import { S as __toESM, _ as useStructuralSharing, b as require_jsx_runtime, g as Link, h as Outlet, o as canPublish, s as isAdmin, u as useAppContext, v as useSelector, x as require_react, y as useRouter } from "./index-BJB6IE46.js";
import { n as ChevronRight, t as FileDiff } from "./file-diff-C-ToVvFQ.js";
import { t as createLucideIcon } from "./createLucideIcon-L0-koBsf.js";
import { n as Moon, t as Sun } from "./sun-DMuWoUu4.js";
import { t as ShieldAlert } from "./shield-alert-D7GIElO0.js";
import { t as Upload } from "./upload-DKCyxGyE.js";
import { t as Wifi } from "./wifi-QtE327Ek.js";
import { t as X } from "./x-Bg9x5zrD.js";
// node_modules/@tanstack/react-router/dist/esm/useRouterState.js
/**
* Subscribe to the router's state store with optional selection and
* structural sharing for render optimization.
*
* Options:
* - `select`: Project the full router state to a derived slice
* - `structuralSharing`: Replace-equal semantics for stable references
* - `router`: Read state from a specific router instance instead of context
*
* @returns The selected router state (or the full state by default).
* @link https://tanstack.com/router/latest/docs/framework/react/api/router/useRouterStateHook
*/
function useRouterState(opts) {
	const contextRouter = useRouter({ warn: opts?.router === void 0 });
	const router = opts?.router || contextRouter;
	return useSelector(router.stores.__store, useStructuralSharing(opts, router));
}
/**
* @license lucide-react v0.511.0 - ISC
*
* This source code is licensed under the ISC license.
* See the LICENSE file in the root directory of this source tree.
*/
var Ellipsis = createLucideIcon("ellipsis", [
	["circle", {
		cx: "12",
		cy: "12",
		r: "1",
		key: "41hilf"
	}],
	["circle", {
		cx: "19",
		cy: "12",
		r: "1",
		key: "1wjl8i"
	}],
	["circle", {
		cx: "5",
		cy: "12",
		r: "1",
		key: "1pcz8c"
	}]
]);
/**
* @license lucide-react v0.511.0 - ISC
*
* This source code is licensed under the ISC license.
* See the LICENSE file in the root directory of this source tree.
*/
var LayoutGrid = createLucideIcon("layout-grid", [
	["rect", {
		width: "7",
		height: "7",
		x: "3",
		y: "3",
		rx: "1",
		key: "1g98yp"
	}],
	["rect", {
		width: "7",
		height: "7",
		x: "14",
		y: "3",
		rx: "1",
		key: "6d4xhi"
	}],
	["rect", {
		width: "7",
		height: "7",
		x: "14",
		y: "14",
		rx: "1",
		key: "nxv5o0"
	}],
	["rect", {
		width: "7",
		height: "7",
		x: "3",
		y: "14",
		rx: "1",
		key: "1bb6yr"
	}]
]);
/**
* @license lucide-react v0.511.0 - ISC
*
* This source code is licensed under the ISC license.
* See the LICENSE file in the root directory of this source tree.
*/
var Redo2 = createLucideIcon("redo-2", [["path", {
	d: "m15 14 5-5-5-5",
	key: "12vg1m"
}], ["path", {
	d: "M20 9H9.5A5.5 5.5 0 0 0 4 14.5A5.5 5.5 0 0 0 9.5 20H13",
	key: "6uklza"
}]]);
/**
* @license lucide-react v0.511.0 - ISC
*
* This source code is licensed under the ISC license.
* See the LICENSE file in the root directory of this source tree.
*/
var Router = createLucideIcon("router", [
	["rect", {
		width: "20",
		height: "8",
		x: "2",
		y: "14",
		rx: "2",
		key: "w68u3i"
	}],
	["path", {
		d: "M6.01 18H6",
		key: "19vcac"
	}],
	["path", {
		d: "M10.01 18H10",
		key: "uamcmx"
	}],
	["path", {
		d: "M15 10v4",
		key: "qjz1xs"
	}],
	["path", {
		d: "M17.84 7.17a4 4 0 0 0-5.66 0",
		key: "1rif40"
	}],
	["path", {
		d: "M20.66 4.34a8 8 0 0 0-11.31 0",
		key: "6a5xfq"
	}]
]);
/**
* @license lucide-react v0.511.0 - ISC
*
* This source code is licensed under the ISC license.
* See the LICENSE file in the root directory of this source tree.
*/
var ScrollText = createLucideIcon("scroll-text", [
	["path", {
		d: "M15 12h-5",
		key: "r7krc0"
	}],
	["path", {
		d: "M15 8h-5",
		key: "1khuty"
	}],
	["path", {
		d: "M19 17V5a2 2 0 0 0-2-2H4",
		key: "zz82l3"
	}],
	["path", {
		d: "M8 21h12a2 2 0 0 0 2-2v-1a1 1 0 0 0-1-1H11a1 1 0 0 0-1 1v1a2 2 0 1 1-4 0V5a2 2 0 1 0-4 0v2a1 1 0 0 0 1 1h3",
		key: "1ph1d7"
	}]
]);
/**
* @license lucide-react v0.511.0 - ISC
*
* This source code is licensed under the ISC license.
* See the LICENSE file in the root directory of this source tree.
*/
var Settings = createLucideIcon("settings", [["path", {
	d: "M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z",
	key: "1qme2f"
}], ["circle", {
	cx: "12",
	cy: "12",
	r: "3",
	key: "1v7zrd"
}]]);
/**
* @license lucide-react v0.511.0 - ISC
*
* This source code is licensed under the ISC license.
* See the LICENSE file in the root directory of this source tree.
*/
var Undo2 = createLucideIcon("undo-2", [["path", {
	d: "M9 14 4 9l5-5",
	key: "102s5s"
}], ["path", {
	d: "M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5a5.5 5.5 0 0 1-5.5 5.5H11",
	key: "f3b9sd"
}]]);
/**
* @license lucide-react v0.511.0 - ISC
*
* This source code is licensed under the ISC license.
* See the LICENSE file in the root directory of this source tree.
*/
var User = createLucideIcon("user", [["path", {
	d: "M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2",
	key: "975kel"
}], ["circle", {
	cx: "12",
	cy: "7",
	r: "4",
	key: "17ys0d"
}]]);
// src/components/AppShell.tsx
var import_react = /* @__PURE__ */ __toESM(require_react(), 1);
var import_jsx_runtime = require_jsx_runtime();
var NAV_ITEMS = [
	{
		to: "/",
		label: "Overview",
		shortLabel: "Home",
		icon: LayoutGrid
	},
	{
		to: "/devices",
		label: "Devices",
		shortLabel: "Devices",
		icon: Wifi
	},
	{
		to: "/preview",
		label: "Config",
		shortLabel: "Config",
		icon: FileDiff
	},
	{
		to: "/router",
		label: "Router",
		shortLabel: "Router",
		icon: Router,
		adminOnly: true
	},
	{
		to: "/logs",
		label: "Audit Log",
		shortLabel: "Logs",
		icon: ScrollText,
		adminOnly: true
	},
	{
		to: "/settings",
		label: "Settings",
		shortLabel: "Settings",
		icon: Settings,
		adminOnly: true
	},
	{
		to: "/profile",
		label: "Account",
		shortLabel: "Account",
		icon: User
	}
];
function getInitials(name) {
	return name.split(" ").filter(Boolean).map((part) => part[0]).join("").slice(0, 2).toUpperCase() || "OP";
}
function isRouteActive(pathname, to) {
	if (to === "/") return pathname === "/" || pathname === "";
	return pathname === to || pathname.startsWith(`${to}/`);
}
var AppShell = ({ account, draftState, theme, onToggleTheme, onUndo, onRedo, onPublish, busyAction, toast, onDismissToast, children }) => {
	const [moreSheetOpen, setMoreSheetOpen] = (0, import_react.useState)(false);
	const pathname = useRouterState({ select: (s) => s.location.pathname });
	const admin = isAdmin(account);
	const publishAllowed = canPublish(account);
	const visibleItems = NAV_ITEMS.filter((item) => !item.adminOnly || admin);
	const currentItem = visibleItems.find((i) => isRouteActive(pathname, i.to)) ?? visibleItems[0];
	const mobileTabs = admin ? [
		NAV_ITEMS[0],
		NAV_ITEMS[1],
		NAV_ITEMS[2],
		NAV_ITEMS[3],
		{
			to: "more",
			shortLabel: "More",
			icon: Ellipsis
		}
	] : [
		NAV_ITEMS[0],
		NAV_ITEMS[1],
		NAV_ITEMS[2],
		NAV_ITEMS[6]
	];
	const moreRouteActive = isRouteActive(pathname, "/settings") || isRouteActive(pathname, "/logs") || isRouteActive(pathname, "/profile");
	const syncUpToDate = draftState.routerAppliedVersion !== null && draftState.routerAppliedVersion === draftState.latestPublishedVersion;
	const hasDraftActions = draftState.canUndo || draftState.canRedo || draftState.hasUnpublishedChanges;
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "min-h-screen bg-canvas text-ink flex flex-col lg:flex-row",
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("aside", {
				className: "hidden lg:flex lg:flex-col lg:w-60 lg:shrink-0 lg:fixed lg:inset-y-0 lg:left-0 border-r border-hairline bg-surface z-30",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "h-14 px-4 flex items-center justify-between border-b border-hairline",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Link, {
							to: "/",
							preload: "intent",
							className: "flex items-center gap-2.5 text-sm font-semibold tracking-tight text-ink whitespace-nowrap shrink-0",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
								className: "h-7 w-7 rounded-lg bg-brand text-on-brand inline-flex items-center justify-center shrink-0",
								children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Wifi, {
									className: "h-4 w-4",
									"aria-hidden": "true"
								})
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "OpenWrt" })]
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
							type: "button",
							onClick: onToggleTheme,
							"aria-label": theme === "dark" ? "Switch to light mode" : "Switch to dark mode",
							className: "h-8 w-8 inline-flex items-center justify-center rounded-lg text-ink-muted hover:text-ink hover:bg-surface-hover transition-colors",
							children: theme === "dark" ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Sun, {
								className: "h-4 w-4",
								"aria-hidden": "true"
							}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Moon, {
								className: "h-4 w-4",
								"aria-hidden": "true"
							})
						})]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("nav", {
						"aria-label": "Primary navigation",
						className: "flex-1 px-3 py-3 space-y-0.5 overflow-y-auto",
						children: visibleItems.map((item) => {
							const Icon = item.icon;
							const active = isRouteActive(pathname, item.to);
							return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Link, {
								to: item.to,
								preload: "intent",
								"aria-current": active ? "page" : void 0,
								className: `w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors duration-150 whitespace-nowrap ${active ? "bg-brand-soft text-brand" : "text-ink-muted hover:text-ink hover:bg-surface-hover"}`,
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Icon, {
									className: "h-4 w-4 shrink-0",
									"aria-hidden": "true"
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
									className: "truncate",
									children: item.label
								})]
							}, item.to);
						})
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
						className: "p-3 border-t border-hairline",
						children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Link, {
							to: "/profile",
							preload: "intent",
							className: "w-full text-left flex items-center gap-2.5 p-2 rounded-xl hover:bg-surface-hover transition-colors",
							children: [account.avatarUrl ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("img", {
								src: account.avatarUrl,
								alt: account.name,
								referrerPolicy: "no-referrer",
								className: "h-8 w-8 rounded-full object-cover shrink-0 border border-hairline"
							}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
								"aria-hidden": "true",
								className: "h-8 w-8 rounded-full bg-surface-2 border border-hairline text-ink text-xs font-semibold inline-flex items-center justify-center shrink-0",
								children: getInitials(account.name)
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "min-w-0 flex-1",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
									className: "text-xs font-semibold text-ink truncate",
									children: account.name
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
									className: "text-[11px] text-ink-subtle truncate",
									children: account.email
								})]
							})]
						})
					})
				]
			}),
			moreSheetOpen && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "fixed inset-0 z-50 lg:hidden flex items-end",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
					className: "fixed inset-0 bg-black/50 backdrop-blur-[2px]",
					onClick: () => setMoreSheetOpen(false),
					"aria-hidden": "true"
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					role: "dialog",
					"aria-modal": "true",
					"aria-label": "More options",
					className: "relative z-10 w-full rounded-t-3xl bg-surface border-t border-hairline-strong px-4 pt-2 pb-safe-sheet space-y-4",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
							className: "w-10 h-1 rounded-full bg-hairline-strong mx-auto",
							"aria-hidden": "true"
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "flex items-center justify-between px-1",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "flex items-center gap-3 min-w-0",
								children: [account.avatarUrl ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("img", {
									src: account.avatarUrl,
									alt: account.name,
									referrerPolicy: "no-referrer",
									className: "h-10 w-10 rounded-full object-cover border border-hairline shrink-0"
								}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
									"aria-hidden": "true",
									className: "h-10 w-10 rounded-full bg-surface-2 border border-hairline text-ink text-xs font-semibold inline-flex items-center justify-center shrink-0",
									children: getInitials(account.name)
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "min-w-0",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
										className: "text-sm font-semibold text-ink truncate",
										children: account.name
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
										className: "text-xs text-ink-subtle truncate",
										children: account.email
									})]
								})]
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
								type: "button",
								onClick: () => setMoreSheetOpen(false),
								"aria-label": "Close menu",
								className: "h-11 w-11 inline-flex items-center justify-center rounded-full text-ink-muted hover:text-ink hover:bg-surface-hover shrink-0",
								children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(X, {
									className: "h-5 w-5",
									"aria-hidden": "true"
								})
							})]
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "rounded-2xl border border-hairline bg-canvas overflow-hidden divide-y divide-hairline",
							children: [
								admin && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Link, {
									to: "/settings",
									preload: "intent",
									onClick: () => setMoreSheetOpen(false),
									className: "w-full min-h-[52px] px-4 flex items-center justify-between text-sm font-medium text-ink active:bg-surface-hover",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
										className: "flex items-center gap-3",
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Settings, {
											className: "h-4.5 w-4.5 text-ink-muted",
											"aria-hidden": "true"
										}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Settings" })]
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(ChevronRight, {
										className: "h-4 w-4 text-ink-subtle",
										"aria-hidden": "true"
									})]
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Link, {
									to: "/logs",
									preload: "intent",
									onClick: () => setMoreSheetOpen(false),
									className: "w-full min-h-[52px] px-4 flex items-center justify-between text-sm font-medium text-ink active:bg-surface-hover",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
										className: "flex items-center gap-3",
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(ScrollText, {
											className: "h-4.5 w-4.5 text-ink-muted",
											"aria-hidden": "true"
										}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Audit Log" })]
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(ChevronRight, {
										className: "h-4 w-4 text-ink-subtle",
										"aria-hidden": "true"
									})]
								})] }),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Link, {
									to: "/profile",
									preload: "intent",
									onClick: () => setMoreSheetOpen(false),
									className: "w-full min-h-[52px] px-4 flex items-center justify-between text-sm font-medium text-ink active:bg-surface-hover",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
										className: "flex items-center gap-3",
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(User, {
											className: "h-4.5 w-4.5 text-ink-muted",
											"aria-hidden": "true"
										}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Account" })]
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(ChevronRight, {
										className: "h-4 w-4 text-ink-subtle",
										"aria-hidden": "true"
									})]
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
									type: "button",
									onClick: () => onToggleTheme(),
									className: "w-full min-h-[52px] px-4 flex items-center justify-between text-sm font-medium text-ink active:bg-surface-hover",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
										className: "flex items-center gap-3",
										children: [theme === "dark" ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Sun, {
											className: "h-4.5 w-4.5 text-ink-muted",
											"aria-hidden": "true"
										}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Moon, {
											className: "h-4.5 w-4.5 text-ink-muted",
											"aria-hidden": "true"
										}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: theme === "dark" ? "Light Mode" : "Dark Mode" })]
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
										className: "text-xs text-ink-subtle",
										children: theme === "dark" ? "Dark" : "Light"
									})]
								})
							]
						})
					]
				})]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "flex-1 flex flex-col min-w-0 lg:pl-60",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("header", {
						className: "sticky top-0 z-20 h-13 lg:h-14 border-b border-hairline bg-surface/85 backdrop-blur-md px-4 sm:px-6 flex items-center justify-between gap-3",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "flex items-center gap-2.5 min-w-0",
								children: [
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
										className: "lg:hidden h-7 w-7 rounded-lg bg-brand text-on-brand inline-flex items-center justify-center shrink-0",
										children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Wifi, {
											className: "h-3.5 w-3.5",
											"aria-hidden": "true"
										})
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
										className: "text-base lg:text-sm font-semibold tracking-tight text-ink truncate",
										children: currentItem.label
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
										"aria-hidden": "true",
										className: "hidden sm:inline text-hairline-strong",
										children: "/"
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
										className: "hidden sm:inline-flex items-center gap-1.5 text-xs text-ink-muted whitespace-nowrap tabular-nums",
										children: [
											/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", { children: ["v", draftState.latestPublishedVersion] }),
											/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
												"aria-hidden": "true",
												children: "·"
											}),
											/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
												className: draftState.routerOnline ? "text-ink-muted" : "text-ink-subtle",
												children: draftState.routerOnline ? syncUpToDate ? "Synced" : `Router v${draftState.routerAppliedVersion ?? 0}` : "Offline"
											})
										]
									}),
									draftState.hasUnpublishedChanges && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
										"data-testid": "unpublished-indicator",
										className: "hidden md:inline-flex items-center gap-1.5 text-xs font-semibold text-ink whitespace-nowrap",
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
											"aria-hidden": "true",
											children: "·"
										}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", { children: [draftState.pendingActionCount, " unpublished"] })]
									})
								]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "hidden lg:flex items-center gap-2 shrink-0",
								children: [
									/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
										type: "button",
										disabled: !draftState.canUndo || busyAction !== null,
										onClick: () => void onUndo(),
										title: draftState.undoSummary ? `Undo: ${draftState.undoSummary}` : "Undo",
										"aria-label": "Undo draft change",
										className: "h-9 px-3 inline-flex items-center gap-1.5 rounded-xl border border-hairline bg-canvas text-xs font-medium text-ink hover:bg-surface-hover disabled:opacity-35 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0",
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Undo2, {
											className: "h-3.5 w-3.5",
											"aria-hidden": "true"
										}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Undo" })]
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
										type: "button",
										disabled: !draftState.canRedo || busyAction !== null,
										onClick: () => void onRedo(),
										title: draftState.redoSummary ? `Redo: ${draftState.redoSummary}` : "Redo",
										"aria-label": "Redo draft change",
										className: "h-9 px-3 inline-flex items-center gap-1.5 rounded-xl border border-hairline bg-canvas text-xs font-medium text-ink hover:bg-surface-hover disabled:opacity-35 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0",
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Redo2, {
											className: "h-3.5 w-3.5",
											"aria-hidden": "true"
										}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Redo" })]
									}),
									publishAllowed && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
										type: "button",
										disabled: !draftState.hasUnpublishedChanges || busyAction !== null,
										onClick: () => void onPublish(),
										className: "h-9 px-4 inline-flex items-center gap-1.5 rounded-xl bg-brand text-on-brand text-xs font-semibold hover:bg-brand-hover disabled:bg-surface-2 disabled:text-ink-subtle disabled:border disabled:border-hairline disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0",
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Upload, {
											className: "h-3.5 w-3.5",
											"aria-hidden": "true"
										}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: busyAction === "publish" ? "Publishing…" : "Publish" })]
									})
								]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "flex lg:hidden items-center gap-1 shrink-0",
								children: [!admin && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
									type: "button",
									onClick: onToggleTheme,
									"aria-label": theme === "dark" ? "Switch to light mode" : "Switch to dark mode",
									className: "h-10 w-10 inline-flex items-center justify-center rounded-xl text-ink-muted hover:text-ink hover:bg-surface-hover transition-colors",
									children: theme === "dark" ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Sun, {
										className: "h-4.5 w-4.5",
										"aria-hidden": "true"
									}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Moon, {
										className: "h-4.5 w-4.5",
										"aria-hidden": "true"
									})
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
									className: "text-xs font-mono text-ink-subtle tabular-nums px-1.5",
									children: ["v", draftState.latestPublishedVersion]
								})]
							})
						]
					}),
					draftState.allowAllMode && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "border-b border-hairline bg-surface-2 px-4 sm:px-6 py-2.5 flex items-center justify-between gap-3 text-xs",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "flex items-center gap-2 text-status-warn font-medium min-w-0",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(ShieldAlert, {
								className: "h-4 w-4 shrink-0",
								"aria-hidden": "true"
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
								className: "truncate",
								children: "Allow All Mode is active"
							})]
						}), admin && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Link, {
							to: "/settings",
							preload: "intent",
							className: "text-ink font-medium underline underline-offset-4 whitespace-nowrap shrink-0",
							children: "Manage"
						})]
					}),
					toast && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						role: "status",
						"aria-live": "polite",
						className: "fixed bottom-20 lg:bottom-6 left-4 right-4 sm:left-auto sm:right-6 z-40 sm:max-w-sm rounded-2xl float-surface px-4 py-3 flex items-center justify-between gap-3 text-xs",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
							className: toast.kind === "error" ? "text-status-err font-medium" : "text-ink font-medium",
							children: toast.message
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
							type: "button",
							onClick: onDismissToast,
							"aria-label": "Dismiss notification",
							className: "h-8 w-8 -mr-1.5 inline-flex items-center justify-center rounded-full text-ink-subtle hover:text-ink hover:bg-surface-hover shrink-0",
							children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(X, {
								className: "h-4 w-4",
								"aria-hidden": "true"
							})
						})]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("main", {
						className: `flex-1 w-full max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8 py-5 lg:py-8 ${hasDraftActions ? "pb-40 lg:pb-12" : "pb-24 lg:pb-12"}`,
						children
					})
				]
			}),
			hasDraftActions && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
				className: "lg:hidden fixed bottom-[70px] inset-x-3 z-30 pointer-events-none",
				children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "pointer-events-auto max-w-md mx-auto rounded-2xl float-surface p-2 flex items-center justify-between gap-2",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "flex items-center gap-1 shrink-0",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
								type: "button",
								disabled: !draftState.canUndo || busyAction !== null,
								onClick: () => void onUndo(),
								"aria-label": "Undo draft change",
								className: "h-11 w-11 inline-flex items-center justify-center rounded-xl bg-surface-2 text-ink disabled:opacity-30 active:scale-95 transition-transform",
								children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Undo2, {
									className: "h-4.5 w-4.5",
									"aria-hidden": "true"
								})
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
								type: "button",
								disabled: !draftState.canRedo || busyAction !== null,
								onClick: () => void onRedo(),
								"aria-label": "Redo draft change",
								className: "h-11 w-11 inline-flex items-center justify-center rounded-xl bg-surface-2 text-ink disabled:opacity-30 active:scale-95 transition-transform",
								children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Redo2, {
									className: "h-4.5 w-4.5",
									"aria-hidden": "true"
								})
							})]
						}),
						draftState.hasUnpublishedChanges && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Link, {
							to: "/preview",
							preload: "intent",
							className: "flex-1 min-w-0 h-11 px-2 text-left rounded-xl hover:bg-surface-hover transition-colors flex flex-col justify-center",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "text-xs font-semibold text-ink truncate",
								children: [draftState.pendingActionCount, " unpublished"]
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
								className: "text-[11px] text-ink-subtle truncate",
								children: "Review diff"
							})]
						}),
						publishAllowed && draftState.hasUnpublishedChanges && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
							type: "button",
							disabled: busyAction !== null,
							onClick: () => void onPublish(),
							className: "h-11 px-4 inline-flex items-center justify-center gap-1.5 rounded-xl bg-brand text-on-brand text-xs font-semibold active:scale-[0.98] disabled:opacity-40 transition-transform whitespace-nowrap shrink-0",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Upload, {
								className: "h-4 w-4",
								"aria-hidden": "true"
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: busyAction === "publish" ? "Publishing…" : "Publish" })]
						})
					]
				})
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("nav", {
				"aria-label": "Mobile navigation",
				className: "lg:hidden fixed bottom-0 inset-x-0 z-30 border-t border-hairline bg-surface/92 backdrop-blur-md pb-safe",
				children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
					className: "grid grid-flow-col auto-cols-fr h-15 max-w-lg mx-auto",
					children: mobileTabs.map((item) => {
						const Icon = item.icon;
						if (item.to === "more") {
							const active = moreRouteActive || moreSheetOpen;
							return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
								type: "button",
								onClick: () => setMoreSheetOpen(true),
								"aria-current": active ? "page" : void 0,
								className: `min-h-[44px] flex flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors active:scale-95 ${active ? "text-brand" : "text-ink-subtle hover:text-ink-muted"}`,
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Icon, {
									className: "h-5 w-5",
									"aria-hidden": "true"
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
									className: "truncate leading-tight",
									children: item.shortLabel
								})]
							}, "more");
						}
						const active = isRouteActive(pathname, item.to);
						return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Link, {
							to: item.to,
							preload: "intent",
							onClick: () => setMoreSheetOpen(false),
							"aria-current": active ? "page" : void 0,
							className: `min-h-[44px] flex flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors active:scale-95 ${active ? "text-brand" : "text-ink-subtle hover:text-ink-muted"}`,
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Icon, {
								className: "h-5 w-5",
								"aria-hidden": "true"
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
								className: "truncate leading-tight",
								children: item.shortLabel
							})]
						}, item.to);
					})
				})
			})
		]
	});
};
// src/routes/_authed.tsx?tsr-split=component
function AuthedLayout() {
	const { account, draftState, theme, toggleTheme, onUndo, onRedo, onPublish, busyAction, toast, dismissToast } = useAppContext();
	if (!account) return null;
	return /* @__PURE__ */ (0, import_jsx_runtime.jsx)(AppShell, {
		account,
		draftState,
		theme,
		onToggleTheme: toggleTheme,
		onUndo,
		onRedo,
		onPublish,
		busyAction,
		toast,
		onDismissToast: dismissToast,
		children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Outlet, {})
	});
}
export { AuthedLayout as component };
