(() => {
  'use strict';

  const STORAGE_KEY = 'furniture_planner_state_v2';
  const SVG_NS = 'http://www.w3.org/2000/svg';

  // ==================== STATE ====================
  const DEFAULT_SHORTCUTS = {
    select: 's',
    pan: 'm',
    ruler: 'd',
    wire: 'w',
    calibrate: 'c',
    rotate: 'r',
    fold: 'f',
    lock: 'l',
    overlap: 'o',
    extend: 'e',
    fit: '0',
    view3d: '3',
  };

  const SHORTCUT_LABELS = {
    select: '선택 모드',
    pan: '화면 이동 모드',
    ruler: '줄자 측정',
    wire: '배선 연결선',
    calibrate: '축척 보정',
    rotate: '90° 회전',
    fold: '세움 / 펼침 토글',
    lock: '위치 잠금 / 해제',
    overlap: '겹침 허용 토글',
    extend: '겹치지 않게 크기 자동 맞춤 (50cm 이내)',
    fit: '화면 맞춤 (Zoom)',
    view3d: '3D 입체 뷰 열기/닫기',
  };

  let state = {
    plans: [],
    activePlanId: 'plan-current',
    catalog: [],
    settings: {
      showGrid: true,
      snapEnabled: true,
      snapStepCm: 5,
      checkOverlap: true,
      showUtilities: true,
      utilitySymbolMode: false,
      interiorView: false,
      shortcuts: { ...DEFAULT_SHORTCUTS },
    }
  };

  let view = {
    tx: 40,
    ty: 20,
    scale: 1,
    mode: 'select', // 'select' | 'pan' | 'ruler' | 'calibrate'
    selectedType: null, // 'item' | 'utility'
    selectedId: null,
    selectedIds: [], // multi-selected item IDs on main canvas
    spacePressed: false,
    catFilter: 'all',
    placedFilter: 'all',
    searchQuery: '',
    collapsedGroups: {},
  };

  let history = { past: [], future: [] };
  let drag = null;
  let rulerDraft = null;
  let calPoints = [];
  let wireStart = null; // { kind: 'item'|'utility', id }
  let lastItemClick = { id: null, time: 0 };
  let lastUtilityClick = { id: null, time: 0 };
  let lastStorageClick = { id: null, time: 0 };
  let clipboard = null; // { scope: 'plan'|'storage', kind, data }

  function convertPowerUnitKind(u, toOutlet) {
    const pi = getUtilityPortInfo(activePlan(), u);
    const ports = (pi && pi.maxPorts > 0) ? pi.maxPorts : (toOutlet ? 2 : 3);
    pushHistory();
    if (toOutlet) {
      u.type = `outlet-${ports}`;
      u.label = `콘센트 (${ports}구)`;
      u.symbol = '🔲';
      u.color = '#EA580C';
      u.text = '#FFFFFF';
    } else {
      u.type = `multitap-${ports}`;
      u.label = `멀티탭 (${ports}구)`;
      u.symbol = '⚡';
      u.color = '#FACC15';
      u.text = '#1E293B';
    }
    saveToLocalStorage();
    renderUtilities();
    renderInspector();
    showToast(`'${u.label}'(으)로 전환되었습니다.`);
  }

  function openUtilityPortPicker(clientX, clientY, u) {
    const existing = document.getElementById('inline-rename-input');
    if (existing) existing.remove();
    const existingPop = document.getElementById('inline-port-picker');
    if (existingPop) existingPop.remove();

    const isOutlet = (u.type || '').includes('outlet') || (u.label || '').includes('콘센트');
    const prefix = isOutlet ? '콘센트' : '멀티탭';
    const ports = isOutlet ? [1, 2, 3, 4, 5, 6] : [2, 3, 4, 5, 6];

    const pop = document.createElement('div');
    pop.id = 'inline-port-picker';
    Object.assign(pop.style, {
      position: 'fixed',
      left: `${Math.max(12, Math.min(window.innerWidth - 230, clientX - 105))}px`,
      top: `${Math.max(12, Math.min(window.innerHeight - 130, clientY - 20))}px`,
      width: '215px',
      padding: '8px',
      background: '#ffffff',
      border: '2px solid #2563eb',
      borderRadius: '8px',
      boxShadow: '0 8px 24px rgba(15,23,42,0.22)',
      zIndex: '310',
      display: 'flex',
      flexDirection: 'column',
      gap: '6px',
    });

    const closePop = () => {
      pop.remove();
      window.removeEventListener('mousedown', outsideHandler, true);
    };
    const outsideHandler = (ev) => {
      if (!pop.contains(ev.target)) closePop();
    };

    const headerRow = document.createElement('div');
    headerRow.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:4px;';
    const title = document.createElement('span');
    title.style.cssText = 'font-size:11px;font-weight:700;color:#475569;';
    title.textContent = `${prefix} 변경`;
    const swapBtn = document.createElement('button');
    swapBtn.className = 'btn btn-sm';
    swapBtn.style.cssText = isOutlet
      ? 'padding:2px 6px;font-size:10.5px;background:#fef9c3;border-color:#fde047;color:#854d0e;'
      : 'padding:2px 6px;font-size:10.5px;background:#ffedd5;border-color:#fdba74;color:#9a3412;';
    swapBtn.textContent = isOutlet ? '⚡ 멀티탭으로 전환' : '🔲 콘센트로 전환';
    swapBtn.onclick = () => {
      convertPowerUnitKind(u, !isOutlet);
      closePop();
    };
    headerRow.appendChild(title);
    headerRow.appendChild(swapBtn);
    pop.appendChild(headerRow);

    const btnRow = document.createElement('div');
    btnRow.style.cssText = 'display:flex;flex-wrap:wrap;gap:4px;';

    ports.forEach(p => {
      const b = document.createElement('button');
      b.className = 'btn btn-sm';
      b.textContent = `${p}구`;
      b.style.flex = '1 0 36px';
      b.onclick = () => {
        pushHistory();
        u.label = `${prefix} (${p}구)`;
        u.type = isOutlet ? `outlet-${p}` : `multitap-${p}`;
        saveToLocalStorage();
        renderUtilities();
        renderInspector();
        closePop();
        showToast(`'${u.label}'(으)로 변경되었습니다.`);
      };
      btnRow.appendChild(b);
    });
    pop.appendChild(btnRow);

    const input = document.createElement('input');
    input.type = 'text';
    input.value = u.label || '';
    input.placeholder = '직접 입력 후 Enter';
    input.style.cssText = 'padding:4px 7px;border:1px solid #cbd5e1;border-radius:5px;font-size:12px;font-family:inherit;outline:none;';
    input.onkeydown = (ev) => {
      ev.stopPropagation();
      if (ev.key === 'Enter') {
        const val = input.value.trim();
        if (val) {
          pushHistory();
          u.label = val;
          saveToLocalStorage();
          renderUtilities();
          renderInspector();
        }
        closePop();
      } else if (ev.key === 'Escape') {
        closePop();
      }
    };
    pop.appendChild(input);

    document.body.appendChild(pop);
    setTimeout(() => window.addEventListener('mousedown', outsideHandler, true), 0);
    input.focus();
    input.select();
  }

  function openInlineRename(clientX, clientY, initialValue, onCommit) {
    const existing = document.getElementById('inline-rename-input');
    if (existing) existing.remove();

    const input = document.createElement('input');
    input.id = 'inline-rename-input';
    input.type = 'text';
    input.value = initialValue || '';
    Object.assign(input.style, {
      position: 'fixed',
      left: `${Math.max(12, Math.min(window.innerWidth - 190, clientX - 85))}px`,
      top: `${Math.max(12, Math.min(window.innerHeight - 44, clientY - 16))}px`,
      width: '175px',
      padding: '5px 8px',
      fontSize: '12.5px',
      fontWeight: '600',
      fontFamily: 'inherit',
      color: '#0f172a',
      background: '#ffffff',
      border: '2px solid #2563eb',
      borderRadius: '6px',
      boxShadow: '0 6px 18px rgba(15,23,42,0.22)',
      outline: 'none',
      zIndex: '300',
    });

    let done = false;
    const finish = (save) => {
      if (done) return;
      done = true;
      const val = input.value.trim();
      input.remove();
      if (save && val && val !== initialValue) {
        onCommit(val);
      }
    };

    input.addEventListener('keydown', (ev) => {
      ev.stopPropagation();
      if (ev.key === 'Enter') finish(true);
      else if (ev.key === 'Escape') finish(false);
    });
    input.addEventListener('blur', () => finish(true));

    document.body.appendChild(input);
    input.focus();
    input.select();
  }

  // ==================== DOM REFS ====================
  const svg = document.getElementById('planner-svg');
  const vpGroup = document.getElementById('viewport-group');
  const layerFloorplan = document.getElementById('layer-floorplan');
  const layerGrid = document.getElementById('layer-grid');
  const layerItems = document.getElementById('layer-items');
  const layerWires = document.getElementById('layer-wires');
  const layerUtilities = document.getElementById('layer-utilities');
  const layerGuides = document.getElementById('layer-guides');
  const layerRulers = document.getElementById('layer-rulers');
  const layerOverlay = document.getElementById('layer-overlay');
  const tooltipEl = document.getElementById('canvas-tooltip');

  const planTabsEl = document.getElementById('plan-tabs');
  const catalogListEl = document.getElementById('catalog-list');
  const utilityGridEl = document.getElementById('utility-grid');
  const inspectorTitleEl = document.getElementById('inspector-title');
  const inspectorBodyEl = document.getElementById('inspector-body');
  const floatingActionsEl = document.getElementById('floating-actions');
  const modeBannerEl = document.getElementById('mode-banner');
  const modeBannerTextEl = document.getElementById('mode-banner-text');
  const zoomLabelEl = document.getElementById('zoom-label');
  const toastEl = document.getElementById('toast');

  // ==================== HELPERS ====================
  function uid(prefix = 'id') {
    return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  }

  function deepClone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function activePlan() {
    return state.plans.find(p => p.id === state.activePlanId) || state.plans[0];
  }

  function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => toastEl.classList.remove('show'), 2200);
  }

  function svgEl(tag, attrs = {}) {
    const el = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) {
      el.setAttribute(k, String(v));
    }
    return el;
  }

  function screenToWorld(clientX, clientY) {
    const rect = svg.getBoundingClientRect();
    return {
      x: (clientX - rect.left - view.tx) / view.scale,
      y: (clientY - rect.top - view.ty) / view.scale,
    };
  }

  function worldToCm(wx, wy, plan = activePlan()) {
    return { x: wx / plan.pxPerCm, y: wy / plan.pxPerCm };
  }

  function cmToWorld(cx, cy, plan = activePlan()) {
    return { x: cx * plan.pxPerCm, y: cy * plan.pxPerCm };
  }

  function getItemAABB(item) {
    const rad = ((item.rot || 0) * Math.PI) / 180;
    const cos = Math.abs(Math.cos(rad));
    const sin = Math.abs(Math.sin(rad));
    const bw = item.w * cos + item.d * sin;
    const bh = item.w * sin + item.d * cos;
    return {
      minX: item.x - bw / 2,
      maxX: item.x + bw / 2,
      minY: item.y - bh / 2,
      maxY: item.y + bh / 2,
      w: bw,
      h: bh,
    };
  }

  function itemsOverlap(a, b) {
    if (a.allowOverlap || b.allowOverlap || a.category === 'space' || b.category === 'space') return false;
    // Only exempt door-swing arc ('문 사각지대') against its own adjacent door/wall hinge
    const isArcA = a.shape === 'arc' || (a.name || '').includes('문 사각지대');
    const isArcB = b.shape === 'arc' || (b.name || '').includes('문 사각지대');
    if ((isArcA && b.category === 'structure') || (isArcB && a.category === 'structure')) return false;
    const A = getItemAABB(a);
    const B = getItemAABB(b);
    const eps = 0.8; // 0.8cm tolerance so touching edges don't falsely warn
    return (
      A.minX < B.maxX - eps &&
      A.maxX > B.minX + eps &&
      A.minY < B.maxY - eps &&
      A.maxY > B.minY + eps
    );
  }

  // ==================== HISTORY & PERSISTENCE ====================
  function pushHistory() {
    history.past.push(deepClone({ plans: state.plans, catalog: state.catalog, activePlanId: state.activePlanId }));
    if (history.past.length > 50) history.past.shift();
    history.future = [];
    updateHistoryButtons();
  }

  function updateHistoryButtons() {
    document.getElementById('btn-undo').disabled = history.past.length === 0;
    document.getElementById('btn-redo').disabled = history.future.length === 0;
  }

  function undo() {
    if (!history.past.length) return;
    history.future.push(deepClone({ plans: state.plans, catalog: state.catalog, activePlanId: state.activePlanId }));
    const prev = history.past.pop();
    state.plans = prev.plans;
    state.catalog = prev.catalog;
    state.activePlanId = prev.activePlanId;
    view.selectedId = null;
    view.selectedType = null;
    view.selectedIds = [];
    saveToLocalStorage();
    renderAll();
    updateHistoryButtons();
    showToast('실행 취소됨');
  }

  function redo() {
    if (!history.future.length) return;
    history.past.push(deepClone({ plans: state.plans, catalog: state.catalog, activePlanId: state.activePlanId }));
    const next = history.future.pop();
    state.plans = next.plans;
    state.catalog = next.catalog;
    state.activePlanId = next.activePlanId;
    view.selectedId = null;
    view.selectedType = null;
    view.selectedIds = [];
    saveToLocalStorage();
    renderAll();
    updateHistoryButtons();
    showToast('다시 실행됨');
  }

  function saveToLocalStorage() {
    try {
      // Deduplicate identical floorplan imageData strings so duplicated tabs use 0 extra storage!
      const imagePool = {};
      let imgSeq = 0;
      const dataToKey = new Map();
      const compactPlans = state.plans.map(p => {
        if (p.imageData && p.imageData.length > 1000) {
          let key = dataToKey.get(p.imageData);
          if (!key) {
            key = `img_${++imgSeq}`;
            dataToKey.set(p.imageData, key);
            imagePool[key] = p.imageData;
          }
          return { ...p, imageData: `@pool:${key}` };
        }
        return p;
      });
      const payload = JSON.stringify({ ...state, plans: compactPlans, _imagePool: imagePool });
      localStorage.setItem(STORAGE_KEY, payload);
    } catch (e) {
      console.error('localStorage save failed:', e);
      showToast('⚠️ 브라우저 저장 용량 초과! 우측 상단 [💾 저장]으로 백업하세요.');
    }
  }

  function loadInitialState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.plans) && parsed.plans.length > 0) {
          // Hydrate deduplicated image pool if present
          const pool = parsed._imagePool || {};
          parsed.plans.forEach(p => {
            if (typeof p.imageData === 'string' && p.imageData.startsWith('@pool:')) {
              const key = p.imageData.slice(6);
              if (pool[key]) p.imageData = pool[key];
            }
          });
          delete parsed._imagePool;
          parsed.plans.forEach(p => {
            if (p.id === 'plan-current' && p.name === '현재 집 (전용 49.95㎡)') {
              p.name = '전용 49.95㎡ (현재 집)';
            }
            // Migrate legacy '플러그' labels to '멀티탭'
            if (Array.isArray(p.utilities)) {
              p.utilities.forEach(u => {
                if (u.label && u.label.includes('플러그')) {
                  u.label = u.label.replace(/플러그/g, '멀티탭');
                  u.type = 'multitap';
                  u.symbol = '⚡';
                  u.color = '#FACC15';
                  u.text = '#1E293B';
                }
              });
            }
            // Migrate legacy '창고' utility memo into a real storage furniture item
            if (p.utilities && p.utilities.some(u => (u.label || '').includes('창고'))) {
              const whUt = p.utilities.find(u => (u.label || '').includes('창고'));
              p.utilities = p.utilities.filter(u => u.id !== whUt.id);
              if (!p.items.some(it => (it.name || '').includes('창고'))) {
                p.items.push({
                  id: uid('it'),
                  catalogId: 'f-warehouse',
                  name: '창고',
                  w: 157,
                  d: 50,
                  h: 200,
                  owner: '공용',
                  category: 'storage',
                  shape: 'rect',
                  note: '1570T / 500T',
                  x: whUt.x,
                  y: whUt.y,
                  rot: 0,
                  opacity: 0.88,
                  allowOverlap: false,
                  locked: false,
                });
              }
            }
          });
          // Ensure newly added catalog items exist in saved catalog (respecting user-deleted IDs)
          const deletedIds = new Set(parsed.settings?.deletedCatalogIds || []);
          if (Array.isArray(parsed.catalog)) {
            ['f-warehouse', 'f-kitchen', 'f-obj-free', 'f-obj-box', 'f-door-arc', 'f-ext-wall',
             'f-minicar1', 'f-minicar2', 'f-radiator1', 'f-radiator2', 'f-massage',
             'f-fanbox', 'f-bidetbox', 'f-smallmon'].forEach(cid => {
              if (!deletedIds.has(cid) && !parsed.catalog.some(c => c.id === cid)) {
                const def = (window.DEFAULT_CATALOG || []).find(c => c.id === cid);
                if (def) parsed.catalog.push(deepClone(def));
              }
            });
          }
          // One-time restore of 주방 수납장 on plan-current
          if (!parsed.settings?.restoredKitchenV1) {
            const curPlan = parsed.plans.find(p => p.id === 'plan-current');
            if (curPlan && !curPlan.items.some(it => (it.name || '').includes('주방'))) {
              curPlan.items.unshift({
                id: uid('it'),
                catalogId: 'f-kitchen',
                name: '주방 수납장',
                w: 231,
                d: 62,
                h: 210,
                owner: '공용',
                category: 'storage',
                shape: 'rect',
                note: '상부장+하부장 (68/82/32/60cm)',
                x: 760,
                y: 204,
                rot: 0,
                opacity: 0.85,
                allowOverlap: false,
                locked: false,
              });
            }
            if (!parsed.settings) parsed.settings = {};
            parsed.settings.restoredKitchenV1 = true;
          }
          // One-time restore of warehouse-area items if missing on plan-current
          if (!parsed.settings?.restoredWarehouseItemsV1) {
            const curPlan = parsed.plans.find(p => p.id === 'plan-current');
            if (curPlan) {
              const allPresentNames = new Set(curPlan.items.map(x => x.name));
              curPlan.items.forEach(it => {
                (it.storage?.boxes || []).forEach(b => allPresentNames.add(b.name.replace(/\([^)]*\)/g, '').trim()));
              });
              const restoreList = [
                { cid: 'f-mattress', name: '매트리스', w: 200, d: 110, h: 24, owner: '형', category: 'owned', x: 112, y: 808 },
                { cid: 'f-massage', name: '안마 매트', w: 39.3, d: 107.8, h: 15, owner: '공용', category: 'owned', x: 201, y: 800 },
                { cid: 'f-smallmon', name: '소형 모니터', w: 35, d: 25, h: 35, owner: '공용', category: 'discard', x: 244, y: 710 },
                { cid: 'f-carrier', name: '캐리어 1', w: 35, d: 25, h: 55, owner: '공용', category: 'owned', x: 244, y: 745 },
                { cid: 'f-fanbox', name: '선풍기 박스', w: 35, d: 50, h: 40, owner: '공용', category: 'owned', x: 244, y: 790 },
                { cid: 'f-radiator1', name: '라디에이터 1', w: 35, d: 15, h: 60, owner: '공용', category: 'owned', x: 282, y: 730 },
                { cid: 'f-radiator2', name: '라디에이터 2', w: 35, d: 15, h: 60, owner: '공용', category: 'owned', x: 282, y: 750 },
                { cid: 'f-minicar1', name: '미니캐리어 1', w: 35, d: 20, h: 45, owner: '공용', category: 'owned', x: 282, y: 775 },
                { cid: 'f-bidetbox', name: '비데 박스', w: 35, d: 50, h: 25, owner: '공용', category: 'owned', x: 282, y: 810 },
                { cid: 'f-minicar2', name: '미니캐리어 2', w: 35, d: 20, h: 45, owner: '공용', category: 'owned', x: 282, y: 838 },
              ];
              restoreList.forEach(r => {
                const base = r.name.replace(/\s*\d+$/, '');
                if (!allPresentNames.has(r.name) && !allPresentNames.has(base)) {
                  curPlan.items.push({
                    id: uid('it'), catalogId: r.cid, name: r.name, w: r.w, d: r.d, h: r.h,
                    owner: r.owner, category: r.category, shape: 'rect', note: '',
                    x: r.x, y: r.y, rot: 0, opacity: 0.88, allowOverlap: false, locked: false
                  });
                }
              });
            }
            if (!parsed.settings) parsed.settings = {};
            parsed.settings.restoredWarehouseItemsV1 = true;
          }
          // Backfill missing item.h (0) from storage height or catalog height WITHOUT touching storage contents
          const knownHeights = {
            'f-wardrobe': 200, 'f-drawer-r': 76.5, 'f-showcase': 183,
            'f-shelf-h': 147, 'f-microwave': 22, 'f-kitchen': 210,
            'f-warehouse': 200, 'f-bed': 52,
          };
          parsed.plans.forEach(pl => {
            (pl.items || []).forEach(it => {
              if (!it.h || it.h === 0) {
                if (it.storage && it.storage.heightCm > 0 && !(it.storage.viewType || '').includes('평면')) {
                  it.h = it.storage.heightCm;
                } else {
                  const ce = (parsed.catalog || []).find(c => (it.catalogId && c.id === it.catalogId) || c.name === it.name);
                  if (ce && ce.h > 0) {
                    it.h = ce.h;
                  } else if (it.catalogId && knownHeights[it.catalogId]) {
                    it.h = knownHeights[it.catalogId];
                  }
                }
              }
            });
          });
          // One-time non-destructive numbering of duplicate '의자' labels -> '의자 1', '의자 2', '의자 3', ...
          // NEVER moves, deletes, resizes, or touches any position/storage data!
          if (!parsed.settings?.numberedDupChairsV1) {
            parsed.plans.forEach(pl => {
              const chairs = (pl.items || []).filter(it => (it.name || '').trim() === '의자');
              if (chairs.length > 0) {
                const usedNums = new Set();
                (pl.items || []).forEach(it => {
                  const m = (it.name || '').trim().match(/^의자\s*(\d+)$/);
                  if (m) usedNums.add(Number(m[1]));
                });
                let nextNum = 1;
                chairs.forEach(ch => {
                  while (usedNums.has(nextNum)) nextNum++;
                  ch.name = `의자 ${nextNum}`;
                  usedNums.add(nextNum);
                  nextNum++;
                });
              }
            });
            if (!parsed.settings) parsed.settings = {};
            parsed.settings.numberedDupChairsV1 = true;
          }
          // One-time non-destructive cleanup:
          // 1) Deduplicate accidental extra '다림판' copies (keep 1 per floor plan)
          // 2) Split duplicate '의자' and '장식장' into individually numbered catalog entries (1, 2, 3, 4...)
          // NEVER moves, resizes, or touches any position or storage interior contents!
          if (!parsed.settings?.splitDupCatalogV1) {
            // 1. Deduplicate 다림판 per plan (keep only 1)
            parsed.plans.forEach(pl => {
              let seenIroning = false;
              pl.items = (pl.items || []).filter(it => {
                const isIron = it.catalogId === 'f-ironing' || (it.name || '').trim() === '다림판';
                if (!isIron) return true;
                if (seenIroning) return false;
                seenIroning = true;
                return true;
              });
            });

            // Helper to split a repeated furniture type into 1, 2, 3, ... distinct catalog items
            const splitSeries = (baseName, baseId, isMatchFn) => {
              let maxCnt = 0;
              parsed.plans.forEach(pl => {
                const cnt = (pl.items || []).filter(isMatchFn).length;
                if (cnt > maxCnt) maxCnt = cnt;
              });
              if (maxCnt <= 1) return;

              // Find template from catalog or first placed item
              let tpl = (parsed.catalog || []).find(c => c.id === baseId || (c.name || '').startsWith(baseName));
              if (!tpl) {
                for (const pl of parsed.plans) {
                  const found = (pl.items || []).find(isMatchFn);
                  if (found) {
                    tpl = { w: found.w, d: found.d, h: found.h || 0, owner: found.owner || '공용', category: found.category, shape: found.shape || 'rect', group: baseName === '의자' ? '책상/의자' : '수납', note: found.note || '' };
                    break;
                  }
                }
              }
              if (!tpl) return;

              // Ensure catalog has baseName 1 .. maxCnt
              const seriesIds = [];
              for (let idx = 1; idx <= maxCnt; idx++) {
                const cid = idx === 1 ? baseId : (baseId === 'f-chair1' && idx === 2 ? 'f-chair2' : `${baseId}-${idx}`);
                seriesIds.push(cid);
                let existingCat = (parsed.catalog || []).find(c => c.id === cid);
                if (existingCat) {
                  existingCat.name = `${baseName} ${idx}`;
                } else {
                  parsed.catalog.push({
                    id: cid,
                    name: `${baseName} ${idx}`,
                    w: tpl.w,
                    d: tpl.d,
                    h: tpl.h || 0,
                    owner: tpl.owner || '공용',
                    category: tpl.category,
                    shape: tpl.shape || 'rect',
                    group: tpl.group || '수납',
                    note: tpl.note || '',
                  });
                }
              }

              // Assign each placed item on each plan to baseName 1..K without touching x/y/rot/storage
              parsed.plans.forEach(pl => {
                const matches = (pl.items || []).filter(isMatchFn);
                matches.forEach((it, i) => {
                  const num = i + 1;
                  it.name = `${baseName} ${num}`;
                  it.catalogId = seriesIds[i] || `${baseId}-${num}`;
                });
              });
            };

            splitSeries('의자', 'f-chair1', it => /^의자(\s*\d+)?$/.test((it.name || '').trim()) || it.catalogId === 'f-chair1' || it.catalogId === 'f-chair2');
            splitSeries('장식장', 'f-showcase', it => /^장식장(\s*\d+)?$/.test((it.name || '').trim()) || it.catalogId === 'f-showcase');

            if (!parsed.settings) parsed.settings = {};
            parsed.settings.splitDupCatalogV1 = true;
          }
          // Ensure shortcuts object exists with defaults
          if (!parsed.settings) parsed.settings = {};
          if (!parsed.settings.shortcuts) {
            parsed.settings.shortcuts = { ...DEFAULT_SHORTCUTS };
          } else {
            parsed.settings.shortcuts = { ...DEFAULT_SHORTCUTS, ...parsed.settings.shortcuts };
          }
          // Auto-populate empty plan-59 and plan-84 once using the user's actual live plan-current items (100% preserving storage contents!)
          if (!parsed.settings?.autoLaidOut5984V1) {
            const srcCur = parsed.plans.find(p => p.id === 'plan-current');
            const p59 = parsed.plans.find(p => p.id === 'plan-59');
            const p84 = parsed.plans.find(p => p.id === 'plan-84');
            if (srcCur && srcCur.items && srcCur.items.length > 0) {
              if (p59 && p59.items.length === 0) applySmartLayoutToPlan(srcCur, p59, '59');
              if (p84 && p84.items.length === 0) applySmartLayoutToPlan(srcCur, p84, '84');
            }
            if (!parsed.settings) parsed.settings = {};
            parsed.settings.autoLaidOut5984V1 = true;
          }
          // One-time non-destructive migration: add bathroom fixtures & door to 구조물 catalog and pre-place bathroom in plan-current
          if (!parsed.settings?.addedBathAndDoorV1) {
            const newStructIds = ['f-door-panel', 'f-bath-tub', 'f-bath-toilet', 'f-bath-sink'];
            const existingCatIds = new Set((parsed.catalog || []).map(c => c.id));
            newStructIds.forEach(cid => {
              if (!existingCatIds.has(cid)) {
                const def = (window.DEFAULT_CATALOG || []).find(d => d.id === cid);
                if (def) parsed.catalog.push(deepClone(def));
              }
            });
            const curPlan = (parsed.plans || []).find(p => p.id === 'plan-current');
            if (curPlan && Array.isArray(curPlan.items)) {
              const hasName = kw => curPlan.items.some(it => (it.name || '').includes(kw));
              if (!hasName('욕조')) {
                curPlan.items.push({
                  id: uid('it'), catalogId: 'f-bath-tub', name: '욕조',
                  w: 145, d: 68, h: 52, owner: '공용', category: 'structure', shape: 'rect',
                  note: '화장실 욕조', x: 708, y: 748, rot: 0, opacity: 0.85, allowOverlap: true, locked: false
                });
              }
              if (!hasName('세면대')) {
                curPlan.items.push({
                  id: uid('it'), catalogId: 'f-bath-sink', name: '세면대',
                  w: 56, d: 44, h: 82, owner: '공용', category: 'structure', shape: 'rect',
                  note: '화장실 세면대', x: 758, y: 685, rot: 90, opacity: 0.85, allowOverlap: true, locked: false
                });
              }
              if (!hasName('변기')) {
                curPlan.items.push({
                  id: uid('it'), catalogId: 'f-bath-toilet', name: '변기',
                  w: 40, d: 64, h: 78, owner: '공용', category: 'structure', shape: 'rect',
                  note: '화장실 변기', x: 752, y: 630, rot: 90, opacity: 0.85, allowOverlap: true, locked: false
                });
              }
            }
            if (!parsed.settings) parsed.settings = {};
            parsed.settings.addedBathAndDoorV1 = true;
          }
          // One-time non-destructive fix: rename '스탠드' -> '스탠드 조명' across all plans & restore 67x152 '장식장 1' -> '리클라이너'
          if (!parsed.settings?.fixStandAndReclinerV1) {
            const isReclinerDim = (w, d) =>
              (Math.abs((w || 0) - 67) <= 2 && Math.abs((d || 0) - 152) <= 2) ||
              (Math.abs((w || 0) - 152) <= 2 && Math.abs((d || 0) - 67) <= 2);

            // 1) Sync '스탠드' -> '스탠드 조명' in catalog & all plans
            (parsed.catalog || []).forEach(c => {
              if (c.id === 'f-stand' || (c.name || '').trim() === '스탠드') c.name = '스탠드 조명';
            });
            (parsed.plans || []).forEach(p => {
              (p.items || []).forEach(it => {
                if (it.catalogId === 'f-stand' || (it.name || '').trim() === '스탠드') {
                  it.name = '스탠드 조명';
                }
                (it.storage?.boxes || []).forEach(b => {
                  if (b.sourceItem?.catalogId === 'f-stand' || (b.name || '').trim() === '스탠드') {
                    b.name = '스탠드 조명';
                    if (b.sourceItem) b.sourceItem.name = '스탠드 조명';
                  }
                });
              });
            });

            // 2) Restore 67x152 '장식장 ...' back to '리클라이너' with its own catalogId
            let foundRecliner = false;
            const badReclinerCatIds = new Set();
            (parsed.plans || []).forEach(p => {
              (p.items || []).forEach(it => {
                if ((it.name || '').includes('장식장') && isReclinerDim(it.w, it.d)) {
                  if (it.catalogId && it.catalogId !== 'f-showcase') badReclinerCatIds.add(it.catalogId);
                  it.name = '리클라이너';
                  it.catalogId = 'f-recliner';
                  foundRecliner = true;
                }
              });
            });
            if (foundRecliner) {
              // Update or add 'f-recliner' catalog entry
              let recCat = (parsed.catalog || []).find(c => c.id === 'f-recliner');
              if (!recCat) {
                parsed.catalog.push({
                  id: 'f-recliner', name: '리클라이너', w: 67, d: 152, h: 85,
                  owner: '공용', category: 'buy', shape: 'rect', group: '거실/식탁', note: '리클라이너 체어'
                });
              }
              // Remove orphaned duplicate '장식장 1' catalog entry if it was only used for the 67x152 recliner
              badReclinerCatIds.forEach(bcid => {
                const stillUsed = (parsed.plans || []).some(p => (p.items || []).some(it => it.catalogId === bcid));
                if (!stillUsed) {
                  parsed.catalog = (parsed.catalog || []).filter(c => c.id !== bcid);
                }
              });
            }

            if (!parsed.settings) parsed.settings = {};
            parsed.settings.fixStandAndReclinerV1 = true;
          }
          // One-time non-destructive migration: disable cross-plan storageSync by default for 주방 수납장 & 창고
          if (!parsed.settings?.unsyncKitchenWarehouseV1) {
            (parsed.plans || []).forEach(p => {
              (p.items || []).forEach(it => {
                const nm = it.name || '';
                if (nm.includes('주방') || nm.includes('창고')) {
                  it.storageSync = false;
                }
              });
            });
            if (!parsed.settings) parsed.settings = {};
            parsed.settings.unsyncKitchenWarehouseV1 = true;
          }
          // One-time non-destructive sync: propagate frontSide from '기흥구 드림랜드' (plan-current) to catalog & all other plans
          if (!parsed.settings?.syncFrontFromCurrentPlanV1) {
            const srcPlan = (parsed.plans || []).find(p => (p.name || '').includes('기흥구 드림랜드') || p.id === 'plan-current');
            const skipIds = new Set([
              'f-obj-free', 'f-obj-box', 'f-door-arc', 'f-ext-wall', 'f-door-panel',
              'f-bath-tub', 'f-bath-toilet', 'f-bath-sink'
            ]);
            if (srcPlan && Array.isArray(srcPlan.items)) {
              srcPlan.items.forEach(src => {
                if (!src.frontSide) return; // only propagate explicitly configured frontSide directions
                const cid = src.catalogId;
                const nm = (src.name || '').trim();
                if ((cid && skipIds.has(cid)) || nm.includes('주방') || nm.includes('창고')) return;
                if (cid) {
                  const catEntry = (parsed.catalog || []).find(c => c.id === cid);
                  if (catEntry) catEntry.frontSide = src.frontSide;
                }
                const srcWide = src.w >= src.d;
                (parsed.plans || []).forEach(p => {
                  if (p.id === srcPlan.id) return;
                  (p.items || []).forEach(other => {
                    const isMatch = cid ? (other.catalogId === cid) : (nm && (other.name || '').trim() === nm);
                    if (isMatch && ((other.w >= other.d) === srcWide || Math.abs(other.w - other.d) <= 4)) {
                      other.frontSide = src.frontSide;
                    }
                  });
                });
              });
            }
            if (!parsed.settings) parsed.settings = {};
            parsed.settings.syncFrontFromCurrentPlanV1 = true;
          }
          // One-time non-destructive migration: add '공간 목록' presets & convert '아이 방' to category 'space' (3D empty zone)
          if (!parsed.settings?.migrateSpaceZonesV1) {
            const existingIds = new Set((parsed.catalog || []).map(c => c.id));
            (window.DEFAULT_SPACES || []).forEach(sp => {
              if (!existingIds.has(sp.id) && !(parsed.catalog || []).some(c => (c.name || '').trim() === sp.name)) {
                parsed.catalog.push(deepClone(sp));
              }
            });
            (parsed.catalog || []).forEach(c => {
              if ((c.name || '').includes('아이 방') || (c.name || '').includes('아이방')) {
                c.category = 'space';
                c.group = '공간';
                c.h = 0;
              }
            });
            const kidsCat = (parsed.catalog || []).find(c => (c.name || '').includes('아이 방') || c.id === 'sp-kids');
            (parsed.plans || []).forEach(p => {
              (p.items || []).forEach(it => {
                if ((it.name || '').includes('아이 방') || (it.name || '').includes('아이방')) {
                  it.category = 'space';
                  it.allowOverlap = true;
                  it.h = 0;
                  if (kidsCat) it.catalogId = kidsCat.id;
                }
              });
            });
            if (!parsed.settings) parsed.settings = {};
            parsed.settings.migrateSpaceZonesV1 = true;
          }
          // One-time non-destructive migration: split 책장(형) -> 책장 1, 책장(름) -> 책장 2 (H=60cm) so they never cross-sync
          if (!parsed.settings?.splitBookcase12V1) {
            const isBookH = (x) => {
              const nm = (x.name || '').trim();
              if (x.catalogId === 'f-book-h') return true;
              if (!nm.includes('책장')) return false;
              if (x.owner === '형' || nm.includes('형')) return true;
              return (Math.abs((x.w || 0) - 40) <= 2 && Math.abs((x.d || 0) - 28) <= 2) ||
                     (Math.abs((x.w || 0) - 28) <= 2 && Math.abs((x.d || 0) - 40) <= 2);
            };
            const isBookR = (x) => {
              const nm = (x.name || '').trim();
              if (x.catalogId === 'f-book-r') return true;
              if (!nm.includes('책장')) return false;
              if (x.owner === '름' || nm.includes('름')) return true;
              return (Math.abs((x.w || 0) - 45) <= 2 && Math.abs((x.d || 0) - 35) <= 2) ||
                     (Math.abs((x.w || 0) - 35) <= 2 && Math.abs((x.d || 0) - 45) <= 2);
            };
            (parsed.catalog || []).forEach(c => {
              if (isBookH(c)) {
                c.id = 'f-book-h';
                c.name = '책장 1';
                c.owner = '형';
              } else if (isBookR(c)) {
                c.id = 'f-book-r';
                c.name = '책장 2';
                c.owner = '름';
                c.h = 60;
              }
            });
            (parsed.plans || []).forEach(p => {
              (p.items || []).forEach(it => {
                if (isBookH(it)) {
                  it.catalogId = 'f-book-h';
                  it.name = '책장 1';
                  it.owner = '형';
                } else if (isBookR(it)) {
                  it.catalogId = 'f-book-r';
                  it.name = '책장 2';
                  it.owner = '름';
                  it.h = 60;
                  if (it.storage) it.storage.heightCm = 60;
                }
              });
            });
            if (!parsed.settings) parsed.settings = {};
            parsed.settings.splitBookcase12V1 = true;
          }
          // Ensure architectural 구조물 items (내벽, 일반 창문, 통창, 현관문, 여닫이 문, 미닫이 문) exist & have tidy consistent names
          if (Array.isArray(parsed.catalog)) {
            ['f-inner-wall', 'f-window', 'f-window-full', 'f-door-front', 'f-door-panel', 'f-door-sliding'].forEach(cid => {
              if (!parsed.catalog.some(c => c.id === cid)) {
                const def = (window.DEFAULT_CATALOG || []).find(d => d.id === cid);
                if (def) parsed.catalog.push(deepClone(def));
              }
            });
            const renameMap = {
              'f-inner-wall': '내벽',
              'f-window': '일반 창문',
              'f-window-full': '통창 (거실창)',
              'f-door-front': '현관문',
              'f-door-panel': '여닫이 문',
              'f-door-sliding': '미닫이 문',
            };
            parsed.catalog.forEach(c => {
              if (renameMap[c.id]) c.name = renameMap[c.id];
            });
            (parsed.plans || []).forEach(p => {
              (p.items || []).forEach(it => {
                if (renameMap[it.catalogId]) it.name = renameMap[it.catalogId];
              });
            });
          }
          // One-time non-destructive alignment: standardize 내벽·창문·통창·문 thickness to 5cm (excluding 외벽) & snap collinear wall/window/door lines!
          if (!parsed.settings?.alignStructThickness5cmV1) {
            const isThinStruct = (it) => {
              if (!it || it.category !== 'structure' || it.shape === 'arc') return false;
              const nm = it.name || '';
              if (/외벽|사각지대|욕조|세면대|변기/.test(nm)) return false;
              return /내벽|벽|창문|통창|현관문|여닫이|미닫이|문 \(단독\)/.test(nm);
            };
            // Update catalog defaults to 5cm thickness
            (parsed.catalog || []).forEach(c => {
              if (['f-inner-wall', 'f-window', 'f-window-full', 'f-door-front', 'f-door-panel', 'f-door-sliding'].includes(c.id)) {
                if (c.w <= c.d) c.w = 5; else c.d = 5;
              }
            });
            // Standardize placed items & align collinear horizontal/vertical wall-window-door lines on every plan
            (parsed.plans || []).forEach(p => {
              const thinItems = (p.items || []).filter(isThinStruct);
              thinItems.forEach(it => {
                if (it.w <= it.d) it.w = 5;
                else it.d = 5;
              });
              // Cluster collinear horizontal segments (within 11cm Y) and snap to shared median Y
              const hSegs = thinItems.filter(it => { const b = getItemAABB(it); return b.w > b.h && !it.locked; });
              const vSegs = thinItems.filter(it => { const b = getItemAABB(it); return b.h >= b.w && !it.locked; });
              function snapLineClusters(list, axis) {
                const sorted = [...list].sort((a, b) => a[axis] - b[axis]);
                let i = 0;
                while (i < sorted.length) {
                  let j = i + 1;
                  while (j < sorted.length && (sorted[j][axis] - sorted[i][axis]) <= 11) j++;
                  if (j - i >= 2) {
                    const cluster = sorted.slice(i, j);
                    const vals = cluster.map(x => x[axis]).sort((a, b) => a - b);
                    const med = Math.round(vals[Math.floor(vals.length / 2)] * 10) / 10;
                    cluster.forEach(x => { x[axis] = med; });
                  }
                  i = j;
                }
              }
              snapLineClusters(hSegs, 'y');
              snapLineClusters(vSegs, 'x');
            });
            if (!parsed.settings) parsed.settings = {};
            parsed.settings.alignStructThickness5cmV1 = true;
          }
          // One-time non-destructive migration: disable allowOverlap on walls/windows/doors & copy all structures from 59(아이X) -> 59(아이O)
          if (!parsed.settings?.sync59StructAndOverlapV1) {
            (parsed.plans || []).forEach(p => {
              (p.items || []).forEach(it => {
                if (it.category === 'structure' && /외벽|내벽|벽|창문|통창|현관문|여닫이|미닫이|문/.test(it.name || '')) {
                  it.allowOverlap = false;
                }
              });
            });
            const src59 = (parsed.plans || []).find(p => (p.name || '').includes('59') && (p.name || '').includes('아이X'));
            const dst59 = (parsed.plans || []).find(p => (p.name || '').includes('59') && (p.name || '').includes('아이O'));
            if (src59 && dst59 && Array.isArray(src59.items) && Array.isArray(dst59.items)) {
              const srcStructs = src59.items.filter(it => it.category === 'structure');
              if (srcStructs.length > 0) {
                dst59.items = dst59.items.filter(it => it.category !== 'structure');
                srcStructs.forEach(st => {
                  const copy = deepClone(st);
                  copy.id = uid('it');
                  dst59.items.push(copy);
                });
              }
            }
            if (!parsed.settings) parsed.settings = {};
            parsed.settings.sync59StructAndOverlapV1 = true;
          }
          // One-time non-destructive migration: standardize linear structures so W = thickness (외벽 18cm, others 5cm), D = length
          // For already-placed items whose w > d, swap w <-> d and add +90° rotation so visual layout stays 100% identical!
          if (!parsed.settings?.normalizeStructWThicknessV1) {
            const isLinearStruct = (obj) => {
              if (!obj || obj.category !== 'structure') return false;
              const nm = obj.name || '';
              if (obj.shape === 'arc' || /사각지대|욕조|변기|세면대/.test(nm)) return false;
              return /외벽|내벽|벽|창문|통창|현관문|여닫이|미닫이|문/.test(nm);
            };
            (parsed.catalog || []).forEach(c => {
              if (!isLinearStruct(c)) return;
              const isExt = /외벽/.test(c.name || '') || c.id === 'f-ext-wall';
              const thick = isExt ? 18 : 5;
              const len = Math.max(c.w || 0, c.d || 0, 60);
              c.w = thick;
              c.d = len;
            });
            (parsed.plans || []).forEach(p => {
              (p.items || []).forEach(it => {
                if (!isLinearStruct(it)) return;
                const isExt = /외벽/.test(it.name || '') || it.catalogId === 'f-ext-wall';
                const thick = isExt ? 18 : 5;
                if (it.w > it.d) {
                  const len = it.w;
                  it.w = thick;
                  it.d = len;
                  it.rot = ((it.rot || 0) + 90) % 360;
                } else {
                  it.w = thick;
                }
              });
            });
            if (!parsed.settings) parsed.settings = {};
            parsed.settings.normalizeStructWThicknessV1 = true;
          }
          // One-time non-destructive migration: also disable allowOverlap on bathroom fixtures (욕조/변기/세면대) so wall/fixture overlaps are caught
          if (!parsed.settings?.enableBathStructOverlapV1) {
            (parsed.plans || []).forEach(p => {
              (p.items || []).forEach(it => {
                if (it.category === 'structure' && /욕조|변기|세면대/.test(it.name || '')) {
                  it.allowOverlap = false;
                }
              });
            });
            if (!parsed.settings) parsed.settings = {};
            parsed.settings.enableBathStructOverlapV1 = true;
          }
          // One-time non-destructive migration: restore 빨래 바구니 1/2 and 무드등 into catalog if missing
          if (!parsed.settings?.restoreLaundryAndMoodLampV1) {
            if (!Array.isArray(parsed.catalog)) parsed.catalog = [];
            const toRestore = [
              { id: 'f-laundry1', name: '빨래 바구니 1', w: 42, d: 32, h: 55, owner: '공용', category: 'owned', shape: 'rect',   group: '취미/기타', note: '세탁물 바구니' },
              { id: 'f-laundry2', name: '빨래 바구니 2', w: 42, d: 32, h: 55, owner: '공용', category: 'owned', shape: 'rect',   group: '취미/기타', note: '세탁물 바구니' },
              { id: 'f-moodlamp', name: '무드등',        w: 40, d: 20, h: 40, owner: '공용', category: 'owned', shape: 'rect',   group: '취미/기타', note: '사각 무드등 조명' },
            ];
            toRestore.forEach(item => {
              const exists = parsed.catalog.some(c => c.id === item.id || (c.name || '').trim() === item.name);
              if (!exists) parsed.catalog.push(item);
            });
            if (!parsed.settings) parsed.settings = {};
            parsed.settings.restoreLaundryAndMoodLampV1 = true;
          }
          // One-time fix: set 무드등 shape to 'rect' (40x20x40 default if still 18x18)
          if (!parsed.settings?.fixMoodLampRectV1) {
            (parsed.catalog || []).forEach(c => {
              if (c.id === 'f-moodlamp' || (c.name || '').trim() === '무드등') {
                c.shape = 'rect';
                if (c.w === 18 && c.d === 18) { c.w = 40; c.d = 20; c.h = 40; }
                c.note = '사각 무드등 조명';
              }
            });
            (parsed.plans || []).forEach(p => {
              (p.items || []).forEach(it => {
                if (it.catalogId === 'f-moodlamp' || (it.name || '').trim() === '무드등') {
                  it.shape = 'rect';
                }
              });
            });
            if (!parsed.settings) parsed.settings = {};
            parsed.settings.fixMoodLampRectV1 = true;
          }
          // One-time fix: set 빨래 바구니 1 shape to 'circle'
          if (!parsed.settings?.fixLaundry1CircleV1) {
            (parsed.catalog || []).forEach(c => {
              if (c.id === 'f-laundry1' || (c.name || '').replace(/\s+/g, '') === '빨래바구니1') {
                c.shape = 'circle';
                if (c.w === 42 && c.d === 32) { c.w = 38; c.d = 38; }
                c.note = '원형 세탁물 바구니';
              }
            });
            (parsed.plans || []).forEach(p => {
              (p.items || []).forEach(it => {
                if (it.catalogId === 'f-laundry1' || (it.name || '').replace(/\s+/g, '') === '빨래바구니1') {
                  it.shape = 'circle';
                }
              });
            });
            if (!parsed.settings) parsed.settings = {};
            parsed.settings.fixLaundry1CircleV1 = true;
          }
          // One-time non-destructive migration: cleanly reorganize catalog groups & remove '버려도 될 것' group
          if (!parsed.settings?.reorganizeCatalogGroupsV1) {
            const assignCleanGroup = (c) => {
              if (c.category === 'structure' || c.group === '구조물') return '구조물';
              if (c.category === 'space' || c.group === '공간') return '공간';
              const n = (c.name || '').trim();
              if (/침대|매트리스|옷장|화장대|협탁/.test(n)) return '대형 가구';
              if (/소파|리클라이너|거실장|TV장|식탁|아일랜드|코타츠|원목\s*탁자|원목\s*탁상/.test(n)) return '거실/식탁';
              if (/건조기|세탁기|냉장고|에어컨|공기청정기|제습기|로봇|티비|모니터|전자레인지|에어프라이기|프린터|라디에이터/.test(n)) return '가전';
              if (/책상|의자/.test(n)) return '책상/의자';
              if (/서랍장|선반|책장|장식장|신발장|주방\s*수납|창고|리빙박스|수납함|옷\s*수납/.test(n)) return '수납';
              if (/캐리어|비데\s*박스|선풍기\s*박스|버너|다림판|안마\s*매트|물건|짐\s*\/\s*박스/.test(n)) return '물건';
              if (/피아노|기타|앰프|철봉|프로젝터|전신거울|스탠드|무드등|발매트|분리수거|빨래|바구니/.test(n)) return '취미/기타';
              return (c.group && c.group !== '버려도 될 것') ? c.group : '취미/기타';
            };
            (parsed.catalog || []).forEach(c => {
              c.group = assignCleanGroup(c);
            });
            if (!parsed.settings) parsed.settings = {};
            parsed.settings.reorganizeCatalogGroupsV1 = true;
          }
          // One-time non-destructive migration: register any placed floorplan items (or named storage boxes like 에어프라이기/전자레인지)
          // that have no catalogId into parsed.catalog so they always appear & are searchable in '가구 목록'!
          if (!parsed.settings?.registerOrphanItemsToCatalogV1) {
            if (!Array.isArray(parsed.catalog)) parsed.catalog = [];
            const guessGroup = (obj) => {
              if (obj.category === 'structure' || obj.group === '구조물') return '구조물';
              if (obj.category === 'space' || obj.group === '공간') return '공간';
              const n = (obj.name || '').trim();
              if (/침대|매트리스|옷장|화장대|협탁/.test(n)) return '대형 가구';
              if (/소파|리클라이너|거실장|TV장|식탁|아일랜드|코타츠|원목\s*탁자|원목\s*탁상/.test(n)) return '거실/식탁';
              if (/건조기|세탁기|냉장고|에어컨|공기청정기|제습기|로봇|티비|모니터|전자레인지|에어프라이|프린터|라디에이터/.test(n)) return '가전';
              if (/책상|의자/.test(n)) return '책상/의자';
              if (/서랍장|선반|책장|장식장|신발장|주방\s*수납|창고|리빙박스|수납함|옷\s*수납/.test(n)) return '수납';
              if (/캐리어|비데\s*박스|선풍기\s*박스|버너|다림판|안마\s*매트|물건|짐\s*\/\s*박스/.test(n)) return '물건';
              if (/피아노|기타|앰프|철봉|프로젝터|전신거울|스탠드|무드등|발매트|분리수거|빨래|바구니/.test(n)) return '취미/기타';
              return (obj.group && obj.group !== '버려도 될 것') ? obj.group : '물건';
            };
            const ensureCatalogFor = (obj, isBox) => {
              const nm = (obj.name || '').trim();
              if (!nm || /^(새\s*물건|수납박스|여유\s*공간|새\s*수납)/.test(nm)) return;
              const curCid = (isBox ? (obj.sourceItem?.catalogId || obj.catalogId) : obj.catalogId) || '';
              if (curCid && parsed.catalog.some(c => c.id === curCid)) return;
              // Match by exact name first
              let match = parsed.catalog.find(c => (c.name || '').trim() === nm);
              if (!match) {
                match = {
                  id: uid('f'),
                  name: nm,
                  w: obj.w || 35,
                  d: isBox ? (obj.depth || obj.sourceItem?.d || 30) : (obj.d || 30),
                  h: obj.h || obj.sourceItem?.h || 0,
                  owner: obj.owner || obj.sourceItem?.owner || '공용',
                  category: obj.category || obj.sourceItem?.category || 'owned',
                  shape: obj.shape || obj.sourceItem?.shape || 'rect',
                  group: guessGroup(obj),
                  note: obj.note || obj.sourceItem?.note || '',
                };
                parsed.catalog.push(match);
              }
              if (isBox) {
                obj.catalogId = match.id;
                if (obj.sourceItem) obj.sourceItem.catalogId = match.id;
              } else {
                obj.catalogId = match.id;
              }
            };
            (parsed.plans || []).forEach(p => {
              (p.items || []).forEach(it => {
                if (it.category !== 'structure' && it.category !== 'space') {
                  ensureCatalogFor(it, false);
                }
                if (it.storage && Array.isArray(it.storage.boxes)) {
                  it.storage.boxes.forEach(b => ensureCatalogFor(b, true));
                }
              });
            });
            if (!parsed.settings) parsed.settings = {};
            parsed.settings.registerOrphanItemsToCatalogV1 = true;
          }
          // One-time non-destructive migration: split named 'f-obj-free' items (휴지, 소형 버너, 철봉 박스, 청소기, 건조대, 블라인드)
          // into individual catalog entries AND add '주방' category for kitchen items in '물건'
          if (!parsed.settings?.splitFreeAndKitchenGroupV1) {
            if (!Array.isArray(parsed.catalog)) parsed.catalog = [];
            const isKitchenItem = (n) => /가스레인지|가스버너|소형\s*버너|버너|냄비|후라이팬|프라이팬|식기|그릇|접시|컵|텀블러|조리|밥솥|포트|믹서|토스터|수저|도마|양념|조미료|밀폐|식재료|보리차|물병|에어프라이|전자레인지|주방용품|행주|수세미|키친/.test(n);
            const classifyItem = (nm, curGroup) => {
              if (isKitchenItem(nm)) return '주방';
              if (/침대|매트리스|옷장|화장대|협탁/.test(nm)) return '대형 가구';
              if (/소파|리클라이너|거실장|TV장|식탁|아일랜드|코타츠|원목\s*탁/.test(nm)) return '거실/식탁';
              if (/건조기|세탁기|냉장고|에어컨|공기청정기|제습기|로봇|청소기|티비|모니터|프린터|라디에이터/.test(nm)) return '가전';
              if (/책상|의자/.test(nm)) return '책상/의자';
              if (/서랍장|선반|책장|장식장|신발장|주방\s*수납|창고|리빙박스|수납함|옷\s*수납/.test(nm)) return '수납';
              if (/피아노|기타|앰프|철봉(?!\s*박스)|프로젝터|전신거울|스탠드|무드등|발매트|분리수거|빨래|바구니/.test(nm)) return '취미/기타';
              return (curGroup && curGroup !== '버려도 될 것') ? curGroup : '물건';
            };
            // 1) Split named items sharing f-obj-free into their own individual catalog entries (preserving all placed positions)
            const splitMap = new Map();
            (parsed.plans || []).forEach(p => {
              (p.items || []).forEach(it => {
                if (it.catalogId !== 'f-obj-free') return;
                const nm = (it.name || '').trim();
                if (!nm || nm === '물건 (자유크기)') return;
                let entry = splitMap.get(nm) || parsed.catalog.find(c => c.id !== 'f-obj-free' && (c.name || '').trim() === nm);
                if (!entry) {
                  entry = {
                    id: uid('f'),
                    name: nm,
                    w: it.w || 40,
                    d: it.d || 20,
                    h: it.h || 50,
                    owner: it.owner || '공용',
                    category: it.category || 'item',
                    shape: it.shape || 'rect',
                    group: classifyItem(nm, '물건'),
                    note: it.note || '',
                  };
                  parsed.catalog.push(entry);
                }
                splitMap.set(nm, entry);
                it.catalogId = entry.id;
                it.group = entry.group;
              });
            });
            // 2) Move kitchen items out of '물건' into '주방', and fix misplaced 라디에이터/매트리스/청소기 in '물건'
            parsed.catalog.forEach(c => {
              if (c.category === 'structure' || c.category === 'space' || c.group === '구조물' || c.group === '공간') return;
              const nm = (c.name || '').trim();
              if (c.group === '물건') {
                if (isKitchenItem(nm)) c.group = '주방';
                else if (/라디에이터|청소기|모니터/.test(nm)) c.group = '가전';
                else if (/매트리스/.test(nm)) c.group = '대형 가구';
              } else if (isKitchenItem(nm) && !/주방\s*수납/.test(nm) && c.group !== '가전') {
                c.group = '주방';
              }
            });
            if (!parsed.settings) parsed.settings = {};
            parsed.settings.splitFreeAndKitchenGroupV1 = true;
          }
          // One-time non-destructive migration: reorganize catalog into room-based categories
          // (거실 / 침실 / 주방 / 서재/작업 / 빨래 / 화장실 / 취미/기타 / 구조물)
          if (!parsed.settings?.reorganizeRoomGroupsV1) {
            const assignRoomGroup = (c) => {
              if (c.category === 'structure' || c.group === '구조물') return '구조물';
              if (c.category === 'space' || c.group === '공간') return '공간';
              const n = (c.name || '').trim();
              if (/세탁기|건조기|빨래|건조대|다림판/.test(n)) return '빨래';
              if (/발매트|휴지|비데|욕실|수건/.test(n)) return '화장실';
              if (/냉장고|식탁|아일랜드|주방|전자레인지|에어프라이|가스레인지|가스버너|버너|분리수거|냄비|후라이팬|프라이팬|식기|그릇|접시|컵|텀블러|조리|밥솥|포트|믹서|토스터|수저|도마|양념|조미료|밀폐|식재료|보리차|물병|행주|수세미|키친/.test(n)) return '주방';
              if (/책상|의자|모니터|프린터|책장/.test(n)) return '서재/작업';
              if (/침대|매트리스|옷장|화장대|협탁|서랍장|전신거울|옷\s*박스|옷\s*수납|속옷|양말|화장품|리빙박스|미니\s*수납함|제습기/.test(n)) return '침실';
              if (/소파|리클라이너|거실장|TV장|티비|코타츠|원목\s*탁|에어컨|공기청정기|로봇|청소기|장식장|프로젝터|무드등|스탠드|안마\s*매트|피아노|기타|앰프|굿즈|선반/.test(n)) return '거실';
              return '취미/기타';
            };
            (parsed.catalog || []).forEach(c => {
              c.group = assignRoomGroup(c);
            });
            (parsed.plans || []).forEach(p => {
              (p.items || []).forEach(it => {
                if (it.category === 'structure' || it.category === 'space') return;
                const ce = (parsed.catalog || []).find(c => (it.catalogId && c.id === it.catalogId) || (c.name || '').trim() === (it.name || '').trim());
                if (ce && ce.group) it.group = ce.group;
              });
            });
            if (!parsed.settings) parsed.settings = {};
            parsed.settings.reorganizeRoomGroupsV1 = true;
          }
          // One-time non-destructive migration: add '의류' category & clean up leftover '물건' group so '구조물' is always last
          if (!parsed.settings?.addClothingGroupV1) {
            const isClothing = (n) => /옷장|옷\s*박스|옷\s*수납|속옷|양말|신발|행거|의류|가방|모자|패딩|코트|서랍장|전신거울|드레스룸/.test(n);
            (parsed.catalog || []).forEach(c => {
              if (c.category === 'structure' || c.category === 'space' || c.group === '구조물' || c.group === '공간') return;
              const nm = (c.name || '').trim();
              if (isClothing(nm)) {
                c.group = '의류';
              } else if (c.group === '물건') {
                if (/세탁기|건조기|빨래|건조대|다림판/.test(nm)) c.group = '빨래';
                else if (/발매트|휴지|비데|욕실|수건/.test(nm)) c.group = '화장실';
                else if (/냉장고|식탁|아일랜드|주방|전자레인지|에어프라이|가스레인지|가스버너|버너|분리수거|냄비|그릇|조리|보리차|식기|수저|도마|양념|컵|텀블러/.test(nm)) c.group = '주방';
                else if (/책상|의자|모니터|프린터|책장/.test(nm)) c.group = '서재/작업';
                else if (/침대|매트리스|화장대|협탁|화장품|제습기/.test(nm)) c.group = '침실';
                else if (/소파|리클라이너|거실장|TV장|티비|코타츠|원목\s*탁|에어컨|공기청정기|로봇|청소기|장식장|프로젝터|무드등|스탠드|안마|피아노|기타|앰프|굿즈|선반/.test(nm)) c.group = '거실';
                else c.group = '취미/기타';
              }
            });
            (parsed.plans || []).forEach(p => {
              (p.items || []).forEach(it => {
                if (it.category === 'structure' || it.category === 'space') return;
                const ce = (parsed.catalog || []).find(c => (it.catalogId && c.id === it.catalogId) || (c.name || '').trim() === (it.name || '').trim());
                if (ce && ce.group) it.group = ce.group;
              });
            });
            if (!parsed.settings) parsed.settings = {};
            parsed.settings.addClothingGroupV1 = true;
          }
          // One-time non-destructive migration: add '인테리어' category (무드등, 스탠드 조명, 블라인드 등)
          if (!parsed.settings?.addInteriorGroupV1) {
            (parsed.catalog || []).forEach(c => {
              if (c.category === 'structure' || c.category === 'space' || c.group === '구조물' || c.group === '공간') return;
              const nm = (c.name || '').trim();
              if (/무드등|스탠드\s*조명|블라인드|조명|액자|커튼|화분|러그/.test(nm)) {
                c.group = '인테리어';
              }
            });
            (parsed.plans || []).forEach(p => {
              (p.items || []).forEach(it => {
                if (it.category === 'structure' || it.category === 'space') return;
                const nm = (it.name || '').trim();
                if (/무드등|스탠드\s*조명|블라인드|조명|액자|커튼|화분|러그/.test(nm)) {
                  it.group = '인테리어';
                }
              });
            });
            if (!parsed.settings) parsed.settings = {};
            parsed.settings.addInteriorGroupV1 = true;
          }
          // One-time cleanup: remove redundant 'H=200cm', 'H=76.5cm' etc. from notes since W×D×H is always displayed
          if (!parsed.settings?.cleanHeightNotesV1) {
            const stripHeightNote = (s) => (s || '')
              .replace(/\bH\s*=\s*\d+(?:\.\d+)?\s*(?:cm)?\b/gi, '')
              .replace(/\s*·\s*$/g, '')
              .replace(/^\s*·\s*/g, '')
              .replace(/\s{2,}/g, ' ')
              .trim();
            (parsed.catalog || []).forEach(c => {
              if (c.note) c.note = stripHeightNote(c.note);
            });
            (parsed.plans || []).forEach(p => {
              (p.items || []).forEach(it => {
                if (it.note) it.note = stripHeightNote(it.note);
              });
            });
            if (!parsed.settings) parsed.settings = {};
            parsed.settings.cleanHeightNotesV1 = true;
          }
          // One-time bulk size sync: run '지금 동기화' once for every size-syncable item across all plans & catalog
          if (!parsed.settings?.runBulkSizeSyncOnceV1) {
            const isSyncable = (obj) => {
              if (!obj) return false;
              if (typeof obj.syncSize === 'boolean') return obj.syncSize;
              if (obj.category === 'structure' || obj.category === 'space') return false;
              const cid = obj.catalogId || obj.id || '';
              if (cid === 'f-obj-free' || cid === 'f-obj-box') return false;
              const nm = (obj.name || '').trim();
              if (/붙박이|주방|신발장|창고/.test(nm)) return false;
              return true;
            };
            const orderedPlans = [];
            const actP = (parsed.plans || []).find(p => p.id === parsed.activePlanId);
            if (actP) orderedPlans.push(actP);
            (parsed.plans || []).forEach(p => { if (p !== actP) orderedPlans.push(p); });
            const syncedKeys = new Set();
            orderedPlans.forEach(srcPlan => {
              (srcPlan.items || []).forEach(srcIt => {
                if (!isSyncable(srcIt)) return;
                const cid = srcIt.catalogId || '';
                const nm = (srcIt.name || '').trim();
                const key = cid || nm;
                if (!key || syncedKeys.has(key)) return;
                syncedKeys.add(key);
                const tw = srcIt.folded && srcIt.origW ? srcIt.origW : srcIt.w;
                const td = srcIt.folded && srcIt.origD ? srcIt.origD : srcIt.d;
                const th = srcIt.h || 0;
                const ce = (parsed.catalog || []).find(c => (cid && c.id === cid) || (nm && (c.name || '').trim() === nm));
                if (ce) {
                  ce.w = tw; ce.d = td; if (th > 0) ce.h = th;
                  ce.shape = srcIt.shape || ce.shape;
                  ce.owner = srcIt.owner || ce.owner;
                  ce.category = srcIt.category || ce.category;
                  if (srcIt.note !== undefined) ce.note = srcIt.note;
                }
                (parsed.plans || []).forEach(p => {
                  (p.items || []).forEach(it => {
                    if (it === srcIt || it.sizeLocked || !isSyncable(it)) return;
                    const match = cid ? (it.catalogId === cid) : ((it.name || '').trim() === nm);
                    if (!match) return;
                    if (it.folded) { it.origW = tw; it.origD = td; } else { it.w = tw; it.d = td; }
                    if (th > 0) it.h = th;
                    it.shape = srcIt.shape || it.shape;
                    it.owner = srcIt.owner || it.owner;
                    it.category = srcIt.category || it.category;
                    if (srcIt.note !== undefined) it.note = srcIt.note;
                  });
                });
              });
            });
            if (!parsed.settings) parsed.settings = {};
            parsed.settings.runBulkSizeSyncOnceV1 = true;
          }
          // One-time recovery after removing the legacy loop that reset storage 'item' boxes back to group='물건' on every reload
          if (!parsed.settings?.fixLegacyItemGroupResetV1) {
            (parsed.catalog || []).forEach(c => {
              if (c.group !== '물건') return;
              const nm = (c.name || '').trim();
              if (/무드등|스탠드\s*조명|블라인드|조명|액자|커튼|화분|러그/.test(nm)) c.group = '인테리어';
              else if (/옷장|옷\s*박스|옷\s*수납|속옷|양말|신발|행거|의류|가방|모자|패딩|코트|서랍장|전신거울|드레스룸/.test(nm)) c.group = '의류';
              else if (/세탁기|건조기|빨래|건조대|다림판/.test(nm)) c.group = '빨래';
              else if (/발매트|휴지|비데|욕실|수건/.test(nm)) c.group = '화장실';
              else if (/냉장고|식탁|아일랜드|주방|전자레인지|에어프라이|가스레인지|가스버너|버너|분리수거|냄비|후라이팬|프라이팬|식기|그릇|접시|컵|텀블러|조리|밥솥|포트|믹서|토스터|수저|도마|양념|조미료|밀폐|식재료|보리차|물병|행주|수세미|키친/.test(nm)) c.group = '주방';
              else if (/책상|의자|모니터|프린터|책장/.test(nm)) c.group = '서재/작업';
              else if (/침대|매트리스|화장대|협탁|화장품|제습기/.test(nm)) c.group = '침실';
              else if (/소파|리클라이너|거실장|TV장|티비|코타츠|원목\s*탁|에어컨|공기청정기|로봇|청소기|장식장|프로젝터|안마|피아노|기타|앰프|굿즈|선반/.test(nm)) c.group = '거실';
            });
            if (!parsed.settings) parsed.settings = {};
            parsed.settings.fixLegacyItemGroupResetV1 = true;
          }
          // One-time cleanup: remove redundant '창고 보관' text from catalog/item notes (already shown by 📦 보관 badge)
          if (!parsed.settings?.cleanWarehouseNoteV1) {
            const stripWhNote = (s) => (s || '')
              .replace(/창고\s*보관/g, '')
              .replace(/\s*·\s*$/g, '')
              .replace(/^\s*·\s*/g, '')
              .replace(/\s{2,}/g, ' ')
              .trim();
            (parsed.catalog || []).forEach(c => { if (c.note) c.note = stripWhNote(c.note); });
            (parsed.plans || []).forEach(p => {
              (p.items || []).forEach(it => {
                if (it.note) it.note = stripWhNote(it.note);
                (it.storage?.boxes || []).forEach(b => {
                  if (b.note) b.note = stripWhNote(b.note);
                  if (b.sourceItem && b.sourceItem.note) b.sourceItem.note = stripWhNote(b.sourceItem.note);
                });
              });
            });
            if (!parsed.settings) parsed.settings = {};
            parsed.settings.cleanWarehouseNoteV1 = true;
          }
          // On web hosting (e.g. GitHub Pages), auto-apply newly uploaded furniture_floorplans.js when exportedAt changes!
          if (
            window.location.protocol !== 'file:' &&
            window.SAVED_APP_STATE &&
            Array.isArray(window.SAVED_APP_STATE.plans) &&
            window.SAVED_APP_STATE.plans.length > 0 &&
            window.SAVED_APP_STATE.exportedAt &&
            parsed.settings?.lastSyncedExportedAt !== window.SAVED_APP_STATE.exportedAt
          ) {
            const remote = deepClone(window.SAVED_APP_STATE);
            if (!remote.settings) remote.settings = {};
            remote.settings.lastSyncedExportedAt = window.SAVED_APP_STATE.exportedAt;
            if (!remote.settings.shortcuts) remote.settings.shortcuts = { ...DEFAULT_SHORTCUTS };
            else remote.settings.shortcuts = { ...DEFAULT_SHORTCUTS, ...remote.settings.shortcuts };
            if (!remote.activePlanId || !remote.plans.some(p => p.id === remote.activePlanId)) {
              remote.activePlanId = remote.plans[0].id;
            }
            state = remote;
            view.collapsedGroups = (state.settings && state.settings.collapsedGroups) ? { ...state.settings.collapsedGroups } : {};
            saveToLocalStorage();
            return;
          }
          state = parsed;
          view.collapsedGroups = (state.settings && state.settings.collapsedGroups) ? { ...state.settings.collapsedGroups } : {};
          return;
        }
      }
    } catch (e) {
      console.warn('Failed to restore state:', e);
    }
    // If localStorage is empty (e.g., first visit on GitHub Pages / new device), prefer exported window.SAVED_APP_STATE!
    if (window.SAVED_APP_STATE && Array.isArray(window.SAVED_APP_STATE.plans) && window.SAVED_APP_STATE.plans.length > 0) {
      const saved = deepClone(window.SAVED_APP_STATE);
      state = saved;
      if (!state.settings) state.settings = {};
      if (!state.settings.shortcuts) state.settings.shortcuts = { ...DEFAULT_SHORTCUTS };
      else state.settings.shortcuts = { ...DEFAULT_SHORTCUTS, ...state.settings.shortcuts };
      if (!state.activePlanId || !state.plans.some(p => p.id === state.activePlanId)) {
        state.activePlanId = state.plans[0].id;
      }
      view.collapsedGroups = (state.settings && state.settings.collapsedGroups) ? { ...state.settings.collapsedGroups } : {};
      saveToLocalStorage();
      return;
    }
    state.plans = deepClone(window.BUILTIN_FLOORPLANS);
    state.catalog = deepClone(window.DEFAULT_CATALOG);
    (window.DEFAULT_SPACES || []).forEach(sp => {
      if (!state.catalog.some(c => c.id === sp.id)) state.catalog.push(deepClone(sp));
    });
    const srcCur = state.plans.find(p => p.id === 'plan-current');
    const p59 = state.plans.find(p => p.id === 'plan-59');
    const p84 = state.plans.find(p => p.id === 'plan-84');
    if (srcCur && p59 && p59.items.length === 0) applySmartLayoutToPlan(srcCur, p59, '59');
    if (srcCur && p84 && p84.items.length === 0) applySmartLayoutToPlan(srcCur, p84, '84');
    state.settings.autoLaidOut5984V1 = true;
    state.activePlanId = state.plans[0].id;
  }

  // ==================== SMART AI INTERIOR AUTO-LAYOUT (59㎡ & 84㎡) ====================
  function applySmartLayoutToPlan(srcPlan, targetPlan, kind) {
    if (!srcPlan || !targetPlan) return 0;

    // Room-by-room architectural placement recipes (coordinates in real cm for image9.jpg & image10.jpg)
    const RECIPES_59 = [
      // 안방 (우하단 침실 11.87: x=798..1142, y=590..870)
      { match: ['침대'],                 x: 1028, y: 745, rot: 0 },
      { match: ['협탁'],                 x: 1112, y: 620, rot: 0 },
      { match: ['서랍장(름)', '서랍장 (름)', '서랍장'], minW: 90, x: 830, y: 785, rot: 90 },
      { match: ['제습기'], owner: '형',  x: 900,  y: 845, rot: 0 },
      { match: ['공기청정기'],           x: 865,  y: 845, rot: 0 },
      // 드레스룸 (우상단 침실 8.89: x=840..1142, y=192..424)
      { match: ['옷장'],                 x: 991,  y: 228, rot: 0 },
      { match: ['전신거울'],             x: 1130, y: 318, rot: 90 },
      { match: ['옷 수납 박스'],         x: 1105, y: 390, rot: 0 },
      { match: ['리빙박스'],             x: 1045, y: 390, rot: 0 },
      { match: ['서랍장 1'],             x: 985,  y: 390, rot: 0 },
      // 서재 / 컴퓨터방 (좌상단 침실 8.10: x=366..612, y=192..448)
      { match: ['컴퓨터 책상'], owner: '형', x: 400, y: 280, rot: 90 },
      { match: ['컴퓨터 책상'], owner: '름', x: 540, y: 218, rot: 0 },
      { match: ['컴퓨터 의자'], idx: 0,  x: 462,  y: 280, rot: 0 },
      { match: ['컴퓨터 의자'], idx: 1,  x: 540,  y: 278, rot: 0 },
      { match: ['책장'], owner: '형',    x: 400,  y: 418, rot: 0 },
      { match: ['서랍장 2'],             x: 452,  y: 418, rot: 0 },
      { match: ['프린터기'],             x: 498,  y: 422, rot: 0 },
      { match: ['기타'], idx: 0,         x: 588,  y: 280, rot: 0 },
      { match: ['기타'], idx: 1,         x: 588,  y: 318, rot: 0 },
      { match: ['앰프'],                 x: 588,  y: 352, rot: 0 },
      { match: ['스탠드'],               x: 588,  y: 245, rot: 0 },
      // 거실 (좌하단 거실 16.56: x=438..788, y=460..870)
      { match: ['코타츠'],               x: 615,  y: 720, rot: 0 },
      { match: ['티비'],                 x: 452,  y: 720, rot: 90 },
      { match: ['원목 탁자'],            x: 488,  y: 720, rot: 90 },
      { match: ['장식장'],               x: 762,  y: 665, rot: 90 },
      { match: ['피아노'],               x: 772,  y: 785, rot: 90 },
      { match: ['에어컨'],               x: 465,  y: 842, rot: 0 },
      { match: ['로봇 청소기'],          x: 758,  y: 595, rot: 0 },
      { match: ['굿즈'],                 x: 452,  y: 615, rot: 90 },
      { match: ['원목 탁상'],            x: 615,  y: 830, rot: 0 },
      { match: ['다림판'],               x: 772,  y: 550, rot: 90 },
      { match: ['발매트'],               x: 775,  y: 505, rot: 0 },
      { match: ['신발장'],               x: 492,  y: 476, rot: 0 },
      // 주방 및 식당 (중앙 상단: x=625..830, y=192..540)
      { match: ['냉장고'],               x: 778,  y: 245, rot: 0 },
      { match: ['선반'],                 x: 806,  y: 345, rot: 90 },
      { match: ['전자레인지'],           x: 806,  y: 345, rot: 90 },
      { match: ['책장'], owner: '름',    x: 806,  y: 418, rot: 90 },
      { match: ['원형 식탁'],            x: 695,  y: 510, rot: 0 },
      { match: ['의자'], idx: 0,         x: 635,  y: 510, rot: 0 },
      { match: ['의자'], idx: 1,         x: 755,  y: 510, rot: 0 },
      { match: ['의자'], idx: 2,         x: 720,  y: 785, rot: 0 },
      // 북측 발코니 / 다용도실 (x=366..830, y=78..180)
      { match: ['세탁기'],               x: 412,  y: 128, rot: 0 },
      { match: ['건조기'],               x: 492,  y: 128, rot: 0 },
      { match: ['빨래'],                 x: 565,  y: 128, rot: 0 },
      { match: ['창고'],                 x: 740,  y: 128, rot: 0 },
      // 남측 발코니 (x=438..1080, y=885..975)
      { match: ['철봉'],                 x: 505,  y: 930, rot: 0 },
      { match: ['분리수거통'],           x: 625,  y: 930, rot: 0 },
      { match: ['제습기'], owner: '름',  x: 705,  y: 930, rot: 0 },
    ];

    const RECIPES_84 = [
      // 안방 (우하단 침실 17.55: x=1058..1452, y=672..1008)
      { match: ['옷장'],                 x: 1412, y: 838, rot: 90 },
      { match: ['침대'],                 x: 1230, y: 880, rot: 0 },
      { match: ['협탁'],                 x: 1110, y: 800, rot: 0 },
      { match: ['서랍장(름)', '서랍장 (름)', '서랍장'], minW: 90, x: 1088, y: 905, rot: 90 },
      { match: ['전신거울'],             x: 1365, y: 690, rot: 0 },
      { match: ['제습기'], owner: '형',  x: 1145, y: 980, rot: 0 },
      // 서재 / 컴퓨터방 (우상단 침실 10.45: x=1058..1452, y=290..536)
      { match: ['컴퓨터 책상'], owner: '형', x: 1152, y: 326, rot: 0 },
      { match: ['컴퓨터 책상'], owner: '름', x: 1320, y: 318, rot: 0 },
      { match: ['컴퓨터 의자'], idx: 0,  x: 1152, y: 392, rot: 0 },
      { match: ['컴퓨터 의자'], idx: 1,  x: 1320, y: 378, rot: 0 },
      { match: ['책장'], owner: '형',    x: 1425, y: 335, rot: 90 },
      { match: ['서랍장 2'],             x: 1422, y: 390, rot: 0 },
      { match: ['프린터기'],             x: 1422, y: 440, rot: 0 },
      { match: ['기타'], idx: 0,         x: 1422, y: 485, rot: 0 },
      { match: ['기타'], idx: 1,         x: 1380, y: 485, rot: 0 },
      { match: ['앰프'],                 x: 1340, y: 485, rot: 0 },
      { match: ['스탠드'],               x: 1085, y: 320, rot: 0 },
      // 멀티 취미방 (좌상단 침실 8.99: x=578..840, y=290..540)
      { match: ['철봉'],                 x: 635,  y: 342, rot: 0 },
      { match: ['피아노'],               x: 598,  y: 455, rot: 90 },
      { match: ['의자'], idx: 2,         x: 642,  y: 455, rot: 0 },
      { match: ['서랍장 1'],             x: 795,  y: 330, rot: 0 },
      { match: ['옷 수납 박스'],         x: 795,  y: 390, rot: 0 },
      { match: ['리빙박스'],             x: 795,  y: 445, rot: 0 },
      // 넓은 거실 (좌하단 거실 24.00: x=578..1042, y=650..1008)
      { match: ['코타츠'],               x: 805,  y: 840, rot: 0 },
      { match: ['티비'],                 x: 1024, y: 840, rot: 90 },
      { match: ['원목 탁자'],            x: 982,  y: 840, rot: 90 },
      { match: ['장식장'],               x: 605,  y: 810, rot: 90 },
      { match: ['에어컨'],               x: 608,  y: 978, rot: 0 },
      { match: ['공기청정기'],           x: 655,  y: 978, rot: 0 },
      { match: ['로봇 청소기'],          x: 1012, y: 720, rot: 0 },
      { match: ['굿즈'],                 x: 1024, y: 945, rot: 90 },
      { match: ['원목 탁상'],            x: 805,  y: 958, rot: 0 },
      { match: ['다림판'],               x: 600,  y: 710, rot: 90 },
      { match: ['발매트'],               x: 980,  y: 660, rot: 0 },
      { match: ['신발장'],               x: 642,  y: 575, rot: 0 },
      // 주방 및 식당 (중앙: x=855..1045, y=185..640)
      { match: ['냉장고'],               x: 906,  y: 245, rot: 0 },
      { match: ['선반'],                 x: 1022, y: 425, rot: 90 },
      { match: ['전자레인지'],           x: 1022, y: 425, rot: 90 },
      { match: ['책장'], owner: '름',    x: 1022, y: 500, rot: 90 },
      { match: ['원형 식탁'],            x: 938,  y: 545, rot: 0 },
      { match: ['의자'], idx: 0,         x: 882,  y: 545, rot: 0 },
      { match: ['의자'], idx: 1,         x: 992,  y: 545, rot: 0 },
      // 좌상단 발코니 (세탁실: x=578..840, y=185..275)
      { match: ['세탁기'],               x: 625,  y: 230, rot: 0 },
      { match: ['건조기'],               x: 708,  y: 230, rot: 0 },
      { match: ['빨래'],                 x: 785,  y: 230, rot: 0 },
      // 우상단 발코니 (창고 구역: x=1058..1452, y=170..275)
      { match: ['창고'],                 x: 1355, y: 222, rot: 90 },
      // 남측 발코니 (x=578..1452, y=1025..1120)
      { match: ['분리수거통'],           x: 660,  y: 1072, rot: 0 },
      { match: ['제습기'], owner: '름',  x: 745,  y: 1072, rot: 0 },
    ];

    const recipes = kind === '84' ? RECIPES_84 : RECIPES_59;
    const usedRecipeIdx = new Set();
    const matchCounts = {};

    // Filter out built-in old-house structural fixtures (외벽, 문 사각지대, 주방 수납장)
    const movable = srcPlan.items.filter(it => {
      if (it.category === 'structure') return false;
      const n = it.name || '';
      if (n.includes('외벽') || n.includes('문 사각지대') || n.includes('주방 수납장')) return false;
      if (it.category === 'discard') return false; // 버려도 될 것은 이사 시 제외 (원하면 목록에서 추가 가능)
      return true;
    });

    targetPlan.items = [];

    // Extra staging area on right side of floor plan for any custom/unmatched items
    let extraX = (targetPlan.imgWidth / targetPlan.pxPerCm) + 70;
    let extraY = 80;
    let extraRowH = 0;

    movable.forEach(src => {
      const copy = deepClone(src);
      copy.id = uid('it');
      copy.locked = false;

      const n = copy.name || '';
      let matched = null;

      for (let i = 0; i < recipes.length; i++) {
        if (usedRecipeIdx.has(i)) continue;
        const r = recipes[i];
        if (!r.match.some(m => n.includes(m))) continue;
        if (r.owner && copy.owner !== r.owner) continue;
        if (r.minW && Math.max(copy.w, copy.d) < r.minW) continue;
        if (r.idx !== undefined) {
          const key = r.match[0];
          const curIdx = matchCounts[key] || 0;
          if (curIdx !== r.idx) continue;
          matchCounts[key] = curIdx + 1;
        }
        matched = r;
        usedRecipeIdx.add(i);
        break;
      }

      if (matched) {
        copy.x = matched.x;
        copy.y = matched.y;
        copy.rot = matched.rot;
      } else {
        // Place any remaining custom items neatly on the right balcony/staging strip
        const aabb = getItemAABB(copy);
        if (extraX > (targetPlan.imgWidth / targetPlan.pxPerCm) + 460) {
          extraX = (targetPlan.imgWidth / targetPlan.pxPerCm) + 70;
          extraY += extraRowH + 22;
          extraRowH = 0;
        }
        copy.x = Math.round(extraX + aabb.w / 2);
        copy.y = Math.round(extraY + aabb.h / 2);
        extraX += aabb.w + 18;
        extraRowH = Math.max(extraRowH, aabb.h);
      }

      targetPlan.items.push(copy);
    });

    return targetPlan.items.length;
  }

  // ==================== VIEWPORT / ZOOM ====================
  function updateViewportTransform() {
    vpGroup.setAttribute('transform', `translate(${view.tx}, ${view.ty}) scale(${view.scale})`);
    zoomLabelEl.textContent = `${Math.round(view.scale * 100)}%`;
  }

  function fitToScreen() {
    const plan = activePlan();
    if (!plan) return;
    const rect = canvasArea.getBoundingClientRect();
    if (rect.width < 50 || rect.height < 50) return;
    const isMobile = window.innerWidth <= 900;
    const pad = isMobile ? 6 : 24;
    // On mobile, zoom tightly to the actual apartment content (ignoring blank outer image margins!)
    let contentMinX = 0, contentMinY = 0, contentMaxX = plan.imgWidth, contentMaxY = plan.imgHeight;
    if (isMobile && plan.items && plan.items.length > 0) {
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      plan.items.forEach(it => {
        const b = getItemAABB(it);
        minX = Math.min(minX, b.minX * plan.pxPerCm);
        minY = Math.min(minY, b.minY * plan.pxPerCm);
        maxX = Math.max(maxX, b.maxX * plan.pxPerCm);
        maxY = Math.max(maxY, b.maxY * plan.pxPerCm);
      });
      if (isFinite(minX) && (maxX - minX) > 100 && (maxY - minY) > 100) {
        const margin = 45;
        contentMinX = Math.max(0, minX - margin);
        contentMinY = Math.max(0, minY - margin);
        contentMaxX = Math.min(plan.imgWidth, maxX + margin);
        contentMaxY = Math.min(plan.imgHeight, maxY + margin);
      }
    }
    const contentW = Math.max(100, contentMaxX - contentMinX);
    const contentH = Math.max(100, contentMaxY - contentMinY);
    const sx = (rect.width - pad * 2) / contentW;
    const sy = (rect.height - pad * 2) / contentH;
    view.scale = Math.max(0.1, Math.min(3.0, Math.min(sx, sy)));
    view.tx = (rect.width - contentW * view.scale) / 2 - contentMinX * view.scale;
    view.ty = (rect.height - contentH * view.scale) / 2 - contentMinY * view.scale;
    updateViewportTransform();
  }

  function zoomBy(factor, cx, cy) {
    const rect = svg.getBoundingClientRect();
    const px = cx !== undefined ? cx - rect.left : rect.width / 2;
    const py = cy !== undefined ? cy - rect.top : rect.height / 2;
    const newScale = Math.max(0.2, Math.min(5, view.scale * factor));
    const ratio = newScale / view.scale;
    view.tx = px - (px - view.tx) * ratio;
    view.ty = py - (py - view.ty) * ratio;
    view.scale = newScale;
    updateViewportTransform();
  }

  // ==================== MODE MANAGEMENT ====================
  function setMode(mode) {
    const curPlan = activePlan();
    if (curPlan && curPlan.needsCalibration && mode !== 'calibrate' && mode !== 'pan') {
      mode = 'calibrate';
      showToast('📐 새 평면도는 먼저 축척 보정을 완료해야 합니다! (도면 치수선 두 지점 클릭)');
    }
    view.mode = mode;
    calPoints = [];
    rulerDraft = null;
    wireStart = null;
    layerOverlay.innerHTML = '';

    svg.classList.remove('mode-pan', 'mode-ruler', 'mode-calibrate');
    ['tool-select', 'tool-pan', 'tool-ruler', 'tool-wire', 'tool-calibrate'].forEach(id => {
      document.getElementById(id).classList.remove('active');
    });

    if (mode === 'select') {
      document.getElementById('tool-select').classList.add('active');
      modeBannerEl.classList.remove('visible');
    } else if (mode === 'pan') {
      document.getElementById('tool-pan').classList.add('active');
      svg.classList.add('mode-pan');
      modeBannerEl.classList.remove('visible');
    } else if (mode === 'ruler') {
      document.getElementById('tool-ruler').classList.add('active');
      svg.classList.add('mode-ruler');
      modeBannerTextEl.textContent = '📏 줄자 모드: 도면 위에서 드래그하여 실제 거리(cm)를 측정하세요.';
      modeBannerEl.classList.add('visible');
    } else if (mode === 'wire') {
      document.getElementById('tool-wire').classList.add('active');
      svg.classList.add('mode-ruler');
      modeBannerTextEl.textContent = '🔌 연결선 모드 (1/2): 시작점(콘센트·멀티탭·랜선·가구)을 클릭하세요.';
      modeBannerEl.classList.add('visible');
    } else if (mode === 'calibrate') {
      document.getElementById('tool-calibrate').classList.add('active');
      svg.classList.add('mode-calibrate');
      modeBannerTextEl.textContent = '📐 축척 보정 (1/2): 도면 치수선(예: 3600)의 시작점을 클릭하세요.';
      modeBannerEl.classList.add('visible');
    }
  }

  // ==================== RENDERING ====================
  let draggingPlanId = null;

  function renderPlanTabs() {
    planTabsEl.innerHTML = '';
    state.plans.forEach(plan => {
      const btn = document.createElement('button');
      btn.className = `plan-tab ${plan.id === state.activePlanId ? 'active' : ''}`;
      btn.textContent = plan.name;
      btn.title = '클릭하여 전환 · 더블클릭하여 이름 수정 · 드래그하여 순서 변경';
      btn.draggable = true;
      btn.ondragstart = (e) => {
        draggingPlanId = plan.id;
        btn.classList.add('dragging');
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', JSON.stringify({ kind: 'plan-tab', id: plan.id }));
      };
      btn.ondragend = () => {
        draggingPlanId = null;
        btn.classList.remove('dragging');
        planTabsEl.querySelectorAll('.drag-over').forEach(el => el.classList.remove('drag-over'));
      };
      btn.ondragover = (e) => {
        if (!draggingPlanId || draggingPlanId === plan.id) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        btn.classList.add('drag-over');
      };
      btn.ondragleave = () => btn.classList.remove('drag-over');
      btn.ondrop = (e) => {
        e.preventDefault();
        btn.classList.remove('drag-over');
        if (!draggingPlanId || draggingPlanId === plan.id) return;
        const fromIdx = state.plans.findIndex(p => p.id === draggingPlanId);
        const toIdx = state.plans.findIndex(p => p.id === plan.id);
        if (fromIdx < 0 || toIdx < 0) return;
        pushHistory();
        const [moved] = state.plans.splice(fromIdx, 1);
        state.plans.splice(toIdx, 0, moved);
        draggingPlanId = null;
        saveToLocalStorage();
        renderPlanTabs();
      };
      btn.onclick = () => {
        if (state.activePlanId !== plan.id) {
          state.activePlanId = plan.id;
          view.selectedId = null;
          view.selectedType = null;
          view.selectedIds = [];
          saveToLocalStorage();
          renderAll();
          fitToScreen();
          if (plan.needsCalibration) {
            setMode('calibrate');
            showToast('📐 이 평면도는 축척 보정이 필요합니다. 치수선 두 지점을 클릭해 주세요.');
          } else if (view.mode === 'calibrate') {
            setMode('select');
          }
        }
      };
      btn.ondblclick = (e) => {
        e.stopPropagation();
        const r = btn.getBoundingClientRect();
        openInlineRename(r.left + r.width / 2, r.top + r.height / 2, plan.name, (newName) => {
          pushHistory();
          plan.name = newName;
          saveToLocalStorage();
          renderPlanTabs();
          renderPlanSettings();
          renderInspector();
          showToast(`평면도 이름이 '${newName}'(으)로 변경되었습니다.`);
        });
      };
      planTabsEl.appendChild(btn);
    });
    const subDel = document.getElementById('btn-sub-del-plan');
    if (subDel) subDel.disabled = state.plans.length <= 1;
  }

  function duplicateActivePlan() {
    const cur = activePlan();
    if (!cur) return;
    pushHistory();
    const copy = deepClone(cur);
    copy.id = uid('plan');
    copy.name = `${cur.name} (복사본)`;
    // Refresh item/utility/wire IDs cleanly while preserving wire references
    const idMap = {};
    (copy.items || []).forEach(it => { const nid = uid('it'); idMap[it.id] = nid; it.id = nid; });
    (copy.utilities || []).forEach(u => { const nid = uid('ut'); idMap[u.id] = nid; u.id = nid; });
    (copy.wires || []).forEach(w => {
      w.id = uid('w');
      if (w.from && idMap[w.from.id]) w.from.id = idMap[w.from.id];
      if (w.to && idMap[w.to.id]) w.to.id = idMap[w.to.id];
    });
    const idx = state.plans.findIndex(p => p.id === cur.id);
    state.plans.splice(idx + 1, 0, copy);
    state.activePlanId = copy.id;
    view.selectedId = null;
    view.selectedType = null;
    view.selectedIds = [];
    saveToLocalStorage();
    renderAll();
    fitToScreen();
    showToast(`'${copy.name}' 탭이 복제되었습니다!`);
  }

  function renderFloorplan() {
    const plan = activePlan();
    layerFloorplan.innerHTML = '';
    if (!plan) return;

    // White backdrop under floor plan
    layerFloorplan.appendChild(svgEl('rect', {
      x: 0, y: 0, width: plan.imgWidth, height: plan.imgHeight,
      fill: '#ffffff', stroke: '#cbd5e1', 'stroke-width': 1.5, rx: 4
    }));

    const sx = plan.flipX ? -1 : 1;
    const sy = plan.flipY ? -1 : 1;
    const tx = plan.flipX ? plan.imgWidth : 0;
    const ty = plan.flipY ? plan.imgHeight : 0;

    const img = svgEl('image', {
      href: plan.imageData,
      x: 0, y: 0,
      width: plan.imgWidth,
      height: plan.imgHeight,
      opacity: plan.opacity ?? 0.95,
      transform: `translate(${tx}, ${ty}) scale(${sx}, ${sy})`,
      style: 'pointer-events:none;'
    });
    layerFloorplan.appendChild(img);
  }

  function renderGrid() {
    const plan = activePlan();
    layerGrid.innerHTML = '';
    if (!state.settings.showGrid || !plan) return;

    const step10 = 10 * plan.pxPerCm;
    const step50 = 50 * plan.pxPerCm;
    const step100 = 100 * plan.pxPerCm;

    // Draw subtle grid over floorplan + margin
    const margin = 200;
    const minX = -margin, maxX = plan.imgWidth + margin;
    const minY = -margin, maxY = plan.imgHeight + margin;

    let dMinor = '';
    let dMajor = '';

    for (let x = Math.floor(minX / step50) * step50; x <= maxX; x += step50) {
      const is100 = Math.abs(Math.round(x / step50)) % 2 === 0;
      if (is100) dMajor += `M ${x} ${minY} L ${x} ${maxY} `;
      else dMinor += `M ${x} ${minY} L ${x} ${maxY} `;
    }
    for (let y = Math.floor(minY / step50) * step50; y <= maxY; y += step50) {
      const is100 = Math.abs(Math.round(y / step50)) % 2 === 0;
      if (is100) dMajor += `M ${minX} ${y} L ${maxX} ${y} `;
      else dMinor += `M ${minX} ${y} L ${maxX} ${y} `;
    }

    if (dMinor) {
      layerGrid.appendChild(svgEl('path', {
        d: dMinor, stroke: 'rgba(15, 23, 42, 0.06)', 'stroke-width': 0.8, fill: 'none', style: 'pointer-events:none;'
      }));
    }
    if (dMajor) {
      layerGrid.appendChild(svgEl('path', {
        d: dMajor, stroke: 'rgba(37, 99, 235, 0.13)', 'stroke-width': 1, fill: 'none', style: 'pointer-events:none;'
      }));
    }
  }

  function getFrontSide(item) {
    if (item && (item.frontSide === '+y' || item.frontSide === '-y' || item.frontSide === '+x' || item.frontSide === '-x')) {
      return item.frontSide;
    }
    const n = (item && item.name) || '';
    if (n.includes('에어컨')) return '+x';
    if (/옷장|서랍장|장식장|신발장|창고|주방|책장|전신거울|거실장|TV장/i.test(n) && item && item.d > item.w * 1.15) {
      return '+x';
    }
    return '+y';
  }

  function localFaceToScreenDir(face, rot = 0) {
    const vecs = { '+x': [1, 0], '-x': [-1, 0], '+y': [0, 1], '-y': [0, -1] };
    const [lx, ly] = vecs[face] || [0, 1];
    const rad = ((rot || 0) * Math.PI) / 180;
    const sx = lx * Math.cos(rad) - ly * Math.sin(rad);
    const sy = lx * Math.sin(rad) + ly * Math.cos(rad);
    if (Math.abs(sx) >= Math.abs(sy)) return sx >= 0 ? 'right' : 'left';
    return sy >= 0 ? 'down' : 'up';
  }

  function screenDirToLocalFace(dir, rot = 0) {
    const vecs = { right: [1, 0], left: [-1, 0], down: [0, 1], up: [0, -1] };
    const [sx, sy] = vecs[dir] || [0, 1];
    const rad = -((rot || 0) * Math.PI) / 180;
    const lx = sx * Math.cos(rad) - sy * Math.sin(rad);
    const ly = sx * Math.sin(rad) + sy * Math.cos(rad);
    if (Math.abs(lx) >= Math.abs(ly)) return lx >= 0 ? '+x' : '-x';
    return ly >= 0 ? '+y' : '-y';
  }

  function createFrontFaceGroup(wrap, wPx, hPx, face) {
    // Returns { g, fW, fD } where +y in `g` is always the chosen front edge!
    const angle = face === '+y' ? 0 : face === '-x' ? 90 : face === '-y' ? 180 : 270;
    const swapped = (face === '+x' || face === '-x');
    const g = svgEl('g', angle ? { transform: `rotate(${angle})` } : {});
    wrap.appendChild(g);
    return { g, fW: swapped ? hPx : wPx, fD: swapped ? wPx : hPx };
  }

  function drawInteriorTopView(shapeG, item, wPx, hPx, isSelected, isOverlapping) {
    const n = item.name || '';
    const fSide = getFrontSide(item);
    const strokeCol = isOverlapping ? '#dc2626' : (isSelected ? '#2563eb' : 'rgba(15,23,42,0.38)');
    const strokeW = isSelected ? 2.2 : (isOverlapping ? 2.0 : 0.9);
    const wrap = svgEl('g', { filter: 'url(#interior-shadow)' });

    if (n.includes('침대') || n.includes('매트리스')) {
      // Wooden frame + crisp sheet + headboard + 2 pillows + folded linen duvet
      wrap.appendChild(svgEl('rect', { x: -wPx / 2, y: -hPx / 2, width: wPx, height: hPx, rx: 4, fill: '#9C7853', stroke: strokeCol, 'stroke-width': strokeW }));
      const pad = Math.min(4, Math.min(wPx, hPx) * 0.04);
      wrap.appendChild(svgEl('rect', { x: -wPx / 2 + pad, y: -hPx / 2 + pad, width: wPx - pad * 2, height: hPx - pad * 2, rx: 3, fill: '#F8F6F0' }));
      if (wPx >= hPx) {
        const hb = Math.max(4, wPx * 0.06);
        wrap.appendChild(svgEl('rect', { x: -wPx / 2, y: -hPx / 2, width: hb, height: hPx, rx: 2, fill: '#6F4E37' }));
        // 2 pillows on left side
        const pw = wPx * 0.16, ph = hPx * 0.36;
        wrap.appendChild(svgEl('rect', { x: -wPx / 2 + hb + 3, y: -hPx / 2 + hPx * 0.1, width: pw, height: ph, rx: 4, fill: '#FFFFFF', stroke: '#CBD5E1', 'stroke-width': 0.8 }));
        wrap.appendChild(svgEl('rect', { x: -wPx / 2 + hb + 3, y:  hPx * 0.04, width: pw, height: ph, rx: 4, fill: '#FFFFFF', stroke: '#CBD5E1', 'stroke-width': 0.8 }));
        // Duvet covering right 64%
        const dvX = -wPx / 2 + wPx * 0.32;
        wrap.appendChild(svgEl('rect', { x: dvX, y: -hPx / 2 + pad, width: wPx * 0.68 - pad, height: hPx - pad * 2, rx: 3, fill: 'url(#grad-bed-duvet)', stroke: '#C8BDA6', 'stroke-width': 0.8 }));
        wrap.appendChild(svgEl('line', { x1: dvX + wPx * 0.08, y1: -hPx / 2 + pad, x2: dvX + wPx * 0.08, y2: hPx / 2 - pad, stroke: '#BFB399', 'stroke-width': 1 }));
      } else {
        const hb = Math.max(4, hPx * 0.06);
        wrap.appendChild(svgEl('rect', { x: -wPx / 2, y: -hPx / 2, width: wPx, height: hb, rx: 2, fill: '#6F4E37' }));
        const pw = wPx * 0.36, ph = hPx * 0.16;
        wrap.appendChild(svgEl('rect', { x: -wPx / 2 + wPx * 0.1, y: -hPx / 2 + hb + 3, width: pw, height: ph, rx: 4, fill: '#FFFFFF', stroke: '#CBD5E1', 'stroke-width': 0.8 }));
        wrap.appendChild(svgEl('rect', { x:  wPx * 0.04, y: -hPx / 2 + hb + 3, width: pw, height: ph, rx: 4, fill: '#FFFFFF', stroke: '#CBD5E1', 'stroke-width': 0.8 }));
        const dvY = -hPx / 2 + hPx * 0.32;
        wrap.appendChild(svgEl('rect', { x: -wPx / 2 + pad, y: dvY, width: wPx - pad * 2, height: hPx * 0.68 - pad, rx: 3, fill: 'url(#grad-bed-duvet)', stroke: '#C8BDA6', 'stroke-width': 0.8 }));
        wrap.appendChild(svgEl('line', { x1: -wPx / 2 + pad, y1: dvY + hPx * 0.08, x2: wPx / 2 - pad, y2: dvY + hPx * 0.08, stroke: '#BFB399', 'stroke-width': 1 }));
      }
    } else if (n.includes('리클라이너')) {
      // Zero-gravity folding black mesh recliner chair (headrest pillow + mesh lounger + armrests + footrest)
      const longX = wPx >= hPx;
      wrap.appendChild(svgEl('rect', { x: -wPx / 2, y: -hPx / 2, width: wPx, height: hPx, rx: 6, fill: '#1F2937', stroke: '#0F172A', 'stroke-width': Math.max(1.4, strokeW) }));
      const pad = 3;
      wrap.appendChild(svgEl('rect', { x: -wPx / 2 + pad, y: -hPx / 2 + pad, width: Math.max(4, wPx - pad * 2), height: Math.max(4, hPx - pad * 2), rx: 4, fill: '#374151', stroke: '#4B5563', 'stroke-width': 0.8 }));
      if (longX) {
        wrap.appendChild(svgEl('rect', { x: -wPx / 2 + 6, y: -hPx * 0.34, width: Math.max(8, wPx * 0.14), height: hPx * 0.68, rx: 3, fill: '#111827', stroke: '#6B7280', 'stroke-width': 0.7 }));
        wrap.appendChild(svgEl('line', { x1: wPx * 0.18, y1: -hPx / 2 + pad, x2: wPx * 0.18, y2: hPx / 2 - pad, stroke: '#111827', 'stroke-width': 1.2 }));
        wrap.appendChild(svgEl('rect', { x: -wPx * 0.24, y: -hPx / 2, width: wPx * 0.44, height: Math.max(3, hPx * 0.10), rx: 1.5, fill: '#0F172A' }));
        wrap.appendChild(svgEl('rect', { x: -wPx * 0.24, y:  hPx / 2 - Math.max(3, hPx * 0.10), width: wPx * 0.44, height: Math.max(3, hPx * 0.10), rx: 1.5, fill: '#0F172A' }));
      } else {
        wrap.appendChild(svgEl('rect', { x: -wPx * 0.34, y: -hPx / 2 + 6, width: wPx * 0.68, height: Math.max(8, hPx * 0.14), rx: 3, fill: '#111827', stroke: '#6B7280', 'stroke-width': 0.7 }));
        wrap.appendChild(svgEl('line', { x1: -wPx / 2 + pad, y1: hPx * 0.18, x2: wPx / 2 - pad, y2: hPx * 0.18, stroke: '#111827', 'stroke-width': 1.2 }));
        wrap.appendChild(svgEl('rect', { x: -wPx / 2, y: -hPx * 0.24, width: Math.max(3, wPx * 0.10), height: hPx * 0.44, rx: 1.5, fill: '#0F172A' }));
        wrap.appendChild(svgEl('rect', { x:  wPx / 2 - Math.max(3, wPx * 0.10), y: -hPx * 0.24, width: Math.max(3, wPx * 0.10), height: hPx * 0.44, rx: 1.5, fill: '#0F172A' }));
      }
    } else if (n.includes('소파')) {
      // Fabric sofa with backrest, armrests, seat cushion seams & throw pillows
      wrap.appendChild(svgEl('rect', { x: -wPx / 2, y: -hPx / 2, width: wPx, height: hPx, rx: 5, fill: 'url(#pat-fabric)', stroke: strokeCol, 'stroke-width': strokeW }));
      if (wPx >= hPx) {
        const back = hPx * 0.26, arm = Math.min(wPx * 0.12, 12);
        wrap.appendChild(svgEl('rect', { x: -wPx / 2, y: -hPx / 2, width: wPx, height: back, rx: 4, fill: '#B8ADA1', stroke: '#9E9285', 'stroke-width': 0.7 }));
        wrap.appendChild(svgEl('rect', { x: -wPx / 2, y: -hPx / 2, width: arm, height: hPx, rx: 4, fill: '#C2B8AC', stroke: '#9E9285', 'stroke-width': 0.7 }));
        wrap.appendChild(svgEl('rect', { x: wPx / 2 - arm, y: -hPx / 2, width: arm, height: hPx, rx: 4, fill: '#C2B8AC', stroke: '#9E9285', 'stroke-width': 0.7 }));
        // Cushion dividers
        const seats = wPx > 90 ? 3 : 2;
        for (let i = 1; i < seats; i++) {
          const sx = -wPx / 2 + arm + ((wPx - arm * 2) * i) / seats;
          wrap.appendChild(svgEl('line', { x1: sx, y1: -hPx / 2 + back, x2: sx, y2: hPx / 2, stroke: '#9E9285', 'stroke-width': 0.8 }));
        }
      } else {
        const back = wPx * 0.26, arm = Math.min(hPx * 0.12, 12);
        wrap.appendChild(svgEl('rect', { x: -wPx / 2, y: -hPx / 2, width: back, height: hPx, rx: 4, fill: '#B8ADA1', stroke: '#9E9285', 'stroke-width': 0.7 }));
        wrap.appendChild(svgEl('rect', { x: -wPx / 2, y: -hPx / 2, width: wPx, height: arm, rx: 4, fill: '#C2B8AC', stroke: '#9E9285', 'stroke-width': 0.7 }));
        wrap.appendChild(svgEl('rect', { x: -wPx / 2, y: hPx / 2 - arm, width: wPx, height: arm, rx: 4, fill: '#C2B8AC', stroke: '#9E9285', 'stroke-width': 0.7 }));
        const seats = hPx > 90 ? 3 : 2;
        for (let i = 1; i < seats; i++) {
          const sy = -hPx / 2 + arm + ((hPx - arm * 2) * i) / seats;
          wrap.appendChild(svgEl('line', { x1: -wPx / 2 + back, y1: sy, x2: wPx / 2, y2: sy, stroke: '#9E9285', 'stroke-width': 0.8 }));
        }
      }
    } else if (n.includes('주방')) {
      // Kitchen counter: sleek light stone countertop + sink + cooktop burners
      wrap.appendChild(svgEl('rect', { x: -wPx / 2, y: -hPx / 2, width: wPx, height: hPx, rx: 2, fill: '#E7E5E4', stroke: strokeCol, 'stroke-width': strokeW }));
      // Sink basin
      const sw = wPx * 0.26, sh = hPx * 0.66;
      wrap.appendChild(svgEl('rect', { x: -wPx * 0.34, y: -sh / 2, width: sw, height: sh, rx: 4, fill: '#CBD5E1', stroke: '#64748B', 'stroke-width': 0.9 }));
      wrap.appendChild(svgEl('circle', { cx: -wPx * 0.34 + sw / 2, cy: 0, r: 2.2, fill: '#475569' }));
      // Cooktop
      const cw = wPx * 0.22, ch = hPx * 0.68;
      const cx0 = wPx * 0.16;
      wrap.appendChild(svgEl('rect', { x: cx0, y: -ch / 2, width: cw, height: ch, rx: 2, fill: '#1E293B' }));
      wrap.appendChild(svgEl('circle', { cx: cx0 + cw * 0.32, cy: -ch * 0.2, r: Math.min(cw, ch) * 0.18, fill: 'none', stroke: '#94A3B8', 'stroke-width': 0.9 }));
      wrap.appendChild(svgEl('circle', { cx: cx0 + cw * 0.68, cy:  ch * 0.2, r: Math.min(cw, ch) * 0.16, fill: 'none', stroke: '#94A3B8', 'stroke-width': 0.9 }));
    } else if (n.includes('아일랜드')) {
      // Modern Kitchen Island Dining Table top view: bright quartz stone slab + waterfall edge + subtle overhang line
      wrap.appendChild(svgEl('rect', { x: -wPx / 2, y: -hPx / 2, width: wPx, height: hPx, rx: 2, fill: '#F8FAFC', stroke: '#94A3B8', 'stroke-width': Math.max(1.2, strokeW) }));
      wrap.appendChild(svgEl('rect', { x: -wPx / 2 + 2.5, y: -hPx / 2 + 2.5, width: Math.max(2, wPx - 5), height: Math.max(2, hPx - 5), rx: 1.5, fill: '#FFFFFF', stroke: '#E2E8F0', 'stroke-width': 0.9 }));
      if (wPx >= hPx) {
        wrap.appendChild(svgEl('line', { x1: -wPx / 2 + 4, y1: hPx * 0.2, x2: wPx / 2 - 4, y2: hPx * 0.2, stroke: '#CBD5E1', 'stroke-width': 0.9, 'stroke-dasharray': '4 3' }));
      } else {
        wrap.appendChild(svgEl('line', { x1: wPx * 0.2, y1: -hPx / 2 + 4, x2: wPx * 0.2, y2: hPx / 2 - 4, stroke: '#CBD5E1', 'stroke-width': 0.9, 'stroke-dasharray': '4 3' }));
      }
    } else if (n.includes('책상') || n.includes('식탁') || n.includes('코타츠') || n.includes('탁자') || n.includes('탁상') || n.includes('화장대')) {
      if (item.shape === 'circle') {
        wrap.appendChild(svgEl('ellipse', { cx: 0, cy: 0, rx: wPx / 2, ry: hPx / 2, fill: 'url(#pat-wood)', stroke: '#8B6540', 'stroke-width': strokeW }));
      } else if (n.includes('코타츠')) {
        // Kotatsu: soft quilted blanket skirt + wood top center
        wrap.appendChild(svgEl('rect', { x: -wPx / 2, y: -hPx / 2, width: wPx, height: hPx, rx: 8, fill: '#E7DFD3', stroke: '#B5A895', 'stroke-width': strokeW }));
        wrap.appendChild(svgEl('rect', { x: -wPx * 0.36, y: -hPx * 0.34, width: wPx * 0.72, height: hPx * 0.68, rx: 3, fill: 'url(#pat-wood)', stroke: '#8B6540', 'stroke-width': 0.9 }));
      } else {
        wrap.appendChild(svgEl('rect', { x: -wPx / 2, y: -hPx / 2, width: wPx, height: hPx, rx: 3, fill: 'url(#pat-wood)', stroke: '#8B6540', 'stroke-width': strokeW }));
        if (n.includes('컴퓨터 책상')) {
          // Monitor + keyboard on desk
          const mw = wPx * 0.38, mh = Math.max(3, hPx * 0.12);
          wrap.appendChild(svgEl('rect', { x: -mw / 2, y: -hPx * 0.32, width: mw, height: mh, rx: 1.5, fill: '#1E293B' }));
          wrap.appendChild(svgEl('rect', { x: -wPx * 0.16, y: hPx * 0.05, width: wPx * 0.32, height: Math.max(4, hPx * 0.18), rx: 1.5, fill: '#334155', opacity: 0.85 }));
        }
      }
    } else if (n.includes('의자')) {
      wrap.appendChild(svgEl('rect', { x: -wPx / 2, y: -hPx / 2, width: wPx, height: hPx, rx: 6, fill: '#94A3B8', stroke: strokeCol, 'stroke-width': strokeW }));
      wrap.appendChild(svgEl('rect', { x: -wPx / 2, y: -hPx / 2, width: wPx, height: Math.max(4, hPx * 0.24), rx: 3, fill: '#475569' }));
    } else if (n.includes('냉장고')) {
      wrap.appendChild(svgEl('rect', { x: -wPx / 2, y: -hPx / 2, width: wPx, height: hPx, rx: 3, fill: 'url(#grad-metal)', stroke: strokeCol, 'stroke-width': strokeW }));
      const { g: fg, fW, fD } = createFrontFaceGroup(wrap, wPx, hPx, fSide);
      const lip = Math.max(3, Math.min(6, fD * 0.1));
      fg.appendChild(svgEl('rect', { x: -fW / 2 + 1, y: fD / 2 - lip, width: fW - 2, height: lip, rx: 1, fill: '#64748B', opacity: 0.75 }));
      fg.appendChild(svgEl('line', { x1: 0, y1: fD / 2 - lip, x2: 0, y2: fD / 2, stroke: '#1E293B', 'stroke-width': 1.2 }));
      fg.appendChild(svgEl('rect', { x: -fW * 0.22, y: fD / 2 - 1.2, width: fW * 0.16, height: 2.2, rx: 1, fill: '#1E293B' }));
      fg.appendChild(svgEl('rect', { x:  fW * 0.06, y: fD / 2 - 1.2, width: fW * 0.16, height: 2.2, rx: 1, fill: '#1E293B' }));
    } else if (n.includes('세탁기') || n.includes('건조기')) {
      wrap.appendChild(svgEl('rect', { x: -wPx / 2, y: -hPx / 2, width: wPx, height: hPx, rx: 4, fill: n.includes('건조기') ? '#CBD5E1' : '#F8FAFC', stroke: strokeCol, 'stroke-width': strokeW }));
      wrap.appendChild(svgEl('circle', { cx: 0, cy: 0, r: Math.min(wPx, hPx) * 0.25, fill: '#475569', opacity: 0.28 }));
      const { g: fg, fW, fD } = createFrontFaceGroup(wrap, wPx, hPx, fSide);
      const doorW = fW * 0.62;
      const stripH = Math.max(3.5, fD * 0.11);
      fg.appendChild(svgEl('rect', { x: -fW / 2 + 2, y: fD / 2 - stripH, width: fW - 4, height: stripH, rx: 1.5, fill: '#334155' }));
      fg.appendChild(svgEl('path', {
        d: `M ${-doorW / 2} ${fD / 2} Q 0 ${fD / 2 + Math.max(4, fD * 0.12)} ${doorW / 2} ${fD / 2} Z`,
        fill: '#1E293B', stroke: '#94A3B8', 'stroke-width': 1.0
      }));
    } else if (n.includes('에어컨')) {
      wrap.appendChild(svgEl('rect', { x: -wPx / 2, y: -hPx / 2, width: wPx, height: hPx, rx: 4, fill: '#F8FAFC', stroke: strokeCol, 'stroke-width': strokeW }));
      const { g: fg, fW, fD } = createFrontFaceGroup(wrap, wPx, hPx, fSide);
      const ventH = Math.max(4, fD * 0.18);
      fg.appendChild(svgEl('rect', { x: -fW * 0.34, y: fD / 2 - ventH, width: fW * 0.68, height: ventH, rx: 1.5, fill: '#334155' }));
      fg.appendChild(svgEl('path', {
        d: `M ${-fW * 0.24} ${fD / 2 + 1.5} Q 0 ${fD / 2 + 5.5} ${fW * 0.24} ${fD / 2 + 1.5}`,
        fill: 'none', stroke: '#0284C7', 'stroke-width': 1.4, 'stroke-linecap': 'round'
      }));
    } else if (n.includes('철봉') && !n.includes('박스')) {
      // Top-down architectural steel pull-up bar / power tower frame (open floor shows through!)
      const railW = Math.max(4, wPx * 0.10);
      // Left & right steel floor rails
      wrap.appendChild(svgEl('rect', { x: -wPx / 2 + 1, y: -hPx / 2 + 1, width: railW, height: hPx - 2, rx: 2, fill: '#334155', stroke: strokeCol, 'stroke-width': 0.8 }));
      wrap.appendChild(svgEl('rect', { x:  wPx / 2 - railW - 1, y: -hPx / 2 + 1, width: railW, height: hPx - 2, rx: 2, fill: '#334155', stroke: strokeCol, 'stroke-width': 0.8 }));
      // Rear connecting crossbar
      wrap.appendChild(svgEl('rect', { x: -wPx / 2 + 2, y: -hPx / 2 + 2, width: wPx - 4, height: Math.max(3, hPx * 0.08), rx: 1.5, fill: '#475569' }));
      // Top horizontal pull-up bar + foam grip sleeves
      const barY = -hPx * 0.22;
      const barH = Math.max(4, hPx * 0.09);
      wrap.appendChild(svgEl('rect', { x: -wPx / 2, y: barY - barH / 2, width: wPx, height: barH, rx: 2, fill: '#0F172A' }));
      wrap.appendChild(svgEl('rect', { x: -wPx * 0.42, y: barY - barH * 0.65, width: wPx * 0.22, height: barH * 1.3, rx: 2, fill: '#64748B' }));
      wrap.appendChild(svgEl('rect', { x:  wPx * 0.20, y: barY - barH * 0.65, width: wPx * 0.22, height: barH * 1.3, rx: 2, fill: '#64748B' }));
    } else if (n.includes('기타')) {
      // Guitar resting on an A-frame guitar stand (top-down silhouette)
      const s = Math.min(wPx, hPx);
      // Dark metal stand legs
      wrap.appendChild(svgEl('path', {
        d: `M ${-s * 0.34} ${s * 0.34} L 0 ${-s * 0.32} L ${s * 0.34} ${s * 0.34}`,
        fill: 'none', stroke: '#334155', 'stroke-width': 2.2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round'
      }));
      // Sunburst wooden guitar body (lower + upper bout)
      wrap.appendChild(svgEl('ellipse', { cx: 0, cy: s * 0.14, rx: s * 0.30, ry: s * 0.24, fill: '#C87D32', stroke: '#6B3E15', 'stroke-width': 1.1 }));
      wrap.appendChild(svgEl('ellipse', { cx: 0, cy: -s * 0.08, rx: s * 0.21, ry: s * 0.17, fill: '#D48C40', stroke: '#6B3E15', 'stroke-width': 1.0 }));
      // Soundhole & bridge
      wrap.appendChild(svgEl('circle', { cx: 0, cy: -s * 0.02, r: Math.max(2, s * 0.08), fill: '#1E293B' }));
      wrap.appendChild(svgEl('rect', { x: -s * 0.11, y: s * 0.16, width: s * 0.22, height: Math.max(2, s * 0.05), rx: 0.8, fill: '#292524' }));
      // Neck & headstock
      wrap.appendChild(svgEl('rect', { x: -s * 0.045, y: -s * 0.44, width: s * 0.09, height: s * 0.34, rx: 1, fill: '#57371A' }));
      wrap.appendChild(svgEl('rect', { x: -s * 0.075, y: -s * 0.50, width: s * 0.15, height: s * 0.10, rx: 1.5, fill: '#3B2310' }));
    } else if (n.includes('욕조')) {
      wrap.appendChild(svgEl('rect', { x: -wPx / 2, y: -hPx / 2, width: wPx, height: hPx, rx: 4, fill: '#F8FAFC', stroke: '#94A3B8', 'stroke-width': strokeW }));
      wrap.appendChild(svgEl('rect', { x: -wPx / 2 + 5, y: -hPx / 2 + 5, width: Math.max(4, wPx - 10), height: Math.max(4, hPx - 10), rx: Math.min(wPx, hPx) * 0.28, fill: '#E0F2FE', stroke: '#94A3B8', 'stroke-width': 0.9 }));
      wrap.appendChild(svgEl('circle', { cx: wPx / 2 - 10, cy: 0, r: 2.5, fill: '#64748B' }));
    } else if (n.includes('변기')) {
      wrap.appendChild(svgEl('rect', { x: -wPx * 0.44, y: -hPx / 2, width: wPx * 0.88, height: hPx * 0.32, rx: 2, fill: '#F8FAFC', stroke: '#94A3B8', 'stroke-width': strokeW }));
      wrap.appendChild(svgEl('ellipse', { cx: 0, cy: hPx * 0.14, rx: wPx * 0.42, ry: hPx * 0.34, fill: '#FFFFFF', stroke: '#94A3B8', 'stroke-width': strokeW }));
      wrap.appendChild(svgEl('ellipse', { cx: 0, cy: hPx * 0.15, rx: wPx * 0.26, ry: hPx * 0.21, fill: '#E2E8F0' }));
    } else if (n.includes('세면대')) {
      wrap.appendChild(svgEl('rect', { x: -wPx / 2, y: -hPx / 2, width: wPx, height: hPx, rx: 4, fill: '#F8FAFC', stroke: '#94A3B8', 'stroke-width': strokeW }));
      wrap.appendChild(svgEl('ellipse', { cx: 0, cy: hPx * 0.06, rx: wPx * 0.34, ry: hPx * 0.30, fill: '#E0F2FE', stroke: '#94A3B8', 'stroke-width': 0.9 }));
      wrap.appendChild(svgEl('circle', { cx: 0, cy: -hPx * 0.32, r: 2.2, fill: '#64748B' }));
    } else if (n.includes('피아노')) {
      wrap.appendChild(svgEl('rect', { x: -wPx / 2, y: -hPx / 2, width: wPx, height: hPx, rx: 2, fill: '#1E293B', stroke: strokeCol, 'stroke-width': strokeW }));
      wrap.appendChild(svgEl('rect', { x: -wPx / 2 + 3, y: 0, width: wPx - 6, height: hPx * 0.44, rx: 1, fill: '#F8FAFC' }));
    } else if (n.includes('티비') || n.includes('모니터')) {
      wrap.appendChild(svgEl('rect', { x: -wPx / 2, y: -hPx / 2, width: wPx, height: hPx, rx: 1.5, fill: '#0F172A', stroke: strokeCol, 'stroke-width': strokeW }));
    } else if (n.includes('전신거울')) {
      wrap.appendChild(svgEl('rect', { x: -wPx / 2, y: -hPx / 2, width: wPx, height: hPx, rx: 2, fill: '#9C7853', stroke: strokeCol, 'stroke-width': strokeW }));
      const { g: fg, fW, fD } = createFrontFaceGroup(wrap, wPx, hPx, fSide);
      const glassD = Math.max(3, fD * 0.42);
      fg.appendChild(svgEl('rect', { x: -fW / 2 + 2, y: fD / 2 - glassD, width: Math.max(2, fW - 4), height: glassD - 1.5, rx: 1, fill: '#BAE6FD', stroke: '#7DD3FC', 'stroke-width': 0.8 }));
    } else if (n.includes('스탠드')) {
      const r = Math.min(wPx, hPx) / 2;
      wrap.appendChild(svgEl('circle', { cx: 0, cy: 0, r, fill: '#FEF3C7', stroke: '#D97706', 'stroke-width': Math.max(1.2, strokeW) }));
      wrap.appendChild(svgEl('circle', { cx: 0, cy: 0, r: r * 0.45, fill: '#FDE68A', stroke: '#F59E0B', 'stroke-width': 0.8 }));
      wrap.appendChild(svgEl('circle', { cx: 0, cy: 0, r: Math.max(2, r * 0.16), fill: '#FFFFFF' }));
    } else if (n.includes('공기청정기')) {
      wrap.appendChild(svgEl('rect', { x: -wPx / 2, y: -hPx / 2, width: wPx, height: hPx, rx: Math.min(wPx, hPx) * 0.25, fill: '#F8FAFC', stroke: strokeCol, 'stroke-width': strokeW }));
      wrap.appendChild(svgEl('circle', { cx: 0, cy: 0, r: Math.min(wPx, hPx) * 0.30, fill: '#334155', opacity: 0.75 }));
      const { g: fg, fD } = createFrontFaceGroup(wrap, wPx, hPx, fSide);
      fg.appendChild(svgEl('circle', { cx: 0, cy: fD / 2 - 3.5, r: 2.2, fill: '#22C55E' }));
    } else if (n.includes('제습기')) {
      wrap.appendChild(svgEl('rect', { x: -wPx / 2, y: -hPx / 2, width: wPx, height: hPx, rx: 4, fill: '#F8FAFC', stroke: strokeCol, 'stroke-width': strokeW }));
      const { g: fg, fW, fD } = createFrontFaceGroup(wrap, wPx, hPx, fSide);
      fg.appendChild(svgEl('rect', { x: -fW * 0.34, y: -fD * 0.22, width: fW * 0.68, height: fD * 0.28, rx: 1.5, fill: '#475569', opacity: 0.7 }));
      fg.appendChild(svgEl('line', { x1: -fW * 0.32, y1: fD / 2 - 2, x2: fW * 0.32, y2: fD / 2 - 2, stroke: '#38BDF8', 'stroke-width': 1.8 }));
    } else if (n.includes('프린터')) {
      wrap.appendChild(svgEl('rect', { x: -wPx / 2, y: -hPx / 2, width: wPx, height: hPx, rx: 3, fill: '#F1F5F9', stroke: strokeCol, 'stroke-width': strokeW }));
      wrap.appendChild(svgEl('rect', { x: -wPx * 0.38, y: -hPx * 0.34, width: wPx * 0.76, height: hPx * 0.56, rx: 1.5, fill: '#CBD5E1', stroke: '#64748B', 'stroke-width': 0.8 }));
      const { g: fg, fW, fD } = createFrontFaceGroup(wrap, wPx, hPx, fSide);
      fg.appendChild(svgEl('rect', { x: -fW * 0.32, y: fD / 2 - 3.5, width: fW * 0.64, height: 3, rx: 1, fill: '#1E293B' }));
    } else if (n.includes('앰프')) {
      wrap.appendChild(svgEl('rect', { x: -wPx / 2, y: -hPx / 2, width: wPx, height: hPx, rx: 3, fill: '#1F242B', stroke: '#0F172A', 'stroke-width': strokeW }));
      wrap.appendChild(svgEl('rect', { x: -wPx * 0.28, y: -2, width: wPx * 0.56, height: 4, rx: 1.5, fill: '#475569' }));
      const { g: fg, fW, fD } = createFrontFaceGroup(wrap, wPx, hPx, fSide);
      fg.appendChild(svgEl('rect', { x: -fW * 0.42, y: fD / 2 - 4, width: fW * 0.84, height: 3, rx: 0.8, fill: '#D4AF37' }));
    } else if (n.includes('분리수거')) {
      // 3-compartment recycling bin with Brown / Yellow / Cream lids
      wrap.appendChild(svgEl('rect', { x: -wPx / 2, y: -hPx / 2, width: wPx, height: hPx, rx: 4, fill: '#F5F3EC', stroke: '#94A3B8', 'stroke-width': strokeW }));
      const lidCols = ['#6D4C3D', '#EAB308', '#FAFAF7'];
      if (wPx >= hPx) {
        const bw = (wPx - 8) / 3;
        lidCols.forEach((col, i) => {
          wrap.appendChild(svgEl('rect', { x: -wPx / 2 + 2 + i * (bw + 2), y: -hPx / 2 + 2, width: bw, height: hPx - 4, rx: 2, fill: col, stroke: '#94A3B8', 'stroke-width': 0.7 }));
        });
      } else {
        const bh = (hPx - 8) / 3;
        lidCols.forEach((col, i) => {
          wrap.appendChild(svgEl('rect', { x: -wPx / 2 + 2, y: -hPx / 2 + 2 + i * (bh + 2), width: wPx - 4, height: bh, rx: 2, fill: col, stroke: '#94A3B8', 'stroke-width': 0.7 }));
        });
      }
    } else if (n.includes('빨래') || n.includes('바구니')) {
      // Woven laundry hamper top view (supports both circular & rectangular!)
      if (item.shape === 'circle') {
        const rx = wPx / 2, ry = hPx / 2;
        wrap.appendChild(svgEl('ellipse', { cx: 0, cy: 0, rx, ry, fill: '#F5F3EE', stroke: '#94A3B8', 'stroke-width': Math.max(1.2, strokeW) }));
        wrap.appendChild(svgEl('ellipse', { cx: 0, cy: 0, rx: rx * 0.8, ry: ry * 0.8, fill: '#E2E8F0', stroke: '#CBD5E1', 'stroke-width': 0.8 }));
        wrap.appendChild(svgEl('ellipse', { cx: -rx * 0.16, cy: -ry * 0.1, rx: rx * 0.36, ry: ry * 0.36, fill: '#BFDBFE', opacity: 0.9 }));
        wrap.appendChild(svgEl('ellipse', { cx: rx * 0.18, cy: ry * 0.14, rx: rx * 0.32, ry: ry * 0.3, fill: '#FED7AA', opacity: 0.85 }));
      } else {
        wrap.appendChild(svgEl('rect', { x: -wPx / 2, y: -hPx / 2, width: wPx, height: hPx, rx: Math.min(wPx, hPx) * 0.22, fill: '#F5F3EE', stroke: '#94A3B8', 'stroke-width': Math.max(1.2, strokeW) }));
        wrap.appendChild(svgEl('rect', { x: -wPx * 0.4, y: -hPx * 0.38, width: wPx * 0.8, height: hPx * 0.76, rx: Math.min(wPx, hPx) * 0.16, fill: '#E2E8F0', stroke: '#CBD5E1', 'stroke-width': 0.8 }));
        wrap.appendChild(svgEl('ellipse', { cx: -wPx * 0.12, cy: -hPx * 0.05, rx: wPx * 0.2, ry: hPx * 0.22, fill: '#BFDBFE', opacity: 0.9 }));
        wrap.appendChild(svgEl('ellipse', { cx: wPx * 0.14, cy: hPx * 0.08, rx: wPx * 0.18, ry: hPx * 0.18, fill: '#FED7AA', opacity: 0.85 }));
        wrap.appendChild(svgEl('line', { x1: -wPx / 2 + 1.5, y1: -hPx * 0.18, x2: -wPx / 2 + 1.5, y2: hPx * 0.18, stroke: '#64748B', 'stroke-width': 2.2, 'stroke-linecap': 'round' }));
        wrap.appendChild(svgEl('line', { x1: wPx / 2 - 1.5, y1: -hPx * 0.18, x2: wPx / 2 - 1.5, y2: hPx * 0.18, stroke: '#64748B', 'stroke-width': 2.2, 'stroke-linecap': 'round' }));
      }
    } else if (n.includes('무드등')) {
      // Warm glowing mood lamp top view (supports both rectangular box & circular!)
      if (item.shape === 'circle') {
        const r = Math.min(wPx, hPx) / 2;
        wrap.appendChild(svgEl('circle', { cx: 0, cy: 0, r: r * 1.12, fill: '#FEF08A', opacity: 0.38 }));
        wrap.appendChild(svgEl('circle', { cx: 0, cy: 0, r, fill: '#FEF9C3', stroke: '#D97706', 'stroke-width': Math.max(1.2, strokeW) }));
        wrap.appendChild(svgEl('circle', { cx: 0, cy: 0, r: r * 0.55, fill: '#FFFBEB', stroke: '#F59E0B', 'stroke-width': 0.8 }));
      } else {
        wrap.appendChild(svgEl('rect', { x: -wPx / 2 - 2.5, y: -hPx / 2 - 2.5, width: wPx + 5, height: hPx + 5, rx: 5, fill: '#FEF08A', opacity: 0.38 }));
        wrap.appendChild(svgEl('rect', { x: -wPx / 2, y: -hPx / 2, width: wPx, height: hPx, rx: 3, fill: '#FEF9C3', stroke: '#B88B58', 'stroke-width': Math.max(1.4, strokeW) }));
        wrap.appendChild(svgEl('rect', { x: -wPx * 0.38, y: -hPx * 0.34, width: wPx * 0.76, height: hPx * 0.68, rx: 2, fill: '#FFFBEB', stroke: '#F59E0B', 'stroke-width': 0.8 }));
      }
    } else if (n.includes('로봇')) {
      wrap.appendChild(svgEl('ellipse', { cx: 0, cy: 0, rx: wPx / 2, ry: hPx / 2, fill: '#F8FAFC', stroke: '#475569', 'stroke-width': 1.3 }));
      wrap.appendChild(svgEl('circle', { cx: 0, cy: 0, r: Math.min(wPx, hPx) * 0.2, fill: '#334155' }));
    } else if (n.includes('거실장') || /tv장/i.test(n)) {
      // Sleek minimalist matte-white TV console with 3 sections & warm-gold knobs on fSide
      wrap.appendChild(svgEl('rect', { x: -wPx / 2, y: -hPx / 2, width: wPx, height: hPx, rx: 3, fill: '#FAFAF8', stroke: '#CBD5E1', 'stroke-width': Math.max(1.1, strokeW) }));
      const { g: fg, fW, fD } = createFrontFaceGroup(wrap, wPx, hPx, fSide);
      fg.appendChild(svgEl('line', { x1: -fW / 2 + 2, y1: fD / 2 - 2, x2: fW / 2 - 2, y2: fD / 2 - 2, stroke: '#94A3B8', 'stroke-width': 1.2 }));
      fg.appendChild(svgEl('line', { x1: -fW / 6, y1: fD / 2 - 5, x2: -fW / 6, y2: fD / 2, stroke: '#CBD5E1', 'stroke-width': 0.9 }));
      fg.appendChild(svgEl('line', { x1:  fW / 6, y1: fD / 2 - 5, x2:  fW / 6, y2: fD / 2, stroke: '#CBD5E1', 'stroke-width': 0.9 }));
      [-fW / 3, 0, fW / 3].forEach(kx => {
        fg.appendChild(svgEl('circle', { cx: kx, cy: fD / 2 - 0.5, r: 1.6, fill: '#C8A27A' }));
      });
    } else if (n.includes('장식장')) {
      // Illuminated Glass Display Cabinet (dark charcoal frame + warm LED glass front on fSide!)
      wrap.appendChild(svgEl('rect', { x: -wPx / 2, y: -hPx / 2, width: wPx, height: hPx, rx: 2.5, fill: '#262B33', stroke: '#0F172A', 'stroke-width': strokeW }));
      wrap.appendChild(svgEl('rect', { x: -wPx / 2 + 2.5, y: -hPx / 2 + 2.5, width: Math.max(2, wPx - 5), height: Math.max(2, hPx - 5), rx: 1.5, fill: '#5A4628', opacity: 0.85 }));
      const { g: fg, fW, fD } = createFrontFaceGroup(wrap, wPx, hPx, fSide);
      fg.appendChild(svgEl('rect', { x: -fW / 2 + 2, y: fD / 2 - 4, width: Math.max(2, fW - 4), height: 3.5, rx: 1, fill: '#FDE68A', opacity: 0.92 }));
      fg.appendChild(svgEl('line', { x1: -fW / 2 + 2, y1: fD / 2 - 0.8, x2: fW / 2 - 2, y2: fD / 2 - 0.8, stroke: '#BAE6FD', 'stroke-width': 1.4 }));
      fg.appendChild(svgEl('line', { x1: 0, y1: -fD / 2 + 2, x2: 0, y2: fD / 2 - 1, stroke: '#1E293B', 'stroke-width': 1.1 }));
    } else if (n.includes('옷장') || n.includes('서랍장') || n.includes('신발장') || n.includes('창고') || n.includes('책장')) {
      const cabFill = n.includes('창고') ? '#E9ECEF' : '#F4F3EF';
      wrap.appendChild(svgEl('rect', { x: -wPx / 2, y: -hPx / 2, width: wPx, height: hPx, rx: 2.5, fill: cabFill, stroke: '#8C7B6B', 'stroke-width': strokeW }));
      if (wPx >= hPx) {
        const doors = Math.max(2, Math.min(5, Math.round(wPx / 32)));
        for (let i = 1; i < doors; i++) {
          const dx = -wPx / 2 + (wPx * i) / doors;
          wrap.appendChild(svgEl('line', { x1: dx, y1: -hPx / 2 + 1, x2: dx, y2: hPx / 2 - 1, stroke: '#B5A695', 'stroke-width': 0.8 }));
        }
      } else {
        const doors = Math.max(2, Math.min(5, Math.round(hPx / 32)));
        for (let i = 1; i < doors; i++) {
          const dy = -hPx / 2 + (hPx * i) / doors;
          wrap.appendChild(svgEl('line', { x1: -wPx / 2 + 1, y1: dy, x2: wPx / 2 - 1, y2: dy, stroke: '#B5A695', 'stroke-width': 0.8 }));
        }
      }
      // Clear front opening edge & subtle handle ticks along chosen frontSide (matches 3D!)
      const { g: fg, fW, fD } = createFrontFaceGroup(wrap, wPx, hPx, fSide);
      fg.appendChild(svgEl('line', { x1: -fW / 2 + 2, y1: fD / 2 - 1.5, x2: fW / 2 - 2, y2: fD / 2 - 1.5, stroke: '#64748B', 'stroke-width': 1.8 }));
      fg.appendChild(svgEl('rect', { x: -Math.min(10, fW * 0.14), y: fD / 2 - 0.5, width: Math.min(20, fW * 0.28), height: 2.4, rx: 1, fill: '#475569' }));
    } else if (item.shape === 'circle') {
      wrap.appendChild(svgEl('ellipse', { cx: 0, cy: 0, rx: wPx / 2, ry: hPx / 2, fill: '#E2E8F0', stroke: strokeCol, 'stroke-width': strokeW }));
    } else {
      const cat = window.CATEGORIES[item.category] || window.CATEGORIES.owned;
      wrap.appendChild(svgEl('rect', { x: -wPx / 2, y: -hPx / 2, width: wPx, height: hPx, rx: 3, fill: cat.bg, stroke: strokeCol, 'stroke-width': strokeW }));
    }

    if (isOverlapping) {
      wrap.appendChild(svgEl('rect', { x: -wPx / 2, y: -hPx / 2, width: wPx, height: hPx, rx: 3, fill: 'url(#overlap-hatch)', style: 'pointer-events:none;' }));
    }
    shapeG.appendChild(wrap);
  }

  function renderItems() {
    const plan = activePlan();
    layerItems.innerHTML = '';
    if (!plan) return;

    // Precompute overlaps
    const overlapSet = new Set();
    if (state.settings.checkOverlap) {
      for (let i = 0; i < plan.items.length; i++) {
        for (let j = i + 1; j < plan.items.length; j++) {
          if (itemsOverlap(plan.items[i], plan.items[j])) {
            overlapSet.add(plan.items[i].id);
            overlapSet.add(plan.items[j].id);
          }
        }
      }
    }

    plan.items.forEach(item => {
      const cat = window.CATEGORIES[item.category] || window.CATEGORIES.owned;
      const isSelected = view.selectedType === 'item' && (view.selectedId === item.id || (view.selectedIds && view.selectedIds.includes(item.id)));
      const isSingleSelected = isSelected && (!view.selectedIds || view.selectedIds.length <= 1);
      const isOverlapping = overlapSet.has(item.id);

      const cx = item.x * plan.pxPerCm;
      const cy = item.y * plan.pxPerCm;
      const wPx = item.w * plan.pxPerCm;
      const hPx = item.d * plan.pxPerCm;
      const rot = item.rot || 0;
      const opacity = item.opacity !== undefined ? item.opacity : 0.88;

      const g = svgEl('g', {
        'data-id': item.id,
        'data-kind': 'item',
        transform: `translate(${cx}, ${cy})`,
        style: `cursor:${item.locked ? 'not-allowed' : 'move'};`
      });

      // Rotated geometry group
      const shapeG = svgEl('g', { transform: `rotate(${rot})` });

      // Effective shape & visual style when folded (세움) or in Interior Top-View mode
      const isFolded = !!item.folded;
      const effShape = isFolded ? 'rect' : item.shape;
      const isSpace = item.category === 'space';
      const useInterior = !!state.settings.interiorView && !isFolded && item.category !== 'structure' && !isSpace;

      if (isSpace) {
        // Empty reservation zone (dashed translucent mint area, never blocks floor or warns overlap)
        shapeG.appendChild(svgEl('rect', {
          x: -wPx / 2, y: -hPx / 2, width: wPx, height: hPx, rx: 6,
          fill: '#14B8A6', 'fill-opacity': 0.14,
          stroke: isSelected ? '#2563eb' : '#0D9488',
          'stroke-width': isSelected ? 2.4 : 1.8,
          'stroke-dasharray': '7 5',
        }));
      } else if (useInterior) {
        drawInteriorTopView(shapeG, item, wPx, hPx, isSelected, isOverlapping);
      } else if (effShape === 'arc') {
        // 90-degree quarter-circle door swing sector (hinge at top-right corner, sweeping down-left)
        const dPath = `M ${wPx / 2} ${-hPx / 2} L ${wPx / 2} ${hPx / 2} A ${wPx} ${hPx} 0 0 1 ${-wPx / 2} ${-hPx / 2} Z`;
        shapeG.appendChild(svgEl('path', {
          d: dPath,
          fill: cat.color, 'fill-opacity': isFolded ? 0.45 : Math.min(opacity, 0.72),
          stroke: isOverlapping ? '#dc2626' : (isSelected ? '#2563eb' : '#0f172a'),
          'stroke-width': isSelected ? 2.4 : (isOverlapping ? 2.2 : 1.4),
        }));
        // Door leaf line along right edge
        shapeG.appendChild(svgEl('line', {
          x1: wPx / 2, y1: -hPx / 2, x2: wPx / 2, y2: hPx / 2,
          stroke: '#ffffff', 'stroke-width': 2.2, 'stroke-opacity': 0.85, style: 'pointer-events:none;'
        }));
        if (isOverlapping) {
          shapeG.appendChild(svgEl('path', {
            d: dPath, fill: 'url(#overlap-hatch)', style: 'pointer-events:none;'
          }));
        }
      } else if (effShape === 'circle') {
        shapeG.appendChild(svgEl('ellipse', {
          cx: 0, cy: 0, rx: wPx / 2, ry: hPx / 2,
          fill: cat.color, 'fill-opacity': opacity,
          stroke: isOverlapping ? '#dc2626' : (isSelected ? '#1d4ed8' : cat.border),
          'stroke-width': isSelected ? 2.5 : (isOverlapping ? 2.2 : 1.3),
        }));
        if (isOverlapping) {
          shapeG.appendChild(svgEl('ellipse', {
            cx: 0, cy: 0, rx: wPx / 2, ry: hPx / 2,
            fill: 'url(#overlap-hatch)', style: 'pointer-events:none;'
          }));
        }
      } else {
        shapeG.appendChild(svgEl('rect', {
          x: -wPx / 2, y: -hPx / 2, width: wPx, height: hPx, rx: 2.5,
          fill: cat.color, 'fill-opacity': isFolded ? Math.min(opacity, 0.72) : opacity,
          stroke: isOverlapping ? '#dc2626' : (isSelected ? '#1d4ed8' : (isFolded ? '#0f172a' : cat.border)),
          'stroke-width': isSelected ? 2.5 : (isOverlapping ? 2.2 : (isFolded ? 1.8 : 1.3)),
          'stroke-dasharray': isFolded ? '4 2.5' : 'none',
        }));
        // Subtle front/head indicator strip on top edge
        if (!isFolded) {
          shapeG.appendChild(svgEl('rect', {
            x: -wPx / 2 + 1.5, y: -hPx / 2 + 1.5,
            width: Math.max(0, wPx - 3), height: Math.min(4, hPx * 0.14),
            fill: 'rgba(255,255,255,0.35)', rx: 1, style: 'pointer-events:none;'
          }));
        }
        if (isOverlapping) {
          shapeG.appendChild(svgEl('rect', {
            x: -wPx / 2, y: -hPx / 2, width: wPx, height: hPx, rx: 2.5,
            fill: 'url(#overlap-hatch)', style: 'pointer-events:none;'
          }));
        }
      }

      // Selection highlight & rotate/resize handles (handles only for single select)
      if (isSelected) {
        shapeG.appendChild(svgEl('rect', {
          x: -wPx / 2 - 3, y: -hPx / 2 - 3, width: wPx + 6, height: hPx + 6,
          fill: 'none', stroke: '#2563eb', 'stroke-width': 1.5, 'stroke-dasharray': '4 3',
          rx: 4, style: 'pointer-events:none;'
        }));
        if (isSingleSelected && !item.locked) {
          shapeG.appendChild(svgEl('line', {
            x1: 0, y1: -hPx / 2 - 3, x2: 0, y2: -hPx / 2 - 18,
            stroke: '#2563eb', 'stroke-width': 1.5, style: 'pointer-events:none;'
          }));
          const rotHandle = svgEl('circle', {
            cx: 0, cy: -hPx / 2 - 20, r: 5.5,
            fill: '#ffffff', stroke: '#2563eb', 'stroke-width': 2,
            'data-handle': 'rotate', 'data-id': item.id,
            style: 'cursor:grab;'
          });
          shapeG.appendChild(rotHandle);

          // Drag-to-resize handles for any unlocked, unfolded, size-unlocked item
          if (!isFolded && !item.sizeLocked) {
            const handles = [
              { dir: 'nw', x: -wPx / 2, y: -hPx / 2, cur: 'nwse-resize' },
              { dir: 'ne', x:  wPx / 2, y: -hPx / 2, cur: 'nesw-resize' },
              { dir: 'sw', x: -wPx / 2, y:  hPx / 2, cur: 'nesw-resize' },
              { dir: 'se', x:  wPx / 2, y:  hPx / 2, cur: 'nwse-resize' },
              { dir: 'e',  x:  wPx / 2, y: 0,        cur: 'ew-resize' },
              { dir: 'w',  x: -wPx / 2, y: 0,        cur: 'ew-resize' },
              { dir: 's',  x: 0,        y:  hPx / 2, cur: 'ns-resize' },
              { dir: 'n',  x: 0,        y: -hPx / 2, cur: 'ns-resize' },
            ];
            handles.forEach(hd => {
              shapeG.appendChild(svgEl('rect', {
                x: hd.x - 4, y: hd.y - 4, width: 8, height: 8, rx: 1.5,
                fill: '#ffffff', stroke: '#2563eb', 'stroke-width': 1.8,
                'data-handle': 'resize', 'data-dir': hd.dir, 'data-id': item.id,
                style: `cursor:${hd.cur};`
              }));
            });
          }
        }
      }

      g.appendChild(shapeG);

      // Smart label: remove 📦 emoji, auto-fit font size cleanly to box dimensions (horizontal or vertical)
      const aabb = getItemAABB(item);
      const boxW = aabb.w * plan.pxPerCm;
      const boxH = aabb.h * plan.pxPerCm;
      const isTallSkinny = boxH > boxW * 1.55;
      const longSide = isTallSkinny ? boxH : boxW;
      const shortSide = isTallSkinny ? boxW : boxH;

      const baseName = item.owner && item.owner !== '공용' ? `${item.name}(${item.owner})` : item.name;
      let displayName = (isFolded ? '세움·' : '') + baseName;
      if (isFolded && shortSide < 12 && longSide < 34) displayName = '세움';
      const dimsText = `${item.w}×${item.d}`;

      const visualUnits = (str) => {
        let u = 0;
        for (const ch of Array.from(str)) {
          u += /[\u1100-\u11FF\u3130-\u318F\uAC00-\uD7AF\u3000-\u9FFF]/.test(ch) ? 1.0 : 0.56;
        }
        return Math.max(1, u);
      };

      const padW = Math.max(3, Math.min(8, longSide * 0.1));
      const availW = Math.max(8, longSide - padW);
      const showDims = shortSide >= 17 && longSide >= 26;
      const maxHFont = showDims ? shortSide * 0.42 : shortSide * 0.62;
      const units = visualUnits((item.locked ? '🔒' : '') + displayName);
      let fontSize = Math.min(13.5, maxHFont, availW / (units * 0.98));
      fontSize = Math.max(4.2, fontSize);

      // Only truncate if text STILL exceeds box width even at minimum readable size (using Array.from so emojis never break)
      const fullUnits = visualUnits(displayName);
      if (fullUnits * fontSize * 0.98 > availW + 1) {
        const chars = Array.from(displayName);
        let acc = '';
        for (const ch of chars) {
          if (visualUnits(acc + ch + '…') * fontSize * 0.98 > availW) break;
          acc += ch;
        }
        displayName = acc ? acc + '…' : chars[0];
      }

      const subFontSize = Math.max(3.6, Math.min(fontSize * 0.78, shortSide * 0.3, availW / (dimsText.length * 0.62)));

      const textG = svgEl('g', {
        transform: isTallSkinny ? 'rotate(-90)' : '',
        style: 'pointer-events:none;'
      });
      const labelEl = svgEl('text', {
        x: 0,
        y: showDims ? -subFontSize * 0.55 : 0,
        'text-anchor': 'middle',
        'dominant-baseline': 'central',
        fill: useInterior ? '#1e293b' : '#ffffff',
        'font-size': fontSize.toFixed(2),
        'font-weight': '700',
        style: useInterior ? 'text-shadow: 0 0 3px rgba(255,255,255,0.95), 0 0 5px rgba(255,255,255,0.9);' : 'text-shadow: 0 1px 2px rgba(0,0,0,0.45);'
      });
      labelEl.textContent = (item.locked ? '🔒' : '') + displayName;
      textG.appendChild(labelEl);

      if (showDims) {
        const subEl = svgEl('text', {
          x: 0,
          y: fontSize * 0.62,
          'text-anchor': 'middle',
          'dominant-baseline': 'central',
          fill: useInterior ? '#475569' : 'rgba(255,255,255,0.92)',
          'font-size': subFontSize.toFixed(2),
          'font-weight': '600',
          style: useInterior ? 'text-shadow: 0 0 3px rgba(255,255,255,0.95);' : 'text-shadow: 0 1px 2px rgba(0,0,0,0.45);'
        });
        subEl.textContent = dimsText;
        textG.appendChild(subEl);
      }

      g.appendChild(textG);
      layerItems.appendChild(g);
    });
  }

  function findNodeByRef(plan, ref) {
    if (!plan || !ref) return null;
    if (ref.kind === 'item') {
      const it = plan.items.find(x => x.id === ref.id);
      return it ? { x: it.x, y: it.y, label: it.name, isLan: false } : null;
    }
    const u = (plan.utilities || []).find(x => x.id === ref.id);
    if (!u) return null;
    const isLan = (u.type || '').includes('lan') || (u.label || '').includes('랜선');
    return { x: u.x, y: u.y, label: u.label, isLan };
  }

  function renderWires() {
    const plan = activePlan();
    layerWires.innerHTML = '';
    if (!state.settings.showUtilities || !plan) return;

    const wires = plan.wires || [];
    wires.forEach(w => {
      const from = findNodeByRef(plan, w.from);
      const to = findNodeByRef(plan, w.to);
      if (!from || !to) return;

      const x1 = from.x * plan.pxPerCm, y1 = from.y * plan.pxPerCm;
      const x2 = to.x * plan.pxPerCm, y2 = to.y * plan.pxPerCm;
      const dx = x2 - x1, dy = y2 - y1;
      const dist = Math.hypot(dx, dy) || 1;
      // Gentle quadratic curve offset perpendicular to line
      const bend = Math.min(28, dist * 0.18);
      const mx = (x1 + x2) / 2 - (dy / dist) * bend;
      const my = (y1 + y2) / 2 + (dx / dist) * bend;

      const isLan = from.isLan || to.isLan;
      const color = isLan ? '#059669' : '#1d4ed8';
      const marker = isLan ? 'url(#wire-arrow-lan)' : 'url(#wire-arrow-power)';
      const pathD = `M ${x1} ${y1} Q ${mx} ${my} ${x2} ${y2}`;

      const g = svgEl('g', { 'data-wire-id': w.id });
      // Subtle thin halo + delicate dashed wire so furniture stays clearly visible
      g.appendChild(svgEl('path', {
        d: pathD,
        fill: 'none', stroke: 'rgba(255,255,255,0.45)', 'stroke-width': 2.0,
        'stroke-linecap': 'round',
        style: 'pointer-events:none;'
      }));
      g.appendChild(svgEl('path', {
        d: pathD,
        fill: 'none', stroke: color, 'stroke-opacity': 0.68, 'stroke-width': 1.15,
        'stroke-dasharray': '4 3',
        'marker-end': marker,
        style: 'pointer-events:none;'
      }));

      // Compact midpoint delete dot (on curve at t=0.5)
      const cx = 0.25 * x1 + 0.5 * mx + 0.25 * x2;
      const cy = 0.25 * y1 + 0.5 * my + 0.25 * y2;
      g.appendChild(svgEl('circle', {
        cx, cy, r: 4.5, fill: 'rgba(255,255,255,0.82)', stroke: color, 'stroke-opacity': 0.7, 'stroke-width': 1,
        'data-delete-wire': w.id, style: 'cursor:pointer;'
      }));
      const xTxt = svgEl('text', {
        x: cx, y: cy + 0.4, 'text-anchor': 'middle', 'dominant-baseline': 'central',
        fill: color, 'fill-opacity': 0.85, 'font-size': 7.5, 'font-weight': '700',
        'data-delete-wire': w.id, style: 'cursor:pointer;'
      });
      xTxt.textContent = '×';
      g.appendChild(xTxt);

      layerWires.appendChild(g);
    });
  }

  function getUtilitySymbol(u) {
    if (u.symbol) return u.symbol;
    const t = (u.type || '') + ' ' + (u.label || '');
    if (t.includes('outlet') || t.includes('콘센트')) return '🔲';
    if (t.includes('multitap') || t.includes('멀티탭')) return '⚡';
    if (t.includes('tv-line') || t.includes('TV선')) return '📺';
    if (t.includes('plug') || t.includes('플러그')) return '🔌';
    if (t.includes('boiler') || t.includes('보일러')) return '🔥';
    if (t.includes('intercom') || t.includes('인터폰')) return '📞';
    if (t.includes('light') || t.includes('전등')) return '💡';
    if (t.includes('lan') || t.includes('랜선')) return '🌐';
    return '📝';
  }

  function getUtilityPortInfo(plan, u) {
    if (!u) return null;
    const label = u.label || '';
    let maxPorts = 0;
    const mGu = label.match(/(\d+)\s*구/);
    const mAxB = label.match(/(\d+)\s*[xX×]\s*(\d+)/);
    if (mGu) maxPorts = Number(mGu[1]);
    else if (mAxB) maxPorts = Number(mAxB[1]) * Number(mAxB[2]);

    const wires = plan.wires || [];
    const outgoing = wires.filter(w => w.from.kind === 'utility' && w.from.id === u.id)
      .map(w => ({ wire: w, node: findNodeByRef(plan, w.to) }))
      .filter(x => x.node);
    const incoming = wires.filter(w => w.to.kind === 'utility' && w.to.id === u.id)
      .map(w => ({ wire: w, node: findNodeByRef(plan, w.from) }))
      .filter(x => x.node);

    return {
      maxPorts,
      usedPorts: outgoing.length,
      freePorts: maxPorts > 0 ? Math.max(0, maxPorts - outgoing.length) : 0,
      isFull: maxPorts > 0 && outgoing.length === maxPorts,
      isOver: maxPorts > 0 && outgoing.length > maxPorts,
      outgoing,
      incoming,
    };
  }

  function renderUtilities() {
    const plan = activePlan();
    layerUtilities.innerHTML = '';
    if (!state.settings.showUtilities || !plan) return;

    const symbolOnly = !!state.settings.utilitySymbolMode;

    (plan.utilities || []).forEach(u => {
      const isSelected = view.selectedType === 'utility' && view.selectedId === u.id;
      const cx = u.x * plan.pxPerCm;
      const cy = u.y * plan.pxPerCm;

      const portInfo = getUtilityPortInfo(plan, u);

      if (symbolOnly) {
        const sw = 24;
        const sh = 12;
        const rot = u.rot || 0;
        const g = svgEl('g', {
          'data-id': u.id,
          'data-kind': 'utility',
          transform: `translate(${cx}, ${cy})`,
          style: 'cursor:move;'
        });
        const titleEl = svgEl('title');
        titleEl.textContent = u.label;
        g.appendChild(titleEl);

        g.appendChild(svgEl('rect', {
          x: -sw / 2, y: -sh / 2, width: sw, height: sh, rx: 2.5,
          transform: `rotate(${rot})`,
          fill: u.color,
          stroke: isSelected ? '#2563eb' : (portInfo && (portInfo.isFull || portInfo.isOver) ? '#dc2626' : '#ffffff'),
          'stroke-width': isSelected ? 2.2 : (portInfo && (portInfo.isFull || portInfo.isOver) ? 1.8 : 1.2),
        }));

        const iconTxt = svgEl('text', {
          x: 0, y: 0.5,
          'text-anchor': 'middle',
          'dominant-baseline': 'central',
          'font-size': 8.5,
          style: 'pointer-events:none;'
        });
        iconTxt.textContent = getUtilitySymbol(u);
        g.appendChild(iconTxt);

        // Corner usage badge for all multi-port outlets/power strips (0/2 muted, partial dark, FULL/OVER red)
        if (portInfo && portInfo.maxPorts > 0) {
          const badgeColor = portInfo.isOver ? '#b91c1c' : (portInfo.isFull ? '#dc2626' : (portInfo.usedPorts === 0 ? '#64748b' : '#0f172a'));
          const badgeText = portInfo.isOver ? `${portInfo.usedPorts}/${portInfo.maxPorts}!` : `${portInfo.usedPorts}/${portInfo.maxPorts}`;
          const bx = sw / 2 - 1;
          const by = -sh / 2 - 2;
          g.appendChild(svgEl('rect', {
            x: bx - 9, y: by - 4.5, width: 18, height: 9, rx: 4.5,
            fill: badgeColor, stroke: '#ffffff', 'stroke-width': 0.8, style: 'pointer-events:none;'
          }));
          const bt = svgEl('text', {
            x: bx, y: by + 0.3, 'text-anchor': 'middle', 'dominant-baseline': 'central',
            fill: '#ffffff', 'font-size': 6, 'font-weight': '800', style: 'pointer-events:none;'
          });
          bt.textContent = badgeText;
          g.appendChild(bt);
        }

        layerUtilities.appendChild(g);
        return;
      }

      const wPx = u.w * plan.pxPerCm;
      const hPx = u.d * plan.pxPerCm;

      const g = svgEl('g', {
        'data-id': u.id,
        'data-kind': 'utility',
        transform: `translate(${cx}, ${cy}) rotate(${u.rot || 0})`,
        style: 'cursor:move;'
      });

      const titleEl = svgEl('title');
      titleEl.textContent = u.label;
      g.appendChild(titleEl);

      g.appendChild(svgEl('rect', {
        x: -wPx / 2, y: -hPx / 2, width: wPx, height: hPx, rx: 3,
        fill: u.color,
        stroke: isSelected ? '#2563eb' : (portInfo && (portInfo.isFull || portInfo.isOver) ? '#dc2626' : 'rgba(15,23,42,0.35)'),
        'stroke-width': isSelected ? 2.2 : (portInfo && (portInfo.isFull || portInfo.isOver) ? 2 : 1),
      }));

      const txt = svgEl('text', {
        x: 0, y: 0,
        'text-anchor': 'middle',
        'dominant-baseline': 'central',
        fill: u.text || '#ffffff',
        'font-size': Math.max(6.5, Math.min(10, hPx * 0.62)),
        'font-weight': '700',
        style: 'pointer-events:none;'
      });
      const fullTag = portInfo && portInfo.maxPorts > 0
        ? ` [${portInfo.usedPorts}/${portInfo.maxPorts}${portInfo.isFull ? ' 만석' : (portInfo.isOver ? ' 초과!' : '')}]`
        : '';
      txt.textContent = u.label + fullTag;
      g.appendChild(txt);
      layerUtilities.appendChild(g);
    });
  }

  function renderRulers() {
    const plan = activePlan();
    layerRulers.innerHTML = '';
    if (!plan) return;

    const allRulers = [...(plan.rulers || [])];
    if (rulerDraft) allRulers.push({ ...rulerDraft, draft: true });

    allRulers.forEach(r => {
      const x1 = r.x1 * plan.pxPerCm, y1 = r.y1 * plan.pxPerCm;
      const x2 = r.x2 * plan.pxPerCm, y2 = r.y2 * plan.pxPerCm;
      const distCm = Math.hypot(r.x2 - r.x1, r.y2 - r.y1);
      if (distCm < 1) return;

      const g = svgEl('g', { 'data-ruler-id': r.id || '' });
      g.appendChild(svgEl('line', {
        x1, y1, x2, y2,
        stroke: '#dc2626', 'stroke-width': 1.8,
        'stroke-dasharray': r.draft ? '4 3' : 'none',
        'marker-start': 'url(#arrow-start)',
        'marker-end': 'url(#arrow-end)',
      }));

      const mx = (x1 + x2) / 2;
      const my = (y1 + y2) / 2;
      const label = `${distCm.toFixed(1)} cm`;
      const pillW = label.length * 6.5 + (r.draft ? 12 : 24);

      g.appendChild(svgEl('rect', {
        x: mx - pillW / 2, y: my - 10, width: pillW, height: 20, rx: 10,
        fill: '#dc2626', stroke: '#ffffff', 'stroke-width': 1.2
      }));
      const txt = svgEl('text', {
        x: r.draft ? mx : mx - 6, y: my,
        'text-anchor': 'middle', 'dominant-baseline': 'central',
        fill: '#ffffff', 'font-size': 10, 'font-weight': '700',
        style: 'pointer-events:none;'
      });
      txt.textContent = label;
      g.appendChild(txt);

      if (!r.draft) {
        const del = svgEl('text', {
          x: mx + pillW / 2 - 9, y: my,
          'text-anchor': 'middle', 'dominant-baseline': 'central',
          fill: '#fecaca', 'font-size': 11, 'font-weight': '800',
          'data-delete-ruler': r.id,
          style: 'cursor:pointer;'
        });
        del.textContent = '×';
        g.appendChild(del);
      }

      layerRulers.appendChild(g);
    });
  }

  function renderCatalog() {
    const plan = activePlan();
    const placedMap = new Map();
    (plan?.items || []).forEach(it => {
      if (it.catalogId) placedMap.set(it.catalogId, (placedMap.get(it.catalogId) || 0) + 1);
    });

    // Precompute stored items inside storage cabinets so catalog shows '📦 옷장 보관'
    const storedMap = new Map();
    (plan?.items || []).forEach(container => {
      if (container.storage && Array.isArray(container.storage.boxes)) {
        container.storage.boxes.forEach(b => {
          const cid = b.sourceItem?.catalogId || b.catalogId;
          if (cid) storedMap.set(cid, container.name);
        });
      }
    });

    // Consistent master inventory across ALL floor plans: owned + storage + item + buy (excluding 구조물, 보류)
    const myItems = state.catalog.filter(c => c.category === 'owned' || c.category === 'storage' || c.category === 'item' || c.category === 'buy');
    const placedMyCount = myItems.filter(c => placedMap.has(c.id) || storedMap.has(c.id)).length;
    document.getElementById('placement-count').textContent = `${placedMyCount} / ${myItems.length} (전체 가구)`;
    document.getElementById('placement-bar').style.width = myItems.length ? `${(placedMyCount / myItems.length) * 100}%` : '0%';

    const q = view.searchQuery.trim().toLowerCase();
    // Precompute search matches inside storage compartments & boxes (e.g. '간식' -> '2번 칸(중단 선반): 간식')
    const storageMatchGuides = new Map();
    if (q) {
      (plan?.items || []).forEach(container => {
        if (!container.storage || !container.catalogId) return;
        const comps = container.storage.compartments || [];
        const boxes = container.storage.boxes || [];
        const guides = [];
        comps.forEach((comp, idx) => {
          const cName = (comp.name || '').trim();
          const cNote = (comp.note || '').trim();
          if (cName.toLowerCase().includes(q) || cNote.toLowerCase().includes(q)) {
            guides.push(`${idx + 1}번 칸${cName ? `(${cName})` : ''}${cNote ? `: ${cNote}` : ''}`);
          }
        });
        boxes.forEach(b => {
          const bName = (b.name || '').trim();
          const bNote = (b.note || b.sourceItem?.note || '').trim();
          if (bName.toLowerCase().includes(q) || bNote.toLowerCase().includes(q)) {
            const cx = (b.x || 0) + (b.w || 0) / 2;
            const cy = (b.y || 0) + (b.h || 0) / 2;
            const cIdx = comps.findIndex(cp => cx >= cp.x && cx <= cp.x + cp.w && cy >= cp.y && cy <= cp.y + cp.h);
            const loc = cIdx >= 0 ? `${cIdx + 1}번 칸` : '내부';
            guides.push(`${loc} · ${bName}${bNote ? `(${bNote})` : ''}`);
          }
        });
        if (guides.length) {
          storageMatchGuides.set(container.catalogId, guides);
        }
      });
    }

    const filtered = state.catalog.filter(c => {
      if (c.category === 'space') return false; // managed in dedicated '공간 목록' tab
      if (view.catFilter !== 'all' && c.category !== view.catFilter) return false;
      const isPlaced = placedMap.has(c.id) || storedMap.has(c.id);
      if (view.placedFilter === 'placed' && !isPlaced) return false;
      if (view.placedFilter === 'unplaced' && isPlaced) return false;
      if (q) {
        const hay = `${c.name} ${c.owner} ${c.note} ${c.group} ${c.w}x${c.d}`.toLowerCase();
        if (!hay.includes(q) && !storageMatchGuides.has(c.id)) return false;
      }
      return true;
    });

    // Group by c.group in a consistent canonical order ('구조물' ALWAYS at the very bottom!)
    const GROUP_ORDER = ['거실', '침실', '의류', '주방', '서재/작업', '빨래', '화장실', '환경', '인테리어', '취미/기타', '물건', '구조물'];
    const rawGroups = new Map();
    if (!q && view.catFilter === 'all' && view.placedFilter === 'all') {
      rawGroups.set('환경', []);
    }
    filtered.forEach(c => {
      const g = (c.group && c.group !== '버려도 될 것') ? c.group : '취미/기타';
      if (!rawGroups.has(g)) rawGroups.set(g, []);
      rawGroups.get(g).push(c);
    });
    const STRUCT_ORDER = [
      'f-ext-wall', 'f-inner-wall', 'f-window', 'f-window-full',
      'f-door-front', 'f-door-panel', 'f-door-sliding', 'f-door-arc',
      'f-bath-tub', 'f-bath-sink', 'f-bath-toilet'
    ];
    if (rawGroups.has('구조물')) {
      rawGroups.get('구조물').sort((a, b) => {
        const ia = STRUCT_ORDER.indexOf(a.id);
        const ib = STRUCT_ORDER.indexOf(b.id);
        return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib);
      });
    }
    // Sort items inside every non-structure category in natural Korean alphabetical + numeric order
    rawGroups.forEach((arr, gName) => {
      if (gName === '구조물') return;
      arr.sort((a, b) => (a.name || '').localeCompare(b.name || '', 'ko', { numeric: true, sensitivity: 'base' }));
    });
    const getGroupRank = (g) => {
      if (g === '구조물') return 9999;
      const idx = GROUP_ORDER.indexOf(g);
      return idx === -1 ? 500 : idx;
    };
    const groups = new Map(
      Array.from(rawGroups.entries()).sort((a, b) => getGroupRank(a[0]) - getGroupRank(b[0]))
    );

    catalogListEl.innerHTML = '';
    if (filtered.length === 0) {
      catalogListEl.innerHTML = `<div style="padding:24px;text-align:center;color:var(--text-muted);font-size:12px;">조건에 맞는 가구가 없습니다.</div>`;
      return;
    }

    groups.forEach((items, groupName) => {
      const isCollapsed = !q && !!view.collapsedGroups[groupName];
      const placedInGroup = items.filter(c => placedMap.has(c.id) || storedMap.has(c.id)).length;

      const title = document.createElement('div');
      title.className = `catalog-group-title ${isCollapsed ? 'collapsed' : ''}`;
      title.innerHTML = `
        <span class="catalog-group-left">
          <span class="catalog-group-arrow">▾</span>
          <span>${groupName}</span>
        </span>
        <span class="catalog-group-count">${placedInGroup} / ${items.length}</span>
      `;
      title.onclick = () => {
        view.collapsedGroups[groupName] = !view.collapsedGroups[groupName];
        state.settings.collapsedGroups = { ...view.collapsedGroups };
        saveToLocalStorage();
        renderCatalog();
      };
      catalogListEl.appendChild(title);

      const groupWrap = document.createElement('div');
      groupWrap.className = `catalog-group-items ${isCollapsed ? 'collapsed' : ''}`;

      items.forEach(c => {
        const cat = window.CATEGORIES[c.category] || window.CATEGORIES.owned;
        const count = placedMap.get(c.id) || 0;
        const storedIn = storedMap.get(c.id);
        const card = document.createElement('div');
        card.className = `catalog-card ${count > 0 || storedIn ? 'placed' : ''}`;
        card.draggable = true;

        const ownerClass = c.owner === '형' ? 'owner-h' : (c.owner === '름' ? 'owner-r' : '');
        const ownerHtml = c.owner && c.owner !== '공용' ? `<span class="owner-badge ${ownerClass}">${c.owner}</span>` : '';
        const statusHtml = count > 0
          ? `<span class="catalog-status is-placed">배치됨${count > 1 ? ` ×${count}` : ' ✓'}</span>`
          : (storedIn
              ? `<span class="catalog-status is-placed" style="background:#e0f2fe;color:#0369a1;">📦 ${storedIn} 보관</span>`
              : `<span class="catalog-status unplaced">+ 배치</span>`);

        const hDisp = (c.h && c.h > 0) ? c.h : getEstimatedHeightCm(c);
        const matchGuides = storageMatchGuides.get(c.id) || [];
        const guideHtml = matchGuides.length
          ? `<div style="font-size:10.5px;color:#0369a1;background:#e0f2fe;padding:2px 6px;border-radius:4px;margin-top:3px;font-weight:600;line-height:1.35;">🔎 ${escapeAttr(matchGuides.slice(0, 2).join(' · '))}${matchGuides.length > 2 ? ` 외 ${matchGuides.length - 2}건` : ''}</div>`
          : '';
        card.innerHTML = `
          <div class="catalog-color-bar" style="background:${cat.color}"></div>
          <div class="catalog-info">
            <div class="catalog-name">${c.name} ${ownerHtml}</div>
            <div class="catalog-dims">${c.w} × ${c.d} × ${hDisp} cm${c.note ? ` · ${c.note}` : ''}</div>
            ${guideHtml}
          </div>
          ${statusHtml}
          <button class="catalog-del-btn" title="목록에서 삭제">×</button>
        `;

        card.querySelector('.catalog-del-btn').onclick = (e) => {
          e.stopPropagation();
          if (!confirm(`'${c.name}'을(를) 내 가구 목록에서 삭제할까요?\n(이미 도면에 배치된 항목은 유지됩니다)`)) return;
          pushHistory();
          state.catalog = state.catalog.filter(x => x.id !== c.id);
          if (!state.settings.deletedCatalogIds) state.settings.deletedCatalogIds = [];
          if (!state.settings.deletedCatalogIds.includes(c.id)) state.settings.deletedCatalogIds.push(c.id);
          saveToLocalStorage();
          renderCatalog();
          renderInspector();
          showToast(`'${c.name}'이(가) 목록에서 삭제되었습니다.`);
        };

        card.onclick = () => {
          if (count > 0) {
            // Single click: select placed item & show its properties (do NOT open storage modal)
            const existing = plan.items.find(it => it.catalogId === c.id);
            if (existing) {
              view.selectedType = 'item';
              view.selectedId = existing.id;
              view.selectedIds = [existing.id];
              renderCanvas();
              renderInspector();
            }
          } else {
            // Single click on stored or unplaced (e.g. 추가 조달) catalog item: show properties only!
            // Double-click or Drag & Drop to open storage / place on floor plan.
            view.selectedType = 'catalog';
            view.selectedId = c.id;
            view.selectedIds = [];
            renderCanvas();
            renderInspector();
          }
        };

        card.ondblclick = (e) => {
          e.stopPropagation();
          if (count > 0) {
            const existing = plan.items.find(it => it.catalogId === c.id);
            if (existing && hasStorageCapability(existing)) {
              openStorageModal(existing);
            }
          } else if (storedIn) {
            const container = plan.items.find(it => it.name === storedIn);
            if (container) {
              view.selectedType = 'item';
              view.selectedId = container.id;
              view.selectedIds = [container.id];
              renderCanvas();
              renderInspector();
              const boxes = (container.storage && container.storage.boxes) || [];
              const targetBox = boxes.find(b =>
                (b.sourceItem?.catalogId === c.id) ||
                (b.catalogId === c.id) ||
                ((b.name || '').trim() === (c.name || '').trim())
              );
              openStorageModal(container, targetBox ? targetBox.id : null);
            }
          } else {
            placeCatalogItem(c);
          }
        };

        card.ondragstart = (e) => {
          e.dataTransfer.setData('text/plain', JSON.stringify({ kind: 'catalog', id: c.id }));
        };

        groupWrap.appendChild(card);
      });

      catalogListEl.appendChild(groupWrap);
    });
    renderSpaces();
  }

  function renderSpaces() {
    const spaceListEl = document.getElementById('space-list');
    if (!spaceListEl) return;
    const plan = activePlan();
    const placedMap = new Map();
    (plan?.items || []).forEach(it => {
      if (it.catalogId) placedMap.set(it.catalogId, (placedMap.get(it.catalogId) || 0) + 1);
    });

    const spaces = (state.catalog || []).filter(c => c.category === 'space');
    spaceListEl.innerHTML = '';
    if (!spaces.length) {
      spaceListEl.innerHTML = `<div style="padding:20px;text-align:center;color:var(--text-muted);font-size:12px;">등록된 공간이 없습니다. 위에서 새 공간을 추가해 보세요.</div>`;
      return;
    }

    spaces.forEach(c => {
      const cnt = placedMap.get(c.id) || 0;
      const card = document.createElement('div');
      card.className = `catalog-card ${cnt > 0 ? 'placed' : ''}`;
      card.draggable = true;
      const statusHtml = cnt > 0
        ? `<span class="catalog-status is-placed" style="background:#ccfbf1;color:#0f766e;">배치됨${cnt > 1 ? ` ×${cnt}` : ' ✓'}</span>`
        : `<span class="catalog-status unplaced">+ 배치</span>`;
      card.innerHTML = `
        <div class="catalog-color-bar" style="background:#0D9488"></div>
        <div class="catalog-info">
          <div class="catalog-name">${escapeAttr(c.name)}</div>
          <div class="catalog-dims">${c.w} × ${c.d} cm · 3D 빈 영역</div>
        </div>
        ${statusHtml}
        <button class="catalog-del-btn" title="공간 목록에서 삭제">×</button>
      `;
      card.onclick = (e) => {
        if (e.target.closest('.catalog-del-btn')) return;
        placeCatalogItem({ ...c, allowOverlap: true });
      };
      card.querySelector('.catalog-del-btn').onclick = (e) => {
        e.stopPropagation();
        if (!confirm(`'${c.name}' 공간을 목록에서 삭제할까요?`)) return;
        pushHistory();
        state.catalog = state.catalog.filter(x => x.id !== c.id);
        saveToLocalStorage();
        renderSpaces();
        showToast(`'${c.name}' 공간 삭제됨`);
      };
      card.ondragstart = (e) => {
        e.dataTransfer.setData('text/plain', JSON.stringify({ kind: 'catalog', id: c.id }));
      };
      spaceListEl.appendChild(card);
    });
  }

  function renderUtilityPalette() {
    utilityGridEl.innerHTML = '';
    window.UTILITY_PRESETS.forEach(preset => {
      const btn = document.createElement('button');
      btn.className = 'utility-btn';
      btn.draggable = true;
      btn.innerHTML = `
        <span class="utility-pill" style="background:${preset.color};color:${preset.text}">${preset.label.startsWith(preset.symbol) ? preset.label : `${preset.symbol} ${preset.label}`}</span>
        <span class="utility-sub">클릭 또는 드래그</span>
      `;
      btn.onclick = () => placeUtility(preset);
      btn.ondragstart = (e) => {
        e.dataTransfer.setData('text/plain', JSON.stringify({ kind: 'utility', type: preset.type }));
      };
      utilityGridEl.appendChild(btn);
    });
  }

  function renderPlanSettings() {
    const plan = activePlan();
    if (!plan) return;
    document.getElementById('plan-name-input').value = plan.name;
    document.getElementById('plan-subtitle-input').value = plan.subtitle || '';
    document.getElementById('plan-scale-readout').textContent = `1cm = ${plan.pxPerCm.toFixed(3)}px`;
    document.getElementById('plan-scale-input').value = plan.pxPerCm.toFixed(3);
    const opPct = Math.round((plan.opacity ?? 0.95) * 100);
    document.getElementById('plan-opacity-slider').value = opPct;
    document.getElementById('plan-opacity-val').textContent = `${opPct}%`;

    const delBtn = document.getElementById('btn-delete-plan');
    delBtn.style.display = state.plans.length > 1 ? 'inline-flex' : 'none';
  }

  function renderInspector() {
    const plan = activePlan();
    if (!plan) return;

    // Catalog item selected from left list (unplaced or stored in a cabinet) -> show editable properties!
    if (view.selectedType === 'catalog' && view.selectedId) {
      const catItem = (state.catalog || []).find(c => c.id === view.selectedId);
      if (catItem) {
        floatingActionsEl.classList.remove('visible');
        inspectorTitleEl.textContent = '선택한 가구 속성 (목록)';
        // Check if stored inside a cabinet on active plan
        let storedContainer = null, storedBox = null;
        for (const cont of (plan.items || [])) {
          const boxes = cont.storage?.boxes || [];
          const found = boxes.find(b =>
            (b.sourceItem?.catalogId === catItem.id) ||
            (b.catalogId === catItem.id) ||
            ((b.name || '').trim() === (catItem.name || '').trim())
          );
          if (found) { storedContainer = cont; storedBox = found; break; }
        }
        const curGroup = catItem.group || (catItem.category === 'structure' ? '구조물' : '취미/기타');
        const groupOpts = ['거실', '침실', '의류', '주방', '서재/작업', '빨래', '화장실', '환경', '인테리어', '취미/기타', '물건', '구조물'];
        const hDisp = (catItem.h && catItem.h > 0) ? catItem.h : getEstimatedHeightCm(catItem);
        inspectorBodyEl.innerHTML = `
          ${storedContainer ? `
          <div class="setting-desc" style="background:#e0f2fe;border:1px solid #7dd3fc;color:#0369a1;padding:7px 9px;border-radius:8px;margin-bottom:8px;font-weight:600;">
            📦 <strong>${escapeAttr(storedContainer.name)}</strong> 내부에 보관 중 (목록에서 더블클릭 시 수납함 열기)
          </div>
          <button class="btn btn-primary btn-sm btn-block" id="cins-open-storage" style="margin-bottom:10px;background:#3D7A99;border-color:#3D7A99;">📦 ${escapeAttr(storedContainer.name)} 수납함 열기</button>
          ` : `
          <div class="setting-desc" style="background:#f8fafc;border:1px solid #e2e8f0;color:#475569;padding:7px 9px;border-radius:8px;margin-bottom:8px;">
            아직 이 평면도에 미배치 상태입니다. <strong>더블클릭</strong> 또는 <strong>드래그 앤 드롭</strong>으로 배치하세요.
          </div>
          <button class="btn btn-primary btn-sm btn-block" id="cins-place-now" style="margin-bottom:10px;">+ 현재 평면도에 배치하기</button>
          `}
          <div class="field">
            <label>가구 이름</label>
            <input type="text" id="cins-name" value="${escapeAttr(catItem.name)}" />
          </div>
          <div class="field-row-2">
            <div class="field">
              <label>분류 (색상)</label>
              <select id="cins-cat">
                <option value="owned" ${catItem.category === 'owned' ? 'selected' : ''}>기소유 (테라코타)</option>
                <option value="storage" ${catItem.category === 'storage' ? 'selected' : ''}>수납 (스틸블루)</option>
                <option value="item" ${catItem.category === 'item' ? 'selected' : ''}>물건 (크기조절)</option>
                <option value="structure" ${catItem.category === 'structure' ? 'selected' : ''}>구조물 (외벽/문)</option>
                <option value="buy" ${catItem.category === 'buy' ? 'selected' : ''}>추가조달 (세이지그린)</option>
                <option value="discard" ${catItem.category === 'discard' ? 'selected' : ''}>보류 (라벤더)</option>
              </select>
            </div>
            <div class="field">
              <label>소유자</label>
              <select id="cins-owner">
                <option value="공용" ${(catItem.owner || '공용') === '공용' ? 'selected' : ''}>공용</option>
                <option value="형" ${catItem.owner === '형' ? 'selected' : ''}>형</option>
                <option value="름" ${catItem.owner === '름' ? 'selected' : ''}>름</option>
              </select>
            </div>
          </div>
          <div class="field">
            <label>카테고리 (목록 그룹)</label>
            <select id="cins-group">
              ${groupOpts.map(g => `<option value="${g}" ${curGroup === g ? 'selected' : ''}>${g}</option>`).join('')}
            </select>
          </div>
          <div class="field-row-3">
            <div class="field">
              <label>가로 W (cm)</label>
              <input type="number" step="0.5" min="5" id="cins-w" value="${catItem.w}" />
            </div>
            <div class="field">
              <label>세로 D (cm)</label>
              <input type="number" step="0.5" min="5" id="cins-d" value="${catItem.d}" />
            </div>
            <div class="field">
              <label>높이 H (cm)</label>
              <input type="number" step="0.5" min="0" id="cins-h" value="${hDisp}" />
            </div>
          </div>
          <div class="field">
            <label>모양</label>
            <select id="cins-shape">
              <option value="rect" ${catItem.shape !== 'circle' && catItem.shape !== 'arc' ? 'selected' : ''}>사각형</option>
              <option value="circle" ${catItem.shape === 'circle' ? 'selected' : ''}>원형</option>
              <option value="arc" ${catItem.shape === 'arc' ? 'selected' : ''}>문 사각지대 (부채꼴)</option>
            </select>
          </div>
          <div class="field">
            <label>메모 / 모델명</label>
            <input type="text" id="cins-note" value="${escapeAttr(catItem.note || '')}" placeholder="모델명, 비고 등" />
          </div>
        `;
        const openStBtn = document.getElementById('cins-open-storage');
        if (openStBtn && storedContainer) {
          openStBtn.onclick = () => openStorageModal(storedContainer, storedBox ? storedBox.id : null);
        }
        const placeNowBtn = document.getElementById('cins-place-now');
        if (placeNowBtn) {
          placeNowBtn.onclick = () => placeCatalogItem(catItem);
        }
        const syncCatAcross = () => {
          (state.plans || []).forEach(p => {
            (p.items || []).forEach(it => {
              if (it.catalogId === catItem.id) {
                it.name = catItem.name;
                it.category = catItem.category;
                it.owner = catItem.owner;
                it.group = catItem.group;
                it.shape = catItem.shape;
                it.note = catItem.note || '';
                if (!it.sizeLocked && isItemSizeSyncEnabled(it)) {
                  if (it.folded) { it.origW = catItem.w; it.origD = catItem.d; }
                  else { it.w = catItem.w; it.d = catItem.d; }
                  if (catItem.h > 0) it.h = catItem.h;
                }
              }
            });
          });
          saveToLocalStorage();
          renderCatalog();
          renderItems();
        };
        document.getElementById('cins-name').oninput = e => { catItem.name = e.target.value; syncCatAcross(); };
        document.getElementById('cins-cat').onchange = e => { catItem.category = e.target.value; syncCatAcross(); };
        document.getElementById('cins-owner').onchange = e => { catItem.owner = e.target.value; syncCatAcross(); };
        document.getElementById('cins-group').onchange = e => { catItem.group = e.target.value; syncCatAcross(); };
        document.getElementById('cins-w').onchange = e => { const v = Number(e.target.value); if (v >= 5) { catItem.w = v; syncCatAcross(); } };
        document.getElementById('cins-d').onchange = e => { const v = Number(e.target.value); if (v >= 5) { catItem.d = v; syncCatAcross(); } };
        document.getElementById('cins-h').onchange = e => { const v = Number(e.target.value); if (v >= 0) { catItem.h = v; syncCatAcross(); } };
        document.getElementById('cins-shape').onchange = e => { catItem.shape = e.target.value; syncCatAcross(); };
        document.getElementById('cins-note').oninput = e => { catItem.note = e.target.value; syncCatAcross(); };
        return;
      }
    }

    // Multi-select inspector on main floor plan (2+ items selected via Shift+Click)
    if (view.selectedType === 'item' && view.selectedIds && view.selectedIds.length > 1) {
      const selItems = plan.items.filter(it => view.selectedIds.includes(it.id));
      if (selItems.length > 1) {
        floatingActionsEl.classList.add('visible');
        document.getElementById('fa-fold').style.display = 'none';
        inspectorTitleEl.textContent = `${selItems.length}개 가구 일괄 편집`;
        const allFolded = selItems.every(x => x.folded);
        const allOverlap = selItems.every(x => x.allowOverlap);
        const allLocked = selItems.every(x => x.locked);
        const avgOp = Math.round((selItems.reduce((a, x) => a + (x.opacity ?? 0.88), 0) / selItems.length) * 100);

        inspectorBodyEl.innerHTML = `
          <div class="setting-desc" style="background:var(--bg-subtle);padding:6px 8px;border-radius:6px;border:1px solid var(--border);">
            ${selItems.map(x => escapeAttr(x.name)).join(', ')}
          </div>
          <div class="field-row-2">
            <div class="field">
              <label>분류 (색상) 일괄</label>
              <select id="bins-cat">
                <option value="">-- 변경 --</option>
                <option value="owned">기소유 (테라코타)</option>
                <option value="storage">수납 (스틸블루)</option>
                <option value="item">물건 (크기조절)</option>
                <option value="structure">구조물 (외벽/문)</option>
                <option value="buy">추가조달 (세이지그린)</option>
                <option value="discard">보류 (라벤더)</option>
              </select>
            </div>
            <div class="field">
              <label>소유자 일괄</label>
              <select id="bins-owner">
                <option value="">-- 변경 --</option>
                <option value="공용">공용</option>
                <option value="형">형</option>
                <option value="름">름</option>
              </select>
            </div>
          </div>
          <div class="field">
            <label>회전 각도 일괄 지정</label>
            <input type="range" min="0" max="355" step="5" id="bins-rot-range" value="0" />
            <div class="angle-presets">
              <button class="btn btn-sm" data-brot="0">0°</button>
              <button class="btn btn-sm" data-brot="90">90°</button>
              <button class="btn btn-sm" data-brot="180">180°</button>
              <button class="btn btn-sm" data-brot="270">270°</button>
            </div>
          </div>
          <div class="field-row-2">
            <div class="field">
              <label>모양 일괄</label>
              <select id="bins-shape">
                <option value="">-- 변경 --</option>
                <option value="rect">사각형</option>
                <option value="circle">원형</option>
                <option value="arc">문 사각지대</option>
              </select>
            </div>
            <div class="field">
              <label>투명도 (${avgOp}%)</label>
              <input type="range" min="25" max="100" id="bins-opacity" value="${avgOp}" />
            </div>
          </div>
          <label class="checkbox-row">
            <span>📐 접어서 세워두기 (일괄 세움)</span>
            <input type="checkbox" id="bins-folded" ${allFolded ? 'checked' : ''} />
          </label>
          <label class="checkbox-row">
            <span>겹침 허용 (일괄)</span>
            <input type="checkbox" id="bins-overlap" ${allOverlap ? 'checked' : ''} />
          </label>
          <label class="checkbox-row">
            <span>위치 잠금 (일괄)</span>
            <input type="checkbox" id="bins-locked" ${allLocked ? 'checked' : ''} />
          </label>
          <label class="checkbox-row">
            <span>📏 크기 잠금 (일괄)</span>
            <input type="checkbox" id="bins-size-locked" ${selItems.every(it => it.sizeLocked) ? 'checked' : ''} />
          </label>
          <div class="field">
            <label>맞춤 정렬 (PPT 스타일)</label>
            <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:4px;">
              <button class="btn btn-sm" data-align="left" title="선택한 항목들의 왼쪽 변 맞춤">⬅ 왼쪽</button>
              <button class="btn btn-sm" data-align="centerX" title="선택한 항목들의 가로 중앙 맞춤">⬌ 중앙</button>
              <button class="btn btn-sm" data-align="right" title="선택한 항목들의 오른쪽 변 맞춤">➡ 오른쪽</button>
              <button class="btn btn-sm" data-align="top" title="선택한 항목들의 위쪽 변 맞춤">⬆ 위쪽</button>
              <button class="btn btn-sm" data-align="centerY" title="선택한 항목들의 세로 중앙 맞춤">⬍ 중간</button>
              <button class="btn btn-sm" data-align="bottom" title="선택한 항목들의 아래쪽 변 맞춤">⬇ 아래쪽</button>
            </div>
          </div>
          <div class="action-row">
            <button class="btn btn-sm" id="bins-front" style="flex:1">맨 앞으로</button>
            <button class="btn btn-sm" id="bins-back" style="flex:1">맨 뒤로</button>
          </div>
          <button class="btn btn-danger btn-sm btn-block" id="bins-del">✕ 선택 ${selItems.length}개 모두 빼기</button>
        `;

        document.getElementById('bins-cat').onchange = e => {
          if (!e.target.value) return;
          pushHistory();
          selItems.forEach(it => { it.category = e.target.value; syncBoxCategoryToCatalog(it, e.target.value); });
          saveToLocalStorage(); renderItems(); renderCatalog();
          showToast(`${selItems.length}개 가구 분류 일괄 변경됨`);
        };
        document.getElementById('bins-owner').onchange = e => {
          if (!e.target.value) return;
          pushHistory();
          selItems.forEach(it => { it.owner = e.target.value; });
          saveToLocalStorage(); renderItems();
          showToast(`${selItems.length}개 가구 소유자 일괄 변경됨`);
        };
        const bRotRange = document.getElementById('bins-rot-range');
        bRotRange.oninput = e => {
          const deg = Number(e.target.value);
          selItems.forEach(it => { if (!it.locked) it.rot = deg; });
          renderItems();
        };
        bRotRange.onchange = () => { pushHistory(); saveToLocalStorage(); };
        inspectorBodyEl.querySelectorAll('[data-brot]').forEach(btn => {
          btn.onclick = () => {
            pushHistory();
            const deg = Number(btn.dataset.brot);
            selItems.forEach(it => { if (!it.locked) it.rot = deg; });
            saveToLocalStorage(); renderItems();
          };
        });
        document.getElementById('bins-shape').onchange = e => {
          if (!e.target.value) return;
          pushHistory();
          selItems.forEach(it => { it.shape = e.target.value; });
          saveToLocalStorage(); renderItems();
        };
        const bOp = document.getElementById('bins-opacity');
        bOp.oninput = e => {
          const v = Number(e.target.value) / 100;
          bOp.previousElementSibling.textContent = `투명도 (${e.target.value}%)`;
          selItems.forEach(it => { it.opacity = v; });
          renderItems();
        };
        bOp.onchange = () => saveToLocalStorage();
        document.getElementById('bins-folded').onchange = e => {
          pushHistory();
          selItems.forEach(it => {
            if (it.locked) return;
            if (e.target.checked && !it.folded) {
              it.origW = it.w; it.origD = it.d; it.folded = true;
              it.foldedDepth = it.foldedDepth || 12;
              it.w = Math.max(it.origW, it.origD); it.d = it.foldedDepth;
            } else if (!e.target.checked && it.folded) {
              it.w = it.origW || it.w; it.d = it.origD || it.d; it.folded = false;
            }
          });
          saveToLocalStorage(); renderItems(); renderInspector();
        };
        document.getElementById('bins-overlap').onchange = e => {
          pushHistory();
          selItems.forEach(it => { it.allowOverlap = e.target.checked; });
          saveToLocalStorage(); renderItems();
        };
        document.getElementById('bins-locked').onchange = e => {
          pushHistory();
          selItems.forEach(it => { it.locked = e.target.checked; });
          saveToLocalStorage(); renderItems();
        };
        document.getElementById('bins-size-locked').onchange = e => {
          pushHistory();
          selItems.forEach(it => { it.sizeLocked = e.target.checked; });
          saveToLocalStorage(); renderItems();
          showToast(e.target.checked ? `📏 ${selItems.length}개 가구 크기 잠금됨` : `📏 ${selItems.length}개 가구 크기 잠금 해제됨`);
        };
        inspectorBodyEl.querySelectorAll('[data-align]').forEach(btn => {
          btn.onclick = () => {
            const movable = selItems.filter(it => !it.locked);
            if (movable.length < 2) { showToast('잠금 해제된 항목이 2개 이상 필요합니다.'); return; }
            pushHistory();
            const boxes = movable.map(it => ({ it, b: getItemAABB(it) }));
            const mode = btn.dataset.align;
            if (mode === 'left') {
              const target = Math.min(...boxes.map(x => x.b.minX));
              boxes.forEach(x => { x.it.x = Math.round((x.it.x + (target - x.b.minX)) * 10) / 10; });
            } else if (mode === 'right') {
              const target = Math.max(...boxes.map(x => x.b.maxX));
              boxes.forEach(x => { x.it.x = Math.round((x.it.x + (target - x.b.maxX)) * 10) / 10; });
            } else if (mode === 'top') {
              const target = Math.min(...boxes.map(x => x.b.minY));
              boxes.forEach(x => { x.it.y = Math.round((x.it.y + (target - x.b.minY)) * 10) / 10; });
            } else if (mode === 'bottom') {
              const target = Math.max(...boxes.map(x => x.b.maxY));
              boxes.forEach(x => { x.it.y = Math.round((x.it.y + (target - x.b.maxY)) * 10) / 10; });
            } else if (mode === 'centerX') {
              const minX = Math.min(...boxes.map(x => x.b.minX));
              const maxX = Math.max(...boxes.map(x => x.b.maxX));
              const mid = (minX + maxX) / 2;
              boxes.forEach(x => { x.it.x = Math.round(mid * 10) / 10; });
            } else if (mode === 'centerY') {
              const minY = Math.min(...boxes.map(x => x.b.minY));
              const maxY = Math.max(...boxes.map(x => x.b.maxY));
              const mid = (minY + maxY) / 2;
              boxes.forEach(x => { x.it.y = Math.round(mid * 10) / 10; });
            }
            saveToLocalStorage();
            renderItems();
            showToast('맞춤 정렬 완료! (Ctrl+Z 취소 가능)');
          };
        });
        document.getElementById('bins-front').onclick = () => {
          pushHistory();
          const ids = new Set(view.selectedIds);
          const kept = plan.items.filter(x => !ids.has(x.id));
          const moved = plan.items.filter(x => ids.has(x.id));
          plan.items = [...kept, ...moved];
          saveToLocalStorage(); renderItems();
        };
        document.getElementById('bins-back').onclick = () => {
          pushHistory();
          const ids = new Set(view.selectedIds);
          const kept = plan.items.filter(x => !ids.has(x.id));
          const moved = plan.items.filter(x => ids.has(x.id));
          plan.items = [...moved, ...kept];
          saveToLocalStorage(); renderItems();
        };
        document.getElementById('bins-del').onclick = () => deleteSelected();
        return;
      }
    }

    if (view.selectedType === 'item' && view.selectedId) {
      const item = plan.items.find(it => it.id === view.selectedId);
      if (item) {
        floatingActionsEl.classList.add('visible');
        document.getElementById('fa-lock').textContent = item.locked ? '🔓 잠금해제' : '🔒 잠금';
        const foldBtn = document.getElementById('fa-fold');
        foldBtn.style.display = 'inline-flex';
        foldBtn.textContent = item.folded ? '↔ 펼침' : '📐 세움';
        foldBtn.classList.toggle('btn-primary', !!item.folded);
        inspectorTitleEl.textContent = '선택한 가구 속성';
        const canStore = hasStorageCapability(item);
        const underItems = canStore ? findItemsUnderStorage(plan, item) : [];
        inspectorBodyEl.innerHTML = `
          ${canStore ? '<button class="btn btn-primary btn-sm btn-block" id="ins-open-storage" style="background:#3D85A8;border-color:#3D85A8;">📦 내부 수납함 열기 (더블클릭)</button>' : ''}
          ${canStore ? `<label class="checkbox-row" style="background:#eef6fa;border-color:#bae6fd;"><span>🔄 다른 평면도와 수납 동기화</span><input type="checkbox" id="ins-storage-sync" ${isStorageSyncEnabled(item) ? 'checked' : ''} /></label>` : ''}
          ${underItems.length ? `<button class="btn btn-sm btn-block" id="ins-scoop-under" style="background:#eff6ff;border-color:#93c5fd;color:#1d4ed8;">📥 겹쳐있는 물건 ${underItems.length}개 안으로 넣기</button>` : ''}
          ${item.category === 'item' ? '<div class="setting-desc" style="background:#f1f5f9;padding:6px 8px;border-radius:6px;border:1px solid #cbd5e1;">↔ 모서리·변의 파란 핸들을 드래그해 크기를 자유롭게 조절할 수 있습니다.</div>' : ''}
          <div class="field">
            <label>가구 이름</label>
            <input type="text" id="ins-name" value="${escapeAttr(item.name)}" />
          </div>
          <div class="field-row-2">
            <div class="field">
              <label>분류 (색상)</label>
              <select id="ins-cat">
                <option value="owned" ${item.category === 'owned' ? 'selected' : ''}>기소유 (테라코타)</option>
                <option value="storage" ${item.category === 'storage' ? 'selected' : ''}>수납 (스틸블루)</option>
                <option value="item" ${item.category === 'item' ? 'selected' : ''}>물건 (크기조절)</option>
                <option value="structure" ${item.category === 'structure' ? 'selected' : ''}>구조물 (외벽/문)</option>
                <option value="space" ${item.category === 'space' ? 'selected' : ''}>공간 영역 (빈공간)</option>
                <option value="buy" ${item.category === 'buy' ? 'selected' : ''}>추가조달 (세이지그린)</option>
                <option value="discard" ${item.category === 'discard' ? 'selected' : ''}>보류 (라벤더)</option>
              </select>
            </div>
            <div class="field">
              <label>소유자</label>
              <select id="ins-owner">
                <option value="공용" ${item.owner === '공용' ? 'selected' : ''}>공용</option>
                <option value="형" ${item.owner === '형' ? 'selected' : ''}>형</option>
                <option value="름" ${item.owner === '름' ? 'selected' : ''}>름</option>
              </select>
            </div>
          </div>
          ${(() => {
            const linkedCat = (state.catalog || []).find(c => (item.catalogId && c.id === item.catalogId) || (c.name || '').trim() === (item.name || '').trim());
            const curGroup = (linkedCat && linkedCat.group) || item.group || (item.category === 'structure' ? '구조물' : '취미/기타');
            const groupOpts = ['거실', '침실', '의류', '주방', '서재/작업', '빨래', '화장실', '환경', '인테리어', '취미/기타', '물건', '구조물'];
            return `<div class="field">
              <label>카테고리 (목록 그룹)</label>
              <select id="ins-group">
                ${groupOpts.map(g => `<option value="${g}" ${curGroup === g ? 'selected' : ''}>${g}</option>`).join('')}
              </select>
            </div>`;
          })()}
          <div class="field-row-3">
            <div class="field">
              <label>가로 W (cm)</label>
              <input type="number" step="0.5" min="5" id="ins-w" value="${item.w}" ${item.sizeLocked ? 'disabled' : ''} />
            </div>
            <div class="field">
              <label>세로 D (cm)</label>
              <input type="number" step="0.5" min="5" id="ins-d" value="${item.d}" ${item.sizeLocked ? 'disabled' : ''} />
            </div>
            <div class="field">
              <label>높이 H (cm)</label>
              <input type="number" step="0.5" min="0" id="ins-h" value="${(item.h && item.h > 0) ? item.h : getEstimatedHeightCm(item)}" ${item.sizeLocked ? 'disabled' : ''} />
            </div>
          </div>
          <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin:-4px 0 8px;padding:6px 8px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;">
            <label style="display:flex;align-items:center;gap:6px;font-size:11.5px;font-weight:600;color:#334155;cursor:pointer;margin:0;" title="체크 시 가로·세로·높이·모양·메모 변경이 목록 및 모든 평면도에 자동 동기화됩니다 (붙박이·주방·신발장·창고·구조물은 기본 해제)">
              <input type="checkbox" id="ins-sync-size" ${isItemSizeSyncEnabled(item) ? 'checked' : ''} />
              <span>🔗 크기 동기화</span>
            </label>
            <button class="btn btn-sm" id="ins-sync-now" style="padding:3px 8px;font-size:11px;" title="현재 가구의 크기·모양·메모를 목록 및 다른 평면도에 즉시 일괄 적용">🔄 지금 동기화</button>
          </div>
          <div class="field">
            <label>회전 각도 (${Math.round(item.rot || 0)}°)</label>
            <input type="range" min="0" max="355" step="5" id="ins-rot-range" value="${((item.rot || 0) % 360 + 360) % 360}" />
            <div class="angle-presets">
              <button class="btn btn-sm" data-rot="0">0°</button>
              <button class="btn btn-sm" data-rot="90">90°</button>
              <button class="btn btn-sm" data-rot="180">180°</button>
              <button class="btn btn-sm" data-rot="270">270°</button>
            </div>
          </div>
          <div class="field">
            <label>앞면 / 입구 방향 (도면 기준)</label>
            ${(() => {
              const curDir = localFaceToScreenDir(getFrontSide(item), item.rot || 0);
              return `<div class="angle-presets">
                <button class="btn btn-sm ${curDir === 'up' ? 'btn-primary' : ''}" data-front-dir="up">▲ 위</button>
                <button class="btn btn-sm ${curDir === 'down' ? 'btn-primary' : ''}" data-front-dir="down">▼ 아래</button>
                <button class="btn btn-sm ${curDir === 'left' ? 'btn-primary' : ''}" data-front-dir="left">◀ 왼쪽</button>
                <button class="btn btn-sm ${curDir === 'right' ? 'btn-primary' : ''}" data-front-dir="right">▶ 오른쪽</button>
              </div>`;
            })()}
          </div>
          <div class="field-row-2">
            <div class="field">
              <label>모양</label>
              <select id="ins-shape">
                <option value="rect" ${item.shape !== 'circle' && item.shape !== 'arc' ? 'selected' : ''}>사각형</option>
                <option value="circle" ${item.shape === 'circle' ? 'selected' : ''}>원형</option>
                <option value="arc" ${item.shape === 'arc' ? 'selected' : ''}>문 사각지대 (부채꼴)</option>
              </select>
            </div>
            <div class="field">
              <label>투명도 (${Math.round((item.opacity ?? 0.88) * 100)}%)</label>
              <input type="range" min="25" max="100" id="ins-opacity" value="${Math.round((item.opacity ?? 0.88) * 100)}" />
            </div>
          </div>
          <div class="field">
            <label>메모 / 모델명</label>
            <input type="text" id="ins-note" value="${escapeAttr(item.note || '')}" placeholder="모델명, 비고 등" />
          </div>
          <label class="checkbox-row" style="${item.folded ? 'background:#eff6ff;border-color:#93c5fd;' : ''}">
            <span>${item.folded ? '📐 세움 상태 (체크 해제 시 펼침)' : '📐 접어서 세워두기 (세움)'}</span>
            <input type="checkbox" id="ins-folded" ${item.folded ? 'checked' : ''} />
          </label>
          ${item.folded ? `
          <div class="field">
            <label>세웠을 때 두께 (cm) — 원래 크기: ${item.origW}×${item.origD}cm</label>
            <input type="number" step="1" min="4" max="50" id="ins-fold-depth" value="${item.foldedDepth || 12}" />
          </div>
          ` : ''}
          <label class="checkbox-row">
            <span>겹침 허용 (선반 위 전자레인지 등)</span>
            <input type="checkbox" id="ins-overlap" ${item.allowOverlap ? 'checked' : ''} />
          </label>
          <label class="checkbox-row">
            <span>위치 잠금</span>
            <input type="checkbox" id="ins-locked" ${item.locked ? 'checked' : ''} />
          </label>
          <label class="checkbox-row">
            <span>📏 크기 잠금 (크기 조절 방지)</span>
            <input type="checkbox" id="ins-size-locked" ${item.sizeLocked ? 'checked' : ''} />
          </label>
          <div class="action-row">
            <button class="btn btn-sm" id="ins-front" style="flex:1">맨 앞으로</button>
            <button class="btn btn-sm" id="ins-back" style="flex:1">맨 뒤로</button>
          </div>
          <div class="action-row">
            <button class="btn btn-sm" id="ins-dup" style="flex:1">⧉ 복제</button>
            <button class="btn btn-danger btn-sm" id="ins-del" style="flex:1">✕ 평면도에서 빼기</button>
          </div>
        `;
        bindItemInspectorEvents(item);
        return;
      }
    }

    if (view.selectedType === 'utility' && view.selectedId) {
      const u = (plan.utilities || []).find(x => x.id === view.selectedId);
      if (u) {
        floatingActionsEl.classList.add('visible');
        document.getElementById('fa-fold').style.display = 'none';
        inspectorTitleEl.textContent = '설비 / 메모 속성';
        const isPowerUnit = (u.type || '').includes('multitap') || (u.type || '').includes('outlet') || (u.label || '').includes('멀티탭') || (u.label || '').includes('콘센트');
        const isOutletUnit = (u.type || '').includes('outlet') || (u.label || '').includes('콘센트');
        const quickPorts = isOutletUnit ? [1, 2, 3, 4, 5, 6] : [2, 3, 4, 5, 6];
        inspectorBodyEl.innerHTML = `
          <div class="field">
            <label>표시 텍스트</label>
            <input type="text" id="ins-u-label" value="${escapeAttr(u.label)}" />
          </div>
          ${isPowerUnit ? `
          <button class="btn btn-sm btn-block" id="ins-u-swap-kind" style="${isOutletUnit ? 'background:#fef9c3;border-color:#fde047;color:#854d0e;' : 'background:#ffedd5;border-color:#fdba74;color:#9a3412;'}">
            ${isOutletUnit ? '⚡ 멀티탭으로 전환' : '🔲 콘센트로 전환'}
          </button>
          <div class="field">
            <label>${isOutletUnit ? '콘센트' : '멀티탭'} 구 수 빠른 변경</label>
            <div style="display:flex;flex-wrap:wrap;gap:4px;">
              ${quickPorts.map(p => `<button class="btn btn-sm" data-uport="${p}" style="flex:1 0 38px;">${p}구</button>`).join('')}
            </div>
          </div>` : ''}
          <div class="field-row-2">
            <div class="field">
              <label>가로 (cm)</label>
              <input type="number" min="15" step="5" id="ins-u-w" value="${u.w}" />
            </div>
            <div class="field">
              <label>세로 (cm)</label>
              <input type="number" min="12" step="2" id="ins-u-d" value="${u.d}" />
            </div>
          </div>
          <div class="field">
            <label>회전 각도 (${Math.round(u.rot || 0)}°)</label>
            <div class="angle-presets">
              <button class="btn btn-sm" data-urot="0">0°</button>
              <button class="btn btn-sm" data-urot="90">90°</button>
              <button class="btn btn-sm" data-urot="180">180°</button>
              <button class="btn btn-sm" data-urot="270">270°</button>
            </div>
          </div>
          <button class="btn btn-danger btn-sm btn-block" id="ins-u-del">✕ 삭제</button>
        `;
        document.getElementById('ins-u-label').oninput = e => { u.label = e.target.value; saveToLocalStorage(); renderUtilities(); };
        const swapKindBtn = document.getElementById('ins-u-swap-kind');
        if (swapKindBtn) swapKindBtn.onclick = () => convertPowerUnitKind(u, !isOutletUnit);
        inspectorBodyEl.querySelectorAll('[data-uport]').forEach(btn => {
          btn.onclick = () => {
            const p = Number(btn.dataset.uport);
            const pref = isOutletUnit ? '콘센트' : '멀티탭';
            pushHistory();
            u.label = `${pref} (${p}구)`;
            u.type = isOutletUnit ? `outlet-${p}` : `multitap-${p}`;
            saveToLocalStorage();
            renderUtilities();
            renderInspector();
            showToast(`'${u.label}'(으)로 변경되었습니다.`);
          };
        });
        document.getElementById('ins-u-w').onchange = e => { pushHistory(); u.w = Math.max(15, Number(e.target.value) || 35); saveToLocalStorage(); renderUtilities(); };
        document.getElementById('ins-u-d').onchange = e => { pushHistory(); u.d = Math.max(12, Number(e.target.value) || 20); saveToLocalStorage(); renderUtilities(); };
        inspectorBodyEl.querySelectorAll('[data-urot]').forEach(btn => {
          btn.onclick = () => { pushHistory(); u.rot = Number(btn.dataset.urot); saveToLocalStorage(); renderUtilities(); renderInspector(); };
        });
        document.getElementById('ins-u-del').onclick = () => deleteSelected();
        return;
      }
    }

    // Nothing selected -> Summary View
    floatingActionsEl.classList.remove('visible');
    inspectorTitleEl.textContent = '현재 평면도 요약';
    const totalAreaM2 = plan.items
      .filter(it => it.category !== 'structure' && it.category !== 'space')
      .reduce((acc, it) => acc + (it.w * it.d) / 10000, 0);

    const placedIds = new Set(plan.items.map(it => it.catalogId).filter(Boolean));
    plan.items.forEach(container => {
      (container.storage?.boxes || []).forEach(b => {
        const cid = b.sourceItem?.catalogId || b.catalogId;
        if (cid) placedIds.add(cid);
      });
    });

    // Consistent denominator across ALL floor plans (owned + storage + item + buy, excluding structure/discard)
    const myCatalog = state.catalog.filter(c => c.category === 'owned' || c.category === 'storage' || c.category === 'item' || c.category === 'buy');
    const myPlacedCount = myCatalog.filter(c => placedIds.has(c.id)).length;
    const myUnplacedList = myCatalog.filter(c => !placedIds.has(c.id));
    const myUnplacedCount = myUnplacedList.length;
    const buyPlacedList = plan.items.filter(it => it.category === 'buy');
    const buyPlacedCount = buyPlacedList.length;

    // Count power strips (멀티탭) by 2/3/4/5/6구 on current floor plan
    const mtCounts = { 2: { n: 0, used: 0 }, 3: { n: 0, used: 0 }, 4: { n: 0, used: 0 }, 5: { n: 0, used: 0 }, 6: { n: 0, used: 0 }, other: { n: 0, used: 0 } };
    let mtTotal = 0;
    (plan.utilities || []).forEach(u => {
      const lbl = u.label || '';
      const isMt = (u.type || '').includes('multitap') || lbl.includes('멀티탭');
      if (!isMt) return;
      const pi = getUtilityPortInfo(plan, u);
      const mp = pi ? pi.maxPorts : 0;
      const used = pi ? pi.usedPorts : 0;
      if ([2, 3, 4, 5, 6].includes(mp)) {
        mtCounts[mp].n += 1;
        mtCounts[mp].used += used;
      } else {
        mtCounts.other.n += 1;
        mtCounts.other.used += used;
      }
      mtTotal += 1;
    });

    const mtRowsHtml = [2, 3, 4, 5, 6].map(gu => {
      const info = mtCounts[gu];
      const activeStyle = info.n > 0 ? 'background:#fefce8;border-color:#fde047;color:#1e293b;' : 'background:#f8fafc;border-color:var(--border);color:var(--text-light);';
      return `
        <div style="display:flex;align-items:center;justify-content:space-between;padding:4px 8px;border:1px solid;border-radius:6px;font-size:11.5px;${activeStyle}">
          <span style="font-weight:700;">⚡ ${gu}구 멀티탭</span>
          <span><strong>${info.n}개</strong>${info.n > 0 ? ` <span style="font-size:10.5px;color:#64748b;">(${info.used}/${info.n * gu}구)</span>` : ''}</span>
        </div>
      `;
    }).join('') + (mtCounts.other.n > 0 ? `
      <div style="display:flex;align-items:center;justify-content:space-between;padding:4px 8px;border:1px solid var(--border);border-radius:6px;font-size:11.5px;background:#f8fafc;">
        <span style="font-weight:600;">⚡ 기타 멀티탭</span>
        <span><strong>${mtCounts.other.n}개</strong></span>
      </div>
    ` : '');

    inspectorBodyEl.innerHTML = `
      <div class="setting-card">
        <div class="setting-title">${plan.name}</div>
        <div class="setting-desc">${plan.subtitle || '도면 축척: 1cm = ' + plan.pxPerCm.toFixed(3) + 'px'}</div>
      </div>
      <div class="stat-grid">
        <div class="stat-box">
          <div class="stat-value">${myPlacedCount} / ${myCatalog.length}</div>
          <div class="stat-label">보유 가구 배치</div>
        </div>
        <div class="stat-box">
          <div class="stat-value">${totalAreaM2.toFixed(1)}㎡</div>
          <div class="stat-label">가구 바닥 면적</div>
        </div>
        <div class="stat-box" id="stat-btn-buy" style="cursor:pointer;transition:border-color 0.12s;" title="클릭하여 추가 조달 배치 목록 보기">
          <div class="stat-value" style="color:#489B75">${buyPlacedCount}개</div>
          <div class="stat-label">추가 조달(미조달) ▾</div>
        </div>
        <div class="stat-box" id="stat-btn-unplaced" style="cursor:pointer;transition:border-color 0.12s;" title="클릭하여 미배치 보유 가구 목록 보기">
          <div class="stat-value" style="color:${myUnplacedCount > 0 ? '#d97706' : '#16a34a'}">${myUnplacedCount}개</div>
          <div class="stat-label">미배치 보유 가구 ▾</div>
        </div>
      </div>
      <div id="stat-detail-drawer" style="display:none;" class="setting-card"></div>
      <div class="setting-card">
        <div class="setting-title" style="display:flex;justify-content:space-between;align-items:center;">
          <span>⚡ 멀티탭 사용 현황</span>
          <span style="font-size:11px;color:#b45309;background:#fef3c7;padding:1px 7px;border-radius:999px;">총 ${mtTotal}개</span>
        </div>
        <div style="display:flex;flex-direction:column;gap:4px;">
          ${mtRowsHtml}
        </div>
      </div>
      <div class="setting-card">
        <div class="setting-title">색상 범례</div>
        <div class="legend-list">
          ${Object.values(window.CATEGORIES).map(c => `
            <div class="legend-item" style="background:${c.bg};border:1px solid ${c.color}33;padding:5px 8px;border-radius:6px;">
              <span class="legend-swatch" style="background:${c.color};border-radius:50%;width:11px;height:11px;"></span>
              <span style="font-weight:600;color:#1e293b;">${c.label}</span>
            </div>
          `).join('')}
        </div>
      </div>
      <div class="setting-card">
        <div class="setting-title">빠른 사용 팁</div>
        <div class="setting-desc">
          • 왼쪽 목록에서 가구를 <strong>클릭하거나 드래그</strong>해 도면에 배치하세요.<br/>
          • 가구 선택 후 <strong>R 키</strong>로 90° 회전, <strong>방향키</strong>로 1cm 미세 이동!<br/>
          • <strong>줄자(M)</strong>로 통로 폭이나 벽면 길이를 바로 재보세요.<br/>
          • 모든 작업은 브라우저에 <strong>자동 저장</strong>됩니다.
        </div>
      </div>
    `;

    // Interactive expandable lists for 미배치 보유 가구 & 추가 조달(미조달)
    const drawer = document.getElementById('stat-detail-drawer');
    const unplacedBtn = document.getElementById('stat-btn-unplaced');
    const buyBtn = document.getElementById('stat-btn-buy');
    let openDrawerKind = null;

    const showStatDrawer = (kind) => {
      if (openDrawerKind === kind) {
        openDrawerKind = null;
        drawer.style.display = 'none';
        unplacedBtn.style.borderColor = '';
        buyBtn.style.borderColor = '';
        return;
      }
      openDrawerKind = kind;
      unplacedBtn.style.borderColor = kind === 'unplaced' ? '#d97706' : '';
      buyBtn.style.borderColor = kind === 'buy' ? '#489B75' : '';
      drawer.style.display = 'flex';

      if (kind === 'unplaced') {
        drawer.innerHTML = `
          <div class="setting-title" style="color:#b45309;">🟠 미배치 보유 가구 (${myUnplacedList.length}개)</div>
          ${myUnplacedList.length === 0
            ? '<div class="setting-desc">모든 보유 가구가 배치되었습니다!</div>'
            : myUnplacedList.map(c => {
              const isBuy = c.category === 'buy';
              const hDisp = (c.h && c.h > 0) ? c.h : getEstimatedHeightCm(c);
              return `
              <button class="btn btn-sm" data-place-cid="${c.id}" style="justify-content:space-between;width:100%;font-weight:500;${isBuy ? 'border-color:#86efac;background:#f0fdf4;' : ''}">
                <span><strong style="${isBuy ? 'color:#15803d;' : ''}">${escapeAttr(c.name)}</strong> <span style="color:${isBuy ? '#16a34a' : 'var(--text-muted)'};font-size:10.5px;">${c.w}×${c.d}×${hDisp}</span></span>
                <span style="color:${isBuy ? '#15803d' : 'var(--primary)'};font-weight:700;">+ 배치</span>
              </button>
            `;
            }).join('')}
        `;
        drawer.querySelectorAll('[data-place-cid]').forEach(b => {
          b.onclick = () => {
            const catItem = state.catalog.find(c => c.id === b.dataset.placeCid);
            if (catItem) placeCatalogItem(catItem);
          };
        });
      } else {
        drawer.innerHTML = `
          <div class="setting-title" style="color:#15803d;">🟢 추가 조달(미조달) 배치 (${buyPlacedList.length}개)</div>
          ${buyPlacedList.length === 0
            ? '<div class="setting-desc">이 평면도에 배치된 추가 조달 가구가 없습니다.</div>'
            : buyPlacedList.map(it => `
              <button class="btn btn-sm" data-focus-iid="${it.id}" style="justify-content:space-between;width:100%;font-weight:500;">
                <span><strong>${escapeAttr(it.name)}</strong> <span style="color:var(--text-muted);font-size:10.5px;">${it.w}×${it.d}</span></span>
                <span style="color:#15803d;font-weight:700;">선택</span>
              </button>
            `).join('')}
        `;
        drawer.querySelectorAll('[data-focus-iid]').forEach(b => {
          b.onclick = () => {
            view.selectedType = 'item';
            view.selectedId = b.dataset.focusIid;
            view.selectedIds = [b.dataset.focusIid];
            renderCanvas();
            renderInspector();
          };
        });
      }
    };

    unplacedBtn.onclick = () => showStatDrawer('unplaced');
    buyBtn.onclick = () => showStatDrawer('buy');
  }

  function escapeAttr(str) {
    return String(str).replace(/"/g, '&quot;').replace(/</g, '&lt;');
  }

  function bindItemInspectorEvents(item) {
    const updateAndSave = (recordHist = false) => {
      if (recordHist) pushHistory();
      saveToLocalStorage();
      renderItems();
      renderCatalog();
    };

    const openStBtn = document.getElementById('ins-open-storage');
    if (openStBtn) openStBtn.onclick = () => openStorageModal(item);
    const syncStChk = document.getElementById('ins-storage-sync');
    if (syncStChk) {
      syncStChk.onchange = e => {
        item.storageSync = e.target.checked;
        if (item.storageSync && item.storage) {
          const n = syncStorageAcrossPlans(item);
          showToast(n > 0 ? `동기화 켜짐 · 다른 평면도 ${n}곳에 수납 내용을 반영했습니다.` : '다른 평면도와 수납 동기화가 켜졌습니다.');
        } else {
          showToast('이 수납함은 현재 평면도에서만 독립적으로 관리됩니다.');
        }
        saveToLocalStorage();
      };
    }
    const scoopBtn = document.getElementById('ins-scoop-under');
    if (scoopBtn) {
      scoopBtn.onclick = () => {
        const plan = activePlan();
        const under = findItemsUnderStorage(plan, item);
        if (!under.length) return;
        pushHistory();
        ensureStorageData(item);
        under.forEach(u => {
          storeItemInsideContainer(plan, u, item);
        });
        showToast(`겹쳐있던 물건 ${under.length}개를 '${item.name}' 안으로 모두 넣었습니다!`);
      };
    }
    const NON_SYNC_NAME_CAT_IDS = new Set([
      'f-obj-free', 'f-obj-box', 'f-door-arc', 'f-ext-wall', 'f-door-panel',
      'f-bath-tub', 'f-bath-toilet', 'f-bath-sink'
    ]);

    function syncItemNameAcrossPlans(item, oldName, newName) {
      const trimmed = (newName || '').trim();
      if (!trimmed) return 0;
      const cid = item.catalogId;
      if (cid && NON_SYNC_NAME_CAT_IDS.has(cid)) return 0;

      let updatedCount = 0;
      if (cid) {
        const catEntry = (state.catalog || []).find(c => c.id === cid);
        if (catEntry && catEntry.name !== newName) {
          catEntry.name = newName;
        }
      }
      (state.plans || []).forEach(p => {
        (p.items || []).forEach(other => {
          const isMatch = cid
            ? (other.catalogId === cid)
            : (oldName && other.name === oldName);
          if (other.id !== item.id && isMatch && other.name !== newName) {
            other.name = newName;
            updatedCount++;
          }
          // Also sync items stored inside storage cabinets
          if (other.storage && Array.isArray(other.storage.boxes)) {
            other.storage.boxes.forEach(b => {
              const bCid = b.sourceItem?.catalogId || b.catalogId;
              const boxMatch = cid ? (bCid === cid) : (oldName && b.name === oldName);
              if (boxMatch && b.name !== newName) {
                b.name = newName;
                if (b.sourceItem) b.sourceItem.name = newName;
                updatedCount++;
              }
            });
          }
        });
      });
      return updatedCount;
    }

    document.getElementById('ins-name').oninput = e => {
      const oldName = item.name;
      const newName = e.target.value;
      item.name = newName;
      syncItemNameAcrossPlans(item, oldName, newName);
      updateAndSave(false);
      renderCatalog();
    };
    document.getElementById('ins-cat').onchange = e => {
      item.category = e.target.value;
      syncBoxCategoryToCatalog(item, e.target.value);
      updateAndSave(true);
      renderCatalog();
      renderInspector();
    };
    document.getElementById('ins-owner').onchange = e => {
      item.owner = e.target.value;
      const cid = item.catalogId || '';
      const nm = (item.name || '').trim();
      const ce = (state.catalog || []).find(c => (cid && c.id === cid) || (nm && (c.name || '').trim() === nm));
      if (ce) ce.owner = item.owner;
      if (isItemSizeSyncEnabled(item)) syncItemPropsAcrossPlans(item, false);
      updateAndSave(true);
      renderCatalog();
    };
    const insGroupEl = document.getElementById('ins-group');
    if (insGroupEl) {
      insGroupEl.onchange = e => {
        const newGroup = e.target.value;
        item.group = newGroup;
        const cid = item.catalogId || '';
        const nm = (item.name || '').trim();
        const catEntry = (state.catalog || []).find(c => (cid && c.id === cid) || (nm && (c.name || '').trim() === nm));
        if (catEntry) {
          catEntry.group = newGroup;
        }
        (state.plans || []).forEach(p => {
          (p.items || []).forEach(it => {
            if (cid ? (it.catalogId === cid) : (nm && (it.name || '').trim() === nm)) {
              it.group = newGroup;
            }
          });
        });
        updateAndSave(true);
        renderCatalog();
        showToast(`📂 '${item.name}' 카테고리가 [${newGroup}](으)로 변경되었습니다.`);
      };
    }
    document.getElementById('ins-w').oninput = e => {
      if (item.sizeLocked) return;
      const v = Number(e.target.value);
      if (v >= 5) {
        item.w = v;
        syncStorageFromItem(item);
        if (isItemSizeSyncEnabled(item)) syncItemPropsAcrossPlans(item, false);
        saveToLocalStorage();
        renderItems();
        renderCatalog();
      }
    };
    document.getElementById('ins-d').oninput = e => {
      if (item.sizeLocked) return;
      const v = Number(e.target.value);
      if (v >= 5) {
        item.d = v;
        syncStorageFromItem(item);
        if (isItemSizeSyncEnabled(item)) syncItemPropsAcrossPlans(item, false);
        saveToLocalStorage();
        renderItems();
        renderCatalog();
      }
    };
    document.getElementById('ins-h').oninput = e => {
      if (item.sizeLocked) return;
      const v = Number(e.target.value);
      if (v >= 0) {
        item.h = v;
        syncStorageFromItem(item);
        if (isItemSizeSyncEnabled(item)) syncItemPropsAcrossPlans(item, false);
        saveToLocalStorage();
        renderCatalog();
      }
    };
    document.getElementById('ins-w').onchange = e => {
      if (item.sizeLocked) return;
      item.w = Math.max(5, Number(e.target.value) || item.w);
      syncStorageFromItem(item);
      if (isItemSizeSyncEnabled(item)) syncItemPropsAcrossPlans(item, false);
      updateAndSave(true);
      renderCatalog();
    };
    document.getElementById('ins-d').onchange = e => {
      if (item.sizeLocked) return;
      item.d = Math.max(5, Number(e.target.value) || item.d);
      syncStorageFromItem(item);
      if (isItemSizeSyncEnabled(item)) syncItemPropsAcrossPlans(item, false);
      updateAndSave(true);
      renderCatalog();
    };
    document.getElementById('ins-h').onchange = e => {
      if (item.sizeLocked) return;
      item.h = Math.max(0, Number(e.target.value) || 0);
      syncStorageFromItem(item);
      if (isItemSizeSyncEnabled(item)) syncItemPropsAcrossPlans(item, false);
      updateAndSave(true);
      renderCatalog();
    };
    const syncSizeChk = document.getElementById('ins-sync-size');
    if (syncSizeChk) {
      syncSizeChk.onchange = e => {
        item.syncSize = e.target.checked;
        saveToLocalStorage();
        showToast(e.target.checked ? `🔗 '${item.name}' 크기 동기화 ON` : `🔗 '${item.name}' 크기 동기화 OFF (이 평면도만 개별 크기)`);
      };
    }
    const syncNowBtn = document.getElementById('ins-sync-now');
    if (syncNowBtn) {
      syncNowBtn.onclick = () => {
        pushHistory();
        const cnt = syncItemPropsAcrossPlans(item, true);
        saveToLocalStorage();
        renderAll();
        showToast(`🔄 '${item.name}' (${item.w}×${item.d}${item.h ? '×H' + item.h : ''}cm) 목록 및 다른 평면도 ${cnt}곳 동기화 완료!`);
      };
    }
    document.getElementById('ins-shape').onchange = e => {
      item.shape = e.target.value;
      const cid = item.catalogId || '';
      const nm = (item.name || '').trim();
      const ce = (state.catalog || []).find(c => (cid && c.id === cid) || (nm && (c.name || '').trim() === nm));
      if (ce) ce.shape = item.shape;
      if (isItemSizeSyncEnabled(item)) syncItemPropsAcrossPlans(item, false);
      updateAndSave(true);
      renderCatalog();
    };
    document.getElementById('ins-note').oninput = e => {
      item.note = e.target.value;
      const cid = item.catalogId || '';
      const nm = (item.name || '').trim();
      const ce = (state.catalog || []).find(c => (cid && c.id === cid) || (nm && (c.name || '').trim() === nm));
      if (ce) ce.note = item.note;
      if (isItemSizeSyncEnabled(item)) syncItemPropsAcrossPlans(item, false);
      updateAndSave(false);
      renderCatalog();
    };
    document.getElementById('ins-folded').onchange = e => { toggleFoldItem(item, e.target.checked); };
    const foldDepthEl = document.getElementById('ins-fold-depth');
    if (foldDepthEl) {
      foldDepthEl.onchange = e => {
        const val = Math.max(4, Math.min(50, Number(e.target.value) || 12));
        pushHistory();
        item.foldedDepth = val;
        item.d = val;
        saveToLocalStorage();
        renderItems();
        renderInspector();
      };
    }
    document.getElementById('ins-overlap').onchange = e => { item.allowOverlap = e.target.checked; updateAndSave(true); };
    document.getElementById('ins-locked').onchange = e => { item.locked = e.target.checked; updateAndSave(true); renderInspector(); };
    const sizeLockedEl = document.getElementById('ins-size-locked');
    if (sizeLockedEl) {
      sizeLockedEl.onchange = e => {
        item.sizeLocked = e.target.checked;
        updateAndSave(true);
        renderInspector();
        showToast(e.target.checked ? `📏 '${item.name}' 크기 잠금됨 (이동·회전은 가능)` : `📏 '${item.name}' 크기 잠금 해제됨`);
      };
    }

    const rotRange = document.getElementById('ins-rot-range');
    rotRange.oninput = e => {
      item.rot = Number(e.target.value);
      rotRange.previousElementSibling.textContent = `회전 각도 (${item.rot}°)`;
      renderItems();
    };
    rotRange.onchange = () => { pushHistory(); saveToLocalStorage(); };

    inspectorBodyEl.querySelectorAll('[data-rot]').forEach(btn => {
      btn.onclick = () => {
        pushHistory();
        item.rot = Number(btn.dataset.rot);
        saveToLocalStorage();
        renderItems();
        renderInspector();
      };
    });

    inspectorBodyEl.querySelectorAll('[data-front-dir]').forEach(btn => {
      btn.onclick = () => {
        pushHistory();
        const newFront = screenDirToLocalFace(btn.dataset.frontDir, item.rot || 0);
        item.frontSide = newFront;
        // Sync local frontSide across master catalog & other floor plans (skip built-in/generic items)
        const cid = item.catalogId;
        const nm = (item.name || '').trim();
        const skipFrontSync = (cid && NON_SYNC_NAME_CAT_IDS.has(cid)) || nm.includes('주방') || nm.includes('창고');
        let synced = 0;
        if (!skipFrontSync) {
          if (cid) {
            const catEntry = (state.catalog || []).find(c => c.id === cid);
            if (catEntry) catEntry.frontSide = newFront;
          }
          const srcWide = item.w >= item.d;
          (state.plans || []).forEach(p => {
            (p.items || []).forEach(other => {
              if (other.id === item.id) return;
              const isMatch = cid ? (other.catalogId === cid) : (nm && (other.name || '').trim() === nm);
              if (isMatch && ((other.w >= other.d) === srcWide || Math.abs(other.w - other.d) <= 4)) {
                other.frontSide = newFront;
                synced++;
              }
            });
          });
        }
        saveToLocalStorage();
        renderItems();
        renderInspector();
        if (synced > 0) showToast(`'${item.name}' 앞면 방향이 다른 평면도(${synced}곳)에도 동기화되었습니다.`);
      };
    });

    const opRange = document.getElementById('ins-opacity');
    opRange.oninput = e => {
      item.opacity = Number(e.target.value) / 100;
      opRange.previousElementSibling.textContent = `투명도 (${e.target.value}%)`;
      renderItems();
    };
    opRange.onchange = () => saveToLocalStorage();

    document.getElementById('ins-front').onclick = () => {
      const plan = activePlan();
      const idx = plan.items.findIndex(x => x.id === item.id);
      if (idx >= 0) {
        pushHistory();
        plan.items.push(plan.items.splice(idx, 1)[0]);
        saveToLocalStorage();
        renderItems();
      }
    };
    document.getElementById('ins-back').onclick = () => {
      const plan = activePlan();
      const idx = plan.items.findIndex(x => x.id === item.id);
      if (idx >= 0) {
        pushHistory();
        plan.items.unshift(plan.items.splice(idx, 1)[0]);
        saveToLocalStorage();
        renderItems();
      }
    };
    document.getElementById('ins-dup').onclick = () => duplicateSelected();
    document.getElementById('ins-del').onclick = () => deleteSelected();
  }

  function renderCanvas() {
    renderFloorplan();
    renderGrid();
    renderItems();
    renderWires();
    renderUtilities();
    renderRulers();
    updateViewportTransform();
  }

  function renderAll() {
    renderPlanTabs();
    renderCanvas();
    renderCatalog();
    renderPlanSettings();
    renderInspector();
    updateToggleButtons();
  }

  function updateToggleButtons() {
    document.getElementById('toggle-grid').classList.toggle('toggle-on', state.settings.showGrid);
    document.getElementById('toggle-snap').classList.toggle('toggle-on', state.settings.snapEnabled);
    document.getElementById('toggle-overlap').classList.toggle('toggle-on', state.settings.checkOverlap);
    const utilBtn = document.getElementById('toggle-utils');
    utilBtn.classList.toggle('toggle-on', state.settings.showUtilities);
    utilBtn.textContent = state.settings.showUtilities ? '👁 콘센트·설비' : '🙈 설비 숨김';
    const intBtn = document.getElementById('toggle-interior');
    if (intBtn) intBtn.classList.toggle('toggle-on', !!state.settings.interiorView);
    const visChk = document.getElementById('toggle-utility-visible');
    if (visChk) visChk.checked = !!state.settings.showUtilities;
    const symChk = document.getElementById('toggle-utility-symbol');
    if (symChk) symChk.checked = !!state.settings.utilitySymbolMode;
    syncShortcutLabels();
  }

  function getShortcuts() {
    if (!state.settings.shortcuts) state.settings.shortcuts = { ...DEFAULT_SHORTCUTS };
    return state.settings.shortcuts;
  }

  function syncShortcutLabels() {
    const sc = getShortcuts();
    const K = k => (sc[k] || '').toUpperCase();
    document.getElementById('tool-select').title = `선택 및 이동 (${K('select')})`;
    document.getElementById('tool-pan').title = `화면 이동 (${K('pan')} 또는 Space+드래그)`;
    document.getElementById('tool-ruler').title = `거리 측정 줄자 (${K('ruler')})`;
    document.getElementById('tool-wire').title = `콘센트 → 멀티탭 → 가구 연결선 (${K('wire')})`;
    document.getElementById('tool-calibrate').title = `도면 축척 2-클릭 보정 (${K('calibrate')})`;
    document.getElementById('fa-rotate').title = `90° 회전 (${K('rotate')})`;
    document.getElementById('fa-fold').title = `세움 / 펼침 (${K('fold')})`;
    document.getElementById('fa-lock').title = `위치 잠금 / 해제 (${K('lock')})`;
    document.getElementById('btn-zoom-fit').title = `도면을 현재 화면 크기에 자동 맞춤 (${K('fit')})`;
    const btn3d = document.getElementById('btn-3d-view');
    if (btn3d) btn3d.title = `현재 배치를 3D 입체 뷰로 보기 (${K('view3d')})`;

    const hud = document.getElementById('shortcut-hud');
    if (hud) {
      hud.innerHTML = `
        <span><span class="kbd">${K('select')}</span> 선택</span>
        <span><span class="kbd">${K('pan')}</span> 이동</span>
        <span><span class="kbd">${K('ruler')}</span> 줄자</span>
        <span><span class="kbd">${K('wire')}</span> 연결선</span>
        <span><span class="kbd">${K('rotate')}</span> 회전</span>
        <span><span class="kbd">${K('fold')}</span> 세움</span>
        <span><span class="kbd">${K('lock')}</span> 잠금</span>
        <span><span class="kbd">${K('overlap')}</span> 겹침</span>
        <span><span class="kbd">${K('extend')}</span> 자동맞춤</span>
        <span><span class="kbd">${K('view3d')}</span> 3D뷰</span>
        <span><span class="kbd">↑↓←→</span> 1cm</span>
      `;
    }
  }

  let listeningShortcutAction = null;

  function renderShortcutsModal() {
    const sc = getShortcuts();
    const listEl = document.getElementById('shortcuts-list');
    listEl.innerHTML = '';
    Object.keys(SHORTCUT_LABELS).forEach(action => {
      const isListening = listeningShortcutAction === action;
      const row = document.createElement('div');
      row.className = 'checkbox-row';
      row.style.cursor = 'default';
      row.innerHTML = `
        <span>${SHORTCUT_LABELS[action]}</span>
        <button class="btn btn-sm ${isListening ? 'btn-primary' : ''}" data-sc-action="${action}" style="min-width:86px;">
          ${isListening ? '키 입력...' : (sc[action] || '').toUpperCase()}
        </button>
      `;
      row.querySelector('button').onclick = () => {
        listeningShortcutAction = isListening ? null : action;
        renderShortcutsModal();
      };
      listEl.appendChild(row);
    });
  }

  // ==================== ITEM OPERATIONS ====================
  function placeCatalogItem(catItem, customCmPos = null) {
    const plan = activePlan();
    if (!plan) return;
    if (plan.needsCalibration) {
      setMode('calibrate');
      showToast('📐 먼저 도면의 축척 보정을 완료한 뒤 가구를 배치해 주세요!');
      return;
    }
    pushHistory();

    let pos = customCmPos;
    if (!pos) {
      const rect = svg.getBoundingClientRect();
      const centerW = screenToWorld(rect.left + rect.width / 2, rect.top + rect.height / 2);
      pos = worldToCm(centerW.x, centerW.y, plan);
      // Cascade offset so consecutive clicks don't stack on the exact same spot
      const maxTries = 24;
      for (let t = 0; t < maxTries; t++) {
        const candX = Math.round(pos.x + (t % 5) * 45 - 90);
        const candY = Math.round(pos.y + Math.floor(t / 5) * 45 - 60);
        const nearExisting = plan.items.some(it => Math.hypot(it.x - candX, it.y - candY) < 35);
        if (!nearExisting) {
          pos = { x: candX, y: candY };
          break;
        }
      }
    }

    const newItem = {
      id: uid('it'),
      catalogId: catItem.id,
      name: catItem.name,
      w: catItem.w,
      d: catItem.d,
      h: catItem.h || 0,
      owner: catItem.owner || '공용',
      category: catItem.category || 'owned',
      shape: catItem.shape || 'rect',
      note: catItem.note || '',
      x: Math.round(pos.x),
      y: Math.round(pos.y),
      rot: 0,
      opacity: 0.88,
      allowOverlap: catItem.name.includes('전자레인지') || catItem.name.includes('티비'),
      locked: false,
      ...(catItem.frontSide ? { frontSide: catItem.frontSide } : {}),
      ...(catItem.savedStorage ? { storage: deepClone(catItem.savedStorage) } : {}),
    };

    plan.items.push(newItem);
    view.selectedType = 'item';
    view.selectedId = newItem.id;
    saveToLocalStorage();
    renderItems();
    renderCatalog();
    renderInspector();
    showToast(`'${newItem.name}' 배치됨`);
  }

  function placeUtility(preset, customCmPos = null) {
    const plan = activePlan();
    if (!plan) return;
    pushHistory();
    let pos = customCmPos;
    if (!pos) {
      const rect = svg.getBoundingClientRect();
      const centerW = screenToWorld(rect.left + rect.width / 2, rect.top + rect.height / 2);
      pos = worldToCm(centerW.x, centerW.y, plan);
    }

    if (!plan.utilities) plan.utilities = [];
    const u = {
      id: uid('ut'),
      type: preset.type,
      label: preset.label,
      w: preset.w,
      d: preset.d,
      color: preset.color,
      text: preset.text,
      x: Math.round(pos.x),
      y: Math.round(pos.y),
      rot: 0,
    };
    plan.utilities.push(u);
    state.settings.showUtilities = true;
    view.selectedType = 'utility';
    view.selectedId = u.id;
    saveToLocalStorage();
    updateToggleButtons();
    renderUtilities();
    renderInspector();
    showToast(`'${u.label}' 추가됨`);
  }

  function stageEssentialFurniture() {
    const plan = activePlan();
    if (!plan) return;
    const placedIds = new Set(plan.items.map(it => it.catalogId));
    const essentialGroups = ['대형 가구', '가전', '거실/식탁', '책상/의자', '수납'];
    const toPlace = state.catalog.filter(c =>
      (c.category === 'owned' || c.category === 'storage') &&
      essentialGroups.includes(c.group) &&
      !placedIds.has(c.id)
    );
    if (toPlace.length === 0) {
      showToast('주요 가구가 이미 모두 배치되어 있습니다!');
      return;
    }

    pushHistory();
    // Arrange neatly to the right of the floor plan
    const startXCm = (plan.imgWidth / plan.pxPerCm) + 120;
    let curX = startXCm;
    let curY = 80;
    let rowMaxH = 0;
    const maxRowW = 620;

    toPlace.forEach(c => {
      if (curX - startXCm + c.w > maxRowW && rowMaxH > 0) {
        curX = startXCm;
        curY += rowMaxH + 35;
        rowMaxH = 0;
      }
      plan.items.push({
        id: uid('it'),
        catalogId: c.id,
        name: c.name,
        w: c.w,
        d: c.d,
        h: c.h || 0,
        owner: c.owner || '공용',
        category: c.category,
        shape: c.shape || 'rect',
        note: c.note || '',
        x: Math.round(curX + c.w / 2),
        y: Math.round(curY + c.d / 2),
        rot: 0,
        opacity: 0.88,
        allowOverlap: c.name.includes('전자레인지') || c.name.includes('티비'),
        locked: false,
      });
      curX += c.w + 25;
      rowMaxH = Math.max(rowMaxH, c.d);
    });

    saveToLocalStorage();
    renderAll();
    showToast(`주요 가구 ${toPlace.length}개를 도면 오른쪽에 꺼내놓았습니다.`);
  }

  function isDefaultSizeSyncable(item) {
    if (!item) return false;
    if (item.category === 'structure' || item.category === 'space') return false;
    const cid = item.catalogId || item.id || '';
    if (cid === 'f-obj-free' || cid === 'f-obj-box') return false;
    const nm = (item.name || '').trim();
    if (/붙박이|주방|신발장|창고/.test(nm)) return false;
    return true;
  }

  function isItemSizeSyncEnabled(item) {
    if (!item) return false;
    if (typeof item.syncSize === 'boolean') return item.syncSize;
    return isDefaultSizeSyncable(item);
  }

  function syncItemPropsAcrossPlans(srcItem, forceSync = false) {
    if (!srcItem) return 0;
    if (!forceSync && !isItemSizeSyncEnabled(srcItem)) return 0;
    const cid = srcItem.catalogId || '';
    const nm = (srcItem.name || '').trim();
    const targetW = srcItem.folded && srcItem.origW ? srcItem.origW : srcItem.w;
    const targetD = srcItem.folded && srcItem.origD ? srcItem.origD : srcItem.d;
    const targetH = srcItem.h || 0;

    // 1) Update master catalog entry
    if (cid) {
      const catEntry = (state.catalog || []).find(c => c.id === cid);
      if (catEntry) {
        catEntry.w = targetW;
        catEntry.d = targetD;
        catEntry.h = targetH;
        catEntry.shape = srcItem.shape;
        catEntry.owner = srcItem.owner;
        catEntry.category = srcItem.category;
        catEntry.note = srcItem.note || '';
      }
    }

    // 2) Update matching items across all floor plans
    let syncedCount = 0;
    (state.plans || []).forEach(p => {
      (p.items || []).forEach(it => {
        if (it === srcItem) return;
        const match = cid ? (it.catalogId === cid) : ((it.name || '').trim() === nm);
        if (!match) return;
        if (it.sizeLocked) return;
        if (!forceSync && !isItemSizeSyncEnabled(it)) return;
        if (it.folded) {
          it.origW = targetW;
          it.origD = targetD;
        } else {
          it.w = targetW;
          it.d = targetD;
        }
        it.h = targetH;
        it.shape = srcItem.shape;
        it.owner = srcItem.owner;
        it.category = srcItem.category;
        it.note = srcItem.note || '';
        syncStorageFromItem(it);
        syncedCount++;
      });
    });
    return syncedCount;
  }

  // Auto-fit selected item along its long screen axis against neighboring walls/items:
  // - If overlapping a neighbor, TRIM back so it fits flush without overlap.
  // - If within maxAddCm (50cm) of a neighbor, EXPAND flush to meet it without overlap.
  function extendSelectedWithoutOverlap(maxAddCm = 50) {
    const plan = activePlan();
    if (!plan || view.selectedType !== 'item' || !view.selectedId) return;
    const item = plan.items.find(x => x.id === view.selectedId);
    if (!item) return;
    if (item.locked || item.sizeLocked) {
      showToast('위치 잠금 또는 크기 잠금 상태인 항목은 크기를 조절할 수 없습니다.');
      return;
    }

    const b = getItemAABB(item);
    const isHoriz = b.w >= b.h;
    const curMin = isHoriz ? b.minX : b.minY;
    const curMax = isHoriz ? b.maxX : b.maxY;
    const curCenter = (curMin + curMax) / 2;

    const others = plan.items.filter(o =>
      o.id !== item.id &&
      o.category !== 'space' &&
      o.shape !== 'arc' &&
      !(o.name || '').includes('문 사각지대')
    );

    const padCross = 1.0; // ignore grazing perpendicular touches
    const gapMargin = 0.2; // 0.2cm clearance so zero overlap
    let negEdge = -Infinity;
    let posEdge = Infinity;

    others.forEach(o => {
      const ob = getItemAABB(o);
      if (isHoriz) {
        if (ob.maxY <= b.minY + padCross || ob.minY >= b.maxY - padCross) return;
      } else {
        if (ob.maxX <= b.minX + padCross || ob.minX >= b.maxX - padCross) return;
      }
      const oMin = isHoriz ? ob.minX : ob.minY;
      const oMax = isHoriz ? ob.maxX : ob.maxY;
      const oCenter = (oMin + oMax) / 2;

      // Neighbor on negative (left/top) side — includes both nearby and currently overlapping neighbors!
      if (oCenter < curCenter && oMax < curMax - 1) {
        if (oMax > negEdge) negEdge = oMax;
      }
      // Neighbor on positive (right/bottom) side — includes both nearby and currently overlapping neighbors!
      if (oCenter > curCenter && oMin > curMin + 1) {
        if (oMin < posEdge) posEdge = oMin;
      }
    });

    let newMin = curMin;
    let newMax = curMax;

    if (Number.isFinite(negEdge)) {
      const targetMin = negEdge + gapMargin;
      if (targetMin > curMin) {
        // Overlapping on negative side -> trim back flush!
        newMin = targetMin;
      } else if (curMin - targetMin <= maxAddCm) {
        // Gap within 50cm on negative side -> expand flush!
        newMin = targetMin;
      }
    }

    if (Number.isFinite(posEdge)) {
      const targetMax = posEdge - gapMargin;
      if (targetMax < curMax) {
        // Overlapping on positive side -> trim back flush!
        newMax = targetMax;
      } else if (targetMax - curMax <= maxAddCm) {
        // Gap within 50cm on positive side -> expand flush!
        newMax = targetMax;
      }
    }

    if (newMax - newMin < 5) {
      showToast(`'${item.name}' 인접 구조물 사이 공간이 너무 좁아 자동 맞춤할 수 없습니다.`);
      return;
    }

    const oldLen = curMax - curMin;
    const newLen = newMax - newMin;
    const deltaLen = newLen - oldLen;
    const newCenter = (newMin + newMax) / 2;
    const deltaCenter = newCenter - curCenter;

    if (Math.abs(deltaLen) < 0.2 && Math.abs(deltaCenter) < 0.2) {
      showToast(`'${item.name}' 이미 인접 구조물과 겹치지 않게 딱 맞거나 50cm 이내 대상이 없습니다.`);
      return;
    }

    pushHistory();
    const r1 = v => Math.round(v * 10) / 10;
    const rotMod = ((Math.round(item.rot || 0) % 180) + 180) % 180;

    if (isHoriz) {
      if (rotMod < 45 || rotMod >= 135) item.w = r1(newLen);
      else item.d = r1(newLen);
      item.x = r1(newCenter);
    } else {
      if (rotMod < 45 || rotMod >= 135) item.d = r1(newLen);
      else item.w = r1(newLen);
      item.y = r1(newCenter);
    }

    saveToLocalStorage();
    renderItems();
    renderInspector();
    const signStr = deltaLen >= 0 ? `+${r1(deltaLen)}cm` : `${r1(deltaLen)}cm`;
    showToast(`↔ '${item.name}' 겹치지 않게 크기 맞춤 완료 (${signStr} → ${item.w}×${item.d}cm)`);
  }

  function toggleFoldItem(item, shouldFold) {
    if (!item || item.locked) return;
    pushHistory();
    if (shouldFold && !item.folded) {
      item.origW = item.w;
      item.origD = item.d;
      item.folded = true;
      item.foldedDepth = item.foldedDepth || 12;
      item.w = Math.max(item.origW, item.origD);
      item.d = item.foldedDepth;
      showToast(`'${item.name}' 세움(접음) 상태로 전환됨 (${item.w}×${item.d}cm)`);
    } else if (!shouldFold && item.folded) {
      item.w = item.origW || item.w;
      item.d = item.origD || item.d;
      item.folded = false;
      showToast(`'${item.name}' 다시 펼침 (${item.w}×${item.d}cm)`);
    }
    saveToLocalStorage();
    renderItems();
    renderInspector();
  }

  function rotateSelected(deg = 90) {
    const plan = activePlan();
    if (!plan || !view.selectedId) return;
    if (view.selectedType === 'item') {
      const item = plan.items.find(it => it.id === view.selectedId);
      if (!item || item.locked) return;
      pushHistory();
      item.rot = ((item.rot || 0) + deg) % 360;
      saveToLocalStorage();
      renderItems();
      renderInspector();
    } else if (view.selectedType === 'utility') {
      const u = (plan.utilities || []).find(x => x.id === view.selectedId);
      if (!u) return;
      pushHistory();
      u.rot = ((u.rot || 0) + deg) % 360;
      saveToLocalStorage();
      renderUtilities();
      renderInspector();
    }
  }

  function registerNumberedDuplicate(copy, plan) {
    const skipCats = new Set(['structure', 'space']);
    const skipIds = new Set(['f-obj-free', 'f-obj-box', 'f-door-arc', 'f-ext-wall', 'f-door-panel', 'f-bath-tub', 'f-bath-toilet', 'f-bath-sink']);
    if (skipCats.has(copy.category) || (copy.catalogId && skipIds.has(copy.catalogId))) return false;

    const rawName = (copy.name || '가구').trim();
    const m = rawName.match(/^(.*?)(\s*)(\d+)$/);
    const base = m ? m[1].trim() : rawName;
    const sep = m ? (m[2] === '' ? '' : ' ') : ' ';
    let n = m ? (parseInt(m[3], 10) + 1) : 2;

    const taken = new Set();
    (state.catalog || []).forEach(c => taken.add((c.name || '').replace(/\s+/g, ' ').trim()));
    (plan?.items || []).forEach(it => taken.add((it.name || '').replace(/\s+/g, ' ').trim()));

    while (taken.has(`${base} ${n}`) || taken.has(`${base}${n}`)) {
      n++;
    }
    const newName = `${base}${sep}${n}`;
    const srcCat = copy.catalogId ? (state.catalog || []).find(c => c.id === copy.catalogId) : null;
    const newCatId = uid('f');
    copy.name = newName;
    copy.catalogId = newCatId;

    state.catalog.push({
      id: newCatId,
      name: newName,
      w: copy.w,
      d: copy.d,
      h: copy.h || 0,
      owner: copy.owner || '공용',
      category: copy.category || 'owned',
      shape: copy.shape || 'rect',
      group: (srcCat && srcCat.group) || (copy.category === 'storage' ? '수납' : (copy.category === 'item' ? '물건' : '거실/식탁')),
      note: copy.note || '',
      ...(copy.frontSide ? { frontSide: copy.frontSide } : {}),
    });
    return true;
  }

  function duplicateSelected() {
    const plan = activePlan();
    if (!plan || !view.selectedId) return;
    if (view.selectedType === 'item') {
      const item = plan.items.find(it => it.id === view.selectedId);
      if (!item) return;
      pushHistory();
      const copy = deepClone(item);
      copy.id = uid('it');
      copy.x += 25;
      copy.y += 25;
      copy.locked = false;
      const registered = registerNumberedDuplicate(copy, plan);
      plan.items.push(copy);
      view.selectedId = copy.id;
      saveToLocalStorage();
      renderItems();
      renderCatalog();
      renderInspector();
      showToast(registered ? `'${copy.name}' 복제 및 가구 목록에 추가됨` : '가구 복제됨');
    } else if (view.selectedType === 'utility') {
      const u = (plan.utilities || []).find(x => x.id === view.selectedId);
      if (!u) return;
      pushHistory();
      const copy = deepClone(u);
      copy.id = uid('ut');
      copy.x += 20;
      copy.y += 20;
      plan.utilities.push(copy);
      view.selectedId = copy.id;
      saveToLocalStorage();
      renderUtilities();
      renderInspector();
    }
  }

  function deleteSelected() {
    const plan = activePlan();
    if (!plan || !view.selectedId) return;
    pushHistory();
    if (view.selectedType === 'item') {
      const idsToDel = (view.selectedIds && view.selectedIds.length > 1) ? [...view.selectedIds] : [view.selectedId];
      const targets = plan.items.filter(it => idsToDel.includes(it.id));
      const withStorage = targets.filter(t => t.storage && t.storage.boxes && t.storage.boxes.length > 0);
      if (withStorage.length > 0) {
        if (!confirm(`수납 물건이 들어있는 '${withStorage[0].name}' 등을 평면도에서 뺄까요?\n(다시 배치하면 내부 물건도 함께 복원됩니다)`)) {
          return;
        }
        withStorage.forEach(target => {
          if (target.catalogId) {
            const catEntry = state.catalog.find(c => c.id === target.catalogId);
            if (catEntry) catEntry.savedStorage = deepClone(target.storage);
          }
        });
      }
      const delSet = new Set(idsToDel);
      plan.items = plan.items.filter(it => !delSet.has(it.id));
      plan.wires = (plan.wires || []).filter(w => !(w.from.kind === 'item' && delSet.has(w.from.id)) && !(w.to.kind === 'item' && delSet.has(w.to.id)));
      showToast(idsToDel.length > 1 ? `${idsToDel.length}개 가구 제거됨` : '현재 평면도에서 제거됨 (목록에 보관)');
    } else if (view.selectedType === 'utility') {
      plan.utilities = (plan.utilities || []).filter(u => u.id !== view.selectedId);
      plan.wires = (plan.wires || []).filter(w => !(w.from.kind === 'utility' && w.from.id === view.selectedId) && !(w.to.kind === 'utility' && w.to.id === view.selectedId));
      showToast('설비/메모 삭제됨');
    }
    view.selectedId = null;
    view.selectedType = null;
    view.selectedIds = [];
    saveToLocalStorage();
    renderCanvas();
    renderCatalog();
    renderInspector();
  }

  // ==================== SMART SNAP & GUIDES ====================
  function applySmartSnap(movingItem, rawX, rawY) {
    const plan = activePlan();
    layerGuides.innerHTML = '';
    let x = rawX;
    let y = rawY;

    if (!state.settings.snapEnabled) return { x, y };

    const step = state.settings.snapStepCm || 5;
    x = Math.round(x / step) * step;
    y = Math.round(y / step) * step;

    // Edge-to-edge magnetic snap to other items (within 8cm)
    const testItem = { ...movingItem, x, y };
    const A = getItemAABB(testItem);
    const snapDist = 8;
    let snappedX = false;
    let snappedY = false;

    const guides = [];

    for (const other of plan.items) {
      if (other.id === movingItem.id) continue;
      const B = getItemAABB(other);

      // X alignment / edge touching
      if (!snappedX) {
        const xCandidates = [
          { diff: B.minX - A.minX, lineX: B.minX },
          { diff: B.maxX - A.maxX, lineX: B.maxX },
          { diff: B.maxX - A.minX, lineX: B.maxX },
          { diff: B.minX - A.maxX, lineX: B.minX },
        ];
        for (const c of xCandidates) {
          if (Math.abs(c.diff) <= snapDist) {
            x += c.diff;
            snappedX = true;
            guides.push({ type: 'v', val: c.lineX, from: Math.min(A.minY, B.minY) - 20, to: Math.max(A.maxY, B.maxY) + 20 });
            break;
          }
        }
      }

      // Y alignment / edge touching
      if (!snappedY) {
        const yCandidates = [
          { diff: B.minY - A.minY, lineY: B.minY },
          { diff: B.maxY - A.maxY, lineY: B.maxY },
          { diff: B.maxY - A.minY, lineY: B.maxY },
          { diff: B.minY - A.maxY, lineY: B.minY },
        ];
        for (const c of yCandidates) {
          if (Math.abs(c.diff) <= snapDist) {
            y += c.diff;
            snappedY = true;
            guides.push({ type: 'h', val: c.lineY, from: Math.min(A.minX, B.minX) - 20, to: Math.max(A.maxX, B.maxX) + 20 });
            break;
          }
        }
      }
    }

    // Draw guide lines
    guides.forEach(g => {
      if (g.type === 'v') {
        layerGuides.appendChild(svgEl('line', {
          x1: g.val * plan.pxPerCm, y1: g.from * plan.pxPerCm,
          x2: g.val * plan.pxPerCm, y2: g.to * plan.pxPerCm,
          stroke: '#2563eb', 'stroke-width': 1.2, 'stroke-dasharray': '4 3'
        }));
      } else {
        layerGuides.appendChild(svgEl('line', {
          x1: g.from * plan.pxPerCm, y1: g.val * plan.pxPerCm,
          x2: g.to * plan.pxPerCm, y2: g.val * plan.pxPerCm,
          stroke: '#2563eb', 'stroke-width': 1.2, 'stroke-dasharray': '4 3'
        }));
      }
    });

    return { x, y };
  }

  // ==================== POINTER EVENTS ON SVG ====================
  svg.addEventListener('mousedown', (e) => {
    const plan = activePlan();
    if (!plan) return;

    // Delete ruler button
    if (e.target.dataset && e.target.dataset.deleteRuler) {
      pushHistory();
      plan.rulers = (plan.rulers || []).filter(r => r.id !== e.target.dataset.deleteRuler);
      saveToLocalStorage();
      renderRulers();
      return;
    }

    // Delete wire button
    if (e.target.dataset && e.target.dataset.deleteWire) {
      pushHistory();
      plan.wires = (plan.wires || []).filter(w => w.id !== e.target.dataset.deleteWire);
      saveToLocalStorage();
      renderWires();
      renderUtilities();
      showToast('연결선이 삭제되었습니다.');
      return;
    }

    // Middle mouse or Pan mode or Spacebar -> Pan viewport
    if (e.button === 1 || view.mode === 'pan' || view.spacePressed) {
      drag = { kind: 'pan', startX: e.clientX, startY: e.clientY, origTx: view.tx, origTy: view.ty };
      return;
    }

    if (e.button !== 0) return;

    const world = screenToWorld(e.clientX, e.clientY);
    const cm = worldToCm(world.x, world.y, plan);

    // Calibrate mode
    if (view.mode === 'calibrate') {
      calPoints.push({ x: world.x, y: world.y });
      renderCalibrateOverlay();
      if (calPoints.length === 1) {
        modeBannerTextEl.textContent = '📐 축척 보정 (2/2): 도면 치수선의 끝점을 클릭하세요.';
      } else if (calPoints.length === 2) {
        const pxDist = Math.hypot(calPoints[1].x - calPoints[0].x, calPoints[1].y - calPoints[0].y);
        document.getElementById('cal-px-dist').textContent = pxDist.toFixed(1);
        openModal('modal-calibrate');
      }
      return;
    }

    // Wire connection mode (콘센트 -> 멀티탭 -> 가구)
    if (view.mode === 'wire') {
      const nodeEl = e.target.closest('[data-kind]');
      if (!nodeEl) {
        showToast('콘센트·멀티탭 또는 가구 위를 클릭하세요.');
        return;
      }
      const ref = { kind: nodeEl.dataset.kind, id: nodeEl.dataset.id };
      if (!wireStart) {
        wireStart = ref;
        const n = findNodeByRef(plan, ref);
        modeBannerTextEl.textContent = `🔌 연결선 모드 (2/2): '${n?.label || '선택됨'}'에서 연결할 대상(멀티탭·가구)을 클릭하세요.`;
      } else {
        if (wireStart.kind === ref.kind && wireStart.id === ref.id) {
          wireStart = null;
          modeBannerTextEl.textContent = '🔌 연결선 모드 (1/2): 시작점(콘센트·멀티탭·랜선·가구)을 클릭하세요.';
          return;
        }
        pushHistory();
        if (!plan.wires) plan.wires = [];
        plan.wires.push({ id: uid('w'), from: wireStart, to: ref });
        state.settings.showUtilities = true;
        saveToLocalStorage();
        updateToggleButtons();
        renderWires();
        renderUtilities();
        const fNode = findNodeByRef(plan, wireStart);
        const tNode = findNodeByRef(plan, ref);
        showToast(`연결됨: ${fNode?.label || ''} → ${tNode?.label || ''}`);
        wireStart = null;
        modeBannerTextEl.textContent = '🔌 연결선 모드 (1/2): 계속 연결하거나 ESC로 종료하세요.';
      }
      return;
    }

    // Ruler mode
    if (view.mode === 'ruler') {
      rulerDraft = { x1: cm.x, y1: cm.y, x2: cm.x, y2: cm.y };
      drag = { kind: 'ruler' };
      return;
    }

    // Rotate handle
    if (e.target.dataset && e.target.dataset.handle === 'rotate') {
      const item = plan.items.find(it => it.id === e.target.dataset.id);
      if (item && !item.locked) {
        pushHistory();
        drag = { kind: 'rotate', item };
      }
      return;
    }

    // Resize handle (for unlocked & size-unlocked items)
    if (e.target.dataset && e.target.dataset.handle === 'resize') {
      const item = plan.items.find(it => it.id === e.target.dataset.id);
      if (item && !item.locked && !item.sizeLocked) {
        pushHistory();
        drag = {
          kind: 'resize',
          item,
          dir: e.target.dataset.dir,
          startCmX: cm.x,
          startCmY: cm.y,
          origX: item.x,
          origY: item.y,
          origW: item.w,
          origD: item.d,
        };
      }
      return;
    }

    // Hit test item or utility
    const groupEl = e.target.closest('[data-kind]');
    if (groupEl) {
      const kind = groupEl.dataset.kind;
      const id = groupEl.dataset.id;

      // Shift+Click multi-select for items on main canvas
      if (e.shiftKey && kind === 'item') {
        if (!view.selectedIds) view.selectedIds = [];
        if (view.selectedType === 'item' && view.selectedId && !view.selectedIds.includes(view.selectedId)) {
          view.selectedIds.push(view.selectedId);
        }
        const idx = view.selectedIds.indexOf(id);
        if (idx >= 0) view.selectedIds.splice(idx, 1);
        else view.selectedIds.push(id);
        view.selectedType = view.selectedIds.length ? 'item' : null;
        view.selectedId = view.selectedIds[view.selectedIds.length - 1] || null;
        renderCanvas();
        renderInspector();
        return;
      }

      const alreadyInMulti = kind === 'item' && view.selectedIds && view.selectedIds.length > 1 && view.selectedIds.includes(id);
      if (!alreadyInMulti) {
        view.selectedType = kind;
        view.selectedId = id;
        view.selectedIds = kind === 'item' ? [id] : [];
      }
      renderCanvas();
      renderInspector();

      if (kind === 'item') {
        const item = plan.items.find(it => it.id === id);
        const now = Date.now();
        if (!alreadyInMulti && item && lastItemClick.id === id && (now - lastItemClick.time) < 380) {
          lastItemClick = { id: null, time: 0 };
          if (hasStorageCapability(item)) {
            openStorageModal(item);
          } else {
            openInlineRename(e.clientX, e.clientY, item.name, (newName) => {
              pushHistory();
              const oldName = item.name;
              item.name = newName;
              const cid = item.catalogId;
              const skipSync = cid && ['f-obj-free', 'f-obj-box', 'f-door-arc', 'f-ext-wall', 'f-door-panel', 'f-bath-tub', 'f-bath-toilet', 'f-bath-sink'].includes(cid);
              let synced = 0;
              if (!skipSync && (newName || '').trim()) {
                if (cid) {
                  const catEntry = (state.catalog || []).find(c => c.id === cid);
                  if (catEntry) catEntry.name = newName;
                }
                (state.plans || []).forEach(p => {
                  (p.items || []).forEach(other => {
                    const m = cid ? (other.catalogId === cid) : (oldName && other.name === oldName);
                    if (other.id !== item.id && m && other.name !== newName) {
                      other.name = newName;
                      synced++;
                    }
                    (other.storage?.boxes || []).forEach(b => {
                      const bCid = b.sourceItem?.catalogId || b.catalogId;
                      if ((cid ? bCid === cid : (oldName && b.name === oldName)) && b.name !== newName) {
                        b.name = newName;
                        if (b.sourceItem) b.sourceItem.name = newName;
                        synced++;
                      }
                    });
                  });
                });
              }
              saveToLocalStorage();
              renderItems();
              renderCatalog();
              renderInspector();
              if (synced > 0) showToast(`'${newName}' 이름이 다른 평면도(${synced}곳)에도 동기화되었습니다.`);
            });
          }
          return;
        }
        lastItemClick = { id, time: now };
        if (alreadyInMulti) {
          const groupItems = plan.items.filter(it => view.selectedIds.includes(it.id) && !it.locked);
          if (groupItems.length) {
            drag = {
              kind: 'move-group',
              items: groupItems,
              origPositions: groupItems.map(it => ({ id: it.id, x: it.x, y: it.y })),
              startClientX: e.clientX,
              startClientY: e.clientY,
              startCmX: cm.x,
              startCmY: cm.y,
              dragActive: false,
              moved: false,
              snapshot: deepClone({ plans: state.plans, catalog: state.catalog, activePlanId: state.activePlanId }),
            };
          }
        } else if (item && !item.locked) {
          drag = {
            kind: 'move-item',
            item,
            startClientX: e.clientX,
            startClientY: e.clientY,
            dragActive: false,
            offsetCmX: cm.x - item.x,
            offsetCmY: cm.y - item.y,
            moved: false,
            snapshot: deepClone({ plans: state.plans, catalog: state.catalog, activePlanId: state.activePlanId }),
          };
        }
      } else if (kind === 'utility') {
        const u = (plan.utilities || []).find(x => x.id === id);
        const now = Date.now();
        if (u && lastUtilityClick.id === id && (now - lastUtilityClick.time) < 380) {
          lastUtilityClick = { id: null, time: 0 };
          const isPower = (u.type || '').includes('multitap') || (u.type || '').includes('outlet') || (u.label || '').includes('멀티탭') || (u.label || '').includes('콘센트');
          if (isPower) {
            openUtilityPortPicker(e.clientX, e.clientY, u);
          } else {
            openInlineRename(e.clientX, e.clientY, u.label, (newLabel) => {
              pushHistory();
              u.label = newLabel;
              saveToLocalStorage();
              renderUtilities();
              renderInspector();
            });
          }
          return;
        }
        lastUtilityClick = { id, time: now };
        if (u) {
          drag = {
            kind: 'move-utility',
            utility: u,
            startClientX: e.clientX,
            startClientY: e.clientY,
            dragActive: false,
            offsetCmX: cm.x - u.x,
            offsetCmY: cm.y - u.y,
            moved: false,
            snapshot: deepClone({ plans: state.plans, catalog: state.catalog, activePlanId: state.activePlanId }),
          };
        }
      }
      return;
    }

    // Clicked empty canvas -> deselect
    if (view.selectedId || (view.selectedIds && view.selectedIds.length)) {
      view.selectedId = null;
      view.selectedType = null;
      view.selectedIds = [];
      renderCanvas();
      renderInspector();
    }
  });

  window.addEventListener('mousemove', (e) => {
    if (!drag) return;
    const plan = activePlan();

    if (drag.kind === 'pan') {
      view.tx = drag.origTx + (e.clientX - drag.startX);
      view.ty = drag.origTy + (e.clientY - drag.startY);
      updateViewportTransform();
      return;
    }

    const world = screenToWorld(e.clientX, e.clientY);
    const cm = worldToCm(world.x, world.y, plan);

    if (drag.kind === 'move-group') {
      if (!drag.dragActive) {
        if (Math.hypot(e.clientX - drag.startClientX, e.clientY - drag.startClientY) < 6) return;
        drag.dragActive = true;
      }
      const step = state.settings.snapEnabled ? (state.settings.snapStepCm || 5) : 1;
      const dCmX = Math.round((cm.x - drag.startCmX) / step) * step;
      const dCmY = Math.round((cm.y - drag.startCmY) / step) * step;
      drag.moved = true;
      drag.items.forEach((it, idx) => {
        it.x = drag.origPositions[idx].x + dCmX;
        it.y = drag.origPositions[idx].y + dCmY;
      });
      renderItems();
      renderWires();
    } else if (drag.kind === 'move-item') {
      if (!drag.dragActive) {
        if (Math.hypot(e.clientX - drag.startClientX, e.clientY - drag.startClientY) < 6) return;
        drag.dragActive = true;
      }
      const snapped = applySmartSnap(drag.item, cm.x - drag.offsetCmX, cm.y - drag.offsetCmY);
      if (snapped.x !== drag.item.x || snapped.y !== drag.item.y) {
        drag.moved = true;
        drag.item.x = snapped.x;
        drag.item.y = snapped.y;
        renderItems();
        renderWires();
      }
      // Detect hover over a storage furniture item to offer "넣기"
      drag.dropStorageTarget = findStorageDropTarget(plan, drag.item);
      renderStorageDropOverlay(plan, drag.dropStorageTarget);
    } else if (drag.kind === 'move-utility') {
      if (!drag.dragActive) {
        if (Math.hypot(e.clientX - drag.startClientX, e.clientY - drag.startClientY) < 6) return;
        drag.dragActive = true;
      }
      drag.moved = true;
      drag.utility.x = Math.round(cm.x - drag.offsetCmX);
      drag.utility.y = Math.round(cm.y - drag.offsetCmY);
      renderUtilities();
      renderWires();
    } else if (drag.kind === 'resize') {
      const it = drag.item;
      const rad = ((it.rot || 0) * Math.PI) / 180;
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);
      const dxW = cm.x - drag.startCmX;
      const dyW = cm.y - drag.startCmY;
      // Project world delta into item's local rotated axes
      const localDx = dxW * cos + dyW * sin;
      const localDy = -dxW * sin + dyW * cos;

      let newW = drag.origW;
      let newD = drag.origD;
      let shiftLocalX = 0;
      let shiftLocalY = 0;
      const dir = drag.dir;
      const step = state.settings.snapEnabled ? 1 : 0.5;
      const snapVal = v => Math.max(8, Math.round(v / step) * step);

      if (dir.includes('e')) {
        newW = snapVal(drag.origW + localDx);
        shiftLocalX = (newW - drag.origW) / 2;
      } else if (dir.includes('w')) {
        newW = snapVal(drag.origW - localDx);
        shiftLocalX = -(newW - drag.origW) / 2;
      }

      if (dir.includes('s')) {
        newD = snapVal(drag.origD + localDy);
        shiftLocalY = (newD - drag.origD) / 2;
      } else if (dir.includes('n')) {
        newD = snapVal(drag.origD - localDy);
        shiftLocalY = -(newD - drag.origD) / 2;
      }

      it.w = newW;
      it.d = newD;
      it.x = Math.round((drag.origX + shiftLocalX * cos - shiftLocalY * sin) * 10) / 10;
      it.y = Math.round((drag.origY + shiftLocalX * sin + shiftLocalY * cos) * 10) / 10;
      renderItems();
      renderWires();
      const wIn = document.getElementById('ins-w');
      const dIn = document.getElementById('ins-d');
      if (wIn) wIn.value = it.w;
      if (dIn) dIn.value = it.d;
    } else if (drag.kind === 'rotate') {
      const centerW = cmToWorld(drag.item.x, drag.item.y, plan);
      let angle = (Math.atan2(world.y - centerW.y, world.x - centerW.x) * 180) / Math.PI + 90;
      if (!e.shiftKey) angle = Math.round(angle / 15) * 15;
      drag.item.rot = ((Math.round(angle) % 360) + 360) % 360;
      renderItems();
      renderInspector();
    } else if (drag.kind === 'ruler' && rulerDraft) {
      let tx = cm.x, ty = cm.y;
      if (e.shiftKey) {
        if (Math.abs(tx - rulerDraft.x1) > Math.abs(ty - rulerDraft.y1)) ty = rulerDraft.y1;
        else tx = rulerDraft.x1;
      }
      rulerDraft.x2 = tx;
      rulerDraft.y2 = ty;
      renderRulers();
    }
  });

  window.addEventListener('mouseup', () => {
    if (!drag) return;
    const plan = activePlan();

    if (drag.kind === 'move-item' && drag.moved && drag.dropStorageTarget) {
      // Drop furniture directly INTO the storage container!
      const targetContainer = drag.dropStorageTarget;
      const movingItem = drag.item;
      layerOverlay.innerHTML = '';
      layerGuides.innerHTML = '';
      history.past.push(drag.snapshot);
      if (history.past.length > 50) history.past.shift();
      history.future = [];
      updateHistoryButtons();
      drag = null;
      storeItemInsideContainer(plan, movingItem, targetContainer);
      return;
    }

    if ((drag.kind === 'move-item' || drag.kind === 'move-group' || drag.kind === 'move-utility') && drag.moved) {
      history.past.push(drag.snapshot);
      if (history.past.length > 50) history.past.shift();
      history.future = [];
      updateHistoryButtons();
      saveToLocalStorage();
    } else if (drag.kind === 'rotate' || drag.kind === 'resize') {
      if (drag.kind === 'resize' && drag.item && isItemSizeSyncEnabled(drag.item)) {
        syncItemPropsAcrossPlans(drag.item, false);
        renderCatalog();
      }
      saveToLocalStorage();
      renderInspector();
    } else if (drag.kind === 'ruler' && rulerDraft) {
      const dist = Math.hypot(rulerDraft.x2 - rulerDraft.x1, rulerDraft.y2 - rulerDraft.y1);
      if (dist >= 5) {
        pushHistory();
        if (!plan.rulers) plan.rulers = [];
        plan.rulers.push({ id: uid('r'), ...rulerDraft });
        saveToLocalStorage();
      }
      rulerDraft = null;
      renderRulers();
    }

    layerGuides.innerHTML = '';
    layerOverlay.innerHTML = '';
    drag = null;
  });

  // Double-click furniture to open storage interior organizer (storage category only)
  svg.addEventListener('dblclick', (e) => {
    const groupEl = e.target.closest('[data-kind="item"]');
    if (!groupEl) return;
    const plan = activePlan();
    const item = plan?.items.find(it => it.id === groupEl.dataset.id);
    if (item && hasStorageCapability(item)) {
      openStorageModal(item);
    }
  });

  // Instant hover tooltip for furniture & utilities
  svg.addEventListener('mousemove', (e) => {
    if (drag) {
      tooltipEl.classList.remove('visible');
      return;
    }
    const groupEl = e.target.closest('[data-kind]');
    if (!groupEl) {
      tooltipEl.classList.remove('visible');
      return;
    }
    const plan = activePlan();
    const kind = groupEl.dataset.kind;
    const id = groupEl.dataset.id;
    let html = '';

    // Find connected wires for this node
    const wires = (plan.wires || []).filter(w =>
      (w.from.kind === kind && w.from.id === id) || (w.to.kind === kind && w.to.id === id)
    );
    const wireLines = wires.map(w => {
      const f = findNodeByRef(plan, w.from);
      const t = findNodeByRef(plan, w.to);
      return f && t ? `🔌 ${f.label} → ${t.label}` : '';
    }).filter(Boolean);

    if (kind === 'item') {
      const it = plan.items.find(x => x.id === id);
      if (it) {
        const ownerStr = it.owner && it.owner !== '공용' ? ` (${it.owner})` : '';
        const tags = [];
        if (it.folded) tags.push('[세움]');
        if (hasStorageCapability(it)) tags.push('📦 수납');
        const origStr = it.folded && it.origW ? ` · 원래 ${it.origW}×${it.origD}cm` : '';
        const hDisp = (it.h && it.h > 0) ? it.h : getEstimatedHeightCm(it);
        html = `
          <div class="tt-title">${tags.join(' ')} ${escapeAttr(it.name)}${ownerStr}</div>
          <div class="tt-sub">${it.w} × ${it.d} × ${hDisp} cm${origStr}${it.note ? ' · ' + escapeAttr(it.note) : ''}</div>
          ${wireLines.length ? `<div class="tt-wire">${wireLines.join('<br/>')}</div>` : ''}
        `;
      }
    } else if (kind === 'utility') {
      const u = (plan.utilities || []).find(x => x.id === id);
      if (u) {
        const pi = getUtilityPortInfo(plan, u);
        if (pi && pi.maxPorts > 0) {
          const statusBadge = pi.isOver
            ? `<span style="color:#f87171;font-weight:800;">⚠️ 초과 (${pi.usedPorts}/${pi.maxPorts}구)</span>`
            : (pi.isFull
                ? `<span style="color:#fb7185;font-weight:800;">🔴 모두 사용 중 (${pi.usedPorts}/${pi.maxPorts}구)</span>`
                : `<span style="color:#86efac;font-weight:700;">${pi.usedPorts}/${pi.maxPorts}구 사용 · ${pi.freePorts}구 여유</span>`);
          const slotRows = [];
          for (let i = 0; i < Math.max(pi.maxPorts, pi.usedPorts); i++) {
            const out = pi.outgoing[i];
            if (out) {
              slotRows.push(`🔌 ${i + 1}구: ${escapeAttr(out.node.label)}`);
            } else {
              slotRows.push(`<span style="color:#94a3b8;">⚪ ${i + 1}구: 미연결</span>`);
            }
          }
          const inLine = pi.incoming.length
            ? `<div class="tt-sub" style="margin-top:3px;color:#93c5fd;">← 전원 공급: ${pi.incoming.map(x => escapeAttr(x.node.label)).join(', ')}</div>`
            : '';
          html = `
            <div class="tt-title">${getUtilitySymbol(u)} ${escapeAttr(u.label)}</div>
            <div class="tt-sub" style="margin:2px 0;">${statusBadge}</div>
            <div class="tt-wire">${slotRows.join('<br/>')}</div>
            ${inLine}
          `;
        } else {
          html = `
            <div class="tt-title">${getUtilitySymbol(u)} ${escapeAttr(u.label)}</div>
            ${wireLines.length ? `<div class="tt-wire">${wireLines.join('<br/>')}</div>` : '<div class="tt-sub">연결선 도구(W)로 멀티탭·가구와 연결 가능</div>'}
          `;
        }
      }
    }

    if (html) {
      tooltipEl.innerHTML = html;
      tooltipEl.style.left = `${Math.min(window.innerWidth - 250, e.clientX + 14)}px`;
      tooltipEl.style.top = `${Math.min(window.innerHeight - 90, e.clientY + 14)}px`;
      tooltipEl.classList.add('visible');
    } else {
      tooltipEl.classList.remove('visible');
    }
  });

  svg.addEventListener('mouseleave', () => tooltipEl.classList.remove('visible'));

  // Mouse wheel zoom
  svg.addEventListener('wheel', (e) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
    zoomBy(factor, e.clientX, e.clientY);
  }, { passive: false });

  // Drag & Drop from catalog list onto canvas
  const canvasArea = document.getElementById('canvas-area');
  canvasArea.addEventListener('dragover', e => e.preventDefault());
  canvasArea.addEventListener('drop', e => {
    e.preventDefault();
    try {
      const data = JSON.parse(e.dataTransfer.getData('text/plain'));
      if (data && data.kind === 'catalog') {
        const catItem = state.catalog.find(c => c.id === data.id);
        if (catItem) {
          const plan = activePlan();
          const w = screenToWorld(e.clientX, e.clientY);
          const cm = worldToCm(w.x, w.y, plan);
          // If dropped directly onto a storage container, store it inside!
          const dropTarget = findStorageAtPoint(plan, cm.x, cm.y, catItem.category);
          if (dropTarget) {
            const tempItem = {
              id: uid('it'), catalogId: catItem.id, name: catItem.name,
              w: catItem.w, d: catItem.d, h: catItem.h || 0, owner: catItem.owner || '공용',
              category: catItem.category || 'owned', shape: catItem.shape || 'rect',
              note: catItem.note || '', x: cm.x, y: cm.y, rot: 0, opacity: 0.88, allowOverlap: false, locked: false
            };
            pushHistory();
            storeItemInsideContainer(plan, tempItem, dropTarget);
          } else {
            placeCatalogItem(catItem, cm);
          }
        }
      } else if (data && data.kind === 'utility') {
        const preset = window.UTILITY_PRESETS.find(p => p.type === data.type);
        if (preset) {
          const w = screenToWorld(e.clientX, e.clientY);
          const cm = worldToCm(w.x, w.y, activePlan());
          placeUtility(preset, cm);
        }
      }
    } catch (_) {}
  });

  function renderCalibrateOverlay() {
    layerOverlay.innerHTML = '';
    calPoints.forEach((pt, idx) => {
      layerOverlay.appendChild(svgEl('circle', {
        cx: pt.x, cy: pt.y, r: 5, fill: '#2563eb', stroke: '#ffffff', 'stroke-width': 2
      }));
    });
    if (calPoints.length === 2) {
      layerOverlay.appendChild(svgEl('line', {
        x1: calPoints[0].x, y1: calPoints[0].y,
        x2: calPoints[1].x, y2: calPoints[1].y,
        stroke: '#2563eb', 'stroke-width': 2, 'stroke-dasharray': '5 3'
      }));
    }
  }

  // ==================== KEYBOARD SHORTCUTS ====================
  window.addEventListener('keydown', (e) => {
    // Capture key when editing a custom shortcut in modal
    if (listeningShortcutAction) {
      e.preventDefault();
      if (e.key === 'Escape') {
        listeningShortcutAction = null;
        renderShortcutsModal();
        return;
      }
      if (['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) return;
      const key = e.key.toLowerCase();
      const sc = getShortcuts();
      sc[listeningShortcutAction] = key;
      listeningShortcutAction = null;
      saveToLocalStorage();
      syncShortcutLabels();
      renderShortcutsModal();
      showToast(`단축키가 '${key.toUpperCase()}'(으)로 변경되었습니다.`);
      return;
    }

    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName)) return;

    if (e.code === 'Space') {
      e.preventDefault();
      view.spacePressed = true;
      svg.classList.add('mode-pan');
      return;
    }

    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      if (e.shiftKey) redo(); else undo();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
      e.preventDefault();
      redo();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
      e.preventDefault();
      duplicateSelected();
      return;
    }

    const isStorageOpen = document.getElementById('modal-storage').classList.contains('open');

    // Ctrl+A select all items on active floor plan (or all boxes in storage modal)
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') {
      if (isStorageOpen && storageCtx.item) {
        e.preventDefault();
        const boxes = (storageCtx.item.storage && storageCtx.item.storage.boxes) || [];
        if (!boxes.length) return;
        storageCtx.selectedKind = 'box';
        storageCtx.selectedBoxIds = boxes.map(b => b.id);
        storageCtx.selectedId = boxes[boxes.length - 1].id;
        renderStorageCanvas();
        renderStorageInspector();
        showToast(`수납 물건 전체 ${boxes.length}개 선택됨`);
        return;
      }
      if (!isStorageOpen) {
        e.preventDefault();
        const plan = activePlan();
        if (!plan) return;
        if (plan.needsCalibration) {
          setMode('calibrate');
          showToast('📐 먼저 축척 보정을 완료해 주세요!');
          return;
        }
        const allIds = (plan.items || []).map(x => x.id);
        if (!allIds.length) {
          showToast('현재 평면도에 배치된 가구·구조물이 없습니다.');
          return;
        }
        view.selectedType = 'item';
        view.selectedIds = allIds;
        view.selectedId = allIds[allIds.length - 1];
        renderItems();
        renderInspector();
        showToast(`전체 ${allIds.length}개 가구·구조물 선택됨 (Ctrl+C 복사 → 다른 평면도에서 Ctrl+V로 동일 위치 붙여넣기)`);
        return;
      }
    }

    // Ctrl+C / Ctrl+V copy & paste (supports single AND multi-selection on main floor plan & storage modal!)
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c') {
      if (isStorageOpen && storageCtx.item && storageCtx.selectedKind && storageCtx.selectedId) {
        e.preventDefault();
        const st = storageCtx.item.storage;
        if (storageCtx.selectedKind === 'box' && storageCtx.selectedBoxIds && storageCtx.selectedBoxIds.length > 1) {
          const objs = (st.boxes || []).filter(x => storageCtx.selectedBoxIds.includes(x.id));
          if (objs.length) {
            clipboard = { scope: 'storage', kind: 'box', items: objs.map(deepClone) };
            showToast(`${objs.length}개 물건 복사됨 (Ctrl+V로 붙여넣기)`);
          }
          return;
        }
        const list = storageCtx.selectedKind === 'comp' ? st.compartments : st.boxes;
        const obj = (list || []).find(x => x.id === storageCtx.selectedId);
        if (obj) {
          clipboard = { scope: 'storage', kind: storageCtx.selectedKind, items: [deepClone(obj)] };
          showToast(`'${obj.name}' 복사됨 (Ctrl+V로 붙여넣기)`);
        }
        return;
      }
      if (!isStorageOpen && view.selectedId && view.selectedType) {
        e.preventDefault();
        const plan = activePlan();
        if (view.selectedType === 'item' && view.selectedIds && view.selectedIds.length > 1) {
          const objs = plan.items.filter(x => view.selectedIds.includes(x.id));
          if (objs.length) {
            clipboard = { scope: 'plan', kind: 'item', fromPlanId: plan.id, items: objs.map(deepClone) };
            showToast(`${objs.length}개 가구 복사됨 (Ctrl+V로 붙여넣기)`);
          }
          return;
        }
        const obj = view.selectedType === 'item'
          ? plan.items.find(x => x.id === view.selectedId)
          : (plan.utilities || []).find(x => x.id === view.selectedId);
        if (obj) {
          clipboard = { scope: 'plan', kind: view.selectedType, fromPlanId: plan.id, items: [deepClone(obj)] };
          showToast(`'${obj.name || obj.label}' 복사됨 (Ctrl+V로 붙여넣기)`);
        }
        return;
      }
    }

    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v') {
      if (isStorageOpen && clipboard && clipboard.scope === 'storage' && storageCtx.item) {
        e.preventDefault();
        const st = storageCtx.item.storage;
        const srcList = clipboard.items || (clipboard.data ? [clipboard.data] : []);
        const newIds = [];
        const newCopies = [];
        srcList.forEach(src => {
          const copy = deepClone(src);
          copy.id = uid(clipboard.kind === 'comp' ? 'comp' : 'box');
          copy.x = Math.min(Math.max(0, st.widthCm - copy.w), Math.round((copy.x + 6) * 10) / 10);
          copy.y = Math.min(Math.max(0, st.heightCm - copy.h), Math.round((copy.y + 6) * 10) / 10);
          if (clipboard.kind === 'comp') st.compartments.push(copy);
          else st.boxes.push(copy);
          newIds.push(copy.id);
          newCopies.push(deepClone(copy));
        });
        if (newIds.length) {
          storageCtx.selectedKind = clipboard.kind;
          storageCtx.selectedId = newIds[newIds.length - 1];
          storageCtx.selectedBoxIds = clipboard.kind === 'box' ? newIds : [];
          clipboard.items = newCopies;
          saveToLocalStorage();
          renderStorageCanvas();
          renderStorageInspector();
          renderCatalog();
          showToast(newIds.length > 1 ? `${newIds.length}개 물건 붙여넣기 완료` : `'${newCopies[0].name}' 붙여넣기 완료`);
        }
        return;
      }
      if (!isStorageOpen && clipboard && clipboard.scope === 'plan') {
        e.preventDefault();
        const plan = activePlan();
        if (plan.needsCalibration) {
          setMode('calibrate');
          showToast('📐 먼저 축척 보정을 완료한 뒤 붙여넣기 해주세요!');
          return;
        }
        const srcList = clipboard.items || (clipboard.data ? [clipboard.data] : []);
        if (!srcList.length) return;
        pushHistory();
        const samePlan = clipboard.fromPlanId === plan.id;
        const newIds = [];
        const newCopies = [];
        srcList.forEach(src => {
          const copy = deepClone(src);
          if (clipboard.kind === 'item') {
            copy.id = uid('it');
            copy.locked = false;
            const alreadyInPlan = samePlan || (copy.catalogId && plan.items.some(x => x.catalogId === copy.catalogId));
            if (samePlan) { copy.x += 20; copy.y += 20; }
            if (alreadyInPlan && copy.category !== 'structure' && copy.category !== 'space') {
              registerNumberedDuplicate(copy, plan);
            }
            plan.items.push(copy);
          } else {
            copy.id = uid('ut');
            if (samePlan) { copy.x += 18; copy.y += 18; }
            if (!plan.utilities) plan.utilities = [];
            plan.utilities.push(copy);
          }
          newIds.push(copy.id);
          newCopies.push(deepClone(copy));
        });
        view.selectedType = clipboard.kind;
        view.selectedId = newIds[newIds.length - 1];
        view.selectedIds = clipboard.kind === 'item' ? newIds : [];
        clipboard.items = newCopies;
        clipboard.fromPlanId = plan.id;
        saveToLocalStorage();
        renderAll();
        showToast(
          newIds.length > 1
            ? (samePlan ? `${newIds.length}개 가구 붙여넣기 완료` : `${newIds.length}개 가구·구조물을 동일한 위치에 붙여넣기 완료!`)
            : `'${newCopies[0].name || newCopies[0].label}' 붙여넣기 완료`
        );
        return;
      }
    }

    const k = e.key.toLowerCase();
    const sc = getShortcuts();

    if (isStorageOpen) {
      if (e.key === 'Escape') { closeModal('modal-storage'); return; }
      if ((e.key === 'Delete' || e.key === 'Backspace') && storageCtx.item && storageCtx.selectedKind && storageCtx.selectedId) {
        e.preventDefault();
        const st = storageCtx.item.storage;
        if (storageCtx.selectedKind === 'box') st.boxes = st.boxes.filter(x => x.id !== storageCtx.selectedId);
        else st.compartments = st.compartments.filter(x => x.id !== storageCtx.selectedId);
        storageCtx.selectedId = null;
        storageCtx.selectedKind = null;
        saveToLocalStorage();
        renderStorageCanvas();
        renderStorageInspector();
        renderCatalog();
        return;
      }
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k) && storageCtx.item && storageCtx.selectedKind && storageCtx.selectedId) {
        e.preventDefault();
        const st = storageCtx.item.storage;
        const step = e.shiftKey ? 5 : 1;
        const dx = e.key === 'ArrowRight' ? step : (e.key === 'ArrowLeft' ? -step : 0);
        const dy = e.key === 'ArrowDown' ? step : (e.key === 'ArrowUp' ? -step : 0);
        const targets = (storageCtx.selectedBoxIds && storageCtx.selectedBoxIds.length > 1)
          ? (st.boxes || []).filter(x => storageCtx.selectedBoxIds.includes(x.id))
          : [(storageCtx.selectedKind === 'comp' ? st.compartments : st.boxes).find(x => x.id === storageCtx.selectedId)].filter(Boolean);
        targets.forEach(obj => {
          obj.x = Math.max(0, Math.min(Math.max(0, st.widthCm - obj.w), Math.round((obj.x + dx) * 10) / 10));
          obj.y = Math.max(0, Math.min(Math.max(0, st.heightCm - obj.h), Math.round((obj.y + dy) * 10) / 10));
        });
        if (targets.length) {
          saveToLocalStorage();
          renderStorageCanvas();
        }
        return;
      }
      if (storageCtx.item && storageCtx.selectedKind === 'box' && storageCtx.selectedId) {
        const st = storageCtx.item.storage;
        const box = (st.boxes || []).find(x => x.id === storageCtx.selectedId);
        if (box) {
          if (k === sc.rotate) { e.preventDefault(); orientStorageBox(st, box, 'turn'); }
          else if (k === sc.fold) { e.preventDefault(); orientStorageBox(st, box, 'lay-side'); }
        }
      }
      return;
    }

    if (k === 'escape') { setMode('select'); return; }
    if (k === 'delete' || k === 'backspace') {
      if (view.selectedId) { e.preventDefault(); deleteSelected(); }
      return;
    }
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) {
      if (view.selectedId) {
        e.preventDefault();
        const step = e.shiftKey ? 10 : 1;
        const dx = e.key === 'ArrowRight' ? step : (e.key === 'ArrowLeft' ? -step : 0);
        const dy = e.key === 'ArrowDown' ? step : (e.key === 'ArrowUp' ? -step : 0);
        nudgeSelected(dx, dy);
      }
      return;
    }

    if (k === sc.select) setMode('select');
    else if (k === sc.pan) setMode('pan');
    else if (k === sc.ruler) setMode(view.mode === 'ruler' ? 'select' : 'ruler');
    else if (k === sc.wire) setMode(view.mode === 'wire' ? 'select' : 'wire');
    else if (k === sc.calibrate) setMode('calibrate');
    else if (k === sc.rotate) rotateSelected(e.shiftKey ? 15 : 90);
    else if (k === sc.fold) {
      const plan = activePlan();
      if (view.selectedType === 'item' && view.selectedId) {
        const it = plan.items.find(x => x.id === view.selectedId);
        if (it) toggleFoldItem(it, !it.folded);
      }
    }
    else if (k === sc.lock) {
      const plan = activePlan();
      if (view.selectedType === 'item' && view.selectedId) {
        const targets = (view.selectedIds && view.selectedIds.length > 1)
          ? plan.items.filter(x => view.selectedIds.includes(x.id))
          : [plan.items.find(x => x.id === view.selectedId)].filter(Boolean);
        if (targets.length) {
          pushHistory();
          const nextLocked = !targets.every(x => x.locked);
          targets.forEach(x => { x.locked = nextLocked; });
          saveToLocalStorage();
          renderItems();
          renderInspector();
          showToast(nextLocked ? `🔒 ${targets.length > 1 ? targets.length + '개 ' : ''}위치 잠금됨` : `🔓 ${targets.length > 1 ? targets.length + '개 ' : ''}위치 잠금 해제됨`);
        }
      }
    }
    else if (k === sc.overlap) {
      const plan = activePlan();
      if (view.selectedType === 'item' && view.selectedId) {
        const targets = (view.selectedIds && view.selectedIds.length > 1)
          ? plan.items.filter(x => view.selectedIds.includes(x.id))
          : [plan.items.find(x => x.id === view.selectedId)].filter(Boolean);
        if (targets.length) {
          pushHistory();
          const nextAllow = !targets.every(x => !!x.allowOverlap);
          targets.forEach(x => { x.allowOverlap = nextAllow; });
          saveToLocalStorage();
          renderItems();
          renderInspector();
          showToast(nextAllow
            ? `✅ ${targets.length > 1 ? targets.length + '개 ' : ''}겹침 허용 ON`
            : `🚫 ${targets.length > 1 ? targets.length + '개 ' : ''}겹침 허용 OFF`);
        }
      }
    }
    else if (k === sc.extend) {
      extendSelectedWithoutOverlap(50);
    }
    else if (k === sc.fit) fitToScreen();
    else if (k === sc.view3d) {
      const m3d = document.getElementById('modal-3d');
      if (m3d && m3d.classList.contains('open')) closeModal('modal-3d');
      else open3DModal();
    }
  });

  window.addEventListener('keyup', (e) => {
    if (e.code === 'Space') {
      view.spacePressed = false;
      if (view.mode !== 'pan') svg.classList.remove('mode-pan');
    }
  });

  function nudgeSelected(dx, dy) {
    const plan = activePlan();
    if (!plan || !view.selectedId) return;
    if (view.selectedType === 'item') {
      const targets = (view.selectedIds && view.selectedIds.length > 1)
        ? plan.items.filter(it => view.selectedIds.includes(it.id) && !it.locked)
        : [plan.items.find(it => it.id === view.selectedId)].filter(it => it && !it.locked);
      if (!targets.length) return;
      targets.forEach(item => { item.x += dx; item.y += dy; });
      saveToLocalStorage();
      renderItems();
      renderWires();
    } else if (view.selectedType === 'utility') {
      const u = (plan.utilities || []).find(x => x.id === view.selectedId);
      if (!u) return;
      u.x += dx;
      u.y += dy;
      saveToLocalStorage();
      renderUtilities();
      renderWires();
    }
  }

  // ==================== STORAGE INTERIOR ORGANIZER ====================
  const storageSvg = document.getElementById('storage-svg');
  const msInspector = document.getElementById('ms-inspector');
  let storageCtx = {
    item: null,
    selectedKind: null, // 'comp' | 'box'
    selectedId: null,
    selectedBoxIds: [],
    drag: null,
    scale: 1,
    ox: 20,
    oy: 20,
  };

  function findStorageAtPoint(plan, cmX, cmY, movingCategory = 'owned') {
    if (!plan || movingCategory === 'storage') return null;
    for (let i = plan.items.length - 1; i >= 0; i--) {
      const cand = plan.items[i];
      if (!hasStorageCapability(cand)) continue;
      const box = getItemAABB(cand);
      if (cmX >= box.minX && cmX <= box.maxX && cmY >= box.minY && cmY <= box.maxY) {
        return cand;
      }
    }
    return null;
  }

  function findStorageDropTarget(plan, movingItem) {
    if (!plan || !movingItem) return null;
    if (movingItem.category === 'structure' || movingItem.category === 'space') return null;
    const movingArea = (movingItem.w || 1) * (movingItem.d || 1);
    for (let i = plan.items.length - 1; i >= 0; i--) {
      const cand = plan.items[i];
      if (cand.id === movingItem.id) continue;
      if (!hasStorageCapability(cand)) continue;
      // Allow storing a 'storage' item (e.g. 리빙박스, 미니 수납함, 옷 박스) inside a LARGER storage cabinet (e.g. 옷장, 창고, 서랍장)!
      if (movingItem.category === 'storage') {
        const candArea = (cand.w || 1) * (cand.d || 1);
        if (candArea <= movingArea * 1.1) continue;
      }
      const box = getItemAABB(cand);
      if (movingItem.x >= box.minX && movingItem.x <= box.maxX && movingItem.y >= box.minY && movingItem.y <= box.maxY) {
        return cand;
      }
    }
    return null;
  }

  function findItemsUnderStorage(plan, container) {
    if (!plan || !container) return [];
    const C = getItemAABB(container);
    const contArea = (container.w || 1) * (container.d || 1);
    return plan.items.filter(it => {
      if (it.id === container.id || it.category === 'structure' || it.category === 'space') return false;
      if (it.category === 'storage' && ((it.w || 1) * (it.d || 1)) * 1.1 >= contArea) return false;
      const B = getItemAABB(it);
      return B.minX < C.maxX - 2 && B.maxX > C.minX + 2 && B.minY < C.maxY - 2 && B.maxY > C.minY + 2;
    });
  }

  function renderStorageDropOverlay(plan, target) {
    layerOverlay.innerHTML = '';
    if (!target) return;
    const box = getItemAABB(target);
    const x = box.minX * plan.pxPerCm;
    const y = box.minY * plan.pxPerCm;
    const w = box.w * plan.pxPerCm;
    const h = box.h * plan.pxPerCm;

    layerOverlay.appendChild(svgEl('rect', {
      x: x - 3, y: y - 3, width: w + 6, height: h + 6, rx: 5,
      fill: 'rgba(37, 99, 235, 0.14)', stroke: '#2563eb', 'stroke-width': 2.5, 'stroke-dasharray': '5 3',
      style: 'pointer-events:none;'
    }));

    const label = `📥 '${target.name}'에 넣기`;
    const pillW = label.length * 9 + 18;
    const cx = x + w / 2;
    const cy = y - 16;
    layerOverlay.appendChild(svgEl('rect', {
      x: cx - pillW / 2, y: cy - 11, width: pillW, height: 22, rx: 11,
      fill: '#2563eb', stroke: '#ffffff', 'stroke-width': 1.5, style: 'pointer-events:none;'
    }));
    const t = svgEl('text', {
      x: cx, y: cy + 0.5, 'text-anchor': 'middle', 'dominant-baseline': 'central',
      fill: '#ffffff', 'font-size': 11, 'font-weight': '700', style: 'pointer-events:none;'
    });
    t.textContent = label;
    layerOverlay.appendChild(t);
  }

  function storeItemInsideContainer(plan, itemToStore, container) {
    ensureStorageData(container);
    const st = container.storage;

    // Remove from floor plan & clean wires
    plan.items = plan.items.filter(x => x.id !== itemToStore.id);
    plan.wires = (plan.wires || []).filter(w =>
      !(w.from.kind === 'item' && w.from.id === itemToStore.id) &&
      !(w.to.kind === 'item' && w.to.id === itemToStore.id)
    );

    const cat = window.CATEGORIES[itemToStore.category] || window.CATEGORIES.owned;
    const bw = Math.min(st.widthCm - 8, Math.max(12, Math.round(itemToStore.w)));
    const bh = Math.min(st.heightCm - 8, Math.max(12, Math.round(itemToStore.h || itemToStore.d || 24)));
    const newBox = {
      id: uid('box'),
      name: itemToStore.name + (itemToStore.owner && itemToStore.owner !== '공용' ? `(${itemToStore.owner})` : ''),
      x: Math.max(4, Math.round((st.widthCm - bw) / 2)),
      y: Math.max(4, Math.round((st.heightCm - bh) / 2)),
      w: bw,
      h: bh,
      depth: Math.round(itemToStore.d || 30),
      color: cat.bg,
      strokeColor: cat.color,
      catalogId: itemToStore.catalogId || null,
      sourceItem: deepClone(itemToStore),
    };
    st.boxes.push(newBox);

    view.selectedType = 'item';
    view.selectedId = container.id;
    saveStorageAndSync(container);
    renderAll();

    // Open storage modal with the newly added item selected so user can position it in a compartment!
    openStorageModal(container, newBox.id);
    showToast(`'${itemToStore.name}'을(를) '${container.name}' 내부에 넣었습니다! 원하는 칸에 배치하세요.`);
  }

  function hasStorageCapability(item) {
    return !!(item && item.category === 'storage');
  }

  function buildDefaultStorageForItem(item) {
    const n = item.name || '';
    const isBoxLike = n.includes('박스') || n.includes('수납함') || n.includes('트레이');
    const w = Math.max(item.w, item.d);
    const d = Math.min(item.w, item.d);
    const h = item.h && item.h >= 5 ? item.h : (isBoxLike ? 30 : 120);
    const rows = h <= 45 ? 1 : (h <= 95 ? 2 : 3);
    const pad = Math.min(3, Math.max(1.5, Math.round(Math.min(w, h) * 0.06 * 10) / 10));
    const rowH = Math.round(((h - pad * (rows + 1)) / rows) * 10) / 10;
    const comps = [];
    for (let i = 0; i < rows; i++) {
      comps.push({
        id: uid('comp'),
        name: rows === 1 ? '내부 수납 공간' : `${i + 1}단 칸`,
        x: pad,
        y: Math.round((pad + i * (rowH + pad)) * 10) / 10,
        w: Math.round((w - pad * 2) * 10) / 10,
        h: rowH,
        depth: d,
      });
    }
    return {
      viewType: '정면 (W × H)',
      widthCm: w,
      heightCm: h,
      depthCm: d,
      compartments: comps,
      boxes: [],
    };
  }

  function syncStorageFromItem(item) {
    if (!item || !item.storage) return;
    const st = item.storage;
    if (st.viewType && st.viewType.includes('평면')) return; // Bed top-down view
    const newW = Math.max(item.w, item.d);
    const newD = Math.min(item.w, item.d);
    const newH = item.h && item.h >= 5 ? item.h : st.heightCm;
    const oldW = st.widthCm || newW;
    const oldH = st.heightCm || newH;

    if (newW === oldW && newD === st.depthCm && newH === oldH) return;

    const sx = newW / oldW;
    const sy = newH / oldH;
    st.widthCm = newW;
    st.depthCm = newD;
    st.heightCm = newH;

    (st.compartments || []).forEach(c => {
      c.x = Math.round(c.x * sx * 10) / 10;
      c.y = Math.round(c.y * sy * 10) / 10;
      c.w = Math.max(5, Math.round(c.w * sx * 10) / 10);
      c.h = Math.max(5, Math.round(c.h * sy * 10) / 10);
      c.depth = newD;
    });
    (st.boxes || []).forEach(b => {
      b.x = Math.max(0, Math.min(newW - b.w, Math.round(b.x * sx * 10) / 10));
      b.y = Math.max(0, Math.min(newH - b.h, Math.round(b.y * sy * 10) / 10));
    });
  }

  function ensureStorageData(item) {
    if (item.storage) {
      syncStorageFromItem(item);
      return item.storage;
    }
    const n = item.name || '';
    const tpl = window.DEFAULT_STORAGE_TEMPLATES || {};
    if (n.includes('옷장') && tpl.wardrobe) {
      item.storage = deepClone(tpl.wardrobe);
    } else if (n.includes('주방') && tpl.kitchen) {
      item.storage = deepClone(tpl.kitchen);
    } else if (n.includes('창고') && tpl.warehouse) {
      item.storage = deepClone(tpl.warehouse);
    } else if ((n.includes('서랍장') && (item.w >= 100 || item.d >= 100)) && tpl.drawer) {
      item.storage = deepClone(tpl.drawer);
    } else if (n.includes('선반') && tpl.shelf) {
      item.storage = deepClone(tpl.shelf);
    } else if (n.includes('침대') && tpl.bed) {
      item.storage = deepClone(tpl.bed);
    } else {
      item.storage = buildDefaultStorageForItem(item);
    }
    if ((!item.h || item.h === 0) && item.storage && item.storage.heightCm > 0 && !(item.storage.viewType || '').includes('평면')) {
      item.h = item.storage.heightCm;
    }
    saveToLocalStorage();
    return item.storage;
  }

  function isStorageSyncEnabled(item) {
    if (!item) return false;
    if (item.storageSync === true) return true;
    if (item.storageSync === false) return false;
    const nm = item.name || '';
    if (nm.includes('주방') || nm.includes('창고')) return false;
    return true;
  }

  function syncStorageAcrossPlans(sourceItem) {
    if (!sourceItem || !sourceItem.storage || !isStorageSyncEnabled(sourceItem)) return 0;
    let count = 0;
    const srcName = (sourceItem.name || '').trim();
    state.plans.forEach(pl => {
      (pl.items || []).forEach(other => {
        if (other === sourceItem || other.id === sourceItem.id) return;
        if (!hasStorageCapability(other)) return;
        if (!isStorageSyncEnabled(other)) return;
        const hasBothCat = !!(sourceItem.catalogId && other.catalogId);
        const matchByCat = hasBothCat && sourceItem.catalogId === other.catalogId;
        const matchByName = !hasBothCat && srcName && (other.name || '').trim() === srcName && (sourceItem.owner || '') === (other.owner || '');
        if (matchByCat || matchByName) {
          other.storage = deepClone(sourceItem.storage);
          if (sourceItem.h > 0) other.h = sourceItem.h;
          count++;
        }
      });
    });
    return count;
  }

  function takeBoxOutToFloorplan(containerItem, obj) {
    if (!containerItem || !containerItem.storage || !obj) return;
    const plan = activePlan();
    const st = containerItem.storage;
    pushHistory();
    st.boxes = st.boxes.filter(x => x.id !== obj.id);

    const restored = obj.sourceItem
      ? deepClone(obj.sourceItem)
      : {
          id: uid('it'),
          catalogId: obj.catalogId || null,
          name: (obj.name || '물건').trim() || '물건',
          w: obj.w || 35,
          d: obj.depth || 30,
          h: obj.h || 25,
          owner: obj.owner || '공용',
          category: obj.category || 'item',
          shape: 'rect',
          note: obj.note || '',
          rot: 0,
          opacity: 0.88,
          allowOverlap: false,
          locked: false,
        };
    restored.id = uid('it');
    // Ensure taken-out item is registered in master catalog so it shows up in '가구 목록' search
    if (!restored.catalogId || !(state.catalog || []).some(c => c.id === restored.catalogId)) {
      const rnm = (restored.name || '').trim();
      let existing = (state.catalog || []).find(c => (c.name || '').trim() === rnm);
      if (!existing && rnm) {
        const g = /세탁기|건조기|빨래|건조대|다림판/.test(rnm) ? '빨래'
          : /발매트|휴지|비데|욕실|수건/.test(rnm) ? '화장실'
          : /냉장고|식탁|아일랜드|주방|전자레인지|에어프라이|가스레인지|가스버너|버너|분리수거|냄비|그릇|조리|보리차|식기/.test(rnm) ? '주방'
          : /책상|의자|모니터|프린터|책장/.test(rnm) ? '서재/작업'
          : /침대|매트리스|옷장|화장대|협탁|서랍장|전신거울|옷\s*박스|옷\s*수납|속옷|양말|화장품|리빙박스|미니\s*수납함|제습기/.test(rnm) ? '침실'
          : /소파|리클라이너|거실장|TV장|티비|코타츠|원목\s*탁|에어컨|공기청정기|로봇|청소기|장식장|프로젝터|무드등|스탠드|안마\s*매트|피아노|기타|앰프|굿즈|선반/.test(rnm) ? '거실'
          : '취미/기타';
        existing = {
          id: uid('f'),
          name: rnm,
          w: restored.w || 35,
          d: restored.d || 30,
          h: restored.h || 0,
          owner: restored.owner || '공용',
          category: restored.category || 'owned',
          shape: restored.shape || 'rect',
          group: g,
          note: restored.note || '',
        };
        state.catalog.push(existing);
      }
      if (existing) restored.catalogId = existing.id;
    }
    restored.x = Math.round(containerItem.x + containerItem.w / 2 + restored.w / 2 + 15);
    restored.y = Math.round(containerItem.y);
    plan.items.push(restored);

    storageCtx.selectedId = null;
    storageCtx.selectedKind = null;
    storageCtx.selectedBoxIds = [];
    view.selectedType = 'item';
    view.selectedId = restored.id;
    view.selectedIds = [restored.id];

    saveStorageAndSync(containerItem);
    closeModal('modal-storage');
    renderAll();
    showToast(`'${restored.name}'을(를) 도면으로 꺼냈습니다!`);
  }

  function saveStorageAndSync(item) {
    if (item && item.storage && isStorageSyncEnabled(item)) {
      syncStorageAcrossPlans(item);
    }
    saveToLocalStorage();
  }

  function openStorageModal(item, selectBoxId = null) {
    ensureStorageData(item);
    storageCtx.item = item;
    storageCtx.selectedKind = selectBoxId ? 'box' : null;
    storageCtx.selectedId = selectBoxId;
    storageCtx.selectedBoxIds = selectBoxId ? [selectBoxId] : [];
    storageCtx.selectedCompIds = [];
    storageCtx.drag = null;

    document.getElementById('ms-title').textContent = `📦 ${item.name} 내부 수납 배치`;
    populateStorageCatalogPicker();
    openModal('modal-storage');
    requestAnimationFrame(() => {
      renderStorageCanvas();
      renderStorageInspector();
    });
  }

  function populateStorageCatalogPicker() {
    const sel = document.getElementById('ms-catalog-picker');
    if (!sel) return;
    sel.innerHTML = '<option value="">-- 내 가구/물건 선택 --</option>';
    state.catalog.forEach(c => {
      const opt = document.createElement('option');
      opt.value = c.id;
      opt.textContent = `${c.name}${c.owner && c.owner !== '공용' ? `(${c.owner})` : ''} (${c.w}×${c.d})`;
      sel.appendChild(opt);
    });
  }

  function renderStorageCanvas() {
    const item = storageCtx.item;
    if (!item || !item.storage) return;
    const st = item.storage;

    document.getElementById('ms-subtitle').textContent = `${st.viewType} · W=${st.widthCm} × D=${st.depthCm} / H=${st.heightCm} cm`;

    const rect = storageSvg.getBoundingClientRect();
    const cw = Math.max(300, rect.width);
    const ch = Math.max(260, rect.height);
    const pad = 34;

    const sx = (cw - pad * 2) / st.widthCm;
    const sy = (ch - pad * 2) / st.heightCm;
    const scale = Math.min(sx, sy);
    const ox = (cw - st.widthCm * scale) / 2;
    const oy = (ch - st.heightCm * scale) / 2;
    storageCtx.scale = scale;
    storageCtx.ox = ox;
    storageCtx.oy = oy;

    storageSvg.innerHTML = '';

    // Outer cabinet frame
    storageSvg.appendChild(svgEl('rect', {
      x: ox, y: oy, width: st.widthCm * scale, height: st.heightCm * scale,
      fill: '#e0f2fe', stroke: '#0f172a', 'stroke-width': 2.5, rx: 3
    }));

    // Top width dimension label
    const dimTop = svgEl('text', {
      x: ox + (st.widthCm * scale) / 2, y: oy - 12,
      'text-anchor': 'middle', fill: '#334155', 'font-size': 12, 'font-weight': '700'
    });
    dimTop.textContent = `가로 ${st.widthCm} cm × 높이 ${st.heightCm} cm (깊이 ${st.depthCm} cm)`;
    storageSvg.appendChild(dimTop);

    const calcVisualUnits = (str) => {
      let u = 0;
      for (const ch of String(str || '')) {
        u += /[가-힣ㄱ-ㅎㅏ-ㅣ一-龥]/.test(ch) ? 1.85 : (ch === ' ' ? 0.55 : 1.0);
      }
      return Math.max(1, u);
    };

    // Draw compartments (sky blue)
    (st.compartments || []).forEach(c => {
      const isSel = (storageCtx.selectedKind === 'comp' && storageCtx.selectedId === c.id)
        || (storageCtx.selectedCompIds && storageCtx.selectedCompIds.includes(c.id));
      const gx = ox + c.x * scale;
      const gy = oy + c.y * scale;
      const gw = c.w * scale;
      const gh = c.h * scale;

      const g = svgEl('g', { 'data-skind': 'comp', 'data-sid': c.id, style: 'cursor:move;' });
      g.appendChild(svgEl('rect', {
        x: gx, y: gy, width: gw, height: gh, rx: 2,
        fill: '#93d8f4', 'fill-opacity': 0.85,
        stroke: isSel ? '#2563eb' : '#0369a1',
        'stroke-width': isSel ? 2.6 : 1.2,
      }));

      const lines = [];
      const hasName = !!(c.name && c.name.trim());
      const hasNote = !!(c.note && c.note.trim());
      if (hasName) lines.push({ text: c.name.trim(), kind: 'name' });
      if (gh >= 18) lines.push({ text: `${c.w}×${c.depth || st.depthCm} / H=${c.h}`, kind: 'dim' });
      if (hasNote) lines.push({ text: `📝 ${c.note.trim()}`, kind: 'note' });

      if (lines.length > 0) {
        // Compute compact, box-fitted font sizes so title is never oversized and description ALWAYS fits!
        const padX = 6;
        const availW = Math.max(16, gw - padX * 2);
        const maxLineH = Math.max(7.5, (gh - 6) / lines.length);
        const baseNameFs = Math.max(7.5, Math.min(11, maxLineH * 0.82));
        const baseDimFs  = Math.max(6.8, Math.min(9.2, maxLineH * 0.72));
        const baseNoteFs = Math.max(6.8, Math.min(9.5, maxLineH * 0.78));

        const sizedLines = lines.map(ln => {
          const baseFs = ln.kind === 'name' ? baseNameFs : (ln.kind === 'dim' ? baseDimFs : baseNoteFs);
          const units = calcVisualUnits(ln.text);
          const fitWFs = availW / (units * 0.62);
          const fs = Math.max(6.2, Math.min(baseFs, fitWFs));
          return { ...ln, fs, lh: fs + 2.5 };
        });

        const totalH = sizedLines.reduce((acc, l) => acc + l.lh, 0);
        // Vertically center inside small/medium compartments; place neatly near upper area in very tall ones
        const centerY = gh <= 95 ? (gy + gh / 2) : (gy + Math.min(gh / 2, totalH / 2 + 12));
        let curY = centerY - totalH / 2;

        sizedLines.forEach(ln => {
          curY += ln.lh / 2;
          const tEl = svgEl('text', {
            x: gx + gw / 2,
            y: curY,
            'text-anchor': 'middle',
            'dominant-baseline': 'central',
            fill: ln.kind === 'name' ? '#0f172a' : (ln.kind === 'note' ? '#0369a1' : '#334155'),
            'font-size': ln.fs.toFixed(1),
            'font-weight': ln.kind === 'dim' ? '600' : '700',
            style: 'pointer-events:none;'
          });
          tEl.textContent = ln.text;
          g.appendChild(tEl);
          curY += ln.lh / 2;
        });
      }

      storageSvg.appendChild(g);
    });

    // Draw inner boxes / items (yellow / custom color)
    (st.boxes || []).forEach(b => {
      const isSel = (storageCtx.selectedKind === 'box' && storageCtx.selectedId === b.id)
        || (storageCtx.selectedBoxIds && storageCtx.selectedBoxIds.includes(b.id));
      const gx = ox + b.x * scale;
      const gy = oy + b.y * scale;
      const gw = b.w * scale;
      const gh = b.h * scale;

      const g = svgEl('g', { 'data-skind': 'box', 'data-sid': b.id, style: 'cursor:move;' });
      const boxOpacity = b.opacity !== undefined ? b.opacity : (b.color === 'transparent' ? 0.18 : 0.78);
      const fillCol = b.color === 'transparent' ? '#ffffff' : (b.color || '#FEF08A');
      g.appendChild(svgEl('rect', {
        x: gx, y: gy, width: gw, height: gh, rx: 3,
        fill: fillCol,
        'fill-opacity': boxOpacity,
        stroke: isSel ? '#2563eb' : (b.strokeColor || '#854d0e'),
        'stroke-width': isSel ? 2.6 : 1.6,
        'stroke-dasharray': b.color === 'transparent' || boxOpacity <= 0.4 ? '4 2.5' : 'none',
      }));

      const availW = Math.max(12, gw - 6);
      const nameUnits = calcVisualUnits(b.name || '');
      const showDims = gh > 24;
      const fs = Math.max(6.2, Math.min(10.5, availW / (nameUnits * 0.64), gh / (showDims ? 2.5 : 1.6)));
      const dimText = `${b.w}×${b.depth || 30} H=${b.h}`;
      const dimFs = Math.max(6, Math.min(8.5, fs * 0.84, availW / (calcVisualUnits(dimText) * 0.58)));

      const t1 = svgEl('text', {
        x: gx + gw / 2, y: gy + gh / 2 - (showDims ? dimFs * 0.58 : 0),
        'text-anchor': 'middle', 'dominant-baseline': 'central',
        fill: '#0f172a', 'font-size': fs.toFixed(1), 'font-weight': '700',
        style: 'pointer-events:none;'
      });
      t1.textContent = b.name;
      g.appendChild(t1);

      if (showDims) {
        const t2 = svgEl('text', {
          x: gx + gw / 2, y: gy + gh / 2 + fs * 0.62,
          'text-anchor': 'middle', 'dominant-baseline': 'central',
          fill: '#475569', 'font-size': dimFs.toFixed(1), 'font-weight': '600',
          style: 'pointer-events:none;'
        });
        t2.textContent = dimText;
        g.appendChild(t2);
      }

      storageSvg.appendChild(g);
    });

    // Render 8-direction resize handles for single selected compartment or box (hide during multi-select)
    const isMultiComp = storageCtx.selectedCompIds && storageCtx.selectedCompIds.length > 1;
    const isMultiBox = storageCtx.selectedBoxIds && storageCtx.selectedBoxIds.length > 1;
    if (storageCtx.selectedKind && storageCtx.selectedId && !isMultiBox && !isMultiComp) {
      const selList = storageCtx.selectedKind === 'comp' ? st.compartments : st.boxes;
      const selObj = (selList || []).find(x => x.id === storageCtx.selectedId);
      if (selObj && !selObj.locked && !selObj.sizeLocked) {
        const rx = ox + selObj.x * scale;
        const ry = oy + selObj.y * scale;
        const rw = selObj.w * scale;
        const rh = selObj.h * scale;
        const sHandles = [
          { dir: 'nw', x: rx,          y: ry,          cur: 'nwse-resize' },
          { dir: 'ne', x: rx + rw,     y: ry,          cur: 'nesw-resize' },
          { dir: 'sw', x: rx,          y: ry + rh,     cur: 'nesw-resize' },
          { dir: 'se', x: rx + rw,     y: ry + rh,     cur: 'nwse-resize' },
          { dir: 'e',  x: rx + rw,     y: ry + rh / 2, cur: 'ew-resize' },
          { dir: 'w',  x: rx,          y: ry + rh / 2, cur: 'ew-resize' },
          { dir: 's',  x: rx + rw / 2, y: ry + rh,     cur: 'ns-resize' },
          { dir: 'n',  x: rx + rw / 2, y: ry,          cur: 'ns-resize' },
        ];
        sHandles.forEach(hd => {
          storageSvg.appendChild(svgEl('rect', {
            x: hd.x - 4.5, y: hd.y - 4.5, width: 9, height: 9, rx: 1.5,
            fill: '#ffffff', stroke: '#2563eb', 'stroke-width': 2,
            'data-shandle': 'resize', 'data-sdir': hd.dir,
            style: `cursor:${hd.cur};`
          }));
        });
      }
    }
  }

  function orientStorageBox(st, obj, mode) {
    const w = Number(obj.w) || 20;
    const h = Number(obj.h) || 20;
    const d = Number(obj.depth) || 30;
    if (mode === 'turn') {
      // 90° horizontal turn: swap W <-> D
      obj.w = d;
      obj.depth = w;
      showToast(`'${obj.name}' 90° 회전 (${obj.w}×${obj.depth} H=${obj.h})`);
    } else if (mode === 'lay-side') {
      // Lay sideways: swap W <-> H
      obj.w = h;
      obj.h = w;
      showToast(`'${obj.name}' 옆으로 눕히기/세우기 (${obj.w}×${obj.depth} H=${obj.h})`);
    } else if (mode === 'lay-flat') {
      // Lay flat front-to-back: swap H <-> D
      obj.h = d;
      obj.depth = h;
      showToast(`'${obj.name}' 앞뒤로 눕히기/세우기 (${obj.w}×${obj.depth} H=${obj.h})`);
    }
    // Keep inside cabinet bounds
    obj.x = Math.max(0, Math.min(Math.max(0, st.widthCm - obj.w), obj.x));
    obj.y = Math.max(0, Math.min(Math.max(0, st.heightCm - obj.h), obj.y));
    syncStorageBoxDimsToOutside(obj);
    saveStorageAndSync(storageCtx.item);
    renderStorageCanvas();
    renderStorageInspector();
    renderCatalog();
    renderItems();
  }

  function syncStorageBoxDimsToOutside(obj) {
    if (!obj || !isItemSizeSyncEnabled(obj)) return;
    if (obj.sourceItem) {
      obj.sourceItem.w = obj.w;
      obj.sourceItem.d = obj.depth || 30;
      obj.sourceItem.h = obj.h;
    }
    const cid = obj.sourceItem?.catalogId || obj.catalogId || '';
    const nm = (obj.name || '').trim();
    const baseNm = nm.replace(/\([^)]*\)/g, '').trim();
    const ce = (state.catalog || []).find(c =>
      (cid && c.id === cid) ||
      (nm && (c.name || '').trim() === nm) ||
      (baseNm && (c.name || '').trim() === baseNm)
    );
    if (ce && ce.id !== 'f-obj-free' && ce.id !== 'f-obj-box') {
      ce.w = obj.w;
      ce.d = obj.depth || 30;
      ce.h = obj.h;
      const matchCid = ce.id;
      (state.plans || []).forEach(p => {
        (p.items || []).forEach(it => {
          if (it.catalogId === matchCid && !it.sizeLocked && isItemSizeSyncEnabled(it)) {
            if (it.folded) { it.origW = obj.w; it.origD = obj.depth || 30; }
            else { it.w = obj.w; it.d = obj.depth || 30; }
            it.h = obj.h;
          }
          if (it.storage && Array.isArray(it.storage.boxes)) {
            it.storage.boxes.forEach(b => {
              if (b === obj || b.sizeLocked) return;
              const bcid = b.sourceItem?.catalogId || b.catalogId || '';
              if (bcid === matchCid || (nm && (b.name || '').trim() === nm)) {
                b.w = obj.w;
                b.depth = obj.depth || 30;
                b.h = obj.h;
                if (b.sourceItem) {
                  b.sourceItem.w = obj.w;
                  b.sourceItem.d = obj.depth || 30;
                  b.sourceItem.h = obj.h;
                }
              }
            });
          }
        });
      });
    }
  }

  function syncBoxCategoryToCatalog(obj, newCat) {
    const exactN = (obj.name || '').trim();
    const baseN = exactN.replace(/\([^)]*\)/g, '').trim();
    let ce = state.catalog.find(c =>
      (obj.catalogId && c.id === obj.catalogId) ||
      (obj.sourceItem?.catalogId && c.id === obj.sourceItem.catalogId) ||
      (exactN && (c.name || '').trim() === exactN) ||
      (baseN && (c.name || '').trim() === baseN)
    );
    if (!ce && exactN && !/^(새\s*물건|수납박스|여유\s*공간|새\s*수납)/.test(exactN)) {
      ce = {
        id: uid('f'),
        name: exactN,
        w: obj.w || 35,
        d: obj.depth || obj.d || 30,
        h: obj.h || 20,
        owner: obj.owner || '공용',
        category: newCat,
        shape: 'rect',
        group: obj.group || (newCat === 'item' ? '물건' : '취미/기타'),
        note: obj.note || '',
      };
      state.catalog.push(ce);
    }
    if (ce) {
      ce.category = newCat;
      if (!obj.catalogId) obj.catalogId = ce.id;
      if (obj.sourceItem && !obj.sourceItem.catalogId) obj.sourceItem.catalogId = ce.id;
    }
    // Also propagate category (color/type) to all matching placed items AND stored boxes across all floor plans!
    const matchCid = obj.catalogId || obj.sourceItem?.catalogId || ce?.id || '';
    const matchName = (obj.name || '').trim();
    const catDefSync = window.CATEGORIES[newCat] || window.CATEGORIES.item;
    if (matchCid || matchName) {
      (state.plans || []).forEach(p => {
        (p.items || []).forEach(it => {
          if (it !== obj) {
            const isMatch = matchCid ? (it.catalogId === matchCid) : ((it.name || '').trim() === matchName);
            if (isMatch) it.category = newCat;
          }
          if (it.storage && Array.isArray(it.storage.boxes)) {
            it.storage.boxes.forEach(b => {
              if (b === obj) return;
              const bcid = b.sourceItem?.catalogId || b.catalogId || '';
              const isBMatch = matchCid ? (bcid === matchCid) : ((b.name || '').trim() === matchName);
              if (isBMatch) {
                b.category = newCat;
                b.color = catDefSync.bg;
                b.strokeColor = catDefSync.color;
                if (b.sourceItem) b.sourceItem.category = newCat;
              }
            });
          }
        });
      });
    }
  }

  function renderStorageInspector() {
    const item = storageCtx.item;
    if (!item || !item.storage) return;
    const st = item.storage;

    // Multi-select inspector (2+ compartments selected via Shift/Ctrl+Click): bulk resize & move
    if (storageCtx.selectedCompIds && storageCtx.selectedCompIds.length > 1) {
      const selComps = (st.compartments || []).filter(c => storageCtx.selectedCompIds.includes(c.id));
      if (selComps.length > 1) {
        const sameW = selComps.every(c => c.w === selComps[0].w) ? selComps[0].w : '';
        const sameD = selComps.every(c => (c.depth || st.depthCm) === (selComps[0].depth || st.depthCm)) ? (selComps[0].depth || st.depthCm) : '';
        const sameH = selComps.every(c => c.h === selComps[0].h) ? selComps[0].h : '';
        msInspector.innerHTML = `
          <div class="setting-title">🗄 ${selComps.length}개 수납 칸 다중 선택</div>
          <div class="setting-desc" style="background:var(--bg-subtle);padding:6px 8px;border-radius:6px;border:1px solid var(--border);">
            ${selComps.map(c => escapeAttr(c.name)).join(', ')}
          </div>
          <div class="setting-desc" style="font-size:11px;color:#475569;">
            선택된 칸 중 하나를 드래그하면 함께 이동됩니다.
          </div>
          <div class="field-row-3">
            <div class="field">
              <label>가로 W 일괄</label>
              <input type="number" step="0.5" min="5" id="msi-bcomp-w" value="${sameW}" placeholder="유지" />
            </div>
            <div class="field">
              <label>깊이 D 일괄</label>
              <input type="number" step="0.5" min="5" id="msi-bcomp-d" value="${sameD}" placeholder="유지" />
            </div>
            <div class="field">
              <label>높이 H 일괄</label>
              <input type="number" step="0.5" min="5" id="msi-bcomp-h" value="${sameH}" placeholder="유지" />
            </div>
          </div>
          <button class="btn btn-primary btn-sm btn-block" id="msi-bcomp-apply">✓ 일괄 크기 적용</button>
          <button class="btn btn-sm btn-block" id="msi-bcomp-clear">선택 해제</button>
        `;
        const applyBulkCompDims = () => {
          const wv = document.getElementById('msi-bcomp-w').value;
          const dv = document.getElementById('msi-bcomp-d').value;
          const hv = document.getElementById('msi-bcomp-h').value;
          selComps.forEach(c => {
            if (wv !== '' && Number(wv) >= 5) c.w = Math.min(st.widthCm, Number(wv));
            if (dv !== '' && Number(dv) >= 5) c.depth = Number(dv);
            if (hv !== '' && Number(hv) >= 5) c.h = Math.min(st.heightCm, Number(hv));
          });
          saveStorageAndSync(item);
          renderStorageCanvas();
          showToast(`${selComps.length}개 수납 칸 크기를 일괄 적용했습니다.`);
        };
        document.getElementById('msi-bcomp-apply').onclick = applyBulkCompDims;
        ['msi-bcomp-w', 'msi-bcomp-d', 'msi-bcomp-h'].forEach(id => {
          document.getElementById(id).onchange = applyBulkCompDims;
        });
        document.getElementById('msi-bcomp-clear').onclick = () => {
          storageCtx.selectedCompIds = [];
          storageCtx.selectedId = null;
          storageCtx.selectedKind = null;
          renderStorageCanvas();
          renderStorageInspector();
        };
        return;
      }
    }

    // Multi-select inspector (2+ boxes selected via Shift+Click): bulk Category only
    if (storageCtx.selectedBoxIds && storageCtx.selectedBoxIds.length > 1) {
      const selBoxes = (st.boxes || []).filter(b => storageCtx.selectedBoxIds.includes(b.id));
      if (selBoxes.length > 1) {
        msInspector.innerHTML = `
          <div class="setting-title">📦 ${selBoxes.length}개 물건 다중 선택</div>
          <div class="setting-desc" style="background:var(--bg-subtle);padding:6px 8px;border-radius:6px;border:1px solid var(--border);">
            ${selBoxes.map(b => escapeAttr(b.name)).join(', ')}
          </div>
          <div class="field">
            <label>분류 (속성) 일괄 지정</label>
            <select id="msi-bulk-cat">
              <option value="">-- 변경할 분류 선택 --</option>
              <option value="owned">기소유 가구/가전</option>
              <option value="item">물건</option>
              <option value="storage">수납</option>
              <option value="buy">추가조달</option>
              <option value="discard">보류</option>
            </select>
          </div>
          <button class="btn btn-sm btn-block" id="msi-bulk-clear">선택 해제</button>
        `;
        document.getElementById('msi-bulk-cat').onchange = e => {
          const newCat = e.target.value;
          if (!newCat) return;
          const catDef = window.CATEGORIES[newCat] || window.CATEGORIES.item;
          selBoxes.forEach(obj => {
            obj.category = newCat;
            obj.color = catDef.bg;
            obj.strokeColor = catDef.color;
            if (obj.sourceItem) obj.sourceItem.category = newCat;
            syncBoxCategoryToCatalog(obj, newCat);
          });
          saveStorageAndSync(item);
          renderStorageCanvas();
          renderCatalog();
          showToast(`${selBoxes.length}개 물건의 속성을 일괄 변경했습니다.`);
        };
        document.getElementById('msi-bulk-clear').onclick = () => {
          storageCtx.selectedBoxIds = [];
          storageCtx.selectedId = null;
          storageCtx.selectedKind = null;
          renderStorageCanvas();
          renderStorageInspector();
        };
        return;
      }
    }

    if (storageCtx.selectedKind && storageCtx.selectedId) {
      const list = storageCtx.selectedKind === 'comp' ? st.compartments : st.boxes;
      const obj = list.find(x => x.id === storageCtx.selectedId);
      if (obj) {
        const isBox = storageCtx.selectedKind === 'box';
        const boxShape = obj.shape || obj.sourceItem?.shape || 'rect';
        msInspector.innerHTML = `
          <div class="setting-title">${isBox ? '📦 선택한 물건 / 수납박스' : '🗄 선택한 수납 칸(서랍)'}</div>
          <div class="field">
            <label>가구 이름</label>
            <input type="text" id="msi-name" value="${escapeAttr(obj.name)}" />
          </div>
          ${isBox ? `
          <div class="field-row-2">
            <div class="field">
              <label>분류 (색상)</label>
              <select id="msi-cat">
                <option value="owned" ${(obj.category || obj.sourceItem?.category) === 'owned' ? 'selected' : ''}>기소유 (테라코타)</option>
                <option value="storage" ${(obj.category || obj.sourceItem?.category) === 'storage' ? 'selected' : ''}>수납 (스틸블루)</option>
                <option value="item" ${(obj.category || obj.sourceItem?.category || 'item') === 'item' ? 'selected' : ''}>물건 (크기조절)</option>
                <option value="buy" ${(obj.category || obj.sourceItem?.category) === 'buy' ? 'selected' : ''}>추가조달 (세이지그린)</option>
                <option value="discard" ${(obj.category || obj.sourceItem?.category) === 'discard' ? 'selected' : ''}>보류 (라벤더)</option>
              </select>
            </div>
            <div class="field">
              <label>소유자</label>
              <select id="msi-owner">
                <option value="공용" ${(obj.owner || obj.sourceItem?.owner || '공용') === '공용' ? 'selected' : ''}>공용</option>
                <option value="형" ${(obj.owner || obj.sourceItem?.owner) === '형' ? 'selected' : ''}>형</option>
                <option value="름" ${(obj.owner || obj.sourceItem?.owner) === '름' ? 'selected' : ''}>름</option>
              </select>
            </div>
          </div>
          ${(() => {
            const cid = obj.sourceItem?.catalogId || obj.catalogId || '';
            const nm = (obj.name || '').trim();
            const linkedCat = (state.catalog || []).find(c => (cid && c.id === cid) || (nm && (c.name || '').trim() === nm));
            const curGroup = (linkedCat && linkedCat.group) || obj.group || '물건';
            const groupOpts = ['거실', '침실', '의류', '주방', '서재/작업', '빨래', '화장실', '환경', '인테리어', '취미/기타', '물건', '구조물'];
            return `<div class="field">
              <label>카테고리 (목록 그룹)</label>
              <select id="msi-group">
                ${groupOpts.map(g => `<option value="${g}" ${curGroup === g ? 'selected' : ''}>${g}</option>`).join('')}
              </select>
            </div>`;
          })()}` : ''}
          <div class="field-row-3">
            <div class="field">
              <label>가로 W (cm)</label>
              <input type="number" step="0.5" min="3" id="msi-w" value="${obj.w}" ${obj.sizeLocked ? 'disabled' : ''} />
            </div>
            <div class="field">
              <label>깊이 D (cm)</label>
              <input type="number" step="0.5" min="3" id="msi-d" value="${obj.depth || 30}" ${obj.sizeLocked ? 'disabled' : ''} />
            </div>
            <div class="field">
              <label>높이 H (cm)</label>
              <input type="number" step="0.5" min="3" id="msi-h" value="${obj.h}" ${obj.sizeLocked ? 'disabled' : ''} />
            </div>
          </div>
          ${!isBox ? `
          <div class="field">
            <label>설명 (보관 내용 · 가구 목록 검색 연동)</label>
            <input type="text" id="msi-comp-note" value="${escapeAttr(obj.note || '')}" placeholder="예: 간식, 비상약, 계절옷 등" />
          </div>` : ''}
          ${isBox ? `
          <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin:-2px 0 6px;padding:6px 8px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;">
            <label style="display:flex;align-items:center;gap:6px;font-size:11.5px;font-weight:600;color:#334155;cursor:pointer;margin:0;">
              <input type="checkbox" id="msi-sync-size" ${isItemSizeSyncEnabled(obj) ? 'checked' : ''} />
              <span>🔗 크기 동기화</span>
            </label>
            <button class="btn btn-sm" id="msi-sync-now" style="padding:3px 8px;font-size:11px;" title="이 수납 물건의 크기·속성을 목록 및 모든 평면도·수납함에 즉시 동기화">🔄 지금 동기화</button>
          </div>
          <div class="field">
            <label>회전 / 눕히기 (3D 방향 전환)</label>
            <div style="display:flex;flex-direction:column;gap:5px;">
              <button class="btn btn-sm btn-block" id="msi-turn-wd" title="단축키 R">🔄 90° 회전 (가로 W ↔ 깊이 D)</button>
              <div class="action-row">
                <button class="btn btn-sm" id="msi-lay-wh" style="flex:1" title="단축키 F">⤵ 옆으로 눕히기 (W↔H)</button>
                <button class="btn btn-sm" id="msi-lay-hd" style="flex:1">⤵ 앞뒤 눕히기 (H↔D)</button>
              </div>
            </div>
          </div>
          ${(obj.depth || 0) > st.depthCm ? `
          <div class="setting-desc" style="background:#fef2f2;color:#dc2626;padding:6px 8px;border-radius:6px;border:1px solid #fecaca;font-weight:600;">
            ⚠️ 물건 깊이(${obj.depth}cm)가 수납장 깊이(${st.depthCm}cm)를 초과합니다!
          </div>` : ''}
          <div class="field-row-2">
            <div class="field">
              <label>모양</label>
              <select id="msi-shape">
                <option value="rect" ${boxShape !== 'circle' ? 'selected' : ''}>사각형</option>
                <option value="circle" ${boxShape === 'circle' ? 'selected' : ''}>원형</option>
              </select>
            </div>
            <div class="field">
              <label>투명도 (${Math.round((obj.opacity !== undefined ? obj.opacity : 0.78) * 100)}%)</label>
              <input type="range" min="10" max="100" step="5" id="msi-opacity" value="${Math.round((obj.opacity !== undefined ? obj.opacity : 0.78) * 100)}" />
            </div>
          </div>
          <div class="field">
            <label>메모 / 모델명</label>
            <input type="text" id="msi-note" value="${escapeAttr((() => {
              if (obj.note !== undefined && obj.note !== '') return obj.note;
              if (obj.sourceItem && obj.sourceItem.note) return obj.sourceItem.note;
              const cid = obj.sourceItem?.catalogId || obj.catalogId || '';
              const nm = (obj.name || '').trim();
              const lc = (state.catalog || []).find(c => (cid && c.id === cid) || (nm && (c.name || '').trim() === nm));
              return (lc && lc.note) || '';
            })())}" placeholder="모델명, 비고 등" />
          </div>
          <label class="checkbox-row" style="${obj.folded ? 'background:#eff6ff;border-color:#93c5fd;' : ''}">
            <span>${obj.folded ? '📐 세움 상태 (체크 해제 시 펼침)' : '📐 접어서 세워두기 (세움)'}</span>
            <input type="checkbox" id="msi-folded" ${obj.folded ? 'checked' : ''} />
          </label>
          <label class="checkbox-row">
            <span>위치 잠금</span>
            <input type="checkbox" id="msi-locked" ${obj.locked ? 'checked' : ''} />
          </label>
          <label class="checkbox-row">
            <span>📏 크기 잠금 (크기 조절 방지)</span>
            <input type="checkbox" id="msi-size-locked" ${obj.sizeLocked ? 'checked' : ''} />
          </label>
          <button class="btn btn-primary btn-sm btn-block" id="msi-takeout">📤 도면으로 다시 꺼내기</button>
          ` : ''}
          <div class="action-row">
            <button class="btn btn-sm" id="msi-front" style="flex:1">맨 앞으로</button>
            <button class="btn btn-sm" id="msi-back" style="flex:1">맨 뒤로</button>
          </div>
          <div class="action-row">
            ${isBox ? '<button class="btn btn-sm" id="msi-dup" style="flex:1">⧉ 복제</button>' : ''}
            <button class="btn btn-danger btn-sm" id="msi-del" style="flex:1">✕ 삭제하기</button>
          </div>
        `;
        const findBoxCatalogEntry = (fallbackName, createIfMissing = true) => {
          const cid = obj.sourceItem?.catalogId || obj.catalogId || '';
          const nm = (fallbackName || obj.name || '').trim();
          const baseNm = nm.replace(/\([^)]*\)/g, '').trim();
          let ce = (state.catalog || []).find(c =>
            (cid && c.id === cid) ||
            (nm && (c.name || '').trim() === nm) ||
            (baseNm && (c.name || '').trim() === baseNm)
          );
          if (!ce && createIfMissing && nm && !/^(새\s*물건|수납박스|여유\s*공간|새\s*수납)/.test(nm)) {
            ce = {
              id: uid('f'),
              name: nm,
              w: obj.w || 35,
              d: obj.depth || 30,
              h: obj.h || 20,
              owner: obj.owner || '공용',
              category: obj.category || 'item',
              shape: 'rect',
              group: obj.group || '물건',
              note: obj.note || '',
            };
            state.catalog.push(ce);
          }
          if (ce && ce.id !== 'f-obj-free' && ce.id !== 'f-obj-box') {
            if (!obj.catalogId) obj.catalogId = ce.id;
            if (obj.sourceItem && !obj.sourceItem.catalogId) obj.sourceItem.catalogId = ce.id;
            return ce;
          }
          return null;
        };
        const syncBoxFieldAcrossAll = (ce, oldName, applyFn) => {
          const matchCid = ce ? ce.id : (obj.sourceItem?.catalogId || obj.catalogId || '');
          const matchName = (oldName || obj.name || '').trim();
          if (!matchCid && !matchName) return;
          (state.plans || []).forEach(p => {
            (p.items || []).forEach(it => {
              if (matchCid ? (it.catalogId === matchCid) : (matchName && (it.name || '').trim() === matchName)) {
                applyFn(it, false);
              }
              if (it.storage && Array.isArray(it.storage.boxes)) {
                it.storage.boxes.forEach(b => {
                  if (b === obj) return;
                  const bcid = b.sourceItem?.catalogId || b.catalogId || '';
                  if (matchCid ? (bcid === matchCid) : (matchName && (b.name || '').trim() === matchName)) {
                    applyFn(b, true);
                  }
                });
              }
            });
          });
        };
        const applyBoxName = (e) => {
          const oldName = (obj.name || '').trim();
          const newName = e.target.value;
          obj.name = newName;
          if (isBox) {
            if (obj.sourceItem) obj.sourceItem.name = newName;
            const trimmedNew = newName.trim();
            if (trimmedNew) {
              const ce = findBoxCatalogEntry(oldName);
              if (ce) {
                ce.name = trimmedNew;
                syncBoxFieldAcrossAll(ce, oldName, (target, isB) => {
                  target.name = trimmedNew;
                  if (isB && target.sourceItem) target.sourceItem.name = trimmedNew;
                });
              }
            }
          }
          saveStorageAndSync(item);
          renderStorageCanvas();
          if (isBox) { renderCatalog(); renderItems(); }
        };
        const msiNameEl = document.getElementById('msi-name');
        msiNameEl.oninput = applyBoxName;
        msiNameEl.onchange = applyBoxName;
        msiNameEl.addEventListener('compositionend', applyBoxName);
        const applyBoxDims = () => {
          if (obj.sizeLocked) return;
          const wv = Number(document.getElementById('msi-w').value);
          const hv = Number(document.getElementById('msi-h').value);
          const dv = Number(document.getElementById('msi-d').value);
          if (wv >= 3) obj.w = wv;
          if (hv >= 3) obj.h = hv;
          if (dv >= 3) obj.depth = dv;
          if (isBox && isItemSizeSyncEnabled(obj)) {
            if (obj.sourceItem) {
              if (wv >= 3) obj.sourceItem.w = wv;
              if (dv >= 3) obj.sourceItem.d = dv;
              if (hv >= 3) obj.sourceItem.h = hv;
            }
            const ce = findBoxCatalogEntry();
            if (ce) {
              if (wv >= 3) ce.w = wv;
              if (dv >= 3) ce.d = dv;
              if (hv >= 3) ce.h = hv;
              syncBoxFieldAcrossAll(ce, obj.name, (target, isB) => {
                if (target.sizeLocked) return;
                if (isB) {
                  if (wv >= 3) target.w = wv;
                  if (dv >= 3) target.depth = dv;
                  if (hv >= 3) target.h = hv;
                  if (target.sourceItem) {
                    if (wv >= 3) target.sourceItem.w = wv;
                    if (dv >= 3) target.sourceItem.d = dv;
                    if (hv >= 3) target.sourceItem.h = hv;
                  }
                } else if (isItemSizeSyncEnabled(target)) {
                  if (wv >= 3) target.w = wv;
                  if (dv >= 3) target.d = dv;
                  if (hv >= 3) target.h = hv;
                }
              });
            }
          }
          saveStorageAndSync(item);
          renderStorageCanvas();
          if (isBox) { renderCatalog(); renderItems(); }
        };
        document.getElementById('msi-w').oninput = applyBoxDims;
        document.getElementById('msi-h').oninput = applyBoxDims;
        document.getElementById('msi-d').oninput = applyBoxDims;
        document.getElementById('msi-w').onchange = applyBoxDims;
        document.getElementById('msi-h').onchange = applyBoxDims;
        document.getElementById('msi-d').onchange = applyBoxDims;
        if (!isBox) {
          const compNoteEl = document.getElementById('msi-comp-note');
          if (compNoteEl) {
            const applyCompNote = (e) => {
              obj.note = e.target.value;
              saveStorageAndSync(item);
              renderStorageCanvas();
              renderCatalog();
            };
            compNoteEl.oninput = applyCompNote;
            compNoteEl.onchange = applyCompNote;
            compNoteEl.addEventListener('compositionend', applyCompNote);
          }
        }
        if (isBox) {
          const msiSyncChk = document.getElementById('msi-sync-size');
          if (msiSyncChk) {
            msiSyncChk.onchange = e => {
              obj.syncSize = e.target.checked;
              saveStorageAndSync(item);
              showToast(e.target.checked ? `🔗 '${obj.name}' 크기 동기화 ON` : `🔗 '${obj.name}' 크기 동기화 OFF`);
            };
          }
          const msiSyncNow = document.getElementById('msi-sync-now');
          if (msiSyncNow) {
            msiSyncNow.onclick = () => {
              const ce = findBoxCatalogEntry();
              let cnt = 0;
              if (ce) {
                ce.name = (obj.name || '').trim() || ce.name;
                ce.w = obj.w;
                ce.d = obj.depth || 30;
                ce.h = obj.h || 0;
                if (obj.category) ce.category = obj.category;
                if (obj.owner) ce.owner = obj.owner;
                if (obj.note !== undefined) ce.note = obj.note;
                if (obj.group) ce.group = obj.group;
                syncBoxFieldAcrossAll(ce, obj.name, (target, isB) => {
                  if (target.sizeLocked) return;
                  if (isB) {
                    target.w = obj.w;
                    target.depth = obj.depth || 30;
                    target.h = obj.h || 0;
                    if (obj.category) {
                      const cd = window.CATEGORIES[obj.category] || window.CATEGORIES.item;
                      target.category = obj.category;
                      target.color = cd.bg;
                      target.strokeColor = cd.color;
                    }
                    if (obj.owner) target.owner = obj.owner;
                    if (obj.note !== undefined) target.note = obj.note;
                    if (obj.group) target.group = obj.group;
                    if (target.sourceItem) {
                      target.sourceItem.w = obj.w;
                      target.sourceItem.d = obj.depth || 30;
                      target.sourceItem.h = obj.h || 0;
                      if (obj.category) target.sourceItem.category = obj.category;
                      if (obj.owner) target.sourceItem.owner = obj.owner;
                      if (obj.note !== undefined) target.sourceItem.note = obj.note;
                    }
                  } else {
                    target.w = obj.w;
                    target.d = obj.depth || 30;
                    target.h = obj.h || 0;
                    if (obj.category) target.category = obj.category;
                    if (obj.owner) target.owner = obj.owner;
                    if (obj.note !== undefined) target.note = obj.note;
                    if (obj.group) target.group = obj.group;
                  }
                  cnt++;
                });
              }
              saveStorageAndSync(item);
              renderCatalog();
              renderItems();
              showToast(`🔄 '${obj.name}' (${obj.w}×${obj.depth || 30}×${obj.h || 0}cm) 목록 및 다른 위치 ${cnt}곳 동기화 완료!`);
            };
          }
          const msiSizeLockedEl = document.getElementById('msi-size-locked');
          if (msiSizeLockedEl) {
            msiSizeLockedEl.onchange = e => {
              obj.sizeLocked = e.target.checked;
              saveStorageAndSync(item);
              renderStorageCanvas();
              renderStorageInspector();
              showToast(e.target.checked ? `📏 '${obj.name}' 크기 잠금됨` : `📏 '${obj.name}' 크기 잠금 해제됨`);
            };
          }
          const msiLockedEl = document.getElementById('msi-locked');
          if (msiLockedEl) {
            msiLockedEl.onchange = e => {
              obj.locked = e.target.checked;
              saveStorageAndSync(item);
              renderStorageCanvas();
              renderStorageInspector();
              showToast(e.target.checked ? `🔒 '${obj.name}' 위치 잠금됨` : `🔓 '${obj.name}' 위치 잠금 해제됨`);
            };
          }
          const msiShapeEl = document.getElementById('msi-shape');
          if (msiShapeEl) {
            msiShapeEl.onchange = e => {
              obj.shape = e.target.value;
              if (obj.sourceItem) obj.sourceItem.shape = e.target.value;
              const ce = findBoxCatalogEntry();
              if (ce) {
                ce.shape = e.target.value;
                syncBoxFieldAcrossAll(ce, obj.name, (target, isB) => {
                  target.shape = e.target.value;
                  if (isB && target.sourceItem) target.sourceItem.shape = e.target.value;
                });
              }
              saveStorageAndSync(item);
              renderStorageCanvas();
              renderCatalog();
            };
          }
          const msiFoldedEl = document.getElementById('msi-folded');
          if (msiFoldedEl) {
            msiFoldedEl.onchange = e => {
              if (obj.locked) return;
              if (e.target.checked && !obj.folded) {
                obj.origW = obj.w; obj.origH = obj.h; obj.origD = obj.depth || 30;
                obj.folded = true;
                obj.w = Math.min(obj.origW, obj.origH, obj.origD);
                obj.h = Math.max(obj.origW, obj.origH);
              } else if (!e.target.checked && obj.folded) {
                obj.w = obj.origW || obj.w;
                obj.h = obj.origH || obj.h;
                obj.depth = obj.origD || obj.depth;
                obj.folded = false;
              }
              saveStorageAndSync(item);
              renderStorageCanvas();
              renderStorageInspector();
            };
          }
          const msiDupBtn = document.getElementById('msi-dup');
          if (msiDupBtn) {
            msiDupBtn.onclick = () => {
              const copy = deepClone(obj);
              copy.id = uid('box');
              copy.locked = false;
              copy.x = Math.min(Math.max(0, st.widthCm - copy.w), Math.round((copy.x + 8) * 10) / 10);
              copy.y = Math.min(Math.max(0, st.heightCm - copy.h), Math.round((copy.y + 8) * 10) / 10);
              st.boxes.push(copy);
              storageCtx.selectedKind = 'box';
              storageCtx.selectedId = copy.id;
              storageCtx.selectedBoxIds = [copy.id];
              saveStorageAndSync(item);
              renderStorageCanvas();
              renderStorageInspector();
              showToast(`'${copy.name}' 복제 완료`);
            };
          }
          document.getElementById('msi-cat').onchange = e => {
            const newCat = e.target.value;
            const catDef = window.CATEGORIES[newCat] || window.CATEGORIES.item;
            obj.category = newCat;
            obj.color = catDef.bg;
            obj.strokeColor = catDef.color;
            if (obj.sourceItem) obj.sourceItem.category = newCat;
            syncBoxCategoryToCatalog(obj, newCat);
            saveStorageAndSync(item);
            renderStorageCanvas();
            renderStorageInspector();
            renderCatalog();
            renderItems();
          };
          document.getElementById('msi-owner').onchange = e => {
            obj.owner = e.target.value;
            if (obj.sourceItem) obj.sourceItem.owner = e.target.value;
            const ce = findBoxCatalogEntry();
            if (ce) {
              ce.owner = e.target.value;
              syncBoxFieldAcrossAll(ce, obj.name, (target, isB) => {
                target.owner = e.target.value;
                if (isB && target.sourceItem) target.sourceItem.owner = e.target.value;
              });
            }
            saveStorageAndSync(item);
            renderStorageCanvas();
            renderCatalog();
            renderItems();
          };
          document.getElementById('msi-note').oninput = e => {
            obj.note = e.target.value;
            if (obj.sourceItem) obj.sourceItem.note = e.target.value;
            const ce = findBoxCatalogEntry();
            if (ce) {
              ce.note = e.target.value;
              syncBoxFieldAcrossAll(ce, obj.name, (target, isB) => {
                target.note = e.target.value;
                if (isB && target.sourceItem) target.sourceItem.note = e.target.value;
              });
            }
            saveStorageAndSync(item);
            renderCatalog();
          };
          const msiGroupEl = document.getElementById('msi-group');
          if (msiGroupEl) {
            msiGroupEl.onchange = e => {
              const newGroup = e.target.value;
              obj.group = newGroup;
              if (obj.sourceItem) obj.sourceItem.group = newGroup;
              const ce = findBoxCatalogEntry();
              if (ce) {
                ce.group = newGroup;
                syncBoxFieldAcrossAll(ce, obj.name, (target, isB) => {
                  target.group = newGroup;
                  if (isB && target.sourceItem) target.sourceItem.group = newGroup;
                });
              }
              saveStorageAndSync(item);
              renderCatalog();
              showToast(`📂 '${obj.name}' 카테고리가 [${newGroup}](으)로 변경되었습니다.`);
            };
          }
          const msiOp = document.getElementById('msi-opacity');
          if (msiOp) {
            msiOp.oninput = e => {
              obj.opacity = Number(e.target.value) / 100;
              msiOp.previousElementSibling.textContent = `투명도 (${e.target.value}%)`;
              saveStorageAndSync(item);
              renderStorageCanvas();
            };
          }
          document.getElementById('msi-turn-wd').onclick = () => orientStorageBox(st, obj, 'turn');
          document.getElementById('msi-lay-wh').onclick = () => orientStorageBox(st, obj, 'lay-side');
          document.getElementById('msi-lay-hd').onclick = () => orientStorageBox(st, obj, 'lay-flat');
        }
        const takeoutBtn = document.getElementById('msi-takeout');
        if (takeoutBtn) {
          takeoutBtn.onclick = () => takeBoxOutToFloorplan(item, obj);
        }
        document.getElementById('msi-front').onclick = () => {
          const arr = isBox ? st.boxes : st.compartments;
          const idx = arr.findIndex(x => x.id === obj.id);
          if (idx >= 0) {
            arr.push(arr.splice(idx, 1)[0]);
            saveToLocalStorage();
            renderStorageCanvas();
          }
        };
        document.getElementById('msi-back').onclick = () => {
          const arr = isBox ? st.boxes : st.compartments;
          const idx = arr.findIndex(x => x.id === obj.id);
          if (idx >= 0) {
            arr.unshift(arr.splice(idx, 1)[0]);
            saveToLocalStorage();
            renderStorageCanvas();
          }
        };
        document.getElementById('msi-del').onclick = () => {
          if (isBox) st.boxes = st.boxes.filter(x => x.id !== obj.id);
          else st.compartments = st.compartments.filter(x => x.id !== obj.id);
          storageCtx.selectedId = null;
          storageCtx.selectedKind = null;
          saveToLocalStorage();
          renderStorageCanvas();
          renderStorageInspector();
          renderCatalog();
        };
        return;
      }
    }

    // Cabinet summary / dimensions editor
    const isSyncOn = isStorageSyncEnabled(item);
    msInspector.innerHTML = `
      <div class="setting-card" style="${isSyncOn ? 'background:#eef6fa;border-color:#bae6fd;' : ''}">
        <div class="setting-title">🔄 평면도 간 수납 동기화</div>
        <label class="checkbox-row" style="background:#ffffff;">
          <span>다른 평면도에도 자동 동기화</span>
          <input type="checkbox" id="msc-sync-toggle" ${isSyncOn ? 'checked' : ''} />
        </label>
        <div class="setting-desc">
          ${isSyncOn ? '켜짐: 이 수납함 내부를 바꾸면 다른 평면도의 같은 수납함에도 자동 반영됩니다.' : '꺼짐: 이 평면도에서만 독립적으로 관리됩니다.'}
        </div>
        ${isSyncOn ? '<button class="btn btn-sm btn-block" id="msc-sync-now" style="background:#ffffff;">지금 다른 평면도에 즉시 동기화</button>' : ''}
      </div>
      <div class="setting-card">
        <div class="setting-title">수납장 전체 규격 (cm)</div>
        <div class="field-row-3">
          <div class="field">
            <label>가로 W</label>
            <input type="number" step="1" min="10" id="msc-w" value="${st.widthCm}" />
          </div>
          <div class="field">
            <label>높이 H</label>
            <input type="number" step="1" min="10" id="msc-h" value="${st.heightCm}" />
          </div>
          <div class="field">
            <label>깊이 D</label>
            <input type="number" step="1" min="10" id="msc-d" value="${st.depthCm}" />
          </div>
        </div>
        <button class="btn btn-sm btn-block" id="msc-rebuild" style="margin-top:4px;">🔄 현재 규격에 맞게 칸 초기화</button>
      </div>
      <div class="setting-card">
        <div class="setting-title">내부 구성 현황</div>
        <div class="setting-desc">
          • 수납 칸(서랍): <strong>${(st.compartments || []).length}개</strong><br/>
          • 배치된 물건/박스: <strong>${(st.boxes || []).length}개</strong>
        </div>
      </div>
      <div class="setting-card">
        <div class="setting-title">사용 방법</div>
        <div class="setting-desc">
          • 하늘색은 <strong>수납 칸(서랍)</strong>, 노란색은 안에 넣는 <strong>물건/수납박스</strong>입니다.<br/>
          • 원하는 물건을 드래그해 칸 안에 배치해 보세요.<br/>
          • 변경 내용은 자동으로 저장됩니다.
        </div>
      </div>
    `;
    document.getElementById('msc-sync-toggle').onchange = e => {
      item.storageSync = e.target.checked;
      if (item.storageSync) {
        const n = syncStorageAcrossPlans(item);
        showToast(n > 0 ? `동기화 켜짐 · 다른 평면도 ${n}곳에 반영됨` : '다른 평면도와 수납 동기화가 켜졌습니다.');
      } else {
        showToast('수납 동기화 꺼짐 (이 평면도만 독립 관리)');
      }
      saveToLocalStorage();
      renderStorageInspector();
      renderInspector();
    };
    const syncNowBtn = document.getElementById('msc-sync-now');
    if (syncNowBtn) {
      syncNowBtn.onclick = () => {
        const n = syncStorageAcrossPlans(item);
        saveToLocalStorage();
        showToast(n > 0 ? `다른 평면도 ${n}곳의 '${item.name}' 수납 내용을 동기화했습니다!` : '다른 평면도에 동기화할 같은 수납함이 없습니다.');
      };
    }
    const applyCabinetDims = () => {
      const wv = Number(document.getElementById('msc-w').value);
      const hv = Number(document.getElementById('msc-h').value);
      const dv = Number(document.getElementById('msc-d').value);
      if (wv >= 10) {
        st.widthCm = wv;
        if (item.w >= item.d) item.w = wv; else item.d = wv;
      }
      if (hv >= 10) {
        st.heightCm = hv;
        item.h = hv;
      }
      if (dv >= 10) {
        st.depthCm = dv;
        if (item.w < item.d) item.w = dv; else item.d = dv;
      }
      saveToLocalStorage();
      renderStorageCanvas();
      renderItems();
    };
    document.getElementById('msc-w').oninput = applyCabinetDims;
    document.getElementById('msc-h').oninput = applyCabinetDims;
    document.getElementById('msc-d').oninput = applyCabinetDims;
    document.getElementById('msc-w').onchange = applyCabinetDims;
    document.getElementById('msc-h').onchange = applyCabinetDims;
    document.getElementById('msc-d').onchange = applyCabinetDims;
    document.getElementById('msc-rebuild').onclick = () => {
      const existing = Array.isArray(st.compartments) ? st.compartments : [];
      if (existing.length > 0) {
        // Preserve exact existing compartment count, names, and descriptions!
        const n = existing.length;
        const pad = Math.min(3, Math.max(1.5, Math.round(Math.min(st.widthCm, st.heightCm) * 0.04 * 10) / 10));
        const cols = (n >= 5 && st.widthCm >= 90) ? 2 : 1;
        const rows = Math.ceil(n / cols);
        const colW = Math.round(((st.widthCm - pad * (cols + 1)) / cols) * 10) / 10;
        const rowH = Math.round(((st.heightCm - pad * (rows + 1)) / rows) * 10) / 10;
        existing.forEach((comp, idx) => {
          const col = idx % cols;
          const row = Math.floor(idx / cols);
          comp.x = Math.round((pad + col * (colW + pad)) * 10) / 10;
          comp.y = Math.round((pad + row * (rowH + pad)) * 10) / 10;
          comp.w = colW;
          comp.h = rowH;
          comp.depth = st.depthCm;
        });
        saveStorageAndSync(item);
        renderStorageCanvas();
        renderStorageInspector();
        showToast(`기존 수납 칸 ${n}개를 유지한 채 현재 규격에 맞게 재정렬했습니다.`);
      } else {
        const rebuilt = buildDefaultStorageForItem({ ...item, w: st.widthCm, d: st.depthCm, h: st.heightCm });
        st.compartments = rebuilt.compartments;
        saveStorageAndSync(item);
        renderStorageCanvas();
        renderStorageInspector();
        showToast('현재 크기에 맞게 내부 칸을 재정렬했습니다.');
      }
    };
  }

  storageSvg.addEventListener('mousedown', (e) => {
    if (document.activeElement && ['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON'].includes(document.activeElement.tagName)) {
      document.activeElement.blur();
    }
    const item = storageCtx.item;
    if (!item || !item.storage) return;
    const rect = storageSvg.getBoundingClientRect();
    const cmX = (e.clientX - rect.left - storageCtx.ox) / storageCtx.scale;
    const cmY = (e.clientY - rect.top - storageCtx.oy) / storageCtx.scale;

    // Resize handle inside storage modal
    if (e.target.dataset && e.target.dataset.shandle === 'resize') {
      const list = storageCtx.selectedKind === 'comp' ? item.storage.compartments : item.storage.boxes;
      const obj = (list || []).find(x => x.id === storageCtx.selectedId);
      if (obj && !obj.locked && !obj.sizeLocked) {
        storageCtx.drag = {
          mode: 'resize',
          kind: storageCtx.selectedKind,
          dir: e.target.dataset.sdir,
          obj,
          startX: cmX,
          startY: cmY,
          origX: obj.x,
          origY: obj.y,
          origW: obj.w,
          origH: obj.h,
        };
      }
      return;
    }

    const g = e.target.closest('[data-skind]');
    const isMultiKey = e.shiftKey || e.ctrlKey || e.metaKey;
    if (isMultiKey) e.preventDefault();

    if (!g) {
      if (!isMultiKey) {
        storageCtx.selectedKind = null;
        storageCtx.selectedId = null;
        storageCtx.selectedBoxIds = [];
        storageCtx.selectedCompIds = [];
        renderStorageCanvas();
        renderStorageInspector();
      }
      // Start marquee box-selection drag on empty background
      storageCtx.drag = {
        mode: 'marquee',
        startX: cmX,
        startY: cmY,
        curX: cmX,
        curY: cmY,
        startClientX: e.clientX,
        startClientY: e.clientY,
        additive: isMultiKey,
        moved: false,
      };
      return;
    }
    const kind = g.dataset.skind;
    const id = g.dataset.sid;

    // Shift+Click or Ctrl+Click multi-select for boxes (물건)
    if (isMultiKey && kind === 'box') {
      if (!Array.isArray(storageCtx.selectedBoxIds)) storageCtx.selectedBoxIds = [];
      if (storageCtx.selectedKind === 'box' && storageCtx.selectedId && !storageCtx.selectedBoxIds.includes(storageCtx.selectedId)) {
        storageCtx.selectedBoxIds.push(storageCtx.selectedId);
      }
      const idx = storageCtx.selectedBoxIds.indexOf(id);
      if (idx >= 0) {
        storageCtx.selectedBoxIds.splice(idx, 1);
      } else {
        storageCtx.selectedBoxIds.push(id);
      }
      storageCtx.selectedKind = storageCtx.selectedBoxIds.length ? 'box' : null;
      storageCtx.selectedId = storageCtx.selectedBoxIds[storageCtx.selectedBoxIds.length - 1] || null;
      renderStorageCanvas();
      renderStorageInspector();
      return;
    }

    // Shift+Click or Ctrl+Click multi-select for compartments (수납 칸)
    if (isMultiKey && kind === 'comp') {
      if (!Array.isArray(storageCtx.selectedCompIds)) storageCtx.selectedCompIds = [];
      if (storageCtx.selectedKind === 'comp' && storageCtx.selectedId && !storageCtx.selectedCompIds.includes(storageCtx.selectedId)) {
        storageCtx.selectedCompIds.push(storageCtx.selectedId);
      }
      const idx = storageCtx.selectedCompIds.indexOf(id);
      if (idx >= 0) {
        storageCtx.selectedCompIds.splice(idx, 1);
      } else {
        storageCtx.selectedCompIds.push(id);
      }
      storageCtx.selectedBoxIds = [];
      storageCtx.selectedKind = storageCtx.selectedCompIds.length ? 'comp' : null;
      storageCtx.selectedId = storageCtx.selectedCompIds[storageCtx.selectedCompIds.length - 1] || null;
      renderStorageCanvas();
      renderStorageInspector();
      return;
    }

    // Clicking a compartment that is already part of an active multi-selection -> move all selected compartments together!
    if (kind === 'comp' && storageCtx.selectedCompIds && storageCtx.selectedCompIds.length > 1 && storageCtx.selectedCompIds.includes(id)) {
      const selComps = (item.storage.compartments || []).filter(c => storageCtx.selectedCompIds.includes(c.id));
      storageCtx.drag = {
        mode: 'move-comp-group',
        clickedId: id,
        comps: selComps.map(c => ({ obj: c, origX: c.x, origY: c.y })),
        startX: cmX,
        startY: cmY,
        startClientX: e.clientX,
        startClientY: e.clientY,
        moved: false,
      };
      return;
    }

    // Clicking a box that is already part of an active multi-selection -> allow dragging all selected boxes together!
    if (kind === 'box' && storageCtx.selectedBoxIds && storageCtx.selectedBoxIds.length > 1 && storageCtx.selectedBoxIds.includes(id)) {
      const selBoxes = (item.storage.boxes || []).filter(b => storageCtx.selectedBoxIds.includes(b.id) && !b.locked);
      storageCtx.drag = {
        mode: 'move-group',
        clickedId: id,
        boxes: selBoxes.map(b => ({ obj: b, origX: b.x, origY: b.y })),
        startX: cmX,
        startY: cmY,
        startClientX: e.clientX,
        startClientY: e.clientY,
        moved: false,
      };
      return;
    }

    storageCtx.selectedKind = kind;
    storageCtx.selectedId = id;
    storageCtx.selectedBoxIds = kind === 'box' ? [id] : [];
    storageCtx.selectedCompIds = kind === 'comp' ? [id] : [];
    renderStorageCanvas();
    renderStorageInspector();

    const list = kind === 'comp' ? item.storage.compartments : item.storage.boxes;
    const obj = list.find(x => x.id === id);
    if (!obj) return;

    const now = Date.now();
    if (lastStorageClick.id === id && (now - lastStorageClick.time) < 380) {
      lastStorageClick = { id: null, time: 0 };
      if (kind === 'box') {
        takeBoxOutToFloorplan(item, obj);
      } else {
        openInlineRename(e.clientX, e.clientY, obj.name, (newName) => {
          obj.name = newName;
          saveStorageAndSync(item);
          renderStorageCanvas();
          renderStorageInspector();
        });
      }
      return;
    }
    lastStorageClick = { id, time: now };
    if (obj.locked) return;
    storageCtx.drag = {
      mode: 'move',
      obj,
      origX: obj.x,
      origY: obj.y,
      offX: cmX - obj.x,
      offY: cmY - obj.y,
      startClientX: e.clientX,
      startClientY: e.clientY,
      moved: false,
    };
  });

  window.addEventListener('mousemove', (e) => {
    if (!storageCtx.drag || !storageCtx.item) return;
    const st = storageCtx.item.storage;
    const rect = storageSvg.getBoundingClientRect();
    const cmX = (e.clientX - rect.left - storageCtx.ox) / storageCtx.scale;
    const cmY = (e.clientY - rect.top - storageCtx.oy) / storageCtx.scale;
    const d = storageCtx.drag;

    if (d.mode === 'marquee') {
      if (!d.moved && Math.hypot(e.clientX - d.startClientX, e.clientY - d.startClientY) < 4) return;
      d.moved = true;
      d.curX = cmX;
      d.curY = cmY;
      renderStorageCanvas();
      // Draw selection marquee rectangle
      const mx = storageCtx.ox + Math.min(d.startX, d.curX) * storageCtx.scale;
      const my = storageCtx.oy + Math.min(d.startY, d.curY) * storageCtx.scale;
      const mw = Math.abs(d.curX - d.startX) * storageCtx.scale;
      const mh = Math.abs(d.curY - d.startY) * storageCtx.scale;
      storageSvg.appendChild(svgEl('rect', {
        x: mx, y: my, width: mw, height: mh,
        fill: 'rgba(37, 99, 235, 0.12)', stroke: '#2563eb', 'stroke-width': 1.5, 'stroke-dasharray': '4 3',
        style: 'pointer-events:none;'
      }));
      return;
    }

    if (d.mode === 'move-group' || d.mode === 'move-comp-group') {
      if (!d.moved && Math.hypot(e.clientX - d.startClientX, e.clientY - d.startClientY) < 4) return;
      d.moved = true;
      const dx = cmX - d.startX;
      const dy = cmY - d.startY;
      const entries = d.mode === 'move-comp-group' ? d.comps : d.boxes;
      entries.forEach(entry => {
        entry.obj.x = Math.max(0, Math.min(st.widthCm - entry.obj.w, Math.round((entry.origX + dx) * 2) / 2));
        entry.obj.y = Math.max(0, Math.min(st.heightCm - entry.obj.h, Math.round((entry.origY + dy) * 2) / 2));
      });
      renderStorageCanvas();
      return;
    }

    const obj = d.obj;
    if (d.mode === 'resize') {
      const dx = cmX - d.startX;
      const dy = cmY - d.startY;
      let nx = d.origX, ny = d.origY, nw = d.origW, nh = d.origH;
      const minSz = 4;

      if (d.dir.includes('e')) {
        nw = Math.max(minSz, Math.min(st.widthCm - nx, Math.round((d.origW + dx) * 2) / 2));
      } else if (d.dir.includes('w')) {
        const maxLeft = d.origX + d.origW - minSz;
        nx = Math.max(0, Math.min(maxLeft, Math.round((d.origX + dx) * 2) / 2));
        nw = Math.round((d.origX + d.origW - nx) * 2) / 2;
      }

      if (d.dir.includes('s')) {
        nh = Math.max(minSz, Math.min(st.heightCm - ny, Math.round((d.origH + dy) * 2) / 2));
      } else if (d.dir.includes('n')) {
        const maxTop = d.origY + d.origH - minSz;
        ny = Math.max(0, Math.min(maxTop, Math.round((d.origY + dy) * 2) / 2));
        nh = Math.round((d.origY + d.origH - ny) * 2) / 2;
      }

      obj.x = nx; obj.y = ny; obj.w = nw; obj.h = nh;
      renderStorageCanvas();
      const wi = document.getElementById('msi-w');
      const hi = document.getElementById('msi-h');
      if (wi) wi.value = obj.w;
      if (hi) hi.value = obj.h;
      return;
    }

    // 4px deadzone so simple clicks NEVER shift box/compartment coordinates!
    if (!d.moved && Math.hypot(e.clientX - d.startClientX, e.clientY - d.startClientY) < 4) return;
    d.moved = true;
    obj.x = Math.max(0, Math.min(st.widthCm - obj.w, Math.round((cmX - d.offX) * 2) / 2));
    obj.y = Math.max(0, Math.min(st.heightCm - obj.h, Math.round((cmY - d.offY) * 2) / 2));
    renderStorageCanvas();
  });

  window.addEventListener('mouseup', () => {
    if (!storageCtx.drag) return;
    const d = storageCtx.drag;
    storageCtx.drag = null;
    const item = storageCtx.item;

    if (d.mode === 'marquee' && item && item.storage) {
      if (d.moved) {
        const x0 = Math.min(d.startX, d.curX), x1 = Math.max(d.startX, d.curX);
        const y0 = Math.min(d.startY, d.curY), y1 = Math.max(d.startY, d.curY);
        const hits = (item.storage.boxes || []).filter(b =>
          b.x < x1 && (b.x + b.w) > x0 && b.y < y1 && (b.y + b.h) > y0
        ).map(b => b.id);
        const base = d.additive && Array.isArray(storageCtx.selectedBoxIds) ? [...storageCtx.selectedBoxIds] : [];
        hits.forEach(hid => { if (!base.includes(hid)) base.push(hid); });
        storageCtx.selectedBoxIds = base;
        storageCtx.selectedKind = base.length ? 'box' : null;
        storageCtx.selectedId = base.length ? base[base.length - 1] : null;
      }
      renderStorageCanvas();
      renderStorageInspector();
      return;
    }

    if (d.mode === 'move-group' || d.mode === 'move-comp-group') {
      if (!d.moved) {
        if (d.mode === 'move-comp-group') {
          storageCtx.selectedKind = 'comp';
          storageCtx.selectedId = d.clickedId;
          storageCtx.selectedCompIds = [d.clickedId];
          storageCtx.selectedBoxIds = [];
        } else {
          storageCtx.selectedKind = 'box';
          storageCtx.selectedId = d.clickedId;
          storageCtx.selectedBoxIds = [d.clickedId];
          storageCtx.selectedCompIds = [];
        }
        renderStorageCanvas();
        renderStorageInspector();
        return;
      }
      saveStorageAndSync(item);
      return;
    }

    if (d.mode === 'resize') {
      if (d.kind === 'box' && d.obj) {
        syncStorageBoxDimsToOutside(d.obj);
      }
      saveStorageAndSync(item);
      renderStorageCanvas();
      renderStorageInspector();
      renderCatalog();
      renderItems();
      return;
    }

    if (d.moved) {
      saveStorageAndSync(item);
    }
  });

  document.getElementById('ms-add-item').onclick = () => {
    const item = storageCtx.item;
    if (!item || !item.storage) return;
    const st = item.storage;
    storageCtx.selectedKind = null;
    storageCtx.selectedId = null;
    renderStorageCanvas();
    const defW = Math.min(30, Math.max(10, Math.round(st.widthCm * 0.4)));
    const defH = Math.min(20, Math.max(8, Math.round(st.heightCm * 0.4)));
    const defD = Math.min(30, Math.max(10, Math.round(st.depthCm * 0.8)));

    msInspector.innerHTML = `
      <div class="setting-title">➕ 새 물건 직접 추가</div>
      <div class="field">
        <label>물건 이름 *</label>
        <input type="text" id="ms-new-name" placeholder="예: 드라이기, 겨울이불, 공구함" />
      </div>
      <div class="field-row-3">
        <div class="field">
          <label>가로 W</label>
          <input type="number" step="1" min="4" id="ms-new-w" value="${defW}" />
        </div>
        <div class="field">
          <label>높이 H</label>
          <input type="number" step="1" min="4" id="ms-new-h" value="${defH}" />
        </div>
        <div class="field">
          <label>깊이 D</label>
          <input type="number" step="1" min="4" id="ms-new-d" value="${defD}" />
        </div>
      </div>
      <div class="field-row-2">
        <div class="field">
          <label>소유자</label>
          <select id="ms-new-owner">
            <option value="공용">공용</option>
            <option value="형">형</option>
            <option value="름">름</option>
          </select>
        </div>
        <div class="field">
          <label>색상</label>
          <select id="ms-new-color">
            <option value="#FEF08A">노랑 (수납품)</option>
            <option value="#F1F5F9">슬레이트 (물건)</option>
            <option value="#FDF2EE">테라코타 (가전/가구)</option>
            <option value="#FBCFE8">분홍 (아름)</option>
            <option value="#BFDBFE">파랑 (수형)</option>
            <option value="#BBF7D0">연초록</option>
          </select>
        </div>
      </div>
      <label class="checkbox-row">
        <span>왼쪽 '내 가구 목록'에도 함께 등록</span>
        <input type="checkbox" id="ms-new-reg-cat" checked />
      </label>
      <div class="action-row">
        <button class="btn btn-sm" id="ms-new-cancel" style="flex:1">취소</button>
        <button class="btn btn-primary btn-sm" id="ms-new-submit" style="flex:1">수납함에 넣기</button>
      </div>
    `;
    document.getElementById('ms-new-name').focus();
    document.getElementById('ms-new-cancel').onclick = () => renderStorageInspector();
    document.getElementById('ms-new-submit').onclick = () => {
      const name = document.getElementById('ms-new-name').value.trim();
      const w = Math.max(4, Number(document.getElementById('ms-new-w').value) || defW);
      const h = Math.max(4, Number(document.getElementById('ms-new-h').value) || defH);
      const d = Math.max(4, Number(document.getElementById('ms-new-d').value) || defD);
      const owner = document.getElementById('ms-new-owner').value;
      const color = document.getElementById('ms-new-color').value;
      const regCat = document.getElementById('ms-new-reg-cat').checked;
      if (!name) {
        showToast('물건 이름을 입력하세요.');
        return;
      }

      let catId = null;
      if (regCat) {
        catId = uid('f');
        state.catalog.unshift({
          id: catId, name, w, d, h, owner,
          category: 'item', shape: 'rect', group: '물건', note: `${item.name} 보관`
        });
        populateStorageCatalogPicker();
      }

      const bw = Math.min(st.widthCm - 4, w);
      const bh = Math.min(st.heightCm - 4, h);
      const newBox = {
        id: uid('box'),
        name: name + (owner !== '공용' ? `(${owner})` : ''),
        x: Math.max(2, Math.round((st.widthCm - bw) / 2)),
        y: Math.max(2, Math.round((st.heightCm - bh) / 2)),
        w: bw,
        h: bh,
        depth: d,
        color,
        strokeColor: '#475569',
        catalogId: catId,
        sourceItem: {
          id: uid('it'), catalogId: catId, name, w, d, h, owner,
          category: 'item', shape: 'rect', note: '', rot: 0, opacity: 0.88, allowOverlap: false, locked: false
        }
      };
      st.boxes.push(newBox);
      storageCtx.selectedKind = 'box';
      storageCtx.selectedId = newBox.id;
      saveToLocalStorage();
      renderStorageCanvas();
      renderStorageInspector();
      renderCatalog();
      showToast(`'${name}'을(를) '${item.name}'에 넣었습니다!`);
    };
  };

  document.getElementById('ms-add-from-catalog').onclick = () => {
    const item = storageCtx.item;
    const cid = document.getElementById('ms-catalog-picker').value;
    if (!item || !item.storage || !cid) {
      showToast('넣을 물건을 목록에서 선택하세요.');
      return;
    }
    const c = state.catalog.find(x => x.id === cid);
    if (!c) return;
    const st = item.storage;
    const cat = window.CATEGORIES[c.category] || window.CATEGORIES.owned;
    const bw = Math.min(st.widthCm - 8, Math.max(12, Math.round(c.w)));
    const bh = Math.min(st.heightCm - 8, Math.max(12, Math.round(c.h || c.d || 24)));
    const newBox = {
      id: uid('box'),
      name: c.name + (c.owner && c.owner !== '공용' ? `(${c.owner})` : ''),
      x: Math.max(4, Math.round((st.widthCm - bw) / 2)),
      y: Math.max(4, Math.round((st.heightCm - bh) / 2)),
      w: bw,
      h: bh,
      depth: Math.round(c.d || 30),
      color: cat.bg,
      strokeColor: cat.color,
      catalogId: c.id,
      sourceItem: {
        id: uid('it'),
        catalogId: c.id,
        name: c.name,
        w: c.w,
        d: c.d,
        h: c.h || 0,
        owner: c.owner || '공용',
        category: c.category,
        shape: c.shape || 'rect',
        note: c.note || '',
        rot: 0,
        opacity: 0.88,
        allowOverlap: false,
        locked: false,
      },
    };
    st.boxes.push(newBox);
    storageCtx.selectedKind = 'box';
    storageCtx.selectedId = newBox.id;
    saveToLocalStorage();
    renderStorageCanvas();
    renderStorageInspector();
    renderCatalog();
    showToast(`'${c.name}'을(를) 수납함에 넣었습니다!`);
  };

  document.getElementById('ms-add-box').onclick = () => {
    const item = storageCtx.item;
    if (!item || !item.storage) return;
    const st = item.storage;
    const bw = Math.min(40, Math.round(st.widthCm * 0.35));
    const bh = Math.min(24, Math.round(st.heightCm * 0.2));
    const newBox = {
      id: uid('box'),
      name: '새 수납박스',
      x: Math.round((st.widthCm - bw) / 2),
      y: Math.round((st.heightCm - bh) / 2),
      w: bw,
      h: bh,
      depth: Math.min(35, st.depthCm),
      color: '#FEF08A',
      opacity: 0.35,
    };
    st.boxes.push(newBox);
    storageCtx.selectedKind = 'box';
    storageCtx.selectedId = newBox.id;
    saveToLocalStorage();
    renderStorageCanvas();
    renderStorageInspector();
  };

  document.getElementById('ms-add-comp').onclick = () => {
    const item = storageCtx.item;
    if (!item || !item.storage) return;
    const st = item.storage;
    const cw = Math.min(60, Math.round(st.widthCm * 0.45));
    const ch = Math.min(35, Math.round(st.heightCm * 0.25));
    const newComp = {
      id: uid('comp'),
      name: '새 수납 칸',
      x: 4,
      y: 4,
      w: cw,
      h: ch,
      depth: st.depthCm,
    };
    st.compartments.push(newComp);
    storageCtx.selectedKind = 'comp';
    storageCtx.selectedId = newComp.id;
    saveToLocalStorage();
    renderStorageCanvas();
    renderStorageInspector();
  };

  // ==================== EXPORT / SAVE / LOAD ====================
  function exportJSON() {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `가구배치_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    showToast('배치 파일(.json)이 저장되었습니다.');
  }

  function exportPNG() {
    const plan = activePlan();
    if (!plan) return;

    // Build a clean standalone SVG covering the floorplan + all placed items
    const scaleOut = 2; // 2x retina crispness
    const pad = 40;
    const width = plan.imgWidth + pad * 2;
    const height = plan.imgHeight + pad * 2;

    const cloneSvg = svg.cloneNode(true);
    cloneSvg.setAttribute('width', width);
    cloneSvg.setAttribute('height', height);
    cloneSvg.setAttribute('viewBox', `${-pad} ${-pad} ${width} ${height}`);
    const vp = cloneSvg.querySelector('#viewport-group');
    vp.setAttribute('transform', 'translate(0,0) scale(1)');
    // Hide guides/overlay/selection
    cloneSvg.querySelector('#layer-guides').innerHTML = '';
    cloneSvg.querySelector('#layer-overlay').innerHTML = '';

    // White background
    const bg = document.createElementNS(SVG_NS, 'rect');
    bg.setAttribute('x', -pad);
    bg.setAttribute('y', -pad);
    bg.setAttribute('width', width);
    bg.setAttribute('height', height);
    bg.setAttribute('fill', '#ffffff');
    cloneSvg.insertBefore(bg, vp);

    const xml = new XMLSerializer().serializeToString(cloneSvg);
    const svgBlob = new Blob([xml], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);

    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = width * scaleOut;
      canvas.height = height * scaleOut;
      const ctx = canvas.getContext('2d');
      ctx.scale(scaleOut, scaleOut);
      ctx.drawImage(img, 0, 0);
      URL.revokeObjectURL(url);

      const link = document.createElement('a');
      link.download = `${plan.name.replace(/[^\w가-힣\s-]/g, '')}_배치도.png`;
      link.href = canvas.toDataURL('image/png');
      link.click();
      showToast('고해상도 PNG 배치도가 저장되었습니다!');
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      showToast('PNG 내보내기 중 오류가 발생했습니다.');
    };
    img.src = url;
  }

  // ==================== MODALS & UI BINDINGS ====================
  function openModal(id) { document.getElementById(id).classList.add('open'); }
  function closeModal(id) {
    document.getElementById(id).classList.remove('open');
    if (id === 'modal-storage') {
      saveStorageAndSync(storageCtx.item);
    }
  }

  function bindUI() {
    // Sidebar tabs
    document.querySelectorAll('.sidebar-tab').forEach(tab => {
      tab.onclick = () => {
        document.querySelectorAll('.sidebar-tab').forEach(t => t.classList.remove('active'));
        document.querySelectorAll('.sidebar-panel').forEach(p => p.classList.remove('active'));
        tab.classList.add('active');
        document.getElementById(`panel-${tab.dataset.tab}`).classList.add('active');
      };
    });

    // Subbar plan management buttons
    document.getElementById('btn-sub-add-plan').onclick = () => document.getElementById('input-add-plan').click();
    document.getElementById('btn-sub-dup-plan').onclick = duplicateActivePlan;
    document.getElementById('btn-sub-del-plan').onclick = deleteActivePlan;

    // Tools
    document.getElementById('tool-select').onclick = () => setMode('select');
    document.getElementById('tool-pan').onclick = () => setMode('pan');
    document.getElementById('tool-ruler').onclick = () => setMode(view.mode === 'ruler' ? 'select' : 'ruler');
    document.getElementById('tool-wire').onclick = () => setMode(view.mode === 'wire' ? 'select' : 'wire');
    document.getElementById('tool-calibrate').onclick = () => setMode('calibrate');
    const autoArchBtn = document.getElementById('btn-auto-arch');
    if (autoArchBtn) {
      autoArchBtn.onclick = () => {
        const plan = activePlan();
        if (!plan) return;
        autoPlaceArchitectureForPlan(plan);
      };
    }
    document.getElementById('btn-start-calibrate').onclick = () => setMode('calibrate');
    document.getElementById('mode-banner-cancel').onclick = () => setMode('select');

    // Toggles
    document.getElementById('toggle-grid').onclick = () => {
      state.settings.showGrid = !state.settings.showGrid;
      saveToLocalStorage(); updateToggleButtons(); renderGrid();
    };
    document.getElementById('toggle-snap').onclick = () => {
      state.settings.snapEnabled = !state.settings.snapEnabled;
      saveToLocalStorage(); updateToggleButtons();
      showToast(state.settings.snapEnabled ? '5cm 자석 스냅 켜짐' : '자석 스냅 꺼짐');
    };
    document.getElementById('toggle-overlap').onclick = () => {
      state.settings.checkOverlap = !state.settings.checkOverlap;
      saveToLocalStorage(); updateToggleButtons(); renderItems();
    };
    document.getElementById('toggle-interior').onclick = () => {
      state.settings.interiorView = !state.settings.interiorView;
      saveToLocalStorage();
      updateToggleButtons();
      renderItems();
      showToast(state.settings.interiorView ? '🎨 인테리어 탑뷰 모드가 켜졌습니다!' : '기본 색상 도면 모드로 돌아갑니다.');
    };
    document.getElementById('toggle-utils').onclick = () => {
      state.settings.showUtilities = !state.settings.showUtilities;
      saveToLocalStorage(); updateToggleButtons(); renderUtilities(); renderWires();
      showToast(state.settings.showUtilities ? '콘센트·설비·연결선을 표시합니다.' : '콘센트·설비·연결선을 숨겼습니다.');
    };
    const visChkEl = document.getElementById('toggle-utility-visible');
    if (visChkEl) {
      visChkEl.onchange = (e) => {
        state.settings.showUtilities = e.target.checked;
        saveToLocalStorage(); updateToggleButtons(); renderUtilities(); renderWires();
        showToast(state.settings.showUtilities ? '콘센트·설비·연결선을 표시합니다.' : '콘센트·설비·연결선을 숨겼습니다.');
      };
    }
    document.getElementById('toggle-utility-symbol').onchange = (e) => {
      state.settings.utilitySymbolMode = e.target.checked;
      saveToLocalStorage();
      renderUtilities();
      showToast(e.target.checked ? '설비/콘센트를 작은 기호로만 표기합니다.' : '설비/콘센트를 전체 문구로 표기합니다.');
    };

    // Undo / Redo / Shortcuts / Save / Load / Export
    document.getElementById('btn-undo').onclick = undo;
    document.getElementById('btn-redo').onclick = redo;
    document.getElementById('btn-3d-view').onclick = open3DModal;
    document.getElementById('btn-shortcuts').onclick = () => {
      listeningShortcutAction = null;
      renderShortcutsModal();
      openModal('modal-shortcuts');
    };
    document.getElementById('btn-sync-update').onclick = () => {
      const infoEl = document.getElementById('sync-data-info');
      if (infoEl) {
        const planCnt = (state.plans || []).length;
        const catCnt = (state.catalog || []).filter(c => c.category !== 'space' && c.category !== 'structure').length;
        const exportedAt = window.SAVED_APP_STATE?.exportedAt ? ` · 파일 기준일: ${window.SAVED_APP_STATE.exportedAt}` : '';
        infoEl.textContent = `평면도 ${planCnt}개 · 등록 가구 ${catCnt}개${exportedAt}`;
      }
      openModal('modal-sync');
    };
    document.getElementById('btn-export-github-js').onclick = () => {
      const payload = deepClone(state);
      payload.exportedAt = new Date().toLocaleString('ko-KR');
      const jsContent =
        `// Exported from 가구 배치 플래너 (${payload.exportedAt})\n` +
        `// Replace furniture_floorplans.js in your folder / GitHub repo to sync all floor plans & layouts.\n` +
        `window.SAVED_APP_STATE = ${JSON.stringify(payload)};\n` +
        `window.BUILTIN_FLOORPLANS = window.SAVED_APP_STATE.plans;\n`;
      const blob = new Blob([jsContent], { type: 'application/javascript;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'furniture_floorplans.js';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showToast('furniture_floorplans.js 생성 완료! GitHub 폴더에 덮어쓰기 후 푸시하세요.');
    };
    document.getElementById('btn-force-reload').onclick = () => {
      const base = window.location.href.split('?')[0].split('#')[0];
      window.location.href = `${base}?v=${Date.now()}`;
    };
    document.getElementById('btn-reset-shortcuts').onclick = () => {
      state.settings.shortcuts = { ...DEFAULT_SHORTCUTS };
      listeningShortcutAction = null;
      saveToLocalStorage();
      syncShortcutLabels();
      renderShortcutsModal();
      showToast('단축키가 기본값으로 복원되었습니다.');
    };
    document.getElementById('btn-save-json').onclick = exportJSON;
    document.getElementById('btn-export-png').onclick = exportPNG;
    document.getElementById('btn-load-json').onclick = () => document.getElementById('input-load-json').click();

    document.getElementById('input-load-json').onchange = (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(reader.result);
          if (parsed && Array.isArray(parsed.plans)) {
            pushHistory();
            state = parsed;
            view.selectedId = null;
            view.selectedType = null;
            saveToLocalStorage();
            renderAll();
            fitToScreen();
            showToast('배치 파일을 불러왔습니다!');
          }
        } catch (err) {
          showToast('올바른 JSON 파일이 아닙니다.');
        }
      };
      reader.readAsText(file);
      e.target.value = '';
    };

    // Add custom floorplan image
    document.getElementById('input-add-plan').onchange = (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          // Auto-compress large uploaded floor plan images so localStorage never overflows!
          const maxDim = 1400;
          let tw = img.naturalWidth, th = img.naturalHeight;
          let finalData = reader.result;
          if (tw > maxDim || th > maxDim || finalData.length > 220000) {
            const ratio = Math.min(1, maxDim / Math.max(tw, th));
            tw = Math.round(tw * ratio);
            th = Math.round(th * ratio);
            const c = document.createElement('canvas');
            c.width = tw; c.height = th;
            const ctx = c.getContext('2d');
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, tw, th);
            ctx.drawImage(img, 0, 0, tw, th);
            finalData = c.toDataURL('image/jpeg', 0.86);
          }
          pushHistory();
          const newPlan = {
            id: uid('plan'),
            name: file.name.replace(/\.[^.]+$/, '').slice(0, 22) || '새 평면도',
            subtitle: '축척 보정(📐)을 실행해 정확한 비율을 맞추세요',
            imageData: finalData,
            imgWidth: tw,
            imgHeight: th,
            pxPerCm: 0.6,
            flipX: false,
            flipY: false,
            opacity: 0.95,
            needsCalibration: true,
            items: [],
            utilities: [],
            rulers: [],
          };
          state.plans.push(newPlan);
          state.activePlanId = newPlan.id;
          view.selectedId = null;
          view.selectedType = null;
          view.selectedIds = [];
          saveToLocalStorage();
          renderAll();
          fitToScreen();
          setMode('calibrate');
          setTimeout(() => {
            alert('📐 새 평면도가 추가되었습니다!\n\n정확한 가구 크기·배치를 위해 먼저 [축척 보정]을 진행해 주세요.\n(도면 치수선의 시작점과 끝점을 차례로 클릭 후 실제 길이 입력)');
          }, 80);
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
      e.target.value = '';
    };

    // Catalog search & filters
    document.getElementById('catalog-search').oninput = e => {
      view.searchQuery = e.target.value;
      renderCatalog();
    };
    document.querySelectorAll('#category-filters .chip').forEach(ch => {
      ch.onclick = () => {
        document.querySelectorAll('#category-filters .chip').forEach(x => x.classList.remove('active'));
        ch.classList.add('active');
        view.catFilter = ch.dataset.cat;
        renderCatalog();
      };
    });
    document.querySelectorAll('#placement-filters .chip').forEach(ch => {
      ch.onclick = () => {
        document.querySelectorAll('#placement-filters .chip').forEach(x => x.classList.remove('active'));
        ch.classList.add('active');
        view.placedFilter = ch.dataset.placed;
        renderCatalog();
      };
    });

    document.getElementById('btn-new-furniture').onclick = () => openModal('modal-furniture');
    document.getElementById('btn-open-import-plan').onclick = openImportPlanModal;
    document.getElementById('btn-collapse-all').onclick = () => {
      state.catalog.forEach(c => {
        const g = (c.group && c.group !== '버려도 될 것') ? c.group : '취미/기타';
        view.collapsedGroups[g] = true;
      });
      state.settings.collapsedGroups = { ...view.collapsedGroups };
      saveToLocalStorage();
      renderCatalog();
    };
    document.getElementById('btn-expand-all').onclick = () => {
      view.collapsedGroups = {};
      state.settings.collapsedGroups = {};
      saveToLocalStorage();
      renderCatalog();
    };
    const btnSortCatalog = document.getElementById('btn-sort-catalog');
    if (btnSortCatalog) {
      btnSortCatalog.onclick = () => {
        const GROUP_ORDER = ['거실', '침실', '의류', '주방', '서재/작업', '빨래', '화장실', '환경', '인테리어', '취미/기타', '물건', '구조물', '공간'];
        const STRUCT_ORDER = [
          'f-ext-wall', 'f-inner-wall', 'f-window', 'f-window-full',
          'f-door-front', 'f-door-panel', 'f-door-sliding', 'f-door-arc',
          'f-bath-tub', 'f-bath-sink', 'f-bath-toilet'
        ];
        pushHistory();
        state.catalog.sort((a, b) => {
          const ga = (a.group && a.group !== '버려도 될 것') ? a.group : '취미/기타';
          const gb = (b.group && b.group !== '버려도 될 것') ? b.group : '취미/기타';
          const iga = GROUP_ORDER.indexOf(ga), igb = GROUP_ORDER.indexOf(gb);
          if (iga !== igb) return (iga === -1 ? 999 : iga) - (igb === -1 ? 999 : igb);
          if (ga === '구조물') {
            const ia = STRUCT_ORDER.indexOf(a.id), ib = STRUCT_ORDER.indexOf(b.id);
            return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib);
          }
          return (a.name || '').localeCompare(b.name || '', 'ko', { numeric: true, sensitivity: 'base' });
        });
        saveToLocalStorage();
        renderCatalog();
        showToast('🔤 모든 카테고리가 가나다·숫자순으로 정렬되었습니다.');
      };
    }
    document.getElementById('btn-add-space').onclick = () => {
      const inp = document.getElementById('new-space-name');
      const name = (inp.value || '').trim();
      if (!name) { showToast('추가할 공간 이름을 입력하세요.'); return; }
      pushHistory();
      const sp = {
        id: uid('sp'),
        name, w: 240, d: 220, h: 0,
        owner: '공용', category: 'space', shape: 'rect', group: '공간',
        note: '예약 공간 (3D 빈 영역)'
      };
      state.catalog.push(sp);
      inp.value = '';
      saveToLocalStorage();
      renderSpaces();
      placeCatalogItem({ ...sp, allowOverlap: true });
    };

    document.getElementById('btn-stage-essential').onclick = stageEssentialFurniture;
    document.getElementById('btn-add-door-arc').onclick = () => {
      const def = state.catalog.find(c => c.id === 'f-door-arc') || { id: 'f-door-arc', name: '문 사각지대', w: 85, d: 85, h: 5, owner: '공용', category: 'structure', shape: 'arc', note: '문 열림 사각지대' };
      placeCatalogItem(def);
    };
    document.getElementById('btn-add-ext-wall').onclick = () => {
      const def = state.catalog.find(c => c.id === 'f-ext-wall') || { id: 'f-ext-wall', name: '외벽', w: 18, d: 240, h: 230, owner: '공용', category: 'structure', shape: 'rect', note: '실측 외벽 두께 보정' };
      placeCatalogItem(def);
    };

    // Floating actions
    document.getElementById('fa-rotate').onclick = () => rotateSelected(90);
    document.getElementById('fa-fold').onclick = () => {
      const plan = activePlan();
      if (view.selectedType === 'item' && view.selectedId) {
        const it = plan.items.find(x => x.id === view.selectedId);
        if (it) toggleFoldItem(it, !it.folded);
      }
    };
    document.getElementById('fa-duplicate').onclick = () => duplicateSelected();
    document.getElementById('fa-remove').onclick = () => deleteSelected();
    document.getElementById('fa-lock').onclick = () => {
      const plan = activePlan();
      if (view.selectedType === 'item' && view.selectedId) {
        const it = plan.items.find(x => x.id === view.selectedId);
        if (it) {
          pushHistory();
          it.locked = !it.locked;
          saveToLocalStorage();
          renderItems();
          renderInspector();
        }
      }
    };

    // Zoom controls
    document.getElementById('btn-zoom-in').onclick = () => zoomBy(1.2);
    document.getElementById('btn-zoom-out').onclick = () => zoomBy(1 / 1.2);
    document.getElementById('btn-zoom-fit').onclick = fitToScreen;

    // Plan settings bindings
    document.getElementById('plan-name-input').oninput = e => {
      activePlan().name = e.target.value;
      saveToLocalStorage();
      renderPlanTabs();
    };
    document.getElementById('plan-subtitle-input').oninput = e => {
      activePlan().subtitle = e.target.value;
      saveToLocalStorage();
    };
    function rescalePlanPxPerCm(plan, newPxPerCm) {
      const oldPxPerCm = plan.pxPerCm || newPxPerCm;
      if (!newPxPerCm || newPxPerCm <= 0 || Math.abs(oldPxPerCm - newPxPerCm) < 1e-6) return;
      const ratio = oldPxPerCm / newPxPerCm;
      // Preserve exact pixel anchor on the floor plan so furniture & utilities don't scatter!
      (plan.items || []).forEach(it => {
        it.x = Math.round(it.x * ratio * 10) / 10;
        it.y = Math.round(it.y * ratio * 10) / 10;
      });
      (plan.utilities || []).forEach(u => {
        u.x = Math.round(u.x * ratio * 10) / 10;
        u.y = Math.round(u.y * ratio * 10) / 10;
      });
      (plan.rulers || []).forEach(r => {
        r.x1 = Math.round(r.x1 * ratio * 10) / 10;
        r.y1 = Math.round(r.y1 * ratio * 10) / 10;
        r.x2 = Math.round(r.x2 * ratio * 10) / 10;
        r.y2 = Math.round(r.y2 * ratio * 10) / 10;
      });
      plan.pxPerCm = newPxPerCm;
    }

    document.getElementById('plan-scale-input').onchange = e => {
      const val = Number(e.target.value);
      if (val >= 0.1 && val <= 5) {
        pushHistory();
        rescalePlanPxPerCm(activePlan(), val);
        saveToLocalStorage();
        renderCanvas();
        renderPlanSettings();
      }
    };
    document.getElementById('plan-opacity-slider').oninput = e => {
      const v = Number(e.target.value);
      activePlan().opacity = v / 100;
      document.getElementById('plan-opacity-val').textContent = `${v}%`;
      renderFloorplan();
    };
    document.getElementById('plan-opacity-slider').onchange = () => saveToLocalStorage();
    document.getElementById('btn-flip-x').onclick = () => {
      pushHistory();
      activePlan().flipX = !activePlan().flipX;
      saveToLocalStorage();
      renderFloorplan();
    };
    document.getElementById('btn-flip-y').onclick = () => {
      pushHistory();
      activePlan().flipY = !activePlan().flipY;
      saveToLocalStorage();
      renderFloorplan();
    };
    document.getElementById('btn-copy-from').onclick = openImportPlanModal;
    document.getElementById('btn-ai-autolayout').onclick = () => {
      const cur = activePlan();
      const srcCur = state.plans.find(p => p.id === 'plan-current');
      if (!srcCur || cur.id === 'plan-current') {
        showToast('이사 후보(전용 59㎡ 또는 84㎡) 탭에서 실행해 주세요.');
        return;
      }
      if (cur.items.length > 0 && !confirm(`현재 '${cur.name}'의 배치를 현재 집 가구 기준 추천 배치로 새로 구성할까요?\n(수납함 내부 물건은 그대로 유지되며 Ctrl+Z로 되돌릴 수 있습니다)`)) {
        return;
      }
      pushHistory();
      const kind = cur.id === 'plan-84' || cur.name.includes('84') ? '84' : '59';
      const cnt = applySmartLayoutToPlan(srcCur, cur, kind);
      saveToLocalStorage();
      renderAll();
      fitToScreen();
      showToast(`현재 집 가구 ${cnt}개(수납함 내부 포함)를 ${cur.name}에 추천 배치했습니다!`);
    };

    function openImportPlanModal() {
      const cur = activePlan();
      const others = state.plans.filter(p => p.id !== cur.id);
      if (!others.length) {
        showToast('가져올 다른 평면도가 없습니다.');
        return;
      }
      const sel = document.getElementById('imp-source-plan');
      sel.innerHTML = '';
      others.forEach(p => {
        const opt = document.createElement('option');
        opt.value = p.id;
        opt.textContent = `${p.name} (가구 ${p.items.length}개)`;
        sel.appendChild(opt);
      });
      // Default to the plan with the most items (e.g. 현재 집)
      const best = [...others].sort((a, b) => b.items.length - a.items.length)[0];
      if (best) sel.value = best.id;

      renderImportItemList();
      openModal('modal-import-plan');
    }

    function getCurrentPlanExistingKeys(cur) {
      const catIds = new Set();
      const nameKeys = new Set();
      const baseNames = new Set();
      (cur.items || []).forEach(x => {
        if (x.catalogId) catIds.add(x.catalogId);
        nameKeys.add(`${x.name}|${x.w}|${x.d}`);
        baseNames.add((x.name || '').trim());
        (x.storage?.boxes || []).forEach(b => {
          const cid = b.sourceItem?.catalogId || b.catalogId;
          if (cid) catIds.add(cid);
          const bn = (b.name || '').replace(/\([^)]*\)/g, '').trim();
          if (bn) baseNames.add(bn);
        });
      });
      return { catIds, nameKeys, baseNames };
    }

    function isAlreadyInCurrentPlan(it, existing) {
      if (it.catalogId && existing.catIds.has(it.catalogId)) return true;
      if (existing.nameKeys.has(`${it.name}|${it.w}|${it.d}`)) return true;
      if (it.name && existing.baseNames.has(it.name.trim())) return true;
      return false;
    }

    function renderImportItemList() {
      const fromId = document.getElementById('imp-source-plan').value;
      const fromPlan = state.plans.find(p => p.id === fromId);
      const cur = activePlan();
      const onlyMissing = document.getElementById('imp-only-missing')?.checked;
      const existing = getCurrentPlanExistingKeys(cur);
      const listEl = document.getElementById('imp-item-list');
      listEl.innerHTML = '';
      if (!fromPlan || !fromPlan.items.length) {
        listEl.innerHTML = '<div style="padding:16px;text-align:center;color:var(--text-muted);font-size:12px;">선택한 평면도에 배치된 가구가 없습니다.</div>';
        return;
      }

      const visibleItems = fromPlan.items.filter(it => !onlyMissing || !isAlreadyInCurrentPlan(it, existing));
      if (!visibleItems.length) {
        listEl.innerHTML = '<div style="padding:16px;text-align:center;color:#15803d;font-size:12px;font-weight:600;">✓ 이 평면도에 없는 가구가 없습니다! (모두 이미 배치됨)</div>';
        return;
      }

      visibleItems.forEach(it => {
        const cat = window.CATEGORIES[it.category] || window.CATEGORIES.owned;
        const boxCnt = it.storage && it.storage.boxes ? it.storage.boxes.length : 0;
        const already = isAlreadyInCurrentPlan(it, existing);
        const defaultChecked = !already && it.category !== 'discard' && it.category !== 'structure';
        const row = document.createElement('label');
        row.className = 'checkbox-row';
        row.style.padding = '5px 8px';
        row.style.background = already ? '#f8fafc' : '#ffffff';
        row.style.opacity = already ? '0.72' : '1';
        row.innerHTML = `
          <span style="display:flex;align-items:center;gap:6px;min-width:0;">
            <span style="width:8px;height:8px;border-radius:50%;background:${cat.color};flex-shrink:0;"></span>
            <strong style="font-size:12px;">${escapeAttr(it.name)}</strong>
            <span style="font-size:11px;color:var(--text-muted);">${it.w}×${it.d}cm${boxCnt ? ` · 📦내부 ${boxCnt}개` : ''}</span>
            ${already ? '<span style="font-size:10px;padding:1px 5px;border-radius:4px;background:#dcfce7;color:#15803d;font-weight:700;">이미 있음</span>' : ''}
          </span>
          <input type="checkbox" class="imp-chk" data-item-id="${it.id}" data-cat="${it.category}" data-missing="${already ? '0' : '1'}" ${defaultChecked ? 'checked' : ''} />
        `;
        listEl.appendChild(row);
      });
    }

    document.getElementById('imp-source-plan').onchange = renderImportItemList;
    document.getElementById('imp-only-missing').onchange = renderImportItemList;
    document.getElementById('imp-sel-missing').onclick = () => {
      document.getElementById('imp-only-missing').checked = true;
      renderImportItemList();
      document.querySelectorAll('.imp-chk').forEach(c => {
        c.checked = (c.dataset.missing === '1' && c.dataset.cat !== 'structure');
      });
    };
    document.getElementById('imp-sel-all').onclick = () => document.querySelectorAll('.imp-chk').forEach(c => c.checked = true);
    document.getElementById('imp-sel-none').onclick = () => document.querySelectorAll('.imp-chk').forEach(c => c.checked = false);
    document.getElementById('imp-sel-core').onclick = () => document.querySelectorAll('.imp-chk').forEach(c => c.checked = (c.dataset.cat === 'owned' || c.dataset.cat === 'storage'));
    document.getElementById('imp-sel-no-discard').onclick = () => document.querySelectorAll('.imp-chk').forEach(c => c.checked = (c.dataset.cat !== 'discard'));

    document.getElementById('imp-submit').onclick = () => {
      const fromId = document.getElementById('imp-source-plan').value;
      const fromPlan = state.plans.find(p => p.id === fromId);
      const cur = activePlan();
      if (!fromPlan) return;

      const selectedIds = new Set(Array.from(document.querySelectorAll('.imp-chk:checked')).map(c => c.dataset.itemId));
      const skipDup = document.getElementById('imp-skip-dup').checked;
      const layoutMode = document.getElementById('imp-layout-mode').value;
      const existingCatIds = new Set(cur.items.map(x => x.catalogId).filter(Boolean));
      const existingNames = new Set(cur.items.map(x => `${x.name}|${x.w}|${x.d}`));

      const toImport = fromPlan.items.filter(it => {
        if (!selectedIds.has(it.id)) return false;
        if (skipDup) {
          if (it.catalogId && existingCatIds.has(it.catalogId)) return false;
          if (!it.catalogId && existingNames.has(`${it.name}|${it.w}|${it.d}`)) return false;
        }
        return true;
      });

      if (!toImport.length) {
        showToast('가져올 가구가 없습니다. (중복 제외됨 또는 미선택)');
        return;
      }

      pushHistory();
      if (layoutMode === 'stage') {
        const startXCm = (cur.imgWidth / cur.pxPerCm) + 80;
        let curX = startXCm;
        let curY = 60;
        let rowMaxH = 0;
        const maxRowW = 680;

        toImport.forEach(src => {
          const copy = deepClone(src);
          copy.id = uid('it');
          copy.locked = false;
          const aabb = getItemAABB(copy);
          if (curX - startXCm + aabb.w > maxRowW && rowMaxH > 0) {
            curX = startXCm;
            curY += rowMaxH + 28;
            rowMaxH = 0;
          }
          copy.x = Math.round(curX + aabb.w / 2);
          copy.y = Math.round(curY + aabb.h / 2);
          cur.items.push(copy);
          curX += aabb.w + 22;
          rowMaxH = Math.max(rowMaxH, aabb.h);
        });
      } else {
        toImport.forEach(src => {
          const copy = deepClone(src);
          copy.id = uid('it');
          copy.locked = false;
          cur.items.push(copy);
        });
      }

      saveToLocalStorage();
      closeModal('modal-import-plan');
      renderAll();
      showToast(`'${fromPlan.name}'에서 가구 ${toImport.length}개를 가져왔습니다!`);
    };
    document.getElementById('btn-duplicate-plan').onclick = duplicateActivePlan;
    document.getElementById('btn-clear-rulers').onclick = () => {
      pushHistory();
      activePlan().rulers = [];
      saveToLocalStorage();
      renderRulers();
      showToast('줄자 측정선을 모두 지웠습니다.');
    };
    document.getElementById('btn-clear-plan').onclick = () => {
      if (!confirm('현재 평면도에 배치된 모든 가구와 메모를 비울까요? (왼쪽 가구 목록은 유지됩니다)')) return;
      pushHistory();
      activePlan().items = [];
      activePlan().utilities = [];
      activePlan().wires = [];
      activePlan().rulers = [];
      view.selectedId = null;
      view.selectedType = null;
      saveToLocalStorage();
      renderAll();
      showToast('현재 평면도 배치가 초기화되었습니다.');
    };
    function deleteActivePlan() {
      if (state.plans.length <= 1) return;
      if (!confirm(`'${activePlan().name}' 평면도 탭을 삭제할까요?`)) return;
      pushHistory();
      state.plans = state.plans.filter(p => p.id !== state.activePlanId);
      state.activePlanId = state.plans[0].id;
      view.selectedId = null;
      view.selectedType = null;
      view.selectedIds = [];
      saveToLocalStorage();
      renderAll();
      fitToScreen();
      showToast('평면도 탭이 삭제되었습니다.');
    }
    document.getElementById('btn-delete-plan').onclick = deleteActivePlan;

    // Modal close buttons
    document.querySelectorAll('[data-close-modal]').forEach(btn => {
      btn.onclick = () => {
        closeModal(btn.dataset.closeModal);
        if (btn.dataset.closeModal === 'modal-calibrate') {
          if (activePlan()?.needsCalibration) {
            setMode('calibrate');
            showToast('📐 축척 보정을 완료해야 가구를 배치할 수 있습니다. 두 지점을 다시 클릭해 주세요.');
          } else {
            setMode('select');
          }
        }
      };
    });

    // New furniture submit
    document.getElementById('mf-submit').onclick = () => {
      const name = document.getElementById('mf-name').value.trim();
      const w = Number(document.getElementById('mf-w').value);
      const d = Number(document.getElementById('mf-d').value);
      const h = Number(document.getElementById('mf-h').value) || 0;
      if (!name || !w || !d) {
        showToast('가구 이름과 가로·세로(cm)를 입력하세요.');
        return;
      }
      pushHistory();
      const newCat = {
        id: uid('f'),
        name, w, d, h,
        category: document.getElementById('mf-cat').value,
        owner: document.getElementById('mf-owner').value,
        shape: document.getElementById('mf-shape').value,
        group: document.getElementById('mf-group').value,
        note: document.getElementById('mf-note').value.trim(),
      };
      state.catalog.unshift(newCat);
      saveToLocalStorage();
      closeModal('modal-furniture');
      document.getElementById('mf-name').value = '';
      document.getElementById('mf-note').value = '';

      if (document.getElementById('mf-place-now').checked) {
        placeCatalogItem(newCat);
      } else {
        renderCatalog();
        showToast(`'${name}' 목록에 등록됨`);
      }
    };

    // Scale calibration apply
    document.getElementById('cal-apply').onclick = () => {
      const realCm = Number(document.getElementById('cal-real-cm').value);
      if (!realCm || realCm <= 0 || calPoints.length < 2) return;
      const pxDist = Math.hypot(calPoints[1].x - calPoints[0].x, calPoints[1].y - calPoints[0].y);
      const plan = activePlan();
      pushHistory();
      rescalePlanPxPerCm(plan, pxDist / realCm);
      plan.needsCalibration = false;
      if (plan.subtitle && plan.subtitle.includes('축척 보정')) plan.subtitle = '축척 보정 완료';
      saveToLocalStorage();
      closeModal('modal-calibrate');
      setMode('select');
      renderCanvas();
      renderPlanSettings();
      showToast(`✅ 축척 보정 완료! 이제 가구를 배치할 수 있습니다 (1cm = ${plan.pxPerCm.toFixed(3)}px)`);
    };
  }

  // Auto-detect & place editable 내벽, 통창/일반창, 여닫이 문 onto the active floor plan (Ctrl+Z undoable!)
  function autoPlaceArchitectureForPlan(plan) {
    if (!plan || !plan.imageData) {
      showToast('평면도 이미지가 없습니다.');
      return;
    }
    const img = new Image();
    img.onload = () => {
      const planWcm = plan.imgWidth / plan.pxPerCm;
      const planHcm = plan.imgHeight / plan.pxPerCm;
      const cellCm = 4;
      const sw = Math.max(40, Math.min(420, Math.round(planWcm / cellCm)));
      const sh = Math.max(40, Math.min(420, Math.round(planHcm / cellCm)));
      const stepX = planWcm / sw;
      const stepY = planHcm / sh;

      const off = document.createElement('canvas');
      off.width = sw;
      off.height = sh;
      const octx = off.getContext('2d', { willReadFrequently: true });
      octx.fillStyle = '#ffffff';
      octx.fillRect(0, 0, sw, sh);
      octx.save();
      octx.translate(plan.flipX ? sw : 0, plan.flipY ? sh : 0);
      octx.scale(plan.flipX ? -1 : 1, plan.flipY ? -1 : 1);
      octx.drawImage(img, 0, 0, sw, sh);
      octx.restore();

      let data;
      try {
        data = octx.getImageData(0, 0, sw, sh).data;
      } catch (e) {
        showToast('도면 이미지를 분석할 수 없습니다.');
        return;
      }

      // 1) Dark neutral wall pixel detection + 3x3 solid-core filter + watermark gap bridging
      const raw = new Uint8Array(sw * sh);
      const softGray = new Uint8Array(sw * sh);
      for (let i = 0; i < sw * sh; i++) {
        const r = data[i * 4], g = data[i * 4 + 1], b = data[i * 4 + 2], a = data[i * 4 + 3];
        if (a <= 128) continue;
        const maxC = Math.max(r, g, b), minC = Math.min(r, g, b);
        const chroma = maxC - minC;
        if (maxC < 118 && chroma < 28) raw[i] = 1;
        if (maxC < 172 && chroma < 32) softGray[i] = 1;
      }
      const mask = new Uint8Array(sw * sh);
      for (let y = 1; y < sh - 1; y++) {
        for (let x = 1; x < sw - 1; x++) {
          const idx = y * sw + x;
          if (!raw[idx]) continue;
          let cnt = 0;
          for (let dy = -1; dy <= 1; dy++) {
            for (let dx = -1; dx <= 1; dx++) cnt += raw[(y + dy) * sw + (x + dx)];
          }
          if (cnt >= 5) mask[idx] = 1;
        }
      }
      const maxGap = 6;
      for (let y = 1; y < sh - 1; y++) {
        let lastW = -1;
        for (let x = 1; x < sw - 1; x++) {
          if (mask[y * sw + x]) {
            if (lastW >= 0 && x - lastW > 1 && x - lastW <= maxGap + 1) {
              let ok = true;
              for (let gx = lastW + 1; gx < x; gx++) if (!softGray[y * sw + gx]) { ok = false; break; }
              if (ok) for (let gx = lastW + 1; gx < x; gx++) mask[y * sw + gx] = 1;
            }
            lastW = x;
          }
        }
      }
      for (let x = 1; x < sw - 1; x++) {
        let lastW = -1;
        for (let y = 1; y < sh - 1; y++) {
          if (mask[y * sw + x]) {
            if (lastW >= 0 && y - lastW > 1 && y - lastW <= maxGap + 1) {
              let ok = true;
              for (let gy = lastW + 1; gy < y; gy++) if (!softGray[gy * sw + x]) { ok = false; break; }
              if (ok) for (let gy = lastW + 1; gy < y; gy++) mask[gy * sw + x] = 1;
            }
            lastW = y;
          }
        }
      }

      // 2) Merge contiguous wall runs into clean long editable wall rectangles (no 60cm chunking!)
      const activeRuns = new Map();
      const rawRects = [];
      for (let y = 0; y < sh; y++) {
        const rowRuns = new Map();
        let x = 0;
        while (x < sw) {
          if (!mask[y * sw + x]) { x++; continue; }
          const x0 = x;
          while (x < sw && mask[y * sw + x]) x++;
          const x1 = x;
          const key = `${x0}:${x1}`;
          if (activeRuns.has(key)) {
            const r = activeRuns.get(key);
            r.y1 = y + 1;
            rowRuns.set(key, r);
            activeRuns.delete(key);
          } else {
            rowRuns.set(key, { x0, x1, y0: y, y1: y + 1 });
          }
        }
        activeRuns.forEach(r => rawRects.push(r));
        activeRuns.clear();
        rowRuns.forEach((r, k) => activeRuns.set(k, r));
      }
      activeRuns.forEach(r => rawRects.push(r));

      // Keep substantial wall bars (length >= 30cm, thickness <= 40cm)
      const wallCandidates = [];
      rawRects.forEach(r => {
        const wCm = Math.round((r.x1 - r.x0) * stepX);
        const dCm = Math.round((r.y1 - r.y0) * stepY);
        const longSide = Math.max(wCm, dCm);
        const shortSide = Math.min(wCm, dCm);
        if (longSide < 30 || shortSide > 45 || wCm * dCm < 240) return;
        wallCandidates.push({
          x: Math.round(((r.x0 + r.x1) / 2) * stepX),
          y: Math.round(((r.y0 + r.y1) / 2) * stepY),
          w: Math.max(12, wCm),
          d: Math.max(12, dCm),
        });
      });

      // 3) Detect windows between collinear wall segments
      const winCandidates = [];
      const isBright = (idx) => Math.min(data[idx * 4], data[idx * 4 + 1], data[idx * 4 + 2]) > 195;
      const isEdgeLine = (idx) => {
        const r = data[idx * 4], g = data[idx * 4 + 1], b = data[idx * 4 + 2];
        return Math.max(r, g, b) < 228 && (Math.max(r, g, b) - Math.min(r, g, b)) < 35;
      };
      const winUsed = new Uint8Array(sw * sh);
      for (let y = 3; y < sh - 3; y++) {
        let lastX = -1;
        for (let x = 2; x < sw - 2; x++) {
          if (mask[y * sw + x]) {
            if (lastX >= 0) {
              const gapCells = x - lastX - 1;
              const gapCm = gapCells * stepX;
              if (gapCm >= 50 && gapCm <= 420) {
                let brightCnt = 0, edgeCnt = 0, already = 0;
                for (let gx = lastX + 1; gx < x; gx++) {
                  if (winUsed[y * sw + gx]) already++;
                  if (isBright(y * sw + gx) || isBright((y - 1) * sw + gx) || isBright((y + 1) * sw + gx)) brightCnt++;
                  const topD = isEdgeLine((y - 2) * sw + gx) || isEdgeLine((y - 1) * sw + gx) || isEdgeLine((y - 3) * sw + gx);
                  const botD = isEdgeLine((y + 2) * sw + gx) || isEdgeLine((y + 1) * sw + gx) || isEdgeLine((y + 3) * sw + gx);
                  if (topD && botD) edgeCnt++;
                }
                if (already < gapCells * 0.4 && brightCnt >= gapCells * 0.55 && edgeCnt >= gapCells * 0.55) {
                  for (let dy = -3; dy <= 3; dy++) for (let gx = lastX + 1; gx < x; gx++) winUsed[(y + dy) * sw + gx] = 1;
                  winCandidates.push({
                    x: Math.round(((lastX + 1 + x) / 2) * stepX),
                    y: Math.round((y + 0.5) * stepY),
                    w: Math.round(gapCm + 4),
                    d: 14,
                    isFull: gapCm >= 175,
                  });
                }
              }
            }
            lastX = x;
          }
        }
      }
      for (let x = 3; x < sw - 3; x++) {
        let lastY = -1;
        for (let y = 2; y < sh - 2; y++) {
          if (mask[y * sw + x]) {
            if (lastY >= 0) {
              const gapCells = y - lastY - 1;
              const gapCm = gapCells * stepY;
              if (gapCm >= 50 && gapCm <= 420) {
                let brightCnt = 0, edgeCnt = 0, already = 0;
                for (let gy = lastY + 1; gy < y; gy++) {
                  if (winUsed[gy * sw + x]) already++;
                  if (isBright(gy * sw + x) || isBright(gy * sw + (x - 1)) || isBright(gy * sw + (x + 1))) brightCnt++;
                  const leftD = isEdgeLine(gy * sw + (x - 2)) || isEdgeLine(gy * sw + (x - 1)) || isEdgeLine(gy * sw + (x - 3));
                  const rightD = isEdgeLine(gy * sw + (x + 2)) || isEdgeLine(gy * sw + (x + 1)) || isEdgeLine(gy * sw + (x + 3));
                  if (leftD && rightD) edgeCnt++;
                }
                if (already < gapCells * 0.4 && brightCnt >= gapCells * 0.55 && edgeCnt >= gapCells * 0.55) {
                  for (let dx = -3; dx <= 3; dx++) for (let gy = lastY + 1; gy < y; gy++) winUsed[gy * sw + (x + dx)] = 1;
                  winCandidates.push({
                    x: Math.round((x + 0.5) * stepX),
                    y: Math.round(((lastY + 1 + y) / 2) * stepY),
                    w: 14,
                    d: Math.round(gapCm + 4),
                    isFull: gapCm >= 175,
                  });
                }
              }
            }
            lastY = y;
          }
        }
      }

      // Helper: check if center (x, y) is already covered by an existing wall/window/door structure
      const existingStructs = (plan.items || []).filter(it => it.category === 'structure');
      function hasExistingAt(x, y, matcher, pad = 12) {
        return existingStructs.some(it => {
          if (!matcher(it)) return false;
          const b = getItemAABB(it);
          return x >= b.minX - pad && x <= b.maxX + pad && y >= b.minY - pad && y <= b.maxY + pad;
        });
      }

      pushHistory();
      let addedWalls = 0, addedWins = 0, addedDoors = 0;

      // Place 내벽 (가로=두께 5cm, 세로=길이 통일)
      wallCandidates.forEach(wc => {
        if (hasExistingAt(wc.x, wc.y, it => /외벽|내벽|벽|창문|통창/.test(it.name || ''), 8)) return;
        const isHoriz = wc.w >= wc.d;
        const newWall = {
          id: uid('it'), catalogId: 'f-inner-wall', name: '내벽',
          w: 5, d: isHoriz ? wc.w : wc.d, h: 230, owner: '공용', category: 'structure', shape: 'rect',
          note: '자동 배치 (두께 5cm)', x: wc.x, y: wc.y, rot: isHoriz ? 90 : 0,
          opacity: 0.78, allowOverlap: false, locked: false
        };
        plan.items.push(newWall);
        existingStructs.push(newWall);
        addedWalls++;
      });

      // Place 통창 (거실창) / 일반 창문 (가로=두께 5cm, 세로=길이 통일)
      winCandidates.forEach(wn => {
        if (hasExistingAt(wn.x, wn.y, it => /창문|통창|미닫이/.test(it.name || ''), 14)) return;
        const isHoriz = wn.w >= wn.d;
        const newWin = {
          id: uid('it'),
          catalogId: wn.isFull ? 'f-window-full' : 'f-window',
          name: wn.isFull ? '통창 (거실창)' : '일반 창문',
          w: 5, d: isHoriz ? wn.w : wn.d, h: wn.isFull ? 230 : 220,
          owner: '공용', category: 'structure', shape: 'rect',
          note: '자동 배치 (두께 5cm)', x: wn.x, y: wn.y, rot: isHoriz ? 90 : 0,
          opacity: 0.85, allowOverlap: false, locked: false
        };
        plan.items.push(newWin);
        existingStructs.push(newWin);
        addedWins++;
      });

      // Place 여닫이 문 (가로=두께 5cm, 세로=길이 통일) along every existing '문 사각지대' hinge edge if no door is already there!
      (plan.items || []).filter(it => it.shape === 'arc' || (it.name || '').includes('문 사각지대')).forEach(arc => {
        const rad = ((arc.rot || 0) * Math.PI) / 180;
        const cosR = Math.cos(rad), sinR = Math.sin(rad);
        const dx = arc.x + (arc.w / 2) * cosR;
        const dy = arc.y + (arc.w / 2) * sinR;
        if (hasExistingAt(dx, dy, it => /여닫이|미닫이|현관문|문 \(단독\)/.test(it.name || ''), 20)) return;
        const newDoor = {
          id: uid('it'), catalogId: 'f-door-panel', name: '여닫이 문',
          w: 5, d: Math.round(arc.d || 85), h: 195,
          owner: '공용', category: 'structure', shape: 'rect',
          note: '문 사각지대 기준 자동 배치', x: Math.round(dx), y: Math.round(dy),
          rot: (arc.rot || 0) % 360,
          opacity: 0.88, allowOverlap: false, locked: false
        };
        plan.items.push(newDoor);
        existingStructs.push(newDoor);
        addedDoors++;
      });

      saveToLocalStorage();
      renderAll();
      if (addedWalls + addedWins + addedDoors === 0) {
        showToast('이미 벽·창문·문이 배치되어 있거나 새로 감지된 구조물이 없습니다.');
      } else {
        showToast(`자동 배치 완료! 내벽 ${addedWalls}개 · 창문 ${addedWins}개 · 문 ${addedDoors}개 (Ctrl+Z 취소 가능)`);
      }
    };
    img.src = plan.imageData;
  }

  // ==================== 3D ORBIT / ISOMETRIC VIEWER ====================
  const canvas3d = document.getElementById('canvas-3d');
  let view3d = {
    open: false,
    yaw: 45,      // degrees around Z
    pitch: 36,    // elevation angle (15..85)
    zoom: 1,
    panX: 0,
    panY: 0,
    showLabels: true,
    showWalls: true,
    wallHeight: 'auto',
    mode: 'orbit', // 'orbit' | 'fp' (first-person walk-through)
    fp: { x: 0, y: 0, eyeZ: 152, yaw: 0, pitch: -4, minimapRect: null, initializedPlanId: null },
    wallCacheKey: null,
    wallCache: [],
    drag: null,
    floorImg: null,
    floorImgSrc: null,
  };

  // Auto-extract solid black architectural walls from ANY floor plan image (filtering out thin dimension lines & text)
  function extractWallsFromFloorplan(plan, img) {
    if (!plan || !img || !img.complete || view3d.floorImgSrc !== plan.imageData) return [];
    const cacheKey = `${plan.id}|${plan.imgWidth}|${plan.imgHeight}|${plan.pxPerCm}|${!!plan.flipX}|${!!plan.flipY}|${(plan.imageData || '').length}`;
    if (view3d.wallCacheKey === cacheKey) return view3d.wallCache;

    const planWcm = plan.imgWidth / plan.pxPerCm;
    const planHcm = plan.imgHeight / plan.pxPerCm;
    const cellCm = 4; // 4cm per grid cell -> fast & accurate
    const sw = Math.max(40, Math.min(420, Math.round(planWcm / cellCm)));
    const sh = Math.max(40, Math.min(420, Math.round(planHcm / cellCm)));
    const stepX = planWcm / sw;
    const stepY = planHcm / sh;

    const off = document.createElement('canvas');
    off.width = sw;
    off.height = sh;
    const octx = off.getContext('2d', { willReadFrequently: true });
    octx.fillStyle = '#ffffff';
    octx.fillRect(0, 0, sw, sh);
    octx.save();
    octx.translate(plan.flipX ? sw : 0, plan.flipY ? sh : 0);
    octx.scale(plan.flipX ? -1 : 1, plan.flipY ? -1 : 1);
    octx.drawImage(img, 0, 0, sw, sh);
    octx.restore();

    let data;
    try {
      data = octx.getImageData(0, 0, sw, sh).data;
    } catch (e) {
      return [];
    }

    // 1) Identify dark & watermark-lightened achromatic wall pixels (rejects warm wood/beige/blue colored floors!)
    const raw = new Uint8Array(sw * sh);
    const softGray = new Uint8Array(sw * sh);
    for (let i = 0; i < sw * sh; i++) {
      const r = data[i * 4], g = data[i * 4 + 1], b = data[i * 4 + 2], a = data[i * 4 + 3];
      if (a <= 128) continue;
      const maxC = Math.max(r, g, b), minC = Math.min(r, g, b);
      const chroma = maxC - minC;
      // Solid black wall OR Naver-watermark-lightened dark neutral gray wall
      if (maxC < 118 && chroma < 28) raw[i] = 1;
      if (maxC < 172 && chroma < 32) softGray[i] = 1;
    }

    // 2) Morphological solid-core filter (3x3 >= 5 dark neighbors removes 1px dimension lines, door arcs & text!)
    const mask = new Uint8Array(sw * sh);
    for (let y = 1; y < sh - 1; y++) {
      for (let x = 1; x < sw - 1; x++) {
        const idx = y * sw + x;
        if (!raw[idx]) continue;
        let cnt = 0;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            cnt += raw[(y + dy) * sw + (x + dx)];
          }
        }
        if (cnt >= 5) mask[idx] = 1;
      }
    }

    // 2.5) Bridge small watermark gaps (<= 6 cells ~ 24cm) along horizontal & vertical walls where watermark crossed black wall
    const maxGap = 6;
    for (let y = 1; y < sh - 1; y++) {
      let lastWall = -1;
      for (let x = 1; x < sw - 1; x++) {
        if (mask[y * sw + x]) {
          if (lastWall >= 0 && x - lastWall > 1 && x - lastWall <= maxGap + 1) {
            let ok = true;
            for (let gx = lastWall + 1; gx < x; gx++) {
              if (!softGray[y * sw + gx]) { ok = false; break; }
            }
            if (ok) {
              for (let gx = lastWall + 1; gx < x; gx++) mask[y * sw + gx] = 1;
            }
          }
          lastWall = x;
        }
      }
    }
    for (let x = 1; x < sw - 1; x++) {
      let lastWall = -1;
      for (let y = 1; y < sh - 1; y++) {
        if (mask[y * sw + x]) {
          if (lastWall >= 0 && y - lastWall > 1 && y - lastWall <= maxGap + 1) {
            let ok = true;
            for (let gy = lastWall + 1; gy < y; gy++) {
              if (!softGray[gy * sw + x]) { ok = false; break; }
            }
            if (ok) {
              for (let gy = lastWall + 1; gy < y; gy++) mask[gy * sw + x] = 1;
            }
          }
          lastWall = y;
        }
      }
    }

    // 3) Extract horizontal runs and merge vertically adjacent identical runs into rectangles
    const activeRuns = new Map();
    const rects = [];
    for (let y = 0; y < sh; y++) {
      const rowRuns = new Map();
      let x = 0;
      while (x < sw) {
        if (!mask[y * sw + x]) { x++; continue; }
        const x0 = x;
        while (x < sw && mask[y * sw + x]) x++;
        const x1 = x;
        const key = `${x0}:${x1}`;
        if (activeRuns.has(key)) {
          const r = activeRuns.get(key);
          r.y1 = y + 1;
          rowRuns.set(key, r);
          activeRuns.delete(key);
        } else {
          rowRuns.set(key, { x0, x1, y0: y, y1: y + 1 });
        }
      }
      activeRuns.forEach(r => rects.push(r));
      activeRuns.clear();
      rowRuns.forEach((r, k) => activeRuns.set(k, r));
    }
    activeRuns.forEach(r => rects.push(r));

    // 4) Filter noise specks & split long walls into <= 65cm chunks for exact 3D depth sorting
    const walls = [];
    const maxChunkCm = 65;
    rects.forEach(r => {
      const wCm = (r.x1 - r.x0) * stepX;
      const dCm = (r.y1 - r.y0) * stepY;
      if (Math.max(wCm, dCm) < 20 || wCm * dCm < 160) return;
      const xCm0 = r.x0 * stepX;
      const yCm0 = r.y0 * stepY;
      if (wCm >= dCm && wCm > maxChunkCm) {
        const n = Math.ceil(wCm / maxChunkCm);
        const cw = wCm / n;
        for (let i = 0; i < n; i++) {
          walls.push({ x: xCm0 + (i + 0.5) * cw, y: yCm0 + dCm / 2, w: cw + 0.8, d: dCm });
        }
      } else if (dCm > wCm && dCm > maxChunkCm) {
        const n = Math.ceil(dCm / maxChunkCm);
        const cd = dCm / n;
        for (let i = 0; i < n; i++) {
          walls.push({ x: xCm0 + wCm / 2, y: yCm0 + (i + 0.5) * cd, w: wCm, d: cd + 0.8 });
        }
      } else {
        walls.push({ x: xCm0 + wCm / 2, y: yCm0 + dCm / 2, w: wCm, d: dCm });
      }
    });

    view3d.wallCacheKey = cacheKey;
    view3d.wallCache = walls;

    // 5) Auto-detect windows (white framed strips sitting between two collinear black walls on Naver floor plans!)
    const windows = [];
    const isBright = (idx) => Math.min(data[idx * 4], data[idx * 4 + 1], data[idx * 4 + 2]) > 195;
    const isEdgeLine = (idx) => {
      const r = data[idx * 4], g = data[idx * 4 + 1], b = data[idx * 4 + 2];
      return Math.max(r, g, b) < 228 && (Math.max(r, g, b) - Math.min(r, g, b)) < 35;
    };
    const winUsed = new Uint8Array(sw * sh);

    // Horizontal windows: gaps between collinear wall cells where center is bright & top/bottom have anti-aliased gray sill lines
    for (let y = 3; y < sh - 3; y++) {
      let lastX = -1;
      for (let x = 2; x < sw - 2; x++) {
        if (mask[y * sw + x]) {
          if (lastX >= 0) {
            const gapCells = x - lastX - 1;
            const gapCm = gapCells * stepX;
            if (gapCm >= 45 && gapCm <= 420) {
              let brightCnt = 0, edgeCnt = 0, already = 0;
              for (let gx = lastX + 1; gx < x; gx++) {
                if (winUsed[y * sw + gx]) already++;
                if (isBright(y * sw + gx) || isBright((y - 1) * sw + gx) || isBright((y + 1) * sw + gx)) brightCnt++;
                const topDark = isEdgeLine((y - 2) * sw + gx) || isEdgeLine((y - 1) * sw + gx) || isEdgeLine((y - 3) * sw + gx);
                const botDark = isEdgeLine((y + 2) * sw + gx) || isEdgeLine((y + 1) * sw + gx) || isEdgeLine((y + 3) * sw + gx);
                if (topDark && botDark) edgeCnt++;
              }
              if (already < gapCells * 0.4 && brightCnt >= gapCells * 0.55 && edgeCnt >= gapCells * 0.55) {
                for (let dy = -3; dy <= 3; dy++) {
                  for (let gx = lastX + 1; gx < x; gx++) winUsed[(y + dy) * sw + gx] = 1;
                }
                windows.push({
                  x: ((lastX + 1 + x) / 2) * stepX,
                  y: (y + 0.5) * stepY,
                  w: gapCm + 2,
                  d: 14,
                  orient: 'h',
                });
              }
            }
          }
          lastX = x;
        }
      }
    }
    // Vertical windows
    for (let x = 3; x < sw - 3; x++) {
      let lastY = -1;
      for (let y = 2; y < sh - 2; y++) {
        if (mask[y * sw + x]) {
          if (lastY >= 0) {
            const gapCells = y - lastY - 1;
            const gapCm = gapCells * stepY;
            if (gapCm >= 45 && gapCm <= 420) {
              let brightCnt = 0, edgeCnt = 0, already = 0;
              for (let gy = lastY + 1; gy < y; gy++) {
                if (winUsed[gy * sw + x]) already++;
                if (isBright(gy * sw + x) || isBright(gy * sw + (x - 1)) || isBright(gy * sw + (x + 1))) brightCnt++;
                const leftDark = isEdgeLine(gy * sw + (x - 2)) || isEdgeLine(gy * sw + (x - 1)) || isEdgeLine(gy * sw + (x - 3));
                const rightDark = isEdgeLine(gy * sw + (x + 2)) || isEdgeLine(gy * sw + (x + 1)) || isEdgeLine(gy * sw + (x + 3));
                if (leftDark && rightDark) edgeCnt++;
              }
              if (already < gapCells * 0.4 && brightCnt >= gapCells * 0.55 && edgeCnt >= gapCells * 0.55) {
                for (let dx = -3; dx <= 3; dx++) {
                  for (let gy = lastY + 1; gy < y; gy++) winUsed[gy * sw + (x + dx)] = 1;
                }
                windows.push({
                  x: (x + 0.5) * stepX,
                  y: ((lastY + 1 + y) / 2) * stepY,
                  w: 14,
                  d: gapCm + 2,
                  orient: 'v',
                });
              }
            }
          }
          lastY = y;
        }
      }
    }
    view3d.windowCache = windows;
    return walls;
  }

  function getEstimatedHeightCm(item) {
    if (item.folded) return Math.max(40, Math.min(180, item.origD || item.w || 80));
    if (item.h && item.h > 0) return item.h;
    const n = item.name || '';
    if (n.includes('옷장') || n.includes('창고') || n.includes('장식장')) return 200;
    if (n.includes('철봉') && !n.includes('박스')) return 210;
    if (n.includes('냉장고') || n.includes('에어컨')) return 182;
    if (n.includes('선반') || n.includes('전신거울') || n.includes('스탠드')) return 155;
    if (n.includes('책장') || n.includes('신발장')) return 110;
    if (n.includes('기타')) return 105;
    if (n.includes('티비') || n.includes('모니터')) return 95;
    if (n.includes('공기청정기') || n.includes('제습기')) return 62;
    if (n.includes('세탁기') || n.includes('건조기') || n.includes('서랍장') || n.includes('피아노') || n.includes('의자')) return 82;
    if (n.includes('아일랜드')) return 85;
    if (n.includes('책상') || n.includes('식탁') || n.includes('화장대')) return 75;
    if (n.includes('소파')) return 78;
    if (n.includes('침대')) return 52;
    if (n.includes('협탁') || n.includes('거실장') || n.includes('탁자') || n.includes('분리수거') || n.includes('빨래') || n.includes('바구니')) return 55;
    if (n.includes('코타츠') || n.includes('탁상') || n.includes('박스') || n.includes('캐리어') || n.includes('앰프')) return 36;
    if (n.includes('무드등')) return 40;
    if (n.includes('프린터')) return 24;
    if (n.includes('매트리스') || n.includes('전자레인지')) return 24;
    if (n.includes('발매트')) return 2;
    if (n.includes('로봇') || n.includes('안마')) return 10;
    return 60;
  }

  function shadeHex(hex, factor) {
    if (!hex) hex = '#E07A5F';
    let r, g, b;
    const rgbM = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i.exec(hex);
    if (rgbM) {
      r = parseInt(rgbM[1], 10);
      g = parseInt(rgbM[2], 10);
      b = parseInt(rgbM[3], 10);
    } else {
      const c = hex.replace('#', '');
      r = parseInt(c.slice(0, 2), 16);
      g = parseInt(c.slice(2, 4), 16);
      b = parseInt(c.slice(4, 6), 16);
    }
    if (isNaN(r) || isNaN(g) || isNaN(b)) return '#94a3b8';
    r = Math.min(255, Math.max(0, Math.round(r * factor)));
    g = Math.min(255, Math.max(0, Math.round(g * factor)));
    b = Math.min(255, Math.max(0, Math.round(b * factor)));
    return `rgb(${r},${g},${b})`;
  }

  function open3DModal() {
    const plan = activePlan();
    if (!plan) return;
    document.getElementById('m3d-title').textContent = `🧊 3D 입체 뷰 — ${plan.name}`;
    view3d.open = true;
    view3d.zoom = 1;
    view3d.panX = 0;
    view3d.panY = 0;
    if (view3d.fp.initializedPlanId !== plan.id) {
      view3d.fp.x = (plan.imgWidth / plan.pxPerCm) * 0.5;
      view3d.fp.y = (plan.imgHeight / plan.pxPerCm) * 0.5;
      view3d.fp.yaw = 0;
      view3d.fp.pitch = -4;
      view3d.fp.initializedPlanId = plan.id;
    }
    openModal('modal-3d');

    if (view3d.floorImgSrc !== plan.imageData) {
      view3d.floorImg = null;
      view3d.floorImgSrc = null;
      view3d.wallCacheKey = null;
      view3d.wallCache = [];
      const targetSrc = plan.imageData;
      const img = new Image();
      img.onload = () => {
        if (activePlan() && activePlan().imageData !== targetSrc) return;
        view3d.floorImg = img;
        view3d.floorImgSrc = targetSrc;
        view3d.wallCacheKey = null;
        render3D();
      };
      img.src = targetSrc;
    } else {
      requestAnimationFrame(() => render3D());
    }
  }

  function render3D() {
    if (!document.getElementById('modal-3d').classList.contains('open')) return;
    const plan = activePlan();
    if (!plan) return;

    const dpr = window.devicePixelRatio || 1;
    const rect = canvas3d.getBoundingClientRect();
    if (rect.width < 50 || rect.height < 50) return;
    canvas3d.width = Math.round(rect.width * dpr);
    canvas3d.height = Math.round(rect.height * dpr);

    const ctx = canvas3d.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, rect.width, rect.height);

    const W = rect.width;
    const H = rect.height;
    const isFP = view3d.mode === 'fp';
    const yawRad = (view3d.yaw * Math.PI) / 180;
    const pitchRad = (view3d.pitch * Math.PI) / 180;
    const cosY = Math.cos(yawRad), sinY = Math.sin(yawRad);
    const sinP = Math.sin(pitchRad), cosP = Math.cos(pitchRad);

    const planWcm = plan.imgWidth / plan.pxPerCm;
    const planHcm = plan.imgHeight / plan.pxPerCm;
    const cx0 = planWcm / 2;
    const cy0 = planHcm / 2;

    const diag = Math.hypot(planWcm, planHcm);
    const baseScale = (Math.min(W, H) * 0.78) / diag * view3d.zoom;
    const originX = W / 2 + view3d.panX;
    const originY = H / 2 + 25 + view3d.panY;

    // First-Person perspective camera state & helpers
    const fpCam = view3d.fp;
    const fpYawR = (fpCam.yaw * Math.PI) / 180;
    const fpPitchR = (fpCam.pitch * Math.PI) / 180;
    const fpCosY = Math.cos(fpYawR), fpSinY = Math.sin(fpYawR);
    const fpCosP = Math.cos(fpPitchR), fpSinP = Math.sin(fpPitchR);
    const fpFocal = (W / 2) / Math.tan((36 * Math.PI) / 180); // 72 deg horizontal FOV
    const FP_NEAR = 12;
    const fpFaces = [];
    const fpLabels = [];

    function toFPCam(wx, wy, wz) {
      const dx = wx - fpCam.x;
      const dy = wy - fpCam.y;
      const dz = wz - fpCam.eyeZ;
      const fwd = dx * fpSinY - dy * fpCosY; // yaw=0 looks toward -Y (north)
      const right = dx * fpCosY + dy * fpSinY;
      const zc = fwd * fpCosP + dz * fpSinP;
      const yc = dz * fpCosP - fwd * fpSinP;
      return { x: right, y: yc, z: zc };
    }

    function clipPolyNear(camPts) {
      const out = [];
      const n = camPts.length;
      for (let i = 0; i < n; i++) {
        const a = camPts[i], b = camPts[(i + 1) % n];
        const aIn = a.z >= FP_NEAR, bIn = b.z >= FP_NEAR;
        if (aIn) out.push(a);
        if (aIn !== bIn) {
          const t = (FP_NEAR - a.z) / (b.z - a.z);
          out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: FP_NEAR });
        }
      }
      return out;
    }

    function pushFPFace(worldPts, fill, stroke = null, lineWidth = 0.7, bias = 0) {
      const camPts = worldPts.map(p => toFPCam(p[0], p[1], p[2]));
      // Quick reject if all vertices are behind near plane
      if (camPts.every(c => c.z < FP_NEAR)) return;
      // Sort by 2D horizontal distance squared (dx^2 + dy^2) so tall walls (z=117) NEVER out-sort low furniture (z=62) in front of them!
      let wx = 0, wy = 0, wz = 0;
      for (let i = 0; i < worldPts.length; i++) { wx += worldPts[i][0]; wy += worldPts[i][1]; wz += worldPts[i][2]; }
      wx /= worldPts.length; wy /= worldPts.length; wz /= worldPts.length;
      const hdx = wx - fpCam.x, hdy = wy - fpCam.y;
      const horizDistSq = hdx * hdx + hdy * hdy;
      // Tiny vertical tie-breaker: higher faces draw slightly later when at same horizontal distance
      fpFaces.push({ camPts, fill, stroke, lineWidth, sortKey: horizDistSq - wz * 0.15 + bias });
    }

    // Orthographic 3D projection: world (x, y in cm, z up in cm) -> screen (sx, sy)
    function proj(x, y, z = 0) {
      const rx = x - cx0;
      const ry = y - cy0;
      const xr = rx * cosY - ry * sinY;
      const yr = rx * sinY + ry * cosY;
      return {
        x: originX + xr * baseScale,
        y: originY + (yr * sinP - z * cosP) * baseScale,
        depth: yr,
      };
    }

    if (isFP) {
      // Draw bright interior ceiling & warm light-oak hardwood floor horizon
      const horizonY = Math.max(0, Math.min(H, H / 2 + Math.tan(fpPitchR) * fpFocal));
      const ceilGrad = ctx.createLinearGradient(0, 0, 0, Math.max(1, horizonY));
      ceilGrad.addColorStop(0, '#E2E8F0');
      ceilGrad.addColorStop(1, '#F8FAFC');
      ctx.fillStyle = ceilGrad;
      ctx.fillRect(0, 0, W, horizonY);

      const floorGrad = ctx.createLinearGradient(0, horizonY, 0, H);
      floorGrad.addColorStop(0, '#D8C3A0');
      floorGrad.addColorStop(1, '#E9DAC0');
      ctx.fillStyle = floorGrad;
      ctx.fillRect(0, horizonY, W, H - horizonY);

      // Subtle 50cm perspective hardwood floor grid lines
      ctx.save();
      ctx.strokeStyle = 'rgba(139, 94, 60, 0.16)';
      ctx.lineWidth = 1;
      const gridStep = 50;
      function drawFPLine(x0, y0, x1, y1) {
        let a = toFPCam(x0, y0, 0), b = toFPCam(x1, y1, 0);
        if (a.z < FP_NEAR && b.z < FP_NEAR) return;
        if (a.z < FP_NEAR) { const t = (FP_NEAR - a.z) / (b.z - a.z); a = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: FP_NEAR }; }
        if (b.z < FP_NEAR) { const t = (FP_NEAR - b.z) / (a.z - b.z); b = { x: b.x + (a.x - b.x) * t, y: b.y + (a.y - b.y) * t, z: FP_NEAR }; }
        ctx.beginPath();
        ctx.moveTo(W / 2 + (a.x / a.z) * fpFocal, H / 2 - (a.y / a.z) * fpFocal);
        ctx.lineTo(W / 2 + (b.x / b.z) * fpFocal, H / 2 - (b.y / b.z) * fpFocal);
        ctx.stroke();
      }
      for (let gx = 0; gx <= planWcm; gx += gridStep) drawFPLine(gx, 0, gx, planHcm);
      for (let gy = 0; gy <= planHcm; gy += gridStep) drawFPLine(0, gy, planWcm, gy);
      ctx.restore();
    }

    // 1. Draw subtle 3D floor slab thickness (Orbit mode only)
    const f00 = proj(0, 0, 0), f10 = proj(planWcm, 0, 0), f11 = proj(planWcm, planHcm, 0), f01 = proj(0, planHcm, 0);
    if (!isFP) {
    const b00 = proj(0, 0, -18), b10 = proj(planWcm, 0, -18), b11 = proj(planWcm, planHcm, -18), b01 = proj(0, planHcm, -18);

    ctx.fillStyle = '#cbd5e1';
    [[f00, f10, b10, b00], [f10, f11, b11, b10], [f11, f01, b01, b11], [f01, f00, b00, b01]].forEach(quad => {
      ctx.beginPath();
      ctx.moveTo(quad[0].x, quad[0].y);
      quad.slice(1).forEach(p => ctx.lineTo(p.x, p.y));
      ctx.closePath();
      ctx.fill();
    });

    // 2. Draw crisp floor plan image directly onto the 3D floor using exact 2D affine transform!
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(f00.x, f00.y);
    ctx.lineTo(f10.x, f10.y);
    ctx.lineTo(f11.x, f11.y);
    ctx.lineTo(f01.x, f01.y);
    ctx.closePath();
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.clip();

    if (view3d.floorImg) {
      // Map image pixel (0,0)->f00, (imgW,0)->f10, (0,imgH)->f01
      const a = (f10.x - f00.x) / plan.imgWidth;
      const b = (f10.y - f00.y) / plan.imgWidth;
      const c = (f01.x - f00.x) / plan.imgHeight;
      const d = (f01.y - f00.y) / plan.imgHeight;
      ctx.transform(a, b, c, d, f00.x, f00.y);
      ctx.globalAlpha = plan.opacity ?? 0.95;
      const fx = plan.flipX ? -1 : 1;
      const fy = plan.flipY ? -1 : 1;
      ctx.translate(plan.flipX ? plan.imgWidth : 0, plan.flipY ? plan.imgHeight : 0);
      ctx.scale(fx, fy);
      ctx.drawImage(view3d.floorImg, 0, 0, plan.imgWidth, plan.imgHeight);
    }
    ctx.restore();

    // Floor border
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(f00.x, f00.y); ctx.lineTo(f10.x, f10.y); ctx.lineTo(f11.x, f11.y); ctx.lineTo(f01.x, f01.y);
    ctx.closePath();
    ctx.stroke();

    // 2.5. Draw 'space' reservation zones (e.g. 아이 방) flat on the 3D floor as empty open zones!
    plan.items.filter(it => it.category === 'space').forEach(sp => {
      const rad = ((sp.rot || 0) * Math.PI) / 180;
      const cosR = Math.cos(rad), sinR = Math.sin(rad);
      const hw = sp.w / 2, hd = sp.d / 2;
      const corners = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(([lx, ly]) =>
        proj(sp.x + lx * cosR - ly * sinR, sp.y + lx * sinR + ly * cosR, 0.5)
      );
      ctx.save();
      ctx.fillStyle = 'rgba(20, 184, 166, 0.14)';
      ctx.strokeStyle = '#0D9488';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.moveTo(corners[0].x, corners[0].y);
      corners.slice(1).forEach(p => ctx.lineTo(p.x, p.y));
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      if (view3d.showLabels) {
        const tc = proj(sp.x, sp.y, 1.5);
        ctx.font = '700 11px Pretendard, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineWidth = 2.6;
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
        ctx.strokeText(sp.name, tc.x, tc.y);
        ctx.fillStyle = '#0F766E';
        ctx.fillText(sp.name, tc.x, tc.y);
      }
    });

    // 2.55. Paint floor black/dark charcoal under 외벽 & 문 사각지대 (door swing sector) so clearance is crystal clear in 3D!
    plan.items.forEach(st => {
      const n = st.name || '';
      const isExtWall = n.includes('외벽');
      const isDoorArc = st.shape === 'arc' || n.includes('문 사각지대');
      if (!isExtWall && !isDoorArc) return;
      const hw = st.w / 2, hd = st.d / 2;
      ctx.save();
      if (isExtWall) {
        const corners = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(([lx, ly]) => projLocal(st, lx, ly, 0.4));
        ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
        ctx.beginPath();
        ctx.moveTo(corners[0].x, corners[0].y);
        corners.slice(1).forEach(p => ctx.lineTo(p.x, p.y));
        ctx.closePath();
        ctx.fill();
      } else if (isDoorArc) {
        // Exact 90-degree quarter-circle swing sector (hinge at top-right (hw, -hd), sweeping from (hw, hd) to (-hw, -hd))
        const hinge = projLocal(st, hw, -hd, 0.4);
        ctx.fillStyle = 'rgba(15, 23, 42, 0.62)';
        ctx.strokeStyle = 'rgba(15, 23, 42, 0.9)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(hinge.x, hinge.y);
        const segs = 16;
        for (let i = 0; i <= segs; i++) {
          const a = (Math.PI / 2) + (i / segs) * (Math.PI / 2); // 90° -> 180°
          const lx = hw + Math.cos(a) * st.w;
          const ly = -hd + Math.sin(a) * st.d;
          const p = projLocal(st, lx, ly, 0.4);
          ctx.lineTo(p.x, p.y);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    });

    // 2.6. Draw flat floor mats (발매트) directly on the floor before walls & furniture so they never clip through cabinets!
    plan.items.filter(it => (it.name || '').includes('발매트')).forEach(mat => {
      const cat = window.CATEGORIES[mat.category] || window.CATEGORIES.owned;
      drawSubBox(mat, 0, 0, 0, 2, mat.w, mat.d, cat.color, { shadow: false });
      if (view3d.showLabels) {
        const tc = proj(mat.x, mat.y, 3);
        ctx.font = '700 9.5px Pretendard, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineWidth = 2.4;
        ctx.strokeStyle = 'rgba(15, 23, 42, 0.78)';
        ctx.strokeText(mat.name, tc.x, tc.y);
        ctx.fillStyle = '#ffffff';
        ctx.fillText(mat.name, tc.x, tc.y);
      }
    });
    } // end Orbit-only floor slab & overlays

    // 3. Filter items: use user-placed 구조물 (외벽, 내벽/벽, 창문, 미닫이 문, 여닫이 문, 욕조/변기/세면대) instead of image auto-extraction!
    const isBathFixture = (it) => /욕조|변기|세면대/.test(it.name || '');
    const isUserWall = (it) => (it.category === 'structure' && /외벽|내벽|벽/.test(it.name || '')) || (it.name || '').includes('외벽');
    const isUserWindow = (it) => /창문|통창/.test(it.name || '');
    const isFrontDoor = (it) => /현관문/.test(it.name || '');
    const isSlidingDoor = (it) => /미닫이/.test(it.name || '');
    const isSwingDoor = (it) => !isSlidingDoor(it) && !isFrontDoor(it) && it.shape !== 'arc' && !(it.name || '').includes('문 사각지대') && ((it.name || '').includes('여닫이') || (it.name || '').includes('문 (단독)'));
    const isFloorMat = (it) => (it.name || '').includes('발매트');
    const visibleItems = plan.items.filter(it => {
      if (it.category === 'space') return false;
      if (isFloorMat(it)) return false;
      if (it.category === 'structure' || isUserWall(it)) {
        if (isBathFixture(it)) return true;
        if (isUserWall(it) || isUserWindow(it) || isSlidingDoor(it) || isFrontDoor(it)) return !!view3d.showWalls;
        if (isSwingDoor(it)) return !!view3d.showWalls; // in VR, draws only upper wall lintel so doorway stays open!
        return false;
      }
      return true;
    });

    const isChairItem = (it) => (it.name || '').includes('의자');
    const isTabletopDevice = (it) => /티비|모니터|전자레인지|프린터|미니\s*수납|앰프|공기청정기|제습기|스탠드/.test(it.name || '');
    const isTableSurface = (it) => /탁자|탁상|책상|식탁|코타츠|거실장|선반|서랍장|화장대|협탁/.test(it.name || '');
    const canSupportTop = (it) => {
      const n = it.name || '';
      if (it.category === 'structure') return false;
      if (/철봉|의자|스탠드|기타|에어컨|전신거울|로봇|티비|모니터|분리수거|빨래|바구니|무드등/.test(n)) return false;
      return true;
    };
    const isHeavyFloorOnly = (it) => it.category === 'structure' || /침대|소파|리클라이너|옷장|창고|냉장고|주방\s*수납|철봉|피아노|에어컨|전신거울/.test(it.name || '');

    const itemMeta = visibleItems.map((it, idx) => {
      const aabb = getItemAABB(it);
      const area = Math.max(1, aabb.w * aabb.h);
      return { it, idx, aabb, area, baseZ: 0, hCm: getEstimatedHeightCm(it), supporters: [] };
    });

    function overlapInfo(a, b) {
      const ox = Math.max(0, Math.min(a.aabb.maxX, b.aabb.maxX) - Math.max(a.aabb.minX, b.aabb.minX));
      const oy = Math.max(0, Math.min(a.aabb.maxY, b.aabb.maxY) - Math.max(a.aabb.minY, b.aabb.minY));
      const oArea = ox * oy;
      if (oArea <= 0) return { overlaps: false, ratioA: 0, centerInB: false };
      const centerInB = (a.it.x >= b.aabb.minX && a.it.x <= b.aabb.maxX && a.it.y >= b.aabb.minY && a.it.y <= b.aabb.maxY);
      return { overlaps: true, ratioA: oArea / a.area, centerInB };
    }

    function shouldStackAOnB(a, b) {
      if (a.idx === b.idx) return false;
      if (!canSupportTop(b.it)) return false;
      if (isHeavyFloorOnly(a.it)) return false;
      // Chairs tuck under tables/desks/pianos rather than floating on top
      if (isChairItem(a.it) && (isTableSurface(b.it) || (b.it.name || '').includes('피아노'))) return false;
      const ov = overlapInfo(a, b);
      if (!ov.overlaps) return false;
      const meaningful = ov.ratioA >= 0.22 || ov.centerInB;
      if (!meaningful) return false;
      // Tabletop devices (TV, monitor, mini storage, etc.) always sit on top of tables/desks
      if (isTabletopDevice(a.it) && isTableSurface(b.it)) return true;
      if (isTabletopDevice(b.it) && isTableSurface(a.it)) return false;
      // Otherwise respect 2D z-order (higher index = on top) and reasonable size ratio
      if (b.idx < a.idx && (a.area <= b.area * 1.45 || ov.centerInB)) return true;
      return false;
    }

    // Resolve stacking heights (2 passes handle multi-level stacks like desk -> stand -> monitor)
    for (let pass = 0; pass < 3; pass++) {
      itemMeta.forEach(a => {
        itemMeta.forEach(b => {
          if (shouldStackAOnB(a, b)) {
            const topOfB = b.baseZ + b.hCm;
            if (topOfB > a.baseZ) a.baseZ = topOfB;
            if (!a.supporters.includes(b)) a.supporters.push(b);
          }
        });
      });
    }

    // Adjust monitor/TV own height when placed on a table so it looks proportional
    itemMeta.forEach(m => {
      if (m.baseZ > 0 && !(m.it.h && m.it.h > 0)) {
        const n = m.it.name || '';
        if (n.includes('모니터')) m.hCm = 48;
        else if (n.includes('티비')) m.hCm = 72;
      }
    });

    // Compute back-to-front draw order, ensuring stacked items always draw AFTER their supporters
    itemMeta.forEach(m => {
      m.depth = proj(m.it.x, m.it.y, 0).depth;
      m.effDepth = m.depth;
    });
    for (let pass = 0; pass < 3; pass++) {
      itemMeta.forEach(m => {
        m.supporters.forEach(sup => {
          if (m.effDepth <= sup.effDepth) m.effDepth = sup.effDepth + 0.5;
        });
      });
    }

    // Use user-placed wall/window 구조물 items directly, auto-splitting long walls (>65cm) into <=60cm chunks for 100% exact 3D depth sorting!
    const userWallBoxes = itemMeta.filter(m => isUserWall(m.it)).map(m => m.aabb);
    const nonWallMeta = itemMeta.filter(m => !isUserWall(m.it));
    const wallChunks = [];
    const maxWallChunkCm = 60;
    itemMeta.filter(m => isUserWall(m.it)).forEach(m => {
      const it = m.it;
      const rad = ((it.rot || 0) * Math.PI) / 180;
      const cosR = Math.cos(rad), sinR = Math.sin(rad);
      const longX = it.w >= it.d;
      const span = longX ? it.w : it.d;
      const n = span > maxWallChunkCm ? Math.ceil(span / maxWallChunkCm) : 1;
      const segLen = span / n;
      for (let k = 0; k < n; k++) {
        const offset = -span / 2 + (k + 0.5) * segLen;
        const lx = longX ? offset : 0;
        const ly = longX ? 0 : offset;
        const cx = it.x + lx * cosR - ly * sinR;
        const cy = it.y + lx * sinR + ly * cosR;
        const cw = longX ? (segLen + 0.6) : it.w;
        const cd = longX ? it.d : (segLen + 0.6);
        const chunkIt = { ...it, x: cx, y: cy, w: cw, d: cd };
        const aabb = getItemAABB(chunkIt);
        wallChunks.push({
          it: chunkIt,
          isWallChunk: true,
          aabb,
          baseZ: 0,
          hCm: m.hCm,
          supporters: [],
          effDepth: proj(cx, cy, 0).depth,
        });
      }
    });

    // Exact 2D separating-axis topological sort (prevents walls from EVER clipping through furniture or letting hidden furniture poke through!)
    const allNodes = [...nonWallMeta, ...wallChunks];
    const N = allNodes.length;
    const adj = Array.from({ length: N }, () => []);
    const indeg = new Int32Array(N);
    const vx = sinY, vy = cosY;
    const eps = 2.5;

    for (let i = 0; i < N; i++) {
      const A = allNodes[i];
      for (let j = i + 1; j < N; j++) {
        const B = allNodes[j];
        // 1) Explicit vertical stacking priority (supporter always drawn before stacked item)
        //    AND chairs tucked under overlapping desks/tables draw BEFORE the desk so the tabletop stays cleanly over the tucked-in seat!
        if (!A.isWall && !B.isWall && !A.isWindow && !B.isWindow) {
          if (B.supporters && B.supporters.includes(A)) { adj[i].push(j); indeg[j]++; continue; }
          if (A.supporters && A.supporters.includes(B)) { adj[j].push(i); indeg[i]++; continue; }
          const ovAB = overlapInfo(A, B).overlaps;
          if (ovAB) {
            if (isChairItem(A.it) && (isTableSurface(B.it) || (B.it.name || '').includes('피아노'))) {
              adj[i].push(j); indeg[j]++; continue;
            }
            if (isChairItem(B.it) && (isTableSurface(A.it) || (A.it.name || '').includes('피아노'))) {
              adj[j].push(i); indeg[i]++; continue;
            }
          }
        }
        // 2) Separating-axis check along X or Y (tight 3cm tolerance for walls, 8cm for side-by-side touching furniture)
        let dir = 0; // +1 => A before B, -1 => B before A
        const gapX = Math.max(B.aabb.minX - A.aabb.maxX, A.aabb.minX - B.aabb.maxX);
        const gapY = Math.max(B.aabb.minY - A.aabb.maxY, A.aabb.minY - B.aabb.maxY);
        const tol = (A.isWallChunk || B.isWallChunk) ? -3 : -8;
        const aCx = (A.aabb.minX + A.aabb.maxX) / 2, bCx = (B.aabb.minX + B.aabb.maxX) / 2;
        const aCy = (A.aabb.minY + A.aabb.maxY) / 2, bCy = (B.aabb.minY + B.aabb.maxY) / 2;
        if (gapX >= tol && gapX >= gapY) {
          if (aCx < bCx) {
            if (vx > 0.03) dir = 1;
            else if (vx < -0.03) dir = -1;
          } else if (bCx < aCx) {
            if (vx > 0.03) dir = -1;
            else if (vx < -0.03) dir = 1;
          }
        } else if (gapY >= tol) {
          if (aCy < bCy) {
            if (vy > 0.03) dir = 1;
            else if (vy < -0.03) dir = -1;
          } else if (bCy < aCy) {
            if (vy > 0.03) dir = -1;
            else if (vy < -0.03) dir = 1;
          }
        }
        if (dir === 1) { adj[i].push(j); indeg[j]++; }
        else if (dir === -1) { adj[j].push(i); indeg[i]++; }
      }
    }

    // Kahn's topological sort with effDepth tie-breaker (and safe cycle-breaking)
    const placed = new Uint8Array(N);
    const sortedItems = [];
    for (let step = 0; step < N; step++) {
      let best = -1;
      for (let i = 0; i < N; i++) {
        if (!placed[i] && indeg[i] === 0) {
          if (best === -1 || allNodes[i].effDepth < allNodes[best].effDepth) best = i;
        }
      }
      if (best === -1) {
        // Fallback if a rare cycle occurs: pick remaining node with smallest effDepth
        for (let i = 0; i < N; i++) {
          if (!placed[i] && (best === -1 || allNodes[i].effDepth < allNodes[best].effDepth)) best = i;
        }
      }
      placed[best] = 1;
      sortedItems.push(allNodes[best]);
      const neighbors = adj[best];
      for (let k = 0; k < neighbors.length; k++) indeg[neighbors[k]]--;
    }

    // Helper: transform local (lx, ly, z) -> screen projected point
    function projLocal(it, lx, ly, z) {
      const rad = ((it.rot || 0) * Math.PI) / 180;
      const cosR = Math.cos(rad), sinR = Math.sin(rad);
      const wx = it.x + lx * cosR - ly * sinR;
      const wy = it.y + lx * sinR + ly * cosR;
      return proj(wx, wy, z);
    }

    // Helper: check if a local face normal (nx, ny) faces the camera (prevents back-side details bleeding through!)
    function isFaceVisible(it, nx, ny) {
      const rad = ((it.rot || 0) * Math.PI) / 180;
      const cosR = Math.cos(rad), sinR = Math.sin(rad);
      const wx = nx * cosR - ny * sinR;
      const wy = nx * sinR + ny * cosR;
      if (isFP) {
        const toCamX = fpCam.x - it.x;
        const toCamY = fpCam.y - it.y;
        return (wx * toCamX + wy * toCamY) > 0;
      }
      return (wx * sinY + wy * cosY) > 0.02;
    }

    function localToWorld(it, lx, ly, z) {
      const rad = ((it.rot || 0) * Math.PI) / 180;
      const cosR = Math.cos(rad), sinR = Math.sin(rad);
      return [it.x + lx * cosR - ly * sinR, it.y + lx * sinR + ly * cosR, z];
    }

    // Helper: draw a flat rectangle flush on a visible vertical face ('+x', '-x', '+y', '-y')
    function drawFaceRect(it, face, u0, u1, z0, z1, fill, stroke = null) {
      const w = it.w, d = it.d;
      const off = isFP ? 0.35 : 0;
      let nx = 0, ny = 0, pts = [];
      if (face === '+y') {
        nx = 0; ny = 1;
        pts = [[u0, d / 2 + off, z0], [u1, d / 2 + off, z0], [u1, d / 2 + off, z1], [u0, d / 2 + off, z1]];
      } else if (face === '-y') {
        nx = 0; ny = -1;
        pts = [[u0, -d / 2 - off, z0], [u1, -d / 2 - off, z0], [u1, -d / 2 - off, z1], [u0, -d / 2 - off, z1]];
      } else if (face === '+x') {
        nx = 1; ny = 0;
        pts = [[w / 2 + off, u0, z0], [w / 2 + off, u1, z0], [w / 2 + off, u1, z1], [w / 2 + off, u0, z1]];
      } else if (face === '-x') {
        nx = -1; ny = 0;
        pts = [[-w / 2 - off, u0, z0], [-w / 2 - off, u1, z0], [-w / 2 - off, u1, z1], [-w / 2 - off, u0, z1]];
      }
      if (!isFaceVisible(it, nx, ny)) return;
      if (isFP) {
        pushFPFace(pts.map(([lx, ly, z]) => localToWorld(it, lx, ly, z)), fill, stroke, 0.8, -60);
        return;
      }
      const sp = pts.map(([lx, ly, z]) => projLocal(it, lx, ly, z));
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.moveTo(sp[0].x, sp[0].y);
      sp.slice(1).forEach(p => ctx.lineTo(p.x, p.y));
      ctx.closePath();
      ctx.fill();
      if (stroke) {
        ctx.strokeStyle = stroke;
        ctx.lineWidth = 0.8;
        ctx.stroke();
      }
    }

    // Helper: draw a flat circle/ellipse flush on a visible vertical face (for washer drum, AC vent, etc.)
    function drawFaceCircle(it, face, uCenter, zCenter, rU, rZ, fill, stroke = null, lineWidth = 1.2, segs = 20) {
      const w = it.w, d = it.d;
      let nx = 0, ny = 0;
      if (face === '+y') { nx = 0; ny = 1; }
      else if (face === '-y') { nx = 0; ny = -1; }
      else if (face === '+x') { nx = 1; ny = 0; }
      else if (face === '-x') { nx = -1; ny = 0; }
      if (!isFaceVisible(it, nx, ny)) return;

      if (isFP) {
        const off = 0.45;
        const wPts = [];
        for (let i = 0; i < segs; i++) {
          const a = (i / segs) * Math.PI * 2;
          const u = uCenter + Math.cos(a) * rU;
          const z = zCenter + Math.sin(a) * rZ;
          wPts.push(
            face === '+y' ? localToWorld(it, u, d / 2 + off, z)
            : face === '-y' ? localToWorld(it, u, -d / 2 - off, z)
            : face === '+x' ? localToWorld(it, w / 2 + off, u, z)
            : localToWorld(it, -w / 2 - off, u, z)
          );
        }
        pushFPFace(wPts, fill, stroke, lineWidth, -80);
        return;
      }

      ctx.beginPath();
      for (let i = 0; i <= segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        const u = uCenter + Math.cos(a) * rU;
        const z = zCenter + Math.sin(a) * rZ;
        const p = (face === '+y') ? projLocal(it, u, d / 2, z)
                : (face === '-y') ? projLocal(it, u, -d / 2, z)
                : (face === '+x') ? projLocal(it, w / 2, u, z)
                : projLocal(it, -w / 2, u, z);
        if (i === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      }
      ctx.closePath();
      if (fill) { ctx.fillStyle = fill; ctx.fill(); }
      if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lineWidth; ctx.stroke(); }
    }

    // Helper: draw a 3D sub-box in item's local rotated frame
    function drawSubBox(it, lx, ly, z0, z1, sw, sd, hexColor, opts = {}) {
      const rad = ((it.rot || 0) * Math.PI) / 180;
      const cosR = Math.cos(rad), sinR = Math.sin(rad);
      const hw = sw / 2, hd = sd / 2;
      const pts = [
        { x: lx - hw, y: ly - hd },
        { x: lx + hw, y: ly - hd },
        { x: lx + hw, y: ly + hd },
        { x: lx - hw, y: ly + hd },
      ].map(pt => ({
        x: it.x + pt.x * cosR - pt.y * sinR,
        y: it.y + pt.x * sinR + pt.y * cosR,
      }));
      if (isFP) {
        const sideDefs = [
          { idx: [0, 1], shade: 0.86 },
          { idx: [1, 2], shade: 0.74 },
          { idx: [2, 3], shade: 0.82 },
          { idx: [3, 0], shade: 0.68 },
        ];
        const strokeC = opts.stroke || 'rgba(15, 23, 42, 0.20)';
        sideDefs.forEach(s => {
          const a = pts[s.idx[0]], b = pts[s.idx[1]];
          const edgeLen = Math.hypot(b.x - a.x, b.y - a.y);
          // Subdivide long faces (like 280cm wardrobe or 215cm bed) into <= 55cm vertical strips for accurate VR depth sorting!
          const segs = edgeLen > 60 ? Math.ceil(edgeLen / 55) : 1;
          const col = shadeHex(hexColor, s.shade);
          const fBias = opts.fpBias || 0;
          for (let k = 0; k < segs; k++) {
            const t0 = k / segs, t1 = (k + 1) / segs;
            const ax = a.x + (b.x - a.x) * t0, ay = a.y + (b.y - a.y) * t0;
            const bx = a.x + (b.x - a.x) * t1, by = a.y + (b.y - a.y) * t1;
            pushFPFace([[ax, ay, z0], [bx, by, z0], [bx, by, z1], [ax, ay, z1]], col, segs === 1 ? strokeC : null, 0.7, fBias);
          }
        });
        // Top face (visible when below eye level; subdivide along long axis for accurate VR sorting with armrests/pillows!)
        if (z1 <= fpCam.eyeZ + 4) {
          const topCol = shadeHex(hexColor, 1.04);
          const lenX = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
          const lenY = Math.hypot(pts[3].x - pts[0].x, pts[3].y - pts[0].y);
          if (lenX > 75 || lenY > 75) {
            const nx = lenX > 75 ? Math.ceil(lenX / 60) : 1;
            const ny = lenY > 75 ? Math.ceil(lenY / 60) : 1;
            const lerpP = (u, v) => [
              pts[0].x + (pts[1].x - pts[0].x) * u + (pts[3].x - pts[0].x) * v,
              pts[0].y + (pts[1].y - pts[0].y) * u + (pts[3].y - pts[0].y) * v,
              z1
            ];
            for (let ix = 0; ix < nx; ix++) {
              for (let iy = 0; iy < ny; iy++) {
                pushFPFace([
                  lerpP(ix / nx, iy / ny),
                  lerpP((ix + 1) / nx, iy / ny),
                  lerpP((ix + 1) / nx, (iy + 1) / ny),
                  lerpP(ix / nx, (iy + 1) / ny),
                ], topCol, null, 0);
              }
            }
          } else {
            pushFPFace(pts.map(p => [p.x, p.y, z1]), topCol, opts.topStroke || 'rgba(255,255,255,0.4)', 0.7);
          }
        }
        return null;
      }
      const bot = pts.map(p => proj(p.x, p.y, z0));
      const top = pts.map(p => proj(p.x, p.y, z1));

      if (opts.shadow) {
        ctx.fillStyle = z0 <= 1 ? 'rgba(15, 23, 42, 0.14)' : 'rgba(15, 23, 42, 0.10)';
        ctx.beginPath();
        ctx.moveTo(bot[0].x + 2.5, bot[0].y + 2.5);
        bot.slice(1).forEach(p => ctx.lineTo(p.x + 2.5, p.y + 2.5));
        ctx.closePath();
        ctx.fill();
      }

      const sides = [
        { idx: [0, 1], shade: 0.86 },
        { idx: [1, 2], shade: 0.72 },
        { idx: [2, 3], shade: 0.80 },
        { idx: [3, 0], shade: 0.66 },
      ].map(s => ({
        ...s, i0: s.idx[0], i1: s.idx[1],
        avgDepth: (bot[s.idx[0]].depth + bot[s.idx[1]].depth) / 2,
      })).sort((a, b) => a.avgDepth - b.avgDepth);

      sides.forEach(s => {
        ctx.fillStyle = shadeHex(hexColor, s.shade);
        ctx.strokeStyle = opts.stroke || 'rgba(15, 23, 42, 0.22)';
        ctx.lineWidth = 0.7;
        ctx.beginPath();
        ctx.moveTo(bot[s.i0].x, bot[s.i0].y);
        ctx.lineTo(bot[s.i1].x, bot[s.i1].y);
        ctx.lineTo(top[s.i1].x, top[s.i1].y);
        ctx.lineTo(top[s.i0].x, top[s.i0].y);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      });

      ctx.fillStyle = shadeHex(hexColor, 1.05);
      ctx.strokeStyle = opts.topStroke || 'rgba(255, 255, 255, 0.45)';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(top[0].x, top[0].y);
      top.slice(1).forEach(p => ctx.lineTo(p.x, p.y));
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      return { bot, top, sides };
    }

    // Helper: draw a 3D cylinder (for round dining table, robot vac, etc.)
    function drawCylinder(it, lx, ly, z0, z1, rx, ry, hexColor, segs = 16) {
      const rad = ((it.rot || 0) * Math.PI) / 180;
      const cosR = Math.cos(rad), sinR = Math.sin(rad);
      if (isFP) {
        const ring = [];
        for (let i = 0; i < segs; i++) {
          const a = (i / segs) * Math.PI * 2;
          const px = lx + Math.cos(a) * rx;
          const py = ly + Math.sin(a) * ry;
          ring.push([it.x + px * cosR - py * sinR, it.y + px * sinR + py * cosR]);
        }
        for (let i = 0; i < segs; i++) {
          const j = (i + 1) % segs;
          pushFPFace([[ring[i][0], ring[i][1], z0], [ring[j][0], ring[j][1], z0], [ring[j][0], ring[j][1], z1], [ring[i][0], ring[i][1], z1]], shadeHex(hexColor, 0.80), null, 0);
        }
        if (z1 <= fpCam.eyeZ + 4) {
          pushFPFace(ring.map(p => [p[0], p[1], z1]), shadeHex(hexColor, 1.04), 'rgba(255,255,255,0.4)', 0.7);
        }
        return;
      }
      const botPts = [], topPts = [];
      for (let i = 0; i < segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        const px = lx + Math.cos(a) * rx;
        const py = ly + Math.sin(a) * ry;
        const wx = it.x + px * cosR - py * sinR;
        const wy = it.y + px * sinR + py * cosR;
        botPts.push(proj(wx, wy, z0));
        topPts.push(proj(wx, wy, z1));
      }
      const quads = [];
      for (let i = 0; i < segs; i++) {
        const j = (i + 1) % segs;
        quads.push({ i, j, depth: (botPts[i].depth + botPts[j].depth) / 2 });
      }
      quads.sort((a, b) => a.depth - b.depth);
      quads.forEach(q => {
        ctx.fillStyle = shadeHex(hexColor, 0.78);
        ctx.beginPath();
        ctx.moveTo(botPts[q.i].x, botPts[q.i].y);
        ctx.lineTo(botPts[q.j].x, botPts[q.j].y);
        ctx.lineTo(topPts[q.j].x, topPts[q.j].y);
        ctx.lineTo(topPts[q.i].x, topPts[q.i].y);
        ctx.closePath();
        ctx.fill();
      });
      ctx.fillStyle = shadeHex(hexColor, 1.05);
      ctx.strokeStyle = 'rgba(255,255,255,0.5)';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(topPts[0].x, topPts[0].y);
      topPts.slice(1).forEach(p => ctx.lineTo(p.x, p.y));
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // 4. Render each wall, door, bathroom fixture, and furniture item in unified back-to-front depth order!
    const maxFurnH = itemMeta.reduce((mx, m) => {
      if (m.it.category === 'structure') return mx;
      return Math.max(mx, m.baseZ + m.hCm);
    }, 120);
    const wallH = isFP ? 235 : (view3d.wallHeight === 'auto' ? Math.round(Math.min(240, Math.max(120, maxFurnH))) : (Number(view3d.wallHeight) || 120));
    sortedItems.forEach((entry) => {
      if (entry.isWindow) {
        const wn = entry.wn;
        const fakeW = { x: wn.x, y: wn.y, rot: 0, w: wn.w, d: wn.d };
        const sillH = Math.min(82, wallH * 0.42);
        const topZ = Math.min(wallH, Math.max(sillH + 60, wallH - 18));
        // Lower solid wall sill
        drawSubBox(fakeW, 0, 0, 0, sillH, wn.w, wn.d, '#ECEFF3', { stroke: 'rgba(100,116,139,0.22)' });
        // Translucent sky-blue glass pane + slim white window frame
        const glassW = wn.orient === 'h' ? wn.w - 4 : 4;
        const glassD = wn.orient === 'h' ? 4 : wn.d - 4;
        if (isFP) {
          const hw = glassW / 2, hd = glassD / 2;
          const gPts = wn.orient === 'h'
            ? [[wn.x - hw, wn.y, sillH], [wn.x + hw, wn.y, sillH], [wn.x + hw, wn.y, topZ], [wn.x - hw, wn.y, topZ]]
            : [[wn.x, wn.y - hd, sillH], [wn.x, wn.y + hd, sillH], [wn.x, wn.y + hd, topZ], [wn.x, wn.y - hd, topZ]];
          pushFPFace(gPts, 'rgba(186, 230, 253, 0.48)', '#64748B', 1.4);
          // Center mullion
          drawSubBox(fakeW, 0, 0, sillH, topZ, 4, 4, '#E2E8F0');
        } else {
          drawSubBox(fakeW, 0, 0, sillH, topZ, glassW, glassD, '#BAE6FD', { stroke: 'rgba(56,189,248,0.65)', topStroke: '#FFFFFF' });
          drawSubBox(fakeW, 0, 0, sillH, topZ, 4, 4, '#F8FAFC');
        }
        // Upper lintel bar
        if (wallH > topZ + 2) {
          drawSubBox(fakeW, 0, 0, topZ, wallH, wn.w, wn.d, '#ECEFF3', { stroke: 'rgba(100,116,139,0.22)' });
        }
        return;
      }

      if (entry.isWall) {
        const wl = entry.wl;
        const fakeIt = { x: wl.x, y: wl.y, rot: 0, w: wl.w, d: wl.d };
        drawSubBox(fakeIt, 0, 0, 0, wallH, wl.w, wl.d, '#ECEFF3', {
          shadow: false,
          stroke: 'rgba(100, 116, 139, 0.18)',
          topStroke: 'rgba(30, 41, 59, 0.55)',
          fpBias: 450,
        });
        if (!isFP) {
          const hw = wl.w / 2, hd = wl.d / 2;
          const cap = [
            proj(wl.x - hw, wl.y - hd, wallH),
            proj(wl.x + hw, wl.y - hd, wallH),
            proj(wl.x + hw, wl.y + hd, wallH),
            proj(wl.x - hw, wl.y + hd, wallH),
          ];
          ctx.fillStyle = '#475569';
          ctx.beginPath();
          ctx.moveTo(cap[0].x, cap[0].y);
          cap.slice(1).forEach(p => ctx.lineTo(p.x, p.y));
          ctx.closePath();
          ctx.fill();
        }
        return;
      }

      const { it, baseZ, hCm } = entry;
      const cat = window.CATEGORIES[it.category] || window.CATEGORIES.owned;
      const n = it.name || '';
      const w = it.w, d = it.d;
      const zB = baseZ;
      let labelZ = zB + hCm;
      let suppressLabel = false;

      if (isUserWall(it)) {
        // User-placed Architectural Wall (외벽 / 내벽, auto-chunked <= 60cm for exact 3D depth sorting!)
        const wH = (it.h && it.h > 0 && view3d.wallHeight !== 'auto' && !isFP) ? Math.min(wallH, it.h) : wallH;
        drawSubBox(it, 0, 0, 0, wH, w, d, '#ECEFF3', {
          shadow: false,
          stroke: 'rgba(100, 116, 139, 0.08)',
          topStroke: 'rgba(71, 85, 105, 0.25)',
          fpBias: 450,
        });
        if (!isFP) {
          const hw = w / 2, hd = d / 2;
          const cap = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(([lx, ly]) => projLocal(it, lx, ly, wH));
          ctx.fillStyle = '#475569';
          ctx.beginPath();
          ctx.moveTo(cap[0].x, cap[0].y);
          cap.slice(1).forEach(p => ctx.lineTo(p.x, p.y));
          ctx.closePath();
          ctx.fill();
        }
        suppressLabel = true;
      } else if (isSlidingDoor(it)) {
        // User-placed Sliding Door (미닫이 문): slim track frame + 2 overlapping TRANSPARENT glass sliding panels!
        const dH = Math.min(wallH, it.h > 0 ? it.h : 210);
        const longX = w >= d;
        const span = longX ? w : d;
        const thick = longX ? d : w;
        // Top & bottom slim rail tracks + outer jamb posts + center meeting frame
        drawSubBox(it, 0, 0, 0, 4, w, d, '#64748B', { fpBias: 390 });
        drawSubBox(it, 0, 0, dH - 5, dH, w, d, '#64748B', { fpBias: 390 });
        if (longX) {
          drawSubBox(it, -span / 2 + 2.5, 0, 4, dH - 5, 5, d, '#475569', { fpBias: 385 });
          drawSubBox(it,  span / 2 - 2.5, 0, 4, dH - 5, 5, d, '#475569', { fpBias: 385 });
          drawSubBox(it, 0, 0, 4, dH - 5, 4, d * 0.8, '#64748B', { fpBias: 385 });
        } else {
          drawSubBox(it, 0, -span / 2 + 2.5, 4, dH - 5, w, 5, '#475569', { fpBias: 385 });
          drawSubBox(it, 0,  span / 2 - 2.5, 4, dH - 5, w, 5, '#475569', { fpBias: 385 });
          drawSubBox(it, 0, 0, 4, dH - 5, w * 0.8, 4, '#64748B', { fpBias: 385 });
        }
        // 2 overlapping transparent glass panes (true alpha transparency in BOTH Orbit & VR!)
        const panels = longX ? [
          [localToWorld(it, -span / 2 + 4, -thick * 0.18, 4), localToWorld(it, 2, -thick * 0.18, 4), localToWorld(it, 2, -thick * 0.18, dH - 5), localToWorld(it, -span / 2 + 4, -thick * 0.18, dH - 5)],
          [localToWorld(it, -2, thick * 0.18, 4), localToWorld(it, span / 2 - 4, thick * 0.18, 4), localToWorld(it, span / 2 - 4, thick * 0.18, dH - 5), localToWorld(it, -2, thick * 0.18, dH - 5)],
        ] : [
          [localToWorld(it, -thick * 0.18, -span / 2 + 4, 4), localToWorld(it, -thick * 0.18, 2, 4), localToWorld(it, -thick * 0.18, 2, dH - 5), localToWorld(it, -thick * 0.18, -span / 2 + 4, dH - 5)],
          [localToWorld(it, thick * 0.18, -2, 4), localToWorld(it, thick * 0.18, span / 2 - 4, 4), localToWorld(it, thick * 0.18, span / 2 - 4, dH - 5), localToWorld(it, thick * 0.18, -2, dH - 5)],
        ];
        panels.forEach(gPts => {
          if (isFP) {
            pushFPFace(gPts, 'rgba(186, 230, 253, 0.30)', 'rgba(56, 189, 248, 0.65)', 1.1, 380);
          } else {
            const sp = gPts.map(p => proj(p[0], p[1], p[2]));
            ctx.save();
            ctx.fillStyle = 'rgba(186, 230, 253, 0.34)';
            ctx.strokeStyle = 'rgba(56, 189, 248, 0.72)';
            ctx.lineWidth = 1.1;
            ctx.beginPath();
            ctx.moveTo(sp[0].x, sp[0].y);
            sp.slice(1).forEach(p => ctx.lineTo(p.x, p.y));
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
            ctx.restore();
          }
        });
        // Upper wall lintel above sliding door up to wallH (flush thickness matching w/d!)
        if (wallH > dH + 2) {
          drawSubBox(it, 0, 0, dH, wallH, w, d, '#ECEFF3', { stroke: 'rgba(100,116,139,0.12)', fpBias: 420 });
          if (!isFP) {
            const hw = w / 2, hd = d / 2;
            const cap = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(([lx, ly]) => projLocal(it, lx, ly, wallH));
            ctx.fillStyle = '#475569';
            ctx.beginPath(); ctx.moveTo(cap[0].x, cap[0].y); cap.slice(1).forEach(p => ctx.lineTo(p.x, p.y)); ctx.closePath(); ctx.fill();
          }
        }
        suppressLabel = true;
      } else if (isFrontDoor(it)) {
        // 3D/VR Steel Front Entrance Door (현관문): dark charcoal steel door + smart digital lock + flush upper wall lintel!
        const doorH = Math.min(wallH, it.h > 0 ? it.h : 205);
        const longX = w >= d;
        drawSubBox(it, 0, 0, 0, doorH, w, d, '#334155', {
          shadow: true,
          stroke: 'rgba(15, 23, 42, 0.5)',
          fpBias: 390,
        });
        // Digital smart lock & handle on door
        if (longX) {
          drawSubBox(it, w * 0.34, 0, 96, 118, 6, d + 3, '#0F172A', { fpBias: 370 });
          drawSubBox(it, w * 0.34, 0, 92, 96, 10, d + 5, '#94A3B8', { fpBias: 365 });
        } else {
          drawSubBox(it, 0, d * 0.34, 96, 118, w + 3, 6, '#0F172A', { fpBias: 370 });
          drawSubBox(it, 0, d * 0.34, 92, 96, w + 5, 10, '#94A3B8', { fpBias: 365 });
        }
        if (wallH > doorH + 2) {
          drawSubBox(it, 0, 0, doorH, wallH, w, d, '#ECEFF3', { stroke: 'rgba(100,116,139,0.12)', fpBias: 420 });
          if (!isFP) {
            const hw = w / 2, hd = d / 2;
            const cap = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(([lx, ly]) => projLocal(it, lx, ly, wallH));
            ctx.fillStyle = '#475569';
            ctx.beginPath(); ctx.moveTo(cap[0].x, cap[0].y); cap.slice(1).forEach(p => ctx.lineTo(p.x, p.y)); ctx.closePath(); ctx.fill();
          }
        }
        suppressLabel = true;
      } else if (it.shape === 'arc' || n.includes('문 사각지대')) {
        suppressLabel = true;
      } else if (n.includes('문 (단독)') || n.includes('여닫이')) {
        // 3D Swing Door (여닫이 문) + flush solid wall lintel filling the gap above the door up to wallH!
        const doorH = Math.min(wallH, it.h > 0 ? it.h : 195);
        const longX = w >= d;
        if (!isFP) {
          drawSubBox(it, 0, 0, 0, doorH, w, d, '#E8DFD1', {
            shadow: true,
            stroke: 'rgba(120, 90, 60, 0.35)',
          });
          if (longX) {
            drawSubBox(it, w * 0.36, 0, Math.min(92, doorH * 0.48), Math.min(98, doorH * 0.52), 4, d + 4, '#94A3B8');
          } else {
            drawSubBox(it, 0, d * 0.36, Math.min(92, doorH * 0.48), Math.min(98, doorH * 0.52), w + 4, 4, '#94A3B8');
          }
        }
        if (wallH > doorH + 2) {
          drawSubBox(it, 0, 0, doorH, wallH, w, d, '#ECEFF3', { stroke: 'rgba(100,116,139,0.12)', fpBias: 420 });
          if (!isFP) {
            const hw = w / 2, hd = d / 2;
            const cap = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(([lx, ly]) => projLocal(it, lx, ly, wallH));
            ctx.fillStyle = '#475569';
            ctx.beginPath(); ctx.moveTo(cap[0].x, cap[0].y); cap.slice(1).forEach(p => ctx.lineTo(p.x, p.y)); ctx.closePath(); ctx.fill();
          }
        }
        suppressLabel = true;
      } else if (n.includes('통창')) {
        // 3D/VR Floor-to-Ceiling Panoramic Living Room Window (dark charcoal aluminum frame + full-height glass + balcony handrail!)
        const topZ = Math.max(120, wallH);
        const longX = w >= d;
        const hw = w / 2, hd = d / 2;
        // Low floor threshold + dark charcoal outer frame (bottom, top, left, right, vertical mullion)
        drawSubBox(it, 0, 0, 0, 8, w, d, '#F8FAFC', { fpBias: 400 });
        drawSubBox(it, 0, 0, 8, 13, w, d, '#334155', { fpBias: 390 });
        drawSubBox(it, 0, 0, topZ - 7, topZ, w, d, '#334155', { fpBias: 390 });
        if (longX) {
          drawSubBox(it, -hw + 3, 0, 8, topZ, 6, d, '#334155', { fpBias: 390 });
          drawSubBox(it,  hw - 3, 0, 8, topZ, 6, d, '#334155', { fpBias: 390 });
          drawSubBox(it, -w * 0.16, 0, 13, topZ - 7, 5, d * 0.7, '#334155', { fpBias: 385 }); // asymmetric mullion
          drawSubBox(it, 0, 0, 96, 99, w - 8, 3, '#64748B', { fpBias: 410 }); // subtle exterior safety railing bar
        } else {
          drawSubBox(it, 0, -hd + 3, 8, topZ, w, 6, '#334155', { fpBias: 390 });
          drawSubBox(it, 0,  hd - 3, 8, topZ, w, 6, '#334155', { fpBias: 390 });
          drawSubBox(it, 0, -d * 0.16, 13, topZ - 7, w * 0.7, 5, '#334155', { fpBias: 385 });
          drawSubBox(it, 0, 0, 96, 99, 3, d - 8, '#64748B', { fpBias: 410 });
        }
        // Full-height bright translucent panoramic glass
        if (isFP) {
          const gPts = longX
            ? [localToWorld(it, -hw + 4, 0, 13), localToWorld(it, hw - 4, 0, 13), localToWorld(it, hw - 4, 0, topZ - 7), localToWorld(it, -hw + 4, 0, topZ - 7)]
            : [localToWorld(it, 0, -hd + 4, 13), localToWorld(it, 0, hd - 4, 13), localToWorld(it, 0, hd - 4, topZ - 7), localToWorld(it, 0, -hd + 4, topZ - 7)];
          pushFPFace(gPts, 'rgba(186, 230, 253, 0.36)', '#475569', 1.2, 395);
        } else {
          drawSubBox(it, 0, 0, 13, topZ - 7, longX ? w - 8 : 3.5, longX ? 3.5 : d - 8, '#BAE6FD', { stroke: 'rgba(56,189,248,0.55)' });
        }
        suppressLabel = true;
      } else if (n.includes('창문')) {
        // 3D/VR Standard Waist-High Window (lower solid wall + white frame + sky-blue glass + center mullion + upper wall)
        const sillH = Math.min(90, wallH * 0.42);
        const topZ = Math.min(wallH, Math.max(sillH + 75, wallH - 22));
        const longX = w >= d;
        const hw = w / 2, hd = d / 2;
        drawSubBox(it, 0, 0, 0, sillH, w, d, '#ECEFF3', { stroke: 'rgba(100,116,139,0.25)', fpBias: 420 });
        drawSubBox(it, 0, 0, sillH, sillH + 4, w, d + 2, '#F8FAFC', { fpBias: 400 }); // white window sill
        if (isFP) {
          const gPts = longX
            ? [localToWorld(it, -hw + 3, 0, sillH + 4), localToWorld(it, hw - 3, 0, sillH + 4), localToWorld(it, hw - 3, 0, topZ), localToWorld(it, -hw + 3, 0, topZ)]
            : [localToWorld(it, 0, -hd + 3, sillH + 4), localToWorld(it, 0, hd - 3, sillH + 4), localToWorld(it, 0, hd - 3, topZ), localToWorld(it, 0, -hd + 3, topZ)];
          pushFPFace(gPts, 'rgba(186, 230, 253, 0.45)', '#94A3B8', 1.3, 380);
        } else {
          drawSubBox(it, 0, 0, sillH + 4, topZ, longX ? w - 6 : 4, longX ? 4 : d - 6, '#BAE6FD', { stroke: 'rgba(56,189,248,0.65)' });
        }
        drawSubBox(it, 0, 0, sillH + 4, topZ, 4, 4, '#FFFFFF', { fpBias: 360 }); // center white mullion
        if (wallH > topZ + 2) drawSubBox(it, 0, 0, topZ, wallH, w, d, '#ECEFF3', { fpBias: 420 });
        suppressLabel = true;
      } else if (n.includes('욕조')) {
        // 3D Bathtub: white ceramic shell + inner pale-blue basin + chrome faucet
        const tubH = hCm || 52;
        drawSubBox(it, 0, 0, zB, zB + tubH, w, d, '#F8FAFC', { shadow: true, stroke: 'rgba(148,163,184,0.45)' });
        drawSubBox(it, 0, 0, zB + tubH - 4, zB + tubH + 0.5, w - 14, d - 14, '#DBEAFE', { stroke: 'rgba(148,163,184,0.4)' });
        // Faucet & drain on right side
        drawSubBox(it, w / 2 - 7, 0, zB + tubH, zB + tubH + 10, 5, 12, '#94A3B8');
        drawSubBox(it, w / 2 - 13, 0, zB + tubH + 6, zB + tubH + 9, 10, 4, '#CBD5E1');
        labelZ = zB + tubH + 6;
      } else if (n.includes('변기')) {
        // 3D Toilet: ceramic back tank + pedestal + oval seat/bowl
        const tankH = Math.min(78, hCm || 78);
        const seatH = 41;
        drawSubBox(it, 0, -d / 2 + 10, zB, zB + tankH, w * 0.92, 20, '#F8FAFC', { shadow: true, stroke: 'rgba(148,163,184,0.45)' });
        drawSubBox(it, 0, -d / 2 + 10, zB + tankH, zB + tankH + 2, 10, 6, '#CBD5E1'); // flush button
        drawCylinder(it, 0, d * 0.12, zB, zB + seatH, w * 0.44, d * 0.34, '#F1F5F9', 16);
        drawCylinder(it, 0, d * 0.14, zB + seatH, zB + seatH + 3, w * 0.45, d * 0.35, '#FFFFFF', 16);
        drawCylinder(it, 0, d * 0.14, zB + seatH + 2.5, zB + seatH + 3.2, w * 0.28, d * 0.22, '#E2E8F0', 14);
        labelZ = zB + tankH + 4;
      } else if (n.includes('세면대')) {
        // 3D Bathroom Sink: ceramic pedestal + basin counter + recessed bowl + chrome faucet
        const sinkH = hCm || 82;
        drawSubBox(it, 0, -d * 0.1, zB, zB + sinkH - 12, w * 0.36, d * 0.42, '#E2E8F0'); // pedestal
        drawSubBox(it, 0, 0, zB + sinkH - 12, zB + sinkH, w, d, '#F8FAFC', { shadow: true, stroke: 'rgba(148,163,184,0.45)' });
        drawCylinder(it, 0, d * 0.08, zB + sinkH - 2, zB + sinkH + 0.5, w * 0.34, d * 0.28, '#E0F2FE', 14); // inner basin
        drawSubBox(it, 0, -d / 2 + 6, zB + sinkH, zB + sinkH + 12, 5, 5, '#94A3B8'); // faucet
        drawSubBox(it, 0, -d / 2 + 11, zB + sinkH + 9, zB + sinkH + 12, 4, 10, '#CBD5E1'); // spout
        labelZ = zB + sinkH + 8;
      } else if (it.folded) {
        drawSubBox(it, 0, 0, zB, zB + hCm, w, d, cat.color, { shadow: true });
      } else if (n.includes('침대')) {
        // Bed: wood frame + white mattress + exact separating-axis order for headboard vs pillows & blanket!
        const longX = w >= d;
        drawSubBox(it, 0, 0, zB, zB + 26, w, d, '#8B5E3C', { shadow: true });
        drawSubBox(it, 0, 0, zB + 26, zB + 48, w - 8, d - 8, '#F8FAFC');
        const headboard = longX
          ? { lx: -w / 2 + 6, ly: 0, z0: zB + 26, z1: zB + 98, sw: 12, sd: d, col: '#6D4C3D' }
          : { lx: 0, ly: -d / 2 + 6, z0: zB + 26, z1: zB + 98, sw: w, sd: 12, col: '#6D4C3D' };
        const pillows = longX ? [
          { lx: -w / 2 + 34, ly: -d / 4, z0: zB + 48, z1: zB + 58, sw: 32, sd: d * 0.36, col: '#E2E8F0' },
          { lx: -w / 2 + 34, ly:  d / 4, z0: zB + 48, z1: zB + 58, sw: 32, sd: d * 0.36, col: '#E2E8F0' },
        ] : [
          { lx: -w / 4, ly: -d / 2 + 34, z0: zB + 48, z1: zB + 58, sw: w * 0.36, sd: 32, col: '#E2E8F0' },
          { lx:  w / 4, ly: -d / 2 + 34, z0: zB + 48, z1: zB + 58, sw: w * 0.36, sd: 32, col: '#E2E8F0' },
        ];
        pillows.sort((a, b) => projLocal(it, a.lx, a.ly, 0).depth - projLocal(it, b.lx, b.ly, 0).depth);
        const blanket = longX
          ? { lx: w * 0.15, ly: 0, z0: zB + 48, z1: zB + 53, sw: w * 0.60, sd: d - 6, col: '#CBD5E1' }
          : { lx: 0, ly: d * 0.15, z0: zB + 48, z1: zB + 53, sw: w - 6, sd: d * 0.60, col: '#CBD5E1' };

        const headboardInFront = longX
          ? projLocal(it, -1, 0, 0).depth > projLocal(it, 1, 0, 0).depth
          : projLocal(it, 0, -1, 0).depth > projLocal(it, 0, 1, 0).depth;
        const ordered = headboardInFront
          ? [blanket, ...pillows, headboard]
          : [headboard, ...pillows, blanket];
        ordered.forEach(p => drawSubBox(it, p.lx, p.ly, p.z0, p.z1, p.sw, p.sd, p.col));
        labelZ = zB + 62;
      } else if (n.includes('리클라이너')) {
        // 3D Zero-Gravity Folding Black Mesh Recliner Chair (black steel frame + reclined mesh + headrest pillow + footrest + armrests!)
        const longX = w >= d;
        const cW = longX ? d : w; // chair width (~67cm)
        const cL = longX ? w : d; // chair length (~152cm)
        function rPart(u, v, z0, z1, ku, kv, col, opts = {}) {
          const lx = longX ? v : u, ly = longX ? u : v;
          const sw = longX ? kv : ku, sd = longX ? ku : kv;
          return { lx, ly, z0, z1, sw, sd, col, opts };
        }
        // 1) Black steel folding frame legs on floor
        const legParts = [
          rPart(-cW / 2 + 3, -cL * 0.22, zB, zB + 50, 3.5, 4, '#111827'),
          rPart( cW / 2 - 3, -cL * 0.22, zB, zB + 50, 3.5, 4, '#111827'),
          rPart(-cW / 2 + 3,  cL * 0.18, zB, zB + 48, 3.5, 4, '#111827'),
          rPart( cW / 2 - 3,  cL * 0.18, zB, zB + 48, 3.5, 4, '#111827'),
          rPart(-cW / 2 + 3,  0,         zB, zB + 3.5, 3.5, cL * 0.68, '#111827', { shadow: true }),
          rPart( cW / 2 - 3,  0,         zB, zB + 3.5, 3.5, cL * 0.68, '#111827'),
        ];
        legParts.sort((a, b) => projLocal(it, a.lx, a.ly, 0).depth - projLocal(it, b.lx, b.ly, 0).depth)
          .forEach(p => drawSubBox(it, p.lx, p.ly, p.z0, p.z1, p.sw, p.sd, p.col, p.opts));

        // 2) Reclined lounger sections (footrest, seat, mid-back, upper-back + headrest pillow) + armrests
        const foot  = rPart(0,  cL * 0.34, zB + 22, zB + 33, cW - 8, cL * 0.28, '#374151');
        const seat  = rPart(0,  cL * 0.04, zB + 34, zB + 40, cW - 8, cL * 0.34, '#2D333B');
        const back1 = rPart(0, -cL * 0.20, zB + 40, zB + 62, cW - 8, cL * 0.22, '#374151');
        const back2 = rPart(0, -cL * 0.38, zB + 60, zB + 86, cW - 8, cL * 0.20, '#2D333B');
        const head  = rPart(0, -cL * 0.34, zB + 74, zB + 84, cW * 0.68, 12, '#0F172A');
        const arms  = [
          rPart(-cW / 2 + 3.5, -cL * 0.02, zB + 50, zB + 55, 6, cL * 0.44, '#111827'),
          rPart( cW / 2 - 3.5, -cL * 0.02, zB + 50, zB + 55, 6, cL * 0.44, '#111827'),
        ].sort((a, b) => projLocal(it, a.lx, a.ly, 0).depth - projLocal(it, b.lx, b.ly, 0).depth);

        const headInFront = longX
          ? projLocal(it, -1, 0, 0).depth > projLocal(it, 1, 0, 0).depth
          : projLocal(it, 0, -1, 0).depth > projLocal(it, 0, 1, 0).depth;
        const bodyOrder = headInFront
          ? [foot, seat, ...arms, back1, head, back2]
          : [back2, head, back1, seat, ...arms, foot];
        bodyOrder.forEach(p => drawSubBox(it, p.lx, p.ly, p.z0, p.z1, p.sw, p.sd, p.col));
        labelZ = zB + 90;
      } else if (n.includes('소파')) {
        // Sofa: seat + depth-sorted backrest & 2 armrests (using clean hex colors so shadeHex works in both Orbit & VR!)
        const sofaCol = '#5F9EA0';
        const backCol = '#548E90';
        const armCol  = '#4C8284';
        const seatH = 42, backH = 82, armH = 60;
        drawSubBox(it, 0, 0, zB, zB + seatH, w, d, sofaCol, { shadow: true });
        const sofaParts = (w >= d) ? [
          { lx: 0,           ly: -d / 2 + 12, z0: zB + seatH, z1: zB + backH, sw: w,  sd: 24,     col: backCol },
          { lx: -w / 2 + 10, ly: 4,           z0: zB + seatH, z1: zB + armH,  sw: 20, sd: d - 10, col: armCol },
          { lx:  w / 2 - 10, ly: 4,           z0: zB + seatH, z1: zB + armH,  sw: 20, sd: d - 10, col: armCol },
        ] : [
          { lx: -w / 2 + 12, ly: 0,           z0: zB + seatH, z1: zB + backH, sw: 24,     sd: d,  col: backCol },
          { lx: 4,           ly: -d / 2 + 10, z0: zB + seatH, z1: zB + armH,  sw: w - 10, sd: 20, col: armCol },
          { lx: 4,           ly:  d / 2 - 10, z0: zB + seatH, z1: zB + armH,  sw: w - 10, sd: 20, col: armCol },
        ];
        sofaParts
          .sort((a, b) => projLocal(it, a.lx, a.ly, 0).depth - projLocal(it, b.lx, b.ly, 0).depth)
          .forEach(p => drawSubBox(it, p.lx, p.ly, p.z0, p.z1, p.sw, p.sd, p.col));
        labelZ = zB + backH + 4;
      } else if (n.includes('세탁기') || n.includes('건조기')) {
        // Washer / Dryer: sleek body + flush front control panel & circular drum door on chosen frontSide!
        const fSide = getFrontSide(it);
        const fSpan = (fSide === '+x' || fSide === '-x') ? d : w;
        const bodyCol = n.includes('건조기') ? '#64748B' : '#E2E8F0';
        drawSubBox(it, 0, 0, zB, zB + hCm, w, d, bodyCol, { shadow: true });
        drawFaceRect(it, fSide, -fSpan * 0.46, fSpan * 0.46, zB + hCm - 13, zB + hCm - 2, '#334155', '#1E293B');
        drawFaceCircle(it, fSide, 0, zB + hCm * 0.44, fSpan * 0.30, hCm * 0.26, '#1E293B', '#94A3B8', 1.6);
        drawFaceCircle(it, fSide, 0, zB + hCm * 0.44, fSpan * 0.20, hCm * 0.17, '#0F172A', '#475569', 0.8);
        labelZ = zB + hCm + 4;
      } else if (n.includes('냉장고')) {
        // Fridge: tall brushed silver-gray body + flush door seams on chosen frontSide
        const fSide = getFrontSide(it);
        const fSpan = (fSide === '+x' || fSide === '-x') ? d : w;
        drawSubBox(it, 0, 0, zB, zB + hCm, w, d, '#94A3B8', { shadow: true });
        drawFaceRect(it, fSide, -1.2, 1.2, zB + 4, zB + hCm - 4, '#334155');
        drawFaceRect(it, fSide, -fSpan * 0.48, fSpan * 0.48, zB + hCm * 0.45, zB + hCm * 0.47, '#475569');
        labelZ = zB + hCm + 4;
      } else if (n.includes('아일랜드')) {
        // Modern Waterfall Kitchen Island Dining Table (white/ivory matte cabinet + waterfall end panels + thick quartz countertop!)
        const topH = Math.max(76, Math.min(95, hCm || 85));
        const slabThick = 5;
        const longX = w >= d;
        const panelT = 5;
        const parts = [];
        if (longX) {
          const endX = w / 2 - panelT / 2;
          parts.push({ kind: 'end', cx: -endX, cy: 0, pw: panelT, pd: d, depth: projLocal(it, -endX, 0, topH * 0.4).depth });
          parts.push({ kind: 'end', cx:  endX, cy: 0, pw: panelT, pd: d, depth: projLocal(it,  endX, 0, topH * 0.4).depth });
          parts.push({ kind: 'cab', cx: 0, cy: 0, pw: Math.max(10, w - panelT * 2), pd: d * 0.56, depth: projLocal(it, 0, 0, topH * 0.4).depth });
        } else {
          const endY = d / 2 - panelT / 2;
          parts.push({ kind: 'end', cx: 0, cy: -endY, pw: w, pd: panelT, depth: projLocal(it, 0, -endY, topH * 0.4).depth });
          parts.push({ kind: 'end', cx: 0, cy:  endY, pw: w, pd: panelT, depth: projLocal(it, 0,  endY, topH * 0.4).depth });
          parts.push({ kind: 'cab', cx: 0, cy: 0, pw: w * 0.56, pd: Math.max(10, d - panelT * 2), depth: projLocal(it, 0, 0, topH * 0.4).depth });
        }
        parts.sort((a, b) => a.depth - b.depth).forEach(pt => {
          if (pt.kind === 'end') {
            drawSubBox(it, pt.cx, pt.cy, zB, zB + topH - slabThick, pt.pw, pt.pd, '#F5F4EF', {
              shadow: true,
              stroke: 'rgba(148, 163, 184, 0.45)',
            });
          } else {
            drawSubBox(it, pt.cx, pt.cy, zB, zB + 7, pt.pw * 0.96, pt.pd * 0.9, '#CBD5E1');
            drawSubBox(it, pt.cx, pt.cy, zB + 7, zB + topH - slabThick, pt.pw, pt.pd, '#F0EEE8', {
              shadow: true,
              stroke: 'rgba(148, 163, 184, 0.35)',
            });
          }
        });
        // Glossy light-quartz countertop slab on top
        drawSubBox(it, 0, 0, zB + topH - slabThick, zB + topH, w, d, '#FAFBFD', {
          shadow: false,
          stroke: 'rgba(148, 163, 184, 0.55)',
          topStroke: 'rgba(148, 163, 184, 0.65)',
        });
        labelZ = zB + topH + 4;
      } else if (n.includes('책상') || n.includes('식탁') || n.includes('코타츠') || n.includes('탁자') || n.includes('탁상') || n.includes('화장대')) {
        // Table / Desk / Kotatsu: depth-sorted 4 legs + tabletop (+ monitor on computer desk!)
        const topH = hCm;
        const thick = 6;
        const woodCol = n.includes('코타츠') ? '#D97706' : '#C89B6E';
        if (it.shape === 'circle') {
          drawCylinder(it, 0, 0, zB, zB + topH - thick, 8, 8, '#475569', 10);
          drawCylinder(it, 0, 0, zB + topH - thick, zB + topH, w / 2, d / 2, woodCol, 18);
        } else {
          const lx = Math.max(4, w / 2 - 6), ly = Math.max(4, d / 2 - 6);
          const leg = 5;
          [[-lx, -ly], [lx, -ly], [lx, ly], [-lx, ly]]
            .sort((a, b) => projLocal(it, a[0], a[1], 0).depth - projLocal(it, b[0], b[1], 0).depth)
            .forEach(([x0, y0]) => drawSubBox(it, x0, y0, zB, zB + topH - thick, leg, leg, '#475569'));
          drawSubBox(it, 0, 0, zB + topH - thick, zB + topH, w, d, woodCol, { shadow: false });
          if (n.includes('컴퓨터 책상')) {
            drawSubBox(it, 0, -d * 0.25, zB + topH, zB + topH + 38, Math.min(60, w * 0.45), 5, '#1E293B');
            labelZ = zB + topH + 40;
          }
        }
      } else if (n.includes('의자')) {
        // Chair / Office Swivel Chair: depth-sorted legs/base, seat, armrests & backrest respecting frontSide!
        const seatH = 44;
        const fSide = getFrontSide(it);
        const isOffice = n.includes('컴퓨터');
        const backH = Math.min(isOffice ? 92 : 78, hCm || (isOffice ? 92 : 78));
        if (isOffice) {
          // Swivel base + gas lift cylinder
          drawCylinder(it, 0, 0, zB, zB + 5, Math.min(w, d) * 0.36, Math.min(w, d) * 0.36, '#1E293B', 10);
          drawCylinder(it, 0, 0, zB + 5, zB + seatH, 4, 4, '#475569', 8);
        } else {
          const leg = 4, lx = Math.max(4, w / 2 - 5), ly = Math.max(4, d / 2 - 5);
          [[-lx, -ly], [lx, -ly], [lx, ly], [-lx, ly]]
            .sort((a, b) => projLocal(it, a[0], a[1], 0).depth - projLocal(it, b[0], b[1], 0).depth)
            .forEach(([x0, y0]) => drawSubBox(it, x0, y0, zB, zB + seatH, leg, leg, '#334155'));
        }
        // Seat first (below z = seatH+5), then backrest & armrests ordered by exact separating-axis!
        const sw = w * 0.88, sd = d * 0.88;
        drawSubBox(it, 0, 0, zB + seatH, zB + seatH + 5, sw, sd, '#475569');
        let backPart, armParts = [], backrestInFront = false;
        if (fSide === '+y') {
          backPart = { lx: 0, ly: -sd / 2 + 3.5, z0: zB + seatH + 5, z1: zB + backH, pw: sw, pd: 6.5, col: '#334155' };
          if (isOffice) {
            armParts = [
              { lx: -sw / 2 + 3, ly: 4, z0: zB + seatH + 5, z1: zB + seatH + 20, pw: 5, pd: sd * 0.58, col: '#1E293B' },
              { lx:  sw / 2 - 3, ly: 4, z0: zB + seatH + 5, z1: zB + seatH + 20, pw: 5, pd: sd * 0.58, col: '#1E293B' },
            ];
          }
          backrestInFront = projLocal(it, 0, -1, 0).depth > projLocal(it, 0, 1, 0).depth;
        } else if (fSide === '-y') {
          backPart = { lx: 0, ly: sd / 2 - 3.5, z0: zB + seatH + 5, z1: zB + backH, pw: sw, pd: 6.5, col: '#334155' };
          if (isOffice) {
            armParts = [
              { lx: -sw / 2 + 3, ly: -4, z0: zB + seatH + 5, z1: zB + seatH + 20, pw: 5, pd: sd * 0.58, col: '#1E293B' },
              { lx:  sw / 2 - 3, ly: -4, z0: zB + seatH + 5, z1: zB + seatH + 20, pw: 5, pd: sd * 0.58, col: '#1E293B' },
            ];
          }
          backrestInFront = projLocal(it, 0, 1, 0).depth > projLocal(it, 0, -1, 0).depth;
        } else if (fSide === '+x') {
          backPart = { lx: -sw / 2 + 3.5, ly: 0, z0: zB + seatH + 5, z1: zB + backH, pw: 6.5, pd: sd, col: '#334155' };
          if (isOffice) {
            armParts = [
              { lx: 4, ly: -sd / 2 + 3, z0: zB + seatH + 5, z1: zB + seatH + 20, pw: sw * 0.58, pd: 5, col: '#1E293B' },
              { lx: 4, ly:  sd / 2 - 3, z0: zB + seatH + 5, z1: zB + seatH + 20, pw: sw * 0.58, pd: 5, col: '#1E293B' },
            ];
          }
          backrestInFront = projLocal(it, -1, 0, 0).depth > projLocal(it, 1, 0, 0).depth;
        } else {
          backPart = { lx: sw / 2 - 3.5, ly: 0, z0: zB + seatH + 5, z1: zB + backH, pw: 6.5, pd: sd, col: '#334155' };
          if (isOffice) {
            armParts = [
              { lx: -4, ly: -sd / 2 + 3, z0: zB + seatH + 5, z1: zB + seatH + 20, pw: sw * 0.58, pd: 5, col: '#1E293B' },
              { lx: -4, ly:  sd / 2 - 3, z0: zB + seatH + 5, z1: zB + seatH + 20, pw: sw * 0.58, pd: 5, col: '#1E293B' },
            ];
          }
          backrestInFront = projLocal(it, 1, 0, 0).depth > projLocal(it, -1, 0, 0).depth;
        }
        armParts.sort((a, b) => projLocal(it, a.lx, a.ly, 0).depth - projLocal(it, b.lx, b.ly, 0).depth);
        const upperOrder = backrestInFront ? [...armParts, backPart] : [backPart, ...armParts];
        upperOrder.forEach(p => drawSubBox(it, p.lx, p.ly, p.z0, p.z1, p.pw, p.pd, p.col));
        labelZ = zB + backH + 2;
      } else if (n.includes('피아노')) {
        // Digital Piano: stand + body + white keys
        drawSubBox(it, -w / 2 + 8, 0, zB, zB + 68, 8, d, '#1E293B');
        drawSubBox(it,  w / 2 - 8, 0, zB, zB + 68, 8, d, '#1E293B');
        drawSubBox(it, 0, 0, zB + 68, zB + 82, w, d, '#0F172A');
        drawSubBox(it, 0, d * 0.15, zB + 76, zB + 83, w - 8, d * 0.55, '#F8FAFC');
        labelZ = zB + 86;
      } else if (n.includes('티비') || n.includes('모니터')) {
        // Slim TV / Monitor on stand (automatically lifts onto table via zB!)
        drawSubBox(it, 0, 0, zB, zB + 10, Math.min(w * 0.38, 28), Math.min(d, 14), '#334155', { shadow: true });
        drawSubBox(it, 0, 0, zB + 10, zB + hCm, w, Math.min(d, 6), '#0F172A');
        labelZ = zB + hCm + 4;
      } else if (n.includes('철봉') && !n.includes('박스')) {
        // Pull-up bar: dark steel frame + 2 poles + top bar
        drawSubBox(it, -w / 2 + 5, 0, zB, zB + 6, 8, d, '#1E293B');
        drawSubBox(it,  w / 2 - 5, 0, zB, zB + 6, 8, d, '#1E293B');
        drawSubBox(it, -w / 2 + 5, -d * 0.25, zB + 6, zB + hCm, 6, 6, '#334155');
        drawSubBox(it,  w / 2 - 5, -d * 0.25, zB + 6, zB + hCm, 6, 6, '#334155');
        drawSubBox(it, 0, -d * 0.25, zB + hCm - 5, zB + hCm, w, 6, '#0F172A');
        labelZ = zB + hCm + 4;
      } else if (n.includes('철봉') && !n.includes('박스')) {
      // Top-down architectural steel pull-up bar / power tower frame (open floor shows through!)
      const railW = Math.max(4, wPx * 0.10);
      // Left & right steel floor rails
      wrap.appendChild(svgEl('rect', { x: -wPx / 2 + 1, y: -hPx / 2 + 1, width: railW, height: hPx - 2, rx: 2, fill: '#334155', stroke: strokeCol, 'stroke-width': 0.8 }));
      wrap.appendChild(svgEl('rect', { x:  wPx / 2 - railW - 1, y: -hPx / 2 + 1, width: railW, height: hPx - 2, rx: 2, fill: '#334155', stroke: strokeCol, 'stroke-width': 0.8 }));
      // Rear connecting crossbar
      wrap.appendChild(svgEl('rect', { x: -wPx / 2 + 2, y: -hPx / 2 + 2, width: wPx - 4, height: Math.max(3, hPx * 0.08), rx: 1.5, fill: '#475569' }));
      // Top horizontal pull-up bar + foam grip sleeves
      const barY = -hPx * 0.22;
      const barH = Math.max(4, hPx * 0.09);
      wrap.appendChild(svgEl('rect', { x: -wPx / 2, y: barY - barH / 2, width: wPx, height: barH, rx: 2, fill: '#0F172A' }));
      wrap.appendChild(svgEl('rect', { x: -wPx * 0.42, y: barY - barH * 0.65, width: wPx * 0.22, height: barH * 1.3, rx: 2, fill: '#64748B' }));
      wrap.appendChild(svgEl('rect', { x:  wPx * 0.20, y: barY - barH * 0.65, width: wPx * 0.22, height: barH * 1.3, rx: 2, fill: '#64748B' }));
    } else if (n.includes('기타')) {
        // 3D Guitar resting upright on a dark metal A-frame guitar stand!
        const gw = Math.min(w, 34), gd = Math.min(d, 34);
        // A-frame metal stand base & rear support
        drawSubBox(it, -gw * 0.32, 0, zB, zB + 4, 4, gd * 0.82, '#1E293B', { shadow: true });
        drawSubBox(it,  gw * 0.32, 0, zB, zB + 4, 4, gd * 0.82, '#1E293B');
        drawSubBox(it, 0, -gd * 0.32, zB + 4, zB + 56, 4, 4, '#334155');
        // Guitar wooden body: lower bout + upper bout
        drawSubBox(it, 0, 2, zB + 10, zB + 34, gw * 0.86, 11, '#B46528');
        drawSubBox(it, 0, 1, zB + 34, zB + 52, gw * 0.64, 10, '#C87D32');
        // Dark soundhole & bridge accent on front (+y) of guitar body
        drawSubBox(it, 0, 7, zB + 26, zB + 37, 9, 2, '#1E293B');
        drawSubBox(it, 0, 7, zB + 16, zB + 19, 12, 2, '#292524');
        // Slim guitar neck & headstock
        drawSubBox(it, 0, -1, zB + 52, zB + 94, 5.5, 4, '#57371A');
        drawSubBox(it, 0, -2, zB + 94, zB + 106, 9, 3.5, '#3B2310');
        labelZ = zB + 110;
      } else if (n.includes('에어컨')) {
        // Standing tower AC: crisp white tower + flush dark vent on chosen frontSide
        const fSide = getFrontSide(it);
        const fSpan = (fSide === '+x' || fSide === '-x') ? d : w;
        drawSubBox(it, 0, 0, zB, zB + hCm, w, d, '#F1F5F9', { shadow: true });
        drawFaceRect(it, fSide, -fSpan * 0.30, fSpan * 0.30, zB + hCm * 0.54, zB + hCm * 0.88, '#334155', '#1E293B');
        drawFaceCircle(it, fSide, 0, zB + hCm * 0.77, fSpan * 0.20, hCm * 0.065, '#1E293B', '#64748B', 0.9);
        drawFaceCircle(it, fSide, 0, zB + hCm * 0.63, fSpan * 0.20, hCm * 0.065, '#1E293B', '#64748B', 0.9);
        labelZ = zB + hCm + 4;
      } else if (n.includes('전신거울')) {
        // 3D Full-length Standing Mirror: sleek wood frame + reflective sky-blue mirror surface on chosen frontSide
        const fSide = getFrontSide(it);
        const fSpan = (fSide === '+x' || fSide === '-x') ? d : w;
        drawSubBox(it, 0, 0, zB, zB + hCm, w, d, '#8B5E3C', { shadow: true }); // wood frame
        drawFaceRect(it, fSide, -fSpan * 0.42, fSpan * 0.42, zB + 5, zB + hCm - 5, '#BAE6FD', '#7DD3FC');
        drawFaceRect(it, fSide, -fSpan * 0.25, -fSpan * 0.05, zB + hCm * 0.55, zB + hCm * 0.85, '#E0F2FE');
        labelZ = zB + hCm + 4;
      } else if (n.includes('스탠드')) {
        // 3D Floor Standing Lamp: round metal base + slender pole + warm glowing drum lampshade
        const rBase = Math.min(w, d) * 0.42;
        const rShade = Math.min(w, d) * 0.48;
        const shadeH = Math.min(34, hCm * 0.24);
        drawCylinder(it, 0, 0, zB, zB + 4, rBase, rBase, '#334155', 16); // weighted base
        drawCylinder(it, 0, 0, zB + 4, zB + hCm - shadeH + 4, 2.2, 2.2, '#64748B', 8); // slim metal pole
        drawCylinder(it, 0, 0, zB + hCm - shadeH, zB + hCm, rShade, rShade, '#FEF3C7', 18); // warm fabric shade
        labelZ = zB + hCm + 4;
      } else if (n.includes('공기청정기')) {
        // 3D Air Purifier: sleek white tower/cylinder + dark top fan grille + green air-quality LED
        const bodyR = Math.min(w, d) / 2;
        drawSubBox(it, 0, 0, zB, zB + hCm, w, d, '#F8FAFC', { shadow: true, stroke: 'rgba(148,163,184,0.45)' });
        drawCylinder(it, 0, 0, zB + hCm - 1, zB + hCm + 0.8, bodyR * 0.72, bodyR * 0.72, '#334155', 16); // top fan grille
        drawFaceRect(it, '+y', -w * 0.34, w * 0.34, zB + hCm * 0.22, zB + hCm * 0.68, '#E2E8F0', '#CBD5E1'); // intake panel
        drawFaceCircle(it, '+y', 0, zB + hCm * 0.84, 3.2, 3.2, '#22C55E', '#15803D', 0.8); // green LED
        labelZ = zB + hCm + 4;
      } else if (n.includes('제습기')) {
        // 3D Dehumidifier: compact white body + top vent louvers + translucent blue water tank window
        drawSubBox(it, 0, 0, zB, zB + hCm, w, d, '#F8FAFC', { shadow: true, stroke: 'rgba(148,163,184,0.45)' });
        drawSubBox(it, 0, -d * 0.12, zB + hCm - 1, zB + hCm + 1.2, w * 0.74, d * 0.36, '#334155'); // top vent louver
        drawFaceRect(it, '+y', -w * 0.36, w * 0.36, zB + hCm * 0.14, zB + hCm * 0.44, '#E0F2FE', '#94A3B8'); // water tank window
        drawFaceRect(it, '+y', -w * 0.26, w * 0.26, zB + hCm * 0.76, zB + hCm * 0.86, '#334155'); // LED display
        labelZ = zB + hCm + 4;
      } else if (n.includes('거실장') || /tv장/i.test(n)) {
        // 3D Minimalist Matte-White TV Console (slim white legs + low white cabinet + 3-section doors/drawers + tiny brass knobs!)
        const fSide = getFrontSide(it);
        const fSpan = (fSide === '+x' || fSide === '-x') ? d : w;
        const conH = Math.min(54, Math.max(40, hCm || 46));
        const legH = 11;
        const lx = Math.max(6, w / 2 - 12), ly = Math.max(5, d / 2 - 7);
        [[-lx, -ly], [lx, -ly], [lx, ly], [-lx, ly]]
          .sort((a, b) => projLocal(it, a[0], a[1], 0).depth - projLocal(it, b[0], b[1], 0).depth)
          .forEach(([px, py]) => drawSubBox(it, px, py, zB, zB + legH, 3.2, 3.2, '#E2E8F0'));
        drawSubBox(it, 0, 0, zB + legH, zB + conH, w, d, '#FAFAF8', {
          shadow: true,
          stroke: 'rgba(148, 163, 184, 0.45)',
          topStroke: 'rgba(203, 213, 225, 0.7)',
        });
        const u0 = -fSpan / 2 + 2.5, u1 = fSpan / 2 - 2.5;
        const z0 = zB + legH + 2.5, z1 = zB + conH - 2.5;
        const uL = -fSpan / 6, uR = fSpan / 6;
        const zMid = (z0 + z1) / 2;
        drawFaceRect(it, fSide, u0, u1, z0, z1, '#FFFFFF', '#94A3B8');
        drawFaceRect(it, fSide, uL - 0.6, uL + 0.6, z0, z1, '#94A3B8');
        drawFaceRect(it, fSide, uR - 0.6, uR + 0.6, z0, z1, '#94A3B8');
        drawFaceRect(it, fSide, uL, uR, zMid - 0.6, zMid + 0.6, '#94A3B8');
        drawFaceCircle(it, fSide, (u0 + uL) / 2, z1 - 5.5, 1.8, 1.8, '#C8A27A', '#926F4B', 0.5, 10);
        drawFaceCircle(it, fSide, (uR + u1) / 2, z1 - 5.5, 1.8, 1.8, '#C8A27A', '#926F4B', 0.5, 10);
        drawFaceCircle(it, fSide, 0, (zMid + z1) / 2 + 1.5, 1.8, 1.8, '#C8A27A', '#926F4B', 0.5, 10);
        drawFaceCircle(it, fSide, 0, (z0 + zMid) / 2 + 1.5, 1.8, 1.8, '#C8A27A', '#926F4B', 0.5, 10);
        labelZ = zB + conH + 4;
      } else if (n.includes('장식장')) {
        // 3D Illuminated Glass Display Cabinet (matte black/charcoal frame + warm golden LED glow + glass shelves & bottles!)
        const fSide = getFrontSide(it);
        const fSpan = (fSide === '+x' || fSide === '-x') ? d : w;
        drawSubBox(it, 0, 0, zB, zB + hCm, w, d, '#262B33', {
          shadow: true,
          stroke: 'rgba(15, 23, 42, 0.55)',
          topStroke: 'rgba(148, 163, 184, 0.35)',
        });
        // Warm golden LED-lit glass display interior on visible frontSide!
        const padU = Math.min(4, fSpan * 0.08);
        const uMin = -fSpan / 2 + padU, uMax = fSpan / 2 - padU;
        const zMin = zB + 6, zMax = zB + hCm - 5;
        drawFaceRect(it, fSide, uMin, uMax, zMin, zMax, '#5C4827', '#1E293B'); // warm lit interior
        // Left & right bright warm-white LED strip bars inside the cabinet
        const ledW = Math.max(1.8, fSpan * 0.032);
        drawFaceRect(it, fSide, uMin, uMin + ledW, zMin, zMax, '#FEF08A');
        drawFaceRect(it, fSide, uMax - ledW, uMax, zMin, zMax, '#FEF08A');
        // 4 illuminated glass shelves + stylized bottle/collectible silhouettes on each tier
        const tiers = [0.20, 0.40, 0.60, 0.80];
        const tierBots = [zMin, ...tiers.map(t => zMin + (zMax - zMin) * t)];
        tiers.forEach(t => {
          const sz = zMin + (zMax - zMin) * t;
          drawFaceRect(it, fSide, uMin, uMax, sz - 1.2, sz + 0.8, '#FDE68A');
        });
        // Tiny warm-lit bottles / display items on shelves
        const itemCount = fSpan >= 65 ? 4 : 2;
        const spanW = uMax - uMin - ledW * 2;
        tierBots.forEach((bz, ti) => {
          const bh = Math.min(22, (zMax - zMin) * 0.14);
          for (let bi = 0; bi < itemCount; bi++) {
            const cu = uMin + ledW + spanW * ((bi + 0.5) / itemCount);
            const bw = Math.max(3, Math.min(6, spanW / (itemCount * 2.4)));
            const col = (bi + ti) % 2 === 0 ? '#D97706' : '#F59E0B';
            drawFaceRect(it, fSide, cu - bw / 2, cu + bw / 2, bz + 1, bz + bh * 0.72, col);
            drawFaceRect(it, fSide, cu - bw * 0.24, cu + bw * 0.24, bz + bh * 0.72, bz + bh, '#FDE68A');
          }
        });
        // Glass door center vertical mullion + subtle reflective glass sheen
        drawFaceRect(it, fSide, -1.2, 1.2, zMin, zMax, '#111827');
        drawFaceRect(it, fSide, uMin + 2, uMax - 2, zMin, zMax, 'rgba(254, 243, 199, 0.14)', 'rgba(186, 230, 253, 0.45)');
        labelZ = zB + hCm + 4;
      } else if (n.includes('주방')) {
        // 3D Modern Korean Kitchen Sink + Lower Gray Cabinets + Open Countertop + White Upper Cabinets!
        const fSide = getFrontSide(it);
        const swap = (fSide === '+x' || fSide === '-x');
        const fSpan = swap ? d : w;
        const fDepth = swap ? w : d;
        const counterH = Math.min(86, hCm * 0.42);
        const upperZ0 = Math.max(counterH + 54, hCm * 0.66);
        const upperZ1 = Math.max(upperZ0 + 48, hCm);
        // Helper to map front-relative (u along width, v from back -fDepth/2 to front +fDepth/2) into local (lx, ly, sw, sd)
        function kBox(u, v, z0, z1, ku, kv, col, opts = {}) {
          let lx, ly, sw, sd;
          if (fSide === '+y')      { lx = u;  ly = v;  sw = ku; sd = kv; }
          else if (fSide === '-y') { lx = -u; ly = -v; sw = ku; sd = kv; }
          else if (fSide === '+x') { lx = v;  ly = -u; sw = kv; sd = ku; }
          else                     { lx = -v; ly = u;  sw = kv; sd = ku; }
          drawSubBox(it, lx, ly, z0, z1, sw, sd, col, opts);
        }
        // 1) White kickplate + dark-gray lower cabinets + silver countertop
        kBox(0, 0, zB, zB + 10, fSpan, fDepth - 3, '#F8FAFC', { shadow: true });
        kBox(0, 0, zB + 10, zB + counterH - 4, fSpan, fDepth, '#6B7280', { stroke: 'rgba(30,41,59,0.35)' });
        kBox(0, 0, zB + counterH - 4, zB + counterH, fSpan, fDepth + 1, '#E2E8F0', { stroke: 'rgba(100,116,139,0.4)' });
        // Lower cabinet vertical door seams on front face
        const nDoors = Math.max(3, Math.min(6, Math.round(fSpan / 45)));
        for (let i = 1; i < nDoors; i++) {
          const u = -fSpan / 2 + (fSpan * i) / nDoors;
          drawFaceRect(it, fSide, u - 0.7, u + 0.7, zB + 12, zB + counterH - 6, '#374151');
        }
        // 2) Check if front side is facing camera so backsplash & upper cabinet cleanly hide sink/cooktop/hood from behind!
        const fnx = fSide === '+x' ? 1 : fSide === '-x' ? -1 : 0;
        const fny = fSide === '+y' ? 1 : fSide === '-y' ? -1 : 0;
        const kFrontVisible = isFaceVisible(it, fnx, fny);
        const sinkW = Math.min(68, fSpan * 0.28);
        const sinkU = -fSpan * 0.24;
        const cookW = Math.min(58, fSpan * 0.24);
        const cookU = fSpan * 0.32;
        const upD = fDepth * 0.52;
        const upV = -fDepth / 2 + upD / 2;

        function drawKitchenCounterDetails() {
          kBox(sinkU, 2, zB + counterH, zB + counterH + 1.2, sinkW, fDepth * 0.62, '#94A3B8'); // sink basin
          kBox(sinkU, -fDepth * 0.34, zB + counterH, zB + counterH + 18, 4, 4, '#CBD5E1'); // faucet stem
          kBox(sinkU, -fDepth * 0.24, zB + counterH + 15, zB + counterH + 18, 4, 12, '#CBD5E1'); // faucet spout
          kBox(cookU, 2, zB + counterH, zB + counterH + 2.2, cookW, fDepth * 0.64, '#1E293B'); // cooktop
        }

        if (kFrontVisible) {
          kBox(0, -fDepth / 2 + 1.5, zB + counterH, zB + upperZ0, fSpan, 3, '#E5E7EB', { stroke: 'rgba(148,163,184,0.25)' });
          drawKitchenCounterDetails();
          kBox(cookU, upV, zB + upperZ0 - 4, zB + upperZ0, cookW + 6, upD + 2, '#94A3B8'); // hood lip
          kBox(0, upV, zB + upperZ0, zB + upperZ1, fSpan, upD, '#F8FAFC', { stroke: 'rgba(148,163,184,0.4)' });
        } else {
          // Viewed from behind: solid backsplash & upper cabinet cleanly occlude front sink/cooktop/hood!
          drawKitchenCounterDetails();
          kBox(0, -fDepth / 2 + 1.5, zB + counterH, zB + upperZ0, fSpan, 3, '#E5E7EB', { stroke: 'rgba(148,163,184,0.25)' });
          kBox(0, upV, zB + upperZ0, zB + upperZ1, fSpan, upD, '#F8FAFC', { stroke: 'rgba(148,163,184,0.4)' });
        }
        labelZ = zB + upperZ1 + 4;
      } else if (n.includes('협탁')) {
        // 3D Matte-Black 2-Tier Open Steel Nightstand (4 black steel legs + lower shelf + top shelf!)
        const lx = Math.max(4, w / 2 - 2.5), ly = Math.max(4, d / 2 - 2.5);
        const leg = 3.5;
        const cDepth = projLocal(it, 0, 0, 0).depth;
        const poles = [[-lx, -ly], [lx, -ly], [lx, ly], [-lx, ly]]
          .map(([px, py]) => ({ px, py, depth: projLocal(it, px, py, 0).depth }))
          .sort((a, b) => a.depth - b.depth);
        const backPoles = poles.filter(p => p.depth <= cDepth);
        const frontPoles = poles.filter(p => p.depth > cDepth);
        backPoles.forEach(p => drawSubBox(it, p.px, p.py, zB, zB + hCm, leg, leg, '#1E293B'));
        drawSubBox(it, 0, 0, zB + Math.min(14, hCm * 0.25), zB + Math.min(14, hCm * 0.25) + 3, w - 3, d - 3, '#272B33'); // lower shelf
        drawSubBox(it, 0, 0, zB + hCm - 3.5, zB + hCm, w, d, '#1E293B'); // matte black top
        frontPoles.forEach(p => drawSubBox(it, p.px, p.py, zB, zB + hCm - 3.5, leg, leg, '#1E293B'));
        labelZ = zB + hCm + 4;
      } else if (n.includes('선반') && !n.includes('굿즈')) {
        // 3D 4-Tier Open Steel Frame Shelf Rack (4 slim steel poles + 4 open shelf boards!)
        const lx = Math.max(4, w / 2 - 2.5), ly = Math.max(4, d / 2 - 2.5);
        const leg = 3.5;
        const cDepth = projLocal(it, 0, 0, 0).depth;
        const poles = [[-lx, -ly], [lx, -ly], [lx, ly], [-lx, ly]]
          .map(([px, py]) => ({ px, py, depth: projLocal(it, px, py, 0).depth }))
          .sort((a, b) => a.depth - b.depth);
        const backPoles = poles.filter(p => p.depth <= cDepth);
        const frontPoles = poles.filter(p => p.depth > cDepth);
        backPoles.forEach(p => drawSubBox(it, p.px, p.py, zB, zB + hCm, leg, leg, '#334155'));
        const tiers = [0.10, 0.39, 0.68, 0.97];
        tiers.forEach(t => {
          const tz = zB + hCm * t;
          drawSubBox(it, 0, 0, tz - 3, tz, w - 2, d - 2, '#E2E8F0', { stroke: 'rgba(71, 85, 105, 0.35)' });
        });
        frontPoles.forEach(p => drawSubBox(it, p.px, p.py, zB, zB + hCm, leg, leg, '#334155'));
        labelZ = zB + hCm + 4;
      } else if (n.includes('프린터')) {
        // 3D Compact White Printer: light-gray/white body + dark scanner bezel + front output slot + upright paper sheet!
        const fSide = getFrontSide(it);
        const fSpan = (fSide === '+x' || fSide === '-x') ? d : w;
        const ph = Math.min(26, hCm || 24);
        drawSubBox(it, 0, 0, zB, zB + ph * 0.78, w, d, '#F1F5F9', { shadow: true, stroke: 'rgba(100,116,139,0.4)' });
        drawSubBox(it, 0, 0, zB + ph * 0.78, zB + ph, w - 2, d - 2, '#E2E8F0'); // scanner lid
        drawSubBox(it, 0, -d * 0.15, zB + ph, zB + ph + 8, Math.min(20, w * 0.55), 2, '#FFFFFF'); // rear paper stack
        drawFaceRect(it, fSide, -fSpan * 0.34, fSpan * 0.34, zB + ph * 0.18, zB + ph * 0.44, '#1E293B'); // output tray slot
        drawFaceRect(it, fSide, -fSpan * 0.24, fSpan * 0.24, zB + ph * 0.24, zB + ph * 0.30, '#FFFFFF'); // printed paper edge
        labelZ = zB + ph + 10;
      } else if (n.includes('앰프')) {
        // 3D Classic Matte-Black Guitar Amp (black cabinet + speaker grille + gold control strip + top handle!)
        const fSide = getFrontSide(it);
        const fSpan = (fSide === '+x' || fSide === '-x') ? d : w;
        const ah = Math.min(42, hCm || 36);
        drawSubBox(it, 0, 0, zB, zB + ah, w, d, '#1F242B', { shadow: true, stroke: 'rgba(15,23,42,0.6)' });
        drawSubBox(it, 0, 0, zB + ah, zB + ah + 3, Math.min(14, w * 0.45), 3.5, '#334155'); // top carry handle
        drawFaceRect(it, fSide, -fSpan * 0.42, fSpan * 0.42, zB + 4, zB + ah * 0.74, '#374151', '#D4AF37'); // speaker grille + gold trim
        drawFaceRect(it, fSide, -fSpan * 0.42, fSpan * 0.42, zB + ah * 0.78, zB + ah - 3, '#D4AF37', '#92400E'); // gold control panel
        labelZ = zB + ah + 6;
      } else if (n.includes('분리수거')) {
        // 3D 3-Compartment Wheeled Recycling Bin (cream body + 4 black wheels + Brown/Yellow/White lids!)
        const longX = w >= d;
        const binH = Math.max(46, Math.min(65, hCm || 54));
        const lx = Math.max(4, w / 2 - 6), ly = Math.max(4, d / 2 - 5);
        [[-lx, -ly], [lx, -ly], [lx, ly], [-lx, ly]]
          .sort((a, b) => projLocal(it, a[0], a[1], 0).depth - projLocal(it, b[0], b[1], 0).depth)
          .forEach(([wx, wy]) => drawCylinder(it, wx, wy, zB, zB + 5, 3, 3, '#1E293B', 8));
        drawSubBox(it, 0, 0, zB + 5, zB + 11, w, d, '#ECE8DE', { shadow: true });
        const lidCols = ['#6D4C3D', '#EAB308', '#FAFAF7'];
        const binParts = lidCols.map((lCol, i) => {
          const frac = (i - 1) / 3;
          const bx = longX ? frac * w : 0;
          const by = longX ? 0 : frac * d;
          const bw = longX ? w / 3 - 2 : w - 2;
          const bd = longX ? d - 2 : d / 3 - 2;
          return { bx, by, bw, bd, lCol, depth: projLocal(it, bx, by, 0).depth };
        }).sort((a, b) => a.depth - b.depth);
        binParts.forEach(bp => {
          drawSubBox(it, bp.bx, bp.by, zB + 11, zB + binH - 4, bp.bw, bp.bd, '#F5F3EC', { stroke: 'rgba(148,163,184,0.35)' });
          drawSubBox(it, bp.bx, bp.by, zB + binH - 4, zB + binH, bp.bw + 1, bp.bd + 1, bp.lCol, { stroke: 'rgba(71,85,105,0.35)' });
        });
        labelZ = zB + binH + 4;
      } else if (n.includes('빨래') || n.includes('바구니')) {
        // 3D Woven Laundry Hamper (supports circular & rectangular!)
        const bh = Math.max(38, Math.min(72, hCm || 55));
        if (it.shape === 'circle') {
          const rx = w / 2, ry = d / 2;
          drawCylinder(it, 0, 0, zB, zB + bh - 4, rx * 0.94, ry * 0.94, '#F5F3EE', 16);
          [0.26, 0.52, 0.76].forEach(frac => {
            const rz = zB + bh * frac;
            drawCylinder(it, 0, 0, rz, rz + 2.2, rx * 0.97, ry * 0.97, '#E2DDD3', 16);
          });
          drawCylinder(it, 0, 0, zB + bh - 4, zB + bh, rx, ry, '#D6D3CD', 16);
          drawCylinder(it, -rx * 0.22, -ry * 0.12, zB + bh - 2, zB + bh + 4, rx * 0.44, ry * 0.44, '#BFDBFE', 12);
          drawCylinder(it,  rx * 0.22,  ry * 0.14, zB + bh - 2, zB + bh + 3, rx * 0.38, ry * 0.38, '#FED7AA', 12);
        } else {
          drawSubBox(it, 0, 0, zB, zB + bh - 4, w * 0.94, d * 0.94, '#F5F3EE', { shadow: true, stroke: 'rgba(148,163,184,0.45)' });
          [0.24, 0.48, 0.72].forEach(frac => {
            const rz = zB + bh * frac;
            drawSubBox(it, 0, 0, rz, rz + 2.2, w * 0.96, d * 0.96, '#E2DDD3', { stroke: 'rgba(148,163,184,0.35)' });
          });
          drawSubBox(it, 0, 0, zB + bh - 4, zB + bh, w, d, '#D6D3CD', { stroke: 'rgba(100,116,139,0.5)' });
          drawSubBox(it, -w * 0.14, -d * 0.08, zB + bh - 2, zB + bh + 4, w * 0.46, d * 0.52, '#BFDBFE', { stroke: 'rgba(96,165,250,0.4)' });
          drawSubBox(it,  w * 0.15,  d * 0.08, zB + bh - 2, zB + bh + 3, w * 0.42, d * 0.46, '#FED7AA', { stroke: 'rgba(251,146,60,0.4)' });
        }
        labelZ = zB + bh + 7;
      } else if (n.includes('무드등')) {
        // 3D Warm Glowing Mood Lamp (rectangular box lantern by default, or circular if shape === 'circle')
        const lh = Math.max(18, Math.min(60, hCm || 40));
        if (it.shape === 'circle') {
          const rx = Math.max(6, w / 2), ry = Math.max(6, d / 2);
          drawCylinder(it, 0, 0, zB + 0.3, zB + 1.0, rx * 1.35, ry * 1.35, '#FEF08A', 16);
          drawCylinder(it, 0, 0, zB, zB + lh * 0.24, rx * 0.85, ry * 0.85, '#C89D6C', 14);
          drawCylinder(it, 0, 0, zB + lh * 0.24, zB + lh * 0.86, rx, ry, '#FEF3C7', 16);
          drawCylinder(it, 0, 0, zB + lh * 0.86, zB + lh, rx * 0.72, ry * 0.72, '#FFFBEB', 14);
        } else {
          // Soft warm ambient halo on surface
          drawSubBox(it, 0, 0, zB + 0.2, zB + 0.9, w + 8, d + 8, '#FEF08A', { stroke: 'rgba(245,158,11,0.18)' });
          // Warm wood rectangular base frame
          drawSubBox(it, 0, 0, zB, zB + Math.max(3, lh * 0.13), w, d, '#B88B58', { shadow: true, stroke: 'rgba(120,83,42,0.45)' });
          // Glowing frosted acrylic rectangular light box
          drawSubBox(it, 0, 0, zB + Math.max(3, lh * 0.13), zB + lh - Math.max(2.5, lh * 0.08), w * 0.96, d * 0.96, '#FEF3C7', {
            shadow: false,
            stroke: 'rgba(217,119,6,0.38)',
            topStroke: 'rgba(245,158,11,0.45)',
          });
          // Slim warm wood top rim + glowing cream top panel
          drawSubBox(it, 0, 0, zB + lh - Math.max(2.5, lh * 0.08), zB + lh, w, d, '#D4A373', { stroke: 'rgba(120,83,42,0.4)' });
          drawSubBox(it, 0, 0, zB + lh - 0.5, zB + lh + 0.3, w * 0.84, d * 0.8, '#FFFBEB', { stroke: 'rgba(245,158,11,0.3)' });
        }
        labelZ = zB + lh + 5;
      } else if (n.includes('로봇') || it.shape === 'circle') {
        drawCylinder(it, 0, 0, zB, zB + hCm, w / 2, d / 2, n.includes('로봇') ? '#334155' : cat.color, 16);
      } else {
        // Cabinets (옷장, 서랍장, 장식장, 창고, 주방 수납장, 신발장, 책장, 선반 등) -> Clean White Tone in 3D!
        const isStorageUnit = it.category === 'storage' || /옷장|서랍장|장식장|주방|창고|신발장|책장|선반|수납/.test(n);
        const bodyCol = isStorageUnit
          ? (n.includes('창고') ? '#E9ECEF' : (n.includes('선반') ? '#F1F5F9' : '#F6F6F2'))
          : cat.color;
        drawSubBox(it, 0, 0, zB, zB + hCm, w, d, bodyCol, {
          shadow: true,
          stroke: isStorageUnit ? 'rgba(100, 116, 139, 0.35)' : undefined,
          topStroke: isStorageUnit ? 'rgba(148, 163, 184, 0.5)' : undefined,
        });
        const fSide = getFrontSide(it);
        const fSpan = (fSide === '+x' || fSide === '-x') ? d : w;
        if (n.includes('서랍장')) {
          // Subtle horizontal drawer seams on white chest (chosen frontSide!)
          drawFaceRect(it, fSide, -fSpan * 0.45, fSpan * 0.45, zB + hCm * 0.33, zB + hCm * 0.35, '#CBD5E1');
          drawFaceRect(it, fSide, -fSpan * 0.45, fSpan * 0.45, zB + hCm * 0.66, zB + hCm * 0.68, '#CBD5E1');
        } else if (n.includes('옷장') || n.includes('주방') || n.includes('장식장') || n.includes('신발장') || n.includes('창고') || n.includes('책장')) {
          // Subtle vertical cabinet door seams on chosen frontSide!
          drawFaceRect(it, fSide, -0.9, 0.9, zB + 4, zB + hCm - 4, '#CBD5E1');
          if (fSpan >= 160) {
            drawFaceRect(it, fSide, -fSpan * 0.25 - 0.8, -fSpan * 0.25 + 0.8, zB + 4, zB + hCm - 4, '#CBD5E1');
            drawFaceRect(it, fSide,  fSpan * 0.25 - 0.8,  fSpan * 0.25 + 0.8, zB + 4, zB + hCm - 4, '#CBD5E1');
          }
        }
      }

      // Crisp label floating on top center
      if (view3d.showLabels && !suppressLabel) {
        if (isFP) {
          fpLabels.push({ name: it.name, x: it.x, y: it.y, z: Math.min(labelZ, 200) });
        } else {
          const tc = proj(it.x, it.y, labelZ);
          const approxPx = Math.min(w, d) * baseScale;
          if (approxPx > 12) {
            ctx.font = `700 ${Math.max(8.5, Math.min(11.5, approxPx * 0.28))}px Pretendard, sans-serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.lineJoin = 'round';
            ctx.lineWidth = 2.6;
            ctx.strokeStyle = 'rgba(15, 23, 42, 0.78)';
            ctx.strokeText(it.name, tc.x, tc.y);
            ctx.fillStyle = '#ffffff';
            ctx.fillText(it.name, tc.x, tc.y);
          }
        }
      }
    });

    // 5. Flush First-Person perspective faces (far-to-near), labels & Naver-style interactive minimap!
    if (isFP) {
      fpFaces.sort((a, b) => b.sortKey - a.sortKey);
      for (let i = 0; i < fpFaces.length; i++) {
        const f = fpFaces[i];
        const clipped = clipPolyNear(f.camPts);
        if (clipped.length < 3) continue;
        ctx.beginPath();
        for (let j = 0; j < clipped.length; j++) {
          const c = clipped[j];
          const sx = W / 2 + (c.x / c.z) * fpFocal;
          const sy = H / 2 - (c.y / c.z) * fpFocal;
          if (j === 0) ctx.moveTo(sx, sy);
          else ctx.lineTo(sx, sy);
        }
        ctx.closePath();
        if (f.fill) { ctx.fillStyle = f.fill; ctx.fill(); }
        if (f.stroke) { ctx.strokeStyle = f.stroke; ctx.lineWidth = f.lineWidth || 0.7; ctx.stroke(); }
      }

      // First-person floating labels (hide any label occluded behind a wall or taller cabinet via 2D line-of-sight raycast!)
      function segHitsAABB(x0, y0, x1, y1, box) {
        const dx = x1 - x0, dy = y1 - y0;
        let tmin = 0, tmax = 1;
        if (Math.abs(dx) < 1e-6) {
          if (x0 < box.minX || x0 > box.maxX) return false;
        } else {
          let tx1 = (box.minX - x0) / dx, tx2 = (box.maxX - x0) / dx;
          if (tx1 > tx2) { const tmp = tx1; tx1 = tx2; tx2 = tmp; }
          tmin = Math.max(tmin, tx1); tmax = Math.min(tmax, tx2);
          if (tmin > tmax) return false;
        }
        if (Math.abs(dy) < 1e-6) {
          if (y0 < box.minY || y0 > box.maxY) return false;
        } else {
          let ty1 = (box.minY - y0) / dy, ty2 = (box.maxY - y0) / dy;
          if (ty1 > ty2) { const tmp = ty1; ty1 = ty2; ty2 = tmp; }
          tmin = Math.max(tmin, ty1); tmax = Math.min(tmax, ty2);
          if (tmin > tmax) return false;
        }
        return tmax > 0.04 && tmin < 0.96;
      }

      fpLabels.forEach(lb => {
        const c = toFPCam(lb.x, lb.y, lb.z);
        if (c.z < 28 || c.z > 420) return;
        // Raycast against user-placed walls so items behind a wall never show floating labels!
        let occluded = false;
        for (let wi = 0; wi < userWallBoxes.length; wi++) {
          if (segHitsAABB(fpCam.x, fpCam.y, lb.x, lb.y, userWallBoxes[wi])) {
            occluded = true;
            break;
          }
        }
        if (occluded) return;
        // Also hide labels of items completely behind a tall solid cabinet/wardrobe/fridge
        for (let mi = 0; mi < itemMeta.length; mi++) {
          const m = itemMeta[mi];
          if (m.it.name === lb.name && Math.hypot(m.it.x - lb.x, m.it.y - lb.y) < 1) continue;
          if ((m.baseZ + m.hCm) < Math.max(lb.z + 15, 110)) continue;
          if (m.it.name && (/철봉|선반|협탁|스탠드/.test(m.it.name))) continue;
          if (segHitsAABB(fpCam.x, fpCam.y, lb.x, lb.y, m.aabb)) {
            occluded = true;
            break;
          }
        }
        if (occluded) return;
        const sx = W / 2 + (c.x / c.z) * fpFocal;
        const sy = H / 2 - (c.y / c.z) * fpFocal;
        if (sx < 10 || sx > W - 10 || sy < 10 || sy > H - 10) return;
        const fs = Math.max(9.5, Math.min(13, 1800 / c.z));
        ctx.font = `700 ${fs}px Pretendard, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineJoin = 'round';
        ctx.lineWidth = 2.8;
        ctx.strokeStyle = 'rgba(15, 23, 42, 0.8)';
        ctx.strokeText(lb.name, sx, sy);
        ctx.fillStyle = '#ffffff';
        ctx.fillText(lb.name, sx, sy);
      });

      // Naver Real Estate style Interactive Minimap (bottom-right)
      const mmPad = 14;
      const mmMaxW = 190, mmMaxH = 150;
      const aspect = planWcm / Math.max(1, planHcm);
      let mmW = mmMaxW, mmH = mmMaxW / aspect;
      if (mmH > mmMaxH) { mmH = mmMaxH; mmW = mmMaxH * aspect; }
      const mmX = W - mmW - mmPad - 8;
      const mmY = H - mmH - mmPad - 20;
      view3d.fp.minimapRect = { x: mmX, y: mmY, w: mmW, h: mmH, planWcm, planHcm };

      ctx.save();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
      ctx.strokeStyle = '#94A3B8';
      ctx.lineWidth = 1.5;
      ctx.shadowColor = 'rgba(15, 23, 42, 0.22)';
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.roundRect(mmX - 6, mmY - 6, mmW + 12, mmH + 26, 8);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.stroke();

      if (view3d.floorImg) {
        ctx.save();
        ctx.translate(mmX + (plan.flipX ? mmW : 0), mmY + (plan.flipY ? mmH : 0));
        ctx.scale(plan.flipX ? -1 : 1, plan.flipY ? -1 : 1);
        ctx.drawImage(view3d.floorImg, 0, 0, mmW, mmH);
        ctx.restore();
      }
      // Draw camera position & 72-degree FOV cone on minimap
      const px = mmX + (fpCam.x / planWcm) * mmW;
      const py = mmY + (fpCam.y / planHcm) * mmH;
      const coneLen = 28;
      const dirAngle = fpYawR - Math.PI / 2; // yaw=0 -> north (-Y)
      ctx.fillStyle = 'rgba(37, 99, 235, 0.28)';
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.arc(px, py, coneLen, dirAngle - 0.62, dirAngle + 0.62);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#2563EB';
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(px, py, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.font = '600 10.5px Pretendard, sans-serif';
      ctx.fillStyle = '#334155';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('📍 클릭하여 방 이동 · WASD 걷기', mmX + mmW / 2, mmY + mmH + 10);
      ctx.restore();
    } else {
      view3d.fp.minimapRect = null;
    }
  }

  function set3DMode(mode) {
    view3d.mode = mode;
    const btnO = document.getElementById('m3d-mode-orbit');
    const btnF = document.getElementById('m3d-mode-fp');
    const hint = document.getElementById('m3d-hint');
    if (btnO) btnO.classList.toggle('btn-primary', mode === 'orbit');
    if (btnF) btnF.classList.toggle('btn-primary', mode === 'fp');
    if (hint) {
      hint.textContent = mode === 'fp'
        ? '드래그: 360° 둘러보기 · W/A/S/D 또는 방향키: 걷기 · 휠: 전진/후진 · 우측 하단 미니맵 클릭: 방 이동'
        : '높이(H)가 미입력된 가구는 표준 높이로 자동 표현됩니다';
    }
    render3D();
  }

  document.getElementById('m3d-mode-orbit').onclick = () => set3DMode('orbit');
  document.getElementById('m3d-mode-fp').onclick = () => set3DMode('fp');

  canvas3d.addEventListener('mousedown', (e) => {
    const rect = canvas3d.getBoundingClientRect();
    const cx = e.clientX - rect.left;
    const cy = e.clientY - rect.top;
    // Click on bottom-right minimap in First-Person mode -> teleport to that room!
    if (view3d.mode === 'fp' && view3d.fp.minimapRect) {
      const mm = view3d.fp.minimapRect;
      if (cx >= mm.x && cx <= mm.x + mm.w && cy >= mm.y && cy <= mm.y + mm.h) {
        view3d.fp.x = ((cx - mm.x) / mm.w) * mm.planWcm;
        view3d.fp.y = ((cy - mm.y) / mm.h) * mm.planHcm;
        render3D();
        return;
      }
    }
    const centerY = rect.top + rect.height / 2 + 25 + view3d.panY;
    const yawSign = e.clientY >= centerY ? -1 : 1;
    view3d.drag = {
      btn: e.button,
      x: e.clientX,
      y: e.clientY,
      yaw: view3d.mode === 'fp' ? view3d.fp.yaw : view3d.yaw,
      yawSign,
      pitch: view3d.mode === 'fp' ? view3d.fp.pitch : view3d.pitch,
      panX: view3d.panX,
      panY: view3d.panY,
    };
    canvas3d.style.cursor = 'grabbing';
  });

  window.addEventListener('mousemove', (e) => {
    if (!view3d.drag) return;
    const dx = e.clientX - view3d.drag.x;
    const dy = e.clientY - view3d.drag.y;
    if (view3d.mode === 'fp') {
      view3d.fp.yaw = (view3d.drag.yaw - dx * 0.35 + 360) % 360;
      view3d.fp.pitch = Math.max(-45, Math.min(45, view3d.drag.pitch + dy * 0.25));
    } else if (view3d.drag.btn === 2 || e.shiftKey) {
      view3d.panX = view3d.drag.panX + dx;
      view3d.panY = view3d.drag.panY + dy;
    } else {
      view3d.yaw = (view3d.drag.yaw + dx * 0.5 * (view3d.drag.yawSign || 1)) % 360;
      view3d.pitch = Math.max(12, Math.min(85, view3d.drag.pitch + dy * 0.4));
    }
    render3D();
  });

  window.addEventListener('mouseup', () => {
    if (view3d.drag) {
      view3d.drag = null;
      canvas3d.style.cursor = 'grab';
    }
  });

  canvas3d.addEventListener('wheel', (e) => {
    e.preventDefault();
    if (view3d.mode === 'fp') {
      const step = e.deltaY < 0 ? 32 : -32;
      const r = (view3d.fp.yaw * Math.PI) / 180;
      view3d.fp.x += Math.sin(r) * step;
      view3d.fp.y -= Math.cos(r) * step;
      render3D();
      return;
    }
    const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
    view3d.zoom = Math.max(0.4, Math.min(3.5, view3d.zoom * factor));
    render3D();
  }, { passive: false });

  // WASD & Arrow key walking when 3D modal is open in First-Person mode!
  window.addEventListener('keydown', (e) => {
    const m3d = document.getElementById('modal-3d');
    if (!m3d || !m3d.classList.contains('open') || view3d.mode !== 'fp') return;
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;
    const k = e.key.toLowerCase();
    const step = 24;
    const r = (view3d.fp.yaw * Math.PI) / 180;
    let moved = false;
    if (k === 'w' || e.key === 'ArrowUp') { view3d.fp.x += Math.sin(r) * step; view3d.fp.y -= Math.cos(r) * step; moved = true; }
    else if (k === 's' || e.key === 'ArrowDown') { view3d.fp.x -= Math.sin(r) * step; view3d.fp.y += Math.cos(r) * step; moved = true; }
    else if (k === 'a' || e.key === 'ArrowLeft') { view3d.fp.x -= Math.cos(r) * step; view3d.fp.y -= Math.sin(r) * step; moved = true; }
    else if (k === 'd' || e.key === 'ArrowRight') { view3d.fp.x += Math.cos(r) * step; view3d.fp.y += Math.sin(r) * step; moved = true; }
    if (moved) {
      e.preventDefault();
      e.stopImmediatePropagation();
      render3D();
    }
  }, true);

  canvas3d.addEventListener('contextmenu', e => e.preventDefault());

  document.querySelectorAll('[data-3d-cam]').forEach(btn => {
    btn.onclick = () => {
      const [y, p] = btn.dataset['3dCam'].split(',').map(Number);
      view3d.yaw = y;
      view3d.pitch = p;
      view3d.panX = 0;
      view3d.panY = 0;
      set3DMode('orbit');
    };
  });

  document.getElementById('m3d-labels').onchange = e => {
    view3d.showLabels = e.target.checked;
    render3D();
  };

  document.getElementById('m3d-walls').onchange = e => {
    view3d.showWalls = e.target.checked;
    render3D();
  };

  document.getElementById('m3d-wall-h').onchange = e => {
    view3d.wallHeight = e.target.value === 'auto' ? 'auto' : (Number(e.target.value) || 120);
    render3D();
  };

  // ==================== MOBILE DRAWERS & TOUCH GESTURES (2D + 3D/VR) ====================
  const mobileLeftBtn = document.getElementById('btn-mobile-left');
  const mobileRightBtn = document.getElementById('btn-mobile-right');
  const mobileBackdrop = document.getElementById('mobile-drawer-backdrop');
  const sidebarLeftEl = document.querySelector('.sidebar-left');
  const sidebarRightEl = document.querySelector('.sidebar-right');

  function closeMobileDrawers() {
    sidebarLeftEl?.classList.remove('mobile-open');
    sidebarRightEl?.classList.remove('mobile-open');
    mobileBackdrop?.classList.remove('open');
  }
  if (mobileLeftBtn) {
    mobileLeftBtn.onclick = () => {
      const opening = !sidebarLeftEl.classList.contains('mobile-open');
      closeMobileDrawers();
      if (opening) { sidebarLeftEl.classList.add('mobile-open'); mobileBackdrop.classList.add('open'); }
    };
  }
  if (mobileRightBtn) {
    mobileRightBtn.onclick = () => {
      const opening = !sidebarRightEl.classList.contains('mobile-open');
      closeMobileDrawers();
      if (opening) { sidebarRightEl.classList.add('mobile-open'); mobileBackdrop.classList.add('open'); }
    };
  }
  if (mobileBackdrop) mobileBackdrop.onclick = closeMobileDrawers;
  const mobile3dBtn = document.getElementById('btn-mobile-3d');
  if (mobile3dBtn) mobile3dBtn.onclick = () => { closeMobileDrawers(); open3DModal(); };

  // 2D SVG Touch Pan (1-finger) & Pinch-to-Zoom (2-finger)
  let svgTouch = null;
  svg.addEventListener('touchstart', (e) => {
    if (e.touches.length === 1) {
      const t = e.touches[0];
      svgTouch = { kind: 'pan', x: t.clientX, y: t.clientY, tx: view.tx, ty: view.ty };
    } else if (e.touches.length === 2) {
      e.preventDefault();
      const t0 = e.touches[0], t1 = e.touches[1];
      svgTouch = {
        kind: 'pinch',
        dist: Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY),
        cx: (t0.clientX + t1.clientX) / 2,
        cy: (t0.clientY + t1.clientY) / 2,
      };
    }
  }, { passive: false });

  svg.addEventListener('touchmove', (e) => {
    if (!svgTouch) return;
    if (svgTouch.kind === 'pan' && e.touches.length === 1) {
      e.preventDefault();
      const t = e.touches[0];
      view.tx = svgTouch.tx + (t.clientX - svgTouch.x);
      view.ty = svgTouch.ty + (t.clientY - svgTouch.y);
      userZoomed = true;
      updateViewportTransform();
    } else if (e.touches.length === 2) {
      e.preventDefault();
      const t0 = e.touches[0], t1 = e.touches[1];
      const newDist = Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY);
      const midX = (t0.clientX + t1.clientX) / 2;
      const midY = (t0.clientY + t1.clientY) / 2;
      if (svgTouch.kind === 'pinch' && svgTouch.dist > 10) {
        const factor = newDist / svgTouch.dist;
        userZoomed = true;
        zoomBy(factor, midX, midY);
      }
      svgTouch = { kind: 'pinch', dist: newDist, cx: midX, cy: midY };
    }
  }, { passive: false });

  svg.addEventListener('touchend', () => { svgTouch = null; });

  // 3D / VR Touch Look-Around (1-finger), Minimap Tap & Pinch Zoom/Walk (2-finger)
  let c3dTouch = null;
  canvas3d.addEventListener('touchstart', (e) => {
    e.preventDefault();
    const rect = canvas3d.getBoundingClientRect();
    if (e.touches.length === 1) {
      const t = e.touches[0];
      const cx = t.clientX - rect.left, cy = t.clientY - rect.top;
      if (view3d.mode === 'fp' && view3d.fp.minimapRect) {
        const mm = view3d.fp.minimapRect;
        if (cx >= mm.x && cx <= mm.x + mm.w && cy >= mm.y && cy <= mm.y + mm.h) {
          view3d.fp.x = ((cx - mm.x) / mm.w) * mm.planWcm;
          view3d.fp.y = ((cy - mm.y) / mm.h) * mm.planHcm;
          render3D();
          return;
        }
      }
      const centerY = rect.top + rect.height / 2 + 25 + view3d.panY;
      c3dTouch = {
        kind: 'drag',
        x: t.clientX,
        y: t.clientY,
        yaw: view3d.mode === 'fp' ? view3d.fp.yaw : view3d.yaw,
        pitch: view3d.mode === 'fp' ? view3d.fp.pitch : view3d.pitch,
        yawSign: t.clientY >= centerY ? -1 : 1,
      };
    } else if (e.touches.length === 2) {
      const t0 = e.touches[0], t1 = e.touches[1];
      c3dTouch = { kind: 'pinch', dist: Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY) };
    }
  }, { passive: false });

  canvas3d.addEventListener('touchmove', (e) => {
    if (!c3dTouch) return;
    e.preventDefault();
    if (c3dTouch.kind === 'drag' && e.touches.length === 1) {
      const t = e.touches[0];
      const dx = t.clientX - c3dTouch.x;
      const dy = t.clientY - c3dTouch.y;
      if (view3d.mode === 'fp') {
        view3d.fp.yaw = (c3dTouch.yaw - dx * 0.4 + 360) % 360;
        view3d.fp.pitch = Math.max(-45, Math.min(45, c3dTouch.pitch + dy * 0.3));
      } else {
        view3d.yaw = (c3dTouch.yaw + dx * 0.55 * (c3dTouch.yawSign || 1)) % 360;
        view3d.pitch = Math.max(12, Math.min(85, c3dTouch.pitch + dy * 0.45));
      }
      render3D();
    } else if (e.touches.length === 2) {
      const t0 = e.touches[0], t1 = e.touches[1];
      const newDist = Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY);
      if (c3dTouch.kind === 'pinch' && c3dTouch.dist > 10) {
        const delta = newDist - c3dTouch.dist;
        if (view3d.mode === 'fp') {
          const r = (view3d.fp.yaw * Math.PI) / 180;
          view3d.fp.x += Math.sin(r) * delta * 0.8;
          view3d.fp.y -= Math.cos(r) * delta * 0.8;
        } else {
          view3d.zoom = Math.max(0.4, Math.min(3.5, view3d.zoom * (newDist / c3dTouch.dist)));
        }
        render3D();
      }
      c3dTouch = { kind: 'pinch', dist: newDist };
    }
  }, { passive: false });

  canvas3d.addEventListener('touchend', () => { c3dTouch = null; });

  window.addEventListener('orientationchange', () => {
    userZoomed = false;
    setTimeout(() => { fitToScreen(); render3D(); }, 250);
  });

  // ==================== STRUCTURE RIGHT-CLICK SWAP MENU ====================
  function closeStructContextMenu() {
    const old = document.getElementById('struct-ctx-menu');
    if (old) old.remove();
  }

  function openStructContextMenu(clientX, clientY, item) {
    closeStructContextMenu();
    const menu = document.createElement('div');
    menu.id = 'struct-ctx-menu';
    menu.style.cssText = `
      position:fixed; left:${Math.min(window.innerWidth - 190, clientX)}px; top:${Math.min(window.innerHeight - 290, clientY)}px;
      z-index:2000; min-width:176px; background:#ffffff; border:1px solid #cbd5e1;
      border-radius:10px; box-shadow:0 12px 28px rgba(15,23,42,0.22); padding:6px;
      display:flex; flex-direction:column; gap:2px; font-family:inherit;
    `;
    const header = document.createElement('div');
    header.style.cssText = 'font-size:11px;font-weight:700;color:#64748b;padding:4px 8px 6px;border-bottom:1px solid #e2e8f0;margin-bottom:2px;';
    header.textContent = `🔄 구조물 교체 (${item.name})`;
    menu.appendChild(header);

    const swapPresets = [
      { id: 'f-ext-wall',     icon: '🧱', name: '외벽',          h: 230, shape: 'rect' },
      { id: 'f-inner-wall',   icon: '🧱', name: '내벽',          h: 230, shape: 'rect' },
      { id: 'f-window',       icon: '🪟', name: '일반 창문',     h: 220, shape: 'rect' },
      { id: 'f-window-full',  icon: '🪟', name: '통창 (거실창)', h: 230, shape: 'rect' },
      { id: 'f-door-front',   icon: '🚪', name: '현관문',        h: 205, shape: 'rect' },
      { id: 'f-door-panel',   icon: '🚪', name: '여닫이 문',     h: 195, shape: 'rect' },
      { id: 'f-door-sliding', icon: '🚪', name: '미닫이 문',     h: 210, shape: 'rect' },
      { id: 'f-door-arc',     icon: '📐', name: '문 사각지대',   h: 5,   shape: 'arc'  },
    ];

    swapPresets.forEach(p => {
      const isCur = item.catalogId === p.id || item.name === p.name;
      const btn = document.createElement('button');
      btn.style.cssText = `
        border:none; background:${isCur ? '#eff6ff' : 'transparent'}; color:${isCur ? '#1d4ed8' : '#1e293b'};
        font-family:inherit; font-size:12px; font-weight:${isCur ? '700' : '500'};
        padding:6px 8px; border-radius:6px; cursor:pointer; text-align:left;
        display:flex; align-items:center; justify-content:space-between;
      `;
      btn.innerHTML = `<span>${p.icon} ${p.name}</span>${isCur ? '<span style="font-size:10px;">현재</span>' : ''}`;
      btn.onmouseenter = () => { if (!isCur) btn.style.background = '#f1f5f9'; };
      btn.onmouseleave = () => { if (!isCur) btn.style.background = 'transparent'; };
      btn.onclick = () => {
        pushHistory();
        item.catalogId = p.id;
        item.name = p.name;
        item.h = p.h;
        item.shape = p.shape;
        item.category = 'structure';
        if (p.shape === 'arc') {
          const sz = Math.max(65, Math.min(100, Math.round(Math.max(item.w, item.d))));
          item.w = sz; item.d = sz;
        }
        saveToLocalStorage();
        renderItems();
        renderCatalog();
        renderInspector();
        closeStructContextMenu();
        showToast(`'${p.name}'(으)로 교체되었습니다.`);
      };
      menu.appendChild(btn);
    });

    const sep = document.createElement('div');
    sep.style.cssText = 'height:1px;background:#e2e8f0;margin:4px 0;';
    menu.appendChild(sep);

    const delBtn = document.createElement('button');
    delBtn.style.cssText = `
      border:none; background:transparent; color:#dc2626; font-family:inherit;
      font-size:12px; font-weight:600; padding:6px 8px; border-radius:6px; cursor:pointer; text-align:left;
    `;
    delBtn.textContent = '🗑 이 구조물 삭제';
    delBtn.onmouseenter = () => { delBtn.style.background = '#fef2f2'; };
    delBtn.onmouseleave = () => { delBtn.style.background = 'transparent'; };
    delBtn.onclick = () => {
      const plan = activePlan();
      pushHistory();
      plan.items = plan.items.filter(x => x.id !== item.id);
      if (view.selectedId === item.id) { view.selectedId = null; view.selectedType = null; view.selectedIds = []; }
      saveToLocalStorage();
      renderCanvas();
      renderCatalog();
      renderInspector();
      closeStructContextMenu();
      showToast(`'${item.name}' 삭제됨`);
    };
    menu.appendChild(delBtn);

    document.body.appendChild(menu);
  }

  svg.addEventListener('contextmenu', (e) => {
    const targetG = e.target.closest ? e.target.closest('[data-kind="item"]') : null;
    if (!targetG) { closeStructContextMenu(); return; }
    const plan = activePlan();
    const item = plan?.items.find(it => it.id === targetG.dataset.id);
    if (!item || item.category !== 'structure') { closeStructContextMenu(); return; }
    e.preventDefault();
    view.selectedType = 'item';
    view.selectedId = item.id;
    view.selectedIds = [item.id];
    renderItems();
    renderInspector();
    openStructContextMenu(e.clientX, e.clientY, item);
  });

  window.addEventListener('mousedown', (e) => {
    if (!e.target.closest || !e.target.closest('#struct-ctx-menu')) closeStructContextMenu();
  });

  // ==================== BOOT ====================
  loadInitialState();
  renderUtilityPalette();
  bindUI();
  renderAll();

  let userZoomed = false;
  svg.addEventListener('wheel', () => { userZoomed = true; }, { passive: true });
  document.getElementById('btn-zoom-in').addEventListener('click', () => { userZoomed = true; });
  document.getElementById('btn-zoom-out').addEventListener('click', () => { userZoomed = true; });
  document.getElementById('btn-zoom-fit').addEventListener('click', () => { userZoomed = false; });

  requestAnimationFrame(() => fitToScreen());
  window.addEventListener('load', () => { if (!userZoomed) fitToScreen(); });
  if (typeof ResizeObserver !== 'undefined') {
    const ro = new ResizeObserver(() => {
      if (!userZoomed) fitToScreen();
    });
    ro.observe(canvasArea);
  } else {
    window.addEventListener('resize', () => { if (!userZoomed) fitToScreen(); });
  }
})();
