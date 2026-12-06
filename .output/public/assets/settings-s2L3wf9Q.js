import { S as __toESM, b as require_jsx_runtime, m as api, p as ApiError, t as Route, u as useAppContext, x as require_react } from "./index-BJB6IE46.js";
import { n as Plus, t as Trash2 } from "./trash-2-DuJrmxyz.js";
import { t as createLucideIcon } from "./createLucideIcon-L0-koBsf.js";
import { t as ShieldAlert } from "./shield-alert-D7GIElO0.js";
import { t as X } from "./x-Bg9x5zrD.js";
import { t as ToggleSwitch } from "./ToggleSwitch-DJ31aICx.js";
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
// src/pages/SettingsPage.tsx
var import_react = /* @__PURE__ */ __toESM(require_react(), 1);
var import_jsx_runtime = require_jsx_runtime();
function buildPermMatrix(accounts, groups) {
	const matrix = {};
	for (const acc of accounts) {
		const row = {};
		for (const g of groups) {
			const found = acc.groupPermissions.find((p) => p.groupId === g.id);
			row[g.id] = found ? found.permission : "NONE";
		}
		matrix[acc.id] = row;
	}
	return matrix;
}
var SettingsPage = ({ currentAccount, initialData, onDraftStateChange, onNotify, onInvalidate }) => {
	const [accounts, setAccounts] = (0, import_react.useState)(initialData.accounts);
	const [groups, setGroups] = (0, import_react.useState)(initialData.groups);
	const [settings, setSettings] = (0, import_react.useState)(initialData.settings);
	const [templateDraft, setTemplateDraft] = (0, import_react.useState)(initialData.settings.baseFirewallTemplate);
	const [savingSettings, setSavingSettings] = (0, import_react.useState)(false);
	const [inviteEmail, setInviteEmail] = (0, import_react.useState)("");
	const [inviteName, setInviteName] = (0, import_react.useState)("");
	const [inviteRole, setInviteRole] = (0, import_react.useState)("MEMBER");
	const [invitePerms, setInvitePerms] = (0, import_react.useState)({});
	const [inviting, setInviting] = (0, import_react.useState)(false);
	const [permMatrix, setPermMatrix] = (0, import_react.useState)(() => buildPermMatrix(initialData.accounts, initialData.groups));
	const [busyAccountId, setBusyAccountId] = (0, import_react.useState)(null);
	const [accountPendingDelete, setAccountPendingDelete] = (0, import_react.useState)(null);
	(0, import_react.useEffect)(() => {
		setAccounts(initialData.accounts);
		setGroups(initialData.groups);
		setSettings(initialData.settings);
		setTemplateDraft(initialData.settings.baseFirewallTemplate);
		setPermMatrix(buildPermMatrix(initialData.accounts, initialData.groups));
	}, [initialData]);
	(0, import_react.useEffect)(() => {
		if (!accountPendingDelete) return;
		const onKeyDown = (e) => {
			if (e.key === "Escape" && busyAccountId !== accountPendingDelete.id) setAccountPendingDelete(null);
		};
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [accountPendingDelete, busyAccountId]);
	const activeAdminCount = (0, import_react.useMemo)(() => accounts.filter((a) => a.role === "ADMIN" && a.status === "ACTIVE").length, [accounts]);
	const handleToggleAllowAll = async (nextAllowAll) => {
		setSavingSettings(true);
		try {
			const res = await api.updateAdminSettings({ allowAllMode: nextAllowAll });
			setSettings(res.settings);
			onDraftStateChange(res.draftState);
			onNotify(`Allow All Mode ${nextAllowAll ? "enabled" : "disabled"}`);
			onInvalidate();
		} catch (err) {
			onNotify(err instanceof ApiError ? err.message : "Failed to update Allow All Mode", "error");
		} finally {
			setSavingSettings(false);
		}
	};
	const handleSaveTemplate = async () => {
		setSavingSettings(true);
		try {
			const res = await api.updateAdminSettings({ baseFirewallTemplate: templateDraft });
			setSettings(res.settings);
			onDraftStateChange(res.draftState);
			onNotify("Saved firewall template");
			onInvalidate();
		} catch (err) {
			onNotify(err instanceof ApiError ? err.message : "Failed to save template", "error");
		} finally {
			setSavingSettings(false);
		}
	};
	const handleInviteSubmit = async (e) => {
		e.preventDefault();
		if (!inviteEmail.trim()) return;
		setInviting(true);
		try {
			const permissions = inviteRole === "MEMBER" ? Object.entries(invitePerms).filter(([, level]) => level === "VIEW" || level === "MANAGE").map(([groupId, permission]) => ({
				groupId,
				permission
			})) : [];
			const emailToInvite = inviteEmail.trim();
			await api.inviteAccount({
				email: emailToInvite,
				name: inviteName.trim() || void 0,
				role: inviteRole,
				permissions
			});
			setInviteEmail("");
			setInviteName("");
			setInviteRole("MEMBER");
			setInvitePerms({});
			onNotify(`Invited ${emailToInvite}`);
			await onInvalidate();
		} catch (err) {
			onNotify(err instanceof ApiError ? err.message : "Failed to invite account", "error");
		} finally {
			setInviting(false);
		}
	};
	const handleSaveAccount = async (acc, overrides) => {
		setBusyAccountId(acc.id);
		try {
			const role = overrides?.role ?? acc.role;
			const status = overrides?.status ?? acc.status;
			const row = permMatrix[acc.id] ?? {};
			const permissions = role === "MEMBER" ? Object.entries(row).filter(([, level]) => level === "VIEW" || level === "MANAGE").map(([groupId, permission]) => ({
				groupId,
				permission
			})) : [];
			await api.updateAccount(acc.id, {
				role,
				status,
				permissions
			});
			onNotify(`Updated ${acc.email}`);
			await onInvalidate();
		} catch (err) {
			onNotify(err instanceof ApiError ? err.message : "Failed to update account", "error");
		} finally {
			setBusyAccountId(null);
		}
	};
	const handleConfirmDeleteAccount = async () => {
		if (!accountPendingDelete) return;
		const target = accountPendingDelete;
		setBusyAccountId(target.id);
		try {
			await api.deleteAccount(target.id);
			setAccountPendingDelete(null);
			onNotify(`Deleted ${target.email}`);
			await onInvalidate();
		} catch (err) {
			onNotify(err instanceof ApiError ? err.message : "Failed to delete account", "error");
		} finally {
			setBusyAccountId(null);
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
						disabled: savingSettings,
						onChange: (next) => void handleToggleAllowAll(next),
						label: "Toggle Allow All Mode"
					})]
				})]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("section", {
				className: "rounded-2xl card-surface overflow-hidden",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "px-4 sm:px-5 py-3.5 border-b border-hairline flex items-center justify-between",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", {
							className: "text-sm font-semibold text-ink",
							children: "Accounts"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
							className: "text-xs text-ink-subtle tabular-nums",
							children: accounts.length
						})]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("form", {
						onSubmit: handleInviteSubmit,
						className: "p-4 sm:p-5 border-b border-hairline bg-surface-2/40 space-y-4",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "grid grid-cols-1 sm:grid-cols-12 gap-3",
								children: [
									/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "sm:col-span-5 space-y-1",
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("label", {
											htmlFor: "invite-email",
											className: "block text-xs font-medium text-ink-muted",
											children: "Email"
										}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
											id: "invite-email",
											type: "email",
											required: true,
											value: inviteEmail,
											onChange: (e) => setInviteEmail(e.target.value),
											placeholder: "user@gmail.com",
											className: "w-full h-11 sm:h-9 rounded-xl border border-hairline-strong bg-canvas px-3 text-sm sm:text-xs text-ink placeholder:text-ink-subtle"
										})]
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "sm:col-span-3 space-y-1",
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("label", {
											htmlFor: "invite-name",
											className: "block text-xs font-medium text-ink-muted",
											children: "Name"
										}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
											id: "invite-name",
											type: "text",
											value: inviteName,
											onChange: (e) => setInviteName(e.target.value),
											placeholder: "Optional",
											className: "w-full h-11 sm:h-9 rounded-xl border border-hairline-strong bg-canvas px-3 text-sm sm:text-xs text-ink placeholder:text-ink-subtle"
										})]
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "sm:col-span-2 space-y-1",
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("label", {
											htmlFor: "invite-role",
											className: "block text-xs font-medium text-ink-muted",
											children: "Role"
										}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("select", {
											id: "invite-role",
											value: inviteRole,
											onChange: (e) => setInviteRole(e.target.value),
											className: "w-full h-11 sm:h-9 rounded-xl border border-hairline-strong bg-canvas px-2.5 text-sm sm:text-xs text-ink",
											children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
												value: "MEMBER",
												children: "Member"
											}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
												value: "ADMIN",
												children: "Admin"
											})]
										})]
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
										className: "hidden sm:flex sm:col-span-2 items-end",
										children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
											type: "submit",
											disabled: inviting || !inviteEmail.trim(),
											className: "w-full h-9 px-3 rounded-xl bg-accent text-on-accent text-xs font-semibold hover:bg-accent-hover disabled:opacity-35 disabled:cursor-not-allowed inline-flex items-center justify-center gap-1.5 whitespace-nowrap",
											children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Plus, {
												className: "h-3.5 w-3.5",
												"aria-hidden": "true"
											}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: inviting ? "Inviting…" : "Invite" })]
										})
									})
								]
							}),
							inviteRole === "MEMBER" && groups.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "grid grid-cols-1 sm:flex sm:flex-wrap sm:items-center gap-2.5 pt-1",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
									className: "text-xs text-ink-subtle",
									children: "Group access:"
								}), groups.map((g) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", {
									className: "flex items-center justify-between sm:inline-flex gap-2 text-xs text-ink",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
										className: "text-ink-muted truncate",
										children: g.name
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("select", {
										"aria-label": `Initial permission for ${g.name}`,
										value: invitePerms[g.id] ?? "NONE",
										onChange: (e) => setInvitePerms((prev) => ({
											...prev,
											[g.id]: e.target.value
										})),
										className: "h-9 sm:h-8 rounded-lg border border-hairline-strong bg-canvas px-2.5 text-xs text-ink",
										children: [
											/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
												value: "NONE",
												children: "None"
											}),
											/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
												value: "VIEW",
												children: "View"
											}),
											/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
												value: "MANAGE",
												children: "Manage"
											})
										]
									})]
								}, g.id))]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
								type: "submit",
								disabled: inviting || !inviteEmail.trim(),
								className: "sm:hidden w-full h-12 px-4 rounded-xl bg-accent text-on-accent text-sm font-semibold hover:bg-accent-hover disabled:opacity-35 disabled:cursor-not-allowed inline-flex items-center justify-center gap-1.5 whitespace-nowrap",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Plus, {
									className: "h-4 w-4",
									"aria-hidden": "true"
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: inviting ? "Inviting…" : "Invite" })]
							})
						]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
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
									groups.map((g) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
										className: "py-3 px-3 font-medium whitespace-nowrap",
										children: g.name
									}, g.id)),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
										className: "py-3 px-4 font-medium text-right",
										children: "Actions"
									})
								]
							}) }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("tbody", {
								className: "divide-y divide-hairline",
								children: accounts.map((acc) => {
									const isSelf = acc.id === currentAccount.id;
									const isLastActiveAdmin = acc.role === "ADMIN" && acc.status === "ACTIVE" && activeAdminCount <= 1;
									const rowPerms = permMatrix[acc.id] ?? {};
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
												className: "py-3 px-4 whitespace-nowrap",
												children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("select", {
													"aria-label": `Role for ${acc.email}`,
													disabled: busyAccountId === acc.id || isSelf,
													value: acc.role,
													onChange: (e) => void handleSaveAccount(acc, { role: e.target.value }),
													className: "h-8 rounded-lg border border-hairline-strong bg-canvas px-2 text-xs text-ink disabled:opacity-50",
													children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
														value: "ADMIN",
														children: "Admin"
													}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
														value: "MEMBER",
														children: "Member"
													})]
												})
											}),
											/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
												className: "py-3 px-4 whitespace-nowrap",
												children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("select", {
													"aria-label": `Status for ${acc.email}`,
													disabled: busyAccountId === acc.id || isSelf,
													value: acc.status,
													onChange: (e) => void handleSaveAccount(acc, { status: e.target.value }),
													className: "h-8 rounded-lg border border-hairline-strong bg-canvas px-2 text-xs text-ink disabled:opacity-50",
													children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
														value: "ACTIVE",
														children: "Active"
													}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
														value: "DISABLED",
														children: "Disabled"
													})]
												})
											}),
											groups.map((g) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
												className: "py-3 px-3 whitespace-nowrap",
												children: acc.role === "ADMIN" ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
													className: "text-ink-subtle",
													children: "Full"
												}) : /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("select", {
													"aria-label": `${g.name} permission for ${acc.email}`,
													disabled: busyAccountId === acc.id,
													value: rowPerms[g.id] ?? "NONE",
													onChange: (e) => {
														const nextLevel = e.target.value;
														setPermMatrix((prev) => ({
															...prev,
															[acc.id]: {
																...prev[acc.id] ?? {},
																[g.id]: nextLevel
															}
														}));
													},
													className: "h-8 rounded-lg border border-hairline-strong bg-canvas px-2 text-xs text-ink",
													children: [
														/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
															value: "NONE",
															children: "None"
														}),
														/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
															value: "VIEW",
															children: "View"
														}),
														/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
															value: "MANAGE",
															children: "Manage"
														})
													]
												})
											}, g.id)),
											/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
												className: "py-3 px-4 text-right whitespace-nowrap",
												children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
													className: "inline-flex items-center gap-1.5",
													children: [acc.role === "MEMBER" && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
														type: "button",
														disabled: busyAccountId === acc.id,
														onClick: () => void handleSaveAccount(acc),
														className: "h-8 px-3 rounded-lg border border-hairline-strong bg-canvas text-xs font-medium text-ink hover:bg-surface-hover",
														children: "Save"
													}), !isSelf && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
														type: "button",
														disabled: busyAccountId === acc.id || isLastActiveAdmin,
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
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
						className: "md:hidden divide-y divide-hairline",
						children: accounts.map((acc) => {
							const isSelf = acc.id === currentAccount.id;
							const isLastActiveAdmin = acc.role === "ADMIN" && acc.status === "ACTIVE" && activeAdminCount <= 1;
							const rowPerms = permMatrix[acc.id] ?? {};
							return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "p-4 space-y-3.5",
								children: [
									/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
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
										}), !isSelf && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
											type: "button",
											disabled: busyAccountId === acc.id || isLastActiveAdmin,
											onClick: () => setAccountPendingDelete(acc),
											"aria-label": `Delete account ${acc.email}`,
											className: "h-10 w-10 -mr-1.5 -mt-1 inline-flex items-center justify-center rounded-xl text-ink-muted hover:text-status-err active:bg-surface-hover disabled:opacity-30 disabled:cursor-not-allowed shrink-0",
											children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Trash2, {
												className: "h-4 w-4",
												"aria-hidden": "true"
											})
										})]
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "grid grid-cols-2 gap-2.5",
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
											className: "space-y-1",
											children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
												className: "text-[11px] text-ink-subtle",
												children: "Role"
											}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("select", {
												"aria-label": `Role for ${acc.email}`,
												disabled: busyAccountId === acc.id || isSelf,
												value: acc.role,
												onChange: (e) => void handleSaveAccount(acc, { role: e.target.value }),
												className: "w-full h-11 rounded-xl border border-hairline-strong bg-canvas px-3 text-xs text-ink disabled:opacity-50",
												children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
													value: "ADMIN",
													children: "Admin"
												}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
													value: "MEMBER",
													children: "Member"
												})]
											})]
										}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
											className: "space-y-1",
											children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
												className: "text-[11px] text-ink-subtle",
												children: "Status"
											}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("select", {
												"aria-label": `Status for ${acc.email}`,
												disabled: busyAccountId === acc.id || isSelf,
												value: acc.status,
												onChange: (e) => void handleSaveAccount(acc, { status: e.target.value }),
												className: "w-full h-11 rounded-xl border border-hairline-strong bg-canvas px-3 text-xs text-ink disabled:opacity-50",
												children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
													value: "ACTIVE",
													children: "Active"
												}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
													value: "DISABLED",
													children: "Disabled"
												})]
											})]
										})]
									}),
									acc.role === "MEMBER" && groups.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "space-y-2 pt-1",
										children: [groups.map((g) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
											className: "flex items-center justify-between gap-3",
											children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
												className: "text-xs text-ink-muted truncate",
												children: g.name
											}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("select", {
												"aria-label": `${g.name} permission for ${acc.email}`,
												disabled: busyAccountId === acc.id,
												value: rowPerms[g.id] ?? "NONE",
												onChange: (e) => {
													const nextLevel = e.target.value;
													setPermMatrix((prev) => ({
														...prev,
														[acc.id]: {
															...prev[acc.id] ?? {},
															[g.id]: nextLevel
														}
													}));
												},
												className: "h-10 rounded-xl border border-hairline-strong bg-canvas px-3 text-xs text-ink",
												children: [
													/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
														value: "NONE",
														children: "None"
													}),
													/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
														value: "VIEW",
														children: "View"
													}),
													/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
														value: "MANAGE",
														children: "Manage"
													})
												]
											})]
										}, g.id)), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
											type: "button",
											disabled: busyAccountId === acc.id,
											onClick: () => void handleSaveAccount(acc),
											className: "w-full h-11 rounded-xl border border-hairline-strong bg-canvas text-xs font-semibold text-ink active:bg-surface-hover mt-1",
											children: "Save Permissions"
										})]
									})
								]
							}, acc.id);
						})
					})
				]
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
			accountPendingDelete && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
					className: "fixed inset-0 bg-black/60 backdrop-blur-[2px]",
					onClick: () => {
						if (busyAccountId !== accountPendingDelete.id) setAccountPendingDelete(null);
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
								disabled: busyAccountId === accountPendingDelete.id,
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
								disabled: busyAccountId === accountPendingDelete.id,
								onClick: () => setAccountPendingDelete(null),
								className: "h-11 sm:h-9 px-4 rounded-xl border border-hairline-strong bg-canvas text-xs font-medium text-ink hover:bg-surface-hover",
								children: "Cancel"
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
								type: "button",
								disabled: busyAccountId === accountPendingDelete.id,
								onClick: () => void handleConfirmDeleteAccount(),
								className: "h-11 sm:h-9 px-4 rounded-xl bg-status-err text-white text-xs font-semibold hover:opacity-90 disabled:opacity-40",
								children: busyAccountId === accountPendingDelete.id ? "Deleting…" : "Delete Account"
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
