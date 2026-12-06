import { S as __toESM, b as require_jsx_runtime, i as Route, u as useAppContext, x as require_react } from "./index-BJB6IE46.js";
import { t as Search } from "./search-zG06mOsQ.js";
import { a as formatTimestamp } from "./format-Bj2JgWpj.js";
// src/pages/LogsPage.tsx
var import_react = /* @__PURE__ */ __toESM(require_react(), 1);
var import_jsx_runtime = require_jsx_runtime();
var TARGET_FILTERS = [
	{
		value: "ALL",
		label: "All"
	},
	{
		value: "Device",
		label: "Devices"
	},
	{
		value: "Group",
		label: "Groups"
	},
	{
		value: "PublishedConfig",
		label: "Config"
	},
	{
		value: "DraftAction",
		label: "Drafts"
	},
	{
		value: "RouterSettings",
		label: "Settings"
	},
	{
		value: "Account",
		label: "Accounts"
	}
];
var TARGET_LABELS = {
	Device: "Device",
	Group: "Group",
	PublishedConfig: "Config",
	DraftAction: "Draft",
	RouterSettings: "Settings",
	Account: "Account"
};
function summarizeDetails(details) {
	const entries = Object.entries(details).filter(([, val]) => val !== null && val !== void 0 && val !== "");
	if (entries.length === 0) return "—";
	return entries.map(([key, val]) => {
		return `${key}: ${Array.isArray(val) ? val.join(", ") : String(val)}`;
	}).join(" · ");
}
var LogsPage = ({ data, targetType, search, onFilterChange }) => {
	const [searchInput, setSearchInput] = (0, import_react.useState)(search);
	(0, import_react.useEffect)(() => {
		setSearchInput(search);
	}, [search]);
	(0, import_react.useEffect)(() => {
		if (searchInput === search) return;
		const timer = window.setTimeout(() => {
			onFilterChange({
				targetType,
				search: searchInput
			});
		}, 180);
		return () => window.clearTimeout(timer);
	}, [
		searchInput,
		search,
		targetType,
		onFilterChange
	]);
	const { items, total } = data;
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "space-y-5 lg:space-y-6",
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "hidden lg:flex items-baseline justify-between gap-4",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h1", {
					className: "text-2xl font-semibold tracking-tight text-ink",
					children: "Audit Log"
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
					className: "text-xs text-ink-subtle tabular-nums",
					children: [total, " events"]
				})]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "flex flex-col md:flex-row md:items-center justify-between gap-3",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "relative flex-1 md:max-w-sm",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Search, {
						className: "h-4 w-4 text-ink-subtle absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none",
						"aria-hidden": "true"
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
						type: "search",
						value: searchInput,
						onChange: (e) => setSearchInput(e.target.value),
						placeholder: "Search logs…",
						"aria-label": "Filter audit logs",
						className: "w-full h-11 md:h-9 pl-10 pr-3.5 rounded-xl border border-hairline-strong bg-surface text-sm text-ink placeholder:text-ink-subtle focus:border-ink transition-colors"
					})]
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
					className: "flex items-center gap-1.5 overflow-x-auto no-scrollbar -mx-4 px-4 sm:mx-0 sm:px-0",
					children: TARGET_FILTERS.map((filter) => {
						const active = targetType === filter.value;
						return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
							type: "button",
							onClick: () => onFilterChange({
								targetType: filter.value,
								search: searchInput
							}),
							className: `h-10 md:h-8 px-3 rounded-xl border text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${active ? "border-accent bg-accent text-on-accent" : "border-hairline bg-surface text-ink-muted hover:text-ink hover:bg-surface-hover"}`,
							children: filter.value === "ALL" ? `All (${total})` : filter.label
						}, filter.value);
					})
				})]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("section", {
				className: "rounded-2xl card-surface overflow-hidden",
				children: items.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
					className: "p-8 text-center text-xs text-ink-muted",
					children: "No matching events."
				}) : /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
					className: "hidden md:block overflow-x-auto",
					children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("table", {
						className: "w-full text-left border-collapse text-xs",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("thead", { children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("tr", {
							className: "border-b border-hairline bg-surface-2/60 text-ink-muted",
							children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
									className: "py-3 px-4 font-medium",
									children: "Time"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
									className: "py-3 px-4 font-medium",
									children: "User"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
									className: "py-3 px-4 font-medium",
									children: "Action"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
									className: "py-3 px-4 font-medium",
									children: "Type"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
									className: "py-3 px-4 font-medium",
									children: "Details"
								})
							]
						}) }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("tbody", {
							className: "divide-y divide-hairline",
							children: items.map((entry) => {
								const displayActor = entry.actorName ?? entry.actorLabel ?? "Deleted account";
								const isDeletedActor = entry.actorId === null;
								return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("tr", {
									className: "hover:bg-surface-2/40",
									children: [
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
											className: "py-3 px-4 font-mono text-ink-subtle tabular-nums whitespace-nowrap",
											children: formatTimestamp(entry.createdAt)
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("td", {
											className: "py-3 px-4 whitespace-nowrap",
											children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
												className: "font-medium text-ink",
												children: displayActor
											}), entry.actorEmail ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
												className: "text-[11px] font-mono text-ink-subtle",
												children: entry.actorEmail
											}) : isDeletedActor ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
												className: "text-[11px] text-ink-subtle",
												children: "Deleted account"
											}) : null]
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
											className: "py-3 px-4 font-mono font-medium text-ink whitespace-nowrap",
											children: entry.action
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
											className: "py-3 px-4 text-ink-muted whitespace-nowrap",
											children: TARGET_LABELS[entry.targetType] ?? entry.targetType
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
											className: "py-3 px-4 text-ink-muted max-w-md truncate",
											children: summarizeDetails(entry.details)
										})
									]
								}, entry.id);
							})
						})]
					})
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
					className: "md:hidden divide-y divide-hairline",
					children: items.map((entry) => {
						const detailText = summarizeDetails(entry.details);
						const displayActor = entry.actorName ?? entry.actorLabel ?? "Deleted account";
						return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "p-4 space-y-1.5",
							children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "flex items-start justify-between gap-2",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
										className: "font-mono text-xs font-semibold text-ink break-all",
										children: entry.action
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
										className: "text-[11px] font-mono text-ink-subtle tabular-nums whitespace-nowrap shrink-0",
										children: formatTimestamp(entry.createdAt)
									})]
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "text-xs text-ink-muted",
									children: [
										displayActor,
										entry.actorId === null ? " (deleted)" : "",
										" ·",
										" ",
										TARGET_LABELS[entry.targetType] ?? entry.targetType
									]
								}),
								detailText !== "—" && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
									className: "text-xs text-ink-subtle break-words",
									children: detailText
								})
							]
						}, entry.id);
					})
				})] })
			})
		]
	});
};
// src/routes/_authed/logs.tsx?tsr-split=component
function LogsRouteComponent() {
	const data = Route.useLoaderData();
	const search = Route.useSearch();
	const navigate = Route.useNavigate();
	const { notify } = useAppContext();
	return /* @__PURE__ */ (0, import_jsx_runtime.jsx)(LogsPage, {
		data,
		targetType: search.targetType ?? "ALL",
		search: search.search ?? "",
		onFilterChange: (next) => {
			navigate({
				search: {
					targetType: next.targetType && next.targetType !== "ALL" ? next.targetType : void 0,
					search: next.search?.trim() ? next.search : void 0
				},
				replace: true
			});
		},
		onNotify: notify
	});
}
export { LogsRouteComponent as component };
