(() => {
  "use strict";
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));

  let eventDrag = null;
  let suppressCalendarClickUntil = 0;
  let dragTip = null;
  const HOLD_MS = 430;
  const MOVE_SLOP = 10;

  function cancelDrag(state, restore = true) {
    if (!state) return;
    clearTimeout(state.timer);
    state.el.classList.remove("ww-longpress-armed");
    if (restore) {
      state.el.style.transform = state.saved.transform;
      state.el.style.opacity = state.saved.opacity;
      state.el.style.zIndex = state.saved.zIndex;
      state.el.style.pointerEvents = state.saved.pointerEvents;
    }
    if (dragTip) dragTip.style.display = "none";
  }
  function getDragTip() {
    if (!dragTip) {
      dragTip = document.createElement("div");
      dragTip.className = "ww-drag-tip";
      document.body.appendChild(dragTip);
    }
    return dragTip;
  }
  function dateLabel(key) {
    const p = String(key || "").split("-").map(Number);
    if (p.length !== 3 || !p[0] || !p[1] || !p[2]) return key || "";
    const d = new Date(p[0], p[1] - 1, p[2]);
    return new Intl.DateTimeFormat(document.documentElement.lang === "en" ? "en-US" : "ru-RU",
      { weekday: "short", day: "numeric", month: "short" }).format(d);
  }
  function dropColumn(x) {
    return $$(".wc").find(c => { const r = c.getBoundingClientRect(); return x >= r.left && x < r.right; }) || null;
  }
  document.addEventListener("pointerdown", e => {
    const card = e.target instanceof Element ? e.target.closest(".we") : null;
    if (!card || e.pointerType !== "touch" || e.button > 0 || e.isPrimary === false) return;
    const r = card.getBoundingClientRect();
    const s = eventDrag = {
      pointerId: e.pointerId, el: card, id: card.dataset.oe, oldDate: card.dataset.od,
      x: e.clientX, y: e.clientY, offsetY: e.clientY - r.top, armed: false, dragging: false,
      saved: { transform: card.style.transform, opacity: card.style.opacity, zIndex: card.style.zIndex, pointerEvents: card.style.pointerEvents },
      timer: null
    };
    // Stop the app's old immediate-drag handler for touch pointers.
    e.stopPropagation();
    s.timer = setTimeout(() => {
      if (eventDrag !== s) return;
      s.armed = true;
      card.classList.add("ww-longpress-armed");
      try { navigator.vibrate && navigator.vibrate(9); } catch (_) {}
      const root = $("#pg-cal");
      if (root) root.dispatchEvent(new Event("touchcancel", { bubbles: true }));
    }, HOLD_MS);
  }, true);

  document.addEventListener("pointermove", e => {
    const s = eventDrag;
    if (!s || e.pointerId !== s.pointerId) return;
    e.stopPropagation();
    const dx = e.clientX - s.x, dy = e.clientY - s.y;
    if (!s.armed) {
      if (Math.hypot(dx, dy) > MOVE_SLOP) { cancelDrag(s); eventDrag = null; }
      return;
    }
    if (!s.dragging && Math.hypot(dx, dy) < 6) return;
    if (!s.dragging) {
      s.dragging = true;
      s.el.style.pointerEvents = "none"; s.el.style.zIndex = "40"; s.el.style.opacity = ".88";
    }
    s.el.style.transform = "translate3d(" + dx + "px," + dy + "px,0)";
    const c = dropColumn(e.clientX), tip = getDragTip();
    if (c) {
      const r = c.getBoundingClientRect(), hh = r.height / 24;
      let m = Math.round(((e.clientY - s.offsetY - r.top) / hh * 60) / 15) * 15;
      m = Math.max(0, Math.min(1425, m));
      const time = n => String(Math.floor(n / 60)).padStart(2, "0") + ":" + String(n % 60).padStart(2, "0");
      tip.textContent = dateLabel(c.dataset.col) + " · " + time(m);
    } else tip.textContent = document.documentElement.lang === "en" ? "Move to target day" : "Перемести на нужный день";
    tip.style.display = "block"; tip.style.left = (e.clientX + 14) + "px"; tip.style.top = (e.clientY + 14) + "px";
  }, true);

  function finishDrag(e, cancelled) {
    const s = eventDrag;
    if (!s || e.pointerId !== s.pointerId) return;
    clearTimeout(s.timer); e.stopPropagation(); eventDrag = null;
    s.el.classList.remove("ww-longpress-armed");
    if (dragTip) dragTip.style.display = "none";
    if (cancelled || !s.dragging) { cancelDrag(s); return; }

    e.preventDefault();
    suppressCalendarClickUntil = Date.now() + 700;
    const c = dropColumn(e.clientX);
    if (!c) { cancelDrag(s); if (typeof window.renderCal === "function") window.renderCal(); return; }
    const r = c.getBoundingClientRect(), hh = r.height / 24;
    let m = Math.round(((e.clientY - s.offsetY - r.top) / hh * 60) / 15) * 15;
    m = Math.max(0, Math.min(1425, m));
    // Keep recurring-event behavior in the app's existing move function.
    if (typeof window.moveEv === "function") window.moveEv(s.id, s.oldDate, c.dataset.col, m);
    else if (typeof window.renderCal === "function") window.renderCal();
  }
  document.addEventListener("pointerup", e => finishDrag(e, false), true);
  document.addEventListener("pointercancel", e => finishDrag(e, true), true);

  let draft = null, draftTimer = null;
  function clearDraft() {
    clearTimeout(draftTimer); draftTimer = null;
    if (draft) draft.remove();
    draft = null;
    document.body.classList.remove("ww-calendar-draft-active");
  }
  document.addEventListener("click", e => {
    if (Date.now() < suppressCalendarClickUntil && e.target instanceof Element && e.target.closest("#pg-cal")) {
      e.preventDefault(); e.stopImmediatePropagation(); return;
    }
    const target = e.target instanceof Element ? e.target : null;
    if (!target || target.closest(".we")) return;
    const column = target.closest("#pg-cal .wc");
    if (!column) return;
    clearDraft();
    const r = column.getBoundingClientRect(), hh = r.height / 24;
    const hour = Math.max(0, Math.min(22, Math.floor((e.clientY - r.top) / hh)));
    const time = n => String(Math.floor(n / 60)).padStart(2, "0") + ":" + String(n % 60).padStart(2, "0");
    draft = document.createElement("div");
    draft.className = "ww-event-outline";
    draft.setAttribute("aria-hidden", "true");
    draft.style.top = (hour * hh) + "px"; draft.style.height = hh + "px";
    const label = document.createElement("span");
    label.textContent = time(hour * 60) + "–" + time((hour + 1) * 60);
    draft.appendChild(label); column.appendChild(draft);
    document.body.classList.add("ww-calendar-draft-active");
    draftTimer = setTimeout(() => { if (!$("#ov")?.classList.contains("on")) clearDraft(); }, 1800);
  }, true);

  const overlay = $("#ov");
  if (overlay) new MutationObserver(() => {
    if (!overlay.classList.contains("on")) clearDraft();
  }).observe(overlay, { attributes: true, attributeFilter: ["class"] });

  // Render the neighbour offscreen, then let both pages track the user's finger.
  let swipe = null;
  const isEditable = el => !!(el && el.closest('input,textarea,select,[contenteditable="true"],a'));
  const blockedSwipeTarget = el => !!(el && el.closest('button,.we,.ci,.wh,[data-oe],[data-oh],.chk'));
  function pageRoot(target) {
    if (!(target instanceof Element)) return null;
    const root = target.closest("#pg-cal, #pg-tasks");
    return root && root.classList.contains("on") ? root : null;
  }
  function previewMarkup(root, kind, step) {
    const bridge = window.__wwMobileNavigationBridge;
    if (!bridge || typeof bridge.preview !== "function") return {can:false,html:""};
    const id=root.id, width=Math.max(1,root.getBoundingClientRect().width);
    const sandbox=document.createElement("div");
    sandbox.id=id;sandbox.className=root.className;
    const height=Math.max(1,root.getBoundingClientRect().height);
    sandbox.style.cssText="position:absolute!important;left:-100000px!important;top:0!important;width:"+width+"px!important;height:"+height+"px!important;min-height:0!important;max-width:none!important;box-sizing:border-box!important;visibility:hidden!important;pointer-events:none!important;overflow:hidden!important;z-index:-1!important";
    // Insert the sandbox first so ID lookups target it, but keep the live page's
    // ID intact: CSS selectors on #pg-cal determine the visible calendar height.
    root.parentNode.insertBefore(sandbox,root);
    try { const result=bridge.preview(kind,step); return result&&result.can?result:{can:false,html:""}; }
    finally { sandbox.remove(); }
  }
  function scrollAtEdge(root,dx) {
    if(root.id!=="pg-cal")return true;
    const viewport=root.querySelector(".wcard");
    if(!viewport)return true;
    const max=Math.max(0,viewport.scrollWidth-viewport.clientWidth);
    if(dx<0&&viewport.scrollLeft<max-2)return false;
    if(dx>0&&viewport.scrollLeft>2)return false;
    return true;
  }
  function restoreSwipeStage(s) {
    if(!s||!s.track||!s.track.isConnected)return;
    s.root.style.overflow=s.saved.overflow;s.root.style.position=s.saved.position;
    s.root.style.touchAction=s.saved.touchAction;s.root.style.minHeight=s.saved.minHeight;
    const nodes=Array.from(s.currentPanel.childNodes);
    s.track.remove();nodes.forEach(node=>s.root.appendChild(node));
    // Restore scrolling only after the original layout is back; the temporary
    // flex stage can otherwise clamp the calendar's scrollTop to zero.
    if(s.kind==="cal"&&s.savedScrollTop!==null){
      const card=s.root.querySelector(".wcard");
      if(card){void card.getBoundingClientRect();card.scrollTop=s.savedScrollTop;card.scrollLeft=s.savedScrollLeft||0;}
    }
  }
  function setTrackX(s,x,animate) {
    s.track.style.transition=animate?"transform 245ms cubic-bezier(.22,.8,.22,1)":"none";
    s.track.style.transform="translate3d("+x+"px,0,0)";s.position=x;
  }
  function makeSwipeStage(s,step) {
    if(s.stage)return true;
    // Snapshot the visible viewport before building the offscreen preview.
    const liveCard=s.kind==="cal"?s.root.querySelector(".wcard"):null;
    const savedScrollTop=liveCard?liveCard.scrollTop:null,savedScrollLeft=liveCard?liveCard.scrollLeft:0;
    // Keep a definite height while the live page is inside the swipe track.
    // Otherwise the added flex layer can let .wcard expand and clamp scrollTop.
    const rootCss=s.kind==="cal"?getComputedStyle(s.root):null;
    const headerEl=s.kind==="cal"?s.root.querySelector(".cn"):null;
    const headerCss=headerEl?getComputedStyle(headerEl):null;
    const headerFootprint=headerEl?headerEl.getBoundingClientRect().height+(parseFloat(headerCss.marginTop)||0)+(parseFloat(headerCss.marginBottom)||0):0;
    const stageHeight=rootCss?Math.max(1,Math.round(s.root.clientHeight-(parseFloat(rootCss.paddingTop)||0)-(parseFloat(rootCss.paddingBottom)||0)-headerFootprint)):0;
    const result=previewMarkup(s.root,s.kind,step);if(!result.can)return false;
    const width=Math.max(1,s.root.getBoundingClientRect().width),track=document.createElement("div");
    track.className="ww-swipe-track";track.style.width=(width*2)+"px";if(s.kind==="cal"){track.style.height=stageHeight+"px";track.style.maxHeight=stageHeight+"px";track.style.flex="0 0 "+stageHeight+"px";}
    track.style.transform="translate3d("+(step>0?0:-width)+"px,0,0)";track.style.transition="none";
    const current=document.createElement("div"),preview=document.createElement("div");
    current.className="ww-swipe-panel ww-swipe-current";
    preview.className="ww-swipe-panel ww-swipe-preview";preview.innerHTML=result.html;
    s.saved={overflow:s.root.style.overflow,position:s.root.style.position,touchAction:s.root.style.touchAction,minHeight:s.root.style.minHeight};
    s.root.style.overflow="hidden";s.root.style.position="relative";s.root.style.touchAction="pan-y";s.root.style.minHeight="0";
    if(headerEl){
      s.headerEl=headerEl;
      const previewHeader=preview.querySelector(".cn");
      if(previewHeader){s.nextHeaderTitle=previewHeader.querySelector("h3,h2,.ct,b")?.innerHTML||"";previewHeader.remove();}
      const nodesToMove=Array.from(s.root.childNodes).filter(n=>n!==headerEl);
      nodesToMove.forEach(n=>current.appendChild(n));
    }else{
      while(s.root.firstChild)current.appendChild(s.root.firstChild);
    }
    if(step>0){track.append(current,preview);s.currentPanel=current;}else{track.append(preview,current);s.currentPanel=current;}
    s.previewPanel=preview;s.root.appendChild(track);
    for(const panel of [current,preview]){
      panel.style.flex="0 0 "+width+"px";panel.style.width=width+"px";panel.style.minWidth=width+"px";
      panel.style.maxWidth=width+"px";panel.style.boxSizing="border-box";panel.style.alignSelf="stretch";
      if(s.kind==="cal"){panel.style.display="flex";panel.style.flexDirection="column";panel.style.height=stageHeight+"px";panel.style.minHeight="0";}
    }
    Object.assign(track.style,{display:"flex",flexFlow:"row nowrap",alignItems:"stretch",gap:"0",margin:"0",padding:"0",maxWidth:"none",willChange:"transform"});
    s.track=track;s.width=width;s.step=step;s.startPosition=step>0?0:-width;s.position=s.startPosition;s.stage=true;
    if(s.kind==="cal"){
      s.savedScrollTop=savedScrollTop;s.savedScrollLeft=savedScrollLeft;
      const sourceCard=s.currentPanel.querySelector(".wcard"),previewCard=s.previewPanel.querySelector(".wcard");
      if(sourceCard&&savedScrollTop!==null){sourceCard.scrollTop=savedScrollTop;sourceCard.scrollLeft=savedScrollLeft;}
      if(previewCard){previewCard.scrollTop=savedScrollTop!==null?savedScrollTop:(sourceCard?.scrollTop||0);previewCard.scrollLeft=savedScrollLeft;}
    }
    return true;
  }
  function finishSwipe(s,commit) {
    if(!s||!s.stage)return;
    s.finished=true;
    const target=commit?(s.step>0?-s.width:0):s.startPosition;
    const done=()=>{
      if(!s.track||!s.track.isConnected)return;
      s.track.removeEventListener("transitionend",onEnd);clearTimeout(s.fallback);
      if(commit){
        const bridge=window.__wwMobileNavigationBridge;
        let adoptedCalendarPreview=false;
        // Keep the exact preview DOM that was visible at the end of the animation.
        // Re-rendering the same week here creates a redundant layout/compositing
        // pass, which can flash a frame on mobile browsers.
        if(s.kind==="cal"&&bridge&&typeof bridge.move==="function"&&bridge.move(s.kind,s.step,false)){
          const content=document.createDocumentFragment();
          while(s.previewPanel.firstChild)content.appendChild(s.previewPanel.firstChild);
          s.track.remove();
          s.root.style.overflow=s.saved.overflow;s.root.style.position=s.saved.position;
          s.root.style.touchAction=s.saved.touchAction;s.root.style.minHeight=s.saved.minHeight;
          s.root.appendChild(content);
          if(s.headerEl){
            const titleEl=s.headerEl.querySelector("h3,h2,.ct,b");
            if(titleEl&&s.nextHeaderTitle){
              titleEl.innerHTML=s.nextHeaderTitle;
              titleEl.classList.remove("ww-cal-title-fade");
              void titleEl.offsetWidth;
              titleEl.classList.add("ww-cal-title-fade");
            }
          }
          if(s.savedScrollTop!==null){
            const card=s.root.querySelector(".wcard");
            if(card){void card.getBoundingClientRect();card.scrollTop=s.savedScrollTop;card.scrollLeft=s.savedScrollLeft||0;}
          }
          adoptedCalendarPreview=true;
        }
        if(!adoptedCalendarPreview){
          s.previewPanel.remove();
          s.root.style.overflow=s.saved.overflow;s.root.style.position=s.saved.position;
          s.root.style.touchAction=s.saved.touchAction;s.root.style.minHeight=s.saved.minHeight;
          if(s.kind==="cal"&&s.savedScrollTop!==null){
            const currentCard=s.currentPanel.querySelector(".wcard");
            if(currentCard){currentCard.scrollTop=s.savedScrollTop;currentCard.scrollLeft=s.savedScrollLeft||0;}
          }
          if(!bridge||!bridge.move(s.kind,s.step))restoreSwipeStage(s);
        }
      }else restoreSwipeStage(s);
    };
    const onEnd=e=>{if(e.target===s.track&&e.propertyName==="transform")done();};
    s.track.addEventListener("transitionend",onEnd);s.fallback=setTimeout(done,310);
    setTrackX(s,target,true);
  }
  document.addEventListener("touchstart",e=>{
    const root=pageRoot(e.target);if(!root)return;
    e.stopPropagation();
    if(root.classList.contains("swipe-busy")||e.touches.length!==1||isEditable(e.target)||blockedSwipeTarget(e.target))return;
    const t=e.touches[0];swipe={root,kind:root.id==="pg-cal"?"cal":"tasks",x:t.clientX,y:t.clientY,stage:false,finished:false,dx:0,track:null};
  },{capture:true,passive:true});
  document.addEventListener("touchmove",e=>{
    const s=swipe;if(!s||e.touches.length!==1)return;
    const t=e.touches[0],dx=t.clientX-s.x,dy=t.clientY-s.y;
    if(!s.stage){
      if(Math.abs(dy)>Math.max(12,Math.abs(dx)*1.15)){swipe=null;return;}
      if(Math.abs(dx)<12||Math.abs(dx)<Math.abs(dy)*1.15)return;
      if(!scrollAtEdge(s.root,dx)||!makeSwipeStage(s,dx<0?1:-1)){swipe=null;return;}
    }
    if(s.stage&&!s.finished){
      e.preventDefault();e.stopPropagation();s.dx=dx;
      const x=s.step>0?Math.max(-s.width,Math.min(0,dx)):Math.max(-s.width,Math.min(0,-s.width+dx));
      setTrackX(s,x,false);
    }
  },{capture:true,passive:false});
  document.addEventListener("touchend",e=>{
    const root=pageRoot(e.target);if(root)e.stopPropagation();
    const s=swipe;if(!s)return;swipe=null;if(!s.stage)return;
    e.preventDefault();e.stopPropagation();
    const t=e.changedTouches[0],dx=t.clientX-s.x,dy=t.clientY-s.y;
    const commit=Math.abs(dx)>=Math.max(56,s.width*.18)&&Math.abs(dx)>Math.abs(dy)*1.2&&Math.sign(dx)===(s.step>0?-1:1);
    finishSwipe(s,commit);
  },{capture:true,passive:false});
  document.addEventListener("touchcancel",e=>{
    const root=pageRoot(e.target);if(root)e.stopPropagation();
    const s=swipe;swipe=null;if(s&&s.stage)finishSwipe(s,false);
  },{capture:true,passive:true});

  // In standalone mode, Back closes an open sheet first and otherwise keeps the PWA alive.
  const standalone = !!((window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) ||
    navigator.standalone === true);
  if (standalone && window.history && typeof window.history.pushState === "function") {
    const armBackGuard = () => {
      try { window.history.pushState({ wildWorkspaceStayOpen: true }, "", window.location.href); } catch (_) {}
    };
    armBackGuard();
    window.addEventListener("popstate", () => {
      const modal = $("#ov");
      if (modal && modal.classList.contains("on")) {
        if (typeof window.requestModalClose === "function") window.requestModalClose();
        else { const close = modal.querySelector("[data-close]"); if (close) close.click(); }
      }
      armBackGuard();
    });
  }

  // Restore the weekly viewport on rerenders, and centre it on the current time
  // whenever the user deliberately navigates to another week.
  function centerWeeklyTimeline(root) {
    const card=root&&root.querySelector(".wcard");
    if(!card)return;
    const row=card.querySelector(".hr");
    const hourHeight=row?row.getBoundingClientRect().height:48;
    const now=new Date(),currentHours=now.getHours()+now.getMinutes()/60;
    const sticky=card.querySelector(".sth"),stickyHeight=sticky?sticky.getBoundingClientRect().height:0;
    const target=stickyHeight+8+currentHours*hourHeight-card.clientHeight/2;
    card.scrollTop=Math.max(0,Math.min(target,card.scrollHeight-card.clientHeight));
  }
  let centerWeekAfterTodayClick=false;
  // Mark the explicit Today action before the delegated page click handler rerenders the week.
  document.addEventListener("click",event=>{
    const target=event.target;
    const button=target instanceof Element?target.closest("[data-mv]"):null;
    if(!button||button.dataset.mv!=="0")return;
    const root=document.getElementById("pg-cal");
    if(root&&root.classList.contains("on")&&root.querySelector('[data-cv="week"].on'))centerWeekAfterTodayClick=true;
  },true);
  let calendarScrollSnapshot=null;
  document.addEventListener("ww:calendar-before-render",()=>{
    const root=document.getElementById("pg-cal");
    const oldCard=root&&root.querySelector(".wcard");
    calendarScrollSnapshot={centerToday:centerWeekAfterTodayClick,oldScroll:oldCard?oldCard.scrollTop:null};
    centerWeekAfterTodayClick=false;
  });
  document.addEventListener("ww:calendar-rendered",()=>{
    const snapshot=calendarScrollSnapshot;
    calendarScrollSnapshot=null;
    const active=document.getElementById("pg-cal");
    const week=!!(active&&active.querySelector('[data-cv="week"].on'));
    if(week)requestAnimationFrame(()=>{
      const card=active.querySelector(".wcard");
      if(!card)return;
      if(snapshot?.centerToday||snapshot?.oldScroll===null||snapshot?.oldScroll===undefined)centerWeeklyTimeline(active);
      else card.scrollTop=snapshot.oldScroll;
    });
  });
  // Entering Calendar centres the timeline; same-page rerenders preserve scroll.
  document.addEventListener("ww:page-changed",event=>{
    const detail=event.detail||{};
    if(detail.page==="cal"&&detail.previousPage!=="cal"){
      requestAnimationFrame(()=>requestAnimationFrame(()=>centerWeeklyTimeline(document.getElementById("pg-cal"))));
    }
  });

  // Desktop keyboard shortcuts. Capture first so page-level handlers cannot swallow them.
  document.addEventListener("keydown",event=>{
    if(event.altKey||event.ctrlKey||event.metaKey)return;
    const target=event.target;
    if(target instanceof Element&&target.closest('input,textarea,select,[contenteditable="true"]'))return;
    const modal=$("#ov");if(modal&&modal.classList.contains("on"))return;

    // Slash may require Shift on non-US keyboard layouts, so handle it before
    // the Shift check used for letter shortcuts.
    if(event.key==="/"||event.code==="Slash"){
      event.preventDefault();
      const input=$("#q"),search=$("#srch");
      if(!input||!search)return;
      if(search.classList.contains("hide")||!search.getClientRects().length){
        if(typeof window.go==="function")window.go("tasks");
        requestAnimationFrame(()=>{const field=$("#q");if(field){field.focus();field.select();}});
      }else{input.focus();input.select();}
      return;
    }
    if(event.shiftKey)return;
    const actions={
      KeyT:()=>typeof window.formT==="function"?window.formT():document.querySelector("#addT,[data-add-current-task]")?.click(),
      KeyE:()=>typeof window.formE==="function"?window.formE():document.querySelector("#addE,[data-cal-add]")?.click(),
      KeyS:()=>typeof window.go==="function"?window.go("profile"):document.querySelector('[data-p="profile"]')?.click(),
      KeyH:()=>typeof window.go==="function"?window.go("home"):document.querySelector('[data-p="home"]')?.click(),
      KeyC:()=>typeof window.go==="function"?window.go("cal"):document.querySelector('[data-p="cal"]')?.click(),
      KeyG:()=>typeof window.go==="function"?window.go("tasks"):document.querySelector('[data-p="tasks"]')?.click(),
      KeyL:()=>typeof window.go==="function"?window.go("library"):document.querySelector('[data-p="library"]')?.click(),
      KeyP:()=>typeof window.go==="function"?window.go("profile"):document.querySelector('[data-p="profile"]')?.click()
    };
    const action=actions[event.code];
    if(action){event.preventDefault();action();}
  },true);

  // Align browser/system UI metadata with the selected app theme where supported.
  function syncSystemThemeColor(){
    const root=document.documentElement,style=getComputedStyle(root);
    const background=style.getPropertyValue("--bg").trim()||"#0e1411";
    const scheme=root.dataset.theme==="light"?"light":"dark";
    const signature=background+"|"+scheme;
    const meta=$('meta[name="theme-color"]');
    if(root.dataset.wwSystemThemeSignature!==signature){
      if(root.style.colorScheme!==scheme)root.style.colorScheme=scheme;
      if(root.style.backgroundColor!==background)root.style.backgroundColor=background;
      if(meta&&meta.content!==background)meta.setAttribute("content",background);
      root.dataset.wwSystemThemeSignature=signature;
    } else if(meta&&meta.content!==background)meta.setAttribute("content",background);
  }
  syncSystemThemeColor();
  new MutationObserver(syncSystemThemeColor).observe(document.documentElement,{attributes:true,attributeFilter:["data-theme","class","style"]});
  window.addEventListener("pageshow",syncSystemThemeColor,{passive:true});
  window.addEventListener("focus",syncSystemThemeColor,{passive:true});

})();