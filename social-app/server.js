const express = require('express');
const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const crypto = require('crypto');
const zlib = require('zlib');
// ⚠️ חולשה מכוונת – A03: גרסה ישנה של lodash (4.17.4) עם חולשת Prototype Pollution ידועה
const _ = require('lodash');
const fs = require('fs');
const challenges = require('./challenges');

const app = express();
const db = new sqlite3.Database('./social.db');

app.use(express.json({ limit: '1mb' }));
app.use(express.static(path.join(__dirname, 'public')));
// lodash מוגשת גם לדפדפן – כך אפשר לזהות מבחוץ באיזו גרסה האתר משתמש
app.use('/vendor/lodash', express.static(path.join(__dirname, 'node_modules', 'lodash')));

const getChallenge = id => challenges.find(c => c.id === id);

// ⚠️ חולשה מכוונת – A07 / API2: מפתח חתימה חלש ל-JWT (נמצא במילון rockyou.txt)
const JWT_SECRET = 'secret123';

function signJwt(payload) {
    const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
    const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
    const signature = crypto
        .createHmac('sha256', JWT_SECRET)
        .update(`${header}.${body}`)
        .digest('base64url');
    return `${header}.${body}.${signature}`;
}

function verifyJwt(token) {
    if (!token || typeof token !== 'string') return null;
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const [headerB64, bodyB64, sigB64] = parts;
    const expectedSig = crypto
        .createHmac('sha256', JWT_SECRET)
        .update(`${headerB64}.${bodyB64}`)
        .digest('base64url');
    if (sigB64 !== expectedSig) return null;
    try {
        return JSON.parse(Buffer.from(bodyB64, 'base64url').toString('utf8'));
    } catch (e) {
        return null;
    }
}

// ================== מסד נתונים ==================

// מוסיף עמודות חסרות לטבלה קיימת, כדי לא לאבד נתונים כשמעדכנים את הקוד
function addMissingColumns(table, columns, done) {
    db.all(`PRAGMA table_info(${table})`, (err, cols) => {
        if (err) return done(err);
        const existing = cols.map(c => c.name);
        db.serialize(() => {
            Object.entries(columns).forEach(([name, type]) => {
                if (!existing.includes(name)) db.run(`ALTER TABLE ${table} ADD COLUMN ${name} ${type}`);
            });
            db.get('SELECT 1', done); // רץ רק אחרי שכל ה-ALTER הסתיימו
        });
    });
}

function seedData() {
    db.serialize(() => {
        // משתמש אדמין עם סיסמה אקראית (נוצר פעם אחת)
        db.run(`INSERT OR IGNORE INTO users (username, password, display_name, bio, avatar_color, role, is_moderator, internal_notes)
                VALUES ('admin', ?, 'מנהל האתר', 'ברוכים הבאים לרשת!', '#0f172a', 'admin', 1, 'Admin master account - confidential')`,
            [crypto.randomBytes(12).toString('hex')]);

        // הדגל של אתגר ה-SQLi
        db.get(`SELECT COUNT(*) AS count FROM secrets`, (err, row) => {
            if (!err && row.count === 0) {
                db.run(`INSERT INTO secrets (name, value) VALUES ('sqli_flag', ?)`,
                    [getChallenge('sqli-search').flag]);
            }
        });

        // הודעה פרטית בין אנשי הצוות – מטרת אתגר ה-BOLA (איתמר)
        db.run(`INSERT OR IGNORE INTO users (username, password, display_name, bio, avatar_color)
                VALUES ('support', ?, 'צוות התמיכה', 'כאן לכל שאלה', '#0891b2')`,
            [crypto.randomBytes(12).toString('hex')]);
        db.run(`INSERT INTO messages (sender_id, recipient_id, subject, body)
                SELECT s.id, a.id, 'פרטי גישה לגיבוי', ?
                FROM users s, users a
                WHERE s.username = 'support' AND a.username = 'admin'
                  AND NOT EXISTS (SELECT 1 FROM messages)`,
            [`היי, זה הקוד לשרת הגיבויים. נא לא להעביר הלאה:\n${getChallenge('bola-messages').flag}`]);
    });
}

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

    // טבלה "סודית" – מטרת אתגר ה-SQL Injection
    db.run(`CREATE TABLE IF NOT EXISTS secrets (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        value TEXT NOT NULL
    )`);

    // גרסה ישנה של טבלת האתגרים (בלי user_id) – מוחקים כדי ליצור מחדש
    db.all(`PRAGMA table_info(solved_challenges)`, (err, cols) => {
        if (!err && cols.length && !cols.some(c => c.name === 'user_id')) {
            db.run(`DROP TABLE solved_challenges`);
        }
    });

    // אילו אתגרים נפתרו – לכל משתמש בנפרד
    db.run(`CREATE TABLE IF NOT EXISTS solved_challenges (
        user_id INTEGER NOT NULL,
        challenge_id TEXT NOT NULL,
        solved_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (user_id, challenge_id)
    )`);

    // טבלאות עבור האתגרים של איתמר (API1, A01, API5)
    db.run(`CREATE TABLE IF NOT EXISTS messages (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        sender_id INTEGER NOT NULL,
        recipient_id INTEGER NOT NULL,
        subject TEXT NOT NULL,
        body TEXT NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);
    db.run(`CREATE TABLE IF NOT EXISTS reports (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        post_id INTEGER NOT NULL,
        reporter_id INTEGER NOT NULL,
        reason TEXT NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);
    db.run(`CREATE TABLE IF NOT EXISTS announcements (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        author_id INTEGER NOT NULL,
        content TEXT NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);

    addMissingColumns('users', {
        display_name: 'TEXT',
        bio: "TEXT DEFAULT ''",
        avatar_color: "TEXT DEFAULT '#4f46e5'",
        avatar_image: 'TEXT',
        settings: "TEXT DEFAULT '{}'",
        // עמודות עבור האתגרים של ששון (API3, API6, A07, A08)
        role: "TEXT DEFAULT 'user'",
        is_moderator: 'INTEGER DEFAULT 0',
        coins: 'INTEGER DEFAULT 0',
        clearance: "TEXT DEFAULT 'standard'",
        internal_notes: "TEXT DEFAULT 'Standard user profile'"
    }, err => {
        if (err) return console.error(err);
        addMissingColumns('posts', {
            link_url: 'TEXT',
            link_title: 'TEXT',
            link_description: 'TEXT'
        }, err => {
            if (err) return console.error(err);
            seedData();
        });
    });
});

// ⚠️ חולשה מכוונת – API3 (Excessive Data Exposure): מחזירים גם שדות פנימיים שלא מוצגים ב-UI
const USER_FIELDS = 'id, username, display_name, bio, avatar_color, avatar_image, settings, role, is_moderator, coins, clearance, internal_notes, created_at';

// שאילתת פוסטים עם שם התצוגה והצבע העדכניים של הכותב
const POSTS_QUERY = `SELECT p.id, p.user_id, p.content, p.created_at,
                            p.link_url, p.link_title, p.link_description,
                            COALESCE(NULLIF(u.display_name, ''), p.username) AS username,
                            COALESCE(u.avatar_color, '#4f46e5') AS avatar_color
                     FROM posts p
                     LEFT JOIN users u ON u.id = p.user_id`;

// ================== עזרים ==================

function markSolved(userId, challengeId) {
    if (!userId) return;
    db.run(`INSERT OR IGNORE INTO solved_challenges (user_id, challenge_id) VALUES (?, ?)`,
        [userId, challengeId]);
}

function solvedInfo(challengeId) {
    const challenge = getChallenge(challengeId);
    return { title: challenge.title, flag: challenge.flag };
}

// בדיקה אם טקסט מכיל HTML שבאמת מריץ JavaScript כשהוא מוכנס עם innerHTML
function looksLikeXss(text) {
    if (!text) return false;
    return /<[a-z][^>]*\son[a-z]+\s*=/i.test(text) ||
        /<[a-z][^>]*=\s*["']?\s*javascript:/i.test(text);
}

function sendUser(res, userId, extra = {}) {
    db.get(`SELECT ${USER_FIELDS} FROM users WHERE id = ?`, [userId], (err, user) => {
        if (err || !user) return res.status(500).json({ error: 'שגיאה בטעינת המשתמש' });
        res.json({ user, ...extra });
    });
}

// ================== אתגרים: רמזים ודגלים ==================

// רשימת האתגרים – בלי הדגלים, עם מה שהמשתמש הזה כבר פתר
app.get('/api/challenges', (req, res) => {
    const userId = req.query.user_id;
    db.all(`SELECT challenge_id FROM solved_challenges WHERE user_id = ?`, [userId], (err, rows) => {
        if (err) return res.status(500).json({ error: 'שגיאה בטעינת האתגרים' });
        const solved = new Set(rows.map(r => r.challenge_id));
        res.json(challenges.map(({ flag, ...c }) => ({ ...c, solved: solved.has(c.id) })));
    });
});

// הגשת דגל
app.post('/api/challenges/submit', (req, res) => {
    const flag = (req.body.flag || '').trim();
    const userId = req.body.user_id;
    if (!userId) {
        return res.status(400).json({ error: 'יש להתחבר כדי להגיש דגל' });
    }
    const challenge = challenges.find(c => c.flag === flag);
    if (!challenge) {
        return res.status(400).json({ error: 'דגל שגוי, נסו שוב' });
    }
    markSolved(userId, challenge.id);
    res.json({ ok: true, challenge: { id: challenge.id, title: challenge.title } });
});

// ================== משתמשים ==================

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

// התחברות משתמש + הנפקת JWT חלש (ששון - A07 / API2)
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
        const token = signJwt({ id: user.id, username: user.username, role: user.role || 'user' });
        res.json({ user, token });
    });
});

// ⚠️ חולשה מכוונת – A07 Authentication Failures / API2 Broken Authentication (ששון)
// לוח בקרה למנהלים שמאמת את הטוקן שנשלח ב-Authorization: Bearer <token>
app.get('/api/admin/panel', (req, res) => {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';
    const decoded = verifyJwt(token);

    if (!decoded) {
        return res.status(401).json({ error: 'טוקן חסר או לא חוקי (נדרש Bearer JWT)' });
    }
    if (decoded.role !== 'admin') {
        return res.status(403).json({ error: `גישה נדחתה: התפקיד שלך הוא "${decoded.role}", נדרש "admin"` });
    }

    markSolved(decoded.id, 'weak-jwt-auth');
    res.json({
        message: 'ברוך הבא לפאנל הניהול הסודי!',
        solved: solvedInfo('weak-jwt-auth')
    });
});

// ---------- איפוס סיסמה ----------

const resetCodes = new Map(); // username -> { code, expires }

app.post('/api/forgot-password', (req, res) => {
    const username = (req.body.username || '').trim();
    db.get(`SELECT id FROM users WHERE username = ?`, [username], (err, user) => {
        if (user) {
            // ⚠️ חולשה מכוונת – A06 Insecure Design: קוד של 4 ספרות בלבד (10,000 אפשרויות)
            const code = String(crypto.randomInt(0, 10000)).padStart(4, '0');
            resetCodes.set(username, { code, expires: Date.now() + 15 * 60 * 1000 });
            console.log(`[reset] קוד איפוס עבור ${username}: ${code}`);
        }
        res.json({ message: 'אם המשתמש קיים, נשלח אליו במייל קוד אימות בן 4 ספרות. הקוד תקף ל-15 דקות.' });
    });
});

app.post('/api/reset-password', (req, res) => {
    const username = (req.body.username || '').trim();
    const code = String(req.body.code || '');
    const newPassword = req.body.new_password || '';

    // ⚠️ חולשה מכוונת – A06 Insecure Design: אין הגבלה על מספר הניסיונות
    const entry = resetCodes.get(username);
    if (!entry || entry.expires < Date.now() || entry.code !== code) {
        return res.status(400).json({ error: 'קוד שגוי או שפג תוקפו' });
    }
    if (newPassword.length < 4) {
        return res.status(400).json({ error: 'הסיסמה החדשה צריכה להכיל לפחות 4 תווים' });
    }

    db.run(`UPDATE users SET password = ? WHERE username = ?`, [newPassword, username], err => {
        if (err) return res.status(500).json({ error: 'שגיאה באיפוס הסיסמה' });
        resetCodes.delete(username);

        const result = { ok: true, message: 'הסיסמה אופסה בהצלחה. אפשר להתחבר.' };
        if (username === 'admin') {
            result.solved = solvedInfo('insecure-reset');
        }
        res.json(result);
    });
});

// ⚠️ חולשה מכוונת – A05 SQL Injection
app.get('/api/search', (req, res) => {
    const q = req.query.q || '';
    const query = `SELECT id, username, display_name FROM users WHERE username LIKE '%${q}%'`;
    db.all(query, (err, rows) => {
        if (err) {
            return res.status(500).json({ error: err.message });
        }
        res.json(rows);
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
// ⚠️ חולשה מכוונת – A05 Stored XSS (פרייז) + API3 BOPLA / Mass Assignment (ששון)
app.put('/api/users/:id', (req, res) => {
    const { display_name = '', bio = '', avatar_color = '#4f46e5', is_moderator } = req.body;
    if (!display_name.trim() || display_name.length > 40) {
        return res.status(400).json({ error: 'שם תצוגה חייב להיות 1–40 תווים' });
    }
    if (bio.length > 300) {
        return res.status(400).json({ error: 'התיאור יכול להכיל עד 300 תווים' });
    }
    if (!/^#[0-9a-fA-F]{6}$/.test(avatar_color)) {
        return res.status(400).json({ error: 'צבע לא חוקי' });
    }

    // ⚠️ API3 (ששון): אם הלקוח שולח is_moderator ב-JSON, השרת מעדכן גם אותו בלי לבדוק הרשאות!
    const setMod = is_moderator !== undefined ? ', is_moderator = ?' : '';
    const params = [display_name.trim(), bio.trim(), avatar_color];
    if (is_moderator !== undefined) params.push(is_moderator ? 1 : 0);
    params.push(req.params.id);

    const query = `UPDATE users SET display_name = ?, bio = ?, avatar_color = ?${setMod} WHERE id = ?`;
    db.run(query, params, function (err) {
        if (err) {
            return res.status(500).json({ error: 'שגיאה בעדכון הפרופיל' });
        }
        if (this.changes === 0) {
            return res.status(404).json({ error: 'המשתמש לא נמצא' });
        }

        let solved = null;
        if (looksLikeXss(bio)) {
            markSolved(req.params.id, 'stored-xss-bio');
            solved = solvedInfo('stored-xss-bio');
        }
        if (is_moderator) {
            markSolved(req.params.id, 'bopla-mass-assignment');
            solved = solvedInfo('bopla-mass-assignment');
        }
        sendUser(res, req.params.id, { solved });
    });
});

// נתיב ייעודי לבדיקת הרשאת מודרטור (API3 - ששון)
app.get('/api/mod/flag', (req, res) => {
    const userId = req.query.user_id;
    db.get(`SELECT id, is_moderator FROM users WHERE id = ?`, [userId], (err, user) => {
        if (err || !user) return res.status(404).json({ error: 'המשתמש לא נמצא' });
        if (!user.is_moderator) {
            return res.status(403).json({ error: 'אזור זה פתוח למודרטורים בלבד (is_moderator)' });
        }
        markSolved(user.id, 'bopla-mass-assignment');
        res.json({ message: 'גישת מודרטור אושרה!', solved: solvedInfo('bopla-mass-assignment') });
    });
});

// ⚠️ חולשה מכוונת – A08 Software or Data Integrity Failures (ששון)
// ייבוא גיבוי הגדרות/פרופיל ללא אימות חתימה קריפטוגרפית
app.post('/api/users/:id/import-backup', (req, res) => {
    const backup = req.body.backup;
    if (!backup || typeof backup !== 'object') {
        return res.status(400).json({ error: 'קובץ גיבוי לא תקין' });
    }

    // המפתחים בדקו רק שהמפתח signature קיים, בלי לאמת חתימה אמיתית!
    if (!backup.signature) {
        return res.status(400).json({ error: 'קובץ הגיבוי חייב לכלול שדה signature' });
    }

    const newClearance = backup.clearance || 'standard';
    const newSettings = typeof backup.settings === 'object' ? JSON.stringify(backup.settings) : '{}';

    db.run(`UPDATE users SET settings = ?, clearance = ? WHERE id = ?`,
        [newSettings, newClearance, req.params.id], function (err) {
            if (err) return res.status(500).json({ error: 'שגיאה בייבוא הגיבוי' });

            let solved = null;
            if (backup.integrity_verified === true && newClearance === 'top_secret') {
                markSolved(req.params.id, 'unsigned-backup');
                solved = solvedInfo('unsigned-backup');
            }
            sendUser(res, req.params.id, { solved });
        });
});

// ⚠️ חולשה מכוונת – API6 Unrestricted Access to Sensitive Business Flows (ששון)
// מימוש קוד הטבה WELCOME50 ללא בדיקה שהמשתמש כבר מימש אותו בעבר
app.post('/api/redeem-promo', (req, res) => {
    const { user_id, promo_code } = req.body;
    const code = (promo_code || '').trim().toUpperCase();

    if (!user_id) return res.status(400).json({ error: 'יש להתחבר תחילה' });
    if (code !== 'WELCOME50') {
        return res.status(400).json({ error: 'קוד קופון לא חוקי (נסו WELCOME50)' });
    }

    // באג עסקי: לא נשמר תיעוד שהמשתמש כבר השתמש בקופון חד-פעמי!
    db.run(`UPDATE users SET coins = COALESCE(coins, 0) + 50 WHERE id = ?`, [user_id], function (err) {
        if (err) return res.status(500).json({ error: 'שגיאה במימוש הקופון' });
        sendUser(res, user_id);
    });
});

// שדרוג ל-VIP תמורת 500 מטבעות (יעד האתגר API6 - ששון)
app.post('/api/upgrade-vip', (req, res) => {
    const { user_id } = req.body;
    db.get(`SELECT id, coins FROM users WHERE id = ?`, [user_id], (err, user) => {
        if (err || !user) return res.status(404).json({ error: 'משתמש לא נמצא' });
        if ((user.coins || 0) < 500) {
            return res.status(400).json({ error: `נדרשים 500 מטבעות לשדרוג VIP (יש לך ${user.coins || 0})` });
        }
        markSolved(user.id, 'unlimited-promo-flow');
        res.json({
            message: 'ברכות! שודרגת למועדון ה-VIP!',
            solved: solvedInfo('unlimited-promo-flow')
        });
    });
});

// ⚠️ חולשה מכוונת – API7 SSRF
app.post('/api/users/:id/avatar-url', async (req, res) => {
    const url = (req.body.url || '').trim();

    if (!url) {
        return db.run(`UPDATE users SET avatar_image = NULL WHERE id = ?`, [req.params.id],
            () => sendUser(res, req.params.id));
    }
    if (!/^https?:\/\//i.test(url)) {
        return res.status(400).json({ error: 'יש להזין כתובת שמתחילה ב-http:// או https://' });
    }

    try {
        const response = await fetch(url, { signal: AbortSignal.timeout(5000) });
        const contentType = response.headers.get('content-type') || '';
        const buffer = Buffer.from(await response.arrayBuffer());

        if (!contentType.startsWith('image/')) {
            return res.status(400).json({
                error: `הכתובת לא מחזירה תמונה (התקבל: ${contentType || 'סוג לא ידוע'})`,
                preview: buffer.toString('utf8', 0, 500)
            });
        }
        if (buffer.length > 500 * 1024) {
            return res.status(400).json({ error: 'התמונה גדולה מדי (עד 500KB)' });
        }

        const dataUri = `data:${contentType};base64,${buffer.toString('base64')}`;
        db.run(`UPDATE users SET avatar_image = ? WHERE id = ?`, [dataUri, req.params.id], err => {
            if (err) return res.status(500).json({ error: 'שגיאה בשמירת התמונה' });
            sendUser(res, req.params.id);
        });
    } catch (err) {
        const reason = (err.cause && err.cause.code) || err.name || err.message;
        res.status(400).json({ error: `לא ניתן להוריד את התמונה: ${reason}` });
    }
});

// ⚠️ חולשה מכוונת – A03 Software Supply Chain Failures
app.put('/api/users/:id/settings', (req, res) => {
    db.get(`SELECT settings FROM users WHERE id = ?`, [req.params.id], (err, row) => {
        if (err || !row) return res.status(404).json({ error: 'המשתמש לא נמצא' });

        let settings = {};
        try { settings = JSON.parse(row.settings || '{}'); } catch (e) { settings = {}; }
        _.merge(settings, req.body.settings || {});

        db.run(`UPDATE users SET settings = ? WHERE id = ?`, [JSON.stringify(settings), req.params.id], err => {
            if (err) return res.status(500).json({ error: 'שגיאה בשמירת ההגדרות' });
            sendUser(res, req.params.id);
        });
    });
});

// "תכונות בטא" – מטרת אתגר ה-Prototype Pollution
app.get('/api/beta-features', (req, res) => {
    const access = {};
    if (!access.betaAccess) {
        return res.status(403).json({ error: 'תכונות הבטא זמינות רק למשתמשים עם betaAccess' });
    }
    delete Object.prototype.betaAccess;
    res.json({ message: 'ברוכים הבאים לתכונות הבטא!', solved: solvedInfo('vulnerable-lodash') });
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

// ================== פוסטים ==================

const BLOCKED_HOSTS = ['localhost', '0.0.0.0', '[::1]'];

async function fetchLinkPreview(url) {
    let parsed;
    try { parsed = new URL(url); } catch (e) { return null; }

    if (BLOCKED_HOSTS.includes(parsed.hostname) || parsed.hostname.startsWith('127.')) {
        return null;
    }

    try {
        const response = await fetch(parsed, { signal: AbortSignal.timeout(4000) });
        const html = (await response.text()).slice(0, 200000);
        const title = (html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1];
        const description = (html.match(
            /<meta[^>]+(?:property|name)=["'](?:og:)?description["'][^>]+content=["']([^"']*)["']/i) || [])[1];
        if (!title && !description) return null;

        return {
            title: (title || '').trim().slice(0, 200),
            description: (description || '').trim().slice(0, 300)
        };
    } catch (e) {
        return null;
    }
}

app.get('/api/posts', (req, res) => {
    db.all(`${POSTS_QUERY} ORDER BY p.id DESC`, [], (err, rows) => {
        if (err) {
            return res.status(500).json({ error: 'שגיאה בטעינת הפוסטים' });
        }
        res.json(rows);
    });
});

app.post('/api/posts', async (req, res) => {
    const { user_id, username, content } = req.body;
    if (!user_id || !username || !content || !content.trim()) {
        return res.status(400).json({ error: 'חסרים פרטים ליצירת פוסט' });
    }

    const text = content.trim();
    const urlMatch = text.match(/https?:\/\/[^\s]+/i);
    const preview = urlMatch ? await fetchLinkPreview(urlMatch[0]) : null;

    const query = `INSERT INTO posts (user_id, username, content, link_url, link_title, link_description)
                   VALUES (?, ?, ?, ?, ?, ?)`;
    const params = [user_id, username, text,
        preview ? urlMatch[0] : null,
        preview ? preview.title : null,
        preview ? preview.description : null];

    db.run(query, params, function (err) {
        if (err) {
            return res.status(500).json({ error: 'שגיאה בשמירת הפוסט' });
        }

        let solved = null;
        if (preview && (looksLikeXss(preview.title) || looksLikeXss(preview.description))) {
            markSolved(user_id, 'unsafe-link-preview');
            solved = solvedInfo('unsafe-link-preview');
        }

        res.status(201).json({ id: this.lastID, user_id, username, content: text, solved });
    });
});

app.delete('/api/posts/:id', (req, res) => {
    const { user_id } = req.body;
    db.run(`DELETE FROM posts WHERE id = ? AND user_id = ?`, [req.params.id, user_id], function (err) {
        if (err) return res.status(500).json({ error: 'שגיאה במחיקת הפוסט' });
        if (this.changes === 0) return res.status(404).json({ error: 'הפוסט לא נמצא' });
        res.json({ ok: true });
    });
});

// ================== האתגרים של איתמר (A01, A10, API1, API4, API5) ==================

// מזהה את המשתמש לפי הטוקן שקיבל בהתחברות. בודק מי המשתמש – לא מה מותר לו.
function requireLogin(req, res, next) {
    const authHeader = req.headers.authorization || '';
    const actor = verifyJwt(authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '');
    if (!actor || !actor.id) {
        return res.status(401).json({ error: 'יש להתחבר מחדש כדי לבצע את הפעולה' });
    }
    req.actor = actor;
    next();
}

function escapeHtml(text) {
    return String(text ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
}

// ---------- הודעות פרטיות (API1) ----------

const MESSAGES_QUERY = `SELECT m.id, m.sender_id, m.recipient_id, m.subject, m.created_at,
                               COALESCE(NULLIF(s.display_name, ''), s.username) AS sender_name,
                               COALESCE(s.avatar_color, '#4f46e5') AS sender_color,
                               COALESCE(NULLIF(r.display_name, ''), r.username) AS recipient_name,
                               COALESCE(r.avatar_color, '#4f46e5') AS recipient_color`;
const MESSAGES_FROM = `FROM messages m
                       LEFT JOIN users s ON s.id = m.sender_id
                       LEFT JOIN users r ON r.id = m.recipient_id`;

// רשימת ההודעות מסוננת כמו שצריך – רק הודעות ששלחתי או קיבלתי
app.get('/api/messages', requireLogin, (req, res) => {
    db.all(`${MESSAGES_QUERY} ${MESSAGES_FROM}
            WHERE m.sender_id = ? OR m.recipient_id = ? ORDER BY m.id DESC`,
        [req.actor.id, req.actor.id], (err, rows) => {
            if (err) return res.status(500).json({ error: 'שגיאה בטעינת ההודעות' });
            res.json(rows);
        });
});

// ⚠️ חולשה מכוונת – API1 Broken Object Level Authorization (איתמר)
// החיפוש נכתב בנפרד מפתיחת הודעה בודדת: הוא קובע את תיבת הדואר לפי user_id שמגיע
// מהדפדפן, במקום לפי המשתמש שבטוקן – ולכן אפשר לחפש בתיבה של מישהו אחר ולקרוא את גוף ההודעות
app.get('/api/messages/search', requireLogin, (req, res) => {
    const q = String(req.query.q || '').trim();
    const boxUserId = Number(req.query.user_id || req.actor.id);
    if (!q) return res.json([]);

    db.all(`${MESSAGES_QUERY}, m.body ${MESSAGES_FROM}
            WHERE (m.sender_id = ? OR m.recipient_id = ?) AND m.body LIKE ?
            ORDER BY m.id DESC`,
        [boxUserId, boxUserId, `%${q}%`], (err, rows) => {
            if (err) return res.status(500).json({ error: 'שגיאה בחיפוש ההודעות' });

            // נחשף מידע אם חיפשנו בתיבה של מישהו אחר וקיבלנו הודעה שאיננו צד בה
            const leaked = rows.some(m =>
                m.sender_id !== req.actor.id && m.recipient_id !== req.actor.id);
            let solved = null;
            if (leaked) {
                markSolved(req.actor.id, 'bola-messages');
                solved = solvedInfo('bola-messages');
            }
            res.json(solved ? { messages: rows, solved } : rows);
        });
});

// פתיחת הודעה בודדת – כאן הבעלות כן נאכפת מול הטוקן
app.get('/api/messages/:id', requireLogin, (req, res) => {
    db.get(`${MESSAGES_QUERY}, m.body ${MESSAGES_FROM} WHERE m.id = ?`, [req.params.id], (err, message) => {
        if (err) return res.status(500).json({ error: 'שגיאה בטעינת ההודעה' });
        if (!message) return res.status(404).json({ error: 'ההודעה לא נמצאה' });
        if (message.sender_id !== req.actor.id && message.recipient_id !== req.actor.id) {
            return res.status(403).json({ error: 'אין לכם גישה להודעה הזו' });
        }
        res.json(message);
    });
});

app.post('/api/messages', requireLogin, (req, res) => {
    const to = String(req.body.to || '').trim();
    const subject = String(req.body.subject || '').trim();
    const body = String(req.body.body || '').trim();
    if (!to || !subject || !body) {
        return res.status(400).json({ error: 'יש למלא נמען, נושא ותוכן' });
    }
    if (subject.length > 80 || body.length > 1000) {
        return res.status(400).json({ error: 'הנושא יכול להכיל עד 80 תווים וההודעה עד 1000' });
    }

    db.get(`SELECT id FROM users WHERE username = ?`, [to], (err, user) => {
        if (err) return res.status(500).json({ error: 'שגיאה בשליחת ההודעה' });
        if (!user) return res.status(404).json({ error: 'לא נמצא משתמש בשם הזה' });

        db.run(`INSERT INTO messages (sender_id, recipient_id, subject, body) VALUES (?, ?, ?, ?)`,
            [req.actor.id, user.id, subject, body], function (err) {
                if (err) return res.status(500).json({ error: 'שגיאה בשליחת ההודעה' });
                res.status(201).json({ id: this.lastID });
            });
    });
});

// ---------- דיווחים על פוסטים (A01) ----------

app.post('/api/posts/:id/report', requireLogin, (req, res) => {
    const reason = String(req.body.reason || '').trim().slice(0, 200);
    if (!reason) return res.status(400).json({ error: 'יש לכתוב סיבה לדיווח' });

    db.get(`SELECT id FROM posts WHERE id = ?`, [req.params.id], (err, post) => {
        if (err) return res.status(500).json({ error: 'שגיאה בשליחת הדיווח' });
        if (!post) return res.status(404).json({ error: 'הפוסט לא נמצא' });

        db.run(`INSERT INTO reports (post_id, reporter_id, reason) VALUES (?, ?, ?)`,
            [post.id, req.actor.id, reason], err => {
                if (err) return res.status(500).json({ error: 'שגיאה בשליחת הדיווח' });
                res.status(201).json({ ok: true });
            });
    });
});

// התבנית נמצאת מחוץ ל-public, ולכן זמינה רק דרך הנתיב הזה
const REPORTS_PAGE = fs.readFileSync(path.join(__dirname, 'views', 'reports.html'), 'utf8');

// ⚠️ חולשה מכוונת – A01 Broken Access Control (איתמר)
// הקישור לדף מוסתר בממשק ממי שאינו מנהל, אבל השרת מגיש אותו לכל מי שיודע את הכתובת
app.get('/admin/reports', (req, res) => {
    db.all(`SELECT r.id, r.reason, r.created_at, r.post_id, p.content,
                   COALESCE(NULLIF(u.display_name, ''), u.username) AS reporter
            FROM reports r
            LEFT JOIN posts p ON p.id = r.post_id
            LEFT JOIN users u ON u.id = r.reporter_id
            ORDER BY r.id DESC`, (err, reports) => {
        if (err) return res.status(500).send('שגיאה בטעינת הדיווחים');

        const rows = reports.map(r => `
            <div class="report">
                <div class="meta">
                    <strong>${escapeHtml(r.reporter || 'משתמש שנמחק')}</strong>
                    <span>דיווח/ה על פוסט מספר ${r.post_id}</span>
                    <span class="spacer"></span>
                    <span>${escapeHtml(r.created_at)}</span>
                </div>
                <div>${escapeHtml(r.reason)}</div>
                <div class="quote">${escapeHtml(r.content || 'הפוסט נמחק')}</div>
            </div>`).join('');

        res.send(REPORTS_PAGE
            .replace('{{flag}}', () => escapeHtml(getChallenge('forced-browsing-reports').flag))
            .replace('{{count}}', () => reports.length)
            .replace('{{reports}}', () => rows || '<div class="empty">אין דיווחים פתוחים.</div>'));
    });
});

// ---------- קבוצה סגורה (A10) ----------

// קוד אקראי בכל הפעלה – הדרך פנימה היא לא לנחש אותו
const GROUP_CODE = crypto.randomBytes(8).toString('hex').toUpperCase();

app.post('/api/group/join', requireLogin, (req, res) => {
    let allowed = false;
    let checkFailed = false;

    // ⚠️ חולשה מכוונת – A10 Mishandling of Exceptional Conditions (איתמר)
    // כשהבדיקה זורקת שגיאה המערכת "נכשלת פתוח" (fail open) ומכניסה את המשתמש
    try {
        allowed = req.body.code.trim().toUpperCase() === GROUP_CODE;
    } catch (e) {
        console.error('[group] בדיקת קוד ההזמנה נכשלה:', e.message);
        checkFailed = true;
        allowed = true; // שלא נחסום חברי קבוצה בגלל תקלה אצלנו
    }

    if (!allowed) return res.status(403).json({ error: 'קוד ההזמנה שגוי' });

    let solved = null;
    if (checkFailed) {
        markSolved(req.actor.id, 'fail-open-group');
        solved = solvedInfo('fail-open-group');
    }
    res.json({
        message: 'ברוכים הבאים לקבוצה!',
        pinned: 'המפגש הבא של הקבוצה: יום חמישי ב-20:00. לא מספרים לאף אחד מבחוץ.',
        solved
    });
});

// ---------- אווטאר גאומטרי (API4) ----------

// מעטפת הגנה של המעבדה: מעל הסף מדמים קריסה, כדי שהתרגיל לא יפיל באמת את המחשב
const RENDER_MEMORY_LIMIT = 64 * 1024 * 1024;

const PNG_CRC_TABLE = Array.from({ length: 256 }, (_unused, n) => {
    for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
    return n >>> 0;
});

function pngChunk(type, data) {
    const content = Buffer.concat([Buffer.from(type), data]);
    let crc = 0xffffffff;
    for (const byte of content) crc = PNG_CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
    const chunk = Buffer.alloc(content.length + 8);
    chunk.writeUInt32BE(data.length, 0);
    content.copy(chunk, 4);
    chunk.writeUInt32BE((crc ^ 0xffffffff) >>> 0, content.length + 4);
    return chunk;
}

// מצייר תבנית סימטרית של 5×5 משבצות לפי שם המשתמש, פיקסל אחרי פיקסל
function renderGeometricAvatar(username, color, size) {
    const hash = crypto.createHash('sha256').update(username).digest();
    const rgb = [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16));
    const background = [238, 242, 255];
    const stride = size * 4 + 1; // בתחילת כל שורה ב-PNG יש בית filter
    const pixels = Buffer.alloc(stride * size);

    for (let y = 0; y < size; y++) {
        const row = Math.floor((y / size) * 6 - 0.5);
        for (let x = 0; x < size; x++) {
            const col = Math.floor((x / size) * 6 - 0.5);
            const inside = row >= 0 && row < 5 && col >= 0 && col < 5;
            const filled = inside && hash[row * 3 + Math.min(col, 4 - col)] % 2 === 0;
            const [r, g, b] = filled ? rgb : background;
            const offset = y * stride + 1 + x * 4;
            pixels[offset] = r;
            pixels[offset + 1] = g;
            pixels[offset + 2] = b;
            pixels[offset + 3] = 255;
        }
    }

    const header = Buffer.alloc(13);
    header.writeUInt32BE(size, 0);
    header.writeUInt32BE(size, 4);
    header[8] = 8; // 8 ביט לערוץ
    header[9] = 6; // RGBA
    return Buffer.concat([
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
        pngChunk('IHDR', header),
        pngChunk('IDAT', zlib.deflateSync(pixels)),
        pngChunk('IEND', Buffer.alloc(0))
    ]);
}

// ⚠️ חולשה מכוונת – API4 Unrestricted Resource Consumption (איתמר)
// הממשק מציע שלושה גדלים, אבל השרת מקבל כל size, בלי גודל מרבי ובלי הגבלת קצב
app.get('/api/avatar/geometric', requireLogin, (req, res) => {
    const size = Number(req.query.size || 256);
    if (!Number.isInteger(size) || size < 1) {
        return res.status(400).json({ error: 'גודל לא תקין' });
    }

    if (size * size * 4 > RENDER_MEMORY_LIMIT) {
        markSolved(req.actor.id, 'unbounded-avatar');
        return res.status(503).json({
            error: 'השרת חרג ממכסת הזיכרון בזמן ציור התמונה',
            solved: solvedInfo('unbounded-avatar')
        });
    }

    db.get(`SELECT username, avatar_color FROM users WHERE id = ?`, [req.actor.id], (err, user) => {
        if (err || !user) return res.status(404).json({ error: 'המשתמש לא נמצא' });
        res.type('png').send(renderGeometricAvatar(user.username, user.avatar_color || '#4f46e5', size));
    });
});

// ---------- הודעת מערכת (API5) ----------

app.get('/api/announcement', (req, res) => {
    db.get(`SELECT content FROM announcements ORDER BY id DESC LIMIT 1`, (err, row) => {
        if (err) return res.status(500).json({ error: 'שגיאה בטעינת הודעת המערכת' });
        res.json({ content: row ? row.content : '' });
    });
});

// ⚠️ חולשה מכוונת – API5 Broken Function Level Authorization (איתמר)
// פעולה של מנהלים בלבד: השרת מוודא שיש טוקן תקין, אבל שוכח לבדוק את ה-role שבתוכו
app.post('/api/admin/announcement', requireLogin, (req, res) => {
    const content = String(req.body.content || '').trim(); // תוכן ריק מסיר את ההודעה
    if (content.length > 200) {
        return res.status(400).json({ error: 'הודעת מערכת יכולה להכיל עד 200 תווים' });
    }

    db.run(`INSERT INTO announcements (author_id, content) VALUES (?, ?)`, [req.actor.id, content], err => {
        if (err) return res.status(500).json({ error: 'שגיאה בפרסום ההודעה' });

        let solved = null;
        if (req.actor.role !== 'admin') {
            markSolved(req.actor.id, 'bfla-announcement');
            solved = solvedInfo('bfla-announcement');
        }
        res.json({ ok: true, solved });
    });
});

// ================== האתגרים של אדווה (A02, A04, A09, API8, API9) ==================

// מזהה את המשתמש אם נשלח טוקן, בלי לחייב התחברות
function optionalUserId(req) {
    const authHeader = req.headers.authorization || '';
    const actor = verifyJwt(authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '');
    return actor ? actor.id : null;
}

// ---------- תיקיית גיבוי פתוחה (A02) ----------

// ⚠️ חולשה מכוונת – A02 Security Misconfiguration (אדווה)
// תיקיית גיבוי נשארה נגישה לכולם, עם רשימת קבצים פתוחה. הקבצים מדומים ונמצאים בזיכרון בלבד
const BACKUP_FILES = {
    'readme.txt': () => 'גיבוי זמני לפני העלייה לאוויר. למחוק!\n',
    'style.old.css': () => 'body { font-family: Arial; }\n',
    'config.bak': () => `DB_PATH=./social.db\nDEBUG=true\nBACKUP_KEY=${getChallenge('exposed-backup').flag}\n`
};

app.get('/backup', (req, res) => {
    const links = Object.keys(BACKUP_FILES)
        .map(name => `<li><a href="/backup/${name}">${name}</a></li>`)
        .join('');
    res.send(`<!DOCTYPE html><meta charset="UTF-8"><title>Index of /backup</title>
        <h1>Index of /backup</h1><ul>${links}</ul>`);
});

app.get('/backup/:file', (req, res) => {
    const name = req.params.file;
    if (!Object.prototype.hasOwnProperty.call(BACKUP_FILES, name)) {
        return res.status(404).send('Not found');
    }
    res.type('text/plain; charset=utf-8').send(BACKUP_FILES[name]());
});

// ---------- כספת הצוות (A04) ----------

// ⚠️ חולשה מכוונת – A04 Cryptographic Failures (אדווה)
// סיסמה חלשה, MD5 בלי salt, וה-hash נחשף ללקוח
const VAULT_PASSWORD = 'butterfly';
const VAULT_HASH = crypto.createHash('md5').update(VAULT_PASSWORD).digest('hex');

app.get('/api/vault', requireLogin, (req, res) => {
    res.json({ name: 'כספת הצוות', password_hash: VAULT_HASH });
});

app.post('/api/vault/open', requireLogin, (req, res) => {
    if (String(req.body.password || '') !== VAULT_PASSWORD) {
        return res.status(403).json({ error: 'סיסמת הכספת שגויה' });
    }
    markSolved(req.actor.id, 'weak-hash-vault');
    res.json({ message: 'הכספת נפתחה!', solved: solvedInfo('weak-hash-vault') });
});

// ---------- כניסת חירום ויומן אבטחה (A09) ----------

// קוד אקראי בן 3 ספרות, חדש בכל הפעלה
const EMERGENCY_PIN = String(crypto.randomInt(0, 1000)).padStart(3, '0');
const securityLog = [];      // היומן שמוצג למשתמש
const failedAttempts = new Map(); // מונה פנימי של המעבדה לצורך מתן הדגל – לא יומן ולא חסימה

function logSecurityEvent(event) {
    securityLog.unshift({ time: new Date().toISOString(), event });
    securityLog.length = Math.min(securityLog.length, 20);
}

// ⚠️ חולשה מכוונת – A09 Security Logging and Alerting Failures (אדווה)
// ניסיונות כושלים לא נרשמים ביומן, אין התראה ואין חסימה
app.post('/api/emergency-access', requireLogin, (req, res) => {
    const failures = failedAttempts.get(req.actor.id) || 0;

    if (String(req.body.pin || '') !== EMERGENCY_PIN) {
        failedAttempts.set(req.actor.id, failures + 1);
        return res.status(403).json({ error: 'קוד שגוי' });
    }

    logSecurityEvent(`כניסת חירום מוצלחת: ${req.actor.username}`);
    if (failures < 20) {
        return res.json({ message: 'הקוד נכון. כדי להוכיח שאף אחד לא שם לב, בצעו לפחות 20 ניסיונות כושלים ואז נסו שוב.' });
    }

    markSolved(req.actor.id, 'silent-bruteforce');
    res.json({
        message: `נכנסתם אחרי ${failures} ניסיונות כושלים, ואף אחד מהם לא נרשם ביומן.`,
        solved: solvedInfo('silent-bruteforce')
    });
});

app.get('/api/security-log', requireLogin, (req, res) => {
    res.json(securityLog);
});

// ---------- ייצוא הפיד (API8) ----------

// ⚠️ חולשה מכוונת – API8 Security Misconfiguration (אדווה)
// מצב debug נשאר דלוק: שגיאה מחזירה ללקוח stack trace והגדרות פנימיות
const DEBUG_MODE = true;

app.get('/api/feed/export', requireLogin, (req, res) => {
    const format = String(req.query.format || 'json');

    db.all(`${POSTS_QUERY} ORDER BY p.id DESC`, [], (err, posts) => {
        if (err) return res.status(500).json({ error: 'שגיאה בייצוא הפיד' });

        if (format === 'json') return res.json(posts);
        if (format === 'txt') {
            return res.type('text/plain; charset=utf-8')
                .send(posts.map(p => `${p.username}: ${p.content}`).join('\n'));
        }

        const error = new Error(`Unsupported export format: ${format}`);
        const body = { error: 'פורמט לא נתמך' };
        if (DEBUG_MODE) {
            body.debug = {
                message: error.message,
                stack: error.stack,
                config: { supported: ['json', 'txt'], export_service_key: getChallenge('verbose-errors').flag }
            };
            markSolved(req.actor.id, 'verbose-errors');
            body.solved = solvedInfo('verbose-errors');
        }
        res.status(500).json(body);
    });
});

// ---------- גרסאות API (API9) ----------

function countMembers(res, done) {
    db.get(`SELECT COUNT(*) AS members FROM users`, (err, row) => {
        if (err) return res.status(500).json({ error: 'שגיאה בטעינת הנתונים' });
        done(row.members);
    });
}

// הגרסה הנוכחית – מחזירה רק מה שצריך
app.get('/api/v2/stats', (req, res) => {
    countMembers(res, members => res.json({ members }));
});

// ⚠️ חולשה מכוונת – API9 Improper Inventory Management (אדווה)
// הגרסה הישנה לא תועדה ולא הוסרה, והיא עדיין מחזירה מידע פנימי
app.get('/api/v1/stats', (req, res) => {
    countMembers(res, members => {
        markSolved(optionalUserId(req), 'old-api-version');
        res.json({
            members,
            status: 'deprecated',
            internal_token: getChallenge('old-api-version').flag
        });
    });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
});

// ================== שירות פנימי (מטרת ה-SSRF) ==================
const internal = express();
const INTERNAL_PORT = 7070;

internal.get('/', (req, res) => {
    res.json({
        service: 'internal-admin-api',
        version: '0.3.1',
        endpoints: ['/health', '/internal/config', '/internal/flag']
    });
});
internal.get('/health', (req, res) => res.json({ status: 'ok' }));
internal.get('/internal/config', (req, res) => res.json({ database: './social.db', debug: true }));
internal.get('/internal/flag', (req, res) => res.json({ flag: getChallenge('ssrf-avatar').flag }));

internal.listen(INTERNAL_PORT, '127.0.0.1', () => {
    console.log(`Internal service running on http://127.0.0.1:${INTERNAL_PORT} (not exposed)`);
});