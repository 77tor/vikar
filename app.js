import {
  initBulkAbsenceModal,
  initCalendarFilters,
  initEntryEditModal,
  initHamburgerMenu,
  initPrintModal,
  initVikarTimeModal,
  openEntryEditModal,
  openVikarTimeModal
} from "./js/modals.js";

import {
  ARSAKER,
  TRINN_VALG,
  GRUNN_STILLING_VALG,
  LONNSKODE_VALG,
  isAndreTimerStilling,
  isOvertidStilling,
  buildCalendarRows,
  buildSelect,
  calcHours,
  checkVikarConflict,
  escapeHtml,
  fmtNum,
  formatDateNO,
  normalizeTime,
  showToast,
  toISO
} from "./js/utils.js";

import {
  initExports,
  initImportJson,
  initStorage,
  loadDataFromStorage,
  saveEntriesToStorage,
  saveListsToStorage
} from "./js/storage.js";

import {
  EMPLOYEE_SCHEDULES,
  setActiveSchedules,
  getEmployeeDayPeriods,
  calcEmployeeDayHours,
  getEmployeeDayStartEnd
} from "./js/schedules.js";

// --- Tilstand ---
let currentYear = 2027;
let ansatte = [];
let vikarer = [];
let entries = [];
let selectedVikarTab = null;
let selectedWeekView = null;
let weekViewMode = "simple";
let selectedAnsattTab = "__SUMMARY__";
let calFilterStatus = "";
let calFilterTrinn = "";
let calFilterSearch = "";
let selectedFravaerAarsak = "__ALL__";

const weekOpenOverride = new Map();
const periodeOpenOverride = new Map(); // nøkkel: "vikarNavn-P1" -> true (åpen) / false (lukket)
let pendingFocus = null;

const getState = () => ({ currentYear, ansatte, vikarer, entries });

async function loadData() {
  const data = await loadDataFromStorage(currentYear);
  ansatte = data.ansatte;
  vikarer = data.vikarer;
  entries = data.entries;
  renderAll();
}

let employeeSchedules = loadEmployeeSchedules();
let selectedAnsattSubTab = "info";

function loadEmployeeSchedules() {
  try {
    const saved = localStorage.getItem("employeeSchedules");
    if (saved) {
      const parsed = JSON.parse(saved);
      setActiveSchedules(parsed);
      return parsed;
    }
  } catch (e) {}
  // Dyp kopi av standardverdien slik at originalen ikke overskrives
  const copy = JSON.parse(JSON.stringify(EMPLOYEE_SCHEDULES));
  setActiveSchedules(copy);
  return copy;
}

function saveEmployeeSchedules() {
  localStorage.setItem("employeeSchedules", JSON.stringify(employeeSchedules));
  setActiveSchedules(employeeSchedules);
  // Hvis du vil lagre i Firestore i tillegg, kan du kalle Firestore-lagringsfunksjonen din her
}

document.querySelectorAll("[data-ansatt-sub]").forEach(btn => {
  btn.addEventListener("click", () => {
    selectedAnsattSubTab = btn.dataset.ansattSub;
    document.querySelectorAll("[data-ansatt-sub]").forEach(b =>
      b.classList.toggle("active", b.dataset.ansattSub === selectedAnsattSubTab)
    );
    document.getElementById("ansattSubInfo")?.classList.toggle("hidden", selectedAnsattSubTab !== "info");
    document.getElementById("ansattSubTimeplan")?.classList.toggle("hidden", selectedAnsattSubTab !== "timeplan");
    document.getElementById("ansattSubTrinnplan")?.classList.toggle("hidden", selectedAnsattSubTab !== "trinnplan");
    if (selectedAnsattSubTab === "timeplan") renderAnsattTimeplan();
    if (selectedAnsattSubTab === "trinnplan") renderTrinnPlan();
  });
});


document.getElementById("trinnPlanSelect")?.addEventListener("change", () => renderTrinnPlan());
document.getElementById("trinnPlanDate")?.addEventListener("change", () => renderTrinnPlan());
document.getElementById("btnPrintTrinnplan")?.addEventListener("click", () => printTrinnPlan());

document.getElementById("btnResetSchedules")?.addEventListener("click", () => {
  if (!confirm("Vil du tilbakestille alle timeplaner til standardverdier? Eksisterende fravær blir ikke endret.")) return;
  employeeSchedules = JSON.parse(JSON.stringify(EMPLOYEE_SCHEDULES));
  saveEmployeeSchedules();
  renderAnsattTimeplan();
});

const saveLists = () => saveListsToStorage(ansatte, vikarer);
const saveEntries = () => saveEntriesToStorage(currentYear, entries);

function copyEntryToNextDay(entry) {
  const calRows = buildCalendarRows(currentYear);
  const idx = calRows.findIndex(r => r.dato === entry.dato);
  if (idx === -1 || idx + 1 >= calRows.length) {
    showToast("Fant ingen neste skoledag i året");
    return;
  }
  const nextDay = calRows[idx + 1];
  const isMonday = (nextDay.dag || "").toLowerCase().startsWith("man");
  entries.push({
    ...entry,
    id: crypto.randomUUID(),
    dato: nextDay.dato,
    til: entry.til || (isMonday ? "13:30" : "13:15"),
    timeplan: ""
  });
  saveEntries();
  renderAll();
  showToast(`Kopiert til ${nextDay.dag} ${formatDateNO(nextDay.dato)} ✓`);
}

function updateWeekNeedBadge() {
  const badge = document.getElementById("weekNeedBadge");
  if (!badge) return;

  const calRows = buildCalendarRows(currentYear);
  const todayISO = toISO(new Date());
  const currentDayRow = calRows.find(r => r.dato >= todayISO) || calRows[0];
  if (!currentDayRow) {
    badge.classList.add("hidden");
    return;
  }

  const currentWeekDates = new Set(
    calRows.filter(r => r.uke === currentDayRow.uke).map(r => r.dato)
  );
  const needThisWeek = entries.filter(
    e => currentWeekDates.has(e.dato) && e.ansatt && e.status === "Trenger vikar"
  ).length;

  badge.textContent = needThisWeek;
  badge.classList.toggle("hidden", needThisWeek === 0);
}

function updateTimelisterBadges() {
  // Tell uferdige oppføringer for vikarer
  const vikarPending = entries.filter(e =>
    e.vikar &&
    e.status === "Funnet vikar" &&
    e.timeplan !== "Ja" &&
    e.timeplan !== "Ikke aktuelt"
  ).length;

  // Tell uferdige oppføringer for ansatte (andre timer / overtid / ekstra)
  const ansattPending = entries.filter(e => {
    const aktivKode = e.lonnskode || e.stilling || "";
    const harAndreTimer =
      isAndreTimerStilling(aktivKode) ||
      isOvertidStilling(aktivKode) ||
      (e.andreTimer !== undefined && e.andreTimer !== "" && Number(e.andreTimer) > 0) ||
      e.ansatt === "EKSTRA TIMER";

    return (
      harAndreTimer &&
      e.ansatt &&
      e.timeplan !== "Ja" &&
      e.timeplan !== "Ikke aktuelt"
    );
  }).length;

  const totalPending = vikarPending + ansattPending;

  const setBadge = (id, count) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.textContent = count;
    el.classList.toggle("hidden", count === 0);
  };

  setBadge("subVikarBadge", vikarPending);
  setBadge("subAnsattBadge", ansattPending);
  setBadge("timelisterBadge", totalPending);
}

// --- Rendering ---
function renderAll() {
  document.getElementById("headerYear").textContent = currentYear;
  document.getElementById("sumYear").textContent = currentYear;
  renderKalender();
  renderTodayAbsence(); // <-- Ny linje
  renderWeekView();
  renderOversikt();
  renderFravaer();
  renderAnsatte();
  renderVikarer();
  renderAnsattTimeliste();
  updateWeekNeedBadge();
  updateTimelisterBadges();
}

function syncTimeplanStatus(entry) {
  if (entry.status === "Trenger ikke vikar") {
    entry.timeplan = "Ikke aktuelt";
  } else if (entry.vikar) {
    // Ikke overskriv "Ja" hvis timene allerede er ført i Timeplan
    if (entry.timeplan !== "Ja") {
      entry.timeplan = "Nei";
    }
  } else {
    // Alle andre valg uten vikar gir blank celle
    entry.timeplan = "";
  }
}

function renderKalender() {
  const tbody = document.getElementById("kalenderBody");
  tbody.innerHTML = "";
  const calRows = buildCalendarRows(currentYear);

  let totalCount = 0;
  let needCount = 0;
  let totalHours = 0;
  const todayStr = toISO(new Date());

  const weeks = [];
  calRows.forEach(cal => {
    const last = weeks[weeks.length - 1];
    if (last && last.uke === cal.uke) last.days.push(cal);
    else weeks.push({ uke: cal.uke, days: [cal] });
  });

  const STILLING_VALG = [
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



  const trashSvg = `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/></svg>`;
  const sortedAnsattNavn = [...ansatte.map(a => a.navn).sort((a, b) => a.localeCompare(b, "nb")), "EKSTRA TIMER"];
  const sortedVikarNavn = vikarer.map(v => v.navn).sort((a, b) => a.localeCompare(b, "nb"));
  const sortedAllNavn = [...new Set([...sortedVikarNavn, ...ansatte.map(a => a.navn)])].sort((a, b) => a.localeCompare(b, "nb"));

  weeks.forEach((week, wIdx) => {
    const firstDate = week.days[0].dato;
    const lastDate = week.days[week.days.length - 1].dato;
    const weekKey = `${currentYear}-${wIdx}-${week.uke}`;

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



const isSummerWeek = week.days.every(cal => cal.specialClass === "row-sommer");
    const isPastWeek = lastDate < todayStr;
    const canAutoCollapse = isPastWeek && allDone;
    const isCollapsed = weekOpenOverride.has(weekKey)
      ? !weekOpenOverride.get(weekKey)
      : canAutoCollapse;

    // Tell hvor mange kolonner som er synlige (trekk fra 1 for kolonnen med ukenummer)
    const visibleColCount = document.querySelectorAll("#kalenderTable thead th").length;
    const hiddenColCount = (typeof loadHiddenCols === "function" ? loadHiddenCols() : []).length;
    const dynamicColspan = Math.max(1, visibleColCount - hiddenColCount - 1);

    if (isCollapsed) {
      const cTr = document.createElement("tr");
      cTr.className = "week-collapsed-bar" + (isSummerWeek ? " week-sommer" : "");
      cTr.title = "Klikk for å utvide uken";
      const labelText = isSummerWeek
        ? `<span style="font-weight:700;">${escapeHtml(week.days[0].specialNote || `Sommerferie uke ${week.uke}`)}</span>`
        : `${weekEntriesCount} oppdrag · ${fmtNum(weekHours)} t · <span style="font-weight:400;">Ferdig ✓ (klikk for å åpne)</span>`;

      cTr.innerHTML = `
        <td class="center">${week.uke}</td>
        <td colspan="${dynamicColspan}">
          <span class="week-toggle-icon">▸</span>
          Uke ${week.uke} (${formatDateNO(firstDate)} – ${formatDateNO(lastDate)})
          · ${labelText}
        </td>
      `;
      cTr.addEventListener("click", () => {
        weekOpenOverride.set(weekKey, true);
        renderKalender();
      });
      tbody.appendChild(cTr);
      return;
    }



    if (canAutoCollapse) {
      const hTr = document.createElement("tr");
      hTr.className = "week-collapsed-bar";
      hTr.title = "Klikk for å minimere uken igjen";
      hTr.innerHTML = `
        <td class="center">${week.uke}</td>
        <td colspan="${dynamicColspan}">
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

    let isFirstRowOfWeek = true;

    week.days.forEach(cal => {
      const dayEntries = entries.filter(e => e.dato === cal.dato);
      const hasFilter = Boolean(calFilterStatus || calFilterTrinn || calFilterSearch);
      const filteredEntries = hasFilter
        ? dayEntries.filter(e => {
            if (calFilterStatus && e.status !== calFilterStatus) return false;
            if (calFilterTrinn && e.trinn !== calFilterTrinn) return false;
            if (calFilterSearch) {
              const hay = `${e.ansatt || ""} ${e.vikar || ""} ${e.notat || ""} ${e.aarsak || ""}`.toLowerCase();
              if (!hay.includes(calFilterSearch)) return false;
            }
            return true;
          })
        : dayEntries;

      if (hasFilter && filteredEntries.length === 0) return;
      const list = filteredEntries.length > 0 ? filteredEntries : [{ id: null, dato: cal.dato, isEmpty: true }];

list.forEach((entry, eIdx) => {
        const { raw, net } = calcHours(entry);
        const tr = document.createElement("tr");
        tr.dataset.dato = cal.dato;
        tr.dataset.eidx = eIdx;

        tr.classList.add(eIdx === 0 ? "day-start" : "same-day-sub");

        const isToday = cal.dato === todayStr; // <-- Ny linje
        if (isToday) tr.classList.add("is-today"); // <-- Ny linje

        const isMonday = (cal.dag || "").toLowerCase().startsWith("man");
        const defaultFra = "08:30";
        const defaultTil = isMonday ? "13:30" : "13:15";

        if (entry.timeplan === "Ja" || entry.timeplan === "Ikke aktuelt" || entry.status === "Trenger ikke vikar") {
          tr.classList.add("row-done");
        } else if (entry.status === "Trenger vikar") {
          tr.classList.add("row-need");
        } else if (entry.status === "Usikker") {
          tr.classList.add("row-unsure");
        } else if (cal.specialClass) {
          tr.classList.add(cal.specialClass);
        }

        if (isFirstRowOfWeek && wIdx > 0 && !canAutoCollapse) tr.classList.add("week-start");
        isFirstRowOfWeek = false;
        if (cal.uke % 2 === 0) tr.classList.add("week-alt");

        const aktivKode = entry.lonnskode || entry.stilling || "";
        const isAndreKategori = isAndreTimerStilling(aktivKode);
        const isOvertid = isOvertidStilling(aktivKode);

// Sjekk om vikaren er dobbeltbooket på samme dag/tidspunkt
        const vikarConflict = entry.vikar
          ? checkVikarConflict(entries, entry)
          : null;
        const vikarConflictTooltip = vikarConflict
          ? `Vikaren er satt opp flere steder på samme tidspunkt (${vikarConflict.fra || "?"}–${vikarConflict.til || "?"}${vikarConflict.ansatt ? " for " + vikarConflict.ansatt : ""}).`
          : "";

        // For Fagarbeider, Lærer - IKKE undervisning og Skoleadmin:
        // Alle timer (raw) vises i "Andre timer", og "Total (60-min)" holdes blank/0
        const displayTotal = isAndreKategori ? "" : (entry.vikarTimer ?? "");
        const displayTotalPlaceholder = isAndreKategori ? "0,00" : fmtNum(net);
        const displayAndre =
          entry.andreTimer !== undefined && entry.andreTimer !== ""
            ? entry.andreTimer
            : (isAndreKategori && raw !== null ? raw.toFixed(2) : "");

        // Rød farge og forklaringsboble på overtid
        const overtidStyle = isOvertid
          ? 'style="color:#b42318; font-weight:700; border-color:#f04438; background:#fef3f2;"'
          : "";
        const overtidTooltip = isOvertid
          ? `Overtid registrert (${aktivKode}) – husk riktig lønnskode i lønnssystemet!`
          : "La stå tomt for automatisk utregning, eller skriv inn vikartimer for å overstyre";

        // Skrivebeskyttet visning av "Lagt inn i Timeplan"
        const tpVal = entry.timeplan || "";
        const tpStyle = tpVal === "Ja"
          ? "color:#1a7f37; font-weight:600;"
          : tpVal === "Nei"
            ? "color:#b42318; font-weight:600;"
            : tpVal === "Ikke aktuelt"
              ? "color:#667085;"
              : "";
        const tpHtml = `<span style="${tpStyle}" title="Endres inne på Timeliste vikarer / Timeliste ansatte">${escapeHtml(tpVal)}</span>`;

        tr.innerHTML = `
          <td class="center row-actions" style="white-space:nowrap">
            <button class="btn-icon btn-dup" title="Legg til ny rad på samme dag">＋</button>
            ${!entry.isEmpty ? `<button class="btn-icon btn-del" title="Slett denne raden">${trashSvg}</button>` : ""}
          </td>
          <td class="center col-repeat">${cal.uke}</td>
          <td class="center col-repeat" style="white-space:nowrap">${formatDateNO(cal.dato)}</td>
          <td class="center col-repeat">${escapeHtml(cal.dag)}</td>
          <td>${buildSelect(sortedAnsattNavn, entry.ansatt || "", "ansatt")}</td>
          <td>${buildSelect(GRUNN_STILLING_VALG, entry.stilling || "", "stilling")}</td>
          <td class="center"><input type="text" class="f-fra" value="${escapeHtml(entry.fra || "")}" placeholder="${defaultFra}" /></td>
          <td class="center"><input type="text" class="f-til" value="${escapeHtml(entry.til || "")}" placeholder="${defaultTil}" /></td>
          <td class="center">${buildSelect(TRINN_VALG, entry.trinn || "", "trinn")}</td>
          <td>${buildSelect(ARSAKER, entry.aarsak || "", "aarsak")}</td>
          <td>${buildSelect(["Trenger vikar", "Funnet vikar", "Trenger ikke vikar", "Usikker"], entry.status || "", "status")}</td>
          <td class="${vikarConflict ? "vikar-conflict-cell" : ""}" title="${escapeHtml(vikarConflictTooltip)}">${buildSelect(entry.ansatt === "EKSTRA TIMER" ? sortedAllNavn : sortedVikarNavn, entry.vikar || "", "vikar")}</td>
          <td>${buildSelect(LONNSKODE_VALG, entry.lonnskode || "", "lonnskode")}</td>
          <td class="num">${fmtNum(raw)}</td>
          <td class="num">
            <input type="text" class="f-vikartimer ${!isAndreKategori && calcHours(entry).isOverride ? "is-override" : ""}"
              ${overtidStyle}
              value="${escapeHtml(displayTotal)}"
              placeholder="${displayTotalPlaceholder}"
              title="${escapeHtml(overtidTooltip)}"
              ${isAndreKategori ? "disabled" : ""} />
          </td>
          <td class="num">
            <input type="text" class="f-andretimer"
              value="${escapeHtml(displayAndre)}"
              placeholder="0,00"
              title="Timer uten undervisning (ekstra arbeidstid for lærere, fagarbeider eller skoleadmin)" />
          </td>
          <td class="center">${tpHtml}</td>
          <td><input type="text" class="f-notat" value="${escapeHtml(entry.notat || cal.specialNote || "")}" /></td>
        `;

// 👇 LEGG DENNE INN HER:
        if (entry && entry.timeplan === "Ja") {
          tr.classList.add("row-locked");
          tr.querySelectorAll("input, select, button.btn-del").forEach(el => {
            el.disabled = true;
            el.title = "Låst (ført i Timeplan). Sett 'Lagt inn i Timeplan' til 'Nei' i timelisten for å redigere.";
          });
        }

        const ensureEntry = () => {
          if (entry.isEmpty) {
            const newE = {
              id: crypto.randomUUID(), dato: cal.dato,
              ansatt: "", stilling: "", fra: "", til: "", trinn: "",
              aarsak: "", status: "Usikker", vikar: "", lonnskode: "", andreTimer: "", timeplan: "", notat: ""
            };
            entries.push(newE);
            return newE;
          }
          return entry;
        };

        tr.querySelector('[data-field="ansatt"]').addEventListener("change", (ev) => {
          const e = ensureEntry();
          e.ansatt = ev.target.value;

          if (e.ansatt === "EKSTRA TIMER") {
            e.stilling = "";
            e.trinn = "";
            e.status = "Trenger ikke vikar";
            syncTimeplanStatus(e);
          } else {
            const found = ansatte.find(a => a.navn === e.ansatt);
            if (found) {
              e.stilling = found.stilling || e.stilling;
              e.trinn = found.trinn || e.trinn;
              if (!e.lonnskode && e.stilling) e.lonnskode = e.stilling;
            }
            // Fyll ut Fra kl, Til kl og vikartimer automatisk fra timeplanen (låses fast, ingen tilbakevirkende kraft)
            if (e.ansatt && e.dato) {
              const { fra, til } = getEmployeeDayStartEnd(e.ansatt, e.dato);
              if (!e.fra && fra) e.fra = fra;
              if (!e.til && til) e.til = til;
              if (!e.vikarTimer) {
                e.vikarTimer = calcEmployeeDayHours(e.ansatt, e.dato).toFixed(2);
              }
            }
          }
          saveEntries(); renderAll();
        });

        ["stilling", "lonnskode", "aarsak", "status"].forEach(f => {
          tr.querySelector(`[data-field="${f}"]`).addEventListener("change", (ev) => {
            const e = ensureEntry();
            e[f] = ev.target.value;

            if (f === "stilling" && !e.lonnskode) {
              e.lonnskode = e.stilling;
            }

            if (f === "lonnskode" || f === "stilling") {
              const kode = e.lonnskode || e.stilling || "";
              const { raw } = calcHours(e);
              if (isAndreTimerStilling(kode)) {
                if (raw !== null) e.andreTimer = raw.toFixed(2);
                e.vikarTimer = "";
              } else {
                e.andreTimer = "";
              }
            }

            if (f === "aarsak" && (e.aarsak || "").toLowerCase() === "perm uten lønn") {
              const trekkTekst = e.ansatt
                ? `Husk trekk i lønn ${e.ansatt}`
                : "Husk trekk i lønn";
              if (!e.notat || !e.notat.includes("Husk trekk i lønn")) {
                e.notat = e.notat ? `${e.notat} · ${trekkTekst}` : trekkTekst;
              }
            }

            if (f === "status") {
              syncTimeplanStatus(e);
            }

            saveEntries(); renderAll();
          });
        });

        tr.querySelector('[data-field="vikar"]').addEventListener("change", (ev) => {
          const e = ensureEntry();
          const newVikar = ev.target.value;
          const conflict = newVikar ? checkVikarConflict(entries, { ...e, vikar: newVikar }) : null;
          if (conflict) {
            const ok = confirm(
              `Konflikt! ${newVikar} er allerede satt opp samme dag (${conflict.fra || "?"}–${conflict.til || "?"}${conflict.ansatt ? " for " + conflict.ansatt : ""}).\n\nVil du bruke denne vikaren likevel?`
            );
            if (!ok) {
              ev.target.value = e.vikar || "";
              return;
            }
          }
          e.vikar = newVikar;
          if (e.vikar) {
            e.status = "Funnet vikar";
            if (!e.lonnskode && e.stilling) e.lonnskode = e.stilling;
          } else if (e.status === "Funnet vikar") {
            e.status = "Trenger vikar";
          }
          syncTimeplanStatus(e);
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

        const handleTimeEnter = (ev, field) => {
          if (ev.key !== "Enter") return;
          ev.preventDefault();
          const e = ensureEntry();
          const val = ev.target.value.trim();
          e[field] = val ? normalizeTime(val) : (field === "fra" ? defaultFra : defaultTil);
          if (!e.fra) e.fra = defaultFra;
          if (!e.til) e.til = defaultTil;
          saveEntries(); renderAll();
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

        tr.querySelector(".f-vikartimer").addEventListener("change", (ev) => {
          const e = ensureEntry();
          e.vikarTimer = ev.target.value.trim().replace(",", ".");
          saveEntries(); renderAll();
        });
        tr.querySelector(".f-vikartimer").addEventListener("click", () => {
          const e = ensureEntry();
          openVikarTimeModal(cal.dato, (val) => {
            e.vikarTimer = val;
            saveEntries();
            renderAll();
          }, e.ansatt);
        });

        tr.querySelector(".f-andretimer").addEventListener("change", (ev) => {
          const e = ensureEntry();
          e.andreTimer = ev.target.value.trim().replace(",", ".");
          saveEntries();
          renderAll();
        });

        tr.querySelector(".btn-dup").addEventListener("click", () => {
          entries.push({
            id: crypto.randomUUID(), dato: cal.dato,
            ansatt: "", stilling: "", fra: "", til: "", trinn: "",
            aarsak: "", status: "Usikker", vikar: "", lonnskode: "", andreTimer: "", timeplan: "", notat: ""
          });
          saveEntries(); renderAll();
        });

        tr.querySelector(".btn-del")?.addEventListener("click", () => {
          const desc = `${formatDateNO(cal.dato)}${entry.ansatt ? " – " + entry.ansatt : ""}`;
          if (!confirm(`Er du sikker på at du vil slette fraværsraden (${desc})?`)) return;
          entries = entries.filter(x => x.id !== entry.id);
          saveEntries(); renderAll();
        });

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

  if (pendingFocus) {
    const { dato, eIdx, fieldIndex } = pendingFocus;
    pendingFocus = null;
    const targetTr = tbody.querySelector(`tr[data-dato="${dato}"][data-eidx="${eIdx}"]`);
    if (targetTr) {
      targetTr.querySelectorAll("select, input")[fieldIndex]?.focus();
    }
  }

  updateWeekNeedBadge();
}

function renderWeekView() {
  const select = document.getElementById("weekViewSelect");
  const summaryEl = document.getElementById("weekViewSummary");
  const listEl = document.getElementById("weekViewList");
  const btnPrev = document.getElementById("btnPrevWeek");
  const btnNext = document.getElementById("btnNextWeek");
  const subTabs = document.querySelectorAll("#weekViewSubTabs .sub-tab");
  if (!select || !summaryEl || !listEl) return;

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

  const getWeeksForYear = (year) => {
    const calRows = buildCalendarRows(year);
    const arr = [];
    calRows.forEach(cal => {
      const last = arr[arr.length - 1];
      if (last && last.uke === cal.uke) last.days.push(cal);
      else arr.push({ uke: cal.uke, days: [cal] });
    });
    return arr;
  };

  const weeks = getWeeksForYear(currentYear);
  if (weeks.length === 0) return;

  // Håndter bakover-hopp fra uke 1 i nytt år til siste uke i forrige år
  if (selectedWeekView === "__LAST__") {
    selectedWeekView = weeks[weeks.length - 1].uke;
  }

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
      const currentWeeks = getWeeksForYear(currentYear);
      const idx = currentWeeks.findIndex(w => w.uke === selectedWeekView);
      if (idx > 0) {
        selectedWeekView = currentWeeks[idx - 1].uke;
        renderWeekView();
      } else {
        // Stopp på første uke i 2026
        if (currentYear <= 2026) return;

        currentYear--;
        selectedWeekView = "__LAST__";
        const yearSel = document.getElementById("yearSelect");
        if (yearSel) {
          yearSel.value = currentYear;
          yearSel.dispatchEvent(new Event("change"));
        } else {
          renderAll();
        }
      }
    });

    btnNext.addEventListener("click", () => {
      const currentWeeks = getWeeksForYear(currentYear);
      const idx = currentWeeks.findIndex(w => w.uke === selectedWeekView);
      if (idx < currentWeeks.length - 1) {
        selectedWeekView = currentWeeks[idx + 1].uke;
        renderWeekView();
      } else {
        currentYear++;
        selectedWeekView = 1;
        const yearSel = document.getElementById("yearSelect");
        if (yearSel) {
          yearSel.value = currentYear;
          yearSel.dispatchEvent(new Event("change"));
        } else {
          renderAll();
        }
      }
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
    if (cal.dato === todayISO) card.classList.add("is-today");

    const header = document.createElement("div");
    header.className = "wv-day-header";
    header.innerHTML = `
      <div>
        <span>${escapeHtml(cal.dag)} ${formatDateNO(cal.dato)}</span>
        ${cal.dato === todayISO ? `<span class="today-pill">I dag</span>` : ""}
        ${cal.specialNote ? `<span class="wv-day-note">· ${escapeHtml(cal.specialNote)}</span>` : ""}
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
        openEntryEditModal(getState, null, newEntry);
      } else {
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
              <div class="wv-simple-main">${escapeHtml(entry.ansatt || "(Velg ansatt)")}</div>
              ${timeText ? `<div class="wv-simple-time">${escapeHtml(timeText)}</div>` : ""}
            </div>
            <div class="wv-simple-status">${escapeHtml(badgeText)}</div>
          `;
          row.addEventListener("click", () => openEntryEditModal(getState, entry.id));
          card.appendChild(row);
          return;
        }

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
            <button class="btn-icon btn-copy-next" title="Kopier til neste skoledag">+1 dag</button>
          </div>
          <div class="wv-grid">
            <div class="wv-field">
              <label>Fra kl</label>
              <input type="text" class="wv-fra" value="${escapeHtml(entry.fra || "")}" placeholder="08:30" />
            </div>
            <div class="wv-field">
              <label>Til kl</label>
              <input type="text" class="wv-til" value="${escapeHtml(entry.til || "")}" placeholder="13:15" />
            </div>
<div class="wv-field">
              <label>Overstyr vikartimer</label>
              <input type="text" class="wv-vikartimer" value="${escapeHtml(entry.vikarTimer ?? "")}" placeholder="Auto" />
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
              <input type="text" class="wv-notat" value="${escapeHtml(entry.notat || "")}" placeholder="Notat..." />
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
          if (entry.ansatt && entry.dato) {
            const { fra, til } = getEmployeeDayStartEnd(entry.ansatt, entry.dato);
            if (!entry.fra && fra) entry.fra = fra;
            if (!entry.til && til) entry.til = til;
            if (!entry.vikarTimer) {
              entry.vikarTimer = calcEmployeeDayHours(entry.ansatt, entry.dato).toFixed(2);
            }
          }
          saveEntries(); renderAll();
        });
        item.querySelector('[data-field="status"]').addEventListener("change", (ev) => {
          entry.status = ev.target.value;
          saveEntries(); renderAll();
        });
        item.querySelector('[data-field="vikar"]').addEventListener("change", (ev) => {
          const newVikar = ev.target.value;
          const conflict = newVikar ? checkVikarConflict(entries, { ...entry, vikar: newVikar }) : null;
          if (conflict) {
            const ok = confirm(
              `Konflikt! ${newVikar} er allerede satt opp samme dag (${conflict.fra || "?"}–${conflict.til || "?"}${conflict.ansatt ? " for " + conflict.ansatt : ""}).\n\nVil du bruke denne vikaren likevel?`
            );
            if (!ok) {
              ev.target.value = entry.vikar || "";
              return;
            }
          }
          entry.vikar = newVikar;
          if (entry.vikar) entry.status = "Funnet vikar";
          else if (entry.status === "Funnet vikar") entry.status = "Trenger vikar";
          saveEntries(); renderAll();
        });
item.querySelector('[data-field="aarsak"]').addEventListener("change", (ev) => {
  entry.aarsak = ev.target.value;
  if ((entry.aarsak || "").toLowerCase() === "perm uten lønn") {
    const trekkTekst = entry.ansatt
      ? `Husk trekk i lønn ${entry.ansatt}`
      : "Husk trekk i lønn";
    if (!entry.notat || !entry.notat.includes("Husk trekk i lønn")) {
      entry.notat = entry.notat
        ? `${entry.notat} · ${trekkTekst}`
        : trekkTekst;
    }
  }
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
item.querySelector(".wv-vikartimer").addEventListener("change", (ev) => {
          entry.vikarTimer = ev.target.value.trim().replace(",", ".");
          saveEntries(); renderAll();
        });
item.querySelector(".wv-vikartimer").addEventListener("click", () => {
          openVikarTimeModal(cal.dato, (val) => {
            entry.vikarTimer = val;
            saveEntries();
            renderAll();
          }, entry.ansatt);
        });

        item.querySelector(".btn-del").addEventListener("click", () => {
          const desc = `${formatDateNO(cal.dato)}${entry.ansatt ? " – " + entry.ansatt : ""}`;
          if (!confirm(`Er du sikker på at du vil slette fraværsraden (${desc})?`)) return;
          entries = entries.filter(x => x.id !== entry.id);
          saveEntries(); renderAll();
        });
        item.querySelector(".btn-copy-next").addEventListener("click", () => copyEntryToNextDay(entry));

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

function renderOversikt() {
  const vikarTabsEl = document.getElementById("vikarTabs");
  vikarTabsEl.innerHTML = "";

  if (!selectedVikarTab || (selectedVikarTab !== "__ALL__" && selectedVikarTab !== "__PENDING__" && !vikarer.some(v => v.navn === selectedVikarTab))) {
    selectedVikarTab = vikarer.length > 0 ? vikarer[0].navn : "__ALL__";
  }

  const sortedVikarer = [...vikarer].sort((a, b) => (a.navn || "").localeCompare(b.navn || "", "nb"));
  sortedVikarer.forEach(v => {
    const pendingCount = entries.filter(
      e => e.vikar === v.navn && e.timeplan !== "Ja" && e.timeplan !== "Ikke aktuelt"
    ).length;

    const btn = document.createElement("button");
    btn.className = "sub-tab" + (selectedVikarTab === v.navn ? " active" : "");
    btn.innerHTML = `${escapeHtml(v.navn)}${pendingCount > 0 ? `<span class="sub-tab-badge" title="Ikke ført i Timeplan">${pendingCount}</span>` : ""}`;
    btn.addEventListener("click", () => {
      selectedVikarTab = v.navn;
      renderOversikt();
    });
    vikarTabsEl.appendChild(btn);
  });

  const allBtn = document.createElement("button");
  allBtn.className = "sub-tab" + (selectedVikarTab === "__ALL__" ? " active" : "");
  allBtn.textContent = "Alle vikarer";
  allBtn.addEventListener("click", () => {
    selectedVikarTab = "__ALL__";
    renderOversikt();
  });
  vikarTabsEl.appendChild(allBtn);

  const pendingBtn = document.createElement("button");
  pendingBtn.className = "sub-tab" + (selectedVikarTab === "__PENDING__" ? " active" : "");
  pendingBtn.textContent = "Alle vikarer med timer";
  pendingBtn.addEventListener("click", () => {
    selectedVikarTab = "__PENDING__";
    renderOversikt();
  });
  vikarTabsEl.appendChild(pendingBtn);

  const container = document.getElementById("oversiktVikarerContainer");
  container.innerHTML = "";

  const totalVikarPending = entries.filter(
    e => e.vikar && vikarer.some(v => v.navn === e.vikar) && e.timeplan !== "Ja" && e.timeplan !== "Ikke aktuelt"
  ).length;
  const vikarBadge = document.getElementById("vikarPendingBadge");
  if (vikarBadge) {
    vikarBadge.textContent = totalVikarPending;
    vikarBadge.classList.toggle("hidden", totalVikarPending === 0);
  }

  const vikarerToShow = selectedVikarTab === "__ALL__"
    ? sortedVikarer
    : selectedVikarTab === "__PENDING__"
      ? sortedVikarer.filter(v =>
          entries.some(e => e.vikar === v.navn && e.timeplan !== "Ja" && e.timeplan !== "Ikke aktuelt")
        )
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
          <h3>${escapeHtml(v.navn)}</h3>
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
        <h3>${escapeHtml(v.navn)}</h3>
        <span class="vikar-card-meta">
          ${allList.length} oppdrag · Total: ${fmtNum(totalHours)} t
          ${pendingCount > 0 ? `· <span class="text-red">${pendingCount} ikke ført i Timeplan</span>` : `· <span style="color:#1a7f37">Alt ført i Timeplan ✓</span>`}
        </span>
      </div>
      <div class="table-wrap" style="border:none;border-radius:0;">
        <table>
          <thead>
            <tr>
              <th style="width: 34px;"></th>
              <th>Dato</th>
              <th>Fra kl</th>
              <th>Til kl</th>
              <th>Lønnskode</th>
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
      const kode = entry.lonnskode || entry.stilling || "";
      const isOvertid = isOvertidStilling(kode);
      const kodeHtml = isOvertid
        ? `<span style="color:#b42318; font-weight:700;">${escapeHtml(kode)}</span>`
        : escapeHtml(kode);

      const isLocked = entry.timeplan === "Ja";

      const tr = document.createElement("tr");
      if (isNewAfterBatch) tr.className = "row-new-pending";
      else if (entry.timeplan === "Ja" || entry.timeplan === "Ikke aktuelt") tr.className = "row-done";

      const editBtnHtml = isLocked
        ? `<span title="Låst fordi den er ført i Timeplan. Sett 'Lagt inn i Timeplan' til Nei for å redigere." style="opacity:0.45; cursor:not-allowed;">🔒</span>`
        : `<button type="button" class="btn-icon btn-edit-tl" title="Rediger timer / oppdrag">✎</button>`;

      const periodeCell = entry.batch
        ? `P${entry.batch}`
        : `<button class="btn-sum-here" title="Summer alle usummerte rader opp til og med ${formatDateNO(entry.dato)} som P${maxBatch + 1}">Σ Hit</button>`;

      tr.innerHTML = `
        <td class="center">${editBtnHtml}</td>
        <td class="center" style="white-space:nowrap">
          ${formatDateNO(entry.dato)}${isNewAfterBatch ? '<span class="badge-new">Ny</span>' : ""}
        </td>
        <td class="center">${escapeHtml(entry.fra || "")}</td>
        <td class="center">${escapeHtml(entry.til || "")}</td>
        <td>${kodeHtml}</td>
        <td class="num"><strong>${fmtNum(net)}</strong></td>
        <td>${escapeHtml(entry.ansatt || "")}</td>
        <td>${escapeHtml([entry.stilling, entry.trinn].filter(Boolean).join(" / "))}</td>
        <td>${escapeHtml(entry.aarsak || "")}</td>
        <td>${escapeHtml(entry.notat || "")}</td>
        <td>${buildSelect(["Ja", "Nei", "Ikke aktuelt"], entry.timeplan || "", "timeplan")}</td>
        <td class="center">${periodeCell}</td>
      `;

      const editBtn = tr.querySelector(".btn-edit-tl");
      if (editBtn) {
        editBtn.addEventListener("click", () => {
          if (typeof openEntryEditModal === "function") {
            openEntryEditModal(getState, entry.id);
          }
        });
      }

      tr.querySelector('[data-field="timeplan"]').addEventListener("change", (ev) => {
        entry.timeplan = ev.target.value;
        saveEntries(); renderAll();
      });

      tr.querySelector(".btn-sum-here")?.addEventListener("click", () => {
        const cutoffIdx = unbatched.indexOf(entry);
        if (cutoffIdx === -1) return;
        const nextBatchNum = maxBatch + 1;
        unbatched.slice(0, cutoffIdx + 1).forEach(e => { e.batch = nextBatchNum; });
        saveEntries(); renderAll();
      });

      tbody.appendChild(tr);
    };

    batchNums.forEach(bNum => {
      const bList = allList
        .filter(e => e.batch === bNum)
        .sort((a, b) => a.dato.localeCompare(b.dato) || (a.fra || "").localeCompare(b.fra || ""));

      const periodeKey = `${v.navn}-P${bNum}`;
      const allInTimeplan = bList.every(e => e.timeplan === "Ja" || e.timeplan === "Ikke aktuelt");

      // Automatisk minimert når alle er satt til "Ja" (med mindre du manuelt har klikket den åpen)
      const isCollapsed = periodeOpenOverride.has(periodeKey)
        ? !periodeOpenOverride.get(periodeKey)
        : allInTimeplan;

      let bHours = 0;
      bList.forEach(entry => {
        bHours += (calcHours(entry).net || 0);
        if (!isCollapsed) appendEntryRow(entry, false);
      });

      const subTr = document.createElement("tr");
      subTr.className = allInTimeplan ? "row-subtotal row-subtotal-done" : "row-subtotal";
      subTr.style.cursor = "pointer";
      subTr.title = isCollapsed ? "Klikk for å vise oppdragene" : "Klikk for å minimere oppdragene";
      subTr.innerHTML = `
        <td colspan="5">
          <span class="week-toggle-icon">${isCollapsed ? "▸" : "▾"}</span>
          Del-sum P${bNum} (${formatDateNO(bList[0].dato)} – ${formatDateNO(bList[bList.length - 1].dato)}, ${bList.length} oppdrag)
        </td>
        <td class="num">${fmtNum(bHours)}</td>
        <td colspan="4" style="font-weight:400; font-size:12px;">
          ${allInTimeplan
            ? "✓ Alle lagt inn i Timeplan (klikk for å se detaljer)"
            : "Låst summering (nye oppføringer med eldre dato legges under denne)"}
        </td>
        <td colspan="2" style="text-align:right; white-space:nowrap;">
          ${!allInTimeplan
            ? `<button class="btn-sum btn-mark-ja" title="Sett alle oppdrag i P${bNum} til Ja i Timeplan">✓ Sett alle til Ja</button>`
            : ""}
          <button class="btn-icon btn-unlock-batch" title="Løs opp denne del-summen">✕</button>
        </td>
      `;

      subTr.addEventListener("click", (ev) => {
        if (ev.target.closest("button")) return;
        periodeOpenOverride.set(periodeKey, isCollapsed);
        renderAll();
      });

      subTr.querySelector(".btn-mark-ja")?.addEventListener("click", () => {
        bList.forEach(e => { e.timeplan = "Ja"; });
        periodeOpenOverride.delete(periodeKey);
        saveEntries(); renderAll();
      });

      subTr.querySelector(".btn-unlock-batch").addEventListener("click", () => {
        if (!confirm(`Vil du løse opp del-sum P${bNum} for ${v.navn}? (Timene blir ikke slettet.)`)) return;
        bList.forEach(e => { e.batch = null; });
        periodeOpenOverride.delete(periodeKey);
        saveEntries(); renderAll();
      });

      tbody.appendChild(subTr);
    });

    if (unbatched.length > 0) {
      const lastBatchNum = batchNums.length > 0 ? batchNums[batchNums.length - 1] : null;
      const lastBatchDates = lastBatchNum
        ? allList.filter(e => e.batch === lastBatchNum).map(e => e.dato).sort()
        : [];
      const lastBatchMaxDate = lastBatchDates.length > 0
        ? lastBatchDates[lastBatchDates.length - 1]
        : null;

      const unbatchedHours = unbatched.reduce((s, e) => s + (calcHours(e).net || 0), 0);
      unbatched.forEach(entry => {
        const isEtterregistrert = Boolean(lastBatchMaxDate && entry.dato <= lastBatchMaxDate);
        appendEntryRow(entry, isEtterregistrert);
      });

      const actionTr = document.createElement("tr");
      actionTr.style.background = "#f8f9fb";
      actionTr.innerHTML = `
        <td colspan="5" style="font-weight:600; color:#57606a;">
          ${batchNums.length > 0 ? "Nye / etterregistrerte oppdrag:" : "Ikke summert ennå:"} ${unbatched.length} oppdrag
        </td>
        <td class="num" style="font-weight:700;">${fmtNum(unbatchedHours)}</td>
        <td colspan="6" style="text-align:right; padding-right:8px;">
          <button class="btn-sum btn-close-batch">Σ Summer nye som P${maxBatch + 1}</button>
        </td>
      `;
      actionTr.querySelector(".btn-close-batch").addEventListener("click", () => {
        unbatched.forEach(e => { e.batch = maxBatch + 1; });
        saveEntries(); renderAll();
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

  if (selectedAnsattTab !== "__SUMMARY__" && !ansatte.some(a => a.navn === selectedAnsattTab)) {
    selectedAnsattTab = "__SUMMARY__";
  }

  const sumBtn = document.createElement("button");
  sumBtn.className = "sub-tab" + (selectedAnsattTab === "__SUMMARY__" ? " active" : "");
  sumBtn.textContent = "📊 Oppsummering";
  sumBtn.addEventListener("click", () => {
    selectedAnsattTab = "__SUMMARY__";
    renderFravaer();
  });
  tabsEl.appendChild(sumBtn);

  sortedAnsatte.forEach(a => {
    const count = entries.filter(e => e.ansatt === a.navn).length;
    const btn = document.createElement("button");
    btn.className = "sub-tab" + (selectedAnsattTab === a.navn ? " active" : "");
    btn.innerHTML = `${escapeHtml(a.navn)}${count > 0 ? `<span class="sub-tab-badge" style="background:#1f4e78;">${count}</span>` : ""}`;
    btn.addEventListener("click", () => {
      selectedAnsattTab = a.navn;
      renderFravaer();
    });
    tabsEl.appendChild(btn);
  });

  if (selectedAnsattTab === "__SUMMARY__") {
    // Sjekk at valgt årsak fortsatt finnes
    if (selectedFravaerAarsak !== "__ALL__" && !ARSAKER.includes(selectedFravaerAarsak)) {
      selectedFravaerAarsak = "__ALL__";
    }

    // Bygg årsaks-faner
    const aarsakTabsEl = document.createElement("div");
    aarsakTabsEl.className = "sub-tabs";
    aarsakTabsEl.style.margin = "8px 0 14px 0";

    const totalAllCount = entries.filter(e => e.ansatt && e.ansatt !== "EKSTRA TIMER").length;
    const allAarsakBtn = document.createElement("button");
    allAarsakBtn.className = "sub-tab" + (selectedFravaerAarsak === "__ALL__" ? " active" : "");
    allAarsakBtn.innerHTML = `Alle årsaker${totalAllCount > 0 ? `<span class="sub-tab-badge" style="background:#1f4e78;">${totalAllCount}</span>` : ""}`;
    allAarsakBtn.addEventListener("click", () => {
      selectedAnsattTab = "__SUMMARY__";
      selectedFravaerAarsak = "__ALL__";
      renderFravaer();
    });
    aarsakTabsEl.appendChild(allAarsakBtn);

    ARSAKER.forEach(aarsak => {
      const count = entries.filter(e => e.ansatt && e.ansatt !== "EKSTRA TIMER" && (e.aarsak || "") === aarsak).length;
      const btn = document.createElement("button");
      btn.className = "sub-tab" + (selectedFravaerAarsak === aarsak ? " active" : "");
      const label = aarsak || "Uten årsak";
      btn.innerHTML = `${escapeHtml(label)}${count > 0 ? `<span class="sub-tab-badge" style="background:#eef2f6;color:#344054;">${count}</span>` : ""}`;
      btn.addEventListener("click", () => {
        selectedAnsattTab = "__SUMMARY__";
        selectedFravaerAarsak = aarsak;
        renderFravaer();
      });
      aarsakTabsEl.appendChild(btn);
    });

    // Filtrer statistikk etter valgt årsak
    const stats = sortedAnsatte.map(a => {
      const list = entries.filter(e => {
        if (e.ansatt !== a.navn) return false;
        if (selectedFravaerAarsak !== "__ALL__" && (e.aarsak || "") !== selectedFravaerAarsak) return false;
        return true;
      });
      const hrs = list.reduce((sum, e) => sum + (calcHours(e).net || 0), 0);
      return { navn: a.navn, stilling: a.stilling, trinn: a.trinn || "", antall: list.length, timer: hrs };
    });

    const maxTimer = Math.max(...stats.map(s => s.timer), 1);
    const medFravaer = stats
      .filter(s => s.antall > 0 || s.timer > 0)
      .sort((a, b) => b.timer - a.timer || b.antall - a.antall);

    const aarsakLabel = selectedFravaerAarsak || "Uten årsak";

    const chartTitle = selectedFravaerAarsak === "__ALL__"
      ? `Fravær i ${currentYear} – timer per ansatt (sortert høyest til lavest)`
      : `Fravær i ${currentYear} (${aarsakLabel}) – timer per ansatt (sortert høyest til lavest)`;

    const chartHtml = medFravaer.length === 0
      ? `<p style="margin:0;color:#57606a;">Ingen registrert fravær${selectedFravaerAarsak !== "__ALL__" ? ` for «${escapeHtml(aarsakLabel)}»` : ""} i ${currentYear} ennå.</p>`
      : `<div class="bar-chart">
          ${medFravaer.map(s => {
            const pct = Math.max((s.timer / maxTimer) * 100, s.antall > 0 ? 2 : 0);
            return `
              <div class="bar-row">
                <div class="bar-label" title="${escapeHtml(s.navn)}">${escapeHtml(s.navn)}</div>
                <div class="bar-track"><div class="bar-fill" style="width:${pct.toFixed(1)}%"></div></div>
                <div class="bar-value">${fmtNum(s.timer)} t (${s.antall})</div>
              </div>`;
          }).join("")}
        </div>`;

    container.innerHTML = `
      <div class="chart-card">
        <h3>${escapeHtml(chartTitle)}</h3>
        <div id="fravaerAarsakTabsSlot"></div>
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
                <td><strong>${escapeHtml(s.navn)}</strong></td>
                <td>${escapeHtml(s.stilling)}</td>
                <td>${escapeHtml(s.trinn)}</td>
                <td class="num">${s.antall}</td>
                <td class="num">${fmtNum(s.timer)}</td>
              </tr>`).join("")}
          </tbody>
        </table>
      </div>
    `;

    // Sett inn årsaks-fanene med klikk-lytterne
    const slot = container.querySelector("#fravaerAarsakTabsSlot");
    if (slot) slot.replaceWith(aarsakTabsEl);
    return;
  }

  const person = ansatte.find(a => a.navn === selectedAnsattTab);
  const list = entries
    .filter(e => e.ansatt === person.navn)
    .sort((a, b) => a.dato.localeCompare(b.dato) || (a.fra || "").localeCompare(b.fra || ""));
  const totalHours = list.reduce((sum, e) => sum + (calcHours(e).net || 0), 0);

  if (list.length === 0) {
    container.innerHTML = `
      <div class="vikar-card">
        <div class="vikar-card-header">
          <h3>${escapeHtml(person.navn)} <span style="font-weight:400;font-size:13px;color:#57606a;">(${escapeHtml([person.stilling, person.trinn].filter(Boolean).join(" / "))})</span></h3>
          <span class="vikar-card-meta">Ingen fravær i ${currentYear}</span>
        </div>
      </div>
    `;
    return;
  }

  // Tell antall og timer per fraværsårsak for denne ansatte
  const aarsakStats = {};
  list.forEach(e => {
    const key = (e.aarsak || "").trim() || "Uten årsak";
    const { net } = calcHours(e);
    if (!aarsakStats[key]) aarsakStats[key] = { count: 0, hours: 0 };
    aarsakStats[key].count += 1;
    aarsakStats[key].hours += net || 0;
  });

  const aarsakBadgesHTML = Object.entries(aarsakStats)
    .sort((a, b) => b[1].count - a[1].count || b[1].hours - a[1].hours)
    .map(([label, st]) => `<span class="aarsak-pill"><strong>${escapeHtml(label)}:</strong> ${st.count} <span class="aarsak-pill-hrs">(${fmtNum(st.hours)} t)</span></span>`)
    .join("");

  container.innerHTML = `
    <div class="vikar-card">
      <div class="vikar-card-header">
        <h3>${escapeHtml(person.navn)} <span style="font-weight:400;font-size:13px;color:#57606a;">(${escapeHtml([person.stilling, person.trinn].filter(Boolean).join(" / "))})</span></h3>
        <span class="vikar-card-meta">${list.length} fravær · Total: ${fmtNum(totalHours)} t</span>
      </div>
      ${aarsakBadgesHTML ? `<div class="aarsak-summary-bar">${aarsakBadgesHTML}</div>` : ""}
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
                  <td class="center">${escapeHtml(e.fra || "")}</td>
                  <td class="center">${escapeHtml(e.til || "")}</td>
                  <td class="num"><strong>${fmtNum(net)}</strong></td>
                  <td>${escapeHtml(e.aarsak || "")}</td>
                  <td>${escapeHtml(e.status || "")}</td>
                  <td>${escapeHtml(e.vikar || "")}</td>
                  <td>${escapeHtml(e.notat || "")}</td>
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
      <td><input value="${escapeHtml(a.navn)}" data-k="navn" /></td>
      <td>${buildSelect(["Lærer", "Fagarbeider", "Skoleadmin"], a.stilling, "stilling")}</td>
      <td><input value="${escapeHtml(a.trinn || "")}" data-k="trinn" placeholder="f.eks. 2. trinn" /></td>
      <td><input value="${escapeHtml(a.info || "")}" data-k="info" /></td>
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
      <td><input value="${escapeHtml(v.navn)}" data-k="navn" /></td>
      <td><input value="${escapeHtml(v.info || "")}" data-k="info" /></td>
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

function renderAnsattTimeliste() {
  const tabsEl = document.getElementById("ansattTimelisteTabs");
  const container = document.getElementById("ansattTimelisteBody");
  const sumBar = document.getElementById("ansattTimelisteSummary");
  if (!container) return;

  const getPersonNavn = (e) => (e.ansatt === "EKSTRA TIMER" ? e.vikar : e.ansatt);

const getTimer = (e) => {
    const saved = parseFloat(String(e.andreTimer ?? "").replace(",", "."));
    if (!isNaN(saved) && saved > 0) return saved;
    const kode = e.lonnskode || e.stilling || "";
    if (isAndreTimerStilling(kode)) {
      return calcHours(e).raw || 0;
    }
    // Tar også med "EKSTRA TIMER" for lærere og andre stillinger
    if (e.ansatt === "EKSTRA TIMER") {
      return calcHours(e).net || calcHours(e).raw || 0;
    }
    return 0;
  };

  // Finn alle rader der det er ført "andre timer" > 0 (enten lagret eller via stilling/lønnskode)
  const rowsWithAndreTimer = entries.filter(e => {
    const navn = getPersonNavn(e);
    return navn && getTimer(e) > 0;
  });

if (rowsWithAndreTimer.length === 0) {
    if (tabsEl) tabsEl.innerHTML = "";
    sumBar.innerHTML = `<div>Ansatte med andre timer i ${currentYear}: <strong>0</strong></div><div>Totalt: <strong>0,00</strong> t</div>`;
    container.innerHTML = `<p style="color:#667085; padding:12px;">Ingen timer registrert ennå. Skriv inn et tall i kolonnen <strong>Andre timer</strong> i kalenderen for å opprette en timeliste automatisk.</p>`;
    document.getElementById("ansattPendingBadge")?.classList.add("hidden");
    return;
  }

const totalAnsattPending = rowsWithAndreTimer.filter(
    e => e.timeplan !== "Ja" && e.timeplan !== "Ikke aktuelt"
  ).length;
  const ansattBadge = document.getElementById("ansattPendingBadge");
  if (ansattBadge) {
    ansattBadge.textContent = totalAnsattPending;
    ansattBadge.classList.toggle("hidden", totalAnsattPending === 0);
  }
  // Grupper per ansatt/person (beholder referansen til selve entry-objektet!)
  const byAnsatt = new Map();
  let grandTotal = 0;

  rowsWithAndreTimer.forEach(e => {
    const t = getTimer(e);
    const navn = getPersonNavn(e);
    grandTotal += t;
    if (!byAnsatt.has(navn)) byAnsatt.set(navn, []);
    byAnsatt.get(navn).push(e);
  });

  const sortedNames = Array.from(byAnsatt.keys()).sort((a, b) => a.localeCompare(b, "nb"));

  sumBar.innerHTML = `
    <div>Ansatte med andre timer i ${currentYear}: <strong>${sortedNames.length}</strong></div>
    <div>Totalt: <strong>${fmtNum(grandTotal)}</strong> t</div>
  `;

  // Sett aktiv fane
  if (!selectedAnsattTab || (selectedAnsattTab !== "__ALL__" && selectedAnsattTab !== "__SUMMARY__" && !sortedNames.includes(selectedAnsattTab))) {
    selectedAnsattTab = sortedNames[0];
  } else if (selectedAnsattTab === "__SUMMARY__") {
    selectedAnsattTab = sortedNames[0];
  }

  // Tegn faner per ansatt
  if (tabsEl) {
    tabsEl.innerHTML = "";
    sortedNames.forEach(navn => {
      const pendingCount = byAnsatt.get(navn).filter(
        e => e.timeplan !== "Ja" && e.timeplan !== "Ikke aktuelt"
      ).length;

      const btn = document.createElement("button");
      btn.className = "sub-tab" + (selectedAnsattTab === navn ? " active" : "");
      btn.innerHTML = `${escapeHtml(navn)}${pendingCount > 0 ? `<span class="sub-tab-badge" title="Ikke ført i Timeplan">${pendingCount}</span>` : ""}`;
      btn.addEventListener("click", () => {
        selectedAnsattTab = navn;
        renderAnsattTimeliste();
      });
      tabsEl.appendChild(btn);
    });

    const allBtn = document.createElement("button");
    allBtn.className = "sub-tab" + (selectedAnsattTab === "__ALL__" ? " active" : "");
    allBtn.textContent = "Alle ansatte";
    allBtn.addEventListener("click", () => {
      selectedAnsattTab = "__ALL__";
      renderAnsattTimeliste();
    });
    tabsEl.appendChild(allBtn);
  }

  container.innerHTML = "";
  const namesToShow = selectedAnsattTab === "__ALL__" ? sortedNames : [selectedAnsattTab];

  namesToShow.forEach(navn => {
    const allList = byAnsatt.get(navn) || [];
    const totalHours = allList.reduce((sum, e) => sum + getTimer(e), 0);
    const pendingCount = allList.filter(e => e.timeplan !== "Ja" && e.timeplan !== "Ikke aktuelt").length;
    const ansattInfo = ansatte.find(a => a.navn === navn);
    const hovedStilling = ansattInfo?.stilling || allList[0]?.stilling || "";

    const batchNums = [...new Set(allList.filter(e => e.ansattBatch).map(e => e.ansattBatch))].sort((a, b) => a - b);
    const maxBatch = batchNums.length > 0 ? Math.max(...batchNums) : 0;
    const unbatched = allList
      .filter(e => !e.ansattBatch)
      .sort((a, b) => a.dato.localeCompare(b.dato) || (a.fra || "").localeCompare(b.fra || ""));

    // Delsum per lønnskode / kategori
    const sumByKategori = new Map();
    allList.forEach(item => {
      const kat = item.lonnskode || item.stilling || "Ikke angitt";
      sumByKategori.set(kat, (sumByKategori.get(kat) || 0) + getTimer(item));
    });
    const delsumHtml = Array.from(sumByKategori.entries())
      .sort((a, b) => a[0].localeCompare(b[0], "nb"))
      .map(([kat, t]) => `
        <span style="display:inline-block; background:#eef2f6; color:#344054; border-radius:6px; padding:3px 8px; font-size:0.82rem; margin:2px 6px 2px 0;">
          ${escapeHtml(kat)}: <strong>${fmtNum(t)} t</strong>
        </span>
      `).join("");

    const card = document.createElement("div");
    card.className = "vikar-card";
    card.innerHTML = `
      <div class="vikar-card-header">
        <h3>${escapeHtml(navn)} ${hovedStilling ? `<span style="font-weight:400; color:#667085; font-size:0.9rem;">(${escapeHtml(hovedStilling)})</span>` : ""}</h3>
        <span class="vikar-card-meta">
          ${allList.length} oppføring${allList.length === 1 ? "" : "er"} · Total: ${fmtNum(totalHours)} t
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
              <th>Lønnskode / kategori</th>
              <th class="num" style="padding-right:16px;">Timer</th>
              <th style="padding-left:12px;">Årsak</th>
              <th>Notat</th>
              <th>Lagt inn i Timeplan</th>
              <th class="center">Periode</th>
            </tr>
          </thead>
          <tbody></tbody>
        </table>
      </div>
      <div style="padding:8px 14px; background:#f9fafb; border-top:1px solid #eaecf0;">
        <span style="font-size:0.82rem; color:#667085; margin-right:6px;">Delsum per kategori:</span>
        ${delsumHtml}
      </div>
    `;

    const tbody = card.querySelector("tbody");

    const appendEntryRow = (entry, isNewAfterBatch) => {
      const t = getTimer(entry);
      const kode = entry.lonnskode || entry.stilling || "Ikke angitt";
      const isOvertid = isOvertidStilling(kode);
      const kodeHtml = isOvertid
        ? `<span style="color:#b42318; font-weight:700;">${escapeHtml(kode)}</span>`
        : escapeHtml(kode);

      const tr = document.createElement("tr");
      if (isNewAfterBatch) tr.className = "row-new-pending";
      else if (entry.timeplan === "Ja" || entry.timeplan === "Ikke aktuelt") tr.className = "row-done";

      const periodeCell = entry.ansattBatch
        ? `P${entry.ansattBatch}`
        : `<button class="btn-sum-here" title="Summer alle usummerte rader opp til og med ${formatDateNO(entry.dato)} som P${maxBatch + 1}">Σ Hit</button>`;

      tr.innerHTML = `
        <td class="center" style="white-space:nowrap">
          ${formatDateNO(entry.dato)}${isNewAfterBatch ? '<span class="badge-new">Ny</span>' : ""}
        </td>
        <td class="center">${escapeHtml(entry.fra || "")}</td>
        <td class="center">${escapeHtml(entry.til || "")}</td>
        <td>${kodeHtml}</td>
        <td class="num" style="padding-right:16px;"><strong>${fmtNum(t)}</strong></td>
        <td style="padding-left:12px;">${escapeHtml(entry.aarsak || (entry.ansatt === "EKSTRA TIMER" ? "Ekstra timer" : ""))}</td>
        <td>${escapeHtml(entry.notat || "")}</td>
        <td>${buildSelect(["Ja", "Nei", "Ikke aktuelt"], entry.timeplan || "", "timeplan")}</td>
        <td class="center">${periodeCell}</td>
      `;

      tr.querySelector('[data-field="timeplan"]').addEventListener("change", (ev) => {
        entry.timeplan = ev.target.value;
        saveEntries(); renderAll();
      });

      tr.querySelector(".btn-sum-here")?.addEventListener("click", () => {
        const cutoffIdx = unbatched.indexOf(entry);
        if (cutoffIdx === -1) return;
        const nextBatchNum = maxBatch + 1;
        unbatched.slice(0, cutoffIdx + 1).forEach(e => { e.ansattBatch = nextBatchNum; });
        saveEntries(); renderAll();
      });

      tbody.appendChild(tr);
    };

    batchNums.forEach(bNum => {
      const bList = allList
        .filter(e => e.ansattBatch === bNum)
        .sort((a, b) => a.dato.localeCompare(b.dato) || (a.fra || "").localeCompare(b.fra || ""));

      const periodeKey = `ansatt-${navn}-P${bNum}`;
      const allInTimeplan = bList.every(e => e.timeplan === "Ja" || e.timeplan === "Ikke aktuelt");

      const isCollapsed = periodeOpenOverride.has(periodeKey)
        ? !periodeOpenOverride.get(periodeKey)
        : allInTimeplan;

      let bHours = 0;
      bList.forEach(entry => {
        bHours += getTimer(entry);
        if (!isCollapsed) appendEntryRow(entry, false);
      });

      const subTr = document.createElement("tr");
      subTr.className = allInTimeplan ? "row-subtotal row-subtotal-done" : "row-subtotal";
      subTr.style.cursor = "pointer";
      subTr.title = isCollapsed ? "Klikk for å vise oppføringene" : "Klikk for å minimere oppføringene";
      subTr.innerHTML = `
        <td colspan="4">
          <span class="week-toggle-icon">${isCollapsed ? "▸" : "▾"}</span>
          Del-sum P${bNum} (${formatDateNO(bList[0].dato)} – ${formatDateNO(bList[bList.length - 1].dato)}, ${bList.length} oppføring${bList.length === 1 ? "" : "er"})
        </td>
        <td class="num" style="padding-right:16px;">${fmtNum(bHours)}</td>
        <td colspan="2" style="padding-left:12px; font-weight:400; font-size:12px;">
          ${allInTimeplan
            ? "✓ Alle lagt inn i Timeplan (klikk for å se detaljer)"
            : "Låst summering (nye oppføringer med eldre dato legges under denne)"}
        </td>
        <td colspan="2" style="text-align:right; white-space:nowrap;">
          ${!allInTimeplan
            ? `<button class="btn-sum btn-mark-ja" title="Sett alle oppføringer i P${bNum} til Ja i Timeplan">✓ Sett alle til Ja</button>`
            : ""}
          <button class="btn-icon btn-unlock-batch" title="Løs opp denne del-summen">✕</button>
        </td>
      `;

      subTr.addEventListener("click", (ev) => {
        if (ev.target.closest("button")) return;
        periodeOpenOverride.set(periodeKey, isCollapsed);
        renderAll();
      });

      subTr.querySelector(".btn-mark-ja")?.addEventListener("click", () => {
        bList.forEach(e => { e.timeplan = "Ja"; });
        periodeOpenOverride.delete(periodeKey);
        saveEntries(); renderAll();
      });

      subTr.querySelector(".btn-unlock-batch").addEventListener("click", () => {
        if (!confirm(`Vil du løse opp del-sum P${bNum} for ${navn}? (Timene blir ikke slettet.)`)) return;
        bList.forEach(e => { e.ansattBatch = null; });
        periodeOpenOverride.delete(periodeKey);
        saveEntries(); renderAll();
      });

      tbody.appendChild(subTr);
    });

    if (unbatched.length > 0) {
      const lastBatchNum = batchNums.length > 0 ? batchNums[batchNums.length - 1] : null;
      const lastBatchDates = lastBatchNum
        ? allList.filter(e => e.ansattBatch === lastBatchNum).map(e => e.dato).sort()
        : [];
      const lastBatchMaxDate = lastBatchDates.length > 0
        ? lastBatchDates[lastBatchDates.length - 1]
        : null;

      const unbatchedHours = unbatched.reduce((s, e) => s + getTimer(e), 0);
      unbatched.forEach(entry => {
        const isEtterregistrert = Boolean(lastBatchMaxDate && entry.dato <= lastBatchMaxDate);
        appendEntryRow(entry, isEtterregistrert);
      });

      const actionTr = document.createElement("tr");
      actionTr.style.background = "#f8f9fb";
      actionTr.innerHTML = `
        <td colspan="4" style="font-weight:600; color:#57606a;">
          ${batchNums.length > 0 ? "Nye / etterregistrerte oppføringer:" : "Ikke summert ennå:"} ${unbatched.length}
        </td>
        <td class="num" style="font-weight:700; padding-right:16px;">${fmtNum(unbatchedHours)}</td>
        <td colspan="4" style="text-align:right; padding-right:8px;">
          <button class="btn-sum btn-close-batch">Σ Summer nye som P${maxBatch + 1}</button>
        </td>
      `;
      actionTr.querySelector(".btn-close-batch").addEventListener("click", () => {
        unbatched.forEach(e => { e.ansattBatch = maxBatch + 1; });
        saveEntries(); renderAll();
      });
      tbody.appendChild(actionTr);
    }

    container.appendChild(card);
  });
}


function renderAnsattTimeplan() {
  const container = document.getElementById("ansattTimeplanContainer");
  if (!container) return;

  const dager = [
    { nr: 1, navn: "Mandag" },
    { nr: 2, navn: "Tirsdag" },
    { nr: 3, navn: "Onsdag" },
    { nr: 4, navn: "Torsdag" },
    { nr: 5, navn: "Fredag" }
  ];

  const sortedAnsatte = [...ansatte].sort((a, b) => (a.navn || "").localeCompare(b.navn || "", "nb"));

  const rowsHtml = sortedAnsatte.map(a => {
    // Sørg for at nye ansatte får standard full timeplan hvis de ikke finnes fra før
    if (!employeeSchedules[a.navn]) {
      employeeSchedules[a.navn] = {
        1: [45, 45, 45, 45, 60],
        2: [45, 45, 45, 45, 45],
        3: [45, 45, 45, 45, 45],
        4: [45, 45, 45, 45, 45],
        5: [45, 45, 45, 45, 45]
      };
    }

    const sched = employeeSchedules[a.navn];

    // Hvis ansatt har periodeplan (f.eks. Malin og Markus), vis en tydelig info-rad i stedet for å krasje
    if (Array.isArray(sched)) {
      const info = sched.map(p => {
        const tekst = p.notat ? ` (${p.notat})` : "";
        return `${p.fra}–${p.til}${tekst}`;
      }).join(" · ");

      return `
        <tr>
          <td style="white-space:nowrap;"><strong>${escapeHtml(a.navn)}</strong></td>
          <td colspan="5" style="font-size:12px; color:#475467; background:#f8fafc;">
            <strong>Periodeplan (styres i schedules.js):</strong> ${escapeHtml(info)}
          </td>
          <td class="num" style="white-space:nowrap; color:#667085;">Periode</td>
        </tr>
      `;
    }

    let totalMin = 0;

    const dayCells = dager.map(d => {
      const rawVals = sched[d.nr];
      const vals = Array.isArray(rawVals) ? rawVals : [45, 45, 45, 45, d.nr === 1 ? 60 : 45];
      const dayMin = vals.reduce((s, v) => s + (Number(v) || 0), 0);
      totalMin += dayMin;

      const inputs = vals.map((minVal, idx) => {
        const num = Number(minVal) || 0;
        const fullMin = (d.nr === 1 && idx === 4) ? 60 : 45;
        let stateClass = "";
        if (num === 0) stateClass = "tp-zero";
        else if (num < fullMin) stateClass = "tp-partial";

        return `
          <input
            type="number"
            min="0"
            max="60"
            class="tp-min-input ${stateClass}"
            data-ansatt="${escapeHtml(a.navn)}"
            data-dag="${d.nr}"
            data-time="${idx}"
            value="${minVal}"
            title="${escapeHtml(d.navn)} ${idx + 1}. time (minutter)"
          />
        `;
      }).join("");

      return `
        <td class="tp-day-cell">
          <div class="tp-inputs-row">${inputs}</div>
          <div class="tp-day-sum">${fmtNum(dayMin / 60)} t</div>
        </td>
      `;
    }).join("");

    return `
      <tr>
        <td style="white-space:nowrap;"><strong>${escapeHtml(a.navn)}</strong></td>
        ${dayCells}
        <td class="num" style="white-space:nowrap;"><strong>${fmtNum(totalMin / 60)} t</strong></td>
      </tr>
    `;
  }).join("");

  container.innerHTML = `
    <div class="table-wrap">
      <table class="tp-table">
        <thead>
          <tr>
            <th>Ansatt</th>
            ${dager.map(d => `<th class="center">${d.navn}<br><small style="font-weight:400;">1. – 5. time (min)</small></th>`).join("")}
            <th class="num">Ukesum</th>
          </tr>
        </thead>
        <tbody>
          ${rowsHtml}
        </tbody>
      </table>
    </div>
  `;

  // Lagre umiddelbart når et tall endres
  container.querySelectorAll(".tp-min-input").forEach(input => {
    input.addEventListener("change", (ev) => {
      const navn = ev.target.dataset.ansatt;
      const dag = Number(ev.target.dataset.dag);
      const timeIdx = Number(ev.target.dataset.time);
      const val = Math.max(0, Math.min(60, Number(ev.target.value) || 0));

      if (!Array.isArray(employeeSchedules[navn])) {
        employeeSchedules[navn][dag][timeIdx] = val;
        saveEmployeeSchedules();
        renderAnsattTimeplan();
      }
    });
  });
}

function getMondayOfWeekISO(datoISO) {
  const [y, m, day] = String(datoISO).split("-").map(Number);
  const d = new Date(y, (m || 1) - 1, day || 1);
  const jsDay = d.getDay(); // 0=søn, 1=man ... 6=lør
  const diff = jsDay === 0 ? -6 : 1 - jsDay;
  d.setDate(d.getDate() + diff);
  return d;
}

function getSelectedTrinnPlanDate() {
  const input = document.getElementById("trinnPlanDate");
  if (input && !input.value) {
    input.value = toISO(new Date());
  }
  return input?.value || toISO(new Date());
}
function shiftTrinnPlanDate(days) {
  const input = document.getElementById("trinnPlanDate");
  const cur = getSelectedTrinnPlanDate();
  const [y, m, d] = cur.split("-").map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  dt.setDate(dt.getDate() + days);
  if (input) input.value = toISO(dt);
  renderTrinnPlan();
}

document.getElementById("btnTrinnPrevWeek")?.addEventListener("click", () => shiftTrinnPlanDate(-7));
document.getElementById("btnTrinnNextWeek")?.addEventListener("click", () => shiftTrinnPlanDate(7));
document.getElementById("btnTrinnThisWeek")?.addEventListener("click", () => {
  const input = document.getElementById("trinnPlanDate");
  if (input) input.value = toISO(new Date());
  renderTrinnPlan();
});

function getISOWeekNr(dateObj) {
  const d = new Date(Date.UTC(dateObj.getFullYear(), dateObj.getMonth(), dateObj.getDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return Math.ceil((((d - yearStart) / 86400000) + 1) / 7);
}

function parseTimeToMin(hhmm) {
  if (!hhmm || !hhmm.includes(":")) return null;
  const [h, m] = hhmm.trim().split(":").map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return null;
  return h * 60 + m;
}

function getAbsenceForPeriod(ansattNavn, datoISO, pFra, pTil) {
  const dayAbsences = entries.filter(e =>
    (e.dato || "") === datoISO &&
    (e.ansatt || "").trim() === (ansattNavn || "").trim()
  );
  if (dayAbsences.length === 0) return null;

  const pStart = parseTimeToMin(pFra);
  const pEnd = parseTimeToMin(pTil);

  for (const e of dayAbsences) {
    // Hvis verken fra eller til er utfylt, regnes personen som borte hele dagen
    if (!e.fra && !e.til) return e;

    const eStart = parseTimeToMin(e.fra) ?? 0;
    const eEnd = parseTimeToMin(e.til) ?? 24 * 60;

    // Overlapper fraværet med denne skoletimen?
    if (pStart !== null && pEnd !== null && eStart < pEnd && eEnd > pStart) {
      return e;
    }
  }
  return null;
}

function buildTrinnPlanHtml(trinnNavn, datoISO) {
  const refDate = datoISO || getSelectedTrinnPlanDate();
  const monday = getMondayOfWeekISO(refDate);

  const dayNames = ["Mandag", "Tirsdag", "Onsdag", "Torsdag", "Fredag"];
  const dager = dayNames.map((navn, i) => {
    const d = new Date(monday);
    d.setDate(monday.getDate() + i);
    const iso = toISO(d);
    const shortDate = `${String(d.getDate()).padStart(2, "0")}.${String(d.getMonth() + 1).padStart(2, "0")}`;
    return { nr: i + 1, navn, iso, shortDate };
  });

  const tider = [
    { nr: 1, label: "1. time", fra: "08:30", til: "09:15", tid: "08:30–09:15" },
    { nr: 2, label: "2. time", fra: "09:15", til: "10:00", tid: "09:15–10:00" },
    { nr: 3, label: "3. time", fra: "10:15", til: "11:00", tid: "10:15–11:00" },
    { nr: 4, label: "4. time", fra: "11:45", til: "12:30", tid: "11:45–12:30" },
    { nr: 5, label: "5. time", fra: "12:30", til: "13:15", tid: "12:30–13:15 (man 13:30)" }
  ];

  // Filtrer ansatte på valgt trinn (kun Lærer og Fagarbeider)
  const trinnAnsatte = ansatte
    .filter(a => (a.trinn || "").trim() === trinnNavn && (a.stilling === "Lærer" || a.stilling === "Fagarbeider"))
    .sort((a, b) => (a.navn || "").localeCompare(b.navn || "", "nb"));

  // Finn ut om noen har samme fornavn på trinnet
  const firstNameCount = {};
  trinnAnsatte.forEach(a => {
    const first = (a.navn || "").trim().split(/\s+/)[0];
    firstNameCount[first] = (firstNameCount[first] || 0) + 1;
  });

  const formatShortName = (fullName) => {
    const parts = (fullName || "").trim().split(/\s+/);
    if (parts.length === 0) return "";
    if (parts.length === 1 || firstNameCount[parts[0]] === 1) return parts[0];
    return `${parts[0]} ${parts[parts.length - 1][0]}.`;
  };

  const rowsHtml = tider.map((t, idx) => {
    const dayCells = dager.map(d => {
      const fullMin = (d.nr === 1 && idx === 4) ? 60 : 45;
      const pTil = (d.nr === 1 && idx === 4) ? "13:30" : t.til;

      const present = trinnAnsatte
        .map(a => {
          const periods = getEmployeeDayPeriods(a.navn, d.iso);
          const min = Number(periods?.[idx]?.min) || 0;
          const absence = min > 0 ? getAbsenceForPeriod(a.navn, d.iso, t.fra, pTil) : null;
          return { ...a, min, fullMin, absence };
        })
        .filter(a => a.min > 0);

      const larere = present.filter(p => p.stilling === "Lærer");
      const fag = present.filter(p => p.stilling === "Fagarbeider");

      // Tell aktive (teller med vikar hvis det er satt opp vikar for fraværende)
      const countActive = (list) => list.filter(p => !p.absence || (p.absence.vikar || "").trim()).length;
      const activeL = countActive(larere);
      const activeF = countActive(fag);
      const badgeHtml = (larere.length || fag.length)
        ? `<div class="tp-cell-badge" title="Til stede (inkl. vikar): ${activeL} lærere, ${activeF} fagarbeidere">${activeL}L / ${activeF}F</div>`
        : "";

      const renderName = (p) => {
        const partial = p.min < p.fullMin ? ` <span class="tp-grid-min">(${p.min}m)</span>` : "";

        if (p.absence) {
          const vikarNavn = (p.absence.vikar || "").trim();
          const vikarShort = vikarNavn ? vikarNavn.split(/\s+/)[0] : "";
          const vikarHtml = vikarShort
            ? ` <span class="tp-grid-vikar">→ ${escapeHtml(vikarShort)}</span>`
            : ` <span class="tp-grid-novikar">(!)</span>`;
          const tooltip = `${p.navn} – FRAVÆR${p.absence.aarsak ? ` (${p.absence.aarsak})` : ""}${vikarNavn ? ` | Vikar: ${vikarNavn}` : " | Uten vikar"}`;

          return `<div class="tp-grid-name tp-grid-absent" title="${escapeHtml(tooltip)}"><span class="tp-strike">${escapeHtml(formatShortName(p.navn))}</span>${partial}${vikarHtml}</div>`;
        }

        return `<div class="tp-grid-name" title="${escapeHtml(p.navn)} – ${escapeHtml(p.stilling)} (${p.min} min)">${escapeHtml(formatShortName(p.navn))}${partial}</div>`;
      };

      const larerHtml = larere.length
        ? `<div class="tp-grid-group tp-group-larer">${larere.map(renderName).join("")}</div>`
        : "";
      const fagHtml = fag.length
        ? `<div class="tp-grid-group tp-group-fag">${fag.map(renderName).join("")}</div>`
        : "";

      return `<td class="trinn-cell">${badgeHtml}${(larerHtml || fagHtml) ? larerHtml + fagHtml : '<span class="trinn-empty">–</span>'}</td>`;
    }).join("");

    return `
      <tr>
        <td class="trinn-period-cell"><strong>${t.label}</strong><br><small>${t.tid}</small></td>
        ${dayCells}
      </tr>
    `;
  }).join("");

  const ukeNr = getISOWeekNr(monday);
  const ukePeriode = `${dager[0].shortDate}–${dager[4].shortDate}.${dager[4].iso.slice(0, 4)}`;

  return `
    <div class="trinn-plan-card">
      <div class="trinn-plan-header">
        <h3>Ukeplan – ${escapeHtml(trinnNavn)} <small style="font-weight:400; color:#475467;">· Uke ${ukeNr} (${ukePeriode})</small></h3>
        <div class="trinn-legend">
          <span class="tp-legend-item tp-legend-larer">● Lærer</span>
          <span class="tp-legend-item tp-legend-fag">● Fagarbeider</span>
          <span class="tp-legend-item tp-legend-absent">● Fravær</span>
          <span class="tp-legend-item tp-legend-vikar">→ Vikar</span>
        </div>
      </div>
      <div class="table-wrap">
        <table class="trinn-table">
          <thead>
            <tr>
              <th>Time</th>
              ${dager.map(d => `<th>${d.navn} <small style="font-weight:400; opacity:0.85;">${d.shortDate}</small></th>`).join("")}
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>
    </div>
  `;
}

function renderTrinnPlan() {
  const container = document.getElementById("trinnPlanContainer");
  if (!container) return;
  const datoISO = getSelectedTrinnPlanDate();
  const val = document.getElementById("trinnPlanSelect")?.value || "1. trinn";
  const list = val === "ALLE" ? ["1. trinn", "2. trinn", "3. trinn"] : [val];
  container.innerHTML = list.map(t => buildTrinnPlanHtml(t, datoISO)).join("");
}

function printTrinnPlan() {
  const printArea = document.getElementById("printArea");
  if (!printArea) return window.print();
  const datoISO = getSelectedTrinnPlanDate();
  const val = document.getElementById("trinnPlanSelect")?.value || "1. trinn";
  const list = val === "ALLE" ? ["1. trinn", "2. trinn", "3. trinn"] : [val];
  printArea.innerHTML = list.map(t => `<div class="trinn-print-page">${buildTrinnPlanHtml(t, datoISO)}</div>`).join("");
  window.print();
}

const CALENDAR_COLUMNS = [
  { idx: 2, label: "Uke" },
  { idx: 3, label: "Dato" },
  { idx: 4, label: "Dag" },
  { idx: 5, label: "Fraværende" },
  { idx: 6, label: "Stilling" },
  { idx: 7, label: "Fra kl" },
  { idx: 8, label: "Til kl" },
  { idx: 9, label: "Trinn" },
  { idx: 10, label: "Årsak" },
  { idx: 11, label: "Status vikar" },
  { idx: 12, label: "Vikar" },
  { idx: 13, label: "Lønnskode" },
  { idx: 14, label: "Timer (F–G)" },
  { idx: 15, label: "Total (60-min)" },
  { idx: 16, label: "Andre timer" },
  { idx: 17, label: "Lagt inn i Timeplan" },
  { idx: 18, label: "Notat" }
];

const COL_VIS_KEY = "fravaer_hidden_cols_v1";

function loadHiddenCols() {
  try {
    const raw = localStorage.getItem(COL_VIS_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveHiddenCols(hidden) {
  localStorage.setItem(COL_VIS_KEY, JSON.stringify(hidden));
}

function applyHiddenCols(hidden) {
  const table = document.querySelector("#tab-kalender table");
  if (!table) return;
  CALENDAR_COLUMNS.forEach(c => {
    table.classList.toggle(`hide-col-${c.idx}`, hidden.includes(c.idx));
  });
}
function initColumnVisibilityModal() {
  const modal = document.getElementById("columnVisibilityModal");
  const container = document.getElementById("columnCheckboxes");
  const btnOpen = document.getElementById("btnColumnVisibility");
  if (!modal || !container || !btnOpen) return;

  const renderCheckboxes = () => {
    const hidden = loadHiddenCols();
    container.innerHTML = CALENDAR_COLUMNS.map(c => `
      <label class="col-vis-item">
        <input type="checkbox" data-col-idx="${c.idx}" ${hidden.includes(c.idx) ? "" : "checked"} />
        <span>${escapeHtml(c.label)}</span>
      </label>
    `).join("");

    container.querySelectorAll("input[type='checkbox']").forEach(cb => {
      cb.addEventListener("change", () => {
        const idx = Number(cb.dataset.colIdx);
        let list = loadHiddenCols();
        if (cb.checked) list = list.filter(x => x !== idx);
        else if (!list.includes(idx)) list.push(idx);
        saveHiddenCols(list);
        applyHiddenCols(list);
      });
    });
  };

  btnOpen.addEventListener("click", () => {
    renderCheckboxes();
    modal.classList.remove("hidden");
  });

  const closeModal = () => modal.classList.add("hidden");
  document.getElementById("btnCloseColModal")?.addEventListener("click", closeModal);
  document.getElementById("btnColDone")?.addEventListener("click", closeModal);
  modal.addEventListener("click", (e) => {
    if (e.target === modal) closeModal();
  });

  // Vis alle
  document.getElementById("btnColShowAll")?.addEventListener("click", () => {
    saveHiddenCols([]);
    applyHiddenCols([]);
    renderCheckboxes();
  });

// Kompakt forhåndsvalg (skjuler Stilling, Trinn, Lønnskode, Lagt inn i Timeplan, Notat)
  document.getElementById("btnColCompact")?.addEventListener("click", () => {
    const compactHidden = [6, 9, 13, 17, 18];
    saveHiddenCols(compactHidden);
    applyHiddenCols(compactHidden);
    renderCheckboxes();
  });

  // Bruk lagrede valg ved oppstart
  applyHiddenCols(loadHiddenCols());

// Komprimert visning på stor skjerm
  const COMPACT_WIDTH_KEY = "fravaer_cal_compact_width_v1";
  const tabKalender = document.getElementById("tab-kalender");
  const chkCompact = document.getElementById("chkCalCompactWidth");

  const applyCompactWidth = (enabled) => {
    tabKalender?.classList.toggle("cal-compact-width", !!enabled);
    if (chkCompact) chkCompact.checked = !!enabled;
  };

  if (chkCompact) {
    chkCompact.addEventListener("change", () => {
      localStorage.setItem(COMPACT_WIDTH_KEY, chkCompact.checked ? "1" : "0");
      applyCompactWidth(chkCompact.checked);
    });
  }

  applyCompactWidth(localStorage.getItem(COMPACT_WIDTH_KEY) === "1");
}

function renderTodayAbsence() {
  const box = document.getElementById("todayAbsenceBox");
  if (!box) return;

  const todayISO = toISO(new Date());
  const todays = entries.filter(e => e.dato === todayISO && (e.ansatt || "").trim());

  const shortName = (fullName) => {
    const parts = (fullName || "").trim().split(/\s+/);
    return parts[0] || "";
  };

  if (todays.length === 0) {
    box.innerHTML = `<span class="today-label">I dag:</span><span class="today-empty">Ingen registrert fravær</span>`;
    return;
  }

  const itemsHtml = todays.map(e => {
    const frav = escapeHtml(shortName(e.ansatt));
    const vikar = (e.vikar || "").trim();
    const vikarHtml = vikar
      ? `<span class="today-vikar">${escapeHtml(shortName(vikar))}</span>`
      : `<span class="today-novikar">ingen vikar</span>`;

    return `<span class="today-item" title="${escapeHtml(e.ansatt)} – ${vikar ? `Vikar: ${vikar}` : "Ingen vikar"}"><span class="today-absent">${frav}</span> – ${vikarHtml}</span>`;
  }).join("");

  box.innerHTML = `<span class="today-label">I dag:</span>${itemsHtml}`;
}

async function jumpToToday() {
  const todayStr = toISO(new Date());
  const wrap = document.querySelector("#tab-kalender .table-wrap");
  const tbody = document.getElementById("kalenderBody");
  if (!wrap || !tbody) return;

  // Sørg for at vi er på riktig år – og LAST dataene for det året fra Firestore
  const todayYear = new Date().getFullYear();
  if (Number(currentYear) !== todayYear) {
    currentYear = todayYear;
    const yearSelect = document.getElementById("yearSelect");
    if (yearSelect) yearSelect.value = String(todayYear);
    await loadData();
  }

  // Finn dagens rad – eller nærmeste fremtidige rad
  let targetRow = tbody.querySelector(`tr[data-dato="${todayStr}"]`);
  if (!targetRow) {
    const allRows = Array.from(tbody.querySelectorAll("tr[data-dato]"));
    targetRow = allRows.find(tr => tr.dataset.dato >= todayStr) || allRows[allRows.length - 1];
  }
  if (!targetRow) return;

  // Rull tabellen slik at raden havner litt under den faste overskriften
  const rowTop = targetRow.offsetTop;
  wrap.scrollTo({ top: Math.max(0, rowTop - 60), behavior: "smooth" });

  // Marker raden med et kort glimt
  tbody.querySelectorAll("tr.today-flash").forEach(tr => tr.classList.remove("today-flash"));
  void targetRow.offsetWidth;
  targetRow.classList.add("today-flash");
  setTimeout(() => targetRow.classList.remove("today-flash"), 1500);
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

// Underfaner inni "Timelister"
document.querySelectorAll("#timelisterSubTabs [data-timeliste-sub]").forEach(btn => {
  btn.addEventListener("click", () => {
    const mode = btn.dataset.timelisteSub;
    document.querySelectorAll("#timelisterSubTabs [data-timeliste-sub]").forEach(b => {
      b.classList.toggle("active", b === btn);
    });
    document.getElementById("timelisteSubVikarer")?.classList.toggle("hidden", mode !== "vikarer");
    document.getElementById("timelisteSubAnsatte")?.classList.toggle("hidden", mode !== "ansatte");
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
    aarsak: "", status: "Usikker", vikar: "", lonnskode: "", andreTimer: "", timeplan: "", notat: ""
  });
  saveEntries(); renderAll();
});

document.getElementById("btnPrintVikarer").addEventListener("click", () => window.print());

// --- Oppstart ---
initHamburgerMenu();
initPrintModal(getState);
initExports(getState);
initImportJson(getState, async (importedEntries) => {
  entries = importedEntries;
  await saveEntries();
  renderAll();
});
initCalendarFilters(({ status, trinn, search }) => {
  calFilterStatus = status;
  calFilterTrinn = trinn;
  calFilterSearch = search;
  renderKalender();
});
initBulkAbsenceModal(getState, {
  onBulkSave: (newEntries) => {
    entries.push(...newEntries);
    saveEntries();
    renderAll();
    showToast(`La inn ${newEntries.length} fraværsdager ✓`);
  }
});
initEntryEditModal(getState, {
  onSave: (newEntry) => {
    if (newEntry) entries.push(newEntry);
    saveEntries();
    renderAll();
  },
  onDelete: (id) => {
    entries = entries.filter(x => x.id !== id);
    saveEntries();
    renderAll();
  },
  onCopyNext: (entry) => copyEntryToNextDay(entry)
});
document.getElementById("btnJumpToday")?.addEventListener("click", jumpToToday);

// Skjul / vis oppsummering og filter over tabellen på mobil
const btnToggleCalHeader = document.getElementById("btnToggleCalHeader");
const tabKalender = document.getElementById("tab-kalender");
if (btnToggleCalHeader && tabKalender) {
  btnToggleCalHeader.addEventListener("click", () => {
    const collapsed = tabKalender.classList.toggle("header-collapsed");
    btnToggleCalHeader.textContent = collapsed
      ? "▸ Vis oppsummering & filter"
      : "▾ Skjul oppsummering & filter";
  });
}

initVikarTimeModal();
initStorage(loadData);
initColumnVisibilityModal();