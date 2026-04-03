const GoogleStrategy = require('passport-google-oauth20').Strategy;
const User = require('../models/user');

module.exports = function(passport) {
    passport.use(new GoogleStrategy({
        clientID: process.env.GOOGLE_CLIENT_ID,
        clientSecret: process.env.GOOGLE_CLIENT_SECRET,
        callbackURL: '/auth/google/callback'
    },
    async (accessToken, refreshToken, profile, done) => {
        const email = profile.emails[0].value;

        // --- DOMAIN RESTRICTION ---
        // Yahan tum apna college domain daal do
        if (!email.endsWith('@lingayasvidyapeeth.edu.in')) {
            return done(null, false, { message: 'Only College Emails Allowed!' });
        }

        const newUser = {
            googleId: profile.id,
            displayName: profile.displayName,
            email: email,
            image: profile.photos[0].value
        };

        try {
            let user = await User.findOne({ googleId: profile.id });
            if (user) {
                done(null, user);
            } else {
                user = await User.create(newUser);
                done(null, user);
            }
        } catch (err) {
            console.error(err);
        }
    }));

    passport.serializeUser((user, done) => done(null, user.id));
    passport.deserializeUser(async (id, done) => {
        const user = await User.findById(id);
        done(null, user);
    });
};