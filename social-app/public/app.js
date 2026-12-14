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

function createAvatar(name, color, extraClass = '') {
    const avatar = document.createElement('div');
    avatar.className = `avatar ${extraClass}`.trim();
    avatar.style.background = color || '#4f46e5';
    avatar.textContent = (name || '?').charAt(0);
    return avatar;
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
    }

    const body = document.createElement('div');
    body.className = 'post-content';
    // שימוש ב-textContent שומר על רינדור טקסט רגיל כברירת מחדל
    body.textContent = post.content;

    main.append(meta, body);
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

    const headerAvatar = document.getElementById('header-avatar');
    headerAvatar.textContent = name.charAt(0);
    headerAvatar.style.background = currentUser.avatar_color || '#4f46e5';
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
    sessionStorage.setItem('currentUser', JSON.stringify(currentUser));
    document.getElementById('password-input').value = '';
    renderAuthState();
}

function logout() {
    currentUser = null;
    sessionStorage.removeItem('currentUser');
    renderAuthState();
}

// ---------- ניווט בין הפיד לאזור האישי ----------

function showFeed() {
    if (!currentUser) return;
    document.getElementById('profile-view').classList.add('hidden');
    document.getElementById('feed-view').classList.remove('hidden');
    loadPosts();
    window.scrollTo(0, 0);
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
    const avatar = document.getElementById('profile-avatar');
    avatar.textContent = name.charAt(0);
    avatar.style.background = color;
    document.getElementById('profile-name').textContent = name;
    document.getElementById('profile-username').textContent = '@' + user.username;
    document.getElementById('profile-bio').textContent = user.bio || '';
    document.getElementById('profile-posts-count').textContent = posts.length;
    document.getElementById('profile-joined').textContent = formatDate(user.created_at, false);

    // עריכה ושינוי סיסמה – רק בפרופיל שלי
    const ownSection = document.getElementById('own-profile-section');
    if (isMe) {
        ownSection.classList.remove('hidden');
        document.getElementById('display-name-input').value = name;
        document.getElementById('bio-input').value = user.bio || '';
        document.getElementById('color-input').value = color;
        setMessage('profile-message', '');
        setMessage('password-message', '');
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

    document.getElementById('feed-view').classList.add('hidden');
    document.getElementById('profile-view').classList.remove('hidden');
    window.scrollTo(0, 0);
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