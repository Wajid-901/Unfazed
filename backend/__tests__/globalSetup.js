const fs = require('fs');
const path = require('path');

module.exports = async () => {
  const { MongoMemoryServer } = require('mongodb-memory-server');
  const mongod = await MongoMemoryServer.create({
    instance: { launchTimeout: 60000 }
  });
  fs.writeFileSync(path.join(__dirname, '.mongo-uri.json'), JSON.stringify({
    uri: mongod.getUri('unfazed-test'),
    jwtSecret: 'test-jwt-secret',
    refreshTokenSecret: 'test-refresh-secret'
  }));
  global.__MONGOD__ = mongod;
};
