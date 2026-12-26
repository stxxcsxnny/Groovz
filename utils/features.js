// Import the mongoose and jwt libraries
import { v2 as cloudinary } from 'cloudinary';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { v4 as uuid } from 'uuid';
import { getSockets } from './helper.js';

let reconnectTimer = null;
let isConnecting = false;

// Keep the API process alive if MongoDB is temporarily unreachable.
// Mongoose will also handle reconnections after an established connection drops.
const connectDB = async (uri) => {
  if (!uri) {
    console.error('❌ MONGO_URI is missing. Database features are unavailable.');
    return false;
  }

  if (mongoose.connection.readyState === 1) return true;
  if (isConnecting) return false;

  isConnecting = true;
  try {
    await mongoose.connect(uri, {
      dbName: 'Groove',
      serverSelectionTimeoutMS: 10000,
      connectTimeoutMS: 10000,
    });
    console.log(`✅ MongoDB connected with server: ${mongoose.connection.host}`);
    if (reconnectTimer) {
      clearInterval(reconnectTimer);
      reconnectTimer = null;
    }
    return true;
  } catch (err) {
    console.error('❌ MongoDB connection failed:', err.message);
    if (!reconnectTimer) {
      reconnectTimer = setInterval(() => {
        if (mongoose.connection.readyState !== 1) {
          connectDB(uri).catch((retryError) =>
            console.error('MongoDB retry failed:', retryError.message)
          );
        } else {
          clearInterval(reconnectTimer);
          reconnectTimer = null;
        }
      }, 15000);
      reconnectTimer.unref?.();
    }
    return false;
  } finally {
    isConnecting = false;
  }
};

// Fixed sendToken function
const sendToken = (res, user, code, message) => {
  const token = jwt.sign({ _id: user._id }, process.env.JWT_SECRET);

  const isProduction = process.env.NODE_ENV === 'production';

  return res
    .status(code)
    .cookie('Groove-token', token, {
      maxAge: 15 * 24 * 60 * 60 * 1000,
      sameSite: isProduction ? 'none' : 'lax',
      secure: isProduction,
      httpOnly: true,
    })
    .json({
      success: true,
      user,
      message,
    });
};

// Function to emit an event to the client
const emitEvent = (req, event, users, data) => {
  let io = req.app.get('io');
  const userSocket = getSockets(users);
  io.to(userSocket).emit(event, data);
  console.log('📢 Emitting event:', event);
};

const uploadFilesToCloudinary = async (files = []) => {
  const uploadPromises = files.map((file) => {
    return new Promise((resolve, reject) => {
      const stream = cloudinary.uploader.upload_stream(
        {
          resource_type: 'auto',
          public_id: uuid(),
        },
        (err, result) => {
          if (err) return reject(err);
          console.log('📤 Cloudinary Upload Result:', result);
          resolve(result);
        }
      );
      stream.end(file.buffer);
    });
  });

  try {
    const results = await Promise.all(uploadPromises);
    return results.map((result) => ({
      public_id: result.public_id,
      url: result.secure_url,
    }));
  } catch (error) {
    console.error('❌ Cloudinary Upload Error:', error);
    throw new Error('Error while uploading files to Cloudinary');
  }
};

// Empty cloudinary delete placeholder
const deletFilesFromCloudinary = async (public_ids) => {
  // TODO: implement deletion
};

// Exports
export {
  deletFilesFromCloudinary,
  emitEvent,
  sendToken,
  uploadFilesToCloudinary,
};
export default connectDB;
