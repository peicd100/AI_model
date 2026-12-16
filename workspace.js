'use strict';

// Desktop layout preferences stay independent of the temporary mobile drawer.
const compact = matchMedia('(max-width: 960px)');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const motionAllowed = () => !reducedMotion.matches && !$('reduceMotion').checked;
let sidebarCollapsed = false;
let dockFolded = false;

function setSidebar(open) {
  const drawer = open && compact.matches;
  if (!compact.matches) sidebarCollapsed = !open;
  document.body.classList.toggle('collapsed', sidebarCollapsed);
  document.body.classList.toggle('drawer', drawer);
  $('shade').hidden = !drawer;
  $('setup').inert = !open;
  $('toggleSidebar').setAttribute('aria-expanded', String(open));
  $('toggleSidebar').title = open ? '收合篩選模型' : '展開篩選模型';
  for (const el of [document.querySelector('header'), $('main'), $('dock'), document.querySelector('.skip')]) el.inert = drawer;
  if (drawer) $('closeSidebar').focus({preventScroll: true});
  else if (!open && $('setup').contains(document.activeElement)) $('toggleSidebar').focus();
}
function closeDrawer() {
  setSidebar(false);
  $('toggleSidebar').focus({preventScroll: true});
}
$('toggleSidebar').onclick = () => {
  setSidebar($('setup').inert);
  scheduleSavePreferences();
};
for (const id of ['shade','closeSidebar','showResults']) $(id).onclick = closeDrawer;
compact.onchange = () => {
  if (!$('board').classList.contains('expanded')) setSidebar(!compact.matches && !sidebarCollapsed);
  syncSettings();
};
const sourceDetails = document.querySelector('.source-details');
document.addEventListener('pointerdown', event => {
  if (!sourceDetails.contains(event.target)) sourceDetails.open = false;
  if (!$('orbitViewMenu').contains(event.target)) $('orbitViewMenu').open = false;
});
document.addEventListener('keydown', event => {
  if (document.querySelector('dialog[open]') || event.isComposing) return;
  const full = $('board').classList.contains('expanded');
  if (event.key === 'Escape') {
    if (full || $('orbitViewMenu').open) event.stopPropagation();
    if (sourceDetails.open) sourceDetails.open = false;
    else if ($('orbitViewMenu').open) $('orbitViewMenu').open = false;
    else if (document.body.classList.contains('drawer')) closeDrawer();
    else if (full) toggleFullscreen(false);
    else { clearModelPin(); hidePlotTip(); }
    return;
  }
  if (!event.ctrlKey && !event.metaKey && !event.altKey && event.key === '/' && !full &&
      !event.target.matches('input,select,textarea,[contenteditable]')) {
    event.preventDefault();
    setSidebar(true);
    $('search').focus();
  }
}, true);

function syncFilters() {
  for (const id of ['minScore', 'maxCost']) {
    const score = id === 'minScore', input = $(id), range = $(id + 'Range');
    const peak = Math.max(1, ...models.map(m => (score ? m.score : m.cost) || 0));
    const max = models.length ? Math.ceil(peak / 5) * 5 : 100;
    range.max = max;
    range.value = input.value === '' ? (score ? 0 : max) : input.value;
    range.style.setProperty('--level', 100 * range.valueAsNumber / max + '%');
    range.style.setProperty('--left', score ? 'var(--control)' : 'var(--accent)');
    range.style.setProperty('--right', score ? 'var(--accent)' : 'var(--control)');
    range.setAttribute('aria-valuetext', input.value || '不限');
    $(id + 'End').textContent = (score ? '' : '$') + max;
    document.querySelector('[data-reset="' + id + '"]').hidden = !input.value;
  }
  $('advancedFlag').hidden = !$('exclude').value && $('match').value === 'any';
  const follow = $('follow').checked;
  $('followHint').textContent = follow ? '顯示符合條件的模型，保留比較清單。' : '目前只繪製已選模型。';
  $('tableDescription').textContent = follow ? '圖表跟隨篩選，勾選模型可加入比較。' : '勾選模型加入圖表，點擊名稱聚焦。';
}
for (const id of ['minScore', 'maxCost']) {
  const input = $(id), range = $(id + 'Range');
  const reset = document.querySelector('[data-reset="' + id + '"]');
  const change = value => {
    input.value = value;
    input.dispatchEvent(new Event('input'));
    syncFilters();
  };
  range.oninput = () => change(range.value);
  reset.onclick = () => { change(''); input.focus(); };
  input.onchange = () => {
    if (input.validity.rangeUnderflow) change('0');
  };
}
$('resetAdvanced').onclick = () => {
  $('exclude').value = '';
  $('match').value = 'any';
  $('match').dispatchEvent(new Event('input'));
};
$('follow').onchange = () => {
  hiddenProviders.clear();
  render();
  scheduleSavePreferences();
};
$('pinSelection').onclick = () => {
  const id = pinnedByMode[loadedMode];
  if (id) toggle(id);
};

function highlightModel(id) {
  if (hoveredId === id) return;
  rowCache.get(hoveredId)?.row.classList.remove('preview');
  hoveredId = id;
  rowCache.get(id)?.row.classList.add('preview');
  paintPlotEmphasis();
}
function previewRow(el) {
  const id = el?.closest?.('[data-row-id]')?.dataset.rowId;
  const plotted = id && (chartViews.value === 'orbit' ? orbitPoints.some(p => p.m.id === id)
    : (chartViews.value === 'cost' ? plotState : timePlotState)?.pointMap.has(id));
  highlightModel(plotted ? id : null);
}
for (const type of ['pointerover','focusin']) {
  $('rows').addEventListener(type, event => {
    if (event.pointerType !== 'touch' && !drag) previewRow(event.target);
  });
}
$('rows').addEventListener('pointerleave', () => highlightModel(null));
$('rows').addEventListener('focusout', event => previewRow(event.relatedTarget));

// The comparison list is deliberately independent of filter-follow mode.
let dockModels = [];
function updateDock(pick) {
  $('dock').hidden = !pick.length;
  $('dock').classList.toggle('folded', dockFolded);
  $('foldDock').setAttribute('aria-expanded', String(!dockFolded));
  $('dockCount').textContent = pick.length;
  if (pick.length === dockModels.length && pick.every((m, i) => dockModels[i] === m)) return;
  dockModels = pick;
  $('chips').innerHTML = pick.map(m =>
    `<button type="button" style="--paint:${color(m.provider)}" data-remove="${esc(m.id)}"
      title="移除 ${esc(m.name)}" aria-label="移除 ${esc(m.name)}"><span>${esc(m.name)}</span></button>`
  ).join('');
  if ($('comparison').open) {
    if (pick.length) drawComparison();
    else $('comparison').close();
  }
}
$('foldDock').onclick = () => {
  dockFolded = !dockFolded;
  updateDock(chosen());
  scheduleSavePreferences();
};
$('chips').onclick = event => {
  const button = event.target.closest('[data-remove]');
  if (!button) return;
  const index = [...$('chips').children].indexOf(button);
  toggle(button.dataset.remove);
  const next = $('chips').children[index] || $('chips').lastElementChild || $('selectedOnly');
  next.focus({preventScroll: true});
};
$('clearDock').onclick = () => $('clear').click();

function drawComparison() {
  const metrics = [
    ['智慧指數','score',Math.max,v => fmt(v,3)],
    ['成本 / 任務','cost',Math.min,chartCost],
    ['分鐘 / 任務','time',Math.min,v => fmt(v,4)],
    ['延遲（秒）','latency',Math.min,v => fmt(v,3)],
    ['錯誤率','error',Math.min,v => fmt(v,3) + '%'],
    ['上下文','context',null,esc]
  ];
  const headers = dockModels.map(m => `<th scope="col"><small style="--paint:${color(m.provider)}">${esc(m.provider)}</small>${esc(m.name)}</th>`).join('');
  const rows = metrics.map(([label, key, best, format]) => {
    const values = dockModels.map(m => m[key]).filter(Number.isFinite);
    const winner = best && values.length > 1 ? best(...values) : null;
    const cells = dockModels.map(m => {
      const value = m[key];
      const wins = winner != null && value === winner;
      return `<td${wins ? ' class="best"' : ''}>${wins ? '✓ ' : ''}${value == null || value === '' ? '—' : format(value)}</td>`;
    });
    return `<tr><th scope="row">${label}</th>${cells.join('')}</tr>`;
  });
  $('matrix').innerHTML = `<thead><tr><th scope="col">指標</th>${headers}</tr></thead><tbody>${rows.join('')}</tbody>`;
}
$('compare').onclick = () => {
  drawComparison();
  $('comparison').showModal();
};
for (const dialog of document.querySelectorAll('dialog')) {
  dialog.querySelector('[data-close]').onclick = () => dialog.close();
  dialog.addEventListener('click', event => {
    if (event.target !== dialog) return;
    const box = dialog.getBoundingClientRect();
    if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) dialog.close();
  });
}

function scatterHeight() {
  return $('board').classList.contains('expanded') ? Math.max(300, innerHeight - 224)
    : innerWidth <= 600 ? 335 : clamp(Math.round(innerHeight * .52), 365, 620);
}
function toggleFullscreen(active) {
  hidePlotTip();
  $('board').classList.toggle('expanded', active);
  $('full').setAttribute('aria-pressed', String(active));
  $('full').title = active ? '退出全螢幕' : '全螢幕';
  $('full').setAttribute('aria-label', $('full').title);
  $('full').querySelector('path').setAttribute('d', active
    ? 'M9 4v5H4m16 0h-5V4m0 16v-5h5M4 15h5v5' : 'M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5');
  for (const el of document.querySelectorAll('header,#dock,#database,footer,.chart-heading,.skip')) el.inert = active;
  $('setup').inert = active || compact.matches || sidebarCollapsed;
  $('full').focus({preventScroll: true});
  renderChart();
}
$('full').onclick = () => toggleFullscreen(!$('board').classList.contains('expanded'));
new ResizeObserver(() => {
  queueOrbitDraw();
  clearTimeout(plotResizeTimer);
  plotResizeTimer = setTimeout(() => {
    updateTableMetrics();
    if (chartViews.value !== 'orbit') renderChart();
  }, 90);
}).observe($('board'));

function validKeys(fit, reset) {
  return typeof fit === 'string' && typeof reset === 'string' && /^[A-Z]$/.test(fit) && /^[A-Z]$/.test(reset || '') && fit !== reset;
}
function syncSettings() {
  document.body.classList.toggle('still', $('reduceMotion').checked);
  const rotate = $('legacy').checked ? '右鍵旋轉，Ctrl＋右鍵平移' : '左鍵旋轉，右鍵平移';
  $('orbitHelp').textContent = compact.matches && matchMedia('(pointer: coarse)').matches
    ? '單指旋轉，雙指縮放或平移，輕觸模型可固定。'
    : rotate + '，滾輪縮放，雙擊模型聚焦。';
  $('orbitKeys').textContent = '方向鍵切換模型，Shift＋方向鍵旋轉，Ctrl＋Shift＋方向鍵平移。＋／− 縮放，' +
    $('fitKey').value + ' 置中，' + $('resetKey').value + ' 或 0 重設。Enter 固定，Esc 解除。單指旋轉、雙指平移與縮放。';
}
$('openSettings').onclick = () => $('settings').showModal();
$('settings').addEventListener('change', event => {
  if (event.target.matches('#fitKey,#resetKey')) {
    const input = event.target;
    input.value = input.value.toUpperCase();
    if (!validKeys($('fitKey').value, $('resetKey').value)) {
      input.value = input.defaultValue;
      input.setCustomValidity('請輸入兩個不同的英文字母');
      input.reportValidity();
      return;
    }
    input.defaultValue = input.value;
  }
  if (event.target === $('nameDisplay')) {
    queuePointTags(chartViews.value === 'cost' ? plotState : timePlotState);
    queueOrbitDraw();
  }
  syncSettings();
  scheduleSavePreferences();
});
$('settings').oninput = event => event.target.setCustomValidity('');
$('board').addEventListener('keydown', event => {
  if (!event.target.matches('[role="application"]') || event.ctrlKey || event.metaKey || event.altKey) return;
  const key = event.key.toUpperCase();
  if (key === $('fitKey').value && chartViews.value === 'orbit') fitOrbit();
  else if (key === $('resetKey').value) {
    $({orbit: 'orbitReset', cost: 'plotReset', time: 'timePlotReset'}[chartViews.value]).click();
  } else return;
  event.preventDefault();
});

const profilesKey = 'model-lens.profiles.v1';
function readProfiles() {
  try {
    const data = JSON.parse(localStorage.getItem(profilesKey));
    if (Array.isArray(data)) return data.filter(p => typeof p?.name === 'string' && p.settings);
  } catch { /* Unavailable browser storage. */ }
  return [];
}
function showProfiles(profiles = readProfiles()) {
  $('profileList').innerHTML = profiles.map(({name}, i) =>
    `<div class="between"><span>${esc(name)}</span><button data-load="${i}">載入</button><button data-delete="${i}">刪除</button></div>`
  ).join('');
}
function writeProfiles(profiles) {
  try {
    localStorage.setItem(profilesKey, JSON.stringify(profiles));
    showProfiles(profiles);
    $('profileMessage').textContent = '';
  } catch {
    $('profileMessage').textContent = '瀏覽器無法儲存配置，請檢查本機儲存空間。';
  }
}
$('manageViews').onclick = () => {
  $('profileMessage').textContent = '';
  showProfiles();
  $('profiles').showModal();
};
$('saveProfile').onsubmit = event => {
  event.preventDefault();
  const name = $('profileName').value.trim();
  const profiles = readProfiles();
  if (!name || profiles.some(p => p.name === name)) {
    $('profileMessage').textContent = '請輸入未使用的配置名稱。';
    return;
  }
  profiles.push({name, settings: currentPreferences()});
  writeProfiles(profiles);
  $('profileName').value = '';
};
$('profileList').onclick = event => {
  const profiles = readProfiles();
  const item = event.target.dataset;
  if (item.delete != null) {
    if (event.target.textContent !== '確認刪除') {
      event.target.textContent = '確認刪除';
      return;
    }
    profiles.splice(Number(item.delete), 1);
    writeProfiles(profiles);
  } else if (item.load != null && profiles[item.load]) {
    for (const target of [selectionByMode, pinnedByMode, viewByMode, timeViewByMode]) {
      for (const key in target) delete target[key];
    }
    restorePreferences(profiles[item.load].settings);
    if (models.length) restoreSelection(loadedMode);
    hiddenProviders.clear();
    anchor = null;
    tableWrap.scrollTop = 0;
    $('profiles').close();
    syncSettings();
    setSidebar(!compact.matches && !sidebarCollapsed);
    renderProviders();
    render();
    scheduleSavePreferences();
    notify('已載入「' + profiles[item.load].name + '」');
  }
};

// Move the current camera without changing the source data or frontier calculation.
let cameraAnimation = 0;
function stopCamera() {
  cancelAnimationFrame(cameraAnimation);
  cameraAnimation = 0;
}
function tweenCamera(from, to, setView) {
  stopCamera();
  if (!motionAllowed()) return setView(to);
  const start = performance.now();
  function tick(now) {
    const t = clamp((now - start) / 270, 0, 1);
    const view = {...from};
    for (const key in to) view[key] = from[key] + (to[key] - from[key]) * (1 - (1 - t) ** 3);
    setView(view);
    cameraAnimation = t < 1 ? requestAnimationFrame(tick) : 0;
  }
  cameraAnimation = requestAnimationFrame(tick);
}
for (const type of ['pointerdown','wheel','keydown']) document.addEventListener(type, stopCamera, true);
function animateRotation(target) {
  const pivot = visibleOrbitPivot();
  const {yaw, pitch} = orbit;
  const delta = target.yaw - yaw;
  tweenCamera({yaw, pitch}, {yaw: yaw + Math.atan2(Math.sin(delta), Math.cos(delta)), pitch: target.pitch},
    view => rotateOrbit(view.yaw, view.pitch, pivot));
}
function focusPoint(id, zoom = false) {
  hidePlotTip();
  if (chartViews.value === 'orbit') {
    const point = orbitPoints.find(p => p.m.id === id);
    if (!point) return;
    const {x, y} = orbitProjection(orbit)(point.position);
    const scale = zoom ? Math.min(maxOrbitScale, orbit.scale * 1.65) : Math.max(orbit.scale, 1.2);
    tweenCamera(orbit, {...orbit, scale, panX: -x * scale, panY: -y * scale}, setOrbit);
  } else {
    const time = chartViews.value === 'time';
    const state = time ? timePlotState : plotState;
    const point = state?.pointMap.get(id);
    if (!point) return;
    const initial = (time ? timeViewByMode : viewByMode)[loadedMode] ?? baseView;
    const scale = zoom ? Math.min(maxPlotScale, initial.scale * 1.65) : Math.max(initial.scale, 1.5);
    const target = constrainView({scale, x: point.xRatio - .5 / scale, y: point.yRatio - .5 / scale});
    const viewport = state.svg.parentElement;
    viewport.scrollLeft = (point.xRatio - target.x) * scale * state.width - viewport.clientWidth / 2;
    tweenCamera(initial, target, view => (time ? setTimePlotView : setPlotView)(state, view));
  }
}
$('board').addEventListener('dblclick', event => {
  if (!event.target.closest('canvas[role=application],svg[role=application]')) return;
  const id = pinnedByMode[loadedMode];
  if (id) focusPoint(id, true);
});

function paintOrbitPlanes(ctx, project) {
  ctx.save();
  const tints = ['#263e531f', '#37597333', '#32465922'];
  for (let axis = 0; axis < 3; axis++) {
    ctx.beginPath();
    for (const [u, v] of [[0,0],[0,1],[1,1],[1,0]]) {
      const point = [-.5, -.5, -.5];
      point[(axis + 1) % 3] += u;
      point[(axis + 2) % 3] += v;
      const {x, y} = project(point);
      ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fillStyle = tints[axis];
    ctx.fill();
  }
  ctx.restore();
}
function paintProjections(ctx, project, points, active) {
  ctx.save();
  for (const point of points) {
    if (points.length > 10 && !active(point)) continue;
    const [x,,z] = point.position;
    const foot = project([x, -.5, z]);
    ctx.globalAlpha = active(point) ? .78 : .42;
    ctx.strokeStyle = ctx.fillStyle = modelPaint(point.m);
    ctx.setLineDash([3, 5]);
    ctx.beginPath();
    ctx.moveTo(point.x, point.y);
    ctx.lineTo(foot.x, foot.y);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(foot.x, foot.y, 4, 2, 0, 0, 2*Math.PI);
    ctx.fill();
  }
  ctx.restore();
}

// Place labels in screen space. Skip occupied areas and reserve room for the view controls.
function paintOrbitNames(ctx, points, width, height, active, muted, axisText) {
  const mode = $('nameDisplay').value;
  if (mode === 'off') return;
  ctx.save();
  const small = width < 560;
  const limit = mode === 'all' ? Infinity : small ? 5 : 10;
  const maxWidth = small ? 124 : 226;
  ctx.font = (small ? '11px' : '12px') + ' Inter, system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  const boxes = points.map(p => [p.x - 10, p.y - 10, p.x + 10, p.y + 10]);
  for (const {x, y, half} of axisText) boxes.push([x-half,y-6,x+half,y+6]);
  if (small) boxes.push([width-74,0,width,32]);
  else boxes.push([0,0,226,65], [0,height-132,206,height], [width-100,0,width,140]);
  const priority = p => (active(p) ? 1000 : 0) + (p.front ? 100 : 0) + p.m.score;
  let count = 0;
  for (const p of [...points].sort((a,b) => priority(b) - priority(a))) {
    if (count >= limit) break;
    if (muted(p) && !hoveredId) continue;
    let name = p.m.name;
    if (ctx.measureText(name).width > maxWidth) {
      while (name && ctx.measureText(name + '…').width > maxWidth) name = name.slice(0, -1);
      name += '…';
    }
    const w = Math.ceil(ctx.measureText(name).width) + 14;
    const side = p.x > width / 2 ? 1 : -1;
    let box;
    for (const dy of [0,-31,31,-60,60,-89,89]) {
      for (const dir of [side,-side]) {
        const x = dir > 0 ? p.x + 22 : p.x - 22 - w, y = p.y + dy - 12;
        if (x < 3 || x + w > width - 3 || y < 3 || y + 24 > height - 3) continue;
        if (boxes.some(([l,t,r,b]) => x < r + 3 && x + w + 3 > l && y < b + 3 && y + 27 > t)) continue;
        box = [x, y, x + w, y + 24];
        break;
      }
      if (box) break;
    }
    if (!box && mode === 'all') {
      const x = clamp(p.x + 15, 2, width - w - 2), y = clamp(p.y - 12, 2, height - 26);
      box = [x,y,x+w,y+24];
    }
    if (!box) continue;
    count++;
    boxes.push(box);
    const [x,y] = box;
    const edge = x > p.x ? x : x + w;
    const paint = modelPaint(p.m);
    ctx.globalAlpha = muted(p) ? .24 : 1;
    ctx.strokeStyle = paint;
    const angle = Math.atan2(y + 12 - p.y, edge - p.x);
    ctx.beginPath();
    ctx.moveTo(p.x + 11 * Math.cos(angle), p.y + 11 * Math.sin(angle));
    ctx.lineTo(edge, y + 12);
    ctx.stroke();
    ctx.beginPath();
    ctx.roundRect(x, y, w, 24, 5);
    ctx.fillStyle = '#141b22ef';
    ctx.fill();
    ctx.strokeStyle = active(p) ? paint : '#364450';
    ctx.stroke();
    ctx.fillStyle = paint;
    ctx.fillText(name, x + 7, y + 12);
  }
  ctx.restore();
}

restorePreferences();
syncSettings();
setSidebar(!compact.matches && !sidebarCollapsed);
function openLinkedFilters() {
  if (location.hash === '#setup') setSidebar(true);
}
window.addEventListener('hashchange', openLinkedFilters);
openLinkedFilters();
renderProviders();
render();
load();
setInterval(() => { if ($('auto').checked && !document.hidden) load(); }, 15 * 60 * 1000);
