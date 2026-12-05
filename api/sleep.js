// api/sleep.js
const config = require('../config');

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ status: 'error', message: 'Method Not Allowed' });
  }

  // config.js のURLを優先し、未設定なら環境変数を見る
  const gasUrl = config.GAS_WEBAPP_URL || process.env.GAS_WEBAPP_URL;

  if (!gasUrl || gasUrl.includes('ここにGASのデプロイURLを貼り付け')) {
    return res.status(500).json({
      status: 'error',
      message: 'config.js に GAS_WEBAPP_URL が正しく設定されていません',
    });
  }

  try {
    const response = await fetch(gasUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(req.body),
      redirect: 'follow', // GASのリダイレクトに追従
    });

    const text = await response.text();
    const data = JSON.parse(text);
    return res.status(200).json(data);
  } catch (error) {
    console.error('GAS Proxy Error:', error);
    return res.status(500).json({
      status: 'error',
      message: 'スプレッドシートとの通信に失敗しました: ' + error.message,
    });
  }
}