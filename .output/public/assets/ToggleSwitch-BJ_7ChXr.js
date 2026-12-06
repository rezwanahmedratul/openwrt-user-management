import { A as require_jsx_runtime, j as require_react } from "./index-DLXW5cPK.js";
require_react();
var import_jsx_runtime = require_jsx_runtime();
var ToggleSwitch = ({ checked, onChange, disabled = false, label, size = "md" }) => {
	const trackSize = size === "sm" ? "h-6 w-10" : "h-7 w-12";
	const thumbSize = size === "sm" ? "h-4 w-4" : "h-5 w-5";
	const translate = checked ? size === "sm" ? "translate-x-[18px]" : "translate-x-[22px]" : "translate-x-[3px]";
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
		type: "button",
		role: "switch",
		"aria-checked": checked,
		"aria-label": label,
		disabled,
		onClick: (e) => {
			e.stopPropagation();
			if (!disabled) onChange(!checked);
		},
		className: `relative inline-flex shrink-0 items-center justify-start rounded-full border transition-colors duration-75 ease-out touch-manipulation select-none ${trackSize} ${checked ? "border-accent bg-accent" : "border-hairline-strong bg-surface-2"} ${disabled ? "opacity-35 cursor-not-allowed" : "active:scale-95"}`,
		children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
			"aria-hidden": "true",
			className: "absolute -inset-2 sm:-inset-1"
		}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
			"aria-hidden": "true",
			className: `pointer-events-none inline-block rounded-full transition-transform duration-75 ease-out will-change-transform ${thumbSize} ${translate} ${checked ? "bg-on-accent" : "bg-ink-muted"}`
		})]
	});
};
export { ToggleSwitch as t };
