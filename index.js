import makeWASocket, { useMultiFileAuthState, DisconnectReason } from '@whiskeysockets/baileys';
import pino from 'pino';

process.on('uncaughtException', (err) => {
  console.log('Uncaught Exception:', err?.message || err);
});

process.on('unhandledRejection', (err) => {
  console.log('Unhandled Rejection:', err?.message || err);
});

const PREFIX = '.';
// ضع الرقم الدولي بدون (+) أو مسافات أو أصفار بادئة، مثال: '22212345678'
const PHONE_NUMBER = '22230471912';

async function startBot() {
  const { state, saveCreds } = await useMultiFileAuthState('./auth_session');

  const sock = makeWASocket({
    auth: state,
    logger: pino({ level: 'silent' }),
    printQRInTerminal: false,
    browser: ['Ubuntu', 'Chrome', '20.0.04']
  });

  sock.ev.on('creds.update', saveCreds);

  if (!sock.authState.creds.registered) {
    setTimeout(async () => {
      try {
        const cleanNumber = PHONE_NUMBER.replace(/[^0-9]/g, '');
        if (!cleanNumber || cleanNumber.length < 7) {
          console.log('⚠️ الرجاء تعديل PHONE_NUMBER في index.js إلى رقم صحيح بالصيغة الدولية.');
          return;
        }
        const code = await sock.requestPairingCode(cleanNumber);
        console.log('====================================');
        console.log('كود الربط (Pairing Code):', code);
        console.log('====================================');
      } catch (err) {
        console.log('تعذر طلب كود الربط:', err?.message || err);
      }
    }, 3000);
  }

  sock.ev.on('connection.update', ({ connection, lastDisconnect }) => {
    if (connection === 'close') {
      const statusCode = lastDisconnect?.error?.output?.statusCode;
      if (statusCode !== DisconnectReason.loggedOut) {
        setTimeout(() => startBot(), 5000);
      } else {
        console.log('تم تسجيل الخروج من الجلسة.');
      }
    } else if (connection === 'open') {
      console.log('Bot is online!');
    }
  });

  sock.ev.on('messages.upsert', async ({ messages, type }) => {
    if (type !== 'notify') return;
    const msg = messages[0];
    if (!msg.message || msg.key.fromMe) return;

    const jid = msg.key.remoteJid;
    const senderName = msg.pushName || 'مستخدم';
    const text =
      msg.message.conversation ||
      msg.message.extendedTextMessage?.text ||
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
