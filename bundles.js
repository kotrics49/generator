// 🎁 Csomagok fül: egy shop-kollekció poszterként (pl. Street Fighter, Lord of the Rings)
(() => {
  const OUT_W = 1080, OUT_H = 1350;
  const W = 1536, H = 1920; // a rajzolás mérete, 1080×1350-re kicsinyítve
  const COND = `"Barlow Condensed", ${FONT_FAMILY}`;
  const NAME = `"Poppins", ${FONT_FAMILY}`;
  let sections = new Map();
  let today = "";
  let textures = new Map(); // kollekció → hivatalos shop-grafikák
  let shopBg = null;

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
      cardUrls: cardUrls(first),
      rarity: getColor(first),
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
      hero: outfit ? { name: outfit.name, image: outfit.images?.featured || itemImage(outfit), icon: outfit.images?.icon || "" } : null,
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
      registerShop(json.data.entries);

      sections = new Map();
      textures = new Map();
      for (const entry of json.data.entries) {
        const offer = entry.layout?.name && toOffer(entry);
        if (!offer) continue;
        const key = entry.layout.name.trim();
        // nem minden ajánlaton szerepelnek a grafikák, ezért összegyűjtjük őket
        if (!textures.has(key)) textures.set(key, {});
        for (const t of entry.layout.textureMetadata || []) textures.get(key)[t.key] ||= t.value;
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
      const option = new Option(o.hero.name, o.hero.image);
      option.dataset.icon = o.hero.icon;
      hero.add(option);
    }
    const official = textures.get($("bSection").value)?.foreground;
    if (official) hero.add(new Option("Eredeti shop-grafika", official));
    hero.add(new Option("Nincs figura", ""));
    const color = offers.find(o => o.colors?.color1)?.colors;
    const hex = color?.color3 || color?.color1;
    $("bColor").value = hex ? enrich(`#${hex.slice(0, 6)}`) : "#1f7fd0";
  }

  const rgbOf = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));

  // a shop színét telítettebbé és egyenletes fényerejűvé teszi
  function enrich(hex) {
    const [r, g, b] = rgbOf(hex).map(v => v / 255);
    const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
    let l = (max + min) / 2;
    let sat = d ? d / (1 - Math.abs(2 * l - 1)) : 0;
    let hue = 0;
    if (d) hue = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    if (sat > 0.08) sat = Math.max(sat, 0.68);
    l = Math.min(0.5, Math.max(0.4, l));
    const c = (1 - Math.abs(2 * l - 1)) * sat;
    const x = c * (1 - Math.abs((hue % 2) - 1));
    const m = l - c / 2;
    const base = [[c, x, 0], [x, c, 0], [0, c, x], [0, x, c], [x, 0, c], [c, 0, x]][Math.floor(hue) % 6];
    return "#" + base.map(v => Math.round((v + m) * 255).toString(16).padStart(2, "0")).join("");
  }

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

  // ---- kártya ----
  const mix = (a, b, t) => `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * t)).join(",")})`;
  const tone = (rgb, t) => (t >= 0 ? mix(rgb, [255, 255, 255], t) : mix(rgb, [4, 4, 10], -t));

  // fémes keret a kollekció színéből
  function metal(ctx, rgb, x, y, w, h) {
    const g = ctx.createLinearGradient(x, y, x + w, y + h);
    g.addColorStop(0, tone(rgb, 0.85));
    g.addColorStop(0.3, tone(rgb, 0.3));
    g.addColorStop(0.5, tone(rgb, 0.75));
    g.addColorStop(0.75, tone(rgb, 0.1));
    g.addColorStop(1, tone(rgb, 0.65));
    return g;
  }

  // egy sorba próbálja, különben legfeljebb két sor
  function fitText(ctx, text, maxW, base) {
    let size = base;
    const font = () => (ctx.font = `800 ${size}px ${NAME}`);
    font();
    while (ctx.measureText(text).width > maxW && size > base * 0.82) { size--; font(); }
    if (ctx.measureText(text).width <= maxW) return { size, lines: [text] };
    size = base;
    for (;;) {
      font();
      const lines = wrapText(ctx, text, maxW);
      if ((lines.length <= 2 && lines.every(l => ctx.measureText(l).width <= maxW)) || size <= 14) return { size, lines };
      size--;
    }
  }

  // Méretosztályok: az azonos sorban lévő kártyák betűmérete mindig egyforma
  const STYLE = {
    l: { name: 54, price: 56, tag: 25, date: 34, pad: 30 },
    m: { name: 36, price: 40, tag: 19, date: 26, pad: 22 },
    s: { name: 27, price: 31, tag: 16, date: 22, pad: 16 }
  };

  async function card(ctx, o, x, y, w, h, rgb, kind, showDate) {
    const st = STYLE[kind];
    const inner = w - st.pad * 2;
    const R = kind === "s" ? 26 : 34;
    const dated = showDate && !!o.until;
    const stacked = dated && w < 330;

    const name = fitText(ctx, o.name, inner, st.name);
    const nameH = name.lines.length * name.size * 1.1;
    const tagH = st.tag * 1.5;
    const textH = st.pad * 0.8 + st.price + 6 + nameH + tagH + (stacked ? st.date + 4 : 0);
    const artH = h - textH;

    const wide = w > h * 1.5;
    const portrait = o.cover && !wide;
    const maxSide = Math.min(1024, Math.round(Math.max(w, h)));
    let img = await art(o.cover && wide && o.hero ? o.hero.image : o.image, maxSide, !portrait);
    let isPortrait = portrait && !!img;
    if (!img) img = await art(o.fallback, maxSide, true);

    // vetett árnyék
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,0.55)";
    ctx.shadowBlur = 24;
    ctx.shadowOffsetY = 8;
    box(ctx, x, y, w, h, R, tone(rgb, -0.6));
    ctx.restore();

    ctx.save();
    roundedRectPath(ctx, x, y, w, h, R);
    ctx.clip();

    ctx.globalAlpha = cardAlpha();
    const base = ctx.createLinearGradient(x, y, x, y + h);
    base.addColorStop(0, tone(rgb, -0.45));
    base.addColorStop(0.6, tone(rgb, -0.12));
    base.addColorStop(1, tone(rgb, -0.6));
    ctx.fillStyle = base;
    ctx.fillRect(x, y, w, h);
    ctx.globalAlpha = 1;

    // fény a tárgy mögött és halvány sugarak
    const cx = x + w / 2, cy = y + artH * 0.55;
    const back = seriesStyle()
      ? await seriesBackdrop(o.cardUrls, fallbackRgb({ color: o.rarity }))
      : shopBg;
    if (back) {
      ctx.globalAlpha = cardAlpha();
      drawCover(ctx, back, x, y, w, h);
      ctx.globalAlpha = 1;
    }
    const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(w, artH) * 0.62);
    glow.addColorStop(0, `rgba(${rgb.map(v => Math.round(v + (255 - v) * 0.55)).join(",")},${seriesStyle() ? 0 : back ? 0.28 : 0.5})`);
    glow.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(x, y, w, h);
    const reach = back ? 0 : w + h; // eredeti háttéren nincs külön sugár
    const ray = ctx.createRadialGradient(cx, cy, 0, cx, cy, reach * 0.55);
    ray.addColorStop(0, "rgba(255,255,255,0.09)");
    ray.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = ray;
    for (let i = 0; i < 14; i++) {
      const a = (i * Math.PI) / 7;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(a) * reach, cy + Math.sin(a) * reach);
      ctx.lineTo(cx + Math.cos(a + 0.16) * reach, cy + Math.sin(a + 0.16) * reach);
      ctx.fill();
    }

    if (img) {
      if (isPortrait) {
        // portré: a teljes szélességet kitölti, az arc a szöveg fölött marad
        const side = Math.max(w, Math.min(h, artH / 0.7));
        ctx.drawImage(img, x + (w - side) / 2, y, side, side);
      } else {
        // csomagnál a lábak a név mögé csúszhatnak, így nagyobb lehet a kép
        const top = o.isNew ? 36 : kind === "l" ? 28 : 18;
        const bottom = artH + (o.isBundle ? tagH + nameH * 0.45 : tagH * 0.5);
        const k = Math.min((w - 20) / img.width, (bottom - top) / img.height);
        const iw = img.width * k, ih = img.height * k;
        ctx.drawImage(img, x + (w - iw) / 2, y + top + (bottom - top - ih) / 2, iw, ih);
      }
      img.width = img.height = 0;
    }

    // sötét átmenet a szöveg alatt
    const fadeTop = y + artH - 46;
    const dark = ctx.createLinearGradient(0, fadeTop, 0, y + h);
    dark.addColorStop(0, "rgba(3,3,8,0)");
    dark.addColorStop(0.45, "rgba(3,3,8,0.72)");
    dark.addColorStop(1, "rgba(3,3,8,0.94)");
    ctx.fillStyle = dark;
    ctx.fillRect(x, fadeTop, w, y + h - fadeTop);

    ctx.textBaseline = "middle";
    ctx.textAlign = "left";
    const left = x + st.pad;
    const priceY = y + h - st.pad * 0.8 - st.price / 2 - (stacked ? st.date + 4 : 0);
    const nameTop = priceY - st.price / 2 - 6 - nameH;

    ctx.fillStyle = tone(rgb, 0.62);
    line(ctx, o.tag, left, nameTop - tagH / 2, st.tag, inner, 700);

    ctx.fillStyle = "#ffffff";
    ctx.font = `800 ${name.size}px ${NAME}`;
    name.lines.forEach((l, i) => ctx.fillText(l, left, nameTop + (i + 0.5) * name.size * 1.1));

    const icon = vbuckIcon ? st.price : 0;
    if (vbuckIcon) ctx.drawImage(vbuckIcon, left, priceY - icon / 2, icon, icon);
    ctx.font = `800 ${st.price}px ${NAME}`;
    const price = Number(o.price).toLocaleString("de-DE");
    const priceX = left + icon + (icon ? 8 : 0);
    ctx.fillText(price, priceX, priceY);

    if (dated) {
      const r = st.date * 0.36;
      const dateY = stacked ? y + h - st.pad * 0.8 - st.date / 2 + 2 : priceY + 4;
      const room = stacked ? inner - r * 3 : x + w - st.pad - priceX - ctx.measureText(price).width - r * 3 - 8;
      ctx.textAlign = "right";
      ctx.fillStyle = "rgba(255,255,255,0.85)";
      line(ctx, o.until, x + w - st.pad, dateY, st.date, room, 800, COND, "italic");
      clock(ctx, x + w - st.pad - ctx.measureText(o.until).width - r - 7, dateY, r);
    }
    ctx.restore();

    // dupla keret
    roundedRectPath(ctx, x, y, w, h, R);
    ctx.lineWidth = kind === "l" ? 5 : 4;
    ctx.strokeStyle = metal(ctx, rgb, x, y, w, h);
    ctx.stroke();
    roundedRectPath(ctx, x + 7, y + 7, w - 14, h - 14, R - 6);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = "rgba(255,255,255,0.18)";
    ctx.stroke();

    if (o.isNew) {
      const bw = kind === "l" ? 140 : kind === "m" ? 106 : 82;
      const bh = kind === "l" ? 54 : kind === "m" ? 42 : 34;
      const gold = ctx.createLinearGradient(0, y - 12, 0, y - 12 + bh);
      gold.addColorStop(0, "#fff3b8");
      gold.addColorStop(1, "#dc9e17");
      slant(ctx, x + w - bw - 18, y - 12, bw, bh, 12, gold);
      ctx.fillStyle = "#1a1200";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      line(ctx, "ÚJ", x + w - bw / 2 - 12, y - 11 + bh / 2, bh * 0.78, bw, 800, COND, "italic");
    }
  }

  // ---- elhelyezés: a kártyák mindig kitöltik a 4:5 arányú képet ----
  function layout(count) {
    const X = 612, FULL = 874, TOP = 150, END = 1896, GAP = 20;
    const at = (x, y, w, h, kind) => ({ x, y, w, h, kind });
    const pair = (y, h) => [at(X, y, 427, h, "m"), at(X + 447, y, 427, h, "m")];
    if (count <= 1) return { cards: [at(X, TOP, FULL, END - TOP, "l")], heroEnd: 1880 };
    if (count === 2) return { cards: [at(X, TOP, FULL, 863, "l"), at(X, 1033, FULL, 863, "l")], heroEnd: 1880 };
    if (count === 3) return { cards: [at(X, TOP, FULL, 962, "l"), ...pair(1132, 764)], heroEnd: 1880 };

    const rest = count - 3;
    const rows = rest <= 5 ? 1 : rest <= 12 ? 2 : rest <= 18 ? 3 : 4;
    const [bigH, midH] = rows === 1 ? [720, 490] : rows === 2 ? [590, 390] : [520, 340];
    const midY = TOP + bigH + GAP;
    const cards = [at(X, TOP, FULL, bigH, "l"), ...pair(midY, midH)];
    const top = midY + midH + GAP;
    const h = (END - top - (rows - 1) * GAP) / rows;
    const cols = Math.ceil(rest / rows);
    // egyforma szélesség; a rövidebb utolsó sor középre kerül
    const w = (1436 - (cols - 1) * GAP) / cols;
    const kind = cols <= 3 ? "m" : "s";
    for (let i = 0; i < rest; i++) {
      const row = Math.floor(i / cols);
      const inRow = Math.min(cols, rest - row * cols);
      const startX = 50 + ((cols - inRow) * (w + GAP)) / 2;
      cards.push(at(startX + (i % cols) * (w + GAP), top + row * (h + GAP), w, h, kind));
    }
    return { cards, heroEnd: top - GAP - 4 };
  }

  // a kép kitölti a területet, a felesleg levágódik
  function drawCover(ctx, img, x, y, w, h) {
    const k = Math.max(w / img.width, h / img.height);
    const sw = w / k, sh = h / k;
    ctx.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, x, y, w, h);
  }

  function fadeBottom(canvas) {
    const c = canvas.getContext("2d");
    const from = canvas.height * 0.8;
    const g = c.createLinearGradient(0, from, 0, canvas.height);
    g.addColorStop(0, "rgba(0,0,0,0)");
    g.addColorStop(1, "rgba(0,0,0,1)");
    c.globalCompositeOperation = "destination-out";
    c.fillStyle = g;
    c.fillRect(0, from, canvas.width, canvas.height - from);
    c.globalCompositeOperation = "source-over";
  }

  // ---- poszter ----
  async function poster(offers, rgb, heroImg, logo) {
    const { cards, heroEnd } = layout(offers.length);
    const canvas = document.createElement("canvas");
    canvas.width = OUT_W;
    canvas.height = OUT_H;
    const ctx = canvas.getContext("2d");
    ctx.imageSmoothingQuality = "high";
    ctx.scale(OUT_W / W, OUT_H / H);
    const light = tone(rgb, 0.7);
    const rgba = (t, a) => `rgba(${rgb.map(v => Math.round(v + (255 - v) * t)).join(",")},${a})`;

    const bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, tone(rgb, -0.45));
    bg.addColorStop(0.5, tone(rgb, -0.68));
    bg.addColorStop(1, tone(rgb, -0.85));
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);
    // reflektorfény a figura mögött
    const spot = ctx.createRadialGradient(298, heroEnd - 330, 0, 298, heroEnd - 330, 640);
    spot.addColorStop(0, rgba(0.25, 0.75));
    spot.addColorStop(1, rgba(0.25, 0));
    ctx.fillStyle = spot;
    ctx.fillRect(0, 0, W, H);
    // lágy fényfoltok (mindig ugyanott)
    for (let i = 0; i < 46; i++) {
      const px = (i * 397) % W, py = (i * 883) % H, r = 4 + ((i * 37) % 26);
      const dot = ctx.createRadialGradient(px, py, 0, px, py, r);
      dot.addColorStop(0, rgba(0.7, 0.22));
      dot.addColorStop(1, rgba(0.7, 0));
      ctx.fillStyle = dot;
      ctx.fillRect(px - r, py - r, r * 2, r * 2);
    }
    if (shopBg) {
      drawCover(ctx, shopBg, 0, 0, W, H);
      ctx.fillStyle = "rgba(4,4,12,0.5)"; // sötétítés, hogy a kártyák kiemelkedjenek
      ctx.fillRect(0, 0, W, H);
    }
    paintBackground(ctx, W, H);

    ctx.textBaseline = "middle";
    ctx.textAlign = "left";
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,0.6)";
    ctx.shadowBlur = 14;
    ctx.shadowOffsetY = 5;
    ctx.fillStyle = "#ffffff";
    line(ctx, "FORTNITE • SHOP", 50, 84, 90, 540, 800, COND);
    ctx.restore();
    const rule = ctx.createLinearGradient(50, 0, 560, 0);
    rule.addColorStop(0, light);
    rule.addColorStop(1, rgba(0.6, 0));
    ctx.fillStyle = rule;
    ctx.fillRect(50, 134, 510, 4);

    const code = $("bCode").value.trim();
    if (code) {
      box(ctx, 698, 46, 786, 74, 37, "rgba(6,7,14,0.92)");
      roundedRectPath(ctx, 698, 46, 786, 74, 37);
      ctx.lineWidth = 4;
      ctx.strokeStyle = metal(ctx, rgb, 698, 46, 786, 74);
      ctx.stroke();
      ctx.fillStyle = "#ffffff";
      ctx.textAlign = "center";
      line(ctx, `KÓD: ${code} 💘  #EpicPartner`, 1091, 85, 40, 730, 800);
    }

    if (logo) {
      const k = Math.min(516 / logo.width, 236 / logo.height);
      ctx.drawImage(logo, 304 - (logo.width * k) / 2, 270 - (logo.height * k) / 2, logo.width * k, logo.height * k);
    } else {
      // döntött címdoboz fémes kerettel
      const boxTop = 162, boxH = 218;
      ctx.beginPath();
      ctx.moveTo(78, boxTop);
      ctx.lineTo(562, boxTop);
      ctx.lineTo(530, boxTop + boxH);
      ctx.lineTo(46, boxTop + boxH);
      ctx.closePath();
      const titleFill = ctx.createLinearGradient(46, boxTop, 562, boxTop + boxH);
      titleFill.addColorStop(0, tone(rgb, 0.12));
      titleFill.addColorStop(1, tone(rgb, -0.45));
      ctx.fillStyle = titleFill;
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.strokeStyle = metal(ctx, rgb, 46, boxTop, 516, boxH);
      ctx.stroke();

      const title = ($("bTitle").value.trim() || $("bSection").value).toLocaleUpperCase("en-US");
      let size = 118, lines;
      for (;;) {
        ctx.font = `italic 800 ${size}px ${COND}`;
        lines = wrapText(ctx, title, 440);
        if ((lines.length <= 2 && lines.length * size <= 200 && lines.every(l => ctx.measureText(l).width <= 440)) || size <= 24) break;
        size -= 2;
      }
      ctx.save();
      ctx.shadowColor = "rgba(0,0,0,0.55)";
      ctx.shadowBlur = 10;
      ctx.shadowOffsetY = 4;
      ctx.fillStyle = "#ffffff";
      ctx.textAlign = "center";
      lines.forEach((l, i) => ctx.fillText(l, 304, boxTop + boxH / 2 + 4 + (i - (lines.length - 1) / 2) * size));
      ctx.restore();
    }

    const shared = offers.every(o => o.until === offers[0].until) && offers[0].until;
    ctx.fillStyle = light;
    ctx.textAlign = "left";
    line(ctx, `by ${X_HANDLE}`, 56, 418, 30, 200, 700);
    ctx.textAlign = "right";
    line(ctx, shared ? `Elérhető ${shared.toLowerCase()}` : today.split("-").join(".") + ".", 540, 418, 30, 290, 700);

    if (heroImg) {
      const room = heroEnd + 12 - 446;
      const k = Math.min(560 / heroImg.width, room / heroImg.height);
      const w = heroImg.width * k, h = heroImg.height * k;
      ctx.drawImage(heroImg, 298 - w / 2, heroEnd + 12 - h, w, h);
    }

    for (let i = 0; i < offers.length; i++) {
      const s = cards[i];
      await card(ctx, offers[i], s.x, s.y, s.w, s.h, rgb, s.kind, !shared);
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
      const picked = $("bHero").selectedOptions[0];
      const close = $("bHeroView").value === "close" && !!picked?.dataset.icon;
      // a közeli képet nem vágjuk körbe; az alja lágyan eltűnik
      let hero = await art(close ? picked.dataset.icon : $("bHero").value, 900, !close);
      if (close && hero) fadeBottom(hero);
      const original = $("bOrig").checked ? textures.get($("bSection").value) || {} : {};
      shopBg = $("bOrig").checked ? await shopBackdrop($("bSection").value, rgb, 1350) : null;
      // átírt címnél a saját szöveg jelenik meg a logó helyett
      const logo = $("bTitle").value.trim() === $("bSection").value
        ? await art(original.titleImage, 700, true)
        : null;
      const note = !$("bOrig").checked ? ""
        : !shopBg ? " A shop-háttér nem tölthető be ✗"
        : original.background ? " Eredeti háttér ✓"
        : " Shop-háttér a kollekció színében ✓";
      const per = Number($("bPer").value) || 27;
      const pages = Math.ceil(offers.length / per);
      const size = Math.ceil(offers.length / pages);
      const files = [];

      for (let i = 0; i < pages; i++) {
        say(`Kép készítése: ${i + 1}/${pages}…`);
        const blob = await poster(offers.slice(i * size, (i + 1) * size), rgb, hero, logo);
        files.push(new File([blob], `csomagok-${today}-${i + 1}.png`, { type: "image/png" }));
        const img = document.createElement("img");
        img.src = URL.createObjectURL(blob);
        img.alt = `${i + 1}. kép`;
        preview.append(img);
      }

      $("bSave").hidden = false;
      $("bSave").textContent = files.length > 1 ? `Képek mentése (${files.length} db)` : "Kép mentése";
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
      say(`Elkészült! ${offers.length} ajánlat, ${files.length} kép (1080×1350).${note}`);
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
