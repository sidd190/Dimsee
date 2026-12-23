const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');

jest.mock('../src/hooks/useAuth', () => ({ __esModule: true, default: jest.fn() }));
jest.mock('../src/components/AuthForm.css', () => ({}));
jest.mock('../src/components/SetPasswordButton.css', () => ({}));
jest.mock('../src/components/AuthStatus.css', () => ({}));
jest.mock('../src/components/LogoutButton.css', () => ({}));

const { AuthStatus, useAuth } = require('../src/index');
const render = props => renderToStaticMarkup(React.createElement(AuthStatus, props));

it.each(['modern', 'minimal', 'colorful', 'outline', 'rounded'])(
  'shares %s between signed-in actions and the form',
  design => {
    useAuth.mockReturnValue({ user: null });
    expect(render({ design })).toContain('auth-container ' + design);
    useAuth.mockReturnValue({ user: { username: 'demo', hasPassword: false } });
    const html = render({ design, showSetPassword: true });
    expect(html).toContain('logout-button design-' + design);
    expect(html).toContain('set-password-button design-' + design);
    expect(render({ design, logoutDesign: 'minimal' })).toContain('logout-button design-minimal');
  }
);

it.each(['glass', 'aurora'])('ships a scoped %s form theme', design => {
  useAuth.mockReturnValue({ user: null });
  expect(render({ formDesign: design })).toContain('auth-container ' + design);
  const css = readFileSync(join(__dirname, '../src/components/AuthForm.css'), 'utf8');
  expect(css).toContain('.auth-container.' + design + ' .auth-form');
});
