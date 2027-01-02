require('dotenv').config();
const {
  Client,
  GatewayIntentBits,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  PermissionFlagsBits,
  OverwriteType
} = require('discord.js');
const express = require('express');
const cors = require('cors');

const client = new Client({ intents: [GatewayIntentBits.Guilds] });
const app = express();
app.use(cors());
app.use(express.json());

/* ================= HEALTH CHECK ================= */
app.get('/', (req, res) => {
  res.json({ status: 'ok', bot: client.user ? client.user.tag : 'offline' });
});

/* ================= DEBUG ENV ================= */
app.get('/debug', (req, res) => {
  res.json({
    guildId: process.env.GUILD_ID || 'undefined',
    categoryId: process.env.TICKET_CATEGORY_ID || 'undefined',
    adminRoleId: process.env.ADMIN_ROLE_ID || 'undefined',
    panelChannelId: process.env.OPEN_TICKET_PANEL_CHANNEL_ID || 'undefined',
    clientId: process.env.DISCORD_CLIENT_ID ? 'set' : 'undefined',
    clientSecret: process.env.DISCORD_CLIENT_SECRET ? 'set' : 'undefined',
    redirectUri: process.env.OAUTH_REDIRECT_URI || 'undefined',
    inviteUrl: process.env.DISCORD_INVITE_URL || 'undefined',
    botReady: client.isReady(),
    botTag: client.user ? client.user.tag : 'offline',
  });
});

/* ================= CEK MEMBER SERVER ================= */
app.get('/check-member/:userId', async (req, res) => {
  try {
    const { userId } = req.params;
    const guild = await client.guilds.fetch(process.env.GUILD_ID);
    if (!guild) return res.status(500).json({ ok: false, error: 'Guild tidak ditemukan' });

    let member = null;
    try {
      member = await guild.members.fetch(userId);
    } catch (e) {
      member = null;
    }

    res.json({
      ok: true,
      inServer: !!member,
      username: member ? member.user.username : null,
      inviteUrl: process.env.DISCORD_INVITE_URL || 'https://discord.gg/7jT85CwuHu'
    });
  } catch (err) {
    console.error('check-member error:', err);
    res.status(500).json({ ok: false, error: err.message });
  }
});

/* ================= OAUTH2 DISCORD ================= */
app.post('/oauth/discord', async (req, res) => {
  try {
    const { code } = req.body;
    if (!code) return res.status(400).json({ ok: false, error: 'Code wajib' });

    const tokenRes = await fetch('https://discord.com/api/oauth2/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: process.env.DISCORD_CLIENT_ID,
        client_secret: process.env.DISCORD_CLIENT_SECRET,
        grant_type: 'authorization_code',
        code,
        redirect_uri: process.env.OAUTH_REDIRECT_URI,
      }),
    });
    const tokenData = await tokenRes.json();

    if (!tokenData.access_token) {
      return res.status(400).json({
        ok: false,
        error: 'Token gagal',
        detail: tokenData,
      });
    }

    const userRes = await fetch('https://discord.com/api/users/@me', {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });
    const user = await userRes.json();

    res.json({
      ok: true,
      user: {
        id: user.id,
        username: user.username,
        globalName: user.global_name,
        avatar: user.avatar,
      },
    });
  } catch (err) {
    console.error('OAuth error:', err);
    res.status(500).json({ ok: false, error: err.message });
  }
});

/* ================= BUAT TIKET PRIVAT (dari website checkout) ================= */
app.post('/ticket', async (req, res) => {
  try {
    const { id, buyer, address, proof, note, items, total, discordUserId } = req.body;

    if (!discordUserId) {
      return res.status(400).json({ ok: false, error: 'discordUserId wajib' });
    }
    if (!process.env.GUILD_ID) {
      return res.status(500).json({ ok: false, error: 'GUILD_ID belum diatur' });
    }
    if (!process.env.TICKET_CATEGORY_ID) {
      return res.status(500).json({ ok: false, error: 'TICKET_CATEGORY_ID belum diatur' });
    }
    if (!process.env.ADMIN_ROLE_ID) {
      return res.status(500).json({ ok: false, error: 'ADMIN_ROLE_ID belum diatur' });
    }

    const guild = await client.guilds.fetch(process.env.GUILD_ID);
    if (!guild) {
      return res.status(500).json({ ok: false, error: 'Guild tidak ditemukan' });
    }

    let member;
    try {
      member = await guild.members.fetch(discordUserId);
    } catch (e) {
      member = null;
    }

    if (!member) {
      return res.status(400).json({
        ok: false,
        error: 'NOT_IN_SERVER',
        message: 'Kamu belum masuk ke server Discord NSN. Silakan join server terlebih dahulu sebelum membuat tiket.',
        inviteUrl: process.env.DISCORD_INVITE_URL || 'https://discord.gg/7jT85CwuHu'
      });
    }

    const category = guild.channels.cache.get(process.env.TICKET_CATEGORY_ID)
      || await guild.channels.fetch(process.env.TICKET_CATEGORY_ID).catch(() => null);
    if (!category) {
      return res.status(500).json({ ok: false, error: 'Kategori tidak ditemukan' });
    }

    const itemLines = items
      .map(i => `• ${i.name} (${i.size}) ×${i.qty} = Rp${(i.price * i.qty).toLocaleString('id-ID')}`)
      .join('\n');

    const embed = new EmbedBuilder()
      .setTitle(`🎫 TIKET BARU — ${id}`)
      .setColor(0x38bdf8)
      .addFields(
        { name: '👤 Nama Penerima', value: buyer || '-', inline: true },
        { name: '👾 Discord', value: `<@${discordUserId}>`, inline: true },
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

    const overwrites = [
      {
        id: guild.roles.everyone.id,
        type: OverwriteType.Role,
        deny: [PermissionFlagsBits.ViewChannel],
      },
      {
        id: process.env.ADMIN_ROLE_ID,
        type: OverwriteType.Role,
        allow: [
          PermissionFlagsBits.ViewChannel,
          PermissionFlagsBits.SendMessages,
          PermissionFlagsBits.ReadMessageHistory,
        ],
      },
      {
        id: discordUserId,
        type: OverwriteType.Member,
        allow: [
          PermissionFlagsBits.ViewChannel,
          PermissionFlagsBits.SendMessages,
          PermissionFlagsBits.ReadMessageHistory,
        ],
      },
      {
        id: client.user.id,
        type: OverwriteType.Member,
        allow: [
          PermissionFlagsBits.ViewChannel,
          PermissionFlagsBits.SendMessages,
          PermissionFlagsBits.ManageChannels,
        ],
      },
    ];

    const ticketChannel = await guild.channels.create({
      name: `ticket-${id.toLowerCase()}`,
      type: ChannelType.GuildText,
      parent: process.env.TICKET_CATEGORY_ID,
      permissionOverwrites: overwrites,
    });

    await ticketChannel.send({
      content: `<@${discordUserId}> Tiket Anda sudah dibuat. Admin akan segera merespon.`,
      embeds: [embed],
      components: [row],
    });

    res.json({ ok: true, id, channelId: ticketChannel.id });
  } catch (err) {
    console.error('Ticket error:', err);
    res.status(500).json({ ok: false, error: err.message });
  }
});

/* ================= KIRIM PANEL OPEN TICKET KE #buka-tiket ================= */
async function sendOpenTicketPanel() {
  try {
    const guild = await client.guilds.fetch(process.env.GUILD_ID);
    if (!guild) return;

    const panelChannelId = process.env.OPEN_TICKET_PANEL_CHANNEL_ID;
    if (!panelChannelId) {
      console.log('OPEN_TICKET_PANEL_CHANNEL_ID belum diatur');
      return;
    }

    const channel = await guild.channels.fetch(panelChannelId).catch(() => null);
    if (!channel) {
      console.log('Channel panel #buka-tiket tidak ditemukan');
      return;
    }

    // Cek panel sudah ada -> skip kirim ulang
    const messages = await channel.messages.fetch({ limit: 20 }).catch(() => null);
    if (messages) {
      const existing = messages.find(m =>
        m.author.id === client.user.id &&
        m.embeds && m.embeds.length &&
        m.embeds[0].title === '🎫 BUKA TIKET ORDER'
      );
      if (existing) {
        console.log('Panel Open Ticket sudah ada, skip kirim ulang.');
        return;
      }
    }

    const embed = new EmbedBuilder()
      .setTitle('🎫 BUKA TIKET ORDER')
      .setDescription(
        'Klik tombol **🎫 Buka Tiket** di bawah untuk membuat tiket order baru.\n\n' +
        'Tiket akan dibuat sebagai channel privat — hanya **Anda + Admin** yang bisa melihat.\n\n' +
        'Jika tombol tidak merespons (bot sedang bermasalah), silakan ketik pesan langsung di channel ini dengan format:\n' +
        '```\nNama Penerima :\nAlamat Lengkap :\nProduk / Ukuran / Qty :\nCatatan :\nBukti Transfer :\n```'
      )
      .setColor(0x38bdf8)
      .setFooter({ text: 'NSN Velstrix Esports · Open Ticket' });

    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId('open_ticket')
        .setLabel('🎫 Buka Tiket')
        .setStyle(ButtonStyle.Primary)
    );

    await channel.send({ embeds: [embed], components: [row] });
    console.log('Panel Open Ticket terkirim ke channel', panelChannelId);
  } catch (err) {
    console.error('sendOpenTicketPanel error:', err);
  }
}

/* ================= INTERACTION HANDLER ================= */
client.on('interactionCreate', async (i) => {
  if (!i.isButton()) return;

  /* ===== TOMBOL OPEN TICKET ===== */
  if (i.customId === 'open_ticket') {
    try {
      const guild = i.guild;
      const userId = i.user.id;

      const existing = guild.channels.cache.find(c =>
        c.name.startsWith('ticket-') &&
        c.permissionOverwrites?.cache?.some(o => o.id === userId && o.allow?.has(PermissionFlagsBits.ViewChannel))
      );
      if (existing) {
        return i.reply({ content: `Kamu masih punya tiket terbuka: <#${existing.id}>`, ephemeral: true });
      }

      const ticketId = 'TKT-' + Date.now().toString().slice(-6);
      const channelName = `ticket-${ticketId.toLowerCase()}`;

      const overwrites = [
        { id: guild.roles.everyone.id, type: OverwriteType.Role, deny: [PermissionFlagsBits.ViewChannel] },
        {
          id: process.env.ADMIN_ROLE_ID, type: OverwriteType.Role,
          allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory],
        },
        {
          id: userId, type: OverwriteType.Member,
          allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory],
        },
        {
          id: client.user.id, type: OverwriteType.Member,
          allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ManageChannels],
        },
      ];

      const ticketChannel = await guild.channels.create({
        name: channelName,
        type: ChannelType.GuildText,
        parent: process.env.TICKET_CATEGORY_ID,
        permissionOverwrites: overwrites,
      });

      const embed = new EmbedBuilder()
        .setTitle(`🎫 TIKET MANUAL — ${ticketId}`)
        .setDescription(
          'Tiket berhasil dibuat.\n\n' +
          'Silakan kirim detail pesanan Anda di channel ini:\n' +
          '```\nNama Penerima :\nAlamat Lengkap :\nProduk / Ukuran / Qty :\nCatatan :\nBukti Transfer :\n```\n' +
          'Admin akan segera merespon.'
        )
        .setColor(0x38bdf8)
        .setFooter({ text: 'NSN Velstrix Esports · Open Ticket' })
        .setTimestamp();

      const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(`close_${ticketId}`)
          .setLabel('🔒 Tutup Tiket')
          .setStyle(ButtonStyle.Danger)
      );

      await ticketChannel.send({
        content: `<@${userId}>`,
        embeds: [embed],
        components: [row],
      });

      await i.reply({ content: `Tiket dibuat: <#${ticketChannel.id}>`, ephemeral: true });
    } catch (err) {
      console.error('open_ticket error:', err);
      return i.reply({ content: '❌ Gagal membuat tiket. Hubungi admin.', ephemeral: true });
    }
    return;
  }

  /* ===== TOMBOL TUTUP TIKET ===== */
  if (i.customId.startsWith('close_')) {
    const isAdmin = i.member && i.member.roles && i.member.roles.cache.has(process.env.ADMIN_ROLE_ID);
    if (!isAdmin) {
      return i.reply({ content: '❌ Hanya admin yang dapat menutup tiket.', ephemeral: true });
    }
    try {
      await i.reply({ content: '🔒 Tiket akan ditutup dalam 3 detik...' });
      setTimeout(async () => {
        try { await i.channel.delete(); } catch(e){}
      }, 3000);
    } catch (err) {
      console.error(err);
    }
    return;
  }

  /* ===== TOMBOL KONFIRMASI / TOLAK ===== */
  const isAdmin = i.member && i.member.roles && i.member.roles.cache.has(process.env.ADMIN_ROLE_ID);
  if (!isAdmin) {
    return i.reply({
      content: '❌ Hanya admin yang dapat mengonfirmasi atau menolak pesanan.',
      ephemeral: true
    });
  }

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
      components: [],
    });
  } catch (err) {
    console.error('Error update tombol:', err);
  }
});

/* ================= READY ================= */
client.once('clientReady', () => {
  console.log(`Bot online: ${client.user.tag}`);
  sendOpenTicketPanel();
});

client.login(process.env.DISCORD_TOKEN);

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`API jalan di port ${PORT}`));