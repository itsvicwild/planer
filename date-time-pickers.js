(function () {
  "use strict";

  const VERSION = "3.18.7";
  const CDN = "https://esm.sh/material@" + VERSION;
  const BREAKPOINT = "(min-width: 721px)";
  const DATE_SELECTOR = 'input[type="date"]';
  const TIME_SELECTOR = 'input[type="time"]';
  const ALL_SELECTOR = DATE_SELECTOR + "," + TIME_SELECTOR;
  const MATERIAL_ASSETS = [
    CDN + "/styles/base-lite?bundle",
    CDN + "/styles/typography?bundle",
    CDN + "/styles/datepicker?bundle",
    CDN + "/styles/timepicker?bundle",
    CDN + "/components/datepicker?bundle",
    CDN + "/components/timepicker?bundle"
  ];

  let libraryPromise = null;
  let libraryFailure = null;
  const activeInstances = new Set();
  const desktopMedia = window.matchMedia(BREAKPOINT);
  const ownToast = (message) => {
    if (typeof window.toast === "function") window.toast(message);
    else if (typeof window.showToast === "function") window.showToast(message);
    else console.warn("Wild Workspace date/time picker:", message);
  };

  const english = () => (document.documentElement.lang || "ru").toLowerCase().startsWith("en");
  const locale = () => english() ? "en-US" : "ru-RU";
  const pad = (value) => String(value).padStart(2, "0");

  function preserveAppDocumentStyles() {
    if (document.getElementById("ww-m3-document-compat")) return;
    const style = document.createElement("style");
    style.id = "ww-m3-document-compat";
    style.textContent = [
      'body{margin:0!important;padding:0!important;background-color:var(--bg)!important;color:var(--tx)!important;font:400 15px/1.45 "Roboto Flex",Roboto,system-ui,sans-serif!important}',
      'html{scroll-behavior:auto!important}'
    ].join("\n");
    document.head.append(style);
  }

  function loadLibrary() {
    if (!libraryPromise) {
      libraryPromise = (async () => {
        // Load the official factory styles in the documented order. The
        // component factories remain framework-free and have no runtime deps.
        for (const url of MATERIAL_ASSETS.slice(0, 4)) await import(url);
        preserveAppDocumentStyles();
        const [dateModule, timeModule] = await Promise.all([
          import(MATERIAL_ASSETS[4]),
          import(MATERIAL_ASSETS[5])
        ]);
        const createDatePicker = dateModule.createDatePicker || dateModule.default;
        const createTimePicker = timeModule.createTimePicker || timeModule.default;
        if (typeof createDatePicker !== "function" || typeof createTimePicker !== "function") {
          throw new Error("The Material date/time picker factories were not found.");
        }
        return { createDatePicker, createTimePicker };
      })().catch((error) => {
        libraryFailure = error;
        throw error;
      });
    }
    return libraryPromise;
  }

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

  function dateText(value) {
    const date = parseISO(value);
    if (!date) return english() ? "Choose date" : "Выбрать дату";
    return new Intl.DateTimeFormat(locale(), { day: "numeric", month: "short", year: "numeric" }).format(date);
  }

  function labelFor(input) {
    const aria = input.getAttribute("aria-label");
    if (aria) return aria;
    const label = (input.labels && input.labels[0]) || input.closest("label");
    if (label) {
      const clone = label.cloneNode(true);
      clone.querySelectorAll("input,button,select,textarea").forEach((node) => node.remove());
      const text = clone.textContent.trim().replace(/\s+/g, " ");
      if (text) return text;
    }
    const names = {
      f_planDate: english() ? "Planned for" : "Запланировано на",
      f_d: english() ? "Deadline" : "Дедлайн",
      f_date: english() ? "Start date" : "Дата начала",
      f_endDate: english() ? "End date" : "Дата окончания",
      f_a: english() ? "Start time" : "Время начала",
      f_z: english() ? "End time" : "Время окончания",
      f_until: english() ? "Repeat until" : "Повторять до",
      f_time: english() ? "Task time" : "Время выполнения",
      overdueMoveDate: english() ? "New date" : "Новая дата",
      f_mv: english() ? "New date" : "Новая дата"
    };
    return names[input.id] || input.id || (input.dataset.wwPickerType === "date" ? "Date" : "Time");
  }

  function triggerMarkup(input) {
    const type = input.dataset.wwPickerType;
    const value = type === "date"
      ? dateText(input.value)
      : (/^([01]\d|2[0-3]):[0-5]\d$/.test(input.value || "") ? input.value : (english() ? "Choose time" : "Выбрать время"));
    const icon = type === "date" ? "calendar_month" : "schedule";
    return '<span class="ww-m3-picker-value">' + value.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]) + '</span><span class="i ww-m3-picker-icon" aria-hidden="true">' + icon + "</span>";
  }

  function eventIsAllDay() {
    return !!document.getElementById("f_allDay")?.checked || document.getElementById("f_k")?.value === "holiday";
  }

  function refreshTrigger(input) {
    const button = input && input._wwM3Trigger;
    if (!button) return;
    if (input.dataset.wwPickerType === "date") button.innerHTML = triggerMarkup(input);
    else button.innerHTML = triggerMarkup(input);
    button.disabled = !!input.disabled || ((input.id === "f_a" || input.id === "f_z") && eventIsAllDay());
    button.setAttribute("aria-label", labelFor(input) + ": " + (input.dataset.wwPickerType === "date" ? dateText(input.value) : input.value || (english() ? "Choose time" : "Выбрать время")));
  }

  function syncTaskTimeClear(input) {
    if (!desktopMedia.matches || !input || input.id !== "f_time") return;
    const trigger = document.querySelector('[data-toggle-extra="time"]');
    const container = trigger && trigger.parentElement;
    if (!container) return;
    let clear = container.querySelector("[data-ww-clear-task-time]");
    if (input.value && !clear) {
      clear = document.createElement("button");
      clear.type = "button";
      clear.className = "ww-m3-time-clear";
      clear.dataset.wwClearTaskTime = "1";
      clear.title = english() ? "Clear task time" : "Убрать время";
      clear.setAttribute("aria-label", clear.title);
      clear.innerHTML = '<span class="i" aria-hidden="true">close</span>';
      clear.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        input.value = "";
        input.dispatchEvent(new Event("input", { bubbles: true }));
        input.dispatchEvent(new Event("change", { bubbles: true }));
        trigger.setAttribute("aria-expanded", "false");
        syncTaskTimeClear(input);
      });
      trigger.insertAdjacentElement("afterend", clear);
    } else if (!input.value && clear) {
      clear.remove();
    }
  }

  function applyTheme(host) {
    host.dataset.theme = "baseline";
    host.dataset.themeMode = "dark";
    const rootStyle = getComputedStyle(document.documentElement);
    const roles = {
      "--mtrl-sys-color-primary": "--p",
      "--mtrl-sys-color-on-primary": "--onp",
      "--mtrl-sys-color-primary-container": "--pc",
      "--mtrl-sys-color-on-primary-container": "--onpc",
      "--mtrl-sys-color-secondary": "--p",
      "--mtrl-sys-color-on-secondary": "--onp",
      "--mtrl-sys-color-secondary-container": "--s3",
      "--mtrl-sys-color-on-secondary-container": "--tx",
      "--mtrl-sys-color-surface": "--s1",
      "--mtrl-sys-color-surface-container-lowest": "--bg",
      "--mtrl-sys-color-surface-container-low": "--s1",
      "--mtrl-sys-color-surface-container": "--s2",
      "--mtrl-sys-color-surface-container-high": "--s2",
      "--mtrl-sys-color-surface-container-highest": "--s3",
      "--mtrl-sys-color-on-surface": "--tx",
      "--mtrl-sys-color-on-surface-variant": "--tx2",
      "--mtrl-sys-color-outline": "--ol",
      "--mtrl-sys-color-outline-variant": "--ol",
      "--mtrl-sys-color-error": "--err",
      "--mtrl-sys-color-on-error": "--bg"
    };
    for (const [token, appVariable] of Object.entries(roles)) {
      const value = rootStyle.getPropertyValue(appVariable).trim();
      if (value) host.style.setProperty(token, value);
    }
    const font = getComputedStyle(document.body).fontFamily || rootStyle.getPropertyValue("font-family").trim();
    if (font) host.style.setProperty("--mtrl-sys-typeface-plain", font);
  }

  function makeHost() {
    const host = document.createElement("div");
    host.className = "ww-m3-picker-host";
    applyTheme(host);
    document.body.append(host);
    return host;
  }

  function dispatchValue(input, value) {
    if (typeof value !== "string") return;
    input.value = value;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
    refreshTrigger(input);
    if (input.id === "f_time") syncTaskTimeClear(input);
  }

  function registerInstance(component, host, source, trigger) {
    const record = {
      component, host, source, trigger,
      originalControls: trigger ? trigger.getAttribute("aria-controls") : null,
      destroying: false
    };
    activeInstances.add(record);
    component.on("close", () => {
      if (trigger) {
        trigger.setAttribute("aria-expanded", "false");
        if (record.originalControls === null) trigger.removeAttribute("aria-controls");
        else trigger.setAttribute("aria-controls", record.originalControls);
      }
      window.setTimeout(() => destroyRecord(record), 0);
    });
    if (trigger) trigger.setAttribute("aria-expanded", "true");
    return record;
  }

  function destroyRecord(record) {
    if (!record || record.destroying) return;
    record.destroying = true;
    try {
      record.observer?.disconnect();
      record.component.destroy();
    } catch (error) {
      console.warn("Wild Workspace: Material picker cleanup failed", error);
    }
    record.host.remove();
    activeInstances.delete(record);
    if (record.trigger && record.trigger.isConnected) {
      try { record.trigger.focus({ preventScroll: true }); } catch (_) {}
    }
  }

  async function openDatePicker(input, trigger) {
    if (!desktopMedia.matches || input.disabled || trigger.dataset.wwPickerBusy === "true") return;
    trigger.dataset.wwPickerBusy = "true";
    try {
      const { createDatePicker } = await loadLibrary();
      if (!input.isConnected || !trigger.isConnected || !desktopMedia.matches) return;
      const host = makeHost();
      const bounds = {
        minDate: input.dataset.wwPickerMin || undefined,
        maxDate: input.dataset.wwPickerMax || undefined
      };
      if (input.id === "f_endDate" || input.id === "f_until") {
        const start = document.getElementById("f_date");
        if (start && parseISO(start.value)) bounds.minDate = !bounds.minDate || start.value > bounds.minDate ? start.value : bounds.minDate;
      }
      const datePicker = createDatePicker({
        label: labelFor(input),
        ariaLabel: labelFor(input),
        variant: "modal",
        locale: locale(),
        value: parseISO(input.value) ? input.value : undefined,
        minDate: bounds.minDate,
        maxDate: bounds.maxDate,
        animate: true
      });
      host.append(datePicker.element);
      const dateDialog = datePicker.element.querySelector("dialog");
      // The factory renders its own field and trigger beside the modal. Our
      // app field remains the visible control, so keep the library's hidden
      // helper controls out of the accessibility and tab order.
      if (dateDialog) {
        Array.from(datePicker.element.children).forEach((child) => {
          if (child === dateDialog) return;
          child.setAttribute("aria-hidden", "true");
          child.querySelectorAll("input,button,a,[tabindex]").forEach((node) => {
            node.tabIndex = -1;
          });
        });
      }
      const record = registerInstance(datePicker, host, input, trigger);
      if (dateDialog) {
        if (!dateDialog.id) dateDialog.id = "ww-m3-date-" + Math.random().toString(36).slice(2);
        trigger.setAttribute("aria-controls", dateDialog.id);
        const localize = () => {
          const cancel = dateDialog.querySelector('[data-action="cancel"]');
          const confirm = dateDialog.querySelector('[data-action="confirm"]');
          const cancelText = english() ? "Cancel" : "Отмена";
          const confirmText = english() ? "OK" : "Готово";
          if (cancel && cancel.textContent !== cancelText) cancel.textContent = cancelText;
          if (cancel && cancel.getAttribute("aria-label") !== cancelText) cancel.setAttribute("aria-label", cancelText);
          if (confirm && confirm.textContent !== confirmText) confirm.textContent = confirmText;
          if (confirm && confirm.getAttribute("aria-label") !== confirmText) confirm.setAttribute("aria-label", confirmText);
        };
        localize();
        if (typeof MutationObserver === "function") {
          record.observer = new MutationObserver(localize);
          record.observer.observe(dateDialog, { childList: true, subtree: true });
        }
      }
      datePicker.on("change", (payload) => {
        let value = payload && payload.iso;
        if (!value && payload && payload.value instanceof Date) value = toISO(payload.value);
        if (!value && payload && typeof payload.value === "string") value = payload.value;
        if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) dispatchValue(input, value);
      });
      datePicker.open();
      return record;
    } catch (error) {
      console.error("Wild Workspace: Material DatePicker failed to load", error);
      libraryFailure = libraryFailure || error;
      restoreAll(document.getElementById("md"));
      ownToast(english() ? "Material date picker could not load. Check your connection." : "Не удалось загрузить календарь Material. Проверь подключение к интернету.");
    } finally {
      delete trigger.dataset.wwPickerBusy;
    }
  }

  async function openTimePicker(input, trigger) {
    if (!desktopMedia.matches || input.disabled || trigger.dataset.wwPickerBusy === "true") return;
    trigger.dataset.wwPickerBusy = "true";
    try {
      const { createTimePicker } = await loadLibrary();
      if (!input.isConnected || !trigger.isConnected || !desktopMedia.matches) return;
      const host = makeHost();
      const timePicker = createTimePicker({
        title: labelFor(input),
        ariaLabel: labelFor(input),
        value: /^([01]\d|2[0-3]):[0-5]\d$/.test(input.value || "") ? input.value : undefined,
        type: "scroll",
        format: "24h",
        orientation: "vertical",
        inline: false,
        minuteStep: 1,
        cancelText: english() ? "Cancel" : "Отмена",
        confirmText: english() ? "OK" : "Готово"
      });
      host.append(timePicker.element);
      const record = registerInstance(timePicker, host, input, trigger);
      const timeDialog = timePicker.dialogElement;
      if (timeDialog) {
        if (!timeDialog.id) timeDialog.id = "ww-m3-time-" + Math.random().toString(36).slice(2);
        trigger.setAttribute("aria-controls", timeDialog.id);
        const localize = () => {
          const toggle = timeDialog.querySelector(".mtrl-time-picker__toggle-type");
          const selectors = timeDialog.querySelector(".mtrl-time-picker__selectors");
          const unitNames = english()
            ? { hour: "Hour", minute: "Minute", second: "Second" }
            : { hour: "Часы", minute: "Минуты", second: "Секунды" };
          if (toggle) {
            const text = english() ? "Toggle time input" : "Переключить ввод времени";
            if (toggle.getAttribute("aria-label") !== text) toggle.setAttribute("aria-label", text);
          }
          if (selectors) {
            const text = english() ? "Time" : "Время";
            if (selectors.getAttribute("aria-label") !== text) selectors.setAttribute("aria-label", text);
          }
          Object.entries(unitNames).forEach(([unit, text]) => {
            const field = timeDialog.querySelector('[data-type="' + unit + '"][role="spinbutton"]');
            if (field && field.getAttribute("aria-label") !== text) field.setAttribute("aria-label", text);
          });
        };
        localize();
        if (typeof MutationObserver === "function") {
          record.observer = new MutationObserver(localize);
          record.observer.observe(timeDialog, { childList: true, subtree: true });
        }
      }
      let changeCommitted = false;
      timePicker.on("change", (payload) => {
        if (payload && typeof payload.value === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(payload.value)) {
          changeCommitted = true;
          dispatchValue(input, payload.value);
        }
      });
      timePicker.on("confirm", (payload) => {
        // A blank optional field starts at the current time. Confirm must
        // commit it even when the person accepts that initial value unchanged.
        if (!changeCommitted && payload && typeof payload.value === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(payload.value)) {
          dispatchValue(input, payload.value);
        }
      });
      timePicker.open();
      return record;
    } catch (error) {
      console.error("Wild Workspace: Material TimePicker failed to load", error);
      libraryFailure = libraryFailure || error;
      restoreAll(document.getElementById("md"));
      ownToast(english() ? "Material time picker could not load. Check your connection." : "Не удалось загрузить выбор времени Material. Проверь подключение к интернету.");
    } finally {
      delete trigger.dataset.wwPickerBusy;
    }
  }

  function enhanceInput(input) {
    if (!input || input.dataset.wwM3Enhanced === "true") return;
    const originalType = input.type;
    if (originalType !== "date" && originalType !== "time") return;
    input.dataset.wwM3Enhanced = "true";
    input.classList.add("ww-m3-picker-source");
    input.dataset.wwPickerType = originalType;
    input.dataset.wwPickerMin = input.getAttribute("min") || "";
    input.dataset.wwPickerMax = input.getAttribute("max") || "";
    input.dataset.wwOriginalTabindex = input.getAttribute("tabindex") === null ? "__none__" : input.getAttribute("tabindex");
    const originalValue = input.value;
    input.type = "hidden";
    input.value = originalValue;

    if (input.id === "f_time") {
      const taskTrigger = document.querySelector('[data-toggle-extra="time"]');
      if (taskTrigger) {
        const handler = (event) => {
          if (!desktopMedia.matches) return;
          event.preventDefault();
          event.stopPropagation();
          if (!input.disabled) void openTimePicker(input, taskTrigger);
        };
        taskTrigger.addEventListener("click", handler);
        input._wwM3TaskHandler = handler;
        input._wwM3Trigger = taskTrigger;
        taskTrigger.dataset.wwOriginalControls = taskTrigger.getAttribute("aria-controls") || "__none__";
        taskTrigger.removeAttribute("aria-controls");
        taskTrigger.setAttribute("aria-haspopup", "dialog");
        taskTrigger.setAttribute("aria-expanded", "false");
        syncTaskTimeClear(input);
      }
      return;
    }

    const trigger = document.createElement("button");
    trigger.type = "button";
    trigger.className = "ww-m3-picker-trigger ww-m3-" + originalType + "-trigger";
    trigger.setAttribute("aria-haspopup", "dialog");
    trigger.setAttribute("aria-expanded", "false");
    trigger.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (originalType === "date") void openDatePicker(input, trigger);
      else void openTimePicker(input, trigger);
    });
    input.insertAdjacentElement("afterend", trigger);
    input._wwM3Trigger = trigger;
    refreshTrigger(input);
  }

  function enhance(root) {
    if (!desktopMedia.matches || !root || !root.querySelectorAll) return;
    if (libraryFailure) {
      restoreAll(root);
      return;
    }
    root.querySelectorAll(ALL_SELECTOR).forEach(enhanceInput);
    const allDay = !!root.querySelector("#f_allDay")?.checked || root.querySelector("#f_k")?.value === "holiday";
    if (allDay) {
      ["f_a", "f_z"].forEach((id) => {
        const input = root.querySelector("#" + id);
        if (input && input._wwM3Trigger) input._wwM3Trigger.disabled = true;
      });
    }
  }

  function restoreInput(input) {
    if (!input || input.dataset.wwM3Enhanced !== "true") return;
    if (input.id === "f_time") {
      const trigger = input._wwM3Trigger;
      if (trigger && input._wwM3TaskHandler) trigger.removeEventListener("click", input._wwM3TaskHandler);
      trigger?.removeAttribute("aria-haspopup");
      if (trigger?.dataset.wwOriginalControls === "__none__") trigger.removeAttribute("aria-controls");
      else if (trigger?.dataset.wwOriginalControls) trigger.setAttribute("aria-controls", trigger.dataset.wwOriginalControls);
      delete trigger?.dataset.wwOriginalControls;
      trigger?.setAttribute("aria-expanded", "false");
      trigger?.parentElement?.querySelector("[data-ww-clear-task-time]")?.remove();
    } else {
      input._wwM3Trigger?.remove();
    }
    input.type = input.dataset.wwPickerType;
    input.classList.remove("ww-m3-picker-source");
    if (input.dataset.wwOriginalTabindex === "__none__") input.removeAttribute("tabindex");
    else if (input.dataset.wwOriginalTabindex !== undefined) input.setAttribute("tabindex", input.dataset.wwOriginalTabindex);
    ["wwM3Enhanced", "wwPickerType", "wwPickerMin", "wwPickerMax", "wwOriginalTabindex"].forEach((key) => delete input.dataset[key]);
    delete input._wwM3Trigger;
    delete input._wwM3TaskHandler;
  }

  function restoreAll(root) {
    document.documentElement.classList.add("ww-m3-pickers-fallback");
    const scope = root && root.querySelectorAll ? root : document;
    for (const record of [...activeInstances]) {
      if (!root || !root.contains || root.contains(record.source)) destroyRecord(record);
    }
    scope.querySelectorAll(".ww-m3-picker-source").forEach(restoreInput);
    scope.querySelectorAll(ALL_SELECTOR).forEach((input) => {
      if (input.dataset.wwM3Enhanced === "true") restoreInput(input);
    });
  }

  function cleanup(root) {
    for (const record of [...activeInstances]) {
      if (!root || !root.contains || root.contains(record.source)) destroyRecord(record);
    }
  }

  function syncPickerTriggers() {
    const inputs = document.querySelectorAll(".ww-m3-picker-source");
    inputs.forEach((input) => {
      if (input.id === "f_time") syncTaskTimeClear(input);
      else refreshTrigger(input);
    });
  }

  document.addEventListener("change", () => {
    window.queueMicrotask(syncPickerTriggers);
  });

  document.addEventListener("click", (event) => {
    const target = event.target instanceof Element ? event.target : null;
    if (target && target.closest("[data-event-holiday]")) {
      window.queueMicrotask(syncPickerTriggers);
    }
  });

  function refreshForViewport() {
    const modal = document.getElementById("md");
    if (!modal) return;
    if (desktopMedia.matches) enhance(modal);
    else {
      cleanup(modal);
      modal.querySelectorAll(".ww-m3-picker-source").forEach(restoreInput);
    }
  }
  if (desktopMedia.addEventListener) desktopMedia.addEventListener("change", refreshForViewport);
  else if (desktopMedia.addListener) desktopMedia.addListener(refreshForViewport);

  // Warm the pinned library on the first app load; the service worker caches
  // these versioned CDN modules for subsequent offline launches.
  void loadLibrary().then(() => {
    document.documentElement.classList.remove("ww-m3-pickers-fallback");
  }).catch(() => {
    document.documentElement.classList.add("ww-m3-pickers-fallback");
  });

  window.WWDateTimePickers = { enhance, cleanup, restoreAll, version: VERSION };
})();