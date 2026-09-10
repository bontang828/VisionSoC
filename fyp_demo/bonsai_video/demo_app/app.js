(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const { formatTime: time, parseTime, validClip, nextId, selectionStart } = window.BonsaiCore;
  const data = window.BONSAI;
  const video = $('video');
  const storageKey = 'bonsai-conference-player-v1';
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(storageKey) || '{}') || {}; } catch (_) { /* Storage is optional. */ }
  let custom = (Array.isArray(saved.clips) ? saved.clips : []).filter(c => validClip(c, data.duration));
  custom = custom.filter((c, i) => custom.findIndex(x => x.id === c.id) === i);
  const initialIds = new Set([...data.chapters, ...custom].map(c => c.id));
  const speedOptions = [...$('speed').options].map(option => Number(option.value));
  const speeds = Object.fromEntries(Object.entries(saved.speeds || {}).filter(([id, rate]) => initialIds.has(id) && speedOptions.includes(rate)));
  const speedFor = id => speeds[id] || 1;
  let selected = new Set((Array.isArray(saved.selected) ? saved.selected : data.chapters.map(c => c.id)).filter(id => initialIds.has(id)));
  let quickSelected = new Set((Array.isArray(saved.quickSelected) ? saved.quickSelected : []).filter(id => initialIds.has(id)));
  let namedSelections = (Array.isArray(saved.namedSelections) ? saved.namedSelections : [])
    .filter(p => p && typeof p.id === 'string' && p.id.startsWith('saved-') && typeof p.name === 'string' && p.name.trim() && p.name.length <= 60 && Array.isArray(p.ids))
    .map(p => ({ id: p.id, name: p.name, ids: [...new Set(p.ids.filter(id => initialIds.has(id)))] }));
  const builtInSelections = { demo: ['s01', 's02', 's19'], architecture: data.chapters.filter(c => c.group === 'Architecture').map(c => c.id), scaling: data.chapters.filter(c => c.group === 'Scaling').map(c => c.id) };
  const validPreset = id => id === 'custom' || Object.hasOwn(builtInSelections, id) || namedSelections.some(p => p.id === id);
  const activePresets = {};
  const selectionDrafts = {};
  for (const kind of ['playlist', 'quick']) {
    activePresets[kind] = validPreset(saved.activePresets?.[kind]) ? saved.activePresets[kind] : 'custom';
    selectionDrafts[kind] = Object.fromEntries(Object.entries(saved.selectionDrafts?.[kind] || {})
      .filter(([id, ids]) => validPreset(id) && Array.isArray(ids))
      .map(([id, ids]) => [id, [...new Set(ids.filter(clipId => initialIds.has(clipId)))]]));
    // Preserve existing installations' current ticks when migrating to per-list storage.
    const ids = [...(kind === 'quick' ? quickSelected : selected)];
    selectionDrafts[kind][activePresets[kind]] = ids;
    if (!Object.hasOwn(selectionDrafts[kind], 'custom')) selectionDrafts[kind].custom = [];
  }
  let editorMode = 'playlist';
  let storageAvailable = true;
  const editorSelection = () => editorMode === 'quick' ? quickSelected : selected;
  let current = data.chapters[0];
  let mode = 'single';
  let boundaryBusy = false;
  let completed = false;
  let playRequest = 0;
  let wakeLock = null;
  let ready = false;
  const all = () => [...data.chapters, ...custom];
  const queue = (kind = mode) => all().filter(c => (kind === 'quick' ? quickSelected : selected).has(c.id)).map(c => c.id);
  const sequenceMode = () => mode !== 'single';
  const getClip = id => all().find(c => c.id === id);
  const repeat = () => $('repeat').checked;
  $('repeat').checked = saved.repeat !== false;
  video.volume = Number.isFinite(saved.volume) ? Math.max(0, Math.min(1, saved.volume)) : 1;
  video.muted = saved.muted === true;
  $('volume').value = video.volume;
  video.src = data.video;

  function notify(message, error = false) {
    $('notice').textContent = message;
    $('notice').classList.toggle('error', error);
  }
  function persist() {
    rememberSelections();
    try { localStorage.setItem(storageKey, JSON.stringify({ selected: [...selected], quickSelected: [...quickSelected], namedSelections, activePresets, selectionDrafts, clips: custom, speeds, repeat: repeat(), volume: video.volume, muted: video.muted })); storageAvailable = true; }
    catch (_) { storageAvailable = false; notify('Playback works, but this browser cannot save your choices after closing.', true); }
    $('library-hint').textContent = !storageAvailable ? 'Saving unavailable in this browser.' : 'Each list remembers your ticks automatically.';
    return storageAvailable;
  }
  function selectionChanged() {
    const items = all().filter(c => editorSelection().has(c.id));
    $('selection-count').textContent = `${items.length} selected`;
    updateSequenceDuration();
    $('play-selected').disabled = !items.length || !ready;
    $('save-selection').disabled = !items.length;
    $('return-main').disabled = !queue('playlist').length || !ready;
    document.querySelectorAll('.chapter').forEach(row => row.classList.toggle('selected', editorSelection().has(row.dataset.id)));
    persist();
    if (sequenceMode() && !queue().length) {
      video.pause(); completed = true; notify('The active sequence is empty. Check sections to play.');
    }
  }
  function updateSequenceDuration() {
    $('selection-duration').textContent = time(all().filter(c => editorSelection().has(c.id)).reduce((sum, c) => sum + (c.end - c.start) / speedFor(c.id), 0));
    $('selection-duration').title = 'One loop at your saved section speeds';
  }
  function setSectionSpeed(id, value) {
    const rate = Number(value);
    if (!getClip(id) || !speedOptions.includes(rate)) return;
    speeds[id] = rate;
    if (id === current.id) { video.playbackRate = rate; $('speed').value = String(rate); }
    document.querySelectorAll('.chapter-speed').forEach(control => { if (control.dataset.id === id) control.value = String(rate); });
    updateSequenceDuration(); persist();
    notify(`Saved ${rate}× for “${getClip(id).title}”. Each section uses its own speed.`);
  }
  function renderLibrary() {
    $('chapter-list').replaceChildren();
    let group = '';
    all().forEach((clip, index) => {
      const clipGroup = clip.group || 'My clips';
      if (clipGroup !== group) {
        const heading = document.createElement('div'); heading.className = 'group-title'; heading.textContent = group = clipGroup;
        $('chapter-list').append(heading);
      }
      const row = document.createElement('div'); row.className = 'chapter'; row.dataset.id = clip.id;
      const checkLabel = document.createElement('label'); checkLabel.className = 'chapter-check';
      const check = document.createElement('input'); check.type = 'checkbox'; check.checked = editorSelection().has(clip.id);
      check.setAttribute('aria-label', `Include ${index + 1}. ${clip.title}`);
      check.onchange = () => { if (check.checked) editorSelection().add(clip.id); else editorSelection().delete(clip.id); selectionChanged(); };
      checkLabel.append(check);
      const button = document.createElement('button'); button.className = 'chapter-play';
      button.title = `${clip.description || 'Your saved clip'} Click to play this section on its own.`;
      button.setAttribute('aria-label', `Play ${index + 1}. ${clip.title}`);
      const img = document.createElement('img'); img.src = clip.thumbnail || data.chapters.find(c => c.start <= clip.start && c.end > clip.start)?.thumbnail || 'assets/01.jpg'; img.alt = ''; img.loading = 'lazy';
      const info = document.createElement('span'); info.className = 'chapter-info';
      const title = document.createElement('span'); title.className = 'chapter-title'; title.textContent = `${String(index + 1).padStart(2, '0')}  ${clip.title}`;
      const meta = document.createElement('span'); meta.className = 'chapter-meta'; meta.textContent = `${time(clip.start)} – ${time(clip.end)}  ·  ${time(clip.end - clip.start)}`;
      info.append(title, meta); button.append(img, info);
      button.onclick = () => startClip(clip.id, 'single');
      const speed = document.createElement('select'); speed.className = 'chapter-speed'; speed.dataset.id = clip.id;
      speed.setAttribute('aria-label', `Speed for ${index + 1}. ${clip.title}`);
      speed.title = 'Saved speed for this section';
      speedOptions.forEach(rate => { const option = document.createElement('option'); option.value = rate; option.textContent = `${rate}×`; speed.append(option); });
      speed.value = String(speedFor(clip.id));
      speed.onchange = () => setSectionSpeed(clip.id, speed.value);
      row.append(checkLabel, button, speed);
      if (clip.id.startsWith('c-')) {
        const remove = document.createElement('button'); remove.className = 'delete-clip quiet'; remove.textContent = '×'; remove.setAttribute('aria-label', `Delete clip ${clip.title}`);
        remove.onclick = () => {
          if (current.id === clip.id) { video.pause(); startClip(data.chapters[0].id, 'single', false); }
          custom = custom.filter(c => c.id !== clip.id); selected.delete(clip.id); quickSelected.delete(clip.id); delete speeds[clip.id];
          namedSelections.forEach(p => { p.ids = p.ids.filter(id => id !== clip.id); });
          Object.values(selectionDrafts).forEach(drafts => { Object.keys(drafts).forEach(id => { drafts[id] = drafts[id].filter(clipId => clipId !== clip.id); }); });
          renderLibrary(); notify('Custom clip removed.');
        };
        row.append(remove);
      }
      $('chapter-list').append(row);
    });
    selectionChanged(); markActive();
  }
  function markActive() {
    document.querySelectorAll('.chapter').forEach(row => {
      const active = row.dataset.id === current.id;
      row.classList.toggle('active', active);
      row.querySelector('.chapter-play').setAttribute('aria-current', active ? 'true' : 'false');
    });
  }
  function renderCurrent() {
    video.playbackRate = speedFor(current.id);
    $('speed').value = String(speedFor(current.id));
    $('now-title').textContent = current.title;
    $('now-description').textContent = current.description || 'Your saved custom clip.';
    $('stage-title').textContent = current.title;
    $('chapter-number').textContent = `${String(all().findIndex(c => c.id === current.id) + 1).padStart(2, '0')} / ${all().length}`;
    $('seek').max = current.end - current.start;
    $('section-duration').textContent = time(current.end - current.start);
    $('repeat-target').textContent = sequenceMode() ? mode === 'quick' ? 'quick pick' : 'main loop' : 'section';
    $('clip-start').value = time(current.start, true);
    $('clip-end').value = time(current.end, true);
    $('clip-error').textContent = '';
    markActive(); renderPlayback(); updateProgress();
  }
  function renderPlayback() {
    const playing = !video.paused && !video.ended;
    $('play').textContent = playing ? 'Ⅱ Pause' : '▶ Play';
    $('stage-play').textContent = playing ? 'Pause' : 'Play';
    $('video-overlay').setAttribute('aria-label', playing ? 'Pause video' : 'Play video');
    $('video-overlay').classList.toggle('playing', playing);
    $('video-overlay').querySelector('span').textContent = playing ? 'Ⅱ' : '▶';
    $('player-shell').classList.toggle('paused', !playing);
    $('play-mode').textContent = `${playing ? 'Playing' : completed ? 'Finished' : 'Paused'} · ${mode === 'quick' ? 'Quick pick' : mode === 'playlist' ? 'Main loop' : 'Single section'}${repeat() ? ' · Loop' : ''}`;
    $('return-main').hidden = mode !== 'quick';
    $('return-main').disabled = !queue('playlist').length || !ready;
    document.querySelector('.queue-note').textContent = `Starts here or at the next tick. ${repeat() ? 'Repeat on.' : 'Repeat off.'}`;
  }
  async function maintainWakeLock() {
    try {
      if (!video.paused && !document.hidden && !wakeLock && navigator.wakeLock) {
        wakeLock = await navigator.wakeLock.request('screen');
        wakeLock.addEventListener('release', () => { wakeLock = null; });
        if (video.paused) await wakeLock.release();
      } else if (video.paused && wakeLock) await wakeLock.release();
    } catch (_) { /* Playback works even if the OS denies a wake lock. */ }
  }
  async function playVideo() {
    if (!ready) { notify('Loading the local video…'); return; }
    const request = ++playRequest;
    try { await video.play(); }
    catch (err) { if (request === playRequest && err.name !== 'AbortError') notify('Playback could not start. Press Play to try again.', true); }
  }
  function startClip(id, nextMode = mode, shouldPlay = true) {
    const clip = getClip(id);
    if (!clip || !ready) return;
    current = clip; mode = nextMode; completed = false; boundaryBusy = true;
    video.currentTime = clip.start;
    renderCurrent();
    notify(sequenceMode() ? `Playing ${mode === 'quick' ? 'quick pick' : 'main loop'}: ${queue().length} checked sections${repeat() ? ' on repeat' : ''}.` : 'Playing this section only. Use Play selected for your checked sequence.');
    if (shouldPlay) playVideo(); else video.pause();
    // A zero-distance seek may not dispatch seeked in every browser.
    if (!video.seeking) boundaryBusy = false;
  }
  function togglePlay() {
    if (!ready) return;
    if (!video.paused) { ++playRequest; video.pause(); }
    else if (sequenceMode() && !queue().length) notify('Check at least one section first.');
    else if (completed || video.currentTime >= current.end - 0.02) { if (sequenceMode()) playSelection(mode); else startClip(current.id); }
    else playVideo();
  }
  function onBoundary() {
    if (boundaryBusy || video.seeking || completed) return;
    boundaryBusy = true;
    const ids = queue();
    const next = sequenceMode() ? (ids.includes(current.id) ? nextId(ids, current.id, repeat()) : selectionStart(ids, current.id, all().map(c => c.id), false)) : repeat() ? current.id : null;
    if (next) startClip(next);
    else {
      ++playRequest; video.pause(); completed = true;
      video.currentTime = Math.max(current.start, current.end - 1 / 60);
      renderPlayback();
      notify(sequenceMode() ? 'Sequence finished. Press Play to continue with the next checked section.' : 'Section finished. Replay it or choose another section.');
      boundaryBusy = false;
    }
  }
  function updateProgress() {
    const relative = Math.max(0, Math.min(current.end - current.start, video.currentTime - current.start));
    $('seek').value = relative;
    $('elapsed').textContent = time(relative);
    $('absolute-time').textContent = `Video ${time(video.currentTime)} / ${time(data.duration)}`;
  }
  function tick() {
    if (!video.paused && !video.seeking && !boundaryBusy && video.currentTime >= current.end - 0.012) onBoundary();
    updateProgress();
  }
  // Video-frame callbacks follow decoded frames; timeupdate also covers hidden windows.
  function frame() { tick(); video.requestVideoFrameCallback(frame); }
  if (video.requestVideoFrameCallback) video.requestVideoFrameCallback(frame);
  else { const frameLoop = () => { tick(); requestAnimationFrame(frameLoop); }; requestAnimationFrame(frameLoop); }
  video.addEventListener('timeupdate', tick);
  video.addEventListener('ended', onBoundary);
  video.addEventListener('seeked', () => { boundaryBusy = false; updateProgress(); });
  video.addEventListener('loadedmetadata', () => {
    if (Math.abs(video.duration - data.duration) > 0.1) { notify('This movie does not match the saved chapters. Restore the original bonsai_demo.mp4.', true); return; }
    ready = true; selectionChanged(); renderCurrent();
    notify('Tick sections, then Play selected to loop through your choices.');
  });
  video.addEventListener('error', () => { ready = false; $('play-selected').disabled = true; notify('Cannot open the video. Keep demo_app beside the original bonsai_demo.mp4, then reopen Start BONSAI.', true); });
  ['play', 'pause', 'ended'].forEach(event => video.addEventListener(event, () => { renderPlayback(); maintainWakeLock(); }));
  video.addEventListener('play', () => $('video-overlay').classList.add('has-played'), { once: true });
  document.addEventListener('visibilitychange', maintainWakeLock);
  video.addEventListener('volumechange', () => { $('mute').textContent = video.muted || video.volume === 0 ? 'Muted' : 'Sound on'; $('mute').setAttribute('aria-pressed', video.muted || video.volume === 0); $('volume').value = video.volume; persist(); });
  $('play').onclick = $('video-overlay').onclick = $('stage-play').onclick = togglePlay;
  $('replay').onclick = $('stage-replay').onclick = () => startClip(current.id);
  function navigate(direction) {
    const ids = sequenceMode() ? queue() : all().map(c => c.id);
    if (!ids.length) return;
    const index = ids.indexOf(current.id);
    startClip(ids[(Math.max(0, index) + direction + ids.length) % ids.length]);
  }
  $('previous').onclick = $('stage-back').onclick = () => navigate(-1);
  $('next').onclick = $('stage-next').onclick = () => navigate(1);
  $('seek').oninput = () => { completed = false; video.currentTime = current.start + Math.min(Number($('seek').value), current.end - current.start - 0.02); updateProgress(); };
  function seekBy(delta) { completed = false; video.currentTime = Math.max(current.start, Math.min(current.end - 0.02, video.currentTime + delta)); }
  function playSelection(kind) {
    if (!ready) return;
    const ids = queue(kind);
    if (!ids.length) { notify('Check at least one section first.'); return; }
    const canResume = !completed && video.currentTime >= current.start && video.currentTime < current.end - 0.02;
    const id = selectionStart(ids, current.id, all().map(c => c.id), canResume);
    if (id === current.id && canResume) {
      mode = kind; completed = false; renderCurrent(); playVideo();
      notify(`Continuing ${kind === 'quick' ? 'quick pick' : 'main loop'} from the current position.`);
    } else startClip(id, kind);
  }
  function switchEditor(kind) {
    editorMode = kind;
    $('edit-main').setAttribute('aria-pressed', kind === 'playlist');
    $('edit-quick').setAttribute('aria-pressed', kind === 'quick');
    $('section-library').classList.toggle('quick-edit', kind === 'quick');
    $('play-selected').textContent = kind === 'quick' ? '▶ Play quick pick' : '▶ Play selected sections';
    $('preset').value = activePresets[kind]; renderLibrary();
  }
  function replaceEditorSelection(ids) {
    if (editorMode === 'quick') quickSelected = new Set(ids); else selected = new Set(ids);
    renderLibrary();
  }
  function rememberSelections() {
    selectionDrafts.playlist[activePresets.playlist] = [...selected];
    selectionDrafts.quick[activePresets.quick] = [...quickSelected];
  }
  function loadSelection(id) {
    if (!validPreset(id)) return;
    rememberSelections();
    const drafts = selectionDrafts[editorMode];
    const ids = Object.hasOwn(drafts, id) ? drafts[id] : builtInSelections[id] || namedSelections.find(p => p.id === id)?.ids || [];
    activePresets[editorMode] = id;
    $('preset').value = id;
    replaceEditorSelection(ids.filter(clipId => getClip(clipId)));
  }
  $('edit-main').onclick = () => switchEditor('playlist');
  $('edit-quick').onclick = () => switchEditor('quick');
  $('return-main').onclick = () => { switchEditor('playlist'); playSelection('playlist'); };
  $('play-selected').onclick = () => playSelection(editorMode);
  $('select-all').onclick = () => replaceEditorSelection(all().map(c => c.id));
  $('select-none').onclick = () => { editorSelection().clear(); renderLibrary(); };
  $('preset').onchange = () => loadSelection($('preset').value);
  function renderSavedSelections(chosen = activePresets[editorMode]) {
    $('saved-presets').replaceChildren();
    namedSelections.forEach(p => { const option = document.createElement('option'); option.value = p.id; option.textContent = p.name; $('saved-presets').append(option); });
    $('preset').value = chosen;
  }
  let editingSavedId = null;
  $('save-selection').onclick = () => {
    const existing = namedSelections.find(p => p.id === $('preset').value);
    editingSavedId = existing?.id || null;
    $('selection-name').value = existing?.name || '';
    $('delete-selection').hidden = !existing;
    $('save-selection-error').textContent = '';
    $('save-selection-dialog').showModal(); $('selection-name').focus();
  };
  $('cancel-save-selection').onclick = () => $('save-selection-dialog').close();
  $('save-selection-form').onsubmit = event => {
    event.preventDefault();
    const name = $('selection-name').value.trim();
    if (!name || !editorSelection().size) { $('save-selection-error').textContent = 'Enter a name and check at least one section.'; return; }
    const existing = namedSelections.find(p => p.name.toLowerCase() === name.toLowerCase());
    const preset = { id: existing?.id || `saved-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, name, ids: queue(editorMode) };
    rememberSelections();
    if (existing) Object.assign(existing, preset); else namedSelections.push(preset);
    activePresets[editorMode] = preset.id;
    renderSavedSelections(preset.id);
    if (!persist()) { $('save-selection-error').textContent = 'The browser could not save this selection. It is available only until you close the app.'; return; }
    $('save-selection-dialog').close(); notify(`Saved “${name}”. Load it from the selection menu any time.`);
  };
  $('delete-selection').onclick = () => {
    namedSelections = namedSelections.filter(p => p.id !== editingSavedId);
    for (const kind of ['playlist', 'quick']) {
      delete selectionDrafts[kind][editingSavedId];
      if (activePresets[kind] === editingSavedId) {
        activePresets[kind] = 'custom';
        if (kind === 'quick') quickSelected = new Set(selectionDrafts[kind].custom); else selected = new Set(selectionDrafts[kind].custom);
      }
    }
    renderSavedSelections(); renderLibrary(); $('save-selection-dialog').close(); notify('Saved selection deleted. Restored your custom selection.');
  };
  $('repeat').onchange = () => { persist(); renderPlayback(); };
  $('volume').oninput = () => { video.volume = Number($('volume').value); if (video.volume > 0) video.muted = false; };
  $('mute').onclick = () => { if (video.volume === 0 || video.muted) { if (video.volume === 0) video.volume = 1; video.muted = false; } else video.muted = true; };
  $('speed').onchange = () => setSectionSpeed(current.id, $('speed').value);
  async function toggleStage() {
    const shell = $('player-shell');
    if (shell.classList.contains('stage-mode')) { shell.classList.remove('stage-mode'); if (document.fullscreenElement) await document.exitFullscreen(); }
    else { shell.classList.add('stage-mode'); try { await shell.requestFullscreen(); } catch (_) { /* The in-window stage still maximizes the video. */ } }
  }
  $('stage').onclick = $('stage-exit').onclick = toggleStage;
  $('fullscreen').onclick = toggleStage;
  document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) $('player-shell').classList.remove('stage-mode'); });
  $('toggle-library').onclick = () => { const hidden = document.body.classList.toggle('library-hidden'); $('toggle-library').setAttribute('aria-expanded', !hidden); $('toggle-library').textContent = hidden ? 'Show sections' : 'Hide sections'; };
  $('help').onclick = () => $('shortcuts').showModal();
  function mark(which) {
    $('clip-editor').open = true;
    $(which === 'in' ? 'clip-start' : 'clip-end').value = time(video.currentTime, true);
  }
  $('mark-in').onclick = () => mark('in'); $('mark-out').onclick = () => mark('out');
  $('save-clip').onclick = () => {
    const clip = { id: `c-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, title: $('clip-name').value.trim(), start: parseTime($('clip-start').value), end: Math.min(parseTime($('clip-end').value), data.duration), group: 'My clips' };
    const rawEnd = parseTime($('clip-end').value);
    if (!clip.title) { $('clip-error').textContent = 'Give this clip a name.'; return; }
    if (rawEnd > data.duration + 0.001 || !validClip(clip, data.duration)) { $('clip-error').textContent = `Use valid times between 0:00 and ${time(data.duration, true)}. End must be at least 0.25 seconds after start.`; return; }
    custom.push(clip); editorSelection().add(clip.id); renderLibrary();
    $('clip-error').textContent = ''; $('clip-name').value = ''; notify(`Saved “${clip.title}” and checked it for your sequence.`);
    $('chapter-list').lastElementChild.scrollIntoView({ block: 'nearest' });
  };
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && $('player-shell').classList.contains('stage-mode') && !document.fullscreenElement) { $('player-shell').classList.remove('stage-mode'); return; }
    if ($('shortcuts').open || $('save-selection-dialog').open || event.ctrlKey || event.altKey || event.metaKey || /^(INPUT|SELECT|TEXTAREA)$/.test(event.target.tagName)) return;
    if (event.key === ' ' && /^(BUTTON|SUMMARY)$/.test(event.target.tagName)) return;
    const handlers = { ' ': togglePlay, k: togglePlay, r: () => startClip(current.id), n: () => navigate(1), p: () => navigate(-1), ArrowLeft: () => seekBy(-5), ArrowRight: () => seekBy(5), f: toggleStage, m: () => $('mute').click(), i: () => mark('in'), o: () => mark('out') };
    const handler = handlers[event.key] || handlers[event.key.toLowerCase()];
    if (handler) { event.preventDefault(); if (!event.repeat) handler(); }
  });
  renderSavedSelections(); renderLibrary(); renderCurrent();
  $('scene-count').textContent = `${data.chapters.length} scenes · ${time(data.duration)}`;
  $('mute').textContent = video.muted || video.volume === 0 ? 'Muted' : 'Sound on';
})();
