// 🎬 Videók fül: a shopban lévő tárgyak forgó bemutatóvideói (fn-api.cc)
(() => {
  const URL_SHOP = "https://prod.fn-api.cc/v1/itemshop";
  let list = [];
  let loaded = false;

  const say = (text, bad = false) => {
    $("vMessage").textContent = text;
    $("vMessage").style.color = bad ? "#ff9a9a" : "#9ba5bb";
  };

  // minden videócím összegyűjtése a media blokkból
  function urlsIn(node, out = []) {
    if (typeof node === "string") {
      if (/^https:.*\.(mp4|webm)(\?.*)?$/i.test(node)) out.push(node);
    } else if (node && typeof node === "object") {
      Object.values(node).forEach(v => urlsIn(v, out));
    }
    return out;
  }

  async function load() {
    say("A videók listájának lekérése…");
    try {
      const res = await fetch(URL_SHOP, { cache: "no-store" });
      if (!res.ok) throw new Error(`API-hiba: ${res.status}`);
      const json = await res.json();
      const seen = new Set();
      list = [];
      for (const offer of json.data || []) {
        const urls = urlsIn(offer.media);
        const url = urls.find(u => /\.mp4/i.test(u)) || urls[0];
        if (!url || seen.has(url)) continue;
        seen.add(url);
        const item = offer.items?.[0] || {};
        list.push({
          url,
          name: item.name || offer.bundle?.name || offer.devName || "Videó",
          thumb: item.images?.smallIcon || item.images?.icon || ""
        });
      }
      list.sort((a, b) => a.name.localeCompare(b.name));
      loaded = true;
      render();
      say(`${list.length} videó a mai shopban. Koppints egy tárgyra!`);
    } catch (err) {
      say("A videólista nem tölthető be: " + err.message, true);
    }
  }

  function render() {
    const query = $("vSearch").value.trim().toLowerCase();
    const box = $("vItems");
    box.innerHTML = "";
    for (const video of list) {
      if (!video.name.toLowerCase().includes(query)) continue;
      const button = document.createElement("button");
      button.type = "button";
      if (video.thumb) {
        const img = document.createElement("img");
        img.loading = "lazy";
        img.alt = "";
        img.src = video.thumb;
        button.append(img);
      }
      const label = document.createElement("span");
      label.textContent = video.name;
      button.append(label);
      button.addEventListener("click", () => open(video));
      box.append(button);
    }
  }

  // A fájlt előre letöltjük, hogy a mentés gomb azonnal megoszthasson (iOS)
  let current = "";
  async function open(video) {
    current = video.url;
    const player = $("vPlayer");
    player.hidden = false;
    player.src = video.url;
    player.play().catch(() => {});
    $("vName").textContent = video.name;
    const link = $("vLink");
    link.hidden = false;
    link.href = video.url;
    const save = $("vSave");
    save.hidden = true;
    say("A videó előkészítése mentéshez…");
    $("vPreview").scrollIntoView({ behavior: "smooth" });

    try {
      const res = await fetch(video.url);
      if (!res.ok) throw new Error(res.status);
      const blob = await res.blob();
      if (current !== video.url) return;
      const ext = /\.webm/i.test(video.url) ? "webm" : "mp4";
      const name = video.name.replace(/[^\p{L}\p{N} ]/gu, "").trim() || "video";
      const file = new File([blob], `${name}.${ext}`, { type: `video/${ext}` });
      save.hidden = false;
      save.onclick = async () => {
        if (navigator.canShare?.({ files: [file] })) {
          try {
            await navigator.share({ files: [file] });
          } catch (e) {
            if (e.name !== "AbortError") say("A megosztás nem sikerült.", true);
          }
          return;
        }
        const a = document.createElement("a");
        a.href = URL.createObjectURL(file);
        a.download = file.name;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 3000);
      };
      say(`Kész: ${(blob.size / 1e6).toFixed(1)} MB`);
    } catch (e) {
      if (current === video.url) {
        say("Az oldal nem tudja letölteni (a szerver tiltja). Nyisd meg a linket, és onnan mentsd.", true);
      }
    }
  }

  const show = on => {
    document.body.classList.toggle("vd-on", on);
    $("videos").hidden = !on;
    if (!on) $("vPlayer").pause();
  };

  $("videoBtn").addEventListener("click", () => {
    // a többi fül bezárása
    document.body.classList.remove("extra-on", "dm-on", "bd-on");
    $("extra").hidden = true;
    $("datamine").hidden = true;
    $("bundles").hidden = true;
    show(true);
    if (!loaded) load();
  });
  for (const id of ["fetchBtn", "leakBtn", "extraBtn", "dataBtn", "bundleBtn"]) {
    $(id).addEventListener("click", () => show(false));
  }
  $("vSearch").addEventListener("input", render);
})();
