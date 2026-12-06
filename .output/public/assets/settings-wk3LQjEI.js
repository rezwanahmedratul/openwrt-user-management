import { A as require_jsx_runtime, M as __toESM, S as api, j as require_react, s as useAppContext, t as Route, x as ApiError } from "./index-DLXW5cPK.js";
import { n as Plus, r as Pencil, t as Trash2 } from "./trash-2-BDqVaotU.js";
import { t as createLucideIcon } from "./createLucideIcon-RgtGtFFP.js";
import { t as Search } from "./search-Dl4U_iKp.js";
import { t as ShieldAlert } from "./shield-alert-Biq_UzRJ.js";
import { t as X } from "./x-BVUHME0k.js";
import { t as ToggleSwitch } from "./ToggleSwitch-BJ_7ChXr.js";
/**
* @license lucide-react v0.511.0 - ISC
*
* This source code is licensed under the ISC license.
* See the LICENSE file in the root directory of this source tree.
*/
var Save = createLucideIcon("save", [
	["path", {
		d: "M15.2 3a2 2 0 0 1 1.4.6l3.8 3.8a2 2 0 0 1 .6 1.4V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z",
		key: "1c8476"
	}],
	["path", {
		d: "M17 21v-7a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v7",
		key: "1ydtos"
	}],
	["path", {
		d: "M7 3v4a1 1 0 0 0 1 1h7",
		key: "t51u73"
	}]
]);
/**
* @license lucide-react v0.511.0 - ISC
*
* This source code is licensed under the ISC license.
* See the LICENSE file in the root directory of this source tree.
*/
var ShieldCheck = createLucideIcon("shield-check", [["path", {
	d: "M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z",
	key: "oel41y"
}], ["path", {
	d: "m9 12 2 2 4-4",
	key: "dzmm74"
}]]);
// src/components/AccountModal.tsx
var import_react = /* @__PURE__ */ __toESM(require_react(), 1);
var import_jsx_runtime = require_jsx_runtime();
function buildInitialPerms(account, groups) {
	const map = {};
	for (const g of groups) {
		const found = account?.groupPermissions.find((p) => p.groupId === g.id);
		map[g.id] = found ? found.permission : "NONE";
	}
	return map;
}
var AccountModal = ({ open, account, currentAccountId, activeAdminCount, groups, onClose, onSaved }) => {
	const isEditing = account !== null;
	const isSelf = account?.id === currentAccountId;
	const isLastActiveAdmin = account !== null && account.role === "ADMIN" && account.status === "ACTIVE" && activeAdminCount <= 1;
	const [email, setEmail] = (0, import_react.useState)("");
	const [name, setName] = (0, import_react.useState)("");
	const [role, setRole] = (0, import_react.useState)("MEMBER");
	const [status, setStatus] = (0, import_react.useState)("ACTIVE");
	const [perms, setPerms] = (0, import_react.useState)({});
	const [groupQuery, setGroupQuery] = (0, import_react.useState)("");
	const [groupFilter, setGroupFilter] = (0, import_react.useState)("all");
	const [submitting, setSubmitting] = (0, import_react.useState)(false);
	const [error, setError] = (0, import_react.useState)(null);
	(0, import_react.useEffect)(() => {
		if (!open) return;
		if (account) {
			setEmail(account.email);
			setName(account.name);
			setRole(account.role);
			setStatus(account.status);
			setPerms(buildInitialPerms(account, groups));
		} else {
			setEmail("");
			setName("");
			setRole("MEMBER");
			setStatus("ACTIVE");
			setPerms(buildInitialPerms(null, groups));
		}
		setGroupQuery("");
		setGroupFilter("all");
		setError(null);
	}, [
		open,
		account,
		groups
	]);
	(0, import_react.useEffect)(() => {
		if (!open) return;
		const onKeyDown = (e) => {
			if (e.key === "Escape" && !submitting) onClose();
		};
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [
		open,
		submitting,
		onClose
	]);
	const assignedCount = (0, import_react.useMemo)(() => groups.filter((g) => {
		const level = perms[g.id] ?? "NONE";
		return level === "VIEW" || level === "MANAGE";
	}).length, [groups, perms]);
	const filteredGroups = (0, import_react.useMemo)(() => {
		const q = groupQuery.trim().toLowerCase();
		return groups.filter((g) => {
			if (groupFilter === "assigned") {
				if ((perms[g.id] ?? "NONE") === "NONE") return false;
			}
			if (q && !g.name.toLowerCase().includes(q)) return false;
			return true;
		});
	}, [
		groups,
		groupQuery,
		groupFilter,
		perms
	]);
	if (!open) return null;
	const setBulkPermission = (level) => {
		setPerms((prev) => {
			const next = { ...prev };
			for (const g of filteredGroups) next[g.id] = level;
			return next;
		});
	};
	const handleSubmit = async (e) => {
		e.preventDefault();
		if (!isEditing && !email.trim()) return;
		setSubmitting(true);
		setError(null);
		try {
			const permissions = role === "MEMBER" ? Object.entries(perms).filter(([, level]) => level === "VIEW" || level === "MANAGE").map(([groupId, permission]) => ({
				groupId,
				permission
			})) : [];
			if (account) {
				await api.updateAccount(account.id, {
					name: name.trim() || void 0,
					role,
					status,
					permissions
				});
				await onSaved(`Updated ${account.email}`);
			} else {
				const trimmedEmail = email.trim();
				await api.inviteAccount({
					email: trimmedEmail,
					name: name.trim() || void 0,
					role,
					permissions
				});
				await onSaved(`Invited ${trimmedEmail}`);
			}
			onClose();
		} catch (err) {
			setError(err instanceof ApiError ? err.message : isEditing ? "Failed to update account" : "Failed to invite account");
		} finally {
			setSubmitting(false);
		}
	};
	const roleStatusLocked = isSelf || isLastActiveAdmin;
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4",
		children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
			className: "fixed inset-0 bg-black/60 backdrop-blur-[2px]",
			onClick: () => !submitting && onClose(),
			"aria-hidden": "true"
		}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
			role: "dialog",
			"aria-modal": "true",
			"aria-labelledby": "account-modal-title",
			className: "relative z-10 w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl float-surface overflow-hidden flex flex-col max-h-[90vh]",
			children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "px-5 py-4 border-b border-hairline flex items-center justify-between gap-3 shrink-0",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "min-w-0",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", {
						id: "account-modal-title",
						className: "text-base font-semibold text-ink truncate",
						children: isEditing ? "Edit Account" : "Add Account"
					}), isEditing && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
						className: "text-xs font-mono text-ink-subtle truncate mt-0.5",
						children: email
					})]
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
					type: "button",
					disabled: submitting,
					onClick: onClose,
					"aria-label": "Close modal",
					className: "h-9 w-9 -mr-1.5 inline-flex items-center justify-center rounded-full text-ink-muted hover:text-ink hover:bg-surface-hover shrink-0",
					children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(X, {
						className: "h-4 w-4",
						"aria-hidden": "true"
					})
				})]
			}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("form", {
				onSubmit: handleSubmit,
				className: "flex flex-col min-h-0 flex-1",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "p-5 space-y-4 overflow-y-auto flex-1",
					children: [
						error && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
							role: "alert",
							className: "p-3 rounded-xl border border-status-err/30 bg-surface-2 text-xs text-status-err",
							children: error
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "grid grid-cols-1 sm:grid-cols-2 gap-3",
							children: [
								!isEditing && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "sm:col-span-2 space-y-1",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("label", {
										htmlFor: "modal-account-email",
										className: "block text-xs font-medium text-ink-muted",
										children: "Email"
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
										id: "modal-account-email",
										type: "email",
										required: true,
										value: email,
										onChange: (e) => setEmail(e.target.value),
										placeholder: "user@gmail.com",
										className: "w-full h-11 sm:h-9 rounded-xl border border-hairline-strong bg-canvas px-3 text-sm sm:text-xs text-ink placeholder:text-ink-subtle"
									})]
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: isEditing ? "sm:col-span-2 space-y-1" : "space-y-1",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("label", {
										htmlFor: "modal-account-name",
										className: "block text-xs font-medium text-ink-muted",
										children: "Name"
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
										id: "modal-account-name",
										type: "text",
										value: name,
										onChange: (e) => setName(e.target.value),
										placeholder: "Optional",
										className: "w-full h-11 sm:h-9 rounded-xl border border-hairline-strong bg-canvas px-3 text-sm sm:text-xs text-ink placeholder:text-ink-subtle"
									})]
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "space-y-1",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("label", {
										htmlFor: "modal-account-role",
										className: "block text-xs font-medium text-ink-muted",
										children: "Role"
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("select", {
										id: "modal-account-role",
										disabled: roleStatusLocked,
										value: role,
										onChange: (e) => setRole(e.target.value),
										className: "w-full h-11 sm:h-9 rounded-xl border border-hairline-strong bg-canvas px-3 text-sm sm:text-xs text-ink disabled:opacity-50",
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
											value: "MEMBER",
											children: "Member"
										}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
											value: "ADMIN",
											children: "Admin"
										})]
									})]
								}),
								isEditing && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "space-y-1",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("label", {
										htmlFor: "modal-account-status",
										className: "block text-xs font-medium text-ink-muted",
										children: "Status"
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("select", {
										id: "modal-account-status",
										disabled: roleStatusLocked,
										value: status,
										onChange: (e) => setStatus(e.target.value),
										className: "w-full h-11 sm:h-9 rounded-xl border border-hairline-strong bg-canvas px-3 text-sm sm:text-xs text-ink disabled:opacity-50",
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
											value: "ACTIVE",
											children: "Active"
										}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
											value: "DISABLED",
											children: "Disabled"
										})]
									})]
								})
							]
						}),
						role === "ADMIN" ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "p-3.5 rounded-xl border border-hairline bg-surface-2/50 flex items-start gap-2.5 text-xs text-ink-muted",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(ShieldCheck, {
								className: "h-4 w-4 text-ink shrink-0 mt-0.5",
								"aria-hidden": "true"
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Admins automatically have full access to all groups, settings, and router controls." })]
						}) : /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "space-y-2.5",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "flex flex-wrap items-center justify-between gap-2",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "text-xs font-medium text-ink",
									children: [
										"Group Access",
										" ",
										/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
											className: "text-ink-subtle font-normal tabular-nums",
											children: [
												"(",
												assignedCount,
												" of ",
												groups.length,
												")"
											]
										})
									]
								}), groups.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "inline-flex items-center p-0.5 rounded-lg border border-hairline bg-surface-2 text-[11px]",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
										type: "button",
										onClick: () => setGroupFilter("all"),
										className: `px-2.5 py-1 rounded-md font-medium transition-colors ${groupFilter === "all" ? "bg-surface text-ink shadow-xs" : "text-ink-muted hover:text-ink"}`,
										children: [
											"All (",
											groups.length,
											")"
										]
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
										type: "button",
										onClick: () => setGroupFilter("assigned"),
										className: `px-2.5 py-1 rounded-md font-medium transition-colors ${groupFilter === "assigned" ? "bg-surface text-ink shadow-xs" : "text-ink-muted hover:text-ink"}`,
										children: [
											"Assigned (",
											assignedCount,
											")"
										]
									})]
								})]
							}), groups.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
								className: "p-4 rounded-xl border border-hairline bg-canvas text-xs text-ink-subtle text-center",
								children: "No groups created yet."
							}) : /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "flex flex-col sm:flex-row sm:items-center gap-2",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "relative flex-1",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Search, {
										className: "h-3.5 w-3.5 text-ink-subtle absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none",
										"aria-hidden": "true"
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
										type: "search",
										value: groupQuery,
										onChange: (e) => setGroupQuery(e.target.value),
										placeholder: "Search groups…",
										"aria-label": "Search groups",
										className: "w-full h-10 sm:h-8 pl-8 pr-3 rounded-xl border border-hairline-strong bg-canvas text-xs text-ink placeholder:text-ink-subtle"
									})]
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "flex items-center gap-1.5 text-[11px] shrink-0",
									children: [
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
											type: "button",
											disabled: filteredGroups.length === 0,
											onClick: () => setBulkPermission("VIEW"),
											className: "h-8 px-2.5 rounded-lg border border-hairline bg-surface text-ink-muted hover:text-ink hover:bg-surface-hover disabled:opacity-40 whitespace-nowrap",
											children: "View all"
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
											type: "button",
											disabled: filteredGroups.length === 0,
											onClick: () => setBulkPermission("MANAGE"),
											className: "h-8 px-2.5 rounded-lg border border-hairline bg-surface text-ink-muted hover:text-ink hover:bg-surface-hover disabled:opacity-40 whitespace-nowrap",
											children: "Manage all"
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
											type: "button",
											disabled: filteredGroups.length === 0,
											onClick: () => setBulkPermission("NONE"),
											className: "h-8 px-2.5 rounded-lg border border-hairline bg-surface text-ink-muted hover:text-ink hover:bg-surface-hover disabled:opacity-40 whitespace-nowrap",
											children: "Clear"
										})
									]
								})]
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
								className: "max-h-56 overflow-y-auto rounded-xl border border-hairline bg-canvas divide-y divide-hairline",
								children: filteredGroups.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
									className: "p-4 text-center text-xs text-ink-subtle",
									children: "No matching groups."
								}) : filteredGroups.map((g) => {
									const currentLevel = perms[g.id] ?? "NONE";
									return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "px-3 py-2 flex items-center justify-between gap-2.5",
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
											className: "text-xs font-medium text-ink truncate min-w-0",
											children: g.name
										}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
											role: "group",
											"aria-label": `${g.name} permission`,
											className: "inline-flex items-center p-0.5 rounded-lg border border-hairline bg-surface-2 shrink-0",
											children: [
												{
													value: "NONE",
													label: "None"
												},
												{
													value: "VIEW",
													label: "View"
												},
												{
													value: "MANAGE",
													label: "Manage"
												}
											].map((opt) => {
												const active = currentLevel === opt.value;
												return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
													type: "button",
													onClick: () => setPerms((prev) => ({
														...prev,
														[g.id]: opt.value
													})),
													className: `h-7 sm:h-6 px-2.5 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap ${active ? "bg-accent text-on-accent" : "text-ink-muted hover:text-ink"}`,
													children: opt.label
												}, opt.value);
											})
										})]
									}, g.id);
								})
							})] })]
						})
					]
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "px-5 py-3.5 border-t border-hairline bg-surface-2/40 flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pb-safe-sheet sm:pb-3.5 shrink-0",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
						type: "button",
						disabled: submitting,
						onClick: onClose,
						className: "h-11 sm:h-9 px-4 rounded-xl border border-hairline-strong bg-surface text-xs font-medium text-ink hover:bg-surface-hover disabled:opacity-40",
						children: "Cancel"
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
						type: "submit",
						disabled: submitting || !isEditing && !email.trim(),
						className: "h-11 sm:h-9 px-4 rounded-xl bg-accent text-on-accent text-xs font-semibold hover:bg-accent-hover disabled:opacity-35 disabled:cursor-not-allowed",
						children: submitting ? isEditing ? "Saving…" : "Inviting…" : isEditing ? "Save Changes" : "Add Account"
					})]
				})]
			})]
		})]
	});
};
// src/pages/SettingsPage.tsx
function summarizeGroupAccess(acc, groups) {
	if (acc.role === "ADMIN") return "All groups";
	const groupNameMap = new Map(groups.map((g) => [g.id, g.name]));
	const activePerms = acc.groupPermissions.filter((p) => (p.permission === "VIEW" || p.permission === "MANAGE") && groupNameMap.has(p.groupId));
	if (activePerms.length === 0) return "No group access";
	if (activePerms.length <= 2) return activePerms.map((p) => `${groupNameMap.get(p.groupId) ?? p.groupName ?? "Group"} (${p.permission === "MANAGE" ? "Manage" : "View"})`).join(", ");
	const manageCount = activePerms.filter((p) => p.permission === "MANAGE").length;
	const viewCount = activePerms.length - manageCount;
	const parts = [];
	if (manageCount > 0) parts.push(`${manageCount} Manage`);
	if (viewCount > 0) parts.push(`${viewCount} View`);
	return `${activePerms.length} groups (${parts.join(", ")})`;
}
var SettingsPage = ({ currentAccount, initialData, onDraftStateChange, onNotify, onInvalidate }) => {
	const [accounts, setAccounts] = (0, import_react.useState)(initialData.accounts);
	const [groups, setGroups] = (0, import_react.useState)(initialData.groups);
	const [settings, setSettings] = (0, import_react.useState)(initialData.settings);
	const [templateDraft, setTemplateDraft] = (0, import_react.useState)(initialData.settings.baseFirewallTemplate);
	const [savingSettings, setSavingSettings] = (0, import_react.useState)(false);
	const draftStateRef = (0, import_react.useRef)(initialData.draftState);
	const allowAllPendingRef = (0, import_react.useRef)(0);
	const allowAllSeqRef = (0, import_react.useRef)(0);
	const allowAllQueueRef = (0, import_react.useRef)(Promise.resolve());
	const [accountSearch, setAccountSearch] = (0, import_react.useState)("");
	const [accountModalOpen, setAccountModalOpen] = (0, import_react.useState)(false);
	const [editingAccount, setEditingAccount] = (0, import_react.useState)(null);
	const [deletingAccountId, setDeletingAccountId] = (0, import_react.useState)(null);
	const [accountPendingDelete, setAccountPendingDelete] = (0, import_react.useState)(null);
	(0, import_react.useEffect)(() => {
		setAccounts(initialData.accounts);
		setGroups(initialData.groups);
		if (allowAllPendingRef.current === 0) {
			setSettings(initialData.settings);
			setTemplateDraft(initialData.settings.baseFirewallTemplate);
			draftStateRef.current = initialData.draftState;
		}
	}, [initialData]);
	(0, import_react.useEffect)(() => {
		if (!accountPendingDelete) return;
		const onKeyDown = (e) => {
			if (e.key === "Escape" && deletingAccountId !== accountPendingDelete.id) setAccountPendingDelete(null);
		};
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [accountPendingDelete, deletingAccountId]);
	const activeAdminCount = (0, import_react.useMemo)(() => accounts.filter((a) => a.role === "ADMIN" && a.status === "ACTIVE").length, [accounts]);
	const filteredAccounts = (0, import_react.useMemo)(() => {
		const q = accountSearch.trim().toLowerCase();
		if (!q) return accounts;
		return accounts.filter((a) => a.name.toLowerCase().includes(q) || a.email.toLowerCase().includes(q));
	}, [accounts, accountSearch]);
	const handleToggleAllowAll = (nextAllowAll) => {
		const seq = ++allowAllSeqRef.current;
		allowAllPendingRef.current += 1;
		setSettings((curr) => ({
			...curr,
			allowAllMode: nextAllowAll
		}));
		const optimisticDraft = {
			...draftStateRef.current,
			allowAllMode: nextAllowAll
		};
		draftStateRef.current = optimisticDraft;
		onDraftStateChange(optimisticDraft);
		allowAllQueueRef.current = allowAllQueueRef.current.catch(() => {}).then(async () => {
			try {
				const res = await api.updateAdminSettings({ allowAllMode: nextAllowAll });
				if (allowAllSeqRef.current === seq) {
					setSettings(res.settings);
					draftStateRef.current = res.draftState;
					onDraftStateChange(res.draftState);
					onNotify(`Allow All Mode ${nextAllowAll ? "enabled" : "disabled"}`);
				}
			} catch (err) {
				if (allowAllSeqRef.current === seq) {
					setSettings((curr) => ({
						...curr,
						allowAllMode: !nextAllowAll
					}));
					const revertedDraft = {
						...draftStateRef.current,
						allowAllMode: !nextAllowAll
					};
					draftStateRef.current = revertedDraft;
					onDraftStateChange(revertedDraft);
					onNotify(err instanceof ApiError ? err.message : "Failed to update Allow All Mode", "error");
				}
			} finally {
				allowAllPendingRef.current = Math.max(0, allowAllPendingRef.current - 1);
			}
		});
	};
	const handleSaveTemplate = async () => {
		setSavingSettings(true);
		try {
			const res = await api.updateAdminSettings({ baseFirewallTemplate: templateDraft });
			setSettings(res.settings);
			draftStateRef.current = res.draftState;
			onDraftStateChange(res.draftState);
			onNotify("Saved firewall template");
		} catch (err) {
			onNotify(err instanceof ApiError ? err.message : "Failed to save template", "error");
		} finally {
			setSavingSettings(false);
		}
	};
	const handleConfirmDeleteAccount = async () => {
		if (!accountPendingDelete) return;
		const target = accountPendingDelete;
		setDeletingAccountId(target.id);
		try {
			await api.deleteAccount(target.id);
			setAccounts((curr) => curr.filter((a) => a.id !== target.id));
			setAccountPendingDelete(null);
			onNotify(`Deleted ${target.email}`);
		} catch (err) {
			onNotify(err instanceof ApiError ? err.message : "Failed to delete account", "error");
		} finally {
			setDeletingAccountId(null);
		}
	};
	const templateDirty = templateDraft !== settings.baseFirewallTemplate;
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "space-y-6",
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h1", {
				className: "hidden lg:block text-2xl font-semibold tracking-tight text-ink",
				children: "Settings"
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("section", {
				className: "rounded-2xl card-surface p-4 sm:p-5 flex items-center justify-between gap-4",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "space-y-1 min-w-0",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "flex items-center gap-2",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(ShieldAlert, {
							className: "h-4 w-4 text-ink-muted shrink-0",
							"aria-hidden": "true"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", {
							className: "text-sm font-semibold text-ink",
							children: "Allow All Mode"
						})]
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
						className: "text-xs text-ink-muted",
						children: "Bypass allowlists and grant internet access to all LAN devices."
					})]
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "flex items-center gap-3 shrink-0",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
						className: `hidden sm:inline text-xs font-medium ${settings.allowAllMode ? "text-status-warn" : "text-ink-subtle"}`,
						children: settings.allowAllMode ? "On" : "Off"
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(ToggleSwitch, {
						checked: settings.allowAllMode,
						onChange: (next) => handleToggleAllowAll(next),
						label: "Toggle Allow All Mode"
					})]
				})]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("section", {
				className: "rounded-2xl card-surface overflow-hidden",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "px-4 sm:px-5 py-3.5 border-b border-hairline flex flex-wrap items-center justify-between gap-3",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "flex items-baseline gap-2",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", {
							className: "text-sm font-semibold text-ink",
							children: "Accounts"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
							className: "text-xs text-ink-subtle tabular-nums",
							children: accounts.length
						})]
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "flex items-center gap-2 w-full sm:w-auto",
						children: [accounts.length > 4 && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "relative flex-1 sm:w-48",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Search, {
								className: "h-3.5 w-3.5 text-ink-subtle absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none",
								"aria-hidden": "true"
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
								type: "search",
								value: accountSearch,
								onChange: (e) => setAccountSearch(e.target.value),
								placeholder: "Search accounts…",
								"aria-label": "Search accounts",
								className: "w-full h-9 pl-8 pr-3 rounded-xl border border-hairline-strong bg-canvas text-xs text-ink placeholder:text-ink-subtle"
							})]
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
							type: "button",
							onClick: () => {
								setEditingAccount(null);
								setAccountModalOpen(true);
							},
							className: "h-9 px-3.5 rounded-xl bg-accent text-on-accent text-xs font-semibold hover:bg-accent-hover inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 ml-auto sm:ml-0",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Plus, {
								className: "h-3.5 w-3.5",
								"aria-hidden": "true"
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Add Account" })]
						})]
					})]
				}), filteredAccounts.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
					className: "p-8 text-center text-xs text-ink-muted",
					children: "No matching accounts."
				}) : /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
					className: "hidden md:block overflow-x-auto",
					children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("table", {
						className: "w-full text-left border-collapse text-xs",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("thead", { children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("tr", {
							className: "border-b border-hairline bg-surface-2/60 text-ink-muted",
							children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
									className: "py-3 px-4 font-medium",
									children: "Account"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
									className: "py-3 px-4 font-medium",
									children: "Role"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
									className: "py-3 px-4 font-medium",
									children: "Status"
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
							className: "divide-y divide-hairline",
							children: filteredAccounts.map((acc) => {
								const isSelf = acc.id === currentAccount.id;
								const isLastActiveAdmin = acc.role === "ADMIN" && acc.status === "ACTIVE" && activeAdminCount <= 1;
								return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("tr", {
									className: "hover:bg-surface-2/40",
									children: [
										/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("td", {
											className: "py-3 px-4 whitespace-nowrap",
											children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
												className: "font-medium text-ink",
												children: [
													acc.name,
													" ",
													isSelf && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
														className: "text-ink-subtle font-normal",
														children: "(You)"
													})
												]
											}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
												className: "font-mono text-[11px] text-ink-subtle",
												children: acc.email
											})]
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
											className: "py-3 px-4 whitespace-nowrap text-ink",
											children: acc.role === "ADMIN" ? "Admin" : "Member"
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
											className: "py-3 px-4 whitespace-nowrap",
											children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
												className: `font-medium ${acc.status === "ACTIVE" ? "text-status-ok" : "text-ink-subtle"}`,
												children: acc.status === "ACTIVE" ? "Active" : "Disabled"
											})
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
											className: "py-3 px-4 text-ink-muted max-w-xs truncate",
											children: summarizeGroupAccess(acc, groups)
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
											className: "py-3 px-4 text-right whitespace-nowrap",
											children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
												className: "inline-flex items-center gap-1.5",
												children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
													type: "button",
													onClick: () => {
														setEditingAccount(acc);
														setAccountModalOpen(true);
													},
													className: "h-8 px-3 rounded-lg border border-hairline-strong bg-canvas text-xs font-medium text-ink hover:bg-surface-hover inline-flex items-center gap-1.5",
													children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Pencil, {
														className: "h-3 w-3",
														"aria-hidden": "true"
													}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Edit" })]
												}), !isSelf && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
													type: "button",
													disabled: deletingAccountId === acc.id || isLastActiveAdmin,
													onClick: () => setAccountPendingDelete(acc),
													title: isLastActiveAdmin ? "Cannot delete the last active ADMIN account" : `Delete account ${acc.email}`,
													"aria-label": `Delete account ${acc.email}`,
													className: "h-8 w-8 inline-flex items-center justify-center rounded-lg text-ink-muted hover:text-status-err hover:bg-surface-hover disabled:opacity-30 disabled:cursor-not-allowed",
													children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Trash2, {
														className: "h-3.5 w-3.5",
														"aria-hidden": "true"
													})
												})]
											})
										})
									]
								}, acc.id);
							})
						})]
					})
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
					className: "md:hidden divide-y divide-hairline",
					children: filteredAccounts.map((acc) => {
						const isSelf = acc.id === currentAccount.id;
						const isLastActiveAdmin = acc.role === "ADMIN" && acc.status === "ACTIVE" && activeAdminCount <= 1;
						return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "p-4 space-y-2.5",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "flex items-start justify-between gap-2",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "min-w-0",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "text-sm font-semibold text-ink truncate",
										children: [
											acc.name,
											" ",
											isSelf && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
												className: "text-ink-subtle font-normal",
												children: "(You)"
											})
										]
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
										className: "font-mono text-xs text-ink-subtle truncate",
										children: acc.email
									})]
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "flex items-center gap-1 shrink-0",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
										type: "button",
										onClick: () => {
											setEditingAccount(acc);
											setAccountModalOpen(true);
										},
										className: "h-9 px-3 rounded-xl border border-hairline-strong bg-canvas text-xs font-medium text-ink active:bg-surface-hover inline-flex items-center gap-1.5",
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Pencil, {
											className: "h-3 w-3",
											"aria-hidden": "true"
										}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Edit" })]
									}), !isSelf && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
										type: "button",
										disabled: deletingAccountId === acc.id || isLastActiveAdmin,
										onClick: () => setAccountPendingDelete(acc),
										"aria-label": `Delete account ${acc.email}`,
										className: "h-9 w-9 inline-flex items-center justify-center rounded-xl text-ink-muted hover:text-status-err active:bg-surface-hover disabled:opacity-30 disabled:cursor-not-allowed shrink-0",
										children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Trash2, {
											className: "h-4 w-4",
											"aria-hidden": "true"
										})
									})]
								})]
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs",
								children: [
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
										className: "font-medium text-ink",
										children: acc.role === "ADMIN" ? "Admin" : "Member"
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
										"aria-hidden": "true",
										className: "text-ink-subtle",
										children: "·"
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
										className: `font-medium ${acc.status === "ACTIVE" ? "text-status-ok" : "text-ink-subtle"}`,
										children: acc.status === "ACTIVE" ? "Active" : "Disabled"
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
										"aria-hidden": "true",
										className: "text-ink-subtle",
										children: "·"
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
										className: "text-ink-muted truncate",
										children: summarizeGroupAccess(acc, groups)
									})
								]
							})]
						}, acc.id);
					})
				})] })]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("section", {
				className: "rounded-2xl card-surface overflow-hidden",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "px-4 sm:px-5 py-3.5 border-b border-hairline flex flex-col sm:flex-row sm:items-center justify-between gap-3",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "flex items-baseline gap-2.5",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", {
							className: "text-sm font-semibold text-ink",
							children: "Base Firewall Template"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
							className: "text-xs font-mono text-ink-subtle tabular-nums",
							children: [templateDraft.split("\n").length, " lines"]
						})]
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "flex items-center gap-2 shrink-0",
						children: [templateDirty && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
							type: "button",
							onClick: () => setTemplateDraft(settings.baseFirewallTemplate),
							className: "flex-1 sm:flex-none h-10 sm:h-8 px-3.5 rounded-xl border border-hairline bg-canvas text-xs font-medium text-ink hover:bg-surface-hover whitespace-nowrap",
							children: "Revert"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
							type: "button",
							disabled: !templateDirty || savingSettings,
							onClick: () => void handleSaveTemplate(),
							className: "flex-1 sm:flex-none h-10 sm:h-8 px-3.5 rounded-xl bg-accent text-on-accent text-xs font-semibold hover:bg-accent-hover disabled:opacity-35 disabled:cursor-not-allowed inline-flex items-center justify-center gap-1.5 whitespace-nowrap",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Save, {
								className: "h-3.5 w-3.5",
								"aria-hidden": "true"
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Save" })]
						})]
					})]
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
					className: "p-4",
					children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("textarea", {
						"aria-label": "Base Firewall Template",
						rows: 12,
						spellCheck: false,
						value: templateDraft,
						onChange: (e) => setTemplateDraft(e.target.value),
						className: "w-full rounded-xl border border-hairline-strong bg-canvas p-3.5 font-mono text-xs leading-6 text-ink focus:border-ink"
					})
				})]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)(AccountModal, {
				open: accountModalOpen,
				account: editingAccount,
				currentAccountId: currentAccount.id,
				activeAdminCount,
				groups,
				onClose: () => setAccountModalOpen(false),
				onSaved: async (message) => {
					onNotify(message);
					await onInvalidate();
				}
			}),
			accountPendingDelete && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
					className: "fixed inset-0 bg-black/60 backdrop-blur-[2px]",
					onClick: () => {
						if (deletingAccountId !== accountPendingDelete.id) setAccountPendingDelete(null);
					},
					"aria-hidden": "true"
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					role: "dialog",
					"aria-modal": "true",
					"aria-labelledby": "delete-account-title",
					className: "relative z-10 w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl float-surface p-5 sm:p-6 pb-safe-sheet space-y-5",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "flex items-start justify-between gap-3",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "space-y-1",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", {
									id: "delete-account-title",
									className: "text-base font-semibold text-ink",
									children: "Delete account?"
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
									className: "text-xs font-mono text-ink-subtle break-all",
									children: [
										accountPendingDelete.name,
										" (",
										accountPendingDelete.email,
										")"
									]
								})]
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
								type: "button",
								disabled: deletingAccountId === accountPendingDelete.id,
								onClick: () => setAccountPendingDelete(null),
								"aria-label": "Close delete confirmation",
								className: "h-9 w-9 -mr-1.5 -mt-1 inline-flex items-center justify-center rounded-full text-ink-muted hover:text-ink hover:bg-surface-hover shrink-0",
								children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(X, {
									className: "h-4 w-4",
									"aria-hidden": "true"
								})
							})]
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
							className: "text-xs text-ink-muted leading-relaxed",
							children: "This account will lose access immediately and cannot sign in unless invited again. Past audit logs, published config versions, and draft history will remain preserved with their name label."
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "flex flex-col-reverse sm:flex-row sm:justify-end gap-2",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
								type: "button",
								disabled: deletingAccountId === accountPendingDelete.id,
								onClick: () => setAccountPendingDelete(null),
								className: "h-11 sm:h-9 px-4 rounded-xl border border-hairline-strong bg-canvas text-xs font-medium text-ink hover:bg-surface-hover",
								children: "Cancel"
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
								type: "button",
								disabled: deletingAccountId === accountPendingDelete.id,
								onClick: () => void handleConfirmDeleteAccount(),
								className: "h-11 sm:h-9 px-4 rounded-xl bg-status-err text-white text-xs font-semibold hover:opacity-90 disabled:opacity-40",
								children: deletingAccountId === accountPendingDelete.id ? "Deleting…" : "Delete Account"
							})]
						})
					]
				})]
			})
		]
	});
};
// src/routes/_authed/settings.tsx?tsr-split=component
function SettingsRouteComponent() {
	const data = Route.useLoaderData();
	const { account, setDraftState, notify, invalidateRoutes } = useAppContext();
	if (!account) return null;
	return /* @__PURE__ */ (0, import_jsx_runtime.jsx)(SettingsPage, {
		currentAccount: account,
		initialData: data,
		onDraftStateChange: setDraftState,
		onNotify: notify,
		onInvalidate: invalidateRoutes
	});
}
export { SettingsRouteComponent as component };
