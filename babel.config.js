module.exports = (api) => {
  const environment = api.env();
  const common = ['@babel/preset-env', {
    targets: environment === 'frontend' || environment === 'frontend-cjs'
      ? '> 0.25%, not dead'
      : { node: environment === 'test' ? 'current' : '18' },
    modules: environment === 'frontend' ? false : 'commonjs'
  }];

  return { presets: environment === 'backend' ? [common] : [common, '@babel/preset-react'] };
};
