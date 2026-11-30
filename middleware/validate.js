const { validationResult } = require('express-validator');

/** Run after express-validator chains. Responds 400 with the list of problems. */
module.exports = function validate(req, res, next) {
  const errors = validationResult(req);
  if (errors.isEmpty()) return next();
  const list = errors.array();
  res.status(400).json({ message: list[0].msg, errors: list.map((e) => ({ field: e.path, msg: e.msg })) });
};
