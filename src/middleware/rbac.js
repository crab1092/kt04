function roles(...allowed) {
  return (req, res, next) => {
    if (!allowed.includes(req.user.role)) return res.status(403).json({ error: 'Недостаточно прав' });
    next();
  };
}
function postOwner(prisma) {
  return async (req, res, next) => {
    const post = await prisma.post.findUniqueOrThrow({ where: { id: req.route.id }, select: { authorId: true } });
    if (req.user.role === 'USER' && post.authorId !== req.user.id) {
      return res.status(403).json({ error: 'Изменять можно только свои посты' });
    }
    next();
  };
}
module.exports = { roles, postOwner };
