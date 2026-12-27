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
