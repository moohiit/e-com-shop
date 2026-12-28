import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import { applyDemoRules } from '../demo/guard.js';

export const protect = async (req, res, next) => {
  let token = null;

  if (
    req.headers.authorization &&
    req.headers.authorization.startsWith('Bearer')
  ) {
    token = req.headers.authorization.split(' ')[1];
  } else if (req.cookies && req.cookies.jwt) {
    token = req.cookies.jwt;
  }

  if (!token) {
    return res.status(401).json({ success: false, message: 'Not authorized, no token' });
  }

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const user = await User.findById(decoded.id).select('-password');

    if (!user) {
      return res.status(401).json({ success: false, message: 'Not authorized, user not found' });
    }

    // A token outlives the checks made at login (it is valid for 30 days), so
    // repeat them here: a deactivated or unverified account gets nothing.
    if (!user.isActive) {
      return res.status(401).json({ success: false, message: 'This account is deactivated' });
    }
    if (!user.isEmailVerified) {
      return res.status(403).json({
        success: false,
        code: 'EMAIL_NOT_VERIFIED',
        message: 'Email not verified. Please verify your email.',
      });
    }

    req.user = user;
  } catch (error) {
    return res.status(401).json({ success: false, message: 'Not authorized, token failed' });
  }

  // The shared demo accounts are open to anyone: most writes are refused and
  // other people's personal details are hidden (see demo/guard.js).
  if (req.user.isDemo && !(await applyDemoRules(req, res))) return;

  next();
};

export const isAdmin = (req, res, next) => {
  if (req.user && req.user.role === 'admin') {
    next();
  } else {
    res.status(403).json({ success: false, message: 'Admin access denied' });
  }
};

export const isSeller = (req, res, next) => {
  if (req.user && req.user.role === 'seller') {
    next();
  } else {
    res.status(403).json({ success: false, message: 'Seller access denied' });
  }
};

export const isUser = (req, res, next) => {
  if (req.user && req.user.role === 'user') {
    next();
  } else {
    res.status(403).json({ success: false, message: 'User access denied' });
  }
};

export const isSellerOrAdmin = (req, res, next) => {
  if (req.user && (req.user.role === 'seller' || req.user.role === 'admin')) {
    next();
  } else {
    res.status(403).json({ success: false, message: 'Seller or Admin access denied' });
  }
};