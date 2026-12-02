const request = require('supertest');
const createApp = require('../src/app');
const { prisma } = require('../src/config');
const jwt = require('../src/utils/jwt');

const password = 'Demo-pass-2026';
const details = key => ({ name: key, email: key + '@example.com', password });
let app;
beforeEach(async () => {
  await prisma.user.deleteMany();
  await prisma.tag.deleteMany();
  app = createApp();
});
afterAll(() => prisma.$disconnect());

async function account(key, role = 'USER') {
  const data = details(key);
  const registration = await request(app).post('/auth/register').send(data).expect(201);
  if (role !== 'USER') await prisma.user.update({ where: { id: registration.body.id }, data: { role } });
  const login = await request(app).post('/auth/login').send(dataForLogin(data)).expect(200);
  return { token: login.body.accessToken, id: registration.body.id, cookie: login.headers['set-cookie'][0] };
}
const dataForLogin = ({ email, password }) => ({ email, password });
const auth = (req, token) => req.set('Authorization', 'Bearer ' + token);
const createPost = async (token, extra = {}) => {
  const result = await auth(request(app).post('/api/posts'), token)
    .send({ title: 'Тестовый пост', published: true, tags: ['Node'], ...extra }).expect(201);
  return result.body;
};

test('register hashes the password and omits it from the response', async () => {
  const result = await request(app).post('/auth/register').send(details('alice')).expect(201);
  const row = await prisma.user.findUnique({ where: { id: result.body.id } });
  expect(result.body.role).toBe('USER');
  expect(result.body.passwordHash).toBeUndefined();
  expect(row.passwordHash).not.toBe(password);
});
test('duplicate email is rejected', async () => {
  await request(app).post('/auth/register').send(details('alice')).expect(201);
  await request(app).post('/auth/register').send(details('alice')).expect(409);
});
test('login returns access and httpOnly refresh cookie', async () => {
  const a = await account('alice');
  expect(typeof a.token).toBe('string');
  expect(a.cookie).toMatch(/HttpOnly/i);
});
test('login rejects wrong password', async () => {
  await account('alice');
  await request(app).post('/auth/login').send({ email: details('alice').email, password: 'wrong-password' }).expect(401);
});
test('authenticated profile returns the user', async () => {
  const a = await account('alice');
  const response = await auth(request(app).get('/auth/me'), a.token).expect(200);
  expect(response.body.id).toBe(a.id);
});
test('anonymous post creation and profile reads are rejected', async () => {
  await request(app).get('/auth/me').expect(401);
  await request(app).post('/api/posts').send({ title: 'Anon' }).expect(401);
});
test('owner can delete their post', async () => {
  const a = await account('alice');
  const post = await createPost(a.token);
  await auth(request(app).delete('/api/posts/' + post.id), a.token).expect(204);
  await request(app).get('/api/posts/' + post.id).expect(404);
});
test('another USER cannot delete the post', async () => {
  const a = await account('alice');
  const b = await account('bob');
  const post = await createPost(a.token);
  await auth(request(app).delete('/api/posts/' + post.id), b.token).expect(403);
});
test('admin can change roles and moderator can update another user post', async () => {
  const a = await account('alice');
  const b = await account('bob', 'ADMIN');
  const c = await account('charlie');
  const route = '/admin/users/' + c.id + '/role';
  await auth(request(app).patch(route), c.token).send({ role: 'MODERATOR' }).expect(403);
  await auth(request(app).patch(route), b.token).send({ role: 'MODERATOR' }).expect(200);
  const post = await createPost(a.token);
  const updated = await auth(request(app).patch('/api/posts/' + post.id), c.token)
    .send({ title: 'Обновлено', tags: ['node', 'express'] }).expect(200);
  expect(updated.body.tags.map(tag => tag.name)).toEqual(['express', 'node']);
});
test('refresh rotates the cookie and logout revokes it', async () => {
  const a = await account('alice');
  const firstCookie = a.cookie.split(';')[0];
  const response = await request(app).post('/auth/refresh').set('Cookie', firstCookie).expect(200);
  const rotated = response.headers['set-cookie'][0].split(';')[0];
  expect(rotated).not.toBe(firstCookie);
  await request(app).post('/auth/refresh').set('Cookie', firstCookie).expect(401);
  await request(app).post('/auth/logout').set('Cookie', rotated).expect(204);
  await request(app).post('/auth/refresh').set('Cookie', rotated).expect(401);
});
test('Helmet headers and login rate limit are active', async () => {
  const reply = await request(app).get('/api/posts').expect(200);
  expect(reply.headers['x-content-type-options']).toBe('nosniff');
  expect(reply.headers['x-frame-options']).toBeDefined();
  for (let i = 0; i < 10; i++) {
    await request(app).post('/auth/login').send({ email: 'unknown@example.com', password }).expect(401);
  }
  await request(app).post('/auth/login').send({ email: 'unknown@example.com', password }).expect(429);
});
test('posts have filters and pagination', async () => {
  const a = await account('alice');
  await createPost(a.token);
  await createPost(a.token, { title: 'ТЕСТОВЫЙ черновик', published: false });
  const reply = await request(app).get('/api/posts').query({
    search: 'тЕсТоВыЙ', published: true, authorId: a.id, limit: 1, page: 1,
  }).expect(200);
  expect(reply.body.meta).toEqual({ total: 1, page: 1, limit: 1, pages: 1 });
  expect(reply.body.data[0].published).toBe(true);
});
test('JWT helper verifies subject and rejects refresh as access', () => {
  expect(jwt.verify(jwt.access(42), 'access').sub).toBe('42');
  expect(() => jwt.verify(jwt.newRefresh(42).token, 'access')).toThrow();
});
