import { asyncHandler } from '../../utils/asyncHandler.js';
import * as userService from './user.service.js';

export const getMyProfile = asyncHandler(async (req, res) => {
  const user = await userService.getUserProfileById(req.user.id);
  res.status(200).json({
    success: true,
    message: 'User profile retrieved.',
    data: { user },
  });
});

export const updateMyProfile = asyncHandler(async (req, res) => {
  const user = await userService.updateUserProfile(req.user.id, req.body);
  res.status(200).json({
    success: true,
    message: 'User profile updated.',
    data: { user },
  });
});
