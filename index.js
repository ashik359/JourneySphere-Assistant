require('dotenv').config();
const TelegramBot = require('node-telegram-bot-api');
const { GoogleGenAI } = require('@google/genai');

const TELEGRAM_BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN;
const GEMINI_API_KEY = process.env.GEMINI_API_KEY;

if (!TELEGRAM_BOT_TOKEN || !GEMINI_API_KEY) {
  console.error('Missing API keys in .env');
  process.exit(1);
}

const bot = new TelegramBot(TELEGRAM_BOT_TOKEN, { polling: true });
const ai = new GoogleGenAI({ apiKey: GEMINI_API_KEY });

const userData = {};

async function chatWithGemini(prompt) {
  try {
    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: prompt,
      generationConfig: { temperature: 0.9 },
    });

    let text = response.text || '';

    // Clean markdown symbols
    text = text
      .replace(/\*/g, '')
      .replace(/#/g, '')
      .replace(/_/g, '')
      .replace(/`/g, '');

    return text;
  } catch (error) {
    console.log('Gemini error:', error);
    return 'Sorry, something went wrong. Please try again.';
  }
}

async function sendLongMessage(chatId, text) {
  const chunkSize = 4000;

  for (let i = 0; i < text.length; i += chunkSize) {
    await bot.sendMessage(chatId, text.substring(i, i + chunkSize), {
      disable_web_page_preview: true,
    });
  }
}

bot.onText(/\/start/, async (msg) => {
  const chatId = msg.chat.id;
  const name = msg.from.first_name || 'Traveler';

  userData[chatId] = { mode: 'planning' };

  const intro = `
✈️ Welcome to JourneyAdvisorBot, ${name}

Your travel assistant for planning smarter and more enjoyable trips.

I can help you:
- Create personalized travel itineraries
- Discover local food and shopping spots
- Find useful travel tips
- Explore destinations with ease

To begin planning your trip, simply choose a destination below.

You can also switch to AI chat anytime if you need travel advice or recommendations.

Let’s start planning your next journey.
`;

  await bot.sendMessage(chatId, intro);

  askDestination(chatId);
});

function askDestination(chatId) {
  bot.sendMessage(chatId, 'Choose a destination or start chatting.', {
    reply_markup: {
      inline_keyboard: [
        [
          { text: 'Dhaka', callback_data: 'dest_Dhaka' },
          { text: 'Chittagong', callback_data: 'dest_Chittagong' },
        ],
        [
          { text: 'Sylhet', callback_data: 'dest_Sylhet' },
          { text: 'Cumilla', callback_data: 'dest_Cumilla' },
        ],
        [{ text: 'Other', callback_data: 'dest_other' }],
        [{ text: 'Talk to AI', callback_data: 'mode_chat' }],
      ],
    },
  });
}

bot.on('message', async (msg) => {
  const chatId = msg.chat.id;
  const text = msg.text?.trim();

  if (!text) return;
  if (text.startsWith('/start')) return;

  const user = userData[chatId] || {};

  if (user.mode === 'chat') {
    await handleCustomPrompt(chatId, text);
    return;
  }

  const awaiting = user.awaiting;

  if (!user.destination && !awaiting) {
    userData[chatId] = { mode: 'planning', awaiting: 'destination' };

    return bot.sendMessage(chatId, 'Please type your destination.');
  }

  if (awaiting) {
    handlePlanningResponse(chatId, text, awaiting);
    return;
  }

  await handleCustomPrompt(chatId, text);
});

function handlePlanningResponse(chatId, text, awaiting) {
  const user = userData[chatId];

  if (awaiting === 'destination') {
    user.destination = text;
    delete user.awaiting;
    askTripDays(chatId, text);
  } else if (awaiting === 'days') {
    user.days = parseInt(text);
    delete user.awaiting;
    askBudget(chatId);
  } else if (awaiting === 'budget') {
    user.budget = text;
    delete user.awaiting;
    askPreference(chatId);
  } else if (awaiting === 'preference') {
    user.preference = text;
    delete user.awaiting;
    sendDay1Itinerary(chatId);
  }
}

bot.on('callback_query', async (query) => {
  const chatId = query.message.chat.id;
  const data = query.data;

  bot.answerCallbackQuery(query.id).catch(() => {});

  if (data.startsWith('dest_')) handleDestination(chatId, data);
  else if (data.startsWith('days_')) handleDays(chatId, data);
  else if (data.startsWith('budget_')) handleBudget(chatId, data);
  else if (data.startsWith('pref_')) handlePreference(chatId, data);
  else if (data.startsWith('info_')) handleAdditionalInfo(chatId, data);
  else if (data === 'mode_chat') {
    userData[chatId].mode = 'chat';
    bot.sendMessage(chatId, 'You can now chat with the travel assistant.');
  }
});

function askTripDays(chatId, destination) {
  bot.sendMessage(chatId, `How many days will you stay in ${destination}?`, {
    reply_markup: {
      inline_keyboard: [
        [
          { text: '1 Day', callback_data: 'days_1' },
          { text: '2 Days', callback_data: 'days_2' },
          { text: '3 Days', callback_data: 'days_3' },
        ],
        [{ text: 'Other', callback_data: 'days_other' }],
        [{ text: 'Talk to AI', callback_data: 'mode_chat' }],
      ],
    },
  });
}

function askBudget(chatId) {
  bot.sendMessage(chatId, 'What is your travel budget?', {
    reply_markup: {
      inline_keyboard: [
        [
          { text: 'Low', callback_data: 'budget_low' },
          { text: 'Medium', callback_data: 'budget_medium' },
          { text: 'High', callback_data: 'budget_high' },
        ],
        [{ text: 'Other', callback_data: 'budget_other' }],
        [{ text: 'Talk to AI', callback_data: 'mode_chat' }],
      ],
    },
  });
}

function askPreference(chatId) {
  bot.sendMessage(chatId, 'What type of travel do you prefer?', {
    reply_markup: {
      inline_keyboard: [
        [
          { text: 'Adventure', callback_data: 'pref_adventure' },
          { text: 'Culture', callback_data: 'pref_culture' },
          { text: 'Food', callback_data: 'pref_food' },
          { text: 'Relax', callback_data: 'pref_relax' },
        ],
        [{ text: 'Other', callback_data: 'pref_other' }],
        [{ text: 'Talk to AI', callback_data: 'mode_chat' }],
      ],
    },
  });
}

function handleDestination(chatId, data) {
  if (data === 'dest_other') {
    userData[chatId].awaiting = 'destination';
    return bot.sendMessage(chatId, 'Please type your destination.');
  }

  userData[chatId] = { ...userData[chatId], destination: data.split('_')[1] };

  askTripDays(chatId, userData[chatId].destination);
}

function handleDays(chatId, data) {
  if (data === 'days_other') {
    userData[chatId].awaiting = 'days';
    return bot.sendMessage(chatId, 'Type number of days.');
  }

  userData[chatId].days = parseInt(data.split('_')[1]);

  askBudget(chatId);
}

function handleBudget(chatId, data) {
  if (data === 'budget_other') {
    userData[chatId].awaiting = 'budget';
    return bot.sendMessage(chatId, 'Type your budget.');
  }

  userData[chatId].budget = data.split('_')[1];

  askPreference(chatId);
}

function handlePreference(chatId, data) {
  if (data === 'pref_other') {
    userData[chatId].awaiting = 'preference';
    return bot.sendMessage(chatId, 'Type your travel style.');
  }

  userData[chatId].preference = data.split('_')[1];

  sendDay1Itinerary(chatId);
}

async function sendDay1Itinerary(chatId) {
  await bot.sendChatAction(chatId, 'typing');

  const loadingMessage = await bot.sendMessage(
    chatId,
    'Generating your travel itinerary. Please wait...',
  );

  const user = userData[chatId];

  const prompt = `
You are a professional travel guide.

Destination: ${user.destination}
Trip length: ${user.days} days
Budget: ${user.budget}
Travel style: ${user.preference}

Create a short first day itinerary.

Morning 🌅
- activity
- activity

Midday 🍽️
- activity
- activity

Afternoon 🌇
- activity
- activity

Evening 🌆
- activity
- activity

Night 🌙
- activity
- activity

Rules:
Short dash bullet points
One short sentence per point
No markdown symbols
`;

  const reply = await chatWithGemini(prompt);

  await bot.deleteMessage(chatId, loadingMessage.message_id).catch(() => {});

  await bot.sendMessage(chatId, `Travel plan for ${user.destination}`);

  await sendLongMessage(chatId, reply.trim());

  sendPersistentButtons(chatId);
}

async function handleAdditionalInfo(chatId, data) {
  await bot.sendChatAction(chatId, 'typing');

  const loadingMessage = await bot.sendMessage(
    chatId,
    'Generating travel information. Please wait...',
  );

  const user = userData[chatId];

  let prompt = '';

  if (data === 'info_day2')
    prompt = `
Destination: ${user.destination}

Create a second day itinerary.

Morning 🌅
- activity
- activity

Midday 🍽️
- activity
- activity

Afternoon 🌇
- activity
- activity

Evening 🌆
- activity
- activity

Night 🌙
- activity
- activity

Rules:
Short dash bullet points
No markdown symbols
`;

  if (data === 'info_food')
    prompt = `
Destination: ${user.destination}

Local Foods 🍜
- food with description
- food with description

Street Food 🌮
- food with description
- food with description

Desserts 🍰
- dessert with description
- dessert with description

Rules:
Short dash bullet points
No markdown symbols
`;

  if (data === 'info_shopping')
    prompt = `
Destination: ${user.destination}

Local Markets 🛍️
- place with description
- place with description

Shopping Malls 🏬
- place with description
- place with description

Souvenirs 🎁
- item with description
- item with description

Rules:
Short dash bullet points
No markdown symbols
`;

  if (data === 'info_tips')
    prompt = `
Destination: ${user.destination}

Getting Around 🚗
- tip
- tip

Saving Money 💰
- tip
- tip

Safety Tips 🛡️
- tip
- tip

Best Time to Visit 🌤️
- tip
- tip

Rules:
Short dash bullet points
No markdown symbols
`;

  const reply = await chatWithGemini(prompt);

  await bot.deleteMessage(chatId, loadingMessage.message_id).catch(() => {});

  await sendLongMessage(chatId, reply.trim());

  sendPersistentButtons(chatId);
}

async function handleCustomPrompt(chatId, text) {
  await bot.sendChatAction(chatId, 'typing');

  const loadingMessage = await bot.sendMessage(
    chatId,
    'Thinking... generating answer.',
  );

  const prompt = `
You are a professional travel advisor.

Answer clearly with short bullet points if useful.
Keep responses easy to read and helpful.

User question:
${text}
`;

  const reply = await chatWithGemini(prompt);

  await bot.deleteMessage(chatId, loadingMessage.message_id).catch(() => {});

  await sendLongMessage(chatId, reply.trim());
}

function sendPersistentButtons(chatId) {
  bot.sendMessage(chatId, 'Explore more travel information.', {
    reply_markup: {
      inline_keyboard: [
        [{ text: 'Day 2 Itinerary', callback_data: 'info_day2' }],
        [
          { text: 'Food', callback_data: 'info_food' },
          { text: 'Shopping', callback_data: 'info_shopping' },
        ],
        [{ text: 'Travel Tips', callback_data: 'info_tips' }],
        [{ text: 'Talk to AI', callback_data: 'mode_chat' }],
      ],
    },
  });
}

console.log('JourneyAdvisorBot is running...');
