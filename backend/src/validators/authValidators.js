import { body } from 'express-validator';

export const BRANCHES = ['CSE', 'CSAI', 'CSDS', 'CSBS', 'ISE', 'CE', 'CSE-AIML', 'CSE-IOT', 'CV', 'ECE', 'ME'];
export const CYCLES = ['physics', 'chemistry'];

// Text fields only take text: anything else (a number, a list, an object) counts as missing.
const textOnly = (v) => (typeof v === 'string' ? v : '');

export const registerValidator = [
  // Only ADMIN gets a different path; any other non-student value is refused rather than ignored.
  body('role')
    .optional()
    .isIn(['STUDENT']).withMessage('Invalid account type'),
  // Legacy single-name field, still sent by the old RegisterPage. Ignored by the service.
  body('name')
    .optional()
    .trim()
    .isLength({ max: 100 }).withMessage('Name must be at most 100 characters'),
  body('first_name')
    .customSanitizer(textOnly)
    .trim()
    .notEmpty().withMessage('First name is required').bail()
    .isLength({ min: 1, max: 100 }).withMessage('First name must be 1-100 characters'),
  body('last_name')
    .customSanitizer(textOnly)
    .trim()
    .notEmpty().withMessage('Last name is required').bail()
    .isLength({ min: 1, max: 100 }).withMessage('Last name must be 1-100 characters'),
  body('email')
    .customSanitizer(textOnly)
    .trim()
    .notEmpty().withMessage('Email is required').bail()
    .isEmail().withMessage('Please provide a valid email')
    .normalizeEmail(),
  body('age')
    .notEmpty().withMessage('Age is required').bail()
    .isInt({ min: 1 }).withMessage('Age must be a whole number of at least 1')
    .toInt(),
  body('branch')
    .trim()
    .notEmpty().withMessage('Branch is required').bail()
    .isIn(BRANCHES).withMessage(`Branch must be one of: ${BRANCHES.join(', ')}`),
  body('usn')
    .customSanitizer(textOnly)
    .trim()
    .notEmpty().withMessage('USN is required').bail()
    .isLength({ min: 1, max: 20 }).withMessage('USN must be 1-20 characters'),
  body('semester')
    .notEmpty().withMessage('Semester is required').bail()
    .isInt({ min: 1, max: 8 }).withMessage('Semester must be a whole number from 1 to 8')
    .toInt(),
  // Cycle is required for semesters 1-2 and rejected (not ignored) for semesters 3-8.
  body('cycle')
    .custom((cycle, { req }) => {
      const semester = Number(req.body.semester);
      const hasCycle = cycle !== undefined && cycle !== null && cycle !== '';
      if (semester === 1 || semester === 2) {
        if (!hasCycle) throw new Error('Cycle is required for semesters 1 and 2');
        if (!CYCLES.includes(cycle)) throw new Error(`Cycle must be one of: ${CYCLES.join(', ')}`);
      } else if (hasCycle) {
        throw new Error('Cycle only applies to semesters 1 and 2');
      }
      return true;
    }),
  body('password')
    .customSanitizer(textOnly)
    .notEmpty().withMessage('Password is required').bail()
    .isLength({ min: 8 }).withMessage('Password must be at least 8 characters')
    .matches(/[A-Z]/).withMessage('Password must contain at least one uppercase letter')
    .matches(/[0-9]/).withMessage('Password must contain at least one number')
    .matches(/[^A-Za-z0-9]/).withMessage('Password must contain at least one special character'),
  body('confirmPassword')
    .optional()
    .custom((value, { req }) => {
      if (value !== req.body.password) throw new Error('Passwords do not match');
      return true;
    }),
];

export const adminRegisterValidator = [
  body('first_name')
    .customSanitizer(textOnly)
    .trim()
    .notEmpty().withMessage('First name is required').bail()
    .isLength({ min: 1, max: 100 }).withMessage('First name must be 1-100 characters'),
  body('last_name')
    .customSanitizer(textOnly)
    .trim()
    .notEmpty().withMessage('Last name is required').bail()
    .isLength({ min: 1, max: 100 }).withMessage('Last name must be 1-100 characters'),
  body('email')
    .customSanitizer(textOnly)
    .trim()
    .notEmpty().withMessage('Email is required').bail()
    .isEmail().withMessage('Please provide a valid email')
    .normalizeEmail(),
  body('password')
    .customSanitizer(textOnly)
    .notEmpty().withMessage('Password is required').bail()
    .isLength({ min: 8 }).withMessage('Password must be at least 8 characters')
    .matches(/[A-Z]/).withMessage('Password must contain at least one uppercase letter')
    .matches(/[0-9]/).withMessage('Password must contain at least one number')
    .matches(/[^A-Za-z0-9]/).withMessage('Password must contain at least one special character'),
  body('confirmPassword')
    .optional()
    .custom((value, { req }) => {
      if (value !== req.body.password) throw new Error('Passwords do not match');
      return true;
    }),
];

// Profile page: only the fields sent are checked, with the sign-up rules (the email is stored in the form login looks up).
export const updateProfileValidator = [
  ...['first_name', 'last_name'].map((f) => body(f).optional({ values: 'falsy' }).isString().withMessage('Name must be text').trim()
    .isLength({ min: 1, max: 100 }).withMessage('Name must be 1-100 characters')),
  body('name').optional({ values: 'falsy' }).isString().trim().isLength({ max: 100 }).withMessage('Name must be at most 100 characters'),
  body('email').optional({ values: 'falsy' }).isString().trim().isEmail().withMessage('Please provide a valid email').normalizeEmail(),
  body('education_level').optional({ values: 'falsy' }).isString().trim().isLength({ max: 100 }).withMessage('Education level must be at most 100 characters'),
  body('bio').optional({ values: 'falsy' }).isString().trim().isLength({ max: 2000 }).withMessage('Bio must be at most 2000 characters'),
  body('profile_image').optional({ values: 'falsy' }).isString().trim().isLength({ max: 500 }).withMessage('Image link must be at most 500 characters'),
];

export const loginValidator = [
  body('email')
    .customSanitizer(textOnly)
    .trim()
    .notEmpty().withMessage('Email is required')
    .isEmail().withMessage('Please provide a valid email')
    .normalizeEmail(),
  body('password')
    .isString().withMessage('Password is required').bail()
    .notEmpty().withMessage('Password is required'),
];

export const forgotPasswordValidator = [
  body('email')
    .customSanitizer(textOnly)
    .trim()
    .notEmpty().withMessage('Email is required')
    .isEmail().withMessage('Please provide a valid email')
    .normalizeEmail(),
];

const resetTokenRule = () =>
  body('token')
    .trim()
    .matches(/^[a-f0-9]{64}$/).withMessage('This reset link is invalid or has expired. Please request a new one.');

export const verifyResetTokenValidator = [resetTokenRule()];

export const resetPasswordValidator = [
  resetTokenRule(),
  // Same rules as registration, so a reset can't set a weaker password than sign-up allows.
  body('newPassword')
    .customSanitizer(textOnly)
    .notEmpty().withMessage('New password is required').bail()
    .isLength({ min: 8 }).withMessage('Password must be at least 8 characters')
    .matches(/[A-Z]/).withMessage('Password must contain at least one uppercase letter')
    .matches(/[0-9]/).withMessage('Password must contain at least one number')
    .matches(/[^A-Za-z0-9]/).withMessage('Password must contain at least one special character'),
];
