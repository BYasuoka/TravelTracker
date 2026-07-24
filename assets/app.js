const STORAGE_KEY = "travelTracker.entries.v1";
const SETTINGS_KEY = "travelTracker.settings.v1";
const CANONICAL_CSV_PATH = "./data/travel-log.csv";
const CSV_COLUMNS = [
  "entry_id",
  "trip_id",
  "state",
  "customer",
  "project_name",
  "work_date",
  "trip_start_date",
  "trip_end_date",
  "hours_worked",
  "regular_hours",
  "overtime_hours",
  "regular_rate",
  "overtime_rate",
  "gross_pay",
  "quarter",
  "year",
  "notes",
  "created_at",
  "updated_at",
];

const DEFAULT_SETTINGS = {
  dailyRegularHoursLimit: 8,
  defaultOvertimeMultiplier: 1.5,
  currencyCode: "USD",
};

const els = {
  entryForm: document.querySelector("#entry-form"),
  settingsForm: document.querySelector("#settings-form"),
  filterForm: document.querySelector("#filter-form"),
  metricsGrid: document.querySelector("#metrics-grid"),
  stateSummary: document.querySelector("#state-summary"),
  quarterSummary: document.querySelector("#quarter-summary"),
  entriesTableBody: document.querySelector("#entries-table-body"),
  cpaSummary: document.querySelector("#cpa-summary"),
  overtimeMode: document.querySelector("#overtime_mode"),
  overtimeMultiplierField: document.querySelector("#overtime-multiplier-field"),
  overtimeRateField: document.querySelector("#overtime-rate-field"),
  bulkAdd: document.querySelector("#bulk_add"),
  bulkFields: document.querySelector("#bulk-fields"),
  filterState: document.querySelector("#filter-state"),
  filterQuarter: document.querySelector("#filter-quarter"),
  filterCustomer: document.querySelector("#filter-customer"),
  filterStart: document.querySelector("#filter-start"),
  filterEnd: document.querySelector("#filter-end"),
  importCsv: document.querySelector("#import-csv"),
  loadRepoData: document.querySelector("#load-repo-data"),
  clearAllEntries: document.querySelector("#clear-all-entries"),
  mobileEntryCards: document.querySelector("#mobile-entry-cards"),
};

const state = {
  entries: [],
  filters: {
    state: "",
    quarter: "",
    customer: "",
    startDate: "",
    endDate: "",
  },
  settings: loadSettings(),
};

init();

async function init() {
  hydrateSettingsForm();
  bindEvents();
  await loadInitialEntries();
  render();
}

function bindEvents() {
  els.entryForm.addEventListener("submit", handleEntrySubmit);
  els.settingsForm.addEventListener("submit", handleSettingsSubmit);
  els.filterForm.addEventListener("input", handleFilterChange);
  els.overtimeMode.addEventListener("change", syncOvertimeModeUI);
  els.bulkAdd.addEventListener("change", syncBulkUI);
  document.querySelector("#reset-form").addEventListener("click", resetEntryForm);
  document.querySelector("#clear-filters").addEventListener("click", resetFilters);
  document.querySelector("#export-csv").addEventListener("click", exportEntriesCsv);
  document.querySelector("#export-summary").addEventListener("click", exportQuarterlySummaryCsv);
  els.importCsv.addEventListener("change", handleImportCsv);
  els.clearAllEntries.addEventListener("click", clearAllEntries);
  els.loadRepoData.addEventListener("click", async () => {
    const repoEntries = await loadEntriesFromRepo();
    state.entries = repoEntries;
    persistEntries();
    render(repoEntries.length ? "Reloaded entries from repo CSV." : "Repo CSV is empty. Working copy cleared.");
  });
  document.body.addEventListener("click", handleTableActions);
  syncOvertimeModeUI();
  syncBulkUI();
}

async function loadInitialEntries() {
  const storedEntries = localStorage.getItem(STORAGE_KEY);
  if (storedEntries) {
    state.entries = sanitizeEntries(JSON.parse(storedEntries));
    return;
  }

  state.entries = await loadEntriesFromRepo();
  persistEntries();
}

async function loadEntriesFromRepo() {
  try {
    const response = await fetch(CANONICAL_CSV_PATH, { cache: "no-store" });
    if (!response.ok) {
      return [];
    }
    const csvText = await response.text();
    return parseCsv(csvText).map(normalizeImportedEntry).filter(Boolean);
  } catch (_error) {
    return [];
  }
}

function handleEntrySubmit(event) {
  event.preventDefault();
  const formData = new FormData(els.entryForm);
  const formValues = Object.fromEntries(formData.entries());
  const validationMessage = validateEntryInput(formValues);

  if (validationMessage) {
    renderWarning(validationMessage);
    return;
  }

  const nowIso = new Date().toISOString();
  const editingEntryId = document.querySelector("#editing-entry-id").value.trim();
  if (editingEntryId && formValues.bulk_add === "on") {
    renderWarning("Bulk add is only available for new entries. Duplicate a trip first if you want to generate a new range.");
    return;
  }
  const entriesToSave = buildEntriesFromForm(formValues).map((entry) =>
    finalizeEntry({
      ...entry,
      entry_id: editingEntryId || crypto.randomUUID(),
      created_at: editingEntryId ? getExistingCreatedAt(editingEntryId) : nowIso,
      updated_at: nowIso,
    })
  );

  if (editingEntryId) {
    state.entries = state.entries.filter((entry) => entry.entry_id !== editingEntryId);
  }

  state.entries = [...state.entries, ...entriesToSave].sort(sortEntries);
  persistEntries();
  resetEntryForm();
  render(`${entriesToSave.length} entr${entriesToSave.length === 1 ? "y" : "ies"} saved.`);
}

function getExistingCreatedAt(entryId) {
  return state.entries.find((entry) => entry.entry_id === entryId)?.created_at || new Date().toISOString();
}

function buildEntriesFromForm(formValues) {
  const stateCode = formValues.state.trim().toUpperCase();
  const customer = formValues.customer.trim();
  const projectName = formValues.project_name.trim();
  const tripStartDate = formValues.trip_start_date;
  const tripEndDate = formValues.trip_end_date;
  const workDates = formValues.bulk_add === "on"
    ? buildDateRange(formValues.range_start, formValues.range_end, formValues.include_weekends === "true")
    : [formValues.work_date];

  const regularRate = toNumber(formValues.regular_rate);
  const overtimeRate = formValues.overtime_mode === "direct"
    ? toNumber(formValues.overtime_rate)
    : regularRate * toNumber(formValues.overtime_multiplier || state.settings.defaultOvertimeMultiplier);

  const tripId = buildTripId(stateCode, customer, projectName, tripStartDate, tripEndDate);

  return workDates.map((workDate) => ({
    trip_id: tripId,
    state: stateCode,
    customer,
    project_name: projectName,
    work_date: workDate,
    trip_start_date: tripStartDate,
    trip_end_date: tripEndDate,
    hours_worked: toNumber(formValues.hours_worked),
    regular_rate: regularRate,
    overtime_rate: overtimeRate,
    notes: formValues.notes.trim(),
  }));
}

function finalizeEntry(baseEntry) {
  const regularHours = Math.min(baseEntry.hours_worked, state.settings.dailyRegularHoursLimit);
  const overtimeHours = Math.max(0, baseEntry.hours_worked - state.settings.dailyRegularHoursLimit);
  const grossPay = (regularHours * baseEntry.regular_rate) + (overtimeHours * baseEntry.overtime_rate);
  const workDate = new Date(`${baseEntry.work_date}T12:00:00`);

  return {
    ...baseEntry,
    regular_hours: roundMoney(regularHours),
    overtime_hours: roundMoney(overtimeHours),
    gross_pay: roundMoney(grossPay),
    quarter: `Q${Math.floor(workDate.getMonth() / 3) + 1}`,
    year: String(workDate.getFullYear()),
  };
}

function handleSettingsSubmit(event) {
  event.preventDefault();
  state.settings = {
    dailyRegularHoursLimit: toNumber(document.querySelector("#daily_regular_hours_limit").value),
    defaultOvertimeMultiplier: toNumber(document.querySelector("#default_overtime_multiplier").value),
    currencyCode: document.querySelector("#currency_code").value,
  };
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(state.settings));
  state.entries = state.entries.map(finalizeEntry);
  persistEntries();
  render("Settings saved and all calculations refreshed.");
}

function handleFilterChange() {
  state.filters = {
    state: els.filterState.value,
    quarter: els.filterQuarter.value,
    customer: els.filterCustomer.value,
    startDate: els.filterStart.value,
    endDate: els.filterEnd.value,
  };
  render();
}

function handleImportCsv(event) {
  const file = event.target.files?.[0];
  if (!file) {
    return;
  }

  file.text().then((text) => {
    const importedEntries = parseCsv(text).map(normalizeImportedEntry).filter(Boolean);
    if (!importedEntries.length) {
      renderWarning("No valid entries were found in that CSV file.");
      return;
    }
    state.entries = importedEntries.sort(sortEntries);
    persistEntries();
    render(`Imported ${importedEntries.length} entr${importedEntries.length === 1 ? "y" : "ies"} from CSV.`);
  }).finally(() => {
    event.target.value = "";
  });
}

function handleTableActions(event) {
  const target = event.target;
  if (!(target instanceof HTMLElement)) {
    return;
  }

  const entryId = target.dataset.entryId;
  if (!entryId) {
    return;
  }

  if (target.dataset.action === "delete") {
    state.entries = state.entries.filter((entry) => entry.entry_id !== entryId);
    persistEntries();
    render("Entry deleted.");
    return;
  }

  const entry = state.entries.find((item) => item.entry_id === entryId);
  if (!entry) {
    return;
  }

  if (target.dataset.action === "edit") {
    populateForm(entry);
    window.scrollTo({ top: 0, behavior: "smooth" });
    return;
  }

  if (target.dataset.action === "duplicate") {
    populateForm(entry, { duplicate: true });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
}

function render(statusMessage = "") {
  clearStatus();
  if (statusMessage) {
    showStatus(statusMessage);
  }

  const filteredEntries = getFilteredEntries();
  renderFilterOptions();
  renderMetrics(filteredEntries);
  renderStateSummary(filteredEntries);
  renderQuarterSummary(filteredEntries);
  renderEntriesTable(filteredEntries);
  renderMobileEntries(filteredEntries);
  renderCpaSummary(filteredEntries);
}

function renderWarning(message) {
  clearStatus();
  showStatus(message, true);
}

function renderFilterOptions() {
  populateSelect(els.filterState, uniqueValues(state.entries.map((entry) => entry.state)), "All states");
  populateSelect(els.filterQuarter, uniqueValues(state.entries.map((entry) => `${entry.year} ${entry.quarter}`)), "All quarters");
  populateSelect(els.filterCustomer, uniqueValues(state.entries.map((entry) => entry.customer)), "All customers");
  els.filterState.value = state.filters.state;
  els.filterQuarter.value = state.filters.quarter;
  els.filterCustomer.value = state.filters.customer;
  els.filterStart.value = state.filters.startDate;
  els.filterEnd.value = state.filters.endDate;
}

function renderMetrics(entries) {
  const totals = entries.reduce((acc, entry) => {
    acc.regularHours += toNumber(entry.regular_hours);
    acc.overtimeHours += toNumber(entry.overtime_hours);
    acc.grossPay += toNumber(entry.gross_pay);
    return acc;
  }, { regularHours: 0, overtimeHours: 0, grossPay: 0 });

  const cards = [
    ["Entries", entries.length.toString()],
    ["Regular hours", formatNumber(totals.regularHours)],
    ["Overtime hours", formatNumber(totals.overtimeHours)],
    ["Total gross pay", formatCurrency(totals.grossPay)],
  ];

  els.metricsGrid.innerHTML = cards.map(([label, value]) => `
    <article class="metric-card">
      <span>${escapeHtml(label)}</span>
      <strong>${escapeHtml(value)}</strong>
    </article>
  `).join("");
}

function renderStateSummary(entries) {
  const byState = aggregateBy(entries, (entry) => entry.state);
  els.stateSummary.innerHTML = renderSummaryTable(byState, "state");
}

function renderQuarterSummary(entries) {
  const byQuarter = aggregateBy(entries, (entry) => `${entry.year} ${entry.quarter}`);
  els.quarterSummary.innerHTML = renderSummaryTable(byQuarter, "quarter");
}

function renderEntriesTable(entries) {
  if (!entries.length) {
    els.entriesTableBody.innerHTML = `<tr><td colspan="12">${emptyStateMarkup()}</td></tr>`;
    return;
  }

  const tripGrossMap = new Map();
  for (const entry of state.entries) {
    const currentValue = tripGrossMap.get(entry.trip_id) || 0;
    tripGrossMap.set(entry.trip_id, currentValue + toNumber(entry.gross_pay));
  }

  els.entriesTableBody.innerHTML = entries.map((entry) => `
    <tr>
      <td>${escapeHtml(entry.work_date)}</td>
      <td>${escapeHtml(entry.state)}</td>
      <td>${escapeHtml(entry.customer)}</td>
      <td>${escapeHtml(entry.project_name)}</td>
      <td>${formatNumber(entry.hours_worked)}</td>
      <td>${formatNumber(entry.regular_hours)}</td>
      <td>${formatNumber(entry.overtime_hours)}</td>
      <td>${formatCurrency(entry.regular_rate)}</td>
      <td>${formatCurrency(entry.overtime_rate)}</td>
      <td>${formatCurrency(entry.gross_pay)}</td>
      <td>
        <div>${escapeHtml(entry.trip_id)}</div>
        <div class="summary-meta">Trip total ${formatCurrency(tripGrossMap.get(entry.trip_id) || 0)}</div>
      </td>
      <td>
        <div class="row-actions">
          <button class="row-link" data-action="edit" data-entry-id="${entry.entry_id}">Edit</button>
          <button class="row-link" data-action="duplicate" data-entry-id="${entry.entry_id}">Duplicate</button>
          <button class="row-link" data-action="delete" data-entry-id="${entry.entry_id}">Delete</button>
        </div>
      </td>
    </tr>
  `).join("");
}

function renderMobileEntries(entries) {
  if (!entries.length) {
    els.mobileEntryCards.innerHTML = emptyStateMarkup();
    return;
  }

  const tripGrossMap = new Map();
  for (const entry of state.entries) {
    const currentValue = tripGrossMap.get(entry.trip_id) || 0;
    tripGrossMap.set(entry.trip_id, currentValue + toNumber(entry.gross_pay));
  }

  els.mobileEntryCards.innerHTML = entries.map((entry) => `
    <article class="entry-card">
      <div class="entry-card-header">
        <div>
          <h3 class="entry-card-title">${escapeHtml(entry.customer)}</h3>
          <div class="entry-card-subtitle">${escapeHtml(entry.project_name)} • ${escapeHtml(entry.state)} • ${escapeHtml(entry.work_date)}</div>
        </div>
        <div class="entry-card-pay">
          <span>Daily gross</span>
          <strong>${formatCurrency(entry.gross_pay)}</strong>
        </div>
      </div>
      <div class="entry-card-grid">
        <div><span>Hours</span><strong>${formatNumber(entry.hours_worked)}</strong></div>
        <div><span>Regular / OT</span><strong>${formatNumber(entry.regular_hours)} / ${formatNumber(entry.overtime_hours)}</strong></div>
        <div><span>Regular rate</span><strong>${formatCurrency(entry.regular_rate)}</strong></div>
        <div><span>OT rate</span><strong>${formatCurrency(entry.overtime_rate)}</strong></div>
        <div><span>Trip dates</span><strong>${escapeHtml(entry.trip_start_date)} to ${escapeHtml(entry.trip_end_date)}</strong></div>
        <div><span>Trip total</span><strong>${formatCurrency(tripGrossMap.get(entry.trip_id) || 0)}</strong></div>
      </div>
      ${entry.notes ? `<div class="entry-card-notes">${escapeHtml(entry.notes)}</div>` : ""}
      <div class="row-actions">
        <button class="row-link" data-action="edit" data-entry-id="${entry.entry_id}">Edit</button>
        <button class="row-link" data-action="duplicate" data-entry-id="${entry.entry_id}">Duplicate</button>
        <button class="row-link" data-action="delete" data-entry-id="${entry.entry_id}">Delete</button>
      </div>
    </article>
  `).join("");
}

function renderCpaSummary(entries) {
  if (!entries.length) {
    els.cpaSummary.innerHTML = emptyStateMarkup();
    return;
  }

  const grouped = new Map();
  for (const entry of entries) {
    const key = `${entry.year}-${entry.quarter}-${entry.state}-${entry.customer}`;
    if (!grouped.has(key)) {
      grouped.set(key, {
        year: entry.year,
        quarter: entry.quarter,
        state: entry.state,
        customer: entry.customer,
        regularHours: 0,
        overtimeHours: 0,
        grossPay: 0,
        entryCount: 0,
      });
    }
    const bucket = grouped.get(key);
    bucket.regularHours += toNumber(entry.regular_hours);
    bucket.overtimeHours += toNumber(entry.overtime_hours);
    bucket.grossPay += toNumber(entry.gross_pay);
    bucket.entryCount += 1;
  }

  const rows = Array.from(grouped.values()).sort((a, b) =>
    `${a.year}-${a.quarter}-${a.state}-${a.customer}`.localeCompare(`${b.year}-${b.quarter}-${b.state}-${b.customer}`)
  );

  els.cpaSummary.innerHTML = `
    <div class="table-wrap">
      <table class="summary-table">
        <thead>
          <tr>
            <th>Year</th>
            <th>Quarter</th>
            <th>State</th>
            <th>Customer</th>
            <th>Entry count</th>
            <th>Regular hours</th>
            <th>OT hours</th>
            <th>Gross pay</th>
          </tr>
        </thead>
        <tbody>
          ${rows.map((row) => `
            <tr>
              <td>${escapeHtml(row.year)}</td>
              <td>${escapeHtml(row.quarter)}</td>
              <td>${escapeHtml(row.state)}</td>
              <td>${escapeHtml(row.customer)}</td>
              <td>${row.entryCount}</td>
              <td>${formatNumber(row.regularHours)}</td>
              <td>${formatNumber(row.overtimeHours)}</td>
              <td>${formatCurrency(row.grossPay)}</td>
            </tr>
          `).join("")}
        </tbody>
      </table>
    </div>
  `;
}

function renderSummaryTable(summaryMap, label) {
  if (!summaryMap.size) {
    return emptyStateMarkup();
  }

  const rows = Array.from(summaryMap.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  return `
    <table class="summary-table">
      <thead>
        <tr>
          <th>${escapeHtml(capitalize(label))}</th>
          <th>Entries</th>
          <th>Regular hours</th>
          <th>OT hours</th>
          <th>Gross pay</th>
        </tr>
      </thead>
      <tbody>
        ${rows.map(([name, totals]) => `
          <tr>
            <td>${escapeHtml(name)}</td>
            <td>${totals.entryCount}</td>
            <td>${formatNumber(totals.regularHours)}</td>
            <td>${formatNumber(totals.overtimeHours)}</td>
            <td>${formatCurrency(totals.grossPay)}</td>
          </tr>
        `).join("")}
      </tbody>
    </table>
  `;
}

function getFilteredEntries() {
  return state.entries.filter((entry) => {
    const quarterLabel = `${entry.year} ${entry.quarter}`;
    if (state.filters.state && entry.state !== state.filters.state) {
      return false;
    }
    if (state.filters.quarter && quarterLabel !== state.filters.quarter) {
      return false;
    }
    if (state.filters.customer && entry.customer !== state.filters.customer) {
      return false;
    }
    if (state.filters.startDate && entry.work_date < state.filters.startDate) {
      return false;
    }
    if (state.filters.endDate && entry.work_date > state.filters.endDate) {
      return false;
    }
    return true;
  }).sort(sortEntries);
}

function exportEntriesCsv() {
  downloadCsv("travel-log-export.csv", entriesToCsv(state.entries));
}

function exportQuarterlySummaryCsv() {
  const rows = [["year", "quarter", "state", "customer", "entry_count", "regular_hours", "overtime_hours", "gross_pay"]];
  const entries = getFilteredEntries();
  const grouped = new Map();

  for (const entry of entries) {
    const key = `${entry.year}-${entry.quarter}-${entry.state}-${entry.customer}`;
    if (!grouped.has(key)) {
      grouped.set(key, [entry.year, entry.quarter, entry.state, entry.customer, 0, 0, 0, 0]);
    }
    const row = grouped.get(key);
    row[4] += 1;
    row[5] += toNumber(entry.regular_hours);
    row[6] += toNumber(entry.overtime_hours);
    row[7] += toNumber(entry.gross_pay);
  }

  for (const row of grouped.values()) {
    rows.push([
      row[0],
      row[1],
      row[2],
      row[3],
      String(row[4]),
      numberToCsv(row[5]),
      numberToCsv(row[6]),
      numberToCsv(row[7]),
    ]);
  }

  downloadCsv("travel-log-quarterly-summary.csv", rows.map(csvSerializeRow).join("\n"));
}

function resetEntryForm() {
  els.entryForm.reset();
  document.querySelector("#editing-entry-id").value = "";
  document.querySelector("#overtime_multiplier").value = state.settings.defaultOvertimeMultiplier;
  syncOvertimeModeUI();
  syncBulkUI();
}

function resetFilters() {
  state.filters = { state: "", quarter: "", customer: "", startDate: "", endDate: "" };
  render();
}

function clearAllEntries() {
  const confirmed = window.confirm("Clear all currently loaded entries from this browser? This will not change the repo CSV until you sync and commit it.");
  if (!confirmed) {
    return;
  }
  state.entries = [];
  persistEntries();
  render("All browser-stored entries cleared.");
}

function populateForm(entry, options = {}) {
  document.querySelector("#editing-entry-id").value = options.duplicate ? "" : entry.entry_id;
  document.querySelector("#state").value = entry.state;
  document.querySelector("#customer").value = entry.customer;
  document.querySelector("#project_name").value = entry.project_name;
  document.querySelector("#trip_start_date").value = entry.trip_start_date;
  document.querySelector("#trip_end_date").value = entry.trip_end_date;
  document.querySelector("#work_date").value = entry.work_date;
  document.querySelector("#hours_worked").value = entry.hours_worked;
  document.querySelector("#regular_rate").value = entry.regular_rate;
  document.querySelector("#overtime_mode").value = "direct";
  document.querySelector("#overtime_rate").value = entry.overtime_rate;
  document.querySelector("#overtime_multiplier").value = state.settings.defaultOvertimeMultiplier;
  document.querySelector("#notes").value = entry.notes || "";
  document.querySelector("#bulk_add").checked = false;
  syncOvertimeModeUI();
  syncBulkUI();
}

function hydrateSettingsForm() {
  document.querySelector("#daily_regular_hours_limit").value = state.settings.dailyRegularHoursLimit;
  document.querySelector("#default_overtime_multiplier").value = state.settings.defaultOvertimeMultiplier;
  document.querySelector("#currency_code").value = state.settings.currencyCode;
  document.querySelector("#overtime_multiplier").value = state.settings.defaultOvertimeMultiplier;
}

function syncOvertimeModeUI() {
  const mode = document.querySelector("#overtime_mode").value;
  els.overtimeMultiplierField.classList.toggle("is-hidden", mode !== "multiplier");
  els.overtimeRateField.classList.toggle("is-hidden", mode !== "direct");
}

function syncBulkUI() {
  const isBulkMode = document.querySelector("#bulk_add").checked;
  els.bulkFields.classList.toggle("is-hidden", !isBulkMode);
  if (!isBulkMode) {
    return;
  }

  const tripStartDate = document.querySelector("#trip_start_date").value;
  const tripEndDate = document.querySelector("#trip_end_date").value;
  const rangeStart = document.querySelector("#range_start");
  const rangeEnd = document.querySelector("#range_end");

  if (tripStartDate && !rangeStart.value) {
    rangeStart.value = tripStartDate;
  }

  if (tripEndDate && !rangeEnd.value) {
    rangeEnd.value = tripEndDate;
  }
}

function persistEntries() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state.entries));
}

function loadSettings() {
  try {
    const parsed = JSON.parse(localStorage.getItem(SETTINGS_KEY) || "{}");
    return { ...DEFAULT_SETTINGS, ...parsed };
  } catch (_error) {
    return { ...DEFAULT_SETTINGS };
  }
}

function validateEntryInput(values) {
  const requiredTripDates = [values.trip_start_date, values.trip_end_date];
  if (requiredTripDates.some((value) => !value)) {
    return "Trip start date and trip end date are required.";
  }
  if (values.trip_end_date < values.trip_start_date) {
    return "Trip end date cannot be earlier than trip start date.";
  }
  if (toNumber(values.hours_worked) <= 0 || toNumber(values.hours_worked) > 24) {
    return "Hours worked must be more than 0 and no more than 24.";
  }
  if (toNumber(values.regular_rate) < 0) {
    return "Regular rate must be zero or greater.";
  }
  if (values.overtime_mode === "direct" && toNumber(values.overtime_rate) < 0) {
    return "Direct overtime rate must be zero or greater.";
  }
  if (values.bulk_add === "on") {
    if (!values.range_start || !values.range_end) {
      return "Bulk entry requires a range start and range end date.";
    }
    if (values.range_end < values.range_start) {
      return "Bulk range end date cannot be earlier than the start date.";
    }
    if (values.range_start < values.trip_start_date || values.range_end > values.trip_end_date) {
      return "Bulk date range must stay inside the trip date range.";
    }
  } else {
    if (!values.work_date) {
      return "Work date is required for a single entry.";
    }
    if (values.work_date < values.trip_start_date || values.work_date > values.trip_end_date) {
      return "Work date must fall inside the trip date range.";
    }
  }
  return "";
}

function normalizeImportedEntry(row) {
  if (!row.entry_id || !row.work_date) {
    return null;
  }

  return sanitizeEntry(finalizeEntry({
    entry_id: row.entry_id,
    trip_id: row.trip_id || buildTripId(row.state, row.customer, row.project_name, row.trip_start_date, row.trip_end_date),
    state: (row.state || "").toUpperCase(),
    customer: row.customer || "",
    project_name: row.project_name || "",
    work_date: row.work_date,
    trip_start_date: row.trip_start_date || row.work_date,
    trip_end_date: row.trip_end_date || row.work_date,
    hours_worked: toNumber(row.hours_worked),
    regular_rate: toNumber(row.regular_rate),
    overtime_rate: toNumber(row.overtime_rate),
    notes: row.notes || "",
    created_at: row.created_at || new Date().toISOString(),
    updated_at: row.updated_at || new Date().toISOString(),
  }));
}

function sanitizeEntries(entries) {
  return entries.map(sanitizeEntry).sort(sortEntries);
}

function sanitizeEntry(entry) {
  return {
    ...entry,
    state: (entry.state || "").toUpperCase(),
    customer: entry.customer || "",
    project_name: entry.project_name || "",
    notes: entry.notes || "",
    hours_worked: toNumber(entry.hours_worked),
    regular_hours: toNumber(entry.regular_hours),
    overtime_hours: toNumber(entry.overtime_hours),
    regular_rate: toNumber(entry.regular_rate),
    overtime_rate: toNumber(entry.overtime_rate),
    gross_pay: toNumber(entry.gross_pay),
  };
}

function entriesToCsv(entries) {
  const rows = [CSV_COLUMNS];
  for (const entry of entries.sort(sortEntries)) {
    rows.push(CSV_COLUMNS.map((column) => {
      if (["hours_worked", "regular_hours", "overtime_hours", "regular_rate", "overtime_rate", "gross_pay"].includes(column)) {
        return numberToCsv(entry[column]);
      }
      return entry[column] ?? "";
    }));
  }
  return rows.map(csvSerializeRow).join("\n");
}

function aggregateBy(entries, groupFn) {
  const grouped = new Map();
  for (const entry of entries) {
    const key = groupFn(entry);
    if (!grouped.has(key)) {
      grouped.set(key, { entryCount: 0, regularHours: 0, overtimeHours: 0, grossPay: 0 });
    }
    const bucket = grouped.get(key);
    bucket.entryCount += 1;
    bucket.regularHours += toNumber(entry.regular_hours);
    bucket.overtimeHours += toNumber(entry.overtime_hours);
    bucket.grossPay += toNumber(entry.gross_pay);
  }
  return grouped;
}

function populateSelect(selectEl, values, firstLabel) {
  const currentValue = selectEl.value;
  selectEl.innerHTML = `<option value="">${escapeHtml(firstLabel)}</option>${values.map((value) => `
    <option value="${escapeAttribute(value)}">${escapeHtml(value)}</option>
  `).join("")}`;
  selectEl.value = currentValue || "";
}

function buildDateRange(startDate, endDate, includeWeekends) {
  const dates = [];
  const cursor = new Date(`${startDate}T12:00:00`);
  const finalDate = new Date(`${endDate}T12:00:00`);

  while (cursor <= finalDate) {
    const day = cursor.getDay();
    if (includeWeekends || (day !== 0 && day !== 6)) {
      dates.push(cursor.toISOString().slice(0, 10));
    }
    cursor.setDate(cursor.getDate() + 1);
  }

  return dates;
}

function buildTripId(stateCode, customer, projectName, tripStartDate, tripEndDate) {
  const slugParts = [stateCode, customer, projectName]
    .join("-")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 36);
  return `${tripStartDate}-${tripEndDate}-${slugParts}`;
}

function parseCsv(csvText) {
  const rows = [];
  let current = "";
  let row = [];
  let inQuotes = false;

  for (let i = 0; i < csvText.length; i += 1) {
    const char = csvText[i];
    const nextChar = csvText[i + 1];

    if (char === "\"") {
      if (inQuotes && nextChar === "\"") {
        current += "\"";
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === "," && !inQuotes) {
      row.push(current);
      current = "";
    } else if ((char === "\n" || char === "\r") && !inQuotes) {
      if (char === "\r" && nextChar === "\n") {
        i += 1;
      }
      row.push(current);
      if (row.some((cell) => cell !== "")) {
        rows.push(row);
      }
      row = [];
      current = "";
    } else {
      current += char;
    }
  }

  if (current || row.length) {
    row.push(current);
    rows.push(row);
  }

  const [header = [], ...bodyRows] = rows;
  return bodyRows.map((bodyRow) => Object.fromEntries(header.map((key, index) => [key, bodyRow[index] ?? ""])));
}

function csvSerializeRow(row) {
  return row.map((cell) => {
    const stringValue = String(cell ?? "");
    if (/[",\n]/.test(stringValue)) {
      return `"${stringValue.replace(/"/g, "\"\"")}"`;
    }
    return stringValue;
  }).join(",");
}

function downloadCsv(filename, csvText) {
  const blob = new Blob([csvText], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

function showStatus(message, isWarning = false) {
  const banner = document.createElement("div");
  banner.className = isWarning ? "status-banner warning-banner" : "status-banner";
  banner.textContent = message;
  document.querySelector(".content-column").prepend(banner);
}

function clearStatus() {
  document.querySelectorAll(".status-banner").forEach((node) => node.remove());
}

function emptyStateMarkup() {
  return document.querySelector("#empty-state-template").innerHTML;
}

function sortEntries(a, b) {
  return `${a.work_date}-${a.entry_id}`.localeCompare(`${b.work_date}-${b.entry_id}`);
}

function uniqueValues(values) {
  return [...new Set(values.filter(Boolean))].sort((a, b) => a.localeCompare(b));
}

function toNumber(value) {
  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function roundMoney(value) {
  return Number.parseFloat(value.toFixed(2));
}

function numberToCsv(value) {
  return roundMoney(toNumber(value)).toFixed(2);
}

function formatNumber(value) {
  return new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(toNumber(value));
}

function formatCurrency(value) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: state.settings.currencyCode,
  }).format(toNumber(value));
}

function capitalize(value) {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll("\"", "&quot;")
    .replaceAll("'", "&#39;");
}

function escapeAttribute(value) {
  return escapeHtml(value);
}
