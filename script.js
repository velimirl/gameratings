(function () {
  "use strict";

  const STORAGE_KEY = "gameRatings.v1";
  const PENDING_KEY = "gameRatings.pendingChanges.v1";
  const SORT_KEY = "gameRatings.sort.v1";
  const VALID_RATINGS = new Set(
    Array.from({ length: 19 }, function (_, index) {
      return (index + 2) / 2;
    }),
  );

  const collator = new Intl.Collator(undefined, {
    sensitivity: "base",
    numeric: true,
  });

  const elements = {
    addButton: document.getElementById("add-game"),
    importButton: document.getElementById("import-json"),
    exportButton: document.getElementById("export-json"),
    importFile: document.getElementById("import-file"),
    search: document.getElementById("search"),
    sort: document.getElementById("sort"),
    pageSize: document.getElementById("page-size"),
    status: document.getElementById("status"),
    exportNote: document.getElementById("export-note"),
    toast: document.getElementById("toast"),
    statTotal: document.getElementById("stat-total"),
    statAverage: document.getElementById("stat-average"),
    statUnrated: document.getElementById("stat-unrated"),
    yearStats: document.getElementById("year-stats"),
    yearStatTotal: document.getElementById("year-stat-total"),
    yearStatAverage: document.getElementById("year-stat-average"),
    yearStatUnrated: document.getElementById("year-stat-unrated"),
    yearStatLabel: document.getElementById("year-stat-label"),
    tableBody: document.getElementById("games-body"),
    totalGamesToggle: document.getElementById("total-games-toggle"),
    ratingChartPanel: document.getElementById("rating-chart-panel"),
    closeRatingChart: document.getElementById("close-rating-chart"),
    chartContainer: document.getElementById("rating-chart-container"),
    ratingChart: document.getElementById("rating-chart"),
    chartGrid: document.getElementById("chart-grid"),
    chartLabels: document.getElementById("chart-labels"),
    chartLines: document.getElementById("chart-lines"),
    chartPoints: document.getElementById("chart-points"),
    chartHoverLine: document.getElementById("chart-hover-line"),
    chartHoverPoint: document.getElementById("chart-hover-point"),
    chartTooltip: document.getElementById("chart-tooltip"),
    chartTooltipYear: document.getElementById("chart-tooltip-year"),
    chartTooltipRating: document.getElementById("chart-tooltip-rating"),
    chartTooltipCount: document.getElementById("chart-tooltip-count"),
    chartEmpty: document.getElementById("chart-empty"),
    chartHit: document.getElementById("chart-hit"),
    paginationBottom: document.getElementById("pagination-bottom"),
    prevPage: document.getElementById("prev-page"),
    nextPage: document.getElementById("next-page"),
    rangeInfo: document.getElementById("range-info"),
    pageNumbers: document.getElementById("page-numbers"),
    dialog: document.getElementById("game-dialog"),
    form: document.getElementById("game-form"),
    dialogTitle: document.getElementById("dialog-title"),
    nameInput: document.getElementById("game-name"),
    yearInput: document.getElementById("game-year"),
    starRating: document.getElementById("star-rating"),
    stars: document.getElementById("stars"),
    ratingValue: document.getElementById("rating-value"),
    idInput: document.getElementById("game-id"),
    cancelButton: document.getElementById("cancel-game"),
    infoDialog: document.getElementById("info-dialog"),
    infoName: document.getElementById("info-name"),
    infoYear: document.getElementById("info-year"),
    infoRating: document.getElementById("info-rating"),
    infoDate: document.getElementById("info-date"),
    editFromInfo: document.getElementById("edit-from-info"),
    deleteFromInfo: document.getElementById("delete-from-info"),
    closeInfo: document.getElementById("close-info"),
    closeInfoIcon: document.getElementById("close-info-icon"),
    deleteDialog: document.getElementById("delete-dialog"),
    deleteGameName: document.getElementById("delete-game-name"),
    deleteConfirmInput: document.getElementById("delete-confirm-input"),
    cancelDelete: document.getElementById("cancel-delete"),
    confirmDelete: document.getElementById("confirm-delete"),
  };

  const state = {
    games: [],
    query: "",
    sort: elements.sort.value,
    pageSize: Number(elements.pageSize.value),
    currentPage: 1,
    visibleGames: [],
    pendingChanges: 0,
  };

  let searchTimer = null;
  let importInProgress = false;
  let infoGameId = null;
  let pendingDeleteId = null;
  let pendingInfoIdAfterEdit = null;
  let selectedRating = null;
  let hoverRating = null;
  let toastTimer = null;
  let toastHideTimer = null;

  function plural(count, singular, pluralForm) {
    return (
      count + " " + (count === 1 ? singular : pluralForm || singular + "s")
    );
  }

  function setMessage(message, isError) {
    elements.status.textContent = message;
    elements.status.classList.toggle("error", Boolean(isError));
  }

  function loadPendingChanges() {
    try {
      const raw = localStorage.getItem(PENDING_KEY);
      if (raw === null) {
        return 0;
      }
      const value = Number(raw);
      return Number.isInteger(value) && value >= 0 ? value : 0;
    } catch (error) {
      return 0;
    }
  }

  function savePendingChanges() {
    try {
      localStorage.setItem(PENDING_KEY, String(state.pendingChanges));
    } catch (error) {
      // The note still works for this session even if storage is unavailable.
    }
  }

  function renderExportNote() {
    if (state.pendingChanges > 0) {
      elements.exportNote.textContent =
        "Unexported changes: " + state.pendingChanges;
      elements.exportNote.hidden = false;
    } else {
      elements.exportNote.textContent = "";
      elements.exportNote.hidden = true;
    }
  }

  function addPendingChange() {
    state.pendingChanges += 1;
    savePendingChanges();
    renderExportNote();
  }

  function resetPendingChanges() {
    state.pendingChanges = 0;
    savePendingChanges();
    renderExportNote();
  }

  function showToast(message) {
    window.clearTimeout(toastTimer);
    window.clearTimeout(toastHideTimer);

    elements.toast.textContent = message;
    elements.toast.hidden = false;

    window.requestAnimationFrame(function () {
      elements.toast.classList.add("is-visible");
    });

    toastTimer = window.setTimeout(function () {
      elements.toast.classList.remove("is-visible");
      toastHideTimer = window.setTimeout(function () {
        elements.toast.hidden = true;
      }, 180);
    }, 3000);
  }

  function isObject(value) {
    return value !== null && typeof value === "object" && !Array.isArray(value);
  }

  function isValidDateString(value) {
    if (typeof value !== "string") {
      return false;
    }

    const match = /^(\d{4}-\d{2}-\d{2})(?:T(\d{2}):(\d{2}))?$/.exec(value);
    if (!match) {
      return false;
    }

    const date = new Date(match[1] + "T00:00:00.000Z");
    if (
      Number.isNaN(date.getTime()) ||
      date.toISOString().slice(0, 10) !== match[1]
    ) {
      return false;
    }

    if (
      match[2] !== undefined &&
      (Number(match[2]) > 23 || Number(match[3]) > 59)
    ) {
      return false;
    }

    return true;
  }

  function validateGame(raw, index) {
    if (!isObject(raw)) {
      throw new Error("Item " + (index + 1) + " must be an object.");
    }

    if (!Number.isInteger(raw.id) || raw.id < 1) {
      throw new Error("Item " + (index + 1) + " needs a positive integer id.");
    }

    const name = typeof raw.name === "string" ? raw.name.trim() : "";
    if (!name) {
      throw new Error("Item " + (index + 1) + " needs a non-empty name.");
    }

    if (
      !Number.isInteger(raw.releaseYear) ||
      raw.releaseYear < 1952 ||
      raw.releaseYear > 2100
    ) {
      throw new Error(
        "Item " + (index + 1) + " needs a release year from 1952 to 2100.",
      );
    }

    if (
      raw.rating !== null &&
      (typeof raw.rating !== "number" || !VALID_RATINGS.has(raw.rating))
    ) {
      throw new Error(
        "Item " +
          (index + 1) +
          " has an invalid rating. Use null or 1–10 in 0.5 steps.",
      );
    }

    if (!isValidDateString(raw.dateAdded)) {
      throw new Error(
        "Item " +
          (index + 1) +
          " needs a dateAdded value in YYYY-MM-DD or YYYY-MM-DDTHH:mm format.",
      );
    }

    return {
      id: raw.id,
      name: name,
      releaseYear: raw.releaseYear,
      rating: raw.rating,
      dateAdded: raw.dateAdded,
    };
  }

  function validateCollection(data) {
    if (!Array.isArray(data)) {
      throw new Error("The JSON file must contain an array of games.");
    }

    const seenIds = new Set();

    return data.map(function (raw, index) {
      const game = validateGame(raw, index);

      if (seenIds.has(game.id)) {
        throw new Error("Item " + (index + 1) + " repeats id " + game.id + ".");
      }

      seenIds.add(game.id);
      return game;
    });
  }

  function loadFromStorage() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw === null) {
        return null;
      }
      return validateCollection(JSON.parse(raw));
    } catch (error) {
      setMessage(
        "Saved browser data could not be read: " + error.message,
        true,
      );
      return null;
    }
  }

  function saveToStorage() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state.games));
      return true;
    } catch (error) {
      setMessage(
        "Changes are in memory only; browser storage is unavailable: " +
          error.message,
        true,
      );
      return false;
    }
  }

  function getLocalDateString() {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, "0");
    const day = String(now.getDate()).padStart(2, "0");
    return year + "-" + month + "-" + day;
  }

  function getLocalDateTimeString() {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, "0");
    const day = String(now.getDate()).padStart(2, "0");
    const hours = String(now.getHours()).padStart(2, "0");
    const minutes = String(now.getMinutes()).padStart(2, "0");
    return year + "-" + month + "-" + day + "T" + hours + ":" + minutes;
  }

  function formatDateAdded(value) {
    return value.slice(0, 10);
  }

  function nextId() {
    return (
      state.games.reduce(function (max, game) {
        return Math.max(max, game.id);
      }, 0) + 1
    );
  }

  function buildStars() {
    const fragment = document.createDocumentFragment();

    for (let starNumber = 1; starNumber <= 10; starNumber += 1) {
      const star = document.createElement("span");
      star.className = "star";

      const base = document.createElement("span");
      base.className = "star-base";
      base.textContent = "★";

      const fill = document.createElement("span");
      fill.className = "star-fill";
      fill.textContent = "★";

      star.appendChild(base);
      star.appendChild(fill);
      fragment.appendChild(star);
    }

    elements.stars.appendChild(fragment);
  }

  function renderStars(value) {
    const rating = value === null ? 0 : value;
    const stars = elements.stars.querySelectorAll(".star");

    stars.forEach(function (star, index) {
      const starNumber = index + 1;
      let fillPercent = 0;

      if (rating >= starNumber) {
        fillPercent = 100;
      } else if (rating >= starNumber - 0.5) {
        fillPercent = 50;
      }

      star.querySelector(".star-fill").style.clipPath =
        "inset(0 " + (100 - fillPercent) + "% 0 0)";
    });
  }

  function renderRatingControl() {
    const shown = hoverRating === null ? selectedRating : hoverRating;

    renderStars(shown);
    elements.ratingValue.textContent = shown === null ? "N/A" : String(shown);
    elements.starRating.setAttribute(
      "aria-label",
      selectedRating === null
        ? "No rating selected"
        : "Rating " + selectedRating + " out of 10",
    );
  }

  function setSelectedRating(rating) {
    selectedRating = rating;
    hoverRating = null;
    renderRatingControl();
  }

  function ratingFromPointer(event) {
    const rect = elements.stars.getBoundingClientRect();
    if (rect.width === 0) {
      return selectedRating;
    }

    const offset = Math.min(Math.max(event.clientX - rect.left, 0), rect.width);
    const raw = (offset / rect.width) * 10;
    const rating = Math.ceil(raw * 2) / 2;
    return rating < 1 ? null : rating;
  }

  function compareNames(a, b) {
    return collator.compare(a.name, b.name) || a.id - b.id;
  }

  function getComparator(sortMode) {
    if (sortMode === "recent-asc") {
      return function (a, b) {
        return a.dateAdded.localeCompare(b.dateAdded) || compareNames(a, b);
      };
    }

    if (sortMode === "rating-desc") {
      return function (a, b) {
        const aUnrated = a.rating === null;
        const bUnrated = b.rating === null;

        if (aUnrated !== bUnrated) {
          return aUnrated ? 1 : -1;
        }
        if (!aUnrated && a.rating !== b.rating) {
          return b.rating - a.rating;
        }
        return compareNames(a, b);
      };
    }

    if (sortMode === "rating-asc") {
      return function (a, b) {
        const aUnrated = a.rating === null;
        const bUnrated = b.rating === null;

        if (aUnrated !== bUnrated) {
          return aUnrated ? 1 : -1;
        }
        if (!aUnrated && a.rating !== b.rating) {
          return a.rating - b.rating;
        }
        return compareNames(a, b);
      };
    }

    if (sortMode === "year-asc") {
      return function (a, b) {
        return a.releaseYear - b.releaseYear || compareNames(a, b);
      };
    }

    if (sortMode === "year-desc") {
      return function (a, b) {
        return b.releaseYear - a.releaseYear || compareNames(a, b);
      };
    }

    return function (a, b) {
      return b.dateAdded.localeCompare(a.dateAdded) || compareNames(a, b);
    };
  }

  function recalculate() {
    const query = state.query;
    let games = state.games;

    if (query) {
      const isYearQuery = /^\d{4}$/.test(query);
      games = games.filter(function (game) {
        return (
          game.name.toLocaleLowerCase().includes(query) ||
          (isYearQuery && String(game.releaseYear) === query)
        );
      });
    } else {
      games = games.slice();
    }

    games.sort(getComparator(state.sort));
    state.visibleGames = games;

    const totalPages = Math.max(1, Math.ceil(games.length / state.pageSize));
    if (state.currentPage > totalPages) {
      state.currentPage = totalPages;
    }
  }

  function createInfoIcon() {
    const namespace = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(namespace, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("width", "17");
    svg.setAttribute("height", "17");
    svg.setAttribute("aria-hidden", "true");

    const circle = document.createElementNS(namespace, "circle");
    circle.setAttribute("cx", "12");
    circle.setAttribute("cy", "12");
    circle.setAttribute("r", "9");
    circle.setAttribute("fill", "none");
    circle.setAttribute("stroke", "currentColor");
    circle.setAttribute("stroke-width", "2");

    const dot = document.createElementNS(namespace, "circle");
    dot.setAttribute("cx", "12");
    dot.setAttribute("cy", "7.5");
    dot.setAttribute("r", "1.2");
    dot.setAttribute("fill", "currentColor");

    const stem = document.createElementNS(namespace, "line");
    stem.setAttribute("x1", "12");
    stem.setAttribute("y1", "11");
    stem.setAttribute("x2", "12");
    stem.setAttribute("y2", "16.5");
    stem.setAttribute("stroke", "currentColor");
    stem.setAttribute("stroke-width", "2");
    stem.setAttribute("stroke-linecap", "round");

    svg.appendChild(circle);
    svg.appendChild(dot);
    svg.appendChild(stem);
    return svg;
  }

  function createInfoButton(game) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "info-button";
    button.appendChild(createInfoIcon());

    const text = document.createElement("span");
    text.className = "info-button-text";
    text.setAttribute("aria-hidden", "true");
    text.textContent = "Info";
    button.appendChild(text);

    button.title = "Game info";
    button.setAttribute("aria-label", "View details for " + game.name);
    button.dataset.action = "info";
    button.dataset.id = String(game.id);
    return button;
  }

  function createCell(className, label, content) {
    const cell = document.createElement("td");
    cell.className = className;
    cell.setAttribute("role", "cell");

    const labelSpan = document.createElement("span");
    labelSpan.className = "cell-label";
    labelSpan.setAttribute("aria-hidden", "true");
    labelSpan.textContent = label;
    cell.appendChild(labelSpan);

    if (typeof content === "string") {
      cell.appendChild(document.createTextNode(content));
    } else {
      cell.appendChild(content);
    }

    return cell;
  }

  function createRow(game) {
    const row = document.createElement("tr");
    row.setAttribute("role", "row");

    row.appendChild(createCell("cell-name", "Name", game.name));
    row.appendChild(createCell("cell-year", "Year", String(game.releaseYear)));

    const ratingText = game.rating === null ? "N/A" : String(game.rating);
    const ratingValue = document.createElement("span");
    ratingValue.className = game.rating === null ? "na-value" : "rating-value";
    ratingValue.textContent = ratingText;
    row.appendChild(createCell("cell-rating", "Rating", ratingValue));

    row.appendChild(
      createCell("cell-date", "Date added", formatDateAdded(game.dateAdded)),
    );

    const infoCell = document.createElement("td");
    infoCell.className = "info-cell";
    infoCell.setAttribute("role", "cell");
    infoCell.appendChild(createInfoButton(game));
    row.appendChild(infoCell);

    return row;
  }

  function renderTable() {
    const start = (state.currentPage - 1) * state.pageSize;
    const pageGames = state.visibleGames.slice(start, start + state.pageSize);
    const fragment = document.createDocumentFragment();

    if (pageGames.length === 0) {
      const row = document.createElement("tr");
      row.className = "empty-row";
      row.setAttribute("role", "row");
      const cell = document.createElement("td");
      cell.className = "empty-cell";
      cell.setAttribute("role", "cell");
      cell.colSpan = 5;
      cell.textContent =
        state.games.length === 0
          ? "No games saved yet. Add a game or import a JSON file to begin."
          : "No games match your search.";
      row.appendChild(cell);
      fragment.appendChild(row);
    } else {
      pageGames.forEach(function (game) {
        fragment.appendChild(createRow(game));
      });
    }

    elements.tableBody.replaceChildren(fragment);
  }

  function renderPagination() {
    const total = state.visibleGames.length;
    const totalPages = Math.max(1, Math.ceil(total / state.pageSize));
    const start =
      total === 0 ? 0 : (state.currentPage - 1) * state.pageSize + 1;
    const end = Math.min(state.currentPage * state.pageSize, total);
    const hideControls = totalPages <= 1;

    elements.paginationBottom.hidden = hideControls;
    elements.prevPage.hidden = state.currentPage <= 1;
    elements.nextPage.hidden = state.currentPage >= totalPages;
    elements.rangeInfo.textContent =
      "Showing " + start + "–" + end + " of " + total + " games";

    const pages = new Set([
      1,
      totalPages,
      state.currentPage - 1,
      state.currentPage,
      state.currentPage + 1,
    ]);
    const sortedPages = Array.from(pages)
      .filter(function (page) {
        return page >= 1 && page <= totalPages;
      })
      .sort(function (a, b) {
        return a - b;
      });

    const hasRightGap = sortedPages.some(function (page, index) {
      return (
        index > 0 &&
        page > state.currentPage &&
        page - sortedPages[index - 1] > 1
      );
    });

    function createPageButtons() {
      const fragment = document.createDocumentFragment();
      sortedPages.forEach(function (page, index) {
        if (
          index > 0 &&
          page - sortedPages[index - 1] > 1 &&
          (page > state.currentPage || !hasRightGap)
        ) {
          const ellipsis = document.createElement("button");
          ellipsis.type = "button";
          ellipsis.className = "page-ellipsis";
          ellipsis.dataset.action = "jump";
          ellipsis.textContent = "…";
          ellipsis.setAttribute("aria-label", "Go to a specific page");
          fragment.appendChild(ellipsis);
        }

        const button = document.createElement("button");
        button.type = "button";
        button.className = "button button-small page-number";
        button.dataset.page = String(page);
        button.textContent = String(page);
        button.setAttribute("aria-label", "Page " + page);
        if (page === state.currentPage) {
          button.setAttribute("aria-current", "page");
        }
        fragment.appendChild(button);
      });
      return fragment;
    }

    elements.pageNumbers.replaceChildren(createPageButtons());
  }

  function getStats(games) {
    let ratedCount = 0;
    let ratingSum = 0;
    let unratedCount = 0;

    games.forEach(function (game) {
      if (game.rating === null) {
        unratedCount += 1;
      } else {
        ratedCount += 1;
        ratingSum += game.rating;
      }
    });

    return {
      total: games.length,
      average: ratedCount === 0 ? null : ratingSum / ratedCount,
      unrated: unratedCount,
    };
  }

  function formatAverage(average) {
    if (average === null) {
      return "N/A";
    }
    const formatted = average.toFixed(2);
    return formatted.endsWith("0") ? average.toFixed(1) : formatted;
  }

  function renderStats() {
    const stats = getStats(state.games);
    elements.statTotal.textContent = stats.total.toLocaleString();
    elements.statAverage.textContent = formatAverage(stats.average);
    elements.statUnrated.textContent = stats.unrated.toLocaleString();

    const isYearQuery = /^\d{4}$/.test(state.query);
    if (isYearQuery) {
      const yearGames = state.games.filter(function (game) {
        return String(game.releaseYear) === state.query;
      });
      if (yearGames.length > 0) {
        const yearStats = getStats(yearGames);
        elements.yearStatLabel.textContent = "Games of " + state.query;
        elements.yearStatTotal.textContent = yearStats.total.toLocaleString();
        elements.yearStatAverage.textContent = formatAverage(yearStats.average);
        elements.yearStatUnrated.textContent =
          yearStats.unrated.toLocaleString();
        elements.yearStats.hidden = false;
      } else {
        elements.yearStats.hidden = true;
      }
    } else {
      elements.yearStats.hidden = true;
    }
  }

  const CHART = {
    width: 900,
    height: 340,
    left: 55,
    right: 15,
    top: 20,
    bottom: 60,
    minRating: 1,
    maxRating: 10,
  };

  let chartPointsData = [];
  let chartScale = null;

  function getYearlyRatings(games) {
    const byYear = new Map();
    games.forEach(function (game) {
      if (game.rating === null) {
        return;
      }
      const entry = byYear.get(game.releaseYear) || { sum: 0, count: 0 };
      entry.sum += game.rating;
      entry.count += 1;
      byYear.set(game.releaseYear, entry);
    });

    const years = Array.from(byYear.keys()).sort(function (a, b) {
      return a - b;
    });

    if (years.length === 0) {
      return { points: [], minYear: 0, maxYear: 0, overall: null };
    }

    const minYear = years[0];
    const maxYear = years[years.length - 1];
    const points = [];
    let totalWeighted = 0;
    let totalRated = 0;

    for (let year = minYear; year <= maxYear; year += 1) {
      const entry = byYear.get(year);
      if (entry) {
        const average = entry.sum / entry.count;
        points.push({ year: year, average: average, count: entry.count });
        totalWeighted += average * entry.count;
        totalRated += entry.count;
      } else {
        points.push({ year: year, average: null, count: 0 });
      }
    }

    return {
      points: points,
      minYear: minYear,
      maxYear: maxYear,
      overall: totalRated === 0 ? null : totalWeighted / totalRated,
    };
  }

  function hideChartTooltip() {
    elements.chartTooltip.hidden = true;
    elements.chartHoverLine.setAttribute("visibility", "hidden");
    elements.chartHoverPoint.setAttribute("visibility", "hidden");
  }

  function clearChart() {
    elements.chartGrid.replaceChildren();
    elements.chartLabels.replaceChildren();
    elements.chartLines.replaceChildren();
    elements.chartPoints.replaceChildren();
    elements.chartHit.replaceChildren();
    hideChartTooltip();
  }

  function renderRatingChart() {
    clearChart();
    const data = getYearlyRatings(state.games);
    chartPointsData = data.points;
    chartScale = null;

    if (data.overall === null) {
      elements.chartContainer.hidden = true;
      elements.chartEmpty.hidden = false;
      return;
    }

    elements.chartContainer.hidden = false;
    elements.chartEmpty.hidden = true;

    const NS = "http://www.w3.org/2000/svg";
    const width = CHART.width;
    const height = CHART.height;
    const left = CHART.left;
    const right = CHART.right;
    const top = CHART.top;
    const bottom = CHART.bottom;
    const plotWidth = width - left - right;
    const plotHeight = height - top - bottom;
    const minYear = data.minYear;
    const maxYear = data.maxYear;
    const span = maxYear - minYear;

    function x(year) {
      if (span === 0) {
        return left + plotWidth / 2;
      }
      return left + ((year - minYear) / span) * plotWidth;
    }

    function y(rating) {
      return (
        top +
        ((CHART.maxRating - rating) / (CHART.maxRating - CHART.minRating)) *
          plotHeight
      );
    }

    function add(parent, tag, attrs) {
      const el = document.createElementNS(NS, tag);
      Object.keys(attrs).forEach(function (key) {
        el.setAttribute(key, attrs[key]);
      });
      parent.appendChild(el);
      return el;
    }

    for (let rating = 1; rating <= 10; rating += 1) {
      add(elements.chartGrid, "line", {
        x1: left,
        x2: width - right,
        y1: y(rating),
        y2: y(rating),
      });
      const label = add(elements.chartGrid, "text", {
        x: left - 12,
        y: y(rating) + 4,
        "text-anchor": "end",
      });
      label.textContent = String(rating);
    }

    const step = span >= 5 ? 5 : 1;
    const labelYears = [];
    for (let year = minYear; year <= maxYear; year += step) {
      labelYears.push(year);
    }

    if (labelYears.length === 0) {
      labelYears.push(minYear);
    }

    const uniqueLabels = labelYears;

    uniqueLabels.forEach(function (year) {
      const text = add(elements.chartLabels, "text", {
        x: x(year),
        y: height - 20,
        "text-anchor": "middle",
      });
      text.textContent = String(year);
    });

    let segment = [];
    let prevYear = null;
    function finishSegment() {
      if (segment.length > 0) {
        add(elements.chartLines, "path", {
          d: segment.join(" "),
          class: "chart-line-segment",
        });
      }
      segment = [];
    }

    data.points.forEach(function (item) {
      if (item.average === null) {
        return;
      }
      const cx = x(item.year);
      const cy = y(item.average);
      if (prevYear === null) {
        segment.push("M " + cx + " " + cy);
      } else {
        segment.push("L " + cx + " " + cy);
      }
      prevYear = item.year;
    });
    finishSegment();

    data.points.forEach(function (item) {
      if (item.average === null) {
        return;
      }
      add(elements.chartPoints, "circle", {
        cx: x(item.year),
        cy: y(item.average),
        r: 3,
        class: "chart-point",
      });
    });

    chartScale = {
      minYear: minYear,
      maxYear: maxYear,
      plotWidth: plotWidth,
      plotHeight: plotHeight,
      left: left,
      top: top,
      width: width,
      height: height,
      bottom: bottom,
      x: x,
      y: y,
    };

    const hitArea = add(elements.chartHit, "rect", {
      x: left,
      y: top,
      width: plotWidth,
      height: plotHeight,
      fill: "transparent",
    });
    hitArea.style.cursor = "crosshair";
    hitArea.addEventListener("pointermove", showChartTooltip);
    hitArea.addEventListener("pointerleave", hideChartTooltip);
    hitArea.addEventListener("click", handleChartClick);
  }

  function getChartPointAtEvent(event) {
    if (!chartScale || chartPointsData.length === 0) {
      return null;
    }

    const bounds = elements.ratingChart.getBoundingClientRect();
    const svgX = (event.clientX - bounds.left) * (CHART.width / bounds.width);
    const minYear = chartScale.minYear;
    const maxYear = chartScale.maxYear;
    const span = maxYear - minYear;
    const year =
      span === 0
        ? minYear
        : Math.round(
            minYear + ((svgX - CHART.left) / chartScale.plotWidth) * span,
          );
    const item = chartPointsData.find(function (entry) {
      return entry.year === year;
    });

    if (!item || item.average === null) {
      return null;
    }

    return item;
  }

  function showChartTooltip(event) {
    const item = getChartPointAtEvent(event);
    if (!item) {
      hideChartTooltip();
      event.currentTarget.style.cursor = "crosshair";
      return;
    }

    const bounds = elements.ratingChart.getBoundingClientRect();
    const hostBounds =
      elements.chartTooltip.parentElement.getBoundingClientRect();
    const pointX = chartScale.x(item.year);
    const pointY = chartScale.y(item.average);

    elements.chartHoverLine.setAttribute("x1", pointX);
    elements.chartHoverLine.setAttribute("x2", pointX);
    elements.chartHoverLine.setAttribute("y1", CHART.top);
    elements.chartHoverLine.setAttribute("y2", CHART.height - CHART.bottom);
    elements.chartHoverLine.setAttribute("visibility", "visible");

    elements.chartHoverPoint.setAttribute("cx", pointX);
    elements.chartHoverPoint.setAttribute("cy", pointY);
    elements.chartHoverPoint.setAttribute("r", 6);
    elements.chartHoverPoint.setAttribute("visibility", "visible");

    elements.chartTooltipYear.textContent = String(item.year);
    elements.chartTooltipRating.textContent = formatAverage(item.average);
    elements.chartTooltipCount.textContent =
      item.count + " rated " + (item.count === 1 ? "game" : "games");

    const tooltipX =
      bounds.left - hostBounds.left + (pointX / CHART.width) * bounds.width;
    const tooltipY =
      bounds.top - hostBounds.top + (pointY / CHART.height) * bounds.height;
    elements.chartTooltip.hidden = false;
    elements.chartTooltip.style.left = tooltipX + "px";
    elements.chartTooltip.style.top = tooltipY + "px";
    event.currentTarget.style.cursor = "pointer";
  }

  function handleChartClick(event) {
    const item = getChartPointAtEvent(event);
    if (!item) {
      return;
    }

    elements.search.value = String(item.year);
    state.query = String(item.year).trim().toLocaleLowerCase();
    resetToFirstPageAndRender();
  }

  function openRatingChart() {
    elements.ratingChartPanel.hidden = false;
    elements.totalGamesToggle.setAttribute("aria-expanded", "true");
    renderRatingChart();
  }

  function closeRatingChart() {
    elements.ratingChartPanel.hidden = true;
    elements.totalGamesToggle.setAttribute("aria-expanded", "false");
    hideChartTooltip();
    elements.search.value = "";
    state.query = "";
    resetToFirstPageAndRender();
  }

  function toggleRatingChart() {
    if (elements.ratingChartPanel.hidden) {
      openRatingChart();
    } else {
      closeRatingChart();
    }
  }

  function draw() {
    renderTable();
    renderPagination();
  }

  function scrollToTop() {
    window.scrollTo({ top: 0, behavior: "auto" });
  }

  function goToPage(page) {
    const totalPages = Math.max(
      1,
      Math.ceil(state.visibleGames.length / state.pageSize),
    );
    if (
      !Number.isInteger(page) ||
      page < 1 ||
      page > totalPages ||
      page === state.currentPage
    ) {
      return;
    }

    state.currentPage = page;
    draw();
    scrollToTop();
  }

  function refresh() {
    recalculate();
    draw();
    renderStats();
  }

  function resetToFirstPageAndRender() {
    state.currentPage = 1;
    refresh();
  }

  function openGameDialog(id, returnToInfo) {
    const game =
      id === null
        ? null
        : state.games.find(function (item) {
            return item.id === id;
          });

    if (id !== null && !game) {
      return;
    }

    pendingInfoIdAfterEdit = returnToInfo ? id : null;
    elements.form.reset();
    elements.nameInput.setCustomValidity("");
    elements.yearInput.setCustomValidity("");
    elements.idInput.value = game ? String(game.id) : "";
    elements.dialogTitle.textContent = game ? "Edit Game" : "Add Game";

    if (game) {
      elements.nameInput.value = game.name;
      elements.yearInput.value = String(game.releaseYear);
    }

    setSelectedRating(game ? game.rating : null);
    elements.dialog.showModal();
    elements.nameInput.focus();
  }

  function setInfoText(element, value, isRating) {
    element.textContent = value;
    element.className = isRating
      ? value === "N/A"
        ? "na-value"
        : "rating-value"
      : "";
  }

  function openInfoDialog(id) {
    const game = findGame(id);
    if (!game) {
      return;
    }

    infoGameId = id;
    elements.infoName.textContent = game.name;
    elements.infoYear.textContent = String(game.releaseYear);
    setInfoText(
      elements.infoRating,
      game.rating === null ? "N/A" : String(game.rating),
      true,
    );
    elements.infoDate.textContent = formatDateAdded(game.dateAdded);
    elements.infoDialog.showModal();
  }

  function closeInfoDialog() {
    if (elements.infoDialog.open) {
      elements.infoDialog.close();
    }
  }

  function openDeleteDialog(id) {
    const game = findGame(id);
    if (!game) {
      return;
    }

    pendingDeleteId = id;
    elements.deleteGameName.textContent = '"' + game.name + '"';
    elements.deleteConfirmInput.value = "";
    elements.confirmDelete.disabled = true;
    elements.deleteDialog.showModal();
    elements.deleteConfirmInput.focus();
  }

  function openPageJump(button) {
    const form = document.createElement("form");
    form.className = "page-jump-form";
    form.noValidate = true;

    const input = document.createElement("input");
    input.type = "text";
    input.className = "page-jump-input";
    input.inputMode = "numeric";
    input.autocomplete = "off";
    input.pattern = "[0-9]*";
    input.setAttribute("aria-label", "Go to page");
    form.appendChild(input);

    const submit = document.createElement("button");
    submit.type = "submit";
    submit.className = "visually-hidden";
    submit.textContent = "Go";
    form.appendChild(submit);

    button.replaceWith(form);
    input.focus();
  }

  function findGame(id) {
    return state.games.find(function (game) {
      return game.id === id;
    });
  }

  function enableBackdropClose(dialog) {
    dialog.addEventListener("click", function (event) {
      const rect = dialog.getBoundingClientRect();
      const isInside =
        event.clientX >= rect.left &&
        event.clientX <= rect.right &&
        event.clientY >= rect.top &&
        event.clientY <= rect.bottom;

      if (!isInside) {
        dialog.close("backdrop");
      }
    });
  }

  function handleFormSubmit(event) {
    event.preventDefault();

    const idText = elements.idInput.value;
    const editingId = idText === "" ? null : Number(idText);
    const name = elements.nameInput.value.trim();
    const year = Number(elements.yearInput.value.trim());
    const rating = selectedRating;

    elements.nameInput.setCustomValidity(name ? "" : "Enter a game name.");
    elements.yearInput.setCustomValidity(
      Number.isInteger(year) ? "" : "Enter a whole release year.",
    );

    if (!elements.form.reportValidity()) {
      return;
    }

    let successMessage;

    if (editingId !== null) {
      const game = findGame(editingId);
      if (!game) {
        elements.dialog.close();
        setMessage("That game no longer exists.", true);
        return;
      }

      game.name = name;
      game.releaseYear = year;
      game.rating = rating;
      successMessage = 'Updated "' + name + '".';
    } else {
      state.games.push({
        id: nextId(),
        name: name,
        releaseYear: year,
        rating: rating,
        dateAdded: getLocalDateTimeString(),
      });
      successMessage = 'Added "' + name + '".';
    }

    const saved = saveToStorage();
    addPendingChange();
    elements.dialog.close();
    refresh();
    if (saved) {
      setMessage(successMessage);
    }
  }

  function handlePageJumpSubmit(event) {
    if (
      !(event.target instanceof HTMLFormElement) ||
      !event.target.classList.contains("page-jump-form")
    ) {
      return;
    }
    event.preventDefault();

    const input = event.target.querySelector(".page-jump-input");
    if (!input) {
      return;
    }

    const totalPages = Math.max(
      1,
      Math.ceil(state.visibleGames.length / state.pageSize),
    );
    const page = Number(input.value);
    if (!Number.isInteger(page) || page < 1 || page > totalPages) {
      input.focus();
      return;
    }

    if (page === state.currentPage) {
      renderPagination();
      return;
    }

    goToPage(page);
  }

  function deleteGame(id) {
    const game = findGame(id);
    if (!game) {
      return;
    }

    closeInfoDialog();

    state.games = state.games.filter(function (item) {
      return item.id !== id;
    });

    const saved = saveToStorage();
    addPendingChange();
    refresh();
    if (saved) {
      setMessage('Deleted "' + game.name + '".');
    }
  }

  function exportJson() {
    const fileName =
      "GameRatings-" + getLocalDateTimeString().replace(":", "-") + ".json";
    const json = JSON.stringify(state.games, null, 2);
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");

    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();

    window.setTimeout(function () {
      URL.revokeObjectURL(url);
    }, 1000);

    resetPendingChanges();
    showToast(
      "Exported " +
        plural(state.games.length, "game") +
        " to " +
        fileName +
        ".",
    );
  }

  function confirmImport(imported, sourceLabel) {
    const importedLabel = plural(imported.length, "game");
    const confirmMessage =
      state.games.length === 0
        ? "Import " + importedLabel + " from " + sourceLabel + "?"
        : "Replace " +
          plural(state.games.length, "saved game") +
          " with " +
          importedLabel +
          " from " +
          sourceLabel +
          "? Your current data will be lost unless you export it first.";

    return window.confirm(confirmMessage);
  }

  function commitImportedGames(imported, successMessage) {
    state.games = imported;
    const saved = saveToStorage();
    resetPendingChanges();
    resetToFirstPageAndRender();
    if (saved) {
      setMessage(successMessage);
    }
  }

  async function importFromPicker(file) {
    if (importInProgress) {
      return;
    }

    importInProgress = true;
    elements.importButton.disabled = true;

    try {
      let imported;

      try {
        const text = await file.text();
        imported = validateCollection(JSON.parse(text));
      } catch (error) {
        setMessage("Import failed: " + error.message, true);
        return;
      }

      if (!confirmImport(imported, '"' + file.name + '"')) {
        setMessage("Import cancelled. No data was changed.");
        return;
      }

      commitImportedGames(
        imported,
        "Imported " +
          plural(imported.length, "game") +
          " from " +
          file.name +
          ".",
      );
    } finally {
      importInProgress = false;
      elements.importButton.disabled = false;
    }
  }

  function bindEvents() {
    window.addEventListener("beforeunload", function (event) {
      if (state.pendingChanges === 0) {
        return;
      }

      // Browsers show their own generic message; the returnValue is for legacy support.
      event.preventDefault();
      event.returnValue = "";
    });

    enableBackdropClose(elements.dialog);
    enableBackdropClose(elements.infoDialog);
    enableBackdropClose(elements.deleteDialog);

    elements.addButton.addEventListener("click", function () {
      openGameDialog(null);
    });

    elements.totalGamesToggle.addEventListener("click", toggleRatingChart);
    elements.closeRatingChart.addEventListener("click", closeRatingChart);

    elements.cancelButton.addEventListener("click", function () {
      elements.dialog.close();
    });

    elements.dialog.addEventListener("close", function () {
      const id = pendingInfoIdAfterEdit;
      const dismissedByBackdrop = elements.dialog.returnValue === "backdrop";
      pendingInfoIdAfterEdit = null;
      if (!dismissedByBackdrop && id !== null && findGame(id)) {
        openInfoDialog(id);
      }
    });

    elements.closeInfo.addEventListener("click", closeInfoDialog);
    elements.closeInfoIcon.addEventListener("click", closeInfoDialog);

    elements.infoDialog.addEventListener("close", function () {
      infoGameId = null;
    });

    elements.editFromInfo.addEventListener("click", function () {
      const id = infoGameId;
      if (id === null) {
        return;
      }
      closeInfoDialog();
      openGameDialog(id, true);
    });

    elements.deleteFromInfo.addEventListener("click", function () {
      if (infoGameId !== null) {
        openDeleteDialog(infoGameId);
      }
    });

    elements.cancelDelete.addEventListener("click", function () {
      elements.deleteDialog.close();
    });

    elements.confirmDelete.addEventListener("click", function () {
      if (
        pendingDeleteId === null ||
        elements.deleteConfirmInput.value !== "Delete"
      ) {
        return;
      }

      const id = pendingDeleteId;
      pendingDeleteId = null;
      elements.deleteDialog.close();
      deleteGame(id);
    });

    elements.deleteConfirmInput.addEventListener("input", function () {
      elements.confirmDelete.disabled =
        elements.deleteConfirmInput.value !== "Delete";
    });

    elements.deleteDialog.addEventListener("close", function () {
      pendingDeleteId = null;
    });

    elements.form.addEventListener("submit", handleFormSubmit);
    elements.pageNumbers.addEventListener("submit", handlePageJumpSubmit);
    elements.pageNumbers.addEventListener("keydown", function (event) {
      if (
        event.key === "Escape" &&
        event.target instanceof HTMLInputElement &&
        event.target.classList.contains("page-jump-input")
      ) {
        event.preventDefault();
        renderPagination();
      }
    });
    elements.nameInput.addEventListener("input", function () {
      elements.nameInput.setCustomValidity("");
    });
    elements.yearInput.addEventListener("input", function () {
      elements.yearInput.setCustomValidity("");
    });

    elements.stars.addEventListener("pointermove", function (event) {
      hoverRating = ratingFromPointer(event);
      renderRatingControl();
    });

    elements.stars.addEventListener("pointerleave", function () {
      hoverRating = null;
      renderRatingControl();
    });

    elements.stars.addEventListener("click", function (event) {
      const rating = ratingFromPointer(event);
      setSelectedRating(
        rating !== null && rating === selectedRating ? null : rating,
      );
    });

    elements.tableBody.addEventListener("click", function (event) {
      if (!(event.target instanceof Element)) {
        return;
      }

      const button = event.target.closest("button[data-action]");
      if (!button) {
        return;
      }

      const id = Number(button.dataset.id);
      if (button.dataset.action === "info") {
        openInfoDialog(id);
      }
    });

    elements.search.addEventListener("input", function () {
      window.clearTimeout(searchTimer);
      searchTimer = window.setTimeout(function () {
        state.query = elements.search.value.trim().toLocaleLowerCase();
        resetToFirstPageAndRender();
      }, 120);
    });

    elements.sort.addEventListener("change", function () {
      state.sort = elements.sort.value;
      try {
        localStorage.setItem(SORT_KEY, state.sort);
      } catch (error) {
        // The sort still works for this session even if storage is unavailable.
      }
      resetToFirstPageAndRender();
    });

    elements.pageSize.addEventListener("change", function () {
      state.pageSize = Number(elements.pageSize.value);
      resetToFirstPageAndRender();
    });

    elements.prevPage.addEventListener("click", function () {
      goToPage(state.currentPage - 1);
    });

    elements.nextPage.addEventListener("click", function () {
      goToPage(state.currentPage + 1);
    });

    elements.pageNumbers.addEventListener("click", function (event) {
      if (!(event.target instanceof Element)) {
        return;
      }

      const button = event.target.closest(
        "button[data-action], button[data-page]",
      );
      if (!button) {
        return;
      }

      if (button.dataset.action === "jump") {
        openPageJump(button);
        return;
      }

      goToPage(Number(button.dataset.page));
    });

    elements.exportButton.addEventListener("click", exportJson);

    elements.importButton.addEventListener("click", function () {
      elements.importFile.click();
    });

    elements.importFile.addEventListener("change", function () {
      const file = elements.importFile.files && elements.importFile.files[0];
      elements.importFile.value = "";
      if (file) {
        importFromPicker(file);
      }
    });
  }

  function init() {
    buildStars();
    setSelectedRating(null);
    bindEvents();

    const stored = loadFromStorage();
    state.pendingChanges = stored === null ? 0 : loadPendingChanges();
    renderExportNote();

    try {
      const savedSort = localStorage.getItem(SORT_KEY);
      if (
        savedSort !== null &&
        Array.from(elements.sort.options).some(function (option) {
          return option.value === savedSort;
        })
      ) {
        state.sort = savedSort;
        elements.sort.value = savedSort;
      }
    } catch (error) {
      // Keep the default sort if storage is unavailable.
    }

    state.games = stored === null ? [] : stored;

    refresh();
  }

  init();
})();
