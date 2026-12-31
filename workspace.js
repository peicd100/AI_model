'use strict';

const compact = matchMedia('(max-width: 900px)');
const motionAllowed = () => !$('reduceMotion').checked;
let sidebarCollapsed = true, dockFolded = false;
const pane = $('setup'), trigger = $('toggleSidebar'), edge = $('edge'), providerButton = $('providerToggle');
let flyout = false, hideTimer = 0, opener = trigger;
const isPanelTarget = node => node && (pane.contains(node)||trigger.contains(node)||edge.contains(node)||providerButton.contains(node));
function setSidebar(open, temporary=false) {
  clearTimeout(hideTimer);
  const full = $('board').classList.contains('expanded');
  if (full) open=false;
  const mobile = compact.matches, drawer = open && mobile;
  flyout = open && temporary && !mobile;
  document.body.classList.toggle('pinned', open && !temporary && !mobile);
  document.body.classList.toggle('drawer',drawer);
  document.body.classList.toggle('peek',flyout);
  pane.inert = !open;
  pane.hidden = !open;
  $('shade').hidden = !drawer;
  for(const el of [trigger,providerButton]) el.setAttribute('aria-expanded',String(open));
  trigger.setAttribute('aria-pressed',String(!mobile && !sidebarCollapsed));
  trigger.title = mobile?'篩選模型':sidebarCollapsed?'固定側欄':'自動隱藏側欄';
  trigger.setAttribute('aria-label',trigger.title);
  for(const el of [document.querySelector('header'),$('shortcutBar'),$('main'),$('dock'),edge,document.querySelector('.skip')]) el.inert = drawer || (full && el!==$('main'));
  if(drawer) $('closeSidebar').focus({preventScroll:true});
}
function restoreLayout(){
  const field=$('termsForm');
  if(compact.matches) {
    if(field.parentNode!==$('drawerSearch')) $('drawerSearch').append(field);
  } else if(field.parentNode!==$('shortcutBar')) {
    providerButton.after(field);
  }
  setSidebar(!compact.matches&&!sidebarCollapsed);
}
function closeDrawer(){
  if(!compact.matches && !sidebarCollapsed) {sidebarCollapsed=true;scheduleSavePreferences()}
  setSidebar(false);
  (opener.offsetWidth ? opener : trigger).focus({preventScroll:true});
}
function toggleSide(e) {
  opener=e.currentTarget;
  if(compact.matches) {setSidebar(pane.hidden);return}
  if(opener===providerButton && !pane.hidden) {
    if(flyout) closeDrawer();
    else $('providerAll').focus();
    return;
  }
  if(opener===providerButton) {setSidebar(true,true);$('providerAll').focus({preventScroll:true});return}
  sidebarCollapsed=!sidebarCollapsed;
  setSidebar(!sidebarCollapsed);
  scheduleSavePreferences();
}
trigger.onclick=providerButton.onclick=toggleSide;
for(const id of ['shade','showResults','closeSidebar']) $(id).onclick=closeDrawer;
function deferHide(){
  clearTimeout(hideTimer);
  hideTimer=setTimeout(()=>{
    if(!flyout||pane.matches(':hover')||edge.matches(':hover')||trigger.matches(':hover')||document.querySelector('dialog[open]'))return;
    if(pane.contains(document.activeElement) && document.activeElement.matches(':focus-visible'))return;
    setSidebar(false);
  },135);
}
for(const el of [trigger,edge,pane]){
  el.addEventListener('pointerenter',e=>{
    clearTimeout(hideTimer);
    if(!compact.matches&&e.pointerType==='mouse'&&sidebarCollapsed&&pane.hidden&&!e.buttons&&!document.querySelector('dialog[open]')) {
      opener=trigger;setSidebar(true,true);
    }
  });
  el.addEventListener('pointerleave',deferHide);
}
document.addEventListener('pointerdown',e=>{
  if(flyout&&!isPanelTarget(e.target)&&!e.target.closest('dialog'))setSidebar(false)
});
document.addEventListener('focusin',e=>{
  if(flyout&&!isPanelTarget(e.target)&&!e.target.closest('dialog'))setSidebar(false)
});
$('profiles').addEventListener('close',()=>{if(flyout)deferHide()});
compact.onchange=()=>{restoreLayout();syncSettings()};
const sourceDetails = document.querySelector('.source-details');
document.addEventListener('pointerdown', event => {
  if (!sourceDetails.contains(event.target)) sourceDetails.open = false;
  if (!$('orbitViewMenu').contains(event.target)) $('orbitViewMenu').open = false;
});
document.addEventListener('keydown',event=>{
  if(document.querySelector('dialog[open]')||event.isComposing)return;
  const full=$('board').classList.contains('expanded');
  if(event.key==='Escape'){
    if(sourceDetails.open){sourceDetails.open=false;sourceDetails.querySelector('summary').focus()}
    else if($('orbitViewMenu').open) $('orbitViewMenu').open=false;
    else if(flyout||document.body.classList.contains('drawer')||(!pane.hidden&&pane.contains(event.target)))closeDrawer();
    else if(full)toggleFullscreen(false);
    else {clearModelPin();hidePlotTip();return}
    event.stopPropagation();return;
  }
  if(!event.ctrlKey&&!event.metaKey&&!event.altKey&&event.key==='/'&&!full&&!event.target.matches('input,select,textarea,[contenteditable]')){
    event.preventDefault();
    if(compact.matches){opener=trigger;setSidebar(true)}
    if(!compact.matches)foldFilters(false);
    $('search').focus();
  }
},true);
function syncFilters(){
  const follow = $('follow').checked;
  $('chartSource').textContent = follow?'跟隨篩選':'手動選取';
  const names=[...providerSet];
  $('filterCount').textContent = currentVisible.length;
  $('providerIcons').innerHTML=names.slice(0,2).map(providerMark).join('');
  $('providerCount').textContent=names.length;
  providerButton.title=(names.join('、')||'尚未選取供應商')+'，符合 '+currentVisible.length+' 個模型';
  $('followHint').textContent=follow?'依目前的篩選結果繪圖':'僅繪製手動選取的模型';
  $('tableDescription').textContent=follow?'關閉「圖表跟隨篩選」後，圖表會顯示你勾選的模型。':'勾選模型加入圖表，點選名稱即可聚焦。';
}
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

// Manual selection is deliberately independent of filter-follow mode.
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
      title="移除 ${esc(m.name)}" aria-label="移除 ${esc(m.name)}">${providerMark(m.provider)}<span>${esc(m.name)}</span></button>`
  ).join('');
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

for (const dialog of document.querySelectorAll('dialog')) {
  dialog.querySelector('[data-close]').onclick = () => dialog.close();
  dialog.addEventListener('click', event => {
    if (event.target !== dialog) return;
    const box = dialog.getBoundingClientRect();
    if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) dialog.close();
  });
}

// Resolve the same responsive CSS length for SVG and canvas.
function scatterHeight() {
  return $('chartMeasure').offsetHeight || 380;
}
function toggleFullscreen(active) {
  hidePlotTip();
  $('board').classList.toggle('expanded', active);
  $('full').setAttribute('aria-pressed', String(active));
  $('full').title = active ? '退出全螢幕' : '全螢幕';
  $('full').setAttribute('aria-label', $('full').title);
  $('full').querySelector('path').setAttribute('d', active
    ? 'M9 4v5H4m16 0h-5V4m0 16v-5h5M4 15h5v5' : 'M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5');
  for (const el of document.querySelectorAll('header,#dock,#database,footer,.skip')) el.inert = active;
  if (active) setSidebar(false); else restoreLayout();
  $('full').focus({preventScroll: true});
  renderChart();
}
$('full').onclick = () => toggleFullscreen(!$('board').classList.contains('expanded'));
// Observe the responsive stage too. The filter bar and dock can fold
// without changing the SVG's width or the browser's viewport.
const chartObserver = new ResizeObserver(() => {
  queueOrbitDraw();
  clearTimeout(plotResizeTimer);
  plotResizeTimer = setTimeout(() => {
    updateTableMetrics();
    if (chartViews.value !== 'orbit') renderChart();
  }, 90);
});
chartObserver.observe($('board'));
chartObserver.observe($('chartMeasure'));

function validKeys(fit, reset) {
  return typeof fit === 'string' && typeof reset === 'string' && /^[A-Z]$/.test(fit) && /^[A-Z]$/.test(reset || '') && fit !== reset;
}
function syncSettings() {
  document.body.classList.toggle('still', $('reduceMotion').checked);
  const rotate = $('legacy').checked ? '右鍵旋轉，Ctrl＋右鍵平移' : '拖曳旋轉，右鍵平移';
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
    restoreLayout();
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
  const tints = [hue('#465BA911','#ADB9F40E'), hue('#596BB11D','#ADB9F418'), hue('#465BA908','#ADB9F406')];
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
    ctx.globalAlpha = active(point) ? .95 : .68;
    ctx.strokeStyle = ctx.fillStyle = modelPaint(point.m);
    ctx.setLineDash([2, 4]);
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

// Use the free space beside the cube for small sets. Return to compact labels
// if a point, tick, or control would be covered during rotation or zoom.
function drawOrbitReadouts(ctx, points, width, height, active, muted, axisText) {
  if (!points.length || points.length>6 || width<866 || height<346) return false;
  const span=clamp(Math.round(width*.212),188,286), margin=clamp(Math.round(width*.049),32,128);
  const edge=margin+span, tight=span<228 || height<460;
  if(points.some(p=>p.x<edge+26||p.x>width-edge-26)) return false;
  const sorted=[...points].sort((a,b)=>a.x-b.x);
  const split=Math.floor(sorted.length/2)+(sorted.length%2&&sorted[Math.floor(sorted.length/2)].x<width/2?1:0);
  const boxes=[];
  for(const side of [-1,1]){
    const group=(side<0?sorted.slice(0,split):sorted.slice(split)).sort((a,b)=>a.y-b.y);
    const left=side<0?margin:width-edge;
    const top=side<0?106:161, bottom=side<0?height-170:height-55;
    const minGap=tight?90:111;
    const gap=Math.min(clamp(height*.29,minGap,183),(bottom-top)/Math.max(group.length-1,1));
    if(group.length>1&&gap<minGap)return false;
    let next=top;
    for(let i=0;i<group.length;i++){
      const p=group[i], target=height*.48+(i-(group.length-1)*.5)*gap;
      const balanced=height>=460 && group.length===2 && points.length===4;
      const center=balanced?Math.round(Math.max(163,height*.315)+i*Math.min(gap,height-Math.max(163,height*.313)-170)):clamp(Math.round(target*.73+p.y*.27),next,bottom-(group.length-1-i)*gap);
      if(axisText.some(a=>Math.abs(a.y-center)<52&&a.x+a.half>left-4&&a.x-a.half<left+span+4))return false;
      boxes.push({p,left,center,side});
      next=center+gap;
    }
  }
  ctx.save();ctx.textBaseline='middle';ctx.textAlign='left';
  for(const {p,left,center,side} of boxes){
    const m=p.m, tint=modelPaint(m), mark=marks.get(m.provider);
    orbitLabelHits.push({left,right:left+span,center,point:p});
    const y=center-(tight?29:36), end=side<0?left+span:left, bend=end-side*Math.min(58,Math.abs(end-p.x)*.24);
    const angle=Math.atan2(y-p.y,bend-p.x);
    const emphasis=active(p), alpha=muted(p)?.2:1;
    ctx.font='500 12px "Noto Sans TC", sans-serif';
    const len=ctx.measureText(m.provider).width+27;
    ctx.globalAlpha=alpha*(emphasis?1:.65);ctx.strokeStyle=tint;ctx.lineWidth=emphasis?1.6:1;
    ctx.beginPath();ctx.moveTo(p.x+13*Math.cos(angle),p.y+13*Math.sin(angle));ctx.lineTo(bend,y);
    ctx.lineTo(side<0?left+len:left+span-len,y);ctx.stroke();
    ctx.globalAlpha=alpha;
    ctx.fillStyle=tint;ctx.beginPath();ctx.arc(end,y,2.4,0,Math.PI*2);ctx.fill();
    const x=side<0?left:left+span-len+8;
    if(mark){
      const pen=mark.getContext('2d');pen.globalCompositeOperation='source-in';pen.fillStyle=tint;pen.fillRect(0,0,60,60);
      ctx.drawImage(mark,x,y-8,16,16);
    }
    ctx.fillText(m.provider,x+21,y);
    ctx.fillStyle=emphasis?tint:hue('#20262F','#ECECEC');
    ctx.font=(tight?'500 14px':span<264?'500 17px':'500 19px')+' "Noto Sans TC", sans-serif';
    ctx.fillText(fitOrbitName(ctx,m.name,span),left,center-(tight?6:9),span);
    const metrics=[['智慧指數',fmt(m.score)],['任務成本',chartCost(m.cost)],['時間 (分)',m.time>0&&m.time<.01?'<0.01':fmt(m.time)]];
    for(let i=0;i<3;i++){
      const [label,value]=metrics[i], pos=left+span*[0,.343,.704][i];
      ctx.fillStyle=hue('#626573','#BDBDBD');
      ctx.font=(tight?'11px':'12px')+' "Noto Sans TC",sans-serif';
      ctx.fillText(label,pos,center+(tight?14:17));
      ctx.fillStyle=hue('#252A32','#ECECEC');
      ctx.font=(tight?'13px':'15px')+' "Liberation Mono",Consolas,monospace';
      ctx.fillText(value,pos,center+(tight?31:38),span*.31);
    }
  }
  ctx.restore();return true;
}

// Keep the effort suffix, which often distinguishes adjacent points.
function fitOrbitName(ctx, name, width) {
  if (ctx.measureText(name).width <= width) return name;
  const suffix = name.match(/\s*\([^()]{1,14}\)$/)?.[0] || '';
  const tail = ctx.measureText('…' + suffix).width < width * .68 ? suffix : '';
  let low = 0, high = name.length - tail.length;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (ctx.measureText(name.slice(0, mid) + '…' + tail).width > width) high = mid - 1;
    else low = mid;
  }
  return name.slice(0, low).trimEnd() + '…' + tail;
}

// Keep a leader from running through another point, even in a tight cluster.
function crossesPoint(p, endX, endY, points) {
  const dx = endX - p.x, dy = endY - p.y;
  const length2 = dx * dx + dy * dy;
  return points.some(other => {
    if (other === p) return false;
    const x = other.x - p.x, y = other.y - p.y;
    const t = (x * dx + y * dy) / length2;
    if (t <= 0 || t >= 1) return false;
    return (x - t * dx) ** 2 + (y - t * dy) ** 2 < 121;
  });
}

// Place labels in screen space. Skip occupied areas and reserve room for the view controls.
function paintOrbitNames(ctx, points, width, height, active, muted, axisText) {
  const mode = $('nameDisplay').value;
  if (mode === 'off') return;
  if (drawOrbitReadouts(ctx, points, width, height, active, muted, axisText)) return;
  ctx.save();
  const small = width <= 600;
  const limit = mode === 'all' ? Infinity : small ? 5 : 10;
  const maxWidth = small ? Math.min(154, width * .38) : 226;
  ctx.font = (small ? '11px' : '500 13px') + ' "Noto Sans TC", sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  const boxes = points.map(p => [p.x - 10, p.y - 10, p.x + 10, p.y + 10]);
  for (const {x, y, half} of axisText) boxes.push([x-half,y-6,x+half,y+6]);
  if (width <= 600) boxes.push([width-74,0,width,32]);
  else boxes.push([0,0,226,65], [0,height-132,206,height], [width-100,0,width,140]);
  const priority = p => (active(p) ? 1000 : 0) + (p.front ? 100 : 0) + p.m.score;
  let count = 0;
  for (const p of [...points].sort((a,b) => priority(b) - priority(a))) {
    if (count >= limit) break;
    if (muted(p) && !hoveredId) continue;
    const name = fitOrbitName(ctx, p.m.name, maxWidth);
    const w = Math.ceil(ctx.measureText(name).width) + 14;
    const side = p.x > width / 2 ? 1 : -1;
    let box, alternate;
    for (const dy of [0,-31,31,-60,60,-89,89,-117,117]) {
      for (const dir of [side,-side]) {
        const reach = small ? (dy ? 9 : 16) : 22;
        const x = dir > 0 ? p.x + reach : p.x - reach - w, y = p.y + dy - 12;
        if (x < 3 || x + w > width - 3 || y < 3 || y + 24 > height - 3) continue;
        if (boxes.some(([l,t,r,b]) => x < r + 3 && x + w + 3 > l && y < b + 3 && y + 27 > t)) continue;
        if (crossesPoint(p, dir > 0 ? x : x + w, y + 12, points)) {
          alternate ??= [x, y, x + w, y + 24];
          continue;
        }
        box = [x, y, x + w, y + 24];
        break;
      }
      if (box) break;
    }
    box ??= alternate;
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
    ctx.roundRect(x, y, w, 24, 4);
    ctx.fillStyle = hue('#FAF8F1FE','#212121FE');
    ctx.fill();
    ctx.strokeStyle = active(p) ? paint : hue('#C6C9D4','#575757');
    ctx.stroke();
    ctx.fillStyle = paint;
    ctx.fillText(name, x + 7, y + 12);
  }
  ctx.restore();
}

$('resetInDrawer').onclick=()=>$('reset').click();
function foldFilters(folded){
  const b=$('filterFold');
  document.body.classList.toggle('barClosed',folded);
  b.setAttribute('aria-expanded',String(!folded));
  b.title=folded?'展開篩選列':'收合篩選列';
  b.setAttribute('aria-label',b.title);
}
$('filterFold').onclick=()=>{
  const close=!document.body.classList.contains('barClosed');
  foldFilters(close);
  try{localStorage.setItem('model-lens.v35.fold',String(close))}catch{}
};
try{foldFilters(localStorage.getItem('model-lens.v35.fold')==='true')}catch{}
const marks=new Map();
for(const [slug,name] of SOURCES){
 const img=new Image();
 const el=$('logo-'+slug);
 const xml='<svg xmlns="http://www.w3.org/2000/svg" viewBox="'+el.getAttribute('viewBox')+'" width="60" height="60" fill="white" fill-rule="evenodd">'+el.innerHTML+'</svg>';
 img.onload=()=>{const tile=document.createElement('canvas');tile.width=tile.height=60;const pen=tile.getContext('2d');pen.drawImage(img,0,0);marks.set(name,tile);queueOrbitDraw()};
 img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(xml);
}

restorePreferences();
syncSettings();
restoreLayout();
function openLinkedFilters() {
  if (location.hash === '#setup') { setSidebar(true,sidebarCollapsed); $('providerAll').focus({preventScroll:true}); }
}
window.addEventListener('hashchange', openLinkedFilters);
openLinkedFilters();
const appearance = $('appearance');
function appearanceLabel() {
  const label = darkMode() ? '切換為淺色模式' : '切換為深色模式';
  appearance.title = label;
  appearance.setAttribute('aria-label',label);
}
appearanceLabel();
appearance.onclick = () => {
  const wrap = document.querySelector('.table-wrap');
  const pageScroll = [window.scrollX, window.scrollY];
  const old = [wrap.scrollLeft,wrap.scrollTop];
  const chipScroll = $("chips").scrollLeft;
  const plotScroll = document.querySelector(".chart-area:not([hidden]) .plot-window")?.scrollLeft;
  const theme = darkMode() ? 'light' : 'dark';
  setAppearance(theme);
  try { localStorage.setItem(themeKey,theme); } catch {}
  appearanceLabel();
  hidePlotTip();
  modelColorMemory.clear();
  axisGlyphView = chartSnapshot = timeChartSnapshot = null;
  for (const label of axisLabels) label.color = getComputedStyle(label.element).color;
  providerButton.removeAttribute('data-choice');
  dockModels = [];
  rowModels = null;
  renderProviders();
  render();
  wrap.scrollTo(...old);
  $("chips").scrollLeft = chipScroll;
  const plot = document.querySelector(".chart-area:not([hidden]) .plot-window");
  if (plot) plot.scrollLeft = plotScroll || 0;
  window.scrollTo(...pageScroll);
  queueOrbitDraw();
};

renderProviders();
render();
load();
document.fonts.ready.then(() => {
  axisGlyphView = null;
  queueOrbitDraw();
});

setInterval(() => { if ($('auto').checked && !document.hidden) load(); }, 15 * 60 * 1000);
