import User from "../models/User.js";
import {
  MAX_PASSWORD_LENGTH,
  MIN_PASSWORD_LENGTH,
  str,
  validPassword,
} from "../utils/validate.js";

// @desc    Get user profile (user only)
// @route   GET /api/users/profile
// @access  Private
export const getUserProfile = async (req, res) => {
  try {
    const user = await User.findById(req.user.id).select("-password");

    if (!user || !user.isActive) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    res.json({
      success: true,
      data: {
        _id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

// @desc    Update user profile
// @route   PUT /api/users/profile
// @access  Private
export const updateUserProfile = async (req, res) => {
  try {
    const user = await User.findById(req.user.id);

    if (!user || !user.isActive) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    // The email address is the sign-in name and was verified once. Changing
    // it here would skip that check, so it cannot be changed from the profile.
    if (
      req.body.email !== undefined &&
      String(req.body.email).trim().toLowerCase() !== String(user.email).toLowerCase()
    ) {
      return res.status(400).json({
        success: false,
        message: "Your email address can't be changed here.",
      });
    }
    const name = req.body.name === undefined ? null : str(req.body.name, { max: 80 });
    if (req.body.name !== undefined && !name) {
      return res.status(400).json({ success: false, message: 'Enter a name of up to 80 characters.' });
    }
    if (req.body.avatar !== undefined && typeof req.body.avatar !== 'string') {
      return res.status(400).json({ success: false, message: 'Invalid picture.' });
    }
    // Update user fields
    user.avatar = req.body.avatar || user.avatar; // Assuming avatar is a URL or path
    user.name = name || user.name;
    await user.save();

    res.json({
      success: true,
      message: "Profile updated successfully",
      user: {
        _id: user._id,
        name: user.name,
        email: user.email,
        avatar: user.avatar,
        isEmailVerified: user.isEmailVerified,
        role: user.role,
      },
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ success: false, message: error.message || 'Server error' });
  }
};

// @desc    Change user password
// @route   PUT /api/users/profile/password
export const changeUserPassword = async (req, res) => {
  try {
    const user = await User.findById(req.user.id);

    if (!user || !user.isActive) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    const { currentPassword, newPassword } = req.body;
    if (typeof currentPassword !== 'string' || !validPassword(newPassword)) {
      return res.status(400).json({
        success: false,
        message: `The new password must be ${MIN_PASSWORD_LENGTH} to ${MAX_PASSWORD_LENGTH} characters.`,
      });
    }

    // Check if current password matches
    const isMatch = await user.matchPassword(currentPassword);
    if (!isMatch) {
      return res.status(400).json({ success: false, message: 'Current password is incorrect' });
    }

    // Update password
    user.password = newPassword;
    await user.save();

    res.json({ success: true, message: 'Password updated successfully' });
  } catch (error) {
    console.error(error);
    res.status(500).json({ success: false, message: error.message || 'Server error' });
  }
};

// @desc    User Self-Deactivation 
// @route   DELETE /api/users/profile
// @access  Private
export const deactivateOwnAccount = async (req, res) => {
  try {
    const user = await User.findById(req.user.id);

    if (!user || !user.isActive) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    user.isActive = false;
    await user.save();

    res.clearCookie('jwt'); // Log the user out
    res.json({ success: true, message: 'Account deactivated. Now contact support to get activated again.' });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

