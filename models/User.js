const mongoose = require('mongoose');

const userSchema = new mongoose.Schema({
    googleId: String,
    displayName: String,
    email: { type: String, unique: true },
    image: String,
    role: { type: String, default: 'student' }, // student, core, registration, etc.
    festId: { type: String, default: null }    // Jo fest join karega uski ID
});

module.exports = mongoose.model('User', userSchema);