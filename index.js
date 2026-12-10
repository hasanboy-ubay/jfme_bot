import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import https from 'https';
import http from 'http';
import axios from 'axios';
import { Bot, InputFile, Keyboard, InlineKeyboard } from 'grammy';
import { config, validateConfig } from './config.js';
import { processAudioWithGemini, processTextWithGemini, generateSpeech } from './ai.js';
import { storage } from './storage.js';
import { startPrayerReminderService, getPrayerTimesText, BRODAR_ID } from './prayer_service.js';
import {
  getSeerahLesson,
  getHadithLesson,
  formatSeerahHtml,
  formatHadithHtml,
  cacheHadithLesson,
  getCachedHadith,
  escapeHtml,
} from './islamic_lessons.js';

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

// Render serveri uxlab qolmasligi va bot qotmasligi uchun har 10 daqiqada uyg'otib turish (Keep-Alive)
const RENDER_APP_URL = 'https://jfme-bot.onrender.com';
setInterval(async () => {
  try {
    await axios.get(RENDER_APP_URL, { timeout: 10000 });
    console.log('⏰ Keep-Alive: Render serveri uyg\'oq saqlanmoqda.');
  } catch (e) {}
}, 10 * 60 * 1000);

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

// MUTLAQ VA YAGONA BOT EGASI (FAQAT VA FAQAT @kabilovkh!)
const SOLE_ADMIN_ID = '8625067569';
const SOLE_ADMIN_USERNAME = 'kabilovkh';
const ADMIN_IDS = [SOLE_ADMIN_ID];

function isOwnerAdmin(userId, username) {
  if (String(userId) === SOLE_ADMIN_ID) return true;
  if (username && username.toLowerCase() === SOLE_ADMIN_USERNAME) return true;
  return false;
}

function getCallerDisplayName(from) {
  if (!from) return 'Birodarim';
  if (String(from.id) === BRODAR_ID) return 'Brodar';
  return from.first_name || 'Birodarim';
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

// 👑 Ega / Admin menyusi (Kuzatuv, Siyrat va Hadis darslari faqat shu menyuda!)
const adminMenu = new Keyboard()
  .text('🎙️ Ovozli suhbat').text('🕌 Namoz vaqtlari').row()
  .text('🕌 Siyrat darslari').text('📖 Hadis darslari').row()
  .text('👁️ Kuzatuv paneli').text('📊 A\'zolar hisoboti').row()
  .text('⏳ Ruxsat kutilayotganlar').text('🚫 A\'zoni chiqarish').row()
  .text('🤖 Bot imkoniyatlari').text('🔄 Tarixni tozalash').row()
  .text('ℹ️ Yordam')
  .resized();

// 👤 Oddiy tasdiqlangan foydalanuvchilar menyusi
const userMenu = new Keyboard()
  .text('🎙️ Ovozli suhbat').text('🕌 Namoz vaqtlari').row()
  .text('🤖 Bot imkoniyatlari').text('🔄 Tarixni tozalash').row()
  .text('ℹ️ Yordam')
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
 * Adminlarga suhbatlarni ko'rsatish (Faqat Kuzatuv paneli yoqilgan bo'lsa)
 */
async function notifyAdminAboutChat(user, userMessage, aiResponse, isVoice = false) {
  if (isOwnerAdmin(user.id, user.username)) return; // Admin o'z suhbatini o'ziga yubormaydi

  const settings = storage.getSettings();
  if (!settings.liveMonitoring) return; // Kuzatuv o'chirilgan bo'lsa yuborilmaydi

  const typeIcon = isVoice ? '🎙️ Ovozli xabar' : '💬 Matnli xabar';
  const uName = user.username ? `@${user.username}` : "yo'q";
  const displayName = String(user.id) === BRODAR_ID
    ? 'Brodar'
    : `${user.first_name || ''} ${user.last_name || ''}`.trim();

  const monitorText = 
`👁️ <b>[JONLI SUHBAT KUZATUVI]</b>
👤 <b>Foydalanuvchi:</b> ${escapeHtml(displayName)} (${escapeHtml(uName)})
🆔 <b>ID:</b> <code>${user.id}</code>
📌 <b>Turi:</b> ${typeIcon}

🗣️ <b>Uning gapi:</b>
${escapeHtml(userMessage)}

🤖 <b>AI javobi:</b>
${escapeHtml(aiResponse?.slice(0, 600) || '')}`;

  const inlineKeyboard = new InlineKeyboard()
    .text(`🚫 Botdan chiqarish`, `kick_${user.id}`);

  for (const aId of ADMIN_IDS) {
    try {
      await bot.api.sendMessage(aId, monitorText, {
        parse_mode: 'HTML',
        reply_markup: inlineKeyboard,
      });
    } catch (e) {}
  }
}

/**
 * Foydalanuvchining botdan foydalanish huquqini tekshirish
 */
async function checkUserAccess(ctx) {
  const userId = ctx.from.id;
  const username = ctx.from.username;

  // Agar foydalanuvchi Admin bo'lsa - har doim 100% ruxsat
  if (isOwnerAdmin(userId, username)) {
    return true;
  }

  const existingUser = storage.getUser(userId);

  if (!existingUser) {
    // Yangi foydalanuvchini pending qilib ro'yxatga olish
    storage.registerUser(ctx.from);

    await ctx.reply(
      `⏳ <b>Assalomu alaykum, ${ctx.from.first_name || 'do\'stim'}!</b>\n\n` +
      `Sizning arizangiz bot egasiga yuborildi.\n` +
      `Admin tasdiqlaganidan so'ng bot siz bilan ovozli suhbatni boshlaydi. Iltimos, kuting...`,
      { parse_mode: 'HTML' }
    );

    const inlineKeyboard = new InlineKeyboard()
      .text('✅ Ruxsat berish', `approve_${userId}`)
      .text('❌ Rad etish', `reject_${userId}`);

    const requestText = 
`🔔 <b>Yangi a'zo qo'shildi! Ruxsat so'ramoqda:</b>\n\n` +
`👤 <b>Ismi:</b> ${ctx.from.first_name || ''} ${ctx.from.last_name || ''}\n` +
`🔗 <b>Username:</b> ${username ? '@' + username : 'yo\'q'}\n` +
`🆔 <b>ID:</b> <code>${userId}</code>`;

    for (const aId of ADMIN_IDS) {
      try {
        await bot.api.sendMessage(aId, requestText, {
          parse_mode: 'HTML',
          reply_markup: inlineKeyboard,
        });
      } catch (err) {}
    }
    return false;
  }

  if (existingUser.status === 'banned' || existingUser.status === 'rejected') {
    await ctx.reply("❌ Siz ushbu botdan administrator tomonidan chiqarib yuborilgansiz va botdan foydalana olmaysiz.");
    return false;
  }

  if (existingUser.status === 'pending') {
    await ctx.reply("⏳ Arizangiz hali admin tomonidan ko'rib chiqilmoqda. Iltimos, kuting...");
    return false;
  }

  return true; // status === 'approved'
}

// Admin uchun foydalanuvchilarni tasdiqlash (Callback Query)
bot.callbackQuery(/^approve_(\d+)$/, async (ctx) => {
  if (!isOwnerAdmin(ctx.from.id, ctx.from.username)) {
    await ctx.answerCallbackQuery({ text: "Siz admin emassiz!", show_alert: true });
    return;
  }

  const targetUserId = ctx.match[1];
  const user = storage.approveUser(targetUserId);

  await ctx.editMessageText(
    `✅ <b>Ruxsat berildi!</b>\n👤 Ismi: ${user?.firstName || targetUserId}\n🆔 ID: <code>${targetUserId}</code>`,
    { parse_mode: 'HTML' }
  );
  await ctx.answerCallbackQuery({ text: "Foydalanuvchiga ruxsat berildi!" });

  try {
    await bot.api.sendMessage(
      targetUserId,
      `🎉 <b>Arizangiz tasdiqlandi!</b>\n\nAdmin sizga botdan foydalanishga ruxsat berdi. Endi bemalol mikrofon tugmasini bosib ovozli xabar yuborishingiz mumkin! 👇`,
      { reply_markup: userMenu, parse_mode: 'HTML' }
    );
  } catch (e) {}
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
    `❌ <b>Foydalanuvchi rad etildi!</b>\n👤 Ismi: ${user?.firstName || targetUserId}\n🆔 ID: <code>${targetUserId}</code>`,
    { parse_mode: 'HTML' }
  );
  await ctx.answerCallbackQuery({ text: "Rad etildi!" });

  try {
    await bot.api.sendMessage(targetUserId, `❌ Afsuski, sizning arizangiz rad etildi.`);
  } catch (e) {}
});

// A'zoni botdan chiqarish (kick) callback
bot.callbackQuery(/^kick_(\d+)$/, async (ctx) => {
  if (!isOwnerAdmin(ctx.from.id, ctx.from.username)) {
    return ctx.answerCallbackQuery({ text: "Ruxsat yo'q!", show_alert: true });
  }

  const targetUserId = ctx.match[1];
  if (ADMIN_IDS.includes(targetUserId)) {
    return ctx.answerCallbackQuery({ text: "Adminni botdan chiqarib bo'lmaydi!", show_alert: true });
  }

  const user = storage.banUser(targetUserId);
  await ctx.answerCallbackQuery({ text: "Foydalanuvchi botdan chiqarildi!" });

  await ctx.reply(
    `🚫 <b>Foydalanuvchi botdan chiqarildi!</b>\n\n👤 <b>Ismi:</b> ${user?.firstName || 'Nomsiz'}\n🆔 <b>ID:</b> <code>${targetUserId}</code>\n\nU endi botdan foydalana olmaydi.`,
    { parse_mode: 'HTML' }
  );

  try {
    await bot.api.sendMessage(targetUserId, `❌ Siz administrator tomonidan botdan chiqarildingiz.`);
  } catch (e) {}
});

// 📊 A'zolar hisoboti va statistika
async function sendStatsReport(ctx) {
  if (!isOwnerAdmin(ctx.from.id, ctx.from.username)) {
    return ctx.reply("⛔ Bu bo'lim faqat bot egasi va admin uchun!");
  }

  const stats = storage.getStats(ADMIN_IDS);

  let reportText = 
`📊 <b>Bot A'zolari Hisoboti:</b>
━━━━━━━━━━━━━━━━━━━━
👥 <b>Jami begona a'zolar:</b> ${stats.total} ta
✅ <b>Tasdiqlanganlar:</b> ${stats.approved} ta
⏳ <b>Kutilayotganlar:</b> ${stats.pending} ta
🚫 <b>Chiqarilgan / Rad etilgan:</b> ${stats.rejected} ta
━━━━━━━━━━━━━━━━━━━━\n`;

  const inlineKeyboard = new InlineKeyboard();

  if (stats.users.length === 0) {
    reportText += `\n<i>Hozircha birorta begona a'zo qo'shilmagan.</i>`;
  } else {
    reportText += `<b>A'zolar ro'yxati:</b>\n`;
    stats.users.slice(0, 15).forEach((u, i) => {
      const icon = u.status === 'approved' ? '✅' : u.status === 'pending' ? '⏳' : '🚫';
      const uName = u.username ? '@' + u.username : 'usernamesiz';
      reportText += `${i + 1}. ${icon} <b>${u.firstName || 'Nomsiz'}</b> (${uName}) - <code>${u.id}</code>\n`;

      if (u.status === 'approved') {
        inlineKeyboard.text(`🚫 Chiqarish: ${u.firstName || u.id}`, `kick_${u.id}`).row();
      }
    });
    if (stats.users.length > 15) {
      reportText += `\n<i>...va yana ${stats.users.length - 15} ta a'zo.</i>`;
    }
    reportText += `\n💡 <i>A'zoni botdan chiqarish uchun pastdagi tugmani bosing yoki <code>/kick ID</code> yuboring.</i>`;
  }

  try {
    await ctx.reply(reportText, {
      parse_mode: 'HTML',
      reply_markup: inlineKeyboard.inline_keyboard.length > 0 ? inlineKeyboard : adminMenu,
    });
  } catch (err) {
    console.error('sendStatsReport xatolik:', err);
  }
}

bot.hears('📊 A\'zolar hisoboti', sendStatsReport);
bot.command('stats', sendStatsReport);
bot.command('admin', sendStatsReport);

// 🚫 A'zoni chiqarish menyu tugmasi
bot.hears('🚫 A\'zoni chiqarish', async (ctx) => {
  if (!isOwnerAdmin(ctx.from.id, ctx.from.username)) return;

  const stats = storage.getStats(ADMIN_IDS);
  const approvedUsers = stats.users.filter(u => u.status === 'approved');

  if (approvedUsers.length === 0) {
    return ctx.reply("✨ Hozirda botda chiqarilishi mumkin bo'lgan tasdiqlangan begona a'zolar yo'q.", {
      reply_markup: adminMenu,
    });
  }

  const inlineKeyboard = new InlineKeyboard();
  for (const u of approvedUsers) {
    inlineKeyboard.text(`🚫 Chiqarish: ${u.firstName || u.id}`, `kick_${u.id}`).row();
  }

  await ctx.reply("🚫 <b>Qaysi a'zoni botdan chiqarmoqchisiz?</b>\nPastdagi tugmani bosing yoki <code>/kick ID</code> yozib yuboring:", {
    parse_mode: 'HTML',
    reply_markup: inlineKeyboard,
  });
});

// /kick, /ban, /remove buyruqlari
bot.command(['kick', 'ban', 'remove'], async (ctx) => {
  if (!isOwnerAdmin(ctx.from.id, ctx.from.username)) return;

  const targetId = ctx.match?.trim();
  if (!targetId || !/^\d+$/.test(targetId)) {
    return ctx.reply("ℹ️ Foydalanuvchini chiqarish uchun ID sini yozing:\nMisol: `/kick 123456789`", { parse_mode: 'Markdown' });
  }

  if (ADMIN_IDS.includes(targetId)) {
    return ctx.reply("⚠️ Bot egasini yoki adminni chiqarib bo'lmaydi!");
  }

  const user = storage.banUser(targetId);
  await ctx.reply(`🚫 Foydalanuvchi (ID: \`${targetId}\`) botdan muvaffaqiyatli chiqarildi!`, { parse_mode: 'Markdown' });

  try {
    await bot.api.sendMessage(targetId, `❌ Siz administrator tomonidan botdan chiqarildingiz.`);
  } catch (e) {}
});

// ⏳ Kutilayotgan a'zolar ro'yxati
bot.hears('⏳ Ruxsat kutilayotganlar', async (ctx) => {
  if (!isOwnerAdmin(ctx.from.id, ctx.from.username)) return;

  const stats = storage.getStats(ADMIN_IDS);
  const pendingUsers = stats.users.filter(u => u.status === 'pending');

  if (pendingUsers.length === 0) {
    await ctx.reply("✨ Hozirda ruxsat kutilayotgan yangi a'zolar yo'q.", {
      reply_markup: adminMenu,
    });
    return;
  }

  await ctx.reply(`⏳ <b>Tasdiqlash kutilayotgan a'zolar (${pendingUsers.length} ta):</b>`, { parse_mode: 'HTML' });

  for (const u of pendingUsers) {
    const inlineKeyboard = new InlineKeyboard()
      .text('✅ Ruxsat berish', `approve_${u.id}`)
      .text('❌ Rad etish', `reject_${u.id}`);

    await ctx.reply(
      `👤 <b>${u.firstName}</b> (${u.username ? '@' + u.username : 'yo\'q'})\n🆔 ID: <code>${u.id}</code>`,
      {
        parse_mode: 'HTML',
        reply_markup: inlineKeyboard,
      }
    );
  }
});

// =========================================================================
// 👁️ 1. KUZATUV PANELI (FAQAT EGA UCHUN — BOSHIDA YOPIQ TURADI)
// =========================================================================
function buildMonitoringView() {
  const settings = storage.getSettings();
  const isOn = Boolean(settings.liveMonitoring);

  const text =
`👁️ <b>KUZATUV PANELI (Faqat Ega uchun)</b>
━━━━━━━━━━━━━━━━━━━━
📡 <b>Hozirgi holat:</b> ${isOn ? '🟢 YOQILGAN (Faol)' : '🔴 YOPILGAN (O\'chirilgan)'}

${isOn
  ? '✅ Foydalanuvchilar botga yozgan har bir savol va AI javobi sizga jonli tarzda kelib turibdi.'
  : '🔒 Kuzatuv hozir yopiq. Foydalanuvchilarning suhbatlari sizga yuborilmayapti. Xohlagan paytingiz pastdagi tugma orqali yoqishingiz mumkin.'}`;

  const kb = new InlineKeyboard()
    .text(isOn ? '🔴 Kuzatuvni yopish (O\'chirish)' : '🟢 Kuzatuvni yoqish', isOn ? 'monitor_off' : 'monitor_on');

  return { text, kb };
}

async function openMonitoringPanel(ctx) {
  if (!isOwnerAdmin(ctx.from.id, ctx.from.username)) {
    return ctx.reply("⛔ Bu bo'lim faqat bot egasi (@kabilovkh) uchun!");
  }
  const { text, kb } = buildMonitoringView();
  await ctx.reply(text, { parse_mode: 'HTML', reply_markup: kb });
}

bot.hears('👁️ Kuzatuv paneli', openMonitoringPanel);
bot.command('kuzatuv', openMonitoringPanel);

bot.callbackQuery(/^monitor_(on|off)$/, async (ctx) => {
  if (!isOwnerAdmin(ctx.from.id, ctx.from.username)) {
    return ctx.answerCallbackQuery({ text: "⛔ Faqat bot egasi boshqara oladi!", show_alert: true });
  }
  const enable = ctx.match[1] === 'on';
  storage.updateSettings({ liveMonitoring: enable });

  const { text, kb } = buildMonitoringView();
  await ctx.editMessageText(text, { parse_mode: 'HTML', reply_markup: kb });
  await ctx.answerCallbackQuery({
    text: enable ? "🟢 Jonli kuzatuv yoqildi!" : "🔴 Jonli kuzatuv yopildi!",
  });
});

// =========================================================================
// 🕌 2. SIYRAT DARSLARI PANELI (FAQAT EGA UCHUN)
// =========================================================================
function buildSeerahInlineKb() {
  return new InlineKeyboard()
    .text('➡️ Keyingi siyrat darsi', 'seerah_next')
    .text('✨ AI bilan yangi dars', 'seerah_ai');
}

async function sendSeerahPanel(ctx, useAI = false, isEdit = false) {
  if (!isOwnerAdmin(ctx.from.id, ctx.from.username)) {
    if (isEdit) return ctx.answerCallbackQuery({ text: "⛔ Faqat bot egasi uchun!", show_alert: true });
    return ctx.reply("⛔ Siyrat darslari paneli faqat bot egasi (@kabilovkh) uchun!");
  }

  if (!isEdit) await ctx.replyWithChatAction('typing');
  const lesson = await getSeerahLesson({ useAI });
  const html = formatSeerahHtml(lesson, 'Har namozdan 5 daqiqa oldin avtomatik yuboriladi');
  const kb = buildSeerahInlineKb();

  if (isEdit) {
    await ctx.editMessageText(html, { parse_mode: 'HTML', reply_markup: kb });
    await ctx.answerCallbackQuery({ text: "Yangi siyrat darsi yuklandi!" });
  } else {
    await ctx.reply(html, { parse_mode: 'HTML', reply_markup: kb });
  }
}

bot.hears('🕌 Siyrat darslari', (ctx) => sendSeerahPanel(ctx, false, false));
bot.command('siyrat', (ctx) => sendSeerahPanel(ctx, false, false));
bot.callbackQuery('seerah_next', (ctx) => sendSeerahPanel(ctx, false, true));
bot.callbackQuery('seerah_ai', async (ctx) => {
  if (!isOwnerAdmin(ctx.from.id, ctx.from.username)) {
    return ctx.answerCallbackQuery({ text: "⛔ Faqat bot egasi uchun!", show_alert: true });
  }
  await ctx.answerCallbackQuery({ text: "✨ Yangi siyrat darsi tayyorlanmoqda..." });
  await sendSeerahPanel(ctx, true, true);
});

// =========================================================================
// 📖 3. HADIS DARSLARI PANELI (FAQAT EGA UCHUN — HAR KUNI 1 TA)
// =========================================================================
function buildHadithInlineKb(hadithId) {
  const settings = storage.getSettings();
  const dailyOn = Boolean(settings.dailyHadithEnabled);

  return new InlineKeyboard()
    .text('➡️ Keyingi hadis', 'hadis_next')
    .text('✨ Yangi hadis (AI)', 'hadis_ai').row()
    .text('🔊 Arabcha talaffuzini eshitish', `hadis_audio_${hadithId}`).row()
    .text(dailyOn ? '🟢 Kundalik hadis (08:00): YOQILGAN' : '🔴 Kundalik hadis: O\'CHIRILGAN', 'hadis_daily_toggle');
}

async function sendHadithPanel(ctx, useAI = false, isEdit = false) {
  if (!isOwnerAdmin(ctx.from.id, ctx.from.username)) {
    if (isEdit) return ctx.answerCallbackQuery({ text: "⛔ Faqat bot egasi uchun!", show_alert: true });
    return ctx.reply("⛔ Hadis darslari paneli faqat bot egasi (@kabilovkh) uchun!");
  }

  if (!isEdit) await ctx.replyWithChatAction('typing');
  const hadith = await getHadithLesson({ useAI });
  const hid = cacheHadithLesson(hadith);
  const html = formatHadithHtml(hadith, '📖 <b>HADIS DARSLARI PANELI (Faqat Ega uchun)</b>');
  const kb = buildHadithInlineKb(hid);

  if (isEdit) {
    await ctx.editMessageText(html, { parse_mode: 'HTML', reply_markup: kb });
    await ctx.answerCallbackQuery({ text: "Yangi hadis darsi yuklandi!" });
  } else {
    await ctx.reply(html, { parse_mode: 'HTML', reply_markup: kb });
  }
}

bot.hears('📖 Hadis darslari', (ctx) => sendHadithPanel(ctx, false, false));
bot.command('hadis', (ctx) => sendHadithPanel(ctx, false, false));
bot.callbackQuery('hadis_next', (ctx) => sendHadithPanel(ctx, false, true));
bot.callbackQuery('hadis_ai', async (ctx) => {
  if (!isOwnerAdmin(ctx.from.id, ctx.from.username)) {
    return ctx.answerCallbackQuery({ text: "⛔ Faqat bot egasi uchun!", show_alert: true });
  }
  await ctx.answerCallbackQuery({ text: "✨ Yangi sahih hadis tayyorlanmoqda..." });
  await sendHadithPanel(ctx, true, true);
});

bot.callbackQuery('hadis_daily_toggle', async (ctx) => {
  if (!isOwnerAdmin(ctx.from.id, ctx.from.username)) {
    return ctx.answerCallbackQuery({ text: "⛔ Faqat bot egasi uchun!", show_alert: true });
  }
  const current = storage.getSettings();
  const nextState = !current.dailyHadithEnabled;
  storage.updateSettings({ dailyHadithEnabled: nextState });

  const oldMarkup = ctx.callbackQuery.message?.reply_markup?.inline_keyboard || [];
  let hid = '';
  for (const row of oldMarkup) {
    for (const btn of row) {
      if (btn.callback_data?.startsWith('hadis_audio_')) {
        hid = btn.callback_data.replace('hadis_audio_', '');
      }
    }
  }

  await ctx.editMessageReplyMarkup({ reply_markup: buildHadithInlineKb(hid) });
  await ctx.answerCallbackQuery({
    text: nextState ? "🟢 Har kunlik hadis yoqildi!" : "🔴 Har kunlik hadis o'chirildi!",
  });
});

bot.callbackQuery(/^hadis_audio_(.+)$/, async (ctx) => {
  if (!isOwnerAdmin(ctx.from.id, ctx.from.username)) {
    return ctx.answerCallbackQuery({ text: "⛔ Faqat bot egasi uchun!", show_alert: true });
  }
  const hid = ctx.match[1];
  const hadith = getCachedHadith(hid);
  if (!hadith?.arabic) {
    return ctx.answerCallbackQuery({ text: "⚠️ Avval yangi hadis oching.", show_alert: true });
  }

  await ctx.answerCallbackQuery({ text: "🔊 Arabcha audio tayyorlanmoqda..." });
  let audioPath = null;
  try {
    await ctx.replyWithChatAction('record_voice');
    audioPath = await generateSpeech(hadith.arabic, 'ar');
    if (audioPath) {
      await ctx.replyWithVoice(new InputFile(audioPath), {
        caption: `📿 <b>${escapeHtml(hadith.title)}</b>`,
        parse_mode: 'HTML',
      });
    } else {
      await ctx.reply("⚠️ Ovoz yaratishda xatolik yuz berdi.");
    }
  } finally {
    if (audioPath && fs.existsSync(audioPath)) {
      try { fs.unlinkSync(audioPath); } catch (e) {}
    }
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
    const callerName = getCallerDisplayName(ctx.from);
    const welcomeUser = 
`📖 **Assalomu alaykum va rahmatullohi va barakotuh, ${callerName}!**

Men **jfme** — Qur'oni Karim oyatlari va Payg'ambarimiz (s.a.v.)ning sahih hadislari asosida savollarga aniq dalillar bilan javob beruvchi Islomiy ovozli yordamchingizman.

🎙️ Menga shunchaki **ovozli xabar (voice note)** yuboring — men sizga o'zbek, rus yoki ingliz tilida Qur'on va Hadislardan dalillar bilan ovozli javob beraman! 👇`;

    await ctx.reply(welcomeUser, {
      parse_mode: 'Markdown',
      reply_markup: userMenu,
    });
  }
});

// 🤖 Bot nimalar qila oladi (Imkoniyatlar)
async function sendFeaturesInfo(ctx) {
  const isAllowed = await checkUserAccess(ctx);
  if (!isAllowed) return;

  const isAdmin = isOwnerAdmin(ctx.from.id, ctx.from.username);
  const name = escapeHtml(getCallerDisplayName(ctx.from));

  const text = 
`✨ <b>Assalomu alaykum, ${name}!</b>
━━━━━━━━━━━━━━━━━━━━
🤖 <b>«jfme» AI Ovozli Bot Nimalar Qila Oladi?</b>
━━━━━━━━━━━━━━━━━━━━

🎙️ <b>1. Ovozli jonli muloqot:</b>
• Menga shunchaki ovozli xabar (voice) yuboring — men sizni eshitib, xuddi insondek ravon va samimiy ovozda javob qaytaraman.
• O'zbek, rus va ingliz tillarida erkin va to'siqsiz gaplasha olaman.

📖 <b>2. Qur'on va Sahih Hadislar bilan javob:</b>
• Barcha savollaringizga Islomiy go'zal odob, Qur'oni Karim suralari, oyat raqamlari va sahih hadislar (Imom Buxoriy, Imom Muslim) asosida aniq dalil bilan javob beraman.
• Dunyoviy mavzularda ham hikmatli va to'g'ri maslahat ko'rsataman.

📿 <b>3. Tajvid bilan duolar va suralar tilovati:</b>
• Istalgan duoni so'rang — arabcha asl matni (barcha harakatlari bilan), tajvidli o'qilishi, qoidalari va tarjimasini taqdim etaman.
• Duolarni arabcha qori ovozida, tajvid qoidalariga rioya qilgan holda audio shaklda o'qib beraman.

🕌 <b>4. Namoz, Tahajjud vaqtlari va 10 daqiqa oldin eslatish:</b>
• Toshkent vaqti bo'yicha 5 mahal namoz va Tahajjud vaqtlarini aniq hisoblab boraman.
• Har bir namoz va Tahajjuddan <b>10 daqiqa oldin</b> ismingiz bilan murojaat qilib, ibratli hikoya va hadislar bilan ibodatga hozirlik ko'rishni eslataman.
• Namoz vaqti kirganda esa takroriy eslatma beraman.

🧒 <b>5. Sodda tushuntirish («Yosh boladek»):</b>
• Agar biror mavzuni tushunmay qolsangiz yoki <i>«misol keltir»</i>, <i>«hikoya aytib ber»</i> desangiz, yosh bolaga tushuntirgandek sodda hayotiy misollar va ibratli hikoyalar bilan tushuntiraman.

⚡ <b>6. Zudlik bilan tezkor javob:</b>
• Matnli savollarga 1 soniyada darhol javob beraman.
• Suhbat tarixini xotirada saqlab, mantiqiy davomiy dialog olib boraman.

━━━━━━━━━━━━━━━━━━━━
💡 <i>Savol berish uchun shunchaki mikrofon tugmasini bosing yoki matn yozib yuboring!</i>`;

  await ctx.reply(text, {
    parse_mode: 'HTML',
    reply_markup: isAdmin ? adminMenu : userMenu,
  });
}

bot.hears(['🤖 Bot imkoniyatlari', 'Bot imkoniyatlari', 'Imkoniyatlar', 'nimalar qila oladi'], sendFeaturesInfo);
bot.command(['features', 'imkoniyatlar'], sendFeaturesInfo);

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
    const callerName = getCallerDisplayName(ctx.from);
    const { lang, transcript, answer, audioText } = await processAudioWithGemini(localVoicePath, session.history, callerName);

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

    const callerName = getCallerDisplayName(ctx.from);
    const { lang, answer, audioText } = await processTextWithGemini(text, session.history, callerName);

    session.history.push({ role: 'user', content: text });
    session.history.push({ role: 'assistant', content: answer });
    if (session.history.length > 8) {
      session.history = session.history.slice(-8);
    }

    // 1-QADAM: Matnli javobni DARHOL yuborish (juda tez, foydalanuvchi kutib qolmasligi uchun)
    await ctx.reply(answer, {
      reply_markup: isAdmin ? adminMenu : userMenu,
    });

    // 2-QADAM: Adminga jonli kuzatuv xabarini yuborish
    notifyAdminAboutChat(ctx.from, text, answer, false).catch(() => {});

    // 3-QADAM: Agar foydalanuvchi duo, oyat yoki ovoz so'ragan bo'lsa, tajvidli ovoz bilan ham yuborish
    const lower = text.toLowerCase();
    const wantsAudio = lower.includes('duo') || 
                       lower.includes('suras') || 
                       lower.includes('oyat') || 
                       lower.includes('ovoz') || 
                       lower.includes('tajvid') || 
                       lower.includes('o\'qi') || 
                       lower.includes('eshit');

    if (wantsAudio) {
      ctx.replyWithChatAction('record_voice').catch(() => {});
      audioReplyPath = await generateSpeech(audioText || answer, lang);
      if (audioReplyPath) {
        await ctx.replyWithVoice(new InputFile(audioReplyPath));
      }
    }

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
    startPrayerReminderService(bot, ADMIN_IDS);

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
