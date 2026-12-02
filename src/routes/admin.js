const { Router } = require('express');
const Joi = require('joi');
const validate = require('../middleware/validate');
const schemas = require('../schemas');
const { userSelect } = require('../post-data');

module.exports = (prisma, auth, admin) => {
  const router = Router();
  router.patch('/users/:id/role', auth, admin, validate(schemas.id, 'params', 'route'),
    validate(Joi.object({ role: Joi.string().valid('USER', 'MODERATOR', 'ADMIN').required() }).required()),
    async (req, res) => {
      if (req.user.id === req.route.id) {
        return res.status(409).json({ error: 'Изменять свою роль нельзя' });
      }
      res.json(await prisma.user.update({
        where: { id: req.route.id }, data: req.input, select: userSelect,
      }));
    });
  return router;
};
