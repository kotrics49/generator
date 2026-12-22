const API_URL = "https://fortnite-api.com/v2/shop?language=en";
const $ = (id) => document.getElementById(id);

// ---- Beállítások ---------------------------------------------------------
// A mentett kép mérete (TikTok álló: 1080 x 1350).
const CANVAS_W = 1080;
const CANVAS_H = 1350;

const MARGIN = 24;    // külső margó
const GAP = 6;        // rés a kártyák között
const MAX_UNIT = 240; // egy "kocka" max. mérete (kevés tárgynál se legyenek óriásiak)

// Egy sáv kártyái legfeljebb ennyivel nyúlhatnak szélesebbre a magasságuknál,
// hogy a sorok szélei egy vonalba kerüljenek (1 = nincs nyújtás).
const MAX_STRETCH = 1.3;

// Fejléc (cím + dátum) és lábléc (X-név) a kártyák fölött / alatt
const HEADER_H = 84;
const FOOTER_H = 52;
const V_MARGIN = 10; // a kártyablokk függőleges margója a fejléc/lábléc mellett
const HEADER_TITLE = "MAI ITEMSHOP";
const X_HANDLE = "zltri_";

// Az X (Twitter) logó útvonala (24x24-es rajzterületen)
const X_LOGO_PATH =
  "M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z";

// Bundle-képek: honnan jöjjön a bundle kártya képe?
//  "auto"   - a bundle saját képe; ha az valószínűleg hiányos (a név nem
//             "... Bundle", vagy egyezik egy tag nevével), a tagok képeiből
//             állítjuk össze
//  "always" - minden bundle a tagok képeiből készül
//  "shop"   - mindig a bundle saját képe
const BUNDLE_MODE = "auto";

// A bundle tartalma (skin, tárgyak) külön kártyán is megjelenjen mellette?
const SHOW_BUNDLE_CONTENTS = true;

let cosmetics = [];

function setMessage(text, bad = false) {
  $("message").textContent = text;
  $("message").style.color = bad ? "#ff9a9a" : "#9ba5bb";
}

// ---- Segédek az API-adatokhoz --------------------------------------------
// Kis-/nagybetű-független kulcskeresés (pl. Background / background)
function pick(obj, name) {
  if (!obj) return undefined;
  const key = Object.keys(obj).find(
    k => k.toLowerCase() === name.toLowerCase()
  );
  return key ? obj[key] : undefined;
}

function parseHex(value) {
  if (!value) return null;
  const hex = String(value).replace("#", "").slice(0, 6);
  if (!/^[0-9a-fA-F]{6}$/.test(hex)) return null;

  return [
    parseInt(hex.slice(0, 2), 16),
    parseInt(hex.slice(2, 4), 16),
    parseInt(hex.slice(4, 6), 16)
  ];
}

// Az eredeti shop-megjelenés adatai egy ajánlatból:
//  - bgImage:    a shop csempe háttérképe (ha van)
//  - offerImage: a shop saját renderje a csempéhez (átlátszó PNG)
//  - bgColors:   a shop háttérszínei
function getVisuals(entry, allowOffer) {
  const asset = entry.newDisplayAsset;
  const instances = asset?.materialInstances || [];

  const mi =
    instances.find(
      m => pick(m.images, "Background") || pick(m.images, "OfferImage")
    ) || instances[0];

  const images = mi?.images || {};
  const matColors = mi?.colors || {};

  const bgImage = pick(images, "Background") || "";

  const offerImage = allowOffer
    ? pick(images, "OfferImage") ||
      asset?.renderImages?.[0]?.image ||
      ""
    : "";

  const colorList = [
    parseHex(pick(matColors, "Background_Color_A")),
    parseHex(pick(matColors, "Background_Color_B")),
    parseHex(pick(matColors, "FallOff_Color"))
  ].filter(Boolean);

  const shop = entry.colors || {};
  const shopList = [shop.color1, shop.color2, shop.color3]
    .map(parseHex)
    .filter(Boolean);

  return {
    bgImage,
    offerImage,
    bgColors: colorList.length >= 2 ? colorList : shopList
  };
}

// Az autók, hangszerek, LEGO-készletek és zenék más mezőkben adják a képet
function itemImage(item) {
  const i = item.images || {};
  return i.featured || i.icon || i.large || i.small || item.albumArt || "";
}

// ---- Adatfeldolgozás ----------------------------------------------------
function normalize(data) {
  const entries = data?.data?.entries || [];

  if (!entries.length) {
    throw new Error("Nem találhatók Item Shop ajánlatok.");
  }

  const itemGroups = [
    "brItems", "tracks", "instruments", "cars",
    "legoKits", "beans", "jamTracks"
  ];

  function getColor(item) {
    const rarity = (item.rarity?.value || "common").toLowerCase();
    const series = (item.series?.value || "").toLowerCase();

    if (series.includes("marvel")) return "#d52d43";
    if (series.includes("dc")) return "#2774c9";
    if (series.includes("icon")) return "#e7a3d8";
    if (series.includes("gaming")) return "#d4a2e8";

    const colors = {
      common: "#a0a0a0",
      uncommon: "#55aa44",
      rare: "#35a9ed",
      epic: "#a34be8",
      legendary: "#e99532",
      mythic: "#e8bd35"
    };

    return colors[rarity] || "#64748b";
  }

  function collectItems(entry) {
    const all = [];
    for (const group of itemGroups) {
      all.push(...(entry[group] || []));
    }
    return all;
  }

  // Önálló ajánlatok: itt van a tárgy saját shop-háttere és renderje
  const ownEntryByItemId = new Map();

  for (const entry of entries) {
    if (entry.bundle) continue;

    const items = collectItems(entry);

    for (const item of items) {
      if (!item.id || ownEntryByItemId.has(item.id)) continue;
      ownEntryByItemId.set(item.id, {
        entry,
        single: items.length === 1
      });
    }
  }

  const result = [];
  const added = new Set();

  function pushItem(item, fallbackEntry, groupId) {
    if (!item.id || added.has(item.id)) return;

    const image = itemImage(item);
    const itemName = item.name || item.title;

    if (!image || !itemName) return;

    added.add(item.id);

    const own = ownEntryByItemId.get(item.id);
    const entry = own?.entry || fallbackEntry;
    const visuals = getVisuals(entry, own ? own.single : false);

    result.push({
      id: item.id,
      groupId,
      name: itemName,
      image,
      thumb: item.images?.smallIcon || item.images?.small || item.images?.icon || "",
      offerImage: visuals.offerImage,
      bgImage: visuals.bgImage,
      bgColors: visuals.bgColors,
      color: getColor(item),
      parts: null,
      isBundle: false,
      isSkin: (item.type?.value || "").toLowerCase() === "outfit"
    });
  }

  // 1. lépés: bundle-ök (+ a tartalmuk, egymás mellett)
  for (const entry of entries) {
    if (!entry.bundle) continue;

    const bundle = entry.bundle;
    const allItems = collectItems(entry);
    const firstItem = allItems[0];
    const visuals = getVisuals(entry, true);

    // Bundle-tagok képei: összeállított képhez, ha a bundle saját képe
    // nyilvánvalóan hiányos
    const parts = allItems
      .map(it => ({
        name: it.name || it.title || "",
        image: itemImage(it),
        isSkin: (it.type?.value || "").toLowerCase() === "outfit"
      }))
      .filter(p => p.image);

    const bundleName = (bundle.name || "").trim().toLowerCase();

    const nameMatchesPart = parts.some(
      p => p.name.trim().toLowerCase() === bundleName
    );

    // Az "X Bundle" nevű csomagok képe általában teljes, a "Bundle" szó
    // nélküli neveké (pl. "Lois Griffin") gyakran csak a skint mutatja.
    const looksIncomplete =
      nameMatchesPart || !bundleName.includes("bundle");

    const compose =
      parts.length >= 2 &&
      (BUNDLE_MODE === "always" ||
        (BUNDLE_MODE === "auto" && looksIncomplete));

    // A bundle saját képe az elsődleges (skinnel és tárgyakkal együtt)
    const image =
      bundle.image ||
      visuals.offerImage ||
      (firstItem ? itemImage(firstItem) : "");

    if (!image) continue;

    const groupId = String(entry.offerId || bundle.name);
    if (added.has("bundle:" + groupId)) continue;
    added.add("bundle:" + groupId);

    result.push({
      id: groupId,
      groupId,
      name: bundle.name || "Bundle",
      image,
      offerImage: "",
      bgImage: visuals.bgImage,
      bgColors: visuals.bgColors,
      color: firstItem ? getColor(firstItem) : "#a34be8",
      parts: compose ? parts : null,
      isBundle: true,
      isSkin: false
    });

    for (const item of allItems) {
      if (SHOW_BUNDLE_CONTENTS) {
        pushItem(item, entry, groupId);
      } else if (item.id) {
        added.add(item.id);
      }
    }
  }

  // 2. lépés: önálló tárgyak
  for (const entry of entries) {
    if (entry.bundle) continue;

    for (const item of collectItems(entry)) {
      pushItem(item, entry, null);
    }
  }

  if (!result.length) {
    throw new Error("Nem sikerült feldolgozni a shop ajánlatait.");
  }

  return result;
}

function renderList() {
  const root = $("items");
  root.classList.remove("empty");
  root.innerHTML = "";

  if (!cosmetics.length) {
    root.textContent = "Nincsenek megjeleníthető tárgyak.";
    return;
  }

  cosmetics.forEach(item => {
    const el = document.createElement("article");
    el.className = "item";

    const img = document.createElement("img");
    img.src = item.thumb || item.image;
    img.alt = item.name;
    img.loading = "lazy";

    const info = document.createElement("div");
    const name = document.createElement("div");
    name.className = "item-name";
    name.textContent = item.name;

    info.append(name);
    el.append(img, info);
    root.append(el);
  });
}

async function fetchCosmetics() {
  $("fetchBtn").disabled = true;
  $("status").textContent = "LEKÉRÉS…";
  setMessage("Az aktuális Item Shop lekérése…");

  try {
    const res = await fetch(API_URL, {
      cache: "no-store",
      headers: { Accept: "application/json" }
    });

    if (!res.ok) {
      throw new Error(`API-hiba: ${res.status}`);
    }

    const json = await res.json();
    const allCosmetics = normalize(json);

    cosmetics = allCosmetics;

    $("totalCount").textContent = cosmetics.length;
    $("outfitCount").textContent =
      cosmetics.filter(i => i.isSkin).length;
    $("otherCount").textContent =
      cosmetics.filter(i => !i.isSkin).length;

    $("updated").textContent =
      "Frissítve: " + new Date().toLocaleString("hu-HU");

    renderList();

    $("generateBtn").disabled = false;
    $("status").textContent = "ONLINE";

    setMessage(
      `${cosmetics.length} tárgy érkezett az aktuális Item Shopból.`
    );
  } catch (err) {
    $("status").textContent = "HIBA";
    setMessage(err.message, true);
  } finally {
    $("fetchBtn").disabled = false;
  }
}

// ---- Képek --------------------------------------------------------------
function loadImage(url) {
  return new Promise(resolve => {
    if (!url) return resolve(null);

    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

// A képet azonnal lekicsinyítjük: iPhone-on a sok teljes méretű kép
// elfogyasztja a memóriát, és a Safari összeomlik.
async function loadSmall(url, maxSide) {
  const img = await loadImage(url);
  if (!img) return null;

  const k = Math.min(1, maxSide / Math.max(img.width, img.height));
  const out = document.createElement("canvas");
  out.width = Math.max(1, Math.round(img.width * k));
  out.height = Math.max(1, Math.round(img.height * k));
  out.getContext("2d").drawImage(img, 0, 0, out.width, out.height);

  img.onload = img.onerror = null;
  img.src = "";
  return out;
}

// Az átlátszó szegély levágása: a képek gyakran sok üres helyet tartalmaznak
// a szélükön, emiatt a tartalom kicsi lenne a kártyán.
// Ha a vágás nem lehetséges (pl. CORS), az eredeti képet adja vissza.
function trimTransparent(img) {
  if (!img) return null;

  try {
    const sw = img.naturalWidth || img.width;
    const sh = img.naturalHeight || img.height;

    // A keresést kicsinyített másolaton végezzük (gyors)
    const k = Math.min(1, 256 / Math.max(sw, sh));
    const tw = Math.max(1, Math.round(sw * k));
    const th = Math.max(1, Math.round(sh * k));

    const probe = document.createElement("canvas");
    probe.width = tw;
    probe.height = th;

    const pctx = probe.getContext("2d", { willReadFrequently: true });
    pctx.drawImage(img, 0, 0, tw, th);

    const data = pctx.getImageData(0, 0, tw, th).data;

    let minX = tw, minY = th, maxX = -1, maxY = -1;

    for (let y = 0; y < th; y++) {
      for (let x = 0; x < tw; x++) {
        if (data[(y * tw + x) * 4 + 3] > 12) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }

    if (maxX < 0) return img;

    const x0 = Math.max(0, Math.floor((minX - 1) / k));
    const y0 = Math.max(0, Math.floor((minY - 1) / k));
    const x1 = Math.min(sw, Math.ceil((maxX + 2) / k));
    const y1 = Math.min(sh, Math.ceil((maxY + 2) / k));

    const cw = x1 - x0;
    const ch = y1 - y0;

    // Ha alig van levágnivaló, marad az eredeti
    if (cw >= sw * 0.97 && ch >= sh * 0.97) return img;
    if (cw < 4 || ch < 4) return img;

    const out = document.createElement("canvas");
    out.width = cw;
    out.height = ch;
    out.getContext("2d").drawImage(img, x0, y0, cw, ch, 0, 0, cw, ch);

    return out;
  } catch (e) {
    return img;
  }
}

// ---- Színsegédek --------------------------------------------------------
// amount > 0: világosítás, amount < 0: sötétítés
function shade(rgb, amount) {
  const target = amount >= 0 ? 255 : 0;
  const t = Math.abs(amount);

  const mixed = rgb.map(c => Math.round(c + (target - c) * t));
  return `rgb(${mixed[0]},${mixed[1]},${mixed[2]})`;
}

function rgbString(rgb) {
  return `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`;
}

function fallbackRgb(item) {
  return parseHex(item.color) || [100, 116, 139];
}

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// ---- Elrendezés: sávok négyzet alakú egységekkel -------------------------
// Egy sáv 2 egység magas, minden egység (közel) négyzet.
//  - bundle: 2x2 kártya, mellette a tartalma
//  - skin:   1x2 magas kártya
//  - egyéb tárgy / emote: 1x1 kocka, kettesével egymás fölött
//    (páratlan marad: 1x2)
function packMembers(list) {
  const skins = list.filter(i => i.isSkin);
  const others = list.filter(i => !i.isSkin);

  const cols = skins.map(s => ({
    units: 1,
    tiles: [{ item: s, h: 2 }]
  }));

  for (let i = 0; i < others.length; i += 2) {
    if (i + 1 < others.length) {
      cols.push({
        units: 1,
        tiles: [
          { item: others[i], h: 1 },
          { item: others[i + 1], h: 1 }
        ]
      });
    } else {
      cols.push({ units: 1, tiles: [{ item: others[i], h: 2 }] });
    }
  }

  return cols;
}

function buildColumns(items) {
  const groups = new Map();
  const standalone = [];

  for (const it of items) {
    if (it.isBundle) groups.set(it.groupId, { bundle: it, members: [] });
  }

  for (const it of items) {
    if (it.isBundle) continue;

    const g = it.groupId && groups.get(it.groupId);
    if (g) g.members.push(it);
    else standalone.push(it);
  }

  const groupCols = [...groups.values()].map(g => [
    { units: 2, tiles: [{ item: g.bundle, h: 2 }] },
    ...packMembers(g.members)
  ]);

  // A nagyobb csoportok kerülnek előre (jobb kiegyensúlyozás)
  const groupUnits = cols => cols.reduce((n, c) => n + c.units, 0);
  groupCols.sort((a, b) => groupUnits(b) - groupUnits(a));

  const freeCols = packMembers(standalone);

  return { groupCols, freeCols };
}

function assignBands(groupCols, freeCols, bandCount) {
  const bands = Array.from({ length: bandCount }, () => ({
    cols: [],
    w: 0
  }));

  const shortest = () =>
    bands.reduce((a, b) => (b.w < a.w ? b : a));

  // A bundle-csoportok egyben maradnak...
  for (const cols of groupCols) {
    const band = shortest();
    for (const c of cols) {
      band.cols.push(c);
      band.w += c.units;
    }
  }

  // ...az önálló tárgyak kiegyenlítik a sávok hosszát.
  for (const c of freeCols) {
    const band = shortest();
    band.cols.push(c);
    band.w += c.units;
  }

  return bands.filter(b => b.cols.length);
}

// Kiválasztja a sávok számát úgy, hogy a kocka (u) a lehető legnagyobb
// legyen, de minden elférjen a vásznon.
function createBandLayout(items, W, H) {
  const { groupCols, freeCols } = buildColumns(items);

  const totalCols =
    groupCols.reduce((n, g) => n + g.length, 0) + freeCols.length;

  const availW = W - MARGIN * 2;
  const availH = H - V_MARGIN * 2;

  let best = null;

  for (let b = 1; b <= 16 && b <= totalCols; b++) {
    const bands = assignBands(groupCols, freeCols, b);
    const n = bands.length;
    const maxW = Math.max(...bands.map(x => x.w));

    // sávszélesség: w * u + (w - 1) * GAP
    const uByWidth = (availW - (maxW - 1) * GAP) / maxW;

    // teljes magasság: n * (2u + GAP) + (n - 1) * GAP
    const uByHeight = (availH - (2 * n - 1) * GAP) / (2 * n);

    const u = Math.min(uByWidth, uByHeight, MAX_UNIT);

    if (u > 0 && (!best || u > best.u + 0.01)) {
      best = { bands, u, maxW };
    }
  }

  return best;
}

// ---- Lapozás ------------------------------------------------------------
// A bundle és a tartalma lehetőleg ugyanarra a képre kerül
function paginate(items, size) {
  const groups = new Map();
  items.forEach(it => {
    const key = it.groupId || it.id;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(it);
  });

  const pages = [[]];
  for (const group of groups.values()) {
    let page = pages[pages.length - 1];
    if (page.length && group.length <= size && page.length + group.length > size) {
      pages.push(page = []);
    }
    for (const it of group) {
      if (page.length >= size) pages.push(page = []);
      page.push(it);
    }
  }
  return pages;
}

// ---- Rajzolás -----------------------------------------------------------
function roundedRectPath(ctx, x, y, w, h, r) {
  r = Math.max(0, Math.min(r, w / 2, h / 2));

  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// Szövegtörés szóközöknél és kötőjeleknél is
// (pl. "Giggity-Giggity-Goo!" -> "Giggity-" / "Giggity-" / "Goo!")
function wrapText(ctx, text, maxWidth) {
  const tokens = [];

  String(text)
    .split(/\s+/)
    .filter(Boolean)
    .forEach(word => {
      const pieces = word.match(/[^-]+-*|-+/g) || [word];
      pieces.forEach((p, i) => tokens.push({ text: p, glue: i > 0 }));
    });

  const lines = [];
  let line = "";

  for (const t of tokens) {
    const test = line
      ? t.glue
        ? line + t.text
        : line + " " + t.text
      : t.text;

    if (!line || ctx.measureText(test).width <= maxWidth) {
      line = test;
    } else {
      lines.push(line);
      line = t.text;
    }
  }

  if (line) lines.push(line);
  return lines;
}

const FONT_FAMILY =
  `"Barlow Condensed","Arial Narrow","Roboto Condensed",Arial,sans-serif`;

// A felirat méretének és sortörésének meghatározása
function layoutLabel(ctx, item, w, u, tall) {
  const pad = clamp(u * 0.09, 4, 12);
  const maxWidth = w - pad * 2;

  const base =
    item.isBundle ? 0.22 : item.isSkin ? 0.19 : tall ? 0.18 : 0.165;

  const startFont = Math.min(base * u, 34);
  const minFont = clamp(u * 0.12, 9, 14);
  const baseLines = item.isBundle || item.isSkin || tall ? 3 : 2;
  const text = item.name || "Unknown";

  function attempt(font, limit) {
    ctx.font = `bold ${font}px ${FONT_FAMILY}`;
    const lines = wrapText(ctx, text, maxWidth);

    const fits = lines.every(l => ctx.measureText(l).width <= maxWidth);

    if (fits && (!limit || lines.length <= limit)) return lines;
    return null;
  }

  let found = null;

  // Előbb nagyobb betű, kevesebb sor; végül kisebb betű, több sor
  const passes = [
    [baseLines, Math.min(startFont, Math.max(minFont, startFont * 0.75))],
    [baseLines + 1, Math.min(startFont, Math.max(minFont, startFont * 0.75))],
    [baseLines, minFont],
    [baseLines + 1, minFont]
  ];

  for (const [limit, floor] of passes) {
    for (let f = startFont; f >= floor && !found; f -= 0.5) {
      const lines = attempt(f, limit);
      if (lines) found = { font: f, lines };
    }

    if (found) break;
  }

  // Végső tartalék: a leghosszabb szó is elférjen, akár kisebb betűvel
  if (!found) {
    for (let f = Math.min(minFont, startFont); f >= 6 && !found; f -= 0.5) {
      const lines = attempt(f, 0);
      if (lines) found = { font: f, lines };
    }
  }

  if (!found) {
    ctx.font = `bold 6px ${FONT_FAMILY}`;
    found = { font: 6, lines: wrapText(ctx, text, maxWidth) };
  }

  const lineHeight = found.font * 1.1;

  return {
    font: found.font,
    lines: found.lines,
    lineHeight,
    pad,
    maxWidth,
    height: found.lines.length * lineHeight + pad * 2
  };
}

function drawLabel(ctx, label, x, y, w, h, u) {
  const { pad, lines, lineHeight, font, maxWidth } = label;

  // Sötét átmenet a kártya alján
  const overlayH = Math.min(h * 0.7, label.height + pad * 1.5);
  const grad = ctx.createLinearGradient(0, y + h - overlayH, 0, y + h);
  grad.addColorStop(0, "rgba(0,0,0,0)");
  grad.addColorStop(1, "rgba(0,0,0,0.82)");

  ctx.fillStyle = grad;
  ctx.fillRect(x, y + h - overlayH, w, overlayH);

  ctx.save();
  ctx.font = `bold ${font}px ${FONT_FAMILY}`;
  ctx.fillStyle = "#ffffff";
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.shadowColor = "rgba(0,0,0,0.85)";
  ctx.shadowBlur = Math.max(2, u * 0.03);

  lines.forEach((line, i) => {
    const baseline =
      y + h - pad - (lines.length - 1 - i) * lineHeight;
    ctx.fillText(line, x + pad, baseline, maxWidth);
  });

  ctx.restore();
}

// A shop saját háttere: kép (cover), ennek hiányában színátmenet
function drawBackground(ctx, bgImg, item, x, y, w, h) {
  if (bgImg) {
    const scale = Math.max(w / bgImg.width, h / bgImg.height);
    const iw = bgImg.width * scale;
    const ih = bgImg.height * scale;

    ctx.drawImage(bgImg, x + (w - iw) / 2, y + (h - ih) / 2, iw, ih);
    return;
  }

  const cols = item.bgColors || [];
  const grad = ctx.createLinearGradient(0, y, 0, y + h);

  if (cols.length >= 2) {
    grad.addColorStop(0, rgbString(cols[0]));
    grad.addColorStop(0.6, rgbString(cols[1]));
    grad.addColorStop(1, shade(cols[2] || cols[1], -0.35));
  } else {
    const a = fallbackRgb(item);
    grad.addColorStop(0, shade(a, 0.1));
    grad.addColorStop(0.55, shade(a, -0.25));
    grad.addColorStop(1, shade(a, -0.6));
  }

  ctx.fillStyle = grad;
  ctx.fillRect(x, y, w, h);
}

function drawWithShadow(ctx, img, dx, dy, dw, dh, u) {
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.35)";
  ctx.shadowBlur = Math.max(3, u * 0.1);
  ctx.shadowOffsetY = Math.max(1, u * 0.03);
  ctx.drawImage(img, dx, dy, dw, dh);
  ctx.restore();
}

// A (levágott) kép a megadott dobozba illesztve, teljes egészében látszik
function drawArt(ctx, art, bx, by, bw, bh, u) {
  if (!art || bw <= 0 || bh <= 0) return;

  const scale = Math.min(bw / art.width, bh / art.height);
  const iw = art.width * scale;
  const ih = art.height * scale;

  drawWithShadow(
    ctx, art,
    bx + (bw - iw) / 2, by + (bh - ih) / 2,
    iw, ih, u
  );
}

// Bundle-kép összeállítása a tagok képeiből a megadott dobozban:
// a skin(ek) nagyban jobb oldalon, a többi tárgy rácsban bal oldalon.
function drawComposite(ctx, parts, bx, by, bw, bh, u) {
  const skins = parts.filter(p => p.isSkin);
  const others = parts.filter(p => !p.isSkin);

  function drawContain(img, ax, ay, aw, ah, zoom = 1) {
    const scale = Math.min(aw / img.width, ah / img.height) * zoom;
    const iw = img.width * scale;
    const ih = img.height * scale;

    drawWithShadow(
      ctx, img,
      ax + (aw - iw) / 2, ay + (ah - ih) / 2,
      iw, ih, u
    );
  }

  function drawGrid(list, ax, ay, aw, ah) {
    const n = list.length;
    if (!n) return;

    const cols = n === 1 ? 1 : n <= 4 ? 2 : 3;
    const rows = Math.ceil(n / cols);
    const cw = aw / cols;
    const ch = ah / rows;

    list.forEach((p, i) => {
      const c = i % cols;
      const r = Math.floor(i / cols);
      drawContain(p.img, ax + c * cw, ay + r * ch, cw, ch, 0.92);
    });
  }

  function drawRow(list, ax, ay, aw, ah) {
    const cw = aw / list.length;

    list.forEach((p, i) => {
      drawContain(p.img, ax + i * cw, ay, cw, ah, 1);
    });
  }

  if (skins.length && others.length) {
    const skinW = bw * 0.55;
    drawGrid(others, bx, by, bw - skinW, bh);
    drawRow(skins, bx + bw - skinW, by, skinW, bh);
  } else if (skins.length) {
    drawRow(skins, bx, by, bw, bh);
  } else {
    drawGrid(others, bx, by, bw, bh);
  }
}

function drawTile(ctx, imgs, tile, x, y, w, h, u) {
  const item = tile.item;
  const tall = tile.h === 2;
  const radius = clamp(u * 0.14, 6, 22);

  ctx.save();
  roundedRectPath(ctx, x, y, w, h, radius);
  ctx.clip();

  drawBackground(ctx, imgs.bg, item, x, y, w, h);

  // A felirat helye előre kiszámolva, hogy a kép ne csússzon rá
  const label = layoutLabel(ctx, item, w, u, tall);

  // Mennyire nyúlhat a kép a felirat sávjába:
  // a bundle és a skin képe kicsit rá, a kis tárgyaké alig
  const overlap = item.isBundle ? 0.7 : item.isSkin ? 0.45 : 0.9;

  const pad = clamp(u * 0.06, 3, 10);
  const bx = x + pad;
  const by = y + pad;
  const bw = w - pad * 2;
  const bh = h - pad * 1.5 - label.height * overlap;

  if (imgs.parts && imgs.parts.length) {
    drawComposite(ctx, imgs.parts, bx, by, bw, bh, u);
  } else {
    drawArt(ctx, imgs.offer || imgs.main, bx, by, bw, bh, u);
  }

  drawLabel(ctx, label, x, y, w, h, u);

  ctx.restore();

  // Finom keret a kerekített kártya körül
  roundedRectPath(ctx, x + 0.5, y + 0.5, w - 1, h - 1, radius);
  ctx.strokeStyle = "rgba(255,255,255,0.14)";
  ctx.lineWidth = 1;
  ctx.stroke();
}

// Fejléc: bal oldalt a cím, jobb oldalt a mai dátum, alatta finom elválasztó
function drawHeader(ctx, W, left) {
  const right = W - left;
  const midY = HEADER_H / 2 + 6;

  const date = new Date()
    .toLocaleDateString("hu-HU", {
      year: "numeric",
      month: "long",
      day: "numeric",
      weekday: "long"
    })
    .toLocaleUpperCase("hu-HU");

  ctx.save();
  ctx.textBaseline = "middle";
  ctx.shadowColor = "rgba(0,0,0,0.5)";
  ctx.shadowBlur = 4;

  // A dátum jobbra
  const dateFont = 28;
  ctx.font = `bold ${dateFont}px ${FONT_FAMILY}`;
  ctx.textAlign = "right";
  ctx.fillStyle = "#c9d1e6";
  ctx.fillText(date, right, midY);

  const dateWidth = ctx.measureText(date).width;

  // A cím balra (ha kell, kisebb betűvel, hogy elférjen a dátum mellett)
  const maxTitleW = right - left - dateWidth - 24;
  let titleFont = 46;

  ctx.textAlign = "left";
  ctx.font = `bold ${titleFont}px ${FONT_FAMILY}`;

  while (titleFont > 20 && ctx.measureText(HEADER_TITLE).width > maxTitleW) {
    titleFont -= 1;
    ctx.font = `bold ${titleFont}px ${FONT_FAMILY}`;
  }

  ctx.fillStyle = "#ffffff";
  ctx.fillText(HEADER_TITLE, left, midY);

  ctx.restore();

  // Elválasztó vonal
  ctx.save();
  ctx.fillStyle = "rgba(255,255,255,0.14)";
  ctx.fillRect(left, HEADER_H - 4, right - left, 2);
  ctx.restore();
}

// Lábléc: bal oldalt az X logó és a név
function drawFooter(ctx, H, left, pageText) {
  const midY = H - FOOTER_H / 2 - 2;
  const logoSize = 28;

  ctx.save();

  // X logó (a 24x24-es útvonalat méretezzük)
  ctx.translate(left, midY - logoSize / 2);
  ctx.scale(logoSize / 24, logoSize / 24);
  ctx.fillStyle = "#ffffff";
  ctx.fill(new Path2D(X_LOGO_PATH));

  ctx.restore();

  ctx.save();
  ctx.font = `bold 32px ${FONT_FAMILY}`;
  ctx.fillStyle = "#ffffff";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.shadowColor = "rgba(0,0,0,0.5)";
  ctx.shadowBlur = 4;
  ctx.fillText(X_HANDLE, left + logoSize + 10, midY + 1);
  ctx.textAlign = "right";
  ctx.fillText(pageText, CANVAS_W - left, midY + 1);
  ctx.restore();
}

async function drawPage(items, pageText) {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");

  const W = CANVAS_W;
  const H = CANVAS_H;

  canvas.width = W;
  canvas.height = H;

  {
    // A kártyák a fejléc és a lábléc közötti területet kapják
    const layout = createBandLayout(items, W, H - HEADER_H - FOOTER_H);

    if (!layout) {
      throw new Error("Nem sikerült elrendezni a tárgyakat.");
    }

    const { bands, u, maxW } = layout;

    // Betűtípus előtöltése (ha az oldalon be van linkelve)
    try {
      await document.fonts?.load(`bold 24px "Barlow Condensed"`);
    } catch (e) { /* nem gond, marad a tartalék betű */ }

    // Képek párhuzamos betöltése (URL szerint egyszer)
    const rawCache = new Map();
    const urls = new Set();

    for (const item of items) {
      [item.image, item.offerImage, item.bgImage]
        .filter(Boolean)
        .forEach(url => urls.add(url));

      (item.parts || []).forEach(p => urls.add(p.image));
    }

    // Egyszerre csak néhány kép, a kártyamérethez igazított felbontásban
    const maxSide = Math.min(512, Math.ceil(u * 2 * MAX_STRETCH));
    const queue = [...urls];
    async function worker() {
      while (queue.length) {
        const url = queue.shift();
        rawCache.set(url, await loadSmall(url, maxSide));
      }
    }

    await Promise.all(Array.from({ length: 6 }, worker));

    // A tárgyképek átlátszó szegélye levágva (a háttér marad az eredeti)
    const artCache = new Map();
    const art = url => {
      if (!url) return null;
      if (!artCache.has(url)) {
        artCache.set(url, trimTransparent(rawCache.get(url) || null));
      }
      return artCache.get(url);
    };

    const imageSet = item => ({
      main: art(item.image),
      offer: item.offerImage && !item.parts ? art(item.offerImage) : null,
      bg: item.bgImage ? rawCache.get(item.bgImage) || null : null,
      parts: item.parts
        ? item.parts
            .map(p => ({ img: art(p.image), isSkin: p.isSkin }))
            .filter(p => p.img)
        : null
    });

    ctx.fillStyle = "#101216";
    ctx.fillRect(0, 0, W, H);

    const bandH = 2 * u + GAP;
    const totalH = bands.length * bandH + (bands.length - 1) * GAP;

    // A teljes blokk a fejléc és a lábléc között függőlegesen középre kerül
    const top = HEADER_H + (H - HEADER_H - FOOTER_H - totalH) / 2;

    // Minden sáv ugyanolyan széles: a rövidebb sorok kártyái kicsit
    // szélesebbek lesznek, így a sorok szélei egy vonalba esnek.
    const fullW = maxW * u + (maxW - 1) * GAP;

    // Fejléc és lábléc: a kártyablokk bal szélével egy vonalban
    const left = (W - fullW) / 2;
    drawHeader(ctx, W, left);
    drawFooter(ctx, H, left, pageText);

    bands.forEach((band, bi) => {
      const y0 = top + bi * (bandH + GAP);

      const uw = Math.min(
        (fullW - (band.w - 1) * GAP) / band.w,
        u * MAX_STRETCH
      );

      const bandW = band.w * uw + (band.w - 1) * GAP;
      let x = (W - bandW) / 2;

      for (const col of band.cols) {
        const colW = col.units * uw + (col.units - 1) * GAP;
        let y = y0;

        for (const tile of col.tiles) {
          const h = tile.h === 2 ? bandH : u;

          drawTile(ctx, imageSet(tile.item), tile, x, y, colW, h, u);

          y += h + GAP;
        }

        x += colW + GAP;
      }
    });

    // A segédvásznak memóriájának felszabadítása
    for (const c of [...rawCache.values(), ...artCache.values()]) {
      if (c) c.width = c.height = 0;
    }

    const blob = await new Promise(r => canvas.toBlob(r, "image/png"));
    canvas.width = canvas.height = 0;
    if (!blob) throw new Error("Nem sikerült elkészíteni a PNG-képet.");
    return blob;
  }
}

async function generate() {
  if (!cosmetics.length) {
    setMessage("Először kérd le az Item Shopot!", true);
    return;
  }

  const preview = $("preview");
  const link = $("download");

  $("generateBtn").disabled = true;
  $("fetchBtn").disabled = true;
  link.hidden = true;
  preview.querySelectorAll("img").forEach(i => URL.revokeObjectURL(i.src));
  preview.innerHTML = "";

  try {
    const size = Number($("perPage").value) || cosmetics.length;
    const pages = paginate(cosmetics, size);
    const day = new Date().toLocaleDateString("sv-SE");
    const files = [];

    for (let i = 0; i < pages.length; i++) {
      setMessage(`Kép készítése: ${i + 1} / ${pages.length}`);
      const blob = await drawPage(pages[i], `${i + 1} / ${pages.length}`);
      files.push(new File([blob], `itemshop-${day}-${i + 1}.png`, { type: "image/png" }));

      const img = document.createElement("img");
      img.src = URL.createObjectURL(blob);
      img.alt = `Item Shop ${i + 1}. kép`;
      preview.append(img);
    }

    link.hidden = false;
    link.textContent = `Képek mentése (${files.length} db)`;
    link.onclick = async event => {
      event.preventDefault();

      if (navigator.canShare && navigator.canShare({ files })) {
        try {
          await navigator.share({ files });
        } catch (error) {
          if (error.name !== "AbortError") {
            setMessage("A megosztás nem sikerült.", true);
          }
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

    setMessage(`Elkészült! ${cosmetics.length} tárgy, ${files.length} képen.`);
  } catch (error) {
    setMessage(error.message, true);
  } finally {
    $("generateBtn").disabled = false;
    $("fetchBtn").disabled = false;
  }
}

$("fetchBtn").addEventListener("click", fetchCosmetics);
$("generateBtn").addEventListener("click", generate);

// Megnyitáskor rögtön a friss shopot kéri le
fetchCosmetics();
