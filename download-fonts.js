const fs = require('fs');
const https = require('https');
const path = require('path');

// Create fonts directory if it doesn't exist
const fontsDir = path.join(__dirname, 'public', 'fonts');
if (!fs.existsSync(fontsDir)) {
  fs.mkdirSync(fontsDir, { recursive: true });
}

// Download Google Fonts CSS
const googleFontsUrl = 'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Montserrat:wght@400;600;800&display=swap';

https.get(googleFontsUrl, (res) => {
  let css = '';

  res.on('data', (chunk) => {
    css += chunk;
  });

  res.on('end', () => {
    console.log('Downloaded Google Fonts CSS');

    // Parse CSS to find font URLs
    const fontUrls = css.match(/url\([^)]+\)/g) || [];

    // Download each font file
    let downloaded = 0;
    const total = fontUrls.length;

    fontUrls.forEach((urlMatch, index) => {
      const fontUrl = urlMatch.slice(4, -1).replace(/['"]/g, ''); // Remove url() wrapper and quotes

      const filename = path.basename(fontUrl.split('?')[0]); // Get filename before query params
      const filepath = path.join(fontsDir, filename);

      https.get(fontUrl, (res) => {
        const fileStream = fs.createWriteStream(filepath);
        res.pipe(fileStream);

        fileStream.on('finish', () => {
          downloaded++;
          console.log(`Downloaded ${filename} (${downloaded}/${total})`);

          if (downloaded === total) {
            // Create local CSS file
            const localCss = css.replace(/https:\/\/fonts\.gstatic\.com\/[^)]+/g,
              (match) => `/${path.relative(path.join(__dirname, 'public'), filepath).replace(/\\/g, '/')}`);

            fs.writeFileSync(path.join(fontsDir, 'fonts.css'), localCss);
            console.log('Created local fonts.css');

            // Clean up the download script
            fs.unlinkSync(__filename);
          }
        });
      }).on('error', (err) => {
        console.error(`Error downloading ${fontUrl}:`, err);
      });
    });
  });
}).on('error', (err) => {
  console.error('Error downloading Google Fonts CSS:', err);
});
