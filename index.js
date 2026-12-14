import fs from 'fs';
import path from 'path';
import http from 'http';
import { pathToFileURL } from 'url';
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

const PREFIX = (process.env.PREFIX || '.').trim();
const DEFAULT_PHONE_NUMBER = '22230471912';
const COMMANDS_DIR = path.resolve('./commands');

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

function extractMessageText(msg) {
  const m = msg?.message;
  if (!m) return '';
  return (
    m.conversation ||
    m.extendedTextMessage?.text ||
    m.imageMessage?.caption ||
    m.videoMessage?.caption ||
    ''
  );
}

// تحميل جميع ملفات الأوامر من مجلد commands
async function loadCommands() {
  const commands = new Map();

  if (!fs.existsSync(COMMANDS_DIR)) {
    fs.mkdirSync(COMMANDS_DIR, { recursive: true });
    console.log('تم إنشاء مجلد commands تلقائياً.');
    return commands;
  }

  const files = fs
    .readdirSync(COMMANDS_DIR)
    .filter((file) => file.endsWith('.js'));

  for (const file of files) {
    const filePath = path.join(COMMANDS_DIR, file);
    const fileUrl = `${pathToFileURL(filePath).href}?update=${Date.now()}`;
    const mod = await import(fileUrl);
    const cmd = mod.default;

    if (cmd?.name && typeof cmd?.execute === 'function') {
      commands.set(cmd.name.toLowerCase(), cmd);
      console.log(`تم تحميل الأمر: ${PREFIX}${cmd.name} (${file})`);
    }
  }

  return commands;
}

let pairingRequested = false;
let pairingBlocked = false;

async function startBot() {
  const commands = await loadCommands();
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
            console.log('⏳ تم إيقاف طلب الكود مؤقتاً بسبب rate-overlimit.');
          } else {
            pairingRequested = false;
          }
        }
      }, 3000);
    }

    if (connection === 'close') {
      const statusCode = lastDisconnect?.error?.output?.statusCode;
      console.log('حالة انقطاع الاتصال:', statusCode || 'غير معروف');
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

    const text = extractMessageText(msg).trim();
    if (!PREFIX || !text.startsWith(PREFIX)) return;

    const afterPrefix = text.slice(PREFIX.length).trim();
    if (!afterPrefix) return;

    const parts = afterPrefix.split(/\s+/);
    const commandName = parts[0].toLowerCase();
    const args = parts.slice(1);

    const cmd = commands.get(commandName);
    if (!cmd) return;

    const jid = msg.key.remoteJid;
    const senderName = msg.pushName || 'مستخدم';

    try {
      console.log(`تنفيذ الأمر [${PREFIX}${commandName}] من: ${jid}`);
      await cmd.execute(sock, msg, {
        jid,
        senderName,
        args,
        prefix: PREFIX,
        commands
      });
    } catch (err) {
      console.log(`خطأ أثناء تنفيذ الأمر [${commandName}]:`, err?.message || err);
    }
  });
}

startBot();
