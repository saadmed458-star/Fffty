import makeWASocket, {
  useMultiFileAuthState,
  DisconnectReason,
  fetchLatestBaileysVersion
} from '@whiskeysockets/baileys';
import pino from 'pino';

process.on('uncaughtException', (err) => {
  const msg = err?.message || String(err);
  if (msg.includes('Bad MAC') || msg.includes('decrypt') || msg.includes('decodeFrame')) {
    console.log('⚠️ خطأ تشفير مؤقت تم تجاوزه:', msg);
    return;
  }
  console.log('Uncaught Exception:', msg);
});

process.on('unhandledRejection', (err) => {
  const msg = err?.message || String(err);
  if (msg.includes('Bad MAC') || msg.includes('decrypt') || msg.includes('decodeFrame')) {
    console.log('⚠️ رفض وعد مؤقت تم تجاوزه:', msg);
    return;
  }
  console.log('Unhandled Rejection:', msg);
});

const PREFIX = '.';
// ضع الرقم الدولي بدون (+) أو مسافات أو أصفار بادئة، مثال: '22212345678'
const PHONE_NUMBER = '22230471912';

let isStarting = false;
let pairingRequested = false;

async function startBot() {
  if (isStarting) return;
  isStarting = true;

  try {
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
      if ((qr || connection === 'connecting') && !sock.authState.creds.registered && !pairingRequested) {
        pairingRequested = true;
        setTimeout(async () => {
          try {
            const cleanNumber = PHONE_NUMBER.replace(/[^0-9]/g, '');
            if (!cleanNumber || cleanNumber.length < 7) {
              console.log('⚠️ الرجاء تعديل PHONE_NUMBER في index.js إلى رقم صحيح بالصيغة الدولية.');
              return;
            }
            const code = await sock.requestPairingCode(cleanNumber);
            console.log('====================================');
            console.log('كود الربط الجديد (Pairing Code):', code);
            console.log('====================================');
          } catch (err) {
            pairingRequested = false;
            console.log('تعذر طلب كود الربط:', err?.message || err);
          }
        }, 2500);
      }

      if (connection === 'close') {
        isStarting = false;
        const statusCode = lastDisconnect?.error?.output?.statusCode;
        console.log('انقطع الاتصال، رمز الحالة:', statusCode || 'غير معروف');

        if (statusCode === DisconnectReason.loggedOut) {
          console.log('تم تسجيل الخروج من الجلسة.');
        } else {
          setTimeout(() => startBot(), 5000);
        }
      } else if (connection === 'open') {
        isStarting = false;
        pairingRequested = false;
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
  } catch (err) {
    isStarting = false;
    console.log('خطأ أثناء تشغيل البوت:', err?.message || err);
    setTimeout(() => startBot(), 5000);
  }
}

startBot();
