export default {
  name: 'menu',
  description: 'عرض قائمة الأوامر',
  async execute(sock, msg, { jid, senderName, prefix }) {
    const uptimeSec = Math.floor(process.uptime());
    const mins = Math.floor(uptimeSec / 60);
    const secs = uptimeSec % 60;

    const menuText = [
      `// قائمة الأوامر`,
      `• المستخدم: ${senderName}`,
      `• البادئة: ${prefix}`,
      `• وقت التشغيل: ${mins}د ${secs}ث`,
      ``,
      `الأوامر المتاحة:`,
      `${prefix}ping - فحص حالة البوت`,
      `${prefix}menu - عرض القائمة`,
      `${prefix}say <نص> - تكرار النص`
    ].join('\n');

    await sock.sendMessage(jid, { text: menuText }, { quoted: msg });
  }
};
