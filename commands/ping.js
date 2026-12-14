
export default {
  name: 'ping',
  description: 'فحص حالة البوت',
  async execute(sock, msg, { jid }) {
    await sock.sendMessage(jid, { text: 'شغال يا بطل ✅' }, { quoted: msg });
  }
};
