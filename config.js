import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.join(__dirname, '.env') });

export const config = {
  telegramToken: process.env.TELEGRAM_BOT_TOKEN || '',
  geminiApiKey: process.env.GEMINI_API_KEY || '',
  adminTelegramId: process.env.ADMIN_TELEGRAM_ID || '',
  
  // Retell AI Sozlamalari
  retellApiKey: process.env.RETELL_API_KEY || '',
  retellAgentId: process.env.RETELL_AGENT_ID || '',
  
  // Model sozlamalari
  geminiModel: process.env.GEMINI_MODEL || 'gemini-3.1-flash-lite',
};

export function validateConfig() {
  const missing = [];
  if (!config.telegramToken) missing.push('TELEGRAM_BOT_TOKEN');
  if (!config.geminiApiKey) missing.push('GEMINI_API_KEY');
  return missing;
}
