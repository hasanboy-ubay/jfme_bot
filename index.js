import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import https from 'https';
import http from 'http';
import { Bot, InputFile, Keyboard, InlineKeyboard } from 'grammy';
import { config, validateConfig } from './config.js';
import { processAudioWithGemini, processTextWithGemini, generateSpeech } from './ai.js';
import { storage } from './storage.js';
import { startPrayerReminderService, getPrayerTimesText } from './prayer_service.js';

// Render bulutli serveri uchun 24/7 Health-Check serveri
const PORT = process.env.PORT || 3000;
const server = http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('🕌 jfme Telegram Voice AI Bot Render serverida 24/7 ishlab turibdi!\n');
});
server.on('error', (err) => {
  console.warn(`Health-check server port ogohlantirishi:`, err.message);
});
server.listen(PORT, () => {
  console.log(`🌍 Health-check serveri ${PORT}-portda ishga tushdi.`);
});

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const tempDir = path.join(__dirname, 'temp');

if (!fs.existsSync(tempDir)) {
  fs.mkdirSync(tempDir, { recursive: true });
}

// Konfiguratsiyani tekshirish
const missingEnv = validateConfig();
if (missingEnv.length > 0) {
  console.warn(`\n⚠️ DIQQAT: .env faylida quyidagi kalitlar topilmadi: ${missingEnv.join(', ')}`);
}

// YAGONA VA MUTLAQ ADMIN (@kabilovkh)
const SOLE_ADMIN_ID = '8625067569';
const SOLE_ADMIN_USERNAME = 'kabilovkh';

function isOwnerAdmin(userId, username) {
  if (String(userId) === SOLE_ADMIN_ID) return true;
  if (username && username.toLowerCase() === SOLE_ADMIN_USERNAME) return true;
  return false;
}

// Telegram bot obyekti
const bot = new Bot(config.telegramToken || 'DUMMY_TOKEN');

// Har bir xabarni log qilish
bot.use(async (ctx, next) => {
  if (ctx.from) {
    const isAdmin = isOwnerAdmin(ctx.from.id, ctx.from.username);
    console.log(`[XABAR] Kimdan: ${ctx.from.first_name} (@${ctx.from.username || 'yo\'q'}) ID: ${ctx.from.id} | Adminmi: ${isAdmin ? 'HA (EGA)' : 'YO\'Q'} | Turi: ${ctx.message?.text || (ctx.message?.voice ? 'VOICE' : 'OTHER')}`);
  }
  await next();
});

// Suhbat tarixi
const userSessions = new Map();

function getSession(userId) {
  if (!userSessions.has(userId)) {
    userSessions.set(userId, {
      history: [],
      state: null,
    });
  }
  return userSessions.get(userId);
}

// 👑 Ega / Admin menyusi (Faqat @kabilovkh uchun)
const adminMenu = new Keyboard()
  .text('🎙️ Ovozli suhbat').text('🕌 Namoz vaqtlari').row()
  .text('📊 A\'zolar hisoboti').text('⏳ Ruxsat kutilayotganlar').row()
  .text('🔄 Tarixni tozalash').text('ℹ️ Yordam')
  .resized();

// 👤 Oddiy tasdiqlangan foydalanuvchilar menyusi
const userMenu = new Keyboard()
  .text('🎙️ Ovozli suhbat').text('🕌 Namoz vaqtlari').row()
  .text('🔄 Tarixni tozalash').text('ℹ️ Yordam')
  .resized();

/**
 * Faylni URL orqali yuklab olish funksiyasi
 */
function downloadFile(url, destPath) {
  return new Promise((resolve, reject) => {
    const file = fs.createWriteStream(destPath);
    https.get(url, (response) => {
      response.pipe(file);
      file.on('finish', () => {
        file.close(resolve);
      });
    }).on('error', (err) => {
      fs.unlink(destPath, () => {});
      reject(err);
    });
  });
}

/**
 * Faqat yagona Adminga (@kabilovkh) suhbatlarni ko'rsatish
 */
async function notifyAdminAboutChat(user, userMessage, aiResponse, isVoice = false) {
  if (isOwnerAdmin(user.id, user.username)) return; // Admin o'z suhbatini o'ziga yubormaydi

  const typeIcon = isVoice ? '🎙️ Ovozli xabar' : '💬 Matnli xabar';
  const monitorText = 
`👁️ **[JONLI SUHBAT KUZATUVI]**
👤 **Foydalanuvchi:** ${user.first_name || ''} ${user.last_name || ''}
🔗 **Username:** ${user.username ? '@' + user.username : 'yo\'q'}
🆔 **ID:** \`${user.id}\`
📌 **Turi:** ${typeIcon}

🗣️ **Uning gapi:**
"${userMessage}"

🤖 **AI javobi:**
"${aiResponse}"`;

  try {
    await bot.api.sendMessage(SOLE_ADMIN_ID, monitorText, { parse_mode: 'Markdown' });
  } catch (e) {
    console.error('Adminga kuzatuv xabarini yuborishda xatolik:', e.message);
  }
}

/**
 * Foydalanuvchining botdan foydalanish huquqini tekshirish
 */
async function checkUserAccess(ctx) {
  const userId = ctx.from.id;
  const username = ctx.from.username;

  // Agar foydalanuvchi yagona Admin (@kabilovkh) bo'lsa - har doim 100% ruxsat
  if (isOwnerAdmin(userId, username)) {
    return true;
  }

  // Ro'yxatdan o'tganligini tekshirish
  const existingUser = storage.getUser(userId);

  if (!existingUser) {
    // Yangi foydalanuvchini pending qilib ro'yxatga olish
    storage.registerUser(ctx.from);

    // Foydalanuvchiga ogohlantirish
    await ctx.reply(
      `⏳ **Assalomu alaykum, ${ctx.from.first_name || 'do\'stim'}!**\n\n` +
      `Sizning arizangiz bot egasiga (@kabilovkh) yuborildi.\n` +
      `Admin tasdiqlaganidan so'ng bot siz bilan ovozli suhbatni boshlaydi. Iltimos, kuting...`,
      { parse_mode: 'Markdown' }
    );

    // Faqat yagona Adminga tasdiqlash tugmalari bilan xabar
    const inlineKeyboard = new InlineKeyboard()
      .text('✅ Ruxsat berish', `approve_${userId}`)
      .text('❌ Rad etish', `reject_${userId}`);

    const requestText = 
`🔔 **Yangi a'zo qo'shildi! Ruxsat so'ramoqda:**\n\n` +
`👤 **Ismi:** ${ctx.from.first_name || ''} ${ctx.from.last_name || ''}\n` +
`🔗 **Username:** ${username ? '@' + username : 'yo\'q'}\n` +
`🆔 **ID:** \`${userId}\``;

    try {
      await bot.api.sendMessage(SOLE_ADMIN_ID, requestText, {
        parse_mode: 'Markdown',
        reply_markup: inlineKeyboard,
      });
    } catch (err) {
      console.error('Adminga so\'rov yuborishda xatolik:', err.message);
    }
    return false;
  }

  if (existingUser.status === 'pending') {
    await ctx.reply("⏳ Arizangiz hali admin (@kabilovkh) tomonidan ko'rib chiqilmoqda. Iltimos, kuting...");
    return false;
  }

  if (existingUser.status === 'rejected') {
    await ctx.reply("❌ Afsuski, sizga ushbu botdan foydalanish uchun ruxsat berilmagan.");
    return false;
  }

  return true; // status === 'approved'
}

// Admin uchun foydalanuvchilarni tasdiqlash (Callback Query)
bot.callbackQuery(/^approve_(\d+)$/, async (ctx) => {
  if (!isOwnerAdmin(ctx.from.id, ctx.from.username)) {
    await ctx.answerCallbackQuery({ text: "Siz admin emassiz! Faqat @kabilovkh tasdiqlay oladi.", show_alert: true });
    return;
  }

  const targetUserId = ctx.match[1];
  const user = storage.approveUser(targetUserId);

  await ctx.editMessageText(
    `✅ **Ruxsat berildi!**\n👤 Ismi: ${user?.firstName || targetUserId}\n🆔 ID: \`${targetUserId}\``,
    { parse_mode: 'Markdown' }
  );
  await ctx.answerCallbackQuery({ text: "Foydalanuvchiga ruxsat berildi!" });

  // Foydalanuvchiga tasdiq xabarini yuborish
  try {
    await bot.api.sendMessage(
      targetUserId,
      `🎉 **Arizangiz tasdiqlandi!**\n\nAdmin sizga botdan foydalanishga ruxsat berdi. Endi bemalol mikrofon tugmasini bosib ovozli xabar yuborishingiz mumkin! 👇`,
      { reply_markup: userMenu }
    );
  } catch (e) {
    console.error('Foydalanuvchiga xabar jo\'natib bo\'lmadi:', e.message);
  }
});

// Admin uchun foydalanuvchini rad etish
bot.callbackQuery(/^reject_(\d+)$/, async (ctx) => {
  if (!isOwnerAdmin(ctx.from.id, ctx.from.username)) {
    await ctx.answerCallbackQuery({ text: "Siz admin emassiz!", show_alert: true });
    return;
  }

  const targetUserId = ctx.match[1];
  const user = storage.rejectUser(targetUserId);

  await ctx.editMessageText(
    `❌ **Foydalanuvchi rad etildi!**\n👤 Ismi: ${user?.firstName || targetUserId}\n🆔 ID: \`${targetUserId}\``,
    { parse_mode: 'Markdown' }
  );
  await ctx.answerCallbackQuery({ text: "Rad etildi!" });

  try {
    await bot.api.sendMessage(targetUserId, `❌ Afsuski, sizning arizangiz rad etildi.`);
  } catch (e) {}
});

// 📊 A'zolar hisoboti va statistika (Faqat @kabilovkh uchun)
async function sendStatsReport(ctx) {
  if (!isOwnerAdmin(ctx.from.id, ctx.from.username)) return;

  const stats = storage.getStats(SOLE_ADMIN_ID);

  let reportText = 
`📊 **Bot A'zolari Hisoboti:**
━━━━━━━━━━━━━━━━━━━━
👥 **Jami a'zolar:** ${stats.total} ta
✅ **Tasdiqlanganlar:** ${stats.approved} ta
⏳ **Kutilayotganlar:** ${stats.pending} ta
❌ **Rad etilganlar:** ${stats.rejected} ta
━━━━━━━━━━━━━━━━━━━━\n`;

  if (stats.users.length === 0) {
    reportText += `\n*Hozircha birorta begona a'zo qo'shilmagan.*`;
  } else {
    reportText += `**A'zolar ro'yxati:**\n`;
    stats.users.slice(0, 15).forEach((u, i) => {
      const icon = u.status === 'approved' ? '✅' : u.status === 'pending' ? '⏳' : '❌';
      const uName = u.username ? '@' + u.username : 'username_yo\'q';
      reportText += `${i + 1}. ${icon} ${u.firstName || 'Nomsiz'} (${uName}) - \`${u.id}\`\n`;
    });
    if (stats.users.length > 15) {
      reportText += `*...va yana ${stats.users.length - 15} ta a'zo.*`;
    }
  }

  try {
    await ctx.reply(reportText, {
      reply_markup: adminMenu,
    });
  } catch (err) {
    console.error('sendStatsReport xatolik:', err);
  }
}

bot.hears('📊 A\'zolar hisoboti', sendStatsReport);
bot.command('stats', sendStatsReport);
bot.command('admin', sendStatsReport);

// ⏳ Kutilayotgan a'zolar ro'yxati
bot.hears('⏳ Ruxsat kutilayotganlar', async (ctx) => {
  if (!isOwnerAdmin(ctx.from.id, ctx.from.username)) return;

  const stats = storage.getStats(SOLE_ADMIN_ID);
  const pendingUsers = stats.users.filter(u => u.status === 'pending');

  if (pendingUsers.length === 0) {
    await ctx.reply("✨ Hozirda ruxsat kutilayotgan yangi a'zolar yo'q.", {
      reply_markup: adminMenu,
    });
    return;
  }

  await ctx.reply(`⏳ **Tasdiqlash kutilayotgan a'zolar (${pendingUsers.length} ta):**`);

  for (const u of pendingUsers) {
    const inlineKeyboard = new InlineKeyboard()
      .text('✅ Ruxsat berish', `approve_${u.id}`)
      .text('❌ Rad etish', `reject_${u.id}`);

    await ctx.reply(
      `👤 **${u.firstName}** (${u.username ? '@' + u.username : 'yo\'q'})\n🆔 ID: \`${u.id}\``,
      {
        parse_mode: 'Markdown',
        reply_markup: inlineKeyboard,
      }
    );
  }
});

// /start komandasi
bot.command('start', async (ctx) => {
  const isAllowed = await checkUserAccess(ctx);
  if (!isAllowed) return;

  const session = getSession(ctx.from.id);
  session.history = [];

  const isAdmin = isOwnerAdmin(ctx.from.id, ctx.from.username);

  if (isAdmin) {
    const welcomeAdmin = 
`👑 **Assalomu alaykum va rahmatullohi va barakotuh, Hurmatli Bot Egasi (@kabilovkh)!**

Siz botning **yagona va mutlaq adminisiz**. Bot to'liq Qur'oni Karim va Sahih Hadislar asosida javob beradigan qilib sozlandi:
• Har bir savolga Qur'ondan sura/oyat va sahih hadislardan aniq dalillar keltiradi.
• O'zbek, Rus va Ingliz tillarida erkin va ravon ovozda gapiradi.
• Barcha yangi a'zolarni tasdiqlash va a'zolar hisoboti faqat sizga tegishli.

Mikrofonni bosib bemalol ovozli Islomiy savollaringizni berishingiz mumkin! 👇`;

    await ctx.reply(welcomeAdmin, {
      parse_mode: 'Markdown',
      reply_markup: adminMenu,
    });
  } else {
    const welcomeUser = 
`📖 **Assalomu alaykum va rahmatullohi va barakotuh!**

Men **jfme** — Qur'oni Karim oyatlari va Payg'ambarimiz (s.a.v.)ning sahih hadislari asosida savollarga aniq dalillar bilan javob beruvchi Islomiy ovozli yordamchingizman.

🎙️ Menga shunchaki **ovozli xabar (voice note)** yuboring — men sizga o'zbek, rus yoki ingliz tilida Qur'on va Hadislardan dalillar bilan ovozli javob beraman! 👇`;

    await ctx.reply(welcomeUser, {
      parse_mode: 'Markdown',
      reply_markup: userMenu,
    });
  }
});

// Yordam bo'limi
bot.hears('ℹ️ Yordam', async (ctx) => {
  const isAllowed = await checkUserAccess(ctx);
  if (!isAllowed) return;

  const helpText = 
`💡 **Botdan foydalanish bo'yicha ma'lumot:**

1. **Ovozli savol berish:**
   Mikrofon tugmasini bosing va O'zbek, Rus yoki Ingliz tilida Islom, Qur'on, namoz, axloq yoki hayotiy masalalar bo'yicha savolingizni yuboring.
2. **Aniq dalillar:**
   Bot har bir javobida Qur'oni Karim suralari, oyat raqamlari va Imom Buxoriy, Imom Muslim kabi mo'tabar to'plamlardagi sahih hadislarni dalil qilib keltiradi.
3. **Ovozli javob:**
   Javob sizga ravon va samimiy ovozli xabar shaklida yuboriladi.

🔄 Yangi mavzu boshlamoqchi bo'lsangiz, **"Tarixni tozalash"** tugmasini bosing.`;

  const isAdmin = isOwnerAdmin(ctx.from.id, ctx.from.username);
  await ctx.reply(helpText, {
    parse_mode: 'Markdown',
    reply_markup: isAdmin ? adminMenu : userMenu,
  });
});

// Tarixni tozalash
bot.hears('🔄 Tarixni tozalash', async (ctx) => {
  const isAllowed = await checkUserAccess(ctx);
  if (!isAllowed) return;

  const session = getSession(ctx.from.id);
  session.history = [];
  const isAdmin = isOwnerAdmin(ctx.from.id, ctx.from.username);

  await ctx.reply("✨ Suhbat tarixi tozalandi. Yangi suhbatni boshlashingiz mumkin!", {
    reply_markup: isAdmin ? adminMenu : userMenu,
  });
});

// Ovozli suhbat tugmasi
bot.hears('🎙️ Ovozli suhbat', async (ctx) => {
  const isAllowed = await checkUserAccess(ctx);
  if (!isAllowed) return;

  const isAdmin = isOwnerAdmin(ctx.from.id, ctx.from.username);
  await ctx.reply("🎙️ Menga ovozli xabar yuboring! O'zbekcha, ruscha yoki inglizcha bemalol gapiring.", {
    reply_markup: isAdmin ? adminMenu : userMenu,
  });
});

// 🕌 Namoz vaqtlari tugmasi
bot.hears('🕌 Namoz vaqtlari', async (ctx) => {
  const isAllowed = await checkUserAccess(ctx);
  if (!isAllowed) return;

  await ctx.replyWithChatAction('typing');
  const prayerText = await getPrayerTimesText();
  const isAdmin = isOwnerAdmin(ctx.from.id, ctx.from.username);
  await ctx.reply(prayerText, {
    parse_mode: 'Markdown',
    reply_markup: isAdmin ? adminMenu : userMenu,
  });
});

// Ovozli xabarlar (Voice) qabul qiluvchi handler
bot.on('message:voice', async (ctx) => {
  const isAllowed = await checkUserAccess(ctx);
  if (!isAllowed) return;

  const session = getSession(ctx.from.id);
  const isAdmin = isOwnerAdmin(ctx.from.id, ctx.from.username);
  let localVoicePath = null;
  let audioReplyPath = null;

  try {
    await ctx.replyWithChatAction('record_voice');

    // Telegramdan ovozli faylni yuklab olish
    const file = await ctx.getFile();
    const fileUrl = `https://api.telegram.org/file/bot${config.telegramToken}/${file.file_path}`;
    localVoicePath = path.join(tempDir, `in_${ctx.from.id}_${Date.now()}.oga`);

    await downloadFile(fileUrl, localVoicePath);

    // 1-Qadam: Gemini orqali tahlil va javob
    await ctx.replyWithChatAction('typing');
    const { lang, transcript, answer, audioText } = await processAudioWithGemini(localVoicePath, session.history, ctx.from.first_name);

    // Suhbat tarixini yangilash
    if (transcript) session.history.push({ role: 'user', content: transcript });
    if (answer) session.history.push({ role: 'assistant', content: answer });
    if (session.history.length > 8) {
      session.history = session.history.slice(-8);
    }

    // 2-Qadam: Ovoz yaratish (TTS - Tajvidli arab qorisi yoki neyron ovoz)
    await ctx.replyWithChatAction('record_voice');
    audioReplyPath = await generateSpeech(audioText || answer, lang);

    // 3-Qadam: Foydalanuvchiga ovozli xabar yuborish
    const caption = transcript 
      ? `🗣️ *Siz:* "${transcript}"\n\n🤖 *jfme:* "${answer}"`
      : `🤖 *jfme:* "${answer}"`;

    if (audioReplyPath) {
      await ctx.replyWithVoice(new InputFile(audioReplyPath), {
        caption: caption,
        parse_mode: 'Markdown',
        reply_markup: isAdmin ? adminMenu : userMenu,
      });
    } else {
      await ctx.reply(caption, {
        parse_mode: 'Markdown',
        reply_markup: isAdmin ? adminMenu : userMenu,
      });
    }

    // 4-Qadam: Faqat yagona adminga (@kabilovkh) suhbatni ko'rsatish
    await notifyAdminAboutChat(ctx.from, transcript || '[Ovozli xabar]', answer, true);

  } catch (error) {
    console.error('Ovozli xabarda xatolik:', error);
    let msg = "⚠️ Xatolik yuz berdi.";
    if (error.message?.includes('503') || error.message?.includes('high demand') || error.message?.includes('UNAVAILABLE')) {
      msg = "⏳ **Google AI serverida qisqa muddatli tirbandlik bo'lmoqda.**\n\nIltimos, 3-5 soniya kutib, ovozingizni qaytadan yuboring!";
    } else {
      msg = `⚠️ Xatolik: ${error.message || 'Server bilan aloqa uzildi'}.`;
    }
    await ctx.reply(msg, { parse_mode: 'Markdown' });
  } finally {
    if (localVoicePath && fs.existsSync(localVoicePath)) {
      try { fs.unlinkSync(localVoicePath); } catch (e) {}
    }
    if (audioReplyPath && fs.existsSync(audioReplyPath)) {
      try { fs.unlinkSync(audioReplyPath); } catch (e) {}
    }
  }
});

// Matnli xabarlar bilan ishlash
bot.on('message:text', async (ctx) => {
  const isAllowed = await checkUserAccess(ctx);
  if (!isAllowed) return;

  const session = getSession(ctx.from.id);
  const text = ctx.message.text.trim();
  const isAdmin = isOwnerAdmin(ctx.from.id, ctx.from.username);

  let audioReplyPath = null;
  try {
    await ctx.replyWithChatAction('typing');

    const { lang, answer, audioText } = await processTextWithGemini(text, session.history, ctx.from.first_name);

    session.history.push({ role: 'user', content: text });
    session.history.push({ role: 'assistant', content: answer });
    if (session.history.length > 8) {
      session.history = session.history.slice(-8);
    }

    // Matnli javob yuborish
    await ctx.reply(answer, {
      reply_markup: isAdmin ? adminMenu : userMenu,
    });

    // Ovozli javobni ham yuborish (agar hosil bo'lsa)
    await ctx.replyWithChatAction('record_voice');
    audioReplyPath = await generateSpeech(audioText || answer, lang);
    if (audioReplyPath) {
      await ctx.replyWithVoice(new InputFile(audioReplyPath));
    }

    // Adminga suhbatni ko'rsatish
    await notifyAdminAboutChat(ctx.from, text, answer, false);

  } catch (error) {
    console.error('Xabarga javob berishda xatolik:', error);
    let msg = "⚠️ Xatolik yuz berdi.";
    if (error.message?.includes('503') || error.message?.includes('high demand') || error.message?.includes('UNAVAILABLE')) {
      msg = "⏳ **Google AI serverida qisqa muddatli tirbandlik bo'lmoqda.**\n\nIltimos, 3-5 soniya kutib, xabaringizni qaytadan yuboring!";
    } else {
      msg = `⚠️ Xatolik: ${error.message || 'Server bilan aloqa uzildi'}.`;
    }
    await ctx.reply(msg, { parse_mode: 'Markdown' });
  } finally {
    if (audioReplyPath && fs.existsSync(audioReplyPath)) {
      try { fs.unlinkSync(audioReplyPath); } catch (e) {}
    }
  }
});

// Global xatoliklarni ushlab qoluvchi handler
bot.catch((err) => {
  const ctx = err.ctx;
  console.error(`Grammy xatoligi (update: ${ctx?.update?.update_id}):`, err.error?.message || err);
});

// Botni ishga tushirish
async function startBot() {
  if (!config.telegramToken || config.telegramToken === 'DUMMY_TOKEN') {
    console.error('\n❌ XATOLIK: TELEGRAM_BOT_TOKEN kiritilmagan!');
    return;
  }

  try {
    console.log('🚀 jfme Telegram Voice AI Bot ishga tushmoqda...');
    
    // Namoz vaqtlari eslatma xizmatini ishga tushirish (10 daqiqa oldin eslatadi)
    startPrayerReminderService(bot, SOLE_ADMIN_ID);

    await bot.start({
      onStart: (botInfo) => {
        console.log(`✅ Bot muvaffaqiyatli ishga tushdi: @${botInfo.username}`);
        console.log(`👑 Yagona Ega va Admin: @${SOLE_ADMIN_USERNAME} (ID: ${SOLE_ADMIN_ID})`);
      },
    });
  } catch (error) {
    console.error('Botni ishga tushirishda xatolik:', error.message);
  }
}

startBot();
