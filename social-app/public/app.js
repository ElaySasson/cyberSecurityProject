let currentUser = JSON.parse(sessionStorage.getItem('currentUser')) || null;

function renderAuthState() {
    const authBox = document.getElementById('auth-box');
    const appBox = document.getElementById('app-box');

    if (currentUser) {
        authBox.classList.add('hidden');
        appBox.classList.remove('hidden');
        document.getElementById('active-username').textContent = currentUser.username;
        loadPosts();
    } else {
        authBox.classList.remove('hidden');
        appBox.classList.add('hidden');
    }
}

async function register() {
    const username = document.getElementById('username-input').value;
    const password = document.getElementById('password-input').value;
    const msg = document.getElementById('auth-message');
    msg.textContent = '';

    const res = await fetch('/api/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password })
    });
    const data = await res.json();

    if (!res.ok) {
        msg.textContent = data.error || 'שגיאה ברישום';
        return;
    }

    msg.style.color = '#16a34a';
    msg.textContent = `המשתמש "${data.username}" נוצר. אפשר להתחבר.`;
}

async function login() {
    const username = document.getElementById('username-input').value;
    const password = document.getElementById('password-input').value;
    const msg = document.getElementById('auth-message');
    msg.style.color = '#dc2626';
    msg.textContent = '';

    const res = await fetch('/api/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password })
    });
    const data = await res.json();

    if (!res.ok) {
        msg.textContent = data.error || 'שגיאה בהתחברות';
        return;
    }

    currentUser = data.user;
    sessionStorage.setItem('currentUser', JSON.stringify(currentUser));
    renderAuthState();
}

function logout() {
    currentUser = null;
    sessionStorage.removeItem('currentUser');
    renderAuthState();
}

async function loadPosts() {
    const res = await fetch('/api/posts');
    const posts = await res.json();
    const list = document.getElementById('posts-list');
    list.innerHTML = '';

    if (!posts.length) {
        list.textContent = 'אין עדיין פוסטים.';
        return;
    }

    posts.forEach(post => {
        const item = document.createElement('div');
        item.className = 'post';

        const meta = document.createElement('div');
        meta.className = 'post-meta';
        meta.textContent = `${post.username} • ${post.created_at}`;

        const body = document.createElement('div');
        body.className = 'post-content';
        // שימוש ב-textContent שומר על רינדור טקסט רגיל כברירת מחדל
        body.textContent = post.content;

        item.appendChild(meta);
        item.appendChild(body);
        list.appendChild(item);
    });
}

async function createPost() {
    const input = document.getElementById('post-input');
    const msg = document.getElementById('post-message');
    msg.textContent = '';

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
        msg.textContent = data.error || 'שגיאה בפרסום הפוסט';
        return;
    }

    input.value = '';
    loadPosts();
}

renderAuthState();
