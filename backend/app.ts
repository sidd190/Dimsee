export {};
// Standalone entry point using the same configuration as library consumers.
require('dotenv').config();
const { createAuthBackend } = require('./index');

const app = createAuthBackend({
  enableOAuth: process.env.DIMSEE_ENABLE_OAUTH === 'true'
});

const port = Number(process.env.PORT) || 5000;
app.locals.ready.then(() => {
  app.listen(port, () => console.log(`Dimsee is listening on port ${port}`));
}).catch(() => {
  process.exitCode = 1;
});
