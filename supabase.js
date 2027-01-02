/* ==========================================================================
   Cloud layer — Supabase (supabase-js v2, vendored in ./vendor/supabase.js)
   The app keeps working locally; this layer only mirrors the library to the
   server when a user is signed in. Tables and RLS: supabase/schema.sql
   ========================================================================== */

import { createClient } from './vendor/supabase.js';

/* The project the app ships pointed at. Editable in the settings screen. */
export const DEFAULT_CLOUD = {
    url: 'https://wwpytwukctcqjlzpsjao.supabase.co',
    key: 'sb_publishable_L8zQIbg4wSuhOkfZ74PCTA_NNLOVtUF',
};

/* Honest auth errors: the server code decides the message, so the screen can
   say whether it is the password, an unconfirmed email or a rate limit. */
function authMessage(msg, fallback, code) {
    const m = String(msg || '');
    const c = String(code || '');
    if (c === 'invalid_credentials' || /invalid login credentials/i.test(m)) {
        return 'الإيميل أو كلمة السر غلط. لو الإيميل صح ومش فاكر كلمة السر، اضغط «نسيت كلمة السر؟» تحت ونجددها.';
    }
    if (c === 'email_not_confirmed' || /email not confirmed/i.test(m)) {
        return 'الإيميل لسه مش متأكد. افتح الرسالة اللي جتلك على الإيميل ودوس على لينك التأكيد، وبعدها ادخل عادي.';
    }
    if (c === 'user_already_exists' || c === 'email_exists' || /user already registered/i.test(m)) {
        return 'الإيميل ده معمول بيه حساب قبل كده — جرّب تدخل بيه بدل ما تعمل حساب جديد.';
    }
    if (c === 'weak_password' || /password should be at least|weak/i.test(m)) {
        return 'كلمة السر ضعيفة — 8 حروف على الأقل ويفضل فيها أرقام.';
    }
    if (c === 'over_email_send_rate_limit' || c === 'over_request_rate_limit' || /rate limit|too many requests/i.test(m)) {
        return 'طلبات كتير في وقت قصير — استنى دقيقة وجرّب تاني.';
    }
    if (c === 'signup_disabled') return 'التسجيل مقفول على المشروع ده.';
    if (/jwt is not valid|invalid jwt|token has expired|invalid claim|invalid token/i.test(m)) {
        return 'لينك تغيير كلمة السر مش صالح أو انتهت مدته — اطلب لينك جديد من «نسيت كلمة السر».';
    }
    if (c === 'email_address_invalid' || /email address .* is invalid/i.test(m)) return 'الإيميل ده مش صالح — اتأكد إنه مكتوب صح.';
    if (/failed to fetch|networkerror|load failed/i.test(m)) return 'مش قادر أوصل للسيرفر — اتأكد من النت.';
    return m || fallback || 'حصل خطأ';
}

function iso(ts) {
    try { return new Date(ts || Date.now()).toISOString(); } catch (e) { return new Date().toISOString(); }
}

const HAS_LOCKS = (() => { try { return !!(typeof navigator !== 'undefined' && navigator.locks && navigator.locks.request); } catch (e) { return false; } })();
let authChain = Promise.resolve();
function authQueue(name, fn) {
    const run = authChain.then(() => fn());
    authChain = run.then(() => {}, () => {});
    return run;
}
function authLock(name, acquireTimeout, fn) {
    if (HAS_LOCKS) {
        try {
            return Promise.resolve(navigator.locks.request(name, { mode: 'exclusive' }, () => fn()))
                .catch(() => authQueue(name, fn));
        } catch (e) { /* denied: queue in-page */ }
    }
    return authQueue(name, fn);
}

export function createCloud(opts) {
    const url = String(opts.url || '').replace(/\/+$/, '');
    const key = String(opts.key || '');
    const storage = opts.storage || null;
    const client = createClient(url, key, {
        auth: {
            persistSession: true,
            autoRefreshToken: true,
            detectSessionInUrl: false,
            storageKey: 'er.auth.v1',
            /* real cross-tab lock when the browser has the Locks API (it keeps
               two refreshes from burning the same rotating refresh token); the
               hosted viewer denies Locks, so fall back to an in-page queue */
            lock: authLock,
            ...(storage ? { storage } : {}),
        },
    });

    let me = null;

    function unwrap(res, what) {
        if (res && res.error) throw new Error((what ? what + ': ' : '') + (res.error.message || 'خطأ في السيرفر'));
        return res ? res.data : null;
    }

    /* ---------- auth ---------- */
    /* the last auth failure, so the app can tell a dead network from a session
       the server really revoked (only the second one may ask for a sign-in) */
    let lastAuthError = null;
    async function session() {
        lastAuthError = null;
        try {
            const res = await client.auth.getSession();
            if (res && res.error) lastAuthError = res.error;
            const s = res && res.data ? res.data.session : null;
            me = s && s.user ? s.user : null;
            return s;
        } catch (e) {
            lastAuthError = e;
            me = null;
            return null;
        }
    }
    function authError() {
        if (!lastAuthError) return null;
        const e = lastAuthError;
        return {
            message: String((e && e.message) || ''),
            code: String((e && (e.code || e.error_code)) || ''),
            name: String((e && e.name) || ''),
            status: Number((e && e.status) || 0) || 0,
        };
    }
    async function signUp({ email, password, name }) {
        const res = await client.auth.signUp({
            email: String(email || '').trim(),
            password: String(password || ''),
            options: { data: { display_name: String(name || '').trim() } },
        });
        if (res.error) throw new Error(authMessage(res.error.message, 'مش قادر أعمل الحساب', res.error.code || res.error.status));
        if (res.data && res.data.session) { me = res.data.session.user; return res.data.session; }
        /* no session: the project still has "Confirm email" on */
        const err = new Error('الحساب اتعمل بس محتاج تأكيد إيميل. اقفل "Confirm email" من Supabase أو أكّد من الإيميل.');
        err.needsConfirm = true;
        throw err;
    }
    /* no email: a proper anonymous account when the project allows it,
       otherwise a device-only account with a hidden id instead of an email */
    async function signUpGuest({ password, name }) {
        try {
            const res = await client.auth.signInAnonymously({ options: { data: { display_name: String(name || '').trim() } } });
            if (res && !res.error && res.data && res.data.session) {
                try { if (password) await client.auth.updateUser({ password: String(password) }); } catch (e) {}
                me = res.data.session.user;
                return res.data.session;
            }
            const code = String((res && res.error && (res.error.code || res.error.error_code)) || '');
            if (code && code !== 'anonymous_provider_disabled') {
                throw new Error(authMessage(res.error.message, 'مش قادر أعمل الحساب', code));
            }
        } catch (e) {
            const code = String((e && (e.code || e.error_code)) || '');
            if (code && code !== 'anonymous_provider_disabled' && !/anonymous/i.test(String(e.message || ''))) {
                throw new Error(authMessage(e.message, 'مش قادر أعمل الحساب', code));
            }
        }
        const raw = (typeof crypto !== 'undefined' && crypto.randomUUID) ? crypto.randomUUID() : (String(Date.now()) + Math.random());
        const tag = String(raw).replace(/[^a-z0-9]/gi, '').slice(0, 12).toLowerCase();
        return signUp({ email: 'guest-' + tag + '@er-guest.local', password, name });
    }
    function isGuestUser() {
        const u = me || null;
        if (!u) return false;
        if (u.is_anonymous) return true;
        return /@er-guest\.local$/i.test(String(u.email || ''));
    }
    async function signIn({ email, password }) {
        const res = await client.auth.signInWithPassword({
            email: String(email || '').trim(),
            password: String(password || ''),
        });
        if (res.error) throw new Error(authMessage(res.error.message, '', res.error.code || res.error.status));
        me = res.data && res.data.session ? res.data.session.user : null;
        return res.data.session;
    }
    async function signOut() {
        try { await client.auth.signOut(); } catch (e) { /* ignore */ }
        me = null;
    }
    /* Password reset. Supabase mails a link that comes back to this app with
       #access_token=…&type=recovery; boot() hands those tokens to adoptSession. */
    async function resetPassword(email, redirectTo) {
        const res = await client.auth.resetPasswordForEmail(String(email || '').trim(),
            redirectTo ? { redirectTo } : undefined);
        if (res.error) throw new Error(authMessage(res.error.message, 'مش قادر أبعت رسالة تغيير كلمة السر', res.error.code || res.error.status));
        return true;
    }
    async function adoptSession(accessToken, refreshToken) {
        const res = await client.auth.setSession({ access_token: accessToken, refresh_token: refreshToken });
        if (res.error) throw new Error(authMessage(res.error.message, 'لينك تغيير كلمة السر مش صالح', res.error.code || res.error.status));
        me = res.data && res.data.session ? res.data.session.user : null;
        return res.data ? res.data.session : null;
    }
    async function exchangeCode(code) {
        const res = await client.auth.exchangeCodeForSession(String(code || ''));
        if (res.error) throw new Error(authMessage(res.error.message, 'لينك تغيير كلمة السر مش صالح', res.error.code || res.error.status));
        me = res.data && res.data.session ? res.data.session.user : null;
        return res.data ? res.data.session : null;
    }
    async function setNewPassword(password) {
        const res = await client.auth.updateUser({ password: String(password || '') });
        if (res.error) throw new Error(authMessage(res.error.message, 'مش قادر أغيّر كلمة السر', res.error.code || res.error.status));
        me = res.data && res.data.user ? res.data.user : me;
        return me;
    }

    /* ---------- reads ---------- */
    async function fetchAllRows(table, orderCols) {
        const pageSize = 1000;
        const out = [];
        for (let from = 0; ; from += pageSize) {
            let q = client.from(table).select('*');
            (orderCols || []).forEach(c => { q = q.order(c, { ascending: true }); });
            const res = await q.range(from, from + pageSize - 1);
            if (res.error) return { data: out, error: res.error };
            const rows = res.data || [];
            out.push.apply(out, rows);
            if (rows.length < pageSize) return { data: out, error: null };
        }
    }
    async function loadSnapshot() {
        const [subjects, items, quizzes, questions, choices, progress, attempts, profiles] = await Promise.all([
            client.from('subjects').select('*').order('created_at', { ascending: true }),
            fetchAllRows('items', ['position', 'created_at', 'id']),
            client.from('quizzes').select('*'),
            fetchAllRows('questions', ['position', 'id']),
            fetchAllRows('choices', ['position', 'id']),
            client.from('progress').select('*'),
            client.from('exam_attempts').select('*').order('created_at', { ascending: false }).limit(200),
            client.from('profiles').select('*'),
        ]);
        [subjects, items, quizzes, questions, choices, progress, attempts, profiles].forEach(r => unwrap(r));

        const qsByQuiz = new Map();
        (questions.data || []).forEach(q => {
            if (!qsByQuiz.has(q.quiz_id)) qsByQuiz.set(q.quiz_id, []);
            qsByQuiz.get(q.quiz_id).push(q);
        });
        const chByQ = new Map();
        (choices.data || []).forEach(c => {
            if (!chByQ.has(c.question_id)) chByQ.set(c.question_id, []);
            chByQ.get(c.question_id).push(c);
        });

        const exams = (quizzes.data || []).map(qz => ({
            id: qz.id,
            title: qz.title || 'امتحان',
            itemId: qz.item_id || null,
            questions: (qsByQuiz.get(qz.id) || []).map(q => {
                const opts = (chByQ.get(q.id) || []).map(c => c.text);
                const type = q.type === 'tf' ? 'tf' : 'mcq';
                let answer = q.answer;
                if (type === 'tf') answer = String(q.answer) === 'true';
                else answer = Number(q.answer) || 0;
                return { id: q.id, type, level: q.level || null, text: q.text || '', explain: q.explain || '', answer, options: opts };
            }),
        }));

        const quizByItem = new Map();
        exams.forEach(ex => { if (ex.itemId) quizByItem.set(ex.itemId, ex.id); });

        const prog = new Map();
        (progress.data || []).forEach(p => prog.set(p.item_id, p));

        const doc = {
            v: 1,
            subjects: (subjects.data || []).map(s => ({
                id: s.id, name: s.name, icon: s.icon || 'book', color: s.color || '#0f766e',
                vis: s.visibility === 'private' ? 'private' : 'public',
                createdAt: Date.parse(s.created_at) || Date.now(),
            })),
            items: (items.data || []).map(it => {
                const p = prog.get(it.id) || {};
                return {
                    id: it.id, subjectId: it.subject_id, section: it.section, kind: it.kind,
                    vis: it.visibility === 'private' ? 'private' : 'public',
                    title: it.title || '',
                    text: it.body || undefined, url: it.url || undefined,
                    cloudPath: it.file_path || undefined,
                    name: it.file_name || undefined, size: it.file_size || undefined,
                    mime: it.mime || undefined, fileKind: it.file_kind || undefined,
                    examId: quizByItem.get(it.id) || undefined,
                    done: !!p.completed, doneAt: p.updated_at ? Date.parse(p.updated_at) : null,
                    watched: !!p.watched, posSeconds: Number(p.position_seconds) || 0,
                    createdAt: Date.parse(it.created_at) || Date.now(),
                };
            }),
            exams,
            attempts: (attempts.data || []).map(a => ({
                id: a.id, itemId: a.item_id, score: a.score, total: a.total,
                percent: a.percent, at: Date.parse(a.created_at) || Date.now(),
            })),
            profiles: (profiles.data || []).map(p => ({
                id: p.id, name: p.display_name || '', role: p.role || 'viewer',
                status: p.status || 'active',
                joinedAt: Date.parse(p.created_at) || 0,
                lastSeen: p.last_seen ? (Date.parse(p.last_seen) || 0) : 0,
            })),
        };
        return doc;
    }

    /* ---------- writes ---------- */
    /* privacy columns are optional: they exist only after the SQL migration */
    let hasVisibility = null;
    async function detectVisibility() {
        if (hasVisibility !== null) return hasVisibility;
        try {
            const res = await client.from('items').select('visibility').limit(1);
            hasVisibility = !(res && res.error);
        } catch (e) { hasVisibility = false; }
        return hasVisibility;
    }
    async function upsertSubject(s) {
        const row = {
            id: s.id, name: s.name, icon: s.icon || 'book', color: s.color || '#0f766e',
            created_at: iso(s.createdAt),
        };
        if (await detectVisibility()) row.visibility = s.vis === 'private' ? 'private' : 'public';
        unwrap(await client.from('subjects').upsert(row), 'subject');
    }
    async function deleteSubject(id) {
        unwrap(await client.from('subjects').delete().eq('id', id), 'delete subject');
    }
    async function upsertItem(it, exam) {
        const row = {
            id: it.id, subject_id: it.subjectId, section: it.section, kind: it.kind,
            title: it.title || '', body: it.text || null,
            url: it.kind === 'link' ? (it.url || '') : null,
            file_path: it.cloudPath || null, file_name: it.name || null,
            file_size: it.size || null, mime: it.mime || null, file_kind: it.fileKind || null,
            created_at: iso(it.createdAt),
        };
        if (await detectVisibility()) row.visibility = it.vis === 'private' ? 'private' : 'public';
        unwrap(await client.from('items').upsert(row), 'item');
        if (exam && exam.questions) {
            unwrap(await client.from('quizzes').upsert({ id: exam.id, item_id: it.id, title: exam.title || it.title || 'امتحان' }), 'quiz');
            const qRows = [], cRows = [];
            exam.questions.forEach((q, qi) => {
                qRows.push({
                    id: q.id, quiz_id: exam.id, position: qi, type: q.type || 'mcq',
                    text: q.text || '', answer: q.type === 'tf' ? String(!!q.answer) : String(Number(q.answer) || 0),
                    explain: q.explain || '', level: q.level || null,
                });
                (q.options || []).forEach((o, oi) => cRows.push({ id: q.id + '-' + oi, question_id: q.id, position: oi, text: String(o) }));
            });
            if (qRows.length) unwrap(await client.from('questions').upsert(qRows), 'questions');
            if (cRows.length) unwrap(await client.from('choices').upsert(cRows), 'choices');
            const qIds = qRows.map(q => q.id);
            unwrap(await client.from('questions').delete().eq('quiz_id', exam.id).not('id', 'in', '(' + qIds.join(',') + ')'), 'prune questions');
        }
    }
    async function deleteItem(it) {
        unwrap(await client.from('items').delete().eq('id', it.id), 'delete item');
    }
    /* ---------- notices: content alerts + admin messages ---------- */
    async function loadNotices(limit) {
        const res = await client.from('notices')
            .select('id,kind,title,body,subject_id,item_id,created_at,created_by,user_id')
            .order('created_at', { ascending: false })
            .limit(limit || 200);
        if (res.error) return [];
        return (res.data || []).map(n => ({
            id: n.id, kind: n.kind || 'broadcast', title: n.title || '', body: n.body || '',
            subjectId: n.subject_id || null, itemId: n.item_id || null,
            at: Date.parse(n.created_at) || 0,
            createdBy: n.created_by || null,
            userId: n.user_id || null,
        }));
    }
    async function sendWelcome() {
        try { await client.rpc('send_welcome'); } catch (e) {}
        return true;
    }
    async function loadNoticeReads() {
        const res = await client.from('notice_reads').select('notice_id');
        if (res.error) return [];
        return (res.data || []).map(r => r.notice_id);
    }
    async function markNoticesRead(ids) {
        if (!me || !ids || !ids.length) return false;
        const rows = ids.map(id => ({ user_id: me.id, notice_id: id }));
        const res = await client.from('notice_reads').upsert(rows, { onConflict: 'user_id,notice_id' });
        return !res.error;
    }
    /* ---------- admin: users ---------- */
    async function loadUsers() {
        const res = await client.rpc('admin_user_list');
        if (res.error) return null;
        return (res.data || []).map(u => ({
            id: u.id, email: u.email || '', name: u.name || '', role: u.role || 'viewer',
            status: u.status || 'active',
            joinedAt: Date.parse(u.created_at) || 0,
            lastSeen: u.last_seen ? (Date.parse(u.last_seen) || 0) : 0,
        }));
    }
    async function touchMe() {
        try { await client.rpc('touch_me'); } catch (e) {}
        return true;
    }
    async function sendWarning(userId, text) {
        unwrap(await client.from('notices').insert({
            kind: 'broadcast', title: 'تحذير', body: String(text || ''), user_id: userId, created_by: me ? me.id : null,
        }), 'warning');
        return true;
    }
    async function setUserStatus(userId, status) {
        const next = status === 'removed' ? 'removed' : 'active';
        /* the change runs through a server function so only an admin can do it */
        const rpc = await client.rpc('admin_set_user_status', { target: userId, new_status: next });
        if (!rpc.error) return true;
        const row = { status: next, removed_at: next === 'removed' ? new Date().toISOString() : null };
        unwrap(await client.from('profiles').update(row).eq('id', userId), 'user status');
        return true;
    }
    async function logAction(kind, userId, body) {
        try {
            await client.from('admin_actions').insert({ kind, user_id: userId, body: String(body || ''), admin_id: me ? me.id : null });
        } catch (e) {}
        return true;
    }
    async function loadActions() {
        const res = await client.from('admin_actions').select('id,kind,user_id,body,created_at').order('created_at', { ascending: false }).limit(100);
        if (res.error) return [];
        return (res.data || []).map(a => ({ id: a.id, kind: a.kind, userId: a.user_id, body: a.body || '', at: Date.parse(a.created_at) || 0 }));
    }
    async function allProgress() {
        const res = await client.from('progress').select('item_id,user_id,completed,updated_at').limit(5000);
        if (res.error) return [];
        return (res.data || []).map(r => ({ itemId: r.item_id, userId: r.user_id, completed: !!r.completed, at: Date.parse(r.updated_at) || 0 }));
    }
    async function userProgress(userId) {
        const res = await client.from('progress').select('item_id,completed,updated_at').eq('user_id', userId);
        if (res.error) return [];
        return (res.data || []).map(r => ({ itemId: r.item_id, completed: !!r.completed, at: Date.parse(r.updated_at) || 0 }));
    }

    async function addNotice(n) {
        const row = {
            kind: n.kind === 'content' ? 'content' : 'broadcast',
            title: String(n.title || '').slice(0, 200),
            body: String(n.body || '').slice(0, 2000),
            subject_id: n.subjectId || null,
            item_id: n.itemId || null,
            created_by: me ? me.id : null,
        };
        unwrap(await client.from('notices').insert(row), 'notice');
        return true;
    }
    async function clearAllNotices() {
        unwrap(await client.from('notices').delete().gte('created_at', '1970-01-01'), 'clear notices');
        return true;
    }
    async function deleteNotice(id) {
        unwrap(await client.from('notices').delete().eq('id', id), 'notice');
        return true;
    }

    async function saveProgress(itemId, patch) {
        if (!me) return;
        const row = Object.assign({
            user_id: me.id, item_id: itemId, updated_at: new Date().toISOString(),
        }, patch || {});
        unwrap(await client.from('progress').upsert(row, { onConflict: 'user_id,item_id' }), 'progress');
    }
    async function saveAttempt(itemId, score, total, percent) {
        if (!me) return;
        unwrap(await client.from('exam_attempts').insert({
            user_id: me.id, item_id: itemId, score, total, percent,
        }), 'attempt');
    }

    /* files go to the public bucket so they open on every device */
    const BUCKET = 'er-files';
    function storageMessage(status, body) {
        const raw = String(body || '');
        if (/exceeded the maximum allowed size|payload too large/i.test(raw) || status === 413) return 'الملف أكبر من الحد المسموح على السيرفر';
        if (/quota|storage limit|insufficient/i.test(raw)) return 'مساحة التخزين على السيرفر خلصت';
        if (status === 403 || /row-level security|unauthorized|permission/i.test(raw)) return 'مش مسموح ترفع الملف ده — اتأكد إنك داخل بحساب';
        if (status === 401) return 'الجلسة انتهت — سجّل دخول تاني';
        if (status === 409) return 'الملف موجود بالفعل — جرّب تاني';
        if (status === 0) return 'مش قادر أوصل للسيرفر أثناء الرفع';
        try { const j = JSON.parse(raw); return j.message || j.error || ('فشل الرفع (' + status + ')'); } catch (e) { return 'فشل الرفع (' + status + ')'; }
    }
    /* XHR instead of storage.upload so the screen can show real progress */
    async function uploadWithProgress(itemId, blob, name, onProgress) {
        if (!me) throw new Error('محتاج تسجيل دخول عشان الملف يترفع');
        const res = await client.auth.getSession();
        const token = res && res.data && res.data.session ? res.data.session.access_token : null;
        if (!token) throw new Error('الجلسة انتهت — سجّل دخول تاني');
        const path = me.id + '/' + itemId + '-' + String(name || 'file').replace(/[^\w.\-]+/g, '_');
        await new Promise((resolve, reject) => {
            const xhr = new XMLHttpRequest();
            xhr.open('POST', url + '/storage/v1/object/' + BUCKET + '/' + path);
            xhr.setRequestHeader('apikey', key);
            xhr.setRequestHeader('Authorization', 'Bearer ' + token);
            xhr.setRequestHeader('x-upsert', 'true');
            xhr.setRequestHeader('Content-Type', blob.type || 'application/octet-stream');
            xhr.upload.onprogress = (ev) => {
                if (onProgress && ev.lengthComputable) onProgress(ev.loaded, ev.total);
            };
            xhr.onload = () => {
                if (xhr.status >= 200 && xhr.status < 300) resolve();
                else reject(new Error(storageMessage(xhr.status, xhr.responseText)));
            };
            xhr.onerror = () => reject(new Error(storageMessage(0, '')));
            xhr.ontimeout = () => reject(new Error('الرفع واخد وقت طويل — جرّب تاني'));
            xhr.send(blob);
        });
        const pub = client.storage.from(BUCKET).getPublicUrl(path);
        return { path, url: pub && pub.data ? pub.data.publicUrl : null };
    }
    function publicUrl(path) {
        if (!path) return null;
        const pub = client.storage.from(BUCKET).getPublicUrl(path);
        return pub && pub.data ? pub.data.publicUrl : null;
    }
    /* the stored session can outlive its access token (or the server can rotate
       the refresh token away). Try a real refresh before asking anyone to sign
       in again: only a refused refresh means the session is gone for good. */
    async function refreshSession() {
        try {
            const res = await client.auth.refreshSession();
            if (res && res.error) { lastAuthError = res.error; return { session: null, error: authError() }; }
            const s = res && res.data ? res.data.session : null;
            if (s && s.user) { me = s.user; lastAuthError = null; return { session: s, error: null }; }
            return { session: null, error: authError() };
        } catch (e) {
            lastAuthError = e;
            return { session: null, error: authError() };
        }
    }
    /* is the server itself reachable? a 401 answer still proves we are online */
    async function reachable() {
        try {
            await fetch(url + '/rest/v1/?select=1', { method: 'GET', headers: { apikey: key }, cache: 'no-store' });
            return true;
        } catch (e) { return false; }
    }
    async function signedUrl(path, seconds) {
        if (!path) return null;
        const once = async () => {
            try {
                const res = await client.storage.from(BUCKET).createSignedUrl(path, seconds || 604800);
                if (res && res.data && res.data.signedUrl) return res.data.signedUrl;
            } catch (e) { /* public bucket handles it */ }
            return null;
        };
        const hit = await once();
        if (hit) return hit;
        /* the session may just be stale: refresh once, then try the link again */
        const fresh = await refreshSession();
        if (fresh && fresh.session) return once();
        return null;
    }

    return {
        client, url, key,
        session, authError, signIn, signUp, signUpGuest, isGuestUser, signOut, resetPassword, adoptSession, exchangeCode, setNewPassword,
        detectVisibility,
        loadSnapshot,
        upsertSubject, deleteSubject, upsertItem, deleteItem,
        loadNotices, sendWelcome, loadNoticeReads, markNoticesRead, addNotice, deleteNotice, clearAllNotices,
    loadUsers, touchMe, sendWarning, setUserStatus, logAction, loadActions, userProgress, allProgress,
    saveProgress, saveAttempt, uploadWithProgress, publicUrl, signedUrl, refreshSession, reachable,
        get userId() { return me ? me.id : null; },
        get email() { return me ? me.email : null; },
    };
}
