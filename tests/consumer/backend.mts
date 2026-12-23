import { audit, createAuthBackend } from 'dimsee';
import { type AuthConfig } from 'dimsee/backend';
import { type AuthFormProps } from 'dimsee/frontend';

const config: AuthConfig = { preset: 'production', jwtExpiry: '10m' };
const auth = createAuthBackend(config);
const passed: boolean = audit(auth).passed;
const options: AuthFormProps = { mode: 'signup', id: 'signup' };
