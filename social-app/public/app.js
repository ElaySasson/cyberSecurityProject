let currentUser = JSON.parse(sessionStorage.getItem('currentUser')) || null;

// ---------- עזרים ----------

function formatDate(value, withTime = true) {
    if (!value) return '';
    // SQLite שומר זמן ב-UTC בפורמט "YYYY-MM-DD HH:MM:SS"
    const date = new Date(value.replace(' ', 'T') + 'Z');
    const options = { day: 'numeric', month: 'short', year: 'numeric' };
    if (withTime) {
        options.hour = '2-digit';
        options.minute = '2-digit';
    }
    return date.toLocaleString('he-IL', options);
}

// ממלא אלמנט אווטאר: תמונה אם יש, אחרת האות הראשונה של השם על רקע צבעוני
function fillAvatar(el, name, color, image) {
    el.innerHTML = '';
    el.style.background = color || '#4f46e5';
    if (image) {
        const img = document.createElement('img');
        img.src = image;
        img.alt = '';
        el.appendChild(img);
    } else {
        el.textContent = (name || '?').charAt(0);
    }
}

function createAvatar(name, color, extraClass = '', image = null) {
    const avatar = document.createElement('div');
    avatar.className = `avatar ${extraClass}`.trim();
    fillAvatar(avatar, name, color, image);
    return avatar;
}

// הודעת "אתגר נפתר" עם הדגל
function showSolved(solved) {
    if (solved) {
        showToast(`🎉 פתרתם את האתגר "${solved.title}"! הדגל: ${solved.flag}`, 'success', 12000);
    }
}

// הודעה קופצת בתחתית המסך
function showToast(text, type = '', duration = 4000) {
    const toast = document.createElement('div');
    toast.className = `toast ${type}`.trim();
    toast.textContent = text;
    document.getElementById('toasts').appendChild(toast);
    setTimeout(() => toast.remove(), duration);
}

// מסתיר את כל המסכים ומציג רק את המבוקש
function showView(viewId) {
    ['feed-view', 'profile-view', 'challenges-view', 'messages-view'].forEach(id => {
        document.getElementById(id).classList.toggle('hidden', id !== viewId);
    });
    window.scrollTo(0, 0);
}

function setMessage(id, text, ok = false) {
    const msg = document.getElementById(id);
    msg.style.color = ok ? '#16a34a' : '#dc2626';
    msg.textContent = text;
}

// בניית פוסט אחד (משמש גם בפיד וגם באזור האישי)
function createPostElement(post, canDelete) {
    const item = document.createElement('div');
    item.className = 'post';

    const avatar = createAvatar(post.username, post.avatar_color, 'clickable');
    avatar.onclick = () => showProfile(post.user_id);

    const main = document.createElement('div');
    main.className = 'post-main';

    const meta = document.createElement('div');
    meta.className = 'post-meta';

    const name = document.createElement('strong');
    name.className = 'clickable';
    name.textContent = post.username;
    name.onclick = () => showProfile(post.user_id);

    const time = document.createElement('span');
    time.textContent = formatDate(post.created_at);

    const spacer = document.createElement('span');
    spacer.className = 'spacer';

    meta.append(name, time, spacer);

    if (canDelete) {
        const del = document.createElement('button');
        del.className = 'danger-link';
        del.textContent = 'מחק';
        del.onclick = () => deletePost(post.id);
        meta.appendChild(del);
    } else if (currentUser) {
        const report = document.createElement('button');
        report.className = 'report-link';
        report.textContent = 'דווח';
        report.onclick = () => reportPost(post.id);
        meta.appendChild(report);
    }

    const body = document.createElement('div');
    body.className = 'post-content';
    // שימוש ב-textContent שומר על רינדור טקסט רגיל כברירת מחדל
    body.textContent = post.content;

    main.append(meta, body);

    // תצוגה מקדימה לקישור שבפוסט
    if (post.link_url && (post.link_title || post.link_description)) {
        const preview = document.createElement('a');
        preview.className = 'link-preview';
        preview.href = post.link_url;
        preview.target = '_blank';
        preview.rel = 'noopener';
        let host = '';
        try { host = new URL(post.link_url).hostname; } catch (e) { }
        // ⚠️ חולשה מכוונת – API10: הכותרת והתיאור מגיעים מאתר חיצוני ומוכנסים כ-HTML
        preview.innerHTML = `
            <div class="lp-title">${post.link_title || ''}</div>
            <div class="lp-desc">${_.truncate(post.link_description || '', { length: 160 })}</div>
            <div class="lp-host">${host}</div>`;
        main.appendChild(preview);
    }
    item.append(avatar, main);
    return item;
}

function renderPostsList(container, posts, emptyText) {
    container.innerHTML = '';
    if (!posts.length) {
        const empty = document.createElement('div');
        empty.className = 'empty';
        empty.textContent = emptyText;
        container.appendChild(empty);
        return;
    }
    posts.forEach(post => {
        const canDelete = currentUser && post.user_id === currentUser.id;
        container.appendChild(createPostElement(post, canDelete));
    });
}

// ---------- מצב התחברות ----------

function renderAuthState() {
    const authBox = document.getElementById('auth-box');
    const appBox = document.getElementById('app-box');

    document.getElementById('reset-box').classList.add('hidden');

    if (currentUser) {
        authBox.classList.add('hidden');
        appBox.classList.remove('hidden');
        renderHeader();
        showFeed();
    } else {
        authBox.classList.remove('hidden');
        appBox.classList.add('hidden');
    }
}

function renderHeader() {
    const name = currentUser.display_name || currentUser.username;
    document.getElementById('active-username').textContent = name;
    document.getElementById('active-bio').textContent = currentUser.bio || '';

    fillAvatar(document.getElementById('header-avatar'), name,
        currentUser.avatar_color, currentUser.avatar_image);

    // כלים של מנהלי האתר – מוסתרים ממשתמשים רגילים
    const isAdmin = currentUser.role === 'admin';
    document.getElementById('admin-tools').classList.toggle('hidden', !isAdmin);
}

async function register() {
    const username = document.getElementById('username-input').value;
    const password = document.getElementById('password-input').value;
    setMessage('auth-message', '');

    const res = await fetch('/api/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password })
    });
    const data = await res.json();

    if (!res.ok) {
        setMessage('auth-message', data.error || 'שגיאה ברישום');
        return;
    }
    setMessage('auth-message', `המשתמש "${data.username}" נוצר. אפשר להתחבר.`, true);
}

async function login() {
    const username = document.getElementById('username-input').value;
    const password = document.getElementById('password-input').value;
    setMessage('auth-message', '');

    const res = await fetch('/api/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password })
    });
    const data = await res.json();

    if (!res.ok) {
        setMessage('auth-message', data.error || 'שגיאה בהתחברות');
        return;
    }

    currentUser = data.user;
    if (data.token) {
        sessionStorage.setItem('authToken', data.token);
    }
    sessionStorage.setItem('currentUser', JSON.stringify(currentUser));
    document.getElementById('password-input').value = '';
    renderAuthState();
}

function logout() {
    currentUser = null;
    sessionStorage.removeItem('currentUser');
    sessionStorage.removeItem('authToken');
    renderAuthState();
}

// ---------- ניווט בין הפיד לאזור האישי ----------

function showFeed() {
    if (!currentUser) return;
    showView('feed-view');
    loadPosts();
    loadAnnouncement();
}

async function showProfile(userId) {
    const res = await fetch(`/api/users/${userId}`);
    const data = await res.json();
    if (!res.ok) {
        alert(data.error || 'שגיאה בטעינת הפרופיל');
        return;
    }

    const { user, posts } = data;
    const isMe = currentUser && user.id === currentUser.id;
    const name = user.display_name || user.username;
    const color = user.avatar_color || '#4f46e5';

    // כרטיס הפרופיל
    document.getElementById('profile-cover').style.background =
        `linear-gradient(135deg, ${color}, ${color}88)`;
    fillAvatar(document.getElementById('profile-avatar'), name, color, user.avatar_image);
    document.getElementById('profile-name').textContent = name;
    document.getElementById('profile-username').textContent = '@' + user.username;
    // ⚠️ חולשה מכוונת – A05 Stored XSS: התיאור מוצג כ-HTML ולא כטקסט
    document.getElementById('profile-bio').innerHTML = user.bio || '';
    document.getElementById('profile-posts-count').textContent = posts.length;
    document.getElementById('profile-joined').textContent = formatDate(user.created_at, false);

    // עריכה ושינוי סיסמה – רק בפרופיל שלי
    const ownSection = document.getElementById('own-profile-section');
    if (isMe) {
        ownSection.classList.remove('hidden');
        document.getElementById('display-name-input').value = name;
        document.getElementById('bio-input').value = user.bio || '';
        document.getElementById('color-input').value = color;
        document.getElementById('avatar-url-input').value = '';
        document.getElementById('avatar-preview').textContent = '';

        let settings = {};
        try { settings = JSON.parse(user.settings || '{}'); } catch (e) { }
        document.getElementById('setting-notifications').checked = !!settings.notifications;
        document.getElementById('setting-private').checked = !!settings.privateProfile;

        document.getElementById('user-coins').textContent = user.coins || 0;
        document.getElementById('user-role-label').textContent = user.role || 'user';
        document.getElementById('user-mod-label').textContent = user.is_moderator ? 'כן' : 'לא';

        ['profile-message', 'password-message', 'avatar-message', 'settings-message', 'promo-message', 'backup-message', 'access-message', 'geo-message', 'vault-message', 'emergency-message', 'export-message']
            .forEach(id => setMessage(id, ''));
        resetAdvaCards();
    } else {
        ownSection.classList.add('hidden');
    }

    // פוסטים
    document.getElementById('profile-posts-title').textContent = isMe ? 'הפוסטים שלי' : `הפוסטים של ${name}`;
    renderPostsList(
        document.getElementById('profile-posts'),
        posts,
        isMe ? 'עוד לא פרסמת פוסטים.' : 'למשתמש הזה אין עדיין פוסטים.'
    );

    showView('profile-view');
}

function isProfileOpen() {
    return !document.getElementById('profile-view').classList.contains('hidden');
}

// ---------- פרופיל ----------

async function saveProfile() {
    setMessage('profile-message', '');

    const res = await fetch(`/api/users/${currentUser.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            display_name: document.getElementById('display-name-input').value,
            bio: document.getElementById('bio-input').value,
            avatar_color: document.getElementById('color-input').value
        })
    });
    const data = await res.json();

    if (!res.ok) {
        setMessage('profile-message', data.error || 'שגיאה בשמירת הפרופיל');
        return;
    }

    currentUser = data.user;
    sessionStorage.setItem('currentUser', JSON.stringify(currentUser));
    renderHeader();
    await showProfile(currentUser.id);
    setMessage('profile-message', 'הפרופיל נשמר ✓', true);

    // השרת זיהה פתרון של אתגר
    showSolved(data.solved);
}

// מעדכן את המשתמש המחובר אחרי שינוי בשרת
async function refreshCurrentUser(user) {
    currentUser = user;
    sessionStorage.setItem('currentUser', JSON.stringify(currentUser));
    renderHeader();
    await showProfile(currentUser.id);
}

// ---------- תמונת פרופיל מקישור ----------

async function setAvatarFromUrl(urlOverride) {
    const url = urlOverride !== undefined ? urlOverride : document.getElementById('avatar-url-input').value;
    const preview = document.getElementById('avatar-preview');
    setMessage('avatar-message', 'טוען...', true);
    preview.textContent = '';

    const res = await fetch(`/api/users/${currentUser.id}/avatar-url`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url })
    });
    const data = await res.json();

    if (!res.ok) {
        setMessage('avatar-message', data.error || 'שגיאה בעדכון התמונה');
        if (data.preview) preview.textContent = data.preview;
        return;
    }

    await refreshCurrentUser(data.user);
    setMessage('avatar-message', url ? 'התמונה עודכנה ✓' : 'התמונה הוסרה ✓', true);
}

function removeAvatar() {
    setAvatarFromUrl('');
}

// ---------- הגדרות ----------

async function saveSettings() {
    const res = await fetch(`/api/users/${currentUser.id}/settings`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            settings: {
                notifications: document.getElementById('setting-notifications').checked,
                privateProfile: document.getElementById('setting-private').checked
            }
        })
    });
    const data = await res.json();

    if (!res.ok) {
        setMessage('settings-message', data.error || 'שגיאה בשמירת ההגדרות');
        return;
    }
    await refreshCurrentUser(data.user);
    setMessage('settings-message', 'ההגדרות נשמרו ✓', true);
}

async function openBetaFeatures() {
    const res = await fetch('/api/beta-features');
    const data = await res.json();

    if (!res.ok) {
        setMessage('settings-message', data.error || 'אין גישה');
        return;
    }
    setMessage('settings-message', data.message, true);
    showSolved(data.solved);
}

// ---------- אתגרי ששון (API6, A08, A07/API2, API3) ----------

async function redeemPromo() {
    const code = document.getElementById('promo-code-input').value;
    setMessage('promo-message', '');

    const res = await fetch('/api/redeem-promo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user_id: currentUser.id, promo_code: code })
    });
    const data = await res.json();

    if (!res.ok) {
        setMessage('promo-message', data.error || 'שגיאה במימוש הקוד');
        return;
    }
    await refreshCurrentUser(data.user);
    setMessage('promo-message', `הקוד מומש! יתרה: ${data.user.coins} מטבעות ✓`, true);
}

async function upgradeVip() {
    setMessage('promo-message', '');
    const res = await fetch('/api/upgrade-vip', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user_id: currentUser.id })
    });
    const data = await res.json();

    if (!res.ok) {
        setMessage('promo-message', data.error || 'אין מספיק מטבעות');
        return;
    }
    setMessage('promo-message', data.message, true);
    showSolved(data.solved);
}

function exportBackup() {
    let settings = {};
    try { settings = JSON.parse(currentUser.settings || '{}'); } catch (e) { }
    const backupObj = {
        username: currentUser.username,
        clearance: currentUser.clearance || 'standard',
        integrity_verified: false,
        settings,
        signature: 'unsigned-dev-checksum-0000'
    };
    document.getElementById('backup-json-input').value = JSON.stringify(backupObj, null, 2);
    setMessage('backup-message', 'הגיבוי יוצא לתיבת הטקסט ✓', true);
}

async function importBackup() {
    setMessage('backup-message', '');
    let backup;
    try {
        backup = JSON.parse(document.getElementById('backup-json-input').value);
    } catch (e) {
        setMessage('backup-message', 'פורמט JSON לא תקין');
        return;
    }

    const res = await fetch(`/api/users/${currentUser.id}/import-backup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ backup })
    });
    const data = await res.json();

    if (!res.ok) {
        setMessage('backup-message', data.error || 'שגיאה בייבוא הגיבוי');
        return;
    }
    await refreshCurrentUser(data.user);
    setMessage('backup-message', 'הגיבוי יובא בהצלחה ✓', true);
    showSolved(data.solved);
}

async function checkAdminPanel() {
    setMessage('access-message', '');
    const token = sessionStorage.getItem('authToken') || '';
    const res = await fetch('/api/admin/panel', {
        headers: { 'Authorization': `Bearer ${token}` }
    });
    const data = await res.json();

    if (!res.ok) {
        setMessage('access-message', data.error || 'אין גישה');
        return;
    }
    setMessage('access-message', data.message, true);
    showSolved(data.solved);
}

async function checkModFlag() {
    setMessage('access-message', '');
    const res = await fetch(`/api/mod/flag?user_id=${currentUser.id}`);
    const data = await res.json();

    if (!res.ok) {
        setMessage('access-message', data.error || 'אין גישה');
        return;
    }
    setMessage('access-message', data.message, true);
    showSolved(data.solved);
}

// ---------- אתגרי איתמר (A01, A10, API1, API4, API5) ----------

function authHeaders() {
    return {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${sessionStorage.getItem('authToken') || ''}`
    };
}

// שומר על סדר תקין כששם באנגלית מופיע בתוך שורה בעברית
const isolate = text => `\u2068${text}\u2069`;

// הודעות פרטיות
async function showMessages() {
    showView('messages-view');
    setMessage('message-status', '');
    document.getElementById('message-open').classList.add('hidden');
    await loadMessages();
}

async function loadMessages() {
    const list = document.getElementById('messages-list');
    const res = await fetch('/api/messages', { headers: authHeaders() });
    const messages = await res.json();
    list.innerHTML = '';

    if (!res.ok || !messages.length) {
        const empty = document.createElement('div');
        empty.className = 'empty';
        empty.textContent = res.ok ? 'עוד אין לכם הודעות.' : messages.error;
        list.appendChild(empty);
        return;
    }

    messages.forEach(msg => {
        const sentByMe = msg.sender_id === currentUser.id;
        const name = (sentByMe ? msg.recipient_name : msg.sender_name) || 'משתמש שנמחק';
        const color = sentByMe ? msg.recipient_color : msg.sender_color;

        const row = document.createElement('div');
        row.className = 'search-result';
        row.onclick = () => openMessage(msg.id);

        const info = document.createElement('div');
        info.className = 'post-main';
        const subject = document.createElement('strong');
        subject.textContent = msg.subject;
        const details = document.createElement('div');
        details.className = 'user-bio';
        details.textContent = `${sentByMe ? 'אל' : 'מאת'} ${isolate(name)} · ${formatDate(msg.created_at)}`;
        info.append(subject, details);

        row.append(createAvatar(name, color), info);
        list.appendChild(row);
    });
}

async function searchMessages() {
    const q = document.getElementById('message-search').value;
    const box = document.getElementById('message-search-results');
    box.innerHTML = '';

    const res = await fetch(`/api/messages/search?q=${encodeURIComponent(q)}&user_id=${currentUser.id}`,
        { headers: authHeaders() });
    const data = await res.json();
    if (!res.ok) {
        showToast(data.error || 'שגיאה בחיפוש');
        return;
    }

    const rows = Array.isArray(data) ? data : (data.messages || []);
    if (!Array.isArray(data)) showSolved(data.solved);
    if (!rows.length) {
        box.innerHTML = '<div class="empty">לא נמצאו הודעות תואמות.</div>';
        return;
    }

    rows.forEach(msg => {
        const hit = document.createElement('div');
        hit.className = 'message-hit';
        const subject = document.createElement('strong');
        subject.textContent = msg.subject;
        const body = document.createElement('div');
        body.className = 'profile-bio';
        body.textContent = msg.body;
        hit.append(subject, body);
        box.appendChild(hit);
    });
}

async function openMessage(messageId) {
    const res = await fetch(`/api/messages/${messageId}`, { headers: authHeaders() });
    const msg = await res.json();
    if (!res.ok) {
        showToast(msg.error || 'שגיאה בטעינת ההודעה');
        return;
    }

    document.getElementById('message-open-subject').textContent = msg.subject;
    document.getElementById('message-open-meta').textContent =
        `מאת ${isolate(msg.sender_name)} אל ${isolate(msg.recipient_name)} · ${formatDate(msg.created_at)}`;
    document.getElementById('message-open-body').textContent = msg.body;
    const box = document.getElementById('message-open');
    box.classList.remove('hidden');
    box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

async function sendMessage() {
    const fields = ['message-to', 'message-subject', 'message-body'].map(id => document.getElementById(id));
    const [to, subject, body] = fields.map(f => f.value);
    setMessage('message-status', '');

    const res = await fetch('/api/messages', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ to, subject, body })
    });
    const data = await res.json();

    if (!res.ok) {
        setMessage('message-status', data.error || 'שגיאה בשליחת ההודעה');
        return;
    }
    fields.forEach(f => { f.value = ''; });
    setMessage('message-status', 'ההודעה נשלחה ✓', true);
    loadMessages();
}

// דיווח על פוסט
async function reportPost(postId) {
    const reason = prompt('מה הבעיה בפוסט הזה?');
    if (!reason) return;

    const res = await fetch(`/api/posts/${postId}/report`, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ reason })
    });
    const data = await res.json();
    showToast(res.ok ? 'תודה, הדיווח הועבר לצוות האתר' : data.error);
}

// קבוצה סגורה
async function joinGroup() {
    const pinned = document.getElementById('group-pinned');
    setMessage('group-message', '');
    pinned.textContent = '';

    const res = await fetch('/api/group/join', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ code: document.getElementById('group-code-input').value })
    });
    const data = await res.json();

    if (!res.ok) {
        setMessage('group-message', data.error || 'שגיאה בהצטרפות לקבוצה');
        return;
    }
    setMessage('group-message', data.message, true);
    pinned.textContent = data.pinned;
    showSolved(data.solved);
}

// אווטאר גאומטרי
async function createGeometricAvatar() {
    const size = document.getElementById('geo-size').value;
    setMessage('geo-message', 'מצייר...', true);

    const res = await fetch(`/api/avatar/geometric?size=${size}`, { headers: authHeaders() });
    if (!res.ok) {
        const data = await res.json();
        setMessage('geo-message', data.error || 'שגיאה ביצירת האווטאר');
        showSolved(data.solved);
        return;
    }

    const image = document.getElementById('geo-image');
    const link = document.getElementById('geo-download');
    if (image.src) URL.revokeObjectURL(image.src);
    image.src = link.href = URL.createObjectURL(await res.blob());
    link.download = `avatar-${size}.png`;
    document.getElementById('geo-result').classList.remove('hidden');
    setMessage('geo-message', 'האווטאר מוכן ✓', true);
}

// הודעת מערכת
async function loadAnnouncement() {
    const res = await fetch('/api/announcement');
    const data = await res.json();
    document.getElementById('announcement-text').textContent = data.content || '';
    document.getElementById('announcement').classList.toggle('hidden', !data.content);
}

// נקראת רק מכלי הניהול, שמוצגים למנהלים בלבד
async function publishAnnouncement() {
    const input = document.getElementById('announcement-input');
    setMessage('announcement-message', '');

    const res = await fetch('/api/admin/announcement', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ content: input.value })
    });
    const data = await res.json();

    if (!res.ok) {
        setMessage('announcement-message', data.error || 'שגיאה בפרסום ההודעה');
        return;
    }
    input.value = '';
    setMessage('announcement-message', 'הודעת המערכת עודכנה ✓', true);
    loadAnnouncement();
    showSolved(data.solved);
}

// ---------- אתגרי אדווה (A04, A09, API8, API9) ----------

// מנקה את הכרטיסים של אדווה וטוען את מספר החברים (נקראת בפתיחת הפרופיל שלי)
async function resetAdvaCards() {
    ['vault-info', 'security-log', 'export-preview']
        .forEach(id => { document.getElementById(id).textContent = ''; });

    const res = await fetch('/api/v2/stats');
    const data = await res.json();
    document.getElementById('members-count').textContent = res.ok ? data.members : '–';
}

async function showVault() {
    const res = await fetch('/api/vault', { headers: authHeaders() });
    const data = await res.json();
    if (!res.ok) {
        setMessage('vault-message', data.error || 'שגיאה בטעינת הכספת');
        return;
    }
    document.getElementById('vault-info').textContent = `password_hash: ${data.password_hash}`;
}

async function openVault() {
    setMessage('vault-message', '');
    const res = await fetch('/api/vault/open', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ password: document.getElementById('vault-password').value })
    });
    const data = await res.json();
    setMessage('vault-message', data.message || data.error, res.ok);
    showSolved(data.solved);
}

async function emergencyAccess() {
    setMessage('emergency-message', '');
    const res = await fetch('/api/emergency-access', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ pin: document.getElementById('emergency-pin').value })
    });
    const data = await res.json();
    setMessage('emergency-message', data.message || data.error, res.ok);
    showSolved(data.solved);
}

async function showSecurityLog() {
    const res = await fetch('/api/security-log', { headers: authHeaders() });
    const data = await res.json();
    const box = document.getElementById('security-log');
    if (!res.ok) {
        box.textContent = data.error || 'שגיאה בטעינת היומן';
        return;
    }
    box.textContent = data.length
        ? data.map(e => `${e.time}  ${e.event}`).join('\n')
        : 'No security events.';
}

async function exportFeed() {
    setMessage('export-message', '');
    const res = await fetch('/api/feed/export?format=txt', { headers: authHeaders() });
    const text = await res.text();
    if (!res.ok) {
        setMessage('export-message', 'שגיאה בייצוא הפיד');
        return;
    }
    document.getElementById('export-preview').textContent = text || 'הפיד ריק.';
}

// ---------- איפוס סיסמה ----------

function toggleReset(show) {
    document.getElementById('auth-box').classList.toggle('hidden', show);
    document.getElementById('reset-box').classList.toggle('hidden', !show);
    ['reset-request-message', 'reset-message'].forEach(id => setMessage(id, ''));
}

async function requestResetCode() {
    const res = await fetch('/api/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: document.getElementById('reset-username').value })
    });
    const data = await res.json();
    setMessage('reset-request-message', data.message || data.error, res.ok);
}

async function resetPassword() {
    const res = await fetch('/api/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            username: document.getElementById('reset-username').value,
            code: document.getElementById('reset-code').value,
            new_password: document.getElementById('reset-new-password').value
        })
    });
    const data = await res.json();

    if (!res.ok) {
        setMessage('reset-message', data.error || 'שגיאה באיפוס הסיסמה');
        return;
    }
    setMessage('reset-message', data.message, true);
    showSolved(data.solved);
}

// ---------- חיפוש משתמשים ----------

async function searchUsers() {
    const q = document.getElementById('search-input').value;
    const results = document.getElementById('search-results');
    setMessage('search-message', '');
    results.innerHTML = '';

    const res = await fetch(`/api/search?q=${encodeURIComponent(q)}`);
    const data = await res.json();

    if (!res.ok) {
        setMessage('search-message', data.error || 'שגיאה בחיפוש');
        return;
    }
    if (!data.length) {
        setMessage('search-message', 'לא נמצאו משתמשים');
        return;
    }

    data.forEach(user => {
        const name = String(user.display_name || user.username);
        const row = document.createElement('div');
        row.className = 'search-result';
        row.onclick = () => showProfile(user.id);

        const info = document.createElement('div');
        const strong = document.createElement('strong');
        strong.textContent = name;
        const handle = document.createElement('div');
        handle.className = 'handle';
        handle.textContent = '@' + user.username;
        info.append(strong, handle);

        row.append(createAvatar(name, '#6b7280'), info);
        results.appendChild(row);
    });
}

// ---------- אתגרים ----------

async function showChallenges() {
    showView('challenges-view');
    setMessage('flag-message', '');
    await loadChallenges();
}

async function loadChallenges() {
    const res = await fetch(`/api/challenges?user_id=${currentUser.id}`);
    const challenges = await res.json();
    const list = document.getElementById('challenges-list');
    list.innerHTML = '';

    document.getElementById('solved-count').textContent = challenges.filter(c => c.solved).length;
    document.getElementById('total-count').textContent = challenges.length;

    challenges.forEach(ch => {
        const box = document.createElement('div');
        box.className = 'challenge' + (ch.solved ? ' solved' : '');

        const head = document.createElement('div');
        head.className = 'challenge-head';
        const title = document.createElement('div');
        title.className = 'challenge-title';
        title.textContent = (ch.solved ? '✅ ' : '🔒 ') + ch.title;
        head.appendChild(title);

        const badges = document.createElement('div');
        badges.className = 'badges';
        [[ch.category, ''], [ch.difficulty, ''], [ch.owner, 'owner']].forEach(([text, cls]) => {
            const b = document.createElement('span');
            b.className = `badge ${cls}`.trim();
            b.textContent = text;
            badges.appendChild(b);
        });
        if (ch.solved) {
            const b = document.createElement('span');
            b.className = 'badge solved';
            b.textContent = 'נפתר';
            badges.appendChild(b);
        }

        const desc = document.createElement('p');
        desc.className = 'challenge-desc';
        desc.textContent = ch.description;

        // רמזים – נחשפים אחד אחד
        const hintsList = document.createElement('ol');
        hintsList.className = 'hints';
        let shown = 0;
        const hintBtn = document.createElement('button');
        hintBtn.className = 'muted small';
        hintBtn.textContent = `💡 רמז (${ch.hints.length} זמינים)`;
        hintBtn.onclick = () => {
            const li = document.createElement('li');
            li.textContent = ch.hints[shown];
            hintsList.appendChild(li);
            shown++;
            if (shown >= ch.hints.length) {
                hintBtn.disabled = true;
                hintBtn.textContent = 'אין עוד רמזים';
            } else {
                hintBtn.textContent = `💡 רמז נוסף (${ch.hints.length - shown} נותרו)`;
            }
        };

        const actions = document.createElement('div');
        actions.className = 'actions';
        actions.appendChild(hintBtn);

        box.append(head, badges, desc, hintsList, actions);
        list.appendChild(box);
    });
}

async function submitFlag() {
    const input = document.getElementById('flag-input');
    setMessage('flag-message', '');

    const res = await fetch('/api/challenges/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ flag: input.value, user_id: currentUser.id })
    });
    const data = await res.json();

    if (!res.ok) {
        setMessage('flag-message', data.error || 'שגיאה בהגשת הדגל');
        return;
    }

    input.value = '';
    setMessage('flag-message', `🎉 נכון! פתרתם את "${data.challenge.title}"`, true);
    loadChallenges();
}

async function changePassword() {
    const current = document.getElementById('current-password');
    const next = document.getElementById('new-password');
    const confirm = document.getElementById('confirm-password');
    setMessage('password-message', '');

    if (next.value !== confirm.value) {
        setMessage('password-message', 'הסיסמאות החדשות לא תואמות');
        return;
    }

    const res = await fetch(`/api/users/${currentUser.id}/password`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ current_password: current.value, new_password: next.value })
    });
    const data = await res.json();

    if (!res.ok) {
        setMessage('password-message', data.error || 'שגיאה בשינוי הסיסמה');
        return;
    }

    current.value = '';
    next.value = '';
    confirm.value = '';
    setMessage('password-message', 'הסיסמה עודכנה ✓', true);
}

// ---------- פוסטים ----------

async function loadPosts() {
    const res = await fetch('/api/posts');
    const posts = await res.json();
    renderPostsList(document.getElementById('posts-list'), posts, 'אין עדיין פוסטים. היו הראשונים לכתוב!');
}

async function createPost() {
    const input = document.getElementById('post-input');
    setMessage('post-message', '');

    if (!currentUser) return;

    const res = await fetch('/api/posts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            user_id: currentUser.id,
            username: currentUser.username,
            content: input.value
        })
    });
    const data = await res.json();

    if (!res.ok) {
        setMessage('post-message', data.error || 'שגיאה בפרסום הפוסט');
        return;
    }

    input.value = '';
    loadPosts();
    showSolved(data.solved);
}

async function deletePost(postId) {
    if (!confirm('למחוק את הפוסט?')) return;

    const res = await fetch(`/api/posts/${postId}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user_id: currentUser.id })
    });
    const data = await res.json();

    if (!res.ok) {
        alert(data.error || 'שגיאה במחיקת הפוסט');
        return;
    }

    if (isProfileOpen()) {
        showProfile(currentUser.id);
    } else {
        loadPosts();
    }
}

renderAuthState();