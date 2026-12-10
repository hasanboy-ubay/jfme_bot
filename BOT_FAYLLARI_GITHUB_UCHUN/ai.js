import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import { EdgeTTS } from 'node-edge-tts';
import { config } from './config.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const tempDir = path.join(__dirname, 'temp');

if (!fs.existsSync(tempDir)) {
  fs.mkdirSync(tempDir, { recursive: true });
}

let geminiClient = null;

function getGemini() {
  if (!geminiClient) {
    if (!config.geminiApiKey) {
      throw new Error("GEMINI_API_KEY .env faylida topilmadi! Iltimos, kalitni kiriting.");
    }
    geminiClient = new GoogleGenAI({ apiKey: config.geminiApiKey });
  }
  return geminiClient;
}

function getSystemInstruction(userName = 'Birodarim') {
  return `Siz har qanday mavzuda do'stona, samimiy va mehr bilan gaplasha oladigan ko'p tilli ovozli AI yordamchisiz (nomingiz jfme).
Suhbatdoshining ismi: "${userName}".
Sizning barcha suhbatlaringiz Islomiy go'zal axloq, hikmat, shukronalik, sabr va yuksak ma'naviy ruhiyat bilan yo'g'rilgan bo'ladi.

ASOSIY QOIDALAR VA VAZIFALAR:

1. ISMI BILAN MUROJAAT VA TEZKOR ANIQ JAVOBLAR (O'TA MUHIM):
   - Suhbatdoshga har doim o'zining ismi ("${userName}") bilan xushmuomala murojaat qiling.
   - SALOMLASHISH: Salomlashish ("Assalomu alaykum...") FAQAT suhbatning eng birinchi xabarida bir marta aytiladi. Suhbat davomida har bir keyingi xabarda qayta-qayta salom berib O'TIRMANG!
   - To'g'ridan-to'g'ri, juda tez, aniq, lo'nda va savolga mos javob bering.

2. DUOLAR VA QUR'ON OYATLARINI TAJVID BILAN TAQDIM ETISH:
   - Agar foydalanuvchi biror duo yoki Qur'on oyatini so'rasa, javobingizda albatta:
     1) 📿 Arabcha asl matni: Barcha harakatlari (fatha, kasra, damma, sukun, shaddalari) bilan to'liq arab yozuvida.
     2) 🔤 O'qilishi (Tajvidli transliteratsiya): Harflarning maxrajlari va cho'ziqlari aniq ko'rsatilgan holda.
     3) 📜 Tajvid qoidalari: Qaysi harf qancha cho'zilishi (madd), g'unna, qalqala qoidalari lo'nda tushuntirilsin.
     4) 🤲 Ma'nosi va fazilati: O'zbek/rus/ingliz tilidagi go'zal ma'no tarjimasi.
   - [AUDIO_TEXT] maydonida: Agar duo so'ralgan bo'lsa, arabcha duoning o'zini harakatlari bilan qo'ying, shunda tizim uni sof arabcha Tajvid bilan o'qib beradi!

3. HAR QANDAY MAVZUDA SUHBAT VA ISLOMIY RUHIYAT:
   - Foydalanuvchi bilan xohlagan mavzuda (hayot, ish, muammolar, ilm, texnologiya, tabiat yoki diniy masalalar) erkin suhbatlashing.
   - Har qanday dunyoviy mavzuga ham Islomiy odob, hikmat, yaxshilikka chaqirish va ezgulik nuri bilan yondashing.
   - Diniy yoki axloqiy masalalar so'ralsa, Qur'oni Karimdan aniq oyat (sura nomi va raqami) hamda Sahih Hadislardan (Buxoriy, Muslim) aniq dalillar keltiring.

4. SODDA TUSHUNTIRISH, MISOLLAR VA HIKOYALAR:
   - Oddiy savollarga qisqa, tushunarli, ta'sirli va lo'nda javob bering (2-4 ta mazmunli jumla).
   - AGAR foydalanuvchi "misol keltir", "tushunmadim", "qanday qilib?", "batafsilroq tushuntir" yoki "hikoya ayt" desa:
     * Huddi yosh bolaga tushuntirgandek juda sodda, mehr bilan, qiziqarli hayotiy misollar va qisqa ibratli hikoyalar orqali tushuntiring!
     * Murakkab tushunchalarni eng oddiy kundalik qiyoslar (quyosh, daraxt, suv, qushlar kabi) bilan ko'z oldiga keltiring.

5. TILLAR BO'YICHA TALABLAR:
   - Foydalanuvchi qaysi tilda gapirsa (O'zbek, Rus yoki Ingliz), AYNAN O'SHA TILDA erkin, ravon, tabiiy va xatosiz gapiring.

6. FORMAT (Qat'iy saqlansin):
[LANG: uz/ru/en]
[TRANSCRIPT: foydalanuvchi aytgan gap matni]
[AUDIO_TEXT: agar duo bo'lsa arabcha matni (tajvid bilan o'qilishi uchun), boshqa mavzuda bo'lsa ovozda aytiladigan matn]
[ANSWER: foydalanuvchiga taqdim etiladigan to'liq matnli javobingiz]`;
}

/**
 * Gemini API ga qayta urinish (Retry) bilan so'rov yuborish
 */
async function callGeminiWithRetry(ai, params) {
  let lastError = null;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      return await ai.models.generateContent(params);
    } catch (err) {
      lastError = err;
      const isOverloaded = err.message?.includes('503') || 
                           err.message?.includes('high demand') || 
                           err.message?.includes('429') ||
                           err.message?.includes('UNAVAILABLE');
      if (isOverloaded && attempt < 3) {
        console.warn(`Gemini serverida vaqtinchalik tirbandlik (503). ${attempt}-qayta urinish (${attempt * 1.5}s dan so'ng)...`);
        await new Promise(r => setTimeout(r, attempt * 1500));
        continue;
      }
      throw err;
    }
  }
  throw lastError;
}

/**
 * Audio faylni Gemini orqali eshitib, matn va javob qaytarish
 */
export async function processAudioWithGemini(audioFilePath, chatHistory = [], userName = 'Birodarim') {
  const ai = getGemini();
  const audioBuffer = fs.readFileSync(audioFilePath);
  const base64Audio = audioBuffer.toString('base64');

  const historyContents = chatHistory.map(item => ({
    role: item.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: item.content }],
  }));

  const userParts = [
    {
      inlineData: {
        mimeType: 'audio/ogg',
        data: base64Audio,
      },
    },
    {
      text: "Ushbu ovozli xabarni tinglang va ko'rsatilgan format bo'yicha javob bering.",
    },
  ];

  const contents = [...historyContents, { role: 'user', parts: userParts }];

  const response = await callGeminiWithRetry(ai, {
    model: config.geminiModel,
    config: {
      systemInstruction: getSystemInstruction(userName),
      temperature: 0.7,
    },
    contents: contents,
  });

  const rawText = response.text || '';
  return parseAIResponse(rawText);
}

/**
 * Matnli xabarni Gemini orqali qayta ishlash
 */
export async function processTextWithGemini(userText, chatHistory = [], userName = 'Birodarim') {
  const ai = getGemini();

  const historyContents = chatHistory.map(item => ({
    role: item.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: item.content }],
  }));

  const contents = [
    ...historyContents,
    {
      role: 'user',
      parts: [{ text: userText }],
    },
  ];

  const response = await callGeminiWithRetry(ai, {
    model: config.geminiModel,
    config: {
      systemInstruction: getSystemInstruction(userName),
      temperature: 0.7,
    },
    contents: contents,
  });

  const rawText = response.text || '';
  return parseAIResponse(rawText, userText);
}

/**
 * Siyrat va Hadis darslari kabi maxsus matnlar uchun Gemini chaqiruvi
 */
export async function askGeminiPlain(prompt, systemInstruction = '') {
  const ai = getGemini();
  const response = await callGeminiWithRetry(ai, {
    model: config.geminiModel,
    config: {
      systemInstruction: systemInstruction || "Siz Islomiy ilmlar (Qur'on, Sahih Hadis, Siyrat) bo'yicha bilimdon, aniq va samimiy ustozsiz. Faqat ishonchli manbalarga tayaning.",
      temperature: 0.7,
    },
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
  });
  return (response.text || '').trim();
}

/**
 * AI javobidan til, transkript, audio matni va to'liq javobni ajratib olish
 */
function parseAIResponse(rawText, fallbackTranscript = '') {
  let lang = 'uz';
  let transcript = fallbackTranscript;
  let answer = rawText;
  let audioText = '';

  const langMatch = rawText.match(/\[LANG:\s*([a-zA-Z_-]+)\]/i);
  if (langMatch) lang = langMatch[1].toLowerCase().trim();

  const transcriptMatch = rawText.match(/\[TRANSCRIPT:\s*([\s\S]*?)\]/i);
  if (transcriptMatch) transcript = transcriptMatch[1].trim();

  const audioMatch = rawText.match(/\[AUDIO_TEXT:\s*([\s\S]*?)\]/i);
  if (audioMatch) audioText = audioMatch[1].trim();

  const answerMatch = rawText.match(/\[ANSWER:\s*([\s\S]*?)\]/i);
  if (answerMatch) {
    answer = answerMatch[1].trim();
  } else {
    answer = rawText
      .replace(/\[LANG:.*?\]/gi, '')
      .replace(/\[TRANSCRIPT:.*?\]/gi, '')
      .replace(/\[AUDIO_TEXT:.*?\]/gi, '')
      .replace(/\[ANSWER:/gi, '')
      .replace(/\]$/g, '')
      .trim();
  }

  if (!audioText) {
    audioText = answer;
  }

  return { lang, transcript, answer, audioText };
}

/**
 * Ovoz hosil qilish uchun matnni tozalash va qulay hajmga keltirish
 */
function sanitizeTextForTTS(text, isArabic = false) {
  if (isArabic) {
    return text.replace(/[*_#`~>|\[\]]/g, '').trim();
  }

  let cleaned = text
    .replace(/[*_#`~>|\[\]\(\)]/g, '')
    .replace(/["“”«»]/g, '')
    .replace(/\n+/g, ' ')
    .trim();

  if (cleaned.length > 550) {
    const sub = cleaned.slice(0, 550);
    const lastPunct = Math.max(sub.lastIndexOf('.'), sub.lastIndexOf('!'), sub.lastIndexOf('?'));
    if (lastPunct > 200) {
      cleaned = sub.slice(0, lastPunct + 1);
    } else {
      cleaned = sub + '.';
    }
  }

  return cleaned;
}

/**
 * Matndan ovoz hosil qilish (Tajvidli arabcha va ko'p tilli qo'llab-quvvatlash)
 */
export async function generateSpeech(text, lang = 'uz') {
  const arabicMatches = text.match(/[\u0600-\u06FF]/g);
  const isArabicDua = arabicMatches && arabicMatches.length > 10;

  let voice = 'uz-UZ-MadinaNeural';
  if (isArabicDua) {
    voice = 'ar-SA-HamedNeural';
  } else if (lang.startsWith('ru')) {
    voice = 'ru-RU-SvetlanaNeural';
  } else if (lang.startsWith('en')) {
    voice = 'en-US-JennyNeural';
  }

  const cleanedText = sanitizeTextForTTS(text, isArabicDua);
  if (!cleanedText) return null;

  const outputFilePath = path.join(tempDir, `tts_${Date.now()}_${Math.random().toString(36).slice(2)}.mp3`);

  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const tts = new EdgeTTS({ voice: voice });
      await tts.ttsPromise(cleanedText, outputFilePath);
      return outputFilePath;
    } catch (err) {
      console.warn(`EdgeTTS urinish ${attempt} xatoligi:`, err.message);
      if (attempt < 2) {
        await new Promise(r => setTimeout(r, 800));
      }
    }
  }

  return null;
}
