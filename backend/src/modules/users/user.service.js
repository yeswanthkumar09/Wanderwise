import { AppError } from '../../utils/AppError.js';
import { User } from './user.model.js';

export async function getUserProfileById(userId) {
  const user = await User.findById(userId);
  if (!user) {
    throw new AppError(404, 'USER_NOT_FOUND', 'User account not found');
  }
  return user.toSafeProfile();
}

export async function updateUserProfile(userId, updates) {
  const user = await User.findById(userId);
  if (!user) {
    throw new AppError(404, 'USER_NOT_FOUND', 'User account not found');
  }

  if (typeof updates.name === 'string') {
    user.name = updates.name.trim();
  }

  if (updates.preferences) {
    if (updates.preferences.theme) {
      user.preferences.theme = updates.preferences.theme;
    }
    if (Array.isArray(updates.preferences.travelStyles)) {
      user.preferences.travelStyles = updates.preferences.travelStyles;
    }
  }

  await user.save();
  return user.toSafeProfile();
}
