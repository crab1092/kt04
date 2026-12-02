const express = require('express');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');
const bcrypt = require('bcryptjs');
const { prisma } = require('./config');
const { authMiddleware } = require('./middleware/auth');
const { roles, postOwner } = require('./middleware/rbac');
const authRoutes = require('./routes/auth');
const adminRoutes = require('./routes/admin');
const posts = require('./routes/posts');
const users = require('./routes/users');
const errorHandler = require('./middleware/errorHandler');
const { userSelect } = require('./post-data');

function createApp({ loginStore } = {}) {
  const app = express();
  const auth = authMiddleware(prisma);
  const admin = roles('ADMIN');
  app.use(helmet());
  app.use(express.json({ limit: '10kb' }));
  app.use(cookieParser());
  app.use('/auth', authRoutes(prisma, auth, { loginStore }));
  app.use('/admin', adminRoutes(prisma, auth, admin));
  app.use('/api/posts', posts(prisma, { auth, ownership: postOwner(prisma) }));
  app.use('/api/users', users(prisma, {
    listAccess: [auth, roles('MODERATOR', 'ADMIN')],
    readAccess: [auth, (req, res, next) => {
      if (Number(req.params.id) !== req.user.id && req.user.role === 'USER')
        return res.status(403).json({ error: 'Недостаточно прав' });
      next();
    }],
    writeAccess: [auth, admin],
    createUser: async data => {
      const { randomBytes } = require('node:crypto');
      return prisma.user.create({
        data: { ...data, passwordHash: await bcrypt.hash(randomBytes(48).toString('base64url'), 12) },
        select: userSelect,
      });
    },
  }));
  app.use((req, res) => res.status(404).json({ error: 'Маршрут не найден' }));
  app.use(errorHandler);
  return app;
}
module.exports = createApp;
