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
});

// יצירת משתמש חדש
app.post('/api/register', (req, res) => {
    const { username, password } = req.body;
    if (!username || !password) {
        return res.status(400).json({ error: 'יש להזין שם משתמש וסיסמה' });
    }

    const query = `INSERT INTO users (username, password) VALUES (?, ?)`;
    db.run(query, [username.trim(), password], function (err) {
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

    const query = `SELECT id, username FROM users WHERE username = ? AND password = ?`;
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

// שליפת כל הפוסטים לפיד
app.get('/api/posts', (req, res) => {
    const query = `SELECT id, user_id, username, content, created_at FROM posts ORDER BY id DESC`;
    db.all(query, [], (err, rows) => {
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

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
});
