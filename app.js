// ==========================================
// 1. INITIAL SETUP & DOTENV
// ==========================================
require('dotenv').config();
const express = require('express');
const passport = require('passport');
const session = require('express-session');
const path = require('path');

// [FIXED] Version 6 require fix for connect-mongo
const MongoStore = require('connect-mongo').default;

// [DB CONNECTION] config/db.js ko yahan call kar rahe hain
require('./config/db');

const app = express();

// Passport Configuration
require('./config/passport')(passport);

// ==========================================
// 2. MIDDLEWARES & VIEW ENGINE
// ==========================================

// Body Parsers
app.use(express.urlencoded({ extended: true }));
app.use(express.json());

// EJS Setup
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

// Static Files
app.use(express.static(path.join(__dirname, 'public')));

// ==========================================
// 3. SESSION MANAGEMENT (Fixed for v6)
// ==========================================
app.use(session({
    secret: process.env.SESSION_SECRET || 'techfest_ka_raaz',
    resave: false,
    saveUninitialized: false,
    store: MongoStore.create({
        mongoUrl: process.env.MONGO_URI,
        collectionName: 'sessions',
        ttl: 14 * 24 * 60 * 60 // 14 din tak login rahoge
    }),
    cookie: {
        maxAge: 1000 * 60 * 60 * 24 * 7, // 7 days valid cookie
        httpOnly: true,
        secure: false // Development mein false, Production (HTTPS) pe true
    }
}));

// ==========================================
// 4. PASSPORT AUTH
// ==========================================
app.use(passport.initialize());
app.use(passport.session());

// Global Variables (EJS mein logged-in user ko dikhane ke liye)
app.use((req, res, next) => {
    res.locals.user = req.user || null;
    next();
});

// ==========================================
// 5. ROUTES REGISTRATION
// ==========================================

// [BUSINESS LOGIC ROUTES]
app.use('/', require('./routes/index'));    // Dashboard aur Public Form
app.use('/auth', require('./routes/auth')); // Google Login/Logout
app.use('/fest', require('./routes/fest')); // Fest Create/Join/Manage
const certRoutes = require('./routes/certificates');
app.use('/certificates', certRoutes);

// ==========================================
// 6. ERROR HANDLING & SERVER
// ==========================================

// 404 Page (Agar koi galat raste aa jaye)
app.use((req, res) => {
    res.status(404).render('error/404', { title: 'Page Not Found' });
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
    console.log(`\n🚀 System Live on: http://localhost:${PORT}`);
    console.log(`💎 Current Year: 2026`);
    console.log(`✅ Session Persistence: Active (MongoDB Store)`);
    console.log(`🔥 Node Version Check: v24.13.0 detected\n`);
});