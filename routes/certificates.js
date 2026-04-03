const express = require('express');
const router = express.Router();
const multer = require('multer');
const nodemailer = require('nodemailer');
const csv = require('csv-parser');
const { createCanvas, loadImage } = require('canvas');
const { ensureAuth } = require('../middleware/auth');

const upload = multer({ storage: multer.memoryStorage() });

// 🔥 JADU: 3 Second Delay Function taaki Gmail block na maare
const delay = (ms) => new Promise(resolve => setTimeout(resolve, ms));

// @desc    Show Certificate Editor
router.get('/editor', ensureAuth, (req, res) => {
    if(req.user.role !== 'core' && req.user.role !== 'certificate') {
        return res.status(403).send("Permission Denied!");
    }
    res.render('dashboards/cert_editor', { user: req.user });
});

// @desc    Process Bulk Certificates & Email using GMAIL
router.post('/generate', ensureAuth, upload.fields([{ name: 'template', maxCount: 1 }, { name: 'csvfile', maxCount: 1 }]), async (req, res) => {
    
    // HTTP STREAMING HEADERS for Live Progress Bar
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Transfer-Encoding', 'chunked');

    try {
        if(req.user.role !== 'core' && req.user.role !== 'certificate') {
            res.write(JSON.stringify({ type: 'error', msg: 'Permission Denied' }) + '\n');
            return res.end();
        }

        if (!req.files['template'] || !req.files['csvfile']) {
            res.write(JSON.stringify({ type: 'error', msg: 'Files missing' }) + '\n');
            return res.end();
        }

        const templateBuffer = req.files['template'][0].buffer;
        const csvString = req.files['csvfile'][0].buffer.toString('utf8');
        const config = JSON.parse(req.body.config);

        // 🔥 GMAIL TRANSPORTER WAPAS AAGAYA 🔥
        const transporter = nodemailer.createTransport({
            service: 'gmail',
            auth: { 
                user: process.env.EMAIL_USER, // Apna official/fest wala Gmail daal
                pass: process.env.EMAIL_PASS  // Gmail ka 16-digit APP PASSWORD daal
            }
        });

        const participants = [];
        const parser = require('stream').Readable.from(csvString);
        
        // Smart CSV Parsing (Ignores spaces and cases)
        parser.pipe(csv({
            mapHeaders: ({ header }) => header.trim()
        }))
            .on('data', (data) => {
                const emailKey = Object.keys(data).find(k => k.toLowerCase() === 'email');
                const nameKey = Object.keys(data).find(k => k.toLowerCase() === 'name');

                if (emailKey && data[emailKey] && data[emailKey].trim() !== '') {
                    data.Email = data[emailKey].trim(); 
                    if (nameKey) data.Name = data[nameKey].trim(); 
                    participants.push(data);
                }
            })
            .on('end', async () => {
                
                if (participants.length === 0) {
                    res.write(JSON.stringify({ type: 'error', msg: 'CSV mein valid "Email" column nahi mila!' }) + '\n');
                    return res.end();
                }

                // Signal 1: Start Processing
                res.write(JSON.stringify({ type: 'start', total: participants.length }) + '\n');

                const baseImage = await loadImage(templateBuffer);
                let sentCount = 0;

                for (let person of participants) {
                    const canvas = createCanvas(baseImage.width, baseImage.height);
                    const ctx = canvas.getContext('2d');
                    ctx.drawImage(baseImage, 0, 0, canvas.width, canvas.height);

                    config.forEach(el => {
                        const colKey = Object.keys(person).find(k => k.toLowerCase() === el.key.toLowerCase());
                        let text = colKey ? person[colKey] : ''; 
                        
                        ctx.font = `bold ${el.size}px ${el.font || 'Arial'}`;
                        ctx.fillStyle = el.color;
                        ctx.textAlign = "center";
                        ctx.fillText(text, el.x, el.y);
                    });

                    const certBuffer = canvas.toBuffer('image/png');
                    const participantName = person.Name || 'Participant';

                    try {
                        await transporter.sendMail({
                            from: `"Xenathon 2k26" <${process.env.EMAIL_USER}>`,
                            to: person.Email,
                            subject: `Certificate of Participation - Xenathon 2k26`,
                            html: `<p>Hi ${participantName},</p><p>Congratulations! Please find your official certificate attached below.</p><p>Regards,<br>Core Committee</p>`,
                            attachments: [{ filename: `${participantName}_Certificate.png`, content: certBuffer }]
                        });
                        
                        sentCount++;
                        
                        // Signal 2: Progress Update
                        res.write(JSON.stringify({ type: 'progress', sent: sentCount, email: person.Email }) + '\n');
                        
                    } catch (mailErr) {
                        console.error(`❌ Failed to send to ${person.Email}. Reason:`, mailErr.message);
                    }
                    
                    // 🔥 GMAIL SAVER: 3 second ka rest har email ke baad
                    await delay(3000); 
                }
                
                // Signal 3: Job Complete
                res.write(JSON.stringify({ type: 'complete', totalSent: sentCount }) + '\n');
                res.end(); 
            });
    } catch (err) { 
        res.write(JSON.stringify({ type: 'error', msg: 'Server Error occurred' }) + '\n');
        res.end();
    }
});

module.exports = router;