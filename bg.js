// Saját háttérkép a kártyák mögé (mindegyik fülön)
let userBg = null;

// A kép kitölti az egész vásznat, a kilógó rész levágódik
function paintBackground(ctx, width, height) {
  if (!userBg) return;
  const k = Math.max(width / userBg.width, height / userBg.height);
  const w = userBg.width * k;
  const h = userBg.height * k;
  ctx.drawImage(userBg, (width - w) / 2, (height - h) / 2, w, h);
}

// Ennyire fedik a kártyák színei a háttérképet (1 = teljesen)
const cardAlpha = () => (userBg ? Number($("bgAlpha").value) / 100 : 1);

$("bgFile").addEventListener("change", async () => {
  const file = $("bgFile").files[0];
  if (!file) return;
  const url = URL.createObjectURL(file);
  userBg = await loadSmall(url, 2400);
  URL.revokeObjectURL(url);
  $("bgInfo").textContent = userBg
    ? "Háttér beállítva. Generáld újra a képet!"
    : "Ezt a képet nem sikerült betölteni.";
  $("bgClear").hidden = !userBg;
});

$("bgClear").addEventListener("click", () => {
  userBg = null;
  $("bgFile").value = "";
  $("bgClear").hidden = true;
  $("bgInfo").textContent = "Nincs saját háttér.";
});

// Skinek nézete: teljes alak, vagy közeli (portré), mint a listában
function skinView(item) {
  if ($("skinView").value !== "close" || !item.portrait) return item;
  return { ...item, image: item.portrait, fallback: item.image, cover: true, parts: null };
}

// Egy kártya képeinek betöltése; ha nincs közeli kép, marad a teljes alakos
async function loadArt(item, size) {
  const urls = item.parts ? item.parts.map(p => p.image) : [item.image];
  const loaded = [];
  item.backdrop = shopStyle()
    ? await shopBackdrop(item.section, item.bgColors?.at(-1) || fallbackRgb(item))
    : null;
  item.bgCanvas = !item.backdrop && isSquare() && item.seriesImage ? await seriesArt(item.seriesImage) : null;
  for (const url of urls) {
    const small = await loadSmall(url, size);
    // a közeli képet nem vágjuk körbe, hogy ne csússzon el a fej
    if (small) loaded.push(item.cover ? small : trimTransparent(small));
  }
  if (!loaded.length && item.cover) {
    item.cover = false;
    const small = await loadSmall(item.fallback, size);
    if (small) loaded.push(trimTransparent(small));
  }
  return loaded;
}

// ---- "Négyzetes" kártyastílus: a név a képre kerül, ár nélkül ------------
const isSquare = () => $("cardStyle").value === "square";
// négyzetes kép, alatta külön sáv a névnek: semmi nem takarja a figurát
const SQUARE_RATIO = 1.3;
const cardRatio = () => (isSquare() ? SQUARE_RATIO : RATIO);

// A sorozatok (Icon, Gaming Legends stb.) mintás háttere, egyszer töltjük le
const seriesCache = new Map();
function seriesArt(url) {
  if (!seriesCache.has(url)) seriesCache.set(url, loadSmall(url, TILE));
  return seriesCache.get(url);
}

function drawSquare(ctx, img, parts, item, x, y, t) {
  const rgb = item.isBundle ? [160, 160, 160] : fallbackRgb(item);
  const h = Math.round(t * SQUARE_RATIO);
  // bundle-nél nincs név, a képek az egész kártyát megkapják
  const bandH = item.isBundle ? 0 : h - t;
  const artH = h - bandH;

  ctx.save();
  roundedRectPath(ctx, x, y, t, h, t * 0.03);
  ctx.clip();

  const grad = ctx.createRadialGradient(x + t / 2, y + artH / 2, 0, x + t / 2, y + artH / 2, t * 0.8);
  grad.addColorStop(0, shade(rgb, 0.45));
  grad.addColorStop(1, shade(rgb, -0.15));
  ctx.globalAlpha = cardAlpha();
  ctx.fillStyle = grad;
  ctx.fillRect(x, y, t, h);
  if (item.bgCanvas) ctx.drawImage(item.bgCanvas, x - (h - t) / 2, y, h, h);
  if (item.backdrop) coverArt(ctx, item.backdrop, x, y, t, h);
  ctx.globalAlpha = 1;

  if (item.cover && img) {
    ctx.drawImage(img, x, y, t, t * (img.height / img.width));
  } else {
    const art = parts && parts.length ? parts : img ? [img] : [];
    const cols = Math.ceil(Math.sqrt(art.length));
    const rows = Math.ceil(art.length / cols || 1);
    const cw = (t * 0.96) / cols;
    const ch = (artH - t * 0.04) / rows;

    art.forEach((a, i) => {
      const k = Math.min(cw / a.width, ch / a.height);
      ctx.drawImage(
        a,
        x + t * 0.02 + (i % cols) * cw + (cw - a.width * k) / 2,
        y + t * 0.02 + Math.floor(i / cols) * ch + (ch - a.height * k) / 2,
        a.width * k,
        a.height * k
      );
    });
  }

  if (!item.isBundle) {
    ctx.fillStyle = "rgba(0,0,0,0.55)";
    ctx.fillRect(x, y + artH, t, bandH);

    const daysH = item.seen ? t * 0.085 : 0;
    const boxH = bandH - daysH - t * 0.02;
    const name = fitName(ctx, item.name.toLocaleUpperCase("en-US"), t * 0.93, boxH, t);
    const lineH = name.font * 1.1;
    const top = y + artH + t * 0.01 + (boxH - name.lines.length * lineH) / 2;

    ctx.fillStyle = "#ffffff";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = `900 ${name.font}px ${FONT_FAMILY}`;
    name.lines.forEach((line, i) => ctx.fillText(line, x + t / 2, top + (i + 0.5) * lineH));

    if (item.seen) {
      ctx.font = `700 ${t * 0.06}px ${FONT_FAMILY}`;
      ctx.fillStyle = "#d5d9e6";
      ctx.fillText(item.seen, x + t / 2, y + h - t * 0.06);
    }
  }

  ctx.font = `700 ${t * 0.065}px ${FONT_FAMILY}`;
  ctx.fillStyle = "rgba(255,255,255,0.38)";
  ctx.textAlign = "left";
  ctx.textBaseline = "bottom";
  ctx.fillText(X_HANDLE, x + t * 0.03, y + artH - t * 0.01);
  ctx.restore();

  // vékony, világosabb szegély
  ctx.save();
  roundedRectPath(ctx, x + 1.5, y + 1.5, t - 3, h - 3, t * 0.028);
  ctx.lineWidth = 3;
  ctx.strokeStyle = shade(rgb, 0.4);
  ctx.stroke();
  ctx.restore();
}

// ---- Hivatalos shop-hátterek minden fülön --------------------------------
const sectionBg = new Map(); // kollekció neve → hivatalos háttér címe
let commonBgUrl = ""; // a leggyakoribb háttér: ahol nincs saját, ezt színezzük át
let pageBg = null;
const backdropCache = new Map();
const shopStyle = () => $("shopBgOn").checked;

// A shop adataiból összegyűjti a háttereket (nem minden ajánlaton szerepelnek)
function registerShop(entries) {
  const count = new Map();
  for (const entry of entries) {
    const url = entry.layout?.textureMetadata?.find(t => t.key === "background")?.value;
    if (!url) continue;
    if (entry.layout.name) sectionBg.set(entry.layout.name.trim(), url);
    count.set(url, (count.get(url) || 0) + 1);
  }
  const common = [...count].sort((a, b) => b[1] - a[1])[0];
  if (common) commonBgUrl = common[0];
  if (commonBgUrl && !pageBg) loadSmall(commonBgUrl, 1600).then(img => (pageBg = img));
}

// Kollekció saját háttere, vagy a közös háttér a megadott színre festve
function shopBackdrop(section, rgb, size = 384) {
  const own = sectionBg.get(section);
  const url = own || commonBgUrl;
  if (!url) return Promise.resolve(null);
  const key = `${url}|${own ? "" : rgb.join(",")}|${size}`;
  if (!backdropCache.has(key)) {
    backdropCache.set(key, loadSmall(url, size).then(img => {
      if (img && !own) {
        const c = img.getContext("2d");
        c.globalCompositeOperation = "color";
        c.fillStyle = `rgb(${rgb.join(",")})`;
        c.fillRect(0, 0, img.width, img.height);
        c.globalCompositeOperation = "source-over";
      }
      if (!img) backdropCache.delete(key); // hálózati hiba után újra próbálható
      return img;
    }));
  }
  return backdropCache.get(key);
}

// A háttér kitölti a kártyát, a felesleg levágódik (a hívó vágja körbe)
function coverArt(ctx, img, x, y, w, h) {
  const k = Math.max(w / img.width, h / img.height);
  ctx.drawImage(img, x + (w - img.width * k) / 2, y + (h - img.height * k) / 2, img.width * k, img.height * k);
}

// A kép alapja a kártyák között és a cím mögött (saját háttér ezt felülírja)
function paintShopPage(ctx, width, height) {
  if (!shopStyle() || userBg || !pageBg) return;
  coverArt(ctx, pageBg, 0, 0, width, height);
  ctx.fillStyle = "rgba(4,4,12,0.55)";
  ctx.fillRect(0, 0, width, height);
}
