import axios from 'axios';
import { storage } from './storage.js';

let cachedTimings = null;
let lastFetchDate = null;
const notified10Min = new Set(); // "2026-11-30_Dhuhr_10m"
const notifiedExact = new Set(); // "2026-11-30_Dhuhr_exact"

// Namoz nomlarining o'zbekcha ifodalari
const prayerNames = {
  Fajr: 'Bomdod',
  Dhuhr: 'Peshin',
  Asr: 'Asr',
  Maghrib: 'Shom',
  Isha: 'Xufton',
};

// Har bir namoz uchun ibratli hikmatlar va qisqa hadislar
const prayerWisdoms = {
  Fajr: [
    `«Kim bomdod namozini o'qisa, u kishi Alloh taoloning panohida (omonatida) bo'ladi». (Imom Muslim rivoyati)\n\nIbrat: Yangi kunni Robbimizning ibodati bilan boshlang, shunda butun kuningiz barakali va oson kechadi.`,
    `«Bomdod namozining ikki rakat sunnati dunyo va undagi barcha narsalardan yaxshiroqdir». (Imom Muslim rivoyati)\n\nIbrat: Ertalabki uyquni yengib qilingan sajdada butun dunyo boyliklaridan ulug'roq saodat bor.`,
  ],
  Dhuhr: [
    `«Albatta, peshin vaqtida osmon eshiklari ochiladi va men bu soatda solih amalim ko'tarilishini yaxshi ko'raman». (Imom Termiziy rivoyati)\n\nIbrat: Kun o'rtasidagi dunyo yugur-yuguridan bir lahza to'xtab, qalbimizni Allohning zikri ila orom oldiraylik.`,
    `«Namoz – mo'minning me'rojidir». Kundalik ishlaringizda Allohdan baraka so'rashning eng afzal vaqti keldi.`,
  ],
  Asr: [
    `«Asr namozini tark etgan kishining amallari zoye bo'ladi». (Imom Buxoriy rivoyati)\n\nIbrat: Qancha band bo'lmaylik, asr namozini o'z vaqtida ado etish rizqimizga va umrimizga baraka keltiradi.`,
    `Payg'ambarimiz (s.a.v.) shunday deganlar: «Kechasi va kunduzi sizlarni navbatma-navbat kuzatib turuvchi farishtalar asr va bomdod namozlarida jamlanadilar». Farishtalar sizni sajdada ko'rishsin.`,
  ],
  Maghrib: [
    `«Bandaning Allohga eng yaqin bo'lgan onlari sajdada turgan vaqtidir. Bas, sajdada duoni ko'paytiringlar». (Imom Muslim rivoyati)\n\nIbrat: Quyosh botib, kun yakunlanmoqda. Bugungi kunimizdagi xatolarimizga istig'for aytib, shom namoziga shoshilaylik.`,
    `Bir donishmand aytgan ekan: «Dunyoni deb g'am chekma, axir u seniki emas. Oxiratingni deb g'am chek, axir borar joying o'sha yerdir».`,
  ],
  Isha: [
    `«Agar odamlar xufton va bomdod namozlaridagi savobni bilganlarida edi, emaklab bo'lsa ham bu namozlarga kelgan bo'lardilar». (Imom Buxoriy va Muslim rivoyatlari)\n\nIbrat: Kunni go'zal ibodat va xotirjamlik bilan yakunlang. Tungi ibodat qalbga orom va nur bag'ishlaydi.`,
    `Payg'ambarimiz (s.a.v.) aytganlar: «Kim xufton namozini jamoat bilan o'qisa, go'yo kechaning yarmini bedor o'tkazibdi».`,
  ],
};

function getRandomWisdom(prayerKey) {
  const list = prayerWisdoms[prayerKey] || prayerWisdoms.Dhuhr;
  return list[Math.floor(Math.random() * list.length)];
}

function getTashkentNow() {
  const now = new Date();
  const timeStr = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Tashkent',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(now);

  const dateStr = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Tashkent',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);

  const [hour, minute, second] = timeStr.split(':').map(Number);
  return { dateStr, hour, minute, second, totalMinutes: hour * 60 + minute };
}

export async function fetchPrayerTimes() {
  const { dateStr } = getTashkentNow();
  if (cachedTimings && lastFetchDate === dateStr) {
    return cachedTimings;
  }

  try {
    const url = 'https://api.aladhan.com/v1/timingsByCity?city=Tashkent&country=Uzbekistan&school=1';
    const response = await axios.get(url, { timeout: 8000 });
    const data = response.data?.data;

    if (data && data.timings) {
      cachedTimings = {
        timings: data.timings,
        hijri: data.date?.hijri,
        gregorian: data.date?.readable,
      };
      lastFetchDate = dateStr;
      return cachedTimings;
    }
  } catch (error) {
    console.error('Aladhan API dan namoz vaqtlarini olishda xatolik:', error.message);
  }

  return cachedTimings;
}

export async function getPrayerTimesText() {
  const data = await fetchPrayerTimes();
  if (!data || !data.timings) {
    return "⚠️ Hozirda namoz vaqtlarini yuklab bo'lmadi. Iltimos, birozdan so'ng qayta urinib ko'ring.";
  }

  const t = data.timings;
  const hijri = data.hijri ? `${data.hijri.day} ${data.hijri.month.en} ${data.hijri.year}-yil` : '';

  return (
`🕌 **Bugungi Namoz Vaqtlari (Toshkent shahri):**
📅 *${data.gregorian || ''}* ${hijri ? `(${hijri})` : ''}
━━━━━━━━━━━━━━━━━━━━
🌅 **Bomdod:** ${t.Fajr}
☀️ **Quyosh:** ${t.Sunrise}
☀️ **Peshin:** ${t.Dhuhr}
⛅ **Asr:** ${t.Asr}
🌆 **Shom:** ${t.Maghrib}
🌌 **Xufton:** ${t.Isha}
━━━━━━━━━━━━━━━━━━━━
⏰ *Eslatma: Bot har bir namoz vaqtidan 10 daqiqa oldin sizning ismingizni aytib, ibratli hikmat bilan eslatib turadi.*`
  );
}

/**
 * Namoz eslatma xizmati
 * 1) 10 daqiqa oldin: ismini aytib ibratli hikmat bilan eslatma
 * 2) Aniq vaqtida: takroriy (3 martagacha) ovozli / matnli chaqiriq
 */
export function startPrayerReminderService(bot, soleAdminId) {
  console.log('🕌 Namoz vaqtlari eslatma xizmati ishga tushdi...');

  setInterval(async () => {
    try {
      const now = getTashkentNow();
      const data = await fetchPrayerTimes();
      if (!data || !data.timings) return;

      const mainPrayers = ['Fajr', 'Dhuhr', 'Asr', 'Maghrib', 'Isha'];

      // Barcha tasdiqlangan foydalanuvchilar va Adminlar
      const allUsers = storage.getAllUsers();
      const recipients = [];
      const adminList = Array.isArray(soleAdminId) ? soleAdminId.map(String) : [String(soleAdminId)];

      // Adminlarni qo'shish
      for (const aId of adminList) {
        const adminUser = storage.getUser(aId);
        recipients.push({
          id: aId,
          name: adminUser?.firstName || 'Khasanboy',
        });
      }

      // Boshqa tasdiqlangan a'zolarni qo'shish
      for (const u of Object.values(allUsers)) {
        if (!adminList.includes(String(u.id)) && u.status === 'approved') {
          recipients.push({
            id: u.id,
            name: u.firstName || 'Birodarim',
          });
        }
      }

      for (const pKey of mainPrayers) {
        const timeStr = data.timings[pKey];
        if (!timeStr) continue;

        const [pHour, pMin] = timeStr.split(':').map(Number);
        const prayerTotalMinutes = pHour * 60 + pMin;
        const reminder10Min = prayerTotalMinutes - 10;
        const prayerName = prayerNames[pKey] || pKey;

        // 1) 10 DAQIQA OLDIN ESLATMA
        const tag10m = `${now.dateStr}_${pKey}_10m`;
        if (now.totalMinutes === reminder10Min && !notified10Min.has(tag10m)) {
          notified10Min.add(tag10m);

          const wisdom = getRandomWisdom(pKey);

          for (const user of recipients) {
            const text = 
`🔔 **${user.name}, NAMOZ VAQTI ESLATMASI (10 daqiqa qoldi!)**

🕌 **${prayerName} namozi** vaqti kirishiga 10 daqiqa qoldi!
⏰ **Namoz vaqti:** \`${timeStr}\` (Toshkent vaqti)

📖 **Ibratli hikmat:**
${wisdom}

🤲 *${user.name}, tahorat olib, namozga hozirlik ko'raylik. Ibodatingizni Alloh qabul qilsin!*`;

            try {
              await bot.api.sendMessage(user.id, text, { parse_mode: 'Markdown' });
            } catch (err) {
              console.error(`10m eslatma xatosi (ID: ${user.id}):`, err.message);
            }
          }
        }

        // 2) NAMOZ VAQTI BO'LGANDA CHAQIRIQ (Aniq vaqtida va 3 daqiqa oraliq bilan)
        const tagExact = `${now.dateStr}_${pKey}_exact`;
        if (now.totalMinutes === prayerTotalMinutes && !notifiedExact.has(tagExact)) {
          notifiedExact.add(tagExact);

          for (const user of recipients) {
            const urgentText = 
`📢 **${user.name}, ${prayerName.toUpperCase()} NAMOZI VAQTI BO'LDI!**

🕌 **${user.name}**, namozni o'z vaqtida ado etish Allohga eng sevimli amallardandir!
⏰ Vaqt: \`${timeStr}\`

*«Albatta, namoz mo'minlarga vaqtida tayinlangan farzdir». (Niso surasi, 103-oyat)*
Namozga shoshiling!`;

            try {
              await bot.api.sendMessage(user.id, urgentText, { parse_mode: 'Markdown' });
            } catch (err) {
              console.error(`Exact eslatma xatosi (ID: ${user.id}):`, err.message);
            }

            // Agar ko'tarmasa / o'qimasa deb, 2 va 4 daqiqadan so'ng yana 2 marta (jami 3 marta) eslatma yuborish
            setTimeout(async () => {
              try {
                await bot.api.sendMessage(user.id, `🔔 **${user.name} (2-eslatma):** ${prayerName} namoziga turdingizmi? Ibodatni kechiktirmang!`, { parse_mode: 'Markdown' });
              } catch (e) {}
            }, 120000); // 2 daqiqadan so'ng

            setTimeout(async () => {
              try {
                await bot.api.sendMessage(user.id, `🔔 **${user.name} (3-eslatma):** ${prayerName} namozi vaqti o'tib ketmasin. Alloh ibodatlaringizni qabul qilsin!`, { parse_mode: 'Markdown' });
              } catch (e) {}
            }, 240000); // 4 daqiqadan so'ng
          }
        }
      }
    } catch (e) {
      console.error('Prayer scheduler xatoligi:', e.message);
    }
  }, 30000);
}
