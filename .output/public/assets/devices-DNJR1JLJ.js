import { A as require_jsx_runtime, C as CACHE_KEYS, M as __toESM, S as api, _ as formatDuplicateResult, a as Route, h as canManageGroup, j as require_react, s as useAppContext, v as isAdmin, w as getClientCacheAnyAge, x as ApiError } from "./index-DLXW5cPK.js";
import { t as ChevronDown } from "./chevron-down-Cj4tS1_-.js";
import { t as Clock } from "./clock-CiInGJnG.js";
import { t as createLucideIcon } from "./createLucideIcon-RgtGtFFP.js";
import { n as Plus, r as Pencil, t as Trash2 } from "./trash-2-BDqVaotU.js";
import { t as Search } from "./search-Dl4U_iKp.js";
import { t as X } from "./x-BVUHME0k.js";
import { t as ToggleSwitch } from "./ToggleSwitch-BJ_7ChXr.js";
import { t as Check } from "./check-NgrQabOR.js";
import { i as formatScheduleSummary } from "./format-Bj2JgWpj.js";
/**
* @license lucide-react v0.511.0 - ISC
*
* This source code is licensed under the ISC license.
* See the LICENSE file in the root directory of this source tree.
*/
var ClipboardPaste = createLucideIcon("clipboard-paste", [
	["path", {
		d: "M11 14h10",
		key: "1w8e9d"
	}],
	["path", {
		d: "M16 4h2a2 2 0 0 1 2 2v1.344",
		key: "1e62lh"
	}],
	["path", {
		d: "m17 18 4-4-4-4",
		key: "z2g111"
	}],
	["path", {
		d: "M8 4H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 1.793-1.113",
		key: "bjbb7m"
	}],
	["rect", {
		x: "8",
		y: "2",
		width: "8",
		height: "4",
		rx: "1",
		key: "ublpy"
	}]
]);
/**
* @license lucide-react v0.511.0 - ISC
*
* This source code is licensed under the ISC license.
* See the LICENSE file in the root directory of this source tree.
*/
var FileUp = createLucideIcon("file-up", [
	["path", {
		d: "M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z",
		key: "1rqfz7"
	}],
	["path", {
		d: "M14 2v4a2 2 0 0 0 2 2h4",
		key: "tnqrlb"
	}],
	["path", {
		d: "M12 12v6",
		key: "3ahymv"
	}],
	["path", {
		d: "m15 15-3-3-3 3",
		key: "15xj92"
	}]
]);
/**
* @license lucide-react v0.511.0 - ISC
*
* This source code is licensed under the ISC license.
* See the LICENSE file in the root directory of this source tree.
*/
var FolderPlus = createLucideIcon("folder-plus", [
	["path", {
		d: "M12 10v6",
		key: "1bos4e"
	}],
	["path", {
		d: "M9 13h6",
		key: "1uhe8q"
	}],
	["path", {
		d: "M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z",
		key: "1kt360"
	}]
]);
/**
* @license lucide-react v0.511.0 - ISC
*
* This source code is licensed under the ISC license.
* See the LICENSE file in the root directory of this source tree.
*/
var SlidersHorizontal = createLucideIcon("sliders-horizontal", [
	["line", {
		x1: "21",
		x2: "14",
		y1: "4",
		y2: "4",
		key: "obuewd"
	}],
	["line", {
		x1: "10",
		x2: "3",
		y1: "4",
		y2: "4",
		key: "1q6298"
	}],
	["line", {
		x1: "21",
		x2: "12",
		y1: "12",
		y2: "12",
		key: "1iu8h1"
	}],
	["line", {
		x1: "8",
		x2: "3",
		y1: "12",
		y2: "12",
		key: "ntss68"
	}],
	["line", {
		x1: "21",
		x2: "16",
		y1: "20",
		y2: "20",
		key: "14d8ph"
	}],
	["line", {
		x1: "12",
		x2: "3",
		y1: "20",
		y2: "20",
		key: "m0wm8r"
	}],
	["line", {
		x1: "14",
		x2: "14",
		y1: "2",
		y2: "6",
		key: "14e1ph"
	}],
	["line", {
		x1: "8",
		x2: "8",
		y1: "10",
		y2: "14",
		key: "1i6ji0"
	}],
	["line", {
		x1: "16",
		x2: "16",
		y1: "18",
		y2: "22",
		key: "1lctlv"
	}]
]);
// src/components/BulkImportModal.tsx
var import_react = /* @__PURE__ */ __toESM(require_react(), 1);
var import_jsx_runtime = require_jsx_runtime();
var SAMPLE_LINES = `AA:BB:CC:DD:EE:01 Living Room TV
AA-BB-CC-DD-EE-02 Office Printer`;
var BulkImportModal = ({ open, groups, account, defaultGroupId = null, onClose, onImported }) => {
	const admin = isAdmin(account);
	const manageableGroups = groups.filter((g) => canManageGroup(account, g.id));
	const [text, setText] = (0, import_react.useState)("");
	const [groupId, setGroupId] = (0, import_react.useState)("");
	const [enabled, setEnabled] = (0, import_react.useState)(true);
	const [report, setReport] = (0, import_react.useState)(null);
	const [loading, setLoading] = (0, import_react.useState)(false);
	const [error, setError] = (0, import_react.useState)(null);
	(0, import_react.useEffect)(() => {
		if (!open) return;
		setText("");
		setReport(null);
		setError(null);
		const initialGroup = defaultGroupId && defaultGroupId !== "ALL" && defaultGroupId !== "UNGROUPED" ? defaultGroupId : manageableGroups[0]?.id ?? "";
		setGroupId(initialGroup);
		setEnabled(true);
	}, [open, defaultGroupId]);
	if (!open) return null;
	const validCount = report ? report.filter((r) => r.status === "valid").length : 0;
	const handleValidate = async () => {
		setError(null);
		if (!text.trim()) {
			setError("Enter at least one MAC and name.");
			return;
		}
		setLoading(true);
		try {
			const res = await api.bulkImportDevices({
				text,
				groupId: groupId || null,
				enabled,
				dryRun: true
			});
			setReport(res.report);
		} catch (err) {
			setError(err instanceof ApiError ? err.message : "Validation failed");
		} finally {
			setLoading(false);
		}
	};
	const handleCommit = async () => {
		setError(null);
		setLoading(true);
		try {
			const res = await api.bulkImportDevices({
				text,
				groupId: groupId || null,
				enabled,
				dryRun: false
			});
			setReport(res.report);
			if (res.importedCount > 0) {
				await onImported(`Imported ${res.importedCount} device${res.importedCount === 1 ? "" : "s"}${res.skippedCount > 0 ? ` (${res.skippedCount} skipped)` : ""}`);
				onClose();
			} else setError("No valid unique devices to import.");
		} catch (err) {
			setError(err instanceof ApiError ? err.message : "Import failed");
		} finally {
			setLoading(false);
		}
	};
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4",
		children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
			className: "fixed inset-0 bg-black/55 backdrop-blur-[2px]",
			onClick: onClose,
			"aria-hidden": "true"
		}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
			role: "dialog",
			"aria-modal": "true",
			"aria-labelledby": "bulk-import-title",
			className: "relative z-10 w-full sm:max-w-xl max-h-[92vh] flex flex-col rounded-t-3xl sm:rounded-2xl float-surface overflow-hidden",
			children: [
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
					className: "w-10 h-1 rounded-full bg-hairline-strong mx-auto mt-2.5 sm:hidden",
					"aria-hidden": "true"
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "px-5 py-3.5 sm:py-4 border-b border-hairline flex items-center justify-between gap-4 shrink-0",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", {
						id: "bulk-import-title",
						className: "text-base font-semibold text-ink",
						children: "Bulk Import"
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
						type: "button",
						onClick: onClose,
						"aria-label": "Close bulk import modal",
						className: "h-10 w-10 sm:h-8 sm:w-8 -mr-1.5 inline-flex items-center justify-center rounded-full text-ink-muted hover:text-ink hover:bg-surface-hover transition-colors",
						children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(X, {
							className: "h-4.5 w-4.5",
							"aria-hidden": "true"
						})
					})]
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "p-5 space-y-4 overflow-y-auto flex-1",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "grid grid-cols-1 sm:grid-cols-2 gap-3.5",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "space-y-1.5",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("label", {
									htmlFor: "bulk-group-select",
									className: "block text-xs font-medium text-ink-muted",
									children: "Group"
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("select", {
									id: "bulk-group-select",
									value: groupId,
									onChange: (e) => setGroupId(e.target.value),
									className: "w-full h-11 sm:h-10 rounded-xl border border-hairline-strong bg-canvas px-3 text-sm text-ink",
									children: [admin && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
										value: "",
										children: "Ungrouped"
									}), manageableGroups.map((g) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
										value: g.id,
										children: g.name
									}, g.id))]
								})]
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "flex items-center justify-between sm:justify-end gap-3 px-3.5 py-2.5 sm:py-0 sm:pt-5 rounded-xl bg-surface-2/60 sm:bg-transparent",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
									className: "text-xs font-medium text-ink-muted",
									children: "Allow internet"
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(ToggleSwitch, {
									checked: enabled,
									onChange: setEnabled,
									label: "Allow imported devices",
									size: "sm"
								})]
							})]
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "space-y-1.5",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "flex items-center justify-between",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("label", {
									htmlFor: "bulk-textarea",
									className: "text-xs font-medium text-ink-muted",
									children: "MAC & Name (one per line)"
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
									type: "button",
									onClick: () => {
										setText(SAMPLE_LINES);
										setReport(null);
									},
									className: "text-xs font-medium text-brand hover:underline",
									children: "Sample"
								})]
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("textarea", {
								id: "bulk-textarea",
								rows: 5,
								value: text,
								onChange: (e) => {
									setText(e.target.value);
									setReport(null);
								},
								placeholder: "80:30:49:63:BE:27 Living_Room_TV\n4C:E0:DB:FE:7F:67 Office_Laptop",
								spellCheck: false,
								className: "w-full rounded-xl border border-hairline-strong bg-canvas p-3 font-mono text-xs text-ink placeholder:text-ink-subtle leading-relaxed focus:border-brand"
							})]
						}),
						error && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
							role: "alert",
							className: "rounded-xl border border-status-err/30 bg-status-err/5 px-3.5 py-2.5 text-xs text-status-err",
							children: error
						}),
						report && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "space-y-2",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "flex items-center justify-between text-xs",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
									className: "font-semibold text-ink",
									children: "Results"
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
									className: "text-ink-muted tabular-nums",
									children: [
										validCount,
										" ready · ",
										report.length - validCount,
										" skipped"
									]
								})]
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
								className: "border border-hairline rounded-xl overflow-hidden divide-y divide-hairline",
								children: report.map((row) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "px-3.5 py-2.5 bg-canvas flex items-center justify-between gap-3 text-xs",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "min-w-0",
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
											className: "font-mono font-medium text-ink truncate",
											children: row.name || "—"
										}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
											className: "font-mono text-[11px] text-ink-subtle tabular-nums",
											children: row.mac ?? `Line ${row.lineNumber}`
										})]
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
										className: `shrink-0 font-medium ${row.status === "valid" ? "text-status-ok" : "text-status-err"}`,
										children: row.status === "valid" ? "Ready" : row.reason
									})]
								}, row.lineNumber))
							})]
						})
					]
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "px-5 py-3.5 pb-safe-sheet sm:pb-3.5 border-t border-hairline grid grid-cols-2 sm:flex sm:items-center sm:justify-end gap-2.5 shrink-0",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
							type: "button",
							onClick: onClose,
							className: "hidden sm:inline-flex h-10 px-4 items-center justify-center rounded-xl border border-hairline-strong bg-canvas text-xs font-medium text-ink hover:bg-surface-hover whitespace-nowrap",
							children: "Cancel"
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
							type: "button",
							disabled: loading || !text.trim(),
							onClick: () => void handleValidate(),
							className: "h-12 sm:h-10 px-4 rounded-xl border border-hairline-strong bg-surface-2 text-sm sm:text-xs font-medium text-ink hover:bg-surface-hover disabled:opacity-35 whitespace-nowrap",
							children: loading ? "Checking…" : "Check"
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
							type: "button",
							disabled: loading || !report || validCount === 0,
							onClick: () => void handleCommit(),
							className: "h-12 sm:h-10 px-5 rounded-xl bg-brand text-on-brand text-sm sm:text-xs font-semibold hover:bg-brand-hover disabled:opacity-35 disabled:cursor-not-allowed whitespace-nowrap",
							children: ["Import", validCount > 0 ? ` (${validCount})` : ""]
						})
					]
				})
			]
		})]
	});
};
// src/lib/validators.ts
var ALL_WEEKDAYS = [
	"Mon",
	"Tue",
	"Wed",
	"Thu",
	"Fri",
	"Sat",
	"Sun"
];
var MAC_HEX_ONLY_RE = /^[0-9A-Fa-f]{12}$/;
var MAC_SEP_RE = /^([0-9A-Fa-f]{2}[:\-]){5}[0-9A-Fa-f]{2}$/;
/**
* Normalizes a MAC address from AA:BB:CC:DD:EE:FF, AA-BB-CC-DD-EE-FF, or AABBCCDDEEFF
* into canonical uppercase AA:BB:CC:DD:EE:FF format. Returns null if invalid.
*/
function normalizeMac(input) {
	const trimmed = input.trim();
	if (!trimmed) return null;
	if (MAC_SEP_RE.test(trimmed)) return trimmed.replace(/-/g, ":").toUpperCase();
	if (MAC_HEX_ONLY_RE.test(trimmed)) return trimmed.toUpperCase().match(/.{1,2}/g).join(":");
	return null;
}
/**
* Splits a normalized or partial MAC string into 6 two-character uppercase hex octets.
*/
function macToOctets(mac) {
	if (!mac) return [
		"",
		"",
		"",
		"",
		"",
		""
	];
	const normalized = normalizeMac(mac);
	if (normalized) return normalized.split(":");
	const hex = mac.replace(/[^0-9A-Fa-f]/g, "").toUpperCase().slice(0, 12);
	const octets = [];
	for (let i = 0; i < 6; i++) octets.push(hex.slice(i * 2, i * 2 + 2));
	return octets;
}
/**
* Sanitizes a device name for /etc/ethers compatibility:
* spaces -> '_', removes characters outside [A-Za-z0-9_-], collapses repeated underscores.
*/
function sanitizeEthersName(input) {
	const trimmed = input.trim();
	if (!trimmed) return "";
	return trimmed.replace(/\s+/g, "_").replace(/[^A-Za-z0-9_-]/g, "").replace(/_+/g, "_").replace(/^[_-]+|[_-]+$/g, "").slice(0, 64);
}
/**
* Parses an ethers-style paste line ("<MAC> <Name>" or "<Name> <MAC>")
* or a standalone MAC address in colon, hyphen, or plain 12-hex format.
*/
function parseSmartPaste(input) {
	const firstLine = input.split(/\r?\n/).map((line) => line.trim()).find((line) => line.length > 0 && !line.startsWith("#"));
	if (!firstLine) return {
		mac: null,
		octets: [
			"",
			"",
			"",
			"",
			"",
			""
		],
		name: null
	};
	const directMac = normalizeMac(firstLine);
	if (directMac) return {
		mac: directMac,
		octets: directMac.split(":"),
		name: null
	};
	const tokens = firstLine.split(/[\s,]+/).filter(Boolean);
	for (let i = 0; i < tokens.length; i++) {
		const candidateMac = normalizeMac(tokens[i]);
		if (candidateMac) {
			const sanitized = sanitizeEthersName(tokens.filter((_, idx) => idx !== i).join(" "));
			return {
				mac: candidateMac,
				octets: candidateMac.split(":"),
				name: sanitized || null
			};
		}
	}
	return {
		mac: null,
		octets: [
			"",
			"",
			"",
			"",
			"",
			""
		],
		name: null
	};
}
// src/components/MacSegmentInput.tsx
var MacSegmentInput = import_react.forwardRef(({ octets, onChange, onSmartPasteName, onSmartPaste, disabled = false }, ref) => {
	const inputRefs = (0, import_react.useRef)([
		null,
		null,
		null,
		null,
		null,
		null
	]);
	(0, import_react.useImperativeHandle)(ref, () => ({ focusFirst: () => {
		inputRefs.current[0]?.focus();
		inputRefs.current[0]?.select();
	} }));
	const handleBoxChange = (index, raw) => {
		const cleaned = raw.replace(/[^0-9A-Fa-f]/g, "").toUpperCase();
		if (cleaned.length > 2) {
			const next = [...octets];
			let cursor = index;
			for (let i = 0; i < cleaned.length && cursor < 6; i += 2) {
				next[cursor] = cleaned.slice(i, i + 2);
				cursor++;
			}
			onChange(next);
			const focusIdx = Math.min(cursor, 5);
			inputRefs.current[focusIdx]?.focus();
			return;
		}
		const next = [...octets];
		next[index] = cleaned.slice(0, 2);
		onChange(next);
		if (cleaned.length === 2 && index < 5) {
			inputRefs.current[index + 1]?.focus();
			inputRefs.current[index + 1]?.select();
		}
	};
	const handleKeyDown = (index, e) => {
		if (e.key === "Backspace" && octets[index] === "" && index > 0) {
			e.preventDefault();
			inputRefs.current[index - 1]?.focus();
		} else if (e.key === "ArrowLeft" && index > 0) {
			if (e.currentTarget.selectionStart === 0) {
				e.preventDefault();
				inputRefs.current[index - 1]?.focus();
			}
		} else if (e.key === "ArrowRight" && index < 5) {
			const input = e.currentTarget;
			if (input.selectionStart === input.value.length) {
				e.preventDefault();
				inputRefs.current[index + 1]?.focus();
			}
		} else if (e.key === ":" || e.key === "-") {
			e.preventDefault();
			if (index < 5) inputRefs.current[index + 1]?.focus();
		}
	};
	const handlePaste = (e) => {
		const text = e.clipboardData.getData("text");
		if (!text) return;
		const parsed = parseSmartPaste(text);
		if (parsed.mac) {
			e.preventDefault();
			onChange(parsed.octets);
			if (onSmartPaste) onSmartPaste(parsed);
			else if (parsed.name && onSmartPasteName) onSmartPasteName(parsed.name);
			inputRefs.current[5]?.focus();
		}
	};
	return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
		className: "flex items-center gap-1 sm:gap-1.5",
		role: "group",
		"aria-label": "MAC address segments",
		children: octets.map((val, idx) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_react.Fragment, { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
			ref: (el) => {
				inputRefs.current[idx] = el;
			},
			type: "text",
			inputMode: "text",
			autoComplete: "off",
			autoCapitalize: "characters",
			spellCheck: false,
			maxLength: 2,
			disabled,
			"aria-label": `MAC octet ${idx + 1}`,
			placeholder: "00",
			value: val,
			onChange: (e) => handleBoxChange(idx, e.target.value),
			onKeyDown: (e) => handleKeyDown(idx, e),
			onPaste: handlePaste,
			className: "w-full min-w-0 h-12 sm:h-11 rounded-xl border border-hairline-strong bg-canvas px-1 text-center font-mono text-sm font-semibold uppercase tracking-wider text-ink placeholder:text-ink-subtle/35 focus:border-brand focus:outline-none! focus-visible:outline-none! transition-colors tabular-nums"
		}), idx < 5 && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
			"aria-hidden": "true",
			className: "font-mono text-sm text-ink-subtle select-none shrink-0",
			children: ":"
		})] }, idx))
	});
});
MacSegmentInput.displayName = "MacSegmentInput";
// src/components/DeviceModal.tsx
var DeviceModal = ({ open, device, groups, existingDevices, account, defaultGroupId = null, onClose, onSaved }) => {
	const admin = isAdmin(account);
	const manageableGroups = groups.filter((g) => canManageGroup(account, g.id));
	const [octets, setOctets] = (0, import_react.useState)([
		"",
		"",
		"",
		"",
		"",
		""
	]);
	const [rawName, setRawName] = (0, import_react.useState)("");
	const [groupId, setGroupId] = (0, import_react.useState)("");
	const [enabled, setEnabled] = (0, import_react.useState)(true);
	const [pasteFeedback, setPasteFeedback] = (0, import_react.useState)(null);
	const macInputRef = (0, import_react.useRef)(null);
	const [dupStatus, setDupStatus] = (0, import_react.useState)(null);
	const [checkingDup, setCheckingDup] = (0, import_react.useState)(false);
	const [submitting, setSubmitting] = (0, import_react.useState)(false);
	const [error, setError] = (0, import_react.useState)(null);
	(0, import_react.useEffect)(() => {
		if (!open) return;
		if (device) {
			setOctets(macToOctets(device.mac));
			setRawName(device.name);
			setGroupId(device.groupId ?? "");
			setEnabled(device.enabled);
		} else {
			setOctets([
				"",
				"",
				"",
				"",
				"",
				""
			]);
			setRawName("");
			const initialGroup = defaultGroupId && defaultGroupId !== "ALL" && defaultGroupId !== "UNGROUPED" ? defaultGroupId : manageableGroups[0]?.id ?? "";
			setGroupId(initialGroup);
			setEnabled(true);
		}
		setPasteFeedback(null);
		setDupStatus(null);
		setError(null);
		if (!device) {
			const timer = window.setTimeout(() => {
				macInputRef.current?.focusFirst();
			}, 30);
			return () => window.clearTimeout(timer);
		}
	}, [
		open,
		device,
		defaultGroupId
	]);
	const combinedMac = octets.every((o) => /^[0-9A-Fa-f]{2}$/.test(o)) ? normalizeMac(octets.join(":")) : null;
	const sanitizedName = sanitizeEthersName(rawName);
	(0, import_react.useEffect)(() => {
		if (!open) return;
		if (!combinedMac && !sanitizedName) {
			setDupStatus(null);
			setCheckingDup(false);
			return;
		}
		const localDevices = existingDevices ?? getClientCacheAnyAge(CACHE_KEYS.devices)?.devices;
		if (localDevices) {
			const macMatch = combinedMac ? localDevices.find((d) => d.mac === combinedMac && d.id !== device?.id) ?? null : null;
			const nameMatch = sanitizedName ? localDevices.find((d) => d.name.toLowerCase() === sanitizedName.toLowerCase() && d.id !== device?.id) ?? null : null;
			const localMacResult = formatDuplicateResult(account, macMatch ? {
				id: macMatch.id,
				name: macMatch.name,
				groupId: macMatch.groupId,
				groupName: macMatch.groupName ?? null
			} : null, "MAC available");
			const localNameResult = formatDuplicateResult(account, nameMatch ? {
				id: nameMatch.id,
				name: nameMatch.name,
				groupId: nameMatch.groupId,
				groupName: nameMatch.groupName ?? null
			} : null, "Name available");
			const macResolvedLocally = admin || !combinedMac || localMacResult.exists;
			const nameResolvedLocally = admin || !sanitizedName || localNameResult.exists;
			if (macResolvedLocally && nameResolvedLocally) {
				setDupStatus({
					mac: localMacResult,
					name: localNameResult
				});
				setCheckingDup(false);
				return;
			}
		}
		let cancelled = false;
		setCheckingDup(true);
		const timer = window.setTimeout(async () => {
			try {
				const res = await api.checkDuplicate({
					mac: combinedMac ?? void 0,
					name: sanitizedName || void 0,
					excludeId: device?.id
				});
				if (!cancelled) setDupStatus(res);
			} catch {} finally {
				if (!cancelled) setCheckingDup(false);
			}
		}, 220);
		return () => {
			cancelled = true;
			window.clearTimeout(timer);
		};
	}, [
		open,
		combinedMac,
		sanitizedName,
		device?.id,
		existingDevices,
		account,
		admin
	]);
	(0, import_react.useEffect)(() => {
		if (!open) return;
		const handleWindowPaste = (e) => {
			if (e.defaultPrevented) return;
			const text = e.clipboardData?.getData("text");
			if (!text) return;
			const parsed = parseSmartPaste(text);
			if (!parsed.mac) return;
			e.preventDefault();
			setOctets(parsed.octets);
			if (parsed.name) {
				setRawName(parsed.name);
				setPasteFeedback(`Filled ${parsed.name}`);
			} else setPasteFeedback(`Filled ${parsed.mac}`);
		};
		window.addEventListener("paste", handleWindowPaste);
		return () => window.removeEventListener("paste", handleWindowPaste);
	}, [open]);
	if (!open) return null;
	const applyPasteText = (text) => {
		const parsed = parseSmartPaste(text);
		if (!parsed.mac) {
			setPasteFeedback("No valid MAC found in clipboard");
			return;
		}
		setOctets(parsed.octets);
		if (parsed.name) {
			setRawName(parsed.name);
			setPasteFeedback(`Filled ${parsed.name}`);
		} else setPasteFeedback(`Filled ${parsed.mac}`);
	};
	const handlePasteButton = async () => {
		setPasteFeedback(null);
		const ua = typeof navigator !== "undefined" ? navigator.userAgent : "";
		const isApple = typeof navigator !== "undefined" && /Mac|iPhone|iPad/i.test(navigator.platform || ua);
		const isSafari = /Safari/i.test(ua) && !/Chrome|Chromium|Edg|OPR|Android/i.test(ua);
		const isInIframe = typeof window !== "undefined" && window.self !== window.top;
		if (!(isSafari && isInIframe) && navigator.clipboard && navigator.clipboard.readText) try {
			const clip = await navigator.clipboard.readText();
			if (clip && clip.trim()) {
				applyPasteText(clip);
				return;
			}
		} catch {}
		macInputRef.current?.focusFirst();
		const isTouchDevice = /iPhone|iPad|iPod|Android/i.test(ua);
		setPasteFeedback(isTouchDevice ? "Tap box & choose Paste" : `Press ${isApple ? "⌘V" : "Ctrl+V"} to paste`);
	};
	const macDuplicate = Boolean(combinedMac && dupStatus?.mac.exists);
	const nameDuplicate = Boolean(sanitizedName && dupStatus?.name.exists);
	const canSubmit = Boolean(combinedMac) && Boolean(sanitizedName) && !macDuplicate && !nameDuplicate && !checkingDup && !submitting && (admin || groupId !== "");
	const handleSubmit = async (e) => {
		e.preventDefault();
		setError(null);
		if (!combinedMac) {
			setError("Enter a valid MAC address.");
			return;
		}
		if (!sanitizedName) {
			setError("Enter a device name.");
			return;
		}
		setSubmitting(true);
		try {
			if (device) {
				await api.updateDevice(device.id, {
					mac: combinedMac,
					name: sanitizedName,
					groupId: groupId || null,
					enabled
				});
				await onSaved(`Updated ${sanitizedName}`);
			} else {
				await api.createDevice({
					mac: combinedMac,
					name: sanitizedName,
					groupId: groupId || null,
					enabled
				});
				await onSaved(`Added ${sanitizedName}`);
			}
			onClose();
		} catch (err) {
			setError(err instanceof ApiError ? err.message : "Failed to save device");
		} finally {
			setSubmitting(false);
		}
	};
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4",
		children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
			className: "fixed inset-0 bg-black/55 backdrop-blur-[2px]",
			onClick: onClose,
			"aria-hidden": "true"
		}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
			role: "dialog",
			"aria-modal": "true",
			"aria-labelledby": "device-modal-title",
			className: "relative z-10 w-full sm:max-w-md max-h-[92vh] flex flex-col rounded-t-3xl sm:rounded-2xl float-surface overflow-hidden",
			children: [
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
					className: "w-10 h-1 rounded-full bg-hairline-strong mx-auto mt-2.5 sm:hidden",
					"aria-hidden": "true"
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "px-5 py-3.5 sm:py-4 border-b border-hairline flex items-center justify-between gap-4 shrink-0",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", {
						id: "device-modal-title",
						className: "text-base font-semibold text-ink",
						children: device ? "Edit Device" : "Add Device"
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
						type: "button",
						onClick: onClose,
						"aria-label": "Close modal",
						className: "h-10 w-10 sm:h-8 sm:w-8 -mr-1.5 inline-flex items-center justify-center rounded-full text-ink-muted hover:text-ink hover:bg-surface-hover transition-colors",
						children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(X, {
							className: "h-4.5 w-4.5",
							"aria-hidden": "true"
						})
					})]
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("form", {
					onSubmit: handleSubmit,
					className: "p-5 pb-safe-sheet sm:pb-5 space-y-5 overflow-y-auto",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "space-y-2",
							children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "flex items-center justify-between gap-2",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("label", {
										className: "text-xs font-medium text-ink-muted",
										children: "MAC Address"
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
										type: "button",
										onClick: () => void handlePasteButton(),
										className: "h-8 px-2.5 inline-flex items-center gap-1.5 text-xs font-medium text-brand hover:bg-brand-soft rounded-lg transition-colors whitespace-nowrap",
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(ClipboardPaste, {
											className: "h-3.5 w-3.5",
											"aria-hidden": "true"
										}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Paste" })]
									})]
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)(MacSegmentInput, {
									ref: macInputRef,
									octets,
									onChange: setOctets,
									onSmartPaste: (parsed) => {
										if (parsed.name) {
											setRawName(parsed.name);
											setPasteFeedback(`Filled ${parsed.name}`);
										} else if (parsed.mac) setPasteFeedback(`Filled ${parsed.mac}`);
									}
								}),
								(combinedMac || pasteFeedback) && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "min-h-4 flex items-center justify-between gap-2 text-xs",
									children: [combinedMac ? dupStatus?.mac ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
										"data-testid": "mac-duplicate-status",
										className: dupStatus.mac.exists ? "text-status-err font-medium" : "text-status-ok inline-flex items-center gap-1",
										children: [!dupStatus.mac.exists && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Check, {
											className: "h-3.5 w-3.5",
											"aria-hidden": "true"
										}), dupStatus.mac.message]
									}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
										className: "text-ink-subtle",
										children: "Checking…"
									}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {}), pasteFeedback && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
										className: "text-ink-muted truncate",
										children: pasteFeedback
									})]
								})
							]
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "space-y-1.5",
							children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("label", {
									htmlFor: "device-name-input",
									className: "block text-xs font-medium text-ink-muted",
									children: "Name"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
									id: "device-name-input",
									type: "text",
									value: rawName,
									onChange: (e) => setRawName(e.target.value),
									placeholder: "Living Room TV",
									autoComplete: "off",
									className: "w-full h-12 sm:h-10 rounded-xl border border-hairline-strong bg-canvas px-3.5 text-sm text-ink placeholder:text-ink-subtle focus:border-brand transition-colors"
								}),
								(sanitizedName || rawName.trim() && sanitizedName && rawName.trim() !== sanitizedName) && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "min-h-4 flex flex-wrap items-center justify-between gap-2 text-xs",
									children: [sanitizedName ? dupStatus?.name ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
										"data-testid": "name-duplicate-status",
										className: dupStatus.name.exists ? "text-status-err font-medium" : "text-status-ok inline-flex items-center gap-1",
										children: [!dupStatus.name.exists && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Check, {
											className: "h-3.5 w-3.5",
											"aria-hidden": "true"
										}), dupStatus.name.message]
									}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
										className: "text-ink-subtle",
										children: "Checking…"
									}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {}), rawName.trim() && sanitizedName && rawName.trim() !== sanitizedName && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
										className: "font-mono text-ink-subtle",
										children: sanitizedName
									})]
								})
							]
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "space-y-1.5",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("label", {
								htmlFor: "device-group-select",
								className: "block text-xs font-medium text-ink-muted",
								children: "Group"
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("select", {
								id: "device-group-select",
								value: groupId,
								onChange: (e) => setGroupId(e.target.value),
								className: "w-full h-12 sm:h-10 rounded-xl border border-hairline-strong bg-canvas px-3.5 text-sm text-ink focus:border-brand transition-colors",
								children: [admin && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
									value: "",
									children: "Ungrouped"
								}), manageableGroups.map((g) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
									value: g.id,
									children: g.name
								}, g.id))]
							})]
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "flex items-center justify-between gap-4 py-3.5 px-4 rounded-2xl bg-surface-2/70",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
								className: "text-sm font-medium text-ink",
								children: "Internet Access"
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
								className: "text-xs text-ink-subtle mt-0.5",
								children: enabled ? "Allowed" : "Blocked"
							})] }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(ToggleSwitch, {
								checked: enabled,
								onChange: setEnabled,
								label: "Allow internet access for device"
							})]
						}),
						error && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
							role: "alert",
							className: "rounded-xl border border-status-err/30 bg-status-err/5 px-3.5 py-2.5 text-xs text-status-err",
							children: error
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "grid grid-cols-2 sm:flex sm:items-center sm:justify-end gap-2.5 pt-1",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
								type: "button",
								onClick: onClose,
								className: "h-12 sm:h-10 px-4 rounded-xl border border-hairline-strong bg-canvas text-sm sm:text-xs font-medium text-ink hover:bg-surface-hover transition-colors whitespace-nowrap",
								children: "Cancel"
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
								type: "submit",
								disabled: !canSubmit,
								className: "h-12 sm:h-10 px-5 rounded-xl bg-brand text-on-brand text-sm sm:text-xs font-semibold hover:bg-brand-hover disabled:opacity-35 disabled:cursor-not-allowed transition-colors whitespace-nowrap",
								children: submitting ? "Saving…" : device ? "Save" : "Add Device"
							})]
						})
					]
				})
			]
		})]
	});
};
// src/components/GroupModal.tsx
var GroupModal = ({ open, group, canDelete, onClose, onSaved }) => {
	const [name, setName] = (0, import_react.useState)("");
	const [description, setDescription] = (0, import_react.useState)("");
	const [enabled, setEnabled] = (0, import_react.useState)(true);
	const [startDate, setStartDate] = (0, import_react.useState)("");
	const [stopDate, setStopDate] = (0, import_react.useState)("");
	const [startTime, setStartTime] = (0, import_react.useState)("");
	const [stopTime, setStopTime] = (0, import_react.useState)("");
	const [weekdays, setWeekdays] = (0, import_react.useState)([]);
	const [submitting, setSubmitting] = (0, import_react.useState)(false);
	const [confirmDelete, setConfirmDelete] = (0, import_react.useState)(false);
	const [error, setError] = (0, import_react.useState)(null);
	(0, import_react.useEffect)(() => {
		if (!open) return;
		if (group) {
			setName(group.name);
			setDescription(group.description);
			setEnabled(group.enabled);
			setStartDate(group.startDate ?? "");
			setStopDate(group.stopDate ?? "");
			setStartTime(group.startTime ?? "");
			setStopTime(group.stopTime ?? "");
			setWeekdays(group.weekdays);
		} else {
			setName("");
			setDescription("");
			setEnabled(true);
			setStartDate("");
			setStopDate("");
			setStartTime("");
			setStopTime("");
			setWeekdays([]);
		}
		setConfirmDelete(false);
		setError(null);
	}, [open, group]);
	if (!open) return null;
	const toggleDay = (day) => {
		setWeekdays((prev) => prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day]);
	};
	const clearSchedule = () => {
		setStartDate("");
		setStopDate("");
		setStartTime("");
		setStopTime("");
		setWeekdays([]);
	};
	const hasSchedule = Boolean(startDate || stopDate || startTime || stopTime || weekdays.length > 0);
	const handleSubmit = async (e) => {
		e.preventDefault();
		setError(null);
		if (!name.trim()) {
			setError("Group name is required.");
			return;
		}
		setSubmitting(true);
		try {
			const payload = {
				name: name.trim(),
				description: description.trim(),
				enabled,
				startDate: startDate.trim() || null,
				stopDate: stopDate.trim() || null,
				startTime: startTime.trim() || null,
				stopTime: stopTime.trim() || null,
				weekdays
			};
			if (group) {
				await api.updateGroup(group.id, payload);
				await onSaved(`Updated ${payload.name}`);
			} else {
				await api.createGroup(payload);
				await onSaved(`Created ${payload.name}`);
			}
			onClose();
		} catch (err) {
			setError(err instanceof ApiError ? err.message : "Failed to save group");
		} finally {
			setSubmitting(false);
		}
	};
	const handleDelete = async () => {
		if (!group) return;
		setSubmitting(true);
		setError(null);
		try {
			await api.deleteGroup(group.id);
			await onSaved(`Deleted ${group.name}`);
			onClose();
		} catch (err) {
			setError(err instanceof ApiError ? err.message : "Failed to delete group");
		} finally {
			setSubmitting(false);
		}
	};
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4",
		children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
			className: "fixed inset-0 bg-black/55 backdrop-blur-[2px]",
			onClick: onClose,
			"aria-hidden": "true"
		}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
			role: "dialog",
			"aria-modal": "true",
			"aria-labelledby": "group-modal-title",
			className: "relative z-10 w-full sm:max-w-md max-h-[92vh] flex flex-col rounded-t-3xl sm:rounded-2xl float-surface overflow-hidden",
			children: [
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
					className: "w-10 h-1 rounded-full bg-hairline-strong mx-auto mt-2.5 sm:hidden",
					"aria-hidden": "true"
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "px-5 py-3.5 sm:py-4 border-b border-hairline flex items-center justify-between gap-4 shrink-0",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", {
						id: "group-modal-title",
						className: "text-base font-semibold text-ink truncate",
						children: group ? group.name : "New Group"
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
						type: "button",
						onClick: onClose,
						"aria-label": "Close group modal",
						className: "h-10 w-10 sm:h-8 sm:w-8 -mr-1.5 inline-flex items-center justify-center rounded-full text-ink-muted hover:text-ink hover:bg-surface-hover transition-colors",
						children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(X, {
							className: "h-4.5 w-4.5",
							"aria-hidden": "true"
						})
					})]
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("form", {
					onSubmit: handleSubmit,
					className: "p-5 pb-safe-sheet sm:pb-5 space-y-5 overflow-y-auto",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "space-y-3.5",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "space-y-1.5",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("label", {
									htmlFor: "group-name-input",
									className: "block text-xs font-medium text-ink-muted",
									children: "Name"
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
									id: "group-name-input",
									type: "text",
									value: name,
									onChange: (e) => setName(e.target.value),
									placeholder: "Kids Tablets",
									className: "w-full h-12 sm:h-10 rounded-xl border border-hairline-strong bg-canvas px-3.5 text-sm text-ink placeholder:text-ink-subtle focus:border-brand transition-colors"
								})]
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "space-y-1.5",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("label", {
									htmlFor: "group-desc-input",
									className: "block text-xs font-medium text-ink-muted",
									children: "Note"
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
									id: "group-desc-input",
									type: "text",
									value: description,
									onChange: (e) => setDescription(e.target.value),
									placeholder: "Optional",
									className: "w-full h-12 sm:h-10 rounded-xl border border-hairline-strong bg-canvas px-3.5 text-sm text-ink placeholder:text-ink-subtle focus:border-brand focus:outline-none! focus-visible:outline-none! transition-colors"
								})]
							})]
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "flex items-center justify-between gap-4 py-3.5 px-4 rounded-2xl bg-surface-2/70",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
								className: "text-sm font-medium text-ink",
								children: "Group Access"
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
								className: "text-xs text-ink-subtle mt-0.5",
								children: enabled ? "Active" : "Paused"
							})] }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(ToggleSwitch, {
								checked: enabled,
								onChange: setEnabled,
								label: "Enable group"
							})]
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "space-y-3",
							children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "flex items-center justify-between gap-2",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h3", {
										className: "text-xs font-semibold text-ink",
										children: "Schedule"
									}), hasSchedule && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
										type: "button",
										onClick: clearSchedule,
										className: "text-xs font-medium text-brand hover:underline whitespace-nowrap",
										children: "Clear"
									})]
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "grid grid-cols-2 gap-2.5",
									children: [
										/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
											className: "space-y-1",
											children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("label", {
												htmlFor: "grp-start-time",
												className: "block text-xs text-ink-subtle",
												children: "Start time"
											}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
												id: "grp-start-time",
												type: "time",
												value: startTime,
												onChange: (e) => setStartTime(e.target.value),
												className: "w-full h-11 sm:h-9 rounded-xl border border-hairline-strong bg-canvas px-3 font-mono text-xs text-ink tabular-nums"
											})]
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
											className: "space-y-1",
											children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("label", {
												htmlFor: "grp-stop-time",
												className: "block text-xs text-ink-subtle",
												children: "Stop time"
											}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
												id: "grp-stop-time",
												type: "time",
												value: stopTime,
												onChange: (e) => setStopTime(e.target.value),
												className: "w-full h-11 sm:h-9 rounded-xl border border-hairline-strong bg-canvas px-3 font-mono text-xs text-ink tabular-nums"
											})]
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
											className: "space-y-1",
											children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("label", {
												htmlFor: "grp-start-date",
												className: "block text-xs text-ink-subtle",
												children: "Start date"
											}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
												id: "grp-start-date",
												type: "date",
												value: startDate,
												onChange: (e) => setStartDate(e.target.value),
												className: "w-full h-11 sm:h-9 rounded-xl border border-hairline-strong bg-canvas px-3 font-mono text-xs text-ink tabular-nums"
											})]
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
											className: "space-y-1",
											children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("label", {
												htmlFor: "grp-stop-date",
												className: "block text-xs text-ink-subtle",
												children: "Stop date"
											}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
												id: "grp-stop-date",
												type: "date",
												value: stopDate,
												onChange: (e) => setStopDate(e.target.value),
												className: "w-full h-11 sm:h-9 rounded-xl border border-hairline-strong bg-canvas px-3 font-mono text-xs text-ink tabular-nums"
											})]
										})
									]
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "space-y-2",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "flex items-center justify-between",
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
											className: "text-xs text-ink-subtle",
											children: "Days"
										}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
											className: "flex items-center gap-3 text-xs",
											children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
												type: "button",
												onClick: () => setWeekdays([
													"Mon",
													"Tue",
													"Wed",
													"Thu",
													"Fri"
												]),
												className: "text-ink-muted hover:text-ink font-medium",
												children: "Weekdays"
											}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
												type: "button",
												onClick: () => setWeekdays([...ALL_WEEKDAYS]),
												className: "text-ink-muted hover:text-ink font-medium",
												children: "Every day"
											})]
										})]
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
										className: "grid grid-cols-7 gap-1.5",
										children: ALL_WEEKDAYS.map((day) => {
											const selected = weekdays.includes(day);
											return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
												type: "button",
												"aria-pressed": selected,
												onClick: () => toggleDay(day),
												className: `h-11 sm:h-9 rounded-xl border text-xs font-medium transition-colors ${selected ? "border-brand bg-brand text-on-brand" : "border-hairline bg-canvas text-ink-muted hover:text-ink hover:bg-surface-hover"}`,
												children: day.slice(0, 2)
											}, day);
										})
									})]
								})
							]
						}),
						error && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
							role: "alert",
							className: "rounded-xl border border-status-err/30 bg-status-err/5 px-3.5 py-2.5 text-xs text-status-err",
							children: error
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "space-y-3 pt-2 border-t border-hairline",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "grid grid-cols-2 sm:flex sm:items-center sm:justify-between gap-2.5",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
									className: "hidden sm:block",
									children: group && canDelete && (confirmDelete ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "flex items-center gap-2",
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
											type: "button",
											disabled: submitting,
											onClick: () => void handleDelete(),
											className: "h-10 px-3 rounded-xl border border-status-err text-status-err text-xs font-semibold hover:bg-status-err/10 whitespace-nowrap",
											children: "Confirm Delete"
										}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
											type: "button",
											onClick: () => setConfirmDelete(false),
											className: "text-xs text-ink-muted hover:text-ink px-2",
											children: "Cancel"
										})]
									}) : /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
										type: "button",
										onClick: () => setConfirmDelete(true),
										className: "h-10 px-3 inline-flex items-center gap-1.5 rounded-xl text-xs font-medium text-ink-muted hover:text-status-err hover:bg-surface-hover transition-colors whitespace-nowrap",
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Trash2, {
											className: "h-3.5 w-3.5",
											"aria-hidden": "true"
										}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Delete" })]
									}))
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "col-span-2 grid grid-cols-2 sm:flex items-center gap-2.5",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
										type: "button",
										onClick: onClose,
										className: "h-12 sm:h-10 px-4 rounded-xl border border-hairline-strong bg-canvas text-sm sm:text-xs font-medium text-ink hover:bg-surface-hover whitespace-nowrap",
										children: "Cancel"
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
										type: "submit",
										disabled: submitting,
										className: "h-12 sm:h-10 px-5 rounded-xl bg-brand text-on-brand text-sm sm:text-xs font-semibold hover:bg-brand-hover disabled:opacity-35 whitespace-nowrap",
										children: submitting ? "Saving…" : group ? "Save" : "Create"
									})]
								})]
							}), group && canDelete && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
								className: "sm:hidden pt-1",
								children: confirmDelete ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "grid grid-cols-2 gap-2",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
										type: "button",
										onClick: () => setConfirmDelete(false),
										className: "h-11 rounded-xl border border-hairline text-xs font-medium text-ink-muted",
										children: "Keep Group"
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
										type: "button",
										disabled: submitting,
										onClick: () => void handleDelete(),
										className: "h-11 rounded-xl bg-status-err text-white text-xs font-semibold",
										children: "Confirm Delete"
									})]
								}) : /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
									type: "button",
									onClick: () => setConfirmDelete(true),
									className: "w-full h-11 inline-flex items-center justify-center gap-1.5 rounded-xl text-xs font-medium text-status-err hover:bg-status-err/10",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Trash2, {
										className: "h-4 w-4",
										"aria-hidden": "true"
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Delete Group" })]
								})
							})]
						})
					]
				})
			]
		})]
	});
};
// src/pages/DevicesPage.tsx
var DevicesPage = ({ account, initialGroups, initialDevices, initialGroupFilter = "ALL", initialStatusFilter = "all", initialSearch = "", onDraftStateChange, onNotify, onInvalidate }) => {
	const admin = isAdmin(account);
	const canManageAny = admin || account.groupPermissions.some((p) => p.permission === "MANAGE");
	const [groups, setGroups] = (0, import_react.useState)(initialGroups);
	const [devices, setDevices] = (0, import_react.useState)(initialDevices);
	const [selectedGroup, setSelectedGroup] = (0, import_react.useState)(initialGroupFilter);
	const [statusFilter, setStatusFilter] = (0, import_react.useState)(initialStatusFilter);
	const [search, setSearch] = (0, import_react.useState)(initialSearch);
	const [deviceModalOpen, setDeviceModalOpen] = (0, import_react.useState)(false);
	const [editingDevice, setEditingDevice] = (0, import_react.useState)(null);
	const [bulkModalOpen, setBulkModalOpen] = (0, import_react.useState)(false);
	const [groupModalOpen, setGroupModalOpen] = (0, import_react.useState)(false);
	const [editingGroup, setEditingGroup] = (0, import_react.useState)(null);
	const [groupsExpanded, setGroupsExpanded] = (0, import_react.useState)(false);
	const [groupQuery, setGroupQuery] = (0, import_react.useState)("");
	const [busyDeviceIds, setBusyDeviceIds] = (0, import_react.useState)(() => /* @__PURE__ */ new Set());
	const pendingToggleOpsRef = (0, import_react.useRef)(0);
	const deviceQueueRef = (0, import_react.useRef)(/* @__PURE__ */ new Map());
	const deviceSeqRef = (0, import_react.useRef)(/* @__PURE__ */ new Map());
	const groupQueueRef = (0, import_react.useRef)(/* @__PURE__ */ new Map());
	const groupSeqRef = (0, import_react.useRef)(/* @__PURE__ */ new Map());
	(0, import_react.useEffect)(() => {
		if (pendingToggleOpsRef.current === 0) setGroups(initialGroups);
	}, [initialGroups]);
	(0, import_react.useEffect)(() => {
		if (pendingToggleOpsRef.current === 0) setDevices(initialDevices);
	}, [initialDevices]);
	(0, import_react.useEffect)(() => {
		setSelectedGroup(initialGroupFilter);
	}, [initialGroupFilter]);
	const filteredDevices = (0, import_react.useMemo)(() => {
		const q = search.trim().toLowerCase();
		return devices.filter((d) => {
			if (selectedGroup === "UNGROUPED" && d.groupId !== null) return false;
			if (selectedGroup !== "ALL" && selectedGroup !== "UNGROUPED" && d.groupId !== selectedGroup) return false;
			if (statusFilter === "allowed" && !d.enabled) return false;
			if (statusFilter === "blocked" && d.enabled) return false;
			if (q) {
				if (!`${d.name} ${d.mac} ${d.groupName ?? "ungrouped"}`.toLowerCase().includes(q)) return false;
			}
			return true;
		});
	}, [
		devices,
		selectedGroup,
		statusFilter,
		search
	]);
	const ungroupedCount = (0, import_react.useMemo)(() => devices.filter((d) => d.groupId === null).length, [devices]);
	const enabledGroupCount = (0, import_react.useMemo)(() => groups.filter((g) => g.enabled).length, [groups]);
	const activeSelectedGroup = (0, import_react.useMemo)(() => groups.find((g) => g.id === selectedGroup) ?? null, [groups, selectedGroup]);
	const filteredGroups = (0, import_react.useMemo)(() => {
		const q = groupQuery.trim().toLowerCase();
		if (!q) return groups;
		return groups.filter((g) => g.name.toLowerCase().includes(q));
	}, [groups, groupQuery]);
	const handleToggleDevice = (device, nextEnabled) => {
		const delta = nextEnabled ? 1 : -1;
		const nextSeq = (deviceSeqRef.current.get(device.id) ?? 0) + 1;
		deviceSeqRef.current.set(device.id, nextSeq);
		pendingToggleOpsRef.current += 1;
		setDevices((curr) => curr.map((d) => d.id === device.id ? {
			...d,
			enabled: nextEnabled
		} : d));
		if (device.groupId) setGroups((curr) => curr.map((g) => g.id === device.groupId ? {
			...g,
			allowedCount: Math.max(0, (g.allowedCount ?? 0) + delta)
		} : g));
		const task = (deviceQueueRef.current.get(device.id) ?? Promise.resolve()).catch(() => {}).then(async () => {
			try {
				const res = await api.updateDevice(device.id, { enabled: nextEnabled });
				if (deviceSeqRef.current.get(device.id) === nextSeq) {
					onDraftStateChange(res.draftState);
					if (res.device) setDevices((curr) => curr.map((d) => d.id === device.id ? res.device : d));
					onNotify(`${device.name} ${nextEnabled ? "allowed" : "blocked"}`);
				}
			} catch (err) {
				if (deviceSeqRef.current.get(device.id) === nextSeq) {
					setDevices((curr) => curr.map((d) => d.id === device.id ? {
						...d,
						enabled: !nextEnabled
					} : d));
					if (device.groupId) setGroups((curr) => curr.map((g) => g.id === device.groupId ? {
						...g,
						allowedCount: Math.max(0, (g.allowedCount ?? 0) - delta)
					} : g));
					onNotify(err instanceof ApiError ? err.message : "Unable to update device", "error");
				}
			} finally {
				pendingToggleOpsRef.current = Math.max(0, pendingToggleOpsRef.current - 1);
			}
		});
		deviceQueueRef.current.set(device.id, task);
	};
	const handleDeleteDevice = async (device) => {
		setBusyDeviceIds((prev) => new Set(prev).add(device.id));
		try {
			const res = await api.deleteDevice(device.id);
			setDevices((curr) => curr.filter((d) => d.id !== device.id));
			if (device.groupId) setGroups((curr) => curr.map((g) => g.id === device.groupId ? {
				...g,
				deviceCount: Math.max(0, (g.deviceCount ?? 0) - 1),
				allowedCount: device.enabled ? Math.max(0, (g.allowedCount ?? 0) - 1) : g.allowedCount
			} : g));
			onDraftStateChange(res.draftState);
			onNotify(`Removed ${device.name}`);
		} catch (err) {
			onNotify(err instanceof ApiError ? err.message : "Unable to remove device", "error");
		} finally {
			setBusyDeviceIds((prev) => {
				const next = new Set(prev);
				next.delete(device.id);
				return next;
			});
		}
	};
	const handleToggleGroup = (group, nextEnabled) => {
		const nextSeq = (groupSeqRef.current.get(group.id) ?? 0) + 1;
		groupSeqRef.current.set(group.id, nextSeq);
		pendingToggleOpsRef.current += 1;
		setGroups((curr) => curr.map((g) => g.id === group.id ? {
			...g,
			enabled: nextEnabled
		} : g));
		const task = (groupQueueRef.current.get(group.id) ?? Promise.resolve()).catch(() => {}).then(async () => {
			try {
				const res = await api.updateGroup(group.id, { enabled: nextEnabled });
				if (groupSeqRef.current.get(group.id) === nextSeq) {
					onDraftStateChange(res.draftState);
					if (res.group) setGroups((curr) => curr.map((g) => g.id === group.id ? res.group : g));
					onNotify(`${group.name} ${nextEnabled ? "enabled" : "paused"}`);
				}
			} catch (err) {
				if (groupSeqRef.current.get(group.id) === nextSeq) {
					setGroups((curr) => curr.map((g) => g.id === group.id ? {
						...g,
						enabled: !nextEnabled
					} : g));
					onNotify(err instanceof ApiError ? err.message : "Unable to update group", "error");
				}
			} finally {
				pendingToggleOpsRef.current = Math.max(0, pendingToggleOpsRef.current - 1);
			}
		});
		groupQueueRef.current.set(group.id, task);
	};
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "space-y-5 lg:space-y-6",
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "flex flex-col lg:flex-row lg:items-center justify-between gap-3",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h1", {
					className: "hidden lg:block text-2xl font-semibold tracking-tight text-ink",
					children: "Devices"
				}), canManageAny && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "flex items-center gap-2 shrink-0",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
							type: "button",
							onClick: () => {
								setEditingDevice(null);
								setDeviceModalOpen(true);
							},
							className: "flex-1 sm:flex-none sm:order-3 h-11 sm:h-9 px-3.5 rounded-xl bg-accent text-on-accent text-xs font-semibold hover:bg-accent-hover active:scale-[0.99] inline-flex items-center justify-center gap-1.5 transition-all whitespace-nowrap",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Plus, {
								className: "h-4 w-4 sm:h-3.5 sm:w-3.5",
								"aria-hidden": "true"
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Add Device" })]
						}),
						admin && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
							type: "button",
							onClick: () => {
								setEditingGroup(null);
								setGroupModalOpen(true);
							},
							"aria-label": "New Group",
							className: "sm:order-1 h-11 sm:h-9 px-3 rounded-xl border border-hairline-strong bg-surface text-xs font-medium text-ink hover:bg-surface-hover active:scale-[0.99] inline-flex items-center justify-center gap-1.5 transition-all whitespace-nowrap shrink-0",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(FolderPlus, {
								className: "h-4 w-4 sm:h-3.5 sm:w-3.5",
								"aria-hidden": "true"
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Group" })]
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
							type: "button",
							onClick: () => setBulkModalOpen(true),
							"aria-label": "Bulk Import",
							className: "sm:order-2 h-11 sm:h-9 px-3 rounded-xl border border-hairline-strong bg-surface text-xs font-medium text-ink hover:bg-surface-hover active:scale-[0.99] inline-flex items-center justify-center gap-1.5 transition-all whitespace-nowrap shrink-0",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(FileUp, {
								className: "h-4 w-4 sm:h-3.5 sm:w-3.5",
								"aria-hidden": "true"
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Import" })]
						})
					]
				})]
			}),
			groups.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("section", {
				"aria-label": "Device groups",
				className: "rounded-2xl card-surface overflow-hidden",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
					type: "button",
					onClick: () => setGroupsExpanded((prev) => !prev),
					"aria-expanded": groupsExpanded,
					className: "w-full px-4 sm:px-5 py-3 flex items-center justify-between gap-3 text-left hover:bg-surface-2/40 transition-colors",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "flex items-center gap-2.5 min-w-0",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
							className: "text-sm font-semibold text-ink",
							children: "Groups"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
							className: "text-xs text-ink-subtle tabular-nums",
							children: [
								groups.length,
								" · ",
								enabledGroupCount,
								" active"
							]
						})]
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "flex items-center gap-2 shrink-0 text-xs text-ink-muted",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
							className: "hidden sm:inline",
							children: groupsExpanded ? "Hide" : "Manage"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(ChevronDown, {
							className: `h-4 w-4 transition-transform duration-150 ${groupsExpanded ? "rotate-180" : ""}`,
							"aria-hidden": "true"
						})]
					})]
				}), groupsExpanded && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "border-t border-hairline",
					children: [groups.length > 5 && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
						className: "px-4 py-2.5 border-b border-hairline bg-surface-2/30",
						children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "relative sm:max-w-xs",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Search, {
								className: "h-3.5 w-3.5 text-ink-subtle absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none",
								"aria-hidden": "true"
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
								type: "search",
								value: groupQuery,
								onChange: (e) => setGroupQuery(e.target.value),
								placeholder: "Search groups…",
								"aria-label": "Search groups",
								className: "w-full h-9 sm:h-8 pl-8 pr-3 rounded-xl border border-hairline-strong bg-canvas text-xs text-ink placeholder:text-ink-subtle"
							})]
						})
					}), filteredGroups.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
						className: "p-4 text-center text-xs text-ink-subtle",
						children: "No matching groups."
					}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
						className: "max-h-72 overflow-y-auto divide-y divide-hairline",
						children: filteredGroups.map((group) => {
							const isSelected = selectedGroup === group.id;
							const schedule = formatScheduleSummary(group);
							const manageable = canManageGroup(account, group.id);
							return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: `px-4 sm:px-5 py-2.5 flex items-center justify-between gap-3 transition-colors ${isSelected ? "bg-surface-2/70" : "hover:bg-surface-2/40"}`,
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
									type: "button",
									onClick: () => setSelectedGroup(isSelected ? "ALL" : group.id),
									className: "min-w-0 flex-1 text-left flex flex-col sm:flex-row sm:items-center gap-0.5 sm:gap-3",
									children: [
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
											className: "text-xs font-semibold text-ink truncate",
											children: group.name
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
											className: "text-[11px] text-ink-muted tabular-nums whitespace-nowrap",
											children: [
												group.allowedCount ?? 0,
												" / ",
												group.deviceCount ?? 0,
												" allowed"
											]
										}),
										schedule ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
											className: "inline-flex items-center gap-1 font-mono text-[11px] text-ink-subtle truncate",
											children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Clock, {
												className: "h-3 w-3 shrink-0",
												"aria-hidden": "true"
											}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
												className: "truncate",
												children: schedule
											})]
										}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
											className: "text-[11px] text-ink-subtle whitespace-nowrap",
											children: "Always on"
										})
									]
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "flex items-center gap-2 shrink-0",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(ToggleSwitch, {
										checked: group.enabled,
										disabled: !manageable,
										onChange: (next) => handleToggleGroup(group, next),
										label: `Enable group ${group.name}`,
										size: "sm"
									}), manageable && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
										type: "button",
										onClick: () => {
											setEditingGroup(group);
											setGroupModalOpen(true);
										},
										"aria-label": `Configure group ${group.name}`,
										className: "h-8 px-2 inline-flex items-center gap-1 rounded-lg text-xs text-ink-muted hover:text-ink hover:bg-surface-hover shrink-0",
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(SlidersHorizontal, {
											className: "h-3.5 w-3.5",
											"aria-hidden": "true"
										}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
											className: "hidden sm:inline",
											children: "Edit"
										})]
									})]
								})]
							}, group.id);
						})
					})]
				})]
			}),
			activeSelectedGroup && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "rounded-2xl card-surface px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "flex flex-wrap items-center gap-x-2.5 gap-y-0.5 min-w-0",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
							className: "font-semibold text-ink truncate",
							children: activeSelectedGroup.name
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
							className: "text-ink-muted tabular-nums",
							children: [
								activeSelectedGroup.allowedCount ?? 0,
								" / ",
								activeSelectedGroup.deviceCount ?? 0,
								" allowed"
							]
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
							className: "text-ink-subtle",
							children: formatScheduleSummary(activeSelectedGroup) ?? "Always on"
						})
					]
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "flex items-center gap-2.5 shrink-0",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(ToggleSwitch, {
						checked: activeSelectedGroup.enabled,
						disabled: !canManageGroup(account, activeSelectedGroup.id),
						onChange: (next) => handleToggleGroup(activeSelectedGroup, next),
						label: `Enable group ${activeSelectedGroup.name}`,
						size: "sm"
					}), canManageGroup(account, activeSelectedGroup.id) && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
						type: "button",
						onClick: () => {
							setEditingGroup(activeSelectedGroup);
							setGroupModalOpen(true);
						},
						className: "h-8 px-2.5 rounded-lg border border-hairline bg-canvas text-xs font-medium text-ink hover:bg-surface-hover inline-flex items-center gap-1",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(SlidersHorizontal, {
							className: "h-3 w-3",
							"aria-hidden": "true"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Edit" })]
					})]
				})]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "flex flex-col md:flex-row md:items-center justify-between gap-2.5",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "relative flex-1 md:max-w-sm",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Search, {
						className: "h-4 w-4 text-ink-subtle absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none",
						"aria-hidden": "true"
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
						type: "search",
						value: search,
						onChange: (e) => setSearch(e.target.value),
						placeholder: "Search name or MAC…",
						"aria-label": "Search devices",
						className: "w-full h-11 md:h-9 pl-10 pr-3.5 rounded-xl border border-hairline-strong bg-surface text-sm text-ink placeholder:text-ink-subtle focus:border-ink transition-colors"
					})]
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "flex flex-col sm:flex-row items-stretch sm:items-center gap-2",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("select", {
						"aria-label": "Filter by group",
						value: selectedGroup,
						onChange: (e) => setSelectedGroup(e.target.value),
						className: "h-10 sm:h-9 rounded-xl border border-hairline-strong bg-surface px-3 text-xs font-medium text-ink",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("option", {
								value: "ALL",
								children: [
									"All Groups (",
									devices.length,
									")"
								]
							}),
							groups.map((g) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("option", {
								value: g.id,
								children: [
									g.name,
									" (",
									g.deviceCount ?? 0,
									")"
								]
							}, g.id)),
							admin && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("option", {
								value: "UNGROUPED",
								children: [
									"Ungrouped (",
									ungroupedCount,
									")"
								]
							})
						]
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
						className: "w-full sm:w-auto grid grid-cols-3 md:inline-flex items-center p-1 rounded-xl border border-hairline bg-surface-2",
						children: [
							"all",
							"allowed",
							"blocked"
						].map((status) => {
							return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
								type: "button",
								onClick: () => setStatusFilter(status),
								className: `h-9 md:h-7 px-3 rounded-lg text-xs font-medium capitalize transition-colors whitespace-nowrap ${statusFilter === status ? "bg-accent text-on-accent" : "text-ink-muted hover:text-ink"}`,
								children: status
							}, status);
						})
					})]
				})]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("section", {
				className: "rounded-2xl card-surface overflow-hidden",
				children: filteredDevices.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "p-10 text-center space-y-3",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
						className: "text-sm text-ink-muted",
						children: "No devices found."
					}), canManageAny && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
						type: "button",
						onClick: () => {
							setEditingDevice(null);
							setDeviceModalOpen(true);
						},
						className: "h-11 sm:h-9 px-4 rounded-xl bg-accent text-on-accent text-xs font-semibold",
						children: "Add Device"
					})]
				}) : /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
					className: "hidden md:block overflow-x-auto",
					children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("table", {
						className: "w-full text-left border-collapse",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("thead", { children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("tr", {
							className: "border-b border-hairline bg-surface-2/60 text-xs text-ink-muted",
							children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
									className: "py-3 px-4 font-medium",
									children: "Name"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
									className: "py-3 px-4 font-medium",
									children: "MAC"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
									className: "py-3 px-4 font-medium",
									children: "Group"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
									className: "py-3 px-4 font-medium",
									children: "Access"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
									className: "py-3 px-4 font-medium text-right",
									children: "Actions"
								})
							]
						}) }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("tbody", {
							className: "divide-y divide-hairline text-sm",
							children: filteredDevices.map((device) => {
								const manageable = canManageGroup(account, device.groupId);
								const busy = busyDeviceIds.has(device.id);
								return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("tr", {
									className: "hover:bg-surface-2/40 transition-colors",
									children: [
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
											className: "py-3 px-4 font-medium text-ink whitespace-nowrap",
											children: device.name
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
											className: "py-3 px-4 font-mono text-xs text-ink-muted tabular-nums whitespace-nowrap",
											children: device.mac
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
											className: "py-3 px-4 text-xs text-ink-muted whitespace-nowrap",
											children: device.groupName ?? "Ungrouped"
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
											className: "py-3 px-4 whitespace-nowrap",
											children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
												className: "inline-flex items-center gap-2.5",
												children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(ToggleSwitch, {
													checked: device.enabled,
													disabled: !manageable,
													onChange: (next) => handleToggleDevice(device, next),
													label: `Toggle internet access for ${device.name}`,
													size: "sm"
												}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
													className: `text-xs font-medium ${device.enabled ? "text-ink" : "text-ink-subtle"}`,
													children: device.enabled ? "Allowed" : "Blocked"
												})]
											})
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
											className: "py-3 px-4 text-right whitespace-nowrap",
											children: manageable ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
												className: "inline-flex items-center justify-end gap-1",
												children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
													type: "button",
													onClick: () => {
														setEditingDevice(device);
														setDeviceModalOpen(true);
													},
													"aria-label": `Edit ${device.name}`,
													className: "h-8 w-8 inline-flex items-center justify-center rounded-lg text-ink-muted hover:text-ink hover:bg-surface-hover transition-colors",
													children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Pencil, {
														className: "h-3.5 w-3.5",
														"aria-hidden": "true"
													})
												}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
													type: "button",
													disabled: busy,
													onClick: () => void handleDeleteDevice(device),
													"aria-label": `Remove ${device.name}`,
													className: "h-8 w-8 inline-flex items-center justify-center rounded-lg text-ink-muted hover:text-status-err hover:bg-surface-hover disabled:opacity-35 transition-colors",
													children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Trash2, {
														className: "h-3.5 w-3.5",
														"aria-hidden": "true"
													})
												})]
											}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
												className: "text-xs text-ink-subtle",
												children: "View only"
											})
										})
									]
								}, device.id);
							})
						})]
					})
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
					className: "md:hidden divide-y divide-hairline",
					children: filteredDevices.map((device) => {
						const manageable = canManageGroup(account, device.groupId);
						const busy = busyDeviceIds.has(device.id);
						return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "p-4 space-y-3",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "flex items-center justify-between gap-3",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
									type: "button",
									disabled: !manageable,
									onClick: () => {
										if (!manageable) return;
										setEditingDevice(device);
										setDeviceModalOpen(true);
									},
									className: "min-w-0 flex-1 text-left disabled:cursor-default",
									children: [
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
											className: "text-sm font-semibold text-ink truncate",
											children: device.name
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
											className: "text-xs font-mono text-ink-muted tabular-nums mt-0.5",
											children: device.mac
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
											className: "text-xs text-ink-subtle mt-1",
											children: [
												device.groupName ?? "Ungrouped",
												" ·",
												" ",
												device.enabled ? "Allowed" : "Blocked"
											]
										})
									]
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(ToggleSwitch, {
									checked: device.enabled,
									disabled: !manageable,
									onChange: (next) => handleToggleDevice(device, next),
									label: `Toggle internet access for ${device.name}`
								})]
							}), manageable && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "grid grid-cols-2 gap-2 pt-1",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
									type: "button",
									onClick: () => {
										setEditingDevice(device);
										setDeviceModalOpen(true);
									},
									className: "h-10 rounded-xl border border-hairline bg-canvas text-xs font-medium text-ink active:bg-surface-hover inline-flex items-center justify-center gap-1.5",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Pencil, {
										className: "h-3.5 w-3.5",
										"aria-hidden": "true"
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Edit" })]
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
									type: "button",
									disabled: busy,
									onClick: () => void handleDeleteDevice(device),
									className: "h-10 rounded-xl border border-hairline bg-canvas text-xs font-medium text-ink-muted hover:text-status-err active:bg-surface-hover disabled:opacity-35 inline-flex items-center justify-center gap-1.5",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Trash2, {
										className: "h-3.5 w-3.5",
										"aria-hidden": "true"
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Remove" })]
								})]
							})]
						}, device.id);
					})
				})] })
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)(DeviceModal, {
				open: deviceModalOpen,
				device: editingDevice,
				groups,
				existingDevices: devices,
				account,
				defaultGroupId: selectedGroup,
				onClose: () => setDeviceModalOpen(false),
				onSaved: async (msg) => {
					onNotify(msg);
					await onInvalidate();
				}
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)(BulkImportModal, {
				open: bulkModalOpen,
				groups,
				account,
				defaultGroupId: selectedGroup,
				onClose: () => setBulkModalOpen(false),
				onImported: async (msg) => {
					onNotify(msg);
					await onInvalidate();
				}
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)(GroupModal, {
				open: groupModalOpen,
				group: editingGroup,
				canDelete: admin,
				onClose: () => setGroupModalOpen(false),
				onSaved: async (msg) => {
					onNotify(msg);
					await onInvalidate();
				}
			})
		]
	});
};
// src/routes/_authed/devices.tsx?tsr-split=component
function DevicesRouteComponent() {
	const data = Route.useLoaderData();
	const search = Route.useSearch();
	const { account, setDraftState, notify, invalidateRoutes } = useAppContext();
	if (!account) return null;
	return /* @__PURE__ */ (0, import_jsx_runtime.jsx)(DevicesPage, {
		account,
		initialGroups: data.groups,
		initialDevices: data.devices,
		initialGroupFilter: search.groupId ?? "ALL",
		initialStatusFilter: search.status ?? "all",
		initialSearch: search.q ?? "",
		onDraftStateChange: setDraftState,
		onNotify: notify,
		onInvalidate: invalidateRoutes
	});
}
export { DevicesRouteComponent as component };
