export default {
  name: 'ساي',
  description: 'تكرار النص',
  async execute(sock, msg, { jid, args, prefix }) {
    const replyText = args.join(' ').trim();
    if (!replyText) {
      await sock.sendMessage(
        jid,
        { text: `اكتب نص بعد الأمر، مثال: ${prefix}say أهلاً` },
        { quoted: msg }
      );
      return;
    }
    await sock.sendMessage(jid, { text: replyText }, { quoted: msg });
  }
};
