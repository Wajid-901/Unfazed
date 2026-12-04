const mongoose = require('mongoose');

describe('test bootstrap smoke', () => {
  it('connects to the in-memory MongoDB instance', () => {
    expect(mongoose.connection.readyState).toBe(1);
  });
});
