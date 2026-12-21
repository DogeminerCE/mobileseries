const { chromium } = require("playwright-core");
const dir = process.env.ROY_SCREENSHOTS || ".royale-runtime";
(async () => {
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    const p = await browser.newPage({
      viewport: { width: 1440, height: 1000 },
    });
    p.on("pageerror", console.error);
    p.setDefaultTimeout(6000);
    await p.addInitScript(() => {
      if (/Discord|Instagram/.test(navigator.userAgent))
        throw Error("Wrong browser");
    });
    let release;
    const gate = new Promise((resolve) => (release = resolve));
    await p.route("http://127.0.0.1:8187/**", async (route) => {
      await gate;
      await route.continue();
    });
    await p.goto("http://127.0.0.1:5191");
    await p.getByText("Demo admin", { exact: false }).waitFor();
    p.on("pageerror", (err) => {
      process.exitCode = 1;
    });

    async function shots(name) {
      for (const width of [390, 844, 2000, 1440]) {
        await p.setViewportSize({
          width,
          height:
            width === 390
              ? 844
              : width === 844
                ? 390
                : width === 2000
                  ? 1397
                  : 1000,
        });
        await p.waitForTimeout(200);
        console.log(
          name,
          width,
          await p.evaluate(() => document.body.scrollWidth),
        );
        if (await p.evaluate(() => document.body.scrollWidth > innerWidth))
          throw Error("Horizontal overflow");
        if (name === "standings")
          await p.evaluate(() => {
            const row = document.querySelector(".scroll .row"),
              pin = document.querySelector(".pin");
            for (const i of [0, 2, 3, 4, 5])
              if (
                Math.abs(
                  row.children[i].getBoundingClientRect().x -
                    pin.children[i].getBoundingClientRect().x,
                ) > 0.5
              )
                throw Error("Misaligned pin");
            console.log(
              document.querySelector("footer").getBoundingClientRect().bottom,
            );
          });
        if (width === 390)
          await p.screenshot({ path: dir + "/" + name + "-screen390.png" });
        await p.screenshot({
          path: dir + "/" + name + width + ".png",
          fullPage: !(await p.locator("dialog[open]").count()),
        });
      }
    }
    await p.getByText("Loading standings…").waitFor();
    await shots("loading");
    release();
    await p.getByText(/No games published/).waitFor();
    await p.unroute("http://127.0.0.1:8187/**");
    await p.getByText("Qualifier 2").click();
    await shots("empty");
    await p.getByText("Grand Final").click();
    await p.getByText(/1\/3\/27/).waitFor();
    await shots("final");
    await p.getByText("Qualifier 1").click();
    await p.evaluate(async () => {
      const { db, demo } = await import("/src/client.ts");
      if (!demo || db.app.options.projectId !== "demo-royale")
        throw Error("not demo");
      const { save } = await import("/src/store.ts");
      const { defaults, templates } = await import("/src/royale.ts");
      const duos = Array.from({ length: 20 }, (_, i) => ({
        key: "d" + i,
        players: ["Nova", "Echo"].map((name) => ({
          name:
            i === 6
              ? "長い名前のプレイヤー✧" + name
              : i === 9
                ? "VeryLongTournamentPlayerName" + name
                : name + " " + (i + 1),
          ...(i === 1 ? { country: name === "Nova" ? "GB" : "JP" } : {}),
          id: i === 12 && name === "Nova" ? "a".repeat(32) : null,
        })),
      }));
      await save(db, "q1", "demo", {
        config: {
          ...defaults[0],
          ...templates[0].points,
          duos,
          visible: true,
          map: "/venture-blitz-map.webp",
          ties: defaults[0].ties,
        },
      });
      window.otherSave = (prizes = defaults[0].prizes) =>
        save(db, "q1", "demo", {
          config: {
            ...defaults[0],
            duos,
            visible: true,
            map: "/venture-blitz-map.webp",
            prizes,
          },
        });
      window.submit = () =>
        save(db, "q1", "demo", {
          match: {
            schemaVersion: 1,
            source: "manual",
            matchId: crypto.randomUUID(),
            startedAt: null,
            fileSha256: null,
            durationMs: null,
            gameVersion: null,
            playlist: null,
            complete: true,
            warnings: [],
            teams: duos.map((d, i) => ({
              teamIndex: i,
              placement: i + 1,
              players: d.players.map((a) => ({
                displayName: a.name,
                epicAccountId: null,
                isBot: false,
                eliminations: (21 - i) % 7,
              })),
            })),
          },
        });
    });
    await p.evaluate(() => window.submit());
    await p.getByText("Nova 1", { exact: true }).waitFor();
    console.log("live update", await p.locator(".row").count());
    await shots("standings");
    await p.setViewportSize({ width: 2000, height: 1397 });
    console.log(
      "geometry",
      await p.evaluate(() =>
        Object.fromEntries(
          [
            "h1",
            ".search",
            ".labels",
            ".scroll .row",
            ".scroll>div:nth-child(2) .row",
            "aside",
            ".pts",
            ".pinned",
            ".actions",
          ].map((selector) => {
            const { x, y, width, height } = document
              .querySelector(selector)
              .getBoundingClientRect();
            return [selector, [x, y, width, height].map(Math.round)];
          }),
        ),
      ),
    );
    await p.setViewportSize({ width: 1440, height: 1000 });
    await p.locator(".scroll .row").nth(2).click();
    const points = await p.locator("aside .pts").textContent();
    await p
      .locator(".scroll")
      .evaluate((el) => (el.scrollTop = el.scrollHeight));
    await p.waitForTimeout(300);
    await p.evaluate(() => window.otherSave());
    await p.waitForTimeout(400);
    if (
      !(await p.locator(".scroll").evaluate((el) => el.scrollTop > 0)) ||
      (await p.locator("aside .pts").textContent()) !== points
    )
      throw Error("Lost selection or scroll");
    await p.getByPlaceholder("Player search").fill("Nova 12");
    if ((await p.locator(".scroll .row").count()) !== 1)
      throw Error("Search failed");
    await shots("search");
    await p.getByPlaceholder("Player search").fill("");
    await p.getByRole("switch").click();
    await shots("qualified");
    await p.getByRole("switch").click();
    for (const title of ["Profile", "Qualification Rules"]) {
      await p.getByText(title, { exact: true }).click();
      await shots(title === "Profile" ? "profile" : "rules");
      await p.getByRole("button", { name: "Back", exact: true }).click();
      await p.locator("dialog").waitFor({ state: "detached" });
    }
    await p.context().setOffline(true);
    await p.getByText(/Offline · reconnecting/).waitFor();
    await p.locator(".pin").waitFor();
    await shots("offline");
    await p.context().setOffline(false);
    await p.locator(".notice").waitFor({ state: "detached" });
    await p.getByText("Admin", { exact: true }).click();
    await p.getByText("Session settings & roster").click();
    const title = p.getByLabel("Session", { exact: true });
    await title.fill("Local edits");
    await p.evaluate(async () => {
      const { db, demo } = await import("/src/client.ts");
      if (!demo || db.app.options.projectId !== "demo-royale")
        throw Error("not demo");
      const { save } = await import("/src/store.ts");

      await window.otherSave("New split pending");
    });
    await p.getByText(/Settings changed elsewhere/).waitFor();
    if ((await title.inputValue()) !== "Local edits") throw Error("Lost edits");
    for (const width of [390, 844, 2000, 1440]) {
      await p.setViewportSize({
        width,
        height:
          width === 390
            ? 844
            : width === 844
              ? 390
              : width === 2000
                ? 1397
                : 1000,
      });
      await p.evaluate(() => scrollTo(0, 0));
      await p.screenshot({ path: dir + "/conflict" + width + ".png" });
    }
    await p.getByText("Reload saved settings").click();
    await p.getByText("Qualifier 1", { exact: false }).first().click();

    await p.setViewportSize({ width: 390, height: 844 });
    await p.locator(".row").first().click();
    await p.getByText("Duo stats", { exact: true }).waitFor();
    await p.screenshot({ path: dir + "/duo-stats390.png" });
    await p.keyboard.press("Escape");
    await p.locator("dialog").waitFor({ state: "detached" });
    await p.getByText("Match History", { exact: true }).click();
    await shots("expanded");
    await p.keyboard.press("Escape");
    await p.locator("dialog").waitFor({ state: "detached" });
    const viewer = await browser.newPage();
    await viewer.goto("http://127.0.0.1:5191");
    await viewer.getByText(/1 \/ 5 games/).waitFor();
    p.on("dialog", async (d) => {
      console.log(d.message());
      await d.accept();
    });
    for (const [game, width] of [
      [2, 390],
      [3, 1440],
    ]) {
      await p.setViewportSize({
        width,
        height:
          width === 390
            ? 844
            : width === 844
              ? 390
              : width === 2000
                ? 1397
                : 1000,
      });
      await p.getByText("Admin", { exact: true }).click();
      const settings = p.getByText("Session settings & roster");
      await settings.click();
      await p.evaluate(() => scrollTo(0, 0));
      await p.screenshot({
        path: dir + "/settings" + width + ".png",
        fullPage: !(await p.locator("dialog[open]").count()),
      });
      const template = p.getByRole("button", {
        name: "Duos Reload Cash Cup (Build)",
      });
      const confirmation = p.waitForEvent("dialog");
      await template.click();
      if (!(await confirmation).message().includes("Replace"))
        throw Error("Missing confirmation");
      await settings.click();
      await p.getByText("Enter from screenshot").click();
      await p.locator("input[type=file]").setInputFiles([]);
      await p.getByLabel("Remove team").first().click();
      await p.getByText("Undo removal").click();
      const rows = p.locator(".entry");
      await rows.first().locator("input").first().fill("101");
      if ((await rows.count()) !== 20) throw Error("lost rows");
      await p.reload();
      await p.getByText("Admin", { exact: true }).click();
      await rows.first().waitFor();
      if ((await rows.first().locator("input").first().inputValue()) !== "101")
        throw Error("draft");
      for (let i = 0; i < 20; i++) {
        if (i === 10)
          await p.evaluate(async () => {
            const { db, demo } = await import("/src/client.ts");
            if (!demo || db.app.options.projectId !== "demo-royale")
              throw Error("not demo");
            const { save } = await import("/src/store.ts");
            await save(db, "q1", "demo", {
              match: {
                schemaVersion: 1,
                source: "replay",
                matchId: crypto.randomUUID(),
                startedAt: null,
                fileSha256: null,
                durationMs: null,
                gameVersion: null,
                playlist: null,
                complete: false,
                warnings: [],
                teams: [],
              },
            });
          });
        for (let j = 0; j < 3; j++)
          await rows
            .nth(i)
            .locator("input")
            .nth(j)
            .fill(String(j === 0 ? i + 1 : i % 5));
      }
      for (const [name, fraction] of [
        ["top", 0],
        ["middle", 0.5],
        ["bottom", 1],
      ]) {
        const y = await p.evaluate((f) => {
          scrollTo(
            0,
            f * (document.documentElement.scrollHeight - innerHeight),
          );
          return scrollY;
        }, fraction);
        if (fraction && !y) throw Error("Expected scroll");
        await p.waitForTimeout(100);
        console.log(width, name, y);
        await p.screenshot({ path: dir + "/admin-" + name + width + ".png" });
      }
      await p.screenshot({
        path: dir + "/admin" + width + ".png",
        fullPage: !(await p.locator("dialog[open]").count()),
      });
      console.log(
        "admin",
        width,
        await p.evaluate(() => document.body.scrollWidth),
      );
      await p.locator("section>label input[type=checkbox]").check();
      await p.getByText("Preview", { exact: true }).click();
      await p.getByText("Confirm published").click();
      await viewer
        .getByText(game + " / 5 games", { exact: false })
        .waitFor({ timeout: 5000 });
      console.log("viewer updated game", game, width);
    }
    await p.getByText("Drop Map", { exact: true }).click();
    await p.locator(".island").focus();
    await p.keyboard.press("ArrowLeft");
    await p.keyboard.press("Enter");
    await p.locator(".island b:not(.cursor)").waitFor();
    await shots("map");
    const island = await p.locator(".island").elementHandle();
    await p.getByText("Back", { exact: true }).click();
    await p.getByText("Drop Map", { exact: true }).click();
    if (!(await island.evaluate((el) => el.isConnected)))
      throw Error("Map was remounted");
  } finally {
    await browser.close();
  }
})();
