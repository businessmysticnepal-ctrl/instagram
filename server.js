const express = require('express');
const puppeteer = require('puppeteer');
const app = express();
app.use(express.json({ limit: '10mb' }));

const PORT = process.env.PORT || 3000;
let browser = null;

// ── Launch browser once on startup ──
async function getBrowser() {
  if (browser && browser.connected) return browser;
  browser = await puppeteer.launch({
    headless: 'new',
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--disable-gpu',
      '--no-first-run',
      '--no-zygote',
      '--single-process',
    ],
    executablePath: process.env.PUPPETEER_EXEC_PATH || undefined,
  });
  console.log('✅ Headless Chrome launched');
  return browser;
}

// ── Health check ──
app.get('/', (req, res) => {
  res.json({ status: 'ok', service: 'Puppeteer Screenshot API', version: '1.0.0' });
});

// ── Main screenshot endpoint ──
// POST /screenshot
// Body: { html: "...", css: "...", width: 1080, height: 1080 }
// Returns: { success: true, image: "<base64 PNG>" }
app.post('/screenshot', async (req, res) => {
  const { html = '', css = '', width = 1080, height = 1080 } = req.body;

  if (!html) {
    return res.status(400).json({ success: false, error: 'html is required' });
  }

  let page = null;
  try {
    const b = await getBrowser();
    page = await b.newPage();

    await page.setViewport({ width: Number(width), height: Number(height), deviceScaleFactor: 1 });

    // Build full HTML document
    const fullHtml = `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body { width: ${width}px; height: ${height}px; overflow: hidden; }
  ${css}
</style>
<link href="https://fonts.googleapis.com/css2?family=Poppins:wght@400;600;700;800;900&display=swap" rel="stylesheet">
</head>
<body>${html}</body>
</html>`;

    await page.setContent(fullHtml, { waitUntil: 'networkidle0', timeout: 30000 });

    // Wait a bit for fonts and images to load
    await new Promise(r => setTimeout(r, 800));

    const screenshot = await page.screenshot({
      type: 'png',
      clip: { x: 0, y: 0, width: Number(width), height: Number(height) },
      encoding: 'base64',
    });

    res.json({ success: true, image: screenshot });
  } catch (err) {
    console.error('Screenshot error:', err.message);
    res.status(500).json({ success: false, error: err.message });
  } finally {
    if (page) {
      try { await page.close(); } catch (_) {}
    }
  }
});

// ── Start ──
app.listen(PORT, async () => {
  console.log(`🚀 Screenshot service running on port ${PORT}`);
  // Pre-warm the browser on startup
  try { await getBrowser(); } catch (e) { console.error('Pre-warm failed:', e.message); }
});

// Cleanup on shutdown
process.on('SIGTERM', async () => {
  if (browser) await browser.close();
  process.exit(0);
});
