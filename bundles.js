// 🎁 Csomagok fül: egy shop-kollekció poszterként (pl. Street Fighter, Lord of the Rings)
(() => {
  const W = 1536, H = 2048, PER_PAGE = 11;
  let sections = new Map();
  let today = "";

  const say = (text, bad = false) => {
    $("bMessage").textContent = text;
    $("bMessage").style.color = bad ? "#ff9a9a" : "#9ba5bb";
  };

  const TYPE = {
    outfit: "SKIN", backpack: "HÁTIZSÁK", pickaxe: "PICKAXE", emote: "EMOTE", glider: "SIKLÓ",
    wrap: "WRAP", sidekick: "TÁRS", shoe: "CIPŐ", contrail: "CSÍK", spray: "SPRAY", emoji: "EMOJI"
  };
  const typeOf = i => (i?.type?.value || "").toLowerCase();

  // Egy shop-ajánlat = egy kártya
  function toOffer(entry) {
    const items = entry.brItems || [];
    if (!items.length) return null; // csak zene, autó stb.

    const isBundle = !!entry.bundle;
    const first = items[0];
    const outfit = items.find(i => typeOf(i) === "outfit");
    const render = entry.newDisplayAsset?.renderImages?.[0]?.image;
    const single = !isBundle && typeOf(first) === "outfit";
    const image = isBundle
      ? entry.bundle.image || render || itemImage(first)
      : (single && first.images?.icon) || render || itemImage(first);
    if (!image) return null;

    return {
      name: entry.bundle?.name || first.name,
      tag: isBundle ? `CSOMAG · ${items.length} TÁRGY` : TYPE[typeOf(first)] || "TÁRGY",
      image,
      fallback: itemImage(first),
      cover: single && !!first.images?.icon,
      price: entry.finalPrice,
      until: entry.outDate ? `${entry.outDate.slice(5, 7)}.${entry.outDate.slice(8, 10)}.-IG` : "",
      isNew: items.every(i => lastSeen(i, today) === "ÚJ"),
      isBundle,
      count: items.length,
      priority: entry.sortPriority || 0,
      hero: outfit ? { name: outfit.name, image: outfit.images?.featured || itemImage(outfit) } : null,
      colors: entry.colors
    };
  }

  async function load() {
    say("A shop lekérése…");
    $("bGenerate").disabled = true;
    try {
      const res = await fetch(API_URL, { cache: "no-store" });
      if (!res.ok) throw new Error(`API-hiba: ${res.status}`);
      const json = await res.json();
      today = String(json.data.date || new Date().toISOString()).slice(0, 10);

      sections = new Map();
      for (const entry of json.data.entries) {
        const offer = entry.layout?.name && toOffer(entry);
        if (!offer) continue;
        const key = entry.layout.name.trim();
        if (!sections.has(key)) sections.set(key, []);
        sections.get(key).push(offer);
      }
      for (const offers of sections.values()) {
        offers.sort((a, b) =>
          Number(b.isBundle) - Number(a.isBundle) || b.count - a.count ||
          b.priority - a.priority || b.price - a.price
        );
      }

      const select = $("bSection");
      select.innerHTML = "";
      // a csomagot tartalmazó kollekciók elöl
      const names = [...sections.keys()].sort((a, b) =>
        Number(sections.get(b).some(o => o.isBundle)) - Number(sections.get(a).some(o => o.isBundle)) ||
        a.localeCompare(b)
      );
      for (const n of names) select.add(new Option(`${n} (${sections.get(n).length})`, n));

      pick();
      $("bGenerate").disabled = !names.length;
      say(`${names.length} kollekció a mai shopban.`);
    } catch (err) {
      say(err.message, true);
    }
  }

  // Kollekcióváltáskor cím, figura és szín alaphelyzetbe
  function pick() {
    const offers = sections.get($("bSection").value) || [];
    $("bTitle").value = $("bSection").value;
    const hero = $("bHero");
    hero.innerHTML = "";
    const seen = new Set();
    for (const o of offers) {
      if (!o.hero || seen.has(o.hero.name)) continue;
      seen.add(o.hero.name);
      hero.add(new Option(o.hero.name, o.hero.image));
    }
    hero.add(new Option("Nincs figura", ""));
    const color = offers.find(o => o.colors?.color1)?.colors;
    const hex = color?.color3 || color?.color1;
    $("bColor").value = hex ? `#${hex.slice(0, 6)}` : "#1f7fd0";
  }

  const rgbOf = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));

  function box(ctx, x, y, w, h, r, fill) {
    roundedRectPath(ctx, x, y, w, h, r);
    ctx.fillStyle = fill;
    ctx.fill();
  }

  // Egy sor szöveg, ha nem fér ki, kisebb betűvel
  function line(ctx, text, x, y, size, maxW, weight = 900) {
    do {
      ctx.font = `${weight} ${size}px ${FONT_FAMILY}`;
    } while (ctx.measureText(text).width > maxW && --size > 10);
    ctx.fillText(text, x, y);
  }

  async function art(url, size, trim) {
    const img = url && (await loadSmall(url, size));
    return img && trim ? trimTransparent(img) : img;
  }

  async function card(ctx, o, x, y, w, h, rgb, showDate) {
    const big = w > 600;
    const priceSize = big ? 54 : Math.round(w * 0.1);
    const nameSize = big ? 50 : Math.round(w * 0.085);

    // név: ha kis kicsinyítéssel elfér egy sorban, egy sor marad
    let size = nameSize, lines = [o.name];
    ctx.font = `900 ${size}px ${FONT_FAMILY}`;
    while (ctx.measureText(o.name).width > w - 44 && size > nameSize * 0.78) {
      ctx.font = `900 ${--size}px ${FONT_FAMILY}`;
    }
    if (ctx.measureText(o.name).width > w - 44) {
      size = nameSize;
      for (;;) {
        ctx.font = `900 ${size}px ${FONT_FAMILY}`;
        lines = wrapText(ctx, o.name, w - 44);
        if ((lines.length <= 2 && lines.every(l => ctx.measureText(l).width <= w - 44)) || size <= 14) break;
        size--;
      }
    }
    const textH = Math.round(lines.length * size * 1.1 + priceSize + 36);
    const artH = h - textH;

    let cover = o.cover;
    let img = await art(o.image, Math.round(Math.max(w, h)), !cover);
    if (!img) {
      cover = false;
      img = await art(o.fallback, Math.round(Math.max(w, h)), true);
    }

    ctx.save();
    roundedRectPath(ctx, x, y, w, h, 34);
    ctx.clip();

    const grad = ctx.createLinearGradient(x, y, x, y + h);
    grad.addColorStop(0, shade(rgb, -0.25));
    grad.addColorStop(0.45, shade(rgb, 0.12));
    grad.addColorStop(1, shade(rgb, -0.72));
    ctx.globalAlpha = cardAlpha();
    ctx.fillStyle = grad;
    ctx.fillRect(x, y, w, h);
    ctx.globalAlpha = 1;

    // fénysugarak a bal felső sarokból
    ctx.fillStyle = "rgba(255,255,255,0.06)";
    for (const a of [0.25, 0.55, 0.85, 1.15]) {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(a) * 1400, y + Math.sin(a) * 1400);
      ctx.lineTo(x + Math.cos(a + 0.1) * 1400, y + Math.sin(a + 0.1) * 1400);
      ctx.fill();
    }

    // fény a figura mögött
    const glow = ctx.createRadialGradient(x + w / 2, y + artH * 0.55, 0, x + w / 2, y + artH * 0.55, artH * 0.75);
    glow.addColorStop(0, "rgba(255,255,255,0.2)");
    glow.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(x, y, w, h);

    const tagSize = big ? 28 : 19;
    const tagH = Math.round(tagSize * 1.85);
    ctx.font = `700 ${tagSize}px ${FONT_FAMILY}`;
    const tagW = ctx.measureText(o.tag).width + tagH;

    // a kép a szöveg fölötti teljes helyet kitölti; a címke alá csak akkor csúszik le, ha takarná
    if (img) {
      if (cover) fadeBottom(img);
      const place = top => {
        const k = Math.min((w - 16) / img.width, (artH - top) / img.height);
        return { w: img.width * k, h: img.height * k };
      };
      let p = place(12);
      if (!cover && (w - p.w) / 2 < tagW + 24) p = place(tagH + 24);
      ctx.drawImage(img, x + (w - p.w) / 2, y + artH - p.h, p.w, p.h);
      img.width = img.height = 0;
    }

    ctx.textBaseline = "middle";
    ctx.textAlign = "left";
    box(ctx, x + 16, y + 16, tagW, tagH, tagH / 2, "rgba(0,0,0,0.6)");
    ctx.fillStyle = "#ffffff";
    ctx.font = `700 ${tagSize}px ${FONT_FAMILY}`;
    ctx.fillText(o.tag, x + 16 + tagH / 2, y + 17 + tagH / 2);

    const priceY = y + h - priceSize / 2 - 18;
    ctx.font = `900 ${size}px ${FONT_FAMILY}`;
    lines.forEach((l, i) =>
      ctx.fillText(l, x + 22, priceY - priceSize / 2 - 8 - (lines.length - i - 0.5) * size * 1.1)
    );

    const icon = vbuckIcon ? priceSize : 0;
    if (vbuckIcon) ctx.drawImage(vbuckIcon, x + 22, priceY - icon / 2, icon, icon);
    ctx.font = `900 ${priceSize}px ${FONT_FAMILY}`;
    const price = Number(o.price).toLocaleString("de-DE");
    const priceX = x + 22 + icon + (icon ? 10 : 0);
    ctx.fillText(price, priceX, priceY);

    if (showDate && o.until) {
      const room = x + w - 30 - priceX - ctx.measureText(price).width;
      ctx.textAlign = "right";
      line(ctx, o.until, x + w - 18, priceY + 4, big ? 30 : 19, room, 700);
    }
    ctx.restore();

    roundedRectPath(ctx, x, y, w, h, 34);
    ctx.lineWidth = 4;
    ctx.strokeStyle = shade(rgb, 0.55);
    ctx.stroke();

    if (o.isNew) {
      box(ctx, x + w - 118, y - 10, 126, 48, 8, "#ffd75a");
      ctx.fillStyle = "#1a1200";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = `900 30px ${FONT_FAMILY}`;
      ctx.fillText("ÚJ", x + w - 55, y + 15);
    }
  }

  // A közeli portré alja lágyan olvad a háttérbe
  function fadeBottom(canvas) {
    const c = canvas.getContext("2d");
    const from = canvas.height * 0.82;
    const g = c.createLinearGradient(0, from, 0, canvas.height);
    g.addColorStop(0, "rgba(0,0,0,0)");
    g.addColorStop(1, "rgba(0,0,0,1)");
    c.globalCompositeOperation = "destination-out";
    c.fillStyle = g;
    c.fillRect(0, from, canvas.width, canvas.height - from);
    c.globalCompositeOperation = "source-over";
  }

  // Az elhelyezés: 1 nagy, 2 közepes a jobb oldalon, alatta négyes sorok
  function slots(count) {
    const list = [{ x: 612, y: 160, w: 874, h: 660 }];
    if (count === 2) list.push({ x: 612, y: 850, w: 874, h: 364 });
    if (count >= 3) list.push({ x: 612, y: 850, w: 423, h: 364 }, { x: 1063, y: 850, w: 423, h: 364 });
    const rest = count - list.length;
    for (let i = 0; i < rest; i++) {
      const row = Math.floor(i / 4);
      const inRow = Math.min(4, rest - row * 4);
      const x = 50 + (i % 4) * 366 + ((4 - inRow) * 366) / 2;
      list.push({ x, y: 1244 + row * 402, w: 338, h: 374 });
    }
    return list.slice(0, count);
  }

  async function poster(offers, rgb, heroImg) {
    const places = slots(offers.length);
    const bottom = Math.max(1240, ...places.map(s => s.y + s.h + 30));
    const canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = Math.min(H, bottom);
    const ctx = canvas.getContext("2d");

    const bg = ctx.createRadialGradient(W * 0.3, H * 0.3, 0, W * 0.5, H * 0.4, H * 0.8);
    bg.addColorStop(0, shade(rgb, -0.1));
    bg.addColorStop(1, shade(rgb, -0.6));
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, canvas.height);
    paintBackground(ctx, W, canvas.height);

    ctx.textBaseline = "middle";
    ctx.textAlign = "left";
    ctx.fillStyle = "#ffffff";
    line(ctx, "FORTNITE • SHOP", 50, 80, 62, 540);

    const code = $("bCode").value.trim();
    if (code) {
      box(ctx, 690, 42, 796, 80, 40, "rgba(5,8,20,0.9)");
      ctx.fillStyle = "#ffffff";
      ctx.textAlign = "center";
      line(ctx, `KÓD: ${code}  #EpicPartner`, 1088, 84, 40, 750);
    }

    // döntött címdoboz
    ctx.beginPath();
    ctx.moveTo(80, 140);
    ctx.lineTo(560, 140);
    ctx.lineTo(515, 420);
    ctx.lineTo(35, 420);
    ctx.closePath();
    ctx.fillStyle = shade(rgb, 0.2);
    ctx.fill();

    const title = ($("bTitle").value.trim() || $("bSection").value).toLocaleUpperCase("en-US");
    let size = 92, lines;
    for (;;) {
      ctx.font = `italic 900 ${size}px ${FONT_FAMILY}`;
      lines = wrapText(ctx, title, 420);
      if ((lines.length * size * 1.05 <= 250 && lines.every(l => ctx.measureText(l).width <= 420)) || size <= 24) break;
      size -= 2;
    }
    ctx.fillStyle = "#ffffff";
    ctx.textAlign = "center";
    lines.forEach((l, i) =>
      ctx.fillText(l, 298, 280 + (i - (lines.length - 1) / 2) * size * 1.05)
    );

    ctx.textAlign = "left";
    line(ctx, `by ${X_HANDLE}`, 56, 466, 32, 300, 700);
    ctx.textAlign = "right";
    line(ctx, today.split("-").join(".") + ".", 540, 466, 32, 200, 700);

    const shared = offers.every(o => o.until === offers[0].until) && offers[0].until;
    if (shared) {
      box(ctx, 128, 496, 340, 54, 27, "rgba(0,0,0,0.55)");
      ctx.fillStyle = "#ffffff";
      ctx.textAlign = "center";
      line(ctx, `Elérhető ${shared.toLowerCase()}`, 298, 524, 30, 310, 700);
    }

    if (heroImg) {
      const k = Math.min(540 / heroImg.width, (shared ? 650 : 700) / heroImg.height);
      ctx.drawImage(heroImg, 298 - (heroImg.width * k) / 2, 1214 - heroImg.height * k, heroImg.width * k, heroImg.height * k);
    }

    for (let i = 0; i < offers.length; i++) {
      const s = places[i];
      await card(ctx, offers[i], s.x, s.y, s.w, s.h, rgb, !shared);
    }

    const blob = await new Promise(r => canvas.toBlob(r, "image/png"));
    canvas.width = canvas.height = 0;
    if (!blob) throw new Error("Nem sikerült elkészíteni a képet.");
    return blob;
  }

  async function generateBundles() {
    const offers = sections.get($("bSection").value) || [];
    if (!offers.length) return say("Nincs kiválasztott kollekció.", true);

    const preview = $("bPreview");
    $("bGenerate").disabled = true;
    $("bSave").hidden = true;
    preview.querySelectorAll("img").forEach(i => URL.revokeObjectURL(i.src));
    preview.innerHTML = "";

    try {
      try {
        await Promise.all(["900", "700", "italic 900"].map(f => document.fonts.load(`${f} 40px "Montserrat"`)));
      } catch (e) { /* marad a tartalék betű */ }
      vbuckIcon = vbuckIcon || await loadImage(VBUCK_URL);
      const rgb = rgbOf($("bColor").value);
      const hero = await art($("bHero").value, 900, true);
      const files = [];

      for (let i = 0; i * PER_PAGE < offers.length; i++) {
        say(`Kép készítése: ${i + 1}…`);
        const blob = await poster(offers.slice(i * PER_PAGE, (i + 1) * PER_PAGE), rgb, hero);
        files.push(new File([blob], `csomagok-${today}-${i + 1}.png`, { type: "image/png" }));
        const img = document.createElement("img");
        img.src = URL.createObjectURL(blob);
        img.alt = `${i + 1}. kép`;
        preview.append(img);
      }

      $("bSave").hidden = false;
      $("bSave").textContent = `Képek mentése (${files.length} db)`;
      $("bSave").onclick = async () => {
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
      say(`Elkészült! ${offers.length} ajánlat, ${files.length} képen.`);
    } catch (err) {
      say(err.message, true);
    } finally {
      $("bGenerate").disabled = false;
    }
  }

  const show = on => {
    document.body.classList.toggle("bd-on", on);
    $("bundles").hidden = !on;
  };

  $("bundleBtn").addEventListener("click", () => {
    // a többi fül bezárása
    document.body.classList.remove("extra-on", "dm-on");
    $("extra").hidden = true;
    $("datamine").hidden = true;
    show(true);
    if (!sections.size) load();
  });
  for (const id of ["fetchBtn", "leakBtn", "extraBtn", "dataBtn"]) {
    $(id).addEventListener("click", () => show(false));
  }
  $("bSection").addEventListener("change", pick);
  $("bReload").addEventListener("click", load);
  $("bGenerate").addEventListener("click", generateBundles);
})();
