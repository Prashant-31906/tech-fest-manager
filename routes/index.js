const express = require("express");
const router = express.Router();
const { ensureAuth } = require("../middleware/auth");
const Fest = require("../models/Fest");
const Event = require("../models/Event");
const Registration = require("../models/Registration");
const Razorpay = require("razorpay");
const crypto = require("crypto");

const razorpay = new Razorpay({
  key_id: process.env.RAZORPAY_KEY_ID,
  key_secret: process.env.RAZORPAY_KEY_SECRET,
});

router.get("/", (req, res) => {
  if (req.isAuthenticated()) return res.redirect("/dashboard");
  res.render("index");
});

router.get('/dashboard', ensureAuth, async (req, res) => {
    try {
        if (!req.user.festId) return res.render('dashboards/join_create', { user: req.user });
        const fest = await Fest.findOne({ festId: req.user.festId });
        
        let totalRevenue = 0, totalParticipants = 0, recentRegs = [], chartLabels = [], chartData = [];   

        if (req.user.role === 'core' || req.user.role === 'registration') {
            const registrations = await Registration.find({ festId: req.user.festId, paymentStatus: 'success' }).sort({ createdAt: -1 }).populate('eventId');
            const revenueMap = {};
            registrations.forEach(reg => {
                totalRevenue += (reg.amount || 0);
                totalParticipants += (reg.participantCount || 1);
                if(reg.eventId && reg.eventId.title) revenueMap[reg.eventId.title] = (revenueMap[reg.eventId.title] || 0) + (reg.amount || 0);
            });
            chartLabels = Object.keys(revenueMap); chartData = Object.values(revenueMap);
            recentRegs = registrations.slice(0, 5); 
        }
        
        // JADU FIX: Yahan 'certificate' role ko map kar diya seedha cert_editor par!
        const roleViews = { 
            core: 'dashboards/core_dash', 
            registration: 'dashboards/reg_dash', 
            certificate: 'dashboards/cert_editor', // Cert Manager seedha editor pe jayega
            student: 'dashboards/student_dash' 
        };
        
        res.render(roleViews[req.user.role] || 'dashboards/student_dash', { 
            user: req.user, fest, totalRevenue, totalParticipants, recentRegs,
            chartLabels: JSON.stringify(chartLabels), chartData: JSON.stringify(chartData)      
        });
    } catch (err) { res.redirect('/'); }
});

router.get("/register/:festId", async (req, res) => {
  try {
    const festId = req.params.festId.toUpperCase();
    const fest = await Fest.findOne({ festId });
    if (!fest) return res.status(404).send("Fest exist nahi karta.");
    const events = await Event.find({ festId });
    res.render("public/registration_form", { fest, events });
  } catch (err) {
    res.status(500).send("Form load error.");
  }
});

// JADU: The Custom Pricing Engine for Public Users
router.post("/create-order", async (req, res) => {
  try {
    const { eventId, participantCount, tlName } = req.body;
    const event = await Event.findById(eventId);
    if (!event) return res.status(404).json({ error: "Event not found" });

    const count = Math.min(parseInt(participantCount) || 1, 5);

    // Dynamic Pricing Check
    let finalAmount = 0;
    if (event.pricingType === "team_tiers") {
      if (count <= event.tier1Max) finalAmount = event.tier1Price;
      else finalAmount = event.tier2Price;
    } else {
      finalAmount = event.price * count;
    }

    // Prevent 0 Rupee orders for Razorpay
    if (finalAmount <= 0)
      return res.status(400).json({ error: "Amount cannot be zero." });

    const order = await razorpay.orders.create({
      amount: finalAmount * 100,
      currency: "INR",
      receipt: `rcpt_${Date.now()}`,
      notes: {
        festName: "Xenathon 2k26",
        event: event.title,
        teamLeader: tlName,
      },
    });
    res.json({ order, finalAmount });
  } catch (err) {
    res.status(500).send("Order creation failed!");
  }
});

router.post("/verify-payment", async (req, res) => {
  try {
    const {
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature,
      regData,
    } = req.body;
    const sign = razorpay_order_id + "|" + razorpay_payment_id;
    const expectedSign = crypto
      .createHmac("sha256", process.env.RAZORPAY_KEY_SECRET)
      .update(sign.toString())
      .digest("hex");

    if (razorpay_signature === expectedSign) {
      const teamPrefix = regData.teamName
        .substring(0, 3)
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, "X");
      const teamCode = `${teamPrefix}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
      let allParticipants = [
        {
          name: regData.tl_name,
          email: regData.email,
          isClaimed: false,
          qrToken: `TKT-${crypto.randomBytes(4).toString("hex").toUpperCase()}`,
        },
      ];

      if (regData.otherMembers) {
        const membersList = regData.otherMembers.split(",");
        const maxAllowedExtra = Math.min(
          (parseInt(regData.participantCount) || 1) - 1,
          4,
        );
        let addedCount = 0;
        membersList.forEach((m) => {
          if (m.trim() && addedCount < maxAllowedExtra) {
            allParticipants.push({
              name: m.trim(),
              isClaimed: false,
              qrToken: `TKT-${crypto.randomBytes(4).toString("hex").toUpperCase()}`,
            });
            addedCount++;
          }
        });
      }

      const newReg = new Registration({
        festId: regData.festId,
        eventId: regData.eventId,
        teamName: regData.teamName,
        teamCode,
        college: regData.college,
        phone: regData.phone,
        participantCount: allParticipants.length,
        amount: regData.amount,
        paymentStatus: "success",
        orderId: razorpay_order_id,
        paymentId: razorpay_payment_id,
        participants: allParticipants,
      });
      await newReg.save();
      res.json({ success: true, teamCode });
    } else {
      res.status(400).json({ success: false });
    }
  } catch (err) {
    res.status(500).json({ success: false });
  }
});

router.get("/success", async (req, res) => {
  try {
    const reg = await Registration.findOne({
      teamCode: req.query.code,
    }).populate("eventId");
    if (!reg) return res.redirect("/");
    res.render("public/success", { reg });
  } catch (err) {
    res.redirect("/");
  }
});

router.get("/claim/:teamCode", async (req, res) => {
  try {
    const reg = await Registration.findOne({
      teamCode: req.params.teamCode,
    }).populate("eventId");
    if (!reg) return res.status(404).send("Invalid Team Code!");
    res.render("public/claim_form", { reg });
  } catch (err) {
    res.status(500).send("Error");
  }
});

router.post("/claim/:teamCode", async (req, res) => {
  try {
    const reg = await Registration.findOne({ teamCode: req.params.teamCode });
    const participant = reg.participants.id(req.body.participantId);
    if (participant.isClaimed)
      return res.json({
        success: true,
        ticketId: participant.qrToken,
        name: participant.name,
      });

    participant.email = req.body.email;
    participant.isClaimed = true;
    participant.qrToken = `TKT-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
    await reg.save();
    res.json({
      success: true,
      ticketId: participant.qrToken,
      name: participant.name,
    });
  } catch (err) {
    res.status(500).json({ success: false });
  }
});

module.exports = router;
