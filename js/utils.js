import { PLANLEGGINGSDAGER } from "../data/planleggingsdager.js";
import { SKOLEFERIER, SOMMERFERIE_UKER, getNorskeFridager } from "../data/ferie.js";

export const ARSAKER = [
"", 
"Sykemelding", 
"Egenmelding", 
"Sykt barn/passer", 
"Fravær svangerskap", 
"Perm UTEN lønn", 
"Perm med lønn", 
"Avspasering",
"Ferie", 
"Senior (6. ferieuke)", 
"Andre permisjoner", 
"Kurs med mer", 
"Møter med mer"
];

export const TRINN_VALG = [
  "",
  "1. trinn",
  "2. trinn",
  "3. trinn",
  "1.tr.-ass.",
  "2.tr.-ass.",
  "3.tr.-ass."
];

export const GRUNN_STILLING_VALG = [
  "Lærer",
  "Fagarbeider",
  "Skoleadmin"
];

export const LONNSKODE_VALG = [
  "Lærer",
  "Lærer - IKKE undervisning",
  "Lærer - overtid 50%",
  "Lærer - overtid 100%",
  "Lærer - overtid 133%",
  "Fagarbeider",
  "Fagarbeider - overtid 50%",
  "Fagarbeider - overtid 100%",
  "Skoleadmin"
];

export const STILLING_VALG = LONNSKODE_VALG; // beholdes for bakoverkompatibilitet

export function isAndreTimerStilling(kode = "") {
  return (
    kode === "Fagarbeider" ||
    kode === "Lærer - IKKE undervisning" ||
    kode === "Skoleadmin"
  );
}

export function isOvertidStilling(kode = "") {
  return String(kode).includes("overtid");
}

export const DAY_NAMES = ["søn", "man", "tirs", "ons", "tors", "fre", "lør"];

export function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function buildSelect(options, selected, field) {
  const opts = ['<option value=""></option>'].concat(
    options.filter(Boolean).map(o => {
      const safe = escapeHtml(o);
      return `<option value="${safe}" ${o === selected ? "selected" : ""}>${safe}</option>`;
    })
  );
  return `<select data-field="${field}">${opts.join("")}</select>`;
}

let toastTimer = null;
export function showToast(msg = "Lagret ✓") {
  const el = document.getElementById("toast");
  if (!el) return;
  el.textContent = msg;
  el.classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add("hidden"), 2000);
}

// --- Dato og tid ---
export function getISOWeek(date) {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return Math.ceil((((d - yearStart) / 86400000) + 1) / 7);
}

export function toISO(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function formatDateNO(iso) {
  const [y, m, d] = iso.split("-");
  return `${d}.${m}.${y}`;
}

// Gjør "0830" eller "830" om til "08:30"
export function normalizeTime(val) {
  if (!val) return "";
  const clean = String(val).trim().replace(/[^0-9:]/g, "");
  if (/^\d{3,4}$/.test(clean)) {
    const padded = clean.padStart(4, "0");
    const h = parseInt(padded.slice(0, 2), 10);
    const m = parseInt(padded.slice(2, 4), 10);
    if (h >= 0 && h <= 23 && m >= 0 && m <= 59) {
      return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
    }
  }
  if (/^\d{1,2}:\d{2}$/.test(clean)) {
    const [h, m] = clean.split(":");
    return `${h.padStart(2, "0")}:${m}`;
  }
  return val;
}

export function timeToMin(t) {
  if (!t || !t.includes(":")) return null;
  const [h, m] = t.split(":").map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return null;
  return h * 60 + m;
}

// Regner ut bruttotimer (F–G) og 60-min timer (med friminuttrekk for Lærer)
export function calcHours(entry) {
  if (entry.status === "Trenger ikke vikar") return { raw: null, net: null, isOverride: false };

  const s = timeToMin(entry.fra);
  const e = timeToMin(entry.til);
  const hasTimes = s !== null && e !== null && e > s;
  const raw = hasTimes ? (e - s) / 60 : null;

  // Hvis du har overstyrt vikartimene manuelt:
  if (entry.vikarTimer !== undefined && entry.vikarTimer !== null && String(entry.vikarTimer).trim() !== "") {
    const manual = Number(String(entry.vikarTimer).replace(",", "."));
    if (!Number.isNaN(manual) && manual >= 0) {
      return { raw, net: manual, isOverride: true };
    }
  }

  if (raw === null) return { raw: null, net: null, isOverride: false };

  let net = raw;
  const kode = entry.lonnskode || entry.stilling || "";
  if (kode === "Lærer" || String(kode).startsWith("Lærer - overtid")) {
    const lille = Math.max(0, Math.min(e, 10 * 60 + 15) - Math.max(s, 10 * 60));
    const store = Math.max(0, Math.min(e, 11 * 60 + 45) - Math.max(s, 11 * 60));
    net = Math.max(0, raw - (lille + store) / 60);
  }
  return { raw, net, isOverride: false };
}

export function fmtNum(n) {
  return n === null || isNaN(n) ? "" : n.toFixed(2).replace(".", ",");
}

// Sjekk om vikar allerede er opptatt i overlappende tidsrom samme dag
export function checkVikarConflict(entries, entry) {
  if (!entry.vikar) return null;
  const s1 = timeToMin(entry.fra);
  const e1 = timeToMin(entry.til);

  return entries.find(other => {
    if (other.id === entry.id) return false;
    if (other.dato !== entry.dato) return false;
    if (other.vikar !== entry.vikar) return false;

    const s2 = timeToMin(other.fra);
    const e2 = timeToMin(other.til);
    if (s1 === null || e1 === null || s2 === null || e2 === null) return true;
    return s1 < e2 && s2 < e1;
  }) || null;
}

// Bygg årslisten med spesialdager og én samlet rad per sommerferieuke
export function buildCalendarRows(year) {
  const fridager = getNorskeFridager(year);
  const friMap = Object.fromEntries(fridager.map(x => [x.dato, x.merknad]));
  const plMap = Object.fromEntries(PLANLEGGINGSDAGER.map(x => [x.dato, x.merknad]));
  const ferieMap = Object.fromEntries(SKOLEFERIER.map(x => [x.dato, x.merknad]));
  const sommerMap = Object.fromEntries(
    SOMMERFERIE_UKER
      .filter(x => !x.year || x.year === year)
      .map(x => [x.uke, x.merknad])
  );

  const rows = [];
  const d = new Date(year, 0, 1);
  const end = new Date(year, 11, 31);
  const seenSummerWeeks = new Set();

  while (d <= end) {
    const dow = d.getDay();
    if (dow >= 1 && dow <= 5) {
      const iso = toISO(d);
      const uke = getISOWeek(d);
      if (sommerMap[uke]) {
        if (!seenSummerWeeks.has(uke)) {
          seenSummerWeeks.add(uke);
          rows.push({
            dato: iso, uke, dag: "man–fre",
            specialClass: "row-sommer", specialNote: sommerMap[uke]
          });
        }
      } else {
        let specialClass = "", specialNote = "";
        if (friMap[iso]) { specialClass = "row-fri"; specialNote = friMap[iso]; }
        else if (plMap[iso]) { specialClass = "row-pl"; specialNote = plMap[iso]; }
        else if (ferieMap[iso]) { specialClass = "row-ferie"; specialNote = ferieMap[iso]; }
        rows.push({
          dato: iso, uke, dag: DAY_NAMES[dow],
          specialClass, specialNote
        });
      }
    }
    d.setDate(d.getDate() + 1);
  }
  return rows;
}