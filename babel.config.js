module.exports = api => {
  const env = api.env();
  const browser = env === 'frontend' || env === 'frontend-cjs';
  const presets = [
    ['@babel/preset-env', {
      targets: browser ? '> 0.25%, not dead' : { node: env === 'test' ? 'current' : '22' },
      modules: env === 'frontend' ? false : 'commonjs',
      exclude: env === 'backend' ? ['transform-dynamic-import'] : []
    }],
    '@babel/preset-react',
    '@babel/preset-typescript'
  ];
  // Node SSR cannot load CSS. Browser exports keep the same component styles.
  const omitStyles = () => ({
    visitor: { ImportDeclaration(path) {
      if (path.node.source.value.endsWith('.css')) path.remove();
    } }
  });
  return { presets, plugins: env === 'frontend-ssr' ? [omitStyles] : [] };
};
