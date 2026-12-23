import { getEmployeeDayPeriods, calcEmployeeDayHours, getEmployeeDayStartEnd } from "./schedules.js";

import {
  ARSAKER,
  TRINN_VALG,
  buildCalendarRows,
  calcHours,
  checkVikarConflict,
  escapeHtml,
  fmtNum,
  formatDateNO,
  getISOWeek,
  normalizeTime,
  timeToMin
} from "./utils.js";

export function initHamburgerMenu() {
  const btn = document.getElementById("btnMenuToggle");
  const menu = document.getElementById("dropdownMenu");
  if (!btn || !menu) return;

  btn.addEventListener("click", (ev) => {
    ev.stopPropagation();
    menu.classList.toggle("hidden");
  });

  menu.querySelectorAll(".menu-item").forEach(item => {
    item.addEventListener("click", () => menu.classList.add("hidden"));
  });

  document.addEventListener("click", (ev) => {
    if (!menu.contains(ev.target) && !btn.contains(ev.target)) {
      menu.classList.add("hidden");
    }
  });
}

export function initCalendarFilters(onFilterChange) {
  const statusEl = document.getElementById("calFilterStatus");
  const trinnEl = document.getElementById("calFilterTrinn");
  const searchEl = document.getElementById("calFilterSearch");
  const clearEl = document.getElementById("btnClearCalFilter");
  if (!statusEl || !trinnEl || !searchEl) return;

  trinnEl.innerHTML = `<option value="">Alle trinn</option>` +
    TRINN_VALG.filter(Boolean).map(t => `<option value="${escapeHtml(t)}">${escapeHtml(t)}</option>`).join("");

  const notify = () => {
    onFilterChange({
      status: statusEl.value,
      trinn: trinnEl.value,
      search: searchEl.value.trim().toLowerCase()
    });
  };

  statusEl.addEventListener("change", notify);
  trinnEl.addEventListener("change", notify);
  searchEl.addEventListener("input", notify);
  clearEl?.addEventListener("click", () => {
    statusEl.value = "";
    trinnEl.value = "";
    searchEl.value = "";
    notify();
  });
}

export function initPrintModal(getState) {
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
    const { currentYear } = getState();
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
    const { currentYear } = getState();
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
    const { currentYear, entries } = getState();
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
          const { net } = calcHours(e);
          let cls = "";
          if (e.timeplan === "Ja" || e.timeplan === "Ikke aktuelt" || e.status === "Trenger ikke vikar") cls = "print-done";
          else if (e.status === "Trenger vikar") cls = "print-need";
          else if (e.status === "Usikker") cls = "print-unsure";
          const uke = getISOWeek(new Date(e.dato));
          return `
            <tr class="${cls}">
              <td class="center">${uke}</td>
              <td class="center" style="white-space:nowrap">${formatDateNO(e.dato)}</td>
              <td>${escapeHtml(e.ansatt || "")}</td>
              <td>${escapeHtml([e.stilling, e.trinn].filter(Boolean).join(" / "))}</td>
              <td class="center">${escapeHtml(e.fra || "")}–${escapeHtml(e.til || "")}</td>
              <td>${escapeHtml(e.aarsak || "")}</td>
              <td>${escapeHtml(e.status || "")}</td>
              <td>${escapeHtml(e.vikar || "")}</td>
              <td class="num">${fmtNum(net)}</td>
              <td>${escapeHtml(e.notat || "")}</td>
            </tr>
          `;
        }).join("");

    document.getElementById("printArea").innerHTML = `
      <h2>Fravær og vikar – ${escapeHtml(label)}</h2>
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

let editingEntryId = null;
let pendingNewEntry = null;

export function openEntryEditModal(getState, entryId, newEntryDraft = null) {
  const modal = document.getElementById("entryEditModal");
  const { ansatte, vikarer, entries } = getState();
  const isNew = Boolean(newEntryDraft);
  const entry = isNew ? newEntryDraft : entries.find(x => x.id === entryId);
  if (!modal || !entry) return;

  if (!isNew && entry.timeplan === "Ja") {
    alert("Dette oppdraget er låst fordi det er merket som 'Ja' i Timeplan.\n\nEndre 'Lagt inn i Timeplan' til 'Nei' for å redigere timene.");
    return;
  }

  editingEntryId = isNew ? null : entryId;
  pendingNewEntry = isNew ? newEntryDraft : null;

const [yy, mm, dd] = String(entry.dato).split("-").map(Number);
  const dObj = new Date(yy, (mm || 1) - 1, dd || 1);
  const dagNavn = ["søndag", "mandag", "tirsdag", "onsdag", "torsdag", "fredag", "lørdag"][dObj.getDay()];

  document.getElementById("entryEditTitle").textContent = isNew
    ? `Nytt fravær – ${dagNavn} ${formatDateNO(entry.dato)}`
    : `Fravær – ${dagNavn} ${formatDateNO(entry.dato)}`;

  const btnDel = document.getElementById("btnDeleteEntryModal");
  if (btnDel) btnDel.style.visibility = isNew ? "hidden" : "visible";
  const btnCopyNext = document.getElementById("btnCopyNextDayModal");
  if (btnCopyNext) btnCopyNext.style.visibility = isNew ? "hidden" : "visible";

  const ansattSel = document.getElementById("emAnsatt");
  const vikarSel = document.getElementById("emVikar");
  const aarsakSel = document.getElementById("emAarsak");
  const trinnSel = document.getElementById("emTrinn");

  const sortedAnsatte = [...ansatte].map(a => a.navn).sort((a, b) => a.localeCompare(b, "nb"));
  const sortedVikarer = [...vikarer].map(v => v.navn).sort((a, b) => a.localeCompare(b, "nb"));

  ansattSel.innerHTML = `<option value=""></option>` + sortedAnsatte.map(n => `<option value="${escapeHtml(n)}">${escapeHtml(n)}</option>`).join("");
  vikarSel.innerHTML = `<option value=""></option>` + sortedVikarer.map(n => `<option value="${escapeHtml(n)}">${escapeHtml(n)}</option>`).join("");
  aarsakSel.innerHTML = ARSAKER.map(a => `<option value="${escapeHtml(a)}">${escapeHtml(a)}</option>`).join("");
  trinnSel.innerHTML = TRINN_VALG.map(t => `<option value="${escapeHtml(t)}">${escapeHtml(t)}</option>`).join("");

ansattSel.value = entry.ansatt || "";
  document.getElementById("emFra").value = entry.fra || "";
  document.getElementById("emTil").value = entry.til || "";

  ansattSel.onchange = () => {
    const valgtAnsatt = ansattSel.value;
    if (valgtAnsatt && entry.dato) {
      const { fra, til } = getEmployeeDayStartEnd(valgtAnsatt, entry.dato);
      if (fra) document.getElementById("emFra").value = fra;
      if (til) document.getElementById("emTil").value = til;
    }
  };

  const vtEl = document.getElementById("emVikarTimer");
  if (vtEl) {
    vtEl.value = entry.vikarTimer ?? "";
    vtEl.onclick = () => {
      const valgtAnsatt = document.getElementById("emAnsatt")?.value || entry.ansatt || "";
      openVikarTimeModal(entry.dato, (val) => {
        vtEl.value = val;
      }, valgtAnsatt);
    };
  }

  document.getElementById("emStatus").value = entry.status || "";
  vikarSel.value = entry.vikar || "";
  aarsakSel.value = entry.aarsak || "";
  trinnSel.value = entry.trinn || "";
  document.getElementById("emNotat").value = entry.notat || "";

  const errEl = document.getElementById("emError");
  if (errEl) { errEl.textContent = ""; errEl.classList.add("hidden"); }

  modal.classList.remove("hidden");
}

export function initEntryEditModal(getState, { onSave, onDelete, onCopyNext }) {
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
    const { ansatte, entries } = getState();
    const entry = pendingNewEntry || entries.find(x => x.id === editingEntryId);
    if (!entry) return;

    const newAnsatt = document.getElementById("emAnsatt").value;
    entry.ansatt = newAnsatt;
    const found = ansatte.find(a => a.navn === newAnsatt);
    if (found && !entry.stilling) entry.stilling = found.stilling || "";

    entry.fra = normalizeTime(document.getElementById("emFra").value);
    entry.til = normalizeTime(document.getElementById("emTil").value);
    const vtEl = document.getElementById("emVikarTimer");
    entry.vikarTimer = vtEl ? vtEl.value.trim().replace(",", ".") : "";

    // Hvis feltet er tomt, hent automatisk fra js/schedules.js og lås det på registreringen
    // (ingen tilbakevirkende kraft hvis planen endres senere i året)
    if (!entry.vikarTimer && entry.ansatt && entry.dato) {
      const autoHours = calcEmployeeDayHours(entry.ansatt, entry.dato);
      entry.vikarTimer = autoHours.toFixed(2);
    }

    entry.status = document.getElementById("emStatus").value;
    entry.vikar = document.getElementById("emVikar").value;
    entry.aarsak = document.getElementById("emAarsak").value;
    entry.trinn = document.getElementById("emTrinn").value;
    entry.notat = document.getElementById("emNotat").value;

    const errEl = document.getElementById("emError");
    const showErr = (msg) => {
      if (errEl) { errEl.textContent = msg; errEl.classList.remove("hidden"); }
    };
    if (errEl) { errEl.textContent = ""; errEl.classList.add("hidden"); }

    if (!entry.ansatt) {
      showErr("Velg hvem som er fraværende før du lagrer.");
      return;
    }
    const startMin = timeToMin(entry.fra);
    const endMin = timeToMin(entry.til);
    if (startMin !== null && endMin !== null && endMin <= startMin) {
      showErr("«Til kl» må være etter «Fra kl».");
      return;
    }

    if (entry.vikar) {
      const conflict = checkVikarConflict(entries, entry);
      if (conflict) {
        const ok = confirm(
          `Konflikt! ${entry.vikar} er allerede satt opp samme dag (${conflict.fra || "?"}–${conflict.til || "?"}${conflict.ansatt ? " for " + conflict.ansatt : ""}).\n\nVil du lagre likevel?`
        );
        if (!ok) return;
      }
    }

    onSave(pendingNewEntry);
    close();
  });

  document.getElementById("btnDeleteEntryModal").addEventListener("click", () => {
    const { entries } = getState();
    const entry = entries.find(x => x.id === editingEntryId);
    if (!entry) return;
    const desc = `${formatDateNO(entry.dato)}${entry.ansatt ? " – " + entry.ansatt : ""}`;
    if (!confirm(`Er du sikker på at du vil slette fraværsraden (${desc})?`)) return;
    onDelete(entry.id);
    close();
  });

  document.getElementById("btnCopyNextDayModal")?.addEventListener("click", () => {
    const { entries } = getState();
    const entry = entries.find(x => x.id === editingEntryId);
    if (!entry) return;
    onCopyNext(entry);
    close();
  });
}

// --- Modal for valg av vikartimer (60-minutterstimer) ---
let vtCallback = null;
let vtSelectedSet = new Set();
let vtCurrentPeriods = [];

function calcVikarModalSum() {
  const fraRaw = normalizeTime(document.getElementById("vtFra").value);
  const tilRaw = normalizeTime(document.getElementById("vtTil").value);
  const s = timeToMin(fraRaw);
  const e = timeToMin(tilRaw);

  // Hvis eget Fra–Til er fylt ut, beregn 60-min timer (med friminuttrekk)
  if (s !== null && e !== null && e > s) {
    const raw = (e - s) / 60;
    const lille = Math.max(0, Math.min(e, 10 * 60 + 15) - Math.max(s, 10 * 60));
    const store = Math.max(0, Math.min(e, 11 * 60 + 45) - Math.max(s, 11 * 60));
    return Math.max(0, raw - (lille + store) / 60);
  }

  // Ellers summer valgte skoletimer
  return vtCurrentPeriods
    .filter(p => vtSelectedSet.has(p.nr))
    .reduce((sum, p) => sum + p.hrs, 0);
}

function updateVtSumUI() {
  const sum = calcVikarModalSum();
  document.getElementById("vtSumText").textContent = `${fmtNum(sum)} t`;
}

export function openVikarTimeModal(datoISO, onApply, ansattNavn = "") {
  const modal = document.getElementById("vikarTimeModal");
  if (!modal) return;

  const [y, m, day] = String(datoISO).split("-").map(Number);
  const d = new Date(y, (m || 1) - 1, day || 1);
  const weekday = d.getDay();

  // Henter den ansattes egne timer fra js/schedules.js
  vtCurrentPeriods = getEmployeeDayPeriods(ansattNavn, datoISO);
  vtSelectedSet = new Set();
  vtCallback = onApply;

  const dagNavn = ["søndag", "mandag", "tirsdag", "onsdag", "torsdag", "fredag", "lørdag"][weekday];
  const tittelEkstra = ansattNavn ? ` (${ansattNavn})` : "";
  document.getElementById("vikarTimeTitle").textContent = `Vikartimer – ${dagNavn} ${formatDateNO(datoISO)}${tittelEkstra}`;
  document.getElementById("vtFra").value = "";
  document.getElementById("vtTil").value = "";

  const listEl = document.getElementById("vtPeriodList");
  listEl.innerHTML = "";

  vtCurrentPeriods.forEach(p => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "vt-period-btn";
    btn.dataset.nr = p.nr;

    const label = p.min === 0
      ? `${p.nr}. time (${p.fra}–${p.til}) – Fritime`
      : `${p.nr}. time (${p.fra}–${p.til})`;

    btn.innerHTML = `
      <span>${label}</span>
      <span class="vt-period-meta">${fmtNum(p.hrs)} t</span>
    `;

    btn.addEventListener("click", () => {
      if (vtSelectedSet.has(p.nr)) {
        vtSelectedSet.delete(p.nr);
        btn.classList.remove("selected");
      } else {
        vtSelectedSet.add(p.nr);
        btn.classList.add("selected");
      }
      // Nullstill egendefinert Fra–Til når brukeren klikker på skoletimer
      document.getElementById("vtFra").value = "";
      document.getElementById("vtTil").value = "";
      updateVtSumUI();
    });
    listEl.appendChild(btn);
  });

  updateVtSumUI();
  modal.classList.remove("hidden");
}

export function initVikarTimeModal() {
  const modal = document.getElementById("vikarTimeModal");
  if (!modal) return;

  const close = () => {
    modal.classList.add("hidden");
    vtCallback = null;
  };

  document.getElementById("btnCloseVikarTime")?.addEventListener("click", close);
  document.getElementById("btnCancelVikarTime")?.addEventListener("click", close);
  modal.addEventListener("click", (ev) => { if (ev.target === modal) close(); });

  document.getElementById("btnVtSelectAll")?.addEventListener("click", () => {
    vtCurrentPeriods.forEach(p => vtSelectedSet.add(p.nr));
    document.querySelectorAll("#vtPeriodList .vt-period-btn").forEach(b => b.classList.add("selected"));
    document.getElementById("vtFra").value = "";
    document.getElementById("vtTil").value = "";
    updateVtSumUI();
  });

  document.getElementById("btnVtClearAll")?.addEventListener("click", () => {
    vtSelectedSet.clear();
    document.querySelectorAll("#vtPeriodList .vt-period-btn").forEach(b => b.classList.remove("selected"));
    updateVtSumUI();
  });

  ["vtFra", "vtTil"].forEach(id => {
    document.getElementById(id)?.addEventListener("input", updateVtSumUI);
  });

  document.getElementById("btnVtResetAuto")?.addEventListener("click", () => {
    if (vtCallback) vtCallback("");
    close();
  });

  document.getElementById("btnApplyVikarTime")?.addEventListener("click", () => {
    const sum = calcVikarModalSum();
    if (vtCallback) vtCallback(sum > 0 ? sum.toFixed(2) : "");
    close();
  });
}

// --- Modal for registrering av langtidsfravær (med uke-faner) ---
export function initBulkAbsenceModal(getState, { onBulkSave }) {
  const modal = document.getElementById("bulkAbsenceModal");
  const btnOpen = document.getElementById("btnOpenBulkAbsence");
  if (!modal || !btnOpen) return;

  const ansattSel = document.getElementById("baAnsatt");
  const fromInput = document.getElementById("baFromDate");
  const toInput = document.getElementById("baToDate");
  const aarsakSel = document.getElementById("baAarsak");
  const trinnSel = document.getElementById("baTrinn");
  const notatInput = document.getElementById("baNotat");
  const tabsEl = document.getElementById("baWeekTabs");
  const bodyEl = document.getElementById("baWeekBody");
  const errEl = document.getElementById("baError");
  const sumEl = document.getElementById("baSummary");

  let draftDays = []; // [{ dato, dag, uke, fra, til, vikar, status, vikarTimer, skip }]
  let activeWeek = null;

  const close = () => {
    modal.classList.add("hidden");
    draftDays = [];
    activeWeek = null;
  };

  const showErr = (msg) => {
    errEl.textContent = msg;
    errEl.classList.toggle("hidden", !msg);
  };

  const buildDraft = () => {
    showErr("");
    const fromDate = fromInput.value;
    const toDate = toInput.value;
    const valgtAnsatt = ansattSel.value;

    if (!fromDate || !toDate || fromDate > toDate) {
      draftDays = [];
      tabsEl.innerHTML = "";
      bodyEl.innerHTML = `<p style="color:#667085;font-size:0.9rem;">Velg en gyldig fra- og til-dato.</p>`;
      sumEl.textContent = "";
      return;
    }

    const { currentYear } = getState();
    const calRows = buildCalendarRows(currentYear).filter(
      r => r.dato >= fromDate && r.dato <= toDate && !r.specialClass
    );

    // Bevar eventuelle vikarvalg som allerede er gjort i modalen
    const prevMap = new Map(draftDays.map(d => [d.dato, d]));

    draftDays = calRows.map(r => {
      const prev = prevMap.get(r.dato);
      const { fra, til } = valgtAnsatt
        ? getEmployeeDayStartEnd(valgtAnsatt, r.dato)
        : { fra: "08:30", til: r.dag.startsWith("man") ? "13:30" : "13:15" };
      const autoHrs = valgtAnsatt ? calcEmployeeDayHours(valgtAnsatt, r.dato) : 0;

      return {
        dato: r.dato,
        dag: r.dag,
        uke: r.uke,
fra: (prev && prev.fra) ? prev.fra : (fra || "08:30"),
        til: (prev && prev.til) ? prev.til : (til || (r.dag.startsWith("man") ? "13:30" : "13:15")),
        vikar: prev ? prev.vikar : "",
        status: prev ? prev.status : "Usikker",
        vikarTimer: autoHrs > 0 ? autoHrs.toFixed(2) : ""
      };
    });

    const weeks = [...new Set(draftDays.map(d => d.uke))];
    if (!weeks.includes(activeWeek)) activeWeek = weeks[0] ?? null;

    renderWeeks(weeks);
  };

  const renderWeeks = (weeks) => {
    const { vikarer } = getState();
    const sortedVikarer = [...vikarer].map(v => v.navn).sort((a, b) => a.localeCompare(b, "nb"));

    tabsEl.innerHTML = "";
    weeks.forEach(uke => {
      const countInWeek = draftDays.filter(d => d.uke === uke).length;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "ba-week-tab" + (uke === activeWeek ? " active" : "");
      btn.textContent = `Uke ${uke} (${countInWeek} d)`;
      btn.addEventListener("click", () => {
        activeWeek = uke;
        renderWeeks(weeks);
      });
      tabsEl.appendChild(btn);
    });

    const weekDays = draftDays.filter(d => d.uke === activeWeek);
    if (weekDays.length === 0) {
      bodyEl.innerHTML = `<p style="color:#667085;font-size:0.9rem;">Ingen skoledager i valgt periode.</p>`;
      sumEl.textContent = "";
      return;
    }

    bodyEl.innerHTML = `
      <div class="ba-day-row ba-header">
        <div>Dag</div>
        <div>Fra kl</div>
        <div>Til kl</div>
        <div>Vikar</div>
        <div>Status</div>
      </div>
    `;

    weekDays.forEach(day => {
      const row = document.createElement("div");
      row.className = "ba-day-row";
      row.innerHTML = `
        <div><strong>${escapeHtml(day.dag)}</strong> ${formatDateNO(day.dato)}</div>
        <input type="text" class="ba-fra" value="${escapeHtml(day.fra)}" />
        <input type="text" class="ba-til" value="${escapeHtml(day.til)}" />
        <select class="ba-vikar">
          <option value="">(Ingen vikar valgt)</option>
          ${sortedVikarer.map(n => `<option value="${escapeHtml(n)}" ${n === day.vikar ? "selected" : ""}>${escapeHtml(n)}</option>`).join("")}
        </select>
        <select class="ba-status">
          <option value="Trenger vikar" ${day.status === "Trenger vikar" ? "selected" : ""}>Trenger vikar</option>
          <option value="Funnet vikar" ${day.status === "Funnet vikar" ? "selected" : ""}>Funnet vikar</option>
          <option value="Trenger ikke vikar" ${day.status === "Trenger ikke vikar" ? "selected" : ""}>Trenger ikke vikar</option>
          <option value="Usikker" ${day.status === "Usikker" ? "selected" : ""}>Usikker</option>
        </select>
      `;

      row.querySelector(".ba-fra").addEventListener("change", (ev) => {
        day.fra = normalizeTime(ev.target.value);
      });
      row.querySelector(".ba-til").addEventListener("change", (ev) => {
        day.til = normalizeTime(ev.target.value);
      });
      const vikarSel = row.querySelector(".ba-vikar");
      const statusSel = row.querySelector(".ba-status");
      vikarSel.addEventListener("change", (ev) => {
        day.vikar = ev.target.value;
        if (day.vikar) {
          day.status = "Funnet vikar";
          statusSel.value = "Funnet vikar";
        } else if (day.status === "Funnet vikar") {
          day.status = "Trenger vikar";
          statusSel.value = "Trenger vikar";
        }
      });
      statusSel.addEventListener("change", (ev) => {
        day.status = ev.target.value;
      });

      bodyEl.appendChild(row);
    });

    const withVikar = draftDays.filter(d => d.vikar).length;
    sumEl.textContent = `${draftDays.length} skoledager totalt · ${withVikar} med vikar`;
  };

  btnOpen.addEventListener("click", () => {
    const { ansatte, currentYear } = getState();
    const sortedAnsatte = [...ansatte].map(a => a.navn).sort((a, b) => a.localeCompare(b, "nb"));

    ansattSel.innerHTML = `<option value="">Velg ansatt...</option>` +
      sortedAnsatte.map(n => `<option value="${escapeHtml(n)}">${escapeHtml(n)}</option>`).join("");
    aarsakSel.innerHTML = ARSAKER.map(a => `<option value="${escapeHtml(a)}">${escapeHtml(a)}</option>`).join("");
    aarsakSel.value = "Sykemelding";
    trinnSel.innerHTML = TRINN_VALG.map(t => `<option value="${escapeHtml(t)}">${escapeHtml(t)}</option>`).join("");

const today = new Date();
    const nextMonth = new Date(today);
    nextMonth.setMonth(nextMonth.getMonth() + 1);

    const fmtDate = (d) => {
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, "0");
      const day = String(d.getDate()).padStart(2, "0");
      return `${y}-${m}-${day}`;
    };

    fromInput.value = fmtDate(today);
    toInput.value = fmtDate(nextMonth);

    notatInput.value = "";
    draftDays = [];
    activeWeek = null;
    showErr("");
    buildDraft();
    modal.classList.remove("hidden");
  });

  ansattSel.addEventListener("change", () => {
    const { ansatte } = getState();
    const found = ansatte.find(a => a.navn === ansattSel.value);
    if (found && found.trinn) trinnSel.value = found.trinn;
    // Nullstill tider så ny ansatt får sine egne tider fra schedules.js
    draftDays = draftDays.map(d => ({ ...d, fra: "", til: "" }));
    buildDraft();
  });
  fromInput.addEventListener("change", buildDraft);
  toInput.addEventListener("change", buildDraft);

  document.getElementById("btnCloseBulkAbsence")?.addEventListener("click", close);
  document.getElementById("btnCancelBulkAbsence")?.addEventListener("click", close);
  modal.addEventListener("click", (ev) => { if (ev.target === modal) close(); });

  document.getElementById("btnSaveBulkAbsence")?.addEventListener("click", () => {
    const { ansatte } = getState();
    const valgtAnsatt = ansattSel.value;
    if (!valgtAnsatt) {
      showErr("Velg hvem som er fraværende før du lagrer.");
      return;
    }
    if (draftDays.length === 0) {
      showErr("Ingen skoledager valgt i perioden.");
      return;
    }

    const found = ansatte.find(a => a.navn === valgtAnsatt);
    const newEntries = draftDays.map(day => ({
      id: crypto.randomUUID(),
      dato: day.dato,
      ansatt: valgtAnsatt,
      stilling: found?.stilling || "",
      fra: day.fra,
      til: day.til,
      trinn: trinnSel.value || found?.trinn || "",
      aarsak: aarsakSel.value || "Sykemelding",
      status: day.status,
      vikar: day.vikar,
      vikarTimer: day.vikarTimer,
      timeplan: "",
      notat: notatInput.value.trim()
    }));

    onBulkSave(newEntries);
    close();
  });
}