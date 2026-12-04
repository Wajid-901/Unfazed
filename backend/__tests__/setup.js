const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');

const uriFile = path.join(__dirname, '.mongo-uri.json');
const { uri, jwtSecret, refreshTokenSecret } = JSON.parse(fs.readFileSync(uriFile, 'utf8'));

process.env.MONGO_URI = uri;
process.env.JWT_SECRET = jwtSecret;
process.env.REFRESH_TOKEN_SECRET = refreshTokenSecret;

beforeAll(async () => {
  await mongoose.connect(uri);
});

afterEach(async () => {
  for (const collection of Object.values(mongoose.connection.collections)) {
    await collection.deleteMany();
  }
});
