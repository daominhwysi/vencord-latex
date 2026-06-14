/*
 * Vencord, a Discord client mod
 * Copyright (c) 2025 Vendicated and contributors
 *
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { SelectedChannelStore } from "@webpack/common";
import definePlugin from "@utils/types";

// Dynamic KaTeX loading state
let katexLoaded = false;
let katexLoadingPromise: Promise<void> | null = null;

let observer: MutationObserver | null = null;
let navigationInterval: any = null;
let navigateTimeoutId: number | null = null;

// Batching and debounce queue to prevent message update race conditions
const pendingNodes = new Set<Element>();
let debounceTimeoutId: number | null = null;

// Move regex definition and sanitization to module scope to avoid re-allocation in loops
const UNICODE_RE = /\\unicode/g;
const sanitize = (x: string) => x.replaceAll(UNICODE_RE, "");

/**
 * Localized DOM node method patching to prevent React's reconciler from throwing
 * "NotFoundError" when nodes are wrapped or hidden during LaTeX parsing.
 * This avoids global pollution of Node.prototype.
 */
function patchMessageNode(node: Element) {
    if ((node as any)._patched) return;
    (node as any)._patched = true;

    const originalRemoveChild = node.removeChild;
    node.removeChild = function(this: Node, child: any) {
        if (child && child.parentNode === this) {
            return originalRemoveChild.call(this, child);
        }
        return child;
    };

    const originalInsertBefore = node.insertBefore;
    node.insertBefore = function(this: Node, newChild: any, refChild: any) {
        if (refChild && refChild.parentNode !== this) {
            return originalInsertBefore.call(this, newChild, null);
        }
        return originalInsertBefore.call(this, newChild, refChild);
    };

    const originalReplaceChild = node.replaceChild;
    node.replaceChild = function(this: Node, newChild: any, oldChild: any) {
        if (oldChild && oldChild.parentNode !== this) {
            this.appendChild(newChild);
            return oldChild;
        }
        return originalReplaceChild.call(this, newChild, oldChild);
    };
}

function hasClassPrefix(element: HTMLElement, prefix: string): boolean {
    return typeof element.className === "string" && element.className.includes(prefix);
}

function loadKaTeX(): Promise<void> {
    if (katexLoaded) return Promise.resolve();
    if (katexLoadingPromise) return katexLoadingPromise;

    katexLoadingPromise = new Promise<void>((resolve, reject) => {
        if ((window as any).katex) {
            katexLoaded = true;
            resolve();
            return;
        }

        // Load KaTeX CSS
        const link = document.createElement("link");
        link.rel = "stylesheet";
        link.href = "https://cdn.jsdelivr.net/npm/katex@0.16.8/dist/katex.min.css";
        link.id = "katex-css-loader";
        document.head.appendChild(link);

        // Inject custom styles for raw LaTeX display to avoid repeated inline assignments
        const style = document.createElement("style");
        style.id = "katex-custom-styles";
        style.textContent = `
            .latex-raw {
                position: absolute;
                width: 1px;
                height: 1px;
                padding: 0;
                margin: -1px;
                overflow: hidden;
                clip: rect(0, 0, 0, 0);
                border: 0;
                display: inline-block;
                white-space: nowrap;
            }
        `;
        document.head.appendChild(style);

        // Load KaTeX JS
        const script = document.createElement("script");
        script.src = "https://cdn.jsdelivr.net/npm/katex@0.16.8/dist/katex.min.js";
        script.id = "katex-script-loader";
        script.async = true;
        script.onload = () => {
            katexLoaded = true;
            resolve();
        };
        script.onerror = (err) => {
            reject(new Error("Failed to load KaTeX script"));
        };
        document.head.appendChild(script);
    });

    return katexLoadingPromise;
}

function unloadKaTeX() {
    const script = document.getElementById("katex-script-loader");
    if (script) script.remove();
    const link = document.getElementById("katex-css-loader");
    if (link) link.remove();
    const customStyle = document.getElementById("katex-custom-styles");
    if (customStyle) customStyle.remove();

    (window as any).katex = undefined;
    katexLoaded = false;
    katexLoadingPromise = null;
}

function renderMath(formula: string, element: HTMLElement, isDisplay: boolean) {
    if ((window as any).katex) {
        try {
            (window as any).katex.render(formula, element, {
                displayMode: isDisplay,
                throwOnError: false,
                trust: true
            });
        } catch (err) {
            console.error("[LaTeXRenderer] KaTeX render error:", err);
            element.textContent = formula;
        }
    } else {
        element.textContent = formula;
    }
}

function parseCodeElements(messageContent: Element): boolean {
    let containsTex = false;

    messageContent.querySelectorAll("code").forEach((codeElement) => {
        const codeText = codeElement.textContent || codeElement.innerHTML;

        // Handles multiline code blocks (inside pre tags)
        function findCodeElement(el: Element): Element {
            const lineblockElem = el.closest("pre");
            return lineblockElem ? lineblockElem : el;
        }

        const targetElement = findCodeElement(codeElement) as HTMLElement;
        if (targetElement.classList.contains("latex-hidden")) {
            containsTex = true;
            return;
        }

        let isDisplay = false;
        let formula = "";
        let matched = false;

        // priority check order: display math is checked before inline math
        if (
            (codeText.startsWith("$$") && codeText.endsWith("$$")) ||
            (codeText.startsWith("\\[") && codeText.endsWith("\\]"))
        ) {
            isDisplay = true;
            formula = codeText.slice(2, -2);
            matched = true;
        } else if (codeText.startsWith("$") && codeText.endsWith("$")) {
            isDisplay = false;
            formula = codeText.slice(1, -1);
            matched = true;
        } else if (codeText.startsWith("\\(") && codeText.endsWith("\\)")) {
            isDisplay = false;
            formula = codeText.slice(2, -2);
            matched = true;
        }

        if (matched) {
            const containerSpan = document.createElement("span");
            containerSpan.className = "latex-container";

            const mathSpan = document.createElement("span");
            mathSpan.className = "latex-math";
            mathSpan.style.userSelect = "none";
            (mathSpan.style as any).webkitUserSelect = "none";
            (mathSpan.style as any).msUserSelect = "none";

            // Render math directly using KaTeX
            renderMath(sanitize(formula), mathSpan, isDisplay);

            const rawSpan = document.createElement("span");
            rawSpan.className = "latex-raw";

            const rawDelimStart = isDisplay ? "$$" : "$";
            const rawDelimEnd = isDisplay ? "$$" : "$";
            rawSpan.textContent = `${rawDelimStart}${formula}${rawDelimEnd}`;

            containerSpan.appendChild(mathSpan);
            containerSpan.appendChild(rawSpan);

            // Hide original element instead of replacing it to prevent React crashes
            targetElement.style.display = "none";
            targetElement.classList.add("latex-hidden");
            targetElement.parentNode?.insertBefore(containerSpan, targetElement.nextSibling);
            containsTex = true;
        }
    });

    return containsTex;
}

/**
 * Parses raw text nodes to locate and render LaTeX formulas.
 * Optimized to walk through siblings directly, completing traversal in O(n) time
 * and avoiding array reallocation.
 */
function parseMultilineRawText(messageContent: Element): boolean {
    let changed = false;
    let currNode = messageContent.firstChild;

    while (currNode) {
        const startNode = currNode;
        
        if (
            startNode.nodeName === "CODE" || 
            startNode.nodeName === "PRE" || 
            startNode.nodeName === "SCRIPT" || 
            startNode.nodeName === "STYLE" ||
            (startNode instanceof HTMLElement && (
                startNode.classList.contains("latex-raw") ||
                startNode.classList.contains("latex-math") ||
                startNode.classList.contains("latex-container") ||
                startNode.classList.contains("latex-raw-source")
            ))
        ) {
            currNode = currNode.nextSibling;
            continue;
        }

        const startText = startNode.textContent || "";
        const displayIdx = startText.indexOf("$$");
        const displayBracketIdx = startText.indexOf("\\[");
        const inlineIdx = startText.indexOf("$");
        const inlineBracketIdx = startText.indexOf("\\(");

        let delim = "";
        let delimIndex = -1;
        let isDisplay = false;

        const checkDelim = (idx: number, d: string, display: boolean) => {
            if (idx !== -1) {
                if (delimIndex === -1 || idx < delimIndex) {
                    delimIndex = idx;
                    delim = d;
                    isDisplay = display;
                }
            }
        };

        // INVARIANT: Display delimiters ($$ and \[) MUST be checked before their
        // inline counterparts ($ and \() because they share the same start index.
        // checkDelim uses strict < so the first match at a given position wins.
        checkDelim(displayIdx, "$$", true);
        checkDelim(displayBracketIdx, "\\[", true);
        checkDelim(inlineIdx, "$", false);
        checkDelim(inlineBracketIdx, "\\(", false);

        if (delimIndex === -1) {
            currNode = currNode.nextSibling;
            continue;
        }

        // Inline $ safety check
        if (delim === "$") {
            const nextChar = startText[delimIndex + 1];
            if (!nextChar || nextChar === " " || nextChar === "\t" || nextChar === "\n") {
                currNode = currNode.nextSibling;
                continue;
            }
        }

        const endDelim = delim === "$$" ? "$$" :
                        delim === "\\[" ? "\\]" :
                        delim === "$" ? "$" : "\\)";

        let foundEnd = false;
        let endIndex = -1;
        let endNode: Node | null = null;

        let searchNode: Node | null = startNode;
        while (searchNode) {
            if (searchNode.nodeName === "CODE" || searchNode.nodeName === "PRE" || searchNode.nodeName === "SCRIPT" || searchNode.nodeName === "STYLE") {
                break;
            }
            const text = searchNode.textContent || "";
            const searchStart = (searchNode === startNode) ? delimIndex + delim.length : 0;
            const idx = text.indexOf(endDelim, searchStart);

            if (idx !== -1) {
                if (endDelim === "$") {
                    const prevChar = text[idx - 1];
                    if (prevChar === " " || prevChar === "\t" || prevChar === "\n") {
                        searchNode = searchNode.nextSibling;
                        continue;
                    }
                }
                foundEnd = true;
                endIndex = idx;
                endNode = searchNode;
                break;
            }
            searchNode = searchNode.nextSibling;
        }

        if (!foundEnd || !endNode) {
            currNode = currNode.nextSibling;
            continue;
        }

        const formulaParts: string[] = [];
        let collectNode: Node | null = startNode;
        while (collectNode) {
            let text = collectNode.textContent || "";
            if (collectNode.nodeName === "BR") {
                text = "\n";
            }

            if (collectNode === startNode && collectNode === endNode) {
                formulaParts.push(text.substring(delimIndex + delim.length, endIndex));
            } else if (collectNode === startNode) {
                formulaParts.push(text.substring(delimIndex + delim.length));
            } else if (collectNode === endNode) {
                formulaParts.push(text.substring(0, endIndex));
            } else {
                formulaParts.push(text);
            }

            if (collectNode === endNode) break;
            collectNode = collectNode.nextSibling;
        }

        const formulaText = formulaParts.join("");

        const containerSpan = document.createElement("span");
        containerSpan.className = "latex-container";

        const mathSpan = document.createElement("span");
        mathSpan.className = "latex-math";
        mathSpan.style.userSelect = "none";
        (mathSpan.style as any).webkitUserSelect = "none";
        (mathSpan.style as any).msUserSelect = "none";

        // Render math directly using KaTeX
        renderMath(sanitize(formulaText), mathSpan, isDisplay);

        const rawSpan = document.createElement("span");
        rawSpan.className = "latex-raw";
        rawSpan.textContent = `${delim}${formulaText}${endDelim}`;

        containerSpan.appendChild(mathSpan);
        containerSpan.appendChild(rawSpan);

        // Split text nodes non-destructively
        let formulaStartNode: Node = startNode;
        if (startNode.nodeType === 3 && delimIndex > 0) {
            formulaStartNode = (startNode as Text).splitText(delimIndex);
        }

        let formulaEndNode: Node = endNode;
        if (endNode.nodeType === 3) {
            if (endNode === startNode) {
                const relativeEnd = endIndex - delimIndex + endDelim.length;
                if (relativeEnd < formulaStartNode.textContent!.length) {
                    (formulaStartNode as Text).splitText(relativeEnd);
                }
                formulaEndNode = formulaStartNode;
            } else {
                const relativeEnd = endIndex + endDelim.length;
                if (relativeEnd < endNode.textContent!.length) {
                    (endNode as Text).splitText(relativeEnd);
                }
            }
        }

        // Wrap the formula nodes in a hidden raw source container instead of deleting them
        const rawSourceSpan = document.createElement("span");
        rawSourceSpan.className = "latex-raw-source";
        rawSourceSpan.style.display = "none";

        messageContent.insertBefore(rawSourceSpan, formulaStartNode);

        let curr: Node | null = formulaStartNode;
        const nodesToMove: Node[] = [];
        while (curr) {
            nodesToMove.push(curr);
            if (curr === formulaEndNode) {
                break;
            }
            curr = curr.nextSibling;
        }

        nodesToMove.forEach(node => {
            rawSourceSpan.appendChild(node);
        });

        messageContent.insertBefore(containerSpan, rawSourceSpan.nextSibling);

        changed = true;
        currNode = containerSpan.nextSibling;
    }

    return changed;
}

function cleanupMessage(messageContent: Element) {
    // Remove all previously rendered latex containers
    messageContent.querySelectorAll(".latex-container").forEach(el => el.remove());

    // Restore any hidden code/pre elements
    messageContent.querySelectorAll(".latex-hidden").forEach((el) => {
        (el as HTMLElement).style.display = "";
        el.classList.remove("latex-hidden");
    });

    // Unwrap all raw source containers to restore original text nodes
    messageContent.querySelectorAll(".latex-raw-source").forEach((rawSource) => {
        while (rawSource.firstChild) {
            rawSource.parentNode?.insertBefore(rawSource.firstChild, rawSource);
        }
        rawSource.remove();
    });

    // Merge fragmented text nodes left behind by splitText() calls
    messageContent.normalize();
}

function parseMessage(messageContent: Element): boolean {
    const codeTex = parseCodeElements(messageContent);
    const rawTex = parseMultilineRawText(messageContent);
    return codeTex || rawTex;
}

function formatMessage(messageContent: Element) {
    patchMessageNode(messageContent);
    cleanupMessage(messageContent);
    parseMessage(messageContent);
}

function scheduleParse(node: Element) {
    pendingNodes.add(node);
    if (debounceTimeoutId !== null) {
        window.clearTimeout(debounceTimeoutId);
    }
    debounceTimeoutId = window.setTimeout(() => {
        pendingNodes.forEach(formatMessage);
        pendingNodes.clear();
        debounceTimeoutId = null;
    }, 150); // 150ms provides seamless real-time response
}

function handleMutations(mutationsList: MutationRecord[]) {
    for (const mutation of mutationsList) {
        if (mutation.type === "childList") {
            for (const node of Array.from(mutation.addedNodes)) {
                if (node instanceof HTMLElement) {
                    if (hasClassPrefix(node, "messageContent_")) {
                        scheduleParse(node);
                    } else {
                        const contentEl = node.querySelector('[class*="messageContent_"]');
                        if (contentEl) {
                            scheduleParse(contentEl);
                        }
                    }
                }
            }
        } else if (mutation.type === "characterData") {
            const targetParent = mutation.target.parentElement;
            if (targetParent) {
                const messageContent = targetParent.closest('[class*="messageContent_"]');
                if (messageContent) {
                    scheduleParse(messageContent);
                }
            }
        }
    }
}

function onNavigate() {
    if (observer) {
        observer.disconnect();
    } else {
        observer = new MutationObserver(handleMutations);
    }

    if (navigationInterval) {
        clearInterval(navigationInterval);
        navigationInterval = null;
    }

    const runScan = () => {
        const scroller = document.querySelector('[class*="scrollerInner_"]');
        if (scroller) {
            scroller.querySelectorAll('[class*="messageContent_"]').forEach(formatMessage);

            if (observer) {
                observer.observe(scroller, {
                    childList: true,
                    subtree: true,
                    characterData: true,
                });
            }
            return true;
        }
        return false;
    };

    // Delay the initial scan by 150ms to allow React to unmount the old scroller and mount the new one
    navigateTimeoutId = window.setTimeout(() => {
        navigateTimeoutId = null;
        if (!runScan()) {
            let retries = 0; // Enclosed local to the interval callback closure
            navigationInterval = setInterval(() => {
                retries++;
                if (runScan() || retries > 15) {
                    if (navigationInterval) {
                        clearInterval(navigationInterval);
                        navigationInterval = null;
                    }
                }
            }, 300);
        }
    }, 150);
}

export default definePlugin({
    name: "LaTeXRenderer",
    description: "Renders LaTeX equations inside messages properly using KaTeX.",
    authors: [
        {
            name: "daominhwysi",
            id: 0n
        }
    ],
    start() {
        console.log("[LaTeXRenderer] Plugin starting...");
        loadKaTeX().then(() => {
            console.log("[LaTeXRenderer] KaTeX loaded successfully. Binding observer.");
            onNavigate();
            if (typeof SelectedChannelStore !== "undefined" && SelectedChannelStore?.addChangeListener) {
                SelectedChannelStore.addChangeListener(onNavigate);
            }
        }).catch(err => {
            console.error("[LaTeXRenderer] Failed to initialize KaTeX:", err);
        });
    },
    stop() {
        if (typeof SelectedChannelStore !== "undefined" && SelectedChannelStore?.removeChangeListener) {
            SelectedChannelStore.removeChangeListener(onNavigate);
        }
        if (observer) {
            observer.disconnect();
            observer = null;
        }

        // Clear all pending timers to prevent zombie renders after plugin stop
        if (debounceTimeoutId !== null) {
            window.clearTimeout(debounceTimeoutId);
            debounceTimeoutId = null;
        }
        pendingNodes.clear();

        if (navigateTimeoutId !== null) {
            window.clearTimeout(navigateTimeoutId);
            navigateTimeoutId = null;
        }
        if (navigationInterval) {
            clearInterval(navigationInterval);
            navigationInterval = null;
        }

        unloadKaTeX();
    }
});
