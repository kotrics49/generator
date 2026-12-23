const API_URL = "https://fortnite-api.com/v2/shop?language=en&responseFlags=4"; // 4: shop-előzmények
const NEW_URL = "https://fortnite-api.com/v2/cosmetics/new?language=en";
const VBUCK_URL = "https://fortnite-api.com/images/vbuck.png";
const $ = (id) => document.getElementById(id);

// ---- Beállítások ---------------------------------------------------------
const TILE = 240;           // egy kártya mérete a mentett képen
const GAP = 4;              // rés a kártyák között
const MIN_COLS = 8;         // legalább ennyi oszlop
const MAX_PIXELS = 14e6;    // ennél nagyobb vásznat az iPhone nem bír el
const X_HANDLE = "zltri_";  // vízjel a kártyákon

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
let mode = "shop"; // "shop" vagy "leaks"
let vbuckIcon = null;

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

// Sorrend: Icon és egyéb sorozatok, majd ritkaság szerint
function getRank(item) {
  if (item.series?.value) return 0;
  const order = ["mythic", "legendary", "epic", "rare", "uncommon", "common"];
  const i = order.indexOf((item.rarity?.value || "").toLowerCase());
  return i < 0 ? 7 : i + 1;
}

// Hány napja volt utoljára a shopban (a mai napot nem számítva)
function lastSeen(item, today) {
  if (!Array.isArray(item.shopHistory) || !today) return "";
  const previous = item.shopHistory
    .map(d => String(d).slice(0, 10))
    .filter(d => d < today)
    .sort()
    .pop();
  if (!previous) return "ÚJ";
  const days = Math.round((Date.parse(today) - Date.parse(previous)) / 864e5);
  return `${days} NAPJA`;
}

// Lobbyzene
function isMusic(item) {
  return (item.type?.value || "").toLowerCase() === "music";
}

// ---- Adatfeldolgozás ----------------------------------------------------
function normalize(data) {
  const entries = data?.data?.entries || [];
  const today = String(data?.data?.date || new Date().toISOString()).slice(0, 10);

  if (!entries.length) {
    throw new Error("Nem találhatók Item Shop ajánlatok.");
  }

  const itemGroups = [
    "brItems", "instruments", "cars", "legoKits", "beans"
  ];

  function collectItems(entry) {
    const all = [];
    for (const group of itemGroups) {
      all.push(...(entry[group] || []).filter(i => !isMusic(i)));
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
        single: items.length === 1,
        firstId: items[0].id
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
      rank: getRank(item),
      seen: lastSeen(item, today),
      image,
      // Több tárgyas ajánlatnál az ár csak az elsőn jelenik meg
      price: own && own.firstId === item.id ? own.entry.finalPrice : null,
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

    // Csak zenét tartalmazó csomag sem kell
    if (!allItems.length && (entry.tracks?.length || entry.brItems?.length)) continue;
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
      rank: -1,
      seen: "",
      price: entry.finalPrice,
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

// Az API legutóbb hozzáadott kozmetikumai (lehet köztük még meg nem jelent)
function normalizeNew(data) {
  const groups = data?.data?.items || {};
  const seen = new Set();
  const result = [];

  for (const item of Object.entries(groups)
    .filter(([key]) => key !== "tracks")
    .flatMap(([, g]) => g || [])
    .filter(i => !isMusic(i))) {
    const image = itemImage(item);
    const name = item.name || item.title;
    if (!item.id || seen.has(item.id) || !image || !name) continue;
    seen.add(item.id);

    result.push({
      id: item.id,
      groupId: null,
      name,
      rank: getRank(item),
      seen: "",
      price: null,
      image,
      thumb: item.images?.smallIcon || item.images?.small || "",
      offerImage: "",
      bgImage: "",
      bgColors: [],
      color: getColor(item),
      parts: null,
      isBundle: false,
      isSkin: (item.type?.value || "").toLowerCase() === "outfit"
    });
  }

  if (!result.length) throw new Error("Most nincs új kozmetikum az API-ban.");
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

    if (item.price != null) {
      const meta = document.createElement("div");
      meta.className = "item-meta";
      meta.textContent = `${item.price} V-Bucks`;
      info.append(meta);
    }
    el.append(img, info);
    root.append(el);
  });
}

async function fetchCosmetics(newMode = "shop") {
  $("fetchBtn").disabled = true;
  $("leakBtn").disabled = true;
  $("generateBtn").disabled = true;
  $("status").textContent = "LEKÉRÉS…";
  setMessage(newMode === "leaks" ? "Leakek lekérése…" : "Az aktuális Item Shop lekérése…");

  try {
    const res = await fetch(newMode === "leaks" ? NEW_URL : API_URL, {
      cache: "no-store",
      headers: { Accept: "application/json" }
    });

    if (!res.ok) {
      throw new Error(`API-hiba: ${res.status}`);
    }

    const json = await res.json();
    const allCosmetics = newMode === "leaks" ? normalizeNew(json) : normalize(json);

    cosmetics = allCosmetics.sort((a, b) =>
      a.rank - b.rank ||
      Number(b.isSkin) - Number(a.isSkin) ||
      a.name.localeCompare(b.name)
    );
    mode = newMode;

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
      mode === "leaks"
        ? `${cosmetics.length} új kozmetikum érkezett.`
        : `${cosmetics.length} tárgy érkezett az aktuális Item Shopból.`
    );
  } catch (err) {
    $("status").textContent = "HIBA";
    setMessage(err.message, true);
  } finally {
    $("fetchBtn").disabled = false;
    $("leakBtn").disabled = false;
    $("generateBtn").disabled = !cosmetics.length;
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

// ---- Lapozás és rács -----------------------------------------------------
function paginate(items, size) {
  const pages = [];
  for (let i = 0; i < items.length; i += size) {
    pages.push(items.slice(i, i + size));
  }
  return pages;
}

function gridFor(count) {
  const cols = Math.min(count, Math.max(MIN_COLS, Math.ceil(Math.sqrt(count))));
  const rows = Math.ceil(count / cols);
  const tile = Math.min(TILE, Math.floor(Math.sqrt(MAX_PIXELS / (cols * rows))) - GAP);
  return { cols, rows, tile };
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

const FONT_FAMILY = `"Montserrat","Arial Black",Arial,sans-serif`;

// Ár a kártya jobb felső sarkában
function drawPrice(ctx, price, x, y, w, u) {
  const font = clamp(u * 0.16, 11, 26);
  const icon = font * 1.1;
  const text = String(price);

  ctx.save();
  ctx.font = `bold ${font}px ${FONT_FAMILY}`;
  const pw = Math.min(w - 6, ctx.measureText(text).width + icon + font * 0.9);
  const ph = font * 1.4;
  const px = x + w - pw - 3;

  roundedRectPath(ctx, px, y + 3, pw, ph, ph / 2);
  ctx.fillStyle = "rgba(0,0,0,0.75)";
  ctx.fill();

  const midY = y + 3 + ph / 2;
  if (vbuckIcon) {
    ctx.drawImage(vbuckIcon, px + font * 0.25, midY - icon / 2, icon, icon);
  }

  ctx.fillStyle = "#ffffff";
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";
  ctx.fillText(vbuckIcon ? text : `${text} V`, px + pw - font * 0.35, midY + 1);
  ctx.restore();
}

// Név sötét sávban alul, hosszú név két sorban
function drawName(ctx, item, x, y, t) {
  const max = t * 0.94;
  const text = item.name.toLocaleUpperCase("en-US");
  let font = t * 0.115;
  let lines = [text];
  const setFont = () => (ctx.font = `900 ${font}px ${FONT_FAMILY}`);

  setFont();
  while (font > t * 0.085 && ctx.measureText(text).width > max) {
    font -= 0.5;
    setFont();
  }
  if (ctx.measureText(text).width > max) {
    lines = wrapText(ctx, text, max).slice(0, 2);
  }

  const small = t * 0.05;
  const h = lines.length * font * 1.05 + (item.seen ? small * 1.2 : 0) + t * 0.05;
  const top = y + t - h;

  ctx.fillStyle = "rgba(0,0,0,0.45)";
  ctx.fillRect(x, top, t, h);

  ctx.fillStyle = "#ffffff";
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  lines.forEach((line, i) =>
    ctx.fillText(line, x + t / 2, top + t * 0.025 + i * font * 1.05, max)
  );

  if (item.seen) {
    ctx.font = `700 ${small}px ${FONT_FAMILY}`;
    ctx.fillText(item.seen, x + t / 2, y + t - small * 1.3);
  }
  return h;
}

function drawTile(ctx, img, parts, item, x, y, t) {
  const radius = t * 0.04;
  const rgb = item.isBundle ? [150, 150, 150] : fallbackRgb(item);

  ctx.save();
  roundedRectPath(ctx, x, y, t, t, radius);
  ctx.clip();

  const grad = ctx.createRadialGradient(x + t / 2, y + t * 0.45, 0, x + t / 2, y + t * 0.45, t * 0.75);
  grad.addColorStop(0, shade(rgb, 0.3));
  grad.addColorStop(1, shade(rgb, -0.3));
  ctx.fillStyle = grad;
  ctx.fillRect(x, y, t, t);

  const art = parts && parts.length ? parts : img ? [img] : [];
  const cols = Math.ceil(Math.sqrt(art.length));
  const rows = Math.ceil(art.length / cols || 1);

  art.forEach((a, i) => {
    const cw = (t * 0.96) / cols;
    const ch = (t * 0.96) / rows;
    const k = Math.min(cw / a.width, ch / a.height);
    ctx.drawImage(
      a,
      x + t * 0.02 + (i % cols) * cw + (cw - a.width * k) / 2,
      y + t * 0.02 + Math.floor(i / cols) * ch + (ch - a.height * k) / 2,
      a.width * k,
      a.height * k
    );
  });

  // A bundle kártyákon nincs név, csak a képek
  const bandH = item.isBundle ? 0 : drawName(ctx, item, x, y, t);

  ctx.font = `700 ${t * 0.045}px ${FONT_FAMILY}`;
  ctx.fillStyle = "rgba(0,0,0,0.45)";
  ctx.textAlign = "left";
  ctx.textBaseline = "bottom";
  ctx.fillText(X_HANDLE, x + t * 0.02, y + t - bandH - t * 0.01);

  if (item.price != null) drawPrice(ctx, item.price, x, y, t, t);
  ctx.restore();
}

async function drawPage(items) {
  const { cols, rows, tile } = gridFor(items.length);
  const step = tile + GAP;
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  canvas.width = cols * step + GAP;
  canvas.height = rows * step + GAP;
  ctx.fillStyle = "#000000";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  try {
    await Promise.all([
      document.fonts.load(`900 24px "Montserrat"`),
      document.fonts.load(`700 24px "Montserrat"`)
    ]);
  } catch (e) { /* marad a tartalék betű */ }

  // Egyszerre csak hat kártya képei töltődnek, rajzolás után felszabadulnak
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const i = next++;
      const item = items[i];
      const urls = item.parts ? item.parts.map(p => p.image) : [item.image];
      const loaded = [];
      for (const url of urls) {
        const small = await loadSmall(url, tile);
        if (small) loaded.push(trimTransparent(small));
      }

      const row = Math.floor(i / cols);
      const inRow = Math.min(cols, items.length - row * cols);
      const x = GAP + (i % cols) * step + ((cols - inRow) * step) / 2;
      drawTile(ctx, loaded[0], item.parts ? loaded : null, item, x, GAP + row * step, tile);

      loaded.forEach(c => (c.width = c.height = 0));
    }
  }
  await Promise.all(Array.from({ length: 6 }, worker));

  const blob = await new Promise(r => canvas.toBlob(r, "image/png"));
  canvas.width = canvas.height = 0;
  if (!blob) throw new Error("Nem sikerült elkészíteni a PNG-képet.");
  return blob;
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
  $("leakBtn").disabled = true;
  link.hidden = true;
  preview.querySelectorAll("img").forEach(i => URL.revokeObjectURL(i.src));
  preview.innerHTML = "";

  try {
    vbuckIcon = vbuckIcon || await loadImage(VBUCK_URL);

    const size = Number($("perPage").value) || cosmetics.length;
    const pages = paginate(cosmetics, size);
    const day = new Date().toLocaleDateString("sv-SE");
    const files = [];

    for (let i = 0; i < pages.length; i++) {
      setMessage(`Kép készítése: ${i + 1} / ${pages.length}`);
      const blob = await drawPage(pages[i]);
      files.push(new File([blob], `${mode === "leaks" ? "leakek" : "itemshop"}-${day}-${i + 1}.png`, { type: "image/png" }));

      const img = document.createElement("img");
      img.src = URL.createObjectURL(blob);
      img.alt = `${i + 1}. kép`;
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
    $("leakBtn").disabled = false;
  }
}

$("fetchBtn").addEventListener("click", () => fetchCosmetics("shop"));
$("leakBtn").addEventListener("click", () => fetchCosmetics("leaks"));
$("generateBtn").addEventListener("click", generate);

// Megnyitáskor rögtön a friss shopot kéri le
fetchCosmetics();
