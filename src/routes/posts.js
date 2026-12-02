const { Router } = require('express');
const schemas = require('../schemas');
const validate = require('../middleware/validate');
const { postInclude, orderedPosts, postData, postWhere, publicPost, meta } = require('../post-data');

module.exports = (prisma, { auth, ownership } = {}) => {
  const router = Router();
  const protectedRoute = auth ? [auth] : [];
  const ownerRoute = ownership ? [ownership] : [];
  const params = validate(schemas.id, 'params', 'route');
  const createSchema = auth ? schemas.postCreate.fork('authorId', f => f.forbidden()) : schemas.postCreate;

  router.get('/', validate(schemas.postQuery, 'query'), async (req, res) => {
    const { page, limit } = req.input;
    const where = postWhere(req.input);
    const [total, data] = await prisma.$transaction([
      prisma.post.count({ where }),
      prisma.post.findMany({ where, include: postInclude, orderBy: orderedPosts, skip: (page - 1) * limit, take: limit }),
    ]);
    res.json({ data: data.map(publicPost), meta: meta(total, page, limit) });
  });
  router.get('/:id', params, async (req, res) => {
    res.json(publicPost(await prisma.post.findUniqueOrThrow({ where: { id: req.route.id }, include: postInclude })));
  });
  router.post('/', ...protectedRoute, validate(createSchema), async (req, res) => {
    const { authorId: supplied, ...rest } = req.input;
    const authorId = req.user?.id ?? supplied;
    const data = postData(rest);
    const post = await prisma.post.create({ data: { ...data, author: { connect: { id: authorId } } }, include: postInclude });
    res.location('/api/posts/' + post.id).status(201).json(publicPost(post));
  });
  router.patch('/:id', ...protectedRoute, params, ...ownerRoute, validate(schemas.postUpdate), async (req, res) => {
    const post = await prisma.post.update({
      where: { id: req.route.id }, data: postData(req.input, true), include: postInclude,
    });
    res.json(publicPost(post));
  });
  router.delete('/:id', ...protectedRoute, params, ...ownerRoute, async (req, res) => {
    await prisma.post.delete({ where: { id: req.route.id } });
    res.sendStatus(204);
  });
  return router;
};
