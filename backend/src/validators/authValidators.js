const { body, validationResult } = require('express-validator');

const validate = (validations) => {
  return async (req, res, next) => {
    await Promise.all(validations.map((validation) => validation.run(req)));
    const errors = validationResult(req);
    if (errors.isEmpty()) {
      return next();
    }
    return res.status(400).json({
      success: false,
      message: 'Validation failed',
      errors: errors.array().map((err) => ({ field: err.path, message: err.msg }))
    });
  };
};

const registerValidator = validate([
  body('name')
    .trim()
    .notEmpty()
    .withMessage('Name is required')
    .isLength({ min: 2, max: 100 })
    .withMessage('Name must be between 2 and 100 characters'),
  body('email')
    .trim()
    .isEmail()
    .withMessage('Please provide a valid email address')
    .normalizeEmail(),
  body('password')
    .isLength({ min: 8 })
    .withMessage('Password must be at least 8 characters long')
    .matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]/)
    .withMessage('Password must contain at least one uppercase letter, one lowercase letter, one number, and one special character (@$!%*?&)'),
  body('slug')
    .optional()
    .trim()
    .matches(/^[a-z0-9-]+$/)
    .withMessage('Slug can only contain lowercase letters, numbers, and hyphens')
]);

const loginValidator = validate([
  body('email')
    .trim()
    .isEmail()
    .withMessage('Valid email is required')
    .normalizeEmail(),
  body('password')
    .notEmpty()
    .withMessage('Password is required')
]);

const googleLoginValidator = validate([
  body('idToken')
    .isString()
    .notEmpty()
    .withMessage('Firebase ID token is required')
    .matches(/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/)
    .withMessage('idToken must be a JWT (three dot-separated segments)'),
  body('role')
    .isIn(['THERAPIST', 'CLIENT'])
    .withMessage('role must be THERAPIST or CLIENT')
]);

const profileUpdateValidator = validate([
  body('name').optional().trim().isLength({ min: 2, max: 100 }),
  body('title').optional().trim().isLength({ max: 150 }),
  body('bio').optional().trim().isLength({ max: 2000 }),
  body('hourlyRate').optional().isNumeric().withMessage('Hourly rate must be a valid number'),
  body('languages').optional().isArray().withMessage('Languages must be an array of strings'),
  body('specializations').optional().isArray().withMessage('Specializations must be an array of strings'),
  body('slug')
    .optional()
    .trim()
    .matches(/^[a-z0-9-]+$/)
    .withMessage('Slug can only contain lowercase letters, numbers, and hyphens')
]);

module.exports = {
  registerValidator,
  loginValidator,
  googleLoginValidator,
  profileUpdateValidator
};
