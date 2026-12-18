(() => {
  "use strict";

  const MAX_MESSAGES = 12;
  const MAX_ACTIONS = 20;
  let session = null;
  let observersReady = false;

  const $ = id => document.getElementById(id);
  const esc = value => String(value == null ? "" : value).replace(/[&<>"']/g, ch => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[ch]);
  const tr = (ru, en) => SET?.locale === "en" ? en : ru;
  const own = (obj, key) => Object.prototype.hasOwnProperty.call(obj || {}, key);
  const dateOK = value => typeof value === "string" && validISODate(value);
  const timeOK = value => typeof value === "string" && validTime(value);
  const task = id => (Array.isArray(T) ? T : []).find(item => sameId(item.id, id)) || null;
  const event = id => (Array.isArray(E) ? E : []).find(item => sameId(item.id, id)) || null;

  function error(message) {
    const node = $("aiModeError");
    if (node) {
      node.textContent = String(message || "");
      node.hidden = !message;
    } else if (message) toast(String(message));
  }

  function watchClose() {
    if (observersReady) return;
    const modal = $("md");
    const overlay = $("ov");
    if (!modal || !overlay) return;
    const observer = new MutationObserver(() => {
      if (session && (!overlay.classList.contains("on") || !modal.querySelector(".ai-assistant"))) {
        session = null;
      }
    });
    observer.observe(modal, { childList: true, subtree: true });
    observer.observe(overlay, { attributes: true, attributeFilter: ["class"] });
    observersReady = true;
  }

  function showAiMode() {
    if (!AUTH?.user || CLOUD.authRequired) {
      if (CLOUD.authRequired) showCloudAuth();
      else handleCloud("auth");
      return;
    }

    session = {
      messages: [{
        role: "assistant",
        text: tr(
          "Помогу разобраться с задачами и мероприятиями: найти нужные записи, перестроить расписание, разбить проект на шаги или подготовить несколько связанных изменений. Перед применением покажу план.",
          "I can find and organise tasks and events, reschedule them, break a project into steps, or prepare related changes. I will show the plan before applying it."
        )
      }],
      proposal: [],
      busy: false,
      requestId: 0
    };

    const en = SET.locale === "en";
    openM(
      '<section class="ai-assistant">' +
        '<header class="ai-assistant-head"><div>' +
          '<div class="modal-eyebrow"><span class="i">auto_awesome</span>' +
            (en ? "AI ASSISTANT" : "ИИ-ПОМОЩНИК") +
          '</div><h3>' + (en ? "What should we work through?" : "Что разберём?") + '</h3>' +
        '</div><button type="button" class="ai-assistant-close" data-close aria-label="' +
          (en ? "Close" : "Закрыть") + '"><span class="i">close</span></button></header>' +
        '<div class="ai-chat-feed" id="aiChatFeed" aria-live="polite"></div>' +
        '<p id="aiModeError" class="ai-mode-error" role="alert" aria-live="polite" hidden></p>' +
        '<div class="ai-chat-compose"><textarea id="aiModePrompt" maxlength="1600" rows="2" ' +
          'placeholder="' + (en ? "Describe what needs to change…" : "Опиши, что нужно сделать…") + '" ' +
          'aria-label="' + (en ? "Message" : "Сообщение") + '"></textarea>' +
          '<button type="button" class="btn n ai-chat-send" data-ai-send disabled aria-label="' +
            (en ? "Send" : "Отправить") + '"><span class="i">arrow_upward</span></button>' +
        '</div><div class="ai-assistant-foot">' +
          (en ? "Only tasks and events. Nothing changes until you confirm." :
            "Только задачи и мероприятия. Без подтверждения ничего не изменится.") +
        '</div></section>'
    );
    watchClose();
    render();
    setTimeout(() => $("aiModePrompt")?.focus({ preventScroll: true }), 60);
  }

  function workspaceContext(prompt) {
    const words = String(prompt || "").toLocaleLowerCase().split(/[^\p{L}\p{N}]+/u).filter(word => word.length > 2);
    const score = item => {
      const source = [item?.t, item?.sub, item?.desc, item?.p].join(" ").toLocaleLowerCase();
      return words.reduce((sum, word) => sum + (source.includes(word) ? 1 : 0), 0);
    };
    const rank = list => list.map((item, index) => ({ item, index, score: score(item) }))
      .sort((a, b) => b.score - a.score || a.index - b.index)
      .slice(0, 120).map(row => row.item);
    const tasks = Array.isArray(T) ? T : [];
    const events = Array.isArray(E) ? E : [];

    return {
      tasks: rank(tasks).map(item => ({
        id: String(item.id), title: String(item.t || "").slice(0, 180),
        blockId: String(item.b || ""), direction: String(item.sub || "").slice(0, 120),
        planDate: dateOK(item.planDate) ? item.planDate : (dateOK(item.s0) ? item.s0 : null),
        dueDate: dateOK(item.d) ? item.d : null,
        estimatedHours: Number.isFinite(Number(item.h)) ? Number(item.h) : null,
        priority: Number.isFinite(Number(item.p)) ? Number(item.p) : null,
        status: String(item.s || "todo"), description: String(item.desc || "").slice(0, 320),
        subtasks: Array.isArray(item.subtasks) ? item.subtasks.slice(0, 8).map(step => String(step?.t || "").slice(0, 100)) : [],
        repeating: !!item.repeatRule, updatedAt: String(item.updatedAt || "")
      })),
      events: rank(events).map(item => ({
        id: String(item.id), title: String(item.t || "").slice(0, 180),
        kind: String(item.k || "work"), eventDate: dateOK(item.date) ? item.date : null,
        eventEndDate: dateOK(item.endDate) ? item.endDate : null,
        startTime: String(item.a || ""), endTime: String(item.z || ""),
        allDay: !!item.allDay, place: String(item.p || "").slice(0, 160),
        description: String(item.desc || "").slice(0, 240), recurrence: String(item.rec || "none"),
        weekdays: Array.isArray(item.wd) ? item.wd.slice(0, 7) : [],
        until: dateOK(item.until) ? item.until : null,
        excludedDates: Array.isArray(item.ex) ? item.ex.slice(0, 20) : [],
        updatedAt: String(item.updatedAt || "")
      })),
      totalTasks: tasks.length, totalEvents: events.length,
      tasksTruncated: tasks.length > 120, eventsTruncated: events.length > 120,
      blocks: orderedBlockEntries().map(([id, block]) => ({ id: String(id), name: String(block?.n || "") })).slice(0, 80),
      directions: [...new Set(tasks.map(item => String(item?.sub || "").trim()).filter(Boolean))].slice(0, 60)
    };
  }

  function render() {
    if (!session) return;
    const feed = $("aiChatFeed");
    if (!feed) return;
    const messages = session.messages.map(message =>
      '<div class="ai-chat-message ' + (message.role === "user" ? "is-user" : "is-assistant") + '">' +
        '<div class="ai-chat-bubble">' + esc(message.text).replace(/\n/g, "<br>") + '</div></div>'
    ).join("");
    const preview = session.proposal.length ? proposalMarkup() : "";
    const busy = session.busy
      ? '<div class="ai-chat-message is-assistant"><div class="ai-chat-bubble ai-chat-thinking"><span></span><span></span><span></span></div></div>'
      : "";
    feed.innerHTML = messages + preview + busy;
    feed.scrollTop = feed.scrollHeight;
    const input = $("aiModePrompt");
    const send = document.querySelector("[data-ai-send]");
    if (input) input.disabled = session.busy;
    if (send) {
      send.disabled = session.busy || !String(input?.value || "").trim();
      send.innerHTML = session.busy ? '<span class="i">progress_activity</span>' : '<span class="i">arrow_upward</span>';
    }
  }

  function currentRecord(action) {
    return action.type === "task" ? task(action.id) : event(action.id);
  }

  const fieldLabels = {
    title: ["Название", "Title"], blockId: ["Блок", "Block"], direction: ["Направление", "Direction"],
    planDate: ["Плановая дата", "Planned date"], dueDate: ["Дедлайн", "Deadline"],
    estimatedHours: ["Оценка", "Estimate"], priority: ["Важность", "Priority"],
    status: ["Статус", "Status"], description: ["Описание", "Description"], subtasks: ["Шаги", "Steps"],
    kind: ["Тип", "Type"], eventDate: ["Дата", "Date"], eventEndDate: ["До", "Until"],
    startTime: ["Начало", "Starts"], endTime: ["Окончание", "Ends"], allDay: ["Время", "Time"],
    place: ["Место", "Place"], recurrence: ["Повтор", "Repeat"], weekdays: ["Дни недели", "Weekdays"],
    until: ["Повторять до", "Repeat until"]
  };

  function formatValue(key, value) {
    if (value == null || value === "") return tr("не задано", "not set");
    if (key === "estimatedHours") return value + " ч";
    if (key === "subtasks") return Array.isArray(value) ? value.join(" · ") : String(value);
    if (key === "weekdays") return Array.isArray(value) ? value.join(", ") : String(value);
    if (key === "allDay") return value ? tr("Весь день", "All day") : tr("По времени", "Timed");
    if (key === "priority") return ({ 1: tr("Высокая", "High"), 2: tr("Средняя", "Medium"), 3: tr("Низкая", "Low") })[value] || String(value);
    if (key === "status") return ({ todo: tr("К выполнению", "To do"), doing: tr("В работе", "In progress"), wait: tr("Ожидает", "Waiting"), done: tr("Выполнена", "Done") })[value] || String(value);
    if (key === "recurrence") return ({ none: tr("Нет", "None"), day: tr("Каждый день", "Daily"), week: tr("Каждую неделю", "Weekly"), biweek: tr("Раз в две недели", "Every two weeks"), month: tr("Каждый месяц", "Monthly"), year: tr("Каждый год", "Yearly") })[value] || String(value);
    if (key === "blockId") return BL?.[value]?.n || String(value);
    return String(value);
  }

  function previousValue(action, key) {
    const current = currentRecord(action);
    if (!current) return undefined;
    if (action.type === "task") return ({
      title: current.t, blockId: current.b, direction: current.sub,
      planDate: current.planDate || current.s0, dueDate: current.d,
      estimatedHours: current.h, priority: current.p, status: current.s,
      description: current.desc, subtasks: (current.subtasks || []).map(step => step.t)
    })[key];
    return ({
      title: current.t, kind: current.k, eventDate: current.date, eventEndDate: current.endDate,
      startTime: current.a, endTime: current.z, allDay: current.allDay, place: current.p,
      description: current.desc, recurrence: current.rec, weekdays: current.wd, until: current.until
    })[key];
  }

  function proposalItem(action, index) {
    const isTask = action.type === "task";
    const current = action.operation === "create" ? null : currentRecord(action);
    const patch = isTask ? action.task : action.event;
    const name = action.operation === "delete" ? current?.t : (patch?.title || current?.t || "");
    const verb = action.operation === "create" ? tr("Создать", "Create") :
      action.operation === "update" ? tr("Изменить", "Update") : tr("Удалить", "Delete");
    const noun = isTask ? tr("задачу", "task") : tr("мероприятие", "event");
    let details = "";

    if (action.operation === "delete") {
      const scope = action.type !== "event" || !current?.rec || current.rec === "none" ? "" :
        ({ one: tr("Только это повторение", "This occurrence only"), future: tr("Это и следующие", "This and future occurrences"), series: tr("Вся серия", "Entire series") })[action.scope] || "";
      details = '<div class="ai-action-detail">' + (current ? esc(current.t) : "") +
        (scope ? '<small>' + esc(scope) + '</small>' : "") + '</div>';
    } else {
      const fields = Array.isArray(patch?.fields) ? patch.fields : [];
      details = '<div class="ai-action-detail">' + fields.map(key => {
        if (!fieldLabels[key]) return "";
        const value = formatValue(key, patch[key]);
        const before = previousValue(action, key);
        const change = action.operation === "update"
          ? '<s>' + esc(formatValue(key, before)) + '</s><i>→</i>'
          : "";
        return '<div class="ai-action-change"><span>' + esc(tr(...fieldLabels[key])) +
          '</span><b>' + change + esc(value) + '</b></div>';
      }).join("") + (action.type === "event" && action.scope === "one"
        ? '<small>' + esc(tr("Изменится только выбранное повторение.", "Only the selected occurrence changes.")) + '</small>'
        : action.type === "event" && action.scope === "series"
          ? '<small>' + esc(tr("Изменится вся серия мероприятия.", "The entire event series will change.")) + '</small>' : "") +
      '</div>';
    }
    return '<label class="ai-action-row"><input type="checkbox" data-ai-action-toggle="' + index + '" ' +
      (action.selected === false ? "" : "checked") + '><span class="ai-action-body"><b>' +
      esc(verb + " " + noun + (name ? " · " + name : "")) + '</b>' + details + '</span></label>';
  }

  function proposalMarkup() {
    const count = session.proposal.filter(action => action.selected !== false).length;
    const singleCreate = session.proposal.length === 1 && session.proposal[0].operation === "create";
    return '<section class="ai-action-proposal"><div class="ai-action-proposal-head"><b>' +
      esc(tr("Предлагаемые изменения", "Proposed changes")) + '</b><span>' + session.proposal.length +
      '</span></div>' + session.proposal.map(proposalItem).join("") +
      '<div class="ai-action-controls"><button type="button" class="btn n o" data-ai-discard>' +
      esc(tr("Отклонить", "Discard")) + '</button><button type="button" class="btn n" data-ai-apply>' +
      '<span class="i">check</span>' + esc(singleCreate ? tr("Проверить в форме", "Review in form") :
        tr("Применить выбранное", "Apply selected")) + (singleCreate ? "" : " · " + count) +
      '</button></div><p class="ai-action-note">' + esc(tr(
        "Проверь каждое изменение. Для удаления нужно отдельное подтверждение здесь; после применения его можно отменить.",
        "Review each change. Deletion requires confirmation here and can be undone after applying."
      )) + '</p></section>';
  }

  function mapTaskForm(data) {
    const fields = new Set(data?.fields || []);
    const planDate = fields.has("planDate") && dateOK(data.planDate) ? data.planDate : "";
    return {
      t: data.title || "",
      b: fields.has("blockId") && data.blockId && BL?.[data.blockId] ? data.blockId : orderedBlockEntries()[0]?.[0],
      sub: fields.has("direction") ? (data.direction || "") : "",
      planDate, s0: planDate,
      d: fields.has("dueDate") && dateOK(data.dueDate) ? data.dueDate : "",
      h: fields.has("estimatedHours") && Number.isFinite(Number(data.estimatedHours)) ? Number(data.estimatedHours) : 2,
      p: fields.has("priority") && [1,2,3].includes(Number(data.priority)) ? Number(data.priority) : 2,
      desc: fields.has("description") ? (data.description || "") : "",
      subtasks: fields.has("subtasks") && Array.isArray(data.subtasks) ? data.subtasks.map(t => ({ t: String(t), done: false })) : []
    };
  }

  function mapEventForm(data) {
    const fields = new Set(data?.fields || []);
    const allDay = fields.has("allDay") ? data.allDay === true : true;
    const date = fields.has("eventDate") && dateOK(data.eventDate) ? data.eventDate : ds(today);
    let endDate = fields.has("eventEndDate") && dateOK(data.eventEndDate) && data.eventEndDate >= date ? data.eventEndDate : date;
    const startTime = fields.has("startTime") && timeOK(data.startTime) ? data.startTime : "";
    let endTime = fields.has("endTime") && timeOK(data.endTime) ? data.endTime : "";
    if (!allDay && startTime && !endTime) {
      const [hours, minutes] = startTime.split(":").map(Number);
      const total = hours * 60 + minutes + 60;
      endTime = String(Math.floor((total % 1440) / 60)).padStart(2, "0") + ":" + String(total % 60).padStart(2, "0");
      if (total >= 1440 && endDate === date) endDate = ds(addD(pd(date), 1));
    }
    return {
      k: fields.has("kind") && data.kind === "holiday" ? "holiday" : "work",
      t: data.title || "", date, endDate,
      a: allDay ? "00:00" : (startTime || "10:00"),
      z: allDay ? "23:59" : (endTime || "11:00"),
      allDay, p: fields.has("place") ? (data.place || "") : "",
      desc: fields.has("description") ? (data.description || "") : "",
      rec: fields.has("recurrence") && ["none","day","week","biweek","month","year"].includes(data.recurrence) ? data.recurrence : "none",
      wd: fields.has("weekdays") && Array.isArray(data.weekdays) ? data.weekdays : [],
      until: fields.has("until") && dateOK(data.until) ? data.until : ""
    };
  }

  function patchTask(current, patch, stamp) {
    const fields = new Set(patch?.fields || []);
    const next = deepCloneData(current);
    if (fields.has("title")) next.t = patch.title || "";
    if (fields.has("blockId")) next.b = patch.blockId && BL?.[patch.blockId] ? patch.blockId : (current.b || orderedBlockEntries()[0]?.[0]);
    if (fields.has("direction")) next.sub = patch.direction || "";
    if (fields.has("planDate")) next.planDate = patch.planDate || "";
    if (fields.has("dueDate")) next.d = patch.dueDate || "";
    if (fields.has("estimatedHours")) next.h = patch.estimatedHours == null ? 0 : Number(patch.estimatedHours);
    if (fields.has("priority") && [1,2,3].includes(Number(patch.priority))) next.p = Number(patch.priority);
    if (fields.has("status") && ["todo","doing","wait","done"].includes(patch.status)) next.s = patch.status;
    if (fields.has("description")) next.desc = patch.description || "";
    if (fields.has("subtasks")) next.subtasks = (patch.subtasks || []).map((text, index) => ({
      id: "ai-step-" + Date.now().toString(36) + "-" + index, t: String(text), done: false
    }));
    if (next.planDate && next.d && next.planDate > next.d) {
      throw new Error(tr("Плановая дата задачи не может быть позже дедлайна.", "A planned date cannot be after its deadline."));
    }
    if (next.s === "done" && current.s !== "done") next.completedAt = stamp;
    if (next.s !== "done") delete next.completedAt;
    next.updatedAt = stamp;
    const sanitized = sanitizeTask(next);
    if (!sanitized) throw new Error(tr("Не удалось проверить задачу.", "Could not validate the task."));
    return sanitized;
  }

  function patchEvent(current, patch, stamp) {
    const fields = new Set(patch?.fields || []);
    const next = deepCloneData(current);
    if (fields.has("title")) next.t = patch.title || "";
    if (fields.has("kind")) next.k = patch.kind === "holiday" ? "holiday" : "work";
    if (fields.has("eventDate")) next.date = patch.eventDate || current.date;
    if (fields.has("eventEndDate")) next.endDate = patch.eventEndDate || next.date;
    else if (fields.has("eventDate") && next.endDate < next.date) next.endDate = next.date;
    if (fields.has("startTime")) next.a = patch.startTime || "10:00";
    if (fields.has("endTime")) next.z = patch.endTime || "11:00";
    if (fields.has("allDay")) next.allDay = patch.allDay === true;
    if (fields.has("place")) next.p = patch.place || "";
    if (fields.has("description")) next.desc = patch.description || "";
    if (fields.has("recurrence")) next.rec = patch.recurrence || "none";
    if (fields.has("weekdays")) next.wd = Array.isArray(patch.weekdays) ? patch.weekdays : [];
    if (fields.has("until")) next.until = patch.until || "";
    next.updatedAt = stamp;
    const sanitized = sanitizeEvent(next);
    if (!sanitized) throw new Error(tr("Не удалось проверить мероприятие.", "Could not validate the event."));
    return sanitized;
  }

  function createTask(data, stamp) {
    const fields = new Set(data?.fields || []);
    const title = String(data?.title || "").trim();
    if (!title) throw new Error(tr("У новой задачи нет названия.", "A new task needs a title."));
    const planDate = fields.has("planDate") && dateOK(data.planDate) ? data.planDate : "";
    const dueDate = fields.has("dueDate") && dateOK(data.dueDate) ? data.dueDate : "";
    if (planDate && dueDate && planDate > dueDate) throw new Error(tr("Плановая дата позже дедлайна.", "The planned date is after the deadline."));
    const row = sanitizeTask({
      id: nid(), t: title,
      b: fields.has("blockId") && BL?.[data.blockId] ? data.blockId : (orderedBlockEntries()[0]?.[0] || "study"),
      sub: fields.has("direction") ? String(data.direction || "") : "",
      planDate, s0: planDate, d: dueDate,
      h: fields.has("estimatedHours") && Number.isFinite(Number(data.estimatedHours)) ? Number(data.estimatedHours) : 0,
      p: fields.has("priority") && [1,2,3].includes(Number(data.priority)) ? Number(data.priority) : 2,
      s: fields.has("status") && ["todo","doing","wait","done"].includes(data.status) ? data.status : "todo",
      desc: fields.has("description") ? String(data.description || "") : "",
      subtasks: fields.has("subtasks") && Array.isArray(data.subtasks) ? data.subtasks.map((text, i) => ({
        id: "ai-new-step-" + Date.now().toString(36) + "-" + i, t: String(text), done: false
      })) : [],
      links: [], attachments: [], updatedAt: stamp
    });
    if (!row) throw new Error(tr("Не удалось подготовить задачу.", "Could not prepare the task."));
    return row;
  }

  function createEvent(data, stamp) {
    const fields = new Set(data?.fields || []);
    const title = String(data?.title || "").trim();
    const date = fields.has("eventDate") && dateOK(data.eventDate) ? data.eventDate : "";
    if (!title || !date) throw new Error(tr("Для мероприятия нужны название и дата.", "An event needs a title and date."));
    const allDay = fields.has("allDay") ? data.allDay === true : true;
    const endDate = fields.has("eventEndDate") && dateOK(data.eventEndDate) && data.eventEndDate >= date ? data.eventEndDate : date;
    const row = sanitizeEvent({
      id: nid(), t: title, k: fields.has("kind") && data.kind === "holiday" ? "holiday" : "work",
      date, endDate, a: allDay ? "00:00" : (fields.has("startTime") && timeOK(data.startTime) ? data.startTime : "10:00"),
      z: allDay ? "23:59" : (fields.has("endTime") && timeOK(data.endTime) ? data.endTime : "11:00"),
      allDay, p: fields.has("place") ? String(data.place || "") : "",
      desc: fields.has("description") ? String(data.description || "") : "",
      rec: fields.has("recurrence") && ["none","day","week","biweek","month","year"].includes(data.recurrence) ? data.recurrence : "none",
      wd: fields.has("weekdays") && Array.isArray(data.weekdays) ? data.weekdays : [],
      until: fields.has("until") && dateOK(data.until) ? data.until : "", ex: [], links: [], updatedAt: stamp
    });
    if (!row) throw new Error(tr("Не удалось подготовить мероприятие.", "Could not prepare the event."));
    return row;
  }

  function validateTarget(action) {
    const current = currentRecord(action);
    if (!current) throw new Error(tr("Один из объектов уже удалён. Запроси обновлённый план.", "One of the objects was deleted. Ask for an updated plan."));
    if (String(current.updatedAt || "") !== String(action.expectedUpdatedAt || "")) {
      throw new Error(tr(
        "Один из объектов изменился после подготовки плана. Ничего не применено — запроси новый план.",
        "One of the objects changed after the plan was prepared. Nothing was applied; ask for an updated plan."
      ));
    }
    return current;
  }

  function openSingleForm(actions) {
    if (actions.length !== 1) return false;
    const action = actions[0];
    const stamp = new Date().toISOString();
    if (action.operation === "create") {
      session = null;
      closeM(true);
      if (action.type === "task") {
        const pre = mapTaskForm(action.task);
        formT(null, pre);
        if (pre.subtasks.length) $("taskExtraChecklist")?.classList.add("ai-generated-checklist");
      } else {
        formE(null, mapEventForm(action.event));
      }
      return true;
    }
    if (action.operation !== "update") return false;

    const current = validateTarget(action);
    if (action.type === "task") {
      if ((action.task?.fields || []).includes("status")) return false;
      const updated = patchTask(current, action.task, stamp);
      const generatedChecklist = (action.task?.fields || []).includes("subtasks") && updated.subtasks?.length;
      session = null;
      closeM(true);
      formT(updated);
      if (generatedChecklist) $("taskExtraChecklist")?.classList.add("ai-generated-checklist");
      return true;
    }

    if (current.rec !== "none" && action.scope === "one") {
      const occurrence = action.occurrenceDate;
      if (!dateOK(occurrence) || !evOn(pd(occurrence)).some(row => sameId(row.id, action.id) && row._occDate === occurrence)) {
        throw new Error(tr("Выбранное повторение уже недоступно.", "The selected occurrence is no longer available."));
      }
      const updated = patchEvent(current, action.event, stamp);
      const fields = new Set(action.event?.fields || []);
      const span = eventSpanDays(current);
      const occurrenceStart = fields.has("eventDate") && dateOK(action.event.eventDate) ? action.event.eventDate : occurrence;
      const occurrenceEnd = fields.has("eventEndDate") && dateOK(action.event.eventEndDate) && action.event.eventEndDate >= occurrenceStart
        ? action.event.eventEndDate : ds(addD(pd(occurrenceStart), span));
      const adjusted = Object.assign({}, updated, {
        id: current.id, date: occurrenceStart, endDate: occurrenceEnd,
        rec: "none", wd: [], until: "", ex: []
      });
      session = null;
      closeM(true);
      formE(adjusted, null, { scope: "single", occurrence });
      return true;
    }

    const updated = patchEvent(current, action.event, stamp);
    session = null;
    closeM(true);
    formE(updated);
    return true;
  }

  function applyBatch(actions) {
    if (!actions.length || actions.length > MAX_ACTIONS) {
      throw new Error(tr("Выбери от одного до двадцати действий.", "Select between one and twenty actions."));
    }
    const stamp = new Date().toISOString();
    const touched = new Set();
    const prepared = actions.map(action => {
      if (!["task","event"].includes(action.type) || !["create","update","delete"].includes(action.operation)) {
        throw new Error(tr("В плане есть неподдерживаемое действие.", "The proposal contains an unsupported action."));
      }
      if (action.operation === "create") {
        return { action, value: action.type === "task" ? createTask(action.task, stamp) : createEvent(action.event, stamp) };
      }
      const key = action.type + ":" + action.id;
      if (touched.has(key)) throw new Error(tr("В плане несколько изменений одного объекта. Раздели их на два запроса.", "The proposal changes the same object more than once. Split it into two requests."));
      touched.add(key);
      const current = validateTarget(action);
      if (action.operation === "update") {
        if (action.type === "task") {
          const fields = new Set(action.task?.fields || []);
          if (current.repeatRule && (fields.has("planDate") || fields.has("dueDate"))) {
            throw new Error(tr("Расписание повторяющейся задачи меняй через обычную форму.", "Change a repeating task schedule in its regular form."));
          }
          if (current.repeatRule && fields.has("status") && action.task.status === "done") {
            throw new Error(tr("Повторяющуюся задачу заверши обычной кнопкой выполнения, чтобы создать следующее повторение.", "Complete a repeating task with its regular completion control so the next occurrence is created."));
          }
          return { action, current, value: patchTask(current, action.task, stamp) };
        }
        if (current.rec !== "none" && action.scope === "one") {
          const occurrence = action.occurrenceDate;
          if (!dateOK(occurrence) || !evOn(pd(occurrence)).some(row => sameId(row.id, action.id) && row._occDate === occurrence)) {
            throw new Error(tr("Выбранное повторение уже недоступно.", "The selected occurrence is no longer available."));
          }
          const updated = patchEvent(current, action.event, stamp);
          const fields = new Set(action.event?.fields || []);
          const span = eventSpanDays(current);
          const occurrenceStart = fields.has("eventDate") && dateOK(action.event.eventDate) ? action.event.eventDate : occurrence;
          const occurrenceEnd = fields.has("eventEndDate") && dateOK(action.event.eventEndDate) && action.event.eventEndDate >= occurrenceStart
            ? action.event.eventEndDate : ds(addD(pd(occurrenceStart), span));
          const clone = Object.assign({}, updated, {
            id: nid(), date: occurrenceStart, endDate: occurrenceEnd,
            rec: "none", wd: [], until: "", ex: []
          });
          return { action, current, value: sanitizeEvent(clone), occurrence };
        }
        if (current.rec !== "none" && action.scope !== "series") {
          throw new Error(tr("Уточни, менять одно повторение или всю серию.", "Choose one occurrence or the whole series."));
        }
        return { action, current, value: patchEvent(current, action.event, stamp) };
      }
      if (action.type === "event" && current.rec !== "none") {
        if (!["one","future","series"].includes(action.scope)) {
          throw new Error(tr("Уточни область удаления повторяющегося мероприятия.", "Choose the scope for deleting the recurring event."));
        }
        if (["one","future"].includes(action.scope)) {
          const occurrence = action.occurrenceDate;
          if (!dateOK(occurrence) || !evOn(pd(occurrence)).some(row => sameId(row.id, action.id) && row._occDate === occurrence)) {
            throw new Error(tr("Не удалось проверить выбранное повторение.", "Could not verify the selected occurrence."));
          }
        }
      }
      return { action, current };
    });

    const beforeTasks = deepCloneData(T);
    const beforeEvents = deepCloneData(E);
    const deletions = prepared.filter(row => row.action.operation === "delete");
    const attachments = deletions.filter(row => row.action.type === "task")
      .flatMap(row => row.current?.attachments || []);
    if (deletions.length) armUndoDelete(tr("Удаления из ИИ-помощника выполнены", "AI assistant deletions applied"), attachments);

    try {
      prepared.forEach(row => {
        const action = row.action;
        if (action.operation === "create") {
          if (action.type === "task") T.push(row.value);
          else E.push(row.value);
          return;
        }
        if (action.operation === "update" && action.type === "task") {
          Object.assign(task(action.id), row.value);
          return;
        }
        if (action.operation === "update" && action.type === "event") {
          const target = event(action.id);
          if (action.scope === "one" && target.rec !== "none") {
            target.ex = [...new Set([...(target.ex || []), row.occurrence])];
            target.updatedAt = stamp;
            E.push(row.value);
          } else {
            Object.assign(target, row.value);
          }
          return;
        }
        if (action.operation === "delete" && action.type === "task") {
          T = T.filter(item => !sameId(item.id, action.id));
          return;
        }
        if (action.operation === "delete" && action.type === "event") {
          const target = event(action.id);
          if (target.rec !== "none" && action.scope === "one") {
            target.ex = [...new Set([...(target.ex || []), action.occurrenceDate])];
            target.updatedAt = stamp;
          } else if (target.rec !== "none" && action.scope === "future" && action.occurrenceDate > target.date) {
            const cutoff = ds(addD(pd(action.occurrenceDate), -1));
            target.until = target.until && target.until < cutoff ? target.until : cutoff;
            target.ex = (target.ex || []).filter(date => date < action.occurrenceDate);
            target.updatedAt = stamp;
          } else {
            E = E.filter(item => !sameId(item.id, action.id));
            T.forEach(item => { if (sameId(item.ev, action.id)) item.ev = null; });
          }
        }
      });

      if (!save()) throw new Error(tr("Не удалось сохранить изменения на устройстве.", "Could not save changes on this device."));
      if (deletions.length) sealUndoDelete();
      recordActivity("ai", tr("ИИ-помощник изменил задачи и мероприятия", "AI assistant changed tasks and events"));
      all();
      toast(tr("Изменения применены", "Changes applied"));
      session = null;
      closeM(true);
    } catch (failure) {
      T = beforeTasks;
      E = beforeEvents;
      if (deletions.length) cancelUndoDeleteAttempt();
      throw failure;
    }
  }

  function applySelected() {
    if (!session || session.busy) return;
    const selected = session.proposal.filter(action => action.selected !== false);
    if (!selected.length) return error(tr("Выбери хотя бы одно изменение.", "Select at least one change."));
    try {
      if (openSingleForm(selected)) return;
      applyBatch(selected);
    } catch (failure) {
      error(failure?.message || tr("Не удалось применить изменения.", "Could not apply changes."));
    }
  }

  async function send() {
    const current = session;
    if (!current || current.busy) return;
    const input = $("aiModePrompt");
    const prompt = String(input?.value || "").trim();
    if (!prompt) return error(tr("Напиши, что нужно сделать.", "Describe what needs to be done."));
    if (!AUTH?.user || CLOUD.authRequired) {
      session = null;
      closeM(true);
      showCloudAuth();
      return;
    }
    const previousProposal = current.proposal.filter(item => item.selected !== false).map(item => deepCloneData(item));
    current.proposal = [];
    current.messages.push({ role: "user", text: prompt });
    if (current.messages.length > MAX_MESSAGES) current.messages = current.messages.slice(-MAX_MESSAGES);
    current.busy = true;
    const requestId = ++current.requestId;
    if (input) input.value = "";
    error("");
    render();

    try {
      let timezone = "Europe/Helsinki";
      try { timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || timezone; } catch (_) {}
      const response = await cloudApi("/functions/v1/gemini-assistant", {
        method: "POST",
        body: JSON.stringify({
          messages: current.messages,
          context: workspaceContext(prompt),
          pendingProposal: previousProposal,
          now: new Date().toISOString(),
          timezone,
          locale: SET.locale
        }),
        timeoutMs: 50000
      });
      if (session !== current || current.requestId !== requestId) return;
      const data = response?.data;
      if (!response?.ok || !data || typeof data.reply !== "string") {
        throw new Error(data?.error || tr("ИИ не вернул ответ. Попробуй ещё раз.", "AI returned no answer. Please try again."));
      }
      current.messages.push({ role: "assistant", text: String(data.reply).slice(0, 5000) });
      current.proposal = Array.isArray(data.actions)
        ? data.actions.slice(0, MAX_ACTIONS).map(action => ({ ...action, selected: true }))
        : [];
    } catch (failure) {
      if (session !== current || current.requestId !== requestId) return;
      current.proposal = previousProposal;
      current.messages.push({
        role: "assistant",
        text: failure?.message || tr("Не удалось связаться с ИИ-помощником.", "Could not reach the AI assistant.")
      });
      console.warn("Wild Workspace AI assistant:", failure);
    } finally {
      if (session === current && current.requestId === requestId) {
        current.busy = false;
        render();
      }
    }
  }

  document.addEventListener("click", eventObject => {
    const target = eventObject.target instanceof Element ? eventObject.target : null;
    const open = target?.closest("[data-ai-mode-open], [data-mobile-add='ai']");
    const sendButton = target?.closest("[data-ai-send]");
    const applyButton = target?.closest("[data-ai-apply]");
    const discardButton = target?.closest("[data-ai-discard]");
    if (target?.closest(".ai-assistant [data-close]")) session = null;
    if (!open && !sendButton && !applyButton && !discardButton) return;
    eventObject.preventDefault();
    eventObject.stopPropagation();
    if (open) showAiMode();
    else if (sendButton) void send();
    else if (applyButton) applySelected();
    else if (discardButton && session) {
      session.proposal = [];
      error("");
      render();
    }
  }, true);

  document.addEventListener("change", eventObject => {
    const target = eventObject.target instanceof Element ? eventObject.target : null;
    const checkbox = target?.closest("[data-ai-action-toggle]");
    if (!checkbox || !session) return;
    const index = Number(checkbox.dataset.aiActionToggle);
    if (Number.isInteger(index) && session.proposal[index]) {
      session.proposal[index].selected = !!checkbox.checked;
      render();
    }
  }, true);

  document.addEventListener("input", eventObject => {
    if (eventObject.target?.id === "aiModePrompt" && session) {
      const sendButton = document.querySelector("[data-ai-send]");
      if (sendButton) sendButton.disabled = session.busy || !String(eventObject.target.value || "").trim();
    }
  });

  document.addEventListener("keydown", eventObject => {
    if (eventObject.target?.id !== "aiModePrompt" || eventObject.key !== "Enter" || eventObject.shiftKey) return;
    eventObject.preventDefault();
    void send();
  });
})();