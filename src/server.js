const createApp = require('./app');
const { host, port, prisma } = require('./config');
const server = createApp().listen(port, host, () => console.log('http://' + host + ':' + port));
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => server.close(() => prisma.$disconnect()));
}
