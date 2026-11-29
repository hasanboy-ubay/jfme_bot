import Retell from 'retell-sdk';
import { config } from './config.js';

let retellClient = null;

function getRetell() {
  if (!retellClient && config.retellApiKey) {
    retellClient = new Retell({ apiKey: config.retellApiKey });
  }
  return retellClient;
}

/**
 * Telefon raqami to'g'ri formatdaligini tekshirish (+998...)
 */
export function isValidPhoneNumber(phone) {
  const cleaned = phone.replace(/[\s\-\(\)]/g, '');
  return /^\+[1-9]\d{7,14}$/.test(cleaned);
}

/**
 * Retell AI orqali haqiqiy mobil raqamga qo'ng'iroq qilish
 */
export async function makePhoneCall(phoneNumber, promptOrTopic = '', language = 'uz') {
  const cleanedPhone = phoneNumber.replace(/[\s\-\(\)]/g, '');

  if (!isValidPhoneNumber(cleanedPhone)) {
    return {
      success: false,
      message: "❌ Noto'g'ri telefon raqami! Raqamni xalqaro formatda kiriting (masalan: `+998901234567`).",
    };
  }

  const client = getRetell();
  if (!client) {
    return {
      success: false,
      message: "⚠️ Retell API kaliti topilmadi!",
    };
  }

  try {
    // Hisobdagi mavjud chiquvchi telefon raqamlarini tekshirish
    const numbersList = await client.phoneNumber.list();
    const phoneNumbers = numbersList?.items || numbersList || [];

    if (!Array.isArray(phoneNumbers) || phoneNumbers.length === 0) {
      return {
        success: false,
        noPhoneNumber: true,
        message: 
`⚠️ **Retell hisobingizda chiquvchi telefon raqam hali yo'q!**

Mobil telefonlarga to'g'ridan-to'g'ri qo'ng'iroq qilish uchun chiquvchi raqam kerak bo'ladi.
👉 [dashboard.retellai.com/phone-numbers](https://dashboard.retellai.com/phone-numbers) sahifasiga kirib raqam ulashingiz mumkin.

💡 **Yoki hozirning o'zidayoq Jonli Audio Qo'ng'iroq (Web Call)** orqali AI bilan xuddi telefon qo'ng'irog'idek jonli gaplashishingiz mumkin!`,
      };
    }

    const fromNumber = phoneNumbers[0].phone_number;

    // Qo'ng'iroqni boshlash
    const callResponse = await client.call.createPhoneCall({
      from_number: fromNumber,
      to_number: cleanedPhone,
      override_agent_id: config.retellAgentId,
      retell_llm_dynamic_variables: {
        topic: promptOrTopic || "Do'stona suhbat",
      },
    });

    return {
      success: true,
      callId: callResponse.call_id,
      message: 
`✅ **Telefon qo'ng'irog'i boshlandi!** 📞

📱 **Chiquvchi raqam:** \`${fromNumber}\`
🎯 **Qabul qiluvchi:** \`${cleanedPhone}\`
📋 **Mavzu:** *${promptOrTopic || 'Do\'stona suhbat'}*
🆔 **Call ID:** \`${callResponse.call_id}\`
⚡ **Holat:** *Qo'ng'iroq ketmoqda (Calling...)*`,
    };

  } catch (error) {
    console.error('Retell Call Error:', error);
    return {
      success: false,
      message: `❌ Qo'ng'iroqni boshlashda xatolik:\n\`${error.message || 'Noma\'lum xatolik'}\``,
    };
  }
}

/**
 * Jonli Web Call (Internet orqali jonli telefon qo'ng'irog'i)
 */
export async function createWebCall() {
  const client = getRetell();
  if (!client) {
    return { success: false, message: "Retell ulanmagan" };
  }

  try {
    const callResponse = await client.call.createWebCall({
      agent_id: config.retellAgentId,
    });

    return {
      success: true,
      callId: callResponse.call_id,
      accessToken: callResponse.access_token,
      // Retell web call sinov havolasi
      webCallUrl: `https://dashboard.retellai.com/agent/${config.retellAgentId}`,
    };
  } catch (error) {
    console.error('Web Call Error:', error);
    return {
      success: false,
      message: error.message,
    };
  }
}
