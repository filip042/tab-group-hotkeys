(async function init() {
    const commands = await browser.commands.getAll();
    const list = document.querySelector("#shortcuts");

    for (const command of commands) {
        const row = document.createElement("li");
        row.textContent = `${command.description}: ${command.shortcut || "Not set"}`;
        list.appendChild(row);
    }

    const remap = document.querySelector("#remap-link");
    remap.addEventListener("click", () => browser.commands.openShortcutSettings());

    const reset = document.querySelector("#reset-link");
    reset.addEventListener("click", async () => {
        if (confirm("Are you sure you want to reset all shortcuts?") === false) {
            return;
        }
        await Promise.all(commands.map((c) => browser.commands.reset(c.name)));
        location.reload();
    });
})();