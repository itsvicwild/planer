(function () {
  "use strict";

  const DESKTOP_QUERY = "(min-width: 721px)";
  const SOURCE_SELECTOR = 'input[type="date"],input[type="time"]';
  const ROW_HEIGHT = 44;
  let dialog = null;
  let activeInput = null;
  let pickerState = null;

  const desktop = () => window.matchMedia(DESKTOP_QUERY).matches;
  const isEnglish = () => (document.documentElement.lang || "ru").toLowerCase().startsWith("en");
  const locale = () => isEnglish() ? "en-US" : "ru-RU";
  const pad = (value) => String(value).padStart(2, "0");
  const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char]);

  function parseISO(value) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || ""));
    if (!match) return null;
    const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
    if (date.getFullYear() !== Number(match[1]) || date.getMonth() !== Number(match[2]) - 1 || date.getDate() !== Number(match[3])) return null;
    return date;
  }

  function toISO(date) {
    return date.getFullYear() + "-" + pad(date.getMonth() + 1) + "-" + pad(date.getDate());
  }

  function todayISO() {
    return toISO(new Date());
  }

  function dateLabel(value, emptyLabel) {
    const date = parseISO(value);
    if (!date) return emptyLabel || (isEnglish() ? "Choose date" : "Выбрать дату");
    return new Intl.DateTimeFormat(locale(), { day: "numeric", month: "short", year: "numeric" }).format(date);
  }

  function longDateLabel(value) {
    const date = parseISO(value);
    if (!date) return isEnglish() ? "Choose a date" : "Выберите дату";
    return new Intl.DateTimeFormat(locale(), { weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(date);
  }

  function timeLabel(value) {
    return /^([01]\d|2[0-3]):[0-5]\d$/.test(String(value || "")) ? value : (isEnglish() ? "Choose time" : "Выбрать время");
  }

  function fieldLabel(input) {
    if (input.getAttribute("aria-label")) return input.getAttribute("aria-label");
    const labels = {
      f_time: isEnglish() ? "Task time" : "Время выполнения",
      f_until: isEnglish() ? "Repeat until" : "Повторять до",
      f_mv: isEnglish() ? "New date" : "Новая дата",
      overdueMoveDate: isEnglish() ? "Move date" : "Дата переноса"
    };
    return labels[input.id] || input.id || (input.dataset.wwPickerType === "date" ? "Date" : "Time");
  }

  function makeDialog() {
    if (dialog) return dialog;
    dialog = document.createElement("dialog");
    dialog.id = "wwDateTimePickerDialog";
    dialog.className = "ww-picker-dialog";
    dialog.addEventListener("cancel", (event) => {
      event.preventDefault();
      closePicker(false);
    });
    dialog.addEventListener("click", (event) => {
      if (event.target !== dialog) return;
      const rect = dialog.getBoundingClientRect();
      if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) {
        closePicker(false);
      }
    });
    dialog.addEventListener("click", handleDialogClick);
    dialog.addEventListener("keydown", handleDialogKeydown);
    dialog.addEventListener("input", handleDialogInput);
    document.body.append(dialog);
    return dialog;
  }

  function syncTrigger(input) {
    if (!input || !input._wwPickerButton) return;
    const button = input._wwPickerButton;
    const type = input.dataset.wwPickerType;
    const empty = !input.value;
    const value = type === "date" ? dateLabel(input.value) : timeLabel(input.value);
    const valueNode = button.querySelector(".ww-picker-value");
    if (valueNode) valueNode.textContent = value;
    button.classList.toggle("is-empty", empty);
    const label = fieldLabel(input);
    button.setAttribute("aria-label", label + ": " + value);
    button.disabled = !!input.disabled;
    button.setAttribute("aria-expanded", String(!!(dialog && dialog.open && activeInput === input)));
  }

  function enhanceInput(input) {
    if (!input || input.dataset.wwPickerEnhanced === "true") return;
    const type = input.type;
    if (type !== "date" && type !== "time") return;
    input.dataset.wwPickerType = type;
    input.dataset.wwPickerMin = input.getAttribute("min") || "";
    input.dataset.wwPickerMax = input.getAttribute("max") || "";
    input.dataset.wwPickerOldTabindex = input.getAttribute("tabindex") === null ? "__none__" : input.getAttribute("tabindex");
    input.dataset.wwPickerOldAriaHidden = input.getAttribute("aria-hidden") === null ? "__none__" : input.getAttribute("aria-hidden");
    input.dataset.wwPickerEnhanced = "true";
    input.classList.add("ww-picker-source");
    input.setAttribute("aria-hidden", "true");
    input.tabIndex = -1;
    input.type = "hidden";

    const button = document.createElement("button");
    button.type = "button";
    button.className = "ww-picker-trigger ww-picker-trigger-" + type;
    button.dataset.wwPickerTarget = input.id;
    button.setAttribute("aria-haspopup", "dialog");
    button.setAttribute("aria-controls", "wwDateTimePickerDialog");
    button.innerHTML = '<span class="ww-picker-value"></span><span class="i ww-picker-icon" aria-hidden="true">' + (type === "date" ? "calendar_month" : "schedule") + "</span>";
    button.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      openPicker(input, button);
    });
    input.insertAdjacentElement("afterend", button);
    input._wwPickerButton = button;
    syncTrigger(input);
  }

  function enhance(root) {
    if (!desktop() || !root || !root.querySelectorAll) return;
    root.querySelectorAll(SOURCE_SELECTOR).forEach(enhanceInput);
  }

  function restoreInput(input) {
    if (!input || input.dataset.wwPickerEnhanced !== "true") return;
    if (activeInput === input) closePicker(false);
    const button = input._wwPickerButton;
    const type = input.dataset.wwPickerType;
    const oldTabindex = input.dataset.wwPickerOldTabindex;
    const oldAriaHidden = input.dataset.wwPickerOldAriaHidden;
    if (button) button.remove();
    input.type = type;
    input.classList.remove("ww-picker-source");
    if (oldTabindex === "__none__") input.removeAttribute("tabindex");
    else if (oldTabindex !== undefined) input.setAttribute("tabindex", oldTabindex);
    if (oldAriaHidden === "__none__") input.removeAttribute("aria-hidden");
    else if (oldAriaHidden !== undefined) input.setAttribute("aria-hidden", oldAriaHidden);
    delete input._wwPickerButton;
    ["wwPickerType","wwPickerMin","wwPickerMax","wwPickerEnhanced","wwPickerOldTabindex","wwPickerOldAriaHidden"].forEach(key => delete input.dataset[key]);
  }

  function refreshForViewport() {
    const modal = document.getElementById("md");
    if (!modal) return;
    if (desktop()) enhance(modal);
    else modal.querySelectorAll(".ww-picker-source").forEach(restoreInput);
  }

  function minMaxFor(input) {
    let min = input.dataset.wwPickerMin || "";
    const max = input.dataset.wwPickerMax || "";
    if (input.id === "f_endDate" || input.id === "f_until") {
      const start = document.getElementById("f_date");
      if (start && parseISO(start.value) && (!min || start.value > min)) min = start.value;
    }
    return { min, max };
  }

  function isDateAllowed(value, min, max) {
    return (!min || value >= min) && (!max || value <= max);
  }

  function openPicker(input, button) {
    if (!desktop() || !input || !button || input.disabled) return;
    if (dialog && dialog.open) closePicker(false);
    makeDialog();
    activeInput = input;
    button.setAttribute("aria-expanded", "true");
    const type = input.dataset.wwPickerType;

    if (type === "date") {
      const bounds = minMaxFor(input);
      let base = parseISO(input.value) ? input.value : todayISO();
      if (bounds.min && base < bounds.min) base = bounds.min;
      if (bounds.max && base > bounds.max) base = bounds.max;
      pickerState = {
        kind: "date",
        draft: base,
        cursor: base,
        focusDate: base,
        view: "day",
        min: bounds.min,
        max: bounds.max,
        yearStart: Math.floor(Number(base.slice(0, 4)) / 10) * 10 - 1
      };
      renderDatePicker();
    } else {
      const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(input.value || "");
      const now = new Date();
      pickerState = {
        kind: "time",
        hours: match ? Number(match[1]) : now.getHours(),
        minutes: match ? Number(match[2]) : now.getMinutes(),
        mode: "scroll",
        valid: true,
        scrollTimers: {}
      };
      renderTimePicker();
    }

    try {
      dialog.showModal();
    } catch (error) {
      dialog.setAttribute("open", "");
      dialog.classList.add("ww-picker-dialog-fallback");
    }
    window.requestAnimationFrame(() => {
      if (!dialog || !dialog.open) return;
      if (pickerState && pickerState.kind === "date") focusDateView();
      else if (pickerState && pickerState.kind === "time") focusTimeView();
    });
  }

  function closePicker(commit) {
    if (!activeInput || !pickerState) return;
    const input = activeInput;
    const button = input._wwPickerButton;
    if (commit && pickerState.valid !== false) {
      if (pickerState.kind === "date") {
        input.value = pickerState.draft;
      } else {
        input.value = pickerState.cleared ? "" : pad(pickerState.hours) + ":" + pad(pickerState.minutes);
      }
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
    }
    if (button) button.setAttribute("aria-expanded", "false");
    activeInput = null;
    pickerState = null;
    if (dialog && dialog.open) {
      try { dialog.close(); } catch (_) {
        dialog.removeAttribute("open");
        dialog.classList.remove("ww-picker-dialog-fallback");
      }
    }
    if (input) syncTrigger(input);
    window.requestAnimationFrame(() => {
      if (button && button.isConnected && !button.disabled) {
        try { button.focus({ preventScroll: true }); } catch (_) { button.focus(); }
      }
    });
  }

  function monthName(year, month, style) {
    return new Intl.DateTimeFormat(locale(), { month: style || "long" }).format(new Date(year, month, 1));
  }

  function weekdayNames() {
    const start = isEnglish() ? new Date(2023, 11, 31) : new Date(2024, 0, 1);
    return Array.from({ length: 7 }, (_, index) =>
      new Intl.DateTimeFormat(locale(), { weekday: "short" }).format(new Date(start.getFullYear(), start.getMonth(), start.getDate() + index))
    );
  }

  function renderDatePicker() {
    if (!dialog || !pickerState || pickerState.kind !== "date") return;
    const s = pickerState;
    const cursor = parseISO(s.cursor) || new Date();
    const year = cursor.getFullYear();
    const month = cursor.getMonth();
    const english = isEnglish();
    const cancelText = english ? "Cancel" : "Отмена";
    const confirmText = english ? "OK" : "Готово";
    let toolbar = "";
    let body = "";

    if (s.view === "day") {
      toolbar = '<div class="ww-date-toolbar"><div class="ww-date-period"><button type="button" class="ww-date-period-button" data-action="month-view">' + escapeHtml(monthName(year, month)) + '</button><button type="button" class="ww-date-period-button ww-date-year-button" data-action="year-view">' + year + '</button></div><div class="ww-date-nav"><button type="button" class="ww-picker-icon-button" data-action="prev" aria-label="' + (english ? "Previous month" : "Предыдущий месяц") + '"><span class="i">chevron_left</span></button><button type="button" class="ww-picker-icon-button" data-action="next" aria-label="' + (english ? "Next month" : "Следующий месяц") + '"><span class="i">chevron_right</span></button></div></div>';
      body = renderDayGrid(year, month);
    } else if (s.view === "month") {
      toolbar = '<div class="ww-date-toolbar"><button type="button" class="ww-date-period-button" data-action="year-view">' + year + '</button><div class="ww-date-nav"><button type="button" class="ww-picker-icon-button" data-action="prev" aria-label="' + (english ? "Previous year" : "Предыдущий год") + '"><span class="i">chevron_left</span></button><button type="button" class="ww-picker-icon-button" data-action="next" aria-label="' + (english ? "Next year" : "Следующий год") + '"><span class="i">chevron_right</span></button></div></div>';
      body = renderMonthGrid(year);
    } else {
      const start = s.yearStart;
      const end = start + 11;
      toolbar = '<div class="ww-date-toolbar"><div class="ww-date-period-label">' + start + "–" + end + '</div><div class="ww-date-nav"><button type="button" class="ww-picker-icon-button" data-action="prev" aria-label="' + (english ? "Previous years" : "Предыдущие годы") + '"><span class="i">chevron_left</span></button><button type="button" class="ww-picker-icon-button" data-action="next" aria-label="' + (english ? "Next years" : "Следующие годы") + '"><span class="i">chevron_right</span></button></div></div>';
      body = renderYearGrid();
    }

    dialog.classList.remove("ww-time-dialog");
    dialog.classList.add("ww-date-dialog");
    dialog.setAttribute("aria-labelledby", "wwPickerTitle");
    const clearable = activeInput && ["f_planDate", "f_d", "f_until"].includes(activeInput.id) && !!activeInput.value;
    const clearButton = clearable ? '<button type="button" class="ww-picker-clear-button" data-action="clear-date">' + (english ? "Clear" : "Очистить") + '</button>' : "";
    dialog.innerHTML =
      '<div class="ww-picker-content ww-date-picker-content">' +
        '<div class="ww-picker-kicker" id="wwPickerTitle">' + (english ? "SELECT DATE" : "ВЫБОР ДАТЫ") + '</div>' +
        '<div class="ww-picker-headline" id="wwDateHeadline">' + escapeHtml(longDateLabel(s.draft)) + '</div>' +
        '<div class="ww-date-calendar">' + toolbar + body + '</div>' +
        '<div class="ww-picker-actions">' + clearButton + '<button type="button" class="ww-picker-text-button" data-action="cancel">' + cancelText + '</button><button type="button" class="ww-picker-confirm-button" data-action="confirm">' + confirmText + '</button></div>' +
      "</div>";
  }

  function renderDayGrid(year, month) {
    const names = weekdayNames();
    const first = isEnglish() ? 0 : 1;
    const firstOfMonth = new Date(year, month, 1);
    const offset = (firstOfMonth.getDay() - first + 7) % 7;
    const dayCount = new Date(year, month + 1, 0).getDate();
    const cellCount = Math.ceil((offset + dayCount) / 7) * 7;
    let html = '<div class="ww-weekday-grid" aria-hidden="true">' + names.map(name => "<span>" + escapeHtml(name.replace(".", "")) + "</span>").join("") + "</div>";
    html += '<div class="ww-day-grid" role="grid" aria-label="' + escapeHtml(monthName(year, month) + " " + year) + '">';
    for (let index = 0; index < cellCount; index++) {
      const date = new Date(year, month, 1 - offset + index);
      const value = toISO(date);
      const outside = date.getMonth() !== month;
      const allowed = isDateAllowed(value, pickerState.min, pickerState.max);
      const selected = value === pickerState.draft;
      const today = value === todayISO();
      const classes = ["ww-day-button"];
      if (outside) classes.push("is-outside");
      if (selected) classes.push("is-selected");
      if (today) classes.push("is-today");
      if (!allowed) classes.push("is-disabled");
      html += '<button type="button" role="gridcell" class="' + classes.join(" ") + '" data-action="pick-day" data-date="' + value + '" aria-label="' + escapeHtml(new Intl.DateTimeFormat(locale(), { day: "numeric", month: "long", year: "numeric" }).format(date)) + '" aria-pressed="' + String(selected) + '"' + (allowed ? "" : " disabled") + ">" + date.getDate() + "</button>";
    }
    return html + "</div>";
  }

  function renderMonthGrid(year) {
    const current = parseISO(pickerState.draft) || parseISO(pickerState.cursor);
    let html = '<div class="ww-month-grid" role="grid" aria-label="' + (isEnglish() ? "Choose month" : "Выберите месяц") + '">';
    for (let month = 0; month < 12; month++) {
      const selected = current && current.getFullYear() === year && current.getMonth() === month;
      html += '<button type="button" class="ww-month-button' + (selected ? " is-selected" : "") + '" data-action="pick-month" data-month="' + month + '" aria-pressed="' + String(!!selected) + '">' + escapeHtml(monthName(year, month, "short")) + "</button>";
    }
    return html + "</div>";
  }

  function renderYearGrid() {
    const minYear = pickerState.min ? Number(pickerState.min.slice(0, 4)) : 1900;
    const maxYear = pickerState.max ? Number(pickerState.max.slice(0, 4)) : 2100;
    const current = parseISO(pickerState.draft) || parseISO(pickerState.cursor);
    let html = '<div class="ww-year-grid" role="grid" aria-label="' + (isEnglish() ? "Choose year" : "Выберите год") + '">';
    for (let year = pickerState.yearStart; year < pickerState.yearStart + 12; year++) {
      const selected = current && current.getFullYear() === year;
      const disabled = year < minYear || year > maxYear;
      html += '<button type="button" class="ww-year-button' + (selected ? " is-selected" : "") + '" data-action="pick-year" data-year="' + year + '" aria-pressed="' + String(!!selected) + '"' + (disabled ? " disabled" : "") + ">" + year + "</button>";
    }
    return html + "</div>";
  }

  function focusDateView() {
    if (!pickerState || pickerState.kind !== "date" || !dialog) return;
    const s = pickerState;
    let target = null;
    if (s.view === "day") target = dialog.querySelector('[data-date="' + s.focusDate + '"]:not(:disabled)');
    if (s.view === "month") target = dialog.querySelector('[data-month="' + ((parseISO(s.cursor) || new Date()).getMonth()) + '"]');
    if (s.view === "year") target = dialog.querySelector('[data-year="' + (parseISO(s.cursor) || new Date()).getFullYear() + '"]');
    if (!target) target = dialog.querySelector('[data-action="cancel"]');
    if (target) {
      try { target.focus({ preventScroll: true }); } catch (_) { target.focus(); }
    }
  }

  function changeCursorMonth(delta) {
    const date = parseISO(pickerState.cursor) || new Date();
    const next = new Date(date.getFullYear(), date.getMonth() + delta, 1);
    pickerState.cursor = toISO(next);
    pickerState.focusDate = pickerState.cursor;
  }

  function handleDateAction(action, button) {
    const s = pickerState;
    if (!s || s.kind !== "date") return false;
    const cursor = parseISO(s.cursor) || new Date();
    if (action === "cancel") { closePicker(false); return true; }
    if (action === "confirm") { closePicker(true); return true; }
    if (action === "clear-date") {
      s.draft = "";
      s.focusDate = s.cursor;
      renderDatePicker();
      focusDateView();
      return true;
    }
    if (action === "month-view") { s.view = "month"; renderDatePicker(); focusDateView(); return true; }
    if (action === "year-view") {
      s.view = "year";
      s.yearStart = Math.floor(cursor.getFullYear() / 10) * 10 - 1;
      renderDatePicker(); focusDateView(); return true;
    }
    if (action === "prev" || action === "next") {
      const step = action === "prev" ? -1 : 1;
      if (s.view === "day") changeCursorMonth(step);
      else if (s.view === "month") s.cursor = toISO(new Date(cursor.getFullYear() + step, cursor.getMonth(), 1));
      else s.yearStart += step * 10;
      renderDatePicker(); focusDateView(); return true;
    }
    if (action === "pick-day") {
      const value = button.dataset.date;
      if (!isDateAllowed(value, s.min, s.max)) return true;
      s.draft = value;
      s.cursor = value;
      s.focusDate = value;
      renderDatePicker();
      focusDateView();
      return true;
    }
    if (action === "pick-month") {
      const month = Number(button.dataset.month);
      s.cursor = toISO(new Date(cursor.getFullYear(), month, 1));
      s.view = "day";
      s.focusDate = s.cursor;
      renderDatePicker(); focusDateView(); return true;
    }
    if (action === "pick-year") {
      const year = Number(button.dataset.year);
      if (!Number.isInteger(year)) return true;
      s.cursor = toISO(new Date(year, cursor.getMonth(), 1));
      s.view = "month";
      renderDatePicker(); focusDateView(); return true;
    }
    return false;
  }

  function buildTimeOptions(part, count, selected) {
    let html = "";
    for (let value = 0; value < count; value++) {
      const current = value === selected;
      html += '<button type="button" role="option" class="ww-time-option' + (current ? " is-current" : "") + '" data-action="time-value" data-time-part="' + part + '" data-time-index="' + value + '" aria-selected="' + String(current) + '">' + pad(value) + "</button>";
    }
    return html;
  }

  function renderTimePicker() {
    if (!dialog || !pickerState || pickerState.kind !== "time") return;
    const s = pickerState;
    const english = isEnglish();
    const hour = s.cleared ? "—" : pad(s.hours);
    const minute = s.cleared ? "—" : pad(s.minutes);
    const title = english ? "SELECT TIME" : "ВЫБОР ВРЕМЕНИ";
    const cancelText = english ? "Cancel" : "Отмена";
    const confirmText = english ? "OK" : "Готово";
    let selection = "";
    if (s.mode === "scroll") {
      selection =
        '<div class="ww-time-columns">' +
          '<div class="ww-time-column"><div class="ww-time-column-label">' + (english ? "Hour" : "Часы") + '</div><div class="ww-time-track"><div class="ww-time-options" role="listbox" aria-orientation="vertical" data-time-part="hours" aria-label="' + (english ? "Hours" : "Часы") + '">' + buildTimeOptions("hours", 24, s.hours) + '</div></div></div>' +
          '<div class="ww-time-separator" aria-hidden="true">:</div>' +
          '<div class="ww-time-column"><div class="ww-time-column-label">' + (english ? "Minute" : "Минуты") + '</div><div class="ww-time-track"><div class="ww-time-options" role="listbox" aria-orientation="vertical" data-time-part="minutes" aria-label="' + (english ? "Minutes" : "Минуты") + '">' + buildTimeOptions("minutes", 60, s.minutes) + "</div></div></div>" +
        "</div>";
    } else {
      selection =
        '<label class="ww-time-input-label">' + (english ? "Enter time (24-hour)" : "Введите время (24 часа)") +
          '<input id="wwTimeTextInput" class="ww-time-text-input" type="text" inputmode="numeric" autocomplete="off" maxlength="5" placeholder="HH:MM" value="' + (s.cleared ? "" : hour + ":" + minute) + '" aria-label="' + (english ? "Time in 24-hour format" : "Время в 24-часовом формате") + '">' +
        "</label>" +
        '<div class="ww-time-input-hint">' + (english ? "Use the 24-hour format, for example 08:45." : "Используйте 24-часовой формат, например 08:45.") + "</div>";
    }

    dialog.classList.remove("ww-date-dialog");
    dialog.classList.add("ww-time-dialog");
    dialog.setAttribute("aria-labelledby", "wwPickerTitle");
    dialog.innerHTML =
      '<div class="ww-picker-content ww-time-picker-content">' +
        '<div class="ww-picker-kicker" id="wwPickerTitle">' + title + '</div>' +
        '<div class="ww-time-readout" aria-live="polite"><span id="wwTimeHour">' + hour + '</span><span class="ww-time-colon">:</span><span id="wwTimeMinute">' + minute + "</span></div>" +
        selection +
        '<div class="ww-time-mode-row"><button type="button" class="ww-time-mode-button" data-action="toggle-time-mode"><span class="i">' + (s.mode === "scroll" ? "keyboard" : "schedule") + '</span>' + (s.mode === "scroll" ? (english ? "Enter time" : "Ввести время") : (english ? "Choose by scrolling" : "Выбрать прокруткой")) + "</button></div>" +
        '<div class="ww-picker-actions">' + (activeInput && activeInput.id === "f_time" && activeInput.value ? '<button type="button" class="ww-picker-clear-button" data-action="clear-time">' + (english ? "Clear" : "Очистить") + '</button>' : "") + '<button type="button" class="ww-picker-text-button" data-action="cancel">' + cancelText + '</button><button type="button" class="ww-picker-confirm-button" data-action="confirm">' + confirmText + "</button></div>" +
      "</div>";

    if (s.mode === "scroll") {
      window.requestAnimationFrame(() => {
        if (!dialog || !dialog.open || !pickerState || pickerState.kind !== "time") return;
        ["hours", "minutes"].forEach((part) => {
          const list = dialog.querySelector('.ww-time-options[data-time-part="' + part + '"]');
          if (!list) return;
          list.scrollTop = pickerState[part] * ROW_HEIGHT;
          list.addEventListener("scroll", () => {
            if (!pickerState || pickerState.kind !== "time" || pickerState.mode !== "scroll") return;
            clearTimeout(pickerState.scrollTimers[part]);
            pickerState.scrollTimers[part] = setTimeout(() => {
              if (!pickerState || pickerState.kind !== "time" || pickerState.mode !== "scroll") return;
              const maximum = part === "hours" ? 23 : 59;
              const index = Math.max(0, Math.min(maximum, Math.round(list.scrollTop / ROW_HEIGHT)));
              pickerState[part] = index;
              if (Math.abs(list.scrollTop - index * ROW_HEIGHT) > 1) list.scrollTop = index * ROW_HEIGHT;
              updateTimeReadout();
            }, 100);
          }, { passive: true });
        });
      });
    }
  }

  function updateTimeReadout() {
    if (!dialog || !pickerState || pickerState.kind !== "time") return;
    const s = pickerState;
    const hour = s.cleared ? "—" : pad(s.hours);
    const minute = s.cleared ? "—" : pad(s.minutes);
    const hourNode = dialog.querySelector("#wwTimeHour");
    const minuteNode = dialog.querySelector("#wwTimeMinute");
    if (hourNode) hourNode.textContent = hour;
    if (minuteNode) minuteNode.textContent = minute;
    dialog.querySelectorAll(".ww-time-option").forEach((option) => {
      const current = Number(option.dataset.timeIndex) === s[option.dataset.timePart];
      option.classList.toggle("is-current", current);
      option.setAttribute("aria-selected", String(current));
    });
    const confirm = dialog.querySelector('[data-action="confirm"]');
    if (confirm) confirm.disabled = s.valid === false;
  }

  function focusTimeView() {
    if (!dialog || !pickerState || pickerState.kind !== "time") return;
    let target = null;
    if (pickerState.mode === "input") target = dialog.querySelector("#wwTimeTextInput");
    else target = dialog.querySelector('.ww-time-options[data-time-part="hours"] .is-current');
    if (!target) target = dialog.querySelector('[data-action="confirm"]');
    if (target) {
      try { target.focus({ preventScroll: true }); } catch (_) { target.focus(); }
    }
  }

  function handleTimeAction(action, button) {
    const s = pickerState;
    if (!s || s.kind !== "time") return false;
    if (action === "cancel") { closePicker(false); return true; }
    if (action === "confirm") { if (s.valid !== false) closePicker(true); return true; }
    if (action === "clear-time") {
      s.cleared = true;
      s.valid = true;
      const field = dialog.querySelector("#wwTimeTextInput");
      if (field) field.value = "";
      updateTimeReadout();
      return true;
    }
    if (action === "toggle-time-mode") {
      if (s.mode === "scroll") {
        s.mode = "input";
      } else {
        if (s.cleared) {
          s.mode = "scroll";
          s.valid = true;
          renderTimePicker();
          focusTimeView();
          return true;
        }
        const field = dialog.querySelector("#wwTimeTextInput");
        const match = field && /^([01]\d|2[0-3]):([0-5]\d)$/.exec(field.value);
        if (match) {
          s.hours = Number(match[1]);
          s.minutes = Number(match[2]);
          s.valid = true;
          s.cleared = false;
        } else {
          s.valid = true;
        }
        s.mode = "scroll";
      }
      renderTimePicker();
      focusTimeView();
      return true;
    }
    if (action === "time-value") {
      const part = button.dataset.timePart;
      const index = Number(button.dataset.timeIndex);
      if ((part !== "hours" && part !== "minutes") || !Number.isInteger(index)) return true;
      s[part] = index;
      s.valid = true;
      s.cleared = false;
      const list = dialog.querySelector('.ww-time-options[data-time-part="' + part + '"]');
      if (list) list.scrollTop = index * ROW_HEIGHT;
      updateTimeReadout();
      return true;
    }
    return false;
  }

  function handleDialogClick(event) {
    if (!pickerState) return;
    const button = event.target.closest && event.target.closest("[data-action]");
    if (!button || !dialog.contains(button)) return;
    const action = button.dataset.action;
    if (pickerState.kind === "date") {
      handleDateAction(action, button);
      return;
    }
    handleTimeAction(action, button);
  }

  function handleDialogInput(event) {
    if (!pickerState || pickerState.kind !== "time" || event.target.id !== "wwTimeTextInput") return;
    const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(event.target.value);
    if (match) {
      pickerState.hours = Number(match[1]);
      pickerState.minutes = Number(match[2]);
      pickerState.valid = true;
      pickerState.cleared = false;
    } else {
      pickerState.valid = false;
    }
    updateTimeReadout();
  }

  function handleDialogKeydown(event) {
    if (!pickerState) return;
    if (pickerState.kind === "time") {
      if (pickerState.mode === "input" && event.target.id === "wwTimeTextInput" && event.key === "Enter" && pickerState.valid !== false) {
        event.preventDefault();
        closePicker(true);
        return;
      }
      if (pickerState.mode === "scroll") {
        const option = event.target.closest && event.target.closest(".ww-time-option");
        if (!option) return;
        const part = option.dataset.timePart;
        if (part !== "hours" && part !== "minutes") return;
        const maximum = part === "hours" ? 23 : 59;
        const current = pickerState[part];
        let next = current;
        if (event.key === "ArrowUp") next = Math.max(0, current - 1);
        else if (event.key === "ArrowDown") next = Math.min(maximum, current + 1);
        else if (event.key === "PageUp") next = Math.max(0, current - 5);
        else if (event.key === "PageDown") next = Math.min(maximum, current + 5);
        else if (event.key === "Home") next = 0;
        else if (event.key === "End") next = maximum;
        else return;
        event.preventDefault();
        pickerState[part] = next;
        pickerState.cleared = false;
        pickerState.valid = true;
        const list = dialog.querySelector('.ww-time-options[data-time-part="' + part + '"]');
        if (list) list.scrollTop = next * ROW_HEIGHT;
        updateTimeReadout();
        const target = dialog.querySelector('.ww-time-option[data-time-part="' + part + '"][data-time-index="' + next + '"]');
        if (target) target.focus({ preventScroll: true });
        return;
      }
      return;
    }
    if (pickerState.kind !== "date" || pickerState.view !== "day") return;
    const focused = event.target.closest && event.target.closest("[data-date]");
    if (!focused) return;
    const date = parseISO(focused.dataset.date);
    if (!date) return;
    let next = null;
    if (event.key === "ArrowLeft") next = new Date(date.getFullYear(), date.getMonth(), date.getDate() - 1);
    else if (event.key === "ArrowRight") next = new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1);
    else if (event.key === "ArrowUp") next = new Date(date.getFullYear(), date.getMonth(), date.getDate() - 7);
    else if (event.key === "ArrowDown") next = new Date(date.getFullYear(), date.getMonth(), date.getDate() + 7);
    else if (event.key === "Home") {
      const first = isEnglish() ? 0 : 1;
      next = new Date(date.getFullYear(), date.getMonth(), date.getDate() - ((date.getDay() - first + 7) % 7));
    } else if (event.key === "End") {
      const first = isEnglish() ? 0 : 1;
      next = new Date(date.getFullYear(), date.getMonth(), date.getDate() + (6 - ((date.getDay() - first + 7) % 7)));
    } else if (event.key === "PageUp") next = new Date(date.getFullYear(), date.getMonth() - 1, date.getDate());
    else if (event.key === "PageDown") next = new Date(date.getFullYear(), date.getMonth() + 1, date.getDate());
    if (!next) return;
    event.preventDefault();
    const value = toISO(next);
    pickerState.focusDate = value;
    const cursor = parseISO(pickerState.cursor) || new Date();
    if (next.getMonth() !== cursor.getMonth() || next.getFullYear() !== cursor.getFullYear()) {
      pickerState.cursor = value;
      renderDatePicker();
    }
    const target = dialog.querySelector('[data-date="' + value + '"]:not(:disabled)');
    if (target) target.focus();
  }

  document.addEventListener("change", () => {
    window.queueMicrotask(() => {
      const modal = document.getElementById("md");
      if (!modal) return;
      modal.querySelectorAll(".ww-picker-source").forEach(syncTrigger);
    });
  });

  const desktopMedia = window.matchMedia(DESKTOP_QUERY);
  if (desktopMedia.addEventListener) desktopMedia.addEventListener("change", refreshForViewport);
  else if (desktopMedia.addListener) desktopMedia.addListener(refreshForViewport);

  window.WWDateTimePickers = { enhance };
})();