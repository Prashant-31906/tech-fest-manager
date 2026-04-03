const mongoose = require('mongoose');

const festSchema = new mongoose.Schema({
    festName: { type: String, required: true },
    description: String,
    festId: { type: String, unique: true, required: true }, // Unique 6-digit ID
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, // Jisne banaya
    members: [{
        user: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        role: { type: String, default: 'student' } // student, registration, etc.
    }],
    createdAt: { type: Date, default: Date.now }
});

module.exports = mongoose.model('Fest', festSchema);