// רשימת האתגרים של המערכת.
// כל חבר צוות מוסיף כאן את האתגרים שלו באותו מבנה.
// השדה flag לא נשלח לדפדפן – השרת רק משווה אליו.

module.exports = [
    // ===================== פרייז =====================
    {
        id: 'sqli-search',
        title: 'חיפוש מסוכן',
        category: 'A05:2025 Injection',
        owner: 'פרייז',
        difficulty: 'בינוני',
        description: 'יש ברשת חיפוש משתמשים. אולי הוא מוצא יותר ממה שהוא אמור למצוא? הדגל שמור במקום שאף משתמש לא אמור לראות.',
        hints: [
            'מה קורה כשמחפשים תו מיוחד, כמו גרש (\')? שימו לב להודעת השגיאה.',
            'השגיאה מגלה איזה מסד נתונים משמש את האתר. לכל מסד יש טבלה שמתארת את כל הטבלאות האחרות.',
            'ב-SQLite הטבלה הזו נקראת sqlite_master. UNION מאפשר להוסיף תוצאות משלכם – אבל צריך בדיוק את אותו מספר עמודות.'
        ],
        flag: 'FLAG{un10n_s3l3ct_fr0m_sql1t3_m4st3r}'
    },
    {
        id: 'stored-xss-bio',
        title: 'פרופיל עם הפתעה',
        category: 'A05:2025 Injection',
        owner: 'פרייז',
        difficulty: 'קל',
        description: 'כל מי שנכנס לפרופיל שלכם רואה את התיאור שכתבתם. אולי אפשר לגרום לו לראות – ולהריץ – יותר מטקסט?',
        hints: [
            'נסו לכתוב בתיאור הפרופיל טקסט עם תגיות HTML, למשל <b>מודגש</b>. איך הוא מוצג בדף הפרופיל?',
            'תגית <script> שמוכנסת דרך innerHTML לא רצה. יש תגיות שמריצות קוד דרך אירועים (events).',
            'תמונה שנכשלת בטעינה מפעילה את האירוע onerror.'
        ],
        flag: 'FLAG{st0r3d_xss_1n_th3_b10}'
    },
    {
        id: 'insecure-reset',
        title: 'שכחתי סיסמה',
        category: 'A06:2025 Insecure Design',
        owner: 'פרייז',
        difficulty: 'בינוני',
        description: 'גם למנהל האתר קורה שהוא שוכח סיסמה. מנגנון האיפוס נוח מאוד – אולי נוח מדי? השתלטו על החשבון admin.',
        hints: [
            'במסך ההתחברות יש קישור "שכחתי סיסמה". קראו היטב מה כתוב אחרי שמבקשים קוד.',
            'קוד בן 4 ספרות – כמה אפשרויות יש בסך הכול? ומה קורה אם טועים בקוד הרבה פעמים?',
            'יירטו את בקשת האיפוס ב-Burp ושלחו אותה ל-Intruder, או השתמשו ב-ffuf עם רשימה של 0000–9999.'
        ],
        flag: 'FLAG{4_d1g1ts_4r3_n0t_3n0ugh}'
    },
    {
        id: 'ssrf-avatar',
        title: 'תמונה ממקום אחר',
        category: 'API7:2023 SSRF',
        owner: 'פרייז',
        difficulty: 'קשה',
        description: 'אפשר להגדיר תמונת פרופיל מכל כתובת באינטרנט – השרת מוריד אותה בשבילכם. על השרת רץ גם שירות פנימי שלא חשוף לאינטרנט. מה הוא מסתיר?',
        hints: [
            'מה קורה כשנותנים לשרת כתובת שהיא לא תמונה? קראו את הודעת השגיאה עד הסוף.',
            'השרת מוריד את הכתובת בעצמו – כולל כתובות שרק הוא יכול להגיע אליהן, כמו 127.0.0.1.',
            'סרקו פורטים על 127.0.0.1 דרך הפיצ\'ר (Burp Intruder או ffuf) ושימו לב להבדלים בהודעות השגיאה. כשמוצאים שירות – התחילו מהדף הראשי שלו.'
        ],
        flag: 'FLAG{55rf_t0_th3_1nt3rn4l_s3rv1c3}'
    },
    {
        id: 'unsafe-link-preview',
        title: 'תצוגה מקדימה תמימה',
        category: 'API10:2023 Unsafe Consumption of APIs',
        owner: 'פרייז',
        difficulty: 'קשה',
        description: 'כשמפרסמים פוסט עם קישור, השרת מביא מהאתר המקושר כותרת ותיאור ומציג אותם בפיד. המפתחים חסמו גישה לכתובות פנימיות – אבל האם הם בודקים מה האתר החיצוני מחזיר?',
        hints: [
            'פרסמו פוסט עם קישור לאתר כלשהו. מאיפה מגיעה הכותרת שמוצגת?',
            'הקימו אתר משלכם (למשל python3 -m http.server ב-Kali) ושלטו במה שהוא מחזיר.',
            'מה יקרה אם ה-<title> של הדף שלכם יכיל HTML? מנגנון התצוגה המקדימה לא מסנן אותו.'
        ],
        flag: 'FLAG{n3v3r_trust_3xt3rn4l_d4t4}'
    },
    {
        id: 'vulnerable-lodash',
        title: 'ספרייה עם עבר',
        category: 'A03:2025 Software Supply Chain Failures',
        owner: 'פרייז',
        difficulty: 'קשה',
        description: 'יש באתר "תכונות בטא" שרק משתמשים מסוימים מקבלים. אף אחד לא נתן לכם הרשאה – אבל אולי אחת הספריות שהאתר משתמש בהן תעזור?',
        hints: [
            'אילו ספריות JavaScript האתר טוען? בדקו את לשונית Network בדפדפן, או הריצו retire.js.',
            'חפשו את הגרסה שמצאתם ב-searchsploit או ב-Snyk. אילו חולשות ידועות יש לה?',
            'Prototype Pollution: אם השרת ממזג את ה-JSON שלכם עם _.merge, המפתח __proto__ משפיע על כל האובייקטים בשרת. איזה מאפיין חסר לכם כדי לקבל גישה?'
        ],
        flag: 'FLAG{pr0t0typ3_p0llut10n_v14_l0d4sh}'
    },

    // ===================== ששון =====================
    {
        id: 'weak-jwt-auth',
        title: 'כרטיס כניסה מזויף',
        category: 'A07:2025 Authentication Failures / API2:2023',
        owner: 'ששון',
        difficulty: 'בינוני',
        description: 'בעת ההתחברות השרת מנפיק לכם טוקן JWT שמשמש לגישה ללוח הבקרה של המנהלים (/api/admin/panel). האם חתימת הטוקן חזקה מספיק?',
        hints: [
            'בדקו את התגובה של /api/login בלשונית Network או ב-sessionStorage. תמצאו שם שדה token.',
            'פענחו את ה-JWT ב-jwt.io או ב-base64. שימו לב לאלגוריתם (HS256) ולשדות שבפנים (username, role).',
            'נסו לפצח את מפתח החתימה עם hashcat או jwt_tool (מילון rockyou.txt), שנו את role ל-"admin" וגשו ל-/api/admin/panel.'
        ],
        flag: 'FLAG{w34k_jwt_s3cr3t_cr4ck3d}'
    },
    {
        id: 'bopla-mass-assignment',
        title: 'שדות נסתרים בפרופיל',
        category: 'API3:2023 Broken Object Property Level Authorization',
        owner: 'ששון',
        difficulty: 'בינוני',
        description: 'ה-API של הפרופיל מחזיר ושומר יותר ממה שמוצג בממשק המשתמש. בדקו אילו מאפיינים (Properties) עוברים ברשת כשצופים בפרופיל או מעדכנים אותו.',
        hints: [
            'יירטו את התגובה של GET /api/users/1 (הפרופיל של המנהל) ב-Burp Suite או ב-DevTools. אילו שדות נוספים חוזרים ב-JSON?',
            'שימו לב לשדות כמו role או is_moderator שחוזרים באובייקט המשתמש.',
            'כששולחים PUT /api/users/:id כדי לעדכן פרופיל, נסו להוסיף ל-JSON את השדה "is_moderator": true ולגשת ל-/api/mod/flag.'
        ],
        flag: 'FLAG{b0pl4_m4ss_4ss1gnm3nt_pwn}'
    },
    {
        id: 'unsigned-backup',
        title: 'שחזור ללא חתימה',
        category: 'A08:2025 Software or Data Integrity Failures',
        owner: 'ששון',
        difficulty: 'קשה',
        description: 'בהגדרות הפרופיל יש אפשרות לייצא ולייבא גיבוי של הגדרות החשבון בפורמט JSON. השרת סומך על קובץ הגיבוי שאתם מעלים בלי לבדוק חתימה או שלמות.',
        hints: [
            'לחצו על "ייצא גיבוי" בהגדרות וראו מה מבנה ה-JSON שמתקבל (כולל שדה signature או metadata).',
            'השרת לא באמת מאמת חתימה קריפטוגרפית על קובץ הייבוא – הוא מעתיק את השדות ישירות לרשומת המשתמש.',
            'הוסיפו לקובץ ה-JSON שדה "integrity_verified": true ו-"clearance": "top_secret", ייבאו אותו ולחצו על בדיקת גישת אבטחה.'
        ],
        flag: 'FLAG{uns1gn3d_d4t4_1nt3gr1ty_f41l}'
    },
    {
        id: 'unlimited-promo-flow',
        title: 'קופון אינסופי',
        category: 'API6:2023 Unrestricted Access to Sensitive Business Flows',
        owner: 'ששון',
        difficulty: 'קל',
        description: 'האתר מחלק קוד מתנה (WELCOME50) שמעניק 50 מטבעות לכל משתמש חדש. מועדון ה-VIP דורש 500 מטבעות. האם התהליך העסקי מוגן מפני שימוש חוזר?',
        hints: [
            'היכנסו לאזור האישי, הזינו את קוד הקופון WELCOME50 ובדקו את הבקשה שנשלחת ל-/api/redeem-promo.',
            'מה קורה אם לוחצים שוב על "ממש קוד" או שולחים את אותה בקשת POST כמה פעמים ברצף?',
            'צברו 500 מטבעות לפחות ולחצו על "שדרג ל-VIP" כדי לקבל את הדגל.'
        ],
        flag: 'FLAG{bus1n3ss_fl0w_r3d33m_l00p}'
    },

    // ===================== איתמר =====================
    {
        id: 'forced-browsing-reports',
        title: 'הדלת האחורית של הצוות',
        category: 'A01:2025 Broken Access Control',
        owner: 'איתמר',
        difficulty: 'קל',
        description: 'כשמדווחים על פוסט, הדיווח מגיע לדף שרק צוות האתר אמור לראות. הקישור אליו מוסתר ממשתמשים רגילים – אבל האם זה מספיק?',
        hints: [
            'הדף קיים גם אם אין לכם קישור אליו. איפה אתרים נוהגים לרשום כתובות שהם לא רוצים שמנועי חיפוש יסרקו?',
            'הציצו ב-/robots.txt, או חפשו ב-HTML של האתר אלמנטים עם המחלקה hidden.',
            'גלשו ישירות לכתובת שמצאתם. השרת בודק מי אתם לפני שהוא מחזיר את הדף?'
        ],
        flag: 'FLAG{h1dd3n_l1nk_1s_n0t_4cc3ss_c0ntr0l}'
    },
    {
        id: 'fail-open-group',
        title: 'השומר שנבהל',
        category: 'A10:2025 Mishandling of Exceptional Conditions',
        owner: 'איתמר',
        difficulty: 'בינוני',
        description: 'לקבוצה הסגורה נכנסים רק עם קוד הזמנה, ואי אפשר לנחש אותו. אבל מה עושה השומר בכניסה כשקורה משהו שהוא לא ציפה לו?',
        hints: [
            'יירטו את בקשת ההצטרפות לקבוצה ב-Burp. השרת מצפה שהקוד יהיה מחרוזת – האם הוא מוודא את זה?',
            'מה קורה בשרת כשקוראים לפונקציה של מחרוזות, כמו trim, על ערך שהוא לא מחרוזת?',
            'שלחו את code כמספר או כ-null במקום כמחרוזת. כשהבדיקה קורסת, האם הדלת נשארת נעולה (fail closed) או נפתחת (fail open)?'
        ],
        flag: 'FLAG{f41l_0p3n_1s_n0t_4n_0pt10n}'
    },
    {
        id: 'bola-messages',
        title: 'דואר של מישהו אחר',
        category: 'API1:2023 Broken Object Level Authorization',
        owner: 'איתמר',
        difficulty: 'קשה',
        description: 'תיבת ההודעות מגישה רק את ההודעות שלכם, וגם פתיחת הודעה בודדת מאומתת היטב מול הטוקן. אבל פיצ\'ר החיפוש בהודעות נכתב בנפרד – האם גם הוא יודע מי אתם?',
        hints: [
            'נסו לפתוח הודעה שאינה שלכם ישירות (GET /api/messages/:id) – הפעם השרת חוסם ב-403. חפשו דרך אחרת שמחזירה גם את גוף ההודעה.',
            'בחיפוש בהודעות, בדקו ב-Network אילו פרמטרים נשלחים. בניגוד לפתיחת הודעה, תיבת הדואר לחיפוש נקבעת לפי user_id שמגיע מהדפדפן ולא מהטוקן.',
            'מצאו את ה-id של חשבון הצוות (support/admin) דרך /api/search, שנו את user_id בבקשת החיפוש אליו, וחפשו מונח כללי כמו "קוד" או "גיבוי".'
        ],
        flag: 'FLAG{1d0r_v14_cl13nt_c0ntr0ll3d_us3r_1d}'
    },
    {
        id: 'unbounded-avatar',
        title: 'תמונה גדולה מדי',
        category: 'API4:2023 Unrestricted Resource Consumption',
        owner: 'איתמר',
        difficulty: 'בינוני',
        description: 'האתר מצייר לכם אווטאר גאומטרי באחד משלושה גדלים. השרת מצייר כל פיקסל בעצמו – כמה עבודה אפשר להטיל עליו בבקשה אחת?',
        hints: [
            'צרו אווטאר והסתכלו בלשונית Network. מי קובע את הגודל – השרת או הדפדפן?',
            'שלחו את הבקשה ל-Burp Repeater עם גודל שלא מופיע ברשימה, והשוו את זמני התגובה.',
            'הזיכרון גדל לפי הגודל בריבוע (size × size × 4 בתים). הגדילו את size עד שהשרת חורג ממכסת הזיכרון שלו.'
        ],
        flag: 'FLAG{n0_l1m1t_n0_m3m0ry_l3ft}'
    },
    {
        id: 'bfla-announcement',
        title: 'הודעה מההנהלה',
        category: 'API5:2023 Broken Function Level Authorization',
        owner: 'איתמר',
        difficulty: 'בינוני',
        description: 'מנהלי האתר יכולים לפרסם הודעת מערכת שמופיעה לכולם בראש הפיד. לכם אין כפתור כזה. האם אתם צריכים אותו?',
        hints: [
            'הקוד של app.js נשלח לכל המשתמשים, גם החלקים שמיועדים רק למנהלים. חפשו בו admin.',
            'מצאתם את הפונקציה שמפרסמת הודעת מערכת? שימו לב לכתובת, ל-method ולכותרת Authorization שהיא שולחת.',
            'שלחו POST ל-/api/admin/announcement עם הטוקן הרגיל שלכם. השרת בודק שאתם מחוברים – אבל האם הוא בודק את ה-role?'
        ],
        flag: 'FLAG{4dm1n_funct10n_n0_4dm1n_r0l3}'
    },

    // ===================== אדוה =====================
    {
        id: 'exposed-backup',
        title: 'תיקייה ששכחו למחוק',
        category: 'A02:2025 Security Misconfiguration',
        owner: 'אדוה',
        difficulty: 'קל',
        description: 'לפני העלייה לאוויר מישהו גיבה את קובצי ההגדרות "רק לרגע". האם התיקייה הזו עדיין פתוחה לכולם?',
        hints: [
            'מפתחים משאירים לפעמים הערות בקוד ה-HTML. לחצו Ctrl+U וקראו את מקור הדף.',
            'גלשו לכתובת שמוזכרת בהערה. מה השרת מציג כשאין בתיקייה דף ראשי?',
            'רשימת הקבצים פתוחה (Directory Listing). עברו על הקבצים וחפשו את קובץ ההגדרות.'
        ],
        flag: 'FLAG{b4ckup_f0ld3r_l3ft_0p3n}'
    },
    {
        id: 'weak-hash-vault',
        title: 'הכספת של הצוות',
        category: 'A04:2025 Cryptographic Failures',
        owner: 'אדוה',
        difficulty: 'בינוני',
        description: 'כספת הצוות מוגנת בסיסמה, והשרת "לא שומר אותה" – רק את ה-hash שלה. האם זה באמת מספיק?',
        hints: [
            'לחצו על "הצג פרטי כספת" והסתכלו בתגובה של /api/vault בלשונית Network.',
            'מחרוזת של 32 תווים הקסדצימליים, בלי salt. איזה אלגוריתם מייצר אותה?',
            'פצחו את ה-MD5 עם hashcat -m 0 והמילון rockyou.txt, ופתחו את הכספת עם הסיסמה.'
        ],
        flag: 'FLAG{uns4lt3d_md5_1s_n0t_3ncrypt10n}'
    },
    {
        id: 'silent-bruteforce',
        title: 'אף אחד לא שם לב',
        category: 'A09:2025 Security Logging and Alerting Failures',
        owner: 'אדוה',
        difficulty: 'בינוני',
        description: 'יש כניסת חירום עם קוד בן 3 ספרות, ויומן אבטחה שאמור לתעד מה קורה. כמה ניסיונות כושלים אפשר לבצע בלי שמישהו ידע?',
        hints: [
            'נסו קוד שגוי כמה פעמים ואז לחצו על "יומן אבטחה". מה מופיע שם, ומה חסר?',
            'אין תיעוד, אין התראה ואין חסימה. הקוד הוא בין 000 ל-999.',
            'שלחו את POST /api/emergency-access ל-Burp Intruder ורוצו על כל הקודים. הדגל ניתן אחרי לפחות 20 ניסיונות כושלים וניסיון מוצלח.'
        ],
        flag: 'FLAG{n0_l0gs_n0_4l3rts_n0_clu3}'
    },
    {
        id: 'verbose-errors',
        title: 'שגיאה שמדברת יותר מדי',
        category: 'API8:2023 Security Misconfiguration',
        owner: 'אדוה',
        difficulty: 'קל',
        description: 'אפשר לייצא את הפיד בכמה פורמטים. מה קורה כשמבקשים משהו שהשרת לא מכיר?',
        hints: [
            'לחצו על "ייצא פיד" והסתכלו בלשונית Network על הפרמטר format.',
            'שלחו ערך אחר ל-format (ב-Burp Repeater או דרך ה-Console), עם אותה כותרת Authorization.',
            'השרת נשאר במצב debug. קראו את כל ה-JSON של השגיאה, לא רק את השדה error.'
        ],
        flag: 'FLAG{d3bug_m0d3_1n_pr0duct10n}'
    },
    {
        id: 'old-api-version',
        title: 'הגרסה הישנה',
        category: 'API9:2023 Improper Inventory Management',
        owner: 'אדוה',
        difficulty: 'בינוני',
        description: 'האתר מציג את מספר החברים דרך גרסה חדשה של ה-API. מה קרה לגרסה הקודמת?',
        hints: [
            'פתחו את לשונית Network וטענו את הפרופיל. שימו לב לכתובת של בקשת הסטטיסטיקה.',
            'הכתובת מכילה v2. אם יש גרסה 2, כנראה הייתה גם גרסה 1.',
            'גלשו ל-/api/v1/stats והשוו את התגובה לזו של v2.'
        ],
        flag: 'FLAG{v1_w4s_n3v3r_r3t1r3d}'
    }
];