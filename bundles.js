// 🎁 Csomagok fül: egy shop-kollekció poszterként (pl. Street Fighter, Lord of the Rings)
(() => {
  const W = 1536, H = 2048;
  const COND = `"Barlow Condensed", ${FONT_FAMILY}`;
  const NAME = `"Poppins", ${FONT_FAMILY}`;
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
  function line(ctx, text, x, y, size, maxW, weight = 900, family = NAME, style = "") {
    do {
      ctx.font = `${style} ${weight} ${size}px ${family}`;
    } while (ctx.measureText(text).width > maxW && --size > 10);
    ctx.fillText(text, x, y);
  }

  // döntött paralelogramma
  function slant(ctx, x, y, w, h, skew, fill) {
    ctx.beginPath();
    ctx.moveTo(x + skew, y);
    ctx.lineTo(x + w + skew, y);
    ctx.lineTo(x + w, y + h);
    ctx.lineTo(x, y + h);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
  }

  function clock(ctx, cx, cy, r) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.moveTo(cx, cy - r * 0.55);
    ctx.lineTo(cx, cy);
    ctx.lineTo(cx + r * 0.45, cy);
    ctx.lineWidth = Math.max(2, r * 0.25);
    ctx.strokeStyle = "#ffffff";
    ctx.stroke();
  }

  async function art(url, size, trim) {
    const img = url && (await loadSmall(url, size));
    return img && trim ? trimTransparent(img) : img;
  }

  async function card(ctx, o, x, y, w, h, rgb) {
    const big = w > 600;
    const priceSize = big ? 56 : Math.round(w * 0.096);
    const nameSize = big ? 54 : Math.round(w * 0.084);

    // név: ha kis kicsinyítéssel elfér egy sorban, egy sor marad
    let size = nameSize, lines = [o.name];
    const font = () => (ctx.font = `800 ${size}px ${NAME}`);
    font();
    while (ctx.measureText(o.name).width > w - 44 && size > nameSize * 0.8) { size--; font(); }
    if (ctx.measureText(o.name).width > w - 44) {
      size = nameSize;
      for (;;) {
        font();
        lines = wrapText(ctx, o.name, w - 44);
        if ((lines.length <= 2 && lines.every(l => ctx.measureText(l).width <= w - 44)) || size <= 14) break;
        size--;
      }
    }
    const textH = Math.round(lines.length * size * 1.08 + priceSize + 30);
    const artH = h - textH;

    let cover = o.cover;
    let img = await art(o.image, Math.round(Math.max(w, h)), !cover);
    if (!img) {
      cover = false;
      img = await art(o.fallback, Math.round(Math.max(w, h)), true);
    }

    // izzó keret
    ctx.save();
    ctx.shadowColor = shade(rgb, 0.45);
    ctx.shadowBlur = 26;
    box(ctx, x, y, w, h, 40, shade(rgb, -0.3));
    ctx.restore();

    ctx.save();
    roundedRectPath(ctx, x, y, w, h, 40);
    ctx.clip();

    const grad = ctx.createLinearGradient(x, y, x, y + h);
    grad.addColorStop(0, shade(rgb, -0.3));
    grad.addColorStop(0.55, shade(rgb, 0.08));
    grad.addColorStop(1, shade(rgb, -0.4));
    ctx.globalAlpha = cardAlpha();
    ctx.fillStyle = grad;
    ctx.fillRect(x, y, w, h);
    ctx.globalAlpha = 1;

    // fénysugarak a bal alsó sarokból
    ctx.save();
    ctx.translate(x - w * 0.05, y + h);
    const reach = Math.hypot(w, h) * 1.1;
    const beam = ctx.createLinearGradient(0, 0, reach * 0.55, -reach * 0.75);
    beam.addColorStop(0, "rgba(255,255,255,0.34)");
    beam.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = beam;
    for (const [a, wide] of [[-1.42, 0.07], [-1.2, 0.1], [-0.92, 0.06], [-0.7, 0.09]]) {
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a) * reach, Math.sin(a) * reach);
      ctx.lineTo(Math.cos(a + wide) * reach, Math.sin(a + wide) * reach);
      ctx.fill();
    }
    ctx.restore();

    const tagSize = big ? 28 : 19;
    const tagH = Math.round(tagSize * 1.85);
    ctx.font = `700 ${tagSize}px ${NAME}`;
    const tagW = ctx.measureText(o.tag).width + tagH;

    if (img) {
      if (cover) {
        // portré: az egész kártyát kitölti, a fej felül marad, a szöveg csak a mellkasra kerül
        const k = Math.max(w / img.width, (h - 20) / img.height);
        ctx.drawImage(img, x + (w - img.width * k) / 2, y + 20, img.width * k, img.height * k);
      } else {
        const place = top => {
          const k = Math.min((w - 16) / img.width, (artH - top) / img.height);
          return { w: img.width * k, h: img.height * k };
        };
        let p = place(12);
        if ((w - p.w) / 2 < tagW + 24) p = place(tagH + 24);
        ctx.drawImage(img, x + (w - p.w) / 2, y + artH - p.h, p.w, p.h);
      }
      img.width = img.height = 0;
    }

    // sötét sáv a szöveg alatt
    const dark = ctx.createLinearGradient(0, y + h - textH - 70, 0, y + h);
    dark.addColorStop(0, "rgba(0,0,0,0)");
    dark.addColorStop(0.55, "rgba(0,0,0,0.62)");
    dark.addColorStop(1, "rgba(0,0,0,0.88)");
    ctx.fillStyle = dark;
    ctx.fillRect(x, y + h - textH - 70, w, textH + 70);

    ctx.textBaseline = "middle";
    ctx.textAlign = "left";
    box(ctx, x + 18, y + 22, tagW, tagH, tagH / 2, "rgba(0,0,0,0.62)");
    ctx.fillStyle = "#ffffff";
    ctx.font = `700 ${tagSize}px ${NAME}`;
    ctx.fillText(o.tag, x + 18 + tagH / 2, y + 23 + tagH / 2);

    const priceY = y + h - priceSize / 2 - 16;
    font();
    lines.forEach((l, i) =>
      ctx.fillText(l, x + 22, priceY - priceSize / 2 - 6 - (lines.length - i - 0.5) * size * 1.08)
    );

    const icon = vbuckIcon ? priceSize : 0;
    if (vbuckIcon) ctx.drawImage(vbuckIcon, x + 22, priceY - icon / 2, icon, icon);
    ctx.font = `800 ${priceSize}px ${NAME}`;
    const price = Number(o.price).toLocaleString("de-DE");
    const priceX = x + 22 + icon + (icon ? 8 : 0);
    ctx.fillText(price, priceX, priceY);

    if (o.until) {
      const r = big ? 14 : 9;
      const room = x + w - 24 - priceX - ctx.measureText(price).width - r * 3;
      ctx.textAlign = "right";
      line(ctx, o.until, x + w - 18, priceY + 6, big ? 36 : 24, room, 800, COND, "italic");
      clock(ctx, x + w - 18 - ctx.measureText(o.until).width - r - 7, priceY + 6, r);
    }
    ctx.restore();

    roundedRectPath(ctx, x, y, w, h, 40);
    ctx.lineWidth = 5;
    ctx.strokeStyle = shade(rgb, 0.6);
    ctx.stroke();

    if (o.isNew) {
      const bw = big ? 150 : 108, bh = big ? 58 : 42;
      const gold = ctx.createLinearGradient(0, y - 10, 0, y - 10 + bh);
      gold.addColorStop(0, "#fff0a8");
      gold.addColorStop(1, "#e8a91c");
      slant(ctx, x + w - bw - 8, y - 12, bw, bh, 14, gold);
      ctx.fillStyle = "#1a1200";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      line(ctx, "ÚJ", x + w - bw / 2 - 1, y - 11 + bh / 2, big ? 46 : 33, bw, 800, COND, "italic");
    }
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
    const height = Math.max(1240, ...places.map(s => s.y + s.h + 30));
    const canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    const light = shade(rgb, 0.8);

    const bg = ctx.createRadialGradient(W * 0.2, 700, 0, W * 0.4, 900, Math.max(1500, height * 0.75));
    bg.addColorStop(0, shade(rgb, 0));
    bg.addColorStop(1, shade(rgb, -0.62));
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, height);
    // finom átlós mintázat
    ctx.strokeStyle = "rgba(255,255,255,0.035)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let d = -height; d < W; d += 22) {
      ctx.moveTo(d, 0);
      ctx.lineTo(d + height, height);
      ctx.moveTo(d + height, 0);
      ctx.lineTo(d, height);
    }
    ctx.stroke();
    paintBackground(ctx, W, height);

    ctx.textBaseline = "middle";
    ctx.textAlign = "left";
    ctx.fillStyle = light;
    line(ctx, "FORTNITE • SHOP", 50, 84, 92, 600, 800, COND);

    const code = $("bCode").value.trim();
    if (code) {
      ctx.save();
      ctx.shadowColor = shade(rgb, 0.45);
      ctx.shadowBlur = 24;
      box(ctx, 698, 44, 786, 76, 38, "#0c0d16");
      ctx.restore();
      roundedRectPath(ctx, 698, 44, 786, 76, 38);
      ctx.lineWidth = 5;
      ctx.strokeStyle = shade(rgb, 0.6);
      ctx.stroke();
      ctx.textAlign = "left";
      let size = 42, main, tag;
      do {
        ctx.font = `800 ${size}px ${NAME}`;
        main = ctx.measureText(`CÓDIGO: ${code} 💘 `.replace("CÓDIGO", "KÓD")).width;
        ctx.font = `700 ${Math.round(size * 0.75)}px ${NAME}`;
        tag = ctx.measureText("#EpicPartner").width;
      } while (main + tag > 730 && --size > 16);
      const start = 1091 - (main + tag) / 2;
      ctx.fillStyle = "#ffffff";
      ctx.font = `800 ${size}px ${NAME}`;
      ctx.fillText(`KÓD: ${code} 💘 `, start, 84);
      ctx.fillStyle = light;
      ctx.font = `700 ${Math.round(size * 0.75)}px ${NAME}`;
      ctx.fillText("#EpicPartner", start + main, 85);
    }

    // döntött címdoboz
    const titleFill = ctx.createLinearGradient(40, 0, 560, 0);
    titleFill.addColorStop(0, shade(rgb, 0.4));
    titleFill.addColorStop(1, shade(rgb, -0.15));
    slant(ctx, 40, 140, 462, 280, 40, titleFill);
    slant(ctx, 522, 140, 6, 280, 40, shade(rgb, 0.65));

    const title = ($("bTitle").value.trim() || $("bSection").value).toLocaleUpperCase("en-US");
    let size = 128, lines;
    for (;;) {
      ctx.font = `italic 800 ${size}px ${COND}`;
      lines = wrapText(ctx, title, 420);
      if ((lines.length * size <= 256 && lines.every(l => ctx.measureText(l).width <= 420)) || size <= 24) break;
      size -= 2;
    }
    ctx.fillStyle = "#ffffff";
    ctx.textAlign = "center";
    lines.forEach((l, i) => ctx.fillText(l, 292, 282 + (i - (lines.length - 1) / 2) * size));

    ctx.fillStyle = light;
    ctx.textAlign = "left";
    line(ctx, `Image by ${X_HANDLE}`, 56, 464, 30, 300, 700);
    ctx.textAlign = "right";
    line(ctx, today.split("-").join(".") + ".", 540, 464, 30, 200, 700);

    if (heroImg) {
      ctx.save();
      ctx.fillStyle = "rgba(0,0,0,0.28)";
      ctx.beginPath();
      ctx.ellipse(318, 1196, 210, 26, 0, 0, Math.PI * 2);
      ctx.fill();
      const k = Math.min(560 / heroImg.width, 700 / heroImg.height);
      ctx.drawImage(heroImg, 298 - (heroImg.width * k) / 2, 1208 - heroImg.height * k, heroImg.width * k, heroImg.height * k);
      ctx.restore();
    }

    for (let i = 0; i < offers.length; i++) {
      const s = places[i];
      await card(ctx, offers[i], s.x, s.y, s.w, s.h, rgb);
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
        await Promise.all(
          ['800 40px "Poppins"', '700 40px "Poppins"', '800 40px "Barlow Condensed"', 'italic 800 40px "Barlow Condensed"']
            .map(f => document.fonts.load(f))
        );
      } catch (e) { /* marad a tartalék betű */ }
      vbuckIcon = vbuckIcon || await loadImage(VBUCK_URL);
      const rgb = rgbOf($("bColor").value);
      const hero = await art($("bHero").value, 900, true);
      say("Kép készítése…");
      const blob = await poster(offers, rgb, hero);
      const files = [new File([blob], `csomagok-${today}.png`, { type: "image/png" })];
      const img = document.createElement("img");
      img.src = URL.createObjectURL(blob);
      img.alt = "Poszter";
      preview.append(img);

      $("bSave").hidden = false;
      $("bSave").textContent = "Kép mentése";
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
      say(`Elkészült! ${offers.length} ajánlat egy képen.`);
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
