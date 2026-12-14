const express = require('express');
const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const crypto = require('crypto');
// ⚠️ חולשה מכוונת – A03: גרסה ישנה של lodash (4.17.4) עם חולשת Prototype Pollution ידועה
const _ = require('lodash');
const challenges = require('./challenges');

const app = express();
const db = new sqlite3.Database('./social.db');

app.use(express.json({ limit: '1mb' }));
app.use(express.static(path.join(__dirname, 'public')));
// lodash מוגשת גם לדפדפן – כך אפשר לזהות מבחוץ באיזו גרסה האתר משתמש
app.use('/vendor/lodash', express.static(path.join(__dirname, 'node_modules', 'lodash')));

const getChallenge = id => challenges.find(c => c.id === id);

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
        db.run(`INSERT OR IGNORE INTO users (username, password, display_name, bio, avatar_color)
                VALUES ('admin', ?, 'מנהל האתר', 'ברוכים הבאים לרשת!', '#0f172a')`,
            [crypto.randomBytes(12).toString('hex')]);

        // הדגל של אתגר ה-SQLi
        db.get(`SELECT COUNT(*) AS count FROM secrets`, (err, row) => {
            if (!err && row.count === 0) {
                db.run(`INSERT INTO secrets (name, value) VALUES ('sqli_flag', ?)`,
                    [getChallenge('sqli-search').flag]);
            }
        });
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

    addMissingColumns('users', {
        display_name: 'TEXT',
        bio: "TEXT DEFAULT ''",
        avatar_color: "TEXT DEFAULT '#4f46e5'",
        avatar_image: 'TEXT',
        settings: "TEXT DEFAULT '{}'"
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

const USER_FIELDS = 'id, username, display_name, bio, avatar_color, avatar_image, settings, created_at';

// שאילתת פוסטים עם שם התצוגה והצבע העדכניים של הכותב
const POSTS_QUERY = `SELECT p.id, p.user_id, p.content, p.created_at,
                            p.link_url, p.link_title, p.link_description,
                            COALESCE(NULLIF(u.display_name, ''), p.username) AS username,
                            COALESCE(u.avatar_color, '#4f46e5') AS avatar_color
                     FROM posts p
                     LEFT JOIN users u ON u.id = p.user_id`;

// ================== עזרים ==================

function markSolved(userId, challengeId) {
    db.run(`INSERT OR IGNORE INTO solved_challenges (user_id, challenge_id) VALUES (?, ?)`,
        [userId, challengeId]);
}

function solvedInfo(challengeId) {
    const challenge = getChallenge(challengeId);
    return { title: challenge.title, flag: challenge.flag };
}

// בדיקה אם טקסט מכיל HTML שבאמת מריץ JavaScript כשהוא מוכנס עם innerHTML
// (<script> לא נספר – הוא לא רץ דרך innerHTML)
function looksLikeXss(text) {
    if (!text) return false;
    return /<[a-z][^>]*\son[a-z]+\s*=/i.test(text) ||   // event handler, למשל <img src=x onerror=...>
        /<[a-z][^>]*=\s*["']?\s*javascript:/i.test(text); // קישור, למשל <a href="javascript:...">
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

// ---------- איפוס סיסמה ----------

const resetCodes = new Map(); // username -> { code, expires }

// בקשת קוד איפוס ("נשלח במייל")
app.post('/api/forgot-password', (req, res) => {
    const username = (req.body.username || '').trim();
    db.get(`SELECT id FROM users WHERE username = ?`, [username], (err, user) => {
        if (user) {
            // ⚠️ חולשה מכוונת – A06 Insecure Design: קוד של 4 ספרות בלבד (10,000 אפשרויות)
            const code = String(crypto.randomInt(0, 10000)).padStart(4, '0');
            resetCodes.set(username, { code, expires: Date.now() + 15 * 60 * 1000 });
            // אין שרת מייל אמיתי – הקוד מודפס בטרמינל של השרת (לבדיקות של הצוות)
            console.log(`[reset] קוד איפוס עבור ${username}: ${code}`);
        }
        res.json({ message: 'אם המשתמש קיים, נשלח אליו במייל קוד אימות בן 4 ספרות. הקוד תקף ל-15 דקות.' });
    });
});

// איפוס הסיסמה עם הקוד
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
        // אינדיקציה לפתרון: השתלטות על חשבון המנהל
        if (username === 'admin') {
            result.solved = solvedInfo('insecure-reset');
        }
        res.json(result);
    });
});

// ⚠️ חולשה מכוונת – A05 SQL Injection
// הקלט מהמשתמש מודבק ישירות לתוך השאילתה, והשגיאה המלאה מוחזרת ללקוח.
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
// ⚠️ חולשה מכוונת – A05 Stored XSS: ה-bio נשמר כמו שהוא, ומוצג בדף הפרופיל עם innerHTML
app.put('/api/users/:id', (req, res) => {
    const { display_name = '', bio = '', avatar_color = '#4f46e5' } = req.body;
    if (!display_name.trim() || display_name.length > 40) {
        return res.status(400).json({ error: 'שם תצוגה חייב להיות 1–40 תווים' });
    }
    if (bio.length > 300) {
        return res.status(400).json({ error: 'התיאור יכול להכיל עד 300 תווים' });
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

        // אינדיקציה לפתרון אתגר ה-XSS
        let solved = null;
        if (looksLikeXss(bio)) {
            markSolved(req.params.id, 'stored-xss-bio');
            solved = solvedInfo('stored-xss-bio');
        }
        sendUser(res, req.params.id, { solved });
    });
});

// ⚠️ חולשה מכוונת – API7 SSRF
// השרת מוריד כל כתובת שהמשתמש נותן – כולל כתובות פנימיות כמו 127.0.0.1 –
// ואם זו לא תמונה, מחזיר את תחילת התוכן כ"הודעת דיבאג".
app.post('/api/users/:id/avatar-url', async (req, res) => {
    const url = (req.body.url || '').trim();

    // כתובת ריקה = הסרת התמונה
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
        // ההבדל בין ההודעות (ECONNREFUSED מול timeout מול הצלחה) מאפשר לסרוק פורטים פנימיים
        const reason = (err.cause && err.cause.code) || err.name || err.message;
        res.status(400).json({ error: `לא ניתן להוריד את התמונה: ${reason}` });
    }
});

// ⚠️ חולשה מכוונת – A03 Software Supply Chain Failures
// _.merge ב-lodash 4.17.4 פגיע ל-Prototype Pollution (CVE-2018-3721):
// שליחת {"__proto__": {...}} משנה את Object.prototype – כלומר את כל האובייקטים בשרת.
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
    const access = {}; // אובייקט ריק – אין לו betaAccess משלו, אלא אם Object.prototype זוהם
    if (!access.betaAccess) {
        return res.status(403).json({ error: 'תכונות הבטא זמינות רק למשתמשים עם betaAccess' });
    }
    delete Object.prototype.betaAccess; // מנקים את הזיהום כדי שלא ישפיע על משתמשים אחרים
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

// תצוגה מקדימה לקישור: מביא את הכותרת והתיאור מהאתר המקושר
const BLOCKED_HOSTS = ['localhost', '0.0.0.0', '[::1]'];

async function fetchLinkPreview(url) {
    let parsed;
    try { parsed = new URL(url); } catch (e) { return null; }

    // המפתחים חסמו גישה לכתובות פנימיות (הגנה מ-SSRF)...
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

        // ⚠️ חולשה מכוונת – API10 Unsafe Consumption of APIs:
        // ...אבל סומכים לגמרי על מה שהאתר החיצוני מחזיר – בלי סינון
        return {
            title: (title || '').trim().slice(0, 200),
            description: (description || '').trim().slice(0, 300)
        };
    } catch (e) {
        return null;
    }
}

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

        // אינדיקציה לפתרון אתגר ה-Unsafe Consumption
        let solved = null;
        if (preview && (looksLikeXss(preview.title) || looksLikeXss(preview.description))) {
            markSolved(user_id, 'unsafe-link-preview');
            solved = solvedInfo('unsafe-link-preview');
        }

        res.status(201).json({ id: this.lastID, user_id, username, content: text, solved });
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

// ================== שירות פנימי (מטרת ה-SSRF) ==================
// מאזין רק ל-127.0.0.1 – אי אפשר לגשת אליו מבחוץ, רק מתוך השרת עצמו.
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