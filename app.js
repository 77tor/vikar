import { DEFAULT_ANSATTE } from "./data/ansatte.js";
import { DEFAULT_VIKARER } from "./data/vikarer.js";
import { PLANLEGGINGSDAGER } from "./data/planleggingsdager.js";
import { SKOLEFERIER, SOMMERFERIE_UKER, getNorskeFridager } from "./data/ferie.js";
import { USE_FIREBASE, firebaseConfig } from "./firebase-config.js";

const ARSAKER = [
  "", "Sykemelding", "Egenmelding", "Fravær svangerskap",
  "Rett til perm. m. lønn", "Perm uten lønn", "Andre permisjoner",
  "Kurs med mer", "Møter med mer", "Syk/omsorg", "Avspasering/ferie"
];

let currentYear = 2027;
let ansatte = [];
let vikarer = [];
let entries = []; // Fraværsoppføringer for valgt år
let db = null;
let selectedVikarTab = null; // null = velger første vikar automatisk, "__ALL__" = viser alle
let selectedWeekView = null; // husker valgt ukenummer i Uke-visning
let weekViewMode = "simple"; // "simple" eller "advanced"
let editingEntryId = null;
let pendingNewEntry = null; // holder nytt fravær til du trykker Lagre
let selectedAnsattTab = "__SUMMARY__"; // "__SUMMARY__" = Oppsummering & diagram, ellers ansattens navn

const ALLOWED_EMAILS = [
  "77tor@ikrs.no",
  "tor.skarprud@gmail.com"
];

let auth = null;


const TRINN_VALG = [
  "",
  "1. trinn",
  "2. trinn",
  "3. trinn",
  "1.tr.-ass.",
  "2.tr.-ass.",
  "3.tr.-ass."
];

async function initStorage() {
  const loginScreen = document.getElementById("loginScreen");
  const loginError = document.getElementById("loginError");
  const userEmailEl = document.getElementById("userEmail");
  const btnLogout = document.getElementById("btnLogout");
  const btnGoogleLogin = document.getElementById("btnGoogleLogin");

  if (!USE_FIREBASE) {
    loginScreen.classList.add("hidden");
    await loadData();
    return;
  }

  const { initializeApp } = await import("https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js");
  const { getFirestore, doc, getDoc, setDoc } = await import("https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js");
  const {
    getAuth, GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged
  } = await import("https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js");

  const app = initializeApp(firebaseConfig);
  db = { fs: getFirestore(app), doc, getDoc, setDoc };
  auth = getAuth(app);

  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });

  btnGoogleLogin.addEventListener("click", async () => {
    loginError.textContent = "";
    try {
      await signInWithPopup(auth, provider);
    } catch (err) {
      loginError.textContent = "Innlogging feilet: " + err.message;
    }
  });

  btnLogout.addEventListener("click", async () => {
    await signOut(auth);
  });

  onAuthStateChanged(auth, async (user) => {
    if (!user) {
      loginScreen.classList.remove("hidden");
      btnLogout.style.display = "none";
      userEmailEl.textContent = "";
      return;
    }

    const email = (user.email || "").toLowerCase();
    if (!ALLOWED_EMAILS.includes(email)) {
      loginError.textContent = `Ingen tilgang for ${user.email}.`;
      await signOut(auth);
      return;
    }

    // Godkjent bruker
    loginError.textContent = "";
    loginScreen.classList.add("hidden");
    userEmailEl.textContent = user.email;
    btnLogout.style.display = "inline-block";
    document.getElementById("statusBadge").textContent = "Koblet til Firebase Firestore";
    await loadData();
  });
}

async function loadData() {
  if (USE_FIREBASE && db) {
    const snap = await db.getDoc(db.doc(db.fs, "config", "lists"));
    if (snap.exists()) {
      const d = snap.data();
      ansatte = d.ansatte || [...DEFAULT_ANSATTE];
      vikarer = d.vikarer || [...DEFAULT_VIKARER];
    } else {
      ansatte = [...DEFAULT_ANSATTE];
      vikarer = [...DEFAULT_VIKARER];
    }
    const eSnap = await db.getDoc(db.doc(db.fs, "years", String(currentYear)));
    entries = eSnap.exists() ? (eSnap.data().entries || []) : [];
  } else {
    ansatte = JSON.parse(localStorage.getItem("fv_ansatte")) || [...DEFAULT_ANSATTE];
    vikarer = JSON.parse(localStorage.getItem("fv_vikarer")) || [...DEFAULT_VIKARER];
    entries = JSON.parse(localStorage.getItem(`fv_entries_${currentYear}`)) || [];
  }
  renderAll();
}

async function saveLists() {
  if (USE_FIREBASE && db) {
    await db.setDoc(db.doc(db.fs, "config", "lists"), { ansatte, vikarer });
  } else {
    localStorage.setItem("fv_ansatte", JSON.stringify(ansatte));
    localStorage.setItem("fv_vikarer", JSON.stringify(vikarer));
  }
}

async function saveEntries() {
  if (USE_FIREBASE && db) {
    await db.setDoc(db.doc(db.fs, "years", String(currentYear)), { entries });
  } else {
    localStorage.setItem(`fv_entries_${currentYear}`, JSON.stringify(entries));
  }
}

// --- Hjelpefunksjoner for dato og tid ---
function getISOWeek(date) {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return Math.ceil((((d - yearStart) / 86400000) + 1) / 7);
}

function toISO(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function formatDateNO(iso) {
  const [y, m, d] = iso.split("-");
  return `${d}.${m}.${y}`;
}

const DAY_NAMES = ["søn", "man", "tirs", "ons", "tors", "fre", "lør"];

// Gjør "0830" eller "830" om til "08:30"
function normalizeTime(val) {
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

function timeToMin(t) {
  if (!t || !t.includes(":")) return null;
  const [h, m] = t.split(":").map(Number);
  return h * 60 + m;
}

// Regner ut bruttotimer (F–G) og 60-min timer (med friminuttrekk for Lærer)
function calcHours(entry) {
  if (entry.status === "Trenger ikke vikar") return { raw: null, net: null };
  const s = timeToMin(entry.fra);
  const e = timeToMin(entry.til);
  if (s === null || e === null || e <= s) return { raw: null, net: null };
  const raw = (e - s) / 60;
  let net = raw;
  if (entry.stilling === "Lærer") {
    // Trekk fra lillefri (10:00–10:15) og storefri (11:00–11:45)
    const lille = Math.max(0, Math.min(e, 10 * 60 + 15) - Math.max(s, 10 * 60));
    const store = Math.max(0, Math.min(e, 11 * 60 + 45) - Math.max(s, 11 * 60));
    net = Math.max(0, raw - (lille + store) / 60);
  }
  return { raw, net };
}

function fmtNum(n) {
  return n === null || isNaN(n) ? "" : n.toFixed(2).replace(".", ",");
}

// --- Bygg årslisten med spesialdager og én samlet rad per sommerferieuke ---
function buildCalendarRows(year) {
  const fridager = getNorskeFridager(year);
  const friMap = Object.fromEntries(fridager.map(x => [x.dato, x.merknad]));
  const plMap = Object.fromEntries(PLANLEGGINGSDAGER.map(x => [x.dato, x.merknad]));
  const ferieMap = Object.fromEntries(SKOLEFERIER.map(x => [x.dato, x.merknad]));
  const sommerMap = Object.fromEntries(SOMMERFERIE_UKER.map(x => [x.uke, x.merknad]));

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

// --- Rendering ---
function renderAll() {
  document.getElementById("headerYear").textContent = currentYear;
  document.getElementById("sumYear").textContent = currentYear;
  renderKalender();
  renderWeekView();
  renderOversikt();
  renderFravaer();
  renderAnsatte();
  renderVikarer();
}

const weekOpenOverride = new Map(); // nøkkel: "2027-1", verdi: true/false
let pendingFocus = null; // husker { dato, eIdx, fieldIndex } etter re-rendering

function renderKalender() {
  const tbody = document.getElementById("kalenderBody");
  tbody.innerHTML = "";
  const calRows = buildCalendarRows(currentYear);

  let totalCount = 0;
  let needCount = 0;
  let totalHours = 0;

  // Dagens dato (lokal) som YYYY-MM-DD
  const now = new Date();
  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;

  // Grupper kalenderdager per uke (beholder rekkefølgen)
  const weeks = [];
  calRows.forEach(cal => {
    const last = weeks[weeks.length - 1];
    if (last && last.uke === cal.uke) {
      last.days.push(cal);
    } else {
      weeks.push({ uke: cal.uke, days: [cal] });
    }
  });

  weeks.forEach((week, wIdx) => {
    const firstDate = week.days[0].dato;
    const lastDate = week.days[week.days.length - 1].dato;
    const weekKey = `${currentYear}-${wIdx}-${week.uke}`;

    // Tell opp uken og sjekk om alle oppføringer er ferdige (grønne)
    let weekEntriesCount = 0;
    let weekHours = 0;
    let allDone = true;

    week.days.forEach(cal => {
      const dayEntries = entries.filter(e => e.dato === cal.dato);
      dayEntries.forEach(entry => {
        const { net } = calcHours(entry);
        if (entry.ansatt) {
          totalCount++;
          weekEntriesCount++;
          if (entry.status === "Trenger vikar") needCount++;
          if (net !== null) {
            totalHours += net;
            weekHours += net;
          }
          if (entry.timeplan !== "Ja" && entry.timeplan !== "Ikke aktuelt") {
            allDone = false;
          }
        }
      });
    });

    const isPastWeek = lastDate < todayStr;
    const canAutoCollapse = isPastWeek && allDone;
    const isCollapsed = weekOpenOverride.has(weekKey)
      ? !weekOpenOverride.get(weekKey)
      : canAutoCollapse;

    // Hvis uken er minimert: vis bare én kompakt oppsummeringsrad
    if (isCollapsed) {
      const cTr = document.createElement("tr");
      cTr.className = "week-collapsed-bar";
      cTr.title = "Klikk for å utvide uken";
      cTr.innerHTML = `
        <td class="center">${week.uke}</td>
        <td colspan="15">
          <span class="week-toggle-icon">▸</span>
          Uke ${week.uke} (${formatDateNO(firstDate)} – ${formatDateNO(lastDate)})
          · ${weekEntriesCount} oppdrag · ${fmtNum(weekHours)} t
          · <span style="font-weight:400;">Ferdig ✓ (klikk for å åpne)</span>
        </td>
      `;
      cTr.addEventListener("click", () => {
        weekOpenOverride.set(weekKey, true);
        renderKalender();
      });
      tbody.appendChild(cTr);
      return;
    }

    // Hvis uken er ferdig men manuelt åpnet, vis en liten knapp øverst for å lukke den igjen
    if (canAutoCollapse) {
      const hTr = document.createElement("tr");
      hTr.className = "week-collapsed-bar";
      hTr.title = "Klikk for å minimere uken igjen";
      hTr.innerHTML = `
        <td class="center">${week.uke}</td>
        <td colspan="15">
          <span class="week-toggle-icon">▾</span>
          Uke ${week.uke} (${formatDateNO(firstDate)} – ${formatDateNO(lastDate)}) – klikk her for å minimere uken
        </td>
      `;
      hTr.addEventListener("click", () => {
        weekOpenOverride.set(weekKey, false);
        renderKalender();
      });
      tbody.appendChild(hTr);
    }

    // Tegn alle dager og rader i uken
    let isFirstRowOfWeek = true;

week.days.forEach(cal => {
      const dayEntries = entries.filter(e => e.dato === cal.dato);
      const list = dayEntries.length > 0 ? dayEntries : [{ id: null, dato: cal.dato, isEmpty: true }];

      list.forEach((entry, eIdx) => {
        const { raw, net } = calcHours(entry);
        const tr = document.createElement("tr");
        tr.dataset.dato = cal.dato;
        tr.dataset.eidx = eIdx;

        // Gruppér rader på samme dato visuelt
        if (eIdx === 0) {
          tr.classList.add("day-start");
        } else {
          tr.classList.add("same-day-sub");
        }

        // Standard tidspunkt for dagen (mandag: 08:30–13:30, tirs–fre: 08:30–13:15)
        const isMonday = (cal.dag || "").toLowerCase().startsWith("man");
        const defaultFra = "08:30";
        const defaultTil = isMonday ? "13:30" : "13:15";

// Statusfarger
        if (entry.timeplan === "Ja" || entry.timeplan === "Ikke aktuelt" || entry.status === "Trenger ikke vikar") {
          tr.classList.add("row-done");
        } else if (entry.status === "Trenger vikar") {
          tr.classList.add("row-need");
        } else if (entry.status === "Usikker") {
          tr.classList.add("row-unsure");
        } else if (cal.specialClass) {
          tr.classList.add(cal.specialClass);
        }

        // Skillelinje og annenhver ukefarge
        if (isFirstRowOfWeek && wIdx > 0 && !canAutoCollapse) {
          tr.classList.add("week-start");
        }
        isFirstRowOfWeek = false;
        if (cal.uke % 2 === 0) {
          tr.classList.add("week-alt");
        }

const trashSvg = `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/></svg>`;

        tr.innerHTML = `
          <td class="center row-actions" style="white-space:nowrap">
            <button class="btn-icon btn-dup" title="Legg til ny rad på samme dag">＋</button>
            ${!entry.isEmpty ? `<button class="btn-icon btn-del" title="Slett denne raden">${trashSvg}</button>` : ""}
          </td>
          <td class="center col-repeat">${cal.uke}</td>
          <td class="center col-repeat" style="white-space:nowrap">${formatDateNO(cal.dato)}</td>
          <td class="center col-repeat">${cal.dag}</td>
          <td>${buildSelect(ansatte.map(a => a.navn).sort((a, b) => a.localeCompare(b, "nb")), entry.ansatt || "", "ansatt")}</td>
          <td>${buildSelect(["Lærer", "Fagarbeider", "Skoleadmin"], entry.stilling || "", "stilling")}</td>
          <td class="center"><input type="text" class="f-fra" value="${entry.fra || ""}" placeholder="${defaultFra}" /></td>
          <td class="center"><input type="text" class="f-til" value="${entry.til || ""}" placeholder="${defaultTil}" /></td>
          <td class="center">${buildSelect(TRINN_VALG, entry.trinn || "", "trinn")}</td>
          <td>${buildSelect(ARSAKER, entry.aarsak || "", "aarsak")}</td>
          <td>${buildSelect(["Trenger vikar", "Funnet vikar", "Trenger ikke vikar", "Usikker"], entry.status || "", "status")}</td>
          <td>${buildSelect(vikarer.map(v => v.navn).sort((a, b) => a.localeCompare(b, "nb")), entry.vikar || "", "vikar")}</td>
          <td class="num">${fmtNum(raw)}</td>
          <td class="num">${fmtNum(net)}</td>
          <td>${buildSelect(["Ja", "Nei", "Ikke aktuelt"], entry.timeplan || "", "timeplan")}</td>
          <td><input type="text" class="f-notat" value="${entry.notat || cal.specialNote || ""}" /></td>
        `;

        const ensureEntry = () => {
          if (entry.isEmpty) {
            const newE = {
              id: crypto.randomUUID(), dato: cal.dato,
              ansatt: "", stilling: "", fra: "", til: "", trinn: "",
              aarsak: "", status: "", vikar: "", timeplan: "", notat: ""
            };
            entries.push(newE);
            return newE;
          }
          return entry;
        };

        tr.querySelector('[data-field="ansatt"]').addEventListener("change", (ev) => {
          const e = ensureEntry();
          e.ansatt = ev.target.value;
          const found = ansatte.find(a => a.navn === e.ansatt);
          if (found) {
            e.stilling = found.stilling || e.stilling;
            e.trinn = found.trinn || e.trinn;
          }
          saveEntries(); renderAll();
        });

        ["stilling", "aarsak", "status", "timeplan"].forEach(f => {
          tr.querySelector(`[data-field="${f}"]`).addEventListener("change", (ev) => {
            const e = ensureEntry();
            e[f] = ev.target.value;
            saveEntries(); renderAll();
          });
        });

        tr.querySelector('[data-field="vikar"]').addEventListener("change", (ev) => {
          const e = ensureEntry();
          e.vikar = ev.target.value;
          if (e.vikar) e.status = "Funnet vikar";
          else if (e.status === "Funnet vikar") e.status = "Trenger vikar";
          saveEntries(); renderAll();
        });

tr.querySelector(".f-fra").addEventListener("change", (ev) => {
          const e = ensureEntry();
          e.fra = normalizeTime(ev.target.value);
          saveEntries(); renderAll();
        });

        tr.querySelector(".f-til").addEventListener("change", (ev) => {
          const e = ensureEntry();
          e.til = normalizeTime(ev.target.value);
          saveEntries(); renderAll();
        });

        // Trykk Enter i Fra/Til for å godkjenne standard tidspunkt for dagen
        const handleTimeEnter = (ev, field) => {
          if (ev.key !== "Enter") return;
          ev.preventDefault();
          const e = ensureEntry();
          const val = ev.target.value.trim();

          if (val) {
            e[field] = normalizeTime(val);
          } else {
            e[field] = field === "fra" ? defaultFra : defaultTil;
          }

          // Fyll også inn den andre ruten hvis den fortsatt er tom
          if (!e.fra) e.fra = defaultFra;
          if (!e.til) e.til = defaultTil;

          saveEntries();
          renderAll();
        };

        tr.querySelector(".f-fra").addEventListener("keydown", (ev) => handleTimeEnter(ev, "fra"));
        tr.querySelector(".f-til").addEventListener("keydown", (ev) => handleTimeEnter(ev, "til"));

tr.querySelector('[data-field="trinn"]').addEventListener("change", (ev) => {
          const e = ensureEntry();
          e.trinn = ev.target.value;
          saveEntries();
        });

        tr.querySelector(".f-notat").addEventListener("change", (ev) => {
          const e = ensureEntry();
          e.notat = ev.target.value;
          saveEntries();
        });

        tr.querySelector(".btn-dup").addEventListener("click", () => {
          entries.push({
            id: crypto.randomUUID(), dato: cal.dato,
            ansatt: "", stilling: "", fra: "", til: "", trinn: "",
            aarsak: "", status: "", vikar: "", timeplan: "", notat: ""
          });
          saveEntries(); renderAll();
        });

        const delBtn = tr.querySelector(".btn-del");
        if (delBtn) {
          delBtn.addEventListener("click", () => {
            const desc = `${formatDateNO(cal.dato)}${entry.ansatt ? " – " + entry.ansatt : ""}`;
            if (!confirm(`Er du sikker på at du vil slette fraværsraden (${desc})?`)) return;
            entries = entries.filter(x => x.id !== entry.id);
            saveEntries(); renderAll();
          });
        }

        // Husk hvilket felt du tabber til, slik at fokus beholdes etter renderAll()
        const focusables = Array.from(tr.querySelectorAll("select, input"));
        focusables.forEach((el, fIdx) => {
          el.addEventListener("keydown", (ev) => {
            if (ev.key !== "Tab") return;
            const nextIdx = ev.shiftKey ? fIdx - 1 : fIdx + 1;
            if (nextIdx >= 0 && nextIdx < focusables.length) {
              pendingFocus = { dato: cal.dato, eIdx, fieldIndex: nextIdx };
            }
          });
        });

        tbody.appendChild(tr);
      });
    });
  });

  document.getElementById("sumCount").textContent = totalCount;
  document.getElementById("sumNeed").textContent = needCount;
  document.getElementById("sumHours").textContent = fmtNum(totalHours);

// Gjenopprett fokus hvis brukeren trykket Tab rett før re-rendering
  if (pendingFocus) {
    const { dato, eIdx, fieldIndex } = pendingFocus;
    pendingFocus = null;
    const targetTr = tbody.querySelector(`tr[data-dato="${dato}"][data-eidx="${eIdx}"]`);
    if (targetTr) {
      const fields = targetTr.querySelectorAll("select, input");
      if (fields[fieldIndex]) {
        fields[fieldIndex].focus();
      }
    }
  }
}




function buildSelect(options, selected, field) {
  const opts = ['<option value=""></option>']
    .concat(options.filter(Boolean).map(o => `<option value="${o}" ${o === selected ? "selected" : ""}>${o}</option>`));
  return `<select data-field="${field}">${opts.join("")}</select>`;
}

function renderOversikt() {

  // 2. Vikar-faner bortover
  const vikarTabsEl = document.getElementById("vikarTabs");
  vikarTabsEl.innerHTML = "";

  // Velg første vikar som standard første gang (eller hvis valgt vikar ble slettet)
  if (!selectedVikarTab || (selectedVikarTab !== "__ALL__" && !vikarer.some(v => v.navn === selectedVikarTab))) {
    selectedVikarTab = vikarer.length > 0 ? vikarer[0].navn : "__ALL__";
  }

const sortedVikarer = [...vikarer].sort((a, b) => (a.navn || "").localeCompare(b.navn || "", "nb"));
  sortedVikarer.forEach(v => {
    const pendingCount = entries.filter(
      e => e.vikar === v.navn && e.timeplan !== "Ja" && e.timeplan !== "Ikke aktuelt"
    ).length;

    const btn = document.createElement("button");
    btn.className = "sub-tab" + (selectedVikarTab === v.navn ? " active" : "");
    btn.innerHTML = `${v.navn}${pendingCount > 0 ? `<span class="sub-tab-badge" title="Ikke ført i Timeplan">${pendingCount}</span>` : ""}`;
    btn.addEventListener("click", () => {
      selectedVikarTab = v.navn;
      renderOversikt();
    });
    vikarTabsEl.appendChild(btn);
  });

  // Legg til en "Alle"-fane bakerst (kjekt for utskrift)
  const allBtn = document.createElement("button");
  allBtn.className = "sub-tab" + (selectedVikarTab === "__ALL__" ? " active" : "");
  allBtn.textContent = "Alle vikarer";
  allBtn.addEventListener("click", () => {
    selectedVikarTab = "__ALL__";
    renderOversikt();
  });
  vikarTabsEl.appendChild(allBtn);

// 3. Vis timeliste for valgt vikar (eller alle)
  const container = document.getElementById("oversiktVikarerContainer");
  container.innerHTML = "";

  const vikarerToShow = selectedVikarTab === "__ALL__"
    ? sortedVikarer
    : vikarer.filter(v => v.navn === selectedVikarTab);

  vikarerToShow.forEach(v => {
    const allList = entries.filter(e => e.vikar === v.navn);
    const totalHours = allList.reduce((sum, e) => sum + (calcHours(e).net || 0), 0);
    const pendingCount = allList.filter(e => e.timeplan !== "Ja" && e.timeplan !== "Ikke aktuelt").length;

    const card = document.createElement("div");
    card.className = "vikar-card";

    if (allList.length === 0) {
      card.innerHTML = `
        <div class="vikar-card-header">
          <h3>${v.navn}</h3>
          <span class="vikar-card-meta">Ingen oppdrag i ${currentYear}</span>
        </div>
      `;
      container.appendChild(card);
      return;
    }

    const batchNums = [...new Set(allList.filter(e => e.batch).map(e => e.batch))].sort((a, b) => a - b);
    const maxBatch = batchNums.length > 0 ? Math.max(...batchNums) : 0;
    const unbatched = allList
      .filter(e => !e.batch)
      .sort((a, b) => a.dato.localeCompare(b.dato) || (a.fra || "").localeCompare(b.fra || ""));

    card.innerHTML = `
      <div class="vikar-card-header">
        <h3>${v.navn}</h3>
        <span class="vikar-card-meta">
          ${allList.length} oppdrag · Total: ${fmtNum(totalHours)} t
          ${pendingCount > 0 ? `· <span class="text-red">${pendingCount} ikke ført i Timeplan</span>` : `· <span style="color:#1a7f37">Alt ført i Timeplan ✓</span>`}
        </span>
      </div>
      <div class="table-wrap" style="border:none;border-radius:0;">
        <table>
          <thead>
            <tr>
              <th>Dato</th>
              <th>Fra kl</th>
              <th>Til kl</th>
              <th>Total (60-min)</th>
              <th>Fraværende</th>
              <th>Stilling / Trinn</th>
              <th>Årsak</th>
              <th>Notat</th>
              <th>Lagt inn i Timeplan</th>
              <th class="center">Periode</th>
            </tr>
          </thead>
          <tbody></tbody>
        </table>
      </div>
    `;

    const tbody = card.querySelector("tbody");

    const appendEntryRow = (entry, isNewAfterBatch) => {
      const { net } = calcHours(entry);
      const tr = document.createElement("tr");
      if (isNewAfterBatch) {
        tr.className = "row-new-pending";
      } else if (entry.timeplan === "Ja" || entry.timeplan === "Ikke aktuelt") {
        tr.className = "row-done";
      }

      tr.innerHTML = `
        <td class="center" style="white-space:nowrap">
          ${formatDateNO(entry.dato)}${isNewAfterBatch ? '<span class="badge-new">Ny</span>' : ""}
        </td>
        <td class="center">${entry.fra || ""}</td>
        <td class="center">${entry.til || ""}</td>
        <td class="num"><strong>${fmtNum(net)}</strong></td>
        <td>${entry.ansatt || ""}</td>
        <td>${[entry.stilling, entry.trinn].filter(Boolean).join(" / ")}</td>
        <td>${entry.aarsak || ""}</td>
        <td>${entry.notat || ""}</td>
        <td>${buildSelect(["Ja", "Nei", "Ikke aktuelt"], entry.timeplan || "", "timeplan")}</td>
        <td class="center">
          ${entry.batch ? `P${entry.batch}` : '<span style="color:#888;font-size:11px;">Ikke summert</span>'}
        </td>
      `;

      tr.querySelector('[data-field="timeplan"]').addEventListener("change", (ev) => {
        entry.timeplan = ev.target.value;
        saveEntries();
        renderAll();
      });

      tbody.appendChild(tr);
    };

    // A) Låste perioder (del-summer)
    batchNums.forEach(bNum => {
      const bList = allList
        .filter(e => e.batch === bNum)
        .sort((a, b) => a.dato.localeCompare(b.dato) || (a.fra || "").localeCompare(b.fra || ""));

      let bHours = 0;
      bList.forEach(entry => {
        bHours += (calcHours(entry).net || 0);
        appendEntryRow(entry, false);
      });

      const subTr = document.createElement("tr");
      subTr.className = "row-subtotal";
      subTr.innerHTML = `
        <td colspan="3">Del-sum P${bNum} (${formatDateNO(bList[0].dato)} – ${formatDateNO(bList[bList.length - 1].dato)}, ${bList.length} oppdrag)</td>
        <td class="num">${fmtNum(bHours)}</td>
        <td colspan="5" style="font-weight:400; font-size:12px;">
          Låst summering (nye oppføringer med eldre dato legges under denne)
        </td>
        <td class="center">
          <button class="btn-icon btn-unlock-batch" title="Løs opp denne del-summen">✕</button>
        </td>
      `;
      subTr.querySelector(".btn-unlock-batch").addEventListener("click", () => {
        if (!confirm(`Vil du løse opp del-sum P${bNum} for ${v.navn}? (Timene blir ikke slettet.)`)) return;
        bList.forEach(e => { e.batch = null; });
        saveEntries();
        renderAll();
      });
      tbody.appendChild(subTr);
    });

    // B) Nye / usummerte oppdrag
    if (unbatched.length > 0) {
      const unbatchedHours = unbatched.reduce((s, e) => s + (calcHours(e).net || 0), 0);
      unbatched.forEach(entry => appendEntryRow(entry, batchNums.length > 0));

      const actionTr = document.createElement("tr");
      actionTr.style.background = "#f8f9fb";
      actionTr.innerHTML = `
        <td colspan="3" style="font-weight:600; color:#57606a;">
          ${batchNums.length > 0 ? "Nye / etterregistrerte oppdrag:" : "Ikke summert ennå:"} ${unbatched.length} oppdrag
        </td>
        <td class="num" style="font-weight:700;">${fmtNum(unbatchedHours)}</td>
        <td colspan="6" style="text-align:right; padding-right:8px;">
          <button class="btn-sum btn-close-batch">Σ Summer nye som P${maxBatch + 1}</button>
        </td>
      `;
      actionTr.querySelector(".btn-close-batch").addEventListener("click", () => {
        unbatched.forEach(e => { e.batch = maxBatch + 1; });
        saveEntries();
        renderAll();
      });
      tbody.appendChild(actionTr);
    }

    container.appendChild(card);
  });
}


function renderFravaer() {
  const tabsEl = document.getElementById("ansattTabs");
  const container = document.getElementById("fravaerContainer");
  if (!tabsEl || !container) return;
const sortedAnsatte = [...ansatte].sort((a, b) => (a.navn || "").localeCompare(b.navn || "", "nb"));

  tabsEl.innerHTML = "";

  // Hvis valgt ansatt er slettet, gå tilbake til Oppsummering
  if (selectedAnsattTab !== "__SUMMARY__" && !ansatte.some(a => a.navn === selectedAnsattTab)) {
    selectedAnsattTab = "__SUMMARY__";
  }

  // Underfane 1: Oppsummering (forenklet tabell + søylediagram)
  const sumBtn = document.createElement("button");
  sumBtn.className = "sub-tab" + (selectedAnsattTab === "__SUMMARY__" ? " active" : "");
  sumBtn.textContent = "📊 Oppsummering";
  sumBtn.addEventListener("click", () => {
    selectedAnsattTab = "__SUMMARY__";
    renderFravaer();
  });
  tabsEl.appendChild(sumBtn);

  // Underfaner for hver ansatt (viser lite tall hvis de har fravær)
  sortedAnsatte.forEach(a => {
    const count = entries.filter(e => e.ansatt === a.navn).length;
    const btn = document.createElement("button");
    btn.className = "sub-tab" + (selectedAnsattTab === a.navn ? " active" : "");
    btn.innerHTML = `${a.navn}${count > 0 ? `<span class="sub-tab-badge" style="background:#1f4e78;">${count}</span>` : ""}`;
    btn.addEventListener("click", () => {
      selectedAnsattTab = a.navn;
      renderFravaer();
    });
    tabsEl.appendChild(btn);
  });

  // ===== VISNING A: OPPSUMMERING & SØYLEDIAGRAM =====
  if (selectedAnsattTab === "__SUMMARY__") {
    const stats = sortedAnsatte.map(a => {
      const list = entries.filter(e => e.ansatt === a.navn);
      const hrs = list.reduce((sum, e) => sum + (calcHours(e).net || 0), 0);
      return { navn: a.navn, stilling: a.stilling, trinn: a.trinn || "", antall: list.length, timer: hrs };
    });

    const maxTimer = Math.max(...stats.map(s => s.timer), 1);
    const medFravaer = stats
      .filter(s => s.antall > 0 || s.timer > 0)
      .sort((a, b) => b.timer - a.timer || b.antall - a.antall);

    const chartHtml = medFravaer.length === 0
      ? `<p style="margin:0;color:#57606a;">Ingen registrert fravær i ${currentYear} ennå.</p>`
      : `<div class="bar-chart">
          ${medFravaer.map(s => {
            const pct = Math.max((s.timer / maxTimer) * 100, s.antall > 0 ? 2 : 0);
            return `
              <div class="bar-row">
                <div class="bar-label" title="${s.navn}">${s.navn}</div>
                <div class="bar-track"><div class="bar-fill" style="width:${pct.toFixed(1)}%"></div></div>
                <div class="bar-value">${fmtNum(s.timer)} t (${s.antall})</div>
              </div>`;
          }).join("")}
        </div>`;

    container.innerHTML = `
      <div class="chart-card">
        <h3>Fravær i ${currentYear} – timer per ansatt (sortert høyest til lavest)</h3>
        ${chartHtml}
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Ansatt</th>
              <th>Stilling</th>
              <th>Trinn</th>
              <th class="num">Antall fravær</th>
              <th class="num">Total timer (60-min)</th>
            </tr>
          </thead>
          <tbody>
            ${stats.map(s => `
              <tr>
                <td><strong>${s.navn}</strong></td>
                <td>${s.stilling}</td>
                <td>${s.trinn}</td>
                <td class="num">${s.antall}</td>
                <td class="num">${fmtNum(s.timer)}</td>
              </tr>`).join("")}
          </tbody>
        </table>
      </div>
    `;
    return;
  }

  // ===== VISNING B: ENKELTANSATT =====
  const person = ansatte.find(a => a.navn === selectedAnsattTab);
  const list = entries
    .filter(e => e.ansatt === person.navn)
    .sort((a, b) => a.dato.localeCompare(b.dato) || (a.fra || "").localeCompare(b.fra || ""));
  const totalHours = list.reduce((sum, e) => sum + (calcHours(e).net || 0), 0);

  if (list.length === 0) {
    container.innerHTML = `
      <div class="vikar-card">
        <div class="vikar-card-header">
          <h3>${person.navn} <span style="font-weight:400;font-size:13px;color:#57606a;">(${[person.stilling, person.trinn].filter(Boolean).join(" / ")})</span></h3>
          <span class="vikar-card-meta">Ingen fravær i ${currentYear}</span>
        </div>
      </div>
    `;
    return;
  }

  container.innerHTML = `
    <div class="vikar-card">
      <div class="vikar-card-header">
        <h3>${person.navn} <span style="font-weight:400;font-size:13px;color:#57606a;">(${[person.stilling, person.trinn].filter(Boolean).join(" / ")})</span></h3>
        <span class="vikar-card-meta">${list.length} fravær · Total: ${fmtNum(totalHours)} t</span>
      </div>
      <div class="table-wrap" style="border:none;border-radius:0;">
        <table>
          <thead>
            <tr>
              <th>Dato</th>
              <th>Fra kl</th>
              <th>Til kl</th>
              <th class="num">Total (60-min)</th>
              <th>Årsak</th>
              <th>Status vikar</th>
              <th>Vikar</th>
              <th>Notat</th>
            </tr>
          </thead>
          <tbody>
            ${list.map(e => {
              const { net } = calcHours(e);
              return `
                <tr>
                  <td class="center" style="white-space:nowrap">${formatDateNO(e.dato)}</td>
                  <td class="center">${e.fra || ""}</td>
                  <td class="center">${e.til || ""}</td>
                  <td class="num"><strong>${fmtNum(net)}</strong></td>
                  <td>${e.aarsak || ""}</td>
                  <td>${e.status || ""}</td>
                  <td>${e.vikar || ""}</td>
                  <td>${e.notat || ""}</td>
                </tr>`;
            }).join("")}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

function renderAnsatte() {
  const tbody = document.getElementById("ansatteBody");
  tbody.innerHTML = "";
  const sortedAnsatte = [...ansatte].sort((a, b) => (a.navn || "").localeCompare(b.navn || "", "nb"));
  sortedAnsatte.forEach(a => {
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td><input value="${a.navn}" data-k="navn" /></td>
      <td>${buildSelect(["Lærer", "Fagarbeider", "Skoleadmin"], a.stilling, "stilling")}</td>
      <td><input value="${a.trinn || ""}" data-k="trinn" placeholder="f.eks. 2. trinn" /></td>
      <td><input value="${a.info || ""}" data-k="info" /></td>
      <td class="center"><button class="btn-icon">🗑</button></td>
    `;
    tr.querySelector('[data-k="navn"]').addEventListener("change", e => { a.navn = e.target.value; saveLists(); renderAll(); });
    tr.querySelector('[data-field="stilling"]').addEventListener("change", e => { a.stilling = e.target.value; saveLists(); });
    tr.querySelector('[data-k="trinn"]').addEventListener("change", e => { a.trinn = e.target.value; saveLists(); });
    tr.querySelector('[data-k="info"]').addEventListener("change", e => { a.info = e.target.value; saveLists(); });
    tr.querySelector(".btn-icon").addEventListener("click", () => {
      if (!confirm(`Er du sikker på at du vil slette ansatt «${a.navn}»?`)) return;
      ansatte = ansatte.filter(x => x.id !== a.id);
      saveLists(); renderAll();
    });
    tbody.appendChild(tr);
  });
}

function renderVikarer() {
  const tbody = document.getElementById("vikarerBody");
  tbody.innerHTML = "";
  const sortedVikarer = [...vikarer].sort((a, b) => (a.navn || "").localeCompare(b.navn || "", "nb"));
  sortedVikarer.forEach(v => {
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td><input value="${v.navn}" data-k="navn" /></td>
      <td><input value="${v.info || ""}" data-k="info" /></td>
      <td class="center"><button class="btn-icon">🗑</button></td>
    `;
    tr.querySelector('[data-k="navn"]').addEventListener("change", e => { v.navn = e.target.value; saveLists(); renderAll(); });
    tr.querySelector('[data-k="info"]').addEventListener("change", e => { v.info = e.target.value; saveLists(); });
    tr.querySelector(".btn-icon").addEventListener("click", () => {
      if (!confirm(`Er du sikker på at du vil slette vikar «${v.navn}»?`)) return;
      vikarer = vikarer.filter(x => x.id !== v.id);
      saveLists(); renderAll();
    });
    tbody.appendChild(tr);
  });
}
// --- Fanebytte & knapper ---
document.querySelectorAll(".tab").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".tab").forEach(b => b.classList.remove("active"));
    document.querySelectorAll(".tab-content").forEach(c => c.classList.remove("active"));
    btn.classList.add("active");
    document.getElementById(`tab-${btn.dataset.tab}`).classList.add("active");
  });
});

document.getElementById("yearSelect").addEventListener("change", (e) => {
  currentYear = Number(e.target.value);
  loadData();
});

document.getElementById("btnAddAnsatt").addEventListener("click", () => {
  ansatte.push({ id: crypto.randomUUID(), navn: "Ny ansatt", stilling: "Lærer", trinn: "", info: "" });
  saveLists(); renderAll();
});

document.getElementById("btnAddVikar").addEventListener("click", () => {
  vikarer.push({ id: crypto.randomUUID(), navn: "Ny vikar", info: "Vikar" });
  saveLists(); renderAll();
});

document.getElementById("btnAddEntry").addEventListener("click", () => {
  const todayISO = toISO(new Date());
  entries.push({
    id: crypto.randomUUID(),
    dato: todayISO.startsWith(String(currentYear)) ? todayISO : `${currentYear}-01-04`,
    ansatt: "", stilling: "", fra: "", til: "", trinn: "",
    aarsak: "", status: "Trenger vikar", vikar: "", timeplan: "", notat: ""
  });
  saveEntries(); renderAll();
});

document.getElementById("btnPrintVikarer").addEventListener("click", () => {
  window.print();
});

initStorage();

// --- Utskrifts-modal ---
function initPrintModal() {
  const modal = document.getElementById("printModal");
  const btnOpen = document.getElementById("btnOpenPrint");
  const btnClose = document.getElementById("btnClosePrint");
  const btnCancel = document.getElementById("btnCancelPrint");
  const btnDoPrint = document.getElementById("btnDoPrint");
  const weekWrap = document.getElementById("printWeekWrap");
  const datesWrap = document.getElementById("printDatesWrap");
  const weekSelect = document.getElementById("printWeekSelect");
  const fromInput = document.getElementById("printFromDate");
  const toInput = document.getElementById("printToDate");
  if (!modal || !btnOpen) return;

  const populateWeeks = () => {
    const calRows = buildCalendarRows(currentYear);
    const weeksMap = new Map();
    calRows.forEach(r => {
      if (!weeksMap.has(r.uke)) weeksMap.set(r.uke, { start: r.dato, end: r.dato });
      else weeksMap.get(r.uke).end = r.dato;
    });
    weekSelect.innerHTML = Array.from(weeksMap.entries())
      .map(([uke, range]) => `<option value="${uke}">Uke ${uke} (${formatDateNO(range.start)} – ${formatDateNO(range.end)})</option>`)
      .join("");
  };

  btnOpen.addEventListener("click", () => {
    populateWeeks();
    fromInput.value = `${currentYear}-01-01`;
    toInput.value = `${currentYear}-12-31`;
    modal.classList.remove("hidden");
  });

  const closeModal = () => modal.classList.add("hidden");
  btnClose.addEventListener("click", closeModal);
  btnCancel.addEventListener("click", closeModal);
  modal.addEventListener("click", (ev) => { if (ev.target === modal) closeModal(); });

  document.querySelectorAll('input[name="printMode"]').forEach(radio => {
    radio.addEventListener("change", () => {
      const isWeek = radio.value === "week" && radio.checked;
      weekWrap.classList.toggle("hidden", !isWeek);
      datesWrap.classList.toggle("hidden", isWeek);
    });
  });

  btnDoPrint.addEventListener("click", () => {
    const mode = document.querySelector('input[name="printMode"]:checked').value;
    const calRows = buildCalendarRows(currentYear);

    let fromDate, toDate, label;
    if (mode === "week") {
      const uke = Number(weekSelect.value);
      const wDays = calRows.filter(r => r.uke === uke);
      if (wDays.length === 0) return;
      fromDate = wDays[0].dato;
      toDate = wDays[wDays.length - 1].dato;
      label = `Uke ${uke} (${formatDateNO(fromDate)} – ${formatDateNO(toDate)})`;
    } else {
      fromDate = fromInput.value;
      toDate = toInput.value;
      if (!fromDate || !toDate || fromDate > toDate) {
        alert("Velg en gyldig fra- og til-dato.");
        return;
      }
      label = `${formatDateNO(fromDate)} – ${formatDateNO(toDate)}`;
    }

    const filtered = entries
      .filter(e => e.dato >= fromDate && e.dato <= toDate && e.ansatt)
      .sort((a, b) => a.dato.localeCompare(b.dato) || (a.fra || "").localeCompare(b.fra || ""));

    const totalHours = filtered.reduce((s, e) => s + (calcHours(e).net || 0), 0);
    const needCount = filtered.filter(e => e.status === "Trenger vikar").length;

    const rowsHtml = filtered.length === 0
      ? `<tr><td colspan="10" class="center">Ingen registrert fravær i valgt periode.</td></tr>`
      : filtered.map(e => {
          const { raw, net } = calcHours(e);
          let cls = "";
          if (e.timeplan === "Ja" || e.timeplan === "Ikke aktuelt" || e.status === "Trenger ikke vikar") cls = "print-done";
          else if (e.status === "Trenger vikar") cls = "print-need";
          else if (e.status === "Usikker") cls = "print-unsure";
          const uke = getISOWeek(new Date(e.dato));
          return `
            <tr class="${cls}">
              <td class="center">${uke}</td>
              <td class="center" style="white-space:nowrap">${formatDateNO(e.dato)}</td>
              <td>${e.ansatt || ""}</td>
              <td>${[e.stilling, e.trinn].filter(Boolean).join(" / ")}</td>
              <td class="center">${e.fra || ""}–${e.til || ""}</td>
              <td>${e.aarsak || ""}</td>
              <td>${e.status || ""}</td>
              <td>${e.vikar || ""}</td>
              <td class="num">${fmtNum(net)}</td>
              <td>${e.notat || ""}</td>
            </tr>
          `;
        }).join("");

    document.getElementById("printArea").innerHTML = `
      <h2>Fravær og vikar – ${label}</h2>
      <div class="print-meta">
        Antall oppføringer: <strong>${filtered.length}</strong> ·
        Trenger vikar: <strong>${needCount}</strong> ·
        Total timer (60-min): <strong>${fmtNum(totalHours)} t</strong>
      </div>
      <table>
        <thead>
          <tr>
            <th class="center">Uke</th>
            <th class="center">Dato</th>
            <th>Fraværende</th>
            <th>Stilling / Trinn</th>
            <th class="center">Tid</th>
            <th>Årsak</th>
            <th>Status</th>
            <th>Vikar</th>
            <th class="num">Timer (60-min)</th>
            <th>Notat</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>
    `;

    closeModal();
    window.print();
  });
}

initPrintModal();

// --- Eksport til JSON (alt) og Excel (kalender) ---
function initExports() {
  const btnJson = document.getElementById("btnExportJson");
  const btnExcel = document.getElementById("btnExportExcel");

  if (btnJson) {
    btnJson.addEventListener("click", () => {
      const payload = {
        exportedAt: new Date().toISOString(),
        year: currentYear,
        ansatte,
        vikarer,
        entries
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `fravaer-vikar-backup-${currentYear}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    });
  }

  if (btnExcel) {
    btnExcel.addEventListener("click", () => {
      if (typeof XLSX === "undefined") {
        alert("Excel-biblioteket ble ikke lastet. Sjekk at SheetJS <script>-linjen ligger i index.html og at du har internett.");
        return;
      }

      const calRows = buildCalendarRows(currentYear);
      const rows = [];

      calRows.forEach(cal => {
        const dayEntries = entries.filter(e => e.dato === cal.dato);
        const list = dayEntries.length > 0 ? dayEntries : [{ isEmpty: true }];

        list.forEach(entry => {
          const { raw, net } = entry.isEmpty ? { raw: null, net: null } : calcHours(entry);
          rows.push({
            "Uke": cal.uke,
            "Dato": formatDateNO(cal.dato),
            "Dag": cal.dag,
            "Fraværende": entry.ansatt || "",
            "Stilling": entry.stilling || "",
            "Fra kl": entry.fra || "",
            "Til kl": entry.til || "",
            "Trinn": entry.trinn || "",
            "Årsak": entry.aarsak || "",
            "Status vikar": entry.status || "",
            "Vikar / Lønnskode": entry.vikar || "",
            "Timer (F–G)": raw !== null ? Number(raw.toFixed(2)) : "",
            "Total (60-min)": net !== null ? Number(net.toFixed(2)) : "",
            "Lagt inn i Timeplan": entry.timeplan || "",
            "Notat": entry.notat || cal.specialNote || ""
          });
        });
      });

      const ws = XLSX.utils.json_to_sheet(rows);
      // Sett passe kolonnebredder
      ws["!cols"] = [
        { wch: 5 }, { wch: 11 }, { wch: 8 }, { wch: 24 }, { wch: 13 },
        { wch: 8 }, { wch: 8 }, { wch: 10 }, { wch: 22 }, { wch: 18 },
        { wch: 22 }, { wch: 11 }, { wch: 13 }, { wch: 16 }, { wch: 28 }
      ];

      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, `Kalender ${currentYear}`);
      XLSX.writeFile(wb, `fravaer-vikar-kalender-${currentYear}.xlsx`);
    });
  }
}

initExports();

// --- Hamburgermeny ---
function initHamburgerMenu() {
  const btn = document.getElementById("btnMenuToggle");
  const menu = document.getElementById("dropdownMenu");
  if (!btn || !menu) return;

  btn.addEventListener("click", (ev) => {
    ev.stopPropagation();
    menu.classList.toggle("hidden");
  });

  // Lukk menyen når du klikker på en knapp inni den
  menu.querySelectorAll(".menu-item").forEach(item => {
    item.addEventListener("click", () => {
      menu.classList.add("hidden");
    });
  });

  // Lukk menyen når du klikker utenfor
  document.addEventListener("click", (ev) => {
    if (!menu.contains(ev.target) && !btn.contains(ev.target)) {
      menu.classList.add("hidden");
    }
  });
}

initHamburgerMenu();

// --- Uke-visning (Enkel og Avansert) ---
function renderWeekView() {
  const select = document.getElementById("weekViewSelect");
  const summaryEl = document.getElementById("weekViewSummary");
  const listEl = document.getElementById("weekViewList");
  const btnPrev = document.getElementById("btnPrevWeek");
  const btnNext = document.getElementById("btnNextWeek");
  const subTabs = document.querySelectorAll("#weekViewSubTabs .sub-tab");
  if (!select || !summaryEl || !listEl) return;

  // Oppdater aktiv underfane (Enkel / Avansert)
  subTabs.forEach(btn => {
    btn.classList.toggle("active", btn.dataset.wvMode === weekViewMode);
    if (!btn.dataset.bound) {
      btn.dataset.bound = "1";
      btn.addEventListener("click", () => {
        weekViewMode = btn.dataset.wvMode;
        renderWeekView();
      });
    }
  });

  const calRows = buildCalendarRows(currentYear);
  const weeks = [];
  calRows.forEach(cal => {
    const last = weeks[weeks.length - 1];
    if (last && last.uke === cal.uke) last.days.push(cal);
    else weeks.push({ uke: cal.uke, days: [cal] });
  });

  if (weeks.length === 0) return;

  const todayISO = toISO(new Date());
  if (selectedWeekView === null || !weeks.some(w => w.uke === selectedWeekView)) {
    const match = weeks.find(w => w.days.some(d => d.dato >= todayISO));
    selectedWeekView = match ? match.uke : weeks[0].uke;
  }

  select.innerHTML = weeks.map(w => {
    const first = formatDateNO(w.days[0].dato);
    const last = formatDateNO(w.days[w.days.length - 1].dato);
    return `<option value="${w.uke}" ${w.uke === selectedWeekView ? "selected" : ""}>Uke ${w.uke} (${first} – ${last})</option>`;
  }).join("");

  if (!select.dataset.bound) {
    select.dataset.bound = "1";
    select.addEventListener("change", () => {
      selectedWeekView = Number(select.value);
      renderWeekView();
    });
    btnPrev.addEventListener("click", () => {
      const idx = weeks.findIndex(w => w.uke === selectedWeekView);
      if (idx > 0) { selectedWeekView = weeks[idx - 1].uke; renderWeekView(); }
    });
    btnNext.addEventListener("click", () => {
      const idx = weeks.findIndex(w => w.uke === selectedWeekView);
      if (idx < weeks.length - 1) { selectedWeekView = weeks[idx + 1].uke; renderWeekView(); }
    });
  }

  const week = weeks.find(w => w.uke === selectedWeekView) || weeks[0];
  let count = 0, need = 0, hours = 0;

  listEl.innerHTML = "";

  const ansattOptions = [...ansatte].map(a => a.navn).sort((a, b) => a.localeCompare(b, "nb"));
  const vikarOptions = [...vikarer].map(v => v.navn).sort((a, b) => a.localeCompare(b, "nb"));
  const trashSvg = `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/></svg>`;

  week.days.forEach(cal => {
    const dayEntries = entries.filter(e => e.dato === cal.dato);
    const card = document.createElement("div");
    card.className = "wv-day-card";

    const header = document.createElement("div");
    header.className = "wv-day-header";
    header.innerHTML = `
      <div>
        <span>${cal.dag} ${formatDateNO(cal.dato)}</span>
        ${cal.specialNote ? `<span class="wv-day-note">· ${cal.specialNote}</span>` : ""}
      </div>
      <button class="btn wv-add-btn" title="Legg til fravær">＋ Ny</button>
    `;

header.querySelector(".wv-add-btn").addEventListener("click", () => {
      const isMonday = (cal.dag || "").toLowerCase().startsWith("man");
      const newEntry = {
        id: crypto.randomUUID(), dato: cal.dato,
        ansatt: "", stilling: "", fra: "08:30", til: isMonday ? "13:30" : "13:15",
        trinn: "", aarsak: "", status: "Trenger vikar", vikar: "", timeplan: "", notat: ""
      };
      if (weekViewMode === "simple") {
        // I Enkel-modus: åpne modal uten å lagre eller vise i listen ennå
        openEntryEditModal(null, newEntry);
      } else {
        // I Avansert-modus: legg rett inn i listen for direkteredigering
        entries.push(newEntry);
        saveEntries();
        renderAll();
      }
    });


    card.appendChild(header);

    if (dayEntries.length === 0) {
      const empty = document.createElement("div");
      empty.className = "wv-empty";
      empty.textContent = "Ingen registrert fravær";
      card.appendChild(empty);
    } else {
      dayEntries.forEach(entry => {
        const { net } = calcHours(entry);
        if (entry.ansatt) {
          count++;
          if (entry.status === "Trenger vikar") need++;
          if (net !== null) hours += net;
        }

        // ENKEL VISNING
        if (weekViewMode === "simple") {
          const row = document.createElement("div");
          row.className = "wv-simple-row";
          if (entry.timeplan === "Ja" || entry.timeplan === "Ikke aktuelt" || entry.status === "Trenger ikke vikar") {
            row.classList.add("row-done");
          } else if (entry.status === "Trenger vikar") {
            row.classList.add("row-need");
          } else if (entry.status === "Usikker") {
            row.classList.add("row-unsure");
          }

let badgeText = entry.status || "Ikke satt";
          if (entry.vikar) badgeText = `Vikar: ${entry.vikar}`;
          const timeText = [entry.fra, entry.til].filter(Boolean).join("–");

          row.innerHTML = `
            <div class="wv-simple-left">
              <div class="wv-simple-main">${entry.ansatt || "(Velg ansatt)"}</div>
              ${timeText ? `<div class="wv-simple-time">${timeText}</div>` : ""}
            </div>
            <div class="wv-simple-status">${badgeText}</div>
          `;
          row.addEventListener("click", () => openEntryEditModal(entry.id));
          card.appendChild(row);
          return;
        }

        // AVANSERT VISNING (samme som før)
        const item = document.createElement("div");
        item.className = "wv-entry";
        if (entry.timeplan === "Ja" || entry.timeplan === "Ikke aktuelt" || entry.status === "Trenger ikke vikar") {
          item.classList.add("row-done");
        } else if (entry.status === "Trenger vikar") {
          item.classList.add("row-need");
        } else if (entry.status === "Usikker") {
          item.classList.add("row-unsure");
        }

        item.innerHTML = `
          <div class="wv-entry-top">
            ${buildSelect(ansattOptions, entry.ansatt || "", "ansatt")}
            <button class="btn-icon btn-del" title="Slett denne raden">${trashSvg}</button>
          </div>
          <div class="wv-grid">
            <div class="wv-field">
              <label>Fra kl</label>
              <input type="text" class="wv-fra" value="${entry.fra || ""}" placeholder="08:30" />
            </div>
            <div class="wv-field">
              <label>Til kl</label>
              <input type="text" class="wv-til" value="${entry.til || ""}" placeholder="13:15" />
            </div>
            <div class="wv-field">
              <label>Status</label>
              ${buildSelect(["Trenger vikar", "Funnet vikar", "Trenger ikke vikar", "Usikker"], entry.status || "", "status")}
            </div>
            <div class="wv-field">
              <label>Vikar</label>
              ${buildSelect(vikarOptions, entry.vikar || "", "vikar")}
            </div>
            <div class="wv-field">
              <label>Årsak</label>
              ${buildSelect(ARSAKER, entry.aarsak || "", "aarsak")}
            </div>
<div class="wv-field">
              <label>Trinn</label>
              ${buildSelect(TRINN_VALG, entry.trinn || "", "trinn")}
            </div>
            <div class="wv-field wv-span-2">
              <label>Notat</label>
              <input type="text" class="wv-notat" value="${entry.notat || ""}" placeholder="Notat..." />
            </div>
          </div>
          ${net !== null ? `<div class="wv-hours">Total (60-min): ${fmtNum(net)} t</div>` : ""}
        `;

        item.querySelector('[data-field="ansatt"]').addEventListener("change", (ev) => {
          entry.ansatt = ev.target.value;
          const found = ansatte.find(a => a.navn === entry.ansatt);
          if (found) {
            entry.stilling = found.stilling || entry.stilling;
            entry.trinn = found.trinn || entry.trinn;
          }
          saveEntries(); renderAll();
        });
        item.querySelector('[data-field="status"]').addEventListener("change", (ev) => {
          entry.status = ev.target.value;
          saveEntries(); renderAll();
        });
        item.querySelector('[data-field="vikar"]').addEventListener("change", (ev) => {
          entry.vikar = ev.target.value;
          if (entry.vikar) entry.status = "Funnet vikar";
          else if (entry.status === "Funnet vikar") entry.status = "Trenger vikar";
          saveEntries(); renderAll();
        });
        item.querySelector('[data-field="aarsak"]').addEventListener("change", (ev) => {
          entry.aarsak = ev.target.value;
          saveEntries(); renderAll();
        });
        item.querySelector(".wv-fra").addEventListener("change", (ev) => {
          entry.fra = normalizeTime(ev.target.value);
          saveEntries(); renderAll();
        });
        item.querySelector(".wv-til").addEventListener("change", (ev) => {
          entry.til = normalizeTime(ev.target.value);
          saveEntries(); renderAll();
        });
item.querySelector('[data-field="trinn"]').addEventListener("change", (ev) => {
          entry.trinn = ev.target.value;
          saveEntries();
        });
        item.querySelector(".wv-notat").addEventListener("change", (ev) => {
          entry.notat = ev.target.value;
          saveEntries();
        });
        item.querySelector(".btn-del").addEventListener("click", () => {
          const desc = `${formatDateNO(cal.dato)}${entry.ansatt ? " – " + entry.ansatt : ""}`;
          if (!confirm(`Er du sikker på at du vil slette fraværsraden (${desc})?`)) return;
          entries = entries.filter(x => x.id !== entry.id);
          saveEntries(); renderAll();
        });

        card.appendChild(item);
      });
    }

    listEl.appendChild(card);
  });

  summaryEl.innerHTML = `
    <div>Fravær i uke ${week.uke}: <strong>${count}</strong></div>
    <div>Trenger vikar: <strong class="text-red">${need}</strong></div>
    <div>Total (60-min): <strong>${fmtNum(hours)}</strong> t</div>
  `;
}


// --- Modal for redigering av enkeltfravær ---
function openEntryEditModal(entryId, newEntryDraft = null) {
  const modal = document.getElementById("entryEditModal");
  const isNew = Boolean(newEntryDraft);
  const entry = isNew ? newEntryDraft : entries.find(x => x.id === entryId);
  if (!modal || !entry) return;

  editingEntryId = isNew ? null : entryId;
  pendingNewEntry = isNew ? newEntryDraft : null;

  document.getElementById("entryEditTitle").textContent = isNew
    ? `Nytt fravær – ${formatDateNO(entry.dato)}`
    : `Fravær – ${formatDateNO(entry.dato)}`;

  // Skjul Slett-knappen når det er en helt ny oppføring som ikke er lagret ennå
  const btnDel = document.getElementById("btnDeleteEntryModal");
  if (btnDel) btnDel.style.visibility = isNew ? "hidden" : "visible";

  const ansattSel = document.getElementById("emAnsatt");
  const vikarSel = document.getElementById("emVikar");
  const aarsakSel = document.getElementById("emAarsak");

  const sortedAnsatte = [...ansatte].map(a => a.navn).sort((a, b) => a.localeCompare(b, "nb"));
  const sortedVikarer = [...vikarer].map(v => v.navn).sort((a, b) => a.localeCompare(b, "nb"));

  ansattSel.innerHTML = `<option value=""></option>` + sortedAnsatte.map(n => `<option value="${n}">${n}</option>`).join("");
  vikarSel.innerHTML = `<option value=""></option>` + sortedVikarer.map(n => `<option value="${n}">${n}</option>`).join("");
  aarsakSel.innerHTML = ARSAKER.map(a => `<option value="${a}">${a}</option>`).join("");

const trinnSel = document.getElementById("emTrinn");
  trinnSel.innerHTML = TRINN_VALG.map(t => `<option value="${t}">${t}</option>`).join("");


  ansattSel.value = entry.ansatt || "";
  document.getElementById("emFra").value = entry.fra || "";
  document.getElementById("emTil").value = entry.til || "";
  document.getElementById("emStatus").value = entry.status || "";
  vikarSel.value = entry.vikar || "";
  aarsakSel.value = entry.aarsak || "";
  document.getElementById("emTrinn").value = entry.trinn || "";
  document.getElementById("emNotat").value = entry.notat || "";

  modal.classList.remove("hidden");
}

function initEntryEditModal() {
  const modal = document.getElementById("entryEditModal");
  if (!modal) return;

  const close = () => {
    modal.classList.add("hidden");
    editingEntryId = null;
    pendingNewEntry = null;
  };

  document.getElementById("btnCloseEntryEdit").addEventListener("click", close);
  document.getElementById("btnCancelEntryEdit").addEventListener("click", close);
  modal.addEventListener("click", (ev) => { if (ev.target === modal) close(); });

  document.getElementById("emVikar").addEventListener("change", (ev) => {
    const statusEl = document.getElementById("emStatus");
    if (ev.target.value) statusEl.value = "Funnet vikar";
    else if (statusEl.value === "Funnet vikar") statusEl.value = "Trenger vikar";
  });

  document.getElementById("btnSaveEntryEdit").addEventListener("click", () => {
    const entry = pendingNewEntry || entries.find(x => x.id === editingEntryId);
    if (!entry) return;

    const newAnsatt = document.getElementById("emAnsatt").value;
    entry.ansatt = newAnsatt;
    const found = ansatte.find(a => a.navn === newAnsatt);
    if (found && !entry.stilling) entry.stilling = found.stilling || "";

    entry.fra = normalizeTime(document.getElementById("emFra").value);
    entry.til = normalizeTime(document.getElementById("emTil").value);
    entry.status = document.getElementById("emStatus").value;
    entry.vikar = document.getElementById("emVikar").value;
    entry.aarsak = document.getElementById("emAarsak").value;
    entry.trinn = document.getElementById("emTrinn").value;
    entry.notat = document.getElementById("emNotat").value;

    // Legg først til i entries hvis dette er en ny oppføring
    if (pendingNewEntry) {
      entries.push(pendingNewEntry);
    }

    saveEntries();
    renderAll();
    close();
  });

  document.getElementById("btnDeleteEntryModal").addEventListener("click", () => {
    const entry = entries.find(x => x.id === editingEntryId);
    if (!entry) return;
    const desc = `${formatDateNO(entry.dato)}${entry.ansatt ? " – " + entry.ansatt : ""}`;
    if (!confirm(`Er du sikker på at du vil slette fraværsraden (${desc})?`)) return;
    entries = entries.filter(x => x.id !== entry.id);
    saveEntries();
    renderAll();
    close();
  });
}

initEntryEditModal();