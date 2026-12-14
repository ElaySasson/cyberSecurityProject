const express = require('express');
const sqlite3 = require('sqlite3').verbose();
const path = require('path');

const app = express();
const db = new sqlite3.Database('./social.db');

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

db.serialize(() => {
    db.run(`CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT UNIQUE NOT NULL,
        password TEXT NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);

    db.run(`CREATE TABLE IF NOT EXISTS posts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        username TEXT NOT NULL,
        content TEXT NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id)
    )`);

    // הוספת עמודות הפרופיל אם הן עוד לא קיימות (שומר על הנתונים הקיימים)
    db.all(`PRAGMA table_info(users)`, (err, cols) => {
        if (err) return console.error(err);
        const names = cols.map(c => c.name);
        if (!names.includes('display_name')) db.run(`ALTER TABLE users ADD COLUMN display_name TEXT`);
        if (!names.includes('bio')) db.run(`ALTER TABLE users ADD COLUMN bio TEXT DEFAULT ''`);
        if (!names.includes('avatar_color')) db.run(`ALTER TABLE users ADD COLUMN avatar_color TEXT DEFAULT '#4f46e5'`);
    });
});

const USER_FIELDS = 'id, username, display_name, bio, avatar_color, created_at';

// שאילתת פוסטים עם שם התצוגה והצבע העדכניים של הכותב
const POSTS_QUERY = `SELECT p.id, p.user_id, p.content, p.created_at,
                            COALESCE(NULLIF(u.display_name, ''), p.username) AS username,
                            COALESCE(u.avatar_color, '#4f46e5') AS avatar_color
                     FROM posts p
                     LEFT JOIN users u ON u.id = p.user_id`;

// יצירת משתמש חדש
app.post('/api/register', (req, res) => {
    const { username, password } = req.body;
    if (!username || !password) {
        return res.status(400).json({ error: 'יש להזין שם משתמש וסיסמה' });
    }

    const query = `INSERT INTO users (username, password, display_name) VALUES (?, ?, ?)`;
    db.run(query, [username.trim(), password, username.trim()], function (err) {
        if (err) {
            if (err.message.includes('UNIQUE')) {
                return res.status(409).json({ error: 'שם המשתמש כבר קיים' });
            }
            return res.status(500).json({ error: 'שגיאה ביצירת משתמש' });
        }
        res.status(201).json({ id: this.lastID, username: username.trim() });
    });
});

// התחברות משתמש
app.post('/api/login', (req, res) => {
    const { username, password } = req.body;
    if (!username || !password) {
        return res.status(400).json({ error: 'יש להזין שם משתמש וסיסמה' });
    }

    const query = `SELECT ${USER_FIELDS} FROM users WHERE username = ? AND password = ?`;
    db.get(query, [username.trim(), password], (err, user) => {
        if (err) {
            return res.status(500).json({ error: 'שגיאה בהתחברות' });
        }
        if (!user) {
            return res.status(401).json({ error: 'שם משתמש או סיסמה שגויים' });
        }
        res.json({ user });
    });
});

// פרופיל של משתמש + כל הפוסטים שלו
app.get('/api/users/:id', (req, res) => {
    db.get(`SELECT ${USER_FIELDS} FROM users WHERE id = ?`, [req.params.id], (err, user) => {
        if (err) return res.status(500).json({ error: 'שגיאה בטעינת הפרופיל' });
        if (!user) return res.status(404).json({ error: 'המשתמש לא נמצא' });

        db.all(`${POSTS_QUERY} WHERE p.user_id = ? ORDER BY p.id DESC`, [req.params.id], (err, posts) => {
            if (err) return res.status(500).json({ error: 'שגיאה בטעינת הפוסטים' });
            res.json({ user, posts });
        });
    });
});

// עדכון פרופיל
app.put('/api/users/:id', (req, res) => {
    const { display_name = '', bio = '', avatar_color = '#4f46e5' } = req.body;
    if (!display_name.trim() || display_name.length > 40) {
        return res.status(400).json({ error: 'שם תצוגה חייב להיות 1–40 תווים' });
    }
    if (bio.length > 160) {
        return res.status(400).json({ error: 'התיאור יכול להכיל עד 160 תווים' });
    }
    if (!/^#[0-9a-fA-F]{6}$/.test(avatar_color)) {
        return res.status(400).json({ error: 'צבע לא חוקי' });
    }

    const query = `UPDATE users SET display_name = ?, bio = ?, avatar_color = ? WHERE id = ?`;
    db.run(query, [display_name.trim(), bio.trim(), avatar_color, req.params.id], function (err) {
        if (err) {
            return res.status(500).json({ error: 'שגיאה בעדכון הפרופיל' });
        }
        if (this.changes === 0) {
            return res.status(404).json({ error: 'המשתמש לא נמצא' });
        }
        db.get(`SELECT ${USER_FIELDS} FROM users WHERE id = ?`, [req.params.id], (err, user) => {
            if (err) return res.status(500).json({ error: 'שגיאה בטעינת הפרופיל' });
            res.json({ user });
        });
    });
});

// שינוי סיסמה
app.put('/api/users/:id/password', (req, res) => {
    const { current_password = '', new_password = '' } = req.body;
    if (new_password.length < 4) {
        return res.status(400).json({ error: 'הסיסמה החדשה צריכה להכיל לפחות 4 תווים' });
    }

    db.get(`SELECT password FROM users WHERE id = ?`, [req.params.id], (err, row) => {
        if (err) return res.status(500).json({ error: 'שגיאה בשינוי הסיסמה' });
        if (!row || row.password !== current_password) {
            return res.status(400).json({ error: 'הסיסמה הנוכחית שגויה' });
        }
        db.run(`UPDATE users SET password = ? WHERE id = ?`, [new_password, req.params.id], err => {
            if (err) return res.status(500).json({ error: 'שגיאה בשינוי הסיסמה' });
            res.json({ ok: true });
        });
    });
});

// שליפת כל הפוסטים לפיד
app.get('/api/posts', (req, res) => {
    db.all(`${POSTS_QUERY} ORDER BY p.id DESC`, [], (err, rows) => {
        if (err) {
            return res.status(500).json({ error: 'שגיאה בטעינת הפוסטים' });
        }
        res.json(rows);
    });
});

// יצירת פוסט חדש
app.post('/api/posts', (req, res) => {
    const { user_id, username, content } = req.body;
    if (!user_id || !username || !content || !content.trim()) {
        return res.status(400).json({ error: 'חסרים פרטים ליצירת פוסט' });
    }

    const query = `INSERT INTO posts (user_id, username, content) VALUES (?, ?, ?)`;
    db.run(query, [user_id, username, content.trim()], function (err) {
        if (err) {
            return res.status(500).json({ error: 'שגיאה בשמירת הפוסט' });
        }
        res.status(201).json({
            id: this.lastID,
            user_id,
            username,
            content: content.trim()
        });
    });
});

// מחיקת פוסט (רק של הכותב עצמו)
app.delete('/api/posts/:id', (req, res) => {
    const { user_id } = req.body;
    db.run(`DELETE FROM posts WHERE id = ? AND user_id = ?`, [req.params.id, user_id], function (err) {
        if (err) return res.status(500).json({ error: 'שגיאה במחיקת הפוסט' });
        if (this.changes === 0) return res.status(404).json({ error: 'הפוסט לא נמצא' });
        res.json({ ok: true });
    });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
});