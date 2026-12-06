import { A as require_jsx_runtime, M as __toESM, S as api, c as prefetchConfigVersion, g as canPublish, j as require_react, l as prefetchConfigVersionsTab, m as scheduleIdle, r as Route, s as useAppContext, v as isAdmin, x as ApiError } from "./index-DLXW5cPK.js";
import { t as createLucideIcon } from "./createLucideIcon-RgtGtFFP.js";
import { t as Check } from "./check-NgrQabOR.js";
import { t as Copy } from "./copy-B2OXylzU.js";
import { t as Upload } from "./upload-DH-O2jlB.js";
import { t as X } from "./x-BVUHME0k.js";
import { r as formatRelativeTime, t as downloadTextFile } from "./format-Bj2JgWpj.js";
/**
* @license lucide-react v0.511.0 - ISC
*
* This source code is licensed under the ISC license.
* See the LICENSE file in the root directory of this source tree.
*/
var Download = createLucideIcon("download", [
	["path", {
		d: "M12 15V3",
		key: "m9g1x1"
	}],
	["path", {
		d: "M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4",
		key: "ih7n3h"
	}],
	["path", {
		d: "m7 10 5 5 5-5",
		key: "brsn70"
	}]
]);
/**
* @license lucide-react v0.511.0 - ISC
*
* This source code is licensed under the ISC license.
* See the LICENSE file in the root directory of this source tree.
*/
var Eye = createLucideIcon("eye", [["path", {
	d: "M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0",
	key: "1nclc0"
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
var RotateCcw = createLucideIcon("rotate-ccw", [["path", {
	d: "M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8",
	key: "1357e3"
}], ["path", {
	d: "M3 3v5h5",
	key: "1xhq8a"
}]]);
/**
* @license lucide-react v0.511.0 - ISC
*
* This source code is licensed under the ISC license.
* See the LICENSE file in the root directory of this source tree.
*/
var TriangleAlert = createLucideIcon("triangle-alert", [
	["path", {
		d: "m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3",
		key: "wmoenq"
	}],
	["path", {
		d: "M12 9v4",
		key: "juzpu7"
	}],
	["path", {
		d: "M12 17h.01",
		key: "p32p05"
	}]
]);
// node_modules/diff/lib/index.mjs
var import_react = /* @__PURE__ */ __toESM(require_react(), 1);
function Diff() {}
Diff.prototype = {
	diff: function diff(oldString, newString) {
		var _options$timeout;
		var options = arguments.length > 2 && arguments[2] !== void 0 ? arguments[2] : {};
		var callback = options.callback;
		if (typeof options === "function") {
			callback = options;
			options = {};
		}
		var self = this;
		function done(value) {
			value = self.postProcess(value, options);
			if (callback) {
				setTimeout(function() {
					callback(value);
				}, 0);
				return true;
			} else return value;
		}
		oldString = this.castInput(oldString, options);
		newString = this.castInput(newString, options);
		oldString = this.removeEmpty(this.tokenize(oldString, options));
		newString = this.removeEmpty(this.tokenize(newString, options));
		var newLen = newString.length, oldLen = oldString.length;
		var editLength = 1;
		var maxEditLength = newLen + oldLen;
		if (options.maxEditLength != null) maxEditLength = Math.min(maxEditLength, options.maxEditLength);
		var maxExecutionTime = (_options$timeout = options.timeout) !== null && _options$timeout !== void 0 ? _options$timeout : 1e400;
		var abortAfterTimestamp = Date.now() + maxExecutionTime;
		var bestPath = [{
			oldPos: -1,
			lastComponent: void 0
		}];
		var newPos = this.extractCommon(bestPath[0], newString, oldString, 0, options);
		if (bestPath[0].oldPos + 1 >= oldLen && newPos + 1 >= newLen) return done(buildValues(self, bestPath[0].lastComponent, newString, oldString, self.useLongestToken));
		var minDiagonalToConsider = -1e400, maxDiagonalToConsider = 1e400;
		function execEditLength() {
			for (var diagonalPath = Math.max(minDiagonalToConsider, -editLength); diagonalPath <= Math.min(maxDiagonalToConsider, editLength); diagonalPath += 2) {
				var basePath = void 0;
				var removePath = bestPath[diagonalPath - 1], addPath = bestPath[diagonalPath + 1];
				if (removePath) bestPath[diagonalPath - 1] = void 0;
				var canAdd = false;
				if (addPath) {
					var addPathNewPos = addPath.oldPos - diagonalPath;
					canAdd = addPath && 0 <= addPathNewPos && addPathNewPos < newLen;
				}
				var canRemove = removePath && removePath.oldPos + 1 < oldLen;
				if (!canAdd && !canRemove) {
					bestPath[diagonalPath] = void 0;
					continue;
				}
				if (!canRemove || canAdd && removePath.oldPos < addPath.oldPos) basePath = self.addToPath(addPath, true, false, 0, options);
				else basePath = self.addToPath(removePath, false, true, 1, options);
				newPos = self.extractCommon(basePath, newString, oldString, diagonalPath, options);
				if (basePath.oldPos + 1 >= oldLen && newPos + 1 >= newLen) return done(buildValues(self, basePath.lastComponent, newString, oldString, self.useLongestToken));
				else {
					bestPath[diagonalPath] = basePath;
					if (basePath.oldPos + 1 >= oldLen) maxDiagonalToConsider = Math.min(maxDiagonalToConsider, diagonalPath - 1);
					if (newPos + 1 >= newLen) minDiagonalToConsider = Math.max(minDiagonalToConsider, diagonalPath + 1);
				}
			}
			editLength++;
		}
		if (callback) (function exec() {
			setTimeout(function() {
				if (editLength > maxEditLength || Date.now() > abortAfterTimestamp) return callback();
				if (!execEditLength()) exec();
			}, 0);
		})();
		else while (editLength <= maxEditLength && Date.now() <= abortAfterTimestamp) {
			var ret = execEditLength();
			if (ret) return ret;
		}
	},
	addToPath: function addToPath(path, added, removed, oldPosInc, options) {
		var last = path.lastComponent;
		if (last && !options.oneChangePerToken && last.added === added && last.removed === removed) return {
			oldPos: path.oldPos + oldPosInc,
			lastComponent: {
				count: last.count + 1,
				added,
				removed,
				previousComponent: last.previousComponent
			}
		};
		else return {
			oldPos: path.oldPos + oldPosInc,
			lastComponent: {
				count: 1,
				added,
				removed,
				previousComponent: last
			}
		};
	},
	extractCommon: function extractCommon(basePath, newString, oldString, diagonalPath, options) {
		var newLen = newString.length, oldLen = oldString.length, oldPos = basePath.oldPos, newPos = oldPos - diagonalPath, commonCount = 0;
		while (newPos + 1 < newLen && oldPos + 1 < oldLen && this.equals(oldString[oldPos + 1], newString[newPos + 1], options)) {
			newPos++;
			oldPos++;
			commonCount++;
			if (options.oneChangePerToken) basePath.lastComponent = {
				count: 1,
				previousComponent: basePath.lastComponent,
				added: false,
				removed: false
			};
		}
		if (commonCount && !options.oneChangePerToken) basePath.lastComponent = {
			count: commonCount,
			previousComponent: basePath.lastComponent,
			added: false,
			removed: false
		};
		basePath.oldPos = oldPos;
		return newPos;
	},
	equals: function equals(left, right, options) {
		if (options.comparator) return options.comparator(left, right);
		else return left === right || options.ignoreCase && left.toLowerCase() === right.toLowerCase();
	},
	removeEmpty: function removeEmpty(array) {
		var ret = [];
		for (var i = 0; i < array.length; i++) if (array[i]) ret.push(array[i]);
		return ret;
	},
	castInput: function castInput(value) {
		return value;
	},
	tokenize: function tokenize(value) {
		return Array.from(value);
	},
	join: function join(chars) {
		return chars.join("");
	},
	postProcess: function postProcess(changeObjects) {
		return changeObjects;
	}
};
function buildValues(diff, lastComponent, newString, oldString, useLongestToken) {
	var components = [];
	var nextComponent;
	while (lastComponent) {
		components.push(lastComponent);
		nextComponent = lastComponent.previousComponent;
		delete lastComponent.previousComponent;
		lastComponent = nextComponent;
	}
	components.reverse();
	var componentPos = 0, componentLen = components.length, newPos = 0, oldPos = 0;
	for (; componentPos < componentLen; componentPos++) {
		var component = components[componentPos];
		if (!component.removed) {
			if (!component.added && useLongestToken) {
				var value = newString.slice(newPos, newPos + component.count);
				value = value.map(function(value, i) {
					var oldValue = oldString[oldPos + i];
					return oldValue.length > value.length ? oldValue : value;
				});
				component.value = diff.join(value);
			} else component.value = diff.join(newString.slice(newPos, newPos + component.count));
			newPos += component.count;
			if (!component.added) oldPos += component.count;
		} else {
			component.value = diff.join(oldString.slice(oldPos, oldPos + component.count));
			oldPos += component.count;
		}
	}
	return components;
}
new Diff();
function longestCommonPrefix(str1, str2) {
	var i = 0;
	for (; i < str1.length && i < str2.length; i++) if (str1[i] != str2[i]) return str1.slice(0, i);
	return str1.slice(0, i);
}
function longestCommonSuffix(str1, str2) {
	var i;
	if (!str1 || !str2 || str1[str1.length - 1] != str2[str2.length - 1]) return "";
	for (i = 0; i < str1.length && i < str2.length; i++) if (str1[str1.length - (i + 1)] != str2[str2.length - (i + 1)]) return str1.slice(-i);
	return str1.slice(-i);
}
function replacePrefix(string, oldPrefix, newPrefix) {
	if (string.slice(0, oldPrefix.length) != oldPrefix) throw Error("string ".concat(JSON.stringify(string), " doesn't start with prefix ").concat(JSON.stringify(oldPrefix), "; this is a bug"));
	return newPrefix + string.slice(oldPrefix.length);
}
function replaceSuffix(string, oldSuffix, newSuffix) {
	if (!oldSuffix) return string + newSuffix;
	if (string.slice(-oldSuffix.length) != oldSuffix) throw Error("string ".concat(JSON.stringify(string), " doesn't end with suffix ").concat(JSON.stringify(oldSuffix), "; this is a bug"));
	return string.slice(0, -oldSuffix.length) + newSuffix;
}
function removePrefix(string, oldPrefix) {
	return replacePrefix(string, oldPrefix, "");
}
function removeSuffix(string, oldSuffix) {
	return replaceSuffix(string, oldSuffix, "");
}
function maximumOverlap(string1, string2) {
	return string2.slice(0, overlapCount(string1, string2));
}
function overlapCount(a, b) {
	var startA = 0;
	if (a.length > b.length) startA = a.length - b.length;
	var endB = b.length;
	if (a.length < b.length) endB = a.length;
	var map = Array(endB);
	var k = 0;
	map[0] = 0;
	for (var j = 1; j < endB; j++) {
		if (b[j] == b[k]) map[j] = map[k];
		else map[j] = k;
		while (k > 0 && b[j] != b[k]) k = map[k];
		if (b[j] == b[k]) k++;
	}
	k = 0;
	for (var i = startA; i < a.length; i++) {
		while (k > 0 && a[i] != b[k]) k = map[k];
		if (a[i] == b[k]) k++;
	}
	return k;
}
var extendedWordChars = "a-zA-Z0-9_\\u{C0}-\\u{FF}\\u{D8}-\\u{F6}\\u{F8}-\\u{2C6}\\u{2C8}-\\u{2D7}\\u{2DE}-\\u{2FF}\\u{1E00}-\\u{1EFF}";
var tokenizeIncludingWhitespace = new RegExp("[".concat(extendedWordChars, "]+|\\s+|[^").concat(extendedWordChars, "]"), "ug");
var wordDiff = new Diff();
wordDiff.equals = function(left, right, options) {
	if (options.ignoreCase) {
		left = left.toLowerCase();
		right = right.toLowerCase();
	}
	return left.trim() === right.trim();
};
wordDiff.tokenize = function(value) {
	var options = arguments.length > 1 && arguments[1] !== void 0 ? arguments[1] : {};
	var parts;
	if (options.intlSegmenter) {
		if (options.intlSegmenter.resolvedOptions().granularity != "word") throw new Error("The segmenter passed must have a granularity of \"word\"");
		parts = Array.from(options.intlSegmenter.segment(value), function(segment) {
			return segment.segment;
		});
	} else parts = value.match(tokenizeIncludingWhitespace) || [];
	var tokens = [];
	var prevPart = null;
	parts.forEach(function(part) {
		if (/\s/.test(part)) {
			if (prevPart == null) tokens.push(part);
			else tokens.push(tokens.pop() + part);
		} else if (/\s/.test(prevPart)) {
			if (tokens[tokens.length - 1] == prevPart) tokens.push(tokens.pop() + part);
			else tokens.push(prevPart + part);
		} else tokens.push(part);
		prevPart = part;
	});
	return tokens;
};
wordDiff.join = function(tokens) {
	return tokens.map(function(token, i) {
		if (i == 0) return token;
		else return token.replace(/^\s+/, "");
	}).join("");
};
wordDiff.postProcess = function(changes, options) {
	if (!changes || options.oneChangePerToken) return changes;
	var lastKeep = null;
	var insertion = null;
	var deletion = null;
	changes.forEach(function(change) {
		if (change.added) insertion = change;
		else if (change.removed) deletion = change;
		else {
			if (insertion || deletion) dedupeWhitespaceInChangeObjects(lastKeep, deletion, insertion, change);
			lastKeep = change;
			insertion = null;
			deletion = null;
		}
	});
	if (insertion || deletion) dedupeWhitespaceInChangeObjects(lastKeep, deletion, insertion, null);
	return changes;
};
function dedupeWhitespaceInChangeObjects(startKeep, deletion, insertion, endKeep) {
	if (deletion && insertion) {
		var oldWsPrefix = deletion.value.match(/^\s*/)[0];
		var oldWsSuffix = deletion.value.match(/\s*$/)[0];
		var newWsPrefix = insertion.value.match(/^\s*/)[0];
		var newWsSuffix = insertion.value.match(/\s*$/)[0];
		if (startKeep) {
			var commonWsPrefix = longestCommonPrefix(oldWsPrefix, newWsPrefix);
			startKeep.value = replaceSuffix(startKeep.value, newWsPrefix, commonWsPrefix);
			deletion.value = removePrefix(deletion.value, commonWsPrefix);
			insertion.value = removePrefix(insertion.value, commonWsPrefix);
		}
		if (endKeep) {
			var commonWsSuffix = longestCommonSuffix(oldWsSuffix, newWsSuffix);
			endKeep.value = replacePrefix(endKeep.value, newWsSuffix, commonWsSuffix);
			deletion.value = removeSuffix(deletion.value, commonWsSuffix);
			insertion.value = removeSuffix(insertion.value, commonWsSuffix);
		}
	} else if (insertion) {
		if (startKeep) insertion.value = insertion.value.replace(/^\s*/, "");
		if (endKeep) endKeep.value = endKeep.value.replace(/^\s*/, "");
	} else if (startKeep && endKeep) {
		var newWsFull = endKeep.value.match(/^\s*/)[0], delWsStart = deletion.value.match(/^\s*/)[0], delWsEnd = deletion.value.match(/\s*$/)[0];
		var newWsStart = longestCommonPrefix(newWsFull, delWsStart);
		deletion.value = removePrefix(deletion.value, newWsStart);
		var newWsEnd = longestCommonSuffix(removePrefix(newWsFull, newWsStart), delWsEnd);
		deletion.value = removeSuffix(deletion.value, newWsEnd);
		endKeep.value = replacePrefix(endKeep.value, newWsFull, newWsEnd);
		startKeep.value = replaceSuffix(startKeep.value, newWsFull, newWsFull.slice(0, newWsFull.length - newWsEnd.length));
	} else if (endKeep) {
		var endKeepWsPrefix = endKeep.value.match(/^\s*/)[0];
		var overlap = maximumOverlap(deletion.value.match(/\s*$/)[0], endKeepWsPrefix);
		deletion.value = removeSuffix(deletion.value, overlap);
	} else if (startKeep) {
		var _overlap = maximumOverlap(startKeep.value.match(/\s*$/)[0], deletion.value.match(/^\s*/)[0]);
		deletion.value = removePrefix(deletion.value, _overlap);
	}
}
var wordWithSpaceDiff = new Diff();
wordWithSpaceDiff.tokenize = function(value) {
	var regex = new RegExp("(\\r?\\n)|[".concat(extendedWordChars, "]+|[^\\S\\n\\r]+|[^").concat(extendedWordChars, "]"), "ug");
	return value.match(regex) || [];
};
var lineDiff = new Diff();
lineDiff.tokenize = function(value, options) {
	if (options.stripTrailingCr) value = value.replace(/\r\n/g, "\n");
	var retLines = [], linesAndNewlines = value.split(/(\n|\r\n)/);
	if (!linesAndNewlines[linesAndNewlines.length - 1]) linesAndNewlines.pop();
	for (var i = 0; i < linesAndNewlines.length; i++) {
		var line = linesAndNewlines[i];
		if (i % 2 && !options.newlineIsToken) retLines[retLines.length - 1] += line;
		else retLines.push(line);
	}
	return retLines;
};
lineDiff.equals = function(left, right, options) {
	if (options.ignoreWhitespace) {
		if (!options.newlineIsToken || !left.includes("\n")) left = left.trim();
		if (!options.newlineIsToken || !right.includes("\n")) right = right.trim();
	} else if (options.ignoreNewlineAtEof && !options.newlineIsToken) {
		if (left.endsWith("\n")) left = left.slice(0, -1);
		if (right.endsWith("\n")) right = right.slice(0, -1);
	}
	return Diff.prototype.equals.call(this, left, right, options);
};
function diffLines(oldStr, newStr, callback) {
	return lineDiff.diff(oldStr, newStr, callback);
}
var sentenceDiff = new Diff();
sentenceDiff.tokenize = function(value) {
	return value.split(/(\S.+?[.!?])(?=\s+|$)/);
};
var cssDiff = new Diff();
cssDiff.tokenize = function(value) {
	return value.split(/([{}:;,]|\s+)/);
};
function _typeof(o) {
	"@babel/helpers - typeof";
	return _typeof = "function" == typeof Symbol && "symbol" == typeof Symbol.iterator ? function(o) {
		return typeof o;
	} : function(o) {
		return o && "function" == typeof Symbol && o.constructor === Symbol && o !== Symbol.prototype ? "symbol" : typeof o;
	}, _typeof(o);
}
var jsonDiff = new Diff();
jsonDiff.useLongestToken = true;
jsonDiff.tokenize = lineDiff.tokenize;
jsonDiff.castInput = function(value, options) {
	var undefinedReplacement = options.undefinedReplacement, _options$stringifyRep = options.stringifyReplacer, stringifyReplacer = _options$stringifyRep === void 0 ? function(k, v) {
		return typeof v === "undefined" ? undefinedReplacement : v;
	} : _options$stringifyRep;
	return typeof value === "string" ? value : JSON.stringify(canonicalize(value, null, null, stringifyReplacer), stringifyReplacer, "  ");
};
jsonDiff.equals = function(left, right, options) {
	return Diff.prototype.equals.call(jsonDiff, left.replace(/,([\r\n])/g, "$1"), right.replace(/,([\r\n])/g, "$1"), options);
};
function canonicalize(obj, stack, replacementStack, replacer, key) {
	stack = stack || [];
	replacementStack = replacementStack || [];
	if (replacer) obj = replacer(key, obj);
	var i = 0;
	for (; i < stack.length; i += 1) if (stack[i] === obj) return replacementStack[i];
	var canonicalizedObj;
	if ("[object Array]" === Object.prototype.toString.call(obj)) {
		stack.push(obj);
		canonicalizedObj = new Array(obj.length);
		replacementStack.push(canonicalizedObj);
		for (i = 0; i < obj.length; i += 1) canonicalizedObj[i] = canonicalize(obj[i], stack, replacementStack, replacer, key);
		stack.pop();
		replacementStack.pop();
		return canonicalizedObj;
	}
	if (obj && obj.toJSON) obj = obj.toJSON();
	if (_typeof(obj) === "object" && obj !== null) {
		stack.push(obj);
		canonicalizedObj = {};
		replacementStack.push(canonicalizedObj);
		var sortedKeys = [], _key;
		for (_key in obj)
 /* istanbul ignore else */
		if (Object.prototype.hasOwnProperty.call(obj, _key)) sortedKeys.push(_key);
		sortedKeys.sort();
		for (i = 0; i < sortedKeys.length; i += 1) {
			_key = sortedKeys[i];
			canonicalizedObj[_key] = canonicalize(obj[_key], stack, replacementStack, replacer, _key);
		}
		stack.pop();
		replacementStack.pop();
	} else canonicalizedObj = obj;
	return canonicalizedObj;
}
var arrayDiff = new Diff();
arrayDiff.tokenize = function(value) {
	return value.slice();
};
arrayDiff.join = arrayDiff.removeEmpty = function(value) {
	return value;
};
// src/pages/PreviewPage.tsx
var import_jsx_runtime = require_jsx_runtime();
function buildUnifiedRows(oldText, newText) {
	const parts = diffLines(oldText, newText);
	const rows = [];
	let oldNum = 1;
	let newNum = 1;
	for (const part of parts) {
		const rawLines = part.value.split("\n");
		if (rawLines[rawLines.length - 1] === "") rawLines.pop();
		for (const line of rawLines) if (part.added) rows.push({
			type: "added",
			oldLine: null,
			newLine: newNum++,
			text: line
		});
		else if (part.removed) rows.push({
			type: "removed",
			oldLine: oldNum++,
			newLine: null,
			text: line
		});
		else rows.push({
			type: "context",
			oldLine: oldNum++,
			newLine: newNum++,
			text: line
		});
	}
	return rows;
}
function foldUnchangedRows(rows, contextLines = 3) {
	const changedIndices = [];
	rows.forEach((row, i) => {
		if (row.type === "added" || row.type === "removed") changedIndices.push(i);
	});
	if (changedIndices.length === 0) return rows;
	const keep = /* @__PURE__ */ new Set();
	for (const idx of changedIndices) for (let j = Math.max(0, idx - contextLines); j <= Math.min(rows.length - 1, idx + contextLines); j++) keep.add(j);
	const folded = [];
	let skipped = 0;
	for (let i = 0; i < rows.length; i++) if (keep.has(i)) {
		if (skipped > 0) {
			folded.push({
				type: "hunk",
				oldLine: null,
				newLine: null,
				text: `${skipped} unchanged line${skipped === 1 ? "" : "s"}`
			});
			skipped = 0;
		}
		folded.push(rows[i]);
	} else skipped++;
	if (skipped > 0) folded.push({
		type: "hunk",
		oldLine: null,
		newLine: null,
		text: `${skipped} unchanged line${skipped === 1 ? "" : "s"}`
	});
	return folded;
}
var PreviewPage = ({ account, data, versions, previousPublished = null, draftState, busyAction, onPublish, onApplyVersion, onNotify }) => {
	const [activeTab, setActiveTab] = (0, import_react.useState)("firewall");
	const [lastConfigTab, setLastConfigTab] = (0, import_react.useState)("firewall");
	const [viewMode, setViewMode] = (0, import_react.useState)("unified");
	const [changesOnly, setChangesOnly] = (0, import_react.useState)(true);
	const [copied, setCopied] = (0, import_react.useState)(false);
	const [inspectedVersion, setInspectedVersion] = (0, import_react.useState)(null);
	const [loadingVersionNum, setLoadingVersionNum] = (0, import_react.useState)(null);
	const [confirmApplyMeta, setConfirmApplyMeta] = (0, import_react.useState)(null);
	const admin = isAdmin(account);
	const publishAllowed = canPublish(account);
	const liveVersionNumber = data.published?.version ?? 0;
	(0, import_react.useEffect)(() => {
		return scheduleIdle(() => {
			const candidates = versions.filter((v) => v.version !== liveVersionNumber).slice(0, 2);
			for (const meta of candidates) prefetchConfigVersion(meta.version);
		}, 1e3);
	}, [versions, liveVersionNumber]);
	const baselineVersionNumber = inspectedVersion?.version ?? data.published?.version ?? 0;
	const isComparingHistorical = inspectedVersion !== null && inspectedVersion.version !== liveVersionNumber;
	const activeFile = activeTab === "ethers" ? "ethers" : lastConfigTab;
	const selectTab = (tab) => {
		setActiveTab(tab);
		if (tab === "firewall" || tab === "ethers") setLastConfigTab(tab);
	};
	const draftText = (0, import_react.useMemo)(() => activeFile === "firewall" ? data.draft.firewallText : data.draft.ethersText, [data, activeFile]);
	const currentPublishedText = (0, import_react.useMemo)(() => {
		if (!data.published) return "";
		return activeFile === "firewall" ? data.published.firewallText : data.published.ethersText;
	}, [data, activeFile]);
	const baselineText = (0, import_react.useMemo)(() => {
		if (inspectedVersion) return activeFile === "firewall" ? inspectedVersion.firewallText : inspectedVersion.ethersText;
		return currentPublishedText;
	}, [
		activeFile,
		inspectedVersion,
		currentPublishedText
	]);
	const compareOldText = (0, import_react.useMemo)(() => {
		if (inspectedVersion) return activeFile === "firewall" ? inspectedVersion.firewallText : inspectedVersion.ethersText;
		if (data.hasChanges) return currentPublishedText;
		if (previousPublished) return activeFile === "firewall" ? previousPublished.firewallText : previousPublished.ethersText;
		return currentPublishedText;
	}, [
		activeFile,
		inspectedVersion,
		data.hasChanges,
		currentPublishedText,
		previousPublished
	]);
	const compareNewText = (0, import_react.useMemo)(() => {
		if (data.hasChanges || !data.published) return draftText;
		return currentPublishedText;
	}, [
		data.hasChanges,
		data.published,
		draftText,
		currentPublishedText
	]);
	const comparisonMeta = (0, import_react.useMemo)(() => {
		if (isComparingHistorical) return {
			oldLabel: `Version v${baselineVersionNumber}`,
			newLabel: data.hasChanges ? "Draft" : `Current (v${liveVersionNumber})`,
			summary: `v${baselineVersionNumber} → ${data.hasChanges ? "Draft" : `v${liveVersionNumber}`}`
		};
		if (data.hasChanges) return {
			oldLabel: `Current (v${liveVersionNumber})`,
			newLabel: "Draft · Unsaved changes",
			summary: `v${liveVersionNumber} → Draft`
		};
		if (previousPublished && data.published) return {
			oldLabel: `Previous (v${previousPublished.version})`,
			newLabel: `Current (v${data.published.version})`,
			summary: `v${previousPublished.version} → v${data.published.version}`
		};
		return {
			oldLabel: `Current (v${liveVersionNumber})`,
			newLabel: "Draft",
			summary: null
		};
	}, [
		isComparingHistorical,
		baselineVersionNumber,
		data.hasChanges,
		data.published,
		liveVersionNumber,
		previousPublished
	]);
	const diffRows = (0, import_react.useMemo)(() => buildUnifiedRows(compareOldText, compareNewText), [compareOldText, compareNewText]);
	const stats = (0, import_react.useMemo)(() => {
		let added = 0;
		let removed = 0;
		for (const r of diffRows) {
			if (r.type === "added") added++;
			if (r.type === "removed") removed++;
		}
		return {
			added,
			removed
		};
	}, [diffRows]);
	const visibleUnifiedRows = (0, import_react.useMemo)(() => {
		if (changesOnly) {
			if (stats.added === 0 && stats.removed === 0) return [];
			return foldUnchangedRows(diffRows, 2);
		}
		return diffRows;
	}, [
		diffRows,
		changesOnly,
		stats.added,
		stats.removed
	]);
	const handleCopy = async () => {
		const content = viewMode === "published" ? baselineText : draftText;
		try {
			await navigator.clipboard.writeText(content);
			setCopied(true);
			window.setTimeout(() => setCopied(false), 1800);
		} catch {
			onNotify("Clipboard unavailable", "error");
		}
	};
	const handleDownload = () => {
		downloadTextFile(activeFile === "firewall" ? "firewall" : "ethers", viewMode === "published" ? baselineText : draftText);
	};
	const handleCompareVersion = async (version) => {
		if (version === liveVersionNumber) {
			setInspectedVersion(null);
			setViewMode("published");
			setActiveTab(lastConfigTab);
			return;
		}
		if (inspectedVersion?.version === version) {
			setInspectedVersion(null);
			return;
		}
		setLoadingVersionNum(version);
		try {
			const res = await api.getConfigVersion(version);
			setInspectedVersion(res.version);
			if (viewMode === "draft") setViewMode("unified");
			setActiveTab(lastConfigTab);
		} catch (err) {
			onNotify(err instanceof ApiError ? err.message : `Unable to load v${version}`, "error");
		} finally {
			setLoadingVersionNum(null);
		}
	};
	const handleConfirmApply = async () => {
		if (!confirmApplyMeta) return;
		const targetVersion = confirmApplyMeta.version;
		try {
			await onApplyVersion(targetVersion);
			setInspectedVersion(null);
			setConfirmApplyMeta(null);
		} catch {}
	};
	const hasPendingDraft = draftState.hasUnpublishedChanges || draftState.pendingActionCount > 0 || draftState.canUndo || draftState.canRedo;
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "space-y-4 lg:space-y-5",
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "flex flex-col sm:flex-row sm:items-center justify-between gap-3",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "flex flex-wrap items-baseline gap-x-3 gap-y-1",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h1", {
						className: "hidden lg:block text-2xl font-semibold tracking-tight text-ink",
						children: "Config"
					}), isComparingHistorical && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
						type: "button",
						onClick: () => setInspectedVersion(null),
						className: "text-xs font-medium text-ink underline underline-offset-4 hover:text-ink-muted whitespace-nowrap",
						children: [
							"Comparing v",
							baselineVersionNumber,
							" · Back to current"
						]
					})]
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "flex flex-wrap items-center gap-2 shrink-0",
					children: [activeTab !== "versions" && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
						type: "button",
						onClick: () => void handleCopy(),
						className: "h-10 sm:h-9 px-3.5 rounded-xl border border-hairline-strong bg-surface text-xs font-medium text-ink hover:bg-surface-hover inline-flex items-center justify-center gap-1.5 whitespace-nowrap",
						children: [copied ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Check, {
							className: "h-3.5 w-3.5",
							"aria-hidden": "true"
						}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Copy, {
							className: "h-3.5 w-3.5",
							"aria-hidden": "true"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: copied ? "Copied" : "Copy" })]
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
						type: "button",
						onClick: handleDownload,
						className: "h-10 sm:h-9 px-3.5 rounded-xl border border-hairline-strong bg-surface text-xs font-medium text-ink hover:bg-surface-hover inline-flex items-center justify-center gap-1.5 whitespace-nowrap",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Download, {
							className: "h-3.5 w-3.5",
							"aria-hidden": "true"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Download" })]
					})] }), publishAllowed && data.hasChanges && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
						type: "button",
						disabled: busyAction !== null,
						onClick: () => void onPublish(),
						className: "h-10 sm:h-9 px-4 rounded-xl bg-accent text-on-accent text-xs font-semibold hover:bg-accent-hover disabled:opacity-40 inline-flex items-center justify-center gap-1.5 whitespace-nowrap",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Upload, {
							className: "h-3.5 w-3.5",
							"aria-hidden": "true"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", { children: ["Publish v", (data.published?.version ?? 0) + 1] })]
					})]
				})]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("section", {
				className: "rounded-2xl card-surface overflow-hidden",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "px-3 sm:px-4 py-2.5 border-b border-hairline bg-surface-2/50 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
						role: "tablist",
						"aria-label": "Config sections",
						className: "grid grid-cols-3 lg:inline-flex items-center p-1 rounded-xl border border-hairline bg-surface-2",
						children: [
							{
								id: "firewall",
								label: "Firewall"
							},
							{
								id: "ethers",
								label: "Ethers"
							},
							{
								id: "versions",
								label: `Versions (${versions.length})`
							}
						].map((tab) => {
							const active = activeTab === tab.id;
							return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
								role: "tab",
								"aria-selected": active,
								type: "button",
								onMouseEnter: tab.id === "versions" ? () => prefetchConfigVersionsTab(liveVersionNumber) : void 0,
								onFocus: tab.id === "versions" ? () => prefetchConfigVersionsTab(liveVersionNumber) : void 0,
								onTouchStart: tab.id === "versions" ? () => prefetchConfigVersionsTab(liveVersionNumber) : void 0,
								onClick: () => selectTab(tab.id),
								className: `h-9 lg:h-8 px-3.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${active ? "bg-surface text-ink shadow-xs font-semibold" : "text-ink-muted hover:text-ink"}`,
								children: tab.label
							}, tab.id);
						})
					}), activeTab !== "versions" && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "flex flex-wrap items-center justify-between lg:justify-end gap-2",
						children: [
							stats.added > 0 || stats.removed > 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "flex items-center gap-2 text-xs tabular-nums text-ink-muted",
								children: [comparisonMeta.summary && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
									className: "text-ink-subtle",
									children: comparisonMeta.summary
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
									className: "font-mono",
									children: [
										/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
											className: "text-status-ok",
											children: ["+", stats.added]
										}),
										" / ",
										/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
											className: "text-status-err",
											children: ["-", stats.removed]
										})
									]
								})]
							}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
								className: "text-xs text-ink-subtle",
								children: comparisonMeta.summary ? `${comparisonMeta.summary} · No changes` : "No changes"
							}),
							viewMode === "unified" && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
								type: "button",
								onClick: () => setChangesOnly((prev) => !prev),
								className: "h-9 lg:h-8 px-3 rounded-xl border border-hairline bg-surface text-xs font-medium text-ink-muted hover:text-ink hover:bg-surface-hover transition-colors whitespace-nowrap",
								children: changesOnly ? "Full file" : "Changes only"
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
								className: "w-full sm:w-auto grid grid-cols-3 lg:inline-flex items-center p-1 rounded-xl border border-hairline bg-surface-2",
								children: [
									["unified", "Changes"],
									["split", "Split"],
									["draft", "Draft"],
									["published", isComparingHistorical ? `v${baselineVersionNumber}` : "Current"]
								].map(([key, label]) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
									type: "button",
									onClick: () => setViewMode(key),
									className: `${key === "split" ? "hidden lg:inline-flex" : "inline-flex"} items-center justify-center h-8 lg:h-7 px-3 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${viewMode === key ? "bg-accent text-on-accent" : "text-ink-muted hover:text-ink"}`,
									children: label
								}, key))
							})
						]
					})]
				}), activeTab !== "versions" ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [
					viewMode === "unified" && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
						className: "max-h-[68vh] overflow-auto font-mono text-xs leading-6",
						children: visibleUnifiedRows.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "p-8 text-center space-y-2.5 font-sans",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
								className: "text-xs text-ink-muted",
								children: comparisonMeta.summary ? `No differences in ${activeFile} (${comparisonMeta.summary}).` : "No changes to show."
							}), diffRows.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
								type: "button",
								onClick: () => setChangesOnly(false),
								className: "h-8 px-3 rounded-lg border border-hairline-strong bg-surface text-xs font-medium text-ink hover:bg-surface-hover",
								children: "Show full file"
							})]
						}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)("table", {
							className: "w-full border-collapse",
							children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("tbody", { children: visibleUnifiedRows.map((row, idx) => row.type === "hunk" ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("tr", {
								className: "bg-surface-2/80 border-y border-hairline",
								children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
									colSpan: 4,
									className: "px-4 py-1 text-[11px] font-sans text-ink-subtle text-center select-none",
									children: row.text
								})
							}, idx) : /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("tr", {
								className: row.type === "added" ? "diff-add" : row.type === "removed" ? "diff-del" : "",
								children: [
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
										className: "w-9 px-2 text-right select-none text-ink-subtle border-r border-hairline tabular-nums",
										children: row.oldLine ?? ""
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
										className: "w-9 px-2 text-right select-none text-ink-subtle border-r border-hairline tabular-nums",
										children: row.newLine ?? ""
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
										className: `w-6 text-center select-none font-semibold ${row.type === "added" ? "text-status-ok" : row.type === "removed" ? "text-status-err" : "text-ink-subtle"}`,
										children: row.type === "added" ? "+" : row.type === "removed" ? "-" : " "
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
										className: "px-3 whitespace-pre text-ink",
										children: row.text
									})
								]
							}, idx)) })
						})
					}),
					viewMode === "split" && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "max-h-[68vh] overflow-y-auto grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-hairline",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "overflow-x-auto",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
								className: "sticky top-0 z-10 px-4 py-2 border-b border-hairline bg-surface-2/90 backdrop-blur-xs text-xs font-medium text-ink-muted",
								children: comparisonMeta.oldLabel
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("pre", {
								className: "p-4 font-mono text-xs leading-6 text-ink-muted whitespace-pre",
								children: compareOldText || "(empty)"
							})]
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "overflow-x-auto",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
								className: "sticky top-0 z-10 px-4 py-2 border-b border-hairline bg-surface-2/90 backdrop-blur-xs text-xs font-medium text-ink",
								children: comparisonMeta.newLabel
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("pre", {
								className: "p-4 font-mono text-xs leading-6 text-ink whitespace-pre",
								children: compareNewText || "(empty)"
							})]
						})]
					}),
					(viewMode === "draft" || viewMode === "published") && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
						className: "max-h-[68vh] overflow-auto font-mono text-xs leading-6",
						children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("table", {
							className: "w-full border-collapse",
							children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("tbody", { children: (viewMode === "draft" ? draftText : baselineText).split("\n").map((line, i) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("tr", {
								className: "hover:bg-surface-2/40",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
									className: "w-11 px-3 text-right select-none text-ink-subtle border-r border-hairline tabular-nums",
									children: i + 1
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
									className: "px-4 whitespace-pre text-ink",
									children: line
								})]
							}, i)) })
						})
					})
				] }) : versions.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
					className: "p-6 text-xs text-ink-muted",
					children: "No published versions yet."
				}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
					className: "max-h-[68vh] overflow-y-auto divide-y divide-hairline",
					children: versions.map((v) => {
						const isLive = v.version === liveVersionNumber;
						const isComparingThis = isComparingHistorical && baselineVersionNumber === v.version;
						const canApplyThisVersion = admin && Boolean(v.restorable) && (!isLive || hasPendingDraft);
						return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-surface-2/40 transition-colors",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "min-w-0 space-y-1",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs",
									children: [
										/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
											className: "font-semibold text-ink tabular-nums",
											children: ["v", v.version]
										}),
										isLive && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
											className: "font-medium text-status-ok",
											children: "Current"
										}),
										v.restoredFromVersion && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
											"aria-hidden": "true",
											className: "text-ink-subtle",
											children: "·"
										}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
											className: "text-ink-muted tabular-nums",
											children: ["Restored from v", v.restoredFromVersion]
										})] })
									]
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "text-xs text-ink-subtle flex flex-wrap items-center gap-x-1.5 gap-y-0.5 tabular-nums",
									children: [
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: v.publishedByName ?? v.publishedByLabel ?? "Unknown user" }),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
											"aria-hidden": "true",
											children: "·"
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
											title: v.createdAt,
											children: formatRelativeTime(v.createdAt)
										})
									]
								})]
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "flex items-center gap-2 shrink-0",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
									type: "button",
									disabled: loadingVersionNum === v.version,
									onMouseEnter: () => prefetchConfigVersion(v.version),
									onFocus: () => prefetchConfigVersion(v.version),
									onTouchStart: () => prefetchConfigVersion(v.version),
									onClick: () => void handleCompareVersion(v.version),
									className: `h-10 sm:h-8 px-3 rounded-xl border text-xs inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${isComparingThis ? "border-accent bg-accent text-on-accent font-semibold hover:bg-accent-hover" : "border-hairline-strong bg-surface text-ink font-medium hover:bg-surface-hover"}`,
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Eye, {
										className: "h-3.5 w-3.5",
										"aria-hidden": "true"
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: loadingVersionNum === v.version ? "Loading…" : isComparingThis ? "Comparing" : isLive ? "View" : "Compare" })]
								}), admin && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
									type: "button",
									disabled: !canApplyThisVersion || busyAction !== null,
									title: !v.restorable ? "This older version cannot be restored" : isLive && !hasPendingDraft ? "This is already the current version" : `Restore v${v.version} as v${liveVersionNumber + 1}`,
									onClick: () => setConfirmApplyMeta(v),
									className: "h-10 sm:h-8 px-3 rounded-xl border border-hairline-strong bg-surface text-xs font-medium text-ink hover:bg-surface-hover disabled:opacity-35 disabled:cursor-not-allowed inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(RotateCcw, {
										className: "h-3.5 w-3.5",
										"aria-hidden": "true"
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Apply" })]
								})]
							})]
						}, v.id);
					})
				})]
			}),
			confirmApplyMeta && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
					className: "fixed inset-0 bg-black/50 backdrop-blur-[2px]",
					onClick: () => busyAction !== "apply" && setConfirmApplyMeta(null),
					"aria-hidden": "true"
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					role: "dialog",
					"aria-modal": "true",
					"aria-label": `Apply config v${confirmApplyMeta.version}`,
					className: "relative z-10 w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-surface border border-hairline-strong shadow-xl overflow-hidden",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "px-5 py-4 border-b border-hairline flex items-center justify-between gap-3",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("h2", {
								className: "text-sm font-semibold text-ink tabular-nums",
								children: [
									"Apply v",
									confirmApplyMeta.version,
									"?"
								]
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
								type: "button",
								disabled: busyAction === "apply",
								onClick: () => setConfirmApplyMeta(null),
								"aria-label": "Close confirmation",
								className: "h-9 w-9 inline-flex items-center justify-center rounded-lg text-ink-muted hover:text-ink hover:bg-surface-hover disabled:opacity-40",
								children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(X, {
									className: "h-4 w-4",
									"aria-hidden": "true"
								})
							})]
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "p-5 space-y-3 text-xs text-ink-muted leading-relaxed",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", { children: [
								"This will restore all devices, groups, schedules, and settings back to",
								" ",
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
									className: "font-semibold text-ink",
									children: ["v", confirmApplyMeta.version]
								}),
								", and publish it as",
								" ",
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
									className: "font-semibold text-ink",
									children: ["v", liveVersionNumber + 1]
								}),
								"."
							] }), hasPendingDraft && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "p-3 rounded-xl border border-hairline-strong bg-surface-2 flex items-start gap-2.5 text-status-warn",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(TriangleAlert, {
									className: "h-4 w-4 shrink-0 mt-0.5",
									"aria-hidden": "true"
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", { children: [
									"You have ",
									draftState.pendingActionCount,
									" unsaved change",
									draftState.pendingActionCount === 1 ? "" : "s",
									". Applying v",
									confirmApplyMeta.version,
									" will discard them."
								] })]
							})]
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "px-5 py-3.5 border-t border-hairline bg-surface-2/40 flex items-center justify-end gap-2 pb-safe-sheet sm:pb-3.5",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
								type: "button",
								disabled: busyAction === "apply",
								onClick: () => setConfirmApplyMeta(null),
								className: "h-10 sm:h-9 px-4 rounded-xl border border-hairline-strong bg-surface text-xs font-medium text-ink hover:bg-surface-hover disabled:opacity-40 whitespace-nowrap",
								children: "Cancel"
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
								type: "button",
								disabled: busyAction === "apply",
								onClick: () => void handleConfirmApply(),
								className: "h-10 sm:h-9 px-4 rounded-xl bg-brand text-on-brand text-xs font-semibold hover:bg-brand-hover disabled:opacity-40 inline-flex items-center gap-1.5 whitespace-nowrap",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(RotateCcw, {
									className: "h-3.5 w-3.5",
									"aria-hidden": "true"
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: busyAction === "apply" ? "Applying…" : `Apply as v${liveVersionNumber + 1}` })]
							})]
						})
					]
				})]
			})
		]
	});
};
// src/routes/_authed/preview.tsx?tsr-split=component
function PreviewRouteComponent() {
	const { preview, versions, previousPublished } = Route.useLoaderData();
	const { account, draftState, busyAction, onPublish, onApplyConfigVersion, notify } = useAppContext();
	if (!account) return null;
	return /* @__PURE__ */ (0, import_jsx_runtime.jsx)(PreviewPage, {
		account,
		data: preview,
		versions,
		previousPublished,
		draftState,
		busyAction,
		onPublish,
		onApplyVersion: onApplyConfigVersion,
		onNotify: notify
	});
}
export { PreviewRouteComponent as component };
