import { askGeminiPlain } from './ai.js';
import { storage } from './storage.js';

export function escapeHtml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export const SEERAH_LESSONS = [
  {
    title: "1-dars: «As-Sodiqul Amin» — Vahiydan avvalgi pokiza hayot",
    story: "Payg'ambarimiz Muhammad (s.a.v.) payg'ambarlik kelishidan oldin ham Makka ahli orasida eng ishonchli va rostgo'y inson edilar. Hatto eng ashaddiy dushmanlari ham qimmatbaho omonatlarini u zotga saqlashga berishardi.",
    tafakkur: "Insonning so'zi va amali bir bo'lsa, atrofdagilar qalbida ishonch uyg'onadi. Bugun biz ham bergan va'damizga vafo qilib, omonatdorlikda Nabiy (s.a.v.) ga ergashaylik."
  },
  {
    title: "2-dars: Hiro g'oridagi vahiy va Xadicha (r.a.) daldasi",
    story: "Ilk vahiy tushganda Payg'ambarimiz (s.a.v.) hayajon bilan uyga qaytib, Xadicha onamizga: «O'zimdan qo'rqyapman», dedilar. Xadicha (r.a.): «Aslo qo'rqmang! Alloh sizni hech qachon xor qilmaydi, chunki siz silai rahm qilasiz, muhtojlarga yordam berasiz», deb tasalli berdilar.",
    tafakkur: "Yaxshilik qilgan va qarindoshlar holidan xabar olgan bandani Alloh taolo og'ir kunlarda aslo yolg'iz tashlab qo'ymaydi. Yaxshilik — qalqondir."
  },
  {
    title: "3-dars: Toif safaridagi sabr va kechirimlilik",
    story: "Toif ahli Payg'ambarimiz (s.a.v.) ni toshbo'ron qilib, muborak oyoqlarini qonatdi. Tog' farishtasi kelib: «Amr qiling, bu ikki tog'ni ularning ustiga yopib yuboray», deganda, Rahmat Payg'ambari: «Yo'q, balki Alloh bularning zurriyotidan O'ziga ibodat qiladigan kishilarni chiqarar», deb duo qildilar.",
    tafakkur: "Qalbingizni og'ritgan odamdan o'ch olishga kuchingiz yetsa-da kechira olish — haqiqiy qahramonlikdir. Sabr va rahmat bilan qilingan duo tarixni o'zgartiradi."
  },
  {
    title: "4-dars: Isro va Me'roj — Namoz hadyasi",
    story: "Payg'ambarimiz (s.a.v.) eng mahzun «Huzn yili»da Alloh huzuriga — Me'rojga ko'tarildilar. Barcha ibodatlar yerda farz qilingan bo'lsa, besh mahal namoz bevosita samoda, Parvardigorning ulug' hadyasi sifatida berildi.",
    tafakkur: "Har gal tahorat olib namozga turganimizda, bu oddiy vazifa emas, balki mo'min uchun Alloh bilan yuzma-yuz suhbatlashish «Me'roji» ekanini his qilaylik."
  },
  {
    title: "5-dars: Savr g'oridagi tavakkul — «Qo'rqma, Alloh biz bilan»",
    story: "Hijrat chog'ida mushriklar Savr g'ori og'zigacha yetib kelishdi. Abu Bakr (r.a.) xavotirga tushganda, Rasululloh (s.a.v.) xotirjamlik bilan: «Ey Abu Bakr, uchinchisi Alloh bo'lgan ikki kishi haqida nima deb o'ylaysan? Mahzun bo'lma, albatta Alloh biz bilan birgadir», dedilar.",
    tafakkur: "Har qanday chorasiz vaziyatda ham qo'limizdan kelgan sababni qilib, qalbimiz bilan Allohga suyansak, ko'rinmas najot eshiklari albatta ochiladi."
  },
  {
    title: "6-dars: Madinadagi ilk qadam — Birodarlik va masjid",
    story: "Payg'ambarimiz (s.a.v.) Madinaga kirib kelganlarida birinchi navbatda masjid qurdilar va muhojirlar bilan ansorlarni o'zaro birodar tutintirdilar. Ansorlar uy-joyi, mol-mulkini birodarlari bilan teng bo'lishdilar.",
    tafakkur: "Jamiyatning mustahkamligi qalb yaqinligi va birodarlikda. Bir musulmon birodarimizning og'irini yengil qilish — Robbimizga eng suyukli amallardandir."
  },
  {
    title: "7-dars: Badr kechasidagi tazarru va duo",
    story: "Badr jangidan bir kecha avval qo'shin soni oz, quroli kam edi. Rasululloh (s.a.v.) tonggacha sajdada turib, muborak yelkalari rido tushib ketguncha Allohga yolvorib duo qildilar va Rabbimiz ularga O'z nusratini yubordi.",
    tafakkur: "G'alaba va muvaffaqiyat faqat moddiy kuch bilan emas, balki tunlari Allohga qilingan samimiy iltijo va tazarru bilan keladi."
  },
  {
    title: "8-dars: Hudaybiya sulhi — Uzoqni ko'rgan hikmat",
    story: "Hudaybiya shartnomasi tashqaridan musulmonlar zarariga o'xshab ko'rindi, sahobalar ham mahzun bo'ldi. Ammo Rasululloh (s.a.v.) sabr bilan sulh tuzdilar. Qur'on esa buni «Ochiq-oydin Fath» deb atadi, chunki tinchlik yillarida Islom shiddat bilan yoyildi.",
    tafakkur: "Ba'zan biz mag'lubiyat yoki kechikish deb bilgan ishlar ortida Allohning ulkan hikmati va yaxshiligi yashiringan bo'ladi. Shoshqaloqlik qilmaylik."
  },
  {
    title: "9-dars: Makka fathi — Tarixdagi eng buyuk afv",
    story: "Yillar davomida zulm qilgan Makka mushriklari taslim bo'lib bosh egib turgan paytda Rasululloh (s.a.v.): «Boringlar, barchangiz ozodsizlar!» deya hammalarini kechirdilar. Qasos o'rniga rahmat ustun keldi.",
    tafakkur: "Qalbni kin va adovatdan tozalash inson ruhiga cheksiz yengillik beradi. Afv etish — Rabbimizning sifati bilan xulqlanishdir."
  },
  {
    title: "10-dars: Bolalar va zaiflarga cheksiz mehr",
    story: "Rasululloh (s.a.v.) namoz o'qiyotganlarida nabiralari Hasan va Husayn yelkalari ustiga chiqib olishsa, ular tushmaguncha sajdani uzaytirar edilar. Yig'lagan go'dak ovozini eshitsalar, onasi qiynalmasin deb namozni qisqartirar edilar.",
    tafakkur: "Katta ibodat ham mehr-shafqatga to'sqinlik qilmaydi. Oila va farzandlarimizga muloyimlik ko'rsatish — chin nabaviy sunnatdir."
  },
  {
    title: "11-dars: Vado xutbasi — Omonat va tenglik vasiyati",
    story: "Vado hajida 100 mingdan ziyod sahoba oldida Rasululloh (s.a.v.): «Arabning arab bo'lmagandan ustunligi faqat taqvodadir», dedilar va ayollar haqqini saqlashni, sudxo'rlikni tark etishni, Qur'on va Sunnatni mahkam tutishni vasiyat qildilar.",
    tafakkur: "Inson qadri boyligi yoki nasabi bilan emas, qalbidagi taqvo va yaxshi amali bilan o'lchanadi. Har bir inson bilan adolatli muomala qilaylik."
  },
  {
    title: "12-dars: So'nggi lahzalar — «Namozga va qo'l ostingizdagilarga ehtiyot bo'ling»",
    story: "Payg'ambarimiz (s.a.v.) rafiqul a'loga rihlat qilayotgan so'nggi damlarida ham ummat g'amida edilar va muborak lablaridan: «Namozni, namozni va qo'l ostingizdagilarni saqlang!» degan vasiyat yangradi.",
    tafakkur: "Eng oxirgi nafaslarida ham bizning ibodatimizni o'ylagan Payg'ambarimizga (s.a.v.) salovot aytib, bugungi namozimizni eng go'zal tarzda ado etaylik."
  }
];

export const HADITH_LESSONS = [
  {
    title: "Amallar niyatga bog'liqdir",
    arabic: "إِنَّمَا الْأَعْمَالُ بِالنِّيَّاتِ، وَإِنَّمَا لِكُلِّ امْرِئٍ مَا نَوَى",
    translation: "«Albatta, barcha amallar faqat niyatlarga qarab baholanadi va har bir kishiga niyat qilgan narsasigina beriladi».",
    source: "Sahih al-Buxoriy (1-hadis) va Sahih Muslim",
    tafakkur: "Oddiy kundalik ishlarimiz ham (halol mehnat, oila boqish, tabassum) agar Alloh roziligi degan pok niyat bilan qilinsa, katta ibodatga aylanadi."
  },
  {
    title: "Haqiqiy musulmonning belgisi",
    arabic: "الْمُسْلِمُ مَنْ سَلِمَ الْمُسْلِمُونَ مِنْ لِسَانِهِ وَيَدِهِ",
    translation: "«Haqiqiy musulmon — boshqa musulmonlar uning tilidan va qo'lidan omon (salomat) bo'lgan kishidir».",
    source: "Sahih al-Buxoriy (10-hadis) va Sahih Muslim",
    tafakkur: "Bugun tilimizni g'iybat, ranjituvchi so'z va behuda bahslardan tiyaylik. Qalbimiz va tilimiz odamlarga faqat xotirjamlik tarqatsin."
  },
  {
    title: "Birodarlik va muhabbat mezoni",
    arabic: "لَا يُؤْمِنُ أَحَدُكُمْ حَتَّى يُحِبَّ لِأَخِيهِ مَا يُحِبُّ لِنَفْسِهِ",
    translation: "«Sizlardan birortangiz o'ziga ravo ko'rgan yaxshilikni birodariga ham ravo ko'rmagunicha komil mo'min bo'la olmaydi».",
    source: "Sahih al-Buxoriy (13-hadis) va Sahih Muslim",
    tafakkur: "Hasad qalbni yemiradi, birodarga yaxshilik tilash esa rizq va barakani kengaytiradi. Boshqalar yutug'idan quvonishni o'rganaylik."
  },
  {
    title: "Mo'minning har bir holati xayrli",
    arabic: "عَجَبًا لِأَمْرِ الْمُؤْمِنِ، إِنَّ أَمْرَهُ كُلَّهُ خَيْرٌ، إِنْ أَصَابَتْهُ سَرَّاءُ شَكَرَ فَكَانَ خَيْرًا لَهُ، وَإِنْ أَصَابَتْهُ ضَرَّاءُ صَبَرَ فَكَانَ خَيْرًا لَهُ",
    translation: "«Mo'minning ishi naqadar ajablanarli! Uning har bir ishi yaxshilikdir: agar xursandchilik yetsa shukr qiladi — bu uning uchun xayrlidir; agar qiyinchilik yetsa sabr qiladi — bu ham uning uchun xayrlidir».",
    source: "Sahih Muslim (2999-hadis)",
    tafakkur: "Hayotimizdagi ne'matlarga shukr qilsak ziyoda bo'ladi, sinovlarga sabr qilsak gunohlar to'kilib darajamiz ko'tariladi. Mo'min hech qachon yutqazmaydi."
  },
  {
    title: "Kuchlilik — g'azabni yengishda",
    arabic: "لَيْسَ الشَّدِيدُ بِالصُّرَعَةِ، إِنَّمَا الشَّدِيدُ الَّذِي يَمْلِكُ نَفْسَهُ عِنْدَ الْغَضَبِ",
    translation: "«Kuchli pahlavon — kurashda yiqitgan kishi emas, balki haqiqiy kuchli — g'azablangan paytida o'zini bosa olgan kishidir».",
    source: "Sahih al-Buxoriy (6114-hadis) va Sahih Muslim",
    tafakkur: "G'azab bir lahzalik olov kabidir; sabr qilib sukut saqlash insonni ko'plab pushaymonlardan asraydi."
  },
  {
    title: "Yaxshi so'z yoki sukut",
    arabic: "مَنْ كَانَ يُؤْمِنُ بِاللَّهِ وَالْيَوْمِ الْآخِرِ فَلْيَقُلْ خَيْرًا أَوْ لِيَصْمُتْ",
    translation: "«Kim Allohga va oxirat kuniga iymon keltirgan bo'lsa, yaxshi so'z aytsin yoki jim tursin!»",
    source: "Sahih al-Buxoriy (6018-hadis) va Sahih Muslim",
    tafakkur: "So'zlashdan oldin: «Bu gapim Allohga yoqadimi va biror foydasi bormi?» deb o'ylab ko'rish — hikmat kalitidir."
  },
  {
    title: "Qalb pokligi — barcha a'zolar salomatligi",
    arabic: "أَلَا وَإِنَّ فِي الْجَسَدِ مُضْغَةً إِذَا صَلَحَتْ صَلَحَ الْجَسَدُ كُلُّهُ، وَإِذَا فَسَدَتْ فَسَدَ الْجَسَدُ كُلُّهُ، أَلَا وَهِيَ الْقَلْبُ",
    translation: "«Ogoh bo'ling! Jasadda bir parcha go'sht bor: agar u tuzalsa, butun jasad tuzaladi; agar u buzilsa, butun jasad buziladi. Ogoh bo'ling, u — QALBDIR».",
    source: "Sahih al-Buxoriy (52-hadis) va Sahih Muslim",
    tafakkur: "Qalbni zikr, Qur'on va istig'for bilan poklab tursak, ko'zimiz, tilimiz va qo'limiz ham yaxshilikka xizmat qiladi."
  },
  {
    title: "Allohni saqla — Alloh seni saqlaydi",
    arabic: "احْفَظِ اللَّهَ يَحْفَظْكَ، احْفَظِ اللَّهَ تَجِدْهُ تُجَاهَكَ",
    translation: "«Allohning buyruqlarini saqla (rioya qil), Alloh ham seni saqlaydi. Allohning haqlarini ado et, Uni doimo qarshingda (yordamchi sifatida) topasan».",
    source: "Imom Termiziy rivoyati (2516-hadis, Hasan Sahih)",
    tafakkur: "Kengchilik va tinchlik kunlarida Allohga itoatda bo'lgan bandani Alloh taolo og'ir kunlarida panohiga oladi."
  },
  {
    title: "Tabassum — eng oson sadaqa",
    arabic: "تَبَسُّمُكَ فِي وَجْهِ أَخِيكَ لَكَ صَدَقَةٌ",
    translation: "«Birodaring yuziga tabassum bilan boqishing ham sening uchun sadaqadir».",
    source: "Imom Termiziy rivoyati (1956-hadis, Sahih)",
    tafakkur: "Yaxshilik qilish uchun doim katta boylik shart emas. Ochiq chehra va iliq so'z ham qalblarni shod etuvchi savobli sadaqadir."
  },
  {
    title: "Allohga eng mahbub amal — davomli amal",
    arabic: "أَحَبُّ الْأَعْمَالِ إِلَى اللَّهِ أَدْوَمُهَا وَإِنْ قَلَّ",
    translation: "«Allohga amallarning eng mahbubi — oz bo'lsa ham, davomli (muntazam) bo'lganidir».",
    source: "Sahih al-Buxoriy (6464-hadis) va Sahih Muslim",
    tafakkur: "Bir kunda ko'p amal qilib keyin tashlab qo'yishdan ko'ra, har kuni oz bo'lsa-da (masalan, 1 bet Qur'on, 100 ta istig'for) bardavom bo'lish qalbni tarbiyalaydi."
  }
];

// AI yordamida olingan oxirgi hadislarni ovozli o'qib berish uchun xotira
const recentHadithCache = new Map();

export function cacheHadithLesson(hadith) {
  const id = `h_${Date.now().toString(36)}`;
  recentHadithCache.set(id, hadith);
  if (recentHadithCache.size > 30) {
    const firstKey = recentHadithCache.keys().next().value;
    recentHadithCache.delete(firstKey);
  }
  return id;
}

export function getCachedHadith(id) {
  return recentHadithCache.get(id) || null;
}

export function formatSeerahHtml(lesson, contextLabel = '') {
  const header = contextLabel
    ? `🕌 <b>PAYG'AMBARIMIZ (S.A.V.) SIYRATLARIDAN DARS</b>\n⏰ <i>${escapeHtml(contextLabel)}</i>`
    : `🕌 <b>PAYG'AMBARIMIZ (S.A.V.) SIYRATLARIDAN DARS</b>`;

  return (
`${header}
━━━━━━━━━━━━━━━━━━━━
📜 <b>${escapeHtml(lesson.title)}</b>

${escapeHtml(lesson.story)}

💡 <b>Tafakkur va Xulosa:</b>
<i>${escapeHtml(lesson.tafakkur)}</i>
━━━━━━━━━━━━━━━━━━━━
🤲 <i>Allohumma solli va sallim 'ala Nabiyyina Muhammad.</i>`
  );
}

export function formatHadithHtml(hadith, headerText = '📖 <b>KUNLIK HADIS DARSI</b>') {
  return (
`${headerText}
━━━━━━━━━━━━━━━━━━━━
✨ <b>${escapeHtml(hadith.title)}</b>

📿 <b>Arabcha matni:</b>
${escapeHtml(hadith.arabic)}

🇺🇿 <b>Tarjimasi:</b>
${escapeHtml(hadith.translation)}

📚 <b>Manba:</b> <i>${escapeHtml(hadith.source)}</i>

💡 <b>Tafakkur (Qalb uchun ozuqa):</b>
<i>${escapeHtml(hadith.tafakkur)}</i>`
  );
}

/**
 * Navbatdagi Siyrat darsini olish (5 mahal namozdan 5 daqiqa oldin yoki paneldan)
 */
export async function getSeerahLesson({ useAI = false, prayerName = '' } = {}) {
  const settings = storage.getSettings();
  const idx = (settings.seerahIndex || 0) % SEERAH_LESSONS.length;

  if (useAI) {
    try {
      const prompt = `Payg'ambarimiz Muhammad (s.a.v.) ning hayotlaridan (Siyrat) qisqa, ta'sirli va ishonchli tarixiy voqea asosida bitta saboqli dars tayyorla.${prayerName ? ` Hozir ${prayerName} namoziga 5 daqiqa qoldi.` : ''}
Javobni aynan quyidagi formatda ber:
[TITLE: qisqa sarlavha]
[STORY: 2-4 ta jumlada aniq siyrat voqeasi]
[TAFAKKUR: 2 ta jumlada chuqur ma'naviy tafakkur va bugungi hayotga xulosa]`;

      const raw = await askGeminiPlain(prompt);
      const title = raw.match(/\[TITLE:\s*([\s\S]*?)\]/i)?.[1]?.trim();
      const story = raw.match(/\[STORY:\s*([\s\S]*?)\]/i)?.[1]?.trim();
      const tafakkur = raw.match(/\[TAFAKKUR:\s*([\s\S]*?)\]/i)?.[1]?.trim();

      if (title && story && tafakkur) {
        return { title, story, tafakkur };
      }
    } catch (err) {
      console.warn('AI Siyrat darsi olishda zaxiraga o\'tildi:', err.message);
    }
  }

  storage.updateSettings({ seerahIndex: idx + 1 });
  return SEERAH_LESSONS[idx];
}

/**
 * Navbatdagi Hadis darsini olish (Har kunlik dars yoki paneldan)
 */
export async function getHadithLesson({ useAI = false } = {}) {
  const settings = storage.getSettings();
  const idx = (settings.hadithIndex || 0) % HADITH_LESSONS.length;

  if (useAI) {
    try {
      const prompt = `Sahih al-Buxoriy, Sahih Muslim yoki Imom Termiziy to'plamlaridan bitta mashhur, 100% sahih hadisni keltir.
Arabcha matnida barcha harakatlar (fatha, kasra, damma, shadda, sukun) to'liq yozilsin.
Javobni aynan quyidagi formatda ber:
[TITLE: hadis mavzusi o'zbek tilida]
[ARABIC: hadisning to'liq harakatli arabcha matni]
[TRANSLATION: hadisning aniq va go'zal o'zbekcha tarjimasi]
[SOURCE: aniq manba (masalan: Sahih al-Buxoriy)]
[TAFAKKUR: 2-3 jumlada chuqur tafakkur va hayotiy amal qilish yo'li]`;

      const raw = await askGeminiPlain(prompt);
      const title = raw.match(/\[TITLE:\s*([\s\S]*?)\]/i)?.[1]?.trim();
      const arabic = raw.match(/\[ARABIC:\s*([\s\S]*?)\]/i)?.[1]?.trim();
      const translation = raw.match(/\[TRANSLATION:\s*([\s\S]*?)\]/i)?.[1]?.trim();
      const source = raw.match(/\[SOURCE:\s*([\s\S]*?)\]/i)?.[1]?.trim();
      const tafakkur = raw.match(/\[TAFAKKUR:\s*([\s\S]*?)\]/i)?.[1]?.trim();

      if (title && arabic && translation && tafakkur) {
        return {
          title,
          arabic,
          translation,
          source: source || 'Sahih Hadislar to\'plami',
          tafakkur,
        };
      }
    } catch (err) {
      console.warn('AI Hadis darsi olishda zaxiraga o\'tildi:', err.message);
    }
  }

  storage.updateSettings({ hadithIndex: idx + 1 });
  return HADITH_LESSONS[idx];
}
