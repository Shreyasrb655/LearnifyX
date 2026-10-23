import { body } from 'express-validator';

export const selectSkinValidator = [
  body('skin_key').isString().trim().notEmpty().withMessage('skin_key is required'),
];
