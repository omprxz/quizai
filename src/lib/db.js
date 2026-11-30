import dns from 'node:dns';
import mongoose from 'mongoose';

const globalForMongoose = globalThis;

if (!globalForMongoose.__mongooseCache) {
  globalForMongoose.__mongooseCache = { conn: null, promise: null };
}

/**
 * Connect to MongoDB using a global cached connection promise so serverless
 * invocations reuse the active connection instead of opening new pools.
 */
export async function connectDb(uriOverride) {
  const uri = uriOverride || process.env.MONGODB_URI;
  if (!uri) {
    throw new Error('MONGODB_URI environment variable is not configured.');
  }

  const cache = globalForMongoose.__mongooseCache;

  if (cache.conn && mongoose.connection.readyState === 1) {
    return cache.conn;
  }

  if (!cache.promise) {
    mongoose.set('strictQuery', true);

    const connectOpts = {
      bufferCommands: false,
      maxPoolSize: 10,
      serverSelectionTimeoutMS: 5000,
    };

    cache.promise = mongoose
      .connect(uri, connectOpts)
      .catch(async (error) => {
        if (
          uri.startsWith('mongodb+srv://') &&
          /querySrv|ECONNREFUSED|ESERVFAIL/i.test(error?.message || '')
        ) {
          // Local/ISP DNS resolvers often refuse SRV lookups; retry with public resolvers
          dns.setServers(['1.1.1.1', '8.8.8.8']);
          return mongoose.connect(uri, connectOpts);
        }
        throw error;
      })
      .then((mongooseInstance) => mongooseInstance)
      .catch((error) => {
        cache.promise = null;
        throw error;
      });
  }

  cache.conn = await cache.promise;
  return cache.conn;
}

export default connectDb;
