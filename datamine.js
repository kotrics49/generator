// 📊 Datamine fül. Forrás: github.com/Fortnite-Datamining/Fortnite-Datamining (ISC licenc)
(() => {
  const BASE = "https://raw.githubusercontent.com/Fortnite-Datamining/Fortnite-Datamining/main/";
  const LIMIT = 200; // ennyi tárgy jelenik meg egyszerre a listában
  const picked = new Set();
  let all = [];

  const say = (text, bad = false) => {
    $("dMessage").textContent = text;
    $("dMessage").style.color = bad ? "#ff9a9a" : "#9ba5bb";
  };

  async function get(path, type = "json") {
    const res = await fetch(BASE + path, { cache: "no-cache" });
    if (!res.ok) throw new Error(`Nem sikerült betölteni: ${path} (${res.status})`);
    return res[type]();
  }

  const shortDate = d => new Date(d).toLocaleDateString("hu-HU");

  function toItem(id, v) {
    const history = [...(v.shop_appearances || [])].sort((a, b) => a.date.localeCompare(b.date));
    const last = history[history.length - 1];
    const ago = last ? Math.max(0, Math.round((Date.now() - Date.parse(last.date)) / 864e5)) : null;
    return {
      id,
      name: v.name,
      type: v.type || "",
      image: v.image,
      portrait: v.type === "Outfit" ? v.image.replace(/featured\.png$/, "icon.png") : "",
      added: v.first_seen || "",
      times: history.length,
      lastDate: last?.date || "",
      price: last ? last.price : null,
      seen: ago === null ? "" : ago === 0 ? "MA" : `${ago} NAPJA`,
      color: getColor({
        rarity: { value: (v.rarity || "").toLowerCase() },
        series: v.series ? { value: v.series } : null
      }),
      isBundle: false,
      parts: null
    };
  }

  async function load() {
    say("Adatok letöltése (kb. 13 MB)…");
    $("dReload").disabled = true;
    try {
      const registry = await get("data/items/registry.json");
      all = Object.entries(registry)
        .filter(([, v]) => v.source === "br" && v.name && v.image && v.type !== "Music")
        .map(([id, v]) => toItem(id, v));

      const types = [...new Set(all.map(i => i.type).filter(Boolean))].sort();
      $("dType").innerHTML = '<option value="">Minden típus</option>';
      for (const t of types) $("dType").add(new Option(t, t));

      picked.clear();
      render();
      say(`${all.length} tárgy betöltve.`);
      loadInfo();
    } catch (err) {
      say(err.message, true);
    } finally {
      $("dReload").disabled = false;
    }
  }

  // Verzió, változásnapló, hírek, térkép
  async function loadInfo() {
    try {
      const stats = await get("data/meta/stats.json");
      $("dBuild").textContent = "Játékverzió: " + (stats.build.match(/Release-([\d.]+)/)?.[1] || stats.build);
    } catch (e) { $("dBuild").textContent = ""; }

    try {
      const log = await get("CHANGELOG.md", "text");
      $("dLog").textContent = log.split("\n## ").slice(1, 6).join("\n\n").replace(/\*\*/g, "");
    } catch (e) { $("dLog").textContent = e.message; }

    try {
      const news = await get("data/news/current.json");
      const box = $("dNews");
      box.innerHTML = "";
      for (const m of news.data?.br?.motds || []) {
        const p = document.createElement("p");
        const b = document.createElement("b");
        b.textContent = m.title;
        p.append(b, document.createElement("br"), m.body || "");
        box.append(p);
      }
    } catch (e) { $("dNews").textContent = e.message; }

    try {
      const map = await get("data/map/current.json");
      $("dMap").src = map.data.images.pois;
    } catch (e) { /* térkép nélkül is működik */ }
  }

  function filtered() {
    const q = $("dSearch").value.trim().toLowerCase();
    const type = $("dType").value;
    const view = $("dView").value;
    let list = all.filter(i => (!q || i.name.toLowerCase().includes(q)) && (!type || i.type === type));

    if (view === "old") {
      list = list.filter(i => i.lastDate).sort((a, b) => a.lastDate.localeCompare(b.lastDate));
    } else if (view === "often") {
      list = list.filter(i => i.times).sort((a, b) => b.times - a.times);
    } else {
      if (view === "none") list = list.filter(i => !i.times);
      list.sort((a, b) => b.added.localeCompare(a.added));
    }
    return list;
  }

  function count(total = filtered().length) {
    $("dCount").textContent =
      `${total} találat${total > LIMIT ? ` (az első ${LIMIT} látszik)` : ""} · ${picked.size} kijelölve`;
  }

  function render() {
    const list = filtered();
    const root = $("dItems");
    root.innerHTML = "";

    for (const item of list.slice(0, LIMIT)) {
      const el = document.createElement("button");
      el.type = "button";
      el.className = "item selectable";
      const img = document.createElement("img");
      img.src = item.image;
      img.alt = "";
      img.loading = "lazy";
      const info = document.createElement("div");
      const name = document.createElement("div");
      name.className = "item-name";
      name.textContent = item.name;
      const meta = document.createElement("div");
      meta.className = "item-meta";
      meta.textContent = item.times
        ? `${item.times}× a shopban · utoljára ${shortDate(item.lastDate)} · ${item.price} V`
        : "nincs shop-adat";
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

    if (!list.length) root.textContent = "Nincs találat.";
    count(list.length);
  }

  async function generateImage() {
    const items = all.filter(i => picked.has(i.id));
    if (!items.length) return say("Előbb jelölj ki legalább egy tárgyat!", true);

    const preview = $("dPreview");
    $("dGenerate").disabled = true;
    $("dSave").hidden = true;
    preview.querySelectorAll("img").forEach(i => URL.revokeObjectURL(i.src));
    preview.innerHTML = "";

    try {
      vbuckIcon = vbuckIcon || await loadImage(VBUCK_URL);
      const pages = paginate(items, 64);
      const files = [];
      for (let i = 0; i < pages.length; i++) {
        say(`Kép készítése: ${i + 1} / ${pages.length}`);
        const blob = await drawPage(pages[i]);
        files.push(new File([blob], `datamine-${i + 1}.png`, { type: "image/png" }));
        const img = document.createElement("img");
        img.src = URL.createObjectURL(blob);
        img.alt = `${i + 1}. kép`;
        preview.append(img);
      }

      $("dSave").hidden = false;
      $("dSave").textContent = `Képek mentése (${files.length} db)`;
      $("dSave").onclick = async () => {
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
      $("dGenerate").disabled = false;
    }
  }

  const show = on => {
    document.body.classList.toggle("dm-on", on);
    $("datamine").hidden = !on;
  };

  $("dataBtn").addEventListener("click", () => {
    // az Extra fül bezárása
    document.body.classList.remove("extra-on");
    $("extra").hidden = true;
    show(true);
    if (!all.length && !$("dReload").disabled) load();
  });
  for (const id of ["fetchBtn", "leakBtn", "extraBtn"]) {
    $(id).addEventListener("click", () => show(false));
  }
  $("dSearch").addEventListener("input", render);
  $("dType").addEventListener("change", render);
  $("dView").addEventListener("change", render);
  $("dNone").addEventListener("click", () => { picked.clear(); render(); });
  $("dReload").addEventListener("click", load);
  $("dGenerate").addEventListener("click", generateImage);
})();
