// ✦ Extra fül. Az app.js függvényeit használja, de annak működésén nem változtat.
(() => {
  const RARE_DAYS = 100; // ennyi naptól "rég nem látott"
  const picked = new Set();
  let all = [];

  const say = (text, bad = false) => {
    $("xMessage").textContent = text;
    $("xMessage").style.color = bad ? "#ff9a9a" : "#9ba5bb";
  };

  const days = item => parseInt(item.seen, 10) || 0;
  const isFresh = item => item.seen === "ÚJ" || days(item) > 1;

  const TYPES = { outfit: "skin", pickaxe: "pickaxe", emote: "emote", backpack: "backpack", glider: "glider", wrap: "wrap" };

  const unreleased = () => $("xNever").checked;
  const title = () =>
    unreleased() ? "Még nem volt a shopban" : $("xFresh").checked ? "Ma érkezett" : "Item Shop";

  // Új kozmetikumok, amiknek még nincs shop-előzménye
  async function loadUnreleased() {
    const res = await fetch(`${NEW_URL}&responseFlags=4`, { cache: "no-store" });
    if (!res.ok) throw new Error(`API-hiba: ${res.status}`);
    const json = await res.json();

    const raw = new Map((json.data?.items?.br || []).map(i => [i.id, i]));
    all = normalizeNew(json).filter(i => !raw.get(i.id)?.shopHistory?.length);
    for (const item of all) {
      item.type = TYPES[(raw.get(item.id)?.type?.value || "").toLowerCase()] || "other";
      item.fresh = false;
    }
    all.sort((a, b) =>
      a.rank - b.rank || Number(b.isSkin) - Number(a.isSkin) || a.name.localeCompare(b.name)
    );
  }

  async function loadShop() {
      const res = await fetch(API_URL, { cache: "no-store" });
      if (!res.ok) throw new Error(`API-hiba: ${res.status}`);
      const json = await res.json();

      const types = new Map();
      for (const e of json.data.entries) {
        for (const i of e.brItems || []) types.set(i.id, (i.type?.value || "").toLowerCase());
      }

      all = normalize(json).sort((a, b) =>
        a.rank - b.rank || Number(b.isSkin) - Number(a.isSkin) || a.name.localeCompare(b.name)
      );
      for (const item of all) {
        item.type = item.isBundle ? "bundle" : TYPES[types.get(item.id)] || "other";
        item.fresh = isFresh(item);
      }
      // A bundle akkor "ma érkezett", ha van benne ma érkezett tárgy
      for (const b of all.filter(i => i.isBundle)) {
        b.fresh = all.some(i => !i.isBundle && i.groupId === b.groupId && i.fresh);
      }
  }

  async function load() {
    say("Lekérés…");
    $("xGenerate").disabled = true;
    $("xNever").disabled = true;
    $("xFresh").disabled = unreleased();
    if (unreleased()) $("xFresh").checked = false;
    all = [];
    picked.clear();
    render();
    try {
      await (unreleased() ? loadUnreleased() : loadShop());
      render();
      $("xGenerate").disabled = false;
      say(`${all.length} tárgy betöltve.`);
    } catch (err) {
      say(err.message, true);
    } finally {
      $("xNever").disabled = false;
    }
  }

  function filtered() {
    const q = $("xSearch").value.trim().toLowerCase();
    const type = $("xType").value;
    return all.filter(i =>
      (!q || i.name.toLowerCase().includes(q)) &&
      (!type || i.type === type) &&
      (!$("xFresh").checked || i.fresh)
    );
  }

  // Ha van kijelölés, az számít; különben minden, ami a szűrőn átment
  const chosen = () => (picked.size ? all.filter(i => picked.has(i.id)) : filtered());

  function count() {
    $("xCount").textContent = `${filtered().length} látható · ${picked.size} kijelölve`;
  }

  function render() {
    const root = $("xItems");
    root.innerHTML = "";

    for (const item of filtered()) {
      const el = document.createElement("button");
      el.type = "button";
      el.className = "item selectable";
      const img = document.createElement("img");
      img.src = item.thumb || item.image;
      img.alt = "";
      img.loading = "lazy";
      const info = document.createElement("div");
      const name = document.createElement("div");
      name.className = "item-name";
      name.textContent = item.name;
      const meta = document.createElement("div");
      meta.className = "item-meta";
      meta.textContent = [
        item.price != null ? `${item.price} V-Bucks` : "",
        item.seen,
        days(item) >= RARE_DAYS ? "★ RITKA" : ""
      ].filter(Boolean).join(" · ");
      info.append(name, meta);
      el.append(img, info);

      const mark = () => {
        el.classList.toggle("selected", picked.has(item.id));
        el.setAttribute("aria-pressed", picked.has(item.id));
      };
      el.onclick = () => {
        if (!picked.delete(item.id)) picked.add(item.id);
        mark();
        count();
      };
      mark();
      root.append(el);
    }

    if (!root.children.length) root.textContent = "Nincs a szűrésnek megfelelő tárgy.";
    count();
  }

  // Régóta nem látott tárgy: vékony keret és kis csillag a sarokban
  function highlight(ctx, item, x, y, t, h) {
    if (days(item) < RARE_DAYS) return;
    ctx.save();
    roundedRectPath(ctx, x + 1.5, y + 1.5, t - 3, h - 3, t * 0.04);
    ctx.lineWidth = 3;
    ctx.strokeStyle = "rgba(255,214,90,0.6)";
    ctx.stroke();
    ctx.font = `900 ${t * 0.075}px ${FONT_FAMILY}`;
    ctx.fillStyle = "rgba(255,214,90,0.9)";
    ctx.shadowColor = "rgba(0,0,0,0.5)";
    ctx.shadowBlur = 4;
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillText("★", x + t * 0.04, y + t * 0.04);
    ctx.restore();
  }

  async function page(items, tiktok) {
    items = items.map(skinView);
    let cols, rows, t, h, width, height, top;
    if (tiktok) {
      cols = 4; rows = 4; t = 260; h = Math.round(t * cardRatio());
      width = 1080; height = 1920; top = 250;
    } else {
      ({ cols, rows, tile: t, height: h } = gridFor(items.length));
      width = cols * (t + GAP) + GAP;
      height = rows * (h + GAP) + GAP;
      top = GAP;
    }

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#000000";
    ctx.fillRect(0, 0, width, height);
    paintShopPage(ctx, width, height);
    paintBackground(ctx, width, height);

    try {
      await Promise.all([
        document.fonts.load(`900 24px "Montserrat"`),
        document.fonts.load(`700 24px "Montserrat"`)
      ]);
    } catch (e) { /* marad a tartalék betű */ }

    if (tiktok) {
      ctx.fillStyle = "#ffffff";
      ctx.shadowColor = "rgba(0,0,0,0.8)";
      ctx.shadowBlur = 12;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = `900 ${unreleased() ? 54 : 76}px ${FONT_FAMILY}`;
      ctx.fillText(title().toUpperCase(), width / 2, 110);
      ctx.font = `700 36px ${FONT_FAMILY}`;
      ctx.fillText(new Date().toLocaleDateString("hu-HU", { year: "numeric", month: "long", day: "numeric" }).toUpperCase(), width / 2, 185);
      ctx.shadowBlur = 0;
    }

    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const loaded = await loadArt(item, h);
      const row = Math.floor(i / cols);
      const inRow = Math.min(cols, items.length - row * cols);
      const gridW = cols * (t + GAP) - GAP;
      const x = (width - gridW) / 2 + (i % cols) * (t + GAP) + ((cols - inRow) * (t + GAP)) / 2;
      const y = top + row * (h + GAP);

      drawTile(ctx, loaded[0], item.parts ? loaded : null, item, x, y, t, h);
      highlight(ctx, item, x, y, t, h);
      loaded.forEach(c => (c.width = c.height = 0));
    }

    const blob = await new Promise(r => canvas.toBlob(r, "image/png"));
    canvas.width = canvas.height = 0;
    if (!blob) throw new Error("Nem sikerült elkészíteni a képet.");
    return blob;
  }

  async function generateExtra() {
    const items = chosen();
    if (!items.length) return say("Nincs mit a képre tenni.", true);

    const tiktok = $("xFormat").value === "tiktok";
    const pages = paginate(items, tiktok ? 16 : Number($("xPer").value) || items.length);
    const preview = $("xPreview");
    $("xGenerate").disabled = true;
    $("xSave").hidden = true;
    preview.querySelectorAll("img").forEach(i => URL.revokeObjectURL(i.src));
    preview.innerHTML = "";

    try {
      vbuckIcon = vbuckIcon || await loadImage(VBUCK_URL);
      const files = [];
      for (let i = 0; i < pages.length; i++) {
        say(`Kép készítése: ${i + 1} / ${pages.length}`);
        const blob = await page(pages[i], tiktok);
        files.push(new File([blob], `extra-${i + 1}.png`, { type: "image/png" }));
        const img = document.createElement("img");
        img.src = URL.createObjectURL(blob);
        img.alt = `${i + 1}. kép`;
        preview.append(img);
      }

      $("xSave").hidden = false;
      $("xSave").textContent = `Képek mentése (${files.length} db)`;
      $("xSave").onclick = async () => {
        if (navigator.canShare?.({ files })) {
          try {
            await navigator.share({ files });
          } catch (e) {
            if (e.name !== "AbortError") say("A megosztás nem sikerült.", true);
          }
          return;
        }
        for (const file of files) {
          const a = document.createElement("a");
          a.href = URL.createObjectURL(file);
          a.download = file.name;
          a.click();
          setTimeout(() => URL.revokeObjectURL(a.href), 3000);
        }
      };
      say(`Elkészült! ${items.length} tárgy, ${files.length} képen.`);
    } catch (err) {
      say(err.message, true);
    } finally {
      $("xGenerate").disabled = false;
    }
  }

  function postText() {
    const items = chosen();
    const date = new Date().toLocaleDateString("hu-HU");
    const head = `Fortnite: ${title()} – ${date}`;
    const tags = "#fortnite #fortniteitemshop #itemshop #fortnitehungary";
    const lines = [];
    let length = head.length + tags.length + 40;

    for (const i of items) {
      const line = `• ${i.name}${i.price != null ? ` – ${i.price} V-Bucks` : ""}`;
      if (length + line.length > 2100) break; // a TikTok-leírás korlátja miatt
      lines.push(line);
      length += line.length + 1;
    }
    if (lines.length < items.length) lines.push(`…és még ${items.length - lines.length} tárgy`);

    $("xText").value = [head, "", ...lines, "", tags].join("\n");
    $("xText").hidden = false;
    navigator.clipboard?.writeText($("xText").value)
      .then(() => say("A poszt szövege a vágólapra került."))
      .catch(() => say("Jelöld ki és másold ki a szöveget lentről."));
  }

  const show = on => {
    document.body.classList.toggle("extra-on", on);
    $("extra").hidden = !on;
  };

  // Az Item Shop fül ugyanazt tudja, mint az Extra; a formátumot fülenként megjegyzi
  const format = { shop: "grid", extra: "tiktok" };
  let tab = "shop";

  function open(name) {
    tab = name;
    $("xHeading").textContent = name === "shop" ? "↻ Item Shop" : "✦ Extra";
    $("xFormat").value = format[name];
    togglePer();
    show(true);
    if (!all.length && !$("xNever").disabled) load();
  }

  const togglePer = () => ($("xPerBox").hidden = $("xFormat").value !== "grid");

  $("xFormat").addEventListener("change", () => {
    format[tab] = $("xFormat").value;
    togglePer();
  });
  $("extraBtn").addEventListener("click", () => open("extra"));
  $("fetchBtn").addEventListener("click", () => open("shop"));
  $("leakBtn").addEventListener("click", () => show(false));
  $("xSearch").addEventListener("input", render);
  $("xType").addEventListener("change", render);
  $("xFresh").addEventListener("change", render);
  $("xNever").addEventListener("change", load);
  $("xAll").addEventListener("click", () => { filtered().forEach(i => picked.add(i.id)); render(); });
  $("xNone").addEventListener("click", () => { picked.clear(); render(); });
  $("xReload").addEventListener("click", load);
  $("xGenerate").addEventListener("click", generateExtra);
  $("xPost").addEventListener("click", () => all.length && postText());

  open("shop");
})();
