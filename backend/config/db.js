import mongoose from 'mongoose';
import dotenv from 'dotenv';
dotenv.config();
// How many connections to the database the server keeps, all opened at
// start-up. Opening one takes over a second when the database is far away,
// and with the driver's defaults a request that finds none free is made to
// wait for a new one. With a fixed number it waits for the next free one
// instead, a fraction of that. The demo reset (backend/demo/world.js) sends up
// to a dozen commands at once and is sized to fit.
const POOL_SIZE = 12;

const connectDB = async () => {
    console.log('Connecting to MongoDB...');
    if (!process.env.MONGO_URI) {
        console.error('MONGO_URI is not defined in the environment variables');
        process.exit(1);
    }
    if (mongoose.connection.readyState) {
        console.log('MongoDB is already connected');
        return;
    }
    try {
        const conn = await mongoose.connect(process.env.MONGO_URI, {
            minPoolSize: POOL_SIZE,
            maxPoolSize: POOL_SIZE,
            // Open them together, not two at a time (the default).
            maxConnecting: POOL_SIZE,
        });
        console.log(`MongoDB Connected: ${conn.connection.host}`);
    } catch (error) {
        console.error(`Error: ${error.message}`);
        process.exit(1);
    }
};

export default connectDB;