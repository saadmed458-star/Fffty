import http from 'http';
import makeWASocket, {
  useMultiFileAuthState,
  DisconnectReason,
  fetchLatestBaileysVersion
} from '@whiskeysockets/baileys';
import pino from 'pino';

process.on('uncaughtException', (err) => {
  console.log('Uncaught Exception:', err?.message || err);
});

process.on('unhandledRejection', (err) => {
  console.log('Unhandled Rejection:', err?.message || err);
});

const PREFIX = '.';
// رقم احتياطي في حال لم تضف متغير PHONE_NUMBER في موقع Render
const DEFAULT_PHONE_NUMBER = '22230471912';

// تشغيل خادم HTTP خفيف لكي يلتقط Render المنفذ ولا يظهر Port scan timeout
const PORT = process.env.PORT || 3000;
http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('Bot server is running');
}).listen(PORT, () => {
  console.log(`HTTP server listening on port ${PORT}`);
});

function getTargetPhoneNumber() {
  const rawNumber = process.env.PHONE_NUMBER || DEFAULT_PHONE_NUMBER;
  return String(rawNumber).replace(/[^0-9]/g, '');
}

let pairingRequested = false;
let pairingBlocked = false;

async function startBot() {
  const { state, saveCreds } = await useMultiFileAuthState('./auth_session');
  const { version } = await fetchLatestBaileysVersion();

  const sock = makeWASocket({
    version,
    auth: state,
    logger: pino({ level: 'silent' }),
    printQRInTerminal: false,
    browser: ['Ubuntu', 'Chrome', '20.0.04'],
    syncFullHistory: false,
    markOnlineOnConnect: false
  });

  sock.ev.on('creds.update', saveCreds);

  sock.ev.on('connection.update', async ({ connection, lastDisconnect, qr }) => {
    if ((qr || connection === 'connecting') && !sock.authState.creds.registered && !pairingRequested && !pairingBlocked) {
      pairingRequested = true;
      setTimeout(async () => {
        try {
          const cleanNumber = getTargetPhoneNumber();
          if (!cleanNumber || cleanNumber.length < 7) {
            console.log('⚠️ اضبط PHONE_NUMBER في متغيرات البيئة في Render أو في DEFAULT_PHONE_NUMBER.');
            pairingRequested = false;
            return;
          }

          console.log('جاري طلب كود الربط للرقم:', cleanNumber);
          const pairingCode = await sock.requestPairingCode(cleanNumber);
          console.log('====================================');
          console.log('كود الربط (Pairing Code):', pairingCode);
          console.log('====================================');
        } catch (err) {
          const errMsg = String(err?.message || err);
          console.log('تعذر طلب كود الربط:', errMsg);
          if (errMsg.includes('rate-overlimit')) {
            pairingBlocked = true;
            console.log('⏳ تم إيقاف طلب الكود مؤقتاً بسبب rate-overlimit حتى لا يزيد التقييد. أعد النشر بعد فترة تهدئة أو جرّب رقماً آخر.');
          } else {
            pairingRequested = false;
          }
        }
      }, 3000);
    }

    if (connection === 'close') {
      const statusCode = lastDisconnect?.error?.output?.statusCode;
      if (statusCode !== DisconnectReason.loggedOut) {
        setTimeout(() => startBot(), 5000);
      } else {
        console.log('تم تسجيل الخروج من الجلسة.');
      }
    } else if (connection === 'open') {
      pairingRequested = false;
      pairingBlocked = false;
      console.log('✅ Bot is online!');
    }
  });

  sock.ev.on('messages.upsert', async ({ messages, type }) => {
    if (type !== 'notify') return;
    const msg = messages[0];
    if (!msg?.message || msg.key?.fromMe) return;

    const jid = msg.key.remoteJid;
    const senderName = msg.pushName || 'مستخدم';
    const text =
      msg.message.conversation ||
      msg.message.extendedTextMessage?.text ||
      msg.message.imageMessage?.caption ||
      '';

    if (!text.startsWith(PREFIX)) return;

    const command = text.slice(PREFIX.length).trim().split(/\s+/)[0].toLowerCase();

    if (command === 'ping') {
      await sock.sendMessage(jid, { text: 'شغال يا بطل ✅' });
    }

    if (command === 'menu') {
      const uptimeSec = Math.floor(process.uptime());
      const mins = Math.floor(uptimeSec / 60);
      const secs = uptimeSec % 60;

      const menuText = [
        `// welcome to My Bot`,
        `• المستخدم: ${senderName}`,
        `• البادئة: ${PREFIX}`,
        `• وقت التشغيل: ${mins}د ${secs}ث`,
        ``,
        `جرب تكتب: ${PREFIX}ping`
      ].join('\n');

      await sock.sendMessage(jid, { text: menuText });
    }
  });
}

startBot();
