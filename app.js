'use strict';
/* 무대 동선 편집기 — 의존성 없는 단일 스크립트 */
(() => {
  const $ = (s) => document.querySelector(s);
  const STORE_KEY = 'stageBlocking.project.v1';
  const PALETTE = ['#38bdf8', '#a78bfa', '#f472b6', '#fb923c', '#facc15', '#4ade80', '#2dd4bf', '#f87171', '#e5e7eb', '#94a3b8'];
  const ACCENT = '#2dd4bf';
  const uid = () => Math.random().toString(36).slice(2, 10);
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const round1 = (v) => Math.round(v * 10) / 10;
  const round3 = (v) => Math.round(v * 1000) / 1000;
  const ease = (k) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
  const fEnd = (f) => f.start + f.dur;
  const fmtTime = (t) => {
    t = Math.max(0, t);
    const m = Math.floor(t / 60);
    const s = t - m * 60;
    return `${String(m).padStart(2, '0')}:${s.toFixed(1).padStart(4, '0')}`;
  };

  /* ---------- 조명 기본값 ---------- */
  const WASH0 = { color: '#ffffff', level: 0.5 };
  const LIGHT0 = { x: 0, y: 0, r: 1.5, level: 0.9, color: '#fff3d6', follow: '' };
  const LIGHT_FROM = { top: '바로 위에서', front: '객석 쪽에서', back: '무대 뒤에서' };
  /** 앞 대형의 조명에서 넘어오는 방식 */
  const LIGHT_IN = { soft: '이동하는 동안 서서히', cut: '도착할 때 바로', lead: '출발할 때 바로' };
  /** 정한 시간에 잠깐 들어가는 조명 효과 */
  const FX = { black: { name: '암전', dur: 1 }, flash: { name: '번쩍', dur: 0.6 }, strobe: { name: '깜빡이기', dur: 2 } };
  const hexOr = (v, d) => (/^#[0-9a-f]{6}$/i.test(v || '') ? v : d);
  const unit = (v, d) => (Number.isFinite(Number(v)) && v !== null ? clamp(Number(v), 0, 1) : d);
  const cleanLight = (l) => ({
    x: Number(l.x) || 0, y: Number(l.y) || 0, r: clamp(Number(l.r) || LIGHT0.r, 0.4, 8),
    level: unit(l.level, LIGHT0.level), color: hexOr(l.color, LIGHT0.color), follow: String(l.follow || ''),
  });

  /** 큐시트에서 직접 고친 칸(없는 칸은 작품에서 저절로 채움) */
  const CUE_COLS = [['time', '시간 (예상)'], ['scene', '장면/넘버'], ['what', '주요 내용'], ['who', '출연자'], ['light', '조명'], ['sound', '음향/음악'], ['prop', '특수효과/소품'], ['etc', '비고']];
  const cleanCue = (c) => Object.fromEntries(CUE_COLS.map(([k]) => k).filter((k) => c && typeof c[k] === 'string').map((k) => [k, c[k].slice(0, 500)]));

  /* ---------- 작품 데이터 ---------- */
  function defaultProject() {
    const dancers = [
      { id: uid(), name: '댄서1', color: PALETTE[0] },
      { id: uid(), name: '댄서2', color: PALETTE[1] },
      { id: uid(), name: '댄서3', color: PALETTE[2] },
    ];
    const pos = (xy) => Object.fromEntries(dancers.map((d, i) => [d.id, { x: xy[i][0], y: xy[i][1] }]));
    return {
      name: '새 작품',
      stage: { width: 10, depth: 7, side: 1.5, grid: 1, snap: true, names: true, dot: 0.5, shape: 'rect', extW: 3, extL: 4, cut: 0, high: 1, truss: false, rig: 'school', wedge: true, lit: false, scrFill: false },
      dancers,
      props: [],
      lights: [],
      images: [],
      cue: { open: true, close: true, first: {}, last: {} },
      fx: [],
      lines: [],
      comments: [],
      formations: [
        { id: uid(), name: '대형 1', start: 0, dur: 4, note: '', positions: pos([[-2, 0], [0, 0], [2, 0]]), propPos: {} },
        { id: uid(), name: '대형 2', start: 6, dur: 4, note: '', positions: pos([[0, -1.5], [-1.5, 1], [1.5, 1]]), propPos: {} },
      ],
    };
  }

  function normalizeProject(p) {
    if (!p || typeof p !== 'object') throw new Error('작품 형식이 아닙니다');
    const def = defaultProject();
    const stage = Object.assign({}, def.stage, p.stage || {});
    for (const k of ['width', 'depth', 'side', 'grid', 'dot', 'extW', 'extL', 'cut', 'high']) {
      if (!Number.isFinite(Number(stage[k]))) stage[k] = def.stage[k];
      stage[k] = Number(stage[k]);
    }
    if (stage.shape !== 't') stage.shape = 'rect';
    if (!['festival', 'hall'].includes(stage.rig)) stage.rig = 'school';
    stage.wedge = stage.wedge !== false;
    stage.lit = !!stage.lit;
    stage.scrFill = !!stage.scrFill;
    const images = (Array.isArray(p.images) ? p.images : []).filter((m) => m && m.id).map((m) => ({ id: String(m.id), name: String(m.name || '사진') }));
    // 철골 설정이 생기기 전에 만든 T자 작품은 켠 것으로 봄
    stage.truss = p.stage && p.stage.truss !== undefined ? !!p.stage.truss : stage.shape === 't';
    const dancers = Array.isArray(p.dancers)
      ? p.dancers.filter((d) => d && d.id).map((d) => ({ id: String(d.id), name: String(d.name || '댄서'), color: String(d.color || PALETTE[0]) }))
      : [];
    let formations = Array.isArray(p.formations)
      ? p.formations.filter((f) => f && f.id).map((f) => ({
        id: String(f.id),
        name: String(f.name || '대형'),
        start: Math.max(0, Number(f.start) || 0),
        dur: Math.max(0.2, Number(f.dur) || 4),
        note: String(f.note || ''),
        screen: images.some((m) => m.id === f.screen) ? f.screen : '',
        positions: typeof f.positions === 'object' && f.positions ? f.positions : {},
        propPos: typeof f.propPos === 'object' && f.propPos ? f.propPos : {},
        lights: Object.fromEntries(Object.entries(f.lights && typeof f.lights === 'object' ? f.lights : {}).filter(([, l]) => l).map(([id, l]) => [id, cleanLight(l)])),
        lightIn: LIGHT_IN[f.lightIn] ? f.lightIn : 'soft',
        cue: cleanCue(f.cue),
        cueJoin: !!f.cueJoin,
        ...(f.wash ? { wash: { color: hexOr(f.wash.color, WASH0.color), level: unit(f.wash.level, WASH0.level), ...(hexOr(f.wash.color2, '') ? { color2: f.wash.color2 } : {}) } } : {}),
      }))
      : [];
    if (!formations.length) formations = def.formations.map((f) => ({ ...f, positions: {}, propPos: {} }));
    const props = Array.isArray(p.props)
      ? p.props.filter((o) => o && o.id).map((o) => ({
        id: String(o.id),
        name: String(o.name || '소품'),
        color: String(o.color || '#f59e0b'),
        shape: o.shape === 'circle' ? 'circle' : 'rect',
        w: clamp(Number(o.w) || 1, 0.2, 10),
        h: clamp(Number(o.h) || 0.6, 0.2, 10),
        z: clamp(Number(o.z) || (o.shape === 'circle' ? 0.5 : 0.45), 0.05, 3),
        step: !!o.step,
      }))
      : [];
    const comments = Array.isArray(p.comments)
      ? p.comments.filter((c) => c && c.id).map((c) => ({
        id: String(c.id),
        time: Math.max(0, Number(c.time) || 0),
        dur: clamp(Number(c.dur) || 4, 0.5, 60),
        text: String(c.text || ''),
      }))
      : [];
    const lights = Array.isArray(p.lights)
      ? p.lights.filter((l) => l && l.id).map((l) => ({ id: String(l.id), name: String(l.name || '핀 조명'), from: LIGHT_FROM[l.from] ? l.from : 'top' }))
      : [];
    const pc = p.cue && typeof p.cue === 'object' ? p.cue : {};
    const cue = { open: pc.open !== false, close: pc.close !== false, first: cleanCue(pc.first), last: cleanCue(pc.last) };
    const fx = (Array.isArray(p.fx) ? p.fx : []).filter((c) => c && c.id && FX[c.type]).map((c) => ({
      id: String(c.id), type: c.type, time: Math.max(0, Number(c.time) || 0), dur: clamp(Number(c.dur) || FX[c.type].dur, 0.1, 60),
    }));
    const lines = (Array.isArray(p.lines) ? p.lines : []).filter((c) => c && c.id).map((c) => ({
      id: String(c.id), kind: c.kind === 'talk' ? 'talk' : 'song', text: String(c.text || ''),
      time: c.time === null || !Number.isFinite(Number(c.time)) ? null : Math.max(0, Number(c.time)),
      dur: clamp(Number(c.dur) || 3, 0.3, 60),
      who: (Array.isArray(c.who) ? c.who : []).map(String).filter((id) => dancers.some((d) => d.id === id)),
    }));
    return { name: String(p.name || '새 작품'), stage, dancers, props, lights, images, cue, fx, lines, comments, formations };
  }

  function loadProject() {
    try {
      const raw = localStorage.getItem(STORE_KEY);
      return raw ? normalizeProject(JSON.parse(raw)) : null;
    } catch (e) {
      console.warn('저장된 작품을 읽지 못했습니다', e);
      return null;
    }
  }

  let project = loadProject() || defaultProject();

  /* ---------- 화면 상태 ---------- */
  const S = {
    time: 0,
    playing: false,
    useAudio: false,
    lastTs: 0,
    sel: new Set(),
    selP: new Set(), // 고른 소품
    selL: null, // 고른 핀 조명
    tab: 'dancers',
    selComment: null,
    selF: null,
    clipboard: null,
    speed: 1,
    showPaths: true,
    tl: { pps: 40, scroll: 0 },
    music: null, // { name, blob, url, duration, peaks, rate }
    ghost: 'off', // off | prev | next | both
    view3d: false,
    cam: { yaw: 0, pitch: 0.62, zoom: 1 },
  };
  const VIEW_KEY = 'stageBlocking.view.v1';
  /** 객석 자리: 줄(f 앞, m 중간, b 뒤) + 쪽(l 왼쪽, c 가운데, r 오른쪽. 객석에서 무대를 볼 때 방향) */
  const SEAT_NAMES = {
    fc: '앞줄 가운데', fl: '앞줄 왼쪽', fr: '앞줄 오른쪽',
    mc: '중간 가운데', ml: '중간 왼쪽', mr: '중간 오른쪽',
    bc: '뒷줄 가운데', bl: '뒷줄 왼쪽', br: '뒷줄 오른쪽',
  };
  const CAM_HOME = { yaw: 0, pitch: 0.62, zoom: 1 };
  try {
    const vw = JSON.parse(localStorage.getItem(VIEW_KEY) || 'null');
    if (vw) {
      if (['off', 'prev', 'next', 'both'].includes(vw.ghost)) S.ghost = vw.ghost;
      S.view3d = !!vw.view3d;
      if (vw.cam && isFinite(vw.cam.yaw) && isFinite(vw.cam.pitch)) S.cam = { yaw: vw.cam.yaw, pitch: clamp(vw.cam.pitch, 0.12, 1.45), zoom: clamp(vw.cam.zoom || 1, 0.5, 3) };
      if (S.view3d && vw.cam && SEAT_NAMES[vw.cam.seat]) S.cam = { ...CAM_HOME, seat: vw.cam.seat, lookX: 0, lookY: 0 };
    }
  } catch (e) { /* 무시 */ }
  const saveView = () => { try { localStorage.setItem(VIEW_KEY, JSON.stringify({ ghost: S.ghost, view3d: S.view3d, cam: S.cam })); } catch (e) { /* 무시 */ } };
  const audio = new Audio();
  audio.preload = 'auto';

  /* ---------- 되돌리기 / 저장 ---------- */
  let history = [];
  let hIdx = -1;
  let saveTimer = null;
  const snapshot = () => JSON.stringify(project);

  function save() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      saveTimer = 0;
      try { localStorage.setItem(STORE_KEY, snapshot()); } catch (e) { toast('브라우저 저장 공간이 가득 찼습니다'); }
    }, 250);
  }
  /** 저장을 기다리는 사이에 창을 닫아도 남게 함 */
  function saveNow() {
    if (!saveTimer) return;
    clearTimeout(saveTimer);
    saveTimer = 0;
    try { localStorage.setItem(STORE_KEY, snapshot()); } catch (e) { /* 다음 저장 때 알림 */ }
  }
  function resetHistory() { history = [snapshot()]; hIdx = 0; updateUndo(); }
  function commit() {
    const snap = snapshot();
    if (history[hIdx] === snap) { refreshUI(); return; }
    history = history.slice(0, hIdx + 1);
    history.push(snap);
    if (history.length > 200) history.shift();
    hIdx = history.length - 1;
    save();
    refreshUI();
  }
  function restore(i) {
    hIdx = i;
    project = JSON.parse(history[hIdx]);
    const ids = new Set(project.dancers.map((d) => d.id));
    for (const id of [...S.sel]) if (!ids.has(id)) S.sel.delete(id);
    for (const id of [...S.selP]) if (!project.props.some((o) => o.id === id)) S.selP.delete(id);
    if (!project.lights.some((l) => l.id === S.selL)) S.selL = null;
    if (!project.comments.some((c) => c.id === S.selComment)) S.selComment = null;
    if (!project.formations.some((f) => f.id === S.selF)) S.selF = null;
    syncSelF();
    save();
    refreshUI();
  }
  const undo = () => { if (hIdx > 0) restore(hIdx - 1); };
  const redo = () => { if (hIdx < history.length - 1) restore(hIdx + 1); };

  /* ---------- 대형 계산 ---------- */
  const fs = () => project.formations;
  const sortF = () => project.formations.sort((a, b) => a.start - b.start);
  function ripple() {
    sortF();
    const list = fs();
    for (let i = 1; i < list.length; i++) {
      const pe = fEnd(list[i - 1]);
      if (list[i].start < pe) list[i].start = round3(pe);
    }
  }
  const idxAt = (t) => fs().findIndex((f) => t >= f.start - 1e-6 && t <= fEnd(f) + 1e-6);
  const idxOf = (id) => fs().findIndex((f) => f.id === id);
  const tlEnd = () => {
    const list = fs();
    const last = list.length ? fEnd(list[list.length - 1]) : 0;
    return Math.max(last + 1, S.music ? S.music.duration : 0, 10);
  };

  /** 대형 fi 에서 댄서의 위치(없으면 앞뒤 대형에서 빌려 옴) */
  function posOf(fi, id) {
    const list = fs();
    for (let i = fi; i >= 0; i--) if (list[i] && list[i].positions[id]) return list[i].positions[id];
    for (let i = fi + 1; i < list.length; i++) if (list[i].positions[id]) return list[i].positions[id];
    return { x: 0, y: 0 };
  }

  /** 자세: s 는 키의 비율 */
  const POSES = { stand: { name: '서기', s: 1 }, sit: { name: '앉기', s: 0.62 }, low: { name: '엎드리기', s: 0.3 } };
  const DIR_NAMES = ['정면', '오른쪽 앞', '오른쪽', '오른쪽 뒤', '뒤', '왼쪽 뒤', '왼쪽', '왼쪽 앞'];
  const normDir = (a) => ((Math.round(a) % 360) + 360) % 360;
  /** 대형 fi 에서 댄서의 자리와 모습. dir: 보는 방향(0 객석, 90 객석에서 본 오른쪽), e: 딛고 선 높이(m), s: 키 비율, on: 올라선 소품 */
  function poseAt(fi, id) {
    const p = posOf(fi, id);
    let e = 0, on = null;
    for (const o of project.props) {
      if (o.step && o.z > e && insideProp(o, propPosOf(fi, o.id), p, 0)) { e = o.z; on = o.id; }
    }
    return { ...p, dir: p.dir || 0, e, on, s: (POSES[p.pose] || POSES.stand).s };
  }

  /** 대형 fi 에서 소품의 위치(없으면 앞뒤 대형에서 빌려 옴) */
  function propPosOf(fi, id) {
    const list = fs();
    for (let i = fi; i >= 0; i--) if (list[i] && list[i].propPos && list[i].propPos[id]) return list[i].propPos[id];
    for (let i = fi + 1; i < list.length; i++) if (list[i].propPos && list[i].propPos[id]) return list[i].propPos[id];
    return { x: 0, y: project.stage.depth / 2 - 1, rot: 0 };
  }

  /** 대형 fi 의 조명(없으면 앞뒤 대형에서 빌려 옴) */
  function borrow(fi, get, none) {
    const list = fs();
    for (let i = fi; i >= 0; i--) { const v = list[i] && get(list[i]); if (v) return v; }
    for (let i = fi + 1; i < list.length; i++) { const v = get(list[i]); if (v) return v; }
    return none;
  }
  const washOf = (fi) => borrow(fi, (f) => f.wash, WASH0);
  const lightOf = (fi, id) => borrow(fi, (f) => f.lights && f.lights[id], LIGHT0);
  const rgbOf = (hex) => { const n = parseInt(hexOr(hex, '#ffffff').slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
  /** 야외 무대(동아리 축제, 학교 T자)에는 핀 조명 장비가 없음 */
  const outdoor = () => project.stage.rig === 'festival' || (project.stage.rig === 'school' && project.stage.shape === 't');
  /** 시간 t 의 조명. fr 은 같은 시간의 댄서 자리(따라가는 조명에 씀) */
  function lightsAt(fr) {
    const two = fr.mode === 't';
    const i = two ? fr.from : fr.i, j = two ? fr.to : fr.i;
    const how = two ? fs()[j].lightIn : 'soft';
    const k = !two || how === 'cut' ? 0 : how === 'lead' ? 1 : fr.k;
    const mix = (a, b) => a + (b - a) * k;
    const mixC = (a, b) => { const p = rgbOf(a), q = rgbOf(b); return p.map((v, n) => mix(v, q[n])); };
    const w0 = washOf(i), w1 = washOf(j);
    const at = (l) => (l.follow && fr.pos[l.follow]) || l;
    return withFx(fr.t, {
      wash: { rgb: mixC(w0.color, w1.color), rgb2: mixC(w0.color2 || w0.color, w1.color2 || w1.color), level: mix(w0.level, w1.level), duo: !!(w0.color2 || w1.color2) },
      spots: (outdoor() ? [] : project.lights).map((o) => {
        const a = lightOf(i, o.id), b = lightOf(j, o.id), p = at(a), q = at(b);
        return { id: o.id, name: o.name, from: o.from, x: mix(p.x, q.x), y: mix(p.y, q.y), r: mix(a.r, b.r), level: mix(a.level, b.level), rgb: mixC(a.color, b.color), follow: !!(a.follow && fr.pos[a.follow]) };
      }),
    });
  }
  /** 시간 t 에 걸린 순간 효과를 조명에 얹음 */
  function withFx(t, L) {
    L.flash = 0;
    let off = false;
    for (const c of project.fx) {
      const u = t - c.time;
      if (u < -1e-6 || u >= c.dur) continue;
      if (c.type === 'black') off = true;
      else if (c.type === 'flash') L.flash = Math.max(L.flash, 1 - u / c.dur);
      else if ((u * 3) % 1 < 0.5) L.flash = 1; // 1초에 3번까지만: 더 빠르면 보는 사람에게 위험할 수 있음
      else off = true;
    }
    if (L.flash) {
      L.wash.level += (1 - L.wash.level) * L.flash;
      for (const c of ['rgb', 'rgb2']) L.wash[c] = L.wash[c].map((v) => v + (255 - v) * L.flash);
    } else if (off) {
      L.wash.level = 0;
      for (const s of L.spots) s.level = 0;
    }
    return L;
  }
  /** 편집할 대형의 조명 표(빠진 것은 채워 넣음) */
  function editLights(fi) {
    const f = fs()[fi];
    if (!f.wash) f.wash = { ...washOf(fi) };
    if (!f.lights) f.lights = {};
    for (const o of project.lights) if (!f.lights[o.id]) f.lights[o.id] = { ...lightOf(fi, o.id) };
    return f;
  }

  /** 시간 t 의 모든 댄서·소품 위치와 구간 정보 */
  function frameAt(t) {
    const list = fs();
    const out = { t, pos: {}, props: {}, mode: 'none', i: -1, from: -1, to: -1, k: 0 };
    if (!list.length) return out;
    const fill = (fi) => {
      for (const d of project.dancers) out.pos[d.id] = poseAt(fi, d.id);
      for (const o of project.props) out.props[o.id] = propPosOf(fi, o.id);
    };
    let i = idxAt(t);
    if (i >= 0) { out.mode = 'f'; out.i = i; fill(i); return out; }
    if (t < list[0].start) { out.mode = 'f'; out.i = 0; fill(0); return out; }
    for (i = 1; i < list.length; i++) {
      if (t < list[i].start) {
        const a = fEnd(list[i - 1]);
        const span = list[i].start - a;
        const k = span > 0 ? ease(clamp((t - a) / span, 0, 1)) : 1;
        out.mode = 't'; out.from = i - 1; out.to = i; out.k = k;
        for (const d of project.dancers) {
          const p = poseAt(i - 1, d.id);
          const q = poseAt(i, d.id);
          const turn = ((q.dir - p.dir + 540) % 360) - 180; // 가까운 쪽으로 돎
          out.pos[d.id] = { ...along(p, q, k), dir: p.dir + turn * k, e: p.e + (q.e - p.e) * k, s: p.s + (q.s - p.s) * k, on: q.on || p.on, pose: k < 0.5 ? p.pose : q.pose };
        }
        for (const o of project.props) {
          const p = propPosOf(i - 1, o.id);
          const q = propPosOf(i, o.id);
          out.props[o.id] = { ...along(p, q, k), rot: (p.rot || 0) + ((q.rot || 0) - (p.rot || 0)) * k };
        }
        return out;
      }
    }
    out.mode = 'f'; out.i = list.length - 1; fill(out.i);
    return out;
  }

  /** 지금 편집할 수 있는 대형(재생 중이거나 이동 구간이면 -1) */
  function editIdx() {
    if (S.playing) return -1;
    const list = fs();
    if (list.length && S.time < list[0].start) return 0;
    return idxAt(S.time);
  }
  function syncSelF() {
    const i = idxAt(S.time);
    if (i >= 0) S.selF = fs()[i].id;
    else if (!S.selF && fs().length) S.selF = fs()[0].id;
  }
  /** 편집할 대형의 위치 표(빠진 댄서는 채워 넣음) */
  function editPositions(fi) {
    const f = fs()[fi];
    for (const d of project.dancers) if (!f.positions[d.id]) f.positions[d.id] = { ...posOf(fi, d.id) };
    return f.positions;
  }
  function editPropPositions(fi) {
    const f = fs()[fi];
    if (!f.propPos) f.propPos = {};
    for (const o of project.props) if (!f.propPos[o.id]) f.propPos[o.id] = { ...propPosOf(fi, o.id) };
    return f.propPos;
  }

  /* ---------- 무대 그리기 ---------- */
  const stageCv = $('#stage');
  const sctx = stageCv.getContext('2d');
  const tlCv = $('#timeline');
  const tctx = tlCv.getContext('2d');
  let G = { scale: 40, cx: 0, cy: 0 };
  let marquee = null;
  let pick3d = false; // 3D에서 '여러 명' 버튼을 켠 상태

  function fitCanvas(cv, ctx) {
    const dpr = window.devicePixelRatio || 1;
    const w = Math.max(1, cv.clientWidth);
    const h = Math.max(1, cv.clientHeight);
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
      cv.width = Math.round(w * dpr);
      cv.height = Math.round(h * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { w, h };
  }
  /* ---------- 무대 모양 ---------- */
  /** 도면(2026-12-22)의 학교 야외 무대. 돌출 길이는 도면 원근으로 계산한 값 */
  const SCHOOL_T = { rig: 'school', side: 1.5, shape: 't', width: 16.38, depth: 8.19, extW: 3.64, extL: 11.83, cut: 1.82, high: 1.8, truss: true };
  /** 사진에서 어림잡은 동아리 축제 무대. 바닥 판(91cm) 12×7장, 앞 가운데 8장이 한 장만큼 더 나옴 */
  const FESTIVAL = { rig: 'festival', side: 0, shape: 't', width: 10.92, depth: 6.37, extW: 7.28, extL: 0.91, cut: 0, high: 1, truss: true };
  /** 정면 사진에서 어림잡은 실내 강당. 스크린(16:9, 너비 6.7m로 봄)을 자로 씀. 돌출은 없고 뒤 모서리만 비스듬함. 깊이는 사용자가 알려 준 값(2026-12-26) */
  const HALL = { rig: 'hall', side: 0, shape: 't', width: 16.5, depth: 12.5, extW: 16.5, extL: 0, cut: 2, high: 0.9, truss: true };
  /** 지금 무대의 치수. ext: 객석 쪽으로 나온 길이, cut: 뒤쪽 모서리를 비스듬히 자른 길이 */
  function deck() {
    const st = project.stage;
    const T = st.shape === 't';
    const hw = st.width / 2, hd = st.depth / 2;
    return {
      T, hw, hd, side: st.side,
      ext: T ? st.extL : 0,
      ew: T ? Math.min(st.extW, st.width) / 2 : 0,
      cut: T ? Math.min(st.cut, hw - 0.5, st.depth - 0.5) : 0,
      high: T ? st.high : 0,
    };
  }
  /** 사진에서 읽은 앞쪽 모니터 스피커 자리. x 는 무대 가운데에서, gap 은 무대 앞 끝에서 스피커 가운데까지(m) */
  const WEDGE = { w: 0.75, d: 0.5, h: 0.38 };
  const WEDGE_SPOTS = {
    hall: { gap: 0.9, half: 8.25, xs: [-3.65, -2.55, -1.45, 2, 3.2] },
    festival: { gap: 0.3, half: 3.64, xs: [-3, -1, 1, 3] },
  };
  function wedges() {
    const spot = WEDGE_SPOTS[project.stage.rig];
    if (!spot || !project.stage.wedge) return [];
    const { hw, hd, ext, ew } = deck();
    const k = (ext > 0 ? ew : hw) / spot.half; // 폭을 고치면 간격도 같은 비율로
    return spot.xs.map((x) => ({ x: x * k, y: -hd - ext + spot.gap }));
  }
  /** 바깥 윤곽(대기 공간 포함). 앞 왼쪽 모서리부터 한 바퀴 */
  function deckOutline() {
    const { T, hw, hd, side, ext, ew, cut } = deck();
    const X = hw + side;
    if (!T) return [[-X, -hd], [X, -hd], [X, hd], [-X, hd]].map(([x, y]) => ({ x, y }));
    const right = [[ew, -hd - ext], [ew, -hd], [X, -hd], [X, hd - cut], [hw, hd - cut], [hw - cut, hd]];
    const left = right.map(([x, y]) => [-x, y]).reverse();
    return [...right, ...left].map(([x, y]) => ({ x, y }));
  }
  /** 설 수 있는 곳을 볼록한 조각들로 나눈 것 */
  function deckParts() {
    const { T, hw, hd, side, ext, ew, cut } = deck();
    const rect = (x0, y0, x1, y1) => [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
    if (!T) return [rect(-hw - side, -hd, hw + side, hd)];
    return [
      [{ x: -hw, y: -hd }, { x: hw, y: -hd }, { x: hw, y: hd - cut }, { x: hw - cut, y: hd }, { x: cut - hw, y: hd }, { x: -hw, y: hd - cut }],
      rect(-hw - side, -hd, hw + side, hd - cut),
      ...(ext > 0 ? [rect(-ew, -hd - ext, ew, -hd)] : []), // 돌출이 없으면 넓이 0인 조각을 만들지 않음
    ];
  }
  /** 무대 밖이면 가장 가까운 무대 안쪽 자리로 */
  function nearestOnDeck(p) {
    let best = null, bd = Infinity;
    for (const pts of deckParts()) {
      let inside = true;
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i], b = pts[(i + 1) % pts.length];
        const ex = b.x - a.x, ey = b.y - a.y;
        if (ex * (p.y - a.y) - ey * (p.x - a.x) < -1e-9) inside = false;
        const L = ex * ex + ey * ey;
        const k = L ? clamp(((p.x - a.x) * ex + (p.y - a.y) * ey) / L, 0, 1) : 0;
        const q = { x: a.x + ex * k, y: a.y + ey * k };
        const d = Math.hypot(q.x - p.x, q.y - p.y);
        if (d < bd) { bd = d; best = q; }
      }
      if (inside) return { x: p.x, y: p.y };
    }
    return best;
  }
  /** T자 무대에서 넓은 쪽과 돌출 쪽을 오갈 때 허공을 지나지 않게 거쳐 갈 점(필요 없으면 null) */
  function viaPoint(p, q) {
    const { T, hd, ew } = deck();
    if (!T || (p.y < -hd) === (q.y < -hd)) return null;
    const k = (-hd - p.y) / (q.y - p.y);
    const x = p.x + (q.x - p.x) * k;
    const lim = Math.max(0, ew - 0.4); // 모서리에서 조금 안쪽
    return Math.abs(x) <= lim ? null : { x: clamp(x, -lim, lim), y: -hd };
  }
  /** p 에서 q 로 k(0~1)만큼 간 자리 */
  function along(p, q, k) {
    const m = viaPoint(p, q);
    const mix = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
    if (!m) return mix(p, q, k);
    const d1 = Math.hypot(m.x - p.x, m.y - p.y), d2 = Math.hypot(q.x - m.x, q.y - m.y);
    const d = k * (d1 + d2);
    return d <= d1 ? mix(p, m, d1 ? d / d1 : 1) : mix(m, q, d2 ? (d - d1) / d2 : 1);
  }
  /** 버전 34~35 에서 무대 밖(off)으로 보낸 댄서를 가까운 대형의 자리나 무대 가장자리로 되돌림 */
  function bringBack() {
    const list = fs();
    list.forEach((f, i) => {
      for (const [id, p] of Object.entries(f.positions)) {
        if (!p || !p.off) continue;
        let q = null;
        for (let g = 1; g < list.length && !q; g++) {
          q = [list[i - g], list[i + g]].map((o) => o && o.positions[id]).find((o) => o && !o.off) || null;
        }
        f.positions[id] = nearestOnDeck(q || p);
      }
    });
  }
  /** 무대 모양이 바뀐 뒤 밖에 남은 사람·소품을 안으로 옮기고, 옮긴 수를 돌려줌 */
  function pullInside() {
    let n = 0;
    for (const f of fs()) {
      for (const map of [f.positions, f.propPos]) {
        for (const id of Object.keys(map || {})) {
          const p = map[id], q = nearestOnDeck(p);
          if (Math.hypot(q.x - p.x, q.y - p.y) > 0.01) { map[id] = { ...p, x: q.x, y: q.y }; n++; }
        }
      }
    }
    return n;
  }

  function layoutStage(w, h) {
    const ext = deck().ext;
    const st = project.stage;
    const totW = st.width + 2 * st.side;
    const padX = 18, padTop = 36, padBot = 36;
    const sc = Math.max(4, Math.min((w - 2 * padX) / totW, (h - padTop - padBot) / (st.depth + ext)));
    G = { scale: sc, cx: w / 2, cy: padTop + (h - padTop - padBot) / 2 + (ext / 2) * sc };
  }
  const toScreen = (p) => ({ x: G.cx + p.x * G.scale, y: G.cy + p.y * G.scale });
  const toWorld = (sx, sy) => ({ x: (sx - G.cx) / G.scale, y: (sy - G.cy) / G.scale });
  const dotR = () => Math.max(9, (project.stage.dot / 2) * G.scale);

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  /* ---------- 고스트 ---------- */
  /** mode: off | prev | next | both → 보여 줄 대형 번호 목록 */
  function ghostRefs(fr, mode) {
    const out = [];
    if (!mode || mode === 'off' || fr.mode === 'none') return out;
    const n = fs().length;
    const prev = fr.mode === 't' ? fr.from : fr.i - 1;
    const next = fr.mode === 't' ? fr.to : fr.i + 1;
    if ((mode === 'prev' || mode === 'both') && prev >= 0) out.push({ kind: 'prev', i: prev });
    if ((mode === 'next' || mode === 'both') && next < n) out.push({ kind: 'next', i: next });
    return out;
  }
  const GHOST_NAMES = { off: '고스트 끔', prev: '고스트: 이전 대형', next: '고스트: 다음 대형', both: '고스트: 앞뒤 대형' };
  function setGhost(mode, announce) {
    S.ghost = mode;
    $('#ghost').value = mode;
    saveView();
    drawStage();
    if (announce) toast(GHOST_NAMES[mode]);
  }
  /** 켜 두면 3D에서 빈 곳을 끌 때 화면을 돌리는 대신 네모를 그려 고름 */
  function setPick3d(on) {
    pick3d = on;
    $('#btnPick3d').classList.toggle('on', on);
    $('#btnPick3d').setAttribute('aria-pressed', on);
    if (S.view3d) stageCv.style.cursor = on ? 'crosshair' : 'grab';
  }
  function setCam(cam) {
    S.cam = cam;
    $('#seat').value = cam.seat || '';
    $('#btnPick3d').disabled = !!cam.seat;
    if (cam.seat) setPick3d(false);
    saveView();
    drawStage();
  }
  function setView3d(on, quiet) {
    S.view3d = on;
    $('#btn2d').classList.toggle('on', !on);
    $('#btn3d').classList.toggle('on', on);
    $('#camTools').hidden = !on;
    $('#stageWrap').classList.toggle('is3d', on);
    drag = null; marquee = null;
    setPick3d(false);
    $('#btnPick3d').disabled = !!S.cam.seat;
    stageCv.style.cursor = on ? 'grab' : 'default';
    saveView();
    drawStage();
    if (on && !quiet) toast('3D 보기: 댄서·소품을 끌면 옮겨지고, 빈 곳을 끌면 화면이 돌아갑니다');
  }
  function drawGhostLegend(ctx, gh, x, y) {
    const list = fs();
    ctx.save();
    ctx.font = '12px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'bottom';
    let yy = y;
    for (const g of gh.slice().reverse()) {
      const label = `${g.kind === 'next' ? '다음' : '이전'}: ${list[g.i].name}`;
      ctx.beginPath();
      ctx.arc(x + 6, yy - 7, 5, 0, Math.PI * 2);
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1.5;
      if (g.kind === 'prev') ctx.setLineDash([2, 2]);
      else { ctx.fillStyle = 'rgba(203, 213, 225, .35)'; ctx.fill(); }
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#8b95a3';
      ctx.fillText(label, x + 16, yy);
      yy -= 18;
    }
    ctx.restore();
  }

  /* ---------- 3D 보기 ---------- */
  const shade = (hex, k) => {
    const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
    if (!m) return hex;
    const n = parseInt(m[1], 16);
    const f = (c) => Math.round(clamp(k >= 0 ? c + (255 - c) * k : c * (1 + k), 0, 255));
    return `rgb(${f((n >> 16) & 255)}, ${f((n >> 8) & 255)}, ${f(n & 255)})`;
  };
  /** 객석 자리의 눈 위치와 바라보는 곳 */
  function seatView(cam) {
    const dk = deck(), W = project.stage.width;
    const [row, col] = cam.seat;
    const side = col === 'l' ? -1 : col === 'r' ? 1 : 0;
    const runway = dk.ext > 2; // 돌출이 긴 무대는 돌출 끝을 기준으로 앉음
    const eye = {
      x: side * (runway && row === 'f' ? dk.ew + 2.5 : W * 0.42),
      y: -dk.hd - dk.ext - { f: runway && side ? 1.5 : 3, m: 9, b: 18 }[row],
      z: -dk.high + (outdoor() ? 1.6 : 1.2), // 야외는 서서, 실내는 앉아서
    };
    const to = { x: eye.x * (row === 'f' ? 0.4 : 0.15), y: runway ? -dk.hd : 0, z: 1 };
    const d = Math.hypot(to.x - eye.x, to.y - eye.y);
    const ang = Math.atan2(to.x - eye.x, to.y - eye.y) + (cam.lookX || 0);
    return { eye, tgt: { x: eye.x + Math.sin(ang) * d, y: eye.y + Math.cos(ang) * d, z: eye.z + d * Math.tan(Math.atan2(to.z - eye.z, d) + (cam.lookY || 0)) } };
  }
  /** 카메라: yaw(좌우 돌기), pitch(내려다보는 각도), zoom */
  function makeCam(cam, w, h) {
    const dk = deck();
    const st = project.stage;
    const W = st.width + 2 * st.side, D = st.depth + dk.ext;
    const R = Math.max(W, D) * 1.6;
    const ty = -dk.ext / 2; // 보는 가운데
    const cp = Math.cos(cam.pitch);
    const seat = cam.seat ? seatView(cam) : null;
    const eye = seat ? seat.eye : { x: R * cp * Math.sin(cam.yaw), y: -R * cp * Math.cos(cam.yaw) + ty, z: R * Math.sin(cam.pitch) };
    const tgt = seat ? seat.tgt : { x: 0, y: ty, z: 0.6 };
    let f = { x: tgt.x - eye.x, y: tgt.y - eye.y, z: tgt.z - eye.z };
    const fl = Math.hypot(f.x, f.y, f.z); f = { x: f.x / fl, y: f.y / fl, z: f.z / fl };
    let r = { x: f.y, y: -f.x, z: 0 }; // f × (0,0,1)
    const rl = Math.hypot(r.x, r.y) || 1; r = { x: r.x / rl, y: r.y / rl, z: 0 };
    const u = { x: r.y * f.z - r.z * f.y, y: r.z * f.x - r.x * f.z, z: r.x * f.y - r.y * f.x };
    const raw = (x, y, z) => {
      const dx = x - eye.x, dy = y - eye.y, dz = z - eye.z;
      const zc = Math.max(0.05, dx * f.x + dy * f.y + dz * f.z);
      return { x: (dx * r.x + dy * r.y + dz * r.z) / zc, y: (dx * u.x + dy * u.y + dz * u.z) / zc, z: zc };
    };
    // 무대 바닥과 사람 키 높이가 화면에 꽉 차도록 맞춤
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const c of deckOutline()) for (const Z of [-dk.high, dk.T && c.y > dk.hd - 0.01 ? 3.6 : 1.8]) {
      const q = raw(c.x, c.y, Z);
      x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y);
    }
    if (st.truss) { // 뒤쪽 철골 꼭대기까지 보이게
      const m = trussModel();
      for (const X of [-m.inX, m.inX]) {
        const q = raw(X, m.backY, m.top + 0.3);
        x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y);
      }
    }
    const pad = 36;
    let foc = Math.min((w - 2 * pad) / (x1 - x0), (h - 2 * pad) / (y1 - y0));
    // 객석에서는 눈으로 보는 넓이(45~95도) 안에서만 맞춤. 앞줄은 무대 양 끝이 화면을 벗어남
    if (seat) foc = clamp(foc, w / 2 / Math.tan(0.83), w / 2 / Math.tan(0.39));
    foc *= cam.zoom || 1;
    const ox = seat ? w / 2 : w / 2 - foc * (x0 + x1) / 2, oy = seat ? h * 0.56 : h / 2 + foc * (y0 + y1) / 2;
    const P = (x, y, z) => { const q = raw(x, y, z); return { x: ox + foc * q.x, y: oy - foc * q.y, z: q.z }; };
    P.eye = eye;
    /** 화면의 한 점이 가리키는, 높이 hz 인 수평면 위의 자리(지평선 위쪽이면 null) */
    P.at = (sx, sy, hz) => {
      const a = (sx - ox) / foc, b = (oy - sy) / foc;
      const dz = f.z + r.z * a + u.z * b;
      if (dz > -1e-3) return null;
      const k = (hz - eye.z) / dz;
      return { x: eye.x + (f.x + r.x * a + u.x * b) * k, y: eye.y + (f.y + r.y * a + u.y * b) * k };
    };
    P.size = (m, z) => (foc * m) / z; // 깊이 z 에서 m 미터의 화면 크기
    return P;
  }
  function poly(ctx, pts) {
    ctx.beginPath();
    pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.closePath();
  }
  /* ---------- 철골·스크린(도면에서 읽은 배치) ---------- */
  const BAY = 2.07; // 비계 한 칸
  let trussCache = { key: '', data: null };
  /** 선은 { a, b, side }, 판은 { pts, side }. side: 무대의 어느 쪽에 있는지(back|left|right|front) */
  function trussModel() {
    const dk = deck();
    const rig = project.stage.rig;
    const key = rig + JSON.stringify(dk);
    if (trussCache.key === key) return trussCache.data;
    if (rig === 'festival' || rig === 'hall') {
      trussCache = { key, data: rig === 'hall' ? hallModel(dk) : festivalModel(dk) };
      return trussCache.data;
    }
    const lines = [], panels = [], seen = new Set();
    const level = (n) => 0.25 - dk.high + BAY * n;
    const add = (side, a, b) => {
      const id = [a, b].map((q) => q.map((v) => v.toFixed(2)).join()).sort().join('|');
      if (!seen.has(id)) { seen.add(id); lines.push({ side, a, b }); }
    };
    /** 네모 칸 하나를 n0 층부터 n1 층까지. faces: 대각선을 넣을 면 */
    const bay = (side, x0, x1, y0, y1, n0, n1, faces) => {
      const c = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
      for (const [x, y] of c) add(side, [x, y, n0 ? level(n0) : -dk.high], [x, y, level(n1) + 0.25]);
      for (let n = n0; n <= n1; n++) {
        for (let i = 0; i < 4; i++) {
          const p = c[i], q = c[(i + 1) % 4];
          add(side, [...p, level(n)], [...q, level(n)]);
          if (n < n1 && faces.includes(i)) add(side, n % 2 ? [...p, level(n)] : [...q, level(n)], n % 2 ? [...q, level(n + 1)] : [...p, level(n + 1)]);
        }
      }
    };
    const inX = dk.hw + 0.75;       // 옆 철골의 안쪽 면
    const backY = dk.hd + 0.11;     // 뒤 철골의 앞면
    const stepY = backY - dk.cut;   // 모서리 쪽은 잘린 만큼 앞으로
    const posts = [0.54];
    while (posts[posts.length - 1] + BAY <= inX - 0.8) posts.push(posts[posts.length - 1] + BAY);
    const last = posts[posts.length - 1];
    // 뒤: 가운데는 한 층 더 높음
    bay('back', -0.54, 0.54, backY, backY + BAY, 0, 5, []);
    for (let i = 1; i < posts.length; i++) {
      const top = i === posts.length - 1 && i > 1 ? 4 : 5;
      bay('back', posts[i - 1], posts[i], backY, backY + BAY, 0, top, [0]);
      bay('back', -posts[i], -posts[i - 1], backY, backY + BAY, 0, top, [0]);
    }
    if (inX - last > 0.4) for (const k of [-1, 1]) {
      bay('back', Math.min(k * last, k * inX), Math.max(k * last, k * inX), stepY, stepY + BAY, 0, 4, [0]);
    }
    // 양옆: 무대 앞쪽으로 이어지고 맨 앞 칸은 한 층 더 높은 탑
    const count = Math.max(1, Math.ceil((dk.hd * 2 - dk.cut + 1) / BAY));
    for (const k of [-1, 1]) {
      const side = k < 0 ? 'left' : 'right';
      const x0 = Math.min(k * inX, k * (inX + BAY)), x1 = Math.max(k * inX, k * (inX + BAY));
      for (let i = 0; i < count; i++) {
        const y1 = stepY - i * BAY, y0 = y1 - BAY;
        bay(side, x0, x1, y0, y1, 0, i === count - 1 ? 5 : 4, i === count - 1 ? [0, 1, 3] : [1, 3]);
        if (i === count - 1) { // 탑 꼭대기의 트러스
          const c = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], hi = level(5), lo = hi - 0.55;
          c.forEach((p, j) => {
            const q = c[(j + 1) % 4], at = (f) => [p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f];
            add(side, [...p, lo], [...q, lo]);
            for (let m = 0; m < 6; m++) add(side, [...at(m / 6), m % 2 ? hi : lo], [...at((m + 1) / 6), m % 2 ? lo : hi]);
          });
        }
      }
    }
    // 객석 쪽에 따로 서 있는 탑 두 개(T자 무대)
    if (dk.T) {
      const ty = -dk.hd - dk.ext - 2.57, tx0 = inX - 1.55;
      bay('front', tx0, tx0 + BAY, ty - BAY, ty, 0, 2, [0, 1, 2, 3]);
      bay('front', -tx0 - BAY, -tx0, ty - BAY, ty, 0, 2, [0, 1, 2, 3]);
    }
    // 스크린과 옆 판
    const panel = (kind, x0, x1, y, z0, z1) => panels.push({ kind, side: 'back', pts: [[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]] });
    const g = -dk.high, sw = Math.min(2.55, last);
    panel('screen', -sw, sw, backY - 0.06, g + 3.35, g + 3.35 + sw * 2);
    for (const k of [-1, 1]) for (const z of [g + 5.15, g + 7.2]) {
      if (last > sw + 1.5) panel('board', Math.min(k * last, k * (sw + 1.1)), Math.max(k * last, k * (sw + 1.1)), backY - 0.06, z, z + 1.27);
      if (inX - last > 1) panel('board', Math.min(k * last, k * inX), Math.max(k * last, k * inX), stepY - 0.06, z, z + 1.27);
    }
    trussCache = { key, data: { lines, panels, boxes: [], top: level(5), backY, inX } };
    return trussCache.data;
  }

  /** 축제 무대: 뒤쪽 단 위의 스크린과 세로 화면, 비계, 앞쪽 조명 트러스, 옆 계단 */
  function festivalModel(dk) {
    const lines = [], panels = [], boxes = [], lamps = [];
    const g = -dk.high, hw = dk.hw, back = dk.hd;
    const add = (side, a, b) => lines.push({ side, a, b });
    const box = (side, kind, x0, x1, y0, y1, z0, z1) => boxes.push({ side, kind, x0, x1, y0, y1, z0, z1 });
    const RZ = 0.9;                       // 뒤쪽 단의 높이(무대 바닥에서)
    const rx = hw + 0.65;
    box('back', 'riser', -rx, rx, back + 0.02, back + 2, g + 0.45, RZ);
    for (const x of [-rx, -rx / 3, rx / 3, rx]) for (const y of [back + 0.1, back + 2]) add('back', [x, y, g], [x, y, g + 0.45]);
    // 스크린 뒤 비계
    const y0 = back + 0.6, y1 = back + 1.7, n = Math.max(2, Math.round((2 * hw) / 1.82)), top = 3.95;
    const px = (i) => -hw + 0.1 + ((2 * hw - 0.2) * i) / n;
    for (let i = 0; i <= n; i++) {
      for (const y of [y0, y1]) add('back', [px(i), y, RZ], [px(i), y, top]);
      for (const z of [2.4, top]) add('back', [px(i), y0, z], [px(i), y1, z]);
      if (i < n) for (const y of [y0, y1]) {
        for (const z of [2.4, top]) add('back', [px(i), y, z], [px(i + 1), y, z]);
        for (const [a, b] of [[RZ, 2.4], [2.4, top]]) { add('back', [px(i), y, a], [px(i + 1), y, b]); add('back', [px(i), y, b], [px(i + 1), y, a]); }
      }
    }
    const panel = (kind, x0, x1, y, z0, z1) => panels.push({ kind, side: 'back', pts: [[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]] });
    const sw = Math.min(2.65, hw * 0.49);
    panel('screen', -sw, sw, back + 0.35, RZ + 0.05, 3.9);
    for (const k of [-1, 1]) for (const c of [0.65, 0.84, 1.025]) panel('strip', k * hw * c - 0.23, k * hw * c + 0.23, back + 0.3, RZ + 0.05, 3.9);
    // 객석 쪽 조명 트러스: 기둥 두 개와 가로 보
    const ty = -dk.hd - dk.ext - 2.9, tx = hw + 0.85, s = 0.22;
    const truss = (P0, axis, from, to) => {
      // axis 방향으로 뻗은 네모 트러스
      const at = (u, a, b) => (axis === 'z' ? [P0[0] + a, P0[1] + b, u] : [u, P0[1] + a, P0[2] + b]);
      const c = [[-s, -s], [s, -s], [s, s], [-s, s]], m = Math.max(1, Math.round((to - from) / 0.6)), st = (to - from) / m;
      for (const [a, b] of c) add('front', at(from, a, b), at(to, a, b));
      for (let i = 0; i <= m; i++) for (let j = 0; j < 4; j++) {
        const p = c[j], q = c[(j + 1) % 4], u = from + i * st;
        if (i % 2 === 0 || i === m) add('front', at(u, ...p), at(u, ...q));
        if (i < m) add('front', at(u, ...(i % 2 ? p : q)), at(u + st, ...(i % 2 ? q : p)));
      }
    };
    for (const k of [-1, 1]) {
      truss([k * tx, ty, 0], 'z', g, 5.9);
      for (const [a, b] of [[0.8, 0], [-0.8, 0], [0, 0.8], [0, -0.8]]) { // 받침 다리
        add('front', [k * tx, ty, g], [k * tx + a, ty + b, g]);
        add('front', [k * tx + a, ty + b, g], [k * tx, ty, g + 1.3]);
      }
    }
    truss([0, ty, 4.5], 'x', -tx + s, tx - s);
    for (let i = 0; i < 8; i++) lamps.push({ side: 'front', p: [-tx + 1.2 + ((2 * tx - 2.4) * i) / 7, ty + s, 4.2] });
    // 객석에서 볼 때 왼쪽 옆 계단 3단
    for (let i = 0; i < 3; i++) box('left', 'step', -hw - 0.95 + i * 0.31, -hw - 0.95 + (i + 1) * 0.31, -1.3, -0.4, g, g + (dk.high * (i + 1)) / 4);
    return { lines, panels, boxes, lamps, top, backY: back + 0.35, inX: rx };
  }

  /** 실내 강당: 나무 뒷벽과 스크린, 양옆 커튼, 비스듬한 옆벽, 천장 조명 세 줄 */
  function hallModel(dk) {
    const lines = [], panels = [], lamps = [];
    const hw = dk.hw, back = dk.hd, top = 6.4;
    const panel = (kind, side, a, b, z0, z1) => panels.push({ kind, side, pts: [[...a, z0], [...b, z0], [...b, z1], [...a, z1]] });
    const sw = Math.min(3.35, hw * 0.42), fx = sw * 1.19, cx = Math.min(fx + 0.75, hw - dk.cut);
    panel('wood', 'back', [-fx, back + 0.05], [fx, back + 0.05], 0, 5.05);
    panel('curtain', 'back', [-fx, back + 0.05], [fx, back + 0.05], 4.95, top);
    panel('screen', 'back', [-sw, back], [sw, back], 0.84, 0.84 + (sw * 2 * 9) / 16);
    for (const k of [-1, 1]) {
      const side = k < 0 ? 'left' : 'right';
      panel('curtain', 'back', [k * fx, back + 0.05], [k * cx, back + 0.05], 0, top);
      if (hw - dk.cut - cx > 0.05) panel('wall', 'back', [k * cx, back], [k * (hw - dk.cut), back], 0, top);
      if (dk.cut > 0) panel('wall', side, [k * (hw - dk.cut), back], [k * hw, back - dk.cut], 0, top);
      panel('wall', side, [k * hw, back - dk.cut], [k * hw, Math.max(-back, back - dk.cut - 1.2)], 0, top);
    }
    for (const [d, z, w, n] of [[0.13, 5.1, 0.5, 12], [0.28, 5.6, 0.56, 11], [0.43, 5.7, 0.54, 12]]) {
      const y = back - dk.hd * 2 * d, x = hw * w;
      lines.push({ side: 'back', a: [-x - 0.4, y, z + 0.2], b: [x + 0.4, y, z + 0.2] });
      for (let i = 0; i < n; i++) lamps.push({ side: 'back', p: [-x + (2 * x * i) / (n - 1), y, z] });
    }
    return { lines, panels, boxes: [], lamps, top, backY: back, inX: hw };
  }

  /** near=false: 무대 너머에 있는 것(먼저 그림), near=true: 카메라와 무대 사이에 있는 것(맨 나중에 그림) */
  /* ---------- 스크린 사진 ---------- */
  const pics = new Map(); // 사진 id → { cv: 그릴 캔버스, blob, thumb }
  /** 스크린의 자리. 구조물이 없는 무대는 사진을 넣었을 때만 뒷벽에 걸어 둠 */
  function screenRect() {
    const st = project.stage, dk = deck();
    if (st.truss) {
      const q = trussModel().panels.find((v) => v.kind === 'screen');
      if (!q) return null;
      const at = (n) => q.pts.map((v) => v[n]);
      return { x0: Math.min(...at(0)), x1: Math.max(...at(0)), y: Math.min(...at(1)), z0: Math.min(...at(2)), z1: Math.max(...at(2)) };
    }
    if (!fs().some((f) => f.screen)) return null;
    const half = Math.min(2.25, (dk.hw - dk.cut) * 0.8);
    return { x0: -half, x1: half, y: dk.hd - 0.02, z0: 0.5, z1: 0.5 + (half * 2 * 9) / 16 };
  }
  const flat = document.createElement('canvas'); // 스크린에 비칠 그림을 평평하게 그려 두는 곳
  let flatKey = '';
  /** 지금 스크린에 비칠 그림(없으면 null). 대형 사이에서는 서서히 바뀜 */
  function screenImage(fr, ratio, size) {
    const list = fs();
    if (fr.mode === 'none') return null;
    const two = fr.mode === 't';
    const a = pics.get(list[two ? fr.from : fr.i].screen), b = pics.get(list[two ? fr.to : fr.i].screen);
    if (!a && !b) return null;
    const k = two && a !== b ? Math.round(fr.k * 60) / 60 : 1;
    const key = [a && a.id, b && b.id, k, size, ratio.toFixed(3), project.stage.scrFill].join('|');
    if (key === flatKey) return flat;
    flatKey = key;
    flat.width = size;
    flat.height = Math.round(size / ratio);
    const c = flat.getContext('2d');
    c.imageSmoothingQuality = 'high';
    c.fillStyle = '#05070a';
    c.fillRect(0, 0, flat.width, flat.height);
    const put = (pic, alpha) => {
      if (!pic || alpha <= 0) return;
      const pw = pic.cv.width, ph = pic.cv.height;
      const s = Math[project.stage.scrFill ? 'max' : 'min'](flat.width / pw, flat.height / ph);
      c.globalAlpha = alpha;
      c.drawImage(pic.cv, (flat.width - pw * s) / 2, (flat.height - ph * s) / 2, pw * s, ph * s);
    };
    c.globalCompositeOperation = 'lighter';
    if (k < 1) put(a, 1 - k);
    put(b, k);
    c.globalCompositeOperation = 'source-over';
    return flat;
  }
  /** 비스듬히 보이는 스크린에 그림을 붙임. 작은 칸으로 나누면 원근이 맞음 */
  function drawScreen(ctx, P, fr) {
    const q = screenRect();
    if (!q || P.eye.y >= q.y) return;
    const wm = q.x1 - q.x0, hm = q.z1 - q.z0;
    const corner = [P(q.x0, q.y, q.z0), P(q.x1, q.y, q.z0), P(q.x1, q.y, q.z1), P(q.x0, q.y, q.z1)];
    if (corner.some((p) => p.z < 0.3)) return;
    // 보이는 크기에 가깝게 미리 줄여 두어야 작게 보일 때 선이 끊기지 않음
    const seen = Math.max(Math.hypot(corner[1].x - corner[0].x, corner[1].y - corner[0].y), Math.hypot(corner[2].x - corner[3].x, corner[2].y - corner[3].y)) * ctx.getTransform().a;
    const img = screenImage(fr, wm / hm, [160, 240, 360, 540, 800].find((n) => n >= seen) || 1200);
    if (!img && project.stage.truss) return; // 원래 스크린을 그대로 둠
    ctx.save();
    poly(ctx, corner);
    ctx.fillStyle = '#05070a';
    ctx.fill();
    ctx.strokeStyle = '#7f95a8';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    if (img) {
      ctx.clip();
      const N = 10, M = 6, du = img.width / N, dv = img.height / M;
      const at = (i, j) => P(q.x0 + (wm * i) / N, q.y, q.z1 - (hm * j) / M);
      const tri = (pts, a, c, e, i, j) => {
        const mx = (pts[0].x + pts[1].x + pts[2].x) / 3, my = (pts[0].y + pts[1].y + pts[2].y) / 3;
        ctx.save();
        poly(ctx, pts.map((p) => { // 칸 사이에 틈이 안 보이게 조금 넓힘
          const d = Math.hypot(p.x - mx, p.y - my) || 1;
          return { x: p.x + ((p.x - mx) / d) * 0.8, y: p.y + ((p.y - my) / d) * 0.8 };
        }));
        ctx.clip();
        ctx.transform(a.x, a.y, c.x, c.y, e.x, e.y);
        const u = Math.max(0, i * du - 4), v = Math.max(0, j * dv - 4);
        const uw = Math.min(img.width - u, du + 8), vh = Math.min(img.height - v, dv + 8);
        ctx.drawImage(img, u, v, uw, vh, u, v, uw, vh);
        ctx.restore();
      };
      const per = (p, r, n) => ({ x: (p.x - r.x) / n, y: (p.y - r.y) / n });
      for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) {
        const p0 = at(i, j), p1 = at(i + 1, j), p2 = at(i, j + 1), p3 = at(i + 1, j + 1);
        const org = (p, a, c, u, v) => ({ x: p.x - u * a.x - v * c.x, y: p.y - u * a.y - v * c.y });
        const a1 = per(p1, p0, du), c1 = per(p2, p0, dv), a2 = per(p3, p2, du), c2 = per(p3, p1, dv);
        tri([p0, p1, p2], a1, c1, org(p0, a1, c1, i * du, j * dv), i, j);
        tri([p1, p3, p2], a2, c2, org(p3, a2, c2, (i + 1) * du, (j + 1) * dv), i, j);
      }
    }
    ctx.restore();
  }

  function drawTruss(ctx, P, near, fr) {
    const dk = deck(), m = trussModel(), e = P.eye;
    const isNear = {
      back: e.y > dk.hd, left: e.x < -dk.hw, right: e.x > dk.hw, front: e.y < -dk.hd - dk.ext,
    };
    const pick = (q) => isNear[q.side] === near;
    const strokeLines = () => {
      // 굵기별로 묶어서 한 번에 그림
      const groups = new Map();
      for (const l of m.lines) {
        if (!pick(l)) continue;
        const a = P(...l.a), b = P(...l.b);
        if (a.z < 0.5 || b.z < 0.5) continue;
        const wd = clamp(Math.round(P.size(0.06, (a.z + b.z) / 2) * 2) / 2, 0.5, 4);
        if (!groups.has(wd)) groups.set(wd, new Path2D());
        const g = groups.get(wd);
        g.moveTo(a.x, a.y); g.lineTo(b.x, b.y);
      }
      ctx.strokeStyle = near ? 'rgba(125, 138, 155, .45)' : '#4d5866';
      if (near && project.stage.rig === 'festival' && isNear.front) ctx.strokeStyle = 'rgba(125, 138, 155, .16)'; // 무대 앞을 가로지르는 보는 더 옅게
      for (const [wd, g] of groups) { ctx.lineWidth = wd; ctx.stroke(g); }
    };
    const fillPanels = () => {
      for (const q of m.panels) {
        if (!pick(q)) continue;
        const pts = q.pts.map((v) => P(...v));
        if (pts.some((p) => p.z < 0.3)) continue; // 눈 뒤에 있는 것
        poly(ctx, pts);
        if (near) ctx.fillStyle = 'rgba(43, 51, 62, .55)'; // 뒤에서 볼 때는 비쳐 보이게
        else if (q.kind === 'screen') {
          const g = ctx.createLinearGradient(0, pts[2].y, 0, pts[0].y);
          g.addColorStop(0, '#31485a');
          g.addColorStop(1, '#22333f');
          ctx.fillStyle = g;
        } else ctx.fillStyle = { strip: '#3a4a6b', wood: '#4a3029', curtain: '#4a1822', wall: '#3a2220' }[q.kind] || '#29333e';
        ctx.fill();
        ctx.strokeStyle = q.kind === 'screen' ? '#7f95a8' : '#5b6877';
        ctx.lineWidth = q.kind === 'screen' ? 1.5 : 1;
        ctx.stroke();
        if (q.kind === 'screen' && !near && fr) drawScreen(ctx, P, fr);
      }
    };
    const fillBoxes = () => {
      const list = m.boxes.filter(pick).map((b) => ({ b, z: P((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, (b.z0 + b.z1) / 2).z }));
      for (const { b } of list.sort((p, q) => q.z - p.z)) {
        const v = (i, j, k) => P(i ? b.x1 : b.x0, j ? b.y1 : b.y0, k ? b.z1 : b.z0);
        const face = (show, pts, color) => {
          if (!show || pts.some((p) => p.z < 0.3)) return;
          poly(ctx, pts);
          ctx.fillStyle = color;
          ctx.fill();
          ctx.strokeStyle = '#3b4450';
          ctx.lineWidth = 1;
          ctx.stroke();
        };
        ctx.globalAlpha = near && b.kind === 'riser' ? 0.5 : 1; // 뒤에서 볼 때 무대가 비쳐 보이게
        face(e.x < b.x0, [v(0, 0, 0), v(0, 1, 0), v(0, 1, 1), v(0, 0, 1)], '#1b2129');
        face(e.x > b.x1, [v(1, 0, 0), v(1, 1, 0), v(1, 1, 1), v(1, 0, 1)], '#1b2129');
        face(e.y < b.y0, [v(0, 0, 0), v(1, 0, 0), v(1, 0, 1), v(0, 0, 1)], '#20262f');
        face(e.y > b.y1, [v(0, 1, 0), v(1, 1, 0), v(1, 1, 1), v(0, 1, 1)], '#20262f');
        face(e.z > b.z1, [v(0, 0, 1), v(1, 0, 1), v(1, 1, 1), v(0, 1, 1)], b.kind === 'riser' ? '#3a3630' : '#2b333e');
        ctx.globalAlpha = 1;
      }
    };
    const fillLamps = () => {
      for (const l of m.lamps || []) {
        if (!pick(l)) continue;
        const p = P(...l.p);
        if (p.z < 0.5) continue;
        ctx.beginPath();
        ctx.arc(p.x, p.y, clamp(P.size(project.stage.rig === 'hall' ? 0.09 : 0.13, p.z), 1.5, 9), 0, Math.PI * 2);
        ctx.fillStyle = near ? 'rgba(190, 225, 235, .2)' : 'rgba(190, 225, 235, .85)';
        ctx.fill();
      }
    };
    ctx.save();
    ctx.lineCap = 'round';
    if (near) { fillPanels(); strokeLines(); fillLamps(); fillBoxes(); } else if (project.stage.rig === 'hall') { fillPanels(); strokeLines(); fillLamps(); } else { fillBoxes(); strokeLines(); fillPanels(); fillLamps(); }
    ctx.restore();
  }

  /* ---------- 조명 그리기 ---------- */
  const rgba = (c, a) => `rgba(${Math.round(c[0])}, ${Math.round(c[1])}, ${Math.round(c[2])}, ${a})`;
  /** 조명을 끈 작품이면 null. edit: 편집 중이면 어두워도 사람이 보이게 함 */
  const DUO_MIX = 0.3; // 가운데에서 무대 너비의 이만큼씩 양쪽으로 두 색이 섞임
  function lighting(fr, edit) {
    if (!project.stage.lit || fr.mode === 'none') return null;
    const L = lightsAt(fr);
    L.min = edit ? 0.38 : 0.07;
    L.dim = (1 - L.wash.level) * (edit ? 0.55 : 0.88);
    /** 가로 자리 x 의 전체 조명 색. rgb 는 객석에서 볼 때 왼쪽(하수), rgb2 는 오른쪽(상수), 가운데에서 섞임 */
    L.at = (x) => (L.wash.duo ? L.wash.rgb.map((v, n) => v + (L.wash.rgb2[n] - v) * clamp(x / (DUO_MIX * 2 * project.stage.width) + 0.5, 0, 1)) : L.wash.rgb);
    /** 자리 (x, y) 에 선 물체의 색 */
    L.tint = (hex, p) => {
      if (!/^#[0-9a-f]{6}$/i.test(hex || '')) return hex;
      const sum = L.at(p.x || 0).map((c) => (c / 255) * L.wash.level);
      for (const s of L.spots) {
        const d = Math.hypot(p.x - s.x, p.y - s.y) / s.r;
        const f = clamp((1.15 - d) / 0.45, 0, 1) * s.level;
        for (let n = 0; n < 3; n++) sum[n] += (s.rgb[n] / 255) * f;
      }
      const avg = (sum[0] + sum[1] + sum[2]) / 3;
      const own = rgbOf(hex);
      // 조명 색을 다 입히면 누가 누군지 알기 어려워서 65%만 입힘
      return '#' + own.map((c, n) => Math.round(c * clamp(L.min + (1 - L.min) * (avg * 0.35 + sum[n] * 0.65), 0, 1)).toString(16).padStart(2, '0')).join('');
    };
    return L;
  }
  /** 핀 조명을 끌 수 있는 상태인지(조명 탭을 열고 멈춰 있을 때) */
  const lightEditing = () => !(S.view3d && S.cam.seat) && project.stage.lit && S.tab === 'lights' && editIdx() >= 0;
  /** 조명 손잡이의 화면 자리. 따라가는 조명은 댄서를 끌면 되므로 뺌 */
  function lightHandles() {
    if (!lightEditing()) return [];
    const P = S.view3d ? makeCam(S.cam, stageCv.clientWidth, stageCv.clientHeight) : null;
    return lightsAt(frameAt(S.time)).spots.filter((s) => !s.follow).map((s) => ({ s, p: P ? P(s.x, s.y, 0) : toScreen(s) }));
  }
  function drawLightHandles(ctx) {
    for (const { s, p } of lightHandles()) {
      const on = s.id === S.selL;
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(p.x, p.y - 9); ctx.lineTo(p.x + 9, p.y); ctx.lineTo(p.x, p.y + 9); ctx.lineTo(p.x - 9, p.y);
      ctx.closePath();
      ctx.fillStyle = rgba(s.rgb, 1);
      ctx.fill();
      ctx.strokeStyle = on ? '#ffffff' : '#111418';
      ctx.lineWidth = on ? 3 : 2;
      ctx.stroke();
      ctx.font = '600 11px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(17, 20, 24, .85)';
      ctx.strokeText(s.name, p.x, p.y - 12);
      ctx.fillStyle = '#fde68a';
      ctx.fillText(s.name, p.x, p.y - 12);
      ctx.restore();
    }
  }
  function hitLight(sx, sy) {
    let best = null, bd = touchMode ? 24 : 13;
    for (const { s, p } of lightHandles()) {
      const d = Math.hypot(p.x - sx, p.y - sy);
      if (d <= bd) { bd = d; best = s; }
    }
    return best;
  }
  /** 점들을 감싸는 볼록한 테두리 */
  function hull(pts) {
    const a = pts.slice().sort((p, q) => p.x - q.x || p.y - q.y);
    const half = (list) => {
      const out = [];
      for (const p of list) {
        while (out.length > 1) {
          const m = out[out.length - 1], n = out[out.length - 2];
          if ((m.x - n.x) * (p.y - n.y) - (m.y - n.y) * (p.x - n.x) > 0) break;
          out.pop();
        }
        out.push(p);
      }
      out.pop();
      return out;
    };
    return [...half(a), ...half(a.slice().reverse())];
  }
  /** 3D: 어둡게 한 뒤 바닥의 빛과 빛줄기를 더함 */
  function drawLight3D(ctx, w, h, P, L, edge, fr) {
    const dk = deck();
    const ring = (s, k) => {
      const out = [];
      for (let i = 0; i < 28; i++) { const a = (i / 28) * Math.PI * 2; out.push(P(s.x + Math.cos(a) * s.r * k, s.y + Math.sin(a) * s.r * k, 0)); }
      return out;
    };
    ctx.save();
    ctx.fillStyle = `rgba(4, 6, 9, ${L.dim})`;
    ctx.fillRect(0, 0, w, h);
    if (fs().some((f) => f.screen)) drawScreen(ctx, P, fr); // 스크린은 스스로 빛나서 어두워지지 않음
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = rgba(L.at(0), 0.05 * L.wash.level);
    if (L.wash.duo) { // 바닥이 안 보이는 객석 자리에서도 좌우 색이 드러나게 뒤쪽까지 번짐
      const W = project.stage.width, p = P(-DUO_MIX * W, 0, 0).x, q = P(DUO_MIX * W, 0, 0).x;
      const k = clamp((Math.abs(q - p) / w - 0.02) / 0.15, 0, 1), mid = L.at(0); // 옆에서 볼수록 섞인 색으로
      if (k > 0) {
        const g = ctx.createLinearGradient(p, 0, q, 0);
        g.addColorStop(0, rgba(mid.map((v, n) => v + (L.wash.rgb[n] - v) * k), (0.05 + 0.08 * k) * L.wash.level));
        g.addColorStop(1, rgba(mid.map((v, n) => v + (L.wash.rgb2[n] - v) * k), (0.05 + 0.08 * k) * L.wash.level));
        ctx.fillStyle = g;
      }
    }
    ctx.fillRect(0, 0, w, h);
    ctx.save();
    // 눈이 무대 바닥보다 낮으면 바닥이 안 보임
    if (P.eye.z > 0.03) poly(ctx, edge.map((p) => P(p.x, p.y, 0))); else ctx.beginPath();
    ctx.clip();
    if (!L.wash.duo) {
      ctx.fillStyle = rgba(L.wash.rgb, 0.2 * L.wash.level);
      ctx.fillRect(0, 0, w, h);
    } else { // 양쪽에서 겹치는 띠를 쌓아 가운데로 갈수록 섞이게
      const n = 10, W = project.stage.width, xs = edge.map((p) => p.x), ys = edge.map((p) => p.y);
      const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
      for (let i = 0; i < n; i++) {
        const x = ((i + 0.5) / n - 0.5) * 2 * DUO_MIX * W;
        for (const [c, a, b] of [[L.wash.rgb, x0, x], [L.wash.rgb2, x, x1]]) {
          ctx.fillStyle = rgba(c, (0.2 * L.wash.level) / n);
          poly(ctx, [P(a, y0, 0), P(b, y0, 0), P(b, y1, 0), P(a, y1, 0)]);
          ctx.fill();
        }
      }
    }
    for (const s of L.spots) {
      if (s.level < 0.01) continue;
      ctx.fillStyle = rgba(s.rgb, 0.042 * s.level);
      for (let k = 1.12; k > 0.5; k -= k > 0.85 ? 0.03 : 0.1) { poly(ctx, ring(s, k)); ctx.fill(); } // 가장자리로 갈수록 옅게
    }
    ctx.restore();
    // 빛줄기
    for (const s of L.spots) {
      if (s.level < 0.01) continue;
      const src = s.from === 'top' ? P(s.x, s.y, 5.6) : s.from === 'back' ? P(s.x * 0.9, dk.hd - 0.2, 5.4) : P(s.x * 0.5, -dk.hd - dk.ext - 5, 11);
      const c = P(s.x, s.y, 0);
      if (src.z < 1) continue;
      const g = ctx.createLinearGradient(src.x, src.y, c.x, c.y + 0.01);
      g.addColorStop(0, rgba(s.rgb, 0.22 * s.level));
      g.addColorStop(1, rgba(s.rgb, 0.03 * s.level));
      ctx.fillStyle = g;
      for (const k of [1, 0.7]) { poly(ctx, hull([src, ...ring(s, k)])); ctx.fill(); }
    }
    if (L.flash) { ctx.fillStyle = `rgba(255, 255, 255, ${0.3 * L.flash})`; ctx.fillRect(0, 0, w, h); }
    ctx.restore();
  }

  /** 소품의 바닥 윤곽(m) */
  function propOutline(pr, p) {
    const a = ((p.rot || 0) * Math.PI) / 180;
    const base = [];
    if (pr.shape === 'circle') {
      for (let i = 0; i < 20; i++) { const k = (i / 20) * Math.PI * 2; base.push([Math.cos(k) * pr.w / 2, Math.sin(k) * pr.h / 2]); }
    } else base.push([-pr.w / 2, -pr.h / 2], [pr.w / 2, -pr.h / 2], [pr.w / 2, pr.h / 2], [-pr.w / 2, pr.h / 2]);
    return base.map(([x, y]) => ({ x: p.x + x * Math.cos(a) - y * Math.sin(a), y: p.y + x * Math.sin(a) + y * Math.cos(a) }));
  }

  function draw3D(ctx, w, h, t, o) {
    const st = project.stage;
    const W = st.width, D = st.depth, SD = st.side;
    const dk = deck(), F = D / 2 + dk.ext; // F: 객석 쪽 끝까지
    const P = makeCam(o.cam, w, h);
    ctx.clearRect(0, 0, w, h);
    const sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#0d1014');
    sky.addColorStop(1, '#151a20');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);

    // 뒷벽
    const wallH = 3.2;
    const wx = dk.T ? W / 2 - dk.cut : W / 2 + SD;
    const bw = [P(-wx, D / 2, 0), P(wx, D / 2, 0), P(wx, D / 2, wallH), P(-wx, D / 2, wallH)];
    const fr = frameAt(t);
    if (st.truss) drawTruss(ctx, P, false, fr);
    poly(ctx, bw);
    const wg = ctx.createLinearGradient(0, bw[2].y, 0, bw[0].y);
    wg.addColorStop(0, 'rgba(30, 36, 44, .25)');
    wg.addColorStop(1, 'rgba(30, 36, 44, .9)');
    ctx.fillStyle = wg;
    if (!st.truss) { ctx.fill(); drawScreen(ctx, P, fr); }

    // 바닥
    const floor = (x0, x1) => [P(x0, -F, 0), P(x1, -F, 0), P(x1, D / 2, 0), P(x0, D / 2, 0)];
    const edge = deckOutline();
    const under = P.eye.z <= 0.03; // 눈이 무대 바닥보다 낮음: 바닥은 안 보이고 앞면이 발을 가림
    // 무대 옆면(높이): 카메라 쪽을 보는 면만, 먼 것부터
    const drawWalls = (tint) => {
      if (!(dk.high > 0)) return;
      const walls = [];
      edge.forEach((p, i) => {
        const q = edge[(i + 1) % edge.length];
        const nx = q.y - p.y, ny = p.x - q.x; // 바깥쪽 방향
        if (nx * (P.eye.x - p.x) + ny * (P.eye.y - p.y) <= 0) return;
        const pts = [P(p.x, p.y, 0), P(q.x, q.y, 0), P(q.x, q.y, -dk.high), P(p.x, p.y, -dk.high)];
        walls.push({ pts, z: (pts[0].z + pts[1].z) / 2, front: Math.abs(ny) > Math.abs(nx) });
      });
      walls.sort((m, n) => n.z - m.z).forEach((f) => {
        poly(ctx, f.pts);
        const col = f.front ? '#2b333e' : '#222932';
        ctx.fillStyle = tint ? tint(col, { x: 0, y: -F }) : col;
        ctx.fill();
        ctx.strokeStyle = '#3b4450';
        ctx.lineWidth = 1;
        ctx.stroke();
      });
    };
    if (!under) {
    drawWalls();
    ctx.save();
    poly(ctx, edge.map((p) => P(p.x, p.y, 0)));
    ctx.fillStyle = '#181c22';
    ctx.fill();
    ctx.clip();
    poly(ctx, floor(-W / 2, W / 2));
    ctx.fillStyle = '#1f252d';
    ctx.fill();
    ctx.strokeStyle = '#2a313b';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 0; x <= W / 2 + SD + 1e-6; x += st.grid) {
      for (const sx of x === 0 ? [0] : [x, -x]) {
        const a = P(sx, -F, 0), b = P(sx, D / 2, 0);
        ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
      }
    }
    for (let y = 0; y <= F + 1e-6; y += st.grid) {
      for (const sy of y === 0 ? [0] : [y, -y]) {
        const a = P(-W / 2 - SD, sy, 0), b = P(W / 2 + SD, sy, 0);
        ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
      }
    }
    ctx.stroke();
    ctx.restore();
    poly(ctx, dk.T ? edge.map((p) => P(p.x, p.y, 0)) : floor(-W / 2, W / 2));
    ctx.strokeStyle = 'rgba(45, 212, 191, .75)';
    ctx.lineWidth = 2;
    ctx.stroke();
    // 가운데 표시
    const cA = P(-0.25, 0, 0), cB = P(0.25, 0, 0), cC = P(0, -0.25, 0), cD = P(0, 0.25, 0);
    ctx.strokeStyle = 'rgba(45, 212, 191, .8)';
    ctx.beginPath();
    ctx.moveTo(cA.x, cA.y); ctx.lineTo(cB.x, cB.y);
    ctx.moveTo(cC.x, cC.y); ctx.lineTo(cD.x, cD.y);
    ctx.stroke();
    }
    ctx.fillStyle = '#8b95a3';
    ctx.font = '13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const la = P(0, -F - 0.7, -dk.high), lb = P(0, D / 2, wallH + 0.3);
    if (la.z > 0.1 && !o.cam.seat) ctx.fillText('객석 (청중)', la.x, la.y);
    if (!st.truss && !o.cam.seat) ctx.fillText('무대 뒤', lb.x, lb.y);

    const bodyR = clamp(st.dot / 2, 0.15, 0.4);
    const floorCircle = (x, y, rad, n = 24, z = 0) => {
      const pts = [];
      for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; pts.push(P(x + Math.cos(a) * rad, y + Math.sin(a) * rad, z + 0.01)); }
      return pts;
    };

    const Lt = lighting(fr, o.live && !S.playing);
    const voices = voicesAt(fr.t);
    if (Lt) drawLight3D(ctx, w, h, P, Lt, edge, fr);
    const tone = (hex, p) => (Lt ? Lt.tint(hex, p) : hex);

    // 동선(바닥에 그림)
    if (o.paths && !under) {
      let fromI = -1, toI = -1;
      if (fr.mode === 'f' && fr.i > 0) { fromI = fr.i - 1; toI = fr.i; }
      if (fr.mode === 't') { fromI = fr.from; toI = fr.to; }
      if (fromI >= 0) {
        for (const d of [...project.props, ...project.dancers]) {
          const isProp = project.props.includes(d), at = isProp ? propPosOf : posOf;
          const p = at(fromI, d.id), q = at(toI, d.id);
          if (Math.hypot(q.x - p.x, q.y - p.y) < (isProp ? 0.1 : bodyR * 1.2)) continue;
          const a = P(p.x, p.y, 0.01), b = P(q.x, q.y, 0.01);
          ctx.globalAlpha = 0.55;
          ctx.strokeStyle = d.color;
          ctx.lineWidth = 2;
          ctx.setLineDash([6, 5]);
          const via = viaPoint(p, q);
          ctx.beginPath(); ctx.moveTo(a.x, a.y);
          if (via) { const m = P(via.x, via.y, 0.01); ctx.lineTo(m.x, m.y); }
          ctx.lineTo(b.x, b.y); ctx.stroke();
          ctx.setLineDash([3, 3]);
          poly(ctx, isProp ? propOutline(d, p).map((v) => P(v.x, v.y, 0.01)) : floorCircle(p.x, p.y, bodyR * 0.9)); ctx.stroke();
          ctx.setLineDash([]);
          ctx.globalAlpha = 1;
        }
      }
    }

    // 깊이 순서로 그릴 것 모으기
    const items = [];
    const gh = ghostRefs(fr, o.ghost);
    for (const g of gh) {
      for (const d of project.dancers) {
        const gp = poseAt(g.i, d.id), cur = fr.pos[d.id] || { x: 0, y: 0 };
        if (Math.hypot(gp.x - cur.x, gp.y - cur.y) < bodyR * 1.2) continue;
        items.push({ z: P(gp.x, gp.y, 0.8).z, draw: () => drawFigure(d, gp, g.kind === 'next' ? 0.28 : 0.16, g.kind) });
      }
    }
    for (const pr of project.props) {
      const p = fr.props[pr.id];
      if (p) items.push({ z: P(p.x, p.y, 0.2).z, draw: () => drawProp(pr, p) });
    }
    for (const d of project.dancers) {
      const p = fr.pos[d.id] || { x: 0, y: 0 };
      let z = P(p.x, p.y, 0.8).z;
      const on = p.on && fr.props[p.on];
      if (on) z = Math.min(z, P(on.x, on.y, 0.2).z - 0.01); // 올라선 사람은 단상보다 나중에
      items.push({ z, draw: () => drawFigure(d, p, 1, null) });
    }
    for (const m of wedges()) items.push({ z: P(m.x, m.y, 0.2).z, draw: () => drawWedge(m) });
    items.sort((a, b) => b.z - a.z).forEach((it) => it.draw());
    if (under) drawWalls(tone);
    if (st.truss) drawTruss(ctx, P, true);

    /** 모니터 스피커: 소리 나는 비스듬한 면이 무대 안쪽을 봄 */
    function drawWedge(m) {
      const side = [[-0.25, 0], [-0.18, WEDGE.h], [0, WEDGE.h], [0.25, 0.1], [0.25, 0]];
      const at = (sx, [dy, z]) => P(m.x + (sx * WEDGE.w) / 2, m.y + dy, z);
      // 볼록한 모양이라 카메라를 보는 면만 그리면 됨
      const e = P.eye, faces = [];
      for (const sx of [-1, 1]) if (sx * (e.x - m.x) > WEDGE.w / 2) faces.push({ pts: side.map((q) => at(sx, q)), color: '#2f3741' });
      const colors = ['#3d4752', '#4f5b69', '#5f6d7d', '#2f3741'];
      for (let i = 0; i < 4; i++) {
        const [y0, z0] = side[i], [y1, z1] = side[i + 1];
        if (-(z1 - z0) * (e.y - m.y - y0) + (y1 - y0) * (e.z - z0) <= 0) continue;
        faces.push({ pts: [at(-1, side[i]), at(1, side[i]), at(1, side[i + 1]), at(-1, side[i + 1])], color: colors[i] });
      }
      ctx.save();
      ctx.lineWidth = 1;
      ctx.strokeStyle = tone('#8b98a8', m);
      for (const f of faces) { poly(ctx, f.pts); ctx.fillStyle = tone(f.color, m); ctx.fill(); ctx.stroke(); }
      ctx.restore();
    }

    function drawFigure(d, p, alpha, ghostKind) {
      const col = ghostKind ? d.color : tone(d.color, p);
      const e = p.e || 0, s = p.s || 1, seeTop = P.eye.z > e + 0.03;
      ctx.save();
      ctx.globalAlpha = alpha;
      // 그림자
      if (!seeTop) ctx.beginPath(); else poly(ctx, floorCircle(p.x, p.y, bodyR * 1.1, 24, e));
      ctx.fillStyle = ghostKind ? 'rgba(0,0,0,0)' : 'rgba(0, 0, 0, .45)';
      ctx.fill();
      if (ghostKind) {
        ctx.globalAlpha = Math.min(1, alpha * 2.5);
        ctx.strokeStyle = d.color;
        ctx.lineWidth = 1.5;
        if (ghostKind === 'prev') ctx.setLineDash([3, 3]);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.globalAlpha = alpha;
      }
      const base = P(p.x, p.y, e + 0.05), top = P(p.x, p.y, e + 1.3 * s), head = P(p.x, p.y, e + 1.55 * s);
      const bw = Math.max(3, P.size(bodyR, base.z));
      const tw = Math.max(3, P.size(bodyR * 0.85, top.z));
      const hr = Math.max(3, P.size(bodyR * 0.55, head.z));
      // 몸통(아래가 넓은 기둥)
      const g = ctx.createLinearGradient(base.x - bw, 0, base.x + bw, 0);
      g.addColorStop(0, shade(col, -0.35));
      g.addColorStop(0.45, col);
      g.addColorStop(1, shade(col, -0.5));
      ctx.beginPath();
      ctx.moveTo(base.x - bw, base.y);
      ctx.lineTo(top.x - tw, top.y);
      ctx.quadraticCurveTo(top.x, top.y - tw * 0.6, top.x + tw, top.y);
      ctx.lineTo(base.x + bw, base.y);
      ctx.ellipse(base.x, base.y, bw, bw * 0.35, 0, 0, Math.PI, false);
      ctx.closePath();
      ctx.fillStyle = g;
      ctx.fill();
      // 머리
      const hg = ctx.createRadialGradient(head.x - hr * 0.35, head.y - hr * 0.35, hr * 0.1, head.x, head.y, hr);
      hg.addColorStop(0, shade(col, Lt ? 0.2 : 0.45));
      hg.addColorStop(1, shade(col, -0.25));
      ctx.beginPath();
      ctx.arc(head.x, head.y, hr, 0, Math.PI * 2);
      ctx.fillStyle = hg;
      ctx.fill();
      if (!ghostKind) { // 앞뒤를 알아볼 수 있게 얼굴과 가슴을 그림
        const a = ((p.dir || 0) * Math.PI) / 180, f = { x: Math.sin(a), y: -Math.cos(a) };
        const R = bodyR * 0.55, hz = e + 1.55 * s;
        const v = { x: P.eye.x - p.x, y: P.eye.y - p.y, z: P.eye.z - hz };
        const front = (f.x * v.x + f.y * v.y) / (Math.hypot(v.x, v.y, v.z) || 1);
        if (front > 0.05) {
          const c = P(p.x + f.x * R * 0.6, p.y + f.y * R * 0.6, hz);
          ctx.beginPath();
          ctx.ellipse(c.x, c.y, Math.max(0.5, hr * 0.72 * front), hr * 0.74, 0, 0, Math.PI * 2);
          ctx.fillStyle = tone('#f6d7bd', p);
          ctx.fill();
          if (hr > 4.5) {
            ctx.fillStyle = 'rgba(20, 16, 14, .85)';
            for (const k of [-0.32, 0.32]) {
              const q = P(p.x + f.x * R * 0.85 + Math.cos(a) * R * k, p.y + f.y * R * 0.85 + Math.sin(a) * R * k, hz + R * 0.1);
              ctx.beginPath(); ctx.arc(q.x, q.y, Math.max(0.7, hr * 0.11), 0, Math.PI * 2); ctx.fill();
            }
          }
          const ch = P(p.x + f.x * bodyR * 0.8, p.y + f.y * bodyR * 0.8, e + 1.02 * s);
          ctx.beginPath();
          ctx.ellipse(ch.x, ch.y, Math.max(0.5, tw * 0.42 * front), Math.max(1, P.size(0.16 * s, ch.z)), 0, 0, Math.PI * 2);
          ctx.fillStyle = shade(col, Lt ? 0.3 : 0.55);
          ctx.fill();
        } else if (front < -0.05) {
          ctx.beginPath(); ctx.arc(head.x, head.y, hr, 0, Math.PI * 2);
          ctx.fillStyle = shade(col, -0.5);
          ctx.fill();
        }
      }
      if (o.live && !ghostKind && seeTop && S.sel.has(d.id)) {
        ctx.globalAlpha = 1;
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        poly(ctx, floorCircle(p.x, p.y, bodyR * 1.5, 24, e));
        ctx.stroke();
      }
      if (project.stage.names && !ghostKind) {
        const lp = head;
        ctx.globalAlpha = ghostKind ? Math.min(1, alpha * 2.2) : 1;
        ctx.font = ghostKind ? '11px system-ui, sans-serif' : '600 12px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.lineWidth = 3;
        ctx.strokeStyle = 'rgba(17, 20, 24, .85)';
        ctx.strokeText(d.name, lp.x, lp.y - hr - 3);
        ctx.fillStyle = voices.has(d.id) ? '#fde047' : '#e7ebf0';
        ctx.fillText(d.name, lp.x, lp.y - hr - 3);
      }
      ctx.restore();
    }

    function drawProp(pr, p) {
      const col = tone(pr.color, p);
      const H = pr.z;
      const wp = propOutline(pr, p);
      const bot = wp.map((q) => P(q.x, q.y, 0)), topP = wp.map((q) => P(q.x, q.y, H));
      const faces = [];
      for (let i = 0; i < wp.length; i++) {
        const j = (i + 1) % wp.length;
        faces.push({ pts: [bot[i], bot[j], topP[j], topP[i]], z: (bot[i].z + bot[j].z) / 2, lit: i % 2 });
      }
      faces.sort((x, y) => y.z - x.z);
      ctx.save();
      ctx.globalAlpha = 0.92;
      for (const f of faces) {
        poly(ctx, f.pts);
        ctx.fillStyle = shade(col, f.lit ? -0.35 : -0.5);
        ctx.fill();
      }
      if (P.eye.z > H) poly(ctx, topP); else ctx.beginPath(); // 눈보다 높은 윗면은 안 보임
      ctx.fillStyle = col;
      ctx.fill();
      if (o.live && S.selP.has(pr.id)) {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.setLineDash([5, 4]);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      if (project.stage.names && pr.name) {
        const c = P(p.x, p.y, H);
        ctx.font = '11px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = 'rgba(17, 20, 24, .9)';
        ctx.fillText(pr.name, c.x, c.y);
      }
      ctx.restore();
    }

    if (gh.length) drawGhostLegend(ctx, gh, 14, h - 14);
    if (o.live && o.cam.seat && project.dancers.length > 1) drawHidden(ctx, w, h - 20, hiddenFrom(P, fr));
    return fr;
  }

  /** 객석에서 볼 때 앞사람에게 절반 넘게 가려진 댄서들 */
  function hiddenFrom(P, fr) {
    const bodyR = clamp(project.stage.dot / 2, 0.15, 0.4);
    const list = project.dancers.map((d) => {
      const p = fr.pos[d.id] || { x: 0, y: 0 };
      const a = P(p.x, p.y, p.e || 0), b = P(p.x, p.y, (p.e || 0) + 1.7 * (p.s || 1)), r = P.size(bodyR, a.z);
      return { d, x: a.x, r, y0: b.y, y1: a.y, z: a.z };
    });
    return list.filter((m) => {
      const front = list.filter((o) => o.z < m.z - 0.05 && Math.abs(o.x - m.x) < o.r + m.r);
      if (!front.length) return false;
      let n = 0;
      for (let i = 0; i < 7; i++) for (let j = 0; j < 7; j++) {
        const x = m.x + ((i - 3) / 3.5) * m.r, y = m.y0 + ((j + 0.5) / 7) * (m.y1 - m.y0);
        if (front.some((o) => Math.abs(x - o.x) <= o.r && y >= o.y0 && y <= o.y1)) n++;
      }
      return n > 24;
    }).map((m) => m.d.name);
  }
  function drawHidden(ctx, w, y, names) {
    const label = names.length ? `절반 넘게 가려짐: ${names.slice(0, 4).join(', ')}${names.length > 4 ? ` 외 ${names.length - 4}명` : ''}` : '많이 가려진 사람 없음';
    ctx.save();
    ctx.font = '600 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const bw = Math.min(w - 16, ctx.measureText(label).width + 24);
    roundRect(ctx, w / 2 - bw / 2, y - 13, bw, 26, 13);
    ctx.fillStyle = 'rgba(17, 20, 24, .85)';
    ctx.fill();
    ctx.fillStyle = names.length ? '#fbbf24' : '#8b95a3';
    ctx.fillText(label, w / 2, y, bw - 12);
    ctx.restore();
  }

  /** v 가 없으면 화면에, v = { ctx, w, h, t, scale } 이면 영상 프레임에 그림 */
  function drawMarquee(ctx) {
    if (marquee) {
      const x = Math.min(marquee.x0, marquee.x1), y = Math.min(marquee.y0, marquee.y1);
      ctx.fillStyle = 'rgba(45, 212, 191, .12)';
      ctx.strokeStyle = 'rgba(45, 212, 191, .7)';
      ctx.lineWidth = 1;
      ctx.fillRect(x, y, Math.abs(marquee.x1 - marquee.x0), Math.abs(marquee.y1 - marquee.y0));
      ctx.strokeRect(x + 0.5, y + 0.5, Math.abs(marquee.x1 - marquee.x0), Math.abs(marquee.y1 - marquee.y0));
    }
  }

  function drawStage(v) {
    const savedG = G;
    let ctx, w, h, t;
    if (v) {
      ctx = v.ctx; w = v.w; h = v.h; t = v.t;
      ctx.setTransform(v.scale, 0, 0, v.scale, 0, 0);
    } else {
      ({ w, h } = fitCanvas(stageCv, sctx));
      ctx = sctx; t = S.time;
    }
    if (v ? v.view3d : S.view3d) {
      const fr3 = draw3D(ctx, w, h, t, v ? { paths: v.paths, ghost: v.ghost, cam: v.cam || S.cam } : { paths: S.showPaths, ghost: S.ghost, cam: S.cam, live: true });
      if (v) return fr3;
      drawLightHandles(ctx);
      drawMarquee(ctx);
      updateBadge(fr3);
      updateCommentOverlay(fr3);
      return;
    }
    layoutStage(w, h);
    const st = project.stage;
    const W = st.width, D = st.depth, SD = st.side;
    ctx.clearRect(0, 0, w, h);

    const dk = deck();
    const outline = () => {
      if (dk.T) poly(ctx, deckOutline().map(toScreen));
      else roundRect(ctx, a.x, a.y, b.x - a.x, b.y - a.y, 14);
    };
    const a = toScreen({ x: -W / 2 - SD, y: -D / 2 - dk.ext });
    const b = toScreen({ x: W / 2 + SD, y: D / 2 });
    const m1 = toScreen({ x: -W / 2, y: 0 });
    const m2 = toScreen({ x: W / 2, y: 0 });

    // 바닥
    ctx.save();
    outline();
    ctx.fillStyle = '#181c22';
    ctx.fill();
    ctx.clip();
    ctx.fillStyle = '#1f252d';
    ctx.fillRect(m1.x, a.y, m2.x - m1.x, b.y - a.y);
    // 격자
    ctx.strokeStyle = '#2a313b';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 0; x <= W / 2 + SD + 1e-6; x += st.grid) {
      for (const sx of x === 0 ? [0] : [x, -x]) {
        const p = toScreen({ x: sx, y: 0 });
        ctx.moveTo(Math.round(p.x) + 0.5, a.y);
        ctx.lineTo(Math.round(p.x) + 0.5, b.y);
      }
    }
    for (let y = 0; y <= D / 2 + dk.ext + 1e-6; y += st.grid) {
      for (const sy of y === 0 ? [0] : [y, -y]) {
        const p = toScreen({ x: 0, y: sy });
        ctx.moveTo(a.x, Math.round(p.y) + 0.5);
        ctx.lineTo(b.x, Math.round(p.y) + 0.5);
      }
    }
    ctx.stroke();
    // 대기 공간 경계
    if (SD > 0) {
      ctx.strokeStyle = '#3b4450';
      ctx.setLineDash([6, 6]);
      ctx.beginPath();
      ctx.moveTo(m1.x, a.y); ctx.lineTo(m1.x, b.y);
      ctx.moveTo(m2.x, a.y); ctx.lineTo(m2.x, b.y);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    // 모니터 스피커(객석 쪽이 좁은 사다리꼴)
    for (const m of wedges()) {
      const { w: ww, d: wd } = WEDGE;
      poly(ctx, [[-0.36, -0.5], [0.36, -0.5], [0.5, 0.5], [-0.5, 0.5]].map(([x, y]) => toScreen({ x: m.x + x * ww, y: m.y + y * wd })));
      ctx.fillStyle = '#0f1317';
      ctx.fill();
      ctx.strokeStyle = '#6b7684';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    ctx.restore();

    // 테두리
    outline();
    ctx.strokeStyle = 'rgba(45, 212, 191, .75)';
    ctx.lineWidth = 2;
    ctx.stroke();

    // 가운데 표시
    const c = toScreen({ x: 0, y: 0 });
    ctx.strokeStyle = 'rgba(45, 212, 191, .8)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(c.x - 7, c.y - 7); ctx.lineTo(c.x + 7, c.y + 7);
    ctx.moveTo(c.x + 7, c.y - 7); ctx.lineTo(c.x - 7, c.y + 7);
    ctx.moveTo(c.x, a.y - 8); ctx.lineTo(c.x, a.y + 8);
    ctx.moveTo(c.x, b.y - 8); ctx.lineTo(c.x, b.y + 8);
    ctx.moveTo(a.x - 8, c.y); ctx.lineTo(a.x + 8, c.y);
    ctx.moveTo(b.x - 8, c.y); ctx.lineTo(b.x + 8, c.y);
    ctx.stroke();

    ctx.fillStyle = '#8b95a3';
    ctx.font = '14px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillText('객석 (청중)', c.x, a.y - 12);
    ctx.textBaseline = 'top';
    ctx.fillText('무대 뒤', c.x, b.y + 12);

    const fr = frameAt(t);
    const r = dotR();
    const live = !v;
    const Lt = lighting(fr, live && !S.playing);
    const voices = voicesAt(fr.t);
    const tone = (hex, p) => (Lt ? Lt.tint(hex, p) : hex);
    if (Lt) { // 바닥의 빛
      ctx.save();
      outline();
      ctx.clip();
      ctx.fillStyle = `rgba(4, 6, 9, ${Lt.dim})`;
      ctx.fillRect(a.x, a.y, b.x - a.x, b.y - a.y);
      ctx.globalCompositeOperation = 'lighter';
      const glow = 0.22 * Lt.wash.level + 0.3 * Lt.flash;
      ctx.fillStyle = rgba(Lt.wash.rgb, glow);
      if (Lt.wash.duo) {
        const g = ctx.createLinearGradient(toScreen({ x: -DUO_MIX * W, y: 0 }).x, 0, toScreen({ x: DUO_MIX * W, y: 0 }).x, 0);
        g.addColorStop(0, rgba(Lt.wash.rgb, glow));
        g.addColorStop(1, rgba(Lt.wash.rgb2, glow));
        ctx.fillStyle = g;
      }
      ctx.fillRect(a.x, a.y, b.x - a.x, b.y - a.y);
      for (const s of Lt.spots) {
        if (s.level < 0.01) continue;
        const q = toScreen(s), rad = s.r * 1.12 * G.scale;
        const g = ctx.createRadialGradient(q.x, q.y, 0, q.x, q.y, rad);
        g.addColorStop(0, rgba(s.rgb, 0.5 * s.level));
        g.addColorStop(0.75, rgba(s.rgb, 0.36 * s.level));
        g.addColorStop(1, rgba(s.rgb, 0));
        ctx.fillStyle = g;
        ctx.fillRect(q.x - rad, q.y - rad, rad * 2, rad * 2);
      }
      ctx.restore();
    }

    // 소품
    for (const o of project.props) {
      const p = fr.props[o.id];
      if (!p) continue;
      const c0 = toScreen(p);
      const pw = o.w * G.scale, ph = o.h * G.scale;
      ctx.save();
      ctx.translate(c0.x, c0.y);
      ctx.rotate(((p.rot || 0) * Math.PI) / 180);
      ctx.globalAlpha = 0.85;
      ctx.fillStyle = tone(o.color, p);
      if (o.shape === 'circle') {
        ctx.beginPath();
        ctx.ellipse(0, 0, pw / 2, ph / 2, 0, 0, Math.PI * 2);
        ctx.fill();
      } else {
        roundRect(ctx, -pw / 2, -ph / 2, pw, ph, Math.min(4, pw / 4, ph / 4));
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      if (live && S.selP.has(o.id)) {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.setLineDash([5, 4]);
        if (o.shape === 'circle') { ctx.beginPath(); ctx.ellipse(0, 0, pw / 2 + 4, ph / 2 + 4, 0, 0, Math.PI * 2); ctx.stroke(); }
        else ctx.strokeRect(-pw / 2 - 4, -ph / 2 - 4, pw + 8, ph + 8);
        ctx.setLineDash([]);
      }
      ctx.restore();
      if (project.stage.names && o.name) {
        ctx.font = '11px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = 'rgba(17, 20, 24, .9)';
        ctx.fillText(o.name, c0.x, c0.y);
      }
    }

    // 동선(앞 대형에서 온 경로)
    if (v ? v.paths : S.showPaths) {
      let fromI = -1, toI = -1;
      if (fr.mode === 'f' && fr.i > 0) { fromI = fr.i - 1; toI = fr.i; }
      if (fr.mode === 't') { fromI = fr.from; toI = fr.to; }
      if (fromI >= 0) {
        for (const d of [...project.props, ...project.dancers]) {
          const isProp = project.props.includes(d), at = isProp ? propPosOf : posOf;
          const p0 = at(fromI, d.id), q0 = at(toI, d.id);
          if (isProp && Math.hypot(q0.x - p0.x, q0.y - p0.y) < 0.1) continue; // 안 움직인 소품
          const via = viaPoint(p0, q0);
          const p = toScreen(p0);
          const q = toScreen(q0);
          const m = via ? toScreen(via) : p; // 화살표 방향은 마지막 구간 기준
          const dist = Math.hypot(q.x - p.x, q.y - p.y);
          ctx.globalAlpha = 0.5;
          ctx.strokeStyle = d.color;
          ctx.lineWidth = 2;
          if (isProp) poly(ctx, propOutline(d, p0).map(toScreen));
          else { ctx.beginPath(); ctx.arc(p.x, p.y, r * 0.8, 0, Math.PI * 2); }
          ctx.setLineDash([3, 3]);
          ctx.stroke();
          if (isProp || dist > r * 1.2) {
            ctx.beginPath();
            ctx.moveTo(p.x, p.y);
            if (via) ctx.lineTo(m.x, m.y);
            ctx.lineTo(q.x, q.y);
            ctx.setLineDash([6, 5]);
            ctx.stroke();
            ctx.setLineDash([]);
            const ang = Math.atan2(q.y - m.y, q.x - m.x);
            let edge = r; // 화살표 끝이 닿을 가장자리까지의 거리
            if (isProp) {
              const la = ang - ((q0.rot || 0) * Math.PI) / 180;
              edge = Math.min(d.w / 2 / Math.max(1e-6, Math.abs(Math.cos(la))), d.h / 2 / Math.max(1e-6, Math.abs(Math.sin(la)))) * G.scale;
            }
            const tip = { x: q.x - Math.cos(ang) * (edge + 3), y: q.y - Math.sin(ang) * (edge + 3) };
            ctx.beginPath();
            ctx.moveTo(tip.x, tip.y);
            ctx.lineTo(tip.x - Math.cos(ang - 0.45) * 9, tip.y - Math.sin(ang - 0.45) * 9);
            ctx.lineTo(tip.x - Math.cos(ang + 0.45) * 9, tip.y - Math.sin(ang + 0.45) * 9);
            ctx.closePath();
            ctx.fillStyle = d.color;
            ctx.fill();
          }
          ctx.setLineDash([]);
          ctx.globalAlpha = 1;
        }
      }
    }

    // 고스트(앞·뒤 대형 자리)
    const gh = ghostRefs(fr, v ? v.ghost : S.ghost);
    for (const g of gh) {
      for (const d of project.dancers) {
        const gp = posOf(g.i, d.id);
        const cur = fr.pos[d.id] || { x: 0, y: 0 };
        if (Math.hypot(gp.x - cur.x, gp.y - cur.y) * G.scale < r * 0.6) continue;
        const p = toScreen(gp);
        ctx.save();
        ctx.beginPath();
        ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
        ctx.globalAlpha = g.kind === 'next' ? 0.22 : 0.12;
        ctx.fillStyle = d.color;
        ctx.fill();
        ctx.globalAlpha = g.kind === 'next' ? 0.7 : 0.5;
        ctx.strokeStyle = d.color;
        ctx.lineWidth = 1.5;
        if (g.kind === 'prev') ctx.setLineDash([3, 3]);
        ctx.stroke();
        ctx.setLineDash([]);
        if (project.stage.names) {
          ctx.globalAlpha = 0.6;
          ctx.font = '11px system-ui, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillStyle = '#e7ebf0';
          ctx.fillText(d.name.slice(0, 2), p.x, p.y);
        }
        ctx.restore();
      }
    }
    if (gh.length) drawGhostLegend(ctx, gh, 14, h - 14);

    // 댄서
    for (const d of project.dancers) {
      const at = fr.pos[d.id] || { x: 0, y: 0 }, p = toScreen(at), col = tone(d.color, at);
      ctx.save();
      ctx.shadowColor = col;
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fillStyle = col;
      ctx.fill();
      ctx.restore();
      if (live && S.sel.has(d.id)) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, r + 4, 0, Math.PI * 2);
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      { // 보는 방향(뾰족한 쪽)과 자세
        const a = ((at.dir || 0) * Math.PI) / 180 - Math.PI / 2, tip = r + Math.max(6, r * 0.55);
        ctx.beginPath();
        ctx.moveTo(p.x + Math.cos(a) * tip, p.y + Math.sin(a) * tip);
        ctx.lineTo(p.x + Math.cos(a - 0.5) * (r + 0.5), p.y + Math.sin(a - 0.5) * (r + 0.5));
        ctx.lineTo(p.x + Math.cos(a + 0.5) * (r + 0.5), p.y + Math.sin(a + 0.5) * (r + 0.5));
        ctx.closePath();
        ctx.fillStyle = '#e7ebf0';
        ctx.fill();
        const mark = at.pose === 'sit' ? '앉' : at.pose === 'low' ? '엎' : at.e > 0.02 ? '▲' : '';
        if (mark) {
          ctx.font = `700 ${Math.round(r * 1.05)}px system-ui, sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillStyle = 'rgba(10, 14, 18, .85)';
          ctx.fillText(mark, p.x, p.y + 1);
        }
      }
      if (project.stage.names) {
        ctx.font = '600 12px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.lineWidth = 3;
        ctx.strokeStyle = 'rgba(17, 20, 24, .85)';
        const ny = p.y + r + (Math.cos(((at.dir || 0) * Math.PI) / 180) < -0.5 ? 6 + Math.max(4, r * 0.55) : 4); // 뒤를 보면 화살표가 아래에 있음
        ctx.strokeText(d.name, p.x, ny);
        ctx.fillStyle = voices.has(d.id) ? '#fde047' : '#e7ebf0';
        ctx.fillText(d.name, p.x, ny);
      }
    }

    if (v) { G = savedG; return fr; }

    drawLightHandles(ctx);
    drawMarquee(ctx);

    updateBadge(fr);
    updateCommentOverlay(fr);
  }

  let overlayKey = '';
  function updateCommentOverlay(fr) {
    const active = project.comments.filter((c) => S.time >= c.time - 1e-6 && S.time <= c.time + c.dur && c.text.trim());
    const note = S.playing && fr.mode === 'f' ? (fs()[fr.i].note || '').trim() : '';
    const said = linesAt(S.time);
    const key = active.map((c) => c.id + c.text).join('|') + '#' + note + '#' + said.map(lineLabel).join('|');
    if (key === overlayKey) return;
    overlayKey = key;
    const box = $('#commentOverlay');
    box.innerHTML = '';
    for (const c of active) {
      const div = document.createElement('div');
      div.textContent = c.text;
      box.appendChild(div);
    }
    for (const c of said) {
      const div = document.createElement('div');
      div.className = 'line';
      div.textContent = lineLabel(c);
      box.appendChild(div);
    }
    if (note) {
      const div = document.createElement('div');
      div.className = 'note';
      div.textContent = note;
      box.appendChild(div);
    }
  }

  function updateBadge(fr) {
    const el = $('#stageBadge');
    const list = fs();
    if (fr.mode === 't') {
      el.innerHTML = `이동 중 · <b>${esc(list[fr.from].name)}</b> → <b>${esc(list[fr.to].name)}</b>`;
    } else if (fr.mode === 'f') {
      el.innerHTML = `<b>${esc(list[fr.i].name)}</b> · ${fr.i + 1}/${list.length}`;
    } else el.textContent = '';
  }
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /* ---------- 타임라인 그리기 ---------- */
  const TL = { left: 12, top: 34, rulerH: 26, cy: 27, rows: 0, marks: 1, more: 0, last: null, lane: new Map() };
  const ROW = 15; // 가사·대사 한 층의 높이
  const MROW = 16; // 코멘트·조명 효과 한 층의 높이
  const tx = (t) => TL.left + (t - S.tl.scroll) * S.tl.pps;
  const tt = (x) => (x - TL.left) / S.tl.pps + S.tl.scroll;
  /** 코멘트·조명 효과 표시의 세로 가운데 */
  const markY = (c) => TL.cy + (TL.marks - 1 - (TL.lane.get(c.id) || 0)) * MROW;
  /** 겹치는 것들을 서로 다른 층에 놓고 층 수를 돌려줌. 0층이 맨 아래.
      이미 있던 층의 위아래 순서를 지켜서, 옮긴 뒤에도 서로 자리가 바뀌지 않음 */
  function stack(items, max, minDur) {
    const old = (c) => (TL.lane.has(c.id) ? TL.lane.get(c.id) : 99);
    const rows = [];
    const sorted = items.slice().sort((a, b) => old(a) - old(b) || (a.id === TL.last) - (b.id === TL.last) || a.time - b.time);
    for (const c of sorted) {
      const t0 = c.time, t1 = t0 + Math.max(c.dur, minDur);
      let n = rows.findIndex((r) => r.every(([p, q]) => t1 <= p + 1e-6 || t0 >= q - 1e-6));
      if (n < 0) n = Math.min(rows.length, max - 1);
      (rows[n] = rows[n] || []).push([t0, t1]);
      TL.lane.set(c.id, n);
    }
    return rows.length;
  }
  function stackAll() {
    if (tdrag && tdrag.kind === 'mark') return; // 끄는 동안 층이 바뀌면 다른 것이 움직이는 것처럼 보임
    const low = window.innerHeight < 500;
    const lines = MARKS.line.list(), marks = [...project.comments, ...MARKS.fx.list()];
    const ids = new Set([...lines, ...marks].map((c) => c.id));
    for (const id of [...TL.lane.keys()]) if (!ids.has(id)) TL.lane.delete(id);
    TL.rows = stack(lines, low ? 2 : 6, 0);
    TL.marks = Math.max(1, stack(marks, low ? 2 : 5, 14 / S.tl.pps)); // 동그라미끼리도 안 겹치게
    const up = (TL.marks - 1) * MROW, more = up + Math.max(0, TL.rows - 1) * ROW;
    if (more !== TL.more) {
      TL.more = more;
      tlCv.parentNode.style.setProperty('--rows', `${more}px`);
    }
    TL.top = up + (TL.rows ? 37 + TL.rows * ROW : 34);
  }
  /** 고른 것과 끌고 있는 것을 맨 나중에(맨 위에) 그림 */
  const onTop = (list, sel) => {
    const id = tdrag && tdrag.kind === 'mark' ? tdrag.id : sel;
    return list.slice().sort((a, b) => (a.id === id) - (b.id === id));
  };
  function drawTimeline() {
    stackAll();
    const { w, h } = fitCanvas(tlCv, tctx);
    const ctx = tctx;
    const top = TL.top, bot = h - TL.rulerH;
    const mid = (top + bot) / 2;
    const bandH = bot - top - 8;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#0d1014';
    ctx.fillRect(0, 0, w, h);

    // 끝 너머는 어둡게
    const endX = tx(tlEnd());
    if (endX < w) { ctx.fillStyle = '#090b0e'; ctx.fillRect(endX, 0, w - endX, h); }

    // 음악 파형
    if (S.music && S.music.peaks) {
      const { peaks, rate } = S.music;
      ctx.fillStyle = '#323a45';
      for (let x = 0; x < w; x++) {
        const t0 = tt(x), t1 = tt(x + 1);
        if (t1 < 0 || t0 > S.music.duration) continue;
        let i0 = Math.max(0, Math.floor(t0 * rate));
        const i1 = Math.min(peaks.length - 1, Math.ceil(t1 * rate));
        let v = 0;
        for (; i0 <= i1; i0++) v = Math.max(v, peaks[i0]);
        const hh = Math.max(1, v * (bot - top) * 0.48);
        ctx.fillRect(x, mid - hh, 1, hh * 2);
      }
    }

    // 이동 구간과 대형 블록
    const list = fs();
    const selId = S.selF;
    for (let i = 1; i < list.length; i++) {
      const x0 = tx(fEnd(list[i - 1])), x1 = tx(list[i].start);
      if (x1 < 0 || x0 > w || x1 - x0 < 1) continue;
      const xm = (x0 + x1) / 2;
      ctx.beginPath();
      ctx.moveTo(x0, mid - bandH / 2);
      ctx.lineTo(xm, mid - bandH * 0.12);
      ctx.lineTo(x1, mid - bandH / 2);
      ctx.lineTo(x1, mid + bandH / 2);
      ctx.lineTo(xm, mid + bandH * 0.12);
      ctx.lineTo(x0, mid + bandH / 2);
      ctx.closePath();
      ctx.fillStyle = 'rgba(45, 212, 191, .16)';
      ctx.fill();
    }
    ctx.font = '12px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const f of list) {
      const x0 = tx(f.start), x1 = tx(fEnd(f));
      if (x1 < 0 || x0 > w) continue;
      const on = f.id === selId;
      roundRect(ctx, x0, mid - bandH / 2, Math.max(2, x1 - x0), bandH, 6);
      ctx.fillStyle = on ? 'rgba(45, 212, 191, .78)' : 'rgba(45, 212, 191, .42)';
      ctx.fill();
      if (on) { ctx.strokeStyle = '#ccfbf1'; ctx.lineWidth = 1.5; ctx.stroke(); }
      if (project.stage.lit) { // 이 대형의 전체 조명 색과 밝기
        const ws = washOf(list.indexOf(f));
        ctx.fillStyle = '#0d1014';
        ctx.fillRect(x0 + 5, mid + bandH / 2 - 7, Math.max(0, x1 - x0 - 14), 4);
        ctx.fillStyle = rgba(rgbOf(ws.color), 0.15 + 0.85 * ws.level);
        const bw = Math.max(0, x1 - x0 - 14);
        ctx.fillRect(x0 + 5, mid + bandH / 2 - 7, ws.color2 ? bw / 2 : bw, 4);
        if (ws.color2) { ctx.fillStyle = rgba(rgbOf(ws.color2), 0.15 + 0.85 * ws.level); ctx.fillRect(x0 + 5 + bw / 2, mid + bandH / 2 - 7, bw / 2, 4); }
      }
      // 길이 손잡이
      ctx.fillStyle = on ? '#ccfbf1' : 'rgba(204, 251, 241, .5)';
      ctx.fillRect(x1 - 4, mid - 8, 2, 16);
      if (x1 - x0 > 28) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(x0 + 4, mid - bandH / 2, x1 - x0 - 12, bandH);
        ctx.clip();
        ctx.font = on ? '700 12px system-ui, sans-serif' : '12px system-ui, sans-serif';
        ctx.fillStyle = on ? '#03201c' : '#d5f5f0';
        ctx.fillText(f.name, (x0 + x1) / 2, mid);
        ctx.restore();
      }
    }

    // 가사·대사 줄
    for (const c of onTop(MARKS.line.list(), S.selLine)) {
      const x0 = tx(c.time), lw = Math.max(3, c.dur * S.tl.pps - 1);
      if (x0 + lw < 0 || x0 > w) continue;
      const on = c.id === S.selLine, y0 = TL.top - ROW * (TL.lane.get(c.id) + 1);
      roundRect(ctx, x0, y0, lw, 13, 3);
      ctx.fillStyle = on ? '#fde047' : c.kind === 'talk' ? 'rgba(125, 211, 252, .45)' : 'rgba(253, 224, 71, .4)';
      ctx.fill();
      if (lw > 14 && c.text) {
        ctx.save();
        ctx.clip();
        ctx.font = '10px system-ui, sans-serif';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = on ? '#1c1917' : '#fefce8';
        ctx.fillText(c.text, x0 + 3, y0 + 7);
        ctx.restore();
      }
    }

    // 순간 조명 효과
    for (const c of onTop(MARKS.fx.list())) {
      const x0 = tx(c.time), x1 = tx(c.time + c.dur), cy = markY(c);
      if (x1 < 0 || x0 > w) continue;
      ctx.fillStyle = 'rgba(251, 146, 60, .6)';
      ctx.fillRect(x0, cy - 1.5, Math.max(1, x1 - x0), 3);
      ctx.beginPath();
      ctx.moveTo(x0, cy - 7); ctx.lineTo(x0 + 6, cy); ctx.lineTo(x0, cy + 7); ctx.lineTo(x0 - 6, cy);
      ctx.closePath();
      ctx.fillStyle = '#fb923c';
      ctx.fill();
    }

    // 코멘트 표시
    for (const c of onTop(project.comments, S.selComment)) {
      const x0 = tx(c.time), x1 = tx(c.time + c.dur), cy = markY(c);
      if (x1 < 0 || x0 > w) continue;
      const on = c.id === S.selComment;
      ctx.fillStyle = on ? 'rgba(167, 139, 250, .7)' : 'rgba(167, 139, 250, .35)';
      ctx.fillRect(x0, cy - 1.5, Math.max(1, x1 - x0), 3);
      ctx.beginPath();
      ctx.arc(x0, cy, on ? 7 : 6, 0, Math.PI * 2);
      ctx.fillStyle = on ? '#c4b5fd' : '#a78bfa';
      ctx.fill();
      ctx.fillStyle = '#160b2e';
      ctx.font = '700 9px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('…', x0, cy - 1);
    }

    // 눈금
    ctx.fillStyle = '#0d1014';
    ctx.fillRect(0, bot, w, TL.rulerH);
    const steps = [0.5, 1, 2, 5, 10, 15, 30, 60];
    const step = steps.find((s) => s * S.tl.pps >= 56) || 60;
    const minor = step / 5;
    ctx.strokeStyle = '#3a424d';
    ctx.fillStyle = '#8b95a3';
    ctx.font = '11px system-ui, sans-serif';
    ctx.textBaseline = 'top';
    ctx.beginPath();
    const tStart = Math.floor(tt(0) / minor) * minor;
    for (let t = Math.max(0, tStart); tx(t) < w; t += minor) {
      const x = Math.round(tx(t)) + 0.5;
      const major = Math.abs(t / step - Math.round(t / step)) < 1e-6;
      ctx.moveTo(x, bot);
      ctx.lineTo(x, bot + (major ? 8 : 4));
      if (major) ctx.fillText(fmtTime(t).replace(/\.0$/, ''), x, bot + 10);
    }
    ctx.stroke();

    // 재생 위치
    const px = tx(S.time);
    if (px >= -2 && px <= w + 2) {
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(px, 18);
      ctx.lineTo(px, bot);
      ctx.stroke();
      const label = fmtTime(S.time);
      ctx.font = '600 11px system-ui, sans-serif';
      const lw = ctx.measureText(label).width + 12;
      const lx = clamp(px, lw / 2 + 2, w - lw / 2 - 2);
      roundRect(ctx, lx - lw / 2, 3, lw, 17, 8);
      ctx.fillStyle = '#f59e0b';
      ctx.fill();
      ctx.fillStyle = '#1a1205';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, lx, 12);
    }
  }

  function drawAll() {
    drawStage();
    renderPose();
    drawTimeline();
    $('#timeLabel').textContent = fmtTime(S.time);
    updateToolState();
    if (lightUiFi !== editIdx()) renderLights(); // 이동 구간에 들어가거나 나오면 조명 탭도 바꿈
  }

  /* ---------- 재생 ---------- */
  function seek(t, keepView) {
    S.time = clamp(t, 0, tlEnd());
    if (S.playing && S.useAudio) {
      if (S.music && S.time < S.music.duration) audio.currentTime = S.time;
    }
    const before = S.selF;
    syncSelF();
    if (!keepView) followPlayhead(true);
    if (before !== S.selF) { renderInspector(); renderFormationList(); if (project.props.length) renderPropList(); }
    drawAll();
  }
  function play() {
    if (S.playing) return;
    if (S.time >= tlEnd() - 0.05) S.time = 0;
    S.playing = true;
    S.lastTs = performance.now();
    S.useAudio = false;
    if (S.music && S.time < S.music.duration) {
      audio.currentTime = S.time;
      audio.playbackRate = S.speed;
      S.useAudio = true;
      audio.play().catch(() => { S.useAudio = false; });
    }
    clearSel();
    updatePlayBtn();
    requestAnimationFrame(tick);
  }
  function pause() {
    if (!S.playing) return;
    S.playing = false;
    audio.pause();
    updatePlayBtn();
    syncSelF();
    refreshUI();
  }
  function tick(ts) {
    if (!S.playing) return;
    if (S.useAudio && !audio.paused && !audio.ended && audio.readyState >= 2) {
      S.time = audio.currentTime;
    } else {
      S.time += ((ts - S.lastTs) / 1000) * S.speed;
      if (S.useAudio && audio.ended) S.useAudio = false;
    }
    S.lastTs = ts;
    if (S.time >= tlEnd()) { S.time = tlEnd(); pause(); return; }
    const before = S.selF;
    syncSelF();
    if (before !== S.selF) { renderInspector(); renderFormationList(); }
    followPlayhead(false);
    drawAll();
    requestAnimationFrame(tick);
  }
  function followPlayhead(center) {
    const w = tlCv.clientWidth;
    const x = tx(S.time);
    if (x < TL.left || x > w - 40) {
      S.tl.scroll = Math.max(0, center ? S.time - (w * 0.4) / S.tl.pps : S.time - 20 / S.tl.pps);
    }
  }
  const updatePlayBtn = () => {
    const b = $('#btnPlay');
    b.textContent = S.playing ? '❚❚' : '▶';
    b.setAttribute('aria-label', S.playing ? '일시정지' : '재생');
  };

  /* ---------- 무대 조작 ---------- */
  let drag = null;
  let touchMode = window.matchMedia && matchMedia('(pointer: coarse)').matches;
  const pinch = new Map(); // 3D 두 손가락 확대
  function hitDancer(sx, sy) {
    const fr = frameAt(S.time);
    const r = Math.max(dotR(), touchMode ? 24 : 16);
    for (let i = project.dancers.length - 1; i >= 0; i--) {
      const d = project.dancers[i];
      const p = toScreen(fr.pos[d.id] || { x: 0, y: 0 });
      if (Math.hypot(p.x - sx, p.y - sy) <= r) return d;
    }
    return null;
  }
  function hitProp(sx, sy) {
    const fr = frameAt(S.time);
    const w = toWorld(sx, sy);
    for (let i = project.props.length - 1; i >= 0; i--) {
      const o = project.props[i];
      const p = fr.props[o.id];
      if (p && insideProp(o, p, w, 6 / G.scale)) return o;
    }
    return null;
  }
  function insideProp(o, p, w, pad) {
      const a = (-(p.rot || 0) * Math.PI) / 180;
      const dx = w.x - p.x, dy = w.y - p.y;
      const lx = dx * Math.cos(a) - dy * Math.sin(a);
      const ly = dx * Math.sin(a) + dy * Math.cos(a);
      const hw = o.w / 2 + pad, hh = o.h / 2 + pad;
      const inside = o.shape === 'circle' ? (lx * lx) / (hw * hw) + (ly * ly) / (hh * hh) <= 1 : Math.abs(lx) <= hw && Math.abs(ly) <= hh;
      return inside;
  }
  /** 3D 화면에서 (sx, sy) 에 있는 댄서나 소품. h 는 집은 높이 */
  function hit3D(sx, sy) {
    const P = makeCam(S.cam, stageCv.clientWidth, stageCv.clientHeight);
    const fr = frameAt(S.time);
    const bodyR = clamp(project.stage.dot / 2, 0.15, 0.4);
    let best = null;
    const better = (c) => !best || c.off < best.off - 0.5 || (Math.abs(c.off - best.off) <= 0.5 && c.z < best.z);
    for (const d of project.dancers) {
      const w = fr.pos[d.id] || { x: 0, y: 0 };
      const e = w.e || 0, tall = 1.7 * (w.s || 1);
      const a = P(w.x, w.y, e), b = P(w.x, w.y, e + tall);
      const ex = b.x - a.x, ey = b.y - a.y, L = ex * ex + ey * ey;
      const k = L ? clamp(((sx - a.x) * ex + (sy - a.y) * ey) / L, 0, 1) : 0;
      const off = Math.max(0, Math.hypot(a.x + ex * k - sx, a.y + ey * k - sy) - P.size(bodyR, a.z));
      const c = { d, off, z: a.z, h: e + tall * k };
      if (off <= (touchMode ? 18 : 6) && better(c)) best = c;
    }
    for (const o of project.props) {
      const p = fr.props[o.id];
      if (!p) continue;
      const H = o.z, z = P(p.x, p.y, H).z;
      const pad = (touchMode ? 10 : 3) / P.size(1, z);
      for (const h of [H, H / 2, 0]) {
        const w = P.at(sx, sy, h);
        if (!w || !insideProp(o, p, w, pad)) continue;
        const c = { o, off: 0, z, h };
        if (better(c)) best = c;
        break;
      }
    }
    return best;
  }
  /** 끌기 시작점에서 지금까지 무대 위에서 움직인 거리(m) */
  function dragDelta(sx, sy) {
    if (drag.h == null) return { x: (sx - drag.sx) / G.scale, y: (sy - drag.sy) / G.scale };
    const P = makeCam(S.cam, stageCv.clientWidth, stageCv.clientHeight);
    const a = P.at(drag.sx, drag.sy, drag.h), b = P.at(sx, sy, drag.h);
    return a && b ? { x: b.x - a.x, y: b.y - a.y } : null;
  }
  const clampPos = (p) => nearestOnDeck(p);
  function snapV(v) {
    const q = project.stage.grid / 2;
    return Math.round(v / q) * q;
  }

  stageCv.addEventListener('pointerdown', (e) => {
    const rect = stageCv.getBoundingClientRect();
    const sx = e.clientX - rect.left, sy = e.clientY - rect.top;
    try { stageCv.setPointerCapture(e.pointerId); } catch (err) { /* 무시 */ }
    touchMode = e.pointerType === 'touch';
    closeDrawerIfMobile();
    if (S.view3d) {
      pinch.set(e.pointerId, { x: sx, y: sy });
      if (pinch.size === 2) {
        if (drag && (drag.kind === 'move' || drag.kind === 'light') && drag.moved) commit();
        marquee = null;
        const [a, b] = [...pinch.values()];
        drag = { kind: 'pinch', d0: Math.hypot(a.x - b.x, a.y - b.y) || 1, zoom0: S.cam.zoom, moved: true };
        return;
      }
    }
    if (S.view3d && S.cam.seat) { // 객석에서는 고치지 않고 둘러보기만
      drag = { kind: 'look', sx, sy, x0: S.cam.lookX || 0, y0: S.cam.lookY || 0, moved: false };
      stageCv.style.cursor = 'grabbing';
      return;
    }
    const lt = hitLight(sx, sy);
    if (lt) {
      const fi = editIdx();
      const l = editLights(fi).lights[lt.id];
      S.selL = lt.id;
      drag = { kind: 'light', id: lt.id, fi, sx, sy, h: S.view3d ? 0 : null, moved: false, start: { x: l.x, y: l.y } };
      renderLights();
      drawAll();
      return;
    }
    const h3 = S.view3d ? hit3D(sx, sy) : null;
    const multi = e.shiftKey || e.ctrlKey || e.metaKey;
    if (S.view3d && !h3 && !multi && !pick3d) {
      drag = { kind: 'orbit', sx, sy, yaw: S.cam.yaw, pitch: S.cam.pitch, moved: false };
      stageCv.style.cursor = 'grabbing';
      return;
    }
    const d = h3 ? h3.d : S.view3d ? null : hitDancer(sx, sy);
    const pr = h3 ? h3.o : d || S.view3d ? null : hitProp(sx, sy);
    const h = h3 ? h3.h : null; // 3D에서 집은 높이(2D면 null)
    const item = d || pr;
    if (item) {
      const set = d ? S.sel : S.selP;
      let unpick = null; // Shift로 이미 고른 것을 누름: 끌면 함께 옮기고, 그냥 떼면 선택을 풂
      if (multi) {
        if (set.has(item.id)) unpick = () => set.delete(item.id); else set.add(item.id);
      } else if (!set.has(item.id)) {
        if (!(S.view3d && pick3d)) clearSel(); // '여러 명'을 켜면 누를 때마다 더함
        set.add(item.id);
      }
      const fi = editIdx();
      if (fi < 0) {
        if (S.playing) { /* 재생 중엔 고르기만 */ } else toast('이동 구간입니다. 타임라인에서 대형 블록을 눌러 고르세요');
        if (unpick) unpick();
        drag = null;
      } else {
        const pos = editPositions(fi), pp = editPropPositions(fi);
        const copy = (ids, from) => Object.fromEntries([...ids].map((id) => [id, { ...from[id] }]));
        drag = { kind: 'move', unpick, fi, sx, sy, h, moved: false, start: copy(S.sel, pos), startP: copy(S.selP, pp) };
      }
      renderPropList();
      renderDancerList();
    } else {
      drag = { kind: 'marquee', sx, sy, add: multi, moved: false };
      marquee = null;
    }
    drawAll();
  });

  stageCv.addEventListener('pointermove', (e) => {
    if (!drag) {
      const rect = stageCv.getBoundingClientRect();
      const hx = e.clientX - rect.left, hy = e.clientY - rect.top;
      if (S.view3d && S.cam.seat) { stageCv.style.cursor = 'grab'; return; }
      if (hitLight(hx, hy)) { stageCv.style.cursor = 'move'; return; }
      if (S.view3d) { stageCv.style.cursor = hit3D(hx, hy) ? 'move' : pick3d || e.shiftKey ? 'crosshair' : 'grab'; return; }
      stageCv.style.cursor = hitDancer(hx, hy) || hitProp(hx, hy) ? 'grab' : 'default';
      return;
    }
    const rect = stageCv.getBoundingClientRect();
    const sx = e.clientX - rect.left, sy = e.clientY - rect.top;
    if (pinch.has(e.pointerId)) pinch.set(e.pointerId, { x: sx, y: sy });
    if (drag.kind === 'pinch') {
      if (pinch.size < 2) return;
      const [a, b] = [...pinch.values()];
      S.cam.zoom = clamp(drag.zoom0 * Math.hypot(a.x - b.x, a.y - b.y) / drag.d0, 0.5, 3);
      drawStage();
      return;
    }
    if (!drag.moved && Math.hypot(sx - drag.sx, sy - drag.sy) < (touchMode ? 6 : 3)) return;
    drag.moved = true;
    if (drag.kind === 'look') {
      S.cam.lookX = clamp(drag.x0 - (sx - drag.sx) * 0.002, -0.35, 0.35);
      S.cam.lookY = clamp(drag.y0 + (sy - drag.sy) * 0.002, -0.25, 0.25);
      drawStage();
      return;
    }
    if (drag.kind === 'orbit') {
      S.cam.yaw = drag.yaw - (sx - drag.sx) * 0.008;
      S.cam.pitch = clamp(drag.pitch + (sy - drag.sy) * 0.006, 0.12, 1.45);
      drawStage();
      return;
    }
    if (drag.kind === 'light') {
      const dl = dragDelta(sx, sy);
      if (!dl) return;
      Object.assign(fs()[drag.fi].lights[drag.id], clampPos({ x: drag.start.x + dl.x, y: drag.start.y + dl.y }));
      drawStage();
      return;
    }
    if (drag.kind === 'move') {
      stageCv.style.cursor = 'grabbing';
      const dl = dragDelta(sx, sy);
      if (!dl) return;
      const dx = dl.x, dy = dl.y;
      const moved = (p0) => {
        let p = { x: p0.x + dx, y: p0.y + dy };
        if (project.stage.snap && !e.altKey) p = { x: snapV(p.x), y: snapV(p.y) };
        return clampPos(p);
      };
      const f = fs()[drag.fi];
      for (const [id, p0] of Object.entries(drag.start)) f.positions[id] = { ...p0, ...moved(p0) };
      for (const [id, p0] of Object.entries(drag.startP)) f.propPos[id] = { ...moved(p0), rot: p0.rot || 0 };
    } else {
      marquee = { x0: drag.sx, y0: drag.sy, x1: sx, y1: sy };
    }
    drawStage();
  });

  function clearSel() {
    S.sel.clear();
    S.selP.clear();
  }

  function endStageDrag(e) {
    if (e && e.pointerId != null) pinch.delete(e.pointerId);
    if (!drag) return;
    if (drag.kind === 'pinch') { if (pinch.size === 0) { drag = null; saveView(); } return; }
    if (drag.kind === 'orbit' && !drag.moved && (S.sel.size || S.selP.size)) { // 빈 곳을 톡 치면 선택 해제
      clearSel();
      renderDancerList();
      renderPropList();
      drawAll();
    }
    if (drag.kind === 'orbit' || drag.kind === 'look') { drag = null; stageCv.style.cursor = 'grab'; saveView(); return; }
    if ((drag.kind === 'move' || drag.kind === 'light') && drag.moved) commit();
    else if (drag.kind === 'move' && drag.unpick) { drag.unpick(); renderDancerList(); renderPropList(); }
    else if (drag.kind === 'marquee') {
      if (drag.moved && marquee) {
        const x0 = Math.min(marquee.x0, marquee.x1), x1 = Math.max(marquee.x0, marquee.x1);
        const y0 = Math.min(marquee.y0, marquee.y1), y1 = Math.max(marquee.y0, marquee.y1);
        const fr = frameAt(S.time);
        if (!drag.add) clearSel();
        const inBox = (p) => p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1;
        const P = S.view3d ? makeCam(S.cam, stageCv.clientWidth, stageCv.clientHeight) : null;
        for (const d of project.dancers) {
          const w = fr.pos[d.id] || { x: 0, y: 0 };
          // 3D에서는 발끝부터 머리까지 어디든 네모에 걸리면 고름
          if (P ? [0, 0.4, 0.85, 1.3, 1.7].some((z) => inBox(P(w.x, w.y, (w.e || 0) + z * (w.s || 1)))) : inBox(toScreen(w))) S.sel.add(d.id);
        }
        for (const o of project.props) { // 소품은 가운데가 네모에 들어오면 고름
          const w = fr.props[o.id];
          if (w && inBox(P ? P(w.x, w.y, 0.25) : toScreen(w))) S.selP.add(o.id);
        }
        if (P && pick3d && (S.sel.size || S.selP.size)) setPick3d(false); // 골랐으면 바로 끌거나 돌릴 수 있게 끔
      } else if (!drag.add) clearSel();
      renderDancerList();
      renderPropList();
    }
    drag = null;
    marquee = null;
    stageCv.style.cursor = !S.view3d ? 'default' : pick3d ? 'crosshair' : 'grab';
    drawAll();
  }
  stageCv.addEventListener('pointerup', endStageDrag);
  stageCv.addEventListener('pointercancel', endStageDrag);

  /* ---------- 타임라인 조작 ---------- */
  let tdrag = null;
  const byTime = (a, b) => a.time - b.time;
  /** 타임라인에서 누르고 끌 수 있는 표시들 */
  const MARKS = {
    comment: { list: () => project.comments, sort: () => project.comments.sort(byTime), tab: 'comments', ul: '#commentList', pick: (id) => { S.selComment = id; }, render: () => renderCommentList() },
    fx: { list: () => (project.stage.lit ? project.fx : []), sort: () => project.fx.sort(byTime), tab: 'lights', ul: '#fxList', pick: () => {}, render: () => {} },
    line: { list: () => project.lines.filter((c) => c.time !== null), sort: () => sortLines(), tab: 'lines', ul: '#lineList', pick: (id) => { S.selLine = id; }, render: () => renderLines() },
  };
  /** (x, y) 에 있는 코멘트·조명 효과·가사 표시 */
  function hitMark(x, y) {
    const inBar = (c) => x >= tx(c.time) && x <= tx(c.time + c.dur);
    const row = clamp(Math.round((y - TL.cy) / MROW), 0, TL.marks - 1); // 가장 가까운 층
    if (Math.abs(y - TL.cy - row * MROW) <= (touchMode ? 13 : 9)) {
      const here = (c) => TL.lane.get(c.id) === TL.marks - 1 - row;
      let best = null, bd = touchMode ? 16 : 9;
      for (const kind of ['fx', 'comment']) for (const c of MARKS[kind].list().filter(here)) {
        const d = Math.abs(tx(c.time) - x);
        if (d <= bd) { bd = d; best = { kind, c }; }
      }
      if (best) return best;
      for (const kind of ['comment', 'fx']) { // 길이를 나타내는 줄
        const c = MARKS[kind].list().filter((o) => here(o) && inBar(o)).pop();
        if (c) return { kind, c };
      }
    }
    if (TL.rows && y >= TL.top - ROW * TL.rows - 2 && y < TL.top - 1) {
      const n = Math.min(TL.rows - 1, Math.floor((TL.top - 1 - y) / ROW));
      const c = MARKS.line.list().filter((o) => TL.lane.get(o.id) === n && inBar(o)).pop();
      if (c) return { kind: 'line', c };
    }
    return null;
  }
  function hitBlock(x, y) {
    const h = tlCv.clientHeight;
    if (y < TL.top - 4 || y > h - TL.rulerH) return null;
    const list = fs();
    for (let i = 0; i < list.length; i++) {
      const x0 = tx(list[i].start), x1 = tx(fEnd(list[i]));
      const ez = touchMode ? 16 : 8;
      if (x >= x1 - ez && x <= x1 + ez / 2) return { i, part: 'end' };
      if (x >= x0 && x < x1 - ez) return { i, part: 'body' };
    }
    return null;
  }
  tlCv.addEventListener('pointerdown', (e) => {
    const rect = tlCv.getBoundingClientRect();
    const x = e.clientX - rect.left, y = e.clientY - rect.top;
    try { tlCv.setPointerCapture(e.pointerId); } catch (err) { /* 무시 */ }
    touchMode = e.pointerType === 'touch';
    const h = tlCv.clientHeight;
    if (y > h - TL.rulerH) {
      tdrag = { kind: 'pan', x, scroll0: S.tl.scroll };
      return;
    }
    const mk = hitMark(x, y);
    if (mk) {
      MARKS[mk.kind].pick(mk.c.id);
      tdrag = { kind: 'mark', mark: mk.kind, id: mk.c.id, x, start0: mk.c.time, moved: false, fixed: S.playing };
      tlCv.style.cursor = 'grabbing';
      drawTimeline();
      return;
    }
    const hit = S.playing ? null : hitBlock(x, y);
    if (hit) {
      const f = fs()[hit.i];
      tdrag = { kind: hit.part === 'end' ? 'resize' : 'move', i: hit.i, id: f.id, x, start0: f.start, dur0: f.dur, moved: false };
    } else if (touchMode) {
      // 손가락: 빈 곳을 끌면 타임라인을 넘기고, 톡 치면 그 시간으로 감
      tdrag = { kind: 'pan', x, scroll0: S.tl.scroll, tapT: tt(x), moved: false };
    } else {
      tdrag = { kind: 'scrub' };
      seek(tt(x), true);
    }
  });
  tlCv.addEventListener('pointermove', (e) => {
    const rect = tlCv.getBoundingClientRect();
    const x = e.clientX - rect.left, y = e.clientY - rect.top;
    if (!tdrag) {
      const hit = S.playing ? null : hitBlock(x, y);
      if (hitMark(x, y)) { tlCv.style.cursor = S.playing ? 'pointer' : 'grab'; return; }
      tlCv.style.cursor = hit ? (hit.part === 'end' ? 'ew-resize' : 'grab') : (y > tlCv.clientHeight - TL.rulerH ? 'grab' : 'text');
      return;
    }
    if (tdrag.kind === 'pan') {
      if (!tdrag.moved && Math.abs(x - tdrag.x) < 6) return;
      tdrag.moved = true;
      S.tl.scroll = Math.max(0, tdrag.scroll0 - (x - tdrag.x) / S.tl.pps);
      drawTimeline();
      return;
    }
    if (tdrag.kind === 'scrub') { seek(tt(x), true); return; }
    const dt = (x - tdrag.x) / S.tl.pps;
    if (tdrag.fixed || (!tdrag.moved && Math.abs(x - tdrag.x) < 4)) return;
    tdrag.moved = true;
    if (tdrag.kind === 'mark') { // 재생 위치도 따라가서 어느 순간인지 무대로 보면서 옮김
      const c = MARKS[tdrag.mark].list().find((o) => o.id === tdrag.id);
      if (!c) return;
      c.time = round3(clamp(round1(tdrag.start0 + dt), 0, tlEnd()));
      seek(c.time, true);
      return;
    }
    const list = fs();
    const i = idxOf(tdrag.id);
    const f = list[i];
    const prevEnd = i > 0 ? fEnd(list[i - 1]) : 0;
    const nextStart = i < list.length - 1 ? list[i + 1].start : Infinity;
    if (tdrag.kind === 'move') {
      f.start = round3(clamp(round1(tdrag.start0 + dt), prevEnd, nextStart - f.dur));
      S.time = f.start;
    } else {
      f.dur = round3(clamp(round1(tdrag.dur0 + dt), 0.2, nextStart - f.start));
    }
    S.selF = f.id;
    renderInspector();
    drawAll();
  });
  function endTlDrag() {
    if (!tdrag) return;
    if (tdrag.kind === 'pan' && !tdrag.moved && tdrag.tapT != null) seek(tdrag.tapT, true);
    if (tdrag.kind === 'mark') {
      const m = MARKS[tdrag.mark], c = m.list().find((o) => o.id === tdrag.id);
      if (c && tdrag.moved) {
        TL.last = c.id;
        m.sort();
        commit();
      } else if (c) {
        seek(c.time, true);
        openTab(m.tab);
      }
      m.render();
      const li = c && document.querySelector(`${m.ul} li[data-id="${c.id}"]`);
      if (li && li.offsetParent) li.scrollIntoView({ block: 'nearest' });
      tlCv.style.cursor = '';
    }
    if (tdrag.kind === 'move' || tdrag.kind === 'resize') {
      if (tdrag.moved) commit();
      else {
        const f = fs()[idxOf(tdrag.id)];
        S.selF = f.id;
        seek(f.start + 0.001, true);
        renderInspector();
        renderFormationList();
      }
    }
    tdrag = null;
    drawTimeline();
  }
  tlCv.addEventListener('pointerup', endTlDrag);
  tlCv.addEventListener('pointercancel', endTlDrag);
  tlCv.addEventListener('dblclick', (e) => {
    const rect = tlCv.getBoundingClientRect();
    const hit = hitBlock(e.clientX - rect.left, e.clientY - rect.top);
    if (hit) { openTab('formation'); $('#fName').focus(); $('#fName').select(); }
  });
  tlCv.addEventListener('wheel', (e) => {
    e.preventDefault();
    const rect = tlCv.getBoundingClientRect();
    const x = e.clientX - rect.left;
    if (e.ctrlKey || e.metaKey) {
      zoomAt(x, e.deltaY < 0 ? 1.2 : 1 / 1.2);
    } else {
      const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      S.tl.scroll = Math.max(0, S.tl.scroll + d / S.tl.pps);
      drawTimeline();
    }
  }, { passive: false });
  function zoomAt(x, factor) {
    const t = tt(x);
    S.tl.pps = clamp(S.tl.pps * factor, 6, 300);
    S.tl.scroll = Math.max(0, t - (x - TL.left) / S.tl.pps);
    drawTimeline();
  }

  /* ---------- 위치 도구 ---------- */
  function targets() {
    if (!S.sel.size && !S.selP.size) return project.dancers.slice();
    return [...project.dancers.filter((d) => S.sel.has(d.id)), ...project.props.filter((o) => S.selP.has(o.id))];
  }
  function centroid(pos, ds) {
    const c = { x: 0, y: 0 };
    for (const d of ds) { c.x += pos[d.id].x; c.y += pos[d.id].y; }
    c.x /= ds.length; c.y /= ds.length;
    return c;
  }
  function applyTool(tool) {
    if (tool === 'pose') { openSide('dancers'); return; }
    const fi = editIdx();
    if (fi < 0) { toast(S.playing ? '재생을 멈추고 쓰세요' : '대형 블록 위에서만 쓸 수 있습니다'); return; }
    // 고른 댄서와 소품을 한데 모아 다룸(아무것도 안 골랐으면 댄서 모두)
    const posD = editPositions(fi), posP = editPropPositions(fi);
    const ds = targets();
    if (!ds.length) { toast('댄서가 없습니다'); return; }
    const isProp = (d) => project.props.includes(d);
    const all = project.dancers.length > 0 && project.dancers.every((d) => ds.includes(d));
    const pos = {};
    for (const d of ds) pos[d.id] = { ...(isProp(d) ? posP : posD)[d.id] };
    const turn = (d, fn) => { if (isProp(d)) pos[d.id].rot = fn(pos[d.id].rot || 0); };
    const c = centroid(pos, ds);
    const set = (d, p) => { pos[d.id] = { ...pos[d.id], ...clampPos(p) }; };
    const place = (d, p) => { pos[d.id] = { ...pos[d.id], x: p.x, y: p.y }; };
    switch (tool) {
      case 'swap': {
        if (ds.length !== 2 || !(S.sel.size + S.selP.size)) { toast('자리를 바꿀 둘을 골라 주세요 (Shift+클릭)'); return; }
        const a = { ...pos[ds[0].id] };
        place(ds[0], pos[ds[1].id]);
        place(ds[1], a);
        break;
      }
      case 'rotate': {
        const ang = Math.PI / 12;
        for (const d of ds) {
          const p = pos[d.id];
          const dx = p.x - c.x, dy = p.y - c.y;
          set(d, { x: c.x + dx * Math.cos(ang) - dy * Math.sin(ang), y: c.y + dx * Math.sin(ang) + dy * Math.cos(ang) });
          turn(d, (a) => a + 15); // 소품은 방향도 함께 돎
        }
        break;
      }
      case 'expand':
      case 'shrink': {
        if (ds.length < 2) { toast('둘 이상 골라야 간격을 바꿀 수 있습니다'); return; }
        const k = tool === 'expand' ? 1.15 : 1 / 1.15;
        for (const d of ds) {
          const p = pos[d.id];
          set(d, { x: c.x + (p.x - c.x) * k, y: c.y + (p.y - c.y) * k });
        }
        break;
      }
      case 'flipH': {
        const cx = all ? 0 : c.x;
        for (const d of ds) { set(d, { x: 2 * cx - pos[d.id].x, y: pos[d.id].y }); turn(d, (a) => -a); if (!isProp(d) && pos[d.id].dir) pos[d.id].dir = normDir(-pos[d.id].dir); }
        break;
      }
      case 'flipV': {
        const cy = all ? 0 : c.y;
        for (const d of ds) { set(d, { x: pos[d.id].x, y: 2 * cy - pos[d.id].y }); turn(d, (a) => -a); }
        break;
      }
      case 'snap':
        for (const d of ds) set(d, { x: snapV(pos[d.id].x), y: snapV(pos[d.id].y) });
        break;
      case 'center':
        for (const d of ds) set(d, { x: pos[d.id].x - c.x, y: pos[d.id].y - c.y });
        break;
      case 'cw':
      case 'ccw': {
        if (ds.length < 2) { toast('둘 이상 필요합니다'); return; }
        const sorted = ds.slice().sort((a, b) =>
          Math.atan2(pos[a.id].y - c.y, pos[a.id].x - c.x) - Math.atan2(pos[b.id].y - c.y, pos[b.id].x - c.x));
        const old = sorted.map((d) => ({ ...pos[d.id] }));
        const n = sorted.length;
        sorted.forEach((d, i) => { place(d, old[tool === 'cw' ? (i + 1) % n : (i - 1 + n) % n]); });
        break;
      }
      case 'copy':
        S.clipboard = Object.fromEntries([...Object.entries(posD), ...Object.entries(posP)].map(([id, p]) => [id, { ...p }]));
        toast(`"${fs()[fi].name}" 위치를 복사했습니다`);
        updateToolState();
        return;
      case 'paste': {
        if (!S.clipboard) { toast('먼저 위치를 복사하세요'); return; }
        for (const d of ds) if (S.clipboard[d.id]) pos[d.id] = { ...S.clipboard[d.id] };
        break;
      }
      default: return;
    }
    for (const d of ds) (isProp(d) ? posP : posD)[d.id] = pos[d.id];
    commit();
  }

  function updateToolState() {
    const ok = editIdx() >= 0;
    for (const b of document.querySelectorAll('.tool')) {
      b.disabled = !ok || (b.dataset.tool === 'paste' && !S.clipboard);
    }
  }
  updateToolStateInit();
  function updateToolStateInit() {
    $('#tools').addEventListener('click', (e) => {
      const b = e.target.closest('.tool');
      if (b && !b.disabled) applyTool(b.dataset.tool);
    });
  }

  /* ---------- 댄서 ---------- */
  function freeSpot(pos) {
    const st = project.stage;
    const taken = Object.values(pos);
    const step = st.grid;
    const ys = [0];
    for (let y = step; y <= st.depth / 2; y += step) ys.push(y, -y);
    const xs = [0];
    for (let x = step; x <= st.width / 2; x += step) xs.push(x, -x);
    for (const y of ys) for (const x of xs) {
      if (taken.every((p) => Math.hypot(p.x - x, p.y - y) > 0.9)) return { x, y };
    }
    return { x: 0, y: 0 };
  }
  function addDancer(name, color) {
    const d = { id: uid(), name: name || `댄서${project.dancers.length + 1}`, color };
    project.dancers.push(d);
    fs().forEach((f, i) => {
      const pos = {};
      for (const o of project.dancers) if (o.id !== d.id) pos[o.id] = posOf(i, o.id);
      f.positions[d.id] = freeSpot(pos);
    });
    clearSel();
    S.sel.add(d.id);
    commit();
  }
  /* ---------- 가사와 대사 ---------- */
  const linesAt = (t) => project.lines.filter((c) => c.time !== null && t >= c.time - 1e-6 && t < c.time + c.dur && c.text.trim());
  const voicesAt = (t) => new Set(linesAt(t).flatMap((c) => c.who));
  function whoText(c) {
    const names = project.dancers.filter((d) => c.who.includes(d.id)).map((d) => d.name);
    return names.length > 1 && names.length === project.dancers.length ? '전원' : names.join(', ');
  }
  function lineLabel(c) {
    const who = whoText(c), text = c.text.trim().replace(/\s*\n\s*/g, ' ');
    return `${c.kind === 'talk' ? '' : '♪ '}${who ? who + ': ' : ''}${c.kind === 'talk' ? `“${text}”` : text}`;
  }
  /** 시간이 정해진 것부터 시간 순서로, 아직 없는 것은 적은 순서대로 뒤에 */
  const sortLines = () => project.lines.sort((a, b) => (a.time === null ? 1e9 : a.time) - (b.time === null ? 1e9 : b.time));
  function renderLines() {
    const next = project.lines.find((c) => c.time === null);
    $('#btnLineTap').disabled = !next;
    $('#lineNext').textContent = next ? `다음 줄: ${next.text || '(빈 줄)'}` : '시간을 정할 줄이 없습니다.';
    const ul = $('#lineList');
    ul.innerHTML = '';
    for (const c of project.lines) {
      const li = document.createElement('li');
      li.dataset.id = c.id;
      li.className = S.selLine === c.id ? 'sel' : '';
      li.innerHTML = `
        <div class="head">
          <button class="go" ${c.time === null ? 'disabled' : 'title="이 시간으로 가기"'}>${c.time === null ? '시간 없음' : `▶ ${fmtTime(c.time)}`}</button>
          <select aria-label="종류"><option value="song"${c.kind === 'song' ? ' selected' : ''}>가사</option><option value="talk"${c.kind === 'talk' ? ' selected' : ''}>대사</option></select>
          <button class="del-btn" title="삭제" aria-label="이 줄 삭제">✕</button>
        </div>
        <textarea rows="2" maxlength="300" placeholder="가사나 대사">${esc(c.text)}</textarea>
        <div class="who">${project.dancers.map((d) => `<button data-id="${esc(d.id)}" class="${c.who.includes(d.id) ? 'on' : ''}" aria-pressed="${c.who.includes(d.id)}"><i style="background:${esc(d.color)}"></i>${esc(d.name)}</button>`).join('')}${project.dancers.length > 1 ? '<button data-all="1">전원</button>' : ''}</div>
        <div class="meta"><input type="number" step="0.1" min="0" value="${c.time === null ? '' : round1(c.time)}" aria-label="시작(초)">초 · 길이 <input type="number" step="0.1" min="0.3" max="60" value="${round1(c.dur)}" aria-label="길이(초)">초 <button class="btn now" title="지금 재생 위치를 시작 시간으로">지금</button></div>`;
      const ta = li.querySelector('textarea');
      const [tIn, dIn] = li.querySelectorAll('.meta input');
      const setTime = (v) => { c.time = v === null ? null : Math.max(0, round1(v)); S.selLine = c.id; sortLines(); commit(); scrollToItem('#lineList', c.id); };
      li.querySelector('.go').addEventListener('click', () => { S.selLine = c.id; seek(c.time); renderLines(); scrollToItem('#lineList', c.id); });
      li.querySelector('select').addEventListener('change', (e) => { c.kind = e.target.value; commit(); });
      li.querySelector('.del-btn').addEventListener('click', () => { project.lines = project.lines.filter((x) => x.id !== c.id); commit(); });
      ta.addEventListener('input', () => { c.text = ta.value; drawStage(); drawTimeline(); });
      ta.addEventListener('change', () => { c.text = ta.value; commit(); });
      tIn.addEventListener('change', () => setTime(tIn.value === '' ? null : Number(tIn.value) || 0));
      dIn.addEventListener('change', () => { c.dur = clamp(Number(dIn.value) || 3, 0.3, 60); commit(); });
      li.querySelector('.now').addEventListener('click', () => setTime(S.time));
      li.querySelector('.who').addEventListener('click', (e) => {
        const b = e.target.closest('button');
        if (!b) return;
        const all = project.dancers.map((d) => d.id);
        if (b.dataset.all) c.who = c.who.length === all.length ? [] : all;
        else c.who = c.who.includes(b.dataset.id) ? c.who.filter((id) => id !== b.dataset.id) : [...c.who, b.dataset.id];
        commit();
      });
      ul.appendChild(li);
    }
  }
  let lastTap = null;
  function bindLines() {
    $('#btnLineAdd').addEventListener('click', () => {
      const kind = $('#lineKind').value, who = project.dancers.filter((d) => S.sel.has(d.id)).map((d) => d.id);
      const rows = $('#lineText').value.split('\n').map((s) => s.trim()).filter(Boolean);
      if (!rows.length) { toast('가사나 대사를 먼저 적어 주세요'); return; }
      const made = rows.map((text) => ({ id: uid(), kind, text: text.slice(0, 300), who: [...who], time: rows.length === 1 ? round1(S.time) : null, dur: 3 }));
      project.lines.push(...made);
      sortLines();
      S.selLine = made[0].id;
      $('#lineText').value = '';
      commit();
      scrollToItem('#lineList', made[0].id);
      toast(rows.length === 1 ? `${fmtTime(S.time)}에 넣었습니다` : `${rows.length}줄을 넣었습니다. 음악을 틀고 "다음 줄 시작"을 눌러 시간을 맞추세요`);
    });
    $('#btnLinePlay').addEventListener('click', () => $('#btnPlay').click());
    $('#btnLineTap').addEventListener('click', () => {
      const c = project.lines.find((x) => x.time === null);
      if (!c) return;
      const now = round1(S.time);
      const prev = project.lines.find((x) => x.id === lastTap);
      if (prev && prev.time !== null && now > prev.time) prev.dur = clamp(round1(now - prev.time), 0.3, 8); // 다음 줄이 나올 때까지 띄움
      c.time = now;
      lastTap = S.selLine = c.id;
      sortLines();
      commit();
      scrollToItem('#lineList', c.id);
    });
  }

  /* ---------- 큐시트 ---------- */
  const sec = (v) => `${round1(v)}초`;
  function colorName(hex) {
    const [r, g, b] = rgbOf(hex).map((c) => c / 255);
    const hi = Math.max(r, g, b), lo = Math.min(r, g, b), d = hi - lo;
    if (hi < 0.15) return '검정';
    if (d < 0.18) return hi > 0.7 ? '흰색' : '회색';
    const h = ((hi === r ? (g - b) / d : hi === g ? 2 + (b - r) / d : 4 + (r - g) / d) * 60 + 360) % 360;
    return [[15, '빨강'], [45, '주황'], [70, '노랑'], [165, '초록'], [200, '하늘색'], [255, '파랑'], [290, '보라'], [345, '분홍'], [361, '빨강']].find(([m]) => h < m)[1];
  }
  function washText(fi) {
    const ws = washOf(fi);
    if (ws.level < 0.005) return '암전';
    if (ws.color2) return `하수 ${colorName(ws.color)} + 상수 ${colorName(ws.color2)} ${pct(ws.level)}`;
    const m = MOODS.find((x) => !x[3] && x[1] === ws.color && Math.abs(x[2] - ws.level) < 0.005);
    return m ? `${m[0]} (${colorName(ws.color)} ${pct(ws.level)})` : `${colorName(ws.color)} ${pct(ws.level)}`;
  }
  function pinText(fi) {
    if (outdoor() || !project.lights.length) return '';
    const on = project.lights.map((o) => [o, lightOf(fi, o.id)]).filter(([, l]) => l.level > 0.005);
    return on.length ? on.map(([o, l]) => {
      const d = project.dancers.find((x) => x.id === l.follow);
      return `${o.name}: ${colorName(l.color)} ${pct(l.level)}${d ? `, ${d.name} 따라감` : ''}`;
    }).join('\n') : '모두 끔';
  }
  /** 앞 대형과 달라진 방향·자세만 */
  function poseText(fi) {
    const groups = new Map();
    for (const d of project.dancers) {
      const p = poseAt(fi, d.id), q = fi ? poseAt(fi - 1, d.id) : { dir: 0, e: 0 };
      const out = [];
      if (p.dir !== q.dir) out.push(`${DIR_NAMES[Math.round(p.dir / 45) % 8]} 보기`);
      if ((p.pose || 'stand') !== (q.pose || 'stand')) out.push(POSES[p.pose || 'stand'].name);
      if (p.on !== (q.on || null)) out.push(p.on ? `${project.props.find((o) => o.id === p.on).name} 위로` : '받침에서 내려옴');
      if (out.length) { const k = out.join(', '); groups.set(k, [...(groups.get(k) || []), d.name]); }
    }
    return [...groups].map(([k, names]) => `${names.length > 1 && names.length === project.dancers.length ? '전원' : names.join(', ')}: ${k}`).join('\n');
  }
  /** 조명이 바뀌는 순간들 */
  function lightCues() {
    if (!project.stage.lit) return [];
    const out = [];
    let before = '';
    fs().forEach((f, i) => {
      const wash = washText(i), pins = pinText(i), now = wash + pins + JSON.stringify(washOf(i));
      if (now === before) return;
      before = now;
      const lead = i ? fEnd(fs()[i - 1]) : 0, how = f.lightIn || 'soft', gap = f.start - lead;
      const soft = i && how === 'soft' && gap > 0.05;
      out.push({ t: i && how === 'cut' ? f.start : lead, how: !i ? '처음 상태' : soft ? `${sec(gap)} 동안 서서히` : '바로', wash, pins, form: f.name });
    });
    for (const c of project.fx) {
      const i = Math.max(0, fs().findIndex((f) => c.time < fEnd(f)));
      out.push({ t: c.time, how: `${FX[c.type].name} ${sec(c.dur)}`, wash: '', pins: '', form: fs()[i].name, fx: true });
    }
    return out.sort((a, b) => a.t - b.t);
  }
  /* 동아리에서 쓰던 큐시트 양식: 장면마다 한 줄, 앞뒤로 등장과 퇴장 줄 */
  const mmss = (t) => fmtTime(Math.floor(t + 1e-6)).slice(0, 5);
  const hue = (hex) => { const n = colorName(hex); return { 빨강: '빨간색', 노랑: '노란색', 파랑: '파란색', 검정: '검은색' }[n] || (/색$/.test(n) ? n : `${n}색`); };
  const allNames = () => project.dancers.map((d) => d.name).join(', ');
  /** 소품 이름 뒤의 번호를 떼고 셈: 의자1, 의자2 → 의자 2개 */
  function propCount() {
    const m = new Map();
    for (const o of project.props) { const n = o.name.replace(/\s*\d+$/, '') || o.name; m.set(n, (m.get(n) || 0) + 1); }
    return [...m].map(([n, c]) => `${n} ${c}개`).join(', ') || '없음';
  }
  /** 대형 fi 의 조명을 앞 대형과 견주어 적음 */
  function lightWords(fi) {
    if (!project.stage.lit) return { light: '', etc: '' };
    const a = fi ? washOf(fi - 1) : null, b = washOf(fi);
    const name = (w) => (w.level < 0.005 ? '암전' : `${w.color2 ? `하수 ${hue(w.color)} + 상수 ${hue(w.color2)}` : hue(w.color)} 조명${w.level < 0.35 ? ' 약하게' : ''}`);
    const same = a && a.color === b.color && (a.color2 || '') === (b.color2 || '') && Math.abs(a.level - b.level) < 0.005;
    const off = b.level < 0.005;
    const pins = outdoor() ? [] : project.lights.flatMap((o) => {
      const was = fi ? lightOf(fi - 1, o.id) : { level: 0 }, now = lightOf(fi, o.id);
      const on0 = was.level > 0.005, on1 = now.level > 0.005;
      const d = project.dancers.find((x) => x.id === (on1 ? now : was).follow);
      const who = d ? `${d.name} 핀 조명` : /조명|핀/.test(o.name) ? o.name : `${o.name} 핀 조명`;
      if (on1 && (!on0 || (now.follow || '') !== (was.follow || ''))) return [`${who} ON`];
      return on0 && !on1 ? [`${who} OFF`] : [];
    });
    const main = same ? (pins.length && !off ? `${name(b)} 유지` : pins.length ? '' : '유지') : off ? '암전' : `${name(b)}${b.level < 0.35 ? '' : ' ON'}`;
    const gap = fi ? fs()[fi].start - fEnd(fs()[fi - 1]) : 0;
    const slow = fi && !same && (fs()[fi].lightIn || 'soft') === 'soft' && gap >= 1 ? ` (${sec(gap)} 동안 천천히)` : '';
    return { light: [main, ...pins].filter(Boolean).join(', '), etc: a && !same ? `${name(a)} -> ${name(b)}${slow}` : '' };
  }
  /** 그 사이에 부르거나 말하는 사람으로 주요 내용을 적음 */
  function lineWords(t0, t1) {
    const out = [], names = (ids) => project.dancers.filter((d) => ids.has(d.id)).map((d) => d.name);
    for (const kind of ['talk', 'song']) {
      const ls = project.lines.filter((c) => c.kind === kind && c.time !== null && c.time >= t0 - 1e-6 && c.time < t1 - 1e-6);
      if (!ls.length) continue;
      const n = names(new Set(ls.flatMap((c) => c.who))), all = n.length > 1 && n.length === project.dancers.length;
      if (kind === 'talk') out.push(!n.length ? '대사' : n.length === 1 ? `${n[0]} 대사` : `${all && n.length > 2 ? '단체' : n.join(', ')} 대화`);
      else out.push(!n.length ? '노래' : all && n.length > 2 ? '단체 노래' : n.length === 1 ? `${n[0]} 솔로` : n.length === 2 ? `${n.join('&')} 듀엣` : `${n.join(', ')} 노래`);
    }
    return out;
  }
  /** 큐시트의 줄들. auto 는 저절로 채운 글, edit 는 직접 고친 칸 */
  function cueRows() {
    const list = fs(), rows = [], pc = project.cue;
    if (pc.open) rows.push({ edit: pc.first, key: 'first', auto: { time: '00:00 ~ 00:00', scene: '등장', what: '배우 입장', who: allNames(), light: '암전', sound: 'MR off', prop: propCount(), etc: '조명 암전' } });
    let cur = null, pic = '';
    list.forEach((f, i) => {
      const t0 = i ? fEnd(list[i - 1]) : 0, t1 = fEnd(f);
      const L = lightWords(i);
      const what = [f.note.trim(), ...lineWords(t0, t1)].filter(Boolean);
      const moved = i && project.dancers.some((d) => { const p = posOf(i - 1, d.id), q = posOf(i, d.id); return Math.hypot(p.x - q.x, p.y - q.y) > 0.05; });
      const light = [L.light], extra = [];
      if (project.stage.lit) for (const c of project.fx) if (c.time >= t0 && (c.time < t1 || i === list.length - 1)) light.push(`${mmss(c.time)} ${FX[c.type].name} ${sec(c.dur)}`);
      if ((f.screen || '') !== pic) {
        const m = project.images.find((x) => x.id === f.screen);
        extra.push(m ? `배경: ${m.name.replace(/\.[^.]+$/, '')}` : '배경 끔');
        pic = f.screen || '';
      }
      const notes = project.comments.filter((c) => c.time >= t0 && (c.time < t1 || i === list.length - 1)).map((c) => c.text.trim()).filter(Boolean);
      if (!cur || !f.cueJoin) {
        cur = { edit: f.cue || (f.cue = {}), key: f.id, i, t0, name: f.name, what: [], moved: false, light: [], extra: [], etc: [], n: 0 };
        rows.push(cur);
      }
      cur.t1 = t1;
      cur.n++;
      cur.what.push(...what);
      cur.moved = cur.moved || moved;
      cur.light.push(...light.filter(Boolean));
      cur.extra.push(...extra);
      cur.etc.push(L.etc, ...notes);
    });
    const main = rows.filter((r) => r.n);
    main.forEach((r, k) => {
      const uniq = (a) => [...new Set(a.filter(Boolean))];
      const changes = uniq(r.light).filter((s) => s !== '유지');
      const fresh = !pc.open && k === 0;
      r.auto = {
        time: `${mmss(r.t0)} ~ ${mmss(r.t1)}`, scene: r.name,
        what: (r.what.length ? uniq(r.what) : r.moved ? ['동선 이동'] : []).join('\n'),
        who: allNames(), light: changes.length ? changes.join('\n') : uniq(r.light).join(''),
        sound: k === 0 ? 'MR ON' : k === main.length - 1 && !pc.close ? 'MR 종료' : 'MR 유지',
        prop: [fresh ? propCount() : r.extra.length ? '' : '동일', ...r.extra].filter(Boolean).join('\n'),
        etc: uniq(r.etc).join('\n'),
      };
    });
    if (pc.close) rows.push({ edit: pc.last, key: 'last', auto: { time: '종료', scene: '퇴장', what: '배우 퇴장', who: allNames(), light: '조명 off', sound: 'MR 종료', prop: '동일', etc: '' } });
    rows.forEach((r, k) => {
      r.no = `#${pc.open ? k : k + 1}`;
      r.cells = CUE_COLS.map(([c]) => (typeof r.edit[c] === 'string' ? r.edit[c] : r.auto[c]));
    });
    return rows;
  }
  /** 빨래 큐시트·기획안처럼 줄글로 적은 것 */
  function cueText() {
    return `뮤직애 큐시트 (${project.name})\n\n` + cueRows().map((r) => {
      const [time, scene, what, who, light, sound, prop, etc] = r.cells;
      const flat = (s) => s.replace(/\s*\n\s*/g, ', ');
      return [`${r.no} ${flat(scene)}`, time, '• 주요 내용', ...what.split('\n').filter(Boolean).map((s) => `  - ${s}`), `• 출연자 : ${flat(who)}`,
        light && `• 조명 : ${flat(light)}`, sound && `• MR : ${flat(sound)}`, prop && `• 소품 : ${flat(prop)}`, etc && `• 비고 : ${flat(etc)}`].filter(Boolean).join('\n');
    }).join('\n\n');
  }
  function cueSheet(kind) {
    if (kind === 'club') {
      return {
        title: `< ${project.name} > 뮤지컬 큐시트`, club: true, empty: '',
        cols: ['No.', ...CUE_COLS.map(([, n]) => n)],
        rows: cueRows().map((r) => [r.no, ...r.cells]),
      };
    }
    if (kind === 'light') {
      return {
        title: '조명 큐시트', empty: '조명 탭에서 조명을 켜면 만들어집니다.',
        cols: ['번호', '시간', '바뀌는 방식', '전체 조명', '핀 조명', '대형'],
        rows: lightCues().map((c, i) => [i + 1, fmtTime(c.t), c.how, c.wash, c.pins, c.form]),
      };
    }
    if (kind === 'line') {
      return {
        title: '가사·대사표', empty: '가사 탭에서 가사나 대사를 넣으면 만들어집니다.',
        cols: ['번호', '시간', '구분', '누가', '내용'],
        rows: project.lines.map((c, i) => [i + 1, c.time === null ? '' : fmtTime(c.time), c.kind === 'talk' ? '대사' : '가사', whoText(c), c.text.trim()]),
      };
    }
    const at = new Map();
    const put = (t, col, text) => {
      if (!text) return;
      const k = Math.round(t * 10);
      if (!at.has(k)) at.set(k, { t, cells: [[], [], [], [], []] });
      at.get(k).cells[col].push(text);
    };
    let pic = '';
    fs().forEach((f, i) => {
      const lead = i ? fEnd(fs()[i - 1]) : 0;
      put(lead, 0, i ? `${f.name}(으)로 이동\n${fmtTime(f.start)} 도착` : f.name);
      put(lead, 0, poseText(i));
      if ((f.screen || '') !== pic) {
        const m = project.images.find((x) => x.id === f.screen);
        put(lead, 2, m ? m.name.replace(/\.[^.]+$/, '') : '끔');
        pic = f.screen || '';
      }
      put(lead, 4, f.note.trim());
    });
    for (const c of lightCues()) put(c.t, 1, c.fx ? c.how : [c.how === '처음 상태' ? c.wash : `${c.wash} · ${c.how}`, c.pins].filter(Boolean).join('\n'));
    for (const c of project.lines) if (c.time !== null) put(c.time, 3, `${whoText(c) ? whoText(c) + ': ' : ''}${c.kind === 'talk' ? `“${c.text.trim()}”` : c.text.trim()}`);
    for (const c of project.comments) put(c.time, 4, c.text.trim());
    const list = [...at.values()].sort((a, b) => a.t - b.t);
    const names = ['대형·동선', '조명', '스크린', '가사·대사', '메모'];
    const use = names.map((_, n) => n === 0 || list.some((r) => r.cells[n].length)); // 안 쓰는 칸은 뺌
    return {
      title: '시간별 큐시트', empty: '',
      cols: ['번호', '시간', ...names.filter((_, n) => use[n])],
      rows: list.map((r, i) => [i + 1, fmtTime(r.t), ...r.cells.filter((_, n) => use[n]).map((c) => c.join('\n'))]),
    };
  }
  let cueKind = 'club';
  function renderClub() {
    const rows = cueRows();
    const head = ['No.', ...CUE_COLS.map(([, n]) => n)].map((c) => `<th>${c}</th>`).join('');
    $('#cueBody').innerHTML = `<table class="club"><thead><tr>${head}</tr></thead><tbody>${rows.map((r, k) => `<tr data-key="${esc(r.key)}"><td><b>${r.no}</b>${r.n && k && rows[k - 1].n ? '<button data-join="1" title="바로 위 장면과 한 줄로 합칩니다">위와 합치기</button>' : ''}${r.n > 1 ? '<button data-split="1" title="합친 장면을 다시 나눕니다">나누기</button>' : ''}</td>${CUE_COLS.map(([c, n], m) => `<td contenteditable="true" spellcheck="false" data-c="${c}" aria-label="${r.no} ${n}" class="${typeof r.edit[c] === 'string' ? 'mine' : ''}">${esc(r.cells[m])}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  }
  const cueTarget = (key) => (key === 'first' || key === 'last' ? project.cue[key] : (fs().find((f) => f.id === key) || {}).cue);
  function cueTyped(td) {
    const key = td.parentNode.dataset.key, c = td.dataset.c, edit = cueTarget(key);
    const row = cueRows().find((r) => r.key === key);
    if (!edit || !row) return;
    const text = td.innerText.replace(/\u00a0/g, ' ').replace(/\n+$/, '').slice(0, 500);
    if (text === row.auto[c]) delete edit[c]; else edit[c] = text;
    td.classList.toggle('mine', c in edit);
    save();
  }
  const cueHtml = (q) => (q.rows.length
    ? `<table><thead><tr>${q.cols.map((c) => `<th>${c}</th>`).join('')}</tr></thead><tbody>${q.rows.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`
    : `<p class="hint">${q.empty}</p>`);
  function renderCue() {
    const q = cueSheet(cueKind), club = cueKind === 'club';
    if (club) renderClub(); else $('#cueBody').innerHTML = cueHtml(q);
    $('#cueClub').hidden = !club;
    $('#btnCueText').hidden = !club;
    $('#cueOpen').checked = project.cue.open;
    $('#cueClose').checked = project.cue.close;
    $('#cueBody').scrollTop = 0;
    for (const b of document.querySelectorAll('#cueKinds button')) b.classList.toggle('on', b.dataset.cue === cueKind);
    for (const id of ['#btnCuePrint', '#btnCueCsv', '#btnCueCopy']) $(id).disabled = !q.rows.length;
  }
  function bindCue() {
    $('#btnCue').addEventListener('click', () => { renderCue(); $('#cueDialog').showModal(); });
    $('#cueDialog').addEventListener('close', () => commit());
    const body = $('#cueBody');
    body.addEventListener('input', (e) => { const td = e.target.closest('td[data-c]'); if (td) cueTyped(td); });
    body.addEventListener('focusout', (e) => { if (e.target.closest('td[data-c]')) commit(); });
    body.addEventListener('paste', (e) => { // 다른 문서에서 붙여넣어도 글자만 들어가게
      if (!e.target.closest('td[data-c]')) return;
      e.preventDefault();
      document.execCommand('insertText', false, (e.clipboardData || window.clipboardData).getData('text/plain'));
    });
    body.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      const list = fs(), i = list.findIndex((f) => f.id === b.closest('tr').dataset.key), top = body.scrollTop;
      if (i < 0) return;
      if (b.dataset.join) list[i].cueJoin = true;
      else for (let j = i + 1; j < list.length && list[j].cueJoin; j++) list[j].cueJoin = false;
      commit();
      renderCue();
      body.scrollTop = top;
    });
    for (const [id, k] of [['#cueOpen', 'open'], ['#cueClose', 'close']]) $(id).addEventListener('change', (e) => { project.cue[k] = e.target.checked; commit(); renderCue(); });
    $('#btnCueReset').addEventListener('click', () => {
      if (!confirm('직접 고친 칸을 모두 지우고, 작품에서 저절로 채운 글로 되돌릴까요?')) return;
      project.cue.first = {}; project.cue.last = {};
      for (const f of fs()) f.cue = {};
      commit();
      renderCue();
    });
    $('#btnCueText').addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(cueText()); $('#btnCueText').textContent = '복사했습니다'; } catch (err) { $('#btnCueText').textContent = '복사하지 못했습니다'; }
      setTimeout(() => { $('#btnCueText').textContent = '글로 복사'; }, 1800);
    });
    $('#btnCueClose').addEventListener('click', () => $('#cueDialog').close());
    $('#cueKinds').addEventListener('click', (e) => { if (e.target.dataset.cue) { cueKind = e.target.dataset.cue; renderCue(); } });
    $('#btnCuePrint').addEventListener('click', () => {
      const q = cueSheet(cueKind);
      $('#printArea').className = q.club ? 'club' : '';
      $('#printArea').innerHTML = `<h1>${esc(q.club ? q.title : `${project.name} · ${q.title}`)}</h1>${cueHtml(q)}`;
      window.print();
    });
    $('#btnCueCsv').addEventListener('click', () => {
      const q = cueSheet(cueKind);
      const cell = (v) => `"${String(v).replace(/"/g, '""')}"`;
      const a = document.createElement('a');
      // 맨 앞의 표시(BOM)가 있어야 엑셀에서 한글이 깨지지 않음
      a.href = URL.createObjectURL(new Blob(['\ufeff' + [q.cols, ...q.rows].map((r) => r.map(cell).join(',')).join('\r\n')], { type: 'text/csv' }));
      a.download = `${(q.club ? `${project.name || '작품'} 큐시트` : `${project.name || '작품'} ${q.title}`).replace(/[\\/:*?"<>|]/g, '_')}.csv`;
      document.body.appendChild(a);
      a.click();
      setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
      toast('엑셀에서 열 수 있는 파일로 저장했습니다');
    });
    $('#btnCueCopy').addEventListener('click', async () => {
      const q = cueSheet(cueKind);
      const cell = (v) => (/[\t\n"]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
      try {
        const plain = [q.cols, ...q.rows].map((r) => r.map(cell).join('\t')).join('\n');
        if (window.ClipboardItem && navigator.clipboard.write) { // 한글이나 워드에 붙여넣으면 표로 들어감
          const box = 'border:1px solid #000;padding:4px;text-align:center;vertical-align:middle;font-size:10pt';
          const td = (tag, v) => `<${tag} style="${box}${tag === 'th' ? ';background:#bfbfbf;font-weight:normal' : ''}">${esc(v).replace(/\n/g, '<br>')}</${tag}>`;
          const rich = `<table style="border-collapse:collapse"><tr>${q.cols.map((c) => td('th', c)).join('')}</tr>${q.rows.map((r) => `<tr>${r.map((c) => td('td', c)).join('')}</tr>`).join('')}</table>`;
          await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([rich], { type: 'text/html' }), 'text/plain': new Blob([plain], { type: 'text/plain' }) })]);
        } else await navigator.clipboard.writeText(plain);
        $('#btnCueCopy').textContent = '복사했습니다';
      } catch (err) { $('#btnCueCopy').textContent = '복사하지 못했습니다'; }
      setTimeout(() => { $('#btnCueCopy').textContent = '표 복사'; }, 1800);
    });
  }

  /* ---------- 보는 방향과 자세 ---------- */
  let poseKey = '';
  function renderPose() {
    const fi = editIdx();
    const who = project.dancers.filter((d) => S.sel.has(d.id));
    const list = who.length ? who : project.dancers;
    const ps = fi < 0 ? [] : list.map((d) => posOf(fi, d.id));
    const same = (get) => (ps.length && ps.every((p) => get(p) === get(ps[0])) ? get(ps[0]) : null);
    const dir = same((p) => p.dir || 0), pose = same((p) => p.pose || 'stand');
    const label = !list.length ? '' : fi < 0 ? '이동 구간에서는 바꿀 수 없습니다'
      : `${fs()[fi].name} · ${who.length ? (who.length > 3 ? `${who.length}명` : who.map((d) => d.name).join(', ')) : '전원'}`;
    const key = JSON.stringify([label, dir, pose]);
    if (key === poseKey) return;
    poseKey = key;
    $('#poseBox').hidden = !list.length;
    $('#poseWho').textContent = label;
    for (const b of document.querySelectorAll('#poseBox button')) {
      b.disabled = fi < 0;
      const on = b.dataset.dir !== undefined ? Number(b.dataset.dir) === dir : b.dataset.pose !== undefined && b.dataset.pose === pose;
      b.classList.toggle('on', on);
    }
  }
  function changePose(fn) {
    const fi = editIdx();
    if (fi < 0) return;
    const pos = editPositions(fi);
    const who = project.dancers.filter((d) => S.sel.has(d.id));
    const list = who.length ? who : project.dancers;
    for (const d of list) pos[d.id] = { ...pos[d.id], ...fn(pos[d.id], list.map((x) => pos[x.id])) };
    commit();
  }
  function bindPose() {
    $('#poseBox').addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b || b.disabled) return;
      if (b.dataset.dir !== undefined) changePose(() => ({ dir: Number(b.dataset.dir) }));
      else if (b.dataset.pose) changePose(() => ({ pose: b.dataset.pose }));
      else if (b.dataset.turn) changePose((p) => ({ dir: normDir((p.dir || 0) + Number(b.dataset.turn)) }));
      else if (b.dataset.meet) {
        changePose((p, all) => {
          const cx = all.reduce((s, q) => s + q.x, 0) / all.length, cy = all.reduce((s, q) => s + q.y, 0) / all.length;
          return Math.hypot(cx - p.x, cy - p.y) < 0.05 ? {} : { dir: normDir((Math.atan2(cx - p.x, p.y - cy) * 180) / Math.PI) };
        });
      }
    });
  }
  function openSide(tab) {
    openTab(tab);
    if ($('#side').classList.contains('collapsed')) { $('#side').classList.remove('collapsed'); syncScrim(); drawAll(); }
  }

  function renderDancerList() {
    const ul = $('#dancerList');
    ul.innerHTML = '';
    for (const d of project.dancers) {
      const li = document.createElement('li');
      li.className = S.sel.has(d.id) ? 'sel' : '';
      li.innerHTML = `<input type="color" value="${esc(d.color)}" title="색 바꾸기"><input type="text" value="${esc(d.name)}" maxlength="12" aria-label="이름"><button class="del" title="삭제" aria-label="${esc(d.name)} 삭제">✕</button>`;
      const [color, name, del] = li.children;
      color.addEventListener('change', () => { d.color = color.value; commit(); });
      color.addEventListener('click', (e) => e.stopPropagation());
      name.addEventListener('change', () => { d.name = name.value.trim() || d.name; commit(); });
      name.addEventListener('click', (e) => e.stopPropagation());
      del.addEventListener('click', (e) => {
        e.stopPropagation();
        if (!confirm(`"${d.name}"을(를) 모든 대형에서 지울까요?`)) return;
        project.dancers = project.dancers.filter((o) => o.id !== d.id);
        for (const f of fs()) delete f.positions[d.id];
        S.sel.delete(d.id);
        commit();
      });
      li.addEventListener('click', (e) => {
        if (e.shiftKey || e.ctrlKey || e.metaKey) { if (S.sel.has(d.id)) S.sel.delete(d.id); else S.sel.add(d.id); }
        else { const only = S.sel.size === 1 && !S.selP.size && S.sel.has(d.id); clearSel(); if (!only) S.sel.add(d.id); }
        renderDancerList();
        renderPropList();
        drawAll();
      });
      ul.appendChild(li);
    }
  }
  function renderSwatches() {
    const box = $('#swatches');
    box.innerHTML = '';
    for (const c of PALETTE) {
      const b = document.createElement('button');
      b.className = 'swatch';
      b.style.background = c;
      b.title = c;
      b.addEventListener('click', () => { $('#newDancerColor').value = c; markSwatch(); });
      box.appendChild(b);
    }
    markSwatch();
  }
  function markSwatch() {
    const v = $('#newDancerColor').value.toLowerCase();
    for (const b of document.querySelectorAll('.swatch')) b.classList.toggle('on', b.title.toLowerCase() === v);
  }

  /* ---------- 소품 ---------- */
  function addProp() {
    const o = {
      id: uid(),
      name: $('#newPropName').value.trim() || `소품${project.props.length + 1}`,
      color: $('#newPropColor').value,
      shape: $('#newPropShape').value === 'circle' ? 'circle' : 'rect',
      w: clamp(Number($('#newPropW').value) || 1, 0.2, 10),
      h: clamp(Number($('#newPropH').value) || 0.6, 0.2, 10),
      z: $('#newPropShape').value === 'circle' ? 0.5 : 0.45,
      step: false,
    };
    placeProp(o);
    $('#newPropName').value = '';
  }
  function placeProp(o) {
    project.props.push(o);
    const st = project.stage;
    for (const f of fs()) {
      if (!f.propPos) f.propPos = {};
      f.propPos[o.id] = { x: 0, y: snapV(st.depth / 2 - Math.max(0.6, o.h / 2 + 0.2)), rot: 0 };
    }
    clearSel();
    S.selP.add(o.id);
    commit();
  }
  function renderPropList() {
    const ul = $('#propList');
    ul.innerHTML = '';
    if (!project.props.length) {
      ul.innerHTML = '<li class="hint" style="background:none;border:none;padding:0">아직 소품이 없습니다.</li>';
      return;
    }
    const fi = editIdx();
    for (const o of project.props) {
      const li = document.createElement('li');
      li.className = S.selP.has(o.id) ? 'sel' : '';
      const rot = fi >= 0 ? Math.round((((propPosOf(fi, o.id).rot || 0) % 360) + 360) % 360) : 0;
      li.innerHTML = `
        <div class="head">
          <input type="color" value="${esc(o.color)}" title="색">
          <input type="text" value="${esc(o.name)}" maxlength="12" aria-label="소품 이름">
          <button class="del-btn" title="삭제" aria-label="${esc(o.name)} 삭제">✕</button>
        </div>
        <div class="dims">
          <select title="모양"><option value="rect"${o.shape === 'rect' ? ' selected' : ''}>네모</option><option value="circle"${o.shape === 'circle' ? ' selected' : ''}>동그라미</option></select>
          <input type="number" step="0.1" min="0.2" max="10" value="${o.w}" title="가로(m)"> ×
          <input type="number" step="0.1" min="0.2" max="10" value="${o.h}" title="세로(m)"> m
        </div>
        <div class="dims" style="margin-top:6px">높이
          <input type="number" step="0.1" min="0.05" max="3" value="${o.z}" title="높이(m)"> m
          <label class="check"><input type="checkbox"${o.step ? ' checked' : ''}> 올라설 수 있음</label>
        </div>
        <div class="dims" style="margin-top:6px">회전
          <input type="number" step="15" value="${rot}" title="지금 대형에서의 회전(도)" ${fi < 0 ? 'disabled' : ''}>°
          <span>(지금 대형만)</span>
        </div>`;
      const [color, name, del] = li.querySelectorAll('.head > *');
      const [shape, wIn, hIn, zIn, stepIn, rotIn] = li.querySelectorAll('.dims select, .dims input');
      color.addEventListener('change', () => { o.color = color.value; commit(); });
      name.addEventListener('change', () => { o.name = name.value.trim() || o.name; commit(); });
      shape.addEventListener('change', () => { o.shape = shape.value; commit(); });
      wIn.addEventListener('change', () => { o.w = clamp(Number(wIn.value) || o.w, 0.2, 10); commit(); });
      hIn.addEventListener('change', () => { o.h = clamp(Number(hIn.value) || o.h, 0.2, 10); commit(); });
      zIn.addEventListener('change', () => { o.z = clamp(Number(zIn.value) || o.z, 0.05, 3); commit(); });
      stepIn.addEventListener('change', () => { o.step = stepIn.checked; commit(); });
      rotIn.addEventListener('change', () => {
        const i = editIdx();
        if (i < 0) return;
        const pp = editPropPositions(i);
        pp[o.id] = { ...pp[o.id], rot: ((Number(rotIn.value) || 0) % 360 + 360) % 360 };
        commit();
      });
      del.addEventListener('click', () => {
        if (!confirm(`소품 "${o.name}"을(를) 지울까요?`)) return;
        project.props = project.props.filter((x) => x.id !== o.id);
        for (const f of fs()) if (f.propPos) delete f.propPos[o.id];
        S.selP.delete(o.id);
        commit();
      });
      li.addEventListener('click', (e) => {
        if (e.target.closest('input, select, button')) return;
        if (e.shiftKey || e.ctrlKey || e.metaKey) { if (S.selP.has(o.id)) S.selP.delete(o.id); else S.selP.add(o.id); }
        else { const only = S.selP.size === 1 && !S.sel.size && S.selP.has(o.id); clearSel(); if (!only) S.selP.add(o.id); }
        renderPropList();
        renderDancerList();
        drawAll();
      });
      ul.appendChild(li);
    }
  }

  /* ---------- 코멘트 ---------- */
  function addComment() {
    const c = { id: uid(), time: round1(S.time), dur: 4, text: '' };
    project.comments.push(c);
    project.comments.sort((a, b) => a.time - b.time);
    S.selComment = c.id;
    commit();
    openTab('comments');
    const ta = document.querySelector(`#commentList li[data-id="${c.id}"] textarea`);
    if (ta) ta.focus();
  }
  function renderCommentList() {
    const ul = $('#commentList');
    ul.innerHTML = '';
    if (!project.comments.length) {
      ul.innerHTML = '<li class="hint" style="background:none;border:none;padding:0">아직 코멘트가 없습니다.</li>';
      return;
    }
    for (const c of project.comments) {
      const li = document.createElement('li');
      li.dataset.id = c.id;
      li.className = S.selComment === c.id ? 'sel' : '';
      li.innerHTML = `
        <div class="head">
          <button class="go" title="이 시간으로 가기">▶ ${fmtTime(c.time)}</button>
          <button class="del-btn" title="삭제" aria-label="코멘트 삭제">✕</button>
        </div>
        <textarea rows="2" maxlength="200" placeholder="예: 여기서 박수, 시선은 객석 왼쪽">${esc(c.text)}</textarea>
        <div class="meta">시작 <input type="number" step="0.1" min="0" value="${round1(c.time)}">초 · 표시 <input type="number" step="0.5" min="0.5" max="60" value="${c.dur}">초</div>`;
      const go = li.querySelector('.go');
      const del = li.querySelector('.del-btn');
      const ta = li.querySelector('textarea');
      const [tIn, dIn] = li.querySelectorAll('.meta input');
      go.addEventListener('click', () => { S.selComment = c.id; seek(c.time); renderCommentList(); });
      del.addEventListener('click', () => {
        project.comments = project.comments.filter((x) => x.id !== c.id);
        if (S.selComment === c.id) S.selComment = null;
        commit();
      });
      ta.addEventListener('change', () => { c.text = ta.value; commit(); });
      ta.addEventListener('input', () => { c.text = ta.value; overlayKey = ''; drawStage(); drawTimeline(); });
      tIn.addEventListener('change', () => {
        c.time = Math.max(0, round1(Number(tIn.value) || 0));
        project.comments.sort((a, b) => a.time - b.time);
        commit();
      });
      dIn.addEventListener('change', () => { c.dur = clamp(Number(dIn.value) || 4, 0.5, 60); commit(); });
      ul.appendChild(li);
    }
  }

  /* ---------- 대형 ---------- */
  /* ---------- 조명 탭 ---------- */
  const MOODS = [
    ['밝게', '#ffffff', 1], ['보통', '#ffffff', 0.5], ['따뜻하게', '#ffb066', 0.6], ['차갑게', '#5aa2ff', 0.55],
    ['붉게', '#ff3b4e', 0.55], ['보라', '#a855f7', 0.55], ['어둡게', '#8fa8d8', 0.15], ['암전', '#ffffff', 0],
    ['파랑·보라', '#3b82f6', 0.6, '#a855f7'], ['파랑·분홍', '#3b82f6', 0.6, '#ec4899'], ['빨강·파랑', '#ff3b4e', 0.6, '#3b82f6'], ['주황·보라', '#fb923c', 0.6, '#a855f7'],
  ];
  let lightUiFi = -2;
  const pct = (v) => `${Math.round(v * 100)}%`;
  function renderLights() {
    const fi = editIdx(), st = project.stage;
    lightUiFi = fi;
    $('#lOn').checked = !!st.lit;
    $('#lightFields').hidden = !st.lit;
    const out = outdoor();
    $('#pinFields').hidden = out;
    $('#noPin').hidden = !out;
    $('#noPin').textContent = '야외 무대에는 핀 조명이 없어서 전체 조명만 씁니다.' + (project.lights.length ? ' 만들어 둔 핀 조명은 지워지지 않았고, 실내나 기본 무대로 바꾸면 다시 나옵니다.' : '');
    const name = fi >= 0 ? fs()[fi].name : '';
    $('#lWhere').textContent = fi >= 0 ? `지금 고치는 대형: ${name}` : '이동 구간입니다. 타임라인에서 대형 블록을 눌러 고르세요.';
    $('#lightFields').querySelectorAll('.need-f').forEach((el) => { el.disabled = fi < 0; });
    renderFx();
    $('#lHow').value = fi >= 0 ? fs()[fi].lightIn || 'soft' : 'soft';
    $('#lHowBox').hidden = fi === 0;
    const ws = washOf(Math.max(0, fi));
    $('#lWashColor').value = ws.color;
    $('#lDuo').checked = !!ws.color2;
    $('#lWashColor2').value = ws.color2 || ws.color;
    document.querySelectorAll('#lDuoBox .two').forEach((el) => { el.hidden = !ws.color2; });
    $('#lWashLevel').value = Math.round(ws.level * 100);
    $('#lWashPct').textContent = pct(ws.level);
    document.querySelectorAll('#lMoods button').forEach((b, i) => b.classList.toggle('on', fi >= 0 && MOODS[i][1] === ws.color && (MOODS[i][3] || '') === (ws.color2 || '') && Math.abs(MOODS[i][2] - ws.level) < 0.005));
    const ul = $('#lightList');
    ul.innerHTML = '';
    if (!project.lights.length) {
      ul.innerHTML = '<li class="hint" style="background:none;border:none;padding:0">아직 핀 조명이 없습니다.</li>';
      return;
    }
    const off = fi < 0 ? 'disabled' : '';
    for (const o of project.lights) {
      const l = lightOf(Math.max(0, fi), o.id);
      const li = document.createElement('li');
      li.className = S.selL === o.id ? 'sel' : '';
      li.innerHTML = `
        <div class="head">
          <input type="color" value="${esc(l.color)}" title="색(지금 대형만)" ${off}>
          <input type="text" value="${esc(o.name)}" maxlength="12" aria-label="조명 이름">
          <button class="del-btn" title="삭제" aria-label="${esc(o.name)} 삭제">✕</button>
        </div>
        <div class="slide"><span>밝기</span><input type="range" min="0" max="100" value="${Math.round(l.level * 100)}" aria-label="밝기" ${off}><b>${pct(l.level)}</b></div>
        <div class="slide"><span>크기</span><input type="range" min="0.5" max="6" step="0.1" value="${l.r}" aria-label="반지름" ${off}><b>${(l.r * 2).toFixed(1)}m</b></div>
        <div class="slide"><span>자리</span><select title="지금 대형에서 비출 곳" ${off}><option value="">정한 자리에 고정</option>${project.dancers.map((d) => `<option value="${esc(d.id)}"${l.follow === d.id ? ' selected' : ''}>${esc(d.name)} 따라가기</option>`).join('')}</select></div>
        <div class="slide"><span>방향</span><select title="3D에서 빛이 오는 쪽">${Object.entries(LIGHT_FROM).map(([k, v]) => `<option value="${k}"${o.from === k ? ' selected' : ''}>${v}</option>`).join('')}</select></div>`;
      const [color, nm, del] = li.querySelectorAll('.head > *');
      const [lv, sz] = li.querySelectorAll('input[type=range]');
      const [lvT, szT] = li.querySelectorAll('.slide b');
      const [fol, from] = li.querySelectorAll('select');
      const cur = () => editLights(lightUiFi).lights[o.id];
      color.addEventListener('input', () => { cur().color = color.value; drawStage(); });
      color.addEventListener('change', () => { cur().color = color.value; commit(); });
      lv.addEventListener('input', () => { cur().level = lv.value / 100; lvT.textContent = pct(lv.value / 100); drawStage(); });
      sz.addEventListener('input', () => { cur().r = Number(sz.value); szT.textContent = `${(sz.value * 2).toFixed(1)}m`; drawStage(); });
      lv.addEventListener('change', () => commit());
      sz.addEventListener('change', () => commit());
      fol.addEventListener('change', () => {
        const c = cur();
        if (!fol.value && c.follow) { const p = posOf(lightUiFi, c.follow); c.x = p.x; c.y = p.y; } // 비추던 자리에 그대로 둠
        c.follow = fol.value;
        commit();
      });
      from.addEventListener('change', () => { o.from = from.value; commit(); });
      nm.addEventListener('change', () => { o.name = nm.value.trim() || o.name; commit(); });
      del.addEventListener('click', () => {
        project.lights = project.lights.filter((x) => x.id !== o.id);
        for (const f of fs()) if (f.lights) delete f.lights[o.id];
        if (S.selL === o.id) S.selL = null;
        commit();
        toast('핀 조명을 지웠습니다 (되돌리기로 살릴 수 있습니다)');
      });
      li.addEventListener('click', (e) => {
        if (e.target.closest('input, select, button')) return;
        S.selL = S.selL === o.id ? null : o.id;
        renderLights();
        drawAll();
      });
      ul.appendChild(li);
    }
  }
  /** 핀 조명 추가. 댄서를 골라 두었으면 한 사람에 하나씩 따라가게 함 */
  function addLights() {
    const fi = editIdx();
    if (fi < 0 || outdoor()) return;
    const who = project.dancers.filter((d) => S.sel.has(d.id));
    const make = (d) => {
      const o = { id: uid(), name: d ? `${d.name} 핀`.slice(0, 12) : `핀 조명${project.lights.length + 1}`, from: 'top' };
      project.lights.push(o);
      // 다른 대형에서는 꺼 둠: 이 대형에서만 켜짐
      fs().forEach((f, i) => { (f.lights = f.lights || {})[o.id] = { ...LIGHT0, level: i === fi ? LIGHT0.level : 0, follow: d ? d.id : '' }; });
      S.selL = o.id;
    };
    if (who.length) who.forEach(make); else make(null);
    commit();
    toast(who.length ? `${who.length}명에게 따라가는 핀 조명을 달았습니다` : '핀 조명을 넣었습니다. 무대에서 마름모를 끌어 옮기세요');
  }
  const scrollToItem = (list, id) => {
    const li = document.querySelector(`${list} li[data-id="${id}"]`);
    if (li) li.scrollIntoView({ block: 'nearest' });
  };
  function renderFx() {
    const ul = $('#fxList');
    ul.innerHTML = '';
    for (const c of project.fx) {
      const li = document.createElement('li');
      li.dataset.id = c.id;
      li.innerHTML = `<div class="head"><button class="go" title="이 시간으로 가기">▶ ${fmtTime(c.time)}</button><b>${FX[c.type].name}</b><button class="del-btn" title="삭제" aria-label="${FX[c.type].name} 삭제">✕</button></div>
        <div class="meta">시작 <input type="number" step="0.1" min="0" value="${round1(c.time)}">초 · 길이 <input type="number" step="0.1" min="0.1" max="60" value="${c.dur}">초</div>`;
      const [tIn, dIn] = li.querySelectorAll('input');
      li.querySelector('.go').addEventListener('click', () => seek(c.time));
      li.querySelector('.del-btn').addEventListener('click', () => { project.fx = project.fx.filter((x) => x.id !== c.id); commit(); });
      tIn.addEventListener('change', () => { c.time = Math.max(0, round1(Number(tIn.value) || 0)); project.fx.sort((a, b) => a.time - b.time); commit(); });
      dIn.addEventListener('change', () => { c.dur = clamp(Number(dIn.value) || FX[c.type].dur, 0.1, 60); commit(); });
      ul.appendChild(li);
    }
  }
  function bindLights() {
    $('#lHow').addEventListener('change', (e) => { const i = editIdx(); if (i >= 0) { fs()[i].lightIn = e.target.value; commit(); } });
    $('#fxAdd').addEventListener('click', (e) => {
      const type = e.target.dataset.fx;
      if (!type) return;
      const c = { id: uid(), type, time: round1(S.time), dur: FX[type].dur };
      project.fx.push(c);
      project.fx.sort((a, b) => a.time - b.time);
      commit();
      scrollToItem('#fxList', c.id);
      toast(`${fmtTime(c.time)}에 ${FX[type].name} 효과를 넣었습니다`);
    });
    const box = $('#lMoods');
    for (const [name, color, level, color2] of MOODS) {
      const b = document.createElement('button');
      b.className = 'btn need-f';
      b.innerHTML = `<i style="background:${color2 ? `linear-gradient(90deg, ${color} 50%, ${color2} 50%)` : color};opacity:${0.15 + 0.85 * level}"></i>${name}`;
      b.addEventListener('click', () => { editLights(lightUiFi).wash = { color, level, ...(color2 ? { color2 } : {}) }; commit(); });
      box.appendChild(b);
    }
    const wash = () => editLights(lightUiFi).wash;
    const c = $('#lWashColor'), v = $('#lWashLevel');
    c.addEventListener('input', () => { wash().color = c.value; drawStage(); });
    c.addEventListener('change', () => { wash().color = c.value; commit(); });
    const c2 = $('#lWashColor2');
    c2.addEventListener('input', () => { wash().color2 = c2.value; drawStage(); });
    c2.addEventListener('change', () => { wash().color2 = c2.value; commit(); });
    $('#lDuo').addEventListener('change', (e) => {
      const ws = wash();
      if (e.target.checked) ws.color2 = colorName(ws.color) === '분홍' ? '#3b82f6' : '#ec4899'; else delete ws.color2;
      commit();
    });
    $('#btnDuoSwap').addEventListener('click', () => { const ws = wash(); [ws.color, ws.color2] = [ws.color2 || ws.color, ws.color]; commit(); });
    v.addEventListener('input', () => { wash().level = v.value / 100; $('#lWashPct').textContent = pct(v.value / 100); drawStage(); });
    v.addEventListener('change', () => commit());
    $('#lOn').addEventListener('change', (e) => { project.stage.lit = e.target.checked; commit(); });
    $('#btnAddLight').addEventListener('click', addLights);
    $('#btnLightAll').addEventListener('click', () => {
      const f = editLights(lightUiFi);
      for (const g of fs()) if (g !== f) { g.wash = { ...f.wash }; g.lights = JSON.parse(JSON.stringify(f.lights)); }
      commit();
      toast('모든 대형을 이 조명으로 맞췄습니다');
    });
  }

  function selFormation() {
    const i = idxOf(S.selF);
    return i >= 0 ? i : -1;
  }
  function addFormationAfter(baseI, copyName) {
    const list = fs();
    const base = list[baseI];
    const gap = 2, dur = 4;
    const nf = {
      id: uid(),
      name: copyName ? `${base.name} 복사` : `대형 ${list.length + 1}`,
      start: round3(fEnd(base) + gap),
      dur: copyName ? base.dur : dur,
      note: '',
      positions: Object.fromEntries(project.dancers.map((d) => [d.id, { ...posOf(baseI, d.id) }])),
      propPos: Object.fromEntries(project.props.map((o) => [o.id, { ...propPosOf(baseI, o.id) }])),
      screen: base.screen || '',
      wash: { ...washOf(baseI) },
      lights: Object.fromEntries(project.lights.map((o) => [o.id, { ...lightOf(baseI, o.id) }])),
    };
    const next = list[baseI + 1];
    if (next) {
      const need = fEnd(nf) + gap - next.start;
      if (need > 0) for (let j = baseI + 1; j < list.length; j++) list[j].start = round3(list[j].start + need);
    }
    list.splice(baseI + 1, 0, nf);
    S.selF = nf.id;
    S.time = nf.start + 0.001;
    commit();
    followPlayhead(true);
    drawAll();
  }
  function renderFormationList() {
    const ol = $('#formationList');
    ol.innerHTML = '';
    fs().forEach((f) => {
      const li = document.createElement('li');
      li.className = f.id === S.selF ? 'sel' : '';
      li.innerHTML = `<span>${esc(f.name)}</span><span class="t">${fmtTime(f.start)}</span>`;
      li.addEventListener('click', () => { S.selF = f.id; seek(f.start + 0.001); renderFormationList(); renderInspector(); });
      ol.appendChild(li);
    });
  }
  function renderInspector() {
    const i = selFormation();
    $('#formationEmpty').style.display = i < 0 ? '' : 'none';
    $('#formationForm').style.display = i < 0 ? 'none' : '';
    if (i < 0) return;
    const f = fs()[i];
    const set = (id, v) => { const el = $(id); if (document.activeElement !== el) el.value = v; };
    set('#fName', f.name);
    set('#fStart', round1(f.start));
    set('#fDur', round1(f.dur));
    set('#fTrans', i > 0 ? round1(f.start - fEnd(fs()[i - 1])) : round1(f.start));
    set('#fNote', f.note || '');
    $('#btnDelFormation').disabled = fs().length <= 1;
    renderScreens();
  }
  function bindInspector() {
    const cur = () => fs()[selFormation()];
    $('#fName').addEventListener('change', (e) => { const f = cur(); if (f) { f.name = e.target.value.trim() || f.name; commit(); } });
    $('#fNote').addEventListener('change', (e) => { const f = cur(); if (f) { f.note = e.target.value; commit(); } });
    $('#fStart').addEventListener('change', (e) => {
      const i = selFormation(); if (i < 0) return;
      const f = fs()[i];
      const prevEnd = i > 0 ? fEnd(fs()[i - 1]) : 0;
      f.start = round3(Math.max(prevEnd, Number(e.target.value) || 0));
      ripple(); S.time = f.start + 0.001; commit();
    });
    $('#fDur').addEventListener('change', (e) => {
      const f = cur(); if (!f) return;
      f.dur = round1(Math.max(0.2, Number(e.target.value) || 0.2));
      ripple(); commit();
    });
    $('#fTrans').addEventListener('change', (e) => {
      const i = selFormation(); if (i < 0) return;
      const f = fs()[i];
      const v = Math.max(0, Number(e.target.value) || 0);
      const prevEnd = i > 0 ? fEnd(fs()[i - 1]) : 0;
      const delta = prevEnd + v - f.start;
      for (let j = i; j < fs().length; j++) fs()[j].start = round3(fs()[j].start + delta);
      S.time = f.start + 0.001;
      commit();
    });
    $('#btnAddFormation').addEventListener('click', () => {
      const i = selFormation();
      addFormationAfter(i >= 0 ? i : fs().length - 1, false);
    });
    $('#btnDupFormation').addEventListener('click', () => {
      const i = selFormation();
      if (i >= 0) addFormationAfter(i, true);
    });
    $('#btnDelFormation').addEventListener('click', () => {
      const i = selFormation();
      if (i < 0 || fs().length <= 1) return;
      if (!confirm(`"${fs()[i].name}"을(를) 지울까요?`)) return;
      fs().splice(i, 1);
      const n = fs()[Math.min(i, fs().length - 1)];
      S.selF = n.id;
      S.time = n.start + 0.001;
      commit();
    });
  }

  /* ---------- 무대 설정 ---------- */
  function renderStageForm() {
    const st = project.stage;
    const set = (id, v) => { const el = $(id); if (document.activeElement !== el) el.value = v; };
    set('#sWidth', st.width);
    set('#sDepth', st.depth);
    set('#sSide', st.side);
    set('#sShape', st.shape);
    set('#sExtW', st.extW);
    set('#sExtL', st.extL);
    set('#sCut', st.cut);
    set('#sHigh', st.high);
    $('#tFields').hidden = st.shape !== 't';
    set('#sGrid', st.grid);
    set('#sDotSize', st.dot);
    $('#sTruss').checked = !!st.truss;
    $('#sWedge').checked = !!st.wedge;
    $('#wedgeRow').hidden = !WEDGE_SPOTS[st.rig]; // 자리를 아는 무대에서만
    $('#sSnap').checked = !!st.snap;
    $('#sNames').checked = !!st.names;
  }
  function bindStageForm() {
    const num = (id, key, lo, hi) => $(id).addEventListener('change', (e) => {
      const v = Number(e.target.value);
      if (!Number.isFinite(v)) { renderStageForm(); return; }
      project.stage[key] = clamp(v, lo, hi);
      shapeChanged();
    });
    const shapeChanged = (msg) => {
      const n = project.stage.shape === 't' || msg ? pullInside() : 0;
      commit();
      renderStageForm();
      drawAll();
      const moved = n ? `무대 밖에 있던 자리 ${n}곳을 안으로 옮겼습니다(되돌리기 가능)` : '';
      if (msg || moved) toast([msg, moved].filter(Boolean).join(' · '));
    };
    $('#sShape').addEventListener('change', (e) => {
      project.stage.shape = e.target.value === 't' ? 't' : 'rect';
      shapeChanged(project.stage.shape === 't' ? 'T자형 무대로 바꿨습니다' : '사각형 무대로 바꿨습니다');
    });
    $('#btnSchoolT').addEventListener('click', () => {
      Object.assign(project.stage, SCHOOL_T);
      shapeChanged('학교 야외 무대 크기로 맞췄습니다');
    });
    $('#btnFestival').addEventListener('click', () => {
      Object.assign(project.stage, FESTIVAL);
      shapeChanged('동아리 축제 무대로 맞췄습니다');
    });
    $('#btnHall').addEventListener('click', () => {
      Object.assign(project.stage, HALL);
      shapeChanged('실내 강당 무대로 맞췄습니다');
    });
    $('#btnBaseStage').addEventListener('click', () => {
      // 모양·크기·철골만 처음 값으로. 격자나 이름 표시 같은 보기 설정은 그대로 둠
      const base = defaultProject().stage;
      for (const k of ['shape', 'width', 'depth', 'side', 'extW', 'extL', 'cut', 'high', 'truss', 'rig']) project.stage[k] = base[k];
      shapeChanged('기본 무대로 되돌렸습니다');
    });
    num('#sExtW', 'extW', 1, 40);
    num('#sExtL', 'extL', 0, 30);
    num('#sCut', 'cut', 0, 10);
    num('#sHigh', 'high', 0, 5);
    num('#sWidth', 'width', 2, 40);
    num('#sDepth', 'depth', 2, 40);
    num('#sSide', 'side', 0, 10);
    num('#sGrid', 'grid', 0.25, 5);
    $('#sDotSize').addEventListener('input', (e) => { project.stage.dot = Number(e.target.value); drawStage(); });
    $('#sDotSize').addEventListener('change', () => commit());
    $('#sTruss').addEventListener('change', (e) => { project.stage.truss = e.target.checked; commit(); });
    $('#sWedge').addEventListener('change', (e) => { project.stage.wedge = e.target.checked; commit(); });
    $('#sSnap').addEventListener('change', (e) => { project.stage.snap = e.target.checked; commit(); });
    $('#sNames').addEventListener('change', (e) => { project.stage.names = e.target.checked; commit(); });
  }

  /* ---------- 음악 ---------- */
  function idb() {
    return new Promise((res, rej) => {
      const r = indexedDB.open('stage-blocking', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('kv');
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
  }
  async function idbDo(mode, fn) {
    const db = await idb();
    return new Promise((res, rej) => {
      const tx = db.transaction('kv', mode);
      const req = fn(tx.objectStore('kv'));
      tx.oncomplete = () => { res(req && req.result); db.close(); };
      tx.onerror = () => { rej(tx.error); db.close(); };
    });
  }
  const idbGet = (k) => idbDo('readonly', (s) => s.get(k));
  const idbPut = (k, v) => idbDo('readwrite', (s) => s.put(v, k));
  const idbDel = (k) => idbDo('readwrite', (s) => s.delete(k));

  /* ---------- 스크린 사진 넣기 ---------- */
  const PIC_MAX = 1280;
  /** 사진 파일을 읽어 pics 에 넣음. shrink 면 줄여서 다시 저장할 blob 을 만듦 */
  async function readPic(id, blob, shrink) {
    const url = URL.createObjectURL(blob);
    try {
      const im = new Image();
      await new Promise((res, rej) => { im.onload = res; im.onerror = () => rej(new Error('그림을 읽지 못함')); im.src = url; });
      if (!im.naturalWidth) throw new Error('크기가 없는 그림');
      const s = Math.min(1, PIC_MAX / Math.max(im.naturalWidth, im.naturalHeight));
      const cv = document.createElement('canvas');
      cv.width = Math.max(1, Math.round(im.naturalWidth * s));
      cv.height = Math.max(1, Math.round(im.naturalHeight * s));
      const c = cv.getContext('2d');
      c.fillStyle = '#05070a';
      c.fillRect(0, 0, cv.width, cv.height);
      c.drawImage(im, 0, 0, cv.width, cv.height);
      const small = document.createElement('canvas');
      small.width = 160; small.height = 90;
      const k = Math.max(160 / cv.width, 90 / cv.height);
      small.getContext('2d').drawImage(cv, 80 - (cv.width * k) / 2, 45 - (cv.height * k) / 2, cv.width * k, cv.height * k);
      const out = shrink ? await new Promise((res) => cv.toBlob(res, 'image/jpeg', 0.86)) : blob;
      pics.set(id, { id, cv, blob: out || blob, thumb: small.toDataURL('image/jpeg', 0.7) });
      flatKey = '';
      return out || blob;
    } finally { URL.revokeObjectURL(url); }
  }
  async function keepPic(id, blob) {
    try { await idbPut('img:' + id, blob); return true; } catch (e) { console.warn(e); return false; }
  }
  async function addPics(files) {
    const f = fs()[selFormation()];
    let first = '', bad = 0, kept = true;
    for (const file of files) {
      const id = uid();
      try {
        const blob = await readPic(id, file, true);
        kept = (await keepPic(id, blob)) && kept;
        project.images.push({ id, name: String(file.name || '사진').slice(0, 60) });
        first = first || id;
      } catch (e) { console.warn(e); bad++; }
    }
    if (!first) { toast('이 사진은 읽을 수 없습니다. JPG나 PNG로 바꿔서 넣어 주세요'); return; }
    if (f && fs().includes(f)) f.screen = first;
    commit();
    if (!kept) toast('사진을 넣었지만 저장 공간이 모자라 새로고침하면 사라집니다');
    else if (bad) toast(`${bad}장은 읽지 못했습니다`);
    else toast(S.view3d ? '스크린에 띄웠습니다' : '스크린에 띄웠습니다. 3D를 누르면 보입니다');
  }
  /** 저장해 둔 사진을 불러오고, 이제 안 쓰는 사진은 지움 */
  async function loadPics(clean) {
    for (const m of project.images) {
      if (pics.has(m.id)) continue;
      try {
        const blob = await idbGet('img:' + m.id);
        if (blob) await readPic(m.id, blob, false);
      } catch (e) { console.warn(e); }
    }
    if (clean) {
      try {
        const keys = await idbDo('readonly', (s) => s.getAllKeys());
        for (const k of keys) if (String(k).startsWith('img:') && !project.images.some((m) => 'img:' + m.id === k)) await idbDel(k);
      } catch (e) { /* 무시 */ }
    }
    renderScreens();
    drawAll();
  }
  let scrKey = '';
  function renderScreens() {
    const f = fs()[selFormation()];
    const cur = (f && f.screen) || '';
    const key = JSON.stringify([f && f.id, cur, project.images, project.images.map((m) => pics.has(m.id)), project.stage.scrFill]);
    if (key === scrKey) return;
    scrKey = key;
    const box = $('#scrGrid');
    box.innerHTML = '';
    const tile = (id, label, pic) => {
      const d = document.createElement('div');
      d.className = 'scr-tile' + (id === cur ? ' on' : '');
      const b = document.createElement('button');
      b.className = 'pick';
      b.title = label;
      b.setAttribute('aria-pressed', id === cur);
      if (pic) { b.style.backgroundImage = `url(${pic.thumb})`; b.setAttribute('aria-label', label); } else b.textContent = id ? '사진 없음' : label;
      b.addEventListener('click', () => { if (!f) return; f.screen = id; commit(); });
      d.appendChild(b);
      if (id) {
        const x = document.createElement('button');
        x.className = 'x';
        x.textContent = '✕';
        x.setAttribute('aria-label', `${label} 지우기`);
        x.addEventListener('click', () => {
          project.images = project.images.filter((m) => m.id !== id);
          for (const g of fs()) if (g.screen === id) g.screen = '';
          commit();
          toast('사진을 지웠습니다 (되돌리기로 살릴 수 있습니다)');
        });
        d.appendChild(x);
      }
      box.appendChild(d);
    };
    if (project.images.length) tile('', '안 띄움', null);
    for (const m of project.images) tile(m.id, m.name, pics.get(m.id));
    $('#scrMore').hidden = !project.images.length;
    $('#sScrFill').checked = !!project.stage.scrFill;
  }
  function bindScreens() {
    $('#btnAddPic').addEventListener('click', () => $('#filePic').click());
    $('#filePic').addEventListener('change', (e) => { const files = [...e.target.files]; e.target.value = ''; if (files.length) addPics(files); });
    $('#sScrFill').addEventListener('change', (e) => { project.stage.scrFill = e.target.checked; commit(); });
    $('#btnScrAll').addEventListener('click', () => {
      const f = fs()[selFormation()];
      if (!f) return;
      for (const g of fs()) g.screen = f.screen || '';
      commit();
      toast(f.screen ? '모든 대형에 이 사진을 띄웁니다' : '모든 대형에서 사진을 뺐습니다');
    });
  }

  async function loadMusic(blob, name, persist) {
    const btn = $('#btnMusic');
    btn.textContent = '♪ 읽는 중…';
    let decoded = null;
    try {
      decoded = await decodeBlob(blob);
    } catch (e) {
      console.warn('decodeAudioData 실패, 재생만 시도', e);
    }
    if (!decoded) {
      // 파형은 못 그려도 재생은 되게: audio 요소로 길이만 읽음
      const dur = await mediaDuration(blob);
      if (!dur) {
        toast('이 음악 파일은 읽을 수 없습니다');
        updateMusicBtn();
        return;
      }
      const rate = 100;
      const peaks = new Float32Array(Math.ceil(dur * rate)).fill(0.5);
      finishMusic(blob, name, dur, peaks, rate, persist);
      if (persist) toast(`음악을 넣었습니다 (${fmtTime(dur)}) · 파형은 표시하지 못했습니다`);
      return;
    }
    const rate = 100;
    const n = Math.ceil(decoded.duration * rate);
    const peaks = new Float32Array(n);
    const chans = [];
    for (let c = 0; c < Math.min(2, decoded.numberOfChannels); c++) chans.push(decoded.getChannelData(c));
    const per = decoded.sampleRate / rate;
    let max = 0;
    for (let i = 0; i < n; i++) {
      const a = Math.floor(i * per), b = Math.min(chans[0].length, Math.floor((i + 1) * per));
      let v = 0;
      for (let j = a; j < b; j += 4) for (const ch of chans) { const s = Math.abs(ch[j]); if (s > v) v = s; }
      peaks[i] = v;
      if (v > max) max = v;
    }
    if (max > 0) for (let i = 0; i < n; i++) peaks[i] /= max;
    await finishMusic(blob, name, decoded.duration, peaks, rate, persist);
    if (persist) toast(`음악을 넣었습니다 (${fmtTime(decoded.duration)})`);
  }
  async function finishMusic(blob, name, duration, peaks, rate, persist) {
    if (S.music && S.music.url) URL.revokeObjectURL(S.music.url);
    const url = URL.createObjectURL(blob);
    audio.src = url;
    S.music = { name, blob, url, duration, peaks, rate };
    updateMusicBtn();
    drawAll();
    if (persist) {
      // 아이폰·아이패드는 File 을 그대로 저장하면 실패할 때가 있어 일반 Blob 으로 바꿔 저장
      try {
        const plain = new Blob([await blob.arrayBuffer()], { type: blob.type || guessAudioType(name) });
        await idbPut('music', { blob: plain, name });
      } catch (e) { toast('음악을 브라우저에 저장하지 못했습니다(다음에 다시 넣어야 합니다)'); }
    }
  }
  function guessAudioType(name) {
    const ext = (/\.([a-z0-9]+)$/i.exec(name || '') || [])[1] || '';
    return { mp3: 'audio/mpeg', m4a: 'audio/mp4', mp4: 'audio/mp4', aac: 'audio/aac', wav: 'audio/wav', ogg: 'audio/ogg', oga: 'audio/ogg', flac: 'audio/flac' }[ext.toLowerCase()] || '';
  }
  /** Safari 옛 방식(콜백)까지 지원하는 디코딩 */
  async function decodeBlob(blob) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    const ac = new Ctx();
    const buf = await blob.arrayBuffer();
    try {
      return await new Promise((res, rej) => {
        const p = ac.decodeAudioData(buf, res, rej);
        if (p && p.then) p.then(res, rej);
      });
    } finally { if (ac.close) ac.close().catch(() => {}); }
  }
  function mediaDuration(blob) {
    return new Promise((res) => {
      const a = new Audio();
      const url = URL.createObjectURL(blob);
      const done = (v) => { URL.revokeObjectURL(url); res(v); };
      a.preload = 'metadata';
      a.onloadedmetadata = () => done(isFinite(a.duration) && a.duration > 0 ? a.duration : 0);
      a.onerror = () => done(0);
      setTimeout(() => done(0), 8000);
      a.src = url;
    });
  }
  function updateMusicBtn() {
    const btn = $('#btnMusic');
    const off = $('#btnMusicOff');
    if (S.music) {
      const n = S.music.name.replace(/\.[^.]+$/, '');
      btn.textContent = `♪ ${n.length > 14 ? n.slice(0, 13) + '…' : n}`;
      btn.title = `${S.music.name} — 눌러서 다른 음악으로 바꾸기`;
      btn.classList.add('loaded');
      off.hidden = false;
    } else {
      btn.textContent = '♪ 음악';
      btn.title = '음악 불러오기';
      btn.classList.remove('loaded');
      off.hidden = true;
    }
  }
  async function removeMusic() {
    pause();
    if (S.music && S.music.url) URL.revokeObjectURL(S.music.url);
    audio.removeAttribute('src');
    S.music = null;
    try { await idbDel('music'); } catch (e) { /* 무시 */ }
    updateMusicBtn();
    seek(Math.min(S.time, tlEnd()), true);
  }

  /* ---------- 영상으로 저장 ---------- */
  const VIDEO_SIZES = {
    land720: [1280, 720],
    land1080: [1920, 1080],
    portrait: [1080, 1920],
    square: [1080, 1080],
  };
  function pickMime() {
    const cands = [
      'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
      'video/mp4',
      'video/webm;codecs=vp9,opus',
      'video/webm;codecs=vp8,opus',
      'video/webm',
    ];
    return cands.find((m) => window.MediaRecorder && MediaRecorder.isTypeSupported(m)) || '';
  }

  /** 영상 한 장면: 위 제목줄 · 무대 · 코멘트 · 아래 진행 막대 */
  function composeFrame(vctx, VW, VH, t, stageCv2, sc2, s, opt) {
    const end = opt.end;
    const u = Math.min(VW, VH) / 100; // 기준 단위
    const headH = Math.round(u * 9);
    const barH = Math.round(u * 10);
    const areaH = VH - headH - barH;
    vctx.setTransform(1, 0, 0, 1, 0, 0);
    vctx.fillStyle = '#111418';
    vctx.fillRect(0, 0, VW, VH);

    // 무대
    if (stageCv2.width !== VW || stageCv2.height !== areaH) { stageCv2.width = VW; stageCv2.height = areaH; }
    const fr = drawStage({ ctx: sc2, w: VW / s, h: areaH / s, t, scale: s, paths: opt.paths, ghost: opt.ghost, view3d: opt.view3d, cam: opt.cam });
    vctx.drawImage(stageCv2, 0, headH);

    // 제목줄
    const list = fs();
    vctx.textBaseline = 'middle';
    vctx.font = `700 ${Math.round(u * 3.6)}px system-ui, sans-serif`;
    vctx.fillStyle = '#e7ebf0';
    vctx.textAlign = 'left';
    vctx.fillText(project.name, u * 3, headH / 2);
    let label = '';
    if (fr.mode === 't') label = `${list[fr.from].name} → ${list[fr.to].name}`;
    else if (fr.mode === 'f') label = list[fr.i].name;
    vctx.textAlign = 'right';
    vctx.font = `600 ${Math.round(u * 3.2)}px system-ui, sans-serif`;
    vctx.fillStyle = fr.mode === 't' ? '#8b95a3' : '#2dd4bf';
    vctx.fillText(label, VW - u * 3 - u * 16, headH / 2);
    vctx.fillStyle = '#f59e0b';
    vctx.font = `600 ${Math.round(u * 3)}px ui-monospace, monospace`;
    vctx.fillText(fmtTime(t), VW - u * 3, headH / 2);

    // 코멘트
    const active = project.comments.filter((c) => t >= c.time - 1e-6 && t <= c.time + c.dur && c.text.trim());
    const notes = active.map((c) => c.text.trim());
    const lineFrom = notes.length;
    if (opt.lines) notes.push(...linesAt(t).map(lineLabel));
    const lineTo = notes.length;
    if (opt.notes && fr.mode === 'f' && (list[fr.i].note || '').trim()) notes.push(list[fr.i].note.trim());
    vctx.font = `600 ${Math.round(u * 3)}px system-ui, sans-serif`;
    vctx.textAlign = 'center';
    let cy = headH + areaH - u * 5;
    for (let i = notes.length - 1; i >= 0; i--) {
      const text = notes[i].replace(/\s*\n\s*/g, ' ');
      const tw = Math.min(VW * 0.86, vctx.measureText(text).width + u * 5);
      const bh = u * 5.4;
      roundRect(vctx, VW / 2 - tw / 2, cy - bh / 2, tw, bh, bh / 2);
      const isLine = i >= lineFrom && i < lineTo;
      vctx.fillStyle = isLine ? 'rgba(253, 224, 71, .95)' : i < lineFrom ? 'rgba(167, 139, 250, .95)' : 'rgba(32, 37, 45, .95)';
      vctx.fill();
      vctx.fillStyle = isLine ? '#1c1917' : i < lineFrom ? '#160b2e' : '#e7ebf0';
      vctx.fillText(text, VW / 2, cy, VW * 0.84);
      cy -= bh + u * 1.2;
    }

    // 진행 막대(대형 블록 + 재생 위치)
    const bx = u * 3, bw = VW - u * 6;
    const by = VH - barH + u * 2.5, bh2 = barH - u * 5;
    const X = (tt2) => bx + (clamp(tt2, 0, end) / end) * bw;
    vctx.fillStyle = '#1a1f26';
    roundRect(vctx, bx, by, bw, bh2, u);
    vctx.fill();
    vctx.font = `${Math.round(u * 2.2)}px system-ui, sans-serif`;
    for (const f of list) {
      const x0 = X(f.start), x1 = X(fEnd(f));
      const on = fr.mode === 'f' && list[fr.i] === f;
      roundRect(vctx, x0, by, Math.max(2, x1 - x0), bh2, u * 0.8);
      vctx.fillStyle = on ? 'rgba(45, 212, 191, .85)' : 'rgba(45, 212, 191, .38)';
      vctx.fill();
      if (x1 - x0 > u * 8) {
        vctx.fillStyle = on ? '#03201c' : '#d5f5f0';
        vctx.fillText(f.name, (x0 + x1) / 2, by + bh2 / 2, x1 - x0 - u);
      }
    }
    const px = X(t);
    vctx.fillStyle = '#f59e0b';
    vctx.fillRect(px - u * 0.25, by - u * 1.2, u * 0.5, bh2 + u * 2.4);
  }

  const VS = { rec: null, cancel: false };
  async function exportVideo() {
    const dlg = $('#videoDialog');
    const size = VIDEO_SIZES[$('#vSize').value] || VIDEO_SIZES.land720;
    const withMusic = $('#vMusic').checked && !!S.music;
    const opt = {
      paths: $('#vPaths').checked, notes: $('#vNotes').checked, lines: $('#vLines').checked, end: tlEnd(),
      ghost: $('#vGhost').checked ? S.ghost : 'off', view3d: $('#vView3d').checked, cam: { ...S.cam },
    };
    const mime = pickMime();
    if (!window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream) {
      toast('이 브라우저는 영상 저장을 지원하지 않습니다(Chrome·Edge를 쓰세요)');
      return;
    }
    pause();
    const [VW, VH] = size;
    const vc = document.createElement('canvas');
    vc.width = VW; vc.height = VH;
    const vctx = vc.getContext('2d');
    const sc = document.createElement('canvas');
    const sctx2 = sc.getContext('2d');
    const s = Math.max(1, Math.min(VW, VH) / 560);
    composeFrame(vctx, VW, VH, 0, sc, sctx2, s, opt);

    const stream = vc.captureStream(30);
    let ac = null, src = null;
    if (withMusic) {
      try {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        ac = new Ctx();
        const buf = await ac.decodeAudioData(await S.music.blob.arrayBuffer());
        const dest = ac.createMediaStreamDestination();
        src = ac.createBufferSource();
        src.buffer = buf;
        src.connect(dest);
        const mon = ac.createGain();
        mon.gain.value = $('#vMonitor').checked ? 1 : 0;
        src.connect(mon).connect(ac.destination);
        for (const tr of dest.stream.getAudioTracks()) stream.addTrack(tr);
      } catch (e) {
        console.warn(e);
        toast('음악을 준비하지 못해 소리 없이 녹화합니다');
        if (ac) ac.close();
        ac = null;
      }
    }

    const chunks = [];
    let rec;
    try {
      rec = new MediaRecorder(stream, mime ? { mimeType: mime, videoBitsPerSecond: VW >= 1900 || VH >= 1900 ? 8e6 : 5e6 } : undefined);
    } catch (e) {
      rec = new MediaRecorder(stream);
    }
    VS.rec = rec;
    VS.cancel = false;
    rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
    const done = new Promise((res) => { rec.onstop = res; });

    $('#videoSetup').hidden = true;
    $('#videoProgress').hidden = false;
    $('#btnVideoStop').textContent = '여기까지 저장';
    rec.start(1000);

    let t0 = 0;
    const p0 = performance.now() + 150;
    if (ac) { await ac.resume(); t0 = ac.currentTime + 0.15; src.start(t0); }
    const now = () => (ac ? Math.max(0, ac.currentTime - t0) : Math.max(0, (performance.now() - p0) / 1000));

    await new Promise((resolve) => {
      const step = () => {
        const t = Math.min(now(), opt.end);
        composeFrame(vctx, VW, VH, t, sc, sctx2, s, opt);
        $('#videoBar').style.width = `${(t / opt.end) * 100}%`;
        $('#videoTime').textContent = `${fmtTime(t)} / ${fmtTime(opt.end)}`;
        if (t >= opt.end || VS.cancel) { resolve(); return; }
        requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
    // 마지막 장면을 잠깐 더 담기
    await new Promise((r) => setTimeout(r, 300));
    rec.stop();
    await done;
    if (src) try { src.stop(); } catch (e) { /* 이미 멈춤 */ }
    if (ac) ac.close();
    for (const tr of stream.getTracks()) tr.stop();
    VS.rec = null;

    $('#videoProgress').hidden = true;
    $('#videoSetup').hidden = false;
    dlg.close();
    if (VS.cancel === 'abort' || !chunks.length) { toast('영상 저장을 취소했습니다'); return; }
    const type = (rec.mimeType || mime || 'video/webm').split(';')[0];
    const blob = new Blob(chunks, { type });
    const ext = type.includes('mp4') ? 'mp4' : 'webm';
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${(project.name || '작품').replace(/[\\/:*?"<>|]/g, '_')}.${ext}`;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
    VS.last = blob;
    toast(`영상을 저장했습니다 (${ext.toUpperCase()}, ${(blob.size / 1048576).toFixed(1)}MB)`);
  }
  function openVideoDialog() {
    pause();
    $('#vMusic').checked = !!S.music;
    $('#vMusic').disabled = !S.music;
    $('#vMusicLabel').textContent = S.music ? `음악 넣기 (${S.music.name})` : '음악 넣기 (넣은 음악 없음)';
    $('#vView3d').checked = S.view3d;
    $('#vGhost').checked = S.ghost !== 'off';
    $('#vGhost').disabled = S.ghost === 'off';
    const end = tlEnd();
    const mime = pickMime();
    $('#vInfo').textContent = `길이 ${fmtTime(end)} · 저장 형식 ${mime.includes('mp4') ? 'MP4' : mime ? 'WebM' : '지원 안 됨'} · 녹화는 영상 길이만큼 걸립니다`;
    $('#videoSetup').hidden = false;
    $('#videoProgress').hidden = true;
    $('#videoDialog').showModal();
  }

  /* ---------- 파일 ---------- */
  const blobToDataUrl = (blob) => new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result);
    r.onerror = () => rej(r.error);
    r.readAsDataURL(blob);
  });

  async function exportProject() {
    const out = { app: 'stage-blocking', version: 2, project };
    if (S.music && S.music.blob) {
      toast('음악을 함께 담는 중…');
      try {
        out.music = { name: S.music.name, type: S.music.blob.type || '', data: await blobToDataUrl(S.music.blob) };
      } catch (e) {
        toast('음악을 담지 못해 작품만 내보냅니다');
      }
    }
    const used = project.images.filter((m) => pics.has(m.id));
    if (used.length) {
      out.images = {};
      for (const m of used) out.images[m.id] = await blobToDataUrl(pics.get(m.id).blob);
    }
    const data = JSON.stringify(out);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
    a.download = `${(project.name || '작품').replace(/[\\/:*?"<>|]/g, '_')}.json`;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    const mb = (data.length / 1048576).toFixed(1);
    toast(`작품${out.music ? '과 음악' : ''}${used.length ? `${out.music ? ',' : '과'} 사진 ${used.length}장` : ''}을 내보냈습니다 (${mb}MB${out.music ? '' : ', 음악 없음'})`);
  }
  async function importProject(file) {
    let obj;
    try {
      obj = JSON.parse(await file.text());
      project = normalizeProject(obj.project || obj);
      bringBack();
    } catch (e) {
      toast('작품 파일을 읽지 못했습니다');
      return;
    }
    for (const pic of project.images) {
      const data = obj.images && obj.images[pic.id];
      if (typeof data !== 'string' || !data.startsWith('data:image/')) continue;
      try {
        const blob = await (await fetch(data)).blob();
        await readPic(pic.id, blob, false);
        await keepPic(pic.id, blob);
      } catch (e) { console.warn(e); }
    }
    afterNewProject();
    loadPics(false);
    const m = obj.music;
    if (m && typeof m.data === 'string' && m.data.startsWith('data:')) {
      try {
        const blob = await (await fetch(m.data)).blob();
        await loadMusic(blob, String(m.name || '음악'), true);
        toast(`"${project.name}"과 음악을 불러왔습니다`);
      } catch (e) {
        toast(`"${project.name}"을 불러왔지만 음악은 읽지 못했습니다`);
      }
    } else {
      toast(`"${project.name}"을(를) 불러왔습니다${S.music ? ' (파일에 음악이 없어 지금 음악을 그대로 둡니다)' : ''}`);
    }
  }
  function afterNewProject() {
    pause();
    clearSel();
    S.selF = null;
    S.time = 0;
    S.tl.scroll = 0;
    syncSelF();
    resetHistory();
    save();
    refreshUI();
  }

  /* ---------- 공통 화면 갱신 ---------- */
  function updateUndo() {
    $('#btnUndo').disabled = hIdx <= 0;
    $('#btnRedo').disabled = hIdx >= history.length - 1;
  }
  function refreshUI() {
    const nameEl = $('#projectName');
    if (document.activeElement !== nameEl) nameEl.value = project.name;
    document.title = `${project.name} · 무대 동선 편집기`;
    renderDancerList();
    renderFormationList();
    renderInspector();
    renderPropList();
    renderLights();
    renderCommentList();
    renderLines();
    renderStageForm();
    updateUndo();
    overlayKey = '';
    drawAll();
  }
  let toastTimer = null;
  function toast(msg) {
    const el = $('#toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2200);
  }
  const isNarrow = () => window.innerWidth < 1024;
  function closeDrawerIfMobile() {
    if (isNarrow() && !$('#side').classList.contains('collapsed')) { $('#side').classList.add('collapsed'); syncScrim(); }
    $('.topbar').classList.remove('menu-open');
  }
  function syncScrim() {
    $('#scrim').hidden = !(isNarrow() && !$('#side').classList.contains('collapsed'));
  }
  function openTab(name) {
    S.tab = name;
    for (const t of document.querySelectorAll('.tab')) t.classList.toggle('active', t.dataset.tab === name);
    for (const p of document.querySelectorAll('.tab-page')) p.classList.toggle('active', p.id === `tab-${name}`);
    $('#side').classList.remove('collapsed');
    syncScrim();
    requestAnimationFrame(drawAll);
  }

  /* ---------- 이벤트 연결 ---------- */
  function bind() {
    for (const t of document.querySelectorAll('.tab')) t.addEventListener('click', () => openTab(t.dataset.tab));
    $('#btnPanel').addEventListener('click', () => { $('.topbar').classList.remove('menu-open'); $('#side').classList.toggle('collapsed'); syncScrim(); requestAnimationFrame(drawAll); });
    $('#scrim').addEventListener('click', () => { $('#side').classList.add('collapsed'); syncScrim(); });
    $('#btnMore').addEventListener('click', (e) => { e.stopPropagation(); $('.topbar').classList.toggle('menu-open'); });
    $('.topbar-actions').addEventListener('click', (e) => { if (e.target.closest('button')) $('.topbar').classList.remove('menu-open'); });
    document.addEventListener('pointerdown', (e) => { if (!e.target.closest('.topbar')) $('.topbar').classList.remove('menu-open'); });
    let wasNarrow = isNarrow();
    window.addEventListener('resize', () => {
      // 아이패드를 돌릴 때: 가로가 되면 패널을 펴고, 세로가 되면 서랍으로 접음
      const n = isNarrow();
      if (n !== wasNarrow) { $('#side').classList.toggle('collapsed', n); wasNarrow = n; requestAnimationFrame(drawAll); }
      syncScrim();
    });
    $('#projectName').addEventListener('change', (e) => { project.name = e.target.value.trim() || '새 작품'; commit(); });

    $('#btnAddDancer').addEventListener('click', () => {
      const name = $('#newDancerName').value.trim();
      addDancer(name, $('#newDancerColor').value);
      $('#newDancerName').value = '';
      const i = (PALETTE.indexOf($('#newDancerColor').value) + 1) % PALETTE.length;
      $('#newDancerColor').value = PALETTE[i];
      markSwatch();
    });
    $('#newDancerName').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('#btnAddDancer').click(); });
    $('#newDancerColor').addEventListener('input', markSwatch);

    $('#btnAddProp').addEventListener('click', addProp);
    $('#btnAddRiser').addEventListener('click', () => {
      placeProp({ id: uid(), name: `단상${project.props.filter((o) => o.step).length + 1}`, color: '#94a3b8', shape: 'rect', w: 3, h: 1.2, z: 0.4, step: true });
      toast('단상을 넣었습니다. 댄서를 단상 위로 끌면 올라섭니다');
    });
    $('#newPropName').addEventListener('keydown', (e) => { if (e.key === 'Enter') addProp(); });
    $('#btnAddComment').addEventListener('click', addComment);
    $('#btnQuickComment').addEventListener('click', () => { if (S.playing) pause(); addComment(); });

    $('#btnUndo').addEventListener('click', undo);
    $('#btnRedo').addEventListener('click', redo);
    $('#btnPlay').addEventListener('click', () => (S.playing ? pause() : play()));
    $('#btnPrev').addEventListener('click', () => {
      const list = fs();
      const cands = list.filter((f) => f.start < S.time - 0.05);
      const f = cands.length ? cands[cands.length - 1] : list[0];
      if (f) seek(f.start + 0.001);
    });
    $('#btnNext').addEventListener('click', () => {
      const f = fs().find((x) => x.start > S.time + 0.05);
      if (f) seek(f.start + 0.001);
    });
    $('#tPaths').addEventListener('change', (e) => { S.showPaths = e.target.checked; drawStage(); });
    $('#ghost').value = S.ghost;
    $('#ghost').addEventListener('change', (e) => setGhost(e.target.value));
    $('#btn2d').addEventListener('click', () => setView3d(false));
    $('#btn3d').addEventListener('click', () => setView3d(true));
    $('#btnPick3d').addEventListener('click', () => {
      setPick3d(!pick3d);
      if (pick3d) toast('빈 곳에서 끌어 네모를 그리면 그 안의 댄서와 소품을 고릅니다');
    });
    $('#btnCamHome').addEventListener('click', () => setCam({ ...CAM_HOME }));
    $('#btnCamTop').addEventListener('click', () => setCam({ yaw: 0, pitch: 1.45, zoom: 1 }));
    for (const [k, v] of Object.entries(SEAT_NAMES)) $('#seat').add(new Option(v, k));
    $('#seat').value = S.cam.seat || '';
    $('#seat').addEventListener('change', (e) => {
      const seat = e.target.value;
      setCam(seat ? { ...CAM_HOME, seat, lookX: 0, lookY: 0 } : { ...CAM_HOME });
      if (seat) toast('객석에서 보는 중입니다. 끌면 둘러보고, 자리를 고치려면 "정면"을 누르세요');
      e.target.blur(); // 스페이스로 바로 재생할 수 있게
    });
    stageCv.addEventListener('wheel', (e) => {
      if (!S.view3d) return;
      e.preventDefault();
      S.cam.zoom = clamp(S.cam.zoom * Math.exp(-e.deltaY * 0.0015), 0.5, 3);
      drawStage();
      clearTimeout(stageCv._zt);
      stageCv._zt = setTimeout(saveView, 300);
    }, { passive: false });
    stageCv.addEventListener('dblclick', (e) => { const q = stageCv.getBoundingClientRect(); if (S.view3d && (S.cam.seat || !hit3D(e.clientX - q.left, e.clientY - q.top))) setCam(S.cam.seat ? { ...S.cam, zoom: 1, lookX: 0, lookY: 0 } : { ...CAM_HOME }); });
    setView3d(S.view3d, true);
    $('#speed').addEventListener('change', (e) => { S.speed = Number(e.target.value); audio.playbackRate = S.speed; });
    $('#btnZoomIn').addEventListener('click', () => zoomAt(tx(S.time), 1.4));
    $('#btnZoomOut').addEventListener('click', () => zoomAt(tx(S.time), 1 / 1.4));

    $('#btnMusic').addEventListener('click', () => $('#fileMusic').click());
    const off = document.createElement('button');
    off.id = 'btnMusicOff';
    off.className = 'icon-btn small';
    off.title = '음악 빼기';
    off.setAttribute('aria-label', '음악 빼기');
    off.textContent = '✕';
    off.hidden = true;
    $('#btnMusic').after(off);
    off.addEventListener('click', () => { if (confirm('음악을 뺄까요?')) removeMusic(); });
    $('#fileMusic').addEventListener('change', (e) => {
      const f = e.target.files[0];
      // 아이폰·아이패드(특히 카카오톡 안 브라우저)는 종류를 제한하면 mp3까지 막아서, 제한 없이 고르고 여기서 거름
      const looksAudio = f && ((f.type || '').startsWith('audio/') || guessAudioType(f.name) || (f.type || '') === 'video/mp4');
      if (f && !looksAudio) toast('음악 파일(mp3·m4a·wav 등)이 아닌 것 같습니다. 일단 읽어 봅니다');
      if (f) { pause(); loadMusic(f, f.name, true); }
      e.target.value = '';
    });

    $('#btnNew').addEventListener('click', async () => {
      if (!confirm('새 작품을 시작할까요? 지금 작품은 사라집니다(필요하면 먼저 내보내기).')) return;
      project = defaultProject();
      await removeMusic();
      afterNewProject();
    });
    $('#btnExport').addEventListener('click', exportProject);
    $('#btnImport').addEventListener('click', () => $('#fileImport').click());
    $('#fileImport').addEventListener('change', (e) => {
      const f = e.target.files[0];
      if (f) importProject(f);
      e.target.value = '';
    });
    $('#btnHelp').addEventListener('click', () => $('#helpDialog').showModal());

    $('#btnVideo').addEventListener('click', openVideoDialog);
    $('#btnVideoClose').addEventListener('click', () => $('#videoDialog').close());
    $('#btnVideoStart').addEventListener('click', () => { exportVideo().catch((e) => { console.error(e); toast('영상을 만들지 못했습니다'); $('#videoDialog').close(); }); });
    $('#btnVideoStop').addEventListener('click', () => { VS.cancel = true; $('#btnVideoStop').textContent = '저장하는 중…'; });
    $('#btnVideoAbort').addEventListener('click', () => { VS.cancel = 'abort'; });
    $('#videoDialog').addEventListener('cancel', (e) => { if (VS.rec) { e.preventDefault(); } });

    bindInspector();
    bindPose();
    bindLines();
    bindCue();
    bindLights();
    bindScreens();
    bindStageForm();

    window.addEventListener('keydown', (e) => {
      const tag = (e.target.tagName || '').toLowerCase();
      const typing = tag === 'input' || tag === 'textarea' || tag === 'select';
      if ($('#cueDialog').open) return; // 큐시트 칸에 글을 치는 중
      if (typing && e.key !== 'Escape') return;
      const mod = e.ctrlKey || e.metaKey;
      if (e.key === ' ') { e.preventDefault(); S.playing ? pause() : play(); }
      else if (mod && e.key.toLowerCase() === 'z' && !e.shiftKey) { e.preventDefault(); undo(); }
      else if (mod && (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey))) { e.preventDefault(); redo(); }
      else if (mod && e.key.toLowerCase() === 'a') { e.preventDefault(); for (const d of project.dancers) S.sel.add(d.id); renderDancerList(); drawAll(); }
      else if (!mod && !typing && e.key.toLowerCase() === 'g') { const order = ['off', 'prev', 'next', 'both']; setGhost(order[(order.indexOf(S.ghost) + 1) % 4], true); }
      else if (!mod && !typing && e.key === '3') setView3d(!S.view3d);
      else if (e.key === 'Escape') { clearSel(); renderDancerList(); renderPropList(); drawAll(); if (typing) e.target.blur(); }
      else if (e.key.startsWith('Arrow') && (S.sel.size || S.selP.size)) {
        const fi = editIdx();
        if (fi < 0) return;
        e.preventDefault();
        const step = (project.stage.grid / 4) * (e.shiftKey ? 4 : 1);
        const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
        const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
        const pos = editPositions(fi);
        for (const id of S.sel) pos[id] = { ...pos[id], ...clampPos({ x: pos[id].x + dx, y: pos[id].y + dy }) };
        const pp = editPropPositions(fi);
        for (const id of S.selP) pp[id] = { ...clampPos({ x: pp[id].x + dx, y: pp[id].y + dy }), rot: pp[id].rot || 0 };
        commit();
      }
    });

    const ro = new ResizeObserver(() => drawAll());
    ro.observe($('#stageWrap'));
    ro.observe(tlCv);
  }

  /* ---------- 새 버전 알림 ---------- */
  const verOf = (text) => Number((/app\.js\?v=(\d+)/.exec(text) || [])[1]) || 0;
  const MY_VER = verOf(document.currentScript ? document.currentScript.src : '');
  let lastCheck = 0;
  /** 인터넷에 올라간 버전이 지금 열린 것보다 새것이면 알려 줌 */
  async function checkVersion() {
    if (!MY_VER || Date.now() - lastCheck < 60000) return;
    lastCheck = Date.now();
    try {
      const res = await fetch('index.html?check=' + lastCheck, { cache: 'no-store' });
      if (res.ok && verOf(await res.text()) > MY_VER) $('#updateBar').hidden = false;
    } catch (e) { /* 인터넷이 없으면 넘어감 */ }
  }

  /* ---------- 시작 ---------- */
  function start() {
    if (isNarrow()) $('#side').classList.add('collapsed');
    renderSwatches();
    bind();
    bringBack();
    syncSelF();
    resetHistory();
    refreshUI();
    $('#verText').textContent = MY_VER ? `버전 ${MY_VER}` : '';
    $('#btnUpdate').addEventListener('click', () => {
      try { localStorage.setItem(STORE_KEY, snapshot()); } catch (e) { toast('저장하지 못했습니다. 내보내기로 저장한 뒤 새로고침하세요'); return; }
      location.reload();
    });
    document.addEventListener('visibilitychange', () => { if (document.hidden) saveNow(); else checkVersion(); });
    window.addEventListener('pagehide', saveNow);
    checkVersion();
    let stored = false; // 저장된 작품을 제대로 읽었을 때만 안 쓰는 사진을 정리
    try { stored = !!JSON.parse(localStorage.getItem(STORE_KEY)).formations; } catch (e) { /* 무시 */ }
    loadPics(stored);
    idbGet('music').then((m) => { if (m && m.blob) loadMusic(m.blob, m.name || '음악', false); }).catch(() => {});
  }
  start();
})();
