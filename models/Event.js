const mongoose = require('mongoose');

const eventSchema = new mongoose.Schema({
    festId: { type: String, required: true },
    title: { type: String, required: true },
    description: { type: String },
    
    // NAYA DYNAMIC PRICING ENGINE
    pricingType: { type: String, enum: ['per_head', 'team_tiers'], default: 'per_head' },
    price: { type: Number, default: 0 }, // Standard Per-Head Price
    
    tier1Max: { type: Number, default: 0 },   // e.g., Up to 3 members
    tier1Price: { type: Number, default: 0 }, // e.g., for ₹99
    tier2Price: { type: Number, default: 0 }, // e.g., for ₹149 (More than tier1Max)

    day: { type: String },
    type: { type: String, enum: ['solo', 'group'], required: true },
    maxParticipants: { type: Number, default: 1 }
}, { timestamps: true });

module.exports = mongoose.model('Event', eventSchema);