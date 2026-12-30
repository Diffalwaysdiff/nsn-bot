require('dotenv').config();
const { Client, GatewayIntentBits, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const express = require('express');
const cors = require('cors');

const client = new Client({ intents: [GatewayIntentBits.Guilds] });
const app = express();
app.use(cors());
app.use(express.json());

const TICKET_CHANNEL_ID = process.env.TICKET_CHANNEL_ID;

// Endpoint yang dipanggil website
app.post('/ticket', async (req, res) => {
  try {
    const { id, buyer, address, proof, note, items, total } = req.body;

    if (!id || !buyer || !address || !proof || !items || !items.length) {
      return res.status(400).json({ ok: false, error: 'Data tidak lengkap' });
    }

    const channel = await client.channels.fetch(TICKET_CHANNEL_ID);
    if (!channel) {
      return res.status(500).json({ ok: false, error: 'Channel tidak ditemukan' });
    }

    const itemLines = items
      .map(i => `• ${i.name} (${i.size}) ×${i.qty} = Rp${(i.price * i.qty).toLocaleString('id-ID')}`)
      .join('\n');

    const embed = new EmbedBuilder()
      .setTitle(`🎫 TIKET BARU — ${id}`)
      .setColor(0x38bdf8)
      .addFields(
        { name: '👤 Nama Penerima', value: buyer || '-', inline: true },
        { name: '📅 Tanggal', value: new Date().toLocaleString('id-ID'), inline: true },
        { name: '📍 Alamat', value: address || '-', inline: false },
        { name: '🧾 Item', value: itemLines || '-', inline: false },
        { name: '💰 Total', value: `**Rp${Number(total).toLocaleString('id-ID')}**`, inline: true },
        { name: '🖼️ Bukti Transfer', value: proof || '-', inline: false },
        { name: '📝 Catatan', value: note || '-', inline: false }
      )
      .setFooter({ text: 'NSN Velstrix Esports · Auto Ticket' })
      .setTimestamp();

    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(`confirm_${id}`)
        .setLabel('✅ Konfirmasi')
        .setStyle(ButtonStyle.Success),
      new ButtonBuilder()
        .setCustomId(`cancel_${id}`)
        .setLabel('❌ Tolak')
        .setStyle(ButtonStyle.Danger)
    );

    await channel.send({ embeds: [embed], components: [row] });
    res.json({ ok: true, id });
  } catch (err) {
    console.error('Error kirim tiket:', err);
    res.status(500).json({ ok: false, error: err.message });
  }
});

// Health check
app.get('/', (req, res) => {
  res.json({ status: 'ok', bot: client.user ? client.user.tag : 'offline' });
});

// Tombol konfirmasi / tolak di Discord
client.on('interactionCreate', async (i) => {
  if (!i.isButton()) return;

  const parts = i.customId.split('_');
  const action = parts[0];
  const id = parts.slice(1).join('_');
  const isConfirm = action === 'confirm';

  try {
    await i.update({
      content: isConfirm
        ? `✅ **${id}** dikonfirmasi oleh <@${i.user.id}>`
        : `❌ **${id}** ditolak oleh <@${i.user.id}>`,
      embeds: i.message.embeds,
      components: []
    });
  } catch (err) {
    console.error('Error update tombol:', err);
  }
});

client.once('ready', () => {
  console.log(`Bot online: ${client.user.tag}`);
});

client.login(process.env.DISCORD_TOKEN);

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`API jalan di port ${PORT}`));