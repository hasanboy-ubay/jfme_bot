import axios from 'axios';
import { storage } from './storage.js';
import {
  getSeerahLesson,
  getHadithLesson,
  formatSeerahHtml,
  formatHadithHtml,
} from './islamic_lessons.js';

export const BRODAR_ID = '7891715364';

let cachedTimings = null;
let lastFetchDate = null;
const notified10Min = new Set();        // "2026-12-11_Dhuhr_10m"
const notifiedExact = new Set();        // "2026-12-11_Dhuhr_exact"
const notified5MinSeerah = new Set();   // "2026-12-11_Dhuhr_5m_seerah"
const notifiedDailyHadith = new Set();  // "2026-12-11"

// Namoz nomlarining o'zbekcha ifodalari
const prayerNames = {
  Tahajjud: 'Tahajjud',
  Fajr: 'Bomdod',
  Dhuhr: 'Peshin',
  Asr: 'Asr',
  Maghrib: 'Shom',
  Isha: 'Xufton',
};

// Har bir namoz uchun ibratli hikmatlar va qisqa hadislar
const prayerWisdoms = {
  Tahajjud: [
    `«Farz namozlaridan keyingi eng afzal namoz — tungi (tahajjud) namozidir». (Imom Muslim rivoyati)\n\nIbrat: Hamma uyquda yotgan sokin kechada Robbimiz bilan yolg'iz suhbatlashib, qalbingizdagi barcha duolarni so'rab oling.`,
    `«Robbimiz har kechaning oxirgi uchdan birida: “Kim Menga duo qiladi, ijobat qilay; kim Mendan so'raydi, beray; kim istig'for aytadi, mag'firat qilay”, deb nido qiladi». (Imom Buxoriy rivoyati)`,
  ],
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

// Brodar (ID: 7891715364) uchun 3-eslatmada yuboriladigan ma'noli va taskin beruvchi xabarlar
const BRODAR_3RD_MESSAGES = [
  (prayerName) =>
    `🔔 *Brodar (3-eslatma):* ${prayerName} namozi vaqti o'tib ketmasin!\n\n` +
    `🤝 *Brodar, ahvolingiz yaxshimi? Hasanboy so'rayapti.*\n` +
    `Hech nimani o'ylamang, hammasi o'tkinchi — bu dunyo zarracha siqilishimizga arzimaydi. Bugun tashvish bo'lib ko'ringan narsa ertaga xotiraga aylanadi, ammo Alloh uchun qilingan birgina sajda abadiy saodatga sabab bo'ladi. Qalbingizni keng qiling, Robbingizga suyaning!`,

  (prayerName) =>
    `🔔 *Brodar (3-eslatma):* ${prayerName} namoziga turing, qalb xotirjamligi sajdada!\n\n` +
    `🤝 *Brodar, ahvolingiz yaxshimi? Hasanboy so'rayapti.*\n` +
    `Hech nimani o'ylamang, hammasi o'tkinchi — bu dunyo zarracha siqilishimizga arzimaydi. Dunyo ishlari tugamaydi, umr esa oqib bormoqda. Eng og'ir yuklaringizni ham joynamoz ustida Allohga topshiring, U Zot bandalariga O'zi kifoyadir!`,

  (prayerName) =>
    `🔔 *Brodar (3-eslatma):* ${prayerName} namozini kechiktirmang, Brodar!\n\n` +
    `🤝 *Brodar, ahvolingiz yaxshimi? Hasanboy so'rayapti.*\n` +
    `Hech nimani o'ylamang, hammasi o'tkinchi — bu dunyo zarracha siqilishimizga arzimaydi. «Albatta, qiyinchilik bilan birga yengillik bordir» (Sharh surasi, 6-oyat). Har qanday g'am va sinov vaqtinchalik mehmon xolos; namoz esa qalbingizga chinakam nur va osoyishtalik olib keladi.`,

  (prayerName) =>
    `🔔 *Brodar (3-eslatma):* ${prayerName} namoziga shoshiling, Brodar!\n\n` +
    `🤝 *Brodar, ahvolingiz yaxshimi? Hasanboy so'rayapti.*\n` +
    `Hech nimani o'ylamang, hammasi o'tkinchi — bu dunyo zarracha siqilishimizga arzimaydi. Rizqimiz ham, taqdirimiz ham Mehribon Allohning qo'lida. Tabassum qiling va Rabbimiz huzurida ikki rakat namoz bilan ruhingizni dam oldiring.`,
];

function getBrodar3rdMessage(prayerName) {
  const fn = BRODAR_3RD_MESSAGES[Math.floor(Math.random() * BRODAR_3RD_MESSAGES.length)];
  return fn(prayerName);
}

function getRandomWisdom(prayerKey) {
  const list = prayerWisdoms[prayerKey] || prayerWisdoms.Dhuhr;
  return list[Math.floor(Math.random() * list.length)];
}

function cleanTimeStr(raw) {
  if (!raw || typeof raw !== 'string') return null;
  const match = raw.trim().match(/^(\d{1,2}):(\d{2})/);
  if (!match) return null;
  return `${match[1].padStart(2, '0')}:${match[2]}`;
}

function timeToMinutes(timeStr) {
  const cleaned = cleanTimeStr(timeStr);
  if (!cleaned) return null;
  const [h, m] = cleaned.split(':').map(Number);
  return h * 60 + m;
}

function minutesToTimeStr(totalMins) {
  const normalized = ((totalMins % 1440) + 1440) % 1440;
  const h = Math.floor(normalized / 60);
  const m = normalized % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function getTahajjudTimeStr(timings) {
  const lastThird = cleanTimeStr(timings.Lastthird);
  if (lastThird) return lastThird;

  const fajrMins = timeToMinutes(timings.Fajr);
  if (fajrMins !== null) {
    return minutesToTimeStr(fajrMins - 60);
  }
  return '04:00';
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
  const tahajjudTime = getTahajjudTimeStr(t);
  const hijri = data.hijri ? `${data.hijri.day} ${data.hijri.month.en} ${data.hijri.year}-yil` : '';

  return (
`🕌 **Bugungi Namoz Vaqtlari (Toshkent shahri):**
📅 *${data.gregorian || ''}* ${hijri ? `(${hijri})` : ''}
━━━━━━━━━━━━━━━━━━━━
🌙 **Tahajjud:** ${tahajjudTime}
🌅 **Bomdod:** ${cleanTimeStr(t.Fajr) || t.Fajr}
☀️ **Quyosh:** ${cleanTimeStr(t.Sunrise) || t.Sunrise}
☀️ **Peshin:** ${cleanTimeStr(t.Dhuhr) || t.Dhuhr}
⛅ **Asr:** ${cleanTimeStr(t.Asr) || t.Asr}
🌆 **Shom:** ${cleanTimeStr(t.Maghrib) || t.Maghrib}
🌌 **Xufton:** ${cleanTimeStr(t.Isha) || t.Isha}
━━━━━━━━━━━━━━━━━━━━
⏰ *Eslatma: Bot har bir namoz (va Tahajjud) vaqtidan 10 daqiqa oldin ismingiz bilan ibratli hikmat yuborib eslatib turadi.*`
  );
}

/**
 * Namoz, Tahajjud, Ega uchun 5 daqiqa oldingi Siyrat va Kunlik Hadis xizmati
 */
export function startPrayerReminderService(bot, soleAdminId) {
  console.log('🕌 Namoz vaqtlari, Tahajjud, Siyrat va Kunlik Hadis xizmati ishga tushdi...');

  setInterval(async () => {
    try {
      const now = getTashkentNow();
      const data = await fetchPrayerTimes();
      if (!data || !data.timings) return;

      const ownerIds = Array.isArray(soleAdminId) ? soleAdminId.map(String) : [String(soleAdminId)];

      // ---------------------------------------------------------
      // A) FAQAT EGA UCHUN: HAR KUNI 1 TA HADIS DARSI (08:00 dan keyin)
      // ---------------------------------------------------------
      const settings = storage.getSettings();
      if (
        settings.dailyHadithEnabled &&
        now.hour >= 8 &&
        settings.lastHadithDate !== now.dateStr &&
        !notifiedDailyHadith.has(now.dateStr)
      ) {
        notifiedDailyHadith.add(now.dateStr);
        storage.updateSettings({ lastHadithDate: now.dateStr });

        try {
          const hadith = await getHadithLesson({ useAI: true });
          const hadithHtml = formatHadithHtml(hadith, '📖 <b>BUGUNGI KUNLIK HADIS DARSI</b>');
          for (const aId of ownerIds) {
            try {
              await bot.api.sendMessage(aId, hadithHtml, { parse_mode: 'HTML' });
            } catch (e) {
              console.error(`Kunlik hadis yuborishda xatolik (${aId}):`, e.message);
            }
          }
        } catch (err) {
          console.error('Kunlik hadis tayyorlash xatoligi:', err.message);
        }
      }

      // ---------------------------------------------------------
      // B) FOYDALANUVCHILAR RO'YXATINI YIG'ISH
      // ---------------------------------------------------------
      const allUsers = storage.getAllUsers();
      const recipients = [];

      for (const aId of ownerIds) {
        const adminUser = storage.getUser(aId);
        recipients.push({
          id: aId,
          name: adminUser?.firstName || 'Hasanboy',
          isBrodar: false,
        });
      }

      for (const u of Object.values(allUsers)) {
        if (!ownerIds.includes(String(u.id)) && u.status === 'approved') {
          const isBrodar = String(u.id) === BRODAR_ID;
          recipients.push({
            id: u.id,
            name: isBrodar ? 'Brodar' : (u.firstName || 'Birodarim'),
            isBrodar,
          });
        }
      }

      // 5 mahal farz namozlar + Tahajjud
      const mainPrayers = ['Fajr', 'Dhuhr', 'Asr', 'Maghrib', 'Isha'];
      const allTrackedPrayers = ['Tahajjud', ...mainPrayers];
      const tahajjudTimeStr = getTahajjudTimeStr(data.timings);

      for (const pKey of allTrackedPrayers) {
        const timeStr = pKey === 'Tahajjud' ? tahajjudTimeStr : cleanTimeStr(data.timings[pKey]);
        if (!timeStr) continue;

        const prayerTotalMinutes = timeToMinutes(timeStr);
        if (prayerTotalMinutes === null) continue;

        const reminder10Min = (prayerTotalMinutes - 10 + 1440) % 1440;
        const reminder5Min = (prayerTotalMinutes - 5 + 1440) % 1440;
        const prayerName = prayerNames[pKey] || pKey;

        // 1) 10 DAQIQA OLDIN NAMOZ / TAHAJJUD ESLATMASI (Barcha tasdiqlanganlarga)
        const tag10m = `${now.dateStr}_${pKey}_10m`;
        if (now.totalMinutes === reminder10Min && !notified10Min.has(tag10m)) {
          notified10Min.add(tag10m);
          const wisdom = getRandomWisdom(pKey);

          for (const user of recipients) {
            const brodarGreeting = user.isBrodar
              ? `\n🤝 *Brodar, ahvolingiz yaxshimi? Hasanboy so'rayapti!*\n`
              : '';

            const text =
`🔔 **${user.name}, ${pKey === 'Tahajjud' ? 'TAHAJJUD' : 'NAMOZ'} VAQTI ESLATMASI (10 daqiqa qoldi!)**
${brodarGreeting}
🕌 **${prayerName} namozi** vaqti kirishiga 10 daqiqa qoldi!
⏰ **Vaqt:** \`${timeStr}\` (Toshkent vaqti)

📖 **Ibratli hikmat:**
${wisdom}

🤲 *${user.name}, tahorat olib, ibodatga hozirlik ko'raylik. Alloh ibodatingizni qabul qilsin!*`;

            try {
              await bot.api.sendMessage(user.id, text, { parse_mode: 'Markdown' });
            } catch (err) {
              console.error(`10m eslatma xatosi (ID: ${user.id}):`, err.message);
            }
          }
        }

        // 2) FAQAT EGA UCHUN: 5 MAHAL NAMOZDAN 5 DAQIQA OLDIN SIYRAT DARSI VA TAFAKKUR
        if (mainPrayers.includes(pKey)) {
          const tag5m = `${now.dateStr}_${pKey}_5m_seerah`;
          if (now.totalMinutes === reminder5Min && !notified5MinSeerah.has(tag5m)) {
            notified5MinSeerah.add(tag5m);

            try {
              const lesson = await getSeerahLesson({ useAI: true, prayerName });
              const seerahHtml = formatSeerahHtml(lesson, `${prayerName} namoziga 5 daqiqa qoldi (${timeStr})`);

              for (const aId of ownerIds) {
                try {
                  await bot.api.sendMessage(aId, seerahHtml, { parse_mode: 'HTML' });
                } catch (err) {
                  console.error(`5m Siyrat xatosi (Admin: ${aId}):`, err.message);
                }
              }
            } catch (err) {
              console.error('Siyrat darsini yuborishda xatolik:', err.message);
            }
          }
        }

        // 3) ANIQ VAQTIDA CHAQIRIQ + 2 VA 4 DAQIQADAN SO'NG TAKRORIY ESLATMALAR
        const tagExact = `${now.dateStr}_${pKey}_exact`;
        if (now.totalMinutes === prayerTotalMinutes && !notifiedExact.has(tagExact)) {
          notifiedExact.add(tagExact);

          for (const user of recipients) {
            const brodarGreeting = user.isBrodar
              ? `\n🤝 *Brodar, ahvolingiz yaxshimi? Hasanboy so'rayapti!*\n`
              : '';

            const urgentText =
`📢 **${user.name}, ${prayerName.toUpperCase()} NAMOZI VAQTI BO'LDI!**
${brodarGreeting}
🕌 **${user.name}**, namozni o'z vaqtida ado etish Allohga eng sevimli amallardandir!
⏰ Vaqt: \`${timeStr}\`

*«Albatta, namoz mo'minlarga vaqtida tayinlangan farzdir». (Niso surasi, 103-oyat)*
Ibodatga shoshiling!`;

            try {
              await bot.api.sendMessage(user.id, urgentText, { parse_mode: 'Markdown' });
            } catch (err) {
              console.error(`Exact eslatma xatosi (ID: ${user.id}):`, err.message);
            }

            // 2-eslatma (+2 daqiqa)
            setTimeout(async () => {
              try {
                const msg2 = user.isBrodar
                  ? `🔔 *Brodar (2-eslatma):* ${prayerName} namoziga turdingizmi?\n\n🤝 *Brodar, ahvolingiz yaxshimi? Hasanboy so'rayapti.* Ibodatni kechiktirmang, Alloh barcha ishlaringizni yengil qilsin!`
                  : `🔔 **${user.name} (2-eslatma):** ${prayerName} namoziga turdingizmi? Ibodatni kechiktirmang!`;
                await bot.api.sendMessage(user.id, msg2, { parse_mode: 'Markdown' });
              } catch (e) {}
            }, 120000);

            // 3-eslatma (+4 daqiqa)
            setTimeout(async () => {
              try {
                const msg3 = user.isBrodar
                  ? getBrodar3rdMessage(prayerName)
                  : `🔔 **${user.name} (3-eslatma):** ${prayerName} namozi vaqti o'tib ketmasin. Alloh ibodatlaringizni qabul qilsin!`;
                await bot.api.sendMessage(user.id, msg3, { parse_mode: 'Markdown' });
              } catch (e) {}
            }, 240000);
          }
        }
      }
    } catch (e) {
      console.error('Prayer scheduler xatoligi:', e.message);
    }
  }, 30000);
}
