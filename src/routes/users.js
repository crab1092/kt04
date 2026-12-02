const { Router } = require('express');
const schemas = require('../schemas');
const validate = require('../middleware/validate');
const { userSelect, orderedPosts, publicPost, meta } = require('../post-data');

module.exports = (prisma, { listAccess = [], writeAccess = [], readAccess = [], createUser } = {}) => {
  const router = Router();
  const params = validate(schemas.id, 'params', 'route');
  router.get('/', ...listAccess, validate(schemas.userQuery, 'query'), async (req, res) => {
    const { page, limit, search } = req.input;
    const where = search ? { OR: [{ name: { contains: search } }, { email: { contains: search.toLowerCase() } }] } : {};
    const [total, data] = await prisma.$transaction([
      prisma.user.count({ where }),
      prisma.user.findMany({ where, select: userSelect, orderBy: { id: 'asc' }, skip: (page - 1) * limit, take: limit }),
    ]);
    res.json({ data, meta: meta(total, page, limit) });
  });
  router.get('/:id', ...readAccess, params, async (req, res) => {
    const user = await prisma.user.findUniqueOrThrow({
      where: { id: req.route.id }, select: { ...userSelect, posts: { orderBy: orderedPosts } },
    });
    res.json({ ...user, posts: user.posts.map(publicPost) });
  });
  router.post('/', ...writeAccess, validate(schemas.userCreate), async (req, res) => {
    const user = createUser ? await createUser(req.input) :
      await prisma.user.create({ data: req.input, select: userSelect });
    res.location('/api/users/' + user.id).status(201).json(user);
  });
  router.patch('/:id', ...writeAccess, params, validate(schemas.userUpdate), async (req, res) => {
    res.json(await prisma.user.update({ where: { id: req.route.id }, data: req.input, select: userSelect }));
  });
  router.delete('/:id', ...writeAccess, params, async (req, res) => {
    await prisma.user.delete({ where: { id: req.route.id } });
    res.sendStatus(204);
  });
  return router;
};
