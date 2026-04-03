const express = require("express");
const router = express.Router();
const Fest = require("../models/Fest");
const User = require("../models/user");
const Event = require("../models/Event");
const Registration = require("../models/Registration");
const crypto = require("crypto");
const Razorpay = require("razorpay");
const { ensureAuth } = require("../middleware/auth");

const razorpay = new Razorpay({
  key_id: process.env.RAZORPAY_KEY_ID,
  key_secret: process.env.RAZORPAY_KEY_SECRET,
});

function normalizeCollegeName(name) {
  if (!name) return "Unknown";
  let cleanName = name.toLowerCase().replace(/[^a-z0-9]/g, "");
  if (cleanName.includes("mru") || cleanName.includes("manavrachna"))
    return "Manav Rachna University";
  if (cleanName.includes("lingaya") || cleanName.includes("lu"))
    return "Lingayas Vidyapeeth";
  if (cleanName.includes("mriirs")) return "MRIIRS";
  return name.trim();
}

// ==========================================
// 1. FEST & TEAM MANAGEMENT
// ==========================================
router.post("/create", async (req, res) => {
  try {
    const { festName, description } = req.body;
    const festId = crypto.randomBytes(3).toString("hex").toUpperCase();
    await Fest.create({
      festName,
      description,
      festId,
      owner: req.user._id,
      members: [{ user: req.user._id, role: "core" }],
    });
    await User.findByIdAndUpdate(req.user._id, {
      festId: festId,
      role: "core",
    });
    res.redirect("/dashboard");
  } catch (err) {
    res.render("error/500");
  }
});

router.post("/join", async (req, res) => {
  try {
    const fest = await Fest.findOne({ festId: req.body.festId });
    if (!fest) return res.render("dashboard", { error: "Invalid Fest ID" });
    const alreadyMember = fest.members.find(
      (m) => m.user.toString() === req.user._id.toString(),
    );
    if (!alreadyMember) {
      fest.members.push({ user: req.user._id, role: "student" });
      await fest.save();
    }
    await User.findByIdAndUpdate(req.user._id, {
      festId: req.body.festId,
      role: "student",
    });
    res.redirect("/dashboard");
  } catch (err) {
    res.redirect("/dashboard");
  }
});

// @desc    Manage Users Page
router.get('/manage-users', ensureAuth, async (req, res) => {
    try {
        const fest = await Fest.findOne({ festId: req.user.festId }).populate('members.user');
        if (!fest) return res.redirect('/dashboard');
        res.render('dashboards/manage_users', { user: req.user, fest, members: fest.members });
    } catch (err) { res.status(500).send("Server Error"); }
});

// @desc    Update Member Role (Now supports Certificate role)
router.post('/members/update-role/:id', ensureAuth, async (req, res) => {
    try {
        if (req.user.role !== 'core') return res.status(403).send("Sirf Core Team roles badal sakti hai!");
        
        const { newRole } = req.body; 
        
        // 1. User collection update
        await User.findByIdAndUpdate(req.params.id, { $set: { role: newRole } });
        
        // 2. Fest collection update (for consistency)
        await Fest.updateOne(
            { festId: req.user.festId, "members.user": req.params.id },
            { $set: { "members.$.role": newRole } }
        );

        res.redirect('/fest/manage-users'); 
    } catch (err) {
        console.error(err);
        res.status(500).send("Role update fail ho gaya Prashant bhai!");
    }
});

// ==========================================
// 2. EVENT MANAGEMENT (WITH CUSTOM PRICING)
// ==========================================
// @desc    Events Management
router.get('/events', ensureAuth, async (req, res) => {
    try {
        if (req.user.role !== 'core') return res.status(403).send("Access Denied");
        const events = await Event.find({ festId: req.user.festId }).sort({ day: 1 });
        res.render('dashboards/manage_events', { user: req.user, events });
    } catch (err) { res.status(500).send("Server Error"); }
});

// 🔥 YE WALA ROUTE MISSING HAI PAKKA!
// Iska kaam hai Modal ke liye data bhejna
router.get('/events/:id', ensureAuth, async (req, res) => {
    try {
        const event = await Event.findById(req.params.id);
        if (!event) return res.status(404).json({ msg: "Event nahi mila" });
        
        // Data JSON format mein bhejo
        res.json(event);
    } catch (err) {
        console.error("GET Error:", err);
        res.status(500).json({ msg: "Server side locha" });
    }
});

router.post("/events/add", ensureAuth, async (req, res) => {
  try {
    const {
      title,
      description,
      pricingType,
      price,
      tier1Max,
      tier1Price,
      tier2Price,
      day,
      type,
      maxParticipants,
    } = req.body;
    await Event.create({
      festId: req.user.festId,
      title,
      description,
      day,
      type,
      pricingType: pricingType || "per_head",
      price: price || 0,
      tier1Max: tier1Max || 3,
      tier1Price: tier1Price || 0,
      tier2Price: tier2Price || 0,
      maxParticipants: type === "solo" ? 1 : maxParticipants,
    });
    res.redirect("/fest/events");
  } catch (err) {
    res.status(500).send("Error creating event.");
  }
});

// @desc    Update Event Details
// 2. POST Route: Update Event Logic
router.post('/events/edit/:id', ensureAuth, async (req, res) => {
    try {
        if (req.user.role !== 'core') return res.status(403).send("Access Denied");

        const { title, type, maxParticipants, pricingType, price, tier1Max, tier1Price, tier2Price } = req.body;
        
        await Event.findByIdAndUpdate(req.params.id, {
            title: title.trim(),
            type,
            maxParticipants: type === 'solo' ? 1 : Number(maxParticipants),
            pricingType,
            price: pricingType === 'per_head' ? Number(price) : null,
            tier1Max: pricingType === 'team_tiers' ? Number(tier1Max) : null,
            tier1Price: pricingType === 'team_tiers' ? Number(tier1Price) : null,
            tier2Price: pricingType === 'team_tiers' ? Number(tier2Price) : null
        });

        // 🔥 FIXED REDIRECT: Redirecting to the correct list page
        res.redirect('/fest/events'); 
        
    } catch (err) {
        console.error(err);
        res.status(500).send("Update fail ho gaya lala!");
    }
});

router.post("/events/delete/:id", ensureAuth, async (req, res) => {
  try {
    await Event.findByIdAndDelete(req.params.id);
    res.redirect("/fest/events");
  } catch (err) {
    res.status(500).send("Delete failed!");
  }
});

// ==========================================
// 3. PRE-REGISTRATION DESK
// ==========================================
router.get("/all-registrations", ensureAuth, async (req, res) => {
  try {
    if (req.user.role !== "core" && req.user.role !== "registration")
      return res.status(403).send("Access Denied");
    const regs = await Registration.find({
      festId: req.user.festId,
      paymentStatus: "success",
    })
      .populate("eventId")
      .sort({ createdAt: -1 });

    let totalRevenue = 0,
      totalParticipants = 0,
      checkedInCount = 0;
    const uniqueColleges = new Set();

    regs.forEach((r) => {
      totalRevenue += r.amount;
      totalParticipants += r.participantCount;
      if (r.college) uniqueColleges.add(normalizeCollegeName(r.college));
      r.participants.forEach((p) => {
        if (p.isCheckedIn) checkedInCount++;
      });
    });

    res.render("dashboards/all_registrations", {
      user: req.user,
      regs,
      totalRevenue,
      totalParticipants,
      checkedInCount,
      totalColleges: uniqueColleges.size,
    });
  } catch (err) {
    res.status(500).send("Server Error");
  }
});

router.post("/edit-registration/:id", ensureAuth, async (req, res) => {
  try {
    const { email, phone, college, participantNames } = req.body;
    const reg = await Registration.findById(req.params.id);
    reg.college = college;
    reg.phone = phone;
    const namesArray = Array.isArray(participantNames)
      ? participantNames
      : [participantNames];
    namesArray.forEach((newName, index) => {
      if (reg.participants[index]) reg.participants[index].name = newName;
    });
    if (reg.participants.length > 0) reg.participants[0].email = email;
    await reg.save();
    res.redirect("/fest/all-registrations");
  } catch (err) {
    res.status(500).send("Update Failed");
  }
});

// ==========================================
// 4. ON-SPOT REGISTRATION DESK
// ==========================================
router.get("/onspot-registrations", ensureAuth, async (req, res) => {
  try {
    if (req.user.role !== "core" && req.user.role !== "registration")
      return res.status(403).send("Access Denied");
    const regs = await Registration.find({
      festId: req.user.festId,
      paymentId: { $regex: /^ONSPOT/ },
    })
      .populate("eventId")
      .sort({ createdAt: -1 });
    let totalRevenue = 0,
      totalParticipants = 0,
      checkedInCount = 0;
    const uniqueColleges = new Set();
    regs.forEach((r) => {
      totalRevenue += r.amount;
      totalParticipants += r.participantCount;
      if (r.college) uniqueColleges.add(normalizeCollegeName(r.college));
      r.participants.forEach((p) => {
        if (p.isCheckedIn) checkedInCount++;
      });
    });
    res.render("dashboards/onspot_all", {
      user: req.user,
      regs,
      totalRevenue,
      totalParticipants,
      checkedInCount,
      totalColleges: uniqueColleges.size,
    });
  } catch (err) {
    res.status(500).send("On-Spot Error");
  }
});

router.get("/onspot-desk", ensureAuth, async (req, res) => {
  if (req.user.role !== "core" && req.user.role !== "registration")
    return res.status(403).send("Denied");
  const events = await Event.find({ festId: req.user.festId });
  res.render("dashboards/onspot_desk", { user: req.user, events });
});

router.post("/onspot-create-order", ensureAuth, async (req, res) => {
  try {
    const { eventId, participantCount } = req.body;
    const event = await Event.findById(eventId);
    if (!event) return res.status(404).json({ error: "Event not found" });

    const count = Math.min(parseInt(participantCount) || 1, 5);

    // JADU: BACKEND CALCULATION FOR RAZORPAY
    let finalAmount = 0;
    if (event.pricingType === "team_tiers") {
      if (count <= event.tier1Max) finalAmount = event.tier1Price;
      else finalAmount = event.tier2Price;
    } else {
      finalAmount = event.price * count;
    }

    const order = await razorpay.orders.create({
      amount: finalAmount * 100,
      currency: "INR",
      receipt: `desk_${Date.now()}`,
      notes: { type: "On-Spot Registration", fest: "Xenontech 2k26" },
    });
    res.json({ order, finalAmount });
  } catch (err) {
    res.status(500).json({ error: "Razorpay Order Fail" });
  }
});

router.post("/onspot-verify-save", ensureAuth, async (req, res) => {
  try {
    const {
      paymentMode,
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature,
      regData,
    } = req.body;
    if (paymentMode === "RAZORPAY") {
      const sign = razorpay_order_id + "|" + razorpay_payment_id;
      const expectedSign = crypto
        .createHmac("sha256", process.env.RAZORPAY_KEY_SECRET)
        .update(sign.toString())
        .digest("hex");
      if (razorpay_signature !== expectedSign)
        return res
          .status(400)
          .json({ success: false, msg: "Verification failed!" });
    }
    const teamCode = `ON-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
    let allParticipants = [
      {
        name: regData.tl_name,
        email: regData.email,
        isClaimed: false,
        qrToken: `TKT-${crypto.randomBytes(4).toString("hex").toUpperCase()}`,
      },
    ];
    if (regData.otherMembers) {
      const mList = regData.otherMembers.split(",");
      const maxAllowed = Math.min(
        (parseInt(regData.participantCount) || 1) - 1,
        4,
      );
      let added = 0;
      mList.forEach((m) => {
        if (m.trim() && added < maxAllowed) {
          allParticipants.push({
            name: m.trim(),
            isClaimed: false,
            qrToken: `TKT-${crypto.randomBytes(4).toString("hex").toUpperCase()}`,
          });
          added++;
        }
      });
    }
    const newReg = new Registration({
      festId: req.user.festId,
      eventId: regData.eventId,
      teamName: regData.teamName,
      teamCode,
      college: regData.college,
      phone: regData.phone,
      participantCount: allParticipants.length,
      amount: regData.amount,
      paymentStatus: "success",
      orderId: paymentMode === "CASH" ? "MANUAL_DESK" : razorpay_order_id,
      paymentId:
        paymentMode === "CASH"
          ? `ONSPOT-CASH-${Date.now()}`
          : `ONSPOT-${razorpay_payment_id}`,
      participants: allParticipants,
    });
    await newReg.save();
    res.json({ success: true, teamCode });
  } catch (err) {
    res.status(500).json({ success: false });
  }
});

// ==========================================
// 5. QR SCANNER & ANALYTICS
// ==========================================
router.get("/scanner", ensureAuth, (req, res) => {
  if (req.user.role !== "core" && req.user.role !== "registration")
    return res.status(403).send("Access Denied");
  res.render("dashboards/scanner", { user: req.user });
});

router.post("/checkin/:qrToken", ensureAuth, async (req, res) => {
  try {
    const reg = await Registration.findOne({
      "participants.qrToken": req.params.qrToken,
    }).populate("eventId");
    if (!reg)
      return res.status(404).json({ success: false, msg: "Fake QR Code!" });
    const participant = reg.participants.find(
      (p) => p.qrToken === req.params.qrToken,
    );
    if (participant.isCheckedIn)
      return res.json({
        success: true,
        alreadyCheckedIn: true,
        participant,
        team: reg.teamName,
      });
    participant.isCheckedIn = true;
    await reg.save();
    res.json({
      success: true,
      alreadyCheckedIn: false,
      participant,
      team: reg.teamName,
      event: reg.eventId.title,
    });
  } catch (err) {
    res.status(500).json({ success: false });
  }
});

router.get("/analytics", ensureAuth, async (req, res) => {
  try {
    if (req.user.role !== "core")
      return res.status(403).send("Core team access only.");
    const registrations = await Registration.find({
      festId: req.user.festId,
      paymentStatus: "success",
    }).populate("eventId");
    let totalRevenue = 0,
      totalParticipants = 0;
    const revenueByEvent = {},
      participantsByEvent = {};
    registrations.forEach((reg) => {
      totalRevenue += reg.amount || 0;
      const pCount = reg.participantCount || 1;
      totalParticipants += pCount;
      if (reg.eventId && reg.eventId.title) {
        revenueByEvent[reg.eventId.title] =
          (revenueByEvent[reg.eventId.title] || 0) + (reg.amount || 0);
        participantsByEvent[reg.eventId.title] =
          (participantsByEvent[reg.eventId.title] || 0) + pCount;
      }
    });
    res.render("dashboards/analytics", {
      user: req.user,
      totalRevenue,
      totalParticipants,
      eventLabels: JSON.stringify(Object.keys(revenueByEvent)),
      revenueData: JSON.stringify(Object.values(revenueByEvent)),
      participantData: JSON.stringify(Object.values(participantsByEvent)),
    });
  } catch (err) {
    res.status(500).send("Analytics load failed.");
  }
});

module.exports = router;
