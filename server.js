// Entry file for Hostinger / local runs: `npm start`
require('dotenv').config();
const path = require('path');
const { createDatabase } = require('./src/db');
const { createApp } = require('./src/app');
const { seedDemoData } = require('./scripts/seed');

const PORT = process.env.PORT || 3000;
const DB_PATH = process.env.DB_PATH || path.join(__dirname, 'data', 'gym.sqlite');

async function main() {
  const db = await createDatabase(DB_PATH);

  if (String(process.env.SEED_DEMO).toLowerCase() === 'true') {
    const { count } = db.get('SELECT COUNT(*) AS count FROM members');
    if (count === 0) {
      seedDemoData(db);
      console.log('[seed] Empty database filled with demo data');
    }
  }

  const app = createApp({ db });
  app.listen(PORT, () => {
    console.log(`Gym Check-in System running on port ${PORT}`);
    console.log(`Database: ${DB_PATH}`);
  });
}

main().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
