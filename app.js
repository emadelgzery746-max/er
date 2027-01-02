/* ==========================================================================
   مكتبة المذاكرة — Study Library
   A local-first study library: subjects, five fixed sections, files/text/links
   and interactive exams. No server: everything stays on the device.
   ========================================================================== */

import { SEED } from './seed.js';
import { createCloud, DEFAULT_CLOUD } from './supabase.js';
import { ICON_DATA_URI } from './icon.js';

export const APP_NAME = 'ER';
export const APP_TITLE = 'ER — مكتبة المذاكرة';
export const APP_TAGLINE = 'مكتبة المذاكرة';
export const APP_VERSION = '3.15.16';

export const SECTIONS = [
    { id: 'lectures',  name: 'شرح المحاضرات', short: 'المحاضرات', icon: 'book', desc: '' },
    { id: 'summaries', name: 'الملخصات',     short: 'ملخصات',  icon: 'layers', desc: 'كل ملفات الـ PDF' },
    { id: 'basma',     name: 'البصمجة',     short: 'البصمجة', icon: 'key', desc: '' },
    { id: 'questions', name: 'الأسئلة',      short: 'أسئلة',   icon: 'clipboard', desc: '' },
];
const SECTION = Object.fromEntries(SECTIONS.map(s => [s.id, s]));
/* الأسئلة يجمع امتحانات (section=exams) وبنك الأسئلة (section=homework) */
const SECTION_ALIAS = { questions: ['exams', 'homework'] };
/* exams/homework are the two halves of «الأسئلة»: give them meta so sheets don't crash */
const SECTION_META = Object.assign({}, SECTION, {
    exams: { id: 'exams', name: 'الأسئلة', short: 'أسئلة', icon: 'clipboard', desc: '' },
    homework: { id: 'homework', name: 'أسئلة متنوعة', short: 'أسئلة متنوعة', icon: 'pen', desc: '' },
});

const KINDS = {
    file: { name: 'ملف', icon: 'file' },
    text: { name: 'نص', icon: 'text' },
    link: { name: 'لينك', icon: 'link' },
    exam: { name: 'امتحان تفاعلي', icon: 'clipboard' },
    json: { name: 'امتحان جاهز (JSON)', icon: 'upload' },
};

/* ---------- tiny helpers ---------- */
const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ESCAPES[c]);
const uid = p => (p || 'x') + Date.now().toString(36).slice(-4) + Math.random().toString(36).slice(2, 6);
const nowTs = () => Date.now();

function fmtSize(n) {
    n = Number(n) || 0;
    if (n < 1024) return n + ' بايت';
    const units = ['ك.ب', 'م.ب', 'ج.ج'];
    let v = n / 1024, i = 0;
    while (v >= 1024 && i < units.length - 1) { v /= 1024; i++; }
    return (v >= 10 ? Math.round(v) : Math.round(v * 10) / 10) + ' ' + units[i];
}
function fmtDate(ts) {
    try { return new Intl.DateTimeFormat('ar-EG', { day: 'numeric', month: 'long' }).format(new Date(ts)); }
    catch (e) { return ''; }
}
function fmtTime(ts) {
    try { return new Intl.DateTimeFormat('ar-EG', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }).format(new Date(ts)); }
    catch (e) { return ''; }
}
function norm(s) {
    return String(s || '').toLowerCase()
        .replace(/[\u064B-\u0652\u0670\u0640]/g, '')
        .replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
        .replace(/ؤ/g, 'و').replace(/ئ/g, 'ي')
        .replace(/\s+/g, ' ').trim();
}
function pct(a, b) { return b > 0 ? Math.round((a / b) * 100) : 0; }
function fileKind(mime, name) {
    const m = String(mime || ''), n = String(name || '').toLowerCase();
    if (m.startsWith('image/') || /\.(png|jpe?g|gif|webp|heic|bmp|svg)$/.test(n)) return 'image';
    if (m.startsWith('video/') || /\.(mp4|webm|mov|mkv|avi)$/.test(n)) return 'video';
    if (m.startsWith('audio/') || /\.(mp3|wav|m4a|ogg)$/.test(n)) return 'audio';
    if (m === 'application/pdf' || /\.pdf$/.test(n)) return 'pdf';
    if (m.startsWith('text/') || /\.(txt|md|csv)$/.test(n)) return 'text';
    return 'file';
}
function assetUrl(path) {
    if (!path) return path;
    if (/^(https?:|data:|blob:)/i.test(path)) return path;
    try {
        const lease = new URLSearchParams(location.search).get('lease');
        if (lease && !/[?&]lease=/.test(path)) return path + (path.indexOf('?') >= 0 ? '&' : '?') + 'lease=' + encodeURIComponent(lease);
    } catch (e) {}
    return path;
}

function fileIcon(kind) {
    return kind === 'image' ? 'image' : kind === 'video' ? 'video' : kind === 'audio' ? 'audio'
        : kind === 'pdf' ? 'pdf' : kind === 'text' ? 'text' : 'file';
}

/* ---------- icons (24×24, stroke) ---------- */
const ICONS = {
    book: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>',
    layers: '<path d="M12 2 2 7l10 5 10-5-10-5z"/><path d="M2 17l10 5 10-5"/><path d="M2 12l10 5 10-5"/>',
    key: '<circle cx="7.5" cy="15.5" r="3.5"/><path d="M10.4 12.6 20 3"/><path d="M16.5 3H20v3.5"/>',
    clipboard: '<rect x="8" y="2" width="8" height="4" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="M9 12h6M9 16h4"/>',
    pen: '<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4z"/>',
    file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/>',
    text: '<path d="M4 6h16M4 12h12M4 18h8"/>',
    link: '<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.5 1.5"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7L12 19"/>',
    image: '<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8.5" cy="8.5" r="1.6"/><path d="m21 15-5-5L5 21"/>',
    video: '<rect x="2" y="5" width="14" height="14" rx="3"/><path d="m16 10 5-3v10l-5-3z"/>',
    audio: '<path d="M9 18V5l10-2v13"/><circle cx="6.5" cy="18" r="3"/><circle cx="16.5" cy="16" r="3"/>',
    pdf: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="M8 14h1.5a1.5 1.5 0 0 1 0 3H8v-3zm0 3v2"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    search: '<circle cx="11" cy="11" r="7.5"/><path d="m20.5 20.5-4.2-4.2"/>',
    settings: '<circle cx="12" cy="12" r="3.2"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-2.9 1.2V21a2 2 0 1 1-4 0v-.1A1.7 1.7 0 0 0 7 19.4a1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1A1.7 1.7 0 0 0 2.6 15H2.5a2 2 0 1 1 0-4h.1A1.7 1.7 0 0 0 4.6 7a1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1A1.7 1.7 0 0 0 9 2.6h.1a2 2 0 1 1 4 0v.1A1.7 1.7 0 0 0 17 4.6a1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9v.1a1.7 1.7 0 0 0 1.6 1h.1a2 2 0 1 1 0 4H21a1.7 1.7 0 0 0-1.6 1z"/>',
    moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    trash: '<path d="M3 6h18M8 6V4h8v2M6 6l1 15h10l1-15"/>',
    download: '<path d="M12 3v12M7 10l5 5 5-5M4 21h16"/>',
    open: '<path d="M14 3h7v7"/><path d="M21 3l-9 9"/><path d="M19 14v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h5"/>',
    x: '<path d="M18 6 6 18M6 6l12 12"/>',
    back: '<path d="m9 18 6-6-6-6"/>',
    play: '<path d="M8 5v14l11-7z"/>',
    chart: '<path d="M3 3v18h18"/><path d="m7 15 3-4 3 3 4-6"/>',
    share: '<path d="M4 12v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7"/><path d="M12 3v12"/><path d="m8 7 4-4 4 4"/>',
    upload: '<path d="M12 21V9"/><path d="m7 14 5-5 5 5"/><path d="M4 3h16"/>',
    folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
    spark: '<path d="M12 3l1.9 4.6L18.5 9.5l-4.6 1.9L12 16l-1.9-4.6L5.5 9.5l4.6-1.9z"/><path d="M18 15.5l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z"/>',
    edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4z"/>',
    dots: '<circle cx="12" cy="5" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="12" cy="19" r="1.6"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.4"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
    alert: '<path d="M12 3 2.5 20h19z"/><path d="M12 9v5M12 17.5h.01"/>',
    install: '<rect x="6" y="2" width="12" height="20" rx="2.5"/><path d="M11 18h2"/>',
    cloud: '<path d="M17.5 19a4.5 4.5 0 0 0 .4-9A6 6 0 0 0 6.2 11.3 3.4 3.4 0 0 0 7 19z"/>',
    bell: '<path d="M18 15.5V11a6 6 0 1 0-12 0v4.5L4.5 18h15z"/><path d="M10 21h4"/>',
    eye: '<path d="M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6S2 12 2 12z"/><circle cx="12" cy="12" r="2.6"/>',
    send: '<path d="M21 3 10.5 13.5"/><path d="M21 3 14.5 21l-4-7.5L3 9.5z"/>',
    user: '<circle cx="12" cy="8" r="3.6"/><path d="M4.5 20.5a7.5 7.5 0 0 1 15 0"/>',
};
function icon(name, cls) {
    const body = ICONS[name] || ICONS.file;
    return '<svg class="st-ico' + (cls ? ' ' + cls : '') + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + body + '</svg>';
}

/* ---------- storage ---------- */
const DB_NAME = 'study-library';
const DB_VER = 1;

function withTimeout(promise, ms, label) {
    return new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error((label || 'operation') + ' timeout')), ms);
        promise.then(v => { clearTimeout(timer); resolve(v); }, e => { clearTimeout(timer); reject(e); });
    });
}

function openIDB() {
    return withTimeout(new Promise((resolve, reject) => {
        let req;
        try { req = indexedDB.open(DB_NAME, DB_VER); } catch (e) { reject(e); return; }
        req.onupgradeneeded = () => {
            const db = req.result;
            if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
            if (!db.objectStoreNames.contains('blobs')) db.createObjectStore('blobs');
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error || new Error('indexedDB'));
        req.onblocked = () => reject(new Error('indexedDB blocked'));
    }), 3500, 'indexedDB');
}
function idbGet(db, store, key) {
    return withTimeout(new Promise((resolve, reject) => {
        const tx = db.transaction(store, 'readonly');
        const rq = tx.objectStore(store).get(key);
        rq.onsuccess = () => resolve(rq.result);
        rq.onerror = () => reject(rq.error);
    }), 3500, 'indexedDB read');
}
function idbPut(db, store, key, value) {
    return withTimeout(new Promise((resolve, reject) => {
        const tx = db.transaction(store, 'readwrite');
        tx.objectStore(store).put(value, key);
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
    }), 8000, 'indexedDB write');
}
function idbDel(db, store, key) {
    return new Promise((resolve, reject) => {
        const tx = db.transaction(store, 'readwrite');
        tx.objectStore(store).delete(key);
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => reject(tx.error);
    });
}

/* Device storage: IndexedDB for state + file bytes, localStorage fallback,
   memory as the last resort. */
function deviceStorage() {
    const memBlobs = new Map();
    let db = null;
    let mode = 'memory';
    let lsKey = 'study-library.v1';

    return {
        kind: 'device',
        async init() {
            try {
                db = await openIDB();
                await idbGet(db, 'kv', 'probe');
                mode = 'idb';
            } catch (e) {
                db = null;
                try {
                    localStorage.setItem('study-library.probe', '1');
                    localStorage.removeItem('study-library.probe');
                    mode = 'ls';
                } catch (e2) { mode = 'memory'; }
            }
            return mode;
        },
        get mode() { return mode; },
        async load() {
            if (mode === 'idb') { try { return await idbGet(db, 'kv', 'state'); } catch (e) { return null; } }
            if (mode === 'ls') { try { const raw = localStorage.getItem(lsKey); return raw ? JSON.parse(raw) : null; } catch (e) { return null; } }
            return null;
        },
        async save(state) {
            if (mode === 'idb') { await idbPut(db, 'kv', 'state', state); return; }
            if (mode === 'ls') { localStorage.setItem(lsKey, JSON.stringify(state)); return; }
            throw new Error('no storage');
        },
        async putBlob(id, blob) {
            memBlobs.set(id, blob);
            if (mode === 'idb') { await idbPut(db, 'blobs', id, blob); }
        },
        async getBlob(id) {
            if (mode === 'idb') { try { const b = await idbGet(db, 'blobs', id); if (b) return b; } catch (e) {} }
            return memBlobs.get(id) || null;
        },
        async delBlob(id) {
            memBlobs.delete(id);
            if (mode === 'idb') { try { await idbDel(db, 'blobs', id); } catch (e) {} }
        },
        async estimate() {
            try { return await navigator.storage.estimate(); } catch (e) { return null; }
        },
        async persist() {
            try { return await navigator.storage.persist(); } catch (e) { return false; }
        },
        blobsPersistent: () => mode === 'idb',
    };
}

/* Hosted storage: the viewer bridge keeps a small JSON document on the device;
   file bytes live in memory for the session only. */
function hostedStorage(bridge) {
    const memBlobs = new Map();
    return {
        kind: 'hosted',
        async init() { return bridge && bridge.available ? 'viewer' : 'memory'; },
        get mode() { return bridge && bridge.available ? 'viewer' : 'memory'; },
        async load() {
            try {
                const raw = bridge && bridge.read ? bridge.read() : null;
                return raw ? JSON.parse(raw) : null;
            } catch (e) { return null; }
        },
        async save(state) {
            if (!bridge || !bridge.write) throw new Error('no storage');
            bridge.write(JSON.stringify(state));
        },
        async putBlob(id, blob) { memBlobs.set(id, blob); },
        async getBlob(id) { return memBlobs.get(id) || null; },
        async delBlob(id) { memBlobs.delete(id); },
        async estimate() { return null; },
        async persist() { return false; },
        blobsPersistent: () => false,
    };
}

/* ==========================================================================
   The app
   ========================================================================== */

export function createStudyApp(options) {
    const mount = options.mount;
    const mode = options.mode || 'standalone';
    const bridge = options.bridge || null;
    let storage = mode === 'hosted' ? hostedStorage(bridge) : deviceStorage();
    let serverCfg = { url: '', key: '', enabled: false };
    const SERVER_KEY = 'study-library.server.v1';
    function loadServerCfg() {
        try {
            const raw = localStorage.getItem(SERVER_KEY);
            if (raw) return Object.assign({ url: '', key: '', enabled: false }, JSON.parse(raw));
        } catch (e) {}
        return Object.assign({ url: '', key: '', enabled: false }, serverCfg);
    }
    function saveServerCfg(cfg) {
        serverCfg = cfg;
        try { localStorage.setItem(SERVER_KEY, JSON.stringify(cfg)); } catch (e) {}
    }

    const data = {
        v: 1,
        subjects: [],
        items: [],
        exams: [],
        attempts: [],
        examRuns: {},
        cloudAuth: {},
        settings: { theme: 'dark', welcomed: false, cloud: Object.assign({ enabled: true }, DEFAULT_CLOUD) },
        createdAt: nowTs(),
        updatedAt: nowTs(),
    };
    const ui = {
        screen: 'library',
        subjectId: null,
        tab: 'lectures',
        query: '',
        ready: false,
        saveState: '',
        examRun: null,
        blobUrls: new Map(),
        hasSeed: false,
        authTab: 'in',
        authMode: 'in',
        examFilter: 'all',
        examView: '',
        qView: '',
        doneView: false,
        sumView: '',
        authDraft: { name: '', email: '' },
    };
    const state = { destroyed: false, saveTimer: 0 };
    const cloudState = { client: null, ready: false, user: null, role: '', profiles: [], error: '', notice: '', syncedAt: 0, busy: false, offline: false, authFailed: false, restoreTried: false, welcomed: false, notices: [], readIds: [], noticeBusy: false, noticesAt: 0, users: null, actions: [], userBusy: false, blocked: false, adminProg: null, adminProgAt: 0 };
    let pendingRecovery = null;
    /* in-app updates: version.json is published with every build */
    const updateState = { available: false, latest: '', checking: false };
    const MAX_UPLOAD = 50 * 1024 * 1024;
    const uploads = [];

    /* ---------- data helpers ---------- */
    const subjectById = id => data.subjects.find(s => s.id === id) || null;
    const itemById = id => data.items.find(i => i.id === id) || null;
    const examById = id => data.exams.find(e => e.id === id) || null;
    const isPrivate = x => !!x && x.vis === 'private';
    /* a viewer only ever sees public items inside public subjects */
    const visibleSubjects = () => (cloudState.user && !isAdmin()) ? data.subjects.filter(s => !isPrivate(s)) : data.subjects;
    const visibleItems = () => (cloudState.user && !isAdmin())
        ? data.items.filter(i => !isPrivate(i) && !isPrivate(subjectById(i.subjectId)))
        : data.items;
    const itemsOf = (subjectId, section) => visibleItems().filter(i => i.subjectId === subjectId && (!section ||
        (SECTION_ALIAS[section] ? SECTION_ALIAS[section].includes(i.section) : i.section === section)));
    const examOfItem = it => (it && it.examId ? examById(it.examId) : null);

    function subjectProgress(subjectId) {
        const list = itemsOf(subjectId);
        return { total: list.length, done: list.filter(i => i.done).length, percent: pct(list.filter(i => i.done).length, list.length) };
    }
    /* exams the current viewer can actually see (their item is visible) */
    function visibleExams() {
        const ids = new Set(visibleItems().filter(i => i.examId).map(i => i.examId));
        return data.exams.filter(e => ids.has(e.id));
    }
    function overallProgress() {
        const list = visibleItems();
        return { total: list.length, done: list.filter(i => i.done).length, percent: pct(list.filter(i => i.done).length, list.length) };
    }

    /* ---------- إحصائيات: تقدّم بالكلام، أضعف جزء، أيام متواصلة، ترتيب المواد ---------- */
    const SECTION_WORD = {
        lectures: ['محاضرة', 'محاضرات'],
        summaries: ['ملخص', 'ملخصات'],
        basma: ['بصمة', 'بصمات'],
        questions: ['سؤال', 'أسئلة'],
    };
    function sectionProgress(subjectId) {
        return SECTIONS.map(sec => {
            const list = itemsOf(subjectId, sec.id);
            const done = list.filter(i => i.done).length;
            return { id: sec.id, name: sec.name, short: sec.short, total: list.length, done, percent: pct(done, list.length) };
        });
    }
    function sectionWords(subjectId, maxParts) {
        const parts = sectionProgress(subjectId).filter(x => x.total > 0).map(x => {
            const w = SECTION_WORD[x.id] || ['عنصر', 'عناصر'];
            return 'خلصت ' + x.done + ' من ' + x.total + ' ' + (x.total === 1 ? w[0] : w[1]);
        });
        const list = maxParts ? parts.slice(0, maxParts) : parts;
        return list;
    }
    const dayKey = d => {
        const p = n => (n < 10 ? '0' : '') + n;
        return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
    };
    function studyDayKeys() {
        const keys = new Set();
        const add = ts => { const d = new Date(Number(ts) || 0); if (d.getTime()) keys.add(dayKey(d)); };
        (data.attempts || []).forEach(a => add(a.at));
        data.items.forEach(i => { if (i.doneAt) add(i.doneAt); if (i.watchedAt) add(i.watchedAt); });
        return keys;
    }
    function studyStreak() {
        const keys = studyDayKeys();
        const DAY = 86400000;
        let cur = new Date();
        if (!keys.has(dayKey(cur))) {
            cur = new Date(cur.getTime() - DAY);
            if (!keys.has(dayKey(cur))) return 0;
        }
        let n = 0;
        while (keys.has(dayKey(cur))) { n++; cur = new Date(cur.getTime() - DAY); }
        return n;
    }
    function weakestSection() {
        let worst = null;
        visibleSubjects().forEach(s => sectionProgress(s.id).forEach(sp => {
            if (!sp.total) return;
            if (!worst || sp.percent < worst.percent) worst = { percent: sp.percent, short: sp.short, name: sp.name, subject: s.name, done: sp.done, total: sp.total };
        }));
        return worst;
    }
    /* ---------- هدف الأسبوع + حاجات واقفة + كمّل منين + نتايج الامتحانات ---------- */
    const goalKey = () => 'er.goal.' + (myUserId() || 'local');
    function getGoal() { try { const v = Number(localStorage.getItem(goalKey())); return v > 0 ? v : 0; } catch (e) { return 0; } }
    function setGoal(n) { try { if (Number(n) > 0) localStorage.setItem(goalKey(), String(Math.round(Number(n)))); else localStorage.removeItem(goalKey()); } catch (e) {} }
    function weekStartTs() {
        const d = new Date();
        const diff = (d.getDay() + 1) % 7; /* الأسبوع يبدأ السبت */
        return new Date(d.getFullYear(), d.getMonth(), d.getDate() - diff).getTime();
    }
    function weeklyLecturesDone() {
        const start = weekStartTs();
        return data.items.filter(i => i.section === 'lectures' && i.doneAt && Number(i.doneAt) >= start).length;
    }
    function stuckItems() {
        return data.items
            .filter(i => !i.done && (i.openedAt || i.watched || Number(i.posSeconds) > 0))
            .sort((a, b) => (Number(b.openedAt) || 0) - (Number(a.openedAt) || 0))
            .slice(0, 5);
    }
    function lastOpenedItem() {
        const list = data.items.filter(i => i.openedAt && !i.done);
        if (!list.length) return null;
        return list.sort((a, b) => Number(b.openedAt) - Number(a.openedAt))[0];
    }
    /* ---------- إشعار لطيف لو بقاله ٣ أيام ما ذاكرش ---------- */
    function studyNudge() {
        if (!cloudState.user) return null;
        const touched = data.items.filter(i => i.done || i.openedAt || i.watched);
        if (!touched.length) return null;
        let last = 0;
        touched.forEach(i => { last = Math.max(last, Number(i.doneAt) || 0, Number(i.openedAt) || 0); });
        (data.attempts || []).forEach(a => { last = Math.max(last, Number(a.at) || 0); });
        if (!last) return null;
        const days = Math.floor((Date.now() - last) / 86400000);
        if (days < 3) return null;
        try { if (localStorage.getItem('er.nudgeSeen') === String(last)) return null; } catch (e) {}
        return {
            id: 'nudge-' + last, kind: 'nudge', local: true,
            title: 'وحشتنا — بقالك ' + days + ' أيام',
            body: 'ابدأ بحاجة صغيرة النهاردة: افتح محاضرة أو راجع ملخص، والهدف الأسبوعي هيكمل لوحده.',
            at: Date.now(),
        };
    }
    async function loadAdminProgress(force) {
        if (!isAdmin() || !cloudState.client) return;
        if (!force && cloudState.adminProg && Date.now() - cloudState.adminProgAt < 60000) return;
        try {
            const rows = await withTimeout(cloudState.client.allProgress(), 15000, 'progress');
            cloudState.adminProg = Array.isArray(rows) ? rows : [];
            cloudState.adminProgAt = Date.now();
            if (ui.screen === 'stats') render();
        } catch (e) { cloudState.adminProg = cloudState.adminProg || []; }
    }
    function adminStats() {
        const profs = (cloudState.profiles || []).filter(p => p.role !== 'admin');
        const registered = profs.length;
        const weekAgo = Date.now() - 7 * 86400000;
        const active = profs.filter(p => Number(p.lastSeen) >= weekAgo).length;
        const rows = cloudState.adminProg || [];
        const bySub = {};
        rows.forEach(r => { const it = itemById(r.itemId); if (!it) return; bySub[it.subjectId] = (bySub[it.subjectId] || 0) + 1; });
        const top = Object.entries(bySub).sort((a, b) => b[1] - a[1])[0];
        const topSubject = top ? subjectById(top[0]) : null;
        return { registered, active, topName: topSubject ? topSubject.name : '', topCount: top ? top[1] : 0 };
    }
    function examResults() {
        return data.items.filter(i => i.kind === 'exam').map(it => {
            const rows = (data.attempts || []).filter(a => a.itemId === it.id);
            if (!rows.length) return null;
            const last = rows.reduce((x, y) => (Number(y.at) > Number(x.at) ? y : x));
            const best = rows.reduce((x, y) => (Number(y.percent) > Number(x.percent) ? y : x));
            return { it, last, best, count: rows.length };
        }).filter(Boolean);
    }
    function subjectRanking() {
        return visibleSubjects()
            .map(s => ({ s, p: subjectProgress(s.id) }))
            .filter(x => x.p.total > 0)
            .sort((a, b) => a.p.percent - b.p.percent);
    }
    function countIn(subjectId, section) { return itemsOf(subjectId, section).length; }

    /* ---------- mutations ---------- */
    function touch() { data.updatedAt = nowTs(); scheduleSave(); }
    function rememberTheme() { try { localStorage.setItem('er.theme', data.settings.theme === 'dark' ? 'dark' : 'light'); } catch (e) {} }

    function addSubject({ name, icon: ico, color }) {
        const s = { id: uid('s'), name: (name || 'مادة بدون اسم').trim(), icon: ico || 'book', color: color || '#0f766e', createdAt: nowTs() };
        data.subjects.push(s); touch();
        push(() => cloudState.client.upsertSubject(s));
        return s;
    }
    function updateSubject(id, patch) {
        const s = subjectById(id); if (!s) return;
        Object.assign(s, patch); touch();
        push(() => cloudState.client.upsertSubject(s));
    }
    function deleteSubject(id) {
        const items = itemsOf(id);
        items.forEach(it => removeItemFiles(it));
        data.items = data.items.filter(i => i.subjectId !== id);
        data.subjects = data.subjects.filter(s => s.id !== id);
        if (ui.subjectId === id) go('#/library');
        touch();
        push(() => cloudState.client.deleteSubject(id));
    }
    function removeItemFiles(it) {
        if (it.kind === 'file' && it.blobId) { storage.delBlob(it.blobId).catch(() => {}); }
        if (it.kind === 'exam' && it.examId) { data.exams = data.exams.filter(e => e.id !== it.examId); }
    }
    async function addItem(subjectId, section, fields) {
        const it = Object.assign({
            /* every new item starts admin-only: nothing reaches students until
               someone flips it to public on purpose */
            id: uid('i'), subjectId, section, kind: 'file', title: '', done: false, createdAt: nowTs(), vis: 'private',
        }, fields);
        if (it.kind === 'file' && it.src) {
            it.name = it.name || it.src.split('/').pop();
            it.mime = it.mime || '';
            it.fileKind = fileKind(it.mime, it.name);
            it.size = it.size || 0;
            if (!it.title) it.title = it.name.replace(/\.[^.]+$/, '');
        }
        if (it.kind === 'file' && it.file) {
            const blob = it.file;
            const blobId = uid('b');
            await storage.putBlob(blobId, blob);
            if (cloudState.user) {
                if (blob.size > MAX_UPLOAD) {
                    toast('«' + (blob.name || it.title) + '» أكبر من 50 ميجا — اتحفظ على الجهاز بس', 'error');
                } else {
                    startUpload(it, blob);
                }
            }
            it.blobId = blobId;
            it.name = blob.name || it.title;
            it.size = blob.size;
            it.mime = blob.type || '';
            it.fileKind = fileKind(blob.type, blob.name);
            if (!it.title) it.title = (blob.name || 'ملف').replace(/\.[^.]+$/, '');
        }
        delete it.file;
        if (it.kind === 'exam' && it.exam) {
            const exam = it.exam;
            exam.id = exam.id || uid('e');
            data.exams.push(exam);
            it.examId = exam.id;
            delete it.exam;
            if (!it.title) it.title = exam.title;
        }
        data.items.push(it); touch();
        pushItem(it);
        noticeNewContent(it);
        return it;
    }
    /* a new public item in a public subject tells every student about it */
    function noticeNewContent(it) {
        try {
            if (!cloudState.client || !cloudState.user || !isAdmin() || it.seeded) return;
            if (it.vis === 'private') return;
            const s = subjectById(it.subjectId);
            if (!s || s.vis === 'private') return;
            const label = (SECTION_META[it.section] && SECTION_META[it.section].name) || '';
            const body = [s.name, label].filter(Boolean).join(' · ');
            push(() => cloudState.client.addNotice({
                kind: 'content',
                title: 'تم إضافة محتوى جديد: ' + (it.title || 'عنصر جديد'),
                body, subjectId: it.subjectId, itemId: it.id,
            }).then(() => refreshNotices(true)).catch(() => {}));
        } catch (e) {}
    }
    function pushItem(it) {
        const ex = it.examId ? examById(it.examId) : null;
        push(() => cloudState.client.upsertItem(it, ex));
    }
    function updateItem(id, patch) {
        const it = itemById(id); if (!it) return;
        Object.assign(it, patch); touch();
        pushItem(it);
    }
    function deleteItem(id) {
        const it = itemById(id); if (!it) return;
        removeItemFiles(it);
        data.items = data.items.filter(i => i.id !== id);
        touch();
        push(() => cloudState.client.deleteItem(it));
    }
    function toggleDone(id) {
        const it = itemById(id); if (!it) return;
        it.done = !it.done; it.doneAt = it.done ? nowTs() : null; touch();
        push(() => cloudState.client.saveProgress(it.id, { completed: !!it.done }));
    }

    function recordScore(itemId, percent, correct, total) {
        const it = itemById(itemId); if (!it) return;
        const s = it.scores || { best: 0, last: 0, attempts: 0 };
        s.last = percent; s.attempts = (s.attempts || 0) + 1; s.best = Math.max(s.best || 0, percent); s.lastAt = nowTs();
        it.scores = s; touch();
        const attempt = { id: uid('a'), itemId, score: correct || 0, total: total || 0, percent, at: nowTs() };
        data.attempts = [attempt].concat(data.attempts || []).slice(0, 200);
        push(() => cloudState.client.saveAttempt(itemId, attempt.score, attempt.total, attempt.percent));
    }

    /* ---------- persistence ---------- */
    function scheduleSave() {
        if (state.saveTimer) clearTimeout(state.saveTimer);
        state.saveTimer = setTimeout(() => { state.saveTimer = 0; void saveNow(); }, 250);
    }
    async function saveNow() {
        try {
            let doc = data;
            if (storage.kind === 'hosted') {
                doc = Object.assign({}, data, {
                    exams: data.exams.map(e => (e.seeded ? { id: e.id, title: e.title, seeded: true, questions: [] } : e)),
                });
            }
            await storage.save(doc);
            if (ui.saveState !== 'saved') { ui.saveState = 'saved'; paintSaveBadge(); }
        } catch (e) {
            ui.saveState = 'error'; paintSaveBadge();
        }
    }
    function paintSaveBadge() {
        const el = mount.querySelector('.st-save-badge');
        if (!el) return;
        el.dataset.state = ui.saveState;
        el.textContent = ui.saveState === 'error' ? 'الحفظ مش متاح دلوقتي' : '';
    }


    /* ---------- cloud (Supabase) ---------- */
    function withTimeout(promise, ms, message) {
        return Promise.race([
            Promise.resolve(promise),
            new Promise((resolve, reject) => setTimeout(() => reject(new Error(message || 'السيرفر مش بيرد')), ms)),
        ]);
    }
    function cloudCfg() {
        const c = (data.settings && data.settings.cloud) || {};
        const url = String(c.url || DEFAULT_CLOUD.url).trim();
        const key = String(c.key || DEFAULT_CLOUD.key).trim();
        return { url, key, enabled: c.enabled !== false && !!url && !!key };
    }
    /* supabase-js keeps its session through this store: device storage normally,
       the viewer bridge when the page runs inside the hosted File */
    /* supabase-js keeps its session here: the app's own saved document, so the
       session survives closing the app (device storage, or the viewer bridge
       when the page runs inside the hosted File) */
    /* The session lives in localStorage (synchronous, survives killing the app,
       no dependency on the app document loading) and is mirrored into the saved
       document as a fallback. A second copy is kept aside so a refresh-token
       rotation race cannot silently log the user out. */
    const AUTH_KEY = 'er.auth.v1';
    const AUTH_BACKUP = 'er.auth.backup.v1';
    const AUTH_OUT = 'er.auth.signedout.v1';
    function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
    function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
    function lsDel(k) { try { localStorage.removeItem(k); } catch (e) {} }
    function docAuth(k) {
        const box = data.cloudAuth || {};
        return Object.prototype.hasOwnProperty.call(box, k) ? box[k] : null;
    }
    function authStore() {
        return {
            isServer: false,
            getItem(k) {
                const ls = lsGet(k);
                if (ls != null) return ls;
                return docAuth(k);
            },
            setItem(k, v) {
                const val = String(v);
                lsSet(k, v == null ? '' : val);
                if (k === AUTH_KEY) lsSet(AUTH_BACKUP, val);
                data.cloudAuth = data.cloudAuth || {};
                data.cloudAuth[k] = val;
                scheduleSave();
            },
            removeItem(k) {
                lsDel(k);
                if (data.cloudAuth) delete data.cloudAuth[k];
                scheduleSave();
            },
        };
    }
    /* the session this device already holds, without asking the server */
    function savedSessionRaw() {
        const raw = lsGet(AUTH_KEY) || docAuth(AUTH_KEY) || null;
        const backup = lsGet(AUTH_BACKUP) || null;
        return { raw, backup };
    }
    function hasSavedSession() {
        if (lsGet(AUTH_OUT) === '1') return false;
        const { raw, backup } = savedSessionRaw();
        return !!(raw || backup);
    }
    function savedUser() {
        const { raw, backup } = savedSessionRaw();
        const src = raw || backup;
        if (!src) return null;
        try {
            const j = JSON.parse(src);
            return j && j.user ? j.user : null;
        } catch (e) { return null; }
    }
    function authErrorRetryable(err) {
        if (!err) return true;
        const m = String(err.message || '').toLowerCase();
        if (err.name === 'AuthRetryableFetchError') return true;
        if (/failed to fetch|network|load failed|timeout|offline|fetch failed/.test(m)) return true;
        if (!err.status || err.status >= 500) return true;
        return false;
    }
    function cloudFail(e) {
        const msg = e && e.message ? e.message : 'خطأ غير معروف';
        cloudState.error = 'مش قادر أحفظ على السيرفر: ' + msg;
        ui.saveState = 'error';
        paintSaveBadge();
        render();
    }
    function push(fn) {
        if (!cloudState.client || !cloudState.user) return;
        Promise.resolve().then(fn).catch(cloudFail);
    }
    /* the real role (decides what the server lets him do) */
    function roleAdmin() { return cloudState.role === 'admin'; }
    /* what the screen shows: an admin can preview the student view */
    function studentView() { return !!(data.settings && data.settings.viewMode === 'student'); }
    function isAdmin() { return roleAdmin() && !studentView(); }
    function setViewMode(m) {
        const next = m === 'student' ? 'student' : 'admin';
        data.settings.viewMode = next;
        if (next === 'student') { cloudState.users = null; cloudState.actions = []; }
        rememberTheme(); touch();
        if (next === 'student' && (ui.screen === 'users' || ui.screen === 'settings')) go('#/library');
        else render();
        toast(next === 'student' ? 'وضع الطالب — الواجهة زي أي مشاهد' : 'وضع الأدمن');
    }
    /* a signed-in viewer must not see anything that writes to the library
       or touches the backend; the server refuses those writes anyway */
    /* nothing in the app is usable before a successful sign-in */
    function gateOn() { return !cloudState.user; }
    function canManage() { return isAdmin(); }

    /* ---------- notices ---------- */
    function myUserId() { return (cloudState.user && cloudState.user.id) || ''; }
    /* what the admin sends or adds is not news to him */
    function isMine(n) { return !!(n && n.createdBy && n.createdBy === myUserId()); }
    function unreadCount() {
        const read = cloudState.readIds || [];
        const base = (cloudState.notices || []).filter(n => !isMine(n) && read.indexOf(n.id) < 0).length;
        return base + (studyNudge() ? 1 : 0);
    }
    async function refreshNotices(silent) {
        if (!cloudState.client || !cloudState.user) { cloudState.notices = []; cloudState.readIds = []; return; }
        try {
            let list = await withTimeout(cloudState.client.loadNotices(), 15000, 'notices');
            /* a message sent before this account existed is not news to it */
            const mine = meProfile();
            const joinedAt = (mine && mine.joinedAt) || 0;
            if (Array.isArray(list)) {
                /* someone else's private message (a warning, a welcome) is not mine to read */
                list = list.filter(n => !n.userId || n.userId === myUserId());
            }
            if (Array.isArray(list) && joinedAt) {
                list = list.filter(n => isMine(n) || (n.userId && n.userId === myUserId()) || (n.at || 0) >= joinedAt - 60000);
            }
            const reads = await withTimeout(cloudState.client.loadNoticeReads(), 15000, 'reads');
            const before = unreadCount();
            const known = new Set((cloudState.notices || []).map(n => n.id));
            const fresh = (Array.isArray(list) ? list : []).filter(n => !known.has(n.id) && (reads || []).indexOf(n.id) < 0 && !isMine(n));
            cloudState.notices = Array.isArray(list) ? list : [];
            cloudState.readIds = Array.isArray(reads) ? reads : [];
            cloudState.noticesAt = nowTs();
            if (silent && known.size) fresh.slice(0, 3).forEach(n => { void systemNotice(n.title, n.body, n.id); });
            if (!silent) render();
            else if (unreadCount() !== before) render();
            if (unreadCount() > before && !silent) notifyLocal();
        } catch (e) { /* server without the notices tables yet */ }
    }
    function notifState() {
        try { return ('Notification' in window) ? Notification.permission : 'unsupported'; } catch (e) { return 'unsupported'; }
    }
    function notifMuted() { return !!(data.settings && data.settings.notifMuted); }
    function toggleMute() {
        data.settings.notifMuted = !notifMuted();
        rememberTheme();
        touch();
        toast(notifMuted() ? 'الإشعارات اتكتمت — الرسايل هتفضل تيجي في شاشة الرسايل' : 'الإشعارات رجعت');
        render();
    }
    async function systemNotice(title, body, id) {
        try {
            if (notifMuted()) return false;
            if (notifState() !== 'granted') return false;
            const reg = await navigator.serviceWorker.ready;
            if (!reg || !reg.showNotification) return false;
            await reg.showNotification(title || 'ER', {
                body: body || '',
                icon: './icons/icon-192.png',
                badge: './icons/icon-192.png',
                tag: 'er-notice-' + (id || Date.now()),
                requireInteraction: false,
                silent: false,
                data: { url: './#/notices' },
            });
            return true;
        } catch (e) { return false; }
    }
    async function askNotifications() {
        try {
            data.settings.notifAsked = true; touch();
            if (!('Notification' in window)) { toast('المتصفح ده مش بيدعم الإشعارات', 'error'); return; }
            let perm = Notification.permission;
            if (perm === 'default') perm = await Notification.requestPermission();
            if (perm === 'granted') {
                toast('الإشعارات اتشغلت');
                void systemNotice('ER', 'تمام — أول ما ينزل محتوى جديد أو رسالة هتلاقي إشعار هنا.', 'welcome-' + Date.now());
            } else if (perm === 'denied') {
                toast('الإشعارات مقفولة من إعدادات المتصفح', 'error');
            }
            render();
        } catch (e) { toast('مش قادر أشغّل الإشعارات', 'error'); }
    }
    function notifyLocal() {
        try {
            if (notifMuted()) return;
            if (!('Notification' in window) || Notification.permission !== 'granted') return;
            const n = (cloudState.notices || []).find(x => (cloudState.readIds || []).indexOf(x.id) < 0);
            if (!n) return;
            new Notification(n.title || 'ER', { body: n.body || '', icon: './icons/icon-192.png' });
        } catch (e) {}
    }
    function markAllRead() {
        const unread = (cloudState.notices || []).filter(n => (cloudState.readIds || []).indexOf(n.id) < 0);
        if (!unread.length) return;
        const ids = unread.map(n => n.id);
        cloudState.readIds = (cloudState.readIds || []).concat(ids);
        push(() => cloudState.client.markNoticesRead(ids));
    }
    function noticeWhen(ts) {
        try {
            const d = new Date(ts || Date.now());
            return d.toLocaleString('ar-EG', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
        } catch (e) { return ''; }
    }
    /* ---------- admin: users ---------- */
    function meProfile() { return (cloudState.profiles || []).find(p => cloudState.user && p.id === cloudState.user.id) || null; }
    function isRemoved() {
        const p = meProfile();
        return !!(p && p.status === 'removed');
    }
    function whenShort(ts) {
        if (!ts) return 'لسه';
        try {
            const d = new Date(ts);
            const diff = Date.now() - ts;
            if (diff < 3600e3) return 'من ' + Math.max(1, Math.round(diff / 60000)) + ' دقيقة';
            if (diff < 86400e3) return 'من ' + Math.round(diff / 3600e3) + ' ساعة';
            return d.toLocaleDateString('ar-EG', { day: 'numeric', month: 'short' });
        } catch (e) { return ''; }
    }
    async function refreshUsers() {
        if (!cloudState.client || !isAdmin()) return;
        try {
            const [users, acts] = await Promise.all([
                withTimeout(cloudState.client.loadUsers(), 15000, 'users'),
                withTimeout(cloudState.client.loadActions(), 15000, 'actions'),
            ]);
            if (users) cloudState.users = users;
            cloudState.actions = acts || [];
            render();
        } catch (e) { /* migration not run yet */ }
    }
    function blockedHTML() {
        return `<div class="st-panel st-blocked">
  <h3>${icon('alert')} حسابك متوقف</h3>
  <p class="st-muted">الحساب ده اتقفل ومش بيقدر يقرأ أي محتوى في التطبيق. لو ده حصل بالغلط، كلّم أدمن المكتبة.</p>
  <button class="st-btn st-btn-soft" data-act="cloud-signout">تسجيل خروج</button>
</div>`;
    }
    function usersHTML() {
        if (!isAdmin()) return libraryHTML();
        const list = cloudState.users || (cloudState.profiles || []);
        const total = list.length;
        const removed = list.filter(u => u.status === 'removed').length;
        const rows = list.map(u => `
<div class="st-user" data-id="${esc(u.id)}">
  <button class="st-user-main" data-act="user-open" data-id="${esc(u.id)}">
    <span class="st-user-name">${esc(u.name || 'بدون اسم')}${u.status === 'removed' ? ' <b class="st-user-off">متشال</b>' : ''}</span>
    <span class="st-user-mail">${esc(u.email || '')}</span>
    <span class="st-user-meta">${u.role === 'admin' ? 'أدمن · ' : ''}اتسجل ${esc(whenShort(u.joinedAt))} · آخر ظهور ${esc(whenShort(u.lastSeen))}</span>
  </button>
  ${u.role === 'admin' ? '' : `<div class="st-user-acts">
    <button class="st-btn st-btn-soft st-btn-sm" data-act="user-warn" data-id="${esc(u.id)}">تحذير</button>
    ${u.status === 'removed'
        ? `<button class="st-btn st-btn-ghost st-btn-sm" data-act="user-restore" data-id="${esc(u.id)}">رجّعه</button>`
        : `<button class="st-btn st-btn-ghost st-btn-sm" data-act="user-remove" data-id="${esc(u.id)}">إزالة</button>`}
  </div>`}
</div>`).join('');
        const acts = (cloudState.actions || []).slice(0, 12).map(a => {
            const u = list.find(x => x.id === a.userId);
            return `<div class="st-log-row"><span>${a.kind === 'warn' ? 'تحذير' : a.kind === 'remove' ? 'إزالة' : 'رجوع'}</span><b>${esc(u ? (u.name || u.email) : (a.userId || '').slice(0, 8))}</b><i>${esc(whenShort(a.at))}</i></div>`;
        }).join('');
        return `<div class="st-section-head"><h3>المستخدمين</h3><span class="st-chip">${total}</span></div>
<div class="st-user-stats">
  <div><b>${total}</b><span>إجمالي المسجلين</span></div>
  <div><b>${total - removed}</b><span>شغالين</span></div>
  <div><b>${removed}</b><span>متشالين</span></div>
</div>
<div class="st-user-list">${rows || '<p class="st-muted">مفيش مستخدمين لسه.</p>'}</div>
${acts ? `<div class="st-section-head"><h3>السجل</h3></div><div class="st-log">${acts}</div>` : ''}`;
    }
    function openUserWarn(id) {
        const u = (cloudState.users || []).find(x => x.id === id) || {};
        openSheet(sheetHead('تحذير لـ ' + (u.name || u.email || 'مستخدم'), 'هيوصل في شاشة الرسايل') + `
<div class="st-sheet-body">
  <textarea id="warn-text" class="st-input st-textarea" rows="3" placeholder="اكتب نص التحذير">${esc(cloudState.warnDraft || '')}</textarea>
</div>
<div class="st-sheet-foot">
  <button class="st-btn st-btn-primary" data-sact="warn-send" data-id="${esc(id)}">ابعت التحذير</button>
  <button class="st-btn st-btn-ghost" data-sact="close">إلغاء</button>
</div>`, {
            onAction(act, el) {
                if (act === 'close') { closeSheet(); return; }
                if (act === 'warn-send') {
                    const t = mount.querySelector('#warn-text');
                    const text = t ? t.value.trim() : '';
                    if (!text) { toast('اكتب نص التحذير', 'error'); return; }
                    closeSheet();
                    sendWarn(id, text);
                }
            },
        });
    }
    function sendWarn(id, text) {
        if (!isAdmin()) return;
        push(() => cloudState.client.sendWarning(id, text)
            .then(() => cloudState.client.logAction('warn', id, text))
            .then(() => { toast('التحذير اتبعت'); return refreshUsers(); })
            .catch(e => { toast('مش قادر أبعت التحذير: ' + (e.message || ''), 'error'); }));
    }
    function openUserRemove(id) {
        const u = (cloudState.users || []).find(x => x.id === id) || {};
        openSheet(sheetHead('إزالة ' + (u.name || u.email || 'مستخدم') + ' من البرنامج', 'الخطوة دي بتقفل حسابه') + `
<div class="st-sheet-body">
  <p class="st-muted">هيتقفل حسابه ومش هيقدر يدخل ولا يقرأ أي محتوى، حتى لو معاه اللينك. تقدر ترجّعه في أي وقت.</p>
  <p class="st-error">متأكد؟ دوس «إزالة نهائي» تاني.</p>
</div>
<div class="st-sheet-foot">
  <button class="st-btn st-btn-primary" data-sact="remove-yes" data-id="${esc(id)}">إزالة نهائي</button>
  <button class="st-btn st-btn-ghost" data-sact="close">إلغاء</button>
</div>`, {
            onAction(act) {
                if (act === 'close') { closeSheet(); return; }
                if (act === 'remove-yes') { closeSheet(); removeUser(id); }
            },
        });
    }
    function removeUser(id) {
        if (!isAdmin()) return;
        push(() => cloudState.client.setUserStatus(id, 'removed')
            .then(() => cloudState.client.logAction('remove', id, ''))
            .then(() => { toast('المستخدم اتشال'); return refreshUsers(); })
            .catch(e => { toast('مش قادر أشيل المستخدم: ' + (e.message || ''), 'error'); }));
    }
    function restoreUser(id) {
        if (!isAdmin()) return;
        push(() => cloudState.client.setUserStatus(id, 'active')
            .then(() => cloudState.client.logAction('restore', id, ''))
            .then(() => { toast('المستخدم رجع'); return refreshUsers(); })
            .catch(e => { toast('مش قادر أرجّعه: ' + (e.message || ''), 'error'); }));
    }
    function dismissedIds() { return Array.isArray(data.settings.dismissedNotices) ? data.settings.dismissedNotices : []; }
    function dismissNotice(id) {
        const d = dismissedIds();
        if (d.indexOf(id) < 0) d.push(id);
        data.settings.dismissedNotices = d.slice(-200);
        touch(); render();
    }
    function noticesHTML() {
        const gone = dismissedIds();
        const allNotices = (cloudState.notices || []).filter(n => gone.indexOf(n.id) < 0);
        const sentList = allNotices.filter(n => isMine(n));
        const list = allNotices.filter(n => !isMine(n));
        const admin = isAdmin();
        const compose = admin ? `
<div class="st-panel st-compose">
  <h3>${icon('send')} رسالة لكل الطلاب</h3>
  <label class="st-label" for="nt-title">العنوان</label>
  <input id="nt-title" class="st-input" type="text" placeholder="مثلاً: امتحان الأسبوع الجاي">
  <label class="st-label" for="nt-body">النص</label>
  <textarea id="nt-body" class="st-input st-textarea" rows="3" placeholder="اكتب الرسالة اللي عايز توصّل لكل الطلاب"></textarea>
  <button class="st-btn st-btn-primary st-btn-block" data-act="notice-send" ${cloudState.noticeBusy ? 'disabled' : ''}>${cloudState.noticeBusy ? 'بيبعت…' : 'إرسال لكل الطلاب'}</button>
  <p class="st-muted st-small">الرسالة بتوصل لكل اللي مسجلين في التطبيق، وتفضل محفوظة في شاشة الرسايل.</p>
</div>` : '';
        const perm = notifState();
        const permCard = (perm === 'unsupported') ? '' : (perm === 'granted' ? '' : `
<div class="st-panel st-perm">
  <b>${icon('bell')} إشعارات الموبايل</b>
  <p class="st-muted st-small">${perm === 'denied'
      ? 'الإشعارات مقفولة من إعدادات المتصفح. افتح إعدادات الموقع في المتصفح وفعّل الإشعارات، أو دوس الزرار تحت لو ظهرلك طلب تاني.'
      : 'شغّل الإشعارات عشان يوصلك إشعار في شريط الموبايل أول ما ينزل محتوى جديد أو رسالة.'}</p>
  <button class="st-btn st-btn-soft st-btn-block" data-act="notif-on">تشغيل الإشعارات</button>
</div>`);
        const muteRow = `
<div class="st-mute-row">
  <span>${icon('bell')} إشعارات الموبايل ${notifMuted() ? '<b class="st-mute-off">مكتومة</b>' : '<b class="st-mute-on">شغالة</b>'}</span>
  <button class="st-switch" data-act="notif-mute" aria-pressed="${notifMuted()}" aria-label="كتم الإشعارات"><i></i></button>
</div>`;
        const cardHTML = n => `
<div class="st-notice${!isMine(n) && (cloudState.readIds || []).indexOf(n.id) < 0 ? ' is-new' : ''}" data-id="${esc(n.id)}">
  <div class="st-notice-head">
    <span class="st-notice-kind${n.kind === 'content' ? ' is-content' : ''}">${n.kind === 'content' ? 'محتوى جديد' : 'رسالة'}</span>
    <span class="st-notice-when">${esc(noticeWhen(n.at))}</span>
  </div>
  <b class="st-notice-title">${esc(n.title)}</b>
  ${n.body ? `<p class="st-notice-body">${esc(n.body)}</p>` : ''}
  <button class="st-notice-x" data-act="notice-hide" data-id="${esc(n.id)}" aria-label="شيل الإشعار">×</button>
  ${admin ? `<button class="st-btn st-btn-ghost st-btn-sm" data-act="notice-del" data-id="${esc(n.id)}">مسح للكل</button>` : ''}
</div>`;
        const nudge = studyNudge();
        const nudgeHTML = nudge ? `<div class="st-notice is-nudge" data-id="${esc(nudge.id)}">
  <div class="st-notice-head">
    <span class="st-notice-kind is-content">${icon('spark')} تنبيه لطيف</span>
    <span class="st-notice-when">${esc(noticeWhen(nudge.at))}</span>
  </div>
  <b class="st-notice-title">${esc(nudge.title)}</b>
  <p class="st-notice-body">${esc(nudge.body)}</p>
  <button class="st-btn st-btn-soft st-btn-sm" data-act="nudge-dismiss">تمام</button>
</div>` : '';
        const allCount = list.length + (nudge ? 1 : 0);
        const rows = (nudgeHTML + (list.length ? list.map(cardHTML).join('') : '')) || `<div class="st-empty"><div class="st-empty-art">${emptyArt()}</div><h3>مفيش رسايل لسه</h3><p>${admin ? 'لما حد يبعتلك رسالة أو تحذير هتلاقيه هنا.' : 'لما الأدمن يبعت رسالة أو يضيف محتوى جديد هتلاقيه هنا.'}</p></div>`;
        const sentRows = sentList.length ? sentList.map(cardHTML).join('') : '';
        return `<div class="st-section-head"><h3>الرسايل والإشعارات</h3>
  <span class="st-head-tools">${allCount ? `<span class="st-chip">${allCount}</span>` : ''}
  ${(allCount || sentList.length) ? `<button class="st-btn st-btn-ghost st-btn-sm" data-act="notice-clear">${icon('trash')} مسح الكل</button>` : ''}</span>
</div>
${cloudBannerHTML()}${muteRow}${permCard}${compose}<div class="st-notice-list">${rows}</div>
${sentRows ? `<div class="st-section-head"><h3>الرسايل المُرسلة</h3><span class="st-chip">${sentList.length}</span></div><div class="st-notice-list is-sent">${sentRows}</div>` : ''}`;
    }
    function openClearAll() {
        const admin = isAdmin();
        openSheet(sheetHead('مسح كل الرسايل', admin ? 'هتتمسح لكل المستخدمين' : 'هتتمسح من عندك انت بس') + `
<div class="st-sheet-body">
  <p class="st-error">${admin
      ? 'كل الرسايل هتتمسح من السيرفر لكل المستخدمين — مش هينفع ترجّعها. متأكد؟'
      : 'كل رسايلك هتتشال من عندك. متأكد؟'}</p>
</div>
<div class="st-sheet-foot">
  <button class="st-btn st-btn-primary" data-sact="clear-yes">امسح الكل</button>
  <button class="st-btn st-btn-ghost" data-sact="close">إلغاء</button>
</div>`, {
            onAction(act) {
                if (act === 'close') { closeSheet(); return; }
                if (act === 'clear-yes') { closeSheet(); clearAllNotices(); }
            },
        });
    }
    function clearAllNotices() {
        if (isAdmin()) {
            push(() => cloudState.client.clearAllNotices()
                .then(() => { cloudState.notices = []; toast('كل الرسايل اتمسحت'); render(); })
                .catch(e => { toast('مش قادر أمسح الرسايل: ' + (e.message || ''), 'error'); }));
            return;
        }
        /* a viewer clears their own inbox on this device */
        const ids = (cloudState.notices || []).map(n => n.id);
        const d = dismissedIds();
        ids.forEach(id => { if (d.indexOf(id) < 0) d.push(id); });
        data.settings.dismissedNotices = d.slice(-300);
        touch();
        toast('الرسايل اتشالت من عندك');
        render();
    }
    function sendNotice() {
        if (!cloudState.client || !isAdmin() || cloudState.noticeBusy) return;
        const t = mount.querySelector('#nt-title');
        const b = mount.querySelector('#nt-body');
        const title = t ? t.value.trim() : '';
        const body = b ? b.value.trim() : '';
        if (!title) { toast('اكتب عنوان الرسالة', 'error'); return; }
        cloudState.noticeBusy = true; render();
        push(() => cloudState.client.addNotice({ kind: 'broadcast', title, body })
            .then(() => { cloudState.noticeBusy = false; toast('الرسالة اتبعتت لكل الطلاب'); return refreshNotices(false); })
            .catch(e => { cloudState.noticeBusy = false; cloudState.error = 'مش قادر أبعت الرسالة: ' + (e.message || ''); render(); }));
    }
    function deleteNotice(id) {
        if (!isAdmin()) return;
        push(() => cloudState.client.deleteNotice(id)
            .then(() => { cloudState.notices = (cloudState.notices || []).filter(n => n.id !== id); render(); })
            .catch(e => { cloudState.error = 'مش قادر أمسح الرسالة: ' + (e.message || ''); render(); }));
    }

    let cloudRetryTimer = 0;
    let cloudRetryDelay = 0;
    function scheduleCloudRetry() {
        if (cloudRetryTimer) return;
        cloudRetryDelay = Math.min(cloudRetryDelay ? cloudRetryDelay * 2 : 4000, 60000);
        cloudRetryTimer = setTimeout(() => {
            cloudRetryTimer = 0;
            void initCloud({ quiet: true });
        }, cloudRetryDelay);
    }

    /* the client is created from a module that can be a build behind the app
       (a cached shell): never assume a newer method is there */
    async function refreshNow() {
        if (!cloudState.client || typeof cloudState.client.refreshSession !== 'function') return { session: null, error: null };
        return withTimeout(cloudState.client.refreshSession(), 15000, 'السيرفر مش بيرد')
            .catch(() => ({ session: null, error: null }));
    }

    async function initCloud(opts) {
        const quiet = !!(opts && opts.quiet);
        const cfg = cloudCfg();
        if (!cfg.enabled) { cloudState.ready = false; cloudState.client = null; return; }
        try {
            if (!cloudState.client) cloudState.client = createCloud({ url: cfg.url, key: cfg.key, storage: authStore() });
            let sess = await withTimeout(cloudState.client.session(), 15000, 'السيرفر مش بيرد');
            let err = cloudState.client.authError();
            /* the client drops the stored session when a refresh is refused; put
               the last good copy back once, then let the server decide again */
            if (!sess && !err && !cloudState.restoreTried && hasSavedSession()) {
                cloudState.restoreTried = true;
                const { raw, backup } = savedSessionRaw();
                const keep = raw || backup;
                if (keep) {
                    lsSet(AUTH_KEY, keep);
                    data.cloudAuth = data.cloudAuth || {};
                    data.cloudAuth[AUTH_KEY] = keep;
                    sess = await withTimeout(cloudState.client.session(), 15000, 'السيرفر مش بيرد');
                    err = cloudState.client.authError();
                }
            }
            /* an expired access token is not a sign-out: refresh it quietly so a
               deploy (or a long pause) never costs the user a re-login */
            if (sess && sess.user && sess.expires_at && (Number(sess.expires_at) * 1000) < Date.now() + 30000) {
                const fresh = await refreshNow();
                if (fresh && fresh.session && fresh.session.user) { sess = fresh.session; err = null; }
                else if (fresh && fresh.error) { err = fresh.error; sess = null; }
                else sess = null;
            }
            /* nothing usable left: one silent refresh attempt before deciding
               whether we are offline or really signed out */
            if (!sess) {
                const fresh = await refreshNow();
                if (fresh && fresh.session && fresh.session.user) { sess = fresh.session; err = null; }
                else if (fresh && fresh.error && !err) err = fresh.error;
            }
            cloudState.ready = true;
            cloudRetryDelay = 0;
            if (sess && sess.user) {
                cloudState.user = sess.user;
                cloudState.authFailed = false;
                cloudState.offline = false;
                cloudState.error = '';
                await pullCloud();
                return;
            }
            /* no session and no auth error is not "offline": when the server
               answers, the session is really gone. Say it instead of serving a
               library whose files can never open. */
            if (!err) {
                const online = (typeof cloudState.client.reachable === 'function')
                    ? await cloudState.client.reachable().catch(() => false)
                    : false;
                if (online) err = { message: 'no session', code: 'no_session', name: 'AuthSessionMissingError', status: 401 };
            }
            if (err && !authErrorRetryable(err)) {
                /* really signed out (revoked or expired elsewhere) — only now ask */
                cloudState.user = null;
                cloudState.role = '';
                cloudState.authFailed = true;
                cloudState.offline = false;
                /* only say «انتهت» to someone who was signed in before; a first
                   visit just gets the normal sign-in screen */
                let had = false;
                try { const sv = savedSessionRaw(); had = !!(sv.raw || sv.backup); } catch (e) {}
                cloudState.error = had ? 'الجلسة انتهت — سجّل دخول تاني وكل حاجة هترجع زي ما هي. المحتوى اللي على جهازك مش هيتأثر.' : '';
                lsDel(AUTH_BACKUP);
                render();
                return;
            }
            /* network trouble: keep the session we already have and retry */
            cloudState.offline = true;
            if (!quiet && !cloudState.user) cloudState.error = '';
            scheduleCloudRetry();
            render();
        } catch (e) {
            cloudState.ready = false;
            cloudState.offline = true;
            if (!quiet) cloudState.error = 'السيرفر مش متاح دلوقتي — التطبيق شغال من النسخة المحفوظة على جهازك.';
            scheduleCloudRetry();
        }
    }
    function retryCloudNow() {
        cloudRetryDelay = 0;
        if (cloudRetryTimer) { clearTimeout(cloudRetryTimer); cloudRetryTimer = 0; }
        if (cloudState.client || cloudCfg().enabled) void initCloud({ quiet: true });
    }

    async function pullCloud() {
        if (!cloudState.client || !cloudState.user) return false;
        try {
            const doc = await withTimeout(cloudState.client.loadSnapshot(), 20000, 'السيرفر مش بيرد — جرّب تاني');
            /* توقيتات الجهاز (إمتى خلّصت/فتحت) مش متخزنة على السيرفر — نحافظ عليها بعد كل سحب */
            const localStamps = {};
            (data.items || []).forEach(i => { if (i.doneAt || i.openedAt) localStamps[i.id] = { doneAt: i.doneAt, openedAt: i.openedAt }; });
            data.subjects = doc.subjects;
            data.items = doc.items.map(i => {
                const k = localStamps[i.id];
                if (!k) return i;
                return Object.assign({}, i, { doneAt: k.doneAt || i.doneAt, openedAt: k.openedAt || i.openedAt });
            });
            data.exams = doc.exams;
            data.attempts = doc.attempts;
            cloudState.profiles = doc.profiles;
            const mine = doc.profiles.find(x => x.id === cloudState.user.id);
            cloudState.role = mine ? mine.role : 'viewer';
            if (mine && mine.status === 'removed') {
                cloudState.blocked = true;
                data.subjects = []; data.items = []; data.exams = []; data.attempts = [];
                touch(); render();
                return false;
            }
            cloudState.blocked = false;
            void cloudState.client.touchMe();
            if (!cloudState.welcomed) {
                cloudState.welcomed = true;
                void cloudState.client.sendWelcome().then(() => refreshNotices(true)).catch(() => {});
            }
            linkLocalCopies();
            cloudState.error = '';
            cloudState.syncedAt = nowTs();
            touch();
            render();
            void refreshNotices(true);
            return true;
        } catch (e) {
            cloudState.error = 'مفيش نت دلوقتي — التطبيق شغال من النسخة المحفوظة على جهازك، وأول ما الاتصال يرجع هيزامن لوحده.';
            render();
            return false;
        }
    }

    function validName(v) {
        const t = String(v || '').trim();
        if (t.length < 2) return 'الاسم لازم حرفين على الأقل';
        if (t.length > 40) return 'الاسم طويل أوي — اختصره';
        if (!/^[\p{L}][\p{L}\s'’.-]*$/u.test(t)) return 'الاسم لازم حروف بس — من غير أرقام أو رموز';
        const letters = t.replace(/[^\p{L}]/gu, '').toLowerCase();
        if (letters.length < 2) return 'اكتب اسمك الحقيقي';
        if (new Set(letters).size < 2) return 'الاسم مش واضح — اكتب اسمك الحقيقي';
        if (/(.)\1{2,}/.test(letters)) return 'الاسم فيه حروف مكررة كتير — اكتب اسمك الحقيقي';
        if (/^(asdf|sdfg|dfgh|fghj|qwer|wert|erty|zxcv|xcvb|hjkl|test|user|admin|name|abc|abcd|asdfasdf|testtest|qwerty)$/.test(letters)) return 'ده مش اسم — اكتب اسمك الحقيقي';
        if (/^[a-z]{5,}$/.test(letters) && !/[aeiouy]/.test(letters)) return 'ده مش اسم — اكتب اسمك الحقيقي';
        return '';
    }

    /* رسائل الدخول بالعربي + إظهار الخطأ حتى لو التركيز جوه خانة (من غير ما نمسح المكتوب) */
    function authErrMsg(e) {
        const m = String((e && e.message) || '');
        if (/invalid login credentials/i.test(m)) return 'الإيميل أو كلمة السر غلط — جرّب تاني';
        if (/email not confirmed/i.test(m)) return 'لازم تأكد إيميلك الأول — بص على صندوق الوارد';
        if (/user already registered|already been registered/i.test(m)) return 'الإيميل ده متسجل قبل كده — جرّب تدخل';
        if (/password should be at least|password is too short/i.test(m)) return 'كلمة السر 8 حروف على الأقل';
        if (/rate limit|too many requests/i.test(m)) return 'محاولات كتير في وقت قصير — استنى شوية وجرّب تاني';
        if (/network|fetch|timeout/i.test(m)) return 'السيرفر مش بيرد — اتأكد من النت وجرّب تاني';
        return m || 'مش قادر أدخل دلوقتي — جرّب تاني';
    }
    function showAuthError(msg) {
        cloudState.error = msg;
        try {
            const ae = document.activeElement;
            if (ae && /^(INPUT|TEXTAREA)$/.test(ae.tagName) && String(ae.id || '').indexOf('au-') === 0) ae.blur();
        } catch (e) {}
        ui.pendingRender = false;
        render();
    }
    async function doSignUp({ name, email, pass }) {
        cloudState.busy = true; cloudState.error = ''; render();
        try {
            if (email) await withTimeout(cloudState.client.signUp({ email, password: pass, name }), 25000, 'السيرفر مش بيرد — جرّب تاني');
            else await withTimeout(cloudState.client.signUpGuest({ password: pass, name }), 25000, 'السيرفر مش بيرد — جرّب تاني');
            const sess = await withTimeout(cloudState.client.session(), 8000, 'السيرفر مش بيرد');
            cloudState.user = sess ? sess.user : null;
            cloudState.busy = false;
            lsDel(AUTH_OUT);
            cloudState.authFailed = false;
            cloudState.restoreTried = false;
            await pullCloud();
            toast(email ? 'تم تسجيل الدخول' : 'الحساب اتعمل على الجهاز ده');
            mount.innerHTML = shellHTML();
            go('#/library');
            render();
        } catch (e) {
            cloudState.busy = false;
            showAuthError(authErrMsg(e) || 'مش قادر أعمل الحساب');
        }
    }

    async function authSubmit() {
        if (!cloudState.client) { toast('السيرفر مش متظبط', 'error'); return; }
        const box = mount.querySelector('.st-auth-form');
        if (!box) return;
        const q = sel => { const el = box.querySelector(sel); return el ? el.value : ''; };
        const name = q('#au-name');
        const email = q('#au-email');
        const pass = q('#au-pass');
        const pass2 = q('#au-pass2');
        const mode = ui.authMode || 'in';
        const tab = ui.authTab || 'in';
        ui.authDraft = { name, email };
        cloudState.error = ''; cloudState.notice = '';

        /* 1. «نسيت كلمة السر» — send the reset link */
        if (mode === 'forgot') {
            if (!email.trim()) { toast('اكتب إيميلك الأول', 'error'); return; }
            cloudState.busy = true; render();
            try {
                await withTimeout(cloudState.client.resetPassword(email, location.origin + location.pathname),
                    25000, 'السيرفر مش بيرد — جرّب تاني');
                cloudState.busy = false;
                cloudState.notice = 'بعتنالك رسالة على ' + email.trim() + ' فيها لينك تغيير كلمة السر. افتح اللينك من نفس الموبايل، وهتلاقي شاشة تكتب فيها كلمة السر الجديدة.';
                render();
            } catch (e) {
                cloudState.busy = false;
                showAuthError(authErrMsg(e) || 'مش قادر أبعت الرسالة');
            }
            return;
        }

        /* 2. شاشة كلمة السر الجديدة (بعد ما يفتح لينك الرسالة) */
        if (mode === 'reset') {
            if (!pass || pass.length < 8) { toast('كلمة السر 8 حروف على الأقل', 'error'); return; }
            if (pass !== pass2) { toast('كلمتا السر مش متطابقتين', 'error'); return; }
            cloudState.busy = true; render();
            try {
                await withTimeout(cloudState.client.setNewPassword(pass), 25000, 'السيرفر مش بيرد — جرّب تاني');
                const sess = await withTimeout(cloudState.client.session(), 8000, 'السيرفر مش بيرد');
                cloudState.user = sess ? sess.user : null;
                cloudState.busy = false;
                ui.authMode = 'in';
                if (cloudState.user) { await pullCloud(); toast('كلمة السر اتغيرت ودخلت على حسابك'); go('#/library'); }
                else { cloudState.notice = 'كلمة السر اتغيرت. ادخل بيها دلوقتي.'; }
                render();
            } catch (e) {
                cloudState.busy = false;
                showAuthError(authErrMsg(e) || 'مش قادر أغيّر كلمة السر');
            }
            return;
        }

        if (tab === 'up') {
            const nameErr = validName(name);
            if (nameErr) { toast(nameErr, 'error'); return; }
            if (!pass || pass.length < 8) { toast('كلمة السر 8 حروف على الأقل', 'error'); return; }
            if (!email.trim()) { toast('اكتب الإيميل', 'error'); return; }
            if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) { toast('الإيميل مش مظبوط — اتأكد إنه مكتوب صح', 'error'); return; }
            return doSignUp({ name: name.trim(), email: email.trim(), pass });
        }
        if (!email.trim() || !pass) { toast('اكتب الإيميل وكلمة السر', 'error'); return; }
        cloudState.busy = true; render();
        try {
            await withTimeout(cloudState.client.signIn({ email, password: pass }), 25000, 'السيرفر مش بيرد — جرّب تاني');
            const sess = await withTimeout(cloudState.client.session(), 8000, 'السيرفر مش بيرد');
            cloudState.user = sess ? sess.user : null;
            cloudState.busy = false;
            lsDel(AUTH_OUT);
            cloudState.authFailed = false;
            cloudState.restoreTried = false;
            await pullCloud();
            toast('تم تسجيل الدخول');
            mount.innerHTML = shellHTML();
            go('#/library');
            render();
        } catch (e) {
            cloudState.busy = false;
            showAuthError(authErrMsg(e) || 'مش قادر أسجّل الدخول');
        }
    }

    async function cloudSignOut() {
        try { if (cloudState.client) await cloudState.client.signOut(); } catch (e) {}
        lsDel(AUTH_KEY); lsDel(AUTH_BACKUP); lsSet(AUTH_OUT, '1');
        if (data.cloudAuth) delete data.cloudAuth[AUTH_KEY];
        scheduleSave();
        cloudState.authFailed = false; cloudState.restoreTried = false;
        cloudState.user = null; cloudState.role = ''; cloudState.profiles = [];
        data.attempts = [];
        toast('خرجت من الحساب');
        mount.innerHTML = gateHTML();
        render();
    }

    function adminLabel() {
        const admins = (cloudState.profiles || []).filter(p => p.role === 'admin');
        if (!admins.length) return 'مفيش أدمن متسجل لسه — أول حساب يتعمل بيبقى أدمن.';
        return admins.map(a => a.name || a.id.slice(0, 8)).join('، ');
    }

    function accountPanelHTML() {
        const cfg = cloudCfg();
        if (!cfg.enabled) {
            return `<div class="st-panel"><p class="st-muted">السيرفر مش متظبط. حط رابط المشروع والمفتاح من "إعدادات السيرفر".</p>
  <button class="st-btn st-btn-soft" data-act="server">${icon('settings')} إعدادات السيرفر</button></div>`;
        }
        if (!cloudState.user) {
            return `<div class="st-panel">
  <p class="st-muted">مش داخل بحساب. سجّل دخولك عشان مكتبتك وتقدمك يتحفظوا على السيرفر ويظهروا على أي جهاز.</p>
  <button class="st-btn st-btn-primary" data-act="nav" data-screen="account">${icon('user')} تسجيل الدخول / حساب جديد</button>
  <p class="st-muted st-small">أول حساب يتعمل بيبقى الأدمن. الأدمن الحالي: ${esc(adminLabel())}</p>
</div>`;
        }
        const role = cloudState.role === 'admin' ? 'أدمن' : 'مشاهد';
        return `<div class="st-panel">
  <div class="st-row-between">
    <div><strong>${esc(cloudState.user.email || '')}</strong><p class="st-muted">${esc(role)}${isAdmin() ? ' · ' + esc(cfg.url.replace(/^https?:\/\//, '')) : ''}</p></div>
    <span class="st-chip" style="--c:#0f766e">${icon(cloudState.role === 'admin' ? 'key' : 'user')}</span>
  </div>
  ${canManage() ? `<p class="st-muted st-small">الأدمن: ${esc(adminLabel())}</p>` : ''}
  ${cloudState.syncedAt ? `<p class="st-muted st-small">آخر مزامنة: ${esc(fmtTime(cloudState.syncedAt))}</p>` : ''}
  <div class="st-panel-actions">
    ${canManage() ? `<button class="st-btn st-btn-soft" data-act="cloud-refresh">${icon('download')} تحديث من السيرفر</button>` : ''}
    <button class="st-btn st-btn-ghost" data-act="cloud-signout">تسجيل خروج</button>
  </div>
  ${canManage() ? '' : '<p class="st-muted st-small">حسابك مشاهد: بتتفرج على المحاضرات وتحل الامتحانات. إضافة المواد والملفات للأدمن.</p>'}
</div>`;
    }

    function cloudBannerHTML() {
        const cfg = cloudCfg();
        /* أدمن فاتح وضع الطالب: لازم يبقى فيه طريق واضح للرجوع، وإلا أدوات الأدمن تختفي من غير ما يعرف */
        if (roleAdmin() && studentView()) {
            return `<div class="st-banner is-view"><span>${icon('eye')} إنت شايف التطبيق بوضع الطالب.</span><button class="st-btn st-btn-soft st-btn-sm" data-act="view-mode" data-mode="admin">رجوع لوضع الأدمن</button></div>`;
        }
        if (!cfg.enabled || cloudState.user) {
            if (cloudState.error) {
                return `<div class="st-banner is-warn">${icon('alert')}<span>${esc(cloudState.error)}</span></div>`;
            }
            return '';
        }
        return `<div class="st-banner">${icon('cloud')}<span>مكتبتك على الجهاز ده بس. سجّل دخولك عشان تتفتح من أي جهاز.</span>
  <button class="st-btn st-btn-soft st-banner-btn" data-act="nav" data-screen="account">تسجيل الدخول</button></div>`;
    }

    function accountHTML() {
        const tab = ui.authTab || 'in';
        const mode = ui.authMode || 'in';
        /* a password-recovery link creates a session first; the set-password
           form still has to win over the signed-in panel */
        if (cloudState.user && mode !== 'reset') {
            return `<div class="st-section-head"><h3>الحساب</h3></div>${accountPanelHTML()}`;
        }
        const draft = ui.authDraft || { name: '', email: '' };
        if (mode === 'forgot' || mode === 'reset') {
            const isReset = mode === 'reset';
            return `
<div class="st-section-head"><h3>${isReset ? 'كلمة السر الجديدة' : 'نسيت كلمة السر'}</h3></div>
<div class="st-panel">
  <p class="st-muted">${isReset
      ? 'اكتب كلمة السر الجديدة مرتين، وهتتحفظ على حسابك على طول.'
      : 'اكتب إيميلك وهنبعتلك لينك تغيّر بيه كلمة السر. اللينك صالح لمرة واحدة.'}</p>
  <div class="st-auth-form">
    ${isReset ? '' : `<label class="st-label" for="au-email">الإيميل</label>
    <input id="au-email" class="st-input" type="email" inputmode="email" dir="ltr" autocomplete="email" placeholder="name@example.com" value="${esc(draft.email || '')}">`}
    ${isReset ? `<label class="st-label" for="au-pass">كلمة السر الجديدة</label>
    <input id="au-pass" class="st-input" type="password" dir="ltr" autocomplete="new-password" placeholder="8 حروف على الأقل">
    <label class="st-label" for="au-pass2">اكتبها تاني</label>
    <input id="au-pass2" class="st-input" type="password" dir="ltr" autocomplete="new-password" placeholder="••••••••">` : ''}
    <button type="button" class="st-btn st-btn-primary st-btn-block" data-act="auth-submit" ${cloudState.busy ? 'disabled' : ''}>${cloudState.busy ? 'لحظة…' : (isReset ? 'احفظ كلمة السر' : 'ابعت لينك التغيير')}</button>
    ${cloudState.notice ? `<p class="st-ok">${esc(cloudState.notice)}</p>` : ''}
    ${cloudState.error ? `<p class="st-error">${esc(cloudState.error)}</p>` : ''}
  </div>
  <button type="button" class="st-btn st-btn-soft st-btn-block" data-act="auth-back">رجوع لتسجيل الدخول</button>
</div>`;
        }
        return `
<div class="st-section-head"><h3>الحساب</h3></div>
<div class="st-panel">
  <p class="st-muted">المكتبة بتفتح بعد تسجيل الدخول. دخولك بيحفظ موادك وتقدمك ونتايج امتحاناتك على حسابك، وتلاقيهم على أي جهاز.</p>
  <div class="st-segment" role="tablist">
    <button type="button" class="st-seg" data-act="auth-tab" data-tab="in" aria-selected="${tab === 'in'}">دخول</button>
    <button type="button" class="st-seg" data-act="auth-tab" data-tab="up" aria-selected="${tab === 'up'}">حساب جديد</button>
  </div>
  <div class="st-auth-form">
    ${tab === 'up' ? `<label class="st-label" for="au-name">الاسم</label>
    <input id="au-name" class="st-input" type="text" autocomplete="name" placeholder="اسمك" value="${esc(draft.name || '')}">` : ''}
    <label class="st-label" for="au-email">الإيميل</label>
    <input id="au-email" class="st-input" type="email" inputmode="email" dir="ltr" autocomplete="email" placeholder="name@example.com" value="${esc(draft.email || '')}">
    <label class="st-label" for="au-pass">كلمة السر</label>
    <input id="au-pass" class="st-input" type="password" dir="ltr" autocomplete="${tab === 'up' ? 'new-password' : 'current-password'}" placeholder="••••••••">
    <button type="button" class="st-btn st-btn-primary st-btn-block" data-act="auth-submit" ${cloudState.busy ? 'disabled' : ''}>${cloudState.busy ? 'لحظة…' : (tab === 'up' ? 'اعمل حساب' : 'دخول')}</button>
    ${tab === 'up' ? '' : '<button type="button" class="st-btn st-btn-ghost st-btn-block" data-act="auth-forgot">نسيت كلمة السر؟</button>'}
    ${cloudState.error ? `<p class="st-error">${esc(cloudState.error)}</p>` : ''}
  </div>
</div>`;
    }

    function statsHTML() {
        const attempts = data.attempts || [];
        const vids = data.items.filter(i => i.fileKind === 'video');
        const watched = vids.filter(i => i.watched || i.done);
        const avg = attempts.length ? Math.round(attempts.reduce((a, b) => a + (Number(b.percent) || 0), 0) / attempts.length) : 0;
        const byItem = id => itemById(id);
        const streak = studyStreak();
        if (isAdmin()) void loadAdminProgress();
        const admin = isAdmin() ? adminStats() : null;
        const worst = weakestSection();
        const rank = subjectRanking();
        const subs = visibleSubjects();
        return `
<div class="st-section-head"><h3>إحصائياتك</h3></div>
<div class="st-panel">
  <div class="st-stat-row">
    <div class="st-stat"><b>${watched.length}</b><span>فيديو اتشاف</span></div>
    <div class="st-stat"><b>${vids.length}</b><span>فيديو</span></div>
    <div class="st-stat"><b>${attempts.length}</b><span>امتحان</span></div>
    <div class="st-stat"><b>${avg}%</b><span>متوسط النتايج</span></div>
  </div>
  <p class="st-muted st-small">${cloudState.user ? 'الإحصائيات دي محفوظة على حسابك وبتظهر على أي جهاز.' : 'الإحصائيات دي على الجهاز ده بس. سجّل دخولك عشان تتحفظ على حسابك.'}</p>
</div>
<div class="st-section-head"><h3>هدف الأسبوع</h3></div>
<div class="st-panel">
  ${(() => {
            const goal = getGoal();
            const done = weeklyLecturesDone();
            if (!goal) {
                return `<div class="st-goal-row">
    <div class="st-goal-text"><b>لسه محددتش هدف</b><small>لو حابب، حدد كام محاضرة تحب تخلصها في الأسبوع.</small></div>
    <button class="st-btn st-btn-soft st-btn-sm" data-act="goal-set">حدد هدفك</button>
  </div>`;
            }
            const left = Math.max(0, goal - done);
            const pctGoal = Math.min(100, Math.round((done / goal) * 100));
            return `<div class="st-goal-row">
    <div class="st-goal-text">
      <b>${done} من ${goal} محاضرة</b>
      <small>${left ? 'فاضل ' + left + ' محاضرة عشان تخلص هدفك' : 'خلصت هدف الأسبوع 👏'}</small>
    </div>
    <button class="st-btn st-btn-ghost st-btn-sm" data-act="goal-set">تعديل</button>
  </div>
  <span class="st-bar"><i style="width:${pctGoal}%"></i></span>`;
        })()}
</div>
<div class="st-section-head"><h3>بصّة سريعة</h3></div>
<div class="st-panel">
  <div class="st-mini-grid">
    <div class="st-mini">
      <span>${icon('spark')} أيام على التوالي</span>
      <b>${streak} ${streak === 1 ? 'يوم' : 'أيام'}</b>
      <small>${streak ? 'كمّل كده عشان السلسلة متتقطعش' : 'ابدأ النهاردة وخلّي السلسلة تبدأ'}</small>
    </div>
    <div class="st-mini">
      <span>${icon('target')} أضعف جزء</span>
      <b>${worst ? esc(worst.short) + ' · ' + worst.percent + '%' : 'مفيش بيانات'}</b>
      <small>${worst ? 'في ' + esc(worst.subject) + ' — خلصت ' + worst.done + ' من ' + worst.total : 'زوّد عناصر عشان أعرف أقولك إيه أضعف حاجة'}</small>
    </div>
  </div>
</div>
<div class="st-section-head"><h3>تقدمك في كل مادة</h3></div>
<div class="st-panel">
  ${subs.length ? subs.map(s => {
            const p = subjectProgress(s.id);
            const words = sectionWords(s.id);
            return `<div class="st-progress-row">
    <div class="st-progress-head"><span>${esc(s.name)}</span><b>${p.percent}%</b></div>
    <span class="st-bar"><i style="width:${p.percent}%"></i></span>
    <p class="st-muted st-small">${words.length ? words.join(' · ') : 'لسه مفيش عناصر في المادة دي'}</p>
  </div>`;
        }).join('') : '<p class="st-muted">مفيش مواد لسه.</p>'}
</div>
<div class="st-section-head"><h3>ترتيب المواد — إيه اللي محتاج شغل</h3></div>
<div class="st-panel">
  ${rank.length ? rank.map((x, i) => `<div class="st-rank-row${i === 0 && x.p.percent < 100 ? ' is-worst' : ''}">
    <span class="st-rank-num">${i + 1}</span>
    <span class="st-rank-name">${esc(x.s.name)}</span>
    <span class="st-rank-pct">${x.p.percent}%</span>
    ${i === 0 && x.p.percent < 100 ? '<span class="st-item-tag is-priv">محتاجة شغل</span>' : ''}
  </div>`).join('') : '<p class="st-muted">لسه مفيش مواد فيها عناصر.</p>'}
</div>
<div class="st-section-head"><h3>حاجات واقفة — بدأتها ومسيبتها</h3></div>
<div class="st-panel">
  ${(() => {
            const stuck = stuckItems();
            if (!stuck.length) return '<p class="st-muted">مفيش حاجة واقفة. تمام كده.</p>';
            return stuck.map(it => {
                const s2 = subjectById(it.subjectId);
                return `<div class="st-stuck-row">
    <div class="st-stuck-text"><strong>${esc(it.title)}</strong><small>${esc(s2 ? s2.name : '')} · ${esc((SECTION[it.section] || {}).name || '')}</small></div>
    <button class="st-btn st-btn-soft st-btn-sm" data-act="open-item" data-id="${it.id}">روح لها</button>
  </div>`;
            }).join('');
        })()}
</div>
${admin ? `<div class="st-section-head"><h3>إحصائيات الطلبة</h3></div>
<div class="st-panel">
  <div class="st-stat-row">
    <div class="st-stat"><b>${admin.registered}</b><span>طالب مسجل</span></div>
    <div class="st-stat"><b>${admin.active}</b><span>نشط آخر ٧ أيام</span></div>
    <div class="st-stat"><b>${admin.topName ? esc(admin.topName) : '—'}</b><span>${admin.topCount ? 'أكتر مادة بتتفتح · ' + admin.topCount + ' مرة' : 'مفيش فتح لسه'}</span></div>
  </div>
</div>` : ''}
<div class="st-section-head"><h3>نتايج الامتحانات — آخر نتيجة وأحسن نتيجة</h3></div>
<div class="st-panel">
  ${(() => {
            const res = examResults();
            if (!res.length) return '<p class="st-muted">لسه مفيش امتحانات متسجلة.</p>';
            return `<div class="st-exam-table">
    <div class="st-exam-table-head"><span>الامتحان</span><span>آخر نتيجة</span><span>أحسن نتيجة</span></div>
    ${res.map(r => `<div class="st-exam-table-row">
      <span class="st-exam-name">${esc(r.it.title)}<small>${r.count} محاولة</small></span>
      <span class="st-exam-cell">${r.last.percent}%<small>${esc(fmtTime(r.last.at))}</small></span>
      <span class="st-exam-cell is-best">${r.best.percent}%</span>
    </div>`).join('')}
  </div>`;
        })()}
</div>`;
    }

    /* ---------- uploads to the bucket ---------- */
    function fmtMB(bytes) {
        const mb = (Number(bytes) || 0) / (1024 * 1024);
        return (mb >= 10 ? Math.round(mb) : Math.round(mb * 10) / 10) + ' م.ب';
    }
    function startUpload(it, blob) {
        const entry = {
            id: it.id, name: blob.name || it.title || 'ملف', loaded: 0, total: blob.size || 0,
            percent: 0, state: 'up', error: '', startedAt: nowTs(),
        };
        uploads.unshift(entry);
        paintUploads();
        const run = async () => {
            try {
                const up = await cloudState.client.uploadWithProgress(it.id, blob, entry.name, (loaded, total) => {
                    entry.loaded = loaded; entry.total = total || entry.total;
                    entry.percent = entry.total ? Math.min(100, Math.round((loaded / entry.total) * 100)) : 0;
                    paintUploads();
                });
                if (up && up.path) {
                    it.cloudPath = up.path;
                    entry.percent = 100;
                    entry.state = 'done';
                    touch();
                    pushItem(it);
                    paintUploads();
                    setTimeout(() => { const i = uploads.indexOf(entry); if (i >= 0) uploads.splice(i, 1); paintUploads(); }, 2200);
                }
            } catch (e) {
                entry.state = 'error';
                entry.error = (e && e.message) || 'الرفع فشل';
                paintUploads();
                toast('الرفع فشل: ' + entry.error, 'error');
                setTimeout(() => { const i = uploads.indexOf(entry); if (i >= 0) uploads.splice(i, 1); paintUploads(); }, 15000);
            }
        };
        run();
    }
    function uploadsHTML() {
        if (!uploads.length) return '';
        return uploads.map(u => {
            if (u.state === 'error') {
                return `<div class="st-up is-error">${icon('alert')}<div class="st-up-body"><b>${esc(u.name)}</b><span>${esc(u.error)}</span></div></div>`;
            }
            if (u.state === 'done') {
                const doneText = u.kind === 'down' ? 'اتحفظ على جهازك ' + fmtMB(u.total) : 'اترفع ' + fmtMB(u.total);
                return `<div class="st-up is-done">${icon('check')}<div class="st-up-body"><b>${esc(u.name)}</b><span>${doneText}</span></div></div>`;
            }
            return `<div class="st-up">${icon(u.kind === 'down' ? 'download' : 'upload')}<div class="st-up-body">
      <b>${esc(u.name)}</b>
      <span>${u.percent}% · ${fmtMB(u.loaded)} من ${fmtMB(u.total)}</span>
      <span class="st-up-bar"><i style="width:${u.percent}%"></i></span>
    </div></div>`;
        }).join('');
    }
    function paintUploads() {
        const host = mount.querySelector('#st-uploads');
        if (!host) return;
        host.innerHTML = uploadsHTML();
        host.style.display = uploads.length ? '' : 'none';
    }

    /* ---------- routing ---------- */
    function go(path) {
        const clean = String(path || '').replace(/^#+/, '');
        if (mode !== 'hosted') {
            try { if (location.hash !== '#' + clean) location.hash = '#' + clean; } catch (e) {}
        }
        applyRoute(clean);
    }
    function applyRoute(path) {
        const parts = String(path || '').replace(/^#+\/?/, '').split('/').filter(Boolean);
        const head = parts[0] || 'library';
        if (head === 'subject' && parts[1]) {
            ui.screen = 'subject'; ui.subjectId = parts[1];
            /* no section in the route: the subject screen shows the sections list */
            ui.tab = SECTION[parts[2]] ? parts[2] : '';
            /* every entry into a section starts at its first level: no memory of
               the last sub-choice (البصمجة / امتحانات الأجزاء ...) */
            ui.qView = ''; ui.sumView = ''; ui.doneView = false;
        } else if (head === 'search') { ui.screen = 'search'; }
        else if (head === 'settings') { ui.screen = 'settings'; }
        else if (head === 'exam' && parts[1]) {
            ui.screen = 'exam';
            if (!ui.examRun || ui.examRun.itemId !== parts[1]) {
                const it = itemById(parts[1]);
                const ex = it ? examOfItem(it) : null;
                const resumed = ex ? resumeExam(parts[1]) : null;
                ui.examRun = ex ? (resumed || { itemId: parts[1], examId: ex.id, index: 0, answers: {}, submitted: false, result: null }) : null;
                if (!ui.examRun) ui.screen = 'library';
                else if (resumed && Object.keys(resumed.answers).length) {
                    setTimeout(() => toast('رجعت لنفس السؤال، وإجاباتك اللي كتبتها محفوظة'), 400);
                }
            }
        }
        else if (head === 'stats') { ui.screen = 'stats'; }
        else if (head === 'account') { ui.screen = 'account'; }
        else if (head === 'users') { ui.screen = isAdmin() ? 'users' : 'library'; if (isAdmin()) setTimeout(() => { void refreshUsers(); }, 200); }
        else if (head === 'settings' && roleAdmin()) { setTimeout(() => { void refreshUsers(); void refreshNotices(true); }, 200); }
        else if (head === 'notices') { ui.screen = 'notices'; setTimeout(() => { markAllRead(); render(); }, 400); }
        else { ui.screen = 'library'; }
        render();
    }
    function currentPath() {
        if (ui.screen === 'subject' && ui.subjectId) return '#/subject/' + ui.subjectId + (ui.tab ? '/' + ui.tab : '');
        if (ui.screen === 'search') return '#/search';
        if (ui.screen === 'settings') return '#/settings';
        if (ui.screen === 'stats') return '#/stats';
        if (ui.screen === 'account') return '#/account';
        if (ui.screen === 'notices') return '#/notices';
        if (ui.screen === 'users') return '#/users';
        return '#/library';
    }

    /* ---------- shell ---------- */
    function shellHTML() {
        return `
<div class="st-app" data-theme="${esc(data.settings.theme)}" data-mode="${esc(mode)}">
  <div class="st-shell">
    <header class="st-top">
      <div class="st-brand">
        <span class="st-brand-mark">${logoMark(34)}</span>
        <span class="st-brand-text"><strong>${APP_NAME}</strong><small>${APP_TAGLINE}</small></span>
      </div>
      <div class="st-top-actions">
        <span class="st-save-badge" data-state=""></span>
        <button class="st-icon-btn st-bell" data-act="nav" data-screen="notices" aria-label="الرسايل والإشعارات">${icon('bell')}${unreadCount() ? `<span class="st-bell-dot">${unreadCount() > 9 ? '9+' : unreadCount()}</span>` : ''}</button>
        <button class="st-icon-btn" data-act="theme" aria-label="تبديل الوضع">${data.settings.theme === 'dark' ? icon('sun') : icon('moon')}</button>
        <button class="st-icon-btn" data-act="settings" aria-label="الإعدادات">${icon('settings')}</button>
      </div>
    </header>
    <div class="st-uploads" id="st-uploads" aria-live="polite"></div>
    <nav class="st-nav" aria-label="التنقل">
      ${navBtn('library', 'folder', 'المكتبة')}
      ${navBtn('search', 'search', 'بحث')}
      ${navBtn('stats', 'chart', 'إحصائيات')}
      ${navBtn('settings', 'settings', 'الإعدادات')}
    </nav>
    <main class="st-main" id="st-main"></main>
    <footer class="st-foot">
      <span class="st-foot-brand">${APP_NAME}</span>
      <span class="st-foot-dot">·</span>
      <span>${mode === 'hosted' ? 'نسخة اللينك — ثبّت التطبيق عشان الملفات تتحفظ على جهازك' : (cloudState.user ? 'بياناتك متزامنة على حسابك' : 'بياناتك وملفاتك محفوظة على جهازك')}</span>
      <span class="st-foot-dot">·</span>
      <span>v${APP_VERSION}</span>
      ${ui.lastError ? `<span class="st-foot-dot">·</span><span class="st-foot-err">${esc(ui.lastError)}</span>` : ''}
    </footer>
  </div>
  <div class="st-sheets" aria-live="polite"></div>
  <div class="st-toasts" aria-live="polite"></div>
</div>`;
    }
    function navBtn(screen, ico, label) {
        return `<button class="st-nav-btn" data-act="nav" data-screen="${screen}" aria-current="${ui.screen === screen ? 'page' : 'false'}">${icon(ico)}<span>${label}</span></button>`;
    }

    function gateHTML() {
        return `<div class="st-gate" data-theme="${data.settings.theme === 'light' ? 'light' : 'dark'}">
  <div class="st-gate-head">
    <span class="st-brand-mark">${logoMark(46)}</span>
    <h1>${APP_NAME}</h1>
    <p>${APP_TAGLINE}</p>
  </div>
  <div class="st-gate-body">${accountHTML()}</div>
  <p class="st-gate-foot">${APP_NAME} · v${APP_VERSION}</p>
  <div class="st-sheets" aria-live="polite"></div>
  <div class="st-toasts" aria-live="polite"></div>
</div>`;
    }
    function paintGate() {
        const host = mount.querySelector('.st-gate');
        if (host) { host.outerHTML = gateHTML(); }
        else { mount.innerHTML = gateHTML(); }
    }
    function ensureShell() {
        if (!mount.querySelector('.st-app')) mount.innerHTML = shellHTML();
    }
    function render() {
        /* لو المستخدم بيكتب في شاشة الدخول، متعيدش رسمها في النص —
           إعادة الرسم بتفضّي خانة كلمة السر وانت بتكتب */
        try {
            const ae = document.activeElement;
            if (ae && mount.contains(ae) && /^(INPUT|TEXTAREA)$/.test(ae.tagName) && String(ae.id || '').indexOf('au-') === 0) {
                ui.pendingRender = true;
                return;
            }
        } catch (e) {}
        if (gateOn()) { paintGate(); return; }
        ensureShell();
        const app = mount.querySelector('.st-app');
        if (!app) return;
        app.dataset.theme = data.settings.theme;
        const main = app.querySelector('.st-main');
        if (!main) return;
        let html = '';
        if (cloudState.blocked) html = blockedHTML();
        else if (ui.screen === 'subject') html = subjectHTML(ui.subjectId);
        else if (ui.screen === 'exam') html = examScreenHTML();
        else if (ui.screen === 'search') html = searchHTML();
        else if (ui.screen === 'settings') html = settingsHTML();
        else if (ui.screen === 'stats') html = statsHTML();
        else if (ui.screen === 'account') html = accountHTML();
        else if (ui.screen === 'notices') html = noticesHTML();
        else if (ui.screen === 'users') html = usersHTML();
        else html = libraryHTML();
        main.innerHTML = updateBannerHTML() + '<div class="st-screen" data-screen="' + ui.screen + '">' + html + '</div>';
        app.querySelectorAll('.st-nav-btn').forEach(b => {
            b.setAttribute('aria-current', b.dataset.screen === ui.screen ? 'page' : 'false');
        });
        const themeBtn = app.querySelector('[data-act="theme"]');
        if (themeBtn) themeBtn.innerHTML = data.settings.theme === 'dark' ? icon('sun') : icon('moon');
        const bellBtn = app.querySelector('.st-bell');
        if (bellBtn) {
            const u = unreadCount();
            bellBtn.innerHTML = icon('bell') + (u ? `<span class="st-bell-dot">${u > 9 ? '9+' : u}</span>` : '');
            bellBtn.setAttribute('aria-label', u ? 'الرسايل والإشعارات — ' + u + ' جديد' : 'الرسايل والإشعارات');
        }
        paintSaveBadge();
        paintUploads();
        if (ui.screen === 'search') { const q = app.querySelector('#st-q'); if (q && document.activeElement !== q) { q.focus(); try { q.setSelectionRange(q.value.length, q.value.length); } catch (e) {} } }
        if (ui.screen === 'settings') void paintUsage();
        if (ui.screen === 'subject') {
            const active = mount.querySelector('.st-tab[aria-selected="true"]');
            if (active && active.scrollIntoView) { try { active.scrollIntoView({ inline: 'center', block: 'nearest' }); } catch (e) {} }
        }
    }

    /* ---------- library screen ---------- */
    function libraryHTML() {
        const o = overallProgress();
        const resume = lastOpenedItem();
    const resumeHTML = resume ? (() => {
        const rs = subjectById(resume.subjectId);
        return `
<button class="st-resume" data-act="open-item" data-id="${resume.id}">
  <span class="st-resume-ico">${icon('play', 'st-ico-flip')}</span>
  <span class="st-resume-text">
<span class="st-resume-label">كمّل منين ما وقفت</span>
<strong>${esc(resume.title)}</strong>
<small>${esc(rs ? rs.name : '')} · ${esc((SECTION[resume.section] || {}).name || '')}</small>
  </span>
  <span class="st-resume-go">${icon('back', 'st-ico-flip')}</span>
</button>`;
    })() : '';
        if (!visibleSubjects().length) {
        return cloudBannerHTML() + `
<section class="st-hero">
  <div class="st-hero-text">
    <p class="st-eyebrow">${icon('spark')} مكتبتك الشخصية</p>
    <h2>${canManage() ? 'ابدأ من أول مادة' : 'مكتبتك'}</h2>
    <p class="st-hero-sub">كل مادة ليها ٤ أقسام: شرح المحاضرات، الملخصات، البصمجة، والأسئلة. الملفات بتتخزن على حسابك وعلى جهازك.</p>
  </div>
</section>
<div class="st-empty">
  <div class="st-empty-art">${emptyArt()}</div>
  <h3>${canManage() ? 'مفيش مواد لسه' : 'مفيش مواد متاحة لسه'}</h3>
  <p>${canManage() ? 'ابدأ بمادتك الأولى: اكتب اسمها، وبعدها ارفع محاضراتها وملخصاتها وأسئلتها.' : 'لسه مفيش مواد اتنشرت. ارجع تاني بعد شوية.'}</p>
  ${canManage() ? `<button class="st-btn st-btn-primary" data-act="add-subject">${icon('plus')} ضيف مادتك الأولى</button>` : ''}
</div>`;
        }
        return cloudBannerHTML() + `
<section class="st-hero">
  <div class="st-hero-text">
    <p class="st-eyebrow">${icon('spark')} مكتبتك</p>
    <h2>${visibleSubjects().length} ${visibleSubjects().length === 1 ? 'مادة' : 'مواد'} في جيبك</h2>
    <p class="st-hero-sub">${o.total} عنصر · خلصت ${o.done} · فاضل ${o.total - o.done}</p>
    ${canManage() ? `<button class="st-btn st-btn-primary st-hero-add" data-act="add-subject">${icon('plus')} مادة جديدة</button>` : ''}
  </div>
  <div class="st-ring" style="--p:${o.percent}">
    <svg viewBox="0 0 44 44" aria-hidden="true"><circle class="st-ring-bg" cx="22" cy="22" r="18.5"/><circle class="st-ring-fg" cx="22" cy="22" r="18.5"/></svg>
    <span class="st-ring-num">${o.percent}<small>%</small></span>
  </div>
</section>
${resumeHTML}
<div class="st-grid">
  ${visibleSubjects().map(subjectCard).join('')}
  ${canManage() ? `<button class="st-card st-card-add" data-act="add-subject">
    <span class="st-card-add-inner">${icon('plus')}<span>مادة جديدة</span></span>
  </button>` : ''}
</div>`;
    }
    function subjectCard(s) {
        const p = subjectProgress(s.id);
        const priv = isPrivate(s) ? '<span class="st-item-tag is-priv">خاص</span>' : '';
        const color = s.color || '#0f766e';
        return `
<div class="st-card st-subject" style="--c:${esc(color)}">
  <button type="button" class="st-card-main" data-act="open-subject" data-id="${s.id}">
    <span class="st-card-top">
      <span class="st-chip">${icon(s.icon || 'book')}</span>
      <span class="st-card-pct">${p.percent}%</span>
    </span>
    <span class="st-card-name">${esc(s.name)}${priv}</span>
    <span class="st-card-meta">${p.total ? sectionWords(s.id, 1).join(' · ') : 'لسه فاضية'}</span>
    <span class="st-bar"><i style="width:${p.percent}%"></i></span>
  </button>
  ${canManage() ? `<button type="button" class="st-card-more" data-act="subject-menu" data-id="${s.id}" aria-label="خيارات ${esc(s.name)}">${icon('dots')}</button>` : ''}
</div>`;
    }

    /* ---------- subject screen ---------- */
    function subjectHTML(subjectId) {
        const s = subjectById(subjectId);
        if (!s) { return `<div class="st-empty"><h3>المادة مش موجودة</h3><button class="st-btn" data-act="nav" data-screen="library">رجوع للمكتبة</button></div>`; }
        if (!ui.tab) return subjectSectionsHTML(s);
        return subjectSectionHTML(s);
    }

    /* level 1: the sections of a subject, nothing else */
    function subjectSectionsHTML(s) {
        return `
<div class="st-subject-bar">
  <button class="st-icon-btn st-back" data-act="back" aria-label="رجوع">${icon('back')}</button>
  <span class="st-subject-name">${esc(s.name)}</span>
  <button class="st-icon-btn" data-act="share-subject" data-id="${s.id}" aria-label="مشاركة المادة">${icon('share')}</button>
  ${canManage() ? `<button class="st-icon-btn" data-act="subject-menu" data-id="${s.id}" aria-label="خيارات المادة">${icon('dots')}</button>` : ''}
</div>
<div class="st-section-list" role="tablist">
  ${SECTIONS.map(sec => `<button class="st-section-row" role="tab" data-act="tab" data-tab="${sec.id}" aria-selected="false">
    <span class="st-section-ico">${icon(sec.icon)}</span>
    <span class="st-section-text">
      <span class="st-section-name">${esc(sec.name)}</span>
      ${sec.desc ? `<span class="st-section-desc">${esc(sec.desc)}</span>` : ''}
    </span>
    <b class="st-section-count">${(() => { const l = itemsOf(s.id, sec.id); const d = l.filter(i => i.done).length; return l.length ? 'خلصت ' + d + ' من ' + l.length : 'فاضية'; })()}</b>
    <span class="st-section-chev">${icon('back', 'st-ico-flip')}</span>
  </button>`).join('')}
</div>`;
    }

    /* level 2: one section on its own screen */
    function subjectSectionHTML(s) {
        const section = SECTION[ui.tab];
        const all = itemsOf(s.id, ui.tab);
        const qView = ui.tab === 'questions' ? (ui.qView || '') : '';
        const examItems = itemsOf(s.id, 'exams');
        const bankItems = itemsOf(s.id, 'homework');
        const partExams = examItems.filter(it => !!examPartId(it));
        const fullExams = examItems.filter(it => !examPartId(it));
        const sumView = ui.tab === 'summaries' ? (ui.sumView || '') : '';
        const sumDocs = all.filter(it => sumSub(it) === 'sum');
        const sumBasma = all.filter(it => sumSub(it) === 'basma');
        let list = all;
        if (ui.tab === 'questions') list = qView === 'part' ? partExams : qView === 'full' ? fullExams : qView === 'bank' ? bankItems : [];
        else if (ui.tab === 'summaries') list = sumView === 'sum' ? sumDocs : sumView === 'basma' ? sumBasma : [];
        const addLabel = ui.tab === 'questions'
            ? (qView === 'bank' ? 'بنك أسئلة جديد' : 'امتحان جديد')
            : (ui.tab === 'basma' ? 'فيديو بصمة أو ملف'
            : (ui.tab === 'summaries' ? (sumView === 'basma' ? 'إضافة PDF بصمة' : 'إضافة PDF ملخص') : 'إضافة عنصر'));
        const showList = !((ui.tab === 'questions' && !qView) || (ui.tab === 'summaries' && !sumView));
        return `
<div class="st-subject-bar">
  <button class="st-icon-btn st-back" data-act="back" aria-label="رجوع">${icon('back')}</button>
  <span class="st-subject-name">${esc(section.name)}</span>
  ${canManage() && showList ? `<button class="st-icon-btn" data-act="add-item" data-section="${ui.tab === 'questions' ? (qView === 'bank' ? 'homework' : 'exams') : ui.tab}" aria-label="${esc(addLabel)}">${icon('plus')}</button>` : ''}
</div>
${ui.tab === 'summaries' && !sumView ? `<div class="st-exam-choice">
  <button class="st-choice-card" data-act="sum-view" data-view="sum">
    <span class="st-choice-ico">${icon('file')}</span>
    <span class="st-choice-body"><strong>الملخصات</strong><small>ملفات PDF للمراجعة · ${sumDocs.length}</small></span>
    <span class="st-choice-go">${icon('back', 'st-ico-flip')}</span>
  </button>
  <button class="st-choice-card" data-act="sum-view" data-view="basma">
    <span class="st-choice-ico">${icon('key')}</span>
    <span class="st-choice-body"><strong>مفتاح البصمة</strong><small>ملفات مفتاح البصمة · ${sumBasma.length}</small></span>
    <span class="st-choice-go">${icon('back', 'st-ico-flip')}</span>
  </button>
</div>` : ''}
${ui.tab === 'summaries' && sumView ? `<div class="st-exam-viewbar">
  <button class="st-btn st-btn-ghost st-btn-sm" data-act="sum-view-back">${icon('back')} رجوع</button>
  <strong>${sumView === 'sum' ? 'الملخصات' : 'مفتاح البصمة'}</strong>
  <button class="st-btn st-btn-ghost st-btn-sm" data-act="sum-view" data-view="${sumView === 'sum' ? 'basma' : 'sum'}">${sumView === 'sum' ? 'مفتاح البصمة' : 'الملخصات'}</button>
</div>` : ''}
${ui.tab === 'questions' && !qView ? `<div class="st-exam-choice">
  <button class="st-choice-card" data-act="q-view" data-view="part">
    <span class="st-choice-ico">${icon('layers')}</span>
    <span class="st-choice-body"><strong>امتحانات الأجزاء</strong><small>امتحان لكل جزء لوحده · ${partExams.length}</small></span>
    <span class="st-choice-go">${icon('back', 'st-ico-flip')}</span>
  </button>
  <button class="st-choice-card" data-act="q-view" data-view="full">
    <span class="st-choice-ico">${icon('clipboard')}</span>
    <span class="st-choice-body"><strong>امتحانات شاملة</strong><small>على كل محتوى المادة · ${fullExams.length}</small></span>
    <span class="st-choice-go">${icon('back', 'st-ico-flip')}</span>
  </button>
  <button class="st-choice-card" data-act="q-view" data-view="bank">
    <span class="st-choice-ico">${icon('pen')}</span>
    <span class="st-choice-body"><strong>أسئلة متنوعة</strong><small>بنك أسئلة شامل بمستويات مختلفة · ${bankItems.length}</small></span>
    <span class="st-choice-go">${icon('back', 'st-ico-flip')}</span>
  </button>
</div>` : ''}
${ui.tab === 'questions' && qView ? `<div class="st-exam-viewbar">
  <button class="st-btn st-btn-ghost st-btn-sm" data-act="q-view-back">${icon('back')} رجوع</button>
  <strong>${qView === 'part' ? 'امتحانات الأجزاء' : qView === 'full' ? 'امتحانات شاملة' : 'أسئلة متنوعة'}</strong>
</div>` : ''}
${showList ? (() => {
  const doneList = list.filter(it => it.done);
  const openList = list.filter(it => !it.done);
  const viewList = ui.doneView ? doneList : openList;
  return `${list.length ? `<div class="st-done-bar">
    <button class="st-done-chip${ui.doneView ? ' is-on' : ''}" data-act="done-view" data-view="${ui.doneView ? 'open' : 'done'}">
      ${icon('check')} تمت ${doneList.length}${ui.doneView ? ' — رجوع للمتبقي' : ' · متبقي ' + openList.length}
    </button>
  </div>` : ''}
<div class="st-list">
  ${viewList.length ? viewList.map(itemRow).join('') : `<div class="st-empty st-empty-sm"><div class="st-empty-art">${emptyArt()}</div>${(() => {
      if (ui.doneView) return '<h3>مفيش حاجة معلّمة تمت لسه</h3><p>لما تعلّم على عنصر «تمت» هتلاقيه هنا.</p>';
      if (!all.length) return canManage()
          ? '<h3>لسه مفيش حاجة هنا</h3><p>ابدأ بإضافة أول عنصر في القسم ده.</p>'
          : '<h3>لسه مفيش محتوى هنا</h3><p>ارجع تاني بعد شوية — المحتوى بيتنزل أول بأول.</p>';
      return '<h3>كل حاجة هنا خلصت</h3><p>افتح «تمت» لو عايز ترجع حاجة للقائمة.</p>';
  })()}</div>`}
</div>`;
})() : ''}`;
    }

    function emptySectionHTML(tab) {
        const sec = SECTION[tab];
        const hints = {
            lectures: 'ضيف محاضرة PDF أو صورة أو فيديو، أو لينك محاضرة أونلاين.',
            summaries: 'الملخصات PDF بس — ارفع أي عدد من ملفات PDF، وكل ملف بيظهر باسمه ويتفتح من جوه التطبيق.',
            basma: 'البصمجة: ارفع فيديوهات البصمجة (أهم النقاط) أو ملفات أو نص — الفيديو بيشتغل من جوه التطبيق.',
            questions: 'اختار نوع الأسئلة من فوق: امتحانات أجزاء، امتحانات شاملة، أو بنك أسئلة متنوع.',
        };
        return `<div class="st-empty st-empty-sm">
  <div class="st-empty-art">${emptyArt()}</div>
  <h3>${sec.name} لسه فاضية</h3>
  <p>${canManage() ? (hints[tab] || '') : 'مفيش محتوى هنا لسه.'}</p>
  ${canManage() ? `<button class="st-btn st-btn-soft" data-act="add-item" data-section="${tab === 'questions' ? (ui.qView === 'bank' ? 'homework' : 'exams') : tab}">${icon('plus')} إضافة أول عنصر</button>` : ''}
</div>`;
    }
    /* exams are either tied to one lecture ("جزء") or cover everything ("شامل") */
    function examPartId(it) {
        const t = String((it && it.text) || '');
        return t.indexOf('part:') === 0 ? t.slice(5) : '';
    }
    function examPartLabel(it) {
        const id = examPartId(it);
        if (!id) return 'شامل';
        const lec = itemById(id);
        return lec ? 'جزء: ' + lec.title : 'جزء محذوف';
    }
    /* داخل الملخصات: ملخصات PDF و مفتاح البصمة PDF */
    function sumSub(it) { return String((it && it.text) || '') === 'sub:basma' ? 'basma' : 'sum'; }
    function partSelectHTML(subjectId, selected) {
        const lectures = itemsOf(subjectId, 'lectures');
        return `<label class="st-label" for="exam-part">الامتحان تابع لإيه؟</label>
<select id="exam-part" class="st-input">
  <option value="">شامل كل المحتوى</option>
  ${lectures.map(l => `<option value="${esc(l.id)}"${selected === l.id ? ' selected' : ''}>جزء: ${esc(l.title)}</option>`).join('')}
</select>`;
    }
    function itemRow(it) {
        const k = it.kind;
        let ico = KINDS[k] ? KINDS[k].icon : 'file';
        let meta = '';
        if (k === 'file') {
            ico = fileIcon(it.fileKind || 'file');
            meta = [it.size ? fmtSize(it.size) : '', fileLabel(it)].filter(Boolean).join(' · ');
        } else if (k === 'text') {
            meta = (it.text || '').replace(/\s+/g, ' ').slice(0, 70) || 'نص';
        } else if (k === 'link') {
            meta = it.url || '';
        } else if (k === 'exam') {
            const ex = examOfItem(it);
            const n = ex ? ex.questions.length : 0;
            const best = it.scores && it.scores.best ? ' · أفضل ' + it.scores.best + '%' : '';
            if (it.section === 'homework') {
                const lv = { easy: 0, mid: 0, hard: 0 };
                (ex ? ex.questions : []).forEach(q => { const lvKey = q.level === 'easy' ? 'easy' : q.level === 'hard' ? 'hard' : q.level === 'mid' ? 'mid' : null; if (lvKey) lv[lvKey]++; });
                meta = 'بنك أسئلة · ' + n + ' سؤال · سهل ' + lv.easy + ' · متوسط ' + lv.mid + ' · صعب ' + lv.hard + best;
            } else {
                meta = n + ' سؤال' + best;
            }
        }
        if (it.blobId) meta = [meta, 'محفوظ على الجهاز'].filter(Boolean).join(' · ');
        const color = k === 'exam' ? 'var(--st-warm)' : k === 'link' ? 'var(--st-info)' : k === 'text' ? 'var(--st-ok)' : 'var(--st-accent)';
        return `
<div class="st-item${it.done ? ' is-done' : ''}" data-id="${it.id}">
  <button class="st-check" data-act="toggle-done" data-id="${it.id}" aria-pressed="${it.done}" aria-label="${it.done ? 'تمت' : 'علّم كمنتهي'}">${icon('check')}</button>
  <button class="st-item-main" data-act="open-item" data-id="${it.id}">
    <span class="st-item-ico" style="color:${color}">${icon(ico)}</span>
    <span class="st-item-text">
      <span class="st-item-title">${esc(it.title)}${k === 'exam' ? `<span class="st-item-tag${examPartId(it) ? '' : ' is-full'}">${esc(examPartLabel(it))}</span>` : ''}${isPrivate(it) ? '<span class="st-item-tag is-priv">خاص</span>' : ''}</span>
      <span class="st-item-meta">${esc(meta)}</span>
    </span>
  </button>
  ${k === 'exam' ? `<button class="st-item-go" data-act="start-exam" data-id="${it.id}" aria-label="ابدأ الامتحان">${icon('play', 'st-ico-flip st-ico-solid')}</button>` : ''}
</div>`;
    }
    function fileLabel(it) {
        const k = it.fileKind || 'file';
        if (k === 'pdf') return 'PDF';
        if (k === 'image') return 'صورة';
        if (k === 'video') return 'فيديو';
        if (k === 'audio') return 'صوت';
        if (k === 'text') return 'نص';
        return (it.mime || '').split('/').pop() || 'ملف';
    }

    /* ---------- search ---------- */
    function searchResults(q) {
        const nq = norm(q);
        if (!nq) return { subjects: [], items: [] };
        const subjects = data.subjects.filter(s => norm(s.name).includes(nq));
        const items = data.items.filter(it => {
            const s = subjectById(it.subjectId);
            const hay = [it.title, it.text, it.url, it.name, s ? s.name : '', SECTION[it.section] ? SECTION[it.section].name : ''].join(' ');
            if (norm(hay).includes(nq)) return true;
            const ex = examOfItem(it);
            if (ex && ex.questions.some(qu => norm(qu.text).includes(nq) || (qu.options || []).some(o => norm(o).includes(nq)))) return true;
            return false;
        });
        return { subjects, items };
    }
    function searchHTML() {
        return `
<div class="st-search-head">
  <div class="st-search-box">
    ${icon('search')}
    <input id="st-q" type="search" inputmode="search" placeholder="دوّر في المواد والملفات والملاحظات والأسئلة" value="${esc(ui.query)}" autocomplete="off">
    <button class="st-icon-btn st-clear" data-act="clear-search" aria-label="مسح" style="display:${ui.query ? '' : 'none'}">${icon('x')}</button>
  </div>
</div>
<div id="st-results">${searchResultsHTML()}</div>`;
    }
    function searchResultsHTML() {
        const res = searchResults(ui.query);
        const total = res.subjects.length + res.items.length;
        if (!ui.query) return `<div class="st-hint-block">${icon('info')}<p>اكتب كلمة من اسم المادة، عنوان ملف، نص ملاحظة، أو حتى نص سؤال في امتحان.</p></div>`;
        if (!total) return `<div class="st-empty st-empty-sm"><div class="st-empty-art">${emptyArt()}</div><h3>مفيش نتائج</h3><p>جرّب كلمة تانية أو جزء منها.</p></div>`;
        return `
${res.subjects.length ? `<div class="st-section-head"><h3>مواد <span class="st-count">${res.subjects.length}</span></h3></div><div class="st-grid st-grid-sm">${res.subjects.map(subjectCard).join('')}</div>` : ''}
${res.items.length ? `<div class="st-section-head"><h3>عناصر <span class="st-count">${res.items.length}</span></h3></div><div class="st-list">${res.items.map(it => {
            const s = subjectById(it.subjectId);
            const sec = SECTION_META[it.section] || { name: '' };
            return itemRow(it).replace('<span class="st-item-meta">', '<span class="st-item-meta">' + esc((s ? s.name + ' · ' : '') + sec.name + ' · '));
        }).join('')}</div>` : ''}`;
    }

    /* ---------- settings ---------- */
    function settingsHTML() {
        const modeLabel = storage.kind === 'hosted'
            ? (storage.mode === 'viewer' ? 'محفوظ على الجهاز (بيانات المكتبة فقط)' : 'الجلسة الحالية فقط')
            : (storage.mode === 'idb' ? 'IndexedDB — على الجهاز' : storage.mode === 'ls' ? 'التخزين المحلي للمتصفح' : 'ذاكرة مؤقتة');
        return `
<div class="st-section-head"><h3>الحساب والسيرفر</h3></div>
${accountPanelHTML()}
${roleAdmin() ? adminSettingsHTML() : ''}
<div class="st-section-head"><h3>المظهر</h3></div>
<div class="st-panel">
  <div class="st-row-between">
    <div><strong>الوضع الليلي</strong><p class="st-muted">بيشتغل على طول وبيتحفظ مع مكتبتك</p></div>
    <button class="st-switch" data-act="theme" aria-pressed="${data.settings.theme === 'dark'}" aria-label="الوضع الليلي"><i></i></button>
  </div>
</div>
<div class="st-section-head"><h3>مكتبتك</h3></div>
<div class="st-panel">
  <div class="st-stat-row">
    <div class="st-stat"><b>${visibleSubjects().length}</b><span>مادة</span></div>
    <div class="st-stat"><b>${visibleItems().length}</b><span>عنصر</span></div>
    <div class="st-stat"><b>${overallProgress().done}</b><span>خلصت</span></div>
    <div class="st-stat"><b>${visibleExams().length}</b><span>امتحان</span></div>
  </div>
  <p class="st-muted st-small">التخزين: ${esc(modeLabel)}</p>
  <div id="st-usage" class="st-usage"></div>
</div>
${canManage() ? `<div class="st-section-head"><h3>نقل المكتبة</h3></div>
<div class="st-panel st-panel-actions">
  <button class="st-btn st-btn-soft" data-act="export">${icon('share')} تصدير المكتبة</button>
  <button class="st-btn st-btn-soft" data-act="import">${icon('upload')} استيراد ملف</button>
  <p class="st-muted st-small">ملف واحد (JSON) فيه المواد والعناصر والامتحانات. الملفات نفسها اختيارية عشان حجمها.</p>
</div>` : ''}
${ui.hasSeed && canManage() ? `<div class="st-section-head"><h3>المحتوى القديم</h3></div>
<div class="st-panel st-panel-actions">
  <button class="st-btn st-btn-soft" data-act="restore">${icon('download')} استرجاع المحتوى القديم</button>
  <p class="st-muted st-small">المواد والملفات والامتحانات اللي كانت متحمّلة قبل كده لسه جوه التطبيق — ضغطة واحدة ترجّعها زي ما كانت.</p>
</div>` : ''}
<div class="st-section-head"><h3>عن التطبيق</h3></div>
<div class="st-panel">
  <div class="st-about">
    <span class="st-brand-mark">${logoMark(38)}</span>
    <div><strong>${APP_NAME} v${APP_VERSION}</strong><p class="st-muted st-small">${APP_TAGLINE}. بياناتك بتتحفظ على حسابك على السيرفر، وبرضه شغال من غير نت من النسخة اللي على جهازك.</p></div>
  </div>
  ${mode === 'standalone' ? `<button class="st-btn st-btn-soft" data-act="install">${icon('install')} تثبيت التطبيق</button>` : `<p class="st-muted st-small">النسخة دي بتفتح من اللينك. نزّل ملفات التطبيق لتثبيته على ويندوز وأندرويد والاستخدام أوفلاين.</p>`}
  <button class="st-btn st-btn-soft" data-act="check-update">${icon('download')} تحقق من التحديث</button>
  <button class="st-btn st-btn-soft" data-act="notif-on">${icon('bell')} تشغيل الإشعارات</button>
  <button class="st-btn st-btn-soft" data-act="notif-mute">${icon('bell')} ${notifMuted() ? 'رجّع الإشعارات' : 'اكتم الإشعارات'}</button>
  ${canManage() ? `<button class="st-btn st-btn-soft" data-act="server">${icon('settings')} إعدادات السيرفر (Supabase)</button>
  <button class="st-btn st-btn-danger-ghost" data-act="wipe">${icon('trash')} مسح كل البيانات</button>` : ''}
</div>`;
    }
    /* every admin tool in one place, nothing of it reaches a viewer */
    function adminSettingsHTML() {
        const users = cloudState.users || cloudState.profiles || [];
        const removed = users.filter(u => u.status === 'removed').length;
        const privateCount = (data.items || []).filter(i => isPrivate(i)).length + (data.subjects || []).filter(x => isPrivate(x)).length;
        const tools = isAdmin();
        return `
<div class="st-section-head"><h3>${icon('key')} ${tools ? 'إعدادات الأدمن' : 'وضع العرض'}</h3></div>
<div class="st-admin-grid">
  ${tools ? `<button class="st-admin-tile" data-act="nav" data-screen="users">
    <b>${icon('user')} المستخدمين</b>
    <span>${users.length} مسجل · ${removed} متشال</span>
  </button>
  <button class="st-admin-tile" data-act="nav" data-screen="notices">
    <b>${icon('bell')} الرسايل والإشعارات</b>
    <span>${(cloudState.notices || []).length} رسالة · ${unreadCount()} جديد</span>
  </button>
  <button class="st-admin-tile" data-act="nav" data-screen="library">
    <b>${icon('folder')} المحتوى</b>
    <span>${(data.subjects || []).length} مادة · ${(data.items || []).length} عنصر · ${privateCount} خاص</span>
  </button>` : ''}
  <div class="st-admin-tile is-static">
    <b>${icon('eye')} وضع العرض</b>
    <div class="st-segment" role="tablist">
      <button class="st-seg" data-act="view-mode" data-mode="admin" aria-selected="${!studentView()}">أدمن</button>
      <button class="st-seg" data-act="view-mode" data-mode="student" aria-selected="${studentView()}">طالب</button>
    </div>
  </div>
</div>`;
    }
    function emptyArt() {
        return '<svg viewBox="0 0 120 96" fill="none" aria-hidden="true"><rect x="14" y="20" width="60" height="62" rx="10" class="st-art-1"/><rect x="40" y="10" width="66" height="70" rx="10" class="st-art-2"/><path d="M56 32h34M56 44h26M56 56h30" class="st-art-3"/><circle cx="98" cy="72" r="14" class="st-art-4"/><path d="m92 72 4 4 8-9" class="st-art-5"/></svg>';
    }
    function logoMark(size) {
        return `<img class="st-logo-img" src="${ICON_DATA_URI}" width="${size}" height="${size}" alt="" aria-hidden="true">`;
    }

    /* ---------- sheets & toasts ---------- */
    function sheetsHost() { return mount.querySelector('.st-sheets'); }
    function closeSheet(fromPop) {
        const host = sheetsHost(); if (!host) return;
        const w = host.querySelector('.st-sheet-backdrop');
        if (!w) return;
        const wasFull = !!w.querySelector('.st-sheet-full');
        w.classList.remove('is-open');
        setTimeout(() => w.remove(), 200);
        /* closing by hand must also drop the history entry the sheet added */
        if (!fromPop && wasFull && history.state && history.state.erSheet) { try { history.back(); } catch (e) {} }
    }
    function openSheet(html, opts) {
        opts = opts || {};
        closeSheet();
        const host = sheetsHost(); if (!host) return null;
        const wrap = document.createElement('div');
        wrap.className = 'st-sheet-backdrop';
        wrap.innerHTML = '<div class="st-sheet' + (opts.wide ? ' st-sheet-wide' : '') + (opts.full ? ' st-sheet-full' : '') + '" role="dialog" aria-modal="true">' + html + '</div>';
        if (opts.full) { try { history.pushState({ erSheet: 1 }, '', location.href); } catch (e) {} }
        host.appendChild(wrap);
        const panel = wrap.querySelector('.st-sheet');
        requestAnimationFrame(() => wrap.classList.add('is-open'));
        wrap.addEventListener('click', e => { if (e.target === wrap) closeSheet(); });
        panel.addEventListener('click', e => {
            const btn = e.target.closest('[data-sact]');
            if (!btn || !opts.onAction) return;
            opts.onAction(btn.dataset.sact, btn, panel);
        });
        if (opts.onInput) panel.addEventListener('input', e => opts.onInput(e, panel));
        if (opts.onChange) panel.addEventListener('change', e => opts.onChange(e, panel));
        if (opts.after) opts.after(panel);
        return panel;
    }
    function sheetHead(title, sub) {
        return '<div class="st-sheet-head"><div><h3>' + esc(title) + '</h3>' + (sub ? '<p>' + esc(sub) + '</p>' : '') + '</div><button class="st-icon-btn" data-sact="close" aria-label="إغلاق">' + icon('x') + '</button></div>';
    }
    function toast(msg, kind) {
        const host = mount.querySelector('.st-toasts'); if (!host) return;
        const d = document.createElement('div');
        d.className = 'st-toast' + (kind ? ' is-' + kind : '');
        d.innerHTML = (kind === 'error' ? icon('alert') : icon('check')) + '<span>' + esc(msg) + '</span>';
        host.appendChild(d);
        requestAnimationFrame(() => d.classList.add('is-in'));
        setTimeout(() => { d.classList.remove('is-in'); setTimeout(() => d.remove(), 240); }, 2800);
    }

    /* ---------- add / edit subject ---------- */
    const SUBJECT_ICONS = ['book', 'layers', 'key', 'clipboard', 'pen', 'folder', 'spark', 'chart', 'target', 'clock'];
    const SUBJECT_COLORS = ['#0f766e', '#1d4ed8', '#6d28d9', '#b45309', '#be123c', '#15803d'];
    function openSubjectSheet(existing) {
        const s = existing || { name: '', icon: 'book', color: '#0f766e' };
        let pick = { icon: s.icon, color: s.color };
        const html = sheetHead(existing ? 'تعديل المادة' : 'مادة جديدة', 'اسم المادة وأيقونة ولون عشان تميزها بسرعة') + `
<div class="st-sheet-body">
  <label class="st-label" for="sub-name">اسم المادة</label>
  <input id="sub-name" class="st-input" type="text" placeholder="مثال: مبادئ القانون" value="${esc(s.name)}" autocomplete="off">
  <label class="st-label">الأيقونة</label>
  <div class="st-picker" data-picker="icon">
    ${SUBJECT_ICONS.map(i => `<button type="button" class="st-pick" data-sact="pick-icon" data-value="${i}" aria-pressed="${pick.icon === i}">${icon(i)}</button>`).join('')}
  </div>
  <label class="st-label">اللون</label>
  <div class="st-picker" data-picker="color">
    ${SUBJECT_COLORS.map(c => `<button type="button" class="st-pick st-pick-color" data-sact="pick-color" data-value="${c}" style="--c:${c}" aria-pressed="${pick.color === c}"><i></i></button>`).join('')}
  </div>
</div>
<div class="st-sheet-foot">
  <button class="st-btn st-btn-primary" data-sact="save">${existing ? 'حفظ التعديل' : 'إضافة المادة'}</button>
  <button class="st-btn st-btn-ghost" data-sact="close">إلغاء</button>
</div>`;
        openSheet(html, {
            onAction(act, btn, panel) {
                if (act === 'close') return closeSheet();
                if (act === 'pick-icon' || act === 'pick-color') {
                    pick[act === 'pick-icon' ? 'icon' : 'color'] = btn.dataset.value;
                    panel.querySelectorAll('[data-picker="' + (act === 'pick-icon' ? 'icon' : 'color') + '"] .st-pick').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.value === btn.dataset.value)));
                    return;
                }
                if (act === 'save') {
                    const name = panel.querySelector('#sub-name').value.trim();
                    if (!name) { toast('اكتب اسم المادة', 'error'); panel.querySelector('#sub-name').focus(); return; }
                    if (existing) {
                        updateSubject(existing.id, { name, icon: pick.icon, color: pick.color });
                        toast('تم تعديل المادة');
                    } else {
                        const created = addSubject({ name, icon: pick.icon, color: pick.color });
                        closeSheet();
                        go('#/subject/' + created.id + '/lectures');
                        toast('تمت إضافة المادة');
                        return;
                    }
                    closeSheet(); render();
                }
            },
            after(panel) { const i = panel.querySelector('#sub-name'); if (i) setTimeout(() => i.focus(), 60); },
        });
    }

    /* ---------- add item ---------- */
    function openAddSheet(section) {
        const examTab = section === 'exams' || section === 'homework';
        const kinds = examTab ? ['exam', 'json'] : ['file', 'text', 'link'];
        let kind = kinds[0];
        const html = sheetHead('إضافة في ' + (SECTION_META[section] ? SECTION_META[section].name : 'المادة'), 'ملف من جهازك، نص، لينك، أو امتحان تفاعلي') + `
<div class="st-sheet-body">
  <div class="st-segment" role="tablist">
    ${kinds.map(k => `<button type="button" class="st-seg" data-sact="kind" data-kind="${k}" aria-selected="${k === kind}">${icon(KINDS[k].icon)}<span>${KINDS[k].name}</span></button>`).join('')}
  </div>
  ${section === 'exams' ? `<div style="margin-top:10px">${partSelectHTML(ui.subjectId, '')}</div>` : ''}
  <div id="add-body"></div>
</div>`;
        const panel = openSheet(html, {
            wide: true,
            onAction(act, btn, p) {
                if (act === 'close') return closeSheet();
                if (act === 'kind') {
                    kind = btn.dataset.kind;
                    p.querySelectorAll('.st-seg').forEach(b => b.setAttribute('aria-selected', String(b.dataset.kind === kind)));
                    paintBody(p);
                    return;
                }
                if (act === 'pick-files') {
                    const input = p.querySelector('#add-files');
                    if (input) input.click();
                    return;
                }
                if (act === 'save-text' || act === 'save-link') {
                    const title = p.querySelector('#add-title').value.trim();
                    if (act === 'save-text') {
                        const text = p.querySelector('#add-text').value;
                        if (!text.trim()) { toast('اكتب النص الأول', 'error'); return; }
                        void addItem(ui.subjectId, section, { kind: 'text', title: title || text.trim().slice(0, 40), text });
                    } else {
                        const url = p.querySelector('#add-url').value.trim();
                        if (!url) { toast('حط اللينك', 'error'); return; }
                        const clean = /^https?:\/\//i.test(url) ? url : 'https://' + url;
                        void addItem(ui.subjectId, section, { kind: 'link', title: title || clean.replace(/^https?:\/\//, '').slice(0, 48), url: clean });
                    }
                    closeSheet(); render(); toast('تمت الإضافة');
                    return;
                }
                if (act === 'new-exam') { const part = p.querySelector('#exam-part'); closeSheet(); setTimeout(() => openExamBuilder(null, section, null, part ? part.value : ''), 120); return; }
                if (act === 'new-bank') { closeSheet(); setTimeout(() => openExamBuilder(null, 'homework', null, ''), 120); return; }
                if (act === 'pick-exam-file') { const i = p.querySelector('#add-exam-file'); if (i) i.click(); return; }
                if (act === 'save-exam-json') {
                    const raw = p.querySelector('#add-exam-text').value.trim();
                    if (!raw) { toast('اختار ملف أو الصق JSON', 'error'); return; }
                    const part = p.querySelector('#exam-part');
                    void importExamJSON(raw, section, part ? part.value : '');
                    return;
                }
            },
            onChange(e, p) {
                if (e.target && e.target.id === 'add-files') { handleFiles(e.target.files, section); e.target.value = ''; }
                if (e.target && e.target.id === 'add-exam-file') {
                    const f = e.target.files && e.target.files[0];
                    if (!f) return;
                    const reader = new FileReader();
                    reader.onload = () => { void importExamJSON(String(reader.result || ''), section); };
                    reader.readAsText(f);
                    e.target.value = '';
                }
            },
        });
        function paintBody(p) {
            const body = p.querySelector('#add-body');
            if (!body) return;
            if (kind === 'file') {
                body.innerHTML = `
<div class="st-drop" data-sact="pick-files">
  ${icon('upload')}
  <strong>اختار ملفات من جهازك</strong>
  <span>PDF · صور · فيديو · أي ملف — بيتخزن على جهازك ومش بيترفع لأي سيرفر</span>
</div>
<input type="file" id="add-files" multiple ${section === 'summaries' ? 'accept=".pdf,application/pdf"' : ''} hidden>`;
            } else if (kind === 'text') {
                body.innerHTML = `
<label class="st-label" for="add-title">العنوان (اختياري)</label>
<input id="add-title" class="st-input" type="text" placeholder="مثال: ملخص الفصل الأول">
<label class="st-label" for="add-text">النص</label>
<textarea id="add-text" class="st-input st-textarea" rows="6" placeholder="اكتب أو الصق النص هنا"></textarea>
<button class="st-btn st-btn-primary" data-sact="save-text">حفظ النص</button>`;
            } else if (kind === 'link') {
                body.innerHTML = `
<label class="st-label" for="add-title">العنوان (اختياري)</label>
<input id="add-title" class="st-input" type="text" placeholder="مثال: محاضرة أونلاين">
<label class="st-label" for="add-url">اللينك</label>
<input id="add-url" class="st-input st-ltr" type="url" inputmode="url" placeholder="https://..." autocomplete="off">
<button class="st-btn st-btn-primary" data-sact="save-link">حفظ اللينك</button>`;
            } else if (kind === 'json') {
                body.innerHTML = `
<div class="st-drop" data-sact="pick-exam-file">
  ${icon('upload')}
  <strong>اختار ملف امتحان JSON</strong>
  <span>أو الصق الأسئلة في الخانة اللي تحت</span>
</div>
<input type="file" id="add-exam-file" accept=".json,application/json" hidden>
<label class="st-label" for="add-exam-text">أو الصق JSON الامتحان</label>
<textarea id="add-exam-text" class="st-input st-json" rows="5" placeholder='{"title":"امتحان","questions":[{"type":"mcq","text":"...","options":["أ","ب"],"answer":0,"explain":"..."}]}'></textarea>
<button class="st-btn st-btn-primary" data-sact="save-exam-json">استيراد الامتحان</button>`;
            } else {
                body.innerHTML = `
<div class="st-drop" data-sact="${section === 'homework' ? 'new-bank' : 'new-exam'}">
  ${icon('clipboard')}
  <strong>${section === 'homework' ? 'بنك أسئلة شامل جديد' : 'امتحان تفاعلي جديد'}</strong>
  <span>${section === 'homework' ? 'أسئلة متنوعة على كل المحتوى: اختيار من متعدد وصح/غلط، بمستويات سهل/متوسط/صعب' : 'سؤال ورا سؤال: تختار إجابتك وتغيّرها براحتك، والتصحيح والنتيجة بيظهروا بعد التسليم'}</span>
</div>`;
            }
        }
        paintBody(panel);
    }
    async function handleFiles(fileList, section) {
        let files = Array.from(fileList || []);
        if (!files.length) return;
        /* الملخصات PDF بس */
        if (section === 'summaries') {
            const pdfs = files.filter(f => /\.pdf$/i.test(f.name || '') || f.type === 'application/pdf');
            if (pdfs.length !== files.length) toast('قسم الملخصات بياخد ملفات PDF بس', 'error');
            files = pdfs;
            if (!files.length) { render(); return; }
        }
        const subjectId = ui.subjectId;
        let added = 0;
        for (const f of files) {
            try {
                await addItem(subjectId, section, { kind: 'file', file: f, title: f.name.replace(/\.[^.]+$/, ''),
                    text: (section === 'summaries' && ui.sumView === 'basma') ? 'sub:basma' : undefined });
                added++;
            } catch (e) { toast('مشكلة في تخزين ' + f.name, 'error'); }
        }
        closeSheet(); render();
        if (added) toast(added === 1 ? 'تمت إضافة الملف' : 'تمت إضافة ' + added + ' ملفات');
    }

    /* ---------- item sheet ---------- */
    function openItemSheet(itemId) {
        const it = withSeed(itemById(itemId)); if (!it) return;
        if (!it.done) { it.openedAt = nowTs(); touch(); }
        const s = subjectById(it.subjectId);
        const kind = it.kind;
        let body = '';
        if (kind === 'file' && it.pages && it.pages.count) {
            body = `
<div class="st-pager">
  <div class="st-pager-view"><img id="st-page-img" alt="${esc(it.title)}" src=""></div>
  <div class="st-pager-bar">
    <button class="st-btn st-btn-ghost st-btn-sm" data-sact="page-prev">${icon('back')} السابق</button>
    <span class="st-pager-num" id="st-page-num">1 / ${it.pages.count}</span>
    <button class="st-btn st-btn-ghost st-btn-sm" data-sact="page-next">التالي ${icon('back', 'st-ico-flip')}</button>
  </div>
</div>
<div class="st-facts">
  <div><span>الصفحات</span><b>${it.pages.count}</b></div>
  <div><span>النوع</span><b>${esc(fileLabel(it))}</b></div>
  <div><span>تاريخ الإضافة</span><b>${esc(fmtDate(it.createdAt))}</b></div>
</div>
<div class="st-sheet-actions">
  <button class="st-btn st-btn-soft" data-sact="download">${icon('download')} تنزيل الملف الأصلي</button>
</div>`;
        } else if (kind === 'file') {
            body = `
<div class="st-preview" id="st-preview"><div class="st-preview-loading">بيتحمّل…</div></div>
<div class="st-facts">
  <div><span>الحجم</span><b>${fmtSize(it.size)}</b></div>
  <div><span>النوع</span><b>${esc(fileLabel(it))}</b></div>
  <div><span>تاريخ الإضافة</span><b>${esc(fmtDate(it.createdAt))}</b></div>
</div>
${it.cloudPath ? (it.blobId
                ? `<div class="st-offline-note">${icon('check')}<span>النسخة على جهازك — بتشتغل من غير نت</span></div>`
                : `<button class="st-btn st-btn-primary st-btn-block" data-sact="save-local">${icon('download')} نزّل على جهازك (${fmtSize(it.size)}) — بيشتغل من غير نت</button>`) : ''}
  ${it.blobId ? `<button class="st-btn st-btn-ghost st-btn-block" data-sact="drop-local">${icon('trash')} شيل النسخة المحفوظة من الجهاز</button>` : ''}
<div class="st-sheet-actions">
  <button class="st-btn st-btn-primary" data-sact="open-file">${icon('open')} فتح الملف</button>
  <button class="st-btn st-btn-soft" data-sact="download">${icon('download')} تنزيل</button>
  <button class="st-btn st-btn-ghost" data-sact="share-item">${icon('share')} مشاركة</button>
</div>`;
        } else if (kind === 'text') {
            body = `<div class="st-note">${esc(it.text || '').replace(/\n/g, '<br>')}</div>
<div class="st-sheet-actions"><button class="st-btn st-btn-soft" data-sact="edit-text">${icon('edit')} تعديل النص</button></div>`;
        } else if (kind === 'link') {
            body = `<div class="st-link-box">${icon('link')}<span class="st-ltr">${esc(it.url || '')}</span></div>
<div class="st-sheet-actions"><a class="st-btn st-btn-primary" href="${esc(it.url || '#')}" target="_blank" rel="noopener">${icon('open')} فتح اللينك</a></div>`;
        } else if (kind === 'exam') {
            const ex = examOfItem(it);
            const n = ex ? ex.questions.length : 0;
            const sc = it.scores || {};
            body = `
<div class="st-exam-facts">
  <div class="st-exam-fact"><b>${n}</b><span>سؤال</span></div>
  <div class="st-exam-fact"><b>${sc.best || 0}%</b><span>أفضل نتيجة</span></div>
  <div class="st-exam-fact"><b>${sc.attempts || 0}</b><span>محاولة</span></div>
</div>
<div class="st-sheet-actions">
  <button class="st-btn st-btn-primary" data-sact="start-exam">${icon('play', 'st-ico-flip')} ابدأ الامتحان</button>
  ${canManage() ? `<button class="st-btn st-btn-soft" data-sact="edit-exam">${icon('edit')} تعديل الأسئلة</button>` : ''}
  <button class="st-btn st-btn-soft" data-sact="export-exam">${icon('share')} تصدير الأسئلة</button>
</div>`;
        }
        const html = sheetHead(it.title, (s ? s.name + ' · ' : '') + (SECTION_META[it.section] ? SECTION_META[it.section].name : '')) + `
<div class="st-sheet-body">
  ${body}
  <div class="st-sheet-actions st-sheet-actions-split">
    <button class="st-btn st-btn-ghost" data-sact="toggle-done">${it.done ? icon('x') + ' إلغاء علامة تمت' : icon('check') + ' علّم كـ تمت'}</button>
    ${canManage() ? `<button class="st-btn st-btn-ghost" data-sact="rename">${icon('edit')} إعادة تسمية</button>
    <button class="st-btn st-btn-danger-ghost" data-sact="delete">${icon('trash')} حذف</button>` : ''}
  </div>
</div>`;
        let pageNo = 1;
        const totalPages = (it.pages && it.pages.count) || 0;
        function pageSrc(n) {
            const base = it.pages.dir + '/p' + String(n).padStart(3, '0') + '.' + (it.pages.ext || 'jpg');
            return assetUrl(base);
        }
        function paintPage(panel) {
            const img = panel.querySelector('#st-page-img');
            const num = panel.querySelector('#st-page-num');
            if (img) img.src = pageSrc(pageNo);
            if (num) num.textContent = pageNo + ' / ' + totalPages;
        }
        openSheet(html, {
            wide: kind === 'file',
            onAction(act, btn, panel) {
                if (act === 'close') return closeSheet();
                if (act === 'page-prev' || act === 'page-next') {
                    if (!totalPages) return;
                    pageNo = Math.min(totalPages, Math.max(1, pageNo + (act === 'page-next' ? 1 : -1)));
                    paintPage(panel);
                    return;
                }
                if (act === 'toggle-done') { toggleDone(it.id); closeSheet(); render(); return; }
                if (act === 'start-exam') { closeSheet(); go('#/exam/' + it.id); return; }
                if (act === 'edit-exam') { const ex = examOfItem(it); closeSheet(); setTimeout(() => openExamBuilder(it, it.section, ex), 120); return; }
                if (act === 'export-exam') {
                    const ex = examOfItem(it);
                    if (!ex) return;
                    const json = examToJSON(ex);
                    const h = sheetHead('تصدير الأسئلة', 'الصقها في ملف .json أو ابعتها لصاحبك') + `
<div class="st-sheet-body"><textarea class="st-input st-json" id="exj" readonly rows="10">${esc(json)}</textarea>
<div class="st-inline-actions"><button class="st-btn st-btn-soft" data-sact="copy-json">نسخ</button></div></div>`;
                    openSheet(h, {
                        wide: true,
                        onAction(a, b, p2) {
                            if (a === 'close') return closeSheet();
                            if (a === 'copy-json') { const ta = p2.querySelector('#exj'); ta.select(); try { document.execCommand('copy'); toast('تم النسخ'); } catch (e) { toast('انسخ يدوي', 'error'); } }
                        },
                    });
                    return;
                }
                if (act === 'rename') { openRenameSheet(it); return; }
                if (act === 'delete') { confirmDelete(it); return; }
                if (act === 'edit-text') { openTextSheet(it); return; }
                if (act === 'save-local') { void saveLocalCopy(it); return; }
                if (act === 'drop-local') {
                    const bid = it.blobId;
                    if (bid) { storage.delBlob(bid).catch(() => {}); delete it.blobId; delete it.localCopyAt; if (data.localCopies) delete data.localCopies[it.id]; touch(); }
                    closeSheet(); render(); toast('النسخة المحفوظة اتشالت — الملف هيفتح بالنت بس');
                    return;
                }
                if (act === 'share-item') { closeSheet(); shareItem(it); return; }
                if (act === 'open-file') { void openFile(it, true); return; }
                if (act === 'download') { void downloadFile(it); return; }
                if (act === 'toggle-vis') {
                    if (!canManage()) return;
                    updateItem(it.id, { vis: isPrivate(it) ? 'public' : 'private' });
                    /* the announcement belongs to the moment it goes public, not
                       to the upload */
                    if (!isPrivate(it)) noticeNewContent(it);
                    closeSheet(); render();
                    toast(isPrivate(it) ? 'بقى عام' : 'بقى خاص — يظهر لك بس');
                    return;
                }
            },
            full: true,
            after(panel) {
                if (totalPages) paintPage(panel);
                else if (kind === 'file') void paintPreview(panel.querySelector('#st-preview'), it);
                if (canManage()) {
                    const host = panel.querySelector('.st-sheet-body');
                    if (host) {
                        const row = document.createElement('button');
                        row.type = 'button';
                        row.className = 'st-vis-row';
                        row.setAttribute('data-sact', 'toggle-vis');
                        row.innerHTML = '<span>' + (isPrivate(it) ? 'خاص — يظهر لك بس' : 'عام — يظهر للمشاهدين') + '</span><b>' + (isPrivate(it) ? 'خاص' : 'عام') + '</b>';
                        host.appendChild(row);
                    }
                }
            },
        });
    }
    function withSeed(it) {
        if (!it || (it.pages && it.src)) return it;
        const src = seedDoc && Array.isArray(seedDoc.items) ? seedDoc.items.find(x => x.title === it.title) : null;
        if (!src) return it;
        if (!it.src && src.src) it.src = src.src;
        if (!it.pages && src.pages) it.pages = src.pages;
        if (!it.mime && src.mime) it.mime = src.mime;
        return it;
    }
    async function blobUrlFor(it) {
        withSeed(it);
        if (it.src) return assetUrl(it.src);
        /* not saved on this device yet: stream it from the server */
        if (!it.blobId) return cloudPublicUrl(it);
        if (ui.blobUrls.has(it.blobId)) return ui.blobUrls.get(it.blobId);
        const blob = await storage.getBlob(it.blobId);
        if (!blob) return cloudPublicUrl(it);
        const url = URL.createObjectURL(blob);
        ui.blobUrls.set(it.blobId, url);
        return url;
    }
    function cloudPublicUrl(it) {
        if (!it.cloudPath || !cloudState.client) return null;
        try { return cloudState.client.publicUrl(it.cloudPath); } catch (e) { return null; }
    }
    /* a private bucket would 403 the public URL: swap in a signed one once */
    function attachCloudFallback(el, it) {
        if (!el || !it.cloudPath) return;
        let tried = false;
        el.addEventListener('error', async () => {
            if (tried || !cloudState.client) return;
            tried = true;
            const signed = await cloudState.client.signedUrl(it.cloudPath);
            if (signed) { el.src = signed; return; }
            /* the file could not be signed: say why instead of a dead player */
            const host = el.closest('.st-preview') || el.parentElement;
            if (host && !host.querySelector('.st-preview-empty')) {
                const box = document.createElement('div');
                box.className = 'st-preview-empty';
                box.innerHTML = icon('alert') + '<span>الملف مش راضي يفتح — الجلسة محتاجة تحديث. اضغط «سجّل دخول» وكل حاجة هتفتح عادي.</span>';
                host.appendChild(box);
            }
            if (cloudState.user) {
                cloudState.user = null;
                cloudState.authFailed = true;
                cloudState.error = 'الجلسة انتهت — سجّل دخول تاني وكل حاجة هترجع زي ما هي.';
                render();
            }
        });
    }

    /* ---------- قارئ PDF جوه التطبيق (صفحات + تكبير + تنقّل) ---------- */
    async function pdfBytes(it) {
        if (it.blobId) {
            try { const blob = await storage.getBlob(it.blobId); if (blob) return new Uint8Array(await blob.arrayBuffer()); } catch (e) {}
        }
        const pub = cloudPublicUrl(it);
        if (pub) { try { const r = await fetch(pub); if (r.ok) return new Uint8Array(await r.arrayBuffer()); } catch (e) {} }
        if (cloudState.client && it.cloudPath) {
            try {
                const signed = await cloudState.client.signedUrl(it.cloudPath);
                if (signed) { const r = await fetch(signed); if (r.ok) return new Uint8Array(await r.arrayBuffer()); }
            } catch (e) {}
        }
        return null;
    }
    async function renderPdfViewer(host, it) {
        host.innerHTML = `<div class="st-pdf">
  <div class="st-pdf-bar">
    <button class="st-icon-btn" data-pdf="out" aria-label="تصغير">−</button>
    <span class="st-pdf-zoomval">100%</span>
    <button class="st-icon-btn" data-pdf="in" aria-label="تكبير">+</button>
    <span class="st-pdf-count">…</span>
    <span class="st-pdf-nav">
      <button class="st-btn st-btn-ghost st-btn-sm" data-pdf="prev">السابق</button>
      <button class="st-btn st-btn-ghost st-btn-sm" data-pdf="next">التالي</button>
    </span>
  </div>
  <div class="st-pdf-pages"><div class="st-pdf-load">بيتم تحميل الملف…</div></div>
</div>`;
        const wrap = host.querySelector('.st-pdf-pages');
        const countEl = host.querySelector('.st-pdf-count');
        const zoomEl = host.querySelector('.st-pdf-zoomval');
        let pdf = null, zoom = 1, pages = [], idx = 0;
        try {
            const pdfjs = await import('./vendor/pdf/pdf.min.mjs');
            pdfjs.GlobalWorkerOptions.workerSrc = './vendor/pdf/pdf.worker.min.mjs';
            const data = await pdfBytes(it);
            if (!data || !data.length) throw new Error('nofile');
            pdf = await pdfjs.getDocument({ data, disableFontFace: true, isEvalSupported: false }).promise;
        } catch (e) {
            wrap.innerHTML = '<div class="st-preview-empty">' + icon('alert') + '<span>مش قادر أعرض الملف هنا — استخدم «فتح الملف» أو «تنزيل».</span></div>';
            return;
        }
        const total = pdf.numPages;
        let programmatic = 0;
        const setIdx = (i) => {
            idx = Math.max(0, Math.min(total - 1, i));
            countEl.textContent = (idx + 1) + ' / ' + total;
            const c = pages[idx];
            if (c) {
                programmatic = Date.now() + 600;
                try { wrap.scrollTo({ top: c.offsetTop - wrap.offsetTop, behavior: 'smooth' }); } catch (e) { wrap.scrollTop = c.offsetTop - wrap.offsetTop; }
            }
        };
        async function paint() {
            wrap.innerHTML = '';
            pages = [];
            const width = Math.min(920, Math.max(240, (wrap.clientWidth || 320) - 10));
            const dpr = Math.min(3, window.devicePixelRatio || 1);
            for (let n = 1; n <= total; n++) {
                const page = await pdf.getPage(n);
                const base = page.getViewport({ scale: 1 });
                /* نرسم بمقاس الشاشة الحقيقي (dpr) عشان النص يبقى واضح، من غير transform
                   لأنه بيلخبط مكان الحروف العربي */
                const vp = page.getViewport({ scale: (width / base.width) * zoom * dpr });
                const lab = document.createElement('div');
                lab.className = 'st-pdf-label';
                lab.textContent = 'صفحة ' + n + ' / ' + total;
                wrap.appendChild(lab);
                const canvas = document.createElement('canvas');
                canvas.className = 'st-pdf-page';
                canvas.width = Math.floor(vp.width);
                canvas.height = Math.floor(vp.height);
                canvas.style.width = Math.floor(vp.width / dpr) + 'px';
                canvas.style.height = Math.floor(vp.height / dpr) + 'px';
                wrap.appendChild(canvas);
                pages.push(canvas);
                /* الصفحة RTL، و pdf.js بيرسم بالـ ctx.direction الموروث — لازم ltr
                   وإلا النص بيتقلب وبيتزح مكانه */
                const ctx2d = canvas.getContext('2d');
                try { ctx2d.direction = 'ltr'; } catch (e) {}
                await page.render({ canvasContext: ctx2d, viewport: vp }).promise;
                if (n === 1) { const l = wrap.querySelector('.st-pdf-load'); if (l) l.remove(); }
                if (n === 1) setIdx(0);
            }
        }
        await paint();
        wrap.addEventListener('scroll', () => {
            if (!pages.length || Date.now() < programmatic) return;
            const top = wrap.getBoundingClientRect().top + 40;
            let best = 0;
            pages.forEach((c, i) => { if (c.getBoundingClientRect().top <= top) best = i; });
            if (best !== idx) { idx = best; countEl.textContent = (idx + 1) + ' / ' + total; }
        }, { passive: true });
        host.querySelectorAll('[data-pdf]').forEach(btn => {
            btn.addEventListener('click', async () => {
                const a = btn.dataset.pdf;
                if (a === 'in' || a === 'out') {
                    zoom = Math.min(3, Math.max(0.6, zoom + (a === 'in' ? 0.25 : -0.25)));
                    zoomEl.textContent = Math.round(zoom * 100) + '%';
                    await paint();
                    setIdx(idx);
                    return;
                }
                setIdx(a === 'next' ? idx + 1 : idx - 1);
            });
        });
    }

    async function paintPreview(host, it) {
        if (!host) return;
        const url = await blobUrlFor(it);
        if (!url) {
            host.innerHTML = '<div class="st-preview-empty">' + icon('alert') + '<span>الملف مش موجود في التخزين (اتمسح أو الجلسة اتقفلت).</span></div>';
            return;
        }
        const k = it.fileKind || 'file';
        if (k === 'image') host.innerHTML = '<img src="' + url + '" alt="' + esc(it.title) + '">';
        else if (k === 'video') {
            host.innerHTML = '<video src="' + url + '" controls playsinline></video>';
            const v = host.querySelector('video');
            if (v) bindVideoProgress(v, it);
        }
        else if (k === 'audio') host.innerHTML = '<audio src="' + url + '" controls></audio>';
        else if (k === 'pdf') { void renderPdfViewer(host, it); }
        else if (k === 'text') {
            try { const t = await (await storage.getBlob(it.blobId)).text(); host.innerHTML = '<pre class="st-pre">' + esc(t.slice(0, 4000)) + '</pre>'; }
            catch (e) { host.innerHTML = '<div class="st-preview-empty">معاينة غير متاحة</div>'; }
        } else host.innerHTML = '<div class="st-preview-empty">' + icon('file') + '<span>معاينة النوع ده مش متاحة — استخدم فتح أو تنزيل.</span></div>';
        const mediaEl = host.querySelector('img, video, audio, iframe');
        if (mediaEl) attachCloudFallback(mediaEl, it);
    }
    function bindVideoProgress(video, it) {
        let last = 0;
        const save = (patch) => push(() => cloudState.client.saveProgress(it.id, patch));
        video.addEventListener('play', () => {
            if (!it.watched) { it.watched = true; touch(); }
            save({ watched: true, position_seconds: Math.round(video.currentTime || 0) });
        }, { once: true });
        /* رجّع الفيديو للمكان اللي وقفت عنده بدل ما يبدأ من الأول */
        video.addEventListener('loadedmetadata', () => {
            const p = Number(it.posSeconds) || 0;
            const d = Number(video.duration) || 0;
            if (p > 3 && d && p < d - 5) { try { video.currentTime = p; } catch (e) {} }
        }, { once: true });
        video.addEventListener('timeupdate', () => {
            const t = Math.round(video.currentTime || 0);
            if (t - last < 10) return;
            last = t; it.posSeconds = t; it.watched = true; touch();
            save({ watched: true, position_seconds: t });
        });
        video.addEventListener('ended', () => {
            it.done = true; it.doneAt = nowTs(); it.watched = true; touch();
            save({ watched: true, completed: true, position_seconds: Math.round(video.duration || 0) });
            render();
        });
    }

    async function openFile(it) {
        const url = await blobUrlFor(it);
        if (!url) { toast('الملف مش موجود', 'error'); return; }
        try {
            const w = window.open(url, '_blank');
            if (!w) toast('المتصفح منع الفتح — استخدم تنزيل', 'error');
        } catch (e) { toast('مش قادر أفتح الملف هنا — جرّب تنزيل', 'error'); }
    }
    /* downloaded files carry an ER prefix and the lecture name */
    function downloadFileName(it) {
        const raw = String((it && (it.title || it.name)) || 'محاضرة');
        const m = /\.([a-z0-9]{2,5})$/i.exec(String((it && it.name) || ''));
        let ext = m ? '.' + m[1].toLowerCase() : '';
        if (!ext && it && it.fileKind === 'video') ext = '.mp4';
        if (!ext && it && it.fileKind === 'pdf') ext = '.pdf';
        let base = raw.replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, ' ').trim();
        if (ext && base.toLowerCase().endsWith(ext)) base = base.slice(0, -ext.length);
        base = base.replace(/^ER\s*-\s*/i, '').trim() || 'محاضرة';
        return ('ER - ' + base + ext).slice(0, 120);
    }
    async function downloadFile(it) {
        let url = await blobUrlFor(it);
        if (!url) { toast('الملف مش موجود', 'error'); return; }
        if (it.cloudPath && !it.blobId && /^https?:/i.test(url)) {
            let blob = null;
            try {
                blob = await fetchBlobWithProgress(url, null);
            } catch (e) {
                /* a private bucket rejects the public URL: sign it and retry once */
                try {
                    const signed = cloudState.client ? await cloudState.client.signedUrl(it.cloudPath) : null;
                    if (signed) blob = await fetchBlobWithProgress(signed, null);
                } catch (e2) { blob = null; }
            }
            if (!blob) { toast('التنزيل مش متاح دلوقتي — جرّب «نزّل على جهازك»', 'error'); return; }
            url = URL.createObjectURL(blob);
        }
        try {
            const a = document.createElement('a');
            a.href = url; a.download = downloadFileName(it);
            document.body.appendChild(a); a.click(); a.remove();
            toast('بيتنزّل');
        } catch (e) { toast('التنزيل مش متاح هنا', 'error'); }
    }
    function fetchBlobWithProgress(url, onProgress) {
        return new Promise((resolve, reject) => {
            const xhr = new XMLHttpRequest();
            xhr.open('GET', url);
            xhr.responseType = 'blob';
            xhr.onprogress = (ev) => { if (ev.lengthComputable && onProgress) onProgress(ev.loaded, ev.total); };
            xhr.onload = () => {
                if (xhr.status >= 200 && xhr.status < 300) resolve(xhr.response);
                else reject(new Error('السيرفر رد ' + xhr.status));
            };
            xhr.onerror = () => reject(new Error('مش قادر أنزّل الملف — اتأكد من النت'));
            xhr.send();
        });
    }
    /* pulls a cloud file onto this device so it plays with no connection */
    /* خرائط النسخ المحفوظة على الجهاز: بتفضل موجودة حتى بعد مزامنة السيرفر */
    function linkLocalCopies() {
        if (!data.localCopies || typeof data.localCopies !== 'object') data.localCopies = {};
        (data.items || []).forEach(it => {
            const bid = data.localCopies[it.id];
            if (bid && !it.blobId) { it.blobId = bid; }
            else if (it.blobId && !data.localCopies[it.id]) { data.localCopies[it.id] = it.blobId; }
        });
    }
    async function saveLocalCopy(it) {
        if (!it || it.blobId) return;
        if (storage.kind === 'hosted') { toast('ثبّت التطبيق الأول عشان الملف يتحفظ على جهازك', 'error'); return; }
        const entry = { id: it.id, name: it.title || it.name || 'ملف', loaded: 0, total: it.size || 0, percent: 0, state: 'up', kind: 'down', error: '' };
        uploads.unshift(entry);
        paintUploads();
        try {
            const onProgress = (loaded, total) => {
                entry.loaded = loaded;
                if (total) entry.total = total;
                entry.percent = entry.total ? Math.min(100, Math.round((loaded / entry.total) * 100)) : 0;
                paintUploads();
            };
            let blob = null;
            const pub = cloudPublicUrl(it);
            if (pub) { try { blob = await fetchBlobWithProgress(pub, onProgress); } catch (e) { blob = null; } }
            /* الـbucket ممكن يكون خاص: جرّب رابط موقّع */
            if (!blob && cloudState.client && it.cloudPath) {
                try {
                    const signed = await cloudState.client.signedUrl(it.cloudPath);
                    if (signed) blob = await fetchBlobWithProgress(signed, onProgress);
                } catch (e) { blob = null; }
            }
            if (!blob) { toast('مش لاقي الملف على السيرفر', 'error'); throw new Error('مش لاقي الملف على السيرفر'); }
            const blobId = uid('b');
            await storage.putBlob(blobId, blob);
            it.blobId = blobId;
            it.localCopyAt = nowTs();
            if (!data.localCopies || typeof data.localCopies !== 'object') data.localCopies = {};
            data.localCopies[it.id] = blobId;
            entry.total = blob.size || entry.total;
            entry.loaded = entry.total;
            entry.percent = 100;
            entry.state = 'done';
            touch();
            paintUploads();
            render();
            toast('اتحفظ على جهازك — هيشتغل من غير نت');
            setTimeout(() => { const i = uploads.indexOf(entry); if (i >= 0) uploads.splice(i, 1); paintUploads(); }, 2600);
        } catch (e) {
            entry.state = 'error';
            entry.error = (e && e.message) || 'التنزيل فشل';
            paintUploads();
            toast('التنزيل فشل: ' + entry.error, 'error');
            setTimeout(() => { const i = uploads.indexOf(entry); if (i >= 0) uploads.splice(i, 1); paintUploads(); }, 15000);
        }
    }
    function openRenameSheet(it) {
        const html = sheetHead('إعادة تسمية') + `
<div class="st-sheet-body"><input id="rn" class="st-input" type="text" value="${esc(it.title)}"></div>
<div class="st-sheet-foot"><button class="st-btn st-btn-primary" data-sact="ok">حفظ</button><button class="st-btn st-btn-ghost" data-sact="close">إلغاء</button></div>`;
        openSheet(html, {
            onAction(act, btn, panel) {
                if (act === 'close') return closeSheet();
                if (act === 'ok') {
                    const v = panel.querySelector('#rn').value.trim();
                    if (!v) return;
                    updateItem(it.id, { title: v });
                    const ex = examOfItem(it); if (ex) { ex.title = v; touch(); }
                    closeSheet(); render(); toast('تم');
                }
            },
            after(p) { setTimeout(() => p.querySelector('#rn').select(), 60); },
        });
    }
    function openTextSheet(it) {
        const html = sheetHead('تعديل النص') + `
<div class="st-sheet-body"><textarea id="tx" class="st-input st-textarea" rows="10">${esc(it.text || '')}</textarea></div>
<div class="st-sheet-foot"><button class="st-btn st-btn-primary" data-sact="ok">حفظ</button><button class="st-btn st-btn-ghost" data-sact="close">إلغاء</button></div>`;
        openSheet(html, {
            wide: true,
            onAction(act, btn, panel) {
                if (act === 'close') return closeSheet();
                if (act === 'ok') { updateItem(it.id, { text: panel.querySelector('#tx').value }); closeSheet(); render(); toast('تم الحفظ'); }
            },
        });
    }
    function confirmDelete(it) {
        const html = sheetHead('حذف العنصر') + `
<div class="st-sheet-body"><p class="st-muted">هيتحذف «${esc(it.title)}» نهائيًا${it.kind === 'file' ? ' والملف نفسه كمان' : ''}.</p></div>
<div class="st-sheet-foot"><button class="st-btn st-btn-danger" data-sact="yes">حذف</button><button class="st-btn st-btn-ghost" data-sact="close">إلغاء</button></div>`;
        openSheet(html, {
            onAction(act) {
                if (act === 'close') return closeSheet();
                if (act === 'yes') { deleteItem(it.id); closeSheet(); render(); toast('تم الحذف'); }
            },
        });
    }
    function appUrl(hashPath) {
        try { return location.origin + location.pathname + (hashPath || ''); } catch (e) { return hashPath || ''; }
    }
    async function shareLink(data) {
        const text = data.text || '';
        try {
            if (navigator.share) { await navigator.share({ title: data.title || APP_NAME, text, url: data.url }); return true; }
        } catch (e) { if (e && e.name === 'AbortError') return false; }
        try {
            await navigator.clipboard.writeText([text, data.url].filter(Boolean).join(' '));
            toast('اللينك اتنسخ — الصقه في واتساب أو أي مكان');
            return true;
        } catch (e) {
            toast('مش قادر أفتح المشاركة على المتصفح ده', 'error');
            return false;
        }
    }
    function shareSubject(s) {
        const count = itemsOf(s.id).length;
        void shareLink({
            title: s.name,
            text: (/^مادة/.test(s.name) ? '«' + s.name + '»' : 'مادة «' + s.name + '»') + ' على ER' + (count ? ' — ' + count + ' عنصر' : ''),
            url: appUrl('#/subject/' + s.id),
        });
    }
    function shareItem(it) {
        const s = subjectById(it.subjectId);
        const isExam = it.kind === 'exam';
        void shareLink({
            title: it.title,
            text: (isExam ? 'امتحان «' + it.title + '»' : '«' + it.title + '»') + (s ? ' — ' + (/^مادة/.test(s.name) ? s.name : 'مادة ' + s.name) : '') + ' على ER',
            url: appUrl(isExam ? '#/exam/' + it.id : '#/subject/' + it.subjectId),
        });
    }
    function openGoalSheet() {
        const cur = getGoal();
        openSheet(sheetHead('هدف الأسبوع', 'كام محاضرة تحب تخلصها في الأسبوع؟') + `
<div class="st-sheet-body">
  <div class="st-goal-opts">
    ${[3, 5, 7].map(n => `<button class="st-goal-opt${cur === n ? ' is-on' : ''}" data-sact="goal-pick" data-n="${n}">${n} محاضرات</button>`).join('')}
  </div>
  <label class="st-label" for="goal-num">أو اكتب رقم</label>
  <input id="goal-num" class="st-input" type="number" min="1" max="60" inputmode="numeric" placeholder="مثلاً 4" value="${cur || ''}">
  <div class="st-sheet-actions">
    <button class="st-btn st-btn-primary" data-sact="goal-save">احفظ</button>
    ${cur ? '<button class="st-btn st-btn-ghost" data-sact="goal-clear">امسح الهدف</button>' : ''}
  </div>
</div>`, {
            onAction: (act, btn, panel) => {
                if (act === 'goal-pick') { const inp = panel.querySelector('#goal-num'); if (inp) inp.value = btn.dataset.n; panel.querySelectorAll('.st-goal-opt').forEach(x => x.classList.toggle('is-on', x === btn)); return; }
                if (act === 'goal-save') {
                    const inp = panel.querySelector('#goal-num');
                    const n = Math.round(Number(inp && inp.value));
                    if (!(n > 0)) { toast('اكتب رقم أكبر من صفر', 'error'); return; }
                    setGoal(n); closeSheet(); render(); toast('اتحفظ هدف الأسبوع: ' + n + ' محاضرة'); return;
                }
                if (act === 'goal-clear') { setGoal(0); closeSheet(); render(); toast('اتمسح هدف الأسبوع'); return; }
            },
        });
    }

    function openSubjectMenu(subjectId) {
        const s = subjectById(subjectId); if (!s) return;
        const html = sheetHead(s.name, 'خيارات المادة') + `
<div class="st-sheet-body st-menu">
  <button class="st-menu-item" data-sact="share">${icon('share')} مشاركة المادة</button>
  <button class="st-menu-item" data-sact="edit">${icon('edit')} إعادة التسمية والأيقونة</button>
  <button class="st-menu-item" data-sact="toggle-vis">${icon('key')} ${isPrivate(s) ? 'خليها عامة' : 'خليها خاصة (تظهر لك بس)'}</button>
  <button class="st-menu-item st-danger" data-sact="delete">${icon('trash')} حذف المادة وكل عناصرها</button>
</div>`;
        openSheet(html, {
            onAction(act) {
                if (act === 'close') return closeSheet();
                if (act === 'share') { closeSheet(); shareSubject(s); return; }
                if (act === 'edit') { closeSheet(); setTimeout(() => openSubjectSheet(s), 120); return; }
                if (act === 'toggle-vis') {
                    if (!canManage()) return;
                    updateSubject(s.id, { vis: isPrivate(s) ? 'public' : 'private' });
                    closeSheet(); render();
                    toast(isPrivate(s) ? 'المادة بقت عامة' : 'المادة بقت خاصة — تظهر لك بس');
                    return;
                }
                if (act === 'delete') {
                    closeSheet();
                    const h = sheetHead('حذف المادة') + `
<div class="st-sheet-body"><p class="st-muted">هتتحذف «${esc(s.name)}» مع ${itemsOf(s.id).length} عنصر وكل ملفاتها. مش هينفع الرجوع.</p></div>
<div class="st-sheet-foot"><button class="st-btn st-btn-danger" data-sact="yes">حذف نهائي</button><button class="st-btn st-btn-ghost" data-sact="close">إلغاء</button></div>`;
                    openSheet(h, { onAction(a) { if (a === 'close') return closeSheet(); if (a === 'yes') { deleteSubject(s.id); closeSheet(); render(); toast('تم حذف المادة'); } } });
                }
            },
        });
    }

    /* ---------- exam JSON in / out ---------- */
    function normalizeExamJSON(raw) {
        let doc;
        if (typeof raw === 'string') {
            try { doc = JSON.parse(raw); } catch (e) { throw new Error('الملف مش JSON صالح'); }
        } else doc = raw;
        if (!doc || typeof doc !== 'object') throw new Error('صيغة غير معروفة');
        const list = Array.isArray(doc) ? doc : (Array.isArray(doc.questions) ? doc.questions : null);
        if (!list) throw new Error('مفيش أسئلة في الملف');
        const title = String(doc.title || doc.name || 'امتحان مستورد').trim();
        const questions = list.map((q, i) => {
            if (!q || typeof q !== 'object') throw new Error('سؤال ' + (i + 1) + ' غير صالح');
            const type = (q.type === 'tf' || q.type === 'truefalse' || q.type === 'true_false') ? 'tf' : 'mcq';
            const text = String(q.text || q.question || q.q || '').trim();
            if (!text) throw new Error('سؤال ' + (i + 1) + ' من غير نص');
            const explain = String(q.explain || q.explanation || q.note || '').trim();
            if (type === 'tf') {
                const a = q.answer === true || q.answer === 'true' || q.answer === 1 || q.answer === 'صح' || q.answer === 'ص';
                return { id: uid('q'), type: 'tf', text, options: [], answer: a, explain };
            }
            const opts = (q.options || q.choices || q.answers || []).map(o => typeof o === 'string' ? o : String(o && (o.text || o.title) || '')).filter(o => o !== '');
            if (opts.length < 2) throw new Error('سؤال ' + (i + 1) + ' محتاج اختيارين على الأقل');
            let ans = q.answer;
            if (ans === undefined || ans === null) ans = q.correct;
            if (typeof ans === 'string') {
                const byText = opts.findIndex(o => o.trim() === ans.trim());
                ans = byText >= 0 ? byText : Number(ans);
            }
            if (typeof ans !== 'number' || isNaN(ans) || ans < 0 || ans >= opts.length) ans = 0;
            return { id: uid('q'), type: 'mcq', text, options: opts, answer: ans, explain };
        });
        if (!questions.length) throw new Error('الامتحان فاضي');
        return { title, questions };
    }
    async function importExamJSON(raw, section, partId) {
        try {
            const exam = normalizeExamJSON(raw);
            await addItem(ui.subjectId, section || 'exams', { kind: 'exam', title: exam.title, text: partId ? 'part:' + partId : undefined, exam: { id: uid('e'), title: exam.title, questions: exam.questions } });
            closeSheet(); render();
            toast('تم استيراد ' + exam.questions.length + ' سؤال');
        } catch (e) {
            toast(e && e.message ? e.message : 'الملف مش صالح', 'error');
        }
    }
    function examToJSON(ex) {
        return JSON.stringify({
            title: ex.title,
            questions: ex.questions.map(q => q.type === 'tf'
                ? { type: 'tf', text: q.text, answer: !!q.answer, explain: q.explain || '' }
                : { type: 'mcq', text: q.text, options: q.options, answer: q.answer, explain: q.explain || '' }),
        }, null, 2);
    }

    /* ---------- exam builder ---------- */
    function newQuestion(type) {
        return { id: uid('q'), type: type || 'mcq', text: '', options: ['', ''], answer: 0, explain: '' };
    }
    function openExamBuilder(item, section, existingExam, partId) {
        const subjectId = (item && item.subjectId) || ui.subjectId;
        const draft = existingExam
            ? JSON.parse(JSON.stringify(existingExam))
            : { id: uid('e'), title: '', questions: [] };
        if (!draft.questions.length) draft.questions.push(newQuestion('mcq'));
        draft.questions.forEach(q => { if (q.type === 'tf') q.answer = q.answer === true || q.answer === 1 || q.answer === 'true'; });

        const isBank = (section === 'homework') || (item && item.section === 'homework');
        const html = sheetHead(item ? (isBank ? 'تعديل بنك الأسئلة' : 'تعديل الامتحان') : (isBank ? 'بنك أسئلة شامل جديد' : 'امتحان جديد'),
            isBank ? 'أسئلة متنوعة (اختيار من متعدد + صح/غلط) بمستويات مختلفة على كل محتوى المادة' : 'اختيار من متعدد وصح/غلط — بيتصحح فورًا بعد التسليم') + `
<div class="st-sheet-body">
  <label class="st-label" for="ex-title">عنوان الامتحان</label>
  <input id="ex-title" class="st-input" type="text" placeholder="${isBank ? 'مثال: بنك أسئلة شامل' : 'مثال: امتحان الفصل الأول'}" value="${esc(draft.title || '')}">
  <div class="st-qlist" id="ex-qlist"></div>
  <button class="st-btn st-btn-soft st-btn-block" data-sact="add-q">${icon('plus')} سؤال جديد</button>
</div>
<div class="st-sheet-foot">
  <button class="st-btn st-btn-primary" data-sact="save">${item ? 'حفظ التعديلات' : 'حفظ الامتحان'}</button>
  <button class="st-btn st-btn-ghost" data-sact="close">إلغاء</button>
</div>`;

        const panel = openSheet(html, {
            wide: true,
            onAction(act, btn, p) {
                if (act === 'close') return closeSheet();
                const qid = btn.dataset.q;
                const q = qid ? draft.questions.find(x => x.id === qid) : null;
                if (act === 'add-q') { draft.questions.push(newQuestion('mcq')); paintQ(); return; }
                if (act === 'del-q' && q) { draft.questions = draft.questions.filter(x => x.id !== qid); if (!draft.questions.length) draft.questions.push(newQuestion('mcq')); paintQ(); return; }
                if (act === 'qtype' && q) {
                    q.type = btn.dataset.type;
                    if (q.type === 'tf') { q.options = []; q.answer = q.answer === true; }
                    else { q.options = (q.options && q.options.length >= 2) ? q.options : ['', '']; q.answer = typeof q.answer === 'number' ? q.answer : 0; }
                    paintQ(); return;
                }
                if (act === 'add-opt' && q) { if (q.options.length < 6) { q.options.push(''); paintQ(); } return; }
                if (act === 'del-opt' && q) { if (q.options.length > 2) { q.options.splice(Number(btn.dataset.oi), 1); if (q.answer >= q.options.length) q.answer = 0; paintQ(); } return; }
                if (act === 'qlevel' && q) { q.level = btn.dataset.level || 'mid'; paintQ(); return; }
                if (act === 'pick-answer' && q) { q.answer = Number(btn.dataset.oi); paintQ(); return; }
                if (act === 'pick-tf' && q) { q.answer = btn.dataset.value === 'true'; paintQ(); return; }
                if (act === 'save') {
                    const title = p.querySelector('#ex-title').value.trim();
                    if (!title) { toast('اكتب عنوان الامتحان', 'error'); return; }
                    const bad = draft.questions.findIndex(qq => !qq.text.trim() || (qq.type === 'mcq' && qq.options.filter(o => o.trim()).length < 2));
                    if (bad >= 0) { toast('السؤال ' + (bad + 1) + ' ناقص نص أو اختيارات', 'error'); return; }
                    const clean = draft.questions.map(qq => ({
                        id: qq.id, type: qq.type, level: qq.level || 'mid', text: qq.text.trim(), explain: (qq.explain || '').trim(),
                        options: qq.type === 'mcq' ? qq.options.map(o => o.trim()) : [],
                        answer: qq.type === 'tf' ? !!qq.answer : Math.min(Number(qq.answer) || 0, qq.options.length - 1),
                    }));
                    if (item) {
                        const ex = examOfItem(item);
                        if (ex) { ex.title = title; ex.questions = clean; }
                        else { const ex2 = { id: uid('e'), title, questions: clean }; data.exams.push(ex2); item.examId = ex2.id; }
                        updateItem(item.id, { title });
                        closeSheet(); render(); toast('تم حفظ الامتحان');
                    } else {
                        void addItem(subjectId, section || 'exams', { kind: 'exam', title, text: partId ? 'part:' + partId : undefined, exam: { id: draft.id, title, questions: clean } })
                            .then(() => { closeSheet(); render(); toast('تم إنشاء الامتحان'); });
                    }
                }
            },
            onInput(e, p) {
                const el = e.target;
                if (el.id === 'ex-title') { draft.title = el.value; return; }
                const card = el.closest('.st-qcard'); if (!card) return;
                const q = draft.questions.find(x => x.id === card.dataset.q); if (!q) return;
                const f = el.dataset.f;
                if (f === 'text') q.text = el.value;
                else if (f === 'explain') q.explain = el.value;
                else if (f === 'opt') q.options[Number(el.dataset.oi)] = el.value;
            },
        });

        function paintQ() {
            const host = panel.querySelector('#ex-qlist');
            if (!host) return;
            host.innerHTML = draft.questions.map((q, i) => {
                const opts = q.type === 'mcq'
                    ? `<div class="st-opts">${q.options.map((o, oi) => `
        <div class="st-opt-row">
          <button type="button" class="st-radio" data-sact="pick-answer" data-q="${q.id}" data-oi="${oi}" aria-pressed="${q.answer === oi}" aria-label="الإجابة الصحيحة">${q.answer === oi ? icon('check') : ''}</button>
          <input class="st-input" data-f="opt" data-oi="${oi}" value="${esc(o)}" placeholder="اختيار ${oi + 1}">
          ${q.options.length > 2 ? `<button type="button" class="st-icon-btn st-icon-sm" data-sact="del-opt" data-q="${q.id}" data-oi="${oi}" aria-label="حذف الاختيار">${icon('x')}</button>` : ''}
        </div>`).join('')}</div>
      <button type="button" class="st-btn st-btn-ghost st-btn-sm" data-sact="add-opt" data-q="${q.id}">${icon('plus')} اختيار</button>`
                    : `<div class="st-tf-pick">
        <button type="button" class="st-tf" data-sact="pick-tf" data-q="${q.id}" data-value="true" aria-pressed="${q.answer === true}">${icon('check')} صح</button>
        <button type="button" class="st-tf" data-sact="pick-tf" data-q="${q.id}" data-value="false" aria-pressed="${q.answer === false}">${icon('x')} غلط</button>
      </div>`;
                return `
<div class="st-qcard" data-q="${q.id}">
  <div class="st-qcard-head">
    <span class="st-qnum">سؤال ${i + 1}</span>
    <div class="st-seg-mini">
      <button type="button" data-sact="qtype" data-q="${q.id}" data-type="mcq" aria-selected="${q.type === 'mcq'}">اختيار من متعدد</button>
      <button type="button" data-sact="qtype" data-q="${q.id}" data-type="tf" aria-selected="${q.type === 'tf'}">صح / غلط</button>
    </div>
    <button type="button" class="st-icon-btn st-icon-sm" data-sact="del-q" data-q="${q.id}" aria-label="حذف السؤال">${icon('trash')}</button>
  </div>
  <div class="st-seg-mini st-level-pick">
    ${[['easy', 'سهل'], ['mid', 'متوسط'], ['hard', 'صعب']].map(([lv, name]) => `<button type="button" data-sact="qlevel" data-q="${q.id}" data-level="${lv}" aria-selected="${(q.level || 'mid') === lv}">${name}</button>`).join('')}
  </div>
  <textarea class="st-input st-textarea" data-f="text" rows="2" placeholder="نص السؤال">${esc(q.text)}</textarea>
  ${opts}
  <input class="st-input st-input-sm" data-f="explain" value="${esc(q.explain || '')}" placeholder="توضيح الإجابة (اختياري)">
</div>`;
            }).join('');
        }
        paintQ();
        setTimeout(() => { const t = panel.querySelector('#ex-title'); if (t && !draft.title) t.focus(); }, 80);
    }

    /* ---------- exam runner ---------- */
    /* the exam in progress is written to the device on every answer and move,
       so closing the app or losing the network never loses answers */
    function saveExamRun() {
        const run = ui.examRun;
        if (!run || run.submitted) return;
        data.examRuns = data.examRuns || {};
        data.examRuns[run.itemId] = {
            examId: run.examId, index: run.index,
            answers: Object.assign({}, run.answers),
            at: nowTs(),
        };
        touch();
    }
    function clearExamRun(itemId) {
        if (!data.examRuns || !data.examRuns[itemId]) return;
        delete data.examRuns[itemId];
        touch();
    }
    function resumeExam(itemId) {
        const saved = (data.examRuns || {})[itemId];
        const it = itemById(itemId);
        const ex = it ? examOfItem(it) : null;
        if (!saved || !ex) return null;
        const index = Math.min(Math.max(0, Number(saved.index) || 0), Math.max(0, ex.questions.length - 1));
        return { itemId, examId: ex.id, index, answers: Object.assign({}, saved.answers || {}), submitted: false, result: null };
    }
    function startExam(itemId) {
        const it = itemById(itemId); if (!it) return;
        const ex = examOfItem(it);
        if (!ex || !ex.questions.length) { toast('الامتحان مفيهوش أسئلة لسه', 'error'); return; }
        /* لو فيه محاولة متوقفة، كمّلها من مكانها بدل ما تبدأ من الأول */
        const resumed = resumeExam(itemId);
        ui.examRun = resumed || { itemId, examId: ex.id, index: 0, answers: {}, submitted: false, result: null };
        saveExamRun();
        closeSheet();
        go('#/exam/' + itemId);
        render();
        if (resumed) toast('كمّلت من سؤال ' + (resumed.index + 1) + ' — إجاباتك محفوظة');
    }
    function examScreenHTML() {
        const run = ui.examRun;
        if (!run) return '<div class="st-empty"><h3>مفيش امتحان شغال</h3><button class="st-btn" data-act="nav" data-screen="library">رجوع</button></div>';
        const it = itemById(run.itemId);
        const ex = it ? examOfItem(it) : null;
        if (!it || !ex) return '<div class="st-empty"><h3>الامتحان مش موجود</h3><button class="st-btn" data-act="nav" data-screen="library">رجوع</button></div>';
        if (run.submitted && run.result) return resultHTML(it, ex, run);
        const q = ex.questions[run.index];
        const total = ex.questions.length;
        const answered = run.answers[q.id] !== undefined;
        const val = run.answers[q.id];
        const isLast = run.index === total - 1;
        const doneCount = Object.keys(run.answers).length;
        const rightIndex = q.answer;
        let answerUI = '';
        if (q.type === 'mcq') {
            answerUI = '<div class="st-answers">' + q.options.map((o, oi) => {
                const cls = 'st-answer' + (val === oi ? ' is-picked' : '');
                return `<button class="${cls}" data-act="answer" data-value="${oi}" aria-pressed="${val === oi}">
  <span class="st-answer-letter">${oi + 1}</span><span>${esc(o)}</span>
  ${val === oi ? icon('check') : ''}
</button>`;
            }).join('') + '</div>';
        } else {
            const mk = (v, label, ico) => {
                const cls = 'st-answer st-answer-tf' + (val === v ? ' is-picked' : '');
                return `<button class="${cls}" data-act="answer" data-value="${v}" aria-pressed="${val === v}">${icon(ico)} ${label}</button>`;
            };
            answerUI = '<div class="st-answers st-answers-tf">' + mk('true', 'صح', 'check') + mk('false', 'غلط', 'x') + '</div>';
        }
        /* nothing is revealed while solving: the result comes after تسليم */
        const feedback = '';
        return `
<div class="st-exam-bar">
  <button class="st-icon-btn" data-act="exam-exit" aria-label="خروج">${icon('x')}</button>
  <div class="st-exam-bar-text"><strong>${esc(it.title)}</strong><span>سؤال ${run.index + 1} من ${total}</span></div>
  <span class="st-exam-count">${doneCount}/${total}</span>
</div>
<div class="st-exam-track"><i style="width:${total ? ((run.index + (answered ? 1 : 0)) / total) * 100 : 0}%"></i></div>
<div class="st-question">
  <p class="st-eyebrow">${q.type === 'tf' ? 'صح أو غلط' : 'اختيار من متعدد'}${q.level ? ` · <span class="st-level-tag">${q.level === 'easy' ? 'سهل' : q.level === 'hard' ? 'صعب' : 'متوسط'}</span>` : ''}</p>
  <h2 class="st-qtext">${esc(q.text)}</h2>
  ${answerUI}
  ${feedback}
</div>
<div class="st-jump">
  ${ex.questions.map((qq, qi) => `<button class="st-jump-dot${qi === run.index ? ' is-here' : ''}${run.answers[qq.id] !== undefined ? ' is-answered' : ''}" data-act="exam-jump" data-value="${qi}" aria-label="سؤال ${qi + 1}">${qi + 1}</button>`).join('')}
</div>
<div class="st-exam-nav">
  ${run.index > 0 ? `<button class="st-btn st-btn-ghost" data-act="exam-prev">${icon('back')} السابق</button>` : ''}
  ${isLast
                ? `<button class="st-btn st-btn-primary" data-act="exam-submit">تسليم وعرض النتيجة ${icon('chart')}</button>`
                : `<button class="st-btn st-btn-primary" data-act="exam-next">التالي ${icon('back', 'st-ico-flip')}</button>`}
</div>
<p class="st-hint-inline">تقدر تغيّر إجابتك وتتنقل بين الأسئلة زي ما تحب، والنتيجة بتظهر بس بعد التسليم.</p>`;
    }
    function resultHTML(it, ex, run) {
        const r = run.result;
        const msg = r.percent >= 85 ? 'ممتاز! إنت جاهز' : r.percent >= 60 ? 'كويس، محتاج مراجعة بسيطة' : 'محتاج تراجع الفصل تاني';
        const tone = r.percent >= 85 ? 'is-great' : r.percent >= 60 ? 'is-ok' : 'is-low';
        return `
<div class="st-result ${tone}">
  <div class="st-ring st-ring-lg" style="--p:${r.percent}">
    <svg viewBox="0 0 44 44" aria-hidden="true"><circle class="st-ring-bg" cx="22" cy="22" r="18.5"/><circle class="st-ring-fg" cx="22" cy="22" r="18.5"/></svg>
    <span class="st-ring-num">${r.percent}<small>%</small></span>
  </div>
  <h2>${msg}</h2>
  <p class="st-muted">${r.correct} صح من ${r.total} · ${esc(it.title)}</p>
  <div class="st-result-actions">
    <button class="st-btn st-btn-primary" data-act="exam-again">${icon('play', 'st-ico-flip')} إعادة الامتحان</button>
    <button class="st-btn st-btn-ghost" data-act="exam-exit">رجوع</button>
  </div>
</div>
<div class="st-section-head"><h3>المراجعة</h3></div>
<div class="st-review">
  ${ex.questions.map((q, i) => {
            const g = r.graded[i];
            const yourText = g.your === null || g.your === undefined ? 'مجاوبتش'
                : q.type === 'tf' ? (g.your === true ? 'صح' : 'غلط') : (q.options[g.your] || '—');
            const rightText = q.type === 'tf' ? (q.answer === true ? 'صح' : 'غلط') : (q.options[q.answer] || '—');
            return `<div class="st-review-item ${g.ok ? 'is-ok' : 'is-no'}">
  <div class="st-review-head"><span class="st-review-num">${i + 1}</span><span class="st-review-mark">${g.ok ? icon('check') : icon('x')}</span></div>
  <p class="st-review-q">${esc(q.text)}</p>
  <p class="st-review-a"><span>إجابتك:</span> <b>${esc(yourText)}</b></p>
  ${g.ok ? '' : `<p class="st-review-a st-review-right"><span>الصح:</span> <b>${esc(rightText)}</b></p>`}
  ${q.explain ? `<p class="st-review-explain">${esc(q.explain)}</p>` : ''}
</div>`;
        }).join('')}
</div>`;
    }
    function submitExam() {
        const run = ui.examRun; if (!run) return;
        const it = itemById(run.itemId); const ex = it ? examOfItem(it) : null;
        if (!ex) return;
        const graded = ex.questions.map(q => {
            const your = run.answers[q.id];
            const ok = q.type === 'tf' ? your === q.answer : your === q.answer;
            return { your: your === undefined ? null : your, ok };
        });
        const correct = graded.filter(g => g.ok).length;
        const percent = pct(correct, ex.questions.length);
        run.submitted = true;
        run.result = { correct, total: ex.questions.length, percent, graded };
        recordScore(it.id, percent, correct, ex.questions.length);
        clearExamRun(it.id);
        render();
    }

    /* ---------- export / import ---------- */
    function blobToDataURL(blob) {
        return new Promise((resolve, reject) => {
            const fr = new FileReader();
            fr.onload = () => resolve(fr.result);
            fr.onerror = () => reject(fr.error);
            fr.readAsDataURL(blob);
        });
    }
    async function dataURLToBlob(dataUrl) {
        const res = await fetch(dataUrl);
        return await res.blob();
    }
    async function buildExportDoc(includeFiles) {
        const doc = {
            v: 1, app: 'study-library', appVersion: APP_VERSION, exportedAt: nowTs(),
            subjects: data.subjects.map(s => ({ ...s })),
            items: data.items.map(it => ({ ...it })),
            exams: data.exams.map(e => ({ ...e })),
        };
        if (includeFiles) {
            const files = [];
            for (const it of data.items) {
                if (it.kind === 'file' && it.blobId) {
                    const blob = await storage.getBlob(it.blobId);
                    if (blob) files.push({ blobId: it.blobId, name: it.name, type: it.mime, data: await blobToDataURL(blob) });
                }
            }
            doc.files = files;
        }
        return doc;
    }
    function openExportSheet() {
        const html = sheetHead('تصدير المكتبة', 'ملف واحد تقدر تحتفظ بيه أو تبعته لصاحبك') + `
<div class="st-sheet-body">
  <label class="st-check-row"><input type="checkbox" id="ex-files"> <span><b>ضمّن الملفات نفسها</b><small>بيخلي الملف كبير — من غيرها بيتبعت الفهرس بس</small></span></label>
  <button class="st-btn st-btn-primary st-btn-block" data-sact="make">${icon('share')} إنشاء ملف التصدير</button>
  <div id="ex-out"></div>
</div>`;
        openSheet(html, {
            wide: true,
            onAction: async (act, btn, panel) => {
                if (act === 'close') return closeSheet();
                if (act === 'make') {
                    btn.disabled = true; btn.textContent = 'بيتجهز…';
                    try {
                        const includeFiles = panel.querySelector('#ex-files').checked;
                        const doc = await buildExportDoc(includeFiles);
                        const json = JSON.stringify(doc);
                        const name = 'study-library-' + new Date().toISOString().slice(0, 10) + '.json';
                        let downloaded = false;
                        try {
                            const blob = new Blob([json], { type: 'application/json' });
                            const url = URL.createObjectURL(blob);
                            const a = document.createElement('a');
                            a.href = url; a.download = name;
                            document.body.appendChild(a); a.click(); a.remove();
                            downloaded = true;
                        } catch (e) { downloaded = false; }
                        const out = panel.querySelector('#ex-out');
                        out.innerHTML = `
<p class="st-muted st-small">${downloaded ? 'لو التحميل مش بدأ، انسخ النص ده.' : 'التحميل مش متاح هنا — انسخ النص ده واحفظه في ملف.'} الحجم: ${fmtSize(json.length)}</p>
<textarea class="st-input st-json" id="ex-json" readonly rows="6">${esc(json)}</textarea>
<div class="st-inline-actions">
  <button class="st-btn st-btn-soft" data-sact="copy">${icon('share')} نسخ</button>
  <button class="st-btn st-btn-soft" data-sact="select">تحديد الكل</button>
</div>`;
                        btn.disabled = false; btn.innerHTML = icon('share') + ' إنشاء ملف تاني';
                    } catch (e) {
                        toast('التصدير فشل: ' + (e && e.message ? e.message : ''), 'error');
                        btn.disabled = false; btn.textContent = 'حاول تاني';
                    }
                    return;
                }
                if (act === 'copy' || act === 'select') {
                    const ta = panel.querySelector('#ex-json'); if (!ta) return;
                    ta.focus(); ta.select();
                    let ok = false;
                    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
                    if (!ok && navigator.clipboard) { try { await navigator.clipboard.writeText(ta.value); ok = true; } catch (e) {} }
                    toast(ok ? 'تم النسخ' : 'انسخ يدوي من النص المحدد', ok ? '' : 'error');
                }
            },
        });
    }
    function openImportSheet() {
        const html = sheetHead('استيراد مكتبة', 'اختار ملف JSON أو الصق النص') + `
<div class="st-sheet-body">
  <div class="st-drop" data-sact="pick">
    ${icon('upload')}
    <strong>اختار ملف التصدير</strong>
    <span>study-library-*.json</span>
  </div>
  <input type="file" id="im-file" accept=".json,application/json" hidden>
  <label class="st-label" for="im-text">أو الصق النص هنا</label>
  <textarea id="im-text" class="st-input st-json" rows="4" placeholder='{"app":"study-library",...}'></textarea>
  <label class="st-check-row"><input type="checkbox" id="im-replace"> <span><b>استبدال المكتبة الحالية</b><small>من غير تحديد، العناصر الجديدة بتتضاف والمكرر بيتساب</small></span></label>
  <button class="st-btn st-btn-primary st-btn-block" data-sact="run">${icon('upload')} استيراد</button>
</div>`;
        openSheet(html, {
            wide: true,
            onAction: async (act, btn, panel) => {
                if (act === 'close') return closeSheet();
                if (act === 'pick') { const i = panel.querySelector('#im-file'); if (i) i.click(); return; }
                if (act === 'run') {
                    const raw = panel.querySelector('#im-text').value.trim();
                    if (!raw) { toast('اختار ملف أو الصق النص', 'error'); return; }
                    await runImport(raw, panel.querySelector('#im-replace').checked);
                }
            },
            onChange: async (e, panel) => {
                if (e.target && e.target.id === 'im-file') {
                    const f = e.target.files && e.target.files[0];
                    if (!f) return;
                    const text = await f.text();
                    panel.querySelector('#im-text').value = text;
                    toast('الملف اتقرأ — دوس استيراد');
                }
            },
        });
    }
    async function runImport(raw, replace) {
        let doc;
        try { doc = JSON.parse(raw); } catch (e) { toast('الملف مش JSON صالح', 'error'); return; }
        if (!doc || !Array.isArray(doc.subjects) || !Array.isArray(doc.items)) { toast('ده مش ملف مكتبة مذاكرة', 'error'); return; }
        if (replace) {
            for (const it of data.items) await storage.delBlob(it.blobId).catch(() => {});
            data.subjects = []; data.items = []; data.exams = [];
        }
        const haveSub = new Set(data.subjects.map(s => s.id));
        const haveItem = new Set(data.items.map(i => i.id));
        const haveExam = new Set(data.exams.map(e => e.id));
        let addedSub = 0, addedItem = 0;
        for (const s of doc.subjects) {
            if (!s || !s.id) continue;
            if (haveSub.has(s.id)) continue;
            data.subjects.push({ id: s.id, name: s.name || 'مادة', icon: s.icon || 'book', color: s.color || '#0f766e', createdAt: s.createdAt || nowTs() });
            haveSub.add(s.id); addedSub++;
        }
        for (const e of (doc.exams || [])) {
            if (!e || !e.id || haveExam.has(e.id)) continue;
            data.exams.push({ id: e.id, title: e.title || 'امتحان', questions: Array.isArray(e.questions) ? e.questions : [] });
            haveExam.add(e.id);
        }
        const fileMap = new Map((doc.files || []).map(f => [f.blobId, f]));
        for (const it of doc.items) {
            if (!it || !it.id || haveItem.has(it.id)) continue;
            if (!data.subjects.some(s => s.id === it.subjectId)) continue;
            const copy = { ...it };
            if (copy.kind === 'file' && copy.blobId && fileMap.has(copy.blobId)) {
                try {
                    const blob = await dataURLToBlob(fileMap.get(copy.blobId).data);
                    await storage.putBlob(copy.blobId, blob);
                } catch (e) { copy.missing = true; }
            } else if (copy.kind === 'file' && !fileMap.has(copy.blobId)) {
                copy.missing = true;
            }
            data.items.push(copy); haveItem.add(copy.id); addedItem++;
        }
        touch();
        closeSheet(); render();
        toast('تم الاستيراد: ' + addedSub + ' مادة و' + addedItem + ' عنصر');
    }

    /* ---------- settings: server ---------- */
    function openServerSheet() {
        const cfg = cloudCfg();
        const html = sheetHead('السيرفر (Supabase)', 'المشروع متظبط افتراضيًا — غيّره لو عندك مشروع تاني') + `
<div class="st-sheet-body">
  <p class="st-muted st-small">التطبيق بيسجّل الدخول على Supabase وبيحفظ المواد والتقدم ونتايج الامتحانات على حسابك. لو السيرفر مش متاح، التطبيق بيفضل شغال من النسخة المحفوظة على الجهاز.</p>
  <label class="st-label" for="sv-url">Project URL</label>
  <input id="sv-url" class="st-input st-ltr" type="url" dir="ltr" placeholder="https://xxxx.supabase.co" value="${esc(cfg.url || '')}" autocomplete="off">
  <label class="st-label" for="sv-key">Publishable key</label>
  <input id="sv-key" class="st-input st-ltr" type="text" dir="ltr" placeholder="sb_publishable_..." value="${esc(cfg.key || '')}" autocomplete="off">
  <label class="st-check-row"><input type="checkbox" id="sv-on" ${cfg.enabled ? 'checked' : ''}> <span><b>استخدم السيرفر</b><small>لو قفلتها، كل حاجة بتفضل على الجهاز ده</small></span></label>
  <div id="srv-status" class="st-muted st-small"></div>
  <div class="st-inline-actions">
    <button class="st-btn st-btn-primary" data-sact="save">حفظ</button>
    <button class="st-btn st-btn-soft" data-sact="test">اختبار الاتصال</button>
  </div>
  <p class="st-muted st-small">الجداول بتتعمل من ملف schema.sql في SQL Editor على Supabase (الخطوات في ملف التعليمات).</p>
</div>`;
        openSheet(html, {
            wide: true,
            onAction: async (act, btn, panel) => {
                if (act === 'close') return closeSheet();
                const url = panel.querySelector('#sv-url').value.trim().replace(/\/+$/, '');
                const key = panel.querySelector('#sv-key').value.trim();
                const on = panel.querySelector('#sv-on').checked;
                const status = panel.querySelector('#srv-status');
                if (act === 'test') {
                    if (!url || !key) { status.textContent = 'دخل الـURL والـkey الأول.'; return; }
                    status.textContent = 'بيختبر…';
                    try {
                        const res = await fetch(url + '/rest/v1/subjects?select=id&limit=1', { headers: { apikey: key, Authorization: 'Bearer ' + key } });
                        status.textContent = res.ok ? 'الاتصال شغال ✓' : 'السيرفر رد ' + res.status + ' — راجع الـkey والجداول (schema.sql).';
                    } catch (e) { status.textContent = 'مش قادر أوصل للسيرفر.'; }
                    return;
                }
                if (act === 'save') {
                    if (on && (!url || !key)) { status.textContent = 'لو هتستخدم السيرفر لازم الـURL والـkey.'; return; }
                    data.settings.cloud = { url, key, enabled: on };
                    touch();
                    closeSheet();
                    toast('اتحفظ — بيعيد الاتصال');
                    cloudState.error = '';
                    await initCloud();
                    render();
                }
            },
        });
    }

    /* ---------- usage / install ---------- */
    async function paintUsage() {
        const el = mount.querySelector('#st-usage');
        if (!el) return;
        const est = await storage.estimate();
        if (!est || !est.quota) { el.innerHTML = '<p class="st-muted st-small">المتصفح مش بيقول حجم التخزين المستخدم.</p>'; return; }
        const used = est.usage || 0;
        const raw = est.quota > 0 ? (used / est.quota) * 100 : 0;
        const shown = Math.round(raw);
        const p = Math.max(raw > 0 ? 2 : 0, Math.min(100, raw));
        el.innerHTML = `<div class="st-bar st-bar-lg"><i style="width:${p}%"></i></div><p class="st-muted st-small">${fmtSize(used)} مستخدم من ${fmtSize(est.quota)} · ${raw > 0 && shown < 1 ? 'أقل من 1%' : shown + '%'}</p>`;
    }
    let installEvent = null;
    function openInstallSheet() {
        if (installEvent) {
            installEvent.prompt();
            installEvent = null;
            return;
        }
        const html = sheetHead('تثبيت التطبيق', 'زي أي تطبيق على الموبايل أو الكمبيوتر') + `
<div class="st-sheet-body">
  <div class="st-install-step"><b>أندرويد (Chrome)</b><p>من قائمة النقط التلاتة اختار «إضافة إلى الشاشة الرئيسية» أو «تثبيت التطبيق».</p></div>
  <div class="st-install-step"><b>ويندوز (Chrome / Edge)</b><p>من الأيقونة اللي جنب شريط العنوان اختار «تثبيت».</p></div>
  <div class="st-install-step"><b>أوفلاين</b><p>بعد التثبيت بيفتح من غير نت، وكل ملفاتك محفوظة على الجهاز.</p></div>
</div>`;
        openSheet(html, { onAction(act) { if (act === 'close') closeSheet(); } });
    }

    /* ---------- events ---------- */
    function currentExam() {
        const run = ui.examRun; if (!run) return null;
        const it = itemById(run.itemId); if (!it) return null;
        return { it, ex: examOfItem(it) };
    }
    function onClick(e) {
        const t = e.target.closest('[data-act]');
        if (!t) return;
        if (t.closest('.st-sheet')) return;
        const act = t.dataset.act;
        const id = t.dataset.id;
        switch (act) {
            case 'nav': ui.screen = t.dataset.screen; ui.examRun = null; go('#/' + t.dataset.screen); break;
            case 'settings': ui.screen = 'settings'; go('#/settings'); break;
            case 'theme': {
                data.settings.theme = data.settings.theme === 'dark' ? 'light' : 'dark';
                rememberTheme();
                touch(); render(); break;
            }
            case 'add-subject': if (!canManage()) { toast('إضافة المواد للأدمن بس', 'error'); break; } openSubjectSheet(null); break;
            case 'auth-tab': ui.authTab = t.dataset.tab === 'up' ? 'up' : 'in'; ui.authMode = ui.authTab; cloudState.error = ''; render(); break;
            case 'auth-forgot': ui.authMode = 'forgot'; cloudState.error = ''; cloudState.notice = ''; render(); break;
            case 'auth-back': ui.authMode = ui.authTab; cloudState.error = ''; cloudState.notice = ''; render(); break;
            case 'auth-submit': void authSubmit(); break;
            case 'cloud-signout': void cloudSignOut(); break;
            case 'cloud-refresh': if (!canManage()) { toast('ده للأدمن بس', 'error'); break; } void pullCloud(); break;
            case 'done-view': ui.doneView = t.dataset.view === 'done'; render(); break;
            case 'notice-send': sendNotice(); break;
            case 'notice-clear': openClearAll(); break;
            case 'notif-on': void askNotifications(); break;
            case 'notif-mute': toggleMute(); break;
            case 'view-mode': setViewMode(t.dataset.mode); break;
            case 'user-open': openUserWarn(t.dataset.id); break;
            case 'user-warn': openUserWarn(t.dataset.id); break;
            case 'user-remove': openUserRemove(t.dataset.id); break;
            case 'user-restore': restoreUser(t.dataset.id); break;
            case 'notice-hide': dismissNotice(t.dataset.id); break;
            case 'notice-del': deleteNotice(t.dataset.id); break;
            case 'q-view': ui.qView = t.dataset.view || 'part'; render(); break;
            case 'sum-view': ui.sumView = t.dataset.view || 'sum'; render(); break;
            case 'sum-view-back': ui.sumView = ''; render(); break;
            case 'q-view-back': ui.qView = ''; render(); break;
            case 'update-now': void applyUpdate(); break;
            case 'check-update': void checkUpdate(true); break;
            case 'open-subject': go('#/subject/' + id); break;
            case 'share-subject': { const s = subjectById(id); if (s) shareSubject(s); break; }
            case 'goal-set': openGoalSheet(); break;
            case 'nudge-dismiss': { try { const nd = studyNudge(); if (nd) localStorage.setItem('er.nudgeSeen', String(nd.id).replace('nudge-', '')); } catch (e) {} render(); toast('تمام — مستنيينك ترجع'); break; }
            case 'subject-menu': if (!canManage()) { toast('تعديل المواد للأدمن بس', 'error'); break; } openSubjectMenu(id); break;
            case 'back': go(ui.tab ? '#/subject/' + ui.subjectId : '#/library'); break;
            case 'tab': ui.tab = t.dataset.tab; go('#/subject/' + ui.subjectId + '/' + ui.tab); break;
            case 'add-item': if (!canManage()) { toast('إضافة العناصر للأدمن بس', 'error'); break; } openAddSheet(t.dataset.section); break;
            case 'open-item': openItemSheet(id); break;
            case 'toggle-done': toggleDone(id); render(); break;
            case 'start-exam': startExam(id); break;
            case 'clear-search': ui.query = ''; render(); break;
            case 'export': if (!canManage()) { toast('ده للأدمن بس', 'error'); break; } openExportSheet(); break;
            case 'import': if (!canManage()) { toast('ده للأدمن بس', 'error'); break; } openImportSheet(); break;
            case 'install': openInstallSheet(); break;
            case 'server': if (!canManage()) { toast('ده للأدمن بس', 'error'); break; } openServerSheet(); break;
            case 'restore': {
                if (!canManage()) { toast('ده للأدمن بس', 'error'); break; }
                const h = sheetHead('استرجاع المحتوى القديم') + `
<div class="st-sheet-body"><p class="st-muted">هترجع المواد والملفات والامتحانات اللي كانت متحمّلة قبل كده، وتتضاف جنب أي حاجة عندك دلوقتي.</p></div>
<div class="st-sheet-foot"><button class="st-btn st-btn-primary" data-sact="yes">رجّعها</button><button class="st-btn st-btn-ghost" data-sact="close">إلغاء</button></div>`;
                openSheet(h, {
                    onAction: async (a) => {
                        if (a === 'close') return closeSheet();
                        if (a === 'yes') { closeSheet(); await restoreBundled(); }
                    },
                });
                break;
            }
            case 'wipe': {
                if (!canManage()) { toast('ده للأدمن بس', 'error'); break; }
                const h = sheetHead('مسح كل البيانات') + `
<div class="st-sheet-body"><p class="st-muted">هتتمسح كل المواد والملفات والامتحانات من الجهاز. مش هينفع الرجوع.</p></div>
<div class="st-sheet-foot"><button class="st-btn st-btn-danger" data-sact="yes">امسح كل حاجة</button><button class="st-btn st-btn-ghost" data-sact="close">إلغاء</button></div>`;
                openSheet(h, {
                    onAction: async (a) => {
                        if (a === 'close') return closeSheet();
                        if (a === 'yes') {
                            for (const it of data.items) await storage.delBlob(it.blobId).catch(() => {});
                            data.subjects = []; data.items = []; data.exams = [];
                            touch(); closeSheet(); render(); toast('اتمسح كله');
                        }
                    },
                });
                break;
            }
            case 'exam-exit': {
                const cur = currentExam();
                ui.examRun = null;
                go(cur ? '#/subject/' + cur.it.subjectId + '/questions' : '#/library');
                /* ارجع لنفس قائمة الامتحانات مش لشاشة الاختيار (go بيفضي الاختيار) */
                if (cur) {
                    const keep = cur.it.section === 'homework' ? 'bank' : (examPartId(cur.it) ? 'part' : 'full');
                    setTimeout(() => { ui.qView = keep; render(); }, 80);
                }
                break;
            }
            case 'exam-again': startExam(ui.examRun ? ui.examRun.itemId : null); break;
            case 'exam-prev': if (ui.examRun && ui.examRun.index > 0) { ui.examRun.index--; saveExamRun(); render(); } break;
            case 'exam-next': if (ui.examRun) { ui.examRun.index++; saveExamRun(); render(); } break;
            case 'exam-jump': if (ui.examRun) { ui.examRun.index = Number(t.dataset.value); saveExamRun(); render(); } break;
            case 'exam-submit': submitExam(); break;
            case 'answer': {
                const cur = currentExam(); if (!cur || !ui.examRun) break;
                const q = cur.ex.questions[ui.examRun.index];
                const raw = t.dataset.value;
                ui.examRun.answers[q.id] = q.type === 'tf' ? raw === 'true' : Number(raw);
                saveExamRun();
                render();
                break;
            }
        }
    }
    function onInput(e) {
        const el = e.target;
        /* خلي الاسم والإيميل محفوظين وانت بتكتب: أي إعادة رسم في النص
           (مزامنة أو رسالة خطأ) كانت بتفضّي الخانات */
        if (el && (el.id === 'au-name' || el.id === 'au-email')) {
            ui.authDraft = Object.assign({}, ui.authDraft || {});
            if (el.id === 'au-name') ui.authDraft.name = el.value;
            else ui.authDraft.email = el.value;
        }
        if (el && String(el.id || '').indexOf('au-') === 0) {
            /* first char: nothing else to do here */
        }
        if (el && el.id === 'st-q') {
            ui.query = el.value;
            const host = mount.querySelector('#st-results');
            if (host) host.innerHTML = searchResultsHTML();
            const clear = mount.querySelector('.st-clear');
            if (clear) clear.style.display = ui.query ? '' : 'none';
        }
    }
    function onFocusOut(e) {
        const el = e.target;
        if (el && String(el.id || '').indexOf('au-') === 0 && ui.pendingRender) {
            ui.pendingRender = false;
            setTimeout(() => { if (!document.activeElement || String(document.activeElement.id || '').indexOf('au-') !== 0) render(); }, 60);
        }
    }
    function onKey(e) {
        /* Enter في خانات الدخول = إرسال */
        if (e.key === 'Enter') {
            const ae = document.activeElement;
            if (ae && String(ae.id || '').indexOf('au-') === 0) {
                const btn = mount.querySelector('[data-act="auth-submit"]');
                if (btn) { e.preventDefault(); btn.click(); return; }
            }
        }
        if (e.key === 'Escape') {
            const sheet = mount.querySelector('.st-sheet-backdrop');
            if (sheet) { closeSheet(); return; }
            if (ui.screen === 'exam') { const cur = currentExam(); ui.examRun = null; go(cur ? '#/subject/' + cur.it.subjectId + '/exams' : '#/library'); }
        }
        if (e.key === 'Enter' && e.target && e.target.id === 'st-q') e.target.blur();
    }
    function onHash() {
        if (!ui.ready) return;
        const rec = (() => { try { return detectRecovery(); } catch (e) { return null; } })();
        if (rec) { void runRecovery(rec); return; }
        applyRoute(location.hash);
    }
    function onStorageEvent(e) { /* single-device app; nothing to sync */ }

    /* ---------- bundled content (seed) ---------- */
    let seedDoc = null;
    async function loadSeedDoc() {
        try { return (SEED && Array.isArray(SEED.subjects)) ? SEED : null; } catch (e) { return null; }
    }
    function hydrateSeededExams() {
        if (!seedDoc) return;
        data.exams.forEach(ex => {
            if (ex.seeded && (!ex.questions || !ex.questions.length)) {
                const src = seedDoc.exams.find(x => x.title === ex.title);
                if (src) ex.questions = src.questions;
            }
        });
    }
    async function runSeed(force) {
        if (!seedDoc) return false;
        if (!force && (data.seedVersion || 0) >= (seedDoc.version || 1)) return false;
        const keyToSubject = {};
        for (const s of seedDoc.subjects) {
            let subject = data.subjects.find(x => x.seedKey === s.key) || data.subjects.find(x => x.name === s.name);
            if (!subject) subject = addSubject({ name: s.name, icon: s.icon, color: s.color });
            subject.seedKey = s.key;
            keyToSubject[s.key] = subject.id;
        }
        for (const it of seedDoc.items) {
            const sid = keyToSubject[it.subject];
            if (!sid) continue;
            const existing = data.items.find(x => x.subjectId === sid && x.title === it.title);
            if (existing) {
                if (it.pages) existing.pages = it.pages;
                if (it.src) existing.src = it.src;
                if (it.mime && !existing.mime) existing.mime = it.mime;
                continue;
            }
            await addItem(sid, it.section, {
                kind: 'file', title: it.title, src: it.src, name: it.name, mime: it.mime,
                size: 0, fileKind: fileKind(it.mime, it.name),
            });
        }
        for (const ex of seedDoc.exams) {
            const sid = keyToSubject[ex.subject];
            if (!sid) continue;
            if (data.items.some(x => x.subjectId === sid && x.kind === 'exam' && x.title === ex.title)) continue;
            const item = await addItem(sid, 'exams', { kind: 'exam', title: ex.title, exam: { id: uid('e'), title: ex.title, questions: ex.questions } });
            item.seeded = true;
            const created = examById(item.examId);
            if (created) created.seeded = true;
        }
        data.seedVersion = seedDoc.version || 1;
        touch();
        return true;
    }

    /* the bundled subjects left the interface; clear them from any device that
       already has them, and keep the seed for a one-click restore */
    function purgeBundled() {
        if (data.purgeBundledV1) return;
        const doomed = data.subjects.filter(s => s.seedKey === 'english' || s.seedKey === 'law');
        if (doomed.length) {
            const ids = new Set(doomed.map(s => s.id));
            data.items.filter(i => ids.has(i.subjectId)).forEach(it => removeItemFiles(it));
            data.items = data.items.filter(i => !ids.has(i.subjectId));
            data.subjects = data.subjects.filter(s => !ids.has(s.id));
        }
        data.purgeBundledV1 = true;
        touch();
    }

    async function restoreBundled() {
        seedDoc = await loadSeedDoc();
        if (!seedDoc) { toast('مفيش محتوى محفوظ', 'error'); return; }
        await runSeed(true);
        data.purgeBundledV1 = true;
        touch(); render(); toast('رجعت المواد والملفات والامتحانات');
    }

    /* first open: a short Arabic welcome that points at the first subject */
    function maybeWelcome() {
        if (data.settings.welcomed) return;
        if (hasSavedSession()) return;
        if (data.subjects.length) { data.settings.welcomed = true; touch(); return; }
        const admin = canManage();
        const html = sheetHead('أهلاً بيك في ER', 'مكتبة المذاكرة') + `
<div class="st-sheet-body">
  <p class="st-muted">${admin
        ? 'التطبيق فاضي عن قصد عشان تبدأ انت. اضغط «ضيف مادتك الأولى»، اكتب اسم المادة (مثلاً: اقتصاد)، وبعدها ارفع محاضراتها وملخصاتها وأسئلتها.'
        : 'كل محاضراتك وملخصاتك وامتحاناتك في مكان واحد. اختار مادتك وابدأ.'}</p>
</div>
<div class="st-sheet-foot">
  ${admin
        ? `<button class="st-btn st-btn-primary" data-sact="add">${icon('plus')} ضيف مادتك الأولى</button>`
        : `<button class="st-btn st-btn-primary" data-sact="close">تصفح المواد</button>`}
  <button class="st-btn st-btn-ghost" data-sact="close">بعدين</button>
</div>`;
        openSheet(html, {
            onAction(act) {
                if (act === 'close') { data.settings.welcomed = true; touch(); closeSheet(); return; }
                if (act === 'add') { data.settings.welcomed = true; touch(); closeSheet(); setTimeout(() => openSubjectSheet(null), 140); }
            },
        });
    }

    /* ---------- boot ---------- */
    async function checkUpdate(manual) {
        if (updateState.checking) return;
        /* the hosted File has no service worker to swap, so it never self-updates */
        if (mode === 'hosted') { if (manual) toast('التحديث بيوصل لوحده في النسخة المثبتة', 'error'); return; }
        updateState.checking = true;
        try {
            const res = await fetch('./version.json?t=' + Date.now(), { cache: 'no-store' });
            if (!res.ok) { if (manual) toast('مش قادر أتحقق من التحديث', 'error'); return; }
            const j = await res.json();
            const latest = String(j.version || '');
            if (latest && latest !== APP_VERSION) {
                const fresh = !updateState.available;
                updateState.available = true; updateState.latest = latest;
                /* take the new build automatically on a normal load: an old
                   build must never keep running (and keep old sessions) after a
                   deploy. One attempt per build, so a stubborn cache cannot
                   reload the page in a loop. */
                let tried = false;
                try { tried = sessionStorage.getItem('er.update.try.' + latest) === '1'; } catch (e) {}
                if (!manual && !tried) {
                    try { sessionStorage.setItem('er.update.try.' + latest, '1'); } catch (e) {}
                    render();
                    setTimeout(() => { void applyUpdate(); }, 900);
                    return;
                }
                render();
                if (manual && fresh) toast('في تحديث جديد');
            } else {
                updateState.available = false;
                if (manual) toast('انت على آخر نسخة (' + APP_VERSION + ')');
            }
        } catch (e) {
            if (manual) toast('مش قادر أتحقق من التحديث', 'error');
        } finally {
            updateState.checking = false;
        }
    }
    async function applyUpdate() {
        const btn = mount.querySelector('[data-act="update-now"]');
        if (btn) { btn.disabled = true; btn.textContent = 'بيحدّث…'; }
        try {
            if ('serviceWorker' in navigator) {
                const reg = await navigator.serviceWorker.getRegistration();
                if (reg) {
                    try { await reg.update(); } catch (e) {}
                    const w = reg.waiting || reg.installing;
                    if (w) { try { w.postMessage({ type: 'SKIP_WAITING' }); } catch (e) {} }
                    await new Promise(res => {
                        let done = false;
                        const fin = () => { if (!done) { done = true; res(); } };
                        try { navigator.serviceWorker.addEventListener('controllerchange', fin, { once: true }); } catch (e) {}
                        setTimeout(fin, 2000);
                    });
                }
            }
            try { const keys = await caches.keys(); await Promise.all(keys.map(k => caches.delete(k))); } catch (e) {}
            location.reload();
        } catch (e) { location.reload(); }
    }
    function updateBannerHTML() {
        if (!updateState.available) return '';
        return `<div class="st-banner is-update">${icon('download')}<span>في تحديث جديد (${esc(updateState.latest || '')}) — اضغط لتحديث التطبيق من غير ما تمسحه.</span>
  <button class="st-btn st-btn-primary st-banner-btn" data-act="update-now">حدّث الآن</button></div>`;
    }

    /* a recovery link can arrive as a fresh page load or as a hash change */
    function detectRecovery() {
        const raw = ((location.hash || '').replace(/^#/, '') + '&' + (location.search || '').replace(/^\?/, ''))
            .replace(/&+/g, '&').replace(/^&|&$/g, '');
        const p = new URLSearchParams(raw);
        const access = p.get('access_token');
        const code = p.get('code');
        const errCode = p.get('error_code') || p.get('error');
        let rec = null;
        if (access && (p.get('refresh_token') || p.get('type') === 'recovery')) rec = { kind: 'implicit', access, refresh: p.get('refresh_token') };
        else if (code) rec = { kind: 'code', code };
        else if (errCode) rec = { kind: 'error', detail: p.get('error_description') || errCode };
        if (!rec) return null;
        try { history.replaceState(null, '', location.pathname + '#/account'); } catch (e) {}
        return rec;
    }
    async function runRecovery(rec) {
        ui.screen = 'account';
        ui.authMode = 'reset';
        render();
        if (!cloudState.client) return;
        if (rec.kind === 'error') {
            ui.authMode = 'forgot';
            cloudState.error = 'لينك تغيير كلمة السر انتهت مدته أو اتستخدم قبل كده — اطلب لينك جديد من هنا.';
            render();
            return;
        }
        try {
            if (rec.kind === 'code') await cloudState.client.exchangeCode(rec.code);
            else await cloudState.client.adoptSession(rec.access, rec.refresh);
            const sess = await cloudState.client.session();
            cloudState.user = sess ? sess.user : null;
            ui.authMode = 'reset';
            cloudState.error = '';
        } catch (e) {
            ui.authMode = 'reset';
            const msg = String((e && e.message) || '');
            cloudState.error = /jwt|token|expired|invalid|صالح|code/i.test(msg)
                ? 'اللينك مش صالح أو انتهت مدته — اضغط «رجوع» واطلب لينك جديد.'
                : (msg || 'اللينك مش صالح — اطلب لينك جديد');
        }
        go('#/account');
        render();
    }

    async function boot() {
        seedDoc = await loadSeedDoc();
        /* a password-reset link comes back as #access_token=…&type=recovery;
           take the tokens out of the hash before the router sees it */
        try { pendingRecovery = detectRecovery(); } catch (e) { pendingRecovery = null; }
        try {
            await storage.init();
            const loaded = await storage.load();
            if (loaded && loaded.v) {
                data.subjects = Array.isArray(loaded.subjects) ? loaded.subjects : [];
                data.items = Array.isArray(loaded.items) ? loaded.items : [];
                data.exams = Array.isArray(loaded.exams) ? loaded.exams : [];
                data.attempts = Array.isArray(loaded.attempts) ? loaded.attempts : [];
                data.examRuns = loaded.examRuns && typeof loaded.examRuns === 'object' ? loaded.examRuns : {};
                data.cloudAuth = loaded.cloudAuth && typeof loaded.cloudAuth === 'object' ? loaded.cloudAuth : {};
                data.settings = Object.assign({ theme: 'dark', welcomed: false, viewMode: 'admin' }, loaded.settings || {});
                data.createdAt = loaded.createdAt || nowTs();
                data.localCopies = loaded.localCopies && typeof loaded.localCopies === 'object' ? loaded.localCopies : {};
            } else if (mode === 'standalone' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
                data.settings.theme = 'dark';
            }
        } catch (e) { /* start empty */ }
        const savedCloud = (data.settings && data.settings.cloud) || {};
        data.settings.cloud = Object.assign({ enabled: true }, DEFAULT_CLOUD, savedCloud);

        /* a device that already holds a session opens straight on the library,
           even before the server answers */
        if (hasSavedSession()) {
            const u = savedUser();
            if (u) { cloudState.user = u; cloudState.restoreTried = false; }
        }

        try { linkLocalCopies(); } catch (e) {}
        rememberTheme();
        hydrateSeededExams();
        ui.hasSeed = !!(seedDoc && Array.isArray(seedDoc.subjects) && seedDoc.subjects.length);
        try { purgeBundled(); } catch (e) {}
        try { document.title = APP_TITLE; } catch (e) {}

        window.addEventListener('unhandledrejection', (ev) => {
            try { ui.lastError = 'REJ: ' + ((ev.reason && (ev.reason.stack || ev.reason.message)) || ev.reason); } catch (e) {}
        });
        window.addEventListener('error', (ev) => {
            try { ui.lastError = 'ERR: ' + (ev.message || '') + ' @ ' + (ev.filename || '') + ':' + (ev.lineno || ''); } catch (e) {}
        });
        if (gateOn()) mount.innerHTML = gateHTML();
        else mount.innerHTML = shellHTML();
        ui.ready = true;
        if (storage.mode === 'memory') { ui.saveState = 'error'; }
        window.addEventListener('beforeinstallprompt', (ev) => { ev.preventDefault(); installEvent = ev; });
        applyRoute(location.hash && location.hash.length > 1 ? location.hash : '#/library');
        /* a recovery link must land on the new-password screen, never on the sign-in form */
        if (pendingRecovery) {
            ui.screen = 'account';
            ui.authMode = pendingRecovery.kind === 'error' ? 'forgot' : 'reset';
            if (pendingRecovery.kind === 'error') {
                cloudState.error = 'لينك تغيير كلمة السر انتهت مدته أو اتستخدم قبل كده — اطلب لينك جديد من هنا.';
            }
        }
        /* swipe a notice away, like a phone notification */
        let swipe = null;
        mount.addEventListener('pointerdown', (e) => {
            const card = e.target && e.target.closest ? e.target.closest('.st-notice') : null;
            if (!card) return;
            if (e.target.closest('button') && !e.target.closest('.st-notice-x')) return;
            swipe = { card, id: card.dataset.id, x0: e.clientX, y0: e.clientY, dx: 0, active: true };
            card.style.transition = 'none';
        });
        mount.addEventListener('pointermove', (e) => {
            if (!swipe || !swipe.active) return;
            const dx = e.clientX - swipe.x0, dy = e.clientY - swipe.y0;
            if (Math.abs(dy) > Math.abs(dx) && Math.abs(dy) > 12) { swipe.active = false; swipe.card.style.transform = ''; swipe.card.style.opacity = ''; return; }
            swipe.dx = dx;
            swipe.card.style.transform = 'translateX(' + dx + 'px)';
            swipe.card.style.opacity = String(Math.max(0.35, 1 - Math.abs(dx) / 220));
        });
        const endSwipe = () => {
            if (!swipe) return;
            const cur = swipe; swipe = null;
            cur.card.style.transition = '';
            if (cur.active && Math.abs(cur.dx) > 88) {
                cur.card.style.transform = 'translateX(' + (cur.dx > 0 ? 460 : -460) + 'px)';
                cur.card.style.opacity = '0';
                setTimeout(() => dismissNotice(cur.id), 150);
            } else {
                cur.card.style.transform = '';
                cur.card.style.opacity = '';
            }
        };
        mount.addEventListener('pointerup', endSwipe);
        mount.addEventListener('pointercancel', endSwipe);
        mount.addEventListener('click', onClick);
        mount.addEventListener('input', onInput);
        mount.addEventListener('focusout', onFocusOut);
        mount.addEventListener('keydown', onKey);
        window.addEventListener('hashchange', onHash);
        window.addEventListener('popstate', () => {
            const w = mount.querySelector('.st-sheet-backdrop.is-open');
            if (w) closeSheet(true);
        });

        const splash = mount.querySelector('.st-splash');
        if (splash) {
            if (mode === 'hosted') splash.remove();
            else setTimeout(() => { splash.classList.add('is-done'); setTimeout(() => splash.remove(), 700); }, 620);
        }
        if (ui.screen === 'settings') void paintUsage();
        if (ui.screen === 'library') setTimeout(maybeWelcome, 260);
        /* the cloud connects after the app is on screen, so a slow or missing
           server never keeps the app from opening */
        window.addEventListener('online', retryCloudNow);
        setInterval(() => { void refreshNotices(true); }, 60000);
        document.addEventListener('visibilitychange', () => {
            if (document.hidden) return;
            if (!cloudState.ready || cloudState.offline || !cloudState.user) retryCloudNow();
            else void refreshNotices(true);
        });
        setTimeout(() => { void checkUpdate(false); }, 5000);
        setInterval(() => { void checkUpdate(false); }, 10 * 60 * 1000);
        document.addEventListener('visibilitychange', () => { if (!document.hidden) void checkUpdate(false); });
        /* a new service worker taking over reloads the page once, so a deploy
           lands by itself instead of leaving an old build running */
        if ('serviceWorker' in navigator) {
            try {
                navigator.serviceWorker.addEventListener('controllerchange', () => {
                    let done = false;
                    try { done = sessionStorage.getItem('er.sw.reloaded') === '1'; } catch (e) {}
                    if (done) return;
                    try { sessionStorage.setItem('er.sw.reloaded', '1'); } catch (e) {}
                    location.reload();
                });
            } catch (e) {}
            setTimeout(() => { try { sessionStorage.removeItem('er.sw.reloaded'); } catch (e) {} }, 9000);
        }
        setTimeout(() => {
            initCloud().then(async () => {
                if (pendingRecovery && cloudState.client) {
                    const rec = pendingRecovery; pendingRecovery = null;
                    await runRecovery(rec);
                    return;
                }
                render(); if (ui.screen === 'settings') void paintUsage();
            }).catch(() => {});
        }, 40);
        if (ui.screen === 'subject') {
            const active = mount.querySelector('.st-tab[aria-selected="true"]');
            if (active && active.scrollIntoView) { try { active.scrollIntoView({ inline: 'center', block: 'nearest' }); } catch (e) {} }
        }
    }

    const api = {
        boot,
        destroy() {
            state.destroyed = true;
            try { mount.removeEventListener('click', onClick); mount.removeEventListener('input', onInput); mount.removeEventListener('keydown', onKey); window.removeEventListener('hashchange', onHash); } catch (e) {}
            ui.blobUrls.forEach(u => { try { URL.revokeObjectURL(u); } catch (e) {} });
            mount.innerHTML = '';
        },
        // used by tests and the shell
        addSubject, addItem, updateItem, toggleDone, deleteItem, data, ui, go, render,
        checkUpdate, applyUpdate, updateState,
        get storageKind() { return storage.kind + ':' + storage.mode; },
    };
    return api;
}
