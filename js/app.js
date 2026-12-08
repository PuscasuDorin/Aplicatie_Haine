const CATEGORY_LABELS = {
  topuri: 'Tricouri & Topuri',
  pantaloni: 'Pantaloni & Fuste',
  rochii: 'Rochii',
  jachete: 'Jachete',
  adidasi: 'Adidași',
  pantofi: 'Pantofi',
  incaltaminte: 'Încălțăminte',
  accesorii: 'Accesorii',
};

const SEASON_LABELS = {
  all: 'Toate sezoanele',
  primavara: 'Primăvară',
  vara: 'Vară',
  toamna: 'Toamnă',
  iarna: 'Iarnă',
};

const STYLE_LABELS = {
  casual: 'Casual',
  sport: 'Sport',
  elegant: 'Elegant',
  office: 'Office',
  versatil: 'Versatil',
};

function inferItemStyle(item) {
  if (item.style) return item.style;
  if (item.category === 'adidasi') return 'sport';
  if (item.category === 'pantofi') return 'elegant';
  if (item.category === 'rochii') return 'elegant';
  return 'casual';
}

function areStylesCompatible(styleA, styleB) {
  if (styleA === 'versatil' || styleB === 'versatil') return true;
  if (styleA === styleB) return true;
  const compat = {
    sport: ['casual'],
    casual: ['sport', 'office'],
    office: ['casual', 'elegant'],
    elegant: ['office'],
  };
  return (compat[styleA] || []).includes(styleB);
}

const state = {
  clothes: [],
  outfits: [],
  activeView: 'wardrobe',
  filters: {
    category: 'all',
    season: 'all',
    search: '',
    onlyFavorites: false,
  },
  builderCategory: 'all',
  outfitsOccasion: 'all',
  // Items currently on the outfit canvas: { uid, clothingId, x, y, width, height, zIndex }
  canvasItems: [],
  selectedCanvasUid: null,
  editingOutfitId: null,
  editingClothingId: null,
  pendingImageDataUrl: null,
  originalImageDataUrl: null,
  isRemovingBg: false,
  colorMatchTargetId: null,
  colorMatchMap: new Map(), // clothingId -> { label, score }
};

// DOM references
const els = {
  navTabs: document.querySelectorAll('.nav-tab'),
  views: {
    wardrobe: document.getElementById('view-wardrobe'),
    builder: document.getElementById('view-builder'),
    outfits: document.getElementById('view-outfits'),
  },
  wardrobeCount: document.getElementById('wardrobe-count'),
  outfitsCount: document.getElementById('outfits-count'),
  wardrobeGrid: document.getElementById('wardrobe-grid'),
  wardrobeEmpty: document.getElementById('wardrobe-empty'),
  wardrobeSearch: document.getElementById('wardrobe-search'),
  categoryFilters: document.getElementById('category-filters'),
  seasonFilter: document.getElementById('season-filter'),
  favFilterBtn: document.getElementById('fav-filter-btn'),

  builderCategoryFilter: document.getElementById('builder-category-filter'),
  builderItemsList: document.getElementById('builder-items-list'),
  outfitCanvas: document.getElementById('outfit-canvas'),
  canvasPlaceholder: document.getElementById('canvas-placeholder'),
  canvasItemCount: document.getElementById('canvas-item-count'),
  outfitNameInput: document.getElementById('outfit-name-input'),
  outfitOccasionInput: document.getElementById('outfit-occasion-input'),
  outfitSeasonInput: document.getElementById('outfit-season-input'),

  outfitsGrid: document.getElementById('outfits-grid'),
  outfitsEmpty: document.getElementById('outfits-empty'),
  outfitsOccasionFilter: document.getElementById('outfits-occasion-filter'),

  addModal: document.getElementById('add-modal'),
  addItemForm: document.getElementById('add-item-form'),
  uploadZone: document.getElementById('upload-zone'),
  itemImageInput: document.getElementById('item-image-input'),
  uploadPrompt: document.getElementById('upload-prompt'),
  uploadPreviewWrap: document.getElementById('upload-preview-wrap'),
  uploadPreviewImg: document.getElementById('upload-preview-img'),
  bgRemovingOverlay: document.getElementById('bg-removing-overlay'),
  bgRemovingStatus: document.getElementById('bg-removing-status'),
  removeBgBtn: document.getElementById('remove-bg-btn'),
  autoCropBtn: document.getElementById('auto-crop-btn'),
  manualCropBtn: document.getElementById('manual-crop-btn'),
  restoreOriginalBtn: document.getElementById('restore-original-btn'),
  autoRemoveBgCheckbox: document.getElementById('auto-remove-bg-checkbox'),
  autoCropCheckbox: document.getElementById('auto-crop-checkbox'),
  itemNameInput: document.getElementById('item-name'),
  itemCategoryInput: document.getElementById('item-category'),
  itemSeasonInput: document.getElementById('item-season'),
  itemStyleInput: document.getElementById('item-style'),
  itemColorInput: document.getElementById('item-color'),

  toast: document.getElementById('toast'),
};

let toastTimer = null;
function showToast(message) {
  els.toast.textContent = message;
  els.toast.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    els.toast.classList.add('hidden');
  }, 2600);
}

function uid(prefix = 'id') {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

// Compress uploaded image to keep IndexedDB fast
function compressImage(file, maxSize = 900) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        let { width, height } = img;
        if (width > maxSize || height > maxSize) {
          if (width > height) {
            height = Math.round((height * maxSize) / width);
            width = maxSize;
          } else {
            width = Math.round((width * maxSize) / height);
            height = maxSize;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);
        // Preserve PNG transparency if PNG, otherwise JPEG
        const mime = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
        resolve(canvas.toDataURL(mime, 0.85));
      };
      img.onerror = reject;
      img.src = reader.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

// Navigation
function switchView(viewName) {
  state.activeView = viewName;
  els.navTabs.forEach((tab) => {
    const active = tab.dataset.view === viewName;
    tab.classList.toggle('active', active);
    tab.setAttribute('aria-selected', String(active));
  });
  Object.entries(els.views).forEach(([key, section]) => {
    section.classList.toggle('active', key === viewName);
  });
  if (viewName === 'builder') {
    renderBuilderPicker();
    renderCanvas();
  } else if (viewName === 'outfits') {
    renderOutfits();
  } else {
    renderWardrobe();
  }
}

// Render Wardrobe
function renderWardrobe() {
  els.wardrobeCount.textContent = state.clothes.length;
  const search = state.filters.search.trim().toLowerCase();

  const filtered = state.clothes.filter((item) => {
    if (state.filters.category !== 'all' && item.category !== state.filters.category) return false;
    if (state.filters.season !== 'all' && item.season !== 'all' && item.season !== state.filters.season) return false;
    if (state.filters.onlyFavorites && !item.favorite) return false;
    if (search) {
      const hay = `${item.name} ${item.color || ''} ${CATEGORY_LABELS[item.category] || ''}`.toLowerCase();
      if (!hay.includes(search)) return false;
    }
    return true;
  });

  if (state.clothes.length === 0) {
    els.wardrobeGrid.innerHTML = '';
    els.wardrobeEmpty.classList.remove('hidden');
    return;
  }

  els.wardrobeEmpty.classList.add('hidden');

  if (filtered.length === 0) {
    els.wardrobeGrid.innerHTML = `<p class="muted" style="grid-column: 1 / -1; text-align:center; padding: 2rem;">Nicio piesă nu corespunde filtrelor alese.</p>`;
    return;
  }

  els.wardrobeGrid.innerHTML = filtered
    .map(
      (item) => `
      <article class="item-card" data-id="${item.id}">
        <div class="item-thumb">
          <img src="${item.image}" alt="${escapeHtml(item.name)}" loading="lazy" />
          <div class="item-card-actions">
            <button class="floating-btn ${item.favorite ? 'fav-active' : ''}" data-action="fav" title="Favorit" aria-label="Marchează favorit">
              ${item.favorite ? '♥' : '♡'}
            </button>
            <button class="floating-btn" data-action="edit" title="Editează" aria-label="Editează piesa">
              ✏️
            </button>
            <button class="floating-btn delete-btn" data-action="delete" title="Șterge" aria-label="Șterge piesa">
              🗑
            </button>
          </div>
        </div>
        <div class="item-info">
          <div class="item-name" title="${escapeHtml(item.name)}">${escapeHtml(item.name)}</div>
          <div class="item-meta">
            <span class="tag">${CATEGORY_LABELS[item.category] || item.category}</span>
            <span class="tag">${STYLE_LABELS[inferItemStyle(item)]}</span>
            ${item.color ? `<span class="tag">${escapeHtml(item.color)}</span>` : ''}
            ${item.season && item.season !== 'all' ? `<span class="tag">${SEASON_LABELS[item.season]}</span>` : ''}
          </div>
        </div>
      </article>
    `
    )
    .join('');
}

// Render Builder Picker
function renderBuilderPicker() {
  const cat = state.builderCategory;
  let items = state.clothes.filter((c) => cat === 'all' || c.category === cat);

  if (items.length === 0) {
    els.builderItemsList.innerHTML = `<p class="muted" style="grid-column: 1 / -1; text-align:center; padding: 1.5rem 0.5rem;">Nu ai haine în această categorie. Adaugă piese în garderobă!</p>`;
    return;
  }

  const hasColorFilter = Boolean(state.colorMatchTargetId);
  if (hasColorFilter) {
    items = [...items].sort((a, b) => {
      const ma = state.colorMatchMap.get(a.id)?.score || 0;
      const mb = state.colorMatchMap.get(b.id)?.score || 0;
      return mb - ma;
    });
  }

  els.builderItemsList.innerHTML = items
    .map((item) => {
      const match = hasColorFilter ? state.colorMatchMap.get(item.id) : null;
      const cls = hasColorFilter ? (match ? `color-match-${match.type}` : 'color-match-dim') : '';
      return `
      <button type="button" class="picker-item ${cls}" data-clothing-id="${item.id}" title="Adaugă ${escapeHtml(item.name)} pe planșă">
        ${match ? `<span class="match-badge badge-${match.type}">${match.label}</span>` : ''}
        <img src="${item.image}" alt="${escapeHtml(item.name)}" />
        <span>${escapeHtml(item.name)}</span>
      </button>
    `;
    })
    .join('');
}

function getCategorySlotGroup(category) {
  if (['adidasi', 'pantofi', 'incaltaminte'].includes(category)) return 'footwear';
  return category;
}

function addItemToCanvas(clothingId, customPos = null) {
  const clothing = state.clothes.find((c) => c.id === clothingId);
  if (!clothing) return;

  const canvasRect = els.outfitCanvas.getBoundingClientRect();
  const canvasW = canvasRect.width || 640;
  const canvasH = canvasRect.height || 640;

  // Replace all existing items from the same category slot (except accessories, where multiple can be worn)
  const slotGroup = getCategorySlotGroup(clothing.category);
  let replacedPos = null;
  if (!customPos && slotGroup !== 'accesorii') {
    const remaining = [];
    for (const ci of state.canvasItems) {
      const existingCloth = state.clothes.find((c) => c.id === ci.clothingId);
      if (existingCloth && getCategorySlotGroup(existingCloth.category) === slotGroup) {
        if (!replacedPos) replacedPos = ci;
      } else {
        remaining.push(ci);
      }
    }
    state.canvasItems = remaining;
  }

  const maxZ = state.canvasItems.reduce((m, it) => Math.max(m, it.zIndex || 1), 0);
  const scale = Math.min(1, canvasH / 640);
  const defaultDims = {
    topuri: { w: Math.round(215 * scale), h: Math.round(205 * scale), y: Math.round(18 * scale) },
    jachete: { w: Math.round(225 * scale), h: Math.round(215 * scale), y: Math.round(18 * scale) },
    pantaloni: { w: Math.round(215 * scale), h: Math.round(275 * scale), y: Math.round(220 * scale) },
    rochii: { w: Math.round(220 * scale), h: Math.round(320 * scale), y: Math.round(35 * scale) },
    adidasi: { w: Math.round(145 * scale), h: Math.round(110 * scale), y: Math.round(495 * scale) },
    pantofi: { w: Math.round(145 * scale), h: Math.round(110 * scale), y: Math.round(495 * scale) },
    incaltaminte: { w: Math.round(145 * scale), h: Math.round(110 * scale), y: Math.round(495 * scale) },
    accesorii: { w: Math.round(120 * scale), h: Math.round(120 * scale), y: Math.round(45 * scale) },
  };
  const dim = defaultDims[clothing.category] || { w: Math.round(200 * scale), h: Math.round(200 * scale), y: canvasH * 0.22 };
  const defaultW = replacedPos ? replacedPos.width : dim.w;
  const defaultH = replacedPos ? replacedPos.height : dim.h;
  const defaultX =
    clothing.category === 'accesorii'
      ? Math.max(12, Math.min(canvasW - defaultW - 12, 16 + (state.canvasItems.length % 3) * 20))
      : Math.max(12, Math.min(canvasW - defaultW - 12, canvasW / 2 - defaultW / 2));
  const x = customPos ? customPos.x : replacedPos ? replacedPos.x : defaultX;
  const y = customPos ? customPos.y : replacedPos ? replacedPos.y : Math.max(10, Math.min(canvasH - defaultH - 10, dim.y));
  const zIndex = customPos?.zIndex || replacedPos?.zIndex || maxZ + 1;

  const newItem = {
    uid: uid('ci'),
    clothingId,
    x,
    y,
    width: customPos?.width || defaultW,
    height: customPos?.height || defaultH,
    zIndex,
  };

  state.canvasItems.push(newItem);
  state.selectedCanvasUid = newItem.uid;
  renderCanvas();
}

const trimmedImageCache = new Map();

function trimTransparentPixels(dataUrl) {
  if (trimmedImageCache.has(dataUrl)) return Promise.resolve(trimmedImageCache.get(dataUrl));
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const w = img.naturalWidth || img.width;
      const h = img.naturalHeight || img.height;
      if (!w || !h) return resolve(dataUrl);
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0);
      const { data } = ctx.getImageData(0, 0, w, h);

      let top = h,
        bottom = 0,
        left = w,
        right = 0;
      let found = false;
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const alpha = data[(y * w + x) * 4 + 3];
          if (alpha > 25) {
            found = true;
            if (y < top) top = y;
            if (y > bottom) bottom = y;
            if (x < left) left = x;
            if (x > right) right = x;
          }
        }
      }
      if (!found || (top <= 2 && left <= 2 && bottom >= h - 3 && right >= w - 3)) {
        trimmedImageCache.set(dataUrl, dataUrl);
        return resolve(dataUrl);
      }

      const cropW = right - left + 1;
      const cropH = bottom - top + 1;
      const out = document.createElement('canvas');
      out.width = cropW;
      out.height = cropH;
      out.getContext('2d').drawImage(canvas, left, top, cropW, cropH, 0, 0, cropW, cropH);
      const trimmed = out.toDataURL('image/png');
      trimmedImageCache.set(dataUrl, trimmed);
      resolve(trimmed);
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

function updateSelectedBar() {
  const bar = document.getElementById('canvas-selected-bar');
  const label = document.getElementById('selected-item-label');
  if (!bar) return;
  const ci = state.canvasItems.find((it) => it.uid === state.selectedCanvasUid);
  if (!ci) {
    bar.classList.add('hidden');
    return;
  }
  const clothing = state.clothes.find((c) => c.id === ci.clothingId);
  label.textContent = clothing ? clothing.name : 'Piesă selectată';
  bar.classList.remove('hidden');
}

function renderCanvas() {
  // Remove existing canvas item nodes
  els.outfitCanvas.querySelectorAll('.canvas-item').forEach((n) => n.remove());

  els.canvasPlaceholder.classList.toggle('hidden', state.canvasItems.length > 0);
  els.canvasItemCount.textContent = `${state.canvasItems.length} ${state.canvasItems.length === 1 ? 'piesă' : 'piese'} pe planșă`;
  updateSelectedBar();

  state.canvasItems.forEach((ci) => {
    const clothing = state.clothes.find((c) => c.id === ci.clothingId);
    if (!clothing) return;

    const el = document.createElement('div');
    el.className = `canvas-item ${state.selectedCanvasUid === ci.uid ? 'selected' : ''}`;
    el.dataset.uid = ci.uid;
    el.style.left = `${ci.x}px`;
    el.style.top = `${ci.y}px`;
    el.style.width = `${ci.width}px`;
    el.style.height = `${ci.height}px`;
    el.style.zIndex = String(ci.zIndex || 1);

    const imgSrc = trimmedImageCache.get(clothing.image) || clothing.image;
    const objPos =
      clothing.category === 'topuri' || clothing.category === 'jachete'
        ? 'bottom center'
        : clothing.category === 'pantaloni'
          ? 'top center'
          : 'center center';
    el.innerHTML = `
      <div class="canvas-item-controls">
        <button type="button" class="canvas-ctrl-btn" data-ctrl="smaller" title="Micșorează">−</button>
        <button type="button" class="canvas-ctrl-btn" data-ctrl="bigger" title="Mărește">+</button>
        <button type="button" class="canvas-ctrl-btn" data-ctrl="front" title="Adu în față">↑</button>
        <button type="button" class="canvas-ctrl-btn" data-ctrl="back" title="Trimite în spate">↓</button>
        <button type="button" class="canvas-ctrl-btn danger" data-ctrl="remove" title="Elimină">×</button>
      </div>
      <img src="${imgSrc}" alt="${escapeHtml(clothing.name)}" draggable="false" style="object-position: ${objPos};" />
    `;

    if (!trimmedImageCache.has(clothing.image)) {
      trimTransparentPixels(clothing.image).then((trimmed) => {
        const imgEl = el.querySelector('img');
        if (imgEl && trimmed !== imgEl.src) imgEl.src = trimmed;
      });
    }

    attachDragHandlers(el, ci);
    els.outfitCanvas.appendChild(el);
  });
}

function attachDragHandlers(el, ci) {
  let dragging = false;
  let startX = 0;
  let startY = 0;
  let origX = 0;
  let origY = 0;

  el.addEventListener('pointerdown', (e) => {
    if (e.target.closest('.canvas-ctrl-btn')) return;
    e.stopPropagation();
    state.selectedCanvasUid = ci.uid;
    // Update selected class without full re-render so pointer capture stays intact
    els.outfitCanvas.querySelectorAll('.canvas-item').forEach((n) => {
      n.classList.toggle('selected', n.dataset.uid === ci.uid);
    });
    updateSelectedBar();

    dragging = true;
    startX = e.clientX;
    startY = e.clientY;
    origX = ci.x;
    origY = ci.y;
    el.setPointerCapture(e.pointerId);
  });

  el.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const dx = e.clientX - startX;
    const dy = e.clientY - startY;
    const rect = els.outfitCanvas.getBoundingClientRect();
    ci.x = Math.max(-20, Math.min(rect.width - 40, origX + dx));
    ci.y = Math.max(-20, Math.min(rect.height - 40, origY + dy));
    el.style.left = `${ci.x}px`;
    el.style.top = `${ci.y}px`;
  });

  el.addEventListener('pointerup', () => {
    dragging = false;
  });

  el.addEventListener('click', (e) => {
    const btn = e.target.closest('.canvas-ctrl-btn');
    if (!btn) return;
    e.stopPropagation();
    const action = btn.dataset.ctrl;
    if (action === 'bigger') {
      ci.width = Math.min(460, ci.width + 28);
      ci.height = Math.min(460, ci.height + 28);
    } else if (action === 'smaller') {
      ci.width = Math.max(80, ci.width - 28);
      ci.height = Math.max(80, ci.height - 28);
    } else if (action === 'front') {
      const maxZ = state.canvasItems.reduce((m, it) => Math.max(m, it.zIndex || 1), 0);
      ci.zIndex = maxZ + 1;
    } else if (action === 'back') {
      const minZ = state.canvasItems.reduce((m, it) => Math.min(m, it.zIndex || 1), 1);
      ci.zIndex = Math.max(1, minZ - 1);
    } else if (action === 'remove') {
      state.canvasItems = state.canvasItems.filter((it) => it.uid !== ci.uid);
      state.selectedCanvasUid = null;
    }
    renderCanvas();
  });
}

// Randomize Outfit
function randomizeOutfit() {
  if (state.clothes.length === 0) {
    showToast('Adaugă mai întâi haine în garderobă!');
    return;
  }

  const byCat = (cat) => state.clothes.filter((c) => c.category === cat);
  const pick = (arr) => (arr.length ? arr[Math.floor(Math.random() * arr.length)] : null);

  state.canvasItems = [];
  state.selectedCanvasUid = null;
  state.editingOutfitId = null;

  const canvasW = els.outfitCanvas.getBoundingClientRect().width || 600;
  const centerX = canvasW / 2;

  const dresses = byCat('rochii');
  const tops = byCat('topuri');
  const bottoms = byCat('pantaloni');
  const jackets = byCat('jachete');
  const shoes = state.clothes.filter((c) => ['adidasi', 'pantofi', 'incaltaminte'].includes(c.category));
  const accessories = byCat('accesorii');

  const useDress = dresses.length > 0 && (tops.length === 0 || bottoms.length === 0 || Math.random() < 0.35);

  if (useDress) {
    const d = pick(dresses);
    if (d) addItemToCanvas(d.id, { x: centerX - 115, y: 45, width: 230, height: 340, zIndex: 2 });
  } else {
    const t = pick(tops);
    const b = pick(bottoms);
    if (t) addItemToCanvas(t.id, { x: centerX - 110, y: 24, width: 220, height: 220, zIndex: 2 });
    if (b) addItemToCanvas(b.id, { x: centerX - 110, y: 242, width: 220, height: 315, zIndex: 1 });
  }

  if (jackets.length && Math.random() < 0.65) {
    const j = pick(jackets);
    addItemToCanvas(j.id, { x: centerX + 100, y: 35, width: 230, height: 230, zIndex: 3 });
  }

  const s = pick(shoes);
  if (s) addItemToCanvas(s.id, { x: centerX - 75, y: 515, width: 150, height: 115, zIndex: 2 });

  if (accessories.length && Math.random() < 0.7) {
    const a = pick(accessories);
    addItemToCanvas(a.id, { x: Math.max(16, centerX - 260), y: 70, width: 130, height: 130, zIndex: 4 });
  }

  if (state.canvasItems.length === 0) {
    const fallback = pick(state.clothes);
    if (fallback) addItemToCanvas(fallback.id);
  }

  showToast('Outfit aleatoriu generat!');
}

// Save Outfit
async function saveCurrentOutfit() {
  if (state.canvasItems.length === 0) {
    showToast('Adaugă cel puțin o piesă pe planșă.');
    return;
  }

  const name = els.outfitNameInput.value.trim() || `Outfit #${state.outfits.length + 1}`;
  const occasion = els.outfitOccasionInput.value;
  const season = els.outfitSeasonInput.value;
  const canvasRect = els.outfitCanvas.getBoundingClientRect();

  const outfit = {
    id: state.editingOutfitId || uid('outfit'),
    name,
    occasion,
    season,
    canvasWidth: canvasRect.width || 600,
    canvasHeight: canvasRect.height || 560,
    items: state.canvasItems.map((it) => ({ ...it })),
    createdAt: Date.now(),
  };

  await GarderobaDB.saveOutfit(outfit);
  state.outfits = await GarderobaDB.getAllOutfits();
  state.editingOutfitId = null;
  els.outfitNameInput.value = '';
  els.outfitsCount.textContent = state.outfits.length;
  showToast(`Outfit-ul „${name}” a fost salvat!`);
  switchView('outfits');
}

// Render Saved Outfits
function renderOutfits() {
  els.outfitsCount.textContent = state.outfits.length;

  const filtered = state.outfits.filter((o) => {
    if (state.outfitsOccasion !== 'all' && o.occasion !== state.outfitsOccasion) return false;
    return true;
  });

  if (state.outfits.length === 0) {
    els.outfitsGrid.innerHTML = '';
    els.outfitsEmpty.classList.remove('hidden');
    return;
  }

  els.outfitsEmpty.classList.add('hidden');

  if (filtered.length === 0) {
    els.outfitsGrid.innerHTML = `<p class="muted" style="grid-column: 1 / -1; text-align:center; padding: 2rem;">Niciun outfit pentru această ocazie.</p>`;
    return;
  }

  els.outfitsGrid.innerHTML = filtered
    .map((outfit) => {
      return `
        <article class="outfit-card" data-outfit-id="${outfit.id}">
          <div class="outfit-preview" data-action="view-photo" title="Click pentru a vedea ca poză">
            <img class="outfit-card-photo" data-preview-for="${outfit.id}" alt="${escapeHtml(outfit.name)}" style="width:100%; height:100%; object-fit:contain; display:block;" />
          </div>
          <div class="outfit-body">
            <div class="outfit-title-row">
              <div class="outfit-title">${escapeHtml(outfit.name)}</div>
              <span class="tag">${escapeHtml(outfit.occasion)}</span>
            </div>
            <div class="item-meta">
              <span class="tag">${outfit.items.length} piese</span>
              <span class="tag">${SEASON_LABELS[outfit.season] || 'Toate sezoanele'}</span>
            </div>
            <div class="outfit-actions">
              <button class="btn btn-primary btn-sm" data-action="view-photo">🖼️ Vezi poza</button>
              <button class="btn btn-secondary btn-sm" data-action="edit-outfit">Editează</button>
              <button class="btn btn-ghost btn-sm" data-action="delete-outfit">Șterge</button>
            </div>
          </div>
        </article>
      `;
    })
    .join('');

  // Render crisp preview photo for each outfit card
  filtered.forEach(async (outfit) => {
    const imgEl = els.outfitsGrid.querySelector(`img[data-preview-for="${outfit.id}"]`);
    if (!imgEl) return;
    const dataUrl = await renderOutfitToDataUrl(outfit, 0.85);
    imgEl.src = dataUrl;
  });
}

// Modal helpers
function openAddModal() {
  state.editingClothingId = null;
  state.pendingImageDataUrl = null;
  state.originalImageDataUrl = null;
  state.isRemovingBg = false;
  document.getElementById('add-modal-title').textContent = 'Adaugă o haină nouă';
  els.addItemForm.querySelector('button[type="submit"]').textContent = 'Salvează în garderobă';
  els.addItemForm.reset();
  els.autoRemoveBgCheckbox.checked = true;
  els.uploadPrompt.classList.remove('hidden');
  els.uploadPreviewWrap.classList.add('hidden');
  els.bgRemovingOverlay.classList.add('hidden');
  els.restoreOriginalBtn.classList.add('hidden');
  els.removeBgBtn.classList.remove('hidden');
  els.addModal.classList.remove('hidden');
}

function openEditModal(item) {
  state.editingClothingId = item.id;
  state.pendingImageDataUrl = item.image;
  state.originalImageDataUrl = item.image;
  state.isRemovingBg = false;
  document.getElementById('add-modal-title').textContent = 'Editează haina';
  els.addItemForm.querySelector('button[type="submit"]').textContent = 'Salvează modificările';
  els.itemNameInput.value = item.name || '';
  els.itemCategoryInput.value = item.category || 'topuri';
  els.itemSeasonInput.value = item.season || 'all';
  els.itemStyleInput.value = inferItemStyle(item);
  els.itemColorInput.value = item.color || '';
  els.uploadPreviewImg.src = item.image;
  els.uploadPrompt.classList.add('hidden');
  els.uploadPreviewWrap.classList.remove('hidden');
  els.bgRemovingOverlay.classList.add('hidden');
  els.restoreOriginalBtn.classList.add('hidden');
  els.removeBgBtn.classList.remove('hidden');
  els.addModal.classList.remove('hidden');
}

function closeAddModal() {
  els.addModal.classList.add('hidden');
}

// Lazy-loaded AI background removal module
let imglyBgRemovalPromise = null;
function loadBgRemovalModule() {
  if (!imglyBgRemovalPromise) {
    imglyBgRemovalPromise = import('https://esm.sh/@imgly/background-removal@1.5.5');
  }
  return imglyBgRemovalPromise;
}

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

async function runBackgroundRemoval() {
  if (!state.originalImageDataUrl || state.isRemovingBg) return;
  state.isRemovingBg = true;
  els.bgRemovingStatus.textContent = 'Se elimină fundalul cu AI...';
  els.bgRemovingOverlay.classList.remove('hidden');
  els.removeBgBtn.disabled = true;

  try {
    const mod = await loadBgRemovalModule();
    const removeBackground = mod.removeBackground || mod.default;
    const blob = await removeBackground(state.originalImageDataUrl, {
      progress: (key, current, total) => {
        if (total > 0) {
          const pct = Math.min(100, Math.round((current / total) * 100));
          els.bgRemovingStatus.textContent =
            key.includes('fetch') ? `Se încarcă modelul AI (${pct}%)...` : `Se decupează haina (${pct}%)...`;
        }
      },
    });
    let cutoutDataUrl = await blobToDataUrl(blob);
    if (els.autoCropCheckbox.checked) {
      cutoutDataUrl = await trimTransparentPixels(cutoutDataUrl);
    }
    state.pendingImageDataUrl = cutoutDataUrl;
    els.uploadPreviewImg.src = cutoutDataUrl;
    els.restoreOriginalBtn.classList.remove('hidden');
    els.removeBgBtn.classList.add('hidden');
    showToast('Fundalul a fost eliminat cu succes!');
  } catch (err) {
    console.error('Eroare la eliminarea fundalului:', err);
    showToast('Nu am putut elimina fundalul automat. Am păstrat poza originală.');
  } finally {
    state.isRemovingBg = false;
    els.bgRemovingOverlay.classList.add('hidden');
    els.removeBgBtn.disabled = false;
  }
}

async function handleSelectedFile(file) {
  if (!file || !file.type.startsWith('image/')) {
    showToast('Te rog alege o imagine validă.');
    return;
  }
  try {
    const dataUrl = await compressImage(file);
    state.originalImageDataUrl = dataUrl;
    state.pendingImageDataUrl = dataUrl;
    els.uploadPreviewImg.src = dataUrl;
    els.uploadPrompt.classList.add('hidden');
    els.uploadPreviewWrap.classList.remove('hidden');
    els.restoreOriginalBtn.classList.add('hidden');
    els.removeBgBtn.classList.remove('hidden');

    if (els.autoRemoveBgCheckbox.checked) {
      await runBackgroundRemoval();
    }
  } catch (err) {
    console.error(err);
    showToast('Nu am putut procesa imaginea.');
  }
}

// Demo items generator (clean SVG illustrations so user can test immediately)
function makeSvgDataUrl(bg, shapeSvg) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240">
    <rect width="240" height="240" rx="24" fill="${bg}"/>
    ${shapeSvg}
  </svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

async function loadDemoItems() {
  const demos = [
    {
      name: 'Tricou Alb Basic',
      category: 'topuri',
      season: 'vara',
      color: 'Alb',
      image: makeSvgDataUrl(
        '#f4f1ec',
        `<path d="M72 56 L95 48 Q120 64 145 48 L168 56 L196 86 L176 112 L162 100 L162 192 L78 192 L78 100 L64 112 L44 86 Z" fill="#ffffff" stroke="#d6cfc4" stroke-width="4"/>`
      ),
    },
    {
      name: 'Cămașă Bej Oversized',
      category: 'topuri',
      season: 'primavara',
      color: 'Bej',
      image: makeSvgDataUrl(
        '#f7f3ed',
        `<path d="M74 52 L102 44 L120 68 L138 44 L166 52 L194 92 L176 114 L162 102 L162 194 L78 194 L78 102 L64 114 L46 92 Z" fill="#e6d5bf" stroke="#c7b299" stroke-width="4"/><line x1="120" y1="68" x2="120" y2="194" stroke="#b89f82" stroke-width="3"/>`
      ),
    },
    {
      name: 'Blugi Denim Albastru',
      category: 'pantaloni',
      season: 'all',
      color: 'Albastru',
      image: makeSvgDataUrl(
        '#eef2f6',
        `<path d="M76 44 L164 44 L172 198 L134 198 L120 112 L106 198 L68 198 Z" fill="#4a6fa5" stroke="#36537d" stroke-width="4"/>`
      ),
    },
    {
      name: 'Pantaloni Negri Eleganți',
      category: 'pantaloni',
      season: 'toamna',
      color: 'Negru',
      image: makeSvgDataUrl(
        '#f2f1ef',
        `<path d="M78 44 L162 44 L168 198 L132 198 L120 114 L108 198 L72 198 Z" fill="#292524" stroke="#1c1917" stroke-width="4"/>`
      ),
    },
    {
      name: 'Geacă de Piele Neagră',
      category: 'jachete',
      season: 'toamna',
      color: 'Negru',
      image: makeSvgDataUrl(
        '#f3f1ee',
        `<path d="M68 50 L100 44 L120 74 L140 44 L172 50 L200 104 L178 122 L166 106 L166 194 L74 194 L74 106 L62 122 L40 104 Z" fill="#33302e" stroke="#1c1917" stroke-width="4"/><line x1="120" y1="74" x2="120" y2="194" stroke="#78716c" stroke-width="3"/>`
      ),
    },
    {
      name: 'Rochie Terracotta Midi',
      category: 'rochii',
      season: 'vara',
      color: 'Terracotta',
      image: makeSvgDataUrl(
        '#fdf2ee',
        `<path d="M92 48 L104 48 L120 68 L136 48 L148 48 L156 102 L182 196 L58 196 L84 102 Z" fill="#c25934" stroke="#9a4224" stroke-width="4"/>`
      ),
    },
    {
      name: 'Adidași Albi',
      category: 'incaltaminte',
      season: 'all',
      color: 'Alb',
      image: makeSvgDataUrl(
        '#f4f1ec',
        `<path d="M46 146 L76 114 L112 128 L166 138 Q194 142 194 164 L46 164 Z" fill="#ffffff" stroke="#a8a29e" stroke-width="4"/><rect x="44" y="162" width="152" height="14" rx="6" fill="#e7e2da"/>`
      ),
    },
    {
      name: 'Geantă Minimalistă Maro',
      category: 'accesorii',
      season: 'all',
      color: 'Maro',
      image: makeSvgDataUrl(
        '#f7f3ed',
        `<path d="M90 96 C90 60 150 60 150 96" fill="none" stroke="#7c4a2d" stroke-width="7"/><rect x="64" y="96" width="112" height="92" rx="14" fill="#9c613f" stroke="#7c4a2d" stroke-width="4"/>`
      ),
    },
  ];

  for (const d of demos) {
    await GarderobaDB.saveClothing({
      id: uid('cloth'),
      ...d,
      favorite: false,
      createdAt: Date.now() + Math.floor(Math.random() * 1000),
    });
  }

  state.clothes = await GarderobaDB.getAllClothes();
  renderWardrobe();
  showToast('Am încărcat 8 piese demo în garderobă!');
}

function escapeHtml(str = '') {
  return str.replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
}

// Event Listeners
function bindEvents() {
  els.navTabs.forEach((tab) => {
    tab.addEventListener('click', () => switchView(tab.dataset.view));
  });

  document.getElementById('open-add-modal-btn').addEventListener('click', openAddModal);
  document.getElementById('empty-add-btn').addEventListener('click', openAddModal);
  document.getElementById('close-add-modal-btn').addEventListener('click', closeAddModal);
  document.getElementById('cancel-add-btn').addEventListener('click', closeAddModal);
  document.getElementById('load-demo-btn').addEventListener('click', loadDemoItems);
  document.getElementById('go-to-builder-btn').addEventListener('click', () => switchView('builder'));

  els.addModal.addEventListener('click', (e) => {
    if (e.target === els.addModal) closeAddModal();
  });

  // Upload zone
  const cameraInput = document.getElementById('item-camera-input');
  const takePhotoBtn = document.getElementById('take-photo-btn');
  takePhotoBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    cameraInput.click();
  });
  cameraInput.addEventListener('change', (e) => {
    if (e.target.files?.[0]) handleSelectedFile(e.target.files[0]);
    cameraInput.value = '';
  });

  els.uploadZone.addEventListener('click', (e) => {
    if (
      e.target.closest('#take-photo-btn') ||
      e.target.closest('#remove-bg-btn') ||
      e.target.closest('#auto-crop-btn') ||
      e.target.closest('#manual-crop-btn') ||
      e.target.closest('#restore-original-btn')
    )
      return;
    if (e.target.id === 'change-photo-btn' || !state.pendingImageDataUrl) {
      els.itemImageInput.click();
    }
  });
  els.removeBgBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    runBackgroundRemoval();
  });
  els.autoCropBtn.addEventListener('click', async (e) => {
    e.stopPropagation();
    if (!state.pendingImageDataUrl) return;
    const trimmed = await trimTransparentPixels(state.pendingImageDataUrl);
    state.pendingImageDataUrl = trimmed;
    els.uploadPreviewImg.src = trimmed;
    els.restoreOriginalBtn.classList.remove('hidden');
    showToast('Auto-Crop aplicat!');
  });
  els.restoreOriginalBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (!state.originalImageDataUrl) return;
    state.pendingImageDataUrl = state.originalImageDataUrl;
    els.uploadPreviewImg.src = state.originalImageDataUrl;
    els.restoreOriginalBtn.classList.add('hidden');
    els.removeBgBtn.classList.remove('hidden');
  });
  els.itemImageInput.addEventListener('change', (e) => {
    if (e.target.files?.[0]) handleSelectedFile(e.target.files[0]);
  });
  els.uploadZone.addEventListener('dragover', (e) => {
    e.preventDefault();
    els.uploadZone.classList.add('dragover');
  });
  els.uploadZone.addEventListener('dragleave', () => {
    els.uploadZone.classList.remove('dragover');
  });
  els.uploadZone.addEventListener('drop', (e) => {
    e.preventDefault();
    els.uploadZone.classList.remove('dragover');
    if (e.dataTransfer.files?.[0]) handleSelectedFile(e.dataTransfer.files[0]);
  });

  // Add item form submit
  els.addItemForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (state.isRemovingBg) {
      showToast('Așteaptă puțin, se elimină fundalul...');
      return;
    }
    if (!state.pendingImageDataUrl) {
      showToast('Te rog încarcă o poză cu haina.');
      return;
    }
    const existing = state.editingClothingId ? state.clothes.find((c) => c.id === state.editingClothingId) : null;
    const dominantColor = await extractDominantColor(state.pendingImageDataUrl);
    const item = {
      id: existing ? existing.id : uid('cloth'),
      name: els.itemNameInput.value.trim(),
      category: els.itemCategoryInput.value,
      season: els.itemSeasonInput.value,
      style: els.itemStyleInput.value,
      color: els.itemColorInput.value.trim(),
      dominantColor,
      image: state.pendingImageDataUrl,
      favorite: existing ? existing.favorite : false,
      createdAt: existing ? existing.createdAt : Date.now(),
    };

    await GarderobaDB.saveClothing(item);
    state.clothes = await GarderobaDB.getAllClothes();
    state.editingClothingId = null;
    closeAddModal();
    renderWardrobe();
    if (state.activeView === 'builder') renderBuilderPicker();
    showToast(existing ? `„${item.name}” a fost actualizat!` : `„${item.name}” a fost adăugat în garderobă!`);
  });

  // Wardrobe filters
  els.categoryFilters.addEventListener('click', (e) => {
    const chip = e.target.closest('.chip');
    if (!chip) return;
    state.filters.category = chip.dataset.category;
    els.categoryFilters.querySelectorAll('.chip').forEach((c) => c.classList.toggle('active', c === chip));
    renderWardrobe();
  });

  els.seasonFilter.addEventListener('change', (e) => {
    state.filters.season = e.target.value;
    renderWardrobe();
  });

  els.wardrobeSearch.addEventListener('input', (e) => {
    state.filters.search = e.target.value;
    renderWardrobe();
  });

  els.favFilterBtn.addEventListener('click', () => {
    state.filters.onlyFavorites = !state.filters.onlyFavorites;
    els.favFilterBtn.setAttribute('aria-pressed', String(state.filters.onlyFavorites));
    renderWardrobe();
  });

  // Wardrobe card actions
  els.wardrobeGrid.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const card = btn.closest('.item-card');
    const id = card?.dataset.id;
    const item = state.clothes.find((c) => c.id === id);
    if (!item) return;

    if (btn.dataset.action === 'fav') {
      item.favorite = !item.favorite;
      await GarderobaDB.saveClothing(item);
      renderWardrobe();
    } else if (btn.dataset.action === 'edit') {
      openEditModal(item);
    } else if (btn.dataset.action === 'delete') {
      await GarderobaDB.deleteClothing(id);
      state.clothes = state.clothes.filter((c) => c.id !== id);
      state.canvasItems = state.canvasItems.filter((ci) => ci.clothingId !== id);
      renderWardrobe();
      showToast('Piesa a fost ștearsă.');
    }
  });

  // Builder events
  els.builderCategoryFilter.addEventListener('change', (e) => {
    state.builderCategory = e.target.value;
    renderBuilderPicker();
  });

  els.builderItemsList.addEventListener('click', (e) => {
    const btn = e.target.closest('.picker-item');
    if (!btn) return;
    addItemToCanvas(btn.dataset.clothingId);
  });

  els.outfitCanvas.addEventListener('pointerdown', (e) => {
    if (e.target === els.outfitCanvas) {
      state.selectedCanvasUid = null;
      els.outfitCanvas.querySelectorAll('.canvas-item').forEach((n) => n.classList.remove('selected'));
      updateSelectedBar();
    }
  });

  const selectedBar = document.getElementById('canvas-selected-bar');
  let barDragging = false;
  let barStartX = 0;
  let barStartY = 0;
  let barOrigLeft = 0;
  let barOrigTop = 0;

  selectedBar.addEventListener('pointerdown', (e) => {
    if (e.target.closest('.canvas-ctrl-btn')) return;
    e.stopPropagation();
    const canvasRect = els.outfitCanvas.getBoundingClientRect();
    const barRect = selectedBar.getBoundingClientRect();
    barDragging = true;
    barStartX = e.clientX;
    barStartY = e.clientY;
    barOrigLeft = barRect.left - canvasRect.left;
    barOrigTop = barRect.top - canvasRect.top;
    selectedBar.style.right = 'auto';
    selectedBar.style.left = `${barOrigLeft}px`;
    selectedBar.style.top = `${barOrigTop}px`;
    selectedBar.setPointerCapture(e.pointerId);
  });

  selectedBar.addEventListener('pointermove', (e) => {
    if (!barDragging) return;
    const canvasRect = els.outfitCanvas.getBoundingClientRect();
    const barRect = selectedBar.getBoundingClientRect();
    const newLeft = Math.max(6, Math.min(canvasRect.width - barRect.width - 6, barOrigLeft + (e.clientX - barStartX)));
    const newTop = Math.max(6, Math.min(canvasRect.height - barRect.height - 6, barOrigTop + (e.clientY - barStartY)));
    selectedBar.style.left = `${newLeft}px`;
    selectedBar.style.top = `${newTop}px`;
  });

  selectedBar.addEventListener('pointerup', () => {
    barDragging = false;
  });

  const toggleBarMinBtn = document.getElementById('toggle-bar-minimize-btn');
  toggleBarMinBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const isMin = selectedBar.classList.toggle('minimized');
    toggleBarMinBtn.textContent = isMin ? '⚙' : '▾';
  });

  selectedBar.addEventListener('click', (e) => {
    const btn = e.target.closest('.canvas-ctrl-btn');
    if (!btn) return;
    e.stopPropagation();
    const ci = state.canvasItems.find((it) => it.uid === state.selectedCanvasUid);
    if (!ci) return;
    const action = btn.dataset.ctrl;
    if (action === 'bigger') {
      ci.width = Math.min(460, ci.width + 28);
      ci.height = Math.min(460, ci.height + 28);
    } else if (action === 'smaller') {
      ci.width = Math.max(80, ci.width - 28);
      ci.height = Math.max(80, ci.height - 28);
    } else if (action === 'front') {
      const maxZ = state.canvasItems.reduce((m, it) => Math.max(m, it.zIndex || 1), 0);
      ci.zIndex = maxZ + 1;
    } else if (action === 'back') {
      const minZ = state.canvasItems.reduce((m, it) => Math.min(m, it.zIndex || 1), 1);
      ci.zIndex = Math.max(1, minZ - 1);
    } else if (action === 'remove') {
      state.canvasItems = state.canvasItems.filter((it) => it.uid !== ci.uid);
      state.selectedCanvasUid = null;
    }
    renderCanvas();
  });

  document.getElementById('randomize-outfit-btn').addEventListener('click', randomizeOutfit);

  // Swipe Mode (Tinder for Outfits)
  const swipeModal = document.getElementById('swipe-modal');
  const swipeStage = document.getElementById('swipe-stage');
  const swipeTags = document.getElementById('swipe-items-tags');
  let currentSwipeCombo = [];
  let rejectedSwipeKeys = new Set(JSON.parse(localStorage.getItem('garderoba_rejected_swipes') || '[]'));

  function getComboKey(combo) {
    return combo
      .map((c) => c.id)
      .sort()
      .join('|');
  }

  function buildRandomSwipeCombo() {
    const byCat = (cat) => state.clothes.filter((c) => c.category === cat);
    const pick = (arr) => (arr.length ? arr[Math.floor(Math.random() * arr.length)] : null);
    const combo = [];

    const dresses = byCat('rochii');
    const tops = byCat('topuri');
    const bottoms = byCat('pantaloni');
    const jackets = byCat('jachete');
    const shoes = state.clothes.filter((c) => ['adidasi', 'pantofi', 'incaltaminte'].includes(c.category));
    const accessories = byCat('accesorii');

    const useDress = dresses.length > 0 && (tops.length === 0 || bottoms.length === 0 || Math.random() < 0.35);
    if (useDress) {
      const d = pick(dresses);
      if (d) combo.push(d);
    } else {
      const t = pick(tops);
      const b = pick(bottoms);
      if (t) combo.push(t);
      if (b) combo.push(b);
    }
    if (jackets.length && Math.random() < 0.55) combo.push(pick(jackets));
    const s = pick(shoes);
    if (s) combo.push(s);
    if (accessories.length && Math.random() < 0.55) combo.push(pick(accessories));

    if (combo.length === 0 && state.clothes.length > 0) {
      combo.push(pick(state.clothes));
    }
    return combo.filter(Boolean);
  }

  function rejectAndNextSwipe() {
    if (currentSwipeCombo.length > 0) {
      rejectedSwipeKeys.add(getComboKey(currentSwipeCombo));
      localStorage.setItem('garderoba_rejected_swipes', JSON.stringify([...rejectedSwipeKeys]));
    }
    generateSwipeCombo();
  }

  function generateSwipeCombo() {
    const prevKey = currentSwipeCombo.length ? getComboKey(currentSwipeCombo) : '';
    let candidate = [];
    let found = false;

    for (let attempt = 0; attempt < 50; attempt++) {
      candidate = buildRandomSwipeCombo();
      const key = getComboKey(candidate);
      if (key && !rejectedSwipeKeys.has(key) && key !== prevKey) {
        found = true;
        break;
      }
    }

    if (!found) {
      currentSwipeCombo = [];
      swipeStage.innerHTML = `<div style="text-align:center; padding:1.5rem;">
        <p class="muted" style="margin-bottom:0.75rem;">Ai parcurs toate combinațiile noi disponibile!</p>
        <button type="button" class="btn btn-secondary btn-sm" id="reset-swipes-btn">Resetează combinațiile respinse</button>
      </div>`;
      swipeTags.innerHTML = '';
      const resetBtn = document.getElementById('reset-swipes-btn');
      if (resetBtn) {
        resetBtn.addEventListener('click', () => {
          rejectedSwipeKeys.clear();
          localStorage.removeItem('garderoba_rejected_swipes');
          generateSwipeCombo();
        });
      }
      return;
    }

    currentSwipeCombo = candidate;

    swipeStage.innerHTML = currentSwipeCombo
      .map(
        (c) => `
        <div class="swipe-piece" title="${escapeHtml(c.name)}">
          <img src="${c.image}" alt="${escapeHtml(c.name)}" />
        </div>
      `
      )
      .join('');
    swipeTags.innerHTML = currentSwipeCombo.map((c) => `<span class="tag">${escapeHtml(c.name)}</span>`).join('');
  }

  async function saveSwipeCombo() {
    if (currentSwipeCombo.length === 0) return;
    const cw = 640;
    const ch = 640;
    const centerX = cw / 2;
    const items = currentSwipeCombo.map((c, idx) => {
      let x = centerX - 108;
      let y = 18;
      let w = 215;
      let h = 205;
      let z = idx + 1;
      if (c.category === 'topuri') {
        z = 2;
      } else if (c.category === 'pantaloni') {
        y = 222;
        h = 265;
        z = 1;
      } else if (c.category === 'rochii') {
        x = centerX - 110;
        y = 35;
        w = 220;
        h = 320;
        z = 2;
      } else if (c.category === 'jachete') {
        x = centerX + 95;
        y = 30;
        w = 200;
        h = 205;
        z = 3;
      } else if (['adidasi', 'pantofi', 'incaltaminte'].includes(c.category)) {
        x = centerX - 75;
        y = 495;
        w = 150;
        h = 115;
        z = 2;
      } else if (c.category === 'accesorii') {
        x = 35;
        y = 55;
        w = 120;
        h = 120;
        z = 4;
      }
      return { uid: uid('ci'), clothingId: c.id, x, y, width: w, height: h, zIndex: z };
    });

    const outfit = {
      id: uid('outfit'),
      name: `Swipe Outfit #${state.outfits.length + 1}`,
      occasion: 'Casual',
      season: 'all',
      canvasWidth: cw,
      canvasHeight: ch,
      items,
      createdAt: Date.now(),
    };
    await GarderobaDB.saveOutfit(outfit);
    state.outfits = await GarderobaDB.getAllOutfits();
    els.outfitsCount.textContent = state.outfits.length;
    showToast(`Salvat: ${outfit.name}! ❤️`);
    generateSwipeCombo();
  }

  document.getElementById('swipe-mode-btn').addEventListener('click', () => {
    if (state.clothes.length < 2) {
      showToast('Adaugă cel puțin 2 haine în garderobă pentru Mod Swipe!');
      return;
    }
    generateSwipeCombo();
    swipeModal.classList.remove('hidden');
  });

  document.getElementById('close-swipe-modal-btn').addEventListener('click', () => swipeModal.classList.add('hidden'));
  swipeModal.addEventListener('click', (e) => {
    if (e.target === swipeModal) swipeModal.classList.add('hidden');
  });
  document.getElementById('swipe-skip-btn').addEventListener('click', rejectAndNextSwipe);
  document.getElementById('swipe-like-btn').addEventListener('click', saveSwipeCombo);

  // Real touch swipe gestures on #swipe-stage
  let swipeStartX = 0;
  let swipeDx = 0;
  let isSwiping = false;

  swipeStage.addEventListener(
    'touchstart',
    (e) => {
      if (!e.touches.length) return;
      isSwiping = true;
      swipeStartX = e.touches[0].clientX;
      swipeDx = 0;
      swipeStage.classList.add('swiping');
    },
    { passive: true }
  );

  swipeStage.addEventListener(
    'touchmove',
    (e) => {
      if (!isSwiping || !e.touches.length) return;
      swipeDx = e.touches[0].clientX - swipeStartX;
      swipeStage.style.transform = `translateX(${swipeDx}px) rotate(${swipeDx * 0.045}deg)`;
      swipeStage.classList.toggle('swipe-right-hint', swipeDx > 40);
      swipeStage.classList.toggle('swipe-left-hint', swipeDx < -40);
    },
    { passive: true }
  );

  swipeStage.addEventListener('touchend', () => {
    if (!isSwiping) return;
    isSwiping = false;
    swipeStage.classList.remove('swiping', 'swipe-right-hint', 'swipe-left-hint');
    if (swipeDx > 75) {
      swipeStage.style.transform = 'translateX(120%) rotate(14deg)';
      swipeStage.style.opacity = '0';
      setTimeout(() => {
        swipeStage.style.transform = '';
        swipeStage.style.opacity = '';
        saveSwipeCombo();
      }, 180);
    } else if (swipeDx < -75) {
      swipeStage.style.transform = 'translateX(-120%) rotate(-14deg)';
      swipeStage.style.opacity = '0';
      setTimeout(() => {
        swipeStage.style.transform = '';
        swipeStage.style.opacity = '';
        rejectAndNextSwipe();
      }, 180);
    } else {
      swipeStage.style.transform = '';
    }
  });

  document.addEventListener('keydown', (e) => {
    if (swipeModal.classList.contains('hidden')) return;
    if (e.key === 'ArrowLeft') rejectAndNextSwipe();
    else if (e.key === 'ArrowRight') saveSwipeCombo();
    else if (e.key === 'Escape') swipeModal.classList.add('hidden');
  });
  document.getElementById('clear-canvas-btn').addEventListener('click', () => {
    state.canvasItems = [];
    state.selectedCanvasUid = null;
    state.editingOutfitId = null;
    els.outfitNameInput.value = '';
    renderCanvas();
  });
  document.getElementById('save-outfit-btn').addEventListener('click', saveCurrentOutfit);

  // Outfits view events
  els.outfitsOccasionFilter.addEventListener('change', (e) => {
    state.outfitsOccasion = e.target.value;
    renderOutfits();
  });

  els.outfitsGrid.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const card = btn.closest('.outfit-card');
    const id = card?.dataset.outfitId;
    const outfit = state.outfits.find((o) => o.id === id);
    if (!outfit) return;

    if (btn.dataset.action === 'view-photo') {
      openOutfitPhotoModal(outfit);
    } else if (btn.dataset.action === 'delete-outfit') {
      await GarderobaDB.deleteOutfit(id);
      state.outfits = state.outfits.filter((o) => o.id !== id);
      renderOutfits();
      showToast('Outfit-ul a fost șters.');
    } else if (btn.dataset.action === 'edit-outfit') {
      state.editingOutfitId = outfit.id;
      state.canvasItems = outfit.items.map((it) => ({ ...it }));
      state.selectedCanvasUid = null;
      els.outfitNameInput.value = outfit.name;
      els.outfitOccasionInput.value = outfit.occasion;
      els.outfitSeasonInput.value = outfit.season || 'all';
      switchView('builder');
    }
  });
}

// Init
async function init() {
  bindEvents();
  bindColorMatcherAndBatch();
  bindManualCrop();
  try {
    state.clothes = await GarderobaDB.getAllClothes();
    state.outfits = await GarderobaDB.getAllOutfits();
  } catch (err) {
    console.error('Eroare la încărcarea bazei de date:', err);
  }
  els.outfitsCount.textContent = state.outfits.length;
  renderWardrobe();
}

// ==========================================
// COLOR MATCHER (ASISTENT DE CULORI)
// ==========================================
function rgbToHsl(r, g, b) {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  let h = 0;
  let s = 0;
  const l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
    else if (max === g) h = ((b - r) / d + 2) / 6;
    else h = ((r - g) / d + 4) / 6;
  }
  return { h: Math.round(h * 360), s: Math.round(s * 100), l: Math.round(l * 100) };
}

function extractDominantColor(dataUrl) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const size = 48;
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, size, size);
      const { data } = ctx.getImageData(0, 0, size, size);
      let rSum = 0,
        gSum = 0,
        bSum = 0,
        count = 0;
      for (let i = 0; i < data.length; i += 4) {
        if (data[i + 3] < 120) continue; // skip transparent pixels
        rSum += data[i];
        gSum += data[i + 1];
        bSum += data[i + 2];
        count++;
      }
      if (count === 0) {
        resolve({ hex: '#888888', hsl: { h: 0, s: 0, l: 53 } });
        return;
      }
      const r = Math.round(rSum / count);
      const g = Math.round(gSum / count);
      const b = Math.round(bSum / count);
      const hex = `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
      resolve({ hex, hsl: rgbToHsl(r, g, b) });
    };
    img.onerror = () => resolve({ hex: '#888888', hsl: { h: 0, s: 0, l: 53 } });
    img.src = dataUrl;
  });
}

function isNeutral(hsl) {
  return hsl.s < 18 || hsl.l < 16 || hsl.l > 88;
}

function getColorHarmony(hslA, hslB) {
  if (isNeutral(hslA) || isNeutral(hslB)) return { label: 'Neutru', type: 'neutral', score: 3 };
  const diff = Math.abs(hslA.h - hslB.h);
  const hueDist = Math.min(diff, 360 - diff);
  if (hueDist <= 45 || (hueDist >= 150 && hueDist <= 210)) {
    return { label: 'Se potrivește', type: 'good', score: 5 };
  }
  return { label: 'Nepotrivire', type: 'bad', score: 1 };
}

function bindColorMatcherAndBatch() {
  const colorMatcherBtn = document.getElementById('color-matcher-btn');
  const colorBanner = document.getElementById('color-match-banner');
  const colorSwatch = document.getElementById('color-match-swatch');
  const colorText = document.getElementById('color-match-text');
  const clearColorBtn = document.getElementById('clear-color-match-btn');

  colorMatcherBtn.addEventListener('click', async () => {
    const selectedCanvasItem = state.canvasItems.find((ci) => ci.uid === state.selectedCanvasUid) || state.canvasItems[0];
    if (!selectedCanvasItem) {
      showToast('Selectează mai întâi o haină pe planșă pentru a găsi potriviri de culoare!');
      return;
    }
    const target = state.clothes.find((c) => c.id === selectedCanvasItem.clothingId);
    if (!target) return;

    const targetColor = target.dominantColor || (await extractDominantColor(target.image));
    target.dominantColor = targetColor;

    state.colorMatchTargetId = target.id;
    state.colorMatchMap = new Map();

    const compatibleCats = {
      topuri: ['pantaloni', 'jachete', 'adidasi', 'pantofi', 'incaltaminte', 'accesorii'],
      pantaloni: ['topuri', 'jachete', 'adidasi', 'pantofi', 'incaltaminte', 'accesorii'],
      rochii: ['jachete', 'pantofi', 'adidasi', 'incaltaminte', 'accesorii'],
      jachete: ['topuri', 'pantaloni', 'rochii', 'adidasi', 'pantofi', 'incaltaminte', 'accesorii'],
      adidasi: ['topuri', 'pantaloni', 'jachete', 'accesorii'],
      pantofi: ['topuri', 'pantaloni', 'rochii', 'jachete', 'accesorii'],
      incaltaminte: ['topuri', 'pantaloni', 'rochii', 'jachete', 'accesorii'],
      accesorii: ['topuri', 'pantaloni', 'rochii', 'jachete', 'adidasi', 'pantofi', 'incaltaminte'],
    };
    const allowedCats = compatibleCats[target.category] || Object.keys(CATEGORY_LABELS);

    const targetStyle = inferItemStyle(target);

    for (const item of state.clothes) {
      if (item.id === target.id) continue;
      if (!allowedCats.includes(item.category)) continue;
      const itemStyle = inferItemStyle(item);
      if (!areStylesCompatible(targetStyle, itemStyle)) {
        state.colorMatchMap.set(item.id, { label: 'Nepotrivire (stil)', type: 'bad', score: 0 });
        continue;
      }
      const itemColor = item.dominantColor || (await extractDominantColor(item.image));
      item.dominantColor = itemColor;
      const harmony = getColorHarmony(targetColor.hsl, itemColor.hsl);
      if (harmony) state.colorMatchMap.set(item.id, harmony);
    }

    colorSwatch.style.backgroundColor = targetColor.hex;
    colorText.textContent = `Se potrivesc cu: ${target.name}`;
    colorBanner.classList.remove('hidden');
    renderBuilderPicker();
    showToast(`Am găsit ${state.colorMatchMap.size} piese compatibile cromatic!`);
  });

  clearColorBtn.addEventListener('click', () => {
    state.colorMatchTargetId = null;
    state.colorMatchMap.clear();
    colorBanner.classList.add('hidden');
    renderBuilderPicker();
  });

  // ==========================================
  // BATCH UPLOAD (ÎNCĂRCARE MULTIPLĂ)
  // ==========================================
  const batchModal = document.getElementById('batch-modal');
  const batchUploadZone = document.getElementById('batch-upload-zone');
  const batchFilesInput = document.getElementById('batch-files-input');
  const batchList = document.getElementById('batch-list');
  const batchRemoveBgCheckbox = document.getElementById('batch-remove-bg-checkbox');
  const saveBatchBtn = document.getElementById('save-batch-btn');
  let batchQueue = [];

  function renderBatchList() {
    saveBatchBtn.disabled = batchQueue.length === 0;
    saveBatchBtn.textContent = `Salvează toate (${batchQueue.length})`;
    batchList.innerHTML = batchQueue
      .map(
        (entry, idx) => `
        <div class="batch-row" data-idx="${idx}">
          <img src="${entry.dataUrl}" alt="" />
          <div class="batch-row-fields">
            <input type="text" class="batch-name-input" value="${escapeHtml(entry.name)}" placeholder="Nume piesă *" />
            <select class="batch-cat-select" aria-label="Categorie">
              <option value="topuri" ${entry.category === 'topuri' ? 'selected' : ''}>Tricouri & Topuri</option>
              <option value="pantaloni" ${entry.category === 'pantaloni' ? 'selected' : ''}>Pantaloni & Fuste</option>
              <option value="rochii" ${entry.category === 'rochii' ? 'selected' : ''}>Rochii</option>
              <option value="jachete" ${entry.category === 'jachete' ? 'selected' : ''}>Jachete</option>
              <option value="adidasi" ${entry.category === 'adidasi' ? 'selected' : ''}>Adidași</option>
              <option value="pantofi" ${entry.category === 'pantofi' ? 'selected' : ''}>Pantofi</option>
              <option value="accesorii" ${entry.category === 'accesorii' ? 'selected' : ''}>Accesorii</option>
            </select>
            <select class="batch-season-select" aria-label="Sezon">
              <option value="all" ${entry.season === 'all' ? 'selected' : ''}>Toate sezoanele</option>
              <option value="primavara" ${entry.season === 'primavara' ? 'selected' : ''}>Primăvară</option>
              <option value="vara" ${entry.season === 'vara' ? 'selected' : ''}>Vară</option>
              <option value="toamna" ${entry.season === 'toamna' ? 'selected' : ''}>Toamnă</option>
              <option value="iarna" ${entry.season === 'iarna' ? 'selected' : ''}>Iarnă</option>
            </select>
            <input type="text" class="batch-color-input" value="${escapeHtml(entry.color)}" placeholder="Culoare (opțional)" />
          </div>
          <button type="button" class="icon-btn batch-remove-btn" title="Elimină">&times;</button>
        </div>
      `
      )
      .join('');
  }

  async function addBatchFiles(fileList) {
    const files = Array.from(fileList).filter((f) => f.type.startsWith('image/'));
    for (const file of files) {
      const dataUrl = await compressImage(file);
      const cleanName = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ');
      batchQueue.push({ name: cleanName || 'Haină nouă', category: 'topuri', season: 'all', color: '', dataUrl });
    }
    renderBatchList();
  }

  document.getElementById('open-batch-modal-btn').addEventListener('click', () => {
    batchQueue = [];
    renderBatchList();
    batchModal.classList.remove('hidden');
  });
  document.getElementById('close-batch-modal-btn').addEventListener('click', () => batchModal.classList.add('hidden'));
  document.getElementById('cancel-batch-btn').addEventListener('click', () => batchModal.classList.add('hidden'));
  batchModal.addEventListener('click', (e) => {
    if (e.target === batchModal) batchModal.classList.add('hidden');
  });

  batchUploadZone.addEventListener('click', () => batchFilesInput.click());
  batchFilesInput.addEventListener('change', (e) => {
    if (e.target.files?.length) addBatchFiles(e.target.files);
    batchFilesInput.value = '';
  });
  batchUploadZone.addEventListener('dragover', (e) => {
    e.preventDefault();
    batchUploadZone.classList.add('dragover');
  });
  batchUploadZone.addEventListener('dragleave', () => batchUploadZone.classList.remove('dragover'));
  batchUploadZone.addEventListener('drop', (e) => {
    e.preventDefault();
    batchUploadZone.classList.remove('dragover');
    if (e.dataTransfer.files?.length) addBatchFiles(e.dataTransfer.files);
  });

  batchList.addEventListener('input', (e) => {
    const row = e.target.closest('.batch-row');
    if (!row) return;
    const idx = Number(row.dataset.idx);
    if (e.target.classList.contains('batch-name-input')) batchQueue[idx].name = e.target.value;
    if (e.target.classList.contains('batch-color-input')) batchQueue[idx].color = e.target.value;
  });
  batchList.addEventListener('change', (e) => {
    const row = e.target.closest('.batch-row');
    if (!row) return;
    const idx = Number(row.dataset.idx);
    if (e.target.classList.contains('batch-cat-select')) batchQueue[idx].category = e.target.value;
    if (e.target.classList.contains('batch-season-select')) batchQueue[idx].season = e.target.value;
  });
  batchList.addEventListener('click', (e) => {
    const btn = e.target.closest('.batch-remove-btn');
    if (!btn) return;
    const idx = Number(btn.closest('.batch-row').dataset.idx);
    batchQueue.splice(idx, 1);
    renderBatchList();
  });

  saveBatchBtn.addEventListener('click', async () => {
    if (batchQueue.length === 0) return;
    saveBatchBtn.disabled = true;
    const shouldRemoveBg = batchRemoveBgCheckbox.checked;
    let removeBgFn = null;
    if (shouldRemoveBg) {
      try {
        saveBatchBtn.textContent = 'Se încarcă AI...';
        const mod = await loadBgRemovalModule();
        removeBgFn = mod.removeBackground || mod.default;
      } catch (err) {
        console.error(err);
      }
    }

    for (let i = 0; i < batchQueue.length; i++) {
      const entry = batchQueue[i];
      saveBatchBtn.textContent = `Se procesează ${i + 1}/${batchQueue.length}...`;
      let finalImg = entry.dataUrl;
      if (removeBgFn) {
        try {
          const blob = await removeBgFn(entry.dataUrl);
          finalImg = await blobToDataUrl(blob);
        } catch (err) {
          console.error('Skip bg removal for item:', err);
        }
      }
      const dominantColor = await extractDominantColor(finalImg);
      await GarderobaDB.saveClothing({
        id: uid('cloth'),
        name: entry.name.trim() || `Haină ${i + 1}`,
        category: entry.category,
        season: entry.season || 'all',
        color: (entry.color || '').trim(),
        dominantColor,
        image: finalImg,
        favorite: false,
        createdAt: Date.now() + i,
      });
    }

    state.clothes = await GarderobaDB.getAllClothes();
    batchModal.classList.add('hidden');
    renderWardrobe();
    if (state.activeView === 'builder') renderBuilderPicker();
    showToast(`Am adăugat ${batchQueue.length} haine în garderobă!`);
  });
}

function bindManualCrop() {
  const cropModal = document.getElementById('crop-modal');
  const cropStage = document.getElementById('crop-stage');
  const cropImg = document.getElementById('crop-source-img');
  const cropSelection = document.getElementById('crop-selection');
  const applyBtn = document.getElementById('apply-crop-btn');

  let drawing = false;
  let startX = 0;
  let startY = 0;
  let rectSel = null;

  function openCropModal() {
    if (!state.pendingImageDataUrl) return;
    cropImg.src = state.pendingImageDataUrl;
    rectSel = null;
    cropSelection.classList.add('hidden');
    applyBtn.disabled = true;
    cropModal.classList.remove('hidden');
  }

  els.manualCropBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    openCropModal();
  });

  document.getElementById('close-crop-modal-btn').addEventListener('click', () => cropModal.classList.add('hidden'));
  document.getElementById('cancel-crop-btn').addEventListener('click', () => cropModal.classList.add('hidden'));
  cropModal.addEventListener('click', (e) => {
    if (e.target === cropModal) cropModal.classList.add('hidden');
  });

  cropStage.addEventListener('pointerdown', (e) => {
    const bounds = cropStage.getBoundingClientRect();
    drawing = true;
    startX = Math.max(0, Math.min(bounds.width, e.clientX - bounds.left));
    startY = Math.max(0, Math.min(bounds.height, e.clientY - bounds.top));
    rectSel = { x: startX, y: startY, w: 0, h: 0 };
    cropSelection.classList.remove('hidden');
    cropStage.setPointerCapture(e.pointerId);
  });

  cropStage.addEventListener('pointermove', (e) => {
    if (!drawing) return;
    const bounds = cropStage.getBoundingClientRect();
    const curX = Math.max(0, Math.min(bounds.width, e.clientX - bounds.left));
    const curY = Math.max(0, Math.min(bounds.height, e.clientY - bounds.top));
    const x = Math.min(startX, curX);
    const y = Math.min(startY, curY);
    const w = Math.abs(curX - startX);
    const h = Math.abs(curY - startY);
    rectSel = { x, y, w, h };
    cropSelection.style.left = `${x}px`;
    cropSelection.style.top = `${y}px`;
    cropSelection.style.width = `${w}px`;
    cropSelection.style.height = `${h}px`;
    applyBtn.disabled = w < 12 || h < 12;
  });

  cropStage.addEventListener('pointerup', () => {
    drawing = false;
  });

  applyBtn.addEventListener('click', () => {
    if (!rectSel || rectSel.w < 12 || rectSel.h < 12) return;
    const displayW = cropImg.clientWidth;
    const displayH = cropImg.clientHeight;
    const scaleX = cropImg.naturalWidth / displayW;
    const scaleY = cropImg.naturalHeight / displayH;

    const sx = Math.round(rectSel.x * scaleX);
    const sy = Math.round(rectSel.y * scaleY);
    const sw = Math.max(1, Math.round(rectSel.w * scaleX));
    const sh = Math.max(1, Math.round(rectSel.h * scaleY));

    const canvas = document.createElement('canvas');
    canvas.width = sw;
    canvas.height = sh;
    canvas.getContext('2d').drawImage(cropImg, sx, sy, sw, sh, 0, 0, sw, sh);
    const cropped = canvas.toDataURL('image/png');

    state.pendingImageDataUrl = cropped;
    els.uploadPreviewImg.src = cropped;
    els.restoreOriginalBtn.classList.remove('hidden');
    cropModal.classList.add('hidden');
    showToast('Poza a fost decupată!');
  });
}

function loadImageAsync(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

async function renderOutfitToDataUrl(outfit, scale = 1.5) {
  const cw = outfit.canvasWidth || 640;
  const ch = outfit.canvasHeight || 640;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(cw * scale);
  canvas.height = Math.round(ch * scale);
  const ctx = canvas.getContext('2d');
  ctx.scale(scale, scale);

  // Clean editorial background
  ctx.fillStyle = '#fcfbf9';
  ctx.fillRect(0, 0, cw, ch);

  const sorted = [...outfit.items].sort((a, b) => (a.zIndex || 1) - (b.zIndex || 1));
  for (const it of sorted) {
    const clothing = state.clothes.find((c) => c.id === it.clothingId);
    if (!clothing) continue;
    try {
      const trimmedSrc = await trimTransparentPixels(clothing.image);
      const img = await loadImageAsync(trimmedSrc);
      const ratio = Math.min(it.width / img.naturalWidth, it.height / img.naturalHeight);
      const drawW = img.naturalWidth * ratio;
      const drawH = img.naturalHeight * ratio;
      const drawX = it.x + (it.width - drawW) / 2;
      let drawY = it.y + (it.height - drawH) / 2;
      if (clothing.category === 'topuri' || clothing.category === 'jachete') {
        drawY = it.y + (it.height - drawH);
      } else if (clothing.category === 'pantaloni') {
        drawY = it.y;
      }
      ctx.drawImage(img, drawX, drawY, drawW, drawH);
    } catch (err) {
      console.error('Eroare desenare piesă:', err);
    }
  }

  return canvas.toDataURL('image/png');
}

async function openOutfitPhotoModal(outfit) {
  const modal = document.getElementById('outfit-photo-modal');
  const titleEl = document.getElementById('outfit-photo-title');
  const imgEl = document.getElementById('outfit-photo-img');
  const dlBtn = document.getElementById('download-outfit-photo-btn');

  titleEl.textContent = `${outfit.name} (${outfit.occasion})`;
  const dataUrl = await renderOutfitToDataUrl(outfit, 1.5);
  imgEl.src = dataUrl;
  dlBtn.href = dataUrl;
  dlBtn.download = `${(outfit.name || 'outfit').replace(/[^a-z0-9_-]+/gi, '_')}.png`;
  modal.classList.remove('hidden');
}

document.getElementById('close-outfit-photo-btn').addEventListener('click', () => {
  document.getElementById('outfit-photo-modal').classList.add('hidden');
});
document.getElementById('close-outfit-photo-btn-2').addEventListener('click', () => {
  document.getElementById('outfit-photo-modal').classList.add('hidden');
});
document.getElementById('outfit-photo-modal').addEventListener('click', (e) => {
  if (e.target.id === 'outfit-photo-modal') e.target.classList.add('hidden');
});

function bindBackupModal() {
  const modal = document.getElementById('backup-modal');
  const exportBtn = document.getElementById('export-backup-btn');
  const importBtn = document.getElementById('import-backup-btn');
  const importInput = document.getElementById('import-backup-input');

  document.getElementById('open-backup-modal-btn').addEventListener('click', () => modal.classList.remove('hidden'));
  document.getElementById('close-backup-modal-btn').addEventListener('click', () => modal.classList.add('hidden'));
  modal.addEventListener('click', (e) => {
    if (e.target === modal) modal.classList.add('hidden');
  });

  exportBtn.addEventListener('click', () => {
    const payload = {
      version: 1,
      exportedAt: new Date().toISOString(),
      clothes: state.clothes,
      outfits: state.outfits,
    };
    const blob = new Blob([JSON.stringify(payload)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const dateStr = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `garderoba-backup-${dateStr}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast(`Backup descărcat (${state.clothes.length} haine, ${state.outfits.length} outfit-uri)!`);
  });

  importBtn.addEventListener('click', () => importInput.click());

  importInput.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    importInput.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const data = JSON.parse(text);
      if (!Array.isArray(data.clothes) && !Array.isArray(data.outfits)) {
        showToast('Fișierul de backup nu este valid.');
        return;
      }
      let addedClothes = 0;
      let addedOutfits = 0;
      for (const c of data.clothes || []) {
        if (c && c.id && c.image) {
          await GarderobaDB.saveClothing(c);
          addedClothes++;
        }
      }
      for (const o of data.outfits || []) {
        if (o && o.id && Array.isArray(o.items)) {
          await GarderobaDB.saveOutfit(o);
          addedOutfits++;
        }
      }
      state.clothes = await GarderobaDB.getAllClothes();
      state.outfits = await GarderobaDB.getAllOutfits();
      els.outfitsCount.textContent = state.outfits.length;
      renderWardrobe();
      if (state.activeView === 'builder') renderBuilderPicker();
      if (state.activeView === 'outfits') renderOutfits();
      modal.classList.add('hidden');
      showToast(`Backup restaurat: ${addedClothes} haine și ${addedOutfits} outfit-uri!`);
    } catch (err) {
      console.error(err);
      showToast('Nu am putut citi fișierul de backup.');
    }
  });
}

bindBackupModal();
init();
