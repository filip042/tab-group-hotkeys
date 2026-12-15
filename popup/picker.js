(async function route() {
    const mode = await browser.runtime.sendMessage({ type: "get-mode" });

    if (mode === "new-tab" || mode === "move-tab") {
        await buildSelector(mode);
    } else if (mode === "cycle") {
        await buildCycle();
    } else {
        location.replace("settings.html");
        return;
    }

    const buttons = [...document.querySelectorAll("#popup-content button")];
    buttons.forEach((b, i) => {
        if (i < 8) {
            b.dataset.key = i + 1;
            b.setAttribute("aria-keyshortcuts", String(i + 1))
        }
    });
    if (buttons.length > 8) {
        buttons.at(-1).dataset.key = 9;
        buttons.at(-1).setAttribute("aria-keyshortcuts", String(9))
    }

    document.addEventListener("keydown", (e) => {
        const digit = /^Digit([1-9])$/.exec(e.code)?.[1] ?? (e.code.startsWith("Numpad") && /^[1-9]$/.test(e.key) ? e.key : null);
        if (e.key !== "ArrowDown" && e.key !== "ArrowUp" && !digit) {
            return;
        }

        const buttons = [...document.querySelectorAll("#popup-content button")];
        if (buttons.length === 0) { // failsafe, shouldn't happen
            return;
        }

        if (digit) {
            const digitVal = Number(digit);
            const index = digitVal === 9 ? buttons.length - 1 : Math.min(digitVal - 1, buttons.length - 1);
            buttons[index]?.focus();
            e.preventDefault();
            return;
        }

        moveFocus(e.key === "ArrowDown" ? 1 : -1);
        e.preventDefault();
    });
})();

async function buildSelector(mode) {
    document.querySelector("#heading").textContent = mode === "new-tab" ? "Open new tab in…" : "Move tab to…";
    const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
    const groups = await browser.tabGroups.query({ windowId: tab.windowId });

    const noGroupButton = document.createElement("button");
    noGroupButton.textContent = "No group";
    noGroupButton.addEventListener("click", async () => {
        if (mode === "new-tab") {
            await browser.tabs.create({ windowId: tab.windowId });
        } else {
            await browser.tabs.ungroup(tab.id);
        }
        window.close();
    });
    document.querySelector("#popup-content").appendChild(noGroupButton);

    for (const group of groups) {
        if (mode === "move-tab" && group.id === tab.groupId) {
            continue;
        }
        const button = document.createElement("button");
        button.textContent = group.title || "Unnamed group";
        button.dataset.color = group.color;
        button.addEventListener("click", async () => {
            if (mode === "new-tab") {
                await browser.runtime.sendMessage({ type: "new-tab-at-end-of-group", groupId: group.id, windowId: tab.windowId });
            } else {
                await browser.tabs.group({ groupId: group.id, tabIds: tab.id });
                const tabs = await browser.tabs.query({ windowId: tab.windowId });
                const lastIndex = Math.max(...tabs.filter((t) => t.groupId === group.id).map((t) => t.index));
                await browser.tabs.move(tab.id, { index: lastIndex });
            }
            window.close();
        })
        document.querySelector("#popup-content").appendChild(button);
    }
    document.querySelector("#popup-content button")?.focus();
}

async function buildCycle() {
    const port = browser.runtime.connect({ name: "cycle-picker" });
    port.onMessage.addListener((msg) => {
        if (msg.type === "advance") moveFocus(1);
    });

    document.body.classList.add("cycle");
    document.querySelector("#heading").textContent = "Switcher";

    const [tabs, groups] = await Promise.all([
        browser.tabs.query({ currentWindow: true }),
        browser.tabGroups.query({ windowId: browser.windows.WINDOW_ID_CURRENT }),
    ]);

    const active = tabs.find((t) => t.active);
    const inGroup = active.groupId !== -1;

    const byId = new Map(groups.map((g) => [g.id, g]));
    const container = document.querySelector("#popup-content");

    for (const recentTab of recentTabPerGroup(tabs)) {
        const group = byId.get(recentTab.groupId);
        const button = document.createElement("button");
        button.textContent = group.title || "Unnamed group";
        button.dataset.color = group.color;
        button.addEventListener("click", async () => {
            await browser.tabs.update(recentTab.id, { active: true });
            window.close();
        });
        container.appendChild(button);
    }

    const buttons = container.querySelectorAll("button");

    if (buttons.length === 0) {
        const empty = document.querySelector("#empty-content");
        empty.classList.remove("hidden");
        empty.focus();
    }

    if (inGroup) {
        buttons[0]?.classList.add("current");
        buttons[0]?.setAttribute("aria-current", "true");
        (buttons[1] ?? buttons[0])?.focus();
    } else {
        buttons[0]?.focus();
    }
}

function recentTabPerGroup (tabs) {
    return Object.values(Object.groupBy(tabs, (t) => t.groupId))
        .map((group) => group.reduce((best, t) => (t.lastAccessed > best.lastAccessed ? t : best)))
        .filter((t) => t.groupId !== -1)
        .sort((a, b) => b.lastAccessed - a.lastAccessed);
}

function moveFocus(step) {
    const buttons = [...document.querySelectorAll("#popup-content button")];
    if (buttons.length === 0) {
        return;
    }
    const i = buttons.indexOf(document.activeElement);
    buttons[(i + step + buttons.length) % buttons.length].focus();
}
