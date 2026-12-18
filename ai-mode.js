(() => {
  "use strict";

  const GEMINI_MARK = "<svg class=\"gemini-mark\" viewBox=\"0 0 24 24\" aria-hidden=\"true\" focusable=\"false\"><path d=\"M11.04 19.32Q12 21.51 12 24q0-2.49.93-4.68.96-2.19 2.58-3.81t3.81-2.55Q21.51 12 24 12q-2.49 0-4.68-.93a12.3 12.3 0 0 1-3.81-2.58 12.3 12.3 0 0 1-2.58-3.81Q12 2.49 12 0q0 2.49-.96 4.68-.93 2.19-2.55 3.81a12.3 12.3 0 0 1-3.81 2.58Q2.49 12 0 12q2.49 0 4.68.96 2.19.93 3.81 2.55t2.55 3.81\"/></svg>";

  function showAiModeError(message) {
    const node = document.getElementById("aiModeError");
    if (node) {
      node.textContent = String(message || "");
      node.hidden = !message;
      return;
    }
    if (message && typeof toast === "function") toast(String(message));
  }

  function syncAiModeViewport() {
    const overlay = document.getElementById("ov");
    if (!overlay) return;

    const prompt = document.getElementById("aiModePrompt");
    const isMobile = window.matchMedia("(max-width:720px)").matches;
    if (!prompt || !overlay.classList.contains("on") || !isMobile) {
      overlay.style.removeProperty("--ai-viewport-height");
      overlay.style.removeProperty("--ai-viewport-top");
      return;
    }

    // Match the task composer: size the sheet to the visible viewport above the keyboard.
    const viewport = window.visualViewport;
    const height = viewport ? viewport.height : window.innerHeight;
    const top = viewport ? viewport.offsetTop : 0;
    overlay.style.setProperty("--ai-viewport-height", Math.max(180, Math.round(height)) + "px");
    overlay.style.setProperty("--ai-viewport-top", Math.max(0, Math.round(top)) + "px");
  }

  if (window.visualViewport) {
    window.visualViewport.addEventListener("resize", syncAiModeViewport, { passive: true });
    window.visualViewport.addEventListener("scroll", syncAiModeViewport, { passive: true });
  }
  window.addEventListener("resize", syncAiModeViewport, { passive: true });
  document.addEventListener("focusout", () => setTimeout(syncAiModeViewport, 0), true);

  function showAiMode() {
    const en = SET.locale === "en";
    if (!AUTH?.user || CLOUD.authRequired) {
      if (CLOUD.authRequired) showCloudAuth();
      else handleCloud("auth");
      return;
    }

    openM(
      '<div class="modal-eyebrow">' + GEMINI_MARK + ' Gemini Assist</div><h3>' + (en ? "What should we add?" : "Что нужно добавить?") +
      '</h3><label class="fl">' + (en ? "Your request" : "Твой запрос") +
      '<textarea id="aiModePrompt" class="ai-mode-prompt" maxlength="1200" placeholder="' +
      (en
        ? "E.g. Finish the second chapter by Sunday, about 4 hours, high priority."
        : "Например: дописать второй раздел ВКР к воскресенью, примерно 4 часа, высокая важность.") +
      '"></textarea></label><p id="aiModeError" class="ai-mode-error" role="alert" aria-live="polite" hidden></p>' +
      '<div class="act"><button type="button" class="btn n o" data-close>' +
      (en ? "Cancel" : "Отмена") +
      '</button><button type="button" class="btn n" data-ai-parse>' + GEMINI_MARK +
      (en ? "Parse request" : "Разобрать запрос") +
      '</button></div>'
    );
    // Use the same bottom-up entry sheet as task and event creation.
    document.getElementById("ov")?.classList.add("entry-sheet");
    syncAiModeViewport();
    setTimeout(() => {
      document.getElementById("aiModePrompt")?.focus({ preventScroll: true });
      syncAiModeViewport();
    }, 60);
  }

  async function parseAiEntry(button) {
    if (button?.disabled) return;
    const prompt = document.getElementById("aiModePrompt")?.value?.trim() || "";
    const en = SET.locale === "en";
    if (!prompt) {
      showAiModeError(en ? "Describe what you want to add." : "Напиши, что нужно добавить.");
      return;
    }
    if (!AUTH?.user || CLOUD.authRequired) {
      showCloudAuth();
      return;
    }

    const original = button?.innerHTML;
    if (button) {
      button.disabled = true;
      button.setAttribute("aria-busy", "true");
      button.innerHTML = '<span class="i">progress_activity</span>' + (en ? "Analysing…" : "Разбираю…");
    }
    showAiModeError("");

    try {
      const timeZone = (() => {
        try {
          return Intl.DateTimeFormat().resolvedOptions().timeZone || "Europe/Helsinki";
        } catch {
          return "Europe/Helsinki";
        }
      })();
      const blocks = orderedBlockEntries()
        .map(([id, block]) => ({ id: String(id), name: String(block?.n || "").trim() }))
        .filter(block => block.id && block.name)
        .slice(0, 80);
      const directions = [...new Set(
        (T || []).map(item => String(item?.sub || "").trim()).filter(Boolean)
      )].slice(0, 60);

      const result = await cloudApi("/functions/v1/gemini-parse", {
        method: "POST",
        body: JSON.stringify({
          text: prompt,
          now: new Date().toISOString(),
          timezone: timeZone,
          locale: SET.locale,
          blocks,
          directions
        }),
        timeoutMs: 35000
      });

      if (!document.getElementById("aiModePrompt")) return;
      const data = result?.data;
      if (!result?.ok || !data || !["task", "event"].includes(data.kind)) {
        throw new Error(en
          ? "AI returned an invalid result. Please try again."
          : "ИИ вернул некорректный результат. Попробуй ещё раз.");
      }
      const title = String(data.title || "").trim();
      if (!title) {
        throw new Error(en
          ? "Could not identify a title. Add a little more detail."
          : "Не удалось определить название. Добавь немного подробностей.");
      }

      closeM(true);
      if (data.kind === "task") {
        const plannedDate = typeof data.planDate === "string" ? data.planDate : "";
        const pre = {
          t: title,
          sub: String(data.direction || "").trim().slice(0, 180),
          planDate: plannedDate,
          s0: plannedDate,
          d: typeof data.dueDate === "string" ? data.dueDate : "",
          desc: String(data.description || "").slice(0, 20000),
          subtasks: Array.isArray(data.subtasks)
            ? data.subtasks.map(step => {
                const text = typeof step === "string" ? step : String(step?.t ?? step?.text ?? "");
                return text.trim().slice(0, 180);
              }).filter(Boolean).slice(0, 10).map(t => ({ t, done: false }))
            : []
        };
        const matchedBlock = blocks.find(block => block.id === data.blockId);
        if (matchedBlock) pre.b = matchedBlock.id;
        if (Number.isFinite(data.estimatedHours)) {
          pre.h = Math.max(0, Math.min(1000, data.estimatedHours));
        }
        if ([1, 2, 3].includes(Number(data.priority))) pre.p = Number(data.priority);
        formT(null, pre);
        if (pre.subtasks.length) {
          document.getElementById("taskExtraChecklist")?.classList.add("ai-generated-checklist");
        }
      } else {
        const eventDate = typeof data.eventDate === "string" && validISODate(data.eventDate)
          ? data.eventDate
          : ds(today);
        const endDate = typeof data.eventEndDate === "string" &&
          validISODate(data.eventEndDate) && data.eventEndDate >= eventDate
          ? data.eventEndDate
          : eventDate;
        const allDay = data.allDay === true;
        formE(null, {
          k: "work",
          t: title,
          date: eventDate,
          endDate,
          a: typeof data.startTime === "string" && validTime(data.startTime)
            ? data.startTime
            : (allDay ? "00:00" : "10:00"),
          z: typeof data.endTime === "string" && validTime(data.endTime)
            ? data.endTime
            : (allDay ? "23:59" : "11:00"),
          allDay,
          p: String(data.place || "").slice(0, 240),
          desc: String(data.description || "").slice(0, 20000)
        });
      }
    } catch (error) {
      if (!document.getElementById("aiModePrompt")) return;
      if (CLOUD.authRequired) {
        closeM(true);
        showCloudAuth();
        return;
      }
      console.warn("Wild Workspace AI parse:", error);
      showAiModeError(error?.message || (en
        ? "Could not analyse this request."
        : "Не удалось разобрать запрос."));
    } finally {
      if (button?.isConnected) {
        button.disabled = false;
        button.removeAttribute("aria-busy");
        button.innerHTML = original || GEMINI_MARK +
          (en ? "Parse request" : "Разобрать запрос");
      }
    }
  }

  // Capture the AI controls so the existing task/event click handler does not treat the
  // new FAB entry as an ordinary task or event action.
  document.addEventListener("click", event => {
    const target = event.target instanceof Element ? event.target : null;
    const openButton = target?.closest("[data-ai-mode-open]");
    const mobileAction = target?.closest('[data-mobile-add="ai"]');
    const parseButton = target?.closest("[data-ai-parse]");
    if (!openButton && !mobileAction && !parseButton) return;
    event.preventDefault();
    event.stopPropagation();
    if (parseButton) void parseAiEntry(parseButton);
    else showAiMode();
  }, true);
})();