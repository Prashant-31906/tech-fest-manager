const mongoose = require('mongoose');

const registrationSchema = new mongoose.Schema({
    festId: { type: String, required: true },
    eventId: { type: mongoose.Schema.Types.ObjectId, ref: 'Event', required: true },
    teamName: { type: String, required: true },
    teamCode: { type: String, unique: true }, 
    
    // NAYE FIELDS 🔥
    college: { type: String, required: true },
    phone: { type: String, required: true },

    participantCount: { type: Number, required: true, default: 1 }, 
    participants: [{
        name: String,
        email: String,
        isClaimed: { type: Boolean, default: false },
        qrToken: String,
        isCheckedIn: { type: Boolean, default: false }
    }],

    amount: { type: Number, required: true },
    orderId: { type: String },
    paymentId: { type: String }, 
    paymentStatus: { type: String, default: 'pending' }, 
    createdAt: { type: Date, default: Date.now }
});

module.exports = mongoose.model('Registration', registrationSchema);