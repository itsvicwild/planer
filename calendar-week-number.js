(() => {
  const page = document.getElementById("pg-cal");
  const weekLabel = () => (typeof SET !== "undefined" && SET.locale === "en" ? "Week" : "Неделя");

  function syncCalendarWeekNumber() {
    const root = document.getElementById("pg-cal");
    if (!root) return;

    const weekMode = typeof CV !== "undefined" && CV === "week";
    const week = weekMode && typeof CW !== "undefined" && typeof isoWeek === "function"
      ? isoWeek(CW)
      : null;
    const label = weekLabel();

    const weekHeader = root.querySelector(".wk-h");
    if (weekHeader) {
      const gutter = weekHeader.firstElementChild;
      if (gutter) {
        let number = gutter.querySelector(".ww-week-number-desktop");
        if (week !== null) {
          gutter.classList.add("ww-week-number-column");
          if (!number) {
            number = document.createElement("span");
            number.className = "ww-week-number-desktop";
            gutter.appendChild(number);
          }
          number.textContent = String(week);
          number.title = label + " " + week;
          number.setAttribute("aria-label", label + " " + week);
        } else {
          if (number) number.remove();
          gutter.classList.remove("ww-week-number-column");
        }
      }
    }

    const controls = root.querySelector(".cn");
    if (controls) {
      controls.classList.toggle("ww-has-week-number", week !== null);
      let number = controls.querySelector(".ww-week-number-mobile");
      if (week !== null) {
        if (!number) {
          number = document.createElement("span");
          number.className = "ww-week-number-mobile";
          const toggle = controls.querySelector(".seg");
          if (toggle) toggle.insertBefore(number, toggle.firstElementChild);
          else controls.appendChild(number);
        }
        number.textContent = String(week);
        number.title = label + " " + week;
        number.setAttribute("aria-label", label + " " + week);
      } else if (number) {
        number.remove();
      }
    }
  }

  const originalRenderCal = window.renderCal;
  if (typeof originalRenderCal === "function") {
    window.renderCal = function (...args) {
      const result = originalRenderCal.apply(this, args);
      syncCalendarWeekNumber();
      return result;
    };
  }

  syncCalendarWeekNumber();
})();