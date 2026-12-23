const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const axios = require('axios');
const { default: AuthProvider, AuthContext } = require('../src/context/AuthContext');

jest.mock('axios', () => ({ create: jest.fn() }));

describe('server-owned sessions', () => {
  afterEach(() => {
    delete global.window;
    delete global.localStorage;
  });

  it.each([false, true])('never reads or mutates host storage, even with legacy persistUser=%s', async persistUser => {
    const storage = { getItem: jest.fn(), setItem: jest.fn(), removeItem: jest.fn(), clear: jest.fn() };
    global.window = { localStorage: storage };
    global.localStorage = storage;
    const data = { success: true, user: { username: 'example' } };
    const api = { get: jest.fn().mockResolvedValue({ data }), post: jest.fn().mockResolvedValue({ data }) };
    axios.create.mockReturnValue(api);
    let auth;
    function Consumer() {
      auth = React.useContext(AuthContext);
      return auth.user?.username || 'Guest';
    }

    const markup = renderToStaticMarkup(
      React.createElement(AuthProvider, { persistUser }, React.createElement(Consumer))
    );
    expect(markup).toBe('Guest');
    expect(await auth.checkAuth()).toBe(true);
    expect(api.get).toHaveBeenCalledWith('/me', expect.any(Object));
    for (const action of ['signup', 'signin', 'setPassword', 'signout']) {
      expect(await auth[action]({})).toMatchObject({ success: true });
    }
    for (const method of Object.values(storage)) expect(method).not.toHaveBeenCalled();
  });
});
