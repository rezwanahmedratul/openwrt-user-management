import { S as __toESM, b as require_jsx_runtime, d as signInWithGoogle, f as signOutFirebase, m as api, p as ApiError, u as useAppContext, x as require_react } from "./index-BJB6IE46.js";
import { t as Check } from "./check-rHaW-ldw.js";
import { t as Copy } from "./copy-D1zGIowr.js";
import { n as Moon, t as Sun } from "./sun-DMuWoUu4.js";
import { t as Wifi } from "./wifi-QtE327Ek.js";
// src/pages/LoginPage.tsx
var import_react = /* @__PURE__ */ __toESM(require_react(), 1);
var import_jsx_runtime = require_jsx_runtime();
var LoginPage = ({ theme, databaseError, onToggleTheme, onAuthenticated }) => {
	const [loading, setLoading] = (0, import_react.useState)(false);
	const [error, setError] = (0, import_react.useState)(null);
	const [unauthorizedHost, setUnauthorizedHost] = (0, import_react.useState)(null);
	const [copiedHost, setCopiedHost] = (0, import_react.useState)(false);
	const handleGoogleSignIn = async () => {
		setError(null);
		setUnauthorizedHost(null);
		setLoading(true);
		try {
			const { idToken } = await signInWithGoogle();
			const res = await api.createSession(idToken);
			onAuthenticated(res.account, res.draftState);
		} catch (err) {
			await signOutFirebase();
			if (err instanceof ApiError) setError(err.message);
			else if (typeof err === "object" && err !== null && "code" in err) {
				const code = String(err.code);
				if (code === "auth/unauthorized-domain") {
					setUnauthorizedHost(window.location.hostname);
					setError("Add this domain to Firebase Console → Authentication → Authorized domains.");
				} else if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request") setError("Sign-in was cancelled.");
				else if (code === "auth/popup-blocked") setError("Popups are blocked in this browser. Allow popups and try again.");
				else if (code === "auth/operation-not-allowed") setError("Google sign-in is not enabled in Firebase Authentication.");
				else setError(`Sign-in failed (${code}).`);
			} else setError("Unable to sign in. Try again.");
		} finally {
			setLoading(false);
		}
	};
	const handleCopyHost = async () => {
		if (!unauthorizedHost) return;
		try {
			await navigator.clipboard.writeText(unauthorizedHost);
			setCopiedHost(true);
			window.setTimeout(() => setCopiedHost(false), 1800);
		} catch {}
	};
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "min-h-screen bg-canvas text-ink flex flex-col justify-between p-5 sm:p-6",
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("header", {
				className: "max-w-5xl w-full mx-auto flex items-center justify-between",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "flex items-center gap-2.5",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
						className: "h-7 w-7 rounded-lg bg-accent text-on-accent inline-flex items-center justify-center shrink-0",
						children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Wifi, {
							className: "h-3.5 w-3.5",
							"aria-hidden": "true"
						})
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
						className: "text-sm font-semibold tracking-tight text-ink",
						children: "OpenWrt"
					})]
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
					type: "button",
					onClick: onToggleTheme,
					"aria-label": theme === "dark" ? "Switch to light mode" : "Switch to dark mode",
					className: "h-11 w-11 sm:h-9 sm:w-9 inline-flex items-center justify-center rounded-xl border border-hairline bg-surface text-ink-muted hover:text-ink transition-colors",
					children: theme === "dark" ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Sun, {
						className: "h-4.5 w-4.5 sm:h-4 sm:w-4",
						"aria-hidden": "true"
					}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Moon, {
						className: "h-4.5 w-4.5 sm:h-4 sm:w-4",
						"aria-hidden": "true"
					})
				})]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("main", {
				className: "w-full max-w-sm mx-auto my-auto py-12",
				children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "rounded-3xl card-surface p-6 sm:p-8 space-y-6",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "space-y-1.5",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h1", {
								className: "text-2xl font-semibold tracking-tight text-ink text-balance",
								children: "Sign in"
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
								className: "text-sm text-ink-muted",
								children: "Invite-only access control."
							})]
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
							type: "button",
							disabled: loading,
							onClick: () => void handleGoogleSignIn(),
							className: "w-full h-12 rounded-xl bg-accent text-on-accent text-sm font-semibold inline-flex items-center justify-center gap-2.5 hover:bg-accent-hover active:scale-[0.99] disabled:opacity-40 disabled:cursor-not-allowed transition-all",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("svg", {
								"aria-hidden": "true",
								viewBox: "0 0 24 24",
								className: "h-4 w-4 fill-current shrink-0",
								children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("path", { d: "M21.35 11.1H12v2.92h5.35c-.24 1.38-1.45 4.05-5.35 4.05-3.22 0-5.85-2.67-5.85-5.95s2.63-5.95 5.85-5.95c1.84 0 3.07.78 3.77 1.46l2.57-2.48C16.7 3.63 14.56 2.7 12 2.7 6.86 2.7 2.7 6.86 2.7 12s4.16 9.3 9.3 9.3c5.37 0 8.93-3.77 8.93-9.08 0-.61-.06-1.08-.15-1.12h.57z" })
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: loading ? "Signing in…" : "Continue with Google" })]
						}),
						error && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							role: "alert",
							"data-testid": "login-error",
							className: "rounded-xl border border-status-err/30 bg-surface-2 px-3.5 py-3 text-xs text-status-err leading-relaxed space-y-2.5",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { children: error }), unauthorizedHost && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "flex items-center justify-between gap-2 pt-2 border-t border-hairline",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("code", {
									className: "font-mono text-[11px] text-ink truncate",
									children: unauthorizedHost
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
									type: "button",
									onClick: () => void handleCopyHost(),
									className: "h-8 px-2.5 rounded-lg border border-hairline-strong bg-canvas text-[11px] font-medium text-ink hover:bg-surface-hover inline-flex items-center gap-1 shrink-0",
									children: [copiedHost ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Check, {
										className: "h-3 w-3",
										"aria-hidden": "true"
									}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Copy, {
										className: "h-3 w-3",
										"aria-hidden": "true"
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: copiedHost ? "Copied" : "Copy" })]
								})]
							})]
						}),
						databaseError && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							role: "status",
							className: "rounded-xl border border-hairline-strong bg-surface-2 px-3.5 py-3 text-xs text-ink-muted leading-relaxed",
							children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
									className: "font-semibold text-ink",
									children: "Database offline:"
								}),
								" ",
								databaseError
							]
						})
					]
				})
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("footer", {
				className: "max-w-5xl w-full mx-auto text-xs text-ink-subtle text-center sm:text-left",
				children: "OpenWrt Access Manager"
			})
		]
	});
};
// src/routes/login.tsx?tsr-split=component
function LoginRouteComponent() {
	const { theme, databaseError, toggleTheme, onAuthenticated } = useAppContext();
	return /* @__PURE__ */ (0, import_jsx_runtime.jsx)(LoginPage, {
		theme,
		databaseError,
		onToggleTheme: toggleTheme,
		onAuthenticated: (account, draftState) => {
			onAuthenticated(account, draftState);
		}
	});
}
export { LoginRouteComponent as component };
